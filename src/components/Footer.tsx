import { Mail, MessageSquare, Share2 } from 'lucide-react';
import { TechTonicLogo } from './TechTonicBrand.tsx';
import type { NavRoute } from './Navbar.tsx';

export function Footer({ onNavigate }: { onNavigate: (route: NavRoute) => void }) {
  return (
    <footer className="tt-nav-gradient text-white border-t border-white/10 mt-auto">
      <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-10">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-8 items-start">
          <div className="space-y-3">
            <TechTonicLogo variant="white" onClick={() => onNavigate('home')} />
            <p className="text-sm text-white/80 max-w-sm leading-relaxed">
              Nền tảng luyện tập và chấm bài lập trình Python tự động của Câu lạc bộ Công nghệ
              TechTonic — nơi rèn luyện tư duy thuật toán và chuẩn bị cho các kỳ thi công nghệ.
            </p>
          </div>

          <div className="space-y-2.5">
            <h3 className="font-display text-sm font-bold uppercase tracking-wider text-[#00BFFF]">
              Khám phá
            </h3>
            <div className="flex flex-col items-start gap-2 text-sm text-white/85">
              <button
                type="button"
                onClick={() => onNavigate('problems')}
                className="hover:text-[#00BFFF] transition-colors cursor-pointer"
              >
                Kho bài tập Python
              </button>
              <button
                type="button"
                onClick={() => onNavigate('contests')}
                className="hover:text-[#00BFFF] transition-colors cursor-pointer"
              >
                Kỳ thi Contest (ICPC / IOI)
              </button>
              <button
                type="button"
                onClick={() => onNavigate('leaderboard')}
                className="hover:text-[#00BFFF] transition-colors cursor-pointer"
              >
                Bảng xếp hạng toàn CLB
              </button>
            </div>
          </div>

          <div className="space-y-2.5">
            <h3 className="font-display text-sm font-bold uppercase tracking-wider text-[#00BFFF]">
              Kết nối CLB TechTonic
            </h3>
            <div className="flex flex-col gap-2 text-sm text-white/85">
              <a
                href="https://facebook.com"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 hover:text-[#00BFFF] transition-colors"
              >
                <Share2 className="w-4 h-4 shrink-0" />
                <span>Facebook: fb.com/techtonic.club</span>
              </a>
              <a
                href="https://discord.com"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 hover:text-[#00BFFF] transition-colors"
              >
                <MessageSquare className="w-4 h-4 shrink-0" />
                <span>Discord: discord.gg/techtonic</span>
              </a>
              <a
                href="mailto:contact@techtonic.club"
                className="inline-flex items-center gap-2 hover:text-[#00BFFF] transition-colors"
              >
                <Mail className="w-4 h-4 shrink-0" />
                <span>Email: contact@techtonic.club</span>
              </a>
            </div>
          </div>
        </div>

        <div className="mt-8 pt-6 border-t border-white/15 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-white/75">
          <span>© TechTonic — Câu lạc bộ Công nghệ TechTonic</span>
          <span>Python 3.11 Sandbox · Chấm tự động theo bộ test case</span>
        </div>
      </div>
    </footer>
  );
}
