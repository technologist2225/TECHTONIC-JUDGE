import { ArrowRight, Code2, ShieldCheck, Trophy } from 'lucide-react';
import { TechTonicWaves } from '../components/TechTonicBrand.tsx';
import type { NavRoute } from '../components/Navbar.tsx';
import type { Contest, Problem } from '../types/judge.ts';
import { DIFFICULTY_META } from '../types/judge.ts';

interface HomePageProps {
  problems: Problem[];
  contests: Contest[];
  solvedIds: Set<string>;
  onNavigate: (route: NavRoute) => void;
  onOpenProblem: (problem: Problem) => void;
  onOpenContest: (contest: Contest) => void;
}

export function HomePage({
  problems,
  contests,
  solvedIds,
  onNavigate,
  onOpenProblem,
  onOpenContest,
}: HomePageProps) {
  const featuredProblems = problems.slice(0, 5);
  const featuredContest = contests[0];

  return (
    <div className="flex flex-col">
      {/* Hero Banner — TECH TONIC Gradient + Cyan Waves */}
      <section className="relative overflow-hidden tt-hero-gradient text-white">
        <TechTonicWaves className="absolute inset-0 w-full h-full object-cover opacity-90" />

        <div className="relative z-10 max-w-[1360px] mx-auto px-4 sm:px-6 py-16 md:py-22">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-7 flex flex-col gap-5">
              <p className="text-sm font-semibold tracking-wider text-[#00BFFF] uppercase leading-normal">
                CÂU LẠC BỘ CÔNG NGHỆ TECHTONIC
              </p>
              <h1 className="font-display font-extrabold uppercase text-3xl sm:text-5xl leading-[1.3] tracking-tight tt-headline-shadow text-balance">
                CHINH PHỤC THUẬT TOÁN PYTHON CÙNG TECHTONIC JUDGE
              </h1>
              <p className="text-base sm:text-lg text-white/90 max-w-2xl leading-relaxed">
                Khơi nguồn sáng tạo, bứt phá tư duy lập trình. Luyện tập mỗi ngày với bộ đề chuẩn
                hóa, chạy thử code trực tiếp trên trình duyệt và nhận kết quả chấm tự động tức thì
                theo từng test case.
              </p>

              <div className="flex flex-wrap items-center gap-3.5 pt-2">
                <button
                  type="button"
                  onClick={() => onNavigate('problems')}
                  className="inline-flex items-center gap-2 px-6 py-3.5 rounded-2xl bg-white text-[#0033DD] hover:bg-[#00BFFF] hover:text-[#0A1F44] font-display font-bold text-sm sm:text-base shadow-lg transition-all duration-150 cursor-pointer whitespace-nowrap"
                >
                  <span>Bắt đầu luyện tập</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('contests')}
                  className="inline-flex items-center gap-2 px-6 py-3.5 rounded-2xl bg-white/14 hover:bg-white/24 text-white border border-white/25 font-display font-bold text-sm sm:text-base transition-all duration-150 cursor-pointer whitespace-nowrap"
                >
                  <Trophy className="w-4 h-4 text-[#00BFFF]" />
                  <span>Tham gia contest</span>
                </button>
              </div>
            </div>

            {/* Club Brand Visual Card */}
            <div className="lg:col-span-5 flex justify-center lg:justify-end">
              <div className="w-full max-w-[420px] rounded-2xl overflow-hidden shadow-2xl border border-white/20 bg-[#0033DD]">
                <img
                  src="/assets/aistudio/image_0a473871.png"
                  alt="Nhận diện Câu lạc bộ Công nghệ TechTonic"
                  referrerPolicy="no-referrer"
                  className="w-full aspect-square object-cover block"
                />
              </div>
            </div>
          </div>

          {/* 4-Column Quantitative Strip */}
          <div className="mt-12 grid grid-cols-2 lg:grid-cols-4 gap-4 border-t border-white/18 pt-8">
            <div>
              <div className="font-display font-extrabold text-2xl sm:text-3xl tabular-nums">
                {problems.length}
              </div>
              <div className="text-xs sm:text-sm text-white/80 mt-0.5">Bài tập Python sẵn sàng</div>
            </div>
            <div>
              <div className="font-display font-extrabold text-2xl sm:text-3xl tabular-nums">
                {contests.length}
              </div>
              <div className="text-xs sm:text-sm text-white/80 mt-0.5">Kỳ thi ICPC & IOI</div>
            </div>
            <div>
              <div className="font-display font-extrabold text-2xl sm:text-3xl tabular-nums">
                Python 3.11
              </div>
              <div className="text-xs sm:text-sm text-white/80 mt-0.5">Chấm thực thi đa lớp</div>
            </div>
            <div>
              <div className="font-display font-extrabold text-2xl sm:text-3xl tabular-nums">
                Real-time
              </div>
              <div className="text-xs sm:text-sm text-white/80 mt-0.5">Cập nhật kết quả từng test</div>
            </div>
          </div>
        </div>
      </section>

      {/* Core Pillars */}
      <section className="max-w-[1360px] w-full mx-auto px-4 sm:px-6 py-14">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="bg-white dark:bg-[#0D1B3E] border border-[#D5E2F8] dark:border-[#1F356B] rounded-2xl p-6 space-y-3">
            <div className="w-11 h-11 rounded-xl bg-[#0066E6]/10 dark:bg-[#00BFFF]/15 text-[#0066E6] dark:text-[#00BFFF] flex items-center justify-center">
              <Code2 className="w-5 h-5" />
            </div>
            <h2 className="font-display font-bold text-lg text-[#0A1F44] dark:text-white">
              Soạn code & chạy thử tức thì
            </h2>
            <p className="text-sm text-[#4A608A] dark:text-[#93ACD6] leading-relaxed">
              Trình soạn thảo CodeMirror tô màu cú pháp Python, đọc đề bài Markdown kèm công thức
              LaTeX và kiểm tra nhanh với dữ liệu đầu vào tự nhập ngay trên cùng màn hình.
            </p>
          </div>

          <div className="bg-white dark:bg-[#0D1B3E] border border-[#D5E2F8] dark:border-[#1F356B] rounded-2xl p-6 space-y-3">
            <div className="w-11 h-11 rounded-xl bg-[#0066E6]/10 dark:bg-[#00BFFF]/15 text-[#0066E6] dark:text-[#00BFFF] flex items-center justify-center">
              <Trophy className="w-5 h-5" />
            </div>
            <h2 className="font-display font-bold text-lg text-[#0A1F44] dark:text-white">
              Thi đấu chuẩn ICPC & IOI
            </h2>
            <p className="text-sm text-[#4A608A] dark:text-[#93ACD6] leading-relaxed">
              Tổ chức giải đấu CLB có đồng hồ đếm ngược, hỗ trợ cả chấm All-or-Nothing lẫn chấm theo
              trọng số từng test case, bảng xếp hạng tự động và xuất điểm CSV/Excel.
            </p>
          </div>

          <div className="bg-white dark:bg-[#0D1B3E] border border-[#D5E2F8] dark:border-[#1F356B] rounded-2xl p-6 space-y-3">
            <div className="w-11 h-11 rounded-xl bg-[#0066E6]/10 dark:bg-[#00BFFF]/15 text-[#0066E6] dark:text-[#00BFFF] flex items-center justify-center">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <h2 className="font-display font-bold text-lg text-[#0A1F44] dark:text-white">
              Sandbox chấm bài an toàn đa lớp
            </h2>
            <p className="text-sm text-[#4A608A] dark:text-[#93ACD6] leading-relaxed">
              Phân tích tĩnh AST chặn lệnh hệ thống nguy hiểm, giới hạn CPU/bộ nhớ/file ở tầng hệ
              điều hành và đi kèm bộ cấu hình Docker tách biệt mạng cho triển khai production.
            </p>
          </div>
        </div>
      </section>

      {/* Featured Practice Bank & Active Contest */}
      <section className="max-w-[1360px] w-full mx-auto px-4 sm:px-6 pb-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-8 bg-white dark:bg-[#0D1B3E] border border-[#D5E2F8] dark:border-[#1F356B] rounded-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-[#D5E2F8] dark:border-[#1F356B] flex items-center justify-between">
              <h2 className="font-display font-bold text-lg text-[#0A1F44] dark:text-white">
                Bài tập luyện tập nổi bật
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('problems')}
                className="text-sm font-semibold text-[#0066E6] dark:text-[#00BFFF] hover:underline cursor-pointer"
              >
                Xem tất cả
              </button>
            </div>
            <div className="divide-y divide-[#D5E2F8] dark:divide-[#1F356B]">
              {featuredProblems.map((prob, idx) => (
                <button
                  key={prob.id}
                  type="button"
                  onClick={() => onOpenProblem(prob)}
                  className="w-full px-6 py-4 flex items-center justify-between gap-4 text-left hover:bg-[#F4F8FF] dark:hover:bg-[#132550] transition-colors cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2.5">
                      <span className="font-mono text-xs text-[#4A608A] dark:text-[#93ACD6] tabular-nums">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <span className="font-semibold text-[#0A1F44] dark:text-white truncate">
                        {prob.title}
                      </span>
                      {solvedIds.has(prob.id) && (
                        <span className="text-xs font-mono font-bold text-[#16A34A] dark:text-[#4ADE80]">
                          ✓ AC
                        </span>
                      )}
                    </div>
                    <div className="mt-1 flex items-center gap-2 text-xs text-[#4A608A] dark:text-[#93ACD6]">
                      <span className={`font-semibold ${DIFFICULTY_META[prob.difficulty].textClass}`}>
                        {DIFFICULTY_META[prob.difficulty].label}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{prob.tags.join(', ')}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{prob.timeLimitMs}ms</span>
                    </div>
                  </div>
                  <span className="font-mono text-xs font-semibold text-[#0066E6] dark:text-[#00BFFF] whitespace-nowrap shrink-0 tabular-nums">
                    {prob.maxScore} điểm
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="lg:col-span-4 space-y-6">
            {featuredContest && (
              <div className="bg-white dark:bg-[#0D1B3E] border border-[#D5E2F8] dark:border-[#1F356B] rounded-2xl p-6 space-y-4">
                <div className="text-xs font-semibold text-[#0066E6] dark:text-[#00BFFF]">
                  Kỳ thi tiêu biểu · Thể thức {featuredContest.mode.toUpperCase()}
                </div>
                <h3 className="font-display font-bold text-lg text-[#0A1F44] dark:text-white leading-snug">
                  {featuredContest.title}
                </h3>
                <p className="text-sm text-[#4A608A] dark:text-[#93ACD6] leading-relaxed">
                  {featuredContest.description}
                </p>
                <div className="text-xs text-[#4A608A] dark:text-[#93ACD6] font-mono tabular-nums">
                  {featuredContest.problemRefs.length} bài tập ·{' '}
                  {new Date(featuredContest.startTime).toLocaleDateString('vi-VN')} –{' '}
                  {new Date(featuredContest.endTime).toLocaleDateString('vi-VN')}
                </div>
                <button
                  type="button"
                  onClick={() => onOpenContest(featuredContest)}
                  className="w-full py-2.5 px-4 rounded-xl bg-[#0033DD] hover:bg-[#0066E6] text-white text-sm font-bold transition-colors cursor-pointer"
                >
                  Vào phòng thi ngay
                </button>
              </div>
            )}

            <div className="bg-white dark:bg-[#0D1B3E] border border-[#D5E2F8] dark:border-[#1F356B] rounded-2xl p-6 space-y-3">
              <h3 className="font-display font-bold text-base text-[#0A1F44] dark:text-white">
                Giới thiệu Câu lạc bộ TechTonic
              </h3>
              <p className="text-sm text-[#4A608A] dark:text-[#93ACD6] leading-relaxed">
                TechTonic là cộng đồng học thuật dành cho học sinh, sinh viên yêu thích lập trình,
                thuật toán và kỹ thuật phần mềm. Hệ thống TechTonic Judge đồng hành cùng các buổi
                sinh hoạt tuần và giải lập trình thường niên của CLB.
              </p>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
