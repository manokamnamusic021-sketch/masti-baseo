import React, { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext.js';
import { useToast } from './Toast.js';
import { Button } from '@/components/ui/button';
import {
  X,
  Lock,
  Mail,
  User as UserIcon,
  ShieldCheck,
  Sparkles,
  ArrowRight,
  Eye,
  EyeOff,
  RotateCcw,
  AlertTriangle,
} from 'lucide-react';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialMode?: 'login' | 'register';
}

export const AuthModal: React.FC<AuthModalProps> = ({ isOpen, onClose, initialMode = 'login' }) => {
  const [mode, setMode] = useState<'login' | 'register' | 'recover'>(initialMode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [recoveryNotice, setRecoveryNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const { login, register, sendPasswordReset, signInWithFirebaseGoogle } = useAuth();
  const { showToast } = useToast();

  useEffect(() => {
    if (isOpen) {
      setMode(initialMode);
      setRecoveryNotice(null);
      setPassword('');
    }
  }, [isOpen, initialMode]);

  if (!isOpen) return null;

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setLoading(true);
    setRecoveryNotice(null);

    if (mode === 'login') {
      const result = await login(email, password);
      if (result.success) {
        showToast('success', 'Welcome back!', 'Your MastiBase account is ready.');
        onClose();
      } else {
        showToast('error', 'Login failed', result.error || 'Check your email and password.');
      }
    } else if (mode === 'register') {
      const result = await register(name, email, password);
      if (result.success) {
        showToast(
          result.pendingConfirmation ? 'info' : 'success',
          result.pendingConfirmation ? 'Confirm your email' : 'Account created',
          result.pendingConfirmation
            ? `A confirmation link was sent to ${email.trim()}. Open it to finish setup.`
            : 'Your MastiBase account is ready.',
        );
        onClose();
      } else {
        showToast('error', 'Registration failed', result.error || 'Could not create your account.');
      }
    } else {
      const result = await sendPasswordReset(email);
      if (result.success) {
        showToast('success', 'Recovery link sent', `Check ${email.trim()} for a password reset link.`);
        onClose();
      } else {
        setRecoveryNotice(result.error || 'Could not send a recovery link.');
        showToast('error', 'Recovery failed', result.error || 'Could not send a recovery link.');
      }
    }
    setLoading(false);
  };

  const handleGoogleSignIn = async () => {
    setLoading(true);
    const result = await signInWithFirebaseGoogle();
    if (result.success) {
      showToast('success', 'Google sign-in complete', 'Your MastiBase account is ready.');
      onClose();
    } else {
      showToast('error', 'Google sign-in failed', result.error || 'Could not complete Google sign-in.');
    }
    setLoading(false);
  };

  const handleSendPasswordReset = async () => {
    if (!email.trim()) {
      showToast('error', 'Email required', 'Enter your email address first.');
      return;
    }
    setLoading(true);
    const result = await sendPasswordReset(email);
    if (result.success) {
      showToast('success', 'Reset link sent', `Check ${email.trim()} for a password reset link.`);
    } else {
      showToast('error', 'Reset failed', result.error || 'Could not send a reset link.');
    }
    setLoading(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-md animate-in fade-in duration-200">
      <div className="relative w-full max-w-md overflow-hidden rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-2xl sm:p-8">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Close sign-in window"
          onClick={onClose}
          className="absolute right-4 top-4 text-slate-400 hover:text-slate-100"
        >
          <X className="h-5 w-5" />
        </Button>

        <div className="mb-5 text-center">
          <div className="mb-3 inline-flex h-12 w-12 items-center justify-center rounded-xl bg-gradient-to-tr from-indigo-600 to-cyan-500 text-white shadow-lg shadow-indigo-500/25">
            <Sparkles className="h-6 w-6" />
          </div>
          <h2 className="text-2xl font-bold tracking-tight text-white">MastiBase Account</h2>
          <p className="mt-1 flex items-center justify-center gap-1 text-xs text-slate-400">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
            <span>Har account ka data aur API key alag-alag aur secure rehta hai.</span>
          </p>
        </div>

        <Button
          type="button"
          onClick={handleGoogleSignIn}
          disabled={loading}
          variant="outline"
          className="mb-4 w-full py-3 font-semibold"
        >
          <svg aria-hidden="true" className="h-[18px] w-[18px]" viewBox="0 0 24 24">
            <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z" />
            <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z" />
            <path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z" />
            <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z" />
          </svg>
          <span>Continue with Google</span>
        </Button>

        <div className="relative mb-4 flex items-center py-1.5">
          <div className="flex-grow border-t border-slate-800" />
          <span className="mx-3 flex-shrink text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            Or use email and password
          </span>
          <div className="flex-grow border-t border-slate-800" />
        </div>

        <div className="mb-4 grid grid-cols-3 gap-1 rounded-xl border border-slate-800/80 bg-slate-950 p-1">
          {(['login', 'register', 'recover'] as const).map((nextMode) => (
            <button
              key={nextMode}
              type="button"
              onClick={() => {
                setMode(nextMode);
                setRecoveryNotice(null);
                setPassword('');
              }}
              className={`rounded-lg py-1.5 text-xs font-semibold transition-all ${
                mode === nextMode ? 'bg-slate-800 text-white shadow' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {nextMode === 'login' ? 'Sign In' : nextMode === 'register' ? 'Register' : 'Recover'}
            </button>
          ))}
        </div>

        {mode === 'recover' && (
          <div className="mb-4 flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
            <div>
              <p className="font-bold text-amber-300">Account recovery</p>
              <p className="mt-0.5 text-[11px] leading-relaxed text-amber-100/90">
                {recoveryNotice || 'We’ll send a password reset link to your email. Existing records reconnect only after your verified email matches the imported account.'}
              </p>
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {mode === 'register' && (
            <label className="block text-xs font-medium text-slate-300">
              Full Name
              <span className="relative mt-1 block">
                <UserIcon className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  required
                  placeholder="Apna naam likhein"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  className="w-full rounded-xl border border-slate-700/80 bg-slate-950/70 py-2.5 pl-10 pr-4 text-sm text-slate-100 placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                />
              </span>
            </label>
          )}

          <label className="block text-xs font-medium text-slate-300">
            Email Address
            <span className="relative mt-1 block">
              <Mail className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="email"
                required
                autoComplete="email"
                placeholder="your-name@example.com"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className="w-full rounded-xl border border-slate-700/80 bg-slate-950/70 py-2.5 pl-10 pr-4 text-sm text-slate-100 placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
              />
            </span>
          </label>

          {mode !== 'recover' && (
            <div>
              <div className="mb-1 flex items-center justify-between">
                <label className="block text-xs font-medium text-slate-300" htmlFor="mastibase-password">Password</label>
                {mode === 'login' && (
                  <button type="button" onClick={handleSendPasswordReset} className="text-[11px] font-medium text-indigo-400 hover:underline">
                    Forgot password?
                  </button>
                )}
              </div>
              <span className="relative block">
                <Lock className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="mastibase-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  placeholder="••••••••"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  className="w-full rounded-xl border border-slate-700/80 bg-slate-950/70 py-2.5 pl-10 pr-10 text-sm text-slate-100 placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                />
                <button
                  type="button"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  onClick={() => setShowPassword((value) => !value)}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </span>
            </div>
          )}

          <Button
            type="submit"
            disabled={loading}
            className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-cyan-600 py-3 text-sm font-semibold text-white shadow-lg shadow-indigo-600/20 hover:from-indigo-500 hover:to-cyan-500"
          >
            {loading ? (
              <span className="h-5 w-5 animate-spin rounded-full border-2 border-white/30 border-t-white" />
            ) : (
              <>
                <span>{mode === 'login' ? 'Sign In' : mode === 'register' ? 'Create Account' : 'Send Recovery Link'}</span>
                <ArrowRight className="h-4 w-4" />
              </>
            )}
          </Button>
        </form>
      </div>
    </div>
  );
};
