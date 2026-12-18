"""
TechTonic Judge — Vercel Python Serverless API
Implements /api/health, /api/run, /api/judge/submit, and /api/admin/problems/:id/test-cases
using pure Python 3 standard library (zero pip dependencies required on Vercel).
"""

from http.server import BaseHTTPRequestHandler
import ast
import json
import os
import re
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid

BOOTSTRAPPED_ADMIN_EMAIL = "anhhoang.04072007@gmail.com"
MAX_BODY_BYTES = 2 * 1024 * 1024
MAX_CODE_CHARS = 65536
MAX_OUTPUT_CHARS = 256 * 1024

BLOCKED_MODULES = {
    "os", "subprocess", "socket", "shutil", "pathlib", "ctypes", "signal",
    "multiprocessing", "threading", "concurrent", "asyncio", "urllib", "http",
    "ftplib", "smtplib", "poplib", "imaplib", "ssl", "requests", "httpx",
    "importlib", "runpy", "builtins", "__builtin__", "code", "codeop", "pty",
    "tty", "fcntl", "termios", "resource", "mmap", "tempfile", "glob", "io",
    "pickle", "marshal", "shelve", "sqlite3", "dbm", "webbrowser", "inspect",
    "gc", "tracemalloc", "venv", "pip", "ensurepip", "distutils", "setuptools",
    "pkgutil", "zipimport", "posix", "nt", "pwd", "grp", "spwd", "crypt",
}

BLOCKED_CALLS = {
    "__import__", "eval", "exec", "compile", "open", "breakpoint", "getattr",
    "setattr", "delattr", "globals", "locals", "vars", "dir", "memoryview",
    "exit", "quit", "help", "license", "credits", "copyright",
}

BLOCKED_ATTRS = {
    "__subclasses__", "__bases__", "__mro__", "__class__", "__globals__",
    "__builtins__", "__code__", "__closure__", "__dict__", "__import__",
    "__loader__", "__spec__", "__reduce__", "__reduce_ex__", "__getattribute__",
    "__setattr__", "__delattr__", "__init_subclass__", "gi_frame", "cr_frame",
    "ag_frame", "f_globals", "f_locals", "f_builtins", "f_back",
    "modules", "meta_path", "path_hooks", "_getframe", "_current_frames",
}

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
ROOT_DIR = os.path.dirname(BASE_DIR)
SEED_VAULT_PATH = os.path.join(BASE_DIR, "_seed_testcases.json")
TMP_VAULT_PATH = "/tmp/tt_judge_testcases.json"


def _load_firebase_config() -> dict:
    env_api_key = (
        os.environ.get("FIREBASE_API_KEY") or os.environ.get("VITE_FIREBASE_API_KEY") or ""
    ).strip()
    env_project_id = (
        os.environ.get("FIREBASE_PROJECT_ID") or os.environ.get("VITE_FIREBASE_PROJECT_ID") or ""
    ).strip()
    env_db_id = (
        os.environ.get("FIREBASE_DATABASE_ID") or os.environ.get("VITE_FIREBASE_DATABASE_ID") or ""
    ).strip()

    if env_api_key and env_project_id:
        return {
            "apiKey": env_api_key,
            "projectId": env_project_id,
            "firestoreDatabaseId": env_db_id or "(default)",
        }

    for candidate in (
        os.path.join(ROOT_DIR, "firebase-applet-config.json"),
        os.path.join(os.getcwd(), "firebase-applet-config.json"),
    ):
        if os.path.exists(candidate):
            with open(candidate, "r", encoding="utf-8") as fh:
                return json.load(fh)

    return {
        "apiKey": env_api_key,
        "projectId": env_project_id,
        "firestoreDatabaseId": env_db_id or "(default)",
    }


FIREBASE_CONFIG = _load_firebase_config()


def _load_seed_vault() -> dict:
    if os.path.exists(SEED_VAULT_PATH):
        with open(SEED_VAULT_PATH, "r", encoding="utf-8") as fh:
            return json.load(fh)
    return {}


SEED_VAULT = _load_seed_vault()


