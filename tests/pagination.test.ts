import { describe, expect, it } from "vitest";
import {
  insideBackCoverIsLoose,
  interiorSpreadCount,
  lastSpreadIndex,
  nextPosition,
  planTurn,
  positionForInsideBackCover,
  positionForInsideFrontCover,
  positionForPageIndex,
  positionLabel,
  prevPosition,
  readingSequence,
  spreadFor,
  surfacePageNumber,
} from "@/features/page-turning/model";
import type { SurfaceRef, ViewerPosition } from "@/types/viewer";

const surface = (ref: SurfaceRef | null): string => {
  if (!ref) return "none";
  if (ref.kind === "page") return `p${ref.index + 1}`;
  return ref.kind;
};

const at = (spreadIndex: number): ViewerPosition => ({
  location: "interior-spread",
  spreadIndex,
});
const FRONT: ViewerPosition = { location: "front-cover", spreadIndex: 0 };
const BACK: ViewerPosition = { location: "back-cover", spreadIndex: 0 };

describe("interiorSpreadCount", () => {
  // 0 pages still shows 封2 facing 封3; an odd count needs one extra spread so
  // that 封3 is reachable as a lone left surface.
  it.each([
    [0, 1],
    [1, 2],
    [2, 2],
    [3, 3],
    [4, 3],
    [5, 4],
    [6, 4],
    [7, 5],
  ])("%i pages produce %i spreads", (pages, expected) => {
    expect(interiorSpreadCount(pages)).toBe(expected);
  });

  it("never returns a negative spread count", () => {
    expect(interiorSpreadCount(0)).toBe(1);
    expect(lastSpreadIndex(0)).toBe(0);
  });
});

