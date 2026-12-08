import { jsPDF } from 'jspdf';
import {
  BusinessProfile,
  Delivery,
  DeliveryPart,
  DocketGroup,
  ScanEvent,
} from '../types/delivery';
import { getDeliverySupplierRule } from './storage';
import { BRANDING } from '../config/branding';
import {
  getStoredBusinessProfile,
  getStoredUser,
} from '../services/palletTrackApi';

// ============================================================================
// Design System Constants (A4 Portrait: 210mm x 297mm)
// ============================================================================
const PAGE_W = 210;
const PAGE_H = 297;
const MARGIN_X = 14;
const RIGHT_X = PAGE_W - MARGIN_X; // 196
const CONTENT_W = PAGE_W - MARGIN_X * 2; // 182
const TOP_START_Y = 12;
const CONT_BODY_START_Y = 23;
const BOTTOM_SAFE_Y = 274; // Keeps generous clearance above footer at y=281..291

type RgbColor = [number, number, number];

const PALETTE = {
  white: [255, 255, 255] as RgbColor,
  ink: [15, 23, 42] as RgbColor, // #0F172A
  slateDark: [30, 41, 59] as RgbColor, // #1E293B
  slateBody: [51, 65, 85] as RgbColor, // #334155
  slateMuted: [100, 116, 139] as RgbColor, // #64748B
  slateLight: [148, 163, 184] as RgbColor, // #94A3B8
  surfaceZebra: [248, 250, 252] as RgbColor, // #F8FAFC
  surfaceHeader: [241, 245, 249] as RgbColor, // #F1F5F9
  borderLight: [226, 232, 240] as RgbColor, // #E2E8F0
  borderMedium: [203, 213, 225] as RgbColor, // #CBD5E1

  // Semantic Indicators:
  // Green = Completed, Amber = Partial, Neutral Slate = Outstanding, Red = Genuine Discrepancy ONLY
  completedText: [21, 128, 61] as RgbColor, // #15803D
  completedFill: [220, 252, 231] as RgbColor, // #DCFCE7
  completedBorder: [134, 239, 172] as RgbColor, // #86EFAC
  completedAccent: [22, 163, 74] as RgbColor, // #16A34A

  partialText: [180, 83, 9] as RgbColor, // #B45309
  partialFill: [254, 243, 199] as RgbColor, // #FEF3C7
  partialBorder: [252, 211, 77] as RgbColor, // #FCD34D
  partialAccent: [217, 119, 6] as RgbColor, // #D97706

  outstandingText: [71, 85, 105] as RgbColor, // #475569
  outstandingFill: [241, 245, 249] as RgbColor, // #F1F5F9
  outstandingBorder: [203, 213, 225] as RgbColor, // #CBD5E1
  outstandingAccent: [203, 213, 225] as RgbColor, // #CBD5E1

  discrepancyText: [185, 28, 28] as RgbColor, // #B91C1C
  discrepancyFill: [254, 226, 226] as RgbColor, // #FEE2E2
  discrepancyRowTint: [254, 247, 247] as RgbColor, // Ultra-subtle rose tint
  discrepancyBorder: [252, 165, 165] as RgbColor, // #FCA5A5
  discrepancyAccent: [220, 38, 38] as RgbColor, // #DC2626
};

export type PdfPartClassification =
  | 'completed'
  | 'partial'
  | 'outstanding'
  | 'discrepancy';

export interface ClassifiedPdfPart {
  part: DeliveryPart;
  classification: PdfPartClassification;
  requiredQty: number;
  receivedQty: number;
  remainingQty: number;
  overQty: number;
  statusLabel: string;
}

interface ResolvedBusinessBranding {
  businessName: string;
  siteLabel: string;
  abn: string;
  address: string;
  contactEmail: string;
  contactPhone: string;
  logoDataUrl: string | null;
}

interface PageContinuationMeta {
  left: string;
  right: string;
}

// ============================================================================
// Business Branding & Quantity Classification Helpers
// ============================================================================
function resolveActiveBusinessBranding(explicitBusiness?: BusinessProfile | null): ResolvedBusinessBranding {
  const cached = explicitBusiness ?? getStoredBusinessProfile();
  const user = getStoredUser();

  const businessName = (
    cached?.name ||
    user?.activeBusinessName ||
    BRANDING.appName
  ).trim();

  const siteParts = [
    cached?.siteName?.trim(),
    cached?.siteCode?.trim(),
  ].filter(Boolean);

  return {
    businessName,
    siteLabel: siteParts.join(' · '),
    abn: (cached?.abn || '').trim(),
    address: (cached?.address || '').trim(),
    contactEmail: (cached?.contactEmail || cached?.email || '').trim(),
    contactPhone: (cached?.contactPhone || cached?.phone || '').trim(),
    logoDataUrl: cached?.settings?.logoDataUrl || null,
  };
}

function getActiveBusinessLabel(): string {
  const branding = resolveActiveBusinessBranding();
  return branding.businessName !== BRANDING.appName ? branding.businessName : '';
}

function getSafeBusinessFilenameSlug(): string {
  const biz = getActiveBusinessLabel();
  if (!biz) return '';
  return biz.replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 28);
}

/**
 * Classifies each part strictly for commercial PDF presentation:
 * - Green: Completed (receivedQty === requiredQty)
 * - Amber: Partial (0 < receivedQty < requiredQty)
 * - Neutral Slate: Outstanding (receivedQty === 0 and not anomalously marked received)
 * - Red ONLY for genuine discrepancies (over-received, negative qty, or received with 0 qty)
 */
export function classifyPartForPdf(part: DeliveryPart): ClassifiedPdfPart {
  const requiredQty = Math.max(1, Math.round(Number(part.quantity ?? 1)) || 1);
  const rawReceived =
    typeof part.receivedQuantity === 'number' && !Number.isNaN(part.receivedQuantity)
      ? Math.round(part.receivedQuantity)
      : part.status === 'received'
      ? requiredQty
      : 0;

  const receivedQty = rawReceived;
  const remainingQty = Math.max(0, requiredQty - Math.max(0, receivedQty));
  const overQty = Math.max(0, receivedQty - requiredQty);

  if (receivedQty < 0) {
    return {
      part,
      classification: 'discrepancy',
      requiredQty,
      receivedQty,
      remainingQty,
      overQty: 0,
      statusLabel: 'QTY ERROR',
    };
  }

  if (receivedQty > requiredQty) {
    return {
      part,
      classification: 'discrepancy',
      requiredQty,
      receivedQty,
      remainingQty: 0,
      overQty,
      statusLabel: `OVER (+${overQty})`,
    };
  }

  if (part.status === 'received' && receivedQty === 0) {
    return {
      part,
      classification: 'discrepancy',
      requiredQty,
      receivedQty: 0,
      remainingQty: requiredQty,
      overQty: 0,
      statusLabel: 'ZERO QTY',
    };
  }

  if (receivedQty === requiredQty) {
    return {
      part,
      classification: 'completed',
      requiredQty,
      receivedQty,
      remainingQty: 0,
      overQty: 0,
      statusLabel: 'COMPLETED',
    };
  }

  if (receivedQty > 0 && receivedQty < requiredQty) {
    return {
      part,
      classification: 'partial',
      requiredQty,
      receivedQty,
      remainingQty,
      overQty: 0,
      statusLabel: 'PARTIAL',
    };
  }

  return {
    part,
    classification: 'outstanding',
    requiredQty,
    receivedQty: 0,
    remainingQty: requiredQty,
    overQty: 0,
    statusLabel: 'OUTSTANDING',
  };
}

export function formatPartScannersSummary(part: DeliveryPart, fallbackHistory?: ScanEvent[]): string {
  if (Array.isArray(part.scannedByUsers) && part.scannedByUsers.length > 0) {
    const names = Array.from(
      new Set(
        part.scannedByUsers
          .map((u) => (u.employeeName || '').trim())
          .filter(Boolean)
      )
    );
    if (names.length > 0) return names.join(', ');
  }
  if (fallbackHistory && fallbackHistory.length > 0) {
    const fromHistory = Array.from(
      new Set(
        fallbackHistory
          .filter(
            (ev) =>
              ev.partId === part.id &&
              ev.status !== 'undo_performed' &&
              ev.status !== 'unexpected_warning' &&
              (ev.employeeName || '').trim()
          )
          .map((ev) => (ev.employeeName || '').trim())
      )
    );
    if (fromHistory.length > 0) return fromHistory.join(', ');
  }
  if (part.lastScannedByName && part.lastScannedByName.trim()) {
    return part.lastScannedByName.trim();
  }
  return '—';
}

function formatReportDate(dateStr?: string | null): string {
  if (!dateStr || !dateStr.trim()) return '—';
  const trimmed = dateStr.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const [y, m, d] = trimmed.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    if (!Number.isNaN(dt.getTime())) {
      return dt.toLocaleDateString('en-AU', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      });
    }
  }
  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toLocaleDateString('en-AU', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  }
  return trimmed;
}

