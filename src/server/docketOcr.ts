/**
 * Data contracts and resilient Gemini AI Vision extraction engine for delivery dockets & invoices.
 * Includes:
 * - Automatic exponential backoff with jitter (starting at ~2s, max 3 retries) for HTTP 503, 429, and 5xx errors
 * - Configurable secondary Gemini model failover using identical instructions and responseSchema
 * - Strict structural and item-level validation before accepting primary or fallback OCR results
 * - Safe, structured operational logging (never logs API keys or document contents)
 */

export interface ExtractedDocketItem {
  partNumber: string;
  itemNumber: string;
  description: string;
  revision?: string;
  rev?: string;
  material?: string;
  thickness?: string;
  dimensions?: string;
  weight?: string;
  quantity: number;
  unit?: string;
  palletNumber?: string;
  pageNumber?: number;
  originalText?: string;
  confidence: 'high' | 'medium' | 'low';
  notes?: string;
  validationFlags?: string[];
  validationWarnings?: string[];
  bbox?: { x0: number; y0: number; x1: number; y1: number };
  manuallyEdited?: boolean;
  lastEditedBy?: string;
  lastEditedAt?: string;
  originalOcrValues?: {
    partNumber: string;
    itemNumber?: string;
    description: string;
    revision?: string;
    rev?: string;
    quantity: number;
    material?: string;
    thickness?: string;
  };
}

export interface PageSlicePayload {
  fullDataUrl: string;
  upperDataUrl?: string;
  lowerDataUrl?: string;
  pdfSelectableText?: string;
}

export interface ExtractedDocketResult {
  docketNumber: string;
  supplier: string;
  customerName?: string;
  deliveryDate: string;
  carrier?: string;
  palletCount?: number;
  orderNumber?: string;
  jobNumber?: string;
  notes?: string;
  items: ExtractedDocketItem[];
  rawTextSummary?: string;
  confidenceScore: number; // 0 - 100
  needsManualReview: boolean;
  extractionMethod?: 'gemini-vision' | 'ai-vision' | 'pdf-text';
  extractionEngineLabel?: string;
  aiModelUsed?: string;
  fallbackUsed?: boolean;
  geminiFallbackReason?: string;
  retryAttempts?: number;
  pagesScanned?: number;
  pagesFromCache?: number;
  processingTimeMs?: number;
  ocrTimeMs?: number;
  parseTimeMs?: number;
  validationFlags?: string[];
  validationWarnings?: string[];
  missingRowNumbers?: number[];
  excludedRowNumbers?: number[];
  flaggedRowCount?: number;
  hasPrintedNoColumn?: boolean;
  firstVisibleRowNo?: number;
  lastVisibleRowNo?: number;
  separationUncertain?: boolean;
  separationReason?: string;
  sourcePageNumbers?: number[];
  separatedDockets?: ExtractedDocketResult[];
  ocrConfidence?: number;
  parserConfidence?: number;
  ocrDiagnostics?: OcrDiagnosticsSummary;
}

export interface TokenUsageSummary {
  promptTokens?: number;
  outputTokens?: number;
  thoughtsTokens?: number;
  totalTokens?: number;
}

export interface OcrAttemptDiagnostics {
  model: string;
  attempt: number;
  requestStartedAt: string;
  requestCompletedAt: string;
  durationMs: number;
  statusCode: number;
  errorCode?: string;
  timedOut?: boolean;
  providerErrorMessage?: string;
  imageCount: number;
  approxPayloadBytes: number;
  tokenUsage?: TokenUsageSummary;
}

export interface OcrDiagnosticsSummary {
  configuredPrimaryModel?: string;
  model: string;
  fallbackUsed?: boolean;
  requestStartedAt: string;
  requestCompletedAt: string;
  durationMs: number;
  statusCode: number;
  providerErrorMessage?: string;
  imageCount: number;
  approxPayloadBytes: number;
  tokenUsage?: TokenUsageSummary;
  attempts?: OcrAttemptDiagnostics[];
}

export const DEFAULT_PRIMARY_VISION_MODEL = 'gemini-3.1-flash-lite';
export const DEFAULT_FALLBACK_VISION_MODELS = ['gemini-4-hydrogen'] as const;

export function getPrimaryVisionModelDisplayName(
  model: string = DEFAULT_PRIMARY_VISION_MODEL
): string {
  return model.includes('gemini-3.1-flash-lite')
    ? 'Gemini 3.1 Flash Lite'
    : model.includes('gemini-4-hydrogen')
    ? 'Gemini 4 Hydrogen'
    : `Gemini (${model})`;
}

export const GEMINI_REQUEST_TIMEOUT_MS = 75000;
export const GEMINI_MULTI_PAGE_REQUEST_TIMEOUT_MS = 85000;
export const MIN_VIABLE_FALLBACK_TIMEOUT_MS = 25000;
export const MAX_CONCURRENT_OCR_BATCHES = 3;
export const MAX_AUTOMATIC_RETRIES = 1;
export const INITIAL_BACKOFF_MS = 1800;

export function formatExtractionEngineLabel(modelUsed: string, fallbackUsed: boolean): string {
  const cleanModel = (modelUsed || DEFAULT_PRIMARY_VISION_MODEL).trim();
  return fallbackUsed ? `Gemini Fallback (${cleanModel})` : `Gemini (${cleanModel})`;
}

export function buildExhaustedOcrErrorMessage(
  attempts: OcrAttemptDiagnostics[],
  skippedFallbackReason?: string
): string {
  const parts: string[] = [];
  for (const a of attempts) {
    const durSec = Math.max(1, Math.round((a.durationMs || 0) / 1000));
    const detail = a.timedOut
      ? `timed out after ${durSec}s (HTTP ${a.statusCode || 504})`
      : a.providerErrorMessage || `failed with HTTP ${a.statusCode || 500}`;
    parts.push(`${a.model} [attempt ${a.attempt}]: ${detail}`);
  }
  const history = parts.join(' -> ');
  if (skippedFallbackReason) {
    return `${history}. ${skippedFallbackReason}`;
  }
  return history;
}

const OBSOLETE_PRIMARY_MODELS = new Set([
  'gemini-3.8-flash',
  'gemini-3-flash-preview',
  'gemini-3.1-flash-lite-preview',
  'gemini-flash-latest',
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
  'gemini-1.5-flash',
  'gemini-1.5-pro',
  'gemini-2.0-flash',
  'gemini-pro-vision',
]);

const OBSOLETE_FALLBACK_MODELS = new Set([
  'gemini-3.8-flash',
  'gemini-3-flash-preview',
  'gemini-3.1-flash-lite-preview',
  'gemini-flash-latest',
  'gemini-1.5-flash',
  'gemini-2.0-flash',
]);

export function sanitizeVisionModelIdentifier(
  rawModel: string,
  role: 'primary' | 'fallback' = 'primary'
): string {
  const trimmed = (rawModel || '').trim();
  if (!trimmed) {
    return role === 'primary' ? DEFAULT_PRIMARY_VISION_MODEL : DEFAULT_FALLBACK_VISION_MODELS[0];
  }
  const lower = trimmed.toLowerCase();
  if (role === 'primary' && OBSOLETE_PRIMARY_MODELS.has(lower)) {
    return DEFAULT_PRIMARY_VISION_MODEL;
  }
  if (role === 'fallback' && OBSOLETE_FALLBACK_MODELS.has(lower)) {
    return DEFAULT_FALLBACK_VISION_MODELS[0];
  }
  return trimmed;
}

/**
 * Resolves the configured primary and fallback Gemini vision models from environment variables
 * or falls back to verified supported defaults (gemini-3.1-flash-lite primary, gemini-4-hydrogen fallback).
 */
export function resolveConfiguredVisionModels(envOverride?: Record<string, unknown>): {
  primaryModel: string;
  fallbackModels: string[];
} {
  const procEnv = typeof process !== 'undefined' && process.env ? process.env : {};
  const rawPrimaryInput =
    (typeof envOverride?.GEMINI_PRIMARY_MODEL === 'string' && envOverride.GEMINI_PRIMARY_MODEL.trim()) ||
    (typeof procEnv.GEMINI_PRIMARY_MODEL === 'string' && procEnv.GEMINI_PRIMARY_MODEL.trim()) ||
    DEFAULT_PRIMARY_VISION_MODEL;

  const primaryModel = sanitizeVisionModelIdentifier(rawPrimaryInput, 'primary');

  const rawFallbacks =
    (typeof envOverride?.GEMINI_FALLBACK_MODEL === 'string' && envOverride.GEMINI_FALLBACK_MODEL.trim()) ||
    (typeof envOverride?.GEMINI_FALLBACK_MODELS === 'string' && envOverride.GEMINI_FALLBACK_MODELS.trim()) ||
    (typeof procEnv.GEMINI_FALLBACK_MODEL === 'string' && procEnv.GEMINI_FALLBACK_MODEL.trim()) ||
    (typeof procEnv.GEMINI_FALLBACK_MODELS === 'string' && procEnv.GEMINI_FALLBACK_MODELS.trim()) ||
    DEFAULT_FALLBACK_VISION_MODELS.join(',');

  const seen = new Set<string>([primaryModel]);
  const fallbackModels: string[] = [];
  for (const token of rawFallbacks.split(',')) {
    const cleaned = sanitizeVisionModelIdentifier(token, 'fallback');
    if (cleaned && !seen.has(cleaned)) {
      seen.add(cleaned);
      fallbackModels.push(cleaned);
    }
  }

  return {
    primaryModel,
    fallbackModels:
      fallbackModels.length > 0
        ? fallbackModels
        : DEFAULT_FALLBACK_VISION_MODELS.filter((m) => m !== primaryModel),
  };
}

const SAFE_DIAGNOSTIC_LOG_KEYS = new Set([
  'configuredPrimaryModel',
  'fallbackUsed',
  'errorCode',
  'timedOut',
  'imageCount',
  'approxPayloadBytes',
  'requestStartedAt',
  'requestCompletedAt',
  'durationMs',
  'statusCode',
  'lastStatusCode',
  'providerErrorMessage',
  'model',
  'tokenUsage',
]);

export function extractTokenUsageFromGeminiResponse(rawResponse: any): TokenUsageSummary | undefined {
  const um = rawResponse?.usageMetadata;
  if (!um || typeof um !== 'object') return undefined;
  const promptTokens = typeof um.promptTokenCount === 'number' ? um.promptTokenCount : undefined;
  const outputTokens = typeof um.candidatesTokenCount === 'number' ? um.candidatesTokenCount : undefined;
  const thoughtsTokens = typeof um.thoughtsTokenCount === 'number' ? um.thoughtsTokenCount : undefined;
  const totalTokens = typeof um.totalTokenCount === 'number' ? um.totalTokenCount : undefined;
  if (
    promptTokens === undefined &&
    outputTokens === undefined &&
    thoughtsTokens === undefined &&
    totalTokens === undefined
  ) {
    return undefined;
  }
  return {
    ...(promptTokens !== undefined ? { promptTokens } : {}),
    ...(outputTokens !== undefined ? { outputTokens } : {}),
    ...(thoughtsTokens !== undefined ? { thoughtsTokens } : {}),
    ...(totalTokens !== undefined ? { totalTokens } : {}),
  };
}

export function sumTokenUsageSummaries(
  entries: Array<TokenUsageSummary | undefined>
): TokenUsageSummary | undefined {
  let promptSum = 0;
  let outputSum = 0;
  let thoughtsSum = 0;
  let totalSum = 0;
  let hasPrompt = false;
  let hasOutput = false;
  let hasThoughts = false;
  let hasTotal = false;

  for (const e of entries) {
    if (!e) continue;
    if (typeof e.promptTokens === 'number') {
      promptSum += e.promptTokens;
      hasPrompt = true;
    }
    if (typeof e.outputTokens === 'number') {
      outputSum += e.outputTokens;
      hasOutput = true;
    }
    if (typeof e.thoughtsTokens === 'number') {
      thoughtsSum += e.thoughtsTokens;
      hasThoughts = true;
    }
    if (typeof e.totalTokens === 'number') {
      totalSum += e.totalTokens;
      hasTotal = true;
    }
  }

  if (!hasPrompt && !hasOutput && !hasThoughts && !hasTotal) return undefined;
  return {
    ...(hasPrompt ? { promptTokens: promptSum } : {}),
    ...(hasOutput ? { outputTokens: outputSum } : {}),
    ...(hasThoughts ? { thoughtsTokens: thoughtsSum } : {}),
    ...(hasTotal ? { totalTokens: totalSum } : {}),
  };
}

/**
 * Safely computes image count and approximate wire payload size from Gemini request parts
 * without exposing document contents or base64 data.
 */
export function summarizePartsForDiagnostics(parts: Array<Record<string, unknown>>): {
  imageCount: number;
  approxPayloadBytes: number;
} {
  let imageCount = 0;
  let approxPayloadBytes = 0;
  for (const part of parts || []) {
    if (part && typeof part === 'object') {
      const inline = (part as any).inlineData;
      if (inline && typeof inline === 'object') {
        imageCount++;
        const dataStr = typeof inline.data === 'string' ? inline.data : '';
        approxPayloadBytes += dataStr.length + 64;
      } else if (typeof (part as any).text === 'string') {
        approxPayloadBytes += (part as any).text.length + 16;
      }
    }
  }
  return { imageCount, approxPayloadBytes };
}

/**
 * Safe structured logger for OCR model selection, retries, status codes, and failures.
 * Strictly strips any potential API key query strings and never logs document/image contents.
 */
