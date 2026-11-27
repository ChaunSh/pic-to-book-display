import type { ViewerPosition } from "@/types/viewer";

/**
 * A tiny indirection so any screen (page rail, keyboard shortcuts, library
 * resume) can drive the mounted viewer without owning its animation state.
 */
export interface ViewerController {
  goTo(position: ViewerPosition, options?: { instant?: boolean }): void;
  next(): void;
  prev(): void;
  isBusy(): boolean;
}

let controller: ViewerController | null = null;

export function registerViewer(next: ViewerController): () => void {
  controller = next;
  return () => {
    if (controller === next) controller = null;
  };
}

export function getViewer(): ViewerController | null {
  return controller;
}

export function viewerGoTo(position: ViewerPosition, options?: { instant?: boolean }): void {
  controller?.goTo(position, options);
}

export function viewerNext(): void {
  controller?.next();
}

export function viewerPrev(): void {
  controller?.prev();
}