function formatTimeShort(iso?: string | null): string {
  if (!iso) return '';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function formatDateTimeCompact(iso?: string | null): string {
  if (!iso) return '—';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return String(iso);
  const datePart = dt.toLocaleDateString('en-AU', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  const timePart = dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return `${datePart} ${timePart}`;
}

function getIndicatorColors(classification: PdfPartClassification): {
  text: RgbColor;
  fill: RgbColor;
  border: RgbColor;
  accent: RgbColor;
} {
  switch (classification) {
    case 'completed':
      return {
        text: PALETTE.completedText,
        fill: PALETTE.completedFill,
        border: PALETTE.completedBorder,
        accent: PALETTE.completedAccent,
      };
    case 'partial':
      return {
        text: PALETTE.partialText,
        fill: PALETTE.partialFill,
        border: PALETTE.partialBorder,
        accent: PALETTE.partialAccent,
      };
    case 'discrepancy':
      return {
        text: PALETTE.discrepancyText,
        fill: PALETTE.discrepancyFill,
        border: PALETTE.discrepancyBorder,
        accent: PALETTE.discrepancyAccent,
      };
    default:
      return {
        text: PALETTE.outstandingText,
        fill: PALETTE.outstandingFill,
        border: PALETTE.outstandingBorder,
        accent: PALETTE.outstandingAccent,
      };
  }
}

// ============================================================================
// Commercial Drawing Primitives
// ============================================================================
function drawStatusBadge(
  doc: jsPDF,
  xCenterOrRight: number,
  yTop: number,
  width: number,
  height: number,
  label: string,
  classification: PdfPartClassification,
  align: 'center' | 'right' = 'center',
  fontSize = 6.2
): void {
  const colors = getIndicatorColors(classification);
  const rectX = align === 'right' ? xCenterOrRight - width : xCenterOrRight - width / 2;

  doc.setFillColor(colors.fill[0], colors.fill[1], colors.fill[2]);
  doc.setDrawColor(colors.border[0], colors.border[1], colors.border[2]);
  doc.setLineWidth(0.25);
  doc.roundedRect(rectX, yTop, width, height, 1.1, 1.1, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(fontSize);
  doc.setTextColor(colors.text[0], colors.text[1], colors.text[2]);
  doc.text(label, rectX + width / 2, yTop + height / 2 + fontSize * 0.125, {
    align: 'center',
  });
}

function tryDrawConfiguredLogo(
  doc: jsPDF,
  logoDataUrl: string | null,
  x: number,
  y: number,
  maxW: number,
  maxH: number
): { rendered: boolean; usedWidth: number; usedHeight: number } {
  if (!logoDataUrl) {
    return { rendered: false, usedWidth: 0, usedHeight: 0 };
  }
  try {
    const format = /^data:image\/jpe?g/i.test(logoDataUrl) ? 'JPEG' : 'PNG';
    let drawW = maxW;
    let drawH = maxH;
    try {
      const props = doc.getImageProperties(logoDataUrl);
      if (props && props.width > 0 && props.height > 0) {
        const scale = Math.min(maxW / props.width, maxH / props.height);
        drawW = Math.max(6, props.width * scale);
        drawH = Math.max(4, props.height * scale);
      }
    } catch {
      // Fallback to bounded box if dimensions cannot be probed synchronously
      drawW = maxH * 1.4;
      drawH = maxH;
    }

    const offsetY = y + Math.max(0, (maxH - drawH) / 2);
    doc.addImage(logoDataUrl, format, x, offsetY, drawW, drawH, undefined, 'FAST');
    return { rendered: true, usedWidth: drawW, usedHeight: maxH };
  } catch {
    return { rendered: false, usedWidth: 0, usedHeight: 0 };
  }
}

/**
 * Draws the clean white-canvas commercial document header with configured business branding & logo.
 * Returns the Y coordinate directly beneath the header divider.
 */
function renderCommercialHeader(
  doc: jsPDF,
  branding: ResolvedBusinessBranding,
  opts: {
    documentTitle: string;
    referenceLine: string;
    subtitleLine?: string;
    dateLine: string;
    badgeLabel: string;
    badgeClassification: PdfPartClassification;
  }
): number {
  // Top crisp executive accent bar
  doc.setFillColor(PALETTE.ink[0], PALETTE.ink[1], PALETTE.ink[2]);
  doc.rect(MARGIN_X, TOP_START_Y, CONTENT_W, 0.9, 'F');

  const contentTopY = TOP_START_Y + 4.5;

  // Left: Optional configured business logo + business details
  const logoResult = tryDrawConfiguredLogo(doc, branding.logoDataUrl, MARGIN_X, contentTopY, 34, 14);
  const textStartX = logoResult.rendered ? MARGIN_X + logoResult.usedWidth + 4.5 : MARGIN_X;
  const maxLeftTextW = 114 - (textStartX - MARGIN_X);

  let leftY = contentTopY + 3.2;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13.5);
  doc.setTextColor(PALETTE.ink[0], PALETTE.ink[1], PALETTE.ink[2]);
  const bizNameLines = doc.splitTextToSize(branding.businessName, maxLeftTextW);
  doc.text(bizNameLines.slice(0, 2), textStartX, leftY);
  leftY += Math.min(2, bizNameLines.length) * 4.8;

  const siteAbnParts = [
    branding.siteLabel || null,
    branding.abn ? `ABN: ${branding.abn}` : null,
  ].filter(Boolean) as string[];

  if (siteAbnParts.length > 0) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.6);
    doc.setTextColor(PALETTE.slateBody[0], PALETTE.slateBody[1], PALETTE.slateBody[2]);
    const siteLines = doc.splitTextToSize(siteAbnParts.join('  ·  '), maxLeftTextW);
    doc.text(siteLines.slice(0, 2), textStartX, leftY);
    leftY += Math.min(2, siteLines.length) * 3.5;
  }

  const contactLinesRaw: string[] = [];
  if (branding.address) contactLinesRaw.push(branding.address);
  const phoneEmail = [branding.contactPhone, branding.contactEmail].filter(Boolean).join('  ·  ');
  if (phoneEmail) contactLinesRaw.push(phoneEmail);

  if (contactLinesRaw.length > 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.3);
    doc.setTextColor(PALETTE.slateMuted[0], PALETTE.slateMuted[1], PALETTE.slateMuted[2]);
    contactLinesRaw.forEach((rawLine) => {
      const wrapped = doc.splitTextToSize(rawLine, maxLeftTextW);
      doc.text(wrapped.slice(0, 2), textStartX, leftY);
      leftY += Math.min(2, wrapped.length) * 3.3;
    });
  } else if (siteAbnParts.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(PALETTE.slateMuted[0], PALETTE.slateMuted[1], PALETTE.slateMuted[2]);
    doc.text(BRANDING.reportSubtitle, textStartX, leftY);
    leftY += 3.5;
  }

  // Right: Document type, reference number, date, and status badge
  let rightY = contentTopY + 3.2;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(PALETTE.ink[0], PALETTE.ink[1], PALETTE.ink[2]);
  doc.text(opts.documentTitle, RIGHT_X, rightY, { align: 'right' });
  rightY += 4.6;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.2);
  doc.setTextColor(PALETTE.slateDark[0], PALETTE.slateDark[1], PALETTE.slateDark[2]);
  const refLines = doc.splitTextToSize(opts.referenceLine, 64);
  doc.text(refLines.slice(0, 2), RIGHT_X, rightY, { align: 'right' });
  rightY += Math.min(2, refLines.length) * 3.9;

  if (opts.subtitleLine) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(PALETTE.slateBody[0], PALETTE.slateBody[1], PALETTE.slateBody[2]);
    const subLines = doc.splitTextToSize(opts.subtitleLine, 68);
    doc.text(subLines.slice(0, 2), RIGHT_X, rightY, { align: 'right' });
    rightY += Math.min(2, subLines.length) * 3.5;
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(PALETTE.slateMuted[0], PALETTE.slateMuted[1], PALETTE.slateMuted[2]);
  doc.text(opts.dateLine, RIGHT_X, rightY, { align: 'right' });
  rightY += 2.8;

  const badgeW = Math.min(54, Math.max(34, opts.badgeLabel.length * 1.9 + 10));
  drawStatusBadge(
    doc,
    RIGHT_X,
    rightY,
    badgeW,
    6.2,
    opts.badgeLabel,
    opts.badgeClassification,
    'right',
    6.6
  );
  rightY += 8.2;

  const logoBottom = logoResult.rendered ? contentTopY + logoResult.usedHeight + 2 : contentTopY + 12;
  const dividerY = Math.max(leftY + 1.5, rightY + 1.5, logoBottom);

  doc.setDrawColor(PALETTE.borderMedium[0], PALETTE.borderMedium[1], PALETTE.borderMedium[2]);
  doc.setLineWidth(0.35);
  doc.line(MARGIN_X, dividerY, RIGHT_X, dividerY);

  return dividerY + 5;
}

/**
 * Draws consistent continuation headers (Pages 2+) and commercial footers (Pages 1..N).
 */
function applyHeadersAndFooters(
  doc: jsPDF,
  branding: ResolvedBusinessBranding,
  pageContinuationHeaders: Map<number, PageContinuationMeta>,
  footerDocRef: string
): void {
  const pageCount = (doc as any).internal.getNumberOfPages();
  const generatedLabel = formatDateTimeCompact(new Date().toISOString());
  const footerLeft = [
    branding.businessName,
    branding.siteLabel || null,
    branding.abn ? `ABN ${branding.abn}` : null,
  ]
    .filter(Boolean)
    .join('  ·  ');

  for (let p = 1; p <= pageCount; p++) {
    doc.setPage(p);

    // Slim running continuation header if this page was created by pagination overflow
    const contMeta = pageContinuationHeaders.get(p);
    if (contMeta) {
      doc.setFillColor(PALETTE.ink[0], PALETTE.ink[1], PALETTE.ink[2]);
      doc.rect(MARGIN_X, 9.5, CONTENT_W, 0.5, 'F');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.6);
      doc.setTextColor(PALETTE.slateDark[0], PALETTE.slateDark[1], PALETTE.slateDark[2]);
      doc.text(contMeta.left, MARGIN_X, 14.5);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.3);
      doc.setTextColor(PALETTE.slateMuted[0], PALETTE.slateMuted[1], PALETTE.slateMuted[2]);
      doc.text(contMeta.right, RIGHT_X, 14.5, { align: 'right' });

      doc.setDrawColor(PALETTE.borderLight[0], PALETTE.borderLight[1], PALETTE.borderLight[2]);
      doc.setLineWidth(0.25);
      doc.line(MARGIN_X, 17, RIGHT_X, 17);
    }

    // Consistent commercial footer
    doc.setDrawColor(PALETTE.borderLight[0], PALETTE.borderLight[1], PALETTE.borderLight[2]);
    doc.setLineWidth(0.3);
    doc.line(MARGIN_X, 281.5, RIGHT_X, 281.5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(PALETTE.slateBody[0], PALETTE.slateBody[1], PALETTE.slateBody[2]);
    doc.text(footerLeft, MARGIN_X, 285.8);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.4);
    doc.setTextColor(PALETTE.ink[0], PALETTE.ink[1], PALETTE.ink[2]);
    doc.text(`Page ${p} of ${pageCount}`, RIGHT_X, 285.8, { align: 'right' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.7);
    doc.setTextColor(PALETTE.slateMuted[0], PALETTE.slateMuted[1], PALETTE.slateMuted[2]);
    doc.text(`${footerDocRef}  ·  Generated ${generatedLabel}`, MARGIN_X, 289.8);
    doc.text(`Verified with ${BRANDING.appName}`, RIGHT_X, 289.8, { align: 'right' });
  }
}

function addContinuationPage(
  doc: jsPDF,
  pageContinuationHeaders: Map<number, PageContinuationMeta>,
  meta: PageContinuationMeta
): number {
  doc.addPage();
  const pageNum = (doc as any).internal.getNumberOfPages();
  pageContinuationHeaders.set(pageNum, meta);
  return CONT_BODY_START_Y;
}

