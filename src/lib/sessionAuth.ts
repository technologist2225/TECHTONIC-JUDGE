import type { ContestParticipant, PublicProfile, Submission, UserRole, Verdict } from '../types/judge.ts';

export interface RosterAccount {
  stt: number;
  uid: string;
  username: string;
  displayName: string;
  className: string;
  role: UserRole;
}

export interface RosterMemberSummary {
  stt: number;
  uid: string;
  username: string;
  displayName: string;
  className: string;
}

export interface AuthStatusResponse {
  needsAdminSetup: boolean;
  hasCustomMemberPassword: boolean;
  adminPasswordManagedByEnv?: boolean;
  members: RosterMemberSummary[];
}

export interface LeaderboardEntry extends PublicProfile {
  stt: number;
  className: string;
}

export interface AdminMemberOverview {
  stt: number;
  uid: string;
  username: string;
  displayName: string;
  className: string;
  solvedCount: number;
  totalScore: number;
  totalSubmissions: number;
  acSubmissions: number;
  lastSubmissionAtMs: number | null;
  bestScoreByProblem: Record<string, number>;
  statusByProblem: Record<string, Verdict>;
}

export interface AdminSubmissionRecord extends Submission {
  userClassName?: string;
  code: string;
}

export interface AdminOverviewResponse {
  members: AdminMemberOverview[];
  submissions: AdminSubmissionRecord[];
}

// Keep the session Bearer token strictly in JavaScript memory (never in localStorage/sessionStorage).
let inMemorySessionToken: string | null = null;

export function getSessionToken(): string | null {
  return inMemorySessionToken;
}

export function setSessionToken(token: string | null): void {
  inMemorySessionToken = token;
}

export function clearSessionToken(): void {
  inMemorySessionToken = null;
}

export function resolveApiUrl(path: string): string {
  const apiBase = ((import.meta.env.VITE_JUDGE_API_URL as string | undefined) || '')
    .trim()
    .replace(/\/+$/, '');
  return apiBase && path.startsWith('/api/') ? `${apiBase}${path}` : path;
}

