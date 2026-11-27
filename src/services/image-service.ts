import { imageDimensions } from "@/lib/image-header";
import { ipc } from "@/services/ipc";
import { UrlCache, type UrlHandle } from "@/services/url-cache";

const MIME_BY_EXTENSION: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  bmp: "image/bmp",
};

export function mimeForPath(path: string): string {
  const ext = path.split(".").pop()?.toLowerCase() ?? "";
  return MIME_BY_EXTENSION[ext] ?? "application/octet-stream";
}

/**
 * A small pool of decoded originals. Scans can be 20–45 MB (≈160 MB decoded),
 * so only a handful are ever held: renditions cover normal viewing and the
 * original is needed for rendition generation or deep zoom.
 */
const originalCache = new UrlCache(4);

export function loadImageElement(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.decoding = "async";
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Could not decode image"));
    image.src = url;
  });
}

async function createOriginalUrl(path: string): Promise<string> {
  const buffer = await ipc.readBytes(path);
  const blob = new Blob([buffer], { type: mimeForPath(path) });
  const url = URL.createObjectURL(blob);
  const image = new Image();
  image.decoding = "async";
  image.src = url;
  try {
    await image.decode();
  } catch {
    // Some BMP/WebP variants reject decode() yet still paint; fall through and
    // let the <img> element report the failure instead.
  }
  return url;
}

export function acquireOriginal(path: string): UrlHandle {
  return originalCache.acquire(path, () => createOriginalUrl(path));
}

export function preloadOriginal(path: string): void {
  originalCache.preload(path, () => createOriginalUrl(path));
}

export function isOriginalCached(path: string): boolean {
  return originalCache.has(path);
}

/**
 * Intrinsic size of an image, read from its header.
 *
 * Decoding a 5400 x 7670 scan just to learn its dimensions would cost ~160 MB,
 * so the header parser is used first and decoding stays the fallback.
 */
export async function imageSize(path: string): Promise<{ width: number; height: number }> {
  try {
    const buffer = await ipc.readBytes(path);
    const parsed = imageDimensions(new Uint8Array(buffer));
    if (parsed) return { width: parsed.width, height: parsed.height };
  } catch {
    // fall through to decoding
  }
  const handle = acquireOriginal(path);
  try {
    const url = await handle.url;
    const image = await loadImageElement(url);
    return { width: image.naturalWidth, height: image.naturalHeight };
  } finally {
    handle.release();
  }
}

/** Free every cached object URL (used when closing a book). */
export function releaseAllOriginals(): void {
  originalCache.clear();
}