def _read_tmp_vault() -> dict:
    if not os.path.exists(TMP_VAULT_PATH):
        return {}
    try:
        with open(TMP_VAULT_PATH, "r", encoding="utf-8") as fh:
            data = json.load(fh)
            return data if isinstance(data, dict) else {}
    except Exception:
        return {}


def _write_tmp_vault(data: dict) -> None:
    try:
        with open(TMP_VAULT_PATH, "w", encoding="utf-8") as fh:
            json.dump(data, fh, ensure_ascii=False)
    except Exception:
        pass


def get_test_cases(problem_id: str) -> list:
    tmp = _read_tmp_vault()
    if problem_id in tmp:
        return tmp[problem_id]
    return SEED_VAULT.get(problem_id, [])


def save_test_cases(problem_id: str, test_cases: list) -> list:
    if not re.match(r"^[a-zA-Z0-9_-]{1,128}$", problem_id):
        raise ValueError("Mã bài tập không hợp lệ.")
    if len(test_cases) > 100:
        raise ValueError("Tối đa 100 test case cho mỗi bài tập.")
    cleaned = []
    for idx, tc in enumerate(test_cases):
        inp = str(tc.get("input", ""))
        exp = str(tc.get("expectedOutput", ""))
        if len(inp) > 256 * 1024 or len(exp) > 256 * 1024:
            raise ValueError(f"Test case #{idx + 1} vượt quá kích thước 256KB.")
        cleaned.append({
            "ordinal": idx + 1,
            "input": inp,
            "expectedOutput": exp,
            "weight": max(1, min(1000, int(tc.get("weight", 10) or 10))),
            "isSample": bool(tc.get("isSample", False)),
        })
    tmp = _read_tmp_vault()
    tmp[problem_id] = cleaned
    _write_tmp_vault(tmp)
    return cleaned


def delete_test_cases(problem_id: str) -> None:
    tmp = _read_tmp_vault()
    tmp[problem_id] = []
    _write_tmp_vault(tmp)


def validate_python_ast(code: str) -> tuple[bool, str]:
    try:
        tree = ast.parse(code, filename="<submission>", mode="exec")
    except SyntaxError as exc:
        line_info = f" (dòng {exc.lineno})" if exc.lineno else ""
        return False, f"Lỗi cú pháp Python{line_info}: {exc.msg}"
    except Exception as exc:
        return False, f"Lỗi phân tích mã nguồn: {exc}"

    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                root = alias.name.split(".")[0]
                if root in BLOCKED_MODULES:
                    return False, f"Module bị chặn bởi chính sách sandbox: '{root}'"
        elif isinstance(node, ast.ImportFrom):
            root = (node.module or "").split(".")[0]
            if root in BLOCKED_MODULES:
                return False, f"Module bị chặn bởi chính sách sandbox: '{root}'"
        elif isinstance(node, ast.Call):
            if isinstance(node.func, ast.Name) and node.func.id in BLOCKED_CALLS:
                return False, f"Hàm bị chặn bởi chính sách sandbox: '{node.func.id}()'"
            if isinstance(node.func, ast.Attribute) and node.func.attr in BLOCKED_ATTRS:
                return False, f"Thuộc tính bị chặn bởi chính sách sandbox: '.{node.func.attr}'"
        elif isinstance(node, ast.Attribute):
            if node.attr in BLOCKED_ATTRS:
                return False, f"Truy cập thuộc tính nội bộ bị chặn: '.{node.attr}'"
        elif isinstance(node, ast.Name):
            if node.id in ("__builtins__", "__loader__", "__spec__", "__import__"):
                return False, f"Định danh nội bộ bị chặn: '{node.id}'"

    return True, ""


def normalize_output(raw: str) -> str:
    lines = raw.replace("\r\n", "\n").replace("\r", "\n").split("\n")
    trimmed = [line.rstrip(" \t") for line in lines]
    while trimmed and trimmed[-1] == "":
        trimmed.pop()
    return "\n".join(trimmed)


