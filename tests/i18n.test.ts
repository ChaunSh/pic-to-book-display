import { describe, expect, it } from "vitest";
import { en } from "@/i18n/en";
import { zhCN } from "@/i18n/zh-CN";
import { normalizePaperSize } from "@/features/project-io/validate";
import {
  PAPER_SIZES,
  PAPER_SIZE_ORDER,
  pageAspectRatio,
  paperDimensions,
} from "@/lib/constants";
import type { MessageKey } from "@/i18n/en";

const enKeys = Object.keys(en) as MessageKey[];

function placeholders(message: string): string[] {
  return [...new Set([...message.matchAll(/\{(\w+)\}/g)].map((match) => match[1]))].sort();
}

describe("16K paper presets", () => {
  it("exposes the Chinese 16-开 formats", () => {
    // 正度 16 开 and 大度 16 开, trimmed sheet sizes in millimetres.
    expect(PAPER_SIZES["16K"]).toEqual({ width: 185, height: 260 });
    expect(PAPER_SIZES.Large16K).toEqual({ width: 210, height: 285 });
    expect(PAPER_SIZE_ORDER).toContain("16K");
    expect(PAPER_SIZE_ORDER).toContain("Large16K");
  });

  it("swaps dimensions for landscape", () => {
    expect(paperDimensions("16K", "portrait")).toEqual({ width: 185, height: 260 });
    expect(paperDimensions("16K", "landscape")).toEqual({ width: 260, height: 185 });
    expect(pageAspectRatio("Large16K", "portrait")).toBeCloseTo(210 / 285, 5);
  });

  it("round-trips through project validation", () => {
    expect(normalizePaperSize("16K")).toBe("16K");
    expect(normalizePaperSize("Large16K")).toBe("Large16K");
    expect(normalizePaperSize("B7")).toBe("A4");
  });

  it("keeps every preset ordered and renderable", () => {
    for (const size of PAPER_SIZE_ORDER) {
      const { width, height } = PAPER_SIZES[size];
      expect(width).toBeGreaterThan(0);
      expect(height).toBeGreaterThan(0);
      expect(pageAspectRatio(size, "portrait")).toBeGreaterThan(0);
    }
  });
});

describe("translations", () => {
  it("provides Simplified Chinese for every English key", () => {
    expect(Object.keys(zhCN).sort()).toEqual([...enKeys].sort());
  });

  it("keeps interpolation placeholders identical", () => {
    for (const key of enKeys) {
      expect(placeholders(zhCN[key]), `placeholders differ for ${key}`).toEqual(
        placeholders(en[key]),
      );
    }
  });

  it("has no empty messages", () => {
    for (const key of enKeys) {
      expect(en[key].trim().length, `empty English message for ${key}`).toBeGreaterThan(0);
      expect(zhCN[key].trim().length, `empty Chinese message for ${key}`).toBeGreaterThan(0);
    }
  });

  it("only uses the singular|plural separator where both forms are supplied", () => {
    for (const key of enKeys) {
      if (!en[key].includes("|")) continue;
      expect(en[key].split("|").length, `plural forms for ${key}`).toBe(2);
      // Chinese does not inflect: one form only.
      expect(zhCN[key].includes("|"), `Chinese plural marker for ${key}`).toBe(false);
    }
  });

  it("translates the interface rather than copying English", () => {
    const identical = enKeys.filter((key) => en[key] === zhCN[key]);
    // Brand names, symbols and format identifiers may legitimately match.
    const allowed = new Set([
      "common.appName",
      "common.dash",
      "paper.A3",
      "paper.A4",
      "paper.A5",
      "paper.A6",
      "paper.B4",
      "paper.B5",
      "paper.Letter",
      "paper.Legal",
      "wizard.dirNameAsc",
      "wizard.dirNameDesc",
      "export.schemaValue",
      "dialog.appTitle",
      // Format templates made only of placeholders and punctuation.
      "panel.paperMeta",
      "export.assetsMeta",
    ]);
    for (const key of identical) {
      expect(allowed.has(key), `untranslated message: ${key}`).toBe(true);
    }
  });
});
