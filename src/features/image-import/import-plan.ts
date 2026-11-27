import { DEFAULT_SOLID_PAGE_BACKGROUND } from "@/lib/constants";
import { uid } from "@/lib/utils";
import { sortFiles, type SortConfig } from "@/features/image-import/sorting";
import type { FitMode, Page } from "@/types/book";
import type { FileInfo } from "@/types/project";

export type ImportMode = "sequential" | "odd-even";

export type PlanRow =
  | { pageNumber: number; kind: "image"; file: FileInfo }
  | { pageNumber: number; kind: "blank"; reason: "missing-odd" | "missing-even" };

export type PlanWarning =
  | { code: "no-odd" }
  | { code: "no-even" }
  | { code: "blanks"; count: number };

export interface ImportPlan {
  mode: ImportMode;
  rows: PlanRow[];
  warnings: PlanWarning[];
}

export function buildSequentialPlan(files: FileInfo[], sort: SortConfig): ImportPlan {
  const sorted = sortFiles(files, sort);
  return {
    mode: "sequential",
    rows: sorted.map((file, index) => ({ pageNumber: index + 1, kind: "image", file }) as PlanRow),
    warnings: [],
  };
}

/**
 * Merge odd-page and even-page collections.
 *
 * Odd images fill pages 1, 3, 5 …; even images fill 2, 4, 6 …  Missing slots
 * become explicit blank placeholders so the preview matches what will be
 * imported.
 */
export function buildOddEvenPlan(
  oddFiles: FileInfo[],
  evenFiles: FileInfo[],
  sort: SortConfig,
): ImportPlan {
  const odd = sortFiles(oddFiles, sort);
  const even = sortFiles(evenFiles, sort);
  const total = Math.max(odd.length * 2 - 1, even.length * 2, 0);
  const rows: PlanRow[] = [];

  for (let pageNumber = 1; pageNumber <= total; pageNumber++) {
    if (pageNumber % 2 === 1) {
      const file = odd[(pageNumber - 1) / 2];
      rows.push(
        file
          ? { pageNumber, kind: "image", file }
          : { pageNumber, kind: "blank", reason: "missing-odd" },
      );
    } else {
      const file = even[pageNumber / 2 - 1];
      rows.push(
        file
          ? { pageNumber, kind: "image", file }
          : { pageNumber, kind: "blank", reason: "missing-even" },
      );
    }
  }

  const warnings: PlanWarning[] = [];
  if (odd.length === 0 && even.length > 0) {
    warnings.push({ code: "no-odd" });
  }
  if (even.length === 0 && odd.length > 0) {
    warnings.push({ code: "no-even" });
  }
  const blanks = rows.filter((row) => row.kind === "blank").length;
  if (blanks > 0) {
    warnings.push({ code: "blanks", count: blanks });
  }

  return { mode: "odd-even", rows, warnings };
}

export interface PlanSummary {
  total: number;
  images: number;
  blanks: number;
  duplicates: string[];
}

export function summarizePlan(plan: ImportPlan): PlanSummary {
  const seen = new Map<string, number>();
  let images = 0;
  let blanks = 0;
  for (const row of plan.rows) {
    if (row.kind === "blank") {
      blanks += 1;
    } else {
      images += 1;
      const key = row.file.path.toLowerCase();
      seen.set(key, (seen.get(key) ?? 0) + 1);
    }
  }
  const duplicates = [...seen.entries()]
    .filter(([, count]) => count > 1)
    .map(([path]) => path);
  return { total: plan.rows.length, images, blanks, duplicates };
}

export function createPageForFile(file: FileInfo, fitMode: FitMode): Page {
  return {
    id: uid("page"),
    type: "image",
    image: { id: uid("img"), fileName: file.name, localPath: file.path },
    backgroundColor: "#FFFFFF",
    fitMode,
    stickers: [],
  };
}

export function createBlankPage(fitMode: FitMode, color = DEFAULT_SOLID_PAGE_BACKGROUND): Page {
  return {
    id: uid("page"),
    type: "solid",
    backgroundColor: color,
    fitMode,
    stickers: [],
  };
}

/** Convert an import plan into the concrete page array that will be committed. */
export function planToPages(plan: ImportPlan, fitMode: FitMode): Page[] {
  return plan.rows.map((row) =>
    row.kind === "image" ? createPageForFile(row.file, fitMode) : createBlankPage(fitMode),
  );
}

export function rowLabel(row: PlanRow): string {
  if (row.kind === "blank") {
    return row.reason === "missing-odd" ? "Blank (odd collection ended)" : "Blank (even collection ended)";
  }
  return row.file.name;
}
