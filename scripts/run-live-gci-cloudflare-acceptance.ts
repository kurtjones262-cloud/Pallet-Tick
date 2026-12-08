import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import dotenv from 'dotenv';
dotenv.config({ quiet: true });

import workerEntry, { clearWorkerModelCooldownsForTesting } from '../worker.ts';
import {
  onRequestPost as pagesExtractPost,
  clearPagesModelCooldownsForTesting,
} from '../functions/api/extract-docket.ts';
import {
  validateClientExtractedDocketResult,
  validateAndNormalizeGeminiDocket,
} from '../src/utils/offlineOcr.ts';
import {
  ExtractedDocketResult,
  isGciExcludedNonPartItem,
  PageSlicePayload,
} from '../src/server/docketOcr.ts';

function prepareClientSlicesWithImageMagick(
  absImagePath: string,
  pageNumber: number,
  outDir: string,
  maxDimension = 1800,
  jpegQuality = 82
): PageSlicePayload {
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

  return {
    fullDataUrl: `data:image/jpeg;base64,${fs.readFileSync(fullPath).toString('base64')}`,
    upperDataUrl: `data:image/jpeg;base64,${fs.readFileSync(upperPath).toString('base64')}`,
    lowerDataUrl: `data:image/jpeg;base64,${fs.readFileSync(lowerPath).toString('base64')}`,
  };
}

interface ObservedGeminiCall {
  model: string;
  imagePartCount: number;
  status: number;
  durationMs: number;
}

const EXPECTED_DOCKETS = [
  {
    label: 'Docket 1 (Job 194322 / Order 72018)',
    relPath: 'public/assets/aistudio/20261113_141321_de4a2e5c.jpg',
    expectedOrder: '72018',
    expectedJob: '194322',
    expectedDate: '2026-11-12',
    expectedPhysicalParts: 42,
    expectedSuffixRegex: /TAPPED|COUNTERSINK/i,
  },
  {
    label: 'Docket 2 (Job 194434 / Order 72046)',
    relPath: 'public/assets/aistudio/20261113_141315_4794f947.jpg',
    expectedOrder: '72046',
    expectedJob: '194434',
    expectedDate: '2026-11-12',
    expectedPhysicalParts: 25,
    expectedSuffixRegex: /NO CSK/i,
  },
  {
    label: 'Docket 3 (Job 194459 / Order 72047)',
    relPath: 'public/assets/aistudio/20261113_141329_62b17973.jpg',
    expectedOrder: '72047',
    expectedJob: '194459',
    expectedDate: '2026-11-12',
    expectedPhysicalParts: 14,
    expectedSuffixRegex: /NO CSK/i,
  },
];

