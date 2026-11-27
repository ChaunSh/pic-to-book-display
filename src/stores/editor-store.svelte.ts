import { DEFAULT_SOLID_PAGE_BACKGROUND } from "@/lib/constants";
import { clamp, fileNameOf, uid } from "@/lib/utils";
import { blankSolidPage } from "@/features/book-management/book-factory";
import { positionForInsideBackCover, positionForInsideFrontCover } from "@/features/page-turning/model";
import { createSticker, resizeSticker as resizeStickerGeometry } from "@/features/stickers/geometry";
import * as stickers from "@/features/stickers/layer";
import { t } from "@/i18n/locale.svelte";
import { imageSize } from "@/services/image-service";
import { bookStore } from "@/stores/book-store.svelte";
import { viewer } from "@/stores/viewer-store.svelte";
import { ui } from "@/stores/ui-store.svelte";
import type { Book, FitMode, ImageAsset, Page, PageSurface, Sticker } from "@/types";
import type { SurfaceRef } from "@/types/viewer";

export type CoverKind = "cover" | "insideFrontCover" | "insideBackCover" | "backCover";

export type Selection = { kind: CoverKind } | { kind: "page"; pageId: string };

export type LayerOperation = "front" | "forward" | "backward" | "back";

export interface PickedImage {
  path: string;
  name: string;
}

/** Editor actions. Every mutation funnels through `bookStore.update()`. */
class EditorStore {
  selection = $state<Selection>({ kind: "cover" });
  selectedStickerId = $state<string | null>(null);

  pageFor(book: Book | null, selection: Selection): Page | null {
    if (!book || selection.kind !== "page") return null;
    return book.pages.find((page) => page.id === selection.pageId) ?? null;
  }

  surfaceFor(book: Book | null, selection: Selection): PageSurface | null {
    if (!book) return null;
    if (selection.kind === "cover") return book.cover;
    if (selection.kind === "insideFrontCover") return book.insideFrontCover;
    if (selection.kind === "insideBackCover") return book.insideBackCover;
    if (selection.kind === "backCover") return book.backCover;
    return this.pageFor(book, selection);
  }

  currentSurface(book: Book | null = bookStore.book): PageSurface | null {
    return this.surfaceFor(book, this.selection);
  }

  currentPageIndex(book: Book | null = bookStore.book): number {
    const selection = this.selection;
    if (!book || selection.kind !== "page") return -1;
    return book.pages.findIndex((page) => page.id === selection.pageId);
  }

  selectedSticker(): Sticker | null {
    const surface = this.currentSurface();
    if (!surface || !this.selectedStickerId) return null;
    return surface.stickers.find((sticker) => sticker.id === this.selectedStickerId) ?? null;
  }

  /* ---------------------------------------------------------------- *
   * Selection
   * ---------------------------------------------------------------- */

  selectCover(options: { navigate?: boolean } = {}): void {
    this.selectCoverKind("cover", options);
  }

  /** Select one of the four cover surfaces (封面 / 封2 / 封3 / 封底). */
  selectCoverKind(kind: CoverKind, options: { navigate?: boolean } = {}): void {
    const book = bookStore.book;
    this.selection = { kind };
    this.selectedStickerId = null;
    if (options.navigate === false) return;
    if (kind === "cover") {
      viewer.setPosition({ location: "front-cover", spreadIndex: 0 });
    } else if (kind === "backCover") {
      viewer.setPosition({ location: "back-cover", spreadIndex: 0 });
    } else if (kind === "insideFrontCover") {
      viewer.setPosition(positionForInsideFrontCover());
    } else {
      viewer.setPosition(positionForInsideBackCover(book?.pages.length ?? 0));
    }
  }

  selectBackCover(options: { navigate?: boolean } = {}): void {
    this.selectCoverKind("backCover", options);
  }

  selectPage(pageId: string, options: { navigate?: boolean } = {}): void {
    const book = bookStore.book;
    this.selection = { kind: "page", pageId };
    this.selectedStickerId = null;
    if (!book) return;
    const index = book.pages.findIndex((page) => page.id === pageId);
    if (index < 0) return;
    if (options.navigate !== false) viewer.jumpToPageIndex(book.pages.length, index);
  }

