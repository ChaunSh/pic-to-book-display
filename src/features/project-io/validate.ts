import { FIT_MODES, PAPER_SIZE_ORDER } from "@/lib/constants";
import { clamp, uid } from "@/lib/utils";
import type {
  Book,
  FitMode,
  ImageAsset,
  Orientation,
  Page,
  PageSurface,
  PageType,
  PaperSize,
  Sticker,
} from "@/types/book";

/**
 * Defensive normalization for anything read from disk, an archive, or a
 * clipboard. A malformed field must never break the viewer: it is either
 * clamped to a valid value or replaced by a safe default.
 */

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asString(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

function asNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function unit(value: unknown, fallback: number): number {
  const n = asNumber(value);
  return n === undefined ? fallback : clamp(n, 0, 1);
}

export function isHexColor(value: unknown): value is string {
  return typeof value === "string" && /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(value);
}

export function normalizeFitMode(value: unknown): FitMode | undefined {
  return FIT_MODES.includes(value as FitMode) ? (value as FitMode) : undefined;
}

export function normalizePaperSize(value: unknown): PaperSize {
  return PAPER_SIZE_ORDER.includes(value as PaperSize) ? (value as PaperSize) : "A4";
}

export function normalizeOrientation(value: unknown): Orientation {
  return value === "landscape" ? "landscape" : "portrait";
}

export function normalizeAsset(raw: unknown): ImageAsset | null {
  if (!isRecord(raw)) return null;
  const fileName = asString(raw.fileName) ?? "";
  if (!fileName.trim()) return null;
  const asset: ImageAsset = { id: asString(raw.id) ?? uid("img"), fileName };
  const localPath = asString(raw.localPath);
  if (localPath) asset.localPath = localPath;
  return asset;
}

export function normalizeSticker(raw: unknown): Sticker | null {
  if (!isRecord(raw)) return null;
  const image = normalizeAsset(raw.image);
  if (!image) return null;
  const width = clamp(asNumber(raw.width) ?? 0.2, 0.01, 1);
  const height = clamp(asNumber(raw.height) ?? 0.2, 0.01, 1);
  return {
    id: asString(raw.id) ?? uid("stk"),
    image,
    x: clamp(asNumber(raw.x) ?? 0.1, -1, 2),
    y: clamp(asNumber(raw.y) ?? 0.1, -1, 2),
    width,
    height,
    zIndex: Math.round(asNumber(raw.zIndex) ?? 0),
  };
}

export function normalizeSurface(raw: unknown, fallbackColor = "#FFFFFF"): PageSurface {
  const record = isRecord(raw) ? raw : {};
  const type: PageType = record.type === "image" ? "image" : "solid";
  const image = normalizeAsset(record.image) ?? undefined;
  const surface: PageSurface = {
    type: type === "image" && image ? "image" : "solid",
    stickers: Array.isArray(record.stickers)
      ? record.stickers.map(normalizeSticker).filter((s): s is Sticker => s !== null)
      : [],
  };
  if (image) surface.image = image;
  const background = isHexColor(record.backgroundColor) ? record.backgroundColor : fallbackColor;
  surface.backgroundColor = background;
  const fitMode = normalizeFitMode(record.fitMode);
  if (fitMode) surface.fitMode = fitMode;
  return surface;
}

export function normalizePage(raw: unknown, index: number): Page {
  const surface = normalizeSurface(raw, "#FFFFFF");
  return {
    id: isRecord(raw) && asString(raw.id) ? (asString(raw.id) as string) : uid(`page${index}`),
    ...surface,
  };
}

/** Returns a valid Book or `null` when the payload is unusable. */
export function normalizeBook(
  raw: unknown,
  fallback: { id?: string; title?: string } = {},
): Book | null {
  if (!isRecord(raw)) return null;
  const pagesRaw = Array.isArray(raw.pages) ? raw.pages : [];
  const now = Date.now();
  const title = asString(raw.title)?.trim() || fallback.title || "Untitled Book";
  return {
    id: asString(raw.id) || fallback.id || uid("book"),
    title,
    paperSize: normalizePaperSize(raw.paperSize),
    orientation: normalizeOrientation(raw.orientation),
    defaultFitMode: normalizeFitMode(raw.defaultFitMode) ?? "contain",
    cover: normalizeSurface(raw.cover, "#FFFFFF"),
    // Books saved before 1.1 have no inside covers: they get blank white ones.
    insideFrontCover: normalizeSurface(raw.insideFrontCover, "#FFFFFF"),
    pages: pagesRaw.map((page, index) => normalizePage(page, index)),
    insideBackCover: normalizeSurface(raw.insideBackCover, "#FFFFFF"),
    backCover: normalizeSurface(raw.backCover, "#FFFFFF"),
    createdAt: asNumber(raw.createdAt) ?? now,
    updatedAt: asNumber(raw.updatedAt) ?? now,
  };
}

export function isBook(value: unknown): value is Book {
  return normalizeBook(value) !== null;
}

/** Deep clone with fresh ids (used by "Duplicate book"). */
export function cloneBook(book: Book, titleOverride?: string): Book {
  const cloneAsset = (asset: ImageAsset): ImageAsset => ({ ...asset, id: uid("img") });
  const cloneSurface = (surface: PageSurface): PageSurface => ({
    ...surface,
    image: surface.image ? cloneAsset(surface.image) : undefined,
    stickers: surface.stickers.map((sticker) => ({
      ...sticker,
      id: uid("stk"),
      image: cloneAsset(sticker.image),
    })),
  });
  return {
    ...book,
    id: uid("book"),
    title: titleOverride ?? `${book.title} copy`,
    cover: cloneSurface(book.cover),
    insideFrontCover: cloneSurface(book.insideFrontCover),
    backCover: cloneSurface(book.backCover),
    insideBackCover: cloneSurface(book.insideBackCover),
    pages: book.pages.map((page) => ({
      ...cloneSurface(page),
      id: uid("page"),
    })),
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
}
