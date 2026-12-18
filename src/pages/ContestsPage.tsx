import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Calendar, Clock, Download, Trophy, Users } from 'lucide-react';
import { useApp } from '../contexts/AppContext.tsx';
import { VerdictBadge } from '../components/TechTonicBrand.tsx';
import {
  computeContestStandings,
  downloadCsvFile,
  joinContest,
  listContestParticipants,
  listSubmissions,
} from '../lib/firestoreService.ts';
import {
  joinLocalContest,
  listLocalContestParticipants,
  listLocalSubmissions,
} from '../lib/localJudgeStore.ts';
import type { Contest, ContestParticipant, Problem, Submission } from '../types/judge.ts';

function getContestPhase(contest: Contest, nowMs: number): 'upcoming' | 'running' | 'ended' {
  const start = Date.parse(contest.startTime);
  const end = Date.parse(contest.endTime);
  if (nowMs < start) return 'upcoming';
  if (nowMs <= end) return 'running';
  return 'ended';
}

function formatCountdown(targetMs: number, nowMs: number): string {
  const diff = Math.max(0, Math.floor((targetMs - nowMs) / 1000));
  const days = Math.floor(diff / 86400);
  const hours = Math.floor((diff % 86400) / 3600);
  const mins = Math.floor((diff % 3600) / 60);
  const secs = diff % 60;
  const hh = String(hours).padStart(2, '0');
  const mm = String(mins).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  return days > 0 ? `${days} ngày ${hh}:${mm}:${ss}` : `${hh}:${mm}:${ss}`;
}

interface ContestsPageProps {
  contests: Contest[];
  loading: boolean;
  onSelectContest: (contest: Contest) => void;
}

