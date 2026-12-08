import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  Building2,
  ChevronDown,
  ArrowRight,
  LogOut,
  Plus,
  Loader2,
  AlertTriangle,
  Shield,
  ShieldAlert,
  Crown,
  UserCheck,
  HardHat,
  Check,
  Search,
  Users,
} from 'lucide-react';
import { BusinessSummary, UserAccount, UserRole } from '../types/delivery';
import {
  apiSwitchBusiness,
  getLastBusinessIdForEmployee,
} from '../services/palletTrackApi';
import { PalletTickLogo } from './PalletTickLogo';

interface BusinessSelectorViewProps {
  currentUser: UserAccount;
  businesses: BusinessSummary[];
  onBusinessSelected: (user: UserAccount) => void;
  onOpenCreateBusiness: () => void;
  onLogout: () => void;
}

function getRoleBadgeMeta(role: UserRole) {
  switch (role) {
    case 'super_admin':
      return {
        label: 'Super Admin',
        icon: ShieldAlert,
        cls: 'bg-amber-950/70 border-amber-500/40 text-amber-300',
      };
    case 'business_owner':
      return {
        label: 'Business Owner',
        icon: Crown,
        cls: 'bg-emerald-950/70 border-emerald-500/40 text-emerald-300',
      };
    case 'admin':
      return {
        label: 'Admin',
        icon: Shield,
        cls: 'bg-purple-950/70 border-purple-500/40 text-purple-300',
      };
    case 'supervisor':
      return {
        label: 'Supervisor',
        icon: UserCheck,
        cls: 'bg-sky-950/70 border-sky-500/40 text-sky-300',
      };
    default:
      return {
        label: 'Employee',
        icon: HardHat,
        cls: 'bg-slate-800/80 border-slate-600/50 text-slate-200',
      };
  }
}

