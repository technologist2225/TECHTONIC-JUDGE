import { useEffect, useMemo, useState } from 'react';
import CodeMirror from '@uiw/react-codemirror';
import { python } from '@codemirror/lang-python';
import { oneDark } from '@codemirror/theme-one-dark';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import {
  ArrowLeft,
  Check,
  Copy,
  LogIn,
  Play,
  RotateCcw,
  Send,
  Terminal,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext.tsx';
import { TechTonicGearIcon, VerdictBadge } from '../components/TechTonicBrand.tsx';
import { apiFetch, fetchServerSubmissions } from '../lib/sessionAuth.ts';
import type {
  Contest,
  Problem,
  PublicProfile,
  RunResult,
  Submission,
  TestCaseResult,
  Verdict,
} from '../types/judge.ts';
import { DIFFICULTY_META } from '../types/judge.ts';

interface ProblemWorkspaceProps {
  problem: Problem;
  contestContext?: Contest | null;
  onBack: () => void;
  onRequireLogin: () => void;
  onSubmissionComplete?: () => void;
}

export function ProblemWorkspacePage({
  problem,
  contestContext,
  onBack,
  onRequireLogin,
  onSubmissionComplete,
}: ProblemWorkspaceProps) {
  const { currentUser, theme, liveJobs, notify, updateStats, clearExpiredSession } = useApp();

  const isContestMode = Boolean(contestContext);
  const initialTemplate = isContestMode ? '' : problem.starterCode || '';
  const draftKey = isContestMode
    ? `tt-draft:contest:${contestContext!.id}:${problem.id}`
    : `tt-draft:${problem.id}`;

  const [code, setCode] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(draftKey);
      if (saved !== null) return saved;
    } catch {
      // Ignore storage error
    }
    return initialTemplate;
  });

  useEffect(() => {
    try {
      const saved = localStorage.getItem(draftKey);
      setCode(saved !== null ? saved : initialTemplate);
    } catch {
      setCode(initialTemplate);
    }
  }, [draftKey, initialTemplate]);

  const handleCodeChange = (val: string) => {
    setCode(val);
    try {
      localStorage.setItem(draftKey, val);
    } catch {
      // Ignore storage quota error
    }
  };

  const [leftTab, setLeftTab] = useState<'statement' | 'history'>('statement');
  const [consoleTab, setConsoleTab] = useState<'custom' | 'judge'>('custom');
  const [customInput, setCustomInput] = useState<string>(problem.sampleCases[0]?.input || '');
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);

  const [runningCustom, setRunningCustom] = useState(false);
  const [customResult, setCustomResult] = useState<RunResult | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [activeSubId, setActiveSubId] = useState<string | null>(null);
  const [latestJudge, setLatestJudge] = useState<{
    status: Verdict;
    score: number;
    maxScore: number;
    execTimeMs: number;
    memoryKb: number;
    passedTests: number;
    totalTests: number;
    errorMessage: string;
    testResults: TestCaseResult[];
  } | null>(null);

  const [myHistory, setMyHistory] = useState<Submission[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  useEffect(() => {
    setCustomInput(problem.sampleCases[0]?.input || '');
    setCustomResult(null);
    setLatestJudge(null);
    setActiveSubId(null);
  }, [problem.id, problem.sampleCases]);

  const loadMyHistory = async () => {
    if (!currentUser) {
      setMyHistory([]);
      return;
    }
    setLoadingHistory(true);
    try {
      const subs = await fetchServerSubmissions({
        problemId: problem.id,
        userId: currentUser.uid,
        limit: 30,
      });
      setMyHistory(subs);
    } catch (err) {
      console.error('Failed to load problem submission history:', err);
    } finally {
      setLoadingHistory(false);
    }
  };

  useEffect(() => {
    if (leftTab === 'history') {
      void loadMyHistory();
    }
  }, [leftTab, currentUser, problem.id]);

  const activeLiveEvent = activeSubId ? liveJobs[activeSubId] : undefined;

  const handleCopy = async (text: string, idx: number) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedIdx(idx);
      setTimeout(() => setCopiedIdx(null), 1500);
    } catch {
      notify('Không thể sao chép vào bộ nhớ tạm.', 'error');
    }
  };

  const handleRunCustom = async () => {
    if (!code.trim()) {
      notify('Vui lòng nhập mã nguồn Python trước khi chạy thử.', 'error');
      return;
    }
    setConsoleTab('custom');
    setRunningCustom(true);
    setCustomResult(null);
    try {
      const res = await apiFetch('/api/run', {
        method: 'POST',
        body: JSON.stringify({
          code,
          input: customInput,
          timeLimitMs: problem.timeLimitMs,
          memoryLimitMb: problem.memoryLimitMb,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        notify(data.error || 'Không thể chạy thử mã nguồn.', 'error');
        return;
      }
      setCustomResult(data as RunResult);
    } catch {
      notify('Mất kết nối tới máy chấm bài.', 'error');
    } finally {
      setRunningCustom(false);
    }
  };

  const handleSubmit = async () => {
    if (!currentUser) {
      notify('Vui lòng đăng nhập tài khoản thành viên CLB để nộp bài chấm điểm.', 'info');
      onRequireLogin();
      return;
    }
    if (!code.trim()) {
      notify('Mã nguồn đang trống.', 'error');
      return;
    }

    const submissionId = `sub_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    setActiveSubId(submissionId);
    setConsoleTab('judge');
    setSubmitting(true);
    setLatestJudge(null);

    try {
      const res = await apiFetch('/api/judge/submit', {
        method: 'POST',
        body: JSON.stringify({
          submissionId,
          problemId: problem.id,
          problemTitle: problem.title,
          contestId: contestContext?.id || '',
          code,
          timeLimitMs: problem.timeLimitMs,
          memoryLimitMb: problem.memoryLimitMb,
          scoringMode: problem.scoringMode,
          maxScore: problem.maxScore,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (res.status === 401) {
          clearExpiredSession();
          notify('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.', 'error');
          onRequireLogin();
        } else {
          notify(data.error || 'Chấm bài thất bại.', 'error');
        }
        setSubmitting(false);
        return;
      }

      const rawTests = Array.isArray(data.testResults) ? data.testResults : [];
      const normalizedTests: TestCaseResult[] = rawTests.map(
        (tr: Record<string, unknown>, idx: number) => ({
          ordinal: Number(tr.ordinal ?? tr.index ?? idx + 1),
          status: (tr.status as Verdict) || 'WA',
          execTimeMs: Number(tr.execTimeMs) || 0,
          memoryKb: Number(tr.memoryKb) || 0,
          pointsEarned: Number(tr.pointsEarned ?? tr.points ?? 0),
          maxPoints: Number(tr.maxPoints) || 0,
          message: typeof tr.message === 'string' ? tr.message : '',
        }),
      );

      const verdict = {
        status: data.status as Verdict,
        score: Number(data.score) || 0,
        maxScore: Number(data.maxScore) || problem.maxScore,
        execTimeMs: Number(data.execTimeMs) || 0,
        memoryKb: Number(data.memoryKb) || 0,
        passedTests: Number(data.passedTests) || 0,
        totalTests: Number(data.totalTests) || 0,
        errorMessage: String(data.errorMessage || ''),
        testResults: normalizedTests,
      };

      setLatestJudge(verdict);
      if (data.stats) {
        updateStats(data.stats as PublicProfile);
      }

      onSubmissionComplete?.();
      if (leftTab === 'history') {
        void loadMyHistory();
      }

      if (verdict.status === 'AC') {
        notify(`Chúc mừng! Bài "${problem.title}" đạt AC (${verdict.score}/${verdict.maxScore} điểm).`, 'success');
      } else {
        notify(`Kết quả chấm: ${verdict.status} (${verdict.passedTests}/${verdict.totalTests} test).`, 'info');
      }
    } catch (err) {
      console.error('Submit error:', err);
      notify('Không thể kết nối tới máy chấm bài. Vui lòng thử lại.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const editorExtensions = useMemo(() => [python()], []);

  return (
    <div className="max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-5 space-y-4">
      {/* Contextual Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-[#0D1B3E] border border-[#D5E2F8] dark:border-[#1F356B] text-xs font-semibold text-[#0A1F44] dark:text-white hover:border-[#0066E6] transition-colors cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{contestContext ? contestContext.title : 'Danh sách bài'}</span>
          </button>
          <h1 className="font-display font-bold text-lg sm:text-xl text-[#0A1F44] dark:text-white truncate">
            {problem.title}
          </h1>
        </div>

        <div className="flex items-center gap-2 text-xs text-[#4A608A] dark:text-[#93ACD6] font-mono tabular-nums">
          <span className={`font-sans font-semibold ${DIFFICULTY_META[problem.difficulty].textClass}`}>
            {DIFFICULTY_META[problem.difficulty].label}
          </span>
          <span aria-hidden="true">·</span>
          <span>{problem.timeLimitMs}ms</span>
          <span aria-hidden="true">·</span>
          <span>{problem.memoryLimitMb}MB</span>
          <span aria-hidden="true">·</span>
          <span>
            {problem.scoringMode === 'weighted' ? 'Chấm theo trọng số' : 'All-or-Nothing'} ({problem.maxScore}đ)
          </span>
        </div>
      </div>

      {/* Split Coding Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left Column: Problem Statement & Submission History */}
        <div className="lg:col-span-5 bg-white dark:bg-[#0D1B3E] border border-[#D5E2F8] dark:border-[#1F356B] rounded-2xl overflow-hidden flex flex-col lg:max-h-[calc(100vh-140px)]">
          <div className="px-4 py-2.5 border-b border-[#D5E2F8] dark:border-[#1F356B] flex items-center gap-1 bg-[#F4F8FF] dark:bg-[#132550]/60">
            <button
              type="button"
              onClick={() => setLeftTab('statement')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                leftTab === 'statement'
                  ? 'bg-white dark:bg-[#0D1B3E] text-[#0033DD] dark:text-[#00BFFF] shadow-xs'
                  : 'text-[#4A608A] dark:text-[#93ACD6] hover:text-[#0A1F44] dark:hover:text-white'
              }`}
            >
              Đề bài
            </button>
            <button
              type="button"
              onClick={() => setLeftTab('history')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                leftTab === 'history'
                  ? 'bg-white dark:bg-[#0D1B3E] text-[#0033DD] dark:text-[#00BFFF] shadow-xs'
                  : 'text-[#4A608A] dark:text-[#93ACD6] hover:text-[#0A1F44] dark:hover:text-white'
              }`}
            >
              Bài nộp của tôi
            </button>
          </div>

          <div className="p-5 overflow-y-auto flex-1 space-y-5">
            {leftTab === 'statement' ? (
              <>
                <div className="text-xs text-[#4A608A] dark:text-[#93ACD6]">
                  Chủ đề: {problem.tags.join(' · ')}
                </div>
                <article className="tt-prose text-[15px]">
                  <ReactMarkdown
                    remarkPlugins={[remarkGfm, remarkMath]}
                    rehypePlugins={[rehypeKatex]}
                  >
                    {problem.statementMd}
                  </ReactMarkdown>
                </article>

                {/* Sample Test Cases */}
                {problem.sampleCases.length > 0 && (
                  <div className="space-y-3 pt-2 border-t border-[#D5E2F8] dark:border-[#1F356B]">
                    <h2 className="font-display font-bold text-base text-[#0A1F44] dark:text-white">
                      Ví dụ mẫu
                    </h2>
                    {problem.sampleCases.map((sc, idx) => (
                      <div
                        key={idx}
                        className="rounded-xl border border-[#D5E2F8] dark:border-[#1F356B] bg-[#F4F8FF] dark:bg-[#07122B] p-3.5 space-y-3"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold text-[#0033DD] dark:text-[#00BFFF]">
                            Ví dụ #{idx + 1}
                          </span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setCustomInput(sc.input);
                                setConsoleTab('custom');
                                notify(`Đã nạp Input ví dụ #${idx + 1} vào ô chạy thử.`, 'info');
                              }}
                              className="text-xs font-semibold text-[#0066E6] dark:text-[#00BFFF] hover:underline cursor-pointer"
                            >
                              Dùng chạy thử
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleCopy(sc.input, idx)}
                              className="inline-flex items-center gap-1 text-xs text-[#4A608A] dark:text-[#93ACD6] hover:text-[#0A1F44] dark:hover:text-white cursor-pointer"
                            >
                              {copiedIdx === idx ? (
                                <Check className="w-3.5 h-3.5 text-[#16A34A]" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                              <span>Chép</span>
                            </button>
                          </div>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <div className="text-[11px] font-semibold text-[#4A608A] dark:text-[#93ACD6] mb-1">
                              Input
                            </div>
                            <pre className="font-mono text-xs p-2.5 rounded-lg bg-white dark:bg-[#0D1B3E] border border-[#D5E2F8] dark:border-[#1F356B] overflow-x-auto whitespace-pre">
                              {sc.input}
                            </pre>
                          </div>
                          <div>
                            <div className="text-[11px] font-semibold text-[#4A608A] dark:text-[#93ACD6] mb-1">
                              Output
                            </div>
                            <pre className="font-mono text-xs p-2.5 rounded-lg bg-white dark:bg-[#0D1B3E] border border-[#D5E2F8] dark:border-[#1F356B] overflow-x-auto whitespace-pre">
                              {sc.output}
                            </pre>
                          </div>
                        </div>
                        {sc.explanation && (
                          <p className="text-xs text-[#4A608A] dark:text-[#93ACD6] leading-relaxed">
                            Giải thích: {sc.explanation}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </>
            ) : !currentUser ? (
              <div className="py-10 text-center space-y-3">
                <p className="text-sm text-[#4A608A] dark:text-[#93ACD6]">
                  Đăng nhập tài khoản thành viên CLB để xem lịch sử nộp bài của bạn.
                </p>
                <button
                  type="button"
                  onClick={onRequireLogin}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0033DD] text-white text-xs font-bold cursor-pointer"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>Đăng nhập ngay</span>
                </button>
              </div>
            ) : loadingHistory ? (
              <div className="py-8 text-center text-sm text-[#4A608A]">Đang tải lịch sử...</div>
            ) : myHistory.length === 0 ? (
              <div className="py-10 text-center text-sm text-[#4A608A] dark:text-[#93ACD6]">
                Bạn chưa nộp bài nào cho bài tập này.
              </div>
            ) : (
              <div className="space-y-2.5">
                {myHistory.map((sub) => (
                  <div
                    key={sub.id}
                    onClick={() => {
                      setLatestJudge({
                        status: sub.status,
                        score: sub.score,
                        maxScore: sub.maxScore,
                        execTimeMs: sub.execTimeMs,
                        memoryKb: sub.memoryKb,
                        passedTests: sub.passedTests,
                        totalTests: sub.totalTests,
                        errorMessage: sub.errorMessage,
                        testResults: sub.testResults,
                      });
                      setConsoleTab('judge');
                    }}
                    className="p-3 rounded-xl border border-[#D5E2F8] dark:border-[#1F356B] hover:border-[#0066E6] transition-colors cursor-pointer flex items-center justify-between gap-2"
                  >
                    <div className="space-y-1">
                      <VerdictBadge status={sub.status} />
                      <div className="text-[11px] font-mono text-[#4A608A] dark:text-[#93ACD6] tabular-nums">
                        {new Date(sub.createdAtMs || Date.now()).toLocaleString('vi-VN')}
                      </div>
                    </div>
                    <div className="text-right font-mono text-xs tabular-nums">
                      <div className="font-bold text-[#0A1F44] dark:text-white">
                        {sub.score}/{sub.maxScore} điểm
                      </div>
                      <div className="text-[#4A608A] dark:text-[#93ACD6]">
                        {sub.execTimeMs}ms · {(sub.memoryKb / 1024).toFixed(1)}MB
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Python CodeMirror Editor + Custom Run & Judge Result Panel */}
        <div className="lg:col-span-7 space-y-4">
          <div className="bg-white dark:bg-[#0D1B3E] border border-[#D5E2F8] dark:border-[#1F356B] rounded-2xl overflow-hidden">
            {/* Editor Toolbar */}
            <div className="px-4 py-2.5 border-b border-[#D5E2F8] dark:border-[#1F356B] bg-[#F4F8FF] dark:bg-[#132550]/60 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-mono font-semibold text-[#0A1F44] dark:text-white">
                <Terminal className="w-4 h-4 text-[#0066E6] dark:text-[#00BFFF]" />
                <span>Python 3.11</span>
                {currentUser && (
                  <span className="font-sans text-[11px] text-[#4A608A] dark:text-[#93ACD6]">
                    · {currentUser.displayName} ({currentUser.username})
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleCodeChange(initialTemplate)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold text-[#4A608A] dark:text-[#93ACD6] hover:text-[#0A1F44] dark:hover:text-white hover:bg-white dark:hover:bg-[#0D1B3E] transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{isContestMode || !problem.starterCode ? 'Xóa code' : 'Mã mẫu'}</span>
                </button>
                <button
                  type="button"
                  disabled={runningCustom || submitting}
                  onClick={() => void handleRunCustom()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-white dark:bg-[#0D1B3E] border border-[#D5E2F8] dark:border-[#1F356B] hover:border-[#0066E6] text-xs font-bold text-[#0A1F44] dark:text-white disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Play className="w-3.5 h-3.5 text-[#0066E6] dark:text-[#00BFFF]" />
                  <span>{runningCustom ? 'Đang chạy...' : 'Chạy thử'}</span>
                </button>
                <button
                  type="button"
                  disabled={submitting || runningCustom}
                  onClick={() => void handleSubmit()}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-[#0033DD] hover:bg-[#0066E6] text-white text-xs font-bold disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap shadow-xs"
                >
                  {submitting ? (
                    <TechTonicGearIcon spinning variant="white" className="w-3.5 h-3.5" />
                  ) : currentUser ? (
                    <Send className="w-3.5 h-3.5" />
                  ) : (
                    <LogIn className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {submitting ? 'Đang chấm...' : currentUser ? 'Nộp bài' : 'Đăng nhập để nộp'}
                  </span>
                </button>
              </div>
            </div>

            {/* CodeMirror 6 Editor */}
            <div className="text-[13.5px]">
              <CodeMirror
                value={code}
                height="390px"
                theme={theme === 'dark' ? oneDark : 'light'}
                extensions={editorExtensions}
                onChange={handleCodeChange}
                basicSetup={{
                  lineNumbers: true,
                  highlightActiveLineGutter: true,
                  foldGutter: true,
                  autocompletion: true,
                  bracketMatching: true,
                  indentOnInput: true,
                  tabSize: 4,
                }}
              />
            </div>
          </div>

          {/* Bottom Output & Judge Panel */}
          <div className="bg-white dark:bg-[#0D1B3E] border border-[#D5E2F8] dark:border-[#1F356B] rounded-2xl overflow-hidden">
            <div className="px-4 py-2 border-b border-[#D5E2F8] dark:border-[#1F356B] bg-[#F4F8FF] dark:bg-[#132550]/60 flex items-center justify-between">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setConsoleTab('custom')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    consoleTab === 'custom'
                      ? 'bg-white dark:bg-[#0D1B3E] text-[#0033DD] dark:text-[#00BFFF] shadow-xs'
                      : 'text-[#4A608A] dark:text-[#93ACD6]'
                  }`}
                >
                  Chạy thử (Custom Input)
                </button>
                <button
                  type="button"
                  onClick={() => setConsoleTab('judge')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    consoleTab === 'judge'
                      ? 'bg-white dark:bg-[#0D1B3E] text-[#0033DD] dark:text-[#00BFFF] shadow-xs'
                      : 'text-[#4A608A] dark:text-[#93ACD6]'
                  }`}
                >
                  Kết quả chấm bài
                </button>
              </div>
              {submitting && (
                <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#0066E6] dark:text-[#00BFFF]">
                  <TechTonicGearIcon spinning variant="cyan" className="w-4 h-4" />
                  <span>
                    {activeLiveEvent?.currentTest
                      ? `Đang chấm test #${activeLiveEvent.currentTest}/${activeLiveEvent.totalTests || '?'}...`
                      : 'Đang đưa vào hàng đợi chấm...'}
                  </span>
                </div>
              )}
            </div>

            <div className="p-4">
              {consoleTab === 'custom' ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-[#4A608A] dark:text-[#93ACD6] mb-1.5">
                      Dữ liệu đầu vào (Standard Input)
                    </label>
                    <textarea
                      rows={5}
                      value={customInput}
                      onChange={(e) => setCustomInput(e.target.value)}
                      placeholder="Nhập dữ liệu kiểm thử tại đây..."
                      className="w-full p-3 rounded-xl font-mono text-xs bg-[#F4F8FF] dark:bg-[#07122B] border border-[#D5E2F8] dark:border-[#1F356B] text-[#0A1F44] dark:text-white focus:outline-none focus:border-[#0066E6]"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="text-xs font-semibold text-[#4A608A] dark:text-[#93ACD6]">
                        Kết quả chạy thử
                      </span>
                      {customResult && (
                        <span className="font-mono text-[11px] text-[#4A608A] dark:text-[#93ACD6] tabular-nums">
                          {customResult.execTimeMs}ms · {(customResult.memoryKb / 1024).toFixed(1)}MB
                        </span>
                      )}
                    </div>
                    {runningCustom ? (
                      <div className="h-[116px] rounded-xl bg-[#F4F8FF] dark:bg-[#07122B] border border-[#D5E2F8] dark:border-[#1F356B] flex items-center justify-center gap-2 text-xs text-[#0066E6] dark:text-[#00BFFF]">
                        <TechTonicGearIcon spinning variant="cyan" className="w-5 h-5" />
                        <span>Đang thực thi Python trong sandbox...</span>
                      </div>
                    ) : customResult ? (
                      <div className="space-y-2">
                        <div className="flex items-center gap-2">
                          <VerdictBadge
                            status={customResult.status === 'AC' ? 'AC' : customResult.status}
                          />
                          {customResult.message && (
                            <span className="text-xs text-[#4A608A] dark:text-[#93ACD6]">
                              {customResult.message}
                            </span>
                          )}
                        </div>
                        <pre className="p-3 rounded-xl font-mono text-xs bg-[#081533] text-[#E8F0FF] overflow-x-auto max-h-36 whitespace-pre-wrap">
                          {customResult.stdout || '(Không có dữ liệu xuất ra stdout)'}
                        </pre>
                        {customResult.stderr && (
                          <pre className="p-2.5 rounded-xl font-mono text-xs bg-[#DC2626]/10 text-[#DC2626] dark:text-[#F87171] overflow-x-auto max-h-28 whitespace-pre-wrap">
                            {customResult.stderr}
                          </pre>
                        )}
                      </div>
                    ) : (
                      <div className="h-[116px] rounded-xl bg-[#F4F8FF] dark:bg-[#07122B] border border-[#D5E2F8] dark:border-[#1F356B] flex items-center justify-center text-xs text-[#4A608A] dark:text-[#93ACD6]">
                        Nhấn &ldquo;Chạy thử&rdquo; để xem đầu ra chương trình.
                      </div>
                    )}
                  </div>
                </div>
              ) : submitting ? (
                <div className="py-10 flex flex-col items-center justify-center gap-3 text-center">
                  <TechTonicGearIcon spinning variant="blue" className="w-11 h-11" />
                  <div className="font-display font-bold text-sm text-[#0A1F44] dark:text-white">
                    Máy chấm TechTonic đang chạy bộ test case...
                  </div>
                  <p className="text-xs text-[#4A608A] dark:text-[#93ACD6] font-mono tabular-nums">
                    {activeLiveEvent?.currentTest
                      ? `Đã hoàn thành test ${activeLiveEvent.currentTest} / ${activeLiveEvent.totalTests}`
                      : 'Đang kiểm tra cú pháp AST và khởi tạo tiến trình cô lập'}
                  </p>
                </div>
              ) : latestJudge ? (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#D5E2F8] dark:border-[#1F356B]">
                    <VerdictBadge status={latestJudge.status} showFullName />
                    <div className="flex items-center gap-4 font-mono text-xs tabular-nums">
                      <span>
                        Điểm:{' '}
                        <strong className="text-[#0033DD] dark:text-[#00BFFF]">
                          {latestJudge.score}/{latestJudge.maxScore}
                        </strong>
                      </span>
                      <span>
                        Test:{' '}
                        <strong>
                          {latestJudge.passedTests}/{latestJudge.totalTests}
                        </strong>
                      </span>
                      <span>{latestJudge.execTimeMs}ms</span>
                      <span>{(latestJudge.memoryKb / 1024).toFixed(1)}MB</span>
                    </div>
                  </div>

                  {latestJudge.errorMessage && (
                    <pre className="p-3 rounded-xl font-mono text-xs bg-[#DC2626]/10 text-[#DC2626] dark:text-[#F87171] overflow-x-auto whitespace-pre-wrap">
                      {latestJudge.errorMessage}
                    </pre>
                  )}

                  {latestJudge.testResults.length > 0 && (
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="border-b border-[#D5E2F8] dark:border-[#1F356B] text-[#4A608A] dark:text-[#93ACD6]">
                            <th className="py-2 px-2 text-left">Test</th>
                            <th className="py-2 px-2 text-left">Kết quả</th>
                            <th className="py-2 px-2 text-right">Thời gian</th>
                            <th className="py-2 px-2 text-right">Bộ nhớ</th>
                            <th className="py-2 px-2 text-right">Điểm</th>
                            <th className="py-2 px-2 text-left">Ghi chú</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#D5E2F8] dark:divide-[#1F356B] font-mono tabular-nums">
                          {latestJudge.testResults.map((tr) => (
                            <tr key={tr.ordinal}>
                              <td className="py-2 px-2 font-semibold">#{tr.ordinal}</td>
                              <td className="py-2 px-2">
                                <VerdictBadge status={tr.status} />
                              </td>
                              <td className="py-2 px-2 text-right">{tr.execTimeMs}ms</td>
                              <td className="py-2 px-2 text-right">
                                {(tr.memoryKb / 1024).toFixed(1)}MB
                              </td>
                              <td className="py-2 px-2 text-right">
                                {tr.pointsEarned}/{tr.maxPoints}
                              </td>
                              <td className="py-2 px-2 font-sans text-[#4A608A] dark:text-[#93ACD6]">
                                {tr.message || '—'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              ) : (
                <div className="py-8 text-center text-xs text-[#4A608A] dark:text-[#93ACD6]">
                  Nhấn &ldquo;Nộp bài&rdquo; để chấm tự động trên toàn bộ bộ test case ẩn của bài tập.
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