// ============================================================================
// Single Delivery Content Renderer
// ============================================================================
function renderSingleDeliveryContent(
  doc: jsPDF,
  delivery: Delivery,
  branding: ResolvedBusinessBranding,
  pageContinuationHeaders: Map<number, PageContinuationMeta>,
  options?: { isSectionStartOnCurrentPage?: boolean; sectionIndexLabel?: string }
): void {
  const totalParts = delivery.parts.length;
  const classifiedParts = delivery.parts.map(classifyPartForPdf);

  const completedCount = classifiedParts.filter((s) => s.classification === 'completed').length;
  const partialCount = classifiedParts.filter((s) => s.classification === 'partial').length;
  const outstandingCount = classifiedParts.filter((s) => s.classification === 'outstanding').length;
  const partDiscrepancyCount = classifiedParts.filter(
    (s) => s.classification === 'discrepancy'
  ).length;
  const unresolvedUnexpectedCount = (delivery.unexpectedParts || []).filter(
    (u) => !u.resolved
  ).length;
  const totalDiscrepancies = partDiscrepancyCount + unresolvedUnexpectedCount;

  const totalRequiredUnits = classifiedParts.reduce((s, p) => s + p.requiredQty, 0);
  const totalReceivedUnits = classifiedParts.reduce((s, p) => s + Math.max(0, p.receivedQty), 0);
  const pct = totalParts > 0 ? Math.round((completedCount / totalParts) * 100) : 0;
  const supplierRule = getDeliverySupplierRule(delivery);
  const customerSupplierName = (delivery.supplier || supplierRule.name || '—').trim();

  let headerClassification: PdfPartClassification = 'outstanding';
  let headerBadgeLabel = 'OUTSTANDING · 0%';
  if (totalDiscrepancies > 0) {
    headerClassification = 'discrepancy';
    headerBadgeLabel = `DISCREPANCY (${totalDiscrepancies})`;
  } else if (totalParts > 0 && completedCount === totalParts) {
    headerClassification = 'completed';
    headerBadgeLabel = 'COMPLETED · 100%';
  } else if (completedCount > 0 || partialCount > 0) {
    headerClassification = 'partial';
    headerBadgeLabel = `PARTIAL · ${pct}%`;
  } else if (delivery.status === 'completed' && totalParts === 0) {
    headerClassification = 'completed';
    headerBadgeLabel = 'COMPLETED';
  }

  const docketNameText = delivery.name?.trim() || '';
  const continuationMeta: PageContinuationMeta = {
    left: `${branding.businessName}  ·  ${
      docketNameText ? `${docketNameText} (#${delivery.docketNumber})` : `Docket #${delivery.docketNumber}`
    } (${customerSupplierName})`,
    right: 'Delivery Verification Report (Continued)',
  };

  let y: number;
  if (!options?.isSectionStartOnCurrentPage) {
    y = renderCommercialHeader(doc, branding, {
      documentTitle: 'DELIVERY VERIFICATION REPORT',
      referenceLine: `Docket #${delivery.docketNumber}`,
      subtitleLine: [docketNameText, options?.sectionIndexLabel].filter(Boolean).join('  ·  ') || undefined,
      dateLine: `Delivery Date: ${formatReportDate(delivery.deliveryDate)}`,
      badgeLabel: headerBadgeLabel,
      badgeClassification: headerClassification,
    });
  } else {
    // Clean commercial docket section header inside a multi-docket Group Report
    y = TOP_START_Y;
    doc.setFillColor(PALETTE.ink[0], PALETTE.ink[1], PALETTE.ink[2]);
    doc.rect(MARGIN_X, y, CONTENT_W, 0.8, 'F');
    y += 4;

    const logoRes = tryDrawConfiguredLogo(doc, branding.logoDataUrl, MARGIN_X, y, 22, 9);
    const titleX = logoRes.rendered ? MARGIN_X + logoRes.usedWidth + 3.5 : MARGIN_X;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.4);
    doc.setTextColor(PALETTE.slateMuted[0], PALETTE.slateMuted[1], PALETTE.slateMuted[2]);
    doc.text(
      `${branding.businessName.toUpperCase()}${
        options.sectionIndexLabel ? `  ·  ${options.sectionIndexLabel.toUpperCase()}` : ''
      }`,
      titleX,
      y + 2.8
    );

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.6);
    doc.setTextColor(PALETTE.ink[0], PALETTE.ink[1], PALETTE.ink[2]);
    const sectionHeadingText = docketNameText
      ? `${docketNameText} (Docket #${delivery.docketNumber}) — ${customerSupplierName}`
      : `Docket #${delivery.docketNumber} — ${customerSupplierName}`;
    const badgeW = Math.min(48, Math.max(32, headerBadgeLabel.length * 1.85 + 9));
    const maxSecTitleW = Math.max(60, RIGHT_X - badgeW - 6 - titleX);
    const secTitleLines = doc.splitTextToSize(sectionHeadingText, maxSecTitleW);
    doc.text(secTitleLines[0] || sectionHeadingText, titleX, y + 7.6);

    drawStatusBadge(doc, RIGHT_X, y + 1.8, badgeW, 5.8, headerBadgeLabel, headerClassification, 'right', 6.3);

    y += 11.5;
    doc.setDrawColor(PALETTE.borderMedium[0], PALETTE.borderMedium[1], PALETTE.borderMedium[2]);
    doc.setLineWidth(0.3);
    doc.line(MARGIN_X, y, RIGHT_X, y);
    y += 4.5;
  }

  // --------------------------------------------------------------------------
  // Structured Commercial Metadata Card (2-column layout with dynamic wrapping)
  // --------------------------------------------------------------------------
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.3);
  const docketNameLines = docketNameText ? doc.splitTextToSize(docketNameText, CONTENT_W - 40) : [];
  const supplierLines = doc.splitTextToSize(customerSupplierName, 56);
  const docketLines = doc.splitTextToSize(delivery.docketNumber || '—', 52);
  const poOrderText = delivery.orderNumber?.trim() || '—';
  const logisticsParts = [
    delivery.palletCount ? `${delivery.palletCount} Pallet${delivery.palletCount === 1 ? '' : 's'}` : null,
    delivery.carrier?.trim() || null,
  ].filter(Boolean);
  const logisticsText = logisticsParts.length > 0 ? logisticsParts.join(' · ') : '—';
  const statusSummaryText = `${completedCount} of ${totalParts} line items verified (${totalReceivedUnits}/${totalRequiredUnits} units)`;
  const notesText = [delivery.notes?.trim(), delivery.separationReason?.trim()]
    .filter(Boolean)
    .join(' · ');
  const notesLines = notesText ? doc.splitTextToSize(notesText, CONTENT_W - 28) : [];

  const rowNameH = docketNameLines.length > 0 ? docketNameLines.length * 3.8 + 1.6 : 0;
  const row1Lines = Math.max(docketLines.length, supplierLines.length, 1);
  const row1H = row1Lines * 3.8 + 1.6;
  const row2H = 5.4;
  const row3H = 5.4;
  const row4H = notesLines.length > 0 ? notesLines.length * 3.6 + 2.2 : 0;
  const metaBoxH = 5.2 + rowNameH + row1H + row2H + row3H + row4H;

  doc.setFillColor(PALETTE.surfaceZebra[0], PALETTE.surfaceZebra[1], PALETTE.surfaceZebra[2]);
  doc.setDrawColor(PALETTE.borderLight[0], PALETTE.borderLight[1], PALETTE.borderLight[2]);
  doc.setLineWidth(0.3);
  doc.roundedRect(MARGIN_X, y, CONTENT_W, metaBoxH, 1.5, 1.5, 'FD');

  let metaY = y + 4.8;
  if (docketNameLines.length > 0) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(PALETTE.slateMuted[0], PALETTE.slateMuted[1], PALETTE.slateMuted[2]);
    doc.text('DOCKET NAME', MARGIN_X + 3.5, metaY);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.4);
    doc.setTextColor(PALETTE.ink[0], PALETTE.ink[1], PALETTE.ink[2]);
    doc.text(docketNameLines, MARGIN_X + 35, metaY);
    metaY += rowNameH;
  }
  // Row 1
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(PALETTE.slateMuted[0], PALETTE.slateMuted[1], PALETTE.slateMuted[2]);
  doc.text('DOCKET NUMBER', MARGIN_X + 3.5, metaY);
  doc.text('CUSTOMER / SUPPLIER', MARGIN_X + 94, metaY);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.4);
  doc.setTextColor(PALETTE.ink[0], PALETTE.ink[1], PALETTE.ink[2]);
  doc.text(docketLines, MARGIN_X + 35, metaY);
  doc.text(supplierLines, MARGIN_X + 134, metaY);

  metaY += row1H;
  // Row 2
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(PALETTE.slateMuted[0], PALETTE.slateMuted[1], PALETTE.slateMuted[2]);
  doc.text('DELIVERY DATE', MARGIN_X + 3.5, metaY);
  doc.text('PO / ORDER NO.', MARGIN_X + 94, metaY);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(PALETTE.slateDark[0], PALETTE.slateDark[1], PALETTE.slateDark[2]);
  doc.text(formatReportDate(delivery.deliveryDate), MARGIN_X + 35, metaY);
  doc.text(poOrderText, MARGIN_X + 134, metaY);

  metaY += row2H;
  // Row 3
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(PALETTE.slateMuted[0], PALETTE.slateMuted[1], PALETTE.slateMuted[2]);
  doc.text('PALLETS / CARRIER', MARGIN_X + 3.5, metaY);
  doc.text('VERIFICATION SUMMARY', MARGIN_X + 94, metaY);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.1);
  doc.setTextColor(PALETTE.slateDark[0], PALETTE.slateDark[1], PALETTE.slateDark[2]);
  doc.text(logisticsText, MARGIN_X + 35, metaY);

  const summaryColors = getIndicatorColors(headerClassification);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(summaryColors.text[0], summaryColors.text[1], summaryColors.text[2]);
  doc.text(statusSummaryText, MARGIN_X + 134, metaY);

  if (notesLines.length > 0) {
    metaY += row3H;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(PALETTE.slateMuted[0], PALETTE.slateMuted[1], PALETTE.slateMuted[2]);
    doc.text('NOTES', MARGIN_X + 3.5, metaY);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(PALETTE.slateBody[0], PALETTE.slateBody[1], PALETTE.slateBody[2]);
    doc.text(notesLines, MARGIN_X + 24, metaY);
  }

  y += metaBoxH + 4.5;

  // --------------------------------------------------------------------------
  // Summary KPI Strip (5 Crisp Cards: Total, Completed, Partial, Outstanding, Discrepancies)
  // --------------------------------------------------------------------------
  const kpiGap = 2.5;
  const kpiW = (CONTENT_W - kpiGap * 4) / 5;
  const kpiH = 16.5;

  const kpiCards: Array<{
    label: string;
    value: string;
    sublabel: string;
    fill: RgbColor;
    border: RgbColor;
    valueColor: RgbColor;
    labelColor: RgbColor;
  }> = [
    {
      label: 'TOTAL PARTS',
      value: String(totalParts),
      sublabel: `${totalRequiredUnits} units req.`,
      fill: PALETTE.white,
      border: PALETTE.borderMedium,
      valueColor: PALETTE.ink,
      labelColor: PALETTE.slateMuted,
    },
    {
      label: 'COMPLETED',
      value: String(completedCount),
      sublabel: `${pct}% verified`,
      fill: completedCount > 0 ? [240, 253, 244] : PALETTE.white,
      border: completedCount > 0 ? PALETTE.completedBorder : PALETTE.borderLight,
      valueColor: completedCount > 0 ? PALETTE.completedText : PALETTE.slateMuted,
      labelColor: completedCount > 0 ? PALETTE.completedText : PALETTE.slateMuted,
    },
    {
      label: 'PARTIAL',
      value: String(partialCount),
      sublabel: 'Awaiting balance',
      fill: partialCount > 0 ? [255, 251, 235] : PALETTE.white,
      border: partialCount > 0 ? PALETTE.partialBorder : PALETTE.borderLight,
      valueColor: partialCount > 0 ? PALETTE.partialText : PALETTE.slateMuted,
      labelColor: partialCount > 0 ? PALETTE.partialText : PALETTE.slateMuted,
    },
    {
      label: 'OUTSTANDING',
      value: String(outstandingCount),
      sublabel: 'Not yet scanned',
      fill: PALETTE.surfaceZebra,
      border: PALETTE.borderLight,
      valueColor: PALETTE.outstandingText,
      labelColor: PALETTE.slateMuted,
    },
    {
      label: 'DISCREPANCIES',
      value: String(totalDiscrepancies),
      sublabel: totalDiscrepancies > 0 ? 'Requires review' : 'None detected',
      fill: totalDiscrepancies > 0 ? [254, 242, 242] : PALETTE.white,
      border: totalDiscrepancies > 0 ? PALETTE.discrepancyBorder : PALETTE.borderLight,
      valueColor: totalDiscrepancies > 0 ? PALETTE.discrepancyText : PALETTE.slateMuted,
      labelColor: totalDiscrepancies > 0 ? PALETTE.discrepancyText : PALETTE.slateMuted,
    },
  ];

  kpiCards.forEach((card, idx) => {
    const cx = MARGIN_X + idx * (kpiW + kpiGap);
    doc.setFillColor(card.fill[0], card.fill[1], card.fill[2]);
    doc.setDrawColor(card.border[0], card.border[1], card.border[2]);
    doc.setLineWidth(0.3);
    doc.roundedRect(cx, y, kpiW, kpiH, 1.4, 1.4, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.2);
    doc.setTextColor(card.labelColor[0], card.labelColor[1], card.labelColor[2]);
    doc.text(card.label, cx + kpiW / 2, y + 4.4, { align: 'center' });

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11.5);
    doc.setTextColor(card.valueColor[0], card.valueColor[1], card.valueColor[2]);
    doc.text(card.value, cx + kpiW / 2, y + 10.6, { align: 'center' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.0);
    doc.setTextColor(PALETTE.slateMuted[0], PALETTE.slateMuted[1], PALETTE.slateMuted[2]);
    doc.text(card.sublabel, cx + kpiW / 2, y + 14.4, { align: 'center' });
  });

  y += kpiH + 6.5;

  // --------------------------------------------------------------------------
  // Parts Verification Table (Keep-with-next, dynamic row heights, crisp legend)
  // --------------------------------------------------------------------------
  const PARTS_TABLE_HEADER_H = 7.5;
  const SECTION_HEAD_H = 7;

  // Column X positions across [14 .. 196] (182mm total)
  const COL = {
    accentW: 1.2,
    noX: MARGIN_X + 2.5, // 16.5 (width ~9.5mm)
    noW: 9.5,
    partX: MARGIN_X + 13, // 27.0 (width 34mm)
    partW: 33.5,
    descX: MARGIN_X + 48, // 62.0 (width 53mm)
    descW: 53,
    reqRightX: MARGIN_X + 109.5, // 123.5
    recRightX: MARGIN_X + 119.5, // 133.5
    remRightX: MARGIN_X + 129.5, // 143.5
    statusCenterX: MARGIN_X + 142.5, // 156.5 (badge width 21.5mm)
    statusW: 21.5,
    attrX: MARGIN_X + 155, // 169.0 (width 25.5mm)
    attrW: 25.5,
  };

  interface PreparedPartRow {
    classified: ClassifiedPdfPart;
    noLines: string[];
    partLines: string[];
    descLines: string[];
    specLine: string;
    attrNameLines: string[];
    attrTimeLine: string;
    rowHeight: number;
  }

  const preparePartRow = (item: ClassifiedPdfPart, index: number): PreparedPartRow => {
    const p = item.part;
    const rawNo = p.itemNumber || String(p.docketLineIndex || index + 1);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.0);
    const noLines = doc.splitTextToSize(String(rawNo), COL.noW);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.1);
    const partLines = doc.splitTextToSize((p.partNumber || '—').trim(), COL.partW);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.0);
    const descLines = doc.splitTextToSize((p.description || '—').trim(), COL.descW);

    const specParts = [
      p.thickness?.trim(),
      p.material?.trim(),
      p.revision?.trim() ? `Rev ${p.revision.trim()}` : null,
      p.palletNumber !== undefined && p.palletNumber !== null && String(p.palletNumber).trim()
        ? `Pallet ${String(p.palletNumber).trim()}`
        : null,
    ].filter(Boolean);
    const specLine = specParts.join(' · ');

    const scannersLabel = formatPartScannersSummary(p, delivery.scanHistory);
    const timeLabel = formatTimeShort(p.scannedAt);
    doc.setFont('helvetica', scannersLabel !== '—' ? 'bold' : 'normal');
    doc.setFontSize(6.5);
    const attrNameLines = doc.splitTextToSize(scannersLabel, COL.attrW);
    const attrTimeLine = scannersLabel !== '—' && timeLabel ? timeLabel : '';

    const leftTextH = Math.max(noLines.length * 3.3, partLines.length * 3.4);
    const descTextH = descLines.length * 3.3 + (specLine ? 3.2 : 0);
    const attrTextH = attrNameLines.length * 3.1 + (attrTimeLine ? 2.9 : 0);
    const rowHeight = Math.max(8.2, leftTextH + 3.4, descTextH + 3.4, attrTextH + 3.4);

    return {
      classified: item,
      noLines,
      partLines,
      descLines,
      specLine,
      attrNameLines,
      attrTimeLine,
      rowHeight,
    };
  };

  const preparedRows = classifiedParts.map(preparePartRow);

  const drawPartsSectionHeading = (topY: number): number => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(PALETTE.ink[0], PALETTE.ink[1], PALETTE.ink[2]);
    doc.text(`PARTS VERIFICATION SCHEDULE (${totalParts} Line Items)`, MARGIN_X, topY + 3.5);

    // Inline crisp indicator legend on the right
    const legendItems: Array<{ label: string; classification: PdfPartClassification }> = [
      { label: 'Completed', classification: 'completed' },
      { label: 'Partial', classification: 'partial' },
      { label: 'Outstanding', classification: 'outstanding' },
      { label: 'Discrepancy', classification: 'discrepancy' },
    ];
    let lx = RIGHT_X;
    for (let idx = legendItems.length - 1; idx >= 0; idx--) {
      const li = legendItems[idx];
      const c = getIndicatorColors(li.classification);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.3);
      const tw = doc.getTextWidth(li.label);
      lx -= tw;
      doc.setTextColor(c.text[0], c.text[1], c.text[2]);
      doc.text(li.label, lx, topY + 3.3);
      lx -= 3.6;
      doc.setFillColor(c.fill[0], c.fill[1], c.fill[2]);
      doc.setDrawColor(c.border[0], c.border[1], c.border[2]);
      doc.setLineWidth(0.22);
      doc.roundedRect(lx, topY + 0.8, 2.5, 2.5, 0.4, 0.4, 'FD');
      lx -= 3.5;
    }

    return topY + SECTION_HEAD_H;
  };

  const drawPartsTableHeader = (topY: number): number => {
    doc.setFillColor(PALETTE.surfaceHeader[0], PALETTE.surfaceHeader[1], PALETTE.surfaceHeader[2]);
    doc.rect(MARGIN_X, topY, CONTENT_W, PARTS_TABLE_HEADER_H, 'F');

    doc.setDrawColor(PALETTE.borderMedium[0], PALETTE.borderMedium[1], PALETTE.borderMedium[2]);
    doc.setLineWidth(0.25);
    doc.line(MARGIN_X, topY, RIGHT_X, topY);

    doc.setDrawColor(PALETTE.slateDark[0], PALETTE.slateDark[1], PALETTE.slateDark[2]);
    doc.setLineWidth(0.45);
    doc.line(MARGIN_X, topY + PARTS_TABLE_HEADER_H, RIGHT_X, topY + PARTS_TABLE_HEADER_H);

    const textY = topY + 4.9;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.6);
    doc.setTextColor(PALETTE.slateDark[0], PALETTE.slateDark[1], PALETTE.slateDark[2]);
    doc.text('NO.', COL.noX, textY);
    doc.text('CLIENT PART CODE', COL.partX, textY);
    doc.text('PART DESCRIPTION', COL.descX, textY);
    doc.text('REQ', COL.reqRightX, textY, { align: 'right' });
    doc.text('REC', COL.recRightX, textY, { align: 'right' });
    doc.text('REM', COL.remRightX, textY, { align: 'right' });
    doc.text('STATUS', COL.statusCenterX, textY, { align: 'center' });
    doc.text('VERIFIED BY', COL.attrX, textY);

    return topY + PARTS_TABLE_HEADER_H;
  };

  // Keep-with-next: ensure section heading + column header + first row fit cleanly before drawing
  const firstPartRowH = preparedRows[0]?.rowHeight ?? 8.5;
  if (y + SECTION_HEAD_H + PARTS_TABLE_HEADER_H + firstPartRowH > BOTTOM_SAFE_Y) {
    y = addContinuationPage(doc, pageContinuationHeaders, continuationMeta);
  }

  y = drawPartsSectionHeading(y);
  y = drawPartsTableHeader(y);

  if (preparedRows.length === 0) {
    doc.setFillColor(PALETTE.surfaceZebra[0], PALETTE.surfaceZebra[1], PALETTE.surfaceZebra[2]);
    doc.rect(MARGIN_X, y, CONTENT_W, 10, 'F');
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8);
    doc.setTextColor(PALETTE.slateMuted[0], PALETTE.slateMuted[1], PALETTE.slateMuted[2]);
    doc.text('No line items recorded on this delivery docket.', PAGE_W / 2, y + 6.2, {
      align: 'center',
    });
    y += 10;
  } else {
    for (let i = 0; i < preparedRows.length; i++) {
      const row = preparedRows[i];
      if (y + row.rowHeight > BOTTOM_SAFE_Y && y > CONT_BODY_START_Y + PARTS_TABLE_HEADER_H) {
        y = addContinuationPage(doc, pageContinuationHeaders, continuationMeta);
        y = drawPartsTableHeader(y);
      }

      const { classification, requiredQty, receivedQty, remainingQty, statusLabel } = row.classified;
      const colors = getIndicatorColors(classification);

      // Subtle alternating zebra background (with ultra-soft tint only on genuine discrepancies)
      const rowBg: RgbColor =
        classification === 'discrepancy'
          ? PALETTE.discrepancyRowTint
          : i % 2 === 1
          ? PALETTE.surfaceZebra
          : PALETTE.white;

      doc.setFillColor(rowBg[0], rowBg[1], rowBg[2]);
      doc.rect(MARGIN_X, y, CONTENT_W, row.rowHeight, 'F');

      // Thin semantic status accent strip on left edge
      doc.setFillColor(colors.accent[0], colors.accent[1], colors.accent[2]);
      doc.rect(MARGIN_X, y, COL.accentW, row.rowHeight, 'F');

      // Row hairline bottom border
      doc.setDrawColor(PALETTE.borderLight[0], PALETTE.borderLight[1], PALETTE.borderLight[2]);
      doc.setLineWidth(0.2);
      doc.line(MARGIN_X, y + row.rowHeight, RIGHT_X, y + row.rowHeight);

      const firstLineY = y + 4.4;

      // NO.
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.0);
      doc.setTextColor(PALETTE.slateBody[0], PALETTE.slateBody[1], PALETTE.slateBody[2]);
      doc.text(row.noLines, COL.noX, firstLineY);

      // PART NUMBER
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.1);
      doc.setTextColor(PALETTE.ink[0], PALETTE.ink[1], PALETTE.ink[2]);
      doc.text(row.partLines, COL.partX, firstLineY);

      // DESCRIPTION + SPEC
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.0);
      doc.setTextColor(PALETTE.slateDark[0], PALETTE.slateDark[1], PALETTE.slateDark[2]);
      doc.text(row.descLines, COL.descX, firstLineY);
      if (row.specLine) {
        const specY = firstLineY + row.descLines.length * 3.3 + 0.3;
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.2);
        doc.setTextColor(PALETTE.slateMuted[0], PALETTE.slateMuted[1], PALETTE.slateMuted[2]);
        doc.text(doc.splitTextToSize(row.specLine, COL.descW).slice(0, 1), COL.descX, specY);
      }

      // QUANTITIES (aligned cleanly to baseline)
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.4);
      doc.setTextColor(PALETTE.slateDark[0], PALETTE.slateDark[1], PALETTE.slateDark[2]);
      doc.text(String(requiredQty), COL.reqRightX, firstLineY, { align: 'right' });

      doc.setFont('helvetica', 'bold');
      doc.setTextColor(colors.text[0], colors.text[1], colors.text[2]);
      doc.text(String(receivedQty), COL.recRightX, firstLineY, { align: 'right' });

      const remColor: RgbColor =
        classification === 'discrepancy'
          ? PALETTE.discrepancyText
          : remainingQty === 0
          ? PALETTE.completedText
          : classification === 'partial'
          ? PALETTE.partialText
          : PALETTE.slateBody;
      doc.setFont('helvetica', remainingQty > 0 ? 'bold' : 'normal');
      doc.setTextColor(remColor[0], remColor[1], remColor[2]);
      doc.text(String(remainingQty), COL.remRightX, firstLineY, { align: 'right' });

      // STATUS PILL
      drawStatusBadge(
        doc,
        COL.statusCenterX,
        y + Math.max(1.5, (row.rowHeight - 4.8) / 2),
        COL.statusW,
        4.8,
        statusLabel,
        classification,
        'center',
        5.8
      );

      // VERIFIED BY / TIME
      doc.setFont('helvetica', row.attrNameLines[0] !== '—' ? 'bold' : 'normal');
      doc.setFontSize(6.5);
      doc.setTextColor(
        row.attrNameLines[0] !== '—' ? PALETTE.slateDark[0] : PALETTE.slateLight[0],
        row.attrNameLines[0] !== '—' ? PALETTE.slateDark[1] : PALETTE.slateLight[1],
        row.attrNameLines[0] !== '—' ? PALETTE.slateDark[2] : PALETTE.slateLight[2]
      );
      doc.text(row.attrNameLines, COL.attrX, firstLineY);
      if (row.attrTimeLine) {
        const tY = firstLineY + row.attrNameLines.length * 3.1 + 0.2;
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.0);
        doc.setTextColor(PALETTE.slateMuted[0], PALETTE.slateMuted[1], PALETTE.slateMuted[2]);
        doc.text(row.attrTimeLine, COL.attrX, tY);
      }

      y += row.rowHeight;
    }
  }

  // --------------------------------------------------------------------------
  // Unexpected Parts / Genuine Discrepancies Section (if any)
  // --------------------------------------------------------------------------
  if (delivery.unexpectedParts && delivery.unexpectedParts.length > 0) {
    y += 7;
    const UNEXP_HEAD_H = 6.5;
    const UNEXP_TBL_HDR_H = 6.8;

    const preparedUnexp = delivery.unexpectedParts.map((unexp, idx) => {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.9);
      const codeLines = doc.splitTextToSize(unexp.code || '—', 44);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.8);
      const noteText =
        unexp.notes || unexp.recognizedDescription || 'Scanned code did not match docket line items';
      const noteLines = doc.splitTextToSize(noteText, 64);
      const h = Math.max(7.6, Math.max(codeLines.length, noteLines.length) * 3.3 + 3.2);
      return { unexp, idx, codeLines, noteLines, h };
    });

    const firstUnexpH = preparedUnexp[0]?.h ?? 8;
    if (y + UNEXP_HEAD_H + UNEXP_TBL_HDR_H + firstUnexpH > BOTTOM_SAFE_Y) {
      y = addContinuationPage(doc, pageContinuationHeaders, continuationMeta);
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.2);
    doc.setTextColor(PALETTE.discrepancyText[0], PALETTE.discrepancyText[1], PALETTE.discrepancyText[2]);
    doc.text(
      `UNEXPECTED PARTS / DISCREPANCIES (${delivery.unexpectedParts.length})`,
      MARGIN_X,
      y + 3.2
    );
    y += UNEXP_HEAD_H;

    const drawUnexpectedHeader = (topY: number): number => {
      doc.setFillColor(254, 242, 242);
      doc.rect(MARGIN_X, topY, CONTENT_W, UNEXP_TBL_HDR_H, 'F');
      doc.setDrawColor(PALETTE.discrepancyBorder[0], PALETTE.discrepancyBorder[1], PALETTE.discrepancyBorder[2]);
      doc.setLineWidth(0.35);
      doc.line(MARGIN_X, topY, RIGHT_X, topY);
      doc.line(MARGIN_X, topY + UNEXP_TBL_HDR_H, RIGHT_X, topY + UNEXP_TBL_HDR_H);

      const ty = topY + 4.5;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.5);
      doc.setTextColor(PALETTE.discrepancyText[0], PALETTE.discrepancyText[1], PALETTE.discrepancyText[2]);
      doc.text('#', MARGIN_X + 2.5, ty);
      doc.text('CODE SCANNED', MARGIN_X + 11, ty);
      doc.text('TYPE', MARGIN_X + 58, ty);
      doc.text('TIME', MARGIN_X + 78, ty);
      doc.text('STATUS', MARGIN_X + 104, ty, { align: 'center' });
      doc.text('DETAILS / NOTES', MARGIN_X + 118, ty);
      return topY + UNEXP_TBL_HDR_H;
    };

    y = drawUnexpectedHeader(y);

    for (const row of preparedUnexp) {
      if (y + row.h > BOTTOM_SAFE_Y && y > CONT_BODY_START_Y + UNEXP_TBL_HDR_H) {
        y = addContinuationPage(doc, pageContinuationHeaders, continuationMeta);
        y = drawUnexpectedHeader(y);
      }

      const isResolved = Boolean(row.unexp.resolved);
      const cls: PdfPartClassification = isResolved ? 'outstanding' : 'discrepancy';
      const colors = getIndicatorColors(cls);

      doc.setFillColor(
        row.idx % 2 === 1 ? PALETTE.surfaceZebra[0] : PALETTE.white[0],
        row.idx % 2 === 1 ? PALETTE.surfaceZebra[1] : PALETTE.white[1],
        row.idx % 2 === 1 ? PALETTE.surfaceZebra[2] : PALETTE.white[2]
      );
      doc.rect(MARGIN_X, y, CONTENT_W, row.h, 'F');
      doc.setFillColor(colors.accent[0], colors.accent[1], colors.accent[2]);
      doc.rect(MARGIN_X, y, 1.2, row.h, 'F');
      doc.setDrawColor(PALETTE.borderLight[0], PALETTE.borderLight[1], PALETTE.borderLight[2]);
      doc.setLineWidth(0.2);
      doc.line(MARGIN_X, y + row.h, RIGHT_X, y + row.h);

      const ly = y + 4.2;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.9);
      doc.setTextColor(PALETTE.slateBody[0], PALETTE.slateBody[1], PALETTE.slateBody[2]);
      doc.text(String(row.idx + 1), MARGIN_X + 2.5, ly);

      doc.setTextColor(PALETTE.ink[0], PALETTE.ink[1], PALETTE.ink[2]);
      doc.text(row.codeLines, MARGIN_X + 11, ly);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.7);
      doc.setTextColor(PALETTE.slateBody[0], PALETTE.slateBody[1], PALETTE.slateBody[2]);
      doc.text((row.unexp.codeType || 'SCAN').toUpperCase(), MARGIN_X + 58, ly);
      doc.text(formatDateTimeCompact(row.unexp.scannedAt), MARGIN_X + 78, ly);

      drawStatusBadge(
        doc,
        MARGIN_X + 104,
        y + Math.max(1.4, (row.h - 4.6) / 2),
        20,
        4.6,
        isResolved ? 'RESOLVED' : 'DISCREPANCY',
        cls,
        'center',
        5.6
      );

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.8);
      doc.setTextColor(PALETTE.slateBody[0], PALETTE.slateBody[1], PALETTE.slateBody[2]);
      doc.text(row.noteLines, MARGIN_X + 118, ly);

      y += row.h;
    }
  }

  // --------------------------------------------------------------------------
  // Chronological Scan Attribution Audit Table (if any)
  // --------------------------------------------------------------------------
  const validScanEvents = (delivery.scanHistory || []).filter(
    (ev) => ev.status !== 'part_added' && ev.status !== 'part_edited' && ev.status !== 'part_deleted'
  );
  if (validScanEvents.length > 0) {
    y += 7.5;
    const HIST_HEAD_H = 6.5;
    const HIST_TBL_HDR_H = 6.8;

    const preparedEvents = validScanEvents.map((ev, idx) => {
      const who = (ev.employeeName || 'Workshop Operator').trim();
      const ts = formatDateTimeCompact(ev.timestamp);
      const partRef = (ev.partNumber || ev.code || '—').trim();
      const qtyTxt = ev.addedQuantity
        ? `+${ev.addedQuantity} (${ev.receivedQuantity ?? ev.addedQuantity}/${ev.requiredQuantity ?? '?'})`
        : ev.receivedQuantity !== undefined
        ? `${ev.receivedQuantity}/${ev.requiredQuantity ?? '?'}`
        : '—';

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.7);
      const partLines = doc.splitTextToSize(partRef, 44);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.6);
      const whoLines = doc.splitTextToSize(who, 34);
      const h = Math.max(7.0, Math.max(partLines.length, whoLines.length) * 3.1 + 3.0);

      let eventCls: PdfPartClassification = 'outstanding';
      if (ev.status === 'match_success' || ev.status === 'manual_ticked') {
        eventCls = 'completed';
      } else if (ev.status === 'unexpected_warning') {
        eventCls = 'discrepancy';
      } else if (ev.status === 'quantity_mismatch') {
        eventCls =
          ev.requiredQuantity !== undefined &&
          ev.receivedQuantity !== undefined &&
          ev.receivedQuantity > ev.requiredQuantity
            ? 'discrepancy'
            : 'partial';
      }

      return { ev, idx, ts, partLines, qtyTxt, whoLines, eventCls, h };
    });

    const firstEvH = preparedEvents[0]?.h ?? 7.5;
    if (y + HIST_HEAD_H + HIST_TBL_HDR_H + firstEvH > BOTTOM_SAFE_Y) {
      y = addContinuationPage(doc, pageContinuationHeaders, continuationMeta);
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.2);
    doc.setTextColor(PALETTE.ink[0], PALETTE.ink[1], PALETTE.ink[2]);
    doc.text(
      `SCAN ATTRIBUTION & AUDIT TRAIL (${validScanEvents.length} Events)`,
      MARGIN_X,
      y + 3.2
    );
    y += HIST_HEAD_H;

    const drawAuditHeader = (topY: number): number => {
      doc.setFillColor(PALETTE.surfaceHeader[0], PALETTE.surfaceHeader[1], PALETTE.surfaceHeader[2]);
      doc.rect(MARGIN_X, topY, CONTENT_W, HIST_TBL_HDR_H, 'F');
      doc.setDrawColor(PALETTE.borderMedium[0], PALETTE.borderMedium[1], PALETTE.borderMedium[2]);
      doc.setLineWidth(0.25);
      doc.line(MARGIN_X, topY, RIGHT_X, topY);
      doc.setDrawColor(PALETTE.slateDark[0], PALETTE.slateDark[1], PALETTE.slateDark[2]);
      doc.setLineWidth(0.4);
      doc.line(MARGIN_X, topY + HIST_TBL_HDR_H, RIGHT_X, topY + HIST_TBL_HDR_H);

      const ty = topY + 4.5;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.4);
      doc.setTextColor(PALETTE.slateDark[0], PALETTE.slateDark[1], PALETTE.slateDark[2]);
      doc.text('#', MARGIN_X + 2.5, ty);
      doc.text('TIMESTAMP', MARGIN_X + 11, ty);
      doc.text('PART / SCANNED CODE', MARGIN_X + 46, ty);
      doc.text('METHOD', MARGIN_X + 94, ty);
      doc.text('QUANTITY', MARGIN_X + 116, ty);
      doc.text('OPERATOR', MARGIN_X + 144, ty);
      return topY + HIST_TBL_HDR_H;
    };

    y = drawAuditHeader(y);

    for (const row of preparedEvents) {
      if (y + row.h > BOTTOM_SAFE_Y && y > CONT_BODY_START_Y + HIST_TBL_HDR_H) {
        y = addContinuationPage(doc, pageContinuationHeaders, continuationMeta);
        y = drawAuditHeader(y);
      }

      const rowBg = row.idx % 2 === 1 ? PALETTE.surfaceZebra : PALETTE.white;
      const evColors = getIndicatorColors(row.eventCls);

      doc.setFillColor(rowBg[0], rowBg[1], rowBg[2]);
      doc.rect(MARGIN_X, y, CONTENT_W, row.h, 'F');
      doc.setDrawColor(PALETTE.borderLight[0], PALETTE.borderLight[1], PALETTE.borderLight[2]);
      doc.setLineWidth(0.18);
      doc.line(MARGIN_X, y + row.h, RIGHT_X, y + row.h);

      const ly = y + 4.1;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.6);
      doc.setTextColor(PALETTE.slateMuted[0], PALETTE.slateMuted[1], PALETTE.slateMuted[2]);
      doc.text(String(row.idx + 1), MARGIN_X + 2.5, ly);
      doc.text(row.ts, MARGIN_X + 11, ly);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.7);
      doc.setTextColor(PALETTE.ink[0], PALETTE.ink[1], PALETTE.ink[2]);
      doc.text(row.partLines, MARGIN_X + 46, ly);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.5);
      doc.setTextColor(PALETTE.slateBody[0], PALETTE.slateBody[1], PALETTE.slateBody[2]);
      doc.text((row.ev.codeType || 'SCAN').toUpperCase(), MARGIN_X + 94, ly);

      doc.setFont('helvetica', 'bold');
      doc.setTextColor(evColors.text[0], evColors.text[1], evColors.text[2]);
      doc.text(row.qtyTxt, MARGIN_X + 116, ly);

      doc.setFont('helvetica', 'normal');
      doc.setTextColor(PALETTE.slateDark[0], PALETTE.slateDark[1], PALETTE.slateDark[2]);
      doc.text(row.whoLines, MARGIN_X + 144, ly);

      y += row.h;
    }
  }
}

