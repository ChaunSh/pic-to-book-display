<script lang="ts">
  import { BookOpen, Clock3, FileUp, Images, MoreVertical, Plus, Search, Sun, Moon } from "@lucide/svelte";

  import BookCover from "@/components/library/BookCover.svelte";
  import ImportWizard from "@/components/import-wizard/ImportWizard.svelte";
  import RelinkDialog from "@/components/relink-dialog/RelinkDialog.svelte";
  import Button from "@/components/ui/Button.svelte";
  import Dialog from "@/components/ui/Dialog.svelte";
  import IconButton from "@/components/ui/IconButton.svelte";
  import LanguageMenu from "@/components/ui/LanguageMenu.svelte";
  import Menu from "@/components/ui/Menu.svelte";
  import TextField from "@/components/ui/TextField.svelte";
  import Spinner from "@/components/ui/Spinner.svelte";
  import { formatDateTime, orientationShort, pageCountLabel, paperLabel } from "@/i18n/format";
  import { t } from "@/i18n/locale.svelte";
  import { getAppInfo } from "@/services/app-paths";
  import { writeProject } from "@/services/book-storage";
  import { pickPtbook } from "@/services/file-picker";
  import { importEmbedded, inspectArchive, type ArchiveInspection } from "@/features/project-io/import";
  import { library } from "@/stores/library-store.svelte";
  import { ui } from "@/stores/ui-store.svelte";
  import type { LibraryBookEntry } from "@/types/project";
  import type { MenuItem } from "@/components/ui/types";

  interface Props {
    onopen: (bookId: string) => void;
  }

  let { onopen }: Props = $props();

  let search = $state("");
  /** Where this copy keeps its data (portable builds live next to the exe). */
  let storage = $state<{ path: string; portable: boolean } | null>(null);

  $effect(() => {
    void getAppInfo()
      .then((info) => {
        storage = { path: info.dataDir, portable: Boolean(info.portable) };
      })
      .catch(() => {
        storage = null;
      });
  });
  let wizardOpen = $state(false);
  let importing = $state(false);
  let renameTarget = $state<LibraryBookEntry | null>(null);
  let renameValue = $state("");
  let deleteTarget = $state<LibraryBookEntry | null>(null);
  let relinkInspection = $state<ArchiveInspection | null>(null);

  const filtered = $derived(
    library.entries.filter((entry) =>
      entry.title.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()),
    ),
  );

  $effect(() => {
    void library.init();
  });

  const cardMenu = $derived<MenuItem[]>([
    { id: "open", label: t("library.menu.open"), icon: BookOpen },
    { id: "rename", label: t("library.menu.rename") },
    { id: "duplicate", label: t("library.menu.duplicate") },
    { id: "delete", label: t("library.menu.delete"), danger: true, separator: true },
  ]);

  async function createBlank(): Promise<void> {
    try {
      const book = await library.create({ title: t("editor.untitled") });
      onopen(book.id);
    } catch (error) {
      ui.showToast(t("library.createFailed"), "error", String(error));
    }
  }

  async function onMenu(action: string, entry: LibraryBookEntry): Promise<void> {
    if (action === "open") {
      onopen(entry.id);
      return;
    }
    if (action === "rename") {
      renameTarget = entry;
      renameValue = entry.title;
      return;
    }
    if (action === "duplicate") {
      try {
        const copy = await library.duplicate(entry);
        if (copy) ui.showToast(t("library.duplicated", { title: copy.title }), "success");
      } catch (error) {
        ui.showToast(t("library.duplicateFailed"), "error", String(error));
      }
      return;
    }
    if (action === "delete") {
      deleteTarget = entry;
    }
  }

  async function confirmRename(): Promise<void> {
    if (!renameTarget) return;
    const title = renameValue.trim();
    if (!title) return;
    await library.rename(renameTarget, title);
    renameTarget = null;
    ui.showToast(t("library.renamed"), "success");
  }

  async function confirmDelete(): Promise<void> {
    if (!deleteTarget) return;
    const target = deleteTarget;
    deleteTarget = null;
    try {
      await library.remove(target);
      ui.showToast(t("library.deleted", { title: target.title }), "success");
    } catch (error) {
      ui.showToast(t("library.deleteFailed"), "error", String(error));
    }
  }

  async function importProject(): Promise<void> {
    const path = await pickPtbook();
    if (!path) return;
    importing = true;
    try {
      const inspection = await inspectArchive(path);
      if (inspection.manifest.embedded) {
        const book = await importEmbedded(inspection);
        await writeProject(book);
        await library.upsert(book);
        ui.showToast(t("library.imported", { title: book.title }), "success");
        onopen(book.id);
      } else {
        relinkInspection = inspection;
      }
    } catch (error) {
      ui.showToast(t("library.importFailed"), "error", String(error));
    } finally {
      importing = false;
    }
  }

  function wizardCreated(bookId: string): void {
    wizardOpen = false;
    onopen(bookId);
  }
