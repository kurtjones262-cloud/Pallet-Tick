/**
 * Ultra-Fast C++ WebAssembly Barcode & QR Decoder (zxing-cpp via zxing-wasm)
 *
 * Designed specifically to eliminate pure-JS ZXing main-thread bottlenecks on Apple iOS / iPadOS Safari WebKit
 * (where native BarcodeDetector is unavailable) and Firefox/WebViews.
 *
 * Key optimizations:
 * 1. Local Vite-bundled WASM binary (zero CDN dependency, 100% offline & PWA/Capacitor safe).
 * 2. Mode-isolated symbologies (GCI = QRCode only; Laser Central = 1D + 2D; OCR Label = 1D only).
 * 3. Two-gear adaptive scanning: ultra-fast ~4-10ms pass on most frames + automatic deep recovery pass
 *    (tryHarder + tryRotate + tryInvert) every 3rd/4th frame for rotated, low-contrast, or glare-affected labels.
 * 4. Reusable pre-sized canvases (never mutating canvas.width/height unnecessarily) to prevent
 *    iOS WebKit GPU IOSurface thrashing.
 */

import {
  prepareZXingModule,
  readBarcodes,
  type ReaderOptions,
  type ReadInputBarcodeFormat,
} from 'zxing-wasm/reader';
import zxingReaderWasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url';
import type { ScanMode } from './cameraManager';
import { isIgnoredNonPartQrPayload } from './ignoredQrCodes';

export interface WasmDecodedBarcode {
  text: string;
  format: string;
}

const GCI_WASM_FORMATS: ReadInputBarcodeFormat[] = ['QRCode'];

const LASER_CENTRAL_WASM_FORMATS: ReadInputBarcodeFormat[] = [
  'Code128',
  'Code39',
  'Code93',
  'EAN13',
  'EAN8',
  'ITF',
  'UPCA',
  'UPCE',
  'Codabar',
  'QRCode',
  'DataMatrix',
];

const OCR_LABEL_1D_WASM_FORMATS: ReadInputBarcodeFormat[] = [
  'Code128',
  'Code39',
  'Code93',
  'EAN13',
  'EAN8',
  'ITF',
  'UPCA',
  'UPCE',
  'Codabar',
];

let wasmInitPromise: Promise<boolean> | null = null;
let wasmReady = false;
let wasmFailed = false;

/**
 * Lazily initializes and pre-warms the local zxing-cpp WebAssembly reader module.
 * Safe to call multiple times; resolves to `true` if WASM is ready, `false` to trigger JS fallback.
 */
export function prewarmZxingWasm(): Promise<boolean> {
  if (wasmReady) return Promise.resolve(true);
  if (wasmFailed) return Promise.resolve(false);
  if (wasmInitPromise) return wasmInitPromise;

  wasmInitPromise = (async () => {
    try {
      if (typeof WebAssembly === 'undefined') {
        wasmFailed = true;
        return false;
      }

      await prepareZXingModule({
        overrides: {
          locateFile: (filePath: string, prefix: string) => {
            if (filePath.endsWith('.wasm')) {
              return zxingReaderWasmUrl;
            }
            return prefix + filePath;
          },
        },
        fireImmediately: true,
      });

      wasmReady = true;
      return true;
    } catch (err) {
      console.warn('[PalletTick Scanner] zxing-wasm initialization failed, falling back to JS ZXing:', err);
      wasmFailed = true;
      return false;
    }
  })();

  return wasmInitPromise;
}

export function isZxingWasmReady(): boolean {
  return wasmReady;
}

export function getWasmFormatsForMode(mode: ScanMode): ReadInputBarcodeFormat[] {
  if (mode === 'gci') return GCI_WASM_FORMATS;
  if (mode === 'ocr_label') return OCR_LABEL_1D_WASM_FORMATS;
  return LASER_CENTRAL_WASM_FORMATS;
}

/**
 * Reusable canvas pool keyed by slot so WebKit does NOT reallocate GPU IOSurface buffers
 * on every live video frame.
 */
