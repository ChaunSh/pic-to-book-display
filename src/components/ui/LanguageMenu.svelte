<script lang="ts">
  import { Languages } from "@lucide/svelte";

  import Menu from "@/components/ui/Menu.svelte";
  import type { MenuItem } from "@/components/ui/types";
  import { i18n, LOCALES, t, type Locale } from "@/i18n/locale.svelte";

  const items: MenuItem[] = LOCALES.map((locale) => ({
    id: locale.value,
    label: locale.label,
  }));
</script>

<Menu
  {items}
  label={t("common.language")}
  align="end"
  onselect={(id) => i18n.setLocale(id as Locale)}
>
  <Languages size={19} />
</Menu>
