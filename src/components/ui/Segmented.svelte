<script lang="ts" generics="T extends string">
  import type { Component } from "svelte";

  interface Option {
    value: T;
    label?: string;
    title?: string;
    icon?: Component<{ size?: number | string }>;
  }

  interface Props {
    options: Option[];
    value: T;
    onchange: (value: T) => void;
    ariaLabel?: string;
    grow?: boolean;
  }

  let { options, value, onchange, ariaLabel, grow = false }: Props = $props();
</script>

<div class="segmented" class:grow role="group" aria-label={ariaLabel}>
  {#each options as option (option.value)}
    <button
      class="segment"
      type="button"
      aria-pressed={value === option.value}
      title={option.title ?? option.label}
      onclick={() => onchange(option.value)}
    >
      {#if option.icon}
        <span class="icon"><option.icon size={17} /></span>
      {/if}
      {#if option.label}
        <span class="text">{option.label}</span>
      {/if}
    </button>
  {/each}
</div>

<style>
  .segmented {
    display: inline-flex;
    align-items: stretch;
    padding: 3px;
    gap: 2px;
    background: var(--md-surface-container-high);
    border-radius: var(--md-sys-shape-corner-full);
    height: 44px;
    max-width: 100%;
  }

  .segmented.grow {
    display: flex;
    width: 100%;
  }

  .segment {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    padding: 0 14px;
    border-radius: var(--md-sys-shape-corner-full);
    color: var(--md-on-surface-variant);
    font-size: var(--md-sys-typescale-label-large-size);
    font-weight: var(--md-sys-typescale-label-large-weight);
    white-space: nowrap;
    transition:
      background-color var(--md-motion-duration-short) var(--md-motion-standard),
      color var(--md-motion-duration-short) var(--md-motion-standard);
    min-width: 0;
    flex: 0 1 auto;
  }

  .grow .segment {
    flex: 1 1 0;
  }

  .segment:hover:not([aria-pressed="true"]) {
    background: color-mix(in srgb, var(--md-on-surface) 7%, transparent);
  }

  .segment[aria-pressed="true"] {
    background: var(--md-primary);
    color: var(--md-on-primary);
    box-shadow: var(--md-elevation-1);
  }

  .icon {
    display: inline-flex;
  }

  .icon :global(svg) {
    width: 17px;
    height: 17px;
  }

  .text {
    overflow: hidden;
    text-overflow: ellipsis;
  }
</style>
