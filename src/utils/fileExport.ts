/** 
 * Cross-platform file export helper that saves native Android exports directly
 * into the public Download/3d fictor folder through the Capacitor AssetDownload plugin.
 */
type NativeAssetDownload = {
  saveBase64(options: { filename: string; mimeType: string; base64: string }): Promise<{ uri: string; filename: string; bytes: number }>;
};

function getNativeAssetDownload(): NativeAssetDownload | null {
  if (typeof window === 'undefined') return null;
  const capacitor = (window as unknown as {
    Capacitor?: { isNativePlatform?: () => boolean; Plugins?: { AssetDownload?: NativeAssetDownload } };
  }).Capacitor;
  if (!capacitor?.isNativePlatform?.()) return null;
  return capacitor.Plugins?.AssetDownload ?? null;
}

export function isAndroidWebViewOrCapacitor(): boolean {
  if (typeof navigator === 'undefined') return false;
  const w = window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } };
  if (w.Capacitor && typeof w.Capacitor.isNativePlatform === 'function' && w.Capacitor.isNativePlatform()) {
    return true;
  }
  return /; wv\\)/i.test(navigator.userAgent);
}

export function triggerCrossPlatformDownload(blob: Blob, filename: string): void {
  const nativeDownloader = getNativeAssetDownload();
  if (nativeDownloader) {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      const base64 = dataUrl.split(',')[1] || '';
      if (!base64) {
        fallbackBlobOrDataDownload(blob, filename);
        return;
      }
      void nativeDownloader.saveBase64({
        filename,
        mimeType: blob.type || mimeTypeForFilename(filename),
        base64,
      }).catch(() => fallbackBlobOrDataDownload(blob, filename));
    };
    reader.onerror = () => fallbackBlobOrDataDownload(blob, filename);
    reader.readAsDataURL(blob);
    return;
  }

  if (isAndroidWebViewOrCapacitor() && typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      const file = new File([blob], filename, { type: blob.type || 'application/octet-stream' });
      const navWithShare = navigator as Navigator & { canShare?: (data: ShareData) => boolean };
      if (typeof navWithShare.canShare === 'function' && navWithShare.canShare({ files: [file] })) {
        void navigator.share({ files: [file], title: filename }).catch(() => fallbackBlobOrDataDownload(blob, filename));
        return;
      }
    } catch {
      // Continue with browser fallback.
    }
  }
  fallbackBlobOrDataDownload(blob, filename);
}

function mimeTypeForFilename(filename: string): string {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.glb')) return 'model/gltf-binary';
  if (lower.endsWith('.gltf')) return 'model/gltf+json';
  if (lower.endsWith('.obj')) return 'model/obj';
  if (lower.endsWith('.fbx')) return 'application/octet-stream';
  if (lower.endsWith('.mtl')) return 'model/mtl';
  if (lower.endsWith('.zip')) return 'application/zip';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  return 'application/octet-stream';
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
