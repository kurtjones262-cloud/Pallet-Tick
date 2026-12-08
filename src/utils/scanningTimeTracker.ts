/**
 * PalletTick Active Scanning Time Tracker & Analytics Engine
 *
 * Exclusively tracks genuine active scanning time for the PalletTick Dashboard.
 * - Uses monotonic elapsed clocks within active segments to resist device clock jumps.
 * - Aligns UTC timestamps with server time whenever server timestamps are available.
 * - Excludes idle periods, pauses, stopped scanner states, and backgrounded app time.
 * - Merges overlapping intervals so concurrent or replayed sessions are never double-counted.
 * - Recovers cleanly from abrupt app closures via periodic checkpointing.
 * - Persists offline-first in localStorage and synchronises automatically when online.
 */

import type { Delivery } from '../types/delivery';

export type ScanningTimePeriod = 'latest' | 'today' | 'week' | 'month';

export type ScanningSessionStatus = 'active' | 'paused' | 'completed' | 'interrupted';

export type ScanningSyncStatus = 'pending' | 'synced';

export interface ActiveInterval {
  /** Epoch ms (server-aligned when available) */
  startMs: number;
  /** Epoch ms (server-aligned when available) */
  endMs: number;
}

export interface ScanningSessionRecord {
  id: string;
  businessId?: string | null;
  deliveryId: string | null;
  deliveryIds: string[];
  groupId: string | null;
  userId: string | null;
  employeeName: string | null;
  startedAt: string;
  endedAt: string | null;
  lastHeartbeatAt: string;
  activeDurationMs: number;
  intervals: ActiveInterval[];
  status: ScanningSessionStatus;
  syncStatus: ScanningSyncStatus;
  clientClockOffsetMs?: number;
  serverReceivedAt?: string | null;
  updatedAt: string;
}

export interface ScanningPeriodResult {
  period: ScanningTimePeriod;
  /** Total active milliseconds across merged non-overlapping intervals, or null if unavailable */
  durationMs: number | null;
  /** Formatted duration string (e.g., "35m", "1h 25m", "8h 42m") or null when unavailable */
  formatted: string | null;
  /** True only when real recorded scanning session data exists for this period */
  available: boolean;
  /** Concise descriptive subtitle explaining what the displayed figure represents */
  subtitle: string;
  /** Number of sessions contributing to this metric */
  sessionCount: number;
}

export interface ScanningTimeSummary {
  latest: ScanningPeriodResult;
  today: ScanningPeriodResult;
  week: ScanningPeriodResult;
  month: ScanningPeriodResult;
  hasAnyRecordedSessions: boolean;
}

export const SCANNING_SESSIONS_STORAGE_KEY = 'pallettick_scanning_sessions_v1';
export const SCANNING_SESSIONS_UPDATED_EVENT = 'pallettick_scanning_sessions_updated';

/**
 * Inactivity threshold: if the scanner stays open with zero scan/shutter/touch/key activity
 * for 90 seconds, active accumulation pauses at the last genuine activity timestamp
 * (plus a short 10s grace buffer for reading a label).
 */
export const DEFAULT_IDLE_TIMEOUT_MS = 90_000;
export const DEFAULT_IDLE_GRACE_MS = 10_000;
export const CHECKPOINT_INTERVAL_MS = 5_000;
const STALE_SESSION_RECOVERY_MS = 30_000;
const MAX_STORED_SESSIONS = 1_500;

let serverClockOffsetMs = 0;
let hasServerClockSync = false;

/**
 * Updates the estimated offset between the server's clock and the local device clock.
 * Only accepts valid ISO timestamps; applies a gentle clamp against absurd skew (>30d).
 */
export function updateServerClockOffset(serverIsoTimestamp?: string | null): void {
  if (!serverIsoTimestamp || typeof serverIsoTimestamp !== 'string') return;
  const serverMs = Date.parse(serverIsoTimestamp);
  if (!Number.isFinite(serverMs)) return;
  const rawOffset = serverMs - Date.now();
  // Guard against corrupted timestamps (> 365 days off)
  if (Math.abs(rawOffset) > 365 * 24 * 60 * 60 * 1000) return;
  serverClockOffsetMs = rawOffset;
  hasServerClockSync = true;
}

