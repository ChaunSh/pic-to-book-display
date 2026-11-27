/**
 * Minimal image header reader — width/height without decoding the pixels.
 *
 * Scans are routinely 5000 x 7000 px and 20–45 MB on disk; decoding one just to
 * learn its aspect ratio costs ~160 MB of RAM. Reading the header is a few
 * hundred bytes and lets the rendition service pick a target size first.
 */

export interface ImageDimensions {
  width: number;
  height: number;
  format: "png" | "jpeg" | "webp" | "bmp";
}

function u16be(bytes: Uint8Array, offset: number): number {
  return (bytes[offset] << 8) | bytes[offset + 1];
}

function u32be(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] << 24) | (bytes[offset + 1] << 16) | (bytes[offset + 2] << 8) | bytes[offset + 3]) >>>
    0
  );
}

function u24le(bytes: Uint8Array, offset: number): number {
  return bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16);
}

function u32le(bytes: Uint8Array, offset: number): number {
  return (
    (bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16) | (bytes[offset + 3] << 24)) >>>
    0
  );
}

function readPng(bytes: Uint8Array): ImageDimensions | null {
  if (bytes.length < 24) return null;
  const width = u32be(bytes, 16);
  const height = u32be(bytes, 20);
  return width > 0 && height > 0 ? { width, height, format: "png" } : null;
}

function readJpeg(bytes: Uint8Array): ImageDimensions | null {
  let offset = 2;
  while (offset + 9 < bytes.length) {
    if (bytes[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    let marker = bytes[offset + 1];
    while (marker === 0xff && offset + 2 < bytes.length) {
      offset += 1;
      marker = bytes[offset + 1];
    }
    // SOF0..SOF15 except DHT (C4), JPG (C8) and DAC (CC) carry the frame size.
    if (
      marker >= 0xc0 &&
      marker <= 0xcf &&
      marker !== 0xc4 &&
      marker !== 0xc8 &&
      marker !== 0xcc
    ) {
      const height = u16be(bytes, offset + 5);
      const width = u16be(bytes, offset + 7);
      return width > 0 && height > 0 ? { width, height, format: "jpeg" } : null;
    }
    const length = u16be(bytes, offset + 2);
    if (length < 2) return null;
    offset += 2 + length;
  }
  return null;
}

function readWebp(bytes: Uint8Array): ImageDimensions | null {
  if (bytes.length < 30) return null;
  const chunk = String.fromCharCode(bytes[12], bytes[13], bytes[14], bytes[15]);
  if (chunk === "VP8 ") {
    const width = (bytes[26] | (bytes[27] << 8)) & 0x3fff;
    const height = (bytes[28] | (bytes[29] << 8)) & 0x3fff;
    return width > 0 && height > 0 ? { width, height, format: "webp" } : null;
  }
  if (chunk === "VP8L") {
    const bits = bytes[21] | (bytes[22] << 8) | (bytes[23] << 16) | (bytes[24] << 24);
    const width = (bits & 0x3fff) + 1;
    const height = ((bits >> 14) & 0x3fff) + 1;
    return { width, height, format: "webp" };
  }
  if (chunk === "VP8X") {
    return { width: u24le(bytes, 24) + 1, height: u24le(bytes, 27) + 1, format: "webp" };
  }
  return null;
}

function readBmp(bytes: Uint8Array): ImageDimensions | null {
  if (bytes.length < 26) return null;
  const width = u32le(bytes, 18);
  const height = Math.abs(u32le(bytes, 22) | 0);
  return width > 0 && height > 0 ? { width, height, format: "bmp" } : null;
}

export function imageDimensions(bytes: Uint8Array): ImageDimensions | null {
  if (bytes.length < 16) return null;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return readPng(bytes);
  }
  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return readJpeg(bytes);
  // WEBP: "RIFF"…"WEBP"
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return readWebp(bytes);
  }
  // BMP: "BM"
  if (bytes[0] === 0x42 && bytes[1] === 0x4d) return readBmp(bytes);
  return null;
}

/** Scale factor that fits `width x height` inside `maxEdge` (never upscales). */
export function fitScale(width: number, height: number, maxEdge: number): number {
  const longest = Math.max(width, height);
  if (longest <= 0 || maxEdge <= 0) return 1;
  return Math.min(1, maxEdge / longest);
}
