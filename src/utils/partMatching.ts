/**
 * Shared Pure Part-Code & Barcode Sanitization + Canonical Matching Utilities
 *
 * Zero DOM/browser dependencies so both the React frontend and the Cloudflare Worker /
 * Node SQLite backend share identical normalization and matching rules.
 */

export type PartMatchMode = 'exact-part' | 'exact-description' | 'docket-no' | 'exact-item';

export interface CanonicalPartLike {
  id?: string;
  partNumber: string;
  itemNumber?: string | null;
  docketLineIndex?: number | null;
  description?: string | null;
  revision?: string | null;
}

export const GENERIC_PART_DESCRIPTIONS = new Set([
  'LASER CUT PART',
  'UNSPECIFIED PART',
  'UNLISTED PART',
  'PART',
  'N/A',
  'NA',
  'NONE',
  '-',
]);

// Invisible zero-width, soft-hyphen, BOM, bidi, word-joiner characters commonly
// injected by PDF text extraction, copy-paste, OCR, or barcode/QR encoders.
const INVISIBLE_FORMAT_CHARS_RE =
  /[\u00AD\u034F\u061C\u115F\u1160\u17B4\u17B5\u180E\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF\uFFF9-\uFFFB]/g;

// Unicode dashes / hyphens / minus signs normalized to ASCII hyphen '-'
const UNICODE_DASHES_RE = /[\u2010-\u2015\u2212\uFE58\uFE63\uFF0D]/g;

// Exotic Unicode whitespace normalized to ASCII space ' '
const UNICODE_SPACES_RE = /[\u00A0\u1680\u2000-\u200A\u202F\u205F\u3000]/g;

// AIM Symbology Identifiers (ISO/IEC 15424) prepended by Zebra/Honeywell/ZXing readers:
// e.g. ]C1 (GS1-128), ]Q1 / ]Q3 (QR), ]d2 (GS1 DataMatrix), ]E0 (EAN/UPC), ]e0, ]I0, ]A0, ]F0
const AIM_SYMBOLOGY_PREFIX_RE = /^\](?:[CdeEfGIpQqRSXZ][0-9A-Za-z])/;

