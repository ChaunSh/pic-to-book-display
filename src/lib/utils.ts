/** Small dependency-free helpers shared across the app. */

let counter = 0;

/** Unique, filesystem-safe id. `crypto.randomUUID` is available in WebView2. */
export function uid(prefix = "id"): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  counter += 1;
  return `${prefix}_${Date.now().toString(36)}_${counter}_${Math.random().toString(36).slice(2, 10)}`;
}

export function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Deterministic 32-bit FNV-1a hash, used for thumbnail cache keys. */
export function fnv1a(input: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

export function debounce<A extends unknown[]>(
  fn: (...args: A) => void,
  wait: number,
): { (...args: A): void; cancel(): void; flush(): void } {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let lastArgs: A | null = null;

  const run = () => {
    timer = null;
    if (lastArgs) {
      const args = lastArgs;
      lastArgs = null;
      fn(...args);
    }
  };

  const debounced = (...args: A) => {
    lastArgs = args;
    if (timer) clearTimeout(timer);
    timer = setTimeout(run, wait);
  };

  debounced.cancel = () => {
    if (timer) clearTimeout(timer);
    timer = null;
    lastArgs = null;
  };

  debounced.flush = () => {
    if (timer) {
      clearTimeout(timer);
      run();
    }
  };

  return debounced;
}

export function formatDateTime(ms: number): string {
  if (!ms) return "—";
  const date = new Date(ms);
  const now = Date.now();
  const diff = now - ms;
  const minute = 60_000;
  const hour = 60 * minute;
  const day = 24 * hour;

  if (diff >= 0 && diff < minute) return "Just now";
  if (diff >= 0 && diff < hour) return `${Math.floor(diff / minute)} min ago`;
  if (diff >= 0 && diff < day) return `${Math.floor(diff / hour)} h ago`;
  if (diff >= 0 && diff < 7 * day) return `${Math.floor(diff / day)} d ago`;
  return date.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export function pluralize(count: number, singular: string, plural = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

export function fileNameOf(path: string): string {
  const normalized = path.replace(/\\/g, "/");
  const idx = normalized.lastIndexOf("/");
  return idx >= 0 ? normalized.slice(idx + 1) : normalized;
}

export function folderNameOf(path: string): string {
  const normalized = path.replace(/\\/g, "/");
  const dir = normalized.slice(0, Math.max(0, normalized.lastIndexOf("/")));
  const idx = dir.lastIndexOf("/");
  return idx >= 0 ? dir.slice(idx + 1) : dir;
}

export function toPosix(path: string): string {
  return path.replace(/\\/g, "/");
}

/** Strip characters that are invalid in Windows file names. */
export function sanitizeFileName(name: string, fallback = "file"): string {
  const cleaned = name
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\.+$/, "");
  return cleaned.length ? cleaned.slice(0, 120) : fallback;
}

export function isTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
