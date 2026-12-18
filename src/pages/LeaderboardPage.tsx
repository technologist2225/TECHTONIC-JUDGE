import { useEffect, useState } from 'react';
import { Award, RefreshCw } from 'lucide-react';
import { useApp } from '../contexts/AppContext.tsx';
import { fetchServerLeaderboard, type LeaderboardEntry } from '../lib/sessionAuth.ts';

export function LeaderboardPage() {
  const { currentUser } = useApp();
  const [rows, setRows] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const data = await fetchServerLeaderboard();
      setRows(data);
    } catch (err) {
      console.error('Failed to load leaderboard:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  return (
    <div className="max-w-[1360px] w-full mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display font-bold text-2xl sm:text-3xl text-[#0A1F44] dark:text-white">
            Bảng xếp hạng CLB TechTonic
          </h1>
          <p className="text-sm text-[#4A608A] dark:text-[#93ACD6] mt-1">
            Xếp hạng toàn bộ 20 thành viên theo tổng điểm cao nhất, số bài đạt AC và tỷ lệ chính xác.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void load()}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white dark:bg-[#0D1B3E] border border-[#D5E2F8] dark:border-[#1F356B] text-xs font-semibold text-[#0A1F44] dark:text-white hover:border-[#0066E6] cursor-pointer w-fit"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Cập nhật</span>
        </button>
      </div>

      <div className="bg-white dark:bg-[#0D1B3E] border border-[#D5E2F8] dark:border-[#1F356B] rounded-2xl overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm text-[#4A608A]">Đang tải bảng xếp hạng...</div>
        ) : rows.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <Award className="w-8 h-8 mx-auto text-[#4A608A]/50" />
            <p className="text-sm text-[#4A608A] dark:text-[#93ACD6]">
              Chưa có dữ liệu bảng xếp hạng.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#D5E2F8] dark:border-[#1F356B] bg-[#F4F8FF] dark:bg-[#132550]/60 text-xs font-semibold text-[#4A608A] dark:text-[#93ACD6]">
                  <th className="py-3 px-4 text-left w-16">Hạng</th>
                  <th className="py-3 px-4 text-left">Thành viên</th>
                  <th className="py-3 px-4 text-left hidden sm:table-cell">Lớp</th>
                  <th className="py-3 px-4 text-right">Đã giải</th>
                  <th className="py-3 px-4 text-right">Tổng điểm</th>
                  <th className="py-3 px-4 text-right hidden md:table-cell">Lần nộp</th>
                  <th className="py-3 px-4 text-right">Tỷ lệ AC</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D5E2F8] dark:divide-[#1F356B] tabular-nums">
                {rows.map((u, idx) => {
                  const acRate =
                    u.totalSubmissions > 0
                      ? Math.round((u.acSubmissions / u.totalSubmissions) * 1000) / 10
                      : 0;
                  const isMe = currentUser?.uid === u.uid;

                  return (
                    <tr
                      key={u.uid}
                      className={`transition-colors ${
                        isMe
                          ? 'bg-[#0033DD]/6 dark:bg-[#00BFFF]/10'
                          : 'hover:bg-[#F4F8FF] dark:hover:bg-[#132550]'
                      }`}
                    >
                      <td className="py-3.5 px-4 font-mono font-bold">
                        <span
                          className={
                            idx === 0
                              ? 'text-[#D97706]'
                              : idx === 1
                                ? 'text-[#0066E6] dark:text-[#00BFFF]'
                                : idx === 2
                                  ? 'text-[#7C3AED] dark:text-[#C084FC]'
                                  : 'text-[#4A608A] dark:text-[#93ACD6]'
                          }
                        >
                          #{idx + 1}
                        </span>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="font-semibold text-[#0A1F44] dark:text-white">
                          {u.displayName} {isMe ? '(Bạn)' : ''}
                        </div>
                        <div className="font-mono text-xs text-[#4A608A] dark:text-[#93ACD6]">
                          @{u.handle}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 hidden sm:table-cell font-mono text-xs text-[#4A608A] dark:text-[#93ACD6]">
                        {u.className}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono font-bold text-[#16A34A] dark:text-[#4ADE80]">
                        {u.solvedCount}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono font-bold text-[#0033DD] dark:text-[#00BFFF]">
                        {u.totalScore}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono text-xs text-[#4A608A] dark:text-[#93ACD6] hidden md:table-cell">
                        {u.totalSubmissions}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono text-xs font-semibold">
                        {acRate}%
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
