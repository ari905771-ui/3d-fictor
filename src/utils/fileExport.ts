/**
 * Cross-platform file export helper that works on desktop browsers, mobile Chrome,
 * standalone PWAs, and Android WebView / Capacitor APKs without broken blob downloads.
 */
export function isAndroidWebViewOrCapacitor(): boolean {
  if (typeof navigator === 'undefined') return false;
  const w = window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } };
  if (w.Capacitor && typeof w.Capacitor.isNativePlatform === 'function' && w.Capacitor.isNativePlatform()) {
    return true;
  }
  return /; wv\)/i.test(navigator.userAgent);
}

export function triggerCrossPlatformDownload(blob: Blob, filename: string): void {
  if (isAndroidWebViewOrCapacitor() && typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      const file = new File([blob], filename, { type: blob.type || 'application/octet-stream' });
      const navWithShare = navigator as Navigator & {
        canShare?: (data: ShareData) => boolean;
      };
      if (typeof navWithShare.canShare === 'function' && navWithShare.canShare({ files: [file] })) {
        void navigator.share({ files: [file], title: filename }).catch(() => {
          fallbackBlobOrDataDownload(blob, filename);
        });
        return;
      }
    } catch {
      // Fallback below
    }
  }
  fallbackBlobOrDataDownload(blob, filename);
}

function fallbackBlobOrDataDownload(blob: Blob, filename: string): void {
  if (isAndroidWebViewOrCapacitor()) {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) return;
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    };
    reader.readAsDataURL(blob);
    return;
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1200);
}
