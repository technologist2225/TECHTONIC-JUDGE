import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { RunResult, ScoringMode, TestCase, TestCaseResult, Verdict } from '../../src/types/judge.ts';

const MAX_OUTPUT_BYTES = 256 * 1024; // 256 KB stdout/stderr cap
const PYTHON_BIN = process.env.PYTHON_BIN || 'python3';

/**
 * Layer 1: Static AST analyzer & syntax validator executed before user code runs.
 * Catches syntax errors (CE) and blocks dangerous imports, builtins, and dunder escapes.
 */
const AST_CHECKER_SCRIPT = `
import ast
import json
import sys

BLOCKED_MODULES = {
    'os', 'posix', 'nt', 'subprocess', 'socket', 'http', 'urllib', 'requests',
    'ctypes', 'shutil', 'pathlib', 'multiprocessing', 'threading', 'concurrent',
    'pty', 'fcntl', 'signal', 'resource', 'importlib', 'builtins', 'gc',
    'inspect', 'pickle', 'marshal', 'sysconfig', 'tempfile', 'glob', 'webbrowser',
    'ftplib', 'smtplib', 'telnetlib', 'xmlrpc', 'asyncio', 'selectors', 'ssl',
    'mmap', 'syslog', 'termios', 'tty', 'pwd', 'grp', 'spwd', 'crypt', 'io',
    'code', 'codeop', 'runpy', 'pkgutil', 'zipimport', 'site', 'venv', 'distutils',
    'setuptools', 'pip', 'socketserver', 'sqlite3', 'dbm', 'shelve'
}

BLOCKED_CALLS = {
    'eval', 'exec', 'compile', '__import__', 'open', 'breakpoint',
    'globals', 'locals', 'vars', 'getattr', 'setattr', 'delattr', 'dir', 'help', 'memoryview'
}

BLOCKED_ATTRS = {
    '__subclasses__', '__bases__', '__base__', '__mro__', '__globals__',
    '__builtins__', '__code__', '__closure__', '__loader__', '__spec__',
    '__import__', '__class__', '__dict__', '__getattribute__', '__setattr__',
    '__delattr__', '__reduce__', '__reduce_ex__', 'gi_frame', 'cr_frame',
    'f_globals', 'f_locals', 'f_builtins', 'f_back', 'modules', 'meta_path', 'path_hooks'
}

source = sys.stdin.read()
if len(source) > 65536:
    print(json.dumps({'ok': False, 'reason': 'Mã nguồn vượt quá giới hạn 64KB.'}))
    sys.exit(0)

try:
    tree = ast.parse(source)
except SyntaxError as e:
    msg = f'SyntaxError (dòng {e.lineno}, cột {e.offset}): {e.msg}'
    print(json.dumps({'ok': False, 'reason': msg}))
    sys.exit(0)

for node in ast.walk(tree):
    if isinstance(node, ast.Import):
        for alias in node.names:
            root = alias.name.split('.')[0]
            if root in BLOCKED_MODULES:
                print(json.dumps({'ok': False, 'reason': f'Module "{root}" bị chặn bởi chính sách bảo mật sandbox.'}))
                sys.exit(0)
    elif isinstance(node, ast.ImportFrom):
        if node.module:
            root = node.module.split('.')[0]
            if root in BLOCKED_MODULES:
                print(json.dumps({'ok': False, 'reason': f'Module "{root}" bị chặn bởi chính sách bảo mật sandbox.'}))
                sys.exit(0)
    elif isinstance(node, ast.Call):
        if isinstance(node.func, ast.Name) and node.func.id in BLOCKED_CALLS:
            print(json.dumps({'ok': False, 'reason': f'Hàm "{node.func.id}()" bị chặn trong môi trường chấm bài.'}))
            sys.exit(0)
    elif isinstance(node, ast.Attribute):
        if node.attr in BLOCKED_ATTRS:
            print(json.dumps({'ok': False, 'reason': f'Thuộc tính "{node.attr}" bị chặn bởi sandbox.'}))
            sys.exit(0)
    elif isinstance(node, ast.Name):
        if node.id in BLOCKED_CALLS and isinstance(node.ctx, ast.Load):
            print(json.dumps({'ok': False, 'reason': f'Định danh "{node.id}" bị chặn trong môi trường chấm bài.'}))
            sys.exit(0)

print(json.dumps({'ok': True}))
`;

