import { buildSeedContests, SEED_PROBLEMS } from '../data/seedProblems.ts';
import type { Contest, ContestParticipant, Problem, Submission } from '../types/judge.ts';

const CUSTOM_PROBLEMS_KEY = 'tt-judge-custom-problems-v1';
const DELETED_PROBLEMS_KEY = 'tt-judge-deleted-problems-v1';
const CUSTOM_CONTESTS_KEY = 'tt-judge-custom-contests-v1';
const DELETED_CONTESTS_KEY = 'tt-judge-deleted-contests-v1';

function readJsonStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJsonStorage(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
}

export async function listProblems(includeUnpublished = false): Promise<Problem[]> {
  const customMap = readJsonStorage<Record<string, Problem>>(CUSTOM_PROBLEMS_KEY, {});
  const deletedSet = new Set(readJsonStorage<string[]>(DELETED_PROBLEMS_KEY, []));

  const merged = new Map<string, Problem>();
  for (const bundle of SEED_PROBLEMS) {
    if (!deletedSet.has(bundle.problem.id)) {
      merged.set(bundle.problem.id, {
        ...bundle.problem,
        authorId: 'tech-tonic',
      });
    }
  }
  for (const [id, prob] of Object.entries(customMap)) {
    if (!deletedSet.has(id)) {
      merged.set(id, prob);
    }
  }

  return Array.from(merged.values())
    .filter((p) => (includeUnpublished ? true : p.isPublished))
    .sort((a, b) => a.id.localeCompare(b.id));
}

export async function saveProblem(
  problem: Omit<Problem, 'createdAt' | 'updatedAt'>,
  _isNew: boolean,
): Promise<void> {
  const customMap = readJsonStorage<Record<string, Problem>>(CUSTOM_PROBLEMS_KEY, {});
  const deletedSet = new Set(readJsonStorage<string[]>(DELETED_PROBLEMS_KEY, []));
  deletedSet.delete(problem.id);
  customMap[problem.id] = {
    ...problem,
    tags: problem.tags.slice(0, 10),
    sampleCases: problem.sampleCases.slice(0, 5),
    starterCode: problem.starterCode.slice(0, 5000),
  };
  writeJsonStorage(CUSTOM_PROBLEMS_KEY, customMap);
  writeJsonStorage(DELETED_PROBLEMS_KEY, Array.from(deletedSet));
}

export async function deleteProblemDoc(problemId: string): Promise<void> {
  const customMap = readJsonStorage<Record<string, Problem>>(CUSTOM_PROBLEMS_KEY, {});
  const deletedSet = new Set(readJsonStorage<string[]>(DELETED_PROBLEMS_KEY, []));
  delete customMap[problemId];
  deletedSet.add(problemId);
  writeJsonStorage(CUSTOM_PROBLEMS_KEY, customMap);
  writeJsonStorage(DELETED_PROBLEMS_KEY, Array.from(deletedSet));
}

export async function listContests(includeUnpublished = false): Promise<Contest[]> {
  const customMap = readJsonStorage<Record<string, Contest>>(CUSTOM_CONTESTS_KEY, {});
  const deletedSet = new Set(readJsonStorage<string[]>(DELETED_CONTESTS_KEY, []));

  const merged = new Map<string, Contest>();
  for (const c of buildSeedContests()) {
    if (!deletedSet.has(c.id)) {
      merged.set(c.id, {
        ...c,
        createdBy: 'tech-tonic',
      });
    }
  }
  for (const [id, c] of Object.entries(customMap)) {
    if (!deletedSet.has(id)) {
      merged.set(id, c);
    }
  }

  return Array.from(merged.values())
    .filter((c) => (includeUnpublished ? true : c.isPublished))
    .sort((a, b) => Date.parse(b.startTime) - Date.parse(a.startTime));
}

export async function saveContest(
  contest: Omit<Contest, 'createdAt' | 'updatedAt'>,
  _isNew: boolean,
): Promise<void> {
  const customMap = readJsonStorage<Record<string, Contest>>(CUSTOM_CONTESTS_KEY, {});
  const deletedSet = new Set(readJsonStorage<string[]>(DELETED_CONTESTS_KEY, []));
  deletedSet.delete(contest.id);
  customMap[contest.id] = {
    ...contest,
    description: contest.description.slice(0, 5000),
    problemRefs: contest.problemRefs.slice(0, 26),
  };
  writeJsonStorage(CUSTOM_CONTESTS_KEY, customMap);
  writeJsonStorage(DELETED_CONTESTS_KEY, Array.from(deletedSet));
}

export async function deleteContestDoc(contestId: string): Promise<void> {
  const customMap = readJsonStorage<Record<string, Contest>>(CUSTOM_CONTESTS_KEY, {});
  const deletedSet = new Set(readJsonStorage<string[]>(DELETED_CONTESTS_KEY, []));
  delete customMap[contestId];
  deletedSet.add(contestId);
  writeJsonStorage(CUSTOM_CONTESTS_KEY, customMap);
  writeJsonStorage(DELETED_CONTESTS_KEY, Array.from(deletedSet));
}

