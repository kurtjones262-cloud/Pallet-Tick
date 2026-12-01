import React, { useState, useEffect, useCallback } from 'react';
import {
  Building2,
  X,
  Copy,
  Check,
  Users,
  Ticket,
  KeyRound,
  Link2,
  Edit2,
  Save,
  Loader2,
  AlertTriangle,
  CheckCircle2,
  ShieldCheck,
} from 'lucide-react';
import { BusinessProfile, UserAccount } from '../types/delivery';
import {
  apiGetCurrentBusiness,
  apiUpdateCurrentBusiness,
} from '../services/palletTrackApi';

interface BusinessDetailsModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: UserAccount;
  onBusinessProfileUpdated?: (updated: BusinessProfile) => void;
  onOpenUserManagement?: (initialTab?: 'employees' | 'invites') => void;
}

function formatRoleTitle(role?: string): string {
  switch (role) {
    case 'super_admin':
      return 'Super Admin';
    case 'business_owner':
      return 'Business Owner';
    case 'admin':
      return 'Administrator';
    case 'supervisor':
      return 'Supervisor';
    default:
      return 'Employee';
  }
}

export const BusinessDetailsModal: React.FC<BusinessDetailsModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  onBusinessProfileUpdated,
  onOpenUserManagement,
}) => {
  const [profile, setProfile] = useState<BusinessProfile | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  // Edit business form state
  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [bizName, setBizName] = useState('');
  const [bizIndustry, setBizIndustry] = useState('');
  const [bizAbn, setBizAbn] = useState('');
  const [bizSiteName, setBizSiteName] = useState('');
  const [bizSiteCode, setBizSiteCode] = useState('');
  const [bizEmail, setBizEmail] = useState('');
  const [bizPhone, setBizPhone] = useState('');
  const [bizAddress, setBizAddress] = useState('');

  const canEditBusiness =
    currentUser.role === 'super_admin' ||
    currentUser.role === 'business_owner' ||
    currentUser.role === 'admin';

  const loadBusinessProfile = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const data = await apiGetCurrentBusiness();
      setProfile(data);
      setBizName(data.name || '');
      setBizIndustry(data.industry || '');
      setBizAbn(data.abn || '');
      setBizSiteName(data.siteName || '');
      setBizSiteCode(data.siteCode || '');
      setBizEmail(data.contactEmail || '');
      setBizPhone(data.contactPhone || '');
      setBizAddress(data.address || '');
    } catch (err: any) {
      setErrorMessage(err?.message || 'Failed to load business profile.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isOpen) {
      setIsEditing(false);
      setSuccessMessage(null);
      loadBusinessProfile();
    }
  }, [isOpen, currentUser.activeBusinessId, loadBusinessProfile]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const businessId = profile?.id || currentUser.activeBusinessId || '';
  const businessSlug = profile?.slug || '';
  const loginIdentifier = businessSlug || businessId;
  const directLoginUrl =
    typeof window !== 'undefined' && loginIdentifier
      ? `${window.location.origin}/?business=${encodeURIComponent(loginIdentifier)}`
      : '';

  const copyValue = (key: string, value: string) => {
    if (!value) return;
    try {
      navigator.clipboard?.writeText(value);
      setCopiedField(key);
      setTimeout(() => setCopiedField((prev) => (prev === key ? null : prev)), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEditBusiness) return;
    setIsSaving(true);
    setErrorMessage(null);
    setSuccessMessage(null);
    try {
      const updated = await apiUpdateCurrentBusiness({
        name: bizName.trim(),
        industry: bizIndustry.trim() || null,
        abn: bizAbn.trim() || null,
        siteName: bizSiteName.trim() || null,
        siteCode: bizSiteCode.trim().toUpperCase() || null,
        contactEmail: bizEmail.trim() || null,
        contactPhone: bizPhone.trim() || null,
        address: bizAddress.trim() || null,
      });
      setProfile(updated);
      setIsEditing(false);
      setSuccessMessage('Business details updated.');
      onBusinessProfileUpdated?.(updated);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Could not save business details.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="business-details-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-sm animate-fade-in"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[90dvh] bg-[#11151B] border border-white/[0.1] rounded-2xl shadow-2xl overflow-hidden flex flex-col text-[#F3F4F6]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 bg-[#0C0F12] border-b border-white/[0.07] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#10241A] border border-[#00D979]/35 flex items-center justify-center text-[#00D979] shrink-0">
              <Building2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="business-details-modal-title"
                className="text-base font-bold text-[#F9FAFB] truncate"
              >
                {profile?.name || currentUser.activeBusinessName || 'Business Workspace'}
              </h2>
              <div className="text-xs text-[#9CA3AF] truncate">
                Business &amp; Login Details
                <span className="mx-1.5 text-[#4B5563]" aria-hidden="true">
                  ·
                </span>
                <span>{formatRoleTitle(currentUser.role)}</span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close business details"
            className="w-9 h-9 rounded-xl text-[#9CA3AF] hover:text-white hover:bg-white/[0.06] flex items-center justify-center cursor-pointer transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-5 py-5 space-y-6">
          {errorMessage && (
            <div className="p-3 rounded-xl bg-[#EF4444]/15 border border-[#EF4444]/40 text-red-200 text-xs flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 text-[#EF4444]" />
              <span>{errorMessage}</span>
            </div>
          )}

          {successMessage && (
            <div className="p-3 rounded-xl bg-[#00D979]/15 border border-[#00D979]/40 text-emerald-200 text-xs flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-[#00D979]" />
              <span>{successMessage}</span>
            </div>
          )}

          {isLoading ? (
            <div className="py-12 flex flex-col items-center justify-center gap-2 text-[#9CA3AF]">
              <Loader2 className="w-5 h-5 animate-spin text-[#00D979]" />
              <span className="text-xs">Loading business and login details...</span>
            </div>
          ) : (
            <>
              {/* 1. Business Login Details */}
              <section className="space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-[#F9FAFB] flex items-center gap-2">
                    <KeyRound className="w-4 h-4 text-[#00D979]" />
                    <span>Business Login Details</span>
                  </h3>
                  <span className="text-xs text-[#9CA3AF]">Isolated tenant sign-in</span>
                </div>

                {/* Direct Login URL */}
                <div className="p-3.5 rounded-xl bg-[#0C0F12] border border-white/[0.07] space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-[#9CA3AF] flex items-center gap-1.5">
                      <Link2 className="w-3.5 h-3.5 text-[#00D979]" />
                      <span>Direct Business Login Link</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => copyValue('loginUrl', directLoginUrl)}
                      className="px-2.5 py-1 rounded-lg bg-[#10241A] hover:bg-[#143324] border border-[#00D979]/40 text-[#00D979] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
                    >
                      {copiedField === 'loginUrl' ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          <span>Copied Link</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copy Link</span>
                        </>
                      )}
                    </button>
                  </div>
                  <div className="font-mono text-xs text-[#E5E7EB] break-all select-all">
                    {directLoginUrl || 'Unavailable'}
                  </div>
                  <p className="text-[11px] text-[#9CA3AF] leading-relaxed">
                    Open this link on any warehouse tablet or staff device to load{' '}
                    <span className="text-[#F3F4F6] font-medium">
                      {profile?.name || currentUser.activeBusinessName}
                    </span>{' '}
                    on the login screen automatically. Staff select their name from the dropdown (or
                    type their Employee ID) and enter their 4-digit PIN.
                  </p>
                </div>

                {/* Key Identifiers & Your Login Credentials */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="p-3.5 rounded-xl bg-[#0C0F12] border border-white/[0.07] flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-[11px] text-[#9CA3AF]">Business ID</div>
                      <div className="font-mono text-xs font-semibold text-[#F9FAFB] truncate mt-0.5">
                        {businessId || '—'}
                      </div>
                    </div>
                    {businessId && (
                      <button
                        type="button"
                        onClick={() => copyValue('bizId', businessId)}
                        className="px-2 py-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] text-[#D1D5DB] text-xs inline-flex items-center gap-1 cursor-pointer shrink-0"
                        title="Copy Business ID"
                      >
                        {copiedField === 'bizId' ? (
                          <Check className="w-3.5 h-3.5 text-[#00D979]" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    )}
                  </div>

                  <div className="p-3.5 rounded-xl bg-[#0C0F12] border border-white/[0.07] flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-[11px] text-[#9CA3AF]">Workspace Code</div>
                      <div className="font-mono text-xs font-semibold text-[#F9FAFB] truncate mt-0.5">
                        {businessSlug || '—'}
                      </div>
                    </div>
                    {businessSlug && (
                      <button
                        type="button"
                        onClick={() => copyValue('slug', businessSlug)}
                        className="px-2 py-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] text-[#D1D5DB] text-xs inline-flex items-center gap-1 cursor-pointer shrink-0"
                        title="Copy Workspace Code"
                      >
                        {copiedField === 'slug' ? (
                          <Check className="w-3.5 h-3.5 text-[#00D979]" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    )}
                  </div>

                  <div className="p-3.5 rounded-xl bg-[#0C0F12] border border-white/[0.07] flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-[11px] text-[#9CA3AF]">Your Login ID</div>
                      <div className="font-mono text-xs font-semibold text-[#00D979] truncate mt-0.5">
                        {currentUser.employeeCode}
                      </div>
                      <div className="text-[11px] text-[#9CA3AF] truncate">
                        {currentUser.employeeName} · {formatRoleTitle(currentUser.role)}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => copyValue('empCode', currentUser.employeeCode)}
                      className="px-2 py-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] text-[#D1D5DB] text-xs inline-flex items-center gap-1 cursor-pointer shrink-0"
                      title="Copy your Employee Login ID"
                    >
                      {copiedField === 'empCode' ? (
                        <Check className="w-3.5 h-3.5 text-[#00D979]" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>

                  <div className="p-3.5 rounded-xl bg-[#0C0F12] border border-white/[0.07]">
                    <div className="text-[11px] text-[#9CA3AF] flex items-center gap-1.5">
                      <ShieldCheck className="w-3.5 h-3.5 text-[#00D979]" />
                      <span>Primary Business Owner</span>
                    </div>
                    <div className="text-xs font-semibold text-[#F9FAFB] truncate mt-0.5">
                      {profile?.ownerName || currentUser.employeeName}
                    </div>
                    <div className="font-mono text-[11px] text-[#9CA3AF] truncate">
                      ID: {profile?.ownerEmployeeCode || currentUser.employeeCode}
                    </div>
                  </div>
                </div>
              </section>

              {/* 2. Live Workspace Overview (Clean hairline-separated tabular metrics) */}
              <section className="pt-5 border-t border-white/[0.07] space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <h3 className="text-sm font-semibold text-[#F9FAFB]">Team &amp; Workspace Summary</h3>
                  {onOpenUserManagement && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenUserManagement('employees');
                        }}
                        className="px-3 py-1.5 rounded-lg bg-[#00D979] hover:bg-[#10E88A] text-[#06150E] font-semibold text-xs inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
                      >
                        <Users className="w-3.5 h-3.5" />
                        <span>Manage Users</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenUserManagement('invites');
                        }}
                        className="px-3 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.08] text-[#F3F4F6] font-semibold text-xs inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
                      >
                        <Ticket className="w-3.5 h-3.5 text-[#C084FC]" />
                        <span>Invite Codes</span>
                      </button>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-white/[0.07] rounded-xl bg-[#0C0F12] border border-white/[0.07]">
                  <div className="px-3.5 py-3">
                    <div className="text-[11px] text-[#9CA3AF]">Active Staff</div>
                    <div className="text-xl font-bold tabular-nums text-[#F9FAFB] mt-0.5">
                      {(profile?.memberCount ?? 0).toLocaleString()}
                    </div>
                  </div>
                  <div className="px-3.5 py-3">
                    <div className="text-[11px] text-[#9CA3AF]">Locked Accounts</div>
                    <div
                      className={`text-xl font-bold tabular-nums mt-0.5 ${
                        (profile?.lockedMembersCount ?? 0) > 0
                          ? 'text-[#F59E0B]'
                          : 'text-[#00D979]'
                      }`}
                    >
                      {(profile?.lockedMembersCount ?? 0).toLocaleString()}
                    </div>
                  </div>
                  <div className="px-3.5 py-3">
                    <div className="text-[11px] text-[#9CA3AF]">Pending Invites</div>
                    <div className="text-xl font-bold tabular-nums text-[#F9FAFB] mt-0.5">
                      {(profile?.pendingInvitesCount ?? 0).toLocaleString()}
                    </div>
                  </div>
                  <div className="px-3.5 py-3">
                    <div className="text-[11px] text-[#9CA3AF]">Total Dockets</div>
                    <div className="text-xl font-bold tabular-nums text-[#F9FAFB] mt-0.5">
                      {(profile?.deliveryCount ?? 0).toLocaleString()}
                    </div>
                  </div>
                </div>
              </section>

              {/* 3. Business & Facility Information */}
              <section className="pt-5 border-t border-white/[0.07] space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-[#F9FAFB]">
                    Business &amp; Facility Information
                  </h3>
                  {canEditBusiness && !isEditing && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsEditing(true);
                        setSuccessMessage(null);
                        setErrorMessage(null);
                      }}
                      className="px-3 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.08] text-[#F3F4F6] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                      <span>Edit Details</span>
                    </button>
                  )}
                </div>

                {isEditing && canEditBusiness ? (
                  <form
                    onSubmit={handleSave}
                    className="p-4 rounded-xl bg-[#0C0F12] border border-white/[0.08] space-y-3"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-medium text-[#9CA3AF] mb-1">
                          Business Name *
                        </label>
                        <input
                          type="text"
                          required
                          value={bizName}
                          onChange={(e) => setBizName(e.target.value)}
                          className="w-full px-3 py-2 rounded-lg bg-[#15191E] border border-white/[0.1] text-white text-xs focus:outline-none focus:border-[#00D979]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-[#9CA3AF] mb-1">
                          Industry
                        </label>
                        <input
                          type="text"
                          value={bizIndustry}
                          onChange={(e) => setBizIndustry(e.target.value)}
                          placeholder="e.g. Heavy Equipment & Parts"
                          className="w-full px-3 py-2 rounded-lg bg-[#15191E] border border-white/[0.1] text-white text-xs focus:outline-none focus:border-[#00D979]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-[#9CA3AF] mb-1">
                          Primary Site / Warehouse Name
                        </label>
                        <input
                          type="text"
                          value={bizSiteName}
                          onChange={(e) => setBizSiteName(e.target.value)}
                          placeholder="e.g. Main Distribution Centre"
                          className="w-full px-3 py-2 rounded-lg bg-[#15191E] border border-white/[0.1] text-white text-xs focus:outline-none focus:border-[#00D979]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-[#9CA3AF] mb-1">
                          Site Code
                        </label>
                        <input
                          type="text"
                          value={bizSiteCode}
                          onChange={(e) => setBizSiteCode(e.target.value.toUpperCase())}
                          placeholder="e.g. WH-01"
                          className="w-full px-3 py-2 rounded-lg bg-[#15191E] border border-white/[0.1] text-white font-mono uppercase text-xs focus:outline-none focus:border-[#00D979]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-[#9CA3AF] mb-1">
                          ABN / Registration
                        </label>
                        <input
                          type="text"
                          value={bizAbn}
                          onChange={(e) => setBizAbn(e.target.value)}
                          className="w-full px-3 py-2 rounded-lg bg-[#15191E] border border-white/[0.1] text-white font-mono text-xs focus:outline-none focus:border-[#00D979]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-[#9CA3AF] mb-1">
                          Contact Email
                        </label>
                        <input
                          type="email"
                          value={bizEmail}
                          onChange={(e) => setBizEmail(e.target.value)}
                          className="w-full px-3 py-2 rounded-lg bg-[#15191E] border border-white/[0.1] text-white text-xs focus:outline-none focus:border-[#00D979]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-[#9CA3AF] mb-1">
                          Contact Phone
                        </label>
                        <input
                          type="tel"
                          value={bizPhone}
                          onChange={(e) => setBizPhone(e.target.value)}
                          className="w-full px-3 py-2 rounded-lg bg-[#15191E] border border-white/[0.1] text-white text-xs focus:outline-none focus:border-[#00D979]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-[#9CA3AF] mb-1">
                          Address
                        </label>
                        <input
                          type="text"
                          value={bizAddress}
                          onChange={(e) => setBizAddress(e.target.value)}
                          className="w-full px-3 py-2 rounded-lg bg-[#15191E] border border-white/[0.1] text-white text-xs focus:outline-none focus:border-[#00D979]"
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-end gap-2 pt-2">
                      <button
                        type="button"
                        onClick={() => setIsEditing(false)}
                        className="px-3.5 py-2 rounded-lg border border-white/[0.1] text-[#9CA3AF] hover:text-white text-xs font-medium cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={isSaving || bizName.trim().length < 2}
                        className="px-4 py-2 rounded-lg bg-[#00D979] hover:bg-[#10E88A] text-[#06150E] font-semibold text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                      >
                        {isSaving ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Save className="w-3.5 h-3.5" />
                        )}
                        <span>Save Changes</span>
                      </button>
                    </div>
                  </form>
                ) : (
                  <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 p-4 rounded-xl bg-[#0C0F12] border border-white/[0.07] text-xs">
                    <div>
                      <dt className="text-[11px] text-[#9CA3AF]">Business Name</dt>
                      <dd className="text-[#F9FAFB] font-medium mt-0.5">
                        {profile?.name || '—'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-[#9CA3AF]">Primary Facility / Site</dt>
                      <dd className="text-[#F9FAFB] font-medium mt-0.5">
                        {[profile?.siteName || 'Main Facility', profile?.siteCode]
                          .filter(Boolean)
                          .join(' · ')}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-[#9CA3AF]">Industry</dt>
                      <dd className="text-[#E5E7EB] mt-0.5">{profile?.industry || 'Not set'}</dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-[#9CA3AF]">ABN / Registration</dt>
                      <dd className="font-mono text-[#E5E7EB] mt-0.5">
                        {profile?.abn || 'Not set'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-[#9CA3AF]">Contact Email</dt>
                      <dd className="text-[#E5E7EB] mt-0.5">
                        {profile?.contactEmail || 'Not set'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-[#9CA3AF]">Contact Phone</dt>
                      <dd className="text-[#E5E7EB] mt-0.5">
                        {profile?.contactPhone || 'Not set'}
                      </dd>
                    </div>
                    <div className="sm:col-span-2">
                      <dt className="text-[11px] text-[#9CA3AF]">Address</dt>
                      <dd className="text-[#E5E7EB] mt-0.5">{profile?.address || 'Not set'}</dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-[#9CA3AF]">Workspace Created</dt>
                      <dd className="font-mono text-[#9CA3AF] mt-0.5">
                        {profile?.createdAt
                          ? new Date(profile.createdAt).toLocaleDateString()
                          : '—'}
                      </dd>
                    </div>
                  </dl>
                )}
              </section>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 bg-[#0C0F12] border-t border-white/[0.07] flex items-center justify-between gap-3 shrink-0">
          <span className="text-xs text-[#9CA3AF] truncate">
            Strict tenant isolation active for this workspace
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.08] text-white text-xs font-semibold cursor-pointer transition-colors shrink-0"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
