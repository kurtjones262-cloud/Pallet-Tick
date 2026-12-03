import React, { useState } from 'react';
import {
  Plus,
  Trash2,
  X,
  Archive,
  Loader2,
  Database,
  AlertTriangle,
  Search,
  Printer,
} from 'lucide-react';
import { Delivery, UserRole } from '../types/delivery';
import {
  getStoredDeliveries,
  setActiveDeliveryId,
  deleteDeliveryAuthoritative,
  clearAllDocketsAuthoritative,
} from '../utils/storage';
import { exportDeliveryZip, exportAllDeliveriesBackupZip } from '../utils/zipExport';
import { exportDeliveryPdf } from '../utils/pdfExport';
import { deliveryMatchesSmartQuery, HighlightMatch } from '../utils/partSearch';

interface DeliveriesListModalProps {
  activeDeliveryId: string | null;
  onSelectDelivery: (delivery: Delivery) => void;
  onOpenNewDelivery: () => void;
  onOpenMigration?: () => void;
  onClose: () => void;
  userRole?: UserRole;
}

export const DeliveriesListModal: React.FC<DeliveriesListModalProps> = ({
  activeDeliveryId,
  onSelectDelivery,
  onOpenNewDelivery,
  onOpenMigration,
  onClose,
  userRole,
}) => {
  const canDeleteDocket =
    userRole === 'super_admin' ||
    userRole === 'business_owner' ||
    userRole === 'admin' ||
    userRole === 'supervisor' ||
    userRole === 'employee' ||
    userRole === 'operator';
  const canClearAllDockets =
    userRole === 'super_admin' ||
    userRole === 'business_owner' ||
    userRole === 'admin' ||
    userRole === 'supervisor';

  const [deliveries, setDeliveries] = useState<Delivery[]>(getStoredDeliveries());
  const [filter, setFilter] = useState<'all' | 'receiving' | 'completed'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [exportingId, setExportingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const filtered = deliveries.filter((d) => {
    if (filter !== 'all' && d.status !== filter) return false;
    if (!searchQuery.trim()) return true;
    return deliveryMatchesSmartQuery(d, searchQuery);
  });

  const handleDelete = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!canDeleteDocket) return;
    if (!confirm('Delete this completed docket and its scan history?')) return;
    setActionError(null);
    setDeletingId(id);
    try {
      await deleteDeliveryAuthoritative(id);
      const remaining = getStoredDeliveries();
      setDeliveries(remaining);
      if (activeDeliveryId === id && remaining.length > 0) {
        onSelectDelivery(remaining[0]);
      }
    } catch (err: any) {
      setActionError(err?.message || 'Failed to delete docket.');
    } finally {
      setDeletingId(null);
    }
  };

  const handleClearAllModalAction = async () => {
    if (!canClearAllDockets) return;
    if (!confirm('Permanently delete ALL delivery dockets across the system? Users will be preserved.')) {
      return;
    }
    setActionError(null);
    setDeletingId('all');
    try {
      await clearAllDocketsAuthoritative();
      setDeliveries([]);
    } catch (err: any) {
      setActionError(err?.message || 'Failed to clear all dockets.');
    } finally {
      setDeletingId(null);
    }
  };

  const handleExportZip = async (d: Delivery, e: React.MouseEvent) => {
    e.stopPropagation();
    setExportingId(d.id);
    try {
      await exportDeliveryZip(d);
    } catch (err) {
      console.error('Failed to export delivery zip:', err);
    } finally {
      setExportingId(null);
    }
  };

  const handleExportAllZip = async () => {
    setExportingId('all');
    try {
      await exportAllDeliveriesBackupZip();
    } catch (err) {
      console.error('Failed to export all deliveries backup zip:', err);
    } finally {
      setExportingId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-end sm:items-center justify-center"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-[var(--pt-bg-secondary,#101321)] border-t sm:border border-[var(--pt-border,#29243D)] rounded-t-2xl sm:rounded-2xl shadow-2xl flex flex-col max-h-[85dvh] overflow-hidden text-[var(--pt-text,#FFFFFF)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 py-3 bg-[var(--pt-card,#15182A)] border-b border-[var(--pt-border,#29243D)] flex items-center justify-between gap-3">
          <h3 className="font-mono font-bold text-sm uppercase tracking-wider text-[var(--pt-text,#FFFFFF)]">
            Deliveries
          </h3>

          <div className="flex items-center gap-2">
            {deliveries.length > 0 && (
              <button
                onClick={handleExportAllZip}
                disabled={exportingId === 'all'}
                className="h-7 px-2.5 inline-flex items-center gap-1 rounded-lg border border-[var(--pt-border,#29243D)] bg-[var(--pt-bg,#080B12)] hover:bg-[var(--pt-hover-bg)] text-[var(--pt-text-secondary,#A3A8BD)] hover:text-[var(--pt-text,#FFFFFF)] text-xs font-mono font-semibold cursor-pointer transition-colors"
                title="Backup all deliveries as .zip archive"
              >
                {exportingId === 'all' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--pt-primary,#A020F0)]" />
                ) : (
                  <Archive className="w-3.5 h-3.5 text-[var(--pt-primary-light,#C084FC)]" />
                )}
                <span className="hidden xs:inline">Backup .zip</span>
              </button>
            )}

            {onOpenMigration && (
              <button
                onClick={() => {
                  onClose();
                  onOpenMigration();
                }}
                className="h-7 px-2.5 inline-flex items-center gap-1 rounded-lg border border-[var(--pt-border,#29243D)] bg-[var(--pt-bg,#080B12)] hover:bg-[var(--pt-hover-bg)] text-[var(--pt-primary-light,#C084FC)] text-xs font-mono font-semibold cursor-pointer transition-colors"
                title="Migrate or sync local deliveries to central Cloudflare D1 database"
              >
                <Database className="w-3.5 h-3.5 text-[var(--pt-primary,#A020F0)]" />
                <span className="hidden xs:inline">D1 Sync</span>
              </button>
            )}

            <button
              onClick={() => {
                onClose();
                onOpenNewDelivery();
              }}
              className="h-7 px-2.5 inline-flex items-center gap-1 rounded-lg pt-btn-primary text-xs font-mono font-bold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New docket</span>
            </button>

            {canClearAllDockets && deliveries.length > 0 && (
              <button
                onClick={handleClearAllModalAction}
                disabled={deletingId === 'all'}
                className="h-7 px-2.5 inline-flex items-center gap-1 rounded-lg border border-[#EF4444]/40 bg-[#EF4444]/10 hover:bg-[#EF4444]/20 text-[#EF4444] text-xs font-mono font-semibold cursor-pointer transition-colors"
                title="Clear all dockets (Supervisor/Admin only)"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span className="hidden xs:inline">Clear All</span>
              </button>
            )}

            <button
              onClick={onClose}
              className="p-1 text-[var(--pt-text-secondary,#A3A8BD)] hover:text-[var(--pt-text,#FFFFFF)] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {actionError && (
          <div className="px-4 py-2 bg-[#EF4444]/15 border-b border-[#EF4444]/40 text-[#EF4444] text-[11px] font-mono flex items-center justify-between gap-2">
            <span>{actionError}</span>
            <button onClick={() => setActionError(null)} className="cursor-pointer">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Unified Docket & Part Search Bar */}
        <div className="px-4 pt-3 pb-1 bg-[var(--pt-bg-secondary,#101321)]">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[var(--pt-text-muted,#737B94)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search docket #, docket name, part #, or supplier..."
              className="w-full h-9 pl-8 pr-8 rounded-xl bg-[var(--pt-bg,#080B12)] border border-[var(--pt-border,#29243D)] focus:border-[var(--pt-primary,#A020F0)] text-xs font-mono text-white placeholder:text-[var(--pt-text-muted,#737B94)] outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--pt-text-muted,#737B94)] hover:text-white p-1 cursor-pointer"
                title="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Underline Filter Tabs */}
        <div className="px-4 pt-2 bg-[var(--pt-bg-secondary,#101321)] border-b border-[var(--pt-border,#29243D)] flex items-center gap-5 text-xs font-mono">
          <button
            onClick={() => setFilter('all')}
            className={`pb-2 border-b-2 transition-colors cursor-pointer ${
              filter === 'all'
                ? 'border-[var(--pt-primary,#A020F0)] text-[var(--pt-text,#FFFFFF)] font-bold'
                : 'border-transparent text-[var(--pt-text-secondary,#A3A8BD)] hover:text-[var(--pt-text,#FFFFFF)]'
            }`}
          >
            All <span className="font-mono text-[11px] text-[var(--pt-text-muted,#737B94)] ml-0.5">{deliveries.length}</span>
          </button>
          <button
            onClick={() => setFilter('receiving')}
            className={`pb-2 border-b-2 transition-colors cursor-pointer ${
              filter === 'receiving'
                ? 'border-[var(--pt-primary,#A020F0)] text-[var(--pt-text,#FFFFFF)] font-bold'
                : 'border-transparent text-[var(--pt-text-secondary,#A3A8BD)] hover:text-[var(--pt-text,#FFFFFF)]'
            }`}
          >
            Receiving
          </button>
          <button
            onClick={() => setFilter('completed')}
            className={`pb-2 border-b-2 transition-colors cursor-pointer ${
              filter === 'completed'
                ? 'border-[var(--pt-primary,#A020F0)] text-[var(--pt-text,#FFFFFF)] font-bold'
                : 'border-transparent text-[var(--pt-text-secondary,#A3A8BD)] hover:text-[var(--pt-text,#FFFFFF)]'
            }`}
          >
            Completed
          </button>
        </div>

        {/* Hairline List */}
        <div className="flex-1 overflow-y-auto bg-[var(--pt-card,#15182A)] divide-y divide-[var(--pt-border,#29243D)]">
          {filtered.length === 0 ? (
            <div className="py-14 px-6 text-center">
              <p className="text-xs font-semibold text-[var(--pt-text,#FFFFFF)]">No deliveries on file</p>
              <p className="text-[11px] text-[var(--pt-text-secondary,#A3A8BD)] mt-1 max-w-xs mx-auto leading-relaxed">
                Tap &quot;New docket&quot; above to photograph a paper packing slip, or upload an image or PDF.
              </p>
            </div>
          ) : (
            filtered.map((d) => {
              const parts = d.parts || [];
              const total = (d as any).stats?.totalParts ?? parts.length;
              const received =
                (d as any).stats?.receivedParts ??
                parts.filter((p) => p.status === 'received').length;
              const percent = total > 0 ? Math.round((received / total) * 100) : 0;
              const isCompleted = d.status === 'completed' || (total > 0 && received >= total);
              const isActive = d.id === activeDeliveryId;

              return (
                <div
                  key={d.id}
                  onClick={() => {
                    setActiveDeliveryId(d.id);
                    onSelectDelivery(d);
                    onClose();
                  }}
                  className={`px-4 py-3 cursor-pointer transition-colors ${
                    isActive
                      ? 'bg-[var(--pt-bg,#080B12)]/80 border-l-2 border-l-[var(--pt-primary,#A020F0)]'
                      : 'hover:bg-[var(--pt-hover-bg)]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-baseline gap-2 flex-wrap">
                        <span className="font-mono text-xs font-bold text-[var(--pt-text,#FFFFFF)] truncate">
                          {d.name ? (
                            <>
                              <HighlightMatch text={d.name} query={searchQuery} /> (#
                              <HighlightMatch text={d.docketNumber} query={searchQuery} />)
                            </>
                          ) : (
                            <HighlightMatch text={d.docketNumber} query={searchQuery} />
                          )}
                        </span>
                        {isActive && (
                          <span className="font-mono text-[10px] text-[var(--pt-primary-light,#C084FC)] font-semibold">
                            · Active
                          </span>
                        )}
                        {d.needsReview && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded bg-[#F59E0B]/15 text-[#F59E0B] text-[9px] font-mono font-bold uppercase">
                            <AlertTriangle className="w-2.5 h-2.5" />
                            Review
                          </span>
                        )}
                      </div>
                      <p className="text-xs font-medium text-[var(--pt-text-secondary,#A3A8BD)] mt-0.5 truncate">
                        <HighlightMatch text={d.supplier} query={searchQuery} />
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono text-xs text-[var(--pt-text,#FFFFFF)] tabular-nums">
                        {received}/{total} ({percent}%)
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          exportDeliveryPdf(d);
                        }}
                        className="h-6 px-1.5 rounded bg-[var(--pt-bg,#080B12)] hover:bg-white/10 border border-[var(--pt-border,#29243D)] text-[10px] font-mono font-bold text-[var(--pt-primary-light,#C084FC)] inline-flex items-center gap-1 transition-colors cursor-pointer"
                        title="Export PDF Report (available at any stage)"
                      >
                        <Printer className="w-3 h-3" />
                        <span>PDF</span>
                      </button>
                      <button
                        onClick={(e) => handleExportZip(d, e)}
                        disabled={exportingId === d.id}
                        className="p-1 text-[var(--pt-text-secondary,#A3A8BD)] hover:text-[var(--pt-text,#FFFFFF)] transition-colors cursor-pointer"
                        title="Export delivery package (.zip)"
                      >
                        {exportingId === d.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--pt-primary,#A020F0)]" />
                        ) : (
                          <Archive className="w-3.5 h-3.5" />
                        )}
                      </button>
                      {canDeleteDocket && isCompleted && (
                        <button
                          onClick={(e) => handleDelete(d.id, e)}
                          disabled={deletingId === d.id}
                          className="p-1 text-[var(--pt-text-secondary,#A3A8BD)] hover:text-[#EF4444] transition-colors cursor-pointer"
                          title="Delete completed docket"
                        >
                          {deletingId === d.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin text-[#EF4444]" />
                          ) : (
                            <Trash2 className="w-3.5 h-3.5" />
                          )}
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="w-full h-[3px] bg-[var(--pt-bg,#080B12)] mt-2 overflow-hidden rounded-full">
                    <div
                      className="h-full bg-[var(--pt-primary,#A020F0)]"
                      style={{ width: `${percent}%` }}
                    />
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
