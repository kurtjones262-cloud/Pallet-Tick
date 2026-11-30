/**
 * PalletTrack Application-Wide Camera & Scanner Management Layer
 *
 * Centralises:
 * 1. Task-specific camera profiles (GCI QR Fast 720p, Laser Central 1D Barcode 1080p, OCR Label High-Detail 1080p).
 * 2. Multi-lens rear camera ranking (prioritising primary wide PDAF sensor on devices like Samsung S25 Ultra).
 * 3. Continuous autofocus, continuous auto-exposure, continuous white-balance, and in-place resolution switching
 *    without tearing down the active MediaStream.
 * 4. Native BarcodeDetector capability inspection (verifying format support for QR vs 1D Code-128/Code-39).
 * 5. Still-frame / uploaded-file barcode & QR fast-path detection for manual shutter capture and gallery imports.
 * 6. Application-wide real-time camera & decoder diagnostics telemetry.
 */

import { isIgnoredNonPartQrPayload } from './ignoredQrCodes';

export type ScanMode = 'laser_central' | 'gci' | 'ocr_label';

export interface CameraProfileConfig {
  mode: ScanMode;
  profileId: 'gci_qr_fast' | 'laser_central_1d_hd' | 'ocr_label_1080p_sharp';
  profileLabel: string;
  idealWidth: number;
  idealHeight: number;
  minWidth: number;
  minHeight: number;
  idealFrameRate: number;
  minFrameRate: number;
  scanIntervalMs: number;
  scanFrequencyHz: number;
  nativeFormats: string[];
  requiredFormats: string[];
  enableBackgroundOcr: boolean;
  ocrIntervalMs: number | null;
}

export const CAMERA_PROFILES: Record<ScanMode, CameraProfileConfig> = {
  gci: {
    mode: 'gci',
    profileId: 'gci_qr_fast',
    profileLabel: 'GCI QR Fast (720p @ 30fps)',
    idealWidth: 1280,
    idealHeight: 720,
    minWidth: 640,
    minHeight: 480,
    idealFrameRate: 30,
    minFrameRate: 24,
    scanIntervalMs: 45,
    scanFrequencyHz: 22.2,
    nativeFormats: ['qr_code'],
    requiredFormats: ['qr_code'],
    enableBackgroundOcr: false,
    ocrIntervalMs: null,
  },
  laser_central: {
    mode: 'laser_central',
    profileId: 'laser_central_1d_hd',
    profileLabel: 'Laser Central 1D HD (1080p @ 30fps)',
    idealWidth: 1920,
    idealHeight: 1080,
    minWidth: 1280,
    minHeight: 720,
    idealFrameRate: 30,
    minFrameRate: 24,
    scanIntervalMs: 60,
    scanFrequencyHz: 16.7,
    nativeFormats: [
      'code_128',
      'code_39',
      'code_93',
      'codabar',
      'ean_13',
      'ean_8',
      'itf',
      'upc_a',
      'upc_e',
      'qr_code',
      'data_matrix',
      'pdf417',
    ],
    requiredFormats: ['code_128', 'code_39'],
    enableBackgroundOcr: false,
    ocrIntervalMs: null,
  },
  ocr_label: {
    mode: 'ocr_label',
    profileId: 'ocr_label_1080p_sharp',
    profileLabel: 'OCR Label HD (1080p @ 30fps + Unsharp)',
    idealWidth: 1920,
    idealHeight: 1080,
    minWidth: 1280,
    minHeight: 720,
    idealFrameRate: 24,
    minFrameRate: 15,
    scanIntervalMs: 85,
    scanFrequencyHz: 11.8,
    nativeFormats: [
      'code_128',
      'code_39',
      'code_93',
      'ean_13',
      'itf',
      'upc_a',
      'qr_code',
      'data_matrix',
    ],
    requiredFormats: ['code_128', 'qr_code'],
    enableBackgroundOcr: true,
    ocrIntervalMs: 1350,
  },
};

export interface CameraScannerDiagnostics {
  activeMode: ScanMode;
  cameraProfile: string;
  cameraDeviceLabel: string;
  cameraDeviceId: string;
  resolution: string;
  frameRate: number;
  supportedFocusModes: string[];
  activeFocusMode: string;
  supportedExposureModes: string[];
  activeExposureMode: string;
  supportedWhiteBalanceModes: string[];
  activeWhiteBalanceMode: string;
  decoderEngine: string;
  scanFrequencyHz: number;
  scanIntervalMs: number;
  avgDecodeMs: number;
  lastDecodeMs: number;
  lastRecognitionTimeMs: number | null;
  lastRecognitionTimestamp: string | null;
  decodeAttemptsBeforeMatch: number;
  totalDecodeAttempts: number;
  singleFlightActive: boolean;
  concurrentDecodersCount: number;
  multipleDecodersActive: boolean;
  streamStatus: 'idle' | 'initializing' | 'active' | 'reconfiguring' | 'fallback_file' | 'error';
  zoomSupported: boolean;
  zoomMin: number;
  zoomMax: number;
  zoomCurrent: number;
  torchSupported: boolean;
}

