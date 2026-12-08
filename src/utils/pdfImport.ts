import { RawOcrLine } from './docketParser';

// Polyfill Promise.withResolvers for iOS Safari < 17.4 where pdfjs-dist v5+ otherwise crashes immediately
if (typeof Promise !== 'undefined' && typeof (Promise as any).withResolvers !== 'function') {
  (Promise as any).withResolvers = function <T>() {
    let resolve!: (value: T | PromiseLike<T>) => void;
    let reject!: (reason?: any) => void;
    const promise = new Promise<T>((res, rej) => {
      resolve = res;
      reject = rej;
    });
    return { promise, resolve, reject };
  };
}

export interface ExtractedPdfPage {
  pageNumber: number;
  name: string;
  dataUrl: string;
  width: number;
  height: number;
  selectableLines: RawOcrLine[];
  rawText: string;
  hasSelectableText: boolean;
}

/**
 * Checks if a File is a PDF document by MIME type or file extension.
 * Handles iOS Safari / Files / Mail attachments where file.type may be empty or application/octet-stream.
 */
export function isPdfFile(file: File): boolean {
  if (!file) return false;
  const mime = (file.type || '').toLowerCase();
  if (mime === 'application/pdf' || mime === 'application/x-pdf') return true;
  return /\.pdf$/i.test(file.name || '');
}

let mainThreadWorkerLoaded = false;

async function ensureMainThreadPdfWorker(): Promise<void> {
  if (mainThreadWorkerLoaded || typeof window === 'undefined') return;
  try {
    // Importing pdf.worker.min.mjs on the main thread registers globalThis.pdfjsWorker,
    // which pdfjs-dist uses automatically as a same-thread fallback when iOS WebKit module workers fail.
    const workerUrl = '/pdf.worker.min.mjs';
    const workerModule = await import(/* @vite-ignore */ workerUrl);
    if (workerModule && !(globalThis as any).pdfjsWorker) {
      (globalThis as any).pdfjsWorker = workerModule;
    }
    mainThreadWorkerLoaded = true;
  } catch (err) {
    console.warn('[PalletTick PDF] Main-thread PDF worker fallback import failed:', err);
  }
}

async function openPdfDocumentWithFallback(pdfjsLib: any, rawBytes: Uint8Array): Promise<any> {
  if (pdfjsLib.GlobalWorkerOptions) {
    pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
  }

  try {
    // Pass a copy of rawBytes because PDF.js transfers and detaches the underlying ArrayBuffer
    const loadingTask = pdfjsLib.getDocument({
      data: rawBytes.slice(),
      useSystemFonts: true,
      isEvalSupported: false,
    });
    return await loadingTask.promise;
  } catch (firstErr: any) {
    const firstMsg = String(firstErr?.message || firstErr || '');
    if (/password/i.test(firstMsg)) {
      throw firstErr;
    }
    console.warn(
      '[PalletTick PDF] Web Worker PDF load failed on first attempt, retrying with main-thread PDF.js worker fallback:',
      firstMsg
    );
    await ensureMainThreadPdfWorker();
    const fallbackTask = pdfjsLib.getDocument({
      data: rawBytes.slice(),
      useSystemFonts: true,
      isEvalSupported: false,
      disableAutoFetch: true,
      disableStream: true,
    });
    return await fallbackTask.promise;
  }
}

/**
 * Loads a PDF file in the browser using PDF.js:
 * 1. Extracts selectable text directly from each page (preserving table row Y/X order).
 * 2. Renders each page to a high-resolution image dataUrl so:
 *    - Scanned PDF pages without selectable text can be processed with OCR / Gemini AI Vision.
 *    - The user can preview the PDF page side-by-side while reviewing the compiled parts list.
 */
