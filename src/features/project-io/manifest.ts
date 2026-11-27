import {
  isHexColor,
  normalizeFitMode,
  normalizeOrientation,
  normalizePaperSize,
} from "@/features/project-io/validate";
import { uid } from "@/lib/utils";
import {
  PROJECT_SCHEMA_VERSION,
  type ExportAssetRef,
  type ManifestAsset,
  type ManifestBook,
  type ManifestPage,
  type ManifestSticker,
  type ManifestSurface,
  type PtbookManifest,
} from "@/types/project";
import type { Book, ImageAsset, Page, PageSurface, Sticker } from "@/types/book";

export const MANIFEST_FORMAT = "ptbook" as const;
const EMBEDDED_FOLDERS = { page: "pages", sticker: "stickers" } as const;
const SAFE_EXTENSIONS = ["png", "jpg", "jpeg", "webp", "bmp"] as const;

export interface BuildManifestOptions {
  embed: boolean;
  generator: string;
  now?: number;
}

export interface MissingAsset {
  fileName: string;
  assetId: string;
}

export interface ManifestBuild {
  manifest: PtbookManifest;
  assets: ExportAssetRef[];
  /** Embedded exports only: assets without a readable local file. */
  unresolved: MissingAsset[];
}

function extensionFor(fileName: string): string {
  const ext = fileName.split(".").pop()?.toLowerCase() ?? "";
  return (SAFE_EXTENSIONS as readonly string[]).includes(ext) ? ext : "png";
}

/**
 * Build the portable manifest.
 *
 * Embedded mode maps every referenced image to `assets/<kind>/asset_NNN.ext`
 * and returns the copy list. Linked mode stores only file names: no absolute
 * paths, hashes, sizes or other resource identifiers leak into the archive.
 */
export function buildManifest(book: Book, options: BuildManifestOptions): ManifestBuild {
  const assets: ExportAssetRef[] = [];
  const unresolved: MissingAsset[] = [];
  const byPath = new Map<string, string>();
  const counters: Record<"page" | "sticker", number> = { page: 0, sticker: 0 };

  function mapAsset(asset: ImageAsset, kind: "page" | "sticker"): ManifestAsset {
    if (!options.embed) {
      return { fileName: asset.fileName };
    }
    if (!asset.localPath) {
      unresolved.push({ fileName: asset.fileName, assetId: asset.id });
      return { fileName: asset.fileName };
    }
    let internalPath = byPath.get(asset.localPath);
    if (!internalPath) {
      counters[kind] += 1;
      const number = String(counters[kind]).padStart(3, "0");
      internalPath = `assets/${EMBEDDED_FOLDERS[kind]}/asset_${number}.${extensionFor(asset.fileName)}`;
      byPath.set(asset.localPath, internalPath);
      assets.push({ sourcePath: asset.localPath, internalPath });
    }
    return { fileName: asset.fileName, internalPath, id: asset.id };
  }

  function stickerToManifest(sticker: Sticker): ManifestSticker {
    return {
      id: sticker.id,
      image: mapAsset(sticker.image, "sticker"),
      x: sticker.x,
      y: sticker.y,
      width: sticker.width,
      height: sticker.height,
      zIndex: sticker.zIndex,
    };
  }

  function surfaceToManifest(surface: PageSurface): ManifestSurface {
    const manifest: ManifestSurface = {
      type: surface.type === "image" && surface.image ? "image" : "solid",
      stickers: surface.stickers.map(stickerToManifest),
    };
    if (surface.type === "image" && surface.image) {
      manifest.image = mapAsset(surface.image, "page");
    }
    if (surface.backgroundColor) manifest.backgroundColor = surface.backgroundColor;
    if (surface.fitMode) manifest.fitMode = surface.fitMode;
    return manifest;
  }

  function pageToManifest(page: Page): ManifestPage {
    return { id: page.id, ...surfaceToManifest(page) };
  }

  const manifestBook: ManifestBook = {
    title: book.title,
    paperSize: book.paperSize,
    orientation: book.orientation,
    defaultFitMode: book.defaultFitMode,
    createdAt: book.createdAt,
    updatedAt: book.updatedAt,
    cover: surfaceToManifest(book.cover),
    insideFrontCover: surfaceToManifest(book.insideFrontCover),
    pages: book.pages.map(pageToManifest),
    insideBackCover: surfaceToManifest(book.insideBackCover),
    backCover: surfaceToManifest(book.backCover),
  };

  const manifest: PtbookManifest = {
    format: MANIFEST_FORMAT,
    schemaVersion: PROJECT_SCHEMA_VERSION,
    generator: options.generator,
    exportedAt: options.now ?? Date.now(),
    embedded: options.embed,
    book: manifestBook,
  };

  return { manifest, assets, unresolved };
}

