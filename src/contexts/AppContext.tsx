import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import { auth } from '../lib/firebase.ts';
import { seedInitialBankIfNeeded, syncUserProfile } from '../lib/firestoreService.ts';
import { getOrCreateGuestProfile, updateGuestProfile } from '../lib/localJudgeStore.ts';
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
  publicProfile: PublicProfile;
  isStaff: boolean;
  isAdmin: boolean;
  theme: ThemeMode;
  toggleTheme: () => void;
  updateLocalProfile: (displayName: string, handle?: string) => PublicProfile;
  syncLocalProfile: (profile: PublicProfile) => void;
  refreshProfile: () => Promise<void>;
  liveJobs: Record<string, JudgeProgressEvent>;
  toasts: ToastItem[];
  notify: (message: string, tone?: 'info' | 'success' | 'error') => void;
  dismissToast: (id: string) => void;
  catalogVersion: number;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [authReady, setAuthReady] = useState(true);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [userPrivate, setUserPrivate] = useState<UserPrivate | null>(null);
  const [remoteProfile, setRemoteProfile] = useState<PublicProfile | null>(null);
  const [guestProfile, setGuestProfile] = useState<PublicProfile>(() => getOrCreateGuestProfile());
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

  const loadRemoteUser = useCallback(async (fbUser: FirebaseUser | null) => {
    setFirebaseUser(fbUser);
    if (!fbUser) {
      setUserPrivate(null);
      setRemoteProfile(null);
      setAuthReady(true);
      return;
    }
    try {
      const synced = await syncUserProfile(fbUser);
      setUserPrivate(synced.userPrivate);
      setRemoteProfile(synced.publicProfile);
      if (synced.userPrivate.role === 'admin' || synced.userPrivate.role === 'teacher') {
        const seeded = await seedInitialBankIfNeeded(fbUser.uid);
        if (seeded) {
          setCatalogVersion((v) => v + 1);
        }
      }
    } catch {
      // Gracefully stay in local guest mode if Firebase is unavailable
      setUserPrivate(null);
      setRemoteProfile(null);
    } finally {
      setAuthReady(true);
    }
  }, []);

  useEffect(() => {
    try {
      const unsub = onAuthStateChanged(auth, (u) => {
        void loadRemoteUser(u);
      });
      return unsub;
    } catch {
      setAuthReady(true);
      return undefined;
    }
  }, [loadRemoteUser]);

  const updateLocalProfile = useCallback((displayName: string, handle?: string): PublicProfile => {
    const next = updateGuestProfile(displayName, handle);
    setGuestProfile(next);
    return next;
  }, []);

  const syncLocalProfile = useCallback((profile: PublicProfile) => {
    setGuestProfile(profile);
  }, []);

  const refreshProfile = useCallback(async () => {
    setGuestProfile(getOrCreateGuestProfile());
    if (auth.currentUser) {
      await loadRemoteUser(auth.currentUser);
    }
  }, [loadRemoteUser]);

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

  const publicProfile = remoteProfile || guestProfile;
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
        updateLocalProfile,
        syncLocalProfile,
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
