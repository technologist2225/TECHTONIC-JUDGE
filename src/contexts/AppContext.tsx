import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import { auth, logOut, signInWithGoogle } from '../lib/firebase.ts';
import { seedInitialBankIfNeeded, syncUserProfile } from '../lib/firestoreService.ts';
import type { JudgeProgressEvent, PublicProfile, UserPrivate } from '../types/judge.ts';

export type ThemeMode = 'light' | 'dark';

export interface ToastItem {
  id: string;
  message: string;
  tone: 'info' | 'success' | 'error';
}

interface AppContextValue {
  authReady: boolean;
  firebaseUser: FirebaseUser | null;
  userPrivate: UserPrivate | null;
  publicProfile: PublicProfile | null;
  isStaff: boolean;
  isAdmin: boolean;
  theme: ThemeMode;
  toggleTheme: () => void;
  signIn: () => Promise<void>;
  signOutUser: () => Promise<void>;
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
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [userPrivate, setUserPrivate] = useState<UserPrivate | null>(null);
  const [publicProfile, setPublicProfile] = useState<PublicProfile | null>(null);
  const [liveJobs, setLiveJobs] = useState<Record<string, JudgeProgressEvent>>({});
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [catalogVersion, setCatalogVersion] = useState(0);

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

  const loadUser = useCallback(async (fbUser: FirebaseUser | null) => {
    setFirebaseUser(fbUser);
    if (!fbUser) {
      setUserPrivate(null);
      setPublicProfile(null);
      setAuthReady(true);
      return;
    }
    try {
      const synced = await syncUserProfile(fbUser);
      setUserPrivate(synced.userPrivate);
      setPublicProfile(synced.publicProfile);
      if (synced.userPrivate.role === 'admin' || synced.userPrivate.role === 'teacher') {
        const seeded = await seedInitialBankIfNeeded(fbUser.uid);
        if (seeded) {
          setCatalogVersion((v) => v + 1);
        }
      }
    } catch (err) {
      console.error('Failed to sync profile:', err);
    } finally {
      setAuthReady(true);
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      void loadUser(u);
    });
    return unsub;
  }, [loadUser]);

  const refreshProfile = useCallback(async () => {
    if (auth.currentUser) {
      await loadUser(auth.currentUser);
    }
  }, [loadUser]);

  const signIn = useCallback(async () => {
    try {
      await signInWithGoogle();
      notify('Đăng nhập tài khoản TechTonic thành công!', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Không thể đăng nhập.';
      if (!msg.includes('popup-closed-by-user')) {
        notify(`Đăng nhập thất bại: ${msg}`, 'error');
      }
    }
  }, [notify]);

  const signOutUser = useCallback(async () => {
    await logOut();
    notify('Đã đăng xuất khỏi TechTonic Judge.', 'info');
  }, [notify]);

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
        // On serverless deployments (e.g. Vercel without external Judge Engine), stop retrying after 2 failed attempts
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

  const isAdmin = userPrivate?.role === 'admin';
  const isStaff = userPrivate?.role === 'admin' || userPrivate?.role === 'teacher';

  return (
    <AppContext.Provider
      value={{
        authReady,
        firebaseUser,
        userPrivate,
        publicProfile,
        isStaff,
        isAdmin,
        theme,
        toggleTheme,
        signIn,
        signOutUser,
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
