import type {
  Book,
  FitMode,
  Orientation,
  PageSurface,
  PaperSize,
  PageType,
} from "@/types/book";

/** Version of the on-disk project + manifest format. */
export const PROJECT_SCHEMA_VERSION = 1;

/** `%LOCALAPPDATA%/PicToBookDisplay/library/books/<id>/project.json` */
export interface StoredProject {
  schemaVersion: number;
  savedAt: number;
  book: Book;
}

export interface LibraryBookEntry {
  id: string;
  title: string;
  paperSize: PaperSize;
  orientation: Orientation;
  pageCount: number;
  createdAt: number;
  updatedAt: number;
  /** File name (not a path) of the cached cover thumbnail. */
  coverThumbKey?: string;
}

export interface LibraryIndex {
  schemaVersion: number;
  books: LibraryBookEntry[];
}

/** A file discovered by the Rust backend. */
export interface FileInfo {
  path: string;
  name: string;
  size: number;
  modified: number;
}

/* ------------------------------------------------------------------ *
 * .ptbook manifest
 * ------------------------------------------------------------------ */

/**
 * An image reference inside a .ptbook manifest.
 * - Embedded exports set `internalPath` to `assets/<kind>/<id>.<ext>`.
 * - Linked exports carry only `fileName` (no paths, hashes or sizes).
 */
export interface ManifestAsset {
  fileName: string;
  internalPath?: string;
  /** Only present in embedded exports, so page/sticker identity survives. */
  id?: string;
}

export interface ManifestSticker {
  id: string;
  image: ManifestAsset;
  x: number;
  y: number;
  width: number;
  height: number;
  zIndex: number;
}

export interface ManifestSurface {
  type: PageType;
  image?: ManifestAsset;
  backgroundColor?: string;
  fitMode?: FitMode;
  stickers: ManifestSticker[];
}

export interface ManifestPage extends ManifestSurface {
  id: string;
}

export interface ManifestBook {
  title: string;
  paperSize: PaperSize;
  orientation: Orientation;
  defaultFitMode: FitMode;
  createdAt: number;
  updatedAt: number;
  cover: ManifestSurface;
  /** 封2 — optional so manifests from 1.0 still parse. */
  insideFrontCover?: ManifestSurface;
  pages: ManifestPage[];
  /** 封3 — optional so manifests from 1.0 still parse. */
  insideBackCover?: ManifestSurface;
  backCover: ManifestSurface;
}

export interface PtbookManifest {
  format: "ptbook";
  schemaVersion: number;
  generator: string;
  exportedAt: number;
  embedded: boolean;
  book: ManifestBook;
}

export interface ExportAssetRef {
  sourcePath: string;
  internalPath: string;
}

export interface PtbookArchiveInfo {
  manifestJson: string;
  hasAssets: boolean;
  entries: string[];
}

export interface ExtractedPtbook {
  manifestJson: string;
  hasAssets: boolean;
  assets: { internalPath: string; savedPath: string }[];
}

/* ------------------------------------------------------------------ *
 * Resource relinking
 * ------------------------------------------------------------------ */

export type ResourceStatus = "linked" | "missing" | "ambiguous";

export interface ResourceLink {
  /** Lower-cased match key (Windows file names are case-insensitive). */
  key: string;
  fileName: string;
  status: ResourceStatus;
  matches: string[];
  chosen?: string;
  /** True when the user picked the file explicitly (survives re-scans). */
  manual?: boolean;
}

export type SurfaceWithStickers = PageSurface;
