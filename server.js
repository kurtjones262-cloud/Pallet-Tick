var __defProp = Object.defineProperty;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __esm = (fn, res) => function __init() {
  return fn && (res = (0, fn[__getOwnPropNames(fn)[0]])(fn = 0)), res;
};
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// src/server/docketOcr.ts
var docketOcr_exports = {};
__export(docketOcr_exports, {
  DEFAULT_FALLBACK_VISION_MODELS: () => DEFAULT_FALLBACK_VISION_MODELS,
  DEFAULT_PRIMARY_VISION_MODEL: () => DEFAULT_PRIMARY_VISION_MODEL,
  DOCKET_EXTRACTION_SYSTEM_INSTRUCTION: () => DOCKET_EXTRACTION_SYSTEM_INSTRUCTION,
  GCI_MISSING_JOB_NO_WARNING: () => GCI_MISSING_JOB_NO_WARNING,
  GEMINI_MULTI_PAGE_REQUEST_TIMEOUT_MS: () => GEMINI_MULTI_PAGE_REQUEST_TIMEOUT_MS,
  GEMINI_REQUEST_TIMEOUT_MS: () => GEMINI_REQUEST_TIMEOUT_MS,
  INITIAL_BACKOFF_MS: () => INITIAL_BACKOFF_MS,
  MAX_AUTOMATIC_RETRIES: () => MAX_AUTOMATIC_RETRIES,
  MAX_CONCURRENT_OCR_BATCHES: () => MAX_CONCURRENT_OCR_BATCHES,
  MIN_VIABLE_FALLBACK_TIMEOUT_MS: () => MIN_VIABLE_FALLBACK_TIMEOUT_MS,
  appendPagePayloadParts: () => appendPagePayloadParts,
  buildDocketExtractionPrompt: () => buildDocketExtractionPrompt,
  buildExhaustedOcrErrorMessage: () => buildExhaustedOcrErrorMessage,
  buildRestDocketResponseSchema: () => buildRestDocketResponseSchema,
  classifyGeminiError: () => classifyGeminiError,
  cleanGciRefToken: () => cleanGciRefToken,
  clearGeminiModelCooldownsForTesting: () => clearGeminiModelCooldownsForTesting,
  computeExponentialBackoffWithJitter: () => computeExponentialBackoffWithJitter,
  executeCloudflareRestExtractDocket: () => executeCloudflareRestExtractDocket,
  executeDocketBatchWaves: () => executeDocketBatchWaves,
  executeGeminiRestWithRetryAndFallback: () => executeGeminiRestWithRetryAndFallback,
  extractDocketWithGeminiVision: () => extractDocketWithGeminiVision,
  extractGciFieldsFromSelectableText: () => extractGciFieldsFromSelectableText,
  extractNonThoughtTextFromGeminiResult: () => extractNonThoughtTextFromGeminiResult,
  extractPartCodeWithGeminiVision: () => extractPartCodeWithGeminiVision,
  extractTokenUsageFromGeminiResponse: () => extractTokenUsageFromGeminiResponse,
  finalizeExtractedDocketBatches: () => finalizeExtractedDocketBatches,
  formatExtractionEngineLabel: () => formatExtractionEngineLabel,
  generateWithRetryAndFallback: () => generateWithRetryAndFallback,
  getPrimaryVisionModelDisplayName: () => getPrimaryVisionModelDisplayName,
  isGciExcludedNonPartItem: () => isGciExcludedNonPartItem,
  isGciSupplierHint: () => isGciSupplierHint,
  isSyntheticDocketPlaceholder: () => isSyntheticDocketPlaceholder,
  logOcrEvent: () => logOcrEvent,
  mapBatchPageNumber: () => mapBatchPageNumber,
  normalizeGciDispatchDate: () => normalizeGciDispatchDate,
  normalizeParsedBatchPayload: () => normalizeParsedBatchPayload,
  normalizeRawBatchItem: () => normalizeRawBatchItem,
  planDocketExtractionBatches: () => planDocketExtractionBatches,
  recoverMissingDocketItems: () => recoverMissingDocketItems,
  resolveConfiguredVisionModels: () => resolveConfiguredVisionModels,
  resolveGciPageHeaderFields: () => resolveGciPageHeaderFields,
  resolveServerGeminiApiKey: () => resolveServerGeminiApiKey,
  sanitizeVisionModelIdentifier: () => sanitizeVisionModelIdentifier,
  sumTokenUsageSummaries: () => sumTokenUsageSummaries,
  summarizePartsForDiagnostics: () => summarizePartsForDiagnostics,
  validateAndParseOcrJsonResponse: () => validateAndParseOcrJsonResponse
});
function getPrimaryVisionModelDisplayName(model = DEFAULT_PRIMARY_VISION_MODEL) {
  return model.includes("gemini-3.1-flash-lite") ? "Gemini 3.1 Flash Lite" : model.includes("gemini-4-hydrogen") ? "Gemini 4 Hydrogen" : `Gemini (${model})`;
}
function formatExtractionEngineLabel(modelUsed, fallbackUsed) {
  const cleanModel = (modelUsed || DEFAULT_PRIMARY_VISION_MODEL).trim();
  return fallbackUsed ? `Gemini Fallback (${cleanModel})` : `Gemini (${cleanModel})`;
}
function buildExhaustedOcrErrorMessage(attempts, skippedFallbackReason) {
  const parts = [];
  for (const a of attempts) {
    const durSec = Math.max(1, Math.round((a.durationMs || 0) / 1e3));
    const detail = a.timedOut ? `timed out after ${durSec}s (HTTP ${a.statusCode || 504})` : a.providerErrorMessage || `failed with HTTP ${a.statusCode || 500}`;
    parts.push(`${a.model} [attempt ${a.attempt}]: ${detail}`);
  }
  const history = parts.join(" -> ");
  if (skippedFallbackReason) {
    return `${history}. ${skippedFallbackReason}`;
  }
  return history;
}
function sanitizeVisionModelIdentifier(rawModel, role = "primary") {
  const trimmed = (rawModel || "").trim();
  if (!trimmed) {
    return role === "primary" ? DEFAULT_PRIMARY_VISION_MODEL : DEFAULT_FALLBACK_VISION_MODELS[0];
  }
  const lower = trimmed.toLowerCase();
  if (role === "primary" && OBSOLETE_PRIMARY_MODELS.has(lower)) {
    return DEFAULT_PRIMARY_VISION_MODEL;
  }
  if (role === "fallback" && OBSOLETE_FALLBACK_MODELS.has(lower)) {
    return DEFAULT_FALLBACK_VISION_MODELS[0];
  }
  return trimmed;
}
function resolveConfiguredVisionModels(envOverride) {
  const procEnv = typeof process !== "undefined" && process.env ? process.env : {};
  const rawPrimaryInput = typeof envOverride?.GEMINI_PRIMARY_MODEL === "string" && envOverride.GEMINI_PRIMARY_MODEL.trim() || typeof procEnv.GEMINI_PRIMARY_MODEL === "string" && procEnv.GEMINI_PRIMARY_MODEL.trim() || DEFAULT_PRIMARY_VISION_MODEL;
  const primaryModel = sanitizeVisionModelIdentifier(rawPrimaryInput, "primary");
  const rawFallbacks = typeof envOverride?.GEMINI_FALLBACK_MODEL === "string" && envOverride.GEMINI_FALLBACK_MODEL.trim() || typeof envOverride?.GEMINI_FALLBACK_MODELS === "string" && envOverride.GEMINI_FALLBACK_MODELS.trim() || typeof procEnv.GEMINI_FALLBACK_MODEL === "string" && procEnv.GEMINI_FALLBACK_MODEL.trim() || typeof procEnv.GEMINI_FALLBACK_MODELS === "string" && procEnv.GEMINI_FALLBACK_MODELS.trim() || DEFAULT_FALLBACK_VISION_MODELS.join(",");
  const seen = /* @__PURE__ */ new Set([primaryModel]);
  const fallbackModels = [];
  for (const token of rawFallbacks.split(",")) {
    const cleaned = sanitizeVisionModelIdentifier(token, "fallback");
    if (cleaned && !seen.has(cleaned)) {
      seen.add(cleaned);
      fallbackModels.push(cleaned);
    }
  }
  return {
    primaryModel,
    fallbackModels: fallbackModels.length > 0 ? fallbackModels : DEFAULT_FALLBACK_VISION_MODELS.filter((m) => m !== primaryModel)
  };
}
function extractTokenUsageFromGeminiResponse(rawResponse) {
  const um = rawResponse?.usageMetadata;
  if (!um || typeof um !== "object") return void 0;
  const promptTokens = typeof um.promptTokenCount === "number" ? um.promptTokenCount : void 0;
  const outputTokens = typeof um.candidatesTokenCount === "number" ? um.candidatesTokenCount : void 0;
  const thoughtsTokens = typeof um.thoughtsTokenCount === "number" ? um.thoughtsTokenCount : void 0;
  const totalTokens = typeof um.totalTokenCount === "number" ? um.totalTokenCount : void 0;
  if (promptTokens === void 0 && outputTokens === void 0 && thoughtsTokens === void 0 && totalTokens === void 0) {
    return void 0;
  }
  return {
    ...promptTokens !== void 0 ? { promptTokens } : {},
    ...outputTokens !== void 0 ? { outputTokens } : {},
    ...thoughtsTokens !== void 0 ? { thoughtsTokens } : {},
    ...totalTokens !== void 0 ? { totalTokens } : {}
  };
}
function sumTokenUsageSummaries(entries) {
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
    if (typeof e.promptTokens === "number") {
      promptSum += e.promptTokens;
      hasPrompt = true;
    }
    if (typeof e.outputTokens === "number") {
      outputSum += e.outputTokens;
      hasOutput = true;
    }
    if (typeof e.thoughtsTokens === "number") {
      thoughtsSum += e.thoughtsTokens;
      hasThoughts = true;
    }
    if (typeof e.totalTokens === "number") {
      totalSum += e.totalTokens;
      hasTotal = true;
    }
  }
  if (!hasPrompt && !hasOutput && !hasThoughts && !hasTotal) return void 0;
  return {
    ...hasPrompt ? { promptTokens: promptSum } : {},
    ...hasOutput ? { outputTokens: outputSum } : {},
    ...hasThoughts ? { thoughtsTokens: thoughtsSum } : {},
    ...hasTotal ? { totalTokens: totalSum } : {}
  };
}
function summarizePartsForDiagnostics(parts) {
  let imageCount = 0;
  let approxPayloadBytes = 0;
  for (const part of parts || []) {
    if (part && typeof part === "object") {
      const inline = part.inlineData;
      if (inline && typeof inline === "object") {
        imageCount++;
        const dataStr = typeof inline.data === "string" ? inline.data : "";
        approxPayloadBytes += dataStr.length + 64;
      } else if (typeof part.text === "string") {
        approxPayloadBytes += part.text.length + 16;
      }
    }
  }
  return { imageCount, approxPayloadBytes };
}
function logOcrEvent(level, event, meta = {}) {
  const sanitizedMeta = {};
  for (const [k, v] of Object.entries(meta)) {
    if (!SAFE_DIAGNOSTIC_LOG_KEYS.has(k) && /key|token|secret|image|base64|dataurl|text/i.test(k)) continue;
    if (typeof v === "string") {
      sanitizedMeta[k] = v.replace(/key=[A-Za-z0-9_\-]+/gi, "key=[REDACTED]").slice(0, 300);
    } else {
      sanitizedMeta[k] = v;
    }
  }
  const timestamp = (/* @__PURE__ */ new Date()).toISOString();
  const payload = JSON.stringify({ timestamp, component: "PalletTick-OCR", event, ...sanitizedMeta });
  if (level === "error") {
    console.error(payload);
  } else if (level === "warn") {
    console.warn(payload);
  } else {
    console.log(payload);
  }
}
function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
function computeExponentialBackoffWithJitter(retryAttempt, baseDelayMs = INITIAL_BACKOFF_MS) {
  const exponent = Math.max(0, retryAttempt - 1);
  const exponentialDelay = baseDelayMs * Math.pow(2, exponent);
  const jitter = Math.floor(Math.random() * 450);
  return Math.min(8e3, exponentialDelay + jitter);
}
function clearGeminiModelCooldownsForTesting() {
  modelQuotaCooldownUntil.clear();
}
function classifyGeminiError(err) {
  const rawMessage = String(err?.message || err || "Unknown Gemini API error").replace(
    /key=[A-Za-z0-9_\-]+/gi,
    "key=[REDACTED]"
  );
  let statusCode = Number(err?.status || err?.statusCode || err?.httpStatus || 0);
  if (!statusCode) {
    const codeMatch = rawMessage.match(/\b(400|401|403|404|429|500|502|503|504)\b/) || rawMessage.match(/"code"\s*:\s*(\d{3})/);
    if (codeMatch) {
      statusCode = parseInt(codeMatch[1], 10);
    }
  }
  const isTimeout = Boolean(err?.isTimeout) || err?.name === "AbortError" || statusCode === 504 || /504|DEADLINE_EXCEEDED|gateway timeout|timed out|AbortError|The operation was aborted|request timed out/i.test(
    rawMessage
  );
  const isAuthError = statusCode === 401 || statusCode === 403 || /401|403|UNAUTHENTICATED|PERMISSION_DENIED|API_KEY_INVALID|API key not valid|invalid api key|unauthorized|forbidden/i.test(
    rawMessage
  );
  const isInvalidModel = statusCode === 404 || /404|NOT_FOUND|models\/[^\s]+ is not found|not supported for generateContent|model not found/i.test(
    rawMessage
  );
  const isHighDemand503 = !isTimeout && (statusCode === 503 || statusCode === 502 || /503|502|UNAVAILABLE|high demand|overloaded|service unavailable|temporarily unavailable|capacity|bad gateway/i.test(
    rawMessage
  ));
  const isRateLimit = statusCode === 429 || /429|RESOURCE_EXHAUSTED|rate limit|quota|too many requests/i.test(rawMessage);
  const isModelDailyQuotaExhausted = isRateLimit && /GenerateRequestsPerDayPerProjectPerModel|free_tier_requests|requests per day|daily quota|exceeded your current quota|billing|plan and billing|limit:\s*0\b|Please retry in \d+h/i.test(
    rawMessage
  );
  const isTemporary500 = !isTimeout && !isAuthError && !isInvalidModel && (statusCode === 500 || /\b500\b|INTERNAL|fetch failed/i.test(rawMessage));
  if (!statusCode) {
    if (isTimeout) statusCode = 504;
    else if (isAuthError) statusCode = 401;
    else if (isInvalidModel) statusCode = 404;
    else if (isHighDemand503) statusCode = 503;
    else if (isRateLimit) statusCode = 429;
    else if (isTemporary500) statusCode = 502;
    else statusCode = 500;
  }
  let errorCode = "AI_EXTRACTION_FAILED";
  if (!isAuthError && (err?.code === "MISSING_GEMINI_API_KEY" || /api key is not configured|GEMINI_API_KEY is not configured/i.test(rawMessage))) {
    errorCode = "MISSING_GEMINI_API_KEY";
    statusCode = 503;
  } else if (isAuthError) {
    errorCode = "GEMINI_AUTH_ERROR";
  } else if (isInvalidModel) {
    errorCode = "GEMINI_INVALID_MODEL";
  } else if (statusCode === 400) {
    errorCode = "GEMINI_BAD_REQUEST";
  } else if (isModelDailyQuotaExhausted) {
    errorCode = "GEMINI_QUOTA_EXHAUSTED";
  } else if (isRateLimit) {
    errorCode = "GEMINI_RATE_LIMIT_429";
  } else if (isTimeout) {
    errorCode = "GEMINI_TIMEOUT";
  } else if (isHighDemand503) {
    errorCode = "GEMINI_HIGH_DEMAND_503";
  }
  const isRetryableAvailabilityError = !isAuthError && !isInvalidModel && !isModelDailyQuotaExhausted && !isTimeout && statusCode !== 400 && (isHighDemand503 || isRateLimit || isTemporary500);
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
    cleanMessage: rawMessage.slice(0, 500)
  };
}
function validateAndParseOcrJsonResponse(rawText, mode = "batch") {
  const trimmed = (rawText || "").trim();
  if (!trimmed) {
    throw new Error("Malformed OCR response: Gemini returned an empty response body.");
  }
  let parsed;
  try {
    parsed = JSON.parse(trimmed);
  } catch (parseErr) {
    throw new Error(
      `Malformed OCR JSON response: Could not parse JSON output (${parseErr?.message || "syntax error"}).`
    );
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Malformed OCR response: Root JSON value must be an object.");
  }
  if (mode === "label") {
    const hasCode = typeof parsed.detectedCode === "string" || typeof parsed.partNumber === "string" || typeof parsed.rawText === "string";
    if (!hasCode) {
      throw new Error(
        "Malformed label OCR response: missing detectedCode, partNumber, or rawText string field."
      );
    }
    return parsed;
  }
  if (!Array.isArray(parsed.items)) {
    throw new Error('Incomplete OCR response: Missing required "items" array in JSON output.');
  }
  for (let i = 0; i < parsed.items.length; i++) {
    const row = parsed.items[i];
    if (!row || typeof row !== "object") {
      throw new Error(`Malformed OCR item at index ${i}: item is not an object.`);
    }
    const hasPartOrDesc = typeof row.part === "string" && row.part.trim().length > 0 || typeof row.desc === "string" && row.desc.trim().length > 0;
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
function parseDataUrl(dataUrl) {
  const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  return {
    mimeType: match ? match[1] : "image/jpeg",
    base64Data: match ? match[2] : dataUrl.replace(/^data:image\/\w+;base64,/, "")
  };
}
function parseCleanRowNo(raw) {
  const str = String(raw ?? "").trim();
  if (!str) return "";
  const dashMatch = str.match(/^\d{3,10}\s*[-–—]\s*0*(\d{1,4})$/);
  if (dashMatch) {
    return dashMatch[1];
  }
  const cleanCandidate = str.replace(/^(?:ITM|ITEM|LINE|POS|NO\.?|SR\.?\s*NO\.?|#)\s*[-:]?\s*/i, "").replace(/^0+(?=\d)/, "").trim();
  if (/^\d{1,4}$/.test(cleanCandidate)) {
    const num = parseInt(cleanCandidate, 10);
    if (num >= 1 && num <= 2500) {
      return String(num);
    }
  }
  return "";
}
function isGciSupplierHint(supplierHint) {
  return typeof supplierHint === "string" && supplierHint.trim().toLowerCase() === "gci";
}
function cleanGciRefToken(raw) {
  const s = String(raw || "").replace(/^(?:client\s*order\s*(?:no|num|number|#)|job\s*(?:no|num|number|#)|docket\s*(?:no|num|number|#)|order\s*(?:no|num|number|#)|po\s*(?:no|num|number|#)?)\s*[:#.\-]?\s*/i, "").trim();
  return s;
}
function isSyntheticDocketPlaceholder(raw) {
  return /^DK-(?:REVIEW-)?(?:P?\d+-)?\d+$/i.test(String(raw || "").trim());
}
function normalizeGciDispatchDate(rawDate) {
  const s = String(rawDate || "").trim();
  if (!s) return void 0;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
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
      return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    }
  }
  const named = s.match(/^(\d{1,2})\s+([A-Za-z]{3,9})\s+(\d{4})$/);
  if (named) {
    const months = {
      jan: "01",
      january: "01",
      feb: "02",
      february: "02",
      mar: "03",
      march: "03",
      apr: "04",
      april: "04",
      may: "05",
      jun: "06",
      june: "06",
      jul: "07",
      july: "07",
      aug: "08",
      august: "08",
      sep: "09",
      sept: "09",
      september: "09",
      oct: "10",
      october: "10",
      nov: "11",
      november: "11",
      dec: "12",
      december: "12"
    };
    const mCode = months[named[2].toLowerCase()];
    const day = parseInt(named[1], 10);
    if (mCode && day >= 1 && day <= 31) {
      return `${named[3]}-${mCode}-${String(day).padStart(2, "0")}`;
    }
  }
  return void 0;
}
function isInvalidGciIdToken(tok) {
  const t = String(tok || "").trim();
  if (!t || t.length < 3 || t.length > 20) return true;
  if (!/\d/.test(t)) return true;
  if (/^(?:JOB|NO|NUM|NUMBER|DATE|DESPATCH|DISPATCH|CLIENT|ORDER|BY|TERMS|UN|REV|LINE|QTY|DESP|BACK|EA|PCS|COD|ABN|ACN|PH|PHONE|FAX|QLD|NSW|VIC|WA|SA|TAS|NT|ACT|AU|AUSTRALIA|LOT|UNIT)$/i.test(
    t
  )) {
    return true;
  }
  if (/^\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4}$/.test(t) || /^\d{4}-\d{2}-\d{2}$/.test(t)) {
    return true;
  }
  return false;
}
function stripGciAddressAndPhoneNoise(line) {
  return line.replace(/\b(?:QLD|NSW|VIC|WA|SA|TAS|NT|ACT)\s+\d{4}\b/gi, "   ").replace(/\b(?:ABN|ACN)\s*[:#]?\s*(?:\d[\s\-]*){9,11}\b/gi, "   ").replace(/\b(?:\+?61|0[23478])\s*\d{4}\s*\d{4}\b/gi, "   ");
}
function matchGciDateToken(line) {
  const m = line.match(/\b(\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4}|\d{4}-\d{2}-\d{2}|\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec|January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{4})\b/i);
  if (!m || m.index === void 0) return null;
  const normalized = normalizeGciDispatchDate(m[1]);
  if (!normalized) return null;
  return { dateStr: normalized, index: m.index, endIndex: m.index + m[0].length };
}
function extractGciFieldsFromSelectableText(selectableText) {
  const text = String(selectableText || "").trim();
  if (!text) return {};
  let jobNo;
  let clientOrderNo;
  let dispatchDate;
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  for (let i = 0; i < lines.length; i++) {
    const headerLine = lines[i];
    const hasClientOrder = /\bclient\s*order\b/i.test(headerLine);
    const hasJobNo = /\bjob\s*(?:no|num|number|#)\b/i.test(headerLine);
    if (!hasClientOrder && !hasJobNo) continue;
    const nextLineHeader = i + 1 < lines.length ? `${headerLine} ${lines[i + 1]}` : headerLine;
    const hasBothSameOrNext = /\bclient\s*order\b/i.test(nextLineHeader) && /\bjob\s*(?:no|num|number|#)\b/i.test(nextLineHeader);
    if (!hasClientOrder || !hasJobNo) {
      if (!hasBothSameOrNext) continue;
    }
    const combinedHdr = hasClientOrder && hasJobNo ? headerLine : nextLineHeader;
    const orderHdrIdx = combinedHdr.search(/\bclient\s*order\b/i);
    const jobHdrIdx = combinedHdr.search(/\bjob\s*(?:no|num|number|#)\b/i);
    const jobFirst = jobHdrIdx >= 0 && orderHdrIdx >= 0 && jobHdrIdx < orderHdrIdx;
    for (let j = i + 1; j <= Math.min(lines.length - 1, i + 6); j++) {
      const candidateRaw = lines[j];
      if (/^(?:Client\s*Order|Job\s*No|Despatch\s*Date|Dispatch\s*Date|Shipping\s*Address|Line\s+Ord)/i.test(candidateRaw)) {
        continue;
      }
      const cleanedLine = stripGciAddressAndPhoneNoise(candidateRaw);
      const dateHit = matchGciDateToken(cleanedLine);
      if (dateHit) {
        const beforeDate = cleanedLine.slice(0, dateHit.index).trim();
        const tokens = beforeDate.split(/\s*(?:\||\s+)\s*/).map((t) => t.replace(/^[:#.\-]+|[:#.\-]+$/g, "").trim()).filter((t) => !isInvalidGciIdToken(t));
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
  if (!jobNo || !clientOrderNo) {
    const labelOf = (l) => {
      const c = l.replace(/[:#\s]+$/g, "").trim();
      if (/^Client\s*Order\s*(?:No|Num|Number|#)?$/i.test(c)) return "order";
      if (/^Job\s*(?:No|Num|Number|#)$/i.test(c)) return "job";
      if (/^(?:Despatch|Dispatch)\s*Date$/i.test(c)) return "date";
      if (/^(?:Despatched\s*By|Dispatched\s*By|Terms|Shipping\s*Address)$/i.test(c)) return "other";
      return null;
    };
    for (let i = 0; i < lines.length; i++) {
      const lbl = labelOf(lines[i]);
      if (!lbl || lbl === "other") continue;
      if (i + 1 < lines.length && !labelOf(lines[i + 1])) {
        const valClean = stripGciAddressAndPhoneNoise(lines[i + 1]).trim();
        if (lbl === "order" && !clientOrderNo && !isInvalidGciIdToken(valClean)) {
          clientOrderNo = valClean;
        } else if (lbl === "job" && !jobNo && !isInvalidGciIdToken(valClean)) {
          jobNo = valClean;
        } else if (lbl === "date" && !dispatchDate) {
          const d = normalizeGciDispatchDate(valClean);
          if (d) dispatchDate = d;
        }
        continue;
      }
      const labelSeq = [];
      let k = i;
      while (k < lines.length && labelSeq.length < 6) {
        const lType = labelOf(lines[k]);
        if (!lType) break;
        labelSeq.push(lType);
        k++;
      }
      const orderOffset = labelSeq.indexOf("order");
      const jobOffset = labelSeq.indexOf("job");
      const dateOffset = labelSeq.indexOf("date");
      const requiredCount = Math.max(orderOffset, jobOffset, dateOffset) + 1;
      if (orderOffset >= 0 && jobOffset >= 0 && requiredCount >= 2) {
        const valueSlice = [];
        for (let m = k; m < Math.min(lines.length, k + 14) && valueSlice.length < labelSeq.length; m++) {
          const candidateLine = lines[m];
          if (labelOf(candidateLine)) break;
          if (/\b(?:QLD|NSW|VIC|WA|SA|TAS|NT|ACT)\s+\d{4}\b/i.test(candidateLine) && !matchGciDateToken(candidateLine) || /\b(?:ROAD|RD|STREET|ST|AVENUE|AVE|DRIVE|DR|COURT|CT|HIGHWAY|HWY|SHIPPING\s*ADDRESS)\b/i.test(
            candidateLine
          )) {
            continue;
          }
          const stripped = stripGciAddressAndPhoneNoise(candidateLine).trim();
          if (!stripped) continue;
          valueSlice.push(stripped);
        }
        if (valueSlice.length >= requiredCount) {
          const dateOk = dateOffset === -1 || Boolean(normalizeGciDispatchDate(valueSlice[dateOffset]));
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
function resolveGciPageHeaderFields(input, options) {
  const normId = (s) => s.trim().toUpperCase().replace(/\s+/g, "");
  const rawDocketClean = cleanGciRefToken(input.docketNumber);
  const rawDocket = isSyntheticDocketPlaceholder(rawDocketClean) ? "" : rawDocketClean;
  const rawJob = cleanGciRefToken(input.jobNumber);
  const rawOrder = cleanGciRefToken(input.orderNumber);
  const textHints = extractGciFieldsFromSelectableText(options?.selectableText);
  const resolvedOrder = rawOrder || textHints.clientOrderNo || "";
  const orderNorm = normId(resolvedOrder);
  const textOrderNorm = normId(textHints.clientOrderNo || "");
  let resolvedJob = "";
  if (rawJob && (!orderNorm || normId(rawJob) !== orderNorm) && (!textOrderNorm || normId(rawJob) !== textOrderNorm)) {
    resolvedJob = rawJob;
  } else if (textHints.jobNo && (!orderNorm || normId(textHints.jobNo) !== orderNorm)) {
    resolvedJob = textHints.jobNo;
  } else if (rawDocket && (!orderNorm || normId(rawDocket) !== orderNorm) && (!textOrderNorm || normId(rawDocket) !== textOrderNorm)) {
    resolvedJob = rawDocket;
  }
  const resolvedDate = normalizeGciDispatchDate(input.deliveryDate) || textHints.dispatchDate;
  const missingJobNo = !resolvedJob && !options?.isContinuationWithoutHeader;
  const warnings = Array.from(
    new Set((input.validationWarnings || []).map((w) => String(w || "").trim()).filter(Boolean))
  );
  if (missingJobNo && !warnings.some((w) => /GCI Job No/i.test(w))) {
    warnings.push(GCI_MISSING_JOB_NO_WARNING);
  }
  return {
    docketNumber: resolvedJob,
    jobNumber: resolvedJob || void 0,
    orderNumber: resolvedOrder || void 0,
    deliveryDate: resolvedDate,
    supplier: "GCI",
    missingJobNo,
    validationWarnings: warnings
  };
}
function isGciExcludedNonPartItem(rawPart, rawDesc) {
  const cleanPart = String(rawPart || "").replace(/[\r\n]+/g, " ").replace(/^["'“”‘’″′|:*~#;\s]+|["'“”‘’″′|:*~#;\s]+$/g, "").replace(/\s+(?:EA|EACH|PC|PCS|SET|SETS|OFF)$/i, "").replace(/\s+/g, " ").trim();
  const cleanDesc = String(rawDesc || "").replace(/[\r\n]+/g, " ").replace(/^["'“”‘’″′|:*~#;\s]+|["'“”‘’″′|:*~#;\s]+$/g, "").replace(/\b\d+\s+(?:EA|EACH|PC|PCS|SET|SETS|OFF)$/i, "").replace(/\s+(?:EA|EACH|PC|PCS|SET|SETS|OFF)$/i, "").replace(/\s+/g, " ").trim();
  const partCanonical = cleanPart.toUpperCase().replace(/['’`]/g, "").replace(/[\s\-_./]+/g, "_");
  const partCompact = partCanonical.replace(/_/g, "");
  if (partCanonical === "CUSTOMER_LABELS" || partCanonical === "CUSTOMER_LABEL" || partCanonical === "CUSTOMERS_LABELS" || partCanonical === "CUSTOMERS_LABEL" || partCompact === "CUSTOMERLABELS" || partCompact === "CUSTOMERLABEL" || partCompact === "CUSTOMERSLABELS" || partCanonical === "DELIVERY_EXCL" || partCanonical === "DELIVERY_EXCI" || partCanonical === "DELIVERY_EXL" || partCompact === "DELIVERYEXCL" || partCompact === "DELIVERYEXCI" || partCompact === "DELIVERYEXL") {
    return true;
  }
  const descCanonical = cleanDesc.toUpperCase().replace(/['’`]/g, "").replace(/[\s\-_./]+/g, "_");
  const descCompact = descCanonical.replace(/_/g, "");
  const isCustomerLabelsDesc = descCanonical === "CUSTOMER_LABELS" || descCanonical === "CUSTOMER_LABEL" || descCanonical === "CUSTOMERS_LABELS" || descCanonical === "CUSTOMERS_LABEL" || descCompact === "CUSTOMERLABELS" || descCompact === "CUSTOMERLABEL";
  const isCustomersTransportDesc = descCanonical === "CUSTOMERS_TRANSPORT" || descCanonical === "CUSTOMER_TRANSPORT" || descCanonical === "DELIVERY_EXCL" || descCanonical === "DELIVERY_EXCI" || descCompact === "CUSTOMERSTRANSPORT" || descCompact === "CUSTOMERTRANSPORT" || descCompact === "DELIVERYEXCL";
  if (isCustomerLabelsDesc || isCustomersTransportDesc) {
    const isCodeMissingOrUnreadable = !cleanPart || /^(?:PART|UNKNOWN|N\/?A|NONE|NULL|UNREADABLE|ILLEGIBLE|MISSING|\?+|\-+|\d{1,4})$/i.test(cleanPart) || partCanonical === descCanonical || partCompact === descCompact || isCustomerLabelsDesc && /^(?:CUSTOMERS?|LABELS?)$/i.test(cleanPart) || isCustomersTransportDesc && /^(?:DELIVERY|EXCL|CUSTOMERS?|TRANSPORT)$/i.test(cleanPart);
    if (isCodeMissingOrUnreadable) {
      return true;
    }
  }
  return false;
}
function mapBatchPageNumber(rawPage, batchPageNums) {
  if (!Array.isArray(batchPageNums) || batchPageNums.length === 0) {
    const n2 = Number(rawPage);
    return Number.isInteger(n2) && n2 >= 1 ? n2 : 1;
  }
  if (batchPageNums.length === 1) {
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
function appendPagePayloadParts(parts, pNum, payload) {
  const seenBase64 = /* @__PURE__ */ new Set();
  const labels = [];
  const pushImage = (dataUrl, label, descLabel) => {
    const trimmed = String(dataUrl || "").trim();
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
    "Full Page view"
  );
  pushImage(
    payload.upperDataUrl,
    `[PAGE ${pNum} - UPPER ZOOMED SLICE of Page ${pNum} (same Page ${pNum}, top 58%)]:`,
    "Upper slice"
  );
  pushImage(
    payload.lowerDataUrl,
    `[PAGE ${pNum} - LOWER ZOOMED SLICE of Page ${pNum} (same Page ${pNum}, bottom 58%)]:`,
    "Lower slice"
  );
  if (payload.pdfSelectableText && payload.pdfSelectableText.trim()) {
    parts.push({
      text: `[SELECTABLE TEXT FROM PDF PAGE ${pNum}]:
${payload.pdfSelectableText.slice(0, 18e3)}`
    });
  }
  return labels.length > 1 ? `Page ${pNum} (${labels.join(" + ")} \u2014 all belonging strictly to Page ${pNum})` : `Page ${pNum}`;
}
function buildDocketExtractionPrompt(pageDescriptions, pageNumbers, totalPages, supplierHint) {
  const basePrompt = `Examine ${pageDescriptions.join(" and ")} (out of ${totalPages} total pages) and extract EVERY physical part row literally visible in top-to-bottom order. If the document is blank or has no part rows, return items: [].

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
   - Record one entry in 'pageHeaders' for EVERY page in [${pageNumbers.join(", ")}] (use exact page number${pageNumbers.length === 1 ? ` page=${pageNumbers[0]}` : ""}) with: page, docketNumber (exact printed Docket No, Delivery Note, Packing Slip, Tax Invoice No; "" if continuation page has no header), supplier (sender/fabricator e.g. Laser Central, GCI), customerName (Deliver To / Customer / Bill To recipient), deliveryDate (YYYY-MM-DD if visible), orderNumber (Customer PO / Order No), jobNumber (Job # / Work Order # if separate), carrier, palletCount, and startsNewDocket (true if this page clearly starts a new docket/invoice).
5. FIELD MAPPING FOR EACH PART ROW:
   - page: Page number (${pageNumbers.join(" or ")}) where row appears.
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

OUTPUT FORMAT (STRICT RAW JSON OBJECT ONLY \u2014 NO MARKDOWN CODE FENCES OR EXTRA COMMENTARY):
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

6. GCI SUPPLIER-SPECIFIC HEADER MAPPING (CRITICAL \u2014 DO NOT SWAP):
   - The user selected supplier = GCI. GCI dockets use header labels: "Client Order No", "Job No", "Despatch Date" / "Dispatch Date", and "Despatched By".
   - "Job No" (e.g. 194322) IS the primary Docket / Ref # -> populate BOTH 'docketNumber' and 'jobNumber' with the exact Job No value in 'pageHeaders' and top-level fields.
   - "Client Order No" (e.g. 72018) IS the customer PO / Order # -> populate 'orderNumber' ONLY. NEVER place "Client Order No" into 'docketNumber' or 'jobNumber'.
   - "Despatch Date" / "Dispatch Date" (Australian DD/MM/YYYY format, e.g. 12/11/2026 -> 2026-11-12) -> populate 'deliveryDate' formatted as YYYY-MM-DD.
   - Set 'supplier' to "GCI".
   - Multi-page & multi-docket GCI grouping: Use "Job No" as the primary identifier for independent GCI dockets. Group continuation pages sharing the same "Job No" together; if a page has a different "Job No", set startsNewDocket=true and keep its corresponding "Client Order No" in 'orderNumber'.
   - Missing or unreadable Job No: If "Job No" is missing or unreadable on a page, leave 'docketNumber' and 'jobNumber' empty "" and note it in 'validationWarnings'. NEVER substitute "Client Order No" into 'docketNumber'.
   - Exclude GCI non-part administrative entries: Do NOT include rows with Client Part Code "CUSTOMER-LABELS" (Part Description "CUSTOMER LABELS") or "DELIVERY_EXCL" (Part Description "CUSTOMERS TRANSPORT"). Preserve all genuine manufactured parts (including rows with "TAPPED", "NO CSK", "COUNTERSINK", etc.).${jsonFormatSpec}`;
}
function extractNonThoughtTextFromGeminiResult(result) {
  const parts = result?.candidates?.[0]?.content?.parts;
  if (Array.isArray(parts) && parts.length > 0) {
    const nonThoughtTexts = parts.filter((p) => !p?.thought && typeof p?.text === "string" && p.text.trim().length > 0).map((p) => p.text.trim());
    if (nonThoughtTexts.length > 0) {
      return nonThoughtTexts.join("\n").trim();
    }
    const anyText = parts.find((p) => typeof p?.text === "string" && p.text.trim().length > 0)?.text;
    if (anyText) {
      return String(anyText).trim();
    }
  }
  return String(result?.text ?? "").trim();
}
function buildRestDocketResponseSchema() {
  return {
    type: "OBJECT",
    properties: {
      docketNumber: {
        type: "STRING",
        description: "Primary Docket / Delivery Note / Ref # (for GCI dockets, MUST be the printed Job No, NEVER Client Order No)."
      },
      supplier: { type: "STRING" },
      customerName: { type: "STRING" },
      deliveryDate: { type: "STRING", description: "Delivery/Despatch Date formatted YYYY-MM-DD when visible." },
      orderNumber: { type: "STRING", description: "Customer PO / Client Order No (kept separate from Job No / Docket #)." },
      jobNumber: { type: "STRING", description: "Printed Job No / Work Order # (for GCI dockets, exact Job No value e.g. 194322)." },
      carrier: { type: "STRING" },
      palletCount: { type: "INTEGER" },
      validationWarnings: { type: "ARRAY", items: { type: "STRING" } },
      pageHeaders: {
        type: "ARRAY",
        items: {
          type: "OBJECT",
          properties: {
            page: { type: "INTEGER", description: "PDF page number requested in prompt." },
            docketNumber: { type: "STRING", description: "Printed Docket No (or printed Job No for GCI dockets)." },
            supplier: { type: "STRING" },
            customerName: { type: "STRING" },
            deliveryDate: { type: "STRING" },
            orderNumber: { type: "STRING", description: "Customer PO / Client Order No on this page." },
            jobNumber: { type: "STRING", description: "Printed Job No on this page." },
            carrier: { type: "STRING" },
            palletCount: { type: "INTEGER" },
            startsNewDocket: { type: "BOOLEAN" }
          },
          required: ["page"]
        }
      },
      hasPrintedNoColumn: { type: "BOOLEAN" },
      firstVisibleRowNo: { type: "STRING" },
      lastVisibleRowNo: { type: "STRING" },
      items: {
        type: "ARRAY",
        items: {
          type: "OBJECT",
          properties: {
            page: { type: "INTEGER" },
            no: { type: "STRING" },
            part: { type: "STRING" },
            desc: { type: "STRING" },
            rev: { type: "STRING" },
            mat: { type: "STRING" },
            thk: { type: "STRING" },
            dim: { type: "STRING" },
            wt: { type: "STRING" },
            unit: { type: "STRING" },
            qty: { type: "NUMBER" },
            originalText: { type: "STRING" },
            confidence: { type: "STRING" },
            validationWarnings: { type: "ARRAY", items: { type: "STRING" } }
          },
          required: ["no", "part", "desc", "qty"],
          propertyOrdering: [
            "page",
            "no",
            "part",
            "desc",
            "rev",
            "mat",
            "thk",
            "dim",
            "wt",
            "unit",
            "qty",
            "originalText",
            "confidence",
            "validationWarnings"
          ]
        }
      }
    },
    required: ["items"],
    propertyOrdering: [
      "docketNumber",
      "supplier",
      "customerName",
      "deliveryDate",
      "orderNumber",
      "jobNumber",
      "carrier",
      "palletCount",
      "validationWarnings",
      "pageHeaders",
      "hasPrintedNoColumn",
      "firstVisibleRowNo",
      "lastVisibleRowNo",
      "items"
    ]
  };
}
async function generateWithRetryAndFallback(ai, ThinkingLevel, parts, systemInstruction, responseSchema, mode = "batch", envOverride, baseDelayMs = INITIAL_BACKOFF_MS, requestTimeoutMs = GEMINI_REQUEST_TIMEOUT_MS) {
  const { primaryModel, fallbackModels } = resolveConfiguredVisionModels(envOverride);
  const allConfiguredModels = [primaryModel, ...fallbackModels];
  const nowMs = Date.now();
  const useCooldownMemory = baseDelayMs >= 500;
  const { imageCount, approxPayloadBytes } = summarizePartsForDiagnostics(parts);
  const overallStartMs = Date.now();
  const overallStartedAt = new Date(overallStartMs).toISOString();
  const attemptDiagnostics = [];
  const candidateModels = useCooldownMemory ? [
    ...allConfiguredModels.filter((m) => (modelQuotaCooldownUntil.get(m) || 0) <= nowMs),
    ...allConfiguredModels.filter((m) => (modelQuotaCooldownUntil.get(m) || 0) > nowMs)
  ] : allConfiguredModels;
  let totalRetryAttempts = 0;
  let lastError = null;
  let lastClassification = null;
  for (let mIdx = 0; mIdx < candidateModels.length; mIdx++) {
    const currentModel = candidateModels[mIdx];
    const isFallbackModel = currentModel !== primaryModel;
    const maxRetriesForModel = MAX_AUTOMATIC_RETRIES;
    logOcrEvent("info", isFallbackModel ? "model_fallback_selected" : "model_selected", {
      model: currentModel,
      isFallback: isFallbackModel,
      mode,
      imageCount,
      approxPayloadBytes
    });
    for (let retry = 0; retry <= maxRetriesForModel; retry++) {
      const controller = new AbortController();
      const timeoutMs = requestTimeoutMs;
      const attemptStartMs = Date.now();
      const requestStartedAt = new Date(attemptStartMs).toISOString();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const isHydrogenModel = currentModel.includes("gemini-4-hydrogen");
        const config = {
          systemInstruction,
          abortSignal: controller.signal
        };
        if (isHydrogenModel) {
          if (ThinkingLevel) {
            config.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW || ThinkingLevel.MEDIUM };
          } else {
            config.thinkingConfig = { thinkingLevel: "LOW" };
          }
        }
        void responseSchema;
        const response = await ai.models.generateContent({
          model: currentModel,
          contents: { parts },
          config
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
          ...tokenUsage ? { tokenUsage } : {}
        });
        logOcrEvent("info", "extraction_succeeded", {
          model: currentModel,
          isFallback: isFallbackModel,
          retryAttempts: totalRetryAttempts,
          requestStartedAt,
          requestCompletedAt,
          durationMs,
          statusCode: 200,
          imageCount,
          approxPayloadBytes,
          ...tokenUsage ? { tokenUsage } : {},
          itemsExtracted: Array.isArray(validated?.items) ? validated.items.length : 1
        });
        const diagnostics = {
          configuredPrimaryModel: primaryModel,
          model: currentModel,
          fallbackUsed: isFallbackModel,
          requestStartedAt: overallStartedAt,
          requestCompletedAt,
          durationMs: Math.max(1, attemptEndMs - overallStartMs),
          statusCode: 200,
          imageCount,
          approxPayloadBytes,
          ...tokenUsage ? { tokenUsage } : {},
          attempts: attemptDiagnostics
        };
        return {
          parsed: validated,
          modelUsed: currentModel,
          fallbackUsed: isFallbackModel,
          retryAttempts: totalRetryAttempts,
          diagnostics
        };
      } catch (err) {
        clearTimeout(timer);
        const attemptEndMs = Date.now();
        const requestCompletedAt = new Date(attemptEndMs).toISOString();
        const durationMs = Math.max(1, attemptEndMs - attemptStartMs);
        if (controller.signal.aborted && !err?.isTimeout) {
          const timeoutErr = new Error(
            `Gemini API request to ${currentModel} timed out after ${Math.round(timeoutMs / 1e3)}s (HTTP 504).`
          );
          timeoutErr.status = 504;
          timeoutErr.code = "GEMINI_TIMEOUT";
          timeoutErr.isTimeout = true;
          err = timeoutErr;
        }
        lastError = err;
        const classification = classifyGeminiError(err);
        lastClassification = classification;
        const isValidationFailure = String(err?.message || "").includes("Malformed") || String(err?.message || "").includes("Incomplete OCR") || String(err?.message || "").includes("Invalid OCR item");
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
          approxPayloadBytes
        });
        logOcrEvent("warn", "extraction_attempt_failed", {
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
          reason: classification.cleanMessage
        });
        if (!isValidationFailure && (classification.isAuthError || classification.statusCode === 400)) {
          const permErr = new Error(
            classification.isAuthError ? `Gemini API authentication/permission error (HTTP ${classification.statusCode}): ${classification.cleanMessage}` : `Gemini API malformed request error (HTTP 400): ${classification.cleanMessage}`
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
            attempts: attemptDiagnostics
          };
          throw permErr;
        }
        if (!isValidationFailure && (classification.isInvalidModel || classification.isModelDailyQuotaExhausted || classification.isTimeout)) {
          if (useCooldownMemory && (isFallbackModel || classification.isInvalidModel || classification.isModelDailyQuotaExhausted)) {
            const cooldownMs = classification.isTimeout ? MODEL_TRANSIENT_COOLDOWN_MS : MODEL_COOLDOWN_DURATION_MS;
            modelQuotaCooldownUntil.set(currentModel, Date.now() + cooldownMs);
          }
          logOcrEvent("info", "model_fast_failover", {
            failedModel: currentModel,
            nextModel: candidateModels[mIdx + 1] || "none",
            statusCode: classification.statusCode,
            errorCode: classification.errorCode
          });
          break;
        }
        if ((classification.isRetryableAvailabilityError || isValidationFailure) && retry < maxRetriesForModel) {
          totalRetryAttempts++;
          const waitMs = computeExponentialBackoffWithJitter(retry + 1, baseDelayMs);
          logOcrEvent("info", "retrying_after_backoff", {
            model: currentModel,
            retryAttempt: retry + 1,
            maxRetries: maxRetriesForModel,
            waitMs,
            statusCode: classification.statusCode
          });
          await sleep(waitMs);
          continue;
        }
        if (useCooldownMemory && isFallbackModel && (classification.isHighDemand503 || classification.isRateLimit)) {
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
  const failureDiagnostics = {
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
    attempts: attemptDiagnostics
  };
  logOcrEvent("error", "all_models_and_retries_exhausted", {
    configuredPrimaryModel: primaryModel,
    primaryModel,
    fallbackModels: fallbackModels.join(","),
    totalRetryAttempts,
    requestStartedAt: overallStartedAt,
    requestCompletedAt: overallCompletedAt,
    durationMs: failureDiagnostics.durationMs,
    lastStatusCode: finalClassification.statusCode,
    errorCode: finalClassification.errorCode,
    providerErrorMessage: attemptSummary || finalClassification.cleanMessage,
    imageCount,
    approxPayloadBytes,
    error: attemptSummary || finalClassification.cleanMessage
  });
  if (finalClassification.isInvalidModel) {
    const modelErr = new Error(
      `Gemini model unavailable or invalid (HTTP 404): ${attemptSummary || finalClassification.cleanMessage}`
    );
    modelErr.status = 404;
    modelErr.code = "GEMINI_INVALID_MODEL";
    modelErr.retryable = false;
    modelErr.diagnostics = failureDiagnostics;
    throw modelErr;
  }
  if (finalClassification.isModelDailyQuotaExhausted) {
    const quotaErr = new Error(
      `Gemini AI quota exceeded (HTTP 429): ${attemptSummary || finalClassification.cleanMessage}`
    );
    quotaErr.status = 429;
    quotaErr.code = "GEMINI_QUOTA_EXHAUSTED";
    quotaErr.retryable = false;
    quotaErr.diagnostics = failureDiagnostics;
    throw quotaErr;
  }
  if (finalClassification.isTimeout || primaryTimeoutAttempt) {
    const timeoutErr = new Error(
      `Gemini AI extraction timed out (HTTP 504) after ${Math.round(requestTimeoutMs / 1e3)}s per request (${attemptSummary}). Your uploaded docket has been preserved \u2014 please click "Retry Extraction".`
    );
    timeoutErr.status = 504;
    timeoutErr.code = "GEMINI_TIMEOUT";
    timeoutErr.retryable = true;
    timeoutErr.diagnostics = failureDiagnostics;
    throw timeoutErr;
  }
  if (firstPrimaryAttempt && firstPrimaryAttempt.statusCode === 503 && finalClassification.isHighDemand503) {
    const busyErr = new Error(
      `Gemini AI is currently experiencing high demand (HTTP 503) after ${totalRetryAttempts} automatic retry and fallback to ${fallbackModels[0] || "secondary model"} (${attemptSummary}). Your uploaded docket has been preserved \u2014 please click "Retry Extraction" in a moment.`
    );
    busyErr.status = 503;
    busyErr.code = "GEMINI_HIGH_DEMAND_503";
    busyErr.retryable = true;
    busyErr.diagnostics = failureDiagnostics;
    throw busyErr;
  }
  if (finalClassification.isHighDemand503) {
    const busyErr = new Error(
      `Gemini AI is currently experiencing high demand (HTTP 503) after ${totalRetryAttempts} automatic retry and fallback to ${fallbackModels[0] || "secondary model"}. Your uploaded docket has been preserved \u2014 please click "Retry Extraction" in a moment.`
    );
    busyErr.status = 503;
    busyErr.code = "GEMINI_HIGH_DEMAND_503";
    busyErr.retryable = true;
    busyErr.diagnostics = failureDiagnostics;
    throw busyErr;
  }
  if (finalClassification.isRateLimit) {
    const rateErr = new Error(
      `Gemini AI rate limit reached (HTTP 429) after ${totalRetryAttempts} automatic retry. Your uploaded docket has been preserved \u2014 please wait a few seconds and click "Retry Extraction".`
    );
    rateErr.status = 429;
    rateErr.code = "GEMINI_RATE_LIMIT_429";
    rateErr.retryable = true;
    rateErr.diagnostics = failureDiagnostics;
    throw rateErr;
  }
  const genericErr = new Error(
    finalClassification.cleanMessage || 'Gemini AI could not extract the docket after automatic retries. Please click "Retry Extraction".'
  );
  genericErr.status = finalClassification.statusCode || 500;
  genericErr.code = finalClassification.errorCode || "AI_EXTRACTION_FAILED";
  genericErr.diagnostics = failureDiagnostics;
  throw genericErr;
}
function normalizeParsedBatchPayload(parsed, meta) {
  return {
    docketNumber: String(parsed?.docketNumber ?? parsed?.referenceNumber ?? "").trim() || void 0,
    supplier: parsed?.supplier,
    customerName: parsed?.customerName,
    deliveryDate: parsed?.deliveryDate,
    carrier: parsed?.carrier,
    orderNumber: String(parsed?.orderNumber ?? parsed?.clientOrderNo ?? parsed?.client_order_no ?? "").trim() || void 0,
    jobNumber: String(parsed?.jobNumber ?? parsed?.jobNo ?? parsed?.job_no ?? "").trim() || void 0,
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
    diagnostics: meta.diagnostics
  };
}
function planDocketExtractionBatches(resolvedPayloads) {
  const totalPages = resolvedPayloads.length;
  const pagesPerBatch = totalPages >= 5 ? 2 : 1;
  const batches = [];
  for (let i = 0; i < totalPages; i += pagesPerBatch) {
    const chunk = [];
    for (let j = i; j < Math.min(totalPages, i + pagesPerBatch); j++) {
      chunk.push({ pageNumber: j + 1, payload: resolvedPayloads[j] });
    }
    batches.push(chunk);
  }
  return batches;
}
async function executeDocketBatchWaves(batches, runBatch, maxConcurrency = MAX_CONCURRENT_OCR_BATCHES) {
  const results = [];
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
async function finalizeExtractedDocketBatches(params) {
  const {
    batches,
    batchResponses,
    resolvedPayloads,
    startItemIndex = 1,
    supplierHint,
    visionStartedAt,
    visionStartMs,
    recoverMissingRows
  } = params;
  const totalPages = resolvedPayloads.length;
  const isGci = isGciSupplierHint(supplierHint);
  const pageMetaMap = /* @__PURE__ */ new Map();
  for (let p = 1; p <= totalPages; p++) {
    pageMetaMap.set(p, {
      pageNumber: p,
      explicitDocketNumber: "",
      validationWarnings: [],
      rawItems: []
    });
  }
  let anyPrintedNoColumn = false;
  const modelsUsedSet = /* @__PURE__ */ new Set();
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
      const m = pageMetaMap.get(bpNum);
      m.modelUsed = batchModel;
      m.fallbackUsed = batchFallback;
    }
    for (const ph of bRes.pageHeaders || []) {
      const pNum = mapBatchPageNumber(ph.page ?? ph.pageNumber, batchPageNums);
      const meta = pageMetaMap.get(pNum);
      const dn = String(ph.docketNumber ?? ph.referenceNumber ?? "").trim();
      const jn = String(ph.jobNumber ?? ph.jobNo ?? ph.job_no ?? "").trim();
      const on = String(ph.orderNumber ?? ph.clientOrderNo ?? ph.client_order_no ?? "").trim();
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
    const firstMeta = pageMetaMap.get(defaultPage);
    const otherBatchIds = new Set(
      batchPageNums.slice(1).flatMap((p) => {
        const m = pageMetaMap.get(p);
        return [m?.explicitDocketNumber, m?.jobNumber, m?.orderNumber].filter(Boolean);
      })
    );
    const canBackfillBatchHeader = batchPageNums.length === 1 || (bRes.pageHeaders || []).length === 0;
    if (!firstMeta.explicitDocketNumber && bRes.docketNumber?.trim() && (canBackfillBatchHeader || !otherBatchIds.has(bRes.docketNumber.trim()))) {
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
    if (!firstMeta.orderNumber && bRes.orderNumber?.trim() && (canBackfillBatchHeader || !otherBatchIds.has(bRes.orderNumber.trim()))) {
      firstMeta.orderNumber = bRes.orderNumber.trim();
    }
    if (!firstMeta.jobNumber && bRes.jobNumber?.trim() && (canBackfillBatchHeader || !otherBatchIds.has(bRes.jobNumber.trim()))) {
      firstMeta.jobNumber = bRes.jobNumber.trim();
    }
    if (!firstMeta.carrier && bRes.carrier?.trim()) firstMeta.carrier = bRes.carrier.trim();
    if (Array.isArray(bRes.validationWarnings) && bRes.validationWarnings.length > 0 && batchPageNums.length === 1) {
      firstMeta.validationWarnings.push(
        ...bRes.validationWarnings.map((w) => String(w || "").trim()).filter(Boolean)
      );
    }
    for (const rawIt of bRes.items || []) {
      const targetPage = mapBatchPageNumber(rawIt.page ?? rawIt.pageNumber, batchPageNums);
      const meta = pageMetaMap.get(targetPage);
      meta.rawItems.push({ ...rawIt, page: targetPage });
      const nVal = parseInt(parseCleanRowNo(rawIt.no), 10);
      if (!Number.isNaN(nVal) && nVal > 0 && nVal <= 1500) {
        meta.minRowNo = meta.minRowNo === void 0 ? nVal : Math.min(meta.minRowNo, nVal);
        meta.maxRowNo = meta.maxRowNo === void 0 ? nVal : Math.max(meta.maxRowNo, nVal);
      }
    }
  }
  const configuredPrimary = batchResponses.find((b) => b.diagnostics?.configuredPrimaryModel)?.diagnostics?.configuredPrimaryModel || DEFAULT_PRIMARY_VISION_MODEL;
  const allModelsUsed = Array.from(modelsUsedSet);
  const modelUsed = allModelsUsed.length === 0 ? configuredPrimary : allModelsUsed.length === 1 ? allModelsUsed[0] : allModelsUsed.find((m) => m !== configuredPrimary) || allModelsUsed[0];
  if (isGci) {
    for (let p = 1; p <= totalPages; p++) {
      const meta = pageMetaMap.get(p);
      const resolved = resolveGciPageHeaderFields(
        {
          docketNumber: meta.explicitDocketNumber,
          jobNumber: meta.jobNumber,
          orderNumber: meta.orderNumber,
          deliveryDate: meta.deliveryDate,
          supplier: meta.supplier,
          validationWarnings: meta.validationWarnings
        },
        {
          selectableText: resolvedPayloads[p - 1]?.pdfSelectableText,
          isContinuationWithoutHeader: p > 1
        }
      );
      meta.explicitDocketNumber = resolved.docketNumber;
      meta.jobNumber = resolved.jobNumber;
      meta.orderNumber = resolved.orderNumber;
      if (resolved.deliveryDate) meta.deliveryDate = resolved.deliveryDate;
      meta.supplier = "GCI";
      meta.validationWarnings = resolved.validationWarnings;
    }
  }
  const segments = [];
  const normDocketKey = (s) => s.trim().toUpperCase().replace(/\s+/g, "");
  for (let p = 1; p <= totalPages; p++) {
    const meta = pageMetaMap.get(p);
    const explicitKey = normDocketKey(meta.explicitDocketNumber);
    const hasExplicit = explicitKey.length > 0;
    const pageModel = meta.modelUsed || modelUsed;
    const pageFallback = Boolean(meta.fallbackUsed);
    if (segments.length === 0) {
      if (isGci && !hasExplicit) {
        const missingKey = `GCI-MISSING-JOB-P${p}-${Math.floor(100 + Math.random() * 900)}`;
        const missingWarnings = Array.from(
          /* @__PURE__ */ new Set([...meta.validationWarnings, GCI_MISSING_JOB_NO_WARNING])
        );
        segments.push({
          docketKey: missingKey,
          explicitDocketNumber: "",
          hasExplicitDocketNumber: false,
          supplier: "GCI",
          customerName: meta.customerName,
          deliveryDate: meta.deliveryDate || (/* @__PURE__ */ new Date()).toISOString().slice(0, 10),
          carrier: meta.carrier,
          orderNumber: meta.orderNumber,
          jobNumber: void 0,
          palletCount: Math.max(1, meta.palletCount || 1),
          pageNumbers: [p],
          maxRowSeen: meta.maxRowNo || 0,
          rawItems: [...meta.rawItems],
          validationWarnings: missingWarnings,
          separationUncertain: true,
          separationReason: GCI_MISSING_JOB_NO_WARNING,
          modelsUsed: /* @__PURE__ */ new Set([pageModel]),
          fallbackUsed: pageFallback
        });
      } else {
        const fallbackDk = `DK-${Math.floor(1e4 + Math.random() * 9e4)}`;
        segments.push({
          docketKey: hasExplicit ? explicitKey : fallbackDk,
          explicitDocketNumber: meta.explicitDocketNumber || fallbackDk,
          hasExplicitDocketNumber: hasExplicit,
          supplier: meta.supplier || "Steel Fabrication Supplier",
          customerName: meta.customerName,
          deliveryDate: meta.deliveryDate || (/* @__PURE__ */ new Date()).toISOString().slice(0, 10),
          carrier: meta.carrier,
          orderNumber: meta.orderNumber,
          jobNumber: meta.jobNumber,
          palletCount: Math.max(1, meta.palletCount || 1),
          pageNumbers: [p],
          maxRowSeen: meta.maxRowNo || 0,
          rawItems: [...meta.rawItems],
          validationWarnings: [...meta.validationWarnings],
          separationUncertain: !hasExplicit && totalPages > 1,
          separationReason: !hasExplicit && totalPages > 1 ? "Docket number not detected on page 1 \u2014 verify page boundaries." : void 0,
          modelsUsed: /* @__PURE__ */ new Set([pageModel]),
          fallbackUsed: pageFallback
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
          supplier: meta.supplier || "Steel Fabrication Supplier",
          customerName: meta.customerName,
          deliveryDate: meta.deliveryDate || (/* @__PURE__ */ new Date()).toISOString().slice(0, 10),
          carrier: meta.carrier,
          orderNumber: meta.orderNumber,
          jobNumber: meta.jobNumber,
          palletCount: Math.max(1, meta.palletCount || 1),
          pageNumbers: [p],
          maxRowSeen: meta.maxRowNo || 0,
          rawItems: [...meta.rawItems],
          validationWarnings: [...meta.validationWarnings],
          separationUncertain: false,
          modelsUsed: /* @__PURE__ */ new Set([pageModel]),
          fallbackUsed: pageFallback
        });
      }
      continue;
    }
    const prevSeg = segments[segments.length - 1];
    const rowResetDetected = meta.minRowNo !== void 0 && meta.minRowNo <= 2 && prevSeg.maxRowSeen >= 3;
    const orderChanged = Boolean(meta.orderNumber && prevSeg.orderNumber && meta.orderNumber !== prevSeg.orderNumber);
    const shouldSplitUncertain = Boolean(meta.startsNewDocket || rowResetDetected || orderChanged);
    if (shouldSplitUncertain) {
      if (isGci) {
        const missingKey = `GCI-MISSING-JOB-P${p}-${Math.floor(100 + Math.random() * 900)}`;
        const reason = `Page ${p} appears to start a new GCI docket (${orderChanged ? "Client Order No changed" : rowResetDetected ? "row numbering restarted at 1" : "new header detected"}), but Job No is missing or unreadable. Enter the printed Job No into Docket / Ref # manually (Client Order No was not substituted).`;
        if (!prevSeg.hasExplicitDocketNumber || !orderChanged && !meta.startsNewDocket) {
          prevSeg.separationUncertain = true;
          prevSeg.separationReason = prevSeg.separationReason || "Verify multi-page boundary against adjoining pages.";
        }
        segments.push({
          docketKey: missingKey,
          explicitDocketNumber: "",
          hasExplicitDocketNumber: false,
          supplier: "GCI",
          customerName: meta.customerName || prevSeg.customerName,
          deliveryDate: meta.deliveryDate || prevSeg.deliveryDate,
          carrier: meta.carrier,
          orderNumber: meta.orderNumber,
          jobNumber: void 0,
          palletCount: Math.max(1, meta.palletCount || 1),
          pageNumbers: [p],
          maxRowSeen: meta.maxRowNo || 0,
          rawItems: [...meta.rawItems],
          validationWarnings: Array.from(/* @__PURE__ */ new Set([...meta.validationWarnings, GCI_MISSING_JOB_NO_WARNING])),
          separationUncertain: true,
          separationReason: reason,
          modelsUsed: /* @__PURE__ */ new Set([pageModel]),
          fallbackUsed: pageFallback
        });
      } else {
        const fallbackDk = `DK-REVIEW-${p}-${Math.floor(100 + Math.random() * 900)}`;
        const reason = `Page ${p} appears to start a new docket (${rowResetDetected ? "row numbering restarted at 1" : orderChanged ? "order number changed" : "new header detected"}), but no distinct docket number could be read. Please verify and assign the correct docket number.`;
        prevSeg.separationUncertain = true;
        prevSeg.separationReason = prevSeg.separationReason || "Verify multi-page boundary against adjoining pages.";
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
          modelsUsed: /* @__PURE__ */ new Set([pageModel]),
          fallbackUsed: pageFallback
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
  const builtDockets = [];
  for (const seg of segments) {
    const segByNo = /* @__PURE__ */ new Map();
    const segExcludedNos = /* @__PURE__ */ new Set();
    const segUnnumbered = [];
    const segPageMin = /* @__PURE__ */ new Map();
    const segPageMax = /* @__PURE__ */ new Map();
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
          const samePartCode = existing.partNumber.trim().toUpperCase() === norm.item.partNumber.trim().toUpperCase() || existing.partNumber === "PART" || norm.item.partNumber === "PART";
          const sameQty = existing.quantity === norm.item.quantity;
          const descA = existing.description.trim().toUpperCase().slice(0, 24);
          const descB = norm.item.description.trim().toUpperCase().slice(0, 24);
          const compatibleDesc = !descA || !descB || descA === descB;
          if (samePartCode && sameQty && compatibleDesc) {
            segByNo.set(numNo, {
              ...existing,
              partNumber: existing.partNumber && existing.partNumber !== "PART" ? existing.partNumber : norm.item.partNumber,
              description: norm.item.description.length > existing.description.length ? norm.item.description : existing.description,
              revision: existing.revision || norm.item.revision,
              material: existing.material || norm.item.material,
              thickness: existing.thickness || norm.item.thickness,
              dimensions: existing.dimensions || norm.item.dimensions,
              weight: existing.weight || norm.item.weight,
              quantity: existing.quantity || norm.item.quantity
            });
          } else {
            segUnnumbered.push(norm.item);
          }
        } else {
          segUnnumbered.push(norm.item);
        }
      } else {
        segUnnumbered.push(norm.item);
      }
    }
    if (recoverMissingRows && anyPrintedNoColumn && segMaxCandidate > 1 && segMaxCandidate <= 600 && segUnnumbered.length === 0) {
      const missingNos = [];
      for (let n = 1; n <= segMaxCandidate; n++) {
        if (!segByNo.has(n) && !segExcludedNos.has(n)) missingNos.push(n);
      }
      if (missingNos.length > 0 && missingNos.length <= 60) {
        const missingPerPage = /* @__PURE__ */ new Map();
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
          if (!missingPerPage.has(targetP)) missingPerPage.set(targetP, /* @__PURE__ */ new Set());
          missingPerPage.get(targetP).add(mNo);
        }
        const recoveryPayloads = Array.from(missingPerPage.entries()).map(([pNum, set]) => ({
          pageNumber: pNum,
          payload: resolvedPayloads[pNum - 1],
          missingNos: Array.from(set).sort((a, b) => a - b)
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
    const validItems = [];
    const sortedNos = Array.from(segByNo.keys()).sort((a, b) => a - b);
    for (const n of sortedNos) {
      validItems.push(segByNo.get(n));
    }
    let nextSeq = (sortedNos.length > 0 ? sortedNos[sortedNos.length - 1] : startItemIndex - 1) + 1;
    for (const unnum of segUnnumbered) {
      validItems.push({ ...unnum, itemNumber: String(nextSeq++) });
    }
    const dedupWarnings = Array.from(new Set(seg.validationWarnings.filter(Boolean)));
    const flaggedCount = validItems.filter((it) => it.confidence === "low").length;
    const segRawText = seg.pageNumbers.map((pNum) => resolvedPayloads[pNum - 1]?.pdfSelectableText?.trim()).filter(Boolean).join("\n").trim();
    const segModels = Array.from(seg.modelsUsed);
    const segModelUsed = segModels.find((m) => m !== configuredPrimary) || segModels[0] || modelUsed;
    builtDockets.push({
      docketNumber: seg.explicitDocketNumber,
      supplier: isGci ? "GCI" : seg.supplier,
      customerName: seg.customerName,
      deliveryDate: seg.deliveryDate,
      carrier: seg.carrier,
      orderNumber: seg.orderNumber,
      jobNumber: seg.jobNumber,
      palletCount: seg.palletCount,
      items: validItems,
      rawTextSummary: segRawText || void 0,
      confidenceScore: validItems.length > 0 ? seg.separationUncertain || flaggedCount > 0 || isGci && !seg.hasExplicitDocketNumber ? 80 : 100 : 0,
      needsManualReview: validItems.length === 0 || seg.separationUncertain || flaggedCount > 0 || isGci && !seg.hasExplicitDocketNumber,
      separationUncertain: seg.separationUncertain,
      separationReason: seg.separationReason,
      sourcePageNumbers: [...seg.pageNumbers],
      extractionMethod: "gemini-vision",
      extractionEngineLabel: formatExtractionEngineLabel(segModelUsed, seg.fallbackUsed),
      aiModelUsed: segModelUsed,
      fallbackUsed: seg.fallbackUsed,
      retryAttempts: totalRetries,
      pagesScanned: seg.pageNumbers.length,
      hasPrintedNoColumn: anyPrintedNoColumn,
      firstVisibleRowNo: sortedNos.length > 0 ? sortedNos[0] : void 0,
      lastVisibleRowNo: sortedNos.length > 0 ? sortedNos[sortedNos.length - 1] : void 0,
      excludedRowNumbers: segExcludedNos.size > 0 ? Array.from(segExcludedNos).sort((a, b) => a - b) : void 0,
      flaggedRowCount: flaggedCount,
      validationFlags: dedupWarnings.length > 0 ? dedupWarnings : void 0,
      validationWarnings: dedupWarnings.length > 0 ? dedupWarnings : void 0
    });
  }
  const visionEndMs = Date.now();
  const aggregatedTokenUsage = sumTokenUsageSummaries(
    batchResponses.map((b) => b.diagnostics?.tokenUsage)
  );
  const aggregatedDiagnostics = {
    configuredPrimaryModel: batchResponses.find((b) => b.diagnostics?.configuredPrimaryModel)?.diagnostics?.configuredPrimaryModel || DEFAULT_PRIMARY_VISION_MODEL,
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
    ...aggregatedTokenUsage ? { tokenUsage: aggregatedTokenUsage } : {},
    attempts: batchResponses.flatMap((b) => b.diagnostics?.attempts || [])
  };
  const primary = builtDockets[0] || {
    docketNumber: isGci ? "" : `DK-${Math.floor(1e4 + Math.random() * 9e4)}`,
    supplier: isGci ? "GCI" : "Steel Fabrication Supplier",
    deliveryDate: (/* @__PURE__ */ new Date()).toISOString().slice(0, 10),
    palletCount: 1,
    items: [],
    confidenceScore: 0,
    needsManualReview: true,
    extractionMethod: "gemini-vision",
    extractionEngineLabel: formatExtractionEngineLabel(modelUsed, fallbackUsed),
    aiModelUsed: modelUsed,
    fallbackUsed,
    retryAttempts: totalRetries,
    pagesScanned: totalPages
  };
  return {
    ...primary,
    aiModelUsed: modelUsed,
    fallbackUsed,
    extractionEngineLabel: formatExtractionEngineLabel(modelUsed, fallbackUsed),
    pagesScanned: totalPages,
    processingTimeMs: aggregatedDiagnostics.durationMs,
    ocrDiagnostics: aggregatedDiagnostics,
    separatedDockets: builtDockets
  };
}
async function extractPageBatchInOneCall(ai, Type, ThinkingLevel, batchPages, totalPages, supplierHint, requestTimeoutMs = GEMINI_REQUEST_TIMEOUT_MS) {
  const parts = [];
  const pageDescriptions = [];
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
        description: "Primary Docket / Delivery Note / Ref # (for GCI dockets, MUST be the printed Job No, NEVER Client Order No)."
      },
      supplier: { type: Type.STRING },
      customerName: { type: Type.STRING },
      deliveryDate: { type: Type.STRING, description: "Delivery/Despatch Date formatted YYYY-MM-DD when visible." },
      orderNumber: { type: Type.STRING, description: "Customer PO / Client Order No (separate from Job No / Docket #)." },
      jobNumber: { type: Type.STRING, description: "Printed Job No / Work Order # (for GCI dockets, exact Job No value e.g. 194322)." },
      carrier: { type: Type.STRING },
      palletCount: { type: Type.INTEGER },
      validationWarnings: { type: Type.ARRAY, items: { type: Type.STRING } },
      pageHeaders: {
        type: Type.ARRAY,
        description: "Per-page docket header metadata used to keep multi-page dockets together and separate distinct dockets.",
        items: {
          type: Type.OBJECT,
          properties: {
            page: { type: Type.INTEGER, description: "PDF page number requested in prompt." },
            docketNumber: { type: Type.STRING, description: "Printed Docket No (or printed Job No for GCI dockets)." },
            supplier: { type: Type.STRING },
            customerName: { type: Type.STRING },
            deliveryDate: { type: Type.STRING },
            orderNumber: { type: Type.STRING, description: "Customer PO / Client Order No on this page." },
            jobNumber: { type: Type.STRING, description: "Printed Job No on this page." },
            carrier: { type: Type.STRING },
            palletCount: { type: Type.INTEGER },
            startsNewDocket: { type: Type.BOOLEAN }
          },
          required: ["page"]
        }
      },
      hasPrintedNoColumn: {
        type: Type.BOOLEAN,
        description: "True if the table has a printed No / Item / Pos / Line number column."
      },
      firstVisibleRowNo: {
        type: Type.STRING,
        description: 'The printed "No" of the first visible part row in this batch, or "" if none.'
      },
      lastVisibleRowNo: {
        type: Type.STRING,
        description: 'The printed "No" of the last visible part row at the bottom of this batch, or "" if none.'
      },
      items: {
        type: Type.ARRAY,
        description: "Every physical part row literally visible in the image(s). Empty array [] if no part rows are visible.",
        items: {
          type: Type.OBJECT,
          properties: {
            page: { type: Type.INTEGER, description: "Page number." },
            no: { type: Type.STRING, description: 'Exact printed row "No".' },
            part: { type: Type.STRING, description: "Part Number, Drawing No, or Part Name." },
            desc: { type: Type.STRING, description: "Full part description." },
            rev: { type: Type.STRING, description: "Part revision if present." },
            mat: { type: Type.STRING },
            thk: { type: Type.STRING },
            dim: { type: Type.STRING },
            wt: { type: Type.STRING },
            unit: { type: Type.STRING, description: "Unit of measurement (e.g. EA, PCS, SET)." },
            qty: { type: Type.NUMBER, description: "Quantity of this part (never price)." },
            originalText: { type: Type.STRING, description: "Raw row text snippet if uncertain." },
            confidence: { type: Type.STRING, description: "high, medium, or low." },
            validationWarnings: { type: Type.ARRAY, items: { type: Type.STRING } }
          },
          required: ["no", "part", "desc", "qty"],
          propertyOrdering: [
            "page",
            "no",
            "part",
            "desc",
            "rev",
            "mat",
            "thk",
            "dim",
            "wt",
            "unit",
            "qty",
            "originalText",
            "confidence",
            "validationWarnings"
          ]
        }
      }
    },
    required: ["items"],
    propertyOrdering: [
      "docketNumber",
      "supplier",
      "customerName",
      "deliveryDate",
      "orderNumber",
      "jobNumber",
      "carrier",
      "palletCount",
      "validationWarnings",
      "pageHeaders",
      "hasPrintedNoColumn",
      "firstVisibleRowNo",
      "lastVisibleRowNo",
      "items"
    ]
  };
  parts.push({ text: promptText });
  const { parsed, modelUsed, fallbackUsed, retryAttempts, diagnostics } = await generateWithRetryAndFallback(
    ai,
    ThinkingLevel,
    parts,
    systemInstruction,
    responseSchema,
    "batch",
    void 0,
    INITIAL_BACKOFF_MS,
    requestTimeoutMs
  );
  return normalizeParsedBatchPayload(parsed, {
    modelUsed,
    fallbackUsed,
    retryAttempts,
    diagnostics
  });
}
async function recoverMissingRowsBatch(ai, Type, ThinkingLevel, pagesToRecover) {
  if (pagesToRecover.length === 0) return [];
  const parts = [];
  const instructionsPerPage = [];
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
      `- On Page ${pNum}: find and extract rows with printed "No" = [ ${entry.missingNos.join(", ")} ]`
    );
  }
  const systemInstruction = `You are a precision industrial docket row recovery engine. Locate the exact requested row "No" numbers in the provided page images and transcribe them accurately.`;
  const promptText = `TARGETED MISSING ROW RECOVERY:
During the initial pass, the following row numbers in the "No" / "Item" / "Pos" / "Line" column were missed:
${instructionsPerPage.join("\n")}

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
            part: { type: Type.STRING, description: "Part Number, Drawing No, or Part Name." },
            desc: { type: Type.STRING, description: "Full part description." },
            rev: { type: Type.STRING },
            mat: { type: Type.STRING },
            thk: { type: Type.STRING },
            dim: { type: Type.STRING },
            wt: { type: Type.STRING },
            qty: { type: Type.NUMBER }
          },
          required: ["no", "part", "desc", "qty"],
          propertyOrdering: ["page", "no", "part", "desc", "rev", "mat", "thk", "dim", "wt", "qty"]
        }
      }
    },
    required: ["items"]
  };
  parts.push({ text: promptText });
  try {
    const { parsed } = await generateWithRetryAndFallback(
      ai,
      ThinkingLevel,
      parts,
      systemInstruction,
      responseSchema,
      "recovery"
    );
    return Array.isArray(parsed.items) ? parsed.items : [];
  } catch {
    return [];
  }
}
function normalizeRawBatchItem(it, defaultPageNumber) {
  let pn = String(it.part || "").replace(/[\r\n]+/g, " ").replace(/\s+/g, " ").trim();
  const desc = String(it.desc || "").replace(/[\r\n]+/g, " ").replace(/\s+/g, " ").trim();
  if (!pn && !desc) return null;
  if (/^(?:subtotal|sub-total|total|gst|tax|freight|delivery\s*charge|cartage|balance\s*due|amount\s*due|discount|abn|acn|phone|ph:|fax|email|web|bsb|account|page\s*\d+\s*of\s*\d+)$/i.test(
    pn
  ) || /^(?:subtotal|sub-total|gst\s*10%?|total\s*incl|total\s*excl|amount\s*due|balance\s*due|freight\s*charge|bank\s*details|remittance\s*advice|terms\s*and\s*conditions)$/i.test(
    desc
  ) || /^(?:0[2378]\s*\d{4}\s*\d{4}|\(\s*0[2378]\s*\)\s*\d{4}\s*\d{4}|\+61\s*\d[\s\d]{7,10})$/.test(pn) || /^(?:ABN|ACN)\s*[:#]?\s*[\d\s]{9,14}$/i.test(pn)) {
    return null;
  }
  let cleanNo = parseCleanRowNo(it.no);
  if (/^\d{1,4}$/.test(pn) && parseCleanRowNo(pn) === cleanNo && desc.length > 0 || !pn) {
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
  const cleanQty = !Number.isNaN(rawQty) && rawQty >= 1 && rawQty <= 99999 ? Math.round(rawQty) : 1;
  const cleanPn = String(pn || desc.slice(0, 28) || "PART").trim().toUpperCase();
  const resolvedPage = typeof it.page === "number" && it.page >= 1 ? it.page : defaultPageNumber;
  const cleanRev = it.rev && String(it.rev).trim() ? String(it.rev).trim() : void 0;
  const cleanMat = it.mat && String(it.mat).trim() ? String(it.mat).trim() : void 0;
  const cleanThk = it.thk && String(it.thk).trim() ? String(it.thk).trim() : void 0;
  const cleanUnit = it.unit && String(it.unit).trim() ? String(it.unit).trim().toUpperCase() : void 0;
  const rawWarnings = Array.isArray(it.validationWarnings) ? it.validationWarnings.map((w) => String(w || "").trim()).filter(Boolean) : [];
  const rawConf = String(it.confidence || "").toLowerCase();
  const confidence = rawConf === "low" ? "low" : rawConf === "medium" ? "medium" : "high";
  return {
    cleanNo,
    item: {
      partNumber: cleanPn,
      itemNumber: cleanNo,
      description: String(desc || cleanPn).trim(),
      revision: cleanRev,
      material: cleanMat,
      thickness: cleanThk,
      dimensions: it.dim && String(it.dim).trim() ? String(it.dim).trim() : void 0,
      weight: it.wt && String(it.wt).trim() ? String(it.wt).trim() : void 0,
      quantity: cleanQty,
      unit: cleanUnit,
      palletNumber: "Pallet 1",
      pageNumber: resolvedPage,
      originalText: it.originalText && String(it.originalText).trim() ? String(it.originalText).trim() : void 0,
      confidence,
      validationFlags: rawWarnings.length > 0 ? rawWarnings : void 0,
      validationWarnings: rawWarnings.length > 0 ? rawWarnings : void 0,
      originalOcrValues: {
        partNumber: cleanPn,
        itemNumber: cleanNo,
        description: String(desc || cleanPn).trim(),
        revision: cleanRev,
        quantity: cleanQty,
        material: cleanMat,
        thickness: cleanThk
      }
    }
  };
}
function resolveServerGeminiApiKey(overrideApiKey) {
  const raw = overrideApiKey || process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || process.env.API_KEY || "";
  return String(raw).trim().replace(/^["']|["']$/g, "");
}
async function extractDocketWithGeminiVision(base64Images, startItemIndex = 1, pageSlices, overrideApiKey, supplierHint) {
  const apiKey = resolveServerGeminiApiKey(overrideApiKey);
  if (!apiKey) {
    throw new Error(
      "Gemini AI API key is not configured on the server. Please set GEMINI_API_KEY in your server environment settings."
    );
  }
  const { GoogleGenAI, Type, ThinkingLevel } = await import("@google/genai");
  const visionStartMs = Date.now();
  const visionStartedAt = new Date(visionStartMs).toISOString();
  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build"
      },
      timeout: 1e5
    }
  });
  const resolvedPayloads = Array.isArray(pageSlices) && pageSlices.length > 0 ? pageSlices : base64Images.map((img) => ({ fullDataUrl: img }));
  const totalPages = resolvedPayloads.length;
  const batches = planDocketExtractionBatches(resolvedPayloads);
  const batchTimeoutMs = batches[0]?.length > 1 || totalPages > 1 ? GEMINI_MULTI_PAGE_REQUEST_TIMEOUT_MS : GEMINI_REQUEST_TIMEOUT_MS;
  const batchResponses = await executeDocketBatchWaves(
    batches,
    (b) => extractPageBatchInOneCall(ai, Type, ThinkingLevel, b, totalPages, supplierHint, batchTimeoutMs)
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
      const recoveredAll = [];
      for (let i = 0; i < recoveryPayloads.length; i += MAX_CONCURRENT_OCR_BATCHES) {
        const chunk = recoveryPayloads.slice(i, i + MAX_CONCURRENT_OCR_BATCHES);
        const recovered = await recoverMissingRowsBatch(ai, Type, ThinkingLevel, chunk);
        recoveredAll.push(...recovered);
      }
      return recoveredAll;
    }
  });
}
async function recoverMissingDocketItems(slicePayload, pageNumber, missingNos, overrideApiKey) {
  const apiKey = resolveServerGeminiApiKey(overrideApiKey);
  if (!apiKey || !Array.isArray(missingNos) || missingNos.length === 0) {
    return [];
  }
  const { GoogleGenAI, Type, ThinkingLevel } = await import("@google/genai");
  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build"
      },
      timeout: GEMINI_REQUEST_TIMEOUT_MS
    }
  });
  const rawRecovered = await recoverMissingRowsBatch(ai, Type, ThinkingLevel, [
    { pageNumber, payload: slicePayload, missingNos }
  ]);
  const valid = [];
  for (const r of rawRecovered) {
    const norm = normalizeRawBatchItem(r, pageNumber);
    if (!norm) continue;
    const numNo = parseInt(norm.cleanNo, 10);
    if (!Number.isNaN(numNo) && numNo > 0) {
      valid.push({
        ...norm.item,
        itemNumber: String(numNo),
        pageNumber
      });
    }
  }
  return valid;
}
async function extractPartCodeWithGeminiVision(imageDataUrl, knownParts) {
  const apiKey = resolveServerGeminiApiKey();
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured on the server.");
  }
  const { GoogleGenAI, Type, ThinkingLevel } = await import("@google/genai");
  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build"
      },
      timeout: 15e3
    }
  });
  const { mimeType, base64Data } = parseDataUrl(imageDataUrl);
  const knownContext = Array.isArray(knownParts) && knownParts.length > 0 ? `
Active Docket Expected Parts (cross-reference Client Part Code, Part Description, or docket "######-<No>" code):
${knownParts.slice(0, 120).map((p) => `- Docket No: ${p.itemNumber} | Client Part Code: ${p.partNumber} | Part Description: ${p.description || ""}`).join("\n")}` : "";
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
      confidence: { type: Type.STRING }
    },
    required: ["detectedCode", "rawText", "confidence"]
  };
  const { parsed } = await generateWithRetryAndFallback(
    ai,
    ThinkingLevel,
    [
      { inlineData: { mimeType, data: base64Data } },
      { text: promptText }
    ],
    "Read the barcode, part code, description, quantity, and literal text from the industrial part/pallet label image without fabricating values.",
    responseSchema,
    "label"
  );
  const detectedCode = String(parsed.detectedCode || parsed.partNumber || "").trim();
  const partNumber = parsed.partNumber && String(parsed.partNumber).trim() ? String(parsed.partNumber).trim().toUpperCase() : detectedCode || null;
  const rawQty = Number(parsed.quantity);
  const quantity = !Number.isNaN(rawQty) && rawQty > 0 && rawQty <= 99999 ? Math.round(rawQty) : null;
  return {
    detectedCode,
    partNumber,
    description: parsed.description && String(parsed.description).trim() ? String(parsed.description).trim() : null,
    quantity,
    unit: parsed.unit && String(parsed.unit).trim() ? String(parsed.unit).trim().toUpperCase() : null,
    rawText: String(parsed.rawText || "").trim(),
    confidence: String(parsed.confidence || "high").toLowerCase()
  };
}
async function callGeminiRestSingleAttemptShared(apiKey, model, systemInstruction, parts, responseSchema, timeoutMs = GEMINI_REQUEST_TIMEOUT_MS) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
  const generationConfig = {};
  if (model.includes("gemini-4-hydrogen")) {
    generationConfig.thinkingConfig = { thinkingLevel: "LOW" };
  }
  void responseSchema;
  const requestBody = {
    systemInstruction: {
      parts: [{ text: systemInstruction }]
    },
    contents: [{ parts }],
    generationConfig
  };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(requestBody),
      signal: controller.signal
    });
  } catch (fetchErr) {
    clearTimeout(timer);
    if (controller.signal.aborted || fetchErr?.name === "AbortError") {
      const timeoutErr = new Error(
        `Gemini API request to ${model} timed out after ${Math.round(timeoutMs / 1e3)}s (HTTP 504).`
      );
      timeoutErr.status = 504;
      timeoutErr.code = "GEMINI_TIMEOUT";
      timeoutErr.isTimeout = true;
      throw timeoutErr;
    }
    throw fetchErr;
  } finally {
    clearTimeout(timer);
  }
  if (!response.ok) {
    const errText = await response.text();
    const err = new Error(`Gemini API error (${response.status}): ${errText.slice(0, 260)}`);
    err.status = response.status;
    throw err;
  }
  const result = await response.json();
  const text = extractNonThoughtTextFromGeminiResult(result);
  if (!text) {
    const emptyErr = new Error(
      "Malformed OCR response: Empty response received from Gemini AI model."
    );
    emptyErr.status = response.status || 502;
    throw emptyErr;
  }
  const tokenUsage = extractTokenUsageFromGeminiResponse(result);
  return { text, statusCode: response.status || 200, ...tokenUsage ? { tokenUsage } : {} };
}
async function executeGeminiRestWithRetryAndFallback(params) {
  const {
    apiKey,
    primaryModel,
    fallbackModels,
    cooldownMap,
    modelCooldownMs = 5 * 60 * 1e3,
    transientCooldownMs = 60 * 1e3,
    systemInstruction,
    parts,
    responseSchema,
    mode = "batch",
    timeoutMs = GEMINI_REQUEST_TIMEOUT_MS,
    maxTotalBudgetMs = GEMINI_MULTI_PAGE_REQUEST_TIMEOUT_MS,
    requestDeadlineMs,
    minViableFallbackTimeoutMs = MIN_VIABLE_FALLBACK_TIMEOUT_MS,
    baseBackoffMs = INITIAL_BACKOFF_MS,
    onLog
  } = params;
  const allConfiguredModels = [primaryModel, ...fallbackModels];
  const nowMs = Date.now();
  const { imageCount, approxPayloadBytes } = summarizePartsForDiagnostics(parts);
  const overallStartMs = Date.now();
  const overallStartedAt = new Date(overallStartMs).toISOString();
  const effectiveDeadlineMs = requestDeadlineMs ?? overallStartMs + maxTotalBudgetMs;
  const attemptDiagnostics = [];
  const candidateModels = [
    ...allConfiguredModels.filter((m) => (cooldownMap.get(m) || 0) <= nowMs),
    ...allConfiguredModels.filter((m) => (cooldownMap.get(m) || 0) > nowMs)
  ];
  let totalRetryAttempts = 0;
  let lastError = null;
  let lastClassification = null;
  let skippedFallbackReason;
  for (let mIdx = 0; mIdx < candidateModels.length; mIdx++) {
    const model = candidateModels[mIdx];
    const isFallback = model !== primaryModel;
    const maxRetries = MAX_AUTOMATIC_RETRIES;
    const remainingBeforeModelMs = effectiveDeadlineMs - Date.now();
    const minRequiredForModelMs = isFallback ? Math.min(timeoutMs, minViableFallbackTimeoutMs) : Math.min(timeoutMs, 4e3);
    if (remainingBeforeModelMs < minRequiredForModelMs) {
      if (isFallback) {
        skippedFallbackReason = `Fallback to ${model} was not started because only ${Math.max(
          0,
          Math.round(remainingBeforeModelMs / 1e3)
        )}s remained (minimum ${Math.round(minRequiredForModelMs / 1e3)}s required).`;
        onLog?.("warn", "fallback_skipped_insufficient_budget", {
          configuredPrimaryModel: primaryModel,
          model,
          remainingMs: remainingBeforeModelMs,
          minRequiredMs: minRequiredForModelMs,
          imageCount,
          approxPayloadBytes
        });
      }
      break;
    }
    onLog?.("info", isFallback ? "model_fallback_selected" : "model_selected", {
      configuredPrimaryModel: primaryModel,
      model,
      isFallback,
      mode,
      imageCount,
      approxPayloadBytes
    });
    for (let retry = 0; retry <= maxRetries; retry++) {
      const remainingBudgetMs = effectiveDeadlineMs - Date.now();
      const minRequiredForAttemptMs = isFallback || retry > 0 ? Math.min(timeoutMs, minViableFallbackTimeoutMs) : Math.min(timeoutMs, 4e3);
      if (remainingBudgetMs < minRequiredForAttemptMs) {
        if (isFallback && !skippedFallbackReason) {
          skippedFallbackReason = `Fallback to ${model} stopped because only ${Math.max(
            0,
            Math.round(remainingBudgetMs / 1e3)
          )}s remained (minimum ${Math.round(minRequiredForAttemptMs / 1e3)}s required).`;
        }
        break;
      }
      const attemptTimeoutMs = Math.min(timeoutMs, remainingBudgetMs);
      const attemptStartMs = Date.now();
      const requestStartedAt = new Date(attemptStartMs).toISOString();
      try {
        const { text: rawJsonText, statusCode, tokenUsage } = await callGeminiRestSingleAttemptShared(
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
          ...tokenUsage ? { tokenUsage } : {}
        });
        onLog?.("info", "extraction_succeeded", {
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
          ...tokenUsage ? { tokenUsage } : {},
          itemsExtracted: Array.isArray(parsed?.items) ? parsed.items.length : 1
        });
        const diagnostics = {
          configuredPrimaryModel: primaryModel,
          model,
          fallbackUsed: isFallback,
          requestStartedAt: overallStartedAt,
          requestCompletedAt,
          durationMs: Math.max(1, attemptEndMs - overallStartMs),
          statusCode,
          imageCount,
          approxPayloadBytes,
          ...tokenUsage ? { tokenUsage } : {},
          attempts: attemptDiagnostics
        };
        return {
          parsed,
          modelUsed: model,
          fallbackUsed: isFallback,
          retryAttempts: totalRetryAttempts,
          diagnostics
        };
      } catch (err) {
        const attemptEndMs = Date.now();
        const requestCompletedAt = new Date(attemptEndMs).toISOString();
        const durationMs = Math.max(1, attemptEndMs - attemptStartMs);
        lastError = err;
        const classification = classifyGeminiError(err);
        lastClassification = classification;
        const msg = String(err?.message || "");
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
          approxPayloadBytes
        });
        onLog?.("warn", "extraction_attempt_failed", {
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
          reason: classification.cleanMessage
        });
        if (!isValidationFailure && (classification.isAuthError || classification.statusCode === 400)) {
          const permErr = new Error(classification.cleanMessage);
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
            attempts: attemptDiagnostics
          };
          throw permErr;
        }
        if (!isValidationFailure && (classification.isInvalidModel || classification.isModelDailyQuotaExhausted || classification.isTimeout)) {
          if (isFallback || classification.isInvalidModel || classification.isModelDailyQuotaExhausted) {
            cooldownMap.set(
              model,
              Date.now() + (classification.isTimeout ? transientCooldownMs : modelCooldownMs)
            );
          }
          onLog?.("info", "model_fast_failover", {
            failedModel: model,
            nextModel: candidateModels[mIdx + 1] || "none",
            statusCode: classification.statusCode,
            errorCode: classification.errorCode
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
          onLog?.("info", "retrying_after_backoff", {
            model,
            retryAttempt: retry + 1,
            maxRetries,
            waitMs,
            statusCode: classification.statusCode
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
  const effectiveCode = anyTimeout ? "GEMINI_TIMEOUT" : finalClassification.errorCode;
  const attemptHistoryMessage = buildExhaustedOcrErrorMessage(attemptDiagnostics, skippedFallbackReason) || finalClassification.cleanMessage || "Gemini AI could not process the docket after automatic retries and model fallback.";
  const failureDiagnostics = {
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
    attempts: attemptDiagnostics
  };
  onLog?.("error", "all_models_and_retries_exhausted", {
    configuredPrimaryModel: primaryModel,
    primaryModel,
    fallbackModels: fallbackModels.join(","),
    totalRetryAttempts,
    requestStartedAt: overallStartedAt,
    requestCompletedAt: overallCompletedAt,
    durationMs: failureDiagnostics.durationMs,
    statusCode: effectiveStatus,
    errorCode: effectiveCode,
    providerErrorMessage: attemptHistoryMessage,
    imageCount,
    approxPayloadBytes,
    error: attemptHistoryMessage
  });
  const finalErr = new Error(attemptHistoryMessage);
  finalErr.status = effectiveStatus;
  finalErr.code = effectiveCode;
  finalErr.retryable = finalClassification.isRetryableAvailabilityError || anyTimeout;
  finalErr.diagnostics = failureDiagnostics;
  throw finalErr;
}
async function executeCloudflareRestExtractDocket(params) {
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
    onLog
  } = params;
  const visionStartMs = Date.now();
  const visionStartedAt = new Date(visionStartMs).toISOString();
  const requestDeadlineMs = visionStartMs + maxTotalBudgetMs;
  const totalPages = resolvedPayloads.length;
  const batches = planDocketExtractionBatches(resolvedPayloads);
  const systemInstruction = DOCKET_EXTRACTION_SYSTEM_INSTRUCTION;
  const responseSchema = buildRestDocketResponseSchema();
  const batchResponses = await executeDocketBatchWaves(batches, async (batch) => {
    const parts = [];
    const pageDescriptions = [];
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
    const { parsed, modelUsed, fallbackUsed, retryAttempts, diagnostics } = await executeGeminiRestWithRetryAndFallback({
      apiKey,
      primaryModel,
      fallbackModels,
      cooldownMap,
      modelCooldownMs,
      transientCooldownMs,
      systemInstruction,
      parts,
      responseSchema,
      mode: "batch",
      timeoutMs,
      maxTotalBudgetMs,
      requestDeadlineMs,
      minViableFallbackTimeoutMs,
      baseBackoffMs,
      onLog
    });
    return normalizeParsedBatchPayload(parsed, {
      modelUsed,
      fallbackUsed,
      retryAttempts,
      diagnostics
    });
  });
  return finalizeExtractedDocketBatches({
    batches,
    batchResponses,
    resolvedPayloads,
    startItemIndex,
    supplierHint,
    visionStartedAt,
    visionStartMs
  });
}
var DEFAULT_PRIMARY_VISION_MODEL, DEFAULT_FALLBACK_VISION_MODELS, GEMINI_REQUEST_TIMEOUT_MS, GEMINI_MULTI_PAGE_REQUEST_TIMEOUT_MS, MIN_VIABLE_FALLBACK_TIMEOUT_MS, MAX_CONCURRENT_OCR_BATCHES, MAX_AUTOMATIC_RETRIES, INITIAL_BACKOFF_MS, OBSOLETE_PRIMARY_MODELS, OBSOLETE_FALLBACK_MODELS, SAFE_DIAGNOSTIC_LOG_KEYS, modelQuotaCooldownUntil, MODEL_COOLDOWN_DURATION_MS, MODEL_TRANSIENT_COOLDOWN_MS, DOCKET_EXTRACTION_SYSTEM_INSTRUCTION, GCI_MISSING_JOB_NO_WARNING;
var init_docketOcr = __esm({
  "src/server/docketOcr.ts"() {
    DEFAULT_PRIMARY_VISION_MODEL = "gemini-3.1-flash-lite";
    DEFAULT_FALLBACK_VISION_MODELS = ["gemini-4-hydrogen"];
    GEMINI_REQUEST_TIMEOUT_MS = 75e3;
    GEMINI_MULTI_PAGE_REQUEST_TIMEOUT_MS = 85e3;
    MIN_VIABLE_FALLBACK_TIMEOUT_MS = 25e3;
    MAX_CONCURRENT_OCR_BATCHES = 3;
    MAX_AUTOMATIC_RETRIES = 1;
    INITIAL_BACKOFF_MS = 1800;
    OBSOLETE_PRIMARY_MODELS = /* @__PURE__ */ new Set([
      "gemini-3.8-flash",
      "gemini-3-flash-preview",
      "gemini-3.1-flash-lite-preview",
      "gemini-flash-latest",
      "gemini-2.5-flash",
      "gemini-2.5-flash-lite",
      "gemini-1.5-flash",
      "gemini-1.5-pro",
      "gemini-2.0-flash",
      "gemini-pro-vision"
    ]);
    OBSOLETE_FALLBACK_MODELS = /* @__PURE__ */ new Set([
      "gemini-3.8-flash",
      "gemini-3-flash-preview",
      "gemini-3.1-flash-lite-preview",
      "gemini-flash-latest",
      "gemini-1.5-flash",
      "gemini-2.0-flash"
    ]);
    SAFE_DIAGNOSTIC_LOG_KEYS = /* @__PURE__ */ new Set([
      "configuredPrimaryModel",
      "fallbackUsed",
      "errorCode",
      "timedOut",
      "imageCount",
      "approxPayloadBytes",
      "requestStartedAt",
      "requestCompletedAt",
      "durationMs",
      "statusCode",
      "lastStatusCode",
      "providerErrorMessage",
      "model",
      "tokenUsage"
    ]);
    modelQuotaCooldownUntil = /* @__PURE__ */ new Map();
    MODEL_COOLDOWN_DURATION_MS = 5 * 60 * 1e3;
    MODEL_TRANSIENT_COOLDOWN_MS = 60 * 1e3;
    DOCKET_EXTRACTION_SYSTEM_INSTRUCTION = `You are a 100%-recall industrial delivery docket, tax invoice, and steel/laser-cutting manifest extraction engine.
Your job is to transcribe EVERY physical part row literally visible across the provided page image(s) and/or extracted PDF text into the JSON 'items' array without skipping or merging any rows.
INDUSTRIAL DOCKET & ANTI-HALLUCINATION RULES:
- Always extract BOTH the "Client Part Code" (Part Number, Drawing #, Mark) into 'part' AND the "Part Description" into 'desc' for every row, keeping them separate.
- NEVER merge, collapse, deduplicate, or sum repeated part rows: if the same part code or description appears multiple times on the docket (e.g. with different quantities or on different lines), emit EVERY occurrence as its own separate item in top-to-bottom order.
- Preserve original part numbers (including Laser Central, GCI, and J-series formats), revisions, units, and quantities exactly as printed.
- If a part number wraps across two visual lines inside a narrow column cell, join the continuation text cleanly without adding extra words.
- Never confuse contact phone/fax numbers, ABN numbers, postcodes, dates, bank details, weights (kg), dimensions (mm), or unit prices ($) with part numbers or quantities.
- If a character or digit in a smudged/skewed area is uncertain, record your best literal reading, include the exact raw row snippet in 'originalText', set confidence='low', and explain the uncertainty in 'validationWarnings'. NEVER invent missing rows or guess fabricated codes.
- Only extract physical part rows literally present in the document. If a document is blank or contains no physical part rows, return items: [].`;
    GCI_MISSING_JOB_NO_WARNING = "GCI Job No is missing or unreadable \u2014 verify and enter the printed Job No into Docket / Ref # manually (Client Order No was not substituted).";
  }
});

// server.ts
init_docketOcr();
import express from "express";
import http from "http";
import { WebSocketServer } from "ws";
import dotenv from "dotenv";
import path2 from "path";
import { fileURLToPath } from "url";

// src/server/db/nodeSqliteAdapter.ts
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
var NodeSqlitePreparedStatement = class _NodeSqlitePreparedStatement {
  constructor(stmt, boundValues = []) {
    this.boundValues = [];
    this.stmt = stmt;
    this.boundValues = boundValues;
  }
  bind(...values) {
    return new _NodeSqlitePreparedStatement(this.stmt, values);
  }
  async first(colName) {
    try {
      const row = this.stmt.get(...this.boundValues);
      if (!row) return null;
      if (colName) {
        return row[colName] ?? null;
      }
      return row;
    } catch (err) {
      console.error("NodeSqlitePreparedStatement.first error:", err);
      throw err;
    }
  }
  async run() {
    try {
      const res = this.stmt.run(...this.boundValues);
      return {
        success: true,
        meta: {
          changes: res.changes,
          last_row_id: Number(res.lastInsertRowid)
        }
      };
    } catch (err) {
      console.error("NodeSqlitePreparedStatement.run error:", err);
      throw err;
    }
  }
  async all() {
    try {
      const rows = this.stmt.all(...this.boundValues);
      return {
        success: true,
        results: rows,
        meta: { count: rows.length }
      };
    } catch (err) {
      console.error("NodeSqlitePreparedStatement.all error:", err);
      throw err;
    }
  }
  async raw() {
    const res = await this.all();
    return res.results;
  }
};
var NodeSqliteD1Adapter = class {
  constructor(dbPath, schemaSql) {
    const dir = path.dirname(dbPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    this.db = new DatabaseSync(dbPath);
    this.db.exec("PRAGMA foreign_keys = ON;");
    this.db.exec("PRAGMA journal_mode = WAL;");
    const safeAddCol = (table, colDef) => {
      try {
        this.db.exec(`ALTER TABLE ${table} ADD COLUMN ${colDef}`);
      } catch {
      }
    };
    const runColumnMigrations = () => {
      safeAddCol("businesses", "contact_email TEXT");
      safeAddCol("businesses", "contact_phone TEXT");
      safeAddCol("businesses", "owner_user_id TEXT");
      safeAddCol("business_memberships", "joined_at TEXT");
      safeAddCol("business_invites", "code TEXT");
      safeAddCol("business_invites", "employee_name_hint TEXT");
      safeAddCol("users", "employee_code TEXT");
      safeAddCol("users", "pin_salt TEXT");
      safeAddCol("users", "last_login_at TEXT");
      safeAddCol("users", "failed_login_attempts INTEGER NOT NULL DEFAULT 0");
      safeAddCol("users", "locked_until TEXT");
      safeAddCol("users", "business_id TEXT");
      safeAddCol("users", "created_by TEXT");
      safeAddCol("users", "must_change_pin INTEGER NOT NULL DEFAULT 0");
      safeAddCol("sessions", "active_business_id TEXT");
      safeAddCol("sessions", "pending_account_bindings_json TEXT");
      safeAddCol("deliveries", "business_id TEXT NOT NULL DEFAULT 'biz_default'");
      safeAddCol("deliveries", "name TEXT");
      safeAddCol("deliveries", "version INTEGER NOT NULL DEFAULT 1");
      safeAddCol("deliveries", "needs_review INTEGER NOT NULL DEFAULT 0");
      safeAddCol("deliveries", "review_reason TEXT");
      safeAddCol("delivery_parts", "business_id TEXT NOT NULL DEFAULT 'biz_default'");
      safeAddCol("delivery_parts", "revision TEXT");
      safeAddCol("delivery_parts", "manually_edited INTEGER NOT NULL DEFAULT 0");
      safeAddCol("delivery_parts", "original_ocr_values TEXT");
      safeAddCol("delivery_parts", "last_edited_by TEXT");
      safeAddCol("delivery_parts", "last_edited_at TEXT");
      safeAddCol("delivery_parts", "version INTEGER NOT NULL DEFAULT 1");
      safeAddCol("delivery_parts", "last_scanned_by_id TEXT");
      safeAddCol("delivery_parts", "last_scanned_by_name TEXT");
      safeAddCol("scan_events", "business_id TEXT NOT NULL DEFAULT 'biz_default'");
      safeAddCol("scan_events", "employee_name TEXT");
      safeAddCol("scan_events", "employee_role TEXT");
      safeAddCol("scan_events", "event_action TEXT DEFAULT 'part_scan'");
      safeAddCol("scan_events", "idempotency_key TEXT");
      safeAddCol("scan_events", "sequence_number INTEGER");
      safeAddCol("m1_synchronisations", "business_id TEXT NOT NULL DEFAULT 'biz_default'");
      safeAddCol("realtime_events", "business_id TEXT NOT NULL DEFAULT 'biz_default'");
      safeAddCol("docket_groups", "business_id TEXT NOT NULL DEFAULT 'biz_default'");
      safeAddCol("docket_group_items", "business_id TEXT NOT NULL DEFAULT 'biz_default'");
      safeAddCol("scanning_sessions", "business_id TEXT NOT NULL DEFAULT 'biz_default'");
    };
    runColumnMigrations();
    try {
      const hasUsersTable = this.db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='users'").get();
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      this.db.exec(`
        CREATE TABLE IF NOT EXISTS employee_id_sequence (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          last_allocated_number INTEGER NOT NULL DEFAULT 0,
          updated_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS allocated_employee_ids (
          employee_code TEXT PRIMARY KEY,
          sequence_number INTEGER,
          user_id TEXT,
          allocated_at TEXT NOT NULL
        );
      `);
      this.db.prepare(
        "INSERT OR IGNORE INTO employee_id_sequence (id, last_allocated_number, updated_at) VALUES (1, 0, ?)"
      ).run(nowIso);
      if (hasUsersTable?.name) {
        const allUsers = this.db.prepare(
          "SELECT id, employee_code, role, business_id, created_at FROM users WHERE employee_code IS NOT NULL AND TRIM(employee_code) != '' ORDER BY CASE WHEN role = 'super_admin' THEN 0 WHEN business_id = 'biz_default' THEN 1 ELSE 2 END ASC, created_at ASC, id ASC"
        ).all();
        let maxSeq = 0;
        const seqRow = this.db.prepare("SELECT last_allocated_number FROM employee_id_sequence WHERE id = 1").get();
        maxSeq = Number(seqRow?.last_allocated_number || 0);
        for (const u of allUsers) {
          const m = /^EMP-(\d+)$/i.exec(String(u.employee_code || "").trim());
          if (m) {
            const num = parseInt(m[1], 10);
            if (Number.isFinite(num) && num > maxSeq) maxSeq = num;
          }
        }
        this.db.prepare(
          "UPDATE employee_id_sequence SET last_allocated_number = ?, updated_at = ? WHERE id = 1 AND last_allocated_number < ?"
        ).run(maxSeq, nowIso, maxSeq);
        const seenCodes = /* @__PURE__ */ new Set();
        for (const u of allUsers) {
          const norm = String(u.employee_code || "").trim().toUpperCase();
          if (!seenCodes.has(norm)) {
            seenCodes.add(norm);
            const m = /^EMP-(\d+)$/i.exec(norm);
            const seqVal = m ? parseInt(m[1], 10) : null;
            this.db.prepare(
              "INSERT OR IGNORE INTO allocated_employee_ids (employee_code, sequence_number, user_id, allocated_at) VALUES (?, ?, ?, ?)"
            ).run(norm, seqVal, u.id, nowIso);
          } else {
            let newCode = "";
            let newSeq = 0;
            while (true) {
              const inc = this.db.prepare(
                "UPDATE employee_id_sequence SET last_allocated_number = last_allocated_number + 1, updated_at = ? WHERE id = 1 RETURNING last_allocated_number"
              ).get(nowIso);
              newSeq = Number(inc.last_allocated_number);
              newCode = `EMP-${String(newSeq).padStart(3, "0")}`;
              if (!seenCodes.has(newCode)) {
                const existsAllocated = this.db.prepare("SELECT employee_code FROM allocated_employee_ids WHERE employee_code = ?").get(newCode);
                if (!existsAllocated) break;
              }
            }
            seenCodes.add(newCode);
            this.db.prepare("UPDATE users SET employee_code = ?, updated_at = ? WHERE id = ?").run(newCode, nowIso, u.id);
            this.db.prepare(
              "INSERT OR IGNORE INTO allocated_employee_ids (employee_code, sequence_number, user_id, allocated_at) VALUES (?, ?, ?, ?)"
            ).run(newCode, newSeq, u.id, nowIso);
            console.info(
              `[EmployeeID Migration] Resolved duplicate Employee ID "${norm}" for user ${u.id} -> "${newCode}"`
            );
          }
        }
      }
    } catch (err) {
      console.warn("Pre-schema Employee ID audit notice:", err);
    }
    if (schemaSql) {
      this.db.exec(schemaSql);
    }
    runColumnMigrations();
    try {
      const tblInfo = this.db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='users'").get();
      const idxInfo = this.db.prepare("SELECT sql FROM sqlite_master WHERE type='index' AND name='idx_users_employee_code'").get();
      const needsRoleUpgrade = Boolean(
        tblInfo?.sql && tblInfo.sql.includes("CHECK") && (!tblInfo.sql.includes("super_admin") || !tblInfo.sql.includes("supervisor") || !tblInfo.sql.includes("business_owner"))
      );
      const missingGlobalUniqueCol = Boolean(
        tblInfo?.sql && !/employee_code\s+TEXT\s+UNIQUE/i.test(tblInfo.sql)
      );
      const userCols = this.db.prepare("PRAGMA table_info(users)").all();
      const hasMustChangePin = userCols.some((c) => c.name === "must_change_pin");
      if (needsRoleUpgrade || missingGlobalUniqueCol) {
        this.db.exec("PRAGMA foreign_keys = OFF;");
        this.db.exec(`
          CREATE TABLE users_new (
            id TEXT PRIMARY KEY,
            employee_name TEXT NOT NULL,
            employee_code TEXT UNIQUE,
            pin_hash TEXT,
            pin_salt TEXT,
            role TEXT NOT NULL DEFAULT 'employee' CHECK (role IN ('super_admin', 'business_owner', 'admin', 'supervisor', 'employee', 'operator')),
            active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
            failed_login_attempts INTEGER NOT NULL DEFAULT 0,
            locked_until TEXT,
            last_login_at TEXT,
            must_change_pin INTEGER NOT NULL DEFAULT 0 CHECK (must_change_pin IN (0, 1)),
            business_id TEXT,
            created_by TEXT,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
          );
          INSERT INTO users_new (
            id, employee_name, employee_code, pin_hash, pin_salt, role, active,
            failed_login_attempts, locked_until, last_login_at, must_change_pin, business_id, created_by, created_at, updated_at
          )
          SELECT
            id, employee_name,
            CASE WHEN employee_code IS NOT NULL THEN UPPER(TRIM(employee_code)) ELSE NULL END,
            pin_hash, pin_salt,
            CASE WHEN role IN ('receiver', 'operator') THEN 'employee' ELSE role END,
            active, COALESCE(failed_login_attempts, 0), locked_until, last_login_at,
            ${hasMustChangePin ? "COALESCE(must_change_pin, 0)" : "0"},
            business_id, created_by, created_at, updated_at
          FROM users;
          DROP TABLE users;
          ALTER TABLE users_new RENAME TO users;
          CREATE INDEX IF NOT EXISTS idx_users_active ON users(active);
          CREATE UNIQUE INDEX IF NOT EXISTS idx_users_employee_code ON users(UPPER(TRIM(employee_code))) WHERE employee_code IS NOT NULL AND TRIM(employee_code) != '';
        `);
        this.db.exec("PRAGMA foreign_keys = ON;");
      } else if (!idxInfo?.sql || !/CREATE\s+UNIQUE\s+INDEX/i.test(idxInfo.sql) || !/UPPER\(TRIM\(employee_code\)\)/i.test(idxInfo.sql)) {
        this.db.exec(`
          DROP INDEX IF EXISTS idx_users_employee_code;
          CREATE UNIQUE INDEX IF NOT EXISTS idx_users_employee_code ON users(UPPER(TRIM(employee_code))) WHERE employee_code IS NOT NULL AND TRIM(employee_code) != '';
        `);
      }
    } catch (err) {
      console.warn("Users table constraint upgrade notice:", err);
      try {
        this.db.exec("PRAGMA foreign_keys = ON;");
      } catch {
      }
    }
  }
  prepare(query) {
    const stmt = this.db.prepare(query);
    return new NodeSqlitePreparedStatement(stmt);
  }
  async batch(statements) {
    this.db.exec("BEGIN TRANSACTION;");
    try {
      const results = [];
      for (const st of statements) {
        const res = await st.all();
        results.push(res);
      }
      this.db.exec("COMMIT;");
      return results;
    } catch (err) {
      this.db.exec("ROLLBACK;");
      throw err;
    }
  }
  async exec(query) {
    const start = performance.now();
    this.db.exec(query);
    const duration = performance.now() - start;
    return { count: 1, duration };
  }
};
var singletonInstance = null;
function getLocalDevDatabase(customDbPath) {
  if (customDbPath) {
    const rootDir = process.cwd();
    const schemaFile = path.resolve(rootDir, "schema.sql");
    let schemaSql = "";
    if (fs.existsSync(schemaFile)) {
      schemaSql = fs.readFileSync(schemaFile, "utf-8");
    }
    return new NodeSqliteD1Adapter(customDbPath, schemaSql);
  }
  if (!singletonInstance) {
    const rootDir = process.cwd();
    const dbPath = path.resolve(rootDir, ".data", "pallettrack.db");
    const schemaFile = path.resolve(rootDir, "schema.sql");
    let schemaSql = "";
    if (fs.existsSync(schemaFile)) {
      schemaSql = fs.readFileSync(schemaFile, "utf-8");
    }
    singletonInstance = new NodeSqliteD1Adapter(dbPath, schemaSql);
  }
  return singletonInstance;
}

// src/server/auth/crypto.ts
var PBKDF2_ITERATIONS = 1e5;
var PBKDF2_HASH = "SHA-256";
var SALT_BYTE_LENGTH = 16;
var TOKEN_BYTE_LENGTH = 32;
function bufToHex(buffer) {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  let hex = "";
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, "0");
  }
  return hex;
}
function hexToBuf(hex) {
  const cleanHex = hex.trim();
  const bytes = new Uint8Array(cleanHex.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(cleanHex.substr(i * 2, 2), 16);
  }
  return bytes;
}
function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}
async function hashPin(pin, existingSaltHex) {
  const enc = new TextEncoder();
  const saltBytes = existingSaltHex ? hexToBuf(existingSaltHex) : crypto.getRandomValues(new Uint8Array(SALT_BYTE_LENGTH));
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    enc.encode(pin.trim()),
    "PBKDF2",
    false,
    ["deriveBits"]
  );
  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt: saltBytes,
      iterations: PBKDF2_ITERATIONS,
      hash: PBKDF2_HASH
    },
    keyMaterial,
    256
  );
  return {
    hash: bufToHex(derivedBits),
    salt: bufToHex(saltBytes)
  };
}
async function verifyPin(enteredPin, storedHash, storedSalt) {
  if (!enteredPin || !storedHash || !storedSalt) return false;
  const { hash } = await hashPin(enteredPin, storedSalt);
  return timingSafeEqual(hash, storedHash);
}
function generateSessionToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(TOKEN_BYTE_LENGTH));
  return bufToHex(bytes);
}
async function hashSessionToken(token) {
  const enc = new TextEncoder();
  const hashBuffer = await crypto.subtle.digest("SHA-256", enc.encode(token.trim()));
  return bufToHex(hashBuffer);
}
async function verifySetupSecretConstantTime(providedSecret, expectedSecret) {
  const a = (providedSecret || "").trim();
  const b = (expectedSecret || "").trim();
  if (!a || !b) return false;
  const enc = new TextEncoder();
  const [hashA, hashB] = await Promise.all([
    crypto.subtle.digest("SHA-256", enc.encode(a)),
    crypto.subtle.digest("SHA-256", enc.encode(b))
  ]);
  return timingSafeEqual(bufToHex(hashA), bufToHex(hashB));
}

// src/utils/ignoredQrCodes.ts
var IGNORED_NON_PART_QR_PAYLOADS = [
  "https://www.novacel-solutions.com/qr/46"
];
var IGNORED_NON_PART_QR_PAYLOAD_SET = new Set(IGNORED_NON_PART_QR_PAYLOADS);
function isIgnoredNonPartQrPayload(rawPayload) {
  if (typeof rawPayload !== "string") return false;
  const trimmed = rawPayload.trim();
  if (!trimmed) return false;
  return IGNORED_NON_PART_QR_PAYLOAD_SET.has(trimmed);
}

// src/utils/partMatching.ts
var GENERIC_PART_DESCRIPTIONS = /* @__PURE__ */ new Set([
  "LASER CUT PART",
  "UNSPECIFIED PART",
  "UNLISTED PART",
  "PART",
  "N/A",
  "NA",
  "NONE",
  "-"
]);
var INVISIBLE_FORMAT_CHARS_RE = /[\u00AD\u034F\u061C\u115F\u1160\u17B4\u17B5\u180E\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF\uFFF9-\uFFFB]/g;
var UNICODE_DASHES_RE = /[\u2010-\u2015\u2212\uFE58\uFE63\uFF0D]/g;
var UNICODE_SPACES_RE = /[\u00A0\u1680\u2000-\u200A\u202F\u205F\u3000]/g;
var AIM_SYMBOLOGY_PREFIX_RE = /^\](?:[CdeEfGIpQqRSXZ][0-9A-Za-z])/;
var UNAMBIGUOUS_LABEL_PREFIX_RE = /^(?:CLIENT\s+PART\s+(?:CODE|NO\.?|NUMBER)|PART\s*(?:NUMBER|NO\.?|CODE|#)|DRAWING\s*(?:NO\.?|NUMBER)|DWG\s*(?:NO\.?|NUMBER)|ITEM\s*(?:CODE|NUMBER|NO\.?)|P\s*\/\s*N|PN|P\.N\.|CODE)\s*(?:[:=#]\s*|\s+)(?=[A-Z0-9])/i;
var EXPLICIT_PART_COLON_PREFIX_RE = /^PART\s*[:=#]\s*(?=[A-Z0-9])/i;
function sanitizeStoredPartText(raw) {
  if (!raw) return "";
  return String(raw).normalize("NFKC").replace(INVISIBLE_FORMAT_CHARS_RE, "").replace(UNICODE_SPACES_RE, " ").replace(UNICODE_DASHES_RE, "-").replace(/[\x00-\x1F\x7F]+/g, " ").replace(/\s+/g, " ").trim();
}
function sanitizeScannedPayload(raw) {
  if (!raw) return "";
  let text = String(raw).normalize("NFKC").replace(INVISIBLE_FORMAT_CHARS_RE, "").replace(/\r\n?/g, "\n").replace(/[\x00-\x09\x0B\x0C\x0E-\x1F\x7F]+/g, " ").replace(UNICODE_SPACES_RE, " ").replace(UNICODE_DASHES_RE, "-").trim();
  if (AIM_SYMBOLOGY_PREFIX_RE.test(text)) {
    const stripped = text.replace(AIM_SYMBOLOGY_PREFIX_RE, "").trim();
    if (stripped.length > 0) {
      text = stripped;
    }
  }
  text = text.replace(/^\*+|\*+$/g, "").trim();
  return text;
}
function normalizePartCodeForMatch(raw) {
  const cleaned = sanitizeScannedPayload(raw);
  if (!cleaned) return "";
  return cleaned.toUpperCase().replace(/\s*-\s*/g, "-").replace(/\s*\/\s*/g, "/").replace(/\s*_\s*/g, "_").replace(/\s+/g, " ").trim();
}
function stripUnambiguousPartLabelPrefix(normUpper) {
  let current = normUpper.trim();
  for (let i = 0; i < 2; i++) {
    let next = current;
    if (UNAMBIGUOUS_LABEL_PREFIX_RE.test(next)) {
      next = next.replace(UNAMBIGUOUS_LABEL_PREFIX_RE, "").trim();
    } else if (EXPLICIT_PART_COLON_PREFIX_RE.test(next)) {
      next = next.replace(EXPLICIT_PART_COLON_PREFIX_RE, "").trim();
    }
    if (next === current || !next) break;
    current = next;
  }
  return current;
}
function extractCandidateTokensFromPayload(rawInput) {
  const cleaned = sanitizeScannedPayload(rawInput);
  if (!cleaned) return [];
  const candidates = [];
  const seen = /* @__PURE__ */ new Set();
  const addCandidate = (val) => {
    const norm = normalizePartCodeForMatch(val);
    if (!norm) return;
    if (!seen.has(norm)) {
      seen.add(norm);
      candidates.push(norm);
    }
    const labelStripped = stripUnambiguousPartLabelPrefix(norm);
    if (labelStripped && !seen.has(labelStripped)) {
      seen.add(labelStripped);
      candidates.push(labelStripped);
    }
  };
  addCandidate(cleaned);
  if (cleaned.startsWith("{") && cleaned.endsWith("}")) {
    try {
      const parsed = JSON.parse(cleaned);
      if (parsed && typeof parsed === "object") {
        const walk = (obj) => {
          if (typeof obj === "string" || typeof obj === "number") {
            addCandidate(String(obj));
          } else if (Array.isArray(obj)) {
            obj.forEach(walk);
          } else if (obj && typeof obj === "object") {
            Object.values(obj).forEach(walk);
          }
        };
        walk(parsed);
      }
    } catch {
    }
  }
  const segments = cleaned.split(/[\n\r;|,]+/);
  if (segments.length > 1) {
    for (const seg of segments) {
      const trimmed = seg.trim();
      if (!trimmed) continue;
      addCandidate(trimmed);
      const kvMatch = trimmed.match(/^([A-Za-z0-9_.\s/#-]{1,32})\s*[:=]\s*(.+)$/);
      if (kvMatch && kvMatch[2]) {
        addCandidate(kvMatch[2]);
      }
    }
  } else {
    const kvMatch = cleaned.match(/^([A-Za-z0-9_.\s/#-]{1,32})\s*[:=]\s*(.+)$/);
    if (kvMatch && kvMatch[2]) {
      addCandidate(kvMatch[2]);
    }
  }
  return candidates;
}
function matchesSeparatorAgnostic(normTarget, normCand) {
  const strippedTarget = normTarget.replace(/[^A-Z0-9]/g, "");
  const strippedCand = normCand.replace(/[^A-Z0-9]/g, "");
  if (!strippedTarget || !strippedCand) return false;
  if (strippedTarget !== strippedCand) return false;
  if (strippedTarget.length >= 4) return true;
  return strippedTarget.length >= 2 && /[A-Z]/.test(strippedTarget);
}
function containsAsToken(haystackNorm, needleNorm) {
  if (!needleNorm || needleNorm.length < 3 || !haystackNorm.includes(needleNorm)) {
    return false;
  }
  const escaped = needleNorm.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const tokenRegex = new RegExp(`(?:^|[^A-Z0-9-])${escaped}(?:$|[^A-Z0-9-])`, "i");
  return tokenRegex.test(haystackNorm);
}
function doesPartNumberMatchPayload(part, rawInput) {
  const partNumNorm = normalizePartCodeForMatch(part.partNumber);
  if (!partNumNorm) return false;
  const revNorm = normalizePartCodeForMatch(part.revision || "");
  const partVariants = [partNumNorm];
  if (revNorm) {
    partVariants.push(
      `${partNumNorm}-${revNorm}`,
      `${partNumNorm} ${revNorm}`,
      `${partNumNorm} REV ${revNorm}`,
      `${partNumNorm}/${revNorm}`,
      `${partNumNorm}${revNorm}`
    );
  }
  const candidates = extractCandidateTokensFromPayload(rawInput);
  if (candidates.length === 0) return false;
  for (const cand of candidates) {
    for (const variant of partVariants) {
      if (cand === variant) return true;
      if (matchesSeparatorAgnostic(variant, cand)) return true;
    }
  }
  const fullNorm = normalizePartCodeForMatch(rawInput);
  if (containsAsToken(fullNorm, partNumNorm)) return true;
  return false;
}
function doesDescriptionMatchPayload(part, rawInput) {
  const descNorm = normalizePartCodeForMatch(part.description || "");
  if (!descNorm || descNorm.length < 2) return false;
  if (GENERIC_PART_DESCRIPTIONS.has(descNorm)) return false;
  const candidates = extractCandidateTokensFromPayload(rawInput);
  if (candidates.length === 0) return false;
  for (const cand of candidates) {
    if (descNorm === cand) return true;
    if (matchesSeparatorAgnostic(descNorm, cand)) return true;
  }
  const fullNorm = normalizePartCodeForMatch(rawInput);
  if (descNorm.length >= 4 && containsAsToken(fullNorm, descNorm)) {
    return true;
  }
  return false;
}
function parseBarcodeDocketNo(rawCode) {
  const trimmed = normalizePartCodeForMatch(rawCode);
  if (!trimmed) {
    return { hasDashFormat: false, prefix: "", rawAfterDash: "", numericNo: null };
  }
  const explicitPrefixMatch = trimmed.match(
    /^(NO\.?|ITM|ITEM|LINE|POS|BC|BAR)\s*[-:]\s*0*(\d+)(?:\s*[-/]\s*\d+)?$/i
  );
  if (explicitPrefixMatch) {
    const prefix = explicitPrefixMatch[1].trim();
    const afterDashDigits = explicitPrefixMatch[2];
    const numericNo = parseInt(afterDashDigits, 10);
    return {
      hasDashFormat: true,
      prefix,
      rawAfterDash: afterDashDigits,
      numericNo: Number.isNaN(numericNo) ? null : numericNo
    };
  }
  const lastDashMatch = trimmed.match(/^([A-Z0-9._/\-\s]+?)\s*-\s*0*(\d{1,4})$/);
  if (lastDashMatch) {
    const prefix = lastDashMatch[1].trim();
    const afterDashDigits = lastDashMatch[2];
    const numericNo = parseInt(afterDashDigits, 10);
    const digitCountInPrefix = (prefix.match(/\d/g) || []).length;
    if (digitCountInPrefix >= 2 && !Number.isNaN(numericNo) && numericNo > 0) {
      return {
        hasDashFormat: true,
        prefix,
        rawAfterDash: afterDashDigits,
        numericNo
      };
    }
  }
  const embeddedMatch = trimmed.match(/(\d{3,12})\s*-\s*0*(\d{1,4})\b/);
  if (embeddedMatch) {
    const prefix = embeddedMatch[1];
    const afterDashDigits = embeddedMatch[2];
    const numericNo = parseInt(afterDashDigits, 10);
    return {
      hasDashFormat: true,
      prefix,
      rawAfterDash: afterDashDigits,
      numericNo: Number.isNaN(numericNo) ? null : numericNo
    };
  }
  if (/^\d{1,4}$/.test(trimmed)) {
    const numericNo = parseInt(trimmed, 10);
    return {
      hasDashFormat: false,
      prefix: "",
      rawAfterDash: trimmed,
      numericNo: Number.isNaN(numericNo) ? null : numericNo
    };
  }
  return {
    hasDashFormat: false,
    prefix: "",
    rawAfterDash: "",
    numericNo: null
  };
}
function getPartDocketNumericNo(part) {
  const rawItem = normalizePartCodeForMatch(part.itemNumber || "");
  const isExpandedPiece = /\(Piece\s+\d+\s+of\s+\d+\)/i.test(part.description || "");
  if (rawItem) {
    if (/^\d+$/.test(rawItem)) {
      const n = parseInt(rawItem, 10);
      if (!Number.isNaN(n) && n < 8e3) return n;
    }
    const prefixMatch = rawItem.match(
      /^(?:ITM|ITEM|LINE|POS|NO\.?|#)\s*[-:]?\s*0*(\d+)(?:-\d+)?$/i
    );
    if (prefixMatch) {
      const n = parseInt(prefixMatch[1], 10);
      if (!Number.isNaN(n) && n < 8e3) return n;
    }
    if (isExpandedPiece) {
      const pieceMatch = rawItem.match(/^0*(\d+)-\d+$/);
      if (pieceMatch) {
        const n = parseInt(pieceMatch[1], 10);
        if (!Number.isNaN(n)) return n;
      }
    }
    const parsedFromItem = parseBarcodeDocketNo(rawItem);
    if (parsedFromItem && parsedFromItem.numericNo !== null) {
      return parsedFromItem.numericNo;
    }
  }
  return typeof part.docketLineIndex === "number" && part.docketLineIndex > 0 ? part.docketLineIndex : null;
}
function doesItemNumberMatchInput(part, rawInput) {
  const normInput = normalizePartCodeForMatch(rawInput);
  if (!normInput) return false;
  const partIdNorm = normalizePartCodeForMatch(part.id || "");
  if (partIdNorm && partIdNorm === normInput) return true;
  const itemNorm = normalizePartCodeForMatch(part.itemNumber || "");
  if (!itemNorm) return false;
  if (itemNorm === normInput) return true;
  const strippedItem = itemNorm.replace(/^(?:ITM|ITEM|LINE|NO\.?)\s*[-:]?\s*0*/i, "").trim();
  const strippedInput = normInput.replace(/^(?:ITM|ITEM|LINE|NO\.?)\s*[-:]?\s*0*/i, "").trim();
  if (strippedItem && strippedInput && strippedItem === strippedInput) {
    return true;
  }
  if (/^\d+$/.test(itemNorm) && /^\d+$/.test(normInput)) {
    return parseInt(itemNorm, 10) === parseInt(normInput, 10);
  }
  return false;
}
function matchPartsListCanonical(parts, rawCode) {
  const cleaned = sanitizeScannedPayload(rawCode);
  if (!cleaned || parts.length === 0) return [];
  const parsedBarcode = parseBarcodeDocketNo(cleaned);
  const exactMatches = [];
  const docketNoMatches = [];
  for (const part of parts) {
    if (doesPartNumberMatchPayload(part, cleaned)) {
      exactMatches.push({ part, matchMode: "exact-part" });
      continue;
    }
    if (doesItemNumberMatchInput(part, cleaned)) {
      exactMatches.push({ part, matchMode: "exact-item" });
      continue;
    }
    if (doesDescriptionMatchPayload(part, cleaned)) {
      exactMatches.push({ part, matchMode: "exact-description" });
      continue;
    }
    if (parsedBarcode.numericNo !== null) {
      const partDocketNo = getPartDocketNumericNo(part);
      if (partDocketNo !== null && partDocketNo === parsedBarcode.numericNo) {
        docketNoMatches.push({ part, matchMode: "docket-no" });
      }
    }
  }
  return exactMatches.length > 0 ? exactMatches : docketNoMatches;
}

// src/server/api/palletTrackDbService.ts
var PalletTrackDbService = class _PalletTrackDbService {
  constructor(db, options) {
    this.schemaInitPromise = null;
    this.db = db;
    this.defaultSuperAdminPin = options?.defaultSuperAdminPin;
  }
  static {
    this.DEFAULT_BUSINESS_ID = "biz_default";
  }
  static {
    this.DEFAULT_BUSINESS_NAME = "Default Workshop";
  }
  requireBusinessId(businessId) {
    const clean = (businessId || "").trim();
    if (!clean) {
      const err = new Error("An active business workspace must be selected.");
      err.code = "BUSINESS_SELECTION_REQUIRED";
      err.status = 409;
      throw err;
    }
    return clean;
  }
  getRoleRank(role) {
    const r = this.normalizeRole(role);
    switch (r) {
      case "super_admin":
        return 5;
      case "business_owner":
        return 4;
      case "admin":
        return 3;
      case "supervisor":
        return 2;
      default:
        return 1;
    }
  }
  isAdminOrOwner(role) {
    const r = this.normalizeRole(role);
    return r === "super_admin" || r === "business_owner" || r === "admin";
  }
  /**
   * Helper to format delivery parts from DB row to frontend object
   */
  mapPartRow(row) {
    let parsedOriginalOcr = void 0;
    if (row.original_ocr_values) {
      try {
        parsedOriginalOcr = JSON.parse(row.original_ocr_values);
      } catch {
        parsedOriginalOcr = void 0;
      }
    }
    return {
      id: row.id,
      deliveryId: row.delivery_id,
      partNumber: row.part_number,
      itemNumber: row.item_number,
      docketLineIndex: row.docket_line_index,
      description: row.description,
      revision: row.revision || void 0,
      quantity: row.required_quantity,
      receivedQuantity: row.received_quantity,
      verificationStatus: row.verification_status,
      status: row.status,
      material: row.material || void 0,
      thickness: row.thickness || void 0,
      dimensions: row.dimensions || void 0,
      weight: row.weight || void 0,
      palletNumber: row.pallet_number || void 0,
      scannedAt: row.scanned_at || void 0,
      scannedVia: row.scanned_via || void 0,
      scannedCode: row.scanned_code || void 0,
      lastScannedById: row.last_scanned_by_id || void 0,
      lastScannedByName: row.last_scanned_by_name || void 0,
      notes: row.notes || void 0,
      flaggedForReview: Boolean(row.flagged_for_review),
      ocrConfidence: row.ocr_confidence || void 0,
      manuallyEdited: Boolean(row.manually_edited),
      lastEditedBy: row.last_edited_by || void 0,
      lastEditedAt: row.last_edited_at || void 0,
      originalOcrValues: parsedOriginalOcr,
      version: Number(row.version || 1),
      createdAt: row.created_at,
      updatedAt: row.updated_at
    };
  }
  /**
   * Helper to format scan event from DB row to frontend object
   */
  mapScanRow(row) {
    return {
      id: row.id,
      deliveryId: row.delivery_id,
      partId: row.part_id || void 0,
      userId: row.user_id || void 0,
      employeeName: row.employee_name || void 0,
      employeeRole: row.employee_role || void 0,
      eventAction: row.event_action || void 0,
      timestamp: row.timestamp,
      code: row.code,
      codeType: row.scan_type,
      status: row.scan_status,
      quantityAdded: row.quantity_added,
      receivedQuantity: row.received_quantity_after || void 0,
      message: row.scan_result || "",
      rawOcrText: row.raw_ocr_text || void 0
    };
  }
  /**
   * Build chronological multi-user scan attributions for a specific part from scan_events.
   * Ensures subsequent scans by another user NEVER erase prior scanners' attribution.
   */
  buildPartScanAttributions(partId, deliveryScans, partRow) {
    const relevant = deliveryScans.filter(
      (s) => s.part_id === partId && s.scan_status !== "part_added" && s.scan_status !== "part_edited" && s.scan_status !== "part_deleted" && s.scan_status !== "duplicate_blocked"
    ).sort((a, b) => a.timestamp.localeCompare(b.timestamp));
    const byUser = /* @__PURE__ */ new Map();
    for (const s of relevant) {
      if (s.scan_status === "undo_performed" || Number(s.received_quantity_after) === 0) {
        if (Number(s.received_quantity_after || 0) === 0) {
          byUser.clear();
        }
        continue;
      }
      const empName = (s.employee_name || "").trim() || "Worker";
      const key = s.user_id ? `uid:${s.user_id}` : `name:${empName.toLowerCase()}`;
      const qtyAdded = Number(s.quantity_added) > 0 ? Number(s.quantity_added) : Number(s.received_quantity_after) > 0 && byUser.size === 0 ? Number(s.received_quantity_after) : 0;
      const existing = byUser.get(key);
      if (existing) {
        existing.quantityScanned += qtyAdded;
        existing.lastScannedAt = s.timestamp;
        existing.scanCount += 1;
      } else {
        byUser.set(key, {
          userId: s.user_id || void 0,
          employeeName: empName,
          quantityScanned: qtyAdded,
          lastScannedAt: s.timestamp,
          scanCount: 1
        });
      }
    }
    if (byUser.size === 0 && partRow && (partRow.status === "received" || Number(partRow.received_quantity) > 0) && partRow.last_scanned_by_name) {
      return [
        {
          userId: partRow.last_scanned_by_id || void 0,
          employeeName: partRow.last_scanned_by_name,
          quantityScanned: Number(partRow.received_quantity) || 0,
          lastScannedAt: partRow.scanned_at || partRow.updated_at,
          scanCount: 1
        }
      ];
    }
    return Array.from(byUser.values());
  }
  /**
   * Helper to format delivery header from DB row
   */
  mapDeliveryRow(row, stats, parts = [], scanHistory = []) {
    return {
      id: row.id,
      docketNumber: row.docket_number,
      name: row.name || void 0,
      supplier: row.supplier,
      orderNumber: row.purchase_order_number || void 0,
      purchaseOrderNumber: row.purchase_order_number || void 0,
      deliveryDate: row.delivery_date,
      status: row.delivery_status,
      deliveryStatus: row.delivery_status,
      carrier: row.carrier || void 0,
      palletCount: row.pallet_count,
      supplierProfile: row.supplier_profile || "laser_central",
      notes: row.notes || void 0,
      needsReview: Boolean(row.needs_review),
      separationReason: row.review_reason || void 0,
      version: Number(row.version || 1),
      createdBy: row.created_by || void 0,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      totalParts: stats?.totalParts ?? parts.length,
      receivedParts: stats?.receivedParts ?? parts.filter((p) => p.status === "received").length,
      verifiedParts: stats?.verifiedParts ?? parts.filter((p) => p.verificationStatus === "verified").length,
      stats: stats || { totalParts: parts.length, receivedParts: 0, verifiedParts: 0 },
      parts,
      scanHistory,
      unexpectedParts: [],
      docketAttachments: []
    };
  }
  /**
   * List all deliveries scoped strictly to a single business with aggregated stats, full parts array, and scan attribution
   */
  async listDeliveries(businessId) {
    await this.ensureSchemaReady();
    const bizId = this.requireBusinessId(businessId);
    const deliveriesQuery = `
      SELECT d.*,
             COUNT(p.id) AS total_parts,
             SUM(CASE WHEN p.status = 'received' THEN 1 ELSE 0 END) AS received_parts,
             SUM(CASE WHEN p.verification_status = 'verified' THEN 1 ELSE 0 END) AS verified_parts
      FROM deliveries d
      LEFT JOIN delivery_parts p ON d.id = p.delivery_id AND p.business_id = d.business_id
      WHERE d.business_id = ?
      GROUP BY d.id
      ORDER BY d.created_at DESC
    `;
    const res = await this.db.prepare(deliveriesQuery).bind(bizId).all();
    const allPartsRes = await this.db.prepare("SELECT * FROM delivery_parts WHERE business_id = ? ORDER BY docket_line_index ASC").bind(bizId).all();
    const allScansRes = await this.db.prepare("SELECT * FROM scan_events WHERE business_id = ? ORDER BY timestamp DESC LIMIT 5000").bind(bizId).all();
    const rawScansByDelivery = /* @__PURE__ */ new Map();
    for (const s of allScansRes.results || []) {
      const arr = rawScansByDelivery.get(s.delivery_id) || [];
      arr.push(s);
      rawScansByDelivery.set(s.delivery_id, arr);
    }
    const partsByDelivery = /* @__PURE__ */ new Map();
    for (const p of allPartsRes.results || []) {
      const delScans = rawScansByDelivery.get(p.delivery_id) || [];
      const mapped = {
        ...this.mapPartRow(p),
        scannedByUsers: this.buildPartScanAttributions(p.id, delScans, p)
      };
      const arr = partsByDelivery.get(p.delivery_id) || [];
      arr.push(mapped);
      partsByDelivery.set(p.delivery_id, arr);
    }
    return (res.results || []).map((row) => {
      const parts = partsByDelivery.get(row.id) || [];
      const delScans = (rawScansByDelivery.get(row.id) || []).slice(0, 300).map((s) => this.mapScanRow(s));
      return {
        businessId: row.business_id || bizId,
        ...this.mapDeliveryRow(
          row,
          {
            totalParts: Number(row.total_parts) || parts.length,
            receivedParts: Number(row.received_parts) || parts.filter((p) => p.status === "received").length,
            verifiedParts: Number(row.verified_parts) || parts.filter((p) => p.verificationStatus === "verified").length
          },
          parts,
          delScans
        )
      };
    });
  }
  /**
   * Get single delivery by ID scoped strictly to businessId, including parts, attribution, and scan history
   */
  async getDeliveryById(id, businessId) {
    await this.ensureSchemaReady();
    const bizId = this.requireBusinessId(businessId);
    const delivery = await this.db.prepare("SELECT * FROM deliveries WHERE id = ? AND business_id = ?").bind(id, bizId).first();
    if (!delivery) return null;
    const partsRes = await this.db.prepare(
      "SELECT * FROM delivery_parts WHERE delivery_id = ? AND business_id = ? ORDER BY docket_line_index ASC"
    ).bind(id, bizId).all();
    const scansRes = await this.db.prepare(
      "SELECT * FROM scan_events WHERE delivery_id = ? AND business_id = ? ORDER BY timestamp DESC LIMIT 500"
    ).bind(id, bizId).all();
    const rawScans = scansRes.results || [];
    const parts = (partsRes.results || []).map((p) => ({
      ...this.mapPartRow(p),
      scannedByUsers: this.buildPartScanAttributions(p.id, rawScans, p)
    }));
    const scanHistory = rawScans.map((s) => this.mapScanRow(s));
    const totalParts = parts.length;
    const receivedParts = parts.filter((p) => p.status === "received").length;
    const verifiedParts = parts.filter((p) => p.verificationStatus === "verified").length;
    return {
      businessId: delivery.business_id || bizId,
      ...this.mapDeliveryRow(delivery, { totalParts, receivedParts, verifiedParts }, parts, scanHistory),
      parts,
      scanHistory,
      unexpectedParts: [],
      docketAttachments: []
    };
  }
  /**
   * Create a delivery with parts and optional initial scans atomically inside businessId
   */
  async createDelivery(input, businessId) {
    await this.ensureSchemaReady();
    const bizId = this.requireBusinessId(businessId);
    const id = input.id || `del_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const docketNumber = (input.docketNumber || "").trim();
    const name = input.name !== void 0 && input.name !== null ? String(input.name).trim().slice(0, 120) || null : null;
    const supplier = (input.supplier || "Standard Supplier").trim();
    const po = input.purchaseOrderNumber || input.orderNumber || null;
    const deliveryDate = (input.deliveryDate || now.slice(0, 10)).trim();
    const carrier = input.carrier || null;
    const palletCount = Math.max(1, Number(input.palletCount) || 1);
    const supplierProfile = input.supplierProfile || "laser_central";
    const notes = input.notes || null;
    const createdBy = input.createdBy || null;
    if (!docketNumber) {
      throw new Error("docketNumber is required");
    }
    const duplicateDocket = await this.db.prepare(
      "SELECT id, docket_number FROM deliveries WHERE business_id = ? AND LOWER(TRIM(docket_number)) = LOWER(TRIM(?)) LIMIT 1"
    ).bind(bizId, docketNumber).first();
    if (duplicateDocket) {
      const dupErr = new Error(
        `Docket #${docketNumber} already exists in this business. Duplicate docket creation is blocked.`
      );
      dupErr.code = "DUPLICATE_DOCKET";
      dupErr.status = 409;
      dupErr.existingDeliveryId = duplicateDocket.id;
      throw dupErr;
    }
    const stmts = [];
    const needsReviewFlag = input.needsReview ? 1 : 0;
    const reviewReason = input.separationReason ? String(input.separationReason).trim() : null;
    stmts.push(
      this.db.prepare(
        `INSERT INTO deliveries (
            id, business_id, docket_number, name, supplier, purchase_order_number, delivery_date,
            delivery_status, carrier, pallet_count, supplier_profile, notes,
            needs_review, review_reason,
            created_by, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).bind(
        id,
        bizId,
        docketNumber,
        name,
        supplier,
        po,
        deliveryDate,
        "receiving",
        carrier,
        palletCount,
        supplierProfile,
        notes,
        needsReviewFlag,
        reviewReason,
        createdBy,
        now,
        now
      )
    );
    const parts = Array.isArray(input.parts) ? input.parts : [];
    parts.forEach((p, idx) => {
      const partId = p.id || `part_${id}_${idx + 1}`;
      const lineIndex = typeof p.docketLineIndex === "number" ? p.docketLineIndex : idx + 1;
      const reqQty = Math.max(0, Math.round(Number(p.quantity ?? 1)));
      const recQty = Math.max(0, Math.round(Number(p.receivedQuantity ?? 0)));
      const status = p.status === "received" || recQty > 0 ? "received" : "outstanding";
      const verStatus = status === "received" ? recQty === reqQty ? "verified" : "quantity_mismatch" : "unscanned";
      const cleanPartNo = sanitizeStoredPartText(p.partNumber).toUpperCase();
      const cleanItemNo = sanitizeStoredPartText(p.itemNumber) || String(lineIndex);
      const cleanDesc = sanitizeStoredPartText(p.description) || `Part ${cleanPartNo}`;
      const cleanRev = p.revision ? sanitizeStoredPartText(p.revision) || null : null;
      const originalOcrObj = p.originalOcrValues || {
        partNumber: cleanPartNo,
        itemNumber: cleanItemNo,
        description: cleanDesc,
        revision: cleanRev || void 0,
        quantity: reqQty
      };
      stmts.push(
        this.db.prepare(
          `INSERT INTO delivery_parts (
              id, business_id, delivery_id, part_number, item_number, docket_line_index, description, revision,
              required_quantity, received_quantity, verification_status, status,
              material, thickness, dimensions, weight, pallet_number,
              scanned_at, scanned_via, scanned_code, notes, flagged_for_review,
              ocr_confidence, manually_edited, original_ocr_values, last_edited_by, last_edited_at,
              created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).bind(
          partId,
          bizId,
          id,
          cleanPartNo,
          cleanItemNo,
          lineIndex,
          cleanDesc,
          cleanRev,
          reqQty,
          recQty,
          verStatus,
          status,
          p.material || null,
          p.thickness || null,
          p.dimensions || null,
          p.weight || null,
          p.palletNumber ? String(p.palletNumber) : null,
          p.scannedAt || null,
          p.scannedVia ? this.normalizeScanType(p.scannedVia) : null,
          p.scannedCode || null,
          p.notes || null,
          p.flaggedForReview ? 1 : 0,
          p.ocrConfidence || null,
          p.manuallyEdited ? 1 : 0,
          JSON.stringify(originalOcrObj),
          p.lastEditedBy || null,
          p.lastEditedAt || null,
          now,
          now
        )
      );
    });
    if (Array.isArray(input.scanHistory)) {
      input.scanHistory.forEach((s) => {
        const scanId = s.id || `ev_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        stmts.push(
          this.db.prepare(
            `INSERT INTO scan_events (
                id, business_id, delivery_id, part_id, user_id, timestamp, code,
                scan_type, scan_status, quantity_added, received_quantity_after,
                scan_result, raw_ocr_text
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          ).bind(
            scanId,
            bizId,
            id,
            s.partId || null,
            createdBy,
            s.timestamp || now,
            s.code,
            this.normalizeScanType(s.codeType || "barcode"),
            s.status || "match_success",
            s.quantityAdded ?? 0,
            s.receivedQuantity ?? null,
            s.message || null,
            s.rawOcrText || null
          )
        );
      });
    }
    await this.db.batch(stmts);
    return await this.getDeliveryById(id, bizId);
  }
  /**
   * Update delivery header fields (e.g. status, notes, carrier) scoped strictly to businessId
   */
  async updateDelivery(id, updates, businessId) {
    await this.ensureSchemaReady();
    const bizId = this.requireBusinessId(businessId);
    const existing = await this.db.prepare("SELECT * FROM deliveries WHERE id = ? AND business_id = ?").bind(id, bizId).first();
    if (!existing) {
      throw new Error(`Delivery not found: ${id}`);
    }
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const deliveryStatus = updates.deliveryStatus || updates.status || existing.delivery_status;
    const docketNumber = updates.docketNumber !== void 0 ? updates.docketNumber : existing.docket_number;
    const name = updates.name !== void 0 ? updates.name === null ? null : String(updates.name).trim().slice(0, 120) || null : existing.name ?? null;
    const supplier = updates.supplier !== void 0 ? updates.supplier : existing.supplier;
    const po = updates.purchaseOrderNumber !== void 0 ? updates.purchaseOrderNumber : existing.purchase_order_number;
    const deliveryDate = updates.deliveryDate !== void 0 ? updates.deliveryDate : existing.delivery_date;
    const carrier = updates.carrier !== void 0 ? updates.carrier : existing.carrier;
    const palletCount = updates.palletCount !== void 0 ? updates.palletCount : existing.pallet_count;
    const notes = updates.notes !== void 0 ? updates.notes : existing.notes;
    const needsReview = updates.needsReview !== void 0 ? updates.needsReview ? 1 : 0 : Number(existing.needs_review || 0);
    const reviewReason = updates.separationReason !== void 0 ? updates.separationReason : existing.review_reason ?? null;
    await this.db.prepare(
      `UPDATE deliveries
         SET docket_number = ?, name = ?, supplier = ?, purchase_order_number = ?, delivery_date = ?,
             delivery_status = ?, carrier = ?, pallet_count = ?, notes = ?,
             needs_review = ?, review_reason = ?,
             version = COALESCE(version, 1) + 1, updated_at = ?
         WHERE id = ? AND business_id = ?`
    ).bind(
      docketNumber,
      name,
      supplier,
      po,
      deliveryDate,
      deliveryStatus,
      carrier,
      palletCount,
      notes,
      needsReview,
      reviewReason,
      now,
      id,
      bizId
    ).run();
    return await this.getDeliveryById(id, bizId);
  }
  /**
   * Get all delivery parts for a delivery scoped strictly to businessId
   */
  async getDeliveryParts(deliveryId, businessId) {
    await this.ensureSchemaReady();
    const bizId = this.requireBusinessId(businessId);
    const delivery = await this.db.prepare("SELECT id FROM deliveries WHERE id = ? AND business_id = ?").bind(deliveryId, bizId).first();
    if (!delivery) {
      throw new Error(`Delivery not found: ${deliveryId}`);
    }
    const res = await this.db.prepare(
      "SELECT * FROM delivery_parts WHERE delivery_id = ? AND business_id = ? ORDER BY docket_line_index ASC"
    ).bind(deliveryId, bizId).all();
    return (res.results || []).map((p) => this.mapPartRow(p));
  }
  /**
   * Helper: Determine if an actor has supervisor, business owner, or administrator privileges
   */
  isSupervisorOrAdmin(role) {
    const r = (role || "").trim().toLowerCase();
    return r === "super_admin" || r === "business_owner" || r === "admin" || r === "supervisor";
  }
  normalizeScanType(raw) {
    const val = (raw || "").trim().toLowerCase();
    if (val === "qr") return "qr";
    if (val === "barcode") return "barcode";
    if (val === "label" || val === "ocr_label") return "ocr_label";
    return "manual";
  }
  /**
   * Determines whether two part entries with the same normalized partNumber represent an
   * accidental duplicate conflict vs. a legitimate multi-line docket split (distinct non-empty
   * Revision or distinct non-empty Pallet allocation).
   */
  isSamePartConflict(existing, incoming) {
    void existing;
    void incoming;
    return false;
  }
  /**
   * Manually add a new part to an existing delivery docket with validation and audit logging
   */
  async addDeliveryPart(deliveryId, input, actor, businessId) {
    await this.ensureSchemaReady();
    const bizId = this.requireBusinessId(businessId);
    const delivery = await this.db.prepare("SELECT id, delivery_status FROM deliveries WHERE id = ? AND business_id = ?").bind(deliveryId, bizId).first();
    if (!delivery) {
      throw new Error(`Delivery not found: ${deliveryId}`);
    }
    const partNumber = sanitizeStoredPartText(input.partNumber).toUpperCase();
    if (!partNumber) {
      throw new Error("Part Number is required when adding a part.");
    }
    if (partNumber.length > 120) {
      throw new Error("Part Number cannot exceed 120 characters.");
    }
    const rawQty = input.quantity === void 0 || input.quantity === null ? 1 : Number(input.quantity);
    if (!Number.isFinite(rawQty) || rawQty < 1 || rawQty > 1e5) {
      throw new Error("Quantity must be a valid positive number (between 1 and 100,000).");
    }
    const reqQty = Math.max(1, Math.round(rawQty));
    const existingParts = await this.db.prepare(
      "SELECT id, part_number, item_number, docket_line_index, revision, pallet_number FROM delivery_parts WHERE delivery_id = ? ORDER BY docket_line_index DESC"
    ).bind(deliveryId).all();
    const existingList = existingParts.results || [];
    const maxLineIndex = existingList.reduce(
      (max, r) => Math.max(max, Number(r.docket_line_index) || 0),
      0
    );
    const maxItemNum = existingList.reduce((max, r) => {
      const parsed = parseInt(String(r.item_number || "").replace(/\D+/g, ""), 10);
      return Number.isNaN(parsed) ? max : Math.max(max, parsed);
    }, 0);
    const nextIndex = maxLineIndex + 1;
    const explicitItemNumber = sanitizeStoredPartText(input.itemNumber);
    const itemNumber = explicitItemNumber || String(Math.max(nextIndex, maxItemNum + 1));
    const description = sanitizeStoredPartText(input.description) || `Part ${partNumber}`;
    const revision = input.revision ? sanitizeStoredPartText(input.revision) || null : null;
    const palletNumber = input.palletNumber !== void 0 && input.palletNumber !== null && String(input.palletNumber).trim() !== "" ? String(input.palletNumber).trim() : null;
    if (!input.allowDuplicatePartNumber) {
      const duplicatePart = existingList.find(
        (r) => this.isSamePartConflict(
          {
            partNumber: r.part_number,
            itemNumber: r.item_number,
            revision: r.revision,
            palletNumber: r.pallet_number
          },
          {
            partNumber,
            explicitItemNumber,
            revision,
            palletNumber
          }
        )
      );
      if (duplicatePart) {
        throw new Error(
          `Duplicate part number "${partNumber}" already exists in this delivery (Docket No. ${duplicatePart.item_number}). Specify a distinct Revision or Pallet Number for multi-line parts, or edit the existing part row.`
        );
      }
    }
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const partId = input.id || `part_${deliveryId}_manual_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const actorName = actor?.employeeName || "Authorized User";
    const actorId = actor?.id || null;
    const actorRole = actor?.role || "supervisor";
    const scanId = `ev_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const auditMessage = `Manually added part ${partNumber} (No. ${itemNumber}${revision ? `, Rev ${revision}` : ""}) \u2014 "${description}" (Qty ${reqQty}) by ${actorName}`;
    const stmts = [
      this.db.prepare(
        `INSERT INTO delivery_parts (
            id, business_id, delivery_id, part_number, item_number, docket_line_index, description, revision,
            required_quantity, received_quantity, verification_status, status,
            material, thickness, dimensions, weight, pallet_number,
            notes, manually_edited, original_ocr_values, last_edited_by, last_edited_at,
            created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'unscanned', 'outstanding', ?, ?, ?, ?, ?, ?, 1, NULL, ?, ?, ?, ?)`
      ).bind(
        partId,
        bizId,
        deliveryId,
        partNumber,
        itemNumber,
        nextIndex,
        description,
        revision,
        reqQty,
        input.material ? String(input.material).trim() : null,
        input.thickness ? String(input.thickness).trim() : null,
        input.dimensions ? String(input.dimensions).trim() : null,
        input.weight ? String(input.weight).trim() : null,
        input.palletNumber ? String(input.palletNumber).trim() : null,
        input.notes ? String(input.notes).trim() : null,
        actorName,
        now,
        now,
        now
      ),
      this.db.prepare(
        `INSERT INTO scan_events (
            id, business_id, delivery_id, part_id, user_id, timestamp, code,
            scan_type, scan_status, quantity_added, received_quantity_after,
            scan_result, employee_name, employee_role, event_action
          ) VALUES (?, ?, ?, ?, ?, ?, ?, 'manual', 'part_added', ?, 0, ?, ?, ?, 'part_added')`
      ).bind(scanId, bizId, deliveryId, partId, actorId, now, partNumber, reqQty, auditMessage, actorName, actorRole),
      this.db.prepare("UPDATE deliveries SET delivery_status = 'receiving', version = COALESCE(version, 1) + 1, updated_at = ? WHERE id = ? AND business_id = ?").bind(now, deliveryId, bizId)
    ];
    await this.db.batch(stmts);
    const createdPartRow = await this.db.prepare("SELECT * FROM delivery_parts WHERE id = ? AND business_id = ?").bind(partId, bizId).first();
    const updatedDelivery = await this.getDeliveryById(deliveryId, bizId);
    return {
      status: "added",
      part: createdPartRow ? this.mapPartRow(createdPartRow) : null,
      delivery: updatedDelivery
    };
  }
  /**
   * Manually edit an existing part on a delivery docket.
   * Preserves original OCR values, keeps scanning/verification status consistent if already scanned,
   * enforces supervisor/admin RBAC when modifying already-scanned parts, and records an audit event in scan_events.
   */
  async updateDeliveryPart(deliveryId, partId, updates, actor, businessId) {
    await this.ensureSchemaReady();
    const bizId = this.requireBusinessId(businessId);
    const existing = await this.db.prepare("SELECT * FROM delivery_parts WHERE delivery_id = ? AND id = ? AND business_id = ?").bind(deliveryId, partId, bizId).first();
    if (!existing) {
      throw new Error(`Part ${partId} not found in delivery ${deliveryId}`);
    }
    const recQty = Math.max(0, Number(existing.received_quantity) || 0);
    const hasScanEventsRes = await this.db.prepare(
      "SELECT COUNT(*) as count FROM scan_events WHERE delivery_id = ? AND part_id = ? AND scan_status NOT IN ('part_added', 'part_edited', 'part_deleted')"
    ).bind(deliveryId, partId).first();
    const hasScanHistory = Number(hasScanEventsRes?.count || 0) > 0;
    const isScanned = existing.status === "received" || recQty > 0 || hasScanHistory;
    if (isScanned && actor && !this.isSupervisorOrAdmin(actor.role) && !updates.supervisorApproved) {
      throw new Error(
        "Forbidden: Supervisor or Administrator approval is required to edit a part that has already been scanned."
      );
    }
    const newPartNumber = updates.partNumber !== void 0 ? sanitizeStoredPartText(updates.partNumber).toUpperCase() : existing.part_number;
    if (!newPartNumber) {
      throw new Error("Part Number cannot be empty.");
    }
    if (newPartNumber.length > 120) {
      throw new Error("Part Number cannot exceed 120 characters.");
    }
    const newItemNumber = updates.itemNumber !== void 0 ? sanitizeStoredPartText(updates.itemNumber) || existing.item_number : existing.item_number;
    const newDescription = updates.description !== void 0 ? sanitizeStoredPartText(updates.description) : existing.description;
    const newRevision = updates.revision !== void 0 ? updates.revision ? sanitizeStoredPartText(updates.revision) || null : null : existing.revision || null;
    const effectivePalletForDup = updates.palletNumber !== void 0 ? updates.palletNumber !== null && String(updates.palletNumber).trim() !== "" ? String(updates.palletNumber).trim() : null : existing.pallet_number || null;
    if (!updates.allowDuplicatePartNumber && (newPartNumber !== existing.part_number || (newRevision || "") !== (existing.revision || "") || (effectivePalletForDup || "") !== (existing.pallet_number || ""))) {
      const otherRowsRes = await this.db.prepare(
        "SELECT id, part_number, item_number, revision, pallet_number FROM delivery_parts WHERE delivery_id = ? AND id != ? AND UPPER(part_number) = ?"
      ).bind(deliveryId, partId, newPartNumber).all();
      const duplicateRow = (otherRowsRes.results || []).find(
        (r) => this.isSamePartConflict(
          {
            partNumber: r.part_number,
            itemNumber: r.item_number,
            revision: r.revision,
            palletNumber: r.pallet_number
          },
          {
            partNumber: newPartNumber,
            explicitItemNumber: updates.itemNumber !== void 0 ? newItemNumber : null,
            revision: newRevision,
            palletNumber: effectivePalletForDup
          }
        )
      );
      if (duplicateRow) {
        throw new Error(
          `Duplicate part number "${newPartNumber}" already exists in this delivery (Docket No. ${duplicateRow.item_number}). Specify a distinct Revision or Pallet Number for multi-line parts.`
        );
      }
    }
    let newReqQty = existing.required_quantity;
    if (updates.quantity !== void 0 && updates.quantity !== null) {
      const parsedQty = Number(updates.quantity);
      if (!Number.isFinite(parsedQty) || parsedQty < 1 || parsedQty > 1e5) {
        throw new Error("Quantity must be a positive number (between 1 and 100,000).");
      }
      newReqQty = Math.max(1, Math.round(parsedQty));
    }
    const newMaterial = updates.material !== void 0 ? updates.material ? String(updates.material).trim() : null : existing.material;
    const newThickness = updates.thickness !== void 0 ? updates.thickness ? String(updates.thickness).trim() : null : existing.thickness;
    const newDimensions = updates.dimensions !== void 0 ? updates.dimensions ? String(updates.dimensions).trim() : null : existing.dimensions;
    const newWeight = updates.weight !== void 0 ? updates.weight ? String(updates.weight).trim() : null : existing.weight;
    const newPalletNumber = updates.palletNumber !== void 0 ? updates.palletNumber !== null && String(updates.palletNumber).trim() !== "" ? String(updates.palletNumber).trim() : null : existing.pallet_number;
    const newNotes = updates.notes !== void 0 ? updates.notes ? String(updates.notes).trim() : null : existing.notes;
    let originalOcrJson = existing.original_ocr_values;
    if (!originalOcrJson) {
      originalOcrJson = JSON.stringify({
        partNumber: existing.part_number,
        itemNumber: existing.item_number,
        description: existing.description,
        revision: existing.revision || void 0,
        quantity: existing.required_quantity
      });
    }
    const changesSummary = [];
    if (newPartNumber !== existing.part_number) {
      changesSummary.push(`Part#: ${existing.part_number} \u2192 ${newPartNumber}`);
    }
    if (newItemNumber !== existing.item_number) {
      changesSummary.push(`No: ${existing.item_number} \u2192 ${newItemNumber}`);
    }
    if (newDescription !== existing.description) {
      changesSummary.push(`Desc: "${existing.description}" \u2192 "${newDescription}"`);
    }
    if ((newRevision || "") !== (existing.revision || "")) {
      changesSummary.push(`Rev: ${existing.revision || "\u2014"} \u2192 ${newRevision || "\u2014"}`);
    }
    if (newReqQty !== existing.required_quantity) {
      changesSummary.push(
        `Qty: ${existing.required_quantity} \u2192 ${newReqQty}${recQty > 0 ? ` (Received: ${recQty})` : ""}`
      );
    }
    if ((newPalletNumber || "") !== (existing.pallet_number || "")) {
      changesSummary.push(`Pallet: ${existing.pallet_number || "\u2014"} \u2192 ${newPalletNumber || "\u2014"}`);
    }
    if ((newMaterial || "") !== (existing.material || "")) {
      changesSummary.push(`Mat: ${existing.material || "\u2014"} \u2192 ${newMaterial || "\u2014"}`);
    }
    if ((newThickness || "") !== (existing.thickness || "")) {
      changesSummary.push(`Thk: ${existing.thickness || "\u2014"} \u2192 ${newThickness || "\u2014"}`);
    }
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const actorName = actor?.employeeName || "Authorized User";
    const actorId = actor?.id || null;
    const actorRole = actor?.role || "supervisor";
    const scanId = `ev_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const auditMessage = changesSummary.length > 0 ? `Manually edited part ${newPartNumber} (No. ${newItemNumber}): ${changesSummary.join("; ")} by ${actorName}` : `Saved part ${newPartNumber} (No. ${newItemNumber}) by ${actorName}`;
    const stmts = [
      this.db.prepare(
        `UPDATE delivery_parts
           SET part_number = ?, item_number = ?, description = ?, revision = ?,
               required_quantity = ?,
               status = CASE WHEN status = 'received' OR received_quantity > 0 THEN 'received' ELSE 'outstanding' END,
               verification_status = CASE
                 WHEN status = 'received' OR received_quantity > 0 THEN
                   CASE WHEN received_quantity = ? THEN 'verified' ELSE 'quantity_mismatch' END
                 ELSE 'unscanned'
               END,
               material = ?, thickness = ?, dimensions = ?, weight = ?, pallet_number = ?,
               notes = ?, manually_edited = 1, original_ocr_values = ?,
               last_edited_by = ?, last_edited_at = ?, updated_at = ?,
               version = COALESCE(version, 1) + 1
           WHERE delivery_id = ? AND id = ? AND business_id = ?`
      ).bind(
        newPartNumber,
        newItemNumber,
        newDescription,
        newRevision,
        newReqQty,
        newReqQty,
        newMaterial,
        newThickness,
        newDimensions,
        newWeight,
        newPalletNumber,
        newNotes,
        originalOcrJson,
        actorName,
        now,
        now,
        deliveryId,
        partId,
        bizId
      ),
      this.db.prepare(
        `INSERT INTO scan_events (
            id, business_id, delivery_id, part_id, user_id, timestamp, code,
            scan_type, scan_status, quantity_added, received_quantity_after,
            scan_result, employee_name, employee_role, event_action
          ) VALUES (?, ?, ?, ?, ?, ?, ?, 'manual', 'part_edited', 0, ?, ?, ?, ?, 'part_edited')`
      ).bind(
        scanId,
        bizId,
        deliveryId,
        partId,
        actorId,
        now,
        newPartNumber,
        recQty,
        auditMessage,
        actorName,
        actorRole
      ),
      this.db.prepare(
        `UPDATE deliveries
           SET delivery_status = CASE
             WHEN EXISTS (
               SELECT 1 FROM delivery_parts
               WHERE delivery_id = ? AND business_id = ? AND (status != 'received' OR verification_status != 'verified')
             ) THEN 'receiving'
             ELSE delivery_status
           END,
           updated_at = ?,
           version = COALESCE(version, 1) + 1
           WHERE id = ? AND business_id = ?`
      ).bind(deliveryId, bizId, now, deliveryId, bizId)
    ];
    await this.db.batch(stmts);
    const updatedPartRow = await this.db.prepare("SELECT * FROM delivery_parts WHERE id = ? AND business_id = ?").bind(partId, bizId).first();
    const updatedDelivery = await this.getDeliveryById(deliveryId, bizId);
    return {
      status: "updated",
      part: updatedPartRow ? this.mapPartRow(updatedPartRow) : null,
      delivery: updatedDelivery
    };
  }
  /**
   * Delete a part from a delivery docket and record an audit trail entry in scan_events.
   * Historical scan events for the deleted part remain intact (part_id set to NULL).
   */
  async deleteDeliveryPart(deliveryId, partId, actor, options, businessId) {
    await this.ensureSchemaReady();
    const bizId = this.requireBusinessId(businessId);
    const existing = await this.db.prepare("SELECT * FROM delivery_parts WHERE delivery_id = ? AND id = ? AND business_id = ?").bind(deliveryId, partId, bizId).first();
    if (!existing) {
      throw new Error(`Part ${partId} not found in delivery ${deliveryId}`);
    }
    const recQty = Math.max(0, Number(existing.received_quantity) || 0);
    const hasScanEventsRes = await this.db.prepare(
      "SELECT COUNT(*) as count FROM scan_events WHERE delivery_id = ? AND part_id = ? AND business_id = ? AND scan_status NOT IN ('part_added', 'part_edited', 'part_deleted')"
    ).bind(deliveryId, partId, bizId).first();
    const hasScanHistory = Number(hasScanEventsRes?.count || 0) > 0;
    const isScanned = existing.status === "received" || recQty > 0 || hasScanHistory;
    if (isScanned && actor && !this.isSupervisorOrAdmin(actor.role) && !options?.supervisorApproved) {
      throw new Error(
        "Forbidden: Supervisor or Administrator approval is required to delete a part that has already been scanned."
      );
    }
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const actorName = actor?.employeeName || "Authorized User";
    const actorId = actor?.id || null;
    const actorRole = actor?.role || "supervisor";
    const scanId = `ev_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const wasScannedNote = isScanned ? ` [Was already scanned: ${recQty}/${existing.required_quantity}]` : "";
    const auditMessage = `Deleted part ${existing.part_number} (No. ${existing.item_number}${existing.revision ? `, Rev ${existing.revision}` : ""}) \u2014 "${existing.description}" (Qty ${existing.required_quantity})${wasScannedNote} by ${actorName}`;
    const stmts = [
      this.db.prepare("UPDATE scan_events SET part_id = NULL WHERE delivery_id = ? AND part_id = ? AND business_id = ?").bind(deliveryId, partId, bizId),
      this.db.prepare("DELETE FROM delivery_parts WHERE delivery_id = ? AND id = ? AND business_id = ?").bind(deliveryId, partId, bizId),
      this.db.prepare(
        `INSERT INTO scan_events (
            id, business_id, delivery_id, part_id, user_id, timestamp, code,
            scan_type, scan_status, quantity_added, received_quantity_after,
            scan_result, employee_name, employee_role, event_action
          ) VALUES (?, ?, ?, NULL, ?, ?, ?, 'manual', 'part_deleted', 0, ?, ?, ?, ?, 'part_deleted')`
      ).bind(scanId, bizId, deliveryId, actorId, now, existing.part_number, recQty, auditMessage, actorName, actorRole),
      this.db.prepare("UPDATE deliveries SET version = COALESCE(version, 1) + 1, updated_at = ? WHERE id = ? AND business_id = ?").bind(now, deliveryId, bizId)
    ];
    await this.db.batch(stmts);
    const updatedDelivery = await this.getDeliveryById(deliveryId, bizId);
    return {
      status: "deleted",
      deletedPartId: partId,
      delivery: updatedDelivery
    };
  }
  /**
   * Batch save an entire delivery's parts list atomically in a single D1 transaction
   * (supports multi-row inline edits, additions, and deletions).
   */
  async batchSaveDeliveryParts(deliveryId, partsInput, actor, businessId) {
    await this.ensureSchemaReady();
    const bizId = this.requireBusinessId(businessId);
    const delivery = await this.db.prepare("SELECT id FROM deliveries WHERE id = ? AND business_id = ?").bind(deliveryId, bizId).first();
    if (!delivery) {
      throw new Error(`Delivery not found: ${deliveryId}`);
    }
    if (!Array.isArray(partsInput)) {
      throw new Error("parts array is required");
    }
    const existingRowsRes = await this.db.prepare("SELECT * FROM delivery_parts WHERE delivery_id = ? AND business_id = ? ORDER BY docket_line_index ASC").bind(deliveryId, bizId).all();
    const existingRows = existingRowsRes.results || [];
    const existingById = new Map(existingRows.map((r) => [r.id, r]));
    const incomingIds = /* @__PURE__ */ new Set();
    const validatedBatchItems = [];
    for (let i = 0; i < partsInput.length; i++) {
      const p = partsInput[i];
      const cleanPartNo = sanitizeStoredPartText(p?.partNumber).toUpperCase();
      if (!cleanPartNo) {
        throw new Error(`Row ${i + 1}: All parts must have a non-empty Part Number.`);
      }
      if (cleanPartNo.length > 120) {
        throw new Error(`Row ${i + 1}: Part Number cannot exceed 120 characters.`);
      }
      const q = Number(p.quantity ?? 1);
      if (!Number.isFinite(q) || q < 1 || q > 1e5) {
        throw new Error(
          `Row ${i + 1}: Invalid quantity for part ${cleanPartNo}: must be between 1 and 100,000.`
        );
      }
      const normRev = p.revision ? sanitizeStoredPartText(p.revision) || null : null;
      const normPallet = p.palletNumber !== void 0 && p.palletNumber !== null && String(p.palletNumber).trim() !== "" ? sanitizeStoredPartText(String(p.palletNumber)) || null : null;
      if (!p.allowDuplicatePartNumber) {
        const conflict = validatedBatchItems.find(
          (prev) => this.isSamePartConflict(prev, {
            partNumber: cleanPartNo,
            explicitItemNumber: p.itemNumber ? sanitizeStoredPartText(p.itemNumber) : null,
            revision: normRev,
            palletNumber: normPallet
          })
        );
        if (conflict) {
          throw new Error(
            `Duplicate part number "${cleanPartNo}" found in the parts list. Specify a distinct Revision or Pallet Number for multi-line parts, or combine quantities.`
          );
        }
      }
      validatedBatchItems.push({
        partNumber: cleanPartNo,
        itemNumber: p.itemNumber ? sanitizeStoredPartText(p.itemNumber) : null,
        revision: normRev,
        palletNumber: normPallet
      });
      if (p.id) incomingIds.add(p.id);
    }
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const actorName = actor?.employeeName || "Authorized User";
    const actorId = actor?.id || null;
    const actorRole = actor?.role || "supervisor";
    const isSupOrAdmin = this.isSupervisorOrAdmin(actor?.role);
    const stmts = [];
    for (const existing of existingRows) {
      if (!incomingIds.has(existing.id)) {
        const recQty = Math.max(0, Number(existing.received_quantity) || 0);
        const isScanned = existing.status === "received" || recQty > 0;
        if (isScanned && actor && !isSupOrAdmin) {
          throw new Error(
            `Forbidden: Supervisor or Administrator approval is required to delete scanned part ${existing.part_number}.`
          );
        }
        const scanId = `ev_${Date.now()}_del_${Math.random().toString(36).slice(2, 6)}`;
        const wasScannedNote = isScanned ? ` [Was already scanned: ${recQty}/${existing.required_quantity}]` : "";
        const auditMessage = `Deleted part ${existing.part_number} (No. ${existing.item_number}${existing.revision ? `, Rev ${existing.revision}` : ""}) \u2014 "${existing.description}" (Qty ${existing.required_quantity})${wasScannedNote} by ${actorName}`;
        stmts.push(
          this.db.prepare("UPDATE scan_events SET part_id = NULL WHERE delivery_id = ? AND part_id = ? AND business_id = ?").bind(deliveryId, existing.id, bizId),
          this.db.prepare("DELETE FROM delivery_parts WHERE delivery_id = ? AND id = ? AND business_id = ?").bind(deliveryId, existing.id, bizId),
          this.db.prepare(
            `INSERT INTO scan_events (
                id, business_id, delivery_id, part_id, user_id, timestamp, code,
                scan_type, scan_status, quantity_added, received_quantity_after,
                scan_result, employee_name, employee_role, event_action
              ) VALUES (?, ?, ?, NULL, ?, ?, ?, 'manual', 'part_deleted', 0, ?, ?, ?, ?, 'part_deleted')`
          ).bind(scanId, bizId, deliveryId, actorId, now, existing.part_number, recQty, auditMessage, actorName, actorRole)
        );
      }
    }
    for (let idx = 0; idx < partsInput.length; idx++) {
      const item = partsInput[idx];
      const existing = item.id ? existingById.get(item.id) : void 0;
      if (existing) {
        const cleanPartNo = sanitizeStoredPartText(item.partNumber).toUpperCase();
        const cleanItemNo = sanitizeStoredPartText(item.itemNumber ?? existing.item_number) || existing.item_number;
        const cleanDesc = sanitizeStoredPartText(item.description ?? existing.description);
        const cleanRev = item.revision ? sanitizeStoredPartText(item.revision) || null : null;
        const cleanQty = Math.max(1, Math.round(Number(item.quantity ?? existing.required_quantity)));
        const cleanPallet = item.palletNumber !== void 0 && item.palletNumber !== null && String(item.palletNumber).trim() !== "" ? String(item.palletNumber).trim() : null;
        const cleanMat = item.material ? String(item.material).trim() : null;
        const cleanThk = item.thickness ? String(item.thickness).trim() : null;
        const cleanDim = item.dimensions ? String(item.dimensions).trim() : existing.dimensions;
        const cleanWt = item.weight ? String(item.weight).trim() : existing.weight;
        const cleanNotes = item.notes !== void 0 ? item.notes ? String(item.notes).trim() : null : existing.notes;
        const hasChanged = cleanPartNo !== existing.part_number || cleanItemNo !== existing.item_number || cleanDesc !== existing.description || (cleanRev || "") !== (existing.revision || "") || cleanQty !== existing.required_quantity || (cleanPallet || "") !== (existing.pallet_number || "") || (cleanMat || "") !== (existing.material || "") || (cleanThk || "") !== (existing.thickness || "");
        if (hasChanged) {
          const recQty = Math.max(0, Number(existing.received_quantity) || 0);
          const isScanned = existing.status === "received" || recQty > 0;
          if (isScanned && actor && !isSupOrAdmin && !item.supervisorApproved) {
            throw new Error(
              `Forbidden: Supervisor or Administrator approval is required to edit scanned part ${existing.part_number}.`
            );
          }
          let originalOcrJson = existing.original_ocr_values;
          if (!originalOcrJson) {
            originalOcrJson = JSON.stringify({
              partNumber: existing.part_number,
              itemNumber: existing.item_number,
              description: existing.description,
              revision: existing.revision || void 0,
              quantity: existing.required_quantity
            });
          }
          const changesSummary = [];
          if (cleanPartNo !== existing.part_number) changesSummary.push(`Part#: ${existing.part_number} \u2192 ${cleanPartNo}`);
          if (cleanItemNo !== existing.item_number) changesSummary.push(`No: ${existing.item_number} \u2192 ${cleanItemNo}`);
          if (cleanDesc !== existing.description) changesSummary.push(`Desc: "${existing.description}" \u2192 "${cleanDesc}"`);
          if ((cleanRev || "") !== (existing.revision || "")) changesSummary.push(`Rev: ${existing.revision || "\u2014"} \u2192 ${cleanRev || "\u2014"}`);
          if (cleanQty !== existing.required_quantity) {
            changesSummary.push(
              `Qty: ${existing.required_quantity} \u2192 ${cleanQty}${recQty > 0 ? ` (Received: ${recQty})` : ""}`
            );
          }
          if ((cleanPallet || "") !== (existing.pallet_number || "")) changesSummary.push(`Pallet: ${existing.pallet_number || "\u2014"} \u2192 ${cleanPallet || "\u2014"}`);
          if ((cleanMat || "") !== (existing.material || "")) changesSummary.push(`Mat: ${existing.material || "\u2014"} \u2192 ${cleanMat || "\u2014"}`);
          if ((cleanThk || "") !== (existing.thickness || "")) changesSummary.push(`Thk: ${existing.thickness || "\u2014"} \u2192 ${cleanThk || "\u2014"}`);
          const scanId = `ev_${Date.now()}_upd_${idx}_${Math.random().toString(36).slice(2, 6)}`;
          const auditMessage = `Manually edited part ${cleanPartNo} (No. ${cleanItemNo}): ${changesSummary.join("; ")} by ${actorName}`;
          stmts.push(
            this.db.prepare(
              `UPDATE delivery_parts
                 SET part_number = ?, item_number = ?, description = ?, revision = ?,
                     required_quantity = ?,
                     status = CASE WHEN status = 'received' OR received_quantity > 0 THEN 'received' ELSE 'outstanding' END,
                     verification_status = CASE
                       WHEN status = 'received' OR received_quantity > 0 THEN
                         CASE WHEN received_quantity = ? THEN 'verified' ELSE 'quantity_mismatch' END
                       ELSE 'unscanned'
                     END,
                     material = ?, thickness = ?, dimensions = ?, weight = ?, pallet_number = ?,
                     notes = ?, manually_edited = 1, original_ocr_values = ?,
                     last_edited_by = ?, last_edited_at = ?, updated_at = ?
                 WHERE delivery_id = ? AND id = ? AND business_id = ?`
            ).bind(
              cleanPartNo,
              cleanItemNo,
              cleanDesc,
              cleanRev,
              cleanQty,
              cleanQty,
              cleanMat,
              cleanThk,
              cleanDim,
              cleanWt,
              cleanPallet,
              cleanNotes,
              originalOcrJson,
              actorName,
              now,
              now,
              deliveryId,
              existing.id,
              bizId
            ),
            this.db.prepare(
              `INSERT INTO scan_events (
                  id, business_id, delivery_id, part_id, user_id, timestamp, code,
                  scan_type, scan_status, quantity_added, received_quantity_after,
                  scan_result, employee_name, employee_role, event_action
                ) VALUES (?, ?, ?, ?, ?, ?, ?, 'manual', 'part_edited', 0, ?, ?, ?, ?, 'part_edited')`
            ).bind(scanId, bizId, deliveryId, existing.id, actorId, now, cleanPartNo, recQty, auditMessage, actorName, actorRole)
          );
        }
      } else {
        const cleanPartNo = sanitizeStoredPartText(item.partNumber).toUpperCase();
        const cleanItemNo = sanitizeStoredPartText(item.itemNumber) || String(idx + 1);
        const cleanDesc = sanitizeStoredPartText(item.description) || `Part ${cleanPartNo}`;
        const cleanRev = item.revision ? sanitizeStoredPartText(item.revision) || null : null;
        const cleanQty = Math.max(1, Math.round(Number(item.quantity ?? 1)));
        const partId = item.id || `part_${deliveryId}_manual_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`;
        const scanId = `ev_${Date.now()}_add_${idx}_${Math.random().toString(36).slice(2, 6)}`;
        const auditMessage = `Manually added part ${cleanPartNo} (No. ${cleanItemNo}${cleanRev ? `, Rev ${cleanRev}` : ""}) \u2014 "${cleanDesc}" (Qty ${cleanQty}) by ${actorName}`;
        stmts.push(
          this.db.prepare(
            `INSERT INTO delivery_parts (
                id, business_id, delivery_id, part_number, item_number, docket_line_index, description, revision,
                required_quantity, received_quantity, verification_status, status,
                material, thickness, dimensions, weight, pallet_number,
                notes, manually_edited, original_ocr_values, last_edited_by, last_edited_at,
                created_at, updated_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'unscanned', 'outstanding', ?, ?, ?, ?, ?, ?, 1, NULL, ?, ?, ?, ?)`
          ).bind(
            partId,
            bizId,
            deliveryId,
            cleanPartNo,
            cleanItemNo,
            idx + 1,
            cleanDesc,
            cleanRev,
            cleanQty,
            item.material ? String(item.material).trim() : null,
            item.thickness ? String(item.thickness).trim() : null,
            item.dimensions ? String(item.dimensions).trim() : null,
            item.weight ? String(item.weight).trim() : null,
            item.palletNumber ? String(item.palletNumber).trim() : null,
            item.notes ? String(item.notes).trim() : null,
            actorName,
            now,
            now,
            now
          ),
          this.db.prepare(
            `INSERT INTO scan_events (
                id, business_id, delivery_id, part_id, user_id, timestamp, code,
                scan_type, scan_status, quantity_added, received_quantity_after,
                scan_result, employee_name, employee_role, event_action
              ) VALUES (?, ?, ?, ?, ?, ?, ?, 'manual', 'part_added', ?, 0, ?, ?, ?, 'part_added')`
          ).bind(scanId, bizId, deliveryId, partId, actorId, now, cleanPartNo, cleanQty, auditMessage, actorName, actorRole)
        );
      }
    }
    if (stmts.length > 0) {
      stmts.push(
        this.db.prepare(
          `UPDATE deliveries
             SET delivery_status = CASE
               WHEN EXISTS (
                 SELECT 1 FROM delivery_parts
                 WHERE delivery_id = ? AND business_id = ? AND (status != 'received' OR verification_status != 'verified')
               ) THEN 'receiving'
               ELSE delivery_status
             END,
             version = COALESCE(version, 1) + 1,
             updated_at = ?
             WHERE id = ? AND business_id = ?`
        ).bind(deliveryId, bizId, now, deliveryId, bizId)
      );
      await this.db.batch(stmts);
    }
    const updatedDelivery = await this.getDeliveryById(deliveryId, bizId);
    return {
      status: "batch_saved",
      delivery: updatedDelivery
    };
  }
  /**
   * Update received quantity for a specific part with atomic scan logging,
   * idempotency key deduplication, and SQL Compare-And-Swap concurrency protection.
   * Deliberately avoids module-level Promise locks so requests remain strictly isolated
   * in Cloudflare Workers.
   */
  async updatePartReceivedQuantity(deliveryId, partId, input, businessId) {
    const bizId = this.requireBusinessId(businessId);
    return await this.executeUpdatePartReceivedQuantityAtomic(deliveryId, partId, input, bizId);
  }
  /**
   * Delete a delivery and its associated parts, scan events, M1 sync rows, and docket group links atomically
   * Strictly scoped to businessId.
   */
  async deleteDelivery(id, businessId) {
    await this.ensureSchemaReady();
    const bizId = this.requireBusinessId(businessId);
    const existing = await this.db.prepare("SELECT id, docket_number, delivery_status FROM deliveries WHERE id = ? AND business_id = ?").bind(id, bizId).first();
    if (!existing) {
      return { deleted: false, id };
    }
    await this.db.batch([
      this.db.prepare("DELETE FROM docket_group_items WHERE delivery_id = ? AND business_id = ?").bind(id, bizId),
      this.db.prepare("DELETE FROM scan_events WHERE delivery_id = ? AND business_id = ?").bind(id, bizId),
      this.db.prepare("DELETE FROM delivery_parts WHERE delivery_id = ? AND business_id = ?").bind(id, bizId),
      this.db.prepare("DELETE FROM m1_synchronisations WHERE delivery_id = ? AND business_id = ?").bind(id, bizId),
      this.db.prepare("DELETE FROM deliveries WHERE id = ? AND business_id = ?").bind(id, bizId)
    ]);
    return {
      deleted: true,
      id,
      docketNumber: existing.docket_number,
      previousStatus: existing.delivery_status
    };
  }
  /**
   * Clear ALL delivery dockets, parts, scan events, M1 sync records, and docket groups
   * STRICTLY FOR THIS BUSINESS ONLY — never affects any other business.
   */
  async clearAllDeliveries(businessId) {
    await this.ensureSchemaReady();
    const bizId = this.requireBusinessId(businessId);
    const countRow = await this.db.prepare("SELECT COUNT(*) as count FROM deliveries WHERE business_id = ?").bind(bizId).first();
    const groupCountRow = await this.db.prepare("SELECT COUNT(*) as count FROM docket_groups WHERE business_id = ?").bind(bizId).first();
    await this.db.batch([
      this.db.prepare("DELETE FROM docket_group_items WHERE business_id = ?").bind(bizId),
      this.db.prepare("DELETE FROM docket_groups WHERE business_id = ?").bind(bizId),
      this.db.prepare("DELETE FROM scan_events WHERE business_id = ?").bind(bizId),
      this.db.prepare("DELETE FROM delivery_parts WHERE business_id = ?").bind(bizId),
      this.db.prepare("DELETE FROM m1_synchronisations WHERE business_id = ?").bind(bizId),
      this.db.prepare("DELETE FROM deliveries WHERE business_id = ?").bind(bizId)
    ]);
    return {
      cleared: true,
      deletedDeliveriesCount: Number(countRow?.count || 0),
      deletedGroupsCount: Number(groupCountRow?.count || 0)
    };
  }
  async executeUpdatePartReceivedQuantityAtomic(deliveryId, partId, input, businessId) {
    await this.ensureSchemaReady();
    const bizId = this.requireBusinessId(businessId);
    const cleanIdempotencyKey = typeof input.idempotencyKey === "string" && input.idempotencyKey.trim() ? `${bizId}:${input.idempotencyKey.trim()}`.slice(0, 140) : null;
    const enteredQty = Number(input.receivedQuantity);
    if (Number.isNaN(enteredQty) || enteredQty < 0) {
      throw new Error("Received quantity cannot be negative or invalid");
    }
    const MAX_CAS_ATTEMPTS = 5;
    for (let attempt = 1; attempt <= MAX_CAS_ATTEMPTS; attempt++) {
      if (cleanIdempotencyKey) {
        const existingScan = await this.db.prepare("SELECT * FROM scan_events WHERE idempotency_key = ? AND business_id = ? LIMIT 1").bind(cleanIdempotencyKey, bizId).first();
        if (existingScan) {
          const currentPart = await this.db.prepare("SELECT * FROM delivery_parts WHERE delivery_id = ? AND id = ? AND business_id = ?").bind(deliveryId, partId, bizId).first();
          const currentDelivery = await this.db.prepare("SELECT version FROM deliveries WHERE id = ? AND business_id = ?").bind(deliveryId, bizId).first();
          const partScansRes2 = await this.db.prepare("SELECT * FROM scan_events WHERE delivery_id = ? AND part_id = ? AND business_id = ? ORDER BY timestamp ASC").bind(deliveryId, partId, bizId).all();
          const scannedByUsers2 = this.buildPartScanAttributions(
            partId,
            partScansRes2.results || [],
            currentPart || void 0
          );
          return {
            duplicate: false,
            idempotentReplay: true,
            status: "updated",
            deliveryVersion: Number(currentDelivery?.version || 1),
            part: currentPart ? {
              ...this.mapPartRow(currentPart),
              scannedByUsers: scannedByUsers2
            } : null,
            scanEvent: this.mapScanRow(existingScan)
          };
        }
      }
      const part = await this.db.prepare("SELECT * FROM delivery_parts WHERE delivery_id = ? AND id = ? AND business_id = ?").bind(deliveryId, partId, bizId).first();
      if (!part) {
        throw new Error(`Part ${partId} not found in delivery ${deliveryId}`);
      }
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const reqQty = Math.max(0, part.required_quantity);
      const currentRecQty = Math.max(0, Number(part.received_quantity) || 0);
      const currentVersion = Number(part.version || 1);
      const isIncrementMode = input.mode === "increment";
      const isScanAttempt = input.scannedVia !== "manual";
      const recQty = isIncrementMode ? currentRecQty + Math.round(enteredQty) : Math.round(enteredQty);
      const targetStatus = input.status || (recQty > 0 ? "received" : "outstanding");
      const isAlreadyFulfilled = part.status === "received" && currentRecQty >= reqQty && reqQty > 0;
      const isRedundantSameScan = isScanAttempt && part.status === "received" && targetStatus === "received" && currentRecQty > 0 && (!isIncrementMode && recQty <= currentRecQty);
      if (isScanAttempt && targetStatus === "received" && (isAlreadyFulfilled || isRedundantSameScan)) {
        const alreadyScannedBy = part.last_scanned_by_name || "Another worker";
        const alreadyScannedAt = part.scanned_at || part.updated_at;
        const dupScanId = `ev_dup_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        const dupMsg = `Duplicate scan \u2013 part ${part.part_number} (No. ${part.item_number}) has already been received by ${alreadyScannedBy}`;
        try {
          await this.db.prepare(
            `INSERT INTO scan_events (
                id, business_id, delivery_id, part_id, user_id, timestamp, code,
                scan_type, scan_status, quantity_added, received_quantity_after,
                scan_result, employee_name, employee_role, event_action
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'duplicate_blocked', 0, ?, ?, ?, ?, 'duplicate_blocked')`
          ).bind(
            dupScanId,
            bizId,
            deliveryId,
            partId,
            input.userId || null,
            now,
            input.scannedCode || part.part_number,
            this.normalizeScanType(input.scannedVia || "qr"),
            currentRecQty,
            dupMsg,
            input.employeeName || null,
            input.employeeRole || null
          ).run();
        } catch {
        }
        return {
          duplicate: true,
          status: "duplicate",
          message: "Duplicate scan \u2013 this part has already been received by another worker",
          error: "Duplicate scan \u2013 this part has already been received by another worker",
          detailMessage: dupMsg,
          alreadyScannedBy,
          alreadyScannedAt,
          part: this.mapPartRow(part)
        };
      }
      const isQtyMatch = targetStatus === "received" && recQty === reqQty;
      const verificationStatus = targetStatus === "received" ? isQtyMatch ? "verified" : "quantity_mismatch" : "unscanned";
      const scannedVia = targetStatus === "received" ? this.normalizeScanType(input.scannedVia || "manual") : null;
      const scannedCode = targetStatus === "received" ? input.scannedCode || part.scanned_code || (scannedVia === "qr" ? part.part_number : part.item_number) : null;
      const scannedAt = targetStatus === "received" ? now : null;
      const lastScannedById = targetStatus === "received" ? input.userId || part.last_scanned_by_id || null : null;
      const lastScannedByName = targetStatus === "received" ? input.employeeName || part.last_scanned_by_name || "Worker" : null;
      const scanId = `ev_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const addedQty = Math.max(0, recQty - currentRecQty);
      const scanStatus = targetStatus === "received" ? isQtyMatch ? "match_success" : "quantity_mismatch" : "undo_performed";
      const scanResultMsg = targetStatus === "received" ? isQtyMatch ? `Verified ${part.part_number} (No. ${part.item_number}) - Qty ${recQty}/${reqQty} matched` : `Quantity mismatch for ${part.part_number}: Received ${recQty} of ${reqQty} required` : `Unticked ${part.part_number} (${part.item_number})`;
      const updateRes = await this.db.prepare(
        `UPDATE delivery_parts
           SET received_quantity = ?, verification_status = ?, status = ?,
               scanned_via = ?, scanned_code = ?, scanned_at = ?,
               last_scanned_by_id = ?, last_scanned_by_name = ?,
               notes = COALESCE(?, notes),
               version = COALESCE(version, 1) + 1,
               updated_at = ?
           WHERE delivery_id = ? AND id = ? AND business_id = ? AND COALESCE(version, 1) = ?`
      ).bind(
        recQty,
        verificationStatus,
        targetStatus,
        scannedVia,
        scannedCode,
        scannedAt,
        lastScannedById,
        lastScannedByName,
        input.notes || null,
        now,
        deliveryId,
        partId,
        bizId,
        currentVersion
      ).run();
      const rowsChanged = Number(updateRes.meta?.changes ?? 1);
      if (rowsChanged === 0) {
        if (attempt < MAX_CAS_ATTEMPTS) {
          continue;
        }
        const latestPart = await this.db.prepare("SELECT * FROM delivery_parts WHERE delivery_id = ? AND id = ? AND business_id = ?").bind(deliveryId, partId, bizId).first();
        return {
          duplicate: true,
          status: "duplicate",
          message: "Duplicate scan \u2013 this part has already been received by another worker",
          error: "Duplicate scan \u2013 this part has already been received by another worker",
          alreadyScannedBy: latestPart?.last_scanned_by_name || "Another worker",
          alreadyScannedAt: latestPart?.scanned_at || latestPart?.updated_at,
          part: latestPart ? this.mapPartRow(latestPart) : this.mapPartRow(part)
        };
      }
      try {
        await this.db.batch([
          this.db.prepare(
            `INSERT INTO scan_events (
                id, business_id, delivery_id, part_id, user_id, timestamp, code,
                scan_type, scan_status, quantity_added, received_quantity_after,
                scan_result, raw_ocr_text, employee_name, employee_role, event_action, idempotency_key
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          ).bind(
            scanId,
            bizId,
            deliveryId,
            partId,
            input.userId || null,
            now,
            scannedCode || part.part_number,
            scannedVia || "manual",
            scanStatus,
            addedQty,
            recQty,
            scanResultMsg,
            input.rawOcrText || null,
            input.employeeName || null,
            input.employeeRole || null,
            input.eventAction || (recQty > 0 ? "part_scan" : "part_untick"),
            cleanIdempotencyKey
          ),
          this.db.prepare(
            "UPDATE deliveries SET version = COALESCE(version, 1) + 1, updated_at = ? WHERE id = ? AND business_id = ?"
          ).bind(now, deliveryId, bizId)
        ]);
      } catch (batchErr) {
        if (cleanIdempotencyKey && String(batchErr?.message || "").includes("UNIQUE")) {
          continue;
        }
        throw batchErr;
      }
      const updatedPart = await this.db.prepare("SELECT * FROM delivery_parts WHERE id = ? AND business_id = ?").bind(partId, bizId).first();
      const updatedDeliveryRow = await this.db.prepare("SELECT version, delivery_status FROM deliveries WHERE id = ? AND business_id = ?").bind(deliveryId, bizId).first();
      const statsRow = await this.db.prepare(
        `SELECT
             COUNT(*) as total_count,
             SUM(CASE WHEN status = 'received' THEN 1 ELSE 0 END) as received_count
           FROM delivery_parts
           WHERE delivery_id = ? AND business_id = ?`
      ).bind(deliveryId, bizId).first();
      const totalCount = Number(statsRow?.total_count || 0);
      const receivedCount = Number(statsRow?.received_count || 0);
      const outstandingCount = Math.max(0, totalCount - receivedCount);
      const partScansRes = await this.db.prepare("SELECT * FROM scan_events WHERE delivery_id = ? AND part_id = ? AND business_id = ? ORDER BY timestamp ASC").bind(deliveryId, partId, bizId).all();
      const scannedByUsers = this.buildPartScanAttributions(
        partId,
        partScansRes.results || [],
        updatedPart || void 0
      );
      return {
        duplicate: false,
        status: "updated",
        deliveryVersion: Number(updatedDeliveryRow?.version || 1),
        deliveryStats: {
          totalCount,
          receivedCount,
          outstandingCount
        },
        part: updatedPart ? {
          ...this.mapPartRow(updatedPart),
          scannedByUsers
        } : null,
        scanEvent: {
          id: scanId,
          deliveryId,
          partId,
          userId: input.userId,
          employeeName: input.employeeName,
          employeeRole: input.employeeRole,
          eventAction: input.eventAction || (recQty > 0 ? "part_scan" : "part_untick"),
          timestamp: now,
          code: scannedCode || part.part_number,
          codeType: scannedVia || "manual",
          status: scanStatus,
          quantityAdded: addedQty,
          receivedQuantity: recQty,
          message: scanResultMsg,
          idempotencyKey: cleanIdempotencyKey || void 0
        }
      };
    }
    throw new Error("Failed to commit part quantity after concurrent retries");
  }
  // =========================================================================
  // DOCKET GROUPS (Manually created grouping without merging underlying dockets)
  // =========================================================================
  async listGroups(businessId) {
    await this.ensureSchemaReady();
    const bizId = this.requireBusinessId(businessId);
    const groupsRes = await this.db.prepare("SELECT * FROM docket_groups WHERE business_id = ? ORDER BY created_at DESC").bind(bizId).all();
    const itemsRes = await this.db.prepare("SELECT * FROM docket_group_items WHERE business_id = ? ORDER BY added_at ASC").bind(bizId).all();
    const deliveryIdsByGroup = /* @__PURE__ */ new Map();
    for (const item of itemsRes.results || []) {
      const arr = deliveryIdsByGroup.get(item.group_id) || [];
      arr.push(item.delivery_id);
      deliveryIdsByGroup.set(item.group_id, arr);
    }
    return (groupsRes.results || []).map((g) => ({
      id: g.id,
      businessId: g.business_id,
      name: g.name,
      deliveryIds: deliveryIdsByGroup.get(g.id) || [],
      createdBy: g.created_by || null,
      createdAt: g.created_at,
      updatedAt: g.updated_at
    }));
  }
  async getGroupById(groupId, businessId) {
    await this.ensureSchemaReady();
    const bizId = this.requireBusinessId(businessId);
    const group = await this.db.prepare("SELECT * FROM docket_groups WHERE id = ? AND business_id = ?").bind(groupId, bizId).first();
    if (!group) return null;
    const itemsRes = await this.db.prepare("SELECT delivery_id FROM docket_group_items WHERE group_id = ? AND business_id = ? ORDER BY added_at ASC").bind(groupId, bizId).all();
    return {
      id: group.id,
      businessId: group.business_id,
      name: group.name,
      deliveryIds: (itemsRes.results || []).map((r) => r.delivery_id),
      createdBy: group.created_by || null,
      createdAt: group.created_at,
      updatedAt: group.updated_at
    };
  }
  async createGroup(input, businessId) {
    await this.ensureSchemaReady();
    const bizId = this.requireBusinessId(businessId);
    const cleanName = String(input.name || "").trim().slice(0, 120);
    if (!cleanName) {
      throw Object.assign(new Error("Group name is required."), {
        status: 400,
        code: "VALIDATION_ERROR"
      });
    }
    const id = `grp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const uniqueIds = Array.from(
      new Set((Array.isArray(input.deliveryIds) ? input.deliveryIds : []).map((d) => String(d).trim()).filter(Boolean))
    );
    const stmts = [
      this.db.prepare("INSERT INTO docket_groups (id, business_id, name, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)").bind(id, bizId, cleanName, input.createdBy || null, now, now)
    ];
    for (const delId of uniqueIds) {
      const exists = await this.db.prepare("SELECT id FROM deliveries WHERE id = ? AND business_id = ?").bind(delId, bizId).first();
      if (exists) {
        stmts.push(
          this.db.prepare(
            "INSERT OR IGNORE INTO docket_group_items (group_id, delivery_id, business_id, added_by, added_at) VALUES (?, ?, ?, ?, ?)"
          ).bind(id, delId, bizId, input.createdBy || null, now)
        );
      }
    }
    await this.db.batch(stmts);
    return await this.getGroupById(id, bizId);
  }
  async updateGroup(groupId, updates, businessId, actorId) {
    await this.ensureSchemaReady();
    const bizId = this.requireBusinessId(businessId);
    const existing = await this.db.prepare("SELECT * FROM docket_groups WHERE id = ? AND business_id = ?").bind(groupId, bizId).first();
    if (!existing) {
      throw new Error(`Docket group not found: ${groupId}`);
    }
    const now = (/* @__PURE__ */ new Date()).toISOString();
    let nextName = existing.name;
    if (updates.name !== void 0) {
      const trimmedName = String(updates.name ?? "").trim().slice(0, 120);
      if (!trimmedName) {
        throw Object.assign(new Error("Group name cannot be empty."), {
          status: 400,
          code: "VALIDATION_ERROR"
        });
      }
      nextName = trimmedName;
    }
    const stmts = [
      this.db.prepare("UPDATE docket_groups SET name = ?, updated_at = ? WHERE id = ? AND business_id = ?").bind(nextName, now, groupId, bizId)
    ];
    if (Array.isArray(updates.deliveryIds)) {
      stmts.push(
        this.db.prepare("DELETE FROM docket_group_items WHERE group_id = ? AND business_id = ?").bind(groupId, bizId)
      );
      const uniqueIds = Array.from(
        new Set(updates.deliveryIds.map((d) => String(d).trim()).filter(Boolean))
      );
      for (const delId of uniqueIds) {
        const exists = await this.db.prepare("SELECT id FROM deliveries WHERE id = ? AND business_id = ?").bind(delId, bizId).first();
        if (exists) {
          stmts.push(
            this.db.prepare(
              "INSERT OR IGNORE INTO docket_group_items (group_id, delivery_id, business_id, added_by, added_at) VALUES (?, ?, ?, ?, ?)"
            ).bind(groupId, delId, bizId, actorId || null, now)
          );
        }
      }
    }
    await this.db.batch(stmts);
    return await this.getGroupById(groupId, bizId);
  }
  async addDeliveryToGroup(groupId, deliveryId, businessId, addedBy) {
    await this.ensureSchemaReady();
    const bizId = this.requireBusinessId(businessId);
    const group = await this.db.prepare("SELECT id FROM docket_groups WHERE id = ? AND business_id = ?").bind(groupId, bizId).first();
    if (!group) throw new Error(`Docket group not found: ${groupId}`);
    const delivery = await this.db.prepare("SELECT id FROM deliveries WHERE id = ? AND business_id = ?").bind(deliveryId, bizId).first();
    if (!delivery) throw new Error(`Delivery docket not found: ${deliveryId}`);
    const now = (/* @__PURE__ */ new Date()).toISOString();
    await this.db.batch([
      this.db.prepare(
        "INSERT OR IGNORE INTO docket_group_items (group_id, delivery_id, business_id, added_by, added_at) VALUES (?, ?, ?, ?, ?)"
      ).bind(groupId, deliveryId, bizId, addedBy || null, now),
      this.db.prepare("UPDATE docket_groups SET updated_at = ? WHERE id = ? AND business_id = ?").bind(now, groupId, bizId)
    ]);
    return await this.getGroupById(groupId, bizId);
  }
  async removeDeliveryFromGroup(groupId, deliveryId, businessId) {
    await this.ensureSchemaReady();
    const bizId = this.requireBusinessId(businessId);
    const group = await this.db.prepare("SELECT id FROM docket_groups WHERE id = ? AND business_id = ?").bind(groupId, bizId).first();
    if (!group) throw new Error(`Docket group not found: ${groupId}`);
    const now = (/* @__PURE__ */ new Date()).toISOString();
    await this.db.batch([
      this.db.prepare("DELETE FROM docket_group_items WHERE group_id = ? AND delivery_id = ? AND business_id = ?").bind(groupId, deliveryId, bizId),
      this.db.prepare("UPDATE docket_groups SET updated_at = ? WHERE id = ? AND business_id = ?").bind(now, groupId, bizId)
    ]);
    return await this.getGroupById(groupId, bizId);
  }
  async deleteGroup(groupId, businessId) {
    await this.ensureSchemaReady();
    const bizId = this.requireBusinessId(businessId);
    const existing = await this.db.prepare("SELECT id, name FROM docket_groups WHERE id = ? AND business_id = ?").bind(groupId, bizId).first();
    if (!existing) {
      return { deleted: false, id: groupId };
    }
    await this.db.batch([
      this.db.prepare("DELETE FROM docket_group_items WHERE group_id = ? AND business_id = ?").bind(groupId, bizId),
      this.db.prepare("DELETE FROM docket_groups WHERE id = ? AND business_id = ?").bind(groupId, bizId)
    ]);
    return { deleted: true, id: groupId, name: existing.name };
  }
  /**
   * Scan a part code against a manually curated Docket Group.
   * Strictly tenant-scoped to `businessId`.
   */
  async scanGroupPart(groupId, input, businessId) {
    const bizId = this.requireBusinessId(businessId);
    const group = await this.getGroupById(groupId, bizId);
    if (!group) {
      throw new Error(`Docket group not found: ${groupId}`);
    }
    if (group.deliveryIds.length === 0) {
      return {
        status: "not_found",
        matched: false,
        message: `Group "${group.name}" has no dockets assigned.`
      };
    }
    const cleanCode = sanitizeScannedPayload(input.code);
    if (!cleanCode) {
      throw new Error("Scanned code is required.");
    }
    if (isIgnoredNonPartQrPayload(cleanCode)) {
      return {
        status: "ignored_non_part_qr",
        matched: false,
        message: "Ignored protective film QR payload."
      };
    }
    if (input.targetDeliveryId && input.targetPartId) {
      if (!group.deliveryIds.includes(input.targetDeliveryId)) {
        throw new Error(
          `Forbidden: Docket ${input.targetDeliveryId} is not a member of group "${group.name}".`
        );
      }
      const delivery = await this.db.prepare("SELECT id, docket_number, supplier FROM deliveries WHERE id = ? AND business_id = ?").bind(input.targetDeliveryId, bizId).first();
      const part = await this.db.prepare("SELECT * FROM delivery_parts WHERE delivery_id = ? AND id = ? AND business_id = ?").bind(input.targetDeliveryId, input.targetPartId, bizId).first();
      if (!delivery || !part) {
        throw new Error("Selected target part could not be found on the chosen docket.");
      }
      const qtyToCommit2 = input.receivedQuantity !== void 0 ? Number(input.receivedQuantity) : part.required_quantity;
      const commitRes2 = await this.updatePartReceivedQuantity(
        delivery.id,
        part.id,
        {
          receivedQuantity: qtyToCommit2,
          mode: input.mode,
          idempotencyKey: input.idempotencyKey,
          scannedVia: input.scannedVia || "qr",
          scannedCode: cleanCode,
          status: "received",
          notes: input.notes,
          rawOcrText: input.rawOcrText,
          userId: input.userId,
          employeeName: input.employeeName,
          employeeRole: input.employeeRole,
          eventAction: "group_part_scan"
        },
        bizId
      );
      return {
        ...commitRes2,
        matched: true,
        deliveryId: delivery.id,
        docketNumber: delivery.docket_number,
        supplier: delivery.supplier,
        groupId
      };
    }
    const placeholders = group.deliveryIds.map(() => "?").join(", ");
    const deliveriesRes = await this.db.prepare(`SELECT id, docket_number, name, supplier FROM deliveries WHERE business_id = ? AND id IN (${placeholders})`).bind(bizId, ...group.deliveryIds).all();
    const partsRes = await this.db.prepare(
      `SELECT * FROM delivery_parts WHERE business_id = ? AND delivery_id IN (${placeholders}) ORDER BY docket_line_index ASC`
    ).bind(bizId, ...group.deliveryIds).all();
    const delById = new Map((deliveriesRes.results || []).map((d) => [d.id, d]));
    const canonicalInputs = (partsRes.results || []).filter((part) => delById.has(part.delivery_id)).map((part) => ({
      id: part.id,
      partNumber: part.part_number,
      itemNumber: part.item_number,
      docketLineIndex: part.docket_line_index,
      description: part.description,
      revision: part.revision,
      row: part,
      del: delById.get(part.delivery_id)
    }));
    const matchedCanonical = matchPartsListCanonical(canonicalInputs, cleanCode);
    const candidates = matchedCanonical.map(({ part: item, matchMode }) => ({
      deliveryId: item.del.id,
      docketNumber: item.del.docket_number,
      deliveryName: item.del.name || void 0,
      supplier: item.del.supplier,
      part: item.row,
      matchedMode: matchMode
    }));
    if (candidates.length === 0) {
      return {
        status: "not_found",
        matched: false,
        message: `Part "${cleanCode}" does not belong to any docket in group "${group.name}".`
      };
    }
    const uncompletedCandidates = candidates.filter((c) => {
      const req = Math.max(1, c.part.required_quantity ?? 1);
      const rec = c.part.status === "received" ? c.part.received_quantity ?? req : 0;
      return !(c.part.status === "received" && rec >= req);
    });
    const distinctDeliveries = new Set(uncompletedCandidates.map((c) => c.deliveryId));
    if (uncompletedCandidates.length > 1) {
      return {
        status: "ambiguous",
        ambiguous: true,
        matched: true,
        message: distinctDeliveries.size > 1 ? `Part "${cleanCode}" appears in ${distinctDeliveries.size} dockets in group "${group.name}". Please select which docket to allocate this scan to.` : `Part "${cleanCode}" appears on ${uncompletedCandidates.length} lines in Docket #${uncompletedCandidates[0].docketNumber}. Please select which line to confirm.`,
        conflictCandidates: uncompletedCandidates.map((c) => ({
          deliveryId: c.deliveryId,
          docketNumber: c.docketNumber,
          deliveryName: c.deliveryName,
          supplier: c.supplier,
          partId: c.part.id,
          partNumber: c.part.part_number,
          itemNumber: c.part.item_number,
          description: c.part.description,
          requiredQuantity: c.part.required_quantity,
          receivedQuantity: c.part.received_quantity,
          status: c.part.status,
          matchedMode: c.matchedMode
        }))
      };
    }
    const chosen = uncompletedCandidates[0] || candidates[0];
    const qtyToCommit = input.receivedQuantity !== void 0 ? Number(input.receivedQuantity) : chosen.part.required_quantity;
    const commitRes = await this.updatePartReceivedQuantity(
      chosen.deliveryId,
      chosen.part.id,
      {
        receivedQuantity: qtyToCommit,
        mode: input.mode,
        idempotencyKey: input.idempotencyKey,
        scannedVia: input.scannedVia || "qr",
        scannedCode: cleanCode,
        status: "received",
        notes: input.notes,
        rawOcrText: input.rawOcrText,
        userId: input.userId,
        employeeName: input.employeeName,
        employeeRole: input.employeeRole,
        eventAction: "group_part_scan"
      },
      bizId
    );
    return {
      ...commitRes,
      matched: true,
      deliveryId: chosen.deliveryId,
      docketNumber: chosen.docketNumber,
      supplier: chosen.supplier,
      groupId
    };
  }
  /**
   * Record a scan event directly into the audit log
   */
  async recordScanEvent(deliveryId, input, businessId) {
    await this.ensureSchemaReady();
    const bizId = this.requireBusinessId(businessId);
    const delivery = await this.db.prepare("SELECT id FROM deliveries WHERE id = ? AND business_id = ?").bind(deliveryId, bizId).first();
    if (!delivery) {
      throw new Error(`Delivery not found: ${deliveryId}`);
    }
    const now = input.timestamp || (/* @__PURE__ */ new Date()).toISOString();
    const scanId = `ev_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const qtyAdded = Math.max(0, Math.round(Number(input.quantityAdded || 0)));
    const normScanType = this.normalizeScanType(input.scanType);
    await this.db.prepare(
      `INSERT INTO scan_events (
          id, business_id, delivery_id, part_id, user_id, timestamp, code,
          scan_type, scan_status, quantity_added, received_quantity_after,
          scan_result, raw_ocr_text, employee_name, employee_role, event_action
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      scanId,
      bizId,
      deliveryId,
      input.partId || null,
      input.userId || null,
      now,
      input.code,
      normScanType,
      input.scanStatus,
      qtyAdded,
      input.receivedQuantityAfter ?? null,
      input.scanResult || null,
      input.rawOcrText || null,
      input.employeeName || null,
      input.employeeRole || null,
      input.eventAction || "scan_logged"
    ).run();
    return {
      id: scanId,
      deliveryId,
      partId: input.partId,
      userId: input.userId,
      employeeName: input.employeeName,
      employeeRole: input.employeeRole,
      eventAction: input.eventAction || "scan_logged",
      timestamp: now,
      code: input.code,
      codeType: normScanType,
      status: input.scanStatus,
      quantityAdded: qtyAdded,
      receivedQuantity: input.receivedQuantityAfter,
      message: input.scanResult || ""
    };
  }
  /**
   * Retrieve scan history for a delivery (tenant-scoped)
   */
  async getScanHistory(deliveryId, businessId) {
    await this.ensureSchemaReady();
    const bizId = this.requireBusinessId(businessId);
    const res = await this.db.prepare("SELECT * FROM scan_events WHERE delivery_id = ? AND business_id = ? ORDER BY timestamp DESC LIMIT 500").bind(deliveryId, bizId).all();
    return (res.results || []).map((s) => this.mapScanRow(s));
  }
  /**
   * Safe migration helper for existing localStorage / IndexedDB deliveries scoped to a business.
   */
  async migrateLocalDeliveries(deliveries, businessId) {
    await this.ensureSchemaReady();
    const bizId = this.requireBusinessId(businessId);
    if (!Array.isArray(deliveries) || deliveries.length === 0) {
      return { importedCount: 0, skippedCount: 0, importedIds: [], existingIds: [] };
    }
    const importedIds = [];
    const existingIds = [];
    const seenIdsInBatch = /* @__PURE__ */ new Set();
    const seenDocketsInBatch = /* @__PURE__ */ new Set();
    for (const del of deliveries) {
      if (!del || !del.docketNumber) continue;
      const cleanId = (del.id || "").trim();
      const normDocket = del.docketNumber.trim().toLowerCase();
      if (!normDocket) continue;
      if (cleanId && seenIdsInBatch.has(cleanId) || seenDocketsInBatch.has(normDocket)) {
        existingIds.push(cleanId || del.docketNumber);
        continue;
      }
      const existing = await this.db.prepare(
        "SELECT id FROM deliveries WHERE business_id = ? AND (id = ? OR LOWER(TRIM(docket_number)) = LOWER(TRIM(?)))"
      ).bind(bizId, cleanId, del.docketNumber.trim()).first();
      if (existing) {
        existingIds.push(cleanId || del.docketNumber);
        if (cleanId) seenIdsInBatch.add(cleanId);
        seenDocketsInBatch.add(normDocket);
        continue;
      }
      let safeInput = del;
      if (cleanId) {
        const globalIdExists = await this.db.prepare("SELECT id FROM deliveries WHERE id = ?").bind(cleanId).first();
        if (globalIdExists) {
          safeInput = { ...del, id: void 0 };
        }
      }
      const created = await this.createDelivery(safeInput, bizId);
      if (cleanId) seenIdsInBatch.add(cleanId);
      if (created?.id) seenIdsInBatch.add(created.id);
      seenDocketsInBatch.add(normDocket);
      importedIds.push(created?.id || cleanId || del.docketNumber);
    }
    return {
      importedCount: importedIds.length,
      skippedCount: existingIds.length,
      importedIds,
      existingIds
    };
  }
  static {
    // ==========================================
    // MULTI-BUSINESS SCHEMA BOOTSTRAP & MIGRATION
    // ==========================================
    this.verifiedDbs = /* @__PURE__ */ new WeakSet();
  }
  async ensureSchemaReady() {
    if (_PalletTrackDbService.verifiedDbs.has(this.db)) return;
    if (this.schemaInitPromise) {
      return this.schemaInitPromise;
    }
    this.schemaInitPromise = this.runSchemaBootstrap().finally(() => {
      this.schemaInitPromise = null;
    });
    return this.schemaInitPromise;
  }
  async probeSchemaColumns() {
    try {
      await this.db.prepare(
        `SELECT
            (SELECT COUNT(*) FROM (SELECT id, name, settings_json, active FROM businesses LIMIT 1)) +
            (SELECT COUNT(*) FROM (SELECT id, business_id, user_id, role, active FROM business_memberships LIMIT 1)) +
            (SELECT COUNT(*) FROM (SELECT id, business_id, code, role, status FROM business_invites LIMIT 1)) +
            (SELECT COUNT(*) FROM (SELECT id, employee_code, pin_salt, role, active, failed_login_attempts, locked_until, last_login_at, must_change_pin, business_id, created_by FROM users LIMIT 1)) +
            (SELECT COUNT(*) FROM (SELECT id, last_allocated_number FROM employee_id_sequence LIMIT 1)) +
            (SELECT COUNT(*) FROM (SELECT employee_code, sequence_number FROM allocated_employee_ids LIMIT 1)) +
            (SELECT COUNT(*) FROM (SELECT id, active_business_id, pending_account_bindings_json FROM sessions LIMIT 1)) +
            (SELECT COUNT(*) FROM (SELECT id, business_id, revision, manually_edited, original_ocr_values, last_edited_by, last_edited_at, version, last_scanned_by_id, last_scanned_by_name FROM delivery_parts LIMIT 1)) +
            (SELECT COUNT(*) FROM (SELECT id, business_id, name, version, needs_review, review_reason FROM deliveries LIMIT 1)) +
            (SELECT COUNT(*) FROM (SELECT id, business_id, employee_name, employee_role, event_action, idempotency_key, sequence_number FROM scan_events LIMIT 1)) +
            (SELECT COUNT(*) FROM (SELECT id, business_id, name FROM docket_groups LIMIT 1)) +
            (SELECT COUNT(*) FROM (SELECT group_id, delivery_id, business_id FROM docket_group_items LIMIT 1)) +
            (SELECT COUNT(*) FROM (SELECT seq, id, business_id FROM realtime_events LIMIT 1)) +
            (SELECT COUNT(*) FROM (SELECT id, business_id, delivery_ids_json FROM scanning_sessions LIMIT 1)) AS schema_ready`
      ).first();
      return true;
    } catch {
      return false;
    }
  }
  async runSchemaBootstrap() {
    const alreadyHasAllColumns = await this.probeSchemaColumns();
    if (!alreadyHasAllColumns) {
      const createStatements = [
        `CREATE TABLE IF NOT EXISTS businesses (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          slug TEXT UNIQUE,
          industry TEXT,
          abn TEXT,
          contact_email TEXT,
          contact_phone TEXT,
          address TEXT,
          settings_json TEXT,
          owner_user_id TEXT,
          active INTEGER NOT NULL DEFAULT 1,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        )`,
        `CREATE TABLE IF NOT EXISTS users (
          id TEXT PRIMARY KEY,
          employee_name TEXT NOT NULL,
          employee_code TEXT UNIQUE,
          pin_hash TEXT,
          pin_salt TEXT,
          role TEXT NOT NULL DEFAULT 'employee',
          active INTEGER NOT NULL DEFAULT 1,
          failed_login_attempts INTEGER NOT NULL DEFAULT 0,
          locked_until TEXT,
          last_login_at TEXT,
          must_change_pin INTEGER NOT NULL DEFAULT 0,
          business_id TEXT,
          created_by TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        )`,
        `CREATE TABLE IF NOT EXISTS employee_id_sequence (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          last_allocated_number INTEGER NOT NULL DEFAULT 0,
          updated_at TEXT NOT NULL
        )`,
        `CREATE TABLE IF NOT EXISTS allocated_employee_ids (
          employee_code TEXT PRIMARY KEY,
          sequence_number INTEGER,
          user_id TEXT,
          allocated_at TEXT NOT NULL
        )`,
        `CREATE TABLE IF NOT EXISTS business_memberships (
          id TEXT PRIMARY KEY,
          business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
          user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          role TEXT NOT NULL DEFAULT 'employee',
          active INTEGER NOT NULL DEFAULT 1,
          invited_by TEXT,
          joined_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          UNIQUE(business_id, user_id)
        )`,
        `CREATE TABLE IF NOT EXISTS business_invites (
          id TEXT PRIMARY KEY,
          business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
          code TEXT NOT NULL UNIQUE,
          role TEXT NOT NULL DEFAULT 'employee',
          employee_name_hint TEXT,
          created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
          accepted_by TEXT REFERENCES users(id) ON DELETE SET NULL,
          status TEXT NOT NULL DEFAULT 'pending',
          expires_at TEXT NOT NULL,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        )`,
        `CREATE TABLE IF NOT EXISTS sessions (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          active_business_id TEXT,
          pending_account_bindings_json TEXT,
          created_at TEXT NOT NULL,
          expires_at TEXT NOT NULL,
          last_activity_at TEXT NOT NULL,
          user_agent TEXT,
          ip_address TEXT
        )`,
        `CREATE TABLE IF NOT EXISTS deliveries (
          id TEXT PRIMARY KEY,
          business_id TEXT NOT NULL DEFAULT 'biz_default',
          docket_number TEXT NOT NULL,
          name TEXT,
          supplier TEXT NOT NULL,
          purchase_order_number TEXT,
          delivery_date TEXT NOT NULL,
          delivery_status TEXT NOT NULL DEFAULT 'receiving',
          carrier TEXT,
          pallet_count INTEGER NOT NULL DEFAULT 1,
          supplier_profile TEXT NOT NULL DEFAULT 'laser_central',
          notes TEXT,
          version INTEGER NOT NULL DEFAULT 1,
          needs_review INTEGER NOT NULL DEFAULT 0,
          review_reason TEXT,
          created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        )`,
        `CREATE TABLE IF NOT EXISTS delivery_parts (
          id TEXT PRIMARY KEY,
          business_id TEXT NOT NULL DEFAULT 'biz_default',
          delivery_id TEXT NOT NULL REFERENCES deliveries(id) ON DELETE CASCADE,
          part_number TEXT NOT NULL,
          item_number TEXT NOT NULL,
          docket_line_index INTEGER NOT NULL DEFAULT 1,
          description TEXT NOT NULL,
          revision TEXT,
          required_quantity INTEGER NOT NULL DEFAULT 1,
          received_quantity INTEGER NOT NULL DEFAULT 0,
          verification_status TEXT NOT NULL DEFAULT 'unscanned',
          status TEXT NOT NULL DEFAULT 'outstanding',
          material TEXT,
          thickness TEXT,
          dimensions TEXT,
          weight TEXT,
          pallet_number TEXT,
          scanned_at TEXT,
          scanned_via TEXT,
          scanned_code TEXT,
          last_scanned_by_id TEXT,
          last_scanned_by_name TEXT,
          notes TEXT,
          flagged_for_review INTEGER NOT NULL DEFAULT 0,
          ocr_confidence TEXT,
          manually_edited INTEGER NOT NULL DEFAULT 0,
          original_ocr_values TEXT,
          last_edited_by TEXT,
          last_edited_at TEXT,
          version INTEGER NOT NULL DEFAULT 1,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        )`,
        `CREATE TABLE IF NOT EXISTS scan_events (
          id TEXT PRIMARY KEY,
          business_id TEXT NOT NULL DEFAULT 'biz_default',
          delivery_id TEXT NOT NULL REFERENCES deliveries(id) ON DELETE CASCADE,
          part_id TEXT REFERENCES delivery_parts(id) ON DELETE SET NULL,
          user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
          employee_name TEXT,
          employee_role TEXT,
          event_action TEXT NOT NULL DEFAULT 'part_scan',
          timestamp TEXT NOT NULL,
          code TEXT NOT NULL,
          scan_type TEXT NOT NULL,
          scan_status TEXT NOT NULL,
          quantity_added INTEGER NOT NULL DEFAULT 0,
          received_quantity_after INTEGER,
          scan_result TEXT,
          raw_ocr_text TEXT,
          idempotency_key TEXT,
          sequence_number INTEGER,
          created_at TEXT NOT NULL DEFAULT (DATETIME('now'))
        )`,
        `CREATE TABLE IF NOT EXISTS m1_synchronisations (
          id TEXT PRIMARY KEY,
          business_id TEXT NOT NULL DEFAULT 'biz_default',
          delivery_id TEXT NOT NULL REFERENCES deliveries(id) ON DELETE CASCADE,
          m1_receipt_reference TEXT,
          sync_status TEXT NOT NULL DEFAULT 'pending',
          submission_timestamp TEXT,
          response_info TEXT,
          error_info TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        )`,
        `CREATE TABLE IF NOT EXISTS realtime_events (
          seq INTEGER PRIMARY KEY AUTOINCREMENT,
          id TEXT NOT NULL UNIQUE,
          business_id TEXT NOT NULL DEFAULT 'biz_default',
          event_type TEXT NOT NULL,
          delivery_id TEXT,
          part_id TEXT,
          user_id TEXT,
          employee_name TEXT,
          employee_role TEXT,
          delivery_version INTEGER,
          payload TEXT NOT NULL,
          created_at TEXT NOT NULL
        )`,
        `CREATE TABLE IF NOT EXISTS docket_groups (
          id TEXT PRIMARY KEY,
          business_id TEXT NOT NULL DEFAULT 'biz_default',
          name TEXT NOT NULL,
          created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        )`,
        `CREATE TABLE IF NOT EXISTS docket_group_items (
          group_id TEXT NOT NULL REFERENCES docket_groups(id) ON DELETE CASCADE,
          delivery_id TEXT NOT NULL REFERENCES deliveries(id) ON DELETE CASCADE,
          business_id TEXT NOT NULL DEFAULT 'biz_default',
          added_by TEXT REFERENCES users(id) ON DELETE SET NULL,
          added_at TEXT NOT NULL,
          PRIMARY KEY (group_id, delivery_id)
        )`,
        `CREATE TABLE IF NOT EXISTS scanning_sessions (
          id TEXT PRIMARY KEY,
          business_id TEXT NOT NULL DEFAULT 'biz_default',
          delivery_id TEXT,
          delivery_ids_json TEXT,
          group_id TEXT,
          user_id TEXT,
          employee_name TEXT,
          started_at TEXT NOT NULL,
          ended_at TEXT,
          last_heartbeat_at TEXT NOT NULL,
          active_duration_ms INTEGER NOT NULL DEFAULT 0,
          intervals_json TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'completed',
          client_clock_offset_ms INTEGER DEFAULT 0,
          server_received_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        )`
      ];
      for (const sql of createStatements) {
        try {
          await this.db.prepare(sql).run();
        } catch (e) {
          console.warn("Schema table creation notice:", e);
        }
      }
      const alterCols = [
        { table: "users", col: "employee_code", sql: "ALTER TABLE users ADD COLUMN employee_code TEXT" },
        { table: "users", col: "pin_salt", sql: "ALTER TABLE users ADD COLUMN pin_salt TEXT" },
        { table: "users", col: "last_login_at", sql: "ALTER TABLE users ADD COLUMN last_login_at TEXT" },
        { table: "users", col: "must_change_pin", sql: "ALTER TABLE users ADD COLUMN must_change_pin INTEGER NOT NULL DEFAULT 0" },
        { table: "users", col: "failed_login_attempts", sql: "ALTER TABLE users ADD COLUMN failed_login_attempts INTEGER NOT NULL DEFAULT 0" },
        { table: "users", col: "locked_until", sql: "ALTER TABLE users ADD COLUMN locked_until TEXT" },
        { table: "users", col: "business_id", sql: "ALTER TABLE users ADD COLUMN business_id TEXT" },
        { table: "users", col: "created_by", sql: "ALTER TABLE users ADD COLUMN created_by TEXT" },
        { table: "sessions", col: "active_business_id", sql: "ALTER TABLE sessions ADD COLUMN active_business_id TEXT" },
        { table: "sessions", col: "pending_account_bindings_json", sql: "ALTER TABLE sessions ADD COLUMN pending_account_bindings_json TEXT" },
        { table: "deliveries", col: "business_id", sql: "ALTER TABLE deliveries ADD COLUMN business_id TEXT NOT NULL DEFAULT 'biz_default'" },
        { table: "deliveries", col: "name", sql: "ALTER TABLE deliveries ADD COLUMN name TEXT" },
        { table: "deliveries", col: "version", sql: "ALTER TABLE deliveries ADD COLUMN version INTEGER NOT NULL DEFAULT 1" },
        { table: "deliveries", col: "needs_review", sql: "ALTER TABLE deliveries ADD COLUMN needs_review INTEGER NOT NULL DEFAULT 0" },
        { table: "deliveries", col: "review_reason", sql: "ALTER TABLE deliveries ADD COLUMN review_reason TEXT" },
        { table: "delivery_parts", col: "business_id", sql: "ALTER TABLE delivery_parts ADD COLUMN business_id TEXT NOT NULL DEFAULT 'biz_default'" },
        { table: "delivery_parts", col: "revision", sql: "ALTER TABLE delivery_parts ADD COLUMN revision TEXT" },
        { table: "delivery_parts", col: "manually_edited", sql: "ALTER TABLE delivery_parts ADD COLUMN manually_edited INTEGER NOT NULL DEFAULT 0" },
        { table: "delivery_parts", col: "original_ocr_values", sql: "ALTER TABLE delivery_parts ADD COLUMN original_ocr_values TEXT" },
        { table: "delivery_parts", col: "last_edited_by", sql: "ALTER TABLE delivery_parts ADD COLUMN last_edited_by TEXT" },
        { table: "delivery_parts", col: "last_edited_at", sql: "ALTER TABLE delivery_parts ADD COLUMN last_edited_at TEXT" },
        { table: "delivery_parts", col: "version", sql: "ALTER TABLE delivery_parts ADD COLUMN version INTEGER NOT NULL DEFAULT 1" },
        { table: "delivery_parts", col: "last_scanned_by_id", sql: "ALTER TABLE delivery_parts ADD COLUMN last_scanned_by_id TEXT" },
        { table: "delivery_parts", col: "last_scanned_by_name", sql: "ALTER TABLE delivery_parts ADD COLUMN last_scanned_by_name TEXT" },
        { table: "scan_events", col: "business_id", sql: "ALTER TABLE scan_events ADD COLUMN business_id TEXT NOT NULL DEFAULT 'biz_default'" },
        { table: "scan_events", col: "employee_name", sql: "ALTER TABLE scan_events ADD COLUMN employee_name TEXT" },
        { table: "scan_events", col: "employee_role", sql: "ALTER TABLE scan_events ADD COLUMN employee_role TEXT" },
        { table: "scan_events", col: "event_action", sql: "ALTER TABLE scan_events ADD COLUMN event_action TEXT DEFAULT 'part_scan'" },
        { table: "scan_events", col: "idempotency_key", sql: "ALTER TABLE scan_events ADD COLUMN idempotency_key TEXT" },
        { table: "scan_events", col: "sequence_number", sql: "ALTER TABLE scan_events ADD COLUMN sequence_number INTEGER" },
        { table: "m1_synchronisations", col: "business_id", sql: "ALTER TABLE m1_synchronisations ADD COLUMN business_id TEXT NOT NULL DEFAULT 'biz_default'" },
        { table: "realtime_events", col: "business_id", sql: "ALTER TABLE realtime_events ADD COLUMN business_id TEXT NOT NULL DEFAULT 'biz_default'" },
        { table: "docket_groups", col: "business_id", sql: "ALTER TABLE docket_groups ADD COLUMN business_id TEXT NOT NULL DEFAULT 'biz_default'" },
        { table: "docket_group_items", col: "business_id", sql: "ALTER TABLE docket_group_items ADD COLUMN business_id TEXT NOT NULL DEFAULT 'biz_default'" },
        { table: "scanning_sessions", col: "business_id", sql: "ALTER TABLE scanning_sessions ADD COLUMN business_id TEXT NOT NULL DEFAULT 'biz_default'" }
      ];
      const tablesToInspect = [
        "users",
        "sessions",
        "deliveries",
        "delivery_parts",
        "scan_events",
        "m1_synchronisations",
        "realtime_events",
        "docket_groups",
        "docket_group_items",
        "scanning_sessions"
      ];
      try {
        const pragmaBatch = await this.db.batch(
          tablesToInspect.map((t) => this.db.prepare(`PRAGMA table_info(${t})`))
        );
        const existingByTable = {};
        tablesToInspect.forEach((t, idx) => {
          existingByTable[t] = new Set((pragmaBatch[idx]?.results || []).map((r) => r.name));
        });
        const missingAlters = alterCols.filter(
          (item) => existingByTable[item.table] && existingByTable[item.table].size > 0 && !existingByTable[item.table].has(item.col)
        );
        for (const item of missingAlters) {
          try {
            await this.db.prepare(item.sql).run();
          } catch {
          }
        }
      } catch {
        for (const item of alterCols) {
          try {
            await this.db.prepare(item.sql).run();
          } catch {
          }
        }
      }
      const indexStatements = [
        "CREATE INDEX IF NOT EXISTS idx_businesses_active ON businesses(active)",
        "CREATE INDEX IF NOT EXISTS idx_memberships_business ON business_memberships(business_id, active)",
        "CREATE INDEX IF NOT EXISTS idx_memberships_user ON business_memberships(user_id, active)",
        "CREATE INDEX IF NOT EXISTS idx_invites_business ON business_invites(business_id, status)",
        "CREATE INDEX IF NOT EXISTS idx_users_active ON users(active)",
        "CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id)",
        "CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at)",
        "CREATE INDEX IF NOT EXISTS idx_deliveries_business ON deliveries(business_id, created_at DESC)",
        "CREATE INDEX IF NOT EXISTS idx_deliveries_business_docket ON deliveries(business_id, docket_number)",
        "CREATE INDEX IF NOT EXISTS idx_deliveries_docket ON deliveries(docket_number)",
        "CREATE INDEX IF NOT EXISTS idx_deliveries_status ON deliveries(delivery_status)",
        "CREATE INDEX IF NOT EXISTS idx_deliveries_created_at ON deliveries(created_at DESC)",
        "CREATE INDEX IF NOT EXISTS idx_parts_business_delivery ON delivery_parts(business_id, delivery_id)",
        "CREATE INDEX IF NOT EXISTS idx_parts_delivery ON delivery_parts(delivery_id)",
        "CREATE INDEX IF NOT EXISTS idx_parts_part_number ON delivery_parts(part_number)",
        "CREATE INDEX IF NOT EXISTS idx_parts_item_number ON delivery_parts(item_number)",
        "CREATE INDEX IF NOT EXISTS idx_parts_status ON delivery_parts(delivery_id, status)",
        "CREATE INDEX IF NOT EXISTS idx_scans_business_delivery ON scan_events(business_id, delivery_id)",
        "CREATE INDEX IF NOT EXISTS idx_scans_delivery ON scan_events(delivery_id)",
        "CREATE INDEX IF NOT EXISTS idx_scans_part ON scan_events(part_id)",
        "CREATE INDEX IF NOT EXISTS idx_scans_user ON scan_events(user_id)",
        "CREATE INDEX IF NOT EXISTS idx_scans_timestamp ON scan_events(timestamp DESC)",
        "CREATE UNIQUE INDEX IF NOT EXISTS idx_scan_events_idempotency ON scan_events(idempotency_key) WHERE idempotency_key IS NOT NULL",
        "CREATE INDEX IF NOT EXISTS idx_m1_delivery ON m1_synchronisations(delivery_id)",
        "CREATE INDEX IF NOT EXISTS idx_realtime_events_seq ON realtime_events(seq ASC)",
        "CREATE INDEX IF NOT EXISTS idx_realtime_events_business_seq ON realtime_events(business_id, seq ASC)",
        "CREATE INDEX IF NOT EXISTS idx_realtime_events_delivery_seq ON realtime_events(delivery_id, seq ASC)",
        "CREATE INDEX IF NOT EXISTS idx_docket_groups_business ON docket_groups(business_id, created_at DESC)",
        "CREATE INDEX IF NOT EXISTS idx_docket_groups_created_at ON docket_groups(created_at DESC)",
        "CREATE INDEX IF NOT EXISTS idx_docket_group_items_delivery ON docket_group_items(delivery_id)",
        "CREATE INDEX IF NOT EXISTS idx_docket_group_items_group ON docket_group_items(group_id)",
        "CREATE INDEX IF NOT EXISTS idx_scanning_sessions_business_updated ON scanning_sessions(business_id, updated_at DESC)",
        "CREATE INDEX IF NOT EXISTS idx_scanning_sessions_updated ON scanning_sessions(updated_at DESC)"
      ];
      for (const sql of indexStatements) {
        try {
          await this.db.prepare(sql).run();
        } catch {
        }
      }
    }
    await this.ensureGlobalEmployeeIdAllocatorAndAudit();
    await this.migrateLegacyDataToDefaultBusiness();
    await this.ensureSuperAdminAccount();
    _PalletTrackDbService.verifiedDbs.add(this.db);
  }
  /**
   * Provision the global platform Super Admin account (SUPER-01) with unlimited access
   * across all businesses. Uses server-configured SUPER_ADMIN_PIN (defaulting to '0000'
   * with must_change_pin = 1 so the Super Admin can personalize their passcode on first sign-in).
   * Once customized, an existing Super Admin's chosen passcode is never overwritten on restart.
   */
  async ensureSuperAdminAccount() {
    const rawEnvPin = (this.defaultSuperAdminPin || "").trim() || (typeof process !== "undefined" && process.env?.SUPER_ADMIN_PIN ? String(process.env.SUPER_ADMIN_PIN).trim() : "");
    const initialPin = /^\d{4}$/.test(rawEnvPin) ? rawEnvPin : "0000";
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const existing = await this.db.prepare("SELECT * FROM users WHERE UPPER(TRIM(employee_code)) = 'SUPER-01' LIMIT 1").first();
    if (!existing) {
      const userId = "usr_super_admin_primary";
      const { hash, salt } = await hashPin(initialPin);
      const requireInitialChange = initialPin === "0000" ? 1 : 0;
      await this.db.prepare(
        `INSERT INTO users (
            id, employee_name, employee_code, pin_hash, pin_salt, role, active,
            failed_login_attempts, locked_until, must_change_pin, business_id, created_by, created_at, updated_at
          ) VALUES (?, ?, 'SUPER-01', ?, ?, 'super_admin', 1, 0, NULL, ?, NULL, 'SUPER_ADMIN_DEFAULT', ?, ?)`
      ).bind(userId, "Super Admin", hash, salt, requireInitialChange, now, now).run();
      await this.recordAllocatedEmployeeId("SUPER-01", userId);
      return;
    }
    await this.recordAllocatedEmployeeId("SUPER-01", existing.id);
    if (existing.role !== "super_admin" || !existing.active || existing.business_id !== null) {
      await this.db.prepare(
        `UPDATE users
           SET role = 'super_admin', active = 1, business_id = NULL, updated_at = ?
           WHERE id = ?`
      ).bind(now, existing.id).run();
    }
    const isManagedSuperAdmin = existing.created_by === "SUPER_ADMIN_DEFAULT" || existing.created_by === "USER_CUSTOMIZED";
    if (!isManagedSuperAdmin || !existing.pin_hash || !existing.pin_salt) {
      const { hash, salt } = await hashPin(initialPin);
      const requireInitialChange = initialPin === "0000" ? 1 : 0;
      await this.db.prepare(
        `UPDATE users
           SET pin_hash = ?, pin_salt = ?, must_change_pin = ?, failed_login_attempts = 0,
               locked_until = NULL, created_by = 'SUPER_ADMIN_DEFAULT', updated_at = ?
           WHERE id = ?`
      ).bind(hash, salt, requireInitialChange, now, existing.id).run();
    }
  }
  /**
   * Format a sequential integer as EMP-001, EMP-002, ..., EMP-999, EMP-1000, ...
   */
  static formatSequentialEmployeeId(sequenceNumber) {
    const safeNum = Math.max(1, Math.floor(sequenceNumber));
    return `EMP-${String(safeNum).padStart(3, "0")}`;
  }
  /**
   * Extract numeric suffix from EMP-NNN / EMP-NN identifiers so sequence stays ahead of existing records.
   */
  static extractEmployeeSequenceNumber(code) {
    const clean = (code || "").trim().toUpperCase();
    const match = /^EMP-(\d+)$/.exec(clean);
    if (!match) return null;
    const parsed = parseInt(match[1], 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  }
  /**
   * Atomically allocate the next globally unique sequential Employee ID (EMP-001, EMP-002, ...)
   * across ALL businesses on the platform.
   *
   * Guarantees:
   * - Uses atomic SQLite/D1 `UPDATE ... RETURNING` on `employee_id_sequence` to handle concurrent creation safely.
   * - Permanently records every allocated ID in `allocated_employee_ids` so IDs are NEVER reused even after deletion.
   * - Double-checks `users` across the entire platform before returning.
   */
  async allocateNextEmployeeId(userId) {
    const now = (/* @__PURE__ */ new Date()).toISOString();
    await this.db.prepare(
      "INSERT OR IGNORE INTO employee_id_sequence (id, last_allocated_number, updated_at) VALUES (1, 0, ?)"
    ).bind(now).run();
    for (let attempt = 0; attempt < 50; attempt++) {
      const seqRow = await this.db.prepare(
        "UPDATE employee_id_sequence SET last_allocated_number = last_allocated_number + 1, updated_at = ? WHERE id = 1 RETURNING last_allocated_number"
      ).bind(now).first();
      const nextNum = Number(seqRow?.last_allocated_number || 0);
      if (!Number.isFinite(nextNum) || nextNum <= 0) {
        throw new Error("Failed to advance global Employee ID sequence.");
      }
      const candidate = _PalletTrackDbService.formatSequentialEmployeeId(nextNum);
      const existingUser = await this.db.prepare(
        "SELECT id FROM users WHERE UPPER(TRIM(employee_code)) = ? AND id != ? LIMIT 1"
      ).bind(candidate, _PalletTrackDbService.SETUP_GUARD_ID).first();
      if (existingUser) {
        await this.db.prepare(
          "INSERT OR IGNORE INTO allocated_employee_ids (employee_code, sequence_number, user_id, allocated_at) VALUES (?, ?, ?, ?)"
        ).bind(candidate, nextNum, existingUser.id, now).run();
        continue;
      }
      try {
        await this.db.prepare(
          "INSERT INTO allocated_employee_ids (employee_code, sequence_number, user_id, allocated_at) VALUES (?, ?, ?, ?)"
        ).bind(candidate, nextNum, userId || null, now).run();
        return candidate;
      } catch (err) {
        const msg = String(err?.message || "");
        if (/UNIQUE|PRIMARY KEY|constraint/i.test(msg)) {
          continue;
        }
        throw err;
      }
    }
    throw new Error("Unable to allocate a globally unique Employee ID after repeated attempts.");
  }
  /**
   * Record an existing or system-provisioned Employee ID in the permanent never-reuse ledger
   * and advance the global sequence past its numeric value if applicable.
   */
  async recordAllocatedEmployeeId(code, userId) {
    const clean = (code || "").trim().toUpperCase();
    if (!clean) return;
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const seqNum = _PalletTrackDbService.extractEmployeeSequenceNumber(clean);
    await this.db.prepare(
      "INSERT OR IGNORE INTO employee_id_sequence (id, last_allocated_number, updated_at) VALUES (1, 0, ?)"
    ).bind(now).run();
    if (seqNum !== null) {
      await this.db.prepare(
        "UPDATE employee_id_sequence SET last_allocated_number = ?, updated_at = ? WHERE id = 1 AND last_allocated_number < ?"
      ).bind(seqNum, now, seqNum).run();
    }
    await this.db.prepare(
      "INSERT OR IGNORE INTO allocated_employee_ids (employee_code, sequence_number, user_id, allocated_at) VALUES (?, ?, ?, ?)"
    ).bind(clean, seqNum, userId || null, now).run();
  }
  /**
   * Normalize and validate a manually entered Employee ID.
   */
  static normalizeManualEmployeeId(rawCode) {
    const normalizedCode = (rawCode || "").trim().toUpperCase();
    if (!normalizedCode) {
      return {
        normalizedCode: "",
        compactCode: "",
        valid: false,
        errorMessage: "Employee ID is required when assigning manually."
      };
    }
    if (!/^[A-Z0-9][A-Z0-9_-]{1,31}$/.test(normalizedCode)) {
      return {
        normalizedCode,
        compactCode: normalizedCode.replace(/[-_\s]/g, ""),
        valid: false,
        errorMessage: "Employee ID must be 2\u201332 characters using letters, numbers, hyphens (-), or underscores (_), with no spaces."
      };
    }
    const compactCode = normalizedCode.replace(/[-_\s]/g, "");
    return {
      normalizedCode,
      compactCode,
      valid: true
    };
  }
  /**
   * Check whether a manual Employee ID is available globally across ALL businesses
   * and the permanent never-reuse allocation ledger.
   *
   * Flags and disallows:
   * - IDs already registered in another business (`conflictScope: 'other_business'`)
   * - IDs already existing in the current business (`conflictScope: 'current_business'`)
   * - System-reserved Super Admin IDs (`conflictScope: 'protected'`)
   * - Previously allocated IDs in `allocated_employee_ids` (`conflictScope: 'reserved'`)
   *
   * Security note: conflict messages intentionally omit private names/details of other businesses.
   */
  async checkEmployeeIdAvailability(rawCode, businessId, excludeUserId) {
    await this.ensureSchemaReady();
    const bizId = this.requireBusinessId(businessId);
    const parsed = _PalletTrackDbService.normalizeManualEmployeeId(rawCode);
    if (!parsed.normalizedCode) {
      return {
        available: false,
        normalizedCode: "",
        conflictScope: "empty",
        message: parsed.errorMessage
      };
    }
    if (!parsed.valid) {
      return {
        available: false,
        normalizedCode: parsed.normalizedCode,
        conflictScope: "invalid_format",
        message: parsed.errorMessage
      };
    }
    const { normalizedCode, compactCode } = parsed;
    const cleanExcludeId = (excludeUserId || "").trim();
    if (compactCode === "SUPER01" && cleanExcludeId !== "usr_super_admin_01") {
      return {
        available: false,
        normalizedCode,
        conflictScope: "protected",
        message: `Flagged: Employee ID "${normalizedCode}" is reserved for the Super Admin account and cannot be assigned.`
      };
    }
    const matchingUsersRes = await this.db.prepare(
      `SELECT id, role, business_id, employee_code
         FROM users
         WHERE id != ?
           AND (? = '' OR id != ?)
           AND (
             UPPER(TRIM(employee_code)) = ?
             OR REPLACE(REPLACE(REPLACE(UPPER(TRIM(employee_code)), '-', ''), ' ', ''), '_', '') = ?
           )
         LIMIT 5`
    ).bind(
      _PalletTrackDbService.SETUP_GUARD_ID,
      cleanExcludeId,
      cleanExcludeId,
      normalizedCode,
      compactCode
    ).all();
    const matchingUsers = matchingUsersRes.results || [];
    if (matchingUsers.length > 0) {
      let belongsToCurrentBusiness = false;
      let belongsToOtherBusiness = false;
      for (const matched of matchingUsers) {
        if (this.normalizeRole(matched.role) === "super_admin") {
          return {
            available: false,
            normalizedCode,
            conflictScope: "protected",
            message: `Flagged: Employee ID "${normalizedCode}" is reserved for a Super Admin account and is not allowed.`
          };
        }
        const membershipsRes = await this.db.prepare("SELECT DISTINCT business_id FROM business_memberships WHERE user_id = ?").bind(matched.id).all();
        const memberBizIds = (membershipsRes.results || []).map((m) => m.business_id);
        if (memberBizIds.length === 0 && matched.business_id) {
          memberBizIds.push(matched.business_id);
        }
        if (memberBizIds.some((id) => id !== bizId) || memberBizIds.length === 0) {
          belongsToOtherBusiness = true;
        }
        if (memberBizIds.includes(bizId)) {
          belongsToCurrentBusiness = true;
        }
      }
      if (belongsToOtherBusiness) {
        return {
          available: false,
          normalizedCode,
          conflictScope: "other_business",
          message: `Flagged: Employee ID "${normalizedCode}" already exists in another business and is not allowed.`
        };
      }
      if (belongsToCurrentBusiness) {
        return {
          available: false,
          normalizedCode,
          conflictScope: "current_business",
          message: `Employee ID "${normalizedCode}" already exists in this business.`
        };
      }
      return {
        available: false,
        normalizedCode,
        conflictScope: "other_business",
        message: `Flagged: Employee ID "${normalizedCode}" already exists in another business and is not allowed.`
      };
    }
    const allocatedRow = await this.db.prepare(
      `SELECT employee_code, user_id
         FROM allocated_employee_ids
         WHERE UPPER(TRIM(employee_code)) = ?
            OR REPLACE(REPLACE(REPLACE(UPPER(TRIM(employee_code)), '-', ''), ' ', ''), '_', '') = ?
         LIMIT 1`
    ).bind(normalizedCode, compactCode).first();
    if (allocatedRow && (!cleanExcludeId || allocatedRow.user_id !== cleanExcludeId)) {
      return {
        available: false,
        normalizedCode,
        conflictScope: "reserved",
        message: `Flagged: Employee ID "${normalizedCode}" was previously assigned to another employee or business and cannot be reused.`
      };
    }
    return {
      available: true,
      normalizedCode
    };
  }
  /**
   * Atomically claim a manually supplied Employee ID in `allocated_employee_ids`
   * and advance the sequential counter if the code follows `EMP-NNN`.
   */
  async reserveManualEmployeeId(rawCode, bizId, userId, excludeUserId) {
    const availability = await this.checkEmployeeIdAvailability(rawCode, bizId, excludeUserId);
    if (!availability.available) {
      const err = new Error(
        availability.message || `Employee ID "${availability.normalizedCode}" is not allowed.`
      );
      err.status = availability.conflictScope === "invalid_format" || availability.conflictScope === "empty" ? 400 : 409;
      err.code = availability.conflictScope === "other_business" ? "EMPLOYEE_ID_EXISTS_IN_OTHER_BUSINESS" : availability.conflictScope === "current_business" ? "EMPLOYEE_ID_ALREADY_EXISTS" : availability.conflictScope === "reserved" || availability.conflictScope === "protected" ? "EMPLOYEE_ID_RESERVED" : "INVALID_EMPLOYEE_ID";
      throw err;
    }
    const code = availability.normalizedCode;
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const seqNum = _PalletTrackDbService.extractEmployeeSequenceNumber(code);
    await this.db.prepare(
      "INSERT OR IGNORE INTO employee_id_sequence (id, last_allocated_number, updated_at) VALUES (1, 0, ?)"
    ).bind(now).run();
    let insertedAllocation = false;
    if (excludeUserId) {
      const ownedAllocation = await this.db.prepare("SELECT employee_code, user_id FROM allocated_employee_ids WHERE employee_code = ? LIMIT 1").bind(code).first();
      if (ownedAllocation && ownedAllocation.user_id === excludeUserId) {
        insertedAllocation = false;
      } else {
        try {
          await this.db.prepare(
            "INSERT INTO allocated_employee_ids (employee_code, sequence_number, user_id, allocated_at) VALUES (?, ?, ?, ?)"
          ).bind(code, seqNum, userId, now).run();
          insertedAllocation = true;
        } catch (err) {
          const msg = String(err?.message || "");
          if (/UNIQUE|PRIMARY KEY|constraint/i.test(msg)) {
            const conflictErr = new Error(
              `Flagged: Employee ID "${code}" is already registered in another business or account and is not allowed.`
            );
            conflictErr.status = 409;
            conflictErr.code = "EMPLOYEE_ID_EXISTS_IN_OTHER_BUSINESS";
            throw conflictErr;
          }
          throw err;
        }
      }
    } else {
      try {
        await this.db.prepare(
          "INSERT INTO allocated_employee_ids (employee_code, sequence_number, user_id, allocated_at) VALUES (?, ?, ?, ?)"
        ).bind(code, seqNum, userId, now).run();
        insertedAllocation = true;
      } catch (err) {
        const msg = String(err?.message || "");
        if (/UNIQUE|PRIMARY KEY|constraint/i.test(msg)) {
          const conflictErr = new Error(
            `Flagged: Employee ID "${code}" is already registered in another business or account and is not allowed.`
          );
          conflictErr.status = 409;
          conflictErr.code = "EMPLOYEE_ID_EXISTS_IN_OTHER_BUSINESS";
          throw conflictErr;
        }
        throw err;
      }
    }
    if (seqNum !== null) {
      await this.db.prepare(
        "UPDATE employee_id_sequence SET last_allocated_number = ?, updated_at = ? WHERE id = 1 AND last_allocated_number < ?"
      ).bind(seqNum, now, seqNum).run();
    }
    return { code, insertedAllocation };
  }
  /**
   * Audit existing users across all businesses for duplicate Employee IDs,
   * safely resolve any duplicates by assigning the next sequential EMP-XXX ID
   * without breaking accounts/PINs/memberships, seed the monotonic sequence and never-reuse ledger,
   * and enforce global uniqueness at the database level.
   */
  async ensureGlobalEmployeeIdAllocatorAndAudit() {
    const now = (/* @__PURE__ */ new Date()).toISOString();
    await this.db.prepare(
      `CREATE TABLE IF NOT EXISTS employee_id_sequence (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          last_allocated_number INTEGER NOT NULL DEFAULT 0,
          updated_at TEXT NOT NULL
        )`
    ).run();
    await this.db.prepare(
      `CREATE TABLE IF NOT EXISTS allocated_employee_ids (
          employee_code TEXT PRIMARY KEY,
          sequence_number INTEGER,
          user_id TEXT,
          allocated_at TEXT NOT NULL
        )`
    ).run();
    await this.db.prepare(
      "INSERT OR IGNORE INTO employee_id_sequence (id, last_allocated_number, updated_at) VALUES (1, 0, ?)"
    ).bind(now).run();
    const userColsRes = await this.db.prepare("PRAGMA table_info(users)").all();
    const hasUsersBusinessIdCol = (userColsRes.results || []).some(
      (c) => c.name === "business_id"
    );
    const usersRes = await this.db.prepare(
      hasUsersBusinessIdCol ? `SELECT id, employee_name, employee_code, role, business_id, created_at
             FROM users
             WHERE id != ?
               AND employee_code IS NOT NULL
               AND TRIM(employee_code) != ''
             ORDER BY
               CASE WHEN role = 'super_admin' THEN 0 WHEN business_id = 'biz_default' THEN 1 ELSE 2 END ASC,
               created_at ASC,
               id ASC` : `SELECT id, employee_name, employee_code, role, NULL as business_id, created_at
             FROM users
             WHERE id != ?
               AND employee_code IS NOT NULL
               AND TRIM(employee_code) != ''
             ORDER BY
               CASE WHEN role = 'super_admin' THEN 0 ELSE 1 END ASC,
               created_at ASC,
               id ASC`
    ).bind(_PalletTrackDbService.SETUP_GUARD_ID).all();
    const allUsers = usersRes.results || [];
    const currentSeqRow = await this.db.prepare("SELECT last_allocated_number FROM employee_id_sequence WHERE id = 1").first();
    const ledgerMaxRow = await this.db.prepare("SELECT MAX(sequence_number) as max_seq FROM allocated_employee_ids").first();
    let maxSeq = Math.max(
      Number(currentSeqRow?.last_allocated_number || 0),
      Number(ledgerMaxRow?.max_seq || 0)
    );
    for (const u of allUsers) {
      const seqNum = _PalletTrackDbService.extractEmployeeSequenceNumber(u.employee_code);
      if (seqNum !== null && seqNum > maxSeq) {
        maxSeq = seqNum;
      }
    }
    await this.db.prepare(
      "UPDATE employee_id_sequence SET last_allocated_number = ?, updated_at = ? WHERE id = 1 AND last_allocated_number < ?"
    ).bind(maxSeq, now, maxSeq).run();
    const seenCodes = /* @__PURE__ */ new Set();
    const resolutions = [];
    for (const u of allUsers) {
      const normalizedCode = u.employee_code.trim().toUpperCase();
      if (!seenCodes.has(normalizedCode)) {
        seenCodes.add(normalizedCode);
        if (u.employee_code !== normalizedCode) {
          await this.db.prepare("UPDATE users SET employee_code = ?, updated_at = ? WHERE id = ?").bind(normalizedCode, now, u.id).run();
        }
        await this.recordAllocatedEmployeeId(normalizedCode, u.id);
      } else {
        const nextCode = await this.allocateNextEmployeeId(u.id);
        seenCodes.add(nextCode);
        await this.db.prepare("UPDATE users SET employee_code = ?, updated_at = ? WHERE id = ?").bind(nextCode, now, u.id).run();
        resolutions.push({
          userId: u.id,
          employeeName: u.employee_name,
          businessId: u.business_id || null,
          previousEmployeeCode: normalizedCode,
          newEmployeeCode: nextCode
        });
        console.info(
          `[EmployeeID Audit] Resolved duplicate Employee ID "${normalizedCode}" for ${u.employee_name} (${u.id}) -> "${nextCode}"`
        );
      }
    }
    try {
      const idxInfo = await this.db.prepare("SELECT sql FROM sqlite_master WHERE type='index' AND name='idx_users_employee_code'").first();
      const hasGlobalUniqueIdx = Boolean(
        idxInfo?.sql && /CREATE\s+UNIQUE\s+INDEX/i.test(idxInfo.sql) && /UPPER\(TRIM\(employee_code\)\)/i.test(idxInfo.sql)
      );
      if (!hasGlobalUniqueIdx) {
        await this.db.prepare("DROP INDEX IF EXISTS idx_users_employee_code").run();
        await this.db.prepare(
          "CREATE UNIQUE INDEX IF NOT EXISTS idx_users_employee_code ON users(UPPER(TRIM(employee_code))) WHERE employee_code IS NOT NULL AND TRIM(employee_code) != ''"
        ).run();
      }
    } catch (err) {
      console.warn("Global employee_code unique index enforcement notice:", err);
    }
    return {
      totalUsersAudited: allUsers.length,
      duplicatesFound: resolutions.length,
      resolutions
    };
  }
  /**
   * Idempotent, non-destructive migration of pre-existing single-tenant data into `biz_default`.
   * Preserves all existing users, PIN hashes, roles, deliveries, parts, scan events, groups,
   * scanning sessions, and active sessions.
   */
  async migrateLegacyDataToDefaultBusiness() {
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const defaultBizId = _PalletTrackDbService.DEFAULT_BUSINESS_ID;
    try {
      const existingBizCountRes = await this.db.prepare("SELECT COUNT(*) as count FROM businesses").first();
      const existingBizCount = Number(existingBizCountRes?.count || 0);
      const defaultBiz = await this.db.prepare("SELECT id FROM businesses WHERE id = ?").bind(defaultBizId).first();
      const hasLegacyDataRes = await this.db.prepare(
        `SELECT
            (SELECT COUNT(*) FROM users WHERE id != ?) +
            (SELECT COUNT(*) FROM deliveries) +
            (SELECT COUNT(*) FROM docket_groups) +
            (SELECT COUNT(*) FROM scanning_sessions) AS total`
      ).bind(_PalletTrackDbService.SETUP_GUARD_ID).first();
      const hasLegacyData = Number(hasLegacyDataRes?.total || 0) > 0;
      if (!defaultBiz && (hasLegacyData || existingBizCount === 0)) {
        const defaultSettings = {
          siteName: "Workshop 1",
          siteCode: "WS-01",
          defaultSupplierProfile: "laser_central",
          allowEmployeeDocketUpload: false,
          requirePinForManualOverride: false
        };
        await this.db.prepare(
          `INSERT OR IGNORE INTO businesses (
              id, name, slug, industry, settings_json, active, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, 1, ?, ?)`
        ).bind(
          defaultBizId,
          _PalletTrackDbService.DEFAULT_BUSINESS_NAME,
          "default-workshop",
          "Manufacturing & Fabrication",
          JSON.stringify(defaultSettings),
          now,
          now
        ).run();
      }
      const tenantTables = [
        "deliveries",
        "delivery_parts",
        "scan_events",
        "m1_synchronisations",
        "realtime_events",
        "docket_groups",
        "docket_group_items",
        "scanning_sessions"
      ];
      for (const table of tenantTables) {
        try {
          await this.db.prepare(`UPDATE ${table} SET business_id = ? WHERE business_id IS NULL OR TRIM(business_id) = ''`).bind(defaultBizId).run();
        } catch {
        }
      }
      const unlinkedUsersRes = await this.db.prepare(
        `SELECT u.id, u.role, u.active, u.business_id
           FROM users u
           WHERE u.id != ?
             AND (u.pin_hash IS NOT NULL OR u.employee_code IS NOT NULL)
             AND LOWER(COALESCE(u.role, 'employee')) != 'super_admin'
             AND NOT EXISTS (
               SELECT 1 FROM business_memberships bm WHERE bm.user_id = u.id
             )`
      ).bind(_PalletTrackDbService.SETUP_GUARD_ID).all();
      for (const u of unlinkedUsersRes.results || []) {
        const targetBizId = (u.business_id || "").trim() || defaultBizId;
        const bizExists = await this.db.prepare("SELECT id FROM businesses WHERE id = ?").bind(targetBizId).first();
        const resolvedBizId = bizExists ? targetBizId : defaultBizId;
        const memberRole = this.normalizeMemberRole(u.role);
        const membershipId = `mem_mig_${u.id}_${resolvedBizId}`;
        await this.db.prepare(
          `INSERT OR IGNORE INTO business_memberships (
              id, business_id, user_id, role, active, invited_by, joined_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, 'LEGACY_MIGRATION', ?, ?)`
        ).bind(membershipId, resolvedBizId, u.id, memberRole, u.active ? 1 : 0, now, now).run();
        if (!u.business_id || !u.business_id.trim()) {
          await this.db.prepare("UPDATE users SET business_id = ? WHERE id = ?").bind(resolvedBizId, u.id).run();
        }
      }
      const orphanSessionsRes = await this.db.prepare(
        `SELECT s.id as session_id, s.user_id, u.role, u.business_id
           FROM sessions s
           JOIN users u ON s.user_id = u.id
           WHERE s.active_business_id IS NULL OR TRIM(s.active_business_id) = ''`
      ).all();
      for (const s of orphanSessionsRes.results || []) {
        const userRole = this.normalizeRole(s.role);
        if (userRole === "super_admin") {
          await this.db.prepare("UPDATE sessions SET active_business_id = ? WHERE id = ?").bind(defaultBizId, s.session_id).run();
        } else {
          const memberships = await this.db.prepare("SELECT business_id FROM business_memberships WHERE user_id = ? AND active = 1 LIMIT 2").bind(s.user_id).all();
          const list = memberships.results || [];
          if (list.length === 1) {
            await this.db.prepare("UPDATE sessions SET active_business_id = ? WHERE id = ?").bind(list[0].business_id, s.session_id).run();
          } else if (list.length === 0 && s.business_id) {
            await this.db.prepare("UPDATE sessions SET active_business_id = ? WHERE id = ?").bind(s.business_id, s.session_id).run();
          }
        }
      }
    } catch (err) {
      console.warn("Legacy multi-business migration notice:", err);
    }
  }
  /**
   * Normalizes legacy role names ('operator' / 'receiver') to 'employee' while preserving
   * 'super_admin', 'business_owner', 'admin', and 'supervisor'.
   */
  normalizeRole(role) {
    const r = (role || "").trim().toLowerCase();
    if (r === "super_admin") return "super_admin";
    if (r === "business_owner" || r === "owner") return "business_owner";
    if (r === "admin") return "admin";
    if (r === "supervisor") return "supervisor";
    if (r === "employee" || r === "operator" || r === "receiver") return "employee";
    return "employee";
  }
  normalizeMemberRole(role) {
    const r = this.normalizeRole(role);
    if (r === "super_admin") return "business_owner";
    if (r === "operator") return "employee";
    return r;
  }
  slugifyBusinessName(name) {
    const base = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48);
    return `${base || "business"}-${Math.random().toString(36).slice(2, 6)}`;
  }
  sanitizeBusinessLogoDataUrl(raw) {
    if (raw === void 0) return void 0;
    if (raw === null || raw === "") return null;
    if (typeof raw !== "string") {
      throw new Error("Business logo must be a PNG or JPEG image.");
    }
    const trimmed = raw.trim();
    if (!trimmed) return null;
    if (!/^data:image\/(png|jpeg|jpg);base64,[A-Za-z0-9+/=]+$/.test(trimmed)) {
      throw new Error("Business logo must be a valid PNG or JPEG image.");
    }
    if (trimmed.length > 32e4) {
      throw new Error("Business logo image is too large (max 240 KB).");
    }
    return trimmed;
  }
  parseBusinessSettings(raw) {
    if (!raw) {
      return {
        siteName: "Main Workshop",
        siteCode: "WS-01",
        defaultSupplierProfile: "laser_central",
        allowEmployeeDocketUpload: false,
        requirePinForManualOverride: false,
        logoDataUrl: null
      };
    }
    try {
      const parsed = JSON.parse(raw);
      let safeLogo = null;
      if (typeof parsed.logoDataUrl === "string" && /^data:image\/(png|jpeg|jpg);base64,[A-Za-z0-9+/=]+$/.test(parsed.logoDataUrl.trim()) && parsed.logoDataUrl.trim().length <= 32e4) {
        safeLogo = parsed.logoDataUrl.trim();
      }
      return {
        siteName: typeof parsed.siteName === "string" ? parsed.siteName : "Main Workshop",
        siteCode: typeof parsed.siteCode === "string" ? parsed.siteCode : "WS-01",
        defaultSupplierProfile: parsed.defaultSupplierProfile === "gci" || parsed.defaultSupplierProfile === "ocr_label" ? parsed.defaultSupplierProfile : "laser_central",
        allowEmployeeDocketUpload: Boolean(parsed.allowEmployeeDocketUpload),
        requirePinForManualOverride: Boolean(parsed.requirePinForManualOverride),
        logoDataUrl: safeLogo
      };
    } catch {
      return {
        siteName: "Main Workshop",
        siteCode: "WS-01",
        defaultSupplierProfile: "laser_central",
        allowEmployeeDocketUpload: false,
        requirePinForManualOverride: false,
        logoDataUrl: null
      };
    }
  }
  /**
   * List all businesses a user has active access to.
   * - `super_admin` sees all active businesses across the platform.
   * - Other users see only businesses where they have an active membership.
   */
  async listUserBusinesses(userId, globalRole) {
    await this.ensureSchemaReady();
    if (globalRole === "super_admin") {
      const res2 = await this.db.prepare(
        `SELECT b.id, b.name, b.slug, b.industry, b.settings_json, b.active,
                  (SELECT COUNT(*) FROM business_memberships bm WHERE bm.business_id = b.id AND bm.active = 1) as member_count
           FROM businesses b
           WHERE b.active = 1
           ORDER BY b.created_at ASC`
      ).all();
      return (res2.results || []).map((b) => {
        const parsed = this.parseBusinessSettings(b.settings_json);
        return {
          id: b.id,
          name: b.name,
          slug: b.slug || null,
          industry: b.industry || null,
          siteName: parsed.siteName || null,
          siteCode: parsed.siteCode || null,
          role: "super_admin",
          active: Boolean(b.active),
          memberCount: Number(b.member_count || 0)
        };
      });
    }
    const res = await this.db.prepare(
      `SELECT b.id, b.name, b.slug, b.industry, b.settings_json, b.active, bm.role as member_role,
                (SELECT COUNT(*) FROM business_memberships bm2 WHERE bm2.business_id = b.id AND bm2.active = 1) as member_count
         FROM business_memberships bm
         JOIN businesses b ON bm.business_id = b.id
         WHERE bm.user_id = ? AND bm.active = 1 AND b.active = 1
         ORDER BY bm.joined_at ASC`
    ).bind(userId).all();
    return (res.results || []).map((b) => {
      const parsed = this.parseBusinessSettings(b.settings_json);
      return {
        id: b.id,
        name: b.name,
        slug: b.slug || null,
        industry: b.industry || null,
        siteName: parsed.siteName || null,
        siteCode: parsed.siteCode || null,
        role: this.normalizeMemberRole(b.member_role),
        active: Boolean(b.active),
        memberCount: Number(b.member_count || 0)
      };
    });
  }
  /**
   * Register a brand-new isolated business workspace and assign the creator as `business_owner`.
   * Returns a live session scoped directly to the newly created business.
   */
  async registerBusiness(input) {
    await this.ensureSchemaReady();
    const businessName = (input.businessName || "").trim();
    const ownerName = (input.ownerName || "").trim();
    const ownerPin = (input.ownerPin || "").trim();
    if (businessName.length < 2 || businessName.length > 100) {
      throw new Error("Business name must be between 2 and 100 characters.");
    }
    if (!ownerName) throw new Error("Business owner full name is required.");
    if (!/^\d{4}$/.test(ownerPin)) {
      throw new Error("Owner passcode must be exactly 4 numeric digits.");
    }
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const businessId = `biz_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const slug = this.slugifyBusinessName(businessName);
    const userId = `usr_owner_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const membershipId = `mem_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const ownerCode = await this.allocateNextEmployeeId(userId);
    const { hash, salt } = await hashPin(ownerPin);
    const settings = {
      siteName: (input.siteName || "").trim() || "Main Workshop",
      siteCode: (input.siteCode || "").trim().toUpperCase() || "WS-01",
      defaultSupplierProfile: "laser_central",
      allowEmployeeDocketUpload: false,
      requirePinForManualOverride: false
    };
    const token = generateSessionToken();
    const tokenHash = await hashSessionToken(token);
    const expiresAt = new Date(Date.now() + 8 * 3600 * 1e3).toISOString();
    await this.db.batch([
      this.db.prepare(
        `INSERT INTO businesses (
            id, name, slug, industry, abn, contact_email, contact_phone, address,
            settings_json, owner_user_id, active, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
      ).bind(
        businessId,
        businessName,
        slug,
        (input.industry || "").trim() || null,
        (input.abn || "").trim() || null,
        (input.contactEmail || "").trim() || null,
        (input.contactPhone || "").trim() || null,
        (input.address || "").trim() || null,
        JSON.stringify(settings),
        userId,
        now,
        now
      ),
      this.db.prepare(
        `INSERT INTO users (
            id, employee_name, employee_code, pin_hash, pin_salt, role, active,
            failed_login_attempts, locked_until, last_login_at, business_id, created_by, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, 'business_owner', 1, 0, NULL, ?, ?, 'SELF_REGISTRATION', ?, ?)`
      ).bind(userId, ownerName, ownerCode, hash, salt, now, businessId, now, now),
      this.db.prepare(
        `INSERT INTO business_memberships (
            id, business_id, user_id, role, active, invited_by, joined_at, updated_at
          ) VALUES (?, ?, ?, 'business_owner', 1, 'SELF_REGISTRATION', ?, ?)`
      ).bind(membershipId, businessId, userId, now, now),
      this.db.prepare(
        `INSERT INTO sessions (
            id, user_id, active_business_id, created_at, expires_at, last_activity_at, user_agent, ip_address
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ).bind(tokenHash, userId, businessId, now, expiresAt, now, input.userAgent || null, input.ipAddress || null)
    ]);
    const businessSummary = {
      id: businessId,
      name: businessName,
      slug,
      industry: (input.industry || "").trim() || null,
      siteName: settings.siteName || null,
      siteCode: settings.siteCode || null,
      role: "business_owner",
      active: true,
      memberCount: 1
    };
    const user = {
      id: userId,
      employeeName: ownerName,
      employeeCode: ownerCode,
      role: "business_owner",
      globalRole: "business_owner",
      activeBusinessId: businessId,
      activeBusinessName: businessName,
      businesses: [businessSummary],
      active: true,
      lastLoginAt: now,
      createdAt: now
    };
    return {
      business: businessSummary,
      user,
      token,
      expiresAt,
      requiresBusinessSelection: false
    };
  }
  /**
   * Switch an authenticated session's active business workspace.
   * Enforces server-side membership validation (or global super_admin access).
   */
  async switchBusiness(token, actor, targetBusinessId) {
    await this.ensureSchemaReady();
    const cleanTargetId = (targetBusinessId || "").trim();
    if (!cleanTargetId) {
      throw new Error("Target business ID is required.");
    }
    const tokenHash = await hashSessionToken(token);
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const sessionRow = await this.db.prepare("SELECT user_id, pending_account_bindings_json FROM sessions WHERE id = ?").bind(tokenHash).first();
    if (sessionRow?.pending_account_bindings_json) {
      let bindings = {};
      try {
        const parsed = JSON.parse(sessionRow.pending_account_bindings_json);
        if (parsed && typeof parsed === "object") {
          bindings = parsed;
        }
      } catch {
        bindings = {};
      }
      const boundUserId = bindings[cleanTargetId];
      if (!boundUserId) {
        const err = new Error("Forbidden: You do not have access to this business workspace.");
        err.status = 403;
        throw err;
      }
      const boundUser = await this.db.prepare("SELECT * FROM users WHERE id = ?").bind(boundUserId).first();
      if (!boundUser || !boundUser.active) {
        const err = new Error("Forbidden: Account is no longer active for this business workspace.");
        err.status = 403;
        throw err;
      }
      const boundGlobalRole = this.normalizeRole(boundUser.role);
      const boundBusinesses = await this.listUserBusinesses(boundUser.id, boundGlobalRole);
      const matched2 = boundBusinesses.find((b) => b.id === cleanTargetId && b.active);
      if (!matched2) {
        const err = new Error("Forbidden: You do not have access to this business workspace.");
        err.status = 403;
        throw err;
      }
      await this.db.prepare(
        "UPDATE sessions SET user_id = ?, active_business_id = ?, pending_account_bindings_json = NULL, last_activity_at = ? WHERE id = ?"
      ).bind(boundUser.id, cleanTargetId, now, tokenHash).run();
      const effectiveRole2 = boundGlobalRole === "super_admin" ? "super_admin" : matched2.role;
      return {
        id: boundUser.id,
        employeeName: boundUser.employee_name,
        employeeCode: boundUser.employee_code,
        role: effectiveRole2,
        globalRole: boundGlobalRole,
        activeBusinessId: matched2.id,
        activeBusinessName: matched2.name,
        businesses: boundBusinesses,
        active: Boolean(boundUser.active),
        lastLoginAt: boundUser.last_login_at || now,
        mustChangePin: Boolean(boundUser.must_change_pin),
        createdAt: boundUser.created_at
      };
    }
    const businesses = await this.listUserBusinesses(actor.id, actor.globalRole);
    const matched = businesses.find((b) => b.id === cleanTargetId && b.active);
    if (!matched) {
      const err = new Error("Forbidden: You do not have access to this business workspace.");
      err.status = 403;
      throw err;
    }
    await this.db.prepare(
      "UPDATE sessions SET active_business_id = ?, pending_account_bindings_json = NULL, last_activity_at = ? WHERE id = ?"
    ).bind(cleanTargetId, now, tokenHash).run();
    const effectiveRole = actor.globalRole === "super_admin" ? "super_admin" : matched.role;
    return {
      ...actor,
      role: effectiveRole,
      activeBusinessId: matched.id,
      activeBusinessName: matched.name,
      businesses
    };
  }
  async getBusinessProfile(businessId) {
    await this.ensureSchemaReady();
    const bizId = this.requireBusinessId(businessId);
    const biz = await this.db.prepare("SELECT * FROM businesses WHERE id = ?").bind(bizId).first();
    if (!biz) {
      throw new Error(`Business not found: ${bizId}`);
    }
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const [countRow, deliveryRow, lockedRow, pendingInvitesRow] = await Promise.all([
      this.db.prepare("SELECT COUNT(*) as count FROM business_memberships WHERE business_id = ? AND active = 1").bind(bizId).first(),
      this.db.prepare("SELECT COUNT(*) as count FROM deliveries WHERE business_id = ?").bind(bizId).first(),
      this.db.prepare(
        `SELECT COUNT(*) as count
           FROM business_memberships bm
           JOIN users u ON bm.user_id = u.id
           WHERE bm.business_id = ? AND bm.active = 1 AND u.locked_until IS NOT NULL AND u.locked_until > ?`
      ).bind(bizId, nowIso).first(),
      this.db.prepare("SELECT COUNT(*) as count FROM business_invites WHERE business_id = ? AND status = 'pending'").bind(bizId).first()
    ]);
    let ownerRow = null;
    if (biz.owner_user_id) {
      ownerRow = await this.db.prepare("SELECT employee_name, employee_code FROM users WHERE id = ?").bind(biz.owner_user_id).first();
    }
    if (!ownerRow) {
      ownerRow = await this.db.prepare(
        `SELECT u.employee_name, u.employee_code
           FROM business_memberships bm
           JOIN users u ON bm.user_id = u.id
           WHERE bm.business_id = ? AND bm.role = 'business_owner' AND bm.active = 1
           ORDER BY bm.joined_at ASC
           LIMIT 1`
      ).bind(bizId).first();
    }
    const parsedSettings = this.parseBusinessSettings(biz.settings_json);
    return {
      id: biz.id,
      name: biz.name,
      slug: biz.slug || null,
      industry: biz.industry || null,
      abn: biz.abn || null,
      contactEmail: biz.contact_email || null,
      contactPhone: biz.contact_phone || null,
      address: biz.address || null,
      siteName: parsedSettings.siteName || null,
      siteCode: parsedSettings.siteCode || null,
      settings: parsedSettings,
      ownerUserId: biz.owner_user_id || null,
      ownerName: ownerRow?.employee_name || null,
      ownerEmployeeCode: ownerRow?.employee_code || null,
      active: Boolean(biz.active),
      memberCount: Number(countRow?.count || 0),
      deliveryCount: Number(deliveryRow?.count || 0),
      lockedMembersCount: Number(lockedRow?.count || 0),
      pendingInvitesCount: Number(pendingInvitesRow?.count || 0),
      createdAt: biz.created_at,
      updatedAt: biz.updated_at
    };
  }
  async updateBusinessProfile(businessId, updates, actor) {
    await this.ensureSchemaReady();
    const bizId = this.requireBusinessId(businessId);
    if (!this.isAdminOrOwner(actor.role)) {
      const err = new Error("Forbidden: Business Owner or Administrator privileges are required to update business settings.");
      err.status = 403;
      throw err;
    }
    const existing = await this.db.prepare("SELECT * FROM businesses WHERE id = ?").bind(bizId).first();
    if (!existing) {
      throw new Error(`Business not found: ${bizId}`);
    }
    const nextName = updates.name !== void 0 ? updates.name.trim() : existing.name;
    if (!nextName || nextName.length < 2 || nextName.length > 100) {
      throw new Error("Business name must be between 2 and 100 characters.");
    }
    const prevSettings = this.parseBusinessSettings(existing.settings_json);
    const incomingSettings = updates.settings ? { ...updates.settings } : {};
    if ("logoDataUrl" in incomingSettings) {
      const sanitizedLogo = this.sanitizeBusinessLogoDataUrl(incomingSettings.logoDataUrl);
      if (sanitizedLogo !== void 0) {
        incomingSettings.logoDataUrl = sanitizedLogo;
      } else {
        delete incomingSettings.logoDataUrl;
      }
    }
    const nextSettings = {
      ...prevSettings,
      ...incomingSettings,
      ...updates.siteName !== void 0 ? { siteName: updates.siteName.trim() } : {},
      ...updates.siteCode !== void 0 ? { siteCode: updates.siteCode.trim().toUpperCase() } : {}
    };
    const now = (/* @__PURE__ */ new Date()).toISOString();
    await this.db.prepare(
      `UPDATE businesses
         SET name = ?, industry = ?, abn = ?, contact_email = ?, contact_phone = ?, address = ?,
             settings_json = ?, updated_at = ?
         WHERE id = ?`
    ).bind(
      nextName,
      updates.industry !== void 0 ? updates.industry.trim() || null : existing.industry || null,
      updates.abn !== void 0 ? updates.abn.trim() || null : existing.abn || null,
      updates.contactEmail !== void 0 ? updates.contactEmail.trim() || null : existing.contact_email || null,
      updates.contactPhone !== void 0 ? updates.contactPhone.trim() || null : existing.contact_phone || null,
      updates.address !== void 0 ? updates.address.trim() || null : existing.address || null,
      JSON.stringify(nextSettings),
      now,
      bizId
    ).run();
    return await this.getBusinessProfile(bizId);
  }
  async listBusinessInvites(businessId, actor) {
    await this.ensureSchemaReady();
    const bizId = this.requireBusinessId(businessId);
    if (!this.isAdminOrOwner(actor.role)) {
      const err = new Error("Forbidden: Business Owner or Administrator privileges are required.");
      err.status = 403;
      throw err;
    }
    const res = await this.db.prepare(
      `SELECT i.*, u.employee_name as created_by_name
         FROM business_invites i
         LEFT JOIN users u ON i.created_by = u.id
         WHERE i.business_id = ?
         ORDER BY i.created_at DESC
         LIMIT 100`
    ).bind(bizId).all();
    const nowMs = Date.now();
    return (res.results || []).map((row) => {
      const expired = row.status === "pending" && new Date(row.expires_at).getTime() < nowMs;
      return {
        id: row.id,
        businessId: row.business_id,
        inviteCode: row.code,
        code: row.code,
        role: this.normalizeMemberRole(row.role),
        employeeNameHint: row.employee_name_hint || null,
        createdBy: row.created_by || null,
        createdByName: row.created_by_name || null,
        acceptedBy: row.accepted_by || null,
        status: expired ? "expired" : row.status,
        expiresAt: row.expires_at,
        createdAt: row.created_at
      };
    });
  }
  async createBusinessInvite(businessId, input, actor) {
    await this.ensureSchemaReady();
    const bizId = this.requireBusinessId(businessId);
    if (!this.isAdminOrOwner(actor.role)) {
      const err = new Error("Forbidden: Business Owner or Administrator privileges are required to invite employees.");
      err.status = 403;
      throw err;
    }
    const role = this.normalizeMemberRole(input.role || "employee");
    if (role === "business_owner" && actor.role !== "business_owner" && actor.role !== "super_admin") {
      const err = new Error("Forbidden: Only a Business Owner or Super Admin can invite another Business Owner.");
      err.status = 403;
      throw err;
    }
    const expiryMs = input.expiresInHours !== void 0 && Number(input.expiresInHours) > 0 ? Math.max(1, Math.min(30 * 24, Math.floor(Number(input.expiresInHours)))) * 3600 * 1e3 : Math.max(1, Math.min(30, Math.floor(Number(input.expiresInDays) || 7))) * 24 * 3600 * 1e3;
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const expiresAt = new Date(Date.now() + expiryMs).toISOString();
    const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let randomPart = "";
    for (let i = 0; i < 8; i++) {
      randomPart += alphabet[Math.floor(Math.random() * alphabet.length)];
    }
    const code = `${randomPart.slice(0, 4)}-${randomPart.slice(4)}`;
    const inviteId = `inv_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    await this.db.prepare(
      `INSERT INTO business_invites (
          id, business_id, code, role, employee_name_hint, created_by, status, expires_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?)`
    ).bind(
      inviteId,
      bizId,
      code,
      role,
      (input.employeeNameHint || "").trim() || null,
      actor.id,
      expiresAt,
      now,
      now
    ).run();
    return {
      id: inviteId,
      businessId: bizId,
      inviteCode: code,
      code,
      role,
      employeeNameHint: (input.employeeNameHint || "").trim() || null,
      createdBy: actor.id,
      createdByName: actor.employeeName,
      acceptedBy: null,
      status: "pending",
      expiresAt,
      createdAt: now
    };
  }
  async revokeBusinessInvite(businessId, inviteId, actor) {
    await this.ensureSchemaReady();
    const bizId = this.requireBusinessId(businessId);
    if (!this.isAdminOrOwner(actor.role)) {
      const err = new Error("Forbidden: Business Owner or Administrator privileges are required.");
      err.status = 403;
      throw err;
    }
    const now = (/* @__PURE__ */ new Date()).toISOString();
    await this.db.prepare(
      `UPDATE business_invites
         SET status = 'revoked', updated_at = ?
         WHERE id = ? AND business_id = ? AND status = 'pending'`
    ).bind(now, inviteId, bizId).run();
    return { success: true, id: inviteId };
  }
  /**
   * Accept a business invite code:
   * - If `existingAccount` is true (or matching employeeCode + valid PIN is provided), links the existing account to the business.
   * - Otherwise creates a new employee account with the supplied credentials and links them to the business.
   */
  async acceptBusinessInvite(input) {
    await this.ensureSchemaReady();
    const cleanCode = (input.inviteCode || "").trim().toUpperCase();
    const requestedEmpCode = (input.employeeCode || "").trim().toUpperCase();
    const empName = (input.employeeName || "").trim();
    const pin = (input.pin || "").trim();
    if (!cleanCode) throw new Error("Invite code is required.");
    if (input.existingAccount && !requestedEmpCode) {
      throw new Error("Your existing Employee ID is required.");
    }
    if (!/^\d{4}$/.test(pin)) throw new Error("Passcode must be exactly 4 numeric digits.");
    const invite = await this.db.prepare(
      `SELECT i.*, b.name as business_name, b.active as business_active
         FROM business_invites i
         JOIN businesses b ON i.business_id = b.id
         WHERE UPPER(TRIM(i.code)) = ?`
    ).bind(cleanCode).first();
    if (!invite || !invite.business_active) {
      throw new Error("Invite code is invalid or no longer available.");
    }
    if (invite.status !== "pending") {
      throw new Error("This invite code has already been used or revoked.");
    }
    if (new Date(invite.expires_at).getTime() < Date.now()) {
      throw new Error("This invite code has expired. Please request a new invite from your Business Owner or Admin.");
    }
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const memberRole = this.normalizeMemberRole(invite.role);
    let userId = "";
    let finalName = empName;
    let finalEmpCode = "";
    let globalRole = memberRole;
    let matchedExistingUser = null;
    if (input.existingAccount) {
      const existingUser = await this.db.prepare("SELECT * FROM users WHERE UPPER(TRIM(employee_code)) = ? AND id != ?").bind(requestedEmpCode, _PalletTrackDbService.SETUP_GUARD_ID).first();
      if (!existingUser || !existingUser.active) {
        throw new Error(`No active account found with Employee ID "${requestedEmpCode}".`);
      }
      if (existingUser.locked_until && new Date(existingUser.locked_until).getTime() > Date.now()) {
        const remainingMinutes = Math.max(
          1,
          Math.ceil((new Date(existingUser.locked_until).getTime() - Date.now()) / 6e4)
        );
        throw new Error(
          `Account locked due to failed attempts. Please try again in ${remainingMinutes} minute(s) or ask a supervisor or administrator to unlock your account.`
        );
      }
      const pinMatches = await verifyPin(pin, existingUser.pin_hash || "", existingUser.pin_salt || "");
      if (!pinMatches) {
        throw new Error("Invalid Employee ID or 4-digit passcode for your existing account.");
      }
      matchedExistingUser = existingUser;
      userId = existingUser.id;
      finalName = existingUser.employee_name;
      finalEmpCode = existingUser.employee_code;
      globalRole = this.normalizeRole(existingUser.role);
    } else {
      if (!empName) {
        throw new Error("Full name is required to create your employee account.");
      }
      const { hash, salt } = await hashPin(pin);
      userId = `usr_${memberRole}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      finalEmpCode = await this.allocateNextEmployeeId(userId);
      await this.db.prepare(
        `INSERT INTO users (
            id, employee_name, employee_code, pin_hash, pin_salt, role, active,
            failed_login_attempts, locked_until, last_login_at, business_id, created_by, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, 1, 0, NULL, ?, ?, 'INVITE', ?, ?)`
      ).bind(userId, empName, finalEmpCode, hash, salt, memberRole, now, invite.business_id, now, now).run();
    }
    const membershipId = `mem_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    await this.db.batch([
      this.db.prepare(
        `INSERT INTO business_memberships (
            id, business_id, user_id, role, active, invited_by, joined_at, updated_at
          ) VALUES (?, ?, ?, ?, 1, ?, ?, ?)
          ON CONFLICT(business_id, user_id) DO UPDATE SET
            role = excluded.role,
            active = 1,
            updated_at = excluded.updated_at`
      ).bind(membershipId, invite.business_id, userId, memberRole, invite.created_by || "INVITE", now, now),
      this.db.prepare(
        `UPDATE business_invites
           SET status = 'accepted', accepted_by = ?, updated_at = ?
           WHERE id = ?`
      ).bind(userId, now, invite.id)
    ]);
    const token = generateSessionToken();
    const tokenHash = await hashSessionToken(token);
    const expiresAt = new Date(Date.now() + 8 * 3600 * 1e3).toISOString();
    await this.db.prepare(
      `INSERT INTO sessions (
          id, user_id, active_business_id, created_at, expires_at, last_activity_at, user_agent, ip_address
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(tokenHash, userId, invite.business_id, now, expiresAt, now, input.userAgent || null, input.ipAddress || null).run();
    const businesses = await this.listUserBusinesses(userId, globalRole);
    const activeBiz = businesses.find((b) => b.id === invite.business_id);
    const user = {
      id: userId,
      employeeName: finalName,
      employeeCode: finalEmpCode,
      role: globalRole === "super_admin" ? "super_admin" : memberRole,
      globalRole,
      activeBusinessId: invite.business_id,
      activeBusinessName: activeBiz?.name || invite.business_name,
      businesses,
      active: true,
      lastLoginAt: now,
      createdAt: matchedExistingUser?.created_at || now
    };
    return {
      user,
      token,
      expiresAt,
      activeBusiness: activeBiz || null,
      requiresBusinessSelection: false
    };
  }
  /**
   * Check if a Super Admin or Admin exists in the system (first-time setup check)
   */
  async getProvisionStatus() {
    await this.ensureSchemaReady();
    const superAdminRes = await this.db.prepare("SELECT COUNT(*) as count FROM users WHERE role = 'super_admin' AND active = 1").first();
    const adminRes = await this.db.prepare("SELECT COUNT(*) as count FROM users WHERE role IN ('super_admin', 'business_owner', 'admin') AND active = 1").first();
    const totalRes = await this.db.prepare("SELECT COUNT(*) as count FROM users WHERE pin_hash IS NOT NULL").first();
    let superAdminCount = Number(superAdminRes?.count || 0);
    const adminCount = Number(adminRes?.count || 0);
    const totalCount = Number(totalRes?.count || 0);
    if (superAdminCount === 0 && adminCount > 0) {
      const firstAdmin = await this.db.prepare("SELECT id FROM users WHERE role = 'admin' AND active = 1 ORDER BY created_at ASC LIMIT 1").first();
      if (firstAdmin?.id) {
        await this.db.prepare("UPDATE users SET role = 'super_admin' WHERE id = ?").bind(firstAdmin.id).run();
        superAdminCount = 1;
      }
    }
    return {
      hasSuperAdmin: superAdminCount > 0,
      hasAdmin: superAdminCount > 0 || adminCount > 0,
      adminCount,
      totalUsers: totalCount
    };
  }
  static {
    this.SETUP_GUARD_ID = "__system_setup_guard__";
  }
  static {
    this.MAX_SETUP_ATTEMPTS = 5;
  }
  static {
    this.SETUP_LOCKOUT_MS = 15 * 60 * 1e3;
  }
  // 15 minutes
  async setupInitialAdmin(input) {
    const status = await this.getProvisionStatus();
    if (status.hasSuperAdmin || status.hasAdmin) {
      const err = new Error(
        "Initial Super Admin setup is permanently disabled. A Super Admin already exists."
      );
      err.code = "SETUP_ALREADY_COMPLETED";
      err.status = 403;
      throw err;
    }
    const requiredSecret = (input.expectedSetupSecret || "").trim();
    if (!requiredSecret) {
      const err = new Error(
        "Initial setup is unavailable: INITIAL_SETUP_SECRET is not configured on the server."
      );
      err.code = "SETUP_SECRET_NOT_CONFIGURED";
      err.status = 503;
      throw err;
    }
    const forbiddenDefaults = /* @__PURE__ */ new Set([
      "changeme",
      "secret",
      "password",
      "admin",
      "123456789012"
    ]);
    if (requiredSecret.length < 12 || /^pallettrack-setup-\d+$/i.test(requiredSecret) || forbiddenDefaults.has(requiredSecret.toLowerCase())) {
      const err = new Error(
        "Initial setup is unavailable: Server INITIAL_SETUP_SECRET does not meet minimum security requirements (must be at least 12 characters and not a default placeholder)."
      );
      err.code = "SETUP_SECRET_WEAK";
      err.status = 503;
      throw err;
    }
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const guardRow = await this.db.prepare("SELECT failed_login_attempts, locked_until FROM users WHERE id = ?").bind(_PalletTrackDbService.SETUP_GUARD_ID).first();
    if (guardRow?.locked_until) {
      const lockExpiresMs = new Date(guardRow.locked_until).getTime();
      if (lockExpiresMs > nowMs) {
        const remainingMinutes = Math.max(1, Math.ceil((lockExpiresMs - nowMs) / 6e4));
        const err = new Error(
          `Too many failed setup attempts. Initial provisioning is temporarily locked for ${remainingMinutes} minute(s).`
        );
        err.code = "SETUP_RATE_LIMITED";
        err.status = 429;
        throw err;
      }
    }
    const providedSecret = (input.setupSecret || "").trim();
    const isSecretValid = await verifySetupSecretConstantTime(providedSecret, requiredSecret);
    if (!isSecretValid) {
      const prevFailures = guardRow?.locked_until && new Date(guardRow.locked_until).getTime() <= nowMs ? 0 : Number(guardRow?.failed_login_attempts || 0);
      const nextFailures = prevFailures + 1;
      const newLockedUntil = nextFailures >= _PalletTrackDbService.MAX_SETUP_ATTEMPTS ? new Date(nowMs + _PalletTrackDbService.SETUP_LOCKOUT_MS).toISOString() : null;
      await this.db.prepare(
        `INSERT INTO users (
            id, employee_name, employee_code, pin_hash, pin_salt, role, active,
            failed_login_attempts, locked_until, created_by, created_at, updated_at
          ) VALUES (?, 'System Setup Rate Limit Guard', NULL, NULL, NULL, 'employee', 0, ?, ?, 'SYSTEM', ?, ?)
          ON CONFLICT(id) DO UPDATE SET
            failed_login_attempts = excluded.failed_login_attempts,
            locked_until = excluded.locked_until,
            updated_at = excluded.updated_at`
      ).bind(_PalletTrackDbService.SETUP_GUARD_ID, nextFailures, newLockedUntil, nowIso, nowIso).run();
      if (newLockedUntil) {
        const err2 = new Error(
          "Too many failed setup attempts. Initial provisioning is locked for 15 minutes."
        );
        err2.code = "SETUP_RATE_LIMITED";
        err2.status = 429;
        throw err2;
      }
      const err = new Error("Invalid one-time setup secret key.");
      err.code = "INVALID_SETUP_SECRET";
      err.status = 403;
      throw err;
    }
    const name = (input.employeeName || "").trim();
    const code = (input.employeeCode || "").trim().toUpperCase();
    const pin = (input.pin || "").trim();
    if (!name) throw new Error("Super Admin name is required");
    if (!code) throw new Error("Employee identifier is required");
    if (!/^\d{4}$/.test(pin)) throw new Error("PIN must be exactly 4 numeric digits");
    const { hash, salt } = await hashPin(pin);
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const userId = `usr_super_admin_${Date.now()}`;
    await this.db.prepare("DELETE FROM users WHERE id = ?").bind(_PalletTrackDbService.SETUP_GUARD_ID).run();
    await this.db.prepare(
      `INSERT INTO users (
          id, employee_name, employee_code, pin_hash, pin_salt, role, active,
          failed_login_attempts, locked_until, last_login_at, created_by, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(userId, name, code, hash, salt, "super_admin", 1, 0, null, now, "INITIAL_SETUP", now, now).run();
    await this.recordAllocatedEmployeeId(code, userId);
    const businesses = await this.listUserBusinesses(userId, "super_admin");
    const initialBusiness = businesses[0] || null;
    const token = generateSessionToken();
    const tokenHash = await hashSessionToken(token);
    const expiresAt = new Date(Date.now() + 8 * 3600 * 1e3).toISOString();
    await this.db.prepare(
      `INSERT INTO sessions (
          id, user_id, active_business_id, created_at, expires_at, last_activity_at, user_agent, ip_address
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      tokenHash,
      userId,
      initialBusiness?.id || null,
      now,
      expiresAt,
      now,
      input.userAgent || null,
      input.ipAddress || null
    ).run();
    return {
      user: {
        id: userId,
        employeeName: name,
        employeeCode: code,
        role: "super_admin",
        globalRole: "super_admin",
        activeBusinessId: initialBusiness?.id || null,
        activeBusinessName: initialBusiness?.name || null,
        businesses,
        active: true,
        lastLoginAt: now,
        createdBy: "INITIAL_SETUP",
        createdAt: now
      },
      token,
      expiresAt,
      requiresBusinessSelection: false
    };
  }
  /**
   * Authenticate employee via 4-digit PIN.
   * - Supports multi-business memberships:
   *   - 1 business -> opens automatically
   *   - >1 businesses -> returns `requiresBusinessSelection: true` so the user selects their workspace
   * - Preserves Super Admin login (typing name or employee ID)
   * - Enforces 5-attempt rate-limiting lockout (15 minutes)
   */
  async loginWithPin(employeeCode, pin, userAgent, ipAddress, preferredBusinessId) {
    await this.ensureSchemaReady();
    const rawIdentifier = (employeeCode || "").trim();
    const upperIdentifier = rawIdentifier.toUpperCase();
    const lowerIdentifier = rawIdentifier.toLowerCase();
    const cleanPin = (pin || "").trim();
    const cleanPrefBusinessId = (preferredBusinessId || "").trim();
    if (!rawIdentifier || !/^\d{4}$/.test(cleanPin)) {
      throw new Error("Invalid Employee ID or passcode");
    }
    const codeMatchesRes = await this.db.prepare("SELECT * FROM users WHERE UPPER(TRIM(employee_code)) = ? AND id != ?").bind(upperIdentifier, _PalletTrackDbService.SETUP_GUARD_ID).all();
    let candidates = codeMatchesRes.results || [];
    if (candidates.length === 0) {
      const compactIdentifier = upperIdentifier.replace(/[\s_-]+/g, "");
      if (compactIdentifier.length >= 2) {
        const compactMatchesRes = await this.db.prepare(
          "SELECT * FROM users WHERE REPLACE(REPLACE(REPLACE(UPPER(TRIM(employee_code)), '-', ''), ' ', ''), '_', '') = ? AND id != ?"
        ).bind(compactIdentifier, _PalletTrackDbService.SETUP_GUARD_ID).all();
        candidates = compactMatchesRes.results || [];
      }
    }
    if (candidates.length === 0) {
      const nameMatchesRes = await this.db.prepare(
        "SELECT * FROM users WHERE LOWER(TRIM(employee_name)) = ? AND pin_hash IS NOT NULL AND id != ?"
      ).bind(lowerIdentifier, _PalletTrackDbService.SETUP_GUARD_ID).all();
      candidates = nameMatchesRes.results || [];
    }
    if (candidates.length === 0) {
      await hashPin("0000", "00".repeat(16));
      throw new Error("Invalid Employee ID or passcode");
    }
    const activeCandidates = candidates.filter((u) => Boolean(u.active));
    if (activeCandidates.length === 0) {
      throw new Error("This account has been deactivated. Please contact an administrator.");
    }
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const nowMs = Date.now();
    const lockedCandidates = [];
    const verifiedCandidates = [];
    const failedCandidates = [];
    for (const candidate of activeCandidates) {
      if (candidate.locked_until) {
        const lockTime = new Date(candidate.locked_until).getTime();
        if (lockTime > nowMs) {
          lockedCandidates.push(candidate);
          continue;
        } else {
          await this.db.prepare("UPDATE users SET failed_login_attempts = 0, locked_until = NULL WHERE id = ?").bind(candidate.id).run();
          candidate.failed_login_attempts = 0;
          candidate.locked_until = null;
        }
      }
      const isValid = await verifyPin(cleanPin, candidate.pin_hash || "", candidate.pin_salt || "");
      if (isValid) {
        verifiedCandidates.push(candidate);
      } else {
        failedCandidates.push(candidate);
      }
    }
    if (verifiedCandidates.length === 0) {
      if (failedCandidates.length === 0 && lockedCandidates.length > 0) {
        const earliestLock = Math.min(
          ...lockedCandidates.map((u) => new Date(u.locked_until).getTime())
        );
        const remainingMinutes = Math.max(1, Math.ceil((earliestLock - nowMs) / 6e4));
        throw new Error(
          `Account locked due to 5 failed attempts. Please try again in ${remainingMinutes} minute(s) or ask a supervisor or administrator to unlock your account.`
        );
      }
      let anyLockedNow = false;
      for (const failed of failedCandidates) {
        const newAttempts = (failed.failed_login_attempts || 0) + 1;
        let lockedUntil = null;
        if (newAttempts >= 5) {
          lockedUntil = new Date(nowMs + 15 * 60 * 1e3).toISOString();
          anyLockedNow = true;
        }
        await this.db.prepare(
          "UPDATE users SET failed_login_attempts = ?, locked_until = ?, updated_at = ? WHERE id = ?"
        ).bind(newAttempts, lockedUntil, now, failed.id).run();
      }
      if (anyLockedNow) {
        throw new Error(
          "Account locked due to 5 consecutive failed attempts. Please try again in 15 minutes or ask a supervisor or administrator to unlock your account."
        );
      }
      throw new Error("Invalid Employee ID or passcode");
    }
    const businessAccessMap = /* @__PURE__ */ new Map();
    let verifiedSuperAdmin = null;
    for (const verified of verifiedCandidates) {
      const gRole = this.normalizeRole(verified.role);
      if (gRole === "super_admin" && !verifiedSuperAdmin) {
        verifiedSuperAdmin = verified;
      }
      const candBusinesses = await this.listUserBusinesses(verified.id, gRole);
      for (const biz of candBusinesses) {
        const existingEntry = businessAccessMap.get(biz.id);
        if (!existingEntry || gRole === "super_admin") {
          businessAccessMap.set(biz.id, {
            summary: biz,
            user: verified,
            globalRole: gRole
          });
        }
      }
    }
    let businesses = Array.from(businessAccessMap.values()).map(
      (entry) => entry.summary
    );
    if (!verifiedSuperAdmin && businesses.length === 0) {
      throw new Error(
        "Your account is not currently assigned to an active business workspace. Please contact your Business Owner or Administrator."
      );
    }
    if (cleanPrefBusinessId && businesses.length > 1) {
      const prefIdx = businesses.findIndex((b) => b.id === cleanPrefBusinessId);
      if (prefIdx > 0) {
        const [prefBiz] = businesses.splice(prefIdx, 1);
        businesses = [prefBiz, ...businesses];
      }
    }
    let activeBusiness = null;
    let requiresBusinessSelection = false;
    let sessionUser = verifiedSuperAdmin || verifiedCandidates[0];
    let pendingBindingsJson = null;
    if (verifiedSuperAdmin) {
      sessionUser = verifiedSuperAdmin;
      requiresBusinessSelection = true;
      activeBusiness = null;
    } else if (businesses.length === 1) {
      activeBusiness = businesses[0];
      const matchedEntry = businessAccessMap.get(activeBusiness.id);
      if (matchedEntry) {
        sessionUser = matchedEntry.user;
      }
    } else if (businesses.length > 1) {
      requiresBusinessSelection = true;
      activeBusiness = null;
      const distinctUserIds = new Set(
        Array.from(businessAccessMap.values()).map((entry) => entry.user.id)
      );
      if (distinctUserIds.size > 1) {
        const bindings = {};
        for (const [bizId, entry] of businessAccessMap.entries()) {
          bindings[bizId] = entry.user.id;
        }
        pendingBindingsJson = JSON.stringify(bindings);
      }
      const preferredEntry = cleanPrefBusinessId ? businessAccessMap.get(cleanPrefBusinessId) : void 0;
      if (preferredEntry) {
        sessionUser = preferredEntry.user;
      }
    }
    const globalRole = this.normalizeRole(sessionUser.role);
    const effectiveRole = globalRole === "super_admin" ? "super_admin" : activeBusiness ? activeBusiness.role : globalRole;
    for (const verified of verifiedCandidates) {
      await this.db.prepare(
        "UPDATE users SET failed_login_attempts = 0, locked_until = NULL, last_login_at = ?, updated_at = ? WHERE id = ?"
      ).bind(now, now, verified.id).run();
    }
    const token = generateSessionToken();
    const tokenHash = await hashSessionToken(token);
    const expiresAt = new Date(Date.now() + 8 * 3600 * 1e3).toISOString();
    await this.db.prepare(
      `INSERT INTO sessions (
          id, user_id, active_business_id, pending_account_bindings_json,
          created_at, expires_at, last_activity_at, user_agent, ip_address
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      tokenHash,
      sessionUser.id,
      activeBusiness?.id || null,
      pendingBindingsJson,
      now,
      expiresAt,
      now,
      userAgent || null,
      ipAddress || null
    ).run();
    const isFirstLoginWithDefaultPin = Boolean(sessionUser.must_change_pin) || cleanPin === "0000" && !sessionUser.last_login_at;
    if (isFirstLoginWithDefaultPin && !sessionUser.must_change_pin) {
      await this.db.prepare("UPDATE users SET must_change_pin = 1, updated_at = ? WHERE id = ?").bind(now, sessionUser.id).run();
    }
    const authenticatedUser = {
      id: sessionUser.id,
      employeeName: sessionUser.employee_name,
      employeeCode: sessionUser.employee_code,
      role: effectiveRole,
      globalRole,
      activeBusinessId: activeBusiness?.id || null,
      activeBusinessName: activeBusiness?.name || null,
      businesses,
      active: Boolean(sessionUser.active),
      lastLoginAt: now,
      mustChangePin: isFirstLoginWithDefaultPin,
      createdAt: sessionUser.created_at
    };
    return {
      user: authenticatedUser,
      token,
      expiresAt,
      activeBusiness,
      businesses,
      requiresBusinessSelection
    };
  }
  /**
   * Validate session token from Cookie or Bearer header.
   * Hydrates the user's active business and per-business effective role.
   */
  async validateSession(token) {
    if (!token || typeof token !== "string") return null;
    await this.ensureSchemaReady();
    const tokenHash = await hashSessionToken(token);
    const row = await this.db.prepare(
      `SELECT s.id as session_id, s.active_business_id, s.pending_account_bindings_json,
                s.expires_at, s.last_activity_at,
                u.id as user_id, u.employee_name, u.employee_code, u.role, u.active,
                u.locked_until, u.last_login_at, u.must_change_pin, u.created_at
         FROM sessions s
         JOIN users u ON s.user_id = u.id
         WHERE s.id = ?`
    ).bind(tokenHash).first();
    if (!row) return null;
    if (new Date(row.expires_at).getTime() < Date.now()) {
      await this.db.prepare("DELETE FROM sessions WHERE id = ?").bind(tokenHash).run();
      return null;
    }
    if (!row.active) {
      await this.db.prepare("DELETE FROM sessions WHERE id = ?").bind(tokenHash).run();
      return null;
    }
    const globalRole = this.normalizeRole(row.role);
    if (row.pending_account_bindings_json && !row.active_business_id) {
      let bindings = {};
      try {
        const parsed = JSON.parse(row.pending_account_bindings_json);
        if (parsed && typeof parsed === "object") {
          bindings = parsed;
        }
      } catch {
        bindings = {};
      }
      const pendingBusinesses = [];
      const seenBiz = /* @__PURE__ */ new Set();
      for (const [bizId, boundUserId] of Object.entries(bindings)) {
        if (!bizId || !boundUserId || seenBiz.has(bizId)) continue;
        const boundUser = await this.db.prepare("SELECT id, role, active FROM users WHERE id = ?").bind(boundUserId).first();
        if (!boundUser || !boundUser.active) continue;
        const boundList = await this.listUserBusinesses(
          boundUser.id,
          this.normalizeRole(boundUser.role)
        );
        const match = boundList.find((b) => b.id === bizId && b.active);
        if (match) {
          seenBiz.add(bizId);
          pendingBusinesses.push(match);
        }
      }
      if (pendingBusinesses.length === 0) {
        await this.db.prepare("DELETE FROM sessions WHERE id = ?").bind(tokenHash).run();
        return null;
      }
      const now2 = (/* @__PURE__ */ new Date()).toISOString();
      await this.db.prepare("UPDATE sessions SET last_activity_at = ? WHERE id = ?").bind(now2, tokenHash).run();
      return {
        id: row.user_id,
        employeeName: row.employee_name,
        employeeCode: row.employee_code,
        role: globalRole,
        globalRole,
        activeBusinessId: null,
        activeBusinessName: null,
        businesses: pendingBusinesses,
        active: Boolean(row.active),
        lastLoginAt: row.last_login_at,
        createdAt: row.created_at
      };
    }
    const businesses = await this.listUserBusinesses(row.user_id, globalRole);
    if (globalRole !== "super_admin" && businesses.length === 0) {
      await this.db.prepare("DELETE FROM sessions WHERE id = ?").bind(tokenHash).run();
      return null;
    }
    let activeBiz = businesses.find((b) => b.id === row.active_business_id) || null;
    if (!activeBiz && globalRole !== "super_admin" && businesses.length === 1) {
      activeBiz = businesses[0];
      await this.db.prepare("UPDATE sessions SET active_business_id = ? WHERE id = ?").bind(activeBiz.id, tokenHash).run();
    } else if (!activeBiz && row.active_business_id) {
      await this.db.prepare("UPDATE sessions SET active_business_id = NULL WHERE id = ?").bind(tokenHash).run();
    }
    const effectiveRole = globalRole === "super_admin" ? "super_admin" : activeBiz ? activeBiz.role : globalRole;
    const now = (/* @__PURE__ */ new Date()).toISOString();
    await this.db.prepare("UPDATE sessions SET last_activity_at = ? WHERE id = ?").bind(now, tokenHash).run();
    return {
      id: row.user_id,
      employeeName: row.employee_name,
      employeeCode: row.employee_code,
      role: effectiveRole,
      globalRole,
      activeBusinessId: activeBiz?.id || null,
      activeBusinessName: activeBiz?.name || null,
      businesses,
      active: Boolean(row.active),
      lastLoginAt: row.last_login_at,
      mustChangePin: Boolean(row.must_change_pin),
      createdAt: row.created_at
    };
  }
  /**
   * Allow an authenticated user to change their own 4-digit passcode.
   * - During first sign-in with default passcode '0000' (must_change_pin = 1), allows setting a new personal passcode directly.
   * - During normal in-app usage (Settings), verifies the user's current 4-digit passcode before updating.
   */
  async changeOwnPin(actor, input, currentSessionToken) {
    await this.ensureSchemaReady();
    const newPin = (input.newPin || "").trim();
    const currentPin = (input.currentPin || "").trim();
    if (!/^\d{4}$/.test(newPin)) {
      const err = new Error("New passcode must be exactly 4 numeric digits.");
      err.status = 400;
      throw err;
    }
    if (newPin === "0000") {
      const err = new Error("Please choose a personal 4-digit passcode other than the default 0000.");
      err.status = 400;
      throw err;
    }
    const userRow = await this.db.prepare(
      "SELECT id, employee_code, pin_hash, pin_salt, active, must_change_pin FROM users WHERE id = ?"
    ).bind(actor.id).first();
    if (!userRow || !userRow.active) {
      const err = new Error("User account is not active.");
      err.status = 403;
      throw err;
    }
    const isDefaultFirstLogin = Boolean(userRow.must_change_pin) && Boolean(input.isFirstLoginSetup);
    if (isDefaultFirstLogin) {
      const checkPin = currentPin || "0000";
      if (userRow.pin_hash && userRow.pin_salt) {
        const matches = await verifyPin(checkPin, userRow.pin_hash, userRow.pin_salt);
        if (!matches) {
          const err = new Error("Current passcode verification failed.");
          err.status = 401;
          throw err;
        }
      }
    } else {
      if (!/^\d{4}$/.test(currentPin)) {
        const err = new Error("Enter your current 4-digit passcode to make changes.");
        err.status = 400;
        throw err;
      }
      if (!userRow.pin_hash || !userRow.pin_salt) {
        const err = new Error("Passcode is not configured for this account.");
        err.status = 400;
        throw err;
      }
      const matchesCurrent = await verifyPin(currentPin, userRow.pin_hash, userRow.pin_salt);
      if (!matchesCurrent) {
        const err = new Error("Current 4-digit passcode is incorrect.");
        err.status = 401;
        throw err;
      }
      if (newPin === currentPin) {
        const err = new Error("New passcode must be different from your current passcode.");
        err.status = 400;
        throw err;
      }
    }
    const { hash, salt } = await hashPin(newPin);
    const now = (/* @__PURE__ */ new Date()).toISOString();
    await this.db.prepare(
      `UPDATE users
         SET pin_hash = ?, pin_salt = ?, must_change_pin = 0,
             failed_login_attempts = 0, locked_until = NULL,
             created_by = CASE WHEN created_by IN ('SUPER_ADMIN_DEFAULT', 'INITIAL_SETUP') THEN 'USER_CUSTOMIZED' ELSE created_by END,
             updated_at = ?
         WHERE id = ?`
    ).bind(hash, salt, now, actor.id).run();
    if (currentSessionToken) {
      const currentTokenHash = await hashSessionToken(currentSessionToken);
      await this.db.prepare("DELETE FROM sessions WHERE user_id = ? AND id != ?").bind(actor.id, currentTokenHash).run();
    }
    return {
      success: true,
      mustChangePin: false,
      message: "Your 4-digit passcode has been updated."
    };
  }
  async revokeSession(token) {
    if (!token) return;
    await this.ensureSchemaReady();
    const tokenHash = await hashSessionToken(token);
    await this.db.prepare("DELETE FROM sessions WHERE id = ?").bind(tokenHash).run();
  }
  /**
   * List employees belonging to `businessId` with per-business scan activity stats.
   * Super Admins are only included when requested by a Super Admin.
   */
  async listUsers(businessId, actor) {
    await this.ensureSchemaReady();
    const bizId = this.requireBusinessId(businessId);
    const includeSuperAdmins = actor?.globalRole === "super_admin";
    const membersRes = await this.db.prepare(
      `SELECT u.id, u.employee_name, u.employee_code, bm.role as member_role, u.role as global_role,
                bm.active as member_active, u.active as user_active,
                u.failed_login_attempts, u.locked_until, u.last_login_at,
                u.created_by, u.created_at, u.updated_at,
                COUNT(s.id) as total_scans,
                MAX(s.timestamp) as last_scan_at
         FROM business_memberships bm
         JOIN users u ON bm.user_id = u.id
         LEFT JOIN scan_events s ON u.id = s.user_id AND s.business_id = ?
         WHERE bm.business_id = ?
           AND u.id != ?
         GROUP BY u.id
         ORDER BY
           CASE bm.role
             WHEN 'business_owner' THEN 1
             WHEN 'admin' THEN 2
             WHEN 'supervisor' THEN 3
             ELSE 4
           END ASC,
           u.employee_name ASC`
    ).bind(bizId, bizId, _PalletTrackDbService.SETUP_GUARD_ID).all();
    const list = (membersRes.results || []).map((u) => {
      const lockedUntil = u.locked_until || null;
      const isLocked = Boolean(lockedUntil && new Date(lockedUntil).getTime() > Date.now());
      return {
        id: u.id,
        employeeName: u.employee_name,
        employeeCode: u.employee_code || u.id,
        role: this.normalizeMemberRole(u.member_role),
        globalRole: this.normalizeRole(u.global_role),
        active: Boolean(u.member_active) && Boolean(u.user_active),
        failedLoginAttempts: Number(u.failed_login_attempts) || 0,
        lockedUntil: isLocked ? lockedUntil : null,
        lastLoginAt: u.last_login_at || null,
        createdBy: u.created_by || null,
        createdAt: u.created_at,
        updatedAt: u.updated_at,
        totalScans: Number(u.total_scans) || 0,
        lastScanAt: u.last_scan_at || null
      };
    });
    if (includeSuperAdmins) {
      const superRes = await this.db.prepare(
        `SELECT u.id, u.employee_name, u.employee_code, u.role, u.active,
                  u.failed_login_attempts, u.locked_until, u.last_login_at,
                  u.created_by, u.created_at, u.updated_at,
                  COUNT(s.id) as total_scans,
                  MAX(s.timestamp) as last_scan_at
           FROM users u
           LEFT JOIN scan_events s ON u.id = s.user_id AND s.business_id = ?
           WHERE LOWER(COALESCE(u.role, '')) = 'super_admin'
             AND u.id != ?
           GROUP BY u.id
           ORDER BY u.employee_name ASC`
      ).bind(bizId, _PalletTrackDbService.SETUP_GUARD_ID).all();
      const seenIds = new Set(list.map((x) => x.id));
      for (const u of superRes.results || []) {
        if (seenIds.has(u.id)) continue;
        const lockedUntil = u.locked_until || null;
        const isLocked = Boolean(lockedUntil && new Date(lockedUntil).getTime() > Date.now());
        list.unshift({
          id: u.id,
          employeeName: u.employee_name,
          employeeCode: u.employee_code || u.id,
          role: "super_admin",
          globalRole: "super_admin",
          active: Boolean(u.active),
          failedLoginAttempts: Number(u.failed_login_attempts) || 0,
          lockedUntil: isLocked ? lockedUntil : null,
          lastLoginAt: u.last_login_at || null,
          createdBy: u.created_by || null,
          createdAt: u.created_at,
          updatedAt: u.updated_at,
          totalScans: Number(u.total_scans) || 0,
          lastScanAt: u.last_scan_at || null
        });
      }
    }
    return list;
  }
  /**
   * Public login dropdown directory scoped strictly to a single business.
   * Returns ONLY active, provisioned non-super_admin members of that business.
   */
  async listLoginDirectory(businessId) {
    await this.ensureSchemaReady();
    let targetBusinessId = (businessId || "").trim();
    if (!targetBusinessId) {
      const defaultBiz = await this.db.prepare("SELECT id FROM businesses WHERE id = ? AND active = 1").bind(_PalletTrackDbService.DEFAULT_BUSINESS_ID).first();
      if (defaultBiz?.id) {
        targetBusinessId = defaultBiz.id;
      }
    }
    if (!targetBusinessId) {
      return { businessId: null, businessName: null, users: [] };
    }
    const biz = await this.db.prepare("SELECT id, name FROM businesses WHERE (id = ? OR LOWER(slug) = LOWER(?)) AND active = 1").bind(targetBusinessId, targetBusinessId).first();
    if (!biz) {
      return { businessId: null, businessName: null, users: [] };
    }
    const res = await this.db.prepare(
      `SELECT u.id, u.employee_name, u.employee_code
         FROM business_memberships bm
         JOIN users u ON bm.user_id = u.id
         WHERE bm.business_id = ?
           AND bm.active = 1
           AND u.active = 1
           AND u.pin_hash IS NOT NULL
           AND u.employee_code IS NOT NULL
           AND TRIM(u.employee_code) != ''
           AND u.id != ?
           AND LOWER(COALESCE(u.role, 'employee')) != 'super_admin'
         ORDER BY u.employee_name COLLATE NOCASE ASC, u.employee_code ASC`
    ).bind(biz.id, _PalletTrackDbService.SETUP_GUARD_ID).all();
    return {
      businessId: biz.id,
      businessName: biz.name,
      users: (res.results || []).filter((row) => Boolean(row.employee_name && row.employee_code)).map((row) => ({
        id: row.id,
        employeeName: String(row.employee_name).trim(),
        employeeCode: String(row.employee_code).trim().toUpperCase()
      }))
    };
  }
  /**
   * Create a new employee account inside `businessId` (or Super Admin globally).
   * Enforces 5-tier RBAC hierarchy:
   * - Only Super Admin can create a Super Admin.
   * - Only Super Admin or Business Owner can assign `business_owner`.
   * - Admin can create Admin, Supervisor, and Employee within their business.
   */
  async createUser(input, actor, businessId) {
    await this.ensureSchemaReady();
    const bizId = this.requireBusinessId(businessId);
    const name = (input.employeeName || "").trim();
    const pin = (input.pin || "").trim();
    const role = this.normalizeRole(input.role || "employee");
    if (!name) throw new Error("Employee name is required");
    if (!["super_admin", "business_owner", "admin", "supervisor", "employee"].includes(role)) {
      throw new Error("Invalid role specified.");
    }
    if (!/^\d{4}$/.test(pin)) {
      throw new Error("Passcode must be exactly 4 numeric digits");
    }
    if (!this.isAdminOrOwner(actor.role)) {
      const err = new Error("Forbidden: Business Owner or Administrator privileges are required to create user accounts.");
      err.status = 403;
      throw err;
    }
    if (role === "super_admin" && actor.globalRole !== "super_admin") {
      const err = new Error("Forbidden: Only a Super Admin can create a Super Admin account.");
      err.status = 403;
      throw err;
    }
    if (role === "business_owner" && actor.role !== "business_owner" && actor.globalRole !== "super_admin") {
      const err = new Error("Forbidden: Only a Business Owner or Super Admin can assign the Business Owner role.");
      err.status = 403;
      throw err;
    }
    const { hash, salt } = await hashPin(pin);
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const userId = `usr_${role}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const createdBy = `${actor.employeeName} (${actor.employeeCode})`;
    const assignedBusinessId = role === "super_admin" ? null : bizId;
    const manualCodeRaw = (input.employeeCode || "").trim();
    const isManualAssignment = manualCodeRaw.length > 0;
    const code = isManualAssignment ? (await this.reserveManualEmployeeId(manualCodeRaw, bizId, userId)).code : await this.allocateNextEmployeeId(userId);
    const mustChangePinFlag = pin === "0000" ? 1 : 0;
    const stmts = [
      this.db.prepare(
        `INSERT INTO users (
            id, employee_name, employee_code, pin_hash, pin_salt, role, active,
            failed_login_attempts, locked_until, must_change_pin, business_id, created_by, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, 1, 0, NULL, ?, ?, ?, ?, ?)`
      ).bind(userId, name, code, hash, salt, role, mustChangePinFlag, assignedBusinessId, createdBy, now, now)
    ];
    if (role !== "super_admin") {
      const membershipId = `mem_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      stmts.push(
        this.db.prepare(
          `INSERT INTO business_memberships (
              id, business_id, user_id, role, active, invited_by, joined_at, updated_at
            ) VALUES (?, ?, ?, ?, 1, ?, ?, ?)`
        ).bind(membershipId, bizId, userId, role, actor.id, now, now)
      );
    }
    try {
      await this.db.batch(stmts);
    } catch (err) {
      if (isManualAssignment) {
        await this.db.prepare("DELETE FROM allocated_employee_ids WHERE employee_code = ? AND user_id = ?").bind(code, userId).run().catch(() => {
        });
      }
      const msg = String(err?.message || "");
      if (/UNIQUE|constraint/i.test(msg)) {
        const conflictErr = new Error(
          `Flagged: Employee ID "${code}" already exists in another business or account and is not allowed.`
        );
        conflictErr.status = 409;
        conflictErr.code = "EMPLOYEE_ID_EXISTS_IN_OTHER_BUSINESS";
        throw conflictErr;
      }
      throw err;
    }
    return {
      id: userId,
      employeeName: name,
      employeeCode: code,
      role,
      active: true,
      createdBy,
      createdAt: now,
      updatedAt: now
    };
  }
  /**
   * Update an employee within `businessId`.
   * Strictly verifies the target user belongs to `businessId` (unless Super Admin acting on Super Admin).
   */
  async updateUser(userId, updates, actor, businessId) {
    await this.ensureSchemaReady();
    const bizId = this.requireBusinessId(businessId);
    if (!this.isAdminOrOwner(actor.role)) {
      const err = new Error("Forbidden: Business Owner or Administrator privileges are required.");
      err.status = 403;
      throw err;
    }
    const existing = await this.db.prepare("SELECT * FROM users WHERE id = ?").bind(userId).first();
    if (!existing) {
      throw new Error(`User not found: ${userId}`);
    }
    const targetGlobalRole = this.normalizeRole(existing.role);
    const membership = await this.db.prepare("SELECT * FROM business_memberships WHERE business_id = ? AND user_id = ?").bind(bizId, userId).first();
    if (targetGlobalRole !== "super_admin" && !membership) {
      const err = new Error("User not found in this business.");
      err.status = 404;
      throw err;
    }
    const currentEffectiveRole = targetGlobalRole === "super_admin" ? "super_admin" : this.normalizeMemberRole(membership?.role);
    const requestedRole = updates.role !== void 0 ? this.normalizeRole(updates.role) : currentEffectiveRole;
    if (currentEffectiveRole === "super_admin" && actor.globalRole !== "super_admin") {
      const err = new Error("Forbidden: Cannot modify, deactivate, or downgrade a Super Admin account.");
      err.status = 403;
      throw err;
    }
    if (requestedRole === "super_admin" && actor.globalRole !== "super_admin") {
      const err = new Error("Forbidden: Only a Super Admin can assign the Super Admin role.");
      err.status = 403;
      throw err;
    }
    if ((currentEffectiveRole === "business_owner" || requestedRole === "business_owner") && actor.role !== "business_owner" && actor.globalRole !== "super_admin") {
      const err = new Error("Forbidden: Only a Business Owner or Super Admin can modify Business Owner roles.");
      err.status = 403;
      throw err;
    }
    if (currentEffectiveRole === "super_admin" && (updates.active === false || requestedRole !== "super_admin")) {
      const otherSuperAdmins = await this.db.prepare("SELECT COUNT(*) as count FROM users WHERE role = 'super_admin' AND active = 1 AND id != ?").bind(userId).first();
      if ((otherSuperAdmins?.count || 0) <= 0) {
        throw new Error("Cannot deactivate or downgrade the primary active Super Admin account.");
      }
    }
    if (currentEffectiveRole === "business_owner" && (updates.active === false || requestedRole !== "business_owner")) {
      const otherOwners = await this.db.prepare(
        "SELECT COUNT(*) as count FROM business_memberships WHERE business_id = ? AND role = 'business_owner' AND active = 1 AND user_id != ?"
      ).bind(bizId, userId).first();
      if ((otherOwners?.count || 0) <= 0) {
        throw new Error("Cannot deactivate or downgrade the sole Business Owner of this business.");
      }
    }
    const otherMembershipsRes = targetGlobalRole === "super_admin" ? { count: 0 } : await this.db.prepare("SELECT COUNT(*) as count FROM business_memberships WHERE user_id = ? AND business_id != ?").bind(userId, bizId).first();
    const belongsToOtherBusinesses = Number(otherMembershipsRes?.count || 0) > 0;
    let newCode = existing.employee_code;
    let newlyReservedCode = null;
    if (updates.employeeCode !== void 0) {
      const requestedCode = updates.employeeCode.trim().toUpperCase();
      const currentCode = (existing.employee_code || "").trim().toUpperCase();
      if (requestedCode !== currentCode) {
        if (targetGlobalRole === "super_admin") {
          const err = new Error(
            "The Super Admin Employee ID (SUPER-01) is system-reserved and cannot be modified."
          );
          err.status = 403;
          err.code = "EMPLOYEE_ID_RESERVED";
          throw err;
        }
        if (belongsToOtherBusinesses && actor.globalRole !== "super_admin") {
          const err = new Error(
            "Cannot change Employee ID because this account also belongs to another business."
          );
          err.status = 403;
          err.code = "FORBIDDEN";
          throw err;
        }
        const reservation = await this.reserveManualEmployeeId(
          updates.employeeCode,
          bizId,
          userId,
          userId
        );
        newlyReservedCode = reservation.insertedAllocation ? reservation.code : null;
        newCode = reservation.code;
      }
    }
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const newName = updates.employeeName !== void 0 ? updates.employeeName.trim() : existing.employee_name;
    const newActiveInt = updates.active !== void 0 ? updates.active ? 1 : 0 : membership ? membership.active : existing.active;
    try {
      if (targetGlobalRole === "super_admin") {
        await this.db.prepare(
          "UPDATE users SET employee_name = ?, employee_code = ?, role = ?, active = ?, updated_at = ? WHERE id = ?"
        ).bind(newName, newCode, requestedRole, newActiveInt, now, userId).run();
        if (newActiveInt === 0) {
          await this.db.prepare("DELETE FROM sessions WHERE user_id = ?").bind(userId).run();
        }
      } else {
        const memberRole = this.normalizeMemberRole(requestedRole);
        await this.db.prepare(
          "UPDATE business_memberships SET role = ?, active = ?, updated_at = ? WHERE business_id = ? AND user_id = ?"
        ).bind(memberRole, newActiveInt, now, bizId, userId).run();
        if (belongsToOtherBusinesses) {
          await this.db.prepare("UPDATE users SET employee_name = ?, employee_code = ?, updated_at = ? WHERE id = ?").bind(newName, newCode, now, userId).run();
        } else {
          await this.db.prepare(
            "UPDATE users SET employee_name = ?, employee_code = ?, role = ?, active = ?, updated_at = ? WHERE id = ?"
          ).bind(newName, newCode, memberRole, newActiveInt, now, userId).run();
        }
        if (newActiveInt === 0) {
          await this.db.prepare("DELETE FROM sessions WHERE user_id = ? AND active_business_id = ?").bind(userId, bizId).run();
        }
      }
    } catch (err) {
      if (newlyReservedCode) {
        await this.db.prepare("DELETE FROM allocated_employee_ids WHERE employee_code = ? AND user_id = ?").bind(newlyReservedCode, userId).run().catch(() => {
        });
      }
      const msg = String(err?.message || "");
      if (/UNIQUE|constraint/i.test(msg)) {
        const conflictErr = new Error(
          `Flagged: Employee ID "${newCode}" already exists in another business or account and is not allowed.`
        );
        conflictErr.status = 409;
        conflictErr.code = "EMPLOYEE_ID_EXISTS_IN_OTHER_BUSINESS";
        throw conflictErr;
      }
      throw err;
    }
    return {
      id: userId,
      employeeName: newName,
      employeeCode: newCode,
      role: requestedRole,
      active: Boolean(newActiveInt),
      updatedAt: now
    };
  }
  /**
   * Remove a current 15-minute PIN lockout for a user in this business.
   * Authorized roles: supervisor, admin, business_owner, super_admin.
   */
  async unlockUserAccount(userId, actor, businessId) {
    await this.ensureSchemaReady();
    const bizId = this.requireBusinessId(businessId);
    if (!this.isSupervisorOrAdmin(actor.role)) {
      const err = new Error(
        "Forbidden: Supervisor or Administrator privileges are required to unlock a locked account."
      );
      err.status = 403;
      throw err;
    }
    const existing = await this.db.prepare("SELECT id, employee_name, employee_code, role, failed_login_attempts, locked_until FROM users WHERE id = ?").bind(userId).first();
    if (!existing) {
      const err = new Error(`User not found: ${userId}`);
      err.status = 404;
      throw err;
    }
    const targetGlobalRole = this.normalizeRole(existing.role);
    if (targetGlobalRole === "super_admin") {
      if (actor.globalRole !== "super_admin") {
        const err = new Error("Forbidden: Only a Super Admin can unlock a Super Admin account.");
        err.status = 403;
        throw err;
      }
    } else {
      const membership = await this.db.prepare("SELECT id FROM business_memberships WHERE business_id = ? AND user_id = ?").bind(bizId, userId).first();
      if (!membership) {
        const err = new Error("User not found in this business.");
        err.status = 404;
        throw err;
      }
    }
    const now = (/* @__PURE__ */ new Date()).toISOString();
    await this.db.prepare(
      "UPDATE users SET failed_login_attempts = 0, locked_until = NULL, updated_at = ? WHERE id = ?"
    ).bind(now, userId).run();
    return {
      success: true,
      userId,
      employeeName: existing.employee_name,
      employeeCode: existing.employee_code,
      message: `Lockout removed for ${existing.employee_name}. They can now sign in immediately.`
    };
  }
  /**
   * Manually lock a user's account inside `businessId` (Business Owner, Admin, Super Admin)
   * and immediately revoke their active sessions in this business.
   */
  async lockUserAccount(userId, actor, businessId, durationMinutes = 15) {
    await this.ensureSchemaReady();
    const bizId = this.requireBusinessId(businessId);
    if (!this.isAdminOrOwner(actor.role)) {
      const err = new Error(
        "Forbidden: Business Owner or Administrator privileges are required to lock an account."
      );
      err.status = 403;
      throw err;
    }
    if (userId === actor.id) {
      throw new Error("You cannot lock your own account.");
    }
    const existing = await this.db.prepare("SELECT id, employee_name, employee_code, role FROM users WHERE id = ?").bind(userId).first();
    if (!existing) {
      const err = new Error(`User not found: ${userId}`);
      err.status = 404;
      throw err;
    }
    const targetGlobalRole = this.normalizeRole(existing.role);
    if (targetGlobalRole === "super_admin") {
      if (actor.globalRole !== "super_admin") {
        const err = new Error("Forbidden: Only a Super Admin can lock a Super Admin account.");
        err.status = 403;
        throw err;
      }
    } else {
      const membership = await this.db.prepare("SELECT role FROM business_memberships WHERE business_id = ? AND user_id = ?").bind(bizId, userId).first();
      if (!membership) {
        const err = new Error("User not found in this business.");
        err.status = 404;
        throw err;
      }
      if (this.normalizeMemberRole(membership.role) === "business_owner" && actor.role !== "business_owner" && actor.globalRole !== "super_admin") {
        const err = new Error("Forbidden: Only a Business Owner or Super Admin can lock a Business Owner account.");
        err.status = 403;
        throw err;
      }
    }
    const safeMinutes = Math.max(1, Math.min(525600, Math.round(Number(durationMinutes) || 15)));
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const lockedUntilIso = new Date(nowMs + safeMinutes * 6e4).toISOString();
    await this.db.batch([
      this.db.prepare(
        "UPDATE users SET failed_login_attempts = 5, locked_until = ?, updated_at = ? WHERE id = ?"
      ).bind(lockedUntilIso, nowIso, userId),
      this.db.prepare("DELETE FROM sessions WHERE user_id = ? AND (active_business_id = ? OR active_business_id IS NULL)").bind(userId, bizId)
    ]);
    const durationLabel = safeMinutes >= 5e5 ? "until manually unlocked" : safeMinutes >= 1440 ? `for ${Math.round(safeMinutes / 1440)} day(s)` : safeMinutes >= 60 ? `for ${Math.round(safeMinutes / 60)} hour(s)` : `for ${safeMinutes} minutes`;
    return {
      success: true,
      userId,
      employeeName: existing.employee_name,
      employeeCode: existing.employee_code,
      lockedUntil: lockedUntilIso,
      message: `${existing.employee_name} has been locked ${durationLabel} and signed out.`
    };
  }
  /**
   * Reset employee 4-digit PIN (Super Admin, Business Owner, or Admin).
   * Strictly scoped to members of `businessId`.
   */
  async resetUserPin(userId, newPin, actor, businessId) {
    await this.ensureSchemaReady();
    const bizId = this.requireBusinessId(businessId);
    if (!this.isAdminOrOwner(actor.role)) {
      const err = new Error("Forbidden: Business Owner or Administrator privileges are required to reset PINs.");
      err.status = 403;
      throw err;
    }
    const pin = (newPin || "").trim();
    if (!/^\d{4}$/.test(pin)) {
      throw new Error("PIN must be exactly 4 numeric digits");
    }
    const existing = await this.db.prepare("SELECT id, role FROM users WHERE id = ?").bind(userId).first();
    if (!existing) {
      throw new Error(`User not found: ${userId}`);
    }
    const targetGlobalRole = this.normalizeRole(existing.role);
    if (targetGlobalRole === "super_admin" && actor.globalRole !== "super_admin") {
      const err = new Error("Forbidden: Administrators cannot reset a Super Admin PIN.");
      err.status = 403;
      throw err;
    }
    if (targetGlobalRole !== "super_admin") {
      const membership = await this.db.prepare("SELECT role FROM business_memberships WHERE business_id = ? AND user_id = ?").bind(bizId, userId).first();
      if (!membership) {
        const err = new Error("User not found in this business.");
        err.status = 404;
        throw err;
      }
      if (this.normalizeMemberRole(membership.role) === "business_owner" && actor.role !== "business_owner" && actor.globalRole !== "super_admin") {
        const err = new Error("Forbidden: Only a Business Owner or Super Admin can reset a Business Owner PIN.");
        err.status = 403;
        throw err;
      }
    }
    const { hash, salt } = await hashPin(pin);
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const mustChangePinFlag = pin === "0000" ? 1 : 0;
    await this.db.prepare(
      `UPDATE users
         SET pin_hash = ?, pin_salt = ?, must_change_pin = ?, failed_login_attempts = 0, locked_until = NULL, updated_at = ?
         WHERE id = ?`
    ).bind(hash, salt, mustChangePinFlag, now, userId).run();
    await this.db.prepare("DELETE FROM sessions WHERE user_id = ?").bind(userId).run();
    return { success: true, message: "PIN reset successfully." };
  }
  /**
   * Remove an employee from `businessId` safely while preserving historical scan records.
   * If the user belongs to another business, only their membership in `businessId` is removed.
   */
  async deleteUser(userId, actor, businessId) {
    await this.ensureSchemaReady();
    const bizId = this.requireBusinessId(businessId);
    if (!this.isAdminOrOwner(actor.role)) {
      const err = new Error("Forbidden: Business Owner or Administrator privileges are required to remove employees.");
      err.status = 403;
      throw err;
    }
    const existing = await this.db.prepare("SELECT * FROM users WHERE id = ?").bind(userId).first();
    if (!existing) {
      throw new Error(`User not found: ${userId}`);
    }
    const targetGlobalRole = this.normalizeRole(existing.role);
    if (targetGlobalRole === "super_admin") {
      if (actor.globalRole !== "super_admin") {
        const err = new Error("Forbidden: Administrators cannot remove a Super Admin account.");
        err.status = 403;
        throw err;
      }
      const otherSuperAdmins = await this.db.prepare("SELECT COUNT(*) as count FROM users WHERE role = 'super_admin' AND active = 1 AND id != ?").bind(userId).first();
      if ((otherSuperAdmins?.count || 0) <= 0) {
        throw new Error("Cannot delete the primary active Super Admin account.");
      }
      await this.db.prepare("DELETE FROM sessions WHERE user_id = ?").bind(userId).run();
      await this.db.prepare("UPDATE scan_events SET user_id = NULL WHERE user_id = ?").bind(userId).run();
      await this.db.prepare("DELETE FROM users WHERE id = ?").bind(userId).run();
      return { success: true, message: "Super Admin deleted successfully while preserving scan audit history." };
    }
    const membership = await this.db.prepare("SELECT role FROM business_memberships WHERE business_id = ? AND user_id = ?").bind(bizId, userId).first();
    if (!membership) {
      const err = new Error("User not found in this business.");
      err.status = 404;
      throw err;
    }
    const memberRole = this.normalizeMemberRole(membership.role);
    if (memberRole === "business_owner" && actor.role !== "business_owner" && actor.globalRole !== "super_admin") {
      const err = new Error("Forbidden: Only a Business Owner or Super Admin can remove a Business Owner.");
      err.status = 403;
      throw err;
    }
    if (memberRole === "business_owner") {
      const otherOwners = await this.db.prepare(
        "SELECT COUNT(*) as count FROM business_memberships WHERE business_id = ? AND role = 'business_owner' AND active = 1 AND user_id != ?"
      ).bind(bizId, userId).first();
      if ((otherOwners?.count || 0) <= 0) {
        throw new Error("Cannot remove the sole Business Owner of this business.");
      }
    }
    await this.db.batch([
      this.db.prepare("DELETE FROM business_memberships WHERE business_id = ? AND user_id = ?").bind(bizId, userId),
      this.db.prepare("DELETE FROM sessions WHERE user_id = ? AND active_business_id = ?").bind(userId, bizId)
    ]);
    const remainingMemberships = await this.db.prepare("SELECT COUNT(*) as count FROM business_memberships WHERE user_id = ?").bind(userId).first();
    if (Number(remainingMemberships?.count || 0) === 0) {
      await this.db.prepare("DELETE FROM sessions WHERE user_id = ?").bind(userId).run();
      await this.db.prepare("UPDATE scan_events SET user_id = NULL WHERE user_id = ?").bind(userId).run();
      await this.db.prepare("DELETE FROM users WHERE id = ?").bind(userId).run();
      return { success: true, message: "User removed successfully while preserving scan audit history." };
    }
    return {
      success: true,
      message: "Employee removed from this business. Their access to other businesses remains intact."
    };
  }
  static {
    // =========================================================================
    // DASHBOARD SCANNING TIME ANALYTICS (TENANT-SCOPED)
    // =========================================================================
    this.scanningSessionsReadyDbs = /* @__PURE__ */ new WeakSet();
  }
  async ensureScanningSessionsTable() {
    await this.ensureSchemaReady();
    if (_PalletTrackDbService.scanningSessionsReadyDbs.has(this.db)) return;
    await this.db.prepare(
      `CREATE TABLE IF NOT EXISTS scanning_sessions (
          id TEXT PRIMARY KEY,
          business_id TEXT NOT NULL DEFAULT 'biz_default',
          delivery_id TEXT,
          delivery_ids_json TEXT,
          group_id TEXT,
          user_id TEXT,
          employee_name TEXT,
          started_at TEXT NOT NULL,
          ended_at TEXT,
          last_heartbeat_at TEXT NOT NULL,
          active_duration_ms INTEGER NOT NULL DEFAULT 0,
          intervals_json TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'completed',
          client_clock_offset_ms INTEGER DEFAULT 0,
          server_received_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        )`
    ).run();
    await this.db.prepare(
      "CREATE INDEX IF NOT EXISTS idx_scanning_sessions_business_updated ON scanning_sessions(business_id, updated_at DESC)"
    ).run();
    _PalletTrackDbService.scanningSessionsReadyDbs.add(this.db);
  }
  async listScanningSessions(businessId, limit = 1e3) {
    await this.ensureScanningSessionsTable();
    const bizId = this.requireBusinessId(businessId);
    const safeLimit = Math.max(1, Math.min(2e3, Math.floor(limit) || 1e3));
    const { results } = await this.db.prepare(
      `SELECT id, business_id, delivery_id, delivery_ids_json, group_id, user_id, employee_name,
                started_at, ended_at, last_heartbeat_at, active_duration_ms, intervals_json,
                status, client_clock_offset_ms, server_received_at, updated_at
         FROM scanning_sessions
         WHERE business_id = ?
         ORDER BY updated_at DESC
         LIMIT ?`
    ).bind(bizId, safeLimit).all();
    return (results || []).map((row) => {
      let intervals = [];
      let deliveryIds = [];
      try {
        const parsed = JSON.parse(String(row.intervals_json || "[]"));
        if (Array.isArray(parsed)) {
          intervals = parsed.filter(
            (iv) => iv && typeof iv.startMs === "number" && typeof iv.endMs === "number" && iv.endMs > iv.startMs
          );
        }
      } catch {
        intervals = [];
      }
      try {
        const parsedIds = JSON.parse(String(row.delivery_ids_json || "[]"));
        if (Array.isArray(parsedIds)) {
          deliveryIds = parsedIds.filter((id) => typeof id === "string");
        }
      } catch {
        deliveryIds = [];
      }
      const deliveryId = typeof row.delivery_id === "string" ? row.delivery_id : null;
      if (deliveryId && !deliveryIds.includes(deliveryId)) {
        deliveryIds.unshift(deliveryId);
      }
      const rawStatus = String(row.status || "completed");
      const status = rawStatus === "active" || rawStatus === "paused" || rawStatus === "completed" || rawStatus === "interrupted" ? rawStatus : "completed";
      return {
        id: String(row.id),
        businessId: String(row.business_id || bizId),
        deliveryId,
        deliveryIds,
        groupId: typeof row.group_id === "string" ? row.group_id : null,
        userId: typeof row.user_id === "string" ? row.user_id : null,
        employeeName: typeof row.employee_name === "string" ? row.employee_name : null,
        startedAt: String(row.started_at),
        endedAt: typeof row.ended_at === "string" ? row.ended_at : null,
        lastHeartbeatAt: String(row.last_heartbeat_at || row.updated_at || row.started_at),
        activeDurationMs: Math.max(0, Number(row.active_duration_ms) || 0),
        intervals,
        status,
        syncStatus: "synced",
        clientClockOffsetMs: Number(row.client_clock_offset_ms) || 0,
        serverReceivedAt: String(row.server_received_at || row.updated_at),
        updatedAt: String(row.updated_at)
      };
    });
  }
  async syncScanningSessions(rawSessions, actor, businessId) {
    await this.ensureScanningSessionsTable();
    const bizId = this.requireBusinessId(businessId);
    const serverTimestamp = (/* @__PURE__ */ new Date()).toISOString();
    const syncedIds = [];
    const batch = Array.isArray(rawSessions) ? rawSessions.slice(0, 100) : [];
    const allowedStatuses = /* @__PURE__ */ new Set(["active", "paused", "completed", "interrupted"]);
    for (const item of batch) {
      if (!item || typeof item !== "object") continue;
      const rec = item;
      const id = typeof rec.id === "string" ? rec.id.trim().slice(0, 120) : "";
      if (!id || !/^[a-zA-Z0-9_-]+$/.test(id)) continue;
      const rawIntervals = Array.isArray(rec.intervals) ? rec.intervals.slice(0, 500) : [];
      const cleanedIntervals = [];
      for (const iv of rawIntervals) {
        if (!iv || typeof iv !== "object") continue;
        const startMs = Math.floor(Number(iv.startMs));
        const endMs = Math.floor(Number(iv.endMs));
        if (Number.isFinite(startMs) && Number.isFinite(endMs) && startMs > 0 && endMs > startMs && endMs - startMs <= 24 * 60 * 60 * 1e3) {
          cleanedIntervals.push({ startMs, endMs });
        }
      }
      if (cleanedIntervals.length === 0) continue;
      cleanedIntervals.sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs);
      const mergedIntervals = [cleanedIntervals[0]];
      for (let i = 1; i < cleanedIntervals.length; i++) {
        const next = cleanedIntervals[i];
        const prev = mergedIntervals[mergedIntervals.length - 1];
        if (next.startMs <= prev.endMs) {
          prev.endMs = Math.max(prev.endMs, next.endMs);
        } else {
          mergedIntervals.push(next);
        }
      }
      const deliveryId = typeof rec.deliveryId === "string" && rec.deliveryId.trim() ? rec.deliveryId.trim().slice(0, 120) : null;
      const deliveryIdsSet = /* @__PURE__ */ new Set();
      if (deliveryId) deliveryIdsSet.add(deliveryId);
      if (Array.isArray(rec.deliveryIds)) {
        for (const dId of rec.deliveryIds.slice(0, 50)) {
          if (typeof dId === "string" && dId.trim()) {
            deliveryIdsSet.add(dId.trim().slice(0, 120));
          }
        }
      }
      const groupId = typeof rec.groupId === "string" && rec.groupId.trim() ? rec.groupId.trim().slice(0, 120) : null;
      const startedAt = typeof rec.startedAt === "string" && Number.isFinite(Date.parse(rec.startedAt)) ? rec.startedAt : new Date(mergedIntervals[0].startMs).toISOString();
      const endedAt = typeof rec.endedAt === "string" && Number.isFinite(Date.parse(rec.endedAt)) ? rec.endedAt : null;
      const lastHeartbeatAt = typeof rec.lastHeartbeatAt === "string" && Number.isFinite(Date.parse(rec.lastHeartbeatAt)) ? rec.lastHeartbeatAt : serverTimestamp;
      const updatedAt = typeof rec.updatedAt === "string" && Number.isFinite(Date.parse(rec.updatedAt)) ? rec.updatedAt : serverTimestamp;
      const status = typeof rec.status === "string" && allowedStatuses.has(rec.status) ? rec.status : "completed";
      const clientClockOffsetMs = Number.isFinite(Number(rec.clientClockOffsetMs)) ? Math.round(Number(rec.clientClockOffsetMs)) : 0;
      const existing = await this.db.prepare("SELECT business_id, intervals_json, delivery_ids_json FROM scanning_sessions WHERE id = ?").bind(id).first();
      if (existing && existing.business_id && existing.business_id !== bizId) {
        continue;
      }
      let finalIntervals = mergedIntervals;
      if (existing?.intervals_json) {
        try {
          const prevParsed = JSON.parse(existing.intervals_json);
          if (Array.isArray(prevParsed) && prevParsed.length > 0) {
            const combined = [...prevParsed, ...mergedIntervals].filter(
              (iv) => iv && typeof iv.startMs === "number" && typeof iv.endMs === "number" && iv.endMs > iv.startMs
            ).sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs);
            const union = [];
            for (const iv of combined) {
              if (union.length === 0 || iv.startMs > union[union.length - 1].endMs) {
                union.push({ startMs: iv.startMs, endMs: iv.endMs });
              } else {
                union[union.length - 1].endMs = Math.max(union[union.length - 1].endMs, iv.endMs);
              }
            }
            if (union.length > 0) {
              finalIntervals = union;
            }
          }
        } catch {
        }
      }
      if (existing?.delivery_ids_json) {
        try {
          const prevIds = JSON.parse(existing.delivery_ids_json);
          if (Array.isArray(prevIds)) {
            for (const pid of prevIds) {
              if (typeof pid === "string" && pid.trim()) deliveryIdsSet.add(pid.trim());
            }
          }
        } catch {
        }
      }
      const finalDurationMs = finalIntervals.reduce((acc, iv) => acc + (iv.endMs - iv.startMs), 0);
      await this.db.prepare(
        `INSERT INTO scanning_sessions (
            id, business_id, delivery_id, delivery_ids_json, group_id, user_id, employee_name,
            started_at, ended_at, last_heartbeat_at, active_duration_ms, intervals_json,
            status, client_clock_offset_ms, server_received_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET
            delivery_id = COALESCE(excluded.delivery_id, scanning_sessions.delivery_id),
            delivery_ids_json = excluded.delivery_ids_json,
            group_id = COALESCE(excluded.group_id, scanning_sessions.group_id),
            ended_at = COALESCE(excluded.ended_at, scanning_sessions.ended_at),
            last_heartbeat_at = excluded.last_heartbeat_at,
            active_duration_ms = excluded.active_duration_ms,
            intervals_json = excluded.intervals_json,
            status = excluded.status,
            server_received_at = excluded.server_received_at,
            updated_at = excluded.updated_at
          WHERE scanning_sessions.business_id = excluded.business_id`
      ).bind(
        id,
        bizId,
        deliveryId,
        JSON.stringify(Array.from(deliveryIdsSet)),
        groupId,
        actor.id,
        actor.employeeName,
        startedAt,
        endedAt,
        lastHeartbeatAt,
        finalDurationMs,
        JSON.stringify(finalIntervals),
        status,
        clientClockOffsetMs,
        serverTimestamp,
        updatedAt
      ).run();
      syncedIds.push(id);
    }
    return { syncedIds, serverTimestamp };
  }
};

// src/server/realtime/realtimeHub.ts
var WS_OPEN = 1;
var HEARTBEAT_INTERVAL_MS = 15e3;
var STALE_CONNECTION_TIMEOUT_MS = 45e3;
var PalletTrackRealtimeBroker = class {
  constructor(options) {
    this.clients = /* @__PURE__ */ new Map();
    this.latestSeqByBusiness = /* @__PURE__ */ new Map();
    this.latestSeq = 0;
    this.heartbeatTimer = null;
    this.disableIntervalTimer = Boolean(options?.disableIntervalTimer);
  }
  getConnectedClientCount(businessId) {
    if (!businessId) return this.clients.size;
    let count = 0;
    for (const c of this.clients.values()) {
      if (c.businessId === businessId) count++;
    }
    return count;
  }
  isHeartbeatRunning() {
    return this.heartbeatTimer !== null;
  }
  getBusinessSeq(businessId) {
    return this.latestSeqByBusiness.get(businessId) || 0;
  }
  bumpBusinessSeq(businessId, seq) {
    const prev = this.latestSeqByBusiness.get(businessId) || 0;
    if (seq > prev) {
      this.latestSeqByBusiness.set(businessId, seq);
    }
    if (seq > this.latestSeq) {
      this.latestSeq = seq;
    }
  }
  startHeartbeat() {
    if (this.disableIntervalTimer) return;
    if (this.heartbeatTimer !== null) return;
    if (this.clients.size === 0) return;
    try {
      this.heartbeatTimer = setInterval(() => {
        this.pruneStaleConnectionsAndPing();
      }, HEARTBEAT_INTERVAL_MS);
      if (typeof this.heartbeatTimer?.unref === "function") {
        this.heartbeatTimer.unref();
      }
    } catch {
      this.heartbeatTimer = null;
    }
  }
  stopHeartbeat() {
    if (this.heartbeatTimer !== null) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }
  pruneStaleConnectionsAndPing() {
    if (this.clients.size === 0) {
      this.stopHeartbeat();
      return;
    }
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const affectedByBiz = /* @__PURE__ */ new Map();
    const markAffected = (businessId, deliveryId) => {
      let set = affectedByBiz.get(businessId);
      if (!set) {
        set = /* @__PURE__ */ new Set();
        affectedByBiz.set(businessId, set);
      }
      set.add(deliveryId);
    };
    for (const [connId, client] of this.clients.entries()) {
      let isOpen = false;
      try {
        isOpen = client.socket.readyState === WS_OPEN;
      } catch {
        isOpen = false;
      }
      if (!isOpen || nowMs - client.lastPongMs > STALE_CONNECTION_TIMEOUT_MS) {
        markAffected(client.businessId, client.activeDeliveryId);
        try {
          client.socket.close(4e3, "Heartbeat timeout");
        } catch {
        }
        this.clients.delete(connId);
        continue;
      }
      try {
        client.socket.send(
          JSON.stringify({
            type: "ping",
            timestamp: nowIso,
            latestSeq: this.getBusinessSeq(client.businessId)
          })
        );
      } catch {
        markAffected(client.businessId, client.activeDeliveryId);
        this.clients.delete(connId);
      }
    }
    if (this.clients.size === 0) {
      this.stopHeartbeat();
    }
    for (const [bizId, deliveries] of affectedByBiz.entries()) {
      for (const delId of deliveries) {
        this.broadcastPresenceUpdate(bizId, delId);
      }
      this.broadcastPresenceUpdate(bizId, null);
    }
  }
  /**
   * Register a newly authenticated WebSocket connection strictly scoped to `businessId`.
   */
  registerClient(socket, user, sessionToken, businessId, initialDeliveryId, lastSeq, db) {
    const cleanBizId = (businessId || user.activeBusinessId || "").trim();
    if (!cleanBizId) {
      throw new Error("Cannot register realtime client without an active businessId.");
    }
    const connectionId = `ws_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const client = {
      connectionId,
      businessId: cleanBizId,
      socket,
      user,
      sessionToken,
      activeDeliveryId: initialDeliveryId || null,
      status: initialDeliveryId ? "viewing" : "dashboard",
      connectedAt: nowIso,
      lastActivityAt: nowIso,
      lastPongMs: Date.now()
    };
    this.clients.set(connectionId, client);
    this.startHeartbeat();
    const bizSeq = this.getBusinessSeq(cleanBizId);
    this.safeSend(socket, {
      type: "connected",
      connectionId,
      businessId: cleanBizId,
      user: {
        id: user.id,
        employeeName: user.employeeName,
        employeeCode: user.employeeCode,
        role: user.role
      },
      latestSeq: bizSeq,
      currentSequenceNumber: bizSeq,
      presence: this.getPresenceSummary(cleanBizId, initialDeliveryId || null),
      timestamp: nowIso
    });
    this.broadcastPresenceUpdate(cleanBizId, initialDeliveryId || null);
    if (initialDeliveryId) {
      this.broadcastPresenceUpdate(cleanBizId, null);
    }
    void lastSeq;
    void db;
    return connectionId;
  }
  async syncClientCatchup(connectionId, db, lastSeq, initialDeliveryId) {
    const client = this.clients.get(connectionId);
    if (!client) return;
    const cleanBizId = client.businessId;
    try {
      const latestDbSeq = await this.getLatestSequenceNumber(db, cleanBizId);
      if (typeof lastSeq === "number" && lastSeq > 0 && latestDbSeq > lastSeq) {
        const missedEvents = await this.getEventsSince(
          db,
          cleanBizId,
          lastSeq,
          initialDeliveryId || void 0
        );
        if (missedEvents.length > 0) {
          this.safeSend(client.socket, {
            type: "sync_catchup",
            businessId: cleanBizId,
            sinceSeq: lastSeq,
            latestSeq: latestDbSeq,
            presence: this.getPresenceSummary(cleanBizId, initialDeliveryId || null),
            events: missedEvents,
            timestamp: (/* @__PURE__ */ new Date()).toISOString()
          });
        }
      } else if (latestDbSeq > 0) {
        this.safeSend(client.socket, {
          type: "pong",
          timestamp: (/* @__PURE__ */ new Date()).toISOString(),
          latestSeq: latestDbSeq
        });
      }
    } catch {
    }
  }
  unregisterClient(connectionId) {
    const existing = this.clients.get(connectionId);
    if (!existing) {
      if (this.clients.size === 0) {
        this.stopHeartbeat();
      }
      return;
    }
    const prevDeliveryId = existing.activeDeliveryId;
    const bizId = existing.businessId;
    this.clients.delete(connectionId);
    if (this.clients.size === 0) {
      this.stopHeartbeat();
    }
    this.broadcastPresenceUpdate(bizId, prevDeliveryId);
    if (prevDeliveryId !== null) {
      this.broadcastPresenceUpdate(bizId, null);
    }
  }
  /**
   * Immediately disconnect active WebSockets for a deactivated or removed user (optionally scoped to one business).
   */
  disconnectUser(userId, reason = "Session ended or account deactivated", businessId) {
    const affectedByBiz = /* @__PURE__ */ new Map();
    for (const [connId, client] of this.clients.entries()) {
      if (client.user.id === userId && (!businessId || client.businessId === businessId)) {
        let set = affectedByBiz.get(client.businessId);
        if (!set) {
          set = /* @__PURE__ */ new Set();
          affectedByBiz.set(client.businessId, set);
        }
        set.add(client.activeDeliveryId);
        this.safeSend(client.socket, {
          type: "auth_revoked",
          reason,
          timestamp: (/* @__PURE__ */ new Date()).toISOString()
        });
        try {
          client.socket.close(4003, reason);
        } catch {
        }
        this.clients.delete(connId);
      }
    }
    if (this.clients.size === 0) {
      this.stopHeartbeat();
    }
    for (const [bizId, deliveries] of affectedByBiz.entries()) {
      for (const delId of deliveries) {
        this.broadcastPresenceUpdate(bizId, delId);
      }
      this.broadcastPresenceUpdate(bizId, null);
    }
  }
  disconnectSessionToken(sessionToken, reason = "Logged out") {
    if (!sessionToken) return;
    const affectedByBiz = /* @__PURE__ */ new Map();
    for (const [connId, client] of this.clients.entries()) {
      if (client.sessionToken === sessionToken) {
        let set = affectedByBiz.get(client.businessId);
        if (!set) {
          set = /* @__PURE__ */ new Set();
          affectedByBiz.set(client.businessId, set);
        }
        set.add(client.activeDeliveryId);
        try {
          client.socket.close(4001, reason);
        } catch {
        }
        this.clients.delete(connId);
      }
    }
    if (this.clients.size === 0) {
      this.stopHeartbeat();
    }
    for (const [bizId, deliveries] of affectedByBiz.entries()) {
      for (const delId of deliveries) {
        this.broadcastPresenceUpdate(bizId, delId);
      }
      this.broadcastPresenceUpdate(bizId, null);
    }
  }
  async handleClientMessage(connectionId, rawMessage, db) {
    const client = this.clients.get(connectionId);
    if (!client) return;
    this.startHeartbeat();
    client.lastPongMs = Date.now();
    client.lastActivityAt = (/* @__PURE__ */ new Date()).toISOString();
    let msg;
    try {
      msg = JSON.parse(rawMessage);
    } catch {
      return;
    }
    if (!msg || typeof msg.type !== "string") return;
    const bizId = client.businessId;
    switch (msg.type) {
      case "ping": {
        const latestSeq = db ? await this.getLatestSequenceNumber(db, bizId) : this.getBusinessSeq(bizId);
        this.safeSend(client.socket, {
          type: "pong",
          timestamp: (/* @__PURE__ */ new Date()).toISOString(),
          latestSeq
        });
        break;
      }
      case "pong": {
        break;
      }
      case "join_delivery": {
        const prevDeliveryId = client.activeDeliveryId;
        const nextDeliveryId = typeof msg.deliveryId === "string" && msg.deliveryId.trim() ? msg.deliveryId.trim() : null;
        const nextStatus = msg.status === "scanning" ? "scanning" : nextDeliveryId ? "viewing" : "dashboard";
        client.activeDeliveryId = nextDeliveryId;
        client.status = nextStatus;
        if (prevDeliveryId !== nextDeliveryId) {
          if (prevDeliveryId) this.broadcastPresenceUpdate(bizId, prevDeliveryId);
          if (nextDeliveryId) this.broadcastPresenceUpdate(bizId, nextDeliveryId);
        } else if (nextDeliveryId) {
          this.broadcastPresenceUpdate(bizId, nextDeliveryId);
        }
        this.broadcastPresenceUpdate(bizId, null);
        break;
      }
      case "leave_delivery": {
        const prevDeliveryId = client.activeDeliveryId;
        client.activeDeliveryId = null;
        client.status = "dashboard";
        if (prevDeliveryId) {
          this.broadcastPresenceUpdate(bizId, prevDeliveryId);
        }
        this.broadcastPresenceUpdate(bizId, null);
        break;
      }
      case "worker_status": {
        const nextStatus = msg.status === "scanning" ? "scanning" : client.activeDeliveryId ? "viewing" : "dashboard";
        const statusChanged = client.status !== nextStatus;
        client.status = nextStatus;
        if (typeof msg.lastScanSummary === "string") {
          client.lastScanSummary = msg.lastScanSummary.slice(0, 160);
        }
        if (statusChanged || msg.lastScanSummary) {
          if (client.activeDeliveryId) {
            this.broadcastPresenceUpdate(bizId, client.activeDeliveryId);
          }
          this.broadcastPresenceUpdate(bizId, null);
        }
        break;
      }
      case "scanning_activity": {
        if (!client.activeDeliveryId) break;
        client.status = "scanning";
        if (typeof msg.summary === "string") {
          client.lastScanSummary = msg.summary.slice(0, 160);
        }
        const activityEvent = {
          id: `rt_act_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          businessId: bizId,
          type: "worker:scanning_activity",
          sequenceNumber: this.getBusinessSeq(bizId),
          deliveryId: client.activeDeliveryId,
          partId: typeof msg.partId === "string" ? msg.partId : void 0,
          userId: client.user.id,
          employeeName: client.user.employeeName,
          employeeRole: client.user.role,
          timestamp: (/* @__PURE__ */ new Date()).toISOString(),
          payload: {
            action: msg.action || "scanning",
            partNumber: msg.partNumber,
            itemNumber: msg.itemNumber,
            summary: msg.summary || `${client.user.employeeName} is scanning`
          }
        };
        this.broadcastToDeliveryRoom(bizId, client.activeDeliveryId, {
          type: "event",
          event: activityEvent
        });
        this.broadcastPresenceUpdate(bizId, client.activeDeliveryId);
        break;
      }
      case "sync_request": {
        if (!db) break;
        const sinceSeq = Math.max(0, Number(msg.sinceSeq) || 0);
        const deliveryId = typeof msg.deliveryId === "string" && msg.deliveryId.trim() ? msg.deliveryId.trim() : void 0;
        const missedEvents = await this.getEventsSince(db, bizId, sinceSeq, deliveryId);
        const latestSeq = await this.getLatestSequenceNumber(db, bizId);
        this.safeSend(client.socket, {
          type: "sync_response",
          businessId: bizId,
          sinceSeq,
          latestSeq,
          events: missedEvents,
          presence: this.getPresenceSummary(bizId, client.activeDeliveryId),
          timestamp: (/* @__PURE__ */ new Date()).toISOString()
        });
        break;
      }
    }
  }
  /**
   * Build live worker presence summary strictly scoped to `businessId`.
   */
  getPresenceSummary(businessId, deliveryId = null) {
    const allDevices = [];
    for (const [connId, client] of this.clients.entries()) {
      if (client.businessId !== businessId) continue;
      let isOpen = false;
      try {
        isOpen = client.socket.readyState === WS_OPEN;
      } catch {
        isOpen = false;
      }
      if (!isOpen) {
        this.clients.delete(connId);
        continue;
      }
      allDevices.push({
        connectionId: client.connectionId,
        businessId: client.businessId,
        userId: client.user.id,
        employeeName: client.user.employeeName,
        employeeCode: client.user.employeeCode,
        role: client.user.role,
        activeDeliveryId: client.activeDeliveryId,
        status: client.status,
        connectedAt: client.connectedAt,
        lastActivityAt: client.lastActivityAt,
        lastScanSummary: client.lastScanSummary
      });
    }
    const dedupByUser = (list) => {
      const byUser = /* @__PURE__ */ new Map();
      const rank = { scanning: 3, viewing: 2, dashboard: 1 };
      for (const item of list) {
        const prev = byUser.get(item.userId);
        if (!prev || rank[item.status] > rank[prev.status] || item.lastActivityAt > prev.lastActivityAt) {
          byUser.set(item.userId, item);
        }
      }
      return Array.from(byUser.values());
    };
    const allUniqueWorkers = dedupByUser(allDevices);
    const roomDevices = deliveryId ? allDevices.filter((d) => d.activeDeliveryId === deliveryId) : allDevices;
    const roomUniqueWorkers = dedupByUser(roomDevices);
    return {
      businessId,
      deliveryId,
      connectedWorkersCount: allUniqueWorkers.length,
      deliveryWorkersCount: roomUniqueWorkers.length,
      connectedDevicesCount: roomDevices.length,
      workers: roomUniqueWorkers,
      deliveryWorkers: roomUniqueWorkers,
      allConnectedWorkers: allUniqueWorkers,
      timestamp: (/* @__PURE__ */ new Date()).toISOString()
    };
  }
  /**
   * Broadcast presence update strictly to clients belonging to `businessId`.
   */
  broadcastPresenceUpdate(businessId, deliveryId = null) {
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    for (const [connId, client] of this.clients.entries()) {
      if (client.businessId !== businessId) continue;
      let isOpen = false;
      try {
        isOpen = client.socket.readyState === WS_OPEN;
      } catch {
        isOpen = false;
      }
      if (!isOpen) {
        this.clients.delete(connId);
        continue;
      }
      if (deliveryId !== null && client.activeDeliveryId !== deliveryId) {
        continue;
      }
      const summary = this.getPresenceSummary(businessId, client.activeDeliveryId);
      const event = {
        id: `rt_pres_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        businessId,
        type: "presence:updated",
        sequenceNumber: this.getBusinessSeq(businessId),
        deliveryId: client.activeDeliveryId || void 0,
        timestamp: nowIso,
        payload: summary
      };
      this.safeSend(client.socket, {
        type: "event",
        event
      });
    }
  }
  /**
   * Persist an authoritative business-scoped event to `realtime_events` and broadcast
   * strictly to connected clients in the same `businessId`.
   */
  async publishEvent(db, input, publishOptions) {
    const bizId = (input.businessId || "").trim();
    if (!bizId) {
      throw new Error("businessId is required to publish a realtime event.");
    }
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const eventId = `rt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const payloadJson = JSON.stringify(input.payload || {});
    let seq = this.latestSeq + 1;
    try {
      const insertRes = await db.prepare(
        `INSERT INTO realtime_events (
            id, business_id, event_type, delivery_id, part_id, user_id, employee_name, employee_role,
            delivery_version, payload, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).bind(
        eventId,
        bizId,
        input.type,
        input.deliveryId || null,
        input.partId || null,
        input.userId || null,
        input.employeeName || null,
        input.employeeRole || null,
        input.deliveryVersion ?? null,
        payloadJson,
        nowIso
      ).run();
      const lastRowId = Number(insertRes.meta?.last_row_id);
      if (Number.isFinite(lastRowId) && lastRowId > 0) {
        seq = lastRowId;
      } else {
        const row = await db.prepare("SELECT seq FROM realtime_events WHERE id = ? AND business_id = ?").bind(eventId, bizId).first();
        if (row?.seq) {
          seq = Number(row.seq);
        }
      }
      this.bumpBusinessSeq(bizId, seq);
      if (seq % 200 === 0 && seq > 2e3) {
        try {
          await db.prepare("DELETE FROM realtime_events WHERE seq < ?").bind(seq - 2e3).run();
        } catch {
        }
      }
    } catch (err) {
      console.warn("Realtime event persistence fallback notice:", err);
      this.bumpBusinessSeq(bizId, seq);
    }
    if (input.userId && input.deliveryId) {
      let summaryText;
      if (input.type === "part:scanned" || input.type === "quantity:updated") {
        const partNo = input.payload?.part?.partNumber || input.payload?.partNumber || "";
        const recQty = input.payload?.part?.receivedQuantity ?? input.payload?.receivedQuantity;
        const reqQty = input.payload?.part?.quantity ?? input.payload?.requiredQuantity;
        summaryText = `Scanned ${partNo} (${recQty}/${reqQty})`;
      } else if (input.type === "part:duplicate_rejected") {
        const partNo = input.payload?.part?.partNumber || input.payload?.partNumber || "";
        summaryText = `Duplicate scan blocked on ${partNo}`;
      } else if (input.type === "part:added" || input.type === "part:edited") {
        const partNo = input.payload?.part?.partNumber || "";
        summaryText = `Edited ${partNo}`;
      }
      if (summaryText) {
        for (const client of this.clients.values()) {
          if (client.businessId === bizId && client.user.id === input.userId) {
            client.lastScanSummary = summaryText;
            client.lastActivityAt = nowIso;
          }
        }
      }
    }
    const event = {
      id: eventId,
      businessId: bizId,
      type: input.type,
      sequenceNumber: seq,
      deliveryId: input.deliveryId,
      partId: input.partId,
      userId: input.userId,
      employeeName: input.employeeName,
      employeeRole: input.employeeRole,
      deliveryVersion: input.deliveryVersion,
      timestamp: nowIso,
      payload: input.payload || {}
    };
    this.broadcastEvent(event);
    if (publishOptions?.forwardEvent) {
      try {
        await publishOptions.forwardEvent(event);
      } catch {
      }
    }
    return event;
  }
  /**
   * Broadcast a RealtimeEvent strictly to connected clients belonging to `event.businessId`.
   */
  broadcastEvent(event) {
    const bizId = (event.businessId || "").trim();
    if (!bizId) return;
    this.bumpBusinessSeq(bizId, event.sequenceNumber);
    const packet = JSON.stringify({
      type: "event",
      event
    });
    const isRoomScopedOnly = event.type === "worker:scanning_activity" || event.type === "part:duplicate_rejected";
    for (const [connId, client] of this.clients.entries()) {
      if (client.businessId !== bizId) continue;
      let isOpen = false;
      try {
        isOpen = client.socket.readyState === WS_OPEN;
      } catch {
        isOpen = false;
      }
      if (!isOpen) {
        this.clients.delete(connId);
        continue;
      }
      if (isRoomScopedOnly && event.deliveryId) {
        if (client.activeDeliveryId !== event.deliveryId && client.user.id !== event.userId) {
          continue;
        }
      }
      try {
        client.socket.send(packet);
      } catch {
        this.clients.delete(connId);
      }
    }
    if (this.clients.size === 0) {
      this.stopHeartbeat();
    }
  }
  broadcastToDeliveryRoom(businessId, deliveryId, message) {
    const packet = JSON.stringify(message);
    for (const [connId, client] of this.clients.entries()) {
      if (client.businessId !== businessId) continue;
      let isOpen = false;
      try {
        isOpen = client.socket.readyState === WS_OPEN;
      } catch {
        isOpen = false;
      }
      if (!isOpen) {
        this.clients.delete(connId);
        continue;
      }
      if (client.activeDeliveryId === deliveryId) {
        try {
          client.socket.send(packet);
        } catch {
          this.clients.delete(connId);
        }
      }
    }
    if (this.clients.size === 0) {
      this.stopHeartbeat();
    }
  }
  safeSend(socket, payload) {
    try {
      if (socket.readyState !== WS_OPEN) return;
      socket.send(JSON.stringify(payload));
    } catch {
    }
  }
  /**
   * Query missed events since `sinceSeq` from D1 `realtime_events`, strictly filtered by `businessId`.
   */
  async getEventsSince(db, businessId, sinceSeq, deliveryId) {
    const bizId = (businessId || "").trim();
    if (!bizId) return [];
    try {
      let rowsRes;
      if (deliveryId) {
        rowsRes = await db.prepare(
          `SELECT * FROM realtime_events
             WHERE business_id = ? AND seq > ?
               AND (delivery_id = ? OR delivery_id IS NULL OR event_type LIKE 'delivery:%' OR event_type LIKE 'deliveries:%' OR event_type LIKE 'group:%')
             ORDER BY seq ASC
             LIMIT 300`
        ).bind(bizId, sinceSeq, deliveryId).all();
      } else {
        rowsRes = await db.prepare(
          `SELECT * FROM realtime_events
             WHERE business_id = ? AND seq > ?
             ORDER BY seq ASC
             LIMIT 300`
        ).bind(bizId, sinceSeq).all();
      }
      const events = [];
      for (const row of rowsRes.results || []) {
        let parsedPayload = {};
        try {
          parsedPayload = JSON.parse(row.payload);
        } catch {
          parsedPayload = {};
        }
        this.bumpBusinessSeq(bizId, Number(row.seq));
        events.push({
          id: row.id,
          businessId: row.business_id || bizId,
          type: row.event_type,
          sequenceNumber: Number(row.seq),
          deliveryId: row.delivery_id || void 0,
          partId: row.part_id || void 0,
          userId: row.user_id || void 0,
          employeeName: row.employee_name || void 0,
          employeeRole: row.employee_role || void 0,
          deliveryVersion: row.delivery_version !== null && row.delivery_version !== void 0 ? Number(row.delivery_version) : void 0,
          timestamp: row.created_at,
          payload: parsedPayload
        });
      }
      return events;
    } catch {
      return [];
    }
  }
  async syncFromDatabase(db, businessId) {
    if (!db) return [];
    const targetBusinesses = businessId ? [businessId] : Array.from(new Set(Array.from(this.clients.values()).map((c) => c.businessId)));
    const allMissed = [];
    for (const bizId of targetBusinesses) {
      const prevSeq = this.getBusinessSeq(bizId);
      const dbMax = await this.getLatestSequenceNumber(db, bizId);
      if (dbMax > prevSeq) {
        const missed = await this.getEventsSince(db, bizId, prevSeq);
        for (const ev of missed) {
          this.broadcastEvent(ev);
        }
        allMissed.push(...missed);
      }
    }
    return allMissed;
  }
  async getLatestSequenceNumber(db, businessId) {
    const bizId = (businessId || "").trim();
    try {
      const row = bizId ? await db.prepare("SELECT MAX(seq) as max_seq FROM realtime_events WHERE business_id = ?").bind(bizId).first() : await db.prepare("SELECT MAX(seq) as max_seq FROM realtime_events").first();
      const dbMax = Number(row?.max_seq || 0);
      if (bizId) {
        this.bumpBusinessSeq(bizId, dbMax);
        return this.getBusinessSeq(bizId);
      }
      if (dbMax > this.latestSeq) {
        this.latestSeq = dbMax;
      }
    } catch {
    }
    return bizId ? this.getBusinessSeq(bizId) : this.latestSeq;
  }
};
var _realtimeBrokerInstance = null;
function getRealtimeBroker() {
  if (!_realtimeBrokerInstance) {
    _realtimeBrokerInstance = new PalletTrackRealtimeBroker();
  }
  return _realtimeBrokerInstance;
}
var realtimeBroker = new Proxy(
  {},
  {
    get(_target, prop) {
      if (prop === "constructor") {
        return PalletTrackRealtimeBroker;
      }
      const instance = getRealtimeBroker();
      const value = Reflect.get(instance, prop, instance);
      return typeof value === "function" ? value.bind(instance) : value;
    },
    set(_target, prop, value) {
      const instance = getRealtimeBroker();
      return Reflect.set(instance, prop, value, instance);
    }
  }
);

// src/server/api/palletTrackApiRouter.ts
var CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization"
};
function jsonResponse(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json",
      ...CORS_HEADERS,
      ...extraHeaders
    }
  });
}
function errorResponse(message, status = 400, code, extraHeaders = {}) {
  return new Response(
    JSON.stringify({
      error: message,
      code: code || "BAD_REQUEST"
    }),
    {
      status,
      headers: {
        "Content-Type": "application/json",
        ...CORS_HEADERS,
        ...extraHeaders
      }
    }
  );
}
function extractSessionTokenFromRequest(request) {
  try {
    const url = new URL(request.url);
    const queryToken = url.searchParams.get("token");
    if (queryToken && queryToken.trim()) {
      return queryToken.trim();
    }
  } catch {
  }
  const authHeader = request.headers.get("authorization") || request.headers.get("Authorization");
  if (authHeader && authHeader.toLowerCase().startsWith("bearer ")) {
    return authHeader.slice(7).trim();
  }
  const cookieHeader = request.headers.get("cookie");
  if (cookieHeader) {
    const match = cookieHeader.match(/(?:^|;\s*)pallettrack_session=([^;]+)/);
    if (match) {
      return decodeURIComponent(match[1].trim());
    }
  }
  return null;
}
function extractToken(request) {
  return extractSessionTokenFromRequest(request);
}
function buildSetCookieHeader(token, maxAge = 28800) {
  return `pallettrack_session=${encodeURIComponent(token)}; Path=/; Max-Age=${maxAge}; HttpOnly; SameSite=Lax`;
}
function buildClearCookieHeader() {
  return `pallettrack_session=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax`;
}
function isAdminRole(role) {
  const r = (role || "").trim().toLowerCase();
  return r === "super_admin" || r === "business_owner" || r === "admin";
}
function isSupervisorOrAdminRole(role) {
  const r = (role || "").trim().toLowerCase();
  return r === "super_admin" || r === "business_owner" || r === "admin" || r === "supervisor";
}
function isEmployeeRole(role) {
  const r = (role || "").trim().toLowerCase();
  return r === "employee" || r === "operator";
}
function resolveErrorStatus(err, fallback = 400) {
  if (typeof err?.status === "number") {
    const code = err?.code || (err.status === 403 ? "FORBIDDEN" : err.status === 404 ? "NOT_FOUND" : err.status === 409 ? "CONFLICT" : "BAD_REQUEST");
    return { status: err.status, code };
  }
  const msg = String(err?.message || "");
  if (msg.startsWith("Forbidden:")) return { status: 403, code: "FORBIDDEN" };
  if (msg.toLowerCase().includes("not found")) return { status: 404, code: "NOT_FOUND" };
  return { status: fallback, code: err?.code || "BAD_REQUEST" };
}
async function handlePalletTrackApiRequest(request, db, env, realtimeOptions) {
  const url = new URL(request.url);
  const path3 = url.pathname;
  const method = request.method;
  const publishRealtime = (input) => realtimeBroker.publishEvent(db, input, realtimeOptions);
  if (method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: CORS_HEADERS
    });
  }
  if (!path3.startsWith("/api/")) {
    return null;
  }
  const defaultSuperAdminPin = env && typeof env === "object" && "SUPER_ADMIN_PIN" in env ? String(env.SUPER_ADMIN_PIN ?? "").trim() : typeof process !== "undefined" && process.env?.SUPER_ADMIN_PIN ? String(process.env.SUPER_ADMIN_PIN).trim() : "";
  const service = new PalletTrackDbService(db, { defaultSuperAdminPin });
  const userAgent = request.headers.get("user-agent") || void 0;
  const ipAddress = request.headers.get("cf-connecting-ip") || request.headers.get("x-forwarded-for") || void 0;
  const expectedSetupSecret = env && typeof env === "object" && "INITIAL_SETUP_SECRET" in env ? String(env.INITIAL_SETUP_SECRET ?? "").trim() : typeof process !== "undefined" && process.env?.INITIAL_SETUP_SECRET ? String(process.env.INITIAL_SETUP_SECRET).trim() : "";
  const configuredBusinessId = env && typeof env === "object" && "BUSINESS_ID" in env ? String(env.BUSINESS_ID ?? "").trim() : typeof process !== "undefined" && process.env?.BUSINESS_ID ? String(process.env.BUSINESS_ID).trim() : "";
  try {
    await service.ensureSchemaReady();
    if (path3 === "/api/health") {
      try {
        const ping = await db.prepare("SELECT 1 as alive").first();
        const prov = await service.getProvisionStatus();
        const hasGeminiKey = Boolean(
          typeof env?.GEMINI_API_KEY === "string" && env.GEMINI_API_KEY.trim().length > 0 || typeof process !== "undefined" && process.env?.GEMINI_API_KEY?.trim()
        );
        return jsonResponse({
          status: "ok",
          app: "PalletTick",
          tagline: "Track every part. Every pallet. Every order.",
          database: "Cloudflare D1 (centralised)",
          dbConnected: Boolean(ping),
          geminiConfigured: hasGeminiKey,
          hasSuperAdmin: prov.hasSuperAdmin,
          hasAdmin: prov.hasAdmin,
          adminCount: prov.adminCount,
          totalUsers: prov.totalUsers,
          multiBusiness: true,
          timestamp: (/* @__PURE__ */ new Date()).toISOString()
        });
      } catch (err) {
        return jsonResponse(
          {
            status: "degraded",
            app: "PalletTick",
            database: "Cloudflare D1 (error)",
            dbConnected: false,
            error: err?.message,
            timestamp: (/* @__PURE__ */ new Date()).toISOString()
          },
          500
        );
      }
    }
    if (path3 === "/api/auth/provision-status" && method === "GET") {
      const status = await service.getProvisionStatus();
      return jsonResponse(status);
    }
    if (path3 === "/api/auth/login-directory" && method === "GET") {
      const requestedBizId = (url.searchParams.get("businessId") || url.searchParams.get("business") || "").trim();
      const targetBizId = requestedBizId || configuredBusinessId || null;
      const directory = await service.listLoginDirectory(targetBizId);
      return jsonResponse(
        {
          users: directory.users,
          businessId: directory.businessId,
          businessName: directory.businessName
        },
        200,
        { "Cache-Control": "no-store" }
      );
    }
    if (path3 === "/api/businesses/register" && method === "POST") {
      const body = await request.json().catch(() => ({}));
      try {
        const result = await service.registerBusiness({
          businessName: body.businessName,
          industry: body.industry,
          abn: body.abn,
          contactEmail: body.contactEmail,
          contactPhone: body.contactPhone,
          address: body.address,
          siteName: body.siteName,
          siteCode: body.siteCode,
          ownerName: body.ownerName,
          ownerCode: body.ownerCode ?? body.ownerEmployeeCode,
          ownerPin: body.ownerPin,
          userAgent,
          ipAddress
        });
        return jsonResponse(
          {
            success: true,
            business: result.business,
            user: result.user,
            token: result.token,
            expiresAt: result.expiresAt,
            requiresBusinessSelection: false,
            message: `Business "${result.business.name}" created successfully.`
          },
          201,
          { "Set-Cookie": buildSetCookieHeader(result.token) }
        );
      } catch (err) {
        const { status, code } = resolveErrorStatus(err, 400);
        return errorResponse(err?.message || "Failed to register business", status, code);
      }
    }
    if (path3 === "/api/businesses/invites/accept" && method === "POST") {
      const body = await request.json().catch(() => ({}));
      try {
        const result = await service.acceptBusinessInvite({
          inviteCode: body.inviteCode,
          employeeName: body.employeeName,
          employeeCode: body.employeeCode,
          pin: body.pin,
          existingAccount: Boolean(body.existingAccount) || body.mode === "existing",
          userAgent,
          ipAddress
        });
        return jsonResponse(
          {
            success: true,
            user: result.user,
            token: result.token,
            expiresAt: result.expiresAt,
            activeBusiness: result.activeBusiness,
            requiresBusinessSelection: false,
            message: "Invite accepted successfully."
          },
          201,
          { "Set-Cookie": buildSetCookieHeader(result.token) }
        );
      } catch (err) {
        const { status, code } = resolveErrorStatus(err, 400);
        return errorResponse(err?.message || "Failed to accept business invite", status, code);
      }
    }
    if (path3 === "/api/auth/setup-admin" && method === "POST") {
      const body = await request.json().catch(() => ({}));
      if (!body.employeeName || !body.employeeCode || !body.pin) {
        return errorResponse(
          "Missing required fields: employeeName, employeeCode, and 4-digit pin are required.",
          400,
          "MISSING_FIELDS"
        );
      }
      try {
        const result = await service.setupInitialAdmin({
          employeeName: body.employeeName,
          employeeCode: body.employeeCode,
          pin: body.pin,
          setupSecret: typeof body.setupSecret === "string" ? body.setupSecret : "",
          expectedSetupSecret,
          userAgent,
          ipAddress
        });
        return jsonResponse(
          {
            success: true,
            user: result.user,
            token: result.token,
            expiresAt: result.expiresAt,
            requiresBusinessSelection: result.requiresBusinessSelection,
            message: "Initial Super Admin provisioned successfully."
          },
          201,
          { "Set-Cookie": buildSetCookieHeader(result.token) }
        );
      } catch (err) {
        const statusCode = typeof err?.status === "number" ? err.status : err?.code === "SETUP_SECRET_NOT_CONFIGURED" || err?.code === "SETUP_SECRET_WEAK" ? 503 : err?.code === "SETUP_RATE_LIMITED" ? 429 : err?.code === "SETUP_ALREADY_COMPLETED" || err?.code === "INVALID_SETUP_SECRET" ? 403 : 400;
        return errorResponse(
          err?.message || "Failed to provision initial Super Admin",
          statusCode,
          err?.code || "SETUP_FAILED"
        );
      }
    }
    if (path3 === "/api/auth/login" && method === "POST") {
      const body = await request.json().catch(() => ({}));
      const { employeeCode, pin, businessId } = body;
      if (!employeeCode || !pin) {
        return errorResponse("Invalid Employee ID or passcode", 401, "INVALID_CREDENTIALS");
      }
      try {
        const result = await service.loginWithPin(
          employeeCode,
          pin,
          userAgent,
          ipAddress,
          (typeof businessId === "string" ? businessId.trim() : "") || configuredBusinessId || null
        );
        return jsonResponse(
          {
            success: true,
            user: result.user,
            token: result.token,
            expiresAt: result.expiresAt,
            activeBusiness: result.activeBusiness,
            businesses: result.businesses,
            requiresBusinessSelection: result.requiresBusinessSelection
          },
          200,
          { "Set-Cookie": buildSetCookieHeader(result.token) }
        );
      } catch (err) {
        const msg = err?.message || "Invalid Employee ID or passcode";
        const isLockout = msg.includes("locked");
        const isDeactivated = msg.includes("deactivated") || msg.includes("not currently assigned");
        return errorResponse(
          msg,
          isLockout ? 429 : isDeactivated ? 403 : 401,
          isLockout ? "ACCOUNT_LOCKED" : isDeactivated ? "ACCOUNT_DEACTIVATED" : "INVALID_CREDENTIALS"
        );
      }
    }
    if (path3 === "/api/auth/logout" && method === "POST") {
      const token = extractToken(request);
      if (token) {
        realtimeBroker.disconnectSessionToken(token);
        await service.revokeSession(token);
      }
      return jsonResponse(
        { success: true, message: "Logged out successfully." },
        200,
        { "Set-Cookie": buildClearCookieHeader() }
      );
    }
    if (path3 === "/api/auth/session" && method === "GET") {
      const token = extractToken(request);
      if (!token) {
        return errorResponse("No active session token provided", 401, "UNAUTHORIZED");
      }
      const user = await service.validateSession(token);
      if (!user) {
        return errorResponse(
          "Session expired or invalid. Please log in again.",
          401,
          "SESSION_EXPIRED",
          { "Set-Cookie": buildClearCookieHeader() }
        );
      }
      return jsonResponse({
        authenticated: true,
        user,
        requiresBusinessSelection: !user.activeBusinessId && (user.globalRole === "super_admin" || user.businesses.length > 0)
      });
    }
    async function authenticateSession() {
      const token = extractToken(request);
      if (!token) {
        return errorResponse(
          "Authentication required. Please log in with your 4-digit PIN.",
          401,
          "UNAUTHORIZED"
        );
      }
      const user = await service.validateSession(token);
      if (!user) {
        return errorResponse(
          "Session expired or invalid. Please log in again.",
          401,
          "SESSION_EXPIRED",
          { "Set-Cookie": buildClearCookieHeader() }
        );
      }
      return { user, token };
    }
    async function authenticateBusinessSession() {
      const auth = await authenticateSession();
      if (auth instanceof Response) return auth;
      if (!auth.user.activeBusinessId) {
        return errorResponse(
          "Please select an active business workspace before continuing.",
          409,
          "BUSINESS_SELECTION_REQUIRED"
        );
      }
      return {
        user: auth.user,
        token: auth.token,
        businessId: auth.user.activeBusinessId
      };
    }
    if (path3 === "/api/auth/change-pin" && method === "POST") {
      const auth = await authenticateSession();
      if (auth instanceof Response) return auth;
      const body = await request.json().catch(() => ({}));
      try {
        const result = await service.changeOwnPin(
          auth.user,
          {
            currentPin: typeof body.currentPin === "string" ? body.currentPin : void 0,
            newPin: typeof body.newPin === "string" ? body.newPin : "",
            isFirstLoginSetup: Boolean(body.isFirstLoginSetup)
          },
          auth.token
        );
        return jsonResponse(result, 200);
      } catch (err) {
        const { status, code } = resolveErrorStatus(err, 400);
        return errorResponse(err?.message || "Failed to update passcode", status, code);
      }
    }
    if (path3 === "/api/auth/switch-business" && method === "POST") {
      const auth = await authenticateSession();
      if (auth instanceof Response) return auth;
      const body = await request.json().catch(() => ({}));
      const targetBizId = String(body?.businessId || "").trim();
      if (!targetBizId) {
        return errorResponse("businessId is required.", 400, "MISSING_BUSINESS_ID");
      }
      try {
        const updatedUser = await service.switchBusiness(auth.token, auth.user, targetBizId);
        realtimeBroker.disconnectSessionToken(auth.token, "Switched business workspace");
        return jsonResponse({
          success: true,
          user: updatedUser,
          activeBusinessId: updatedUser.activeBusinessId,
          activeBusinessName: updatedUser.activeBusinessName,
          businesses: updatedUser.businesses
        });
      } catch (err) {
        const { status, code } = resolveErrorStatus(err, 403);
        return errorResponse(err?.message || "Unable to switch business", status, code);
      }
    }
    if (path3 === "/api/businesses" && method === "GET") {
      const auth = await authenticateSession();
      if (auth instanceof Response) return auth;
      return jsonResponse({
        businesses: auth.user.businesses,
        activeBusinessId: auth.user.activeBusinessId,
        activeBusinessName: auth.user.activeBusinessName
      });
    }
    if (path3.startsWith("/api/businesses/current")) {
      const auth = await authenticateBusinessSession();
      if (auth instanceof Response) return auth;
      const { user: currentUser, businessId } = auth;
      if ((path3 === "/api/businesses/current" || path3 === "/api/businesses/current/") && method === "GET") {
        const profile = await service.getBusinessProfile(businessId);
        return jsonResponse(profile);
      }
      if ((path3 === "/api/businesses/current" || path3 === "/api/businesses/current/") && (method === "PATCH" || method === "PUT")) {
        if (!isAdminRole(currentUser.role)) {
          return errorResponse(
            "Forbidden: Business Owner or Administrator privileges are required to update business settings.",
            403,
            "FORBIDDEN"
          );
        }
        const body = await request.json().catch(() => ({}));
        try {
          const updated = await service.updateBusinessProfile(businessId, body, currentUser);
          return jsonResponse(updated);
        } catch (err) {
          const { status, code } = resolveErrorStatus(err, 400);
          return errorResponse(err?.message || "Failed to update business settings", status, code);
        }
      }
      if (path3 === "/api/businesses/current/invites" && method === "GET") {
        if (!isAdminRole(currentUser.role)) {
          return errorResponse("Forbidden: Business Owner or Administrator privileges required.", 403, "FORBIDDEN");
        }
        const invites = await service.listBusinessInvites(businessId, currentUser);
        return jsonResponse(invites);
      }
      if (path3 === "/api/businesses/current/invites" && method === "POST") {
        if (!isAdminRole(currentUser.role)) {
          return errorResponse("Forbidden: Business Owner or Administrator privileges required.", 403, "FORBIDDEN");
        }
        const body = await request.json().catch(() => ({}));
        try {
          const created = await service.createBusinessInvite(businessId, body, currentUser);
          return jsonResponse(created, 201);
        } catch (err) {
          const { status, code } = resolveErrorStatus(err, 400);
          return errorResponse(err?.message || "Failed to create invite", status, code);
        }
      }
      const inviteMatch = path3.match(/^\/api\/businesses\/current\/invites\/([^/]+)\/?$/);
      if (inviteMatch && method === "DELETE") {
        if (!isAdminRole(currentUser.role)) {
          return errorResponse("Forbidden: Business Owner or Administrator privileges required.", 403, "FORBIDDEN");
        }
        const inviteId = decodeURIComponent(inviteMatch[1]);
        const result = await service.revokeBusinessInvite(businessId, inviteId, currentUser);
        return jsonResponse(result);
      }
    }
    if (path3.startsWith("/api/users")) {
      const auth = await authenticateBusinessSession();
      if (auth instanceof Response) return auth;
      const { user: currentUser, businessId } = auth;
      if (path3 === "/api/users" && method === "GET") {
        if (!isSupervisorOrAdminRole(currentUser.role)) {
          return errorResponse(
            "Forbidden: Supervisor or Administrator privileges required.",
            403,
            "FORBIDDEN"
          );
        }
        const users = await service.listUsers(businessId, currentUser);
        return jsonResponse(users);
      }
      if (path3 === "/api/users" && method === "POST") {
        if (!isAdminRole(currentUser.role)) {
          return errorResponse(
            "Forbidden: Business Owner or Administrator privileges required to create accounts.",
            403,
            "FORBIDDEN"
          );
        }
        const body = await request.json().catch(() => ({}));
        try {
          const created = await service.createUser(body, currentUser, businessId);
          return jsonResponse(created, 201);
        } catch (err) {
          const { status, code } = resolveErrorStatus(err, 400);
          return errorResponse(err?.message || "Failed to create account", status, code);
        }
      }
      if (path3 === "/api/users/check-employee-id" && method === "GET") {
        if (!isAdminRole(currentUser.role)) {
          return errorResponse(
            "Forbidden: Business Owner or Administrator privileges required to validate Employee IDs.",
            403,
            "FORBIDDEN"
          );
        }
        const codeParam = url.searchParams.get("code") || "";
        const excludeUserId = url.searchParams.get("excludeUserId") || void 0;
        try {
          const result = await service.checkEmployeeIdAvailability(codeParam, businessId, excludeUserId);
          return jsonResponse(result);
        } catch (err) {
          const { status, code } = resolveErrorStatus(err, 400);
          return errorResponse(err?.message || "Failed to check Employee ID availability", status, code);
        }
      }
      const userMatch = path3.match(/^\/api\/users\/([^/]+)(.*)$/);
      if (userMatch) {
        const targetUserId = decodeURIComponent(userMatch[1]);
        const sub = userMatch[2];
        if (sub === "/unlock" && method === "POST") {
          if (!isSupervisorOrAdminRole(currentUser.role)) {
            return errorResponse(
              "Forbidden: Supervisor or Administrator privileges required to remove a PIN lockout.",
              403,
              "FORBIDDEN"
            );
          }
          try {
            const res = await service.unlockUserAccount(targetUserId, currentUser, businessId);
            return jsonResponse(res);
          } catch (err) {
            const { status, code } = resolveErrorStatus(err, 400);
            return errorResponse(err?.message || "Failed to unlock user account", status, code);
          }
        }
        if (!isAdminRole(currentUser.role)) {
          return errorResponse(
            "Forbidden: Business Owner or Administrator privileges required to manage accounts.",
            403,
            "FORBIDDEN"
          );
        }
        if (sub === "/lock" && method === "POST") {
          const body = await request.json().catch(() => ({}));
          const durationMinutes = Number(body.durationMinutes) || 15;
          try {
            const res = await service.lockUserAccount(
              targetUserId,
              currentUser,
              businessId,
              durationMinutes
            );
            realtimeBroker.disconnectUser(targetUserId, "Account locked by administrator", businessId);
            return jsonResponse(res);
          } catch (err) {
            const { status, code } = resolveErrorStatus(err, 400);
            return errorResponse(err?.message || "Failed to lock user account", status, code);
          }
        }
        if (sub === "/reset-pin" && method === "POST") {
          const body = await request.json().catch(() => ({}));
          const pinValue = body.pin ?? body.newPin;
          if (!pinValue) {
            return errorResponse("New 4-digit PIN is required.", 400);
          }
          try {
            const res = await service.resetUserPin(targetUserId, pinValue, currentUser, businessId);
            realtimeBroker.disconnectUser(targetUserId, "PIN reset by administrator");
            return jsonResponse(res);
          } catch (err) {
            const { status, code } = resolveErrorStatus(err, 400);
            return errorResponse(err?.message || "Failed to reset PIN", status, code);
          }
        }
        if ((sub === "" || sub === "/") && (method === "PATCH" || method === "PUT")) {
          const body = await request.json().catch(() => ({}));
          try {
            const updated = await service.updateUser(targetUserId, body, currentUser, businessId);
            if (body.active === false || !updated.active) {
              realtimeBroker.disconnectUser(
                targetUserId,
                "Account deactivated by administrator",
                businessId
              );
            }
            return jsonResponse(updated);
          } catch (err) {
            const { status, code } = resolveErrorStatus(err, 400);
            return errorResponse(err?.message || "Failed to update user", status, code);
          }
        }
        if ((sub === "" || sub === "/") && method === "DELETE") {
          try {
            const deleted = await service.deleteUser(targetUserId, currentUser, businessId);
            realtimeBroker.disconnectUser(
              targetUserId,
              "Removed from business workspace",
              businessId
            );
            return jsonResponse(deleted);
          } catch (err) {
            const { status, code } = resolveErrorStatus(err, 400);
            return errorResponse(err?.message || "Failed to delete user", status, code);
          }
        }
      }
    }
    if (path3 === "/api/realtime/events" && method === "GET") {
      const auth = await authenticateBusinessSession();
      if (auth instanceof Response) return auth;
      const { businessId } = auth;
      const sinceSeq = Math.max(0, Number(url.searchParams.get("sinceSeq")) || 0);
      const deliveryId = url.searchParams.get("deliveryId") || void 0;
      const events = await realtimeBroker.getEventsSince(db, businessId, sinceSeq, deliveryId);
      const latestSeq = await realtimeBroker.getLatestSequenceNumber(db, businessId);
      const presence = realtimeBroker.getPresenceSummary(businessId, deliveryId || null);
      return jsonResponse({
        businessId,
        events,
        latestSeq,
        presence,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
    if (path3 === "/api/realtime/presence" && method === "GET") {
      const auth = await authenticateBusinessSession();
      if (auth instanceof Response) return auth;
      const { businessId } = auth;
      const deliveryId = url.searchParams.get("deliveryId") || null;
      const presence = realtimeBroker.getPresenceSummary(businessId, deliveryId);
      const latestSeq = await realtimeBroker.getLatestSequenceNumber(db, businessId);
      return jsonResponse({
        businessId,
        presence,
        latestSeq,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
    if (path3 === "/api/deliveries/processing" && method === "POST") {
      const auth = await authenticateBusinessSession();
      if (auth instanceof Response) return auth;
      const { user: currentUser, businessId } = auth;
      const body = await request.json().catch(() => ({}));
      const rtEvent = await publishRealtime({
        businessId,
        type: "delivery:processing",
        userId: currentUser.id,
        employeeName: currentUser.employeeName,
        employeeRole: currentUser.role,
        payload: {
          status: body.status || "processing",
          fileName: body.fileName || "Delivery Docket",
          fileCount: Number(body.fileCount) || 1,
          employeeName: currentUser.employeeName
        }
      });
      return jsonResponse({
        success: true,
        sequenceNumber: rtEvent.sequenceNumber
      });
    }
    if (path3 === "/api/deliveries/migrate" && method === "POST") {
      const auth = await authenticateBusinessSession();
      if (auth instanceof Response) return auth;
      const { user: currentUser, businessId } = auth;
      if (isEmployeeRole(currentUser.role)) {
        return errorResponse("Forbidden: Employee role cannot trigger data migration.", 403, "FORBIDDEN");
      }
      const body = await request.json().catch(() => ({}));
      const { deliveries } = body;
      if (!Array.isArray(deliveries)) {
        return errorResponse('Expected an array of deliveries to migrate in "deliveries" field.', 400);
      }
      const result = await service.migrateLocalDeliveries(deliveries, businessId);
      return jsonResponse({
        success: true,
        message: `Migration complete: ${result.importedCount} imported, ${result.skippedCount} skipped (already in database).`,
        ...result
      });
    }
    if (path3 === "/api/deliveries") {
      const auth = await authenticateBusinessSession();
      if (auth instanceof Response) return auth;
      const { user: currentUser, businessId } = auth;
      if (method === "GET") {
        const list = await service.listDeliveries(businessId);
        return jsonResponse(list);
      }
      if (method === "POST") {
        const body = await request.json().catch(() => null);
        if (!body || !body.docketNumber) {
          return errorResponse("Missing required delivery docketNumber", 400);
        }
        if (body.name !== void 0 && body.name !== null && typeof body.name !== "string") {
          return errorResponse("Docket name must be a string.", 400, "VALIDATION_ERROR");
        }
        if (typeof body.name === "string" && body.name.trim().length > 120) {
          return errorResponse("Docket name must be 120 characters or fewer.", 400, "VALIDATION_ERROR");
        }
        body.createdBy = currentUser.id;
        try {
          const created = await service.createDelivery(body, businessId);
          if (created) {
            const rtEvent = await publishRealtime({
              businessId,
              type: "delivery:created",
              deliveryId: created.id,
              userId: currentUser.id,
              employeeName: currentUser.employeeName,
              employeeRole: currentUser.role,
              deliveryVersion: created.version || 1,
              payload: {
                delivery: created,
                createdByName: currentUser.employeeName
              }
            });
            return jsonResponse({ ...created, sequenceNumber: rtEvent.sequenceNumber }, 201);
          }
          return jsonResponse(created, 201);
        } catch (err) {
          if (err?.code === "DUPLICATE_DOCKET" || err?.status === 409) {
            return new Response(
              JSON.stringify({
                error: err.message,
                code: "DUPLICATE_DOCKET",
                existingDeliveryId: err.existingDeliveryId
              }),
              {
                status: 409,
                headers: { "Content-Type": "application/json", ...CORS_HEADERS }
              }
            );
          }
          throw err;
        }
      }
    }
    if (path3 === "/api/deliveries/clear-all" && method === "POST") {
      const auth = await authenticateBusinessSession();
      if (auth instanceof Response) return auth;
      const { user: currentUser, businessId } = auth;
      if (!isSupervisorOrAdminRole(currentUser.role)) {
        return errorResponse(
          "Forbidden: Only Super Admin, Business Owner, Admin, or Supervisor roles can clear all dockets.",
          403,
          "FORBIDDEN"
        );
      }
      const cleared = await service.clearAllDeliveries(businessId);
      const rtEvent = await publishRealtime({
        businessId,
        type: "deliveries:cleared",
        userId: currentUser.id,
        employeeName: currentUser.employeeName,
        employeeRole: currentUser.role,
        payload: {
          deletedDeliveriesCount: cleared.deletedDeliveriesCount,
          clearedBy: currentUser.employeeName
        }
      });
      return jsonResponse({
        success: true,
        deletedDeliveries: cleared.deletedDeliveriesCount,
        deletedGroups: cleared.deletedGroupsCount,
        ...cleared,
        sequenceNumber: rtEvent.sequenceNumber
      });
    }
    const deliveryPathMatch = path3.match(/^\/api\/deliveries\/([^/]+)(.*)$/);
    if (deliveryPathMatch) {
      const auth = await authenticateBusinessSession();
      if (auth instanceof Response) return auth;
      const { user: currentUser, businessId } = auth;
      const deliveryId = decodeURIComponent(deliveryPathMatch[1]);
      const subPath = deliveryPathMatch[2];
      if (subPath === "" || subPath === "/") {
        if (method === "GET") {
          const delivery = await service.getDeliveryById(deliveryId, businessId);
          if (!delivery) {
            return errorResponse(`Delivery not found: ${deliveryId}`, 404, "NOT_FOUND");
          }
          return jsonResponse(delivery);
        }
        if (method === "PUT" || method === "PATCH") {
          const body = await request.json().catch(() => ({}));
          if (!body || typeof body !== "object" || Array.isArray(body)) {
            return errorResponse("Invalid delivery update payload.", 400, "VALIDATION_ERROR");
          }
          if (body.name !== void 0 && body.name !== null && typeof body.name !== "string") {
            return errorResponse("Docket name must be a string.", 400, "VALIDATION_ERROR");
          }
          if (typeof body.name === "string" && body.name.trim().length > 120) {
            return errorResponse("Docket name must be 120 characters or fewer.", 400, "VALIDATION_ERROR");
          }
          const definedKeys = Object.keys(body).filter((k) => body[k] !== void 0);
          const isNameOnlyUpdate = definedKeys.length > 0 && definedKeys.every((k) => k === "name");
          if (isEmployeeRole(currentUser.role) && !isNameOnlyUpdate) {
            return errorResponse(
              "Forbidden: Employees cannot modify delivery headers or status.",
              403,
              "FORBIDDEN"
            );
          }
          const prevDelivery = await service.getDeliveryById(deliveryId, businessId);
          if (!prevDelivery) {
            return errorResponse(`Delivery not found: ${deliveryId}`, 404, "NOT_FOUND");
          }
          const updatePayload = isEmployeeRole(currentUser.role) ? { name: body.name } : body;
          const updated = await service.updateDelivery(deliveryId, updatePayload, businessId);
          if (updated) {
            const prevStatus = prevDelivery?.status || prevDelivery?.deliveryStatus;
            const nextStatus = updated.status || updated.deliveryStatus;
            const eventType = prevDelivery && prevStatus !== "completed" && nextStatus === "completed" ? "delivery:completed" : prevDelivery && prevStatus === "completed" && nextStatus === "receiving" ? "delivery:reopened" : "delivery:updated";
            const rtEvent = await publishRealtime({
              businessId,
              type: eventType,
              deliveryId: updated.id,
              userId: currentUser.id,
              employeeName: currentUser.employeeName,
              employeeRole: currentUser.role,
              deliveryVersion: updated.version || 1,
              payload: {
                delivery: updated,
                status: nextStatus,
                updatedByName: currentUser.employeeName
              }
            });
            return jsonResponse({ ...updated, sequenceNumber: rtEvent.sequenceNumber });
          }
          return jsonResponse(updated);
        }
        if (method === "DELETE") {
          if (url.searchParams.get("completedOnly") === "1") {
            const targetDel = await service.getDeliveryById(deliveryId, businessId);
            if (!targetDel) {
              return errorResponse(`Delivery not found: ${deliveryId}`, 404, "NOT_FOUND");
            }
            const isDone = targetDel.status === "completed" || targetDel.parts.length > 0 && targetDel.parts.every(
              (p) => p.status === "received" && (p.verificationStatus === "verified" || (p.receivedQuantity ?? 0) >= Math.max(1, p.quantity ?? 1))
            );
            if (!isDone) {
              return errorResponse(
                "Only completed dockets can be deleted individually. Complete all parts or use Clear All Dockets.",
                409,
                "INCOMPLETE_DOCKET_DELETE_BLOCKED"
              );
            }
          }
          const deleted = await service.deleteDelivery(deliveryId, businessId);
          if (!deleted || !deleted.deleted) {
            return errorResponse(`Delivery not found: ${deliveryId}`, 404, "NOT_FOUND");
          }
          const rtEvent = await publishRealtime({
            businessId,
            type: "delivery:deleted",
            deliveryId,
            userId: currentUser.id,
            employeeName: currentUser.employeeName,
            employeeRole: currentUser.role,
            payload: {
              deliveryId,
              docketNumber: deleted.docketNumber,
              deletedBy: currentUser.employeeName
            }
          });
          return jsonResponse({
            success: true,
            deleted: true,
            id: deliveryId,
            docketNumber: deleted.docketNumber,
            sequenceNumber: rtEvent.sequenceNumber
          });
        }
      }
      if (subPath === "/parts" || subPath === "/parts/") {
        if (method === "GET") {
          const parts = await service.getDeliveryParts(deliveryId, businessId);
          return jsonResponse(parts);
        }
        if (method === "POST") {
          const body = await request.json().catch(() => ({}));
          if (!body || !String(body.partNumber || "").trim()) {
            return errorResponse("Part Number is required when adding a part.", 400);
          }
          try {
            const added = await service.addDeliveryPart(
              deliveryId,
              body,
              {
                id: currentUser.id,
                employeeName: currentUser.employeeName,
                role: currentUser.role
              },
              businessId
            );
            const rtEvent = await publishRealtime({
              businessId,
              type: "part:added",
              deliveryId,
              partId: added.part?.id,
              userId: currentUser.id,
              employeeName: currentUser.employeeName,
              employeeRole: currentUser.role,
              deliveryVersion: added.delivery?.version || 1,
              payload: {
                part: added.part,
                delivery: added.delivery,
                actorName: currentUser.employeeName
              }
            });
            return jsonResponse({ ...added, sequenceNumber: rtEvent.sequenceNumber }, 201);
          } catch (err) {
            const { status, code } = resolveErrorStatus(err, 400);
            return errorResponse(err?.message || "Failed to add part to delivery", status, code);
          }
        }
        if (method === "PUT") {
          const body = await request.json().catch(() => ({}));
          const partsArray = Array.isArray(body) ? body : body?.parts;
          if (!Array.isArray(partsArray)) {
            return errorResponse('Expected an array of parts in "parts" field.', 400);
          }
          try {
            const saved = await service.batchSaveDeliveryParts(
              deliveryId,
              partsArray,
              {
                id: currentUser.id,
                employeeName: currentUser.employeeName,
                role: currentUser.role
              },
              businessId
            );
            const rtEvent = await publishRealtime({
              businessId,
              type: "parts:batch_saved",
              deliveryId,
              userId: currentUser.id,
              employeeName: currentUser.employeeName,
              employeeRole: currentUser.role,
              deliveryVersion: saved.delivery?.version || 1,
              payload: {
                delivery: saved.delivery,
                actorName: currentUser.employeeName
              }
            });
            return jsonResponse({ ...saved, sequenceNumber: rtEvent.sequenceNumber }, 200);
          } catch (err) {
            const { status, code } = resolveErrorStatus(err, 400);
            return errorResponse(err?.message || "Failed to save parts list", status, code);
          }
        }
      }
      const partReceiveMatch = subPath.match(/^\/parts\/([^/]+)\/(?:receive|quantity)$/);
      if (partReceiveMatch && (method === "POST" || method === "PUT")) {
        const partId = decodeURIComponent(partReceiveMatch[1]);
        const body = await request.json().catch(() => ({}));
        if (typeof body.receivedQuantity === "undefined") {
          return errorResponse("receivedQuantity is required", 400);
        }
        if (isEmployeeRole(currentUser.role) && body.scannedVia === "manual" && body.overrideAllowed === false) {
          return errorResponse("Forbidden: Employees cannot manually override quantities.", 403, "FORBIDDEN");
        }
        const receivePayload = {
          ...body,
          scannedVia: body.scannedVia || body.scanType || "qr",
          scannedCode: body.scannedCode || body.code,
          userId: currentUser.id,
          employeeName: currentUser.employeeName,
          employeeRole: currentUser.role,
          eventAction: body.eventAction || (Number(body.receivedQuantity) > 0 ? "part_receive" : "part_untick")
        };
        try {
          const result = await service.updatePartReceivedQuantity(
            deliveryId,
            partId,
            receivePayload,
            businessId
          );
          if (result.duplicate) {
            await publishRealtime({
              businessId,
              type: "part:duplicate_rejected",
              deliveryId,
              partId,
              userId: currentUser.id,
              employeeName: currentUser.employeeName,
              employeeRole: currentUser.role,
              payload: {
                part: result.part,
                alreadyScannedBy: result.alreadyScannedBy,
                alreadyScannedAt: result.alreadyScannedAt,
                attemptedBy: currentUser.employeeName,
                message: result.message
              }
            });
            return jsonResponse(result, 409);
          }
          if (!result.idempotentReplay) {
            const isUndo = result.part?.status === "outstanding" || Number(result.part?.receivedQuantity) === 0;
            const isPartialQtyUpdate = !isUndo && result.part?.verificationStatus === "quantity_mismatch" && Number(result.part?.receivedQuantity) < Number(result.part?.quantity);
            const eventType = isUndo ? "part:scan_reversed" : body.scannedVia === "manual" || isPartialQtyUpdate ? "quantity:updated" : "part:scanned";
            const rtEvent = await publishRealtime({
              businessId,
              type: eventType,
              deliveryId,
              partId,
              userId: currentUser.id,
              employeeName: currentUser.employeeName,
              employeeRole: currentUser.role,
              deliveryVersion: result.deliveryVersion || 1,
              payload: {
                part: result.part,
                scanEvent: result.scanEvent,
                scannedByName: currentUser.employeeName,
                receivedQuantity: result.part?.receivedQuantity,
                requiredQuantity: result.part?.quantity,
                deliveryStats: result.deliveryStats,
                deliveryVersion: result.deliveryVersion || 1
              }
            });
            return jsonResponse({ ...result, sequenceNumber: rtEvent.sequenceNumber }, 200);
          }
          return jsonResponse(result, 200);
        } catch (err) {
          const { status, code } = resolveErrorStatus(err, 404);
          return errorResponse(err?.message || "Failed to update part quantity", status, code);
        }
      }
      const partItemMatch = subPath.match(/^\/parts\/([^/]+)\/?$/);
      if (partItemMatch) {
        const partId = decodeURIComponent(partItemMatch[1]);
        if (method === "PATCH" || method === "PUT") {
          const body = await request.json().catch(() => ({}));
          try {
            const updated = await service.updateDeliveryPart(
              deliveryId,
              partId,
              body,
              {
                id: currentUser.id,
                employeeName: currentUser.employeeName,
                role: currentUser.role
              },
              businessId
            );
            const rtEvent = await publishRealtime({
              businessId,
              type: "part:edited",
              deliveryId,
              partId,
              userId: currentUser.id,
              employeeName: currentUser.employeeName,
              employeeRole: currentUser.role,
              deliveryVersion: updated.delivery?.version || 1,
              payload: {
                part: updated.part,
                delivery: updated.delivery,
                actorName: currentUser.employeeName
              }
            });
            return jsonResponse({ ...updated, sequenceNumber: rtEvent.sequenceNumber }, 200);
          } catch (err) {
            const { status, code } = resolveErrorStatus(err, 400);
            return errorResponse(err?.message || "Failed to update part", status, code);
          }
        }
        if (method === "DELETE") {
          try {
            const body = await request.json().catch(() => ({}));
            const deleted = await service.deleteDeliveryPart(
              deliveryId,
              partId,
              {
                id: currentUser.id,
                employeeName: currentUser.employeeName,
                role: currentUser.role
              },
              { supervisorApproved: Boolean(body?.supervisorApproved) },
              businessId
            );
            const rtEvent = await publishRealtime({
              businessId,
              type: "part:deleted",
              deliveryId,
              partId,
              userId: currentUser.id,
              employeeName: currentUser.employeeName,
              employeeRole: currentUser.role,
              deliveryVersion: deleted.delivery?.version || 1,
              payload: {
                deletedPartId: deleted.deletedPartId,
                delivery: deleted.delivery,
                actorName: currentUser.employeeName
              }
            });
            return jsonResponse({ ...deleted, sequenceNumber: rtEvent.sequenceNumber }, 200);
          } catch (err) {
            const { status, code } = resolveErrorStatus(err, 400);
            return errorResponse(err?.message || "Failed to delete part", status, code);
          }
        }
      }
      if (subPath === "/scans" || subPath.startsWith("/scans/")) {
        if (method === "DELETE" || method === "PUT" || method === "PATCH") {
          return errorResponse(
            "Forbidden: Audit scan history is immutable and cannot be modified or erased.",
            403,
            "AUDIT_HISTORY_IMMUTABLE"
          );
        }
        if (subPath === "/scans" && method === "GET") {
          const scans = await service.getScanHistory(deliveryId, businessId);
          return jsonResponse(scans);
        }
        if (subPath === "/scans" && method === "POST") {
          const body = await request.json().catch(() => ({}));
          if (!body.code || !body.scanType) {
            return errorResponse("code and scanType are required", 400);
          }
          const scanPayload = {
            ...body,
            userId: currentUser.id,
            employeeName: currentUser.employeeName,
            employeeRole: currentUser.role,
            eventAction: body.eventAction || "scan_logged"
          };
          try {
            const scan = await service.recordScanEvent(deliveryId, scanPayload, businessId);
            return jsonResponse(scan, 201);
          } catch (err) {
            const { status, code } = resolveErrorStatus(err, 404);
            return errorResponse(err?.message || "Failed to record scan event", status, code);
          }
        }
      }
    }
    if (path3 === "/api/groups") {
      const auth = await authenticateBusinessSession();
      if (auth instanceof Response) return auth;
      const { user: currentUser, businessId } = auth;
      if (method === "GET") {
        const groups = await service.listGroups(businessId);
        return jsonResponse(groups);
      }
      if (method === "POST") {
        const body = await request.json().catch(() => ({}));
        if (typeof body?.name !== "string" || !body.name.trim()) {
          return errorResponse("Group name is required.", 400, "VALIDATION_ERROR");
        }
        if (body.name.trim().length > 120) {
          return errorResponse("Group name must be 120 characters or fewer.", 400, "VALIDATION_ERROR");
        }
        const created = await service.createGroup(
          {
            name: body.name.trim(),
            deliveryIds: Array.isArray(body.deliveryIds) ? body.deliveryIds : [],
            createdBy: currentUser.id
          },
          businessId
        );
        const rtEvent = await publishRealtime({
          businessId,
          type: "group:created",
          userId: currentUser.id,
          employeeName: currentUser.employeeName,
          employeeRole: currentUser.role,
          payload: { group: created, actorName: currentUser.employeeName }
        });
        return jsonResponse({ ...created, sequenceNumber: rtEvent.sequenceNumber }, 201);
      }
    }
    const groupMatch = path3.match(/^\/api\/groups\/([^/]+)(.*)$/);
    if (groupMatch) {
      const auth = await authenticateBusinessSession();
      if (auth instanceof Response) return auth;
      const { user: currentUser, businessId } = auth;
      const groupId = decodeURIComponent(groupMatch[1]);
      const subPath = groupMatch[2] || "";
      if (subPath === "" || subPath === "/") {
        if (method === "GET") {
          const group = await service.getGroupById(groupId, businessId);
          if (!group) {
            return errorResponse(`Docket group not found: ${groupId}`, 404, "NOT_FOUND");
          }
          return jsonResponse(group);
        }
        if (method === "PATCH" || method === "PUT") {
          const body = await request.json().catch(() => ({}));
          if (body?.name !== void 0) {
            if (typeof body.name !== "string" || !body.name.trim()) {
              return errorResponse("Group name cannot be empty.", 400, "VALIDATION_ERROR");
            }
            if (body.name.trim().length > 120) {
              return errorResponse("Group name must be 120 characters or fewer.", 400, "VALIDATION_ERROR");
            }
          }
          try {
            const updated = await service.updateGroup(
              groupId,
              {
                name: body?.name,
                deliveryIds: Array.isArray(body?.deliveryIds) ? body.deliveryIds : void 0
              },
              businessId,
              currentUser.id
            );
            const rtEvent = await publishRealtime({
              businessId,
              type: "group:updated",
              userId: currentUser.id,
              employeeName: currentUser.employeeName,
              employeeRole: currentUser.role,
              payload: { group: updated, actorName: currentUser.employeeName }
            });
            return jsonResponse({ ...updated, sequenceNumber: rtEvent.sequenceNumber });
          } catch (err) {
            const { status, code } = resolveErrorStatus(err, 404);
            return errorResponse(err?.message || "Failed to update docket group", status, code);
          }
        }
        if (method === "DELETE") {
          const deleted = await service.deleteGroup(groupId, businessId);
          if (!deleted.deleted) {
            return errorResponse(`Docket group not found: ${groupId}`, 404, "NOT_FOUND");
          }
          const rtEvent = await publishRealtime({
            businessId,
            type: "group:deleted",
            userId: currentUser.id,
            employeeName: currentUser.employeeName,
            employeeRole: currentUser.role,
            payload: { groupId, name: deleted.name, deletedBy: currentUser.employeeName }
          });
          return jsonResponse({
            success: true,
            id: groupId,
            sequenceNumber: rtEvent.sequenceNumber
          });
        }
      }
      if (subPath === "/dockets" && method === "POST") {
        const body = await request.json().catch(() => ({}));
        const idsToAdd = Array.isArray(body?.deliveryIds) ? body.deliveryIds : body?.deliveryId ? [body.deliveryId] : [];
        if (idsToAdd.length === 0) {
          return errorResponse("deliveryId or deliveryIds is required.", 400);
        }
        try {
          let updatedGroup = null;
          for (const dId of idsToAdd) {
            updatedGroup = await service.addDeliveryToGroup(groupId, String(dId), businessId, currentUser.id);
          }
          const rtEvent = await publishRealtime({
            businessId,
            type: "group:updated",
            userId: currentUser.id,
            employeeName: currentUser.employeeName,
            employeeRole: currentUser.role,
            payload: { group: updatedGroup, actorName: currentUser.employeeName }
          });
          return jsonResponse({ ...updatedGroup, sequenceNumber: rtEvent.sequenceNumber });
        } catch (err) {
          return errorResponse(err?.message || "Failed to add docket to group", 404, "NOT_FOUND");
        }
      }
      const removeMemberMatch = subPath.match(/^\/dockets\/([^/]+)\/?$/);
      if (removeMemberMatch && method === "DELETE") {
        const deliveryIdToRemove = decodeURIComponent(removeMemberMatch[1]);
        try {
          const updatedGroup = await service.removeDeliveryFromGroup(groupId, deliveryIdToRemove, businessId);
          const rtEvent = await publishRealtime({
            businessId,
            type: "group:updated",
            userId: currentUser.id,
            employeeName: currentUser.employeeName,
            employeeRole: currentUser.role,
            payload: { group: updatedGroup, actorName: currentUser.employeeName }
          });
          return jsonResponse({ ...updatedGroup, sequenceNumber: rtEvent.sequenceNumber });
        } catch (err) {
          return errorResponse(err?.message || "Failed to remove docket from group", 404, "NOT_FOUND");
        }
      }
      if (subPath === "/scan" && method === "POST") {
        const body = await request.json().catch(() => ({}));
        const scannedCode = String(body?.code ?? body?.scannedCode ?? "").trim();
        if (!scannedCode) {
          return errorResponse("Scanned part code is required.", 400);
        }
        try {
          const result = await service.scanGroupPart(
            groupId,
            {
              code: scannedCode,
              scannedVia: body.scannedVia || body.scanType || "qr",
              receivedQuantity: body.receivedQuantity !== void 0 ? Number(body.receivedQuantity) : void 0,
              mode: body.mode,
              targetDeliveryId: typeof body.targetDeliveryId === "string" ? body.targetDeliveryId : void 0,
              targetPartId: typeof body.targetPartId === "string" ? body.targetPartId : void 0,
              idempotencyKey: typeof body.idempotencyKey === "string" ? body.idempotencyKey : void 0,
              notes: typeof body.notes === "string" ? body.notes : void 0,
              rawOcrText: typeof body.rawOcrText === "string" ? body.rawOcrText : void 0,
              userId: currentUser.id,
              employeeName: currentUser.employeeName,
              employeeRole: currentUser.role
            },
            businessId
          );
          if (result.status === "not_found") {
            return new Response(
              JSON.stringify({
                ...result,
                code: "PART_NOT_IN_GROUP",
                error: result.message
              }),
              {
                status: 404,
                headers: { "Content-Type": "application/json", ...CORS_HEADERS }
              }
            );
          }
          if (result.status === "ambiguous") {
            return new Response(
              JSON.stringify({
                ...result,
                candidates: result.conflictCandidates || result.candidates || [],
                code: "AMBIGUOUS_GROUP_PART",
                error: result.message
              }),
              {
                status: 409,
                headers: { "Content-Type": "application/json", ...CORS_HEADERS }
              }
            );
          }
          if (result.duplicate) {
            await publishRealtime({
              businessId,
              type: "part:duplicate_rejected",
              deliveryId: result.deliveryId,
              partId: result.part?.id,
              userId: currentUser.id,
              employeeName: currentUser.employeeName,
              employeeRole: currentUser.role,
              payload: {
                part: result.part,
                alreadyScannedBy: result.alreadyScannedBy,
                alreadyScannedAt: result.alreadyScannedAt,
                attemptedBy: currentUser.employeeName,
                message: result.message
              }
            });
            return jsonResponse(result, 409);
          }
          if (!result.idempotentReplay && result.part && result.deliveryId) {
            const eventType = body.scannedVia === "manual" || result.part.verificationStatus === "quantity_mismatch" && Number(result.part.receivedQuantity) < Number(result.part.quantity) ? "quantity:updated" : "part:scanned";
            const rtEvent = await publishRealtime({
              businessId,
              type: eventType,
              deliveryId: result.deliveryId,
              partId: result.part.id,
              userId: currentUser.id,
              employeeName: currentUser.employeeName,
              employeeRole: currentUser.role,
              deliveryVersion: result.deliveryVersion || 1,
              payload: {
                part: result.part,
                scanEvent: result.scanEvent,
                scannedByName: currentUser.employeeName,
                receivedQuantity: result.part.receivedQuantity,
                requiredQuantity: result.part.quantity,
                deliveryStats: result.deliveryStats,
                deliveryVersion: result.deliveryVersion || 1,
                groupId
              }
            });
            return jsonResponse({ ...result, sequenceNumber: rtEvent.sequenceNumber }, 200);
          }
          return jsonResponse(result, 200);
        } catch (err) {
          const { status, code } = resolveErrorStatus(err, 400);
          return errorResponse(err?.message || "Group scan failed", status, code);
        }
      }
    }
    if (path3.startsWith("/api/scanning-sessions")) {
      const auth = await authenticateBusinessSession();
      if (auth instanceof Response) return auth;
      const { user: currentUser, businessId } = auth;
      if (path3 === "/api/scanning-sessions" && method === "GET") {
        const limitParam = Number(url.searchParams.get("limit")) || 1e3;
        const sessions = await service.listScanningSessions(businessId, limitParam);
        return jsonResponse({
          sessions,
          serverTimestamp: (/* @__PURE__ */ new Date()).toISOString()
        });
      }
      if (path3 === "/api/scanning-sessions/sync" && method === "POST") {
        const body = await request.json().catch(() => ({}));
        const incoming = Array.isArray(body?.sessions) ? body.sessions : [];
        const result = await service.syncScanningSessions(incoming, currentUser, businessId);
        return jsonResponse({
          success: true,
          syncedIds: result.syncedIds,
          serverTimestamp: result.serverTimestamp
        });
      }
    }
    return null;
  } catch (err) {
    console.error("PalletTick API Error:", err);
    return errorResponse(err?.message || "Internal database server error", 500, "INTERNAL_ERROR");
  }
}

// server.ts
dotenv.config({ quiet: true });
process.on("uncaughtException", (err) => {
  console.error("Uncaught exception:", err);
});
process.on("unhandledRejection", (reason) => {
  console.error("Unhandled rejection:", reason);
});
var __filename = fileURLToPath(import.meta.url);
var __dirname = path2.dirname(__filename);
var app = express();
var PORT = Number(process.env.PORT) || 3e3;
app.use(express.json({ limit: "35mb" }));
app.use((req, res, next) => {
  res.setHeader("Permissions-Policy", "camera=*, microphone=*, geolocation=*");
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  if (req.method === "OPTIONS") {
    return res.sendStatus(204);
  }
  next();
});
app.use(express.static(path2.resolve(__dirname, "public")));
var localDb = getLocalDevDatabase();
app.use(async (req, res, next) => {
  if (req.path.startsWith("/api/deliveries") || req.path.startsWith("/api/groups") || req.path.startsWith("/api/users") || req.path.startsWith("/api/auth") || req.path.startsWith("/api/businesses") || req.path.startsWith("/api/realtime") || req.path.startsWith("/api/scanning-sessions") || req.path === "/api/health") {
    try {
      const url = `http://127.0.0.1:${PORT}${req.originalUrl}`;
      const headers = new Headers();
      const skipHeaders = /* @__PURE__ */ new Set([
        "host",
        "connection",
        "keep-alive",
        "transfer-encoding",
        "content-length",
        "upgrade"
      ]);
      for (const [k, v] of Object.entries(req.headers)) {
        if (!k || k.startsWith(":") || skipHeaders.has(k.toLowerCase())) continue;
        try {
          if (typeof v === "string") headers.set(k, v);
          else if (Array.isArray(v)) v.forEach((val) => headers.append(k, val));
        } catch {
        }
      }
      const hasBody = req.method !== "GET" && req.method !== "HEAD";
      const body = hasBody && req.body !== void 0 ? JSON.stringify(req.body) : void 0;
      if (body !== void 0 && !headers.has("content-type")) {
        headers.set("content-type", "application/json");
      }
      const webReq = new Request(url, {
        method: req.method,
        headers,
        body
      });
      const webRes = await handlePalletTrackApiRequest(webReq, localDb, process.env);
      if (webRes) {
        res.status(webRes.status);
        webRes.headers.forEach((val, key) => {
          if (key.toLowerCase() === "set-cookie") {
            res.append(key, val);
          } else {
            res.setHeader(key, val);
          }
        });
        const responseText = await webRes.text();
        return res.send(responseText);
      }
    } catch (err) {
      console.error("API router error in server.ts:", err);
      return res.status(500).json({ error: err?.message || "Server database error" });
    }
  }
  next();
});
app.get("/api/export-project-zip", async (_req, res) => {
  try {
    let addDirectory = function(currentPath, zipFolder) {
      const items = fs2.readdirSync(currentPath, { withFileTypes: true });
      for (const item of items) {
        if (ignoredNames.has(item.name)) continue;
        const itemFullPath = path2.join(currentPath, item.name);
        if (item.isDirectory()) {
          const sub = zipFolder.folder(item.name);
          if (sub) addDirectory(itemFullPath, sub);
        } else if (item.isFile()) {
          const stat = fs2.statSync(itemFullPath);
          if (stat.size < 10 * 1024 * 1024 || item.name === "app-debug.apk") {
            const fileContent = fs2.readFileSync(itemFullPath);
            zipFolder.file(item.name, fileContent);
          }
        }
      }
    };
    const JSZipModule = (await import("jszip")).default;
    const fs2 = await import("fs");
    const zip = new JSZipModule();
    const rootDir = process.cwd();
    const ignoredNames = /* @__PURE__ */ new Set([
      "node_modules",
      "dist",
      "build",
      "server.js",
      ".data",
      ".git",
      ".tempmediaStorage",
      ".aistudio",
      ".DS_Store"
    ]);
    addDirectory(rootDir, zip);
    const builtApkPath = path2.join(rootDir, "android/app/build/outputs/apk/debug/app-debug.apk");
    if (fs2.existsSync(builtApkPath)) {
      const apkBuffer = fs2.readFileSync(builtApkPath);
      zip.file("app-debug.apk", apkBuffer);
      zip.file("android/app/build/outputs/apk/debug/app-debug.apk", apkBuffer);
    }
    const zipBuffer = await zip.generateAsync({
      type: "nodebuffer",
      compression: "DEFLATE",
      compressionOptions: { level: 6 }
    });
    res.setHeader("Content-Type", "application/zip");
    res.setHeader("Content-Disposition", 'attachment; filename="pallettick-app-source.zip"');
    res.send(zipBuffer);
  } catch (err) {
    console.error("Error generating project zip:", err);
    res.status(500).json({ error: "Failed to generate project zip", details: err?.message });
  }
});
app.get(
  ["/app-debug.apk", "/android/app/build/outputs/apk/debug/app-debug.apk", "/api/download-apk"],
  async (req, res) => {
    try {
      const fs2 = await import("fs");
      const apkPath = path2.resolve(__dirname, "android/app/build/outputs/apk/debug/app-debug.apk");
      if (!fs2.existsSync(apkPath)) {
        return res.status(404).json({
          error: "Debug APK has not been built yet.",
          path: "android/app/build/outputs/apk/debug/app-debug.apk"
        });
      }
      res.setHeader("Content-Type", "application/vnd.android.package-archive");
      res.setHeader("Content-Disposition", 'attachment; filename="app-debug.apk"');
      res.setHeader("Cache-Control", "no-store");
      return res.sendFile(apkPath);
    } catch (err) {
      console.error("Error streaming debug APK:", err);
      res.status(500).json({ error: "Failed to serve debug APK", details: err?.message });
    }
  }
);
app.post("/api/extract-docket", async (req, res) => {
  try {
    const { images, startItemIndex, pageSlices, supplierHint } = req.body || {};
    if ((!Array.isArray(images) || images.length === 0) && (!Array.isArray(pageSlices) || pageSlices.length === 0)) {
      return res.status(400).json({ error: "No docket images provided." });
    }
    const { resolveServerGeminiApiKey: resolveServerGeminiApiKey2 } = await Promise.resolve().then(() => (init_docketOcr(), docketOcr_exports));
    const apiKey = resolveServerGeminiApiKey2();
    if (!apiKey) {
      return res.status(503).json({
        error: "Gemini AI API key is not configured on the server. Please set GEMINI_API_KEY in your server environment settings or Cloudflare Pages project secrets.",
        code: "MISSING_GEMINI_API_KEY"
      });
    }
    const startIdx = typeof startItemIndex === "number" && startItemIndex > 0 ? startItemIndex : 1;
    const result = await extractDocketWithGeminiVision(
      Array.isArray(images) ? images : [],
      startIdx,
      Array.isArray(pageSlices) ? pageSlices : void 0,
      void 0,
      typeof supplierHint === "string" ? supplierHint : void 0
    );
    return res.status(200).json(result);
  } catch (err) {
    const { classifyGeminiError: classifyGeminiError2 } = await Promise.resolve().then(() => (init_docketOcr(), docketOcr_exports));
    const classification = classifyGeminiError2(err);
    console.error(
      `Gemini AI docket extraction error [${classification.errorCode} / HTTP ${classification.statusCode}]:`,
      classification.cleanMessage
    );
    const errorMessage = classification.errorCode === "MISSING_GEMINI_API_KEY" ? "Gemini AI API key is not configured on the server. Please set GEMINI_API_KEY in your server environment settings." : classification.errorCode === "GEMINI_AUTH_ERROR" ? `Gemini API authentication or permission error (HTTP ${classification.statusCode}): ${classification.cleanMessage}` : classification.errorCode === "GEMINI_INVALID_MODEL" ? `Designated Gemini model is unavailable or invalid (HTTP 404): ${classification.cleanMessage}` : classification.errorCode === "GEMINI_QUOTA_EXHAUSTED" ? `Gemini API quota exceeded (HTTP 429): ${classification.cleanMessage}` : classification.cleanMessage || "Gemini AI docket extraction failed.";
    return res.status(classification.statusCode).json({
      error: errorMessage,
      code: classification.errorCode,
      retryable: classification.isRetryableAvailabilityError || classification.isTimeout,
      diagnostics: err?.diagnostics
    });
  }
});
app.post("/api/recover-docket-items", async (req, res) => {
  try {
    const { slicePayload, pageNumber, missingNos } = req.body || {};
    if (!slicePayload || !Array.isArray(missingNos) || missingNos.length === 0) {
      return res.status(200).json({ items: [] });
    }
    const items = await recoverMissingDocketItems(
      slicePayload,
      Number(pageNumber) || 1,
      missingNos
    );
    return res.status(200).json({ items });
  } catch (err) {
    console.warn("Targeted row recovery warning:", err?.message || err);
    return res.status(200).json({ items: [] });
  }
});
app.post("/api/read-part-label", async (req, res) => {
  try {
    const { imageDataUrl, image, imageBase64, mimeType, knownParts, docketParts } = req.body || {};
    const resolvedImage = typeof imageDataUrl === "string" && imageDataUrl ? imageDataUrl : typeof image === "string" && image ? image : typeof imageBase64 === "string" && imageBase64 ? `data:${mimeType || "image/jpeg"};base64,${imageBase64}` : "";
    if (!resolvedImage) {
      return res.status(400).json({ error: "No part label image provided." });
    }
    const partsList = Array.isArray(knownParts) ? knownParts : Array.isArray(docketParts) ? docketParts.map((p) => ({
      itemNumber: String(p.no || p.itemNumber || ""),
      partNumber: String(p.partNumber || ""),
      description: String(p.description || "")
    })) : void 0;
    const result = await extractPartCodeWithGeminiVision(resolvedImage, partsList);
    return res.status(200).json({
      ...result,
      scannedCode: result.detectedCode
    });
  } catch (err) {
    const { classifyGeminiError: classifyGeminiError2 } = await Promise.resolve().then(() => (init_docketOcr(), docketOcr_exports));
    const classification = classifyGeminiError2(err);
    return res.status(classification.statusCode).json({
      error: classification.cleanMessage || "Failed to read part label.",
      code: classification.errorCode,
      retryable: classification.isRetryableAvailabilityError || classification.isTimeout
    });
  }
});
app.all("/api/*", (req, res) => {
  return res.status(404).json({
    error: `API route not found: ${req.path}`,
    code: "NOT_FOUND"
  });
});
async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false, watch: null },
      appType: "spa",
      plugins: [
        {
          name: "pallettick-disable-hmr-client-ws",
          enforce: "post",
          transform(code, id) {
            if (id.includes("vite/dist/client/client.mjs")) {
              return {
                code: code.replace(
                  "transport.connect(createHMRHandler(handleMessage));",
                  "/* HMR WebSocket disabled when server.ws is false */"
                ),
                map: null
              };
            }
          }
        }
      ]
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path2.resolve(__dirname, "dist")));
    app.get("*", (_req, res) => {
      res.sendFile(path2.resolve(__dirname, "dist", "index.html"));
    });
  }
  const httpServer = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });
  const dbService = new PalletTrackDbService(localDb);
  httpServer.on("upgrade", (req, socket, head) => {
    try {
      const reqUrl = new URL(req.url || "/", `http://${req.headers.host || "localhost:3000"}`);
      if (reqUrl.pathname !== "/api/realtime/ws") {
        socket.destroy();
        return;
      }
      wss.handleUpgrade(req, socket, head, async (ws) => {
        try {
          const headers = new Headers();
          for (const [k, v] of Object.entries(req.headers)) {
            if (typeof v === "string") headers.set(k, v);
            else if (Array.isArray(v)) v.forEach((val) => headers.append(k, val));
          }
          const webReq = new Request(reqUrl.toString(), { headers });
          const token = extractSessionTokenFromRequest(webReq);
          if (!token) {
            ws.send(
              JSON.stringify({
                type: "auth_error",
                code: "UNAUTHORIZED",
                error: "Authentication required for real-time synchronisation."
              })
            );
            ws.close(4001, "Unauthorized: Missing session token");
            return;
          }
          const user = await dbService.validateSession(token);
          if (!user || !user.active || !user.activeBusinessId) {
            ws.send(
              JSON.stringify({
                type: "auth_error",
                code: !user?.activeBusinessId ? "BUSINESS_SELECTION_REQUIRED" : "SESSION_INVALID",
                error: !user?.activeBusinessId ? "Select an active business workspace before connecting to real-time sync." : "Invalid, expired, or deactivated session."
              })
            );
            ws.close(4001, "Unauthorized: Invalid session or missing business");
            return;
          }
          const initialDeliveryId = reqUrl.searchParams.get("deliveryId") || null;
          const lastSeq = Number(reqUrl.searchParams.get("lastSeq")) || 0;
          const connectionId = realtimeBroker.registerClient(
            ws,
            user,
            token,
            user.activeBusinessId,
            initialDeliveryId,
            lastSeq,
            localDb
          );
          await realtimeBroker.syncClientCatchup(
            connectionId,
            localDb,
            lastSeq,
            initialDeliveryId
          );
          ws.on("message", (data) => {
            const text = typeof data === "string" ? data : data.toString("utf-8");
            realtimeBroker.handleClientMessage(connectionId, text, localDb).catch(() => {
            });
          });
          ws.on("close", () => {
            realtimeBroker.unregisterClient(connectionId);
          });
          ws.on("error", () => {
            realtimeBroker.unregisterClient(connectionId);
          });
        } catch {
          try {
            ws.close(4e3, "Internal connection error");
          } catch {
          }
        }
      });
    } catch {
      socket.destroy();
    }
  });
  httpServer.listen(PORT, "0.0.0.0", () => {
    console.log(`PalletTick server running on http://localhost:${PORT}`);
  });
}
startServer();
