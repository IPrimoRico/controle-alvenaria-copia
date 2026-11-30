import React, { createContext, useContext, useEffect, useState } from 'react';
import type { UserProfile } from '../types/domain';
import {
  loginWithEmailPassword,
  logoutCurrentUser,
  subscribeAuthUser,
} from '../services/firebase/authService';
import { isFirebaseConfigured } from '../services/firebase/config';

interface AuthContextValue {
  user: UserProfile | null;
  loading: boolean;
  isCloudConnected: boolean;
  isAdmin: boolean;
  canEdit: boolean;
  login: (email: string, senha: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsub = subscribeAuthUser((profile) => {
      setUser(profile);
      setLoading(false);
    });
    return unsub;
  }, []);

  const login = async (email: string, senha: string) => {
    await loginWithEmailPassword(email, senha);
  };

  const logout = async () => {
    await logoutCurrentUser();
  };

  const isAdmin = user?.role === 'admin';
  const canEdit = Boolean(
    user && ['admin', 'engenheiro', 'mestre'].includes(user.role)
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        isCloudConnected: isFirebaseConfigured,
        isAdmin,
        canEdit,
        login,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth deve ser utilizado dentro de AuthProvider.');
  }
  return ctx;
}
