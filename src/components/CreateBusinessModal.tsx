import React, { useState } from 'react';
import {
  Building2,
  X,
  Lock,
  User,
  Hash,
  AlertTriangle,
  Loader2,
  ChevronDown,
  ChevronUp,
  ArrowRight,
  CheckCircle2,
  Copy,
  Check,
} from 'lucide-react';
import { apiRegisterBusiness } from '../services/palletTrackApi';
import { UserAccount } from '../types/delivery';

interface CreateBusinessModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (user: UserAccount) => void;
}

export const CreateBusinessModal: React.FC<CreateBusinessModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
}) => {
  const [businessName, setBusinessName] = useState('');
  const [siteName, setSiteName] = useState('');
  const [siteCode, setSiteCode] = useState('');
  const [industry, setIndustry] = useState('');
  const [abn, setAbn] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [address, setAddress] = useState('');
  const [showOptionalDetails, setShowOptionalDetails] = useState(false);

  const [ownerName, setOwnerName] = useState('');
  const [ownerPin, setOwnerPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [createdWorkspace, setCreatedWorkspace] = useState<{
    user: UserAccount;
    businessName: string;
  } | null>(null);
  const [copiedId, setCopiedId] = useState(false);

  if (!isOpen) return null;

  const handleDismiss = () => {
    if (createdWorkspace) {
      const createdUser = createdWorkspace.user;
      setCreatedWorkspace(null);
      onSuccess(createdUser);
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

    if (businessName.trim().length < 2) {
      setErrorMessage('Business name must be at least 2 characters.');
      return;
    }
    if (ownerName.trim().length < 2) {
      setErrorMessage('Owner full name must be at least 2 characters.');
      return;
    }
    if (!/^\d{4}$/.test(ownerPin)) {
      setErrorMessage('Passcode must be exactly 4 numeric digits.');
      return;
    }
    if (ownerPin !== confirmPin) {
      setErrorMessage('Passcode entries do not match.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await apiRegisterBusiness({
        businessName: businessName.trim(),
        industry: industry.trim() || undefined,
        abn: abn.trim() || undefined,
        siteName: siteName.trim() || undefined,
        siteCode: siteCode.trim().toUpperCase() || undefined,
        contactPhone: contactPhone.trim() || undefined,
        address: address.trim() || undefined,
        ownerName: ownerName.trim(),
        ownerPin,
      });
      setCreatedWorkspace({
        user: res.user,
        businessName: res.business?.name || businessName.trim(),
      });
    } catch (err: any) {
      setErrorMessage(err?.message || 'Could not create business workspace.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Create a Business"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/80 backdrop-blur-sm"
      onClick={handleDismiss}
    >
      <div
        className="w-full max-w-md max-h-[92dvh] bg-[var(--pt-card,#15182A)] border-t sm:border border-[var(--pt-border,#29243D)] rounded-t-3xl sm:rounded-2xl shadow-2xl flex flex-col overflow-hidden text-white"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 bg-[var(--pt-bg-secondary,#101321)] border-b border-[var(--pt-border,#29243D)] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[var(--pt-primary,#A020F0)]/15 border border-[var(--pt-primary,#A020F0)]/40 flex items-center justify-center text-[var(--pt-primary-light,#C084FC)]">
              <Building2 className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-mono font-bold uppercase tracking-wider text-white">
                {createdWorkspace ? 'Workspace Created' : 'Register a New Business'}
              </h2>
              <p className="text-[11px] text-[var(--pt-text-secondary,#A3A8BD)]">
                {createdWorkspace
                  ? 'Save your assigned Owner Employee ID'
                  : 'Launch an isolated workspace as Business Owner'}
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

        {createdWorkspace ? (
          <div className="p-5 space-y-4">
            <div className="p-4 rounded-2xl bg-[#00D979]/10 border border-[#00D979]/35 flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-[#00D979] shrink-0 mt-0.5" />
              <div className="text-xs text-emerald-100 leading-relaxed">
                <strong className="text-white">{createdWorkspace.businessName}</strong> is ready. Your
                globally unique Owner Employee ID has been permanently assigned.
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-[var(--pt-bg,#080B12)] border border-[var(--pt-border,#29243D)] space-y-2">
              <div className="text-[10px] font-mono uppercase tracking-wider text-[var(--pt-text-secondary,#A3A8BD)]">
                Your Assigned Employee ID
              </div>
              <div className="flex items-center justify-between gap-3">
                <div className="text-2xl font-mono font-extrabold tracking-widest text-[#00D979]">
                  {createdWorkspace.user.employeeCode}
                </div>
                <button
                  type="button"
                  onClick={() => handleCopyEmployeeId(createdWorkspace.user.employeeCode)}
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
                Use <strong className="text-white font-mono">{createdWorkspace.user.employeeCode}</strong>{' '}
                and your 4-digit passcode whenever you sign in to PalletTick.
              </p>
            </div>

            <button
              type="button"
              onClick={handleDismiss}
              className="w-full h-11 rounded-xl pt-btn-primary text-white font-mono font-bold text-xs uppercase tracking-wider inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <span>Enter Workspace</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        ) : (
          /* Form Body */
          <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-4">
            {errorMessage && (
              <div className="p-3 rounded-xl bg-[#EF4444]/15 border border-[#EF4444]/40 text-red-200 text-xs flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 text-[#EF4444]" />
                <span>{errorMessage}</span>
              </div>
            )}

            {/* Business Identity */}
            <div className="space-y-3">
              <div className="text-[10px] font-mono font-bold uppercase tracking-wider text-[var(--pt-primary-light,#C084FC)]">
                1. Business Details
              </div>

              <div>
                <label className="block text-[11px] font-mono uppercase text-[var(--pt-text-secondary,#A3A8BD)] mb-1">
                  Business Name *
                </label>
                <input
                  type="text"
                  required
                  value={businessName}
                  onChange={(e) => setBusinessName(e.target.value)}
                  placeholder="e.g. Apex Steel Fabrication"
                  className="w-full px-3.5 py-2.5 bg-[var(--pt-bg,#080B12)] border border-[var(--pt-border,#29243D)] rounded-xl text-white text-sm focus:outline-none focus:border-[var(--pt-primary,#A020F0)] placeholder:text-[var(--pt-text-muted,#737B94)]"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-mono uppercase text-[var(--pt-text-secondary,#A3A8BD)] mb-1">
                    Primary Site
                  </label>
                  <input
                    type="text"
                    value={siteName}
                    onChange={(e) => setSiteName(e.target.value)}
                    placeholder="Main Warehouse"
                    className="w-full px-3 py-2 bg-[var(--pt-bg,#080B12)] border border-[var(--pt-border,#29243D)] rounded-xl text-white text-xs focus:outline-none focus:border-[var(--pt-primary,#A020F0)] placeholder:text-[var(--pt-text-muted,#737B94)]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-mono uppercase text-[var(--pt-text-secondary,#A3A8BD)] mb-1">
                    Site Code
                  </label>
                  <input
                    type="text"
                    value={siteCode}
                    onChange={(e) => setSiteCode(e.target.value.toUpperCase())}
                    placeholder="WH-01"
                    className="w-full px-3 py-2 bg-[var(--pt-bg,#080B12)] border border-[var(--pt-border,#29243D)] rounded-xl text-white font-mono uppercase text-xs focus:outline-none focus:border-[var(--pt-primary,#A020F0)] placeholder:text-[var(--pt-text-muted,#737B94)]"
                  />
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowOptionalDetails((prev) => !prev)}
                className="text-[11px] font-mono text-[var(--pt-text-secondary,#A3A8BD)] hover:text-white flex items-center gap-1 cursor-pointer"
              >
                {showOptionalDetails ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
                <span>{showOptionalDetails ? 'Hide' : 'Add'} industry, ABN &amp; contact details</span>
              </button>

              {showOptionalDetails && (
                <div className="space-y-2.5 pt-1">
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[10px] font-mono uppercase text-[var(--pt-text-secondary,#A3A8BD)] mb-1">
                        Industry
                      </label>
                      <input
                        type="text"
                        value={industry}
                        onChange={(e) => setIndustry(e.target.value)}
                        placeholder="Manufacturing"
                        className="w-full px-3 py-2 bg-[var(--pt-bg,#080B12)] border border-[var(--pt-border,#29243D)] rounded-xl text-white text-xs focus:outline-none focus:border-[var(--pt-primary,#A020F0)]"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-mono uppercase text-[var(--pt-text-secondary,#A3A8BD)] mb-1">
                        ABN / Tax ID
                      </label>
                      <input
                        type="text"
                        value={abn}
                        onChange={(e) => setAbn(e.target.value)}
                        placeholder="12 345 678 901"
                        className="w-full px-3 py-2 bg-[var(--pt-bg,#080B12)] border border-[var(--pt-border,#29243D)] rounded-xl text-white font-mono text-xs focus:outline-none focus:border-[var(--pt-primary,#A020F0)]"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[10px] font-mono uppercase text-[var(--pt-text-secondary,#A3A8BD)] mb-1">
                      Contact Phone
                    </label>
                    <input
                      type="tel"
                      value={contactPhone}
                      onChange={(e) => setContactPhone(e.target.value)}
                      placeholder="0400 000 000"
                      className="w-full px-3 py-2 bg-[var(--pt-bg,#080B12)] border border-[var(--pt-border,#29243D)] rounded-xl text-white text-xs focus:outline-none focus:border-[var(--pt-primary,#A020F0)]"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-mono uppercase text-[var(--pt-text-secondary,#A3A8BD)] mb-1">
                      Address
                    </label>
                    <input
                      type="text"
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      placeholder="Street address, suburb, state"
                      className="w-full px-3 py-2 bg-[var(--pt-bg,#080B12)] border border-[var(--pt-border,#29243D)] rounded-xl text-white text-xs focus:outline-none focus:border-[var(--pt-primary,#A020F0)]"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Owner Credentials */}
            <div className="pt-3 border-t border-[var(--pt-border,#29243D)] space-y-3">
              <div className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#00D979]">
                2. Business Owner Account
              </div>

              <div>
                <label className="block text-[11px] font-mono uppercase text-[var(--pt-text-secondary,#A3A8BD)] mb-1">
                  Owner Full Name *
                </label>
                <div className="relative">
                  <User className="absolute left-3 top-2.5 w-4 h-4 text-[var(--pt-text-muted,#737B94)]" />
                  <input
                    type="text"
                    required
                    value={ownerName}
                    onChange={(e) => setOwnerName(e.target.value)}
                    placeholder="e.g. Jordan Taylor"
                    className="w-full pl-9 pr-3 py-2 bg-[var(--pt-bg,#080B12)] border border-[var(--pt-border,#29243D)] rounded-xl text-white text-sm focus:outline-none focus:border-[var(--pt-primary,#A020F0)] placeholder:text-[var(--pt-text-muted,#737B94)]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-mono uppercase text-[var(--pt-text-secondary,#A3A8BD)] mb-1">
                  Owner Employee ID
                </label>
                <div className="px-3 py-2.5 bg-[var(--pt-bg,#080B12)]/70 border border-[var(--pt-border,#29243D)] rounded-xl flex items-start gap-2.5">
                  <Hash className="w-4 h-4 text-[#00D979] shrink-0 mt-0.5" />
                  <div className="space-y-0.5">
                    <div className="text-xs font-mono font-semibold text-white">
                      Auto-assigned sequentially (EMP-001, EMP-002, ...)
                    </div>
                    <div className="text-[10px] text-[var(--pt-text-secondary,#A3A8BD)]">
                      Globally unique across PalletTick and displayed immediately after creation.
                    </div>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-mono uppercase text-[var(--pt-text-secondary,#A3A8BD)] mb-1">
                    4-Digit Passcode *
                  </label>
                  <div className="relative">
                    <Lock className="absolute left-3 top-2.5 w-3.5 h-3.5 text-[var(--pt-text-muted,#737B94)]" />
                    <input
                      type="password"
                      inputMode="numeric"
                      maxLength={4}
                      required
                      value={ownerPin}
                      onChange={(e) => setOwnerPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                      placeholder="••••"
                      className="w-full pl-8 pr-3 py-2 bg-[var(--pt-bg,#080B12)] border border-[var(--pt-border,#29243D)] rounded-xl text-white font-mono text-center tracking-[0.35em] text-sm focus:outline-none focus:border-[var(--pt-primary,#A020F0)]"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-mono uppercase text-[var(--pt-text-secondary,#A3A8BD)] mb-1">
                    Confirm Passcode *
                  </label>
                  <div className="relative">
                    <Lock className="absolute left-3 top-2.5 w-3.5 h-3.5 text-[var(--pt-text-muted,#737B94)]" />
                    <input
                      type="password"
                      inputMode="numeric"
                      maxLength={4}
                      required
                      value={confirmPin}
                      onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                      placeholder="••••"
                      className="w-full pl-8 pr-3 py-2 bg-[var(--pt-bg,#080B12)] border border-[var(--pt-border,#29243D)] rounded-xl text-white font-mono text-center tracking-[0.35em] text-sm focus:outline-none focus:border-[var(--pt-primary,#A020F0)]"
                    />
                  </div>
                </div>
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
                disabled={isSubmitting || ownerPin.length !== 4 || confirmPin.length !== 4}
                className="h-10 px-5 rounded-xl pt-btn-primary text-white font-mono font-bold text-xs uppercase tracking-wider inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Creating...</span>
                  </>
                ) : (
                  <>
                    <span>Create Workspace</span>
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
