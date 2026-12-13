import React, { useState, useEffect, useMemo } from 'react';
import {
  FolderKanban,
  Layers,
  Check,
  X,
  ScanLine,
  FileText,
  AlertCircle,
  Loader2,
  Info,
} from 'lucide-react';
import { Delivery, DocketGroup } from '../types/delivery';
import { apiCreateGroup } from '../services/palletTrackApi';

interface BatchGroupPromptModalProps {
  deliveries: Delivery[];
  onGroupCreated: (group: DocketGroup, startScanning: boolean) => void;
  onKeepSeparate: () => void;
}

function buildSuggestedGroupName(deliveries: Delivery[]): string {
  if (deliveries.length === 0) return 'Uploaded Docket Group';
  const uniqueSuppliers = Array.from(
    new Set(deliveries.map((d) => (d.supplier || '').trim()).filter(Boolean))
  );
  const docketNums = deliveries
    .map((d) => (d.docketNumber || '').trim())
    .filter(Boolean);

  if (uniqueSuppliers.length === 1) {
    const previewNums = docketNums.slice(0, 2).join(', ');
    const extra = docketNums.length > 2 ? ` +${docketNums.length - 2}` : '';
    return previewNums
      ? `${uniqueSuppliers[0]} (${previewNums}${extra})`
      : `${uniqueSuppliers[0]} (${deliveries.length} Dockets)`;
  }

  if (docketNums.length > 0) {
    const preview = docketNums.slice(0, 3).join(', ');
    const extra = docketNums.length > 3 ? ` +${docketNums.length - 3} more` : '';
    return `Batch: ${preview}${extra}`;
  }

  return `Batch (${deliveries.length} Dockets)`;
}

