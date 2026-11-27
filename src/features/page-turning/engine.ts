import { clamp } from "@/lib/utils";

/** How far a drag must travel (fraction of the full turn) to commit. */
export const TURN_COMPLETE_THRESHOLD = 0.45;
/** A quick flick commits even below the distance threshold (progress / second). */
export const FLICK_VELOCITY = 1.15;
/** Upper bound for programmatic turn durations (ms). */
export const MIN_TURN_DURATION = 260;
export const MAX_TURN_DURATION = 520;

/**
 * Map a horizontal pointer delta to turn progress.
 *
 * A sheet rotating 180° about the spine moves a point that sits `r` from the
 * spine by up to `2r` horizontally, so a page-width drag covers half a turn and
 * a full book-width drag covers all of it.
 */
export function progressFromDrag(direction: 1 | -1, dx: number, bookWidth: number): number {
  if (bookWidth <= 0) return 0;
  // Forward drags go left (negative dx); backward drags go right.
  const travel = direction === 1 ? -dx : dx;
  return clamp(travel / bookWidth, 0, 1);
}

/** Sheet rotation in degrees. 0 = lying on the right, -180 = lying on the left. */
export function angleFor(direction: 1 | -1, progress: number): number {
  const p = clamp(progress, 0, 1);
  const angle = direction === 1 ? -180 * p : -180 * (1 - p);
  return angle === 0 ? 0 : angle;
}

/** Which face of the sheet is visible at this angle. */
export function visibleFace(direction: 1 | -1, progress: number): "front" | "back" {
  const angle = Math.abs(angleFor(direction, progress));
  return angle < 90 ? "front" : "back";
}

export function shouldComplete(progress: number, velocity: number, direction: 1 | -1): boolean {
  if (progress >= TURN_COMPLETE_THRESHOLD) return true;
  // A flick in the turning direction commits regardless of distance.
  const flick = direction === 1 ? velocity : -velocity;
  return flick >= FLICK_VELOCITY && progress > 0.06;
}

export function easeOutCubic(t: number): number {
  const x = clamp(t, 0, 1);
  return 1 - Math.pow(1 - x, 3);
}

export function easeInOutCubic(t: number): number {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

export function turnDuration(distance: number): number {
  return clamp(MIN_TURN_DURATION + Math.round(distance * 260), MIN_TURN_DURATION, MAX_TURN_DURATION);
}

export interface TurnShading {
  /** Darkness applied to the rotating sheet itself. */
  sheet: number;
  /** Shadow the sheet throws on the right-hand page stack. */
  right: number;
  /** Shadow the sheet throws on the left-hand page stack. */
  left: number;
  /** Depth of the sheet's drop shadow. */
  shadow: number;
}

/** Lighting values for a turn, all in 0..1, peaking at the 90° edge-on pose. */
export function shadingFor(progress: number): TurnShading {
  const p = clamp(progress, 0, 1);
  const bell = Math.sin(p * Math.PI);
  return {
    sheet: 0.26 * bell,
    right: 0.5 * bell,
    left: 0.34 * bell,
    shadow: 0.32 * bell,
  };
}

/** Signed progress velocity from two samples (progress units per second). */
export function velocityBetween(
  prev: { progress: number; time: number },
  next: { progress: number; time: number },
): number {
  const dt = next.time - prev.time;
  if (dt <= 0) return 0;
  return ((next.progress - prev.progress) / dt) * 1000;
}
