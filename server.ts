import crypto from 'node:crypto';
import http from 'node:http';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import { WebSocket, WebSocketServer } from 'ws';
import {
  buildAdminOverview,
  buildLeaderboard,
  buildMemberStats,
  changeOwnPassword,
  claimInitialAdminPassword,
  createSessionToken,
  findAccountByUid,
  getAuthStatus,
  getServerSubmissionById,
  joinServerContest,
  listServerContestParticipants,
  listServerSubmissions,
  recordServerSubmission,
  SESSION_COOKIE_NAME,
  SESSION_TTL_SEC,
  setMemberPasswordByAdmin,
  verifyAccountCredentials,
  verifySessionToken,
  type SessionPayload,
} from './server/authAndStore.ts';
import { judgeQueue, rateLimiter } from './server/judgeQueue.ts';
import { runPythonInSandbox } from './server/sandbox/pythonRunner.ts';
import {
  deleteTestCasesForProblem,
  getTestCasesForProblem,
  saveTestCasesForProblem,
} from './server/testCaseStore.ts';
import type { JudgeProgressEvent, ScoringMode, TestCase } from './src/types/judge.ts';

const PORT = Number(process.env.PORT) || 3000;

interface SessionRequest extends Request {
  session?: SessionPayload;
}

const CSRF_HEADER_NAME = 'x-requested-with';
const CSRF_HEADER_VALUE = 'TechTonicJudge';

function parseCookieHeader(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      result[key] = decodeURIComponent(val);
    } catch {
      result[key] = val;
    }
  }
  return result;
}

function extractSessionToken(req: Request): { token: string; source: 'bearer' | 'cookie' | 'none' } {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const bearer = authHeader.slice('Bearer '.length).trim();
    if (bearer) return { token: bearer, source: 'bearer' };
  }
  const cookies = parseCookieHeader(req.headers.cookie);
  const cookieToken = (cookies[SESSION_COOKIE_NAME] || '').trim();
  if (cookieToken) return { token: cookieToken, source: 'cookie' };
  return { token: '', source: 'none' };
}

function isHttpsRequest(req: Request): boolean {
  if (req.secure) return true;
  const forwarded = String(req.headers['x-forwarded-proto'] || '').toLowerCase();
  return forwarded.split(',').some((part) => part.trim() === 'https');
}

