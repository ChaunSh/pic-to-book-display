/// <reference lib="webworker" />

/**
 * Rendition encoder, off the main thread.
 *
 * Decoding and resizing 5400 x 7670 scans on the UI thread produced 100–200 ms
 * long tasks that visibly stuttered the page turn. Both `createImageBitmap`
 * (decode + resize) and `OffscreenCanvas` (encode) run here instead, so the
 * animation thread only ever receives finished bytes.
 */

interface EncodeJob {
  id: number;
  buffer: ArrayBuffer;
  mime: string;
  width: number;
  height: number;
  quality: number;
}

interface EncodeResult {
  id: number;
  ok: boolean;
  buffer?: ArrayBuffer;
  error?: string;
}

const scope = self as unknown as DedicatedWorkerGlobalScope;

scope.onmessage = async (event: MessageEvent<EncodeJob>) => {
  const { id, buffer, mime, width, height, quality } = event.data;
  try {
    const bitmap = await createImageBitmap(new Blob([buffer], { type: mime }), {
      resizeWidth: width,
      resizeHeight: height,
      resizeQuality: "medium",
    });
    try {
      const canvas = new OffscreenCanvas(width, height);
      const context = canvas.getContext("2d");
      if (!context) throw new Error("no 2d context");
      context.imageSmoothingEnabled = true;
      context.imageSmoothingQuality = "medium";
      context.drawImage(bitmap, 0, 0, width, height);
      const blob = await canvas.convertToBlob({
        type: "image/webp",
        quality,
      });
      const encoded = await blob.arrayBuffer();
      const result: EncodeResult = { id, ok: true, buffer: encoded };
      scope.postMessage(result, [encoded]);
    } finally {
      bitmap.close();
    }
  } catch (error) {
    const result: EncodeResult = { id, ok: false, error: String(error) };
    scope.postMessage(result);
  }
};
