/**
 * Cloudflare Pages Function: POST /api/extract-docket
 *
 * Secure server-side Gemini AI Vision invoice & docket extraction aligned with
 * PalletTick's Express OCR pipeline (`src/server/docketOcr.ts`):
 * - Per-page parallel batching (`pagesPerBatch = totalPages >= 5 ? 2 : 1`, max concurrency 3)
 * - Primary model: gemini-4-hydrogen (ThinkingLevel LOW), secondary fallback: gemini-3.1-flash-lite
 * - Per-request 75s AbortController timeout within an 85s Cloudflare edge wall-clock budget
 * - Minimum viable 25s fallback timeout guard (never launches doomed sub-25s fallback calls)
 * - Non-masking attempt history diagnostics, multi-docket segmentation, and GCI header/exclusion parity
 */

import {
  GEMINI_REQUEST_TIMEOUT_MS,
  GEMINI_MULTI_PAGE_REQUEST_TIMEOUT_MS,
  MIN_VIABLE_FALLBACK_TIMEOUT_MS,
  resolveConfiguredVisionModels,
  classifyGeminiError,
  executeCloudflareRestExtractDocket,
  PageSlicePayload,
} from '../../src/server/docketOcr.ts';

interface CloudflareEnv {
  GEMINI_API_KEY?: string;
  GEMINI_PRIMARY_MODEL?: string;
  GEMINI_FALLBACK_MODEL?: string;
  GEMINI_FALLBACK_MODELS?: string;
  [key: string]: unknown;
}

interface EventContext {
  request: Request;
  env: CloudflareEnv;
}

const pagesModelCooldownUntil = new Map<string, number>();
const MODEL_COOLDOWN_MS = 5 * 60 * 1000;
const TRANSIENT_COOLDOWN_MS = 60 * 1000;

export function clearPagesModelCooldownsForTesting(): void {
  pagesModelCooldownUntil.clear();
}

const SAFE_PAGES_LOG_KEYS = new Set([
  'configuredPrimaryModel',
  'fallbackUsed',
  'errorCode',
  'timedOut',
  'attempt',
  'failedModel',
  'nextModel',
  'remainingMs',
  'minRequiredMs',
  'imageCount',
  'approxPayloadBytes',
  'requestStartedAt',
  'requestCompletedAt',
  'durationMs',
  'statusCode',
  'providerErrorMessage',
  'model',
  'tokenUsage',
]);

function logPagesOcrEvent(
  level: 'info' | 'warn' | 'error',
  event: string,
  meta: Record<string, unknown> = {}
) {
  const safe: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(meta)) {
    if (!SAFE_PAGES_LOG_KEYS.has(k) && /key|token|secret|image|base64|dataurl|text/i.test(k)) {
      continue;
    }
    safe[k] =
      typeof v === 'string'
        ? v.replace(/key=[A-Za-z0-9_\-]+/gi, 'key=[REDACTED]').slice(0, 500)
        : v;
  }
  const msg = JSON.stringify({
    timestamp: new Date().toISOString(),
    component: 'PalletTick-Pages-OCR',
    event,
    ...safe,
  });
  if (level === 'error') console.error(msg);
  else if (level === 'warn') console.warn(msg);
  else console.log(msg);
}

export const onRequestOptions = async (): Promise<Response> => {
  return new Response(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    },
  });
};

