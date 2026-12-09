import React, { useState } from 'react';
import { ArrowRight, CheckCircle2, Lock, Mail, RefreshCw, ShieldCheck, User } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

type AuthMode = 'login' | 'register' | 'reset';

export function AuthPage() {
  const {
    user,
    signInWithGoogle,
    signInWithEmail,
    registerWithEmail,
    resetPassword,
    resendVerification,
    refreshAuthAndProfile,
    logout,
  } = useAuth();
  const { showToast } = useToast();

  const [mode, setMode] = useState<AuthMode>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');

  // Handle authenticated but unverified email/password accounts
  if (user && !user.emailVerified) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 p-6">
        <div className="max-w-md w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 shadow-sm">
          <div className="flex items-center gap-3 mb-4">
            <div className="h-10 w-10 rounded-lg bg-blue-700 text-white flex items-center justify-center font-bold text-sm">
              LF
            </div>
            <div>
              <h1 className="text-lg font-bold text-slate-900 dark:text-white">Verify Your Email</h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">{user.email}</p>
            </div>
          </div>
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed mb-6">
            LeadFlow CRM requires a verified email address before granting access to Firestore records. Check your inbox for the verification link, then click below.
          </p>
          <div className="space-y-3">
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await refreshAuthAndProfile();
                  showToast('Verification status refreshed.', 'info');
                } catch (err) {
                  showToast(err instanceof Error ? err.message : 'Refresh failed', 'error');
                } finally {
                  setBusy(false);
                }
              }}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-50 transition-colors"
            >
              <RefreshCw className="h-4 w-4" />
              I Verified My Email — Continue
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await resendVerification();
                  showToast('Verification email resent.', 'success');
                } catch (err) {
                  showToast(err instanceof Error ? err.message : 'Could not send email', 'error');
                } finally {
                  setBusy(false);
                }
              }}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            >
              Resend Verification Email
            </button>
            <button
              type="button"
              onClick={() => void logout()}
              className="w-full text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 py-1.5"
            >
              Sign out and use another account
            </button>
          </div>
        </div>
      </div>
    );
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');
    setBusy(true);
    try {
      if (mode === 'login') {
        if (!email.trim() || !password) {
          throw new Error('Please enter both email and password.');
        }
        await signInWithEmail(email, password);
        showToast('Signed in to LeadFlow CRM.');
      } else if (mode === 'register') {
        if (!fullName.trim() || !email.trim() || password.length < 6) {
          throw new Error('Enter your full name, a valid email, and a password of at least 6 characters.');
        }
        await registerWithEmail(fullName, email, password);
        setInfoMsg('Account created. A verification link has been sent to your email address.');
        showToast('Account registered. Verify your email to enter.');
      } else {
        if (!email.trim()) {
          throw new Error('Please enter your account email address.');
        }
        await resetPassword(email);
        setInfoMsg('Password reset link sent. Check your email inbox.');
        showToast('Password reset instructions sent.');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Authentication error.';
      if (msg.includes('operation-not-allowed')) {
        setErrorMsg(
          'Email/Password sign-in is not yet enabled in Firebase Console (Authentication → Sign-in method). Use "Continue with Google" below or enable Email/Password in Firebase Console.'
        );
      } else {
        setErrorMsg(msg.replace('Firebase: ', ''));
      }
    } finally {
      setBusy(false);
    }
  };

  const handleGoogle = async () => {
    setErrorMsg('');
    setBusy(true);
    try {
      await signInWithGoogle();
      showToast('Welcome to LeadFlow CRM.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message.replace('Firebase: ', '') : 'Google sign-in failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen grid lg:grid-cols-2 bg-slate-50 dark:bg-slate-950">
      {/* Left Brand Panel */}
      <div className="hidden lg:flex flex-col justify-between bg-slate-900 text-white p-12 border-r border-slate-800">
        <div className="flex items-center gap-3">
          <div className="h-9 w-9 rounded-lg bg-blue-600 flex items-center justify-center font-bold text-sm">
            LF
          </div>
          <span className="text-lg font-bold tracking-tight">LeadFlow CRM</span>
        </div>

        <div className="max-w-md space-y-6">
          <h2 className="text-3xl font-bold tracking-tight leading-tight">
            Centralized pipeline control for high-velocity sales teams.
          </h2>
          <p className="text-sm text-slate-300 leading-relaxed">
            Track inbound prospects, manage accounts and contacts, forecast revenue across deal stages, and enforce role-based access backed by Firebase Firestore.
          </p>
          <div className="space-y-3 pt-2 text-sm text-slate-300">
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="h-4 w-4 text-blue-400 shrink-0" />
              <span>Real-time Firestore sync across leads, deals, tasks, and alerts</span>
            </div>
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="h-4 w-4 text-blue-400 shrink-0" />
              <span>Role-based permissions for Admins, Managers, and Representatives</span>
            </div>
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="h-4 w-4 text-blue-400 shrink-0" />
              <span>CSV import/export, Kanban pipeline, and dynamic sales reporting</span>
            </div>
          </div>
        </div>

        <p className="text-xs text-slate-400">
          LeadFlow CRM · Cloud Firestore &amp; Express API Platform
        </p>
      </div>

      {/* Right Auth Form */}
      <div className="flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md">
          <div className="flex items-center gap-2.5 mb-8 lg:hidden">
            <div className="h-8 w-8 rounded-lg bg-slate-900 dark:bg-blue-600 text-white flex items-center justify-center font-bold text-xs">
              LF
            </div>
            <span className="text-base font-bold text-slate-900 dark:text-white">LeadFlow CRM</span>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-7 sm:p-8 shadow-sm">
            <h1 className="text-xl font-bold text-slate-900 dark:text-white">
              {mode === 'login'
                ? 'Sign in to LeadFlow CRM'
                : mode === 'register'
                  ? 'Create your workspace account'
                  : 'Reset your password'}
            </h1>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              {mode === 'login'
                ? 'Sign in with Google or your registered credentials.'
                : mode === 'register'
                  ? 'New accounts start as Sales Representatives until updated by an Admin.'
                  : 'Enter your email address to receive a password reset link.'}
            </p>

            {/* Primary Google Sign-In */}
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleGoogle()}
              className="mt-6 w-full inline-flex items-center justify-center gap-2.5 rounded-lg bg-slate-900 dark:bg-blue-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-slate-800 dark:hover:bg-blue-500 disabled:opacity-50 transition-colors"
            >
              <span>Continue with Google</span>
              <ArrowRight className="h-4 w-4" />
            </button>

            <div className="relative my-6">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-slate-200 dark:border-slate-800" />
              </div>
              <div className="relative flex justify-center text-xs">
                <span className="bg-white dark:bg-slate-900 px-2.5 text-slate-400">
                  Or continue with email
                </span>
              </div>
            </div>

            {errorMsg && (
              <div className="mb-4 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300">
                {errorMsg}
              </div>
            )}

            {infoMsg && (
              <div className="mb-4 rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/40 px-3.5 py-2.5 text-xs text-emerald-700 dark:text-emerald-300">
                {infoMsg}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'register' && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Full Name
                  </label>
                  <div className="relative">
                    <User className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      maxLength={100}
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Alex Morgan"
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 pl-9 pr-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-600 focus:outline-none"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Work Email
                </label>
                <div className="relative">
                  <Mail className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    required
                    maxLength={160}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@company.com"
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 pl-9 pr-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-600 focus:outline-none"
                  />
                </div>
              </div>

              {mode !== 'reset' && (
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Password
                    </label>
                    {mode === 'login' && (
                      <button
                        type="button"
                        onClick={() => {
                          setMode('reset');
                          setErrorMsg('');
                          setInfoMsg('');
                        }}
                        className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline"
                      >
                        Forgot password?
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <Lock className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 pl-9 pr-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-600 focus:outline-none"
                    />
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-2.5 text-sm font-medium text-slate-900 dark:text-white hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50 transition-colors"
              >
                {busy
                  ? 'Please wait...'
                  : mode === 'login'
                    ? 'Sign In with Email'
                    : mode === 'register'
                      ? 'Create Account'
                      : 'Send Password Reset Link'}
              </button>
            </form>

            <div className="mt-6 text-center text-xs text-slate-500 dark:text-slate-400">
              {mode === 'login' ? (
                <>
                  Need an account?{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setMode('register');
                      setErrorMsg('');
                      setInfoMsg('');
                    }}
                    className="font-medium text-blue-700 dark:text-blue-400 hover:underline"
                  >
                    Register
                  </button>
                </>
              ) : (
                <>
                  Already have an account?{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setMode('login');
                      setErrorMsg('');
                      setInfoMsg('');
                    }}
                    className="font-medium text-blue-700 dark:text-blue-400 hover:underline"
                  >
                    Sign in
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
