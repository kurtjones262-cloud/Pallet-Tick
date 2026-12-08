/**
 * Cloudflare Worker: PalletTrack Serverless API
 *
 * Secure server-side endpoint for Gemini multimodal delivery docket & invoice extraction
 * and Cloudflare D1 multi-user database operations.
 * Includes automatic retry handling (HTTP 503, 429, 5xx) with exponential backoff + jitter,
 * configurable secondary Gemini model failover, output validation, and safe operational logging.
 */

import { D1Database } from './src/server/db/types.ts';
import {
  handlePalletTrackApiRequest,
  extractSessionTokenFromRequest,
} from './src/server/api/palletTrackApiRouter.ts';
import { PalletTrackDbService } from './src/server/api/palletTrackDbService.ts';
import {
  realtimeBroker,
  PalletTrackRealtimeBroker,
  HEARTBEAT_INTERVAL_MS,
  RealtimeEvent,
} from './src/server/realtime/realtimeHub.ts';

import {
  DEFAULT_PRIMARY_VISION_MODEL,
  DEFAULT_FALLBACK_VISION_MODELS,
  GEMINI_REQUEST_TIMEOUT_MS,
  GEMINI_MULTI_PAGE_REQUEST_TIMEOUT_MS,
  MIN_VIABLE_FALLBACK_TIMEOUT_MS,
  resolveConfiguredVisionModels,
  classifyGeminiError,
  executeGeminiRestWithRetryAndFallback,
  executeCloudflareRestExtractDocket,
} from './src/server/docketOcr.ts';

export interface Env {
  GEMINI_API_KEY?: string;
  GEMINI_PRIMARY_MODEL?: string;
  GEMINI_FALLBACK_MODEL?: string;
  GEMINI_FALLBACK_MODELS?: string;
  ASSETS?: { fetch: (request: Request) => Promise<Response> };
  DB?: D1Database;
  REALTIME_HUB?: {
    idFromName(name: string): unknown;
    get(id: unknown): { fetch(request: Request): Promise<Response> };
  };
  [key: string]: unknown;
}

const workerModelCooldownUntil = new Map<string, number>();
const WORKER_MODEL_COOLDOWN_MS = 5 * 60 * 1000;
const WORKER_TRANSIENT_COOLDOWN_MS = 60 * 1000;

export function clearWorkerModelCooldownsForTesting(): void {
  workerModelCooldownUntil.clear();
}