// ============================================================================
// Public PDF Document Builders
// ============================================================================
export function createDeliveryPdfDoc(delivery: Delivery): jsPDF {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const branding = resolveActiveBusinessBranding();
  const pageContinuationHeaders = new Map<number, PageContinuationMeta>();

  renderSingleDeliveryContent(doc, delivery, branding, pageContinuationHeaders);

  const footerDocRef = `${
    delivery.name?.trim() ? `${delivery.name.trim()} · ` : ''
  }Docket #${delivery.docketNumber}  ·  ${
    delivery.supplier || 'Delivery Verification'
  }`;
  applyHeadersAndFooters(doc, branding, pageContinuationHeaders, footerDocRef);

  return doc;
}

export function createGroupPdfDoc(group: DocketGroup, memberDeliveries: Delivery[]): jsPDF {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const branding = resolveActiveBusinessBranding();
  const pageContinuationHeaders = new Map<number, PageContinuationMeta>();
  const orderedDeliveries = [...memberDeliveries];

  // Aggregate accurate classification counts across all member deliveries
  let totalPartsCount = 0;
  let completedPartsCount = 0;
  let partialPartsCount = 0;
  let outstandingPartsCount = 0;
  let discrepancyCount = 0;
  let totalReqQty = 0;
  let totalRecQty = 0;

  orderedDeliveries.forEach((d) => {
    totalPartsCount += d.parts.length;
    d.parts.forEach((p) => {
      const c = classifyPartForPdf(p);
      totalReqQty += c.requiredQty;
      totalRecQty += Math.max(0, c.receivedQty);
      if (c.classification === 'completed') completedPartsCount++;
      else if (c.classification === 'partial') partialPartsCount++;
      else if (c.classification === 'discrepancy') discrepancyCount++;
      else outstandingPartsCount++;
    });
    discrepancyCount += (d.unexpectedParts || []).filter((u) => !u.resolved).length;
  });

  const overallPct = totalPartsCount > 0 ? Math.round((completedPartsCount / totalPartsCount) * 100) : 0;

  let groupClassification: PdfPartClassification = 'outstanding';
  let groupBadgeLabel = 'OUTSTANDING · 0%';
  if (discrepancyCount > 0) {
    groupClassification = 'discrepancy';
    groupBadgeLabel = `DISCREPANCIES (${discrepancyCount})`;
  } else if (totalPartsCount > 0 && completedPartsCount === totalPartsCount) {
    groupClassification = 'completed';
    groupBadgeLabel = 'COMPLETED · 100%';
  } else if (completedPartsCount > 0 || partialPartsCount > 0) {
    groupClassification = 'partial';
    groupBadgeLabel = `PARTIAL · ${overallPct}%`;
  }

  let y = renderCommercialHeader(doc, branding, {
    documentTitle: 'DOCKET GROUP REPORT',
    referenceLine: group.name,
    subtitleLine: `${orderedDeliveries.length} Delivery Docket${orderedDeliveries.length === 1 ? '' : 's'}`,
    dateLine: `Created: ${formatReportDate(group.createdAt)}`,
    badgeLabel: groupBadgeLabel,
    badgeClassification: groupClassification,
  });

  // Group Metadata Card
  const groupNameLines = doc.splitTextToSize(group.name || '—', 58);
  const metaRow1H = Math.max(1, groupNameLines.length) * 3.8 + 1.6;
  const groupMetaH = 5.0 + metaRow1H + 5.2;

  doc.setFillColor(PALETTE.surfaceZebra[0], PALETTE.surfaceZebra[1], PALETTE.surfaceZebra[2]);
  doc.setDrawColor(PALETTE.borderLight[0], PALETTE.borderLight[1], PALETTE.borderLight[2]);
  doc.setLineWidth(0.3);
  doc.roundedRect(MARGIN_X, y, CONTENT_W, groupMetaH, 1.5, 1.5, 'FD');

  let my = y + 4.8;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(PALETTE.slateMuted[0], PALETTE.slateMuted[1], PALETTE.slateMuted[2]);
  doc.text('GROUP NAME', MARGIN_X + 3.5, my);
  doc.text('CREATED BY', MARGIN_X + 98, my);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.4);
  doc.setTextColor(PALETTE.ink[0], PALETTE.ink[1], PALETTE.ink[2]);
  doc.text(groupNameLines, MARGIN_X + 31, my);
  doc.setFont('helvetica', 'normal');
  doc.text(group.createdBy || 'Workshop Team', MARGIN_X + 126, my);

  my += metaRow1H;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(PALETTE.slateMuted[0], PALETTE.slateMuted[1], PALETTE.slateMuted[2]);
  doc.text('DOCKETS IN GROUP', MARGIN_X + 3.5, my);
  doc.text('UNITS RECEIVED', MARGIN_X + 98, my);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(PALETTE.slateDark[0], PALETTE.slateDark[1], PALETTE.slateDark[2]);
  doc.text(`${orderedDeliveries.length} Delivery Dockets`, MARGIN_X + 36, my);
  doc.setFont('helvetica', 'bold');
  doc.text(`${totalRecQty} of ${totalReqQty} total units`, MARGIN_X + 126, my);

  y += groupMetaH + 4.5;

  // Group KPI Strip (5 Cards matching single-docket visual language)
  const kpiGap = 2.5;
  const kpiW = (CONTENT_W - kpiGap * 4) / 5;
  const kpiH = 16.5;
  const groupKpis = [
    {
      label: 'TOTAL PARTS',
      value: String(totalPartsCount),
      sublabel: `${orderedDeliveries.length} dockets`,
      fill: PALETTE.white,
      border: PALETTE.borderMedium,
      valueColor: PALETTE.ink,
      labelColor: PALETTE.slateMuted,
    },
    {
      label: 'COMPLETED',
      value: String(completedPartsCount),
      sublabel: `${overallPct}% verified`,
      fill: completedPartsCount > 0 ? ([240, 253, 244] as RgbColor) : PALETTE.white,
      border: completedPartsCount > 0 ? PALETTE.completedBorder : PALETTE.borderLight,
      valueColor: completedPartsCount > 0 ? PALETTE.completedText : PALETTE.slateMuted,
      labelColor: completedPartsCount > 0 ? PALETTE.completedText : PALETTE.slateMuted,
    },
    {
      label: 'PARTIAL',
      value: String(partialPartsCount),
      sublabel: 'In progress',
      fill: partialPartsCount > 0 ? ([255, 251, 235] as RgbColor) : PALETTE.white,
      border: partialPartsCount > 0 ? PALETTE.partialBorder : PALETTE.borderLight,
      valueColor: partialPartsCount > 0 ? PALETTE.partialText : PALETTE.slateMuted,
      labelColor: partialPartsCount > 0 ? PALETTE.partialText : PALETTE.slateMuted,
    },
    {
      label: 'OUTSTANDING',
      value: String(outstandingPartsCount),
      sublabel: 'Pending scan',
      fill: PALETTE.surfaceZebra,
      border: PALETTE.borderLight,
      valueColor: PALETTE.outstandingText,
      labelColor: PALETTE.slateMuted,
    },
    {
      label: 'DISCREPANCIES',
      value: String(discrepancyCount),
      sublabel: discrepancyCount > 0 ? 'Flagged items' : 'None detected',
      fill: discrepancyCount > 0 ? ([254, 242, 242] as RgbColor) : PALETTE.white,
      border: discrepancyCount > 0 ? PALETTE.discrepancyBorder : PALETTE.borderLight,
      valueColor: discrepancyCount > 0 ? PALETTE.discrepancyText : PALETTE.slateMuted,
      labelColor: discrepancyCount > 0 ? PALETTE.discrepancyText : PALETTE.slateMuted,
    },
  ];

  groupKpis.forEach((card, idx) => {
    const cx = MARGIN_X + idx * (kpiW + kpiGap);
    doc.setFillColor(card.fill[0], card.fill[1], card.fill[2]);
    doc.setDrawColor(card.border[0], card.border[1], card.border[2]);
    doc.setLineWidth(0.3);
    doc.roundedRect(cx, y, kpiW, kpiH, 1.4, 1.4, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.2);
    doc.setTextColor(card.labelColor[0], card.labelColor[1], card.labelColor[2]);
    doc.text(card.label, cx + kpiW / 2, y + 4.4, { align: 'center' });

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11.5);
    doc.setTextColor(card.valueColor[0], card.valueColor[1], card.valueColor[2]);
    doc.text(card.value, cx + kpiW / 2, y + 10.6, { align: 'center' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.0);
    doc.setTextColor(PALETTE.slateMuted[0], PALETTE.slateMuted[1], PALETTE.slateMuted[2]);
    doc.text(card.sublabel, cx + kpiW / 2, y + 14.4, { align: 'center' });
  });

  y += kpiH + 6.5;

  // Included Dockets Summary Table
  const groupContMeta: PageContinuationMeta = {
    left: `${branding.businessName}  ·  Group: ${group.name}`,
    right: 'Included Delivery Dockets Summary (Continued)',
  };

  const SUM_HEAD_H = 6.8;
  const SUM_TBL_HDR_H = 7.2;

  const preparedSummaryRows = orderedDeliveries.map((del, idx) => {
    const clsParts = del.parts.map(classifyPartForPdf);
    const comp = clsParts.filter((c) => c.classification === 'completed').length;
    const part = clsParts.filter((c) => c.classification === 'partial').length;
    const disc =
      clsParts.filter((c) => c.classification === 'discrepancy').length +
      (del.unexpectedParts || []).filter((u) => !u.resolved).length;
    const reqU = clsParts.reduce((s, c) => s + c.requiredQty, 0);
    const recU = clsParts.reduce((s, c) => s + Math.max(0, c.receivedQty), 0);
    const delPct = del.parts.length > 0 ? Math.round((comp / del.parts.length) * 100) : 0;

    let rowCls: PdfPartClassification = 'outstanding';
    let rowStatus = 'OUTSTANDING';
    if (disc > 0) {
      rowCls = 'discrepancy';
      rowStatus = `DISCREPANCY (${disc})`;
    } else if (del.parts.length > 0 && comp === del.parts.length) {
      rowCls = 'completed';
      rowStatus = 'COMPLETED';
    } else if (comp > 0 || part > 0) {
      rowCls = 'partial';
      rowStatus = `PARTIAL · ${delPct}%`;
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    const docketCellText = del.name?.trim()
      ? `${del.docketNumber || '—'}\n${del.name.trim()}`
      : del.docketNumber || '—';
    const docketLines = doc.splitTextToSize(docketCellText, 34);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.1);
    const supLines = doc.splitTextToSize(del.supplier || '—', 52);
    const h = Math.max(8.0, Math.max(docketLines.length, supLines.length) * 3.4 + 3.4);

    return {
      del,
      idx,
      docketLines,
      supLines,
      comp,
      reqU,
      recU,
      rowCls,
      rowStatus,
      h,
    };
  });

  const firstSumRowH = preparedSummaryRows[0]?.h ?? 8;
  if (y + SUM_HEAD_H + SUM_TBL_HDR_H + firstSumRowH > BOTTOM_SAFE_Y) {
    y = addContinuationPage(doc, pageContinuationHeaders, groupContMeta);
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(PALETTE.ink[0], PALETTE.ink[1], PALETTE.ink[2]);
  doc.text('INCLUDED DELIVERY DOCKETS SUMMARY', MARGIN_X, y + 3.4);
  y += SUM_HEAD_H;

  const drawGroupSummaryHeader = (topY: number): number => {
    doc.setFillColor(PALETTE.surfaceHeader[0], PALETTE.surfaceHeader[1], PALETTE.surfaceHeader[2]);
    doc.rect(MARGIN_X, topY, CONTENT_W, SUM_TBL_HDR_H, 'F');
    doc.setDrawColor(PALETTE.borderMedium[0], PALETTE.borderMedium[1], PALETTE.borderMedium[2]);
    doc.setLineWidth(0.25);
    doc.line(MARGIN_X, topY, RIGHT_X, topY);
    doc.setDrawColor(PALETTE.slateDark[0], PALETTE.slateDark[1], PALETTE.slateDark[2]);
    doc.setLineWidth(0.45);
    doc.line(MARGIN_X, topY + SUM_TBL_HDR_H, RIGHT_X, topY + SUM_TBL_HDR_H);

    const ty = topY + 4.8;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.6);
    doc.setTextColor(PALETTE.slateDark[0], PALETTE.slateDark[1], PALETTE.slateDark[2]);
    doc.text('#', MARGIN_X + 2.5, ty);
    doc.text('DOCKET NUMBER', MARGIN_X + 10, ty);
    doc.text('CUSTOMER / SUPPLIER', MARGIN_X + 46, ty);
    doc.text('DATE', MARGIN_X + 102, ty);
    doc.text('PARTS', MARGIN_X + 135, ty, { align: 'right' });
    doc.text('UNITS', MARGIN_X + 153, ty, { align: 'right' });
    doc.text('STATUS', MARGIN_X + 169.5, ty, { align: 'center' });
    return topY + SUM_TBL_HDR_H;
  };

  y = drawGroupSummaryHeader(y);

  for (const row of preparedSummaryRows) {
    if (y + row.h > BOTTOM_SAFE_Y && y > CONT_BODY_START_Y + SUM_TBL_HDR_H) {
      y = addContinuationPage(doc, pageContinuationHeaders, groupContMeta);
      y = drawGroupSummaryHeader(y);
    }

    const colors = getIndicatorColors(row.rowCls);
    const bg: RgbColor =
      row.rowCls === 'discrepancy'
        ? PALETTE.discrepancyRowTint
        : row.idx % 2 === 1
        ? PALETTE.surfaceZebra
        : PALETTE.white;

    doc.setFillColor(bg[0], bg[1], bg[2]);
    doc.rect(MARGIN_X, y, CONTENT_W, row.h, 'F');
    doc.setFillColor(colors.accent[0], colors.accent[1], colors.accent[2]);
    doc.rect(MARGIN_X, y, 1.2, row.h, 'F');
    doc.setDrawColor(PALETTE.borderLight[0], PALETTE.borderLight[1], PALETTE.borderLight[2]);
    doc.setLineWidth(0.2);
    doc.line(MARGIN_X, y + row.h, RIGHT_X, y + row.h);

    const ly = y + 4.5;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.1);
    doc.setTextColor(PALETTE.slateBody[0], PALETTE.slateBody[1], PALETTE.slateBody[2]);
    doc.text(String(row.idx + 1), MARGIN_X + 2.5, ly);

    doc.setTextColor(PALETTE.ink[0], PALETTE.ink[1], PALETTE.ink[2]);
    doc.text(row.docketLines, MARGIN_X + 10, ly);

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(PALETTE.slateDark[0], PALETTE.slateDark[1], PALETTE.slateDark[2]);
    doc.text(row.supLines, MARGIN_X + 46, ly);

    doc.setFontSize(6.9);
    doc.setTextColor(PALETTE.slateBody[0], PALETTE.slateBody[1], PALETTE.slateBody[2]);
    doc.text(formatReportDate(row.del.deliveryDate), MARGIN_X + 102, ly);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(PALETTE.ink[0], PALETTE.ink[1], PALETTE.ink[2]);
    doc.text(`${row.comp}/${row.del.parts.length}`, MARGIN_X + 135, ly, { align: 'right' });

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(PALETTE.slateBody[0], PALETTE.slateBody[1], PALETTE.slateBody[2]);
    doc.text(`${row.recU}/${row.reqU}`, MARGIN_X + 153, ly, { align: 'right' });

    drawStatusBadge(
      doc,
      MARGIN_X + 169.5,
      y + Math.max(1.5, (row.h - 4.8) / 2),
      23,
      4.8,
      row.rowStatus,
      row.rowCls,
      'center',
      5.6
    );

    y += row.h;
  }

  // Render each member docket cleanly starting on a fresh page
  orderedDeliveries.forEach((del, idx) => {
    doc.addPage();
    renderSingleDeliveryContent(doc, del, branding, pageContinuationHeaders, {
      isSectionStartOnCurrentPage: true,
      sectionIndexLabel: `Docket ${idx + 1} of ${orderedDeliveries.length}`,
    });
  });

  const footerDocRef = `Group: ${group.name} (${orderedDeliveries.length} Docket${
    orderedDeliveries.length === 1 ? '' : 's'
  })`;
  applyHeadersAndFooters(doc, branding, pageContinuationHeaders, footerDocRef);

  return doc;
}