/**
 * Layer 2: Isolated Python runner wrapper.
 * Applies POSIX rlimits (CPU, virtual memory, zero file writes, zero core dump),
 * restricts __builtins__ and __import__ to safe competitive-programming stdlib,
 * executes compiled user code, and writes peak RSS metric to a dedicated marker.
 */
const SANDBOX_RUNNER_SCRIPT = `
import builtins
import resource
import sys
import tracemalloc
import traceback

ALLOWED_MODULES = {
    'math', 'cmath', 'collections', 'heapq', 'bisect', 'itertools', 'functools',
    'operator', 'string', 're', 'random', 'statistics', 'decimal', 'fractions',
    'array', 'copy', 'typing', 'dataclasses', 'enum', 'json', 'sys', 'time',
    'datetime', 'calendar', 'hashlib', 'base64', 'binascii', 'struct', 'zlib',
    'unicodedata', 'textwrap', 'difflib', 'pprint', 'numbers', 'queue', 'abc'
}

def main():
    code_path = sys.argv[1]
    cpu_limit_sec = max(1, int(sys.argv[2]))
    mem_limit_mb = max(32, int(sys.argv[3]))

    with open(code_path, 'r', encoding='utf-8') as f:
        user_code = f.read()

    base_rss_kb = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss

    # Enforce POSIX resource limits before executing user code
    try:
        resource.setrlimit(resource.RLIMIT_CPU, (cpu_limit_sec, cpu_limit_sec + 1))
    except Exception:
        pass
    try:
        # Account for container virtual address space baseline + Python interpreter mappings
        mem_bytes = max((base_rss_kb * 1024) + (mem_limit_mb + 256) * 1024 * 1024, (mem_limit_mb + 512) * 1024 * 1024)
        resource.setrlimit(resource.RLIMIT_AS, (mem_bytes, mem_bytes))
    except Exception:
        pass
    try:
        resource.setrlimit(resource.RLIMIT_FSIZE, (0, 0))
    except Exception:
        pass
    try:
        resource.setrlimit(resource.RLIMIT_CORE, (0, 0))
    except Exception:
        pass

    orig_import = builtins.__import__

    def safe_import(name, globals=None, locals=None, fromlist=(), level=0):
        root = name.split('.')[0]
        if root not in ALLOWED_MODULES:
            raise ImportError(f'Module "{root}" không được phép sử dụng trong sandbox.')
        return orig_import(name, globals, locals, fromlist, level)

    safe_builtins = {}
    blocked = {
        'open', 'eval', 'exec', 'compile', '__import__', 'breakpoint',
        'globals', 'locals', 'vars', 'getattr', 'setattr', 'delattr', 'dir', 'help', 'memoryview'
    }
    for k, v in builtins.__dict__.items():
        if k not in blocked:
            safe_builtins[k] = v
    safe_builtins['__import__'] = safe_import

    sys.setrecursionlimit(20000)

    sandbox_globals = {
        '__name__': '__main__',
        '__builtins__': safe_builtins,
    }

    exit_code = 0
    tracemalloc.start()
    try:
        compiled = compile(user_code, 'solution.py', 'exec')
        exec(compiled, sandbox_globals)
    except MemoryError:
        sys.stderr.write('MemoryError: Vượt quá giới hạn bộ nhớ cho phép.\\n')
        exit_code = 137
    except SystemExit as e:
        exit_code = e.code if isinstance(e.code, int) else 0
    except BaseException:
        traceback.print_exc(limit=6)
        exit_code = 1
    finally:
        _, peak_bytes = tracemalloc.get_traced_memory()
        tracemalloc.stop()
        after_rss_kb = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
        rss_delta_kb = max(0, after_rss_kb - base_rss_kb)
        peak_kb = int(peak_bytes // 1024)
        used_mem_kb = max(peak_kb + 1024, rss_delta_kb)
        sys.stderr.write(f'\\n__TT_RSS_KB__:{used_mem_kb}\\n')

    sys.exit(exit_code)

if __name__ == '__main__':
    main()
`;

