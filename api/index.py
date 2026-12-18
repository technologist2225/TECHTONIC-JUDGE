"""
TechTonic Judge — Vercel Python Serverless API
Implements /api/health, /api/run, /api/judge/submit, and /api/admin/problems/:id/test-cases
using pure Python 3 standard library (zero pip dependencies required on Vercel).
"""

from http.server import BaseHTTPRequestHandler
import ast
import base64
import hashlib
import hmac
import json
import os
import re
import secrets
import subprocess
import sys
import tempfile
import time
import urllib.parse
import uuid

MAX_BODY_BYTES = 2 * 1024 * 1024
MAX_CODE_CHARS = 65536
MAX_OUTPUT_CHARS = 256 * 1024
SESSION_COOKIE_NAME = "tt_judge_session"
SESSION_TTL_SEC = 7 * 24 * 60 * 60
SESSION_TTL_MS = SESSION_TTL_SEC * 1000
CSRF_HEADER_VALUE = "TechTonicJudge"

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
TMP_AUTH_STATE_PATH = "/tmp/tt_judge_auth_state.json"
TMP_SUBMISSIONS_STORE_PATH = "/tmp/tt_judge_submissions_store.json"

def _resolve_session_signing_key() -> bytes:
    explicit = os.environ.get("SESSION_SECRET", "").strip()
    if explicit:
        return explicit.encode("utf-8")
    env_seed = (
        os.environ.get("ADMIN_PASSWORD", "").strip()
        or os.environ.get("MEMBER_DEFAULT_PASSWORD", "").strip()
    )
    if env_seed:
        return hmac.new(
            env_seed.encode("utf-8"),
            b"techtonic-session-signing-v1",
            hashlib.sha256,
        ).hexdigest().encode("utf-8")
    return secrets.token_hex(32).encode("utf-8")


SESSION_SIGNING_KEY = _resolve_session_signing_key()


def _load_roster() -> list[dict]:
    for candidate in (
        os.path.join(ROOT_DIR, "data", "members-roster.json"),
        os.path.join(os.getcwd(), "data", "members-roster.json"),
    ):
        if os.path.exists(candidate):
            with open(candidate, "r", encoding="utf-8") as fh:
                data = json.load(fh)
                if isinstance(data, list):
                    return data
    return []


ROSTER = _load_roster()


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


def _b64url_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64url_decode(raw: str) -> bytes:
    pad = "=" * (-len(raw) % 4)
    return base64.urlsafe_b64decode((raw + pad).encode("ascii"))


def _hash_password(plain: str) -> str:
    salt = secrets.token_hex(16)
    derived = hashlib.scrypt(
        plain.encode("utf-8"),
        salt=salt.encode("utf-8"),
        n=16384,
        r=8,
        p=1,
        dklen=64,
    ).hex()
    return f"scrypt${salt}${derived}"


def _verify_password_hash(plain: str, stored: str) -> bool:
    parts = stored.split("$")
    if len(parts) != 3 or parts[0] != "scrypt":
        return False
    _, salt, expected_hex = parts
    try:
        derived = hashlib.scrypt(
            plain.encode("utf-8"),
            salt=salt.encode("utf-8"),
            n=16384,
            r=8,
            p=1,
            dklen=64,
        )
        expected = bytes.fromhex(expected_hex)
        return hmac.compare_digest(derived, expected)
    except Exception:
        return False


def _read_json_file(path: str, default: dict) -> dict:
    if not os.path.exists(path):
        return dict(default)
    try:
        with open(path, "r", encoding="utf-8") as fh:
            data = json.load(fh)
            return data if isinstance(data, dict) else dict(default)
    except Exception:
        return dict(default)


def _write_json_file(path: str, payload: dict) -> None:
    tmp = f"{path}.{secrets.token_hex(4)}.tmp"
    with open(tmp, "w", encoding="utf-8") as fh:
        json.dump(payload, fh, ensure_ascii=False)
    os.replace(tmp, path)


def _find_account_by_username(username: str) -> dict | None:
    clean = username.strip().lower()
    for acc in ROSTER:
        if str(acc.get("username", "")).lower() == clean:
            return acc
    return None