export interface ReusableCanvasPool {
  primary: HTMLCanvasElement;
  wide: HTMLCanvasElement;
}

export function createReusableCanvasPool(): ReusableCanvasPool {
  return {
    primary: document.createElement('canvas'),
    wide: document.createElement('canvas'),
  };
}

function drawCropToCanvas(
  canvas: HTMLCanvasElement,
  source: HTMLVideoElement | HTMLCanvasElement | HTMLImageElement | ImageBitmap,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  maxTargetDim: number
): ImageData | null {
  const maxDim = Math.max(sw, sh);
  const scale = maxDim > maxTargetDim ? maxTargetDim / maxDim : 1;
  // Round to even pixel dimensions for optimal YUV->RGBA copy alignment on Apple GPUs
  const tw = Math.max(32, Math.round((sw * scale) / 2) * 2);
  const th = Math.max(32, Math.round((sh * scale) / 2) * 2);

  // CRITICAL FOR iOS WEBKIT: Only mutate canvas.width / canvas.height when dimensions actually change
  if (canvas.width !== tw || canvas.height !== th) {
    canvas.width = tw;
    canvas.height = th;
  }

  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'low';
  ctx.drawImage(source, sx, sy, sw, sh, 0, 0, tw, th);

  return ctx.getImageData(0, 0, tw, th);
}

function getVisibleVideoBounds(
  source: HTMLVideoElement | HTMLCanvasElement | HTMLImageElement | ImageBitmap,
  sourceWidth: number,
  sourceHeight: number
): { visX: number; visY: number; visW: number; visH: number } {
  let visX = 0;
  let visY = 0;
  let visW = sourceWidth;
  let visH = sourceHeight;

  if (typeof HTMLVideoElement !== 'undefined' && source instanceof HTMLVideoElement) {
    const cw = source.clientWidth || sourceWidth;
    const ch = source.clientHeight || sourceHeight;
    if (cw > 0 && ch > 0 && sourceWidth > 0 && sourceHeight > 0) {
      const coverScale = Math.max(cw / sourceWidth, ch / sourceHeight);
      visW = Math.min(sourceWidth, Math.max(64, Math.round(cw / coverScale)));
      visH = Math.min(sourceHeight, Math.max(64, Math.round(ch / coverScale)));
      visX = Math.max(0, Math.min(sourceWidth - visW, Math.round((sourceWidth - visW) / 2)));
      visY = Math.max(0, Math.min(sourceHeight - visH, Math.round((sourceHeight - visH) / 2)));
    }
  }

  return { visX, visY, visW, visH };
}

/**
 * Decodes ONE aspect-correct ROI crop per live video tick using zxing-cpp WebAssembly.
 * Cycles automatically between:
 *   - Fast center crop (passes 0, 1, 2): ~4-10ms on iPhone Safari
 *   - Deep wide recovery crop (pass 3): tries rotation, inversion, and wider frame for tilted/off-center/glare codes
 */
