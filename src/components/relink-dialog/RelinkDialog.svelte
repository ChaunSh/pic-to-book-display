<script lang="ts">
  import { FolderPlus, Link2, Search, TriangleAlert } from "@lucide/svelte";

  import Button from "@/components/ui/Button.svelte";
  import Dialog from "@/components/ui/Dialog.svelte";
  import Spinner from "@/components/ui/Spinner.svelte";
  import {
    applyResolvedPaths,
    buildLinkedDraft,
    type ArchiveInspection,
  } from "@/features/project-io/import";
  import { t } from "@/i18n/locale.svelte";
  import { folderNameOf } from "@/lib/utils";
  import { writeProject } from "@/services/book-storage";
  import { pickFolder, pickImage } from "@/services/file-picker";
  import { ipc } from "@/services/ipc";
  import {
    buildFilenameIndex,
    chooseResource,
    resolveResources,
    resolvedPathMap,
    summarizeLinks,
  } from "@/services/resource-linker";
  import { library } from "@/stores/library-store.svelte";
  import { ui } from "@/stores/ui-store.svelte";
  import type { Book } from "@/types/book";
  import type { FileInfo, ResourceLink } from "@/types/project";

  interface Props {
    open: boolean;
    inspection: ArchiveInspection | null;
    onclose: () => void;
    onimported: (bookId: string) => void;
  }

  let { open, inspection, onclose, onimported }: Props = $props();

  let draft = $state<Book | null>(null);
  let draftInspection = $state<ArchiveInspection | null>(null);
  let links = $state<ResourceLink[]>([]);
  let folders = $state<string[]>([]);
  let searching = $state(false);
  let busy = $state(false);
  let showLinked = $state(false);
  let index = $state<Map<string, string[]>>(new Map());

  const summary = $derived(summarizeLinks(links));
  const requiredNames = $derived(inspection ? inspection.required.map((item) => item.fileName) : []);
  const attention = $derived(links.filter((link) => !link.chosen));
  const linkedLinks = $derived(links.filter((link) => link.chosen));

  $effect(() => {
    if (!open || !inspection) return;
    if (draftInspection === inspection) return;
    draftInspection = inspection;
    draft = buildLinkedDraft(inspection);
    links = resolveResources(
      inspection.required.map((item) => item.fileName),
      new Map(),
    );
    folders = [];
    index = new Map();
    showLinked = false;
  });

  function rebuildLinks(): void {
    // Manual picks survive a re-scan; automatic links are recomputed so a newly
    // added folder that introduces a duplicate surfaces as ambiguous.
    const manual = new Map(
      links.filter((link) => link.manual && link.chosen).map((link) => [link.key, link.chosen!]),
    );
    links = resolveResources(requiredNames, index).map((link) => {
      const chosen = manual.get(link.key);
      return chosen ? { ...link, chosen, manual: true, status: "linked" as const } : link;
    });
  }

  async function search(): Promise<void> {
    if (folders.length === 0) return;
    searching = true;
    try {
      const found: FileInfo[] = [];
      for (const folder of folders) {
        try {
          found.push(...(await ipc.listImagesRecursive(folder)));
        } catch (error) {
          ui.showToast(
            t("relink.searchFailed", { folder: folderNameOf(folder) }),
            "error",
            String(error),
          );
        }
      }
      index = buildFilenameIndex(found);
      rebuildLinks();
      if (found.length === 0) {
        ui.showToast(t("relink.noImagesFound"), "info");
      }
    } finally {
      searching = false;
    }
  }

  async function addFolder(): Promise<void> {
    const folder = await pickFolder(t("dialog.searchImagesFolder"));
    if (!folder) return;
    if (!folders.includes(folder)) folders = [...folders, folder];
    await search();
  }

  async function removeFolder(folder: string): Promise<void> {
    folders = folders.filter((item) => item !== folder);
    index = new Map();
    links = resolveResources(requiredNames, new Map());
    if (folders.length > 0) await search();
  }

  async function browse(link: ResourceLink): Promise<void> {
    const path = await pickImage();
    if (!path) return;
    links = chooseResource(links, link.key, path);
  }

  function pickMatch(link: ResourceLink, path: string): void {
    if (!path) return;
    links = chooseResource(links, link.key, path);
  }

  async function finish(): Promise<void> {
    if (!draft) return;
    if (!summary.ready) {
      ui.showToast(t("relink.resolveFirst"), "error");
      return;
    }
    busy = true;
    try {
      const { book, unresolved } = applyResolvedPaths(draft, resolvedPathMap(links));
      if (unresolved.length > 0) {
        ui.showToast(t("relink.stillUnresolved"), "error", unresolved.slice(0, 3).join(", "));
        return;
      }
      await writeProject(book);
      await library.upsert(book);
      ui.showToast(t("relink.imported", { title: book.title }), "success");
      onimported(book.id);
    } catch (error) {
      ui.showToast(t("relink.importFailed"), "error", String(error));
    } finally {
      busy = false;
    }
  }

  function matchLabel(path: string): string {
    return `${fileName(path)} — ${folderNameOf(path) || path}`;
  }

  function fileName(path: string): string {
    return path.split(/[\\/]/).pop() ?? path;
  }
