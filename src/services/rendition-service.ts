import { fnv1a } from "@/lib/utils";
import { fitScale, imageDimensions } from "@/lib/image-header";
import { joinPath, thumbnailsDir } from "@/services/app-paths";
import { ipc } from "@/services/ipc";
import { mimeForPath } from "@/services/image-service";
import { UrlCache, type UrlHandle } from "@/services/url-cache";

/**
 * Display renditions.
 *
 * Page scans are frequently 5000+ px wide and 20–45 MB; decoding one costs
 * ~160 MB of RGBA memory. The viewer therefore displays a downscaled WebP
 * rendition (cached on disk) and only falls back to the original for deep zoom
 * or "actual size". Stickers get a much smaller rendition because they are only
 * a few hundred pixels on screen.
 */

/**
 * Rendition size ladder.
 *
 * A sticker blown up on screen needs more pixels than the same sticker sitting
 * small on a page, so instead of one fixed size every image gets the smallest
 * ladder level that still covers its rendered size in *device* pixels. Levels
 * are generated lazily and cached, so zooming in only pays for what it shows.
 */
export const RENDITION_LADDER = [320, 640, 1024, 2048, 4096] as const;
export const MAX_RENDITION_EDGE = RENDITION_LADDER[RENDITION_LADDER.length - 1];

export function renditionEdgeFor(devicePixels: number): number {
  const target = Math.max(1, devicePixels);
  for (const edge of RENDITION_LADDER) {
    if (edge >= target) return edge;
  }
  return MAX_RENDITION_EDGE;
}

/** Fallback sizes when the rendered size is unknown (thumbnails, preloading). */
export const PAGE_RENDITION_EDGE = 2048;
export const STICKER_RENDITION_EDGE = 640;
export const THUMBNAIL_SOURCE_EDGE = 1024;

const renditionCache = new UrlCache(48);
const inflight = new Map<string, Promise<string>>();

/**
 * The turn animation owns the main thread: while a sheet is moving, rendition
 * generation waits (an in-flight one still completes).
 */
let interactive = false;
let interactiveWaiters: (() => void)[] = [];

export function setRenditionInteractive(busy: boolean): void {
  if (interactive === busy) return;
  interactive = busy;
  if (!busy) {
    const waiters = interactiveWaiters;
    interactiveWaiters = [];
    for (const wake of waiters) wake();
  }
}

function whenIdle(): Promise<void> {
  if (!interactive) return Promise.resolve();
  return new Promise<void>((resolve) => interactiveWaiters.push(resolve));
}

/** Limits concurrent generation so a 60-page book cannot decode everything at once. */
export class Semaphore {
  private active = 0;
  private waiting: (() => void)[] = [];

  constructor(private readonly limit: number) {}

  async run<T>(task: () => Promise<T>): Promise<T> {
    if (this.active >= this.limit) {
      await new Promise<void>((resolve) => this.waiting.push(resolve));
    }
    this.active += 1;
    try {
      return await task();
    } finally {
      this.active -= 1;
      const next = this.waiting.shift();
      if (next) next();
    }
  }
}

const generator = new Semaphore(1);

function renditionFileName(path: string, maxEdge: number): string {
  return `r_${fnv1a(`${path}|${maxEdge}`)}.webp`;
}

async function renditionFilePath(path: string, maxEdge: number): Promise<string> {
  const dir = joinPath(await thumbnailsDir(), "renditions");
  return joinPath(dir, renditionFileName(path, maxEdge));
}

/* ------------------------------------------------------------------ *
 * Background encoder (keeps decode + encode off the animation thread)
 * ------------------------------------------------------------------ */

interface PendingJob {
  resolve: (buffer: ArrayBuffer) => void;
  reject: (error: Error) => void;
}

class WorkerEncoder {
  private worker: Worker | null = null;
  private jobs = new Map<number, PendingJob>();
  private nextId = 1;
  private unavailable = false;

  private ensure(): Worker | null {
    if (this.unavailable || typeof Worker === "undefined") return null;
    if (this.worker) return this.worker;
    try {
      const worker = new Worker(new URL("./rendition-worker.ts", import.meta.url), {
        type: "module",
      });
      worker.onmessage = (event: MessageEvent) => {
        const data = event.data as { id: number; ok: boolean; buffer?: ArrayBuffer; error?: string };
        const job = this.jobs.get(data.id);
        if (!job) return;
        this.jobs.delete(data.id);
        if (data.ok && data.buffer) job.resolve(data.buffer);
        else job.reject(new Error(data.error ?? "worker encode failed"));
      };
      worker.onerror = () => {
        this.unavailable = true;
        for (const job of this.jobs.values()) job.reject(new Error("worker unavailable"));
        this.jobs.clear();
      };
      this.worker = worker;
      return worker;
    } catch {
      this.unavailable = true;
      return null;
    }
  }