def _find_account_by_uid(uid: str) -> dict | None:
    for acc in ROSTER:
        if acc.get("uid") == uid:
            return acc
    return None


def _create_session_token(account: dict) -> str:
    payload = {
        "uid": account["uid"],
        "username": account["username"],
        "displayName": account["displayName"],
        "className": account["className"],
        "role": account["role"],
        "exp": int(time.time() * 1000) + SESSION_TTL_MS,
    }
    encoded = _b64url_encode(json.dumps(payload, ensure_ascii=False).encode("utf-8"))
    sig = _b64url_encode(
        hmac.new(SESSION_SIGNING_KEY, encoded.encode("ascii"), hashlib.sha256).digest()
    )
    return f"{encoded}.{sig}"


def _verify_session_token(token: str) -> dict | None:
    if not token or "." not in token:
        return None
    encoded, sig = token.split(".", 1)
    if not encoded or not sig:
        return None
    expected_sig = _b64url_encode(
        hmac.new(SESSION_SIGNING_KEY, encoded.encode("ascii"), hashlib.sha256).digest()
    )
    if not hmac.compare_digest(sig, expected_sig):
        return None
    try:
        payload = json.loads(_b64url_decode(encoded).decode("utf-8"))
        if not isinstance(payload, dict) or not isinstance(payload.get("uid"), str):
            return None
        if int(time.time() * 1000) > int(payload.get("exp", 0)):
            return None
        return payload
    except Exception:
        return None


def _read_store() -> dict:
    data = _read_json_file(
        TMP_SUBMISSIONS_STORE_PATH,
        {"submissions": [], "contestParticipants": {}},
    )
    if not isinstance(data.get("submissions"), list):
        data["submissions"] = []
    if not isinstance(data.get("contestParticipants"), dict):
        data["contestParticipants"] = {}
    return data


def _build_member_stats(uid: str) -> dict | None:
    acc = _find_account_by_uid(uid)
    if not acc:
        return None
    store = _read_store()
    mine = [s for s in store["submissions"] if s.get("userId") == uid]
    best_by_prob: dict[str, float] = {}
    solved: set[str] = set()
    ac_count = 0
    for s in mine:
        pid = str(s.get("problemId", ""))
        sc = float(s.get("score", 0))
        if s.get("status") == "AC":
            ac_count += 1
            solved.add(pid)
        if sc > best_by_prob.get(pid, 0):
            best_by_prob[pid] = sc
    return {
        "uid": acc["uid"],
        "displayName": acc["displayName"],
        "handle": acc["username"],
        "role": acc["role"],
        "solvedCount": len(solved),
        "totalSubmissions": len(mine),
        "acSubmissions": ac_count,
        "totalScore": round(sum(best_by_prob.values()), 1),
        "solvedProblemIds": list(solved),
        "updatedAt": int(time.time() * 1000),
    }


def _build_leaderboard() -> list[dict]:
    store = _read_store()
    members = [a for a in ROSTER if a.get("role") != "admin"]
    rows: list[dict] = []
    for m in members:
        mine = [s for s in store["submissions"] if s.get("userId") == m["uid"]]
        best_by_prob: dict[str, float] = {}
        solved: set[str] = set()
        ac_count = 0
        for s in mine:
            pid = str(s.get("problemId", ""))
            sc = float(s.get("score", 0))
            if s.get("status") == "AC":
                ac_count += 1
                solved.add(pid)
            if sc > best_by_prob.get(pid, 0):
                best_by_prob[pid] = sc
        rows.append({
            "stt": m["stt"],
            "uid": m["uid"],
            "displayName": m["displayName"],
            "handle": m["username"],
            "className": m["className"],
            "role": m["role"],
            "solvedCount": len(solved),
            "totalSubmissions": len(mine),
            "acSubmissions": ac_count,
            "totalScore": round(sum(best_by_prob.values()), 1),
            "solvedProblemIds": list(solved),
            "updatedAt": int(time.time() * 1000),
        })
    rows.sort(
        key=lambda r: (
            -r["totalScore"],
            -r["solvedCount"],
            -(r["acSubmissions"] / r["totalSubmissions"] if r["totalSubmissions"] else 0),
            r["stt"],
        )
    )
    return rows