export function createInitialDiagnostics(mode: ScanMode = 'gci'): CameraScannerDiagnostics {
  const profile = CAMERA_PROFILES[mode];
  return {
    activeMode: mode,
    cameraProfile: profile.profileLabel,
    cameraDeviceLabel: 'Initializing...',
    cameraDeviceId: '',
    resolution: '0x0',
    frameRate: 0,
    supportedFocusModes: [],
    activeFocusMode: 'unknown',
    supportedExposureModes: [],
    activeExposureMode: 'unknown',
    supportedWhiteBalanceModes: [],
    activeWhiteBalanceMode: 'unknown',
    decoderEngine: 'detecting...',
    scanFrequencyHz: profile.scanFrequencyHz,
    scanIntervalMs: profile.scanIntervalMs,
    avgDecodeMs: 0,
    lastDecodeMs: 0,
    lastRecognitionTimeMs: null,
    lastRecognitionTimestamp: null,
    decodeAttemptsBeforeMatch: 0,
    totalDecodeAttempts: 0,
    singleFlightActive: false,
    concurrentDecodersCount: 0,
    multipleDecodersActive: false,
    streamStatus: 'idle',
    zoomSupported: false,
    zoomMin: 1,
    zoomMax: 1,
    zoomCurrent: 1,
    torchSupported: false,
  };
}

/**
 * Detects whether the current browser is running on iOS / iPadOS WebKit (iPhone, iPad, iPod).
 */
export function isIosWebKitDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const platform = (navigator as any).platform || '';
  const maxTouchPoints = navigator.maxTouchPoints || 0;
  return (
    /iPad|iPhone|iPod/i.test(ua) ||
    (/Mac/i.test(platform) && maxTouchPoints > 1)
  );
}

/**
 * Ranks available videoinput devices so the best rear camera is selected first:
 * - On Apple iPhones (iOS 15–18+), prioritises "Back Triple Camera", "Back Dual Wide Camera", or "Back Dual Camera"
 *   ahead of single "Back Camera" because iOS virtual fusion cameras automatically engage the ultra-wide macro lens
 *   for close-up 1D barcodes and QR labels (whereas single "Back Camera" cannot focus closer than ~20-25cm).
 * - On Android multi-camera phones (e.g. Samsung S25 Ultra), prioritises the primary rear wide PDAF sensor ("camera2 0, facing back").
 * - Filters out uninitialised devices with empty deviceId (returned by iOS Safari before permission is granted).
 */
export function rankRearVideoDevices(devices: MediaDeviceInfo[]): MediaDeviceInfo[] {
  const videoDevices = devices.filter(
    (d) => d.kind === 'videoinput' && typeof d.deviceId === 'string' && d.deviceId.trim().length > 0
  );
  if (videoDevices.length <= 1) return videoDevices;

  const scoreDevice = (device: MediaDeviceInfo, index: number): number => {
    const label = (device.label || '').toLowerCase();
    let score = 0;

    // Exclude or heavily penalize front/selfie cameras
    if (/\b(front|user|selfie|facetime|true\s*depth)\b/i.test(label)) {
      return -1000;
    }

    // Reward rear/environment indicators
    if (/\b(back|rear|environment|world)\b/i.test(label)) {
      score += 100;
    }

    // On Apple iPhones, virtual multi-camera fusion devices ("Back Triple Camera", "Back Dual Wide Camera", "Back Dual Camera")
    // provide automatic macro focus switching for close-up barcode & QR scanning.
    if (/\b(back\s+triple\s+camera|back\s+dual\s+wide\s+camera|back\s+dual\s+camera|triple\s+camera|dual\s+wide\s+camera)\b/i.test(label)) {
      score += 90;
    } else if (/\b(ultra[\s-]?wide|uw|0\.5x|0\.6x)\b/i.test(label)) {
      // Penalize standalone auxiliary ultra-wide lenses
      score -= 60;
    }

    if (/\b(tele|telephoto|periscope|3x|5x|10x|zoom)\b/i.test(label)) {
      score -= 50;
    }
    if (/\b(macro|depth|tof|bokeh|virtual|desk\s*view|continuity)\b/i.test(label)) {
      score -= 80;
    }

    // On Android Chrome (e.g. Samsung S25 Ultra), "camera2 0, facing back" is the primary main sensor
    if (/\b(camera2?\s*0|main|primary|wide|1x|back\s+camera)\b/i.test(label) && !/ultra|dual|triple/i.test(label)) {
      score += 50;
    }

    // Prefer earlier enumeration index among equal rear candidates
    score -= index * 2;
    return score;
  };

  return [...videoDevices]
    .map((device, index) => ({ device, score: scoreDevice(device, index) }))
    .filter((entry) => entry.score > -500)
    .sort((a, b) => b.score - a.score)
    .map((entry) => entry.device);
}

