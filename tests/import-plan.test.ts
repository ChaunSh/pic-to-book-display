import { describe, expect, it } from "vitest";
import { buildOddEvenPlan, buildSequentialPlan, summarizePlan } from "@/features/image-import/import-plan";
import { naturalCompare, sortFiles, type SortConfig } from "@/features/image-import/sorting";
import type { FileInfo } from "@/types/project";

function file(name: string, modified = 0, folder = "C:/pics"): FileInfo {
  return { path: `${folder}/${name}`, name, size: 1024, modified };
}

const NAME_ASC: SortConfig = { field: "name", direction: "asc" };
const NAME_DESC: SortConfig = { field: "name", direction: "desc" };
const TIME_ASC: SortConfig = { field: "modified", direction: "asc" };
const TIME_DESC: SortConfig = { field: "modified", direction: "desc" };

describe("natural filename sorting", () => {
  it("orders 1 -> 2 -> 10 like a human", () => {
    const input = [file("10.jpg"), file("1.jpg"), file("2.jpg")];
    expect(sortFiles(input, NAME_ASC).map((f) => f.name)).toEqual(["1.jpg", "2.jpg", "10.jpg"]);
  });

  it("reverses for descending", () => {
    const input = [file("1.jpg"), file("10.jpg"), file("2.jpg")];
    expect(sortFiles(input, NAME_DESC).map((f) => f.name)).toEqual(["10.jpg", "2.jpg", "1.jpg"]);
  });

  it("handles zero padding and mixed case", () => {
    const input = [file("IMG_0010.png"), file("img_0002.png"), file("IMG_0001.png")];
    expect(sortFiles(input, NAME_ASC).map((f) => f.name)).toEqual([
      "IMG_0001.png",
      "img_0002.png",
      "IMG_0010.png",
    ]);
  });

  it("is a total order", () => {
    expect(naturalCompare("a.jpg", "a.jpg")).toBe(0);
    expect(naturalCompare("A.jpg", "a.jpg")).toBeLessThan(0);
  });
});

describe("modification time sorting", () => {
  const files = [file("b.jpg", 200), file("a.jpg", 100), file("c.jpg", 300)];

  it("sorts oldest to newest", () => {
    expect(sortFiles(files, TIME_ASC).map((f) => f.name)).toEqual(["a.jpg", "b.jpg", "c.jpg"]);
  });

  it("sorts newest to oldest", () => {
    expect(sortFiles(files, TIME_DESC).map((f) => f.name)).toEqual(["c.jpg", "b.jpg", "a.jpg"]);
  });

  it("breaks ties by natural filename order in both directions", () => {
    const ties = [file("10.jpg", 5), file("2.jpg", 5), file("1.jpg", 5)];
    expect(sortFiles(ties, TIME_ASC).map((f) => f.name)).toEqual(["1.jpg", "2.jpg", "10.jpg"]);
    expect(sortFiles(ties, TIME_DESC).map((f) => f.name)).toEqual(["1.jpg", "2.jpg", "10.jpg"]);
  });

  it("does not mutate the input array", () => {
    const input = [file("b.jpg", 2), file("a.jpg", 1)];
    const copy = [...input];
    sortFiles(input, TIME_ASC);
    expect(input).toEqual(copy);
  });
});

describe("sequential import plan", () => {
  it("numbers pages from 1", () => {
    const plan = buildSequentialPlan([file("3.jpg"), file("1.jpg"), file("2.jpg")], NAME_ASC);
    expect(plan.rows.map((row) => row.pageNumber)).toEqual([1, 2, 3]);
    expect(plan.rows.map((row) => (row.kind === "image" ? row.file.name : "blank"))).toEqual([
      "1.jpg",
      "2.jpg",
      "3.jpg",
    ]);
  });
});

describe("odd/even import plan", () => {
  it("interleaves two equal collections", () => {
    const plan = buildOddEvenPlan(
      [file("o1.jpg"), file("o2.jpg")],
      [file("e1.jpg"), file("e2.jpg")],
      NAME_ASC,
    );
    expect(plan.rows.map((row) => (row.kind === "image" ? row.file.name : "blank"))).toEqual([
      "o1.jpg",
      "e1.jpg",
      "o2.jpg",
      "e2.jpg",
    ]);
  });

  it("sorts each collection independently before merging", () => {
    const plan = buildOddEvenPlan(
      [file("o10.jpg"), file("o2.jpg")],
      [file("e9.jpg"), file("e1.jpg")],
      NAME_ASC,
    );
    expect(plan.rows.map((row) => (row.kind === "image" ? row.file.name : "blank"))).toEqual([
      "o2.jpg",
      "e1.jpg",
      "o10.jpg",
      "e9.jpg",
    ]);
  });

  it("fills missing even pages with explicit blanks", () => {
    const plan = buildOddEvenPlan([file("o1.jpg"), file("o2.jpg"), file("o3.jpg")], [], NAME_ASC);
    expect(plan.rows).toHaveLength(5);
    expect(plan.rows.map((row) => row.kind)).toEqual(["image", "blank", "image", "blank", "image"]);
    expect(plan.warnings.some((warning) => warning.code === "blanks")).toBe(true);
  });

  it("fills missing odd pages with explicit blanks", () => {
    const plan = buildOddEvenPlan([], [file("e1.jpg"), file("e2.jpg")], NAME_ASC);
    expect(plan.rows).toHaveLength(4);
    expect(plan.rows.map((row) => row.kind)).toEqual(["blank", "image", "blank", "image"]);
    expect(plan.rows[0].kind === "blank" && plan.rows[0].reason).toBe("missing-odd");
  });

  it("keeps page parity aligned with collection parity", () => {
    const plan = buildOddEvenPlan([file("a.jpg"), file("b.jpg")], [file("c.jpg")], NAME_ASC);
    for (const row of plan.rows) {
      if (row.kind !== "image") continue;
      const name = row.file.name;
      if (["a.jpg", "b.jpg"].includes(name)) expect(row.pageNumber % 2).toBe(1);
      else expect(row.pageNumber % 2).toBe(0);
    }
  });

  it("summarizes the resulting sequence", () => {
    const plan = buildOddEvenPlan(
      [file("a.jpg"), file("b.jpg")],
      [file("c.jpg"), file("d.jpg"), file("e.jpg")],
      NAME_ASC,
    );
    const summary = summarizePlan(plan);
    expect(summary.images).toBe(5);
    expect(summary.blanks).toBe(1);
    expect(summary.total).toBe(6);
  });
});