  selectSurfaceRef(ref: SurfaceRef | null, options: { navigate?: boolean } = {}): void {
    if (!ref) return;
    const navigate = options.navigate ?? false;
    if (ref.kind === "cover" || ref.kind === "insideFrontCover" || ref.kind === "insideBackCover" || ref.kind === "backCover") {
      this.selectCoverKind(ref.kind, { navigate });
      return;
    }
    if (ref.kind === "page") {
      const book = bookStore.book;
      const page = book?.pages[ref.index];
      if (page) this.selectPage(page.id, { navigate });
    }
  }

  selectSticker(id: string | null): void {
    this.selectedStickerId = id;
  }

  /* ---------------------------------------------------------------- *
   * Book-level settings
   * ---------------------------------------------------------------- */

  setTitle(title: string): void {
    bookStore.update((book) => {
      book.title = title;
    });
  }

  setPaperSize(paperSize: Book["paperSize"]): void {
    bookStore.update((book) => {
      book.paperSize = paperSize;
    });
  }

  setOrientation(orientation: Book["orientation"]): void {
    bookStore.update((book) => {
      book.orientation = orientation;
    });
  }

  setDefaultFitMode(fitMode: FitMode): void {
    bookStore.update((book) => {
      book.defaultFitMode = fitMode;
    });
  }

  /* ---------------------------------------------------------------- *
   * Surface settings (page, cover, back cover)
   * ---------------------------------------------------------------- */

  setFitMode(fitMode: FitMode, selection: Selection = this.selection): void {
    this.mutateSurface(selection, (surface) => {
      surface.fitMode = fitMode;
    });
  }

  setBackgroundColor(color: string, selection: Selection = this.selection): void {
    this.mutateSurface(selection, (surface) => {
      surface.backgroundColor = color;
    });
  }

  setImage(image: PickedImage | null, selection: Selection = this.selection): void {
    if (!image) return;
    this.mutateSurface(selection, (surface) => {
      const asset: ImageAsset = {
        id: uid("img"),
        fileName: image.name,
        localPath: image.path,
      };
      surface.type = "image";
      surface.image = asset;
      if (!surface.fitMode) surface.fitMode = bookStore.book?.defaultFitMode ?? "contain";
    });
  }

  clearImage(selection: Selection = this.selection): void {
    this.mutateSurface(selection, (surface) => {
      surface.type = "solid";
      surface.image = undefined;
      if (!surface.backgroundColor) surface.backgroundColor = DEFAULT_SOLID_PAGE_BACKGROUND;
    });
  }

  setSurfaceKind(kind: "image" | "solid", selection: Selection = this.selection): void {
    const surface = this.surfaceFor(bookStore.book, selection);
    if (!surface) return;
    if (kind === "solid") {
      this.clearImage(selection);
    } else if (surface.image) {
      this.mutateSurface(selection, (target) => {
        target.type = "image";
      });
    } else {
      ui.showToast(t("toast.chooseImageFirst"), "info");
    }
  }

  private mutateSurface(selection: Selection, mutate: (surface: PageSurface) => void): void {
    bookStore.update((book) => {
      const surface = this.surfaceFor(book, selection);
      if (surface) mutate(surface);
    });
  }

  /* ---------------------------------------------------------------- *
   * Pages
   * ---------------------------------------------------------------- */

  appendPages(pages: Page[]): void {
    if (pages.length === 0) return;
    bookStore.update((book) => {
      book.pages = [...book.pages, ...pages];
    });
    viewer.normalizeFor((bookStore.book?.pages.length ?? 0));
  }

  insertBlankPageAfter(selection: Selection = this.selection): Page | null {
    const book = bookStore.book;
    if (!book) return null;
    const page = blankSolidPage(DEFAULT_SOLID_PAGE_BACKGROUND);
    const currentIndex = this.currentPageIndex(book);
    const index = selection.kind === "page" && currentIndex >= 0 ? currentIndex + 1 : book.pages.length;
    bookStore.update((target) => {
      target.pages.splice(index, 0, page);
    });
    this.selectPage(page.id);
    return page;
  }

