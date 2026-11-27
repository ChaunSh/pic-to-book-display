import type { Component } from "svelte";

export interface MenuItem {
  id: string;
  label: string;
  icon?: Component<{ size?: number | string }>;
  danger?: boolean;
  disabled?: boolean;
  separator?: boolean;
}

export interface SelectOption {
  value: string;
  label: string;
}
