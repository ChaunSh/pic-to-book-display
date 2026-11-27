import { describe, expect, it } from "vitest";
import {
  addSticker,
  bringForward,
  bringToFront,
  removeSticker,
  reindex,
  sendBackward,
  sendToBack,
} from "@/features/stickers/layer";
import { clampSticker, createSticker, moveStickerBy, resizeSticker } from "@/features/stickers/geometry";
import type { Sticker } from "@/types/book";

function sticker(id: string, zIndex: number): Sticker {
  return {
    id,
    image: { id: `img_${id}`, fileName: `${id}.png`, localPath: `C:/s/${id}.png` },
    x: 0.1,
    y: 0.1,
    width: 0.2,
    height: 0.2,
    zIndex,
  };
}

const base = reindex([sticker("b", 5), sticker("a", 2), sticker("c", 9)]);

describe("layer ordering", () => {
  it("normalizes to contiguous indexes in paint order", () => {
    expect(base.map((item) => [item.id, item.zIndex])).toEqual([
      ["a", 0],
      ["b", 1],
      ["c", 2],
    ]);
  });

  it("brings a sticker forward one step", () => {
    expect(bringForward(base, "a").map((item) => item.id)).toEqual(["b", "a", "c"]);
  });

  it("sends a sticker backward one step", () => {
    expect(sendBackward(base, "c").map((item) => item.id)).toEqual(["a", "c", "b"]);
  });

  it("brings a sticker to the front", () => {
    expect(bringToFront(base, "a").map((item) => item.id)).toEqual(["b", "c", "a"]);
  });

  it("sends a sticker to the back", () => {
    expect(sendToBack(base, "c").map((item) => item.id)).toEqual(["c", "a", "b"]);
  });

  it("keeps z-index contiguous after every operation", () => {
    const result = sendToBack(bringToFront(base, "b"), "b");
    expect(result.map((item) => item.zIndex)).toEqual([0, 1, 2]);
  });

  it("is stable at the ends", () => {
    expect(bringForward(base, "c").map((item) => item.id)).toEqual(["a", "b", "c"]);
    expect(sendBackward(base, "a").map((item) => item.id)).toEqual(["a", "b", "c"]);
  });

  it("adds and removes stickers without gaps", () => {
    const added = addSticker(base, sticker("d", 0));
    expect(added.map((item) => item.zIndex)).toEqual([0, 1, 2, 3]);
    expect(added[3].id).toBe("d");
    expect(removeSticker(added, "b").map((item) => [item.id, item.zIndex])).toEqual([
      ["a", 0],
      ["c", 1],
      ["d", 2],
    ]);
  });
});

describe("sticker geometry", () => {
  it("keeps the image aspect ratio when created", () => {
    const pageAspect = 210 / 297;
    const naturalAspect = 2; // wide image
    const created = createSticker({ id: "i", fileName: "wide.png" }, naturalAspect, pageAspect, 0);
    const displayedAspect = (created.width * pageAspect) / created.height;
    expect(displayedAspect).toBeCloseTo(naturalAspect, 5);
  });

  it("fits inside the page when the image is very tall", () => {
    const created = createSticker({ id: "i", fileName: "tall.png" }, 0.2, 210 / 297, 0);
    expect(created.height).toBeLessThanOrEqual(1);
    expect(created.width).toBeLessThanOrEqual(1);
    expect(created.x).toBeGreaterThanOrEqual(0);
    expect(created.y).toBeGreaterThanOrEqual(0);
  });

  it("centres new stickers", () => {
    const created = createSticker({ id: "i", fileName: "a.png" }, 1, 1, 0);
    expect(created.x + created.width / 2).toBeCloseTo(0.5);
    expect(created.y + created.height / 2).toBeCloseTo(0.5);
  });

  it("preserves the stored ratio when resizing", () => {
    const original = sticker("a", 0);
    const resized = resizeSticker(original, 0.4);
    expect(resized.width).toBeCloseTo(0.4);
    expect(resized.height / resized.width).toBeCloseTo(original.height / original.width);
  });

  it("clamps movement to the page", () => {
    const moved = moveStickerBy(sticker("a", 0), 5, 5);
    expect(moved.x).toBeLessThanOrEqual(1 - moved.width);
    expect(moved.y).toBeLessThanOrEqual(1 - moved.height);
  });

  it("never lets a sticker invert or vanish", () => {
    const clamped = clampSticker({ ...sticker("a", 0), width: -1, height: 0, x: -5, y: 9 });
    expect(clamped.width).toBeGreaterThan(0);
    expect(clamped.height).toBeGreaterThan(0);
    expect(clamped.x).toBeGreaterThanOrEqual(0);
    expect(clamped.y).toBeLessThanOrEqual(1 - clamped.height);
  });
});
