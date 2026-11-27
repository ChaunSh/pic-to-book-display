<script lang="ts">
  import {
    ArrowDown,
    ArrowUp,
    ChevronsDown,
    ChevronsUp,
    ImagePlus,
    MoreVertical,
    Plus,
    Square,
    Trash2,
  } from "@lucide/svelte";

  import Button from "@/components/ui/Button.svelte";
  import ColorField from "@/components/ui/ColorField.svelte";
  import Menu from "@/components/ui/Menu.svelte";
  import Segmented from "@/components/ui/Segmented.svelte";
  import Select from "@/components/ui/Select.svelte";
  import TextField from "@/components/ui/TextField.svelte";
  import { FIT_MODES, PAPER_SIZE_ORDER } from "@/lib/constants";
  import { fitDescription, fitLabel, formatDateTime, paperLabel } from "@/i18n/format";
  import { t } from "@/i18n/locale.svelte";
  import { pickImage } from "@/services/file-picker";
  import { bookStore } from "@/stores/book-store.svelte";
  import { editor, type Selection } from "@/stores/editor-store.svelte";
  import { ui } from "@/stores/ui-store.svelte";
  import type { Book, FitMode, PageSurface, PaperSize, Sticker } from "@/types/book";
  import type { MenuItem } from "@/components/ui/types";

  interface Props {
    book: Book;
  }

  let { book }: Props = $props();

  const selection = $derived(editor.selection);
  const surface = $derived(editor.surfaceFor(book, selection));
  const pageIndex = $derived(
    selection.kind === "page" ? book.pages.findIndex((page) => page.id === selection.pageId) : -1,
  );
  const stickers = $derived(
    surface ? [...surface.stickers].sort((a, b) => b.zIndex - a.zIndex) : [],
  );
  const isPage = $derived(selection.kind === "page");

  const paperOptions = $derived(
    PAPER_SIZE_ORDER.map((size) => ({ value: size, label: paperLabel(size) })),
  );
  const orientationOptions = $derived([
    { value: "portrait", label: t("orientation.portrait") },
    { value: "landscape", label: t("orientation.landscape") },
  ]);
  const fitOptions = $derived(
    FIT_MODES.map((mode) => ({ value: mode, label: fitLabel(mode) })),
  );
  const surfaceKindOptions = $derived([
    { value: "image", label: t("panel.kindImage") },
    { value: "solid", label: t("panel.kindSolid") },
  ]);
  const stickerLayerItems = $derived<MenuItem[]>([
    { id: "front", label: t("panel.layerFront"), icon: ChevronsUp },
    { id: "forward", label: t("panel.layerForward"), icon: ArrowUp },
    { id: "backward", label: t("panel.layerBackward"), icon: ArrowDown },
    { id: "back", label: t("panel.layerBack"), icon: ChevronsDown },
    { id: "delete", label: t("panel.layerDelete"), icon: Trash2, danger: true, separator: true },
  ]);

  async function changeImage(target: Selection): Promise<void> {
    const path = await pickImage();
    if (!path) return;
    const name = path.split(/[\\/]/).pop() ?? "image";
    editor.setImage({ path, name }, target);
  }

  async function addSticker(target: Selection): Promise<void> {
    const path = await pickImage();
    if (!path) return;
    await editor.addStickerFromPath(path, target);
  }

  async function deletePage(): Promise<void> {
    if (!isPage || pageIndex < 0) return;
    const ok = await ui.confirm({
      title: t("panel.deleteTitle"),
      message: t("panel.deleteMessage", { n: pageIndex + 1 }),
      confirmLabel: t("panel.deleteConfirm"),
      danger: true,
    });
    if (!ok) return;
    editor.deletePage(book.pages[pageIndex].id);
  }

  function onStickerMenu(action: string, sticker: Sticker, target: Selection): void {
    if (action === "delete") {
      editor.removeSticker(sticker.id, target);
      return;
    }
    editor.layerSticker(sticker.id, action as "front" | "forward" | "backward" | "back", target);
  }

  const selectionLabel = $derived(
    selection.kind === "cover"
      ? t("panel.selectionCover")
      : selection.kind === "insideFrontCover"
        ? t("panel.selectionInsideFrontCover")
        : selection.kind === "insideBackCover"
          ? t("panel.selectionInsideBackCover")
          : selection.kind === "backCover"
            ? t("panel.selectionBackCover")
            : pageIndex >= 0
              ? t("panel.selectionPage", { n: pageIndex + 1 })
              : t("panel.selectionPageFallback"),
  );
</script>

