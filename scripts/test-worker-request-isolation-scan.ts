import assert from 'node:assert/strict';
import { AsyncLocalStorage } from 'node:async_hooks';
import worker, { PalletTrackRealtimeHub, Env } from '../worker.ts';
import { NodeSqliteD1Adapter } from '../src/server/db/nodeSqliteAdapter.ts';
import { D1Database, D1PreparedStatement } from '../src/server/db/types.ts';
import { applyRealtimeEventToDeliveries } from '../src/utils/storage.ts';
import { buildDeliveryLookupMap, computeDocketGroupProgress } from '../src/utils/groupProgress.ts';
import { Delivery } from '../src/types/delivery.ts';

function ensureLocalStorageMock() {
  if (typeof (globalThis as any).localStorage === 'undefined') {
    const store = new Map<string, string>();
    (globalThis as any).localStorage = {
      getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
      setItem: (k: string, v: string) => {
        store.set(k, String(v));
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
      clear: () => {
        store.clear();
      },
      key: (idx: number) => Array.from(store.keys())[idx] ?? null,
      get length() {
        return store.size;
      },
    };
  }
}

const requestAls = new AsyncLocalStorage<{ reqId: number; label: string }>();

/**
 * Strict Cloudflare Worker I/O Isolation Proxy for D1Database.
 * Simulates workerd's request-context enforcement:
 * Throws "Cannot perform I/O on behalf of a different request." if a D1 handle
 * created for Request A is invoked from Request B or after Request A finishes.
 */
function createRequestScopedD1(
  rawDb: NodeSqliteD1Adapter,
  ownerReqId: number,
  completedReqs: Set<number>,
  d1BatchMutex: { chain: Promise<unknown> }
): D1Database {
  const assertIoAllowed = (op: string) => {
    const active = requestAls.getStore();
    if (!active || active.reqId !== ownerReqId || completedReqs.has(ownerReqId)) {
      throw new Error(
        `Cannot perform I/O on behalf of a different request. (op=${op}, ownerReq=${ownerReqId}, activeReq=${active?.reqId ?? 'none'}, completed=${completedReqs.has(ownerReqId)})`
      );
    }
  };

  const rawStmtSymbol = Symbol('rawStmt');

  const wrapStatement = (stmt: D1PreparedStatement): D1PreparedStatement => {
    const wrapped: any = {
      [rawStmtSymbol]: stmt,
      bind(...values: unknown[]): D1PreparedStatement {
        assertIoAllowed('stmt.bind');
        return wrapStatement(stmt.bind(...values));
      },
      async first<T = Record<string, unknown>>(colName?: string): Promise<T | null> {
        assertIoAllowed('stmt.first');
        await new Promise((r) => setTimeout(r, 1));
        assertIoAllowed('stmt.first:afterAwait');
        return stmt.first<T>(colName);
      },
      async run<T = Record<string, unknown>>() {
        assertIoAllowed('stmt.run');
        await new Promise((r) => setTimeout(r, 1));
        assertIoAllowed('stmt.run:afterAwait');
        return stmt.run<T>();
      },
      async all<T = Record<string, unknown>>() {
        assertIoAllowed('stmt.all');
        await new Promise((r) => setTimeout(r, 1));
        assertIoAllowed('stmt.all:afterAwait');
        return stmt.all<T>();
      },
      async raw<T = unknown[]>() {
        assertIoAllowed('stmt.raw');
        await new Promise((r) => setTimeout(r, 1));
        assertIoAllowed('stmt.raw:afterAwait');
        return stmt.raw<T>();
      },
    };
    return wrapped;
  };

  return {
    prepare(query: string): D1PreparedStatement {
      assertIoAllowed('db.prepare');
      return wrapStatement(rawDb.prepare(query));
    },
    async batch<T = unknown>(statements: D1PreparedStatement[]) {
      assertIoAllowed('db.batch');
      const unwrapped = statements.map((s: any) => s?.[rawStmtSymbol] || s);
      // Simulate Cloudflare D1 remote coordinator atomic batch execution without sharing promises across requests
      const runBatch = async () => {
        await new Promise((r) => setTimeout(r, 1));
        return rawDb.batch<T>(unwrapped);
      };
      const prev = d1BatchMutex.chain;
      let release!: () => void;
      d1BatchMutex.chain = new Promise<void>((res) => {
        release = res;
      });
      await prev;
      try {
        assertIoAllowed('db.batch:duringCoordinator');
        const res = await runBatch();
        assertIoAllowed('db.batch:afterAwait');
        return res;
      } finally {
        release();
      }
    },
    async exec(query: string) {
      assertIoAllowed('db.exec');
      await new Promise((r) => setTimeout(r, 1));
      assertIoAllowed('db.exec:afterAwait');
      return rawDb.exec(query);
    },
  };
}

class IsolatedWorkerHarness {
  private seq = 0;
  private completed = new Set<number>();
  private d1BatchMutex = { chain: Promise.resolve() };

  constructor(private rawDb: NodeSqliteD1Adapter) {}

  async fetch(
    path: string,
    init: RequestInit = {},
    extraEnv: Partial<Env> = {}
  ): Promise<Response> {
    const reqId = ++this.seq;
    const method = init.method || 'GET';
    const label = `${method} ${path}`;
    const url = path.startsWith('http') ? path : `https://pallettick.test${path}`;
    const request = new Request(url, init);

    return requestAls.run({ reqId, label }, async () => {
      const scopedDb = createRequestScopedD1(
        this.rawDb,
        reqId,
        this.completed,
        this.d1BatchMutex
      );
      const env: Env = {
        DB: scopedDb,
        ...extraEnv,
      };
      try {
        return await worker.fetch(request, env);
      } finally {
        this.completed.add(reqId);
      }
    });
  }
}

async function runTests() {
  ensureLocalStorageMock();
  console.log('🧪 Testing Cloudflare Worker Request Isolation & Complete Scan-to-D1-to-List Flow...\n');

  const rawDb = new NodeSqliteD1Adapter(':memory:');
  const harness = new IsolatedWorkerHarness(rawDb);

  // 1. Health & Schema Cold-Start across Separate Requests
  const healthRes1 = await harness.fetch('/api/health');
  assert.equal(healthRes1.status, 200);
  const health1: any = await healthRes1.json();
  assert.equal(health1.dbConnected, true);

  const healthRes2 = await harness.fetch('/api/health');
  assert.equal(healthRes2.status, 200);
  console.log('  ✅ PASS: Separate requests bootstrap & query D1 with zero cross-request I/O violations');

  // 2. Register a business & operator account, then verify /api/auth/login across separate requests
  const registerRes = await harness.fetch('/api/businesses/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      businessName: 'Isolation Test Fabrication',
      ownerName: 'Alex Tester',
      ownerCode: 'TEST01',
      ownerPin: '4321',
    }),
  });
  assert.equal(registerRes.status, 201, `Business registration failed: ${registerRes.status}`);
  const registerBody: any = await registerRes.json();
  assert(registerBody.token && registerBody.business?.id);

  const loginRes = await harness.fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      businessId: registerBody.business.id,
      employeeCode: registerBody.user.employeeCode,
      pin: '4321',
    }),
  });
  if (loginRes.status !== 200) {
    throw new Error(`Login failed (${loginRes.status}): ${await loginRes.text()}`);
  }
  const loginBody: any = await loginRes.json();
  const token = loginBody.token as string;
  assert(token && token.length > 10, 'Auth token must be issued');

  const authHeaders = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };

  // 3. Stateless Worker WebSocket Endpoint (no REALTIME_HUB binding) must return 503 cleanly without registering cross-request WebSocketPair
  const wsRes = await harness.fetch('/api/realtime/ws?lastSeq=0', {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
      Upgrade: 'websocket',
    },
  });
  assert.equal(wsRes.status, 503);
  const wsBody: any = await wsRes.json();
  assert.equal(wsBody.code, 'WEBSOCKET_REQUIRES_DO');
  console.log('  ✅ PASS: Stateless Worker rejects WS upgrade cleanly with 503 WEBSOCKET_REQUIRES_DO (no global socket cache)');

  // 4. Create 2 Delivery Dockets and Group them as 1 Delivery
  const createDel1Res = await harness.fetch('/api/deliveries', {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      docketNumber: 'DK-ISO-101',
      supplier: 'Laser Central',
      deliveryDate: '2026-12-16',
      parts: [
        { id: 'pt_iso_1', docketLineIndex: 1, partNumber: 'BRK-1001', itemNumber: '1', description: 'SIDE BRACKET', quantity: 1 },
        { id: 'pt_iso_2', docketLineIndex: 2, partNumber: 'PLT-2002', itemNumber: '2', description: 'BASE PLATE', quantity: 3 },
        { id: 'pt_iso_3', docketLineIndex: 3, partNumber: 'GUS-3003', itemNumber: '3', description: 'GUSSET 6MM', quantity: 1 },
        { id: 'pt_iso_4', docketLineIndex: 4, partNumber: 'GUS-3003', itemNumber: '4', description: 'GUSSET 6MM', quantity: 4 },
      ],
    }),
  });
  assert.equal(createDel1Res.status, 201);
  const delivery1 = (await createDel1Res.json()) as Delivery;

  const createDel2Res = await harness.fetch('/api/deliveries', {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      docketNumber: 'DK-ISO-102',
      supplier: 'Laser Central',
      deliveryDate: '2026-12-16',
      parts: [
        { id: 'pt_iso_5', docketLineIndex: 1, partNumber: 'FRM-4004', itemNumber: '1', description: 'FRAME RAIL', quantity: 2 },
      ],
    }),
  });
  assert.equal(createDel2Res.status, 201);
  const delivery2 = (await createDel2Res.json()) as Delivery;

  const groupRes = await harness.fetch('/api/groups', {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      name: 'Morning Isolated Batch',
      deliveryIds: [delivery1.id, delivery2.id],
    }),
  });
  assert.equal(groupRes.status, 201);
  const groupData: any = await groupRes.json();
  const groupId = groupData.id as string;
  assert(groupId, 'Group ID must be returned');
  console.log('  ✅ PASS: Created 2 dockets and grouped delivery in D1');

  const d1p0 = delivery1.parts[0].id;
  const d1p1 = delivery1.parts[1].id;
  const d1p2 = delivery1.parts[2].id;
  const d1p3 = delivery1.parts[3].id;
  const d2p0 = delivery2.parts[0].id;

  // 5. Rapid Parallel + Sequential Scans (simulating rapid barcode/QR bursts across separate Worker requests)
  const parallelScanPayloads = [
    {
      url: `/api/deliveries/${delivery1.id}/parts/${d1p0}/receive`,
      body: {
        scannedCode: 'BRK-1001',
        scannedVia: 'barcode',
        receivedQuantity: 1,
        idempotencyKey: 'idem_seq_1',
        expectedVersion: 1,
      },
    },
    {
      url: `/api/deliveries/${delivery1.id}/parts/${d1p1}/receive`,
      body: {
        scannedCode: 'PLT-2002',
        scannedVia: 'qr',
        receivedQuantity: 3,
        idempotencyKey: 'idem_seq_2',
      },
    },
    {
      url: `/api/deliveries/${delivery1.id}/parts/${d1p2}/receive`,
      body: {
        scannedCode: 'GUS-3003',
        scannedVia: 'barcode',
        receivedQuantity: 1,
        idempotencyKey: 'idem_seq_3',
      },
    },
  ];

  // Execute parallel overlapping requests to catch any cross-request shared promise / DB lock bug!
  const parallelResponses = await Promise.all(
    parallelScanPayloads.map((p) =>
      harness.fetch(p.url, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify(p.body),
      })
    )
  );
  for (const r of parallelResponses) {
    if (r.status !== 200) {
      throw new Error(`Parallel scan returned unexpected status ${r.status}: ${await r.text()}`);
    }
    const j: any = await r.json();
    assert(j.part, 'Response should contain updated part');
    assert.equal(j.part.status, 'received');
  }

  // Test idempotency replay
  const replayRes = await harness.fetch(`/api/deliveries/${delivery1.id}/parts/${d1p0}/receive`, {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify(parallelScanPayloads[0].body),
  });
  assert.equal(replayRes.status, 200);
  const replayBody: any = await replayRes.json();
  assert.equal(replayBody.idempotentReplay, true);

  // Test duplicate scan protection (409)
  const dupRes = await harness.fetch(`/api/deliveries/${delivery1.id}/parts/${d1p0}/receive`, {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      scannedCode: 'BRK-1001',
      scannedVia: 'barcode',
      receivedQuantity: 1,
      idempotencyKey: 'idem_dup_check',
    }),
  });
  assert.equal(dupRes.status, 409);

  // Test whole-delivery group scan updating part on invoice 2 & remaining repeated line on invoice 1
  const groupScan1 = await harness.fetch(`/api/groups/${groupId}/scan`, {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      deliveryId: delivery1.id,
      partId: d1p3,
      scannedCode: 'GUSSET 6MM',
      scannedVia: 'qr',
      receivedQuantity: 4,
      idempotencyKey: 'idem_grp_1',
    }),
  });
  assert.equal(groupScan1.status, 200);

  const groupScan2 = await harness.fetch(`/api/groups/${groupId}/scan`, {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      deliveryId: delivery2.id,
      partId: d2p0,
      scannedCode: 'FRM-4004',
      scannedVia: 'barcode',
      receivedQuantity: 2,
      idempotencyKey: 'idem_grp_2',
    }),
  });
  assert.equal(groupScan2.status, 200);
  console.log('  ✅ PASS: Rapid parallel & group barcode/QR scans updated D1 with zero request-isolation errors');

  // 6. Verify D1 persisted state via GET /api/deliveries
  const listRes = await harness.fetch('/api/deliveries', {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(listRes.status, 200);
  const deliveriesList = (await listRes.json()) as Delivery[];
  const dbDel1 = deliveriesList.find((d) => d.id === delivery1.id)!;
  const dbDel2 = deliveriesList.find((d) => d.id === delivery2.id)!;
  assert(dbDel1 && dbDel2);
  assert.equal(dbDel1.parts.every((p) => p.status === 'received'), true);
  assert.equal(dbDel2.parts.every((p) => p.status === 'received'), true);
  assert.equal(dbDel1.scanHistory.length, 5);
  assert.equal(dbDel2.scanHistory.length, 1);

  const progress = computeDocketGroupProgress(
    {
      id: groupId,
      name: 'Morning Isolated Batch',
      deliveryIds: [delivery1.id, delivery2.id],
      createdAt: '2026-12-16T00:00:00.000Z',
      updatedAt: '2026-12-16T00:00:00.000Z',
    },
    buildDeliveryLookupMap([dbDel1, dbDel2])
  );
  assert.equal(progress.receivedParts, 5);
  assert.equal(progress.totalParts, 5);
  assert.equal(progress.completedDockets, 2);
  assert.equal(progress.pct, 100);

  // 7. Verify HTTP polling realtime events + client list sync (applyRealtimeEventToDeliveries)
  const eventsRes = await harness.fetch('/api/realtime/events?sinceSeq=0', {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(eventsRes.status, 200);
  const eventsBody: any = await eventsRes.json();
  assert(Array.isArray(eventsBody.events) && eventsBody.events.length >= 5, 'Expected >= 5 realtime scan events');

  // Simulate another device holding initial deliveries and catching up via events
  let remoteDeliveries: Delivery[] = [
    structuredClone(delivery1),
    structuredClone(delivery2),
  ];
  for (const evt of eventsBody.events) {
    remoteDeliveries = applyRealtimeEventToDeliveries(remoteDeliveries, evt).deliveries;
  }
  const syncedDel1 = remoteDeliveries.find((d) => d.id === delivery1.id)!;
  const syncedDel2 = remoteDeliveries.find((d) => d.id === delivery2.id)!;
  assert.equal(syncedDel1.parts.filter((p) => p.status === 'received').length, 4);
  assert.equal(syncedDel2.parts.filter((p) => p.status === 'received').length, 1);
  console.log('  ✅ PASS: Complete scan -> D1 -> realtime events -> active docket list update verified end-to-end');

  // 8. Verify Durable Object Hub mode (broadcast + alarm + WebSocketPair)
  const doHub = new PalletTrackRealtimeHub(
    {
      storage: {
        getAlarm: async () => null,
        setAlarm: async () => {},
        deleteAlarm: async () => {},
      },
    },
    { DB: rawDb as any }
  );
  const broadcastRes = await doHub.fetch(
    new Request('https://realtime.internal/broadcast', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(eventsBody.events[0]),
    })
  );
  assert.equal(broadcastRes.status, 200);
  await doHub.alarm();
  console.log('  ✅ PASS: Durable Object PalletTrackRealtimeHub broadcast & alarm cycle verified');

  // Allow 20ms settle and verify zero lingering post-completion DB calls occurred
  await new Promise((r) => setTimeout(r, 20));
  console.log('\n🎉 All Cloudflare Worker request-isolation and scan-to-list tests passed!');
}

runTests().catch((err) => {
  console.error('❌ Test failed:', err);
  process.exit(1);
});
