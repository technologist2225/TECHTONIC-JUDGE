import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Code2,
  Copy,
  Download,
  Edit3,
  KeyRound,
  LogIn,
  Plus,
  RefreshCw,
  Save,
  Search,
  Shield,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext.tsx';
import { VerdictBadge } from '../components/TechTonicBrand.tsx';
import {
  deleteContestDoc,
  deleteProblemDoc,
  downloadCsvFile,
  listContests,
  listProblems,
  saveContest,
  saveProblem,
} from '../lib/catalogService.ts';
import {
  apiFetch,
  fetchAdminOverview,
  resetMemberPasswordApi,
  type AdminMemberOverview,
  type AdminSubmissionRecord,
} from '../lib/sessionAuth.ts';
import type {
  Contest,
  ContestMode,
  Difficulty,
  Problem,
  ScoringMode,
  TestCase,
} from '../types/judge.ts';

interface AdminPageProps {
  onDataChanged: () => void;
  onRequireLogin: () => void;
}

const CORE_EXAM_PROBLEMS = [
  { id: 'tt-ot-01-phan-loai-chuoi', short: 'Bài 1' },
  { id: 'tt-ot-02-ma-tran-so-nguyen-to', short: 'Bài 2' },
  { id: 'tt-ot-03-loc-danh-sach-chia-het', short: 'Bài 3' },
  { id: 'tt-ot-04-kiem-tra-xau-doi-xung', short: 'Bài 4' },
  { id: 'tt-ot-05-tach-diem-nhap-nhanh', short: 'Bài 5' },
] as const;

function slugify(str: string): string {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 64);
}

