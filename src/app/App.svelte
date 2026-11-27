<script lang="ts">
  import { onMount } from "svelte";
  import { getCurrentWindow } from "@tauri-apps/api/window";

  import EditorScreen from "@/app/routes/EditorScreen.svelte";
  import LibraryScreen from "@/app/routes/LibraryScreen.svelte";
  import ReaderScreen from "@/app/routes/ReaderScreen.svelte";
  import ConfirmHost from "@/components/ui/ConfirmHost.svelte";
  import Toasts from "@/components/ui/Toasts.svelte";
  import { i18n, t } from "@/i18n/locale.svelte";
  import { bookStore } from "@/stores/book-store.svelte";
  import { editor } from "@/stores/editor-store.svelte";
  import { ui } from "@/stores/ui-store.svelte";
  import { viewer } from "@/stores/viewer-store.svelte";

  type Route = "library" | "editor" | "reader";

  let route = $state<Route>("library");
  let openBookId = $state<string | null>(null);

  ui.restoreTheme();
  i18n.restore();

  function openBook(bookId: string): void {
    openBookId = bookId;
    route = "editor";
  }

  async function backToLibrary(): Promise<void> {
    await bookStore.flush();
    route = "library";
    openBookId = null;
    bookStore.close();
    editor.resetSelection();
    viewer.reset();
  }

  function openReader(): void {
    route = "reader";
  }

  function closeReader(): void {
    route = "editor";
  }

  function onKeydown(event: KeyboardEvent): void {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
      if (route === "library") return;
      event.preventDefault();
      void bookStore.flush().then(() => ui.showToast(t("common.bookSaved"), "success"));
    }
  }

  onMount(() => {
    const current = getCurrentWindow();
    let disposing = false;
    let unlisten: (() => void) | null = null;
    let cancelled = false;

    void current
      .onCloseRequested(async (event) => {
        if (disposing) return;
        if (!bookStore.dirty && !bookStore.saving) return;
        event.preventDefault();
        disposing = true;
        try {
          await bookStore.flush();
        } finally {
          try {
            await current.destroy();
          } catch {
            void current.close().catch(() => undefined);
          }
        }
      })
      .then((fn) => {
        if (cancelled) {
          fn();
          return;
        }
        unlisten = fn;
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
      unlisten?.();
    };
  });
</script>

<svelte:window onkeydown={onKeydown} />

<main class="app-root">
  {#if route === "library"}
    <div class="screen-slot">
      <LibraryScreen onopen={openBook} />
    </div>
  {:else if route === "editor" && openBookId}
    <div class="screen-slot">
      <EditorScreen bookId={openBookId} onclose={backToLibrary} onread={openReader} />
    </div>
  {:else if route === "reader"}
    <div class="screen-slot">
      <ReaderScreen onclose={closeReader} />
    </div>
  {:else}
    <div class="screen-slot">
      <LibraryScreen onopen={openBook} />
    </div>
  {/if}
</main>

<Toasts />
<ConfirmHost />

<style>
  .app-root {
    height: 100%;
    min-height: 0;
    background: var(--md-surface);
  }

  .screen-slot {
    height: 100%;
    min-height: 0;
    animation: screenIn var(--md-motion-duration-medium) var(--md-motion-standard);
  }

  @keyframes screenIn {
    from {
      opacity: 0;
      transform: scale(0.995);
    }
    to {
      opacity: 1;
      transform: scale(1);
    }
  }
</style>
