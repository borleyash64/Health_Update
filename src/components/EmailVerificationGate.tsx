import React, { useState, useEffect } from 'react';
import { MailCheck, RefreshCw, LogOut, ShieldAlert, CheckCircle2, AlertCircle, Send } from 'lucide-react';
import { useHealthData } from '../context/HealthDataContext';

interface EmailVerificationGateProps {
  compact?: boolean;
  onOpenAccount?: () => void;
}

export function EmailVerificationGate({ compact = false, onOpenAccount }: EmailVerificationGateProps) {
  const { user, resendVerificationEmail, refreshEmailVerification, logout } = useHealthData();
  const [checking, setChecking] = useState(false);
  const [sending, setSending] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  const handleCheckVerified = async () => {
    setError('');
    setMessage('');
    setChecking(true);
    try {
      const verified = await refreshEmailVerification();
      if (verified) {
        setMessage('Email verified! Loading your private health records...');
      } else {
        setMessage('Your email is not verified yet. Please click the verification link in your inbox (check spam/junk too) and try again.');
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to verify email status right now.');
    } finally {
      setChecking(false);
    }
  };

  const handleResend = async () => {
    if (cooldown > 0) return;
    setError('');
    setMessage('');
    setSending(true);
    try {
      await resendVerificationEmail();
      setCooldown(60);
      setMessage('Verification email sent! Please check your inbox and spam folder.');
    } catch (err: any) {
      setError(err?.message || 'Could not resend verification email. Please wait a moment and try again.');
    } finally {
      setSending(false);
    }
  };

  if (compact) {
    return (
      <div className="bg-amber-50/90 border border-amber-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-amber-900 shadow-sm">
        <div className="flex items-start gap-2.5 text-xs">
          <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold">Verify your email to unlock personal health records</p>
            <p className="text-amber-800 mt-0.5">
              We sent a verification link to <strong>{user?.email || 'your email'}</strong>.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            onClick={handleCheckVerified}
            disabled={checking}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold rounded-xl cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} />
            {checking ? 'Checking...' : "I've Verified"}
          </button>
          <button
            onClick={handleResend}
            disabled={sending || cooldown > 0}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-amber-100 border border-amber-300 text-amber-900 text-xs font-semibold rounded-xl cursor-pointer disabled:opacity-60"
          >
            <Send className="w-3.5 h-3.5" />
            {cooldown > 0 ? `Resend (${cooldown}s)` : 'Resend Email'}
          </button>
          {onOpenAccount && (
            <button
              onClick={onOpenAccount}
              className="text-xs font-semibold text-amber-800 underline px-1 cursor-pointer"
            >
              Account
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="glass-card rounded-3xl p-8 md:p-10 max-w-xl mx-auto text-center space-y-5 shadow-lg border border-amber-200/70">
      <div className="w-16 h-16 mx-auto rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600 shadow-sm">
        <MailCheck className="w-8 h-8" />
      </div>

      <div className="space-y-2">
        <h2 className="text-xl font-bold text-slate-900">Email Verification Required</h2>
        <p className="text-sm text-slate-600 leading-relaxed">
          To protect your private medical records, please verify your email address before accessing your health profile, reports, medications, or history.
        </p>
        <p className="text-xs font-semibold text-slate-800 bg-slate-100 rounded-xl px-4 py-2 inline-block">
          {user?.email || 'Your email address'}
        </p>
      </div>

      {message && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 flex items-center gap-2 text-xs text-emerald-800 text-left">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{message}</span>
        </div>
      )}

      {error && (
        <div className="bg-rose-50 border border-rose-200 rounded-xl p-3 flex items-center gap-2 text-xs text-rose-800 text-left">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="flex flex-col sm:flex-row gap-3 justify-center pt-1">
        <button
          onClick={handleCheckVerified}
          disabled={checking}
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold rounded-xl shadow-sm transition-all cursor-pointer disabled:opacity-60"
        >
          <RefreshCw className={`w-4 h-4 ${checking ? 'animate-spin' : ''}`} />
          {checking ? 'Checking Status...' : "I've Verified My Email"}
        </button>
        <button
          onClick={handleResend}
          disabled={sending || cooldown > 0}
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-sm font-semibold rounded-xl transition-all cursor-pointer disabled:opacity-60"
        >
          <Send className="w-4 h-4" />
          {sending ? 'Sending...' : cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend Verification Email'}
        </button>
      </div>

      <div className="pt-2 border-t border-slate-200/70 flex flex-col sm:flex-row items-center justify-center gap-3 text-xs text-slate-500">
        <span>Signed in with the wrong account?</span>
        <button
          onClick={logout}
          className="inline-flex items-center gap-1.5 text-rose-600 hover:text-rose-700 font-semibold cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          Sign Out
        </button>
      </div>
    </div>
  );
}
