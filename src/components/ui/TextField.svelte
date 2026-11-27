<script lang="ts">
  import { tick } from "svelte";
  import type { Snippet } from "svelte";

  interface Props {
    label?: string;
    value?: string;
    placeholder?: string;
    type?: "text" | "search" | "url";
    disabled?: boolean;
    autofocus?: boolean;
    maxlength?: number;
    hint?: string;
    error?: string;
    suffix?: Snippet;
    onenter?: () => void;
    oninput?: (value: string) => void;
    onblur?: () => void;
    ariaLabel?: string;
  }

  let {
    label,
    value = $bindable(""),
    placeholder,
    type = "text",
    disabled = false,
    autofocus = false,
    maxlength,
    hint,
    error,
    suffix,
    onenter,
    oninput,
    onblur,
    ariaLabel,
  }: Props = $props();

  function keydown(event: KeyboardEvent): void {
    if (event.key === "Enter" && onenter) onenter();
  }

  let inputEl = $state<HTMLInputElement | null>(null);

  $effect(() => {
    if (!autofocus) return;
    void tick().then(() => {
      inputEl?.focus();
      inputEl?.select();
    });
  });
</script>

<label class="field" class:error={!!error}>
  {#if label}<span class="field-label">{label}</span>{/if}
  <span class="input-row">
    <input
      bind:this={inputEl}
      {type}
      bind:value
      {placeholder}
      {disabled}
      {maxlength}
      aria-label={ariaLabel ?? label}
      onkeydown={keydown}
      oninput={(event) => oninput?.((event.currentTarget as HTMLInputElement).value)}
      {onblur}
    />
    {#if suffix}<span class="suffix">{@render suffix()}</span>{/if}
  </span>
  {#if error}
    <span class="hint error-text">{error}</span>
  {:else if hint}
    <span class="hint">{hint}</span>
  {/if}
</label>

<style>
  .field {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
  }

  .field-label {
    font-size: var(--md-sys-typescale-label-medium-size);
    font-weight: 600;
    letter-spacing: 0.02em;
    color: var(--md-on-surface-variant);
  }

  .input-row {
    display: flex;
    align-items: center;
    gap: 8px;
    height: var(--md-comp-field-height);
    padding: 0 14px;
    border-radius: var(--md-sys-shape-corner-small);
    background: var(--md-surface-container-lowest);
    border: 1px solid var(--md-outline-variant);
    transition: border-color var(--md-motion-duration-short) var(--md-motion-standard);
  }

  .input-row:hover {
    border-color: var(--md-outline);
  }

  .input-row:focus-within {
    border-color: var(--md-primary);
    box-shadow: 0 0 0 2px color-mix(in srgb, var(--md-primary) 25%, transparent);
  }

  .error .input-row {
    border-color: var(--md-error);
  }

  input {
    flex: 1;
    min-width: 0;
    height: 100%;
    border: none;
    background: transparent;
    color: var(--md-on-surface);
    font-size: var(--md-sys-typescale-body-large-size);
    outline: none;
    user-select: text;
  }

  input::placeholder {
    color: color-mix(in srgb, var(--md-on-surface-variant) 70%, transparent);
  }

  .hint {
    font-size: var(--md-sys-typescale-label-small-size);
    color: var(--md-on-surface-variant);
  }

  .error-text {
    color: var(--md-error);
  }

  .suffix {
    display: flex;
    align-items: center;
    color: var(--md-on-surface-variant);
  }
</style>
