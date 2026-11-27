<script lang="ts">
  import { t } from "@/i18n/locale.svelte";

  interface Props {
    label?: string;
    value: string;
    onchange: (value: string) => void;
    presets?: string[];
    hint?: string;
  }

  const DEFAULT_PRESETS = [
    "#FFFFFF",
    "#F4EFE6",
    "#F2E9D8",
    "#E8EAF6",
    "#D7E3F4",
    "#E6F2E6",
    "#FBE9E7",
    "#2B2A2E",
    "#1C1B1F",
  ];

  let { label = "Background", value, onchange, presets = DEFAULT_PRESETS, hint }: Props = $props();

  // svelte-ignore state_referenced_locally
  let text = $state(value);
  // svelte-ignore state_referenced_locally
  let lastValue = value;

  $effect(() => {
    if (value !== lastValue) {
      lastValue = value;
      text = value;
    }
  });

  function normalize(input: string): string | null {
    let next = input.trim();
    if (!next.startsWith("#")) next = `#${next}`;
    if (/^#[0-9a-f]{3}$/i.test(next)) return next.toUpperCase();
    if (/^#[0-9a-f]{6}$/i.test(next)) return next.toUpperCase();
    return null;
  }

  function commitText(): void {
    const normalized = normalize(text);
    if (!normalized) {
      text = value;
      return;
    }
    text = normalized;
    if (normalized !== value) {
      lastValue = normalized;
      onchange(normalized);
    }
  }

  function pick(color: string): void {
    text = color.toUpperCase();
    lastValue = color.toUpperCase();
    onchange(color.toUpperCase());
  }
</script>

<div class="color-field">
  {#if label}<span class="field-label">{label}</span>{/if}
  <div class="row">
    <label class="swatch" style:background={value} aria-label={`${label}: ${t("common.selectColour")}`}>
      <input
        type="color"
        {value}
        aria-label={label}
        oninput={(event) => pick((event.currentTarget as HTMLInputElement).value)}
      />
    </label>
    <input
      class="hex-input"
      type="text"
      bind:value={text}
      spellcheck="false"
      aria-label={`${label} hex value`}
      onblur={commitText}
      onkeydown={(event) => {
        if (event.key === "Enter") commitText();
      }}
    />
  </div>
  {#if presets.length > 0}
    <div class="presets">
      {#each presets as preset (preset)}
        <button
          class="preset"
          class:selected={preset.toUpperCase() === value.toUpperCase()}
          style:background={preset}
          aria-label={`${label} · ${preset}`}
          title={preset}
          onclick={() => pick(preset)}
        ></button>
      {/each}
    </div>
  {/if}
  {#if hint}<span class="hint">{hint}</span>{/if}
</div>

<style>
  .color-field {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .field-label {
    font-size: var(--md-sys-typescale-label-medium-size);
    font-weight: 600;
    letter-spacing: 0.02em;
    color: var(--md-on-surface-variant);
  }

  .row {
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .swatch {
    width: 44px;
    height: 44px;
    border-radius: var(--md-sys-shape-corner-medium);
    border: 1px solid var(--md-outline-variant);
    overflow: hidden;
    cursor: pointer;
    flex: 0 0 auto;
    box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.06);
  }

  .swatch input {
    opacity: 0;
    width: 100%;
    height: 100%;
    cursor: pointer;
  }

  .hex-input {
    flex: 1;
    min-width: 0;
    height: 44px;
    padding: 0 12px;
    border-radius: var(--md-sys-shape-corner-small);
    border: 1px solid var(--md-outline-variant);
    background: var(--md-surface-container-lowest);
    font-family: var(--md-font-family-mono);
    font-size: 0.8125rem;
    letter-spacing: 0.04em;
    user-select: text;
  }

  .hex-input:focus-visible {
    outline: 2px solid var(--md-primary);
    outline-offset: 1px;
  }

  .presets {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .preset {
    width: 24px;
    height: 24px;
    border-radius: 50%;
    border: 1px solid var(--md-outline-variant);
    transition: transform var(--md-motion-duration-short) var(--md-motion-standard);
  }

  .preset:hover {
    transform: scale(1.12);
  }

  .preset.selected {
    box-shadow:
      0 0 0 2px var(--md-surface-container-low),
      0 0 0 4px var(--md-primary);
  }

  .hint {
    font-size: var(--md-sys-typescale-label-small-size);
    color: var(--md-on-surface-variant);
  }
</style>
