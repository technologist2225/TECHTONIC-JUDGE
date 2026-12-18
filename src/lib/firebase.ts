import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  getAuth,
  GoogleAuthProvider,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import defaultFirebaseConfigJson from '../../firebase-applet-config.json';

interface FirebaseAppletConfig {
  apiKey: string;
  authDomain?: string;
  projectId: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId?: string;
  firestoreDatabaseId?: string;
}

const defaultFirebaseConfig = defaultFirebaseConfigJson as FirebaseAppletConfig;

function readViteEnv(key: string): string {
  const value = (import.meta.env as Record<string, string | undefined>)[key];
  return typeof value === 'string' ? value.trim() : '';
}

function resolveFirebaseConfig(): FirebaseAppletConfig {
  const envApiKey = readViteEnv('VITE_FIREBASE_API_KEY');
  const envProjectId = readViteEnv('VITE_FIREBASE_PROJECT_ID');

  if (envApiKey && envProjectId) {
    return {
      apiKey: envApiKey,
      authDomain: readViteEnv('VITE_FIREBASE_AUTH_DOMAIN') || `${envProjectId}.firebaseapp.com`,
      projectId: envProjectId,
      storageBucket:
        readViteEnv('VITE_FIREBASE_STORAGE_BUCKET') || `${envProjectId}.firebasestorage.app`,
      messagingSenderId: readViteEnv('VITE_FIREBASE_MESSAGING_SENDER_ID'),
      appId: readViteEnv('VITE_FIREBASE_APP_ID'),
      firestoreDatabaseId: readViteEnv('VITE_FIREBASE_DATABASE_ID') || '(default)',
    };
  }

  return defaultFirebaseConfig;
}

const firebaseConfig = resolveFirebaseConfig();

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const db =
  firebaseConfig.firestoreDatabaseId && firebaseConfig.firestoreDatabaseId !== '(default)'
    ? getFirestore(app, firebaseConfig.firestoreDatabaseId)
    : getFirestore(app);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const BOOTSTRAPPED_ADMIN_EMAIL = 'anhhoang.04072007@gmail.com';
const USERNAME_DOMAIN = 'member.techtonic.club';

export function normalizeAccountEmail(identifier: string): string {
  const clean = identifier.trim().toLowerCase();
  if (!clean) {
    throw new Error('Vui lòng nhập tên đăng nhập hoặc email.');
  }
  if (clean.includes('@')) {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
      throw new Error('Địa chỉ email không hợp lệ.');
    }
    return clean;
  }
  if (!/^[a-z0-9._-]{3,32}$/.test(clean)) {
    throw new Error('Tên đăng nhập dài 3–32 ký tự, chỉ gồm chữ không dấu, số, dấu chấm, gạch ngang hoặc gạch dưới.');
  }
  return `${clean}@${USERNAME_DOMAIN}`;
}

export const signInWithGoogle = () => signInWithPopup(auth, googleProvider);
export const logOut = () => signOut(auth);

export async function signInWithAccount(identifier: string, password: string) {
  const email = normalizeAccountEmail(identifier);
  if (!password || password.length < 6) {
    throw new Error('Mật khẩu phải có ít nhất 6 ký tự.');
  }
  return signInWithEmailAndPassword(auth, email, password);
}

export async function registerWithAccount(displayName: string, identifier: string, password: string) {
  const cleanName = displayName.trim().slice(0, 80);
  if (cleanName.length < 2) {
    throw new Error('Vui lòng nhập họ tên hiển thị (tối thiểu 2 ký tự).');
  }
  const email = normalizeAccountEmail(identifier);
  if (!password || password.length < 6) {
    throw new Error('Mật khẩu phải có ít nhất 6 ký tự.');
  }
  const cred = await createUserWithEmailAndPassword(auth, email, password);
  await updateProfile(cred.user, { displayName: cleanName });
  await cred.user.reload();
  return cred;
}

export async function requestEmailVerification() {
  if (!auth.currentUser) throw new Error('Chưa đăng nhập.');
  await sendEmailVerification(auth.currentUser);
}