// ============================================================================
// Native / Safari / Browser Export & Fallback Dispatchers (Preserved Intact)
// ============================================================================
interface PalletTickNativeBridge {
  exportOrPrintPdf?: (base64Data: string, filename: string) => void;
  exportFile?: (base64Data: string, filename: string, mimeType: string) => void;
  printCurrentWebView?: (jobName: string) => void;
}

function getPalletTickNativeBridge(): PalletTickNativeBridge | null {
  if (typeof window === 'undefined') return null;
  const bridge = (window as any).PalletTickNative as PalletTickNativeBridge | undefined;
  return bridge && typeof bridge === 'object' ? bridge : null;
}

function isNativeMobileRuntime(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = (window as any).Capacitor;
  if (cap && typeof cap.isNativePlatform === 'function' && cap.isNativePlatform()) {
    return true;
  }
  return Boolean(getPalletTickNativeBridge());
}

function isAppleTouchDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  if (/iPad|iPhone|iPod/i.test(ua)) {
    return true;
  }
  const platform = navigator.platform || '';
  const maxTouchPoints = typeof navigator.maxTouchPoints === 'number' ? navigator.maxTouchPoints : 0;
  return (platform === 'MacIntel' || /Macintosh/i.test(ua)) && maxTouchPoints > 1;
}

