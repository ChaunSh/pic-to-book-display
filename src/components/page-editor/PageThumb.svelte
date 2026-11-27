<script lang="ts">
  import { RAIL_THUMB_HEIGHT, acquireSurfaceThumbnail } from "@/services/thumbnail-service";
  import type { PageSurface } from "@/types/book";

  interface Props {
    surface: PageSurface;
    surfaceKey: string;
    aspect: number;
    height?: number;
  }

  let { surface, surfaceKey, aspect, height = RAIL_THUMB_HEIGHT }: Props = $props();

  let host = $state<HTMLDivElement | null>(null);
  let visible = $state(false);
  let src = $state<string | null>(null);
  let failed = $state(false);

  // A 60-page rail must not decode 60 scans: only visible thumbs generate.
  $effect(() => {
    const element = host;
    if (!element) return;
    if (typeof IntersectionObserver === "undefined") {
      visible = true;
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          visible = true;
          observer.disconnect();
        }
      },
      { rootMargin: "320px" },
    );
    observer.observe(element);
    return () => observer.disconnect();
  });

  $effect(() => {
    if (!visible) return;
    let cancelled = false;
    // Reading the surface here (inside acquireSurfaceThumbnail) makes the
    // effect re-run whenever the page content changes.
    const handle = acquireSurfaceThumbnail(surfaceKey, surface, aspect, height);
    handle.url
      .then((url) => {
        if (!cancelled) src = url;
      })
      .catch(() => {
        if (!cancelled) failed = true;
      });
    return () => {
      cancelled = true;
      handle.release();
    };
  });
</script>

<div class="thumb" bind:this={host} style:aspect-ratio={aspect}>
  {#if src}
    <img {src} alt="" draggable="false" />
  {:else if failed}
    <div class="thumb-fallback" aria-hidden="true"></div>
  {:else}
    <div class="thumb-skeleton" aria-hidden="true"></div>
  {/if}
</div>

<style>
  .thumb {
    position: relative;
    height: 100%;
    border-radius: 6px;
    overflow: hidden;
    background: var(--book-paper);
    box-shadow:
      0 0 0 1px color-mix(in srgb, var(--md-outline-variant) 70%, transparent),
      0 2px 4px rgba(0, 0, 0, 0.08);
    flex: 0 0 auto;
  }

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }

  .thumb-skeleton {
    position: absolute;
    inset: 0;
    background: color-mix(in srgb, var(--md-on-surface) 6%, transparent);
    animation: pulse 1.4s ease-in-out infinite;
  }

  .thumb-fallback {
    position: absolute;
    inset: 0;
    background: repeating-linear-gradient(
      45deg,
      color-mix(in srgb, var(--md-on-surface) 5%, transparent),
      color-mix(in srgb, var(--md-on-surface) 5%, transparent) 6px,
      transparent 6px,
      transparent 12px
    );
  }

  @keyframes pulse {
    0%,
    100% {
      opacity: 0.55;
    }
    50% {
      opacity: 1;
    }
  }
</style>