SANDBOX_WRAPPER_TEMPLATE = r'''
import os, sys, time, resource, traceback, tracemalloc

TIME_LIMIT_SEC = {time_limit_sec}
MEM_LIMIT_BYTES = {mem_limit_bytes}
METRICS_FILE = {metrics_file!r}
USER_CODE_PATH = {user_code_path!r}

def apply_limits():
    try:
        cpu_limit = max(1, int(TIME_LIMIT_SEC + 1))
        resource.setrlimit(resource.RLIMIT_CPU, (cpu_limit, cpu_limit))
    except Exception:
        pass
    try:
        base_rss_bytes = int(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss) * 1024
        as_limit = max(
            MEM_LIMIT_BYTES + (512 * 1024 * 1024),
            base_rss_bytes + MEM_LIMIT_BYTES + (256 * 1024 * 1024),
        )
        resource.setrlimit(resource.RLIMIT_AS, (as_limit, as_limit))
    except Exception:
        pass
    try:
        resource.setrlimit(resource.RLIMIT_CORE, (0, 0))
    except Exception:
        pass

with open(USER_CODE_PATH, "r", encoding="utf-8") as _fh:
    _user_src = _fh.read()

_compiled = compile(_user_src, "solution.py", "exec")
_base_rss_kb = int(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss)

apply_limits()
tracemalloc.start()

_allowed_builtin_names = [
    "abs", "all", "any", "ascii", "bin", "bool", "bytearray", "bytes", "callable",
    "chr", "classmethod", "complex", "dict", "divmod", "enumerate", "filter",
    "float", "format", "frozenset", "hash", "hex", "id", "input", "int",
    "isinstance", "issubclass", "iter", "len", "list", "map", "max", "min",
    "next", "object", "oct", "ord", "pow", "print", "property", "range", "repr",
    "reversed", "round", "set", "slice", "sorted", "staticmethod", "str", "sum",
    "super", "tuple", "type", "zip",
    "Exception", "BaseException", "ArithmeticError", "AssertionError",
    "AttributeError", "EOFError", "FloatingPointError", "GeneratorExit",
    "IndexError", "KeyError", "LookupError", "MemoryError", "NameError",
    "NotImplementedError", "OverflowError", "RecursionError", "RuntimeError",
    "StopIteration", "SyntaxError", "TypeError", "ValueError", "ZeroDivisionError",
]
_orig_builtins = __builtins__ if isinstance(__builtins__, dict) else __builtins__.__dict__
_safe_builtins = {{name: _orig_builtins[name] for name in _allowed_builtin_names if name in _orig_builtins}}

_blocked = {blocked_modules!r}
_orig_import = _orig_builtins["__import__"]
def _safe_import(name, globals=None, locals=None, fromlist=(), level=0):
    root = str(name).split(".")[0]
    if root in _blocked:
        raise ImportError(f"Module '{{root}}' bị chặn bởi sandbox.")
    return _orig_import(name, globals, locals, fromlist, level)

_safe_builtins["__import__"] = _safe_import
_safe_builtins["__build_class__"] = _orig_builtins["__build_class__"]
_safe_builtins["__name__"] = "__main__"

_sandbox_globals = {{"__builtins__": _safe_builtins, "__name__": "__main__"}}

_start = time.perf_counter()
_err_kind = ""
_err_msg = ""

try:
    exec(_compiled, _sandbox_globals, _sandbox_globals)
except MemoryError:
    _err_kind = "MLE"
    _err_msg = "MemoryError: Chương trình vượt quá giới hạn bộ nhớ."
except RecursionError as e:
    _err_kind = "RE"
    _err_msg = f"RecursionError: {{e}}"
except BaseException as e:
    _err_kind = "RE"
    _tb = traceback.format_exception_only(type(e), e)
    _err_msg = "".join(_tb).strip()

_elapsed_ms = int((time.perf_counter() - _start) * 1000)
_, _traced_peak = tracemalloc.get_traced_memory()
tracemalloc.stop()
_after_rss_kb = int(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss)
_rss_delta_kb = max(0, _after_rss_kb - _base_rss_kb)
_mem_kb = max(128, int(_traced_peak / 1024) + 1024, _rss_delta_kb)

try:
    with open(METRICS_FILE, "w", encoding="utf-8") as _mf:
        _mf.write(f"{{_elapsed_ms}}|{{_mem_kb}}|{{_err_kind}}|{{_err_msg.replace(chr(10), ' ')[:400]}}")
except Exception:
    pass
'''


