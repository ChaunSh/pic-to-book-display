import { clamp } from "@/lib/utils";
import { lastSpreadIndex, positionForPageIndex } from "@/features/page-turning/model";
import type { TurnState, ViewerPosition, ViewerTool } from "@/types/viewer";

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 6;

type ZoomSide = "left" | "right";

/**
 * Viewer UI state: where the reader is, whether a turn is running, the active
 * tool, and the zoom/pan transform. The turn animation itself lives inside the
 * viewer component so pointer moves never touch the global graph.
 */
class ViewerStore {
  position = $state<ViewerPosition>({ location: "front-cover", spreadIndex: 0 });
  turnState = $state<TurnState>("idle");

  tool = $state<ViewerTool>("navigate");
  zoomTarget = $state<ZoomSide>("right");
  zoom = $state(MIN_ZOOM);
  panX = $state(0);
  panY = $state(0);
  /** Page the editor should reveal once a freshly imported book opens. */
  pendingPageIndex = $state<number | null>(null);

  /** Read and clear the pending page request (consumed by the editor). */
  takePendingPageIndex(): number | null {
    const pending = this.pendingPageIndex;
    this.pendingPageIndex = null;
    return pending;
  }

  get zooming(): boolean {
    return this.zoom > MIN_ZOOM + 0.001;
  }

  get canTurn(): boolean {
    return this.turnState === "idle";
  }

  setPosition(position: ViewerPosition): void {
    this.position = { ...position };
    this.resetZoom();
  }

  reset(): void {
    this.position = { location: "front-cover", spreadIndex: 0 };
    this.turnState = "idle";
    this.resetZoom();
  }

  jumpToPageIndex(pageCount: number, pageIndex: number): void {
    if (pageCount <= 0) return;
    this.setPosition(positionForPageIndex(clamp(pageIndex, 0, pageCount - 1)));
  }

  /** Keep the current position valid after pages are added or removed. */
  normalizeFor(pageCount: number): void {
    if (this.position.location !== "interior-spread") return;
    if (pageCount <= 0) {
      this.position = { location: "front-cover", spreadIndex: 0 };
      this.resetZoom();
      return;
    }
    const last = lastSpreadIndex(pageCount);
    if (this.position.spreadIndex > last) {
      this.position = { location: "interior-spread", spreadIndex: last };
      this.resetZoom();
    }
  }

  setTool(tool: ViewerTool): void {
    this.tool = tool;
  }

  setZoom(value: number): void {
    this.zoom = clamp(value, MIN_ZOOM, MAX_ZOOM);
    if (this.zoom <= MIN_ZOOM + 0.001) {
      this.panX = 0;
      this.panY = 0;
    }
  }

  zoomIn(): void {
    this.setZoom(this.zoom >= 3 ? this.zoom * 1.35 : this.zoom + 0.25);
  }

  zoomOut(): void {
    this.setZoom(this.zoom <= 1.5 ? this.zoom - 0.25 : this.zoom / 1.35);
  }

  resetZoom(): void {
    this.zoom = MIN_ZOOM;
    this.panX = 0;
    this.panY = 0;
  }

  panBy(dx: number, dy: number): void {
    this.panX += dx;
    this.panY += dy;
  }
}

export const viewer = new ViewerStore();