// Unambiguous label prefixes that barcodes/QR tags wrap around a part code.
// IMPORTANT: Never strip a bare leading "P" or hyphenated prefix like "PN-45" / "DWG-01"!
const UNAMBIGUOUS_LABEL_PREFIX_RE =
  /^(?:CLIENT\s+PART\s+(?:CODE|NO\.?|NUMBER)|PART\s*(?:NUMBER|NO\.?|CODE|#)|DRAWING\s*(?:NO\.?|NUMBER)|DWG\s*(?:NO\.?|NUMBER)|ITEM\s*(?:CODE|NUMBER|NO\.?)|P\s*\/\s*N|PN|P\.N\.|CODE)\s*(?:[:=#]\s*|\s+)(?=[A-Z0-9])/i;

// Short "PART: <val>" label form with explicit separator (preserve literal "PART-100" without stripping "PART-")
const EXPLICIT_PART_COLON_PREFIX_RE = /^PART\s*[:=#]\s*(?=[A-Z0-9])/i;

/**
 * Cleans stored single-line invoice metadata (Part Number, Description, Item Number, Revision)
 * so hidden PDF/OCR characters never break comparisons while preserving the real visible text.
 */
export function sanitizeStoredPartText(raw?: string | null): string {
  if (!raw) return '';
  return String(raw)
    .normalize('NFKC')
    .replace(INVISIBLE_FORMAT_CHARS_RE, '')
    .replace(UNICODE_SPACES_RE, ' ')
    .replace(UNICODE_DASHES_RE, '-')
    .replace(/[\x00-\x1F\x7F]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Cleans a raw scanned barcode / QR / HID keyboard-wedge / OCR input string while
 * preserving intentional multi-line boundaries (`\n`) for structured QR payloads.
 */
export function sanitizeScannedPayload(raw?: string | null): string {
  if (!raw) return '';
  let text = String(raw)
    .normalize('NFKC')
    .replace(INVISIBLE_FORMAT_CHARS_RE, '')
    .replace(/\r\n?/g, '\n')
    .replace(/[\x00-\x09\x0B\x0C\x0E-\x1F\x7F]+/g, ' ')
    .replace(UNICODE_SPACES_RE, ' ')
    .replace(UNICODE_DASHES_RE, '-')
    .trim();

  // Strip ISO 15424 AIM Symbology ID if prepended by scanner hardware/driver
  if (AIM_SYMBOLOGY_PREFIX_RE.test(text)) {
    const stripped = text.replace(AIM_SYMBOLOGY_PREFIX_RE, '').trim();
    if (stripped.length > 0) {
      text = stripped;
    }
  }

  // Strip outer Code-39 '*' start/stop markers when present at both ends or wrapping a single-line code
  text = text.replace(/^\*+|\*+$/g, '').trim();
  return text;
}

/**
 * Canonical uppercase normalization for single-value part comparisons:
 * preserves leading zeros, hyphens, slashes, and underscores, while collapsing
 * spurious spacing around separators and stripping invisible Unicode artifacts.
 */
export function normalizePartCodeForMatch(raw?: string | null): string {
  const cleaned = sanitizeScannedPayload(raw);
  if (!cleaned) return '';
  return cleaned
    .toUpperCase()
    .replace(/\s*-\s*/g, '-')
    .replace(/\s*\/\s*/g, '/')
    .replace(/\s*_\s*/g, '_')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Strips unambiguous label prefixes like "PART NO: ", "P/N: ", "PART: ", "CODE: "
 * without EVER stripping legitimate leading letters of part codes (such as 'P' in "PLT-204").
 */
export function stripUnambiguousPartLabelPrefix(normUpper: string): string {
  let current = normUpper.trim();
  for (let i = 0; i < 2; i++) {
    let next = current;
    if (UNAMBIGUOUS_LABEL_PREFIX_RE.test(next)) {
      next = next.replace(UNAMBIGUOUS_LABEL_PREFIX_RE, '').trim();
    } else if (EXPLICIT_PART_COLON_PREFIX_RE.test(next)) {
      next = next.replace(EXPLICIT_PART_COLON_PREFIX_RE, '').trim();
    }
    if (next === current || !next) break;
    current = next;
  }
  return current;
}

/**
 * Extracts normalized candidate strings from plain codes as well as structured QR payloads
 * (multi-line text, key=value pairs, CSV/semicolon-delimited records, JSON objects, URL query params).
 */
export function extractCandidateTokensFromPayload(rawInput: string): string[] {
  const cleaned = sanitizeScannedPayload(rawInput);
  if (!cleaned) return [];

  const candidates: string[] = [];
  const seen = new Set<string>();
  const addCandidate = (val?: string | null) => {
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

  // JSON QR payloads e.g. {"partNumber":"PLT-204","qty":4}
  if (cleaned.startsWith('{') && cleaned.endsWith('}')) {
    try {
      const parsed = JSON.parse(cleaned);
      if (parsed && typeof parsed === 'object') {
        const walk = (obj: unknown) => {
          if (typeof obj === 'string' || typeof obj === 'number') {
            addCandidate(String(obj));
          } else if (Array.isArray(obj)) {
            obj.forEach(walk);
          } else if (obj && typeof obj === 'object') {
            Object.values(obj as Record<string, unknown>).forEach(walk);
          }
        };
        walk(parsed);
      }
    } catch {
      // Ignore malformed JSON and continue line/delimiter extraction
    }
  }

  // Split structured multi-line / delimited payloads (lines, semicolons, pipes, commas)
  const segments = cleaned.split(/[\n\r;|,]+/);
  if (segments.length > 1) {
    for (const seg of segments) {
      const trimmed = seg.trim();
      if (!trimmed) continue;
      addCandidate(trimmed);

      // Extract right-hand value from key:value or key=value pairs (e.g. "PART=PLT-204")
      const kvMatch = trimmed.match(/^([A-Za-z0-9_.\s/#-]{1,32})\s*[:=]\s*(.+)$/);
      if (kvMatch && kvMatch[2]) {
        addCandidate(kvMatch[2]);
      }
    }
  } else {
    // Also handle single-line "KEY=VALUE" or "KEY: VALUE"
    const kvMatch = cleaned.match(/^([A-Za-z0-9_.\s/#-]{1,32})\s*[:=]\s*(.+)$/);
    if (kvMatch && kvMatch[2]) {
      addCandidate(kvMatch[2]);
    }
  }

  return candidates;
}

/**
 * Checks if two alphanumeric strings match modulo separators (hyphens/spaces/slashes/underscores/dots).
 * Safe against tiny numeric collisions: requires length >= 4 OR (>= 2 with at least one letter).
 */
function matchesSeparatorAgnostic(normTarget: string, normCand: string): boolean {
  const strippedTarget = normTarget.replace(/[^A-Z0-9]/g, '');
  const strippedCand = normCand.replace(/[^A-Z0-9]/g, '');
  if (!strippedTarget || !strippedCand) return false;
  if (strippedTarget !== strippedCand) return false;

  if (strippedTarget.length >= 4) return true;
  // Allow 2–3 character alphanumeric part codes like "P-1" vs "P1" or "A-12" vs "A12"
  return strippedTarget.length >= 2 && /[A-Z]/.test(strippedTarget);
}

/**
 * Checks whether a normalized code appears as a clean word/token boundary inside a longer payload.
 */
function containsAsToken(haystackNorm: string, needleNorm: string): boolean {
  if (!needleNorm || needleNorm.length < 3 || !haystackNorm.includes(needleNorm)) {
    return false;
  }
  const escaped = needleNorm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const tokenRegex = new RegExp(`(?:^|[^A-Z0-9-])${escaped}(?:$|[^A-Z0-9-])`, 'i');
  return tokenRegex.test(haystackNorm);
}

/**
 * Matches a candidate string or structured QR payload against a part's Client Part Code
 * (`partNumber`) and optional `revision`.
 */
export function doesPartNumberMatchPayload(
  part: Pick<CanonicalPartLike, 'partNumber' | 'revision'>,
  rawInput: string
): boolean {
  const partNumNorm = normalizePartCodeForMatch(part.partNumber);
  if (!partNumNorm) return false;

  const revNorm = normalizePartCodeForMatch(part.revision || '');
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

  // Fallback token boundary search across full normalized payload (for complex multi-field QR text)
  const fullNorm = normalizePartCodeForMatch(rawInput);
  if (containsAsToken(fullNorm, partNumNorm)) return true;

  return false;
}

/**
 * Matches a candidate string or structured QR payload against a part's non-generic Part Description.
 */
export function doesDescriptionMatchPayload(
  part: Pick<CanonicalPartLike, 'description'>,
  rawInput: string
): boolean {
  const descNorm = normalizePartCodeForMatch(part.description || '');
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

/**
 * Parses barcodes like "482910-03", "LC-482910-3", "ITM-003", "NO. 3", or "3"
 * into their sequential docket item number <No>.
 */
export function parseBarcodeDocketNo(rawCode: string): {
  hasDashFormat: boolean;
  prefix: string;
  rawAfterDash: string;
  numericNo: number | null;
} {
  const trimmed = normalizePartCodeForMatch(rawCode);
  if (!trimmed) {
    return { hasDashFormat: false, prefix: '', rawAfterDash: '', numericNo: null };
  }

  // 1. Explicit item prefix format: "ITM-003-1", "ITM-003", "ITEM-3", "NO-03", "LINE-3"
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
      numericNo: Number.isNaN(numericNo) ? null : numericNo,
    };
  }

  // 2. Primary Laser Central barcode pattern: "<OrderNumber>-<SequentialItemNo>"
  // e.g. "482910-1", "482910-03", "LC-482910-3", "SO-123456-005"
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
        numericNo,
      };
    }
  }

  // 3. Embedded "######-<No>" inside a multi-part scan string
  const embeddedMatch = trimmed.match(/(\d{3,12})\s*-\s*0*(\d{1,4})\b/);
  if (embeddedMatch) {
    const prefix = embeddedMatch[1];
    const afterDashDigits = embeddedMatch[2];
    const numericNo = parseInt(afterDashDigits, 10);
    return {
      hasDashFormat: true,
      prefix,
      rawAfterDash: afterDashDigits,
      numericNo: Number.isNaN(numericNo) ? null : numericNo,
    };
  }

  // 4. Pure docket "No" entered manually/scanned: "1", "01", "12"
  if (/^\d{1,4}$/.test(trimmed)) {
    const numericNo = parseInt(trimmed, 10);
    return {
      hasDashFormat: false,
      prefix: '',
      rawAfterDash: trimmed,
      numericNo: Number.isNaN(numericNo) ? null : numericNo,
    };
  }

  return {
    hasDashFormat: false,
    prefix: '',
    rawAfterDash: '',
    numericNo: null,
  };
}

/**
 * Extracts the sequential numeric docket line "No" from a part row.
 */
export function getPartDocketNumericNo(part: CanonicalPartLike): number | null {
  const rawItem = normalizePartCodeForMatch(part.itemNumber || '');
  const isExpandedPiece = /\(Piece\s+\d+\s+of\s+\d+\)/i.test(part.description || '');

  if (rawItem) {
    if (/^\d+$/.test(rawItem)) {
      const n = parseInt(rawItem, 10);
      if (!Number.isNaN(n) && n < 8000) return n;
    }

    const prefixMatch = rawItem.match(
      /^(?:ITM|ITEM|LINE|POS|NO\.?|#)\s*[-:]?\s*0*(\d+)(?:-\d+)?$/i
    );
    if (prefixMatch) {
      const n = parseInt(prefixMatch[1], 10);
      if (!Number.isNaN(n) && n < 8000) return n;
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

  return typeof part.docketLineIndex === 'number' && part.docketLineIndex > 0
    ? part.docketLineIndex
    : null;
}

/**
 * Direct itemNumber equality check (normalizing "03" vs "3", "ITM-003" vs "03", etc.)
 */
export function doesItemNumberMatchInput(
  part: Pick<CanonicalPartLike, 'id' | 'itemNumber'>,
  rawInput: string
): boolean {
  const normInput = normalizePartCodeForMatch(rawInput);
  if (!normInput) return false;
  const partIdNorm = normalizePartCodeForMatch(part.id || '');
  if (partIdNorm && partIdNorm === normInput) return true;

  const itemNorm = normalizePartCodeForMatch(part.itemNumber || '');
  if (!itemNorm) return false;
  if (itemNorm === normInput) return true;

  const strippedItem = itemNorm.replace(/^(?:ITM|ITEM|LINE|NO\.?)\s*[-:]?\s*0*/i, '').trim();
  const strippedInput = normInput.replace(/^(?:ITM|ITEM|LINE|NO\.?)\s*[-:]?\s*0*/i, '').trim();
  if (strippedItem && strippedInput && strippedItem === strippedInput) {
    return true;
  }

  // Normalize leading zeros when both are integers (e.g. "03" vs "3")
  if (/^\d+$/.test(itemNorm) && /^\d+$/.test(normInput)) {
    return parseInt(itemNorm, 10) === parseInt(normInput, 10);
  }
  return false;
}

/**
 * Canonical single-part matcher used by both client and server.
 * Note: Callers scanning across a full delivery/group should prefer `exact-part` and
 * `exact-description` matches if ANY row matches by exact part code or description,
 * so a genuine part number shaped like "12005-01" cannot be hijacked by docket-line "-01".
 */
export function matchSinglePartCanonical(
  part: CanonicalPartLike,
  rawCode: string,
  parsedBarcode: ReturnType<typeof parseBarcodeDocketNo> = parseBarcodeDocketNo(rawCode)
): { matched: boolean; matchMode: PartMatchMode } {
  if (doesPartNumberMatchPayload(part, rawCode)) {
    return { matched: true, matchMode: 'exact-part' };
  }
  if (doesItemNumberMatchInput(part, rawCode)) {
    return { matched: true, matchMode: 'exact-item' };
  }
  if (doesDescriptionMatchPayload(part, rawCode)) {
    return { matched: true, matchMode: 'exact-description' };
  }
  if (parsedBarcode.numericNo !== null) {
    const partDocketNo = getPartDocketNumericNo(part);
    if (partDocketNo !== null && partDocketNo === parsedBarcode.numericNo) {
      return { matched: true, matchMode: 'docket-no' };
    }
  }
  return { matched: false, matchMode: 'exact-item' };
}

/**
 * Matches a scanned code against a list of parts (within one docket or across multiple
 * grouped dockets) while ensuring that explicit Client Part Code / Description / exact-item
 * matches take strict precedence over fallback `docket-no` suffix matches.
 */
export function matchPartsListCanonical<T extends CanonicalPartLike>(
  parts: T[],
  rawCode: string
): Array<{ part: T; matchMode: PartMatchMode }> {
  const cleaned = sanitizeScannedPayload(rawCode);
  if (!cleaned || parts.length === 0) return [];

  const parsedBarcode = parseBarcodeDocketNo(cleaned);

  const exactMatches: Array<{ part: T; matchMode: PartMatchMode }> = [];
  const docketNoMatches: Array<{ part: T; matchMode: PartMatchMode }> = [];

  for (const part of parts) {
    if (doesPartNumberMatchPayload(part, cleaned)) {
      exactMatches.push({ part, matchMode: 'exact-part' });
      continue;
    }
    if (doesItemNumberMatchInput(part, cleaned)) {
      exactMatches.push({ part, matchMode: 'exact-item' });
      continue;
    }
    if (doesDescriptionMatchPayload(part, cleaned)) {
      exactMatches.push({ part, matchMode: 'exact-description' });
      continue;
    }
    if (parsedBarcode.numericNo !== null) {
      const partDocketNo = getPartDocketNumericNo(part);
      if (partDocketNo !== null && partDocketNo === parsedBarcode.numericNo) {
        docketNoMatches.push({ part, matchMode: 'docket-no' });
      }
    }
  }

  // If the scanned code directly matches a Client Part Code, Part Description, or exact itemNumber,
  // return ONLY those direct matches so e.g. part "12005-01" is never confused with docket line #1.
  return exactMatches.length > 0 ? exactMatches : docketNoMatches;
}
