import { clamp } from "@/lib/utils";
import { insideBackCoverIsLoose, lastSpreadIndex } from "@/features/page-turning/model";
import { i18n, t } from "@/i18n/locale.svelte";
import type { FitMode, Orientation, PaperSize } from "@/types/book";
import type { ViewerPosition } from "@/types/viewer";

/** Locale-aware display helpers. */

export function intlLocale(): string {
  return i18n.locale === "zh-CN" ? "zh-CN" : "en-US";
}

export function formatDateTime(ms: number): string {
  if (!ms) return t("common.dash");
  const diff = Date.now() - ms;
  const minute = 60_000;
  const hour = 60 * minute;
  const day = 24 * hour;

  if (diff >= 0 && diff < minute) return t("common.justNow");
  if (diff >= 0 && diff < hour) {
    return t("common.minutesAgo", { count: Math.max(1, Math.floor(diff / minute)) });
  }
  if (diff >= 0 && diff < day) {
    return t("common.hoursAgo", { count: Math.floor(diff / hour) });
  }
  if (diff >= 0 && diff < 7 * day) {
    return t("common.daysAgo", { count: Math.floor(diff / day) });
  }
  return new Date(ms).toLocaleDateString(intlLocale(), {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export function paperLabel(size: PaperSize): string {
  return t(`paper.${size}` as Parameters<typeof t>[0]);
}

export function orientationLabel(orientation: Orientation): string {
  return t(orientation === "portrait" ? "orientation.portrait" : "orientation.landscape");
}

export function orientationShort(orientation: Orientation): string {
  return t(
    orientation === "portrait" ? "orientation.short.portrait" : "orientation.short.landscape",
  );
}

export function fitLabel(mode: FitMode): string {
  return t(`fit.${mode}` as Parameters<typeof t>[0]);
}

export function fitDescription(mode: FitMode): string {
  return t(`fitDesc.${mode}` as Parameters<typeof t>[0]);
}

/** "Cover" / "Page 1" / "Pages 2–3" / "Back Cover" in the active language. */
export function viewerPositionLabel(pageCount: number, position: ViewerPosition): string {
  if (position.location === "front-cover") return t("viewer.cover");
  if (position.location === "back-cover") return t("viewer.backCover");
  if (pageCount === 0) return t("viewer.insideCovers");
  const spread = clamp(Math.round(position.spreadIndex), 0, lastSpreadIndex(pageCount));
  if (spread === 0) return t("viewer.pageN", { n: 1 });
  const left = spread * 2;
  const right = left + 1;
  if (right <= pageCount) return t("viewer.pagesRange", { from: left, to: right });
  if (insideBackCoverIsLoose(pageCount)) return t("viewer.insideBackCover");
  return t("viewer.pageN", { n: left });
}

export function pageCountLabel(count: number): string {
  return t("library.pages", { count });
}

export function interiorPagesLabel(count: number): string {
  return t("panel.interiorPages", { count });
}
