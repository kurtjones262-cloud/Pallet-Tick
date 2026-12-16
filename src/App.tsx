import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Navbar, NavTabId } from './components/Navbar';
import { ScannerView } from './components/ScannerView';
import { ChecklistView } from './components/ChecklistView';
import { DeliveryDashboard } from './components/DeliveryDashboard';
import { NewDeliveryModal } from './components/NewDeliveryModal';
import { DeliveriesListModal } from './components/DeliveriesListModal';
import { TestBarcodesModal } from './components/TestBarcodesModal';
import { UnexpectedPartsModal } from './components/UnexpectedPartsModal';
import { SettingsModal } from './components/SettingsModal';
import { ReportsView } from './components/ReportsView';
import {
  BusinessProfile,
  Delivery,
  DocketGroup,
  PendingQuantityConfirmation,
  UserAccount,
} from './types/delivery';
import {
  getActiveDelivery,
  getStoredDeliveries,
  setActiveDeliveryId,
  updateDelivery,
  processScannedCode,
  getStoredSettings,
  syncDeliveriesFromCentralDatabase,
  applyRealtimeEventToDeliveries,
  commitScanPartAuthoritative,
} from './utils/storage';
import { playAudio, triggerHaptic, speakAlert } from './utils/audioFeedback';
import { isIgnoredNonPartQrPayload } from './utils/ignoredQrCodes';
import { processPendingDocketUploads } from './utils/offlineDocketQueue';
import { SplashScreen } from './components/SplashScreen';
import { OrdersView } from './components/OrdersView';
import { DocketGroupsView } from './components/DocketGroupsView';
import { DuplicateScanModal, DuplicateScanModalData } from './components/DuplicateScanModal';
import { ConnectionStatusBar } from './components/ConnectionStatusBar';
import { ConnectionRequiredModal } from './components/ConnectionRequiredModal';
import { DataMigrationModal } from './components/DataMigrationModal';
import { LoginView } from './components/LoginView';
import { FirstTimeAdminSetupModal } from './components/FirstTimeAdminSetupModal';
import { UserManagementModal } from './components/UserManagementModal';
import { BusinessDetailsModal } from './components/BusinessDetailsModal';
import { PdfExportFallbackModal } from './components/PdfExportFallbackModal';
import { CreateBusinessModal } from './components/CreateBusinessModal';
import { AcceptInviteModal } from './components/AcceptInviteModal';
import { BusinessSelectorView } from './components/BusinessSelectorView';
import { FirstLoginPasscodeView } from './components/FirstLoginPasscodeView';
import { BatchGroupPromptModal } from './components/BatchGroupPromptModal';
import {
  apiGetSession,
  apiLogout,
  apiSwitchBusiness,
  apiCheckProvisionStatus,
  apiGetCurrentBusiness,
  apiListGroups,
  getStoredUser,
  getAuthToken,
  setAuthToken,
  setStoredUser,
  setStoredBusinessProfile,
  syncScanningSessionsWithCentralDb,
} from './services/palletTrackApi';
import { realtimeClient } from './services/realtimeSync';
import {
  recoverInterruptedSessions,
  notifyScanningSessionsScopeChanged,
} from './utils/scanningTimeTracker';
import {
  getStoredTheme,
  getStoredThemeMode,
  applyThemeToDocument,
} from './config/theme';

export type ScanScopeContext =
  | { mode: 'delivery'; deliveryId: string; returnTab?: 'checklist' | 'orders' }
  | { mode: 'group'; groupId: string; returnTab?: 'groups' | 'checklist' | 'orders' }
  | null;