  deletePage(pageId: string): void {
    const book = bookStore.book;
    if (!book) return;
    const index = book.pages.findIndex((page) => page.id === pageId);
    if (index < 0) return;
    bookStore.update((target) => {
      target.pages.splice(index, 1);
    });
    const remaining = bookStore.book?.pages ?? [];
    if (this.selection.kind === "page" && this.selection.pageId === pageId) {
      const next = remaining[Math.min(index, remaining.length - 1)];
      if (next) this.selectPage(next.id);
      else this.selectCover();
    }
    viewer.normalizeFor(remaining.length);
  }

  movePage(from: number, to: number): void {
    const book = bookStore.book;
    if (!book) return;
    if (from === to || from < 0 || to < 0 || from >= book.pages.length || to >= book.pages.length) {
      return;
    }
    bookStore.update((target) => {
      const [page] = target.pages.splice(from, 1);
      target.pages.splice(to, 0, page);
    });
    viewer.normalizeFor(bookStore.book?.pages.length ?? 0);
  }

  /* ---------------------------------------------------------------- *
   * Stickers
   * ---------------------------------------------------------------- */

  async addStickerFromPath(path: string, selection: Selection = this.selection): Promise<void> {
    const book = bookStore.book;
    if (!book) return;
    const surface = this.surfaceFor(book, selection);
    if (!surface) return;

    let naturalAspect = 1;
    try {
      const size = await imageSize(path);
      naturalAspect = size.width / size.height;
    } catch {
      ui.showToast(t("toast.imageUnreadable"), "error", path);
      return;
    }

    const asset: ImageAsset = { id: uid("img"), fileName: fileNameOf(path), localPath: path };
    const sticker = createSticker(
      asset,
      naturalAspect,
      bookStore.aspect(book),
      stickers.topZIndex(surface.stickers),
    );
    // Cascade successive stickers so a new one never hides the previous one.
    const cascade = (surface.stickers.length % 5) * 0.035;
    sticker.x = clamp(sticker.x + cascade, 0, 1 - sticker.width);
    sticker.y = clamp(sticker.y + cascade, 0, 1 - sticker.height);

    bookStore.update((target) => {
      const targetSurface = this.surfaceFor(target, selection);
      if (targetSurface) targetSurface.stickers = stickers.addSticker(targetSurface.stickers, sticker);
    });
    this.selectedStickerId = sticker.id;
    if (viewer.tool !== "sticker") viewer.setTool("sticker");
  }

  updateSticker(id: string, patch: Partial<Sticker>, selection: Selection = this.selection): void {
    this.mutateSurface(selection, (surface) => {
      surface.stickers = stickers.updateSticker(surface.stickers, id, patch);
    });
  }

  resizeSticker(id: string, width: number, selection: Selection = this.selection): void {
    const surface = this.surfaceFor(bookStore.book, selection);
    const sticker = surface?.stickers.find((item) => item.id === id);
    if (!sticker) return;
    const next = resizeStickerGeometry(sticker, width);
    this.updateSticker(id, { x: next.x, y: next.y, width: next.width, height: next.height }, selection);
  }

  layerSticker(id: string, operation: LayerOperation, selection: Selection = this.selection): void {
    this.mutateSurface(selection, (surface) => {
      switch (operation) {
        case "front":
          surface.stickers = stickers.bringToFront(surface.stickers, id);
          break;
        case "forward":
          surface.stickers = stickers.bringForward(surface.stickers, id);
          break;
        case "backward":
          surface.stickers = stickers.sendBackward(surface.stickers, id);
          break;
        case "back":
          surface.stickers = stickers.sendToBack(surface.stickers, id);
          break;
      }
    });
  }

  removeSticker(id: string, selection: Selection = this.selection): void {
    this.mutateSurface(selection, (surface) => {
      surface.stickers = stickers.removeSticker(surface.stickers, id);
    });
    if (this.selectedStickerId === id) this.selectedStickerId = null;
  }

  /* ---------------------------------------------------------------- */

  resetSelection(): void {
    this.selection = { kind: "cover" };
    this.selectedStickerId = null;
  }
}

export const editor = new EditorStore();
