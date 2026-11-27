<script lang="ts">
  import { FilePlus2, ImagePlus, MoreVertical } from "@lucide/svelte";

  import PageThumb from "@/components/page-editor/PageThumb.svelte";
  import IconButton from "@/components/ui/IconButton.svelte";
  import Menu from "@/components/ui/Menu.svelte";
  import { t } from "@/i18n/locale.svelte";
  import { pickImage } from "@/services/file-picker";
  import { editor } from "@/stores/editor-store.svelte";
  import type { Book, Page } from "@/types/book";
  import type { MenuItem } from "@/components/ui/types";

  interface Props {
    book: Book;
    aspect: number;
    onaddimages: () => void;
  }

  let { book, aspect, onaddimages }: Props = $props();

  let listEl = $state<HTMLDivElement | null>(null);

  let pressed = $state<{ index: number; pageId: string; startY: number; pointerId: number } | null>(
    null,
  );
  let draggingIndex = $state<number | null>(null);

  function pageItems(): HTMLElement[] {
    if (!listEl) return [];
    return [...listEl.querySelectorAll<HTMLElement>("[data-page-row]")];
  }

  function indexAtY(clientY: number): number | null {
    const rows = pageItems();
    for (const row of rows) {
      const rect = row.getBoundingClientRect();
      if (clientY >= rect.top && clientY <= rect.bottom) {
        return Number(row.dataset.pageRow);
      }
    }
    if (rows.length > 0) {
      const first = rows[0].getBoundingClientRect();
      const last = rows[rows.length - 1].getBoundingClientRect();
      if (clientY < first.top) return 0;
      if (clientY > last.bottom) return rows.length - 1;
    }
    return null;
  }

  function onRowPointerDown(event: PointerEvent, page: Page, index: number): void {
    if (event.button !== 0) return;
    const target = event.target as HTMLElement;
    if (target.closest("[data-no-drag]")) return;
    pressed = { index, pageId: page.id, startY: event.clientY, pointerId: event.pointerId };
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  }

  function onRowPointerMove(event: PointerEvent): void {
    if (!pressed || event.pointerId !== pressed.pointerId) return;
    if (draggingIndex === null) {
      if (Math.abs(event.clientY - pressed.startY) < 6) return;
      draggingIndex = pressed.index;
    }
    const target = indexAtY(event.clientY);
    if (target !== null && target !== draggingIndex) {
      editor.movePage(draggingIndex, target);
      draggingIndex = target;
      pressed = { ...pressed, index: target };
    }
  }

  function onRowPointerUp(event: PointerEvent): void {
    if (!pressed || event.pointerId !== pressed.pointerId) return;
    if (draggingIndex === null) {
      editor.selectPage(pressed.pageId);
    }
    pressed = null;
    draggingIndex = null;
  }

  function onRowPointerCancel(): void {
    pressed = null;
    draggingIndex = null;
  }

  function pageMenuItems(): MenuItem[] {
    return [
      { id: "image", label: t("rail.menuImage") },
      { id: "insert", label: t("rail.menuInsert") },
      { id: "delete", label: t("rail.menuDelete"), danger: true, separator: true },
    ];
  }

  async function onPageMenu(action: string, page: Page, index: number): Promise<void> {
    if (action === "image") {
      const path = await pickImage();
      if (path) {
        const name = path.split(/[\\/]/).pop() ?? "image";
        editor.setImage({ path, name }, { kind: "page", pageId: page.id });
        editor.selectPage(page.id);
      }
      return;
    }
    if (action === "insert") {
      editor.selectPage(page.id, { navigate: false });
      editor.insertBlankPageAfter({ kind: "page", pageId: page.id });
      return;
    }
    if (action === "delete") {
      editor.deletePage(page.id);
    }
  }

  function subtitle(page: Page): string {
    if (page.type === "image" && page.image) return page.image.fileName;
    return t("rail.blankColour", { color: page.backgroundColor ?? "#FFFFFF" });
  }
</script>