export interface StandingProblemCell {
  problemId: string;
  label: string;
  solved: boolean;
  attempts: number;
  wrongBeforeAc: number;
  penaltyMinutes: number;
  bestScore: number;
  maxPoints: number;
}

export interface ContestStandingRow {
  rank: number;
  userId: string;
  handle: string;
  displayName: string;
  solvedCount: number;
  totalPenalty: number;
  totalScore: number;
  cells: Record<string, StandingProblemCell>;
}

export function computeContestStandings(
  contest: Contest,
  submissions: Submission[],
  participants: ContestParticipant[],
): ContestStandingRow[] {
  const startMs = Date.parse(contest.startTime);
  const endMs = Date.parse(contest.endTime);

  const userMap = new Map<
    string,
    {
      userId: string;
      handle: string;
      displayName: string;
      cells: Record<string, StandingProblemCell>;
      lastAcMs: number;
    }
  >();

  const ensureUser = (uid: string, handle: string, displayName: string) => {
    let entry = userMap.get(uid);
    if (!entry) {
      const cells: Record<string, StandingProblemCell> = {};
      for (const ref of contest.problemRefs) {
        cells[ref.problemId] = {
          problemId: ref.problemId,
          label: ref.label,
          solved: false,
          attempts: 0,
          wrongBeforeAc: 0,
          penaltyMinutes: 0,
          bestScore: 0,
          maxPoints: ref.maxPoints,
        };
      }
      entry = { userId: uid, handle, displayName, cells, lastAcMs: 0 };
      userMap.set(uid, entry);
    }
    return entry;
  };

  for (const p of participants) {
    ensureUser(p.uid, p.handle, p.displayName);
  }

  const chronological = [...submissions]
    .filter((s) => s.contestId === contest.id)
    .sort((a, b) => (a.createdAtMs || 0) - (b.createdAtMs || 0));

  for (const sub of chronological) {
    const subMs = sub.createdAtMs || Date.now();
    if (!Number.isNaN(endMs) && subMs > endMs + 60_000) continue;

    const entry = ensureUser(sub.userId, sub.userHandle, sub.userDisplayName);
    const cell = entry.cells[sub.problemId];
    if (!cell) continue;

    cell.attempts++;
    const normalizedScore =
      sub.maxScore > 0 ? Math.round((sub.score / sub.maxScore) * cell.maxPoints * 10) / 10 : 0;

    if (contest.mode === 'ioi') {
      if (normalizedScore > cell.bestScore) {
        cell.bestScore = normalizedScore;
        entry.lastAcMs = Math.max(entry.lastAcMs, subMs);
      }
      if (sub.status === 'AC') cell.solved = true;
    } else if (!cell.solved) {
      if (sub.status === 'AC') {
        cell.solved = true;
        cell.bestScore = cell.maxPoints;
        const elapsedMin = Math.max(0, Math.floor((subMs - startMs) / 60_000));
        cell.penaltyMinutes = elapsedMin + cell.wrongBeforeAc * 20;
        entry.lastAcMs = Math.max(entry.lastAcMs, subMs);
      } else if (sub.status !== 'CE' && sub.status !== 'QUEUED' && sub.status !== 'RUNNING') {
        cell.wrongBeforeAc++;
      }
    }
  }

  const rows: ContestStandingRow[] = Array.from(userMap.values()).map((entry) => {
    let solvedCount = 0;
    let totalPenalty = 0;
    let totalScore = 0;
    for (const ref of contest.problemRefs) {
      const c = entry.cells[ref.problemId];
      if (!c) continue;
      if (c.solved) solvedCount++;
      totalPenalty += c.penaltyMinutes;
      totalScore += c.bestScore;
    }
    return {
      rank: 0,
      userId: entry.userId,
      handle: entry.handle,
      displayName: entry.displayName,
      solvedCount,
      totalPenalty,
      totalScore: Math.round(totalScore * 10) / 10,
      cells: entry.cells,
    };
  });

  rows.sort((a, b) => {
    if (contest.mode === 'ioi') {
      if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
      return b.solvedCount - a.solvedCount;
    }
    if (b.solvedCount !== a.solvedCount) return b.solvedCount - a.solvedCount;
    return a.totalPenalty - b.totalPenalty;
  });

  rows.forEach((row, idx) => {
    row.rank = idx + 1;
  });
  return rows;
}

export function downloadCsvFile(filename: string, headers: string[], rows: (string | number)[][]) {
  const escapeCell = (val: string | number) => {
    const str = String(val ?? '');
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const lines = [headers.map(escapeCell).join(','), ...rows.map((r) => r.map(escapeCell).join(','))];
  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
