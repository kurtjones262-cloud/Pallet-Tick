import { Delivery, DeliveryPart } from '../types/delivery';
import { parseBarcodeDocketNo, getPartDocketNumericNo } from './storage';

export interface DuplicateScanResult {
  isDuplicate: boolean;
  matchedPart: DeliveryPart | null;
  partNumber: string;
  description: string;
  itemNumber?: string;
  palletNumber?: string | number;
  scannedAt?: string;
  scannedBy?: string;
  receivedQuantity?: number;
  reason?: 'part_already_received' | 'part_number_already_received' | 'unexpected_already_scanned';
}

/**
 * Normalizes a part number for case, whitespace, and hyphen-insensitive comparison
 */
export function normalizePartCode(raw?: string | null): string {
  if (!raw) return '';
  return raw
    .trim()
    .toUpperCase()
    .replace(/[–—−]/g, '-')
    .replace(/\s*-\s*/g, '-')
    .replace(/\s+/g, ' ');
}

/**
 * STRICT DUPLICATE SCAN PREVENTION
 *
 * Core requirement:
 * A part that has already been successfully scanned into the current delivery/pallet must not be allowed to be scanned again.
 *
 * 1. Checks whether a scanned QR code or barcode matches an already-received part in the current delivery.
 * 2. Identifies duplicates using the part's unique identifier/part number, not just raw barcode data.
 * 3. Returns duplicate details for the prominent RED duplicate warning popup.
 * 4. Ensures duplicate detection happens before any database writes or quantity increments.
 */
export function detectDuplicateScan(
  delivery: Delivery | null | undefined,
  scannedCode: string,
  detectedPartNumber?: string
): DuplicateScanResult {
  if (!delivery || (!scannedCode && !detectedPartNumber)) {
    return { isDuplicate: false, matchedPart: null, partNumber: '', description: '' };
  }

  const cleaned = (scannedCode || '').trim().replace(/^\*+|\*+$/g, '').trim();
  const cleanNorm = normalizePartCode(cleaned);
  const detectedNorm = normalizePartCode(detectedPartNumber);
  const parsedBarcode = parseBarcodeDocketNo(cleaned);

  const GENERIC_DESC = new Set([
    'LASER CUT PART',
    'UNSPECIFIED PART',
    'UNLISTED PART',
    'PART',
    'N/A',
    'NONE',
  ]);

  // 1. Identify all parts on the delivery matching this scan (by Client Part Code, Part Description, or Docket No.)
  let matchingParts: DeliveryPart[] = [];

  // 1a. If an explicit detected part number was passed (e.g. from OCR label)
  if (detectedNorm) {
    matchingParts = delivery.parts.filter(
      (p) => normalizePartCode(p.partNumber) === detectedNorm
    );
  }

  // 1b. Exact Client Part Code match
  if (matchingParts.length === 0 && cleanNorm) {
    matchingParts = delivery.parts.filter(
      (p) => normalizePartCode(p.partNumber) === cleanNorm
    );
  }

  // 1c. Exact Part Description match
  if (matchingParts.length === 0 && cleanNorm && !GENERIC_DESC.has(cleanNorm)) {
    matchingParts = delivery.parts.filter((p) => {
      const descNorm = normalizePartCode(p.description);
      return descNorm.length >= 2 && !GENERIC_DESC.has(descNorm) && descNorm === cleanNorm;
    });
  }

  // 1d. Structured QR payload match (contains Client Part Code or Part Description token)
  if (matchingParts.length === 0 && cleanNorm) {
    matchingParts = delivery.parts.filter((p) => {
      const pnNorm = normalizePartCode(p.partNumber);
      if (pnNorm.length >= 3 && cleanNorm.includes(pnNorm)) return true;
      const descNorm = normalizePartCode(p.description);
      return descNorm.length >= 4 && !GENERIC_DESC.has(descNorm) && cleanNorm.includes(descNorm);
    });
  }

  // 1e. Laser Central Barcode format "######-<No>" extracting sequential item line <No>
  if (matchingParts.length === 0 && parsedBarcode.hasDashFormat && parsedBarcode.numericNo !== null) {
    matchingParts = delivery.parts.filter((p) => {
      const numNo = getPartDocketNumericNo(p);
      return numNo !== null && numNo === parsedBarcode.numericNo;
    });
  }

  // 1f. Item number direct match (e.g. "ITM-003", "3", or "123456-03")
  if (matchingParts.length === 0 && cleanNorm) {
    matchingParts = delivery.parts.filter((p) => {
      const rawItm = normalizePartCode(p.itemNumber);
      if (!rawItm) return false;
      return (
        rawItm === cleanNorm ||
        rawItm.replace(/^ITM-0*/, '') === cleanNorm ||
        rawItm.replace(/^NO\.?\s*0*/, '') === cleanNorm
      );
    });
  }

  // 1g. Numeric item line match
  if (matchingParts.length === 0 && parsedBarcode.numericNo !== null) {
    matchingParts = delivery.parts.filter((p) => {
      const numNo = getPartDocketNumericNo(p);
      return numNo !== null && numNo === parsedBarcode.numericNo;
    });
  }

  // 2. Only flag as duplicate when EVERY matching docket row is already received/completed.
  // If any matching row is still outstanding (including repeated occurrences of the same part with different quantities),
  // allow scanning to proceed to that remaining occurrence.
  if (matchingParts.length > 0) {
    const isPartRowCompleted = (p: DeliveryPart): boolean => {
      const req = Math.max(1, p.quantity ?? 1);
      if (p.status === 'received') {
        const rec = typeof p.receivedQuantity === 'number' ? p.receivedQuantity : req;
        return rec >= req;
      }
      return false;
    };

    const hasRemainingOpenRow = matchingParts.some((p) => !isPartRowCompleted(p));
    if (!hasRemainingOpenRow) {
      const alreadyReceivedInstance = matchingParts[0];
      const matchingHistoryEvent = (delivery.scanHistory || []).find(
        (ev) =>
          ev.partId === alreadyReceivedInstance.id &&
          ev.status !== 'undo_performed' &&
          ev.employeeName
      );

      return {
        isDuplicate: true,
        matchedPart: alreadyReceivedInstance,
        partNumber: alreadyReceivedInstance.partNumber,
        description: alreadyReceivedInstance.description || '',
        itemNumber: alreadyReceivedInstance.itemNumber,
        palletNumber: alreadyReceivedInstance.palletNumber,
        scannedAt: alreadyReceivedInstance.scannedAt,
        scannedBy:
          alreadyReceivedInstance.lastScannedByName ||
          matchingHistoryEvent?.employeeName ||
          undefined,
        receivedQuantity: alreadyReceivedInstance.receivedQuantity,
        reason: 'part_already_received',
      };
    }
  }

  // 3. Check if this code was already scanned previously as an unlisted/unexpected part in this delivery
  if (cleanNorm) {
    const alreadyUnexpected = (delivery.unexpectedParts || []).find(
      (u) => normalizePartCode(u.code) === cleanNorm
    );
    if (alreadyUnexpected) {
      return {
        isDuplicate: true,
        matchedPart: null,
        partNumber: alreadyUnexpected.code,
        description:
          alreadyUnexpected.recognizedDescription ||
          alreadyUnexpected.notes ||
          'Unlisted item previously scanned into this delivery',
        scannedAt: alreadyUnexpected.scannedAt,
        receivedQuantity: alreadyUnexpected.recognizedQuantity ?? 1,
        reason: 'unexpected_already_scanned',
      };
    }
  }

  return { isDuplicate: false, matchedPart: null, partNumber: '', description: '' };
}
