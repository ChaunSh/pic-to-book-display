import { describe, expect, it } from "vitest";
import {
  buildFilenameIndex,
  chooseResource,
  clearChoice,
  resolveResources,
  resolvedPathMap,
  summarizeLinks,
} from "@/services/resource-linker";
import type { FileInfo } from "@/types/project";

function file(path: string, name = path.split("/").pop()!): FileInfo {
  return { path, name, size: 1, modified: 0 };
}

const index = buildFilenameIndex([
  file("C:/A/image001.jpg"),
  file("C:/B/image001.jpg"),
  file("C:/A/image002.JPG"),
  file("C:/A/sticker001.png"),
]);

describe("filename index", () => {
  it("matches case-insensitively on Windows", () => {
    expect(index.get("image002.jpg")).toEqual(["C:/A/image002.JPG"]);
  });

  it("groups duplicate names", () => {
    expect(index.get("image001.jpg")).toEqual(["C:/A/image001.jpg", "C:/B/image001.jpg"]);
  });
});

describe("resource resolution", () => {
  const links = resolveResources(["image001.jpg", "image002.jpg", "sticker001.png", "nope.png"], index);

  it("links unique matches automatically", () => {
    const unique = links.find((link) => link.fileName === "image002.jpg")!;
    expect(unique.status).toBe("linked");
    expect(unique.chosen).toBe("C:/A/image002.JPG");
  });

  it("marks duplicate names ambiguous and never chooses", () => {
    const ambiguous = links.find((link) => link.fileName === "image001.jpg")!;
    expect(ambiguous.status).toBe("ambiguous");
    expect(ambiguous.chosen).toBeUndefined();
    expect(ambiguous.matches).toHaveLength(2);
  });

  it("marks missing names", () => {
    const missing = links.find((link) => link.fileName === "nope.png")!;
    expect(missing.status).toBe("missing");
    expect(missing.matches).toEqual([]);
  });

  it("de-duplicates required names that only differ by case", () => {
    const list = resolveResources(["a.jpg", "A.JPG"], index);
    expect(list).toHaveLength(1);
  });

  it("blocks the import until every resource is resolved", () => {
    const summary = summarizeLinks(links);
    expect(summary.ready).toBe(false);
    expect(summary.ambiguous).toBe(1);
    expect(summary.missing).toBe(1);
    expect(summary.linked).toBe(2);
  });

  it("resolves an ambiguous resource when the user picks a file", () => {
    const resolved = chooseResource(links, "image001.jpg", "C:/B/image001.jpg");
    expect(resolved.find((link) => link.fileName === "image001.jpg")!.status).toBe("linked");
    expect(resolvedPathMap(resolved).get("image001.jpg")).toBe("C:/B/image001.jpg");
  });

  it("lets the user pick a replacement for a missing file", () => {
    const resolved = chooseResource(links, "nope.png", "D:/Elsewhere/other.png");
    const link = resolved.find((item) => item.fileName === "nope.png")!;
    expect(link.status).toBe("linked");
    expect(link.chosen).toBe("D:/Elsewhere/other.png");
    expect(resolvedPathMap(resolved).get("nope.png")).toBe("D:/Elsewhere/other.png");
  });

  it("can clear a pick and fall back to ambiguous", () => {
    const chosen = chooseResource(links, "image001.jpg", "C:/A/image001.jpg");
    const cleared = clearChoice(chosen, "image001.jpg");
    expect(cleared.find((link) => link.fileName === "image001.jpg")!.status).toBe("ambiguous");
  });

  it("is ready when everything is linked or nothing is required", () => {
    const ready = links.map((link) => ({ ...link, chosen: "C:/x/file", status: "linked" as const }));
    expect(summarizeLinks(ready).ready).toBe(true);
    expect(summarizeLinks([]).ready).toBe(true);
  });
});