export function ContestsPage({ contests, loading, onSelectContest }: ContestsPageProps) {
  const [filter, setFilter] = useState<'all' | 'running' | 'upcoming' | 'ended'>('all');
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const filtered = useMemo(() => {
    return contests.filter((c) => {
      if (filter === 'all') return true;
      return getContestPhase(c, nowMs) === filter;
    });
  }, [contests, filter, nowMs]);

  return (
    <div className="max-w-[1360px] w-full mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display font-bold text-2xl sm:text-3xl text-[#0A1F44] dark:text-white">
            Kỳ thi Contest CLB
          </h1>
          <p className="text-sm text-[#4A608A] dark:text-[#93ACD6] mt-1">
            Thi đấu lập trình Python theo chuẩn ICPC (số bài + penalty) hoặc IOI (tổng điểm cao nhất).
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-xl bg-white dark:bg-[#0D1B3E] border border-[#D5E2F8] dark:border-[#1F356B] overflow-x-auto">
          {(
            [
              ['all', 'Tất cả'],
              ['running', 'Đang diễn ra'],
              ['upcoming', 'Sắp tới'],
              ['ended', 'Đã kết thúc'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                filter === key
                  ? 'bg-[#0033DD] text-white'
                  : 'text-[#4A608A] dark:text-[#93ACD6] hover:text-[#0A1F44] dark:hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {[1, 2].map((i) => (
            <div
              key={i}
              className="h-48 rounded-2xl bg-white dark:bg-[#0D1B3E] border border-[#D5E2F8] dark:border-[#1F356B] animate-pulse"
            />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white dark:bg-[#0D1B3E] border border-[#D5E2F8] dark:border-[#1F356B] rounded-2xl p-12 text-center">
          <p className="font-display font-semibold text-[#0A1F44] dark:text-white">
            Không có kỳ thi nào trong mục này
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {filtered.map((contest) => {
            const phase = getContestPhase(contest, nowMs);
            const target =
              phase === 'upcoming' ? Date.parse(contest.startTime) : Date.parse(contest.endTime);

            return (
              <div
                key={contest.id}
                className="bg-white dark:bg-[#0D1B3E] border border-[#D5E2F8] dark:border-[#1F356B] rounded-2xl p-6 flex flex-col justify-between gap-4 hover:border-[#0066E6] transition-colors"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-3 text-xs">
                    <span
                      className={`font-semibold ${
                        phase === 'running'
                          ? 'text-[#16A34A] dark:text-[#4ADE80]'
                          : phase === 'upcoming'
                            ? 'text-[#0066E6] dark:text-[#00BFFF]'
                            : 'text-[#6B7280]'
                      }`}
                    >
                      {phase === 'running'
                        ? 'Đang diễn ra'
                        : phase === 'upcoming'
                          ? 'Sắp diễn ra'
                          : 'Đã kết thúc'}
                    </span>
                    <span className="font-mono font-semibold text-[#4A608A] dark:text-[#93ACD6]">
                      Thể thức {contest.mode.toUpperCase()} · {contest.problemRefs.length} bài
                    </span>
                  </div>

                  <h2 className="font-display font-bold text-lg text-[#0A1F44] dark:text-white">
                    {contest.title}
                  </h2>
                  <p className="text-sm text-[#4A608A] dark:text-[#93ACD6] leading-relaxed">
                    {contest.description}
                  </p>
                </div>

                <div className="pt-4 border-t border-[#D5E2F8] dark:border-[#1F356B] flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-1 text-xs text-[#4A608A] dark:text-[#93ACD6] font-mono tabular-nums">
                    <div className="flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5" />
                      <span>
                        {new Date(contest.startTime).toLocaleString('vi-VN')} →{' '}
                        {new Date(contest.endTime).toLocaleString('vi-VN')}
                      </span>
                    </div>
                    {phase !== 'ended' && (
                      <div className="flex items-center gap-1.5 text-[#0033DD] dark:text-[#00BFFF] font-semibold">
                        <Clock className="w-3.5 h-3.5" />
                        <span>
                          {phase === 'upcoming' ? 'Bắt đầu sau: ' : 'Còn lại: '}
                          {formatCountdown(target, nowMs)}
                        </span>
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => onSelectContest(contest)}
                    className="px-4 py-2 rounded-xl bg-[#0033DD] hover:bg-[#0066E6] text-white text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Vào kỳ thi
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

interface ContestDetailPageProps {
  contest: Contest;
  allProblems: Problem[];
  onBack: () => void;
  onOpenContestProblem: (problem: Problem, contest: Contest) => void;
}

export function ContestDetailPage({
  contest,
  allProblems,
  onBack,
  onOpenContestProblem,
}: ContestDetailPageProps) {
  const { firebaseUser, publicProfile, isStaff, notify } = useApp();
  const [tab, setTab] = useState<'problems' | 'standings' | 'submissions'>('problems');
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [participants, setParticipants] = useState<ContestParticipant[]>([]);
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [loadingData, setLoadingData] = useState(true);
  const [joining, setJoining] = useState(false);

  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const loadContestData = async () => {
    setLoadingData(true);
    try {
      const localParts = listLocalContestParticipants(contest.id);
      const localSubs = listLocalSubmissions({ contestId: contest.id, limitCount: 200 });
      const [remoteParts, remoteSubs] = await Promise.all([
        listContestParticipants(contest.id),
        listSubmissions({ contestId: contest.id, limitCount: 200 }),
      ]);

      const partMap = new Map<string, ContestParticipant>();
      for (const p of [...localParts, ...remoteParts]) {
        if (!partMap.has(p.uid)) partMap.set(p.uid, p);
      }

      const subMap = new Map<string, Submission>();
      for (const s of [...localSubs, ...remoteSubs]) {
        if (!subMap.has(s.id)) subMap.set(s.id, s);
      }

      setParticipants(Array.from(partMap.values()));
      setSubmissions(
        Array.from(subMap.values()).sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0)),
      );
    } catch (err) {
      console.error('Error loading contest data:', err);
    } finally {
      setLoadingData(false);
    }
  };

  useEffect(() => {
    void loadContestData();
  }, [contest.id]);

  const phase = getContestPhase(contest, nowMs);
  const isJoined = participants.some((p) => p.uid === publicProfile.uid);

  const problemMap = useMemo(() => {
    const map = new Map<string, Problem>();
    allProblems.forEach((p) => map.set(p.id, p));
    return map;
  }, [allProblems]);

  const standings = useMemo(
    () => computeContestStandings(contest, submissions, participants),
    [contest, submissions, participants],
  );

  const handleJoin = async () => {
    setJoining(true);
    try {
      joinLocalContest(contest.id, {
        uid: publicProfile.uid,
        handle: publicProfile.handle,
        displayName: publicProfile.displayName,
      });
      if (firebaseUser) {
        try {
          await joinContest(contest.id, {
            uid: firebaseUser.uid,
            handle: publicProfile.handle,
            displayName: publicProfile.displayName,
          });
        } catch {
          // Saved locally even if Firestore is unavailable
        }
      }
      notify(`Bạn đã tham gia "${contest.title}"!`, 'success');
      await loadContestData();
    } catch {
      notify('Không thể đăng ký kỳ thi. Vui lòng thử lại.', 'error');
    } finally {
      setJoining(false);
    }
  };

  const handleExportCsv = () => {
    const headers = [
      'Hạng',
      'Handle',
      'Họ tên',
      contest.mode === 'icpc' ? 'Số bài AC' : 'Tổng điểm',
      contest.mode === 'icpc' ? 'Penalty (phút)' : 'Số bài AC',
      ...contest.problemRefs.map((ref) => `Bài ${ref.label}`),
    ];
    const rows = standings.map((row) => [
      row.rank,
      row.handle,
      row.displayName,
      contest.mode === 'icpc' ? row.solvedCount : row.totalScore,
      contest.mode === 'icpc' ? row.totalPenalty : row.solvedCount,
      ...contest.problemRefs.map((ref) => {
        const c = row.cells[ref.problemId];
        if (!c) return '-';
        if (contest.mode === 'ioi') return c.bestScore;
        return c.solved
          ? `+${c.wrongBeforeAc > 0 ? c.wrongBeforeAc : ''} (${c.penaltyMinutes}m)`
          : c.wrongBeforeAc > 0
            ? `-${c.wrongBeforeAc}`
            : '-';
      }),
    ]);
    downloadCsvFile(`bang-diem-${contest.slug}.csv`, headers, rows);
    notify('Đã xuất bảng điểm CSV thành công!', 'success');
  };

  return (
    <div className="max-w-[1360px] w-full mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-[#0D1B3E] border border-[#D5E2F8] dark:border-[#1F356B] text-xs font-semibold text-[#0A1F44] dark:text-white hover:border-[#0066E6] cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Tất cả kỳ thi</span>
        </button>

        {(isStaff || standings.length > 0) && (
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white dark:bg-[#0D1B3E] border border-[#D5E2F8] dark:border-[#1F356B] hover:border-[#0066E6] text-xs font-bold text-[#0033DD] dark:text-[#00BFFF] cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Xuất điểm CSV</span>
          </button>
        )}
      </div>

      {/* Contest Header Card */}
      <div className="tt-hero-gradient text-white rounded-2xl p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="space-y-2 max-w-2xl">
          <div className="text-xs font-mono font-semibold text-[#00BFFF] uppercase">
            Thể thức {contest.mode.toUpperCase()} ·{' '}
            {phase === 'running'
              ? 'Đang diễn ra'
              : phase === 'upcoming'
                ? 'Sắp diễn ra'
                : 'Đã kết thúc'}
          </div>
          <h1 className="font-display font-extrabold text-2xl sm:text-3xl leading-tight">
            {contest.title}
          </h1>
          <p className="text-sm text-white/85 leading-relaxed">{contest.description}</p>
        </div>

        <div className="flex flex-col sm:flex-row lg:flex-col items-start sm:items-center lg:items-end gap-3 shrink-0">
          <div className="font-mono text-sm sm:text-base font-bold tabular-nums bg-white/12 px-4 py-2 rounded-xl border border-white/15">
            {phase === 'upcoming'
              ? `Bắt đầu sau ${formatCountdown(Date.parse(contest.startTime), nowMs)}`
              : phase === 'running'
                ? `Còn lại ${formatCountdown(Date.parse(contest.endTime), nowMs)}`
                : 'Kỳ thi đã kết thúc'}
          </div>

          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1.5 text-xs text-white/85 font-mono tabular-nums">
              <Users className="w-3.5 h-3.5" />
              {participants.length} thí sinh
            </span>
            {!isJoined && phase !== 'ended' && (
              <button
                type="button"
                disabled={joining}
                onClick={() => void handleJoin()}
                className="px-4 py-2 rounded-xl bg-white text-[#0033DD] hover:bg-[#00BFFF] hover:text-[#0A1F44] text-xs font-bold transition-colors cursor-pointer"
              >
                {joining ? 'Đang đăng ký...' : 'Tham gia contest'}
              </button>
            )}
            {isJoined && (
              <span className="text-xs font-bold text-[#00BFFF]">Đã đăng ký tham gia ✓</span>
            )}
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1 p-1 rounded-xl bg-white dark:bg-[#0D1B3E] border border-[#D5E2F8] dark:border-[#1F356B] w-fit">
        {(
          [
            ['problems', `Danh sách bài (${contest.problemRefs.length})`],
            ['standings', `Bảng xếp hạng (${standings.length})`],
            ['submissions', `Bài nộp (${submissions.length})`],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              tab === id
                ? 'bg-[#0033DD] text-white'
                : 'text-[#4A608A] dark:text-[#93ACD6] hover:text-[#0A1F44] dark:hover:text-white'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      <div className="bg-white dark:bg-[#0D1B3E] border border-[#D5E2F8] dark:border-[#1F356B] rounded-2xl overflow-hidden">
        {tab === 'problems' && (
          <div className="divide-y divide-[#D5E2F8] dark:divide-[#1F356B]">
            {contest.problemRefs.map((ref) => {
              const prob = problemMap.get(ref.problemId);
              return (
                <div
                  key={ref.problemId}
                  onClick={() => prob && onOpenContestProblem(prob, contest)}
                  className="px-6 py-4 flex items-center justify-between gap-4 hover:bg-[#F4F8FF] dark:hover:bg-[#132550] transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-4 min-w-0">
                    <span className="w-9 h-9 rounded-xl bg-[#0033DD]/10 dark:bg-[#00BFFF]/15 text-[#0033DD] dark:text-[#00BFFF] font-display font-extrabold text-sm flex items-center justify-center shrink-0">
                      {ref.label}
                    </span>
                    <div className="min-w-0">
                      <div className="font-semibold text-[#0A1F44] dark:text-white truncate">
                        {prob ? prob.title : ref.problemId}
                      </div>
                      {prob && (
                        <div className="text-xs text-[#4A608A] dark:text-[#93ACD6] font-mono tabular-nums">
                          {prob.timeLimitMs}ms · {prob.memoryLimitMb}MB · {prob.tags.join(' / ')}
                        </div>
                      )}
                    </div>
                  </div>
                  <span className="font-mono text-xs font-semibold text-[#0066E6] dark:text-[#00BFFF] shrink-0 tabular-nums">
                    {ref.maxPoints} điểm
                  </span>
                </div>
              );
            })}
          </div>
        )}

        {tab === 'standings' && (
          <div className="overflow-x-auto">
            {loadingData ? (
              <div className="p-8 text-center text-sm text-[#4A608A]">Đang tính bảng xếp hạng...</div>
            ) : standings.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <Trophy className="w-8 h-8 mx-auto text-[#4A608A]/50" />
                <p className="text-sm text-[#4A608A] dark:text-[#93ACD6]">
                  Chưa có thí sinh nào tham gia hoặc nộp bài trong kỳ thi này.
                </p>
              </div>
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[#D5E2F8] dark:border-[#1F356B] bg-[#F4F8FF] dark:bg-[#132550]/60 text-xs font-semibold text-[#4A608A] dark:text-[#93ACD6]">
                    <th className="py-3 px-4 text-left w-14">Hạng</th>
                    <th className="py-3 px-4 text-left">Thí sinh</th>
                    {contest.mode === 'icpc' ? (
                      <>
                        <th className="py-3 px-4 text-right">AC</th>
                        <th className="py-3 px-4 text-right">Penalty</th>
                      </>
                    ) : (
                      <th className="py-3 px-4 text-right">Tổng điểm</th>
                    )}
                    {contest.problemRefs.map((ref) => (
                      <th key={ref.problemId} className="py-3 px-3 text-center font-mono">
                        {ref.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D5E2F8] dark:divide-[#1F356B] font-mono tabular-nums">
                  {standings.map((row) => (
                    <tr key={row.userId}>
                      <td className="py-3 px-4 font-bold text-[#0033DD] dark:text-[#00BFFF]">
                        #{row.rank}
                      </td>
                      <td className="py-3 px-4 font-sans">
                        <div className="font-semibold text-[#0A1F44] dark:text-white">
                          {row.displayName}
                        </div>
                        <div className="text-xs font-mono text-[#4A608A] dark:text-[#93ACD6]">
                          @{row.handle}
                        </div>
                      </td>
                      {contest.mode === 'icpc' ? (
                        <>
                          <td className="py-3 px-4 text-right font-bold text-[#16A34A] dark:text-[#4ADE80]">
                            {row.solvedCount}
                          </td>
                          <td className="py-3 px-4 text-right text-[#4A608A] dark:text-[#93ACD6]">
                            {row.totalPenalty}
                          </td>
                        </>
                      ) : (
                        <td className="py-3 px-4 text-right font-bold text-[#0033DD] dark:text-[#00BFFF]">
                          {row.totalScore}
                        </td>
                      )}
                      {contest.problemRefs.map((ref) => {
                        const c = row.cells[ref.problemId];
                        if (!c || c.attempts === 0) {
                          return (
                            <td
                              key={ref.problemId}
                              className="py-3 px-3 text-center text-[#4A608A]/50"
                            >
                              —
                            </td>
                          );
                        }
                        if (contest.mode === 'ioi') {
                          return (
                            <td
                              key={ref.problemId}
                              className={`py-3 px-3 text-center font-semibold ${
                                c.bestScore >= c.maxPoints
                                  ? 'text-[#16A34A] dark:text-[#4ADE80]'
                                  : c.bestScore > 0
                                    ? 'text-[#D97706] dark:text-[#FBBF24]'
                                    : 'text-[#DC2626]'
                              }`}
                            >
                              {c.bestScore}
                            </td>
                          );
                        }
                        return (
                          <td key={ref.problemId} className="py-3 px-3 text-center text-xs">
                            {c.solved ? (
                              <div className="text-[#16A34A] dark:text-[#4ADE80] font-bold">
                                +{c.wrongBeforeAc > 0 ? c.wrongBeforeAc : ''}
                                <div className="text-[10px] font-normal text-[#4A608A] dark:text-[#93ACD6]">
                                  {c.penaltyMinutes}m
                                </div>
                              </div>
                            ) : (
                              <span className="text-[#DC2626] font-semibold">
                                -{c.wrongBeforeAc}
                              </span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {tab === 'submissions' && (
          <div className="overflow-x-auto">
            {submissions.length === 0 ? (
              <div className="p-10 text-center text-sm text-[#4A608A] dark:text-[#93ACD6]">
                Chưa có bài nộp nào trong kỳ thi này.
              </div>
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[#D5E2F8] dark:border-[#1F356B] bg-[#F4F8FF] dark:bg-[#132550]/60 text-xs font-semibold text-[#4A608A] dark:text-[#93ACD6]">
                    <th className="py-3 px-4 text-left">Thí sinh</th>
                    <th className="py-3 px-4 text-left">Bài tập</th>
                    <th className="py-3 px-4 text-left">Trạng thái</th>
                    <th className="py-3 px-4 text-right">Điểm</th>
                    <th className="py-3 px-4 text-right">Thời gian</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D5E2F8] dark:divide-[#1F356B]">
                  {submissions.map((sub) => (
                    <tr key={sub.id}>
                      <td className="py-3 px-4 font-mono text-xs">@{sub.userHandle}</td>
                      <td className="py-3 px-4 font-medium text-[#0A1F44] dark:text-white">
                        {sub.problemTitle}
                      </td>
                      <td className="py-3 px-4">
                        <VerdictBadge status={sub.status} />
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">
                        {sub.score}/{sub.maxScore}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs text-[#4A608A] dark:text-[#93ACD6] tabular-nums">
                        {sub.execTimeMs}ms
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
