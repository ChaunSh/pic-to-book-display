<script lang="ts">
  import { DEFAULT_PAGE_BACKGROUND } from "@/lib/constants";
  import { clamp } from "@/lib/utils";
  import { t } from "@/i18n/locale.svelte";
  import {
    MAX_RENDITION_EDGE,
    renditionEdgeFor,
    STICKER_RENDITION_EDGE,
  } from "@/services/rendition-service";
  import type { PageSurface as SurfaceModel, Sticker } from "@/types/book";
  import AssetImage from "@/components/ui/AssetImage.svelte";

  interface Props {
    surface: SurfaceModel;
    side: "left" | "right" | "single";
    fallbackBackground?: string;
    /** Non-null while a zoom transform should be applied. */
    zoom?: number;
    panX?: number;
    panY?: number;
    /** CSS pixel size of one page; drives rendition level selection. */
    pageWidth?: number;
    pageHeight?: number;
    showSpine?: boolean;
    interactiveStickers?: boolean;
    selectedStickerId?: string | null;
    onselectsticker?: (id: string) => void;
    onmovesticker?: (id: string, x: number, y: number) => void;
    onresizesticker?: (id: string, width: number) => void;
    onemptypointerdown?: (event: PointerEvent) => void;
  }

  let {
    surface,
    side,
    fallbackBackground = DEFAULT_PAGE_BACKGROUND,
    zoom = 1,
    panX = 0,
    panY = 0,
    pageWidth = 0,
    pageHeight = 0,
    showSpine = true,
    interactiveStickers = false,
    selectedStickerId = null,
    onselectsticker,
    onmovesticker,
    onresizesticker,
    onemptypointerdown,
  }: Props = $props();

  let pageEl = $state<HTMLDivElement | null>(null);

  /** Device pixels per CSS pixel; the rendition ladder works in real pixels. */
  const deviceScale = $derived(zoom * (typeof window === "undefined" ? 1 : window.devicePixelRatio || 1));
  const referenceSize = $derived(Math.max(pageWidth, pageHeight) || 900);

  const pageEdge = $derived(renditionEdgeFor(referenceSize * deviceScale));
  const pageNeedsOriginal = $derived(referenceSize * deviceScale > MAX_RENDITION_EDGE);

  /** Smallest ladder level that covers the sticker as it is drawn right now. */
  function stickerEdge(sticker: Sticker): number {
    const longest = Math.max(sticker.width * (pageWidth || 600), sticker.height * (pageHeight || 850));
    return longest > 0 ? renditionEdgeFor(longest * deviceScale) : STICKER_RENDITION_EDGE;
  }

  const background = $derived(surface.backgroundColor ?? fallbackBackground);
  const layers = $derived([...surface.stickers].sort((a, b) => a.zIndex - b.zIndex));
  const contentTransform = $derived(
    zoom === 1 && panX === 0 && panY === 0
      ? "none"
      : `translate3d(${panX}px, ${panY}px, 0) scale(${zoom})`,
  );
  const hasImage = $derived(surface.type === "image" && !!surface.image?.localPath);
  const fit = $derived(surface.fitMode ?? "contain");

  type DragKind = "move" | "resize";
  interface DragState {
    kind: DragKind;
    id: string;
    pointerId: number;
    startX: number;
    startY: number;
    rect: DOMRect;
    origin: { x: number; y: number; width: number; height: number };
    moved: boolean;
  }

  let drag = $state<DragState | null>(null);

  function beginMove(event: PointerEvent, sticker: Sticker): void {
    if (!interactiveStickers) return;
    if (event.button !== 0) return;
    event.stopPropagation();
    event.preventDefault();
    const rect = pageEl?.getBoundingClientRect();
    if (!rect) return;
    onselectsticker?.(sticker.id);
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    drag = {
      kind: "move",
      id: sticker.id,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      rect,
      origin: { x: sticker.x, y: sticker.y, width: sticker.width, height: sticker.height },
      moved: false,
    };
  }

  function beginResize(event: PointerEvent, sticker: Sticker): void {
    if (!interactiveStickers) return;
    event.stopPropagation();
    event.preventDefault();
    const rect = pageEl?.getBoundingClientRect();
    if (!rect) return;
    onselectsticker?.(sticker.id);
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    drag = {
      kind: "resize",
      id: sticker.id,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      rect,
      origin: { x: sticker.x, y: sticker.y, width: sticker.width, height: sticker.height },
      moved: false,
    };
  }

  function onPointerMove(event: PointerEvent): void {
    if (!drag || event.pointerId !== drag.pointerId) return;
    const dx = (event.clientX - drag.startX) / drag.rect.width;
    const dy = (event.clientY - drag.startY) / drag.rect.height;
    if (!drag.moved && Math.abs(dx) + Math.abs(dy) < 0.003) return;
    drag.moved = true;

    if (drag.kind === "move") {
      const x = clamp(drag.origin.x + dx, 0, Math.max(0, 1 - drag.origin.width));
      const y = clamp(drag.origin.y + dy, 0, Math.max(0, 1 - drag.origin.height));
      onmovesticker?.(drag.id, x, y);
    } else {
      const width = clamp(drag.origin.width + dx, 0.03, Math.min(1, 1 - drag.origin.x));
      onresizesticker?.(drag.id, width);
    }
  }

  function endDrag(event: PointerEvent): void {
    if (!drag || event.pointerId !== drag.pointerId) return;
    drag = null;
  }
