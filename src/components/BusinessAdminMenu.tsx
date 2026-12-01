import React, { useState, useRef, useEffect } from 'react';
import {
  Building2,
  ChevronDown,
  Users,
  KeyRound,
  Ticket,
  Plus,
  Settings,
  Check,
  Copy,
  ArrowLeftRight,
} from 'lucide-react';
import { UserAccount } from '../types/delivery';

interface BusinessAdminMenuProps {
  currentUser: UserAccount | null | undefined;
  onOpenUserManagement: (initialTab?: 'employees' | 'invites') => void;
  onOpenBusinessDetails: () => void;
  onOpenCreateBusiness?: () => void;
  onOpenSettings?: () => void;
  onSwitchBusiness?: (businessId: string) => void | Promise<void>;
  /** Compact sizing for the secondary Navbar vs Dashboard header */
  variant?: 'dashboard' | 'navbar';
}

function formatRoleLabel(role?: string): string {
  switch (role) {
    case 'super_admin':
      return 'Super Admin';
    case 'business_owner':
      return 'Business Owner';
    case 'admin':
      return 'Admin';
    case 'supervisor':
      return 'Supervisor';
    default:
      return 'Employee';
  }
}

export const BusinessAdminMenu: React.FC<BusinessAdminMenuProps> = ({
  currentUser,
  onOpenUserManagement,
  onOpenBusinessDetails,
  onOpenCreateBusiness,
  onOpenSettings,
  onSwitchBusiness,
  variant = 'dashboard',
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [copiedId, setCopiedId] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const isAdminOrOwner =
    currentUser?.role === 'super_admin' ||
    currentUser?.role === 'business_owner' ||
    currentUser?.role === 'admin';
  const isSupervisor = currentUser?.role === 'supervisor';

  useEffect(() => {
    if (!isOpen) return;
    const handleOutside = (e: MouseEvent | TouchEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [isOpen]);

  if (!currentUser || (!isAdminOrOwner && !isSupervisor)) {
    return null;
  }

  // Supervisors only manage staff lockouts, so keep a direct 1-click Staff button
  if (isSupervisor && !isAdminOrOwner) {
    const btnClasses =
      variant === 'dashboard'
        ? 'min-h-[44px] h-11 px-2.5 sm:px-3 rounded-xl bg-[#15191E] hover:bg-[#10241A] active:scale-[0.97] border border-[#00D979]/30 hover:border-[#00D979]/60 text-[#00D979] inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer shrink-0 whitespace-nowrap'
        : 'h-9 px-2.5 inline-flex items-center gap-1.5 text-[#00D979] hover:text-white bg-[var(--pt-bg-secondary,#101321)] hover:bg-[var(--pt-card,#15182A)] border border-[#00D979]/35 rounded-xl transition-colors cursor-pointer text-xs font-semibold shrink-0 whitespace-nowrap';

    return (
      <button
        type="button"
        onClick={() => onOpenUserManagement('employees')}
        className={btnClasses}
        aria-label="Staff Directory and PIN Lockouts"
        title="Staff Directory & PIN Lockouts"
      >
        <Users className="w-4 h-4 shrink-0" />
        <span className="text-xs font-semibold hidden sm:inline">Staff</span>
      </button>
    );
  }

  const businesses = currentUser.businesses || [];
  const canSwitchBusinesses = businesses.length > 1 && Boolean(onSwitchBusiness);
  const businessName = currentUser.activeBusinessName || 'Active Business';
  const businessId = currentUser.activeBusinessId || '';

  const handleCopyBusinessId = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!businessId) return;
    try {
      navigator.clipboard?.writeText(businessId);
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 1800);
    } catch {
      // Ignore restricted clipboard environments
    }
  };

  const triggerClasses =
    variant === 'dashboard'
      ? `min-h-[44px] h-11 px-2.5 sm:px-3 rounded-xl border inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer shrink-0 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00D979] ${
          isOpen
            ? 'bg-[#10241A] border-[#00D979] text-[#00D979]'
            : 'bg-[#15191E] hover:bg-[#10241A] border-[#00D979]/35 hover:border-[#00D979]/70 text-[#00D979]'
        }`
      : `h-9 px-2.5 sm:px-3 rounded-xl border inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer shrink-0 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00D979] ${
          isOpen
            ? 'bg-[#10241A] border-[#00D979] text-[#00D979]'
            : 'bg-[var(--pt-bg-secondary,#101321)] hover:bg-[#10241A] border-[#00D979]/35 hover:border-[#00D979]/70 text-[#00D979]'
        }`;

  return (
    <div className="relative shrink-0" ref={menuRef}>
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        aria-label="Business & User Administration Menu"
        title="Manage business, staff & login details"
        className={triggerClasses}
      >
        <Building2 className="w-4 h-4 shrink-0" />
        <span className="text-xs font-semibold hidden sm:inline">Admin</span>
        <ChevronDown
          className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${
            isOpen ? 'rotate-180' : ''
          }`}
        />
      </button>

      {isOpen && (
        <div
          role="menu"
          aria-label="Business administration menu"
          className="absolute right-0 top-full mt-2 z-50 w-[296px] sm:w-[320px] rounded-2xl bg-[#11151B] border border-white/[0.1] shadow-2xl overflow-hidden text-left"
        >
          {/* Business Summary Header (Clean unboxed metadata) */}
          <div className="px-4 py-3.5 border-b border-white/[0.07] bg-[#0C0F12]">
            <div className="text-sm font-bold text-[#F9FAFB] truncate">{businessName}</div>
            <div className="mt-1 flex items-center justify-between gap-2 text-xs text-[#9CA3AF]">
              <span className="truncate">
                {formatRoleLabel(currentUser.role)}
                <span className="mx-1.5 text-[#4B5563]" aria-hidden="true">
                  ·
                </span>
                <span className="font-mono text-[#D1D5DB]">{currentUser.employeeCode}</span>
              </span>
              {businessId && (
                <button
                  type="button"
                  onClick={handleCopyBusinessId}
                  className="inline-flex items-center gap-1 text-[11px] font-mono text-[#00D979] hover:text-[#34D399] cursor-pointer shrink-0 whitespace-nowrap"
                  title={`Copy Business ID: ${businessId}`}
                >
                  {copiedId ? (
                    <>
                      <Check className="w-3 h-3" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" />
                      <span>Copy ID</span>
                    </>
                  )}
                </button>
              )}
            </div>
          </div>

          {/* Primary Business & User Management Actions */}
          <div className="py-1.5">
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setIsOpen(false);
                onOpenUserManagement('employees');
              }}
              className="w-full px-4 py-2.5 flex items-start gap-3 hover:bg-white/[0.05] transition-colors cursor-pointer text-left"
            >
              <Users className="w-4 h-4 text-[#00D979] mt-0.5 shrink-0" />
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[#F9FAFB]">Manage Users &amp; PINs</div>
                <div className="text-[11px] text-[#9CA3AF] leading-snug mt-0.5">
                  Add staff &amp; supervisors, reset PINs, lock or unlock accounts
                </div>
              </div>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setIsOpen(false);
                onOpenBusinessDetails();
              }}
              className="w-full px-4 py-2.5 flex items-start gap-3 hover:bg-white/[0.05] transition-colors cursor-pointer text-left"
            >
              <KeyRound className="w-4 h-4 text-[#38BDF8] mt-0.5 shrink-0" />
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[#F9FAFB]">
                  Business &amp; Login Details
                </div>
                <div className="text-[11px] text-[#9CA3AF] leading-snug mt-0.5">
                  Direct login link, business ID, site info &amp; credentials
                </div>
              </div>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setIsOpen(false);
                onOpenUserManagement('invites');
              }}
              className="w-full px-4 py-2.5 flex items-start gap-3 hover:bg-white/[0.05] transition-colors cursor-pointer text-left"
            >
              <Ticket className="w-4 h-4 text-[#C084FC] mt-0.5 shrink-0" />
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[#F9FAFB]">Staff Invite Codes</div>
                <div className="text-[11px] text-[#9CA3AF] leading-snug mt-0.5">
                  Generate and revoke workspace invite codes
                </div>
              </div>
            </button>
          </div>

          {/* Multi-business Switcher (only shown if user belongs to multiple businesses) */}
          {canSwitchBusinesses && (
            <div className="border-t border-white/[0.07] py-1.5">
              <div className="px-4 py-1 flex items-center gap-1.5 text-[11px] font-medium text-[#6B7280]">
                <ArrowLeftRight className="w-3 h-3" />
                <span>Switch business</span>
              </div>
              <div className="max-h-36 overflow-y-auto">
                {businesses.map((biz) => {
                  const isCurrent = biz.id === currentUser.activeBusinessId;
                  return (
                    <button
                      key={biz.id}
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setIsOpen(false);
                        if (!isCurrent) {
                          onSwitchBusiness?.(biz.id);
                        }
                      }}
                      className={`w-full px-4 py-2 text-left text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                        isCurrent
                          ? 'text-[#00D979] font-semibold bg-[#00D979]/[0.07]'
                          : 'text-[#E5E7EB] hover:bg-white/[0.05]'
                      }`}
                    >
                      <span className="truncate">{biz.name}</span>
                      {isCurrent && <Check className="w-3.5 h-3.5 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Secondary Workspace Actions */}
          {(onOpenCreateBusiness || onOpenSettings) && (
            <div className="border-t border-white/[0.07] py-1.5 bg-[#0C0F12]/70">
              {onOpenCreateBusiness && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setIsOpen(false);
                    onOpenCreateBusiness();
                  }}
                  className="w-full px-4 py-2 flex items-center gap-2.5 text-xs font-medium text-[#D1D5DB] hover:text-white hover:bg-white/[0.05] transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 text-[#00D979] shrink-0" />
                  <span>Create New Business</span>
                </button>
              )}
              {onOpenSettings && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setIsOpen(false);
                    onOpenSettings();
                  }}
                  className="w-full px-4 py-2 flex items-center gap-2.5 text-xs font-medium text-[#D1D5DB] hover:text-white hover:bg-white/[0.05] transition-colors cursor-pointer"
                >
                  <Settings className="w-3.5 h-3.5 text-[#9CA3AF] shrink-0" />
                  <span>System Settings</span>
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