/**
 * Builds prioritized MediaStreamConstraints for opening the rear camera in the given scan mode.
 */
export function buildCameraStreamConstraints(
  mode: ScanMode,
  preferredDeviceId?: string
): MediaStreamConstraints[] {
  const profile = CAMERA_PROFILES[mode];
  const isIos = isIosWebKitDevice();
  const baseAdvanced: Record<string, any>[] = [
    { focusMode: 'continuous' },
    { exposureMode: 'continuous' },
    { whiteBalanceMode: 'continuous' },
  ];

  const constraintsList: MediaStreamConstraints[] = [];

  if (preferredDeviceId && preferredDeviceId.trim().length > 0) {
    constraintsList.push({
      audio: false,
      video: isIos
        ? {
            deviceId: { exact: preferredDeviceId },
            width: { ideal: profile.idealWidth },
            height: { ideal: profile.idealHeight },
          }
        : ({
            deviceId: { exact: preferredDeviceId },
            width: { ideal: profile.idealWidth, min: profile.minWidth },
            height: { ideal: profile.idealHeight, min: profile.minHeight },
            frameRate: { ideal: profile.idealFrameRate, min: profile.minFrameRate },
            advanced: baseAdvanced,
          } as any),
    });
  }

  // Primary environment constraint with profile resolution
  constraintsList.push({
    audio: false,
    video: isIos
      ? {
          facingMode: { ideal: 'environment' },
          width: { ideal: profile.idealWidth },
          height: { ideal: profile.idealHeight },
        }
      : ({
          facingMode: { ideal: 'environment' },
          width: { ideal: profile.idealWidth, min: profile.minWidth },
          height: { ideal: profile.idealHeight, min: profile.minHeight },
          frameRate: { ideal: profile.idealFrameRate, min: profile.minFrameRate },
          advanced: baseAdvanced,
        } as any),
  });

  // Fallback environment constraint with standard 720p ideal
  constraintsList.push({
    audio: false,
    video: {
      facingMode: { ideal: 'environment' },
      width: { ideal: 1280 },
      height: { ideal: 720 },
    },
  });

  // Broadest environment fallback
  constraintsList.push({
    audio: false,
    video: { facingMode: 'environment' },
  });

  // Final any-camera fallback (e.g. desktop webcam)
  constraintsList.push({
    audio: false,
    video: true,
  });

  return constraintsList;
}

export interface AppliedTrackConfiguration {
  cameraProfile: string;
  cameraDeviceLabel: string;
  cameraDeviceId: string;
  resolution: string;
  frameRate: number;
  supportedFocusModes: string[];
  activeFocusMode: string;
  supportedExposureModes: string[];
  activeExposureMode: string;
  supportedWhiteBalanceModes: string[];
  activeWhiteBalanceMode: string;
  zoomSupported: boolean;
  zoomMin: number;
  zoomMax: number;
  zoomCurrent: number;
  torchSupported: boolean;
}

/**
 * Inspects the active MediaStreamTrack capabilities, applies the mode's resolution profile
 * (skipping post-start dimension renegotiation on iOS Safari WebKit so the live video stream never stalls),
 * and enables continuous autofocus, continuous auto-exposure, and continuous white-balance.
 */