export function AdminPage({ onDataChanged, onRequireLogin }: AdminPageProps) {
  const { authReady, currentUser, isStaff, notify } = useApp();
  const [tab, setTab] = useState<'members' | 'submissions' | 'problems' | 'contests'>('members');

  const [members, setMembers] = useState<AdminMemberOverview[]>([]);
  const [submissions, setSubmissions] = useState<AdminSubmissionRecord[]>([]);
  const [problems, setProblems] = useState<Problem[]>([]);
  const [contests, setContests] = useState<Contest[]>([]);
  const [loading, setLoading] = useState(true);

  // Member table filters
  const [memberSearch, setMemberSearch] = useState('');
  const [classFilter, setClassFilter] = useState('ALL');
  const [subSearch, setSubSearch] = useState('');

  // Code inspector modal state
  const [inspectMember, setInspectMember] = useState<AdminMemberOverview | null>(null);
  const [inspectProblemFilter, setInspectProblemFilter] = useState<string>('ALL');
  const [selectedSub, setSelectedSub] = useState<AdminSubmissionRecord | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  // Member password reset modal
  const [resetTarget, setResetTarget] = useState<AdminMemberOverview | null>(null);
  const [newMemberPassword, setNewMemberPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);

  // Problem editor state
  const [editingProblem, setEditingProblem] = useState<Problem | null>(null);
  const [isNewProblem, setIsNewProblem] = useState(false);
  const [testCases, setTestCases] = useState<TestCase[]>([]);
  const [loadingTests, setLoadingTests] = useState(false);
  const [savingProblem, setSavingProblem] = useState(false);
  const [tagsInput, setTagsInput] = useState('');

  // Contest editor state
  const [editingContest, setEditingContest] = useState<Contest | null>(null);
  const [isNewContest, setIsNewContest] = useState(false);
  const [savingContest, setSavingContest] = useState(false);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [overview, p, c] = await Promise.all([
        fetchAdminOverview(),
        listProblems(true),
        listContests(true),
      ]);
      setMembers(overview.members);
      setSubmissions(overview.submissions);
      setProblems(p);
      setContests(c);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Không thể tải dữ liệu quản trị.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isStaff) {
      void loadAll();
    }
  }, [isStaff]);

  const classOptions = useMemo(() => {
    const set = new Set(members.map((m) => m.className));
    return Array.from(set).sort();
  }, [members]);

  const filteredMembers = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    return members.filter((m) => {
      if (classFilter !== 'ALL' && m.className !== classFilter) return false;
      if (!q) return true;
      return (
        m.displayName.toLowerCase().includes(q) ||
        m.username.toLowerCase().includes(q) ||
        m.className.toLowerCase().includes(q) ||
        String(m.stt) === q
      );
    });
  }, [members, memberSearch, classFilter]);

  const filteredSubmissions = useMemo(() => {
    const q = subSearch.trim().toLowerCase();
    if (!q) return submissions;
    return submissions.filter(
      (s) =>
        s.userDisplayName.toLowerCase().includes(q) ||
        s.userHandle.toLowerCase().includes(q) ||
        s.problemTitle.toLowerCase().includes(q) ||
        s.status.toLowerCase().includes(q),
    );
  }, [submissions, subSearch]);

  const memberSubsForInspector = useMemo(() => {
    if (!inspectMember) return [];
    return submissions.filter((s) => {
      if (s.userId !== inspectMember.uid) return false;
      if (inspectProblemFilter !== 'ALL' && s.problemId !== inspectProblemFilter) return false;
      return true;
    });
  }, [inspectMember, inspectProblemFilter, submissions]);

  const statsSummary = useMemo(() => {
    const activeMembers = members.filter((m) => m.totalSubmissions > 0).length;
    const totalAc = submissions.filter((s) => s.status === 'AC').length;
    return {
      totalMembers: members.length,
      activeMembers,
      totalSubmissions: submissions.length,
      totalAc,
    };
  }, [members, submissions]);

  if (!authReady) {
    return (
      <div className="max-w-[760px] mx-auto px-4 py-16 text-center text-sm text-[#4A608A] dark:text-[#93ACD6]">
        Đang khôi phục phiên quản trị...
      </div>
    );
  }

  if (!isStaff) {
    return (
      <div className="max-w-[760px] mx-auto px-4 py-16 text-center space-y-4">
        <Shield className="w-11 h-11 mx-auto text-[#DC2626]" />
        <h1 className="font-display font-bold text-xl text-[#0A1F44] dark:text-white">
          Khu vực dành riêng cho tài khoản ADMIN
        </h1>
        <p className="text-sm text-[#4A608A] dark:text-[#93ACD6]">
          Vui lòng đăng nhập bằng tài khoản Quản trị viên (ADMIN) để xem bảng điểm, mã nguồn của 20 thành viên và quản lý hệ thống.
        </p>
        <button
          type="button"
          onClick={onRequireLogin}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0033DD] hover:bg-[#0066E6] text-white text-sm font-bold cursor-pointer"
        >
          <LogIn className="w-4 h-4" />
          <span>Đăng nhập ADMIN</span>
        </button>
      </div>
    );
  }

  const openMemberCodeInspector = (member: AdminMemberOverview, problemId: string = 'ALL') => {
    setInspectMember(member);
    setInspectProblemFilter(problemId);
    const matching = submissions.filter(
      (s) => s.userId === member.uid && (problemId === 'ALL' || s.problemId === problemId),
    );
    setSelectedSub(matching[0] || null);
  };

  const handleCopyCode = async (codeText: string) => {
    try {
      await navigator.clipboard.writeText(codeText);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1600);
    } catch {
      notify('Không thể sao chép mã nguồn.', 'error');
    }
  };

  const handleResetMemberPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    setSavingPassword(true);
    try {
      await resetMemberPasswordApi(resetTarget.uid, newMemberPassword);
      notify(`Đã cập nhật mật khẩu mới cho ${resetTarget.displayName} (${resetTarget.username}).`, 'success');
      setResetTarget(null);
      setNewMemberPassword('');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Không thể đổi mật khẩu.', 'error');
    } finally {
      setSavingPassword(false);
    }
  };

  const handleExportMemberScoresCsv = () => {
    downloadCsvFile(
      `techtonic-bang-diem-thanh-vien-${new Date().toISOString().slice(0, 10)}.csv`,
      [
        'STT',
        'Họ và tên',
        'Lớp',
        'Tài khoản',
        ...CORE_EXAM_PROBLEMS.map((p) => p.short),
        'Số bài AC',
        'Tổng điểm',
        'Số lần nộp',
      ],
      filteredMembers.map((m) => [
        m.stt,
        m.displayName,
        m.className,
        m.username,
        ...CORE_EXAM_PROBLEMS.map((p) => m.bestScoreByProblem[p.id] ?? 0),
        m.solvedCount,
        m.totalScore,
        m.totalSubmissions,
      ]),
    );
    notify('Đã xuất bảng điểm 20 thành viên ra file CSV.', 'success');
  };

  const handleExportSubmissionsCsv = () => {
    downloadCsvFile(
      `techtonic-bai-nop-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Thời gian', 'Tài khoản', 'Họ tên', 'Lớp', 'Bài tập', 'Kết quả', 'Điểm', 'Tối đa', 'Thời gian (ms)', 'Bộ nhớ (KB)'],
      filteredSubmissions.map((s) => [
        new Date(s.createdAtMs || Date.now()).toLocaleString('vi-VN'),
        s.userHandle,
        s.userDisplayName,
        s.userClassName || '',
        s.problemTitle,
        s.status,
        s.score,
        s.maxScore,
        s.execTimeMs,
        s.memoryKb,
      ]),
    );
    notify('Đã xuất danh sách bài nộp ra file CSV.', 'success');
  };

  // === Problem CRUD + Test Case Upload ===
  const openNewProblem = () => {
    const id = `tt-${Date.now().toString(36)}`;
    setIsNewProblem(true);
    setTagsInput('Thuật toán, Python');
    setEditingProblem({
      id,
      slug: `bai-tap-${Date.now().toString(36)}`,
      title: '',
      statementMd: `Mô tả bài toán...\n\n## Dữ liệu vào (Input)\n- Dòng 1: ...\n\n## Dữ liệu ra (Output)\n- In ra kết quả.`,
      difficulty: 'easy',
      tags: ['Thuật toán', 'Python'],
      timeLimitMs: 1000,
      memoryLimitMb: 256,
      scoringMode: 'all_or_nothing',
      maxScore: 100,
      sampleCases: [{ input: '', output: '' }],
      starterCode: '',
      testCaseCount: 1,
      isPublished: true,
      authorId: currentUser?.uid || 'admin',
    });
    setTestCases([
      { ordinal: 1, input: '1 2\n', expectedOutput: '3\n', weight: 100, isSample: true },
    ]);
  };

  const openEditProblem = async (prob: Problem) => {
    setIsNewProblem(false);
    setEditingProblem({ ...prob });
    setTagsInput(prob.tags.join(', '));
    setLoadingTests(true);
    try {
      const res = await apiFetch(`/api/admin/problems/${encodeURIComponent(prob.id)}/test-cases`);
      if (res.ok) {
        const data = (await res.json()) as { testCases?: TestCase[] };
        setTestCases(data.testCases || []);
      } else {
        setTestCases([]);
      }
    } catch {
      setTestCases([]);
    } finally {
      setLoadingTests(false);
    }
  };

  const handleBulkUploadTests = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const pairs = new Map<string, { inText?: string; outText?: string }>();
    for (const file of Array.from(files)) {
      const lower = file.name.toLowerCase();
      const text = await file.text();
      const base = file.name.replace(/\.(in|inp|out|ans|txt)$/i, '');
      const entry = pairs.get(base) || {};
      if (/\.(in|inp)$/i.test(lower)) {
        entry.inText = text;
      } else if (/\.(out|ans)$/i.test(lower)) {
        entry.outText = text;
      }
      pairs.set(base, entry);
    }

    const added: TestCase[] = [];
    let nextOrd = testCases.length + 1;
    for (const [, pair] of Array.from(pairs.entries()).sort((a, b) => a[0].localeCompare(b[0]))) {
      if (pair.inText !== undefined && pair.outText !== undefined) {
        added.push({
          ordinal: nextOrd++,
          input: pair.inText,
          expectedOutput: pair.outText,
          weight: 20,
          isSample: false,
        });
      }
    }
    if (added.length === 0) {
      notify('Vui lòng chọn các cặp file trùng tên đuôi .in/.inp và .out/.ans.', 'error');
      return;
    }
    setTestCases((prev) => [...prev, ...added].slice(0, 50));
    notify(`Đã nạp ${added.length} test case từ file.`, 'success');
  };

  const handleSaveProblem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProblem || !currentUser) return;
    const cleanTitle = editingProblem.title.trim();
    const cleanSlug = slugify(editingProblem.slug || cleanTitle);
    if (cleanTitle.length < 2 || cleanSlug.length < 2) {
      notify('Tiêu đề và slug bài tập phải có ít nhất 2 ký tự.', 'error');
      return;
    }
    const parsedTags = tagsInput
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean)
      .slice(0, 10);

    setSavingProblem(true);
    try {
      const tcRes = await apiFetch(
        `/api/admin/problems/${encodeURIComponent(editingProblem.id)}/test-cases`,
        {
          method: 'PUT',
          body: JSON.stringify({ testCases }),
        },
      );
      if (!tcRes.ok) {
        const errData = await tcRes.json().catch(() => ({}));
        throw new Error(errData.error || 'Không thể lưu bộ test case lên máy chấm.');
      }

      try {
        await saveProblem(
          {
            ...editingProblem,
            title: cleanTitle,
            slug: cleanSlug,
            tags: parsedTags.length > 0 ? parsedTags : ['Python'],
            testCaseCount: testCases.length,
            authorId: isNewProblem ? currentUser.uid : editingProblem.authorId,
          },
          isNewProblem,
        );
      } catch {
        // Test cases already saved on judge server even if Firestore is offline
      }

      notify(`Đã lưu bài tập "${cleanTitle}" (${testCases.length} test case).`, 'success');
      setEditingProblem(null);
      await loadAll();
      onDataChanged();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Lỗi khi lưu bài tập.', 'error');
    } finally {
      setSavingProblem(false);
    }
  };

  const handleDeleteProblem = async (prob: Problem) => {
    try {
      await apiFetch(`/api/admin/problems/${encodeURIComponent(prob.id)}/test-cases`, {
        method: 'DELETE',
      });
      await deleteProblemDoc(prob.id).catch(() => {});
      notify(`Đã xóa bài tập "${prob.title}".`, 'info');
      await loadAll();
      onDataChanged();
    } catch {
      notify('Không thể xóa bài tập.', 'error');
    }
  };

  // === Contest CRUD ===
  const openNewContest = () => {
    const now = new Date();
    const later = new Date(now.getTime() + 3 * 60 * 60 * 1000);
    setIsNewContest(true);
    setEditingContest({
      id: `contest-${Date.now().toString(36)}`,
      slug: `contest-${Date.now().toString(36)}`,
      title: '',
      description: 'Kỳ thi lập trình Python của CLB TechTonic.',
      mode: 'ioi',
      startTime: now.toISOString().slice(0, 16),
      endTime: later.toISOString().slice(0, 16),
      problemRefs: problems.slice(0, 5).map((p, idx) => ({
        problemId: p.id,
        label: String.fromCharCode(65 + idx),
        maxPoints: p.maxScore,
      })),
      isPublished: true,
      createdBy: currentUser?.uid || 'admin',
    });
  };

  const handleSaveContest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingContest || !currentUser) return;
    const cleanTitle = editingContest.title.trim();
    const cleanSlug = slugify(editingContest.slug || cleanTitle);
    if (cleanTitle.length < 2 || cleanSlug.length < 2) {
      notify('Tên kỳ thi và slug không hợp lệ.', 'error');
      return;
    }

    setSavingContest(true);
    try {
      await saveContest(
        {
          ...editingContest,
          title: cleanTitle,
          slug: cleanSlug,
          startTime: new Date(editingContest.startTime).toISOString(),
          endTime: new Date(editingContest.endTime).toISOString(),
          createdBy: isNewContest ? currentUser.uid : editingContest.createdBy,
        },
        isNewContest,
      );
      notify(`Đã lưu kỳ thi "${cleanTitle}".`, 'success');
      setEditingContest(null);
      await loadAll();
      onDataChanged();
    } catch {
      notify('Không thể lưu kỳ thi.', 'error');
    } finally {
      setSavingContest(false);
    }
  };

  const handleDeleteContest = async (contest: Contest) => {
    try {
      await deleteContestDoc(contest.id);
      notify(`Đã xóa kỳ thi "${contest.title}".`, 'info');
      await loadAll();
      onDataChanged();
    } catch {
      notify('Không thể xóa kỳ thi.', 'error');
    }
  };

  return (
    <div className="max-w-[1360px] w-full mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="font-display font-bold text-2xl sm:text-3xl text-[#0A1F44] dark:text-white">
            Cổng Quản Trị ADMIN — TechTonic Judge
          </h1>
          <p className="text-sm text-[#4A608A] dark:text-[#93ACD6] mt-1">
            Theo dõi điểm chi tiết, xem trực tiếp mã nguồn Python của toàn bộ 20 thành viên CLB và quản lý đề thi.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 rounded-xl bg-white dark:bg-[#0D1B3E] border border-[#D5E2F8] dark:border-[#1F356B] overflow-x-auto">
            {(
              [
                ['members', `Điểm & Code (${members.length})`],
                ['submissions', `Bài nộp (${submissions.length})`],
                ['problems', `Bài tập (${problems.length})`],
                ['contests', `Contest (${contests.length})`],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  tab === id
                    ? 'bg-[#0033DD] text-white'
                    : 'text-[#4A608A] dark:text-[#93ACD6] hover:text-[#0A1F44] dark:hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => void loadAll()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white dark:bg-[#0D1B3E] border border-[#D5E2F8] dark:border-[#1F356B] text-xs font-semibold text-[#0A1F44] dark:text-white hover:border-[#0066E6] cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Làm mới</span>
          </button>
        </div>
      </div>

      {/* Overview Stats Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Tổng thành viên CLB', value: statsSummary.totalMembers, color: 'text-[#0A1F44] dark:text-white' },
          { label: 'Thành viên đã nộp bài', value: `${statsSummary.activeMembers}/${statsSummary.totalMembers}`, color: 'text-[#0033DD] dark:text-[#00BFFF]' },
          { label: 'Tổng lượt nộp bài', value: statsSummary.totalSubmissions, color: 'text-[#0066E6] dark:text-[#00BFFF]' },
          { label: 'Tổng lượt đạt AC', value: statsSummary.totalAc, color: 'text-[#16A34A] dark:text-[#4ADE80]' },
        ].map((item) => (
          <div
            key={item.label}
            className="bg-white dark:bg-[#0D1B3E] border border-[#D5E2F8] dark:border-[#1F356B] rounded-2xl p-4"
          >
            <div className="text-xs text-[#4A608A] dark:text-[#93ACD6]">{item.label}</div>
            <div className={`font-display font-extrabold text-2xl mt-1 font-mono tabular-nums ${item.color}`}>
              {item.value}
            </div>
          </div>
        ))}
      </div>

      {loading ? (
        <div className="p-10 text-center text-sm text-[#4A608A]">Đang tải dữ liệu quản trị...</div>
      ) : (
        <>
          {/* TAB 1: MEMBERS SCORES & CODE MATRIX */}
          {tab === 'members' && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-[#4A608A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={memberSearch}
                      onChange={(e) => setMemberSearch(e.target.value)}
                      placeholder="Tìm tên, mã tt01, lớp..."
                      className="pl-8 pr-3 py-2 rounded-xl bg-white dark:bg-[#0D1B3E] border border-[#D5E2F8] dark:border-[#1F356B] text-xs w-56 focus:outline-none focus:border-[#0066E6]"
                    />
                  </div>
                  <select
                    value={classFilter}
                    onChange={(e) => setClassFilter(e.target.value)}
                    aria-label="Lọc theo lớp"
                    className="px-3 py-2 rounded-xl bg-white dark:bg-[#0D1B3E] border border-[#D5E2F8] dark:border-[#1F356B] text-xs font-semibold"
                  >
                    <option value="ALL">Tất cả lớp ({members.length})</option>
                    {classOptions.map((cls) => (
                      <option key={cls} value={cls}>
                        Lớp {cls}
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  type="button"
                  onClick={handleExportMemberScoresCsv}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0033DD] hover:bg-[#0066E6] text-white text-xs font-bold cursor-pointer w-fit"
                >
                  <Download className="w-4 h-4" />
                  <span>Xuất bảng điểm CSV</span>
                </button>
              </div>

              <div className="bg-white dark:bg-[#0D1B3E] border border-[#D5E2F8] dark:border-[#1F356B] rounded-2xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-[#D5E2F8] dark:border-[#1F356B] bg-[#F4F8FF] dark:bg-[#132550]/60 text-xs font-semibold text-[#4A608A] dark:text-[#93ACD6]">
                        <th className="py-3 px-3 text-center w-12">STT</th>
                        <th className="py-3 px-3 text-left">Họ và tên</th>
                        <th className="py-3 px-3 text-left">Lớp</th>
                        <th className="py-3 px-3 text-left">Tài khoản</th>
                        {CORE_EXAM_PROBLEMS.map((p) => (
                          <th key={p.id} className="py-3 px-2 text-center whitespace-nowrap">
                            {p.short}
                          </th>
                        ))}
                        <th className="py-3 px-3 text-right">AC</th>
                        <th className="py-3 px-3 text-right">Tổng điểm</th>
                        <th className="py-3 px-3 text-right">Thao tác</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#D5E2F8] dark:divide-[#1F356B] tabular-nums">
                      {filteredMembers.map((m) => (
                        <tr key={m.uid} className="hover:bg-[#F4F8FF]/70 dark:hover:bg-[#132550]/50">
                          <td className="py-3 px-3 text-center font-mono text-xs text-[#4A608A] dark:text-[#93ACD6]">
                            {m.stt}
                          </td>
                          <td className="py-3 px-3">
                            <div className="font-semibold text-[#0A1F44] dark:text-white whitespace-nowrap">
                              {m.displayName}
                            </div>
                            <div className="text-[11px] font-mono text-[#4A608A] dark:text-[#93ACD6]">
                              {m.totalSubmissions > 0
                                ? `${m.totalSubmissions} lần nộp`
                                : 'Chưa nộp bài'}
                            </div>
                          </td>
                          <td className="py-3 px-3 font-mono text-xs text-[#4A608A] dark:text-[#93ACD6] whitespace-nowrap">
                            {m.className}
                          </td>
                          <td className="py-3 px-3 font-mono text-xs font-bold text-[#0033DD] dark:text-[#00BFFF]">
                            {m.username}
                          </td>
                          {CORE_EXAM_PROBLEMS.map((p) => {
                            const score = m.bestScoreByProblem[p.id];
                            const status = m.statusByProblem[p.id];
                            const hasAttempt = score !== undefined;
                            return (
                              <td key={p.id} className="py-3 px-2 text-center font-mono text-xs">
                                {hasAttempt ? (
                                  <button
                                    type="button"
                                    onClick={() => openMemberCodeInspector(m, p.id)}
                                    title={`Xem code ${p.short} của ${m.displayName}`}
                                    className={`px-2 py-1 rounded-lg font-bold cursor-pointer transition-colors ${
                                      status === 'AC'
                                        ? 'bg-[#16A34A]/12 text-[#16A34A] dark:text-[#4ADE80] hover:bg-[#16A34A]/20'
                                        : score > 0
                                          ? 'bg-[#D97706]/12 text-[#D97706] dark:text-[#FBBF24] hover:bg-[#D97706]/20'
                                          : 'bg-[#DC2626]/12 text-[#DC2626] dark:text-[#F87171] hover:bg-[#DC2626]/20'
                                    }`}
                                  >
                                    {score}
                                  </button>
                                ) : (
                                  <span className="text-[#4A608A]/40">—</span>
                                )}
                              </td>
                            );
                          })}
                          <td className="py-3 px-3 text-right font-mono text-xs font-bold text-[#16A34A] dark:text-[#4ADE80]">
                            {m.solvedCount}
                          </td>
                          <td className="py-3 px-3 text-right font-mono text-sm font-extrabold text-[#0033DD] dark:text-[#00BFFF]">
                            {m.totalScore}
                          </td>
                          <td className="py-3 px-3 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => openMemberCodeInspector(m, 'ALL')}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold bg-[#0033DD]/10 text-[#0033DD] dark:bg-[#00BFFF]/15 dark:text-[#00BFFF] hover:bg-[#0033DD] hover:text-white transition-colors cursor-pointer mr-1.5"
                            >
                              <Code2 className="w-3.5 h-3.5" />
                              <span>Xem code</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setResetTarget(m);
                                setNewMemberPassword('');
                              }}
                              title="Đổi mật khẩu thành viên"
                              className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-semibold text-[#4A608A] dark:text-[#93ACD6] hover:bg-[#F4F8FF] dark:hover:bg-[#132550] cursor-pointer"
                            >
                              <KeyRound className="w-3.5 h-3.5" />
                              <span>Đổi MK</span>
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: ALL SUBMISSIONS WITH DIRECT CODE VIEW */}
          {tab === 'submissions' && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#4A608A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={subSearch}
                    onChange={(e) => setSubSearch(e.target.value)}
                    placeholder="Lọc theo thành viên, bài tập, trạng thái..."
                    className="pl-8 pr-3 py-2 rounded-xl bg-white dark:bg-[#0D1B3E] border border-[#D5E2F8] dark:border-[#1F356B] text-xs w-64 focus:outline-none focus:border-[#0066E6]"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleExportSubmissionsCsv}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0033DD] hover:bg-[#0066E6] text-white text-xs font-bold cursor-pointer w-fit"
                >
                  <Download className="w-4 h-4" />
                  <span>Xuất bài nộp CSV</span>
                </button>
              </div>

              <div className="bg-white dark:bg-[#0D1B3E] border border-[#D5E2F8] dark:border-[#1F356B] rounded-2xl overflow-hidden">
                {filteredSubmissions.length === 0 ? (
                  <div className="p-10 text-center text-sm text-[#4A608A] dark:text-[#93ACD6]">
                    Chưa có bài nộp nào trong hệ thống.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-[#D5E2F8] dark:border-[#1F356B] bg-[#F4F8FF] dark:bg-[#132550]/60 text-xs font-semibold text-[#4A608A] dark:text-[#93ACD6]">
                          <th className="py-3 px-4 text-left">Thời gian</th>
                          <th className="py-3 px-4 text-left">Thành viên</th>
                          <th className="py-3 px-4 text-left">Bài tập</th>
                          <th className="py-3 px-4 text-left">Kết quả</th>
                          <th className="py-3 px-4 text-right">Điểm</th>
                          <th className="py-3 px-4 text-right">Mã nguồn</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#D5E2F8] dark:divide-[#1F356B]">
                        {filteredSubmissions.map((s) => (
                          <tr
                            key={s.id}
                            className="hover:bg-[#F4F8FF] dark:hover:bg-[#132550] transition-colors"
                          >
                            <td className="py-3 px-4 font-mono text-xs text-[#4A608A] dark:text-[#93ACD6] tabular-nums whitespace-nowrap">
                              {new Date(s.createdAtMs || Date.now()).toLocaleString('vi-VN')}
                            </td>
                            <td className="py-3 px-4">
                              <div className="font-semibold text-xs text-[#0A1F44] dark:text-white">
                                {s.userDisplayName}
                              </div>
                              <div className="font-mono text-[11px] text-[#4A608A] dark:text-[#93ACD6]">
                                {s.userHandle} {s.userClassName ? `· ${s.userClassName}` : ''}
                              </div>
                            </td>
                            <td className="py-3 px-4 font-medium text-xs">{s.problemTitle}</td>
                            <td className="py-3 px-4">
                              <VerdictBadge status={s.status} />
                            </td>
                            <td className="py-3 px-4 text-right font-mono text-xs font-bold tabular-nums">
                              {s.score}/{s.maxScore}
                            </td>
                            <td className="py-3 px-4 text-right">
                              <button
                                type="button"
                                onClick={() => {
                                  const matchMember =
                                    members.find((m) => m.uid === s.userId) || {
                                      stt: 0,
                                      uid: s.userId,
                                      username: s.userHandle,
                                      displayName: s.userDisplayName,
                                      className: s.userClassName || '',
                                      solvedCount: 0,
                                      totalScore: 0,
                                      totalSubmissions: 1,
                                      acSubmissions: s.status === 'AC' ? 1 : 0,
                                      lastSubmissionAtMs: s.createdAtMs || null,
                                      bestScoreByProblem: {},
                                      statusByProblem: {},
                                    };
                                  setInspectMember(matchMember);
                                  setInspectProblemFilter('ALL');
                                  setSelectedSub(s);
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold text-[#0033DD] dark:text-[#00BFFF] hover:bg-[#0033DD]/10 cursor-pointer"
                              >
                                <Code2 className="w-3.5 h-3.5" />
                                <span>Xem code</span>
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 3: PROBLEMS */}
          {tab === 'problems' && (
            <div className="space-y-4">
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={openNewProblem}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0033DD] hover:bg-[#0066E6] text-white text-xs font-bold cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Tạo bài tập mới</span>
                </button>
              </div>

              <div className="bg-white dark:bg-[#0D1B3E] border border-[#D5E2F8] dark:border-[#1F356B] rounded-2xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-[#D5E2F8] dark:border-[#1F356B] bg-[#F4F8FF] dark:bg-[#132550]/60 text-xs font-semibold text-[#4A608A] dark:text-[#93ACD6]">
                        <th className="py-3 px-4 text-left">Bài tập</th>
                        <th className="py-3 px-4 text-left">Chế độ điểm</th>
                        <th className="py-3 px-4 text-right">Giới hạn</th>
                        <th className="py-3 px-4 text-right">Số test</th>
                        <th className="py-3 px-4 text-left">Hiển thị</th>
                        <th className="py-3 px-4 text-right">Thao tác</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#D5E2F8] dark:divide-[#1F356B]">
                      {problems.map((p) => (
                        <tr key={p.id}>
                          <td className="py-3 px-4">
                            <div className="font-semibold text-[#0A1F44] dark:text-white">
                              {p.title}
                            </div>
                            <div className="font-mono text-xs text-[#4A608A] dark:text-[#93ACD6]">
                              {p.id}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-xs">
                            {p.scoringMode === 'weighted' ? 'Trọng số test' : 'All-or-Nothing'} ({p.maxScore}đ)
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">
                            {p.timeLimitMs}ms / {p.memoryLimitMb}MB
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">
                            {p.testCaseCount}
                          </td>
                          <td className="py-3 px-4 text-xs font-semibold">
                            {p.isPublished ? (
                              <span className="text-[#16A34A] dark:text-[#4ADE80]">Công khai</span>
                            ) : (
                              <span className="text-[#6B7280]">Nháp</span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => void openEditProblem(p)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-[#0066E6] dark:text-[#00BFFF] hover:bg-[#F4F8FF] dark:hover:bg-[#132550] cursor-pointer mr-1"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              <span>Sửa & Test</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteProblem(p)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-[#DC2626] hover:bg-[#DC2626]/10 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: CONTESTS */}
          {tab === 'contests' && (
            <div className="space-y-4">
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={openNewContest}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0033DD] hover:bg-[#0066E6] text-white text-xs font-bold cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Tạo kỳ thi mới</span>
                </button>
              </div>

              <div className="bg-white dark:bg-[#0D1B3E] border border-[#D5E2F8] dark:border-[#1F356B] rounded-2xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-[#D5E2F8] dark:border-[#1F356B] bg-[#F4F8FF] dark:bg-[#132550]/60 text-xs font-semibold text-[#4A608A] dark:text-[#93ACD6]">
                        <th className="py-3 px-4 text-left">Kỳ thi</th>
                        <th className="py-3 px-4 text-left">Thể thức</th>
                        <th className="py-3 px-4 text-left">Thời gian</th>
                        <th className="py-3 px-4 text-right">Số bài</th>
                        <th className="py-3 px-4 text-right">Thao tác</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#D5E2F8] dark:divide-[#1F356B]">
                      {contests.map((c) => (
                        <tr key={c.id}>
                          <td className="py-3 px-4 font-semibold text-[#0A1F44] dark:text-white">
                            {c.title}
                          </td>
                          <td className="py-3 px-4 font-mono text-xs uppercase font-bold text-[#0066E6] dark:text-[#00BFFF]">
                            {c.mode}
                          </td>
                          <td className="py-3 px-4 font-mono text-xs text-[#4A608A] dark:text-[#93ACD6] tabular-nums">
                            {new Date(c.startTime).toLocaleString('vi-VN')} →{' '}
                            {new Date(c.endTime).toLocaleString('vi-VN')}
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">
                            {c.problemRefs.length}
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => {
                                setIsNewContest(false);
                                setEditingContest({
                                  ...c,
                                  startTime: new Date(c.startTime).toISOString().slice(0, 16),
                                  endTime: new Date(c.endTime).toISOString().slice(0, 16),
                                });
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-[#0066E6] dark:text-[#00BFFF] hover:bg-[#F4F8FF] dark:hover:bg-[#132550] cursor-pointer mr-1"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              <span>Sửa</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteContest(c)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-[#DC2626] hover:bg-[#DC2626]/10 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* ADMIN MEMBER CODE & SUBMISSIONS INSPECTOR MODAL */}
      {inspectMember && (
        <div className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#0D1B3E] border border-[#D5E2F8] dark:border-[#1F356B] rounded-2xl max-w-5xl w-full max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-6 py-4 border-b border-[#D5E2F8] dark:border-[#1F356B] flex items-center justify-between gap-4">
              <div>
                <h2 className="font-display font-bold text-lg text-[#0A1F44] dark:text-white">
                  Bài nộp & Mã nguồn: {inspectMember.displayName}
                </h2>
                <div className="text-xs font-mono text-[#4A608A] dark:text-[#93ACD6]">
                  Tài khoản: {inspectMember.username} · Lớp {inspectMember.className} · Tổng điểm:{' '}
                  <strong className="text-[#0033DD] dark:text-[#00BFFF]">{inspectMember.totalScore}</strong>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setInspectMember(null);
                  setSelectedSub(null);
                }}
                aria-label="Đóng"
                className="w-8 h-8 rounded-lg inline-flex items-center justify-center hover:bg-[#F4F8FF] dark:hover:bg-[#132550] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 flex-1 min-h-0 overflow-hidden">
              {/* Left: Member's submissions list */}
              <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-[#D5E2F8] dark:border-[#1F356B] flex flex-col max-h-[32vh] lg:max-h-none overflow-hidden">
                <div className="p-3 border-b border-[#D5E2F8] dark:border-[#1F356B] bg-[#F4F8FF] dark:bg-[#132550]/60">
                  <select
                    value={inspectProblemFilter}
                    onChange={(e) => {
                      const nextPid = e.target.value;
                      setInspectProblemFilter(nextPid);
                      const matching = submissions.filter(
                        (s) =>
                          s.userId === inspectMember.uid &&
                          (nextPid === 'ALL' || s.problemId === nextPid),
                      );
                      setSelectedSub(matching[0] || null);
                    }}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#0D1B3E] border border-[#D5E2F8] dark:border-[#1F356B] text-xs font-semibold"
                  >
                    <option value="ALL">Tất cả bài tập</option>
                    {problems.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="overflow-y-auto divide-y divide-[#D5E2F8] dark:divide-[#1F356B] flex-1">
                  {memberSubsForInspector.length === 0 ? (
                    <div className="p-6 text-center text-xs text-[#4A608A] dark:text-[#93ACD6]">
                      Thành viên này chưa nộp bài nào khớp bộ lọc.
                    </div>
                  ) : (
                    memberSubsForInspector.map((sub) => {
                      const active = selectedSub?.id === sub.id;
                      return (
                        <button
                          key={sub.id}
                          type="button"
                          onClick={() => setSelectedSub(sub)}
                          className={`w-full p-3 text-left transition-colors cursor-pointer space-y-1 ${
                            active
                              ? 'bg-[#0033DD]/10 dark:bg-[#00BFFF]/15'
                              : 'hover:bg-[#F4F8FF] dark:hover:bg-[#132550]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <VerdictBadge status={sub.status} />
                            <span className="font-mono text-xs font-bold tabular-nums">
                              {sub.score}/{sub.maxScore}đ
                            </span>
                          </div>
                          <div className="text-xs font-semibold text-[#0A1F44] dark:text-white truncate">
                            {sub.problemTitle}
                          </div>
                          <div className="text-[11px] font-mono text-[#4A608A] dark:text-[#93ACD6] tabular-nums">
                            {new Date(sub.createdAtMs || Date.now()).toLocaleString('vi-VN')} ·{' '}
                            {sub.execTimeMs}ms
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Right: Full Python Source Code & Test Case Breakdown */}
              <div className="lg:col-span-8 p-5 overflow-y-auto space-y-4">
                {selectedSub ? (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h3 className="font-display font-bold text-base text-[#0A1F44] dark:text-white">
                          {selectedSub.problemTitle}
                        </h3>
                        <div className="text-xs font-mono text-[#4A608A] dark:text-[#93ACD6] tabular-nums">
                          {new Date(selectedSub.createdAtMs || Date.now()).toLocaleString('vi-VN')} ·{' '}
                          {selectedSub.passedTests}/{selectedSub.totalTests} test ·{' '}
                          {selectedSub.execTimeMs}ms · {(selectedSub.memoryKb / 1024).toFixed(1)}MB
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <VerdictBadge status={selectedSub.status} showFullName />
                        <button
                          type="button"
                          onClick={() => void handleCopyCode(selectedSub.code)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#F4F8FF] dark:bg-[#132550] border border-[#D5E2F8] dark:border-[#1F356B] text-xs font-semibold cursor-pointer"
                        >
                          {copiedCode ? (
                            <Check className="w-3.5 h-3.5 text-[#16A34A]" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          <span>{copiedCode ? 'Đã chép' : 'Chép code'}</span>
                        </button>
                      </div>
                    </div>

                    <pre className="p-4 rounded-xl bg-[#081533] text-[#E8F0FF] font-mono text-xs overflow-x-auto max-h-[340px] whitespace-pre leading-relaxed">
                      {selectedSub.code}
                    </pre>

                    {selectedSub.errorMessage && (
                      <pre className="p-3 rounded-xl font-mono text-xs bg-[#DC2626]/10 text-[#DC2626] dark:text-[#F87171] overflow-x-auto whitespace-pre-wrap">
                        {selectedSub.errorMessage}
                      </pre>
                    )}

                    {selectedSub.testResults.length > 0 && (
                      <div className="overflow-x-auto border border-[#D5E2F8] dark:border-[#1F356B] rounded-xl">
                        <table className="w-full text-xs">
                          <thead>
                            <tr className="border-b border-[#D5E2F8] dark:border-[#1F356B] bg-[#F4F8FF] dark:bg-[#132550]/60 text-[#4A608A] dark:text-[#93ACD6]">
                              <th className="py-2 px-3 text-left">Test</th>
                              <th className="py-2 px-3 text-left">Kết quả</th>
                              <th className="py-2 px-3 text-right">Thời gian</th>
                              <th className="py-2 px-3 text-right">Điểm</th>
                              <th className="py-2 px-3 text-left">Ghi chú</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#D5E2F8] dark:divide-[#1F356B] font-mono tabular-nums">
                            {selectedSub.testResults.map((tr) => (
                              <tr key={tr.ordinal}>
                                <td className="py-2 px-3 font-semibold">#{tr.ordinal}</td>
                                <td className="py-2 px-3">
                                  <VerdictBadge status={tr.status} />
                                </td>
                                <td className="py-2 px-3 text-right">{tr.execTimeMs}ms</td>
                                <td className="py-2 px-3 text-right">
                                  {tr.pointsEarned}/{tr.maxPoints}
                                </td>
                                <td className="py-2 px-3 font-sans text-[#4A608A] dark:text-[#93ACD6]">
                                  {tr.message || '—'}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="h-full min-h-[260px] flex items-center justify-center text-sm text-[#4A608A] dark:text-[#93ACD6]">
                    Chọn một lượt nộp bên trái để xem chi tiết mã nguồn Python và kết quả từng test case.
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* RESET MEMBER PASSWORD MODAL */}
      {resetTarget && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleResetMemberPassword}
            className="bg-white dark:bg-[#0D1B3E] border border-[#D5E2F8] dark:border-[#1F356B] rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display font-bold text-base text-[#0A1F44] dark:text-white">
                Đổi mật khẩu thành viên
              </h2>
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="w-8 h-8 rounded-lg inline-flex items-center justify-center hover:bg-[#F4F8FF] dark:hover:bg-[#132550] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="text-xs text-[#4A608A] dark:text-[#93ACD6]">
              Thành viên: <strong className="text-[#0A1F44] dark:text-white">{resetTarget.displayName}</strong>{' '}
              (<span className="font-mono">{resetTarget.username} · {resetTarget.className}</span>)
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Mật khẩu mới (tối thiểu 4 ký tự)</label>
              <input
                type="text"
                required
                minLength={4}
                maxLength={128}
                value={newMemberPassword}
                onChange={(e) => setNewMemberPassword(e.target.value)}
                placeholder="Nhập mật khẩu mới cho thành viên..."
                className="w-full px-3 py-2 rounded-xl bg-[#F4F8FF] dark:bg-[#07122B] border border-[#D5E2F8] dark:border-[#1F356B] text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-[#4A608A] cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={savingPassword}
                className="px-4 py-2 rounded-xl bg-[#0033DD] hover:bg-[#0066E6] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                {savingPassword ? 'Đang lưu...' : 'Lưu mật khẩu mới'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* PROBLEM + TEST CASE EDITOR MODAL */}
      {editingProblem && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveProblem}
            className="bg-white dark:bg-[#0D1B3E] border border-[#D5E2F8] dark:border-[#1F356B] rounded-2xl max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden shadow-2xl"
          >
            <div className="px-6 py-4 border-b border-[#D5E2F8] dark:border-[#1F356B] flex items-center justify-between">
              <h2 className="font-display font-bold text-lg text-[#0A1F44] dark:text-white">
                {isNewProblem ? 'Tạo bài tập Python mới' : `Chỉnh sửa: ${editingProblem.title}`}
              </h2>
              <button
                type="button"
                onClick={() => setEditingProblem(null)}
                className="w-8 h-8 rounded-lg inline-flex items-center justify-center hover:bg-[#F4F8FF] dark:hover:bg-[#132550] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-5 text-sm">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold mb-1">Tiêu đề bài tập</label>
                  <input
                    required
                    value={editingProblem.title}
                    onChange={(e) =>
                      setEditingProblem({
                        ...editingProblem,
                        title: e.target.value,
                        slug: isNewProblem ? slugify(e.target.value) : editingProblem.slug,
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl bg-[#F4F8FF] dark:bg-[#07122B] border border-[#D5E2F8] dark:border-[#1F356B]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Slug URL</label>
                  <input
                    required
                    value={editingProblem.slug}
                    onChange={(e) =>
                      setEditingProblem({ ...editingProblem, slug: slugify(e.target.value) })
                    }
                    className="w-full px-3 py-2 rounded-xl font-mono bg-[#F4F8FF] dark:bg-[#07122B] border border-[#D5E2F8] dark:border-[#1F356B]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Độ khó</label>
                  <select
                    value={editingProblem.difficulty}
                    onChange={(e) =>
                      setEditingProblem({
                        ...editingProblem,
                        difficulty: e.target.value as Difficulty,
                      })
                    }
                    className="w-full px-2.5 py-2 rounded-xl bg-[#F4F8FF] dark:bg-[#07122B] border border-[#D5E2F8] dark:border-[#1F356B] text-xs"
                  >
                    <option value="easy">Cơ bản</option>
                    <option value="medium">Trung bình</option>
                    <option value="hard">Nâng cao</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Time Limit (ms)</label>
                  <input
                    type="number"
                    min={200}
                    max={10000}
                    value={editingProblem.timeLimitMs}
                    onChange={(e) =>
                      setEditingProblem({
                        ...editingProblem,
                        timeLimitMs: Number(e.target.value) || 1000,
                      })
                    }
                    className="w-full px-2.5 py-2 rounded-xl font-mono bg-[#F4F8FF] dark:bg-[#07122B] border border-[#D5E2F8] dark:border-[#1F356B] text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Memory (MB)</label>
                  <input
                    type="number"
                    min={32}
                    max={1024}
                    value={editingProblem.memoryLimitMb}
                    onChange={(e) =>
                      setEditingProblem({
                        ...editingProblem,
                        memoryLimitMb: Number(e.target.value) || 256,
                      })
                    }
                    className="w-full px-2.5 py-2 rounded-xl font-mono bg-[#F4F8FF] dark:bg-[#07122B] border border-[#D5E2F8] dark:border-[#1F356B] text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Cách tính điểm</label>
                  <select
                    value={editingProblem.scoringMode}
                    onChange={(e) =>
                      setEditingProblem({
                        ...editingProblem,
                        scoringMode: e.target.value as ScoringMode,
                      })
                    }
                    className="w-full px-2.5 py-2 rounded-xl bg-[#F4F8FF] dark:bg-[#07122B] border border-[#D5E2F8] dark:border-[#1F356B] text-xs"
                  >
                    <option value="all_or_nothing">All-or-Nothing</option>
                    <option value="weighted">Theo trọng số test</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Điểm tối đa</label>
                  <input
                    type="number"
                    min={1}
                    max={1000}
                    value={editingProblem.maxScore}
                    onChange={(e) =>
                      setEditingProblem({
                        ...editingProblem,
                        maxScore: Number(e.target.value) || 100,
                      })
                    }
                    className="w-full px-2.5 py-2 rounded-xl font-mono bg-[#F4F8FF] dark:bg-[#07122B] border border-[#D5E2F8] dark:border-[#1F356B] text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-center">
                <div>
                  <label className="block text-xs font-semibold mb-1">
                    Thẻ chủ đề (ngăn cách bằng dấu phẩy)
                  </label>
                  <input
                    value={tagsInput}
                    onChange={(e) => setTagsInput(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-[#F4F8FF] dark:bg-[#07122B] border border-[#D5E2F8] dark:border-[#1F356B] text-xs"
                  />
                </div>
                <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer pt-4">
                  <input
                    type="checkbox"
                    checked={editingProblem.isPublished}
                    onChange={(e) =>
                      setEditingProblem({ ...editingProblem, isPublished: e.target.checked })
                    }
                  />
                  <span>Công khai bài tập cho thành viên CLB</span>
                </label>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">
                  Đề bài (hỗ trợ Markdown & công thức LaTeX như $a + b$)
                </label>
                <textarea
                  rows={6}
                  required
                  value={editingProblem.statementMd}
                  onChange={(e) =>
                    setEditingProblem({ ...editingProblem, statementMd: e.target.value })
                  }
                  className="w-full p-3 rounded-xl font-mono text-xs bg-[#F4F8FF] dark:bg-[#07122B] border border-[#D5E2F8] dark:border-[#1F356B]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">Mã nguồn mẫu khởi đầu</label>
                <textarea
                  rows={4}
                  value={editingProblem.starterCode}
                  onChange={(e) =>
                    setEditingProblem({ ...editingProblem, starterCode: e.target.value })
                  }
                  className="w-full p-3 rounded-xl font-mono text-xs bg-[#F4F8FF] dark:bg-[#07122B] border border-[#D5E2F8] dark:border-[#1F356B]"
                />
              </div>

              {/* Hidden Test Case Vault Section */}
              <div className="pt-4 border-t border-[#D5E2F8] dark:border-[#1F356B] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-display font-bold text-sm text-[#0A1F44] dark:text-white">
                      Bộ Test Case chấm tự động ({testCases.length})
                    </h3>
                    <p className="text-xs text-[#4A608A] dark:text-[#93ACD6]">
                      Lưu trữ bí mật trên server chấm bài, hỗ trợ tải hàng loạt cặp file .in / .out.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#F4F8FF] dark:bg-[#132550] border border-[#D5E2F8] dark:border-[#1F356B] text-xs font-semibold cursor-pointer">
                      <Upload className="w-3.5 h-3.5" />
                      <span>Tải file .in/.out</span>
                      <input
                        type="file"
                        multiple
                        accept=".in,.inp,.out,.ans,.txt"
                        className="hidden"
                        onChange={(e) => void handleBulkUploadTests(e.target.files)}
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        setTestCases((prev) => [
                          ...prev,
                          {
                            ordinal: prev.length + 1,
                            input: '',
                            expectedOutput: '',
                            weight: 20,
                            isSample: false,
                          },
                        ])
                      }
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#0033DD] text-white text-xs font-bold cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Thêm test</span>
                    </button>
                  </div>
                </div>

                {loadingTests ? (
                  <div className="text-xs text-[#4A608A]">Đang tải test case từ máy chấm...</div>
                ) : (
                  <div className="space-y-3">
                    {testCases.map((tc, idx) => (
                      <div
                        key={idx}
                        className="p-3 rounded-xl bg-[#F4F8FF] dark:bg-[#07122B] border border-[#D5E2F8] dark:border-[#1F356B] space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-mono font-bold">Test #{idx + 1}</span>
                          <div className="flex items-center gap-3">
                            <label className="inline-flex items-center gap-1">
                              <span>Trọng số:</span>
                              <input
                                type="number"
                                min={1}
                                max={1000}
                                value={tc.weight}
                                onChange={(e) =>
                                  setTestCases((prev) =>
                                    prev.map((item, i) =>
                                      i === idx
                                        ? { ...item, weight: Number(e.target.value) || 10 }
                                        : item,
                                    ),
                                  )
                                }
                                className="w-16 px-2 py-0.5 rounded bg-white dark:bg-[#0D1B3E] border border-[#D5E2F8] dark:border-[#1F356B] font-mono"
                              />
                            </label>
                            <label className="inline-flex items-center gap-1">
                              <input
                                type="checkbox"
                                checked={tc.isSample}
                                onChange={(e) =>
                                  setTestCases((prev) =>
                                    prev.map((item, i) =>
                                      i === idx ? { ...item, isSample: e.target.checked } : item,
                                    ),
                                  )
                                }
                              />
                              <span>Test mẫu</span>
                            </label>
                            <button
                              type="button"
                              onClick={() =>
                                setTestCases((prev) => prev.filter((_, i) => i !== idx))
                              }
                              className="text-[#DC2626] hover:underline cursor-pointer"
                            >
                              Xóa
                            </button>
                          </div>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <textarea
                            rows={2}
                            placeholder="Input..."
                            value={tc.input}
                            onChange={(e) =>
                              setTestCases((prev) =>
                                prev.map((item, i) =>
                                  i === idx ? { ...item, input: e.target.value } : item,
                                ),
                              )
                            }
                            className="p-2 rounded-lg font-mono text-xs bg-white dark:bg-[#0D1B3E] border border-[#D5E2F8] dark:border-[#1F356B]"
                          />
                          <textarea
                            rows={2}
                            placeholder="Expected Output..."
                            value={tc.expectedOutput}
                            onChange={(e) =>
                              setTestCases((prev) =>
                                prev.map((item, i) =>
                                  i === idx ? { ...item, expectedOutput: e.target.value } : item,
                                ),
                              )
                            }
                            className="p-2 rounded-lg font-mono text-xs bg-white dark:bg-[#0D1B3E] border border-[#D5E2F8] dark:border-[#1F356B]"
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="px-6 py-3.5 border-t border-[#D5E2F8] dark:border-[#1F356B] flex justify-end gap-2 bg-[#F4F8FF] dark:bg-[#132550]/60">
              <button
                type="button"
                onClick={() => setEditingProblem(null)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-[#4A608A] dark:text-[#93ACD6] cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={savingProblem}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-[#0033DD] hover:bg-[#0066E6] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{savingProblem ? 'Đang lưu...' : 'Lưu bài tập & Test'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* CONTEST EDITOR MODAL */}
      {editingContest && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveContest}
            className="bg-white dark:bg-[#0D1B3E] border border-[#D5E2F8] dark:border-[#1F356B] rounded-2xl max-w-2xl w-full max-h-[88vh] flex flex-col overflow-hidden shadow-2xl"
          >
            <div className="px-6 py-4 border-b border-[#D5E2F8] dark:border-[#1F356B] flex items-center justify-between">
              <h2 className="font-display font-bold text-lg text-[#0A1F44] dark:text-white">
                {isNewContest ? 'Tạo kỳ thi Contest mới' : `Chỉnh sửa: ${editingContest.title}`}
              </h2>
              <button
                type="button"
                onClick={() => setEditingContest(null)}
                className="w-8 h-8 rounded-lg inline-flex items-center justify-center hover:bg-[#F4F8FF] dark:hover:bg-[#132550] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-4 text-sm">
              <div>
                <label className="block text-xs font-semibold mb-1">Tên kỳ thi</label>
                <input
                  required
                  value={editingContest.title}
                  onChange={(e) =>
                    setEditingContest({
                      ...editingContest,
                      title: e.target.value,
                      slug: isNewContest ? slugify(e.target.value) : editingContest.slug,
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl bg-[#F4F8FF] dark:bg-[#07122B] border border-[#D5E2F8] dark:border-[#1F356B]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Mô tả kỳ thi</label>
                <textarea
                  rows={3}
                  value={editingContest.description}
                  onChange={(e) =>
                    setEditingContest({ ...editingContest, description: e.target.value })
                  }
                  className="w-full p-3 rounded-xl bg-[#F4F8FF] dark:bg-[#07122B] border border-[#D5E2F8] dark:border-[#1F356B] text-xs"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Thể thức</label>
                  <select
                    value={editingContest.mode}
                    onChange={(e) =>
                      setEditingContest({
                        ...editingContest,
                        mode: e.target.value as ContestMode,
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl bg-[#F4F8FF] dark:bg-[#07122B] border border-[#D5E2F8] dark:border-[#1F356B] text-xs"
                  >
                    <option value="icpc">ICPC (Số bài + Penalty)</option>
                    <option value="ioi">IOI (Tổng điểm)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Bắt đầu</label>
                  <input
                    type="datetime-local"
                    required
                    value={editingContest.startTime}
                    onChange={(e) =>
                      setEditingContest({ ...editingContest, startTime: e.target.value })
                    }
                    className="w-full px-2.5 py-2 rounded-xl font-mono bg-[#F4F8FF] dark:bg-[#07122B] border border-[#D5E2F8] dark:border-[#1F356B] text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Kết thúc</label>
                  <input
                    type="datetime-local"
                    required
                    value={editingContest.endTime}
                    onChange={(e) =>
                      setEditingContest({ ...editingContest, endTime: e.target.value })
                    }
                    className="w-full px-2.5 py-2 rounded-xl font-mono bg-[#F4F8FF] dark:bg-[#07122B] border border-[#D5E2F8] dark:border-[#1F356B] text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-2">
                  Chọn bài tập đưa vào kỳ thi
                </label>
                <div className="space-y-1.5 max-h-48 overflow-y-auto p-3 rounded-xl bg-[#F4F8FF] dark:bg-[#07122B] border border-[#D5E2F8] dark:border-[#1F356B]">
                  {problems.map((p) => {
                    const checked = editingContest.problemRefs.some((r) => r.problemId === p.id);
                    return (
                      <label key={p.id} className="flex items-center justify-between text-xs py-1 cursor-pointer">
                        <span className="inline-flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              const nextIds = e.target.checked
                                ? [...editingContest.problemRefs.map((r) => r.problemId), p.id]
                                : editingContest.problemRefs
                                    .filter((r) => r.problemId !== p.id)
                                    .map((r) => r.problemId);
                              setEditingContest({
                                ...editingContest,
                                problemRefs: nextIds.map((pid, idx) => {
                                  const match = problems.find((item) => item.id === pid);
                                  return {
                                    problemId: pid,
                                    label: String.fromCharCode(65 + idx),
                                    maxPoints: match?.maxScore || 100,
                                  };
                                }),
                              });
                            }}
                          />
                          <span className="font-medium">{p.title}</span>
                        </span>
                        <span className="font-mono text-[#4A608A] dark:text-[#93ACD6]">
                          {p.maxScore}đ
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="px-6 py-3.5 border-t border-[#D5E2F8] dark:border-[#1F356B] flex justify-end gap-2 bg-[#F4F8FF] dark:bg-[#132550]/60">
              <button
                type="button"
                onClick={() => setEditingContest(null)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-[#4A608A] dark:text-[#93ACD6] cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={savingContest}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-[#0033DD] hover:bg-[#0066E6] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{savingContest ? 'Đang lưu...' : 'Lưu kỳ thi'}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
