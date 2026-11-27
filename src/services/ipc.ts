import { invoke } from "@tauri-apps/api/core";
import type {
  AppInfo,
  ExportAssetRef,
  ExtractedPtbook,
  FileInfo,
  PtbookArchiveInfo,
} from "@/services/ipc-types";

/**
 * Thin, typed wrapper around the Rust commands.
 *
 * Every command here is implemented in `src-tauri/src/commands`. Keeping the
 * surface small makes the boundary easy to reason about:
 *
 * - arbitrary paths may be *read* (the app never modifies user images),
 * - writes/deletes are restricted to the app data directory by the backend,
 * - archives are validated before extraction.
 */
export const ipc = {
  appInfo(): Promise<AppInfo> {
    return invoke<AppInfo>("app_info");
  },

  /**
   * Raw file bytes.
   *
   * The fast path is a raw IPC response (`ArrayBuffer`). If the webview has to
   * fall back to the JSON postMessage transport, Tauri delivers a number array
   * instead, so both shapes are normalized here.
   */
  async readBytes(path: string): Promise<ArrayBuffer> {
    const value = await invoke<ArrayBuffer | Uint8Array | number[]>("read_bytes", { path });
    if (value instanceof ArrayBuffer) return value;
    if (value instanceof Uint8Array) {
      return value.buffer.slice(value.byteOffset, value.byteOffset + value.byteLength) as ArrayBuffer;
    }
    if (Array.isArray(value)) {
      return new Uint8Array(value).buffer;
    }
    throw new Error(`Unexpected byte payload for ${path}`);
  },

  writeBytes(path: string, bytes: Uint8Array): Promise<void> {
    return invoke<void>("write_bytes", { path, bytes: Array.from(bytes) });
  },

  readText(path: string): Promise<string | null> {
    return invoke<string | null>("read_text", { path });
  },

  writeTextAtomic(path: string, contents: string): Promise<void> {
    return invoke<void>("write_text_atomic", { path, contents });
  },

  deletePath(path: string): Promise<void> {
    return invoke<void>("delete_path", { path });
  },

  pathExists(path: string): Promise<boolean> {
    return invoke<boolean>("path_exists", { path });
  },

  listSubdirs(path: string): Promise<string[]> {
    return invoke<string[]>("list_subdirs", { path });
  },

  listImagesRecursive(root: string, limit?: number): Promise<FileInfo[]> {
    return invoke<FileInfo[]>("list_images_recursive", { root, limit });
  },

  fileInfos(paths: string[]): Promise<FileInfo[]> {
    return invoke<FileInfo[]>("file_infos", { paths });
  },

  exportPtbook(targetPath: string, manifestJson: string, assets: ExportAssetRef[]): Promise<void> {
    return invoke<void>("export_ptbook", {
      req: {
        targetPath,
        manifestJson,
        assets: assets.map((a) => ({
          sourcePath: a.sourcePath,
          internalPath: a.internalPath,
        })),
      },
    });
  },

  inspectPtbook(path: string): Promise<PtbookArchiveInfo> {
    return invoke<PtbookArchiveInfo>("inspect_ptbook", { path });
  },

  extractPtbook(path: string, destDir: string): Promise<ExtractedPtbook> {
    return invoke<ExtractedPtbook>("extract_ptbook", { path, destDir });
  },
};

export type { AppInfo, ExportAssetRef, ExtractedPtbook, FileInfo, PtbookArchiveInfo };
