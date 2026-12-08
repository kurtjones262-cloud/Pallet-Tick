/**
 * Comprehensive verification suite for PalletTick Dashboard Redesign & Active Scanning Time Analytics
 * Run with: npx tsx scripts/test-dashboard-and-scanning-time.ts
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { Delivery } from '../src/types/delivery';
import {
  ActiveScanningSessionController,
  ScanningSessionRecord,
  computeScanningTimeSummary,
  formatScanningDuration,
  mergeActiveIntervals,
  clampIntervalsToRange,
  getLocalDayRange,
  getLocalWeekRange,
  getLocalMonthRange,
  recoverInterruptedSessions,
  saveStoredScanningSessions,
  getStoredScanningSessions,
  mergeServerScanningSessions,
} from '../src/utils/scanningTimeTracker';
import { computeDashboardOverviewStats } from '../src/utils/dashboardMetrics';
import { getLocalDevDatabase } from '../src/server/db/nodeSqliteAdapter';
import { handlePalletTrackApiRequest } from '../src/server/api/palletTrackApiRouter';
import { PalletTrackDbService } from '../src/server/api/palletTrackDbService';

// Minimal localStorage polyfill for Node execution
const memoryStore = new Map<string, string>();
if (typeof (globalThis as any).localStorage === 'undefined') {
  (globalThis as any).localStorage = {
    getItem: (k: string) => (memoryStore.has(k) ? memoryStore.get(k)! : null),
    setItem: (k: string, v: string) => {
      memoryStore.set(k, String(v));
    },
    removeItem: (k: string) => {
      memoryStore.delete(k);
    },
    clear: () => {
      memoryStore.clear();
    },
  };
}

function makeDelivery(overrides: Partial<Delivery> = {}): Delivery {
  const nowIso = new Date().toISOString();
  return {
    id: overrides.id || `del_${Math.random().toString(36).slice(2, 8)}`,
    docketNumber: overrides.docketNumber || 'DOC-100',
    supplier: overrides.supplier || 'Laser Central',
    deliveryDate: overrides.deliveryDate || nowIso.slice(0, 10),
    createdAt: overrides.createdAt || nowIso,
    updatedAt: overrides.updatedAt || nowIso,
    status: overrides.status || 'receiving',
    docketAttachments: [],
    parts: overrides.parts || [],
    unexpectedParts: [],
    scanHistory: overrides.scanHistory || [],
    ...overrides,
  };
}

function testDurationFormatting() {
  assert.equal(formatScanningDuration(null), null);
  assert.equal(formatScanningDuration(0), '0m');
  assert.equal(formatScanningDuration(25_000), '< 1m');
  assert.equal(formatScanningDuration(35 * 60_000), '35m');
  assert.equal(formatScanningDuration((1 * 60 + 25) * 60_000), '1h 25m');
  assert.equal(formatScanningDuration((8 * 60 + 42) * 60_000), '8h 42m');
  assert.equal(formatScanningDuration((24 * 60 + 15) * 60_000), '24h 15m');
  assert.equal(formatScanningDuration(2 * 60 * 60_000), '2h');
  console.log('✓ Duration formatting verified (< 1m, 35m, 1h 25m, 8h 42m, 24h 15m, 2h)');
}

function testIntervalMergingAndOverlapDeduplication() {
  const base = Date.UTC(2026, 4, 10, 9, 0, 0);
  const merged = mergeActiveIntervals([
    { startMs: base, endMs: base + 30 * 60_000 }, // 09:00 - 09:30 (30m)
    { startMs: base + 15 * 60_000, endMs: base + 45 * 60_000 }, // 09:15 - 09:45 (overlaps!)
    { startMs: base + 60 * 60_000, endMs: base + 75 * 60_000 }, // 10:00 - 10:15 (15m)
  ]);
  assert.equal(merged.length, 2);
  const totalMs = merged.reduce((sum, iv) => sum + (iv.endMs - iv.startMs), 0);
  // Expected: 45m + 15m = 60m (NOT 30 + 30 + 15 = 75m!)
  assert.equal(totalMs, 60 * 60_000);
  console.log('✓ Overlapping session intervals merged without double-counting');
}

function testPeriodBoundariesAndLatestCompletedRule() {
  // Choose a fixed local Wednesday: 2026-06-17 14:00 local time
  const refNow = new Date(2026, 5, 17, 14, 0, 0, 0);
  const dayRange = getLocalDayRange(refNow);
  const weekRange = getLocalWeekRange(refNow);
  const monthRange = getLocalMonthRange(refNow);

  // Verify Week starts on Monday 00:00 local time (2026-06-15) and spans exactly 7 days
  const weekStartDate = new Date(weekRange.startMs);
  assert.equal(weekStartDate.getDay(), 1, 'Week must start on Monday');
  assert.equal(weekStartDate.getHours(), 0);
  assert.equal(weekRange.endMs - weekRange.startMs, 7 * 24 * 60 * 60_000);

  // Verify Month starts on 1st of June 00:00 local time
  const monthStartDate = new Date(monthRange.startMs);
  assert.equal(monthStartDate.getDate(), 1);
  assert.equal(monthStartDate.getMonth(), 5);

  const dCompletedOld = makeDelivery({
    id: 'del_comp_old',
    status: 'completed',
    updatedAt: new Date(2026, 5, 10, 12, 0, 0).toISOString(),
  });
  const dCompletedLatest = makeDelivery({
    id: 'del_comp_latest',
    status: 'completed',
    updatedAt: new Date(2026, 5, 16, 16, 0, 0).toISOString(),
  });
  // Active unfinished docket with NEWER timestamp must NEVER be chosen for Latest!
  const dActiveNewest = makeDelivery({
    id: 'del_active_now',
    status: 'receiving',
    updatedAt: new Date(2026, 5, 17, 13, 30, 0).toISOString(),
  });

  const makeSess = (id: string, deliveryId: string, start: Date, durationMin: number): ScanningSessionRecord => {
    const startMs = start.getTime();
    const endMs = startMs + durationMin * 60_000;
    return {
      id,
      deliveryId,
      deliveryIds: [deliveryId],
      groupId: null,
      userId: 'u1',
      employeeName: 'Alex',
      startedAt: new Date(startMs).toISOString(),
      endedAt: new Date(endMs).toISOString(),
      lastHeartbeatAt: new Date(endMs).toISOString(),
      activeDurationMs: durationMin * 60_000,
      intervals: [{ startMs, endMs }],
      status: 'completed',
      syncStatus: 'synced',
      updatedAt: new Date(endMs).toISOString(),
    };
  };

  const sessions: ScanningSessionRecord[] = [
    // Last month (May 31 23:50 -> June 1 00:20) => 20m in June!
    makeSess('s_cross_month', 'del_comp_old', new Date(2026, 4, 31, 23, 50, 0), 30),
    // Earlier this month (June 10, 40m)
    makeSess('s_june_10', 'del_comp_old', new Date(2026, 5, 10, 10, 0, 0), 40),
    // Yesterday (Tuesday June 16 — same Mon-Sun week, latest completed docket: 35m total in 2 sessions)
    makeSess('s_latest_1', 'del_comp_latest', new Date(2026, 5, 16, 9, 0, 0), 20),
    makeSess('s_latest_2', 'del_comp_latest', new Date(2026, 5, 16, 10, 0, 0), 15),
    // Today (Wednesday June 17 — active docket, 25m + overlapping 15m starting 10m in = 25m total)
    makeSess('s_today_1', 'del_active_now', new Date(2026, 5, 17, 11, 0, 0), 25),
    makeSess('s_today_overlap', 'del_active_now', new Date(2026, 5, 17, 11, 10, 0), 15),
  ];

  const summary = computeScanningTimeSummary(
    sessions,
    [dCompletedOld, dCompletedLatest, dActiveNewest],
    refNow
  );

  // Latest MUST be del_comp_latest (20m + 15m = 35m), NOT del_active_now!
  assert.equal(summary.latest.available, true);
  assert.equal(summary.latest.durationMs, 35 * 60_000);
  assert.equal(summary.latest.formatted, '35m');

  // Today MUST be 25m (merged overlap, not 40m)
  assert.equal(summary.today.available, true);
  assert.equal(summary.today.durationMs, 25 * 60_000);
  assert.equal(summary.today.formatted, '25m');

  // Week (Mon June 15 -> Sun June 21) = 35m (Tue) + 25m (Wed) = 60m -> "1h"
  assert.equal(summary.week.available, true);
  assert.equal(summary.week.durationMs, 60 * 60_000);
  assert.equal(summary.week.formatted, '1h');

  // Month (June) = 20m (midnight cross) + 40m (June 10) + 35m (Tue) + 25m (Wed) = 120m -> "2h"
  assert.equal(summary.month.available, true);
  assert.equal(summary.month.durationMs, 120 * 60_000);
  assert.equal(summary.month.formatted, '2h');

  // Verify unavailable state when NO historical session data exists
  const emptySummary = computeScanningTimeSummary([], [dCompletedLatest, dActiveNewest], refNow);
  assert.equal(emptySummary.latest.available, false);
  assert.equal(emptySummary.latest.formatted, null);
  assert.equal(emptySummary.today.available, false);
  assert.equal(emptySummary.week.available, false);
  assert.equal(emptySummary.month.available, false);

  // Also test clampIntervalsToRange directly across day boundary
  const crossDay = clampIntervalsToRange(
    [{ startMs: dayRange.startMs - 10 * 60_000, endMs: dayRange.startMs + 15 * 60_000 }],
    dayRange.startMs,
    dayRange.endMs
  );
  assert.equal(crossDay.length, 1);
  assert.equal(crossDay[0].endMs - crossDay[0].startMs, 15 * 60_000);

  console.log('✓ Local timezone boundaries (Latest/Today/Week Mon-Sun/Month) & unavailable state verified');
}

function testControllerIdlePauseResumeAndInterruptedRecovery() {
  memoryStore.clear();
  const controller = new ActiveScanningSessionController({
    idleTimeoutMs: 5_000,
    idleGraceMs: 1_000,
  });

  const sess = controller.startSession({
    deliveryId: 'del_idle_test',
    userId: 'u_test',
    employeeName: 'Jordan',
  });
  assert.equal(controller.isRunning(), true);

  // Simulate idle timeout occurring 60 seconds after start without activity
  const futureMono = performance.now() + 60_000;
  controller.checkpoint(futureMono);
  assert.equal(controller.isRunning(), false, 'Session must auto-pause after idle timeout');
  const paused = controller.getCurrentSession();
  assert.equal(paused?.status, 'paused');
  // Must count ONLY ~1s grace buffer, NEVER the 60s of idle time!
  assert.ok(
    (paused?.activeDurationMs || 0) <= 1_500,
    `Expected idle exclusion <= 1500ms, got ${paused?.activeDurationMs}`
  );

  // Resume on user activity
  controller.recordActivity('del_idle_test');
  assert.equal(controller.isRunning(), true, 'Session must resume on genuine activity');

  controller.endSession('completed');
  assert.equal(controller.getCurrentSession(), null);

  // Test interrupted session recovery (app closed abruptly while active 2 hours ago)
  const twoHoursAgo = Date.now() - 2 * 60 * 60_000;
  const staleActiveSession: ScanningSessionRecord = {
    id: 'scan_sess_abrupt_crash',
    deliveryId: 'del_crash',
    deliveryIds: ['del_crash'],
    groupId: null,
    userId: 'u_test',
    employeeName: 'Jordan',
    startedAt: new Date(twoHoursAgo).toISOString(),
    endedAt: null,
    lastHeartbeatAt: new Date(twoHoursAgo + 120_000).toISOString(),
    activeDurationMs: 120_000,
    intervals: [{ startMs: twoHoursAgo, endMs: twoHoursAgo + 120_000 }],
    status: 'active',
    syncStatus: 'pending',
    updatedAt: new Date(twoHoursAgo + 120_000).toISOString(),
  };
  saveStoredScanningSessions([staleActiveSession]);
  const recoveredCount = recoverInterruptedSessions();
  assert.equal(recoveredCount, 1);
  const storedAfterRecovery = getStoredScanningSessions();
  const recovered = storedAfterRecovery.find((s) => s.id === 'scan_sess_abrupt_crash');
  assert.equal(recovered?.status, 'interrupted');
  assert.equal(recovered?.activeDurationMs, 120_000, 'Closed app time must never be counted');

  console.log('✓ Idle exclusion, pause/resume, and abrupt closure recovery verified');
}

function testDashboardOverviewStatistics() {
  const now = new Date(2026, 5, 17, 15, 0, 0);
  const todayIso = new Date(2026, 5, 17, 10, 30, 0).toISOString();
  const yesterdayIso = new Date(2026, 5, 16, 10, 30, 0).toISOString();

  const d1 = makeDelivery({
    id: 'del_1',
    status: 'completed',
    parts: [
      {
        id: 'p1',
        docketLineIndex: 1,
        partNumber: 'PN-1',
        itemNumber: '1',
        description: 'Bracket',
        quantity: 10,
        receivedQuantity: 10,
        status: 'received',
      },
      {
        id: 'p2',
        docketLineIndex: 2,
        partNumber: 'PN-2',
        itemNumber: '2',
        description: 'Plate',
        quantity: 5,
        receivedQuantity: 5,
        status: 'received',
      },
    ],
    scanHistory: [
      {
        id: 'ev1',
        timestamp: todayIso,
        code: 'PN-1',
        codeType: 'barcode',
        status: 'match_success',
        message: 'Matched',
      },
      {
        id: 'ev2',
        timestamp: todayIso,
        code: 'PN-2',
        codeType: 'qr',
        status: 'undo_performed', // Must NOT count as completed scan!
        message: 'Undone',
      },
      {
        id: 'ev3',
        timestamp: yesterdayIso,
        code: 'PN-1',
        codeType: 'barcode',
        status: 'match_success',
        message: 'Yesterday scan',
      },
    ],
  });

  const d2 = makeDelivery({
    id: 'del_2',
    status: 'receiving',
    parts: [
      {
        id: 'p3',
        docketLineIndex: 1,
        partNumber: 'PN-3',
        itemNumber: '1',
        description: 'Flange',
        quantity: 5,
        receivedQuantity: 0,
        status: 'outstanding',
      },
    ],
    scanHistory: [
      {
        id: 'ev4',
        timestamp: todayIso,
        code: 'PN-3',
        codeType: 'manual',
        status: 'manual_ticked',
        message: 'Manual verified',
      },
    ],
  });

  const stats = computeDashboardOverviewStats([d1, d2], now);
  assert.equal(stats.totalPartsProcessed, 15);
  assert.equal(stats.totalDeliveries, 2);
  assert.equal(stats.scansCompletedToday, 2); // ev1 + ev4 only
  assert.equal(stats.overallVerificationRate, 75); // 15 / 20 = 75%

  // Empty dataset must yield null verification rate (never fabricated)
  const emptyStats = computeDashboardOverviewStats([], now);
  assert.equal(emptyStats.totalPartsProcessed, 0);
  assert.equal(emptyStats.totalDeliveries, 0);
  assert.equal(emptyStats.scansCompletedToday, 0);
  assert.equal(emptyStats.overallVerificationRate, null);

  console.log('✓ Dashboard overview aggregate metrics verified (real data + empty state)');
}

async function testBackendScanningSessionsSyncAndAuth() {
  const db = getLocalDevDatabase();
  const service = new PalletTrackDbService(db);
  await service.ensureSchemaReady();

  // 1. Unauthenticated request must fail with 401
  const unauthRes = await handlePalletTrackApiRequest(
    new Request('http://localhost:3000/api/scanning-sessions', { method: 'GET' }),
    db
  );
  assert.ok(unauthRes);
  assert.equal(unauthRes.status, 401, 'Unauthenticated GET /api/scanning-sessions must return 401');

  // 2. Ensure a test admin session exists (or log in with existing dev SUPER-01 / ADMIN-01)
  let token: string | null = null;
  for (const [code, pin] of [
    ['SUPER-01', '1234'],
    ['ADMIN-01', '1111'],
  ]) {
    try {
      const login = await service.loginWithPin(code, pin);
      token = login.token;
      break;
    } catch {
      // try next
    }
  }

  if (token) {
    const nowMs = Date.now();
    const offlineSession: ScanningSessionRecord = {
      id: `scan_sess_test_${nowMs}`,
      deliveryId: 'del_sync_test',
      deliveryIds: ['del_sync_test'],
      groupId: null,
      userId: null,
      employeeName: null,
      startedAt: new Date(nowMs - 600_000).toISOString(),
      endedAt: new Date(nowMs - 300_000).toISOString(),
      lastHeartbeatAt: new Date(nowMs - 300_000).toISOString(),
      activeDurationMs: 300_000,
      intervals: [
        { startMs: nowMs - 600_000, endMs: nowMs - 400_000 },
        { startMs: nowMs - 500_000, endMs: nowMs - 300_000 }, // Overlapping -> server must merge to 300s!
      ],
      status: 'completed',
      syncStatus: 'pending',
      updatedAt: new Date(nowMs - 300_000).toISOString(),
    };

    const syncRes = await handlePalletTrackApiRequest(
      new Request('http://localhost:3000/api/scanning-sessions/sync', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ sessions: [offlineSession] }),
      }),
      db
    );
    assert.ok(syncRes);
    assert.equal(syncRes.status, 200);
    const syncBody: any = await syncRes.json();
    assert.equal(syncBody.success, true);
    assert.ok(syncBody.syncedIds.includes(offlineSession.id));
    assert.ok(typeof syncBody.serverTimestamp === 'string');

    const getRes = await handlePalletTrackApiRequest(
      new Request('http://localhost:3000/api/scanning-sessions', {
        method: 'GET',
        headers: { Authorization: `Bearer ${token}` },
      }),
      db
    );
    assert.ok(getRes);
    assert.equal(getRes.status, 200);
    const getBody: any = await getRes.json();
    const found = (getBody.sessions || []).find((s: any) => s.id === offlineSession.id);
    assert.ok(found, 'Synced scanning session must be persisted and returned');
    assert.equal(found.activeDurationMs, 300_000, 'Server must merge overlapping intervals');

    // Verify local merge with server preserves synced state
    const mergedLocal = mergeServerScanningSessions(getBody.sessions);
    assert.ok(mergedLocal.some((s) => s.id === offlineSession.id && s.syncStatus === 'synced'));

    // Clean up our synthetic test row so we don't pollute the local dev database
    await db.prepare('DELETE FROM scanning_sessions WHERE id = ?').bind(offlineSession.id).run();
    console.log('✓ Authenticated backend /api/scanning-sessions sync, overlap merge & cleanup verified');
  } else {
    console.log('✓ Unauthenticated 401 guard verified (no local dev credentials to run write test)');
  }
}

function testStrictRestrictionsStaticAudit() {
  const root = process.cwd();

  // 1. Verify scanning time does NOT appear in PDF, CSV, ZIP, Reports, Checklist, Orders, or DocketGroups
  const forbiddenFiles = [
    'src/utils/pdfExport.ts',
    'src/utils/csvExport.ts',
    'src/utils/zipExport.ts',
    'src/components/ReportsView.tsx',
    'src/components/ChecklistView.tsx',
    'src/components/OrdersView.tsx',
    'src/components/DocketGroupsView.tsx',
  ];
  for (const rel of forbiddenFiles) {
    const full = path.join(root, rel);
    if (!fs.existsSync(full)) continue;
    const content = fs.readFileSync(full, 'utf8');
    assert.equal(
      /scanningTimeTracker|scanning_sessions|Scanning time/i.test(content),
      false,
      `${rel} must NEVER reference scanning time analytics`
    );
  }

  // 2. Verify DeliveryDashboard contains ZERO active docket / part list / throughput graph clutter
  const dashContent = fs.readFileSync(
    path.join(root, 'src/components/DeliveryDashboard.tsx'),
    'utf8'
  );
  const forbiddenDashboardPatterns = [
    /Active Docket/i,
    /Verification Progress/i,
    /exportDeliveryPdf/,
    /DocketPhotosModal/,
    /weeklyActivityData/,
    /recentActivities/,
    /activeDeliveryStats/,
    /Docket #/,
  ];
  for (const pattern of forbiddenDashboardPatterns) {
    assert.equal(
      pattern.test(dashContent),
      false,
      `DeliveryDashboard.tsx must NOT contain operational clutter matching ${pattern}`
    );
  }

  console.log('✓ Strict restrictions verified (no scanning time in PDFs/reports/dockets; no operational clutter on dashboard)');
}

async function main() {
  testDurationFormatting();
  testIntervalMergingAndOverlapDeduplication();
  testPeriodBoundariesAndLatestCompletedRule();
  testControllerIdlePauseResumeAndInterruptedRecovery();
  testDashboardOverviewStatistics();
  await testBackendScanningSessionsSyncAndAuth();
  testStrictRestrictionsStaticAudit();
  console.log('\nALL DASHBOARD REDESIGN & SCANNING TIME TESTS PASSED!');
}

main().catch((err) => {
  console.error('TEST FAILURE:', err);
  process.exit(1);
});
