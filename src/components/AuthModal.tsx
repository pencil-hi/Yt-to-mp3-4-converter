import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Eye,
  EyeOff,
  Loader2,
  MailCheck,
  X,
} from 'lucide-react';
import {
  validateLogInInput,
  validateSignUpInput,
  validateVerificationCodeInput,
  type AuthMode,
} from '../utils/authForm';

interface AuthModalProps {
  isOpen: boolean;
  mode: AuthMode;
  isBusy: boolean;
  error: string | null;
  onChangeMode: (mode: AuthMode) => void;
  onSubmitLogIn: (email: string, password: string) => Promise<void>;
  onRequestSignUpCode: (
    displayName: string,
    email: string,
    password: string,
  ) => Promise<{ ok: boolean; cooldownSeconds?: number }>;
  onVerifySignUpCode: (code: string) => Promise<void>;
  onResendSignUpCode: () => Promise<{ ok: boolean; cooldownSeconds?: number }>;
  onCancelSignUpVerification: () => void;
  onContinueWithGoogle: () => Promise<void>;
  onClearError: () => void;
  onClose: () => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  mode,
  isBusy,
  error,
  onChangeMode,
  onSubmitLogIn,
  onRequestSignUpCode,
  onVerifySignUpCode,
  onResendSignUpCode,
  onCancelSignUpVerification,
  onContinueWithGoogle,
  onClearError,
  onClose,
}) => {
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [signUpStep, setSignUpStep] = useState<'details' | 'verify'>('details');
  const [verificationCode, setVerificationCode] = useState('');
  const [resendCooldown, setResendCooldown] = useState(0);
  const [resendNotice, setResendNotice] = useState<string | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setValidationError(null);
    setResendNotice(null);
    setSignUpStep('details');
    setVerificationCode('');
    setResendCooldown(0);
    setPassword('');
    setConfirmPassword('');
    setShowPassword(false);
  }, [isOpen, mode]);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldown]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isBusy) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isBusy, onClose]);

  if (!isOpen) {
    return null;
  }

  const displayedError = validationError || error;
  const isSignUp = mode === 'signup';
  const isVerifyStep = isSignUp && signUpStep === 'verify';

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setValidationError(null);
    setResendNotice(null);
    onClearError();

    if (isVerifyStep) {
      const codeError = validateVerificationCodeInput(verificationCode);
      if (codeError) {
        setValidationError(codeError);
        return;
      }
      await onVerifySignUpCode(verificationCode.trim());
      return;
    }

    if (isSignUp) {
      const msg = validateSignUpInput({
        displayName,
        email,
        password,
        confirmPassword,
      });
      if (msg) {
        setValidationError(msg);
        return;
      }
      const result = await onRequestSignUpCode(
        displayName.trim(),
        email.trim(),
        password,
      );
      if (result.ok) {
        setVerificationCode('');
        setResendCooldown(result.cooldownSeconds ?? 30);
        setSignUpStep('verify');
      }
      return;
    }

    const msg = validateLogInInput({ email, password });
    if (msg) {
      setValidationError(msg);
      return;
    }
    await onSubmitLogIn(email.trim(), password);
  };

  const handleResendCode = async () => {
    setValidationError(null);
    setResendNotice(null);
    onClearError();
    const result = await onResendSignUpCode();
    if (result.ok) {
      setResendCooldown(result.cooldownSeconds ?? 30);
      setResendNotice(`Sent a new 6-digit code to ${email.trim()}.`);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 px-4 py-6"
      onClick={(event) => {
        if (event.target === event.currentTarget && !isBusy) {
          onClose();
        }
      }}
    >
      <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2
              id="auth-modal-title"
              className="font-display text-xl font-bold text-slate-900"
            >
              {isVerifyStep
                ? 'Verify your email'
                : isSignUp
                  ? 'Create your account'
                  : 'Log in to Youtube to MP4 Converter'}
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              {isVerifyStep
                ? `Enter the 6-digit verification code sent to ${email.trim()}.`
                : isSignUp
                  ? 'We will email you a 6-digit code to verify your address before creating your account.'
                  : 'Access your saved MP4 videos and sync new conversions.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isBusy}
            aria-label="Close authentication modal"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {!isVerifyStep && (
          <div
            role="tablist"
            aria-label="Account authentication mode"
            className="mt-5 grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={!isSignUp}
              disabled={isBusy}
              onClick={() => {
                onClearError();
                onCancelSignUpVerification();
                setValidationError(null);
                onChangeMode('login');
              }}
              className={`min-h-[38px] rounded-md px-3 py-1.5 text-sm font-medium transition-colors whitespace-nowrap ${
                !isSignUp
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Log In
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={isSignUp}
              disabled={isBusy}
              onClick={() => {
                onClearError();
                setValidationError(null);
                onChangeMode('signup');
              }}
              className={`min-h-[38px] rounded-md px-3 py-1.5 text-sm font-medium transition-colors whitespace-nowrap ${
                isSignUp
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Sign Up
            </button>
          </div>
        )}

        {displayedError && (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs leading-relaxed text-red-800"
          >
            <AlertCircle
              className="mt-0.5 h-4 w-4 shrink-0 text-red-600"
              aria-hidden="true"
            />
            <span>{displayedError}</span>
          </div>
        )}

        {resendNotice && !displayedError && (
          <div
            role="status"
            className="mt-4 flex items-start gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs leading-relaxed text-emerald-900"
          >
            <MailCheck
              className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600"
              aria-hidden="true"
            />
            <span>{resendNotice}</span>
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} noValidate className="mt-4 space-y-3.5">
          {isVerifyStep ? (
            <>
              <div>
                <label
                  htmlFor="auth-verification-code"
                  className="block text-xs font-medium text-slate-700"
                >
                  6-Digit Email Code
                </label>
                <input
                  id="auth-verification-code"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={verificationCode}
                  onChange={(event) => {
                    const digitsOnly = event.target.value.replace(/\D/g, '').slice(0, 6);
                    setVerificationCode(digitsOnly);
                    if (validationError) setValidationError(null);
                  }}
                  placeholder="000000"
                  className="mt-1.5 min-h-[48px] w-full rounded-lg border border-slate-300 bg-white px-4 py-2 text-center font-mono text-lg font-semibold tracking-[0.35em] text-slate-900 placeholder:tracking-normal placeholder:font-normal placeholder:text-slate-400 focus:border-red-600 focus:outline-none focus:ring-2 focus:ring-red-600/20 tabular-nums"
                />
              </div>

              <button
                type="submit"
                disabled={isBusy}
                className="mt-2 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-red-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-60 transition-colors"
              >
                {isBusy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                <span>{isBusy ? 'Verifying & Creating Account...' : 'Verify & Create Account'}</span>
              </button>

              <div className="flex items-center justify-between gap-3 pt-1 text-xs">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => {
                    onClearError();
                    setValidationError(null);
                    setResendNotice(null);
                    onCancelSignUpVerification();
                    setSignUpStep('details');
                  }}
                  className="inline-flex items-center gap-1 font-medium text-slate-600 hover:text-slate-900"
                >
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  Edit email
                </button>

                <button
                  type="button"
                  disabled={isBusy || resendCooldown > 0}
                  onClick={() => void handleResendCode()}
                  className="font-medium text-slate-700 underline underline-offset-4 hover:text-red-600 disabled:cursor-not-allowed disabled:text-slate-400 disabled:no-underline"
                >
                  {resendCooldown > 0 ? `Resend code in ${resendCooldown}s` : 'Resend code'}
                </button>
              </div>
            </>
          ) : (
            <>
              {isSignUp && (
                <div>
                  <label
                    htmlFor="auth-name"
                    className="block text-xs font-medium text-slate-700"
                  >
                    Name
                  </label>
                  <input
                    id="auth-name"
                    type="text"
                    autoComplete="name"
                    maxLength={120}
                    value={displayName}
                    onChange={(event) => {
                      setDisplayName(event.target.value);
                      if (validationError) setValidationError(null);
                    }}
                    placeholder="Alex Mercer"
                    className="mt-1.5 min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-red-600 focus:outline-none focus:ring-2 focus:ring-red-600/20"
                  />
                </div>
              )}

              <div>
                <label
                  htmlFor="auth-email"
                  className="block text-xs font-medium text-slate-700"
                >
                  Email Address
                </label>
                <input
                  id="auth-email"
                  type="email"
                  autoComplete="email"
                  maxLength={254}
                  value={email}
                  onChange={(event) => {
                    setEmail(event.target.value);
                    if (validationError) setValidationError(null);
                  }}
                  placeholder="you@example.com"
                  className="mt-1.5 min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-red-600 focus:outline-none focus:ring-2 focus:ring-red-600/20"
                />
              </div>

              <div>
                <label
                  htmlFor="auth-password"
                  className="block text-xs font-medium text-slate-700"
                >
                  Password
                </label>
                <div className="relative mt-1.5 flex items-center">
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={isSignUp ? 'new-password' : 'current-password'}
                    value={password}
                    onChange={(event) => {
                      setPassword(event.target.value);
                      if (validationError) setValidationError(null);
                    }}
                    placeholder={isSignUp ? 'At least 6 characters' : 'Enter your password'}
                    className="min-h-[42px] w-full rounded-lg border border-slate-300 bg-white pl-3 pr-10 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-red-600 focus:outline-none focus:ring-2 focus:ring-red-600/20"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2 inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              {isSignUp && (
                <div>
                  <label
                    htmlFor="auth-confirm-password"
                    className="block text-xs font-medium text-slate-700"
                  >
                    Confirm Password
                  </label>
                  <input
                    id="auth-confirm-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(event) => {
                      setConfirmPassword(event.target.value);
                      if (validationError) setValidationError(null);
                    }}
                    placeholder="Re-enter your password"
                    className="mt-1.5 min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-red-600 focus:outline-none focus:ring-2 focus:ring-red-600/20"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={isBusy}
                className="mt-2 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-red-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-60 transition-colors"
              >
                {isBusy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                <span>
                  {isBusy
                    ? isSignUp
                      ? 'Sending Verification Code...'
                      : 'Logging In...'
                    : isSignUp
                      ? 'Send Verification Code'
                      : 'Log In'}
                </span>
              </button>
            </>
          )}
        </form>

        {!isVerifyStep && (
          <>
            <div className="my-4 flex items-center gap-3">
              <div className="h-px flex-1 bg-slate-200" />
              <span className="text-xs text-slate-400">or</span>
              <div className="h-px flex-1 bg-slate-200" />
            </div>

            <button
              type="button"
              disabled={isBusy}
              onClick={() => void onContinueWithGoogle()}
              className="inline-flex min-h-[42px] w-full items-center justify-center gap-2.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60 transition-colors"
            >
              <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.45c-.28 1.49-1.12 2.75-2.38 3.6v2.98h3.85c2.25-2.07 3.57-5.13 3.57-8.61z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.95-1.07 7.93-2.9l-3.85-2.98c-1.07.72-2.44 1.15-4.08 1.15-3.14 0-5.8-2.12-6.75-4.97H1.28v3.08A12 12 0 0 0 12 24z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.25 14.3A7.2 7.2 0 0 1 4.88 12c0-.8.14-1.57.37-2.3V6.62H1.28A12 12 0 0 0 0 12c0 1.93.46 3.76 1.28 5.38l3.97-3.08z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.75c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.62l3.97 3.08c.95-2.85 3.61-4.95 6.75-4.95z"
                />
              </svg>
              <span>Continue with Google</span>
            </button>
          </>
        )}
      </div>
    </div>
  );
};
