import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Plus,
  Trash2,
  X,
  Eye,
  EyeOff,
  Check,
  ChevronLeft,
  ChevronRight,
  Sparkles,
  FileText,
  RefreshCw,
  GitMerge,
  ShieldAlert,
  Maximize2,
  Search,
  LayoutList,
  Table2,
  ArrowLeft,
  FolderKanban,
  QrCode,
} from 'lucide-react';
import {
  Delivery,
  DeliveryPart,
  DocketAttachment,
  DocketGroup,
  SupplierRuleId,
} from '../types/delivery';
import {
  DEFAULT_PRIMARY_VISION_MODEL,
  ExtractedDocketResult,
  ExtractedDocketItem,
  formatExtractionEngineLabel,
  getPrimaryVisionModelDisplayName,
  isGciExcludedNonPartItem,
} from '../server/docketOcr';
import {
  addDeliveryAuthoritative,
  getStoredDeliveries,
  setActiveDeliveryId,
  saveDocketImages,
  SUPPLIER_RULES,
} from '../utils/storage';
import { apiCreateGroup, getStoredUser } from '../services/palletTrackApi';
import {
  performSmartDocketExtraction,
  PageTextHint,
} from '../utils/offlineOcr';
import { removePendingDocketUpload } from '../utils/offlineDocketQueue';

interface AttachedPage {
  pageNumber: number;
  sourceFileId?: string;
  dataUrl: string;
  name?: string;
  textHint?: PageTextHint;
}

export interface DeliveryCreatedOptions {
  createdGroup?: DocketGroup | null;
  startScanning?: boolean;
  optedOutOfGroup?: boolean;
}

interface DocketOcrReviewModalProps {
  extractedData: ExtractedDocketResult;
  initialSupplierRule?: SupplierRuleId;
  attachedPages?: AttachedPage[];
  pendingQueueId?: string;
  onClose: () => void;
  onDeliveryCreated: (delivery: Delivery | Delivery[], options?: DeliveryCreatedOptions) => void;
}

interface DocketReviewDraft {
  draftId: string;
  docketNumber: string;
  name: string;
  supplierRule: SupplierRuleId;
  supplier: string;
  deliveryDate: string;
  carrier: string;
  palletCount: number;
  orderNumber: string;
  notes: string;
  separationUncertain: boolean;
  separationReason?: string;
  sourcePageNumbers: number[];
  missingRowNumbers: number[];
  validationFlags: string[];
  aiModelUsed?: string;
  fallbackUsed?: boolean;
  extractionEngineLabel?: string;
  items: ExtractedDocketItem[];
}

function buildSuggestedDeliveryGroupName(drafts: DocketReviewDraft[]): string {
  if (drafts.length === 0) return 'Grouped Delivery';
  const uniqueSuppliers = Array.from(
    new Set(drafts.map((d) => (d.supplier || '').trim()).filter(Boolean))
  );
  const docketNums = drafts
    .map((d) => (d.docketNumber || '').trim().toUpperCase())
    .filter(Boolean);

  if (uniqueSuppliers.length === 1) {
    const previewNums = docketNums.slice(0, 2).join(', ');
    const extra = docketNums.length > 2 ? ` +${docketNums.length - 2}` : '';
    return previewNums
      ? `${uniqueSuppliers[0]} Delivery (${previewNums}${extra})`
      : `${uniqueSuppliers[0]} Delivery (${drafts.length} Invoices)`;
  }

  if (docketNums.length > 0) {
    const preview = docketNums.slice(0, 3).join(', ');
    const extra = docketNums.length > 3 ? ` +${docketNums.length - 3} more` : '';
    return `Delivery (${preview}${extra})`;
  }

  return `Delivery (${drafts.length} Invoices)`;
}

