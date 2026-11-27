import {
  collectRequiredAssets,
  hydrateBook,
  parseManifest,
  type ManifestErrorCode,
  type RequiredAsset,
} from "@/features/project-io/manifest";
import { t } from "@/i18n/locale.svelte";
import { bookDir } from "@/services/app-paths";
import { ipc } from "@/services/ipc";
import { resourceKey } from "@/services/resource-linker";
import { uid } from "@/lib/utils";
import type { Book, PageSurface } from "@/types/book";
import type { PtbookManifest } from "@/types/project";

export class ImportError extends Error {
  constructor(
    message: string,
    readonly code?: ManifestErrorCode | "noAssetFolder",
  ) {
    super(message);
    this.name = "ImportError";
  }
}

function localizedManifestError(
  code: ManifestErrorCode,
  detail: string | undefined,
  fallback: string,
): string {
  const key = `manifestError.${code}` as Parameters<typeof t>[0];
  const message = t(key, detail === undefined ? {} : { detail });
  return message === key ? fallback : message;
}

export interface ArchiveInspection {
  archivePath: string;
  manifest: PtbookManifest;
  hasAssets: boolean;
  required: RequiredAsset[];
}

function normalizeInternal(path: string): string {
  return path.replace(/\\/g, "/").toLowerCase();
}

/** Read and validate the manifest of a `.ptbook` archive without extracting it. */
export async function inspectArchive(archivePath: string): Promise<ArchiveInspection> {
  const info = await ipc.inspectPtbook(archivePath);
  const parsed = parseManifest(info.manifestJson);
  if (!parsed.ok) {
    throw new ImportError(
      localizedManifestError(parsed.code, parsed.detail, parsed.error),
      parsed.code,
    );
  }
  const manifest = parsed.manifest;
  if (manifest.embedded && !info.hasAssets) {
    throw new ImportError(t("manifestError.noAssetFolder"), "noAssetFolder");
  }
  return {
    archivePath,
    manifest,
    hasAssets: info.hasAssets,
    required: collectRequiredAssets(manifest),
  };
}

/** Extract an embedded project into app storage and rebuild the book. */
export async function importEmbedded(inspection: ArchiveInspection): Promise<Book> {
  const bookId = uid("book");
  const destination = await bookDir(bookId);
  const extracted = await ipc.extractPtbook(inspection.archivePath, destination);
  const byInternalPath = new Map<string, string>();
  for (const asset of extracted.assets) {
    byInternalPath.set(normalizeInternal(asset.internalPath), asset.savedPath);
  }
  return hydrateBook(
    inspection.manifest,
    (asset) => (asset.internalPath ? byInternalPath.get(normalizeInternal(asset.internalPath)) : undefined),
    bookId,
  );
}

/** Build a book from a linked project: images are unresolved until relinked. */
export function buildLinkedDraft(inspection: ArchiveInspection): Book {
  return hydrateBook(inspection.manifest, () => undefined, uid("book"));
}

function mapSurfaceAssets(
  surface: PageSurface,
  resolve: (fileName: string) => string | undefined,
  unresolved: Set<string>,
): PageSurface {
  const next: PageSurface = { ...surface, stickers: surface.stickers.map((sticker) => ({ ...sticker })) };
  if (surface.image) {
    const path = resolve(surface.image.fileName);
    if (path) next.image = { ...surface.image, localPath: path };
    else unresolved.add(surface.image.fileName);
  }
  next.stickers = surface.stickers.map((sticker) => {
    const path = resolve(sticker.image.fileName);
    if (path) return { ...sticker, image: { ...sticker.image, localPath: path } };
    unresolved.add(sticker.image.fileName);
    return { ...sticker };
  });
  return next;
}

/** Apply relinked paths (keyed by lower-cased file name) to a draft book. */
export function applyResolvedPaths(
  book: Book,
  paths: Map<string, string>,
): { book: Book; unresolved: string[] } {
  const unresolved = new Set<string>();
  const resolve = (fileName: string) => paths.get(resourceKey(fileName));

  const next: Book = {
    ...book,
    cover: mapSurfaceAssets(book.cover, resolve, unresolved),
    backCover: mapSurfaceAssets(book.backCover, resolve, unresolved),
    pages: book.pages.map((page) => ({
      ...page,
      ...mapSurfaceAssets(page, resolve, unresolved),
      id: page.id,
    })),
  };

  return { book: next, unresolved: [...unresolved] };
}

/** Human-readable names of every image the project still needs. */
export function requiredFileNames(inspection: ArchiveInspection): string[] {
  return inspection.required.map((asset) => asset.fileName);
}
