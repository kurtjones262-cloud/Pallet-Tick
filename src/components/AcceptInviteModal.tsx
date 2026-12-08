import React, { useState } from 'react';
import {
  Ticket,
  X,
  User,
  Hash,
  Lock,
  AlertTriangle,
  Loader2,
  ArrowRight,
  CheckCircle2,
  Copy,
  Check,
} from 'lucide-react';
import { apiAcceptBusinessInvite } from '../services/palletTrackApi';
import { UserAccount } from '../types/delivery';

interface AcceptInviteModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (user: UserAccount, requiresBusinessSelection?: boolean) => void;
}

export const AcceptInviteModal: React.FC<AcceptInviteModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
}) => {
  const [inviteCode, setInviteCode] = useState('');
  const [mode, setMode] = useState<'new' | 'existing'>('new');
  const [employeeName, setEmployeeName] = useState('');
  const [employeeCode, setEmployeeCode] = useState('');
  const [pin, setPin] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [createdResult, setCreatedResult] = useState<{
    user: UserAccount;
    requiresBusinessSelection?: boolean;
  } | null>(null);
  const [copiedId, setCopiedId] = useState(false);

  if (!isOpen) return null;

  const handleDismiss = () => {
    if (createdResult) {
      const result = createdResult;
      setCreatedResult(null);
      onSuccess(result.user, result.requiresBusinessSelection);
    }
    onClose();
  };

  const handleCopyEmployeeId = (code: string) => {
    try {
      navigator.clipboard?.writeText(code);
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 2000);
    } catch {
      // Ignore clipboard failures in restricted frames
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!inviteCode.trim()) {
      setErrorMessage('Enter the invite code provided by your Business Owner or Admin.');
      return;
    }
    if (mode === 'new' && employeeName.trim().length < 2) {
      setErrorMessage('Please enter your full name.');
      return;
    }
    if (mode === 'existing' && employeeCode.trim().length < 2) {
      setErrorMessage('Please enter your existing Employee ID.');
      return;
    }
    if (!/^\d{4}$/.test(pin)) {
      setErrorMessage('Passcode must be exactly 4 numeric digits.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await apiAcceptBusinessInvite({
        inviteCode: inviteCode.trim().toUpperCase(),
        mode,
        employeeName: mode === 'new' ? employeeName.trim() : undefined,
        employeeCode: mode === 'existing' ? employeeCode.trim().toUpperCase() : undefined,
        pin,
      });
      if (mode === 'new') {
        setCreatedResult({
          user: res.user,
          requiresBusinessSelection: res.requiresBusinessSelection,
        });
      } else {
        onSuccess(res.user, res.requiresBusinessSelection);
        onClose();
      }
    } catch (err: any) {
      setErrorMessage(err?.message || 'Could not accept invite.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Join Business via Invite"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/80 backdrop-blur-sm"
      onClick={handleDismiss}
    >
      <div
        className="w-full max-w-md bg-[var(--pt-card,#15182A)] border-t sm:border border-[var(--pt-border,#29243D)] rounded-t-3xl sm:rounded-2xl shadow-2xl overflow-hidden text-white"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 bg-[var(--pt-bg-secondary,#101321)] border-b border-[var(--pt-border,#29243D)] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#00D979]/15 border border-[#00D979]/40 flex items-center justify-center text-[#00D979]">
              <Ticket className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-mono font-bold uppercase tracking-wider text-white">
                {createdResult ? 'Account Created' : 'Join an Existing Business'}
              </h2>
              <p className="text-[11px] text-[var(--pt-text-secondary,#A3A8BD)]">
                {createdResult
                  ? 'Save your assigned Employee ID to sign in'
                  : 'Enter your invite code to connect with Employee ID & passcode'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleDismiss}
            className="w-8 h-8 rounded-lg bg-[var(--pt-bg,#080B12)] border border-[var(--pt-border,#29243D)] text-[var(--pt-text-secondary,#A3A8BD)] hover:text-white flex items-center justify-center cursor-pointer"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {createdResult ? (
          <div className="p-5 space-y-4">
            <div className="p-4 rounded-2xl bg-[#00D979]/10 border border-[#00D979]/35 flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-[#00D979] shrink-0 mt-0.5" />
              <div className="text-xs text-emerald-100 leading-relaxed">
                Welcome, <strong className="text-white">{createdResult.user.employeeName}</strong>.
                Your globally unique Employee ID has been permanently assigned.
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-[var(--pt-bg,#080B12)] border border-[var(--pt-border,#29243D)] space-y-2">
              <div className="text-[10px] font-mono uppercase tracking-wider text-[var(--pt-text-secondary,#A3A8BD)]">
                Your Assigned Employee ID
              </div>
              <div className="flex items-center justify-between gap-3">
                <div className="text-2xl font-mono font-extrabold tracking-widest text-[#00D979]">
                  {createdResult.user.employeeCode}
                </div>
                <button
                  type="button"
                  onClick={() => handleCopyEmployeeId(createdResult.user.employeeCode)}
                  className="h-9 px-3 rounded-xl bg-white/5 hover:bg-white/10 border border-[var(--pt-border,#29243D)] text-white font-mono text-xs inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {copiedId ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-[#00D979]" />
                      <span className="text-[#00D979]">Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy ID</span>
                    </>
                  )}
                </button>
              </div>
              <p className="text-[11px] text-[var(--pt-text-secondary,#A3A8BD)]">
                Use <strong className="text-white font-mono">{createdResult.user.employeeCode}</strong>{' '}
                and your 4-digit passcode to sign in to PalletTick.
              </p>
            </div>

            <button
              type="button"
              onClick={handleDismiss}
              className="w-full h-11 rounded-xl pt-btn-primary text-white font-mono font-bold text-xs uppercase tracking-wider inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <span>Continue to Workspace</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-5 space-y-4">
            {errorMessage && (
              <div className="p-3 rounded-xl bg-[#EF4444]/15 border border-[#EF4444]/40 text-red-200 text-xs flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 text-[#EF4444]" />
                <span>{errorMessage}</span>
              </div>
            )}

            <div>
              <label className="block text-[11px] font-mono uppercase text-[var(--pt-text-secondary,#A3A8BD)] mb-1">
                Business Invite Code *
              </label>
              <input
                type="text"
                required
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                placeholder="e.g. INV-A1B2C3D4"
                className="w-full px-3.5 py-2.5 bg-[var(--pt-bg,#080B12)] border border-[var(--pt-border,#29243D)] rounded-xl text-white font-mono uppercase tracking-wider text-sm focus:outline-none focus:border-[var(--pt-primary,#A020F0)] placeholder:text-[var(--pt-text-muted,#737B94)]"
              />
            </div>

            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[var(--pt-bg,#080B12)] border border-[var(--pt-border,#29243D)]">
              <button
                type="button"
                onClick={() => {
                  setMode('new');
                  setErrorMessage(null);
                }}
                className={`py-2 rounded-lg text-xs font-mono font-bold uppercase cursor-pointer transition-all ${
                  mode === 'new'
                    ? 'pt-btn-primary text-white'
                    : 'text-[var(--pt-text-secondary,#A3A8BD)] hover:text-white'
                }`}
              >
                New Account
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('existing');
                  setErrorMessage(null);
                }}
                className={`py-2 rounded-lg text-xs font-mono font-bold uppercase cursor-pointer transition-all ${
                  mode === 'existing'
                    ? 'pt-btn-primary text-white'
                    : 'text-[var(--pt-text-secondary,#A3A8BD)] hover:text-white'
                }`}
              >
                Existing Account
              </button>
            </div>

            {mode === 'new' ? (
              <>
                <div>
                  <label className="block text-[11px] font-mono uppercase text-[var(--pt-text-secondary,#A3A8BD)] mb-1">
                    Your Full Name *
                  </label>
                  <div className="relative">
                    <User className="absolute left-3 top-2.5 w-4 h-4 text-[var(--pt-text-muted,#737B94)]" />
                    <input
                      type="text"
                      required
                      value={employeeName}
                      onChange={(e) => setEmployeeName(e.target.value)}
                      placeholder="e.g. Alex Morgan"
                      className="w-full pl-9 pr-3 py-2 bg-[var(--pt-bg,#080B12)] border border-[var(--pt-border,#29243D)] rounded-xl text-white text-sm focus:outline-none focus:border-[var(--pt-primary,#A020F0)]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-mono uppercase text-[var(--pt-text-secondary,#A3A8BD)] mb-1">
                    Employee ID
                  </label>
                  <div className="px-3 py-2.5 bg-[var(--pt-bg,#080B12)]/70 border border-[var(--pt-border,#29243D)] rounded-xl flex items-start gap-2.5">
                    <Hash className="w-4 h-4 text-[#00D979] shrink-0 mt-0.5" />
                    <div className="space-y-0.5">
                      <div className="text-xs font-mono font-semibold text-white">
                        Auto-assigned sequentially (EMP-001, EMP-002, ...)
                      </div>
                      <div className="text-[10px] text-[var(--pt-text-secondary,#A3A8BD)]">
                        Globally unique across PalletTick and shown as soon as you join.
                      </div>
                    </div>
                  </div>
                </div>
              </>
            ) : (
              <div>
                <label className="block text-[11px] font-mono uppercase text-[var(--pt-text-secondary,#A3A8BD)] mb-1">
                  Your Existing Employee ID *
                </label>
                <div className="relative">
                  <Hash className="absolute left-3 top-2.5 w-4 h-4 text-[var(--pt-text-muted,#737B94)]" />
                  <input
                    type="text"
                    required
                    value={employeeCode}
                    onChange={(e) => setEmployeeCode(e.target.value.toUpperCase())}
                    placeholder="e.g. EMP-002"
                    className="w-full pl-9 pr-3 py-2 bg-[var(--pt-bg,#080B12)] border border-[var(--pt-border,#29243D)] rounded-xl text-white font-mono uppercase text-sm focus:outline-none focus:border-[var(--pt-primary,#A020F0)]"
                  />
                </div>
                <p className="mt-1.5 text-[10px] text-[var(--pt-text-secondary,#A3A8BD)]">
                  Your existing Employee ID is retained across all businesses you belong to.
                </p>
              </div>
            )}

            <div>
              <label className="block text-[11px] font-mono uppercase text-[var(--pt-text-secondary,#A3A8BD)] mb-1">
                {mode === 'new' ? 'Create 4-Digit Passcode *' : 'Your Existing 4-Digit Passcode *'}
              </label>
              <div className="relative">
                <Lock className="absolute left-3 top-2.5 w-4 h-4 text-[var(--pt-text-muted,#737B94)]" />
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  required
                  value={pin}
                  onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  placeholder="••••"
                  className="w-full pl-9 pr-3 py-2 bg-[var(--pt-bg,#080B12)] border border-[var(--pt-border,#29243D)] rounded-xl text-white font-mono text-center tracking-[0.4em] text-sm focus:outline-none focus:border-[var(--pt-primary,#A020F0)]"
                />
              </div>
            </div>

            <div className="pt-2 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={handleDismiss}
                className="h-10 px-4 rounded-xl border border-[var(--pt-border,#29243D)] text-[var(--pt-text-secondary,#A3A8BD)] hover:text-white font-mono text-xs uppercase cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={
                  isSubmitting ||
                  pin.length !== 4 ||
                  !inviteCode.trim() ||
                  (mode === 'existing' && employeeCode.trim().length < 2)
                }
                className="h-10 px-5 rounded-xl pt-btn-primary text-white font-mono font-bold text-xs uppercase tracking-wider inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Joining...</span>
                  </>
                ) : (
                  <>
                    <span>Join Business</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