export async function applyCameraProfileToTrack(
  track: MediaStreamTrack,
  mode: ScanMode,
  requestedZoom?: number,
  allowResolutionChange: boolean = false
): Promise<AppliedTrackConfiguration> {
  const profile = CAMERA_PROFILES[mode];
  const isIos = isIosWebKitDevice();
  const rawCapabilities: any =
    typeof track.getCapabilities === 'function' ? track.getCapabilities() : {};
  const initialSettings: any =
    typeof track.getSettings === 'function' ? track.getSettings() : {};

  const supportedFocusModes: string[] = Array.isArray(rawCapabilities?.focusMode)
    ? rawCapabilities.focusMode
    : [];
  const supportedExposureModes: string[] = Array.isArray(rawCapabilities?.exposureMode)
    ? rawCapabilities.exposureMode
    : [];
  const supportedWhiteBalanceModes: string[] = Array.isArray(rawCapabilities?.whiteBalanceMode)
    ? rawCapabilities.whiteBalanceMode
    : [];

  // 1. Apply mode resolution & frameRate constraints in-place only when explicitly switching modes on non-iOS
  // (On iOS Safari WebKit, calling applyConstraints({ width, height }) after stream start can freeze the video track)
  if (typeof track.applyConstraints === 'function') {
    if (
      !isIos &&
      (allowResolutionChange ||
        !initialSettings?.width ||
        initialSettings.width !== profile.idealWidth ||
        initialSettings.height !== profile.idealHeight)
    ) {
      try {
        await track.applyConstraints({
          width: { ideal: profile.idealWidth },
          height: { ideal: profile.idealHeight },
          frameRate: { ideal: profile.idealFrameRate },
        } as any);
      } catch {
        // Ignore if hardware locks resolution after stream start
      }
    }

    // 2. Apply continuous autofocus, exposure, white-balance, and optional hardware zoom
    const advancedPatch: Record<string, any> = {};

    if (supportedFocusModes.includes('continuous')) {
      advancedPatch.focusMode = 'continuous';
    } else if (supportedFocusModes.includes('single-shot')) {
      advancedPatch.focusMode = 'single-shot';
    }

    if (supportedExposureModes.includes('continuous')) {
      advancedPatch.exposureMode = 'continuous';
    }

    if (supportedWhiteBalanceModes.includes('continuous')) {
      advancedPatch.whiteBalanceMode = 'continuous';
    }

    const zoomCap = rawCapabilities?.zoom;
    const zoomSupported =
      zoomCap !== undefined &&
      (typeof zoomCap === 'number' ||
        (typeof zoomCap === 'object' && typeof zoomCap.max === 'number' && zoomCap.max > 1));

    if (zoomSupported && typeof requestedZoom === 'number') {
      const zMin = typeof zoomCap === 'object' && typeof zoomCap.min === 'number' ? zoomCap.min : 1;
      const zMax = typeof zoomCap === 'object' && typeof zoomCap.max === 'number' ? zoomCap.max : 4;
      advancedPatch.zoom = Math.min(zMax, Math.max(zMin, requestedZoom));
    }

    if (Object.keys(advancedPatch).length > 0) {
      try {
        await track.applyConstraints({ advanced: [advancedPatch] } as any);
      } catch {
        try {
          await track.applyConstraints(advancedPatch as any);
        } catch {
          if (advancedPatch.focusMode) {
            try {
              await track.applyConstraints({
                advanced: [{ focusMode: advancedPatch.focusMode }],
              } as any);
            } catch {
              // Ignore
            }
          }
        }
      }
    } else if (!isIos) {
      // Unadvertised focusMode hint for Android mobile WebViews that accept focusMode without listing it
      try {
        await track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] } as any);
      } catch {
        // Ignore if unsupported
      }
    }
  }

  const finalSettings: any =
    typeof track.getSettings === 'function' ? track.getSettings() : initialSettings;

  const zoomCap = rawCapabilities?.zoom;
  const zoomSupported =
    zoomCap !== undefined &&
    (typeof zoomCap === 'number' ||
      (typeof zoomCap === 'object' && typeof zoomCap.max === 'number' && zoomCap.max > 1));
  const zoomMin =
    zoomSupported && typeof zoomCap === 'object' && typeof zoomCap.min === 'number'
      ? zoomCap.min
      : 1;
  const zoomMax =
    zoomSupported && typeof zoomCap === 'object' && typeof zoomCap.max === 'number'
      ? Math.min(zoomCap.max, 5)
      : 1;
  const zoomCurrent =
    typeof finalSettings?.zoom === 'number' ? finalSettings.zoom : zoomMin;

  const activeFocusMode =
    finalSettings?.focusMode ||
    (supportedFocusModes.includes('continuous')
      ? 'continuous'
      : supportedFocusModes[0] || 'auto-hardware');
  const activeExposureMode =
    finalSettings?.exposureMode ||
    (supportedExposureModes.includes('continuous')
      ? 'continuous'
      : supportedExposureModes[0] || 'auto');
  const activeWhiteBalanceMode =
    finalSettings?.whiteBalanceMode ||
    (supportedWhiteBalanceModes.includes('continuous')
      ? 'continuous'
      : supportedWhiteBalanceModes[0] || 'auto');

  const width = finalSettings?.width || profile.idealWidth;
  const height = finalSettings?.height || profile.idealHeight;
  const frameRate = Math.round(finalSettings?.frameRate || profile.idealFrameRate);

  return {
    cameraProfile: profile.profileLabel,
    cameraDeviceLabel: track.label || 'Rear Environment Camera',
    cameraDeviceId: finalSettings?.deviceId || '',
    resolution: `${width}x${height}`,
    frameRate,
    supportedFocusModes,
    activeFocusMode,
    supportedExposureModes,
    activeExposureMode,
    supportedWhiteBalanceModes,
    activeWhiteBalanceMode,
    zoomSupported,
    zoomMin,
    zoomMax,
    zoomCurrent,
    torchSupported: Boolean(rawCapabilities?.torch),
  };
}

/**
 * Triggers a non-destructive autofocus pulse on the active video track (single-shot -> continuous)
 * to immediately recover sharp focus when the phone distance changes or the user taps the viewfinder.
 */
