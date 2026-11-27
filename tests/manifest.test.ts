import { describe, expect, it } from "vitest";
import { buildManifest, hydrateBook, parseManifest } from "@/features/project-io/manifest";
import { createBook } from "@/features/book-management/book-factory";
import { collectRequiredAssets } from "@/features/project-io/manifest";
import type { Book, Page } from "@/types/book";

function pageWithImage(name: string, path: string): Page {
  return {
    id: `page_${name}`,
    type: "image",
    image: { id: `img_${name}`, fileName: name, localPath: path },
    backgroundColor: "#FFFFFF",
    fitMode: "contain",
    stickers: [],
  };
}

function sampleBook(): Book {
  const book = createBook({ title: "Sample" });
  book.cover = pageWithImage("cover.jpg", "C:/pics/cover.jpg");
  book.backCover = pageWithImage("back.png", "C:/pics/back.png");
  book.pages = [
    pageWithImage("1.jpg", "C:/pics/1.jpg"),
    {
      id: "page_solid",
      type: "solid",
      backgroundColor: "#223344",
      stickers: [
        {
          id: "stk_1",
          image: { id: "img_stk", fileName: "star.png", localPath: "C:/pics/star.png" },
          x: 0.2,
          y: 0.3,
          width: 0.15,
          height: 0.1,
          zIndex: 0,
        },
      ],
    },
    pageWithImage("1-again.jpg", "C:/pics/1.jpg"),
  ];
  return book;
}

describe("non-embedded manifest", () => {
  it("stores filenames only", () => {
    const { manifest, assets } = buildManifest(sampleBook(), {
      embed: false,
      generator: "test",
    });
    expect(assets).toEqual([]);

    const text = JSON.stringify(manifest);
    expect(text).not.toContain("C:/pics");
    expect(text).not.toContain("localPath");
    expect(text).not.toContain("internalPath");
    expect(text).not.toContain("assets/");

    expect(manifest.book.cover.image).toEqual({ fileName: "cover.jpg" });
    expect(manifest.book.pages[1].stickers[0].image).toEqual({ fileName: "star.png" });
  });

  it("keeps the page order and background colours", () => {
    const { manifest } = buildManifest(sampleBook(), { embed: false, generator: "test" });
    expect(manifest.book.pages).toHaveLength(3);
    expect(manifest.book.pages[1].type).toBe("solid");
    expect(manifest.book.pages[1].backgroundColor).toBe("#223344");
    expect(manifest.embedded).toBe(false);
  });

  it("never leaks absolute paths through nested structures", () => {
    const { manifest } = buildManifest(sampleBook(), { embed: false, generator: "test" });
    const walk = (value: unknown): void => {
      if (typeof value === "string") {
        expect(value.toLowerCase()).not.toMatch(/^[a-z]:[\\/]/);
        return;
      }
      if (Array.isArray(value)) return value.forEach(walk);
      if (value && typeof value === "object") {
        Object.values(value as Record<string, unknown>).forEach(walk);
      }
    };
    walk(manifest);
  });
});

describe("embedded manifest", () => {
  it("maps every image into the archive and de-duplicates identical files", () => {
    const { manifest, assets, unresolved } = buildManifest(sampleBook(), {
      embed: true,
      generator: "test",
    });
    expect(unresolved).toEqual([]);
    // cover, back cover, 1.jpg (used twice), star.png
    expect(assets).toHaveLength(4);
    const internals = assets.map((asset) => asset.internalPath);
    expect(new Set(internals).size).toBe(4);
    expect(internals.every((path) => /^assets\/(pages|stickers)\/asset_\d{3}\.(jpg|png)$/.test(path))).toBe(
      true,
    );
    expect(JSON.stringify(manifest)).not.toContain("C:/pics");
  });

  it("reports images without a local file instead of silently dropping them", () => {
    const book = createBook();
    book.pages = [
      { id: "p", type: "image", image: { id: "i", fileName: "lost.jpg" }, stickers: [] },
    ];
    const { unresolved, manifest } = buildManifest(book, { embed: true, generator: "test" });
    expect(unresolved.map((item) => item.fileName)).toEqual(["lost.jpg"]);
    expect(manifest.embedded).toBe(true);
  });
});