export function getServerClockOffsetMs(): number {
  return serverClockOffsetMs;
}

export function hasAlignedServerClock(): boolean {
  return hasServerClockSync;
}

export function getAlignedNowMs(): number {
  return Date.now() + serverClockOffsetMs;
}

function getMonotonicMs(): number {
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
    return performance.now();
  }
  return Date.now();
}

/**
 * Normalizes and merges overlapping or adjacent active intervals so double-counting
 * across overlapping sessions, concurrent tabs, or replayed records is impossible.
 */
export function mergeActiveIntervals(intervals: ActiveInterval[]): ActiveInterval[] {
  const valid = intervals
    .filter(
      (iv) =>
        iv &&
        Number.isFinite(iv.startMs) &&
        Number.isFinite(iv.endMs) &&
        iv.endMs > iv.startMs
    )
    .map((iv) => ({ startMs: Math.floor(iv.startMs), endMs: Math.floor(iv.endMs) }))
    .sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs);

  if (valid.length === 0) return [];

  const merged: ActiveInterval[] = [valid[0]];
  for (let i = 1; i < valid.length; i++) {
    const next = valid[i];
    const last = merged[merged.length - 1];
    if (next.startMs <= last.endMs) {
      if (next.endMs > last.endMs) {
        last.endMs = next.endMs;
      }
    } else {
      merged.push(next);
    }
  }
  return merged;
}

/**
 * Clamps intervals strictly to [rangeStartMs, rangeEndMs) and merges any overlaps.
 */
export function clampIntervalsToRange(
  intervals: ActiveInterval[],
  rangeStartMs: number,
  rangeEndMs: number
): ActiveInterval[] {
  if (!Number.isFinite(rangeStartMs) || !Number.isFinite(rangeEndMs) || rangeEndMs <= rangeStartMs) {
    return [];
  }
  const clipped: ActiveInterval[] = [];
  for (const iv of intervals) {
    if (!iv || !Number.isFinite(iv.startMs) || !Number.isFinite(iv.endMs)) continue;
    const startMs = Math.max(iv.startMs, rangeStartMs);
    const endMs = Math.min(iv.endMs, rangeEndMs);
    if (endMs > startMs) {
      clipped.push({ startMs, endMs });
    }
  }
  return mergeActiveIntervals(clipped);
}

export function sumIntervalsDurationMs(intervals: ActiveInterval[]): number {
  const merged = mergeActiveIntervals(intervals);
  let total = 0;
  for (const iv of merged) {
    total += iv.endMs - iv.startMs;
  }
  return total;
}

/**
 * Local calendar day range: [00:00:00.000 today, 00:00:00.000 tomorrow)
 */
export function getLocalDayRange(now: Date = new Date()): { startMs: number; endMs: number } {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0, 0);
  return { startMs: start.getTime(), endMs: end.getTime() };
}

/**
 * Local calendar week range (Monday 00:00:00.000 through Sunday 23:59:59.999)
 */
export function getLocalWeekRange(now: Date = new Date()): { startMs: number; endMs: number } {
  // JS getDay(): 0 = Sun, 1 = Mon, ..., 6 = Sat -> daysSinceMonday: Mon=0, ..., Sun=6
  const daysSinceMonday = (now.getDay() + 6) % 7;
  const start = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() - daysSinceMonday,
    0,
    0,
    0,
    0
  );
  const end = new Date(
    start.getFullYear(),
    start.getMonth(),
    start.getDate() + 7,
    0,
    0,
    0,
    0
  );
  return { startMs: start.getTime(), endMs: end.getTime() };
}

/**
 * Local calendar month range: [1st 00:00:00.000, 1st of next month 00:00:00.000)
 */
export function getLocalMonthRange(now: Date = new Date()): { startMs: number; endMs: number } {
  const start = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
  const end = new Date(now.getFullYear(), now.getMonth() + 1, 1, 0, 0, 0, 0);
  return { startMs: start.getTime(), endMs: end.getTime() };
}

