<script lang="ts">
  import type { Snippet } from "svelte";

  interface Props {
    text: string;
    side?: "top" | "bottom" | "left" | "right";
    children: Snippet;
  }

  let { text, side = "top", children }: Props = $props();
</script>

<span class="tooltip-host" data-side={side}>
  {@render children()}
  <span class="bubble" role="tooltip">{text}</span>
</span>

<style>
  .tooltip-host {
    position: relative;
    display: inline-flex;
  }

  .bubble {
    position: absolute;
    left: 50%;
    top: -8px;
    transform: translate(-50%, -100%) scale(0.94);
    background: var(--md-inverse-surface);
    color: var(--md-on-inverse-surface);
    font-size: 0.6875rem;
    font-weight: 600;
    letter-spacing: 0.02em;
    padding: 5px 10px;
    border-radius: var(--md-sys-shape-corner-extra-small);
    white-space: nowrap;
    pointer-events: none;
    opacity: 0;
    transition:
      opacity var(--md-motion-duration-short) var(--md-motion-standard),
      transform var(--md-motion-duration-short) var(--md-motion-standard);
    z-index: 500;
    box-shadow: var(--md-elevation-2);
  }

  .tooltip-host[data-side="bottom"] .bubble {
    top: calc(100% + 8px);
    transform: translate(-50%, 0) scale(0.94);
  }

  .tooltip-host:hover .bubble,
  .tooltip-host:focus-within .bubble {
    opacity: 1;
    transform: translate(-50%, -100%) scale(1);
  }

  .tooltip-host[data-side="bottom"]:hover .bubble,
  .tooltip-host[data-side="bottom"]:focus-within .bubble {
    transform: translate(-50%, 0) scale(1);
  }
</style>
