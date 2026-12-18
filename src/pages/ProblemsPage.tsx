import { useMemo, useState } from 'react';
import { CheckCircle2, Search } from 'lucide-react';
import type { Difficulty, Problem } from '../types/judge.ts';
import { DIFFICULTY_META } from '../types/judge.ts';

interface ProblemsPageProps {
  problems: Problem[];
  solvedIds: Set<string>;
  loading: boolean;
  onSelectProblem: (problem: Problem) => void;
}

export function ProblemsPage({
  problems,
  solvedIds,
  loading,
  onSelectProblem,
}: ProblemsPageProps) {
  const [search, setSearch] = useState('');
  const [difficulty, setDifficulty] = useState<'all' | Difficulty>('all');
  const [selectedTag, setSelectedTag] = useState<string>('all');

  const allTags = useMemo(() => {
    const set = new Set<string>();
    problems.forEach((p) => p.tags.forEach((t) => set.add(t)));
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'vi'));
  }, [problems]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return problems.filter((p) => {
      if (difficulty !== 'all' && p.difficulty !== difficulty) return false;
      if (selectedTag !== 'all' && !p.tags.includes(selectedTag)) return false;
      if (q) {
        const hay = `${p.title} ${p.slug} ${p.tags.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [problems, search, difficulty, selectedTag]);

  return (
    <div className="max-w-[1360px] w-full mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="font-display font-bold text-2xl sm:text-3xl text-[#0A1F44] dark:text-white">
            Kho bài tập Python
          </h1>
          <p className="text-sm text-[#4A608A] dark:text-[#93ACD6] mt-1">
            Chọn bài tập, đọc đề Markdown + LaTeX và nộp code Python chấm tự động.
          </p>
        </div>
        <div className="text-sm font-mono text-[#4A608A] dark:text-[#93ACD6] tabular-nums">
          Đã giải: <strong className="text-[#16A34A] dark:text-[#4ADE80]">{solvedIds.size}</strong>{' '}
          / {problems.length} bài
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="bg-white dark:bg-[#0D1B3E] border border-[#D5E2F8] dark:border-[#1F356B] rounded-2xl p-4 space-y-3">
        <div className="flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-[#4A608A] dark:text-[#93ACD6] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm theo tên bài, mã bài hoặc chủ đề..."
              className="w-full pl-10 pr-4 py-2 rounded-xl bg-[#F4F8FF] dark:bg-[#07122B] border border-[#D5E2F8] dark:border-[#1F356B] text-sm text-[#0A1F44] dark:text-white placeholder:text-[#4A608A] focus:outline-none focus:border-[#0066E6]"
            />
          </div>

          <div className="flex items-center gap-1 p-1 rounded-xl bg-[#F4F8FF] dark:bg-[#07122B] overflow-x-auto">
            {(['all', 'easy', 'medium', 'hard'] as const).map((level) => (
              <button
                key={level}
                type="button"
                onClick={() => setDifficulty(level)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  difficulty === level
                    ? 'bg-[#0033DD] text-white shadow-sm'
                    : 'text-[#4A608A] dark:text-[#93ACD6] hover:text-[#0A1F44] dark:hover:text-white'
                }`}
              >
                {level === 'all' ? 'Tất cả độ khó' : DIFFICULTY_META[level].label}
              </button>
            ))}
          </div>
        </div>

        {allTags.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-[#D5E2F8] dark:border-[#1F356B]">
            <span className="text-xs text-[#4A608A] dark:text-[#93ACD6] mr-1">Chủ đề:</span>
            <button
              type="button"
              onClick={() => setSelectedTag('all')}
              className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                selectedTag === 'all'
                  ? 'bg-[#0066E6]/12 text-[#0033DD] dark:bg-[#00BFFF]/20 dark:text-[#00BFFF]'
                  : 'text-[#4A608A] dark:text-[#93ACD6] hover:bg-[#F4F8FF] dark:hover:bg-[#132550]'
              }`}
            >
              Tất cả
            </button>
            {allTags.map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() => setSelectedTag(tag)}
                className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  selectedTag === tag
                    ? 'bg-[#0066E6]/12 text-[#0033DD] dark:bg-[#00BFFF]/20 dark:text-[#00BFFF]'
                    : 'text-[#4A608A] dark:text-[#93ACD6] hover:bg-[#F4F8FF] dark:hover:bg-[#132550]'
                }`}
              >
                {tag}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Problem Table */}
      <div className="bg-white dark:bg-[#0D1B3E] border border-[#D5E2F8] dark:border-[#1F356B] rounded-2xl overflow-hidden">
        {loading ? (
          <div className="p-8 space-y-3">
            {[1, 2, 3, 4].map((n) => (
              <div
                key={n}
                className="h-12 rounded-xl bg-[#EAF2FF] dark:bg-[#132550] animate-pulse"
              />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <p className="font-display font-semibold text-[#0A1F44] dark:text-white">
              Không tìm thấy bài tập phù hợp
            </p>
            <p className="text-sm text-[#4A608A] dark:text-[#93ACD6]">
              Thử thay đổi từ khóa tìm kiếm hoặc đặt lại bộ lọc độ khó/chủ đề.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#D5E2F8] dark:border-[#1F356B] bg-[#F4F8FF] dark:bg-[#132550]/60 text-xs font-semibold text-[#4A608A] dark:text-[#93ACD6]">
                  <th className="py-3 px-4 text-left w-12">TT</th>
                  <th className="py-3 px-4 text-left">Tên bài tập</th>
                  <th className="py-3 px-4 text-left">Độ khó</th>
                  <th className="py-3 px-4 text-left hidden md:table-cell">Chấm điểm</th>
                  <th className="py-3 px-4 text-right hidden sm:table-cell">Giới hạn</th>
                  <th className="py-3 px-4 text-right">Điểm tối đa</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D5E2F8] dark:divide-[#1F356B]">
                {filtered.map((prob, idx) => {
                  const isSolved = solvedIds.has(prob.id);
                  return (
                    <tr
                      key={prob.id}
                      onClick={() => onSelectProblem(prob)}
                      className="hover:bg-[#F4F8FF] dark:hover:bg-[#132550] transition-colors cursor-pointer"
                    >
                      <td className="py-3.5 px-4 font-mono text-xs text-[#4A608A] dark:text-[#93ACD6] tabular-nums">
                        {isSolved ? (
                          <CheckCircle2
                            className="w-4 h-4 text-[#16A34A] dark:text-[#4ADE80]"
                            aria-label="Đã giải"
                          />
                        ) : (
                          String(idx + 1).padStart(2, '0')
                        )}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="font-semibold text-[#0A1F44] dark:text-white">
                          {prob.title}
                        </div>
                        <div className="text-xs text-[#4A608A] dark:text-[#93ACD6] mt-0.5">
                          {prob.tags.join(' · ')}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span className={`font-semibold ${DIFFICULTY_META[prob.difficulty].textClass}`}>
                          {DIFFICULTY_META[prob.difficulty].label}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 hidden md:table-cell text-xs text-[#4A608A] dark:text-[#93ACD6] whitespace-nowrap">
                        {prob.scoringMode === 'weighted' ? 'Theo trọng số test' : 'All-or-Nothing'}
                      </td>
                      <td className="py-3.5 px-4 hidden sm:table-cell text-right font-mono text-xs text-[#4A608A] dark:text-[#93ACD6] whitespace-nowrap tabular-nums">
                        {prob.timeLimitMs}ms / {prob.memoryLimitMb}MB
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono font-semibold text-[#0066E6] dark:text-[#00BFFF] whitespace-nowrap tabular-nums">
                        {prob.maxScore}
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