def run_python_sandbox(
    code: str,
    stdin_data: str,
    time_limit_ms: int,
    memory_limit_mb: int,
    skip_ast_check: bool = False,
) -> dict:
    if not skip_ast_check:
        ok, reason = validate_python_ast(code)
        if not ok:
            return {
                "status": "CE",
                "stdout": "",
                "stderr": reason,
                "execTimeMs": 0,
                "memoryKb": 0,
                "message": reason,
            }

    tmp_dir = tempfile.mkdtemp(prefix="tt-vjudge-")
    try:
        user_code_path = os.path.join(tmp_dir, "solution.py")
        metrics_path = os.path.join(tmp_dir, "metrics.txt")
        runner_path = os.path.join(tmp_dir, "runner.py")

        with open(user_code_path, "w", encoding="utf-8") as fh:
            fh.write(code)

        wrapper_src = SANDBOX_WRAPPER_TEMPLATE.format(
            time_limit_sec=max(0.5, time_limit_ms / 1000.0),
            mem_limit_bytes=max(32, memory_limit_mb) * 1024 * 1024,
            metrics_file=metrics_path,
            user_code_path=user_code_path,
            blocked_modules=sorted(BLOCKED_MODULES),
        )
        with open(runner_path, "w", encoding="utf-8") as fh:
            fh.write(wrapper_src)

        clean_env = {
            "PATH": "/usr/local/bin:/usr/bin:/bin",
            "LANG": "C.UTF-8",
            "LC_ALL": "C.UTF-8",
            "PYTHONNOUSERSITE": "1",
            "PYTHONDONTWRITEBYTECODE": "1",
        }

        wall_timeout_sec = max(1.0, (time_limit_ms + 700) / 1000.0)
        started = time.perf_counter()
        timed_out = False
        stdout = ""
        stderr = ""
        returncode = 0

        try:
            proc = subprocess.run(
                [sys.executable, "-I", "-S", runner_path],
                input=stdin_data,
                capture_output=True,
                text=True,
                timeout=wall_timeout_sec,
                cwd=tmp_dir,
                env=clean_env,
            )
            stdout = (proc.stdout or "")[:MAX_OUTPUT_CHARS]
            stderr = (proc.stderr or "")[:MAX_OUTPUT_CHARS]
            returncode = proc.returncode
        except subprocess.TimeoutExpired as exc:
            timed_out = True
            stdout = (exc.stdout.decode("utf-8", errors="replace") if isinstance(exc.stdout, bytes) else (exc.stdout or ""))[:MAX_OUTPUT_CHARS]
            stderr = (exc.stderr.decode("utf-8", errors="replace") if isinstance(exc.stderr, bytes) else (exc.stderr or ""))[:MAX_OUTPUT_CHARS]

        wall_ms = int((time.perf_counter() - started) * 1000)

        exec_ms = wall_ms
        mem_kb = 0
        err_kind = ""
        err_msg = ""

        if os.path.exists(metrics_path):
            try:
                raw_metrics = open(metrics_path, "r", encoding="utf-8").read().strip()
                parts = raw_metrics.split("|", 3)
                if len(parts) >= 2:
                    exec_ms = int(parts[0])
                    mem_kb = int(parts[1])
                if len(parts) >= 3:
                    err_kind = parts[2]
                if len(parts) >= 4:
                    err_msg = parts[3]
            except Exception:
                pass

        if timed_out or exec_ms > time_limit_ms:
            return {
                "status": "TLE",
                "stdout": stdout,
                "stderr": stderr,
                "execTimeMs": max(exec_ms, time_limit_ms),
                "memoryKb": mem_kb,
                "message": f"Quá giới hạn thời gian ({time_limit_ms} ms).",
            }

        if err_kind == "MLE" or mem_kb > memory_limit_mb * 1024:
            return {
                "status": "MLE",
                "stdout": stdout,
                "stderr": stderr,
                "execTimeMs": exec_ms,
                "memoryKb": mem_kb,
                "message": err_msg or f"Vượt quá giới hạn bộ nhớ ({memory_limit_mb} MB).",
            }

        if err_kind == "RE" or returncode != 0:
            msg = err_msg or stderr.strip() or f"Lỗi thực thi (exit code {returncode})."
            return {
                "status": "RE",
                "stdout": stdout,
                "stderr": stderr or msg,
                "execTimeMs": exec_ms,
                "memoryKb": mem_kb,
                "message": msg[:400],
            }

        return {
            "status": "AC",
            "stdout": stdout,
            "stderr": stderr,
            "execTimeMs": exec_ms,
            "memoryKb": mem_kb,
            "message": "Thực thi thành công.",
        }
    finally:
        try:
            for name in os.listdir(tmp_dir):
                os.unlink(os.path.join(tmp_dir, name))
            os.rmdir(tmp_dir)
        except Exception:
            pass


