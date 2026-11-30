import React, { useState, useEffect, useMemo } from 'react';
import {
  ClipboardList,
  FolderKanban,
  BarChart3,
  Settings,
  Clock,
  PackageCheck,
  Truck,
  ScanBarcode,
  ShieldCheck,
  ChevronRight,
} from 'lucide-react';
import { Delivery, UserAccount } from '../types/delivery';
import { getStoredDeliveries, reconnectAndSyncWithCentralDb } from '../utils/storage';
import { PartTrackGeometricIcon } from './PartTrackLogo';
import { realtimeClient, RealtimeClientState } from '../services/realtimeSync';
import {
  subscribeToBackendHealth,
  BackendHealth,
  syncScanningSessionsWithCentralDb,
} from '../services/palletTrackApi';
import {
  listPendingDocketUploads,
  PENDING_DOCKET_QUEUE_UPDATED_EVENT,
} from '../utils/offlineDocketQueue';
import { computeDashboardOverviewStats } from '../utils/dashboardMetrics';
import {
  ScanningTimePeriod,
  ScanningSessionRecord,
  SCANNING_SESSIONS_UPDATED_EVENT,
  computeScanningTimeSummary,
  getStoredScanningSessions,
  getPendingScanningSessionsCount,
  recoverInterruptedSessions,
} from '../utils/scanningTimeTracker';

interface DeliveryDashboardProps {
  deliveries?: Delivery[];
  onNavigateToOrders?: () => void;
  onNavigateToGroups?: () => void;
  onNavigateToReports?: () => void;
  onOpenSettings?: () => void;
  currentUser?: UserAccount | null;
}

type StatusTone = 'operational' | 'warning' | 'error';

interface SystemHealthRow {
  id: 'database' | 'sync' | 'scanner' | 'network';
  label: string;
  statusText: string;
  tone: StatusTone;
}

const PERIOD_OPTIONS: Array<{ id: ScanningTimePeriod; label: string }> = [
  { id: 'latest', label: 'Latest' },
  { id: 'today', label: 'Today' },
  { id: 'week', label: 'Week' },
  { id: 'month', label: 'Month' },
];

const TONE_DOT_CLASS: Record<StatusTone, string> = {
  operational: 'bg-[#00D979]',
  warning: 'bg-[#F59E0B]',
  error: 'bg-[#EF4444]',
};

const TONE_TEXT_CLASS: Record<StatusTone, string> = {
  operational: 'text-[#00D979]',
  warning: 'text-[#F59E0B]',
  error: 'text-[#EF4444]',
};

