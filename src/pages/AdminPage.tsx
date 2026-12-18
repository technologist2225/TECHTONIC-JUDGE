import { useEffect, useState } from 'react';
import {
  Download,
  Edit3,
  Plus,
  Save,
  Shield,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext.tsx';
import { VerdictBadge } from '../components/TechTonicBrand.tsx';
import { authFetch } from '../lib/firebase.ts';
import {
  deleteContestDoc,
  deleteProblemDoc,
  downloadCsvFile,
  listAllUsersAdmin,
  listContests,
  listProblems,
  listSubmissions,
  saveContest,
  saveProblem,
  updateUserRoleAdmin,
} from '../lib/firestoreService.ts';
import type {
  Contest,
  ContestMode,
  Difficulty,
  Problem,
  ScoringMode,
  Submission,
  TestCase,
  UserPrivate,
  UserRole,
} from '../types/judge.ts';

interface AdminPageProps {
  onDataChanged: () => void;
}

function slugify(str: string): string {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 64);
}

export function AdminPage({ onDataChanged }: AdminPageProps) {
  const { firebaseUser, isStaff, isAdmin, notify } = useApp();
  const [tab, setTab] = useState<'problems' | 'contests' | 'submissions' | 'users'>('problems');

  const [problems, setProblems] = useState<Problem[]>([]);
  const [contests, setContests] = useState<Contest[]>([]);
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [users, setUsers] = useState<UserPrivate[]>([]);
  const [loading, setLoading] = useState(true);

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
      const [p, c, s, u] = await Promise.all([
        listProblems(true),
        listContests(true),
        listSubmissions({ limitCount: 150 }),
        listAllUsersAdmin(),
      ]);
      setProblems(p);
      setContests(c);
      setSubmissions(s);
      setUsers(u);
    } catch (err) {
      console.error('Admin load error:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isStaff) {
      void loadAll();
    }
  }, [isStaff]);

  if (!isStaff) {
    return (
      <div className="max-w-[800px] mx-auto px-4 py-16 text-center space-y-3">
        <Shield className="w-10 h-10 mx-auto text-[#DC2626]" />
        <h1 className="font-display font-bold text-xl text-[#0A1F44] dark:text-white">
          Khu vực dành riêng cho Giáo viên & Quản trị viên
        </h1>
        <p className="text-sm text-[#4A608A] dark:text-[#93ACD6]">
          Vui lòng đăng nhập bằng tài khoản được cấp quyền Giáo viên hoặc Admin của CLB TechTonic.
        </p>
      </div>
    );
  }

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
      starterCode: `import sys\n\ndef solve():\n    pass\n\nsolve()\n`,
      testCaseCount: 1,
      isPublished: true,
      authorId: firebaseUser?.uid || 'admin',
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
      const res = await authFetch(`/api/admin/problems/${encodeURIComponent(prob.id)}/test-cases`);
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
    if (!editingProblem || !firebaseUser) return;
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
      // 1. Save hidden test cases securely to backend vault
      const tcRes = await authFetch(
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

      // 2. Save problem metadata & statement to Firestore
      await saveProblem(
        {
          ...editingProblem,
          title: cleanTitle,
          slug: cleanSlug,
          tags: parsedTags.length > 0 ? parsedTags : ['Python'],
          testCaseCount: testCases.length,
          authorId: isNewProblem ? firebaseUser.uid : editingProblem.authorId,
        },
        isNewProblem,
      );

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
      await authFetch(`/api/admin/problems/${encodeURIComponent(prob.id)}/test-cases`, {
        method: 'DELETE',
      });
      await deleteProblemDoc(prob.id);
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
      mode: 'icpc',
      startTime: now.toISOString().slice(0, 16),
      endTime: later.toISOString().slice(0, 16),
      problemRefs: problems.slice(0, 3).map((p, idx) => ({
        problemId: p.id,
        label: String.fromCharCode(65 + idx),
        maxPoints: p.maxScore,
      })),
      isPublished: true,
      createdBy: firebaseUser?.uid || 'admin',
    });
  };

  const handleSaveContest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingContest || !firebaseUser) return;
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
          createdBy: isNewContest ? firebaseUser.uid : editingContest.createdBy,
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

  const handleExportSubmissionsCsv = () => {
    downloadCsvFile(
      `tech-tonic-bai-nop-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Thời gian', 'Handle', 'Họ tên', 'Bài tập', 'Kết quả', 'Điểm', 'Điểm tối đa', 'Thời gian (ms)', 'Bộ nhớ (KB)'],
      submissions.map((s) => [
        new Date(s.createdAtMs || Date.now()).toLocaleString('vi-VN'),
        s.userHandle,
        s.userDisplayName,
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

  const handleRoleChange = async (uid: string, role: UserRole) => {
    try {
      await updateUserRoleAdmin(uid, role);
      setUsers((prev) => prev.map((u) => (u.uid === uid ? { ...u, role } : u)));
      notify('Đã cập nhật phân quyền người dùng.', 'success');
    } catch {
      notify('Chỉ Quản trị viên (Admin) mới có thể thay đổi vai trò.', 'error');
    }
  };

  return (
    <div className="max-w-[1360px] w-full mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display font-bold text-2xl sm:text-3xl text-[#0A1F44] dark:text-white">
            Cổng Quản Trị TechTonic Judge
          </h1>
          <p className="text-sm text-[#4A608A] dark:text-[#93ACD6] mt-1">
            Quản lý kho bài tập, bộ test case chấm tự động, kỳ thi contest, bài nộp và phân quyền CLB.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-xl bg-white dark:bg-[#0D1B3E] border border-[#D5E2F8] dark:border-[#1F356B] overflow-x-auto">
          {(
            [
              ['problems', `Bài tập (${problems.length})`],
              ['contests', `Contest (${contests.length})`],
              ['submissions', `Bài nộp (${submissions.length})`],
              ['users', `Thành viên (${users.length})`],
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
      </div>

      {loading ? (
        <div className="p-10 text-center text-sm text-[#4A608A]">Đang tải dữ liệu quản trị...</div>
      ) : (
        <>
          {/* TAB 1: PROBLEMS */}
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

          {/* TAB 2: CONTESTS */}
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

          {/* TAB 3: SUBMISSIONS */}
          {tab === 'submissions' && (
            <div className="space-y-4">
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleExportSubmissionsCsv}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0033DD] hover:bg-[#0066E6] text-white text-xs font-bold cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>Xuất điểm CSV / Excel</span>
                </button>
              </div>
              <div className="bg-white dark:bg-[#0D1B3E] border border-[#D5E2F8] dark:border-[#1F356B] rounded-2xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-[#D5E2F8] dark:border-[#1F356B] bg-[#F4F8FF] dark:bg-[#132550]/60 text-xs font-semibold text-[#4A608A] dark:text-[#93ACD6]">
                        <th className="py-3 px-4 text-left">Thời gian</th>
                        <th className="py-3 px-4 text-left">Thành viên</th>
                        <th className="py-3 px-4 text-left">Bài tập</th>
                        <th className="py-3 px-4 text-left">Trạng thái</th>
                        <th className="py-3 px-4 text-right">Điểm</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#D5E2F8] dark:divide-[#1F356B]">
                      {submissions.map((s) => (
                        <tr key={s.id}>
                          <td className="py-3 px-4 font-mono text-xs text-[#4A608A] dark:text-[#93ACD6] tabular-nums">
                            {new Date(s.createdAtMs || Date.now()).toLocaleString('vi-VN')}
                          </td>
                          <td className="py-3 px-4 font-mono text-xs">
                            @{s.userHandle} ({s.userDisplayName})
                          </td>
                          <td className="py-3 px-4 font-medium">{s.problemTitle}</td>
                          <td className="py-3 px-4">
                            <VerdictBadge status={s.status} />
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-xs font-bold tabular-nums">
                            {s.score}/{s.maxScore}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: USERS */}
          {tab === 'users' && (
            <div className="bg-white dark:bg-[#0D1B3E] border border-[#D5E2F8] dark:border-[#1F356B] rounded-2xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-[#D5E2F8] dark:border-[#1F356B] bg-[#F4F8FF] dark:bg-[#132550]/60 text-xs font-semibold text-[#4A608A] dark:text-[#93ACD6]">
                      <th className="py-3 px-4 text-left">Thành viên</th>
                      <th className="py-3 px-4 text-left">Email</th>
                      <th className="py-3 px-4 text-left">Vai trò</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#D5E2F8] dark:divide-[#1F356B]">
                    {users.map((u) => (
                      <tr key={u.uid}>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-[#0A1F44] dark:text-white">
                            {u.displayName}
                          </div>
                          <div className="font-mono text-xs text-[#4A608A] dark:text-[#93ACD6]">
                            @{u.handle}
                          </div>
                        </td>
                        <td className="py-3 px-4 font-mono text-xs">{u.email}</td>
                        <td className="py-3 px-4">
                          {isAdmin ? (
                            <select
                              value={u.role}
                              onChange={(e) => void handleRoleChange(u.uid, e.target.value as UserRole)}
                              className="px-2.5 py-1.5 rounded-lg bg-[#F4F8FF] dark:bg-[#07122B] border border-[#D5E2F8] dark:border-[#1F356B] text-xs font-semibold"
                            >
                              <option value="member">Thành viên</option>
                              <option value="teacher">Giáo viên</option>
                              <option value="admin">Quản trị viên</option>
                            </select>
                          ) : (
                            <span className="text-xs font-semibold capitalize">{u.role}</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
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
