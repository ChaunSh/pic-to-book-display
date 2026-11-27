/**
 * Reference-counted LRU cache for object URLs.
 *
 * High-resolution images are expensive to decode, so the viewer must keep a
 * small, bounded set of them alive. Entries are only evicted when no component
 * holds a handle, which keeps a page under the pointer from losing its source
 * mid-animation.
 */

export interface UrlHandle {
  url: Promise<string>;
  release(): void;
}

interface Entry {
  promise: Promise<string>;
  refs: number;
  lastUsed: number;
  ready: boolean;
}

export class UrlCache {
  private entries = new Map<string, Entry>();

  constructor(
    private readonly maxEntries: number,
    private readonly revoke: (url: string) => void = (url) => URL.revokeObjectURL(url),
  ) {}

  get size(): number {
    return this.entries.size;
  }

  acquire(key: string, loader: () => Promise<string>): UrlHandle {
    let entry = this.entries.get(key);
    if (!entry) {
      const created: Entry = {
        promise: Promise.resolve(""),
        refs: 0,
        lastUsed: Date.now(),
        ready: false,
      };
      created.promise = loader().then(
        (url) => {
          created.ready = true;
          created.lastUsed = Date.now();
          return url;
        },
        (error) => {
          if (this.entries.get(key) === created) this.entries.delete(key);
          throw error;
        },
      );
      entry = created;
      this.entries.set(key, entry);
    }

    entry.refs += 1;
    entry.lastUsed = Date.now();
    let released = false;

    return {
      url: entry.promise,
      release: () => {
        if (released) return;
        released = true;
        const current = this.entries.get(key);
        if (!current) return;
        current.refs = Math.max(0, current.refs - 1);
        current.lastUsed = Date.now();
        this.evict();
      },
    };
  }

  /** Warm the cache without holding a reference; safe to call repeatedly. */
  preload(key: string, loader: () => Promise<string>): void {
    if (this.entries.has(key)) return;
    const handle = this.acquire(key, loader);
    handle.url
      .catch(() => undefined)
      .finally(() => handle.release());
  }

  has(key: string): boolean {
    return this.entries.has(key);
  }

  clear(): void {
    for (const entry of this.entries.values()) {
      if (entry.ready) entry.promise.then((url) => this.revoke(url)).catch(() => undefined);
    }
    this.entries.clear();
  }

  private evict(): void {
    if (this.entries.size <= this.maxEntries) return;
    const candidates = [...this.entries.entries()]
      .filter(([, entry]) => entry.refs === 0)
      .sort((a, b) => a[1].lastUsed - b[1].lastUsed);

    let overflow = this.entries.size - this.maxEntries;
    for (const [key, entry] of candidates) {
      if (overflow <= 0) break;
      this.entries.delete(key);
      overflow -= 1;
      entry.promise.then((url) => this.revoke(url)).catch(() => undefined);
    }
  }
}
