import {
  EmailAuthProvider,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  reauthenticateWithCredential,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  updatePassword,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import type { UserProfile, UserRole } from '../../types/domain';
import {
  ADMIN_BOOTSTRAP_EMAIL,
  firebaseAuth,
  firebaseDb,
  getSecondaryAdminAuth,
  isFirebaseConfigured,
} from './config';

export interface CreateUserInput {
  nome: string;
  email: string;
  senha: string;
  role: UserRole;
}

const DEMO_USERS_KEY = 'obrapulse_demo_users_v1';
const DEMO_SESSION_KEY = 'obrapulse_demo_session_v1';

interface DemoUserRecord extends UserProfile {
  senha: string;
}

const DEFAULT_DEMO_USERS: DemoUserRecord[] = [
  {
    uid: 'demo-admin-01',
    nome: 'Administrador da Obra',
    email: 'admin@obra.com',
    senha: 'admin123',
    role: 'admin',
    ativo: true,
    createdAt: new Date().toISOString(),
  },
  {
    uid: 'demo-eng-02',
    nome: 'Eng. Residente (Exemplo)',
    email: 'engenharia@obra.com',
    senha: 'obra123',
    role: 'engenheiro',
    ativo: true,
    createdAt: new Date().toISOString(),
    createdBy: 'demo-admin-01',
  },
];

const demoAuthListeners = new Set<(user: UserProfile | null) => void>();
const demoUsersListListeners = new Set<(users: UserProfile[]) => void>();

function loadDemoUsers(): DemoUserRecord[] {
  try {
    const raw = localStorage.getItem(DEMO_USERS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as DemoUserRecord[];
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // ignore storage errors
  }
  localStorage.setItem(DEMO_USERS_KEY, JSON.stringify(DEFAULT_DEMO_USERS));
  return DEFAULT_DEMO_USERS;
}

function saveDemoUsers(users: DemoUserRecord[]): void {
  localStorage.setItem(DEMO_USERS_KEY, JSON.stringify(users));
  const sanitized = users.map(({ senha: _s, ...profile }) => profile);
  demoUsersListListeners.forEach((cb) => cb(sanitized));
}

function getDemoSessionUid(): string | null {
  try {
    return localStorage.getItem(DEMO_SESSION_KEY);
  } catch {
    return null;
  }
}

function notifyDemoAuth(profile: UserProfile | null): void {
  demoAuthListeners.forEach((cb) => cb(profile));
}

function translateFirebaseAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code || '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'E-mail ou senha incorretos.';
    case 'auth/invalid-email':
      return 'Formato de e-mail inválido.';
    case 'auth/user-disabled':
      return 'Esta conta foi desativada pelo administrador.';
    case 'auth/email-already-in-use':
      return 'Este e-mail já está cadastrado no sistema.';
    case 'auth/weak-password':
      return 'A senha deve ter no mínimo 6 caracteres.';
    case 'auth/too-many-requests':
      return 'Muitas tentativas. Aguarde alguns instantes e tente novamente.';
    default:
      return (err as Error)?.message || 'Não foi possível concluir a autenticação.';
  }
}

export function subscribeAuthUser(callback: (user: UserProfile | null) => void): () => void {
  if (isFirebaseConfigured && firebaseAuth && firebaseDb) {
    const db = firebaseDb;
    return onAuthStateChanged(firebaseAuth, async (fbUser) => {
      if (!fbUser) {
        callback(null);
        return;
      }

      try {
        const userRef = doc(db, 'users', fbUser.uid);
        const snap = await getDoc(userRef);

        if (snap.exists()) {
          const data = snap.data() as UserProfile;
          if (!data.ativo) {
            await signOut(firebaseAuth!);
            callback(null);
            return;
          }
          callback({ ...data, uid: fbUser.uid });
          return;
        }

        // Bootstrap seguro para o administrador principal configurado em VITE_ADMIN_EMAIL
        const emailLower = (fbUser.email || '').toLowerCase();
        if (ADMIN_BOOTSTRAP_EMAIL && emailLower === ADMIN_BOOTSTRAP_EMAIL) {
          const adminProfile: UserProfile = {
            uid: fbUser.uid,
            nome: fbUser.displayName || 'Administrador',
            email: fbUser.email || '',
            role: 'admin',
            ativo: true,
            createdAt: new Date().toISOString(),
          };
          await setDoc(userRef, adminProfile);
          callback(adminProfile);
          return;
        }

        // Usuário sem perfil cadastrado no Firestore não possui autorização
        await signOut(firebaseAuth!);
        callback(null);
      } catch {
        callback(null);
      }
    });
  }

  // Modo Local / Demonstração
  demoAuthListeners.add(callback);
  const sessionUid = getDemoSessionUid();
  if (sessionUid) {
    const found = loadDemoUsers().find((u) => u.uid === sessionUid && u.ativo);
    if (found) {
      const { senha: _s, ...profile } = found;
      callback(profile);
    } else {
      callback(null);
    }
  } else {
    callback(null);
  }

  return () => {
    demoAuthListeners.delete(callback);
  };
}

export async function loginWithEmailPassword(email: string, senha: string): Promise<void> {
  const emailTrim = email.trim().toLowerCase();
  if (!emailTrim || !senha) {
    throw new Error('Informe e-mail e senha para entrar.');
  }

  if (isFirebaseConfigured && firebaseAuth) {
    try {
      await signInWithEmailAndPassword(firebaseAuth, emailTrim, senha);
      return;
    } catch (err) {
      throw new Error(translateFirebaseAuthError(err));
    }
  }

  // Modo Local / Demonstração
  const users = loadDemoUsers();
  const match = users.find((u) => u.email.toLowerCase() === emailTrim && u.senha === senha);
  if (!match) {
    throw new Error('E-mail ou senha incorretos. (Demo: admin@obra.com / admin123)');
  }
  if (!match.ativo) {
    throw new Error('Este usuário está desativado pelo administrador.');
  }
  localStorage.setItem(DEMO_SESSION_KEY, match.uid);
  const { senha: _s, ...profile } = match;
  notifyDemoAuth(profile);
}

