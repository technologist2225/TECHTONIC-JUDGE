import crypto from 'node:crypto';
import http from 'node:http';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import { WebSocket, WebSocketServer } from 'ws';
import firebaseConfig from './firebase-applet-config.json' with { type: 'json' };
import { judgeQueue, rateLimiter } from './server/judgeQueue.ts';
import { runPythonInSandbox } from './server/sandbox/pythonRunner.ts';
import {
  deleteTestCasesForProblem,
  getTestCasesForProblem,
  saveTestCasesForProblem,
} from './server/testCaseStore.ts';
import type { JudgeProgressEvent, ScoringMode, TestCase } from './src/types/judge.ts';

const PORT = Number(process.env.PORT) || 3000;
const BOOTSTRAPPED_ADMIN_EMAIL = 'anhhoang.04072007@gmail.com';

const typedFirebaseConfig = firebaseConfig as {
  projectId: string;
  firestoreDatabaseId?: string;
};
const envProjectId = (
  process.env.FIREBASE_PROJECT_ID ||
  process.env.VITE_FIREBASE_PROJECT_ID ||
  ''
).trim();
const envDatabaseId = (
  process.env.FIREBASE_DATABASE_ID ||
  process.env.VITE_FIREBASE_DATABASE_ID ||
  ''
).trim();
const FIREBASE_PROJECT_ID = envProjectId || typedFirebaseConfig.projectId;
const FIREBASE_DATABASE_ID =
  envDatabaseId ||
  (envProjectId ? '(default)' : typedFirebaseConfig.firestoreDatabaseId || '(default)');

// Initialize Firebase Admin solely for cryptographic ID token verification (zero IAM needed)
const adminApp = getApps().length
  ? getApp()
  : initializeApp({ projectId: FIREBASE_PROJECT_ID });
const adminAuth = getAuth(adminApp);

interface AuthedRequest extends Request {
  user?: DecodedIdToken;
  rawToken?: string;
}

async function verifyTokenOptional(req: AuthedRequest, _res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice('Bearer '.length).trim();
    if (token) {
      try {
        req.user = await adminAuth.verifyIdToken(token);
        req.rawToken = token;
      } catch {
        // Ignore invalid token on optional routes
      }
    }
  }
  next();
}

async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Vui lòng đăng nhập để thực hiện thao tác này.' });
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Token xác thực không hợp lệ.' });
    return;
  }
  try {
    req.user = await adminAuth.verifyIdToken(token);
    req.rawToken = token;
    next();
  } catch {
    res.status(401).json({ error: 'Phiên đăng nhập đã hết hạn hoặc không hợp lệ.' });
  }
}

/**
 * Verifies Teacher/Admin role using either the verified bootstrapped admin email
 * or Firestore REST API with the caller's own Firebase ID token (respects firestore.rules, zero IAM needed).
 */
async function requireStaff(req: AuthedRequest, res: Response, next: NextFunction) {
  const user = req.user;
  const rawToken = req.rawToken;
  if (!user || !rawToken) {
    res.status(401).json({ error: 'Yêu cầu đăng nhập.' });
    return;
  }

  if (user.email_verified && user.email === BOOTSTRAPPED_ADMIN_EMAIL) {
    next();
    return;
  }

  try {
    const dbId = encodeURIComponent(FIREBASE_DATABASE_ID);
    const docUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      FIREBASE_PROJECT_ID,
    )}/databases/${dbId}/documents/users/${encodeURIComponent(user.uid)}`;

    const docRes = await fetch(docUrl, {
      headers: { Authorization: `Bearer ${rawToken}` },
    });
    if (!docRes.ok) {
      res.status(403).json({ error: 'Bạn không có quyền Giáo viên hoặc Quản trị viên.' });
      return;
    }
    const payload = (await docRes.json()) as {
      fields?: { role?: { stringValue?: string } };
    };
    const role = payload.fields?.role?.stringValue;
    if (role === 'admin' || role === 'teacher') {
      next();
      return;
    }
    res.status(403).json({ error: 'Chỉ Giáo viên hoặc Quản trị viên mới có quyền quản lý test case.' });
  } catch {
    res.status(403).json({ error: 'Không thể xác minh quyền quản trị.' });
  }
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
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization');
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

  // Health probe for Docker / Cloud Run
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // Custom Input Python execution (rate-limited, sandboxed)
  app.post('/api/run', verifyTokenOptional, async (req: AuthedRequest, res) => {
    const key = `run:${req.user?.uid || req.ip || 'anon'}`;
    const limit = rateLimiter.check(key, 15, 60_000);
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

  // Official submission judging through the async worker queue (open without mandatory login)
  app.post('/api/judge/submit', verifyTokenOptional, async (req: AuthedRequest, res) => {
    const actorId = req.user?.uid || req.ip || 'guest';
    const limit = rateLimiter.check(`submit:${actorId}`, 15, 60_000);
    if (!limit.allowed) {
      res.status(429).json({
        error: `Giới hạn nộp bài: tối đa 15 lần/phút. Vui lòng đợi ${limit.retryAfterSec} giây.`,
      });
      return;
    }

    const { submissionId, problemId, code, timeLimitMs, memoryLimitMb, scoringMode, maxScore } =
      req.body as {
        submissionId?: unknown;
        problemId?: unknown;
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
        userId: actorId,
        code,
        testCases,
        timeLimitMs: safeTime,
        memoryLimitMb: safeMem,
        scoringMode: safeMode,
        maxScore: safeMaxScore,
      });

      res.json({ jobId, submissionId: safeSubId, ...result });
    } catch (err) {
      console.error('Judge submission error:', err);
      res.status(500).json({ error: 'Lỗi máy chấm bài. Vui lòng thử lại.' });
    }
  });

  // Staff-only hidden test case management endpoints
  app.get('/api/admin/problems/:problemId/test-cases', requireAuth, requireStaff, async (req, res) => {
    try {
      const testCases = await getTestCasesForProblem(req.params.problemId);
      res.json({ testCases });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Lỗi đọc test case.' });
    }
  });

  app.put('/api/admin/problems/:problemId/test-cases', requireAuth, requireStaff, async (req, res) => {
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

  app.delete(
    '/api/admin/problems/:problemId/test-cases',
    requireAuth,
    requireStaff,
    async (req, res) => {
      try {
        await deleteTestCasesForProblem(req.params.problemId);
        res.json({ ok: true });
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Lỗi xóa test case.' });
      }
    },
  );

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
    console.log(`TECH TONIC Judge server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
