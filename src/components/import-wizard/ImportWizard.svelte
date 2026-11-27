<script lang="ts">
  import { FolderOpen, Images, Trash2, TriangleAlert } from "@lucide/svelte";

  import FileThumb from "@/components/import-wizard/FileThumb.svelte";
  import Button from "@/components/ui/Button.svelte";
  import ColorField from "@/components/ui/ColorField.svelte";
  import Dialog from "@/components/ui/Dialog.svelte";
  import Segmented from "@/components/ui/Segmented.svelte";
  import Select from "@/components/ui/Select.svelte";
  import Spinner from "@/components/ui/Spinner.svelte";
  import TextField from "@/components/ui/TextField.svelte";
  import { buildOddEvenPlan, buildSequentialPlan, planToPages, summarizePlan, type PlanWarning } from "@/features/image-import/import-plan";
  import { sortFiles, type SortDirection, type SortField } from "@/features/image-import/sorting";
  import { paperLabel } from "@/i18n/format";
  import { t } from "@/i18n/locale.svelte";
  import { FIT_MODES, PAPER_SIZE_ORDER } from "@/lib/constants";
  import { fileNameOf, folderNameOf } from "@/lib/utils";
  import { ipc } from "@/services/ipc";
  import { filterImagePaths, listenForFileDrops, pickFolder, pickImages } from "@/services/file-picker";
  import { bookStore } from "@/stores/book-store.svelte";
  import { editor } from "@/stores/editor-store.svelte";
  import { library } from "@/stores/library-store.svelte";
  import { ui } from "@/stores/ui-store.svelte";
  import { viewer } from "@/stores/viewer-store.svelte";
  import type { FitMode, Orientation, PaperSize } from "@/types/book";
  import type { FileInfo } from "@/types/project";

  interface Props {
    open: boolean;
    mode: "new" | "append";
    onclose: () => void;
    oncreated: (bookId: string) => void;
  }

  let { open, mode, onclose, oncreated }: Props = $props();

  const steps = $derived([t("wizard.stepSource"), t("wizard.stepSort"), t("wizard.stepPreview")]);
  let step = $state(0);

  let importMode = $state<"sequential" | "odd-even">("sequential");
  let sortField = $state<SortField>("name");
  let sortDirection = $state<SortDirection>("asc");
  let oddFiles = $state<FileInfo[]>([]);
  let evenFiles = $state<FileInfo[]>([]);
  let dropTarget = $state<"odd" | "even">("odd");
  let dragActive = $state(false);

  let title = $state("");
  let paperSize = $state<PaperSize>("A4");
  let orientation = $state<Orientation>("portrait");
  let defaultFitMode = $state<FitMode>("contain");

  let coverPath = $state<string | null>(null);
  let coverColor = $state("#FFFFFF");
  let backCoverPath = $state<string | null>(null);
  let backCoverColor = $state("#FFFFFF");

  let notices = $state<{ kind: "error" | "warn"; text: string }[]>([]);
  let busy = $state(false);

  const sequentialPrimary = $derived(oddFiles);
  const plan = $derived(
    importMode === "sequential"
      ? buildSequentialPlan(sequentialPrimary, { field: sortField, direction: sortDirection })
      : buildOddEvenPlan(oddFiles, evenFiles, { field: sortField, direction: sortDirection }),
  );
  const summary = $derived(summarizePlan(plan));

  const sortFieldOptions = $derived([
    { value: "name", label: t("wizard.sortName") },
    { value: "modified", label: t("wizard.sortModified") },
  ]);
  const directionOptions = $derived(
    sortField === "name"
      ? [
          { value: "asc", label: t("wizard.dirNameAsc") },
          { value: "desc", label: t("wizard.dirNameDesc") },
        ]
      : [
          { value: "asc", label: t("wizard.dirTimeAsc") },
          { value: "desc", label: t("wizard.dirTimeDesc") },
        ],
  );
  const paperOptions = $derived(
    PAPER_SIZE_ORDER.map((size) => ({ value: size, label: paperLabel(size) })),
  );
  const orientationOptions = $derived([
    { value: "portrait", label: t("orientation.portrait") },
    { value: "landscape", label: t("orientation.landscape") },
  ]);
  const fitOptions = $derived(
    FIT_MODES.map((fit) => ({
      value: fit,
      label: t(`fit.${fit}` as Parameters<typeof t>[0]),
    })),
  );
  const modeOptions = $derived([
    { value: "sequential", label: t("wizard.modeSequential") },
    { value: "odd-even", label: t("wizard.modeOddEven") },
  ]);
  const dropTargetOptions = $derived([
    { value: "odd", label: t("wizard.odd") },
    { value: "even", label: t("wizard.even") },
  ]);

  let initialized = false;

  $effect(() => {
    if (!open) {
      initialized = false;
      return;
    }
    // Reset once per opening: creating the book changes `bookStore.book`, and
    // that must not wipe the collection mid-import.
    if (initialized) return;
    initialized = true;
    step = 0;
    importMode = "sequential";
    sortField = "name";
    sortDirection = "asc";
    oddFiles = [];
    evenFiles = [];
    dropTarget = "odd";
    title = "";
    paperSize = bookStore.book?.paperSize ?? "A4";
    orientation = bookStore.book?.orientation ?? "portrait";
    defaultFitMode = bookStore.book?.defaultFitMode ?? "contain";
    coverPath = null;
    coverColor = "#FFFFFF";
    backCoverPath = null;
    backCoverColor = "#FFFFFF";
    notices = [];
    busy = false;
  });

  function notice(kind: "error" | "warn", text: string): void {
    if (!notices.some((item) => item.text === text)) notices = [...notices, { kind, text }];
  }

  async function expandPaths(paths: string[]): Promise<string[]> {
    const files: string[] = [];
    for (const path of paths) {
      const extension = path.split(".").pop()?.toLowerCase() ?? "";
      if (["png", "jpg", "jpeg", "webp", "bmp"].includes(extension)) {
        files.push(path);
        continue;
      }
      try {
        const listing = await ipc.listImagesRecursive(path);
        if (listing.length === 0) {
          notice("warn", t("wizard.noImagesInFolder", { path }));
        }
        files.push(...listing.map((item) => item.path));
      } catch {
        notice("error", t("wizard.notImageOrFolder", { path }));
      }
    }
    return files;
  }

  async function addPaths(paths: string[], target: "odd" | "even"): Promise<void> {
    if (paths.length === 0) return;
    const files = await expandPaths(paths);
    const wanted = files.filter((path) => ![...oddFiles, ...evenFiles].some((f) => f.path === path));
    if (wanted.length === 0) return;
    const infos = await ipc.fileInfos(wanted);
    if (infos.length < wanted.length) notice("warn", t("wizard.someSkipped"));
    if (target === "odd" || importMode === "sequential") {
      oddFiles = [...oddFiles, ...infos];
    } else {
      evenFiles = [...evenFiles, ...infos];
    }
    if (mode === "new" && !title.trim()) {
      const folder = folderNameOf(infos[0]?.path ?? "");
      title = folder || t("wizard.untitled");
    }
  }

  async function addViaPicker(target: "odd" | "even"): Promise<void> {
    const paths = await pickImages();
    await addPaths(paths, target);
  }

  async function addViaFolder(target: "odd" | "even"): Promise<void> {
    const folder = await pickFolder(t("dialog.chooseImageFolder"));
    if (folder) await addPaths([folder], target);
  }

  async function chooseCover(which: "cover" | "backCover"): Promise<void> {
    const paths = await pickImages();
    const path = paths[0];
    if (!path) return;
    if (which === "cover") coverPath = path;
    else backCoverPath = path;
  }

  function removeFile(which: "odd" | "even", path: string): void {
    if (which === "odd") oddFiles = oddFiles.filter((file) => file.path !== path);
    else evenFiles = evenFiles.filter((file) => file.path !== path);
  }

  function clearCollection(which: "odd" | "even"): void {
    if (which === "odd") oddFiles = [];
    else evenFiles = [];
  }

  $effect(() => {
    if (!open) return;
    let unlisten: (() => void) | null = null;
    let cancelled = false;
    void listenForFileDrops({
      onEnter: () => (dragActive = true),
      onOver: () => (dragActive = true),
      onLeave: () => (dragActive = false),
      onDrop: (paths) => {
        dragActive = false;
        void addPaths(paths, importMode === "sequential" ? "odd" : dropTarget);
      },
    }).then((fn) => {
      if (cancelled) fn();
      else unlisten = fn;
    });
    return () => {
      cancelled = true;
      unlisten?.();
      dragActive = false;
    };
  });

  function canGoNext(): boolean {
    if (busy) return false;
    if (step === 0) return summary.images > 0;
    if (step === 2) return summary.images > 0;
    return true;
  }

  async function nextStep(): Promise<void> {
    if (!canGoNext()) return;
    if (step < steps.length - 1) {
      step += 1;
      return;
    }
    await commit();
  }

  async function commit(): Promise<void> {
    if (summary.images === 0) return;
    busy = true;
    try {
      const pages = planToPages(plan, mode === "append" ? (bookStore.book?.defaultFitMode ?? defaultFitMode) : defaultFitMode);

      if (mode === "append") {
        editor.appendPages(pages);
        await bookStore.flush();
        ui.showToast(t("wizard.addedToast", { count: pages.length }), "success");
        onclose();
        return;
      }

      const book = await library.create({
        title: title.trim() || t("wizard.untitled"),
        paperSize,
        orientation,
        defaultFitMode,
      });
      const opened = await bookStore.open(book.id);
      if (!opened) {
        ui.showToast(t("wizard.createdNotOpened"), "error");
        onclose();
        return;
      }
      editor.selectCover({ navigate: false });
      editor.appendPages(pages);
      // The editor mounts after this dialog closes; it consumes this request so
      // a freshly imported book opens on its first page.
      if (pages[0]) viewer.pendingPageIndex = 0;
      if (coverPath) {
        editor.setImage({ path: coverPath, name: fileNameOf(coverPath) }, { kind: "cover" });
      } else if (coverColor !== "#FFFFFF") {
        editor.setBackgroundColor(coverColor, { kind: "cover" });
      }
      if (backCoverPath) {
        editor.setImage({ path: backCoverPath, name: fileNameOf(backCoverPath) }, { kind: "backCover" });
      } else if (backCoverColor !== "#FFFFFF") {
        editor.setBackgroundColor(backCoverColor, { kind: "backCover" });
      }
      await bookStore.flush();
      ui.showToast(t("wizard.importedToast", { count: summary.images }), "success");
      oncreated(book.id);
    } catch (error) {
      ui.showToast(t("wizard.importFailed"), "error", String(error));
    } finally {
      busy = false;
    }
  }

  function sortedPreview(files: FileInfo[]): FileInfo[] {
    return sortFiles(files, { field: sortField, direction: sortDirection });
  }

  function warningText(warning: PlanWarning): string {
    switch (warning.code) {
      case "no-odd":
        return t("wizard.warnNoOdd");
      case "no-even":
        return t("wizard.warnNoEven");
      case "blanks":
        return t("wizard.warnBlanks", { count: warning.count });
      default:
        return "";
    }
  }

  function rowLabel(row: { kind: "image" | "blank"; reason?: "missing-odd" | "missing-even" }): string {
    if (row.kind === "blank") {
      return t(row.reason === "missing-even" ? "wizard.blankEven" : "wizard.blankOdd");
    }
    return "";
  }

  const totalBytes = $derived(
    [...oddFiles, ...(importMode === "odd-even" ? evenFiles : [])].reduce(
      (sum, file) => sum + file.size,
      0,
    ),
  );