{#snippet surfaceControls(target: Selection, current: PageSurface, expand: boolean)}
  <div class="stack">
    <Segmented
      options={surfaceKindOptions}
      value={current.type === "image" && current.image ? "image" : "solid"}
      ariaLabel={t("panel.kindAria")}
      grow
      onchange={(value) => {
        if (value === "image") {
          if (current.image) editor.setSurfaceKind("image", target);
          else void changeImage(target);
        } else {
          editor.clearImage(target);
        }
      }}
    />

    {#if current.type === "image" && current.image}
      <div class="file-row">
        <span class="file-name md-truncate" title={current.image.localPath ?? current.image.fileName}>
          {current.image.fileName}
        </span>
        <Button size="sm" variant="text" onclick={() => changeImage(target)}>
          {t("common.replace")}
        </Button>
      </div>
      <div class="stack-tight">
        <span class="label">{t("panel.imageFitting")}</span>
        <Segmented
          options={fitOptions}
          value={current.fitMode ?? book.defaultFitMode}
          ariaLabel={t("panel.fitAria")}
          grow
          onchange={(value) => editor.setFitMode(value as FitMode, target)}
        />
        <span class="hint">{fitDescription(current.fitMode ?? book.defaultFitMode)}</span>
      </div>
    {:else}
      <Button
        variant="tonal"
        size="sm"
        icon={ImagePlus}
        onclick={() => changeImage(target)}
      >
        {t("panel.chooseImage")}
      </Button>
    {/if}

    <ColorField
      label={t("panel.pageBackground")}
      value={current.backgroundColor ?? "#FFFFFF"}
      onchange={(color) => editor.setBackgroundColor(color, target)}
      hint={current.type === "solid" ? t("panel.blankPageColour") : t("panel.backgroundHint")}
    />

    {#if expand}
      <div class="actions-row">
        <Button
          variant="outlined"
          size="sm"
          icon={Square}
          onclick={() => editor.insertBlankPageAfter(target)}
        >
          {t("panel.insertBlank")}
        </Button>
        <Button variant="text" size="sm" icon={Trash2} onclick={deletePage}>
          {t("panel.deletePage")}
        </Button>
      </div>
    {/if}
  </div>
{/snippet}

{#snippet stickerControls(target: Selection, current: PageSurface)}
  <div class="stack">
    <div class="group-head">
      <span class="label">{t("panel.stickers")}</span>
      <span class="badge">{current.stickers.length}</span>
    </div>

    {#if stickers.length === 0}
      <p class="hint">{t("panel.noStickers")}</p>
    {:else}
      <div class="sticker-list">
        {#each stickers as sticker (sticker.id)}
          <div
            class="sticker-row"
            class:selected={editor.selectedStickerId === sticker.id}
          >
            <button
              class="sticker-select"
              onclick={() => editor.selectSticker(sticker.id)}
            >
              <span class="sticker-name md-truncate" title={sticker.image.fileName}>
                {sticker.image.fileName}
              </span>
              <span class="sticker-layer">{t("panel.layerN", { n: sticker.zIndex + 1 })}</span>
            </button>
            <Menu
              items={stickerLayerItems}
              label={t("panel.layerMenuAria")}
              align="end"
              onselect={(id) => onStickerMenu(id, sticker, target)}
            >
              <MoreVertical size={16} />
            </Menu>
          </div>
        {/each}
      </div>
    {/if}

    <Button variant="tonal" size="sm" icon={Plus} onclick={() => addSticker(target)}>
      {t("panel.addSticker")}
    </Button>
    <span class="hint">{t("panel.stickerHint")}</span>
  </div>
{/snippet}

<aside class="panel md-scroll">
  <section class="group">
    <h3 class="group-title">{t("panel.book")}</h3>
    <TextField
      label={t("panel.title")}
      value={book.title}
      oninput={(value) => editor.setTitle(value)}
      placeholder={t("wizard.bookTitle")}
    />
    <div class="grid-2">
      <Select
        label={t("panel.paperSize")}
        options={paperOptions}
        value={book.paperSize}
        onchange={(value) => editor.setPaperSize(value as PaperSize)}
      />
    </div>
    <div class="stack-tight">
      <span class="label">{t("panel.orientation")}</span>
      <Segmented
        options={orientationOptions}
        value={book.orientation}
        ariaLabel={t("panel.orientation")}
        grow
        onchange={(value) => editor.setOrientation(value as Book["orientation"])}
      />
    </div>
    <div class="stack-tight">
      <span class="label">{t("panel.defaultFit")}</span>
      <Segmented
        options={fitOptions}
        value={book.defaultFitMode}
        ariaLabel={t("panel.defaultFit")}
        grow
        onchange={(value) => editor.setDefaultFitMode(value as FitMode)}
      />
    </div>
  </section>

  <div class="md-divider"></div>

  <section class="group">
    <div class="group-head">
      <h3 class="group-title">{selectionLabel}</h3>
      {#if isPage}
        <span class="badge">{pageIndex + 1} / {book.pages.length}</span>
      {/if}
    </div>

    {#if surface}
      {@render surfaceControls(selection, surface, isPage)}
      <div class="md-divider"></div>
      {@render stickerControls(selection, surface)}
    {:else}
      <p class="hint">{t("panel.selectPageHint")}</p>
    {/if}
  </section>

  <div class="md-divider"></div>

  <section class="group footer">
    <div class="foot-row">
      <span class="hint">{t("panel.interiorPages", { count: book.pages.length })}</span>
      <span class="hint">
        {t("panel.paperMeta", {
          paper: paperLabel(book.paperSize),
          orientation: t(
            book.orientation === "portrait" ? "orientation.portrait" : "orientation.landscape",
          ),
        })}
      </span>
    </div>
    <div class="foot-row">
      <span class="hint">
        {#if bookStore.saving}
          {t("common.saving")}
        {:else if bookStore.dirty}
          {t("common.unsaved")}
        {:else}
          {t("common.saved")} · {formatDateTime(bookStore.lastSavedAt ?? book.updatedAt)}
        {/if}
      </span>
      <span class="hint">{t("common.edited", { time: formatDateTime(book.updatedAt) })}</span>
    </div>
    {#if bookStore.saveError}
      <p class="hint error">{t("editor.autoSaveFailedDetail", { error: bookStore.saveError })}</p>
    {/if}
  </section>
</aside>

<style>
  .panel {
    width: var(--md-comp-panel-width);
    flex: 0 0 var(--md-comp-panel-width);
    background: var(--md-surface-container-low);
    border-left: 1px solid color-mix(in srgb, var(--md-outline-variant) 55%, transparent);
    padding: 16px 18px 28px;
    display: flex;
    flex-direction: column;
    gap: 14px;
    min-height: 0;
  }

  .group {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .group-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .group-title {
    font-size: 0.8125rem;
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--md-on-surface-variant);
    margin: 0;
  }

  .badge {
    font-size: 0.6875rem;
    font-weight: 700;
    color: var(--md-on-surface-variant);
    background: var(--md-surface-container-high);
    border-radius: 999px;
    padding: 2px 8px;
    font-variant-numeric: tabular-nums;
  }

  .stack {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .stack-tight {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .label {
    font-size: var(--md-sys-typescale-label-medium-size);
    font-weight: 600;
    letter-spacing: 0.02em;
    color: var(--md-on-surface-variant);
  }

  .hint {
    font-size: var(--md-sys-typescale-label-small-size);
    color: var(--md-on-surface-variant);
    line-height: 1.4;
  }

  .hint.error {
    color: var(--md-error);
  }

  .file-row {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 6px 8px 6px 12px;
    border-radius: var(--md-sys-shape-corner-small);
    background: var(--md-surface-container);
  }

  .file-name {
    flex: 1;
    font-size: 0.75rem;
    color: var(--md-on-surface);
  }

  .actions-row {
    display: flex;
    gap: 6px;
    flex-wrap: wrap;
  }

  .grid-2 {
    display: grid;
    grid-template-columns: 1fr;
    gap: 10px;
  }

  .sticker-list {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .sticker-row {
    display: flex;
    align-items: center;
    gap: 4px;
    border-radius: var(--md-sys-shape-corner-small);
    border: 1px solid transparent;
    padding-right: 2px;
  }

  .sticker-row:hover {
    background: color-mix(in srgb, var(--md-on-surface) 5%, transparent);
  }

  .sticker-row.selected {
    background: var(--md-primary-container);
    border-color: color-mix(in srgb, var(--md-primary) 30%, transparent);
  }

  .sticker-select {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex: 1;
    min-width: 0;
    height: 38px;
    padding: 0 8px 0 10px;
    text-align: left;
  }

  .sticker-name {
    font-size: 0.75rem;
    font-weight: 600;
    min-width: 0;
  }

  .sticker-layer {
    font-size: 0.625rem;
    font-weight: 700;
    color: var(--md-on-surface-variant);
    white-space: nowrap;
  }

  .footer {
    margin-top: auto;
    gap: 6px;
  }

  .foot-row {
    display: flex;
    justify-content: space-between;
    gap: 8px;
  }
</style>