def _build_admin_overview() -> dict:
    store = _read_store()
    members = sorted(
        [a for a in ROSTER if a.get("role") != "admin"],
        key=lambda a: a.get("stt", 0),
    )
    summaries = []
    for m in members:
        mine = sorted(
            [s for s in store["submissions"] if s.get("userId") == m["uid"]],
            key=lambda s: s.get("createdAtMs", 0),
            reverse=True,
        )
        best_score: dict[str, float] = {}
        status_by_prob: dict[str, str] = {}
        solved: set[str] = set()
        ac_count = 0
        for s in mine:
            pid = str(s.get("problemId", ""))
            sc = float(s.get("score", 0))
            st = str(s.get("status", "WA"))
            if st == "AC":
                ac_count += 1
                solved.add(pid)
            prev = best_score.get(pid, -1)
            if sc > prev or (sc == prev and st == "AC"):
                best_score[pid] = sc
                status_by_prob[pid] = st
        summaries.append({
            "stt": m["stt"],
            "uid": m["uid"],
            "username": m["username"],
            "displayName": m["displayName"],
            "className": m["className"],
            "solvedCount": len(solved),
            "totalScore": round(sum(best_score.values()), 1),
            "totalSubmissions": len(mine),
            "acSubmissions": ac_count,
            "lastSubmissionAtMs": mine[0].get("createdAtMs") if mine else None,
            "bestScoreByProblem": best_score,
            "statusByProblem": status_by_prob,
        })
    return {
        "members": summaries,
        "submissions": store["submissions"][:300],
    }


def _verify_credentials(username: str, password: str) -> tuple[dict | None, str | None]:
    acc = _find_account_by_username(username)
    if not acc:
        return None, "Tên tài khoản hoặc mật khẩu không chính xác."
    clean = password.strip()
    if not clean:
        return None, "Vui lòng nhập mật khẩu."

    state = _read_json_file(TMP_AUTH_STATE_PATH, {})
    if acc.get("role") == "admin":
        env_admin = os.environ.get("ADMIN_PASSWORD", "").strip()
        if env_admin:
            if hmac.compare_digest(clean, env_admin):
                return acc, None
            return None, "Mật khẩu Admin chưa chính xác."
        stored_hash = state.get("adminPasswordHash")
        if not stored_hash:
            return None, "Chưa thiết lập mật khẩu Admin lần đầu. Hãy chuyển sang mục Thiết lập Admin."
        if _verify_password_hash(clean, stored_hash):
            return acc, None
        return None, "Mật khẩu Admin chưa chính xác."

    custom_hashes = state.get("memberPasswordHashes") or {}
    if acc["uid"] in custom_hashes:
        if _verify_password_hash(clean, custom_hashes[acc["uid"]]):
            return acc, None
        return None, "Tên tài khoản hoặc mật khẩu không chính xác."

    env_member = os.environ.get("MEMBER_DEFAULT_PASSWORD", "").strip()
    if env_member:
        if hmac.compare_digest(clean, env_member):
            return acc, None
        return None, "Tên tài khoản hoặc mật khẩu không chính xác."

    if hmac.compare_digest(clean.upper(), str(acc.get("className", "")).upper()):
        return acc, None
    return None, "Tên tài khoản hoặc mật khẩu không chính xác."


