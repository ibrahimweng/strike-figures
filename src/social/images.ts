/* Pictures people add to posts (analytics screenshots, photos), kept in this
   browser's IndexedDB: they are too big for the thread's saved text. A post
   keeps only the picture's id, its size and how it is cropped. Where
   IndexedDB is blocked (some private windows), pictures live for the tab. */

import soilUrl from './samples/soil.jpg?url';
import terminalUrl from './samples/terminal.jpg?url';
import towerUrl from './samples/tower.jpg?url';
import { openHeif } from './heic';
import { looksLikePicture, looksLikeVideo, sniff, type PictureKind } from './pictureFile';

export interface PostImage {
  id: string;
  /** pixels */
  w: number;
  h: number;
  /** file name, shown in the editor */
  name: string;
  /** 1 shows the whole picture; more zooms in */
  zoom: number;
  /** the point that stays in view when zoomed, 0–1 across and down */
  fx: number;
  fy: number;
}

/* Sample pictures from the brand kit (the brand book's terminal poster), so the gallery can show each design finished. Never saved into a post. */
const SAMPLES: Record<string, { url: string; w: number; h: number; name: string; fy: number }> = {
  terminal: { url: terminalUrl, w: 1266, h: 1946, name: 'Sample: the Strike terminal', fy: 0.2 },
  tower: { url: towerUrl, w: 761, h: 1048, name: 'Sample: a tower', fy: 0.5 },
  soil: { url: soilUrl, w: 687, h: 1060, name: 'Sample: hands and soil', fy: 0.5 },
};
export type SampleName = keyof typeof SAMPLES;
/** A sample picture, as a post's picture. */
export const sampleImage = (name: 'terminal' | 'tower' | 'soil'): PostImage => {
  const s = SAMPLES[name]!;
  return { id: `sample:${name}`, w: s.w, h: s.h, name: s.name, zoom: 1, fx: 0.5, fy: s.fy };
};

const DB = 'strike-figures';
const STORE = 'images';
/* the longest side a picture is kept at: sharp on a 1600 px card at 2×, and on a 1080 px post zoomed in 3 times; small enough to store */
const MAX_SIDE = 3200;

const memory = new Map<string, Blob>();
let dbp: Promise<IDBDatabase | null> | null = null;

function db(): Promise<IDBDatabase | null> {
  dbp ??= new Promise(res => {
    try {
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => res(req.result);
      req.onerror = () => res(null);
      req.onblocked = () => res(null);
    } catch {
      res(null);
    }
  });
  return dbp;
}

async function put(id: string, blob: Blob) {
  memory.set(id, blob);
  const d = await db();
  if (!d) return;
  await new Promise<void>(res => {
    try {
      const tx = d.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(blob, id);
      tx.oncomplete = () => res();
      tx.onerror = () => res();
      tx.onabort = () => res();
    } catch {
      res();
    }
  });
}

async function get(id: string): Promise<Blob | null> {
  const hit = memory.get(id);
  if (hit) return hit;
  const d = await db();
  if (!d) return null;
  return new Promise(res => {
    try {
      const req = d.transaction(STORE, 'readonly').objectStore(STORE).get(id);
      req.onsuccess = () => res((req.result as Blob | undefined) ?? null);
      req.onerror = () => res(null);
    } catch {
      res(null);
    }
  });
}

