<script lang="ts">
  import { CheckCircle2, FolderOpen, Package, Unlink } from "@lucide/svelte";

  import Button from "@/components/ui/Button.svelte";
  import Dialog from "@/components/ui/Dialog.svelte";
  import Spinner from "@/components/ui/Spinner.svelte";
  import { buildManifest } from "@/features/project-io/manifest";
  import { GENERATOR, exportBook, ExportError } from "@/features/project-io/export";
  import { formatDateTime } from "@/i18n/format";
  import { t } from "@/i18n/locale.svelte";
  import { sanitizeFileName } from "@/lib/utils";
  import { pickSavePath } from "@/services/file-picker";
  import { ipc } from "@/services/ipc";
  import { ui } from "@/stores/ui-store.svelte";
  import type { Book } from "@/types/book";

  interface Props {
    open: boolean;
    book: Book;
    onclose: () => void;
  }

  let { open, book, onclose }: Props = $props();

  let mode = $state<"embed" | "linked">("embed");
  let busy = $state(false);
  let checking = $state(false);
  let missing: string[] = $state([]);
  let totalBytes = $state(0);
  let assetCount = $state(0);

  const defaultName = $derived(`${sanitizeFileName(book.title, "book")}.ptbook`);

  $effect(() => {
    if (!open) return;
    mode = "embed";
    void inspectAssets();
  });

  async function inspectAssets(): Promise<void> {
    checking = true;
    try {
      const build = buildManifest(book, { embed: true, generator: GENERATOR });
      assetCount = build.assets.length;
      const infos = await ipc.fileInfos(build.assets.map((asset) => asset.sourcePath));
      const found = new Set(infos.map((info) => info.path));
      missing = build.assets
        .filter((asset) => !found.has(asset.sourcePath))
        .map((asset) => asset.sourcePath);
      totalBytes = infos.reduce((sum, info) => sum + info.size, 0);
    } finally {
      checking = false;
    }
  }

  async function runExport(): Promise<void> {
    if (busy) return;
    const target = await pickSavePath(defaultName);
    if (!target) return;
    busy = true;
    try {
      const outcome = await exportBook({ book, embed: mode === "embed", targetPath: target });
      ui.showToast(
        outcome.embedded
          ? t("export.embeddedToast", { count: outcome.assetCount })
          : t("export.linkedToast"),
        "success",
        target,
      );
      onclose();
    } catch (error) {
      if (error instanceof ExportError) {
        ui.showToast(
          t(error.code === "unresolved" ? "export.errorUnresolved" : "export.errorMissing"),
          "error",
          error.details.slice(0, 3).join("\n"),
        );
      } else {
        ui.showToast(t("export.failed"), "error", String(error));
      }
    } finally {
      busy = false;
    }
  }

  function formatSize(bytes: number): string {
    if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
    return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  }
</script>

<Dialog
  {open}
  title={t("export.title")}
  subtitle={t("export.subtitle")}
  onClose={onclose}
  dismissable={!busy}
