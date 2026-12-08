/**
 * Runtime and native platform environment detection for PalletTick.
 * PalletTick uses local IndexedDB storage with an offline docket queue and Gemini-first vision OCR.
 */

export function isCapacitorNativeRuntime(): boolean {
  if (typeof window === 'undefined') return false;

  const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  if (cap && typeof cap.isNativePlatform === 'function' && cap.isNativePlatform()) {
    return true;
  }

  const { protocol, hostname, port } = window.location;
  if (protocol === 'capacitor:' || protocol === 'ionic:' || protocol === 'file:') {
    return true;
  }

  // Capacitor Android WebView serves local assets from https://localhost or http://localhost with no port
  if (hostname === 'localhost' && !port) {
    return true;
  }

  return false;
}

export const DEFAULT_CLOUDFLARE_WORKER_URL = 'https://pallet-tick.kurtjones262.workers.dev';

export function resolveApiUrl(path: string): string {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env || {};

  // In Capacitor Android/iOS native runtime, always route to the deployed Cloudflare Worker
  if (isCapacitorNativeRuntime()) {
    const nativeWorkerBase =
      env.VITE_CLOUDFLARE_WORKER_URL ||
      env.VITE_WORKER_URL ||
      env.VITE_API_BASE_URL ||
      DEFAULT_CLOUDFLARE_WORKER_URL;
    return `${nativeWorkerBase.trim().replace(/\/+$/, '')}${normalizedPath}`;
  }

  // In a web browser, if running on the AI Studio sandbox/preview server (localhost:3000 or *.run.app)
  // or directly on the Cloudflare Worker / Pages origin, use same-origin relative /api/* paths
  // so the web app uses its own server's GEMINI_API_KEY and routes.
  if (typeof window !== 'undefined') {
    const host = (window.location.hostname || '').toLowerCase();
    const isSameOriginBackendHost =
      (host === 'localhost' && Boolean(window.location.port)) ||
      host === '127.0.0.1' ||
      host.endsWith('.run.app') ||
      host.endsWith('.workers.dev') ||
      host.endsWith('.pages.dev') ||
      host.endsWith('.trycloudflare.com');
    if (isSameOriginBackendHost) {
      return normalizedPath;
    }
  }

  const workerBase =
    env.VITE_CLOUDFLARE_WORKER_URL ||
    env.VITE_WORKER_URL ||
    env.VITE_API_BASE_URL;

  if (workerBase && workerBase.trim().length > 0) {
    return `${workerBase.trim().replace(/\/+$/, '')}${normalizedPath}`;
  }

  return normalizedPath;
}