</script>

<Dialog
  {open}
  title={t("relink.title")}
  subtitle={t("relink.subtitle")}
  onClose={onclose}
  wide
  tall
  dismissable={!busy}
>
  <div class="stack">
    <div class="explain">
      <TriangleAlert size={17} />
      <div>
        <strong>{t("relink.noticeTitle")}</strong>
        {t("relink.notice")}
      </div>
    </div>

    <div class="folders">
      <div class="folders-head">
        <span class="label">{t("relink.searchFolders")}</span>
        <div class="folder-actions">
          <Button variant="tonal" size="sm" icon={FolderPlus} onclick={addFolder}>
            {t("relink.addFolder")}
          </Button>
          {#if folders.length > 0}
            <Button variant="text" size="sm" icon={Search} onclick={search} disabled={searching}>
              {t("relink.searchAgain")}
            </Button>
          {/if}
        </div>
      </div>
      {#if folders.length === 0}
        <p class="hint">{t("relink.noFoldersHint")}</p>
      {:else}
        <ul class="folder-list">
          {#each folders as folder (folder)}
            <li class="folder-chip">
              <span class="md-truncate" title={folder}>{folder}</span>
              <button
                class="chip-remove"
                aria-label={t("relink.stopSearching", { folder })}
                onclick={() => removeFolder(folder)}
              >
                ×
              </button>
            </li>
          {/each}
        </ul>
      {/if}
      {#if searching}
        <div class="searching"><Spinner size={16} /> {t("relink.searching")}</div>
      {/if}
    </div>

    <div class="summary-row">
      <span class="md-chip" data-tone="success">
        {t("relink.linkedChip", { count: summary.linked })}
      </span>
      <span class="md-chip" data-tone={summary.ambiguous > 0 ? "primary" : "primary"}>
        {t("relink.ambiguousChip", { count: summary.ambiguous })}
      </span>
      <span class="md-chip" data-tone={summary.missing > 0 ? "error" : "primary"}>
        {t("relink.missingChip", { count: summary.missing })}
      </span>
      <span class="md-chip">{t("relink.requiredChip", { count: summary.total })}</span>
    </div>

    {#if attention.length === 0 && summary.total > 0}
      <div class="ready">
        <Link2 size={18} />
        {t("relink.allLinked")}
      </div>
    {/if}

    <ul class="resource-list">
      {#each attention as link (link.key)}
        <li class="resource" data-status={link.status}>
          <span class="status" data-status={link.status}>
            {link.status === "ambiguous" ? t("relink.statusAmbiguous") : t("relink.statusMissing")}
          </span>
          <span class="name md-truncate" title={link.fileName}>{link.fileName}</span>
          <div class="resolve">
            {#if link.status === "ambiguous"}
              <select
                class="md-native-select compact"
                value={link.chosen ?? ""}
                aria-label={t("relink.chooseFileFor", { name: link.fileName })}
                onchange={(event) =>
                  pickMatch(link, (event.currentTarget as HTMLSelectElement).value)}
              >
                <option value="">{t("relink.chooseMatch")}</option>
                {#each link.matches as match (match)}
                  <option value={match}>{matchLabel(match)}</option>
                {/each}
              </select>
            {:else}
              <span class="hint">{t("relink.noFileFound")}</span>
            {/if}
            <Button variant="text" size="sm" onclick={() => browse(link)}>
              {t("common.browse")}
            </Button>
          </div>
        </li>
      {/each}
    </ul>

    {#if linkedLinks.length > 0}
      <div class="linked-block">
        <button class="linked-toggle" onclick={() => (showLinked = !showLinked)}>
          {showLinked
            ? t("relink.hideLinked", { count: linkedLinks.length })
            : t("relink.showLinked", { count: linkedLinks.length })}
        </button>
        {#if showLinked}
          <ul class="resource-list">
            {#each linkedLinks as link (link.key)}
              <li class="resource" data-status="linked">
                <span class="status" data-status="linked">{t("relink.statusLinked")}</span>
                <span class="name md-truncate" title={link.fileName}>{link.fileName}</span>
                <div class="resolve">
                  <span class="hint md-truncate" title={link.chosen}>{link.chosen}</span>
                  <Button variant="text" size="sm" onclick={() => browse(link)}>
                    {t("common.change")}
                  </Button>
                </div>
              </li>
            {/each}
          </ul>
        {/if}
      </div>
    {/if}
  </div>

  {#snippet actions()}
    <Button variant="text" onclick={onclose} disabled={busy}>{t("common.cancel")}</Button>
    <Button onclick={finish} disabled={busy || !summary.ready}>
      {#if busy}
        <Spinner size={16} />
      {:else}
        {t("relink.importBook")}
      {/if}
    </Button>
  {/snippet}
</Dialog>

<style>
  .stack {
    display: flex;
    flex-direction: column;
    gap: 14px;
  }

  .explain {
    display: flex;
    gap: 10px;
    padding: 12px 14px;
    border-radius: var(--md-sys-shape-corner-medium);
    background: var(--md-surface-container);
    font-size: 0.75rem;
    line-height: 1.5;
    color: var(--md-on-surface-variant);
  }

  .explain strong {
    color: var(--md-on-surface);
  }

  .folders {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .folders-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .folder-actions {
    display: flex;
    gap: 4px;
  }

  .label {
    font-size: var(--md-sys-typescale-label-medium-size);
    font-weight: 600;
    color: var(--md-on-surface-variant);
  }

  .hint {
    font-size: 0.75rem;
    color: var(--md-on-surface-variant);
    line-height: 1.4;
  }

  .folder-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .folder-chip {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 6px 8px 6px 12px;
    border-radius: var(--md-sys-shape-corner-small);
    background: var(--md-surface-container-low);
    font-size: 0.75rem;
    min-width: 0;
  }

  .folder-chip span {
    flex: 1;
    min-width: 0;
  }

  .chip-remove {
    width: 24px;
    height: 24px;
    border-radius: 50%;
    color: var(--md-on-surface-variant);
    flex: 0 0 auto;
  }

  .chip-remove:hover {
    background: color-mix(in srgb, var(--md-error) 14%, transparent);
    color: var(--md-error);
  }

  .searching {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 0.75rem;
    color: var(--md-on-surface-variant);
  }

  .summary-row {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .ready {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 10px 14px;
    border-radius: var(--md-sys-shape-corner-medium);
    background: var(--md-success-container);
    color: var(--md-on-success-container);
    font-size: 0.8125rem;
    font-weight: 600;
  }

  .resource-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .resource {
    display: grid;
    grid-template-columns: 92px 1fr 1.4fr;
    align-items: center;
    gap: 10px;
    padding: 8px 10px;
    border-radius: var(--md-sys-shape-corner-small);
    background: var(--md-surface-container-low);
    border: 1px solid transparent;
  }

  .resource[data-status="missing"] {
    background: color-mix(in srgb, var(--md-error-container) 45%, var(--md-surface-container-low));
  }

  .resource[data-status="ambiguous"] {
    background: color-mix(in srgb, #f5b942 20%, var(--md-surface-container-low));
  }

  .status {
    font-size: 0.625rem;
    font-weight: 800;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    padding: 3px 8px;
    border-radius: 999px;
    text-align: center;
  }

  .status[data-status="linked"] {
    background: var(--md-success-container);
    color: var(--md-on-success-container);
  }

  .status[data-status="missing"] {
    background: var(--md-error-container);
    color: var(--md-on-error-container);
  }

  .status[data-status="ambiguous"] {
    background: #f5b942;
    color: #3d2c00;
  }

  .name {
    font-size: 0.75rem;
    font-weight: 600;
    min-width: 0;
  }

  .resolve {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }

  .resolve .hint {
    flex: 1;
    min-width: 0;
  }

  .md-native-select.compact {
    height: 36px;
    font-size: 0.75rem;
    flex: 1;
    min-width: 0;
  }

  .linked-block {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .linked-toggle {
    align-self: flex-start;
    font-size: 0.75rem;
    font-weight: 650;
    color: var(--md-primary);
    padding: 4px 2px;
  }

  .linked-toggle:hover {
    text-decoration: underline;
  }
</style>