function isAppleSafari(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return /Safari/i.test(ua) && !/Chrome|Chromium|CriOS|FxiOS|EdgiOS|OPiOS|Android/i.test(ua);
}

function isEmbeddedIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function dispatchFileExportFallback(blob: Blob, filename: string, mimeType?: string): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent('pallettick_pdf_export_ready', {
      detail: {
        blob,
        filename,
        mimeType: mimeType || blob.type || 'application/pdf',
      },
    })
  );
}

function triggerSynchronousBlobDownload(blob: Blob, filename: string): void {
  const blobUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = blobUrl;
  anchor.download = filename;
  anchor.rel = 'noopener noreferrer';
  anchor.className = 'sr-only';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  // Keep blob URL alive long enough for Safari/WebKit to finish reading the file
  window.setTimeout(() => {
    try {
      URL.revokeObjectURL(blobUrl);
    } catch {
      // Ignore revoke failure
    }
  }, 60_000);
}

function tryWebShareFile(
  blob: Blob,
  filename: string,
  mimeType: string,
  onFallback: () => void
): boolean {
  if (
    typeof navigator === 'undefined' ||
    typeof navigator.share !== 'function' ||
    typeof File === 'undefined'
  ) {
    return false;
  }

  try {
    const file = new File([blob], filename, { type: mimeType });
    if (typeof navigator.canShare === 'function' && !navigator.canShare({ files: [file] })) {
      return false;
    }

    navigator
      .share({ files: [file], title: filename })
      .catch((err: any) => {
        if (err?.name === 'AbortError') {
          return;
        }
        onFallback();
      });
    return true;
  } catch {
    return false;
  }
}

