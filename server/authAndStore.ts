import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { ContestParticipant, PublicProfile, Submission, TestCaseResult, UserRole, Verdict } from '../src/types/judge.ts';

export interface RosterAccount {
  stt: number;
  uid: string;
  username: string;
  displayName: string;
  className: string;
  role: UserRole;
}

export interface StoredSubmission extends Submission {
  userClassName: string;
  code: string;
}

interface AuthStateFile {
  adminPasswordHash?: string;
  memberPasswordHashes?: Record<string, string>;
}

interface SubmissionsStoreFile {
  submissions: StoredSubmission[];
  contestParticipants: Record<string, ContestParticipant[]>;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const ROSTER_PATH = path.resolve(DATA_DIR, 'members-roster.json');
const AUTH_STATE_PATH = path.resolve(DATA_DIR, 'auth-state.json');
const SUBMISSIONS_STORE_PATH = path.resolve(DATA_DIR, 'submissions-store.json');

// Session cookie & signing key (kept strictly in memory; deterministic when env secrets are configured
// so server restarts and serverless cold starts do not invalidate active member sessions).
export const SESSION_COOKIE_NAME = 'tt_judge_session';
export const SESSION_TTL_SEC = 7 * 24 * 60 * 60;
const SESSION_TTL_MS = SESSION_TTL_SEC * 1000;

function resolveSessionSigningKey(): string {
  const explicitSecret = (process.env.SESSION_SECRET || '').trim();
  if (explicitSecret) return explicitSecret;

  const envSeed =
    (process.env.ADMIN_PASSWORD || '').trim() ||
    (process.env.MEMBER_DEFAULT_PASSWORD || '').trim();
  if (envSeed) {
    return crypto
      .createHmac('sha256', envSeed)
      .update('techtonic-session-signing-v1')
      .digest('hex');
  }

  return crypto.randomBytes(32).toString('hex');
}

const SESSION_SIGNING_KEY = resolveSessionSigningKey();

let cachedRoster: RosterAccount[] | null = null;

function assertInsideDataDir(targetPath: string): string {
  const resolved = path.resolve(targetPath);
  if (!resolved.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Invalid storage path');
  }
  return resolved;
}

export async function loadRoster(): Promise<RosterAccount[]> {
  if (cachedRoster) return cachedRoster;
  const raw = await fs.readFile(assertInsideDataDir(ROSTER_PATH), 'utf8');
  const parsed = JSON.parse(raw) as RosterAccount[];
  cachedRoster = parsed;
  return parsed;
}

export async function findAccountByUsername(username: string): Promise<RosterAccount | null> {
  const clean = username.trim().toLowerCase();
  const roster = await loadRoster();
  return roster.find((acc) => acc.username.toLowerCase() === clean) || null;
}

export async function findAccountByUid(uid: string): Promise<RosterAccount | null> {
  const roster = await loadRoster();
  return roster.find((acc) => acc.uid === uid) || null;
}

// === Password Hashing (scrypt + timingSafeEqual) ===
export function hashPassword(plain: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(plain, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyPasswordHash(plain: string, stored: string): boolean {
  const parts = stored.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  try {
    const derived = crypto.scryptSync(plain, salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function safeEqualString(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

async function readAuthState(): Promise<AuthStateFile> {
  try {
    const raw = await fs.readFile(assertInsideDataDir(AUTH_STATE_PATH), 'utf8');
    const parsed = JSON.parse(raw) as AuthStateFile;
    return typeof parsed === 'object' && parsed ? parsed : {};
  } catch {
    return {};
  }
}

async function writeAuthState(state: AuthStateFile): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  const target = assertInsideDataDir(AUTH_STATE_PATH);
  const tmp = `${target}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(state, null, 2), { encoding: 'utf8', mode: 0o600 });
  await fs.rename(tmp, target);
}

let authStateWriteQueue: Promise<unknown> = Promise.resolve();

function withAuthStateLock<T>(fn: () => Promise<T>): Promise<T> {
  const next = authStateWriteQueue.then(fn, fn);
  authStateWriteQueue = next.catch(() => {});
  return next;
}

export async function getAuthStatus(): Promise<{
  needsAdminSetup: boolean;
  hasCustomMemberPassword: boolean;
  adminPasswordManagedByEnv: boolean;
  members: { stt: number; uid: string; username: string; displayName: string; className: string }[];
}> {
  const [roster, state] = await Promise.all([loadRoster(), readAuthState()]);
  const envAdminPass = (process.env.ADMIN_PASSWORD || '').trim();
  const adminPasswordManagedByEnv = Boolean(envAdminPass);
  const needsAdminSetup = !envAdminPass && !state.adminPasswordHash;
  const hasCustomMemberPassword = Boolean((process.env.MEMBER_DEFAULT_PASSWORD || '').trim());
  const members = roster
    .filter((a) => a.role !== 'admin')
    .sort((a, b) => a.stt - b.stt)
    .map(({ stt, uid, username, displayName, className }) => ({
      stt,
      uid,
      username,
      displayName,
      className,
    }));
  return { needsAdminSetup, hasCustomMemberPassword, adminPasswordManagedByEnv, members };
}

export async function claimInitialAdminPassword(password: string): Promise<{ ok: boolean; error?: string }> {
  const clean = password.trim();
  if (clean.length < 6 || clean.length > 128) {
    return { ok: false, error: 'Mật khẩu Admin phải dài từ 6 đến 128 ký tự.' };
  }
  const envAdminPass = (process.env.ADMIN_PASSWORD || '').trim();
  if (envAdminPass) {
    return { ok: false, error: 'Mật khẩu Admin đã được cấu hình sẵn trên máy chủ.' };
  }
  return withAuthStateLock(async () => {
    const state = await readAuthState();
    if (state.adminPasswordHash) {
      return { ok: false, error: 'Mật khẩu Admin đã được thiết lập trước đó.' };
    }
    state.adminPasswordHash = hashPassword(clean);
    await writeAuthState(state);
    return { ok: true };
  });
}

export async function setMemberPasswordByAdmin(
  uid: string,
  newPassword: string,
): Promise<{ ok: boolean; error?: string }> {
  const clean = newPassword.trim();
  if (clean.length < 4 || clean.length > 128) {
    return { ok: false, error: 'Mật khẩu phải dài từ 4 đến 128 ký tự.' };
  }
  const account = await findAccountByUid(uid);
  if (!account || account.role === 'admin') {
    return { ok: false, error: 'Không tìm thấy tài khoản thành viên.' };
  }
  return withAuthStateLock(async () => {
    const state = await readAuthState();
    state.memberPasswordHashes = {
      ...(state.memberPasswordHashes || {}),
      [uid]: hashPassword(clean),
    };
    await writeAuthState(state);
    return { ok: true };
  });
}

export async function changeOwnPassword(
  uid: string,
  currentPassword: string,
  newPassword: string,
): Promise<{ ok: boolean; error?: string }> {
  const account = await findAccountByUid(uid);
  if (!account) {
    return { ok: false, error: 'Không tìm thấy tài khoản.' };
  }

  const verified = await verifyAccountCredentials(account.username, currentPassword);
  if (!verified.ok) {
    return { ok: false, error: 'Mật khẩu hiện tại chưa chính xác.' };
  }

  const cleanNew = newPassword.trim();
  const minLen = account.role === 'admin' ? 6 : 4;
  if (cleanNew.length < minLen || cleanNew.length > 128) {
    return {
      ok: false,
      error: `Mật khẩu mới phải dài từ ${minLen} đến 128 ký tự.`,
    };
  }
  if (cleanNew === currentPassword.trim()) {
    return { ok: false, error: 'Mật khẩu mới phải khác mật khẩu hiện tại.' };
  }

  return withAuthStateLock(async () => {
    const state = await readAuthState();
    if (account.role === 'admin') {
      if ((process.env.ADMIN_PASSWORD || '').trim()) {
        return {
          ok: false,
          error: 'Mật khẩu Admin đang được cấu hình cố định qua biến môi trường ADMIN_PASSWORD trên máy chủ.',
        };
      }
      state.adminPasswordHash = hashPassword(cleanNew);
    } else {
      state.memberPasswordHashes = {
        ...(state.memberPasswordHashes || {}),
        [account.uid]: hashPassword(cleanNew),
      };
    }
    await writeAuthState(state);
    return { ok: true };
  });
}

export async function verifyAccountCredentials(
  username: string,
  password: string,
): Promise<{ ok: true; account: RosterAccount } | { ok: false; error: string }> {
  const account = await findAccountByUsername(username);
  if (!account) {
    return { ok: false, error: 'Tên tài khoản hoặc mật khẩu không chính xác.' };
  }

  const inputPass = password.trim();
  if (!inputPass) {
    return { ok: false, error: 'Vui lòng nhập mật khẩu.' };
  }

  const state = await readAuthState();

  if (account.role === 'admin') {
    const envAdminPass = (process.env.ADMIN_PASSWORD || '').trim();
    if (envAdminPass) {
      if (safeEqualString(inputPass, envAdminPass)) {
        return { ok: true, account };
      }
      return { ok: false, error: 'Mật khẩu Admin chưa chính xác.' };
    }
    if (!state.adminPasswordHash) {
      return {
        ok: false,
        error: 'Chưa thiết lập mật khẩu Admin lần đầu. Hãy chuyển sang mục Thiết lập Admin.',
      };
    }
    if (verifyPasswordHash(inputPass, state.adminPasswordHash)) {
      return { ok: true, account };
    }
    return { ok: false, error: 'Mật khẩu Admin chưa chính xác.' };
  }

  // Member verification order:
  // 1. Per-member scrypt hash (if reset by Admin)
  const customHash = state.memberPasswordHashes?.[account.uid];
  if (customHash) {
    if (verifyPasswordHash(inputPass, customHash)) {
      return { ok: true, account };
    }
    return { ok: false, error: 'Tên tài khoản hoặc mật khẩu không chính xác.' };
  }

  // 2. Shared exam password configured in server env (MEMBER_DEFAULT_PASSWORD)
  const envMemberPass = (process.env.MEMBER_DEFAULT_PASSWORD || '').trim();
  if (envMemberPass) {
    if (safeEqualString(inputPass, envMemberPass)) {
      return { ok: true, account };
    }
    return { ok: false, error: 'Tên tài khoản hoặc mật khẩu không chính xác.' };
  }

  // 3. Default club roster verification: member's class code (case-insensitive, e.g. 52K21.1)
  if (safeEqualString(inputPass.toUpperCase(), account.className.toUpperCase())) {
    return { ok: true, account };
  }

  return { ok: false, error: 'Tên tài khoản hoặc mật khẩu không chính xác.' };
}

// === HMAC-SHA256 Bearer Session Tokens ===
export interface SessionPayload {
  uid: string;
  username: string;
  displayName: string;
  className: string;
  role: UserRole;
  exp: number;
}

export function createSessionToken(account: RosterAccount): string {
  const payload: SessionPayload = {
    uid: account.uid,
    username: account.username,
    displayName: account.displayName,
    className: account.className,
    role: account.role,
    exp: Date.now() + SESSION_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SIGNING_KEY).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string): SessionPayload | null {
  if (!token || typeof token !== 'string') return null;
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return null;
  const encoded = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  if (!encoded || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SIGNING_KEY)
    .update(encoded)
    .digest('base64url');

  if (!safeEqualString(sig, expectedSig)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionPayload;
    if (!parsed || typeof parsed.uid !== 'string' || typeof parsed.exp !== 'number') {
      return null;
    }
    if (Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

// === Persistent Submissions & Contest Store ===
let storeWriteQueue: Promise<unknown> = Promise.resolve();

async function readSubmissionsStore(): Promise<SubmissionsStoreFile> {
  try {
    const raw = await fs.readFile(assertInsideDataDir(SUBMISSIONS_STORE_PATH), 'utf8');
    const parsed = JSON.parse(raw) as SubmissionsStoreFile;
    return {
      submissions: Array.isArray(parsed.submissions) ? parsed.submissions : [],
      contestParticipants:
        parsed.contestParticipants && typeof parsed.contestParticipants === 'object'
          ? parsed.contestParticipants
          : {},
    };
  } catch {
    return { submissions: [], contestParticipants: {} };
  }
}

async function writeSubmissionsStore(store: SubmissionsStoreFile): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  const target = assertInsideDataDir(SUBMISSIONS_STORE_PATH);
  const tmp = `${target}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(store, null, 2), { encoding: 'utf8', mode: 0o600 });
  await fs.rename(tmp, target);
}

export async function recordServerSubmission(params: {
  submissionId: string;
  user: SessionPayload;
  problemId: string;
  problemTitle: string;
  contestId: string;
  code: string;
  verdict: {
    status: Verdict;
    score: number;
    maxScore: number;
    execTimeMs: number;
    memoryKb: number;
    passedTests: number;
    totalTests: number;
    errorMessage: string;
    testResults: TestCaseResult[];
  };
}): Promise<StoredSubmission> {
  const entry: StoredSubmission = {
    id: params.submissionId,
    userId: params.user.uid,
    userHandle: params.user.username,
    userDisplayName: params.user.displayName,
    userClassName: params.user.className,
    problemId: params.problemId,
    problemTitle: params.problemTitle || params.problemId,
    contestId: params.contestId || '',
    language: 'python3',
    status: params.verdict.status,
    score: params.verdict.score,
    maxScore: params.verdict.maxScore,
    execTimeMs: params.verdict.execTimeMs,
    memoryKb: params.verdict.memoryKb,
    passedTests: params.verdict.passedTests,
    totalTests: params.verdict.totalTests,
    errorMessage: (params.verdict.errorMessage || '').slice(0, 2000),
    testResults: params.verdict.testResults.slice(0, 50),
    code: params.code.slice(0, 65536),
    createdAtMs: Date.now(),
  };

  const run = storeWriteQueue.then(async () => {
    const store = await readSubmissionsStore();
    store.submissions = [entry, ...store.submissions.filter((s) => s.id !== entry.id)].slice(0, 2000);
    if (entry.contestId) {
      const existing = store.contestParticipants[entry.contestId] || [];
      if (!existing.some((p) => p.uid === entry.userId)) {
        store.contestParticipants[entry.contestId] = [
          ...existing,
          {
            uid: entry.userId,
            contestId: entry.contestId,
            handle: entry.userHandle,
            displayName: entry.userDisplayName,
            joinedAt: Date.now(),
          },
        ];
      }
    }
    await writeSubmissionsStore(store);
  });
  storeWriteQueue = run.catch(() => {});
  await run;
  return entry;
}

export async function listServerSubmissions(filters?: {
  userId?: string;
  problemId?: string;
  contestId?: string;
  limitCount?: number;
  includeCode?: boolean;
}): Promise<(Submission & { userClassName?: string; code?: string })[]> {
  const store = await readSubmissionsStore();
  const limitCount = Math.max(1, Math.min(500, filters?.limitCount || 100));
  return store.submissions
    .filter((s) => {
      if (filters?.userId && s.userId !== filters.userId) return false;
      if (filters?.problemId && s.problemId !== filters.problemId) return false;
      if (filters?.contestId && s.contestId !== filters.contestId) return false;
      return true;
    })
    .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0))
    .slice(0, limitCount)
    .map((s) => {
      if (filters?.includeCode) return s;
      const { code: _omit, ...rest } = s;
      return rest;
    });
}

export async function getServerSubmissionById(id: string): Promise<StoredSubmission | null> {
  const store = await readSubmissionsStore();
  return store.submissions.find((s) => s.id === id) || null;
}

export async function joinServerContest(
  contestId: string,
  user: SessionPayload,
): Promise<ContestParticipant[]> {
  let result: ContestParticipant[] = [];
  const run = storeWriteQueue.then(async () => {
    const store = await readSubmissionsStore();
    const list = store.contestParticipants[contestId] || [];
    const next = [
      ...list.filter((p) => p.uid !== user.uid),
      {
        uid: user.uid,
        contestId,
        handle: user.username,
        displayName: user.displayName,
        joinedAt: Date.now(),
      },
    ];
    store.contestParticipants[contestId] = next;
    await writeSubmissionsStore(store);
    result = next;
  });
  storeWriteQueue = run.catch(() => {});
  await run;
  return result;
}

export async function listServerContestParticipants(contestId: string): Promise<ContestParticipant[]> {
  const store = await readSubmissionsStore();
  return store.contestParticipants[contestId] || [];
}

export async function buildMemberStats(uid: string): Promise<PublicProfile | null> {
  const account = await findAccountByUid(uid);
  if (!account) return null;
  const store = await readSubmissionsStore();
  const mine = store.submissions.filter((s) => s.userId === uid);
  const bestByProblem = new Map<string, number>();
  const solvedSet = new Set<string>();
  let acCount = 0;

  for (const s of mine) {
    if (s.status === 'AC') {
      acCount++;
      solvedSet.add(s.problemId);
    }
    const prev = bestByProblem.get(s.problemId) || 0;
    if (s.score > prev) bestByProblem.set(s.problemId, s.score);
  }

  let totalScore = 0;
  for (const sc of bestByProblem.values()) totalScore += sc;

  return {
    uid: account.uid,
    displayName: account.displayName,
    handle: account.username,
    role: account.role,
    solvedCount: solvedSet.size,
    totalSubmissions: mine.length,
    acSubmissions: acCount,
    totalScore: Math.round(totalScore * 10) / 10,
    solvedProblemIds: Array.from(solvedSet),
    updatedAt: Date.now(),
  };
}

export async function buildLeaderboard(): Promise<(PublicProfile & { stt: number; className: string })[]> {
  const [roster, store] = await Promise.all([loadRoster(), readSubmissionsStore()]);
  const members = roster.filter((a) => a.role !== 'admin');

  const rows = members.map((m) => {
    const mine = store.submissions.filter((s) => s.userId === m.uid);
    const bestByProblem = new Map<string, number>();
    const solvedSet = new Set<string>();
    let acCount = 0;

    for (const s of mine) {
      if (s.status === 'AC') {
        acCount++;
        solvedSet.add(s.problemId);
      }
      const prev = bestByProblem.get(s.problemId) || 0;
      if (s.score > prev) bestByProblem.set(s.problemId, s.score);
    }

    let totalScore = 0;
    for (const sc of bestByProblem.values()) totalScore += sc;

    return {
      stt: m.stt,
      uid: m.uid,
      displayName: m.displayName,
      handle: m.username,
      className: m.className,
      role: m.role,
      solvedCount: solvedSet.size,
      totalSubmissions: mine.length,
      acSubmissions: acCount,
      totalScore: Math.round(totalScore * 10) / 10,
      solvedProblemIds: Array.from(solvedSet),
      updatedAt: Date.now(),
    };
  });

  rows.sort((a, b) => {
    if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
    if (b.solvedCount !== a.solvedCount) return b.solvedCount - a.solvedCount;
    const rateA = a.totalSubmissions ? a.acSubmissions / a.totalSubmissions : 0;
    const rateB = b.totalSubmissions ? b.acSubmissions / b.totalSubmissions : 0;
    if (rateB !== rateA) return rateB - rateA;
    return a.stt - b.stt;
  });

  return rows;
}

export async function buildAdminOverview() {
  const [roster, store] = await Promise.all([loadRoster(), readSubmissionsStore()]);
  const members = roster.filter((a) => a.role !== 'admin').sort((a, b) => a.stt - b.stt);

  const memberSummaries = members.map((m) => {
    const mine = store.submissions
      .filter((s) => s.userId === m.uid)
      .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
    const bestScoreByProblem: Record<string, number> = {};
    const statusByProblem: Record<string, Verdict> = {};
    const solvedSet = new Set<string>();
    let acSubmissions = 0;

    for (const s of mine) {
      if (s.status === 'AC') {
        acSubmissions++;
        solvedSet.add(s.problemId);
      }
      const prev = bestScoreByProblem[s.problemId] ?? -1;
      if (s.score > prev || (s.score === prev && s.status === 'AC')) {
        bestScoreByProblem[s.problemId] = s.score;
        statusByProblem[s.problemId] = s.status;
      }
    }

    const totalScore = Math.round(
      Object.values(bestScoreByProblem).reduce((acc, v) => acc + v, 0) * 10,
    ) / 10;

    return {
      stt: m.stt,
      uid: m.uid,
      username: m.username,
      displayName: m.displayName,
      className: m.className,
      solvedCount: solvedSet.size,
      totalScore,
      totalSubmissions: mine.length,
      acSubmissions,
      lastSubmissionAtMs: mine[0]?.createdAtMs || null,
      bestScoreByProblem,
      statusByProblem,
    };
  });

  return {
    members: memberSummaries,
    submissions: store.submissions.slice(0, 300),
  };
}