function verifyExtractedResult(
  pathLabel: string,
  rawJson: any,
  observedCalls: ObservedGeminiCall[],
  totalDurationMs: number
) {
  const validatedRaw = validateClientExtractedDocketResult(rawJson);
  const normalized: ExtractedDocketResult = validateAndNormalizeGeminiDocket(validatedRaw, 'gci');

  assert.equal(observedCalls.length, 3, `${pathLabel}: must send 3 parallel per-page Gemini requests (not 1 monolithic request)`);
  for (const call of observedCalls) {
    assert.equal(call.model, 'gemini-4-hydrogen', `${pathLabel}: each sub-request must target gemini-4-hydrogen`);
    assert.equal(call.status, 200, `${pathLabel}: genuine Gemini sub-request must return HTTP 200`);
    assert.equal(call.imagePartCount, 3, `${pathLabel}: each 1-page request must transmit Full+Upper+Lower (3 image parts)`);
  }

  assert.equal(normalized.aiModelUsed, 'gemini-4-hydrogen', `${pathLabel}: aiModelUsed must be gemini-4-hydrogen`);
  assert.equal(normalized.fallbackUsed, false, `${pathLabel}: must complete without fallback`);
  assert.equal(
    normalized.extractionEngineLabel,
    'Gemini (gemini-4-hydrogen)',
    `${pathLabel}: extractionEngineLabel must match primary model`
  );
  assert(Array.isArray(normalized.separatedDockets), `${pathLabel}: separatedDockets must be present`);
  assert.equal(normalized.separatedDockets!.length, 3, `${pathLabel}: must isolate 3 independent dockets`);

  let totalPhysicalParts = 0;
  const docketSummaries = normalized.separatedDockets!.map((d, i) => {
    const exp = EXPECTED_DOCKETS[i];
    const items = (d.items || []).filter((it) => !isGciExcludedNonPartItem(it.partNumber, it.description));
    totalPhysicalParts += items.length;

    const warnings = [...(d.validationFlags || []), ...(d.validationWarnings || [])]
      .map((w) => String(w || '').trim())
      .filter(Boolean);

    assert.equal(d.docketNumber, exp.expectedJob, `${pathLabel} ${exp.label}: docketNumber must equal Job No`);
    assert.equal(d.jobNumber, exp.expectedJob, `${pathLabel} ${exp.label}: jobNumber must equal Job No`);
    assert.equal(d.orderNumber, exp.expectedOrder, `${pathLabel} ${exp.label}: orderNumber must equal Client Order No`);
    assert.equal(d.supplier, 'GCI', `${pathLabel} ${exp.label}: supplier must normalize to GCI`);
    assert.equal(d.deliveryDate, exp.expectedDate, `${pathLabel} ${exp.label}: deliveryDate must be 2026-11-12`);
    assert.deepEqual(d.sourcePageNumbers, [i + 1], `${pathLabel} ${exp.label}: sourcePageNumbers`);
    assert.equal(items.length, exp.expectedPhysicalParts, `${pathLabel} ${exp.label}: physical part count`);
    assert.equal(Boolean(d.separationUncertain), false, `${pathLabel} ${exp.label}: must not be uncertain`);
    assert.equal(warnings.length, 0, `${pathLabel} ${exp.label}: must have zero warnings`);
    assert.equal(
      items.some((it) =>
        /CUSTOMER[\s_-]*LABELS?|DELIVERY[\s_-]*EXCL|CUSTOMERS?\s*TRANSPORT/i.test(
          `${it.partNumber} ${it.description}`
        )
      ),
      false,
      `${pathLabel} ${exp.label}: non-part rows must be excluded`
    );
    assert(
      items.some((it) => exp.expectedSuffixRegex.test(`${it.partNumber} ${it.description}`)),
      `${pathLabel} ${exp.label}: expected manufacturing suffix must be preserved`
    );

    return {
      docketNumber: d.docketNumber,
      orderNumber: d.orderNumber,
      deliveryDate: d.deliveryDate,
      parts: items.length,
      excludedRows: d.excludedRowNumbers || [],
      warnings: warnings.length,
    };
  });

  assert.equal(totalPhysicalParts, 81, `${pathLabel}: total physical parts across 3 GCI dockets must equal 81`);
  assert(
    rawJson.ocrDiagnostics?.tokenUsage && typeof rawJson.ocrDiagnostics.tokenUsage.totalTokens === 'number',
    `${pathLabel}: must report aggregated tokenUsage`
  );

  console.log(`\n✅ ${pathLabel} PASSED in ${totalDurationMs}ms`);
  console.log(
    JSON.stringify(
      {
        path: pathLabel,
        totalDurationMs,
        geminiSubRequests: observedCalls,
        aiModelUsed: normalized.aiModelUsed,
        fallbackUsed: normalized.fallbackUsed,
        extractionEngineLabel: normalized.extractionEngineLabel,
        totalPhysicalParts,
        tokenUsage: rawJson.ocrDiagnostics.tokenUsage,
        dockets: docketSummaries,
      },
      null,
      2
    )
  );
}

