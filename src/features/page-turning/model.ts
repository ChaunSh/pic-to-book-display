import { clamp } from "@/lib/utils";
import type { SpreadView, SurfaceRef, TurnPlan, ViewerLocation, ViewerPosition } from "@/types/viewer";

/**
 * Fixed LTR pagination model, including the inside covers.
 *
 * Page numbers are derived from the page array order and are never stored:
 *
 *  - Front cover        = [ — | 封面 ]
 *  - Interior spread 0  = [ 封2 | page 1 ]
 *  - Interior spread k  = [ page 2k | page 2k + 1 ]
 *  - 封3 (inside back cover) is the right surface of the final spread when the
 *    page count is even. With an odd count the last sheet's back is 封3, so it
 *    gets its own spread as a lone left surface — exactly like a real book,
 *    where flipping the last leaf exposes the inside of the back cover.
 *  - Back cover         = [ 封底 | — ]
 *
 * A book without interior pages still has one spread: 封2 facing 封3.
 */

/** Horizontal offset of the book, in fractions of the full (two page) width. */
export const SPREAD_OFFSETS: Record<ViewerLocation, number> = {
  "front-cover": -0.25,
  "interior-spread": 0,
  "back-cover": 0.25,
};

export function interiorSpreadCount(pageCount: number): number {
  if (pageCount <= 0) return 1;
  return 1 + Math.ceil(pageCount / 2);
}

export function lastSpreadIndex(pageCount: number): number {
  return Math.max(0, interiorSpreadCount(pageCount) - 1);
}

/** With an odd page count 封3 is a lone left surface; otherwise it is on the right. */
export function insideBackCoverIsLoose(pageCount: number): boolean {
  return pageCount > 0 && pageCount % 2 === 1;
}

export function isSamePosition(a: ViewerPosition, b: ViewerPosition): boolean {
  return a.location === b.location && a.spreadIndex === b.spreadIndex;
}

/** Strictly ordered index for navigation (covers sit outside the spreads). */
export function positionOrder(position: ViewerPosition): number {
  switch (position.location) {
    case "front-cover":
      return -1;
    case "interior-spread":
      return position.spreadIndex;
    case "back-cover":
      return Number.MAX_SAFE_INTEGER;
    default:
      return -1;
  }
}

export function spreadFor(pageCount: number, position: ViewerPosition): SpreadView {
  if (position.location === "front-cover") {
    return { left: null, right: { kind: "cover" }, position };
  }
  if (position.location === "back-cover") {
    return { left: { kind: "backCover" }, right: null, position };
  }

  const count = Math.max(0, pageCount);
  const index = clamp(Math.round(position.spreadIndex), 0, lastSpreadIndex(count));
  const leftNumber = index * 2;
  const rightNumber = leftNumber + 1;

  const left: SurfaceRef =
    index === 0
      ? { kind: "insideFrontCover" }
      : leftNumber <= count
        ? { kind: "page", index: leftNumber - 1 }
        : { kind: "insideBackCover" };

  const right: SurfaceRef | null =
    rightNumber <= count
      ? { kind: "page", index: rightNumber - 1 }
      : insideBackCoverIsLoose(count) && index === lastSpreadIndex(count)
        ? null
        : { kind: "insideBackCover" };

  return { left, right, position: { location: "interior-spread", spreadIndex: index } };
}

/** Spread that shows 封2 (always spread 0). */
export function positionForInsideFrontCover(): ViewerPosition {
  return { location: "interior-spread", spreadIndex: 0 };
}

/** Spread that shows 封3. */
export function positionForInsideBackCover(pageCount: number): ViewerPosition {
  return { location: "interior-spread", spreadIndex: lastSpreadIndex(pageCount) };
}

