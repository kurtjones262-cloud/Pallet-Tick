import { Delivery, DeliveryPart } from '../types/delivery';
import {
  normalizePartCodeForMatch,
  sanitizeScannedPayload,
  doesPartNumberMatchPayload,
  doesDescriptionMatchPayload,
  matchPartsListCanonical,
} from './partMatching';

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
 * Normalizes a part number for case, whitespace, invisible-character, and hyphen-insensitive comparison
 */
export function normalizePartCode(raw?: string | null): string {
  return normalizePartCodeForMatch(raw);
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

  const cleaned = sanitizeScannedPayload(scannedCode || '');
  const cleanNorm = normalizePartCodeForMatch(cleaned);
  const detectedClean = sanitizeScannedPayload(detectedPartNumber || '');

  // 1. Identify all parts on the delivery matching this scan
  let matchingParts: DeliveryPart[] = [];

  // 1a. If an explicit detected part number was passed (e.g. from OCR label)
  if (detectedClean) {
    matchingParts = (delivery.parts || []).filter(
      (p) =>
        doesPartNumberMatchPayload(p, detectedClean) ||
        doesDescriptionMatchPayload(p, detectedClean)
    );
  }

  // 1b. Canonical matching against scanned code (handles exact part, revision, description, item no, docket barcode, invisible chars)
  if (matchingParts.length === 0 && cleaned) {
    matchingParts = matchPartsListCanonical(delivery.parts || [], cleaned).map((m) => m.part);
  }

  // 1c. Fallback: check previously recorded scannedCode values on already-received parts
  if (matchingParts.length === 0 && cleanNorm) {
    matchingParts = (delivery.parts || []).filter(
      (p) => p.scannedCode && normalizePartCodeForMatch(p.scannedCode) === cleanNorm
    );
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
      (u) => normalizePartCodeForMatch(u.code) === cleanNorm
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
