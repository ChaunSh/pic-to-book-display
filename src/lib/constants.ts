import type { FitMode, Orientation, PaperSize } from "@/types/book";

export interface PaperDimensions {
  /** Portrait width in millimetres. */
  width: number;
  /** Portrait height in millimetres. */
  height: number;
}

/** ISO / North-American / Chinese paper presets, all stored portrait-first. */
export const PAPER_SIZES: Record<PaperSize, PaperDimensions> = {
  A3: { width: 297, height: 420 },
  A4: { width: 210, height: 297 },
  A5: { width: 148, height: 210 },
  A6: { width: 105, height: 148 },
  B4: { width: 250, height: 353 },
  B5: { width: 176, height: 250 },
  Letter: { width: 215.9, height: 279.4 },
  Legal: { width: 215.9, height: 355.6 },
  // Chinese 16-开 (trimmed sheet sizes):
  // 正度 16 开 (standard 16K) and 大度 16 开 (large 16K).
  "16K": { width: 185, height: 260 },
  Large16K: { width: 210, height: 285 },
};

export const PAPER_SIZE_ORDER: PaperSize[] = [
  "A3",
  "A4",
  "A5",
  "A6",
  "B4",
  "B5",
  "Letter",
  "Legal",
  "16K",
  "Large16K",
];

export const FIT_MODES: FitMode[] = ["contain", "cover", "fill"];

export const ORIENTATIONS: Orientation[] = ["portrait", "landscape"];

/** Page dimensions in mm for a paper size + orientation. */
export function paperDimensions(paper: PaperSize, orientation: Orientation): PaperDimensions {
  const base = PAPER_SIZES[paper] ?? PAPER_SIZES.A4;
  return orientation === "portrait"
    ? { width: base.width, height: base.height }
    : { width: base.height, height: base.width };
}

/** Page width / height, e.g. A4 portrait ≈ 0.7071. */
export function pageAspectRatio(paper: PaperSize, orientation: Orientation): number {
  const { width, height } = paperDimensions(paper, orientation);
  return width / height;
}

export const DEFAULT_PAGE_BACKGROUND = "#FFFFFF";
export const DEFAULT_SOLID_PAGE_BACKGROUND = "#F4EFE6";
export const SUPPORTED_IMAGE_EXTENSIONS = ["png", "jpg", "jpeg", "webp", "bmp"] as const;

export const SVG_STICKER_MAX = 0.9;
export const STICKER_MIN_SIZE = 0.03;

export const DEFAULT_STICKER_SIZE = 0.28;