export function nextPosition(pageCount: number, position: ViewerPosition): ViewerPosition | null {
  switch (position.location) {
    case "front-cover":
      return { location: "interior-spread", spreadIndex: 0 };
    case "interior-spread":
      return position.spreadIndex < lastSpreadIndex(pageCount)
        ? { location: "interior-spread", spreadIndex: position.spreadIndex + 1 }
        : { location: "back-cover", spreadIndex: 0 };
    case "back-cover":
      return null;
    default:
      return null;
  }
}

export function prevPosition(pageCount: number, position: ViewerPosition): ViewerPosition | null {
  switch (position.location) {
    case "front-cover":
      return null;
    case "interior-spread":
      return position.spreadIndex > 0
        ? { location: "interior-spread", spreadIndex: position.spreadIndex - 1 }
        : { location: "front-cover", spreadIndex: 0 };
    case "back-cover":
      return { location: "interior-spread", spreadIndex: lastSpreadIndex(pageCount) };
    default:
      return null;
  }
}

/**
 * Canonical English label for a viewer position (the UI renders a localized
 * version in `i18n/format.ts`; this one is covered by the pagination tests).
 */
export function positionLabel(pageCount: number, position: ViewerPosition): string {
  if (position.location === "front-cover") return "Cover";
  if (position.location === "back-cover") return "Back Cover";
  if (pageCount === 0) return "Inside Covers";
  const spread = clamp(Math.round(position.spreadIndex), 0, lastSpreadIndex(pageCount));
  if (spread === 0) return "Page 1";
  const left = spread * 2;
  const right = left + 1;
  if (right <= pageCount) return `Pages ${left}–${right}`;
  if (insideBackCoverIsLoose(pageCount)) return "Inside Back Cover";
  return `Page ${left}`;
}

/** Page number shown for a surface, or `null` for unnumbered surfaces. */
export function surfacePageNumber(ref: SurfaceRef | null): number | null {
  if (!ref || ref.kind !== "page") return null;
  return ref.index + 1;
}

/** Viewer position that shows the page with the given 0-based index. */
export function positionForPageIndex(pageIndex: number): ViewerPosition {
  const pageNumber = pageIndex + 1;
  return { location: "interior-spread", spreadIndex: Math.floor(pageNumber / 2) };
}

/**
 * Build the physical turn between two positions.
 *
 * Forward: the right page is lifted and rotates to the left; its back face is
 * the left page of the target spread.
 * Backward: the left page rotates back to the right; its front face is the
 * right page of the target spread.
 *
 * Faces may be `null` (a cover alone, or 封3 alone on the left): the sheet then
 * renders only the visible side, which is exactly how a cover closes over the
 * inside back cover.
 */
export function planTurn(
  pageCount: number,
  from: ViewerPosition,
  to: ViewerPosition,
): TurnPlan {
  const fromView = spreadFor(pageCount, from);
  const toView = spreadFor(pageCount, to);
  const direction: 1 | -1 = positionOrder(to) > positionOrder(from) ? 1 : -1;

  return direction === 1
    ? {
        from: fromView,
        to: toView,
        sheetFront: fromView.right,
        sheetBack: toView.left,
        underLeft: fromView.left,
        underRight: toView.right,
        direction,
        offsetFrom: SPREAD_OFFSETS[from.location],
        offsetTo: SPREAD_OFFSETS[to.location],
      }
    : {
        from: fromView,
        to: toView,
        sheetFront: toView.right,
        sheetBack: fromView.left,
        underLeft: toView.left,
        underRight: fromView.right,
        direction,
        offsetFrom: SPREAD_OFFSETS[from.location],
        offsetTo: SPREAD_OFFSETS[to.location],
      };
}

/** Total number of positions the reader can visit (used for progress dots). */
export function readingSequence(pageCount: number): ViewerPosition[] {
  const positions: ViewerPosition[] = [{ location: "front-cover", spreadIndex: 0 }];
  for (let i = 0; i < interiorSpreadCount(pageCount); i++) {
    positions.push({ location: "interior-spread", spreadIndex: i });
  }
  positions.push({ location: "back-cover", spreadIndex: 0 });
  return positions;
}
