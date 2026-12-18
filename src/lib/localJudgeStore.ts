import type { ContestParticipant, Problem, PublicProfile, Submission, TestCaseResult, Verdict } from '../types/judge.ts';

const PROFILE_KEY = 'tt-judge:guest-profile:v1';
const SUBMISSIONS_KEY = 'tt-judge:local-submissions:v1';
const SOURCES_KEY = 'tt-judge:local-sources:v1';
const PARTICIPANTS_KEY = 'tt-judge:local-contest-participants:v1';
const MAX_LOCAL_SUBMISSIONS = 150;

export function sanitizeGuestHandle(raw: string): string {
  const base = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '')
    .toLowerCase()
    .slice(0, 28);
  return base.length >= 2 ? base : `thi_sinh_${Math.floor(1000 + Math.random() * 9000)}`;
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota or restricted storage errors
  }
}

export function getOrCreateGuestProfile(): PublicProfile {
  const saved = readJson<PublicProfile | null>(PROFILE_KEY, null);
  if (saved && typeof saved.uid === 'string' && saved.uid.length > 0) {
    return {
      uid: saved.uid,
      displayName: saved.displayName || 'Thí sinh TechTonic',
      handle: saved.handle || sanitizeGuestHandle(saved.displayName || 'thi_sinh'),
      role: 'member',
      solvedCount: Number(saved.solvedCount) || 0,
      totalSubmissions: Number(saved.totalSubmissions) || 0,
      acSubmissions: Number(saved.acSubmissions) || 0,
      totalScore: Number(saved.totalScore) || 0,
      solvedProblemIds: Array.isArray(saved.solvedProblemIds) ? saved.solvedProblemIds : [],
      updatedAt: saved.updatedAt || Date.now(),
    };
  }

  const suffix = Math.floor(1000 + Math.random() * 9000);
  const fresh: PublicProfile = {
    uid: `guest_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    displayName: 'Thí sinh TechTonic',
    handle: `thi_sinh_${suffix}`,
    role: 'member',
    solvedCount: 0,
    totalSubmissions: 0,
    acSubmissions: 0,
    totalScore: 0,
    solvedProblemIds: [],
    updatedAt: Date.now(),
  };
  writeJson(PROFILE_KEY, fresh);
  return fresh;
}

export function updateGuestProfile(displayName: string, handle?: string): PublicProfile {
  const current = getOrCreateGuestProfile();
  const cleanName = displayName.trim().slice(0, 80);
  if (cleanName.length < 1) {
    throw new Error('Vui lòng nhập tên hiển thị.');
  }
  const cleanHandle = sanitizeGuestHandle(handle && handle.trim() ? handle : cleanName);
  const updated: PublicProfile = {
    ...current,
    displayName: cleanName,
    handle: cleanHandle,
    updatedAt: Date.now(),
  };
  writeJson(PROFILE_KEY, updated);

  // Sync updated name/handle onto existing local submissions & contest participants
  const subs = readJson<Submission[]>(SUBMISSIONS_KEY, []);
  if (subs.length > 0) {
    writeJson(
      SUBMISSIONS_KEY,
      subs.map((s) =>
        s.userId === updated.uid
          ? { ...s, userDisplayName: updated.displayName, userHandle: updated.handle }
          : s,
      ),
    );
  }

  const allParts = readJson<Record<string, ContestParticipant[]>>(PARTICIPANTS_KEY, {});
  let changedParts = false;
  for (const cid of Object.keys(allParts)) {
    allParts[cid] = (allParts[cid] || []).map((p) => {
      if (p.uid === updated.uid) {
        changedParts = true;
        return { ...p, displayName: updated.displayName, handle: updated.handle };
      }
      return p;
    });
  }
  if (changedParts) {
    writeJson(PARTICIPANTS_KEY, allParts);
  }

  return updated;
}

export function recordLocalSubmission(params: {
  submissionId: string;
  user: PublicProfile;
  problem: Problem;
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
}): { submission: Submission; profile: PublicProfile } {
  const { submissionId, user, problem, contestId, code, verdict } = params;
  const now = Date.now();

  const submission: Submission = {
    id: submissionId,
    userId: user.uid,
    userHandle: user.handle,
    userDisplayName: user.displayName,
    problemId: problem.id,
    problemTitle: problem.title,
    contestId: contestId || '',
    language: 'python3',
    status: verdict.status,
    score: verdict.score,
    maxScore: verdict.maxScore,
    execTimeMs: verdict.execTimeMs,
    memoryKb: verdict.memoryKb,
    passedTests: verdict.passedTests,
    totalTests: verdict.totalTests,
    errorMessage: (verdict.errorMessage || '').slice(0, 2000),
    testResults: verdict.testResults.slice(0, 50),
    createdAtMs: now,
  };

  const existingSubs = readJson<Submission[]>(SUBMISSIONS_KEY, []);
  const nextSubs = [submission, ...existingSubs.filter((s) => s.id !== submissionId)].slice(
    0,
    MAX_LOCAL_SUBMISSIONS,
  );
  writeJson(SUBMISSIONS_KEY, nextSubs);

  const sources = readJson<Record<string, string>>(SOURCES_KEY, {});
  sources[submissionId] = code.slice(0, 65536);
  const keepIds = new Set(nextSubs.map((s) => s.id));
  for (const key of Object.keys(sources)) {
    if (!keepIds.has(key)) delete sources[key];
  }
  writeJson(SOURCES_KEY, sources);

  // Update guest profile stats
  const current = getOrCreateGuestProfile();
  const solvedSet = new Set(current.solvedProblemIds || []);
  const wasAlreadySolved = solvedSet.has(problem.id);
  if (verdict.status === 'AC' && solvedSet.size < 200) {
    solvedSet.add(problem.id);
  }
  const nextSolvedIds = Array.from(solvedSet);
  const addedScore = verdict.status === 'AC' && !wasAlreadySolved ? problem.maxScore : 0;

  const updatedProfile: PublicProfile = {
    ...current,
    totalSubmissions: (current.totalSubmissions || 0) + 1,
    acSubmissions: (current.acSubmissions || 0) + (verdict.status === 'AC' ? 1 : 0),
    solvedProblemIds: nextSolvedIds,
    solvedCount: nextSolvedIds.length,
    totalScore: (current.totalScore || 0) + addedScore,
    updatedAt: now,
  };
  writeJson(PROFILE_KEY, updatedProfile);

  // Auto-join contest locally if submitting inside a contest
  if (contestId) {
    joinLocalContest(contestId, {
      uid: updatedProfile.uid,
      handle: updatedProfile.handle,
      displayName: updatedProfile.displayName,
    });
  }

  return { submission, profile: updatedProfile };
}

export function listLocalSubmissions(filters?: {
  problemId?: string;
  contestId?: string;
  userId?: string;
  limitCount?: number;
}): Submission[] {
  const subs = readJson<Submission[]>(SUBMISSIONS_KEY, []);
  return subs
    .filter((s) => {
      if (filters?.userId && s.userId !== filters.userId) return false;
      if (filters?.problemId && s.problemId !== filters.problemId) return false;
      if (filters?.contestId && s.contestId !== filters.contestId) return false;
      return true;
    })
    .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0))
    .slice(0, filters?.limitCount || 80);
}

export function getLocalSubmissionCode(submissionId: string): string | null {
  const sources = readJson<Record<string, string>>(SOURCES_KEY, {});
  return typeof sources[submissionId] === 'string' ? sources[submissionId] : null;
}

export function joinLocalContest(
  contestId: string,
  user: { uid: string; handle: string; displayName: string },
): void {
  const allParts = readJson<Record<string, ContestParticipant[]>>(PARTICIPANTS_KEY, {});
  const list = allParts[contestId] || [];
  const next = [
    ...list.filter((p) => p.uid !== user.uid),
    {
      uid: user.uid,
      contestId,
      handle: user.handle,
      displayName: user.displayName,
      joinedAt: Date.now(),
    },
  ];
  allParts[contestId] = next;
  writeJson(PARTICIPANTS_KEY, allParts);
}

export function listLocalContestParticipants(contestId: string): ContestParticipant[] {
  const allParts = readJson<Record<string, ContestParticipant[]>>(PARTICIPANTS_KEY, {});
  return allParts[contestId] || [];
}
