import { useState } from 'react';
import { LogIn, LogOut, Menu, Moon, ShieldCheck, Sun, User, X } from 'lucide-react';
import { useApp } from '../contexts/AppContext.tsx';
import { TechTonicLogo } from './TechTonicBrand.tsx';

export type NavRoute =
  | 'home'
  | 'problems'
  | 'problem-detail'
  | 'contests'
  | 'contest-detail'
  | 'submissions'
  | 'leaderboard'
  | 'profile'
  | 'admin'
  | 'auth';

interface NavbarProps {
  currentRoute: NavRoute;
  onNavigate: (route: NavRoute) => void;
}

export function Navbar({ currentRoute, onNavigate }: NavbarProps) {
  const { authReady, currentUser, isStaff, theme, toggleTheme, logout } = useApp();
  const [mobileOpen, setMobileOpen] = useState(false);

  const navItems: { id: NavRoute; label: string }[] = [
    { id: 'problems', label: 'Luyện tập' },
    { id: 'contests', label: 'Contest' },
    { id: 'leaderboard', label: 'Xếp hạng' },
    { id: 'submissions', label: 'Bài nộp' },
    ...(isStaff ? [{ id: 'admin' as NavRoute, label: 'Quản trị' }] : []),
  ];

  const isActive = (id: NavRoute) => {
    if (id === 'problems' && currentRoute === 'problem-detail') return true;
    if (id === 'contests' && currentRoute === 'contest-detail') return true;
    return currentRoute === id;
  };

  const handleNav = (id: NavRoute) => {
    setMobileOpen(false);
    onNavigate(id);
  };

  const handleLogout = () => {
    setMobileOpen(false);
    logout();
    onNavigate('home');
  };

  return (
    <header className="sticky top-0 z-40 tt-nav-gradient text-white shadow-sm border-b border-white/10">
      <div className="max-w-[1360px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-6">
        {/* Zone 1: Brand Lockup */}
        <TechTonicLogo variant="white" compact onClick={() => handleNav('home')} />

        {/* Zone 2: Clean single-line text nav links */}
        <nav className="hidden md:flex items-center gap-6" aria-label="Điều hướng chính">
          {navItems.map((item) => {
            const active = isActive(item.id);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNav(item.id)}
                className={`relative py-1.5 text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active ? 'text-white' : 'text-white/80 hover:text-[#00BFFF]'
                }`}
              >
                {item.label}
                {active && (
                  <span className="absolute left-0 right-0 -bottom-0.5 h-0.5 rounded-full bg-[#00BFFF]" />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Account Controls + Theme Switch */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Chuyển sang giao diện sáng' : 'Chuyển sang chế độ tối'}
            title={theme === 'dark' ? 'Giao diện sáng' : 'Dark mode Navy'}
            className="w-9 h-9 rounded-xl inline-flex items-center justify-center text-white/85 hover:text-white hover:bg-white/12 transition-colors cursor-pointer"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          {!authReady ? (
            <div
              aria-hidden="true"
              className="hidden sm:block h-9 w-28 rounded-xl bg-white/15 animate-pulse shrink-0"
            />
          ) : currentUser ? (
            <div className="hidden sm:flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleNav('profile')}
                title="Hồ sơ & Đổi mật khẩu"
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white/12 hover:bg-[#00BFFF] hover:text-[#0A1F44] text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {isStaff ? (
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                ) : (
                  <User className="w-4 h-4 shrink-0" />
                )}
                <span className="max-w-[140px] truncate">{currentUser.displayName}</span>
                <span className="font-mono opacity-80">· {currentUser.className}</span>
              </button>
              <button
                type="button"
                onClick={handleLogout}
                title="Đăng xuất"
                aria-label="Đăng xuất"
                className="w-9 h-9 rounded-xl inline-flex items-center justify-center text-white/85 hover:text-white hover:bg-white/15 transition-colors cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => handleNav('auth')}
              className="hidden sm:inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white text-[#0033DD] hover:bg-[#00BFFF] hover:text-[#0A1F44] text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Đăng nhập</span>
            </button>
          )}

          {/* Mobile Hamburger */}
          <button
            type="button"
            onClick={() => setMobileOpen((o) => !o)}
            aria-label="Mở menu"
            className="md:hidden w-9 h-9 rounded-xl inline-flex items-center justify-center text-white hover:bg-white/15 transition-colors cursor-pointer"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Menu Drawer */}
      {mobileOpen && (
        <div className="md:hidden border-t border-white/15 bg-[#0028B5] px-4 py-4 space-y-2">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNav(item.id)}
              className={`block w-full text-left px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-colors ${
                isActive(item.id)
                  ? 'bg-white/15 text-white'
                  : 'text-white/85 hover:bg-white/10'
              }`}
            >
              {item.label}
            </button>
          ))}
          <div className="pt-2 border-t border-white/15 space-y-2">
            {currentUser ? (
              <>
                <button
                  type="button"
                  onClick={() => handleNav('profile')}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white/12 text-white text-sm font-semibold text-left truncate"
                >
                  Hồ sơ & Đổi MK: {currentUser.displayName} ({currentUser.username})
                </button>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="w-full px-3.5 py-2 rounded-xl bg-white/10 text-white/90 text-xs font-semibold text-left"
                >
                  Đăng xuất
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => handleNav('auth')}
                className="w-full px-3.5 py-2.5 rounded-xl bg-white text-[#0033DD] text-sm font-bold text-center"
              >
                Đăng nhập thành viên / ADMIN
              </button>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
