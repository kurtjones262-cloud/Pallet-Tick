import React, { useState, useEffect, useMemo } from 'react';
import {
  Search,
  Plus,
  Layers,
  Trash2,
  Printer,
  ArrowUpRight,
  X,
  AlertTriangle,
  Loader2,
  Edit3,
  Check,
  FolderKanban,
} from 'lucide-react';
import { Delivery, DocketGroup, UserRole } from '../types/delivery';
import {
  getStoredDeliveries,
  clearAllDocketsAuthoritative,
  renameDeliveryAuthoritative,
} from '../utils/storage';
import {
  buildDeliveryLookupMap,
  computeDocketGroupProgress,
  DocketGroupProgress,
} from '../utils/groupProgress';
import { exportDeliveryPdf } from '../utils/pdfExport';
import { deliveryMatchesSmartQuery, HighlightMatch } from '../utils/partSearch';

interface OrdersViewProps {
  activeDelivery: Delivery | null;
  groups?: DocketGroup[];
  onOpenGroup?: (groupId: string) => void;
  onSelectDelivery: (delivery: Delivery) => void;
  onUpdateDelivery?: (updated: Delivery) => void;
  onDeleteDelivery?: (id: string) => void;
  onClearAllDockets?: () => void;
  onOpenNewDelivery: () => void;
  onStartScanning?: (delivery?: Delivery) => void;
  onOpenChecklist?: (delivery: Delivery) => void;
  onNavigateToChecklist?: (pallet?: string) => void;
  userRole?: UserRole;
}

type OrderFilterTab = 'incomplete' | 'started' | 'finished' | 'all';

