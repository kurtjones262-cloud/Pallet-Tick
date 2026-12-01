import React, { useState } from 'react';
import {
  Building2,
  ChevronRight,
  LogOut,
  Plus,
  Loader2,
  AlertTriangle,
  Shield,
  ShieldAlert,
  Crown,
  UserCheck,
  HardHat,
} from 'lucide-react';
import { BusinessSummary, UserAccount, UserRole } from '../types/delivery';
import {
  apiSwitchBusiness,
  getLastBusinessIdForEmployee,
} from '../services/palletTrackApi';
import { PartTrackLogo } from './PartTrackLogo';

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
  const [selectingId, setSelectingId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const lastSelectedBizId = getLastBusinessIdForEmployee(currentUser.employeeCode);
  const orderedBusinesses = React.useMemo(() => {
    if (!lastSelectedBizId) return businesses;
    const idx = businesses.findIndex((b) => b.id === lastSelectedBizId);
    if (idx <= 0) return businesses;
    const copy = [...businesses];
    const [remembered] = copy.splice(idx, 1);
    return [remembered, ...copy];
  }, [businesses, lastSelectedBizId]);

  const handleSelect = async (businessId: string) => {
    setSelectingId(businessId);
    setErrorMessage(null);
    try {
      const res = await apiSwitchBusiness(businessId);
      onBusinessSelected(res.user);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Could not open business workspace.');
    } finally {
      setSelectingId(null);
    }
  };

  return (
    <div className="min-h-dvh w-full bg-[var(--pt-bg,#080B12)] text-white flex flex-col justify-between p-4 sm:p-6">
      {/* Top Bar */}
      <div className="w-full max-w-md mx-auto flex items-center justify-between pt-2">
        <PartTrackLogo size="sm" showTagline />
        <button
          type="button"
          onClick={onLogout}
          className="h-9 px-3 rounded-xl bg-[var(--pt-card,#15182A)] border border-[var(--pt-border,#29243D)] hover:border-[#EF4444]/40 text-xs font-mono text-[var(--pt-text-secondary,#A3A8BD)] hover:text-[#FCA5A5] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Sign Out</span>
        </button>
      </div>

      {/* Main Selector Card */}
      <div className="w-full max-w-md mx-auto my-auto py-6">
        <div className="bg-[var(--pt-card,#15182A)] border border-[var(--pt-border,#29243D)] rounded-2xl p-5 shadow-2xl space-y-4">
          <div>
            <div className="text-[11px] font-mono uppercase tracking-wider text-[var(--pt-primary-light,#C084FC)]">
              {currentUser.employeeName} · {currentUser.employeeCode}
            </div>
            <h1 className="text-lg font-bold text-white mt-0.5">
              Select a Business Workspace
            </h1>
            <p className="text-xs text-[var(--pt-text-secondary,#A3A8BD)] mt-1">
              Showing only businesses authorised for your account.
            </p>
          </div>

          {errorMessage && (
            <div className="p-3 rounded-xl bg-[#EF4444]/15 border border-[#EF4444]/40 text-red-200 text-xs flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 text-[#EF4444]" />
              <span>{errorMessage}</span>
            </div>
          )}

          {orderedBusinesses.length === 0 ? (
            <div className="p-6 rounded-xl bg-[var(--pt-bg,#080B12)] border border-[var(--pt-border,#29243D)] text-center space-y-3">
              <Building2 className="w-8 h-8 mx-auto text-[var(--pt-text-muted,#737B94)]" />
              <div className="text-xs text-[var(--pt-text-secondary,#A3A8BD)]">
                No active business memberships were found for your account.
              </div>
            </div>
          ) : (
            <div className="space-y-2.5 max-h-[48dvh] overflow-y-auto pr-0.5">
              {orderedBusinesses.map((biz) => {
                const badge = getRoleBadgeMeta(biz.role);
                const RoleIcon = badge.icon;
                const isBusy = selectingId === biz.id;
                const isLastUsed = Boolean(lastSelectedBizId && biz.id === lastSelectedBizId);
                return (
                  <button
                    key={biz.id}
                    type="button"
                    disabled={selectingId !== null}
                    onClick={() => handleSelect(biz.id)}
                    className={`w-full p-3.5 rounded-xl bg-[var(--pt-bg,#080B12)] hover:bg-[var(--pt-bg-secondary,#101321)] border transition-all cursor-pointer flex items-center justify-between gap-3 text-left disabled:opacity-50 ${
                      isLastUsed
                        ? 'border-[#00D979]/50 hover:border-[#00D979]'
                        : 'border-[var(--pt-border,#29243D)] hover:border-[var(--pt-primary,#A020F0)]/60'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-[var(--pt-card,#15182A)] border border-[var(--pt-border,#29243D)] flex items-center justify-center shrink-0">
                        <Building2 className="w-5 h-5 text-[#00D979]" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold text-white truncate">{biz.name}</span>
                          {isLastUsed && (
                            <span className="shrink-0 text-[10px] font-mono font-semibold uppercase tracking-wider text-[#00D979]">
                              Last Used
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 mt-1 flex-wrap">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-mono font-bold uppercase ${badge.cls}`}
                          >
                            <RoleIcon className="w-3 h-3" />
                            <span>{badge.label}</span>
                          </span>
                          {(biz.siteName || biz.siteCode) && (
                            <span className="text-[10px] font-mono text-[var(--pt-text-muted,#737B94)] truncate">
                              {[biz.siteName, biz.siteCode].filter(Boolean).join(' · ')}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="shrink-0 text-[var(--pt-text-secondary,#A3A8BD)]">
                      {isBusy ? (
                        <Loader2 className="w-4 h-4 animate-spin text-[#00D979]" />
                      ) : (
                        <ChevronRight className="w-4 h-4" />
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          <div className="pt-2 border-t border-[var(--pt-border,#29243D)]">
            <button
              type="button"
              onClick={onOpenCreateBusiness}
              className="w-full h-10 px-4 rounded-xl bg-[var(--pt-bg,#080B12)] hover:bg-white/5 border border-[var(--pt-border,#29243D)] text-xs font-mono font-bold uppercase tracking-wider text-[var(--pt-primary-light,#C084FC)] inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>Register a New Business</span>
            </button>
          </div>
        </div>
      </div>

      <div className="w-full max-w-md mx-auto text-center pb-2 text-[10px] text-[var(--pt-text-muted,#737B94)] font-mono">
        Multi-Business Isolated Workspace · {currentUser.employeeCode}
      </div>
    </div>
  );
};
