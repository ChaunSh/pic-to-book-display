import { DEFAULT_STICKER_SIZE, STICKER_MIN_SIZE } from "@/lib/constants";
import { clamp, uid } from "@/lib/utils";
import type { ImageAsset, Sticker } from "@/types/book";

/** Sticker geometry lives in normalized page coordinates (0..1). */

export function clampSticker(sticker: Sticker): Sticker {
  const width = clamp(sticker.width, STICKER_MIN_SIZE, 1);
  const height = clamp(sticker.height, STICKER_MIN_SIZE, 1);
  return {
    ...sticker,
    width,
    height,
    x: clamp(sticker.x, 0, 1 - width),
    y: clamp(sticker.y, 0, 1 - height),
  };
}

/**
 * Place a new sticker: 28% of the page width by default, scaled to keep the
 * image's own aspect ratio, then centred.
 */
export function createSticker(
  image: ImageAsset,
  naturalAspect: number,
  pageAspect: number,
  zIndex: number,
): Sticker {
  const safeAspect = naturalAspect > 0 ? naturalAspect : 1;
  let width = DEFAULT_STICKER_SIZE;
  let height = (width * pageAspect) / safeAspect;
  const limit = 0.75;
  if (height > limit) {
    const scale = limit / height;
    height *= scale;
    width *= scale;
  }
  return clampSticker({
    id: uid("stk"),
    image,
    x: (1 - width) / 2,
    y: (1 - height) / 2,
    width,
    height,
    zIndex,
  });
}

/** Resize from a corner while preserving the sticker's stored aspect ratio. */
export function resizeSticker(sticker: Sticker, nextWidth: number): Sticker {
  const ratio = sticker.height / sticker.width;
  const width = clamp(nextWidth, STICKER_MIN_SIZE, 1);
  const height = clamp(width * ratio, STICKER_MIN_SIZE, 1);
  return clampSticker({ ...sticker, width, height });
}

export function moveStickerBy(sticker: Sticker, dx: number, dy: number): Sticker {
  return clampSticker({ ...sticker, x: sticker.x + dx, y: sticker.y + dy });
}

export function stickerStyle(sticker: Sticker): string {
  return [
    `left:${(sticker.x * 100).toFixed(4)}%`,
    `top:${(sticker.y * 100).toFixed(4)}%`,
    `width:${(sticker.width * 100).toFixed(4)}%`,
    `height:${(sticker.height * 100).toFixed(4)}%`,
    `z-index:${sticker.zIndex + 1}`,
  ].join(";");
}
