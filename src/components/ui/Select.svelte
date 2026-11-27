<script lang="ts">
  interface Option {
    value: string;
    label: string;
  }

  interface Props {
    label?: string;
    options: Option[];
    value?: string;
    disabled?: boolean;
    hint?: string;
    onchange?: (value: string) => void;
  }

  let { label, options, value = $bindable(""), disabled = false, hint, onchange }: Props = $props();
</script>

<label class="field">
  {#if label}<span class="field-label">{label}</span>{/if}
  <select
    class="md-native-select"
    bind:value
    {disabled}
    aria-label={label}
    onchange={() => onchange?.(value)}
  >
    {#each options as option (option.value)}
      <option value={option.value}>{option.label}</option>
    {/each}
  </select>
  {#if hint}<span class="hint">{hint}</span>{/if}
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

  .hint {
    font-size: var(--md-sys-typescale-label-small-size);
    color: var(--md-on-surface-variant);
  }
</style>
