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

  if (!isOpen) return null;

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
    if (employeeCode.trim().length < 2) {
      setErrorMessage('Please enter your Employee ID.');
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
        employeeCode: employeeCode.trim().toUpperCase(),
        pin,
      });
      onSuccess(res.user, res.requiresBusinessSelection);
      onClose();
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
      onClick={onClose}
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
                Join an Existing Business
              </h2>
              <p className="text-[11px] text-[var(--pt-text-secondary,#A3A8BD)]">
                Enter your invite code to connect with Employee ID &amp; passcode
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-[var(--pt-bg,#080B12)] border border-[var(--pt-border,#29243D)] text-[var(--pt-text-secondary,#A3A8BD)] hover:text-white flex items-center justify-center cursor-pointer"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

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
              onClick={() => setMode('new')}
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
              onClick={() => setMode('existing')}
              className={`py-2 rounded-lg text-xs font-mono font-bold uppercase cursor-pointer transition-all ${
                mode === 'existing'
                  ? 'pt-btn-primary text-white'
                  : 'text-[var(--pt-text-secondary,#A3A8BD)] hover:text-white'
              }`}
            >
              Existing Account
            </button>
          </div>

          {mode === 'new' && (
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
          )}

          <div>
            <label className="block text-[11px] font-mono uppercase text-[var(--pt-text-secondary,#A3A8BD)] mb-1">
              {mode === 'new' ? 'Choose Your Employee ID *' : 'Your Existing Employee ID *'}
            </label>
            <div className="relative">
              <Hash className="absolute left-3 top-2.5 w-4 h-4 text-[var(--pt-text-muted,#737B94)]" />
              <input
                type="text"
                required
                value={employeeCode}
                onChange={(e) => setEmployeeCode(e.target.value.toUpperCase())}
                placeholder="e.g. EMP-204"
                className="w-full pl-9 pr-3 py-2 bg-[var(--pt-bg,#080B12)] border border-[var(--pt-border,#29243D)] rounded-xl text-white font-mono uppercase text-sm focus:outline-none focus:border-[var(--pt-primary,#A020F0)]"
              />
            </div>
          </div>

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
              onClick={onClose}
              className="h-10 px-4 rounded-xl border border-[var(--pt-border,#29243D)] text-[var(--pt-text-secondary,#A3A8BD)] hover:text-white font-mono text-xs uppercase cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting || pin.length !== 4 || !inviteCode.trim()}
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
      </div>
    </div>
  );
};
