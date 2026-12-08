import React, { useState } from 'react';
import {
  KeyRound,
  Lock,
  Eye,
  EyeOff,
  AlertTriangle,
  Loader2,
  ArrowRight,
  LogOut,
  ShieldCheck,
} from 'lucide-react';
import { UserAccount } from '../types/delivery';
import { apiChangeOwnPin } from '../services/palletTrackApi';
import { PalletTickLogo } from './PalletTickLogo';

interface FirstLoginPasscodeViewProps {
  currentUser: UserAccount;
  onPasscodeSaved: () => void;
  onSkip: () => void;
  onLogout: () => void;
}

export const FirstLoginPasscodeView: React.FC<FirstLoginPasscodeViewProps> = ({
  currentUser,
  onPasscodeSaved,
  onSkip,
  onLogout,
}) => {
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!/^\d{4}$/.test(newPin)) {
      setErrorMessage('New passcode must be exactly 4 numeric digits.');
      return;
    }
    if (newPin === '0000') {
      setErrorMessage('Please choose a personal 4-digit passcode other than 0000.');
      return;
    }
    if (newPin !== confirmPin) {
      setErrorMessage('Passcode entries do not match. Please re-enter.');
      return;
    }

    setIsSubmitting(true);
    try {
      await apiChangeOwnPin({
        newPin,
        isFirstLoginSetup: true,
      });
      onPasscodeSaved();
    } catch (err: any) {
      setErrorMessage(err?.message || 'Could not update your passcode.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-dvh w-full bg-[var(--pt-bg,#080B12)] text-white flex flex-col justify-between p-4 sm:p-6">
      {/* Top Bar */}
      <div className="w-full max-w-md mx-auto flex items-center justify-between pt-2">
        <PalletTickLogo size="sm" showTagline />
        <button
          type="button"
          onClick={onLogout}
          className="h-9 px-3 rounded-xl bg-[var(--pt-card,#15182A)] border border-[var(--pt-border,#29243D)] hover:border-[#EF4444]/40 text-xs font-mono text-[var(--pt-text-secondary,#A3A8BD)] hover:text-[#FCA5A5] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Sign Out</span>
        </button>
      </div>

      {/* Main Card */}
      <div className="w-full max-w-md mx-auto my-auto py-6">
        <div className="bg-[var(--pt-card,#15182A)] border border-[var(--pt-border,#29243D)] rounded-2xl p-5 sm:p-6 shadow-2xl space-y-5">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-xl bg-[var(--pt-primary,#A020F0)]/15 border border-[var(--pt-primary,#A020F0)]/40 flex items-center justify-center text-[var(--pt-primary-light,#C084FC)] shrink-0">
              <KeyRound className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-mono uppercase tracking-wider text-[#00D979]">
                {currentUser.employeeName} · {currentUser.employeeCode}
              </div>
              <h1 className="text-lg font-bold text-white mt-0.5">
                Set Your Personal Passcode
              </h1>
              <p className="text-xs text-[var(--pt-text-secondary,#A3A8BD)] mt-1 leading-relaxed">
                You signed in with the default passcode (<span className="font-mono text-white">0000</span>).
                Choose your own 4-digit passcode now, or update it anytime later in Settings.
              </p>
            </div>
          </div>

          {errorMessage && (
            <div className="p-3 rounded-xl bg-[#EF4444]/15 border border-[#EF4444]/40 text-red-200 text-xs flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 text-[#EF4444]" />
              <span>{errorMessage}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-[11px] font-mono uppercase text-[var(--pt-text-secondary,#A3A8BD)] mb-1.5">
                New 4-Digit Passcode *
              </label>
              <div className="relative">
                <Lock className="absolute left-3.5 top-3 w-4 h-4 text-[var(--pt-text-muted,#737B94)] pointer-events-none" />
                <input
                  type={showPin ? 'text' : 'password'}
                  inputMode="numeric"
                  maxLength={4}
                  required
                  autoFocus
                  value={newPin}
                  onChange={(e) => {
                    setNewPin(e.target.value.replace(/\D/g, '').slice(0, 4));
                    if (errorMessage) setErrorMessage(null);
                  }}
                  placeholder="••••"
                  className="w-full h-11 pl-10 pr-10 bg-[var(--pt-bg,#080B12)] border border-[var(--pt-border,#29243D)] rounded-xl text-white font-mono text-center tracking-[0.45em] text-base focus:outline-none focus:border-[var(--pt-primary,#A020F0)]"
                />
                <button
                  type="button"
                  onClick={() => setShowPin((prev) => !prev)}
                  className="absolute right-3 top-2.5 p-1 text-[var(--pt-text-secondary,#A3A8BD)] hover:text-white cursor-pointer"
                  aria-label={showPin ? 'Hide passcode' : 'Show passcode'}
                >
                  {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-mono uppercase text-[var(--pt-text-secondary,#A3A8BD)] mb-1.5">
                Confirm 4-Digit Passcode *
              </label>
              <div className="relative">
                <ShieldCheck className="absolute left-3.5 top-3 w-4 h-4 text-[var(--pt-text-muted,#737B94)] pointer-events-none" />
                <input
                  type={showPin ? 'text' : 'password'}
                  inputMode="numeric"
                  maxLength={4}
                  required
                  value={confirmPin}
                  onChange={(e) => {
                    setConfirmPin(e.target.value.replace(/\D/g, '').slice(0, 4));
                    if (errorMessage) setErrorMessage(null);
                  }}
                  placeholder="••••"
                  className="w-full h-11 pl-10 pr-10 bg-[var(--pt-bg,#080B12)] border border-[var(--pt-border,#29243D)] rounded-xl text-white font-mono text-center tracking-[0.45em] text-base focus:outline-none focus:border-[var(--pt-primary,#A020F0)]"
                />
              </div>
            </div>

            <div className="pt-1 space-y-2.5">
              <button
                type="submit"
                disabled={isSubmitting || newPin.length !== 4 || confirmPin.length !== 4}
                className="w-full h-11 rounded-xl pt-btn-primary text-white font-mono font-bold text-xs uppercase tracking-wider inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-40"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Saving Passcode...</span>
                  </>
                ) : (
                  <>
                    <span>Save My Passcode</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>

              <button
                type="button"
                disabled={isSubmitting}
                onClick={onSkip}
                className="w-full h-10 rounded-xl bg-[var(--pt-bg,#080B12)] hover:bg-white/5 border border-[var(--pt-border,#29243D)] text-xs font-mono text-[var(--pt-text-secondary,#A3A8BD)] hover:text-white cursor-pointer transition-colors disabled:opacity-40"
              >
                Skip for Now
              </button>
            </div>
          </form>
        </div>
      </div>

      <div className="w-full max-w-md mx-auto text-center pb-2 text-[10px] text-[var(--pt-text-muted,#737B94)] font-mono">
        Account Security · {currentUser.employeeCode}
      </div>
    </div>
  );
};
