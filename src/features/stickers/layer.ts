import type { Sticker } from "@/types/book";

/** Sticker z-order operations. Every operation returns a fresh, re-indexed list. */

export function sortedByLayer(stickers: Sticker[]): Sticker[] {
  return [...stickers].sort((a, b) => a.zIndex - b.zIndex);
}

/** Assign contiguous z-indexes following the array order (no re-sorting). */
function withLayerIndexes(list: Sticker[]): Sticker[] {
  return list.map((sticker, index) =>
    sticker.zIndex === index ? sticker : { ...sticker, zIndex: index },
  );
}

export function reindex(stickers: Sticker[]): Sticker[] {
  return withLayerIndexes(sortedByLayer(stickers));
}

export function topZIndex(stickers: Sticker[]): number {
  return stickers.reduce((max, sticker) => Math.max(max, sticker.zIndex), -1) + 1;
}

function reorder(
  stickers: Sticker[],
  id: string,
  move: (list: Sticker[], index: number) => void,
): Sticker[] {
  const list = sortedByLayer(stickers);
  const index = list.findIndex((sticker) => sticker.id === id);
  if (index < 0) return stickers;
  move(list, index);
  return withLayerIndexes(list);
}

export function bringForward(stickers: Sticker[], id: string): Sticker[] {
  return reorder(stickers, id, (list, index) => {
    if (index >= list.length - 1) return;
    [list[index], list[index + 1]] = [list[index + 1], list[index]];
  });
}

export function sendBackward(stickers: Sticker[], id: string): Sticker[] {
  return reorder(stickers, id, (list, index) => {
    if (index <= 0) return;
    [list[index], list[index - 1]] = [list[index - 1], list[index]];
  });
}

export function bringToFront(stickers: Sticker[], id: string): Sticker[] {
  return reorder(stickers, id, (list, index) => {
    const [item] = list.splice(index, 1);
    list.push(item);
  });
}

export function sendToBack(stickers: Sticker[], id: string): Sticker[] {
  return reorder(stickers, id, (list, index) => {
    const [item] = list.splice(index, 1);
    list.unshift(item);
  });
}

export function removeSticker(stickers: Sticker[], id: string): Sticker[] {
  return reindex(stickers.filter((sticker) => sticker.id !== id));
}

export function addSticker(stickers: Sticker[], sticker: Sticker): Sticker[] {
  return reindex([...stickers, { ...sticker, zIndex: topZIndex(stickers) }]);
}

export function updateSticker(
  stickers: Sticker[],
  id: string,
  patch: Partial<Sticker>,
): Sticker[] {
  return stickers.map((sticker) => (sticker.id === id ? { ...sticker, ...patch } : sticker));
}
