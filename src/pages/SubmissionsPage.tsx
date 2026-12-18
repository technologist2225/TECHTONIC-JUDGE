import { useEffect, useMemo, useState } from 'react';
import { Code2, RefreshCw, X } from 'lucide-react';
import { useApp } from '../contexts/AppContext.tsx';
import { VerdictBadge } from '../components/TechTonicBrand.tsx';
import { getSubmissionSourceCode, listSubmissions } from '../lib/firestoreService.ts';
import { getLocalSubmissionCode, listLocalSubmissions } from '../lib/localJudgeStore.ts';
import type { Submission, Verdict } from '../types/judge.ts';

export function SubmissionsPage() {
  const { firebaseUser, publicProfile, isStaff } = useApp();
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [loading, setLoading] = useState(true);
  const [onlyMine, setOnlyMine] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'ALL' | Verdict>('ALL');

  const [selected, setSelected] = useState<Submission | null>(null);
  const [sourceCode, setSourceCode] = useState<string | null>(null);
  const [loadingCode, setLoadingCode] = useState(false);

  const loadData = async () => {
    setLoading(true);
    try {
      const localRows = listLocalSubmissions({
        userId: onlyMine ? publicProfile.uid : undefined,
        limitCount: 80,
      });
      const remoteRows = await listSubmissions({
        userId: onlyMine ? publicProfile.uid : undefined,
        limitCount: 80,
      });
      const mergedMap = new Map<string, Submission>();
      for (const row of [...localRows, ...remoteRows]) {
        if (!mergedMap.has(row.id)) mergedMap.set(row.id, row);
      }
      setSubmissions(
        Array.from(mergedMap.values()).sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0)),
      );
    } catch (err) {
      console.error('Failed to load submissions:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, [onlyMine, publicProfile.uid]);

  const filtered = useMemo(() => {
    return submissions.filter((s) => (statusFilter === 'ALL' ? true : s.status === statusFilter));
  }, [submissions, statusFilter]);

  const openDetail = async (sub: Submission) => {
    setSelected(sub);
    setSourceCode(null);

    const localCode = getLocalSubmissionCode(sub.id);
    if (localCode !== null) {
      setSourceCode(localCode);
      return;
    }

    const canViewCode = Boolean(firebaseUser && (firebaseUser.uid === sub.userId || isStaff));
    if (canViewCode) {
      setLoadingCode(true);
      try {
        const code = await getSubmissionSourceCode(sub.id);
        setSourceCode(code);
      } catch {
        setSourceCode(null);
      } finally {
        setLoadingCode(false);
      }
    }
  };

  return (
    <div className="max-w-[1360px] w-full mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display font-bold text-2xl sm:text-3xl text-[#0A1F44] dark:text-white">
            Lịch sử bài nộp
          </h1>
          <p className="text-sm text-[#4A608A] dark:text-[#93ACD6] mt-1">
            Theo dõi trạng thái chấm, thời gian thực thi, bộ nhớ và chi tiết từng test case.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 rounded-xl bg-white dark:bg-[#0D1B3E] border border-[#D5E2F8] dark:border-[#1F356B]">
            <button
              type="button"
              onClick={() => setOnlyMine(false)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                !onlyMine
                  ? 'bg-[#0033DD] text-white'
                  : 'text-[#4A608A] dark:text-[#93ACD6]'
              }`}
            >
              Toàn hệ thống
            </button>
            <button
              type="button"
              onClick={() => setOnlyMine(true)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                onlyMine
                  ? 'bg-[#0033DD] text-white'
                  : 'text-[#4A608A] dark:text-[#93ACD6]'
              }`}
            >
              Bài nộp của tôi
            </button>
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'ALL' | Verdict)}
            aria-label="Lọc theo kết quả chấm"
            className="px-3 py-2 rounded-xl bg-white dark:bg-[#0D1B3E] border border-[#D5E2F8] dark:border-[#1F356B] text-xs font-semibold text-[#0A1F44] dark:text-white"
          >
            <option value="ALL">Mọi trạng thái</option>
            <option value="AC">AC — Chính xác</option>
            <option value="WA">WA — Sai kết quả</option>
            <option value="TLE">TLE — Quá thời gian</option>
            <option value="MLE">MLE — Quá bộ nhớ</option>
            <option value="RE">RE — Lỗi thực thi</option>
            <option value="CE">CE — Lỗi cú pháp</option>
          </select>

          <button
            type="button"
            onClick={() => void loadData()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white dark:bg-[#0D1B3E] border border-[#D5E2F8] dark:border-[#1F356B] text-xs font-semibold text-[#0A1F44] dark:text-white hover:border-[#0066E6] cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Làm mới</span>
          </button>
        </div>
      </div>

      <div className="bg-white dark:bg-[#0D1B3E] border border-[#D5E2F8] dark:border-[#1F356B] rounded-2xl overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm text-[#4A608A]">Đang tải danh sách bài nộp...</div>
        ) : filtered.length === 0 ? (
          <div className="p-12 text-center text-sm text-[#4A608A] dark:text-[#93ACD6]">
            Chưa có bài nộp nào khớp bộ lọc hiện tại.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#D5E2F8] dark:border-[#1F356B] bg-[#F4F8FF] dark:bg-[#132550]/60 text-xs font-semibold text-[#4A608A] dark:text-[#93ACD6]">
                  <th className="py-3 px-4 text-left">Thời gian</th>
                  <th className="py-3 px-4 text-left">Thành viên</th>
                  <th className="py-3 px-4 text-left">Bài tập</th>
                  <th className="py-3 px-4 text-left">Trạng thái</th>
                  <th className="py-3 px-4 text-right">Điểm</th>
                  <th className="py-3 px-4 text-right hidden sm:table-cell">Tài nguyên</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D5E2F8] dark:divide-[#1F356B]">
                {filtered.map((sub) => (
                  <tr
                    key={sub.id}
                    onClick={() => void openDetail(sub)}
                    className="hover:bg-[#F4F8FF] dark:hover:bg-[#132550] transition-colors cursor-pointer"
                  >
                    <td className="py-3 px-4 font-mono text-xs text-[#4A608A] dark:text-[#93ACD6] whitespace-nowrap tabular-nums">
                      {new Date(sub.createdAtMs || Date.now()).toLocaleString('vi-VN')}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs font-semibold text-[#0033DD] dark:text-[#00BFFF]">
                      @{sub.userHandle}
                    </td>
                    <td className="py-3 px-4 font-medium text-[#0A1F44] dark:text-white">
                      {sub.problemTitle}
                    </td>
                    <td className="py-3 px-4">
                      <VerdictBadge status={sub.status} />
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs font-semibold tabular-nums">
                      {sub.score}/{sub.maxScore}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs text-[#4A608A] dark:text-[#93ACD6] hidden sm:table-cell whitespace-nowrap tabular-nums">
                      {sub.execTimeMs}ms · {(sub.memoryKb / 1024).toFixed(1)}MB
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Submission Detail Modal */}
      {selected && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#0D1B3E] border border-[#D5E2F8] dark:border-[#1F356B] rounded-2xl max-w-3xl w-full max-h-[88vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-6 py-4 border-b border-[#D5E2F8] dark:border-[#1F356B] flex items-center justify-between gap-4">
              <div>
                <h2 className="font-display font-bold text-lg text-[#0A1F44] dark:text-white">
                  {selected.problemTitle}
                </h2>
                <div className="text-xs text-[#4A608A] dark:text-[#93ACD6] font-mono">
                  @{selected.userHandle} · {new Date(selected.createdAtMs || Date.now()).toLocaleString('vi-VN')}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                aria-label="Đóng"
                className="w-8 h-8 rounded-lg inline-flex items-center justify-center hover:bg-[#F4F8FF] dark:hover:bg-[#132550] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <VerdictBadge status={selected.status} showFullName />
                <div className="font-mono text-xs tabular-nums flex items-center gap-4">
                  <span>
                    Điểm: <strong>{selected.score}/{selected.maxScore}</strong>
                  </span>
                  <span>
                    Test: <strong>{selected.passedTests}/{selected.totalTests}</strong>
                  </span>
                  <span>{selected.execTimeMs}ms</span>
                  <span>{(selected.memoryKb / 1024).toFixed(1)}MB</span>
                </div>
              </div>

              {selected.errorMessage && (
                <pre className="p-3 rounded-xl font-mono text-xs bg-[#DC2626]/10 text-[#DC2626] dark:text-[#F87171] overflow-x-auto whitespace-pre-wrap">
                  {selected.errorMessage}
                </pre>
              )}

              {selected.testResults.length > 0 && (
                <div className="overflow-x-auto border border-[#D5E2F8] dark:border-[#1F356B] rounded-xl">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-[#D5E2F8] dark:border-[#1F356B] bg-[#F4F8FF] dark:bg-[#132550]/60 text-[#4A608A] dark:text-[#93ACD6]">
                        <th className="py-2 px-3 text-left">Test</th>
                        <th className="py-2 px-3 text-left">Kết quả</th>
                        <th className="py-2 px-3 text-right">Thời gian</th>
                        <th className="py-2 px-3 text-right">Bộ nhớ</th>
                        <th className="py-2 px-3 text-right">Điểm</th>
                        <th className="py-2 px-3 text-left">Ghi chú</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#D5E2F8] dark:divide-[#1F356B] font-mono tabular-nums">
                      {selected.testResults.map((tr) => (
                        <tr key={tr.ordinal}>
                          <td className="py-2 px-3 font-semibold">#{tr.ordinal}</td>
                          <td className="py-2 px-3">
                            <VerdictBadge status={tr.status} />
                          </td>
                          <td className="py-2 px-3 text-right">{tr.execTimeMs}ms</td>
                          <td className="py-2 px-3 text-right">
                            {(tr.memoryKb / 1024).toFixed(1)}MB
                          </td>
                          <td className="py-2 px-3 text-right">
                            {tr.pointsEarned}/{tr.maxPoints}
                          </td>
                          <td className="py-2 px-3 font-sans text-[#4A608A] dark:text-[#93ACD6]">
                            {tr.message || '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Source Code (Owner or Staff only) */}
              <div className="space-y-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#0A1F44] dark:text-white">
                  <Code2 className="w-4 h-4 text-[#0066E6] dark:text-[#00BFFF]" />
                  <span>Mã nguồn Python</span>
                </div>
                {loadingCode ? (
                  <div className="p-4 rounded-xl bg-[#081533] text-xs text-white/70 font-mono">
                    Đang tải mã nguồn...
                  </div>
                ) : sourceCode !== null ? (
                  <pre className="p-4 rounded-xl bg-[#081533] text-[#E8F0FF] font-mono text-xs overflow-x-auto max-h-80 whitespace-pre">
                    {sourceCode}
                  </pre>
                ) : (
                  <div className="p-4 rounded-xl bg-[#F4F8FF] dark:bg-[#07122B] text-xs text-[#4A608A] dark:text-[#93ACD6]">
                    Mã nguồn được bảo mật — chỉ chủ bài nộp hoặc Giáo viên/Admin mới có quyền xem.
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
