import fs from 'fs';
import path from 'path';
import assert from 'node:assert/strict';
import { execFileSync } from 'child_process';
import {
  validateClientExtractedDocketResult,
  validateAndNormalizeGeminiDocket,
  CLIENT_MULTI_PAGE_PER_REQUEST_TIMEOUT_MS,
} from '../src/utils/offlineOcr.ts';
import {
  ExtractedDocketResult,
  isGciExcludedNonPartItem,
  PageSlicePayload,
} from '../src/server/docketOcr.ts';

interface SliceDims {
  origW: number;
  origH: number;
  scaledW: number;
  scaledH: number;
  upperH: number;
  lowerStartY: number;
  lowerH: number;
  fullBytes: number;
  upperBytes: number;
  lowerBytes: number;
}

function prepareClientSlicesWithImageMagick(
  absImagePath: string,
  pageNumber: number,
  outDir: string,
  maxDimension = 1800,
  jpegQuality = 82
): { slice: PageSlicePayload; dims: SliceDims } {
  const identifyOut = execFileSync('identify', ['-format', '%w %h', absImagePath], {
    encoding: 'utf8',
  }).trim();
  const [origW, origH] = identifyOut.split(/\s+/).map((n) => parseInt(n, 10));
  const scale = Math.max(origW, origH) > maxDimension ? maxDimension / Math.max(origW, origH) : 1;
  const scaledW = Math.max(1, Math.round(origW * scale));
  const scaledH = Math.max(1, Math.round(origH * scale));
  const upperH = Math.max(1, Math.round(scaledH * 0.58));
  const lowerStartY = Math.floor(scaledH * 0.42);
  const lowerH = Math.max(1, scaledH - lowerStartY);

  const fullPath = path.join(outDir, `p${pageNumber}_full.jpg`);
  const upperPath = path.join(outDir, `p${pageNumber}_upper.jpg`);
  const lowerPath = path.join(outDir, `p${pageNumber}_lower.jpg`);

  execFileSync('convert', [
    absImagePath,
    '-auto-orient',
    '-resize',
    `${scaledW}x${scaledH}!`,
    '-quality',
    String(jpegQuality),
    fullPath,
  ]);
  execFileSync('convert', [
    fullPath,
    '-crop',
    `${scaledW}x${upperH}+0+0`,
    '+repage',
    '-quality',
    String(jpegQuality),
    upperPath,
  ]);
  execFileSync('convert', [
    fullPath,
    '-crop',
    `${scaledW}x${lowerH}+0+${lowerStartY}`,
    '+repage',
    '-quality',
    String(jpegQuality),
    lowerPath,
  ]);

  const fullBuf = fs.readFileSync(fullPath);
  const upperBuf = fs.readFileSync(upperPath);
  const lowerBuf = fs.readFileSync(lowerPath);

  return {
    slice: {
      fullDataUrl: `data:image/jpeg;base64,${fullBuf.toString('base64')}`,
      upperDataUrl: `data:image/jpeg;base64,${upperBuf.toString('base64')}`,
      lowerDataUrl: `data:image/jpeg;base64,${lowerBuf.toString('base64')}`,
    },
    dims: {
      origW,
      origH,
      scaledW,
      scaledH,
      upperH,
      lowerStartY,
      lowerH,
      fullBytes: fullBuf.length,
      upperBytes: upperBuf.length,
      lowerBytes: lowerBuf.length,
    },
  };
}