export function normalizeOutput(text: string): string {
  return text
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t]+$/g, ''))
    .join('\n')
    .replace(/\n+$/g, '');
}

export async function validatePythonCodeAst(code: string): Promise<{ ok: boolean; reason?: string }> {
  return new Promise((resolve) => {
    const child = spawn(PYTHON_BIN, ['-I', '-c', AST_CHECKER_SCRIPT], {
      shell: false,
      stdio: ['pipe', 'pipe', 'pipe'],
      env: {
        PATH: '/usr/bin:/bin',
        LANG: 'C.UTF-8',
        PYTHONDONTWRITEBYTECODE: '1',
      },
    });

    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      resolve({ ok: false, reason: 'Kiểm tra cú pháp quá thời gian.' });
    }, 3000);

    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf8');
    });
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8');
    });
    child.on('error', (err) => {
      clearTimeout(timer);
      resolve({ ok: false, reason: `Không thể khởi chạy trình kiểm tra Python: ${err.message}` });
    });
    child.on('close', () => {
      clearTimeout(timer);
      try {
        const parsed = JSON.parse(stdout.trim()) as { ok: boolean; reason?: string };
        resolve(parsed);
      } catch {
        resolve({
          ok: false,
          reason: stderr.trim() || 'Lỗi cú pháp hoặc mã nguồn không hợp lệ.',
        });
      }
    });

    child.stdin.write(code);
    child.stdin.end();
  });
}