const SAFE_WORKER_LOG_KEYS = new Set([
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

function logWorkerOcrEvent(level: 'info' | 'warn' | 'error', event: string, meta: Record<string, unknown> = {}) {
  const safe: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(meta)) {
    if (!SAFE_WORKER_LOG_KEYS.has(k) && /key|token|secret|image|base64|dataurl|text/i.test(k)) continue;
    safe[k] = typeof v === 'string' ? v.replace(/key=[A-Za-z0-9_\-]+/gi, 'key=[REDACTED]').slice(0, 500) : v;
  }
  const msg = JSON.stringify({ timestamp: new Date().toISOString(), component: 'PalletTick-Worker-OCR', event, ...safe });
  if (level === 'error') console.error(msg);
  else if (level === 'warn') console.warn(msg);
  else console.log(msg);
}

function resolveWorkerModels(env: Env): { primaryModel: string; fallbackModels: string[] } {
  return resolveConfiguredVisionModels(env as Record<string, unknown>);
}

function parseDataUrl(dataUrl: string): { mimeType: string; base64Data: string } {
  const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  return {
    mimeType: match ? match[1] : 'image/jpeg',
    base64Data: match ? match[2] : dataUrl.replace(/^data:image\/\w+;base64,/, ''),
  };
}

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

function resolveWorkerApiKey(env: Env): string {
  const raw =
    env?.GEMINI_API_KEY ||
    (env as any)?.GOOGLE_API_KEY ||
    (env as any)?.API_KEY ||
    (typeof process !== 'undefined' ? process.env?.GEMINI_API_KEY || process.env?.GOOGLE_API_KEY || process.env?.API_KEY : '') ||
    '';
  return String(raw).trim().replace(/^["']|["']$/g, '');
}

async function handleExtractDocket(request: Request, env: Env): Promise<Response> {
  const apiKey = resolveWorkerApiKey(env);

  if (!apiKey) {
    return new Response(
      JSON.stringify({
        error:
          'Gemini AI API key is not configured in the Cloudflare Worker. Please set the GEMINI_API_KEY secret in your Cloudflare Worker settings (wrangler secret put GEMINI_API_KEY or Cloudflare Dashboard > Settings > Variables and Secrets).',
        code: 'MISSING_GEMINI_API_KEY',
      }),
      { status: 503, headers: { 'Content-Type': 'application/json', ...CORS_HEADERS } }
    );
  }

  const body: any = await request.json().catch(() => ({}));
  const { images, pageSlices, supplierHint, startItemIndex } = body || {};

  if (
    (!Array.isArray(images) || images.length === 0) &&
    (!Array.isArray(pageSlices) || pageSlices.length === 0)
  ) {
    return new Response(JSON.stringify({ error: 'No docket images provided.' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
    });
  }

  const resolvedPayloads: Array<{
    fullDataUrl: string;
    upperDataUrl?: string;
    lowerDataUrl?: string;
    pdfSelectableText?: string;
  }> =
    Array.isArray(pageSlices) && pageSlices.length > 0
      ? pageSlices
      : (images as string[]).map((img) => ({ fullDataUrl: img }));

  const { primaryModel, fallbackModels } = resolveWorkerModels(env);
  const startIdx =
    typeof startItemIndex === 'number' && startItemIndex > 0 ? startItemIndex : 1;

  const responsePayload = await executeCloudflareRestExtractDocket({
    apiKey,
    resolvedPayloads,
    supplierHint: typeof supplierHint === 'string' ? supplierHint : undefined,
    startItemIndex: startIdx,
    primaryModel,
    fallbackModels,
    cooldownMap: workerModelCooldownUntil,
    modelCooldownMs: WORKER_MODEL_COOLDOWN_MS,
    transientCooldownMs: WORKER_TRANSIENT_COOLDOWN_MS,
    timeoutMs:
      resolvedPayloads.length > 1
        ? GEMINI_MULTI_PAGE_REQUEST_TIMEOUT_MS
        : GEMINI_REQUEST_TIMEOUT_MS,
    maxTotalBudgetMs: GEMINI_MULTI_PAGE_REQUEST_TIMEOUT_MS,
    minViableFallbackTimeoutMs: MIN_VIABLE_FALLBACK_TIMEOUT_MS,
    onLog: logWorkerOcrEvent,
  });

  return new Response(JSON.stringify(responsePayload), {
    status: 200,
    headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
  });
}

async function handleRecoverDocketItems(request: Request, env: Env): Promise<Response> {
  const apiKey = resolveWorkerApiKey(env);
  const body: any = await request.json().catch(() => ({}));
  const { slicePayload, pageNumber, missingNos } = body || {};

  if (!apiKey || !slicePayload || !Array.isArray(missingNos) || missingNos.length === 0) {
    return new Response(JSON.stringify({ items: [] }), {
      status: 200,
      headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
    });
  }

  const parts: Array<Record<string, unknown>> = [];
  if (slicePayload.upperDataUrl && slicePayload.lowerDataUrl) {
    const up = parseDataUrl(slicePayload.upperDataUrl);
    const low = parseDataUrl(slicePayload.lowerDataUrl);
    parts.push({ inlineData: { mimeType: up.mimeType, data: up.base64Data } });
    parts.push({ inlineData: { mimeType: low.mimeType, data: low.base64Data } });
  } else {
    const full = parseDataUrl(slicePayload.fullDataUrl);
    parts.push({ inlineData: { mimeType: full.mimeType, data: full.base64Data } });
  }

  parts.push({
    text: `TARGETED RECOVERY on Page ${pageNumber}: Locate row numbers [ ${missingNos.join(', ')} ] in the printed No column and transcribe each.\nReturn ONLY a valid raw JSON object (no markdown fences): { "items": [{ "page": ${Number(pageNumber) || 1}, "no": "", "part": "", "desc": "", "rev": "", "mat": "", "thk": "", "dim": "", "wt": "", "qty": 1 }] }`,
  });

  const responseSchema = {
    type: 'OBJECT',
    properties: {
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
            qty: { type: 'NUMBER' },
          },
          required: ['no', 'part', 'desc', 'qty'],
        },
      },
    },
    required: ['items'],
  };

  try {
    const { primaryModel, fallbackModels } = resolveWorkerModels(env);
    const { parsed } = await executeGeminiRestWithRetryAndFallback({
      apiKey,
      primaryModel,
      fallbackModels,
      cooldownMap: workerModelCooldownUntil,
      modelCooldownMs: WORKER_MODEL_COOLDOWN_MS,
      transientCooldownMs: WORKER_TRANSIENT_COOLDOWN_MS,
      systemInstruction: 'You are a precision industrial docket row recovery engine.',
      parts,
      responseSchema,
      mode: 'recovery',
      timeoutMs: GEMINI_REQUEST_TIMEOUT_MS,
      maxTotalBudgetMs: GEMINI_MULTI_PAGE_REQUEST_TIMEOUT_MS,
      minViableFallbackTimeoutMs: MIN_VIABLE_FALLBACK_TIMEOUT_MS,
      onLog: logWorkerOcrEvent,
    });
    const rawItems: any[] = Array.isArray(parsed?.items) ? parsed.items : [];

    const items = rawItems.map((it: any) => ({
      partNumber: String(it.part || 'PART').trim().toUpperCase(),
      itemNumber: String(it.no || '').trim(),
      description: String(it.desc || it.part || '').trim(),
      revision: it.rev && String(it.rev).trim() ? String(it.rev).trim() : undefined,
      material: it.mat && String(it.mat).trim() ? String(it.mat).trim() : undefined,
      thickness: it.thk && String(it.thk).trim() ? String(it.thk).trim() : undefined,
      dimensions: it.dim && String(it.dim).trim() ? String(it.dim).trim() : undefined,
      weight: it.wt && String(it.wt).trim() ? String(it.wt).trim() : undefined,
      quantity: Math.max(1, Math.round(Number(it.qty) || 1)),
      palletNumber: 'Pallet 1',
      pageNumber: Number(pageNumber) || 1,
      confidence: 'high',
    }));

    return new Response(JSON.stringify({ items }), {
      status: 200,
      headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
    });
  } catch {
    return new Response(JSON.stringify({ items: [] }), {
      status: 200,
      headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
    });
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (request.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: CORS_HEADERS,
      });
    }

    if (url.pathname === '/api/health') {
      if (env.DB) {
        const dbRes = await handlePalletTrackApiRequest(request, env.DB, env);
        if (dbRes) return dbRes;
      }
      return new Response(
        JSON.stringify({
          status: 'ok',
          app: 'PalletTick',
          tagline: 'Track every part. Every pallet. Every order.',
          runtime: 'cloudflare-worker',
          geminiConfigured: Boolean(resolveWorkerApiKey(env)),
          d1Configured: Boolean(env.DB),
          timestamp: new Date().toISOString(),
        }),
        {
          status: 200,
          headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
        }
      );
    }

    // Handle WebSocket Upgrade on /api/realtime/ws (via Durable Object or Worker WebSocketPair)
    if (url.pathname === '/api/realtime/ws') {
      const upgradeHeader = request.headers.get('Upgrade') || request.headers.get('upgrade');
      if (!upgradeHeader || upgradeHeader.toLowerCase() !== 'websocket') {
        return new Response(JSON.stringify({ error: 'Expected WebSocket Upgrade header' }), {
          status: 426,
          headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
        });
      }
      if (!env.DB) {
        return new Response(JSON.stringify({ error: 'D1 database not bound' }), {
          status: 503,
          headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
        });
      }

      const token = extractSessionTokenFromRequest(request);
      if (!token) {
        return new Response(JSON.stringify({ error: 'Unauthorized: Missing session token' }), {
          status: 401,
          headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
        });
      }

      const service = new PalletTrackDbService(env.DB);
      await service.ensureSchemaReady();
      const user = await service.validateSession(token);
      if (!user || !user.active || !user.activeBusinessId) {
        return new Response(
          JSON.stringify({
            error: !user?.activeBusinessId
              ? 'Active business workspace required for WebSocket connection'
              : 'Unauthorized: Invalid or expired session',
          }),
          {
            status: !user?.activeBusinessId ? 409 : 401,
            headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
          }
        );
      }

      const businessId = user.activeBusinessId;

      // If Cloudflare Durable Object REALTIME_HUB is bound, partition room coordination strictly per business
      if (env.REALTIME_HUB && typeof env.REALTIME_HUB.idFromName === 'function') {
        const doId = env.REALTIME_HUB.idFromName(`pallettrack-hub:${businessId}`);
        const stub = env.REALTIME_HUB.get(doId);
        const forwardedHeaders = new Headers(request.headers);
        forwardedHeaders.set('X-Authenticated-User', JSON.stringify(user));
        forwardedHeaders.set('X-Session-Token', token);
        forwardedHeaders.set('X-Business-Id', businessId);
        return stub.fetch(new Request(request.url, { headers: forwardedHeaders }));
      }

      // Standard Cloudflare Worker WebSocketPair handling
      const WebSocketPairCtor = (globalThis as any).WebSocketPair;
      if (typeof WebSocketPairCtor === 'function') {
        const pair = new WebSocketPairCtor();
        const clientWs = pair[0];
        const serverWs = pair[1];
        serverWs.accept();

        const initialDeliveryId = url.searchParams.get('deliveryId') || null;
        const lastSeq = Math.max(0, Number(url.searchParams.get('lastSeq')) || 0);
        await realtimeBroker.getLatestSequenceNumber(env.DB, businessId);
        const connId = realtimeBroker.registerClient(
          serverWs,
          user,
          token,
          businessId,
          initialDeliveryId,
          lastSeq,
          env.DB
        );

        serverWs.addEventListener('message', (evt: any) => {
          const text = typeof evt.data === 'string' ? evt.data : String(evt.data || '');
          realtimeBroker.handleClientMessage(connId, text, env.DB).catch(() => {});
        });
        serverWs.addEventListener('close', () => {
          realtimeBroker.unregisterClient(connId);
        });
        serverWs.addEventListener('error', () => {
          realtimeBroker.unregisterClient(connId);
        });

        return new Response(null, { status: 101, webSocket: clientWs } as any);
      }
    }

    // Handle PalletTrack Centralised Database, Real-Time & Authentication API routes
    if (
      url.pathname.startsWith('/api/auth') ||
      url.pathname.startsWith('/api/businesses') ||
      url.pathname.startsWith('/api/deliveries') ||
      url.pathname.startsWith('/api/groups') ||
      url.pathname.startsWith('/api/users') ||
      url.pathname.startsWith('/api/realtime') ||
      url.pathname.startsWith('/api/scanning-sessions')
    ) {
      if (!env.DB) {
        return new Response(
          JSON.stringify({
            error:
              'Cloudflare D1 database is not bound to this Worker. Please ensure the DB binding is configured in wrangler.toml or the Cloudflare dashboard.',
            code: 'D1_NOT_BOUND',
          }),
          {
            status: 503,
            headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
          }
        );
      }

      if (env.REALTIME_HUB && typeof env.REALTIME_HUB.idFromName === 'function') {
        realtimeBroker.setDurableObjectForwarder(async (event: RealtimeEvent) => {
          try {
            if (!event.businessId) return;
            const doId = env.REALTIME_HUB!.idFromName(`pallettrack-hub:${event.businessId}`);
            const stub = env.REALTIME_HUB!.get(doId);
            await stub.fetch(
              new Request('https://internal.pallettrack/broadcast', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(event),
              })
            );
          } catch {
            // Ignore DO forwarding notice
          }
        });
      }

      const apiResponse = await handlePalletTrackApiRequest(request, env.DB, env);
      if (apiResponse) return apiResponse;
    }

    if (url.pathname === '/api/extract-docket' && request.method === 'POST') {
      try {
        return await handleExtractDocket(request, env);
      } catch (err: any) {
        const classification = classifyGeminiError(err);
        const errorMessage =
          classification.errorCode === 'MISSING_GEMINI_API_KEY'
            ? 'Gemini AI API key is not configured in the Cloudflare Worker. Please set the GEMINI_API_KEY secret.'
            : classification.errorCode === 'GEMINI_AUTH_ERROR'
            ? `Gemini API authentication or permission error (HTTP ${classification.statusCode}): ${classification.cleanMessage}`
            : classification.errorCode === 'GEMINI_INVALID_MODEL'
            ? `Designated Gemini model is unavailable or unsupported (HTTP 404): ${classification.cleanMessage}`
            : classification.errorCode === 'GEMINI_QUOTA_EXHAUSTED'
            ? `Gemini API quota exceeded (HTTP 429): ${classification.cleanMessage}`
            : classification.errorCode === 'GEMINI_RATE_LIMIT_429'
            ? `Gemini AI rate limit reached (HTTP 429)${classification.cleanMessage ? `: ${classification.cleanMessage}` : ''}. Your uploaded docket has been preserved — please wait a few seconds and click "Retry Extraction".`
            : classification.errorCode === 'GEMINI_TIMEOUT'
            ? `${classification.cleanMessage || 'Gemini AI request timed out (HTTP 504).'} Your uploaded docket has been preserved — please click "Retry Extraction".`
            : classification.errorCode === 'GEMINI_HIGH_DEMAND_503'
            ? `Gemini AI is currently experiencing temporary high demand (HTTP 503)${classification.cleanMessage ? `: ${classification.cleanMessage}` : ''}. Your uploaded docket has been preserved — please click "Retry Extraction".`
            : classification.cleanMessage || 'Gemini AI invoice extraction failed.';

        return new Response(
          JSON.stringify({
            error: errorMessage,
            code: classification.errorCode,
            retryable: classification.isRetryableAvailabilityError || classification.isTimeout,
            diagnostics: err?.diagnostics,
          }),
          {
            status: classification.statusCode,
            headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
          }
        );
      }
    }

    if (url.pathname === '/api/recover-docket-items' && request.method === 'POST') {
      return handleRecoverDocketItems(request, env);
    }

    if (url.pathname === '/api/read-part-label' && request.method === 'POST') {
      const apiKey = resolveWorkerApiKey(env);
      if (!apiKey) {
        return new Response(
          JSON.stringify({
            error: 'GEMINI_API_KEY is not configured on the Worker.',
            code: 'MISSING_GEMINI_API_KEY',
          }),
          {
            status: 503,
            headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
          }
        );
      }
      try {
        const body: any = await request.json().catch(() => ({}));
        const imageDataUrl =
          typeof body?.image === 'string' && body.image
            ? body.image
            : typeof body?.imageBase64 === 'string' && body.imageBase64
            ? `data:${body?.mimeType || 'image/jpeg'};base64,${body.imageBase64}`
            : body?.imageDataUrl;
        if (!imageDataUrl || typeof imageDataUrl !== 'string') {
          return new Response(JSON.stringify({ error: 'Missing imageDataUrl' }), {
            status: 400,
            headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
          });
        }
        const parsedImg = parseDataUrl(imageDataUrl);
        const partsList = Array.isArray(body?.knownParts)
          ? body.knownParts
          : Array.isArray(body?.docketParts)
          ? body.docketParts
          : [];
        const knownContext =
          partsList.length > 0
            ? `\nActive Docket Expected Parts:\n${partsList
                .slice(0, 120)
                .map((p: any) => `- Docket No: ${p.itemNumber || p.no || ''} | Part#: ${p.partNumber || ''} (${p.description || ''})`)
                .join('\n')}`
            : '';

        const schema = {
          type: 'OBJECT',
          properties: {
            detectedCode: { type: 'STRING' },
            partNumber: { type: 'STRING' },
            description: { type: 'STRING' },
            quantity: { type: 'NUMBER' },
            unit: { type: 'STRING' },
            rawText: { type: 'STRING' },
            confidence: { type: 'STRING' },
          },
          required: ['detectedCode', 'rawText', 'confidence'],
        };
        const { primaryModel, fallbackModels } = resolveWorkerModels(env);
        const { parsed, modelUsed, fallbackUsed } = await executeGeminiRestWithRetryAndFallback({
          apiKey,
          primaryModel,
          fallbackModels,
          cooldownMap: workerModelCooldownUntil,
          modelCooldownMs: WORKER_MODEL_COOLDOWN_MS,
          transientCooldownMs: WORKER_TRANSIENT_COOLDOWN_MS,
          systemInstruction:
            'Read the barcode, part code, description, quantity, and literal text from the industrial part/pallet label image without fabricating values.',
          parts: [
            { inlineData: { mimeType: parsedImg.mimeType, data: parsedImg.base64Data } },
            {
              text: `Examine this industrial part or pallet label photograph and transcribe the literal label details.${knownContext}\nReturn ONLY a valid raw JSON object (no markdown fences): { "detectedCode": "", "partNumber": "", "description": "", "quantity": 0, "unit": "", "rawText": "", "confidence": "high" }`,
            },
          ],
          responseSchema: schema,
          mode: 'label',
          timeoutMs: GEMINI_REQUEST_TIMEOUT_MS,
          maxTotalBudgetMs: GEMINI_MULTI_PAGE_REQUEST_TIMEOUT_MS,
          minViableFallbackTimeoutMs: MIN_VIABLE_FALLBACK_TIMEOUT_MS,
          onLog: logWorkerOcrEvent,
        });
        const detectedCode = String(parsed?.detectedCode || parsed?.partNumber || '').trim();
        const partNumber =
          parsed?.partNumber && String(parsed.partNumber).trim()
            ? String(parsed.partNumber).trim().toUpperCase()
            : detectedCode || null;
        const rawQty = Number(parsed?.quantity);
        const quantity =
          !Number.isNaN(rawQty) && rawQty > 0 && rawQty <= 99999 ? Math.round(rawQty) : null;
        return new Response(
          JSON.stringify({
            detectedCode,
            scannedCode: detectedCode,
            partNumber,
            description:
              parsed?.description && String(parsed.description).trim()
                ? String(parsed.description).trim()
                : null,
            quantity,
            unit:
              parsed?.unit && String(parsed.unit).trim()
                ? String(parsed.unit).trim().toUpperCase()
                : null,
            rawText: String(parsed?.rawText || '').trim(),
            confidence: String(parsed?.confidence || 'high').toLowerCase(),
            aiModelUsed: modelUsed,
            fallbackUsed,
          }),
          {
            status: 200,
            headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
          }
        );
      } catch (err: any) {
        const classification = classifyGeminiError(err);
        return new Response(
          JSON.stringify({
            error: classification.cleanMessage || 'Failed to read part label',
            code: classification.errorCode,
          }),
          {
            status: classification.statusCode,
            headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
          }
        );
      }
    }

    // Never allow unmatched /api/* routes to fall through to SPA index.html
    if (url.pathname.startsWith('/api/')) {
      return new Response(
        JSON.stringify({
          error: `API route not found: ${request.method} ${url.pathname}`,
          code: 'NOT_FOUND',
        }),
        {
          status: 404,
          headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
        }
      );
    }

    // Serve frontend static assets through Cloudflare Worker with SPA fallback
    if (env.ASSETS && typeof env.ASSETS.fetch === 'function') {
      const assetRes = await env.ASSETS.fetch(request);
      if (assetRes.status !== 404) {
        return assetRes;
      }
      const isStaticAssetPath =
        url.pathname.startsWith('/assets/') ||
        /\.(?:js|mjs|wasm|gz|css|map|png|jpg|jpeg|webp|svg|ico|woff2?)$/i.test(url.pathname);
      if (!isStaticAssetPath && (request.method === 'GET' || request.method === 'HEAD')) {
        const indexUrl = new URL('/', request.url);
        return env.ASSETS.fetch(new Request(indexUrl.toString(), request));
      }
      return assetRes;
    }

    return new Response(JSON.stringify({ error: `Not found: ${url.pathname}` }), {
      status: 404,
      headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
    });
  },
};

/**
 * Cloudflare Durable Object: PalletTrackRealtimeHub
 * Coordinates multi-user WebSocket rooms, presence, and instantaneous event fan-out
 * across Cloudflare edge isolates while D1 remains the authoritative state store.
 * Uses the native Durable Object Alarm API for scheduled heartbeat & stale connection pruning.
 */
export interface DurableObjectStorageLike {
  getAlarm?: () => Promise<number | null>;
  setAlarm?: (scheduledTime: number | Date) => Promise<void>;
  deleteAlarm?: () => Promise<void>;
}

export interface DurableObjectStateLike {
  storage?: DurableObjectStorageLike;
}

export class PalletTrackRealtimeHub {
  private broker: PalletTrackRealtimeBroker;
  private state: DurableObjectStateLike | null;
  private env: Env;

  constructor(state: DurableObjectStateLike, env: Env) {
    this.state = state || null;
    this.env = env;
    const hasNativeAlarm = typeof state?.storage?.setAlarm === 'function';
    this.broker = new PalletTrackRealtimeBroker({
      disableIntervalTimer: hasNativeAlarm,
    });
  }

  private async scheduleHeartbeatAlarmIfNeeded(): Promise<void> {
    const storage = this.state?.storage;
    if (!storage || typeof storage.setAlarm !== 'function') {
      this.broker.startHeartbeat();
      return;
    }

    if (this.broker.getConnectedClientCount() === 0) {
      if (typeof storage.deleteAlarm === 'function') {
        await storage.deleteAlarm().catch(() => {});
      }
      return;
    }

    try {
      const existingAlarm =
        typeof storage.getAlarm === 'function' ? await storage.getAlarm() : null;
      if (existingAlarm === null || existingAlarm === undefined || existingAlarm <= Date.now()) {
        await storage.setAlarm(Date.now() + HEARTBEAT_INTERVAL_MS);
      }
    } catch {
      this.broker.startHeartbeat();
    }
  }

  async alarm(): Promise<void> {
    this.broker.pruneStaleConnectionsAndPing();
    if (this.broker.getConnectedClientCount() > 0) {
      const storage = this.state?.storage;
      if (storage && typeof storage.setAlarm === 'function') {
        await storage.setAlarm(Date.now() + HEARTBEAT_INTERVAL_MS).catch(() => {});
      }
    }
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === '/broadcast' && request.method === 'POST') {
      const event = (await request.json().catch(() => null)) as RealtimeEvent | null;
      if (event) {
        this.broker.broadcastEvent(event);
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }

    const upgradeHeader = request.headers.get('Upgrade') || request.headers.get('upgrade');
    if (upgradeHeader && upgradeHeader.toLowerCase() === 'websocket') {
      const userJson = request.headers.get('X-Authenticated-User');
      const token = request.headers.get('X-Session-Token') || '';
      const businessIdHeader = request.headers.get('X-Business-Id') || '';
      if (!userJson) {
        return new Response('Unauthorized', { status: 401 });
      }
      const user = JSON.parse(userJson);
      const businessId = (businessIdHeader || user.activeBusinessId || '').trim();
      if (!businessId) {
        return new Response('Business workspace required', { status: 409 });
      }
      const WebSocketPairCtor = (globalThis as any).WebSocketPair;
      const pair = new WebSocketPairCtor();
      const clientWs = pair[0];
      const serverWs = pair[1];
      serverWs.accept();

      const initialDeliveryId = url.searchParams.get('deliveryId') || null;
      const lastSeq = Math.max(0, Number(url.searchParams.get('lastSeq')) || 0);
      const connId = this.broker.registerClient(
        serverWs,
        user,
        token,
        businessId,
        initialDeliveryId,
        lastSeq,
        this.env.DB
      );
      await this.scheduleHeartbeatAlarmIfNeeded();

      serverWs.addEventListener('message', (evt: any) => {
        const text = typeof evt.data === 'string' ? evt.data : String(evt.data || '');
        this.broker.handleClientMessage(connId, text, this.env.DB).catch(() => {});
      });
      serverWs.addEventListener('close', () => {
        this.broker.unregisterClient(connId);
        this.scheduleHeartbeatAlarmIfNeeded().catch(() => {});
      });
      serverWs.addEventListener('error', () => {
        this.broker.unregisterClient(connId);
        this.scheduleHeartbeatAlarmIfNeeded().catch(() => {});
      });

      return new Response(null, { status: 101, webSocket: clientWs } as any);
    }

    return new Response(JSON.stringify({ status: 'ok', hub: 'PalletTrackRealtimeHub' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }
}