class handler(BaseHTTPRequestHandler):
    def _send_json(
        self,
        status_code: int,
        payload: dict,
        extra_headers: list[tuple[str, str]] | None = None,
    ) -> None:
        raw = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status_code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        if extra_headers:
            for k, v in extra_headers:
                self.send_header(k, v)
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

    def _parse_cookies(self) -> dict[str, str]:
        raw = self.headers.get("Cookie", "")
        result: dict[str, str] = {}
        if not raw:
            return result
        for part in raw.split(";"):
            if "=" not in part:
                continue
            k, v = part.split("=", 1)
            key = k.strip()
            if not key:
                continue
            result[key] = urllib.parse.unquote(v.strip())
        return result

    def _extract_session_token(self) -> tuple[str, str]:
        auth_header = self.headers.get("Authorization", "")
        if auth_header.startswith("Bearer "):
            bearer = auth_header[7:].strip()
            if bearer:
                return bearer, "bearer"
        cookies = self._parse_cookies()
        cookie_token = cookies.get(SESSION_COOKIE_NAME, "").strip()
        if cookie_token:
            return cookie_token, "cookie"
        return "", "none"

    def _is_https_request(self) -> bool:
        proto = (self.headers.get("X-Forwarded-Proto") or "").lower()
        if any(p.strip() == "https" for p in proto.split(",")):
            return True
        return bool(os.environ.get("VERCEL"))

    def _build_session_cookie(self, value: str, max_age_sec: int) -> str:
        attrs = [
            f"{SESSION_COOKIE_NAME}={urllib.parse.quote(value, safe='')}",
            "Path=/",
            "HttpOnly",
            f"Max-Age={max(0, int(max_age_sec))}",
        ]
        if self._is_https_request():
            attrs.extend(["Secure", "SameSite=None", "Partitioned"])
        else:
            attrs.append("SameSite=Lax")
        return "; ".join(attrs)

    def _verify_cookie_csrf(self) -> bool:
        method = (self.command or "GET").upper()
        if method in ("GET", "HEAD", "OPTIONS"):
            return True
        if (self.headers.get("X-Requested-With") or "").strip() == CSRF_HEADER_VALUE:
            return True
        origin = (self.headers.get("Origin") or "").strip()
        host = (
            (self.headers.get("X-Forwarded-Host") or self.headers.get("Host") or "")
            .split(",")[0]
            .strip()
            .lower()
        )
        if origin and host:
            try:
                if urllib.parse.urlparse(origin).netloc.lower() == host:
                    return True
            except Exception:
                return False
        return False

    def _require_session(self) -> dict | None:
        token, source = self._extract_session_token()
        if source == "cookie" and not self._verify_cookie_csrf():
            self._send_json(
                403,
                {"error": "Yêu cầu không hợp lệ (kiểm tra nguồn gốc thất bại). Vui lòng tải lại trang."},
            )
            return None
        session = _verify_session_token(token)
        if not session:
            extra = [("Set-Cookie", self._build_session_cookie("", 0))] if source == "cookie" else None
            self._send_json(
                401,
                {"error": "Vui lòng đăng nhập tài khoản CLB TechTonic để thực hiện thao tác này."},
                extra_headers=extra,
            )
            return None
        return session

    def _require_admin(self) -> dict | None:
        session = self._require_session()
        if not session:
            return None
        if session.get("role") not in ("admin", "teacher"):
            self._send_json(
                403,
                {"error": "Chỉ tài khoản Quản trị viên (ADMIN) mới có quyền truy cập mục này."},
            )
            return None
        return session

    def _route_parts(self) -> tuple[str, dict[str, str]]:
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path.rstrip("/") or "/"
        qs = {k: v[0] for k, v in urllib.parse.parse_qs(parsed.query).items() if v}
        return path, qs

    def do_GET(self) -> None:
        path, qs = self._route_parts()

        if path in ("/api/health", "/api"):
            self._send_json(200, {"ok": True, "runtime": "vercel-python"})
            return

        if path == "/api/auth/status":
            state = _read_json_file(TMP_AUTH_STATE_PATH, {})
            env_admin = os.environ.get("ADMIN_PASSWORD", "").strip()
            env_member = os.environ.get("MEMBER_DEFAULT_PASSWORD", "").strip()
            members = sorted(
                [
                    {
                        "stt": a["stt"],
                        "uid": a["uid"],
                        "username": a["username"],
                        "displayName": a["displayName"],
                        "className": a["className"],
                    }
                    for a in ROSTER
                    if a.get("role") != "admin"
                ],
                key=lambda x: x["stt"],
            )
            self._send_json(200, {
                "needsAdminSetup": (not env_admin) and (not state.get("adminPasswordHash")),
                "hasCustomMemberPassword": bool(env_member),
                "adminPasswordManagedByEnv": bool(env_admin),
                "members": members,
            })
            return

        if path == "/api/auth/me":
            session = self._require_session()
            if not session:
                return
            acc = _find_account_by_uid(session["uid"])
            if not acc:
                self._send_json(
                    401,
                    {"error": "Tài khoản không tồn tại."},
                    extra_headers=[("Set-Cookie", self._build_session_cookie("", 0))],
                )
                return
            fresh_token = _create_session_token(acc)
            self._send_json(
                200,
                {
                    "token": fresh_token,
                    "user": acc,
                    "stats": _build_member_stats(acc["uid"]),
                },
                extra_headers=[("Set-Cookie", self._build_session_cookie(fresh_token, SESSION_TTL_SEC))],
            )
            return

        if path == "/api/submissions":
            store = _read_store()
            uid = qs.get("userId", "").strip()
            pid = qs.get("problemId", "").strip()
            cid = qs.get("contestId", "").strip()
            try:
                lim = max(1, min(500, int(qs.get("limit", "100"))))
            except ValueError:
                lim = 100
            rows = []
            for s in store["submissions"]:
                if uid and s.get("userId") != uid:
                    continue
                if pid and s.get("problemId") != pid:
                    continue
                if cid and s.get("contestId") != cid:
                    continue
                clean_row = {k: v for k, v in s.items() if k != "code"}
                rows.append(clean_row)
            rows.sort(key=lambda r: r.get("createdAtMs", 0), reverse=True)
            self._send_json(200, {"submissions": rows[:lim]})
            return

        src_match = re.match(r"^/api/submissions/([^/]+)/source$", path)
        if src_match:
            session = self._require_session()
            if not session:
                return
            sub_id = urllib.parse.unquote(src_match.group(1))
            store = _read_store()
            found = next((s for s in store["submissions"] if s.get("id") == sub_id), None)
            if not found:
                self._send_json(404, {"error": "Không tìm thấy bài nộp."})
                return
            if session.get("role") not in ("admin", "teacher") and found.get("userId") != session.get("uid"):
                self._send_json(403, {"error": "Chỉ chủ bài nộp hoặc Quản trị viên mới được xem mã nguồn."})
                return
            self._send_json(200, {"code": found.get("code", "")})
            return

        if path == "/api/leaderboard":
            self._send_json(200, {"leaderboard": _build_leaderboard()})
            return

        part_match = re.match(r"^/api/contests/([^/]+)/participants$", path)
        if part_match:
            cid = urllib.parse.unquote(part_match.group(1))
            store = _read_store()
            self._send_json(200, {"participants": store["contestParticipants"].get(cid, [])})
            return

        if path == "/api/admin/overview":
            if not self._require_admin():
                return
            self._send_json(200, _build_admin_overview())
            return

        match = re.match(r"^/api/admin/problems/([^/]+)/test-cases$", path)
        if match:
            if not self._require_admin():
                return
            problem_id = urllib.parse.unquote(match.group(1))
            self._send_json(200, {"testCases": get_test_cases(problem_id)})
            return

        self._send_json(404, {"error": "API endpoint không tồn tại."})

    def do_POST(self) -> None:
        path, _ = self._route_parts()
        body, err = self._read_json_body()
        if err or body is None:
            self._send_json(400, {"error": err or "Yêu cầu không hợp lệ."})
            return

        if path == "/api/auth/setup-admin":
            password = body.get("password")
            if not isinstance(password, str) or len(password.strip()) < 6 or len(password.strip()) > 128:
                self._send_json(400, {"error": "Mật khẩu Admin phải dài từ 6 đến 128 ký tự."})
                return
            if os.environ.get("ADMIN_PASSWORD", "").strip():
                self._send_json(400, {"error": "Mật khẩu Admin đã được cấu hình sẵn trên máy chủ."})
                return
            state = _read_json_file(TMP_AUTH_STATE_PATH, {})
            if state.get("adminPasswordHash"):
                self._send_json(400, {"error": "Mật khẩu Admin đã được thiết lập trước đó."})
                return
            state["adminPasswordHash"] = _hash_password(password.strip())
            _write_json_file(TMP_AUTH_STATE_PATH, state)
            admin_acc = _find_account_by_uid("admin")
            if not admin_acc:
                self._send_json(500, {"error": "Không tìm thấy tài khoản Admin."})
                return
            token = _create_session_token(admin_acc)
            self._send_json(
                200,
                {
                    "token": token,
                    "user": admin_acc,
                    "stats": _build_member_stats("admin"),
                },
                extra_headers=[("Set-Cookie", self._build_session_cookie(token, SESSION_TTL_SEC))],
            )
            return

        if path == "/api/auth/login":
            username = body.get("username")
            password = body.get("password")
            if not isinstance(username, str) or not isinstance(password, str):
                self._send_json(400, {"error": "Vui lòng nhập đầy đủ tên tài khoản và mật khẩu."})
                return
            acc, login_err = _verify_credentials(username, password)
            if login_err or not acc:
                self._send_json(401, {"error": login_err or "Đăng nhập thất bại."})
                return
            token = _create_session_token(acc)
            self._send_json(
                200,
                {
                    "token": token,
                    "user": acc,
                    "stats": _build_member_stats(acc["uid"]),
                },
                extra_headers=[("Set-Cookie", self._build_session_cookie(token, SESSION_TTL_SEC))],
            )
            return

        if path == "/api/auth/logout":
            _, source = self._extract_session_token()
            if source == "cookie" and not self._verify_cookie_csrf():
                self._send_json(
                    403,
                    {"error": "Yêu cầu không hợp lệ (kiểm tra nguồn gốc thất bại). Vui lòng tải lại trang."},
                )
                return
            self._send_json(
                200,
                {"ok": True},
                extra_headers=[("Set-Cookie", self._build_session_cookie("", 0))],
            )
            return

        if path == "/api/auth/change-password":
            session = self._require_session()
            if not session:
                return
            current_pwd = body.get("currentPassword")
            new_pwd = body.get("newPassword")
            if not isinstance(current_pwd, str) or not isinstance(new_pwd, str):
                self._send_json(400, {"error": "Vui lòng nhập đầy đủ mật khẩu hiện tại và mật khẩu mới."})
                return
            acc = _find_account_by_uid(session["uid"])
            if not acc:
                self._send_json(401, {"error": "Tài khoản không tồn tại."})
                return
            verified_acc, verify_err = _verify_credentials(acc["username"], current_pwd)
            if verify_err or not verified_acc:
                self._send_json(400, {"error": "Mật khẩu hiện tại chưa chính xác."})
                return
            clean_new = new_pwd.strip()
            min_len = 6 if acc.get("role") == "admin" else 4
            if len(clean_new) < min_len or len(clean_new) > 128:
                self._send_json(400, {"error": f"Mật khẩu mới phải dài từ {min_len} đến 128 ký tự."})
                return
            if clean_new == current_pwd.strip():
                self._send_json(400, {"error": "Mật khẩu mới phải khác mật khẩu hiện tại."})
                return
            state = _read_json_file(TMP_AUTH_STATE_PATH, {})
            if acc.get("role") == "admin":
                if os.environ.get("ADMIN_PASSWORD", "").strip():
                    self._send_json(400, {
                        "error": "Mật khẩu Admin đang được cấu hình cố định qua biến môi trường ADMIN_PASSWORD trên máy chủ."
                    })
                    return
                state["adminPasswordHash"] = _hash_password(clean_new)
            else:
                hashes = state.get("memberPasswordHashes") or {}
                hashes[acc["uid"]] = _hash_password(clean_new)
                state["memberPasswordHashes"] = hashes
            _write_json_file(TMP_AUTH_STATE_PATH, state)
            self._send_json(200, {"ok": True})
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
            session = self._require_session()
            if not session:
                return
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
            raw_title = body.get("problemTitle")
            safe_title = raw_title.strip()[:160] if isinstance(raw_title, str) and raw_title.strip() else problem_id
            raw_cid = body.get("contestId")
            safe_cid = raw_cid if isinstance(raw_cid, str) and re.match(r"^[a-zA-Z0-9_-]{0,128}$", raw_cid) else ""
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
                    "error": "Bài tập này chưa có bộ test case trên máy chấm."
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

            entry = {
                "id": safe_sub_id,
                "userId": session["uid"],
                "userHandle": session["username"],
                "userDisplayName": session["displayName"],
                "userClassName": session.get("className", ""),
                "problemId": problem_id,
                "problemTitle": safe_title,
                "contestId": safe_cid,
                "language": "python3",
                "status": result["status"],
                "score": result["score"],
                "maxScore": result["maxScore"],
                "execTimeMs": result["execTimeMs"],
                "memoryKb": result["memoryKb"],
                "passedTests": result["passedTests"],
                "totalTests": result["totalTests"],
                "errorMessage": str(result.get("errorMessage", ""))[:2000],
                "testResults": result.get("testResults", [])[:50],
                "code": code[:65536],
                "createdAtMs": int(time.time() * 1000),
            }
            store = _read_store()
            store["submissions"] = [entry] + [s for s in store["submissions"] if s.get("id") != safe_sub_id]
            store["submissions"] = store["submissions"][:2000]
            if safe_cid:
                existing = store["contestParticipants"].get(safe_cid, [])
                if not any(p.get("uid") == session["uid"] for p in existing):
                    existing.append({
                        "uid": session["uid"],
                        "contestId": safe_cid,
                        "handle": session["username"],
                        "displayName": session["displayName"],
                        "joinedAt": int(time.time() * 1000),
                    })
                    store["contestParticipants"][safe_cid] = existing
            _write_json_file(TMP_SUBMISSIONS_STORE_PATH, store)

            self._send_json(200, {
                "jobId": str(uuid.uuid4()),
                "submissionId": safe_sub_id,
                **result,
                "stats": _build_member_stats(session["uid"]),
            })
            return

        join_match = re.match(r"^/api/contests/([^/]+)/join$", path)
        if join_match:
            session = self._require_session()
            if not session:
                return
            cid = urllib.parse.unquote(join_match.group(1))
            store = _read_store()
            existing = [p for p in store["contestParticipants"].get(cid, []) if p.get("uid") != session["uid"]]
            existing.append({
                "uid": session["uid"],
                "contestId": cid,
                "handle": session["username"],
                "displayName": session["displayName"],
                "joinedAt": int(time.time() * 1000),
            })
            store["contestParticipants"][cid] = existing
            _write_json_file(TMP_SUBMISSIONS_STORE_PATH, store)
            self._send_json(200, {"participants": existing})
            return

        pwd_match = re.match(r"^/api/admin/members/([^/]+)/password$", path)
        if pwd_match:
            if not self._require_admin():
                return
            target_uid = urllib.parse.unquote(pwd_match.group(1))
            new_pass = body.get("password")
            if not isinstance(new_pass, str) or len(new_pass.strip()) < 4 or len(new_pass.strip()) > 128:
                self._send_json(400, {"error": "Mật khẩu phải dài từ 4 đến 128 ký tự."})
                return
            target = _find_account_by_uid(target_uid)
            if not target or target.get("role") == "admin":
                self._send_json(400, {"error": "Không tìm thấy tài khoản thành viên."})
                return
            state = _read_json_file(TMP_AUTH_STATE_PATH, {})
            hashes = state.get("memberPasswordHashes") or {}
            hashes[target_uid] = _hash_password(new_pass.strip())
            state["memberPasswordHashes"] = hashes
            _write_json_file(TMP_AUTH_STATE_PATH, state)
            self._send_json(200, {"ok": True})
            return

        self._send_json(404, {"error": "API endpoint không tồn tại."})

    def do_PUT(self) -> None:
        path, _ = self._route_parts()
        match = re.match(r"^/api/admin/problems/([^/]+)/test-cases$", path)
        if not match:
            self._send_json(404, {"error": "API endpoint không tồn tại."})
            return
        if not self._require_admin():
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
        path, _ = self._route_parts()
        match = re.match(r"^/api/admin/problems/([^/]+)/test-cases$", path)
        if not match:
            self._send_json(404, {"error": "API endpoint không tồn tại."})
            return
        if not self._require_admin():
            return

        problem_id = urllib.parse.unquote(match.group(1))
        delete_test_cases(problem_id)
        self._send_json(200, {"ok": True})