export async function triggerCameraRefocusPulse(track: MediaStreamTrack | null): Promise<string> {
  if (!track || typeof track.applyConstraints !== 'function') {
    return 'auto-hardware';
  }

  try {
    const capabilities: any =
      typeof track.getCapabilities === 'function' ? track.getCapabilities() : {};
    const focusModes: string[] = Array.isArray(capabilities?.focusMode)
      ? capabilities.focusMode
      : [];

    if (focusModes.includes('single-shot') && focusModes.includes('continuous')) {
      await track.applyConstraints({ advanced: [{ focusMode: 'single-shot' }] } as any);
      await new Promise((resolve) => setTimeout(resolve, 140));
      await track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] } as any);
      return 'continuous (refocused)';
    }

    if (focusModes.includes('continuous')) {
      await track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] } as any);
      return 'continuous (refocused)';
    }

    if (focusModes.includes('single-shot')) {
      await track.applyConstraints({ advanced: [{ focusMode: 'single-shot' }] } as any);
      return 'single-shot (pulsed)';
    }

    if (!isIosWebKitDevice()) {
      await track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] } as any);
    }
    return 'continuous';
  } catch {
    return 'auto-hardware';
  }
}

/**
 * Creates a hardware-accelerated native BarcodeDetector for the given ScanMode, verifying that
 * the browser supports the required barcode formats for that mode.
 * On iOS / iPadOS WebKit, native BarcodeDetector is skipped because WebKit's experimental Shape Detection
 * silently returns empty results on live WebRTC <video> elements or lacks verified 1D barcode support.
 */
export async function createVerifiedNativeBarcodeDetector(
  mode: ScanMode
): Promise<{ detector: any | null; engineName: string; supportedFormats: string[] }> {
  if (isIosWebKitDevice()) {
    return {
      detector: null,
      engineName: 'ZXing-C++ WASM (iOS WebKit)',
      supportedFormats: [],
    };
  }

  const BarcodeDetectorCtor =
    typeof window !== 'undefined' ? (window as any).BarcodeDetector : undefined;

  if (!BarcodeDetectorCtor) {
    return {
      detector: null,
      engineName: 'ZXing Canvas HD (1D+2D)',
      supportedFormats: [],
    };
  }

  const profile = CAMERA_PROFILES[mode];
  let advertisedFormats: string[] = [];

  if (typeof BarcodeDetectorCtor.getSupportedFormats === 'function') {
    try {
      const formats = await BarcodeDetectorCtor.getSupportedFormats();
      if (Array.isArray(formats)) {
        advertisedFormats = formats;
      }
    } catch {
      advertisedFormats = [];
    }
  }

  // Require getSupportedFormats() to explicitly confirm required formats so unverified experimental
  // implementations never hijack the scanner loop.
  if (advertisedFormats.length === 0) {
    return {
      detector: null,
      engineName: 'ZXing Canvas HD (1D+2D)',
      supportedFormats: [],
    };
  }

  const effectiveFormats = profile.nativeFormats.filter((f) => advertisedFormats.includes(f));
  const hasRequiredFormats = profile.requiredFormats.every((req) =>
    effectiveFormats.includes(req)
  );

  if (!hasRequiredFormats || effectiveFormats.length === 0) {
    return {
      detector: null,
      engineName: 'ZXing Canvas HD (1D+2D)',
      supportedFormats: advertisedFormats,
    };
  }

  try {
    const detector = new BarcodeDetectorCtor({ formats: effectiveFormats });
    const engineName =
      mode === 'gci'
        ? 'BarcodeDetector (Native QR) + ZXing'
        : mode === 'laser_central'
        ? `BarcodeDetector (Native 1D+2D [${effectiveFormats.length}]) + ZXing`
        : 'BarcodeDetector (1D+2D) + ZXing + OCR';
    return {
      detector,
      engineName,
      supportedFormats: effectiveFormats,
    };
  } catch {
    return {
      detector: null,
      engineName: 'ZXing Canvas HD (1D+2D)',
      supportedFormats: [],
    };
  }
}

/**
 * Configures ZXing's TRY_HARDER hint on an Html5Qrcode instance's underlying ZXing decoder.
 * Setting tryHarder=false keeps pure-JS fallback fast (~40-80ms) on normal frames,
 * while tryHarder=true can be toggled on periodic recovery passes without freezing every frame.
 */
export function setZxingTryHarderOnScanner(scannerInstance: any, tryHarder: boolean): void {
  try {
    const qrcodeShim = scannerInstance?.qrcode;
    const decoders = [qrcodeShim?.primaryDecoder, qrcodeShim?.secondaryDecoder].filter(Boolean);
    for (const dec of decoders) {
      if (dec?.hints instanceof Map) {
        // ZXing DecodeHintType.TRY_HARDER is numeric enum 3
        if (dec.hints.has(3)) {
          dec.hints.set(3, tryHarder);
        } else {
          for (const [key, val] of dec.hints.entries()) {
            if (typeof val === 'boolean') {
              dec.hints.set(key, tryHarder);
            }
          }
        }
      }
    }
  } catch {
    // Ignore internal structure differences
  }
}