export const DeliveryDashboard: React.FC<DeliveryDashboardProps> = ({
  deliveries: propDeliveries,
  onNavigateToOrders,
  onNavigateToGroups,
  onNavigateToReports,
  onOpenSettings,
  currentUser,
}) => {
  const [storedDeliveries, setStoredDeliveries] = useState<Delivery[]>(() =>
    propDeliveries ?? getStoredDeliveries()
  );
  const [scanningSessions, setScanningSessions] = useState<ScanningSessionRecord[]>(() =>
    getStoredScanningSessions()
  );
  const [selectedPeriod, setSelectedPeriod] = useState<ScanningTimePeriod>('latest');
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [backendHealth, setBackendHealth] = useState<BackendHealth>({ connected: true });
  const [rtState, setRtState] = useState<RealtimeClientState>(() => realtimeClient.getState());
  const [pendingDocketsCount, setPendingDocketsCount] = useState<number>(0);
  const [pendingSessionsCount, setPendingSessionsCount] = useState<number>(() =>
    getPendingScanningSessionsCount()
  );
  const [scannerStatus, setScannerStatus] = useState<{
    text: string;
    tone: StatusTone;
  }>(() => {
    const hasMedia =
      typeof navigator !== 'undefined' &&
      Boolean(navigator.mediaDevices) &&
      typeof navigator.mediaDevices.getUserMedia === 'function';
    return hasMedia
      ? { text: 'Ready', tone: 'operational' }
      : { text: 'Unavailable', tone: 'error' };
  });

  const allDeliveries = propDeliveries ?? storedDeliveries;

  // Keep deliveries, scanning sessions, health, realtime sync, and offline queues live
  useEffect(() => {
    recoverInterruptedSessions();
    setScanningSessions(getStoredScanningSessions());
    setPendingSessionsCount(getPendingScanningSessionsCount());

    const refreshDeliveries = () => {
      setStoredDeliveries(getStoredDeliveries());
    };
    const refreshScanningSessions = () => {
      setScanningSessions(getStoredScanningSessions());
      setPendingSessionsCount(getPendingScanningSessionsCount());
    };
    const refreshPendingDockets = () => {
      listPendingDocketUploads()
        .then((items) => setPendingDocketsCount(items.length))
        .catch(() => {});
    };

    refreshPendingDockets();
    syncScanningSessionsWithCentralDb()
      .then((synced) => {
        setScanningSessions(synced);
        setPendingSessionsCount(getPendingScanningSessionsCount());
      })
      .catch(() => {});

    const handleOnline = () => {
      setIsOnline(true);
      reconnectAndSyncWithCentralDb().catch(() => {});
    };
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('parttrack_deliveries_updated', refreshDeliveries);
    window.addEventListener(SCANNING_SESSIONS_UPDATED_EVENT, refreshScanningSessions);
    window.addEventListener(PENDING_DOCKET_QUEUE_UPDATED_EVENT, refreshPendingDockets);

    const unsubHealth = subscribeToBackendHealth(setBackendHealth);
    const unsubRt = realtimeClient.onStateChange((state, presence) => {
      const currentRt = realtimeClient.getState();
      setRtState({
        status: state,
        presence,
        pendingOfflineScansCount: currentRt.pendingOfflineScansCount,
        lastSyncedAt: currentRt.lastSyncedAt,
        lastError: currentRt.lastError,
      });
    });

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('parttrack_deliveries_updated', refreshDeliveries);
      window.removeEventListener(SCANNING_SESSIONS_UPDATED_EVENT, refreshScanningSessions);
      window.removeEventListener(PENDING_DOCKET_QUEUE_UPDATED_EVENT, refreshPendingDockets);
      unsubHealth();
      unsubRt();
    };
  }, []);

  // Probe real scanner / camera availability without activating the camera stream
  useEffect(() => {
    let active = true;
    async function probeScannerCapability() {
      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== 'function'
      ) {
        if (active) setScannerStatus({ text: 'Unavailable', tone: 'error' });
        return;
      }

      let permissionState: PermissionState | 'unknown' = 'unknown';
      try {
        if (navigator.permissions && typeof navigator.permissions.query === 'function') {
          const perm = await navigator.permissions.query({
            name: 'camera' as PermissionName,
          });
          permissionState = perm.state;
          perm.onchange = () => {
            if (!active) return;
            if (perm.state === 'denied') {
              setScannerStatus({ text: 'Blocked', tone: 'error' });
            } else {
              setScannerStatus({ text: 'Ready', tone: 'operational' });
            }
          };
        }
      } catch {
        // Safari/WebView may not support permissions.query('camera')
      }

      if (!active) return;
      if (permissionState === 'denied') {
        setScannerStatus({ text: 'Blocked', tone: 'error' });
        return;
      }

      try {
        if (typeof navigator.mediaDevices.enumerateDevices === 'function') {
          const devices = await navigator.mediaDevices.enumerateDevices();
          const videoInputs = devices.filter((d) => d.kind === 'videoinput');
          if (videoInputs.length === 0 && permissionState === 'granted') {
            if (active) setScannerStatus({ text: 'No camera', tone: 'warning' });
            return;
          }
        }
      } catch {
        // Ignore device enumeration fallback
      }

      if (active) {
        setScannerStatus({ text: 'Ready', tone: 'operational' });
      }
    }

    probeScannerCapability();
    return () => {
      active = false;
    };
  }, []);

  // Aggregate System Overview Statistics (real database/storage figures only)
  const overviewStats = useMemo(
    () => computeDashboardOverviewStats(allDeliveries),
    [allDeliveries]
  );

  // Scanning Time Analytics across Latest, Today, Week (Mon–Sun), and Month (local timezone)
  const scanningSummary = useMemo(
    () => computeScanningTimeSummary(scanningSessions, allDeliveries),
    [scanningSessions, allDeliveries]
  );

  const selectedScanningMetric = scanningSummary[selectedPeriod];

  // Header connection status (concise, honest, never misleading)
  const headerConnection = useMemo<{ label: string; tone: StatusTone }>(() => {
    if (!isOnline) {
      return { label: 'Offline', tone: 'error' };
    }
    if (!backendHealth.connected) {
      return { label: 'Offline', tone: 'error' };
    }
    return { label: 'Online', tone: 'operational' };
  }, [isOnline, backendHealth.connected]);

  // System Health Matrix (strictly derived from real runtime application state)
  const systemHealthItems = useMemo<SystemHealthRow[]>(() => {
    const dbRow: SystemHealthRow =
      !isOnline || !backendHealth.connected
        ? { id: 'database', label: 'Database', statusText: 'Disconnected', tone: 'error' }
        : backendHealth.dbConnected === false
        ? { id: 'database', label: 'Database', statusText: 'Degraded', tone: 'warning' }
        : { id: 'database', label: 'Database', statusText: 'Connected', tone: 'operational' };

    const totalPending =
      rtState.pendingOfflineScansCount + pendingDocketsCount + pendingSessionsCount;

    let syncRow: SystemHealthRow;
    if (!isOnline || !backendHealth.connected) {
      syncRow = {
        id: 'sync',
        label: 'Synchronisation',
        statusText: totalPending > 0 ? `${totalPending} queued` : 'Paused',
        tone: totalPending > 0 ? 'warning' : 'error',
      };
    } else if (totalPending > 0) {
      syncRow = {
        id: 'sync',
        label: 'Synchronisation',
        statusText: `Pending (${totalPending})`,
        tone: 'warning',
      };
    } else if (rtState.status === 'connected') {
      syncRow = {
        id: 'sync',
        label: 'Synchronisation',
        statusText: 'Synced',
        tone: 'operational',
      };
    } else if (rtState.status === 'connecting' || rtState.status === 'reconnecting') {
      syncRow = {
        id: 'sync',
        label: 'Synchronisation',
        statusText: 'Reconnecting',
        tone: 'warning',
      };
    } else {
      syncRow = {
        id: 'sync',
        label: 'Synchronisation',
        statusText: 'Standby',
        tone: 'warning',
      };
    }

    const scannerRow: SystemHealthRow = {
      id: 'scanner',
      label: 'Scanner',
      statusText: scannerStatus.text,
      tone: scannerStatus.tone,
    };

    const networkRow: SystemHealthRow = !isOnline
      ? { id: 'network', label: 'Network', statusText: 'Offline', tone: 'error' }
      : !backendHealth.connected
      ? { id: 'network', label: 'Network', statusText: 'Limited', tone: 'warning' }
      : { id: 'network', label: 'Network', statusText: 'Online', tone: 'operational' };

    return [dbRow, syncRow, scannerRow, networkRow];
  }, [
    isOnline,
    backendHealth.connected,
    backendHealth.dbConnected,
    rtState.status,
    rtState.pendingOfflineScansCount,
    pendingDocketsCount,
    pendingSessionsCount,
    scannerStatus,
  ]);

  const userName = currentUser?.employeeName?.trim() || 'Operator';

  const quickAccessItems = [
    {
      id: 'deliveries',
      title: 'Deliveries',
      description: 'Manage deliveries',
      icon: ClipboardList,
      onClick: () => onNavigateToOrders?.(),
    },
    {
      id: 'groups',
      title: 'Docket Groups',
      description: 'Manage docket groups',
      icon: FolderKanban,
      onClick: () => onNavigateToGroups?.(),
    },
    {
      id: 'reports',
      title: 'Reports & Exports',
      description: 'View performance and reports',
      icon: BarChart3,
      onClick: () => onNavigateToReports?.(),
    },
    {
      id: 'settings',
      title: 'Settings',
      description: 'Manage application settings',
      icon: Settings,
      onClick: () => onOpenSettings?.(),
    },
  ];

  return (
    <div className="flex-1 w-full bg-[#0C0F12] text-[#F3F4F6] flex flex-col pb-22 overflow-x-hidden">
      {/* =====================================================================
       * 1. COMPACT INDUSTRIAL HEADER
       * ===================================================================== */}
      <header className="sticky top-0 z-30 bg-[#0C0F12]/95 backdrop-blur-md border-b border-white/[0.06] pt-safe">
        <div className="w-full max-w-5xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
          {/* Brand Logo + Name + User Welcome */}
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className="w-9 h-9 rounded-xl bg-[#15191E] border border-white/[0.08] flex items-center justify-center p-1.5 shrink-0"
              style={
                {
                  '--pt-primary': '#16A34A',
                  '--pt-primary-light': '#00D979',
                  '--pt-primary-deep': '#059669',
                  '--pt-accent-secondary': '#34D399',
                } as React.CSSProperties
              }
            >
              <PartTrackGeometricIcon className="w-full h-full" />
            </div>
            <div className="min-w-0">
              <div className="text-[15px] font-bold tracking-tight text-[#F9FAFB] leading-tight">
                Part<span className="text-[#00D979]">Track</span>
              </div>
              <p className="text-xs text-[#9CA3AF] truncate leading-tight mt-0.5">
                Welcome, {userName}
              </p>
            </div>
          </div>

          {/* Connection Indicator + Settings Shortcut */}
          <div className="flex items-center gap-2.5 shrink-0">
            <div
              className="inline-flex items-center gap-1.5 text-xs font-medium pr-1"
              aria-label={`Connection status: ${headerConnection.label}`}
            >
              <span
                className={`w-2 h-2 rounded-full ${TONE_DOT_CLASS[headerConnection.tone]}`}
              />
              <span className={TONE_TEXT_CLASS[headerConnection.tone]}>
                {headerConnection.label}
              </span>
            </div>

            {onOpenSettings && (
              <button
                type="button"
                onClick={onOpenSettings}
                aria-label="Open settings"
                title="Settings"
                className="min-w-[44px] min-h-[44px] rounded-xl bg-[#15191E] hover:bg-[#1C2229] active:scale-[0.97] border border-white/[0.07] text-[#D1D5DB] hover:text-[#F9FAFB] inline-flex items-center justify-center transition-all cursor-pointer"
              >
                <Settings className="w-[18px] h-[18px]" />
              </button>
            )}
          </div>
        </div>
      </header>

      {/* =====================================================================
       * MAIN CONTROL CENTRE CONTENT
       * ===================================================================== */}
      <div className="w-full max-w-5xl mx-auto px-4 sm:px-6 pt-4 sm:pt-6 space-y-5">
        {/* 2. SYSTEM OVERVIEW STATISTICS (2x2 on mobile, 4-col on desktop) */}
        <section aria-labelledby="dashboard-overview-heading" className="space-y-2.5">
          <h2
            id="dashboard-overview-heading"
            className="text-xs font-medium tracking-wide text-[#9CA3AF]"
          >
            System overview
          </h2>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
            {/* Total parts processed */}
            <div className="p-3.5 sm:p-4 rounded-xl bg-[#15191E] border border-white/[0.06] flex flex-col justify-between gap-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-[#9CA3AF] leading-tight">
                  Parts processed
                </span>
                <PackageCheck className="w-4 h-4 text-[#6B7280] shrink-0" />
              </div>
              <div className="text-2xl sm:text-[26px] font-bold tabular-nums tracking-tight text-[#F9FAFB] leading-none">
                {overviewStats.totalPartsProcessed.toLocaleString()}
              </div>
            </div>

            {/* Total deliveries */}
            <div className="p-3.5 sm:p-4 rounded-xl bg-[#15191E] border border-white/[0.06] flex flex-col justify-between gap-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-[#9CA3AF] leading-tight">
                  Total deliveries
                </span>
                <Truck className="w-4 h-4 text-[#6B7280] shrink-0" />
              </div>
              <div className="text-2xl sm:text-[26px] font-bold tabular-nums tracking-tight text-[#F9FAFB] leading-none">
                {overviewStats.totalDeliveries.toLocaleString()}
              </div>
            </div>

            {/* Scans completed today */}
            <div className="p-3.5 sm:p-4 rounded-xl bg-[#15191E] border border-white/[0.06] flex flex-col justify-between gap-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-[#9CA3AF] leading-tight">
                  Scans today
                </span>
                <ScanBarcode className="w-4 h-4 text-[#6B7280] shrink-0" />
              </div>
              <div className="text-2xl sm:text-[26px] font-bold tabular-nums tracking-tight text-[#F9FAFB] leading-none">
                {overviewStats.scansCompletedToday.toLocaleString()}
              </div>
            </div>

            {/* Overall verification rate */}
            <div className="p-3.5 sm:p-4 rounded-xl bg-[#15191E] border border-white/[0.06] flex flex-col justify-between gap-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-[#9CA3AF] leading-tight">
                  Verification rate
                </span>
                <ShieldCheck className="w-4 h-4 text-[#6B7280] shrink-0" />
              </div>
              <div
                className={`text-2xl sm:text-[26px] font-bold tabular-nums tracking-tight leading-none ${
                  overviewStats.overallVerificationRate === null
                    ? 'text-[#6B7280]'
                    : overviewStats.overallVerificationRate >= 90
                    ? 'text-[#00D979]'
                    : 'text-[#F9FAFB]'
                }`}
              >
                {overviewStats.overallVerificationRate !== null
                  ? `${overviewStats.overallVerificationRate}%`
                  : '—'}
              </div>
            </div>
          </div>
        </section>

        {/* Desktop 2-column pairing for Scanning Time + Quick Access */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* 3. SCANNING TIME ANALYTICS */}
          <section
            aria-labelledby="dashboard-scanning-time-heading"
            className="lg:col-span-6 space-y-2.5"
          >
            <h2
              id="dashboard-scanning-time-heading"
              className="text-xs font-medium tracking-wide text-[#9CA3AF]"
            >
              Scanning time
            </h2>

            <div className="p-4 rounded-2xl bg-[#15191E] border border-white/[0.07] space-y-4">
              {/* Four-option segmented control */}
              <div
                role="tablist"
                aria-label="Scanning time period"
                className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-[#0D1014] border border-white/[0.05]"
              >
                {PERIOD_OPTIONS.map((option) => {
                  const isSelected = selectedPeriod === option.id;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      role="tab"
                      aria-selected={isSelected}
                      onClick={() => setSelectedPeriod(option.id)}
                      className={`min-h-[40px] px-2 rounded-lg text-xs sm:text-[13px] transition-all cursor-pointer ${
                        isSelected
                          ? 'bg-[#00D979] text-[#06150E] font-semibold'
                          : 'text-[#9CA3AF] hover:text-[#E5E7EB] font-medium'
                      }`}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>

              {/* Selected Period Value + Descriptive Subtitle */}
              <div className="flex items-start justify-between gap-3 pt-0.5">
                <div className="min-w-0">
                  {selectedScanningMetric.available && selectedScanningMetric.formatted ? (
                    <div className="text-3xl sm:text-4xl font-bold tabular-nums tracking-tight text-[#F9FAFB] leading-none">
                      {selectedScanningMetric.formatted}
                    </div>
                  ) : (
                    <div className="text-xl sm:text-2xl font-semibold tracking-tight text-[#9CA3AF] leading-snug">
                      No data available
                    </div>
                  )}
                  <p className="text-xs text-[#9CA3AF] mt-2 leading-relaxed">
                    {selectedScanningMetric.subtitle}
                  </p>
                </div>

                <div className="w-9 h-9 rounded-xl bg-[#10241A] flex items-center justify-center shrink-0">
                  <Clock className="w-4 h-4 text-[#00D979]" />
                </div>
              </div>
            </div>
          </section>

          {/* 4. QUICK ACCESS NAVIGATION (2x2 Grid) */}
          <section
            aria-labelledby="dashboard-quick-access-heading"
            className="lg:col-span-6 space-y-2.5"
          >
            <h2
              id="dashboard-quick-access-heading"
              className="text-xs font-medium tracking-wide text-[#9CA3AF]"
            >
              Quick access
            </h2>

            <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
              {quickAccessItems.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={item.onClick}
                    className="group p-3.5 sm:p-4 rounded-xl bg-[#15191E] hover:bg-[#1B2026] active:scale-[0.985] border border-white/[0.06] text-left transition-all cursor-pointer flex flex-col justify-between gap-3 min-h-[96px]"
                  >
                    <div className="flex items-center justify-between w-full">
                      <div className="w-9 h-9 rounded-lg bg-[#1C2229] text-[#00D979] flex items-center justify-center shrink-0">
                        <Icon className="w-[18px] h-[18px]" />
                      </div>
                      <ChevronRight className="w-4 h-4 text-[#525866] group-hover:text-[#9CA3AF] transition-colors shrink-0" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#F3F4F6] leading-tight truncate">
                        {item.title}
                      </div>
                      <div className="text-xs text-[#9CA3AF] mt-0.5 leading-snug line-clamp-2">
                        {item.description}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        </div>

        {/* 5. COMPACT SYSTEM STATUS */}
        <section aria-labelledby="dashboard-system-status-heading" className="space-y-2.5">
          <h2
            id="dashboard-system-status-heading"
            className="text-xs font-medium tracking-wide text-[#9CA3AF]"
          >
            System status
          </h2>

          <div className="p-3.5 sm:p-4 rounded-xl bg-[#15191E] border border-white/[0.06]">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-3">
              {systemHealthItems.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between sm:flex-col sm:items-start gap-1 min-w-0"
                >
                  <span className="text-xs text-[#9CA3AF] truncate">{item.label}</span>
                  <div className="inline-flex items-center gap-1.5 shrink-0">
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${TONE_DOT_CLASS[item.tone]}`}
                    />
                    <span className={`text-xs font-medium ${TONE_TEXT_CLASS[item.tone]}`}>
                      {item.statusText}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
