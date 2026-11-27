<script lang="ts">
  import { onDestroy } from "svelte";
  import { acquireOriginal } from "@/services/image-service";
  import { acquireRendition } from "@/services/rendition-service";
  import type { UrlHandle } from "@/services/url-cache";

  interface Props {
    path?: string;
    alt: string;
    fit?: "contain" | "cover" | "fill";
    /** Longest edge of the display rendition (ignored when `full` is set). */
    maxEdge?: number;
    /** Load the original bytes (deep zoom / actual size). */
    full?: boolean;
    onnatural?: (size: { width: number; height: number }) => void;
  }

  let { path, alt, fit = "contain", maxEdge = 2048, full = false, onnatural }: Props = $props();

  let src = $state<string | null>(null);
  let failed = $state(false);
  let loaded = $state(false);
  let imgEl = $state<HTMLImageElement | null>(null);

  // The effect below is tracked through the parent's expression, so editing the
  // surrounding surface (dragging a sticker replaces the array) re-runs it with
  // the very same source. Resetting `loaded` in that case would blank the image
  // forever: `src` is unchanged, so no new `load` event ever arrives.
  let currentKey: string | null = null;
  let handle: UrlHandle | null = null;

  function releaseHandle(): void {
    handle?.release();
    handle = null;
  }

  $effect(() => {
    const target = path;
    const useFull = full;
    const edge = maxEdge;
    const key = target ? `${useFull ? "full" : edge}|${target}` : "";
    if (key === currentKey) return;
    currentKey = key;

    releaseHandle();
    loaded = false;
    failed = false;
    src = null;
    if (!target) return;

    let cancelled = false;
    const acquired = useFull ? acquireOriginal(target) : acquireRendition(target, edge);
    handle = acquired;
    acquired.url
      .then((url) => {
        if (cancelled) return;
        src = url;
      })
      .catch(() => {
        if (!cancelled) failed = true;
      });
    // The handle is released when the source changes or the component is
    // destroyed (see `onDestroy`), never on a no-op re-run.
    void cancelled;
  });

  onDestroy(releaseHandle);

  // Cached blobs can finish decoding before the load handler is attached; make
  // sure such an image is never left at opacity 0.
  $effect(() => {
    const element = imgEl;
    const current = src;
    if (!element || !current) return;
    if (element.complete && element.naturalWidth > 0) {
      loaded = true;
    }
  });

  function handleLoad(event: Event): void {
    loaded = true;
    const image = event.currentTarget as HTMLImageElement;
    if (onnatural) {
      onnatural?.({ width: image.naturalWidth, height: image.naturalHeight });
    }
  }
</script>

{#if src && !failed}
  <img
    bind:this={imgEl}
    class="asset-image"
    class:loaded
    {src}
    {alt}
    decoding="async"
    draggable="false"
    style:object-fit={fit}
    onload={handleLoad}
    onerror={() => (failed = true)}
  />
  {#if !loaded}
    <div class="asset-loading" aria-hidden="true"></div>
  {/if}
{:else if failed}
  <div class="asset-fallback" title={alt}>
    <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.6">
      <rect x="3" y="4" width="18" height="16" rx="2.5" />
      <path d="M3 16l5-5 4 4 3-3 6 6" stroke-linecap="round" stroke-linejoin="round" />
      <circle cx="8.5" cy="8.5" r="1.4" />
    </svg>
    <span class="fallback-name md-truncate">{alt}</span>
  </div>
{:else}
  <div class="asset-loading" aria-hidden="true"></div>
{/if}

<style>
  .asset-image {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    display: block;
    opacity: 0;
    transition: opacity var(--md-motion-duration-medium) var(--md-motion-standard);
    -webkit-user-drag: none;
    user-select: none;
  }

  .asset-image.loaded {
    opacity: 1;
  }

  .asset-loading {
    position: absolute;
    inset: 0;
    background: linear-gradient(
      100deg,
      color-mix(in srgb, var(--md-on-surface) 4%, transparent) 30%,
      color-mix(in srgb, var(--md-on-surface) 8%, transparent) 50%,
      color-mix(in srgb, var(--md-on-surface) 4%, transparent) 70%
    );
    background-size: 220% 100%;
    animation: shimmer 1.4s ease-in-out infinite;
  }

  .asset-fallback {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 8px;
    padding: 12px;
    background: color-mix(in srgb, var(--md-error-container) 45%, var(--book-paper));
    color: var(--md-on-error-container);
    text-align: center;
  }

  .fallback-name {
    max-width: 90%;
    font-size: 0.6875rem;
    opacity: 0.75;
  }

  @keyframes shimmer {
    from {
      background-position: 140% 0;
    }
    to {
      background-position: -40% 0;
    }
  }
</style>