export async function decodeLiveFrameWithZxingWasm(
  source: HTMLVideoElement | HTMLCanvasElement,
  sourceWidth: number,
  sourceHeight: number,
  mode: ScanMode,
  canvasPool: ReusableCanvasPool,
  passIndex: number
): Promise<WasmDecodedBarcode | null> {
  if (sourceWidth < 16 || sourceHeight < 16) return null;
  if (!wasmReady) {
    const ready = await prewarmZxingWasm();
    if (!ready) return null;
  }

  const { visX, visY, visW, visH } = getVisibleVideoBounds(source, sourceWidth, sourceHeight);
  const formats = getWasmFormatsForMode(mode);
  const phase = passIndex % 4;

  let targetCanvas: HTMLCanvasElement;
  let sx: number;
  let sy: number;
  let sw: number;
  let sh: number;
  let maxTargetDim: number;
  let readerOptions: ReaderOptions;

  if (mode === 'gci') {
    // GCI QR Fast Mode: strictly QRCode
    const sqSize = Math.max(64, Math.round(Math.min(visW, visH) * 0.82));
    const sqX = visX + Math.max(0, Math.round((visW - sqSize) / 2));
    const sqY = visY + Math.max(0, Math.round((visH - sqSize) / 2));

    if (phase === 3) {
      // Deep wide recovery pass (handles smaller/off-center/inverted/glare QR labels)
      targetCanvas = canvasPool.wide;
      sx = visX;
      sy = visY;
      sw = visW;
      sh = visH;
      maxTargetDim = 720;
      readerOptions = {
        formats,
        tryHarder: true,
        tryRotate: true,
        tryInvert: true,
        tryDownscale: true,
        downscaleThreshold: 400,
        downscaleFactor: 2,
        maxNumberOfSymbols: 1,
        binarizer: 'LocalAverage',
      };
    } else {
      // Ultra-fast center square pass (~3-7ms on iPhone)
      targetCanvas = canvasPool.primary;
      sx = sqX;
      sy = sqY;
      sw = sqSize;
      sh = sqSize;
      maxTargetDim = phase === 2 ? 600 : 480;
      readerOptions = {
        formats,
        tryHarder: phase === 2,
        tryRotate: false,
        tryInvert: phase === 2,
        tryDownscale: true,
        downscaleThreshold: 360,
        downscaleFactor: 2,
        maxNumberOfSymbols: 1,
        binarizer: 'LocalAverage',
      };
    }
  } else {
    // Laser Central (1D + 2D) & OCR Label (1D only)
    const bandW = Math.max(64, Math.round(visW * 0.94));
    const bandH = Math.max(64, Math.round(visH * 0.48));
    const bandX = visX + Math.max(0, Math.round((visW - bandW) / 2));
    const bandY = visY + Math.max(0, Math.round((visH - bandH) / 2));

    if (phase === 3) {
      // Wide + rotated + inverted recovery pass (handles vertical barcodes & angled QR codes)
      targetCanvas = canvasPool.wide;
      const wideH = Math.max(64, Math.round(visH * 0.84));
      const wideY = visY + Math.max(0, Math.round((visH - wideH) / 2));
      sx = visX;
      sy = wideY;
      sw = visW;
      sh = wideH;
      maxTargetDim = 860;
      readerOptions = {
        formats,
        tryHarder: true,
        tryRotate: true,
        tryInvert: true,
        tryDownscale: true,
        downscaleThreshold: 480,
        downscaleFactor: 2,
        maxNumberOfSymbols: 1,
        binarizer: 'LocalAverage',
      };
    } else {
      // Fast horizontal barcode band pass (~5-12ms on iPhone)
      targetCanvas = canvasPool.primary;
      sx = bandX;
      sy = bandY;
      sw = bandW;
      sh = bandH;
      maxTargetDim = phase === 2 ? 960 : 760;
      readerOptions = {
        formats,
        tryHarder: phase === 2,
        tryRotate: phase === 1,
        tryInvert: false,
        tryDownscale: true,
        downscaleThreshold: 480,
        downscaleFactor: 2,
        maxNumberOfSymbols: 1,
        binarizer: 'LocalAverage',
      };
    }
  }

  sx = Math.max(0, Math.min(sourceWidth - 16, sx));
  sy = Math.max(0, Math.min(sourceHeight - 16, sy));
  sw = Math.max(16, Math.min(sourceWidth - sx, sw));
  sh = Math.max(16, Math.min(sourceHeight - sy, sh));

  const imageData = drawCropToCanvas(targetCanvas, source, sx, sy, sw, sh, maxTargetDim);
  if (!imageData) return null;

  const results = await readBarcodes(imageData, readerOptions);
  if (!Array.isArray(results) || results.length === 0) return null;

  for (const res of results) {
    if (!res?.isValid) continue;
    const text = typeof res.text === 'string' ? res.text.trim() : '';
    if (!text || isIgnoredNonPartQrPayload(text)) continue;

    const fmt = String(res.format || '').trim();
    const isQr = /qr/i.test(fmt);
    if (mode === 'ocr_label' && isQr) continue;
    if (mode === 'gci' && fmt && !isQr) continue;

    return {
      text,
      format: fmt ? fmt.toUpperCase() : mode === 'gci' ? 'QR_CODE' : 'CODE_128',
    };
  }

  return null;
}

