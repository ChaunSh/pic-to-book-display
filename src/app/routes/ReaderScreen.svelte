<script lang="ts">
  import { ArrowLeft, Moon, Sun } from "@lucide/svelte";

  import BookViewer from "@/components/book-viewer/BookViewer.svelte";
  import Button from "@/components/ui/Button.svelte";
  import IconButton from "@/components/ui/IconButton.svelte";
  import LanguageMenu from "@/components/ui/LanguageMenu.svelte";
  import { t } from "@/i18n/locale.svelte";
  import { bookStore } from "@/stores/book-store.svelte";
  import { ui } from "@/stores/ui-store.svelte";

  interface Props {
    onclose: () => void;
  }

  let { onclose }: Props = $props();

  const book = $derived(bookStore.book);

  function exit(): void {
    void bookStore.flush();
    onclose();
  }
</script>

<div class="reader">
  {#if book}
    <BookViewer {book} mode="read" />

    <div class="reader-bar">
      <div class="reader-bar-inner">
        <IconButton label={t("reader.backToEditor")} variant="tonal" onclick={exit}>
          <ArrowLeft />
        </IconButton>
        <div class="reader-title">
          <span class="md-title-medium md-truncate">{book.title}</span>
          <span class="md-label-small md-muted">{t("reader.mode")}</span>
        </div>
        <div class="reader-actions">
          <LanguageMenu />
          <IconButton
            label={ui.theme === "dark" ? t("common.themeToLight") : t("common.themeToDark")}
            variant="standard"
            onclick={() => ui.toggleTheme()}
          >
            {#if ui.theme === "dark"}<Sun />{:else}<Moon />{/if}
          </IconButton>
          <Button variant="tonal" size="sm" onclick={exit}>{t("reader.exit")}</Button>
        </div>
      </div>
    </div>
  {:else}
    <div class="reader-empty">
      <p>{t("reader.noBook")}</p>
      <Button variant="tonal" onclick={exit}>{t("reader.back")}</Button>
    </div>
  {/if}
</div>

<style>
  .reader {
    position: relative;
    height: 100%;
    min-height: 0;
    background: var(--viewer-background);
  }

  .reader-bar {
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    padding: 14px 18px;
    background: linear-gradient(to bottom, color-mix(in srgb, var(--viewer-background) 90%, transparent), transparent);
    z-index: 40;
    pointer-events: none;
  }

  .reader-bar-inner {
    display: flex;
    align-items: center;
    gap: 14px;
    pointer-events: auto;
  }

  .reader-title {
    display: flex;
    flex-direction: column;
    gap: 1px;
    min-width: 0;
    flex: 1;
  }

  .reader-title .md-title-medium {
    max-width: 52vw;
  }

  .reader-actions {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .reader-empty {
    height: 100%;
    display: grid;
    place-items: center;
    gap: 12px;
    align-content: center;
    color: var(--md-on-surface-variant);
  }
</style>