function buildReviewModalDraftsFromResult(extractedData: ExtractedDocketResult) {
  const sourceList =
    Array.isArray(extractedData.separatedDockets) && extractedData.separatedDockets.length > 0
      ? extractedData.separatedDockets
      : [extractedData];

  return sourceList.map((src, idx) => {
    const rule = /\bgci\b/i.test(src.supplier || '') ? 'gci' : 'gci';
    const isGciMissingJobNo = rule === 'gci' && !String(src.docketNumber || '').trim();
    const items = (src.items || []).filter(
      (it) => !isGciExcludedNonPartItem(it.partNumber, it.description)
    );
    return {
      tabIndex: idx + 1,
      docketRefNumber: src.docketNumber || '',
      poOrderNumber: src.orderNumber || '',
      jobNumber: src.jobNumber || '',
      supplier: src.supplier,
      deliveryDate: src.deliveryDate,
      palletCount: src.palletCount || 1,
      sourcePageNumbers: src.sourcePageNumbers || [idx + 1],
      separationUncertain: Boolean(src.separationUncertain) || isGciMissingJobNo,
      separationReason: src.separationReason,
      validationFlags: Array.from(
        new Set(
          [...(src.validationFlags || []), ...(src.validationWarnings || [])]
            .map((w) => String(w || '').trim())
            .filter(Boolean)
        )
      ),
      missingRowNumbers: Array.isArray(src.missingRowNumbers) ? src.missingRowNumbers : [],
      excludedRowNumbers: Array.isArray(src.excludedRowNumbers) ? src.excludedRowNumbers : [],
      itemsCount: items.length,
      items,
    };
  });
}

function checkCombinedSaveReadiness(drafts: ReturnType<typeof buildReviewModalDraftsFromResult>) {
  const errors: string[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < drafts.length; i++) {
    const d = drafts[i];
    const cleanDk = d.docketRefNumber.trim().toUpperCase();
    if (!cleanDk) {
      errors.push(`Docket ${i + 1} is missing a Docket Number.`);
      continue;
    }
    if (seen.has(cleanDk)) {
      errors.push(`Duplicate Docket # "${cleanDk}" across tabs.`);
    }
    seen.add(cleanDk);
    if (d.items.length === 0) {
      errors.push(`Docket "${cleanDk}" has 0 parts.`);
    }
    for (let r = 0; r < d.items.length; r++) {
      if (!String(d.items[r].partNumber || '').trim()) {
        errors.push(`Docket "${cleanDk}", Row ${r + 1} is missing a Part Number.`);
      }
    }
  }
  return { ready: errors.length === 0, errors };
}