export const OrdersView: React.FC<OrdersViewProps> = ({
  activeDelivery,
  groups = [],
  onOpenGroup,
  onSelectDelivery,
  onClearAllDockets,
  onOpenNewDelivery,
  onOpenChecklist,
  onNavigateToChecklist,
  userRole,
}) => {
  const canClearAllDockets =
    userRole === 'super_admin' ||
    userRole === 'business_owner' ||
    userRole === 'admin' ||
    userRole === 'supervisor';

  const [deliveries, setDeliveries] = useState<Delivery[]>(() => getStoredDeliveries());
  const [filterTab, setFilterTab] = useState<OrderFilterTab>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);
  const [confirmClearAllOpen, setConfirmClearAllOpen] = useState(false);
  const [isClearingAll, setIsClearingAll] = useState(false);
  const [editingDocketId, setEditingDocketId] = useState<string | null>(null);
  const [editingNameValue, setEditingNameValue] = useState('');
  const [isSavingName, setIsSavingName] = useState(false);

  // Sync with storage updates
  useEffect(() => {
    const syncDeliveries = () => {
      setDeliveries(getStoredDeliveries());
    };
    window.addEventListener('pallettick_deliveries_updated', syncDeliveries);
    return () => window.removeEventListener('pallettick_deliveries_updated', syncDeliveries);
  }, []);

  // Categorise deliveries into Incomplete, Started, Finished
  const getOrderCategory = (del: Delivery): 'incomplete' | 'started' | 'finished' => {
    const parts = del.parts || [];
    const total = parts.length;
    const received = parts.filter((p) => p.status === 'received').length;

    if (del.status === 'completed' || (total > 0 && received === total)) {
      return 'finished';
    }
    if (received > 0 || (del.scanHistory && del.scanHistory.length > 0)) {
      return 'started';
    }
    return 'incomplete';
  };

  // Accurate live tab counts
  const tabCounts = useMemo(() => {
    let incomplete = 0;
    let started = 0;
    let finished = 0;

    deliveries.forEach((d) => {
      const cat = getOrderCategory(d);
      if (cat === 'finished') finished += 1;
      else if (cat === 'started') started += 1;
      else incomplete += 1;
    });

    return {
      all: deliveries.length,
      incomplete,
      started,
      finished,
    };
  }, [deliveries]);

  // Filtered & Smart-Searched Dockets
  const filteredOrders = useMemo(() => {
    return deliveries.filter((del) => {
      const cat = getOrderCategory(del);
      if (filterTab !== 'all' && cat !== filterTab) {
        return false;
      }
      if (!searchQuery.trim()) return true;
      return deliveryMatchesSmartQuery(del, searchQuery);
    });
  }, [deliveries, filterTab, searchQuery]);

  const groupProgressById = useMemo(() => {
    const delMap = buildDeliveryLookupMap(deliveries);
    const map = new Map<string, DocketGroupProgress>();
    groups.forEach((g) => {
      map.set(g.id, computeDocketGroupProgress(g, delMap));
    });
    return map;
  }, [groups, deliveries]);

  const groupByDeliveryId = useMemo(() => {
    const map = new Map<string, DocketGroupProgress>();
    groups.forEach((g) => {
      const progress = groupProgressById.get(g.id);
      if (!progress) return;
      (g.deliveryIds || []).forEach((id) => {
        if (!map.has(id)) map.set(id, progress);
      });
    });
    return map;
  }, [groups, groupProgressById]);

  const handleOpenDocket = (del: Delivery) => {
    onSelectDelivery(del);
    if (onOpenChecklist) {
      onOpenChecklist(del);
    } else if (onNavigateToChecklist) {
      onNavigateToChecklist('all');
    }
  };

  const handleConfirmClearAll = async () => {
    if (!canClearAllDockets) return;
    setActionError(null);
    setIsClearingAll(true);
    try {
      await clearAllDocketsAuthoritative();
      setDeliveries([]);
      setConfirmClearAllOpen(false);
      onClearAllDockets?.();
    } catch (err: any) {
      setActionError(err?.message || 'Failed to clear all dockets.');
    } finally {
      setIsClearingAll(false);
    }
  };

  const handleStartEditingName = (del: Delivery) => {
    setActionError(null);
    setEditingDocketId(del.id);
    setEditingNameValue(del.name || '');
  };

  const handleCancelEditingName = () => {
    if (isSavingName) return;
    setEditingDocketId(null);
    setEditingNameValue('');
  };

  const handleSaveDocketName = async (del: Delivery) => {
    if (isSavingName) return;
    const cleanName = editingNameValue.trim().slice(0, 120);
    if ((del.name || '') === cleanName) {
      setEditingDocketId(null);
      return;
    }
    setActionError(null);
    setIsSavingName(true);
    try {
      const updated = await renameDeliveryAuthoritative(del.id, cleanName || null);
      setDeliveries((prev) =>
        prev.map((item) => (item.id === del.id ? { ...item, ...updated, docketNumber: item.docketNumber } : item))
      );
      setEditingDocketId(null);
    } catch (err: any) {
      setActionError(err?.message || 'Failed to save docket name.');
    } finally {
      setIsSavingName(false);
    }
  };

  return (
    <div className="flex-1 w-full bg-[var(--pt-bg,#080B12)] text-white flex flex-col pb-24">
      <div className="w-full max-w-5xl mx-auto px-3 sm:px-6 pt-3 sm:pt-6 space-y-4">
        {/* =========================================================================
         * 1. MINIMALIST DOCKETS HEADER
         * ========================================================================= */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-2xl bg-[var(--pt-card,#15182A)] border border-[var(--pt-border,#29243D)] shadow-lg">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-lg sm:text-xl font-extrabold tracking-tight text-white uppercase font-sans">
              DELIVERY DOCKETS
            </h1>
            <span className="text-xs font-mono font-bold px-2.5 py-0.5 rounded-lg bg-[var(--pt-bg-secondary,#101321)] text-[var(--pt-primary-light,#C084FC)] border border-[var(--pt-border,#29243D)]">
              {deliveries.length}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {canClearAllDockets && deliveries.length > 0 && (
              <button
                type="button"
                onClick={() => setConfirmClearAllOpen(true)}
                className="h-10 px-3.5 rounded-xl bg-[#EF4444]/10 hover:bg-[#EF4444]/20 border border-[#EF4444]/40 text-[#EF4444] font-mono font-bold text-xs tracking-wider uppercase inline-flex items-center justify-center gap-1.5 cursor-pointer transition-all"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>CLEAR ALL</span>
              </button>
            )}

            <button
              type="button"
              onClick={onOpenNewDelivery}
              className="h-10 px-4 rounded-xl pt-btn-primary font-mono font-extrabold text-xs tracking-wider uppercase inline-flex items-center justify-center gap-1.5 cursor-pointer transition-all"
            >
              <Plus className="w-4 h-4 stroke-[2.6]" />
              <span>UPLOAD DOCKETS</span>
            </button>
          </div>
        </div>

        {actionError && (
          <div className="p-3 rounded-xl bg-[#EF4444]/15 border border-[#EF4444]/40 text-[#EF4444] text-xs font-mono flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              {actionError}
            </span>
            <button
              type="button"
              onClick={() => setActionError(null)}
              className="p-1 hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* =========================================================================
         * 2. FILTER TABS & UNIFIED SEARCH BAR
         * ========================================================================= */}
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
          <div className="grid grid-cols-4 gap-1.5 p-1 rounded-xl bg-[var(--pt-card,#15182A)] border border-[var(--pt-border,#29243D)]">
            {(
              [
                { id: 'all', label: 'All', count: tabCounts.all },
                { id: 'incomplete', label: 'Incomplete', count: tabCounts.incomplete },
                { id: 'started', label: 'Started', count: tabCounts.started },
                { id: 'finished', label: 'Finished', count: tabCounts.finished },
              ] as const
            ).map((tab) => {
              const isActive = filterTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilterTab(tab.id)}
                  className={`py-2 px-2 sm:px-3 rounded-lg text-xs font-mono font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                    isActive
                      ? 'pt-btn-primary text-white'
                      : 'text-[var(--pt-text-secondary,#A3A8BD)] hover:text-white hover:bg-white/5'
                  }`}
                >
                  <span className="truncate">{tab.label}</span>
                  <span
                    className={`text-[10px] px-1.5 py-0.2 rounded-full tabular-nums ${
                      isActive
                        ? 'bg-black/30 text-white'
                        : 'bg-[var(--pt-bg-secondary,#101321)] text-[var(--pt-text-secondary,#A3A8BD)]'
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-[var(--pt-text-muted,#737B94)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search docket #, docket name, or part #..."
              className="w-full h-11 pl-10 pr-9 rounded-xl bg-[var(--pt-card,#15182A)] border border-[var(--pt-border,#29243D)] focus:border-[var(--pt-primary,#A020F0)] text-xs font-mono text-white placeholder:text-[var(--pt-text-muted,#737B94)] outline-none transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--pt-text-muted,#737B94)] hover:text-white p-1 cursor-pointer"
                title="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* =========================================================================
         * 2B. GROUP SCAN PROGRESS SUMMARY
         * ========================================================================= */}
        {groups.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-center justify-between px-1">
              <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-[var(--pt-text-secondary,#A3A8BD)]">
                Group Scan Progress ({groups.length})
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {groups.map((grp) => {
                const gp = groupProgressById.get(grp.id);
                if (!gp) return null;
                const isDone = gp.totalParts > 0 && gp.pct === 100;
                return (
                  <button
                    key={grp.id}
                    type="button"
                    onClick={() => onOpenGroup?.(grp.id)}
                    className="w-full text-left p-3.5 rounded-xl bg-[var(--pt-card,#15182A)] hover:bg-[var(--pt-bg-secondary,#101321)] border border-[var(--pt-border,#29243D)] hover:border-[var(--pt-primary,#A020F0)] transition-colors cursor-pointer space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <FolderKanban
                          className={`w-4 h-4 shrink-0 ${
                            isDone ? 'text-[#00D979]' : 'text-[var(--pt-primary-light,#C084FC)]'
                          }`}
                        />
                        <span className="text-xs sm:text-sm font-bold text-white truncate">
                          {grp.name}
                        </span>
                      </div>
                      <span
                        className={`text-xs sm:text-sm font-mono font-extrabold tabular-nums shrink-0 ${
                          isDone ? 'text-[#00D979]' : 'text-white'
                        }`}
                      >
                        {gp.pct}%
                      </span>
                    </div>

                    <div className="w-full h-1.5 rounded-full bg-[var(--pt-bg,#080B12)] overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${gp.pct}%`,
                          backgroundColor: isDone ? '#00D979' : 'var(--pt-primary, #A020F0)',
                        }}
                      />
                    </div>

                    <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-[var(--pt-text-secondary,#A3A8BD)] tabular-nums">
                      <span>
                        {gp.receivedParts} / {gp.totalParts} parts scanned
                      </span>
                      <span className="shrink-0">
                        {gp.completedDockets}/{gp.docketCount}{' '}
                        {gp.docketCount === 1 ? 'invoice' : 'invoices'}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* =========================================================================
         * 3. MINIMALIST DOCKETS LIST (Docket Name/Number + Print + Open)
         * ========================================================================= */}
        {filteredOrders.length > 0 ? (
          <div className="divide-y divide-[var(--pt-border,#29243D)] rounded-2xl bg-[var(--pt-card,#15182A)] border border-[var(--pt-border,#29243D)] overflow-hidden">
            {filteredOrders.map((del) => {
              const category = getOrderCategory(del);
              const isActive = activeDelivery?.id === del.id;

              const statusDotClass =
                category === 'finished'
                  ? 'bg-[#00D979]'
                  : category === 'started'
                  ? 'bg-[#078BFF]'
                  : 'bg-[#F59E0B]';

              const isEditing = editingDocketId === del.id;
              const memberGroup = groupByDeliveryId.get(del.id);

              return (
                <div
                  key={del.id}
                  onClick={() => {
                    if (!isEditing) handleOpenDocket(del);
                  }}
                  className={`px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
                    isEditing ? '' : 'cursor-pointer'
                  } ${
                    isActive
                      ? 'bg-[var(--pt-bg-secondary,#101321)]/90 border-l-2 border-l-[var(--pt-primary,#A020F0)]'
                      : 'hover:bg-white/[0.03]'
                  }`}
                >
                  {/* Left: Status Indicator + Docket Name (Editable) + Original Docket Number (Always Visible) */}
                  <div
                    className="flex items-center gap-3 min-w-0 flex-1"
                    onClick={(e) => {
                      if (isEditing) e.stopPropagation();
                    }}
                  >
                    <span
                      className={`w-2.5 h-2.5 rounded-full shrink-0 ${statusDotClass}`}
                      title={
                        category === 'finished'
                          ? 'Complete'
                          : category === 'started'
                          ? 'Started'
                          : 'Incomplete'
                      }
                    />

                    {isEditing ? (
                      <div className="flex items-center gap-2 min-w-0 flex-wrap flex-1">
                        <input
                          type="text"
                          autoFocus
                          maxLength={120}
                          disabled={isSavingName}
                          value={editingNameValue}
                          onChange={(e) => setEditingNameValue(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleSaveDocketName(del);
                            } else if (e.key === 'Escape') {
                              e.preventDefault();
                              handleCancelEditingName();
                            }
                          }}
                          placeholder="Docket name (blank to clear)"
                          aria-label="Docket name"
                          className="h-9 px-3 rounded-lg bg-[var(--pt-bg,#080B12)] border border-[var(--pt-primary,#A020F0)] text-sm font-bold text-white outline-none min-w-[180px] flex-1 max-w-xs"
                        />
                        <span className="font-mono font-bold text-xs text-[var(--pt-text-secondary,#A3A8BD)] px-2 py-1 rounded bg-[var(--pt-bg-secondary,#101321)] border border-[var(--pt-border,#29243D)] shrink-0">
                          Docket #{del.docketNumber}
                        </span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={isSavingName}
                            onClick={() => handleSaveDocketName(del)}
                            className="h-9 px-3 rounded-lg bg-[#00D979] hover:bg-[#00c56d] text-black font-mono font-bold text-xs inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                            title="Save docket name"
                          >
                            {isSavingName ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Check className="w-3.5 h-3.5" />
                            )}
                            <span>{isSavingName ? 'Saving' : 'Save'}</span>
                          </button>
                          <button
                            type="button"
                            disabled={isSavingName}
                            onClick={handleCancelEditingName}
                            className="h-9 px-2.5 rounded-lg bg-[var(--pt-bg-secondary,#101321)] hover:bg-white/10 border border-[var(--pt-border,#29243D)] text-[var(--pt-text-secondary,#A3A8BD)] hover:text-white text-xs font-mono font-bold cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 min-w-0 flex-wrap">
                          {del.name && (
                            <span className="font-bold text-sm sm:text-base text-white truncate max-w-[220px] sm:max-w-[360px]">
                              <HighlightMatch text={del.name} query={searchQuery} />
                            </span>
                          )}
                          <span
                            className={
                              del.name
                                ? 'font-mono font-bold text-xs text-[var(--pt-text-secondary,#A3A8BD)] px-2 py-0.5 rounded bg-[var(--pt-bg-secondary,#101321)] border border-[var(--pt-border,#29243D)]'
                                : 'font-mono font-extrabold text-sm sm:text-base text-white'
                            }
                          >
                            Docket #<HighlightMatch text={del.docketNumber} query={searchQuery} />
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleStartEditingName(del);
                            }}
                            className="p-1.5 rounded-lg text-[var(--pt-text-secondary,#A3A8BD)] hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                            title={del.name ? 'Edit docket name' : 'Add docket name'}
                            aria-label={del.name ? 'Edit docket name' : 'Add docket name'}
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        {memberGroup && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenGroup?.(memberGroup.group.id);
                            }}
                            className="mt-0.5 text-[11px] font-mono text-[var(--pt-primary-light,#C084FC)] hover:underline truncate max-w-full text-left cursor-pointer block tabular-nums"
                            title={`Open Delivery "${memberGroup.group.name}"`}
                          >
                            Group: {memberGroup.group.name} · {memberGroup.receivedParts}/{memberGroup.totalParts} parts ({memberGroup.pct}%) · {memberGroup.docketCount} {memberGroup.docketCount === 1 ? 'invoice' : 'invoices'}
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Right: Print & Open Buttons */}
                  <div
                    className="flex items-center gap-2 shrink-0"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() => exportDeliveryPdf(del)}
                      className="h-9 px-3 rounded-xl bg-[var(--pt-bg-secondary,#101321)] hover:bg-white/10 border border-[var(--pt-border,#29243D)] text-white font-mono font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                      title="Print / Export PDF"
                    >
                      <Printer className="w-3.5 h-3.5 text-[var(--pt-primary-light,#C084FC)]" />
                      <span>Print</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleOpenDocket(del)}
                      className="h-9 px-3.5 rounded-xl pt-btn-primary font-mono font-bold text-xs uppercase inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <span>Open</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          /* Empty State */
          <div className="rounded-2xl bg-[var(--pt-card,#15182A)] border border-[var(--pt-border,#29243D)] p-10 text-center space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-[var(--pt-bg-secondary,#101321)] border border-[var(--pt-border,#29243D)] text-[var(--pt-primary-light,#C084FC)] flex items-center justify-center mx-auto">
              <Layers className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <h3 className="text-sm font-bold text-white">
                {searchQuery
                  ? 'No Matching Dockets Found'
                  : filterTab === 'incomplete'
                  ? 'No Incomplete Dockets'
                  : filterTab === 'started'
                  ? 'No Started Dockets In Progress'
                  : filterTab === 'finished'
                  ? 'No Completed Dockets Yet'
                  : 'No Dockets Logged'}
              </h3>
              <p className="text-xs font-mono text-[var(--pt-text-secondary,#A3A8BD)] max-w-sm mx-auto">
                {searchQuery
                  ? 'Try clearing your search filter or switching tabs.'
                  : 'Upload a delivery docket photo or PDF to extract parts automatically and begin verification.'}
              </p>
            </div>
            <div className="pt-2">
              <button
                type="button"
                onClick={onOpenNewDelivery}
                className="h-10 px-5 rounded-xl pt-btn-primary font-mono font-bold text-xs uppercase tracking-wider inline-flex items-center gap-2 cursor-pointer"
              >
                <Plus className="w-4 h-4 stroke-[2.5]" />
                <span>UPLOAD DOCKETS</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Role-Restricted CLEAR ALL DOCKETS Confirmation Modal */}
      {confirmClearAllOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => !isClearingAll && setConfirmClearAllOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-[var(--pt-card,#15182A)] border border-[#EF4444]/40 p-5 shadow-2xl space-y-4 text-white"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#EF4444]/15 border border-[#EF4444]/40 text-[#EF4444] flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-mono font-extrabold text-sm uppercase text-white">
                  CLEAR ALL DOCKETS
                </h3>
                <p className="text-xs text-[var(--pt-text-secondary,#A3A8BD)] mt-1 leading-relaxed">
                  This will permanently delete <strong className="text-white">ALL {deliveries.length} delivery dockets</strong>, parts, scan history, and docket groups across the entire system. User accounts and login sessions will remain intact.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={isClearingAll}
                onClick={() => setConfirmClearAllOpen(false)}
                className="h-9 px-4 rounded-xl bg-[var(--pt-bg-secondary,#101321)] border border-[var(--pt-border,#29243D)] text-xs font-mono font-bold text-[var(--pt-text-secondary,#A3A8BD)] hover:text-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isClearingAll}
                onClick={handleConfirmClearAll}
                className="h-9 px-4 rounded-xl bg-[#EF4444] hover:bg-red-500 text-white text-xs font-mono font-extrabold uppercase inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {isClearingAll ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Trash2 className="w-3.5 h-3.5" />
                )}
                <span>{isClearingAll ? 'Clearing...' : 'Confirm Clear All'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
