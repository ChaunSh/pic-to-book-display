<script lang="ts">
  import type { Snippet } from "svelte";

  interface Props {
    label: string;
    variant?: "standard" | "filled" | "tonal" | "outlined";
    size?: "sm" | "md" | "lg";
    toggled?: boolean;
    disabled?: boolean;
    onclick?: (event: MouseEvent) => void;
    children: Snippet;
  }

  let {
    label,
    variant = "standard",
    size = "md",
    toggled = false,
    disabled = false,
    onclick,
    children,
  }: Props = $props();
</script>

<button
  class="icon-button"
  data-variant={variant}
  data-size={size}
  data-toggled={toggled}
  aria-label={label}
  aria-pressed={toggled}
  title={label}
  {disabled}
  {onclick}
>
  {@render children()}
</button>

<style>
  .icon-button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: var(--md-comp-icon-button-size);
    height: var(--md-comp-icon-button-size);
    border-radius: var(--md-sys-shape-corner-full);
    color: var(--md-on-surface-variant);
    transition:
      background-color var(--md-motion-duration-short) var(--md-motion-standard),
      color var(--md-motion-duration-short) var(--md-motion-standard),
      transform var(--md-motion-duration-short) var(--md-motion-standard);
    flex: 0 0 auto;
  }

  .icon-button[data-size="sm"] {
    width: 34px;
    height: 34px;
  }

  .icon-button[data-size="lg"] {
    width: 52px;
    height: 52px;
  }

  .icon-button :global(svg) {
    width: 21px;
    height: 21px;
  }

  .icon-button[data-size="sm"] :global(svg) {
    width: 17px;
    height: 17px;
  }

  .icon-button[data-size="lg"] :global(svg) {
    width: 25px;
    height: 25px;
  }

  .icon-button:not(:disabled):hover {
    background: color-mix(in srgb, var(--md-on-surface) 8%, transparent);
  }

  .icon-button:not(:disabled):active {
    transform: scale(0.94);
  }

  .icon-button[data-variant="filled"] {
    background: var(--md-primary);
    color: var(--md-on-primary);
  }

  .icon-button[data-variant="filled"]:not(:disabled):hover {
    background: var(--md-primary-hover);
  }

  .icon-button[data-variant="tonal"] {
    background: var(--md-secondary-container);
    color: var(--md-on-secondary-container);
  }

  .icon-button[data-variant="tonal"]:not(:disabled):hover {
    background: color-mix(in srgb, var(--md-secondary-container) 80%, var(--md-on-secondary-container));
  }

  .icon-button[data-variant="outlined"] {
    border: 1px solid var(--md-outline-variant);
  }

  .icon-button[data-toggled="true"] {
    background: var(--md-primary-container);
    color: var(--md-on-primary-container);
  }

  .icon-button[data-toggled="true"]:not(:disabled):hover {
    background: color-mix(in srgb, var(--md-primary-container) 85%, var(--md-on-primary-container));
  }

  .icon-button:disabled {
    opacity: 0.35;
    cursor: not-allowed;
  }
</style>