export function enableZxingTryHarderOnScanner(scannerInstance: any): void {
  setZxingTryHarderOnScanner(scannerInstance, true);
}

/**
 * Applies fast 1D/2D barcode contrast normalization to a canvas in-place
 * (stretching dark bars toward 0 and light paper spaces toward 255) to help ZXing
 * decode low-contrast or glare-affected 1D barcodes and QR codes on mobile cameras.
 */
export function normalizeCanvasContrastForBarcodeInPlace(canvas: HTMLCanvasElement): void {
  const w = canvas.width;
  const h = canvas.height;
  if (w < 16 || h < 16) return;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return;

  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;
  const numPixels = w * h;
  const hist = new Uint32Array(256);

  for (let i = 0; i < numPixels; i++) {
    const idx = i * 4;
    const lum = (data[idx] * 77 + data[idx + 1] * 150 + data[idx + 2] * 29) >> 8;
    hist[lum]++;
  }

  const lowTarget = Math.max(1, Math.floor(numPixels * 0.02));
  const highTarget = Math.floor(numPixels * 0.95);
  let cum = 0;
  let pLow = 0;
  let pHigh = 255;

  for (let v = 0; v < 256; v++) {
    cum += hist[v];
    if (cum <= lowTarget) pLow = v;
    if (cum <= highTarget) pHigh = v;
  }

  const range = Math.max(40, pHigh - pLow);
  for (let i = 0; i < numPixels; i++) {
    const idx = i * 4;
    const lum = (data[idx] * 77 + data[idx + 1] * 150 + data[idx + 2] * 29) >> 8;
    const stretched = Math.min(255, Math.max(0, Math.round(((lum - pLow) * 255) / range)));
    data[idx] = stretched;
    data[idx + 1] = stretched;
    data[idx + 2] = stretched;
  }

  ctx.putImageData(imgData, 0, 0);
}

/**
 * Decodes 1D barcodes and 2D QR codes from a given source (HTMLVideoElement, HTMLCanvasElement, ImageBitmap, or HTMLImageElement)
 * using an Html5Qrcode / ZXing decoder instance across multiple aspect-correct crops (center guide region,
 * horizontal 1D barcode band, contrast-enhanced pass, and full frame).
 */
export async function decodeSourceWithZxingCanvasCrops(
  source: HTMLVideoElement | HTMLCanvasElement | HTMLImageElement | ImageBitmap,
  sourceWidth: number,
  sourceHeight: number,
  mode: ScanMode,
  zxingDecodeCanvasFn: (canvas: HTMLCanvasElement) => Promise<string | null>,
  workCanvas?: HTMLCanvasElement,
  passIndex: number = 0
): Promise<string[]> {
  if (sourceWidth < 16 || sourceHeight < 16) return [];

  const canvas = workCanvas || document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return [];

  // Calculate visible area if source is a live <video> with object-fit: cover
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

  interface CropSpec {
    sx: number;
    sy: number;
    sw: number;
    sh: number;
    maxTargetDim: number;
    enhanceContrast?: boolean;
  }

  const crops: CropSpec[] = [];
  const phase = passIndex % 3;

  if (mode === 'gci') {
    const sqSize = Math.max(64, Math.round(Math.min(visW, visH) * 0.84));
    const sqX = visX + Math.max(0, Math.round((visW - sqSize) / 2));
    const sqY = visY + Math.max(0, Math.round((visH - sqSize) / 2));

    // Process ONE optimized crop per live frame tick to avoid main-thread stalls on mobile WebKit
    if (phase === 0) {
      crops.push({ sx: sqX, sy: sqY, sw: sqSize, sh: sqSize, maxTargetDim: 520 });
    } else if (phase === 1) {
      crops.push({ sx: visX, sy: visY, sw: visW, sh: visH, maxTargetDim: 680 });
    } else {
      crops.push({
        sx: sqX,
        sy: sqY,
        sw: sqSize,
        sh: sqSize,
        maxTargetDim: 560,
        enhanceContrast: true,
      });
    }
  } else {
    const bandW = Math.max(64, Math.round(visW * 0.94));
    const bandH = Math.max(64, Math.round(visH * 0.5));
    const bandX = visX + Math.max(0, Math.round((visW - bandW) / 2));
    const bandY = visY + Math.max(0, Math.round((visH - bandH) / 2));

    if (phase === 0) {
      crops.push({ sx: bandX, sy: bandY, sw: bandW, sh: bandH, maxTargetDim: 860 });
    } else if (phase === 1) {
      const fullH = Math.max(64, Math.round(visH * 0.84));
      const fullY = visY + Math.max(0, Math.round((visH - fullH) / 2));
      crops.push({ sx: visX, sy: fullY, sw: visW, sh: fullH, maxTargetDim: 820 });
    } else {
      crops.push({
        sx: bandX,
        sy: bandY,
        sw: bandW,
        sh: bandH,
        maxTargetDim: 860,
        enhanceContrast: true,
      });
    }
  }

  const hits: string[] = [];

  try {
    for (const crop of crops) {
      const sx = Math.max(0, Math.min(sourceWidth - 16, crop.sx));
      const sy = Math.max(0, Math.min(sourceHeight - 16, crop.sy));
      const sw = Math.max(16, Math.min(sourceWidth - sx, crop.sw));
      const sh = Math.max(16, Math.min(sourceHeight - sy, crop.sh));

      const maxDim = Math.max(sw, sh);
      const scale = maxDim > crop.maxTargetDim ? crop.maxTargetDim / maxDim : 1;
      const tw = Math.max(32, Math.round((sw * scale) / 2) * 2);
      const th = Math.max(32, Math.round((sh * scale) / 2) * 2);

      // Avoid reallocating WebKit GPU IOSurface buffers when dimensions already match
      if (canvas.width !== tw || canvas.height !== th) {
        canvas.width = tw;
        canvas.height = th;
      }
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'low';
      ctx.drawImage(source, sx, sy, sw, sh, 0, 0, tw, th);

      if (crop.enhanceContrast) {
        normalizeCanvasContrastForBarcodeInPlace(canvas);
      }

      try {
        const decodedText = await zxingDecodeCanvasFn(canvas);
        const cleaned = typeof decodedText === 'string' ? decodedText.trim() : '';
        if (cleaned && !isIgnoredNonPartQrPayload(cleaned) && !hits.includes(cleaned)) {
          hits.push(cleaned);
          break;
        }
      } catch {
        // No barcode in this crop; proceed to next crop
      }
    }
  } finally {
    if (!workCanvas) {
      canvas.width = 0;
      canvas.height = 0;
    }
  }

  return hits;
}