export function App() {
  // Phase 2 Multi-User & RBAC State
  const [currentUser, setCurrentUser] = useState<UserAccount | null>(() => getStoredUser());
  const [requiresBusinessSelection, setRequiresBusinessSelection] = useState<boolean>(false);
  const [dismissedFirstLoginPin, setDismissedFirstLoginPin] = useState<boolean>(false);
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [hasAdmin, setHasAdmin] = useState(true);
  const [isFirstTimeSetupOpen, setIsFirstTimeSetupOpen] = useState(false);
  const [isUserManagementOpen, setIsUserManagementOpen] = useState(false);
  const [userManagementInitialTab, setUserManagementInitialTab] = useState<'employees' | 'invites'>('employees');
  const [isBusinessDetailsOpen, setIsBusinessDetailsOpen] = useState(false);
  const [isCreateBusinessOpen, setIsCreateBusinessOpen] = useState(false);
  const [isAcceptInviteOpen, setIsAcceptInviteOpen] = useState(false);
  const authActionVersionRef = useRef(0);

  const openUserManagement = useCallback((initialTab: 'employees' | 'invites' = 'employees') => {
    setUserManagementInitialTab(initialTab);
    setIsUserManagementOpen(true);
  }, []);

  // Application views & state
  const [activeTab, setActiveTab] = useState<NavTabId>('dashboard');
  const [deliveries, setDeliveries] = useState<Delivery[]>(() => getStoredDeliveries());
  const [activeDelivery, setActiveDelivery] = useState<Delivery | null>(null);
  const [groups, setGroups] = useState<DocketGroup[]>([]);
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const [scanContext, setScanContext] = useState<ScanScopeContext>(null);
  const [checklistPalletFilter, setChecklistPalletFilter] = useState<string>('all');
  const [externalPendingQuantity, setExternalPendingQuantity] =
    useState<PendingQuantityConfirmation | null>(null);
  const [isConfirmingScan, setIsConfirmingScan] = useState<boolean>(false);
  const [globalDuplicateWarning, setGlobalDuplicateWarning] =
    useState<DuplicateScanModalData | null>(null);
  const [isConnectionRequiredOpen, setIsConnectionRequiredOpen] = useState(false);
  const [isMigrationModalOpen, setIsMigrationModalOpen] = useState(false);

  // Modals state
  const [isNewDeliveryOpen, setIsNewDeliveryOpen] = useState(false);
  const [isDeliveriesListOpen, setIsDeliveriesListOpen] = useState(false);
  const [isTestSheetOpen, setIsTestSheetOpen] = useState(false);
  const [isUnexpectedOpen, setIsUnexpectedOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [batchGroupPromptDeliveries, setBatchGroupPromptDeliveries] = useState<Delivery[] | null>(
    null
  );

  // Startup splash screen state
  const [isAppReady, setIsAppReady] = useState(false);
  const [initError, setInitError] = useState<string | null>(null);
  const [showSplash, setShowSplash] = useState(true);

  // Apply stored PalletTick colour theme + Dark/Light mode immediately and whenever the active user changes
  useEffect(() => {
    const userKey = currentUser?.id || currentUser?.employeeCode || null;
    const themeId = getStoredTheme(userKey);
    const mode = getStoredThemeMode(userKey);
    applyThemeToDocument(themeId, mode);
  }, [currentUser]);

  const reloadDelivery = useCallback(() => {
    const all = getStoredDeliveries();
    const current = getActiveDelivery();
    setDeliveries(all);
    setActiveDelivery(current);
  }, []);

  const refreshGroups = useCallback(async () => {
    if (!currentUser || !currentUser.activeBusinessId || requiresBusinessSelection) return;
    try {
      const list = await apiListGroups();
      setGroups(list);
    } catch {
      // Keep cached groups on transient network issues
    }
  }, [currentUser, requiresBusinessSelection]);

  const initAppWorkspace = useCallback(() => {
    try {
      setInitError(null);
      const all = getStoredDeliveries();
      const current = getActiveDelivery();
      setDeliveries(all);
      setActiveDelivery(current);
      setIsAppReady(true);
    } catch (err: any) {
      console.error('PalletTick startup initialisation error:', err);
      setInitError(err?.message || 'Could not initialise PalletTick storage.');
    }
  }, []);

  // Check initial authentication and provision status
  useEffect(() => {
    let isMounted = true;
    const versionAtStart = authActionVersionRef.current;
    const isStale = () => !isMounted || authActionVersionRef.current !== versionAtStart;

    async function checkAuthStatus() {
      try {
        const prov = await apiCheckProvisionStatus();
        if (isStale()) return;
        setHasAdmin(prov.hasAdmin);
        if (!prov.hasAdmin) {
          setIsFirstTimeSetupOpen(true);
          setCurrentUser(null);
          setIsCheckingAuth(false);
          return;
        }

        const session = await apiGetSession();
        if (isStale()) return;
        setCurrentUser(session.user);
        const needsSelection =
          Boolean(session.requiresBusinessSelection) ||
          (!session.user?.activeBusinessId &&
            (session.user?.globalRole === 'super_admin' ||
              session.user?.role === 'super_admin' ||
              (session.user?.businesses?.length || 0) > 0));
        setRequiresBusinessSelection(needsSelection);
      } catch (err: any) {
        if (isStale()) return;
        const isExplicitUnauthorized = err?.status === 401 || err?.status === 403;
        const cachedUser = getStoredUser();
        const cachedToken = getAuthToken();

        // If a transient network error or 5xx occurred while the worker already has a cached session,
        // preserve their session so they are not logged out during brief connectivity drops.
        if (!isExplicitUnauthorized && cachedUser && cachedToken) {
          setCurrentUser(cachedUser);
          setRequiresBusinessSelection(
            !cachedUser.activeBusinessId &&
              (cachedUser.globalRole === 'super_admin' ||
                cachedUser.role === 'super_admin' ||
                (cachedUser.businesses?.length || 0) > 0)
          );
          return;
        }

        if (!isStale()) {
          setCurrentUser(null);
          setRequiresBusinessSelection(false);
        }
      } finally {
        if (!isStale()) {
          setIsCheckingAuth(false);
        }
      }
    }

    checkAuthStatus();

    return () => {
      isMounted = false;
    };
  }, []);

  const isAwaitingFirstLoginPasscode = Boolean(
    currentUser && currentUser.mustChangePin && !dismissedFirstLoginPin
  );

  const hasActiveBusinessWorkspace = Boolean(
    currentUser &&
      currentUser.activeBusinessId &&
      !requiresBusinessSelection &&
      !isAwaitingFirstLoginPasscode
  );

  useEffect(() => {
    initAppWorkspace();
    recoverInterruptedSessions();

    if (hasActiveBusinessWorkspace) {
      // Background sync with central Cloudflare D1 database (scoped to active business)
      syncDeliveriesFromCentralDatabase()
        .then(() => reloadDelivery())
        .catch(console.warn);
      syncScanningSessionsWithCentralDb().catch(() => {});
      refreshGroups().catch(() => {});
      apiGetCurrentBusiness().catch(() => {});

      // Start live multi-user WebSocket synchronisation for the active business
      realtimeClient.start(getActiveDelivery()?.id || null);

      // Process any offline docket uploads queued in IndexedDB for this business
      processPendingDocketUploads().catch(() => {});
    } else {
      realtimeClient.stop();
    }

    const unsubRealtimeEvent = realtimeClient.onEvent((event) => {
      if (event.type === 'deliveries:cleared') {
        setGroups([]);
        setSelectedGroupId(null);
        setScanContext(null);
      }
      if (
        event.type === 'group:created' ||
        event.type === 'group:updated' ||
        event.type === 'group:deleted' ||
        event.type === 'delivery:deleted'
      ) {
        refreshGroups().catch(() => {});
      }
      const { changed } = applyRealtimeEventToDeliveries(getStoredDeliveries(), event);
      if (changed) {
        reloadDelivery();
      }
    });

    const unsubAuthRevoked = realtimeClient.onAuthRevoked(() => {
      realtimeClient.stop();
      setAuthToken(null);
      setStoredUser(null);
      setCurrentUser(null);
      setRequiresBusinessSelection(false);
      setScanContext(null);
      setActiveTab('dashboard');
    });

    const handleDeliveriesUpdate = () => reloadDelivery();
    const handleActiveChange = () => reloadDelivery();
    const handleConnectionRequired = () => setIsConnectionRequiredOpen(true);
    const handleOnlineReconnect = () => {
      if (hasActiveBusinessWorkspace) {
        processPendingDocketUploads().catch(() => {});
      }
    };

    window.addEventListener('pallettick_deliveries_updated', handleDeliveriesUpdate);
    window.addEventListener('pallettick_active_delivery_changed', handleActiveChange);
    window.addEventListener('pallettick_connection_required', handleConnectionRequired);
    window.addEventListener('online', handleOnlineReconnect);

    return () => {
      unsubRealtimeEvent();
      unsubAuthRevoked();
      window.removeEventListener('pallettick_deliveries_updated', handleDeliveriesUpdate);
      window.removeEventListener('pallettick_active_delivery_changed', handleActiveChange);
      window.removeEventListener('pallettick_connection_required', handleConnectionRequired);
      window.removeEventListener('online', handleOnlineReconnect);
    };
  }, [
    initAppWorkspace,
    reloadDelivery,
    refreshGroups,
    hasActiveBusinessWorkspace,
    currentUser?.activeBusinessId,
  ]);

  // Keep active delivery room and worker status synchronised across tabs/deliveries
  useEffect(() => {
    if (!hasActiveBusinessWorkspace) return;
    const workerStatus =
      activeTab === 'scanner' ? 'scanning' : activeDelivery ? 'viewing' : 'dashboard';
    realtimeClient.joinDeliveryRoom(activeDelivery?.id || null, workerStatus);
  }, [hasActiveBusinessWorkspace, activeDelivery?.id, activeTab]);

  // Global Ctrl+K / Cmd+K focuses search bar in Orders
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setActiveTab('orders');
        setTimeout(() => {
          const searchInput = document.getElementById('orders-smart-search-input') as HTMLInputElement | null;
          searchInput?.focus();
          searchInput?.select();
        }, 60);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const handleUpdateDelivery = (updated: Delivery) => {
    setActiveDelivery(updated);
    updateDelivery(updated);
    setDeliveries(getStoredDeliveries());
  };

  const openScopedScanner = useCallback(
    (scope: NonNullable<ScanScopeContext>) => {
      if (scope.mode === 'delivery') {
        const target =
          getStoredDeliveries().find((d) => d.id === scope.deliveryId) || activeDelivery;
        if (!target) return;
        setActiveDeliveryId(target.id);
        setActiveDelivery(target);
      } else if (scope.mode === 'group') {
        refreshGroups().catch(() => {});
      }
      if (hasActiveBusinessWorkspace) {
        syncDeliveriesFromCentralDatabase()
          .then(() => reloadDelivery())
          .catch(() => {});
      }
      setScanContext(scope);
      setActiveTab('scanner');
    },
    [activeDelivery, hasActiveBusinessWorkspace, refreshGroups, reloadDelivery]
  );

  const getGroupsForDelivery = useCallback(
    (deliveryId?: string | null) => {
      if (!deliveryId) return [];
      return groups.filter(
        (g) => Array.isArray(g.deliveryIds) && g.deliveryIds.includes(deliveryId)
      );
    },
    [groups]
  );

  const applyActiveBusinessWorkspace = useCallback(
    (updatedUser: UserAccount) => {
      realtimeClient.resetForBusinessSwitch();
      setActiveDelivery(null);
      setDeliveries([]);
      setGroups([]);
      setSelectedGroupId(null);
      setScanContext(null);
      setChecklistPalletFilter('all');
      setExternalPendingQuantity(null);
      setGlobalDuplicateWarning(null);
      setIsNewDeliveryOpen(false);
      setIsDeliveriesListOpen(false);
      setIsUserManagementOpen(false);
      setIsBusinessDetailsOpen(false);
      setIsSettingsOpen(false);
      setBatchGroupPromptDeliveries(null);
      setCurrentUser(updatedUser);
      setRequiresBusinessSelection(false);
      setActiveTab('dashboard');
      notifyScanningSessionsScopeChanged();
      reloadDelivery();
    },
    [reloadDelivery]
  );

  const handleSwitchBusiness = useCallback(
    async (businessId: string) => {
      if (!businessId || businessId === currentUser?.activeBusinessId) return;
      const res = await apiSwitchBusiness(businessId);
      applyActiveBusinessWorkspace(res.user);
    },
    [currentUser?.activeBusinessId, applyActiveBusinessWorkspace]
  );

  const handleBusinessProfileUpdated = useCallback((updated: BusinessProfile) => {
    setStoredBusinessProfile(updated);
    setCurrentUser((prev) => {
      if (!prev) return prev;
      const nextBusinesses = (prev.businesses || []).map((biz) =>
        biz.id === updated.id
          ? {
              ...biz,
              name: updated.name,
              siteName: updated.siteName ?? biz.siteName,
              siteCode: updated.siteCode ?? biz.siteCode,
            }
          : biz
      );
      const nextUser: UserAccount = {
        ...prev,
        activeBusinessName:
          prev.activeBusinessId === updated.id ? updated.name : prev.activeBusinessName,
        businesses: nextBusinesses,
      };
      setStoredUser(nextUser);
      return nextUser;
    });
  }, []);

  const handleLoginSuccess = (user: UserAccount, needsSelection?: boolean) => {
    authActionVersionRef.current += 1;
    try {
      sessionStorage.removeItem('pallettrack_explicit_logout');
    } catch {}
    realtimeClient.resetForBusinessSwitch();
    setIsCheckingAuth(false);
    setActiveDelivery(null);
    setGroups([]);
    setSelectedGroupId(null);
    setScanContext(null);
    setIsFirstTimeSetupOpen(false);
    setIsCreateBusinessOpen(false);
    setIsAcceptInviteOpen(false);
    setDismissedFirstLoginPin(false);
    setHasAdmin(true);
    setCurrentUser(user);
    const shouldSelectBusiness =
      Boolean(needsSelection) ||
      (!user.activeBusinessId &&
        (user.globalRole === 'super_admin' ||
          user.role === 'super_admin' ||
          (user.businesses?.length || 0) > 0));
    setRequiresBusinessSelection(shouldSelectBusiness);
    setActiveTab('dashboard');
    notifyScanningSessionsScopeChanged();
    if (!shouldSelectBusiness && user.activeBusinessId && !user.mustChangePin) {
      reloadDelivery();
      syncDeliveriesFromCentralDatabase()
        .then(() => reloadDelivery())
        .catch(console.warn);
    }
  };

  const handleLogout = () => {
    authActionVersionRef.current += 1;
    try {
      sessionStorage.setItem('pallettrack_explicit_logout', 'true');
    } catch {}

    // Capture token before immediately clearing local state so UI returns to LoginView instantly
    const tokenToRevoke = getAuthToken();
    setAuthToken(null);
    setStoredUser(null);
    realtimeClient.resetForBusinessSwitch();

    setIsCheckingAuth(false);
    setCurrentUser(null);
    setRequiresBusinessSelection(false);
    setDismissedFirstLoginPin(false);
    setActiveDelivery(null);
    setDeliveries([]);
    setGroups([]);
    setSelectedGroupId(null);
    setScanContext(null);
    setChecklistPalletFilter('all');
    setExternalPendingQuantity(null);
    setGlobalDuplicateWarning(null);
    setIsNewDeliveryOpen(false);
    setIsDeliveriesListOpen(false);
    setIsTestSheetOpen(false);
    setIsUnexpectedOpen(false);
    setIsSettingsOpen(false);
    setIsUserManagementOpen(false);
    setIsBusinessDetailsOpen(false);
    setIsCreateBusinessOpen(false);
    setIsAcceptInviteOpen(false);
    setIsMigrationModalOpen(false);
    setIsConnectionRequiredOpen(false);
    setBatchGroupPromptDeliveries(null);
    setActiveTab('dashboard');

    // Revoke session server-side in the background without blocking navigation back to LoginView
    void apiLogout(tokenToRevoke);
  };

  const handleSimulateScan = async (code: string) => {
    if (!activeDelivery) return;
    if (isIgnoredNonPartQrPayload(code)) return;
    const { updatedDelivery, result } = processScannedCode(activeDelivery, code);
    const settings = getStoredSettings();

    if (result.status === 'requires_quantity' && result.pendingQuantityConfirmation) {
      playAudio.success(settings.soundEnabled);
      triggerHaptic('success', settings.vibrationEnabled);
      speakAlert(
        `Enter quantity for ${result.pendingQuantityConfirmation.part.partNumber}`,
        settings.speechEnabled
      );
      setIsTestSheetOpen(false);
      setExternalPendingQuantity(result.pendingQuantityConfirmation);
      setScanContext({
        mode: 'delivery',
        deliveryId: activeDelivery.id,
        returnTab: 'checklist',
      });
      setActiveTab('scanner');
      return;
    }

    if (result.status === 'duplicate') {
      playAudio.duplicate(settings.soundEnabled);
      triggerHaptic('duplicate', settings.vibrationEnabled);
      speakAlert(
        `Duplicate scan: ${result.part?.partNumber || code}`,
        settings.speechEnabled
      );
      setGlobalDuplicateWarning({
        partNumber: result.part?.partNumber || code,
        description: result.part?.description || '',
        code,
        itemNumber: result.part?.itemNumber,
        palletNumber: result.part?.palletNumber,
        scannedAt: result.part?.scannedAt,
        receivedQuantity: result.part?.receivedQuantity,
        scannedBy: result.part?.lastScannedByName,
      });
      return;
    }

    if (result.status === 'matched' && result.part) {
      const authRes = await commitScanPartAuthoritative(
        activeDelivery,
        {
          part: result.part,
          code,
          detectedType: result.detectedType,
          matchedMode: result.detectedType === 'barcode' ? 'docket-no' : 'exact-part',
        },
        result.part.receivedQuantity ?? result.part.quantity ?? 1,
        { mode: 'set' }
      );
      if (authRes.outcome === 'duplicate') {
        playAudio.duplicate(settings.soundEnabled);
        triggerHaptic('duplicate', settings.vibrationEnabled);
        speakAlert(
          `Duplicate scan: ${result.part.partNumber}`,
          settings.speechEnabled
        );
        setGlobalDuplicateWarning({
          partNumber: result.part.partNumber,
          description: result.part.description || '',
          code,
          itemNumber: result.part.itemNumber,
          palletNumber: result.part.palletNumber,
          scannedAt: authRes.alreadyScannedAt || result.part.scannedAt,
          receivedQuantity: result.part.receivedQuantity,
          scannedBy: authRes.alreadyScannedBy || result.part.lastScannedByName,
          customMessage: authRes.message,
        });
        return;
      }
      handleUpdateDelivery(authRes.updatedDelivery);
      playAudio.success(settings.soundEnabled);
      triggerHaptic('success', settings.vibrationEnabled);
      speakAlert(`Matched ${result.part.partNumber}`, settings.speechEnabled);
    } else {
      handleUpdateDelivery(updatedDelivery);
      playAudio.unexpected(settings.soundEnabled);
      triggerHaptic('unexpected', settings.vibrationEnabled);
      speakAlert('Unexpected part', settings.speechEnabled);
    }
  };

  const handleSelectTab = (tab: NavTabId) => {
    if (tab !== 'checklist') {
      setChecklistPalletFilter('all');
    }
    if (tab !== 'scanner') {
      setScanContext(null);
    }
    setActiveTab(tab);
  };

  // While initial session check is running with no cached user, never render the dashboard shell
  if (isCheckingAuth && !currentUser) {
    return (
      <div className="pt-app-shell pt-safe min-h-dvh bg-[var(--pt-bg)] flex items-center justify-center text-xs font-mono text-[#9E97B8]">
        Verifying session...
      </div>
    );
  }

  // If not logged in, display the PIN login screen
  if (!currentUser) {
    return (
      <div className="pt-app-shell pt-safe min-h-dvh bg-[var(--pt-bg)]">
        <LoginView
          onLoginSuccess={handleLoginSuccess}
          onOpenSetupAdmin={() => setIsFirstTimeSetupOpen(true)}
          onOpenCreateBusiness={() => setIsCreateBusinessOpen(true)}
          onOpenAcceptInvite={() => setIsAcceptInviteOpen(true)}
          isModalOpen={isCreateBusinessOpen || isAcceptInviteOpen || isFirstTimeSetupOpen}
          hasAdmin={hasAdmin}
        />
        <FirstTimeAdminSetupModal
          isOpen={isFirstTimeSetupOpen}
          onClose={() => setIsFirstTimeSetupOpen(false)}
          onSuccess={(user) => handleLoginSuccess(user, false)}
        />
        <CreateBusinessModal
          isOpen={isCreateBusinessOpen}
          onClose={() => setIsCreateBusinessOpen(false)}
          onSuccess={(user) => handleLoginSuccess(user, false)}
        />
        <AcceptInviteModal
          isOpen={isAcceptInviteOpen}
          onClose={() => setIsAcceptInviteOpen(false)}
          onSuccess={(user, needsSelection) => handleLoginSuccess(user, needsSelection)}
        />
      </div>
    );
  }

  // If signed in with the default 0000 passcode, allow the user to set their own passcode first
  if (!isCheckingAuth && currentUser && currentUser.mustChangePin && !dismissedFirstLoginPin) {
    return (
      <div className="pt-app-shell pt-safe min-h-dvh bg-[var(--pt-bg)]">
        <FirstLoginPasscodeView
          currentUser={currentUser}
          onPasscodeSaved={() => {
            const updated: UserAccount = { ...currentUser, mustChangePin: false };
            setCurrentUser(updated);
            setStoredUser(updated);
            setDismissedFirstLoginPin(true);
          }}
          onSkip={() => setDismissedFirstLoginPin(true)}
          onLogout={handleLogout}
        />
      </div>
    );
  }

  // Second menu: Super Admin business dropdown or multi-business workspace selector
  if (!isCheckingAuth && currentUser && (requiresBusinessSelection || !currentUser.activeBusinessId)) {
    return (
      <div className="pt-app-shell pt-safe min-h-dvh bg-[var(--pt-bg)]">
        <BusinessSelectorView
          currentUser={currentUser}
          businesses={currentUser.businesses || []}
          onBusinessSelected={(updatedUser) => applyActiveBusinessWorkspace(updatedUser)}
          onOpenCreateBusiness={() => setIsCreateBusinessOpen(true)}
          onLogout={handleLogout}
        />
        <CreateBusinessModal
          isOpen={isCreateBusinessOpen}
          onClose={() => setIsCreateBusinessOpen(false)}
          onSuccess={(user) => handleLoginSuccess(user, false)}
        />
      </div>
    );
  }

  return (
    <div
      className={`pt-app-shell ${
        activeTab === 'scanner' ? 'h-dvh overflow-hidden' : 'min-h-dvh'
      } bg-[var(--pt-bg)] text-white flex flex-col font-sans`}
    >
      {/* Startup Splash Screen */}
      {showSplash && (
        <SplashScreen
          isReady={isAppReady}
          error={initError}
          onRetry={initAppWorkspace}
          onTransitionComplete={() => setShowSplash(false)}
        />
      )}

      {/* Database Connection Warning Status Bar (hidden on Dashboard to avoid duplicate indicators) */}
      <ConnectionStatusBar hidden={activeTab === 'dashboard'} />

      {/* Top Bar & Fixed Bottom Navigation (hidden when confirming scan) */}
      {!isConfirmingScan && (
        <Navbar
          activeTab={activeTab}
          setActiveTab={handleSelectTab}
          activeDelivery={activeDelivery}
          onUpdateDelivery={handleUpdateDelivery}
          onOpenNewDelivery={() => setIsNewDeliveryOpen(true)}
          onOpenDeliveriesList={() => setIsDeliveriesListOpen(true)}
          onOpenTestSheet={() => setIsTestSheetOpen(true)}
          onOpenSettings={() => setIsSettingsOpen(true)}
          currentUser={currentUser}
          onOpenUserManagement={openUserManagement}
          onOpenBusinessDetails={() => setIsBusinessDetailsOpen(true)}
          onOpenCreateBusiness={() => setIsCreateBusinessOpen(true)}
          onSwitchBusiness={handleSwitchBusiness}
          onLogout={handleLogout}
        />
      )}

      {/* Main Content Area */}
      <main className="flex-1 min-h-0 flex flex-col">
        {activeTab === 'dashboard' && (
          <DeliveryDashboard
            deliveries={deliveries}
            groups={groups}
            onNavigateToOrders={() => setActiveTab('orders')}
            onNavigateToGroups={() => setActiveTab('groups')}
            onOpenGroup={(groupId) => {
              setSelectedGroupId(groupId);
              setActiveTab('groups');
            }}
            onNavigateToReports={() => setActiveTab('reports')}
            onOpenSettings={() => setIsSettingsOpen(true)}
            onOpenUserManagement={openUserManagement}
            onOpenBusinessDetails={() => setIsBusinessDetailsOpen(true)}
            onOpenCreateBusiness={() => setIsCreateBusinessOpen(true)}
            onSwitchBusiness={handleSwitchBusiness}
            onLogout={handleLogout}
            currentUser={currentUser}
          />
        )}

        {activeTab === 'orders' && (
          <OrdersView
            activeDelivery={activeDelivery}
            groups={groups}
            onOpenGroup={(groupId) => {
              setSelectedGroupId(groupId);
              setActiveTab('groups');
            }}
            onSelectDelivery={(del) => {
              setActiveDeliveryId(del.id);
              setActiveDelivery(del);
            }}
            onUpdateDelivery={handleUpdateDelivery}
            onDeleteDelivery={() => {
              reloadDelivery();
              refreshGroups().catch(() => {});
            }}
            onClearAllDockets={() => {
              setGroups([]);
              setSelectedGroupId(null);
              setScanContext(null);
              reloadDelivery();
            }}
            onOpenChecklist={(del) => {
              setActiveDeliveryId(del.id);
              setActiveDelivery(del);
              setChecklistPalletFilter('all');
              setActiveTab('checklist');
            }}
            onNavigateToChecklist={(pallet?: string) => {
              setChecklistPalletFilter(pallet || 'all');
              setActiveTab('checklist');
            }}
            onStartScanning={(del) => {
              const target = del || activeDelivery;
              if (!target) return;
              const matchingGroups = getGroupsForDelivery(target.id);
              if (matchingGroups.length > 0) {
                setSelectedGroupId(matchingGroups[0].id);
                openScopedScanner({
                  mode: 'group',
                  groupId: matchingGroups[0].id,
                  returnTab: 'orders',
                });
              } else {
                openScopedScanner({
                  mode: 'delivery',
                  deliveryId: target.id,
                  returnTab: 'orders',
                });
              }
            }}
            onOpenNewDelivery={() => setIsNewDeliveryOpen(true)}
            userRole={currentUser?.role}
          />
        )}

        {activeTab === 'groups' && (
          <DocketGroupsView
            groups={groups}
            deliveries={deliveries}
            selectedGroupId={selectedGroupId}
            onSelectGroup={setSelectedGroupId}
            onGroupsChanged={setGroups}
            onOpenDelivery={(del) => {
              setActiveDeliveryId(del.id);
              setActiveDelivery(del);
              setChecklistPalletFilter('all');
              setActiveTab('checklist');
            }}
            onScanGroup={(groupId) => {
              openScopedScanner({ mode: 'group', groupId, returnTab: 'groups' });
            }}
            userRole={currentUser?.role}
          />
        )}

        {activeTab === 'reports' && (
          <ReportsView
            activeDelivery={activeDelivery}
            groups={groups}
            onSelectDelivery={(del) => {
              setActiveDeliveryId(del.id);
              setActiveDelivery(del);
            }}
            onOpenOrderDetails={(del) => {
              setActiveDeliveryId(del.id);
              setActiveDelivery(del);
              setChecklistPalletFilter('all');
              setActiveTab('checklist');
            }}
          />
        )}

        {activeTab === 'scanner' && scanContext && (
          <ScannerView
            scanScope={scanContext}
            delivery={
              scanContext.mode === 'delivery'
                ? deliveries.find((d) => d.id === scanContext.deliveryId) || activeDelivery
                : activeDelivery
            }
            group={
              scanContext.mode === 'group'
                ? groups.find((g) => g.id === scanContext.groupId) || null
                : null
            }
            groupDeliveries={
              scanContext.mode === 'group'
                ? (() => {
                    const g = groups.find((item) => item.id === scanContext.groupId);
                    if (!g) return [];
                    const idSet = new Set(g.deliveryIds || []);
                    return deliveries.filter((d) => idSet.has(d.id));
                  })()
                : []
            }
            onUpdateDelivery={handleUpdateDelivery}
            onOpenTestSheet={() => setIsTestSheetOpen(true)}
            onOpenNewDelivery={() => setIsNewDeliveryOpen(true)}
            externalPendingQuantity={externalPendingQuantity}
            onClearExternalPendingQuantity={() => setExternalPendingQuantity(null)}
            onScanConfirmationChange={setIsConfirmingScan}
            onClose={() => {
              const fallbackTab = scanContext.mode === 'group' ? 'groups' : 'checklist';
              const returnTab = scanContext.returnTab || fallbackTab;
              setScanContext(null);
              setActiveTab(returnTab);
            }}
          />
        )}

        {activeTab === 'checklist' && (
          <ChecklistView
            delivery={activeDelivery}
            allDeliveries={deliveries}
            deliveryGroups={getGroupsForDelivery(activeDelivery?.id)}
            onOpenGroup={(groupId) => {
              setSelectedGroupId(groupId);
              setActiveTab('groups');
            }}
            onSelectDelivery={(del) => {
              setActiveDeliveryId(del.id);
              setActiveDelivery(del);
              setChecklistPalletFilter('all');
            }}
            onUpdateDelivery={handleUpdateDelivery}
            onOpenTestSheet={() => setIsTestSheetOpen(true)}
            onOpenUnexpectedModal={() => setIsUnexpectedOpen(true)}
            initialPalletFilter={checklistPalletFilter}
            onOpenNewDelivery={() => setIsNewDeliveryOpen(true)}
            onStartScanning={(scopeOverride) => {
              if (scopeOverride?.mode === 'group') {
                setSelectedGroupId(scopeOverride.groupId);
                openScopedScanner({
                  mode: 'group',
                  groupId: scopeOverride.groupId,
                  returnTab: 'checklist',
                });
                return;
              }
              if (scopeOverride?.mode === 'delivery') {
                openScopedScanner({
                  mode: 'delivery',
                  deliveryId: scopeOverride.deliveryId,
                  returnTab: 'checklist',
                });
                return;
              }
              if (activeDelivery) {
                const matchingGroups = getGroupsForDelivery(activeDelivery.id);
                if (matchingGroups.length > 0) {
                  setSelectedGroupId(matchingGroups[0].id);
                  openScopedScanner({
                    mode: 'group',
                    groupId: matchingGroups[0].id,
                    returnTab: 'checklist',
                  });
                } else {
                  openScopedScanner({
                    mode: 'delivery',
                    deliveryId: activeDelivery.id,
                    returnTab: 'checklist',
                  });
                }
              }
            }}
            onDeleteDelivery={() => {
              reloadDelivery();
              refreshGroups().catch(() => {});
              setActiveTab('orders');
            }}
            onNavigateToOrders={() => setActiveTab('orders')}
            userRole={currentUser?.role}
          />
        )}
      </main>

      {/* Modals */}
      {isNewDeliveryOpen && (
        <NewDeliveryModal
          onClose={() => setIsNewDeliveryOpen(false)}
          onDeliveryCreated={(created, options) => {
            const createdList = Array.isArray(created) ? created : [created];
            reloadDelivery();
            if (createdList.length > 0) {
              setActiveDeliveryId(createdList[0].id);
              setActiveDelivery(createdList[0]);
            }

            if (options?.createdGroup) {
              const grp = options.createdGroup;
              setGroups((prev) => [grp, ...prev.filter((g) => g.id !== grp.id)]);
              setSelectedGroupId(grp.id);
              refreshGroups().catch(() => {});
              if (options.startScanning) {
                openScopedScanner({ mode: 'group', groupId: grp.id, returnTab: 'groups' });
              } else {
                setActiveTab('groups');
              }
              return;
            }

            if (createdList.length > 1) {
              setActiveTab('orders');
              if (!options?.optedOutOfGroup) {
                setBatchGroupPromptDeliveries(createdList);
              }
            } else if (createdList[0]) {
              setChecklistPalletFilter('all');
              setActiveTab('checklist');
            }
          }}
        />
      )}

      {batchGroupPromptDeliveries && batchGroupPromptDeliveries.length > 1 && (
        <BatchGroupPromptModal
          deliveries={batchGroupPromptDeliveries}
          onGroupCreated={(createdGroup, startScanning) => {
            setBatchGroupPromptDeliveries(null);
            setGroups((prev) => [
              createdGroup,
              ...prev.filter((g) => g.id !== createdGroup.id),
            ]);
            setSelectedGroupId(createdGroup.id);
            refreshGroups().catch(() => {});
            if (startScanning) {
              openScopedScanner({ mode: 'group', groupId: createdGroup.id });
            } else {
              setActiveTab('groups');
            }
          }}
          onKeepSeparate={() => setBatchGroupPromptDeliveries(null)}
        />
      )}

      {isDeliveriesListOpen && (
        <DeliveriesListModal
          activeDeliveryId={activeDelivery?.id || null}
          onSelectDelivery={(selected) => {
            setActiveDeliveryId(selected.id);
            setActiveDelivery(selected);
            setChecklistPalletFilter('all');
            setActiveTab('checklist');
          }}
          onOpenNewDelivery={() => setIsNewDeliveryOpen(true)}
          onOpenMigration={() => setIsMigrationModalOpen(true)}
          onClose={() => setIsDeliveriesListOpen(false)}
          userRole={currentUser?.role}
        />
      )}

      {isTestSheetOpen && (
        <TestBarcodesModal
          delivery={activeDelivery}
          onClose={() => setIsTestSheetOpen(false)}
          onSimulateScan={handleSimulateScan}
        />
      )}

      {isUnexpectedOpen && (
        <UnexpectedPartsModal
          delivery={activeDelivery}
          onClose={() => setIsUnexpectedOpen(false)}
          onUpdateDelivery={handleUpdateDelivery}
        />
      )}

      {isSettingsOpen && (
        <SettingsModal
          onClose={() => setIsSettingsOpen(false)}
          onSettingsSaved={() => {
            reloadDelivery();
            refreshGroups().catch(() => {});
          }}
          onAllDocketsCleared={() => {
            setGroups([]);
            setSelectedGroupId(null);
            setScanContext(null);
            reloadDelivery();
          }}
          onOpenMigration={() => setIsMigrationModalOpen(true)}
          currentUser={currentUser}
          onOpenUserManagement={() => setIsUserManagementOpen(true)}
          onSwitchBusiness={handleSwitchBusiness}
          onBusinessProfileUpdated={handleBusinessProfileUpdated}
          onOpenCreateBusiness={() => {
            setIsSettingsOpen(false);
            setIsCreateBusinessOpen(true);
          }}
          onPasscodeChanged={() => {
            if (currentUser) {
              const updated: UserAccount = { ...currentUser, mustChangePin: false };
              setCurrentUser(updated);
              setStoredUser(updated);
              setDismissedFirstLoginPin(true);
            }
          }}
        />
      )}

      <CreateBusinessModal
        isOpen={isCreateBusinessOpen}
        onClose={() => setIsCreateBusinessOpen(false)}
        onSuccess={(user) => handleLoginSuccess(user, false)}
      />

      {globalDuplicateWarning && (
        <DuplicateScanModal
          data={globalDuplicateWarning}
          onDismiss={() => setGlobalDuplicateWarning(null)}
        />
      )}

      {/* Online-only Receiving Alert Modal */}
      <ConnectionRequiredModal
        isOpen={isConnectionRequiredOpen}
        onDismiss={() => setIsConnectionRequiredOpen(false)}
        onConnected={() => reloadDelivery()}
      />

      {/* Cloudflare D1 Migration Modal */}
      <DataMigrationModal
        isOpen={isMigrationModalOpen}
        onClose={() => setIsMigrationModalOpen(false)}
        onMigrationComplete={() => reloadDelivery()}
      />

      {/* Team, Invites & PIN Lockout Management Modal (Supervisors & All Administrators) */}
      {isUserManagementOpen &&
        (currentUser?.role === 'super_admin' ||
          currentUser?.role === 'business_owner' ||
          currentUser?.role === 'admin' ||
          currentUser?.role === 'supervisor') && (
          <UserManagementModal
            isOpen={isUserManagementOpen}
            onClose={() => setIsUserManagementOpen(false)}
            currentUser={currentUser}
            initialTab={userManagementInitialTab}
            onOpenBusinessDetails={
              currentUser.role !== 'supervisor'
                ? () => setIsBusinessDetailsOpen(true)
                : undefined
            }
          />
        )}

      {/* Business & Login Details Modal (Business Owners, Admins & Super Admins) */}
      {isBusinessDetailsOpen &&
        (currentUser?.role === 'super_admin' ||
          currentUser?.role === 'business_owner' ||
          currentUser?.role === 'admin') && (
          <BusinessDetailsModal
            isOpen={isBusinessDetailsOpen}
            onClose={() => setIsBusinessDetailsOpen(false)}
            currentUser={currentUser}
            onBusinessProfileUpdated={handleBusinessProfileUpdated}
            onOpenUserManagement={openUserManagement}
          />
        )}

      {/* Apple / iOS / Safari PDF & File Export Sheet */}
      <PdfExportFallbackModal />
    </div>
  );
}

export default App;
