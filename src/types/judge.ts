export type UserRole = 'member' | 'teacher' | 'admin';

export type Difficulty = 'easy' | 'medium' | 'hard';

export type ScoringMode = 'all_or_nothing' | 'weighted';

export type Verdict = 'QUEUED' | 'RUNNING' | 'AC' | 'WA' | 'TLE' | 'MLE' | 'RE' | 'CE';

export type ContestMode = 'icpc' | 'ioi';

export interface SampleCase {
  input: string;
  output: string;
  explanation?: string;
}

export interface TestCase {
  ordinal: number;
  input: string;
  expectedOutput: string;
  weight: number;
  isSample: boolean;
}

export interface Problem {
  id: string;
  slug: string;
  title: string;
  statementMd: string;
  difficulty: Difficulty;
  tags: string[];
  timeLimitMs: number;
  memoryLimitMb: number;
  scoringMode: ScoringMode;
  maxScore: number;
  sampleCases: SampleCase[];
  starterCode: string;
  testCaseCount: number;
  isPublished: boolean;
  authorId: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ContestProblemRef {
  problemId: string;
  label: string;
  maxPoints: number;
}

export interface Contest {
  id: string;
  slug: string;
  title: string;
  description: string;
  mode: ContestMode;
  startTime: string;
  endTime: string;
  problemRefs: ContestProblemRef[];
  isPublished: boolean;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ContestParticipant {
  uid: string;
  contestId: string;
  handle: string;
  displayName: string;
  joinedAt?: unknown;
}

export interface TestCaseResult {
  ordinal: number;
  status: Verdict;
  execTimeMs: number;
  memoryKb: number;
  pointsEarned: number;
  maxPoints: number;
  message?: string;
}

export interface Submission {
  id: string;
  userId: string;
  userHandle: string;
  userDisplayName: string;
  problemId: string;
  problemTitle: string;
  contestId: string;
  language: 'python3';
  status: Verdict;
  score: number;
  maxScore: number;
  execTimeMs: number;
  memoryKb: number;
  passedTests: number;
  totalTests: number;
  errorMessage: string;
  testResults: TestCaseResult[];
  createdAt?: unknown;
  createdAtMs?: number;
}

export interface UserPrivate {
  uid: string;
  email: string;
  displayName: string;
  handle: string;
  role: UserRole;
  avatarUrl?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PublicProfile {
  uid: string;
  displayName: string;
  handle: string;
  role: UserRole;
  solvedCount: number;
  totalSubmissions: number;
  acSubmissions: number;
  totalScore: number;
  solvedProblemIds: string[];
  updatedAt?: unknown;
}

export interface RunResult {
  status: Verdict;
  stdout: string;
  stderr: string;
  execTimeMs: number;
  memoryKb: number;
  message?: string;
}

export interface JudgeProgressEvent {
  type: 'submission:queued' | 'submission:progress' | 'submission:complete';
  jobId: string;
  submissionId: string;
  status: Verdict;
  currentTest?: number;
  totalTests?: number;
  testResult?: TestCaseResult;
  result?: {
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
}

export const VERDICT_META: Record<
  Verdict,
  { label: string; fullName: string; color: string; bgClass: string; textClass: string }
> = {
  QUEUED: {
    label: 'QUEUED',
    fullName: 'Đang chờ chấm',
    color: '#0066E6',
    bgClass: 'bg-[#0066E6]/10 dark:bg-[#00BFFF]/15',
    textClass: 'text-[#0066E6] dark:text-[#00BFFF]',
  },
  RUNNING: {
    label: 'RUNNING',
    fullName: 'Đang chấm bài',
    color: '#00BFFF',
    bgClass: 'bg-[#00BFFF]/15',
    textClass: 'text-[#0066E6] dark:text-[#00BFFF]',
  },
  AC: {
    label: 'AC',
    fullName: 'Chính xác (Accepted)',
    color: '#16A34A',
    bgClass: 'bg-[#16A34A]/12',
    textClass: 'text-[#16A34A] dark:text-[#4ADE80]',
  },
  WA: {
    label: 'WA',
    fullName: 'Sai kết quả (Wrong Answer)',
    color: '#DC2626',
    bgClass: 'bg-[#DC2626]/12',
    textClass: 'text-[#DC2626] dark:text-[#F87171]',
  },
  TLE: {
    label: 'TLE',
    fullName: 'Quá thời gian (Time Limit)',
    color: '#F59E0B',
    bgClass: 'bg-[#F59E0B]/14',
    textClass: 'text-[#B45309] dark:text-[#FBBF24]',
  },
  MLE: {
    label: 'MLE',
    fullName: 'Quá bộ nhớ (Memory Limit)',
    color: '#F59E0B',
    bgClass: 'bg-[#F59E0B]/14',
    textClass: 'text-[#B45309] dark:text-[#FBBF24]',
  },
  RE: {
    label: 'RE',
    fullName: 'Lỗi thực thi (Runtime Error)',
    color: '#7C3AED',
    bgClass: 'bg-[#7C3AED]/12',
    textClass: 'text-[#7C3AED] dark:text-[#C084FC]',
  },
  CE: {
    label: 'CE',
    fullName: 'Lỗi cú pháp / Bảo mật',
    color: '#6B7280',
    bgClass: 'bg-[#6B7280]/15',
    textClass: 'text-[#4B5563] dark:text-[#9CA3AF]',
  },
};

export const DIFFICULTY_META: Record<
  Difficulty,
  { label: string; textClass: string }
> = {
  easy: { label: 'Cơ bản', textClass: 'text-[#16A34A] dark:text-[#4ADE80]' },
  medium: { label: 'Trung bình', textClass: 'text-[#D97706] dark:text-[#FBBF24]' },
  hard: { label: 'Nâng cao', textClass: 'text-[#DC2626] dark:text-[#F87171]' },
};