export function logOcrEvent(
  level: 'info' | 'warn' | 'error',
  event: string,
  meta: Record<string, unknown> = {}
): void {
  const sanitizedMeta: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(meta)) {
    if (!SAFE_DIAGNOSTIC_LOG_KEYS.has(k) && /key|token|secret|image|base64|dataurl|text/i.test(k)) continue;
    if (typeof v === 'string') {
      sanitizedMeta[k] = v.replace(/key=[A-Za-z0-9_\-]+/gi, 'key=[REDACTED]').slice(0, 300);
    } else {
      sanitizedMeta[k] = v;
    }
  }
  const timestamp = new Date().toISOString();
  const payload = JSON.stringify({ timestamp, component: 'PalletTick-OCR', event, ...sanitizedMeta });
  if (level === 'error') {
    console.error(payload);
  } else if (level === 'warn') {
    console.warn(payload);
  } else {
    console.log(payload);
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Computes exponential backoff with random jitter starting around 1.8 seconds.
 */
export function computeExponentialBackoffWithJitter(
  retryAttempt: number,
  baseDelayMs: number = INITIAL_BACKOFF_MS
): number {
  const exponent = Math.max(0, retryAttempt - 1);
  const exponentialDelay = baseDelayMs * Math.pow(2, exponent);
  const jitter = Math.floor(Math.random() * 450);
  return Math.min(8000, exponentialDelay + jitter);
}

// In-memory cooldown map for models that hit quota exhaustion, 404, or persistent 503 unavailability
const modelQuotaCooldownUntil = new Map<string, number>();
const MODEL_COOLDOWN_DURATION_MS = 5 * 60 * 1000; // 5 minutes for quota/404
const MODEL_TRANSIENT_COOLDOWN_MS = 60 * 1000; // 60 seconds after exhausted 503

export function clearGeminiModelCooldownsForTesting(): void {
  modelQuotaCooldownUntil.clear();
}

export type GeminiErrorCode =
  | 'MISSING_GEMINI_API_KEY'
  | 'GEMINI_AUTH_ERROR'
  | 'GEMINI_BAD_REQUEST'
  | 'GEMINI_INVALID_MODEL'
  | 'GEMINI_QUOTA_EXHAUSTED'
  | 'GEMINI_RATE_LIMIT_429'
  | 'GEMINI_TIMEOUT'
  | 'GEMINI_HIGH_DEMAND_503'
  | 'AI_EXTRACTION_FAILED';

/**
 * Extracts HTTP status code and classifies Gemini API errors into distinct operational categories:
 * - missing API key
 * - invalid API key / permission error (401/403 or API_KEY_INVALID)
 * - malformed request (400)
 * - invalid model (404)
 * - quota exceeded (429 daily/project/billing quota)
 * - transient rate limit (429 per-minute RPM/TPM)
 * - request timeout (504 / AbortError)
 * - temporary service unavailability (503 / 502)
 */
export function classifyGeminiError(err: any): {
  statusCode: number;
  errorCode: GeminiErrorCode;
  isRetryableAvailabilityError: boolean;
  isRateLimit: boolean;
  isHighDemand503: boolean;
  isTimeout: boolean;
  isAuthError: boolean;
  isInvalidModel: boolean;
  isModelDailyQuotaExhausted: boolean;
  cleanMessage: string;
} {
  const rawMessage = String(err?.message || err || 'Unknown Gemini API error').replace(
    /key=[A-Za-z0-9_\-]+/gi,
    'key=[REDACTED]'
  );

  let statusCode = Number(err?.status || err?.statusCode || err?.httpStatus || 0);
  if (!statusCode) {
    const codeMatch =
      rawMessage.match(/\b(400|401|403|404|429|500|502|503|504)\b/) ||
      rawMessage.match(/"code"\s*:\s*(\d{3})/);
    if (codeMatch) {
      statusCode = parseInt(codeMatch[1], 10);
    }
  }

  const isTimeout =
    Boolean(err?.isTimeout) ||
    err?.name === 'AbortError' ||
    statusCode === 504 ||
    /504|DEADLINE_EXCEEDED|gateway timeout|timed out|AbortError|The operation was aborted|request timed out/i.test(
      rawMessage
    );

  const isAuthError =
    statusCode === 401 ||
    statusCode === 403 ||
    /401|403|UNAUTHENTICATED|PERMISSION_DENIED|API_KEY_INVALID|API key not valid|invalid api key|unauthorized|forbidden/i.test(
      rawMessage
    );

  const isInvalidModel =
    statusCode === 404 ||
    /404|NOT_FOUND|models\/[^\s]+ is not found|not supported for generateContent|model not found/i.test(
      rawMessage
    );

  const isHighDemand503 =
    !isTimeout &&
    (statusCode === 503 ||
      statusCode === 502 ||
      /503|502|UNAVAILABLE|high demand|overloaded|service unavailable|temporarily unavailable|capacity|bad gateway/i.test(
        rawMessage
      ));

  const isRateLimit =
    statusCode === 429 ||
    /429|RESOURCE_EXHAUSTED|rate limit|quota|too many requests/i.test(rawMessage);

  const isModelDailyQuotaExhausted =
    isRateLimit &&
    /GenerateRequestsPerDayPerProjectPerModel|free_tier_requests|requests per day|daily quota|exceeded your current quota|billing|plan and billing|limit:\s*0\b|Please retry in \d+h/i.test(
      rawMessage
    );

  const isTemporary500 =
    !isTimeout &&
    !isAuthError &&
    !isInvalidModel &&
    (statusCode === 500 || /\b500\b|INTERNAL|fetch failed/i.test(rawMessage));

  if (!statusCode) {
    if (isTimeout) statusCode = 504;
    else if (isAuthError) statusCode = 401;
    else if (isInvalidModel) statusCode = 404;
    else if (isHighDemand503) statusCode = 503;
    else if (isRateLimit) statusCode = 429;
    else if (isTemporary500) statusCode = 502;
    else statusCode = 500;
  }

  let errorCode: GeminiErrorCode = 'AI_EXTRACTION_FAILED';
  if (
    !isAuthError &&
    (err?.code === 'MISSING_GEMINI_API_KEY' ||
      /api key is not configured|GEMINI_API_KEY is not configured/i.test(rawMessage))
  ) {
    errorCode = 'MISSING_GEMINI_API_KEY';
    statusCode = 503;
  } else if (isAuthError) {
    errorCode = 'GEMINI_AUTH_ERROR';
  } else if (isInvalidModel) {
    errorCode = 'GEMINI_INVALID_MODEL';
  } else if (statusCode === 400) {
    errorCode = 'GEMINI_BAD_REQUEST';
  } else if (isModelDailyQuotaExhausted) {
    errorCode = 'GEMINI_QUOTA_EXHAUSTED';
  } else if (isRateLimit) {
    errorCode = 'GEMINI_RATE_LIMIT_429';
  } else if (isTimeout) {
    errorCode = 'GEMINI_TIMEOUT';
  } else if (isHighDemand503) {
    errorCode = 'GEMINI_HIGH_DEMAND_503';
  }

  // Only retry transient 503/502/500 or transient per-minute 429 rate-limits.
  // Never retry 404 invalid model, 401/403 auth, 400 bad request, daily quota exhaustion, or request timeouts.
  const isRetryableAvailabilityError =
    !isAuthError &&
    !isInvalidModel &&
    !isModelDailyQuotaExhausted &&
    !isTimeout &&
    statusCode !== 400 &&
    (isHighDemand503 || isRateLimit || isTemporary500);

  return {
    statusCode,
    errorCode,
    isRetryableAvailabilityError,
    isRateLimit,
    isHighDemand503,
    isTimeout,
    isAuthError,
    isInvalidModel,
    isModelDailyQuotaExhausted,
    cleanMessage: rawMessage.slice(0, 500),
  };
}

/**
 * Validates raw JSON text returned by primary or fallback Gemini models before accepting it.
 * Never silently accepts incomplete, truncated, or malformed OCR responses.
 */
export function validateAndParseOcrJsonResponse(
  rawText: string,
  mode: 'batch' | 'recovery' | 'label' = 'batch'
): any {
  const trimmed = (rawText || '').trim();
  if (!trimmed) {
    throw new Error('Malformed OCR response: Gemini returned an empty response body.');
  }

  let parsed: any;
  try {
    parsed = JSON.parse(trimmed);
  } catch (parseErr: any) {
    throw new Error(
      `Malformed OCR JSON response: Could not parse JSON output (${parseErr?.message || 'syntax error'}).`
    );
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Malformed OCR response: Root JSON value must be an object.');
  }

  if (mode === 'label') {
    const hasCode =
      typeof parsed.detectedCode === 'string' ||
      typeof parsed.partNumber === 'string' ||
      typeof parsed.rawText === 'string';
    if (!hasCode) {
      throw new Error(
        'Malformed label OCR response: missing detectedCode, partNumber, or rawText string field.'
      );
    }
    return parsed;
  }

  if (!Array.isArray(parsed.items)) {
    throw new Error('Incomplete OCR response: Missing required "items" array in JSON output.');
  }

  // Validate each extracted row for structural completeness
  for (let i = 0; i < parsed.items.length; i++) {
    const row = parsed.items[i];
    if (!row || typeof row !== 'object') {
      throw new Error(`Malformed OCR item at index ${i}: item is not an object.`);
    }
    const hasPartOrDesc =
      (typeof row.part === 'string' && row.part.trim().length > 0) ||
      (typeof row.desc === 'string' && row.desc.trim().length > 0);
    if (!hasPartOrDesc) {
      throw new Error(
        `Incomplete OCR item at index ${i}: both part number and description are empty.`
      );
    }
    const qtyNum = Number(row.qty);
    if (Number.isNaN(qtyNum) || qtyNum < 0) {
      throw new Error(`Invalid OCR item quantity at index ${i}: qty="${String(row.qty)}".`);
    }
  }

  return parsed;
}

function parseDataUrl(dataUrl: string): { mimeType: string; base64Data: string } {
  const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  return {
    mimeType: match ? match[1] : 'image/jpeg',
    base64Data: match ? match[2] : dataUrl.replace(/^data:image\/\w+;base64,/, ''),
  };
}

/**
 * Normalizes a raw "No" string (e.g. "1", "01", "No. 14", "482910-14") into a clean integer string ("1", "14"),
 * or returns "" if it is not a valid row number.
 */
function parseCleanRowNo(raw: any): string {
  const str = String(raw ?? '').trim();
  if (!str) return '';

  const dashMatch = str.match(/^\d{3,10}\s*[-–—]\s*0*(\d{1,4})$/);
  if (dashMatch) {
    return dashMatch[1];
  }

  const cleanCandidate = str
    .replace(/^(?:ITM|ITEM|LINE|POS|NO\.?|SR\.?\s*NO\.?|#)\s*[-:]?\s*/i, '')
    .replace(/^0+(?=\d)/, '')
    .trim();

  if (/^\d{1,4}$/.test(cleanCandidate)) {
    const num = parseInt(cleanCandidate, 10);
    if (num >= 1 && num <= 2500) {
      return String(num);
    }
  }

  return '';
}

export interface RawBatchItem {
  page?: number;
  no: string;
  part: string;
  desc: string;
  rev?: string;
  mat?: string;
  thk?: string;
  dim?: string;
  wt?: string;
  qty: number;
  unit?: string;
  originalText?: string;
  confidence?: 'high' | 'medium' | 'low';
  validationWarnings?: string[];
}

export interface RawPageHeader {
  page: number;
  docketNumber?: string;
  supplier?: string;
  customerName?: string;
  deliveryDate?: string;
  carrier?: string;
  orderNumber?: string;
  jobNumber?: string;
  palletCount?: number;
  startsNewDocket?: boolean;
}

export interface BatchExtractionResponse {
  docketNumber?: string;
  supplier?: string;
  customerName?: string;
  deliveryDate?: string;
  carrier?: string;
  orderNumber?: string;
  jobNumber?: string;
  palletCount?: number;
  hasPrintedNoColumn?: boolean;
  firstVisibleRowNo?: string;
  lastVisibleRowNo?: string;
  pageHeaders?: RawPageHeader[];
  validationWarnings?: string[];
  items: RawBatchItem[];
  modelUsed: string;
  fallbackUsed: boolean;
  retryAttempts: number;
  diagnostics?: OcrDiagnosticsSummary;
}

export const DOCKET_EXTRACTION_SYSTEM_INSTRUCTION = `You are a 100%-recall industrial delivery docket, tax invoice, and steel/laser-cutting manifest extraction engine.
Your job is to transcribe EVERY physical part row literally visible across the provided page image(s) and/or extracted PDF text into the JSON 'items' array without skipping or merging any rows.
INDUSTRIAL DOCKET & ANTI-HALLUCINATION RULES:
- Always extract BOTH the "Client Part Code" (Part Number, Drawing #, Mark) into 'part' AND the "Part Description" into 'desc' for every row, keeping them separate.
- NEVER merge, collapse, deduplicate, or sum repeated part rows: if the same part code or description appears multiple times on the docket (e.g. with different quantities or on different lines), emit EVERY occurrence as its own separate item in top-to-bottom order.
- Preserve original part numbers (including Laser Central, GCI, and J-series formats), revisions, units, and quantities exactly as printed.
- If a part number wraps across two visual lines inside a narrow column cell, join the continuation text cleanly without adding extra words.
- Never confuse contact phone/fax numbers, ABN numbers, postcodes, dates, bank details, weights (kg), dimensions (mm), or unit prices ($) with part numbers or quantities.
- If a character or digit in a smudged/skewed area is uncertain, record your best literal reading, include the exact raw row snippet in 'originalText', set confidence='low', and explain the uncertainty in 'validationWarnings'. NEVER invent missing rows or guess fabricated codes.
- Only extract physical part rows literally present in the document. If a document is blank or contains no physical part rows, return items: [].`;

export const GCI_MISSING_JOB_NO_WARNING =
  'GCI Job No is missing or unreadable — verify and enter the printed Job No into Docket / Ref # manually (Client Order No was not substituted).';

export function isGciSupplierHint(supplierHint?: string): boolean {
  return typeof supplierHint === 'string' && supplierHint.trim().toLowerCase() === 'gci';
}

export function cleanGciRefToken(raw?: string): string {
  const s = String(raw || '')
    .replace(/^(?:client\s*order\s*(?:no|num|number|#)|job\s*(?:no|num|number|#)|docket\s*(?:no|num|number|#)|order\s*(?:no|num|number|#)|po\s*(?:no|num|number|#)?)\s*[:#.\-]?\s*/i, '')
    .trim();
  return s;
}

export function isSyntheticDocketPlaceholder(raw?: string): boolean {
  return /^DK-(?:REVIEW-)?(?:P?\d+-)?\d+$/i.test(String(raw || '').trim());
}

export function normalizeGciDispatchDate(rawDate?: string): string | undefined {
  const s = String(rawDate || '').trim();
  if (!s) return undefined;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;

  // Australian DD/MM/YYYY or DD-MM-YYYY (e.g. 12/11/2026 -> 2026-11-12)
  const dmy = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);
  if (dmy) {
    let day = parseInt(dmy[1], 10);
    let month = parseInt(dmy[2], 10);
    const year = dmy[3].length === 2 ? `20${dmy[3]}` : dmy[3];
    if (month > 12 && day >= 1 && day <= 12) {
      const swap = day;
      day = month;
      month = swap;
    }
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }

  // e.g. "12 Nov 2026" or "12 November 2026"
  const named = s.match(/^(\d{1,2})\s+([A-Za-z]{3,9})\s+(\d{4})$/);
  if (named) {
    const months: Record<string, string> = {
      jan: '01', january: '01',
      feb: '02', february: '02',
      mar: '03', march: '03',
      apr: '04', april: '04',
      may: '05',
      jun: '06', june: '06',
      jul: '07', july: '07',
      aug: '08', august: '08',
      sep: '09', sept: '09', september: '09',
      oct: '10', october: '10',
      nov: '11', november: '11',
      dec: '12', december: '12',
    };
    const mCode = months[named[2].toLowerCase()];
    const day = parseInt(named[1], 10);
    if (mCode && day >= 1 && day <= 31) {
      return `${named[3]}-${mCode}-${String(day).padStart(2, '0')}`;
    }
  }

  return undefined;
}

function isInvalidGciIdToken(tok: string): boolean {
  const t = String(tok || '').trim();
  if (!t || t.length < 3 || t.length > 20) return true;
  // GCI Job No & Client Order No always contain at least one digit; prevents matching suburb/name/header words
  if (!/\d/.test(t)) return true;
  if (
    /^(?:JOB|NO|NUM|NUMBER|DATE|DESPATCH|DISPATCH|CLIENT|ORDER|BY|TERMS|UN|REV|LINE|QTY|DESP|BACK|EA|PCS|COD|ABN|ACN|PH|PHONE|FAX|QLD|NSW|VIC|WA|SA|TAS|NT|ACT|AU|AUSTRALIA|LOT|UNIT)$/i.test(
      t
    )
  ) {
    return true;
  }
  if (/^\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4}$/.test(t) || /^\d{4}-\d{2}-\d{2}$/.test(t)) {
    return true;
  }
  return false;
}

function stripGciAddressAndPhoneNoise(line: string): string {
  return line
    .replace(/\b(?:QLD|NSW|VIC|WA|SA|TAS|NT|ACT)\s+\d{4}\b/gi, '   ')
    .replace(/\b(?:ABN|ACN)\s*[:#]?\s*(?:\d[\s\-]*){9,11}\b/gi, '   ')
    .replace(/\b(?:\+?61|0[23478])\s*\d{4}\s*\d{4}\b/gi, '   ');
}

function matchGciDateToken(line: string): { dateStr: string; index: number; endIndex: number } | null {
  const m = line.match(/\b(\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4}|\d{4}-\d{2}-\d{2}|\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec|January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{4})\b/i);
  if (!m || m.index === undefined) return null;
  const normalized = normalizeGciDispatchDate(m[1]);
  if (!normalized) return null;
  return { dateStr: normalized, index: m.index, endIndex: m.index + m[0].length };
}

export function extractGciFieldsFromSelectableText(selectableText?: string): {
  jobNo?: string;
  clientOrderNo?: string;
  dispatchDate?: string;
} {
  const text = String(selectableText || '').trim();
  if (!text) return {};

  let jobNo: string | undefined;
  let clientOrderNo: string | undefined;
  let dispatchDate: string | undefined;

  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  // 1. Date-anchored multi-line / two-row tabular extraction:
  //    Header:  "Client Order No   Job No   Despatch Date   Despatched By"
  //    Values (even with left-column address text interleaved or prepended):
  //             "PALMWOODS QLD 4555"
  //             "158 Old Bowling Green Road   72018   194322   12/11/2026   Layla MacDonald"
  for (let i = 0; i < lines.length; i++) {
    const headerLine = lines[i];
    const hasClientOrder = /\bclient\s*order\b/i.test(headerLine);
    const hasJobNo = /\bjob\s*(?:no|num|number|#)\b/i.test(headerLine);
    if (!hasClientOrder && !hasJobNo) continue;

    // Combine i and i+1 in case wrapped column headers sit on 2 lines
    const nextLineHeader = i + 1 < lines.length ? `${headerLine} ${lines[i + 1]}` : headerLine;
    const hasBothSameOrNext =
      /\bclient\s*order\b/i.test(nextLineHeader) && /\bjob\s*(?:no|num|number|#)\b/i.test(nextLineHeader);
    if (!hasClientOrder || !hasJobNo) {
      if (!hasBothSameOrNext) continue;
    }

    const combinedHdr = hasClientOrder && hasJobNo ? headerLine : nextLineHeader;
    const orderHdrIdx = combinedHdr.search(/\bclient\s*order\b/i);
    const jobHdrIdx = combinedHdr.search(/\bjob\s*(?:no|num|number|#)\b/i);
    const jobFirst = jobHdrIdx >= 0 && orderHdrIdx >= 0 && jobHdrIdx < orderHdrIdx;

    for (let j = i + 1; j <= Math.min(lines.length - 1, i + 6); j++) {
      const candidateRaw = lines[j];
      // Skip pure header continuation / shipping address label lines
      if (/^(?:Client\s*Order|Job\s*No|Despatch\s*Date|Dispatch\s*Date|Shipping\s*Address|Line\s+Ord)/i.test(candidateRaw)) {
        continue;
      }
      const cleanedLine = stripGciAddressAndPhoneNoise(candidateRaw);
      const dateHit = matchGciDateToken(cleanedLine);

      if (dateHit) {
        const beforeDate = cleanedLine.slice(0, dateHit.index).trim();
        const tokens = beforeDate
          .split(/\s*(?:\||\s+)\s*/)
          .map((t) => t.replace(/^[:#.\-]+|[:#.\-]+$/g, '').trim())
          .filter((t) => !isInvalidGciIdToken(t));
        if (tokens.length >= 2) {
          const [tokA, tokB] = tokens.slice(-2);
          clientOrderNo = jobFirst ? tokB : tokA;
          jobNo = jobFirst ? tokA : tokB;
          dispatchDate = dateHit.dateStr;
          break;
        }
      }
    }
    if (clientOrderNo && jobNo) break;
  }

  // 2. Vertical / stacked header block followed by stacked values (e.g. rotated PDFs where each cell is on its own line)
  if (!jobNo || !clientOrderNo) {
    const labelOf = (l: string): 'order' | 'job' | 'date' | 'other' | null => {
      const c = l.replace(/[:#\s]+$/g, '').trim();
      if (/^Client\s*Order\s*(?:No|Num|Number|#)?$/i.test(c)) return 'order';
      if (/^Job\s*(?:No|Num|Number|#)$/i.test(c)) return 'job';
      if (/^(?:Despatch|Dispatch)\s*Date$/i.test(c)) return 'date';
      if (/^(?:Despatched\s*By|Dispatched\s*By|Terms|Shipping\s*Address)$/i.test(c)) return 'other';
      return null;
    };

    for (let i = 0; i < lines.length; i++) {
      const lbl = labelOf(lines[i]);
      if (!lbl || lbl === 'other') continue;

      // Case 2a: Alternating label -> immediate value on next line ("Client Order No\n72018\nJob No\n194322\nDespatch Date\n12/11/2026")
      if (i + 1 < lines.length && !labelOf(lines[i + 1])) {
        const valClean = stripGciAddressAndPhoneNoise(lines[i + 1]).trim();
        if (lbl === 'order' && !clientOrderNo && !isInvalidGciIdToken(valClean)) {
          clientOrderNo = valClean;
        } else if (lbl === 'job' && !jobNo && !isInvalidGciIdToken(valClean)) {
          jobNo = valClean;
        } else if (lbl === 'date' && !dispatchDate) {
          const d = normalizeGciDispatchDate(valClean);
          if (d) dispatchDate = d;
        }
        continue;
      }

      // Case 2b: Stacked consecutive label lines followed by stacked value lines (skipping interleaved address/noise lines)
      const labelSeq: Array<'order' | 'job' | 'date' | 'other'> = [];
      let k = i;
      while (k < lines.length && labelSeq.length < 6) {
        const lType = labelOf(lines[k]);
        if (!lType) break;
        labelSeq.push(lType);
        k++;
      }
      const orderOffset = labelSeq.indexOf('order');
      const jobOffset = labelSeq.indexOf('job');
      const dateOffset = labelSeq.indexOf('date');
      const requiredCount = Math.max(orderOffset, jobOffset, dateOffset) + 1;
      if (orderOffset >= 0 && jobOffset >= 0 && requiredCount >= 2) {
        const valueSlice: string[] = [];
        for (let m = k; m < Math.min(lines.length, k + 14) && valueSlice.length < labelSeq.length; m++) {
          const candidateLine = lines[m];
          if (labelOf(candidateLine)) break;
          if (
            (/\b(?:QLD|NSW|VIC|WA|SA|TAS|NT|ACT)\s+\d{4}\b/i.test(candidateLine) &&
              !matchGciDateToken(candidateLine)) ||
            /\b(?:ROAD|RD|STREET|ST|AVENUE|AVE|DRIVE|DR|COURT|CT|HIGHWAY|HWY|SHIPPING\s*ADDRESS)\b/i.test(
              candidateLine
            )
          ) {
            continue;
          }
          const stripped = stripGciAddressAndPhoneNoise(candidateLine).trim();
          if (!stripped) continue;
          valueSlice.push(stripped);
        }
        if (valueSlice.length >= requiredCount) {
          const dateOk =
            dateOffset === -1 || Boolean(normalizeGciDispatchDate(valueSlice[dateOffset]));
          if (dateOk) {
            const orderCand = valueSlice[orderOffset];
            const jobCand = valueSlice[jobOffset];
            if (!clientOrderNo && !isInvalidGciIdToken(orderCand)) clientOrderNo = orderCand;
            if (!jobNo && !isInvalidGciIdToken(jobCand)) jobNo = jobCand;
            if (!dispatchDate && dateOffset >= 0) {
              dispatchDate = normalizeGciDispatchDate(valueSlice[dateOffset]);
            }
            if (clientOrderNo && jobNo) break;
          }
        }
      }
    }
  }

  // 3. Undated two-row tabular fallback (ignoring known address/postcodes)
  if (!jobNo || !clientOrderNo) {
    for (let i = 0; i < lines.length - 1; i++) {
      const hdr = lines[i];
      if (!(/\bclient\s*order\b/i.test(hdr) && /\bjob\s*(?:no|num|number|#)\b/i.test(hdr))) continue;
      const orderHdrIdx = hdr.search(/\bclient\s*order\b/i);
      const jobHdrIdx = hdr.search(/\bjob\s*(?:no|num|number|#)\b/i);
      const jobFirst = jobHdrIdx >= 0 && orderHdrIdx >= 0 && jobHdrIdx < orderHdrIdx;

      for (let j = i + 1; j <= Math.min(lines.length - 1, i + 4); j++) {
        const rawVal = lines[j];
        if (/\b(?:QLD|NSW|VIC|WA|SA|TAS|NT|ACT)\s+\d{4}\b/i.test(rawVal) && !matchGciDateToken(rawVal)) {
          continue;
        }
        if (/\b(?:ROAD|RD|STREET|ST|AVENUE|AVE|DRIVE|DR|COURT|CT|HIGHWAY|HWY|SHIPPING\s*ADDRESS)\b/i.test(rawVal)) {
          continue;
        }
        const cleaned = stripGciAddressAndPhoneNoise(rawVal);
        const m = cleaned.match(/^\s*([A-Z0-9\-/]{4,18})\s*(?:\||\s+)\s*([A-Z0-9\-/]{4,18})(?:\s|$|\|)/i);
        if (m && !isInvalidGciIdToken(m[1]) && !isInvalidGciIdToken(m[2])) {
          if (!clientOrderNo) clientOrderNo = jobFirst ? m[2].trim() : m[1].trim();
          if (!jobNo) jobNo = jobFirst ? m[1].trim() : m[2].trim();
          break;
        }
      }
      if (clientOrderNo && jobNo) break;
    }
  }

  // 4. Same-line key-value format ("Client Order No: 72018   Job No: 194322   Despatch Date: 12/11/2026")
  for (const rawLine of lines) {
    const cleanLine = stripGciAddressAndPhoneNoise(rawLine);
    if (!clientOrderNo) {
      const m = cleanLine.match(
        /\bClient\s*Order\s*(?:No|Num|Number|#)?(?:\s*[:#.\-|]\s*|[ \t]+)([A-Z0-9][A-Z0-9\-_/]{2,18})(?=\s|\||$)/i
      );
      if (m?.[1] && !isInvalidGciIdToken(m[1])) {
        clientOrderNo = m[1].trim();
      }
    }
    if (!jobNo) {
      const m = cleanLine.match(
        /\bJob\s*(?:No|Num|Number|#)(?:\s*[:#.\-|]\s*|[ \t]+)([A-Z0-9][A-Z0-9\-_/]{2,18})(?=\s|\||$)/i
      );
      if (m?.[1] && !isInvalidGciIdToken(m[1])) {
        jobNo = m[1].trim();
      }
    }
    if (!dispatchDate) {
      const dm = cleanLine.match(
        /\b(?:Despatch|Dispatch)\s*Date(?:\s*[:#.\-|]\s*|[ \t]+)(\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4}|\d{4}-\d{2}-\d{2}|\d{1,2}\s+[A-Za-z]{3,9}\s+\d{4})\b/i
      );
      if (dm?.[1]) {
        dispatchDate = normalizeGciDispatchDate(dm[1].trim());
      }
    }
  }

  return { jobNo, clientOrderNo, dispatchDate };
}

export function resolveGciPageHeaderFields(
  input: {
    docketNumber?: string;
    jobNumber?: string;
    orderNumber?: string;
    deliveryDate?: string;
    supplier?: string;
    validationWarnings?: string[];
  },
  options?: {
    selectableText?: string;
    isContinuationWithoutHeader?: boolean;
  }
): {
  docketNumber: string;
  jobNumber?: string;
  orderNumber?: string;
  deliveryDate?: string;
  supplier: string;
  missingJobNo: boolean;
  validationWarnings: string[];
} {
  const normId = (s: string) => s.trim().toUpperCase().replace(/\s+/g, '');
  const rawDocketClean = cleanGciRefToken(input.docketNumber);
  const rawDocket = isSyntheticDocketPlaceholder(rawDocketClean) ? '' : rawDocketClean;
  const rawJob = cleanGciRefToken(input.jobNumber);
  const rawOrder = cleanGciRefToken(input.orderNumber);
  const textHints = extractGciFieldsFromSelectableText(options?.selectableText);

  const resolvedOrder = rawOrder || textHints.clientOrderNo || '';
  const orderNorm = normId(resolvedOrder);
  const textOrderNorm = normId(textHints.clientOrderNo || '');

  let resolvedJob = '';
  if (rawJob && (!orderNorm || normId(rawJob) !== orderNorm) && (!textOrderNorm || normId(rawJob) !== textOrderNorm)) {
    resolvedJob = rawJob;
  } else if (textHints.jobNo && (!orderNorm || normId(textHints.jobNo) !== orderNorm)) {
    resolvedJob = textHints.jobNo;
  } else if (
    rawDocket &&
    (!orderNorm || normId(rawDocket) !== orderNorm) &&
    (!textOrderNorm || normId(rawDocket) !== textOrderNorm)
  ) {
    resolvedJob = rawDocket;
  }

  const resolvedDate =
    normalizeGciDispatchDate(input.deliveryDate) ||
    textHints.dispatchDate;

  const missingJobNo = !resolvedJob && !options?.isContinuationWithoutHeader;
  const warnings = Array.from(
    new Set((input.validationWarnings || []).map((w) => String(w || '').trim()).filter(Boolean))
  );
  if (missingJobNo && !warnings.some((w) => /GCI Job No/i.test(w))) {
    warnings.push(GCI_MISSING_JOB_NO_WARNING);
  }

  return {
    docketNumber: resolvedJob,
    jobNumber: resolvedJob || undefined,
    orderNumber: resolvedOrder || undefined,
    deliveryDate: resolvedDate,
    supplier: 'GCI',
    missingJobNo,
    validationWarnings: warnings,
  };
}

/**
 * Deterministic GCI-only filter for administrative/service table entries that are not physical manufactured parts:
 * 1. Customer Labels:
 *    - Client Part Code: CUSTOMER-LABELS (tolerating CUSTOMER LABELS, CUSTOMER_LABELS, CUSTOMERLABELS, etc.)
 *    - Part Description: CUSTOMER LABELS
 * 2. Delivery / Transport:
 *    - Client Part Code: DELIVERY_EXCL (tolerating DELIVERY EXCL, DELIVERY-EXCL, DELIVERYEXCL, etc.)
 *    - Part Description: CUSTOMERS TRANSPORT
 *
 * Uses Client Part Code as the primary exclusion identifier, and uses the clearly matching
 * administrative description as a secondary check when the part code is missing, unreadable, or a placeholder.
 * Never excludes genuine manufactured parts (including those with TAPPED, NO CSK, COUNTERSINK, or words like "delivery" or "labels" in longer part descriptions).
 */
export function isGciExcludedNonPartItem(
  rawPart?: string | null,
  rawDesc?: string | null
): boolean {
  const cleanPart = String(rawPart || '')
    .replace(/[\r\n]+/g, ' ')
    .replace(/^["'“”‘’″′|:*~#;\s]+|["'“”‘’″′|:*~#;\s]+$/g, '')
    .replace(/\s+(?:EA|EACH|PC|PCS|SET|SETS|OFF)$/i, '')
    .replace(/\s+/g, ' ')
    .trim();

  const cleanDesc = String(rawDesc || '')
    .replace(/[\r\n]+/g, ' ')
    .replace(/^["'“”‘’″′|:*~#;\s]+|["'“”‘’″′|:*~#;\s]+$/g, '')
    .replace(/\b\d+\s+(?:EA|EACH|PC|PCS|SET|SETS|OFF)$/i, '')
    .replace(/\s+(?:EA|EACH|PC|PCS|SET|SETS|OFF)$/i, '')
    .replace(/\s+/g, ' ')
    .trim();

  const partCanonical = cleanPart
    .toUpperCase()
    .replace(/['’`]/g, '')
    .replace(/[\s\-_./]+/g, '_');
  const partCompact = partCanonical.replace(/_/g, '');

  // Primary check: Client Part Code matches CUSTOMER-LABELS or DELIVERY_EXCL variations
  if (
    partCanonical === 'CUSTOMER_LABELS' ||
    partCanonical === 'CUSTOMER_LABEL' ||
    partCanonical === 'CUSTOMERS_LABELS' ||
    partCanonical === 'CUSTOMERS_LABEL' ||
    partCompact === 'CUSTOMERLABELS' ||
    partCompact === 'CUSTOMERLABEL' ||
    partCompact === 'CUSTOMERSLABELS' ||
    partCanonical === 'DELIVERY_EXCL' ||
    partCanonical === 'DELIVERY_EXCI' ||
    partCanonical === 'DELIVERY_EXL' ||
    partCompact === 'DELIVERYEXCL' ||
    partCompact === 'DELIVERYEXCI' ||
    partCompact === 'DELIVERYEXL'
  ) {
    return true;
  }

  // Secondary check: When Client Part Code is missing, unreadable, a placeholder, or copied from the description,
  // check whether the Part Description clearly matches CUSTOMER LABELS or CUSTOMERS TRANSPORT.
  const descCanonical = cleanDesc
    .toUpperCase()
    .replace(/['’`]/g, '')
    .replace(/[\s\-_./]+/g, '_');
  const descCompact = descCanonical.replace(/_/g, '');

  const isCustomerLabelsDesc =
    descCanonical === 'CUSTOMER_LABELS' ||
    descCanonical === 'CUSTOMER_LABEL' ||
    descCanonical === 'CUSTOMERS_LABELS' ||
    descCanonical === 'CUSTOMERS_LABEL' ||
    descCompact === 'CUSTOMERLABELS' ||
    descCompact === 'CUSTOMERLABEL';

  const isCustomersTransportDesc =
    descCanonical === 'CUSTOMERS_TRANSPORT' ||
    descCanonical === 'CUSTOMER_TRANSPORT' ||
    descCanonical === 'DELIVERY_EXCL' ||
    descCanonical === 'DELIVERY_EXCI' ||
    descCompact === 'CUSTOMERSTRANSPORT' ||
    descCompact === 'CUSTOMERTRANSPORT' ||
    descCompact === 'DELIVERYEXCL';

  if (isCustomerLabelsDesc || isCustomersTransportDesc) {
    const isCodeMissingOrUnreadable =
      !cleanPart ||
      /^(?:PART|UNKNOWN|N\/?A|NONE|NULL|UNREADABLE|ILLEGIBLE|MISSING|\?+|\-+|\d{1,4})$/i.test(cleanPart) ||
      partCanonical === descCanonical ||
      partCompact === descCompact ||
      (isCustomerLabelsDesc && /^(?:CUSTOMERS?|LABELS?)$/i.test(cleanPart)) ||
      (isCustomersTransportDesc && /^(?:DELIVERY|EXCL|CUSTOMERS?|TRANSPORT)$/i.test(cleanPart));

    if (isCodeMissingOrUnreadable) {
      return true;
    }
  }

  return false;
}

export function mapBatchPageNumber(rawPage: unknown, batchPageNums: number[]): number {
  if (!Array.isArray(batchPageNums) || batchPageNums.length === 0) {
    const n = Number(rawPage);
    return Number.isInteger(n) && n >= 1 ? n : 1;
  }
  if (batchPageNums.length === 1) {
    // A single-page batch can ONLY correspond to that single page — never let "page: 1" overwrite Page 1.
    return batchPageNums[0];
  }
  const n = Number(rawPage);
  if (Number.isInteger(n) && batchPageNums.includes(n)) {
    return n;
  }
  if (Number.isInteger(n) && n >= 1 && n <= batchPageNums.length) {
    return batchPageNums[n - 1];
  }
  return batchPageNums[0];
}

/**
 * Appends explicit page labels and deduplicated image parts (Full Page first when present,
 * followed by distinct Upper/Lower zoomed slices) plus optional PDF selectable text.
 */
export function appendPagePayloadParts(
  parts: Array<Record<string, unknown>>,
  pNum: number,
  payload: PageSlicePayload
): string {
  const seenBase64 = new Set<string>();
  const labels: string[] = [];

  const pushImage = (dataUrl: string | undefined, label: string, descLabel: string) => {
    const trimmed = String(dataUrl || '').trim();
    if (!trimmed) return;
    const parsed = parseDataUrl(trimmed);
    if (!parsed.base64Data || seenBase64.has(parsed.base64Data)) return;
    seenBase64.add(parsed.base64Data);
    parts.push({ text: label });
    parts.push({ inlineData: { mimeType: parsed.mimeType, data: parsed.base64Data } });
    labels.push(descLabel);
  };

  pushImage(
    payload.fullDataUrl,
    `[PAGE ${pNum} - FULL PAGE VIEW (complete header & full layout of Page ${pNum})]:`,
    'Full Page view'
  );
  pushImage(
    payload.upperDataUrl,
    `[PAGE ${pNum} - UPPER ZOOMED SLICE of Page ${pNum} (same Page ${pNum}, top 58%)]:`,
    'Upper slice'
  );
  pushImage(
    payload.lowerDataUrl,
    `[PAGE ${pNum} - LOWER ZOOMED SLICE of Page ${pNum} (same Page ${pNum}, bottom 58%)]:`,
    'Lower slice'
  );

  if (payload.pdfSelectableText && payload.pdfSelectableText.trim()) {
    parts.push({
      text: `[SELECTABLE TEXT FROM PDF PAGE ${pNum}]:\n${payload.pdfSelectableText.slice(0, 18000)}`,
    });
  }

  return labels.length > 1
    ? `Page ${pNum} (${labels.join(' + ')} — all belonging strictly to Page ${pNum})`
    : `Page ${pNum}`;
}

export function buildDocketExtractionPrompt(
  pageDescriptions: string[],
  pageNumbers: number[],
  totalPages: number,
  supplierHint?: string
): string {
  const basePrompt = `Examine ${pageDescriptions.join(' and ')} (out of ${totalPages} total pages) and extract EVERY physical part row literally visible in top-to-bottom order. If the document is blank or has no part rows, return items: [].

MANDATORY 100%-RECALL EXTRACTION RULES:
1. RECORD FIRST & LAST VISIBLE ROW NUMBERS:
   - Record printed "No" of first visible part row in 'firstVisibleRowNo' and last visible row in 'lastVisibleRowNo' (or "" if none).
2. EXTRACT EVERY SINGLE PART ROW FROM TOP TO BOTTOM:
   - Never skip a numbered row and never merge two separate numbered rows into one item.
   - If a page is presented with a FULL PAGE view and/or UPPER/LOWER zoomed slices, read top-to-bottom without duplicating rows and without confusing multiple slices of one page for separate pages.
   - Preserve EVERY separate row literally as printed, even if the same Client Part Code and/or Part Description appears multiple times on the docket with different quantities, revisions, pallets, or line numbers. NEVER merge, combine, or sum repeated rows.
3. IGNORE NON-PART LINES:
   - Exclude phone/fax numbers, ABN numbers, street/postal codes, delivery instructions, header barcodes, consignment notes, column headers, weights/kg totals, and tax/charge rows (Freight, Delivery, Setup, Pallet Fee, Subtotal, GST, Total, Balance Due).
4. MULTIPLE DOCKETS / PAGE HEADERS:
   - Record one entry in 'pageHeaders' for EVERY page in [${pageNumbers.join(', ')}] (use exact page number${
     pageNumbers.length === 1 ? ` page=${pageNumbers[0]}` : ''
   }) with: page, docketNumber (exact printed Docket No, Delivery Note, Packing Slip, Tax Invoice No; "" if continuation page has no header), supplier (sender/fabricator e.g. Laser Central, GCI), customerName (Deliver To / Customer / Bill To recipient), deliveryDate (YYYY-MM-DD if visible), orderNumber (Customer PO / Order No), jobNumber (Job # / Work Order # if separate), carrier, palletCount, and startsNewDocket (true if this page clearly starts a new docket/invoice).
5. FIELD MAPPING FOR EACH PART ROW:
   - page: Page number (${pageNumbers.join(' or ')}) where row appears.
   - no: Exact printed "No" / "Item" / "Pos" / "Line" / "#" number (if a NEW docket starts and numbering restarts at 1, keep "1").
   - part: Exact "Client Part Code" (Part Number, Drawing Number, J-series code, Mark, or Profile Name) as printed. Join wrapped multi-line part codes cleanly. Never place row numbers, phone numbers, or quantities into 'part'.
   - desc: Exact "Part Description" written on the row (kept separate from 'part'). If quantity/unit like "4 EA" appears beside description while Qty column is numeric, keep unit ("EA") in 'unit'.
   - rev: Drawing revision / Rev code if shown ("A", "B", "01"), else "".
   - mat: Material grade if printed, else "".
   - thk: Thickness if printed, else "".
   - dim: Dimensions/size if printed, else "".
   - wt: Weight if printed, else "".
   - unit: Unit of measurement (e.g. "EA", "PC", "PCS", "SET", "M", "KG") if shown, else "".
   - qty: Dispatched/delivered numeric quantity (prefer "Desp" / "Despatched" / "Shipped" / "Qty"; never use Unit Price $ or Total $).
   - originalText: Exact raw text string read from this row when helpful for review/verification.
   - confidence: "high", "medium", or "low" (use "low" if smudged, faded, ambiguous, or split awkwardly).
   - validationWarnings: Array of short warnings for this row if uncertain (else []).`;

  const jsonFormatSpec = `

OUTPUT FORMAT (STRICT RAW JSON OBJECT ONLY — NO MARKDOWN CODE FENCES OR EXTRA COMMENTARY):
Return a single valid JSON object with these exact keys:
{
  "docketNumber": "",
  "supplier": "",
  "customerName": "",
  "deliveryDate": "",
  "orderNumber": "",
  "jobNumber": "",
  "carrier": "",
  "palletCount": 0,
  "validationWarnings": [],
  "pageHeaders": [
    {
      "page": ${pageNumbers[0] || 1},
      "docketNumber": "",
      "supplier": "",
      "customerName": "",
      "deliveryDate": "",
      "orderNumber": "",
      "jobNumber": "",
      "carrier": "",
      "palletCount": 0,
      "startsNewDocket": false
    }
  ],
  "hasPrintedNoColumn": true,
  "firstVisibleRowNo": "",
  "lastVisibleRowNo": "",
  "items": [
    {
      "page": ${pageNumbers[0] || 1},
      "no": "1",
      "part": "",
      "desc": "",
      "rev": "",
      "mat": "",
      "thk": "",
      "dim": "",
      "wt": "",
      "unit": "",
      "qty": 1,
      "originalText": "",
      "confidence": "high",
      "validationWarnings": []
    }
  ]
}`;

  if (!isGciSupplierHint(supplierHint)) {
    return `${basePrompt}${jsonFormatSpec}`;
  }

  return `${basePrompt}

6. GCI SUPPLIER-SPECIFIC HEADER MAPPING (CRITICAL — DO NOT SWAP):
   - The user selected supplier = GCI. GCI dockets use header labels: "Client Order No", "Job No", "Despatch Date" / "Dispatch Date", and "Despatched By".
   - "Job No" (e.g. 194322) IS the primary Docket / Ref # -> populate BOTH 'docketNumber' and 'jobNumber' with the exact Job No value in 'pageHeaders' and top-level fields.
   - "Client Order No" (e.g. 72018) IS the customer PO / Order # -> populate 'orderNumber' ONLY. NEVER place "Client Order No" into 'docketNumber' or 'jobNumber'.
   - "Despatch Date" / "Dispatch Date" (Australian DD/MM/YYYY format, e.g. 12/11/2026 -> 2026-11-12) -> populate 'deliveryDate' formatted as YYYY-MM-DD.
   - Set 'supplier' to "GCI".
   - Multi-page & multi-docket GCI grouping: Use "Job No" as the primary identifier for independent GCI dockets. Group continuation pages sharing the same "Job No" together; if a page has a different "Job No", set startsNewDocket=true and keep its corresponding "Client Order No" in 'orderNumber'.
   - Missing or unreadable Job No: If "Job No" is missing or unreadable on a page, leave 'docketNumber' and 'jobNumber' empty "" and note it in 'validationWarnings'. NEVER substitute "Client Order No" into 'docketNumber'.
   - Exclude GCI non-part administrative entries: Do NOT include rows with Client Part Code "CUSTOMER-LABELS" (Part Description "CUSTOMER LABELS") or "DELIVERY_EXCL" (Part Description "CUSTOMERS TRANSPORT"). Preserve all genuine manufactured parts (including rows with "TAPPED", "NO CSK", "COUNTERSINK", etc.).${jsonFormatSpec}`;
}

export function extractNonThoughtTextFromGeminiResult(result: any): string {
  const parts = result?.candidates?.[0]?.content?.parts;
  if (Array.isArray(parts) && parts.length > 0) {
    const nonThoughtTexts = parts
      .filter((p: any) => !p?.thought && typeof p?.text === 'string' && p.text.trim().length > 0)
      .map((p: any) => p.text.trim());
    if (nonThoughtTexts.length > 0) {
      return nonThoughtTexts.join('\n').trim();
    }
    const anyText = parts.find((p: any) => typeof p?.text === 'string' && p.text.trim().length > 0)?.text;
    if (anyText) {
      return String(anyText).trim();
    }
  }
  return String(result?.text ?? '').trim();
}

export function buildRestDocketResponseSchema(): Record<string, unknown> {
  return {
    type: 'OBJECT',
    properties: {
      docketNumber: {
        type: 'STRING',
        description: 'Primary Docket / Delivery Note / Ref # (for GCI dockets, MUST be the printed Job No, NEVER Client Order No).',
      },
      supplier: { type: 'STRING' },
      customerName: { type: 'STRING' },
      deliveryDate: { type: 'STRING', description: 'Delivery/Despatch Date formatted YYYY-MM-DD when visible.' },
      orderNumber: { type: 'STRING', description: 'Customer PO / Client Order No (kept separate from Job No / Docket #).' },
      jobNumber: { type: 'STRING', description: 'Printed Job No / Work Order # (for GCI dockets, exact Job No value e.g. 194322).' },
      carrier: { type: 'STRING' },
      palletCount: { type: 'INTEGER' },
      validationWarnings: { type: 'ARRAY', items: { type: 'STRING' } },
      pageHeaders: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: {
            page: { type: 'INTEGER', description: 'PDF page number requested in prompt.' },
            docketNumber: { type: 'STRING', description: 'Printed Docket No (or printed Job No for GCI dockets).' },
            supplier: { type: 'STRING' },
            customerName: { type: 'STRING' },
            deliveryDate: { type: 'STRING' },
            orderNumber: { type: 'STRING', description: 'Customer PO / Client Order No on this page.' },
            jobNumber: { type: 'STRING', description: 'Printed Job No on this page.' },
            carrier: { type: 'STRING' },
            palletCount: { type: 'INTEGER' },
            startsNewDocket: { type: 'BOOLEAN' },
          },
          required: ['page'],
        },
      },
      hasPrintedNoColumn: { type: 'BOOLEAN' },
      firstVisibleRowNo: { type: 'STRING' },
      lastVisibleRowNo: { type: 'STRING' },
      items: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: {
            page: { type: 'INTEGER' },
            no: { type: 'STRING' },
            part: { type: 'STRING' },
            desc: { type: 'STRING' },
            rev: { type: 'STRING' },
            mat: { type: 'STRING' },
            thk: { type: 'STRING' },
            dim: { type: 'STRING' },
            wt: { type: 'STRING' },
            unit: { type: 'STRING' },
            qty: { type: 'NUMBER' },
            originalText: { type: 'STRING' },
            confidence: { type: 'STRING' },
            validationWarnings: { type: 'ARRAY', items: { type: 'STRING' } },
          },
          required: ['no', 'part', 'desc', 'qty'],
          propertyOrdering: [
            'page',
            'no',
            'part',
            'desc',
            'rev',
            'mat',
            'thk',
            'dim',
            'wt',
            'unit',
            'qty',
            'originalText',
            'confidence',
            'validationWarnings',
          ],
        },
      },
    },
    required: ['items'],
    propertyOrdering: [
      'docketNumber',
      'supplier',
      'customerName',
      'deliveryDate',
      'orderNumber',
      'jobNumber',
      'carrier',
      'palletCount',
      'validationWarnings',
      'pageHeaders',
      'hasPrintedNoColumn',
      'firstVisibleRowNo',
      'lastVisibleRowNo',
      'items',
    ],
  };
}

/**
 * Executes a Gemini generateContent call with:
 * 1. Per-request 75s single-page / 85s multi-page AbortController timeout (configurable via requestTimeoutMs)
 * 2. At most 1 automatic retry for transient HTTP 503/502 or rate-limit errors
 * 3. Immediate fast failover on 404 invalid model, daily quota exhaustion, or timeout
 * 4. Immediate abort on 401/403 authentication or 400 malformed request errors
 * 5. Cooldown tracking for unavailable or quota-exhausted models
 * 6. Strict validation of extracted JSON data before accepting results
 * 7. Safe operational diagnostics (model, start/completion timestamps, durationMs, statusCode, imageCount, approxPayloadBytes)
 */
export async function generateWithRetryAndFallback(
  ai: any,
  ThinkingLevel: any,
  parts: any[],
  systemInstruction: string,
  responseSchema: any,
  mode: 'batch' | 'recovery' | 'label' = 'batch',
  envOverride?: Record<string, unknown>,
  baseDelayMs: number = INITIAL_BACKOFF_MS,
  requestTimeoutMs: number = GEMINI_REQUEST_TIMEOUT_MS
): Promise<{
  parsed: any;
  modelUsed: string;
  fallbackUsed: boolean;
  retryAttempts: number;
  diagnostics: OcrDiagnosticsSummary;
}> {
  const { primaryModel, fallbackModels } = resolveConfiguredVisionModels(envOverride);
  const allConfiguredModels = [primaryModel, ...fallbackModels];
  const nowMs = Date.now();
  const useCooldownMemory = baseDelayMs >= 500;
  const { imageCount, approxPayloadBytes } = summarizePartsForDiagnostics(parts);
  const overallStartMs = Date.now();
  const overallStartedAt = new Date(overallStartMs).toISOString();
  const attemptDiagnostics: OcrAttemptDiagnostics[] = [];

  // Place models not in cooldown first so subsequent calls don't re-hit an exhausted/unavailable model
  const candidateModels = useCooldownMemory
    ? [
        ...allConfiguredModels.filter((m) => (modelQuotaCooldownUntil.get(m) || 0) <= nowMs),
        ...allConfiguredModels.filter((m) => (modelQuotaCooldownUntil.get(m) || 0) > nowMs),
      ]
    : allConfiguredModels;

  let totalRetryAttempts = 0;
  let lastError: any = null;
  let lastClassification: ReturnType<typeof classifyGeminiError> | null = null;

  for (let mIdx = 0; mIdx < candidateModels.length; mIdx++) {
    const currentModel = candidateModels[mIdx];
    const isFallbackModel = currentModel !== primaryModel;
    const maxRetriesForModel = MAX_AUTOMATIC_RETRIES;

    logOcrEvent('info', isFallbackModel ? 'model_fallback_selected' : 'model_selected', {
      model: currentModel,
      isFallback: isFallbackModel,
      mode,
      imageCount,
      approxPayloadBytes,
    });

    for (let retry = 0; retry <= maxRetriesForModel; retry++) {
      const controller = new AbortController();
      const timeoutMs = requestTimeoutMs;
      const attemptStartMs = Date.now();
      const requestStartedAt = new Date(attemptStartMs).toISOString();
      const timer = setTimeout(() => controller.abort(), timeoutMs);

      try {
        const isHydrogenModel = currentModel.includes('gemini-4-hydrogen');
        const config: Record<string, unknown> = {
          systemInstruction,
          abortSignal: controller.signal,
        };

        // Gemini 4 Hydrogen supports ThinkingLevel.LOW / MEDIUM (never pass temperature/topP/topK/MINIMAL).
        // Omit constrained-decoding responseMimeType/responseSchema on both gemini-3.1-flash-lite and
        // gemini-4-hydrogen because constrained schema grammar compilation on deep invoice schemas
        // causes 75s+ stalls or 503 timeouts, whereas unconstrained JSON generation validated by
        // validateAndParseOcrJsonResponse completes in seconds.
        if (isHydrogenModel) {
          if (ThinkingLevel) {
            config.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW || ThinkingLevel.MEDIUM };
          } else {
            config.thinkingConfig = { thinkingLevel: 'LOW' };
          }
        }
        void responseSchema;

        const response = await ai.models.generateContent({
          model: currentModel,
          contents: { parts },
          config,
        });
        clearTimeout(timer);

        const attemptEndMs = Date.now();
        const requestCompletedAt = new Date(attemptEndMs).toISOString();
        const durationMs = Math.max(1, attemptEndMs - attemptStartMs);

        const rawText = extractNonThoughtTextFromGeminiResult(response);
        const validated = validateAndParseOcrJsonResponse(rawText, mode);
        const tokenUsage = extractTokenUsageFromGeminiResponse(response);

        attemptDiagnostics.push({
          model: currentModel,
          attempt: retry + 1,
          requestStartedAt,
          requestCompletedAt,
          durationMs,
          statusCode: 200,
          imageCount,
          approxPayloadBytes,
          ...(tokenUsage ? { tokenUsage } : {}),
        });

        logOcrEvent('info', 'extraction_succeeded', {
          model: currentModel,
          isFallback: isFallbackModel,
          retryAttempts: totalRetryAttempts,
          requestStartedAt,
          requestCompletedAt,
          durationMs,
          statusCode: 200,
          imageCount,
          approxPayloadBytes,
          ...(tokenUsage ? { tokenUsage } : {}),
          itemsExtracted: Array.isArray(validated?.items) ? validated.items.length : 1,
        });

        const diagnostics: OcrDiagnosticsSummary = {
          configuredPrimaryModel: primaryModel,
          model: currentModel,
          fallbackUsed: isFallbackModel,
          requestStartedAt: overallStartedAt,
          requestCompletedAt,
          durationMs: Math.max(1, attemptEndMs - overallStartMs),
          statusCode: 200,
          imageCount,
          approxPayloadBytes,
          ...(tokenUsage ? { tokenUsage } : {}),
          attempts: attemptDiagnostics,
        };

        return {
          parsed: validated,
          modelUsed: currentModel,
          fallbackUsed: isFallbackModel,
          retryAttempts: totalRetryAttempts,
          diagnostics,
        };
      } catch (err: any) {
        clearTimeout(timer);
        const attemptEndMs = Date.now();
        const requestCompletedAt = new Date(attemptEndMs).toISOString();
        const durationMs = Math.max(1, attemptEndMs - attemptStartMs);

        if (controller.signal.aborted && !err?.isTimeout) {
          const timeoutErr: any = new Error(
            `Gemini API request to ${currentModel} timed out after ${Math.round(timeoutMs / 1000)}s (HTTP 504).`
          );
          timeoutErr.status = 504;
          timeoutErr.code = 'GEMINI_TIMEOUT';
          timeoutErr.isTimeout = true;
          err = timeoutErr;
        }

        lastError = err;
        const classification = classifyGeminiError(err);
        lastClassification = classification;

        const isValidationFailure =
          String(err?.message || '').includes('Malformed') ||
          String(err?.message || '').includes('Incomplete OCR') ||
          String(err?.message || '').includes('Invalid OCR item');

        attemptDiagnostics.push({
          model: currentModel,
          attempt: retry + 1,
          requestStartedAt,
          requestCompletedAt,
          durationMs,
          statusCode: classification.statusCode,
          errorCode: classification.errorCode,
          timedOut: classification.isTimeout,
          providerErrorMessage: classification.cleanMessage,
          imageCount,
          approxPayloadBytes,
        });

        logOcrEvent('warn', 'extraction_attempt_failed', {
          model: currentModel,
          isFallback: isFallbackModel,
          attempt: retry + 1,
          maxAttemptsForModel: maxRetriesForModel + 1,
          requestStartedAt,
          requestCompletedAt,
          durationMs,
          statusCode: classification.statusCode,
          errorCode: classification.errorCode,
          providerErrorMessage: classification.cleanMessage,
          imageCount,
          approxPayloadBytes,
          isRetryable: classification.isRetryableAvailabilityError || isValidationFailure,
          reason: classification.cleanMessage,
        });

        // Permanent client/credential errors (401/403 Auth or 400 Bad Request) must immediately abort
        if (
          !isValidationFailure &&
          (classification.isAuthError || classification.statusCode === 400)
        ) {
          const permErr: any = new Error(
            classification.isAuthError
              ? `Gemini API authentication/permission error (HTTP ${classification.statusCode}): ${classification.cleanMessage}`
              : `Gemini API malformed request error (HTTP 400): ${classification.cleanMessage}`
          );
          permErr.status = classification.statusCode;
          permErr.code = classification.errorCode;
          permErr.retryable = false;
          permErr.diagnostics = {
            model: currentModel,
            requestStartedAt: overallStartedAt,
            requestCompletedAt,
            durationMs: Math.max(1, attemptEndMs - overallStartMs),
            statusCode: classification.statusCode,
            providerErrorMessage: classification.cleanMessage,
            imageCount,
            approxPayloadBytes,
            attempts: attemptDiagnostics,
          } satisfies OcrDiagnosticsSummary;
          throw permErr;
        }

        // Do not retry 404 invalid model, daily quota exhaustion, or request timeout on the same model:
        // Only place primaryModel into cross-request cooldown on permanent 404 or daily quota exhaustion
        // so a single transient timeout/503 never forces subsequent scans onto fallback models.
        if (
          !isValidationFailure &&
          (classification.isInvalidModel ||
            classification.isModelDailyQuotaExhausted ||
            classification.isTimeout)
        ) {
          if (
            useCooldownMemory &&
            (isFallbackModel ||
              classification.isInvalidModel ||
              classification.isModelDailyQuotaExhausted)
          ) {
            const cooldownMs = classification.isTimeout
              ? MODEL_TRANSIENT_COOLDOWN_MS
              : MODEL_COOLDOWN_DURATION_MS;
            modelQuotaCooldownUntil.set(currentModel, Date.now() + cooldownMs);
          }
          logOcrEvent('info', 'model_fast_failover', {
            failedModel: currentModel,
            nextModel: candidateModels[mIdx + 1] || 'none',
            statusCode: classification.statusCode,
            errorCode: classification.errorCode,
          });
          break;
        }

        if (
          (classification.isRetryableAvailabilityError || isValidationFailure) &&
          retry < maxRetriesForModel
        ) {
          totalRetryAttempts++;
          const waitMs = computeExponentialBackoffWithJitter(retry + 1, baseDelayMs);
          logOcrEvent('info', 'retrying_after_backoff', {
            model: currentModel,
            retryAttempt: retry + 1,
            maxRetries: maxRetriesForModel,
            waitMs,
            statusCode: classification.statusCode,
          });
          await sleep(waitMs);
          continue;
        }

        // Retries exhausted for fallback model on 503/429 -> put fallback model in brief cooldown
        if (
          useCooldownMemory &&
          isFallbackModel &&
          (classification.isHighDemand503 || classification.isRateLimit)
        ) {
          modelQuotaCooldownUntil.set(currentModel, Date.now() + MODEL_TRANSIENT_COOLDOWN_MS);
        }
      }
    }
  }

  const finalClassification = lastClassification || classifyGeminiError(lastError);
  const overallEndMs = Date.now();
  const overallCompletedAt = new Date(overallEndMs).toISOString();
  const primaryTimeoutAttempt = attemptDiagnostics.find((a) => a.model === primaryModel && a.timedOut);
  const firstPrimaryAttempt = attemptDiagnostics.find((a) => a.model === primaryModel);
  const lastAttempt = attemptDiagnostics[attemptDiagnostics.length - 1];
  const attemptSummary = buildExhaustedOcrErrorMessage(attemptDiagnostics);
  const failureDiagnostics: OcrDiagnosticsSummary = {
    configuredPrimaryModel: primaryModel,
    model: lastAttempt?.model || primaryModel,
    fallbackUsed: attemptDiagnostics.some((a) => a.model !== primaryModel),
    requestStartedAt: overallStartedAt,
    requestCompletedAt: overallCompletedAt,
    durationMs: Math.max(1, overallEndMs - overallStartMs),
    statusCode: finalClassification.statusCode,
    providerErrorMessage: attemptSummary || finalClassification.cleanMessage,
    imageCount,
    approxPayloadBytes,
    attempts: attemptDiagnostics,
  };

  logOcrEvent('error', 'all_models_and_retries_exhausted', {
    configuredPrimaryModel: primaryModel,
    primaryModel,
    fallbackModels: fallbackModels.join(','),
    totalRetryAttempts,
    requestStartedAt: overallStartedAt,
    requestCompletedAt: overallCompletedAt,
    durationMs: failureDiagnostics.durationMs,
    lastStatusCode: finalClassification.statusCode,
    errorCode: finalClassification.errorCode,
    providerErrorMessage: attemptSummary || finalClassification.cleanMessage,
    imageCount,
    approxPayloadBytes,
    error: attemptSummary || finalClassification.cleanMessage,
  });

  if (finalClassification.isInvalidModel) {
    const modelErr: any = new Error(
      `Gemini model unavailable or invalid (HTTP 404): ${attemptSummary || finalClassification.cleanMessage}`
    );
    modelErr.status = 404;
    modelErr.code = 'GEMINI_INVALID_MODEL';
    modelErr.retryable = false;
    modelErr.diagnostics = failureDiagnostics;
    throw modelErr;
  }

  if (finalClassification.isModelDailyQuotaExhausted) {
    const quotaErr: any = new Error(
      `Gemini AI quota exceeded (HTTP 429): ${attemptSummary || finalClassification.cleanMessage}`
    );
    quotaErr.status = 429;
    quotaErr.code = 'GEMINI_QUOTA_EXHAUSTED';
    quotaErr.retryable = false;
    quotaErr.diagnostics = failureDiagnostics;
    throw quotaErr;
  }

  if (finalClassification.isTimeout || primaryTimeoutAttempt) {
    const timeoutErr: any = new Error(
      `Gemini AI extraction timed out (HTTP 504) after ${Math.round(requestTimeoutMs / 1000)}s per request (${attemptSummary}). Your uploaded docket has been preserved — please click "Retry Extraction".`
    );
    timeoutErr.status = 504;
    timeoutErr.code = 'GEMINI_TIMEOUT';
    timeoutErr.retryable = true;
    timeoutErr.diagnostics = failureDiagnostics;
    throw timeoutErr;
  }

  if (firstPrimaryAttempt && firstPrimaryAttempt.statusCode === 503 && finalClassification.isHighDemand503) {
    const busyErr: any = new Error(
      `Gemini AI is currently experiencing high demand (HTTP 503) after ${totalRetryAttempts} automatic retry and fallback to ${fallbackModels[0] || 'secondary model'} (${attemptSummary}). Your uploaded docket has been preserved — please click "Retry Extraction" in a moment.`
    );
    busyErr.status = 503;
    busyErr.code = 'GEMINI_HIGH_DEMAND_503';
    busyErr.retryable = true;
    busyErr.diagnostics = failureDiagnostics;
    throw busyErr;
  }

  if (finalClassification.isHighDemand503) {
    const busyErr: any = new Error(
      `Gemini AI is currently experiencing high demand (HTTP 503) after ${totalRetryAttempts} automatic retry and fallback to ${fallbackModels[0] || 'secondary model'}. Your uploaded docket has been preserved — please click "Retry Extraction" in a moment.`
    );
    busyErr.status = 503;
    busyErr.code = 'GEMINI_HIGH_DEMAND_503';
    busyErr.retryable = true;
    busyErr.diagnostics = failureDiagnostics;
    throw busyErr;
  }

  if (finalClassification.isRateLimit) {
    const rateErr: any = new Error(
      `Gemini AI rate limit reached (HTTP 429) after ${totalRetryAttempts} automatic retry. Your uploaded docket has been preserved — please wait a few seconds and click "Retry Extraction".`
    );
    rateErr.status = 429;
    rateErr.code = 'GEMINI_RATE_LIMIT_429';
    rateErr.retryable = true;
    rateErr.diagnostics = failureDiagnostics;
    throw rateErr;
  }

  const genericErr: any = new Error(
    finalClassification.cleanMessage ||
      'Gemini AI could not extract the docket after automatic retries. Please click "Retry Extraction".'
  );
  genericErr.status = finalClassification.statusCode || 500;
  genericErr.code = finalClassification.errorCode || 'AI_EXTRACTION_FAILED';
  genericErr.diagnostics = failureDiagnostics;
  throw genericErr;
}

export function normalizeParsedBatchPayload(
  parsed: any,
  meta: {
    modelUsed: string;
    fallbackUsed: boolean;
    retryAttempts: number;
    diagnostics: OcrDiagnosticsSummary;
  }
): BatchExtractionResponse {
  return {
    docketNumber: String(parsed?.docketNumber ?? parsed?.referenceNumber ?? '').trim() || undefined,
    supplier: parsed?.supplier,
    customerName: parsed?.customerName,
    deliveryDate: parsed?.deliveryDate,
    carrier: parsed?.carrier,
    orderNumber:
      String(parsed?.orderNumber ?? parsed?.clientOrderNo ?? parsed?.client_order_no ?? '').trim() ||
      undefined,
    jobNumber:
      String(parsed?.jobNumber ?? parsed?.jobNo ?? parsed?.job_no ?? '').trim() || undefined,
    palletCount: parsed?.palletCount,
    validationWarnings: Array.isArray(parsed?.validationWarnings) ? parsed.validationWarnings : [],
    pageHeaders: Array.isArray(parsed?.pageHeaders) ? parsed.pageHeaders : [],
    hasPrintedNoColumn: parsed?.hasPrintedNoColumn !== false,
    firstVisibleRowNo: parsed?.firstVisibleRowNo,
    lastVisibleRowNo: parsed?.lastVisibleRowNo,
    items: Array.isArray(parsed?.items) ? parsed.items : [],
    modelUsed: meta.modelUsed,
    fallbackUsed: meta.fallbackUsed,
    retryAttempts: meta.retryAttempts,
    diagnostics: meta.diagnostics,
  };
}

export type PlannedDocketBatch = Array<{ pageNumber: number; payload: PageSlicePayload }>;

export function planDocketExtractionBatches(
  resolvedPayloads: PageSlicePayload[]
): PlannedDocketBatch[] {
  const totalPages = resolvedPayloads.length;
  const pagesPerBatch = totalPages >= 5 ? 2 : 1;
  const batches: PlannedDocketBatch[] = [];
  for (let i = 0; i < totalPages; i += pagesPerBatch) {
    const chunk: PlannedDocketBatch = [];
    for (let j = i; j < Math.min(totalPages, i + pagesPerBatch); j++) {
      chunk.push({ pageNumber: j + 1, payload: resolvedPayloads[j] });
    }
    batches.push(chunk);
  }
  return batches;
}

export async function executeDocketBatchWaves<T>(
  batches: PlannedDocketBatch[],
  runBatch: (batch: PlannedDocketBatch, batchIndex: number) => Promise<T>,
  maxConcurrency: number = MAX_CONCURRENT_OCR_BATCHES
): Promise<T[]> {
  const results: T[] = [];
  const step = Math.max(1, maxConcurrency);
  for (let i = 0; i < batches.length; i += step) {
    const wave = batches.slice(i, i + step);
    const waveRes = await Promise.all(
      wave.map((batch, localIdx) => runBatch(batch, i + localIdx))
    );
    results.push(...waveRes);
  }
  return results;
}

export async function finalizeExtractedDocketBatches(params: {
  batches: PlannedDocketBatch[];
  batchResponses: BatchExtractionResponse[];
  resolvedPayloads: PageSlicePayload[];
  startItemIndex?: number;
  supplierHint?: string;
  visionStartedAt: string;
  visionStartMs: number;
  recoverMissingRows?: (
    recoveryPayloads: Array<{ pageNumber: number; payload: PageSlicePayload; missingNos: number[] }>
  ) => Promise<RawBatchItem[]>;
}): Promise<ExtractedDocketResult> {
  const {
    batches,
    batchResponses,
    resolvedPayloads,
    startItemIndex = 1,
    supplierHint,
    visionStartedAt,
    visionStartMs,
    recoverMissingRows,
  } = params;
  const totalPages = resolvedPayloads.length;
  const isGci = isGciSupplierHint(supplierHint);

  interface VisionPageMeta {
    pageNumber: number;
    explicitDocketNumber: string;
    supplier?: string;
    customerName?: string;
    deliveryDate?: string;
    orderNumber?: string;
    jobNumber?: string;
    carrier?: string;
    palletCount?: number;
    startsNewDocket?: boolean;
    validationWarnings: string[];
    rawItems: RawBatchItem[];
    minRowNo?: number;
    maxRowNo?: number;
    modelUsed?: string;
    fallbackUsed?: boolean;
  }

  const pageMetaMap = new Map<number, VisionPageMeta>();
  for (let p = 1; p <= totalPages; p++) {
    pageMetaMap.set(p, {
      pageNumber: p,
      explicitDocketNumber: '',
      validationWarnings: [],
      rawItems: [],
    });
  }

  let anyPrintedNoColumn = false;
  const modelsUsedSet = new Set<string>();
  let fallbackUsed = false;
  let totalRetries = 0;

  for (let bIdx = 0; bIdx < batchResponses.length; bIdx++) {
    const bRes = batchResponses[bIdx];
    const batchModel = bRes.modelUsed || DEFAULT_PRIMARY_VISION_MODEL;
    const batchFallback = Boolean(bRes.fallbackUsed);
    modelsUsedSet.add(batchModel);
    fallbackUsed = fallbackUsed || batchFallback;
    totalRetries += bRes.retryAttempts || 0;
    if (bRes.hasPrintedNoColumn !== false) {
      anyPrintedNoColumn = true;
    }

    const batchPageNums = batches[bIdx].map((b) => b.pageNumber);
    const defaultPage = batchPageNums[0];
    for (const bpNum of batchPageNums) {
      const m = pageMetaMap.get(bpNum)!;
      m.modelUsed = batchModel;
      m.fallbackUsed = batchFallback;
    }

    for (const ph of bRes.pageHeaders || []) {
      const pNum = mapBatchPageNumber((ph as any).page ?? (ph as any).pageNumber, batchPageNums);
      const meta = pageMetaMap.get(pNum)!;
      const dn = String(ph.docketNumber ?? (ph as any).referenceNumber ?? '').trim();
      const jn = String(ph.jobNumber ?? (ph as any).jobNo ?? (ph as any).job_no ?? '').trim();
      const on = String(ph.orderNumber ?? (ph as any).clientOrderNo ?? (ph as any).client_order_no ?? '').trim();
      if (dn && !meta.explicitDocketNumber) meta.explicitDocketNumber = dn;
      if (ph.supplier && ph.supplier.trim() && !meta.supplier) meta.supplier = ph.supplier.trim();
      if (ph.customerName && ph.customerName.trim() && !meta.customerName) {
        meta.customerName = ph.customerName.trim();
      }
      if (ph.deliveryDate && !meta.deliveryDate) {
        const trimmedDate = ph.deliveryDate.trim();
        if (isGci) {
          const normDate = normalizeGciDispatchDate(trimmedDate);
          if (normDate) meta.deliveryDate = normDate;
        } else if (/^\d{4}-\d{2}-\d{2}$/.test(trimmedDate)) {
          meta.deliveryDate = trimmedDate;
        }
      }
      if (on && !meta.orderNumber) meta.orderNumber = on;
      if (jn && !meta.jobNumber) meta.jobNumber = jn;
      if (ph.carrier && ph.carrier.trim() && !meta.carrier) meta.carrier = ph.carrier.trim();
      if (ph.palletCount && ph.palletCount > 0 && !meta.palletCount) meta.palletCount = ph.palletCount;
      if (ph.startsNewDocket) meta.startsNewDocket = true;
    }

    const firstMeta = pageMetaMap.get(defaultPage)!;
    const otherBatchIds = new Set(
      batchPageNums.slice(1).flatMap((p) => {
        const m = pageMetaMap.get(p);
        return [m?.explicitDocketNumber, m?.jobNumber, m?.orderNumber].filter(Boolean) as string[];
      })
    );
    const canBackfillBatchHeader = batchPageNums.length === 1 || (bRes.pageHeaders || []).length === 0;
    if (
      !firstMeta.explicitDocketNumber &&
      bRes.docketNumber?.trim() &&
      (canBackfillBatchHeader || !otherBatchIds.has(bRes.docketNumber.trim()))
    ) {
      firstMeta.explicitDocketNumber = bRes.docketNumber.trim();
    }
    if (!firstMeta.supplier && bRes.supplier?.trim()) firstMeta.supplier = bRes.supplier.trim();
    if (!firstMeta.customerName && bRes.customerName?.trim()) {
      firstMeta.customerName = bRes.customerName.trim();
    }
    if (!firstMeta.deliveryDate && bRes.deliveryDate) {
      const trimmedDate = bRes.deliveryDate.trim();
      if (isGci) {
        const normDate = normalizeGciDispatchDate(trimmedDate);
        if (normDate) firstMeta.deliveryDate = normDate;
      } else if (/^\d{4}-\d{2}-\d{2}$/.test(trimmedDate)) {
        firstMeta.deliveryDate = trimmedDate;
      }
    }
    if (
      !firstMeta.orderNumber &&
      bRes.orderNumber?.trim() &&
      (canBackfillBatchHeader || !otherBatchIds.has(bRes.orderNumber.trim()))
    ) {
      firstMeta.orderNumber = bRes.orderNumber.trim();
    }
    if (
      !firstMeta.jobNumber &&
      bRes.jobNumber?.trim() &&
      (canBackfillBatchHeader || !otherBatchIds.has(bRes.jobNumber.trim()))
    ) {
      firstMeta.jobNumber = bRes.jobNumber.trim();
    }
    if (!firstMeta.carrier && bRes.carrier?.trim()) firstMeta.carrier = bRes.carrier.trim();
    if (Array.isArray(bRes.validationWarnings) && bRes.validationWarnings.length > 0 && batchPageNums.length === 1) {
      firstMeta.validationWarnings.push(
        ...bRes.validationWarnings.map((w) => String(w || '').trim()).filter(Boolean)
      );
    }

    for (const rawIt of bRes.items || []) {
      const targetPage = mapBatchPageNumber((rawIt as any).page ?? (rawIt as any).pageNumber, batchPageNums);
      const meta = pageMetaMap.get(targetPage)!;
      meta.rawItems.push({ ...rawIt, page: targetPage });
      const nVal = parseInt(parseCleanRowNo(rawIt.no), 10);
      if (!Number.isNaN(nVal) && nVal > 0 && nVal <= 1500) {
        meta.minRowNo = meta.minRowNo === undefined ? nVal : Math.min(meta.minRowNo, nVal);
        meta.maxRowNo = meta.maxRowNo === undefined ? nVal : Math.max(meta.maxRowNo, nVal);
      }
    }
  }

  const configuredPrimary =
    batchResponses.find((b) => b.diagnostics?.configuredPrimaryModel)?.diagnostics
      ?.configuredPrimaryModel || DEFAULT_PRIMARY_VISION_MODEL;
  const allModelsUsed = Array.from(modelsUsedSet);
  const modelUsed =
    allModelsUsed.length === 0
      ? configuredPrimary
      : allModelsUsed.length === 1
      ? allModelsUsed[0]
      : allModelsUsed.find((m) => m !== configuredPrimary) || allModelsUsed[0];

  if (isGci) {
    for (let p = 1; p <= totalPages; p++) {
      const meta = pageMetaMap.get(p)!;
      const resolved = resolveGciPageHeaderFields(
        {
          docketNumber: meta.explicitDocketNumber,
          jobNumber: meta.jobNumber,
          orderNumber: meta.orderNumber,
          deliveryDate: meta.deliveryDate,
          supplier: meta.supplier,
          validationWarnings: meta.validationWarnings,
        },
        {
          selectableText: resolvedPayloads[p - 1]?.pdfSelectableText,
          isContinuationWithoutHeader: p > 1,
        }
      );
      meta.explicitDocketNumber = resolved.docketNumber;
      meta.jobNumber = resolved.jobNumber;
      meta.orderNumber = resolved.orderNumber;
      if (resolved.deliveryDate) meta.deliveryDate = resolved.deliveryDate;
      meta.supplier = 'GCI';
      meta.validationWarnings = resolved.validationWarnings;
    }
  }

  interface VisionSegment {
    docketKey: string;
    explicitDocketNumber: string;
    hasExplicitDocketNumber: boolean;
    supplier: string;
    customerName?: string;
    deliveryDate: string;
    carrier?: string;
    orderNumber?: string;
    jobNumber?: string;
    palletCount: number;
    pageNumbers: number[];
    maxRowSeen: number;
    rawItems: RawBatchItem[];
    validationWarnings: string[];
    separationUncertain: boolean;
    separationReason?: string;
    modelsUsed: Set<string>;
    fallbackUsed: boolean;
  }

  const segments: VisionSegment[] = [];
  const normDocketKey = (s: string) => s.trim().toUpperCase().replace(/\s+/g, '');

  for (let p = 1; p <= totalPages; p++) {
    const meta = pageMetaMap.get(p)!;
    const explicitKey = normDocketKey(meta.explicitDocketNumber);
    const hasExplicit = explicitKey.length > 0;
    const pageModel = meta.modelUsed || modelUsed;
    const pageFallback = Boolean(meta.fallbackUsed);

    if (segments.length === 0) {
      if (isGci && !hasExplicit) {
        const missingKey = `GCI-MISSING-JOB-P${p}-${Math.floor(100 + Math.random() * 900)}`;
        const missingWarnings = Array.from(
          new Set([...meta.validationWarnings, GCI_MISSING_JOB_NO_WARNING])
        );
        segments.push({
          docketKey: missingKey,
          explicitDocketNumber: '',
          hasExplicitDocketNumber: false,
          supplier: 'GCI',
          customerName: meta.customerName,
          deliveryDate: meta.deliveryDate || new Date().toISOString().slice(0, 10),
          carrier: meta.carrier,
          orderNumber: meta.orderNumber,
          jobNumber: undefined,
          palletCount: Math.max(1, meta.palletCount || 1),
          pageNumbers: [p],
          maxRowSeen: meta.maxRowNo || 0,
          rawItems: [...meta.rawItems],
          validationWarnings: missingWarnings,
          separationUncertain: true,
          separationReason: GCI_MISSING_JOB_NO_WARNING,
          modelsUsed: new Set([pageModel]),
          fallbackUsed: pageFallback,
        });
      } else {
        const fallbackDk = `DK-${Math.floor(10000 + Math.random() * 90000)}`;
        segments.push({
          docketKey: hasExplicit ? explicitKey : fallbackDk,
          explicitDocketNumber: meta.explicitDocketNumber || fallbackDk,
          hasExplicitDocketNumber: hasExplicit,
          supplier: meta.supplier || 'Steel Fabrication Supplier',
          customerName: meta.customerName,
          deliveryDate: meta.deliveryDate || new Date().toISOString().slice(0, 10),
          carrier: meta.carrier,
          orderNumber: meta.orderNumber,
          jobNumber: meta.jobNumber,
          palletCount: Math.max(1, meta.palletCount || 1),
          pageNumbers: [p],
          maxRowSeen: meta.maxRowNo || 0,
          rawItems: [...meta.rawItems],
          validationWarnings: [...meta.validationWarnings],
          separationUncertain: !hasExplicit && totalPages > 1,
          separationReason:
            !hasExplicit && totalPages > 1
              ? 'Docket number not detected on page 1 — verify page boundaries.'
              : undefined,
          modelsUsed: new Set([pageModel]),
          fallbackUsed: pageFallback,
        });
      }
      continue;
    }

    if (hasExplicit) {
      const existingSameDocket = segments.find(
        (seg) => seg.hasExplicitDocketNumber && seg.docketKey === explicitKey
      );
      if (existingSameDocket) {
        existingSameDocket.pageNumbers.push(p);
        existingSameDocket.rawItems.push(...meta.rawItems);
        existingSameDocket.validationWarnings.push(...meta.validationWarnings);
        existingSameDocket.maxRowSeen = Math.max(existingSameDocket.maxRowSeen, meta.maxRowNo || 0);
        if (!existingSameDocket.carrier && meta.carrier) existingSameDocket.carrier = meta.carrier;
        if (!existingSameDocket.orderNumber && meta.orderNumber) existingSameDocket.orderNumber = meta.orderNumber;
        if (!existingSameDocket.customerName && meta.customerName) existingSameDocket.customerName = meta.customerName;
        if (!existingSameDocket.jobNumber && meta.jobNumber) existingSameDocket.jobNumber = meta.jobNumber;
        existingSameDocket.palletCount = Math.max(existingSameDocket.palletCount, meta.palletCount || 1);
        existingSameDocket.modelsUsed.add(pageModel);
        existingSameDocket.fallbackUsed = existingSameDocket.fallbackUsed || pageFallback;
      } else {
        segments.push({
          docketKey: explicitKey,
          explicitDocketNumber: meta.explicitDocketNumber,
          hasExplicitDocketNumber: true,
          supplier: meta.supplier || 'Steel Fabrication Supplier',
          customerName: meta.customerName,
          deliveryDate: meta.deliveryDate || new Date().toISOString().slice(0, 10),
          carrier: meta.carrier,
          orderNumber: meta.orderNumber,
          jobNumber: meta.jobNumber,
          palletCount: Math.max(1, meta.palletCount || 1),
          pageNumbers: [p],
          maxRowSeen: meta.maxRowNo || 0,
          rawItems: [...meta.rawItems],
          validationWarnings: [...meta.validationWarnings],
          separationUncertain: false,
          modelsUsed: new Set([pageModel]),
          fallbackUsed: pageFallback,
        });
      }
      continue;
    }

    const prevSeg = segments[segments.length - 1];
    const rowResetDetected =
      meta.minRowNo !== undefined && meta.minRowNo <= 2 && prevSeg.maxRowSeen >= 3;
    const orderChanged =
      Boolean(meta.orderNumber && prevSeg.orderNumber && meta.orderNumber !== prevSeg.orderNumber);
    const shouldSplitUncertain = Boolean(meta.startsNewDocket || rowResetDetected || orderChanged);

    if (shouldSplitUncertain) {
      if (isGci) {
        const missingKey = `GCI-MISSING-JOB-P${p}-${Math.floor(100 + Math.random() * 900)}`;
        const reason = `Page ${p} appears to start a new GCI docket (${
          orderChanged ? 'Client Order No changed' : rowResetDetected ? 'row numbering restarted at 1' : 'new header detected'
        }), but Job No is missing or unreadable. Enter the printed Job No into Docket / Ref # manually (Client Order No was not substituted).`;
        if (!prevSeg.hasExplicitDocketNumber || (!orderChanged && !meta.startsNewDocket)) {
          prevSeg.separationUncertain = true;
          prevSeg.separationReason = prevSeg.separationReason || 'Verify multi-page boundary against adjoining pages.';
        }
        segments.push({
          docketKey: missingKey,
          explicitDocketNumber: '',
          hasExplicitDocketNumber: false,
          supplier: 'GCI',
          customerName: meta.customerName || prevSeg.customerName,
          deliveryDate: meta.deliveryDate || prevSeg.deliveryDate,
          carrier: meta.carrier,
          orderNumber: meta.orderNumber,
          jobNumber: undefined,
          palletCount: Math.max(1, meta.palletCount || 1),
          pageNumbers: [p],
          maxRowSeen: meta.maxRowNo || 0,
          rawItems: [...meta.rawItems],
          validationWarnings: Array.from(new Set([...meta.validationWarnings, GCI_MISSING_JOB_NO_WARNING])),
          separationUncertain: true,
          separationReason: reason,
          modelsUsed: new Set([pageModel]),
          fallbackUsed: pageFallback,
        });
      } else {
        const fallbackDk = `DK-REVIEW-${p}-${Math.floor(100 + Math.random() * 900)}`;
        const reason = `Page ${p} appears to start a new docket (${
          rowResetDetected ? 'row numbering restarted at 1' : orderChanged ? 'order number changed' : 'new header detected'
        }), but no distinct docket number could be read. Please verify and assign the correct docket number.`;
        prevSeg.separationUncertain = true;
        prevSeg.separationReason = prevSeg.separationReason || 'Verify multi-page boundary against adjoining pages.';
        segments.push({
          docketKey: fallbackDk,
          explicitDocketNumber: fallbackDk,
          hasExplicitDocketNumber: false,
          supplier: meta.supplier || prevSeg.supplier,
          customerName: meta.customerName || prevSeg.customerName,
          deliveryDate: meta.deliveryDate || prevSeg.deliveryDate,
          carrier: meta.carrier,
          orderNumber: meta.orderNumber,
          jobNumber: meta.jobNumber,
          palletCount: Math.max(1, meta.palletCount || 1),
          pageNumbers: [p],
          maxRowSeen: meta.maxRowNo || 0,
          rawItems: [...meta.rawItems],
          validationWarnings: [...meta.validationWarnings],
          separationUncertain: true,
          separationReason: reason,
          modelsUsed: new Set([pageModel]),
          fallbackUsed: pageFallback,
        });
      }
    } else {
      prevSeg.pageNumbers.push(p);
      prevSeg.rawItems.push(...meta.rawItems);
      prevSeg.validationWarnings.push(...meta.validationWarnings);
      prevSeg.maxRowSeen = Math.max(prevSeg.maxRowSeen, meta.maxRowNo || 0);
      prevSeg.palletCount = Math.max(prevSeg.palletCount, meta.palletCount || 1);
      prevSeg.modelsUsed.add(pageModel);
      prevSeg.fallbackUsed = prevSeg.fallbackUsed || pageFallback;
    }
  }

  const builtDockets: ExtractedDocketResult[] = [];

  for (const seg of segments) {
    const segByNo = new Map<number, ExtractedDocketItem>();
    const segExcludedNos = new Set<number>();
    const segUnnumbered: ExtractedDocketItem[] = [];
    const segPageMin = new Map<number, number>();
    const segPageMax = new Map<number, number>();
    let segMaxCandidate = 0;

    for (const rawIt of seg.rawItems) {
      if (isGci && isGciExcludedNonPartItem(rawIt.part, rawIt.desc)) {
        const exNo = parseInt(parseCleanRowNo(rawIt.no), 10);
        if (!Number.isNaN(exNo) && exNo > 0) {
          segExcludedNos.add(exNo);
        }
        continue;
      }
      const norm = normalizeRawBatchItem(rawIt, seg.pageNumbers[0]);
      if (!norm) continue;
      if (isGci && isGciExcludedNonPartItem(norm.item.partNumber, norm.item.description)) {
        const exNo = parseInt(norm.cleanNo, 10);
        if (!Number.isNaN(exNo) && exNo > 0) {
          segExcludedNos.add(exNo);
        }
        continue;
      }
      const numNo = parseInt(norm.cleanNo, 10);
      const itemPage = norm.item.pageNumber || seg.pageNumbers[0];

      if (!Number.isNaN(numNo) && numNo > 0 && numNo <= 1500) {
        if (numNo > segMaxCandidate) segMaxCandidate = numNo;
        segPageMin.set(itemPage, Math.min(segPageMin.get(itemPage) ?? numNo, numNo));
        segPageMax.set(itemPage, Math.max(segPageMax.get(itemPage) ?? numNo, numNo));

        const existing = segByNo.get(numNo);
        if (!existing) {
          segByNo.set(numNo, { ...norm.item, itemNumber: String(numNo) });
        } else if (existing.pageNumber === itemPage) {
          const samePartCode =
            existing.partNumber.trim().toUpperCase() === norm.item.partNumber.trim().toUpperCase() ||
            existing.partNumber === 'PART' ||
            norm.item.partNumber === 'PART';
          const sameQty = existing.quantity === norm.item.quantity;
          const descA = existing.description.trim().toUpperCase().slice(0, 24);
          const descB = norm.item.description.trim().toUpperCase().slice(0, 24);
          const compatibleDesc = !descA || !descB || descA === descB;

          if (samePartCode && sameQty && compatibleDesc) {
            segByNo.set(numNo, {
              ...existing,
              partNumber:
                existing.partNumber && existing.partNumber !== 'PART'
                  ? existing.partNumber
                  : norm.item.partNumber,
              description:
                norm.item.description.length > existing.description.length
                  ? norm.item.description
                  : existing.description,
              revision: existing.revision || norm.item.revision,
              material: existing.material || norm.item.material,
              thickness: existing.thickness || norm.item.thickness,
              dimensions: existing.dimensions || norm.item.dimensions,
              weight: existing.weight || norm.item.weight,
              quantity: existing.quantity || norm.item.quantity,
            });
          } else {
            // Distinct line sharing a fallback/repeated row number (e.g. different quantity or part) -> preserve separately
            segUnnumbered.push(norm.item);
          }
        } else {
          segUnnumbered.push(norm.item);
        }
      } else {
        segUnnumbered.push(norm.item);
      }
    }

    if (
      recoverMissingRows &&
      anyPrintedNoColumn &&
      segMaxCandidate > 1 &&
      segMaxCandidate <= 600 &&
      segUnnumbered.length === 0
    ) {
      const missingNos: number[] = [];
      for (let n = 1; n <= segMaxCandidate; n++) {
        if (!segByNo.has(n) && !segExcludedNos.has(n)) missingNos.push(n);
      }
      if (missingNos.length > 0 && missingNos.length <= 60) {
        const missingPerPage = new Map<number, Set<number>>();
        for (const mNo of missingNos) {
          let targetP = seg.pageNumbers[0];
          for (const p of seg.pageNumbers) {
            const pMin = segPageMin.get(p) ?? 1;
            const pMax = segPageMax.get(p) ?? segMaxCandidate;
            if (mNo >= pMin && mNo <= pMax) {
              targetP = p;
              break;
            }
          }
          if (!missingPerPage.has(targetP)) missingPerPage.set(targetP, new Set());
          missingPerPage.get(targetP)!.add(mNo);
        }
        const recoveryPayloads = Array.from(missingPerPage.entries()).map(([pNum, set]) => ({
          pageNumber: pNum,
          payload: resolvedPayloads[pNum - 1],
          missingNos: Array.from(set).sort((a, b) => a - b),
        }));
        const recoveredRaw = await recoverMissingRows(recoveryPayloads);
        for (const r of recoveredRaw) {
          if (isGci && isGciExcludedNonPartItem(r.part, r.desc)) {
            const exNo = parseInt(parseCleanRowNo(r.no), 10);
            if (!Number.isNaN(exNo) && exNo > 0) segExcludedNos.add(exNo);
            continue;
          }
          const norm = normalizeRawBatchItem(r, seg.pageNumbers[0]);
          if (!norm) continue;
          if (isGci && isGciExcludedNonPartItem(norm.item.partNumber, norm.item.description)) {
            const exNo = parseInt(norm.cleanNo, 10);
            if (!Number.isNaN(exNo) && exNo > 0) segExcludedNos.add(exNo);
            continue;
          }
          const numNo = parseInt(norm.cleanNo, 10);
          if (!Number.isNaN(numNo) && numNo > 0 && !segByNo.has(numNo)) {
            segByNo.set(numNo, { ...norm.item, itemNumber: String(numNo) });
          }
        }
      }
    }

    const validItems: ExtractedDocketItem[] = [];
    const sortedNos = Array.from(segByNo.keys()).sort((a, b) => a - b);
    for (const n of sortedNos) {
      validItems.push(segByNo.get(n)!);
    }
    let nextSeq = (sortedNos.length > 0 ? sortedNos[sortedNos.length - 1] : startItemIndex - 1) + 1;
    for (const unnum of segUnnumbered) {
      validItems.push({ ...unnum, itemNumber: String(nextSeq++) });
    }

    const dedupWarnings = Array.from(new Set(seg.validationWarnings.filter(Boolean)));
    const flaggedCount = validItems.filter((it) => it.confidence === 'low').length;
    const segRawText = seg.pageNumbers
      .map((pNum) => resolvedPayloads[pNum - 1]?.pdfSelectableText?.trim())
      .filter(Boolean)
      .join('\n')
      .trim();

    const segModels = Array.from(seg.modelsUsed);
    const segModelUsed =
      segModels.find((m) => m !== configuredPrimary) || segModels[0] || modelUsed;

    builtDockets.push({
      docketNumber: seg.explicitDocketNumber,
      supplier: isGci ? 'GCI' : seg.supplier,
      customerName: seg.customerName,
      deliveryDate: seg.deliveryDate,
      carrier: seg.carrier,
      orderNumber: seg.orderNumber,
      jobNumber: seg.jobNumber,
      palletCount: seg.palletCount,
      items: validItems,
      rawTextSummary: segRawText || undefined,
      confidenceScore:
        validItems.length > 0
          ? seg.separationUncertain || flaggedCount > 0 || (isGci && !seg.hasExplicitDocketNumber)
            ? 80
            : 100
          : 0,
      needsManualReview:
        validItems.length === 0 ||
        seg.separationUncertain ||
        flaggedCount > 0 ||
        (isGci && !seg.hasExplicitDocketNumber),
      separationUncertain: seg.separationUncertain,
      separationReason: seg.separationReason,
      sourcePageNumbers: [...seg.pageNumbers],
      extractionMethod: 'gemini-vision',
      extractionEngineLabel: formatExtractionEngineLabel(segModelUsed, seg.fallbackUsed),
      aiModelUsed: segModelUsed,
      fallbackUsed: seg.fallbackUsed,
      retryAttempts: totalRetries,
      pagesScanned: seg.pageNumbers.length,
      hasPrintedNoColumn: anyPrintedNoColumn,
      firstVisibleRowNo: sortedNos.length > 0 ? sortedNos[0] : undefined,
      lastVisibleRowNo: sortedNos.length > 0 ? sortedNos[sortedNos.length - 1] : undefined,
      excludedRowNumbers:
        segExcludedNos.size > 0 ? Array.from(segExcludedNos).sort((a, b) => a - b) : undefined,
      flaggedRowCount: flaggedCount,
      validationFlags: dedupWarnings.length > 0 ? dedupWarnings : undefined,
      validationWarnings: dedupWarnings.length > 0 ? dedupWarnings : undefined,
    });
  }

  const visionEndMs = Date.now();
  const aggregatedTokenUsage = sumTokenUsageSummaries(
    batchResponses.map((b) => b.diagnostics?.tokenUsage)
  );
  const aggregatedDiagnostics: OcrDiagnosticsSummary = {
    configuredPrimaryModel:
      batchResponses.find((b) => b.diagnostics?.configuredPrimaryModel)?.diagnostics
        ?.configuredPrimaryModel || DEFAULT_PRIMARY_VISION_MODEL,
    model: modelUsed,
    fallbackUsed,
    requestStartedAt: visionStartedAt,
    requestCompletedAt: new Date(visionEndMs).toISOString(),
    durationMs: Math.max(1, visionEndMs - visionStartMs),
    statusCode: 200,
    imageCount: batchResponses.reduce((sum, b) => sum + (b.diagnostics?.imageCount || 0), 0),
    approxPayloadBytes: batchResponses.reduce(
      (sum, b) => sum + (b.diagnostics?.approxPayloadBytes || 0),
      0
    ),
    ...(aggregatedTokenUsage ? { tokenUsage: aggregatedTokenUsage } : {}),
    attempts: batchResponses.flatMap((b) => b.diagnostics?.attempts || []),
  };

  const primary = builtDockets[0] || {
    docketNumber: isGci ? '' : `DK-${Math.floor(10000 + Math.random() * 90000)}`,
    supplier: isGci ? 'GCI' : 'Steel Fabrication Supplier',
    deliveryDate: new Date().toISOString().slice(0, 10),
    palletCount: 1,
    items: [],
    confidenceScore: 0,
    needsManualReview: true,
    extractionMethod: 'gemini-vision' as const,
    extractionEngineLabel: formatExtractionEngineLabel(modelUsed, fallbackUsed),
    aiModelUsed: modelUsed,
    fallbackUsed,
    retryAttempts: totalRetries,
    pagesScanned: totalPages,
  };

  return {
    ...primary,
    aiModelUsed: modelUsed,
    fallbackUsed,
    extractionEngineLabel: formatExtractionEngineLabel(modelUsed, fallbackUsed),
    pagesScanned: totalPages,
    processingTimeMs: aggregatedDiagnostics.durationMs,
    ocrDiagnostics: aggregatedDiagnostics,
    separatedDockets: builtDockets,
  };
}

/**
 * Generates raw JSON extraction for a batch of pages using Express/Node @google/genai SDK.
 */
async function extractPageBatchInOneCall(
  ai: any,
  Type: any,
  ThinkingLevel: any,
  batchPages: PlannedDocketBatch,
  totalPages: number,
  supplierHint?: string,
  requestTimeoutMs: number = GEMINI_REQUEST_TIMEOUT_MS
): Promise<BatchExtractionResponse> {
  const parts: any[] = [];
  const pageDescriptions: string[] = [];

  for (const bp of batchPages) {
    const desc = appendPagePayloadParts(parts, bp.pageNumber, bp.payload);
    pageDescriptions.push(desc);
  }

  const systemInstruction = DOCKET_EXTRACTION_SYSTEM_INSTRUCTION;

  const promptText = buildDocketExtractionPrompt(
    pageDescriptions,
    batchPages.map((b) => b.pageNumber),
    totalPages,
    supplierHint
  );

  const responseSchema = {
    type: Type.OBJECT,
    properties: {
      docketNumber: {
        type: Type.STRING,
        description: 'Primary Docket / Delivery Note / Ref # (for GCI dockets, MUST be the printed Job No, NEVER Client Order No).',
      },
      supplier: { type: Type.STRING },
      customerName: { type: Type.STRING },
      deliveryDate: { type: Type.STRING, description: 'Delivery/Despatch Date formatted YYYY-MM-DD when visible.' },
      orderNumber: { type: Type.STRING, description: 'Customer PO / Client Order No (separate from Job No / Docket #).' },
      jobNumber: { type: Type.STRING, description: 'Printed Job No / Work Order # (for GCI dockets, exact Job No value e.g. 194322).' },
      carrier: { type: Type.STRING },
      palletCount: { type: Type.INTEGER },
      validationWarnings: { type: Type.ARRAY, items: { type: Type.STRING } },
      pageHeaders: {
        type: Type.ARRAY,
        description: 'Per-page docket header metadata used to keep multi-page dockets together and separate distinct dockets.',
        items: {
          type: Type.OBJECT,
          properties: {
            page: { type: Type.INTEGER, description: 'PDF page number requested in prompt.' },
            docketNumber: { type: Type.STRING, description: 'Printed Docket No (or printed Job No for GCI dockets).' },
            supplier: { type: Type.STRING },
            customerName: { type: Type.STRING },
            deliveryDate: { type: Type.STRING },
            orderNumber: { type: Type.STRING, description: 'Customer PO / Client Order No on this page.' },
            jobNumber: { type: Type.STRING, description: 'Printed Job No on this page.' },
            carrier: { type: Type.STRING },
            palletCount: { type: Type.INTEGER },
            startsNewDocket: { type: Type.BOOLEAN },
          },
          required: ['page'],
        },
      },
      hasPrintedNoColumn: {
        type: Type.BOOLEAN,
        description: 'True if the table has a printed No / Item / Pos / Line number column.',
      },
      firstVisibleRowNo: {
        type: Type.STRING,
        description: 'The printed "No" of the first visible part row in this batch, or "" if none.',
      },
      lastVisibleRowNo: {
        type: Type.STRING,
        description: 'The printed "No" of the last visible part row at the bottom of this batch, or "" if none.',
      },
      items: {
        type: Type.ARRAY,
        description: 'Every physical part row literally visible in the image(s). Empty array [] if no part rows are visible.',
        items: {
          type: Type.OBJECT,
          properties: {
            page: { type: Type.INTEGER, description: 'Page number.' },
            no: { type: Type.STRING, description: 'Exact printed row "No".' },
            part: { type: Type.STRING, description: 'Part Number, Drawing No, or Part Name.' },
            desc: { type: Type.STRING, description: 'Full part description.' },
            rev: { type: Type.STRING, description: 'Part revision if present.' },
            mat: { type: Type.STRING },
            thk: { type: Type.STRING },
            dim: { type: Type.STRING },
            wt: { type: Type.STRING },
            unit: { type: Type.STRING, description: 'Unit of measurement (e.g. EA, PCS, SET).' },
            qty: { type: Type.NUMBER, description: 'Quantity of this part (never price).' },
            originalText: { type: Type.STRING, description: 'Raw row text snippet if uncertain.' },
            confidence: { type: Type.STRING, description: 'high, medium, or low.' },
            validationWarnings: { type: Type.ARRAY, items: { type: Type.STRING } },
          },
          required: ['no', 'part', 'desc', 'qty'],
          propertyOrdering: [
            'page',
            'no',
            'part',
            'desc',
            'rev',
            'mat',
            'thk',
            'dim',
            'wt',
            'unit',
            'qty',
            'originalText',
            'confidence',
            'validationWarnings',
          ],
        },
      },
    },
    required: ['items'],
    propertyOrdering: [
      'docketNumber',
      'supplier',
      'customerName',
      'deliveryDate',
      'orderNumber',
      'jobNumber',
      'carrier',
      'palletCount',
      'validationWarnings',
      'pageHeaders',
      'hasPrintedNoColumn',
      'firstVisibleRowNo',
      'lastVisibleRowNo',
      'items',
    ],
  };

  parts.push({ text: promptText });

  const { parsed, modelUsed, fallbackUsed, retryAttempts, diagnostics } =
    await generateWithRetryAndFallback(
      ai,
      ThinkingLevel,
      parts,
      systemInstruction,
      responseSchema,
      'batch',
      undefined,
      INITIAL_BACKOFF_MS,
      requestTimeoutMs
    );

  return normalizeParsedBatchPayload(parsed, {
    modelUsed,
    fallbackUsed,
    retryAttempts,
    diagnostics,
  });
}

/**
 * Single-Call Global Missing Row Recovery
 */
async function recoverMissingRowsBatch(
  ai: any,
  Type: any,
  ThinkingLevel: any,
  pagesToRecover: Array<{ pageNumber: number; payload: PageSlicePayload; missingNos: number[] }>
): Promise<RawBatchItem[]> {
  if (pagesToRecover.length === 0) return [];

  const parts: any[] = [];
  const instructionsPerPage: string[] = [];

  for (const entry of pagesToRecover) {
    const pNum = entry.pageNumber;
    const payload = entry.payload;
    if (payload.upperDataUrl && payload.lowerDataUrl) {
      const up = parseDataUrl(payload.upperDataUrl);
      const low = parseDataUrl(payload.lowerDataUrl);
      parts.push({ inlineData: { mimeType: up.mimeType, data: up.base64Data } });
      parts.push({ inlineData: { mimeType: low.mimeType, data: low.base64Data } });
    } else {
      const full = parseDataUrl(payload.fullDataUrl);
      parts.push({ inlineData: { mimeType: full.mimeType, data: full.base64Data } });
    }
    instructionsPerPage.push(
      `- On Page ${pNum}: find and extract rows with printed "No" = [ ${entry.missingNos.join(', ')} ]`
    );
  }

  const systemInstruction = `You are a precision industrial docket row recovery engine. Locate the exact requested row "No" numbers in the provided page images and transcribe them accurately.`;

  const promptText = `TARGETED MISSING ROW RECOVERY:
During the initial pass, the following row numbers in the "No" / "Item" / "Pos" / "Line" column were missed:
${instructionsPerPage.join('\n')}

Scan the provided page images carefully, locate EVERY row whose printed "No" matches one of the numbers listed above, and return its exact details in 'items'.
STRICT RULE: Only return rows that are actually visible in the images.
Return ONLY a valid raw JSON object (no markdown fences): { "items": [{ "page": 1, "no": "", "part": "", "desc": "", "rev": "", "mat": "", "thk": "", "dim": "", "wt": "", "qty": 1 }] }`;

  const responseSchema = {
    type: Type.OBJECT,
    properties: {
      items: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            page: { type: Type.INTEGER },
            no: { type: Type.STRING, description: 'Exact printed row "No" from the missing list.' },
            part: { type: Type.STRING, description: 'Part Number, Drawing No, or Part Name.' },
            desc: { type: Type.STRING, description: 'Full part description.' },
            rev: { type: Type.STRING },
            mat: { type: Type.STRING },
            thk: { type: Type.STRING },
            dim: { type: Type.STRING },
            wt: { type: Type.STRING },
            qty: { type: Type.NUMBER },
          },
          required: ['no', 'part', 'desc', 'qty'],
          propertyOrdering: ['page', 'no', 'part', 'desc', 'rev', 'mat', 'thk', 'dim', 'wt', 'qty'],
        },
      },
    },
    required: ['items'],
  };

  parts.push({ text: promptText });

  try {
    const { parsed } = await generateWithRetryAndFallback(
      ai,
      ThinkingLevel,
      parts,
      systemInstruction,
      responseSchema,
      'recovery'
    );
    return Array.isArray(parsed.items) ? parsed.items : [];
  } catch {
    return [];
  }
}

/**
 * Converts a RawBatchItem into a normalized ExtractedDocketItem.
 */
export function normalizeRawBatchItem(
  it: RawBatchItem,
  defaultPageNumber: number
): { cleanNo: string; item: ExtractedDocketItem } | null {
  let pn = String(it.part || '').replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
  const desc = String(it.desc || '').replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!pn && !desc) return null;

  // Exclude non-item commercial, tax, contact, ABN, and header/footer lines
  if (
    /^(?:subtotal|sub-total|total|gst|tax|freight|delivery\s*charge|cartage|balance\s*due|amount\s*due|discount|abn|acn|phone|ph:|fax|email|web|bsb|account|page\s*\d+\s*of\s*\d+)$/i.test(
      pn
    ) ||
    /^(?:subtotal|sub-total|gst\s*10%?|total\s*incl|total\s*excl|amount\s*due|balance\s*due|freight\s*charge|bank\s*details|remittance\s*advice|terms\s*and\s*conditions)$/i.test(
      desc
    ) ||
    /^(?:0[2378]\s*\d{4}\s*\d{4}|\(\s*0[2378]\s*\)\s*\d{4}\s*\d{4}|\+61\s*\d[\s\d]{7,10})$/.test(pn) ||
    /^(?:ABN|ACN)\s*[:#]?\s*[\d\s]{9,14}$/i.test(pn)
  ) {
    return null;
  }

  let cleanNo = parseCleanRowNo(it.no);

  if ((/^\d{1,4}$/.test(pn) && parseCleanRowNo(pn) === cleanNo && desc.length > 0) || !pn) {
    const codeFromDesc = desc.match(/^([A-Z0-9][A-Z0-9\-_./]{2,22})(?:\s+[-–:]\s+|\s+)(.+)$/i);
    if (codeFromDesc && /\d/.test(codeFromDesc[1])) {
      pn = codeFromDesc[1].trim();
    } else {
      pn = desc.slice(0, 32).trim();
    }
  }

  if (!cleanNo) {
    const pnDashMatch = pn.match(/^(\d{4,10})\s*[-–—]\s*0*(\d{1,4})$/);
    if (pnDashMatch) {
      cleanNo = pnDashMatch[2];
    }
  }

  const rawQty = Number(it.qty);
  const cleanQty =
    !Number.isNaN(rawQty) && rawQty >= 1 && rawQty <= 99999 ? Math.round(rawQty) : 1;

  const cleanPn = String(pn || desc.slice(0, 28) || 'PART')
    .trim()
    .toUpperCase();

  const resolvedPage =
    typeof it.page === 'number' && it.page >= 1 ? it.page : defaultPageNumber;

  const cleanRev = it.rev && String(it.rev).trim() ? String(it.rev).trim() : undefined;
  const cleanMat = it.mat && String(it.mat).trim() ? String(it.mat).trim() : undefined;
  const cleanThk = it.thk && String(it.thk).trim() ? String(it.thk).trim() : undefined;
  const cleanUnit = it.unit && String(it.unit).trim() ? String(it.unit).trim().toUpperCase() : undefined;
  const rawWarnings = Array.isArray(it.validationWarnings)
    ? it.validationWarnings.map((w) => String(w || '').trim()).filter(Boolean)
    : [];
  const rawConf = String(it.confidence || '').toLowerCase();
  const confidence: 'high' | 'medium' | 'low' =
    rawConf === 'low' ? 'low' : rawConf === 'medium' ? 'medium' : 'high';

  return {
    cleanNo,
    item: {
      partNumber: cleanPn,
      itemNumber: cleanNo,
      description: String(desc || cleanPn).trim(),
      revision: cleanRev,
      material: cleanMat,
      thickness: cleanThk,
      dimensions: it.dim && String(it.dim).trim() ? String(it.dim).trim() : undefined,
      weight: it.wt && String(it.wt).trim() ? String(it.wt).trim() : undefined,
      quantity: cleanQty,
      unit: cleanUnit,
      palletNumber: 'Pallet 1',
      pageNumber: resolvedPage,
      originalText: it.originalText && String(it.originalText).trim() ? String(it.originalText).trim() : undefined,
      confidence,
      validationFlags: rawWarnings.length > 0 ? rawWarnings : undefined,
      validationWarnings: rawWarnings.length > 0 ? rawWarnings : undefined,
      originalOcrValues: {
        partNumber: cleanPn,
        itemNumber: cleanNo,
        description: String(desc || cleanPn).trim(),
        revision: cleanRev,
        quantity: cleanQty,
        material: cleanMat,
        thickness: cleanThk,
      },
    },
  };
}

/**
 * Extracts all individual parts across 1 or more pages using Gemini AI Vision
 * with exponential backoff, jitter, and configurable model failover.
 */
export function resolveServerGeminiApiKey(overrideApiKey?: string): string {
  const raw =
    overrideApiKey ||
    process.env.GEMINI_API_KEY ||
    process.env.GOOGLE_API_KEY ||
    process.env.API_KEY ||
    '';
  return String(raw).trim().replace(/^["']|["']$/g, '');
}

export async function extractDocketWithGeminiVision(
  base64Images: string[],
  startItemIndex: number = 1,
  pageSlices?: PageSlicePayload[],
  overrideApiKey?: string,
  supplierHint?: string
): Promise<ExtractedDocketResult> {
  const apiKey = resolveServerGeminiApiKey(overrideApiKey);
  if (!apiKey) {
    throw new Error(
      'Gemini AI API key is not configured on the server. Please set GEMINI_API_KEY in your server environment settings.'
    );
  }

  const { GoogleGenAI, Type, ThinkingLevel } = await import('@google/genai');

  const visionStartMs = Date.now();
  const visionStartedAt = new Date(visionStartMs).toISOString();

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
      timeout: 100000,
    },
  });

  const resolvedPayloads: PageSlicePayload[] =
    Array.isArray(pageSlices) && pageSlices.length > 0
      ? pageSlices
      : base64Images.map((img) => ({ fullDataUrl: img }));

  const totalPages = resolvedPayloads.length;
  const batches = planDocketExtractionBatches(resolvedPayloads);
  const batchTimeoutMs =
    batches[0]?.length > 1 || totalPages > 1
      ? GEMINI_MULTI_PAGE_REQUEST_TIMEOUT_MS
      : GEMINI_REQUEST_TIMEOUT_MS;

  const batchResponses = await executeDocketBatchWaves(batches, (b) =>
    extractPageBatchInOneCall(ai, Type, ThinkingLevel, b, totalPages, supplierHint, batchTimeoutMs)
  );

  return finalizeExtractedDocketBatches({
    batches,
    batchResponses,
    resolvedPayloads,
    startItemIndex,
    supplierHint,
    visionStartedAt,
    visionStartMs,
    recoverMissingRows: async (recoveryPayloads) => {
      const recoveredAll: RawBatchItem[] = [];
      for (let i = 0; i < recoveryPayloads.length; i += MAX_CONCURRENT_OCR_BATCHES) {
        const chunk = recoveryPayloads.slice(i, i + MAX_CONCURRENT_OCR_BATCHES);
        const recovered = await recoverMissingRowsBatch(ai, Type, ThinkingLevel, chunk);
        recoveredAll.push(...recovered);
      }
      return recoveredAll;
    },
  });
}

/**
 * Dedicated endpoint helper to recover specific missing "No" rows
 * from a page's high-resolution slices.
 */
export async function recoverMissingDocketItems(
  slicePayload: PageSlicePayload,
  pageNumber: number,
  missingNos: number[],
  overrideApiKey?: string
): Promise<ExtractedDocketItem[]> {
  const apiKey = resolveServerGeminiApiKey(overrideApiKey);
  if (!apiKey || !Array.isArray(missingNos) || missingNos.length === 0) {
    return [];
  }

  const { GoogleGenAI, Type, ThinkingLevel } = await import('@google/genai');
  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
      timeout: GEMINI_REQUEST_TIMEOUT_MS,
    },
  });

  const rawRecovered = await recoverMissingRowsBatch(ai, Type, ThinkingLevel, [
    { pageNumber, payload: slicePayload, missingNos },
  ]);

  const valid: ExtractedDocketItem[] = [];
  for (const r of rawRecovered) {
    const norm = normalizeRawBatchItem(r, pageNumber);
    if (!norm) continue;
    const numNo = parseInt(norm.cleanNo, 10);
    if (!Number.isNaN(numNo) && numNo > 0) {
      valid.push({
        ...norm.item,
        itemNumber: String(numNo),
        pageNumber,
      });
    }
  }
  return valid;
}

/**
 * Reads a barcode, QR code, Part Number, Description, Quantity, or full pallet label text
 * from a single part/pallet label photo using Gemini AI Vision.
 */
export async function extractPartCodeWithGeminiVision(
  imageDataUrl: string,
  knownParts?: Array<{ partNumber: string; itemNumber: string; description?: string }>
): Promise<{
  detectedCode: string;
  partNumber: string | null;
  description: string | null;
  quantity: number | null;
  unit: string | null;
  rawText: string;
  confidence: string;
}> {
  const apiKey = resolveServerGeminiApiKey();
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }

  const { GoogleGenAI, Type, ThinkingLevel } = await import('@google/genai');

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
      timeout: 15000,
    },
  });

  const { mimeType, base64Data } = parseDataUrl(imageDataUrl);

  const knownContext =
    Array.isArray(knownParts) && knownParts.length > 0
      ? `\nActive Docket Expected Parts (cross-reference Client Part Code, Part Description, or docket "######-<No>" code):\n${knownParts
          .slice(0, 120)
          .map((p) => `- Docket No: ${p.itemNumber} | Client Part Code: ${p.partNumber} | Part Description: ${p.description || ''}`)
          .join('\n')}`
      : '';

  const promptText = `Examine this industrial part or pallet label photograph and transcribe the literal label details.${knownContext}
Rules:
1. Preserve printed Part Numbers, barcode values (e.g. "482910-3"), or QR text exactly as printed without guessing blurred digits.
2. Extract and return ONLY a valid raw JSON object (no markdown fences):
   {
     "detectedCode": "primary barcode value, QR text, or Part Number (or \\"\\" if unreadable)",
     "partNumber": "printed Part Number / Drawing No (or \\"\\" if none visible)",
     "description": "part description line if printed (or \\"\\")",
     "quantity": 0,
     "unit": "unit like EA, PCS, SET if shown",
     "rawText": "literal multi-line text visible on the label",
     "confidence": "high"
   }`;

  const responseSchema = {
    type: Type.OBJECT,
    properties: {
      detectedCode: { type: Type.STRING },
      partNumber: { type: Type.STRING },
      description: { type: Type.STRING },
      quantity: { type: Type.NUMBER },
      unit: { type: Type.STRING },
      rawText: { type: Type.STRING },
      confidence: { type: Type.STRING },
    },
    required: ['detectedCode', 'rawText', 'confidence'],
  };

  const { parsed } = await generateWithRetryAndFallback(
    ai,
    ThinkingLevel,
    [
      { inlineData: { mimeType, data: base64Data } },
      { text: promptText },
    ],
    'Read the barcode, part code, description, quantity, and literal text from the industrial part/pallet label image without fabricating values.',
    responseSchema,
    'label'
  );

  const detectedCode = String(parsed.detectedCode || parsed.partNumber || '').trim();
  const partNumber = parsed.partNumber && String(parsed.partNumber).trim() ? String(parsed.partNumber).trim().toUpperCase() : (detectedCode || null);
  const rawQty = Number(parsed.quantity);
  const quantity = !Number.isNaN(rawQty) && rawQty > 0 && rawQty <= 99999 ? Math.round(rawQty) : null;

  return {
    detectedCode,
    partNumber,
    description: parsed.description && String(parsed.description).trim() ? String(parsed.description).trim() : null,
    quantity,
    unit: parsed.unit && String(parsed.unit).trim() ? String(parsed.unit).trim().toUpperCase() : null,
    rawText: String(parsed.rawText || '').trim(),
    confidence: String(parsed.confidence || 'high').toLowerCase(),
  };
}

export interface CloudflareRestLogCallback {
  (level: 'info' | 'warn' | 'error', event: string, meta?: Record<string, unknown>): void;
}

async function callGeminiRestSingleAttemptShared(
  apiKey: string,
  model: string,
  systemInstruction: string,
  parts: Array<Record<string, unknown>>,
  responseSchema: Record<string, unknown>,
  timeoutMs: number = GEMINI_REQUEST_TIMEOUT_MS
): Promise<{ text: string; statusCode: number; tokenUsage?: TokenUsageSummary }> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;

  const generationConfig: Record<string, unknown> = {};
  if (model.includes('gemini-4-hydrogen')) {
    generationConfig.thinkingConfig = { thinkingLevel: 'LOW' };
  }
  void responseSchema;

  const requestBody = {
    systemInstruction: {
      parts: [{ text: systemInstruction }],
    },
    contents: [{ parts }],
    generationConfig,
  };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let response: Response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(requestBody),
      signal: controller.signal,
    });
  } catch (fetchErr: any) {
    clearTimeout(timer);
    if (controller.signal.aborted || fetchErr?.name === 'AbortError') {
      const timeoutErr: any = new Error(
        `Gemini API request to ${model} timed out after ${Math.round(timeoutMs / 1000)}s (HTTP 504).`
      );
      timeoutErr.status = 504;
      timeoutErr.code = 'GEMINI_TIMEOUT';
      timeoutErr.isTimeout = true;
      throw timeoutErr;
    }
    throw fetchErr;
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    const errText = await response.text();
    const err: any = new Error(`Gemini API error (${response.status}): ${errText.slice(0, 260)}`);
    err.status = response.status;
    throw err;
  }

  const result: any = await response.json();
  const text = extractNonThoughtTextFromGeminiResult(result);
  if (!text) {
    const emptyErr: any = new Error(
      'Malformed OCR response: Empty response received from Gemini AI model.'
    );
    emptyErr.status = response.status || 502;
    throw emptyErr;
  }
  const tokenUsage = extractTokenUsageFromGeminiResponse(result);
  return { text, statusCode: response.status || 200, ...(tokenUsage ? { tokenUsage } : {}) };
}

export async function executeGeminiRestWithRetryAndFallback(params: {
  apiKey: string;
  primaryModel: string;
  fallbackModels: string[];
  cooldownMap: Map<string, number>;
  modelCooldownMs?: number;
  transientCooldownMs?: number;
  systemInstruction: string;
  parts: Array<Record<string, unknown>>;
  responseSchema: Record<string, unknown>;
  mode?: 'batch' | 'recovery' | 'label';
  timeoutMs?: number;
  maxTotalBudgetMs?: number;
  requestDeadlineMs?: number;
  minViableFallbackTimeoutMs?: number;
  baseBackoffMs?: number;
  onLog?: CloudflareRestLogCallback;
}): Promise<{
  parsed: any;
  modelUsed: string;
  fallbackUsed: boolean;
  retryAttempts: number;
  diagnostics: OcrDiagnosticsSummary;
}> {
  const {
    apiKey,
    primaryModel,
    fallbackModels,
    cooldownMap,
    modelCooldownMs = 5 * 60 * 1000,
    transientCooldownMs = 60 * 1000,
    systemInstruction,
    parts,
    responseSchema,
    mode = 'batch',
    timeoutMs = GEMINI_REQUEST_TIMEOUT_MS,
    maxTotalBudgetMs = GEMINI_MULTI_PAGE_REQUEST_TIMEOUT_MS,
    requestDeadlineMs,
    minViableFallbackTimeoutMs = MIN_VIABLE_FALLBACK_TIMEOUT_MS,
    baseBackoffMs = INITIAL_BACKOFF_MS,
    onLog,
  } = params;

  const allConfiguredModels = [primaryModel, ...fallbackModels];
  const nowMs = Date.now();
  const { imageCount, approxPayloadBytes } = summarizePartsForDiagnostics(parts);
  const overallStartMs = Date.now();
  const overallStartedAt = new Date(overallStartMs).toISOString();
  const effectiveDeadlineMs = requestDeadlineMs ?? overallStartMs + maxTotalBudgetMs;
  const attemptDiagnostics: OcrAttemptDiagnostics[] = [];

  const candidateModels = [
    ...allConfiguredModels.filter((m) => (cooldownMap.get(m) || 0) <= nowMs),
    ...allConfiguredModels.filter((m) => (cooldownMap.get(m) || 0) > nowMs),
  ];

  let totalRetryAttempts = 0;
  let lastError: any = null;
  let lastClassification: ReturnType<typeof classifyGeminiError> | null = null;
  let skippedFallbackReason: string | undefined;

  for (let mIdx = 0; mIdx < candidateModels.length; mIdx++) {
    const model = candidateModels[mIdx];
    const isFallback = model !== primaryModel;
    const maxRetries = MAX_AUTOMATIC_RETRIES;

    const remainingBeforeModelMs = effectiveDeadlineMs - Date.now();
    const minRequiredForModelMs = isFallback
      ? Math.min(timeoutMs, minViableFallbackTimeoutMs)
      : Math.min(timeoutMs, 4000);

    if (remainingBeforeModelMs < minRequiredForModelMs) {
      if (isFallback) {
        skippedFallbackReason = `Fallback to ${model} was not started because only ${Math.max(
          0,
          Math.round(remainingBeforeModelMs / 1000)
        )}s remained (minimum ${Math.round(minRequiredForModelMs / 1000)}s required).`;
        onLog?.('warn', 'fallback_skipped_insufficient_budget', {
          configuredPrimaryModel: primaryModel,
          model,
          remainingMs: remainingBeforeModelMs,
          minRequiredMs: minRequiredForModelMs,
          imageCount,
          approxPayloadBytes,
        });
      }
      break;
    }

    onLog?.('info', isFallback ? 'model_fallback_selected' : 'model_selected', {
      configuredPrimaryModel: primaryModel,
      model,
      isFallback,
      mode,
      imageCount,
      approxPayloadBytes,
    });

    for (let retry = 0; retry <= maxRetries; retry++) {
      const remainingBudgetMs = effectiveDeadlineMs - Date.now();
      const minRequiredForAttemptMs =
        isFallback || retry > 0
          ? Math.min(timeoutMs, minViableFallbackTimeoutMs)
          : Math.min(timeoutMs, 4000);
      if (remainingBudgetMs < minRequiredForAttemptMs) {
        if (isFallback && !skippedFallbackReason) {
          skippedFallbackReason = `Fallback to ${model} stopped because only ${Math.max(
            0,
            Math.round(remainingBudgetMs / 1000)
          )}s remained (minimum ${Math.round(minRequiredForAttemptMs / 1000)}s required).`;
        }
        break;
      }

      const attemptTimeoutMs = Math.min(timeoutMs, remainingBudgetMs);
      const attemptStartMs = Date.now();
      const requestStartedAt = new Date(attemptStartMs).toISOString();

      try {
        const { text: rawJsonText, statusCode, tokenUsage } =
          await callGeminiRestSingleAttemptShared(
            apiKey,
            model,
            systemInstruction,
            parts,
            responseSchema,
            attemptTimeoutMs
          );
        const parsed = validateAndParseOcrJsonResponse(rawJsonText, mode);
        const attemptEndMs = Date.now();
        const requestCompletedAt = new Date(attemptEndMs).toISOString();
        const durationMs = Math.max(1, attemptEndMs - attemptStartMs);

        attemptDiagnostics.push({
          model,
          attempt: retry + 1,
          requestStartedAt,
          requestCompletedAt,
          durationMs,
          statusCode,
          imageCount,
          approxPayloadBytes,
          ...(tokenUsage ? { tokenUsage } : {}),
        });

        onLog?.('info', 'extraction_succeeded', {
          configuredPrimaryModel: primaryModel,
          model,
          isFallback,
          fallbackUsed: isFallback,
          retryAttempts: totalRetryAttempts,
          requestStartedAt,
          requestCompletedAt,
          durationMs,
          statusCode,
          imageCount,
          approxPayloadBytes,
          ...(tokenUsage ? { tokenUsage } : {}),
          itemsExtracted: Array.isArray(parsed?.items) ? parsed.items.length : 1,
        });

        const diagnostics: OcrDiagnosticsSummary = {
          configuredPrimaryModel: primaryModel,
          model,
          fallbackUsed: isFallback,
          requestStartedAt: overallStartedAt,
          requestCompletedAt,
          durationMs: Math.max(1, attemptEndMs - overallStartMs),
          statusCode,
          imageCount,
          approxPayloadBytes,
          ...(tokenUsage ? { tokenUsage } : {}),
          attempts: attemptDiagnostics,
        };

        return {
          parsed,
          modelUsed: model,
          fallbackUsed: isFallback,
          retryAttempts: totalRetryAttempts,
          diagnostics,
        };
      } catch (err: any) {
        const attemptEndMs = Date.now();
        const requestCompletedAt = new Date(attemptEndMs).toISOString();
        const durationMs = Math.max(1, attemptEndMs - attemptStartMs);
        lastError = err;
        const classification = classifyGeminiError(err);
        lastClassification = classification;
        const msg = String(err?.message || '');
        const isValidationFailure = /Malformed|Incomplete OCR|Invalid OCR item/i.test(msg);

        attemptDiagnostics.push({
          model,
          attempt: retry + 1,
          requestStartedAt,
          requestCompletedAt,
          durationMs,
          statusCode: classification.statusCode,
          errorCode: classification.errorCode,
          timedOut: classification.isTimeout,
          providerErrorMessage: classification.cleanMessage,
          imageCount,
          approxPayloadBytes,
        });

        onLog?.('warn', 'extraction_attempt_failed', {
          configuredPrimaryModel: primaryModel,
          model,
          isFallback,
          attempt: retry + 1,
          maxAttempts: maxRetries + 1,
          requestStartedAt,
          requestCompletedAt,
          durationMs,
          statusCode: classification.statusCode,
          errorCode: classification.errorCode,
          timedOut: classification.isTimeout,
          providerErrorMessage: classification.cleanMessage,
          imageCount,
          approxPayloadBytes,
          isRetryable: classification.isRetryableAvailabilityError || isValidationFailure,
          reason: classification.cleanMessage,
        });

        if (!isValidationFailure && (classification.isAuthError || classification.statusCode === 400)) {
          const permErr: any = new Error(classification.cleanMessage);
          permErr.status = classification.statusCode;
          permErr.code = classification.errorCode;
          permErr.retryable = false;
          permErr.diagnostics = {
            configuredPrimaryModel: primaryModel,
            model,
            fallbackUsed: attemptDiagnostics.some((a) => a.model !== primaryModel),
            requestStartedAt: overallStartedAt,
            requestCompletedAt,
            durationMs: Math.max(1, attemptEndMs - overallStartMs),
            statusCode: classification.statusCode,
            providerErrorMessage: buildExhaustedOcrErrorMessage(attemptDiagnostics),
            imageCount,
            approxPayloadBytes,
            attempts: attemptDiagnostics,
          } satisfies OcrDiagnosticsSummary;
          throw permErr;
        }

        if (
          !isValidationFailure &&
          (classification.isInvalidModel ||
            classification.isModelDailyQuotaExhausted ||
            classification.isTimeout)
        ) {
          if (
            isFallback ||
            classification.isInvalidModel ||
            classification.isModelDailyQuotaExhausted
          ) {
            cooldownMap.set(
              model,
              Date.now() + (classification.isTimeout ? transientCooldownMs : modelCooldownMs)
            );
          }
          onLog?.('info', 'model_fast_failover', {
            failedModel: model,
            nextModel: candidateModels[mIdx + 1] || 'none',
            statusCode: classification.statusCode,
            errorCode: classification.errorCode,
          });
          break;
        }

        if ((classification.isRetryableAvailabilityError || isValidationFailure) && retry < maxRetries) {
          const waitMs = computeExponentialBackoffWithJitter(retry + 1, baseBackoffMs);
          const remainingAfterWaitMs = effectiveDeadlineMs - Date.now() - waitMs;
          if (remainingAfterWaitMs < Math.min(timeoutMs, minViableFallbackTimeoutMs)) {
            if (isFallback && (classification.isHighDemand503 || classification.isRateLimit)) {
              cooldownMap.set(model, Date.now() + transientCooldownMs);
            }
            break;
          }
          totalRetryAttempts++;
          onLog?.('info', 'retrying_after_backoff', {
            model,
            retryAttempt: retry + 1,
            maxRetries,
            waitMs,
            statusCode: classification.statusCode,
          });
          await sleep(waitMs);
          continue;
        }

        if (isFallback && (classification.isHighDemand503 || classification.isRateLimit)) {
          cooldownMap.set(model, Date.now() + transientCooldownMs);
        }
      }
    }
  }

  const finalClassification = lastClassification || classifyGeminiError(lastError);
  const overallEndMs = Date.now();
  const overallCompletedAt = new Date(overallEndMs).toISOString();
  const firstPrimaryAttempt = attemptDiagnostics.find((a) => a.model === primaryModel);
  const lastAttempt = attemptDiagnostics[attemptDiagnostics.length - 1];
  const anyTimeout = attemptDiagnostics.some((a) => a.timedOut) || finalClassification.isTimeout;
  const effectiveStatus = anyTimeout ? 504 : finalClassification.statusCode;
  const effectiveCode = anyTimeout ? 'GEMINI_TIMEOUT' : finalClassification.errorCode;
  const attemptHistoryMessage =
    buildExhaustedOcrErrorMessage(attemptDiagnostics, skippedFallbackReason) ||
    finalClassification.cleanMessage ||
    'Gemini AI could not process the docket after automatic retries and model fallback.';

  const failureDiagnostics: OcrDiagnosticsSummary = {
    configuredPrimaryModel: primaryModel,
    model: firstPrimaryAttempt?.model || lastAttempt?.model || primaryModel,
    fallbackUsed: attemptDiagnostics.some((a) => a.model !== primaryModel),
    requestStartedAt: overallStartedAt,
    requestCompletedAt: overallCompletedAt,
    durationMs: Math.max(1, overallEndMs - overallStartMs),
    statusCode: effectiveStatus,
    providerErrorMessage: attemptHistoryMessage,
    imageCount,
    approxPayloadBytes,
    attempts: attemptDiagnostics,
  };

  onLog?.('error', 'all_models_and_retries_exhausted', {
    configuredPrimaryModel: primaryModel,
    primaryModel,
    fallbackModels: fallbackModels.join(','),
    totalRetryAttempts,
    requestStartedAt: overallStartedAt,
    requestCompletedAt: overallCompletedAt,
    durationMs: failureDiagnostics.durationMs,
    statusCode: effectiveStatus,
    errorCode: effectiveCode,
    providerErrorMessage: attemptHistoryMessage,
    imageCount,
    approxPayloadBytes,
    error: attemptHistoryMessage,
  });

  const finalErr: any = new Error(attemptHistoryMessage);
  finalErr.status = effectiveStatus;
  finalErr.code = effectiveCode;
  finalErr.retryable =
    finalClassification.isRetryableAvailabilityError || anyTimeout;
  finalErr.diagnostics = failureDiagnostics;
  throw finalErr;
}

export async function executeCloudflareRestExtractDocket(params: {
  apiKey: string;
  resolvedPayloads: PageSlicePayload[];
  supplierHint?: string;
  startItemIndex?: number;
  primaryModel: string;
  fallbackModels: string[];
  cooldownMap: Map<string, number>;
  modelCooldownMs?: number;
  transientCooldownMs?: number;
  timeoutMs?: number;
  maxTotalBudgetMs?: number;
  minViableFallbackTimeoutMs?: number;
  baseBackoffMs?: number;
  onLog?: CloudflareRestLogCallback;
}): Promise<ExtractedDocketResult> {
  const {
    apiKey,
    resolvedPayloads,
    supplierHint,
    startItemIndex = 1,
    primaryModel,
    fallbackModels,
    cooldownMap,
    modelCooldownMs,
    transientCooldownMs,
    timeoutMs = GEMINI_REQUEST_TIMEOUT_MS,
    maxTotalBudgetMs = GEMINI_MULTI_PAGE_REQUEST_TIMEOUT_MS,
    minViableFallbackTimeoutMs = MIN_VIABLE_FALLBACK_TIMEOUT_MS,
    baseBackoffMs = INITIAL_BACKOFF_MS,
    onLog,
  } = params;

  const visionStartMs = Date.now();
  const visionStartedAt = new Date(visionStartMs).toISOString();
  const requestDeadlineMs = visionStartMs + maxTotalBudgetMs;
  const totalPages = resolvedPayloads.length;
  const batches = planDocketExtractionBatches(resolvedPayloads);
  const systemInstruction = DOCKET_EXTRACTION_SYSTEM_INSTRUCTION;
  const responseSchema = buildRestDocketResponseSchema();

  const batchResponses = await executeDocketBatchWaves(batches, async (batch) => {
    const parts: Array<Record<string, unknown>> = [];
    const pageDescriptions: string[] = [];
    for (const bp of batch) {
      const desc = appendPagePayloadParts(parts, bp.pageNumber, bp.payload);
      pageDescriptions.push(desc);
    }
    const promptText = buildDocketExtractionPrompt(
      pageDescriptions,
      batch.map((b) => b.pageNumber),
      totalPages,
      supplierHint
    );
    parts.push({ text: promptText });

    const { parsed, modelUsed, fallbackUsed, retryAttempts, diagnostics } =
      await executeGeminiRestWithRetryAndFallback({
        apiKey,
        primaryModel,
        fallbackModels,
        cooldownMap,
        modelCooldownMs,
        transientCooldownMs,
        systemInstruction,
        parts,
        responseSchema,
        mode: 'batch',
        timeoutMs,
        maxTotalBudgetMs,
        requestDeadlineMs,
        minViableFallbackTimeoutMs,
        baseBackoffMs,
        onLog,
      });

    return normalizeParsedBatchPayload(parsed, {
      modelUsed,
      fallbackUsed,
      retryAttempts,
      diagnostics,
    });
  });

  return finalizeExtractedDocketBatches({
    batches,
    batchResponses,
    resolvedPayloads,
    startItemIndex,
    supplierHint,
    visionStartedAt,
    visionStartMs,
  });
}
