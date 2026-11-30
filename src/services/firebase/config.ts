import { initializeApp, getApps, getApp, type FirebaseApp } from 'firebase/app';
import { getAuth, type Auth } from 'firebase/auth';
import {
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from 'firebase/firestore';
import { getStorage, type FirebaseStorage } from 'firebase/storage';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY?.trim() || '',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN?.trim() || '',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID?.trim() || '',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET?.trim() || '',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID?.trim() || '',
  appId: import.meta.env.VITE_FIREBASE_APP_ID?.trim() || '',
};

export const ADMIN_BOOTSTRAP_EMAIL = (import.meta.env.VITE_ADMIN_EMAIL?.trim() || '').toLowerCase();

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey &&
    firebaseConfig.authDomain &&
    firebaseConfig.projectId &&
    firebaseConfig.appId
);

let primaryApp: FirebaseApp | null = null;
let authInstance: Auth | null = null;
let dbInstance: Firestore | null = null;
let storageInstance: FirebaseStorage | null = null;

if (isFirebaseConfigured) {
  primaryApp = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
  authInstance = getAuth(primaryApp);

  try {
    // Persistência offline multi-aba para uso em tablet no canteiro de obras
    dbInstance = initializeFirestore(primaryApp, {
      localCache: persistentLocalCache({
        tabManager: persistentMultipleTabManager(),
      }),
    });
  } catch {
    dbInstance = getFirestore(primaryApp);
  }

  storageInstance = getStorage(primaryApp);
}

/**
 * Instância secundária do Firebase App usada exclusivamente pelo Administrador
 * para cadastrar novos usuários sem encerrar a sessão ativa do próprio administrador.
 */
export function getSecondaryAdminAuth(): Auth {
  if (!isFirebaseConfigured) {
    throw new Error('Firebase não configurado.');
  }
  const secondaryName = 'admin-user-provisioning';
  const existing = getApps().find((app) => app.name === secondaryName);
  const secondaryApp = existing ?? initializeApp(firebaseConfig, secondaryName);
  return getAuth(secondaryApp);
}

export const firebaseAuth = authInstance;
export const firebaseDb = dbInstance;
export const firebaseStorage = storageInstance;
export const DEFAULT_OBRA_ID = 'principal';
