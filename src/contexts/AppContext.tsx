import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  clearSessionToken,
  fetchAuthStatus,
  fetchCurrentSession,
  loginWithAccount,
  setupInitialAdmin,
  type AuthStatusResponse,
  type RosterAccount,
} from '../lib/sessionAuth.ts';
import type { JudgeProgressEvent, PublicProfile } from '../types/judge.ts';

export type ThemeMode = 'light' | 'dark';

export interface ToastItem {
  id: string;
  message: string;
  tone: 'info' | 'success' | 'error';
}

interface AppContextValue {
  authReady: boolean;
  authStatus: AuthStatusResponse | null;
  refreshAuthStatus: () => Promise<void>;
  currentUser: RosterAccount | null;
  publicProfile: PublicProfile | null;
  isStaff: boolean;
  isAdmin: boolean;
  theme: ThemeMode;
  toggleTheme: () => void;
  login: (username: string, password: string) => Promise<RosterAccount>;
  setupAdmin: (password: string) => Promise<RosterAccount>;
  logout: () => void;
  updateStats: (stats: PublicProfile | null) => void;
  refreshProfile: () => Promise<void>;
  liveJobs: Record<string, JudgeProgressEvent>;
  toasts: ToastItem[];
  notify: (message: string, tone?: 'info' | 'success' | 'error') => void;
  dismissToast: (id: string) => void;
  catalogVersion: number;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [authStatus, setAuthStatus] = useState<AuthStatusResponse | null>(null);
  const [currentUser, setCurrentUser] = useState<RosterAccount | null>(null);
  const [publicProfile, setPublicProfile] = useState<PublicProfile | null>(null);
  const [liveJobs, setLiveJobs] = useState<Record<string, JudgeProgressEvent>>({});
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [catalogVersion] = useState(0);

  const [theme, setTheme] = useState<ThemeMode>(() => {
    try {
      const saved = localStorage.getItem('tt-judge-theme');
      if (saved === 'dark' || saved === 'light') return saved;
    } catch {
      // Ignore storage access failure
    }
    return 'light';
  });

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem('tt-judge-theme', theme);
    } catch {
      // Ignore storage access failure
    }
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
  }, []);

  const notify = useCallback((message: string, tone: 'info' | 'success' | 'error' = 'info') => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { id, message, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const refreshAuthStatus = useCallback(async () => {
    try {
      const status = await fetchAuthStatus();
      setAuthStatus(status);
    } catch {
      // Ignore transient network errors
    } finally {
      setAuthReady(true);
    }
  }, []);

  useEffect(() => {
    void refreshAuthStatus();
  }, [refreshAuthStatus]);

  const login = useCallback(async (username: string, password: string): Promise<RosterAccount> => {
    const { user, stats } = await loginWithAccount(username, password);
    setCurrentUser(user);
    setPublicProfile(
      stats || {
        uid: user.uid,
        displayName: user.displayName,
        handle: user.username,
        role: user.role,
        solvedCount: 0,
        totalSubmissions: 0,
        acSubmissions: 0,
        totalScore: 0,
        solvedProblemIds: [],
      },
    );
    return user;
  }, []);

  const setupAdmin = useCallback(async (password: string): Promise<RosterAccount> => {
    const { user, stats } = await setupInitialAdmin(password);
    setCurrentUser(user);
    setPublicProfile(
      stats || {
        uid: user.uid,
        displayName: user.displayName,
        handle: user.username,
        role: user.role,
        solvedCount: 0,
        totalSubmissions: 0,
        acSubmissions: 0,
        totalScore: 0,
        solvedProblemIds: [],
      },
    );
    await refreshAuthStatus();
    return user;
  }, [refreshAuthStatus]);

  const logout = useCallback(() => {
    clearSessionToken();
    setCurrentUser(null);
    setPublicProfile(null);
    notify('Đã đăng xuất khỏi phiên làm việc.', 'info');
  }, [notify]);

  const updateStats = useCallback((stats: PublicProfile | null) => {
    if (stats) {
      setPublicProfile(stats);
    }
  }, []);

  const refreshProfile = useCallback(async () => {
    const res = await fetchCurrentSession();
    if (!res) return;
    setCurrentUser(res.user);
    if (res.stats) setPublicProfile(res.stats);
  }, []);

  // Real-time WebSocket connection for live Judge Queue updates
  const wsRef = useRef<WebSocket | null>(null);
  useEffect(() => {
    let closed = false;
    let openedOnce = false;
    let failedAttempts = 0;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const resolveWsUrl = () => {
      const apiBase = ((import.meta.env.VITE_JUDGE_API_URL as string | undefined) || '').trim();
      if (apiBase) {
        try {
          const parsed = new URL(apiBase);
          const wsProto = parsed.protocol === 'https:' ? 'wss:' : 'ws:';
          return `${wsProto}//${parsed.host}/ws`;
        } catch {
          // Fallback to same-origin below
        }
      }
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      return `${protocol}//${window.location.host}/ws`;
    };

    const connect = () => {
      if (closed) return;
      const ws = new WebSocket(resolveWsUrl());
      wsRef.current = ws;

      ws.onopen = () => {
        openedOnce = true;
        failedAttempts = 0;
      };

      ws.onmessage = (evt) => {
        try {
          const payload = JSON.parse(evt.data) as JudgeProgressEvent;
          if (payload && payload.submissionId) {
            setLiveJobs((prev) => ({
              ...prev,
              [payload.submissionId]: payload,
            }));
          }
        } catch {
          // Ignore malformed frame
        }
      };

      ws.onclose = () => {
        if (closed) return;
        failedAttempts += 1;
        if (!openedOnce && failedAttempts >= 2) {
          return;
        }
        reconnectTimer = setTimeout(connect, Math.min(10000, 2500 * failedAttempts));
      };
    };

    connect();
    return () => {
      closed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
  }, []);

  const isAdmin = currentUser?.role === 'admin';
  const isStaff = currentUser?.role === 'admin' || currentUser?.role === 'teacher';

  return (
    <AppContext.Provider
      value={{
        authReady,
        authStatus,
        refreshAuthStatus,
        currentUser,
        publicProfile,
        isStaff,
        isAdmin,
        theme,
        toggleTheme,
        login,
        setupAdmin,
        logout,
        updateStats,
        refreshProfile,
        liveJobs,
        toasts,
        notify,
        dismissToast,
        catalogVersion,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
