import React, { useEffect, useRef, useState } from 'react';
import { Download, ExternalLink, FileText, Share2, X } from 'lucide-react';

export interface ExportFallbackPayload {
  blob: Blob;
  filename: string;
  mimeType?: string;
}

export const PDF_EXPORT_FALLBACK_EVENT = 'pallettick_pdf_export_ready';

export const PdfExportFallbackModal: React.FC = () => {
  const [payload, setPayload] = useState<ExportFallbackPayload | null>(null);
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [shareError, setShareError] = useState<string | null>(null);
  const [isSharing, setIsSharing] = useState(false);
  const activeUrlRef = useRef<string | null>(null);

  useEffect(() => {
    const revokeActive = () => {
      if (activeUrlRef.current) {
        try {
          URL.revokeObjectURL(activeUrlRef.current);
        } catch {
          // Ignore revoke failure
        }
        activeUrlRef.current = null;
      }
    };

    const handleExportReady = (event: Event) => {
      const custom = event as CustomEvent<ExportFallbackPayload>;
      const detail = custom?.detail;
      if (!detail || !(detail.blob instanceof Blob) || !detail.filename) {
        return;
      }

      revokeActive();
      const nextUrl = URL.createObjectURL(detail.blob);
      activeUrlRef.current = nextUrl;
      setBlobUrl(nextUrl);
      setPayload(detail);
      setShareError(null);
      setIsSharing(false);
    };

    window.addEventListener(PDF_EXPORT_FALLBACK_EVENT, handleExportReady);
    return () => {
      window.removeEventListener(PDF_EXPORT_FALLBACK_EVENT, handleExportReady);
      revokeActive();
    };
  }, []);

  const handleClose = () => {
    if (activeUrlRef.current) {
      try {
        URL.revokeObjectURL(activeUrlRef.current);
      } catch {
        // Ignore revoke failure
      }
      activeUrlRef.current = null;
    }
    setBlobUrl(null);
    setPayload(null);
    setShareError(null);
    setIsSharing(false);
  };

  if (!payload || !blobUrl) {
    return null;
  }

  const mimeType = payload.mimeType || payload.blob.type || 'application/pdf';
  const isPdf = mimeType === 'application/pdf' || payload.filename.toLowerCase().endsWith('.pdf');
  const fileLabel = isPdf
    ? 'PDF Report'
    : payload.filename.toLowerCase().endsWith('.zip')
    ? 'ZIP Archive'
    : 'CSV Export';

  const canUseShareSheet = (() => {
    if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') {
      return false;
    }
    if (typeof File === 'undefined') return false;
    try {
      const probeFile = new File([payload.blob], payload.filename, { type: mimeType });
      if (typeof navigator.canShare === 'function') {
        return navigator.canShare({ files: [probeFile] });
      }
      return true;
    } catch {
      return false;
    }
  })();

  const handleShareClick = async () => {
    if (!canUseShareSheet || isSharing) return;
    setShareError(null);
    setIsSharing(true);
    try {
      const file = new File([payload.blob], payload.filename, { type: mimeType });
      await navigator.share({
        files: [file],
        title: payload.filename,
      });
      handleClose();
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        setShareError('Share sheet was unavailable here. Use Open or Download below.');
      }
    } finally {
      setIsSharing(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[120] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-3 sm:p-4"
      onClick={handleClose}
      role="dialog"
      aria-modal="true"
      aria-label={`${fileLabel} Ready`}
    >
      <div
        className="w-full max-w-md rounded-2xl bg-[var(--pt-card,#15182A)] border border-[var(--pt-border,#29243D)] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3.5 border-b border-[var(--pt-border,#29243D)] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#00D979]/15 border border-[#00D979]/35 text-[#00D979] flex items-center justify-center shrink-0">
              <FileText className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-white leading-tight">{fileLabel} Ready</h3>
              <p className="text-[11px] font-mono text-[var(--pt-text-secondary,#A3A8BD)] truncate">
                {payload.filename}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="w-8 h-8 rounded-lg bg-[var(--pt-bg-secondary,#101321)] hover:bg-white/10 text-[var(--pt-text-secondary,#A3A8BD)] hover:text-white flex items-center justify-center shrink-0 cursor-pointer transition-colors"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-2.5">
          {canUseShareSheet && (
            <button
              type="button"
              onClick={handleShareClick}
              disabled={isSharing}
              className="w-full h-11 px-4 rounded-xl bg-[#00D979] hover:bg-[#00c46c] disabled:opacity-60 text-black font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              <Share2 className="w-4 h-4" />
              <span>{isSharing ? 'Opening Share Sheet...' : 'Share / Save to Files'}</span>
            </button>
          )}

          {isPdf && (
            <a
              href={blobUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={`w-full h-11 px-4 rounded-xl font-semibold text-sm flex items-center justify-center gap-2 transition-colors ${
                canUseShareSheet
                  ? 'bg-[var(--pt-bg-secondary,#101321)] hover:bg-white/10 border border-[var(--pt-border,#29243D)] text-white'
                  : 'bg-[#00D979] hover:bg-[#00c46c] text-black'
              }`}
            >
              <ExternalLink className="w-4 h-4" />
              <span>Open PDF</span>
            </a>
          )}

          <a
            href={blobUrl}
            download={payload.filename}
            rel="noopener noreferrer"
            className="w-full h-11 px-4 rounded-xl bg-[var(--pt-bg-secondary,#101321)] hover:bg-white/10 border border-[var(--pt-border,#29243D)] text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors"
          >
            <Download className="w-4 h-4" />
            <span>Download {isPdf ? 'PDF' : 'File'}</span>
          </a>

          {shareError && (
            <p className="text-[11px] font-mono text-amber-400 text-center pt-1">{shareError}</p>
          )}

          <p className="text-[11px] text-[var(--pt-text-muted,#737B94)] text-center pt-1">
            {isPdf
              ? 'Tip: On iPhone or iPad, tap Open PDF or Share to print or save to Files.'
              : 'Tap Download or Share to save this file to your device.'}
          </p>
        </div>
      </div>
    </div>
  );
};
