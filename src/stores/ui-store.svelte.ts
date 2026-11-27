import { uid } from "@/lib/utils";

export type ToastKind = "info" | "success" | "error";

export interface Toast {
  id: string;
  message: string;
  kind: ToastKind;
  detail?: string;
}

export type Route = "library" | "editor" | "reader";

export interface ConfirmRequest {
  id: string;
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel: string;
  danger: boolean;
  resolve: (confirmed: boolean) => void;
}

class UiStore {
  route = $state<Route>("library");
  toasts = $state<Toast[]>([]);
  theme = $state<"light" | "dark">("light");
  confirmRequest = $state<ConfirmRequest | null>(null);

  /** Material-styled confirmation dialog; resolves when the user answers. */
  confirm(options: {
    title: string;
    message: string;
    confirmLabel?: string;
    cancelLabel?: string;
    danger?: boolean;
  }): Promise<boolean> {
    return new Promise((resolve) => {
      this.confirmRequest = {
        id: uid("confirm"),
        title: options.title,
        message: options.message,
        confirmLabel: options.confirmLabel ?? "Continue",
        cancelLabel: options.cancelLabel ?? "Cancel",
        danger: options.danger ?? false,
        resolve,
      };
    });
  }

  resolveConfirm(confirmed: boolean): void {
    const request = this.confirmRequest;
    this.confirmRequest = null;
    request?.resolve(confirmed);
  }

  showToast(message: string, kind: ToastKind = "info", detail?: string): void {
    const toast: Toast = { id: uid("toast"), message, kind, detail };
    this.toasts = [...this.toasts, toast];
    const timeout = kind === "error" ? 7000 : 3600;
    setTimeout(() => this.dismissToast(toast.id), timeout);
  }

  dismissToast(id: string): void {
    this.toasts = this.toasts.filter((toast) => toast.id !== id);
  }

  setTheme(theme: "light" | "dark"): void {
    this.theme = theme;
    try {
      localStorage.setItem("ptb-theme", theme);
    } catch {
      // Theme persistence is best-effort.
    }
    if (typeof document !== "undefined") {
      document.documentElement.dataset.theme = theme;
      document.documentElement.style.colorScheme = theme;
    }
  }

  toggleTheme(): void {
    this.setTheme(this.theme === "dark" ? "light" : "dark");
  }

  restoreTheme(): void {
    let stored: string | null = null;
    try {
      stored = localStorage.getItem("ptb-theme");
    } catch {
      stored = null;
    }
    if (stored === "light" || stored === "dark") {
      this.setTheme(stored);
      return;
    }
    const prefersDark =
      typeof window !== "undefined" && window.matchMedia?.("(prefers-color-scheme: dark)").matches;
    this.setTheme(prefersDark ? "dark" : "light");
  }
}

export const ui = new UiStore();
