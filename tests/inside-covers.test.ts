import { describe, expect, it } from "vitest";
import { createBook } from "@/features/book-management/book-factory";
import { hydrateBook, buildManifest } from "@/features/project-io/manifest";
import { normalizeBook } from "@/features/project-io/validate";
import { renditionEdgeFor, MAX_RENDITION_EDGE, RENDITION_LADDER } from "@/services/rendition-service";

describe("inside covers (封2 / 封3)", () => {
  it("creates blank inside covers for a new book", () => {
    const book = createBook({ title: "Test" });
    expect(book.insideFrontCover.type).toBe("solid");
    expect(book.insideFrontCover.stickers).toEqual([]);
    expect(book.insideBackCover.type).toBe("solid");
  });

  it("adds blank inside covers when loading a 1.0 project", () => {
    const legacy = {
      id: "book_legacy",
      title: "Old book",
      paperSize: "16K",
      orientation: "portrait",
      defaultFitMode: "contain",
      cover: { type: "solid", backgroundColor: "#FFFFFF", stickers: [] },
      pages: [
        { id: "p1", type: "solid", backgroundColor: "#FFFFFF", stickers: [] },
        { id: "p2", type: "solid", backgroundColor: "#FFFFFF", stickers: [] },
      ],
      backCover: { type: "solid", backgroundColor: "#FFFFFF", stickers: [] },
      createdAt: 1,
      updatedAt: 2,
    };

    const book = normalizeBook(structuredClone(legacy), { id: "book_legacy" });
    expect(book).not.toBeNull();
    expect(book!.pages).toHaveLength(2);
    expect(book!.insideFrontCover.type).toBe("solid");
    expect(book!.insideFrontCover.stickers).toEqual([]);
    expect(book!.insideBackCover.type).toBe("solid");
    // Nothing else may change during the migration.
    expect(book!.title).toBe("Old book");
    expect(book!.paperSize).toBe("16K");
    expect(book!.createdAt).toBe(1);
    expect(book!.updatedAt).toBe(2);
  });

  it("round-trips inside covers through the manifest", () => {
    const book = createBook({ title: "Round trip" });
    book.insideFrontCover = {
      type: "image",
      image: { id: "img_ifc", fileName: "ifc.png", localPath: "C:/pics/ifc.png" },
      stickers: [],
    };
    book.insideBackCover = {
      type: "solid",
      backgroundColor: "#123456",
      stickers: [
        {
          id: "stk_1",
          image: { id: "img_s", fileName: "star.png", localPath: "C:/pics/star.png" },
          x: 0.1,
          y: 0.2,
          width: 0.3,
          height: 0.4,
          zIndex: 0,
        },
      ],
    };

    const { manifest } = buildManifest(book, { embed: false, generator: "test" });
    expect(manifest.book.insideFrontCover?.image?.fileName).toBe("ifc.png");
    expect(manifest.book.insideBackCover?.stickers).toHaveLength(1);

    const restored = hydrateBook(
      manifest,
      (asset) => `D:/restored/${asset.fileName}`,
      "book_copy",
    );
    expect(restored.insideFrontCover.type).toBe("image");
    expect(restored.insideFrontCover.image?.localPath).toBe("D:/restored/ifc.png");
    expect(restored.insideBackCover.backgroundColor).toBe("#123456");
    expect(restored.insideBackCover.stickers[0].x).toBeCloseTo(0.1);
  });

  it("fills blank inside covers for manifests that predate them", () => {
    const legacyManifest = {
      format: "ptbook" as const,
      schemaVersion: 1,
      generator: "1.0.0",
      exportedAt: 1,
      embedded: false,
      book: {
        title: "Legacy",
        paperSize: "A4" as const,
        orientation: "portrait" as const,
        defaultFitMode: "contain" as const,
        createdAt: 1,
        updatedAt: 1,
        cover: { type: "solid" as const, stickers: [] },
        pages: [{ id: "p1", type: "solid" as const, stickers: [] }],
        backCover: { type: "solid" as const, stickers: [] },
      },
    };
    const restored = hydrateBook(legacyManifest, () => undefined, "book_legacy");
    expect(restored.pages).toHaveLength(1);
    expect(restored.insideFrontCover.type).toBe("solid");
    expect(restored.insideBackCover.type).toBe("solid");
  });
});

describe("rendition ladder", () => {
  it("picks the smallest level that covers the rendered pixels", () => {
    expect(renditionEdgeFor(120)).toBe(320);
    expect(renditionEdgeFor(320)).toBe(320);
    expect(renditionEdgeFor(321)).toBe(640);
    expect(renditionEdgeFor(900)).toBe(1024);
    expect(renditionEdgeFor(2000)).toBe(2048);
    expect(renditionEdgeFor(4000)).toBe(4096);
  });

  it("caps at the largest level", () => {
    expect(renditionEdgeFor(12000)).toBe(MAX_RENDITION_EDGE);
    expect(RENDITION_LADDER[RENDITION_LADDER.length - 1]).toBe(MAX_RENDITION_EDGE);
  });

  it("never returns a level below 1", () => {
    expect(renditionEdgeFor(0)).toBe(RENDITION_LADDER[0]);
    expect(renditionEdgeFor(-5)).toBe(RENDITION_LADDER[0]);
  });
});
