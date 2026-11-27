<script lang="ts">
  interface Props {
    value: number;
    min?: number;
    max?: number;
    step?: number;
    label?: string;
    onchange?: (value: number) => void;
    ariaLabel?: string;
    disabled?: boolean;
  }

  let {
    value = $bindable(1),
    min = 0,
    max = 100,
    step = 1,
    label,
    onchange,
    ariaLabel,
    disabled = false,
  }: Props = $props();
</script>

<label class="slider-field">
  {#if label}
    <span class="row">
      <span class="field-label">{label}</span>
    </span>
  {/if}
  <input
    type="range"
    bind:value
    {min}
    {max}
    {step}
    {disabled}
    aria-label={ariaLabel ?? label}
    oninput={() => onchange?.(Number(value))}
  />
</label>

<style>
  .slider-field {
    display: flex;
    flex-direction: column;
    gap: 8px;
    width: 100%;
  }

  .row {
    display: flex;
    justify-content: space-between;
    align-items: center;
  }

  .field-label {
    font-size: var(--md-sys-typescale-label-medium-size);
    font-weight: 600;
    letter-spacing: 0.02em;
    color: var(--md-on-surface-variant);
  }

  input[type="range"] {
    -webkit-appearance: none;
    appearance: none;
    width: 100%;
    height: 24px;
    background: transparent;
    cursor: pointer;
  }

  input[type="range"]::-webkit-slider-runnable-track {
    height: 8px;
    border-radius: 999px;
    background: var(--md-surface-container-highest);
    border: 1px solid color-mix(in srgb, var(--md-outline-variant) 60%, transparent);
  }

  input[type="range"]::-webkit-slider-thumb {
    -webkit-appearance: none;
    width: 20px;
    height: 20px;
    margin-top: -7px;
    border-radius: 50%;
    background: var(--md-primary);
    border: 2px solid var(--md-surface);
    box-shadow: var(--md-elevation-1);
  }
</style>
