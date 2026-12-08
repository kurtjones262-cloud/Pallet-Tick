import assert from 'node:assert/strict';
import {
  validateDocketExtractionQuality,
  mergeComplementaryParsedItems,
  validateAndNormalizeGeminiDocket,
  parsePositionalAndSupplierLineItem,
} from '../src/utils/docketParser.ts';
import type { ExtractedDocketItem } from '../src/server/docketOcr.ts';
import {
  findMatchingPartsInDelivery,
  processScannedCode,
  addPartToDelivery,
  editPartInDelivery,
  saveDeliveryPartsBatch,
  saveStoredDeliveries,
} from '../src/utils/storage.ts';
import { detectDuplicateScan } from '../src/utils/duplicateDetection.ts';
import { evaluatePalletLabelMatch } from '../src/utils/palletLabelOcr.ts';
import { generateDeliveryCsvContent } from '../src/utils/pdfExport.ts';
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
  console.log('🧪 Testing Dual-Column (Client Part Code + Part Description) & Repeated Part Rows...\n');

  // 1. Parser preserves repeated rows with different quantities without flagging duplicates
  const itemA1: ExtractedDocketItem = {
    partNumber: 'CPC-100',
    itemNumber: '1',
    description: 'BASE PLATE 10MM',
    quantity: 4,
    pageNumber: 1,
    confidence: 'high',
  };
  const itemA2: ExtractedDocketItem = {
    partNumber: 'CPC-100',
    itemNumber: '5',
    description: 'BASE PLATE 10MM',
    quantity: 12,
    pageNumber: 1,
    confidence: 'high',
  };

  const merged = mergeComplementaryParsedItems([itemA1, itemA2], [itemA1, itemA2]);
  assert.equal(merged.length, 2, 'mergeComplementaryParsedItems must keep both repeated occurrences separate');
  assert.equal(merged[0].quantity, 4);
  assert.equal(merged[1].quantity, 12);

  const normalizedDocket = validateAndNormalizeGeminiDocket({
    docketNumber: 'DK-9001',
    supplier: 'Laser Central',
    deliveryDate: '2026-12-07',
    items: [itemA1, itemA2],
    confidenceScore: 95,
    needsManualReview: false,
  });
  assert.equal(normalizedDocket.items.length, 2, 'validateAndNormalizeGeminiDocket must preserve both repeated rows');
  assert.equal(normalizedDocket.items[0].validationFlags?.includes('duplicate_entry') ?? false, false);
  assert.equal(normalizedDocket.items[1].validationFlags?.includes('duplicate_entry') ?? false, false);

  const quality = validateDocketExtractionQuality([itemA1, itemA2], 0);
  assert.equal(quality.flaggedRowCount, 0, 'Repeated parts with different lines/quantities must not be flagged');
  assert.equal(
    quality.flagsSummary.some((s) => s.toLowerCase().includes('duplicate')),
    false,
    'Repeated parts with different lines/quantities must not trigger duplicate warning'
  );

  // 2. Positional parser preserves both Client Part Code and Part Description cleanly
  const parsedPositional = parsePositionalAndSupplierLineItem(
    { text: '10 4 EA J160798107 GUSSET BRACKET 6MM', words: [] } as any,
    'Pallet 1',
    1,
    'DK-9001',
    'laser_central'
  );
  assert(parsedPositional, 'Positional line should parse');
  assert.equal(parsedPositional.partNumber, 'J160798107');
  assert.equal(parsedPositional.description, 'GUSSET BRACKET 6MM');
  console.log('  ✅ PASS: Parser preserves repeated rows separately and keeps both Client Part Code & Part Description');

  // 3. Scanning matches either Client Part Code OR Part Description, and handles multiple occurrences
  const delivery: Delivery = {
    id: 'del_test_multi',
    docketNumber: 'DK-9001',
    supplier: 'GCI',
    supplierProfile: 'gci',
    deliveryDate: '2026-12-07',
    createdAt: '2026-12-07T00:00:00.000Z',
    updatedAt: '2026-12-07T00:00:00.000Z',
    status: 'receiving',
    docketAttachments: [],
    unexpectedParts: [],
    scanHistory: [],
    parts: [
      {
        id: 'p1',
        docketLineIndex: 1,
        partNumber: 'CPC-100',
        itemNumber: '1',
        description: 'BASE PLATE 10MM',
        quantity: 1,
        status: 'outstanding',
      },
      {
        id: 'p2',
        docketLineIndex: 2,
        partNumber: 'CPC-200',
        itemNumber: '2',
        description: 'SIDE FLANGE 8MM',
        quantity: 6,
        status: 'outstanding',
      },
      {
        id: 'p3',
        docketLineIndex: 3,
        partNumber: 'CPC-100',
        itemNumber: '3',
        description: 'BASE PLATE 10MM',
        quantity: 12,
        status: 'outstanding',
      },
    ],
  };
  saveStoredDeliveries([delivery]);

  // Match by Client Part Code -> returns both p1 and p3
  const matchesByCode = findMatchingPartsInDelivery(delivery, 'CPC-100');
  assert.equal(matchesByCode.length, 2);
  assert.equal(matchesByCode[0].matchMode, 'exact-part');

  // Match by Part Description -> returns p2
  const matchesByDesc = findMatchingPartsInDelivery(delivery, 'SIDE FLANGE 8MM');
  assert.equal(matchesByDesc.length, 1);
  assert.equal(matchesByDesc[0].part.id, 'p2');
  assert.equal(matchesByDesc[0].matchMode, 'exact-description');

  // Match repeated part by Part Description -> returns both p1 and p3
  const matchesRepeatedByDesc = findMatchingPartsInDelivery(delivery, 'BASE PLATE 10MM');
  assert.equal(matchesRepeatedByDesc.length, 2);
  assert.equal(matchesRepeatedByDesc[0].matchMode, 'exact-description');

  // processScannedCode requires quantity confirmation even when first occurrence has Qty 1 because another open line exists
  const scanRes = processScannedCode(delivery, 'BASE PLATE 10MM');
  assert.equal(scanRes.result.status, 'requires_quantity');
  assert.equal(scanRes.result.pendingQuantityConfirmation?.matchedMode, 'exact-description');

  // Duplicate detection: if p1 is received, p3 is STILL open -> isDuplicate must be false!
  const partiallyReceivedDelivery: Delivery = {
    ...delivery,
    parts: delivery.parts.map((p) =>
      p.id === 'p1' ? { ...p, status: 'received', receivedQuantity: 1, scannedAt: '2026-12-07T01:00:00.000Z' } : p
    ),
  };
  const dupWhileOpen = detectDuplicateScan(partiallyReceivedDelivery, 'CPC-100');
  assert.equal(dupWhileOpen.isDuplicate, false, 'Must NOT block scanning second occurrence while still open');

  const dupWhileOpenByDesc = detectDuplicateScan(partiallyReceivedDelivery, 'BASE PLATE 10MM');
  assert.equal(dupWhileOpenByDesc.isDuplicate, false, 'Must NOT block description scan while second occurrence is open');

  // Only once ALL occurrences (p1 AND p3) are received does duplicate detection fire
  const allOccurrencesReceived: Delivery = {
    ...partiallyReceivedDelivery,
    parts: partiallyReceivedDelivery.parts.map((p) =>
      p.id === 'p3' ? { ...p, status: 'received', receivedQuantity: 12, scannedAt: '2026-12-07T02:00:00.000Z' } : p
    ),
  };
  const dupWhenAllDone = detectDuplicateScan(allOccurrencesReceived, 'CPC-100');
  assert.equal(dupWhenAllDone.isDuplicate, true);
  console.log('  ✅ PASS: Scanning matches either Client Part Code or Part Description, enforces qty confirmation, and allows remaining occurrences');

  // 4. OCR Pallet Label matches by either Client Part Code or Part Description
  const ocrByDesc = evaluatePalletLabelMatch('SIDE FLANGE 8MM', 6, delivery.parts, 'high');
  assert.equal(ocrByDesc.matchedPart?.id, 'p2');
  assert.equal(ocrByDesc.statusColor, 'green');
  console.log('  ✅ PASS: OCR Pallet Label matching supports Part Description as well as Client Part Code');

  // 5. Storage add/edit/batch-save allow repeated part codes on the same docket
  const afterAdd = addPartToDelivery(delivery.id, {
    partNumber: 'CPC-100',
    description: 'BASE PLATE 10MM',
    quantity: 7,
  });
  assert(afterAdd && afterAdd.parts.length === 4);

  const addedId = afterAdd.parts[3].id;
  const afterEdit = editPartInDelivery(delivery.id, addedId, {
    partNumber: 'CPC-100',
    quantity: 9,
  });
  assert(afterEdit && afterEdit.parts[3].quantity === 9);

  const afterBatch = saveDeliveryPartsBatch(
    delivery.id,
    afterEdit.parts.map((p) => ({
      id: p.id,
      partNumber: p.partNumber,
      itemNumber: p.itemNumber,
      description: p.description,
      quantity: p.quantity ?? 1,
    }))
  );
  assert(afterBatch && afterBatch.parts.length === 4);
  console.log('  ✅ PASS: addPartToDelivery, editPartInDelivery, and saveDeliveryPartsBatch preserve repeated Client Part Codes');

  // 6. CSV Export includes both Client Part Code & Part Description columns and keeps rows separate
  const csv = generateDeliveryCsvContent(afterBatch);
  const csvLines = csv.trim().split('\n');
  assert(csvLines[0].includes('Client Part Code') && csvLines[0].includes('Part Description'));
  assert.equal(csvLines.length, 5, 'Header + 4 distinct rows (no merging)');
  console.log('  ✅ PASS: CSV export includes Client Part Code & Part Description columns with separate rows');

  // 7. Database service (D1 SQLite) preserves repeated part rows & scanGroupPart supports description + multi-line ambiguity
  const db = new NodeSqliteD1Adapter(':memory:');
  const svc = new PalletTrackDbService(db as any);
  await svc.ensureSchemaReady();

  const bizId = 'biz_test_dual';
  await db
    .prepare(
      `INSERT INTO businesses (id, name, active, created_at, updated_at) VALUES (?, ?, 1, ?, ?)`
    )
    .bind(bizId, 'Test Fabrication Pty Ltd', '2026-12-07T00:00:00.000Z', '2026-12-07T00:00:00.000Z')
    .run();

  const created = await svc.createDelivery(
    {
      docketNumber: 'DK-DB-1',
      supplier: 'Laser Central',
      deliveryDate: '2026-12-07',
      parts: [
        { partNumber: 'BRK-55', itemNumber: '1', description: 'MOUNT BRACKET', quantity: 3 },
        { partNumber: 'BRK-55', itemNumber: '4', description: 'MOUNT BRACKET', quantity: 10 },
      ],
    },
    bizId
  );
  assert(created, 'createDelivery must return created delivery');
  assert.equal(created.parts.length, 2);

  // Add another repeated occurrence via addDeliveryPart & batchSaveDeliveryParts
  await svc.addDeliveryPart(
    created.id,
    {
      partNumber: 'BRK-55',
      description: 'MOUNT BRACKET',
      quantity: 5,
    },
    undefined,
    bizId
  );
  const afterDbBatch = await svc.batchSaveDeliveryParts(
    created.id,
    [
      { id: created.parts[0].id, partNumber: 'BRK-55', itemNumber: '1', description: 'MOUNT BRACKET', quantity: 3 },
      { id: created.parts[1].id, partNumber: 'BRK-55', itemNumber: '4', description: 'MOUNT BRACKET', quantity: 10 },
    ],
    undefined,
    bizId
  );
  assert.equal(afterDbBatch.delivery?.parts.length, 2);

  // Create group with 1 docket having repeated lines -> scanGroupPart should return ambiguous when >1 line matches!
  const group = await svc.createGroup({ name: 'Test Group', deliveryIds: [created.id] }, bizId);
  assert(group, 'createGroup must return created group');
  const ambigByDesc = await svc.scanGroupPart(
    group.id,
    {
      code: 'MOUNT BRACKET',
      receivedQuantity: 3,
    },
    bizId
  );
  assert.equal(ambigByDesc.status, 'ambiguous');
  assert.equal(ambigByDesc.conflictCandidates?.length, 2);

  // Confirm line 1 by targetPartId
  const commitLine1 = await svc.scanGroupPart(
    group.id,
    {
      code: 'MOUNT BRACKET',
      receivedQuantity: 3,
      targetDeliveryId: created.id,
      targetPartId: created.parts[0].id,
    },
    bizId
  );
  assert.equal(commitLine1.matched, true);

  // Now scanning again by Client Part Code resolves cleanly to line 2 (the remaining open line)!
  const commitLine2 = await svc.scanGroupPart(
    group.id,
    {
      code: 'BRK-55',
      receivedQuantity: 10,
    },
    bizId
  );
  assert.equal(commitLine2.matched, true);
  assert.equal((commitLine2 as any).part?.id, created.parts[1].id);
  console.log('  ✅ PASS: D1 DbService preserves repeated parts and scanGroupPart matches by either Client Part Code or Part Description');

  console.log('\n🎉 ALL DUAL-COLUMN & REPEATED-PART VERIFICATION CHECKS PASSED!');
}

runTests().catch((err) => {
  console.error('❌ Verification failed:', err);
  process.exit(1);
});
