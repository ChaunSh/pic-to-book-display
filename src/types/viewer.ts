/** Viewer-only types (never persisted). */

export type ViewerLocation = "front-cover" | "interior-spread" | "back-cover";

export interface ViewerPosition {
  location: ViewerLocation;
  spreadIndex: number;
}

export type TurnState = "idle" | "dragging" | "completing" | "canceling";

/** A page surface address inside the book, derived from the page order. */
export type SurfaceRef =
  | { kind: "page"; index: number }
  | { kind: "cover" }
  | { kind: "insideFrontCover" }
  | { kind: "insideBackCover" }
  | { kind: "backCover" }
  | { kind: "blank" };

export interface SpreadView {
  left: SurfaceRef | null;
  right: SurfaceRef | null;
  position: ViewerPosition;
}

export interface TurnPlan {
  from: SpreadView;
  to: SpreadView;
  /** Face of the rotating sheet that is visible at progress 0. */
  sheetFront: SurfaceRef | null;
  /** Face of the rotating sheet that is visible at progress 1. */
  sheetBack: SurfaceRef | null;
  /** Static surface under the sheet on the left half. */
  underLeft: SurfaceRef | null;
  /** Static surface under the sheet on the right half. */
  underRight: SurfaceRef | null;
  /** +1 = forward (right → left), -1 = backward (left → right). */
  direction: 1 | -1;
  /** Horizontal offset of the book, as a fraction of the full book width. */
  offsetFrom: number;
  offsetTo: number;
}

export type ViewerTool = "navigate" | "sticker" | "zoom";