export const onRequestPost = async (context: EventContext): Promise<Response> => {
  const corsHeaders = {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
  };

  try {
    const apiKey =
      (typeof context.env?.GEMINI_API_KEY === 'string' && context.env.GEMINI_API_KEY.trim()) ||
      (typeof process !== 'undefined' && process.env?.GEMINI_API_KEY) ||
      '';

    if (!apiKey) {
      return new Response(
        JSON.stringify({
          error:
            'Gemini AI API key is not configured in Cloudflare Pages. Please set the GEMINI_API_KEY environment variable in your Cloudflare Pages dashboard under Settings > Environment variables.',
          code: 'MISSING_GEMINI_API_KEY',
        }),
        { status: 503, headers: corsHeaders }
      );
    }

    const body: any = await context.request.json().catch(() => ({}));
    const { images, pageSlices, supplierHint, startItemIndex } = body || {};

    if (
      (!Array.isArray(images) || images.length === 0) &&
      (!Array.isArray(pageSlices) || pageSlices.length === 0)
    ) {
      return new Response(JSON.stringify({ error: 'No docket images provided.' }), {
        status: 400,
        headers: corsHeaders,
      });
    }

    const resolvedPayloads: PageSlicePayload[] =
      Array.isArray(pageSlices) && pageSlices.length > 0
        ? pageSlices
        : (images as string[]).map((img) => ({ fullDataUrl: img }));

    const { primaryModel, fallbackModels } = resolveConfiguredVisionModels(
      context.env as Record<string, unknown>
    );
    const startIdx =
      typeof startItemIndex === 'number' && startItemIndex > 0 ? startItemIndex : 1;

    const responsePayload = await executeCloudflareRestExtractDocket({
      apiKey,
      resolvedPayloads,
      supplierHint: typeof supplierHint === 'string' ? supplierHint : undefined,
      startItemIndex: startIdx,
      primaryModel,
      fallbackModels,
      cooldownMap: pagesModelCooldownUntil,
      modelCooldownMs: MODEL_COOLDOWN_MS,
      transientCooldownMs: TRANSIENT_COOLDOWN_MS,
      timeoutMs:
        resolvedPayloads.length > 1
          ? GEMINI_MULTI_PAGE_REQUEST_TIMEOUT_MS
          : GEMINI_REQUEST_TIMEOUT_MS,
      maxTotalBudgetMs: GEMINI_MULTI_PAGE_REQUEST_TIMEOUT_MS,
      minViableFallbackTimeoutMs: MIN_VIABLE_FALLBACK_TIMEOUT_MS,
      onLog: logPagesOcrEvent,
    });

    return new Response(JSON.stringify(responsePayload), {
      status: 200,
      headers: corsHeaders,
    });
  } catch (err: any) {
    const classification = classifyGeminiError(err);
    const isMissingKey =
      String(err?.message || '').includes('GEMINI_API_KEY') ||
      err?.code === 'MISSING_GEMINI_API_KEY';
    const status = isMissingKey ? 503 : classification.statusCode || 500;
    const code = isMissingKey ? 'MISSING_GEMINI_API_KEY' : classification.errorCode;

    const errorMessage = isMissingKey
      ? 'Gemini AI API key is not configured in Cloudflare Pages. Please set the GEMINI_API_KEY environment variable in your Cloudflare Pages dashboard.'
      : code === 'GEMINI_AUTH_ERROR'
      ? `Gemini API authentication or permission error (HTTP ${status}): ${classification.cleanMessage}`
      : code === 'GEMINI_INVALID_MODEL'
      ? `Designated Gemini model is unavailable or unsupported (HTTP 404): ${classification.cleanMessage}`
      : code === 'GEMINI_QUOTA_EXHAUSTED'
      ? `Gemini API quota exceeded (HTTP 429): ${classification.cleanMessage}`
      : code === 'GEMINI_TIMEOUT'
      ? `${classification.cleanMessage || 'Gemini AI request timed out (HTTP 504).'} Your uploaded docket has been preserved — please click "Retry Extraction".`
      : code === 'GEMINI_HIGH_DEMAND_503'
      ? `Gemini AI is currently experiencing temporary high demand (HTTP 503)${
          classification.cleanMessage ? `: ${classification.cleanMessage}` : ''
        }. Your uploaded docket has been preserved — please click "Retry Extraction".`
      : code === 'GEMINI_RATE_LIMIT_429'
      ? `Gemini AI rate limit reached (HTTP 429)${
          classification.cleanMessage ? `: ${classification.cleanMessage}` : ''
        }. Your uploaded docket has been preserved — please wait a few seconds and click "Retry Extraction".`
      : classification.cleanMessage || 'Gemini AI invoice extraction failed.';

    return new Response(
      JSON.stringify({
        error: errorMessage,
        code,
        retryable: classification.isRetryableAvailabilityError || classification.isTimeout,
        diagnostics: err?.diagnostics,
      }),
      {
        status,
        headers: corsHeaders,
      }
    );
  }
};
