import { useCallback, useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { Footer } from './components/Footer.tsx';
import { Navbar, type NavRoute } from './components/Navbar.tsx';
import { AppProvider, useApp } from './contexts/AppContext.tsx';
import { listContests, listProblems } from './lib/catalogService.ts';
import { AdminPage } from './pages/AdminPage.tsx';
import { ContestDetailPage, ContestsPage } from './pages/ContestsPage.tsx';
import { HomePage } from './pages/HomePage.tsx';
import { LeaderboardPage } from './pages/LeaderboardPage.tsx';
import { LoginPage } from './pages/LoginPage.tsx';
import { ProblemWorkspacePage } from './pages/ProblemWorkspacePage.tsx';
import { ProblemsPage } from './pages/ProblemsPage.tsx';
import { ProfilePage } from './pages/ProfileAndAuthPages.tsx';
import { SubmissionsPage } from './pages/SubmissionsPage.tsx';
import type { Contest, Problem } from './types/judge.ts';

function ToastContainer() {
  const { toasts, dismissToast } = useApp();
  if (toasts.length === 0) return null;
  return (
    <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-[calc(100vw-2rem)]">
      {toasts.map((t) => (
        <div
          key={t.id}
          role="status"
          className={`flex items-start justify-between gap-3 px-4 py-3 rounded-xl shadow-lg text-xs font-semibold border ${
            t.tone === 'success'
              ? 'bg-[#16A34A] text-white border-[#15803D]'
              : t.tone === 'error'
                ? 'bg-[#DC2626] text-white border-[#B91C1C]'
                : 'bg-[#0A1F44] text-white border-[#1F356B]'
          }`}
        >
          <span className="leading-relaxed">{t.message}</span>
          <button
            type="button"
            onClick={() => dismissToast(t.id)}
            aria-label="Đóng thông báo"
            className="opacity-80 hover:opacity-100 cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}

function JudgeShell() {
  const { publicProfile, isStaff, catalogVersion } = useApp();
  const [route, setRoute] = useState<NavRoute>('home');
  const [returnRoute, setReturnRoute] = useState<NavRoute>('problems');
  const [problems, setProblems] = useState<Problem[]>([]);
  const [contests, setContests] = useState<Contest[]>([]);
  const [loadingCatalog, setLoadingCatalog] = useState(true);

  const [activeProblem, setActiveProblem] = useState<Problem | null>(null);
  const [activeContest, setActiveContest] = useState<Contest | null>(null);
  const [workspaceContest, setWorkspaceContest] = useState<Contest | null>(null);

  const fetchCatalog = useCallback(async () => {
    setLoadingCatalog(true);
    try {
      const [probs, conts] = await Promise.all([
        listProblems(isStaff),
        listContests(isStaff),
      ]);
      setProblems(probs);
      setContests(conts);
    } catch (err) {
      console.error('Failed to load catalog:', err);
    } finally {
      setLoadingCatalog(false);
    }
  }, [isStaff]);

  useEffect(() => {
    void fetchCatalog();
  }, [fetchCatalog, catalogVersion]);

  const solvedIds = useMemo(
    () => new Set(publicProfile?.solvedProblemIds || []),
    [publicProfile?.solvedProblemIds],
  );

  const navigate = (next: NavRoute) => {
    if (next === 'auth' && route !== 'auth') {
      setReturnRoute(route);
    }
    setRoute(next);
    if (next !== 'problem-detail' && next !== 'auth') {
      setWorkspaceContest(null);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openProblem = (prob: Problem, contestCtx: Contest | null = null) => {
    setActiveProblem(prob);
    setWorkspaceContest(contestCtx);
    setRoute('problem-detail');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openContest = (contest: Contest) => {
    setActiveContest(contest);
    setRoute('contest-detail');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const requireLogin = () => {
    setReturnRoute(route);
    setRoute('auth');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F4F8FF] dark:bg-[#07122B] text-[#0A1F44] dark:text-[#EDF3FF] transition-colors">
      <Navbar currentRoute={route} onNavigate={navigate} />

      <main className="flex-1 flex flex-col">
        {route === 'home' && (
          <HomePage
            problems={problems}
            contests={contests}
            solvedIds={solvedIds}
            onNavigate={navigate}
            onOpenProblem={(p) => openProblem(p, null)}
            onOpenContest={openContest}
          />
        )}

        {route === 'auth' && (
          <LoginPage
            onSuccess={(loggedInAsAdmin) => {
              if (loggedInAsAdmin) {
                navigate('admin');
              } else if (returnRoute === 'problem-detail' && activeProblem) {
                setRoute('problem-detail');
              } else if (returnRoute === 'contest-detail' && activeContest) {
                setRoute('contest-detail');
              } else {
                navigate('contests');
              }
            }}
          />
        )}

        {route === 'problems' && (
          <ProblemsPage
            problems={problems}
            solvedIds={solvedIds}
            loading={loadingCatalog}
            onSelectProblem={(p) => openProblem(p, null)}
          />
        )}

        {route === 'problem-detail' && activeProblem && (
          <ProblemWorkspacePage
            problem={activeProblem}
            contestContext={workspaceContest}
            onRequireLogin={requireLogin}
            onBack={() => {
              if (workspaceContest) {
                setActiveContest(workspaceContest);
                setRoute('contest-detail');
              } else {
                navigate('problems');
              }
            }}
          />
        )}

        {route === 'contests' && (
          <ContestsPage
            contests={contests}
            loading={loadingCatalog}
            onSelectContest={openContest}
          />
        )}

        {route === 'contest-detail' && activeContest && (
          <ContestDetailPage
            contest={activeContest}
            allProblems={problems}
            onRequireLogin={requireLogin}
            onBack={() => navigate('contests')}
            onOpenContestProblem={(p, c) => openProblem(p, c)}
          />
        )}

        {route === 'submissions' && <SubmissionsPage />}

        {route === 'leaderboard' && <LeaderboardPage />}

        {route === 'profile' && <ProfilePage onRequireLogin={requireLogin} />}

        {route === 'admin' && (
          <AdminPage
            onRequireLogin={requireLogin}
            onDataChanged={() => void fetchCatalog()}
          />
        )}
      </main>

      <Footer onNavigate={navigate} />
      <ToastContainer />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppProvider>
        <JudgeShell />
      </AppProvider>
    </ErrorBoundary>
  );
}
