import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import type { User as FirebaseUser } from 'firebase/auth';
import { buildSeedContests, SEED_PROBLEMS } from '../data/seedProblems.ts';
import type {
  Contest,
  ContestParticipant,
  Problem,
  PublicProfile,
  Submission,
  TestCaseResult,
  UserPrivate,
  UserRole,
  Verdict,
} from '../types/judge.ts';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  db,
  handleFirestoreError,
  OperationType,
} from './firebase.ts';

function sanitizeHandle(raw: string): string {
  const base = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 28);
  return base.length >= 2 ? base : `member_${Math.floor(1000 + Math.random() * 9000)}`;
}

export function timestampToMs(val: unknown): number {
  if (!val) return Date.now();
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'object' && val !== null && 'seconds' in val) {
    return Number((val as { seconds: number }).seconds) * 1000;
  }
  if (typeof val === 'number') return val;
  if (typeof val === 'string') {
    const parsed = Date.parse(val);
    return Number.isNaN(parsed) ? Date.now() : parsed;
  }
  return Date.now();
}

export async function syncUserProfile(
  fbUser: FirebaseUser,
): Promise<{ userPrivate: UserPrivate; publicProfile: PublicProfile }> {
  await fbUser.getIdToken();
  const uid = fbUser.uid;
  const email = (fbUser.email || fbUser.providerData?.[0]?.email || '').trim();
  const isBootAdmin = Boolean(
    fbUser.emailVerified && email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase(),
  );
  const initialRole: UserRole = isBootAdmin ? 'admin' : 'member';
  const displayName = (fbUser.displayName || email.split('@')[0] || 'Thành viên TechTonic').slice(0, 80);
  const handle = sanitizeHandle(email.split('@')[0] || displayName);

  const userRef = doc(db, 'users', uid);
  const pubRef = doc(db, 'publicProfiles', uid);

  let userPrivate: UserPrivate;
  try {
    const snap = await getDoc(userRef);
    if (!snap.exists()) {
      const newUser = {
        uid,
        email,
        displayName,
        handle,
        role: initialRole,
        avatarUrl: (fbUser.photoURL || '').slice(0, 500),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(userRef, newUser);
      userPrivate = {
        uid,
        email,
        displayName,
        handle,
        role: initialRole,
        avatarUrl: newUser.avatarUrl,
      };
    } else {
      userPrivate = snap.data() as UserPrivate;
      if (isBootAdmin && userPrivate.role !== 'admin') {
        await updateDoc(userRef, {
          role: 'admin',
          updatedAt: serverTimestamp(),
        });
        userPrivate = { ...userPrivate, role: 'admin' };
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}`);
  }

  let publicProfile: PublicProfile;
  try {
    const pubSnap = await getDoc(pubRef);
    if (!pubSnap.exists()) {
      const newPub = {
        uid,
        displayName: userPrivate.displayName,
        handle: userPrivate.handle,
        role: userPrivate.role,
        solvedCount: 0,
        totalSubmissions: 0,
        acSubmissions: 0,
        totalScore: 0,
        solvedProblemIds: [],
        updatedAt: serverTimestamp(),
      };
      await setDoc(pubRef, newPub);
      publicProfile = {
        ...newPub,
        updatedAt: Date.now(),
      };
    } else {
      publicProfile = pubSnap.data() as PublicProfile;
      if (isBootAdmin && publicProfile.role !== 'admin') {
        await updateDoc(pubRef, {
          role: 'admin',
          updatedAt: serverTimestamp(),
        });
        publicProfile = { ...publicProfile, role: 'admin' };
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `publicProfiles/${uid}`);
  }

  return { userPrivate, publicProfile };
}

export async function updateMyProfile(
  uid: string,
  displayName: string,
  handle: string,
): Promise<void> {
  const cleanName = displayName.trim().slice(0, 80);
  const cleanHandle = sanitizeHandle(handle);
  if (cleanName.length < 1 || cleanHandle.length < 2) {
    throw new Error('Tên hiển thị hoặc handle không hợp lệ.');
  }
  try {
    await updateDoc(doc(db, 'users', uid), {
      displayName: cleanName,
      handle: cleanHandle,
      updatedAt: serverTimestamp(),
    });
    await updateDoc(doc(db, 'publicProfiles', uid), {
      displayName: cleanName,
      handle: cleanHandle,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
  }
}

const REMOVED_LEGACY_CONTEST_IDS = ['tt-weekly-round-1', 'tt-algo-cup-ioi'] as const;

/**
 * Seeds any missing built-in problems/contests into Firestore once when staff/admin signs in,
 * and cleans up removed legacy seed contests if they still exist in Firestore.
 * Never overwrites existing documents so admin edits are always preserved.
 */
export async function seedInitialBankIfNeeded(staffUid: string): Promise<boolean> {
  const sentinelRef = doc(db, 'meta', 'seed');
  const reviewContestRef = doc(db, 'contests', 'tt-on-tap-cuoi-khoa');
  const legacyRefs = REMOVED_LEGACY_CONTEST_IDS.map((id) => doc(db, 'contests', id));

  let sentinelExists = false;
  let reviewContestExists = false;
  let existingLegacyRefs: typeof legacyRefs = [];
  try {
    const [sentinelSnap, reviewSnap, ...legacySnaps] = await Promise.all([
      getDoc(sentinelRef),
      getDoc(reviewContestRef),
      ...legacyRefs.map((ref) => getDoc(ref)),
    ]);
    sentinelExists = sentinelSnap.exists();
    reviewContestExists = reviewSnap.exists();
    existingLegacyRefs = legacyRefs.filter((_, idx) => legacySnaps[idx]?.exists());
    if (sentinelExists && reviewContestExists && existingLegacyRefs.length === 0) return false;
  } catch {
    return false;
  }

  try {
    const batch = writeBatch(db);
    let writeCount = 0;

    for (const legacyRef of existingLegacyRefs) {
      batch.delete(legacyRef);
      writeCount++;
    }

    if (!sentinelExists || !reviewContestExists) {
      for (const bundle of SEED_PROBLEMS) {
        const pRef = doc(db, 'problems', bundle.problem.id);
        const existing = await getDoc(pRef);
        if (!existing.exists()) {
          batch.set(pRef, {
            ...bundle.problem,
            authorId: staffUid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          writeCount++;
        }
      }

      const contests = buildSeedContests();
      for (const c of contests) {
        const cRef = doc(db, 'contests', c.id);
        const existing = await getDoc(cRef);
        if (!existing.exists()) {
          batch.set(cRef, {
            ...c,
            createdBy: staffUid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          writeCount++;
        }
      }
    }

    if (!sentinelExists) {
      batch.set(sentinelRef, {
        seeded: true,
        seededBy: staffUid,
        seededAt: serverTimestamp(),
      });
      writeCount++;
    }

    if (writeCount > 0) {
      await batch.commit();
      return true;
    }
    return false;
  } catch (error) {
    console.warn('Initial seeding skipped or already completed:', error);
    return false;
  }
}

export async function listProblems(includeUnpublished = false): Promise<Problem[]> {
  try {
    const q = includeUnpublished
      ? query(collection(db, 'problems'), limit(100))
      : query(collection(db, 'problems'), where('isPublished', '==', true), limit(100));
    const snap = await getDocs(q);
    if (snap.empty) {
      return SEED_PROBLEMS.map((b) => ({
        ...b.problem,
        authorId: 'tech-tonic',
      }));
    }
    return snap.docs
      .map((d) => {
        const prob = d.data() as Problem;
        if (prob.id === 'tt-ot-01-phan-loai-chuoi' && prob.sampleCases?.length) {
          return {
            ...prob,
            sampleCases: prob.sampleCases.map((sc) => ({
              ...sc,
              input: sc.input.endsWith('\n\n')
                ? sc.input
                : `${sc.input.replace(/\n+$/, '')}\n\n`,
            })),
          };
        }
        return prob;
      })
      .sort((a, b) => a.id.localeCompare(b.id));
  } catch (error) {
    console.warn('Using built-in seed problems (Firestore unavailable):', error);
    return SEED_PROBLEMS.map((b) => ({
      ...b.problem,
      authorId: 'tech-tonic',
    }));
  }
}

export async function saveProblem(
  problem: Omit<Problem, 'createdAt' | 'updatedAt'>,
  isNew: boolean,
): Promise<void> {
  const ref = doc(db, 'problems', problem.id);
  try {
    if (isNew) {
      await setDoc(ref, {
        ...problem,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        slug: problem.slug,
        title: problem.title,
        statementMd: problem.statementMd,
        difficulty: problem.difficulty,
        tags: problem.tags.slice(0, 10),
        timeLimitMs: problem.timeLimitMs,
        memoryLimitMb: problem.memoryLimitMb,
        scoringMode: problem.scoringMode,
        maxScore: problem.maxScore,
        sampleCases: problem.sampleCases.slice(0, 5),
        starterCode: problem.starterCode.slice(0, 5000),
        testCaseCount: problem.testCaseCount,
        isPublished: problem.isPublished,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, `problems/${problem.id}`);
  }
}

export async function deleteProblemDoc(problemId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'problems', problemId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `problems/${problemId}`);
  }
}

export async function listContests(includeUnpublished = false): Promise<Contest[]> {
  try {
    const q = includeUnpublished
      ? query(collection(db, 'contests'), limit(50))
      : query(collection(db, 'contests'), where('isPublished', '==', true), limit(50));
    const snap = await getDocs(q);
    if (snap.empty) {
      return buildSeedContests().map((c) => ({
        ...c,
        createdBy: 'tech-tonic',
      }));
    }
    const hiddenIds = new Set<string>(REMOVED_LEGACY_CONTEST_IDS);
    const loaded = snap.docs
      .map((d) => d.data() as Contest)
      .filter((c) => !hiddenIds.has(c.id))
      .sort((a, b) => Date.parse(b.startTime) - Date.parse(a.startTime));
    if (loaded.length === 0) {
      return buildSeedContests().map((c) => ({
        ...c,
        createdBy: 'tech-tonic',
      }));
    }
    return loaded;
  } catch (error) {
    console.warn('Using built-in seed contests (Firestore unavailable):', error);
    return buildSeedContests().map((c) => ({
      ...c,
      createdBy: 'tech-tonic',
    }));
  }
}

export async function saveContest(
  contest: Omit<Contest, 'createdAt' | 'updatedAt'>,
  isNew: boolean,
): Promise<void> {
  const ref = doc(db, 'contests', contest.id);
  try {
    if (isNew) {
      await setDoc(ref, {
        ...contest,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        slug: contest.slug,
        title: contest.title,
        description: contest.description.slice(0, 5000),
        mode: contest.mode,
        startTime: contest.startTime,
        endTime: contest.endTime,
        problemRefs: contest.problemRefs.slice(0, 26),
        isPublished: contest.isPublished,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, `contests/${contest.id}`);
  }
}

export async function deleteContestDoc(contestId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'contests', contestId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `contests/${contestId}`);
  }
}

export async function joinContest(
  contestId: string,
  user: { uid: string; handle: string; displayName: string },
): Promise<void> {
  const ref = doc(db, 'contests', contestId, 'participants', user.uid);
  try {
    await setDoc(ref, {
      uid: user.uid,
      contestId,
      handle: user.handle,
      displayName: user.displayName,
      joinedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.CREATE,
      `contests/${contestId}/participants/${user.uid}`,
    );
  }
}

export async function listContestParticipants(contestId: string): Promise<ContestParticipant[]> {
  try {
    const q = query(
      collection(db, 'contests', contestId, 'participants'),
      where('contestId', '==', contestId),
      limit(200),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as ContestParticipant);
  } catch (error) {
    console.warn('Could not fetch Firestore contest participants:', error);
    return [];
  }
}

export async function persistSubmissionAndUpdateStats(params: {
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
}): Promise<Submission> {
  const { submissionId, user, problem, contestId, code, verdict } = params;
  const subRef = doc(db, 'submissions', submissionId);
  const srcRef = doc(db, 'submissions', submissionId, 'source', 'code');

  const subPayload = {
    id: submissionId,
    userId: user.uid,
    userHandle: user.handle,
    userDisplayName: user.displayName,
    problemId: problem.id,
    problemTitle: problem.title,
    contestId: contestId || '',
    language: 'python3' as const,
    status: verdict.status,
    score: verdict.score,
    maxScore: verdict.maxScore,
    execTimeMs: verdict.execTimeMs,
    memoryKb: verdict.memoryKb,
    passedTests: verdict.passedTests,
    totalTests: verdict.totalTests,
    errorMessage: (verdict.errorMessage || '').slice(0, 2000),
    testResults: verdict.testResults.slice(0, 50),
    createdAt: serverTimestamp(),
  };

  try {
    await setDoc(subRef, subPayload);
    await setDoc(srcRef, {
      userId: user.uid,
      code: code.slice(0, 65536),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `submissions/${submissionId}`);
  }

  // Update public profile stats
  try {
    const pubRef = doc(db, 'publicProfiles', user.uid);
    const pubSnap = await getDoc(pubRef);
    const current = (pubSnap.exists() ? pubSnap.data() : user) as PublicProfile;
    const solvedSet = new Set(current.solvedProblemIds || []);
    const wasAlreadySolved = solvedSet.has(problem.id);
    if (verdict.status === 'AC' && solvedSet.size < 200) {
      solvedSet.add(problem.id);
    }
    const nextSolvedIds = Array.from(solvedSet);
    const addedScore = verdict.status === 'AC' && !wasAlreadySolved ? problem.maxScore : 0;

    await updateDoc(pubRef, {
      totalSubmissions: (current.totalSubmissions || 0) + 1,
      acSubmissions: (current.acSubmissions || 0) + (verdict.status === 'AC' ? 1 : 0),
      solvedProblemIds: nextSolvedIds,
      solvedCount: nextSolvedIds.length,
      totalScore: (current.totalScore || 0) + addedScore,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `publicProfiles/${user.uid}`);
  }

  return {
    ...subPayload,
    createdAtMs: Date.now(),
  };
}

export async function listSubmissions(filters?: {
  problemId?: string;
  contestId?: string;
  userId?: string;
  limitCount?: number;
}): Promise<Submission[]> {
  try {
    const constraints = [];
    if (filters?.userId) {
      constraints.push(where('userId', '==', filters.userId));
    } else {
      constraints.push(where('language', '==', 'python3'));
    }
    if (filters?.problemId) constraints.push(where('problemId', '==', filters.problemId));
    if (filters?.contestId) constraints.push(where('contestId', '==', filters.contestId));
    constraints.push(limit(filters?.limitCount || 80));

    const q = query(collection(db, 'submissions'), ...constraints);
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data() as Submission;
        return { ...data, createdAtMs: timestampToMs(data.createdAt) };
      })
      .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
  } catch (error) {
    console.warn('Could not fetch Firestore submissions:', error);
    return [];
  }
}

export async function getSubmissionSourceCode(submissionId: string): Promise<string | null> {
  try {
    const snap = await getDoc(doc(db, 'submissions', submissionId, 'source', 'code'));
    if (!snap.exists()) return null;
    return String(snap.data().code || '');
  } catch {
    return null;
  }
}

export async function listLeaderboard(): Promise<PublicProfile[]> {
  try {
    const q = query(
      collection(db, 'publicProfiles'),
      where('solvedCount', '>=', 0),
      orderBy('solvedCount', 'desc'),
      limit(100),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as PublicProfile)
      .sort((a, b) => {
        if (b.solvedCount !== a.solvedCount) return b.solvedCount - a.solvedCount;
        if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
        const rateA = a.totalSubmissions ? a.acSubmissions / a.totalSubmissions : 0;
        const rateB = b.totalSubmissions ? b.acSubmissions / b.totalSubmissions : 0;
        return rateB - rateA;
      });
  } catch (error) {
    console.warn('Could not fetch Firestore leaderboard:', error);
    return [];
  }
}

export async function listAllUsersAdmin(): Promise<UserPrivate[]> {
  try {
    const q = query(collection(db, 'users'), limit(200));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as UserPrivate)
      .sort((a, b) => a.handle.localeCompare(b.handle));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'users');
  }
}

export async function updateUserRoleAdmin(uid: string, role: UserRole): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', uid), {
      role,
      updatedAt: serverTimestamp(),
    });
    await updateDoc(doc(db, 'publicProfiles', uid), {
      role,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
  }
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

  // Chronological order is mandatory for ICPC penalty calculation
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
    } else {
      // ICPC: ignore further attempts after first AC; CE does not incur penalty
      if (!cell.solved) {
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
  // Prepend UTF-8 BOM so Microsoft Excel renders Vietnamese characters properly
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