describe("spreadFor - inside cover aware pagination", () => {
  const table: { pages: number; first: [string, string]; final: [string, string] }[] = [
    { pages: 1, first: ["insideFrontCover", "p1"], final: ["insideBackCover", "none"] },
    { pages: 2, first: ["insideFrontCover", "p1"], final: ["p2", "insideBackCover"] },
    { pages: 3, first: ["insideFrontCover", "p1"], final: ["insideBackCover", "none"] },
    { pages: 4, first: ["insideFrontCover", "p1"], final: ["p4", "insideBackCover"] },
    { pages: 5, first: ["insideFrontCover", "p1"], final: ["insideBackCover", "none"] },
    { pages: 6, first: ["insideFrontCover", "p1"], final: ["p6", "insideBackCover"] },
  ];

  it.each(table)("$pages pages: first and final spread", ({ pages, first, final }) => {
    const firstSpread = spreadFor(pages, at(0));
    expect([surface(firstSpread.left), surface(firstSpread.right)]).toEqual(first);

    const finalSpread = spreadFor(pages, at(lastSpreadIndex(pages)));
    expect([surface(finalSpread.left), surface(finalSpread.right)]).toEqual(final);
  });

  it("even page numbers always sit left, odd page numbers always sit right", () => {
    const pages = 9;
    for (let index = 0; index < interiorSpreadCount(pages); index++) {
      const spread = spreadFor(pages, at(index));
      const left = surfacePageNumber(spread.left);
      const right = surfacePageNumber(spread.right);
      if (left !== null) expect(left % 2).toBe(0);
      if (right !== null) expect(right % 2).toBe(1);
    }
  });

  it("shows every interior page exactly once", () => {
    const pages = 7;
    const seen: number[] = [];
    for (let index = 0; index < interiorSpreadCount(pages); index++) {
      const spread = spreadFor(pages, at(index));
      for (const ref of [spread.left, spread.right]) {
        const number = surfacePageNumber(ref);
        if (number !== null) seen.push(number);
      }
    }
    expect(seen).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it("puts 封2 on the left of the first spread and 封3 opposite it", () => {
    const empty = spreadFor(0, at(0));
    expect(surface(empty.left)).toBe("insideFrontCover");
    expect(surface(empty.right)).toBe("insideBackCover");
    expect(interiorSpreadCount(0)).toBe(1);
  });

  it("closes an even book with 封3 on the right", () => {
    expect(insideBackCoverIsLoose(6)).toBe(false);
    expect(surface(spreadFor(6, at(3)).right)).toBe("insideBackCover");
  });

  it("gives 封3 its own spread when the page count is odd", () => {
    expect(insideBackCoverIsLoose(5)).toBe(true);
    const final = spreadFor(5, at(3));
    expect(surface(final.left)).toBe("insideBackCover");
    expect(final.right).toBeNull();
  });

  it("keeps the covers outside the spreads", () => {
    expect(surface(spreadFor(6, FRONT).right)).toBe("cover");
    expect(spreadFor(6, FRONT).left).toBeNull();
    expect(surface(spreadFor(6, BACK).left)).toBe("backCover");
    expect(spreadFor(6, BACK).right).toBeNull();
  });
});

describe("navigation order", () => {
  it("walks cover -> spreads -> back cover -> end", () => {
    const pages = 5;
    const visited: string[] = [];
    let position: ViewerPosition | null = FRONT;
    while (position) {
      visited.push(
        position.location === "interior-spread"
          ? `spread ${position.spreadIndex}`
          : position.location,
      );
      position = nextPosition(pages, position);
    }
    expect(visited).toEqual([
      "front-cover",
      "spread 0",
      "spread 1",
      "spread 2",
      "spread 3",
      "back-cover",
    ]);
  });

  it("opens onto the facing inside covers when the book has no pages", () => {
    expect(nextPosition(0, FRONT)).toEqual(at(0));
    expect(nextPosition(0, at(0))).toEqual(BACK);
    expect(prevPosition(0, BACK)).toEqual(at(0));
    expect(prevPosition(0, at(0))).toEqual(FRONT);
  });

  it("never moves past either cover", () => {
    expect(prevPosition(6, FRONT)).toBeNull();
    expect(nextPosition(6, BACK)).toBeNull();
  });

  it("is symmetric", () => {
    for (const pages of [0, 1, 2, 3, 4, 5, 6]) {
      let position: ViewerPosition | null = FRONT;
      const forward: ViewerPosition[] = [];
      while (position) {
        forward.push(position);
        position = nextPosition(pages, position);
      }
      let cursor: ViewerPosition | null = forward[forward.length - 1];
      const backward: ViewerPosition[] = [];
      while (cursor) {
        backward.push(cursor);
        cursor = prevPosition(pages, cursor);
      }
      expect(backward.reverse()).toEqual(forward);
    }
  });

  it("builds the full reading sequence", () => {
    expect(readingSequence(3).map((position) => position.location)).toEqual([
      "front-cover",
      "interior-spread",
      "interior-spread",
      "interior-spread",
      "back-cover",
    ]);
  });

  it("jumps to the inside covers", () => {
    expect(positionForInsideFrontCover()).toEqual(at(0));
    expect(positionForInsideBackCover(6)).toEqual(at(3));
    expect(positionForInsideBackCover(5)).toEqual(at(3));
  });
});

describe("positionLabel", () => {
  it("matches the indicator examples", () => {
    expect(positionLabel(6, FRONT)).toBe("Cover");
    expect(positionLabel(6, at(0))).toBe("Page 1");
    expect(positionLabel(6, at(1))).toBe("Pages 2–3");
    expect(positionLabel(6, at(2))).toBe("Pages 4–5");
    expect(positionLabel(6, BACK)).toBe("Back Cover");
  });

  it("does not number a missing right-hand page", () => {
    expect(positionLabel(2, at(1))).toBe("Page 2");
    expect(positionLabel(4, at(2))).toBe("Page 4");
    expect(positionLabel(1, at(0))).toBe("Page 1");
  });

  it("labels the inside-cover states", () => {
    expect(positionLabel(0, at(0))).toBe("Inside Covers");
    expect(positionLabel(1, at(1))).toBe("Inside Back Cover");
    expect(positionLabel(5, at(3))).toBe("Inside Back Cover");
  });
});

describe("positionForPageIndex", () => {
  it("maps page indexes to their spread", () => {
    expect(positionForPageIndex(0)).toEqual(at(0));
    expect(positionForPageIndex(1)).toEqual(at(1));
    expect(positionForPageIndex(2)).toEqual(at(1));
    expect(positionForPageIndex(3)).toEqual(at(2));
    expect(positionForPageIndex(4)).toEqual(at(2));
  });
});

describe("planTurn", () => {
  it("opening the cover lifts it and reveals 封2 behind", () => {
    const plan = planTurn(6, FRONT, at(0));
    expect(surface(plan.sheetFront)).toBe("cover");
    expect(surface(plan.sheetBack)).toBe("insideFrontCover");
    expect(plan.underLeft).toBeNull();
    expect(surface(plan.underRight)).toBe("p1");
    expect(plan.direction).toBe(1);
    expect(plan.offsetFrom).toBeCloseTo(-0.25);
    expect(plan.offsetTo).toBe(0);
  });

  it("forward from spread 0 turns page 1 into page 2", () => {
    const plan = planTurn(6, at(0), at(1));
    expect(surface(plan.sheetFront)).toBe("p1");
    expect(surface(plan.sheetBack)).toBe("p2");
    expect(surface(plan.underLeft)).toBe("insideFrontCover");
    expect(surface(plan.underRight)).toBe("p3");
    expect(plan.direction).toBe(1);
  });

  it("forward from the final spread closes onto the back cover", () => {
    const plan = planTurn(6, at(3), BACK);
    expect(surface(plan.sheetFront)).toBe("insideBackCover");
    expect(surface(plan.sheetBack)).toBe("backCover");
    expect(surface(plan.underLeft)).toBe("p6");
    expect(plan.underRight).toBeNull();
    expect(plan.offsetTo).toBeCloseTo(0.25);
  });

  it("closes a lone 封3 onto the back cover", () => {
    const plan = planTurn(5, at(3), BACK);
    expect(plan.sheetFront).toBeNull();
    expect(surface(plan.sheetBack)).toBe("backCover");
    expect(surface(plan.underLeft)).toBe("insideBackCover");
    expect(plan.underRight).toBeNull();
  });

  it("backward reverses the same sheet", () => {
    const plan = planTurn(6, at(1), at(0));
    expect(plan.direction).toBe(-1);
    expect(surface(plan.sheetFront)).toBe("p1");
    expect(surface(plan.sheetBack)).toBe("p2");
    expect(surface(plan.underLeft)).toBe("insideFrontCover");
    expect(surface(plan.underRight)).toBe("p3");
  });

  it("backward from the first spread closes the front cover", () => {
    const plan = planTurn(6, at(0), FRONT);
    expect(plan.direction).toBe(-1);
    expect(surface(plan.sheetFront)).toBe("cover");
    expect(surface(plan.sheetBack)).toBe("insideFrontCover");
    expect(surface(plan.underRight)).toBe("p1");
    expect(plan.offsetTo).toBeCloseTo(-0.25);
  });

  it("reopening the back cover restores the final spread", () => {
    const plan = planTurn(6, BACK, at(3));
    expect(plan.direction).toBe(-1);
    expect(surface(plan.sheetFront)).toBe("insideBackCover");
    expect(surface(plan.sheetBack)).toBe("backCover");
    expect(surface(plan.underLeft)).toBe("p6");
    expect(plan.offsetFrom).toBeCloseTo(0.25);
    expect(plan.offsetTo).toBe(0);
  });

  it("turns the covers against each other in an empty book", () => {
    const open = planTurn(0, FRONT, at(0));
    expect(surface(open.sheetFront)).toBe("cover");
    expect(surface(open.sheetBack)).toBe("insideFrontCover");
    expect(open.underLeft).toBeNull();
    expect(surface(open.underRight)).toBe("insideBackCover");
    expect(open.offsetFrom).toBeCloseTo(-0.25);
    expect(open.offsetTo).toBe(0);

    const close = planTurn(0, at(0), BACK);
    expect(surface(close.sheetFront)).toBe("insideBackCover");
    expect(surface(close.sheetBack)).toBe("backCover");
    expect(surface(close.underLeft)).toBe("insideFrontCover");
    expect(close.underRight).toBeNull();
    expect(close.offsetFrom).toBe(0);
    expect(close.offsetTo).toBeCloseTo(0.25);
  });

  it("keeps every page visible at some point during the turn", () => {
    const pages = 6;
    for (let start = 0; start < interiorSpreadCount(pages) - 1; start++) {
      const plan = planTurn(pages, at(start), at(start + 1));
      const visible = [
        surface(plan.sheetFront),
        surface(plan.sheetBack),
        surface(plan.underLeft),
        surface(plan.underRight),
      ];
      expect(visible.length).toBe(4);
      expect(new Set(visible).size).toBeGreaterThanOrEqual(3);
    }
  });
});
