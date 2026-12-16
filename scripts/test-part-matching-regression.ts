import assert from 'node:assert/strict';
import {
  findMatchingPartsInDelivery,
  findMatchingPartsInGroup,
  processScannedCode,
  addPartToDelivery,
  editPartInDelivery,
  saveStoredDeliveries,
  getStoredDeliveries,
} from '../src/utils/storage.ts';
import { detectDuplicateScan } from '../src/utils/duplicateDetection.ts';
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
  localStorage.clear();

  console.log('🧪 Running Part-Number Matching Regression Suite...\n');

  // ---------------------------------------------------------------------------
  // 1. Leading 'P' / 'PN' / 'PART' part numbers + hidden/Unicode formatting
  // ---------------------------------------------------------------------------
  const leadingPDelivery: Delivery = {
    id: 'del_reg_leading_p',
    docketNumber: 'REG-9001',
    supplier: 'Laser Central',
    deliveryDate: '2026-12-16',
    createdAt: '2026-12-16T00:00:00.000Z',
    updatedAt: '2026-12-16T00:00:00.000Z',
    status: 'receiving',
    version: 1,
    docketAttachments: [],
    unexpectedParts: [],
    scanHistory: [],
    parts: [
      {
        id: 'p_row_1',
        docketLineIndex: 1,
        itemNumber: '01',
        partNumber: 'PLT\u200B-\u00AD204', // Hidden ZWSP + soft hyphen in stored invoice
        description: 'UNRELATED BRACKET #1',
        quantity: 4,
        status: 'outstanding',
      },
      {
        id: 'p_row_2',
        docketLineIndex: 2,
        itemNumber: '02',
        partNumber: 'PN-45',
        description: 'MOUNTING\u00A0PLATE 45',
        quantity: 2,
        status: 'outstanding',
      },
      {
        id: 'p_row_3',
        docketLineIndex: 3,
        itemNumber: '03',
        partNumber: 'P-1',
        revision: 'A',
        description: 'TOP COVER',
        quantity: 3,
        status: 'outstanding',
      },
      {
        id: 'p_row_4',
        docketLineIndex: 4,
        itemNumber: '04',
        partNumber: '12005-01', // Hyphenated numeric code ending in "-01"
        description: 'CHANNEL FRAME',
        quantity: 5,
        status: 'outstanding',
      },
      {
        id: 'p_row_5',
        docketLineIndex: 5,
        itemNumber: '05',
        partNumber: '45',
        description: 'SPACER 45',
        quantity: 1,
        status: 'outstanding',
      },
    ],
  };

  // Variants that must match PLT-204 cleanly
  const pltVariants = [
    'PLT-204',
    'plt-204',
    'PLT - 204',
    'PLT204',
    ']C1PLT-204',
    '*PLT-204*',
    'PART: PLT-204',
    'P/N: PLT-204',
    'PART NO: PLT\u2010204',
    '\uFEFFＰＬＴ－２０４\u200F', // BOM + fullwidth + RTL mark
    '\x1dPLT-204\x04', // GS1 group separator / EOT control bytes
    'PART: PLT-204\nQTY: 4',
    '{"partNumber":"PLT-204","qty":4}',
  ];

  for (const variant of pltVariants) {
    const matches = findMatchingPartsInDelivery(leadingPDelivery, variant);
    assert.equal(matches.length, 1, `Expected "${JSON.stringify(variant)}" to match PLT-204`);
    assert.equal(matches[0].part.id, 'p_row_1');
    assert.equal(matches[0].matchMode, 'exact-part');
  }
  console.log('✓ Hidden Unicode/control chars, AIM prefixes, fullwidth, Code-39 & structured QR match PLT-204');

  // Verify "PN-45" does not get stripped to "45"
  const pn45Matches = findMatchingPartsInDelivery(leadingPDelivery, 'PN-45');
  assert.equal(pn45Matches.length, 1);
  assert.equal(pn45Matches[0].part.id, 'p_row_2', '"PN-45" must match PN-45, not 45');

  const exact45Matches = findMatchingPartsInDelivery(leadingPDelivery, '45');
  assert.equal(exact45Matches.length, 1);
  assert.equal(exact45Matches[0].part.id, 'p_row_5', '"45" must match 45, not PN-45');

  // Verify short P-1 with and without separator & revision suffix
  assert.equal(findMatchingPartsInDelivery(leadingPDelivery, 'P1')[0]?.part.id, 'p_row_3');
  assert.equal(findMatchingPartsInDelivery(leadingPDelivery, 'P-1-A')[0]?.part.id, 'p_row_3');
  assert.equal(findMatchingPartsInDelivery(leadingPDelivery, 'P-1 REV A')[0]?.part.id, 'p_row_3');

  // Verify hyphenated numeric part "12005-01" is NOT hijacked by docket line itemNumber "01"
  const hyphenNumericMatches = findMatchingPartsInDelivery(leadingPDelivery, '12005-01');
  assert.equal(hyphenNumericMatches.length, 1);
  assert.equal(hyphenNumericMatches[0].part.id, 'p_row_4');
  assert.equal(hyphenNumericMatches[0].matchMode, 'exact-part');

  // Verify real docket barcode "482910-03" matches zero-padded itemNumber "03"
  const barcodeIdxMatches = findMatchingPartsInDelivery(leadingPDelivery, '482910-03');
  assert.equal(barcodeIdxMatches.length, 1);
  assert.equal(barcodeIdxMatches[0].part.id, 'p_row_3');
  assert.equal(barcodeIdxMatches[0].matchMode, 'docket-no');
  console.log('✓ Leading P / PN-45 isolation, revision suffixes, and hyphenated part priority verified');

  // ---------------------------------------------------------------------------
  // 2. Duplicate detection & repeated lines with different quantities
  // ---------------------------------------------------------------------------
  const dupDelivery: Delivery = {
    ...leadingPDelivery,
    id: 'del_reg_dup',
    parts: [
      {
        id: 'p_rep_1',
        docketLineIndex: 1,
        itemNumber: '1',
        partNumber: 'PLT-999',
        description: 'GUSSET A',
        quantity: 2,
        receivedQuantity: 0,
        status: 'outstanding',
      },
      {
        id: 'p_rep_2',
        docketLineIndex: 2,
        itemNumber: '2',
        partNumber: 'PLT-999',
        description: 'GUSSET A',
        quantity: 6,
        receivedQuantity: 0,
        status: 'outstanding',
      },
      {
        id: 'p_done_1',
        docketLineIndex: 3,
        itemNumber: '3',
        partNumber: 'PLT-DONE',
        description: 'DONE PANEL',
        quantity: 3,
        receivedQuantity: 3,
        status: 'received',
        scannedCode: 'PART: PLT-DONE',
        scannedAt: '2026-12-16T01:00:00.000Z',
        lastScannedByName: 'Alex',
      },
    ],
  };

  const repScan = processScannedCode(dupDelivery, '*PLT\u200B-999*');
  assert.equal(repScan.result.status, 'requires_quantity');
  assert.equal(repScan.result.detectedType, 'qr');

  const completedDup = detectDuplicateScan(dupDelivery, ']C1PLT-DONE');
  assert.equal(completedDup.isDuplicate, true);
  assert.equal(completedDup.partNumber, 'PLT-DONE');

  const completedScanRes = processScannedCode(dupDelivery, 'ＰＬＴ－ＤＯＮＥ');
  assert.equal(completedScanRes.result.status, 'duplicate');
  console.log('✓ Duplicate detection & repeated identical part-line handling preserved');

  // ---------------------------------------------------------------------------
  // 3. Stale cache prevention: add/edit bumps version + sanitizes stored text
  // ---------------------------------------------------------------------------
  saveStoredDeliveries([leadingPDelivery]);
  const storedAfterRead = getStoredDeliveries();
  const normalized = storedAfterRead.find((d) => d.id === leadingPDelivery.id)!;
  assert.ok(normalized);
  assert.equal(normalized.parts[0].partNumber, 'PLT-204');
  assert.equal(normalized.parts[1].description, 'MOUNTING PLATE 45');

  const added = addPartToDelivery(normalized.id, {
    partNumber: 'p\u200blt\u2010305',
    description: 'NEW\u00A0PART',
    quantity: 4,
  });
  assert.ok(added);
  const newPart = added!.parts[added!.parts.length - 1];
  assert.equal(newPart.partNumber, 'PLT-305');
  assert.equal(newPart.description, 'NEW PART');
  assert.ok((added!.version ?? 1) > (normalized.version ?? 1));

  const edited = editPartInDelivery(normalized.id, newPart.id, {
    partNumber: 'p/n: plt-305-rev1\u00AD',
    description: 'UPDATED\u200B DESC',
  });
  assert.ok(edited);
  const editedPart = edited!.parts.find((p) => p.id === newPart.id);
  assert.equal(editedPart?.partNumber, 'P/N: PLT-305-REV1');
  assert.ok((editedPart?.version ?? 1) > (newPart.version ?? 1));
  assert.ok(getStoredDeliveries().some((d) => d.id === normalized.id));
  console.log('✓ Storage add/edit sanitization and version increments verified');

  // ---------------------------------------------------------------------------
  // 4. Server D1 scanGroupPart matching (leading 'P', hidden chars, group match)
  // ---------------------------------------------------------------------------
  const db = new NodeSqliteD1Adapter(':memory:');
  const service = new PalletTrackDbService(db as any);
  await service.ensureSchemaReady();

  const biz = await service.registerBusiness({
    businessName: 'Regression Laser Pty Ltd',
    ownerName: 'Owner',
    ownerCode: 'OWN1',
    ownerPin: '1234',
  });
  const bizId = biz.business.id;

  await service.createDelivery(
    {
      id: 'srv_del_1',
      docketNumber: 'SRV-101',
      supplier: 'Laser Central',
      deliveryDate: '2026-12-16',
      parts: [
        {
          id: 'srv_p1',
          docketLineIndex: 1,
          itemNumber: '01',
          partNumber: 'PLT\u200B-204', // Dirty input should be sanitized on DB write
          description: 'PLATE 204',
          quantity: 4,
          status: 'outstanding',
        },
        {
          id: 'srv_p2',
          docketLineIndex: 2,
          itemNumber: '02',
          partNumber: '12005-01',
          description: 'HYPHEN PART',
          quantity: 2,
          status: 'outstanding',
        },
      ],
    },
    bizId
  );

  await service.createDelivery(
    {
      id: 'srv_del_2',
      docketNumber: 'SRV-102',
      supplier: 'Laser Central',
      deliveryDate: '2026-12-16',
      parts: [
        {
          id: 'srv_p3',
          docketLineIndex: 3,
          itemNumber: '03',
          partNumber: 'PN-45',
          description: 'CROSSBRACE 45',
          quantity: 5,
          status: 'outstanding',
        },
      ],
    },
    bizId
  );

  const group = await service.createGroup(
    {
      name: 'Regression Group',
      deliveryIds: ['srv_del_1', 'srv_del_2'],
      createdBy: biz.user.id,
    },
    bizId
  );
  assert.ok(group);

  // Leading 'P' part with fullwidth / AIM prefix / invisible char must succeed on server!
  const srvScan1: any = await service.scanGroupPart(
    group.id,
    {
      code: ']C1\u200BＰＬＴ－２０４',
      scannedVia: 'barcode',
      receivedQuantity: 4,
      userId: biz.user.id,
      employeeName: biz.user.employeeName,
      employeeRole: biz.user.role,
    },
    bizId
  );
  assert.equal(srvScan1.matched, true);
  assert.equal(srvScan1.deliveryId, 'srv_del_1');
  assert.equal(srvScan1.part?.id, 'srv_p1');
  assert.equal(srvScan1.part?.partNumber, 'PLT-204');

  // Re-scanning completed PLT-204 with "PART: PLT-204" must return duplicate
  const srvDup1: any = await service.scanGroupPart(
    group.id,
    {
      code: 'PART: PLT-204',
      scannedVia: 'qr',
      receivedQuantity: 4,
      userId: biz.user.id,
      employeeName: biz.user.employeeName,
      employeeRole: biz.user.role,
    },
    bizId
  );
  assert.equal(srvDup1.duplicate, true);

  // Scanning "12005-01" must hit srv_p2 (exact-part), NOT srv_p1 (line #01)
  const srvScan2: any = await service.scanGroupPart(
    group.id,
    {
      code: '12005-01',
      scannedVia: 'qr',
      receivedQuantity: 2,
      userId: biz.user.id,
      employeeName: biz.user.employeeName,
      employeeRole: biz.user.role,
    },
    bizId
  );
  assert.equal(srvScan2.matched, true);
  assert.equal(srvScan2.part?.id, 'srv_p2');

  // Scanning cross-invoice "PN-45" via group scan must hit srv_del_2 / srv_p3
  const srvScan3: any = await service.scanGroupPart(
    group.id,
    {
      code: 'PN-45',
      scannedVia: 'qr',
      receivedQuantity: 5,
      userId: biz.user.id,
      employeeName: biz.user.employeeName,
      employeeRole: biz.user.role,
    },
    bizId
  );
  assert.equal(srvScan3.matched, true);
  assert.equal(srvScan3.deliveryId, 'srv_del_2');
  assert.equal(srvScan3.part?.id, 'srv_p3');

  // Also test cross-group client matching helper for PLT-204 across group
  const clientGroupMatches = findMatchingPartsInGroup([normalized, dupDelivery], 'PLT-204');
  assert.equal(clientGroupMatches.length, 1);
  assert.equal(clientGroupMatches[0].part.id, 'p_row_1');

  console.log('✓ Server D1 group scan matching, sanitization & duplicate protection verified\n');
  console.log('✅ ALL PART-MATCHING REGRESSION CHECKS PASSED!');
}

runTests().catch((err) => {
  console.error('❌ Part-matching regression test failed:', err);
  process.exit(1);
});