function buildInitialDrafts(
  extractedData: ExtractedDocketResult,
  initialSupplierRule: SupplierRuleId,
  attachedPagesCount: number
): DocketReviewDraft[] {
  const sourceList =
    Array.isArray(extractedData.separatedDockets) && extractedData.separatedDockets.length > 0
      ? extractedData.separatedDockets
      : [extractedData];

  return sourceList.map((src, idx) => {
    const rule: SupplierRuleId = /\bgci\b/i.test(src.supplier || '')
      ? 'gci'
      : /\bocr\b/i.test(src.supplier || '')
      ? 'ocr_label'
      : initialSupplierRule;
    const defaultPages =
      Array.isArray(src.sourcePageNumbers) && src.sourcePageNumbers.length > 0
        ? src.sourcePageNumbers
        : attachedPagesCount > 0
        ? Array.from({ length: attachedPagesCount }, (_, i) => i + 1)
        : [1];

    const isGciMissingJobNo = rule === 'gci' && !String(src.docketNumber || '').trim();

    return {
      draftId: `draft_${idx}_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      docketNumber: rule === 'gci' ? (src.docketNumber || '') : (src.docketNumber || `DK-${1001 + idx}`),
      name: String((src as any).name || ''),
      supplierRule: rule,
      supplier:
        src.supplier &&
        src.supplier !== 'Laser Cutting Supplier' &&
        src.supplier !== 'Steel Processing Supplier'
          ? src.supplier
          : SUPPLIER_RULES[rule].name,
      deliveryDate: src.deliveryDate || new Date().toISOString().slice(0, 10),
      carrier: src.carrier || '',
      palletCount: src.palletCount || 1,
      orderNumber: src.orderNumber || '',
      notes: src.notes || '',
      separationUncertain: Boolean(src.separationUncertain) || isGciMissingJobNo,
      separationReason:
        src.separationReason ||
        (isGciMissingJobNo
          ? 'GCI Job No is missing or unreadable — enter the printed Job No into Docket / Ref # manually (Client Order No was not substituted).'
          : undefined),
      sourcePageNumbers: defaultPages,
      missingRowNumbers: Array.isArray(src.missingRowNumbers) ? src.missingRowNumbers : [],
      validationFlags: Array.from(
        new Set(
          [...(src.validationFlags || []), ...(src.validationWarnings || [])]
            .map((w) => String(w || '').trim())
            .filter(Boolean)
        )
      ),
      aiModelUsed: src.aiModelUsed || extractedData.aiModelUsed,
      fallbackUsed:
        typeof src.fallbackUsed === 'boolean' ? src.fallbackUsed : extractedData.fallbackUsed,
      extractionEngineLabel: src.extractionEngineLabel || extractedData.extractionEngineLabel,
      items: (src.items || [])
        .filter((it) => !(rule === 'gci' && isGciExcludedNonPartItem(it.partNumber, it.description)))
        .map((it) => ({
          ...it,
          originalOcrValues: it.originalOcrValues || {
            partNumber: it.partNumber,
            itemNumber: it.itemNumber,
            description: it.description,
            revision: it.rev || it.revision,
            quantity: Math.max(1, it.quantity || 1),
          },
        })),
    };
  });
}

export const DocketOcrReviewModal: React.FC<DocketOcrReviewModalProps> = ({
  extractedData,
  initialSupplierRule = 'laser_central',
  attachedPages = [],
  pendingQueueId,
  onClose,
  onDeliveryCreated,
}) => {
  const [drafts, setDrafts] = useState<DocketReviewDraft[]>(() =>
    buildInitialDrafts(extractedData, initialSupplierRule, attachedPages.length)
  );
  const [activeDraftIdx, setActiveDraftIdx] = useState(0);
  const safeDraftIdx = Math.min(activeDraftIdx, Math.max(0, drafts.length - 1));
  const activeDraft = drafts[safeDraftIdx];

  const [filterMode, setFilterMode] = useState<'all' | 'flagged'>('all');
  const [expandQuantities, setExpandQuantities] = useState(false);

  const [showPhotoViewer, setShowPhotoViewer] = useState(false);
  const [activePhotoIdx, setActivePhotoIdx] = useState(0);
  const [isSaving, setIsSaving] = useState(false);
  const isSavingRef = useRef(false);

  // Automatic 1-Delivery Grouping when multiple invoices are uploaded together
  const [groupIntoOneDelivery, setGroupIntoOneDelivery] = useState<boolean>(true);
  const [hasEditedDeliveryGroupName, setHasEditedDeliveryGroupName] = useState<boolean>(false);
  const [deliveryGroupName, setDeliveryGroupName] = useState<string>(() =>
    buildSuggestedDeliveryGroupName(
      buildInitialDrafts(extractedData, initialSupplierRule, attachedPages.length)
    )
  );

  useEffect(() => {
    if (!hasEditedDeliveryGroupName && drafts.length > 1) {
      setDeliveryGroupName(buildSuggestedDeliveryGroupName(drafts));
    }
  }, [drafts, hasEditedDeliveryGroupName]);

  // Dedicated Full-Viewport Compiled Parts List Preview Window State
  const [showFullListPreview, setShowFullListPreview] = useState(false);
  const [fullPreviewSearch, setFullPreviewSearch] = useState('');
  const [fullPreviewFilter, setFullPreviewFilter] = useState<'all' | 'flagged'>('all');
  const [fullPreviewViewMode, setFullPreviewViewMode] = useState<'cards' | 'table'>(() =>
    typeof window !== 'undefined' && window.innerWidth < 640 ? 'cards' : 'table'
  );
  const [fullPreviewShowPhoto, setFullPreviewShowPhoto] = useState(false);

  useEffect(() => {
    if (!showFullListPreview) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setShowFullListPreview(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showFullListPreview]);

  // Add Part Modal State inside Review Screen
  const [showAddPartForm, setShowAddPartForm] = useState(false);
  const [newPartDraft, setNewPartDraft] = useState({
    itemNumber: '',
    partNumber: '',
    description: '',
    rev: '',
    quantity: '1',
    material: '',
    thickness: '',
    palletNumber: 'Pallet 1',
  });
  const [addPartError, setAddPartError] = useState<string | null>(null);

  // Delete Row Confirmation State
  const [pendingDeleteIdx, setPendingDeleteIdx] = useState<number | null>(null);

  // Re-run OCR State (preserving manual edits)
  const [isRetryingOcr, setIsRetryingOcr] = useState(false);
  const isRetryingRef = useRef(false);
  const [retryOcrStatus, setRetryOcrStatus] = useState<string | null>(null);
  const [retryOcrError, setRetryOcrError] = useState<string | null>(null);
  const [activeExtractionMeta, setActiveExtractionMeta] = useState({
    extractionMethod: extractedData.extractionMethod,
    extractionEngineLabel: extractedData.extractionEngineLabel,
    aiModelUsed: extractedData.aiModelUsed,
    fallbackUsed: extractedData.fallbackUsed,
    geminiFallbackReason: extractedData.geminiFallbackReason,
    processingTimeMs: extractedData.processingTimeMs,
    pagesFromCache: extractedData.pagesFromCache,
    missingRowNumbers: extractedData.missingRowNumbers || [],
    validationFlags: extractedData.validationFlags || [],
  });

  const existingStoredDockets = useMemo(() => {
    const existing = new Set<string>();
    for (const d of getStoredDeliveries()) {
      if (d.docketNumber) existing.add(d.docketNumber.trim().toUpperCase());
    }
    return existing;
  }, []);

  const updateActiveDraft = (updater: (draft: DocketReviewDraft) => DocketReviewDraft) => {
    setDrafts((prev) => prev.map((d, idx) => (idx === safeDraftIdx ? updater(d) : d)));
  };

  const getActorLabel = () => {
    const u = getStoredUser();
    return u ? `${u.employeeName} (${u.employeeCode})` : 'Workshop Operator';
  };

  const handleSelectSupplierRule = (ruleId: SupplierRuleId) => {
    updateActiveDraft((d) => ({
      ...d,
      supplierRule: ruleId,
      supplier: SUPPLIER_RULES[ruleId].name,
      items:
        ruleId === 'gci'
          ? d.items.filter((it) => !isGciExcludedNonPartItem(it.partNumber, it.description))
          : d.items,
    }));
  };

  const handleItemChange = (index: number, field: keyof ExtractedDocketItem, value: any) => {
    const actor = getActorLabel();
    const now = new Date().toISOString();
    updateActiveDraft((d) => {
      const next = [...d.items];
      const current = next[index];
      const origOcr = current.originalOcrValues || {
        partNumber: current.partNumber,
        itemNumber: current.itemNumber,
        description: current.description,
        revision: current.rev,
        quantity: Math.max(1, current.quantity || 1),
      };
      next[index] = {
        ...current,
        [field]: value,
        manuallyEdited: true,
        lastEditedBy: actor,
        lastEditedAt: now,
        originalOcrValues: origOcr,
      };
      if (field === 'partNumber' || field === 'itemNumber') {
        next[index].confidence = 'high';
      }
      return { ...d, items: next };
    });
  };

  const handleOpenAddPartModal = () => {
    setAddPartError(null);
    const maxItemNo = activeDraft.items.reduce((max, it, idx) => {
      const parsed = parseInt(String(it.itemNumber || '').replace(/\D+/g, ''), 10);
      return Number.isNaN(parsed) ? Math.max(max, idx + 1) : Math.max(max, parsed);
    }, 0);
    setNewPartDraft({
      itemNumber: String(maxItemNo + 1),
      partNumber: '',
      description: '',
      rev: '',
      quantity: '1',
      material: '',
      thickness: '',
      palletNumber: 'Pallet 1',
    });
    setShowAddPartForm(true);
  };

  const handleConfirmAddPart = (e: React.FormEvent, keepOpenForAnother = false) => {
    e.preventDefault();
    setAddPartError(null);

    const cleanPartNo = newPartDraft.partNumber.trim().toUpperCase();
    if (!cleanPartNo) {
      setAddPartError('Part Number is required.');
      return;
    }

    const parsedQty = parseInt(newPartDraft.quantity, 10);
    if (Number.isNaN(parsedQty) || parsedQty < 1) {
      setAddPartError('Quantity is required and must be at least 1.');
      return;
    }

    const actor = getActorLabel();
    const now = new Date().toISOString();
    const cleanItemNo =
      newPartDraft.itemNumber.trim() || String(activeDraft.items.length + 1);

    const newItem: ExtractedDocketItem = {
      partNumber: cleanPartNo,
      itemNumber: cleanItemNo,
      description: newPartDraft.description.trim() || `Part ${cleanPartNo}`,
      rev: newPartDraft.rev.trim() || undefined,
      material: newPartDraft.material.trim() || undefined,
      thickness: newPartDraft.thickness.trim() || undefined,
      dimensions: '',
      quantity: parsedQty,
      palletNumber: newPartDraft.palletNumber.trim() || 'Pallet 1',
      confidence: 'high',
      manuallyEdited: true,
      lastEditedBy: actor,
      lastEditedAt: now,
    };

    const nextLen = activeDraft.items.length + 1;
    updateActiveDraft((d) => ({ ...d, items: [...d.items, newItem] }));

    if (keepOpenForAnother) {
      const nextNo = parseInt(cleanItemNo.replace(/\D+/g, ''), 10);
      setNewPartDraft({
        itemNumber: Number.isNaN(nextNo) ? String(nextLen + 1) : String(nextNo + 1),
        partNumber: '',
        description: '',
        rev: '',
        quantity: '1',
        material: newPartDraft.material,
        thickness: newPartDraft.thickness,
        palletNumber: newPartDraft.palletNumber,
      });
    } else {
      setShowAddPartForm(false);
    }
  };

  const handleConfirmRemoveItem = () => {
    if (pendingDeleteIdx === null) return;
    const removeIdx = pendingDeleteIdx;
    updateActiveDraft((d) => ({
      ...d,
      items: d.items.filter((_, i) => i !== removeIdx),
    }));
    setPendingDeleteIdx(null);
  };

  const handleMergeWithPreviousDraft = () => {
    if (safeDraftIdx <= 0) return;
    setDrafts((prev) => {
      const current = prev[safeDraftIdx];
      const previous = prev[safeDraftIdx - 1];
      if (!current || !previous) return prev;
      const mergedPages = Array.from(
        new Set([...previous.sourcePageNumbers, ...current.sourcePageNumbers])
      ).sort((a, b) => a - b);
      const merged: DocketReviewDraft = {
        ...previous,
        name: previous.name || current.name,
        sourcePageNumbers: mergedPages,
        missingRowNumbers: Array.from(
          new Set([...previous.missingRowNumbers, ...current.missingRowNumbers])
        ).sort((a, b) => a - b),
        validationFlags: Array.from(
          new Set([...previous.validationFlags, ...current.validationFlags])
        ),
        items: [...previous.items, ...current.items],
        palletCount: Math.max(previous.palletCount, current.palletCount),
        separationUncertain: false,
        separationReason: undefined,
      };
      const next = prev.filter((_, idx) => idx !== safeDraftIdx);
      next[safeDraftIdx - 1] = merged;
      return next;
    });
    setActiveDraftIdx(Math.max(0, safeDraftIdx - 1));
  };

  const handleRemoveDraft = (idxToRemove: number) => {
    if (drafts.length <= 1) return;
    setDrafts((prev) => prev.filter((_, i) => i !== idxToRemove));
    setActiveDraftIdx((prevIdx) => Math.max(0, Math.min(prevIdx, drafts.length - 2)));
  };

  const handleRerunOcrPreservingManualEdits = async () => {
    if (attachedPages.length === 0 || isRetryingOcr || isRetryingRef.current) return;
    isRetryingRef.current = true;
    setIsRetryingOcr(true);
    setRetryOcrError(null);
    setRetryOcrStatus(
      `Re-running ${getPrimaryVisionModelDisplayName()} extraction while preserving your manual edits...`
    );

    try {
      const imagesToProcess = attachedPages.map((p) => p.dataUrl);
      const pageTextHints = attachedPages.map((p) => p.textHint || {});
      const sourceFileIds = attachedPages.map((p) => p.sourceFileId || `p_${p.pageNumber}`);
      const output = await performSmartDocketExtraction(
        imagesToProcess,
        (update) => {
          setRetryOcrStatus(update.statusText);
        },
        false,
        pageTextHints,
        {
          supplierHint: activeDraft.supplierRule,
          sourceFileIds,
          forceGemini: true,
        }
      );

      // Preserve any manual rows in current single active view if single-docket, else refresh drafts cleanly
      const rebuilt = buildInitialDrafts(
        output.extractedData,
        activeDraft.supplierRule,
        attachedPages.length
      );

      if (rebuilt.length === 1 && drafts.length === 1) {
        const freshItems = rebuilt[0].items;
        const manualRows = activeDraft.items.filter((it) => it.manuallyEdited);
        const manualByItemNo = new Map<string, ExtractedDocketItem>();
        const extraManualRows: ExtractedDocketItem[] = [];

        for (const m of manualRows) {
          const key = String(m.itemNumber || '').trim();
          if (key && !manualByItemNo.has(key)) {
            manualByItemNo.set(key, m);
          } else {
            extraManualRows.push(m);
          }
        }

        const merged: ExtractedDocketItem[] = freshItems.map((fresh) => {
          const key = String(fresh.itemNumber || '').trim();
          if (key && manualByItemNo.has(key)) {
            const preserved = manualByItemNo.get(key)!;
            manualByItemNo.delete(key);
            return preserved;
          }
          return fresh;
        });
        for (const remaining of manualByItemNo.values()) merged.push(remaining);
        for (const extra of extraManualRows) merged.push(extra);
        rebuilt[0].items = merged;
        if (activeDraft.name.trim()) {
          rebuilt[0].name = activeDraft.name;
        }
      }

      setDrafts(rebuilt);
      setActiveDraftIdx(0);
      setActiveExtractionMeta({
        extractionMethod: output.extractedData.extractionMethod,
        extractionEngineLabel: output.extractedData.extractionEngineLabel,
        aiModelUsed: output.extractedData.aiModelUsed,
        fallbackUsed: output.extractedData.fallbackUsed,
        geminiFallbackReason: output.extractedData.geminiFallbackReason,
        processingTimeMs: output.extractedData.processingTimeMs,
        pagesFromCache: output.extractedData.pagesFromCache,
        missingRowNumbers: output.extractedData.missingRowNumbers || [],
        validationFlags: output.extractedData.validationFlags || [],
      });
      setRetryOcrStatus(null);
    } catch (err: any) {
      setRetryOcrError(
        err?.message ||
          'Docket OCR retry failed. Your existing parts and manual edits are preserved.'
      );
      setRetryOcrStatus(null);
    } finally {
      isRetryingRef.current = false;
      setIsRetryingOcr(false);
    }
  };

  const items = activeDraft.items;
  const totalExpandedParts = items.reduce((acc, it) => acc + Math.max(1, it.quantity || 1), 0);
  const lowConfidenceCount = items.filter((i) => i.confidence === 'low').length;
  const manuallyEditedCount = items.filter((i) => i.manuallyEdited).length;

  const filteredItems = items.filter((it) => {
    if (filterMode === 'flagged') return it.confidence === 'low';
    return true;
  });

  const fullPreviewItems = useMemo(() => {
    const q = fullPreviewSearch.trim().toLowerCase();
    const strippedQ = q.replace(/[^a-z0-9]/g, '');
    const tokens = q
      .split(/\s+/)
      .filter(Boolean)
      .filter((t) => /[a-z0-9]/i.test(t));

    return items
      .map((item, originalIdx) => ({ item, originalIdx }))
      .filter(({ item }) => {
        if (fullPreviewFilter === 'flagged' && item.confidence !== 'low') return false;
        if (!q) return true;

        const pNum = String(item.partNumber || '').toLowerCase();
        const rev = String(item.rev || item.revision || '').toLowerCase();
        const combinedPart = rev ? `${pNum}-${rev}` : pNum;
        const strippedPart = pNum.replace(/[^a-z0-9]/g, '');
        const strippedCombined = combinedPart.replace(/[^a-z0-9]/g, '');

        if (
          strippedQ &&
          (strippedPart.includes(strippedQ) ||
            strippedCombined.includes(strippedQ) ||
            (tokens.length <= 1 && strippedPart.length >= 4 && strippedQ.includes(strippedPart)))
        ) {
          return true;
        }

        const haystack = [
          item.itemNumber,
          item.partNumber,
          combinedPart,
          item.description,
          item.rev || item.revision,
          item.material,
          item.thickness,
          item.dimensions || item.weight,
          item.palletNumber,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();

        if (haystack.includes(q)) return true;
        if (tokens.length > 0) {
          return tokens.every((tok) => {
            if (haystack.includes(tok)) return true;
            const st = tok.replace(/[^a-z0-9]/g, '');
            return Boolean(st && (strippedPart.includes(st) || strippedCombined.includes(st)));
          });
        }
        return false;
      });
  }, [items, fullPreviewSearch, fullPreviewFilter]);

  const duplicateInBatchSet = useMemo(() => {
    const counts = new Map<string, number>();
    for (const d of drafts) {
      const key = d.docketNumber.trim().toUpperCase();
      if (key) counts.set(key, (counts.get(key) || 0) + 1);
    }
    const dups = new Set<string>();
    for (const [k, c] of counts.entries()) {
      if (c > 1) dups.add(k);
    }
    return dups;
  }, [drafts]);

  const activeDocketKey = activeDraft.docketNumber.trim().toUpperCase();
  const isDuplicateExisting = existingStoredDockets.has(activeDocketKey);
  const isDuplicateInBatch = duplicateInBatchSet.has(activeDocketKey);

  const handleConfirmImport = async (startScanning = false) => {
    if (isSaving || isSavingRef.current) return;
    setRetryOcrError(null);

    // Validate all separated dockets before committing any
    const seenBatchDockets = new Set<string>();
    for (let dIdx = 0; dIdx < drafts.length; dIdx++) {
      const draft = drafts[dIdx];
      const cleanDk = draft.docketNumber.trim().toUpperCase();
      if (!cleanDk) {
        setActiveDraftIdx(dIdx);
        setRetryOcrError(`Docket ${dIdx + 1} is missing a Docket Number.`);
        return;
      }
      if (existingStoredDockets.has(cleanDk)) {
        setActiveDraftIdx(dIdx);
        setRetryOcrError(
          `Duplicate Docket # "${cleanDk}": This docket already exists in PalletTick. Rename or delete the duplicate before saving.`
        );
        return;
      }
      if (seenBatchDockets.has(cleanDk)) {
        setActiveDraftIdx(dIdx);
        setRetryOcrError(
          `Duplicate Docket # "${cleanDk}" across uploaded tabs. Separate dockets must have unique docket numbers (or click "Merge with Previous" if they are pages of the same docket).`
        );
        return;
      }
      seenBatchDockets.add(cleanDk);

      if (draft.items.length === 0) {
        setActiveDraftIdx(dIdx);
        setRetryOcrError(`Docket "${cleanDk}" has 0 parts. Add at least one part or remove the empty tab.`);
        return;
      }
      for (let i = 0; i < draft.items.length; i++) {
        if (!String(draft.items[i].partNumber || '').trim()) {
          setActiveDraftIdx(dIdx);
          setRetryOcrError(
            `Docket "${cleanDk}", Row ${i + 1} is missing a Part Number.`
          );
          return;
        }
      }
    }

    isSavingRef.current = true;
    setIsSaving(true);
    const createdDeliveries: Delivery[] = [];
    try {
      for (let dIdx = 0; dIdx < drafts.length; dIdx++) {
        const draft = drafts[dIdx];
        const deliveryId = `del_${Date.now()}_${dIdx}_${Math.random().toString(36).slice(2, 6)}`;
        const finalParts: DeliveryPart[] = [];
        let lineIdx = 1;

        draft.items.forEach((it, rowIdx) => {
          if (draft.supplierRule === 'gci' && isGciExcludedNonPartItem(it.partNumber, it.description)) {
            return;
          }
          const qty = expandQuantities ? Math.max(1, it.quantity || 1) : 1;
          const isMultiple = qty > 1;
          const cleanDocketNo =
            it.itemNumber.trim().replace(/^(?:ITM|LINE|POS|NO\.?)\s*[-:]?\s*0*/i, '') ||
            String(rowIdx + 1);

          for (let q = 1; q <= qty; q++) {
            finalParts.push({
              id: `part_${deliveryId}_${lineIdx}`,
              docketLineIndex: rowIdx + 1,
              partNumber: it.partNumber.trim().toUpperCase(),
              itemNumber: cleanDocketNo.toUpperCase(),
              description: isMultiple
                ? `${it.description} (Piece ${q} of ${qty})`
                : it.description,
              revision: it.rev?.trim() || it.revision?.trim() || undefined,
              material: it.material?.trim() || undefined,
              thickness: it.thickness?.trim() || undefined,
              dimensions: it.dimensions?.trim() || undefined,
              weight: it.weight?.trim() || undefined,
              quantity: expandQuantities ? 1 : Math.max(1, it.quantity || 1),
              palletNumber: it.palletNumber || `Pallet 1`,
              status: 'outstanding',
              ocrConfidence: it.confidence,
              flaggedForReview: it.confidence === 'low',
              notes: it.notes,
              manuallyEdited: Boolean(it.manuallyEdited),
              lastEditedBy: it.lastEditedBy,
              lastEditedAt: it.lastEditedAt,
              originalOcrValues: it.originalOcrValues || {
                partNumber: it.partNumber.trim().toUpperCase(),
                itemNumber: cleanDocketNo.toUpperCase(),
                description: it.description,
                revision: it.rev?.trim() || undefined,
                quantity: expandQuantities ? 1 : Math.max(1, it.quantity || 1),
              },
            });
            lineIdx++;
          }
        });

        const pageSet = new Set(draft.sourcePageNumbers);
        const draftPages = attachedPages.filter((p) => pageSet.has(p.pageNumber));
        const pagesForDocket = draftPages.length > 0 ? draftPages : attachedPages;

        const attachments: DocketAttachment[] = pagesForDocket.map((p, idx) => ({
          id: `att_${deliveryId}_${idx + 1}`,
          name: p.name || `docket_${draft.docketNumber}_p${p.pageNumber}.jpg`,
          uploadedAt: new Date().toISOString(),
          dataUrl: p.dataUrl,
        }));

        const isAutoGroupedBatch = drafts.length > 1 && groupIntoOneDelivery;
        const newDelivery: Delivery = {
          id: deliveryId,
          docketNumber: draft.docketNumber.trim().toUpperCase(),
          name: isAutoGroupedBatch ? undefined : draft.name.trim().slice(0, 120) || undefined,
          supplier: draft.supplier.trim() || SUPPLIER_RULES[draft.supplierRule].name,
          supplierProfile: draft.supplierRule,
          deliveryDate: draft.deliveryDate,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          carrier: draft.carrier.trim() || undefined,
          orderNumber: draft.orderNumber.trim() || undefined,
          palletCount: draft.palletCount,
          notes: draft.notes.trim() || undefined,
          needsReview: draft.separationUncertain,
          separationReason: draft.separationReason,
          status: 'receiving',
          docketAttachments: attachments,
          parts: finalParts,
          unexpectedParts: [],
          scanHistory: [],
        };

        const persisted = await addDeliveryAuthoritative(newDelivery);
        if (pagesForDocket.length > 0) {
          await saveDocketImages(persisted.id, pagesForDocket);
        }
        createdDeliveries.push(persisted);
      }

      if (createdDeliveries.length > 0) {
        if (pendingQueueId) {
          await removePendingDocketUpload(pendingQueueId).catch(() => {});
        }
        setActiveDeliveryId(createdDeliveries[0].id);

        let createdGroup: DocketGroup | null = null;
        if (createdDeliveries.length > 1 && groupIntoOneDelivery) {
          const cleanGroupName =
            deliveryGroupName.trim() || buildSuggestedDeliveryGroupName(drafts);
          try {
            createdGroup = await apiCreateGroup({
              name: cleanGroupName,
              deliveryIds: createdDeliveries.map((d) => d.id),
            });
          } catch {
            // Fall back cleanly if offline/transient network error — dockets are safely saved
            createdGroup = null;
          }
        }

        onDeliveryCreated(
          createdDeliveries.length === 1 ? createdDeliveries[0] : createdDeliveries,
          {
            createdGroup,
            startScanning: Boolean(startScanning && createdGroup),
            optedOutOfGroup: createdDeliveries.length > 1 && !groupIntoOneDelivery,
          }
        );
      }
      onClose();
    } catch (err: any) {
      setRetryOcrError(
        err?.message || 'Failed to save one or more separated dockets. Please check docket numbers.'
      );
    } finally {
      isSavingRef.current = false;
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-0 sm:p-4">
      <div className="pt-themed-modal w-full max-w-6xl h-[100dvh] sm:h-[92vh] bg-[var(--pt-bg-secondary,#101321)] sm:border border-[var(--pt-border,#29243D)] sm:rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 py-3 border-b border-[#E4E3DE] bg-white flex items-center justify-between gap-3 shrink-0">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="font-bold text-sm text-[#18181B]">
                {drafts.length > 1
                  ? `Separated Delivery Dockets (${drafts.length} Independent Dockets Detected)`
                  : `Compiled Docket Parts List (${items.length} Part Rows · ${totalExpandedParts} Total Quantities)`}
              </h3>
              {(() => {
                const displayModel =
                  activeDraft.aiModelUsed ||
                  activeExtractionMeta.aiModelUsed ||
                  DEFAULT_PRIMARY_VISION_MODEL;
                const displayFallback = Boolean(
                  activeDraft.fallbackUsed ?? activeExtractionMeta.fallbackUsed
                );
                const displayLabel =
                  activeDraft.extractionEngineLabel ||
                  activeExtractionMeta.extractionEngineLabel ||
                  formatExtractionEngineLabel(displayModel, displayFallback);
                return (
                  <span
                    className={`font-mono text-[10px] font-semibold px-2 py-0.5 rounded-[3px] inline-flex items-center gap-1 border ${
                      displayFallback
                        ? 'text-amber-800 bg-amber-50 border-amber-300'
                        : 'text-[#059669] bg-emerald-50 border-emerald-200/80'
                    }`}
                  >
                    <Sparkles
                      className={`w-2.5 h-2.5 ${
                        displayFallback ? 'text-amber-600' : 'text-[#059669]'
                      }`}
                    />
                    <span>{displayLabel}</span>
                  </span>
                );
              })()}
              {manuallyEditedCount > 0 && (
                <span className="font-mono text-[10px] font-semibold text-blue-700 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded-[3px]">
                  {manuallyEditedCount} Edited
                </span>
              )}
            </div>
            <p className="text-[11px] text-zinc-500 mt-0.5">
              {drafts.length > 1
                ? groupIntoOneDelivery
                  ? `All ${drafts.length} invoices will group into 1 delivery so scanning works across the whole delivery, while each invoice keeps its own docket # & PDF.`
                  : 'Grouping is off — each invoice will save as an independent docket.'
                : 'Each distinct docket number creates an independent delivery docket record. Review parts and metadata before saving.'}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setFullPreviewSearch('');
                setFullPreviewFilter(filterMode);
                setFullPreviewShowPhoto(false);
                setShowFullListPreview(true);
              }}
              className="h-7 px-2.5 rounded-[4px] text-xs font-semibold bg-[#18181B] hover:bg-zinc-800 text-white inline-flex items-center gap-1.5 cursor-pointer shadow-2xs"
              title="Open the entire compiled parts list in its own full-screen preview window"
            >
              <Maximize2 className="w-3.5 h-3.5" />
              <span>Preview Full List</span>
            </button>
            {attachedPages.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={handleRerunOcrPreservingManualEdits}
                  disabled={isRetryingOcr}
                  className="h-7 px-2.5 rounded-[4px] text-xs font-medium bg-emerald-50 border border-emerald-200 text-[#059669] hover:bg-emerald-100 disabled:opacity-50 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className={`w-3 h-3 ${isRetryingOcr ? 'animate-spin' : ''}`} />
                  <span className="hidden sm:inline">Re-run Gemini OCR</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowPhotoViewer(!showPhotoViewer)}
                  className={`h-7 px-2.5 rounded-[4px] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                    showPhotoViewer
                      ? 'bg-[#18181B] text-white'
                      : 'bg-white border border-[#E4E3DE] text-zinc-700 hover:bg-zinc-50'
                  }`}
                >
                  {showPhotoViewer ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  <span className="hidden sm:inline">{showPhotoViewer ? 'Hide docket' : 'View docket'}</span>
                </button>
              </>
            )}
            <button onClick={onClose} className="p-1 text-zinc-400 hover:text-[#18181B] cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Separated Dockets Tab Strip */}
        {drafts.length > 1 && (
          <div className="px-4 py-2 bg-[#F6F5F2] border-b border-[#E4E3DE] flex items-center justify-between gap-2 overflow-x-auto shrink-0">
            <div className="flex items-center gap-1.5">
              {drafts.map((d, idx) => {
                const isActive = idx === safeDraftIdx;
                const dKey = d.docketNumber.trim().toUpperCase();
                const hasIssue =
                  d.separationUncertain ||
                  existingStoredDockets.has(dKey) ||
                  duplicateInBatchSet.has(dKey);
                return (
                  <button
                    key={d.draftId}
                    type="button"
                    onClick={() => {
                      setActiveDraftIdx(idx);
                      if (d.sourcePageNumbers[0]) {
                        setActivePhotoIdx(Math.max(0, d.sourcePageNumbers[0] - 1));
                      }
                    }}
                    className={`px-2.5 py-1 rounded-[4px] text-xs font-mono font-bold flex items-center gap-1.5 border cursor-pointer transition-colors whitespace-nowrap ${
                      isActive
                        ? 'bg-[#18181B] text-white border-[#18181B]'
                        : 'bg-white text-zinc-700 border-[#E4E3DE] hover:border-zinc-400'
                    }`}
                  >
                    <FileText className="w-3 h-3" />
                    <span>
                      {d.name.trim()
                        ? `${d.name.trim()} (${d.docketNumber || `Docket ${idx + 1}`})`
                        : d.docketNumber || `Docket ${idx + 1}`}
                    </span>
                    <span className="text-[10px] opacity-75">
                      ({d.items.length} parts · P{d.sourcePageNumbers.join(',')})
                    </span>
                    {hasIssue && <AlertTriangle className="w-3 h-3 text-amber-500" />}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {safeDraftIdx > 0 && (
                <button
                  type="button"
                  onClick={handleMergeWithPreviousDraft}
                  className="px-2 py-1 rounded-[4px] bg-white border border-amber-300 text-amber-800 hover:bg-amber-50 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                  title="Combine these pages with the previous docket if they actually belong to the same docket"
                >
                  <GitMerge className="w-3 h-3" />
                  <span>Merge with Prev</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => handleRemoveDraft(safeDraftIdx)}
                className="px-2 py-1 rounded-[4px] bg-white border border-red-200 text-red-600 hover:bg-red-50 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
                <span>Drop Tab</span>
              </button>
            </div>
          </div>
        )}

        {/* Automatic 1-Delivery Grouping Bar when multiple invoices are detected */}
        {drafts.length > 1 && (
          <div className="px-4 py-2.5 bg-emerald-50/70 border-b border-emerald-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shrink-0">
            <div className="flex items-start gap-2.5 min-w-0">
              <input
                id="group-into-one-delivery-toggle"
                type="checkbox"
                checked={groupIntoOneDelivery}
                onChange={(e) => setGroupIntoOneDelivery(e.target.checked)}
                className="mt-0.5 w-4 h-4 accent-[#059669] rounded cursor-pointer shrink-0"
              />
              <label
                htmlFor="group-into-one-delivery-toggle"
                className="text-xs text-[#18181B] cursor-pointer leading-snug"
              >
                <span className="font-bold inline-flex items-center gap-1.5">
                  <FolderKanban className="w-3.5 h-3.5 text-[#059669] shrink-0" />
                  <span>Group all {drafts.length} invoices as 1 Delivery</span>
                </span>
                <span className="block text-[11px] text-zinc-600 mt-0.5">
                  Scanner works across all {drafts.length} invoices together. Name the group here — individual invoices can be named later in the Groups tab.
                </span>
              </label>
            </div>

            {groupIntoOneDelivery && (
              <div className="flex items-center gap-2 sm:w-80 shrink-0">
                <label
                  htmlFor="review-delivery-group-name"
                  className="text-[10px] font-mono uppercase text-zinc-600 font-semibold whitespace-nowrap shrink-0"
                >
                  Group Name
                </label>
                <div className="relative w-full">
                  <input
                    id="review-delivery-group-name"
                    type="text"
                    maxLength={120}
                    value={deliveryGroupName}
                    onFocus={(e) => e.currentTarget.select()}
                    onChange={(e) => {
                      setHasEditedDeliveryGroupName(true);
                      setDeliveryGroupName(e.target.value);
                    }}
                    placeholder={buildSuggestedDeliveryGroupName(drafts)}
                    className="w-full h-8 px-2.5 pr-7 text-xs font-semibold bg-white border border-emerald-300 focus:border-[#059669] rounded-[4px] text-[#18181B] outline-none"
                  />
                  {deliveryGroupName && (
                    <button
                      type="button"
                      onClick={() => {
                        setHasEditedDeliveryGroupName(true);
                        setDeliveryGroupName('');
                      }}
                      title="Clear group name"
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-700 p-0.5 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Uncertain Separation / Duplicate Warning Banners */}
        {activeDraft.separationUncertain && (
          <div className="px-4 py-2 bg-amber-50 border-b border-amber-200 text-xs text-amber-900 flex flex-wrap items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0" />
              <span>
                <strong>Needs Review:</strong>{' '}
                {activeDraft.separationReason ||
                  'Page boundaries or docket number could not be separated with 100% certainty. Confirm docket number before saving.'}
              </span>
            </div>
            <button
              type="button"
              onClick={() =>
                updateActiveDraft((d) => ({
                  ...d,
                  separationUncertain: false,
                  separationReason: undefined,
                }))
              }
              className="px-2.5 py-1 rounded bg-amber-600 hover:bg-amber-700 text-white font-semibold text-[11px] cursor-pointer"
            >
              Mark Verified
            </button>
          </div>
        )}

        {(isDuplicateExisting || isDuplicateInBatch) && (
          <div className="px-4 py-2 bg-red-50 border-b border-red-200 text-xs text-red-700 flex items-center gap-2 shrink-0">
            <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
            <span>
              <strong>Duplicate Docket Number:</strong>{' '}
              {isDuplicateExisting
                ? `Docket "${activeDocketKey}" already exists in PalletTick. Rename the docket number or cancel to avoid duplicate docket creation.`
                : `Another separated tab already uses Docket "${activeDocketKey}". Use unique docket numbers or click "Merge with Prev".`}
            </span>
          </div>
        )}

        {(() => {
          const draftMissing =
            activeDraft.missingRowNumbers.length > 0
              ? activeDraft.missingRowNumbers
              : drafts.length === 1
              ? activeExtractionMeta.missingRowNumbers
              : [];
          const draftFlags =
            activeDraft.validationFlags.length > 0
              ? activeDraft.validationFlags
              : drafts.length === 1
              ? activeExtractionMeta.validationFlags
              : [];
          if (draftMissing.length === 0 && draftFlags.length === 0) return null;
          return (
            <div className="px-4 py-2 bg-amber-50 border-b border-amber-200 text-xs text-amber-900 flex items-center gap-2 shrink-0">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>
                <strong>Validation Notice:</strong>{' '}
                {draftFlags.length > 0
                  ? draftFlags.join(' · ')
                  : `Check row numbers ${draftMissing.join(', ')}`}
              </span>
            </div>
          );
        })()}

        {/* Status / Error Banners */}
        {retryOcrStatus && (
          <div className="px-4 py-2 bg-amber-50 border-b border-amber-200 text-xs text-amber-900 flex items-center gap-2 shrink-0">
            <RefreshCw className="w-3.5 h-3.5 animate-spin text-amber-600 shrink-0" />
            <span className="font-semibold">{retryOcrStatus}</span>
          </div>
        )}
        {retryOcrError && (
          <div className="px-4 py-2 bg-red-50 border-b border-red-200 text-xs text-red-700 flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-3.5 h-3.5 text-red-600 shrink-0" />
              <span>{retryOcrError}</span>
            </div>
            <button
              type="button"
              onClick={() => setRetryOcrError(null)}
              className="text-red-500 hover:text-red-800 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Delete Row Confirmation Banner */}
        {pendingDeleteIdx !== null && items[pendingDeleteIdx] && (
          <div className="px-4 py-2.5 bg-red-600 text-white flex flex-wrap items-center justify-between gap-3 text-xs shrink-0">
            <div className="flex items-center gap-2">
              <Trash2 className="w-4 h-4 shrink-0" />
              <span>
                Confirm delete part row <strong>No. {items[pendingDeleteIdx].itemNumber}</strong> —{' '}
                <strong className="font-mono">{items[pendingDeleteIdx].partNumber}</strong>?
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPendingDeleteIdx(null)}
                className="h-7 px-2.5 rounded bg-white/15 hover:bg-white/25 text-white font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmRemoveItem}
                className="h-7 px-3 rounded bg-white text-red-700 font-bold cursor-pointer"
              >
                Confirm Delete
              </button>
            </div>
          </div>
        )}

        {/* Content Area */}
        <div className="flex-1 flex overflow-hidden">
          <div className="flex-1 flex flex-col overflow-y-auto">
            {/* Header Metadata Form */}
            <div className="p-3.5 bg-white border-b border-[#E4E3DE] space-y-2.5 text-xs">
              <div
                className={`grid grid-cols-2 ${
                  drafts.length > 1 && groupIntoOneDelivery ? 'sm:grid-cols-5' : 'sm:grid-cols-6'
                } gap-2.5`}
              >
                {!(drafts.length > 1 && groupIntoOneDelivery) && (
                  <div>
                    <label className="text-[10px] font-mono uppercase text-zinc-400 block mb-1">
                      Docket Name (Optional)
                    </label>
                    <input
                      type="text"
                      maxLength={120}
                      value={activeDraft.name}
                      onChange={(e) =>
                        updateActiveDraft((d) => ({ ...d, name: e.target.value }))
                      }
                      placeholder="e.g. Frame Pack 1"
                      className="w-full h-8 px-2.5 text-xs font-medium bg-white border border-[#E4E3DE] focus:border-zinc-500 rounded-[3px] text-[#18181B] outline-none"
                    />
                  </div>
                )}

                <div>
                  <label className="text-[10px] font-mono uppercase text-zinc-400 block mb-1">
                    Docket / Ref #
                  </label>
                  <input
                    type="text"
                    value={activeDraft.docketNumber}
                    placeholder={activeDraft.supplierRule === 'gci' ? 'Enter GCI Job No' : undefined}
                    onChange={(e) =>
                      updateActiveDraft((d) => ({ ...d, docketNumber: e.target.value }))
                    }
                    className={`w-full h-8 px-2.5 font-mono text-xs font-bold bg-white border rounded-[3px] text-[#18181B] uppercase outline-none ${
                      isDuplicateExisting || isDuplicateInBatch
                        ? 'border-red-500 focus:border-red-600'
                        : !activeDraft.docketNumber.trim()
                        ? 'border-amber-500 focus:border-amber-600'
                        : 'border-[#E4E3DE] focus:border-zinc-500'
                    }`}
                  />
                </div>

                <div>
                  <label className="text-[10px] font-mono uppercase text-zinc-400 block mb-1">
                    Supplier
                  </label>
                  <select
                    value={activeDraft.supplierRule}
                    onChange={(e) =>
                      handleSelectSupplierRule(e.target.value as SupplierRuleId)
                    }
                    className="w-full h-8 px-2.5 text-xs font-semibold bg-white border border-[#E4E3DE] focus:border-zinc-500 rounded-[3px] text-[#18181B] outline-none cursor-pointer"
                  >
                    <option value="laser_central">Laser Central</option>
                    <option value="gci">GCI</option>
                    <option value="ocr_label">OCR Label Scanner</option>
                  </select>
                </div>

                <div>
                  <label className="text-[10px] font-mono uppercase text-zinc-400 block mb-1">
                    PO / Order #
                  </label>
                  <input
                    type="text"
                    value={activeDraft.orderNumber}
                    onChange={(e) =>
                      updateActiveDraft((d) => ({ ...d, orderNumber: e.target.value }))
                    }
                    placeholder="Optional"
                    className="w-full h-8 px-2.5 font-mono text-xs bg-white border border-[#E4E3DE] focus:border-zinc-500 rounded-[3px] text-[#18181B] uppercase outline-none"
                  />
                </div>

                <div>
                  <label className="text-[10px] font-mono uppercase text-zinc-400 block mb-1">
                    Delivery Date
                  </label>
                  <input
                    type="date"
                    value={activeDraft.deliveryDate}
                    onChange={(e) =>
                      updateActiveDraft((d) => ({ ...d, deliveryDate: e.target.value }))
                    }
                    className="w-full h-8 px-2.5 text-xs bg-white border border-[#E4E3DE] focus:border-zinc-500 rounded-[3px] text-[#18181B] outline-none"
                  />
                </div>

                <div>
                  <label className="text-[10px] font-mono uppercase text-zinc-400 block mb-1">
                    Pallets / Packs
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="50"
                    value={activeDraft.palletCount}
                    onChange={(e) =>
                      updateActiveDraft((d) => ({
                        ...d,
                        palletCount: Math.max(1, parseInt(e.target.value, 10) || 1),
                      }))
                    }
                    className="w-full h-8 px-2.5 text-xs font-mono bg-white border border-[#E4E3DE] focus:border-zinc-500 rounded-[3px] text-[#18181B] outline-none"
                  />
                </div>
              </div>
            </div>

            {/* Table Controls & Filter Bar */}
            <div className="px-4 py-2 bg-[#F6F5F2] border-b border-[#E4E3DE] flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setFilterMode('all')}
                  className={`px-2.5 py-1 rounded-[3px] font-medium cursor-pointer ${
                    filterMode === 'all'
                      ? 'bg-[#18181B] text-white'
                      : 'bg-white border border-[#E4E3DE] text-zinc-600 hover:text-[#18181B]'
                  }`}
                >
                  All Part Rows ({items.length})
                </button>
                {lowConfidenceCount > 0 && (
                  <button
                    onClick={() => setFilterMode('flagged')}
                    className={`px-2.5 py-1 rounded-[3px] font-medium flex items-center gap-1 cursor-pointer ${
                      filterMode === 'flagged'
                        ? 'bg-amber-600 text-white'
                        : 'bg-amber-50 border border-amber-200 text-amber-800'
                    }`}
                  >
                    <AlertTriangle className="w-3 h-3 text-amber-500" />
                    <span>Flagged ({lowConfidenceCount})</span>
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <label className="inline-flex items-center gap-1.5 cursor-pointer text-[11px] text-zinc-600">
                  <input
                    type="checkbox"
                    checked={expandQuantities}
                    onChange={(e) => setExpandQuantities(e.target.checked)}
                    className="accent-[#059669] rounded-[2px]"
                  />
                  <span>Expand multi-qty rows ({totalExpandedParts} pieces)</span>
                </label>

                <button
                  type="button"
                  onClick={() => {
                    setFullPreviewSearch('');
                    setFullPreviewFilter(filterMode);
                    setFullPreviewShowPhoto(false);
                    setShowFullListPreview(true);
                  }}
                  className="h-7 px-3 bg-[#18181B] hover:bg-zinc-800 text-white rounded-[4px] font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer shadow-2xs"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                  <span>Preview Full List ({items.length})</span>
                </button>

                <button
                  type="button"
                  onClick={handleOpenAddPartModal}
                  className="h-7 px-3 bg-[#059669] hover:bg-[#047857] text-white rounded-[4px] font-bold text-xs flex items-center gap-1 cursor-pointer shadow-2xs"
                >
                  <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
                  <span>+ Add Part</span>
                </button>
              </div>
            </div>

            {showAddPartForm && (
              <form
                onSubmit={(e) => handleConfirmAddPart(e, false)}
                className="p-3.5 bg-emerald-50/70 border-b-2 border-[#059669] space-y-2.5 text-xs"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[11px] font-bold uppercase text-[#059669]">
                    + Add Missing Part to Docket {activeDraft.docketNumber}
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowAddPartForm(false)}
                    className="text-zinc-500 hover:text-[#18181B] cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                {addPartError && (
                  <div className="p-2 rounded bg-red-50 border border-red-200 text-red-700 font-medium">
                    {addPartError}
                  </div>
                )}
                <div className="grid grid-cols-2 sm:grid-cols-8 gap-2">
                  <div>
                    <label className="block text-[10px] font-mono uppercase text-zinc-600 mb-0.5">No</label>
                    <input
                      type="text"
                      value={newPartDraft.itemNumber}
                      onChange={(e) => setNewPartDraft((p) => ({ ...p, itemNumber: e.target.value }))}
                      className="w-full h-8 px-2 font-mono text-xs font-bold text-[#059669] bg-white border border-emerald-300 rounded-[3px] outline-none"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[10px] font-mono uppercase text-zinc-800 font-bold mb-0.5">Part Number *</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. PLT-2048"
                      value={newPartDraft.partNumber}
                      onChange={(e) => setNewPartDraft((p) => ({ ...p, partNumber: e.target.value }))}
                      className="w-full h-8 px-2 font-mono text-xs font-bold uppercase bg-white border border-emerald-300 rounded-[3px] outline-none"
                    />
                  </div>
                  <div className="col-span-2 sm:col-span-2">
                    <label className="block text-[10px] font-mono uppercase text-zinc-600 mb-0.5">Description</label>
                    <input
                      type="text"
                      placeholder="Part description"
                      value={newPartDraft.description}
                      onChange={(e) => setNewPartDraft((p) => ({ ...p, description: e.target.value }))}
                      className="w-full h-8 px-2 text-xs bg-white border border-emerald-300 rounded-[3px] outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-mono uppercase text-zinc-600 mb-0.5">Rev</label>
                    <input
                      type="text"
                      placeholder="e.g. A"
                      value={newPartDraft.rev}
                      onChange={(e) => setNewPartDraft((p) => ({ ...p, rev: e.target.value }))}
                      className="w-full h-8 px-2 font-mono text-xs uppercase bg-white border border-emerald-300 rounded-[3px] outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-mono uppercase text-zinc-800 font-bold mb-0.5">Qty *</label>
                    <input
                      type="number"
                      min="1"
                      required
                      value={newPartDraft.quantity}
                      onChange={(e) => setNewPartDraft((p) => ({ ...p, quantity: e.target.value }))}
                      className="w-full h-8 px-2 font-mono text-xs font-bold text-center bg-white border border-emerald-300 rounded-[3px] outline-none"
                    />
                  </div>
                  <div className="flex items-end gap-1.5">
                    <button type="submit" className="h-8 px-3 bg-[#059669] text-white font-bold rounded-[3px] cursor-pointer">
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={(e) => handleConfirmAddPart(e, true)}
                      className="h-8 px-2.5 bg-white border border-[#059669] text-[#059669] font-semibold rounded-[3px] cursor-pointer"
                    >
                      + Next
                    </button>
                  </div>
                </div>
              </form>
            )}

            {/* Parts Table */}
            <div className="flex-1 min-h-[240px] overflow-x-auto bg-white">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-[#F6F5F2] text-[10px] font-mono uppercase text-zinc-500 sticky top-0 border-b border-[#E4E3DE] z-10">
                  <tr>
                    <th className="py-2 px-2.5 w-20 text-center text-[#059669] font-bold">No</th>
                    <th className="py-2 px-2.5 min-w-[140px]">Client Part Code</th>
                    <th className="py-2 px-2.5 min-w-[190px]">Part Description</th>
                    <th className="py-2 px-2 w-16 text-center">Rev</th>
                    <th className="py-2 px-2 min-w-[90px]">Material</th>
                    <th className="py-2 px-2 w-20">Thickness</th>
                    <th className="py-2 px-2 min-w-[100px]">Size / Dim</th>
                    <th className="py-2 px-2 w-16 text-center">Qty</th>
                    <th className="py-2 px-2 w-24">Pallet</th>
                    <th className="py-2 px-2 w-10 text-center"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E4E3DE]">
                  {filteredItems.map((item) => {
                    const originalIdx = items.indexOf(item);
                    const isFlagged = item.confidence === 'low';
                    return (
                      <tr
                        key={originalIdx}
                        className={`hover:bg-zinc-50/80 transition-colors ${
                          isFlagged ? 'bg-amber-50/30' : item.manuallyEdited ? 'bg-blue-50/20' : ''
                        }`}
                      >
                        <td className="py-1.5 px-2 text-center">
                          <div className="flex items-center gap-1">
                            {attachedPages.length > 1 && item.pageNumber && (
                              <span className="px-1 py-0.5 rounded-[2px] bg-zinc-100 border border-zinc-200 font-mono text-[9px] text-zinc-500 shrink-0">
                                P{item.pageNumber}
                              </span>
                            )}
                            <input
                              type="text"
                              value={item.itemNumber}
                              onChange={(e) => handleItemChange(originalIdx, 'itemNumber', e.target.value)}
                              className="w-full h-7 px-1.5 text-center font-mono text-xs font-bold text-[#059669] bg-emerald-50/70 border border-emerald-200 rounded-[3px] outline-none"
                            />
                          </div>
                        </td>
                        <td className="py-1.5 px-2">
                          <input
                            type="text"
                            value={item.partNumber}
                            onChange={(e) => handleItemChange(originalIdx, 'partNumber', e.target.value)}
                            className={`w-full h-7 px-2 font-mono text-xs font-bold uppercase rounded-[3px] outline-none ${
                              isFlagged
                                ? 'bg-amber-50 border border-amber-300 text-amber-900'
                                : 'bg-transparent border border-transparent hover:border-[#E4E3DE] text-[#18181B]'
                            }`}
                          />
                        </td>
                        <td className="py-1.5 px-2">
                          <input
                            type="text"
                            value={item.description}
                            onChange={(e) => handleItemChange(originalIdx, 'description', e.target.value)}
                            className="w-full h-7 px-2 text-xs text-zinc-800 bg-transparent border border-transparent hover:border-[#E4E3DE] rounded-[3px] outline-none"
                          />
                        </td>
                        <td className="py-1.5 px-2 text-center">
                          <input
                            type="text"
                            value={item.rev || item.revision || ''}
                            placeholder="—"
                            onChange={(e) => handleItemChange(originalIdx, 'rev', e.target.value)}
                            className="w-full h-7 px-1.5 text-center font-mono text-xs uppercase text-zinc-700 bg-transparent border border-transparent hover:border-[#E4E3DE] rounded-[3px] outline-none"
                          />
                        </td>
                        <td className="py-1.5 px-2">
                          <input
                            type="text"
                            value={item.material || ''}
                            placeholder="—"
                            onChange={(e) => handleItemChange(originalIdx, 'material', e.target.value)}
                            className="w-full h-7 px-2 font-mono text-[11px] text-zinc-700 bg-transparent border border-transparent hover:border-[#E4E3DE] rounded-[3px] outline-none"
                          />
                        </td>
                        <td className="py-1.5 px-2">
                          <input
                            type="text"
                            value={item.thickness || ''}
                            placeholder="—"
                            onChange={(e) => handleItemChange(originalIdx, 'thickness', e.target.value)}
                            className="w-full h-7 px-2 font-mono text-[11px] text-zinc-700 bg-transparent border border-transparent hover:border-[#E4E3DE] rounded-[3px] outline-none"
                          />
                        </td>
                        <td className="py-1.5 px-2">
                          <input
                            type="text"
                            value={item.dimensions || item.weight || ''}
                            placeholder="—"
                            onChange={(e) => handleItemChange(originalIdx, 'dimensions', e.target.value)}
                            className="w-full h-7 px-2 font-mono text-[11px] text-zinc-600 bg-transparent border border-transparent hover:border-[#E4E3DE] rounded-[3px] outline-none"
                          />
                        </td>
                        <td className="py-1.5 px-2 text-center">
                          <input
                            type="number"
                            min="1"
                            max="99999"
                            value={item.quantity}
                            onChange={(e) =>
                              handleItemChange(
                                originalIdx,
                                'quantity',
                                Math.max(1, parseInt(e.target.value, 10) || 1)
                              )
                            }
                            className="w-14 h-7 px-1 text-center font-mono text-xs font-bold bg-zinc-50 border border-[#E4E3DE] rounded-[3px] outline-none"
                          />
                        </td>
                        <td className="py-1.5 px-2">
                          <input
                            type="text"
                            value={item.palletNumber || 'Pallet 1'}
                            onChange={(e) => handleItemChange(originalIdx, 'palletNumber', e.target.value)}
                            className="w-full h-7 px-2 font-mono text-[11px] text-zinc-500 bg-transparent border border-transparent hover:border-[#E4E3DE] rounded-[3px] outline-none"
                          />
                        </td>
                        <td className="py-1.5 px-2 text-center">
                          <button
                            type="button"
                            onClick={() => setPendingDeleteIdx(originalIdx)}
                            className="p-1 text-zinc-300 hover:text-red-600 cursor-pointer"
                            title="Delete part row"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {showPhotoViewer && attachedPages.length > 0 && (
            <div className="w-80 sm:w-96 border-l border-[#E4E3DE] bg-[#141413] flex flex-col shrink-0">
              <div className="px-3 py-2 bg-black/60 border-b border-white/10 flex items-center justify-between text-xs text-white">
                <span className="font-mono text-[11px]">
                  Page {Math.min(activePhotoIdx + 1, attachedPages.length)} of {attachedPages.length}
                </span>
                <div className="flex items-center gap-1">
                  {attachedPages.length > 1 && (
                    <>
                      <button
                        onClick={() =>
                          setActivePhotoIdx((prev) =>
                            prev > 0 ? prev - 1 : attachedPages.length - 1
                          )
                        }
                        className="p-1 hover:bg-white/10 rounded cursor-pointer"
                      >
                        <ChevronLeft className="w-3.5 h-3.5 text-white" />
                      </button>
                      <button
                        onClick={() =>
                          setActivePhotoIdx((prev) =>
                            prev < attachedPages.length - 1 ? prev + 1 : 0
                          )
                        }
                        className="p-1 hover:bg-white/10 rounded cursor-pointer"
                      >
                        <ChevronRight className="w-3.5 h-3.5 text-white" />
                      </button>
                    </>
                  )}
                  <button
                    onClick={() => setShowPhotoViewer(false)}
                    className="p-1 hover:bg-white/10 rounded text-zinc-400 hover:text-white cursor-pointer ml-1"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              <div className="flex-1 overflow-auto p-2 flex items-center justify-center">
                <img
                  src={attachedPages[Math.min(activePhotoIdx, attachedPages.length - 1)].dataUrl}
                  alt={`Docket Page ${activePhotoIdx + 1}`}
                  className="max-w-full max-h-full object-contain rounded-[2px]"
                />
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-3 bg-white border-t border-[#E4E3DE] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="text-xs text-zinc-500 font-mono">
            {drafts.length > 1 ? (
              <span>
                {groupIntoOneDelivery ? '1 Delivery · ' : ''}
                <strong className="text-[#18181B]">{drafts.length}</strong> invoices · Active tab:{' '}
                <strong className="text-[#059669]">{items.length}</strong> rows
              </span>
            ) : (
              <span>
                <strong className="text-[#18181B]">{items.length}</strong> part rows ·{' '}
                <strong className="text-[#059669]">{totalExpandedParts}</strong> total quantities
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              onClick={onClose}
              disabled={isSaving}
              className="h-9 px-3.5 rounded-[4px] border border-[#E4E3DE] bg-white hover:bg-zinc-50 text-zinc-700 text-xs font-medium cursor-pointer"
            >
              Cancel
            </button>

            {drafts.length > 1 && groupIntoOneDelivery ? (
              <>
                <button
                  type="button"
                  onClick={() => handleConfirmImport(false)}
                  disabled={
                    isSaving ||
                    items.length === 0 ||
                    isDuplicateExisting ||
                    isDuplicateInBatch ||
                    !deliveryGroupName.trim()
                  }
                  className="h-9 px-3.5 rounded-[4px] border border-[#18181B] bg-white hover:bg-zinc-50 disabled:opacity-50 text-[#18181B] font-semibold text-xs flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                  <span>{isSaving ? 'Saving...' : 'Save Delivery'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleConfirmImport(true)}
                  disabled={
                    isSaving ||
                    items.length === 0 ||
                    isDuplicateExisting ||
                    isDuplicateInBatch ||
                    !deliveryGroupName.trim()
                  }
                  className="h-9 px-4 rounded-[4px] bg-[#059669] hover:bg-[#047857] disabled:opacity-50 text-white font-semibold text-xs flex items-center gap-1.5 cursor-pointer transition-colors shadow-xs"
                >
                  <QrCode className="w-3.5 h-3.5 stroke-[2.2]" />
                  <span>{isSaving ? 'Saving...' : 'Save & Scan Whole Delivery'}</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => handleConfirmImport(false)}
                disabled={isSaving || items.length === 0 || isDuplicateExisting || isDuplicateInBatch}
                className="h-9 px-4 rounded-[4px] bg-[#059669] hover:bg-[#047857] disabled:opacity-50 text-white font-semibold text-xs flex items-center gap-1.5 cursor-pointer transition-colors shadow-xs"
              >
                <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                <span>
                  {isSaving
                    ? 'Saving...'
                    : drafts.length > 1
                    ? `Save All ${drafts.length} Dockets`
                    : `Save & Open Docket (${expandQuantities ? totalExpandedParts : items.length} Parts)`}
                </span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* ==================================================================== */}
      {/* DEDICATED FULL-SCREEN COMPILED PARTS LIST PREVIEW WINDOW             */}
      {/* ==================================================================== */}
      {showFullListPreview && (
        <div
          className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-sm flex items-center justify-center p-0 sm:p-3"
          role="dialog"
          aria-modal="true"
          aria-label="Full Compiled Parts List Preview"
        >
          <div className="pt-themed-modal w-full max-w-7xl h-[100dvh] sm:h-[95dvh] bg-white sm:rounded-2xl shadow-2xl border-0 sm:border border-[#E4E3DE] flex flex-col overflow-hidden">
            {/* Compact Sticky Header */}
            <div
              className="px-4 py-3 bg-[#18181B] text-white flex flex-wrap items-center justify-between gap-2 shrink-0"
              style={{ paddingTop: 'max(0.75rem, env(safe-area-inset-top))' }}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={() => setShowFullListPreview(false)}
                  className="h-8 px-2.5 rounded-md bg-white/10 hover:bg-white/20 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back</span>
                </button>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="font-bold text-sm text-white truncate">
                      Full Compiled Parts Preview —{' '}
                      <span className="font-mono text-emerald-400">
                        {activeDraft.docketNumber || 'Draft Docket'}
                      </span>
                    </h3>
                    <span className="px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/40 font-mono text-[10px] font-bold text-emerald-300">
                      {items.length} Rows · {totalExpandedParts} Total Qty
                    </span>
                    {lowConfidenceCount > 0 && (
                      <span className="px-2 py-0.5 rounded bg-amber-500/20 border border-amber-400/40 font-mono text-[10px] font-bold text-amber-300">
                        {lowConfidenceCount} Flagged
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-zinc-400 truncate mt-0.5">
                    {activeDraft.supplier} · {activeDraft.deliveryDate}
                    {activeDraft.orderNumber ? ` · PO ${activeDraft.orderNumber}` : ''}
                    {activeDraft.palletCount > 0 ? ` · ${activeDraft.palletCount} Pallet(s)` : ''}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {attachedPages.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setFullPreviewShowPhoto((v) => !v)}
                    className={`h-8 px-2.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer border ${
                      fullPreviewShowPhoto
                        ? 'bg-emerald-600 border-emerald-500 text-white'
                        : 'bg-white/10 border-white/15 text-white hover:bg-white/20'
                    }`}
                  >
                    {fullPreviewShowPhoto ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    <span>{fullPreviewShowPhoto ? 'Hide Photo' : 'Docket Photo'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowFullListPreview(false)}
                  className="p-1.5 rounded-md text-zinc-300 hover:text-white hover:bg-white/10 cursor-pointer"
                  aria-label="Close full list preview"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Multi-Docket Switcher Strip (if separated dockets exist) */}
            {drafts.length > 1 && (
              <div className="px-4 py-2 bg-[#F6F5F2] border-b border-[#E4E3DE] flex items-center gap-1.5 overflow-x-auto shrink-0">
                {drafts.map((d, idx) => {
                  const isActive = idx === safeDraftIdx;
                  return (
                    <button
                      key={d.draftId}
                      type="button"
                      onClick={() => {
                        setActiveDraftIdx(idx);
                        if (d.sourcePageNumbers[0]) {
                          setActivePhotoIdx(Math.max(0, d.sourcePageNumbers[0] - 1));
                        }
                      }}
                      className={`px-2.5 py-1 rounded-[4px] text-xs font-mono font-bold flex items-center gap-1.5 border cursor-pointer whitespace-nowrap ${
                        isActive
                          ? 'bg-[#18181B] text-white border-[#18181B]'
                          : 'bg-white text-zinc-700 border-[#E4E3DE] hover:border-zinc-400'
                      }`}
                    >
                      <FileText className="w-3 h-3" />
                      <span>{d.docketNumber || `Docket ${idx + 1}`}</span>
                      <span className="text-[10px] opacity-75">({d.items.length})</span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Search, Filter & Layout Toggle Bar */}
            <div className="px-4 py-2.5 bg-[#F6F5F2] border-b border-[#E4E3DE] flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div className="relative flex-1 min-w-[200px] max-w-md">
                <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={fullPreviewSearch}
                  onChange={(e) => setFullPreviewSearch(e.target.value)}
                  placeholder="Search part #, item no, description, material..."
                  className="w-full h-8 pl-8 pr-7 text-xs bg-white border border-[#E4E3DE] focus:border-zinc-500 rounded-md text-[#18181B] outline-none"
                />
                {fullPreviewSearch && (
                  <button
                    type="button"
                    onClick={() => setFullPreviewSearch('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-700 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  onClick={() => setFullPreviewFilter('all')}
                  className={`h-8 px-2.5 rounded-md text-xs font-semibold cursor-pointer ${
                    fullPreviewFilter === 'all'
                      ? 'bg-[#18181B] text-white'
                      : 'bg-white border border-[#E4E3DE] text-zinc-700 hover:bg-zinc-50'
                  }`}
                >
                  All ({items.length})
                </button>
                {lowConfidenceCount > 0 && (
                  <button
                    type="button"
                    onClick={() => setFullPreviewFilter('flagged')}
                    className={`h-8 px-2.5 rounded-md text-xs font-semibold inline-flex items-center gap-1 cursor-pointer ${
                      fullPreviewFilter === 'flagged'
                        ? 'bg-amber-600 text-white'
                        : 'bg-amber-50 border border-amber-200 text-amber-800'
                    }`}
                  >
                    <AlertTriangle className="w-3 h-3" />
                    <span>Flagged ({lowConfidenceCount})</span>
                  </button>
                )}

                <div className="inline-flex rounded-md border border-[#E4E3DE] bg-white overflow-hidden ml-1">
                  <button
                    type="button"
                    onClick={() => setFullPreviewViewMode('cards')}
                    className={`h-8 px-2.5 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer ${
                      fullPreviewViewMode === 'cards'
                        ? 'bg-[#18181B] text-white'
                        : 'text-zinc-600 hover:bg-zinc-50'
                    }`}
                    title="Card list view (no horizontal scrolling)"
                  >
                    <LayoutList className="w-3.5 h-3.5" />
                    <span>List</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setFullPreviewViewMode('table')}
                    className={`h-8 px-2.5 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer border-l border-[#E4E3DE] ${
                      fullPreviewViewMode === 'table'
                        ? 'bg-[#18181B] text-white'
                        : 'text-zinc-600 hover:bg-zinc-50'
                    }`}
                    title="Full spreadsheet table view"
                  >
                    <Table2 className="w-3.5 h-3.5" />
                    <span>Table</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Delete Row Confirmation Banner inside Full Preview */}
            {pendingDeleteIdx !== null && items[pendingDeleteIdx] && (
              <div className="px-4 py-2.5 bg-red-600 text-white flex flex-wrap items-center justify-between gap-3 text-xs shrink-0">
                <div className="flex items-center gap-2">
                  <Trash2 className="w-4 h-4 shrink-0" />
                  <span>
                    Confirm delete part row <strong>No. {items[pendingDeleteIdx].itemNumber}</strong> —{' '}
                    <strong className="font-mono">{items[pendingDeleteIdx].partNumber}</strong>?
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setPendingDeleteIdx(null)}
                    className="h-7 px-2.5 rounded bg-white/15 hover:bg-white/25 text-white font-semibold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmRemoveItem}
                    className="h-7 px-3 rounded bg-white text-red-700 font-bold cursor-pointer"
                  >
                    Confirm Delete
                  </button>
                </div>
              </div>
            )}

            {/* Main Dedicated Full-Viewport Parts Body (+ optional side photo viewer) */}
            <div className="flex-1 flex flex-col lg:flex-row overflow-hidden bg-white">
              <div className="flex-1 overflow-auto">
                {fullPreviewItems.length === 0 ? (
                  <div className="py-16 px-6 text-center text-zinc-500 text-sm">
                    No compiled parts match your current filter.
                  </div>
                ) : fullPreviewViewMode === 'cards' ? (
                  <div className="divide-y divide-[#E4E3DE]">
                    {fullPreviewItems.map(({ item, originalIdx }) => {
                      const isFlagged = item.confidence === 'low';
                      return (
                        <div
                          key={originalIdx}
                          className={`p-3 sm:px-5 sm:py-3.5 flex flex-col gap-2 ${
                            isFlagged
                              ? 'bg-amber-50/50'
                              : item.manuallyEdited
                              ? 'bg-blue-50/25'
                              : 'bg-white hover:bg-zinc-50/70'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-2 flex-wrap min-w-0 flex-1">
                              <span className="inline-flex items-center justify-center min-w-[2.25rem] h-6 px-1.5 rounded bg-emerald-50 border border-emerald-200 font-mono text-xs font-bold text-[#059669] shrink-0">
                                #{item.itemNumber || originalIdx + 1}
                              </span>
                              {attachedPages.length > 1 && item.pageNumber && (
                                <span className="px-1.5 py-0.5 rounded bg-zinc-100 border border-zinc-200 font-mono text-[10px] text-zinc-500 shrink-0">
                                  P{item.pageNumber}
                                </span>
                              )}
                              <input
                                type="text"
                                value={item.partNumber}
                                onChange={(e) =>
                                  handleItemChange(originalIdx, 'partNumber', e.target.value)
                                }
                                aria-label={`Part number for row ${item.itemNumber}`}
                                className={`flex-1 min-w-[140px] h-7 px-2 font-mono text-sm font-bold uppercase rounded border outline-none ${
                                  isFlagged
                                    ? 'bg-amber-50 border-amber-300 text-amber-900'
                                    : 'bg-zinc-50/70 border-[#E4E3DE] focus:border-zinc-500 text-[#18181B]'
                                }`}
                              />
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <div className="flex items-center gap-1 bg-emerald-50 border border-emerald-200 rounded px-1.5 py-0.5">
                                <span className="text-[10px] font-mono uppercase text-emerald-700 font-semibold">
                                  Qty
                                </span>
                                <input
                                  type="number"
                                  min="1"
                                  max="99999"
                                  value={item.quantity}
                                  onChange={(e) =>
                                    handleItemChange(
                                      originalIdx,
                                      'quantity',
                                      Math.max(1, parseInt(e.target.value, 10) || 1)
                                    )
                                  }
                                  aria-label={`Quantity for row ${item.itemNumber}`}
                                  className="w-12 h-6 text-center font-mono text-xs font-bold bg-white border border-emerald-200 rounded text-[#18181B] outline-none"
                                />
                              </div>
                              <button
                                type="button"
                                onClick={() => setPendingDeleteIdx(originalIdx)}
                                className="p-1.5 text-zinc-400 hover:text-red-600 cursor-pointer rounded hover:bg-red-50"
                                title="Delete part row"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>

                          {/* Description */}
                          <input
                            type="text"
                            value={item.description}
                            onChange={(e) =>
                              handleItemChange(originalIdx, 'description', e.target.value)
                            }
                            placeholder="Part description"
                            aria-label={`Description for row ${item.itemNumber}`}
                            className="w-full h-7 px-2 text-xs text-zinc-800 bg-transparent border border-transparent hover:border-[#E4E3DE] focus:border-zinc-400 focus:bg-white rounded outline-none"
                          />

                          {/* Compact Technical Metadata Chips */}
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono text-zinc-600 pl-1">
                            {(item.rev || item.revision) && (
                              <span>
                                <span className="text-zinc-400">REV:</span>{' '}
                                <strong className="text-zinc-800">{item.rev || item.revision}</strong>
                              </span>
                            )}
                            {item.material && (
                              <span>
                                <span className="text-zinc-400">MAT:</span> {item.material}
                              </span>
                            )}
                            {item.thickness && (
                              <span>
                                <span className="text-zinc-400">THK:</span> {item.thickness}
                              </span>
                            )}
                            {(item.dimensions || item.weight) && (
                              <span>
                                <span className="text-zinc-400">DIM:</span>{' '}
                                {item.dimensions || item.weight}
                              </span>
                            )}
                            <span>
                              <span className="text-zinc-400">PALLET:</span>{' '}
                              {item.palletNumber || 'Pallet 1'}
                            </span>
                            {isFlagged && (
                              <span className="text-amber-700 font-semibold inline-flex items-center gap-1">
                                <AlertTriangle className="w-3 h-3" /> Low confidence
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="bg-[#F6F5F2] text-[11px] font-mono uppercase text-zinc-600 sticky top-0 border-b border-[#E4E3DE] z-10">
                      <tr>
                        <th className="py-2.5 px-3 w-20 text-center text-[#059669] font-bold">No</th>
                        <th className="py-2.5 px-3 min-w-[155px]">Client Part Code</th>
                        <th className="py-2.5 px-3 min-w-[230px]">Part Description</th>
                        <th className="py-2.5 px-2.5 w-16 text-center">Rev</th>
                        <th className="py-2.5 px-2.5 min-w-[100px]">Material</th>
                        <th className="py-2.5 px-2.5 w-24">Thickness</th>
                        <th className="py-2.5 px-2.5 min-w-[115px]">Size / Dim</th>
                        <th className="py-2.5 px-2.5 w-20 text-center">Qty</th>
                        <th className="py-2.5 px-2.5 w-28">Pallet</th>
                        <th className="py-2.5 px-2 w-10 text-center"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E4E3DE]">
                      {fullPreviewItems.map(({ item, originalIdx }) => {
                        const isFlagged = item.confidence === 'low';
                        return (
                          <tr
                            key={originalIdx}
                            className={`hover:bg-zinc-50/90 transition-colors ${
                              isFlagged
                                ? 'bg-amber-50/40'
                                : item.manuallyEdited
                                ? 'bg-blue-50/25'
                                : originalIdx % 2 === 1
                                ? 'bg-zinc-50/35'
                                : 'bg-white'
                            }`}
                          >
                            <td className="py-2 px-2.5 text-center">
                              <div className="flex items-center gap-1">
                                {attachedPages.length > 1 && item.pageNumber && (
                                  <span className="px-1 py-0.5 rounded bg-zinc-100 border border-zinc-200 font-mono text-[9px] text-zinc-500 shrink-0">
                                    P{item.pageNumber}
                                  </span>
                                )}
                                <input
                                  type="text"
                                  value={item.itemNumber}
                                  onChange={(e) =>
                                    handleItemChange(originalIdx, 'itemNumber', e.target.value)
                                  }
                                  className="w-full h-8 px-1.5 text-center font-mono text-xs font-bold text-[#059669] bg-emerald-50/70 border border-emerald-200 rounded-[3px] outline-none"
                                />
                              </div>
                            </td>
                            <td className="py-2 px-2.5">
                              <input
                                type="text"
                                value={item.partNumber}
                                onChange={(e) =>
                                  handleItemChange(originalIdx, 'partNumber', e.target.value)
                                }
                                className={`w-full h-8 px-2 font-mono text-xs font-bold uppercase rounded-[3px] outline-none ${
                                  isFlagged
                                    ? 'bg-amber-50 border border-amber-300 text-amber-900'
                                    : 'bg-transparent border border-transparent hover:border-[#E4E3DE] focus:border-zinc-400 focus:bg-white text-[#18181B]'
                                }`}
                              />
                            </td>
                            <td className="py-2 px-2.5">
                              <input
                                type="text"
                                value={item.description}
                                onChange={(e) =>
                                  handleItemChange(originalIdx, 'description', e.target.value)
                                }
                                className="w-full h-8 px-2 text-xs text-zinc-800 bg-transparent border border-transparent hover:border-[#E4E3DE] focus:border-zinc-400 focus:bg-white rounded-[3px] outline-none"
                              />
                            </td>
                            <td className="py-2 px-2 text-center">
                              <input
                                type="text"
                                value={item.rev || item.revision || ''}
                                placeholder="—"
                                onChange={(e) =>
                                  handleItemChange(originalIdx, 'rev', e.target.value)
                                }
                                className="w-full h-8 px-1.5 text-center font-mono text-xs uppercase text-zinc-700 bg-transparent border border-transparent hover:border-[#E4E3DE] focus:border-zinc-400 focus:bg-white rounded-[3px] outline-none"
                              />
                            </td>
                            <td className="py-2 px-2">
                              <input
                                type="text"
                                value={item.material || ''}
                                placeholder="—"
                                onChange={(e) =>
                                  handleItemChange(originalIdx, 'material', e.target.value)
                                }
                                className="w-full h-8 px-2 font-mono text-xs text-zinc-700 bg-transparent border border-transparent hover:border-[#E4E3DE] focus:border-zinc-400 focus:bg-white rounded-[3px] outline-none"
                              />
                            </td>
                            <td className="py-2 px-2">
                              <input
                                type="text"
                                value={item.thickness || ''}
                                placeholder="—"
                                onChange={(e) =>
                                  handleItemChange(originalIdx, 'thickness', e.target.value)
                                }
                                className="w-full h-8 px-2 font-mono text-xs text-zinc-700 bg-transparent border border-transparent hover:border-[#E4E3DE] focus:border-zinc-400 focus:bg-white rounded-[3px] outline-none"
                              />
                            </td>
                            <td className="py-2 px-2">
                              <input
                                type="text"
                                value={item.dimensions || item.weight || ''}
                                placeholder="—"
                                onChange={(e) =>
                                  handleItemChange(originalIdx, 'dimensions', e.target.value)
                                }
                                className="w-full h-8 px-2 font-mono text-xs text-zinc-600 bg-transparent border border-transparent hover:border-[#E4E3DE] focus:border-zinc-400 focus:bg-white rounded-[3px] outline-none"
                              />
                            </td>
                            <td className="py-2 px-2 text-center">
                              <input
                                type="number"
                                min="1"
                                max="99999"
                                value={item.quantity}
                                onChange={(e) =>
                                  handleItemChange(
                                    originalIdx,
                                    'quantity',
                                    Math.max(1, parseInt(e.target.value, 10) || 1)
                                  )
                                }
                                className="w-16 h-8 px-1 text-center font-mono text-xs font-bold bg-zinc-50 border border-[#E4E3DE] rounded-[3px] outline-none"
                              />
                            </td>
                            <td className="py-2 px-2">
                              <input
                                type="text"
                                value={item.palletNumber || 'Pallet 1'}
                                onChange={(e) =>
                                  handleItemChange(originalIdx, 'palletNumber', e.target.value)
                                }
                                className="w-full h-8 px-2 font-mono text-xs text-zinc-600 bg-transparent border border-transparent hover:border-[#E4E3DE] focus:border-zinc-400 focus:bg-white rounded-[3px] outline-none"
                              />
                            </td>
                            <td className="py-2 px-2 text-center">
                              <button
                                type="button"
                                onClick={() => setPendingDeleteIdx(originalIdx)}
                                className="p-1.5 text-zinc-300 hover:text-red-600 cursor-pointer"
                                title="Delete part row"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>

              {/* Optional Side-by-Side Original Docket Photo Viewer */}
              {fullPreviewShowPhoto && attachedPages.length > 0 && (
                <div className="h-[42dvh] lg:h-auto lg:w-[420px] border-t lg:border-t-0 lg:border-l border-[#E4E3DE] bg-[#141413] flex flex-col shrink-0">
                  <div className="px-3 py-2 bg-black/60 border-b border-white/10 flex items-center justify-between text-xs text-white">
                    <span className="font-mono text-[11px]">
                      Original Docket — Page {Math.min(activePhotoIdx + 1, attachedPages.length)} of{' '}
                      {attachedPages.length}
                    </span>
                    <div className="flex items-center gap-1">
                      {attachedPages.length > 1 && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              setActivePhotoIdx((prev) =>
                                prev > 0 ? prev - 1 : attachedPages.length - 1
                              )
                            }
                            className="p-1 hover:bg-white/10 rounded cursor-pointer"
                          >
                            <ChevronLeft className="w-3.5 h-3.5 text-white" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setActivePhotoIdx((prev) =>
                                prev < attachedPages.length - 1 ? prev + 1 : 0
                              )
                            }
                            className="p-1 hover:bg-white/10 rounded cursor-pointer"
                          >
                            <ChevronRight className="w-3.5 h-3.5 text-white" />
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => setFullPreviewShowPhoto(false)}
                        className="p-1 hover:bg-white/10 rounded text-zinc-400 hover:text-white cursor-pointer ml-1"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="flex-1 overflow-auto p-2 flex items-center justify-center">
                    <img
                      src={attachedPages[Math.min(activePhotoIdx, attachedPages.length - 1)].dataUrl}
                      alt={`Docket Page ${activePhotoIdx + 1}`}
                      className="max-w-full max-h-full object-contain rounded-[2px]"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Compact Sticky Footer */}
            <div
              className="px-4 py-3 bg-white border-t border-[#E4E3DE] flex flex-wrap items-center justify-between gap-2 shrink-0"
              style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}
            >
              <div className="text-xs text-zinc-600 font-mono">
                Showing <strong className="text-[#18181B]">{fullPreviewItems.length}</strong> of{' '}
                <strong className="text-[#18181B]">{items.length}</strong> part rows ·{' '}
                <strong className="text-[#059669]">{totalExpandedParts}</strong> total qty
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowFullListPreview(false)}
                  className="h-9 px-3.5 rounded-[4px] border border-[#E4E3DE] bg-white hover:bg-zinc-50 text-zinc-800 text-xs font-semibold cursor-pointer"
                >
                  Back to Docket Review
                </button>
                <button
                  type="button"
                  onClick={() => handleConfirmImport(false)}
                  disabled={isSaving || items.length === 0 || isDuplicateExisting || isDuplicateInBatch}
                  className="h-9 px-4 rounded-[4px] bg-[#059669] hover:bg-[#047857] disabled:opacity-50 text-white font-semibold text-xs inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                  <span>
                    {isSaving
                      ? 'Saving...'
                      : drafts.length > 1 && groupIntoOneDelivery
                      ? `Save Delivery (${drafts.length} Invoices)`
                      : drafts.length > 1
                      ? `Save All ${drafts.length} Dockets`
                      : `Save & Open Docket (${expandQuantities ? totalExpandedParts : items.length} Parts)`}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
