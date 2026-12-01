import React, { useState, useRef, useEffect } from 'react';
import {
  LayoutGrid,
  ClipboardList,
  FolderKanban,
  Upload,
  BarChart3,
  Settings,
  ChevronDown,
  Users,
  LogOut,
  Building2,
  Check,
} from 'lucide-react';
import { Delivery, UserAccount } from '../types/delivery';
import { BRANDING } from '../config/branding';
import { PartTrackLogo } from './PartTrackLogo';

export type NavTabId = 'dashboard' | 'orders' | 'groups' | 'reports' | 'checklist' | 'scanner';

interface NavbarProps {
  activeTab: NavTabId;
  setActiveTab: (tab: NavTabId) => void;
  activeDelivery: Delivery | null;
  onUpdateDelivery?: (updated: Delivery) => void;
  onOpenNewDelivery?: () => void;
  onOpenDeliveriesList: () => void;
  onOpenTestSheet?: () => void;
  onOpenSettings: () => void;
  currentUser?: UserAccount | null;
  onOpenUserManagement?: () => void;
  onSwitchBusiness?: (businessId: string) => void | Promise<void>;
  onLogout?: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  activeTab,
  setActiveTab,
  activeDelivery,
  onOpenNewDelivery,
  onOpenDeliveriesList,
  onOpenSettings,
  currentUser,
  onOpenUserManagement,
  onSwitchBusiness,
  onLogout,
}) => {
  const [isBusinessMenuOpen, setIsBusinessMenuOpen] = useState(false);
  const businessMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent | TouchEvent) => {
      if (businessMenuRef.current && !businessMenuRef.current.contains(e.target as Node)) {
        setIsBusinessMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
    };
  }, []);

  const businesses = currentUser?.businesses || [];
  const canSwitchBusinesses = businesses.length > 1 && Boolean(onSwitchBusiness);
  const canOpenUsers =
    currentUser?.role === 'super_admin' ||
    currentUser?.role === 'business_owner' ||
    currentUser?.role === 'admin' ||
    currentUser?.role === 'supervisor';
  const parts = activeDelivery?.parts || [];

  const total = (activeDelivery as any)?.stats?.totalParts ?? parts.length;
  const received =
    (activeDelivery as any)?.stats?.receivedParts ??
    parts.filter((p) => p.status === 'received').length;

  return (
    <>
      {/* =========================================================================
       * TOP BAR: Shown on operational views (Dashboard renders its own compact header)
       * ========================================================================= */}
      {activeTab !== 'dashboard' && (
      <header className="sticky top-0 z-30 bg-[var(--pt-bg,#080B12)]/95 backdrop-blur-md border-b border-[var(--pt-border,#29243D)] pt-safe">
        <div className="max-w-6xl mx-auto px-3 sm:px-6 h-13 flex items-center justify-between gap-2 sm:gap-3">
          {/* Left: PartTrack Brand + Business Switcher + Active Docket Selector */}
          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
            <button
              onClick={() => setActiveTab('dashboard')}
              className="flex items-center gap-2 shrink-0 cursor-pointer text-left group"
              title={`${BRANDING.appName} — ${BRANDING.tagline}`}
            >
              <PartTrackLogo size="xs" />
            </button>

            {currentUser?.activeBusinessName && (
              <div className="relative hidden md:block" ref={businessMenuRef}>
                {canSwitchBusinesses ? (
                  <button
                    type="button"
                    onClick={() => setIsBusinessMenuOpen((prev) => !prev)}
                    className="flex items-center gap-1.5 py-1 px-2 rounded-lg bg-[var(--pt-bg-secondary,#101321)] hover:bg-[var(--pt-card,#15182A)] border border-[var(--pt-border,#29243D)] text-[11px] font-mono font-semibold text-[#00D979] max-w-[160px] cursor-pointer transition-colors"
                    title="Switch active business workspace"
                  >
                    <Building2 className="w-3 h-3 shrink-0" />
                    <span className="truncate">{currentUser.activeBusinessName}</span>
                    <ChevronDown className="w-3 h-3 shrink-0 text-[var(--pt-text-secondary,#A3A8BD)]" />
                  </button>
                ) : (
                  <span className="inline-flex items-center gap-1.5 py-1 px-2 rounded-lg bg-[var(--pt-bg-secondary,#101321)] border border-[var(--pt-border,#29243D)] text-[11px] font-mono font-semibold text-[#00D979] max-w-[150px]">
                    <Building2 className="w-3 h-3 shrink-0" />
                    <span className="truncate">{currentUser.activeBusinessName}</span>
                  </span>
                )}

                {isBusinessMenuOpen && canSwitchBusinesses && (
                  <div className="absolute left-0 top-full mt-1.5 z-50 w-60 rounded-xl bg-[#0D111A] border border-[var(--pt-border,#29243D)] shadow-2xl py-1">
                    <div className="px-3 py-1.5 text-[10px] font-mono uppercase tracking-wider text-[var(--pt-text-muted,#737B94)] border-b border-[var(--pt-border,#29243D)]">
                      Switch Business
                    </div>
                    {businesses.map((biz) => {
                      const isCurrent = biz.id === currentUser.activeBusinessId;
                      return (
                        <button
                          key={biz.id}
                          type="button"
                          onClick={() => {
                            setIsBusinessMenuOpen(false);
                            if (!isCurrent) {
                              onSwitchBusiness?.(biz.id);
                            }
                          }}
                          className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                            isCurrent
                              ? 'bg-[#00D979]/10 text-[#00D979] font-semibold'
                              : 'text-[#E5E7EB] hover:bg-white/[0.06]'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="truncate">{biz.name}</div>
                            <div className="text-[10px] font-mono text-[var(--pt-text-muted,#737B94)] uppercase">
                              {biz.role.replace('_', ' ')}
                            </div>
                          </div>
                          {isCurrent && <Check className="w-3.5 h-3.5 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            <span className="text-[var(--pt-text-muted,#737B94)] text-xs select-none">/</span>

            {activeDelivery ? (
              <button
                onClick={onOpenDeliveriesList}
                className="flex items-center gap-1.5 py-1 px-2.5 rounded-lg bg-[var(--pt-bg-secondary,#101321)] hover:bg-[var(--pt-card,#15182A)] text-white transition-colors text-xs font-mono font-semibold truncate max-w-[130px] sm:max-w-[200px] cursor-pointer border border-[var(--pt-border,#29243D)]"
                title="Switch active delivery docket"
              >
                <span className="truncate">#{activeDelivery.docketNumber}</span>
                <span className="text-[10px] text-[var(--pt-text-secondary,#A3A8BD)] hidden sm:inline truncate">
                  ({activeDelivery.supplier})
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-[var(--pt-primary-light,#C084FC)] shrink-0" />
              </button>
            ) : (
              <button
                onClick={onOpenDeliveriesList}
                className="text-xs text-[var(--pt-text-secondary,#A3A8BD)] hover:text-white cursor-pointer font-mono font-medium truncate flex items-center gap-1 py-1 px-2.5 rounded-lg bg-[var(--pt-bg-secondary,#101321)] border border-[var(--pt-border,#29243D)]"
              >
                <span>Select docket</span>
                <ChevronDown className="w-3 h-3 text-[var(--pt-primary-light,#C084FC)]" />
              </button>
            )}
          </div>

          {/* Center Desktop Navigation Links (No global Scan button) */}
          <div className="hidden lg:flex items-center gap-1 bg-[var(--pt-bg-secondary,#101321)] p-1 rounded-xl border border-[var(--pt-border,#29243D)]">
            <button
              type="button"
              onClick={() => setActiveTab('dashboard')}
              className="px-3 py-1.5 rounded-lg text-xs font-mono font-bold uppercase tracking-wider inline-flex items-center gap-1.5 transition-all cursor-pointer text-[var(--pt-text-secondary,#A3A8BD)] hover:text-white"
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>Dashboard</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('orders')}
              className={`px-3 py-1.5 rounded-lg text-xs font-mono font-bold uppercase tracking-wider inline-flex items-center gap-1.5 transition-all cursor-pointer ${
                activeTab === 'orders' || activeTab === 'checklist'
                  ? 'pt-btn-primary text-white'
                  : 'text-[var(--pt-text-secondary,#A3A8BD)] hover:text-white'
              }`}
            >
              <ClipboardList className="w-3.5 h-3.5" />
              <span>Dockets</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('groups')}
              className={`px-3 py-1.5 rounded-lg text-xs font-mono font-bold uppercase tracking-wider inline-flex items-center gap-1.5 transition-all cursor-pointer ${
                activeTab === 'groups'
                  ? 'pt-btn-primary text-white'
                  : 'text-[var(--pt-text-secondary,#A3A8BD)] hover:text-white'
              }`}
            >
              <FolderKanban className="w-3.5 h-3.5" />
              <span>Docket Groups</span>
            </button>

            {onOpenNewDelivery && (
              <button
                type="button"
                onClick={onOpenNewDelivery}
                className="px-3 py-1.5 rounded-lg text-xs font-mono font-bold uppercase tracking-wider inline-flex items-center gap-1.5 transition-all cursor-pointer text-[var(--pt-text-secondary,#A3A8BD)] hover:text-white hover:bg-white/5"
              >
                <Upload className="w-3.5 h-3.5 text-[var(--pt-primary-light,#C084FC)]" />
                <span>Upload Dockets</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setActiveTab('reports')}
              className={`px-3 py-1.5 rounded-lg text-xs font-mono font-bold uppercase tracking-wider inline-flex items-center gap-1.5 transition-all cursor-pointer ${
                activeTab === 'reports'
                  ? 'pt-btn-primary text-white'
                  : 'text-[var(--pt-text-secondary,#A3A8BD)] hover:text-white'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" />
              <span>Reports</span>
            </button>
          </div>

          {/* Right: Employee Account Badge + Actions */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {activeDelivery && (
              <button
                type="button"
                onClick={() => setActiveTab('checklist')}
                className="hidden md:flex items-center gap-1.5 text-xs font-mono px-2.5 py-1 rounded-lg bg-[var(--pt-bg-secondary,#101321)] hover:bg-[var(--pt-card,#15182A)] border border-[var(--pt-border,#29243D)] text-slate-200 cursor-pointer transition-colors"
                title="Open active docket checklist"
              >
                <span className="text-[#00D979] font-bold">{received}</span>
                <span className="text-[var(--pt-text-muted,#737B94)]">/</span>
                <span>{total}</span>
                <span className="text-[var(--pt-text-muted,#737B94)] text-[10px] uppercase">
                  rcvd
                </span>
              </button>
            )}

            {/* Logged-in User Name (Click to Log Out) */}
            {currentUser && (
              <button
                type="button"
                onClick={onLogout}
                disabled={!onLogout}
                className="h-9 px-2.5 sm:px-3 inline-flex items-center gap-1.5 rounded-xl bg-[var(--pt-bg-secondary,#101321)] hover:bg-red-950/40 active:bg-red-950/60 border border-[var(--pt-border,#29243D)] hover:border-[#EF4444]/40 text-white hover:text-[#FCA5A5] transition-colors cursor-pointer disabled:cursor-default max-w-[130px] sm:max-w-[180px] group"
                aria-label={`Log out ${currentUser.employeeName}`}
                title="Click to log out"
              >
                <span className="text-xs font-medium truncate">
                  {currentUser.employeeName}
                </span>
                {onLogout && (
                  <LogOut className="w-3.5 h-3.5 shrink-0 text-[var(--pt-text-secondary,#A3A8BD)] group-hover:text-[#EF4444] transition-colors" />
                )}
              </button>
            )}

            {/* Super Admin, Business Owner, Admin & Supervisor User / Lockout Management Button */}
            {canOpenUsers && onOpenUserManagement && (
                <button
                  onClick={onOpenUserManagement}
                  className="h-9 px-2.5 inline-flex items-center gap-1.5 text-[var(--pt-primary-light,#C084FC)] hover:text-white bg-[var(--pt-bg-secondary,#101321)] hover:bg-[var(--pt-card,#15182A)] border border-[var(--pt-border,#29243D)] rounded-xl transition-colors cursor-pointer text-xs font-mono font-bold"
                  aria-label="User Management"
                  title={
                    currentUser?.role === 'supervisor'
                      ? 'Staff Directory & PIN Lockout Removal'
                      : 'Employee & Admin Accounts (RBAC)'
                  }
                >
                  <Users className="w-3.5 h-3.5 text-[var(--pt-primary-light,#C084FC)]" />
                  <span className="hidden sm:inline">
                    {currentUser?.role === 'supervisor' ? 'Staff' : 'Users'}
                  </span>
                </button>
              )}

            {/* Settings Button */}
            <button
              onClick={onOpenSettings}
              className="w-9 h-9 inline-flex items-center justify-center text-[var(--pt-text-secondary,#A3A8BD)] hover:text-white bg-[var(--pt-bg-secondary,#101321)] hover:bg-[var(--pt-card,#15182A)] rounded-xl transition-colors cursor-pointer border border-[var(--pt-border,#29243D)]"
              aria-label="Settings"
              title="Settings & App Theme"
            >
              <Settings className="w-4 h-4 stroke-[1.9]" />
            </button>
          </div>
        </div>
      </header>
      )}

      {/* =========================================================================
       * BOTTOM NAVIGATION: 5-Tab Mobile & Tablet Bar (No standalone Scan button)
       * [ Dashboard · Dockets · Groups · Upload · Reports ]
       * ========================================================================= */}
      <nav className="fixed bottom-0 left-0 right-0 z-40 bg-[var(--pt-bg-secondary,#101321)]/95 backdrop-blur-md border-t border-[var(--pt-border,#29243D)] pb-safe shadow-[0_-6px_28px_rgba(0,0,0,0.65)]">
        <div className="max-w-lg mx-auto grid grid-cols-5 h-15 items-center px-1">
          {/* 1. Dashboard */}
          <button
            type="button"
            onClick={() => setActiveTab('dashboard')}
            className={`flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer py-1 min-h-[44px] ${
              activeTab === 'dashboard'
                ? 'text-[var(--pt-primary-light,#C084FC)]'
                : 'text-[var(--pt-text-secondary,#A3A8BD)] hover:text-white'
            }`}
          >
            <LayoutGrid className="w-4 h-4 stroke-[2]" />
            <span className="text-[10px] font-mono font-bold tracking-tight leading-none uppercase">
              Dashboard
            </span>
          </button>

          {/* 2. Dockets */}
          <button
            type="button"
            onClick={() => setActiveTab('orders')}
            className={`flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer py-1 min-h-[44px] ${
              activeTab === 'orders' || activeTab === 'checklist'
                ? 'text-[var(--pt-primary-light,#C084FC)]'
                : 'text-[var(--pt-text-secondary,#A3A8BD)] hover:text-white'
            }`}
          >
            <ClipboardList className="w-4 h-4 stroke-[2]" />
            <span className="text-[10px] font-mono font-bold tracking-tight leading-none uppercase">
              Dockets
            </span>
          </button>

          {/* 3. Docket Groups */}
          <button
            type="button"
            onClick={() => setActiveTab('groups')}
            className={`flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer py-1 min-h-[44px] ${
              activeTab === 'groups'
                ? 'text-[var(--pt-primary-light,#C084FC)]'
                : 'text-[var(--pt-text-secondary,#A3A8BD)] hover:text-white'
            }`}
          >
            <FolderKanban className="w-4 h-4 stroke-[2]" />
            <span className="text-[10px] font-mono font-bold tracking-tight leading-none uppercase">
              Groups
            </span>
          </button>

          {/* 4. Upload Dockets */}
          <button
            type="button"
            onClick={() => onOpenNewDelivery?.()}
            className="flex flex-col items-center justify-center gap-1 text-[var(--pt-primary-light,#C084FC)] hover:text-white transition-colors cursor-pointer py-1 min-h-[44px]"
            title="Upload Delivery Dockets"
          >
            <Upload className="w-4 h-4 stroke-[2.2]" />
            <span className="text-[10px] font-mono font-bold tracking-tight leading-none uppercase">
              Upload
            </span>
          </button>

          {/* 5. Reports */}
          <button
            type="button"
            onClick={() => setActiveTab('reports')}
            className={`flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer py-1 min-h-[44px] ${
              activeTab === 'reports'
                ? 'text-[var(--pt-primary-light,#C084FC)]'
                : 'text-[var(--pt-text-secondary,#A3A8BD)] hover:text-white'
            }`}
          >
            <BarChart3 className="w-4 h-4 stroke-[2]" />
            <span className="text-[10px] font-mono font-bold tracking-tight leading-none uppercase">
              Reports
            </span>
          </button>
        </div>
      </nav>
    </>
  );
};