describe("manifest parsing", () => {
  it("round-trips an embedded export", () => {
    const book = sampleBook();
    const { manifest } = buildManifest(book, { embed: true, generator: "test" });
    const parsed = parseManifest(JSON.stringify(manifest));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.manifest.embedded).toBe(true);
    expect(parsed.manifest.book.pages).toHaveLength(3);
  });

  it("rejects files that are not projects", () => {
    expect(parseManifest("{").ok).toBe(false);
    expect(parseManifest(JSON.stringify({ hello: "world" })).ok).toBe(false);
    const result = parseManifest(JSON.stringify({ format: "ptbook", schemaVersion: 99, embedded: false, book: { pages: [] } }));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/newer version/);
  });

  it("rejects embedded manifests whose assets are not mapped", () => {
    const book = createBook();
    book.pages = [{ id: "p", type: "image", image: { id: "i", fileName: "a.jpg" }, stickers: [] }];
    const { manifest } = buildManifest(book, { embed: true, generator: "test" });
    const stripped = JSON.parse(JSON.stringify(manifest));
    delete stripped.book.pages[0].image.internalPath;
    const result = parseManifest(JSON.stringify(stripped));
    expect(result.ok).toBe(false);
  });

  it("lists every required resource once", () => {
    const { manifest } = buildManifest(sampleBook(), { embed: false, generator: "test" });
    const required = collectRequiredAssets(manifest);
    expect(required.map((asset) => asset.fileName).sort()).toEqual([
      "1-again.jpg",
      "1.jpg",
      "back.png",
      "cover.jpg",
      "star.png",
    ]);
  });
});

describe("hydrateBook", () => {
  it("rebuilds a book from a linked manifest and resolves paths", () => {
    const book = sampleBook();
    const { manifest } = buildManifest(book, { embed: false, generator: "test" });
    const restored = hydrateBook(
      manifest,
      (asset) => (asset.fileName === "star.png" ? "D:/linked/star.png" : undefined),
      "book_1",
    );
    expect(restored.id).toBe("book_1");
    expect(restored.pages).toHaveLength(3);
    expect(restored.pages[1].stickers[0].image.localPath).toBe("D:/linked/star.png");
    expect(restored.pages[0].image?.localPath).toBeUndefined();
    expect(restored.paperSize).toBe(book.paperSize);
  });

  it("resolves embedded assets by internal path", () => {
    const book = sampleBook();
    const { manifest, assets } = buildManifest(book, { embed: true, generator: "test" });
    const map = new Map(assets.map((asset, index) => [asset.internalPath, `C:/app/assets/${index}`]));
    const restored = hydrateBook(
      manifest,
      (asset) => (asset.internalPath ? map.get(asset.internalPath) : undefined),
      "book_2",
    );
    const firstPageInternal = manifest.book.pages[0].image?.internalPath;
    expect(restored.pages[0].image?.localPath).toBe(map.get(firstPageInternal!));
    expect(restored.cover.image?.localPath).toBeDefined();
  });

  it("normalizes hostile values", () => {
    const manifest = {
      format: "ptbook",
      schemaVersion: 1,
      generator: "test",
      exportedAt: 0,
      embedded: false,
      book: {
        title: "  ",
        paperSize: "B7",
        orientation: "sideways",
        defaultFitMode: "stretch",
        cover: { type: "image", stickers: [] },
        backCover: { type: "solid", stickers: [] },
        pages: [{ id: "x", type: "solid", backgroundColor: "rgb(0,0,0)", stickers: [] }],
      },
    };
    const parsed = parseManifest(JSON.stringify(manifest));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const restored = hydrateBook(parsed.manifest, () => undefined, "b");
    expect(restored.title).toBe("Imported Book");
    expect(restored.paperSize).toBe("A4");
    expect(restored.orientation).toBe("portrait");
    expect(restored.defaultFitMode).toBe("contain");
    expect(restored.pages[0].backgroundColor).toBe("#FFFFFF");
  });
});