<aside class="rail">
  <div class="rail-head">
    <div class="heading">
      <span class="md-title-medium">{t("rail.pages")}</span>
      <span class="count">{book.pages.length}</span>
    </div>
    <div class="head-actions">
      <IconButton
        label={t("rail.insertBlank")}
        size="sm"
        onclick={() => editor.insertBlankPageAfter()}
      >
        <FilePlus2 />
      </IconButton>
      <IconButton label={t("rail.addImages")} size="sm" onclick={onaddimages}>
        <ImagePlus />
      </IconButton>
    </div>
  </div>

  <div class="list md-scroll" bind:this={listEl}>
    <button
      class="item cover"
      class:selected={editor.selection.kind === "cover"}
      onclick={() => editor.selectCover()}
      aria-label={t("rail.cover")}
    >
      <div class="thumb-slot">
        <PageThumb surface={book.cover} surfaceKey={`${book.id}_cover`} {aspect} />
      </div>
      <span class="meta">
        <span class="title">{t("rail.cover")}</span>
        <span class="sub md-truncate">{book.cover.image?.fileName ?? t("rail.solidColour")}</span>
      </span>
    </button>

    <button
      class="item cover"
      class:selected={editor.selection.kind === "insideFrontCover"}
      onclick={() => editor.selectCoverKind("insideFrontCover")}
      aria-label={t("rail.insideFrontCover")}
    >
      <div class="thumb-slot">
        <PageThumb surface={book.insideFrontCover} surfaceKey={`${book.id}_inside_front`} {aspect} />
      </div>
      <span class="meta">
        <span class="title">{t("rail.insideFrontCover")}</span>
        <span class="sub md-truncate">{book.insideFrontCover.image?.fileName ?? t("rail.solidColour")}</span>
      </span>
    </button>

    {#each book.pages as page, index (page.id)}
      <div
        class="item page"
        class:selected={editor.selection.kind === "page" && editor.selection.pageId === page.id}
        class:dragging={draggingIndex === index}
        data-page-row={index}
        role="button"
        tabindex="0"
        aria-label={t("rail.rowAria", { n: index + 1, detail: subtitle(page) })}
        onpointerdown={(event) => onRowPointerDown(event, page, index)}
        onpointermove={onRowPointerMove}
        onpointerup={onRowPointerUp}
        onpointercancel={onRowPointerCancel}
        onkeydown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            editor.selectPage(page.id);
          }
        }}
      >
        <span class="grip" aria-hidden="true">
          <svg viewBox="0 0 8 16" width="8" height="16" fill="currentColor">
            <circle cx="2" cy="3" r="1.1" />
            <circle cx="6" cy="3" r="1.1" />
            <circle cx="2" cy="8" r="1.1" />
            <circle cx="6" cy="8" r="1.1" />
            <circle cx="2" cy="13" r="1.1" />
            <circle cx="6" cy="13" r="1.1" />
          </svg>
        </span>
        <div class="thumb-slot">
          <PageThumb surface={page} surfaceKey={page.id} {aspect} />
        </div>
        <span class="meta">
          <span class="title">{t("rail.pageN", { n: index + 1 })}</span>
          <span class="sub md-truncate">{subtitle(page)}</span>
        </span>
        <span class="row-actions" data-no-drag>
          <Menu
            items={pageMenuItems()}
            label={t("rail.actionsAria", { n: index + 1 })}
            align="end"
            onselect={(id) => onPageMenu(id, page, index)}
          >
            <MoreVertical size={16} />
          </Menu>
        </span>
      </div>
    {/each}

    {#if book.pages.length === 0}
      <div class="empty">
        <p class="md-body md-muted">{t("rail.emptyText")}</p>
        <button class="link" onclick={onaddimages}>{t("rail.emptyAction")}</button>
      </div>
    {/if}

    <button
      class="item cover"
      class:selected={editor.selection.kind === "insideBackCover"}
      onclick={() => editor.selectCoverKind("insideBackCover")}
      aria-label={t("rail.insideBackCover")}
    >
      <div class="thumb-slot">
        <PageThumb surface={book.insideBackCover} surfaceKey={`${book.id}_inside_back`} {aspect} />
      </div>
      <span class="meta">
        <span class="title">{t("rail.insideBackCover")}</span>
        <span class="sub md-truncate">{book.insideBackCover.image?.fileName ?? t("rail.solidColour")}</span>
      </span>
    </button>

    <button
      class="item cover"
      class:selected={editor.selection.kind === "backCover"}
      onclick={() => editor.selectBackCover()}
      aria-label={t("rail.backCover")}
    >
      <div class="thumb-slot">
        <PageThumb surface={book.backCover} surfaceKey={`${book.id}_back`} {aspect} />
      </div>
      <span class="meta">
        <span class="title">{t("rail.backCover")}</span>
        <span class="sub md-truncate">{book.backCover.image?.fileName ?? t("rail.solidColour")}</span>
      </span>
    </button>
  </div>
</aside>

<style>
  .rail {
    width: var(--md-comp-rail-width);
    flex: 0 0 var(--md-comp-rail-width);
    display: flex;
    flex-direction: column;
    min-height: 0;
    background: var(--md-surface-container-low);
    border-right: 1px solid color-mix(in srgb, var(--md-outline-variant) 55%, transparent);
  }

  .rail-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 14px 12px 10px 18px;
    gap: 8px;
    flex: 0 0 auto;
  }

  .heading {
    display: flex;
    align-items: baseline;
    gap: 8px;
  }

  .count {
    font-size: 0.75rem;
    font-weight: 700;
    color: var(--md-on-surface-variant);
    background: var(--md-surface-container-high);
    border-radius: 999px;
    padding: 2px 8px;
  }

  .head-actions {
    display: flex;
    gap: 2px;
  }

  .list {
    flex: 1 1 auto;
    min-height: 0;
    padding: 2px 10px 18px;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .item {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 6px 8px;
    border-radius: var(--md-sys-shape-corner-medium);
    text-align: left;
    border: 1px solid transparent;
    transition:
      background-color var(--md-motion-duration-short) var(--md-motion-standard),
      border-color var(--md-motion-duration-short) var(--md-motion-standard);
    min-height: 66px;
    width: 100%;
    position: relative;
    touch-action: none;
  }

  .item:hover {
    background: color-mix(in srgb, var(--md-on-surface) 5%, transparent);
  }

  .item.selected {
    background: var(--md-primary-container);
    border-color: color-mix(in srgb, var(--md-primary) 35%, transparent);
  }

  .item.dragging {
    opacity: 0.55;
    box-shadow: var(--md-elevation-3);
    z-index: 5;
  }

  .item.cover {
    background: var(--md-surface-container);
    border-color: color-mix(in srgb, var(--md-outline-variant) 45%, transparent);
  }

  .item.cover.selected {
    background: var(--md-primary-container);
  }

  .thumb-slot {
    height: 52px;
    display: flex;
    align-items: center;
    flex: 0 0 auto;
  }

  .meta {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
    flex: 1 1 auto;
  }

  .title {
    font-size: 0.8125rem;
    font-weight: 650;
    color: var(--md-on-surface);
    white-space: nowrap;
  }

  .sub {
    font-size: 0.6875rem;
    color: var(--md-on-surface-variant);
    max-width: 150px;
  }

  .grip {
    display: grid;
    place-items: center;
    width: 12px;
    color: color-mix(in srgb, var(--md-on-surface-variant) 55%, transparent);
    cursor: grab;
    flex: 0 0 auto;
  }

  .row-actions {
    display: flex;
    opacity: 0;
    transition: opacity var(--md-motion-duration-short) var(--md-motion-standard);
    flex: 0 0 auto;
  }

  .item:hover .row-actions,
  .item.selected .row-actions,
  .item:focus-within .row-actions {
    opacity: 1;
  }

  .empty {
    padding: 18px 12px;
    display: flex;
    flex-direction: column;
    gap: 8px;
    align-items: flex-start;
  }

  .link {
    color: var(--md-primary);
    font-weight: 600;
    font-size: 0.8125rem;
    padding: 4px 0;
  }

  .link:hover {
    text-decoration: underline;
  }
</style>