export async function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  if (!headers.has('Content-Type') && init.body && typeof init.body === 'string') {
    headers.set('Content-Type', 'application/json');
  }
  if (!headers.has('X-Requested-With')) {
    headers.set('X-Requested-With', 'TechTonicJudge');
  }
  if (inMemorySessionToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${inMemorySessionToken}`);
  }
  return fetch(resolveApiUrl(path), {
    ...init,
    credentials: 'include',
    headers,
  });
}

async function parseJsonSafe<T>(res: Response): Promise<T | null> {
  try {
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

export type SessionCheckResult =
  | { status: 'ok'; user: RosterAccount; stats: PublicProfile | null }
  | { status: 'unauthenticated' }
  | { status: 'error' };

export async function fetchAuthStatus(): Promise<AuthStatusResponse> {
  const res = await apiFetch('/api/auth/status');
  const data = await parseJsonSafe<AuthStatusResponse & { error?: string }>(res);
  if (!res.ok || !data) {
    throw new Error(data?.error || 'Không thể tải danh sách tài khoản CLB.');
  }
  return data;
}

export async function loginWithAccount(
  username: string,
  password: string,
): Promise<{ token: string; user: RosterAccount; stats: PublicProfile | null }> {
  const res = await apiFetch('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  });
  const data = await parseJsonSafe<{
    token?: string;
    user?: RosterAccount;
    stats?: PublicProfile | null;
    error?: string;
  }>(res);
  if (!res.ok || !data?.token || !data?.user) {
    throw new Error(
      data?.error || 'Máy chủ đang bận hoặc không phản hồi. Vui lòng thử lại sau vài giây.',
    );
  }
  setSessionToken(data.token);
  return { token: data.token, user: data.user, stats: data.stats || null };
}

export async function setupInitialAdmin(
  password: string,
): Promise<{ token: string; user: RosterAccount; stats: PublicProfile | null }> {
  const res = await apiFetch('/api/auth/setup-admin', {
    method: 'POST',
    body: JSON.stringify({ password }),
  });
  const data = await parseJsonSafe<{
    token?: string;
    user?: RosterAccount;
    stats?: PublicProfile | null;
    error?: string;
  }>(res);
  if (!res.ok || !data?.token || !data?.user) {
    throw new Error(data?.error || 'Không thể thiết lập mật khẩu Admin.');
  }
  setSessionToken(data.token);
  return { token: data.token, user: data.user, stats: data.stats || null };
}

export async function fetchCurrentSession(): Promise<SessionCheckResult> {
  try {
    const res = await apiFetch('/api/auth/me');
    if (res.status === 401) {
      clearSessionToken();
      return { status: 'unauthenticated' };
    }
    if (!res.ok) {
      return { status: 'error' };
    }
    const data = await parseJsonSafe<{
      token?: string;
      user?: RosterAccount;
      stats?: PublicProfile | null;
    }>(res);
    if (!data?.user) return { status: 'error' };
    if (data.token) setSessionToken(data.token);
    return { status: 'ok', user: data.user, stats: data.stats || null };
  } catch {
    return { status: 'error' };
  }
}

export async function logoutSessionApi(): Promise<void> {
  try {
    await apiFetch('/api/auth/logout', {
      method: 'POST',
      body: JSON.stringify({}),
    });
  } catch {
    // Ignore network errors during logout cleanup
  } finally {
    clearSessionToken();
  }
}

export async function fetchServerSubmissions(filters?: {
  userId?: string;
  problemId?: string;
  contestId?: string;
  limit?: number;
}): Promise<(Submission & { userClassName?: string })[]> {
  const params = new URLSearchParams();
  if (filters?.userId) params.set('userId', filters.userId);
  if (filters?.problemId) params.set('problemId', filters.problemId);
  if (filters?.contestId) params.set('contestId', filters.contestId);
  if (filters?.limit) params.set('limit', String(filters.limit));
  const qs = params.toString();
  const res = await apiFetch(`/api/submissions${qs ? `?${qs}` : ''}`);
  if (!res.ok) return [];
  const data = (await res.json()) as { submissions?: (Submission & { userClassName?: string })[] };
  return data.submissions || [];
}

export async function fetchSubmissionSource(subId: string): Promise<string | null> {
  const res = await apiFetch(`/api/submissions/${encodeURIComponent(subId)}/source`);
  if (!res.ok) return null;
  const data = (await res.json()) as { code?: string };
  return typeof data.code === 'string' ? data.code : null;
}

export async function fetchServerLeaderboard(): Promise<LeaderboardEntry[]> {
  const res = await apiFetch('/api/leaderboard');
  if (!res.ok) return [];
  const data = (await res.json()) as { leaderboard?: LeaderboardEntry[] };
  return data.leaderboard || [];
}

export async function fetchContestParticipants(contestId: string): Promise<ContestParticipant[]> {
  const res = await apiFetch(`/api/contests/${encodeURIComponent(contestId)}/participants`);
  if (!res.ok) return [];
  const data = (await res.json()) as { participants?: ContestParticipant[] };
  return data.participants || [];
}

export async function joinServerContestApi(contestId: string): Promise<ContestParticipant[]> {
  const res = await apiFetch(`/api/contests/${encodeURIComponent(contestId)}/join`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
  const data = (await res.json()) as { participants?: ContestParticipant[]; error?: string };
  if (!res.ok) {
    throw new Error(data.error || 'Không thể đăng ký tham gia kỳ thi.');
  }
  return data.participants || [];
}

export async function fetchAdminOverview(): Promise<AdminOverviewResponse> {
  const res = await apiFetch('/api/admin/overview');
  const data = (await res.json()) as AdminOverviewResponse & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || 'Không thể tải dữ liệu quản trị.');
  }
  return data;
}

export async function resetMemberPasswordApi(uid: string, password: string): Promise<void> {
  const res = await apiFetch(`/api/admin/members/${encodeURIComponent(uid)}/password`, {
    method: 'POST',
    body: JSON.stringify({ password }),
  });
  const data = await parseJsonSafe<{ ok?: boolean; error?: string }>(res);
  if (!res.ok) {
    throw new Error(data?.error || 'Không thể đổi mật khẩu thành viên.');
  }
}

export async function changeMyPasswordApi(
  currentPassword: string,
  newPassword: string,
): Promise<void> {
  const res = await apiFetch('/api/auth/change-password', {
    method: 'POST',
    body: JSON.stringify({ currentPassword, newPassword }),
  });
  const data = await parseJsonSafe<{ ok?: boolean; error?: string }>(res);
  if (!res.ok) {
    throw new Error(data?.error || 'Không thể đổi mật khẩu.');
  }
}