export async function runPythonInSandbox(params: {
  code: string;
  input: string;
  timeLimitMs: number;
  memoryLimitMb: number;
  skipAstCheck?: boolean;
}): Promise<RunResult> {
  const { code, input, timeLimitMs, memoryLimitMb, skipAstCheck } = params;

  if (!skipAstCheck) {
    const astCheck = await validatePythonCodeAst(code);
    if (!astCheck.ok) {
      return {
        status: 'CE',
        stdout: '',
        stderr: astCheck.reason || 'Lỗi cú pháp hoặc vi phạm quy định sandbox.',
        execTimeMs: 0,
        memoryKb: 0,
        message: astCheck.reason || 'Lỗi cú pháp / Bảo mật',
      };
    }
  }

  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'tt-judge-'));
  const codePath = path.join(tmpDir, 'solution.py');
  const runnerPath = path.join(tmpDir, 'runner.py');

  try {
    await Promise.all([
      fs.writeFile(codePath, code, { encoding: 'utf8', mode: 0o444 }),
      fs.writeFile(runnerPath, SANDBOX_RUNNER_SCRIPT, { encoding: 'utf8', mode: 0o444 }),
    ]);

    const cpuLimitSec = Math.max(1, Math.ceil(timeLimitMs / 1000) + 1);
    const wallTimeoutMs = Math.min(12000, Math.max(800, timeLimitMs + 600));

    return await new Promise<RunResult>((resolve) => {
      const startNs = process.hrtime.bigint();
      const child = spawn(
        PYTHON_BIN,
        ['-I', runnerPath, codePath, String(cpuLimitSec), String(memoryLimitMb)],
        {
          cwd: tmpDir,
          shell: false,
          stdio: ['pipe', 'pipe', 'pipe'],
          env: {
            PATH: '/usr/bin:/bin',
            LANG: 'C.UTF-8',
            PYTHONDONTWRITEBYTECODE: '1',
          },
        },
      );

      let stdoutChunks: Buffer[] = [];
      let stdoutLen = 0;
      let stdoutTruncated = false;
      let stderrChunks: Buffer[] = [];
      let stderrLen = 0;
      let timedOut = false;

      const timer = setTimeout(() => {
        timedOut = true;
        child.kill('SIGKILL');
      }, wallTimeoutMs);

      child.stdout.on('data', (chunk: Buffer) => {
        if (stdoutLen < MAX_OUTPUT_BYTES) {
          const remaining = MAX_OUTPUT_BYTES - stdoutLen;
          stdoutChunks.push(chunk.subarray(0, remaining));
          stdoutLen += Math.min(chunk.length, remaining);
        } else {
          stdoutTruncated = true;
        }
      });

      child.stderr.on('data', (chunk: Buffer) => {
        if (stderrLen < MAX_OUTPUT_BYTES) {
          const remaining = MAX_OUTPUT_BYTES - stderrLen;
          stderrChunks.push(chunk.subarray(0, remaining));
          stderrLen += Math.min(chunk.length, remaining);
        }
      });

      child.on('error', (err) => {
        clearTimeout(timer);
        resolve({
          status: 'RE',
          stdout: '',
          stderr: err.message,
          execTimeMs: 0,
          memoryKb: 0,
          message: 'Không thể khởi chạy tiến trình Python.',
        });
      });

      child.on('close', (exitCode, signal) => {
        clearTimeout(timer);
        const elapsedMs = Math.round(Number(process.hrtime.bigint() - startNs) / 1_000_000);
        const stdout = Buffer.concat(stdoutChunks).toString('utf8');
        let stderr = Buffer.concat(stderrChunks).toString('utf8');

        let memoryKb = 0;
        const rssMatch = stderr.match(/__TT_RSS_KB__:(\d+)/);
        if (rssMatch) {
          memoryKb = Number(rssMatch[1]) || 0;
          stderr = stderr.replace(/\n?__TT_RSS_KB__:\d+\n?/g, '').trim();
        } else {
          stderr = stderr.trim();
        }

        if (timedOut || signal === 'SIGXCPU' || elapsedMs > timeLimitMs + 250) {
          resolve({
            status: 'TLE',
            stdout,
            stderr: stderr || `Vượt quá giới hạn thời gian (${timeLimitMs} ms).`,
            execTimeMs: Math.min(elapsedMs, timeLimitMs + 1),
            memoryKb,
            message: 'Time Limit Exceeded',
          });
          return;
        }

        if (
          exitCode === 137 ||
          stderr.includes('MemoryError') ||
          memoryKb > memoryLimitMb * 1024
        ) {
          resolve({
            status: 'MLE',
            stdout,
            stderr: stderr || `Vượt quá giới hạn bộ nhớ (${memoryLimitMb} MB).`,
            execTimeMs: elapsedMs,
            memoryKb,
            message: 'Memory Limit Exceeded',
          });
          return;
        }

        if (exitCode !== 0 || signal) {
          resolve({
            status: 'RE',
            stdout,
            stderr: stderr || `Tiến trình kết thúc với mã lỗi ${exitCode ?? signal}.`,
            execTimeMs: elapsedMs,
            memoryKb,
            message: 'Runtime Error',
          });
          return;
        }

        resolve({
          status: 'AC',
          stdout: stdoutTruncated ? `${stdout}\n... (đã cắt bớt đầu ra vượt 256KB)` : stdout,
          stderr,
          execTimeMs: Math.max(1, elapsedMs),
          memoryKb,
        });
      });

      child.stdin.on('error', () => {
        // Ignore EPIPE if process exits before reading all stdin
      });
      child.stdin.write(input || '');
      child.stdin.end();
    });
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}

export interface JudgeSubmissionOutput {
  status: Verdict;
  score: number;
  maxScore: number;
  execTimeMs: number;
  memoryKb: number;
  passedTests: number;
  totalTests: number;
  errorMessage: string;
  testResults: TestCaseResult[];
}

