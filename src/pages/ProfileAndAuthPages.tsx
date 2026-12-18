import { useEffect, useState } from 'react';
import { Save } from 'lucide-react';
import { useApp } from '../contexts/AppContext.tsx';
import { VerdictBadge } from '../components/TechTonicBrand.tsx';
import { listSubmissions, updateMyProfile } from '../lib/firestoreService.ts';
import { listLocalSubmissions } from '../lib/localJudgeStore.ts';
import type { Submission } from '../types/judge.ts';

export function ProfilePage() {
  const { firebaseUser, publicProfile, updateLocalProfile, refreshProfile, notify } = useApp();
  const [displayName, setDisplayName] = useState(publicProfile.displayName);
  const [handle, setHandle] = useState(publicProfile.handle);
  const [saving, setSaving] = useState(false);
  const [recentSubs, setRecentSubs] = useState<Submission[]>([]);

  useEffect(() => {
    setDisplayName(publicProfile.displayName);
    setHandle(publicProfile.handle);
  }, [publicProfile.displayName, publicProfile.handle]);

  useEffect(() => {
    let active = true;
    const loadRecent = async () => {
      const localSubs = listLocalSubmissions({ limitCount: 20 });
      const remoteSubs = firebaseUser
        ? await listSubmissions({ userId: firebaseUser.uid, limitCount: 20 })
        : [];
      if (!active) return;
      const map = new Map<string, Submission>();
      for (const s of [...localSubs, ...remoteSubs]) {
        if (!map.has(s.id)) map.set(s.id, s);
      }
      setRecentSubs(
        Array.from(map.values())
          .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0))
          .slice(0, 20),
      );
    };
    void loadRecent();
    return () => {
      active = false;
    };
  }, [firebaseUser, publicProfile.totalSubmissions]);

  const acRate =
    publicProfile.totalSubmissions > 0
      ? Math.round((publicProfile.acSubmissions / publicProfile.totalSubmissions) * 1000) / 10
      : 0;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      updateLocalProfile(displayName, handle);
      if (firebaseUser) {
        try {
          await updateMyProfile(firebaseUser.uid, displayName, handle);
          await refreshProfile();
        } catch {
          // Local profile already updated
        }
      }
      notify('Đã lưu tên hiển thị của bạn!', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Không thể cập nhật thông tin.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-[1100px] w-full mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div>
        <h1 className="font-display font-bold text-2xl sm:text-3xl text-[#0A1F44] dark:text-white">
          Hồ sơ thí sinh
        </h1>
        <p className="text-sm text-[#4A608A] dark:text-[#93ACD6] mt-1">
          Không cần đăng nhập — bạn có thể đổi tên hiển thị bất kỳ lúc nào và nộp bài chấm điểm ngay lập tức.
        </p>
      </div>

      {/* Stats Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Bài đã giải (AC)', value: publicProfile.solvedCount, color: 'text-[#16A34A] dark:text-[#4ADE80]' },
          { label: 'Tổng điểm tích lũy', value: publicProfile.totalScore, color: 'text-[#0033DD] dark:text-[#00BFFF]' },
          { label: 'Tổng số lần nộp', value: publicProfile.totalSubmissions, color: 'text-[#0A1F44] dark:text-white' },
          { label: 'Tỷ lệ AC', value: `${acRate}%`, color: 'text-[#0066E6] dark:text-[#00BFFF]' },
        ].map((stat) => (
          <div
            key={stat.label}
            className="bg-white dark:bg-[#0D1B3E] border border-[#D5E2F8] dark:border-[#1F356B] rounded-2xl p-5"
          >
            <div className="text-xs text-[#4A608A] dark:text-[#93ACD6]">{stat.label}</div>
            <div className={`font-display font-extrabold text-2xl mt-1 font-mono tabular-nums ${stat.color}`}>
              {stat.value}
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleSave}
          className="lg:col-span-5 bg-white dark:bg-[#0D1B3E] border border-[#D5E2F8] dark:border-[#1F356B] rounded-2xl p-6 space-y-4"
        >
          <h2 className="font-display font-bold text-lg text-[#0A1F44] dark:text-white">
            Thông tin hiển thị
          </h2>
          <div>
            <label className="block text-xs font-semibold text-[#4A608A] dark:text-[#93ACD6] mb-1">
              Họ tên hiển thị
            </label>
            <input
              type="text"
              required
              maxLength={80}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="VD: Nguyễn Văn Minh"
              className="w-full px-3.5 py-2 rounded-xl bg-[#F4F8FF] dark:bg-[#07122B] border border-[#D5E2F8] dark:border-[#1F356B] text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#4A608A] dark:text-[#93ACD6] mb-1">
              Handle (chữ, số, gạch dưới)
            </label>
            <input
              type="text"
              required
              maxLength={32}
              value={handle}
              onChange={(e) => setHandle(e.target.value)}
              placeholder="VD: minh_techtonic"
              className="w-full px-3.5 py-2 rounded-xl font-mono bg-[#F4F8FF] dark:bg-[#07122B] border border-[#D5E2F8] dark:border-[#1F356B] text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#0033DD] hover:bg-[#0066E6] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? 'Đang lưu...' : 'Lưu tên hiển thị'}</span>
          </button>
        </form>

        <div className="lg:col-span-7 bg-white dark:bg-[#0D1B3E] border border-[#D5E2F8] dark:border-[#1F356B] rounded-2xl overflow-hidden">
          <div className="px-6 py-4 border-b border-[#D5E2F8] dark:border-[#1F356B]">
            <h2 className="font-display font-bold text-lg text-[#0A1F44] dark:text-white">
              Hoạt động nộp bài gần đây
            </h2>
          </div>
          {recentSubs.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#4A608A] dark:text-[#93ACD6]">
              Bạn chưa có bài nộp nào.
            </div>
          ) : (
            <div className="divide-y divide-[#D5E2F8] dark:divide-[#1F356B]">
              {recentSubs.map((s) => (
                <div key={s.id} className="px-6 py-3 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <div className="font-medium text-sm text-[#0A1F44] dark:text-white truncate">
                      {s.problemTitle}
                    </div>
                    <div className="text-xs font-mono text-[#4A608A] dark:text-[#93ACD6] tabular-nums">
                      {new Date(s.createdAtMs || Date.now()).toLocaleString('vi-VN')}
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className="font-mono text-xs tabular-nums">
                      {s.score}/{s.maxScore}đ
                    </span>
                    <VerdictBadge status={s.status} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