const uid = () => `img-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

function decode(blob: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(blob);
  return new Promise((res, rej) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => res(img);
    img.onerror = () => {
      URL.revokeObjectURL(url);
      rej(new Error("That file isn't a picture this browser can open. Use a photo (HEIC, JPG, PNG) or a screenshot."));
    };
    img.src = url;
  });
}

/** What the file pickers offer. Extensions too: some systems give iPhone photos no type. */
export const ACCEPT = 'image/png,image/jpeg,image/webp,image/gif,image/avif,image/heic,image/heif,.heic,.heif,.avif,.png,.jpg,.jpeg,.webp,.gif';

const toBlob = (c: HTMLCanvasElement, type: string, quality?: number) =>
  new Promise<Blob>((res, rej) => c.toBlob(b => (b ? res(b) : rej(new Error("The picture couldn't be saved."))), type, quality));

/* any see-through pixel? then it stays a PNG */
function hasAlpha(c: HTMLCanvasElement): boolean {
  const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
  for (let i = 3; i < d.length; i += 4) if (d[i]! < 255) return true;
  return false;
}

/** The picture drawn afresh, at most MAX_SIDE long, so nothing from the original file survives
 *  (where it was taken, when, on which phone). Photos come out as JPEG; screenshots and
 *  anything see-through as PNG, so text stays crisp. */
async function redraw(img: HTMLImageElement, kind: PictureKind): Promise<{ blob: Blob; w: number; h: number }> {
  const k = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(img.naturalWidth * k));
  c.height = Math.max(1, Math.round(img.naturalHeight * k));
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, c.width, c.height);
  const alpha = kind !== 'jpeg' && hasAlpha(c);
  const photo = kind === 'jpeg' || kind === 'heic' || kind === 'avif';
  let blob: Blob;
  if (photo && !alpha) blob = await toBlob(c, 'image/jpeg', 0.92);
  else {
    blob = await toBlob(c, 'image/png');
    /* a photo pasted from the clipboard arrives as a huge PNG: a JPEG a third the size means it is a photo */
    if (!alpha && blob.size > 2 * 1024 * 1024) {
      const jpeg = await toBlob(c, 'image/jpeg', 0.92);
      if (jpeg.size < blob.size / 3) blob = jpeg;
    }
  }
  return { blob, w: c.width, h: c.height };
}

/** Keep a picture someone chose, dropped or pasted: opened (iPhone HEIC too), cleaned of
 *  its details, scaled down if huge, stored, and described for the post. `onStep` hears
 *  about slow steps, to show while they run. */
export async function addImage(file: File, onStep?: (text: string) => void): Promise<PostImage> {
  const name = file.name || 'the picture';
  const kind = sniff(new Uint8Array(await file.slice(0, 64).arrayBuffer()));
  if (kind === 'video' || (kind === 'unknown' && looksLikeVideo(file)))
    throw new Error(`${name} is a video. Clips come in the next update; for now, use a photo or a screenshot.`);
  if (kind === 'unknown' && !looksLikePicture(file)) throw new Error(`${name} isn't a picture. Use a photo (HEIC, JPG, PNG) or a screenshot.`);
  let blob: Blob;
  let w: number;
  let h: number;
  if (kind === 'svg') {
    /* drawings stay drawings: sharp at any size, and they carry no camera details */
    const img = await decode(file);
    w = img.naturalWidth;
    h = img.naturalHeight;
    if (!w || !h) throw new Error("That drawing has no size. Save the SVG with a width and height, or use a PNG.");
    blob = file;
  } else {
    /* Safari opens iPhone photos itself; other browsers need the decoder */
    const img = await decode(file).catch(() => null);
    if (img?.naturalWidth && img.naturalHeight) ({ blob, w, h } = await redraw(img, kind));
    else if (kind === 'heic') {
      onStep?.(`Opening the iPhone photo ${name}…`);
      ({ blob, w, h } = await openHeif(file, MAX_SIDE));
    } else if (kind === 'tiff' || kind === 'bmp')
      throw new Error(`${name} is a ${kind.toUpperCase()} file, which this browser can't open. Save it as PNG or JPG.`);
    else throw new Error(`${name} couldn't be opened. Use a photo (HEIC, JPG, PNG) or a screenshot.`);
  }
  const id = uid();
  await put(id, blob);
  loaded.set(id, decode(blob));
  return { id, w, h, name: !file.name || /^image\.(png|tiff?)$/i.test(file.name) ? 'Pasted picture' : file.name, zoom: 1, fx: 0.5, fy: 0.5 };
}

const loaded = new Map<string, Promise<HTMLImageElement>>();

/** A post's picture, ready to draw, or null if it is gone (another browser, or cleared storage). */
export function imageOf(id: string): Promise<HTMLImageElement | null> {
  let p = loaded.get(id);
  if (!p && id.startsWith('sample:')) {
    const s = SAMPLES[id.slice(7)];
    if (!s) return Promise.resolve(null);
    p = new Promise<HTMLImageElement>((res, rej) => {
      const im = new Image();
      im.onload = () => res(im);
      im.onerror = () => rej(new Error('missing'));
      im.src = s.url;
    });
    loaded.set(id, p);
  }
  if (!p) {
    p = get(id).then(b => {
      if (!b) throw new Error('missing');
      return decode(b);
    });
    loaded.set(id, p);
  }
  return p.catch(() => {
    loaded.delete(id);
    return null;
  });
}

/** Where to draw a picture of `w`×`h` px so it covers `box`, zoomed and centered on its focal point. */
export function coverRect(box: { x: number; y: number; w: number; h: number }, im: Pick<PostImage, 'w' | 'h' | 'zoom' | 'fx' | 'fy'>) {
  const k = Math.max(box.w / im.w, box.h / im.h) * Math.max(1, im.zoom);
  const w = im.w * k;
  const h = im.h * k;
  /* the focal point at the box's center, but never past an edge */
  const x = Math.min(box.x, Math.max(box.x + box.w - w, box.x + box.w / 2 - im.fx * w));
  const y = Math.min(box.y, Math.max(box.y + box.h - h, box.y + box.h / 2 - im.fy * h));
  return { x, y, w, h };
}
