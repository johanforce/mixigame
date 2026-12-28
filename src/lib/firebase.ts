import { initializeApp, getApps, getApp, type FirebaseApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut, type Auth } from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

let app: FirebaseApp | null = null;
let authInstance: Auth | null = null;
let providerInstance: GoogleAuthProvider | null = null;

try {
  app = getApps().length ? getApp() : initializeApp(firebaseConfig);
  authInstance = getAuth(app);
  providerInstance = new GoogleAuthProvider();
} catch (err) {
  console.warn('[Firebase] Không thể khởi tạo Firebase Auth:', err);
}

export const auth = authInstance;
export const googleAuthProvider = providerInstance;

export const signInWithGoogle = () => {
  if (!authInstance || !providerInstance) {
    return Promise.reject(new Error('Firebase Auth chưa sẵn sàng.'));
  }
  return signInWithPopup(authInstance, providerInstance);
};

export const logOut = () => {
  if (!authInstance) return Promise.resolve();
  return signOut(authInstance);
};

export async function authFetch(input: string, init: RequestInit = {}): Promise<Response> {
  if (!authInstance) {
    throw new Error('Firebase Auth chưa sẵn sàng.');
  }
  await authInstance.authStateReady();
  const user = authInstance.currentUser;
  if (!user) {
    throw new Error('User must be signed in.');
  }
  const token = await user.getIdToken();
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(input, { ...init, headers });
}