export function formatFirebaseAuthError(error: unknown): {
  code: string;
  message: string;
  silent: boolean;
} {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code || '')
      : '';
  const rawMessage = error instanceof Error ? error.message : String(error || '');
  const host = typeof window !== 'undefined' ? window.location.hostname : '';

  if (code === 'auth/popup-closed-by-user' || rawMessage.includes('popup-closed-by-user')) {
    return { code, message: 'Bạn đã đóng cửa sổ đăng nhập Google trước khi hoàn tất.', silent: true };
  }
  if (code === 'auth/cancelled-popup-request' || rawMessage.includes('cancelled-popup-request')) {
    return { code, message: 'Yêu cầu đăng nhập trước đó đã bị hủy. Vui lòng thử lại.', silent: true };
  }
  if (
    code === 'auth/invalid-credential' ||
    code === 'auth/wrong-password' ||
    code === 'auth/user-not-found'
  ) {
    return {
      code,
      message: 'Tên đăng nhập/email hoặc mật khẩu chưa chính xác. Vui lòng kiểm tra lại.',
      silent: false,
    };
  }
  if (code === 'auth/email-already-in-use') {
    return {
      code,
      message: 'Tên đăng nhập hoặc email này đã được đăng ký. Hãy chuyển sang tab Đăng nhập.',
      silent: false,
    };
  }
  if (code === 'auth/weak-password') {
    return {
      code,
      message: 'Mật khẩu quá yếu. Vui lòng dùng ít nhất 6 ký tự.',
      silent: false,
    };
  }
  if (code === 'auth/invalid-email') {
    return {
      code,
      message: 'Tên đăng nhập hoặc địa chỉ email không đúng định dạng.',
      silent: false,
    };
  }
  if (code === 'auth/too-many-requests') {
    return {
      code,
      message: 'Bạn đã thử đăng nhập quá nhiều lần. Vui lòng đợi ít phút rồi thử lại.',
      silent: false,
    };
  }
  if (code === 'auth/unauthorized-domain' || rawMessage.includes('unauthorized-domain')) {
    return {
      code: 'auth/unauthorized-domain',
      message: `Tên miền "${host}" chưa được cấp phép đăng nhập Google. Bạn có thể đăng nhập trực tiếp bằng Tài khoản & Mật khẩu ở ngay phía trên, hoặc thêm "${host}" vào Firebase Console → Authentication → Settings → Authorized domains.`,
      silent: false,
    };
  }
  if (code === 'auth/popup-blocked' || rawMessage.includes('popup-blocked')) {
    return {
      code: 'auth/popup-blocked',
      message:
        'Trình duyệt đang chặn cửa sổ popup Google. Hãy dùng đăng nhập bằng Tài khoản & Mật khẩu phía trên hoặc cho phép popup.',
      silent: false,
    };
  }
  if (code === 'auth/operation-not-allowed' || rawMessage.includes('operation-not-allowed')) {
    return {
      code: 'auth/operation-not-allowed',
      message:
        'Phương thức đăng nhập này chưa được bật trong Firebase Authentication. Vui lòng bật trong Firebase Console → Authentication → Sign-in method.',
      silent: false,
    };
  }
  if (code === 'auth/network-request-failed' || rawMessage.includes('network-request-failed')) {
    return {
      code: 'auth/network-request-failed',
      message: 'Lỗi kết nối mạng tới máy chủ xác thực. Vui lòng kiểm tra Internet và thử lại.',
      silent: false,
    };
  }
  if (code === 'auth/web-storage-unsupported' || rawMessage.includes('web-storage-unsupported')) {
    return {
      code: 'auth/web-storage-unsupported',
      message:
        'Trình duyệt đang chặn lưu trữ phiên đăng nhập. Hãy mở trang ở tab trình duyệt bình thường và thử lại.',
      silent: false,
    };
  }
  if (
    code === 'auth/invalid-api-key' ||
    code === 'auth/configuration-not-found' ||
    rawMessage.includes('api-key-not-valid')
  ) {
    return {
      code: code || 'auth/invalid-api-key',
      message:
        'Cấu hình Firebase chưa hợp lệ. Hãy kiểm tra lại các biến môi trường VITE_FIREBASE_* trên Vercel (Settings → Environment Variables) rồi Redeploy.',
      silent: false,
    };
  }
  if (rawMessage.toLowerCase().includes('permission') || code === 'permission-denied') {
    return {
      code: 'permission-denied',
      message: 'Không thể đồng bộ hồ sơ người dùng do quyền truy cập Firestore. Vui lòng thử lại sau vài giây.',
      silent: false,
    };
  }

  return {
    code,
    message: rawMessage || 'Không thể đăng nhập. Vui lòng thử lại.',
    silent: false,
  };
}

export const JUDGE_API_BASE = (
  (import.meta.env.VITE_JUDGE_API_URL as string | undefined) || ''
)
  .trim()
  .replace(/\/+$/, '');

export async function authFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  try {
    await auth.authStateReady();
    const user = auth.currentUser;
    if (user) {
      const token = await user.getIdToken();
      headers.set('Authorization', `Bearer ${token}`);
    }
  } catch {
    // Continue without Authorization header when unauthenticated
  }
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const url = input.startsWith('/') && JUDGE_API_BASE ? `${JUDGE_API_BASE}${input}` : input;
  return fetch(url, { ...init, headers });
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();
