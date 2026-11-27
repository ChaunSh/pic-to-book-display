<script lang="ts">
  import Button from "@/components/ui/Button.svelte";
  import Dialog from "@/components/ui/Dialog.svelte";
  import { t } from "@/i18n/locale.svelte";
  import { ui } from "@/stores/ui-store.svelte";
</script>

<Dialog
  open={ui.confirmRequest !== null}
  title={ui.confirmRequest?.title ?? ""}
  onClose={() => ui.resolveConfirm(false)}
>
  <p class="md-body message">{ui.confirmRequest?.message ?? ""}</p>
  {#snippet actions()}
    <Button variant="text" onclick={() => ui.resolveConfirm(false)}>
      {ui.confirmRequest?.cancelLabel ?? t("confirm.cancel")}
    </Button>
    <Button
      variant={ui.confirmRequest?.danger ? "danger" : "filled"}
      onclick={() => ui.resolveConfirm(true)}
    >
      {ui.confirmRequest?.confirmLabel ?? t("confirm.continue")}
    </Button>
  {/snippet}
</Dialog>

<style>
  .message {
    white-space: pre-line;
    color: var(--md-on-surface-variant);
    line-height: 1.55;
  }
</style>