/**
 * Formats active scanning duration cleanly:
 * - null -> null (unavailable)
 * - 1s..59s -> "< 1m"
 * - 60s..59m -> "35m"
 * - >= 60m -> "1h 25m", "8h 42m", "24h 15m" (or "2h" when minutes === 0)
 */
export function formatScanningDuration(durationMs: number | null): string | null {
  if (durationMs === null || !Number.isFinite(durationMs) || durationMs < 0) {
    return null;
  }
  const totalSeconds = Math.round(durationMs / 1000);
  if (totalSeconds <= 0) {
    return '0m';
  }
  if (totalSeconds < 60) {
    return '< 1m';
  }
  const totalMinutes = Math.round(durationMs / 60_000);
  if (totalMinutes < 60) {
    return `${totalMinutes}m`;
  }
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`;
}

/**
 * Collects effective intervals for a session. If a session is stored with intervals, uses them.
 * Never fabricates intervals from start/end wall-clock timestamps if intervals are missing.
 */
function getSessionIntervals(session: ScanningSessionRecord): ActiveInterval[] {
  if (!session || !Array.isArray(session.intervals)) return [];
  return mergeActiveIntervals(session.intervals);
}

/**
 * Computes Scanning Time Analytics for Latest, Today, Week (Mon–Sun), and Month
 * in the user's local timezone.
 *
 * Rules:
 * - Latest: Strictly the most recently COMPLETED delivery (`status === 'completed'`).
 *   Never uses an active/unfinished docket.
 * - Today / Week / Month: Clamps and merges overlapping active intervals in local timezone.
 * - Never fabricates historical data: returns `available: false` when no recorded
 *   active scanning session data exists.
 */
export function computeScanningTimeSummary(
  sessions: ScanningSessionRecord[],
  deliveries: Delivery[],
  now: Date = new Date()
): ScanningTimeSummary {
  const validSessions = Array.isArray(sessions) ? sessions : [];
  const validDeliveries = Array.isArray(deliveries) ? deliveries : [];

  const allSessionIntervals: ActiveInterval[] = [];
  let hasAnyRecordedSessions = false;

  for (const s of validSessions) {
    const ivs = getSessionIntervals(s);
    if (ivs.length > 0) {
      hasAnyRecordedSessions = true;
      allSessionIntervals.push(...ivs);
    }
  }

  // 1. LATEST: Most recently completed docket ONLY (never active/unfinished)
  const completedDeliveries = validDeliveries
    .filter((d) => d && d.status === 'completed')
    .sort((a, b) => {
      const timeA = Date.parse(a.updatedAt || a.createdAt || '') || 0;
      const timeB = Date.parse(b.updatedAt || b.createdAt || '') || 0;
      return timeB - timeA;
    });

  const latestCompleted = completedDeliveries[0] || null;
  let latestResult: ScanningPeriodResult;

  if (!latestCompleted) {
    latestResult = {
      period: 'latest',
      durationMs: null,
      formatted: null,
      available: false,
      subtitle: 'No completed deliveries yet',
      sessionCount: 0,
    };
  } else {
    const matchingSessions = validSessions.filter((s) => {
      if (s.deliveryId === latestCompleted.id) return true;
      if (Array.isArray(s.deliveryIds) && s.deliveryIds.includes(latestCompleted.id)) return true;
      return false;
    });
    const latestIntervals: ActiveInterval[] = [];
    for (const s of matchingSessions) {
      latestIntervals.push(...getSessionIntervals(s));
    }
    const mergedLatest = mergeActiveIntervals(latestIntervals);
    const latestDurationMs = sumIntervalsDurationMs(mergedLatest);

    if (mergedLatest.length === 0 || latestDurationMs <= 0) {
      latestResult = {
        period: 'latest',
        durationMs: null,
        formatted: null,
        available: false,
        subtitle: 'No scanning time recorded for the most recent completed delivery',
        sessionCount: 0,
      };
    } else {
      latestResult = {
        period: 'latest',
        durationMs: latestDurationMs,
        formatted: formatScanningDuration(latestDurationMs),
        available: true,
        subtitle: 'Active scanning time on the most recently completed delivery',
        sessionCount: matchingSessions.length,
      };
    }
  }

  // Helper for calendar ranges
  const buildRangeResult = (
    period: 'today' | 'week' | 'month',
    range: { startMs: number; endMs: number },
    activeSubtitle: string,
    emptySubtitle: string
  ): ScanningPeriodResult => {
    const clippedAll = clampIntervalsToRange(allSessionIntervals, range.startMs, range.endMs);
    const durationMs = sumIntervalsDurationMs(clippedAll);

    let contributingSessions = 0;
    for (const s of validSessions) {
      const ivs = clampIntervalsToRange(getSessionIntervals(s), range.startMs, range.endMs);
      if (ivs.length > 0) contributingSessions++;
    }

    if (clippedAll.length === 0 || durationMs <= 0) {
      return {
        period,
        durationMs: null,
        formatted: null,
        available: false,
        subtitle: emptySubtitle,
        sessionCount: 0,
      };
    }

    return {
      period,
      durationMs,
      formatted: formatScanningDuration(durationMs),
      available: true,
      subtitle: activeSubtitle,
      sessionCount: contributingSessions,
    };
  };

  const today = buildRangeResult(
    'today',
    getLocalDayRange(now),
    'Active scanning time recorded today',
    'No scanning time recorded today'
  );

  const week = buildRangeResult(
    'week',
    getLocalWeekRange(now),
    'Active scanning time from Monday to Sunday',
    'No scanning time recorded this week'
  );

  const month = buildRangeResult(
    'month',
    getLocalMonthRange(now),
    `Active scanning time in ${now.toLocaleDateString(undefined, { month: 'long' })}`,
    `No scanning time recorded in ${now.toLocaleDateString(undefined, { month: 'long' })}`
  );

  return {
    latest: latestResult,
    today,
    week,
    month,
    hasAnyRecordedSessions,
  };
}

// ============================================================================
// LOCAL PERSISTENCE & OFFLINE-FIRST STORAGE
// ============================================================================

const ACTIVE_BUSINESS_KEY = 'pallettick_active_business_id';

function getScanningBusinessScope(): string {
  try {
    if (typeof localStorage !== 'undefined') {
      const val = localStorage.getItem(ACTIVE_BUSINESS_KEY);
      if (val && val.trim()) return val.trim();
    }
  } catch {
    // ignore
  }
  return 'biz_default';
}

function getScopedScanningSessionsKey(): string {
  return `${SCANNING_SESSIONS_STORAGE_KEY}::${getScanningBusinessScope()}`;
}

export function notifyScanningSessionsScopeChanged(): void {
  notifySessionsUpdated();
}

function notifySessionsUpdated(): void {
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent(SCANNING_SESSIONS_UPDATED_EVENT));
  }
}

export function getStoredScanningSessions(): ScanningSessionRecord[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const scope = getScanningBusinessScope();
    let raw = localStorage.getItem(`${SCANNING_SESSIONS_STORAGE_KEY}::${scope}`);
    if (!raw && scope === 'biz_default') {
      raw = localStorage.getItem(SCANNING_SESSIONS_STORAGE_KEY);
    }
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (s) =>
          s &&
          typeof s.id === 'string' &&
          Array.isArray(s.intervals) &&
          (!s.businessId || s.businessId === scope)
      )
      .map((s) => {
        const merged = mergeActiveIntervals(s.intervals);
        return {
          ...s,
          businessId: typeof s.businessId === 'string' ? s.businessId : scope,
          deliveryId: typeof s.deliveryId === 'string' ? s.deliveryId : null,
          deliveryIds: Array.isArray(s.deliveryIds)
            ? Array.from(new Set(s.deliveryIds.filter((id: unknown) => typeof id === 'string')))
            : s.deliveryId
            ? [s.deliveryId]
            : [],
          groupId: typeof s.groupId === 'string' ? s.groupId : null,
          userId: typeof s.userId === 'string' ? s.userId : null,
          employeeName: typeof s.employeeName === 'string' ? s.employeeName : null,
          intervals: merged,
          activeDurationMs: sumIntervalsDurationMs(merged),
          syncStatus: s.syncStatus === 'synced' ? 'synced' : 'pending',
        } as ScanningSessionRecord;
      });
  } catch {
    return [];
  }
}

export function saveStoredScanningSessions(sessions: ScanningSessionRecord[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const scope = getScanningBusinessScope();
    const sorted = [...sessions]
      .map((s) => ({ ...s, businessId: s.businessId || scope }))
      .sort((a, b) => (Date.parse(b.updatedAt || b.startedAt) || 0) - (Date.parse(a.updatedAt || a.startedAt) || 0))
      .slice(0, MAX_STORED_SESSIONS);
    localStorage.setItem(getScopedScanningSessionsKey(), JSON.stringify(sorted));
    notifySessionsUpdated();
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function upsertStoredScanningSession(record: ScanningSessionRecord): void {
  const existing = getStoredScanningSessions();
  const idx = existing.findIndex((s) => s.id === record.id);
  const normalizedIntervals = mergeActiveIntervals(record.intervals);
  const normalized: ScanningSessionRecord = {
    ...record,
    intervals: normalizedIntervals,
    activeDurationMs: sumIntervalsDurationMs(normalizedIntervals),
  };
  if (idx >= 0) {
    existing[idx] = normalized;
  } else {
    existing.unshift(normalized);
  }
  saveStoredScanningSessions(existing);
}

export function getPendingScanningSessionsCount(): number {
  return getStoredScanningSessions().filter(
    (s) => s.syncStatus !== 'synced' && s.activeDurationMs > 0
  ).length;
}

/**
 * Merges server-retrieved sessions with local storage without losing any unsynced
 * offline sessions or an active in-progress local session.
 */
export function mergeServerScanningSessions(
  serverSessions: ScanningSessionRecord[]
): ScanningSessionRecord[] {
  const localSessions = getStoredScanningSessions();
  const byId = new Map<string, ScanningSessionRecord>();

  for (const srv of serverSessions) {
    if (!srv || typeof srv.id !== 'string') continue;
    const mergedIntervals = mergeActiveIntervals(srv.intervals || []);
    byId.set(srv.id, {
      ...srv,
      deliveryId: srv.deliveryId ?? null,
      deliveryIds: Array.isArray(srv.deliveryIds)
        ? srv.deliveryIds
        : srv.deliveryId
        ? [srv.deliveryId]
        : [],
      groupId: srv.groupId ?? null,
      userId: srv.userId ?? null,
      employeeName: srv.employeeName ?? null,
      intervals: mergedIntervals,
      activeDurationMs: sumIntervalsDurationMs(mergedIntervals),
      syncStatus: 'synced',
    });
  }

  for (const loc of localSessions) {
    const existingSrv = byId.get(loc.id);
    if (!existingSrv) {
      byId.set(loc.id, loc);
      continue;
    }
    // Keep whichever version has more recorded intervals or a newer updatedAt
    const locTime = Date.parse(loc.updatedAt || loc.startedAt) || 0;
    const srvTime = Date.parse(existingSrv.updatedAt || existingSrv.startedAt) || 0;
    const unionIntervals = mergeActiveIntervals([...existingSrv.intervals, ...loc.intervals]);
    const unionDuration = sumIntervalsDurationMs(unionIntervals);

    if (loc.status === 'active' || (loc.syncStatus === 'pending' && locTime > srvTime)) {
      byId.set(loc.id, {
        ...loc,
        deliveryIds: Array.from(new Set([...existingSrv.deliveryIds, ...loc.deliveryIds])),
        intervals: unionIntervals,
        activeDurationMs: unionDuration,
      });
    } else {
      byId.set(loc.id, {
        ...existingSrv,
        deliveryIds: Array.from(new Set([...existingSrv.deliveryIds, ...loc.deliveryIds])),
        intervals: unionIntervals,
        activeDurationMs: unionDuration,
        syncStatus: unionDuration > existingSrv.activeDurationMs ? 'pending' : 'synced',
      });
    }
  }

  const mergedList = Array.from(byId.values());
  saveStoredScanningSessions(mergedList);
  return mergedList;
}

/**
 * Recovers any interrupted sessions left in 'active' state due to abrupt app closure,
 * browser crash, or OS kill. Finalizes them cleanly at their last recorded interval end
 * so closed-app time is NEVER counted as scanning time.
 */
export function recoverInterruptedSessions(
  nowMs: number = getAlignedNowMs(),
  activeSessionIdToSkip?: string | null
): number {
  const sessions = getStoredScanningSessions();
  let recoveredCount = 0;

  const updated = sessions.map((s) => {
    if (s.status !== 'active' && s.status !== 'paused') return s;
    if (activeSessionIdToSkip && s.id === activeSessionIdToSkip) return s;

    const lastBeat = Date.parse(s.lastHeartbeatAt || s.updatedAt || s.startedAt) || 0;
    if (nowMs - lastBeat < STALE_SESSION_RECOVERY_MS) {
      return s;
    }

    const merged = mergeActiveIntervals(s.intervals);
    const lastEndMs =
      merged.length > 0 ? merged[merged.length - 1].endMs : lastBeat || Date.parse(s.startedAt);
    recoveredCount++;
    return {
      ...s,
      status: 'interrupted' as ScanningSessionStatus,
      endedAt: new Date(lastEndMs).toISOString(),
      intervals: merged,
      activeDurationMs: sumIntervalsDurationMs(merged),
      syncStatus: 'pending' as ScanningSyncStatus,
      updatedAt: new Date(lastEndMs).toISOString(),
    };
  });

  if (recoveredCount > 0) {
    saveStoredScanningSessions(updated);
  }
  return recoveredCount;
}

// ============================================================================
// ACTIVE SCANNING SESSION CONTROLLER (LIVE LIFECYCLE TRACKER)
// ============================================================================

export interface StartScanningSessionParams {
  deliveryId?: string | null;
  deliveryIds?: string[];
  groupId?: string | null;
  userId?: string | null;
  employeeName?: string | null;
}

export class ActiveScanningSessionController {
  private currentSession: ScanningSessionRecord | null = null;
  private activeSegmentStartAlignedMs: number | null = null;
  private activeSegmentStartMonotonicMs: number | null = null;
  private lastActivityMonotonicMs: number = 0;
  private isPaused = false;
  private idleTimeoutMs: number;
  private idleGraceMs: number;
  private checkpointTimer: ReturnType<typeof setInterval> | null = null;
  private syncHandler: ((records: ScanningSessionRecord[]) => Promise<void>) | null = null;

  constructor(options?: { idleTimeoutMs?: number; idleGraceMs?: number }) {
    this.idleTimeoutMs = options?.idleTimeoutMs ?? DEFAULT_IDLE_TIMEOUT_MS;
    this.idleGraceMs = options?.idleGraceMs ?? DEFAULT_IDLE_GRACE_MS;
  }

  public setSyncHandler(handler: (records: ScanningSessionRecord[]) => Promise<void>): void {
    this.syncHandler = handler;
  }

  public getCurrentSession(): ScanningSessionRecord | null {
    return this.currentSession;
  }

  public isRunning(): boolean {
    return this.currentSession !== null && !this.isPaused && this.activeSegmentStartMonotonicMs !== null;
  }

  public startSession(params: StartScanningSessionParams): ScanningSessionRecord {
    // End any previous unclosed session before starting a fresh one
    if (this.currentSession) {
      this.endSession('completed');
    }

    const nowMs = getAlignedNowMs();
    const nowIso = new Date(nowMs).toISOString();
    const monoNow = getMonotonicMs();

    const deliveryIds = new Set<string>();
    if (params.deliveryId) deliveryIds.add(params.deliveryId);
    if (Array.isArray(params.deliveryIds)) {
      for (const id of params.deliveryIds) {
        if (id) deliveryIds.add(id);
      }
    }

    const id = `scan_sess_${Math.floor(nowMs)}_${Math.random().toString(36).slice(2, 8)}`;

    this.currentSession = {
      id,
      businessId: getScanningBusinessScope(),
      deliveryId: params.deliveryId ?? null,
      deliveryIds: Array.from(deliveryIds),
      groupId: params.groupId ?? null,
      userId: params.userId ?? null,
      employeeName: params.employeeName ?? null,
      startedAt: nowIso,
      endedAt: null,
      lastHeartbeatAt: nowIso,
      activeDurationMs: 0,
      intervals: [],
      status: 'active',
      syncStatus: 'pending',
      clientClockOffsetMs: serverClockOffsetMs,
      updatedAt: nowIso,
    };

    this.activeSegmentStartAlignedMs = nowMs;
    this.activeSegmentStartMonotonicMs = monoNow;
    this.lastActivityMonotonicMs = monoNow;
    this.isPaused = false;

    this.startCheckpointLoop();
    upsertStoredScanningSession(this.currentSession);
    return this.currentSession;
  }

  /**
   * Records genuine operator activity (barcode/QR detection, scan confirmation,
   * OCR capture, manual entry, tap/focus). Automatically resumes if previously idle-paused.
   */
  public recordActivity(touchedDeliveryId?: string | null): void {
    if (!this.currentSession) return;
    if (touchedDeliveryId) {
      if (!this.currentSession.deliveryId) {
        this.currentSession.deliveryId = touchedDeliveryId;
      }
      if (!this.currentSession.deliveryIds.includes(touchedDeliveryId)) {
        this.currentSession.deliveryIds = [...this.currentSession.deliveryIds, touchedDeliveryId];
      }
    }

    const monoNow = getMonotonicMs();
    this.lastActivityMonotonicMs = monoNow;

    if (this.isPaused && this.currentSession.status === 'paused') {
      this.resumeSession();
    }
  }

  /**
   * Commits the currently open monotonic segment into `currentSession.intervals`
   * up to the specified monotonic timestamp (capped so idle time is never counted).
   */
  private flushCurrentSegment(upToMonotonicMs: number): void {
    if (
      !this.currentSession ||
      this.activeSegmentStartAlignedMs === null ||
      this.activeSegmentStartMonotonicMs === null
    ) {
      return;
    }

    const elapsedMs = Math.max(0, Math.floor(upToMonotonicMs - this.activeSegmentStartMonotonicMs));
    if (elapsedMs >= 500) {
      const segStart = this.activeSegmentStartAlignedMs;
      const segEnd = segStart + elapsedMs;
      this.currentSession.intervals = mergeActiveIntervals([
        ...this.currentSession.intervals,
        { startMs: segStart, endMs: segEnd },
      ]);
      this.currentSession.activeDurationMs = sumIntervalsDurationMs(this.currentSession.intervals);
    }
  }

  public pauseSession(reason: 'idle' | 'background' | 'manual' = 'manual'): void {
    if (!this.currentSession || this.isPaused) return;

    const monoNow = getMonotonicMs();
    // If paused due to idle timeout, end the segment at lastActivity + grace buffer (never after monoNow)
    const effectiveEndMono =
      reason === 'idle'
        ? Math.min(monoNow, this.lastActivityMonotonicMs + this.idleGraceMs)
        : monoNow;

    this.flushCurrentSegment(effectiveEndMono);

    this.activeSegmentStartAlignedMs = null;
    this.activeSegmentStartMonotonicMs = null;
    this.isPaused = true;

    const nowIso = new Date(getAlignedNowMs()).toISOString();
    this.currentSession.status = 'paused';
    this.currentSession.lastHeartbeatAt = nowIso;
    this.currentSession.updatedAt = nowIso;
    this.currentSession.syncStatus = 'pending';

    upsertStoredScanningSession(this.currentSession);
  }

  public resumeSession(): void {
    if (!this.currentSession || !this.isPaused) return;

    const nowMs = getAlignedNowMs();
    const monoNow = getMonotonicMs();
    const nowIso = new Date(nowMs).toISOString();

    this.activeSegmentStartAlignedMs = nowMs;
    this.activeSegmentStartMonotonicMs = monoNow;
    this.lastActivityMonotonicMs = monoNow;
    this.isPaused = false;

    this.currentSession.status = 'active';
    this.currentSession.lastHeartbeatAt = nowIso;
    this.currentSession.updatedAt = nowIso;
    upsertStoredScanningSession(this.currentSession);
  }

  /**
   * Periodic checkpoint (every 5s while scanning):
   * - Detects idle timeout and pauses cleanly without counting idle minutes.
   * - Persists incremental progress so unexpected app closure loses at most 5s.
   */
  public checkpoint(nowMonotonicOverride?: number): void {
    if (!this.currentSession || this.isPaused) return;
    const monoNow = nowMonotonicOverride ?? getMonotonicMs();

    // Check if operator has gone idle
    if (monoNow - this.lastActivityMonotonicMs >= this.idleTimeoutMs) {
      this.pauseSession('idle');
      return;
    }

    // Snapshot progress into localStorage without closing the open segment
    if (
      this.activeSegmentStartAlignedMs !== null &&
      this.activeSegmentStartMonotonicMs !== null
    ) {
      const elapsedMs = Math.max(0, Math.floor(monoNow - this.activeSegmentStartMonotonicMs));
      const nowIso = new Date(getAlignedNowMs()).toISOString();
      const snapshotIntervals =
        elapsedMs >= 500
          ? mergeActiveIntervals([
              ...this.currentSession.intervals,
              {
                startMs: this.activeSegmentStartAlignedMs,
                endMs: this.activeSegmentStartAlignedMs + elapsedMs,
              },
            ])
          : this.currentSession.intervals;

      const snapshot: ScanningSessionRecord = {
        ...this.currentSession,
        intervals: snapshotIntervals,
        activeDurationMs: sumIntervalsDurationMs(snapshotIntervals),
        lastHeartbeatAt: nowIso,
        updatedAt: nowIso,
        syncStatus: 'pending',
      };
      upsertStoredScanningSession(snapshot);
    }
  }

  public endSession(
    finalStatus: 'completed' | 'interrupted' = 'completed'
  ): ScanningSessionRecord | null {
    this.stopCheckpointLoop();
    if (!this.currentSession) return null;

    if (!this.isPaused) {
      const monoNow = getMonotonicMs();
      const isIdle = monoNow - this.lastActivityMonotonicMs >= this.idleTimeoutMs;
      const effectiveEndMono = isIdle
        ? Math.min(monoNow, this.lastActivityMonotonicMs + this.idleGraceMs)
        : monoNow;
      this.flushCurrentSegment(effectiveEndMono);
    }

    const nowIso = new Date(getAlignedNowMs()).toISOString();
    const finalized: ScanningSessionRecord = {
      ...this.currentSession,
      status: finalStatus,
      endedAt: nowIso,
      lastHeartbeatAt: nowIso,
      updatedAt: nowIso,
      syncStatus: 'pending',
    };

    this.currentSession = null;
    this.activeSegmentStartAlignedMs = null;
    this.activeSegmentStartMonotonicMs = null;
    this.isPaused = false;

    // Only persist sessions that accumulated meaningful active time (>= 1 second)
    if (finalized.activeDurationMs >= 1_000) {
      upsertStoredScanningSession(finalized);
      if (this.syncHandler) {
        this.syncHandler([finalized]).catch(() => {});
      }
    } else {
      // Remove empty zero-second placeholder session if camera failed immediately
      const remaining = getStoredScanningSessions().filter((s) => s.id !== finalized.id);
      saveStoredScanningSessions(remaining);
    }

    return finalized;
  }

  private startCheckpointLoop(): void {
    this.stopCheckpointLoop();
    if (typeof setInterval === 'undefined') return;
    this.checkpointTimer = setInterval(() => {
      this.checkpoint();
    }, CHECKPOINT_INTERVAL_MS);
  }

  private stopCheckpointLoop(): void {
    if (this.checkpointTimer) {
      clearInterval(this.checkpointTimer);
      this.checkpointTimer = null;
    }
  }
}

export const scanningTimeController = new ActiveScanningSessionController();
