/** Core data model. Mirrors the PRD's TypeScript interfaces exactly. */

export type FitMode = "contain" | "cover" | "fill";

export type PaperSize =
  | "A3"
  | "A4"
  | "A5"
  | "A6"
  | "B4"
  | "B5"
  | "Letter"
  | "Legal"
  | "16K"
  | "Large16K";

export type Orientation = "portrait" | "landscape";

export type PageType = "image" | "solid";

/** Reading direction is fixed for the whole application (LTR). */
export const READING_DIRECTION = "ltr" as const;

export interface ImageAsset {
  id: string;
  fileName: string;
  /** Runtime-only reference to a local file. Never written to non-embedded exports. */
  localPath?: string;
}

export interface Sticker {
  id: string;
  image: ImageAsset;
  /** Normalized 0..1 coordinates relative to the page, origin at the top-left. */
  x: number;
  y: number;
  width: number;
  height: number;
  zIndex: number;
}

/** Shared surface shape for interior pages, front cover and back cover. */
export interface PageSurface {
  type: PageType;
  image?: ImageAsset;
  backgroundColor?: string;
  fitMode?: FitMode;
  stickers: Sticker[];
}

export interface Page extends PageSurface {
  id: string;
}

export interface Book {
  id: string;
  title: string;

  paperSize: PaperSize;
  orientation: Orientation;

  defaultFitMode: FitMode;

  cover: PageSurface;
  /** 封2 — inside of the front cover; left surface of the first spread. */
  insideFrontCover: PageSurface;
  pages: Page[];
  /** 封3 — inside of the back cover; closed by the back cover. */
  insideBackCover: PageSurface;
  backCover: PageSurface;

  createdAt: number;
  updatedAt: number;
}
