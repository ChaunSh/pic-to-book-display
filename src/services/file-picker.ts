import { open, save, message, confirm } from "@tauri-apps/plugin-dialog";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { t } from "@/i18n/locale.svelte";

export const IMAGE_EXTENSIONS = ["png", "jpg", "jpeg", "webp", "bmp"];
export const IMAGE_FILTER = { name: "Images", extensions: IMAGE_EXTENSIONS };
export const PTBOOK_FILTER = { name: "PicToBookDisplay project", extensions: ["ptbook"] };

/** Native multi-file picker. Returns absolute path strings. */
export async function pickImages(): Promise<string[]> {
  const result = await open({ multiple: true, directory: false, filters: [IMAGE_FILTER] });
  if (!result) return [];
  return Array.isArray(result) ? result : [result];
}

export async function pickImage(): Promise<string | null> {
  const result = await open({ multiple: false, directory: false, filters: [IMAGE_FILTER] });
  if (!result) return null;
  return Array.isArray(result) ? (result[0] ?? null) : result;
}

export async function pickFolder(title?: string): Promise<string | null> {
  const result = await open({ directory: true, multiple: false, title: title ?? t("dialog.selectFolder") });
  if (!result) return null;
  return Array.isArray(result) ? (result[0] ?? null) : result;
}

export async function pickPtbook(): Promise<string | null> {
  const result = await open({ multiple: false, directory: false, filters: [PTBOOK_FILTER] });
  if (!result) return null;
  return Array.isArray(result) ? (result[0] ?? null) : result;
}

export async function pickSavePath(defaultName: string): Promise<string | null> {
  const result = await save({
    defaultPath: defaultName,
    filters: [PTBOOK_FILTER],
  });
  return result ?? null;
}

export async function confirmDialog(
  text: string,
  options: { title?: string; kind?: "info" | "warning" | "error"; okLabel?: string; cancelLabel?: string } = {},
): Promise<boolean> {
  return confirm(text, {
    title: options.title ?? t("dialog.appTitle"),
    kind: options.kind ?? "warning",
    okLabel: options.okLabel ?? t("confirm.continue"),
    cancelLabel: options.cancelLabel ?? t("confirm.cancel"),
  });
}

export async function alertDialog(
  text: string,
  options: { title?: string; kind?: "info" | "warning" | "error" } = {},
): Promise<void> {
  await message(text, {
    title: options.title ?? t("dialog.appTitle"),
    kind: options.kind ?? "info",
  });
}

export interface DragDropHandlers {
  onEnter?: (paths: string[]) => void;
  onOver?: () => void;
  onLeave?: () => void;
  onDrop?: (paths: string[]) => void;
}

/**
 * Tauri delivers operating-system file drops as absolute paths (HTML5 drag and
 * drop cannot expose those). Returns an unlisten function.
 */
export async function listenForFileDrops(handlers: DragDropHandlers): Promise<() => void> {
  const webview = getCurrentWebview();
  return webview.onDragDropEvent((event) => {
    const payload = event.payload;
    switch (payload.type) {
      case "enter":
        handlers.onEnter?.(payload.paths);
        break;
      case "over":
        handlers.onOver?.();
        break;
      case "leave":
        handlers.onLeave?.();
        break;
      case "drop":
        handlers.onDrop?.(payload.paths);
        break;
      default:
        break;
    }
  });
}

export function filterImagePaths(paths: string[]): string[] {
  return paths.filter((path) => {
    const ext = path.split(".").pop()?.toLowerCase() ?? "";
    return IMAGE_EXTENSIONS.includes(ext);
  });
}