export const BatchGroupPromptModal: React.FC<BatchGroupPromptModalProps> = ({
  deliveries,
  onGroupCreated,
  onKeepSeparate,
}) => {
  const suggestedName = useMemo(() => buildSuggestedGroupName(deliveries), [deliveries]);
  const [groupName, setGroupName] = useState<string>(suggestedName);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitMode, setSubmitMode] = useState<'group' | 'scan' | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    setGroupName(suggestedName);
    setErrorMessage(null);
    setIsSubmitting(false);
    setSubmitMode(null);
  }, [suggestedName]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting) {
        onKeepSeparate();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isSubmitting, onKeepSeparate]);

  const totalPartsCount = useMemo(
    () => deliveries.reduce((sum, d) => sum + (d.parts?.length || 0), 0),
    [deliveries]
  );

  const handleCreateGroup = async (startScanning: boolean) => {
    const cleanName = groupName.trim();
    if (!cleanName) {
      setErrorMessage('Please enter a name for this docket group.');
      return;
    }
    if (isSubmitting) return;

    setIsSubmitting(true);
    setSubmitMode(startScanning ? 'scan' : 'group');
    setErrorMessage(null);

    try {
      const created = await apiCreateGroup({
        name: cleanName,
        deliveryIds: deliveries.map((d) => d.id),
      });
      onGroupCreated(created, startScanning);
    } catch (err: any) {
      setErrorMessage(
        err?.message || 'Could not create group right now. You can still group these dockets in the Groups tab.'
      );
      setIsSubmitting(false);
      setSubmitMode(null);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="batch-group-prompt-title"
      className="fixed inset-0 z-[80] bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 animate-in fade-in duration-150"
      onClick={() => {
        if (!isSubmitting) onKeepSeparate();
      }}
    >
      <div
        className="w-full max-w-lg rounded-2xl bg-[var(--pt-card,#15182A)] border border-[var(--pt-primary,#A020F0)]/55 shadow-[0_0_50px_var(--pt-glow,rgba(160,32,240,0.3))] text-[var(--pt-text,#FFFFFF)] overflow-hidden flex flex-col max-h-[90dvh] animate-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 bg-[var(--pt-bg-secondary,#101321)] border-b border-[var(--pt-border,#29243D)] flex items-start justify-between gap-3 shrink-0">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[var(--pt-primary,#A020F0)]/15 border border-[var(--pt-primary,#A020F0)]/45 flex items-center justify-center text-[var(--pt-primary-light,#C084FC)] shrink-0">
              <FolderKanban className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <span className="inline-block text-[10px] font-mono font-bold uppercase tracking-wider text-[#00D979]">
                {deliveries.length} Dockets Saved · {totalPartsCount} Parts Total
              </span>
              <h2
                id="batch-group-prompt-title"
                className="text-base font-bold text-white leading-snug mt-0.5"
              >
                Group These {deliveries.length} Invoices as 1 Delivery?
              </h2>
            </div>
          </div>

          <button
            type="button"
            disabled={isSubmitting}
            onClick={onKeepSeparate}
            aria-label="Keep dockets separate"
            className="w-8 h-8 rounded-full bg-[var(--pt-bg,#080B12)] hover:bg-white/10 text-zinc-400 hover:text-white flex items-center justify-center cursor-pointer transition-colors shrink-0 border border-[var(--pt-border,#29243D)] disabled:opacity-40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {/* Brief Explanation of Grouping Functionality */}
          <div className="p-3.5 rounded-xl bg-[#078BFF]/10 border border-[#078BFF]/35 flex items-start gap-2.5">
            <Info className="w-4 h-4 text-[#078BFF] shrink-0 mt-0.5" />
            <div className="text-xs leading-relaxed text-[var(--pt-text-secondary,#A3A8BD)] space-y-1">
              <div className="font-semibold text-white">How 1-Delivery grouping works:</div>
              <p>
                When grouped as 1 delivery, the <strong className="text-white">scanner recognizes parts across all invoices in the delivery</strong> in one continuous session. Each invoice still <strong className="text-white">stays separate</strong> for individual completion progress and PDF reports.
              </p>
            </div>
          </div>

          {/* Uploaded Dockets Preview */}
          <div className="space-y-1.5">
            <div className="text-[10px] font-mono font-semibold uppercase tracking-wider text-[var(--pt-text-secondary,#A3A8BD)] flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-[var(--pt-primary-light,#C084FC)]" />
              <span>Invoices Included ({deliveries.length})</span>
            </div>
            <div className="max-h-40 overflow-y-auto rounded-xl bg-[var(--pt-bg,#080B12)] border border-[var(--pt-border,#29243D)] divide-y divide-[var(--pt-border,#29243D)]">
              {deliveries.map((del) => (
                <div
                  key={del.id}
                  className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <FileText className="w-3.5 h-3.5 text-[var(--pt-primary-light,#C084FC)] shrink-0" />
                    <span className="font-mono font-bold text-white truncate">
                      {del.name ? `${del.name} (#${del.docketNumber})` : del.docketNumber}
                    </span>
                    <span className="text-[var(--pt-text-secondary,#A3A8BD)] truncate">
                      · {del.supplier}
                    </span>
                  </div>
                  <span className="font-mono text-[11px] text-[#00D979] font-semibold shrink-0">
                    {del.parts?.length || 0} parts
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Group Name Input */}
          <div>
            <label
              htmlFor="batch-group-name-input"
              className="block text-[10px] font-mono font-semibold uppercase tracking-wider text-[var(--pt-text-secondary,#A3A8BD)] mb-1.5"
            >
              Delivery Name
            </label>
            <input
              id="batch-group-name-input"
              type="text"
              maxLength={120}
              value={groupName}
              onChange={(e) => {
                setGroupName(e.target.value);
                setErrorMessage(null);
              }}
              placeholder="e.g. Morning Steel Delivery"
              disabled={isSubmitting}
              className="w-full h-10 px-3 rounded-xl bg-[var(--pt-bg,#080B12)] border border-[var(--pt-border,#29243D)] focus:border-[var(--pt-primary,#A020F0)] text-white text-sm font-semibold outline-none transition-colors"
            />
          </div>

          {errorMessage && (
            <div className="p-2.5 rounded-xl bg-[#EF4444]/15 border border-[#EF4444]/45 text-red-200 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-[#EF4444] shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3.5 bg-[var(--pt-bg-secondary,#101321)] border-t border-[var(--pt-border,#29243D)] flex flex-col gap-2 shrink-0">
          <button
            type="button"
            disabled={isSubmitting || !groupName.trim()}
            onClick={() => handleCreateGroup(true)}
            className="w-full h-11 px-4 rounded-xl bg-[#00D979] hover:bg-[#10E88A] disabled:opacity-50 text-[#06150E] font-mono font-extrabold text-xs tracking-wide uppercase flex items-center justify-center gap-2 cursor-pointer transition-colors shadow-sm"
          >
            {isSubmitting && submitMode === 'scan' ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <ScanLine className="w-4 h-4 stroke-[2.5]" />
            )}
            <span>Group as 1 Delivery &amp; Scan</span>
          </button>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={isSubmitting || !groupName.trim()}
              onClick={() => handleCreateGroup(false)}
              className="h-10 px-3 rounded-xl pt-btn-primary disabled:opacity-50 font-mono font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
            >
              {isSubmitting && submitMode === 'group' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Check className="w-3.5 h-3.5 stroke-[2.5]" />
              )}
              <span>Group Only</span>
            </button>

            <button
              type="button"
              disabled={isSubmitting}
              onClick={onKeepSeparate}
              className="h-10 px-3 rounded-xl bg-[var(--pt-bg,#080B12)] hover:bg-white/5 border border-[var(--pt-border,#29243D)] text-[var(--pt-text-secondary,#A3A8BD)] hover:text-white font-mono font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50"
            >
              <X className="w-3.5 h-3.5" />
              <span>Keep Separate</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
