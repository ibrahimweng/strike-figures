/* Opening a HEIC/HEIF photo (what iPhones save) where the browser can't:
   Chrome, Edge and Firefox. Safari opens them itself and never comes here.
   The decoder is about 2 MB, so it loads only when someone adds such a photo,
   and runs in a worker (heic.worker.ts) so the page never freezes. */

import { heifColourSpace } from './pictureFile';

export interface HeifPixels {
  w: number;
  h: number;
  /** RGBA, 8 bits a channel, already turned the right way up */
  data: Uint8ClampedArray<ArrayBuffer>;
  alpha: boolean;
  colorSpace: 'display-p3' | 'srgb';
}

type Lib = ReturnType<(typeof import('libheif-js/libheif-wasm/libheif-bundle.mjs'))['default']>;
let lib: Lib | null = null;

/** The main picture in a HEIF file, as pixels. Throws a readable message if it can't be opened. */
export async function heifPixels(bytes: Uint8Array): Promise<HeifPixels> {
  lib ??= (await import('libheif-js/libheif-wasm/libheif-bundle.mjs')).default();
  let images: ReturnType<InstanceType<Lib['HeifDecoder']>['decode']> = [];
  try {
    images = new lib.HeifDecoder().decode(bytes);
  } catch {
    images = [];
  }
  try {
    /* a burst or a Live Photo holds several pictures: the one the phone shows first */
    const im = images.find(i => i.is_primary()) ?? images[0];
    if (!im) throw new Error("That iPhone photo couldn't be opened. It may be damaged; try exporting it again.");
    const w = im.get_width();
    const h = im.get_height();
    if (!w || !h) throw new Error("That iPhone photo couldn't be read.");
    const data = new Uint8ClampedArray(w * h * 4);
    await new Promise<void>((res, rej) => im.display({ data, width: w, height: h }, r => (r ? res() : rej(new Error("That iPhone photo couldn't be opened.")))));
    return { w, h, data, alpha: im.has_alpha_channel(), colorSpace: heifColourSpace(bytes) };
  } finally {
    for (const i of images) i.free();
  }
}
