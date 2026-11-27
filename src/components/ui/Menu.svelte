<script lang="ts">
  import type { MenuItem } from "@/components/ui/types";
  import type { Snippet } from "svelte";

  interface Props {
    items: MenuItem[];
    onselect: (id: string) => void;
    label: string;
    align?: "start" | "end";
    children: Snippet;
  }

  let { items, onselect, label, align = "end", children }: Props = $props();

  let open = $state(false);
  let root = $state<HTMLDivElement | null>(null);

  function choose(item: MenuItem): void {
    if (item.disabled) return;
    open = false;
    onselect(item.id);
  }

  function outside(event: PointerEvent): void {
    if (!open || !root) return;
    if (!root.contains(event.target as Node)) open = false;
  }

  function onKeydown(event: KeyboardEvent): void {
    if (event.key === "Escape") open = false;
  }
</script>

<svelte:window onpointerdown={outside} onkeydown={onKeydown} />

<div class="menu-root" bind:this={root}>
  <button
    class="trigger"
    type="button"
    aria-haspopup="menu"
    aria-expanded={open}
    aria-label={label}
    title={label}
    onclick={(event) => {
      event.stopPropagation();
      open = !open;
    }}
  >
    {@render children()}
  </button>

  {#if open}
    <div class="panel" role="menu" data-align={align}>
      {#each items as item (item.id)}
        {#if item.separator}
          <div class="separator" role="separator"></div>
        {/if}
        <button
          class="item"
          class:danger={item.danger}
          role="menuitem"
          type="button"
          disabled={item.disabled}
          onclick={() => choose(item)}
        >
          {#if item.icon}
            <span class="ic"><item.icon size={16} /></span>
          {/if}
          <span class="text">{item.label}</span>
        </button>
      {/each}
    </div>
  {/if}
</div>

<style>
  .menu-root {
    position: relative;
    display: inline-flex;
  }

  .trigger {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    height: var(--md-comp-icon-button-size);
    min-width: var(--md-comp-icon-button-size);
    padding: 0 12px;
    border-radius: var(--md-sys-shape-corner-full);
    color: var(--md-on-surface-variant);
    gap: 6px;
  }

  .trigger:hover {
    background: color-mix(in srgb, var(--md-on-surface) 8%, transparent);
  }

  .trigger :global(svg) {
    width: 20px;
    height: 20px;
  }

  .panel {
    position: absolute;
    top: calc(100% + 6px);
    z-index: 300;
    min-width: 208px;
    padding: 6px;
    border-radius: var(--md-sys-shape-corner-medium);
    background: var(--md-surface-container-high);
    box-shadow: var(--md-elevation-3);
    display: flex;
    flex-direction: column;
    gap: 2px;
    animation: menuIn var(--md-motion-duration-medium) var(--md-motion-emphasized);
    transform-origin: top right;
  }

  .panel[data-align="start"] {
    left: 0;
    transform-origin: top left;
  }

  .panel[data-align="end"] {
    right: 0;
  }

  .item {
    display: flex;
    align-items: center;
    gap: 10px;
    height: 42px;
    padding: 0 14px;
    border-radius: var(--md-sys-shape-corner-small);
    font-size: var(--md-sys-typescale-body-medium-size);
    color: var(--md-on-surface);
    text-align: left;
    white-space: nowrap;
  }

  .item:hover:not(:disabled) {
    background: color-mix(in srgb, var(--md-on-surface) 8%, transparent);
  }

  .item:disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }

  .item.danger {
    color: var(--md-error);
  }

  .item.danger:hover {
    background: color-mix(in srgb, var(--md-error) 12%, transparent);
  }

  .ic {
    display: inline-flex;
    color: inherit;
    opacity: 0.85;
  }

  .ic :global(svg) {
    width: 18px;
    height: 18px;
  }

  .separator {
    height: 1px;
    background: var(--md-outline-variant);
    margin: 4px 8px;
  }

  @keyframes menuIn {
    from {
      opacity: 0;
      transform: scale(0.94) translateY(-4px);
    }
    to {
      opacity: 1;
      transform: scale(1) translateY(0);
    }
  }
</style>
