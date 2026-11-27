import { DEFAULT_PAGE_BACKGROUND, DEFAULT_SOLID_PAGE_BACKGROUND } from "@/lib/constants";
import { uid } from "@/lib/utils";
import type { Book, FitMode, Orientation, PageSurface, PaperSize } from "@/types/book";

export interface CreateBookOptions {
  title?: string;
  paperSize?: PaperSize;
  orientation?: Orientation;
  defaultFitMode?: FitMode;
}

export function createSolidSurface(color = DEFAULT_PAGE_BACKGROUND): PageSurface {
  return {
    type: "solid",
    backgroundColor: color,
    stickers: [],
  };
}

/** A new, empty book: white covers, white inside covers, no interior pages. */
export function createBook(options: CreateBookOptions = {}): Book {
  const now = Date.now();
  return {
    id: uid("book"),
    title: options.title?.trim() || "Untitled Book",
    paperSize: options.paperSize ?? "A4",
    orientation: options.orientation ?? "portrait",
    defaultFitMode: options.defaultFitMode ?? "contain",
    cover: createSolidSurface(DEFAULT_PAGE_BACKGROUND),
    insideFrontCover: createSolidSurface(DEFAULT_PAGE_BACKGROUND),
    pages: [],
    insideBackCover: createSolidSurface(DEFAULT_PAGE_BACKGROUND),
    backCover: createSolidSurface(DEFAULT_PAGE_BACKGROUND),
    createdAt: now,
    updatedAt: now,
  };
}

export function blankSolidPage(color = DEFAULT_SOLID_PAGE_BACKGROUND) {
  return {
    id: uid("page"),
    type: "solid" as const,
    backgroundColor: color,
    fitMode: "contain" as FitMode,
    stickers: [],
  };
}
