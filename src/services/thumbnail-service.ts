import { DEFAULT_PAGE_BACKGROUND } from "@/lib/constants";
import { fnv1a } from "@/lib/utils";
import { thumbnailPath } from "@/services/app-paths";
import { ipc } from "@/services/ipc";
import { loadImageElement } from "@/services/image-service";
import {
  acquireRendition,
  Semaphore,
  STICKER_RENDITION_EDGE,
  THUMBNAIL_SOURCE_EDGE,
} from "@/services/rendition-service";
import { UrlCache, type UrlHandle } from "@/services/url-cache";
import type { FitMode, PageSurface } from "@/types/book";

/**
 * Canvas-generated thumbnails.
 *
 * Every thumbnail is a cached PNG on disk under `cache/thumbnails`, keyed by a
 * hash of the surface content, so editing a page produces a new file instead of
 * a stale image. Originals are never modified or replaced by a thumbnail.
 */

const surfaceCache = new UrlCache(500);
const fileCache = new UrlCache(120);
const pending = new Map<string, Promise<void>>();
/** A page rail with 60 scans must not decode 60 originals at once. */
const renderLimiter = new Semaphore(2);

export const PAGE_THUMB_HEIGHT = 320;
export const RAIL_THUMB_HEIGHT = 260;
export const PREVIEW_THUMB_HEIGHT = 128;

function round(n: number): number {
  return Math.round(n * 10000) / 10000;
}

export function surfaceSignature(surface: PageSurface, aspect: number, height: number): string {
  return JSON.stringify([
    surface.type,
    surface.image?.localPath ?? surface.image?.fileName ?? "",
    surface.fitMode ?? "",
    surface.backgroundColor ?? "",
    aspect.toFixed(5),
    height,
    [...surface.stickers]
      .sort((a, b) => a.zIndex - b.zIndex)
      .map((s) => [
        s.image.localPath ?? s.image.fileName,
        round(s.x),
        round(s.y),
        round(s.width),
        round(s.height),
        s.zIndex,
      ]),
  ]);
}

export function surfaceThumbKey(
  surfaceKey: string,
  surface: PageSurface,
  aspect: number,
  height = PAGE_THUMB_HEIGHT,
): string {
  return `t_${fnv1a(`${surfaceKey}|${surfaceSignature(surface, aspect, height)}`)}.png`;
}

function backgroundFor(surface: PageSurface): string {
  return surface.backgroundColor ?? DEFAULT_PAGE_BACKGROUND;
}

function drawFitted(
  ctx: CanvasRenderingContext2D,
  image: HTMLImageElement,
  fit: FitMode,
  width: number,
  height: number,
): void {
  const iw = image.naturalWidth || width;
  const ih = image.naturalHeight || height;
  if (fit === "fill") {
    ctx.drawImage(image, 0, 0, width, height);
    return;
  }
  const scale = fit === "cover" ? Math.max(width / iw, height / ih) : Math.min(width / iw, height / ih);
  const dw = iw * scale;
  const dh = ih * scale;
  ctx.drawImage(image, (width - dw) / 2, (height - dh) / 2, dw, dh);
}

function drawMissing(ctx: CanvasRenderingContext2D, width: number, height: number): void {
  ctx.fillStyle = "#EFE8F6";
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = "#B9AECB";
  ctx.lineWidth = Math.max(2, width / 60);
  const pad = width / 5;
  ctx.strokeRect(pad, height / 3, width - pad * 2, height / 3);
  ctx.beginPath();
  ctx.moveTo(pad, height * 0.62);
  ctx.lineTo(width / 2, height * 0.42);
  ctx.lineTo(width - pad, height * 0.62);
  ctx.stroke();
}

