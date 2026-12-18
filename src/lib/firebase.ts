import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut } from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const BOOTSTRAPPED_ADMIN_EMAIL = 'anhhoang.04072007@gmail.com';

export const signInWithGoogle = () => signInWithPopup(auth, googleProvider);
export const logOut = () => signOut(auth);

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
  if (code === 'auth/unauthorized-domain' || rawMessage.includes('unauthorized-domain')) {
    return {
      code: 'auth/unauthorized-domain',
      message: `Tên miền "${host}" chưa được cấp phép đăng nhập Google trong Firebase Console. Hãy vào Firebase Console → Authentication → Settings → Authorized domains và thêm "${host}".`,
      silent: false,
    };
  }
  if (code === 'auth/popup-blocked' || rawMessage.includes('popup-blocked')) {
    return {
      code: 'auth/popup-blocked',
      message:
        'Trình duyệt đang chặn cửa sổ bật lên (popup) đăng nhập Google. Vui lòng cho phép popup cho trang web này rồi nhấn đăng nhập lại.',
      silent: false,
    };
  }
  if (code === 'auth/operation-not-allowed' || rawMessage.includes('operation-not-allowed')) {
    return {
      code: 'auth/operation-not-allowed',
      message:
        'Phương thức đăng nhập Google chưa được bật trong Firebase Authentication. Vui lòng bật Google Sign-In trong Firebase Console.',
      silent: false,
    };
  }
  if (code === 'auth/network-request-failed' || rawMessage.includes('network-request-failed')) {
    return {
      code: 'auth/network-request-failed',
      message: 'Lỗi kết nối mạng tới máy chủ xác thực Google. Vui lòng kiểm tra Internet và thử lại.',
      silent: false,
    };
  }
  if (code === 'auth/web-storage-unsupported' || rawMessage.includes('web-storage-unsupported')) {
    return {
      code: 'auth/web-storage-unsupported',
      message:
        'Trình duyệt đang chặn cookie/lưu trữ bên thứ ba (thường gặp ở chế độ ẩn danh hoặc iframe). Hãy mở trang web ở tab trình duyệt riêng và thử lại.',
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
    message: rawMessage || 'Không thể đăng nhập bằng Google. Vui lòng thử lại.',
    silent: false,
  };
}

export const JUDGE_API_BASE = (
  (import.meta.env.VITE_JUDGE_API_URL as string | undefined) || ''
)
  .trim()
  .replace(/\/+$/, '');

export async function authFetch(input: string, init: RequestInit = {}): Promise<Response> {
  await auth.authStateReady();
  const user = auth.currentUser;
  const headers = new Headers(init.headers);
  if (user) {
    const token = await user.getIdToken();
    headers.set('Authorization', `Bearer ${token}`);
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
