<script lang="ts">
  import type { Snippet } from "svelte";
  import { tick } from "svelte";

  import { t } from "@/i18n/locale.svelte";

  interface Props {
    open: boolean;
    title: string;
    subtitle?: string;
    onClose: () => void;
    actions?: Snippet;
    children: Snippet;
    wide?: boolean;
    tall?: boolean;
    dismissable?: boolean;
  }

  let {
    open,
    title,
    subtitle,
    onClose,
    actions,
    children,
    wide = false,
    tall = false,
    dismissable = true,
  }: Props = $props();

  let panel = $state<HTMLDivElement | null>(null);

  $effect(() => {
    if (!open) return;
    void tick().then(() => panel?.focus());
  });

  function close(): void {
    if (dismissable) onClose();
  }

  function onKeydown(event: KeyboardEvent): void {
    if (!open) return;
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      close();
    }
  }
</script>

<svelte:window onkeydown={onKeydown} />

{#if open}
  <div class="scrim" role="presentation" onclick={close}></div>
  <div
    class="dialog"
    class:wide
    class:tall
    role="dialog"
    aria-modal="true"
    aria-label={title}
    tabindex="-1"
    bind:this={panel}
  >
    <header class="header">
      <div class="titles">
        <h2 class="md-headline-medium">{title}</h2>
        {#if subtitle}<p class="md-body md-muted subtitle">{subtitle}</p>{/if}
      </div>
      {#if dismissable}
        <button class="close" aria-label={t("common.closeDialog")} onclick={close}>
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8">
            <path d="M6 6l12 12M18 6L6 18" stroke-linecap="round" />
          </svg>
        </button>
      {/if}
    </header>

    <div class="body">
      {@render children()}
    </div>

    {#if actions}
      <footer class="actions">{@render actions()}</footer>
    {/if}
  </div>
{/if}

<style>
  .scrim {
    position: fixed;
    inset: 0;
    background: var(--md-scrim);
    backdrop-filter: blur(2px);
    z-index: 400;
    animation: fadeIn var(--md-motion-duration-medium) var(--md-motion-standard);
  }

  .dialog {
    position: fixed;
    z-index: 401;
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
    width: min(560px, calc(100vw - 48px));
    max-height: calc(100vh - 64px);
    display: flex;
    flex-direction: column;
    background: var(--md-surface-container-high);
    color: var(--md-on-surface);
    border-radius: var(--md-sys-shape-corner-extra-large-increased);
    box-shadow: var(--md-elevation-5);
    overflow: hidden;
    animation: dialogIn var(--md-motion-duration-long) var(--md-motion-emphasized);
  }

  .dialog.wide {
    width: min(1080px, calc(100vw - 56px));
  }

  .dialog.tall {
    height: min(840px, calc(100vh - 56px));
  }

  .header {
    display: flex;
    align-items: flex-start;
    gap: var(--md-space-4);
    padding: 26px 26px 12px;
  }

  .titles {
    flex: 1;
    min-width: 0;
  }

  .subtitle {
    margin-top: 4px;
  }

  .close {
    width: 36px;
    height: 36px;
    display: grid;
    place-items: center;
    border-radius: var(--md-sys-shape-corner-full);
    color: var(--md-on-surface-variant);
    flex: 0 0 auto;
  }

  .close:hover {
    background: color-mix(in srgb, var(--md-on-surface) 8%, transparent);
  }

  .body {
    padding: 4px 26px 8px;
    overflow-y: auto;
    flex: 1 1 auto;
    min-height: 0;
  }

  .actions {
    display: flex;
    justify-content: flex-end;
    gap: var(--md-space-2);
    padding: 14px 22px 22px;
  }

  @keyframes fadeIn {
    from {
      opacity: 0;
    }
    to {
      opacity: 1;
    }
  }

  @keyframes dialogIn {
    from {
      opacity: 0;
      transform: translate(-50%, -48%) scale(0.94);
    }
    to {
      opacity: 1;
      transform: translate(-50%, -50%) scale(1);
    }
  }
</style>
