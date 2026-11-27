import { ipc } from "@/services/ipc";
import type { AppInfo } from "@/services/ipc-types";

let infoPromise: Promise<AppInfo> | null = null;

export function getAppInfo(): Promise<AppInfo> {
  if (!infoPromise) {
    infoPromise = ipc.appInfo();
  }
  return infoPromise;
}

/** Join path segments with the platform separator used by the backend. */
export function joinPath(...parts: string[]): string {
  const filtered = parts.filter((p) => p !== undefined && p !== null && p !== "");
  return filtered
    .map((part, index) => {
      const trimmed = part.replace(/[\\/]+$/, "");
      return index === 0 ? trimmed : trimmed.replace(/^[\\/]+/, "");
    })
    .join("\\");
}

export async function indexPath(): Promise<string> {
  const info = await getAppInfo();
  return joinPath(info.libraryDir, "index.json");
}

export async function booksDir(): Promise<string> {
  return (await getAppInfo()).booksDir;
}

export async function bookDir(bookId: string): Promise<string> {
  return joinPath(await booksDir(), bookId);
}

export async function projectPath(bookId: string): Promise<string> {
  return joinPath(await bookDir(bookId), "project.json");
}

export async function assetsDir(bookId: string): Promise<string> {
  return joinPath(await bookDir(bookId), "assets");
}

export async function thumbnailsDir(): Promise<string> {
  return (await getAppInfo()).thumbnailsDir;
}

export async function thumbnailPath(thumbKey: string): Promise<string> {
  return joinPath(await thumbnailsDir(), thumbKey);
}

export async function isInsideAppData(path: string): Promise<boolean> {
  const info = await getAppInfo();
  const normalize = (p: string) => p.replace(/\//g, "\\").toLowerCase();
  return normalize(path).startsWith(normalize(info.dataDir));
}
