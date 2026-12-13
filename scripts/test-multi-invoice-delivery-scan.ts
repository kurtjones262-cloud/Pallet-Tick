import assert from 'node:assert/strict';
import { findMatchingPartsInGroup } from '../src/utils/storage.ts';
import { NodeSqliteD1Adapter } from '../src/server/db/nodeSqliteAdapter.ts';
import { PalletTrackDbService } from '../src/server/api/palletTrackDbService.ts';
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

async function runTests() {
  ensureLocalStorageMock();
  console.log('🧪 Testing Whole-Delivery Multi-Invoice Grouping & Scanning...\n');

  // 1. Client-side whole-delivery matching across multiple invoices
  const invoice1: Delivery = {
    id: 'del_inv_101',
    docketNumber: 'INV-101',
    supplier: 'Laser Central',
    deliveryDate: '2026-12-13',
    createdAt: '2026-12-13T00:00:00.000Z',
    updatedAt: '2026-12-13T00:00:00.000Z',
    status: 'receiving',
    docketAttachments: [],
    unexpectedParts: [],
    scanHistory: [],
    parts: [
      {
        id: 'p_inv1_1',
        docketLineIndex: 1,
        partNumber: 'LC-ALPHA-01',
        itemNumber: '1',
        description: 'FRONT CHASSIS PANEL',
        quantity: 2,
        status: 'outstanding',
      },
      {
        id: 'p_inv1_shared',
        docketLineIndex: 2,
        partNumber: 'LC-SHARED-99',
        itemNumber: '2',
        description: 'CORNER GUSSET 6MM',
        quantity: 4,
        status: 'outstanding',
      },
    ],
  };

  const invoice2: Delivery = {
    id: 'del_inv_102',
    docketNumber: 'INV-102',
    supplier: 'Laser Central',
    deliveryDate: '2026-12-13',
    createdAt: '2026-12-13T00:00:00.000Z',
    updatedAt: '2026-12-13T00:00:00.000Z',
    status: 'receiving',
    docketAttachments: [],
    unexpectedParts: [],
    scanHistory: [],
    parts: [
      {
        id: 'p_inv2_1',
        docketLineIndex: 1,
        partNumber: 'LC-BETA-02',
        itemNumber: '1',
        description: 'REAR CROSSMEMBER',
        quantity: 3,
        status: 'outstanding',
      },
      {
        id: 'p_inv2_shared',
        docketLineIndex: 2,
        partNumber: 'LC-SHARED-99',
        itemNumber: '2',
        description: 'CORNER GUSSET 6MM',
        quantity: 8,
        status: 'outstanding',
      },
    ],
  };

  const groupPool = [invoice1, invoice2];

  const inv1Hit = findMatchingPartsInGroup(groupPool, 'LC-ALPHA-01');
  assert.equal(inv1Hit.length, 1);
  assert.equal(inv1Hit[0].delivery.id, 'del_inv_101');

  const inv2Hit = findMatchingPartsInGroup(groupPool, 'REAR CROSSMEMBER');
  assert.equal(inv2Hit.length, 1);
  assert.equal(inv2Hit[0].delivery.id, 'del_inv_102');
  assert.equal(inv2Hit[0].matchMode, 'exact-description');

  const sharedHits = findMatchingPartsInGroup(groupPool, 'LC-SHARED-99');
  assert.equal(sharedHits.length, 2, 'Shared part must match across both invoices in the delivery');
  assert.deepEqual(
    sharedHits.map((m) => m.delivery.docketNumber),
    ['INV-101', 'INV-102']
  );

  const outsideHit = findMatchingPartsInGroup(groupPool, 'UNRELATED-PART-999');
  assert.equal(outsideHit.length, 0);
  console.log('  ✅ PASS: Client whole-delivery matching resolves across both invoices and rejects outside parts');

  // 2. Server DbService whole-delivery group creation and cross-invoice scanGroupPart
  const db = new NodeSqliteD1Adapter(':memory:');
  const svc = new PalletTrackDbService(db as any);
  await svc.ensureSchemaReady();

  const bizId = 'biz_test_whole_delivery';
  await db
    .prepare(`INSERT INTO businesses (id, name, active, created_at, updated_at) VALUES (?, ?, 1, ?, ?)`)
    .bind(bizId, 'Whole Delivery Test Co', '2026-12-13T00:00:00.000Z', '2026-12-13T00:00:00.000Z')
    .run();

  const dbInv1 = await svc.createDelivery(
    {
      docketNumber: 'INV-101',
      supplier: 'Laser Central',
      deliveryDate: '2026-12-13',
      parts: [
        { partNumber: 'LC-ALPHA-01', itemNumber: '1', description: 'FRONT CHASSIS PANEL', quantity: 2 },
        { partNumber: 'LC-SHARED-99', itemNumber: '2', description: 'CORNER GUSSET 6MM', quantity: 4 },
      ],
    },
    bizId
  );

  const dbInv2 = await svc.createDelivery(
    {
      docketNumber: 'INV-102',
      supplier: 'Laser Central',
      deliveryDate: '2026-12-13',
      parts: [
        { partNumber: 'LC-BETA-02', itemNumber: '1', description: 'REAR CROSSMEMBER', quantity: 3 },
        { partNumber: 'LC-SHARED-99', itemNumber: '2', description: 'CORNER GUSSET 6MM', quantity: 8 },
      ],
    },
    bizId
  );

  assert(dbInv1 && dbInv2, 'createDelivery must return both created deliveries');

  const deliveryGroup = await svc.createGroup(
    {
      name: 'Laser Central Delivery (INV-101, INV-102)',
      deliveryIds: [dbInv1.id, dbInv2.id],
    },
    bizId
  );
  assert(deliveryGroup, 'createGroup must create 1-Delivery group');
  assert.equal(deliveryGroup.deliveryIds.length, 2);

  // Scan Invoice 1 unique part
  const scan1 = await svc.scanGroupPart(
    deliveryGroup.id,
    { code: 'LC-ALPHA-01', receivedQuantity: 2 },
    bizId
  );
  assert.equal(scan1.matched, true);
  assert.equal((scan1 as any).deliveryId, dbInv1.id);

  // Scan Invoice 2 unique part within the same delivery session
  const scan2 = await svc.scanGroupPart(
    deliveryGroup.id,
    { code: 'REAR CROSSMEMBER', receivedQuantity: 3 },
    bizId
  );
  assert.equal(scan2.matched, true);
  assert.equal((scan2 as any).deliveryId, dbInv2.id);

  // Scan shared part -> returns ambiguous across both invoices
  const scanSharedAmbig = await svc.scanGroupPart(
    deliveryGroup.id,
    { code: 'LC-SHARED-99', receivedQuantity: 4 },
    bizId
  );
  assert.equal(scanSharedAmbig.status, 'ambiguous');
  assert.equal(scanSharedAmbig.conflictCandidates?.length, 2);

  // Allocate first shared scan to INV-101 -> completes INV-101 independently while INV-102 stays receiving
  const scanSharedInv1 = await svc.scanGroupPart(
    deliveryGroup.id,
    {
      code: 'LC-SHARED-99',
      receivedQuantity: 4,
      targetDeliveryId: dbInv1.id,
      targetPartId: dbInv1.parts[1].id,
    },
    bizId
  );
  assert.equal(scanSharedInv1.matched, true);
  assert.equal((scanSharedInv1 as any).deliveryId, dbInv1.id);

  const inv1After = await svc.getDeliveryById(dbInv1.id, bizId);
  const inv2Mid = await svc.getDeliveryById(dbInv2.id, bizId);
  assert.equal(
    inv1After?.parts.every((p) => p.status === 'received'),
    true,
    'INV-101 has all parts received independently'
  );
  assert.equal(
    inv2Mid?.parts.filter((p) => p.status === 'received').length,
    1,
    'INV-102 still has 1 received and 1 open part until its last part is scanned'
  );
  assert.notEqual(
    inv2Mid?.parts.find((p) => p.partNumber === 'LC-SHARED-99')?.status,
    'received',
    'INV-102 shared part stays unreceived until allocated'
  );

  // Next scan of LC-SHARED-99 auto-resolves to INV-102 and completes it!
  const scanSharedInv2 = await svc.scanGroupPart(
    deliveryGroup.id,
    { code: 'LC-SHARED-99', receivedQuantity: 8 },
    bizId
  );
  assert.equal(scanSharedInv2.matched, true);
  assert.equal((scanSharedInv2 as any).deliveryId, dbInv2.id);

  const inv2After = await svc.getDeliveryById(dbInv2.id, bizId);
  assert.equal(
    inv2After?.parts.every((p) => p.status === 'received'),
    true,
    'INV-102 has all parts received independently after last scan'
  );

  // Reject unrelated code
  const scanInvalid = await svc.scanGroupPart(
    deliveryGroup.id,
    { code: 'NOT-IN-DELIVERY', receivedQuantity: 1 },
    bizId
  );
  assert.equal(scanInvalid.status, 'not_found');
  assert.equal(scanInvalid.matched, false);

  console.log('  ✅ PASS: Server scanGroupPart scans across all grouped invoices while keeping independent completion');
  console.log('\n🎉 ALL WHOLE-DELIVERY MULTI-INVOICE SCANNING CHECKS PASSED!');
}

runTests().catch((err) => {
  console.error('❌ Verification failed:', err);
  process.exit(1);
});