export async function extractPagesFromPdfFile(
  file: File,
  onPageProgress?: (currentPage: number, totalPages: number) => void
): Promise<ExtractedPdfPage[]> {
  let pdfjsLib: any;
  try {
    pdfjsLib = await import('pdfjs-dist');
  } catch (err) {
    throw new Error('PDF reader library could not be loaded.');
  }

  let arrayBuffer: ArrayBuffer;
  try {
    arrayBuffer = await file.arrayBuffer();
  } catch {
    throw new Error(`Could not read PDF file "${file.name}". The file may be corrupted or unreadable.`);
  }

  if (!arrayBuffer || arrayBuffer.byteLength === 0) {
    throw new Error(`PDF "${file.name}" is empty.`);
  }

  const rawBytes = new Uint8Array(arrayBuffer);

  let pdfDoc: any;
  try {
    pdfDoc = await openPdfDocumentWithFallback(pdfjsLib, rawBytes);
  } catch (err: any) {
    const msg = String(err?.message || err || '');
    if (/password/i.test(msg)) {
      throw new Error(`PDF "${file.name}" is password-protected. Please upload an unlocked PDF.`);
    }
    throw new Error(`Invalid or corrupted PDF file "${file.name}". Please upload a valid PDF or image.`);
  }

  const numPages = pdfDoc.numPages || 0;
  if (numPages === 0) {
    throw new Error(`PDF "${file.name}" contains no pages.`);
  }

  const extractedPages: ExtractedPdfPage[] = [];

  try {
    for (let pageNum = 1; pageNum <= numPages; pageNum++) {
      onPageProgress?.(pageNum, numPages);
      const page = await pdfDoc.getPage(pageNum);

      // 1. Extract selectable digital text items and reconstruct horizontal table lines with X/Y coordinates
      const selectableLines: RawOcrLine[] = [];
      let rawText = '';

      try {
        const textContent = await page.getTextContent();
        const rawItems: Array<{ str: string; x: number; y: number; width: number; height: number }> = [];

        for (const item of textContent.items || []) {
          const str = String(item.str || '');
          if (!str.trim()) continue;
          const transform = Array.isArray(item.transform) ? item.transform : [1, 0, 0, 1, 0, 0];
          const x = Number(transform[4]) || 0;
          const y = Number(transform[5]) || 0;
          const w = Number(item.width) || str.length * 5.5;
          const h = Number(item.height) || Math.abs(Number(transform[3])) || 10;
          rawItems.push({ str, x, y, width: w, height: h });
        }

        // Sort top-to-bottom (descending Y in PDF coordinate space), then left-to-right (ascending X)
        rawItems.sort((a, b) => {
          if (Math.abs(b.y - a.y) > 4.5) {
            return b.y - a.y;
          }
          return a.x - b.x;
        });

        // Group items that share approximately the same Y coordinate into a single table row line
        const rowClusters: Array<{ y: number; items: typeof rawItems }> = [];
        for (const it of rawItems) {
          const existingCluster = rowClusters.find((c) => Math.abs(c.y - it.y) <= 4.5);
          if (existingCluster) {
            existingCluster.items.push(it);
          } else {
            rowClusters.push({ y: it.y, items: [it] });
          }
        }

        for (const cluster of rowClusters) {
          cluster.items.sort((a, b) => a.x - b.x);
          let lineText = '';
          let prevEndX: number | null = null;
          let minX = Infinity;
          let maxX = -Infinity;
          let minY = Infinity;
          let maxY = -Infinity;

          const lineWords = cluster.items.map((token) => {
            const x0 = Math.round(token.x);
            const x1 = Math.round(token.x + token.width);
            const y0 = Math.round(token.y);
            const y1 = Math.round(token.y + token.height);
            if (x0 < minX) minX = x0;
            if (x1 > maxX) maxX = x1;
            if (y0 < minY) minY = y0;
            if (y1 > maxY) maxY = y1;
            return {
              text: token.str.trim(),
              confidence: 98,
              bbox: { x0, y0, x1, y1 },
            };
          });

          for (const token of cluster.items) {
            if (prevEndX !== null) {
              const gap = token.x - prevEndX;
              if (gap > 12) {
                lineText += '   ';
              } else if (gap > 1.5 && !lineText.endsWith(' ') && !token.str.startsWith(' ')) {
                lineText += ' ';
              }
            }
            lineText += token.str;
            prevEndX = token.x + token.width;
          }

          const cleanedLine = lineText.trim();
          if (cleanedLine) {
            selectableLines.push({
              text: cleanedLine,
              confidence: 98,
              pageNumber: pageNum,
              bbox:
                minX < Infinity
                  ? { x0: minX, y0: minY, x1: maxX, y1: maxY }
                  : undefined,
              words: lineWords,
            });
          }
        }

        rawText = selectableLines.map((l) => l.text).join('\n');
      } catch (textErr) {
        console.warn(`PDF page ${pageNum} text extraction note:`, textErr);
      }

      // 2. Render PDF page to canvas for preview & OCR fallback
      // Keep max dimension <= 1800px so iOS Safari never hits WebKit's per-tab canvas memory limit
      const baseViewport = page.getViewport({ scale: 1.0 });
      const maxDim = Math.max(baseViewport.width || 600, baseViewport.height || 800);
      const targetScale = Math.min(2.4, Math.max(1.35, 1800 / maxDim));
      const viewport = page.getViewport({ scale: targetScale });

      const canvas = document.createElement('canvas');
      const width = Math.max(1, Math.round(viewport.width));
      const height = Math.max(1, Math.round(viewport.height));
      canvas.width = width;
      canvas.height = height;

      const ctx = canvas.getContext('2d');
      let dataUrl = '';
      if (ctx) {
        try {
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, width, height);
          await page.render({
            canvasContext: ctx,
            viewport,
          }).promise;
          const candidateUrl = canvas.toDataURL('image/jpeg', 0.86);
          if (candidateUrl && candidateUrl.startsWith('data:image/') && candidateUrl.length > 100) {
            dataUrl = candidateUrl;
          }
        } finally {
          // Immediately release iOS Safari canvas backing memory
          canvas.width = 0;
          canvas.height = 0;
        }
      }

      try {
        page.cleanup?.();
      } catch {
        // Ignore page cleanup errors
      }

      // Determine whether this page has real selectable text or is a scanned image page
      const alphanumericCount = (rawText.match(/[A-Za-z0-9]/g) || []).length;
      const hasSelectableText = alphanumericCount >= 25 && selectableLines.length >= 2;

      const baseName = (file.name || 'Docket.pdf').replace(/\.pdf$/i, '');
      extractedPages.push({
        pageNumber: pageNum,
        name: numPages > 1 ? `${baseName} (Page ${pageNum})` : `${baseName}.pdf`,
        dataUrl,
        width,
        height,
        selectableLines,
        rawText,
        hasSelectableText,
      });
    }
  } finally {
    try {
      await pdfDoc.cleanup?.();
      await pdfDoc.destroy?.();
    } catch {
      // Ignore PDF document cleanup errors
    }
  }

  return extractedPages;
}
