<script lang="ts">
  import { acquireThumbnailByKey } from "@/services/thumbnail-service";
  import { pageAspectRatio } from "@/lib/constants";
  import type { LibraryBookEntry } from "@/types/project";

  interface Props {
    entry: LibraryBookEntry;
  }

  let { entry }: Props = $props();

  let src = $state<string | null>(null);
  let failed = $state(false);

  const aspect = $derived(pageAspectRatio(entry.paperSize, entry.orientation));

  $effect(() => {
    if (!entry.coverThumbKey) {
      src = null;
      failed = false;
      return;
    }
    let cancelled = false;
    const handle = acquireThumbnailByKey(entry.coverThumbKey);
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

<div class="cover" style:aspect-ratio={aspect}>
  {#if src && !failed}
    <img {src} alt="" draggable="false" />
  {:else}
    <div class="placeholder" aria-hidden="true">
      <span class="initial">{entry.title.trim().charAt(0).toUpperCase() || "B"}</span>
      <span class="spine"></span>
    </div>
  {/if}
</div>

<style>
  .cover {
    width: 100%;
    border-radius: 10px;
    overflow: hidden;
    background: var(--book-paper);
    box-shadow:
      0 1px 2px rgba(0, 0, 0, 0.14),
      0 8px 20px -10px rgba(0, 0, 0, 0.35);
    position: relative;
  }

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }

  .placeholder {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    background: linear-gradient(150deg, #efe7f9, #ded2f0);
  }

  .initial {
    font-family: var(--md-font-family-display);
    font-size: 2.6rem;
    font-weight: 700;
    color: color-mix(in srgb, var(--md-primary) 60%, #443);
    opacity: 0.75;
  }

  .spine {
    position: absolute;
    left: 0;
    top: 0;
    bottom: 0;
    width: 10px;
    background: linear-gradient(to right, rgba(0, 0, 0, 0.16), transparent);
  }
</style>