/* ------------------------------------------------------------------ *
 * Parsing / validation
 * ------------------------------------------------------------------ */

export function isManifestAsset(value: unknown): value is ManifestAsset {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as ManifestAsset).fileName === "string" &&
    (value as ManifestAsset).fileName.length > 0
  );
}

export type ManifestErrorCode =
  | "invalidJson"
  | "notObject"
  | "notProject"
  | "noVersion"
  | "newerVersion"
  | "unsupportedVersion"
  | "noEmbeddedFlag"
  | "noBook"
  | "noPages"
  | "missingAssets";

export type ParseResult =
  | { ok: true; manifest: PtbookManifest }
  | { ok: false; error: string; code: ManifestErrorCode; detail?: string };

export function parseManifest(json: string): ParseResult {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return { ok: false, code: "invalidJson", error: "manifest.json is not valid JSON." };
  }
  if (typeof raw !== "object" || raw === null) {
    return { ok: false, code: "notObject", error: "manifest.json must contain an object." };
  }
  const record = raw as Record<string, unknown>;

  if (record.format !== MANIFEST_FORMAT) {
    return { ok: false, code: "notProject", error: "This file is not a PicToBookDisplay project." };
  }
  const version = record.schemaVersion;
  if (typeof version !== "number" || !Number.isFinite(version)) {
    return {
      ok: false,
      code: "noVersion",
      error: "The project has no valid schema version.",
    };
  }
  if (version > PROJECT_SCHEMA_VERSION) {
    return {
      ok: false,
      code: "newerVersion",
      error: `This project was created by a newer version (schema ${version}). Please update PicToBookDisplay.`,
      detail: String(version),
    };
  }
  if (version < 1) {
    return {
      ok: false,
      code: "unsupportedVersion",
      error: `Unsupported project schema version: ${version}.`,
      detail: String(version),
    };
  }
  if (typeof record.embedded !== "boolean") {
    return {
      ok: false,
      code: "noEmbeddedFlag",
      error: "The project does not declare whether its images are embedded.",
    };
  }
  const book = record.book;
  if (typeof book !== "object" || book === null) {
    return { ok: false, code: "noBook", error: "The project manifest has no book." };
  }
  const bookRecord = book as Record<string, unknown>;
  if (!Array.isArray(bookRecord.pages)) {
    return { ok: false, code: "noPages", error: "The project manifest has no page list." };
  }

  const embedded = record.embedded;
  if (embedded) {
    const missing: string[] = [];
    const visit = (value: unknown, label: string) => {
      if (!isManifestAsset(value)) return;
      if (!value.internalPath) missing.push(`${label} (${value.fileName})`);
    };
    visit((bookRecord.cover as ManifestSurface | undefined)?.image, "cover");
    visit((bookRecord.insideFrontCover as ManifestSurface | undefined)?.image, "inside front cover");
    visit((bookRecord.insideBackCover as ManifestSurface | undefined)?.image, "inside back cover");
    visit((bookRecord.backCover as ManifestSurface | undefined)?.image, "back cover");
    (bookRecord.pages as ManifestSurface[]).forEach((page, index) => {
      visit(page?.image, `page ${index + 1}`);
      (page?.stickers ?? []).forEach((sticker) =>
        visit(sticker?.image, `page ${index + 1} sticker`),
      );
    });
    if (missing.length > 0) {
      return {
        ok: false,
        code: "missingAssets",
        error: `Embedded images are missing from the manifest: ${missing.slice(0, 3).join(", ")}${missing.length > 3 ? "…" : ""}`,
        detail: missing.slice(0, 3).join(", "),
      };
    }
  }

  return { ok: true, manifest: raw as PtbookManifest };
}