</script>

<div class="screen">
  <header class="topbar">
    <div class="brand">
      <span class="mark" aria-hidden="true">
        <svg viewBox="0 0 32 32" width="26" height="26" fill="none">
          <rect x="3" y="5" width="11" height="22" rx="2.5" fill="currentColor" opacity="0.9" />
          <rect x="16" y="5" width="11" height="22" rx="2.5" fill="currentColor" opacity="0.55" />
          <path d="M15 5v22" stroke="currentColor" stroke-width="1.2" opacity="0.4" />
        </svg>
      </span>
      <div class="brand-text">
        <span class="brand-name">{t("common.appName")}</span>
        <span class="brand-sub">{t("common.tagline")}</span>
      </div>
    </div>

    <div class="topbar-actions">
      <Button variant="outlined" icon={FileUp} onclick={importProject} loading={importing}>
        {t("library.importProject")}
      </Button>
      <Button variant="filled" icon={Plus} onclick={createBlank}>{t("library.newBook")}</Button>
      <LanguageMenu />
      <IconButton
        label={ui.theme === "dark" ? t("common.themeToLight") : t("common.themeToDark")}
        onclick={() => ui.toggleTheme()}
      >
        {#if ui.theme === "dark"}<Sun />{:else}<Moon />{/if}
      </IconButton>
    </div>
  </header>

  <div class="body">
    <div class="hero">
      <h1 class="md-headline-large">{t("library.title")}</h1>
      <p class="md-body md-muted hero-meta">
        {#if library.loading}
          {t("library.loading")}
        {:else}
          {t("library.books", { count: library.entries.length })}
          {#if storage}
            <span class="dot" aria-hidden="true">·</span>
            {#if storage.portable}
              <span class="portable-chip">{t("library.portableBadge")}</span>
            {/if}
            <span class="data-path md-truncate" title={storage.path}>{storage.path}</span>
          {:else}
            · {t("library.storageNote")}
          {/if}
        {/if}
      </p>
    </div>

    <div class="toolbar">
      <div class="search">
        <Search size={17} />
        <input
          type="search"
          placeholder={t("library.search")}
          aria-label={t("library.search")}
          bind:value={search}
        />
      </div>
    </div>

    {#if library.loading}
      <div class="loading"><Spinner size={28} /></div>
    {:else}
      <div class="grid">
        <button class="new-card" onclick={createBlank}>
          <span class="new-icon"><Plus size={26} /></span>
          <span class="new-title">{t("library.newBook")}</span>
          <span class="new-hint">{t("library.newBookHint")}</span>
        </button>

        <button class="new-card" data-accent="primary" onclick={() => (wizardOpen = true)}>
          <span class="new-icon"><Images size={26} /></span>
          <span class="new-title">{t("library.fromImages")}</span>
          <span class="new-hint">{t("library.fromImagesHint")}</span>
        </button>

        {#each filtered as entry (entry.id)}
          <article class="card">
            <button
              class="card-open"
              aria-label={t("library.openAria", { title: entry.title })}
              onclick={() => onopen(entry.id)}
            ></button>
            <div class="card-cover">
              <BookCover {entry} />
            </div>
            <div class="card-body">
              <div class="card-title-row">
                <h3 class="card-title md-truncate" title={entry.title}>{entry.title}</h3>
                <span class="card-menu">
                  <Menu
                    items={cardMenu}
                    label={t("library.actionAria", { title: entry.title })}
                    onselect={(id) => onMenu(id, entry)}
                  >
                    <MoreVertical size={17} />
                  </Menu>
                </span>
              </div>
              <div class="card-meta">
                <span>{pageCountLabel(entry.pageCount)}</span>
                <span class="dot" aria-hidden="true">·</span>
                <span>{paperLabel(entry.paperSize)} {orientationShort(entry.orientation)}</span>
              </div>
              <div class="card-time">
                <Clock3 size={12} />
                <span>{formatDateTime(entry.updatedAt)}</span>
              </div>
            </div>
          </article>
        {/each}
      </div>

      {#if library.entries.length === 0}
        <div class="empty-hint">
          <p class="md-body md-muted">{t("library.empty")}</p>
        </div>
      {:else if filtered.length === 0}
        <div class="empty-hint">
          <p class="md-body md-muted">{t("library.noMatch", { query: search })}</p>
        </div>
      {/if}
    {/if}
  </div>
</div>

<ImportWizard
  open={wizardOpen}
  mode="new"
  onclose={() => (wizardOpen = false)}
  oncreated={wizardCreated}
/>

<RelinkDialog
  open={relinkInspection !== null}
  inspection={relinkInspection}
  onclose={() => (relinkInspection = null)}
  onimported={(bookId) => {
    relinkInspection = null;
    onopen(bookId);
  }}
/>

<Dialog
  open={renameTarget !== null}
  title={t("library.renameTitle")}
  onClose={() => (renameTarget = null)}
>
  <TextField
    label={t("library.renameField")}
    bind:value={renameValue}
    autofocus
    onenter={confirmRename}
    maxlength={120}
    placeholder={t("wizard.bookTitle")}
  />
  {#snippet actions()}
    <Button variant="text" onclick={() => (renameTarget = null)}>{t("common.cancel")}</Button>
    <Button onclick={confirmRename} disabled={!renameValue.trim()}>{t("common.rename")}</Button>
  {/snippet}
</Dialog>

<Dialog
  open={deleteTarget !== null}
  title={t("library.deleteTitle")}
  onClose={() => (deleteTarget = null)}
>
  <p class="md-body">{t("library.deleteBody", { title: deleteTarget?.title ?? "" })}</p>
  {#snippet actions()}
    <Button variant="text" onclick={() => (deleteTarget = null)}>{t("common.cancel")}</Button>
    <Button variant="danger" onclick={confirmDelete}>{t("common.delete")}</Button>
  {/snippet}
</Dialog>

<style>
  .screen {
    display: flex;
    flex-direction: column;
    height: 100%;
    min-height: 0;
    background:
      radial-gradient(120% 80% at 85% -10%, color-mix(in srgb, var(--md-primary-container) 55%, transparent), transparent 60%),
      var(--md-surface);
  }

  .topbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    height: var(--md-comp-top-bar-height);
    padding: 0 22px;
    flex: 0 0 auto;
    border-bottom: 1px solid color-mix(in srgb, var(--md-outline-variant) 40%, transparent);
    background: color-mix(in srgb, var(--md-surface) 82%, transparent);
    backdrop-filter: blur(12px);
  }

  .brand {
    display: flex;
    align-items: center;
    gap: 12px;
    min-width: 0;
  }

  .mark {
    display: grid;
    place-items: center;
    width: 40px;
    height: 40px;
    border-radius: 12px;
    background: var(--md-primary-container);
    color: var(--md-on-primary-container);
  }

  .brand-text {
    display: flex;
    flex-direction: column;
    line-height: 1.15;
    min-width: 0;
  }

  .brand-name {
    font-family: var(--md-font-family-display);
    font-size: 1rem;
    font-weight: 700;
    letter-spacing: -0.01em;
  }

  .brand-sub {
    font-size: 0.6875rem;
    color: var(--md-on-surface-variant);
  }

  .topbar-actions {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .body {
    flex: 1 1 auto;
    min-height: 0;
    overflow-y: auto;
    padding: 26px 32px 48px;
    display: flex;
    flex-direction: column;
    gap: 18px;
  }

  .hero {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .hero-meta {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
  }

  .data-path {
    max-width: 58ch;
    font-size: 0.75rem;
    font-family: var(--md-font-mono, ui-monospace, "Cascadia Mono", Consolas, monospace);
    opacity: 0.85;
  }

  .portable-chip {
    padding: 1px 8px;
    border-radius: 999px;
    font-size: 0.6875rem;
    font-weight: 650;
    letter-spacing: 0.02em;
    color: var(--md-on-primary-container);
    background: var(--md-primary-container);
  }

  .toolbar {
    display: flex;
    align-items: center;
    gap: 10px;
    max-width: 420px;
  }

  .search {
    display: flex;
    align-items: center;
    gap: 8px;
    height: 44px;
    padding: 0 14px;
    border-radius: var(--md-sys-shape-corner-full);
    background: var(--md-surface-container);
    color: var(--md-on-surface-variant);
    flex: 1;
  }

  .search:focus-within {
    box-shadow: 0 0 0 2px color-mix(in srgb, var(--md-primary) 45%, transparent);
  }

  .search input {
    flex: 1;
    min-width: 0;
    border: none;
    background: transparent;
    outline: none;
    font-size: 0.875rem;
    color: var(--md-on-surface);
    user-select: text;
  }

  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(186px, 1fr));
    gap: 20px;
    align-content: start;
  }

  .card {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 12px;
    border-radius: var(--md-sys-shape-corner-extra-large);
    background: var(--md-surface-container-low);
    border: 1px solid color-mix(in srgb, var(--md-outline-variant) 45%, transparent);
    transition:
      transform var(--md-motion-duration-medium) var(--md-motion-emphasized),
      box-shadow var(--md-motion-duration-medium) var(--md-motion-standard);
  }

  .card:hover {
    transform: translateY(-3px);
    box-shadow: var(--md-elevation-3);
  }

  .card-open {
    position: absolute;
    inset: 0;
    border-radius: inherit;
    z-index: 1;
  }

  .card-cover {
    position: relative;
    z-index: 0;
  }

  .card-body {
    display: flex;
    flex-direction: column;
    gap: 3px;
    padding: 0 4px 2px;
    min-width: 0;
  }

  .card-title-row {
    display: flex;
    align-items: center;
    gap: 4px;
    min-width: 0;
  }

  .card-title {
    font-size: 0.875rem;
    font-weight: 650;
    margin: 0;
    flex: 1;
    min-width: 0;
  }

  .card-menu {
    position: relative;
    z-index: 2;
    margin-right: -6px;
  }

  .card-meta {
    display: flex;
    align-items: center;
    gap: 5px;
    font-size: 0.6875rem;
    color: var(--md-on-surface-variant);
  }

  .card-time {
    display: flex;
    align-items: center;
    gap: 4px;
    font-size: 0.625rem;
    color: var(--md-on-surface-variant);
    opacity: 0.85;
  }

  .dot {
    opacity: 0.5;
  }

  .new-card {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    justify-content: center;
    gap: 6px;
    min-height: 220px;
    padding: 20px;
    border-radius: var(--md-sys-shape-corner-extra-large);
    border: 2px dashed color-mix(in srgb, var(--md-outline) 45%, transparent);
    color: var(--md-on-surface-variant);
    text-align: left;
    transition:
      border-color var(--md-motion-duration-short) var(--md-motion-standard),
      background var(--md-motion-duration-short) var(--md-motion-standard);
  }

  .new-card:hover {
    border-color: var(--md-primary);
    background: color-mix(in srgb, var(--md-primary) 6%, transparent);
    color: var(--md-on-surface);
  }

  .new-icon {
    display: grid;
    place-items: center;
    width: 48px;
    height: 48px;
    border-radius: 16px;
    background: var(--md-primary-container);
    color: var(--md-on-primary-container);
    margin-bottom: 6px;
  }

  .new-title {
    font-size: 0.9375rem;
    font-weight: 700;
    color: var(--md-on-surface);
  }

  .new-hint {
    font-size: 0.6875rem;
    line-height: 1.4;
  }

  .loading {
    display: grid;
    place-items: center;
    padding: 60px;
    color: var(--md-primary);
  }

  .empty-hint {
    padding: 8px 2px;
  }
</style>