function saveOrPrintPdfDocument(doc: jsPDF, filename: string): void {
  const nativeBridge = getPalletTickNativeBridge();
  if (nativeBridge && typeof nativeBridge.exportOrPrintPdf === 'function') {
    const dataUri = doc.output('datauristring');
    nativeBridge.exportOrPrintPdf(dataUri, filename);
    return;
  }

  const pdfBlob = doc.output('blob');
  const appleTouch = isAppleTouchDevice();

  // iPhone / iPad (Safari, Chrome, Edge, Firefox, PWA) and Capacitor native:
  // Use the native Share Sheet synchronously inside the tap gesture when available;
  // otherwise provide immediate download + interactive Open/Download/Share fallback sheet.
  if (appleTouch || isNativeMobileRuntime()) {
    const startedShare = tryWebShareFile(pdfBlob, filename, 'application/pdf', () => {
      dispatchFileExportFallback(pdfBlob, filename, 'application/pdf');
    });
    if (startedShare) {
      return;
    }

    try {
      triggerSynchronousBlobDownload(pdfBlob, filename);
    } catch {
      // Fallback modal below guarantees access even if download attribute is ignored
    }
    dispatchFileExportFallback(pdfBlob, filename, 'application/pdf');
    return;
  }

  // macOS Safari & Desktop / Android browsers:
  // Avoid jsPDF.save()'s internal setTimeout(..., 0) which breaks Safari user activation.
  try {
    triggerSynchronousBlobDownload(pdfBlob, filename);
    if (isAppleSafari() && isEmbeddedIframe()) {
      dispatchFileExportFallback(pdfBlob, filename, 'application/pdf');
    }
  } catch {
    dispatchFileExportFallback(pdfBlob, filename, 'application/pdf');
  }
}

