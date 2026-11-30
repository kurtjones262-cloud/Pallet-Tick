import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import {
  Lock,
  Delete,
  AlertTriangle,
  ArrowRight,
  ShieldAlert,
  Server,
  Loader2,
  User,
  KeyRound,
  RotateCcw,
  ChevronDown,
  RefreshCw,
} from 'lucide-react';
import {
  apiLogin,
  apiGetLoginDirectory,
  getStoredUser,
  LoginDirectoryUser,
} from '../services/palletTrackApi';
import { UserAccount } from '../types/delivery';
import { BRANDING } from '../config/branding';
import { PartTrackLogo } from './PartTrackLogo';

interface LoginViewProps {
  onLoginSuccess: (user: UserAccount) => void;
  onOpenSetupAdmin?: () => void;
  hasAdmin: boolean;
}

export const LoginView: React.FC<LoginViewProps> = ({
  onLoginSuccess,
  onOpenSetupAdmin,
  hasAdmin,
}) => {
  const [employeeCode, setEmployeeCode] = useState<string>('');
  const [pin, setPin] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isLocked, setIsLocked] = useState<boolean>(false);
  const [lockoutRemainingSeconds, setLockoutRemainingSeconds] = useState<number>(0);

  // Per-business login dropdown state (strictly excludes super_admin on server)
  const [directoryUsers, setDirectoryUsers] = useState<LoginDirectoryUser[]>([]);
  const [businessName, setBusinessName] = useState<string | null>(null);
  const [isLoadingDirectory, setIsLoadingDirectory] = useState<boolean>(true);
  const [directoryLoadError, setDirectoryLoadError] = useState<boolean>(false);
  const [useManualCode, setUseManualCode] = useState<boolean>(false);

  const codeInputRef = useRef<HTMLInputElement>(null);
  const selectRef = useRef<HTMLSelectElement>(null);

  const loadLoginDirectory = useCallback(async () => {
    setIsLoadingDirectory(true);
    setDirectoryLoadError(false);
    try {
      const data = await apiGetLoginDirectory();
      setDirectoryUsers(data.users);
      setBusinessName(data.businessName);

      if (data.users.length === 0) {
        setUseManualCode(true);
      } else {
        setEmployeeCode((currentCode) => {
          if (currentCode && data.users.some((u) => u.employeeCode === currentCode)) {
            return currentCode;
          }
          const lastUser = getStoredUser();
          if (lastUser && lastUser.role !== 'super_admin' && lastUser.employeeCode) {
            const match = data.users.find(
              (u) => u.employeeCode === lastUser.employeeCode.toUpperCase()
            );
            if (match) return match.employeeCode;
          }
          return '';
        });
      }
    } catch {
      setDirectoryLoadError(true);
      setDirectoryUsers((prev) => {
        if (prev.length === 0) {
          setUseManualCode(true);
        }
        return prev;
      });
    } finally {
      setIsLoadingDirectory(false);
    }
  }, []);

  useEffect(() => {
    loadLoginDirectory();
  }, [loadLoginDirectory, hasAdmin]);

  // Detect duplicate display names within the business so each option stays unambiguous
  const duplicateNames = useMemo(() => {
    const counts = new Map<string, number>();
    for (const u of directoryUsers) {
      const key = u.employeeName.trim().toLowerCase();
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    return new Set(
      Array.from(counts.entries())
        .filter(([, count]) => count > 1)
        .map(([name]) => name)
    );
  }, [directoryUsers]);

  useEffect(() => {
    if (useManualCode && !employeeCode) {
      codeInputRef.current?.focus();
    }
  }, [useManualCode, employeeCode]);

  useEffect(() => {
    if (!isLocked || lockoutRemainingSeconds <= 0) return;
    const timer = setInterval(() => {
      setLockoutRemainingSeconds((prev) => {
        if (prev <= 1) {
          setIsLocked(false);
          setErrorMessage(null);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [isLocked, lockoutRemainingSeconds]);

  const handleLogin = useCallback(
    async (codeToUse?: string, pinToUse?: string) => {
      const code = (codeToUse !== undefined ? codeToUse : employeeCode).trim().toUpperCase();
      const currentPin = pinToUse !== undefined ? pinToUse : pin;

      if (!code) {
        setErrorMessage(
          useManualCode ? 'Please enter your Employee Identifier' : 'Please select your name'
        );
        if (useManualCode) {
          codeInputRef.current?.focus();
        } else {
          selectRef.current?.focus();
        }
        return;
      }

      if (currentPin.length !== 4) {
        setErrorMessage('PIN must be exactly 4 digits');
        return;
      }

      if (isLocked) {
        return;
      }

      setIsLoading(true);
      setErrorMessage(null);

      try {
        const response = await apiLogin(code, currentPin);
        onLoginSuccess(response.user);
      } catch (err: any) {
        const msg = err?.message || 'Invalid employee identifier or PIN';
        setPin('');

        if (err.code === 'ACCOUNT_LOCKED' || msg.includes('locked')) {
          setIsLocked(true);
          setLockoutRemainingSeconds(15 * 60);
          setErrorMessage(msg);
        } else {
          setErrorMessage(msg);
        }
      } finally {
        setIsLoading(false);
      }
    },
    [employeeCode, pin, isLocked, useManualCode, onLoginSuccess]
  );

  const handleDigitPress = (digit: string) => {
    if (isLoading || isLocked) return;
    if (pin.length < 4) {
      const nextPin = pin + digit;
      setPin(nextPin);
      setErrorMessage(null);
      if (nextPin.length === 4 && employeeCode.trim()) {
        handleLogin(employeeCode, nextPin);
      }
    }
  };

  const handleBackspace = () => {
    if (isLoading || isLocked) return;
    setPin((prev) => prev.slice(0, -1));
    setErrorMessage(null);
  };

  const handleClearPin = () => {
    if (isLoading || isLocked) return;
    setPin('');
    setErrorMessage(null);
  };

  const handleToggleManualMode = () => {
    setErrorMessage(null);
    setPin('');
    setUseManualCode((prev) => {
      const next = !prev;
      if (next) {
        // Clear dropdown-selected code when switching to manual ID entry
        setEmployeeCode('');
      } else {
        // Reset to empty or matching user when returning to dropdown
        setEmployeeCode((current) =>
          directoryUsers.some((u) => u.employeeCode === current) ? current : ''
        );
      }
      return next;
    });
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        document.activeElement === codeInputRef.current ||
        document.activeElement === selectRef.current
      ) {
        if (e.key === 'Enter' && document.activeElement === codeInputRef.current) {
          e.preventDefault();
          codeInputRef.current?.blur();
        }
        return;
      }

      if (e.key >= '0' && e.key <= '9') {
        e.preventDefault();
        handleDigitPress(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        handleBackspace();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        handleClearPin();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (pin.length === 4) {
          handleLogin();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [pin, employeeCode, isLoading, isLocked, handleLogin]);

  const formatLockoutTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  return (
    <div className="min-h-dvh w-full bg-[var(--pt-bg,#080B12)] text-white flex flex-col justify-between p-4 sm:p-6 selection:bg-[var(--pt-primary,#A020F0)]/30">
      {/* Top Header / Branding */}
      <div className="w-full max-w-sm mx-auto flex items-center justify-between pt-2">
        <PartTrackLogo size="sm" showTagline />

        <div className="flex items-center gap-1.5 text-[11px] font-mono px-2.5 py-0.5 rounded-full bg-[#00D979]/15 border border-[#00D979]/40 text-[#00D979]">
          <span className="w-1.5 h-1.5 rounded-full bg-[#00D979] animate-pulse" />
          <span>D1 Online</span>
        </div>
      </div>

      {/* Main Login Card */}
      <div className="w-full max-w-sm mx-auto my-auto py-4">
        {/* First-time Setup Prompt if no Super Admin exists */}
        {!hasAdmin && (
          <div className="mb-4 p-4 rounded-2xl bg-[#F59E0B]/15 border border-[#F59E0B]/40 text-amber-200">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#F59E0B] mb-1">
              <ShieldAlert className="w-4 h-4" />
              Initial Super Admin Setup Required
            </div>
            <p className="text-xs text-amber-200/90 leading-relaxed mb-3">
              No Super Admin account exists yet. Complete one-time provisioning to create the initial Super Admin and unlock multi-admin RBAC.
            </p>
            <button
              onClick={onOpenSetupAdmin}
              className="w-full py-2.5 px-3 rounded-xl bg-[#F59E0B] hover:bg-amber-400 text-black font-mono font-bold text-xs uppercase tracking-wider transition-colors cursor-pointer flex items-center justify-center gap-1.5"
            >
              <span>Setup Initial Super Admin</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Lockout Banner */}
        {isLocked && (
          <div className="mb-4 p-4 rounded-2xl bg-[#EF4444]/15 border border-[#EF4444]/50 text-red-200 animate-pulse">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#EF4444] mb-1">
              <AlertTriangle className="w-4 h-4" />
              Terminal Account Locked
            </div>
            <p className="text-xs text-red-200/90 leading-relaxed">
              Exceeded 5 consecutive failed login attempts. Account access is temporarily suspended for security.
            </p>
            <div className="mt-2 text-lg font-mono font-bold text-[#EF4444]">
              Unlock in: {formatLockoutTime(lockoutRemainingSeconds)}
            </div>
          </div>
        )}

        {/* Credentials Form Box */}
        <div className="bg-[var(--pt-card,#15182A)] border border-[var(--pt-border,#29243D)] rounded-2xl p-5 shadow-2xl">
          {/* Business User Selector / Manual ID Input */}
          <div className="mb-4">
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label
                htmlFor={useManualCode ? 'login-employee-code' : 'login-user-select'}
                className="text-[11px] font-mono uppercase tracking-wider text-[var(--pt-text-secondary,#A3A8BD)] truncate"
              >
                {useManualCode
                  ? 'Employee Identifier'
                  : businessName
                  ? `${businessName} · Name`
                  : 'Select Name'}
              </label>

              <div className="flex items-center gap-2 shrink-0">
                {!useManualCode && directoryLoadError && (
                  <button
                    type="button"
                    onClick={loadLoginDirectory}
                    disabled={isLoadingDirectory}
                    className="text-[10px] font-mono text-[var(--pt-text-secondary,#A3A8BD)] hover:text-white flex items-center gap-1 cursor-pointer"
                    title="Refresh user list"
                  >
                    <RefreshCw className={`w-3 h-3 ${isLoadingDirectory ? 'animate-spin' : ''}`} />
                  </button>
                )}

                {(directoryUsers.length > 0 || !useManualCode) && (
                  <button
                    type="button"
                    onClick={handleToggleManualMode}
                    disabled={isLoading || isLocked}
                    className="text-[10px] font-mono text-[var(--pt-primary-light,#C084FC)] hover:underline cursor-pointer disabled:opacity-40"
                  >
                    {useManualCode ? 'Select Name' : 'Manual ID'}
                  </button>
                )}
              </div>
            </div>

            {!useManualCode ? (
              <div className="relative">
                <select
                  id="login-user-select"
                  ref={selectRef}
                  value={employeeCode}
                  onChange={(e) => {
                    setEmployeeCode(e.target.value);
                    setPin('');
                    setErrorMessage(null);
                    e.target.blur();
                  }}
                  disabled={isLoading || isLocked || isLoadingDirectory}
                  className="w-full appearance-none pl-3.5 pr-10 py-2.5 bg-[var(--pt-bg,#080B12)] border border-[var(--pt-border,#29243D)] rounded-xl text-[#F9FAFB] text-sm font-medium focus:outline-none focus:border-[var(--pt-primary,#A020F0)] transition-all disabled:opacity-50 cursor-pointer"
                >
                  <option value="" className="bg-[#0B0F17] text-[#9CA3AF]">
                    {isLoadingDirectory
                      ? 'Loading names...'
                      : directoryUsers.length > 0
                      ? 'Select your name...'
                      : 'No names available'}
                  </option>
                  {directoryUsers.map((u) => {
                    const isDuplicate = duplicateNames.has(u.employeeName.trim().toLowerCase());
                    const label = isDuplicate
                      ? `${u.employeeName} (${u.employeeCode})`
                      : u.employeeName;
                    return (
                      <option
                        key={u.id}
                        value={u.employeeCode}
                        className="bg-[#0B0F17] text-[#F9FAFB]"
                      >
                        {label}
                      </option>
                    );
                  })}
                </select>
                {isLoadingDirectory ? (
                  <Loader2 className="absolute right-3 top-3 w-4 h-4 text-[var(--pt-text-muted,#737B94)] animate-spin pointer-events-none" />
                ) : (
                  <ChevronDown className="absolute right-3 top-3 w-4 h-4 text-[var(--pt-text-muted,#737B94)] pointer-events-none" />
                )}
              </div>
            ) : (
              <div className="relative">
                <input
                  id="login-employee-code"
                  ref={codeInputRef}
                  type="text"
                  value={employeeCode}
                  onChange={(e) => {
                    setEmployeeCode(e.target.value.toUpperCase());
                    setErrorMessage(null);
                  }}
                  disabled={isLoading || isLocked}
                  placeholder="Enter Employee ID"
                  autoComplete="username"
                  className="w-full px-3.5 py-2.5 bg-[var(--pt-bg,#080B12)] border border-[var(--pt-border,#29243D)] rounded-xl text-[#F9FAFB] font-mono text-sm tracking-wider uppercase focus:outline-none focus:border-[var(--pt-primary,#A020F0)] transition-all placeholder:text-[var(--pt-text-muted,#737B94)] disabled:opacity-50"
                />
                <User className="absolute right-3 top-3 w-4 h-4 text-[var(--pt-text-muted,#737B94)] pointer-events-none" />
              </div>
            )}
          </div>

          {/* 4-Digit PIN Status Display */}
          <div className="mb-5">
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-[11px] font-mono uppercase tracking-wider text-[var(--pt-text-secondary,#A3A8BD)] flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5 text-[var(--pt-primary-light,#C084FC)]" />
                4-Digit Security PIN
              </label>
              {pin.length > 0 && (
                <button
                  type="button"
                  onClick={handleClearPin}
                  className="text-[10px] font-mono text-[var(--pt-primary-light,#C084FC)] hover:underline cursor-pointer"
                >
                  Clear
                </button>
              )}
            </div>

            {/* 4 PIN Dots / Digit Boxes */}
            <div className="grid grid-cols-4 gap-2.5 h-12">
              {[0, 1, 2, 3].map((index) => {
                const isFilled = pin.length > index;
                const isCurrent = pin.length === index;
                return (
                  <div
                    key={index}
                    className={`rounded-xl flex items-center justify-center transition-all ${
                      isFilled
                        ? 'bg-[var(--pt-primary,#A020F0)]/20 border-2 border-[var(--pt-primary-light,#C084FC)] shadow-[0_0_12px_var(--pt-glow,rgba(160,32,240,0.4))]'
                        : isCurrent
                        ? 'bg-[var(--pt-bg,#080B12)] border-2 border-[var(--pt-primary,#A020F0)]/60'
                        : 'bg-[var(--pt-bg,#080B12)] border border-[var(--pt-border,#29243D)]'
                    }`}
                  >
                    {isFilled ? (
                      <div
                        className="w-3.5 h-3.5 rounded-full"
                        style={{
                          backgroundColor: 'var(--pt-primary-light, #C084FC)',
                          boxShadow: '0 0 8px var(--pt-primary, #A020F0)',
                        }}
                      />
                    ) : (
                      <span className="text-[var(--pt-text-muted,#737B94)] text-xs font-mono">
                        •
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Error Message */}
          {errorMessage && !isLocked && (
            <div className="mb-4 p-3 rounded-xl bg-[#EF4444]/15 border border-[#EF4444]/40 text-red-200 text-xs flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 text-[#EF4444]" />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* Touchscreen Numeric Keypad */}
          <div className="grid grid-cols-3 gap-2 mb-4">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
              <button
                key={digit}
                type="button"
                onClick={() => handleDigitPress(digit)}
                disabled={isLoading || isLocked}
                className="h-12 rounded-xl bg-[var(--pt-bg,#080B12)] hover:bg-[var(--pt-bg-secondary,#101321)] active:scale-95 border border-[var(--pt-border,#29243D)] hover:border-[var(--pt-primary,#A020F0)]/50 text-white text-lg font-mono font-bold transition-all cursor-pointer shadow-sm disabled:opacity-40"
              >
                {digit}
              </button>
            ))}
            <button
              type="button"
              onClick={handleClearPin}
              disabled={isLoading || isLocked || pin.length === 0}
              className="h-12 rounded-xl bg-[var(--pt-bg,#080B12)] hover:bg-[var(--pt-bg-secondary,#101321)] active:scale-95 border border-[var(--pt-border,#29243D)] text-[var(--pt-text-secondary,#A3A8BD)] hover:text-white text-xs font-mono uppercase tracking-wider transition-all cursor-pointer flex items-center justify-center disabled:opacity-30"
              title="Clear PIN"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => handleDigitPress('0')}
              disabled={isLoading || isLocked}
              className="h-12 rounded-xl bg-[var(--pt-bg,#080B12)] hover:bg-[var(--pt-bg-secondary,#101321)] active:scale-95 border border-[var(--pt-border,#29243D)] hover:border-[var(--pt-primary,#A020F0)]/50 text-white text-lg font-mono font-bold transition-all cursor-pointer shadow-sm disabled:opacity-40"
            >
              0
            </button>
            <button
              type="button"
              onClick={handleBackspace}
              disabled={isLoading || isLocked || pin.length === 0}
              className="h-12 rounded-xl bg-[var(--pt-bg,#080B12)] hover:bg-[var(--pt-bg-secondary,#101321)] active:scale-95 border border-[var(--pt-border,#29243D)] text-[var(--pt-text-secondary,#A3A8BD)] hover:text-white text-xs font-mono uppercase tracking-wider transition-all cursor-pointer flex items-center justify-center disabled:opacity-30"
              title="Backspace"
            >
              <Delete className="w-5 h-5" />
            </button>
          </div>

          {/* Explicit Sign In Button */}
          <button
            type="button"
            onClick={() => handleLogin()}
            disabled={isLoading || isLocked || !employeeCode.trim() || pin.length !== 4}
            className="w-full py-3 rounded-xl pt-btn-primary text-white font-bold font-mono text-sm uppercase tracking-wider transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed disabled:shadow-none flex items-center justify-center gap-2"
          >
            {isLoading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin text-white" />
                <span>Verifying PIN...</span>
              </>
            ) : (
              <>
                <Lock className="w-4 h-4" />
                <span>Sign In Terminal</span>
              </>
            )}
          </button>
        </div>

        {/* Roles information help */}
        <div className="mt-4 text-center">
          <p className="text-[11px] text-[var(--pt-text-muted,#737B94)] font-mono">
            {BRANDING.tagline}
          </p>
        </div>
      </div>

      {/* Footer Info */}
      <div className="w-full max-w-sm mx-auto text-center pb-2 text-[10px] text-[var(--pt-text-muted,#737B94)] font-mono flex items-center justify-between">
        <span>{BRANDING.versionLabel}</span>
        <span className="flex items-center gap-1">
          <Server className="w-3 h-3" />
          Multi-User D1 Auth
        </span>
      </div>
    </div>
  );
};