async function renderSurface(
  surface: PageSurface,
  aspect: number,
  height: number,
): Promise<Uint8Array> {
  const width = Math.max(1, Math.round(height * aspect));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D is unavailable");

  ctx.fillStyle = backgroundFor(surface);
  ctx.fillRect(0, 0, width, height);

  if (surface.type === "image" && surface.image?.localPath) {
    const handle = acquireRendition(surface.image.localPath, THUMBNAIL_SOURCE_EDGE);
    try {
      const url = await handle.url;
      const image = await loadImageElement(url);
      drawFitted(ctx, image, surface.fitMode ?? "contain", width, height);
    } catch {
      drawMissing(ctx, width, height);
    } finally {
      handle.release();
    }
  }

  const stickers = [...surface.stickers].sort((a, b) => a.zIndex - b.zIndex);
  for (const sticker of stickers) {
    if (!sticker.image.localPath) continue;
    const handle = acquireRendition(sticker.image.localPath, STICKER_RENDITION_EDGE);
    try {
      const url = await handle.url;
      const image = await loadImageElement(url);
      ctx.drawImage(
        image,
        sticker.x * width,
        sticker.y * height,
        Math.max(1, sticker.width * width),
        Math.max(1, sticker.height * height),
      );
    } catch {
      // A missing sticker image is skipped; the page thumbnail stays valid.
    } finally {
      handle.release();
    }
  }

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (result) => (result ? resolve(result) : reject(new Error("Thumbnail encoding failed"))),
      "image/png",
    );
  });
  return new Uint8Array(await blob.arrayBuffer());
}

async function ensureThumbFile(
  key: string,
  surface: PageSurface,
  aspect: number,
  height: number,
): Promise<void> {
  const existing = pending.get(key);
  if (existing) return existing;

  const task = (async () => {
    const filePath = await thumbnailPath(key);
    if (await ipc.pathExists(filePath)) return;
    const bytes = await renderLimiter.run(() => renderSurface(surface, aspect, height));
    await ipc.writeBytes(filePath, bytes);
  })().finally(() => pending.delete(key));

  pending.set(key, task);
  return task;
}

function blobUrlLoader(filePath: string) {
  return async (): Promise<string> => {
    const buffer = await ipc.readBytes(filePath);
    return URL.createObjectURL(new Blob([buffer], { type: "image/png" }));
  };
}

/** Generate (or reuse) the on-disk thumbnail for a surface and return its key. */
export async function ensureSurfaceThumbnailKey(
  surfaceKey: string,
  surface: PageSurface,
  aspect: number,
  height = PAGE_THUMB_HEIGHT,
): Promise<string> {
  const key = surfaceThumbKey(surfaceKey, surface, aspect, height);
  await ensureThumbFile(key, surface, aspect, height);
  return key;
}

/** Cached, on-disk thumbnail for a page surface. */
export function acquireSurfaceThumbnail(
  surfaceKey: string,
  surface: PageSurface,
  aspect: number,
  height = PAGE_THUMB_HEIGHT,
): UrlHandle {
  const key = surfaceThumbKey(surfaceKey, surface, aspect, height);
  return surfaceCache.acquire(key, async () => {
    await ensureThumbFile(key, surface, aspect, height);
    const filePath = await thumbnailPath(key);
    return blobUrlLoader(filePath)();
  });
}

/** Cached thumbnail that is already known by its file name (library cards). */
export function acquireThumbnailByKey(key: string): UrlHandle {
  return surfaceCache.acquire(key, async () => {
    const filePath = await thumbnailPath(key);
    return blobUrlLoader(filePath)();
  });
}

export async function thumbnailExists(key: string): Promise<boolean> {
  return ipc.pathExists(await thumbnailPath(key));
}

/** In-memory thumbnail for an arbitrary local image (import preview). */
export function acquireFileThumbnail(
  path: string,
  modified: number,
  height = PREVIEW_THUMB_HEIGHT,
): UrlHandle {
  const key = `f_${path}|${modified}|${height}`;
  return fileCache.acquire(key, async () => {
    const handle = acquireRendition(path, 512);
    try {
      const url = await handle.url;
      const image = await loadImageElement(url);
      const aspect = (image.naturalWidth || 1) / (image.naturalHeight || 1);
      const width = Math.max(1, Math.round(height * aspect));
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Canvas 2D is unavailable");
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(0, 0, width, height);
      drawFitted(ctx, image, "contain", width, height);
      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (result) => (result ? resolve(result) : reject(new Error("Thumbnail failed"))),
          "image/png",
        );
      });
      return URL.createObjectURL(blob);
    } finally {
      handle.release();
    }
  });
}