export async function judgeSubmission(params: {
  code: string;
  testCases: TestCase[];
  timeLimitMs: number;
  memoryLimitMb: number;
  scoringMode: ScoringMode;
  maxScore: number;
  onTestProgress?: (index: number, total: number, result: TestCaseResult) => void;
}): Promise<JudgeSubmissionOutput> {
  const { code, testCases, timeLimitMs, memoryLimitMb, scoringMode, maxScore, onTestProgress } = params;

  // Step 1: Static AST + Syntax check once
  const astCheck = await validatePythonCodeAst(code);
  if (!astCheck.ok) {
    return {
      status: 'CE',
      score: 0,
      maxScore,
      execTimeMs: 0,
      memoryKb: 0,
      passedTests: 0,
      totalTests: testCases.length,
      errorMessage: astCheck.reason || 'Lỗi cú pháp hoặc vi phạm quy định sandbox.',
      testResults: [],
    };
  }

  if (testCases.length === 0) {
    return {
      status: 'RE',
      score: 0,
      maxScore,
      execTimeMs: 0,
      memoryKb: 0,
      passedTests: 0,
      totalTests: 0,
      errorMessage: 'Bài tập chưa có bộ test case để chấm.',
      testResults: [],
    };
  }

  const totalWeight = testCases.reduce((sum, tc) => sum + Math.max(1, tc.weight || 1), 0);
  const testResults: TestCaseResult[] = [];
  let maxTimeMs = 0;
  let maxMemKb = 0;
  let passedTests = 0;
  let earnedWeight = 0;
  let firstFailureStatus: Verdict | null = null;
  let firstErrorMessage = '';

  for (let i = 0; i < testCases.length; i++) {
    const tc = testCases[i];
    const tcWeight = Math.max(1, tc.weight || 1);
    const tcMaxPoints =
      scoringMode === 'weighted'
        ? Math.round((tcWeight / totalWeight) * maxScore * 10) / 10
        : Math.round((maxScore / testCases.length) * 10) / 10;

    const runRes = await runPythonInSandbox({
      code,
      input: tc.input,
      timeLimitMs,
      memoryLimitMb,
      skipAstCheck: true,
    });

    let verdict: Verdict = runRes.status;
    let message = '';

    if (verdict === 'AC') {
      const actualNorm = normalizeOutput(runRes.stdout);
      const expectedNorm = normalizeOutput(tc.expectedOutput);
      if (actualNorm === expectedNorm) {
        passedTests++;
        earnedWeight += tcWeight;
        message = 'Đúng kết quả';
      } else {
        verdict = 'WA';
        message = tc.isSample
          ? `Kết quả không khớp ở test mẫu #${tc.ordinal}`
          : 'Kết quả không khớp';
      }
    } else if (verdict === 'TLE') {
      message = `Quá giới hạn ${timeLimitMs} ms`;
    } else if (verdict === 'MLE') {
      message = `Quá giới hạn ${memoryLimitMb} MB`;
    } else if (verdict === 'RE') {
      message = runRes.stderr.split('\n').slice(-1)[0]?.slice(0, 140) || 'Lỗi khi chạy chương trình';
    }

    if (verdict !== 'AC' && !firstFailureStatus) {
      firstFailureStatus = verdict;
      if (runRes.stderr) {
        firstErrorMessage = runRes.stderr.slice(0, 1200);
      }
    }

    maxTimeMs = Math.max(maxTimeMs, runRes.execTimeMs);
    maxMemKb = Math.max(maxMemKb, runRes.memoryKb);

    const tcResult: TestCaseResult = {
      ordinal: tc.ordinal || i + 1,
      status: verdict,
      execTimeMs: runRes.execTimeMs,
      memoryKb: runRes.memoryKb,
      pointsEarned: verdict === 'AC' ? tcMaxPoints : 0,
      maxPoints: tcMaxPoints,
      message,
    };

    testResults.push(tcResult);
    onTestProgress?.(i + 1, testCases.length, tcResult);
  }

  const finalStatus: Verdict = firstFailureStatus ?? 'AC';
  let finalScore = 0;
  if (scoringMode === 'all_or_nothing') {
    finalScore = finalStatus === 'AC' ? maxScore : 0;
  } else {
    finalScore =
      passedTests === testCases.length
        ? maxScore
        : Math.round((earnedWeight / totalWeight) * maxScore * 10) / 10;
  }

  return {
    status: finalStatus,
    score: finalScore,
    maxScore,
    execTimeMs: maxTimeMs,
    memoryKb: maxMemKb,
    passedTests,
    totalTests: testCases.length,
    errorMessage: firstErrorMessage,
    testResults,
  };
}
