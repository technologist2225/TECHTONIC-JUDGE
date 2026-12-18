import { useEffect, useState } from 'react';
import { Eye, EyeOff, KeyRound, LogIn, LogOut, UserCheck } from 'lucide-react';
import { useApp } from '../contexts/AppContext.tsx';
import { VerdictBadge } from '../components/TechTonicBrand.tsx';
import { changeMyPasswordApi, fetchServerSubmissions } from '../lib/sessionAuth.ts';
import type { Submission } from '../types/judge.ts';

interface ProfilePageProps {
  onRequireLogin: () => void;
}

export function ProfilePage({ onRequireLogin }: ProfilePageProps) {
  const { authReady, authStatus, currentUser, publicProfile, logout, notify } = useApp();
  const [recentSubs, setRecentSubs] = useState<Submission[]>([]);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [changingPwd, setChangingPwd] = useState(false);
  const [pwdError, setPwdError] = useState<string | null>(null);
  const [pwdSuccess, setPwdSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (!currentUser) {
      setRecentSubs([]);
      return;
    }
    let active = true;
    const loadRecent = async () => {
      const subs = await fetchServerSubmissions({ userId: currentUser.uid, limit: 25 });
      if (active) setRecentSubs(subs);
    };
    void loadRecent();
    return () => {
      active = false;
    };
  }, [currentUser, publicProfile?.totalSubmissions]);

  if (!authReady) {
    return (
      <div className="max-w-[720px] mx-auto px-4 py-16 text-center text-sm text-[#4A608A] dark:text-[#93ACD6]">
        Đang khôi phục phiên đăng nhập...
      </div>
    );
  }

  if (!currentUser || !publicProfile) {
    return (
      <div className="max-w-[720px] mx-auto px-4 py-16 text-center space-y-4">
        <UserCheck className="w-10 h-10 mx-auto text-[#0033DD] dark:text-[#00BFFF]" />
        <h1 className="font-display font-bold text-xl text-[#0A1F44] dark:text-white">
          Chưa đăng nhập tài khoản CLB
        </h1>
        <p className="text-sm text-[#4A608A] dark:text-[#93ACD6]">
          Đăng nhập bằng tài khoản thành viên TechTonic (tt01 – tt20) hoặc ADMIN để xem hồ sơ, đổi mật khẩu và lịch sử nộp bài.
        </p>
        <button
          type="button"
          onClick={onRequireLogin}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0033DD] hover:bg-[#0066E6] text-white text-sm font-bold cursor-pointer"
        >
          <LogIn className="w-4 h-4" />
          <span>Đăng nhập ngay</span>
        </button>
      </div>
    );
  }

  const minPwdLen = currentUser.role === 'admin' ? 6 : 4;

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdError(null);
    setPwdSuccess(null);

    if (!currentPassword.trim()) {
      setPwdError('Vui lòng nhập mật khẩu hiện tại.');
      return;
    }
    if (newPassword.trim().length < minPwdLen) {
      setPwdError(`Mật khẩu mới phải có ít nhất ${minPwdLen} ký tự.`);
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwdError('Mật khẩu xác nhận không khớp.');
      return;
    }
    if (newPassword.trim() === currentPassword.trim()) {
      setPwdError('Mật khẩu mới phải khác mật khẩu hiện tại.');
      return;
    }

    setChangingPwd(true);
    try {
      await changeMyPasswordApi(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      const msg = 'Đổi mật khẩu thành công! Hãy dùng mật khẩu mới cho lần đăng nhập sau.';
      setPwdSuccess(msg);
      notify(msg, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Không thể đổi mật khẩu.';
      setPwdError(msg);
    } finally {
      setChangingPwd(false);
    }
  };

  const acRate =
    publicProfile.totalSubmissions > 0
      ? Math.round((publicProfile.acSubmissions / publicProfile.totalSubmissions) * 1000) / 10
      : 0;

  return (
    <div className="max-w-[1100px] w-full mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display font-bold text-2xl sm:text-3xl text-[#0A1F44] dark:text-white">
            Hồ sơ thành viên TechTonic
          </h1>
          <p className="text-sm text-[#4A608A] dark:text-[#93ACD6] mt-1">
            Tài khoản được cấp sẵn theo danh sách CLB TechTonic — bạn có thể tự đổi mật khẩu bảo mật tài khoản tại đây.
          </p>
        </div>
        <button
          type="button"
          onClick={logout}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white dark:bg-[#0D1B3E] border border-[#D5E2F8] dark:border-[#1F356B] text-xs font-semibold text-[#DC2626] hover:bg-[#DC2626]/10 cursor-pointer w-fit"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Đăng xuất</span>
        </button>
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
        <div className="lg:col-span-5 space-y-6">
          {/* Account Info Card */}
          <div className="bg-white dark:bg-[#0D1B3E] border border-[#D5E2F8] dark:border-[#1F356B] rounded-2xl p-6 space-y-4">
            <h2 className="font-display font-bold text-lg text-[#0A1F44] dark:text-white">
              Thông tin tài khoản
            </h2>
            <dl className="space-y-3 text-sm">
              <div className="flex justify-between gap-4 py-2 border-b border-[#D5E2F8] dark:border-[#1F356B]">
                <dt className="text-[#4A608A] dark:text-[#93ACD6]">Họ và tên</dt>
                <dd className="font-semibold text-[#0A1F44] dark:text-white">{currentUser.displayName}</dd>
              </div>
              <div className="flex justify-between gap-4 py-2 border-b border-[#D5E2F8] dark:border-[#1F356B]">
                <dt className="text-[#4A608A] dark:text-[#93ACD6]">Tên tài khoản</dt>
                <dd className="font-mono font-bold text-[#0033DD] dark:text-[#00BFFF]">{currentUser.username}</dd>
              </div>
              <div className="flex justify-between gap-4 py-2 border-b border-[#D5E2F8] dark:border-[#1F356B]">
                <dt className="text-[#4A608A] dark:text-[#93ACD6]">Lớp</dt>
                <dd className="font-mono font-semibold text-[#0A1F44] dark:text-white">{currentUser.className}</dd>
              </div>
              <div className="flex justify-between gap-4 py-2">
                <dt className="text-[#4A608A] dark:text-[#93ACD6]">Vai trò</dt>
                <dd className="font-semibold text-[#0A1F44] dark:text-white">
                  {currentUser.role === 'admin' ? 'Quản trị viên (ADMIN)' : 'Thành viên CLB'}
                </dd>
              </div>
            </dl>
          </div>

          {/* Self-Service Change Password Card */}
          {currentUser.role === 'admin' && authStatus?.adminPasswordManagedByEnv ? (
            <div className="bg-white dark:bg-[#0D1B3E] border border-[#D5E2F8] dark:border-[#1F356B] rounded-2xl p-6 space-y-3">
              <div className="flex items-center gap-2">
                <KeyRound className="w-5 h-5 text-[#0033DD] dark:text-[#00BFFF]" />
                <h2 className="font-display font-bold text-lg text-[#0A1F44] dark:text-white">
                  Mật khẩu Quản trị viên
                </h2>
              </div>
              <p className="text-sm text-[#4A608A] dark:text-[#93ACD6] leading-relaxed">
                Mật khẩu tài khoản <span className="font-mono font-bold text-[#0A1F44] dark:text-white">admin</span> hiện đang được cấu hình cố định qua biến môi trường{' '}
                <span className="font-mono font-semibold text-[#0033DD] dark:text-[#00BFFF]">ADMIN_PASSWORD</span> trên máy chủ. Để thay đổi, hãy cập nhật trực tiếp trong phần Secrets / Environment Variables của hệ thống.
              </p>
            </div>
          ) : (
            <form
              onSubmit={handleChangePassword}
              className="bg-white dark:bg-[#0D1B3E] border border-[#D5E2F8] dark:border-[#1F356B] rounded-2xl p-6 space-y-4"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <KeyRound className="w-5 h-5 text-[#0033DD] dark:text-[#00BFFF]" />
                  <h2 className="font-display font-bold text-lg text-[#0A1F44] dark:text-white">
                    Đổi mật khẩu
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setShowPasswords((v) => !v)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#4A608A] dark:text-[#93ACD6] hover:text-[#0033DD] dark:hover:text-[#00BFFF] cursor-pointer"
                >
                  {showPasswords ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  <span>{showPasswords ? 'Ẩn' : 'Hiện'}</span>
                </button>
              </div>

            <div>
              <label className="block text-xs font-semibold text-[#4A608A] dark:text-[#93ACD6] mb-1">
                Mật khẩu hiện tại
              </label>
              <input
                type={showPasswords ? 'text' : 'password'}
                required
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => {
                  setCurrentPassword(e.target.value);
                  setPwdError(null);
                }}
                placeholder="Nhập mật khẩu đang dùng (mặc định là mã lớp)"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F4F8FF] dark:bg-[#07122B] border border-[#D5E2F8] dark:border-[#1F356B] text-sm focus:outline-none focus:border-[#0066E6]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#4A608A] dark:text-[#93ACD6] mb-1">
                Mật khẩu mới (tối thiểu {minPwdLen} ký tự)
              </label>
              <input
                type={showPasswords ? 'text' : 'password'}
                required
                minLength={minPwdLen}
                maxLength={128}
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => {
                  setNewPassword(e.target.value);
                  setPwdError(null);
                }}
                placeholder="Nhập mật khẩu mới..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F4F8FF] dark:bg-[#07122B] border border-[#D5E2F8] dark:border-[#1F356B] text-sm focus:outline-none focus:border-[#0066E6]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#4A608A] dark:text-[#93ACD6] mb-1">
                Nhập lại mật khẩu mới
              </label>
              <input
                type={showPasswords ? 'text' : 'password'}
                required
                minLength={minPwdLen}
                maxLength={128}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => {
                  setConfirmPassword(e.target.value);
                  setPwdError(null);
                }}
                placeholder="Xác nhận mật khẩu mới..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F4F8FF] dark:bg-[#07122B] border border-[#D5E2F8] dark:border-[#1F356B] text-sm focus:outline-none focus:border-[#0066E6]"
              />
            </div>

            {pwdError && (
              <div className="p-3 rounded-xl bg-[#DC2626]/10 border border-[#DC2626]/30 text-xs font-semibold text-[#DC2626] dark:text-[#F87171]">
                {pwdError}
              </div>
            )}

            {pwdSuccess && (
              <div className="p-3 rounded-xl bg-[#16A34A]/10 border border-[#16A34A]/30 text-xs font-semibold text-[#16A34A] dark:text-[#4ADE80]">
                {pwdSuccess}
              </div>
            )}

            <button
              type="submit"
              disabled={changingPwd}
              className="w-full py-2.5 px-4 rounded-xl bg-[#0033DD] hover:bg-[#0066E6] text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-60"
            >
              {changingPwd ? 'Đang cập nhật...' : 'Cập nhật mật khẩu mới'}
            </button>
          </form>
          )}
        </div>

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