async function runWithObservedFetch<T>(fn: () => Promise<T>): Promise<{ result: T; observedCalls: ObservedGeminiCall[] }> {
  const originalFetch = globalThis.fetch;
  const observedCalls: ObservedGeminiCall[] = [];

  globalThis.fetch = (async (input: any, init?: RequestInit) => {
    const url = String(input);
    if (url.includes('generativelanguage.googleapis.com')) {
      const m = url.match(/models\/([^/:?]+)/);
      const model = m ? m[1] : 'unknown';
      let imagePartCount = 0;
      try {
        const body = init?.body ? JSON.parse(String(init.body)) : {};
        const parts = body?.contents?.[0]?.parts || [];
        imagePartCount = parts.filter((p: any) => Boolean(p?.inlineData?.data)).length;
      } catch {
        // ignore parse issues in observer
      }
      const started = Date.now();
      const res = await originalFetch(input, init);
      observedCalls.push({
        model,
        imagePartCount,
        status: res.status,
        durationMs: Date.now() - started,
      });
      return res;
    }
    return originalFetch(input, init);
  }) as typeof fetch;

  try {
    const result = await fn();
    return { result, observedCalls };
  } finally {
    globalThis.fetch = originalFetch;
  }
}

async function main() {
  const liveKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!liveKey) {
    console.error('❌ GEMINI_API_KEY is not set in environment; cannot run genuine Gemini Cloudflare acceptance test.');
    process.exit(1);
  }

  const root = process.cwd();
  const tmpDir = '/tmp/gci-cloudflare-slices';
  fs.mkdirSync(tmpDir, { recursive: true });

  try {
    const pageSlices: PageSlicePayload[] = EXPECTED_DOCKETS.map((doc, idx) => {
      const absPath = path.resolve(root, doc.relPath);
      assert(fs.existsSync(absPath), `Missing original GCI photo: ${doc.relPath}`);
      return prepareClientSlicesWithImageMagick(absPath, idx + 1, tmpDir, 1800, 82);
    });

    const payloadBody = JSON.stringify({
      images: [],
      pageSlices,
      startItemIndex: 1,
      supplierHint: 'gci',
    });

    console.log(
      `Running genuine Gemini API 3-page GCI test across Worker + Pages Function (payload=${Math.round(
        payloadBody.length / 1024
      )} KB, model=gemini-4-hydrogen)...`
    );

    // Path A: Direct Cloudflare Worker (/worker.ts -> /api/extract-docket)
    clearWorkerModelCooldownsForTesting();
    const workerStart = Date.now();
    const { result: workerRes, observedCalls: workerCalls } = await runWithObservedFetch(() =>
      workerEntry.fetch(
        new Request('https://pallettick.test/api/extract-docket', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: payloadBody,
        }),
        { GEMINI_API_KEY: liveKey } as any
      )
    );
    const workerDuration = Date.now() - workerStart;
    const workerJson: any = await workerRes.json();
    assert.equal(
      workerRes.status,
      200,
      `Cloudflare Worker returned HTTP ${workerRes.status}: ${JSON.stringify(workerJson)}`
    );
    verifyExtractedResult('Cloudflare Worker (/worker.ts)', workerJson, workerCalls, workerDuration);

    // Path B: Direct Cloudflare Pages Function (/functions/api/extract-docket.ts)
    clearPagesModelCooldownsForTesting();
    const pagesStart = Date.now();
    const { result: pagesRes, observedCalls: pagesCalls } = await runWithObservedFetch(() =>
      pagesExtractPost({
        request: new Request('https://pallettick.pages.dev/api/extract-docket', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: payloadBody,
        }),
        env: { GEMINI_API_KEY: liveKey },
      } as any)
    );
    const pagesDuration = Date.now() - pagesStart;
    const pagesJson: any = await pagesRes.json();
    assert.equal(
      pagesRes.status,
      200,
      `Cloudflare Pages Function returned HTTP ${pagesRes.status}: ${JSON.stringify(pagesJson)}`
    );
    verifyExtractedResult(
      'Cloudflare Pages Function (/functions/api/extract-docket.ts)',
      pagesJson,
      pagesCalls,
      pagesDuration
    );

    console.log('\n🎉 GENUINE 3-PAGE GCI CLOUDFLARE ACCEPTANCE PASSED ACROSS BOTH WORKER AND PAGES FUNCTION!');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error('❌ Genuine Cloudflare acceptance failed:', err);
  process.exit(1);
});
