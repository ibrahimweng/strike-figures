/* The page's side of opening an iPhone photo: one worker per photo, closed
   as soon as it answers so its memory goes back. */

import type { HeicReply, HeicRequest } from './heic.worker';

export async function openHeif(file: Blob, max: number): Promise<{ blob: Blob; w: number; h: number }> {
  const bytes = await file.arrayBuffer();
  const worker = new Worker(new URL('./heic.worker.ts', import.meta.url), { type: 'module' });
  try {
    const r = await new Promise<HeicReply>((res, rej) => {
      const t = setTimeout(() => rej(new Error('Opening that iPhone photo took too long. Try a smaller one, or export it as JPG.')), 90_000);
      worker.onmessage = (e: MessageEvent<HeicReply>) => {
        clearTimeout(t);
        res(e.data);
      };
      worker.onerror = () => {
        clearTimeout(t);
        rej(new Error("That iPhone photo couldn't be opened in this browser. Try Safari, or export it as JPG."));
      };
      worker.postMessage({ bytes, max } satisfies HeicRequest, [bytes]);
    });
    if ('error' in r) throw new Error(r.error);
    if ('blob' in r) return r;
    /* no OffscreenCanvas in the worker: draw the pixels here */
    const src = document.createElement('canvas');
    src.width = r.w;
    src.height = r.h;
    const data = new Uint8ClampedArray(r.pixels);
    let id: ImageData;
    try {
      id = new ImageData(data, r.w, r.h, { colorSpace: r.colorSpace });
    } catch {
      id = new ImageData(data, r.w, r.h);
    }
    src.getContext('2d')!.putImageData(id, 0, 0);
    const k = Math.min(1, max / Math.max(r.w, r.h));
    let out = src;
    if (k < 1) {
      out = document.createElement('canvas');
      out.width = Math.max(1, Math.round(r.w * k));
      out.height = Math.max(1, Math.round(r.h * k));
      const o = out.getContext('2d')!;
      o.imageSmoothingQuality = 'high';
      o.drawImage(src, 0, 0, out.width, out.height);
    }
    const blob = await new Promise<Blob>((res, rej) =>
      out.toBlob(b => (b ? res(b) : rej(new Error("That iPhone photo couldn't be saved."))), r.alpha ? 'image/png' : 'image/jpeg', 0.92),
    );
    return { blob, w: out.width, h: out.height };
  } finally {
    worker.terminate();
  }
}