>
  <div class="stack">
    <div class="modes" role="radiogroup" aria-label={t("export.modeAria")}>
      <button
        class="mode-card"
        class:selected={mode === "embed"}
        role="radio"
        aria-checked={mode === "embed"}
        onclick={() => (mode = "embed")}
      >
        <span class="icon"><Package size={22} /></span>
        <span class="mode-title">{t("export.embed")}</span>
        <span class="mode-text">{t("export.embedText")}</span>
        {#if checking}
          <span class="meta"><Spinner size={14} /> {t("export.checking")}</span>
        {:else if missing.length > 0}
          <span class="meta error">{t("export.missingOnDisk", { count: missing.length })}</span>
        {:else}
          <span class="meta">
            {t("export.assetsMeta", {
              assets: t("export.assets", { count: assetCount }),
              size: formatSize(totalBytes),
            })}
          </span>
        {/if}
      </button>

      <button
        class="mode-card"
        class:selected={mode === "linked"}
        role="radio"
        aria-checked={mode === "linked"}
        onclick={() => (mode = "linked")}
      >
        <span class="icon"><Unlink size={22} /></span>
        <span class="mode-title">{t("export.manifestOnly")}</span>
        <span class="mode-text">{t("export.manifestText")}</span>
        <span class="meta">{t("export.smallest")}</span>
      </button>
    </div>

    {#if mode === "embed" && missing.length > 0}
      <div class="warning">
        <strong>{t("export.missingTitle")}</strong>
        <ul>
          {#each missing.slice(0, 5) as path}
            <li class="md-truncate" title={path}>{path}</li>
          {/each}
        </ul>
        {t("export.missingHint")}
      </div>
    {:else if mode === "linked"}
      <div class="note">{t("export.note")}</div>
    {/if}

    <div class="facts">
      <div class="fact">
        <span class="fact-label">{t("export.factBook")}</span>
        <span class="fact-value md-truncate">{book.title}</span>
      </div>
      <div class="fact">
        <span class="fact-label">{t("export.factPages")}</span>
        <span class="fact-value">{book.pages.length}</span>
      </div>
      <div class="fact">
        <span class="fact-label">{t("export.factGenerated")}</span>
        <span class="fact-value">{formatDateTime(Date.now())}</span>
      </div>
      <div class="fact">
        <span class="fact-label">{t("export.factSchema")}</span>
        <span class="fact-value">{t("export.schemaValue")}</span>
      </div>
    </div>

    <p class="hint">{t("export.neverModifies")}</p>
  </div>

  {#snippet actions()}
    <Button variant="text" onclick={onclose} disabled={busy}>{t("common.cancel")}</Button>
    <Button
      icon={FolderOpen}
      onclick={runExport}
      disabled={busy || (mode === "embed" && missing.length > 0)}
    >
      {#if busy}
        <Spinner size={16} />
      {:else}
        {t("export.save")}
      {/if}
    </Button>
  {/snippet}
</Dialog>

<style>
  .stack {
    display: flex;
    flex-direction: column;
    gap: 16px;
  }

  .modes {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 12px;
  }

  .mode-card {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 6px;
    padding: 16px;
    border-radius: var(--md-sys-shape-corner-large);
    border: 2px solid var(--md-outline-variant);
    background: var(--md-surface-container-lowest);
    text-align: left;
    transition:
      border-color var(--md-motion-duration-short) var(--md-motion-standard),
      background var(--md-motion-duration-short) var(--md-motion-standard);
    min-height: 150px;
  }

  .mode-card:hover {
    border-color: var(--md-outline);
  }

  .mode-card.selected {
    border-color: var(--md-primary);
    background: color-mix(in srgb, var(--md-primary-container) 40%, var(--md-surface-container-lowest));
  }

  .icon {
    display: inline-flex;
    color: var(--md-primary);
  }

  .mode-title {
    font-size: 0.9375rem;
    font-weight: 700;
  }

  .mode-text {
    font-size: 0.75rem;
    line-height: 1.45;
    color: var(--md-on-surface-variant);
  }

  .meta {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 0.6875rem;
    font-weight: 650;
    color: var(--md-on-surface-variant);
    margin-top: auto;
  }

  .meta.error {
    color: var(--md-error);
  }

  .warning {
    padding: 12px 14px;
    border-radius: var(--md-sys-shape-corner-medium);
    background: var(--md-error-container);
    color: var(--md-on-error-container);
    font-size: 0.75rem;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .warning ul {
    margin: 0;
    padding-left: 18px;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .note {
    padding: 12px 14px;
    border-radius: var(--md-sys-shape-corner-medium);
    background: var(--md-surface-container);
    color: var(--md-on-surface-variant);
    font-size: 0.75rem;
    line-height: 1.5;
  }

  .facts {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10px 18px;
    padding: 14px;
    border-radius: var(--md-sys-shape-corner-medium);
    background: var(--md-surface-container-low);
  }

  .fact {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .fact-label {
    font-size: 0.625rem;
    text-transform: uppercase;
    letter-spacing: 0.08em;
    font-weight: 700;
    color: var(--md-on-surface-variant);
  }

  .fact-value {
    font-size: 0.8125rem;
    font-weight: 600;
  }

  .hint {
    font-size: 0.6875rem;
    color: var(--md-on-surface-variant);
  }
</style>
