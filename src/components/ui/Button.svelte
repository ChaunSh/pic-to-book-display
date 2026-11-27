<script lang="ts">
  import type { Component, Snippet } from "svelte";

  interface Props {
    variant?: "filled" | "tonal" | "outlined" | "text" | "elevated" | "danger";
    size?: "sm" | "md";
    icon?: Component<{ size?: number | string }>;
    trailing?: Component<{ size?: number | string }>;
    disabled?: boolean;
    loading?: boolean;
    fullWidth?: boolean;
    type?: "button" | "submit" | "reset";
    title?: string;
    ariaLabel?: string;
    onclick?: (event: MouseEvent) => void;
    children?: Snippet;
  }

  let {
    variant = "filled",
    size = "md",
    icon,
    trailing,
    disabled = false,
    loading = false,
    fullWidth = false,
    type = "button",
    title,
    ariaLabel,
    onclick,
    children,
  }: Props = $props();

  const glyphSize = $derived(size === "sm" ? 16 : 18);
</script>

<button
  class="btn"
  data-variant={variant}
  data-size={size}
  data-full={fullWidth}
  {type}
  {title}
  aria-label={ariaLabel}
  aria-busy={loading}
  disabled={disabled || loading}
  {onclick}
>
  {#if loading}
    <span class="spinner" aria-hidden="true"></span>
  {:else if icon}
    {@const Icon = icon}
    <span class="glyph"><Icon size={glyphSize} /></span>
  {/if}
  {#if children}
    <span class="label">{@render children()}</span>
  {/if}
  {#if trailing}
    {@const Trailing = trailing}
    <span class="glyph trailing"><Trailing size={glyphSize} /></span>
  {/if}
</button>

<style>
  .btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    height: var(--md-comp-button-height);
    padding: 0 22px;
    border-radius: var(--md-sys-shape-corner-full);
    font-size: var(--md-sys-typescale-label-large-size);
    font-weight: var(--md-sys-typescale-label-large-weight);
    letter-spacing: var(--md-sys-typescale-label-large-tracking);
    transition:
      background-color var(--md-motion-duration-short) var(--md-motion-standard),
      box-shadow var(--md-motion-duration-medium) var(--md-motion-standard),
      transform var(--md-motion-duration-short) var(--md-motion-standard);
    white-space: nowrap;
    position: relative;
    overflow: hidden;
  }

  .btn[data-size="sm"] {
    height: 36px;
    padding: 0 16px;
    font-size: 0.8125rem;
  }

  .btn[data-full="true"] {
    width: 100%;
  }

  .btn:disabled {
    cursor: not-allowed;
    opacity: 0.38;
  }

  .btn:not(:disabled):active {
    transform: scale(0.97);
  }

  .btn[data-variant="filled"] {
    background: var(--md-primary);
    color: var(--md-on-primary);
  }

  .btn[data-variant="filled"]:not(:disabled):hover {
    background: var(--md-primary-hover);
    box-shadow: var(--md-elevation-1);
  }

  .btn[data-variant="tonal"] {
    background: var(--md-secondary-container);
    color: var(--md-on-secondary-container);
  }

  .btn[data-variant="tonal"]:not(:disabled):hover {
    background: color-mix(in srgb, var(--md-secondary-container) 82%, var(--md-on-secondary-container));
  }

  .btn[data-variant="outlined"] {
    background: transparent;
    color: var(--md-primary);
    border: 1px solid var(--md-outline-variant);
    padding: 0 20px;
  }

  .btn[data-variant="outlined"]:not(:disabled):hover {
    background: color-mix(in srgb, var(--md-primary) 8%, transparent);
    border-color: var(--md-outline);
  }

  .btn[data-variant="text"] {
    background: transparent;
    color: var(--md-primary);
    padding: 0 14px;
  }

  .btn[data-variant="text"]:not(:disabled):hover {
    background: color-mix(in srgb, var(--md-primary) 10%, transparent);
  }

  .btn[data-variant="elevated"] {
    background: var(--md-surface-container-low);
    color: var(--md-primary);
    box-shadow: var(--md-elevation-1);
  }

  .btn[data-variant="elevated"]:not(:disabled):hover {
    box-shadow: var(--md-elevation-3);
  }

  .btn[data-variant="danger"] {
    background: var(--md-error);
    color: var(--md-on-error);
  }

  .btn[data-variant="danger"]:not(:disabled):hover {
    background: color-mix(in srgb, var(--md-error) 88%, #000);
  }

  .glyph {
    display: inline-flex;
    align-items: center;
    margin-left: -4px;
  }

  .glyph.trailing {
    margin-left: 0;
    margin-right: -4px;
  }

  .label {
    display: inline-block;
  }

  .spinner {
    width: 16px;
    height: 16px;
    border-radius: 50%;
    border: 2px solid currentColor;
    border-right-color: transparent;
    animation: spin 0.7s linear infinite;
  }

  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }
</style>
