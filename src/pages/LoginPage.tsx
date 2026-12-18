import { useEffect, useMemo, useState } from 'react';
import { Eye, EyeOff, KeyRound, Lock, Search, ShieldCheck, UserCheck, Users } from 'lucide-react';
import { useApp } from '../contexts/AppContext.tsx';
import { TechTonicLogo } from '../components/TechTonicBrand.tsx';

interface LoginPageProps {
  onSuccess: (isAdmin: boolean) => void;
}

export function LoginPage({ onSuccess }: LoginPageProps) {
  const { authStatus, refreshAuthStatus, login, setupAdmin, notify } = useApp();

  const [mode, setMode] = useState<'member' | 'admin'>('member');
  const [search, setSearch] = useState('');
  const [username, setUsername] = useState('tt01');
  const [password, setPassword] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [confirmAdminPassword, setConfirmAdminPassword] = useState('');
  const [showMemberPassword, setShowMemberPassword] = useState(false);
  const [showAdminPassword, setShowAdminPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!authStatus) {
      void refreshAuthStatus();
    }
  }, [authStatus, refreshAuthStatus]);

  const members = authStatus?.members || [];
  const filteredMembers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return members;
    return members.filter(
      (m) =>
        m.displayName.toLowerCase().includes(q) ||
        m.username.toLowerCase().includes(q) ||
        m.className.toLowerCase().includes(q) ||
        String(m.stt) === q,
    );
  }, [members, search]);

  const selectedMember = useMemo(
    () => members.find((m) => m.username.toLowerCase() === username.trim().toLowerCase()) || null,
    [members, username],
  );

  const handleMemberLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!username.trim() || !password.trim()) {
      setErrorMsg('Vui lòng chọn thành viên hoặc nhập tên tài khoản và mật khẩu.');
      return;
    }
    setSubmitting(true);
    try {
      const acc = await login(username.trim(), password);
      notify(`Xin chào ${acc.displayName} (${acc.className})!`, 'success');
      onSuccess(acc.role === 'admin');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Đăng nhập thất bại.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAdminSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const needsSetup = Boolean(authStatus?.needsAdminSetup);

    if (needsSetup) {
      if (adminPassword.trim().length < 6) {
        setErrorMsg('Mật khẩu Admin phải dài ít nhất 6 ký tự.');
        return;
      }
      if (adminPassword !== confirmAdminPassword) {
        setErrorMsg('Mật khẩu xác nhận không khớp.');
        return;
      }
      setSubmitting(true);
      try {
        await setupAdmin(adminPassword);
        notify('Đã thiết lập mật khẩu Admin và đăng nhập thành công!', 'success');
        onSuccess(true);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Không thể thiết lập Admin.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (!adminPassword.trim()) {
      setErrorMsg('Vui lòng nhập mật khẩu Admin.');
      return;
    }
    setSubmitting(true);
    try {
      await login('admin', adminPassword);
      notify('Đăng nhập tài khoản Quản trị viên (ADMIN) thành công!', 'success');
      onSuccess(true);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Mật khẩu Admin không đúng.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-[1040px] w-full mx-auto px-4 sm:px-6 py-10">
      <div className="bg-white dark:bg-[#0D1B3E] border border-[#D5E2F8] dark:border-[#1F356B] rounded-2xl overflow-hidden shadow-sm">
        {/* Header Strip */}
        <div className="tt-hero-gradient text-white px-6 sm:px-8 py-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <TechTonicLogo variant="white" compact />
            <h1 className="font-display font-extrabold text-xl sm:text-2xl pt-1">
              Đăng nhập tài khoản CLB TechTonic
            </h1>
            <p className="text-xs sm:text-sm text-white/85">
              Sử dụng tài khoản thành viên đã được cấp sẵn (tt01 – tt20) hoặc tài khoản Quản trị viên (ADMIN).
            </p>
          </div>

          <div className="flex items-center gap-1.5 p-1 rounded-xl bg-white/15 border border-white/20 shrink-0 self-start sm:self-center">
            <button
              type="button"
              onClick={() => {
                setMode('member');
                setErrorMsg(null);
              }}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                mode === 'member'
                  ? 'bg-white text-[#0033DD]'
                  : 'text-white/90 hover:bg-white/10'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>Thành viên ({members.length || 20})</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('admin');
                setErrorMsg(null);
              }}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                mode === 'admin'
                  ? 'bg-white text-[#0033DD]'
                  : 'text-white/90 hover:bg-white/10'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>ADMIN</span>
            </button>
          </div>
        </div>

        <div className="p-6 sm:p-8">
          {mode === 'member' ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Left: Searchable 20-member directory */}
              <div className="lg:col-span-7 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display font-bold text-sm text-[#0A1F44] dark:text-white">
                    Chọn tên của bạn trong danh sách CLB
                  </h2>
                  <span className="text-xs font-mono text-[#4A608A] dark:text-[#93ACD6]">
                    {filteredMembers.length}/{members.length} thành viên
                  </span>
                </div>

                <div className="relative">
                  <Search className="w-4 h-4 text-[#4A608A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Tìm theo tên, lớp (VD: 52K36) hoặc mã tt01..."
                    className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#F4F8FF] dark:bg-[#07122B] border border-[#D5E2F8] dark:border-[#1F356B] text-xs focus:outline-none focus:border-[#0066E6]"
                  />
                </div>

                <div className="border border-[#D5E2F8] dark:border-[#1F356B] rounded-xl max-h-[340px] overflow-y-auto divide-y divide-[#D5E2F8] dark:divide-[#1F356B]">
                  {filteredMembers.map((m) => {
                    const selected = m.username === username.trim().toLowerCase();
                    return (
                      <button
                        key={m.uid}
                        type="button"
                        onClick={() => {
                          setUsername(m.username);
                          setErrorMsg(null);
                        }}
                        className={`w-full px-3.5 py-2.5 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                          selected
                            ? 'bg-[#0033DD]/10 dark:bg-[#00BFFF]/15'
                            : 'hover:bg-[#F4F8FF] dark:hover:bg-[#132550]'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="w-6 text-right font-mono text-xs text-[#4A608A] dark:text-[#93ACD6] tabular-nums shrink-0">
                            {String(m.stt).padStart(2, '0')}
                          </span>
                          <div className="min-w-0">
                            <div className="font-semibold text-sm text-[#0A1F44] dark:text-white truncate">
                              {m.displayName}
                            </div>
                            <div className="text-xs font-mono text-[#4A608A] dark:text-[#93ACD6]">
                              Lớp {m.className}
                            </div>
                          </div>
                        </div>
                        <span
                          className={`font-mono text-xs font-bold px-2 py-0.5 rounded-md shrink-0 ${
                            selected
                              ? 'bg-[#0033DD] text-white'
                              : 'bg-[#F4F8FF] dark:bg-[#07122B] text-[#0033DD] dark:text-[#00BFFF]'
                          }`}
                        >
                          {m.username}
                        </span>
                      </button>
                    );
                  })}
                  {filteredMembers.length === 0 && (
                    <div className="p-6 text-center text-xs text-[#4A608A] dark:text-[#93ACD6]">
                      Không tìm thấy thành viên nào khớp từ khóa.
                    </div>
                  )}
                </div>
              </div>

              {/* Right: Login Form */}
              <form
                onSubmit={handleMemberLogin}
                className="lg:col-span-5 bg-[#F4F8FF] dark:bg-[#07122B] border border-[#D5E2F8] dark:border-[#1F356B] rounded-2xl p-5 space-y-4"
              >
                <div className="flex items-center gap-2">
                  <UserCheck className="w-5 h-5 text-[#0033DD] dark:text-[#00BFFF]" />
                  <h2 className="font-display font-bold text-base text-[#0A1F44] dark:text-white">
                    Đăng nhập thành viên
                  </h2>
                </div>

                {selectedMember && (
                  <div className="p-3 rounded-xl bg-white dark:bg-[#0D1B3E] border border-[#D5E2F8] dark:border-[#1F356B] text-xs space-y-0.5">
                    <div className="font-bold text-[#0A1F44] dark:text-white">
                      {selectedMember.displayName}
                    </div>
                    <div className="text-[#4A608A] dark:text-[#93ACD6] font-mono">
                      Tài khoản: {selectedMember.username} · Lớp {selectedMember.className}
                    </div>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-[#4A608A] dark:text-[#93ACD6] mb-1">
                    Tên tài khoản
                  </label>
                  <input
                    type="text"
                    required
                    autoComplete="username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="VD: tt01"
                    className="w-full px-3.5 py-2.5 rounded-xl font-mono text-sm bg-white dark:bg-[#0D1B3E] border border-[#D5E2F8] dark:border-[#1F356B] focus:outline-none focus:border-[#0066E6]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#4A608A] dark:text-[#93ACD6] mb-1">
                    Mật khẩu
                  </label>
                  <div className="relative">
                    <input
                      type={showMemberPassword ? 'text' : 'password'}
                      required
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={
                        authStatus?.hasCustomMemberPassword
                          ? 'Nhập mật khẩu do Ban chủ nhiệm cấp'
                          : 'Nhập mã lớp của bạn (VD: 52K21.1)'
                      }
                      className="w-full pl-3.5 pr-10 py-2.5 rounded-xl text-sm bg-white dark:bg-[#0D1B3E] border border-[#D5E2F8] dark:border-[#1F356B] focus:outline-none focus:border-[#0066E6]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowMemberPassword((v) => !v)}
                      aria-label={showMemberPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#4A608A] dark:text-[#93ACD6] hover:text-[#0033DD] dark:hover:text-[#00BFFF] cursor-pointer"
                    >
                      {showMemberPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  <p className="mt-1.5 text-[11px] text-[#4A608A] dark:text-[#93ACD6] leading-relaxed">
                    {authStatus?.hasCustomMemberPassword
                      ? 'Mật khẩu mặc định do Ban chủ nhiệm cài đặt (hoặc mật khẩu mới nếu bạn đã tự đổi).'
                      : 'Mặc định mật khẩu ban đầu là mã lớp của bạn trong danh sách CLB (hoặc mật khẩu mới nếu bạn/Admin đã đổi).'}
                  </p>
                </div>

                {errorMsg && (
                  <div className="p-3 rounded-xl bg-[#DC2626]/10 border border-[#DC2626]/30 text-xs font-semibold text-[#DC2626] dark:text-[#F87171]">
                    {errorMsg}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 px-4 rounded-xl bg-[#0033DD] hover:bg-[#0066E6] text-white text-sm font-bold transition-colors cursor-pointer disabled:opacity-60"
                >
                  {submitting ? 'Đang xác thực...' : 'Đăng nhập ngay'}
                </button>
              </form>
            </div>
          ) : !authStatus ? (
            <div className="max-w-md mx-auto py-12 text-center text-xs text-[#4A608A] dark:text-[#93ACD6]">
              Đang kiểm tra trạng thái tài khoản Quản trị viên...
            </div>
          ) : (
            <form
              onSubmit={handleAdminSubmit}
              className="max-w-md mx-auto bg-[#F4F8FF] dark:bg-[#07122B] border border-[#D5E2F8] dark:border-[#1F356B] rounded-2xl p-6 space-y-4"
            >
              <div className="flex items-center gap-2.5">
                {authStatus.needsAdminSetup ? (
                  <KeyRound className="w-5 h-5 text-[#0033DD] dark:text-[#00BFFF]" />
                ) : (
                  <Lock className="w-5 h-5 text-[#0033DD] dark:text-[#00BFFF]" />
                )}
                <div>
                  <h2 className="font-display font-bold text-base text-[#0A1F44] dark:text-white">
                    {authStatus.needsAdminSetup
                      ? 'Thiết lập mật khẩu ADMIN lần đầu'
                      : 'Đăng nhập Quản trị viên (ADMIN)'}
                  </h2>
                  <p className="text-xs text-[#4A608A] dark:text-[#93ACD6]">
                    {authStatus.needsAdminSetup
                      ? 'Tạo mật khẩu riêng cho tài khoản admin để xem điểm, mã nguồn và quản lý 20 thành viên.'
                      : 'Tài khoản admin có quyền xem bảng điểm, toàn bộ mã nguồn Python của 20 thành viên và đặt lại mật khẩu.'}
                  </p>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#4A608A] dark:text-[#93ACD6] mb-1">
                  Tên tài khoản
                </label>
                <input
                  type="text"
                  value="admin"
                  readOnly
                  className="w-full px-3.5 py-2.5 rounded-xl font-mono text-sm bg-white/70 dark:bg-[#0D1B3E]/60 border border-[#D5E2F8] dark:border-[#1F356B] text-[#4A608A] dark:text-[#93ACD6]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#4A608A] dark:text-[#93ACD6] mb-1">
                  {authStatus.needsAdminSetup ? 'Tạo mật khẩu Admin (tối thiểu 6 ký tự)' : 'Mật khẩu Admin'}
                </label>
                <div className="relative">
                  <input
                    type={showAdminPassword ? 'text' : 'password'}
                    required
                    minLength={authStatus.needsAdminSetup ? 6 : 1}
                    autoComplete={authStatus.needsAdminSetup ? 'new-password' : 'current-password'}
                    value={adminPassword}
                    onChange={(e) => setAdminPassword(e.target.value)}
                    placeholder="Nhập mật khẩu Admin..."
                    className="w-full pl-3.5 pr-10 py-2.5 rounded-xl text-sm bg-white dark:bg-[#0D1B3E] border border-[#D5E2F8] dark:border-[#1F356B] focus:outline-none focus:border-[#0066E6]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowAdminPassword((v) => !v)}
                    aria-label={showAdminPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#4A608A] dark:text-[#93ACD6] hover:text-[#0033DD] dark:hover:text-[#00BFFF] cursor-pointer"
                  >
                    {showAdminPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {authStatus.needsAdminSetup && (
                <div>
                  <label className="block text-xs font-semibold text-[#4A608A] dark:text-[#93ACD6] mb-1">
                    Nhập lại mật khẩu Admin
                  </label>
                  <input
                    type={showAdminPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    autoComplete="new-password"
                    value={confirmAdminPassword}
                    onChange={(e) => setConfirmAdminPassword(e.target.value)}
                    placeholder="Xác nhận mật khẩu Admin..."
                    className="w-full px-3.5 py-2.5 rounded-xl text-sm bg-white dark:bg-[#0D1B3E] border border-[#D5E2F8] dark:border-[#1F356B] focus:outline-none focus:border-[#0066E6]"
                  />
                </div>
              )}

              {errorMsg && (
                <div className="p-3 rounded-xl bg-[#DC2626]/10 border border-[#DC2626]/30 text-xs font-semibold text-[#DC2626] dark:text-[#F87171]">
                  {errorMsg}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 rounded-xl bg-[#0033DD] hover:bg-[#0066E6] text-white text-sm font-bold transition-colors cursor-pointer disabled:opacity-60"
              >
                {submitting
                  ? 'Đang xử lý...'
                  : authStatus?.needsAdminSetup
                    ? 'Lưu mật khẩu & Vào cổng ADMIN'
                    : 'Đăng nhập ADMIN'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