async function main() {
  const e2eStartMs = Date.now();
  const root = process.cwd();

  const docketFixtures = [
    {
      label: 'Docket 1 (Job 194322 / Order 72018)',
      relPath: 'public/assets/aistudio/20261113_141321_de4a2e5c.jpg',
      expectedOrder: '72018',
      expectedJob: '194322',
      expectedDate: '2026-11-12',
      expectedMinPhysicalParts: 42,
      expectedSuffixRegex: /TAPPED|COUNTERSINK/i,
      expectedExclusions: false,
    },
    {
      label: 'Docket 2 (Job 194434 / Order 72046)',
      relPath: 'public/assets/aistudio/20261113_141315_4794f947.jpg',
      expectedOrder: '72046',
      expectedJob: '194434',
      expectedDate: '2026-11-12',
      expectedMinPhysicalParts: 25,
      expectedSuffixRegex: /NO CSK/i,
      expectedExclusions: true,
    },
    {
      label: 'Docket 3 (Job 194459 / Order 72047)',
      relPath: 'public/assets/aistudio/20261113_141329_62b17973.jpg',
      expectedOrder: '72047',
      expectedJob: '194459',
      expectedDate: '2026-11-12',
      expectedMinPhysicalParts: 14,
      expectedSuffixRegex: /NO CSK/i,
      expectedExclusions: true,
    },
  ];

  // 1. Verify sandbox server health (and GEMINI_API_KEY configured)
  const healthRes = await fetch('http://localhost:3000/api/health');
  assert.equal(healthRes.status, 200, 'Local server /api/health must return 200');
  const healthJson: any = await healthRes.json();
  assert.equal(healthJson.geminiConfigured, true, 'Sandbox GEMINI_API_KEY must be configured on server');

  // 2. Client image preparation (1800px / JPEG 82% / Full + Upper 0-58% + Lower 42-100%)
  const tmpDir = '/tmp/gci-3docket-slices';
  fs.mkdirSync(tmpDir, { recursive: true });

  const prepStartMs = Date.now();
  const pageSlices: PageSlicePayload[] = [];
  const prepReport: any[] = [];
  for (let i = 0; i < docketFixtures.length; i++) {
    const f = docketFixtures[i];
    const absPath = path.resolve(root, f.relPath);
    assert(fs.existsSync(absPath), `Missing original fixture image: ${f.relPath}`);
    const { slice, dims } = prepareClientSlicesWithImageMagick(absPath, i + 1, tmpDir, 1800, 82);
    pageSlices.push(slice);
    prepReport.push({
      page: i + 1,
      file: f.relPath,
      origDimensions: `${dims.origW}x${dims.origH}`,
      preparedDimensions: `${dims.scaledW}x${dims.scaledH}`,
      fullKB: Math.round(dims.fullBytes / 1024),
      upperKB: Math.round(dims.upperBytes / 1024),
      lowerKB: Math.round(dims.lowerBytes / 1024),
    });
  }
  const prepDurationMs = Date.now() - prepStartMs;

  const requestBody = JSON.stringify({
    images: [],
    pageSlices,
    startItemIndex: 1,
    supplierHint: 'gci',
  });
  const totalRequestBytes = requestBody.length;

  console.log('=== CLIENT IMAGE PREPARATION (1800px / JPEG 0.82 / 3 Slices Per Page) ===');
  console.log(JSON.stringify({ prepDurationMs, totalRequestKB: Math.round(totalRequestBytes / 1024), pages: prepReport }, null, 2));

  // 3. Call REAL backend /api/extract-docket with genuine Gemini API
  const controller = new AbortController();
  const timeoutTimer = setTimeout(() => controller.abort(), CLIENT_MULTI_PAGE_PER_REQUEST_TIMEOUT_MS);
  const apiStartMs = Date.now();
  let response: Response;
  try {
    response = await fetch('http://localhost:3000/api/extract-docket', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: requestBody,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timeoutTimer);
  }
  const apiDurationMs = Date.now() - apiStartMs;
  const httpStatus = response.status;
  const rawJson: any = await response.json();

  if (httpStatus !== 200) {
    console.error('=== LIVE EXTRACTION FAILED ===');
    console.error(JSON.stringify({ httpStatus, apiDurationMs, rawJson }, null, 2));
    process.exit(1);
  }

  // 4. Client validation & normalization stages (exact executeGeminiDocketExtraction steps)
  const validatedRaw = validateClientExtractedDocketResult(rawJson);
  const normalizedResult = validateAndNormalizeGeminiDocket(validatedRaw, 'gci');
  const e2eDurationMs = Date.now() - e2eStartMs;

  // 5. Simulate DocketOcrReviewModal draft state & combined save readiness (DO NOT SAVE)
  const drafts = buildReviewModalDraftsFromResult(normalizedResult);
  const saveReadiness = checkCombinedSaveReadiness(drafts);

  // Clean temp files
  fs.rmSync(tmpDir, { recursive: true, force: true });

  console.log('\n=== PERFORMANCE DIAGNOSTICS ===');
  console.log(
    JSON.stringify(
      {
        httpStatus,
        apiDurationMs,
        e2eDurationMs,
        primaryModelUsed: normalizedResult.aiModelUsed,
        fallbackUsed: normalizedResult.fallbackUsed,
        retryAttempts: normalizedResult.retryAttempts,
        ocrDiagnostics: rawJson.ocrDiagnostics,
      },
      null,
      2
    )
  );

  console.log('\n=== EXTRACTED & NORMALIZED THREE DOCKETS (REVIEW MODAL PREVIEW) ===');
  const summaryRows = drafts.map((d) => {
    const suffixMatches = d.items
      .filter((it) => /TAPPED|COUNTERSINK|NO\s*CSK/i.test(`${it.partNumber} ${it.description}`))
      .map((it) => `${it.itemNumber}:${it.partNumber}|${it.description}`);
    const hasExcludedLeak = d.items.some((it) =>
      /CUSTOMER[\s_-]*LABELS?|DELIVERY[\s_-]*EXCL|CUSTOMERS?\s*TRANSPORT/i.test(
        `${it.partNumber} ${it.description}`
      )
    );
    return {
      tabIndex: d.tabIndex,
      docketRefNumber: d.docketRefNumber,
      poOrderNumber: d.poOrderNumber,
      jobNumber: d.jobNumber,
      supplier: d.supplier,
      deliveryDate: d.deliveryDate,
      sourcePageNumbers: d.sourcePageNumbers,
      itemsCount: d.itemsCount,
      excludedRowNumbers: d.excludedRowNumbers,
      hasExcludedLeak,
      separationUncertain: d.separationUncertain,
      separationReason: d.separationReason || null,
      validationFlags: d.validationFlags,
      missingRowNumbers: d.missingRowNumbers,
      suffixSample: suffixMatches.slice(0, 6),
      firstItem: d.items[0] ? `${d.items[0].itemNumber}:${d.items[0].partNumber}(qty=${d.items[0].quantity},rev=${d.items[0].revision || ''})` : null,
      lastItem: d.items[d.items.length - 1]
        ? `${d.items[d.items.length - 1].itemNumber}:${d.items[d.items.length - 1].partNumber}(qty=${d.items[d.items.length - 1].quantity},rev=${d.items[d.items.length - 1].revision || ''})`
        : null,
    };
  });
  console.log(JSON.stringify(summaryRows, null, 2));
  console.log('\n=== COMBINED SAVE READINESS ===');
  console.log(JSON.stringify(saveReadiness, null, 2));

  // Enforce all 10 acceptance assertions on live response
  assert.equal(normalizedResult.aiModelUsed, 'gemini-4-hydrogen', 'Must use gemini-4-hydrogen primary model');
  assert.equal(normalizedResult.fallbackUsed, false, 'Must complete without fallback');
  assert.equal(drafts.length, 3, 'Must detect exactly 3 independent GCI dockets');

  for (let i = 0; i < docketFixtures.length; i++) {
    const exp = docketFixtures[i];
    const actual = drafts[i];
    assert.equal(actual.docketRefNumber, exp.expectedJob, `${exp.label}: Docket/Ref # must equal Job No`);
    assert.equal(actual.jobNumber, exp.expectedJob, `${exp.label}: jobNumber must equal Job No`);
    assert.equal(actual.poOrderNumber, exp.expectedOrder, `${exp.label}: PO/Order # must equal Client Order No`);
    assert.equal(actual.supplier, 'GCI', `${exp.label}: supplier must be GCI`);
    assert.equal(actual.deliveryDate, exp.expectedDate, `${exp.label}: deliveryDate must be 2026-11-12`);
    assert.deepEqual(actual.sourcePageNumbers, [i + 1], `${exp.label}: sourcePageNumbers must isolate page ${i + 1}`);
    assert.equal(actual.itemsCount, exp.expectedMinPhysicalParts, `${exp.label}: exact physical part count`);
    assert.equal(actual.separationUncertain, false, `${exp.label}: separationUncertain must be false`);
    assert.equal(actual.validationFlags.length, 0, `${exp.label}: must have zero false or leaked warnings`);
    assert.equal(actual.missingRowNumbers.length, 0, `${exp.label}: must have zero missing row numbers`);
    assert.equal(
      actual.items.some((it) => /CUSTOMER[\s_-]*LABELS?|DELIVERY[\s_-]*EXCL|CUSTOMERS?\s*TRANSPORT/i.test(`${it.partNumber} ${it.description}`)),
      false,
      `${exp.label}: CUSTOMER-LABELS / DELIVERY_EXCL must not appear in items`
    );
    assert(
      actual.items.some((it) => exp.expectedSuffixRegex.test(`${it.partNumber} ${it.description}`)),
      `${exp.label}: expected manufacturing suffix must be preserved`
    );
  }
  assert.equal(saveReadiness.ready, true, 'Combined save readiness must pass');
  assert(
    rawJson.ocrDiagnostics?.tokenUsage && typeof rawJson.ocrDiagnostics.tokenUsage.totalTokens === 'number',
    'ocrDiagnostics.tokenUsage must capture Gemini usageMetadata'
  );

  console.log('\n🎉 ALL 10 LIVE THREE-DOCKET GCI ACCEPTANCE CHECKS PASSED!');
}

main().catch((err) => {
  console.error('❌ Acceptance script crashed:', err);
  process.exit(1);
});