/**
 * High-accuracy multi-pass WASM decoder for still photos, manual shutter snapshots, and gallery uploads.
 */
export async function decodeStillSourceWithZxingWasm(
  source: HTMLVideoElement | HTMLCanvasElement | HTMLImageElement | ImageBitmap,
  sourceWidth: number,
  sourceHeight: number,
  mode: ScanMode
): Promise<WasmDecodedBarcode[]> {
  if (sourceWidth < 16 || sourceHeight < 16) return [];
  const ready = await prewarmZxingWasm();
  if (!ready) return [];

  const formats = getWasmFormatsForMode(mode);
  const { visX, visY, visW, visH } = getVisibleVideoBounds(source, sourceWidth, sourceHeight);
  const canvas = document.createElement('canvas');
  const found: WasmDecodedBarcode[] = [];

  const readerOptions: ReaderOptions = {
    formats,
    tryHarder: true,
    tryRotate: true,
    tryInvert: true,
    tryDownscale: true,
    downscaleThreshold: 500,
    downscaleFactor: 2,
    maxNumberOfSymbols: 4,
    binarizer: 'LocalAverage',
  };

  const crops =
    mode === 'gci'
      ? [
          {
            sx: visX + Math.max(0, Math.round((visW - Math.min(visW, visH) * 0.85) / 2)),
            sy: visY + Math.max(0, Math.round((visH - Math.min(visW, visH) * 0.85) / 2)),
            sw: Math.max(64, Math.round(Math.min(visW, visH) * 0.85)),
            sh: Math.max(64, Math.round(Math.min(visW, visH) * 0.85)),
            maxTargetDim: 900,
          },
          { sx: visX, sy: visY, sw: visW, sh: visH, maxTargetDim: 1200 },
        ]
      : [
          {
            sx: visX + Math.max(0, Math.round((visW - visW * 0.94) / 2)),
            sy: visY + Math.max(0, Math.round((visH - visH * 0.52) / 2)),
            sw: Math.max(64, Math.round(visW * 0.94)),
            sh: Math.max(64, Math.round(visH * 0.52)),
            maxTargetDim: 1280,
          },
          { sx: visX, sy: visY, sw: visW, sh: visH, maxTargetDim: 1400 },
        ];

  try {
    for (const c of crops) {
      const sx = Math.max(0, Math.min(sourceWidth - 16, c.sx));
      const sy = Math.max(0, Math.min(sourceHeight - 16, c.sy));
      const sw = Math.max(16, Math.min(sourceWidth - sx, c.sw));
      const sh = Math.max(16, Math.min(sourceHeight - sy, c.sh));
      const imageData = drawCropToCanvas(canvas, source, sx, sy, sw, sh, c.maxTargetDim);
      if (!imageData) continue;

      const results = await readBarcodes(imageData, readerOptions);
      for (const res of results) {
        if (!res?.isValid) continue;
        const text = typeof res.text === 'string' ? res.text.trim() : '';
        if (!text || isIgnoredNonPartQrPayload(text)) continue;
        const fmt = String(res.format || '').trim();
        const isQr = /qr/i.test(fmt);
        if (mode === 'ocr_label' && isQr) continue;
        if (mode === 'gci' && fmt && !isQr) continue;
        if (!found.some((f) => f.text === text)) {
          found.push({
            text,
            format: fmt ? fmt.toUpperCase() : mode === 'gci' ? 'QR_CODE' : 'CODE_128',
          });
        }
      }
      if (found.length > 0) break;
    }
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }

  return found;
}
