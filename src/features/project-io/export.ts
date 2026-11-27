import { buildManifest } from "@/features/project-io/manifest";
import { ipc } from "@/services/ipc";
import type { Book } from "@/types/book";

export const GENERATOR = "PicToBookDisplay 1.0.0";

export type ExportErrorCode = "unresolved" | "missing";

export class ExportError extends Error {
  constructor(
    readonly code: ExportErrorCode,
    readonly details: string[] = [],
  ) {
    super(code);
    this.name = "ExportError";
  }
}

export interface ExportOptions {
  book: Book;
  embed: boolean;
  targetPath: string;
}

export interface ExportOutcome {
  embedded: boolean;
  assetCount: number;
  manifestBytes: number;
}

/**
 * Export the current book to a `.ptbook` archive.
 *
 * The project itself is never modified. Embedded exports copy the original
 * image bytes into the archive; linked exports contain the manifest only.
 */
export async function exportBook({ book, embed, targetPath }: ExportOptions): Promise<ExportOutcome> {
  const build = buildManifest(book, { embed, generator: GENERATOR });

  if (embed) {
    if (build.unresolved.length > 0) {
      throw new ExportError(
        "unresolved",
        build.unresolved.map((item) => item.fileName),
      );
    }
    const missing: string[] = [];
    for (const asset of build.assets) {
      if (!(await ipc.pathExists(asset.sourcePath))) missing.push(asset.sourcePath);
    }
    if (missing.length > 0) {
      throw new ExportError("missing", missing);
    }
  }

  const manifestJson = JSON.stringify(build.manifest, null, 2);
  await ipc.exportPtbook(targetPath, manifestJson, embed ? build.assets : []);

  return {
    embedded: embed,
    assetCount: build.assets.length,
    manifestBytes: new TextEncoder().encode(manifestJson).length,
  };
}
