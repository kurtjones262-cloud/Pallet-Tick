import React from 'react';
import { DeliveryPart, Delivery } from '../types/delivery';

export interface PartSearchResult {
  part: DeliveryPart;
  deliveryId?: string;
  docketNumber?: string;
  docketName?: string;
  supplier?: string;
  carrier?: string;
  orderNumber?: string;
  score: number;
  matchedFields: Array<'partNumber' | 'itemNumber' | 'description' | 'material' | 'supplier' | 'notes'>;
}

/**
 * Normalises a string for fast case-insensitive comparison
 */
export function normaliseSearchString(str?: string | null): string {
  if (!str) return '';
  return str.trim().toLowerCase();
}

/**
 * Strips punctuation, hyphens, slashes, dots, spaces, and # prefixes for separator-agnostic matching
 */
export function stripPartDelimiters(str?: string | null): string {
  if (!str) return '';
  return str.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * Normalises pure-digit codes by removing leading zeros (e.g. "00452048" -> "452048")
 */
function stripLeadingZerosIfNumeric(str: string): string {
  if (!str || !/^\d+$/.test(str)) return str;
  return str.replace(/^0+(?=\d)/, '');
}

/**
 * Breaks query into tokens so multi-term searches like "stainless 2048" or "bracket mount" work,
 * while ignoring standalone separator tokens like "-" or "/" in queries such as "10045 - 2048".
 */
export function parseSearchTokens(query: string): string[] {
  const trimmed = query.trim().toLowerCase();
  if (!trimmed) return [];
  const rawTokens = trimmed.split(/\s+/).filter(Boolean);
  const meaningful = rawTokens.filter((t) => /[a-z0-9]/i.test(t));
  return meaningful.length > 0 ? meaningful : rawTokens;
}

/**
 * Builds all full-part-number & barcode candidate strings for a DeliveryPart
 */
function buildPartIdentifierCandidates(
  part: DeliveryPart,
  extraContext?: { docketNumber?: string; supplier?: string; carrier?: string }
): {
  partCandidates: string[];
  itemCandidates: string[];
} {
  const pNum = normaliseSearchString(part.partNumber);
  const rev = normaliseSearchString(part.revision);
  const iNum = normaliseSearchString(part.itemNumber);
  const scannedCode = normaliseSearchString(part.scannedCode);
  const docket = normaliseSearchString(extraContext?.docketNumber);

  const partCandidates: string[] = [];
  if (pNum) {
    partCandidates.push(pNum);
    if (rev) {
      partCandidates.push(`${pNum}-${rev}`);
      partCandidates.push(`${pNum} ${rev}`);
      partCandidates.push(`${pNum}${rev}`);
      partCandidates.push(`${pNum} rev ${rev}`);
      partCandidates.push(`${pNum}-rev-${rev}`);
    }
  }
  if (scannedCode && !partCandidates.includes(scannedCode)) {
    partCandidates.push(scannedCode);
  }

  const itemCandidates: string[] = [];
  if (iNum) {
    itemCandidates.push(iNum);
    if (docket) {
      itemCandidates.push(`${docket}-${iNum}`);
      if (/^\d+$/.test(iNum)) {
        itemCandidates.push(`${docket}-${iNum.padStart(2, '0')}`);
        itemCandidates.push(`${docket}-${iNum.padStart(3, '0')}`);
      }
    }
  }

  return { partCandidates, itemCandidates };
}

/**
 * Calculates match score and detects whether the full query or all query tokens match any of the part's fields.
 * Supports full part numbers (with/without hyphens, spaces, slashes, leading zeros, prefixes, or revisions),
 * partial/last-4-digit searches, barcodes, item numbers, descriptions, materials, suppliers, and notes.
 */
export function matchPartWithQuery(
  part: DeliveryPart,
  query: string,
  extraContext?: { docketNumber?: string; supplier?: string; carrier?: string }
): { isMatch: boolean; score: number; matchedFields: PartSearchResult['matchedFields'] } {
  const cleanQuery = query.trim().toLowerCase();
  if (!cleanQuery) {
    return { isMatch: true, score: 0, matchedFields: [] };
  }

  const tokens = parseSearchTokens(cleanQuery);
  if (tokens.length === 0) {
    return { isMatch: true, score: 0, matchedFields: [] };
  }

  const pNum = normaliseSearchString(part.partNumber);
  const rev = normaliseSearchString(part.revision);
  const iNum = normaliseSearchString(part.itemNumber);
  const scannedCode = normaliseSearchString(part.scannedCode);
  const desc = normaliseSearchString(part.description);
  const mat = [part.material, part.thickness, part.dimensions].filter(Boolean).join(' ').toLowerCase();
  const notes = [part.notes, part.palletNumber].filter(Boolean).join(' ').toLowerCase();
  const supplier = normaliseSearchString(extraContext?.supplier);
  const docket = normaliseSearchString(extraContext?.docketNumber);

  const strippedQuery = stripPartDelimiters(cleanQuery);
  const numQuery = stripLeadingZerosIfNumeric(strippedQuery);
  const { partCandidates, itemCandidates } = buildPartIdentifierCandidates(part, extraContext);

  // 0. Whole-query full part number / barcode match (handles full part numbers with spaces, hyphens,
  //    slashes, revisions, leading zeros, prefixes/suffixes, and docket-item barcode strings)
  if (strippedQuery.length > 0) {
    for (const candidate of partCandidates) {
      if (candidate === cleanQuery) {
        return { isMatch: true, score: 150, matchedFields: ['partNumber'] };
      }
      const strippedCand = stripPartDelimiters(candidate);
      if (!strippedCand) continue;

      if (strippedCand === strippedQuery) {
        return { isMatch: true, score: 140, matchedFields: ['partNumber'] };
      }

      const numCand = stripLeadingZerosIfNumeric(strippedCand);
      if (numQuery.length >= 3 && numCand === numQuery) {
        return { isMatch: true, score: 135, matchedFields: ['partNumber'] };
      }

      if (strippedQuery.length >= 2) {
        if (candidate.endsWith(cleanQuery) || strippedCand.endsWith(strippedQuery)) {
          return { isMatch: true, score: 125, matchedFields: ['partNumber'] };
        }
        if (candidate.startsWith(cleanQuery) || strippedCand.startsWith(strippedQuery)) {
          return { isMatch: true, score: 120, matchedFields: ['partNumber'] };
        }
        if (candidate.includes(cleanQuery) || strippedCand.includes(strippedQuery)) {
          return { isMatch: true, score: 115, matchedFields: ['partNumber'] };
        }
      }
    }

    // If user entered a full single-code part number from a physical label/drawing that includes
    // extra prefix/revision characters around the stored part number (e.g. "LC-10045-2048-A" for "10045-2048")
    if (tokens.length === 1 && pNum) {
      const strippedPNum = stripPartDelimiters(pNum);
      if (strippedPNum.length >= 4 && strippedQuery.includes(strippedPNum)) {
        return { isMatch: true, score: 105, matchedFields: ['partNumber'] };
      }
    }

    // Check full docket-item barcode strings (e.g. "482910-03", "482910-3")
    for (const itemCand of itemCandidates) {
      if (itemCand === cleanQuery) {
        return { isMatch: true, score: 130, matchedFields: ['itemNumber'] };
      }
      const strippedItemCand = stripPartDelimiters(itemCand);
      if (strippedItemCand && strippedItemCand === strippedQuery) {
        return { isMatch: true, score: 120, matchedFields: ['itemNumber'] };
      }
    }
  }

  const matchedFieldsSet = new Set<PartSearchResult['matchedFields'][number]>();
  let totalScore = 0;

  const strippedPNum = stripPartDelimiters(pNum);
  const strippedPNumWithRev = stripPartDelimiters(rev ? `${pNum}${rev}` : pNum);
  const strippedScannedCode = stripPartDelimiters(scannedCode);

  // Every token must match at least one searchable field
  for (const token of tokens) {
    let tokenMatched = false;
    const strippedToken = stripPartDelimiters(token);
    const numToken = stripLeadingZerosIfNumeric(strippedToken);

    // 1. Part Number & Revision Check (Highest priority)
    if (pNum) {
      if (pNum === token) {
        matchedFieldsSet.add('partNumber');
        totalScore += 100;
        tokenMatched = true;
      } else if (pNum.endsWith(token)) {
        matchedFieldsSet.add('partNumber');
        totalScore += 90;
        tokenMatched = true;
      } else if (pNum.startsWith(token)) {
        matchedFieldsSet.add('partNumber');
        totalScore += 80;
        tokenMatched = true;
      } else if (pNum.includes(token)) {
        matchedFieldsSet.add('partNumber');
        totalScore += 75;
        tokenMatched = true;
      } else if (strippedToken) {
        const numPNum = stripLeadingZerosIfNumeric(strippedPNum);
        if (
          strippedPNum.includes(strippedToken) ||
          (strippedPNumWithRev && strippedPNumWithRev.includes(strippedToken)) ||
          (numToken.length >= 3 && numPNum.includes(numToken)) ||
          (strippedPNum.length >= 4 && strippedToken.includes(strippedPNum))
        ) {
          matchedFieldsSet.add('partNumber');
          totalScore += 70;
          tokenMatched = true;
        }
      }
    }

    // 1b. Revision / Scanned Code Check
    if (!tokenMatched && rev && (rev === token || `rev${rev}` === strippedToken || rev.includes(token))) {
      matchedFieldsSet.add('partNumber');
      totalScore += 65;
      tokenMatched = true;
    }
    if (
      !tokenMatched &&
      scannedCode &&
      (scannedCode.includes(token) || (strippedToken && strippedScannedCode.includes(strippedToken)))
    ) {
      matchedFieldsSet.add('partNumber');
      totalScore += 70;
      tokenMatched = true;
    }

    // 2. Item Number Check (Docket line barcode reference)
    if (
      iNum &&
      (iNum.includes(token) ||
        itemCandidates.some(
          (c) => c.includes(token) || (strippedToken && stripPartDelimiters(c).includes(strippedToken))
        ))
    ) {
      matchedFieldsSet.add('itemNumber');
      totalScore += 65;
      tokenMatched = true;
    }

    // 3. Description Check (Keywords like bracket, mount, stainless, plate anywhere)
    if (desc) {
      if (desc.includes(token)) {
        matchedFieldsSet.add('description');
        const wordRegex = new RegExp(`\\b${escapeRegExp(token)}`, 'i');
        totalScore += wordRegex.test(desc) ? 60 : 50;
        tokenMatched = true;
      }
    }

    // 4. Material / Spec / Thickness
    if (mat && mat.includes(token)) {
      matchedFieldsSet.add('material');
      totalScore += 40;
      tokenMatched = true;
    }

    // 5. Supplier / Customer / Docket Context
    if (
      (supplier && supplier.includes(token)) ||
      (docket && (docket.includes(token) || (strippedToken && stripPartDelimiters(docket).includes(strippedToken))))
    ) {
      matchedFieldsSet.add('supplier');
      totalScore += 30;
      tokenMatched = true;
    }

    // 6. Notes & Pallet
    if (notes && notes.includes(token)) {
      matchedFieldsSet.add('notes');
      totalScore += 20;
      tokenMatched = true;
    }

    if (!tokenMatched) {
      return { isMatch: false, score: 0, matchedFields: [] };
    }
  }

  return {
    isMatch: true,
    score: totalScore,
    matchedFields: Array.from(matchedFieldsSet),
  };
}

/**
 * Searches a list of parts for matching queries with scoring and sorting.
 */
export function filterPartsSmart(
  parts: DeliveryPart[],
  query: string,
  extraContext?: { docketNumber?: string; supplier?: string }
): DeliveryPart[] {
  const clean = query.trim();
  if (!clean) return parts;

  const scored: Array<{ part: DeliveryPart; score: number }> = [];

  for (const part of parts) {
    const res = matchPartWithQuery(part, clean, extraContext);
    if (res.isMatch) {
      scored.push({ part, score: res.score });
    }
  }

  // Sort descending by relevance score
  scored.sort((a, b) => b.score - a.score);
  return scored.map((item) => item.part);
}

/**
 * Searches across ALL stored deliveries in the warehouse to find matching parts.
 */
export function searchAllDeliveriesParts(
  deliveries: Delivery[],
  query: string
): PartSearchResult[] {
  const clean = query.trim();
  if (!clean) return [];

  const results: PartSearchResult[] = [];

  for (const delivery of deliveries) {
    const parts = delivery.parts || [];
    for (const part of parts) {
      const match = matchPartWithQuery(part, clean, {
        docketNumber: delivery.docketNumber,
        supplier: delivery.supplier,
        carrier: delivery.carrier,
      });

      if (match.isMatch) {
        results.push({
          part,
          deliveryId: delivery.id,
          docketNumber: delivery.docketNumber,
          docketName: delivery.name,
          supplier: delivery.supplier,
          carrier: delivery.carrier,
          orderNumber: delivery.orderNumber,
          score: match.score,
          matchedFields: match.matchedFields,
        });
      }
    }
  }

  // Sort by highest relevance score
  results.sort((a, b) => b.score - a.score);
  return results;
}

/**
 * Checks whether a delivery header (docket number, docket name, supplier, order number, carrier, notes, date)
 * matches a smart search query. Supports "docket 10045", "#10045", delimiter-stripped names/numbers, and leading zeros.
 */
export function deliveryHeaderMatchesQuery(delivery: Delivery, query: string): boolean {
  const clean = query.trim().toLowerCase();
  if (!clean) return false;

  const tokens = parseSearchTokens(clean);
  if (tokens.length === 0) return false;

  const docketStr = delivery.docketNumber ? String(delivery.docketNumber) : '';
  const headerHaystack = [
    delivery.name,
    docketStr,
    docketStr ? `docket ${docketStr}` : '',
    docketStr ? `docket #${docketStr}` : '',
    delivery.supplier,
    delivery.orderNumber,
    delivery.carrier,
    delivery.notes,
    delivery.deliveryDate,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  const strippedDocket = stripPartDelimiters(docketStr);
  const strippedDocketName = stripPartDelimiters(delivery.name);
  const strippedOrder = stripPartDelimiters(delivery.orderNumber);
  const strippedSupplier = stripPartDelimiters(delivery.supplier);
  const strippedQuery = stripPartDelimiters(clean);
  const numDocket = stripLeadingZerosIfNumeric(strippedDocket);
  const numQuery = stripLeadingZerosIfNumeric(strippedQuery);

  if (strippedQuery.length >= 1) {
    if (
      (strippedDocket &&
        (strippedDocket === strippedQuery ||
          (strippedQuery.length >= 2 && strippedDocket.includes(strippedQuery)))) ||
      (numQuery.length >= 2 && numDocket && numDocket.includes(numQuery)) ||
      (strippedDocketName &&
        (strippedDocketName === strippedQuery ||
          (strippedQuery.length >= 2 && strippedDocketName.includes(strippedQuery)))) ||
      (strippedQuery.length >= 2 && strippedOrder && strippedOrder.includes(strippedQuery)) ||
      (strippedQuery.length >= 3 && strippedSupplier && strippedSupplier.includes(strippedQuery))
    ) {
      return true;
    }
  }

  // Check if all tokens match the delivery header directly
  return tokens.every((token) => {
    if (headerHaystack.includes(token)) return true;
    const st = stripPartDelimiters(token);
    if (!st) return false;
    const numT = stripLeadingZerosIfNumeric(st);
    return Boolean(
      (strippedDocket && strippedDocket.includes(st)) ||
        (numT.length >= 2 && numDocket && numDocket.includes(numT)) ||
        (strippedDocketName && strippedDocketName.includes(st)) ||
        (strippedOrder && strippedOrder.includes(st)) ||
        (strippedSupplier && strippedSupplier.includes(st))
    );
  });
}

/**
 * Checks whether a delivery (docket number, docket name, supplier, order number, carrier, notes, or any of its parts)
 * matches a smart search query.
 */
export function deliveryMatchesSmartQuery(delivery: Delivery, query: string): boolean {
  const clean = query.trim().toLowerCase();
  if (!clean) return true;

  const tokens = parseSearchTokens(clean);
  if (tokens.length === 0) return true;

  if (deliveryHeaderMatchesQuery(delivery, clean)) {
    return true;
  }

  // Check if any part in the delivery matches the query
  for (const part of delivery.parts || []) {
    const res = matchPartWithQuery(part, clean, {
      docketNumber: delivery.docketNumber,
      supplier: delivery.supplier,
      carrier: delivery.carrier,
    });
    if (res.isMatch) return true;
  }

  return false;
}

/**
 * Escapes characters for safe regular expression building
 */
function escapeRegExp(string: string): string {
  return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Splits text into segments indicating whether each segment matches the search query.
 * Supports full part numbers (including separator-insensitive matches like "LC100452048" on "LC-10045-2048").
 */
export function highlightSegments(
  text: string,
  query: string
): Array<{ text: string; isMatch: boolean }> {
  if (text == null || text === '') return [];
  const safeText = typeof text === 'string' ? text : String(text);
  const cleanQuery = typeof query === 'string' ? query.trim() : String(query || '').trim();
  if (!cleanQuery) {
    return [{ text: safeText, isMatch: false }];
  }

  // 1. Direct full-query match first (highest accuracy for full part numbers)
  const directRegex = new RegExp(`(${escapeRegExp(cleanQuery)})`, 'gi');
  if (directRegex.test(safeText)) {
    const parts = safeText.split(new RegExp(`(${escapeRegExp(cleanQuery)})`, 'gi'));
    return parts
      .filter((p) => p.length > 0)
      .map((seg) => ({
        text: seg,
        isMatch: seg.toLowerCase() === cleanQuery.toLowerCase(),
      }));
  }

  // 2. Separator-tolerant full part match (e.g. "LC100452048" highlighting "LC-10045-2048")
  const strippedQuery = stripPartDelimiters(cleanQuery);
  const strippedText = stripPartDelimiters(safeText);
  if (strippedQuery.length >= 2 && strippedQuery.length <= 40 && strippedText.includes(strippedQuery)) {
    const flexPattern = strippedQuery
      .split('')
      .map(escapeRegExp)
      .join('[^a-z0-9]*');
    const flexRegex = new RegExp(`(${flexPattern})`, 'i');
    const match = flexRegex.exec(safeText);
    if (match && match[0]) {
      const start = match.index;
      const end = start + match[0].length;
      const segs: Array<{ text: string; isMatch: boolean }> = [];
      if (start > 0) segs.push({ text: safeText.slice(0, start), isMatch: false });
      segs.push({ text: safeText.slice(start, end), isMatch: true });
      if (end < safeText.length) segs.push({ text: safeText.slice(end), isMatch: false });
      return segs;
    }
  }

  // 3. Reverse full-part highlight: user entered a longer code containing this full part number
  if (strippedText.length >= 4 && strippedQuery.includes(strippedText)) {
    return [{ text: safeText, isMatch: true }];
  }

  // 4. Token-by-token highlight (longest tokens first to prevent partial shadowing)
  const tokens = Array.from(new Set(parseSearchTokens(cleanQuery))).sort(
    (a, b) => b.length - a.length
  );
  if (tokens.length === 0) {
    return [{ text: safeText, isMatch: false }];
  }

  const pattern = tokens.map(escapeRegExp).join('|');
  if (!pattern) {
    return [{ text: safeText, isMatch: false }];
  }

  const regex = new RegExp(`(${pattern})`, 'gi');
  const parts = safeText.split(regex);

  return parts
    .filter((p) => p.length > 0)
    .map((seg) => ({
      text: seg,
      isMatch: tokens.some((t) => t.toLowerCase() === seg.toLowerCase()),
    }));
}

/**
 * High-performance React Component to highlight matching substrings in text.
 */
export const HighlightMatch: React.FC<{
  text?: string | null;
  query: string;
  className?: string;
  highlightClassName?: string;
}> = ({ text, query, className = '', highlightClassName }) => {
  if (text == null || text === '') return null;
  const safeText = typeof text === 'string' ? text : String(text);
  if (!query || !query.trim()) {
    return <span className={className}>{safeText}</span>;
  }

  const segments = highlightSegments(safeText, query);
  const defaultHighlightClass =
    highlightClassName ||
    'bg-cyan-500/30 text-cyan-200 font-extrabold px-0.5 rounded shadow-[0_0_6px_rgba(0,168,255,0.4)]';

  return (
    <span className={className}>
      {segments.map((seg, idx) =>
        seg.isMatch ? (
          <mark key={idx} className={`${defaultHighlightClass} not-italic`}>
            {seg.text}
          </mark>
        ) : (
          <React.Fragment key={idx}>{seg.text}</React.Fragment>
        )
      )}
    </span>
  );
};
