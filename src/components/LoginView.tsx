import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import {
  Lock,
  Delete,
  AlertTriangle,
  ArrowRight,
  ShieldAlert,
  Server,
  Loader2,
  KeyRound,
  RotateCcw,
  ChevronDown,
  RefreshCw,
  Check,
  X,
  Building2,
  Ticket,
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
  onLoginSuccess: (user: UserAccount, requiresBusinessSelection?: boolean) => void;
  onOpenSetupAdmin?: () => void;
  onOpenCreateBusiness?: () => void;
  onOpenAcceptInvite?: () => void;
  isModalOpen?: boolean;
  hasAdmin: boolean;
}

export const LoginView: React.FC<LoginViewProps> = ({
  onLoginSuccess,
  onOpenSetupAdmin,
  onOpenCreateBusiness,
  onOpenAcceptInvite,
  isModalOpen = false,
  hasAdmin,
}) => {
  // Visible text in the combobox (either chosen user's name or typed name/ID such as Super Admin)
  const [nameInput, setNameInput] = useState<string>('');
  // Resolved employeeCode when user explicitly picks from the per-business dropdown
  const [selectedCode, setSelectedCode] = useState<string>('');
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
  const [isDropdownOpen, setIsDropdownOpen] = useState<boolean>(false);

  const nameInputRef = useRef<HTMLInputElement>(null);
  const comboboxRef = useRef<HTMLDivElement>(null);

  const loadLoginDirectory = useCallback(async () => {
    setIsLoadingDirectory(true);
    setDirectoryLoadError(false);
    try {
      const data = await apiGetLoginDirectory();
      setDirectoryUsers(data.users);
      setBusinessName(data.businessName);

      if (data.users.length > 0) {
        const lastUser = getStoredUser();
        if (lastUser && lastUser.role !== 'super_admin' && lastUser.employeeCode) {
          const match = data.users.find(
            (u) => u.employeeCode === lastUser.employeeCode.toUpperCase()
          );
          if (match) {
            setNameInput((prev) => (prev.trim() ? prev : match.employeeName));
            setSelectedCode((prev) => (prev ? prev : match.employeeCode));
          }
        }
      }
    } catch {
      setDirectoryLoadError(true);
    } finally {
      setIsLoadingDirectory(false);
    }
  }, []);

  useEffect(() => {
    loadLoginDirectory();
  }, [loadLoginDirectory, hasAdmin]);

  // Close dropdown when clicking/tapping outside the combobox
  useEffect(() => {
    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      if (comboboxRef.current && !comboboxRef.current.contains(e.target as Node)) {
        setIsDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
    };
  }, []);

  // Detect duplicate display names within the business so each dropdown item stays unambiguous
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

  // Filter dropdown options live as user types; if a user is already selected, show full list when opened
  const filteredDirectoryUsers = useMemo(() => {
    const query = nameInput.trim().toLowerCase();
    if (!query || selectedCode) {
      return directoryUsers;
    }
    return directoryUsers.filter(
      (u) =>
        u.employeeName.toLowerCase().includes(query) ||
        u.employeeCode.toLowerCase().includes(query)
    );
  }, [directoryUsers, nameInput, selectedCode]);

  // Active login identifier: selected dropdown user's code, or whatever name/ID the user typed
  const activeIdentifier = useMemo(
    () => (selectedCode || nameInput).trim(),
    [selectedCode, nameInput]
  );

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
    async (identifierToUse?: string, pinToUse?: string) => {
      const identifier = (
        identifierToUse !== undefined ? identifierToUse : activeIdentifier
      ).trim();
      const currentPin = pinToUse !== undefined ? pinToUse : pin;

      if (!identifier) {
        setErrorMessage('Please select or type your name');
        nameInputRef.current?.focus();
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
      setIsDropdownOpen(false);
      setErrorMessage(null);

      try {
        const response = await apiLogin(identifier, currentPin);
        onLoginSuccess(response.user, Boolean(response.requiresBusinessSelection));
      } catch (err: any) {
        const msg = err?.message || 'Invalid name, identifier, or PIN';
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
    [activeIdentifier, pin, isLocked, onLoginSuccess]
  );

  const handleSelectDirectoryUser = (u: LoginDirectoryUser) => {
    setNameInput(u.employeeName);
    setSelectedCode(u.employeeCode);
    setPin('');
    setErrorMessage(null);
    setIsDropdownOpen(false);
    nameInputRef.current?.blur();
  };

  const handleDigitPress = (digit: string) => {
    if (isLoading || isLocked) return;
    setIsDropdownOpen(false);
    if (pin.length < 4) {
      const nextPin = pin + digit;
      setPin(nextPin);
      setErrorMessage(null);
      if (nextPin.length === 4 && activeIdentifier) {
        handleLogin(activeIdentifier, nextPin);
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

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Never intercept keyboard input while a modal dialog (Create Business, Join via Invite, Setup) is open
      if (isModalOpen || document.querySelector('[role="dialog"]')) {
        return;
      }

      const activeEl = document.activeElement as HTMLElement | null;
      const targetEl = e.target as HTMLElement | null;

      if (activeEl === nameInputRef.current) {
        if (e.key === 'Enter') {
          e.preventDefault();
          setIsDropdownOpen(false);
          nameInputRef.current?.blur();
        } else if (e.key === 'Escape') {
          e.preventDefault();
          setIsDropdownOpen(false);
          nameInputRef.current?.blur();
        }
        return;
      }

      // Never hijack typing/backspace/enter in any other form field
      const isEditableEl = (el: HTMLElement | null) => {
        if (!el) return false;
        const tag = el.tagName;
        return (
          tag === 'INPUT' ||
          tag === 'TEXTAREA' ||
          tag === 'SELECT' ||
          el.isContentEditable
        );
      };
      if (isEditableEl(activeEl) || isEditableEl(targetEl)) {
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
        setIsDropdownOpen(false);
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
  }, [pin, activeIdentifier, isLoading, isLocked, isModalOpen, handleLogin]);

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

        {/* Credentials Form Box */}
        <div className="bg-[var(--pt-card,#15182A)] border border-[var(--pt-border,#29243D)] rounded-2xl p-5 shadow-2xl">
          {/* Typeable Name Input + Per-Business Dropdown (Excludes Super Admin) */}
          <div className="mb-4" ref={comboboxRef}>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label
                htmlFor="login-name-combobox"
                className="text-[11px] font-mono uppercase tracking-wider text-[var(--pt-text-secondary,#A3A8BD)] truncate"
              >
                {businessName ? `${businessName} · Name` : 'Name'}
              </label>

              {directoryLoadError && (
                <button
                  type="button"
                  onClick={loadLoginDirectory}
                  disabled={isLoadingDirectory}
                  className="text-[10px] font-mono text-[var(--pt-text-secondary,#A3A8BD)] hover:text-white flex items-center gap-1 cursor-pointer shrink-0"
                  title="Refresh user list"
                >
                  <RefreshCw className={`w-3 h-3 ${isLoadingDirectory ? 'animate-spin' : ''}`} />
                  <span>Retry</span>
                </button>
              )}
            </div>

            <div className="relative">
              <input
                id="login-name-combobox"
                ref={nameInputRef}
                type="text"
                role="combobox"
                aria-expanded={isDropdownOpen && filteredDirectoryUsers.length > 0}
                aria-controls="login-name-listbox"
                aria-autocomplete="list"
                autoComplete="off"
                value={nameInput}
                onFocus={() => {
                  if (directoryUsers.length > 0) {
                    setIsDropdownOpen(true);
                  }
                }}
                onChange={(e) => {
                  setNameInput(e.target.value);
                  setSelectedCode('');
                  setErrorMessage(null);
                  if (directoryUsers.length > 0) {
                    setIsDropdownOpen(true);
                  }
                }}
                disabled={isLoading || isLocked}
                placeholder={
                  isLoadingDirectory
                    ? 'Loading names...'
                    : 'Select or type your name...'
                }
                className="w-full pl-3.5 pr-16 py-2.5 bg-[var(--pt-bg,#080B12)] border border-[var(--pt-border,#29243D)] rounded-xl text-[#F9FAFB] text-sm font-medium focus:outline-none focus:border-[var(--pt-primary,#A020F0)] transition-all placeholder:text-[var(--pt-text-muted,#737B94)] disabled:opacity-50"
              />

              {/* Clear button + Dropdown chevron toggle */}
              <div className="absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center gap-0.5">
                {nameInput && !isLoading && !isLocked && (
                  <button
                    type="button"
                    onClick={() => {
                      setNameInput('');
                      setSelectedCode('');
                      setPin('');
                      setErrorMessage(null);
                      if (directoryUsers.length > 0) {
                        setIsDropdownOpen(true);
                      }
                      nameInputRef.current?.focus();
                    }}
                    className="w-7 h-7 rounded-lg inline-flex items-center justify-center text-[var(--pt-text-muted,#737B94)] hover:text-white hover:bg-white/5 transition-colors cursor-pointer"
                    aria-label="Clear name"
                    title="Clear name"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    if (isLoading || isLocked) return;
                    if (directoryUsers.length > 0) {
                      setIsDropdownOpen((prev) => !prev);
                    }
                  }}
                  disabled={isLoading || isLocked || isLoadingDirectory || directoryUsers.length === 0}
                  className="w-7 h-7 rounded-lg inline-flex items-center justify-center text-[var(--pt-text-secondary,#A3A8BD)] hover:text-white hover:bg-white/5 transition-colors cursor-pointer disabled:opacity-40"
                  aria-label="Toggle name dropdown"
                  title="Choose from list"
                >
                  {isLoadingDirectory ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <ChevronDown
                      className={`w-4 h-4 transition-transform ${
                        isDropdownOpen ? 'rotate-180' : ''
                      }`}
                    />
                  )}
                </button>
              </div>

              {/* Per-business names dropdown panel (strictly excludes Super Admin) */}
              {isDropdownOpen && filteredDirectoryUsers.length > 0 && (
                <ul
                  id="login-name-listbox"
                  role="listbox"
                  className="absolute left-0 right-0 top-full mt-1.5 z-50 max-h-52 overflow-y-auto rounded-xl bg-[#0D111A] border border-[var(--pt-border,#29243D)] shadow-2xl py-1"
                >
                  {filteredDirectoryUsers.map((u) => {
                    const isSelected = selectedCode === u.employeeCode;
                    const isDuplicate = duplicateNames.has(u.employeeName.trim().toLowerCase());
                    const label = isDuplicate
                      ? `${u.employeeName} (${u.employeeCode})`
                      : u.employeeName;
                    return (
                      <li key={u.id} role="option" aria-selected={isSelected}>
                        <button
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => handleSelectDirectoryUser(u)}
                          className={`w-full px-3.5 py-2.5 text-left text-sm flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                            isSelected
                              ? 'bg-[var(--pt-primary,#A020F0)]/20 text-[#F9FAFB] font-medium'
                              : 'text-[#E5E7EB] hover:bg-white/[0.06]'
                          }`}
                        >
                          <span className="truncate">{label}</span>
                          {isSelected && (
                            <Check className="w-4 h-4 shrink-0 text-[var(--pt-primary-light,#C084FC)]" />
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>

          {/* 4-Digit PIN Status Display */}
          <div className="mb-2.5">
            <div className="flex items-center justify-between h-4 mb-1.5">
              <label className="text-[11px] font-mono uppercase tracking-wider text-[var(--pt-text-secondary,#A3A8BD)] flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5 text-[var(--pt-primary-light,#C084FC)]" />
                4-Digit Security PIN
              </label>
              <button
                type="button"
                onClick={handleClearPin}
                disabled={pin.length === 0 || isLoading || isLocked}
                tabIndex={pin.length > 0 ? 0 : -1}
                aria-hidden={pin.length === 0}
                className={`text-[10px] font-mono text-[var(--pt-primary-light,#C084FC)] hover:underline cursor-pointer transition-opacity ${
                  pin.length > 0 ? 'opacity-100' : 'opacity-0 pointer-events-none'
                }`}
              >
                Clear
              </button>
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

          {/* Fixed-Height Notification Slot Directly Above Keypad (Zero Layout Shift) */}
          <div
            className="h-11 mb-2.5 flex items-center overflow-hidden"
            role="status"
            aria-live="polite"
          >
            {isLocked ? (
              <div className="w-full h-full px-3 rounded-xl bg-[#EF4444]/15 border border-[#EF4444]/50 text-red-200 text-[11px] leading-tight flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 text-[#EF4444]" />
                <span className="line-clamp-2">
                  Account locked after failed attempts. Unlock in{' '}
                  <strong className="font-mono text-[#EF4444]">
                    {formatLockoutTime(lockoutRemainingSeconds)}
                  </strong>
                  .
                </span>
              </div>
            ) : errorMessage ? (
              <div className="w-full h-full px-3 rounded-xl bg-[#EF4444]/15 border border-[#EF4444]/40 text-red-200 text-[11px] leading-tight flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 text-[#EF4444]" />
                <span className="line-clamp-2">{errorMessage}</span>
              </div>
            ) : null}
          </div>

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
            disabled={isLoading || isLocked || !activeIdentifier || pin.length !== 4}
            className="w-full h-11 rounded-xl pt-btn-primary text-white font-bold font-mono text-sm uppercase tracking-wider transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed disabled:shadow-none flex items-center justify-center gap-2"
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

        {/* Business Registration & Invite Links (Below Login Card - Zero Keypad Impact) */}
        {(onOpenCreateBusiness || onOpenAcceptInvite) && (
          <div className="mt-3.5 grid grid-cols-2 gap-2">
            {onOpenCreateBusiness && (
              <button
                type="button"
                onClick={onOpenCreateBusiness}
                className="h-10 px-3 rounded-xl bg-[var(--pt-card,#15182A)] hover:bg-[var(--pt-bg-secondary,#101321)] border border-[var(--pt-border,#29243D)] hover:border-[var(--pt-primary,#A020F0)]/50 text-xs font-mono font-bold text-[#E5E7EB] hover:text-white inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
              >
                <Building2 className="w-3.5 h-3.5 text-[#00D979]" />
                <span>Create Business</span>
              </button>
            )}
            {onOpenAcceptInvite && (
              <button
                type="button"
                onClick={onOpenAcceptInvite}
                className="h-10 px-3 rounded-xl bg-[var(--pt-card,#15182A)] hover:bg-[var(--pt-bg-secondary,#101321)] border border-[var(--pt-border,#29243D)] hover:border-[var(--pt-primary,#A020F0)]/50 text-xs font-mono font-bold text-[#E5E7EB] hover:text-white inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
              >
                <Ticket className="w-3.5 h-3.5 text-[var(--pt-primary-light,#C084FC)]" />
                <span>Join via Invite</span>
              </button>
            )}
          </div>
        )}

        {/* Roles information help */}
        <div className="mt-3 text-center">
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
