import { pageAspectRatio } from "@/lib/constants";
import { t } from "@/i18n/locale.svelte";
import { ensureSurfaceThumbnailKey, PAGE_THUMB_HEIGHT } from "@/services/thumbnail-service";
import { writeProject } from "@/services/book-storage";
import { library } from "@/stores/library-store.svelte";
import { ui } from "@/stores/ui-store.svelte";
import type { Book } from "@/types";

/**
 * The open book plus its auto-save lifecycle.
 *
 * All edits go through `update()` (or the editor actions built on it), which
 * marks the book dirty and schedules a debounced atomic save. Pointer-driven
 * drags therefore never hit the disk more than once per gesture.
 */
class BookStore {
  book = $state<Book | null>(null);
  loading = $state(false);
  saving = $state(false);
  dirty = $state(false);
  lastSavedAt = $state<number | null>(null);
  saveError = $state<string | null>(null);
  coverThumbKey = $state<string | undefined>(undefined);

  private timer: ReturnType<typeof setTimeout> | null = null;
  private pendingSave = false;

  aspect(book: Book | null = this.book): number {
    return book ? pageAspectRatio(book.paperSize, book.orientation) : 210 / 297;
  }

  async open(bookId: string): Promise<boolean> {
    this.loading = true;
    try {
      const book = await library.load(bookId);
      if (!book) return false;
      this.book = book;
      this.dirty = false;
      this.saveError = null;
      this.lastSavedAt = book.updatedAt;
      this.coverThumbKey = library.entries.find((entry) => entry.id === bookId)?.coverThumbKey;
      return true;
    } finally {
      this.loading = false;
    }
  }

  close(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    this.book = null;
    this.dirty = false;
    this.saving = false;
    this.lastSavedAt = null;
    this.saveError = null;
    this.coverThumbKey = undefined;
  }

  update(mutator: (book: Book) => void, delay = 700): void {
    if (!this.book) return;
    mutator(this.book);
    this.markDirty(delay);
  }

  markDirty(delay = 700): void {
    this.dirty = true;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.save();
    }, delay);
  }

  async flush(): Promise<void> {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    await this.save();
  }

  async save(): Promise<void> {
    if (!this.book) return;
    if (this.saving) {
      this.pendingSave = true;
      return;
    }
    this.saving = true;
    const book = this.book;
    try {
      book.updatedAt = Date.now();
      await writeProject(book);
      this.lastSavedAt = book.updatedAt;
      this.dirty = false;
      this.saveError = null;

      // Keep the library card fresh; this is cached by content hash.
      const key = await ensureSurfaceThumbnailKey(
        `${book.id}_cover`,
        book.cover,
        this.aspect(book),
        PAGE_THUMB_HEIGHT,
      );
      this.coverThumbKey = key;
      await library.upsert(book, key);
    } catch (error) {
      this.saveError = String(error);
      ui.showToast(t("editor.autoSaveFailed"), "error", String(error));
    } finally {
      this.saving = false;
      if (this.pendingSave) {
        this.pendingSave = false;
        void this.save();
      }
    }
  }
}

export const bookStore = new BookStore();