export const BusinessSelectorView: React.FC<BusinessSelectorViewProps> = ({
  currentUser,
  businesses,
  onBusinessSelected,
  onOpenCreateBusiness,
  onLogout,
}) => {
  const isSuperAdmin =
    currentUser.role === 'super_admin' || currentUser.globalRole === 'super_admin';

  const lastSelectedBizId = getLastBusinessIdForEmployee(currentUser.employeeCode);
  const orderedBusinesses = useMemo(() => {
    if (!lastSelectedBizId) return businesses;
    const idx = businesses.findIndex((b) => b.id === lastSelectedBizId);
    if (idx <= 0) return businesses;
    const copy = [...businesses];
    const [remembered] = copy.splice(idx, 1);
    return [remembered, ...copy];
  }, [businesses, lastSelectedBizId]);

  const [selectedBusinessId, setSelectedBusinessId] = useState<string>(
    () => orderedBusinesses[0]?.id || ''
  );
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [dropdownFilter, setDropdownFilter] = useState('');
  const [isOpening, setIsOpening] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!selectedBusinessId && orderedBusinesses.length > 0) {
      setSelectedBusinessId(orderedBusinesses[0].id);
    } else if (
      selectedBusinessId &&
      orderedBusinesses.length > 0 &&
      !orderedBusinesses.some((b) => b.id === selectedBusinessId)
    ) {
      setSelectedBusinessId(orderedBusinesses[0].id);
    }
  }, [orderedBusinesses, selectedBusinessId]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent | TouchEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsDropdownOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsDropdownOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, []);

  const selectedBusiness =
    orderedBusinesses.find((b) => b.id === selectedBusinessId) || orderedBusinesses[0] || null;

  const filteredBusinesses = useMemo(() => {
    const q = dropdownFilter.trim().toLowerCase();
    if (!q) return orderedBusinesses;
    return orderedBusinesses.filter(
      (b) =>
        b.name.toLowerCase().includes(q) ||
        (b.siteName || '').toLowerCase().includes(q) ||
        (b.siteCode || '').toLowerCase().includes(q)
    );
  }, [orderedBusinesses, dropdownFilter]);

  const handleOpenSelected = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const targetId = selectedBusiness?.id;
    if (!targetId) return;
    setIsOpening(true);
    setErrorMessage(null);
    try {
      const res = await apiSwitchBusiness(targetId);
      onBusinessSelected(res.user);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Could not open business workspace.');
    } finally {
      setIsOpening(false);
    }
  };

  const selectedBadge = selectedBusiness ? getRoleBadgeMeta(selectedBusiness.role) : null;
  const SelectedRoleIcon = selectedBadge?.icon || Shield;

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

      {/* Second Menu: Business Dropdown Selector */}
      <div className="w-full max-w-md mx-auto my-auto py-6">
        <form
          onSubmit={handleOpenSelected}
          className="bg-[var(--pt-card,#15182A)] border border-[var(--pt-border,#29243D)] rounded-2xl p-5 sm:p-6 shadow-2xl space-y-5"
        >
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-[11px] font-mono uppercase tracking-wider text-[var(--pt-primary-light,#C084FC)]">
                {currentUser.employeeName} · {currentUser.employeeCode}
              </span>
              {isSuperAdmin && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-950/80 border border-amber-500/40 text-amber-300 text-[10px] font-mono font-bold uppercase">
                  <ShieldAlert className="w-3 h-3" />
                  <span>Unlimited Access</span>
                </span>
              )}
            </div>
            <h1 className="text-lg font-bold text-white">
              Select Business Workspace
            </h1>
            <p className="text-xs text-[var(--pt-text-secondary,#A3A8BD)] leading-relaxed">
              {isSuperAdmin
                ? 'Choose any business from the dropdown below to open with full Super Admin access.'
                : 'Choose one of your authorised businesses from the dropdown below to continue.'}
            </p>
          </div>

          {errorMessage && (
            <div className="p-3 rounded-xl bg-[#EF4444]/15 border border-[#EF4444]/40 text-red-200 text-xs flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 text-[#EF4444]" />
              <span>{errorMessage}</span>
            </div>
          )}

          {orderedBusinesses.length === 0 ? (
            <div className="p-6 rounded-xl bg-[var(--pt-bg,#080B12)] border border-[var(--pt-border,#29243D)] text-center space-y-2.5">
              <Building2 className="w-8 h-8 mx-auto text-[var(--pt-text-muted,#737B94)]" />
              <div className="text-xs text-[var(--pt-text-secondary,#A3A8BD)]">
                No active businesses found yet. Register a new business below to get started.
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Business Dropdown Menu */}
              <div className="relative" ref={dropdownRef}>
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="business-workspace-dropdown"
                    className="text-[11px] font-mono uppercase tracking-wider text-[var(--pt-text-secondary,#A3A8BD)]"
                  >
                    Business Menu
                  </label>
                  <span className="text-[10px] font-mono text-[var(--pt-text-muted,#737B94)]">
                    {orderedBusinesses.length}{' '}
                    {orderedBusinesses.length === 1 ? 'business' : 'businesses'}
                  </span>
                </div>

                <button
                  id="business-workspace-dropdown"
                  type="button"
                  aria-haspopup="listbox"
                  aria-expanded={isDropdownOpen}
                  disabled={isOpening}
                  onClick={() => setIsDropdownOpen((prev) => !prev)}
                  className={`w-full p-3.5 rounded-xl bg-[var(--pt-bg,#080B12)] border transition-all cursor-pointer flex items-center justify-between gap-3 text-left ${
                    isDropdownOpen
                      ? 'border-[var(--pt-primary,#A020F0)] ring-2 ring-[var(--pt-primary,#A020F0)]/20'
                      : 'border-[var(--pt-border,#29243D)] hover:border-[var(--pt-primary,#A020F0)]/60'
                  }`}
                >
                  {selectedBusiness && (
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-[var(--pt-card,#15182A)] border border-[var(--pt-border,#29243D)] flex items-center justify-center shrink-0">
                        <Building2 className="w-5 h-5 text-[#00D979]" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold text-white truncate">
                            {selectedBusiness.name}
                          </span>
                          {lastSelectedBizId === selectedBusiness.id && (
                            <span className="shrink-0 text-[10px] font-mono font-semibold uppercase tracking-wider text-[#00D979]">
                              Last Used
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 mt-1 flex-wrap">
                          {selectedBadge && (
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-mono font-bold uppercase ${selectedBadge.cls}`}
                            >
                              <SelectedRoleIcon className="w-3 h-3" />
                              <span>{selectedBadge.label}</span>
                            </span>
                          )}
                          {(selectedBusiness.siteName || selectedBusiness.siteCode) && (
                            <span className="text-[10px] font-mono text-[var(--pt-text-muted,#737B94)] truncate">
                              {[selectedBusiness.siteName, selectedBusiness.siteCode]
                                .filter(Boolean)
                                .join(' · ')}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  )}

                  <ChevronDown
                    className={`w-4 h-4 shrink-0 text-[var(--pt-text-secondary,#A3A8BD)] transition-transform ${
                      isDropdownOpen ? 'rotate-180 text-[var(--pt-primary-light,#C084FC)]' : ''
                    }`}
                  />
                </button>

                {/* Dropdown Options Panel */}
                {isDropdownOpen && (
                  <div
                    role="listbox"
                    aria-label="Available businesses"
                    className="absolute left-0 right-0 top-full mt-2 z-50 rounded-xl bg-[#0D111A] border border-[var(--pt-border,#29243D)] shadow-2xl overflow-hidden"
                  >
                    {orderedBusinesses.length >= 5 && (
                      <div className="p-2 border-b border-[var(--pt-border,#29243D)]">
                        <div className="relative">
                          <Search className="absolute left-2.5 top-2.5 w-3.5 h-3.5 text-[var(--pt-text-muted,#737B94)]" />
                          <input
                            type="text"
                            value={dropdownFilter}
                            onChange={(e) => setDropdownFilter(e.target.value)}
                            placeholder="Filter businesses..."
                            className="w-full h-8 pl-8 pr-2.5 rounded-lg bg-[var(--pt-bg,#080B12)] border border-[var(--pt-border,#29243D)] text-xs text-white focus:outline-none focus:border-[var(--pt-primary,#A020F0)]"
                          />
                        </div>
                      </div>
                    )}

                    <div className="max-h-60 overflow-y-auto py-1 divide-y divide-[var(--pt-border,#29243D)]/40">
                      {filteredBusinesses.length === 0 ? (
                        <div className="px-3.5 py-4 text-center text-xs font-mono text-[var(--pt-text-muted,#737B94)]">
                          No businesses matching "{dropdownFilter}"
                        </div>
                      ) : (
                        filteredBusinesses.map((biz) => {
                          const isSelected = biz.id === selectedBusiness?.id;
                          const badge = getRoleBadgeMeta(biz.role);
                          const RoleIcon = badge.icon;
                          const isLastUsed = Boolean(lastSelectedBizId && biz.id === lastSelectedBizId);

                          return (
                            <button
                              key={biz.id}
                              type="button"
                              role="option"
                              aria-selected={isSelected}
                              onClick={() => {
                                setSelectedBusinessId(biz.id);
                                setIsDropdownOpen(false);
                                setDropdownFilter('');
                              }}
                              className={`w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-2.5 cursor-pointer transition-colors ${
                                isSelected
                                  ? 'bg-[#00D979]/10 text-white'
                                  : 'text-[#E5E7EB] hover:bg-white/[0.06]'
                              }`}
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-2">
                                  <span className="text-xs font-bold truncate">{biz.name}</span>
                                  {isLastUsed && (
                                    <span className="shrink-0 text-[9px] font-mono uppercase text-[#00D979]">
                                      Last Used
                                    </span>
                                  )}
                                </div>
                                <div className="flex items-center gap-2 mt-1 flex-wrap">
                                  <span
                                    className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[9px] font-mono font-bold uppercase ${badge.cls}`}
                                  >
                                    <RoleIcon className="w-2.5 h-2.5" />
                                    <span>{badge.label}</span>
                                  </span>
                                  {typeof biz.memberCount === 'number' && (
                                    <span className="inline-flex items-center gap-1 text-[10px] font-mono text-[var(--pt-text-muted,#737B94)]">
                                      <Users className="w-2.5 h-2.5" />
                                      <span>{biz.memberCount}</span>
                                    </span>
                                  )}
                                  {(biz.siteName || biz.siteCode) && (
                                    <span className="text-[10px] font-mono text-[var(--pt-text-muted,#737B94)] truncate">
                                      {[biz.siteName, biz.siteCode].filter(Boolean).join(' · ')}
                                    </span>
                                  )}
                                </div>
                              </div>
                              {isSelected && (
                                <Check className="w-4 h-4 shrink-0 text-[#00D979]" />
                              )}
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}
              </div>

              <button
                type="submit"
                disabled={isOpening || !selectedBusiness}
                className="w-full h-11 rounded-xl pt-btn-primary text-white font-mono font-bold text-xs uppercase tracking-wider inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-40"
              >
                {isOpening ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Opening Workspace...</span>
                  </>
                ) : (
                  <>
                    <span>Open Business Workspace</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </div>
          )}

          <div className="pt-3 border-t border-[var(--pt-border,#29243D)]">
            <button
              type="button"
              onClick={onOpenCreateBusiness}
              className="w-full h-10 px-4 rounded-xl bg-[var(--pt-bg,#080B12)] hover:bg-white/5 border border-[var(--pt-border,#29243D)] text-xs font-mono font-bold uppercase tracking-wider text-[var(--pt-primary-light,#C084FC)] inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>Register a New Business</span>
            </button>
          </div>
        </form>
      </div>

      <div className="w-full max-w-md mx-auto text-center pb-2 text-[10px] text-[var(--pt-text-muted,#737B94)] font-mono">
        {isSuperAdmin
          ? `Super Admin Platform Access · ${currentUser.employeeCode}`
          : `Multi-Business Isolated Workspace · ${currentUser.employeeCode}`}
      </div>
    </div>
  );
};
