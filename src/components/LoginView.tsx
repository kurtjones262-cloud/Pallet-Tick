import React, { useState, useRef } from 'react';
import {
  Lock,
  AlertTriangle,
  ShieldAlert,
  Loader2,
  Building2,
  UserPlus,
  ChevronRight,
  Eye,
  EyeOff,
  Hash,
  Delete,
  Grid3X3,
  X,
} from 'lucide-react';
import { apiLogin } from '../services/palletTrackApi';
import { UserAccount } from '../types/delivery';
import { PartTrackLogo } from './PartTrackLogo';

interface LoginViewProps {
  onLoginSuccess: (user: UserAccount, requiresBusinessSelection?: boolean) => void;
  onOpenSetupAdmin?: () => void;
  onOpenCreateBusiness?: () => void;
  onOpenAcceptInvite?: () => void;
  isModalOpen?: boolean;
  hasAdmin?: boolean;
}

export const LoginView: React.FC<LoginViewProps> = ({
  onLoginSuccess,
  onOpenSetupAdmin,
  onOpenCreateBusiness,
  onOpenAcceptInvite,
  hasAdmin = true,
}) => {
  const [employeeId, setEmployeeId] = useState('');
  const [passcode, setPasscode] = useState('');
  const [showPasscode, setShowPasscode] = useState(false);
  const [showKeypad, setShowKeypad] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isLockedOut, setIsLockedOut] = useState(false);

  const employeeIdInputRef = useRef<HTMLInputElement>(null);
  const passcodeInputRef = useRef<HTMLInputElement>(null);

  const clearError = () => {
    if (errorMessage) setErrorMessage(null);
    if (isLockedOut) setIsLockedOut(false);
  };

  const handleEmployeeIdChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setEmployeeId(e.target.value.toUpperCase());
    clearError();
  };

  const handlePasscodeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const digitsOnly = e.target.value.replace(/\D/g, '').slice(0, 4);
    setPasscode(digitsOnly);
    clearError();
  };

  const handleDigitClick = (digit: string) => {
    if (isLoading) return;
    clearError();
    setPasscode((prev) => (prev.length < 4 ? prev + digit : prev));
  };

  const handleKeypadBackspace = () => {
    if (isLoading) return;
    clearError();
    setPasscode((prev) => prev.slice(0, -1));
  };

  const handleKeypadClear = () => {
    if (isLoading) return;
    clearError();
    setPasscode('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoading) return;

    const cleanId = employeeId.trim().toUpperCase();
    const cleanPasscode = passcode.trim();

    if (!cleanId) {
      setErrorMessage('Enter your Employee ID to continue.');
      employeeIdInputRef.current?.focus();
      return;
    }

    if (!/^\d{4}$/.test(cleanPasscode)) {
      setErrorMessage('Enter your 4-digit numeric passcode.');
      passcodeInputRef.current?.focus();
      return;
    }

    setIsLoading(true);
    setErrorMessage(null);
    setIsLockedOut(false);

    try {
      const response = await apiLogin(cleanId, cleanPasscode);
      onLoginSuccess(response.user, Boolean(response.requiresBusinessSelection));
    } catch (err: any) {
      const msg = err?.message || 'Invalid Employee ID or passcode.';
      setErrorMessage(msg);
      setIsLockedOut(err?.code === 'ACCOUNT_LOCKED' || err?.status === 429);
      setPasscode('');
      passcodeInputRef.current?.focus();
    } finally {
      setIsLoading(false);
    }
  };

  const canSubmit = !isLoading && employeeId.trim().length > 0 && passcode.length === 4;

  return (
    <div className="min-h-dvh w-full bg-[var(--pt-bg,#080B12)] text-[var(--pt-text,#FFFFFF)] flex flex-col justify-between px-4 py-6 sm:px-6 relative overflow-x-hidden">
      {/* Subtle ambient background depth */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 overflow-hidden"
      >
        <div className="absolute -top-32 left-1/2 -translate-x-1/2 w-[560px] h-[260px] rounded-full bg-[var(--pt-primary,#A020F0)]/[0.08] blur-[110px]" />
      </div>

      {/* Top Brand Header */}
      <header className="w-full max-w-[420px] mx-auto flex items-center justify-center pt-1 relative z-10">
        <PartTrackLogo size="md" showTagline />
      </header>

      {/* Main Sign-In Card */}
      <main className="w-full max-w-[420px] mx-auto my-auto py-6 relative z-10">
        <div className="bg-[var(--pt-card,#15182A)] border border-[var(--pt-border,#29243D)] rounded-2xl p-6 shadow-2xl">
          {/* Card Title */}
          <div className="mb-4">
            <h1 className="text-xl font-bold tracking-tight text-[var(--pt-text,#FFFFFF)]">
              Sign in to PartTrack
            </h1>
            <p className="text-xs text-[var(--pt-text-secondary,#A3A8BD)] mt-1">
              Use your Employee ID and 4-digit passcode.
            </p>
          </div>

          {/* Fixed-height status/error area so layout & keypad never shift */}
          <div className="h-[52px] mb-3 flex items-center" aria-live="polite">
            {errorMessage && (
              <div
                role="alert"
                className={`w-full px-3 py-2 rounded-xl border text-xs leading-snug flex items-center gap-2.5 ${
                  isLockedOut
                    ? 'bg-amber-500/12 border-amber-500/40 text-amber-200'
                    : 'bg-[#EF4444]/12 border-[#EF4444]/40 text-red-200'
                }`}
              >
                {isLockedOut ? (
                  <ShieldAlert className="w-4 h-4 shrink-0 text-amber-400" />
                ) : (
                  <AlertTriangle className="w-4 h-4 shrink-0 text-[#EF4444]" />
                )}
                <span className="line-clamp-2">{errorMessage}</span>
              </div>
            )}
          </div>

          {/* Employee ID + Passcode Form */}
          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            {/* Employee ID */}
            <div>
              <label
                htmlFor="login-employee-id"
                className="block text-[11px] font-mono font-semibold uppercase tracking-wider text-[var(--pt-text-secondary,#A3A8BD)] mb-1.5"
              >
                Employee ID
              </label>
              <div className="relative">
                <Hash className="w-4 h-4 text-[var(--pt-text-muted,#737B94)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  ref={employeeIdInputRef}
                  id="login-employee-id"
                  name="employeeId"
                  type="text"
                  autoComplete="username"
                  autoCapitalize="characters"
                  autoCorrect="off"
                  spellCheck={false}
                  value={employeeId}
                  onChange={handleEmployeeIdChange}
                  disabled={isLoading}
                  placeholder="e.g. EMP-01"
                  className="w-full h-12 pl-10 pr-10 rounded-xl bg-[var(--pt-input-bg,#080B12)] border border-[var(--pt-border,#29243D)] focus:border-[var(--pt-primary,#A020F0)] focus:outline-none text-sm font-mono uppercase tracking-wider text-[var(--pt-text,#FFFFFF)] placeholder:text-[var(--pt-text-muted,#737B94)] transition-colors"
                />
                {employeeId && !isLoading && (
                  <button
                    type="button"
                    onClick={() => {
                      setEmployeeId('');
                      clearError();
                      employeeIdInputRef.current?.focus();
                    }}
                    aria-label="Clear Employee ID"
                    className="w-8 h-8 rounded-lg text-[var(--pt-text-muted,#737B94)] hover:text-white flex items-center justify-center absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer transition-colors"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>

            {/* Passcode */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="login-passcode"
                  className="block text-[11px] font-mono font-semibold uppercase tracking-wider text-[var(--pt-text-secondary,#A3A8BD)]"
                >
                  Passcode
                </label>
                <button
                  type="button"
                  onClick={() => setShowKeypad((prev) => !prev)}
                  className="inline-flex items-center gap-1 text-[11px] font-mono text-[var(--pt-text-secondary,#A3A8BD)] hover:text-white cursor-pointer transition-colors"
                >
                  <Grid3X3 className="w-3.5 h-3.5" />
                  <span>{showKeypad ? 'Hide Keypad' : 'Touch Keypad'}</span>
                </button>
              </div>
              <div className="relative">
                <Lock className="w-4 h-4 text-[var(--pt-text-muted,#737B94)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  ref={passcodeInputRef}
                  id="login-passcode"
                  name="passcode"
                  type={showPasscode ? 'text' : 'password'}
                  inputMode="numeric"
                  pattern="[0-9]*"
                  autoComplete="current-password"
                  maxLength={4}
                  value={passcode}
                  onChange={handlePasscodeChange}
                  disabled={isLoading}
                  placeholder="4-digit passcode"
                  className="w-full h-12 pl-10 pr-11 rounded-xl bg-[var(--pt-input-bg,#080B12)] border border-[var(--pt-border,#29243D)] focus:border-[var(--pt-primary,#A020F0)] focus:outline-none text-sm font-mono tracking-[0.35em] text-[var(--pt-text,#FFFFFF)] placeholder:tracking-normal placeholder:font-sans placeholder:text-[var(--pt-text-muted,#737B94)] transition-colors"
                />
                <button
                  type="button"
                  onClick={() => setShowPasscode((prev) => !prev)}
                  aria-label={showPasscode ? 'Hide passcode' : 'Show passcode'}
                  className="w-8 h-8 rounded-lg text-[var(--pt-text-muted,#737B94)] hover:text-white flex items-center justify-center absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer transition-colors"
                >
                  {showPasscode ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>

              {/* Optional Compact Touchscreen Keypad for Warehouse Terminals */}
              {showKeypad && (
                <div className="grid grid-cols-3 gap-2 pt-3">
                  {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
                    <button
                      key={digit}
                      type="button"
                      disabled={isLoading}
                      onClick={() => handleDigitClick(digit)}
                      className="h-11 rounded-xl bg-[var(--pt-bg,#080B12)] hover:bg-[var(--pt-bg-secondary,#101321)] active:scale-[0.98] border border-[var(--pt-border,#29243D)] text-base font-mono font-bold text-white cursor-pointer transition-all disabled:opacity-50"
                    >
                      {digit}
                    </button>
                  ))}
                  <button
                    type="button"
                    disabled={isLoading || passcode.length === 0}
                    onClick={handleKeypadClear}
                    className="h-11 rounded-xl bg-[var(--pt-bg,#080B12)] hover:bg-[var(--pt-bg-secondary,#101321)] border border-[var(--pt-border,#29243D)] text-[11px] font-mono font-semibold uppercase text-[var(--pt-text-secondary,#A3A8BD)] hover:text-white cursor-pointer transition-colors disabled:opacity-40"
                  >
                    Clear
                  </button>
                  <button
                    type="button"
                    disabled={isLoading}
                    onClick={() => handleDigitClick('0')}
                    className="h-11 rounded-xl bg-[var(--pt-bg,#080B12)] hover:bg-[var(--pt-bg-secondary,#101321)] active:scale-[0.98] border border-[var(--pt-border,#29243D)] text-base font-mono font-bold text-white cursor-pointer transition-all disabled:opacity-50"
                  >
                    0
                  </button>
                  <button
                    type="button"
                    disabled={isLoading || passcode.length === 0}
                    onClick={handleKeypadBackspace}
                    aria-label="Backspace"
                    className="h-11 rounded-xl bg-[var(--pt-bg,#080B12)] hover:bg-[var(--pt-bg-secondary,#101321)] border border-[var(--pt-border,#29243D)] text-[var(--pt-text-secondary,#A3A8BD)] hover:text-white flex items-center justify-center cursor-pointer transition-colors disabled:opacity-40"
                  >
                    <Delete className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>

            {/* Primary Sign In CTA */}
            <button
              type="submit"
              disabled={!canSubmit}
              className="w-full h-12 rounded-xl pt-btn-primary text-white font-semibold text-sm tracking-wide flex items-center justify-center gap-2 cursor-pointer transition-all disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {isLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Signing In...</span>
                </>
              ) : (
                <span>Sign In</span>
              )}
            </button>
          </form>

          {/* Business Onboarding Section */}
          {(onOpenCreateBusiness || onOpenAcceptInvite) && (
            <div className="mt-6 pt-5 border-t border-[var(--pt-border,#29243D)] space-y-2.5">
              <div className="text-[11px] font-mono uppercase tracking-wider text-[var(--pt-text-muted,#737B94)]">
                Business Workspaces
              </div>

              {onOpenCreateBusiness && (
                <button
                  type="button"
                  onClick={onOpenCreateBusiness}
                  disabled={isLoading}
                  className="w-full p-3 rounded-xl bg-[var(--pt-bg,#080B12)] hover:bg-[var(--pt-bg-secondary,#101321)] border border-[var(--pt-border,#29243D)] hover:border-[var(--pt-primary,#A020F0)]/50 flex items-center justify-between gap-3 text-left cursor-pointer transition-colors disabled:opacity-50"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-lg bg-[var(--pt-primary,#A020F0)]/15 border border-[var(--pt-primary,#A020F0)]/35 flex items-center justify-center text-[var(--pt-primary-light,#C084FC)] shrink-0">
                      <Building2 className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-white">
                        Register a New Business
                      </div>
                      <div className="text-[11px] text-[var(--pt-text-secondary,#A3A8BD)] truncate">
                        Create an isolated workspace as Business Owner
                      </div>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-[var(--pt-text-muted,#737B94)] shrink-0" />
                </button>
              )}

              {onOpenAcceptInvite && (
                <button
                  type="button"
                  onClick={onOpenAcceptInvite}
                  disabled={isLoading}
                  className="w-full p-3 rounded-xl bg-[var(--pt-bg,#080B12)] hover:bg-[var(--pt-bg-secondary,#101321)] border border-[var(--pt-border,#29243D)] hover:border-[#00D979]/50 flex items-center justify-between gap-3 text-left cursor-pointer transition-colors disabled:opacity-50"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-lg bg-[#00D979]/15 border border-[#00D979]/35 flex items-center justify-center text-[#00D979] shrink-0">
                      <UserPlus className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-white">
                        Join an Existing Business
                      </div>
                      <div className="text-[11px] text-[var(--pt-text-secondary,#A3A8BD)] truncate">
                        Enter an invite code from your Business Admin
                      </div>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-[var(--pt-text-muted,#737B94)] shrink-0" />
                </button>
              )}
            </div>
          )}

          {/* First-Time Initial Super Admin Provisioning (shown only before initial admin exists) */}
          {!hasAdmin && onOpenSetupAdmin && (
            <div className="mt-4 pt-4 border-t border-[var(--pt-border,#29243D)]">
              <button
                type="button"
                onClick={onOpenSetupAdmin}
                className="w-full h-10 px-3 rounded-xl bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/40 text-amber-300 text-xs font-mono font-semibold uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer transition-colors"
              >
                <ShieldAlert className="w-4 h-4" />
                <span>Initial Super Admin Setup</span>
              </button>
            </div>
          )}
        </div>
      </main>

      {/* Footer */}
      <footer className="w-full max-w-[420px] mx-auto text-center pb-1 text-[11px] text-[var(--pt-text-muted,#737B94)] font-mono relative z-10">
        Employee ID &amp; Passcode Access · Isolated Business Workspaces
      </footer>
    </div>
  );
};
