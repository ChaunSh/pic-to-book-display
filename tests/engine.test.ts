import { describe, expect, it } from "vitest";
import {
  FLICK_VELOCITY,
  TURN_COMPLETE_THRESHOLD,
  angleFor,
  easeOutCubic,
  progressFromDrag,
  shadingFor,
  shouldComplete,
  turnDuration,
  velocityBetween,
  visibleFace,
} from "@/features/page-turning/engine";

describe("progressFromDrag", () => {
  it("maps a leftward drag to a forward turn", () => {
    expect(progressFromDrag(1, -400, 800)).toBeCloseTo(0.5);
    expect(progressFromDrag(1, -800, 800)).toBe(1);
  });

  it("maps a rightward drag to a backward turn", () => {
    expect(progressFromDrag(-1, 400, 800)).toBeCloseTo(0.5);
  });

  it("clamps to the physical range", () => {
    expect(progressFromDrag(1, 400, 800)).toBe(0);
    expect(progressFromDrag(-1, -400, 800)).toBe(0);
    expect(progressFromDrag(1, -2000, 800)).toBe(1);
    expect(progressFromDrag(1, -100, 0)).toBe(0);
  });
});

describe("angleFor", () => {
  it("sweeps from the right to the left for forward turns", () => {
    expect(angleFor(1, 0)).toBe(0);
    expect(angleFor(1, 0.5)).toBe(-90);
    expect(angleFor(1, 1)).toBe(-180);
  });

  it("sweeps from the left to the right for backward turns", () => {
    expect(angleFor(-1, 0)).toBe(-180);
    expect(angleFor(-1, 0.5)).toBe(-90);
    expect(angleFor(-1, 1)).toBe(0);
  });

  it("is clamped", () => {
    expect(angleFor(1, -1)).toBe(0);
    expect(angleFor(1, 2)).toBe(-180);
  });
});

describe("visibleFace", () => {
  it("shows the front face while the sheet is on the right", () => {
    expect(visibleFace(1, 0)).toBe("front");
    expect(visibleFace(1, 0.4)).toBe("front");
    expect(visibleFace(-1, 1)).toBe("front");
  });

  it("shows the back face once the sheet has crossed the spine", () => {
    expect(visibleFace(1, 0.6)).toBe("back");
    expect(visibleFace(1, 1)).toBe("back");
    expect(visibleFace(-1, 0)).toBe("back");
  });
});

describe("shouldComplete", () => {
  it("commits past the distance threshold", () => {
    expect(shouldComplete(TURN_COMPLETE_THRESHOLD + 0.01, 0, 1)).toBe(true);
    expect(shouldComplete(TURN_COMPLETE_THRESHOLD - 0.05, 0, 1)).toBe(false);
  });

  it("commits a fast flick in the turn direction", () => {
    expect(shouldComplete(0.15, FLICK_VELOCITY + 0.2, 1)).toBe(true);
    expect(shouldComplete(0.15, -(FLICK_VELOCITY + 0.2), 1)).toBe(false);
    expect(shouldComplete(0.15, -FLICK_VELOCITY - 0.2, -1)).toBe(true);
  });

  it("ignores a flick that never moved the sheet", () => {
    expect(shouldComplete(0.01, 5, 1)).toBe(false);
  });

  it("restores the spread when released early", () => {
    expect(shouldComplete(0.2, 0.2, 1)).toBe(false);
  });
});

describe("shading", () => {
  it("is flat at both ends and darkest edge-on", () => {
    expect(shadingFor(0).sheet).toBeCloseTo(0);
    expect(shadingFor(1).sheet).toBeCloseTo(0);
    expect(shadingFor(0.5).sheet).toBeGreaterThan(0.2);
  });
});

describe("helpers", () => {
  it("eases out monotonically to 1", () => {
    expect(easeOutCubic(0)).toBe(0);
    expect(easeOutCubic(1)).toBe(1);
    expect(easeOutCubic(0.5)).toBeGreaterThan(0.5);
  });

  it("keeps durations bounded", () => {
    expect(turnDuration(0)).toBeGreaterThanOrEqual(260);
    expect(turnDuration(10)).toBeLessThanOrEqual(520);
  });

  it("computes velocity from samples", () => {
    expect(
      velocityBetween({ progress: 0.1, time: 0 }, { progress: 0.2, time: 100 }),
    ).toBeCloseTo(1);
    expect(velocityBetween({ progress: 0.1, time: 100 }, { progress: 0.1, time: 100 })).toBe(0);
  });
});
