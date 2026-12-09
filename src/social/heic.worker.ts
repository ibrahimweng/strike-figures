/* Opens one HEIC/HEIF photo off the page's thread (see heif.ts), shrinks it
   to the size the tool keeps, and hands back a plain JPEG (or PNG, if it has
   see-through parts). Nothing about where or when it was taken survives. */

import { heifPixels } from './heif';

export interface HeicRequest {
  bytes: ArrayBuffer;
  max: number;
}
export type HeicReply =
  | { blob: Blob; w: number; h: number }
  | { pixels: ArrayBuffer; w: number; h: number; colorSpace: 'display-p3' | 'srgb'; alpha: boolean }
  | { error: string };

const reply = (r: HeicReply, transfer: Transferable[] = []) => (self as unknown as Worker).postMessage(r, transfer);

self.onmessage = async (e: MessageEvent<HeicRequest>) => {
  try {
    const px = await heifPixels(new Uint8Array(e.data.bytes));
    const k = Math.min(1, e.data.max / Math.max(px.w, px.h));
    const w = Math.max(1, Math.round(px.w * k));
    const h = Math.max(1, Math.round(px.h * k));
    if (typeof OffscreenCanvas !== 'undefined') {
      try {
        const src = new OffscreenCanvas(px.w, px.h);
        const sctx = src.getContext('2d');
        if (sctx) {
          let id: ImageData;
          try {
            /* the pixels are P3 on an iPhone: say so, and the canvas turns them into ordinary colours */
            id = new ImageData(px.data, px.w, px.h, { colorSpace: px.colorSpace });
          } catch {
            id = new ImageData(px.data, px.w, px.h);
          }
          sctx.putImageData(id, 0, 0);
          let out = src;
          if (k < 1) {
            out = new OffscreenCanvas(w, h);
            const o = out.getContext('2d')!;
            o.imageSmoothingQuality = 'high';
            o.drawImage(src, 0, 0, w, h);
          }
          const blob = await out.convertToBlob(px.alpha ? { type: 'image/png' } : { type: 'image/jpeg', quality: 0.92 });
          reply({ blob, w, h });
          return;
        }
      } catch {
        /* an older browser: the page finishes the job */
      }
    }
    reply({ pixels: px.data.buffer, w: px.w, h: px.h, colorSpace: px.colorSpace, alpha: px.alpha }, [px.data.buffer]);
  } catch (err) {
    reply({ error: err instanceof Error ? err.message : String(err) });
  }
};