</script>

{#snippet collection(which: "odd" | "even")}
  {@const files = which === "odd" ? oddFiles : evenFiles}
  {@const accent = which === "odd" ? "odd" : "even"}
  <div class="collection" data-accent={accent}>
    <div class="collection-head">
      <div>
        <h4 class="collection-title">
          {importMode === "sequential"
            ? t("wizard.collectionImages")
            : which === "odd"
              ? t("wizard.collectionOdd")
              : t("wizard.collectionEven")}
        </h4>
        <p class="hint">{t("wizard.images", { count: files.length })}</p>
      </div>
      <div class="collection-actions">
        <Button variant="text" size="sm" icon={Images} onclick={() => addViaPicker(which)}>
          {t("wizard.files")}
        </Button>
        <Button variant="text" size="sm" icon={FolderOpen} onclick={() => addViaFolder(which)}>
          {t("wizard.folder")}
        </Button>
        {#if files.length > 0}
          <Button variant="text" size="sm" icon={Trash2} onclick={() => clearCollection(which)}>
            {t("common.clear")}
          </Button>
        {/if}
      </div>
    </div>

    {#if files.length === 0}
      <button class="dropzone" onclick={() => addViaPicker(which)}>
        <Images size={26} />
        <span class="md-label">{t("wizard.pickHint")}</span>
        <span class="hint">{t("wizard.dropHint")}</span>
      </button>
    {:else}
      <ul class="file-list">
        {#each sortedPreview(files).slice(0, 8) as file (file.path)}
          <li class="file-row">
            <FileThumb path={file.path} modified={file.modified} size={34} />
            <span class="file-name md-truncate" title={file.path}>{file.name}</span>
            <button
              class="remove"
              aria-label={`${t("common.remove")} ${file.name}`}
              onclick={() => removeFile(which, file.path)}
            >
              ×
            </button>
          </li>
        {/each}
        {#if files.length > 8}
          <li class="more">{t("wizard.moreFiles", { count: files.length - 8 })}</li>
        {/if}
      </ul>
    {/if}
  </div>
{/snippet}

<Dialog
  {open}
  title={mode === "append" ? t("wizard.appendTitle") : t("wizard.newTitle")}
  subtitle={mode === "append" ? t("wizard.appendSubtitle") : t("wizard.newSubtitle")}
  onClose={onclose}
  wide
  tall
  dismissable={!busy}
>
  <div class="wizard">
    <ol class="stepper" aria-label={t("wizard.stepsAria")}>
      {#each steps as stepLabel, index}
        <li class="step" class:active={index === step} class:done={index < step}>
          <span class="dot">{index + 1}</span>
          <span class="step-label">{stepLabel}</span>
        </li>
      {/each}
    </ol>

    {#if notices.length > 0}
      <div class="notices">
        {#each notices as item}
          <div class="notice" data-kind={item.kind}>
            <TriangleAlert size={15} />
            <span>{item.text}</span>
          </div>
        {/each}
      </div>
    {/if}

    <div class="step-body">
      {#if step === 0}
        <div class="stack">
          <div class="two-col">
            <div class="stack-tight">
              <span class="label">{t("wizard.mode")}</span>
              <Segmented
                options={modeOptions}
                value={importMode}
                ariaLabel={t("wizard.mode")}
                grow
                onchange={(value) => (importMode = value as "sequential" | "odd-even")}
              />
              <span class="hint">
                {importMode === "sequential"
                  ? t("wizard.modeHintSequential")
                  : t("wizard.modeHintOddEven")}
              </span>
            </div>
            {#if importMode === "odd-even"}
              <div class="stack-tight">
                <span class="label">{t("wizard.dropTarget")}</span>
                <Segmented
                  options={dropTargetOptions}
                  value={dropTarget}
                  ariaLabel={t("wizard.dropTarget")}
                  grow
                  onchange={(value) => (dropTarget = value as "odd" | "even")}
                />
              </div>
            {/if}
          </div>

          {#if mode === "new"}
            <div class="book-form">
              <TextField
                label={t("wizard.bookTitle")}
                bind:value={title}
                placeholder={t("wizard.untitled")}
              />
              <Select
                label={t("wizard.paperSize")}
                options={paperOptions}
                value={paperSize}
                onchange={(value) => (paperSize = value as PaperSize)}
              />
              <div class="stack-tight">
                <span class="label">{t("wizard.orientation")}</span>
                <Segmented
                  options={orientationOptions}
                  value={orientation}
                  ariaLabel={t("wizard.orientation")}
                  grow
                  onchange={(value) => (orientation = value as Orientation)}
                />
              </div>
              <div class="stack-tight">
                <span class="label">{t("wizard.defaultFit")}</span>
                <Segmented
                  options={fitOptions}
                  value={defaultFitMode}
                  ariaLabel={t("wizard.defaultFit")}
                  grow
                  onchange={(value) => (defaultFitMode = value as FitMode)}
                />
              </div>
            </div>
          {/if}

          {#if importMode === "sequential"}
            {@render collection("odd")}
          {:else}
            <div class="collections">
              {@render collection("odd")}
              {@render collection("even")}
            </div>
          {/if}
        </div>
      {:else if step === 1}
        <div class="stack">
          <div class="two-col">
            <div class="stack-tight">
              <span class="label">{t("wizard.sortBy")}</span>
              <Segmented
                options={sortFieldOptions}
                value={sortField}
                ariaLabel={t("wizard.sortBy")}
                grow
                onchange={(value) => (sortField = value as SortField)}
              />
            </div>
            <div class="stack-tight">
              <span class="label">{t("wizard.order")}</span>
              <Segmented
                options={directionOptions}
                value={sortDirection}
                ariaLabel={t("wizard.order")}
                grow
                onchange={(value) => (sortDirection = value as SortDirection)}
              />
            </div>
          </div>
          <p class="hint">{t("wizard.sortNote")}</p>

          <div class="preview-strip">
            {#each sortedPreview(oddFiles).slice(0, 6) as file, index (file.path)}
              <figure class="strip-item">
                <FileThumb path={file.path} modified={file.modified} size={72} />
                <figcaption class="md-truncate">{index + 1}. {file.name}</figcaption>
              </figure>
            {/each}
            {#if importMode === "odd-even"}
              {#each sortedPreview(evenFiles).slice(0, 6) as file, index (file.path)}
                <figure class="strip-item" data-even="true">
                  <FileThumb path={file.path} modified={file.modified} size={72} />
                  <figcaption class="md-truncate">{index * 2 + 2}. {file.name}</figcaption>
                </figure>
              {/each}
            {/if}
          </div>
          <p class="hint">{t("wizard.showingFirst")}</p>
        </div>
      {:else}
        <div class="stack">
          <div class="summary-row">
            <span class="md-chip" data-tone="primary">{t("wizard.pagesChip", { count: summary.total })}</span>
            <span class="md-chip">{t("wizard.imagesChip", { count: summary.images })}</span>
            {#if summary.blanks > 0}
              <span class="md-chip" data-tone="error">{t("wizard.blanksChip", { count: summary.blanks })}</span>
            {/if}
            <span class="md-chip">{t("wizard.sizeChip", { size: Math.round(totalBytes / 1024 / 1024) })}</span>
          </div>

          {#each plan.warnings as warning (warning.code)}
            <div class="notice" data-kind="warn">
              <TriangleAlert size={15} />
              <span>{warningText(warning)}</span>
            </div>
          {/each}

          {#if mode === "new"}
            <div class="covers">
              <h4 class="collection-title">{t("wizard.covers")}</h4>
              <div class="cover-grid">
                {#each [{ key: "cover", label: t("wizard.frontCover"), path: coverPath, color: coverColor }, { key: "backCover", label: t("wizard.backCover"), path: backCoverPath, color: backCoverColor }] as cover (cover.key)}
                  <div class="cover-card">
                    <span class="label">{cover.label}</span>
                    {#if cover.path}
                      <div class="cover-preview">
                        <FileThumb path={cover.path} size={84} />
                        <span class="md-truncate hint">{fileNameOf(cover.path)}</span>
                      </div>
                      <Button
                        variant="text"
                        size="sm"
                        onclick={() => {
                          if (cover.key === "cover") coverPath = null;
                          else backCoverPath = null;
                        }}
                      >
                        {t("wizard.removeImage")}
                      </Button>
                    {:else}
                      <Button
                        variant="outlined"
                        size="sm"
                        icon={Images}
                        onclick={() => chooseCover(cover.key as "cover" | "backCover")}
                      >
                        {t("wizard.chooseImage")}
                      </Button>
                      <ColorField
                        label={t("wizard.solidColour")}
                        value={cover.color}
                        presets={["#FFFFFF", "#F4EFE6", "#2B2A2E", "#6750A4"]}
                        onchange={(color) => {
                          if (cover.key === "cover") coverColor = color;
                          else backCoverColor = color;
                        }}
                      />
                    {/if}
                  </div>
                {/each}
              </div>
            </div>
          {/if}

          <div class="page-list-head">
            <h4 class="collection-title">{t("wizard.pageOrder")}</h4>
            <span class="hint">{t("wizard.pageOrderHint")}</span>
          </div>
          <ul class="page-list">
            {#each plan.rows as row (row.pageNumber)}
              <li class="page-row" data-kind={row.kind}>
                <span class="page-number">{row.pageNumber}</span>
                {#if row.kind === "image"}
                  <FileThumb path={row.file.path} modified={row.file.modified} size={44} />
                  <span class="page-name md-truncate" title={row.file.path}>{row.file.name}</span>
                  <span class="page-folder md-truncate">{folderNameOf(row.file.path)}</span>
                {:else}
                  <span class="blank-mark" aria-hidden="true">▢</span>
                  <span class="page-name">{rowLabel(row)}</span>
                  <span class="page-folder">{t("wizard.blankPage")}</span>
                {/if}
              </li>
            {/each}
          </ul>
        </div>
      {/if}
    </div>

    {#if dragActive}
      <div class="drop-overlay">
        <Images size={40} />
        <span class="md-headline-medium">{t("wizard.dropOverlay")}</span>
        <span class="hint">
          {importMode === "sequential" || dropTarget === "odd"
            ? t("wizard.dropOverlayOdd")
            : t("wizard.dropOverlayEven")}
        </span>
      </div>
    {/if}
  </div>

  {#snippet actions()}
    <Button variant="text" onclick={onclose} disabled={busy}>{t("common.cancel")}</Button>
    {#if step > 0}
      <Button variant="outlined" onclick={() => (step -= 1)} disabled={busy}>
        {t("common.back")}
      </Button>
    {/if}
    <Button onclick={nextStep} disabled={!canGoNext()}>
      {#if busy}
        <Spinner size={16} />
      {:else if step === steps.length - 1}
        {mode === "append"
          ? t("wizard.addPages", { count: summary.total })
          : t("wizard.importPages", { count: summary.total })}
      {:else}
        {t("wizard.next")}
      {/if}
    </Button>
  {/snippet}
</Dialog>

<style>
  .wizard {
    display: flex;
    flex-direction: column;
    gap: 14px;
    min-height: 0;
    position: relative;
  }

  .stepper {
    display: flex;
    gap: 8px;
    list-style: none;
    margin: 0;
    padding: 0 0 4px;
    flex-wrap: wrap;
  }

  .step {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 6px 14px 6px 8px;
    border-radius: var(--md-sys-shape-corner-full);
    color: var(--md-on-surface-variant);
    background: var(--md-surface-container-low);
    font-size: 0.75rem;
    font-weight: 650;
  }

  .step.active {
    background: var(--md-primary-container);
    color: var(--md-on-primary-container);
  }

  .step.done {
    color: var(--md-primary);
  }

  .dot {
    width: 20px;
    height: 20px;
    border-radius: 50%;
    display: grid;
    place-items: center;
    background: color-mix(in srgb, var(--md-on-surface) 8%, transparent);
    font-size: 0.6875rem;
    font-weight: 700;
  }

  .step.active .dot {
    background: var(--md-primary);
    color: var(--md-on-primary);
  }

  .step-body {
    min-height: 260px;
  }

  .stack {
    display: flex;
    flex-direction: column;
    gap: 16px;
  }

  .stack-tight {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .two-col {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 16px;
  }

  .book-form {
    display: grid;
    grid-template-columns: 1.4fr 0.8fr 1fr 1.2fr;
    gap: 14px;
    align-items: end;
    padding: 14px;
    border-radius: var(--md-sys-shape-corner-large);
    background: var(--md-surface-container-low);
    border: 1px solid color-mix(in srgb, var(--md-outline-variant) 50%, transparent);
  }

  .label {
    font-size: var(--md-sys-typescale-label-medium-size);
    font-weight: 600;
    letter-spacing: 0.02em;
    color: var(--md-on-surface-variant);
  }

  .hint {
    font-size: 0.75rem;
    color: var(--md-on-surface-variant);
    line-height: 1.4;
  }

  .collections {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 14px;
  }

  .collection {
    border: 1px solid color-mix(in srgb, var(--md-outline-variant) 60%, transparent);
    border-radius: var(--md-sys-shape-corner-large);
    padding: 12px;
    display: flex;
    flex-direction: column;
    gap: 10px;
    min-width: 0;
    background: var(--md-surface-container-lowest);
  }

  .collection[data-accent="even"] {
    background: color-mix(in srgb, var(--md-secondary-container) 30%, var(--md-surface-container-lowest));
  }

  .collection-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
  }

  .collection-title {
    font-size: 0.8125rem;
    font-weight: 700;
    margin: 0;
  }

  .collection-actions {
    display: flex;
    gap: 2px;
  }

  .dropzone {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 6px;
    padding: 22px 12px;
    border-radius: var(--md-sys-shape-corner-medium);
    border: 2px dashed color-mix(in srgb, var(--md-outline) 55%, transparent);
    color: var(--md-on-surface-variant);
    background: color-mix(in srgb, var(--md-primary) 3%, transparent);
    transition: background var(--md-motion-duration-short) var(--md-motion-standard);
  }

  .dropzone:hover {
    background: color-mix(in srgb, var(--md-primary) 8%, transparent);
    border-color: var(--md-primary);
  }

  .file-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .file-row {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 2px 4px;
    border-radius: var(--md-sys-shape-corner-small);
  }

  .file-row:hover {
    background: color-mix(in srgb, var(--md-on-surface) 5%, transparent);
  }

  .file-name {
    flex: 1;
    font-size: 0.75rem;
    min-width: 0;
  }

  .remove {
    width: 24px;
    height: 24px;
    border-radius: 50%;
    color: var(--md-on-surface-variant);
    font-size: 1rem;
    line-height: 1;
  }

  .remove:hover {
    background: color-mix(in srgb, var(--md-error) 14%, transparent);
    color: var(--md-error);
  }

  .more {
    font-size: 0.6875rem;
    color: var(--md-on-surface-variant);
    padding: 4px 8px;
  }

  .preview-strip {
    display: flex;
    gap: 12px;
    flex-wrap: wrap;
    padding: 12px;
    border-radius: var(--md-sys-shape-corner-medium);
    background: var(--md-surface-container-low);
  }

  .strip-item {
    margin: 0;
    display: flex;
    flex-direction: column;
    gap: 4px;
    align-items: center;
    width: 84px;
  }

  .strip-item figcaption {
    font-size: 0.625rem;
    color: var(--md-on-surface-variant);
    max-width: 84px;
  }

  .summary-row {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
  }

  .notices {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .notice {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 8px 12px;
    border-radius: var(--md-sys-shape-corner-small);
    font-size: 0.75rem;
    background: var(--md-surface-container);
    color: var(--md-on-surface-variant);
  }

  .notice[data-kind="error"] {
    background: var(--md-error-container);
    color: var(--md-on-error-container);
  }

  .notice[data-kind="warn"] {
    background: color-mix(in srgb, #f5b942 26%, var(--md-surface-container));
    color: var(--md-on-surface);
  }

  .covers {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .cover-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 12px;
  }

  .cover-card {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 12px;
    border-radius: var(--md-sys-shape-corner-medium);
    background: var(--md-surface-container-low);
  }

  .cover-preview {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
  }

  .page-list-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 8px;
    margin-top: 4px;
  }

  .page-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .page-row {
    display: grid;
    grid-template-columns: 44px 44px 1fr 1fr;
    align-items: center;
    gap: 10px;
    padding: 4px 8px;
    border-radius: var(--md-sys-shape-corner-small);
    border-bottom: 1px solid color-mix(in srgb, var(--md-outline-variant) 35%, transparent);
  }

  .page-row:hover {
    background: color-mix(in srgb, var(--md-on-surface) 4%, transparent);
  }

  .page-row[data-kind="blank"] {
    background: color-mix(in srgb, var(--md-error-container) 22%, transparent);
  }

  .page-number {
    font-size: 0.6875rem;
    font-weight: 700;
    color: var(--md-on-surface-variant);
    font-variant-numeric: tabular-nums;
    text-align: right;
    padding-right: 4px;
  }

  .page-name {
    font-size: 0.75rem;
    min-width: 0;
  }

  .page-folder {
    font-size: 0.6875rem;
    color: var(--md-on-surface-variant);
    min-width: 0;
    text-align: right;
  }

  .blank-mark {
    width: 44px;
    height: 44px;
    display: grid;
    place-items: center;
    border-radius: 8px;
    border: 1px dashed var(--md-outline);
    color: var(--md-on-surface-variant);
  }

  .drop-overlay {
    position: absolute;
    inset: -12px;
    border-radius: var(--md-sys-shape-corner-large);
    background: color-mix(in srgb, var(--md-primary-container) 92%, transparent);
    border: 3px dashed var(--md-primary);
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 8px;
    color: var(--md-on-primary-container);
    z-index: 10;
    pointer-events: none;
  }

  @media (max-width: 1100px) {
    .book-form {
      grid-template-columns: 1fr 1fr;
    }
    .collections {
      grid-template-columns: 1fr;
    }
  }
</style>