function buildSessionCookie(req: Request, value: string, maxAgeSec: number): string {
  const attrs = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(value)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${Math.max(0, Math.floor(maxAgeSec))}`,
  ];
  if (isHttpsRequest(req)) {
    attrs.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    attrs.push('SameSite=Lax');
  }
  return attrs.join('; ');
}

function verifyCookieCsrf(req: Request): boolean {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return true;

  const customHeader = String(req.headers[CSRF_HEADER_NAME] || '').trim();
  if (customHeader === CSRF_HEADER_VALUE) return true;

  const origin = req.headers.origin;
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  if (origin && host) {
    try {
      if (new URL(origin).host.toLowerCase() === host) return true;
    } catch {
      return false;
    }
  }
  return false;
}

function attachSessionOptional(req: SessionRequest, _res: Response, next: NextFunction) {
  const { token, source } = extractSessionToken(req);
  if (token) {
    if (source === 'cookie' && !verifyCookieCsrf(req)) {
      next();
      return;
    }
    const payload = verifySessionToken(token);
    if (payload) req.session = payload;
  }
  next();
}

function requireSession(req: SessionRequest, res: Response, next: NextFunction) {
  const { token, source } = extractSessionToken(req);
  if (source === 'cookie' && !verifyCookieCsrf(req)) {
    res.status(403).json({
      error: 'Yêu cầu không hợp lệ (kiểm tra nguồn gốc thất bại). Vui lòng tải lại trang.',
    });
    return;
  }
  const payload = verifySessionToken(token);
  if (!payload) {
    if (source === 'cookie') {
      res.setHeader('Set-Cookie', buildSessionCookie(req, '', 0));
    }
    res.status(401).json({ error: 'Vui lòng đăng nhập tài khoản CLB TechTonic để thực hiện thao tác này.' });
    return;
  }
  req.session = payload;
  next();
}

function requireAdmin(req: SessionRequest, res: Response, next: NextFunction) {
  if (!req.session || (req.session.role !== 'admin' && req.session.role !== 'teacher')) {
    res.status(403).json({ error: 'Chỉ tài khoản Quản trị viên (ADMIN) mới có quyền truy cập mục này.' });
    return;
  }
  next();
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '2mb' }));

  const allowedOrigins = (process.env.CORS_ORIGIN || '')
    .split(',')
    .map((o) => o.trim())
    .filter((o) => o.length > 0 && o !== '*');
  if (allowedOrigins.length > 0) {
    app.use((req, res, next) => {
      const origin = req.headers.origin;
      if (origin && allowedOrigins.includes(origin)) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Access-Control-Allow-Credentials', 'true');
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization,X-Requested-With');
      }
      if (req.method === 'OPTIONS') {
        res.status(204).end();
        return;
      }
      next();
    });
  }

  const httpServer = http.createServer(app);
  const wss = new WebSocketServer({ server: httpServer, path: '/ws' });

  const clients = new Set<WebSocket>();
  wss.on('connection', (ws) => {
    clients.add(ws);
    ws.on('close', () => clients.delete(ws));
    ws.on('error', () => clients.delete(ws));
  });

  judgeQueue.on('progress', (event: JudgeProgressEvent) => {
    const serialized = JSON.stringify(event);
    for (const client of clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(serialized);
      }
    }
  });

  // Health probe
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // === Preset Club Roster & Admin Authentication ===
  app.get('/api/auth/status', async (_req, res) => {
    try {
      const status = await getAuthStatus();
      res.json(status);
    } catch {
      res.status(500).json({ error: 'Không thể tải danh sách tài khoản CLB.' });
    }
  });

  app.post('/api/auth/setup-admin', async (req, res) => {
    const limit = rateLimiter.check(`setup-admin:${req.ip || 'anon'}`, 10, 5 * 60_000);
    if (!limit.allowed) {
      res.status(429).json({ error: `Thử quá nhiều lần. Vui lòng đợi ${limit.retryAfterSec} giây.` });
      return;
    }

    const { password } = req.body as { password?: unknown };
    if (typeof password !== 'string') {
      res.status(400).json({ error: 'Mật khẩu không hợp lệ.' });
      return;
    }

    const result = await claimInitialAdminPassword(password);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }

    const adminAcc = await findAccountByUid('admin');
    if (!adminAcc) {
      res.status(500).json({ error: 'Không tìm thấy tài khoản Admin.' });
      return;
    }
    const token = createSessionToken(adminAcc);
    const stats = await buildMemberStats(adminAcc.uid);
    res.setHeader('Set-Cookie', buildSessionCookie(req, token, SESSION_TTL_SEC));
    res.json({ token, user: adminAcc, stats });
  });

  app.post('/api/auth/login', async (req, res) => {
    const { username, password } = req.body as { username?: unknown; password?: unknown };
    if (typeof username !== 'string' || typeof password !== 'string') {
      res.status(400).json({ error: 'Vui lòng nhập đầy đủ tên tài khoản và mật khẩu.' });
      return;
    }

    const ipKey = req.ip || 'anon';
    const userKey = username.trim().toLowerCase().slice(0, 64) || 'unknown';
    const ipLimit = rateLimiter.check(`login-ip:${ipKey}`, 150, 5 * 60_000);
    if (!ipLimit.allowed) {
      res.status(429).json({
        error: `Quá nhiều lượt đăng nhập từ mạng này. Vui lòng đợi ${ipLimit.retryAfterSec} giây.`,
      });
      return;
    }
    const accountLimit = rateLimiter.check(`login-acc:${ipKey}:${userKey}`, 15, 5 * 60_000);
    if (!accountLimit.allowed) {
      res.status(429).json({
        error: `Bạn đã thử đăng nhập tài khoản này quá nhiều lần. Vui lòng đợi ${accountLimit.retryAfterSec} giây.`,
      });
      return;
    }

    const verified = await verifyAccountCredentials(username, password);
    if (!verified.ok) {
      res.status(401).json({ error: verified.error });
      return;
    }

    const token = createSessionToken(verified.account);
    const stats = await buildMemberStats(verified.account.uid);
    res.setHeader('Set-Cookie', buildSessionCookie(req, token, SESSION_TTL_SEC));
    res.json({ token, user: verified.account, stats });
  });

  app.post('/api/auth/logout', (req, res) => {
    const { source } = extractSessionToken(req);
    if (source === 'cookie' && !verifyCookieCsrf(req)) {
      res.status(403).json({
        error: 'Yêu cầu không hợp lệ (kiểm tra nguồn gốc thất bại). Vui lòng tải lại trang.',
      });
      return;
    }
    res.setHeader('Set-Cookie', buildSessionCookie(req, '', 0));
    res.json({ ok: true });
  });

  app.get('/api/auth/me', requireSession, async (req: SessionRequest, res) => {
    const session = req.session!;
    const account = await findAccountByUid(session.uid);
    if (!account) {
      res.setHeader('Set-Cookie', buildSessionCookie(req, '', 0));
      res.status(401).json({ error: 'Tài khoản không tồn tại.' });
      return;
    }
    const freshToken = createSessionToken(account);
    const stats = await buildMemberStats(account.uid);
    res.setHeader('Set-Cookie', buildSessionCookie(req, freshToken, SESSION_TTL_SEC));
    res.json({ token: freshToken, user: account, stats });
  });

  app.post('/api/auth/change-password', requireSession, async (req: SessionRequest, res) => {
    const session = req.session!;
    const limit = rateLimiter.check(`chpwd:${session.uid}`, 15, 5 * 60_000);
    if (!limit.allowed) {
      res.status(429).json({
        error: `Bạn đã thử đổi mật khẩu quá nhiều lần. Vui lòng đợi ${limit.retryAfterSec} giây.`,
      });
      return;
    }

    const { currentPassword, newPassword } = req.body as {
      currentPassword?: unknown;
      newPassword?: unknown;
    };
    if (typeof currentPassword !== 'string' || typeof newPassword !== 'string') {
      res.status(400).json({ error: 'Vui lòng nhập đầy đủ mật khẩu hiện tại và mật khẩu mới.' });
      return;
    }

    const result = await changeOwnPassword(session.uid, currentPassword, newPassword);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ ok: true });
  });

  // === Custom Input Python Execution (sandboxed, rate-limited) ===
  app.post('/api/run', attachSessionOptional, async (req: SessionRequest, res) => {
    const key = `run:${req.session?.uid || req.ip || 'anon'}`;
    const limit = rateLimiter.check(key, 20, 60_000);
    if (!limit.allowed) {
      res.status(429).json({
        error: `Bạn đang chạy thử quá nhanh. Vui lòng thử lại sau ${limit.retryAfterSec} giây.`,
      });
      return;
    }

    const { code, input, timeLimitMs, memoryLimitMb } = req.body as {
      code?: unknown;
      input?: unknown;
      timeLimitMs?: unknown;
      memoryLimitMb?: unknown;
    };

    if (typeof code !== 'string' || code.trim().length === 0 || code.length > 65536) {
      res.status(400).json({ error: 'Mã nguồn Python không hợp lệ hoặc vượt quá 64KB.' });
      return;
    }
    if (input !== undefined && (typeof input !== 'string' || input.length > 128 * 1024)) {
      res.status(400).json({ error: 'Dữ liệu đầu vào quá lớn (tối đa 128KB).' });
      return;
    }

    const safeTime = Math.max(500, Math.min(4000, Number(timeLimitMs) || 2000));
    const safeMem = Math.max(64, Math.min(512, Number(memoryLimitMb) || 256));

    try {
      const result = await runPythonInSandbox({
        code,
        input: typeof input === 'string' ? input : '',
        timeLimitMs: safeTime,
        memoryLimitMb: safeMem,
      });
      res.json(result);
    } catch (err) {
      console.error('Sandbox run error:', err);
      res.status(500).json({ error: 'Lỗi hệ thống khi chạy thử mã nguồn.' });
    }
  });

  // === Official Submission Judging (requires preset club account login) ===
  app.post('/api/judge/submit', requireSession, async (req: SessionRequest, res) => {
    const session = req.session!;
    const limit = rateLimiter.check(`submit:${session.uid}`, 15, 60_000);
    if (!limit.allowed) {
      res.status(429).json({
        error: `Giới hạn nộp bài: tối đa 15 lần/phút. Vui lòng đợi ${limit.retryAfterSec} giây.`,
      });
      return;
    }

    const {
      submissionId,
      problemId,
      problemTitle,
      contestId,
      code,
      timeLimitMs,
      memoryLimitMb,
      scoringMode,
      maxScore,
    } = req.body as {
      submissionId?: unknown;
      problemId?: unknown;
      problemTitle?: unknown;
      contestId?: unknown;
      code?: unknown;
      timeLimitMs?: unknown;
      memoryLimitMb?: unknown;
      scoringMode?: unknown;
      maxScore?: unknown;
    };

    if (typeof problemId !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(problemId)) {
      res.status(400).json({ error: 'Mã bài tập không hợp lệ.' });
      return;
    }
    if (typeof code !== 'string' || code.trim().length === 0 || code.length > 65536) {
      res.status(400).json({ error: 'Mã nguồn Python không hợp lệ hoặc vượt quá 64KB.' });
      return;
    }

    const safeSubId =
      typeof submissionId === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(submissionId)
        ? submissionId
        : `sub_${crypto.randomBytes(6).toString('hex')}`;
    const safeTitle =
      typeof problemTitle === 'string' && problemTitle.trim()
        ? problemTitle.trim().slice(0, 160)
        : problemId;
    const safeContestId =
      typeof contestId === 'string' && /^[a-zA-Z0-9_-]{0,128}$/.test(contestId)
        ? contestId
        : '';

    const safeTime = Math.max(200, Math.min(10000, Number(timeLimitMs) || 1000));
    const safeMem = Math.max(32, Math.min(1024, Number(memoryLimitMb) || 256));
    const safeMode: ScoringMode = scoringMode === 'weighted' ? 'weighted' : 'all_or_nothing';
    const safeMaxScore = Math.max(1, Math.min(1000, Number(maxScore) || 100));

    try {
      const testCases = await getTestCasesForProblem(problemId);
      if (testCases.length === 0) {
        res.status(400).json({
          error: 'Bài tập này chưa được giáo viên cấu hình bộ test case chấm tự động.',
        });
        return;
      }

      const jobId = crypto.randomUUID();
      const result = await judgeQueue.enqueue({
        jobId,
        submissionId: safeSubId,
        userId: session.uid,
        code,
        testCases,
        timeLimitMs: safeTime,
        memoryLimitMb: safeMem,
        scoringMode: safeMode,
        maxScore: safeMaxScore,
      });

      await recordServerSubmission({
        submissionId: safeSubId,
        user: session,
        problemId,
        problemTitle: safeTitle,
        contestId: safeContestId,
        code,
        verdict: result,
      });

      const stats = await buildMemberStats(session.uid);
      res.json({ jobId, submissionId: safeSubId, ...result, stats });
    } catch (err) {
      console.error('Judge submission error:', err);
      res.status(500).json({ error: 'Lỗi máy chấm bài. Vui lòng thử lại.' });
    }
  });

  // === Submissions, Source Access Control, Leaderboard & Contests ===
  app.get('/api/submissions', async (req, res) => {
    try {
      const userId = typeof req.query.userId === 'string' ? req.query.userId.trim() : undefined;
      const problemId =
        typeof req.query.problemId === 'string' ? req.query.problemId.trim() : undefined;
      const contestId =
        typeof req.query.contestId === 'string' ? req.query.contestId.trim() : undefined;
      const limitCount = Number(req.query.limit) || 100;

      const submissions = await listServerSubmissions({
        userId: userId || undefined,
        problemId: problemId || undefined,
        contestId: contestId || undefined,
        limitCount,
        includeCode: false,
      });
      res.json({ submissions });
    } catch {
      res.status(500).json({ error: 'Không thể tải danh sách bài nộp.' });
    }
  });

  app.get('/api/submissions/:id/source', requireSession, async (req: SessionRequest, res) => {
    const session = req.session!;
    const subId = req.params.id;
    const sub = await getServerSubmissionById(subId);
    if (!sub) {
      res.status(404).json({ error: 'Không tìm thấy bài nộp.' });
      return;
    }
    if (session.role !== 'admin' && session.role !== 'teacher' && sub.userId !== session.uid) {
      res.status(403).json({ error: 'Chỉ chủ bài nộp hoặc Quản trị viên mới được xem mã nguồn.' });
      return;
    }
    res.json({ code: sub.code });
  });

  app.get('/api/leaderboard', async (_req, res) => {
    try {
      const rows = await buildLeaderboard();
      res.json({ leaderboard: rows });
    } catch {
      res.status(500).json({ error: 'Không thể tải bảng xếp hạng.' });
    }
  });

  app.get('/api/contests/:contestId/participants', async (req, res) => {
    try {
      const participants = await listServerContestParticipants(req.params.contestId);
      res.json({ participants });
    } catch {
      res.status(500).json({ error: 'Không thể tải danh sách thí sinh.' });
    }
  });

  app.post('/api/contests/:contestId/join', requireSession, async (req: SessionRequest, res) => {
    try {
      const participants = await joinServerContest(req.params.contestId, req.session!);
      res.json({ participants });
    } catch {
      res.status(500).json({ error: 'Không thể đăng ký tham gia kỳ thi.' });
    }
  });

  // === Admin-Only Endpoints (Scores, Member Source Code, Password Reset, Test Cases) ===
  app.get('/api/admin/overview', requireSession, requireAdmin, async (_req, res) => {
    try {
      const overview = await buildAdminOverview();
      res.json(overview);
    } catch {
      res.status(500).json({ error: 'Không thể tải dữ liệu quản trị.' });
    }
  });

  app.post('/api/admin/members/:uid/password', requireSession, requireAdmin, async (req, res) => {
    const { password } = req.body as { password?: unknown };
    if (typeof password !== 'string') {
      res.status(400).json({ error: 'Mật khẩu không hợp lệ.' });
      return;
    }
    const result = await setMemberPasswordByAdmin(req.params.uid, password);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ ok: true });
  });

  app.get('/api/admin/problems/:problemId/test-cases', requireSession, requireAdmin, async (req, res) => {
    try {
      const testCases = await getTestCasesForProblem(req.params.problemId);
      res.json({ testCases });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Lỗi đọc test case.' });
    }
  });

  app.put('/api/admin/problems/:problemId/test-cases', requireSession, requireAdmin, async (req, res) => {
    try {
      const { testCases } = req.body as { testCases?: TestCase[] };
      if (!Array.isArray(testCases)) {
        res.status(400).json({ error: 'Danh sách test case không hợp lệ.' });
        return;
      }
      const saved = await saveTestCasesForProblem(req.params.problemId, testCases);
      res.json({ testCases: saved, count: saved.length });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Lỗi lưu test case.' });
    }
  });

  app.delete('/api/admin/problems/:problemId/test-cases', requireSession, requireAdmin, async (req, res) => {
    try {
      await deleteTestCasesForProblem(req.params.problemId);
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Lỗi xóa test case.' });
    }
  });

  // Mount Vite middleware in development or serve built dist/ in production
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`TechTonic Judge listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
