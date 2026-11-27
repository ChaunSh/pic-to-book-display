import { cloneBook } from "@/features/project-io/validate";
import { createBook, type CreateBookOptions } from "@/features/book-management/book-factory";
import { t } from "@/i18n/locale.svelte";
import { pageAspectRatio } from "@/lib/constants";
import {
  ensureLibraryIndex,
  readProject,
  removeProject,
  summarizeBook,
  writeLibraryIndex,
  writeProject,
} from "@/services/book-storage";
import {
  ensureSurfaceThumbnailKey,
  PAGE_THUMB_HEIGHT,
  thumbnailExists,
} from "@/services/thumbnail-service";
import type { Book, LibraryBookEntry } from "@/types";
import { ui } from "@/stores/ui-store.svelte";

class LibraryStore {
  entries = $state<LibraryBookEntry[]>([]);
  loading = $state(true);
  ready = $state(false);
  error = $state<string | null>(null);

  async init(): Promise<void> {
    if (this.ready) return;
    this.loading = true;
    try {
      await this.reload();
      this.ready = true;
      // Covers are cached files; a copied folder (portable build) or a cleared
      // cache has the index but not the images. Rebuild them in the background.
      void this.healCovers();
    } catch (error) {
      this.error = String(error);
      ui.showToast(t("library.libraryFailed"), "error", String(error));
    } finally {
      this.loading = false;
    }
  }

  /**
   * Regenerate cover thumbnails whose cache file is gone.
   *
   * The library index only stores a thumbnail *key*; portable copies and cache
   * resets bring the key without the file, which used to leave the placeholder
   * letter forever.
   */
  private async healCovers(): Promise<void> {
    for (const entry of [...this.entries]) {
      if (entry.coverThumbKey && (await thumbnailExists(entry.coverThumbKey))) continue;
      try {
        const book = await readProject(entry.id);
        if (!book) continue;
        const key = await ensureSurfaceThumbnailKey(
          `${book.id}_cover`,
          book.cover,
          pageAspectRatio(book.paperSize, book.orientation),
          PAGE_THUMB_HEIGHT,
        );
        if (key) await this.upsert(book, key);
      } catch {
        // Keep the placeholder; a missing source image must not break the library.
      }
    }
  }

  async reload(): Promise<void> {
    const index = await ensureLibraryIndex();
    this.entries = [...index.books].sort((a, b) => b.updatedAt - a.updatedAt);
    this.error = null;
  }

  async load(bookId: string): Promise<Book | null> {
    const book = await readProject(bookId);
    if (!book) {
      ui.showToast(t("library.couldNotOpen"), "error", bookId);
    }
    return book;
  }

  async create(options: CreateBookOptions = {}): Promise<Book> {
    const book = createBook(options);
    await writeProject(book);
    await this.upsert(book);
    return book;
  }

  async rename(entry: LibraryBookEntry, title: string): Promise<void> {
    const trimmed = title.trim();
    if (!trimmed || trimmed === entry.title) return;
    const book = await readProject(entry.id);
    if (!book) {
      ui.showToast(t("library.renameMissing"), "error");
      return;
    }
    book.title = trimmed;
    book.updatedAt = Date.now();
    await writeProject(book);
    await this.upsert(book, entry.coverThumbKey);
  }

  async duplicate(entry: LibraryBookEntry): Promise<Book | null> {
    const book = await readProject(entry.id);
    if (!book) {
      ui.showToast(t("library.duplicateMissing"), "error");
      return null;
    }
    const copy = cloneBook(book, `${book.title} copy`);
    await writeProject(copy);
    await this.upsert(copy);
    return copy;
  }

  async remove(entry: LibraryBookEntry): Promise<void> {
    await removeProject(entry.id);
    this.entries = this.entries.filter((item) => item.id !== entry.id);
    await this.persist();
  }

  async upsert(book: Book, coverThumbKey?: string): Promise<void> {
    const existing = this.entries.find((entry) => entry.id === book.id);
    const next = summarizeBook(book, coverThumbKey ?? existing?.coverThumbKey);
    const others = this.entries.filter((entry) => entry.id !== book.id);
    this.entries = [next, ...others].sort((a, b) => b.updatedAt - a.updatedAt);
    await this.persist();
  }

  private async persist(): Promise<void> {
    try {
      await writeLibraryIndex({ schemaVersion: 1, books: this.entries });
    } catch (error) {
      ui.showToast(t("library.indexFailed"), "error", String(error));
    }
  }
}

export const library = new LibraryStore();