export function exportDeliveryPdf(delivery: Delivery): void {
  const doc = createDeliveryPdfDoc(delivery);
  const safeDocket = String(delivery.docketNumber || 'Docket').replace(/[^a-zA-Z0-9_-]+/g, '_');
  const bizSlug = getSafeBusinessFilenameSlug();
  const prefix = bizSlug ? `${BRANDING.exportFilePrefix}_${bizSlug}` : BRANDING.exportFilePrefix;
  const filename = `${prefix}_Report_${safeDocket}_${new Date().toISOString().slice(0, 10)}.pdf`;
  saveOrPrintPdfDocument(doc, filename);
}

export function exportGroupPdf(group: DocketGroup, memberDeliveries: Delivery[]): void {
  const doc = createGroupPdfDoc(group, memberDeliveries);
  const safeName = group.name.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 40) || 'Group';
  const bizSlug = getSafeBusinessFilenameSlug();
  const prefix = bizSlug ? `${BRANDING.exportFilePrefix}_${bizSlug}` : BRANDING.exportFilePrefix;
  const filename = `${prefix}_GroupReport_${safeName}_${new Date().toISOString().slice(0, 10)}.pdf`;
  saveOrPrintPdfDocument(doc, filename);
}

// ============================================================================
// CSV Export Functions (Preserved Intact)
// ============================================================================
export function generateDeliveryCsvContent(delivery: Delivery): string {
  const headers = [
    'Docket No.',
    'Client Part Code',
    'Item Number (Barcode)',
    'Part Description',
    'Material',
    'Thickness',
    'Required Qty',
    'Scanned Qty',
    'Remaining Qty',
    'Verification Status',
    'Colour Code',
    'Pallet Location',
    'Scanned By',
    'Scanned At',
    'Scanned Via',
    'Docket Number',
    'Docket Name',
    'Supplier',
  ];

  const rows = delivery.parts.map((p, idx) => {
    const classified = classifyPartForPdf(p);
    const scanners = formatPartScannersSummary(p, delivery.scanHistory);
    const colorName =
      classified.classification === 'completed'
        ? 'GREEN'
        : classified.classification === 'partial'
        ? 'AMBER'
        : classified.classification === 'discrepancy'
        ? 'RED'
        : 'SLATE';
    return [
      idx + 1,
      `"${p.partNumber.replace(/"/g, '""')}"`,
      `"${p.itemNumber.replace(/"/g, '""')}"`,
      `"${p.description.replace(/"/g, '""')}"`,
      `"${(p.material || '').replace(/"/g, '""')}"`,
      `"${(p.thickness || '').replace(/"/g, '""')}"`,
      classified.requiredQty,
      classified.receivedQty,
      classified.remainingQty,
      classified.statusLabel,
      colorName,
      `"${String(p.palletNumber || '').replace(/"/g, '""')}"`,
      `"${scanners.replace(/"/g, '""')}"`,
      p.scannedAt ? new Date(p.scannedAt).toISOString() : '',
      p.scannedVia ? p.scannedVia.toUpperCase() : '',
      `"${delivery.docketNumber.replace(/"/g, '""')}"`,
      `"${(delivery.name || '').replace(/"/g, '""')}"`,
      `"${delivery.supplier.replace(/"/g, '""')}"`,
    ];
  });

  return [headers.join(','), ...rows.map((r) => r.join(','))].join('\r\n');
}

export function generateScanHistoryCsvContent(delivery: Delivery): string {
  const headers = [
    'Event #',
    'Timestamp',
    'Code Scanned',
    'Code Type',
    'Result Status',
    'Matched Part #',
    'Matched Item #',
    'Required Qty',
    'Scanned Qty',
    'Scanned By',
    'Message',
  ];
  const rows = delivery.scanHistory.map((s, idx) => [
    idx + 1,
    new Date(s.timestamp).toISOString(),
    `"${s.code.replace(/"/g, '""')}"`,
    s.codeType.toUpperCase(),
    s.status.toUpperCase(),
    `"${(s.partNumber || '').replace(/"/g, '""')}"`,
    `"${(s.itemNumber || '').replace(/"/g, '""')}"`,
    s.requiredQuantity ?? '',
    s.receivedQuantity ?? '',
    `"${(s.employeeName || '').replace(/"/g, '""')}"`,
    `"${(s.message || '').replace(/"/g, '""')}"`,
  ]);
  return [headers.join(','), ...rows.map((r) => r.join(','))].join('\r\n');
}

export function generateUnexpectedPartsCsvContent(delivery: Delivery): string {
  const headers = ['#', 'Scanned At', 'Code', 'Code Type', 'Notes'];
  const rows = delivery.unexpectedParts.map((u, idx) => [
    idx + 1,
    new Date(u.scannedAt).toISOString(),
    `"${u.code.replace(/"/g, '""')}"`,
    u.codeType.toUpperCase(),
    `"${(u.notes || '').replace(/"/g, '""')}"`,
  ]);
  return [headers.join(','), ...rows.map((r) => r.join(','))].join('\r\n');
}

export function exportDeliveryCsv(delivery: Delivery): void {
  const csvContent = generateDeliveryCsvContent(delivery);
  const safeDocket = String(delivery.docketNumber || 'Docket').replace(/[^a-zA-Z0-9_-]+/g, '_');
  const filename = `${BRANDING.exportFilePrefix}_Docket_${safeDocket}_${new Date().toISOString().slice(0, 10)}.csv`;

  const nativeBridge = getPalletTickNativeBridge();
  if (nativeBridge && typeof nativeBridge.exportFile === 'function') {
    const exportFileFn = nativeBridge.exportFile.bind(nativeBridge);
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string') {
        exportFileFn(reader.result, filename, 'text/csv');
      }
    };
    reader.readAsDataURL(blob);
    return;
  }

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  if (isAppleTouchDevice() || isNativeMobileRuntime()) {
    const startedShare = tryWebShareFile(blob, filename, 'text/csv', () => {
      dispatchFileExportFallback(blob, filename, 'text/csv');
    });
    if (startedShare) {
      return;
    }
    try {
      triggerSynchronousBlobDownload(blob, filename);
    } catch {
      // Fallback sheet handles download
    }
    dispatchFileExportFallback(blob, filename, 'text/csv');
    return;
  }

  try {
    triggerSynchronousBlobDownload(blob, filename);
    if (isAppleSafari() && isEmbeddedIframe()) {
      dispatchFileExportFallback(blob, filename, 'text/csv');
    }
  } catch {
    dispatchFileExportFallback(blob, filename, 'text/csv');
  }
}