/**
 * Fast single-frame barcode/QR decoder for manual shutter captures and gallery/file uploads.
 * Runs native BarcodeDetector first when supported, and automatically falls back to multi-crop
 * ZXing (Html5Qrcode) canvas decoding so iPhones and iOS Safari decode still frames and uploaded photos reliably.
 */
export async function decodeStillImageOrVideoFrameBarcodes(
  source: HTMLVideoElement | HTMLCanvasElement | File | string,
  mode: ScanMode
): Promise<{ rawValues: string[]; elapsedMs: number; engineUsed: string }> {
  const t0 = performance.now();
  const effectiveMode = mode === 'gci' ? 'gci' : 'laser_central';
  const { detector, engineName } = await createVerifiedNativeBarcodeDetector(effectiveMode);

  let imageSource: HTMLVideoElement | HTMLCanvasElement | HTMLImageElement | ImageBitmap | null =
    null;
  let sourceWidth = 0;
  let sourceHeight = 0;

  try {
    if (typeof HTMLVideoElement !== 'undefined' && source instanceof HTMLVideoElement) {
      imageSource = source;
      sourceWidth = source.videoWidth || 1280;
      sourceHeight = source.videoHeight || 720;
    } else if (typeof HTMLCanvasElement !== 'undefined' && source instanceof HTMLCanvasElement) {
      imageSource = source;
      sourceWidth = source.width;
      sourceHeight = source.height;
    } else if (typeof File !== 'undefined' && source instanceof File) {
      const img = await loadImageElementFromSource(source);
      imageSource = img;
      sourceWidth = img.naturalWidth || img.width || 1200;
      sourceHeight = img.naturalHeight || img.height || 900;
    } else if (typeof source === 'string') {
      const img = await loadImageElementFromSource(source);
      imageSource = img;
      sourceWidth = img.naturalWidth || img.width || 1200;
      sourceHeight = img.naturalHeight || img.height || 900;
    }
  } catch {
    return {
      rawValues: [],
      elapsedMs: Number((performance.now() - t0).toFixed(1)),
      engineUsed: 'none',
    };
  }

  if (!imageSource) {
    return {
      rawValues: [],
      elapsedMs: Number((performance.now() - t0).toFixed(1)),
      engineUsed: 'none',
    };
  }

  const rawValues: string[] = [];

  // 1. Try verified Native BarcodeDetector first if available (Android Chrome / Desktop)
  if (detector) {
    try {
      const detections = await detector.detect(imageSource);
      if (Array.isArray(detections)) {
        for (const d of detections) {
          const val = typeof d?.rawValue === 'string' ? d.rawValue.trim() : '';
          if (val && !isIgnoredNonPartQrPayload(val) && !rawValues.includes(val)) {
            rawValues.push(val);
          }
        }
      }
      if (rawValues.length > 0) {
        return {
          rawValues,
          elapsedMs: Number((performance.now() - t0).toFixed(1)),
          engineUsed: engineName,
        };
      }
    } catch {
      // Fall through to ZXing Canvas decoder
    }
  }

  // 2. Ultra-Fast C++ WebAssembly ZXing decoder (Primary on Apple iOS Safari / WebKit)
  if (typeof window !== 'undefined') {
    try {
      const wasmMod = await import('./zxingWasmDecoder');
      const wasmHits = await wasmMod.decodeStillSourceWithZxingWasm(
        imageSource,
        sourceWidth,
        sourceHeight,
        effectiveMode
      );
      for (const hit of wasmHits) {
        if (hit.text && !rawValues.includes(hit.text)) {
          rawValues.push(hit.text);
        }
      }
      if (rawValues.length > 0) {
        return {
          rawValues,
          elapsedMs: Number((performance.now() - t0).toFixed(1)),
          engineUsed: 'ZXing-C++ WASM (1D+2D)',
        };
      }
    } catch {
      // Fall through to pure-JS ZXing fallback
    }
  }

  // 3. Secondary Fallback: Multi-crop JS ZXing Canvas decoder (1D Code-128/Code-39/EAN/UPC + 2D QR)
  try {
    const html5QrModule = await import('html5-qrcode');
    const { Html5Qrcode, Html5QrcodeSupportedFormats } = html5QrModule;
    const formats =
      effectiveMode === 'gci'
        ? [Html5QrcodeSupportedFormats.QR_CODE]
        : [
            Html5QrcodeSupportedFormats.CODE_128,
            Html5QrcodeSupportedFormats.CODE_39,
            Html5QrcodeSupportedFormats.CODE_93,
            Html5QrcodeSupportedFormats.CODABAR,
            Html5QrcodeSupportedFormats.EAN_13,
            Html5QrcodeSupportedFormats.EAN_8,
            Html5QrcodeSupportedFormats.ITF,
            Html5QrcodeSupportedFormats.UPC_A,
            Html5QrcodeSupportedFormats.UPC_E,
            Html5QrcodeSupportedFormats.QR_CODE,
            Html5QrcodeSupportedFormats.DATA_MATRIX,
            Html5QrcodeSupportedFormats.PDF_417,
          ];

    // Create an offscreen container if needed for Html5Qrcode decoder initialization
    let tempHost = document.getElementById('pt-offscreen-zxing-host');
    if (!tempHost) {
      tempHost = document.createElement('div');
      tempHost.id = 'pt-offscreen-zxing-host';
      tempHost.style.display = 'none';
      document.body.appendChild(tempHost);
    }

    const tempScanner: any = new Html5Qrcode('pt-offscreen-zxing-host', {
      formatsToSupport: formats,
      verbose: false,
      useBarCodeDetectorIfSupported: false,
    });
    enableZxingTryHarderOnScanner(tempScanner);

    const decodeFn = async (c: HTMLCanvasElement): Promise<string | null> => {
      const res = await tempScanner.qrcode.decodeAsync(c);
      return typeof res?.text === 'string' ? res.text : null;
    };

    // Run both standard and contrast-enhanced passes on the still frame
    for (let pass = 0; pass <= 1; pass++) {
      const hits = await decodeSourceWithZxingCanvasCrops(
        imageSource,
        sourceWidth,
        sourceHeight,
        effectiveMode,
        decodeFn,
        undefined,
        pass
      );
      for (const h of hits) {
        if (!rawValues.includes(h)) rawValues.push(h);
      }
      if (rawValues.length > 0) break;
    }

    return {
      rawValues,
      elapsedMs: Number((performance.now() - t0).toFixed(1)),
      engineUsed: 'ZXing Canvas HD (1D+2D)',
    };
  } catch {
    return {
      rawValues,
      elapsedMs: Number((performance.now() - t0).toFixed(1)),
      engineUsed: engineName,
    };
  }
}

function loadImageElementFromSource(source: File | string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    let objectUrl: string | null = null;
    const publishUrl = (url: string) => {
      const img = new Image();
      if (/^https?:\/\//i.test(url)) {
        img.crossOrigin = 'anonymous';
      }
      img.onload = () => {
        if (objectUrl) {
          try {
            URL.revokeObjectURL(objectUrl);
          } catch {
            // Ignore
          }
        }
        resolve(img);
      };
      img.onerror = (err) => {
        if (objectUrl) {
          try {
            URL.revokeObjectURL(objectUrl);
          } catch {
            // Ignore
          }
        }
        reject(err);
      };
      img.src = url;
    };

    if (typeof source === 'string') {
      publishUrl(source);
      return;
    }

    objectUrl = URL.createObjectURL(source);
    publishUrl(objectUrl);
  });
}
