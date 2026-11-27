<script lang="ts">
  import { ArrowLeft, BookOpen, Download, ImagePlus, Moon, Sun } from "@lucide/svelte";
  import { getCurrentWindow } from "@tauri-apps/api/window";

  import BookViewer from "@/components/book-viewer/BookViewer.svelte";
  import ExportDialog from "@/components/export-dialog/ExportDialog.svelte";
  import ImportWizard from "@/components/import-wizard/ImportWizard.svelte";
  import PageRail from "@/components/page-editor/PageRail.svelte";
  import PropertiesPanel from "@/components/page-editor/PropertiesPanel.svelte";
  import Button from "@/components/ui/Button.svelte";
  import IconButton from "@/components/ui/IconButton.svelte";
  import LanguageMenu from "@/components/ui/LanguageMenu.svelte";
  import Spinner from "@/components/ui/Spinner.svelte";
  import { pageAspectRatio } from "@/lib/constants";
  import { t } from "@/i18n/locale.svelte";
  import { bookStore } from "@/stores/book-store.svelte";
  import { editor } from "@/stores/editor-store.svelte";
  import { ui } from "@/stores/ui-store.svelte";
  import { viewer } from "@/stores/viewer-store.svelte";

  interface Props {
    bookId: string;
    onclose: () => void;
    onread: () => void;
  }

  let { bookId, onclose, onread }: Props = $props();

  let loading = $state(true);
  let failed = $state(false);
  let wizardOpen = $state(false);
  let exportOpen = $state(false);

  const book = $derived(bookStore.book);

  $effect(() => {
    const id = bookId;
    let cancelled = false;
    loading = true;
    failed = false;
    void (async () => {
      const ok = await bookStore.open(id);
      if (cancelled) return;
      loading = false;
      failed = !ok;
      if (ok) {
        const pending = viewer.takePendingPageIndex();
        editor.resetSelection();
        const book = bookStore.book;
        if (pending !== null && book && book.pages[pending]) {
          editor.selectPage(book.pages[pending].id);
        } else {
          editor.selectCover();
          viewer.reset();
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  });

  $effect(() => {
    const title = book?.title;
    if (!title) return;
    void getCurrentWindow()
      .setTitle(`${title} — ${t("common.appName")}`)
      .catch(() => undefined);
  });

  $effect(() => {
    return () => {
      void bookStore.flush();
    };
  });

  async function leave(): Promise<void> {
    await bookStore.flush();
    onclose();
  }

  async function read(): Promise<void> {
    await bookStore.flush();
    onread();
  }

  function setTitle(value: string): void {
    editor.setTitle(value);
  }

  const aspect = $derived(book ? pageAspectRatio(book.paperSize, book.orientation) : 0.7);
</script>

<div class="screen">
  <header class="topbar">
    <div class="left">
      <IconButton label={t("editor.backToLibrary")} onclick={leave}>
        <ArrowLeft />
      </IconButton>
      {#if book}
        <input
          class="title-input"
          value={book.title}
          aria-label={t("editor.titleAria")}
          spellcheck="false"
          maxlength="120"
          oninput={(event) => setTitle((event.currentTarget as HTMLInputElement).value)}
          onblur={(event) => {
            if (!(event.currentTarget as HTMLInputElement).value.trim()) {
              (event.currentTarget as HTMLInputElement).value = t("editor.untitled");
              setTitle(t("editor.untitled"));
            }
          }}
        />
      {:else}
        <span class="title-placeholder">{t("editor.loading")}</span>
      {/if}
      <span class="save-state" data-state={bookStore.saving ? "saving" : bookStore.dirty ? "dirty" : "saved"}>
        {#if bookStore.saving}
          {t("common.saving")}
        {:else if bookStore.dirty}
          {t("common.unsaved")}
        {:else}
          {t("common.saved")}
        {/if}
      </span>
    </div>

    <div class="right">
      <Button variant="tonal" icon={ImagePlus} onclick={() => (wizardOpen = true)}>
        {t("editor.addPages")}
      </Button>
      <Button variant="outlined" icon={Download} onclick={() => (exportOpen = true)}>
        {t("editor.export")}
      </Button>
      <Button variant="filled" icon={BookOpen} onclick={read} disabled={!book}>
        {t("editor.read")}
      </Button>
      <LanguageMenu />
      <IconButton
        label={ui.theme === "dark" ? t("common.themeToLight") : t("common.themeToDark")}
        onclick={() => ui.toggleTheme()}
      >
        {#if ui.theme === "dark"}<Sun />{:else}<Moon />{/if}
      </IconButton>
    </div>
  </header>

  {#if loading}
    <div class="loading"><Spinner size={30} /></div>
  {:else if failed || !book}
    <div class="failure">
      <h2 class="md-headline-medium">{t("editor.openFailedTitle")}</h2>
      <p class="md-body md-muted">{t("editor.openFailedBody")}</p>
      <Button variant="tonal" onclick={leave}>{t("editor.backToLibrary")}</Button>
    </div>
  {:else}
    <div class="workspace">
      <PageRail {book} {aspect} onaddimages={() => (wizardOpen = true)} />

      <main class="center">
        {#if book.pages.length === 0}
          <div class="empty-banner">
            <span class="md-title-medium">{t("editor.emptyTitle")}</span>
            <span class="md-body md-muted">{t("editor.emptyBody")}</span>
            <Button size="sm" variant="tonal" icon={ImagePlus} onclick={() => (wizardOpen = true)}>
              {t("editor.emptyAction")}
            </Button>
          </div>
        {/if}
        <div class="viewer-slot">
          <BookViewer {book} mode="edit" />
        </div>
      </main>

      <PropertiesPanel {book} />
    </div>
  {/if}
</div>

{#if book}
  <ImportWizard
    open={wizardOpen}
    mode="append"
    onclose={() => (wizardOpen = false)}
    oncreated={() => (wizardOpen = false)}
  />
  <ExportDialog open={exportOpen} {book} onclose={() => (exportOpen = false)} />
{/if}

<style>
  .screen {
    display: flex;
    flex-direction: column;
    height: 100%;
    min-height: 0;
    background: var(--md-surface);
  }

  .topbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    height: var(--md-comp-top-bar-height);
    padding: 0 16px 0 12px;
    flex: 0 0 auto;
    border-bottom: 1px solid color-mix(in srgb, var(--md-outline-variant) 45%, transparent);
    background: var(--md-surface-container-low);
  }

  .left {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    flex: 1;
  }

  .title-input {
    border: none;
    background: transparent;
    font-family: var(--md-font-family-display);
    font-size: 1.0625rem;
    font-weight: 700;
    letter-spacing: -0.01em;
    color: var(--md-on-surface);
    padding: 6px 10px;
    border-radius: var(--md-sys-shape-corner-small);
    min-width: 120px;
    max-width: 420px;
    width: 100%;
    user-select: text;
  }

  .title-input:hover {
    background: color-mix(in srgb, var(--md-on-surface) 6%, transparent);
  }

  .title-input:focus {
    background: var(--md-surface-container-highest);
    outline: 2px solid color-mix(in srgb, var(--md-primary) 55%, transparent);
  }

  .title-placeholder {
    font-weight: 700;
    color: var(--md-on-surface-variant);
    padding-left: 10px;
  }

  .save-state {
    font-size: 0.6875rem;
    font-weight: 600;
    color: var(--md-on-surface-variant);
    padding: 3px 10px;
    border-radius: 999px;
    background: var(--md-surface-container);
    white-space: nowrap;
  }

  .save-state[data-state="dirty"] {
    background: color-mix(in srgb, #f5b942 30%, var(--md-surface-container));
    color: var(--md-on-surface);
  }

  .save-state[data-state="saving"] {
    background: var(--md-primary-container);
    color: var(--md-on-primary-container);
  }

  .right {
    display: flex;
    align-items: center;
    gap: 8px;
    flex: 0 0 auto;
  }

  .workspace {
    flex: 1 1 auto;
    min-height: 0;
    display: flex;
  }

  .center {
    flex: 1 1 auto;
    min-width: 0;
    min-height: 0;
    display: flex;
    flex-direction: column;
    background: var(--viewer-background);
  }

  .empty-banner {
    display: flex;
    align-items: center;
    gap: 14px;
    padding: 12px 18px;
    background: var(--md-primary-container);
    color: var(--md-on-primary-container);
    flex: 0 0 auto;
  }

  .empty-banner :global(.md-body) {
    color: inherit;
    opacity: 0.8;
  }

  .viewer-slot {
    flex: 1 1 auto;
    min-height: 0;
    position: relative;
  }

  .loading,
  .failure {
    flex: 1 1 auto;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 14px;
    color: var(--md-primary);
  }

  .failure h2 {
    color: var(--md-on-surface);
  }
</style>
