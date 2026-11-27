import { describe, expect, it } from "vitest";
import { fitScale, imageDimensions } from "@/lib/image-header";

function bytes(...values: number[]): Uint8Array {
  return new Uint8Array(values);
}

function pngHeader(width: number, height: number): Uint8Array {
  const out = new Uint8Array(24);
  out.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  out.set([0x00, 0x00, 0x00, 0x0d], 8); // IHDR length
  out.set([0x49, 0x48, 0x44, 0x52], 12); // "IHDR"
  new DataView(out.buffer).setUint32(16, width);
  new DataView(out.buffer).setUint32(20, height);
  return out;
}

function jpegHeader(width: number, height: number): Uint8Array {
  return bytes(
    0xff, 0xd8, // SOI
    0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, // APP0 (truncated segment)
    0xff, 0xc0, 0x00, 0x11, 0x08, // SOF0 + precision
    height >> 8, height & 0xff,
    width >> 8, width & 0xff,
    0x03, 0x01, 0x11, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01,
  );
}

describe("imageDimensions", () => {
  it("reads PNG dimensions from IHDR", () => {
    expect(imageDimensions(pngHeader(5386, 7670))).toEqual({
      width: 5386,
      height: 7670,
      format: "png",
    });
  });

  it("reads JPEG dimensions from SOF0", () => {
    expect(imageDimensions(jpegHeader(4000, 3000))).toEqual({
      width: 4000,
      height: 3000,
      format: "jpeg",
    });
  });

  it("reads WEBP VP8X canvas size", () => {
    const out = new Uint8Array(30);
    out.set([0x52, 0x49, 0x46, 0x46], 0); // RIFF
    out.set([0x57, 0x45, 0x42, 0x50], 8); // WEBP
    out.set([0x56, 0x50, 0x38, 0x58], 12); // VP8X
    out.set([799 & 0xff, 799 >> 8, 0], 24); // width-1 = 799
    out.set([599 & 0xff, 599 >> 8, 0], 27); // height-1 = 599
    expect(imageDimensions(out)).toEqual({ width: 800, height: 600, format: "webp" });
  });

  it("reads BMP dimensions", () => {
    const out = new Uint8Array(26);
    out.set([0x42, 0x4d], 0);
    new DataView(out.buffer).setInt32(18, 1024, true);
    new DataView(out.buffer).setInt32(22, 768, true);
    expect(imageDimensions(out)).toEqual({ width: 1024, height: 768, format: "bmp" });
  });

  it("returns null for unknown or truncated data", () => {
    expect(imageDimensions(bytes(1, 2, 3))).toBeNull();
    expect(imageDimensions(bytes(...new Array(40).fill(0)))).toBeNull();
  });
});

describe("fitScale", () => {
  it("never upscales", () => {
    expect(fitScale(400, 300, 2048)).toBe(1);
  });

  it("scales the longest edge down to the budget", () => {
    expect(fitScale(7670, 5386, 2048)).toBeCloseTo(2048 / 7670, 6);
    expect(fitScale(100, 100, 0)).toBe(1);
  });
});
