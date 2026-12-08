/**
 * PalletTick Dashboard Aggregate Metrics Calculator
 *
 * Pure, testable aggregate statistics computed strictly from real delivery,
 * part, and scan history records. Never hardcodes or fabricates figures.
 */

import type { Delivery, ScanStatusType } from '../types/delivery';
import { getPartVerificationState } from './storage';
import { getLocalDayRange } from './scanningTimeTracker';

export interface DashboardOverviewStats {
  /** Sum of verified/received part units across all deliveries */
  totalPartsProcessed: number;
  /** Total number of deliveries on record */
  totalDeliveries: number;
  /** Completed scan events recorded during the current local calendar day */
  scansCompletedToday: number;
  /** Aggregate verification rate (0-100), or null when no parts exist yet */
  overallVerificationRate: number | null;
  /** Total required units across all deliveries (used as denominator context) */
  totalRequiredUnits: number;
  /** Count of completed deliveries */
  completedDeliveries: number;
}

const COMPLETED_SCAN_STATUSES = new Set<ScanStatusType>([
  'match_success',
  'quantity_mismatch',
  'manual_ticked',
]);

export function computeDashboardOverviewStats(
  deliveries: Delivery[],
  now: Date = new Date()
): DashboardOverviewStats {
  const safeDeliveries = Array.isArray(deliveries) ? deliveries : [];
  const { startMs: todayStartMs, endMs: todayEndMs } = getLocalDayRange(now);

  let totalPartsProcessed = 0;
  let totalRequiredUnits = 0;
  let totalVerifiedUnitsCapped = 0;
  let scansCompletedToday = 0;
  let completedDeliveries = 0;

  for (const delivery of safeDeliveries) {
    if (!delivery) continue;
    const parts = Array.isArray(delivery.parts) ? delivery.parts : [];
    let receivedLines = 0;

    for (const part of parts) {
      const vState = getPartVerificationState(part);
      totalRequiredUnits += vState.requiredQty;

      if (part.status === 'received' || vState.receivedQty > 0) {
        totalPartsProcessed += vState.receivedQty;
        totalVerifiedUnitsCapped += Math.min(vState.receivedQty, vState.requiredQty);
      }

      if (part.status === 'received' || vState.receivedQty >= vState.requiredQty) {
        receivedLines += 1;
      }
    }

    if (
      delivery.status === 'completed' ||
      (parts.length > 0 && receivedLines === parts.length)
    ) {
      completedDeliveries += 1;
    }

    const scanHistory = Array.isArray(delivery.scanHistory) ? delivery.scanHistory : [];
    for (const ev of scanHistory) {
      if (!ev || !ev.timestamp) continue;
      if (!COMPLETED_SCAN_STATUSES.has(ev.status)) continue;
      const evMs = Date.parse(ev.timestamp);
      if (Number.isFinite(evMs) && evMs >= todayStartMs && evMs < todayEndMs) {
        scansCompletedToday += 1;
      }
    }
  }

  const overallVerificationRate =
    totalRequiredUnits > 0
      ? Math.min(100, Math.round((totalVerifiedUnitsCapped / totalRequiredUnits) * 100))
      : null;

  return {
    totalPartsProcessed,
    totalDeliveries: safeDeliveries.length,
    scansCompletedToday,
    overallVerificationRate,
    totalRequiredUnits,
    completedDeliveries,
  };
}
