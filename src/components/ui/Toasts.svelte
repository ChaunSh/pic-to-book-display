<script lang="ts">
  import { CheckCircle2, Info, XCircle, X } from "@lucide/svelte";
  import { t } from "@/i18n/locale.svelte";
  import { ui } from "@/stores/ui-store.svelte";
</script>

<div class="toasts" aria-live="polite" aria-atomic="false">
  {#each ui.toasts as toast (toast.id)}
    <div class="toast" data-kind={toast.kind} role="status">
      <span class="icon" aria-hidden="true">
        {#if toast.kind === "success"}
          <CheckCircle2 size={18} />
        {:else if toast.kind === "error"}
          <XCircle size={18} />
        {:else}
          <Info size={18} />
        {/if}
      </span>
      <span class="content">
        <span class="message">{toast.message}</span>
        {#if toast.detail}
          <span class="detail">{toast.detail}</span>
        {/if}
      </span>
      <button class="close" aria-label={t("common.dismissNotification")} onclick={() => ui.dismissToast(toast.id)}>
        <X size={14} />
      </button>
    </div>
  {/each}
</div>

<style>
  .toasts {
    position: fixed;
    right: 20px;
    bottom: 20px;
    z-index: 900;
    display: flex;
    flex-direction: column;
    gap: 10px;
    max-width: min(440px, calc(100vw - 40px));
    pointer-events: none;
  }

  .toast {
    display: flex;
    align-items: flex-start;
    gap: 10px;
    padding: 12px 14px;
    border-radius: var(--md-sys-shape-corner-medium);
    background: var(--md-inverse-surface);
    color: var(--md-on-inverse-surface);
    box-shadow: var(--md-elevation-4);
    animation: toastIn var(--md-motion-duration-long) var(--md-motion-emphasized);
    pointer-events: auto;
  }

  .icon {
    display: inline-flex;
    margin-top: 2px;
    flex: 0 0 auto;
  }

  .toast[data-kind="success"] .icon {
    color: #9fe2a5;
  }

  .toast[data-kind="error"] .icon {
    color: #ffb4ab;
  }

  .content {
    display: flex;
    flex-direction: column;
    gap: 3px;
    min-width: 0;
    flex: 1;
  }

  .message {
    font-size: 0.8125rem;
    font-weight: 600;
    line-height: 1.35;
  }

  .detail {
    font-size: 0.6875rem;
    opacity: 0.72;
    line-height: 1.35;
    word-break: break-word;
    white-space: pre-line;
  }

  .close {
    color: inherit;
    opacity: 0.6;
    width: 24px;
    height: 24px;
    border-radius: 50%;
    display: grid;
    place-items: center;
    flex: 0 0 auto;
  }

  .close:hover {
    opacity: 1;
    background: color-mix(in srgb, var(--md-on-inverse-surface) 12%, transparent);
  }

  @keyframes toastIn {
    from {
      opacity: 0;
      transform: translateY(12px) scale(0.96);
    }
    to {
      opacity: 1;
      transform: translateY(0) scale(1);
    }
  }
</style>
