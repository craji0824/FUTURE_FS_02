import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  type User,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
} from 'firebase/auth';
import { doc, getDoc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../firebase/config';
import type { UserProfile, UserRole } from '../types/crm';
import { getInitials } from '../utils/formatters';
import { toDate } from '../services/crmService';

const BOOTSTRAP_ADMIN_EMAIL = 'craji0824@gmail.com';

interface AuthContextValue {
  user: User | null;
  profile: UserProfile | null;
  authReady: boolean;
  isAdmin: boolean;
  isManagerOrAdmin: boolean;
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  setThemeMode: (mode: 'light' | 'dark') => void;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  registerWithEmail: (name: string, email: string, password: string) => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  resendVerification: () => Promise<void>;
  refreshAuthAndProfile: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    if (typeof window !== 'undefined') {
      const saved = window.localStorage.getItem('leadflow_theme');
      if (saved === 'dark' || saved === 'light') return saved;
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
      window.localStorage.setItem('leadflow_theme', theme);
    } catch {
      // ignore storage quota errors
    }
  }, [theme]);

  const setThemeMode = useCallback((mode: 'light' | 'dark') => {
    setTheme(mode);
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const ensureUserProfile = useCallback(async (firebaseUser: User): Promise<UserProfile | null> => {
    if (!firebaseUser.emailVerified) {
      setProfile(null);
      return null;
    }

    const userRef = doc(db, 'users', firebaseUser.uid);
    try {
      const snap = await getDoc(userRef);
      if (snap.exists()) {
        const d = snap.data();
        const loaded: UserProfile = {
          id: snap.id,
          uid: String(d.uid || firebaseUser.uid),
          displayName: String(d.displayName || firebaseUser.displayName || 'User'),
          email: String(d.email || firebaseUser.email || ''),
          role: (d.role as UserRole) || 'Sales Representative',
          department: String(d.department || 'Sales'),
          phone: String(d.phone || ''),
          status: d.status === 'Inactive' ? 'Inactive' : 'Active',
          avatarInitials: String(d.avatarInitials || getInitials(String(d.displayName || 'U'))),
          createdAt: toDate(d.createdAt),
          updatedAt: toDate(d.updatedAt),
        };
        setProfile(loaded);
        return loaded;
      }

      const isBootstrap = firebaseUser.email === BOOTSTRAP_ADMIN_EMAIL;
      const role: UserRole = isBootstrap ? 'Admin' : 'Sales Representative';
      const displayName = (firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'CRM User').slice(0, 100);
      const avatarInitials = getInitials(displayName);
      const email = (firebaseUser.email || '').slice(0, 160);

      const batch = writeBatch(db);
      batch.set(userRef, {
        uid: firebaseUser.uid,
        displayName,
        email,
        role,
        department: isBootstrap ? 'Executive' : 'Sales',
        phone: '',
        status: 'Active',
        avatarInitials,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'teamDirectory', firebaseUser.uid), {
        uid: firebaseUser.uid,
        displayName,
        role,
        department: isBootstrap ? 'Executive' : 'Sales',
        status: 'Active',
        avatarInitials,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();

      const created: UserProfile = {
        id: firebaseUser.uid,
        uid: firebaseUser.uid,
        displayName,
        email,
        role,
        department: isBootstrap ? 'Executive' : 'Sales',
        phone: '',
        status: 'Active',
        avatarInitials,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      setProfile(created);
      return created;
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `users/${firebaseUser.uid}`);
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      if (firebaseUser && firebaseUser.emailVerified) {
        try {
          await ensureUserProfile(firebaseUser);
        } catch (err) {
          console.error('Failed to initialize user profile:', err);
        }
      } else {
        setProfile(null);
      }
      setAuthReady(true);
    });
    return unsub;
  }, [ensureUserProfile]);

  const signInWithGoogle = useCallback(async () => {
    await signInWithPopup(auth, googleProvider);
  }, []);

  const signInWithEmail = useCallback(async (email: string, password: string) => {
    await signInWithEmailAndPassword(auth, email.trim(), password);
  }, []);

  const registerWithEmail = useCallback(async (name: string, email: string, password: string) => {
    const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
    if (name.trim()) {
      await updateProfile(cred.user, { displayName: name.trim() });
    }
    await sendEmailVerification(cred.user);
  }, []);

  const resetPassword = useCallback(async (email: string) => {
    await sendPasswordResetEmail(auth, email.trim());
  }, []);

  const resendVerification = useCallback(async () => {
    if (auth.currentUser) {
      await sendEmailVerification(auth.currentUser);
    }
  }, []);

  const refreshAuthAndProfile = useCallback(async () => {
    if (!auth.currentUser) return;
    await reload(auth.currentUser);
    const current = auth.currentUser;
    setUser(current ? ({ ...current } as User) : null);
    if (current && current.emailVerified) {
      await ensureUserProfile(current);
    }
  }, [ensureUserProfile]);

  const logout = useCallback(async () => {
    await signOut(auth);
    setProfile(null);
  }, []);

  const isAdmin =
    profile?.role === 'Admin' ||
    (Boolean(user?.emailVerified) && user?.email === BOOTSTRAP_ADMIN_EMAIL);
  const isManagerOrAdmin = isAdmin || profile?.role === 'Sales Manager';

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        authReady,
        isAdmin,
        isManagerOrAdmin,
        theme,
        toggleTheme,
        setThemeMode,
        signInWithGoogle,
        signInWithEmail,
        registerWithEmail,
        resetPassword,
        resendVerification,
        refreshAuthAndProfile,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