def judge_submission(
    code: str,
    test_cases: list,
    time_limit_ms: int,
    memory_limit_mb: int,
    scoring_mode: str,
    max_score: int,
) -> dict:
    ok, reason = validate_python_ast(code)
    if not ok:
        return {
            "status": "CE",
            "score": 0,
            "maxScore": max_score,
            "execTimeMs": 0,
            "memoryKb": 0,
            "passedTests": 0,
            "totalTests": len(test_cases),
            "errorMessage": reason,
            "testResults": [],
        }

    if not test_cases:
        return {
            "status": "RE",
            "score": 0,
            "maxScore": max_score,
            "execTimeMs": 0,
            "memoryKb": 0,
            "passedTests": 0,
            "totalTests": 0,
            "errorMessage": "Bài tập chưa có bộ test case để chấm.",
            "testResults": [],
        }

    total_weight = sum(max(1, int(tc.get("weight", 1) or 1)) for tc in test_cases)
    results = []
    max_time_ms = 0
    max_mem_kb = 0
    passed = 0
    earned_weight = 0
    first_fail_status = None
    first_fail_msg = ""

    for i, tc in enumerate(test_cases):
        weight = max(1, int(tc.get("weight", 1) or 1))
        tc_max_points = (
            round((weight / total_weight) * max_score, 1)
            if scoring_mode == "weighted"
            else round(max_score / len(test_cases), 1)
        )

        run_res = run_python_sandbox(
            code=code,
            stdin_data=str(tc.get("input", "")),
            time_limit_ms=time_limit_ms,
            memory_limit_mb=memory_limit_mb,
            skip_ast_check=True,
        )

        max_time_ms = max(max_time_ms, run_res["execTimeMs"])
        max_mem_kb = max(max_mem_kb, run_res["memoryKb"])

        verdict = run_res["status"]
        msg = run_res.get("message", "")

        if verdict == "AC":
            actual = normalize_output(run_res["stdout"])
            expected = normalize_output(str(tc.get("expectedOutput", "")))
            if actual == expected:
                passed += 1
                earned_weight += weight
                msg = "Đúng kết quả"
            else:
                verdict = "WA"
                msg = "Kết quả đầu ra chưa khớp đáp án."

        if verdict != "AC" and first_fail_status is None:
            first_fail_status = verdict
            first_fail_msg = msg

        results.append({
            "ordinal": i + 1,
            "status": verdict,
            "execTimeMs": run_res["execTimeMs"],
            "memoryKb": run_res["memoryKb"],
            "pointsEarned": tc_max_points if verdict == "AC" else 0,
            "maxPoints": tc_max_points,
            "message": msg[:200],
        })

    if passed == len(test_cases):
        final_status = "AC"
        final_score = max_score
    else:
        final_status = first_fail_status or "WA"
        if scoring_mode == "weighted":
            final_score = round((earned_weight / total_weight) * max_score, 1)
        else:
            final_score = 0

    return {
        "status": final_status,
        "score": final_score,
        "maxScore": max_score,
        "execTimeMs": max_time_ms,
        "memoryKb": max_mem_kb,
        "passedTests": passed,
        "totalTests": len(test_cases),
        "errorMessage": "" if final_status == "AC" else first_fail_msg,
        "testResults": results,
    }


def verify_firebase_id_token(token: str) -> dict | None:
    api_key = FIREBASE_CONFIG.get("apiKey", "")
    if not api_key or not token:
        return None
    url = f"https://identitytoolkit.googleapis.com/v1/accounts:lookup?key={urllib.parse.quote(api_key)}"
    body = json.dumps({"idToken": token}).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=body,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=8) as resp:
            payload = json.loads(resp.read().decode("utf-8"))
            users = payload.get("users") or []
            if not users:
                return None
            u = users[0]
            return {
                "uid": u.get("localId", ""),
                "email": u.get("email", ""),
                "email_verified": bool(u.get("emailVerified", False)),
            }
    except Exception:
        return None


