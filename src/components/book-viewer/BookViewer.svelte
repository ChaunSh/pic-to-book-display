<script lang="ts">
  import { untrack } from "svelte";
  import { ChevronLeft, ChevronRight, Maximize2, Minus, Plus, RotateCcw, Scan, MousePointer2, Sticker as StickerIcon } from "@lucide/svelte";

  import {
    angleFor,
    easeInOutCubic,
    progressFromDrag,
    shadingFor,
    shouldComplete,
    turnDuration,
    velocityBetween,
  } from "@/features/page-turning/engine";
  import {
    nextPosition,
    planTurn,
    prevPosition,
    spreadFor,
    SPREAD_OFFSETS,
  } from "@/features/page-turning/model";
  import { registerViewer } from "@/features/page-turning/controller";
  import { viewerPositionLabel } from "@/i18n/format";
  import { t } from "@/i18n/locale.svelte";
  import { DEFAULT_PAGE_BACKGROUND, pageAspectRatio } from "@/lib/constants";
  import { clamp } from "@/lib/utils";
  import { imageSize } from "@/services/image-service";
  import {
    preloadRendition,
    renditionEdgeFor,
    setRenditionInteractive,
    STICKER_RENDITION_EDGE,
  } from "@/services/rendition-service";
  import { editor, type Selection } from "@/stores/editor-store.svelte";
  import { viewer, MAX_ZOOM, MIN_ZOOM } from "@/stores/viewer-store.svelte";
  import type { Book, PageSurface as SurfaceModel } from "@/types/book";
  import type { SurfaceRef, TurnPlan, ViewerPosition } from "@/types/viewer";
  import PageSurface from "@/components/book-viewer/PageSurface.svelte";
  import IconButton from "@/components/ui/IconButton.svelte";
  import Segmented from "@/components/ui/Segmented.svelte";
  import Tooltip from "@/components/ui/Tooltip.svelte";

  interface Props {
    book: Book;
    mode: "edit" | "read";
  }

  let { book, mode }: Props = $props();

  const pageCount = $derived(book.pages.length);
  const spread = $derived(spreadFor(pageCount, viewer.position));
  const label = $derived(viewerPositionLabel(pageCount, viewer.position));

  /* ---------------------------------------------------------------- *
   * Sizing
   * ---------------------------------------------------------------- */

  let stageEl = $state<HTMLDivElement | null>(null);
  let stageW = $state(900);
  let stageH = $state(600);

  const aspect = $derived(pageAspectRatio(book.paperSize, book.orientation));

  const pageHeight = $derived.by(() => {
    const availableW = Math.max(200, stageW - 96);
    const availableH = Math.max(200, stageH - 96);
    const maxPageWidth = availableW / 2;
    return Math.max(160, Math.min(availableH, maxPageWidth / aspect));
  });
  const pageWidth = $derived(pageHeight * aspect);

  $effect(() => {
    const element = stageEl;
    if (!element) return;
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      stageW = entry.contentRect.width;
      stageH = entry.contentRect.height;
    });
    observer.observe(element);
    const rect = element.getBoundingClientRect();
    stageW = rect.width;
    stageH = rect.height;
    return () => observer.disconnect();
  });

  /* ---------------------------------------------------------------- *
   * Surface resolution
   * ---------------------------------------------------------------- */

  const BLANK_SURFACE: SurfaceModel = {
    type: "solid",
    backgroundColor: DEFAULT_PAGE_BACKGROUND,
    stickers: [],
  };

  function surfaceModel(ref: SurfaceRef | null): SurfaceModel | null {
    if (!ref) return null;
    switch (ref.kind) {
      case "cover":
        return book.cover;
      case "insideFrontCover":
        return book.insideFrontCover;
      case "insideBackCover":
        return book.insideBackCover;
      case "backCover":
        return book.backCover;
      case "blank":
        return BLANK_SURFACE;
      case "page":
        return book.pages[ref.index] ?? null;
      default:
        return null;
    }
  }

  function sameRef(a: SurfaceRef | null, b: SurfaceRef | null): boolean {
    if (!a || !b) return a === b;
    if (a.kind !== b.kind) return false;
    if (a.kind === "page" && b.kind === "page") return a.index === b.index;
    return true;
  }

  function selectionFor(ref: SurfaceRef | null): Selection | null {
    if (!ref) return null;
    if (
      ref.kind === "cover" ||
      ref.kind === "insideFrontCover" ||
      ref.kind === "insideBackCover" ||
      ref.kind === "backCover"
    ) {
      return { kind: ref.kind };
    }
    if (ref.kind === "page") {
      const page = book.pages[ref.index];
      return page ? { kind: "page", pageId: page.id } : null;
    }
    return null;
  }

  /* ---------------------------------------------------------------- *
   * Turn animation (StPageFlip-style)
   *
   * The rAF loop writes the sheet transform and the shading opacities
   * straight onto the DOM. Nothing reactive is touched per frame, and no
   * shadow / blur / filter is recomputed while the sheet rotates, so the
   * whole turn stays on the compositor.
   * ---------------------------------------------------------------- */

  let turning = $state(false);
  let plan = $state<TurnPlan | null>(null);
  let rafId: number | null = null;

  let sheetEl = $state<HTMLDivElement | null>(null);
  let leftShadeEl = $state<HTMLDivElement | null>(null);
  let rightShadeEl = $state<HTMLDivElement | null>(null);
  let frontShadeEl = $state<HTMLDivElement | null>(null);
  let backShadeEl = $state<HTMLDivElement | null>(null);

  /** Animation progress; deliberately not reactive (see above). */
  let progress = 0;

  // Covers are printed on board stock: a heavier sheet and a deeper shadow.
  const sheetIsCover = $derived(
    plan?.sheetFront?.kind === "cover" || plan?.sheetBack?.kind === "backCover",
  );

  const underLeft = $derived(turning && plan ? plan.underLeft : spread.left);
  const underRight = $derived(turning && plan ? plan.underRight : spread.right);

  function applyTurn(value: number): void {
    progress = value;
    const current = plan;
    if (!current) return;
    if (sheetEl) {
      sheetEl.style.transform = `rotateY(${angleFor(current.direction, value)}deg)`;
    }
    const shading = shadingFor(value);
    if (frontShadeEl) frontShadeEl.style.opacity = String(shading.sheet);
    if (backShadeEl) backShadeEl.style.opacity = String(shading.sheet);
    if (leftShadeEl) leftShadeEl.style.opacity = String(shading.left);
    if (rightShadeEl) rightShadeEl.style.opacity = String(shading.right);
    if (bookEl) {
      const offset = current.offsetFrom + (current.offsetTo - current.offsetFrom) * value;
      bookEl.style.transform = `translate3d(${offset * 100}%, 0, 0)`;
    }
  }

  $effect(() => {
    // Idle: the book sits at its location offset (covers are centred).
    const location = viewer.position.location;
    const busy = turning;
    untrack(() => {
      if (busy || !bookEl) return;
      bookEl.style.transform = `translate3d(${SPREAD_OFFSETS[location] * 100}%, 0, 0)`;
    });
  });

  $effect(() => {
    // The sheet mounts with the turn: paint its first frame before the paint.
    if (!turning) return;
    untrack(() => applyTurn(progress));
  });

  function cancelAnimation(): void {
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  function animate(
    from: number,
    to: number,
    duration: number,
    done: () => void,
  ): void {
    cancelAnimation();
    const start = performance.now();
    const step = (now: number) => {
      const t = clamp((now - start) / duration, 0, 1);
      applyTurn(from + (to - from) * easeInOutCubic(t));
      if (t >= 1) {
        rafId = null;
        done();
        return;
      }
      rafId = requestAnimationFrame(step);
    };
    rafId = requestAnimationFrame(step);
  }

  /** Stack shadows are driven imperatively; clear them once the sheet is gone
   *  so an empty half never keeps a leftover gradient "page" shadow. */
  function resetTurnVisuals(): void {
    if (leftShadeEl) leftShadeEl.style.opacity = "0";
    if (rightShadeEl) rightShadeEl.style.opacity = "0";
    if (frontShadeEl) frontShadeEl.style.opacity = "0";
    if (backShadeEl) backShadeEl.style.opacity = "0";
  }

  function finishTurn(): void {
    const target = plan?.to.position;
    turning = false;
    plan = null;
    progress = 0;
    viewer.turnState = "idle";
    setRenditionInteractive(false);
    resetTurnVisuals();
    if (target) {
      viewer.position = target;
      viewer.resetZoom();
    }
  }

  function abortTurn(): void {
    turning = false;
    plan = null;
    progress = 0;
    viewer.turnState = "idle";
    setRenditionInteractive(false);
    resetTurnVisuals();
  }

  function beginTurn(target: ViewerPosition, seconds = 1): void {
    if (turning || viewer.turnState !== "idle") return;
    const start = viewer.position;
    if (start.location === target.location && start.spreadIndex === target.spreadIndex) return;
    plan = planTurn(pageCount, start, target);
    progress = 0;
    turning = true;
    viewer.turnState = "completing";
    setRenditionInteractive(true);
    animate(0, 1, turnDuration(seconds), finishTurn);
  }

  $effect(() => {
    return () => setRenditionInteractive(false);
  });

  function goTo(position: ViewerPosition, options: { instant?: boolean } = {}): void {
    if (turning) abortTurn();
    const same =
      position.location === viewer.position.location &&
      position.spreadIndex === viewer.position.spreadIndex;
    if (same) return;

    const adjacent =
      nextPosition(pageCount, viewer.position)?.location === position.location &&
      (nextPosition(pageCount, viewer.position)?.spreadIndex ?? -1) === position.spreadIndex;
    const adjacentBack =
      prevPosition(pageCount, viewer.position)?.location === position.location &&
      (prevPosition(pageCount, viewer.position)?.spreadIndex ?? -1) === position.spreadIndex;

    if (!options.instant && (adjacent || adjacentBack)) {
      beginTurn(position);
      return;
    }
    viewer.setPosition(position);
  }

  function next(): void {
    const target = nextPosition(pageCount, viewer.position);
    if (target) beginTurn(target);
  }

  function prev(): void {
    const target = prevPosition(pageCount, viewer.position);
    if (target) beginTurn(target);
  }

  $effect(() => registerViewer({ goTo, next, prev, isBusy: () => turning }));

  $effect(() => {
    // An external position change (page deleted, rail jump) must not leave a
    // stale sheet half-way across the book.
    const current = viewer.position;
    untrack(() => {
      if (!turning || !plan) return;
      const to = plan.to.position;
      if (current.location === to.location && current.spreadIndex === to.spreadIndex) return;
      abortTurn();
    });
  });

  /* ---------------------------------------------------------------- *
   * Pointer gestures: page turns, zoom panning
   * ---------------------------------------------------------------- */

  let bookEl = $state<HTMLDivElement | null>(null);

  interface DragState {
    pointerId: number;
    startX: number;
    startY: number;
    direction: 1 | -1;
    startProgress: number;
    samples: { progress: number; time: number }[];
    moved: boolean;
    surface: SurfaceRef | null;
  }

  interface PanState {
    pointerId: number;
    startX: number;
    startY: number;
    panX: number;
    panY: number;
  }

  let drag = $state<DragState | null>(null);
  let pan = $state<PanState | null>(null);

  const canTurnPages = $derived(
    viewer.tool === "navigate" && !viewer.zooming && !turning,
  );

  function maxPanX(): number {
    return Math.max(0, (pageWidth * (viewer.zoom - 1)) / 2);
  }
  function maxPanY(): number {
    return Math.max(0, (pageHeight * (viewer.zoom - 1)) / 2);
  }

  function surfaceAt(clientX: number): SurfaceRef | null {
    const rect = bookEl?.getBoundingClientRect();
    if (!rect) return null;
    return clientX < rect.left + rect.width / 2 ? spread.left : spread.right;
  }

  function onPointerDown(event: PointerEvent): void {
    if (event.button !== 0) return;
    if (viewer.zooming) {
      if (!bookEl) return;
      bookEl.setPointerCapture(event.pointerId);
      pan = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        panX: viewer.panX,
        panY: viewer.panY,
      };
      return;
    }

    if (!canTurnPages) return;
    if (!bookEl) return;

    const rect = bookEl.getBoundingClientRect();
    const forward = event.clientX >= rect.left + rect.width / 2;
    const direction: 1 | -1 = forward ? 1 : -1;
    const candidate = forward
      ? nextPosition(pageCount, viewer.position)
      : prevPosition(pageCount, viewer.position);
    if (!candidate) return;
    // There is nothing to grab if that half is empty.
    if (forward && !spread.right) return;
    if (!forward && !spread.left) return;

    const target = forward ? spread.right : spread.left;
    const turnPlan = planTurn(pageCount, viewer.position, candidate);
    plan = turnPlan;
    progress = 0;
    turning = true;
    viewer.turnState = "dragging";
    setRenditionInteractive(true);
    bookEl.setPointerCapture(event.pointerId);
    drag = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      direction: turnPlan.direction,
      startProgress: 0,
      samples: [{ progress: 0, time: performance.now() }],
      moved: false,
      surface: target,
    };
  }

  function onPointerMove(event: PointerEvent): void {
    if (pan && event.pointerId === pan.pointerId) {
      const dx = event.clientX - pan.startX;
      const dy = event.clientY - pan.startY;
      viewer.panX = clamp(pan.panX + dx, -maxPanX(), maxPanX());
      viewer.panY = clamp(pan.panY + dy, -maxPanY(), maxPanY());
      return;
    }

    if (!drag || event.pointerId !== drag.pointerId) return;
    const dx = event.clientX - drag.startX;
    if (!drag.moved && Math.abs(dx) < 4) return;
    drag.moved = true;

    const nextProgress = progressFromDrag(drag.direction, dx, pageWidth * 2);
    applyTurn(nextProgress);
    const now = performance.now();
    drag.samples = [...drag.samples.slice(-4), { progress: nextProgress, time: now }];
  }

  function velocity(): number {
    if (!drag || drag.samples.length < 2) return 0;
    const samples = drag.samples;
    const last = samples[samples.length - 1];
    const first = samples[Math.max(0, samples.length - 3)];
    return velocityBetween(first, last);
  }

  function onPointerUp(event: PointerEvent): void {
    if (pan && event.pointerId === pan.pointerId) {
      pan = null;
      return;
    }
    if (!drag || event.pointerId !== drag.pointerId) return;

    const state = drag;
    drag = null;

    if (!state.moved) {
      // A plain click picks the surface (edit) and the zoom target (both modes).
      const rect = bookEl?.getBoundingClientRect();
      if (rect) {
        viewer.zoomTarget = event.clientX < rect.left + rect.width / 2 ? "left" : "right";
      }
      if (mode === "edit" && state.surface) {
        editor.selectSurfaceRef(state.surface);
      }
      abortTurn();
      return;
    }

    const v = velocity();
    const commit = shouldComplete(progress, v, state.direction);
    if (commit) {
      viewer.turnState = "completing";
      animate(progress, 1, turnDuration(1 - progress) * 0.8, finishTurn);
    } else {
      viewer.turnState = "canceling";
      animate(progress, 0, turnDuration(progress), abortTurn);
    }
  }

  function onPointerCancel(event: PointerEvent): void {
    if (pan?.pointerId === event.pointerId) {
      pan = null;
      return;
    }
    if (drag?.pointerId === event.pointerId) {
      drag = null;
      viewer.turnState = "canceling";
      animate(progress, 0, turnDuration(progress), abortTurn);
    }
  }

  /* ---------------------------------------------------------------- *
   * Zoom
   * ---------------------------------------------------------------- */

  function activeRef(): SurfaceRef | null {
    return viewer.zoomTarget === "left" ? spread.left : spread.right;
  }

  $effect(() => {
    // The cover sits on the right, the back cover on the left.
    viewer.zoomTarget = viewer.position.location === "back-cover" ? "left" : "right";
  });

  function zoomProps(ref: SurfaceRef | null): { zoom: number; panX: number; panY: number } {
    if (!viewer.zooming || turning) return { zoom: 1, panX: 0, panY: 0 };
    if (!sameRef(ref, activeRef())) return { zoom: 1, panX: 0, panY: 0 };
    return { zoom: viewer.zoom, panX: viewer.panX, panY: viewer.panY };
  }

  async function zoomToActualSize(): Promise<void> {
    const ref = activeRef();
    const model = surfaceModel(ref);
    const path = model?.type === "image" ? model.image?.localPath : undefined;
    if (!path) return;
    try {
      const size = await imageSize(path);
      const fit = model?.fitMode ?? "contain";
      const scaleX = pageWidth / size.width;
      const scaleY = pageHeight / size.height;
      const scale =
        fit === "fill" ? scaleX : fit === "cover" ? Math.max(scaleX, scaleY) : Math.min(scaleX, scaleY);
      if (scale <= 0) return;
      viewer.setZoom(clamp(1 / scale, MIN_ZOOM, MAX_ZOOM));
      viewer.panX = 0;
      viewer.panY = 0;
    } catch {
      // Unreadable image: leave the zoom untouched.
    }
  }

  function fitToWindow(): void {
    viewer.resetZoom();
  }

  $effect(() => {
    // Keep the pan inside the scaled page when the zoom level changes.
    const maxX = Math.max(0, (pageWidth * (viewer.zoom - 1)) / 2);
    const maxY = Math.max(0, (pageHeight * (viewer.zoom - 1)) / 2);
    if (Math.abs(viewer.panX) > maxX) viewer.panX = clamp(viewer.panX, -maxX, maxX);
    if (Math.abs(viewer.panY) > maxY) viewer.panY = clamp(viewer.panY, -maxY, maxY);
  });

  function onWheel(event: WheelEvent): void {
    if (!event.ctrlKey) return;
    event.preventDefault();
    if (event.deltaY < 0) viewer.zoomIn();
    else viewer.zoomOut();
  }

  /* ---------------------------------------------------------------- *
   * Sticker editing plumbing
   * ---------------------------------------------------------------- */

  function isEditingSurface(ref: SurfaceRef | null): boolean {
    if (mode !== "edit" || viewer.tool !== "sticker" || turning) return false;
    const selection = selectionFor(ref);
    if (!selection) return false;
    if (selection.kind !== editor.selection.kind) return false;
    if (selection.kind === "page" && editor.selection.kind === "page") {
      return selection.pageId === editor.selection.pageId;
    }
    return true;
  }

  function selectionMatches(ref: SurfaceRef | null): boolean {
    const selection = selectionFor(ref);
    if (!selection) return false;
    if (selection.kind !== editor.selection.kind) return false;
    if (selection.kind === "page" && editor.selection.kind === "page") {
      return selection.pageId === editor.selection.pageId;
    }
    return true;
  }

  $effect(() => {
    // Switching to the sticker tool while the edited surface is off-screen
    // would leave the user dragging invisible handles: follow the spread.
    if (mode !== "edit") return;
    const tool = viewer.tool;
    const current = spread;
    untrack(() => {
      if (tool !== "sticker") return;
      if (selectionMatches(current.left) || selectionMatches(current.right)) return;
      const target = current.right ?? current.left;
      if (target) editor.selectSurfaceRef(target, { navigate: false });
    });
  });

  function selectSticker(ref: SurfaceRef | null, id: string | null): void {
    const selection = selectionFor(ref);
    if (selection) editor.selectSurfaceRef(ref);
    editor.selectSticker(id);
  }

  function moveSticker(ref: SurfaceRef | null, id: string, x: number, y: number): void {
    const selection = selectionFor(ref);
    if (!selection) return;
    editor.updateSticker(id, { x, y }, selection);
  }

  function resizeSticker(ref: SurfaceRef | null, id: string, width: number): void {
    const selection = selectionFor(ref);
    if (!selection) return;
    editor.resizeSticker(id, width, selection);
  }

  /* ---------------------------------------------------------------- *
   * Lazy loading of neighbours
   *
   * Preloading the *renditions* keeps the next sheet's faces decoded, so the
   * turn starts with real pixels instead of shimmer placeholders.
   * ---------------------------------------------------------------- */

  $effect(() => {
    const references: (SurfaceRef | null)[] = [spread.left, spread.right];
    const nextPos = nextPosition(pageCount, viewer.position);
    if (nextPos) {
      const nextSpread = spreadFor(pageCount, nextPos);
      references.push(nextSpread.left, nextSpread.right);
    }
    const prevPos = prevPosition(pageCount, viewer.position);
    if (prevPos) {
      const prevSpread = spreadFor(pageCount, prevPos);
      references.push(prevSpread.left, prevSpread.right);
    }
    const pages = new Set<string>();
    const stickers = new Set<string>();
    for (const reference of references) {
      const model = surfaceModel(reference);
      if (!model) continue;
      if (model.type === "image" && model.image?.localPath) pages.add(model.image.localPath);
      for (const sticker of model.stickers) {
        if (sticker.image.localPath) stickers.add(sticker.image.localPath);
      }
    }
    if (pages.size === 0 && stickers.size === 0) return;
    // Preload exactly the rendition level the surfaces will ask for.
    const dpr = typeof window === "undefined" ? 1 : window.devicePixelRatio || 1;
    const pageEdge = renditionEdgeFor(Math.max(pageWidth, pageHeight) * dpr);
    const timer = setTimeout(() => {
      for (const path of pages) preloadRendition(path, pageEdge);
      for (const path of stickers) preloadRendition(path, STICKER_RENDITION_EDGE);
    }, 60);
    return () => clearTimeout(timer);
  });

  /* ---------------------------------------------------------------- *
   * Keyboard navigation
   * ---------------------------------------------------------------- */

  function isEditable(target: EventTarget | null): boolean {
    const element = target as HTMLElement | null;
    if (!element) return false;
    const tag = element.tagName;
    return (
      tag === "INPUT" ||
      tag === "TEXTAREA" ||
      tag === "SELECT" ||
      element.isContentEditable
    );
  }

  function onKeydown(event: KeyboardEvent): void {
    if (event.defaultPrevented) return;
    if (isEditable(event.target)) return;

    switch (event.key) {
      case "ArrowRight":
        event.preventDefault();
        next();
        break;
      case "ArrowLeft":
        event.preventDefault();
        prev();
        break;
      case "Home":
        event.preventDefault();
        goTo({ location: "front-cover", spreadIndex: 0 }, { instant: true });
        break;
      case "End":
        event.preventDefault();
        goTo({ location: "back-cover", spreadIndex: 0 }, { instant: true });
        break;
      case "Escape":
        if (viewer.zooming) {
          event.preventDefault();
          viewer.resetZoom();
        } else if (viewer.tool === "sticker") {
          event.preventDefault();
          if (editor.selectedStickerId) {
            editor.selectSticker(null);
          } else {
            viewer.setTool("navigate");
          }
        }
        break;
      case "Delete":
      case "Backspace":
        if (mode === "edit" && viewer.tool === "sticker" && editor.selectedStickerId) {
          event.preventDefault();
          editor.removeSticker(editor.selectedStickerId);
        }
        break;
      case "+":
      case "=":
        if (event.ctrlKey) {
          event.preventDefault();
          viewer.zoomIn();
        }
        break;
      case "-":
        if (event.ctrlKey) {
          event.preventDefault();
          viewer.zoomOut();
        }
        break;
      default:
        break;
    }
  }

  /* ---------------------------------------------------------------- *
   * Toolbar
   * ---------------------------------------------------------------- */

  const tools = $derived([
    {
      value: "navigate" as const,
      label: t("viewer.browse"),
      title: t("viewer.browseTitle"),
      icon: MousePointer2,
    },
    {
      value: "sticker" as const,
      label: t("viewer.stickers"),
      title: t("viewer.stickersTitle"),
      icon: StickerIcon,
    },
  ]);

  let controlsVisible = $state(true);
  let hideTimer: ReturnType<typeof setTimeout> | null = null;

  function wakeControls(): void {
    controlsVisible = true;
    if (mode !== "read") return;
    if (hideTimer) clearTimeout(hideTimer);
    hideTimer = setTimeout(() => (controlsVisible = false), 2600);
  }

  $effect(() => {
    wakeControls();
    return () => {
      if (hideTimer) clearTimeout(hideTimer);
    };
  });

  const zoomPercent = $derived(Math.round(viewer.zoom * 100));
  const canGoBack = $derived(prevPosition(pageCount, viewer.position) !== null);
  const canGoForward = $derived(nextPosition(pageCount, viewer.position) !== null);
