import type { FileInfo } from "@/types/project";

export type SortField = "name" | "modified";
export type SortDirection = "asc" | "desc";

export interface SortConfig {
  field: SortField;
  direction: SortDirection;
}

export const DEFAULT_SORT: SortConfig = { field: "name", direction: "asc" };

/** Natural, locale-aware comparison: 1.jpg → 2.jpg → 10.jpg. */
const collator = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: "base",
  ignorePunctuation: false,
});

export function naturalCompare(a: string, b: string): number {
  const primary = collator.compare(a, b);
  if (primary !== 0) return primary;
  // A total, stable order even when the collator considers two names equal.
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Sort a collection of image files.
 *
 * Filename sorting is natural and respects the chosen direction.
 * Time sorting uses the filesystem mtime; ties fall back to natural filename
 * order (always ascending) so the result is deterministic.
 */
export function sortFiles(files: FileInfo[], config: SortConfig): FileInfo[] {
  const { field, direction } = config;
  return [...files].sort((a, b) => {
    if (field === "modified") {
      const delta = a.modified - b.modified;
      if (delta !== 0) return direction === "asc" ? delta : -delta;
      const tie = naturalCompare(a.name, b.name);
      if (tie !== 0) return tie;
      return naturalCompare(a.path, b.path);
    }
    const byName = naturalCompare(a.name, b.name);
    if (byName !== 0) return direction === "asc" ? byName : -byName;
    return naturalCompare(a.path, b.path);
  });
}

export function hasSupportedExtension(name: string): boolean {
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  return ["png", "jpg", "jpeg", "webp", "bmp"].includes(ext);
}