def verify_staff_role(user: dict, raw_token: str) -> bool:
    if user.get("email_verified") and user.get("email") == BOOTSTRAPPED_ADMIN_EMAIL:
        return True
    project_id = FIREBASE_CONFIG.get("projectId", "")
    db_id = FIREBASE_CONFIG.get("firestoreDatabaseId") or "(default)"
    uid = user.get("uid", "")
    if not project_id or not uid:
        return False
    url = (
        f"https://firestore.googleapis.com/v1/projects/{urllib.parse.quote(project_id)}"
        f"/databases/{urllib.parse.quote(db_id)}/documents/users/{urllib.parse.quote(uid)}"
    )
    req = urllib.request.Request(url, headers={"Authorization": f"Bearer {raw_token}"})
    try:
        with urllib.request.urlopen(req, timeout=8) as resp:
            payload = json.loads(resp.read().decode("utf-8"))
            role = payload.get("fields", {}).get("role", {}).get("stringValue", "")
            return role in ("admin", "teacher")
    except Exception:
        return False


class handler(BaseHTTPRequestHandler):
    def _send_json(self, status_code: int, payload: dict) -> None:
        raw = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status_code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def _read_json_body(self) -> tuple[dict | None, str | None]:
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            return None, "Invalid Content-Length"
        if length > MAX_BODY_BYTES:
            return None, "Dữ liệu gửi lên vượt quá giới hạn 2MB."
        raw = self.rfile.read(length) if length > 0 else b"{}"
        try:
            parsed = json.loads(raw.decode("utf-8"))
            if not isinstance(parsed, dict):
                return None, "Dữ liệu JSON không hợp lệ."
            return parsed, None
        except Exception:
            return None, "Không thể đọc dữ liệu JSON."

    def _extract_bearer(self) -> str:
        auth_header = self.headers.get("Authorization", "")
        if auth_header.startswith("Bearer "):
            return auth_header[7:].strip()
        return ""

    def _route_path(self) -> str:
        parsed = urllib.parse.urlparse(self.path)
        return parsed.path.rstrip("/") or "/"

    def do_GET(self) -> None:
        path = self._route_path()
        if path in ("/api/health", "/api"):
            self._send_json(200, {"ok": True, "runtime": "vercel-python"})
            return

        match = re.match(r"^/api/admin/problems/([^/]+)/test-cases$", path)
        if match:
            problem_id = urllib.parse.unquote(match.group(1))
            token = self._extract_bearer()
            user = verify_firebase_id_token(token)
            if not user:
                self._send_json(401, {"error": "Vui lòng đăng nhập để thực hiện thao tác này."})
                return
            if not verify_staff_role(user, token):
                self._send_json(403, {"error": "Chỉ Giáo viên hoặc Quản trị viên mới có quyền quản lý test case."})
                return
            self._send_json(200, {"testCases": get_test_cases(problem_id)})
            return

        self._send_json(404, {"error": "API endpoint không tồn tại."})

    def do_POST(self) -> None:
        path = self._route_path()
        body, err = self._read_json_body()
        if err or body is None:
            self._send_json(400, {"error": err or "Yêu cầu không hợp lệ."})
            return

        if path == "/api/run":
            code = body.get("code")
            stdin_data = body.get("input", "")
            if not isinstance(code, str) or not code.strip() or len(code) > MAX_CODE_CHARS:
                self._send_json(400, {"error": "Mã nguồn Python không hợp lệ hoặc vượt quá 64KB."})
                return
            if stdin_data is not None and (not isinstance(stdin_data, str) or len(stdin_data) > 128 * 1024):
                self._send_json(400, {"error": "Dữ liệu đầu vào quá lớn (tối đa 128KB)."})
                return
            try:
                safe_time = max(500, min(4000, int(body.get("timeLimitMs") or 2000)))
                safe_mem = max(64, min(512, int(body.get("memoryLimitMb") or 256)))
            except (TypeError, ValueError):
                safe_time, safe_mem = 2000, 256
            result = run_python_sandbox(
                code=code,
                stdin_data=stdin_data or "",
                time_limit_ms=safe_time,
                memory_limit_mb=safe_mem,
            )
            self._send_json(200, result)
            return

        if path == "/api/judge/submit":
            problem_id = body.get("problemId")
            code = body.get("code")
            if not isinstance(problem_id, str) or not re.match(r"^[a-zA-Z0-9_-]{1,128}$", problem_id):
                self._send_json(400, {"error": "Mã bài tập không hợp lệ."})
                return
            if not isinstance(code, str) or not code.strip() or len(code) > MAX_CODE_CHARS:
                self._send_json(400, {"error": "Mã nguồn Python không hợp lệ hoặc vượt quá 64KB."})
                return

            raw_sub_id = body.get("submissionId")
            safe_sub_id = (
                raw_sub_id
                if isinstance(raw_sub_id, str) and re.match(r"^[a-zA-Z0-9_-]{1,128}$", raw_sub_id)
                else f"sub_{uuid.uuid4().hex[:12]}"
            )
            try:
                safe_time = max(200, min(10000, int(body.get("timeLimitMs") or 1000)))
                safe_mem = max(32, min(1024, int(body.get("memoryLimitMb") or 256)))
                safe_max_score = max(1, min(1000, int(body.get("maxScore") or 100)))
            except (TypeError, ValueError):
                safe_time, safe_mem, safe_max_score = 1000, 256, 100
            safe_mode = "weighted" if body.get("scoringMode") == "weighted" else "all_or_nothing"

            test_cases = get_test_cases(problem_id)
            if not test_cases:
                self._send_json(400, {
                    "error": "Bài tập này chưa có bộ test case trên máy chấm. Nếu bạn mới tạo bài trên Admin, hãy cấu hình máy chấm Docker (VITE_JUDGE_API_URL) để lưu test case lâu dài."
                })
                return

            result = judge_submission(
                code=code,
                test_cases=test_cases,
                time_limit_ms=safe_time,
                memory_limit_mb=safe_mem,
                scoring_mode=safe_mode,
                max_score=safe_max_score,
            )
            self._send_json(200, {
                "jobId": str(uuid.uuid4()),
                "submissionId": safe_sub_id,
                **result,
            })
            return

        self._send_json(404, {"error": "API endpoint không tồn tại."})

    def do_PUT(self) -> None:
        path = self._route_path()
        match = re.match(r"^/api/admin/problems/([^/]+)/test-cases$", path)
        if not match:
            self._send_json(404, {"error": "API endpoint không tồn tại."})
            return

        token = self._extract_bearer()
        user = verify_firebase_id_token(token)
        if not user:
            self._send_json(401, {"error": "Vui lòng đăng nhập."})
            return
        if not verify_staff_role(user, token):
            self._send_json(403, {"error": "Chỉ Giáo viên hoặc Quản trị viên mới có quyền quản lý test case."})
            return

        body, err = self._read_json_body()
        if err or body is None or not isinstance(body.get("testCases"), list):
            self._send_json(400, {"error": err or "Danh sách test case không hợp lệ."})
            return

        problem_id = urllib.parse.unquote(match.group(1))
        try:
            saved = save_test_cases(problem_id, body["testCases"])
            self._send_json(200, {"testCases": saved, "count": len(saved)})
        except ValueError as exc:
            self._send_json(400, {"error": str(exc)})

    def do_DELETE(self) -> None:
        path = self._route_path()
        match = re.match(r"^/api/admin/problems/([^/]+)/test-cases$", path)
        if not match:
            self._send_json(404, {"error": "API endpoint không tồn tại."})
            return

        token = self._extract_bearer()
        user = verify_firebase_id_token(token)
        if not user:
            self._send_json(401, {"error": "Vui lòng đăng nhập."})
            return
        if not verify_staff_role(user, token):
            self._send_json(403, {"error": "Chỉ Giáo viên hoặc Quản trị viên mới có quyền quản lý test case."})
            return

        problem_id = urllib.parse.unquote(match.group(1))
        delete_test_cases(problem_id)
        self._send_json(200, {"ok": True})
