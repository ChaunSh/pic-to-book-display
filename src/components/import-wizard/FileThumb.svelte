<script lang="ts">
  import { acquireFileThumbnail } from "@/services/thumbnail-service";

  interface Props {
    path: string;
    modified?: number;
    size?: number;
  }

  let { path, modified = 0, size = 64 }: Props = $props();

  let host = $state<HTMLDivElement | null>(null);
  let visible = $state(false);
  let src = $state<string | null>(null);
  let failed = $state(false);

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
      { rootMargin: "240px" },
    );
    observer.observe(element);
    return () => observer.disconnect();
  });

  $effect(() => {
    if (!visible) return;
    let cancelled = false;
    const handle = acquireFileThumbnail(path, modified, Math.round(size * 1.5));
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

<div class="file-thumb" bind:this={host} style:width={`${size}px`} style:height={`${size}px`}>
  {#if src}
    <img {src} alt="" draggable="false" />
  {:else if failed}
    <span class="broken" aria-hidden="true">!</span>
  {:else}
    <span class="wait" aria-hidden="true"></span>
  {/if}
</div>

<style>
  .file-thumb {
    border-radius: 8px;
    overflow: hidden;
    background: var(--md-surface-container-high);
    display: grid;
    place-items: center;
    flex: 0 0 auto;
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--md-outline-variant) 50%, transparent);
  }

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }

  .broken {
    font-weight: 800;
    color: var(--md-error);
  }

  .wait {
    width: 14px;
    height: 14px;
    border-radius: 50%;
    border: 2px solid color-mix(in srgb, var(--md-on-surface) 25%, transparent);
    border-top-color: var(--md-primary);
    animation: spin 0.8s linear infinite;
  }

  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }
</style>
