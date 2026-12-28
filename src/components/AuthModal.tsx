import React, { useState, useEffect } from 'react';
import {
  Activity,
  X,
  Mail,
  Lock,
  User as UserIcon,
  Eye,
  EyeOff,
  Loader2,
  CheckCircle2,
  AlertCircle,
  ShieldCheck,
  ShieldAlert,
  LogOut,
  KeyRound,
  MailCheck,
  RefreshCw,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { useHealthData } from '../context/HealthDataContext';

export type AuthModalView = 'signin' | 'signup' | 'forgot' | 'verify' | 'account';

interface AuthModalProps {
  open: boolean;
  initialView: AuthModalView;
  onClose: () => void;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function AuthModal({ open, initialView, onClose }: AuthModalProps) {
  const {
    user,
    isEmailVerified,
    signUpWithEmail,
    signInWithEmail,
    signInWithGoogle,
    sendPasswordReset,
    resendVerificationEmail,
    refreshEmailVerification,
    logout,
    clearAuthError,
  } = useHealthData();

  const [view, setView] = useState<AuthModalView>(initialView);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [localError, setLocalError] = useState('');
  const [localSuccess, setLocalSuccess] = useState('');

  useEffect(() => {
    if (open) {
      setView(user && initialView === 'signin' ? (isEmailVerified ? 'account' : 'verify') : initialView);
      setLocalError('');
      setLocalSuccess('');
      setPassword('');
      setConfirmPassword('');
      if (user?.email) {
        setEmail(user.email);
      }
      clearAuthError();
    }
  }, [open, initialView, user, isEmailVerified, clearAuthError]);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const t = window.setTimeout(() => setResendCooldown((c) => c - 1), 1000);
    return () => window.clearTimeout(t);
  }, [resendCooldown]);

  const switchView = (next: AuthModalView) => {
    setView(next);
    setLocalError('');
    setLocalSuccess('');
    setPassword('');
    setConfirmPassword('');
    clearAuthError();
  };

  const passwordChecks = {
    length: password.length >= 8,
    upper: /[A-Z]/.test(password),
    lower: /[a-z]/.test(password),
    number: /\d/.test(password),
  };
  const passwordStrong = Object.values(passwordChecks).every(Boolean);

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError('');
    setLocalSuccess('');
    if (!EMAIL_RE.test(email.trim())) {
      setLocalError('Please enter a valid email address.');
      return;
    }
    if (!password) {
      setLocalError('Please enter your password.');
      return;
    }
    setSubmitting(true);
    try {
      await signInWithEmail(email, password);
      setPassword('');
      onClose();
    } catch (err: any) {
      setLocalError(err?.message || 'Unable to sign in. Please check your credentials.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError('');
    setLocalSuccess('');
    if (fullName.trim().length < 2) {
      setLocalError('Please enter your full name (at least 2 characters).');
      return;
    }
    if (!EMAIL_RE.test(email.trim())) {
      setLocalError('Please enter a valid email address.');
      return;
    }
    if (!passwordStrong) {
      setLocalError('Password must be at least 8 characters with uppercase, lowercase, and a number.');
      return;
    }
    if (password !== confirmPassword) {
      setLocalError('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    try {
      await signUpWithEmail(fullName, email, password);
      setPassword('');
      setConfirmPassword('');
      setResendCooldown(60);
      setView('verify');
      setLocalSuccess('Account created! A verification email has been sent to your inbox.');
    } catch (err: any) {
      setLocalError(err?.message || 'Could not create your account. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setLocalError('');
    setLocalSuccess('');
    setSubmitting(true);
    try {
      await signInWithGoogle();
      onClose();
    } catch (err: any) {
      setLocalError(err?.message || 'Google sign-in failed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError('');
    setLocalSuccess('');
    const targetEmail = (email || user?.email || '').trim();
    if (!EMAIL_RE.test(targetEmail)) {
      setLocalError('Please enter a valid email address.');
      return;
    }
    setSubmitting(true);
    try {
      await sendPasswordReset(targetEmail);
      setLocalSuccess(
        'If an account exists for that email address, a password reset link has been sent. Please check your inbox and spam folder.'
      );
    } catch (err: any) {
      setLocalError(err?.message || 'Could not send password reset email. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendVerification = async () => {
    if (resendCooldown > 0) return;
    setLocalError('');
    setLocalSuccess('');
    setSubmitting(true);
    try {
      await resendVerificationEmail();
      setResendCooldown(60);
      setLocalSuccess('Verification email sent! Please check your inbox and spam folder.');
    } catch (err: any) {
      setLocalError(err?.message || 'Could not resend verification email right now.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCheckVerification = async () => {
    setLocalError('');
    setLocalSuccess('');
    setSubmitting(true);
    try {
      const ok = await refreshEmailVerification();
      if (ok) {
        setLocalSuccess('Your email address is verified! Loading your health records.');
        setView('account');
      } else {
        setLocalError('Your email is not verified yet. Please click the link we emailed you and try again.');
      }
    } catch (err: any) {
      setLocalError(err?.message || 'Unable to check verification status right now.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAccountResetPassword = async () => {
    if (!user?.email) return;
    setLocalError('');
    setLocalSuccess('');
    setSubmitting(true);
    try {
      await sendPasswordReset(user.email);
      setLocalSuccess(`Password reset instructions have been sent to ${user.email}.`);
    } catch (err: any) {
      setLocalError(err?.message || 'Could not send password reset email.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogout = async () => {
    setSubmitting(true);
    try {
      await logout();
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  const providerIds = user?.providerData?.map((p) => p.providerId) || [];
  const hasPasswordProvider = providerIds.includes('password');
  const hasGoogleProvider = providerIds.includes('google.com');

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Account authentication"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-slate-900/45 backdrop-blur-xs"
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ duration: 0.18 }}
            className="relative w-full max-w-md bg-white/95 backdrop-blur-md border border-white rounded-3xl shadow-2xl overflow-hidden max-h-[92vh] overflow-y-auto"
          >
            {/* Header */}
            <div className="bg-gradient-to-br from-indigo-500 to-violet-600 px-6 py-5 text-white flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-white/20 flex items-center justify-center">
                  <Activity className="w-5 h-5 text-white" />
                </div>
                <div>
                  <h2 className="text-base font-bold leading-tight">
                    {view === 'signin' && 'Sign In to Health Update'}
                    {view === 'signup' && 'Create Your Account'}
                    {view === 'forgot' && 'Reset Password'}
                    {view === 'verify' && 'Verify Your Email'}
                    {view === 'account' && 'Account Settings'}
                  </h2>
                  <p className="text-[11px] text-indigo-100">
                    {view === 'account' || view === 'verify'
                      ? 'Private, UID-isolated health records'
                      : 'Securely sync your personal health data'}
                  </p>
                </div>
              </div>
              <button
                onClick={onClose}
                aria-label="Close modal"
                className="p-1.5 rounded-xl hover:bg-white/20 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-5">
              {/* Sign In / Sign Up Switcher */}
              {!user && (view === 'signin' || view === 'signup') && (
                <div className="grid grid-cols-2 bg-slate-100 p-1 rounded-xl">
                  <button
                    type="button"
                    onClick={() => switchView('signin')}
                    className={`py-2 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
                      view === 'signin' ? 'bg-white text-indigo-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Sign In
                  </button>
                  <button
                    type="button"
                    onClick={() => switchView('signup')}
                    className={`py-2 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
                      view === 'signup' ? 'bg-white text-indigo-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Create Account
                  </button>
                </div>
              )}

              {/* Feedback Banners */}
              {localError && (
                <div className="bg-rose-50 border border-rose-200 rounded-xl p-3 flex items-start gap-2.5 text-xs text-rose-800">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                  <span>{localError}</span>
                </div>
              )}
              {localSuccess && (
                <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 flex items-start gap-2.5 text-xs text-emerald-800">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
                  <span>{localSuccess}</span>
                </div>
              )}

              {/* SIGN IN VIEW */}
              {!user && view === 'signin' && (
                <form onSubmit={handleSignIn} className="space-y-4">
                  <div className="space-y-1.5">
                    <label htmlFor="auth-signin-email" className="text-xs font-semibold text-slate-700">
                      Email Address
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        id="auth-signin-email"
                        type="email"
                        autoComplete="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@example.com"
                        className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:bg-white"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label htmlFor="auth-signin-password" className="text-xs font-semibold text-slate-700">
                        Password
                      </label>
                      <button
                        type="button"
                        onClick={() => switchView('forgot')}
                        className="text-xs font-semibold text-indigo-600 hover:text-indigo-700 cursor-pointer"
                      >
                        Forgot password?
                      </button>
                    </div>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        id="auth-signin-password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="current-password"
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Enter your password"
                        className="w-full pl-10 pr-10 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:bg-white"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold rounded-xl shadow-sm transition-all flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
                  >
                    {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                    Sign In
                  </button>

                  <div className="relative flex items-center py-1">
                    <div className="flex-grow border-t border-slate-200" />
                    <span className="mx-3 text-[11px] font-medium text-slate-400 uppercase">or</span>
                    <div className="flex-grow border-t border-slate-200" />
                  </div>

                  <button
                    type="button"
                    onClick={handleGoogleSignIn}
                    disabled={submitting}
                    className="w-full py-2.5 bg-white hover:bg-slate-50 border border-slate-200 text-slate-800 text-sm font-semibold rounded-xl shadow-xs transition-all flex items-center justify-center gap-2.5 disabled:opacity-60 cursor-pointer"
                  >
                    <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        fill="#4285F4"
                        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                      />
                    </svg>
                    Continue with Google
                  </button>

                  <p className="text-[11px] text-slate-500 text-center pt-1">
                    Prefer not to sign in?{' '}
                    <button
                      type="button"
                      onClick={onClose}
                      className="text-indigo-600 font-semibold hover:underline cursor-pointer"
                    >
                      Continue in Guest Mode
                    </button>
                  </p>
                </form>
              )}

              {/* SIGN UP VIEW */}
              {!user && view === 'signup' && (
                <form onSubmit={handleSignUp} className="space-y-3.5">
                  <div className="space-y-1">
                    <label htmlFor="auth-signup-name" className="text-xs font-semibold text-slate-700">
                      Full Name
                    </label>
                    <div className="relative">
                      <UserIcon className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        id="auth-signup-name"
                        type="text"
                        autoComplete="name"
                        required
                        maxLength={120}
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="Your full name"
                        className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:bg-white"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label htmlFor="auth-signup-email" className="text-xs font-semibold text-slate-700">
                      Email Address
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        id="auth-signup-email"
                        type="email"
                        autoComplete="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@example.com"
                        className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:bg-white"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label htmlFor="auth-signup-password" className="text-xs font-semibold text-slate-700">
                      Password
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        id="auth-signup-password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Create a strong password"
                        className="w-full pl-10 pr-10 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:bg-white"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-1 pt-1 text-[11px]">
                      <span className={passwordChecks.length ? 'text-emerald-600 font-medium' : 'text-slate-400'}>
                        {passwordChecks.length ? '✓' : '○'} 8+ characters
                      </span>
                      <span className={passwordChecks.upper ? 'text-emerald-600 font-medium' : 'text-slate-400'}>
                        {passwordChecks.upper ? '✓' : '○'} Uppercase letter
                      </span>
                      <span className={passwordChecks.lower ? 'text-emerald-600 font-medium' : 'text-slate-400'}>
                        {passwordChecks.lower ? '✓' : '○'} Lowercase letter
                      </span>
                      <span className={passwordChecks.number ? 'text-emerald-600 font-medium' : 'text-slate-400'}>
                        {passwordChecks.number ? '✓' : '○'} Number
                      </span>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label htmlFor="auth-signup-confirm" className="text-xs font-semibold text-slate-700">
                      Confirm Password
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        id="auth-signup-confirm"
                        type={showConfirm ? 'text' : 'password'}
                        autoComplete="new-password"
                        required
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Re-enter your password"
                        className="w-full pl-10 pr-10 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:bg-white"
                      />
                      <button
                        type="button"
                        onClick={() => setShowConfirm((v) => !v)}
                        aria-label={showConfirm ? 'Hide password' : 'Show password'}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                      >
                        {showConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold rounded-xl shadow-sm transition-all flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
                  >
                    {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                    Create Account
                  </button>

                  <p className="text-[11px] text-slate-500 text-center">
                    We will send a verification link to your email before unlocking cloud health records. Passwords are handled securely by Firebase Authentication and never stored in the database.
                  </p>
                </form>
              )}

              {/* FORGOT PASSWORD VIEW */}
              {!user && view === 'forgot' && (
                <form onSubmit={handleForgotPassword} className="space-y-4">
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Enter the email address associated with your account and we will send you a secure link to reset your password.
                  </p>
                  <div className="space-y-1.5">
                    <label htmlFor="auth-reset-email" className="text-xs font-semibold text-slate-700">
                      Email Address
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        id="auth-reset-email"
                        type="email"
                        autoComplete="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@example.com"
                        className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:bg-white"
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold rounded-xl shadow-sm transition-all flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
                  >
                    {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                    Send Reset Link
                  </button>
                  <button
                    type="button"
                    onClick={() => switchView('signin')}
                    className="w-full py-2 text-xs font-semibold text-slate-600 hover:text-indigo-700 cursor-pointer"
                  >
                    Back to Sign In
                  </button>
                </form>
              )}

              {/* VERIFY EMAIL VIEW */}
              {user && view === 'verify' && (
                <div className="space-y-4 text-center">
                  <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600">
                    <MailCheck className="w-7 h-7" />
                  </div>
                  <div className="space-y-1.5">
                    <h3 className="text-base font-bold text-slate-900">Check Your Inbox</h3>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      We sent a verification link to <strong>{user.email}</strong>. Click the link, then press the button below to unlock your private health records.
                    </p>
                  </div>
                  <div className="space-y-2.5">
                    <button
                      type="button"
                      onClick={handleCheckVerification}
                      disabled={submitting}
                      className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold rounded-xl shadow-sm flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
                    >
                      <RefreshCw className={`w-4 h-4 ${submitting ? 'animate-spin' : ''}`} />
                      I've Verified My Email
                    </button>
                    <button
                      type="button"
                      onClick={handleResendVerification}
                      disabled={submitting || resendCooldown > 0}
                      className="w-full py-2.5 bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-xs font-semibold rounded-xl disabled:opacity-60 cursor-pointer"
                    >
                      {resendCooldown > 0 ? `Resend Email (${resendCooldown}s)` : 'Resend Verification Email'}
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={handleLogout}
                    disabled={submitting}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-600 hover:text-rose-700 cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Sign Out
                  </button>
                </div>
              )}

              {/* ACCOUNT MANAGEMENT VIEW */}
              {user && view === 'account' && (
                <div className="space-y-5">
                  <div className="flex items-center gap-3.5 bg-slate-50 border border-slate-200/80 rounded-2xl p-4">
                    {user.photoURL ? (
                      <img
                        src={user.photoURL}
                        alt={user.displayName || 'Account'}
                        referrerPolicy="no-referrer"
                        className="w-12 h-12 rounded-full border border-indigo-200 object-cover shrink-0"
                      />
                    ) : (
                      <div className="w-12 h-12 rounded-full bg-indigo-100 text-indigo-700 flex items-center justify-center text-lg font-bold shrink-0">
                        {(user.displayName || user.email || 'U').charAt(0).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold text-slate-900 truncate">
                        {user.displayName || 'Health Update User'}
                      </p>
                      <p className="text-xs text-slate-500 truncate">{user.email || 'No email'}</p>
                      <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                        {isEmailVerified ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-semibold">
                            <ShieldCheck className="w-3 h-3" />
                            Email Verified
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-700 text-[10px] font-semibold">
                            <ShieldAlert className="w-3 h-3" />
                            Verification Pending
                          </span>
                        )}
                        {hasGoogleProvider && (
                          <span className="px-2 py-0.5 rounded-full bg-indigo-50 border border-indigo-200 text-indigo-700 text-[10px] font-semibold">
                            Google
                          </span>
                        )}
                        {hasPasswordProvider && (
                          <span className="px-2 py-0.5 rounded-full bg-slate-100 border border-slate-200 text-slate-600 text-[10px] font-semibold">
                            Email/Password
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    {!isEmailVerified && (
                      <button
                        type="button"
                        onClick={() => switchView('verify')}
                        className="w-full py-2.5 bg-amber-500 hover:bg-amber-600 text-white text-xs font-semibold rounded-xl flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <MailCheck className="w-4 h-4" />
                        Verify Email Address
                      </button>
                    )}

                    {hasPasswordProvider && user.email && (
                      <button
                        type="button"
                        onClick={handleAccountResetPassword}
                        disabled={submitting}
                        className="w-full py-2.5 bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-xs font-semibold rounded-xl flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                      >
                        <KeyRound className="w-4 h-4 text-indigo-600" />
                        Send Password Reset Email
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={handleLogout}
                      disabled={submitting}
                      className="w-full py-2.5 bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-semibold rounded-xl flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                    >
                      <LogOut className="w-4 h-4" />
                      Sign Out
                    </button>
                  </div>

                  <p className="text-[11px] text-slate-500 text-center leading-relaxed">
                    Your personal records are isolated under your private account and cleared from memory when you sign out.
                  </p>
                </div>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