</script>

<svelte:window onkeydown={onKeydown} onpointermove={wakeControls} />

<div class="viewer" class:read-mode={mode === "read"} bind:this={stageEl}>
  <div
    class="stage"
    role="region"
    aria-label={t("viewer.spreadAria", { label })}
    onpointerdown={onPointerDown}
    onpointermove={onPointerMove}
    onpointerup={onPointerUp}
    onpointercancel={onPointerCancel}
    onwheel={onWheel}
    class:grabbing={!!drag || !!pan}
    class:turnable={canTurnPages}
    tabindex="-1"
  >
    <div
      class="book"
      bind:this={bookEl}
      style:width={`${pageWidth * 2}px`}
      style:height={`${pageHeight}px`}
      data-state={turning ? "turning" : viewer.position.location}
    >
      <div class="half" data-side="left" class:is-empty={!underLeft} style:width={`${pageWidth}px`}>
        {#if underLeft}
          {@const model = surfaceModel(underLeft)}
          {#if model}
            <PageSurface
              surface={model}
              side="left"
              zoom={zoomProps(underLeft).zoom}
              panX={zoomProps(underLeft).panX}
              panY={zoomProps(underLeft).panY}
              {pageWidth}
              {pageHeight}
              showSpine={!!underRight}
              interactiveStickers={isEditingSurface(underLeft)}
              selectedStickerId={editor.selectedStickerId}
              onselectsticker={(id) => selectSticker(underLeft, id)}
              onmovesticker={(id, x, y) => moveSticker(underLeft, id, x, y)}
              onresizesticker={(id, w) => resizeSticker(underLeft, id, w)}
              onemptypointerdown={() => selectSticker(underLeft, null)}
            />
          {/if}
        {/if}
        <div class="stack-shadow" bind:this={leftShadeEl}></div>
      </div>

      <div class="half" data-side="right" class:is-empty={!underRight} style:width={`${pageWidth}px`}>
        {#if underRight}
          {@const model = surfaceModel(underRight)}
          {#if model}
            <PageSurface
              surface={model}
              side="right"
              zoom={zoomProps(underRight).zoom}
              panX={zoomProps(underRight).panX}
              panY={zoomProps(underRight).panY}
              {pageWidth}
              {pageHeight}
              showSpine={!!underLeft}
              interactiveStickers={isEditingSurface(underRight)}
              selectedStickerId={editor.selectedStickerId}
              onselectsticker={(id) => selectSticker(underRight, id)}
              onmovesticker={(id, x, y) => moveSticker(underRight, id, x, y)}
              onresizesticker={(id, w) => resizeSticker(underRight, id, w)}
              onemptypointerdown={() => selectSticker(underRight, null)}
            />
          {/if}
        {/if}
        <div class="stack-shadow" bind:this={rightShadeEl}></div>
      </div>

      {#if turning && plan}
        <div
          class="sheet"
          class:thick={sheetIsCover}
          bind:this={sheetEl}
          style:width={`${pageWidth}px`}
          style:height={`${pageHeight}px`}
        >
          {#if plan.sheetFront}
            {@const frontModel = surfaceModel(plan.sheetFront)}
            {#if frontModel}
              <div class="face front">
                <PageSurface surface={frontModel} side="right" {pageWidth} {pageHeight} showSpine={false} />
                <div class="face-shade" bind:this={frontShadeEl}></div>
              </div>
            {/if}
          {/if}
          {#if plan.sheetBack}
            {@const backModel = surfaceModel(plan.sheetBack)}
            {#if backModel}
              <div class="face back">
                <PageSurface surface={backModel} side="left" {pageWidth} {pageHeight} showSpine={false} />
                <div class="face-shade" bind:this={backShadeEl}></div>
              </div>
            {/if}
          {/if}
        </div>
      {/if}

      {#if underLeft && underRight}
        <div class="spine" aria-hidden="true"></div>
      {/if}
      <div class="book-shadow" aria-hidden="true"></div>
    </div>
  </div>

  <!-- Chrome -->
  <div class="chrome" class:hidden={mode === "read" && !controlsVisible}>
    <div class="chrome-group" data-align="start">
      <IconButton label={t("viewer.prev")} disabled={!canGoBack || turning} onclick={prev}>
        <ChevronLeft />
      </IconButton>
      <div class="indicator" aria-live="polite">{label}</div>
      <IconButton label={t("viewer.next")} disabled={!canGoForward || turning} onclick={next}>
        <ChevronRight />
      </IconButton>
    </div>

    <div class="chrome-group" data-align="center">
      {#if mode === "edit"}
        <Segmented
          options={tools}
          value={viewer.tool === "sticker" ? "sticker" : "navigate"}
          ariaLabel={t("viewer.toolAria")}
          onchange={(value) => viewer.setTool(value)}
        />
      {/if}
    </div>

    <div class="chrome-group" data-align="end">
      <Tooltip text={t("viewer.zoomOut")} side="top">
        <IconButton label={t("viewer.zoomOut")} disabled={viewer.zoom <= MIN_ZOOM} onclick={() => viewer.zoomOut()}>
          <Minus />
        </IconButton>
      </Tooltip>
      <button class="zoom-value" onclick={() => viewer.resetZoom()} title={t("viewer.zoomValueTitle")}>
        {zoomPercent}%
      </button>
      <Tooltip text={t("viewer.zoomIn")} side="top">
        <IconButton label={t("viewer.zoomIn")} disabled={viewer.zoom >= MAX_ZOOM} onclick={() => viewer.zoomIn()}>
          <Plus />
        </IconButton>
      </Tooltip>
      <Tooltip text={t("viewer.fitToWindow")} side="top">
        <IconButton label={t("viewer.fitToWindow")} onclick={fitToWindow}>
          <Maximize2 />
        </IconButton>
      </Tooltip>
      <Tooltip text={t("viewer.actualSize")} side="top">
        <IconButton label={t("viewer.actualSize")} onclick={zoomToActualSize}>
          <Scan />
        </IconButton>
      </Tooltip>
      <Tooltip text={t("viewer.resetZoom")} side="top">
        <IconButton label={t("viewer.resetZoom")} disabled={!viewer.zooming} onclick={fitToWindow}>
          <RotateCcw />
        </IconButton>
      </Tooltip>
    </div>
  </div>

  {#if mode === "edit" && viewer.tool === "sticker"}
    <div class="hint-bar">{t("viewer.stickerHint")}</div>
  {/if}
</div>

<style>
  .viewer {
    position: relative;
    width: 100%;
    height: 100%;
    min-height: 0;
    overflow: hidden;
    /* A stacking context keeps the 3D book from bleeding above docked UI. */
    isolation: isolate;
    z-index: 0;
    background:
      radial-gradient(120% 100% at 50% 0%, color-mix(in srgb, var(--viewer-background) 82%, #ffffff) 0%, var(--viewer-background) 62%),
      var(--viewer-background);
    display: flex;
    flex-direction: column;
  }

  .stage {
    position: relative;
    flex: 1 1 auto;
    min-height: 0;
    display: grid;
    place-items: center;
    perspective: 2800px;
    perspective-origin: 50% 46%;
    touch-action: none;
    outline: none;
  }

  .stage.turnable {
    cursor: grab;
  }

  .stage.grabbing {
    cursor: grabbing;
  }

  .book {
    position: relative;
    transform-style: preserve-3d;
    border-radius: 3px;
    background: transparent;
    transition: box-shadow var(--md-motion-duration-medium) var(--md-motion-standard);
    will-change: transform;
  }

  .half {
    position: absolute;
    top: 0;
    height: 100%;
    overflow: hidden;
    background: var(--book-paper);
    transition: background-color var(--md-motion-duration-short) var(--md-motion-standard);
  }

  /* A closed book only has one visible half: the other stays transparent so no
     phantom page (or shadow) shows beside the cover. */
  .half.is-empty {
    background: transparent;
    box-shadow: none;
  }

  .half[data-side="left"] {
    left: 0;
    border-radius: 3px 0 0 3px;
    box-shadow: -14px 16px 38px -22px var(--book-shadow-color);
  }

  .half[data-side="right"] {
    right: 0;
    border-radius: 0 3px 3px 0;
    box-shadow: 14px 16px 38px -22px var(--book-shadow-color);
  }

  /* Must stay after the data-side rules: `.half.is-empty` and
     `.half[data-side="…"]` have the same specificity, so declaring the reset
     first let the shadow win and an empty half cast a "ghost page" shadow. */
  .half.is-empty,
  .half[data-side].is-empty {
    background: transparent;
    box-shadow: none;
  }

  .stack-shadow {
    position: absolute;
    inset: 0;
    pointer-events: none;
    opacity: 0;
    background: linear-gradient(to right, rgba(10, 8, 14, 0.55), transparent 62%);
    will-change: opacity;
  }

  .half[data-side="left"] .stack-shadow {
    background: linear-gradient(to left, rgba(10, 8, 14, 0.55), transparent 62%);
  }

  .sheet {
    position: absolute;
    top: 0;
    left: 50%;
    transform-origin: left center;
    transform-style: preserve-3d;
    z-index: 12;
    /* The rAF loop writes `transform`; everything else is static so the
       compositor can just move the existing texture. */
    will-change: transform;
    box-shadow:
      -34px 14px 64px -22px rgba(15, 12, 22, 0.5),
      -6px 4px 18px -8px rgba(15, 12, 22, 0.28);
  }

  .sheet.thick {
    box-shadow:
      -46px 18px 78px -24px rgba(15, 12, 22, 0.6),
      -8px 6px 22px -8px rgba(15, 12, 22, 0.32);
  }

  .face {
    position: absolute;
    inset: 0;
    backface-visibility: hidden;
    -webkit-backface-visibility: hidden;
    background: var(--book-paper);
    overflow: hidden;
  }

  .sheet.thick .face {
    box-shadow:
      inset 0 0 0 1px rgba(20, 16, 12, 0.16),
      inset 0 0 22px rgba(20, 16, 12, 0.1);
  }

  .face.front {
    transform: rotateY(0deg);
    border-radius: 0 3px 3px 0;
  }

  .face.back {
    transform: rotateY(180deg);
    border-radius: 3px 0 0 3px;
  }

  .face-shade {
    position: absolute;
    inset: 0;
    pointer-events: none;
    opacity: 0;
    /* Plain alpha gradient (no blend mode: blending inside a rotating 3D
       layer forces an expensive off-screen pass every frame). */
    background: linear-gradient(
      to left,
      rgba(8, 6, 12, 0.86) 0%,
      rgba(8, 6, 12, 0.42) 42%,
      rgba(255, 255, 255, 0.04) 100%
    );
    will-change: opacity;
  }

  .face.back .face-shade {
    background: linear-gradient(
      to right,
      rgba(8, 6, 12, 0.86) 0%,
      rgba(8, 6, 12, 0.42) 42%,
      rgba(255, 255, 255, 0.04) 100%
    );
  }

  .spine {
    position: absolute;
    left: 50%;
    top: 0;
    bottom: 0;
    width: 16px;
    transform: translateX(-50%);
    pointer-events: none;
    background: linear-gradient(
      to right,
      rgba(20, 16, 12, 0) 0%,
      rgba(20, 16, 12, 0.22) 45%,
      rgba(20, 16, 12, 0.32) 50%,
      rgba(20, 16, 12, 0.22) 55%,
      rgba(20, 16, 12, 0) 100%
    );
    z-index: 9;
    opacity: 0.9;
  }

  .book-shadow {
    position: absolute;
    left: 2%;
    right: 2%;
    bottom: -26px;
    height: 42px;
    background: radial-gradient(closest-side, rgba(16, 12, 22, 0.24), transparent 78%);
    filter: blur(6px);
    pointer-events: none;
    z-index: -1;
    transition:
      left var(--md-motion-duration-medium) var(--md-motion-standard),
      right var(--md-motion-duration-medium) var(--md-motion-standard);
  }

  .book[data-state="front-cover"] .book-shadow {
    left: 50%;
  }

  .book[data-state="back-cover"] .book-shadow {
    right: 50%;
  }

  .chrome {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--md-space-3);
    padding: 12px 18px 16px;
    background: linear-gradient(to top, color-mix(in srgb, var(--viewer-background) 88%, transparent), transparent);
    transition: opacity var(--md-motion-duration-medium) var(--md-motion-standard), transform var(--md-motion-duration-medium) var(--md-motion-standard);
    z-index: 30;
    pointer-events: none;
  }

  .chrome.hidden {
    opacity: 0;
    transform: translateY(12px);
    pointer-events: none;
  }

  .chrome-group {
    display: flex;
    align-items: center;
    gap: var(--md-space-2);
    padding: 6px 8px;
    border-radius: var(--md-sys-shape-corner-full);
    /* No backdrop-filter: re-blurring the rotating book every frame is one of
       the most expensive things a viewer can do. */
    background: color-mix(in srgb, var(--md-surface-container-low) 96%, transparent);
    box-shadow: var(--md-elevation-2);
    border: 1px solid color-mix(in srgb, var(--md-outline-variant) 60%, transparent);
    pointer-events: auto;
  }

  .chrome-group[data-align="center"] {
    position: absolute;
    left: 50%;
    transform: translateX(-50%);
  }

  .indicator {
    min-width: 116px;
    text-align: center;
    font-size: var(--md-sys-typescale-label-large-size);
    font-weight: 600;
    letter-spacing: 0.01em;
    color: var(--md-on-surface);
    padding: 0 4px;
  }

  .zoom-value {
    min-width: 52px;
    height: 34px;
    border-radius: var(--md-sys-shape-corner-full);
    font-size: 0.75rem;
    font-weight: 700;
    color: var(--md-on-surface-variant);
    font-variant-numeric: tabular-nums;
  }

  .zoom-value:hover {
    background: color-mix(in srgb, var(--md-on-surface) 8%, transparent);
  }

  .hint-bar {
    position: absolute;
    top: 14px;
    left: 50%;
    transform: translateX(-50%);
    padding: 8px 16px;
    border-radius: var(--md-sys-shape-corner-full);
    background: color-mix(in srgb, var(--md-primary-container) 92%, transparent);
    color: var(--md-on-primary-container);
    font-size: 0.75rem;
    font-weight: 600;
    box-shadow: var(--md-elevation-1);
    z-index: 20;
    pointer-events: none;
  }

  @media (max-width: 900px) {
    .chrome {
      flex-wrap: wrap;
      justify-content: center;
    }
    .chrome-group[data-align="center"] {
      position: static;
      transform: none;
    }
  }
</style>
