import { projectPath, indexPath, booksDir, bookDir } from "@/services/app-paths";
import { ipc } from "@/services/ipc";
import { normalizeBook } from "@/features/project-io/validate";
import {
  PROJECT_SCHEMA_VERSION,
  type Book,
  type LibraryBookEntry,
  type LibraryIndex,
  type StoredProject,
} from "@/types";

/** ------------------------------------------------------------------
 * Local project persistence
 *
 * Layout (per PRD §16):
 *   library/index.json
 *   library/books/<id>/project.json
 *   cache/thumbnails/*.png
 *
 * Writes go through the Rust `write_text_atomic` command, which writes a temp
 * file and renames it over the destination.
 * ------------------------------------------------------------------ */

export function emptyIndex(): LibraryIndex {
  return { schemaVersion: PROJECT_SCHEMA_VERSION, books: [] };
}

export function summarizeBook(book: Book, coverThumbKey?: string): LibraryBookEntry {
  return {
    id: book.id,
    title: book.title,
    paperSize: book.paperSize,
    orientation: book.orientation,
    pageCount: book.pages.length,
    createdAt: book.createdAt,
    updatedAt: book.updatedAt,
    coverThumbKey,
  };
}

export function parseStoredProject(text: string, bookId: string): Book | null {
  try {
    const parsed: unknown = JSON.parse(text);
    if (parsed && typeof parsed === "object" && "book" in parsed) {
      const stored = parsed as Partial<StoredProject>;
      return normalizeBook(stored.book, { id: bookId });
    }
    return normalizeBook(parsed, { id: bookId });
  } catch {
    return null;
  }
}

export async function readLibraryIndex(): Promise<LibraryIndex | null> {
  const text = await ipc.readText(await indexPath());
  if (!text) return null;
  try {
    const parsed = JSON.parse(text) as Partial<LibraryIndex>;
    if (!Array.isArray(parsed.books)) return null;
    return {
      schemaVersion: parsed.schemaVersion ?? PROJECT_SCHEMA_VERSION,
      books: parsed.books.filter(
        (entry): entry is LibraryBookEntry =>
          !!entry && typeof entry.id === "string" && typeof entry.title === "string",
      ),
    };
  } catch {
    return null;
  }
}

export async function writeLibraryIndex(index: LibraryIndex): Promise<void> {
  await ipc.writeTextAtomic(await indexPath(), JSON.stringify(index));
}

export async function readProject(bookId: string): Promise<Book | null> {
  const text = await ipc.readText(await projectPath(bookId));
  if (!text) return null;
  return parseStoredProject(text, bookId);
}

export async function writeProject(book: Book): Promise<void> {
  const stored: StoredProject = {
    schemaVersion: PROJECT_SCHEMA_VERSION,
    savedAt: Date.now(),
    book,
  };
  await ipc.writeTextAtomic(await projectPath(book.id), JSON.stringify(stored));
}

export async function removeProject(bookId: string): Promise<void> {
  await ipc.deletePath(await bookDir(bookId));
}

/** Scan `library/books` and rebuild `index.json` (startup recovery). */
export async function rebuildLibraryIndex(): Promise<LibraryIndex> {
  const index = emptyIndex();
  const root = await booksDir();
  let ids: string[] = [];
  try {
    ids = await ipc.listSubdirs(root);
  } catch {
    ids = [];
  }
  for (const id of ids) {
    const book = await readProject(id);
    if (book) index.books.push(summarizeBook(book));
  }
  index.books.sort((a, b) => b.updatedAt - a.updatedAt);
  await writeLibraryIndex(index);
  return index;
}

/** Read the index, rebuilding it when missing or damaged. */
export async function ensureLibraryIndex(): Promise<LibraryIndex> {
  const loaded = await readLibraryIndex();
  if (loaded) return loaded;
  return rebuildLibraryIndex();
}