</script>

<div
  class="page-surface"
  data-side={side}
  bind:this={pageEl}
  style:--page-bg={background}
>
  <div class="page-clip">
    <div class="page-content" style:transform={contentTransform}>
      {#if hasImage && surface.image}
        <AssetImage
          path={surface.image.localPath}
          alt={surface.image.fileName}
          {fit}
          maxEdge={pageEdge}
          full={pageNeedsOriginal}
        />
      {:else}
        <div class="page-solid" style:background={background}></div>
      {/if}

      {#if interactiveStickers}
        <button
          class="deselect-layer"
          type="button"
          aria-label={t("common.deselectSticker")}
          onpointerdown={(event) => onemptypointerdown?.(event)}
        ></button>
      {/if}

      {#if layers.length > 0}
        <div class="sticker-layer">
          {#each layers as sticker (sticker.id)}
            <div
              class="sticker"
              class:selected={selectedStickerId === sticker.id}
              class:interactive={interactiveStickers}
              data-sticker={sticker.id}
              style:left={`${sticker.x * 100}%`}
              style:top={`${sticker.y * 100}%`}
              style:width={`${sticker.width * 100}%`}
              style:height={`${sticker.height * 100}%`}
              style:z-index={sticker.zIndex + 1}
              {...interactiveStickers
                ? {
                    role: "button",
                    tabindex: 0,
                    "aria-label": t("viewer.stickerAria", { name: sticker.image.fileName }),
                  }
                : {}}
              onpointerdown={(event) => beginMove(event, sticker)}
              onpointermove={onPointerMove}
              onpointerup={endDrag}
              onpointercancel={endDrag}
              onkeydown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  onselectsticker?.(sticker.id);
                }
              }}
            >
              <AssetImage
                path={sticker.image.localPath}
                alt={sticker.image.fileName}
                fit="fill"
                maxEdge={stickerEdge(sticker)}
              />
              {#if interactiveStickers && selectedStickerId === sticker.id}
                <span class="sticker-outline" aria-hidden="true"></span>
                <span
                  class="resize-handle"
                  role="presentation"
                  onpointerdown={(event) => beginResize(event, sticker)}
                  onpointermove={onPointerMove}
                  onpointerup={endDrag}
                  onpointercancel={endDrag}
                ></span>
              {/if}
            </div>
          {/each}
        </div>
      {/if}
    </div>

    {#if showSpine}
      <div class="gutter" data-side={side} aria-hidden="true"></div>
    {/if}
    <div class="edge-light" aria-hidden="true"></div>
  </div>
</div>

<style>
  .page-surface {
    position: absolute;
    inset: 0;
    background: var(--book-paper);
    border-radius: 2px;
    overflow: hidden;
    isolation: isolate;
  }

  .page-clip {
    position: absolute;
    inset: 0;
    overflow: hidden;
    background: var(--page-bg);
  }

  .page-content {
    position: absolute;
    inset: 0;
    transform-origin: center center;
    will-change: transform;
  }

  .page-solid {
    position: absolute;
    inset: 0;
  }

  .deselect-layer {
    position: absolute;
    inset: 0;
    z-index: 0;
    background: transparent;
    border: none;
    cursor: default;
  }

  .sticker-layer {
    position: absolute;
    inset: 0;
    pointer-events: none;
  }

  .sticker {
    position: absolute;
    pointer-events: none;
    touch-action: none;
  }

  .sticker.interactive {
    pointer-events: auto;
    cursor: grab;
  }

  .sticker.interactive:active {
    cursor: grabbing;
  }

  .sticker :global(img) {
    width: 100%;
    height: 100%;
    display: block;
  }

  .sticker-outline {
    position: absolute;
    inset: -2px;
    border: 2px solid var(--md-primary);
    border-radius: 3px;
    pointer-events: none;
    box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.55);
  }

  .resize-handle {
    position: absolute;
    right: -9px;
    bottom: -9px;
    width: 18px;
    height: 18px;
    border-radius: 50%;
    background: var(--md-primary);
    border: 2px solid #fff;
    cursor: nwse-resize;
    box-shadow: var(--md-elevation-2);
    touch-action: none;
  }

  /* Deep shadow near the spine gives the pages physical depth. */
  .gutter {
    position: absolute;
    top: 0;
    bottom: 0;
    width: 16%;
    pointer-events: none;
    /* Alpha gradients instead of mix-blend-mode: blending inside a rotating 3D
       layer would force an off-screen pass on every animation frame. */
    opacity: 0.85;
  }

  .gutter[data-side="left"] {
    right: 0;
    background: linear-gradient(
      to left,
      rgba(20, 16, 12, var(--book-spine-darkness)) 0%,
      rgba(20, 16, 12, 0.06) 45%,
      transparent 100%
    );
  }

  .gutter[data-side="right"] {
    left: 0;
    background: linear-gradient(
      to right,
      rgba(20, 16, 12, var(--book-spine-darkness)) 0%,
      rgba(20, 16, 12, 0.06) 45%,
      transparent 100%
    );
  }

  .edge-light {
    position: absolute;
    inset: 0;
    pointer-events: none;
    background: linear-gradient(
      180deg,
      rgba(255, 255, 255, 0.16) 0%,
      transparent 12%,
      transparent 88%,
      rgba(0, 0, 0, 0.03) 100%
    );
  }
</style>