export async function sendPasswordReset(email: string): Promise<void> {
  const emailTrim = email.trim().toLowerCase();
  if (!emailTrim || !emailTrim.includes('@')) {
    throw new Error('Digite seu e-mail acima para receber o link de redefinição de senha.');
  }
  if (isFirebaseConfigured && firebaseAuth) {
    try {
      await sendPasswordResetEmail(firebaseAuth, emailTrim, {
        url: window.location.origin,
      });
      return;
    } catch (err) {
      throw new Error(translateFirebaseAuthError(err));
    }
  }
  throw new Error('Redefinição por e-mail disponível apenas no modo Firebase Cloud.');
}

export async function changeCurrentUserPassword(
  senhaAtual: string,
  novaSenha: string
): Promise<void> {
  if (!senhaAtual || novaSenha.length < 6) {
    throw new Error('Informe a senha atual e uma nova senha com no mínimo 6 caracteres.');
  }
  if (isFirebaseConfigured && firebaseAuth) {
    const current = firebaseAuth.currentUser;
    if (!current || !current.email) {
      throw new Error('Sessão expirada. Faça login novamente.');
    }
    try {
      const cred = EmailAuthProvider.credential(current.email, senhaAtual);
      await reauthenticateWithCredential(current, cred);
      await updatePassword(current, novaSenha);
      return;
    } catch (err) {
      throw new Error(translateFirebaseAuthError(err));
    }
  }
  throw new Error('Alteração de senha disponível no modo Firebase Cloud.');
}

export async function logoutCurrentUser(): Promise<void> {
  if (isFirebaseConfigured && firebaseAuth) {
    await signOut(firebaseAuth);
    return;
  }
  localStorage.removeItem(DEMO_SESSION_KEY);
  notifyDemoAuth(null);
}

/**
 * Apenas o administrador pode cadastrar novos usuários.
 * No Firebase, utiliza uma instância secundária de Auth para criar a conta sem desconectar o admin.
 */
export async function adminCreateUser(
  input: CreateUserInput,
  currentAdmin: UserProfile
): Promise<UserProfile> {
  if (currentAdmin.role !== 'admin') {
    throw new Error('Apenas a conta de administrador pode cadastrar novos usuários.');
  }

  const emailTrim = input.email.trim().toLowerCase();
  const nomeTrim = input.nome.trim();
  if (!nomeTrim) throw new Error('Informe o nome do usuário.');
  if (!emailTrim.includes('@')) throw new Error('Informe um e-mail válido.');
  if (input.senha.length < 6) throw new Error('A senha deve ter pelo menos 6 caracteres.');

  if (isFirebaseConfigured && firebaseDb) {
    try {
      const secondaryAuth = getSecondaryAdminAuth();
      const cred = await createUserWithEmailAndPassword(secondaryAuth, emailTrim, input.senha);
      const newProfile: UserProfile = {
        uid: cred.user.uid,
        nome: nomeTrim,
        email: emailTrim,
        role: input.role,
        ativo: true,
        createdAt: new Date().toISOString(),
        createdBy: currentAdmin.uid,
      };
      await setDoc(doc(firebaseDb, 'users', cred.user.uid), newProfile);
      await signOut(secondaryAuth);
      return newProfile;
    } catch (err) {
      throw new Error(translateFirebaseAuthError(err));
    }
  }

  // Modo Local / Demonstração
  const users = loadDemoUsers();
  if (users.some((u) => u.email.toLowerCase() === emailTrim)) {
    throw new Error('Este e-mail já está cadastrado no sistema.');
  }
  const created: DemoUserRecord = {
    uid: `demo-user-${Date.now()}`,
    nome: nomeTrim,
    email: emailTrim,
    senha: input.senha,
    role: input.role,
    ativo: true,
    createdAt: new Date().toISOString(),
    createdBy: currentAdmin.uid,
  };
  saveDemoUsers([...users, created]);
  const { senha: _s, ...profile } = created;
  return profile;
}

export function subscribeManagedUsers(
  currentAdmin: UserProfile | null,
  callback: (users: UserProfile[]) => void
): () => void {
  if (!currentAdmin || currentAdmin.role !== 'admin') {
    callback([]);
    return () => {};
  }

  if (isFirebaseConfigured && firebaseDb) {
    return onSnapshot(collection(firebaseDb, 'users'), (snap) => {
      const list = snap.docs
        .map((d) => ({ ...(d.data() as UserProfile), uid: d.id }))
        .sort((a, b) => a.nome.localeCompare(b.nome));
      callback(list);
    });
  }

  demoUsersListListeners.add(callback);
  const current = loadDemoUsers().map(({ senha: _s, ...profile }) => profile);
  callback(current);
  return () => {
    demoUsersListListeners.delete(callback);
  };
}

export async function adminToggleUserActive(
  targetUid: string,
  ativo: boolean,
  currentAdmin: UserProfile
): Promise<void> {
  if (currentAdmin.role !== 'admin') {
    throw new Error('Permissão negada.');
  }
  if (targetUid === currentAdmin.uid) {
    throw new Error('Você não pode desativar a própria conta de administrador.');
  }

  if (isFirebaseConfigured && firebaseDb) {
    await updateDoc(doc(firebaseDb, 'users', targetUid), { ativo });
    return;
  }

  const users = loadDemoUsers().map((u) => (u.uid === targetUid ? { ...u, ativo } : u));
  saveDemoUsers(users);
}