export interface RequiredAsset {
  fileName: string;
  internalPath?: string;
  /** Where the reference came from, for user-facing errors. */
  origin: string;
}

/** Every image the manifest needs, de-duplicated by lower-cased file name. */
export function collectRequiredAssets(manifest: PtbookManifest): RequiredAsset[] {
  const seen = new Map<string, RequiredAsset>();
  const add = (asset: ManifestAsset | undefined, origin: string) => {
    if (!asset) return;
    const key = (asset.internalPath ?? asset.fileName).toLowerCase();
    if (seen.has(key)) return;
    seen.set(key, { fileName: asset.fileName, internalPath: asset.internalPath, origin });
  };

  const book = manifest.book;
  add(book.cover?.image, "Front cover");
  add(book.insideFrontCover?.image, "Inside front cover");
  book.pages.forEach((page, index) => {
    add(page?.image, `Page ${index + 1}`);
    (page?.stickers ?? []).forEach((sticker) => add(sticker?.image, `Page ${index + 1} sticker`));
  });
  add(book.insideBackCover?.image, "Inside back cover");
  add(book.backCover?.image, "Back cover");
  return [...seen.values()];
}

/** Rebuild a book from a manifest; `resolve` supplies a local path per asset. */
export function hydrateBook(
  manifest: PtbookManifest,
  resolvePath: (asset: ManifestAsset) => string | undefined,
  bookId: string,
): Book {
  const assetOf = (asset?: ManifestAsset): ImageAsset | undefined => {
    if (!asset) return undefined;
    const localPath = resolvePath(asset);
    const result: ImageAsset = {
      id: typeof asset.id === "string" && asset.id ? asset.id : uid("img"),
      fileName: asset.fileName,
    };
    if (localPath) result.localPath = localPath;
    return result;
  };

  const stickerOf = (sticker: ManifestSticker): Sticker => ({
    id: typeof sticker.id === "string" && sticker.id ? sticker.id : uid("stk"),
    image: assetOf(sticker.image) ?? {
      id: uid("img"),
      fileName: sticker.image?.fileName ?? "missing.png",
    },
    x: clamp01(sticker.x),
    y: clamp01(sticker.y),
    width: clampRange(sticker.width, 0.01, 1),
    height: clampRange(sticker.height, 0.01, 1),
    zIndex: Math.round(Number(sticker.zIndex) || 0),
  });

  const surfaceOf = (surface: ManifestSurface | undefined): PageSurface => {
    const image = assetOf(surface?.image);
    const stickers = Array.isArray(surface?.stickers) ? surface!.stickers.map(stickerOf) : [];
    const out: PageSurface = {
      type: surface?.type === "image" && image ? "image" : "solid",
      stickers,
    };
    if (image) out.image = image;
    out.backgroundColor = isHexColor(surface?.backgroundColor) ? surface!.backgroundColor! : "#FFFFFF";
    const fitMode = normalizeFitMode(surface?.fitMode);
    if (fitMode) out.fitMode = fitMode;
    return out;
  };

  const book = manifest.book;
  const pages: Page[] = (book.pages ?? []).map((page, index) => ({
    id: typeof page?.id === "string" && page.id ? page.id : uid(`page${index}`),
    ...surfaceOf(page),
  }));

  return {
    id: bookId,
    title: typeof book.title === "string" && book.title.trim() ? book.title.trim() : "Imported Book",
    paperSize: normalizePaperSize(book.paperSize),
    orientation: normalizeOrientation(book.orientation),
    defaultFitMode: normalizeFitMode(book.defaultFitMode) ?? "contain",
    cover: surfaceOf(book.cover),
    insideFrontCover: surfaceOf(book.insideFrontCover),
    pages,
    insideBackCover: surfaceOf(book.insideBackCover),
    backCover: surfaceOf(book.backCover),
    createdAt: Number(book.createdAt) || Date.now(),
    updatedAt: Number(book.updatedAt) || Date.now(),
  };
}

function clamp01(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return n < 0 ? 0 : n > 1 ? 1 : n;
}

function clampRange(value: unknown, min: number, max: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return min;
  return n < min ? min : n > max ? max : n;
}
