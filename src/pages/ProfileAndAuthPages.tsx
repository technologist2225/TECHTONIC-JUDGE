import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Eye,
  EyeOff,
  LogIn,
  LogOut,
  MailCheck,
  RefreshCw,
  Save,
  UserPlus,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext.tsx';
import { TechTonicLogo, TechTonicWaves, VerdictBadge } from '../components/TechTonicBrand.tsx';
import { requestEmailVerification } from '../lib/firebase.ts';
import { listSubmissions, updateMyProfile } from '../lib/firestoreService.ts';
import type { Submission } from '../types/judge.ts';

export function AuthPage({ onDone }: { onDone: () => void }) {
  const {
    firebaseUser,
    userPrivate,
    profileSyncing,
    authError,
    clearAuthError,
    signIn,
    signInWithPassword,
    registerWithPassword,
    signOutUser,
    refreshProfile,
  } = useApp();

  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [displayName, setDisplayName] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (firebaseUser && userPrivate) {
      onDone();
    }
  }, [firebaseUser, userPrivate, onDone]);

  const switchMode = (next: 'login' | 'register') => {
    setMode(next);
    setLocalError(null);
    clearAuthError();
  };

  const handleAccountSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    clearAuthError();

    if (mode === 'register') {
      if (displayName.trim().length < 2) {
        setLocalError('Vui lòng nhập họ tên hiển thị (tối thiểu 2 ký tự).');
        return;
      }
      if (password.length < 6) {
        setLocalError('Mật khẩu phải có ít nhất 6 ký tự.');
        return;
      }
      if (password !== confirmPassword) {
        setLocalError('Mật khẩu nhập lại không khớp.');
        return;
      }
    }

    setBusy(true);
    try {
      if (mode === 'login') {
        await signInWithPassword(identifier, password);
      } else {
        await registerWithPassword(displayName, identifier, password);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleLogin = async () => {
    setBusy(true);
    setLocalError(null);
    clearAuthError();
    try {
      await signIn();
    } finally {
      setBusy(false);
    }
  };

  const handleRetrySync = async () => {
    setBusy(true);
    setLocalError(null);
    clearAuthError();
    try {
      await refreshProfile();
    } finally {
      setBusy(false);
    }
  };

  const displayedError = localError || authError;

  return (
    <div className="relative flex-1 flex items-center justify-center tt-hero-gradient text-white px-4 py-12 overflow-hidden">
      <TechTonicWaves className="absolute inset-0 w-full h-full object-cover opacity-85" />
      <div className="relative z-10 max-w-md w-full bg-white dark:bg-[#0D1B3E] text-[#0A1F44] dark:text-white rounded-2xl p-7 sm:p-8 shadow-2xl border border-white/20 space-y-5">
        <div className="flex justify-center">
          <TechTonicLogo variant="blue" />
        </div>

        <div className="text-center space-y-1.5">
          <h1 className="font-display font-bold text-2xl">
            {mode === 'login' ? 'Đăng nhập TechTonic Judge' : 'Tạo tài khoản TechTonic'}
          </h1>
          <p className="text-xs sm:text-sm text-[#4A608A] dark:text-[#93ACD6]">
            {mode === 'login'
              ? 'Dùng tên đăng nhập hoặc email để nộp bài Python và tham gia contest.'
              : 'Đăng ký nhanh tài khoản thành viên CLB trong vài giây.'}
          </p>
        </div>

        {/* Mode Tabs */}
        {!(firebaseUser && !userPrivate) && (
          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#EAF2FF] dark:bg-[#07122B] border border-[#D5E2F8] dark:border-[#1F356B]">
            <button
              type="button"
              onClick={() => switchMode('login')}
              className={`py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                mode === 'login'
                  ? 'bg-[#0033DD] text-white shadow-sm'
                  : 'text-[#4A608A] dark:text-[#93ACD6] hover:text-[#0A1F44] dark:hover:text-white'
              }`}
            >
              Đăng nhập
            </button>
            <button
              type="button"
              onClick={() => switchMode('register')}
              className={`py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                mode === 'register'
                  ? 'bg-[#0033DD] text-white shadow-sm'
                  : 'text-[#4A608A] dark:text-[#93ACD6] hover:text-[#0A1F44] dark:hover:text-white'
              }`}
            >
              Đăng ký mới
            </button>
          </div>
        )}

        {displayedError && (
          <div
            role="alert"
            className="rounded-xl bg-[#FEE2E2] dark:bg-[#7F1D1D]/40 border border-[#FCA5A5] dark:border-[#DC2626]/50 p-3.5 text-xs text-[#991B1B] dark:text-[#FCA5A5] flex items-start gap-2.5 leading-relaxed"
          >
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{displayedError}</span>
          </div>
        )}

        {firebaseUser && !userPrivate ? (
          <div className="space-y-3">
            <div className="text-xs text-center text-[#4A608A] dark:text-[#93ACD6]">
              Đã xác thực ({firebaseUser.email || 'tài khoản của bạn'}).{' '}
              {profileSyncing ? 'Đang đồng bộ hồ sơ...' : 'Chưa đồng bộ được hồ sơ CLB.'}
            </div>
            <button
              type="button"
              disabled={busy || profileSyncing}
              onClick={() => void handleRetrySync()}
              className="w-full py-3 px-5 rounded-xl bg-[#0033DD] hover:bg-[#0066E6] text-white font-display font-bold text-sm inline-flex items-center justify-center gap-2.5 transition-colors cursor-pointer shadow-md disabled:opacity-60"
            >
              <RefreshCw className={`w-4 h-4 ${busy || profileSyncing ? 'animate-spin' : ''}`} />
              <span>{busy || profileSyncing ? 'Đang đồng bộ hồ sơ...' : 'Thử đồng bộ lại hồ sơ'}</span>
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void signOutUser()}
              className="w-full py-2.5 px-4 rounded-xl bg-[#EAF2FF] dark:bg-[#132550] text-[#0A1F44] dark:text-white text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Đăng xuất để chọn tài khoản khác</span>
            </button>
          </div>
        ) : (
          <>
            <form onSubmit={(e) => void handleAccountSubmit(e)} className="space-y-3.5">
              {mode === 'register' && (
                <div>
                  <label className="block text-xs font-semibold text-[#4A608A] dark:text-[#93ACD6] mb-1">
                    Họ và tên hiển thị
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={80}
                    autoComplete="name"
                    placeholder="VD: Nguyễn Văn Minh"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#F4F8FF] dark:bg-[#07122B] border border-[#D5E2F8] dark:border-[#1F356B] text-sm focus:outline-none focus:border-[#0066E6]"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-[#4A608A] dark:text-[#93ACD6] mb-1">
                  Tên đăng nhập hoặc Email
                </label>
                <input
                  type="text"
                  required
                  autoComplete="username"
                  placeholder="VD: minh_2025 hoặc minh@gmail.com"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#F4F8FF] dark:bg-[#07122B] border border-[#D5E2F8] dark:border-[#1F356B] text-sm focus:outline-none focus:border-[#0066E6]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#4A608A] dark:text-[#93ACD6] mb-1">
                  Mật khẩu
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    placeholder="Tối thiểu 6 ký tự"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full pl-3.5 pr-10 py-2.5 rounded-xl bg-[#F4F8FF] dark:bg-[#07122B] border border-[#D5E2F8] dark:border-[#1F356B] text-sm focus:outline-none focus:border-[#0066E6]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#4A608A] hover:text-[#0033DD] dark:hover:text-[#00BFFF] p-1 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {mode === 'register' && (
                <div>
                  <label className="block text-xs font-semibold text-[#4A608A] dark:text-[#93ACD6] mb-1">
                    Nhập lại mật khẩu
                  </label>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    autoComplete="new-password"
                    placeholder="Nhập lại mật khẩu"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#F4F8FF] dark:bg-[#07122B] border border-[#D5E2F8] dark:border-[#1F356B] text-sm focus:outline-none focus:border-[#0066E6]"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={busy || profileSyncing}
                className="w-full py-3 px-5 rounded-xl bg-[#0033DD] hover:bg-[#0066E6] text-white font-display font-bold text-sm inline-flex items-center justify-center gap-2 transition-colors cursor-pointer shadow-md disabled:opacity-60"
              >
                {mode === 'login' ? <LogIn className="w-4 h-4" /> : <UserPlus className="w-4 h-4" />}
                <span>
                  {busy || profileSyncing
                    ? 'Đang xử lý...'
                    : mode === 'login'
                      ? 'Đăng nhập'
                      : 'Tạo tài khoản CLB'}
                </span>
              </button>
            </form>

            <div className="relative flex items-center justify-center">
              <div className="w-full border-t border-[#D5E2F8] dark:border-[#1F356B]" />
              <span className="px-3 text-[11px] font-semibold uppercase tracking-wider text-[#4A608A] dark:text-[#93ACD6] bg-white dark:bg-[#0D1B3E] whitespace-nowrap">
                hoặc
              </span>
              <div className="w-full border-t border-[#D5E2F8] dark:border-[#1F356B]" />
            </div>

            <button
              type="button"
              disabled={busy || profileSyncing}
              onClick={() => void handleGoogleLogin()}
              className="w-full py-2.5 px-4 rounded-xl bg-[#F4F8FF] dark:bg-[#132550] hover:bg-[#EAF2FF] dark:hover:bg-[#1B3166] border border-[#D5E2F8] dark:border-[#1F356B] text-[#0A1F44] dark:text-white font-semibold text-xs inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
            >
              <LogIn className="w-3.5 h-3.5 text-[#0066E6] dark:text-[#00BFFF]" />
              <span>Tiếp tục với tài khoản Google</span>
            </button>
          </>
        )}

        <p className="text-[11px] text-center text-[#4A608A] dark:text-[#93ACD6]">
          Thành viên mới tự động đăng ký với vai trò Thành viên CLB. Ban quản trị có thể nâng cấp
          quyền Giáo viên trong trang Quản trị.
        </p>
      </div>
    </div>
  );
}

export function ProfilePage() {
  const { firebaseUser, userPrivate, publicProfile, refreshProfile, notify } = useApp();
  const [displayName, setDisplayName] = useState(userPrivate?.displayName || '');
  const [handle, setHandle] = useState(userPrivate?.handle || '');
  const [saving, setSaving] = useState(false);
  const [sendingVerify, setSendingVerify] = useState(false);
  const [recentSubs, setRecentSubs] = useState<Submission[]>([]);

  useEffect(() => {
    if (userPrivate) {
      setDisplayName(userPrivate.displayName);
      setHandle(userPrivate.handle);
    }
  }, [userPrivate]);

  useEffect(() => {
    if (!firebaseUser) return;
    listSubmissions({ userId: firebaseUser.uid, limitCount: 15 })
      .then(setRecentSubs)
      .catch(() => {});
  }, [firebaseUser]);

  if (!firebaseUser || !userPrivate || !publicProfile) {
    return (
      <div className="max-w-[960px] mx-auto px-4 py-16 text-center text-sm text-[#4A608A]">
        Vui lòng đăng nhập để xem hồ sơ cá nhân.
      </div>
    );
  }

  const acRate =
    publicProfile.totalSubmissions > 0
      ? Math.round((publicProfile.acSubmissions / publicProfile.totalSubmissions) * 1000) / 10
      : 0;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await updateMyProfile(firebaseUser.uid, displayName, handle);
      await refreshProfile();
      notify('Đã cập nhật hồ sơ thành viên CLB!', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Không thể cập nhật hồ sơ.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const isUsernameAccount = userPrivate.email.endsWith('@member.techtonic.club');
  const displayedAccountLabel = isUsernameAccount
    ? `@${userPrivate.email.split('@')[0]}`
    : userPrivate.email;

  const handleSendVerification = async () => {
    setSendingVerify(true);
    try {
      await requestEmailVerification();
      notify('Đã gửi email xác minh. Hãy kiểm tra hộp thư rồi đăng nhập lại để cập nhật.', 'success');
    } catch {
      notify('Không thể gửi email xác minh lúc này. Vui lòng thử lại sau.', 'error');
    } finally {
      setSendingVerify(false);
    }
  };

  return (
    <div className="max-w-[1100px] w-full mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="font-display font-bold text-2xl sm:text-3xl text-[#0A1F44] dark:text-white">
            Hồ sơ cá nhân
          </h1>
          <p className="text-sm text-[#4A608A] dark:text-[#93ACD6] mt-1">
            {displayedAccountLabel} · Vai trò:{' '}
            <strong>
              {userPrivate.role === 'admin'
                ? 'Quản trị viên'
                : userPrivate.role === 'teacher'
                  ? 'Giáo viên'
                  : 'Thành viên CLB'}
            </strong>
          </p>
        </div>

        {!isUsernameAccount && !firebaseUser.emailVerified && (
          <button
            type="button"
            disabled={sendingVerify}
            onClick={() => void handleSendVerification()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#EAF2FF] dark:bg-[#132550] text-[#0033DD] dark:text-[#00BFFF] text-xs font-bold cursor-pointer disabled:opacity-60 w-fit"
          >
            <MailCheck className="w-3.5 h-3.5" />
            <span>{sendingVerify ? 'Đang gửi...' : 'Gửi email xác minh tài khoản'}</span>
          </button>
        )}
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
              className="w-full px-3.5 py-2 rounded-xl bg-[#F4F8FF] dark:bg-[#07122B] border border-[#D5E2F8] dark:border-[#1F356B] text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#4A608A] dark:text-[#93ACD6] mb-1">
              Handle CLB (chữ, số, gạch dưới)
            </label>
            <input
              type="text"
              required
              maxLength={32}
              value={handle}
              onChange={(e) => setHandle(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl font-mono bg-[#F4F8FF] dark:bg-[#07122B] border border-[#D5E2F8] dark:border-[#1F356B] text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#0033DD] hover:bg-[#0066E6] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? 'Đang lưu...' : 'Lưu thay đổi'}</span>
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
