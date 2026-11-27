<script lang="ts">
  interface Props {
    size?: number;
    label?: string;
  }

  let { size = 22, label = "Loading" }: Props = $props();
</script>

<svg
  class="spinner"
  width={size}
  height={size}
  viewBox="0 0 24 24"
  fill="none"
  role="status"
  aria-label={label}
>
  <circle cx="12" cy="12" r="9" stroke="currentColor" stroke-opacity="0.18" stroke-width="2.6" />
  <path
    d="M21 12a9 9 0 0 0-9-9"
    stroke="currentColor"
    stroke-width="2.6"
    stroke-linecap="round"
  />
</svg>

<style>
  .spinner {
    animation: spin 0.9s linear infinite;
  }

  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }
</style>