  async encode(
    bytes: Uint8Array<ArrayBuffer>,
    mime: string,
    width: number,
    height: number,
    quality: number,
  ): Promise<ArrayBuffer> {
    const worker = this.ensure();
    if (!worker) throw new Error("worker unavailable");
    const copy = bytes.slice().buffer;
    return new Promise<ArrayBuffer>((resolve, reject) => {
      const id = this.nextId++;
      this.jobs.set(id, { resolve, reject });
      try {
        worker.postMessage({ id, buffer: copy, mime, width, height, quality }, [copy]);
      } catch (error) {
        this.jobs.delete(id);
        reject(error instanceof Error ? error : new Error(String(error)));
      }
    });
  }
}

const encoder = new WorkerEncoder();

async function encodeCanvas(canvas: HTMLCanvasElement | OffscreenCanvas, quality: number): Promise<Blob> {
  if (canvas instanceof OffscreenCanvas) {
    try {
      return await canvas.convertToBlob({ type: "image/webp", quality });
    } catch {
      // fall through to the element path
    }
  }
  const element = canvas as HTMLCanvasElement;
  const webp = await new Promise<Blob | null>((resolve) => {
    element.toBlob((blob) => resolve(blob), "image/webp", quality);
  });
  if (webp) return webp;
  const png = await new Promise<Blob | null>((resolve) => {
    element.toBlob((blob) => resolve(blob), "image/png");
  });
  if (!png) throw new Error("Could not encode rendition");
  return png;
}

/** Main-thread fallback used when a Worker is unavailable. */
async function encodeOnMainThread(
  bytes: Uint8Array<ArrayBuffer>,
  mime: string,
  width: number,
  height: number,
  quality: number,
): Promise<Blob> {
  const bitmap = await createImageBitmap(new Blob([bytes], { type: mime }), {
    resizeWidth: width,
    resizeHeight: height,
    resizeQuality: "medium",
  });
  try {
    const canvas =
      typeof OffscreenCanvas !== "undefined"
        ? new OffscreenCanvas(width, height)
        : document.createElement("canvas");
    if (canvas instanceof HTMLCanvasElement) {
      canvas.width = width;
      canvas.height = height;
    }
    const context = canvas.getContext("2d") as
      | CanvasRenderingContext2D
      | OffscreenCanvasRenderingContext2D
      | null;
    if (!context) throw new Error("no 2d context");
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "medium";
    context.drawImage(bitmap, 0, 0, width, height);
    return await encodeCanvas(canvas, quality);
  } finally {
    bitmap.close();
  }
}

/**
 * Rewrite `path` into a display-ready file. Returns the original path when the
 * image already fits inside `maxEdge`.
 */
async function createRendition(path: string, maxEdge: number): Promise<string> {
  const buffer = await ipc.readBytes(path);
  const bytes = new Uint8Array(buffer);
  const dimensions = imageDimensions(bytes);
  const scale = dimensions ? fitScale(dimensions.width, dimensions.height, maxEdge) : 1;
  if (!dimensions || scale >= 1) return path;

  const targetWidth = Math.max(1, Math.round(dimensions.width * scale));
  const targetHeight = Math.max(1, Math.round(dimensions.height * scale));
  const mime = mimeForPath(path);
  const quality = 0.9;

  let encoded: ArrayBuffer | Blob;
  try {
    encoded = await encoder.encode(bytes, mime, targetWidth, targetHeight, quality);
  } catch {
    encoded = await encodeOnMainThread(bytes, mime, targetWidth, targetHeight, quality);
  }

  const file = await renditionFilePath(path, maxEdge);
  const data = encoded instanceof Blob ? new Uint8Array(await encoded.arrayBuffer()) : new Uint8Array(encoded);
  await ipc.writeBytes(file, data);
  return file;
}

/** Ensure the on-disk rendition exists; returns its path (or the original). */
export async function ensureRenditionFile(path: string, maxEdge: number): Promise<string> {
  const key = `${path}|${maxEdge}`;
  const pending = inflight.get(key);
  if (pending) return pending;

  const task = (async () => {
    const target = await renditionFilePath(path, maxEdge);
    if (await ipc.pathExists(target)) return target;
    await whenIdle();
    return generator.run(async () => {
      // A turn may have started while this task waited for a free slot.
      await whenIdle();
      return createRendition(path, maxEdge);
    });
  })().finally(() => inflight.delete(key));

  inflight.set(key, task);
  return task;
}

/** Blob URL of the rendition, reference counted like the originals. */
export function acquireRendition(path: string, maxEdge: number): UrlHandle {
  const key = `r|${path}|${maxEdge}`;
  return renditionCache.acquire(key, async () => {
    const file = await ensureRenditionFile(path, maxEdge);
    const buffer = await ipc.readBytes(file);
    return URL.createObjectURL(new Blob([buffer], { type: mimeForPath(file) }));
  });
}

/** Warm both the encoded file and the browser's decoded image cache. */
export function preloadRendition(path: string, maxEdge: number): void {
  const handle = acquireRendition(path, maxEdge);
  handle.url
    .then(async (url) => {
      const image = new Image();
      image.decoding = "async";
      image.src = url;
      await image.decode().catch(() => undefined);
    })
    .catch(() => undefined)
    .finally(() => handle.release());
}

/** Test/诊断 helper: drop every cached rendition URL. */
export function releaseAllRenditions(): void {
  renditionCache.clear();
}
