/* Pictures people add to posts (analytics screenshots, photos), kept in this
   browser's IndexedDB: they are too big for the thread's saved text. A post
   keeps only the picture's id, its size and how it is cropped. Where
   IndexedDB is blocked (some private windows), pictures live for the tab. */

import soilUrl from './samples/soil.jpg?url';
import terminalUrl from './samples/terminal.jpg?url';
import towerUrl from './samples/tower.jpg?url';
import { canReadGif, cancelled, firstPart, gifClip, makeClip, MAX_CLIP, probeClip, stillOf, type Clip, type ClipProbe, type MadeClip } from './clips';
import { openHeif } from './heic';
import { gifTiming, looksLikePicture, looksLikeVideo, sniff, type PictureKind } from './pictureFile';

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
  /** a video or a moving GIF that loops here; the picture itself is its still */
  clip?: Clip;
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
/* clip files are kept apart from pictures: they stay in the browser that took them in */
const clipUid = () => `clip-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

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
/** A post's pickers take clips too. */
export const ACCEPT_CLIPS = `${ACCEPT},video/mp4,video/quicktime,video/webm,.mp4,.m4v,.mov,.webm`;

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

export interface AddOptions {
  /** take videos and moving GIFs as clips (a post's picture); elsewhere a video is refused and a GIF kept still */
  clips?: boolean;
  /** what to say when a video is refused */
  noClip?: string;
  /** a clip longer than a minute: the part to keep, chosen by the person; null cancels */
  pickPart?: (ask: { file: File; name: string; probe: ClipProbe }) => Promise<{ start: number; end: number } | null>;
  signal?: AbortSignal;
}

const shownName = (file: File, fallback: string) => (!file.name || /^image\.(png|tiff?)$/i.test(file.name) ? fallback : file.name);

/** Keep a picture someone chose, dropped or pasted: opened (iPhone HEIC too), cleaned of
 *  its details, scaled down if huge, stored, and described for the post. A video or a moving
 *  GIF becomes a clip where `opts.clips` allows. `onStep` hears about slow steps, to show while they run. */
export async function addImage(file: File, onStep?: (text: string) => void, opts: AddOptions = {}): Promise<PostImage> {
  const name = file.name || 'the picture';
  const kind = sniff(new Uint8Array(await file.slice(0, 64).arrayBuffer()));
  if (kind === 'video' || (kind === 'unknown' && looksLikeVideo(file))) {
    if (!opts.clips) throw new Error(opts.noClip ?? `${name} is a video. Clips go on a post's photo or screenshot; here, use a still picture.`);
    return addClip(file, name, 'video', onStep, opts);
  }
  if (kind === 'gif' && opts.clips && canReadGif()) {
    const timing = gifTiming(new Uint8Array(await file.arrayBuffer()));
    if (timing && timing.frames > 1) return addClip(file, name, 'gif', onStep, opts);
  }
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
  return { id, w, h, name: shownName(file, 'Pasted picture'), zoom: 1, fx: 0.5, fy: 0.5 };
}

/** A video or a moving GIF taken in as a clip: cut (asking which part when it runs past a minute), made into the clip kept here, with its first frame as the picture. */
async function addClip(file: File, name: string, from: 'video' | 'gif', onStep: ((text: string) => void) | undefined, opts: AddOptions): Promise<PostImage> {
  const pct = (k: number) => `${Math.round(k * 100)}%`;
  let made: MadeClip;
  if (from === 'gif') {
    onStep?.(`Preparing the moving GIF ${name}…`);
    made = await gifClip(file, name, k => onStep?.(`Preparing the moving GIF ${name}… ${pct(k)}`), opts.signal);
  } else {
    onStep?.(`Opening the clip ${name}…`);
    const probe = await probeClip(file, name);
    let part = firstPart(probe.first, probe.length);
    if (probe.length > MAX_CLIP + 0.05 && opts.pickPart) {
      const chosen = await opts.pickPart({ file, name, probe });
      if (!chosen) throw cancelled();
      part = chosen;
    }
    onStep?.(`Preparing the clip ${name}…`);
    made = await makeClip(file, name, probe, part, k => onStep?.(`Preparing the clip ${name}… ${pct(k)}`), opts.signal);
  }
  const still = await stillOf(made.blob, 0);
  const file_ = clipUid();
  const id = uid();
  await put(file_, made.blob);
  await put(id, still.blob);
  loaded.set(id, decode(still.blob));
  const clip: Clip = { file: file_, length: made.length, start: 0, end: made.length, sound: made.sound, muted: false, from };
  return { id, w: still.w, h: still.h, name: shownName(file, from === 'gif' ? 'Pasted GIF' : 'Pasted clip'), zoom: 1, fx: 0.5, fy: 0.5, clip };
}

/** A clip's file, if this browser has it. */
export const clipFile = (clip: Pick<Clip, 'file'>) => get(clip.file);

/** A new still for a clip whose loop now starts elsewhere: the picture's id changes, the rest stays. */
export async function restill(im: PostImage): Promise<PostImage> {
  const c = im.clip;
  if (!c) return im;
  const blob = await get(c.file);
  if (!blob) return im;
  const still = await stillOf(blob, c.start);
  const id = uid();
  await put(id, still.blob);
  loaded.set(id, decode(still.blob));
  return { ...im, id, w: still.w, h: still.h };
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
    p = blobOf(id).then(b => {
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

/* ---------- shared with the team (the content calendar) ---------- */

const SHARED_ID = /^img-[a-z0-9]+-[a-z0-9]+$/;
/** Vercel takes up to 4.5 MB in a request */
const MAX_SHARED = 4_400_000;

/** A picture's file: from this browser, or (a teammate's) from the team's store, kept here after. */
export async function blobOf(id: string): Promise<Blob | null> {
  const mine = await get(id);
  if (mine || !SHARED_ID.test(id)) return mine;
  try {
    const r = await fetch(`/api/image?id=${encodeURIComponent(id)}`, { credentials: 'same-origin' });
    if (!r.ok) return null;
    const blob = await r.blob();
    await put(id, blob);
    return blob;
  } catch {
    return null;
  }
}

/** Pictures over what the server takes are saved again as a JPEG, smaller if need be. */
async function fitForUpload(blob: Blob): Promise<Blob> {
  if (blob.size <= MAX_SHARED) return blob;
  const img = await decode(blob);
  for (const [scale, q] of [[1, 0.86], [0.75, 0.82], [0.5, 0.8]] as const) {
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * scale);
    c.height = Math.round(img.naturalHeight * scale);
    const g = c.getContext('2d')!;
    g.fillStyle = '#0C0C0C';
    g.fillRect(0, 0, c.width, c.height);
    g.drawImage(img, 0, 0, c.width, c.height);
    const out = await new Promise<Blob | null>(res => c.toBlob(res, 'image/jpeg', q));
    if (out && out.size <= MAX_SHARED) return out;
  }
  throw new Error('A picture in this design is too big to share. Use a smaller one.');
}

/** Puts a design's pictures in the team's store (those not there yet), so a teammate opening it sees them. */
export async function sharePictures(images: Pick<PostImage, 'id' | 'w' | 'h'>[]): Promise<void> {
  const ids = [...new Set(images.map(i => i.id).filter(id => SHARED_ID.test(id)))];
  if (!ids.length) return;
  const r = await fetch(`/api/image?have=${ids.join(',')}`, { credentials: 'same-origin' });
  if (!r.ok) throw new Error('The team store for pictures is not answering. Try again in a moment.');
  const have = new Set(((await r.json()) as { have: string[] }).have);
  for (const im of images) {
    if (have.has(im.id) || !SHARED_ID.test(im.id)) continue;
    have.add(im.id);
    const blob = await get(im.id);
    /* a picture this browser no longer has can't be shared; the design shows an empty frame for it */
    if (!blob) continue;
    await putShared(im.id, await fitForUpload(blob), im.w, im.h);
  }
}

/** Sends one picture to the team's store. */
export async function putShared(id: string, blob: Blob, w: number, h: number): Promise<void> {
  const up = await fetch('/api/image', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'content-type': blob.type || 'image/jpeg', 'x-strike': 'picture', 'x-image-id': id, 'x-image-w': String(Math.round(w)), 'x-image-h': String(Math.round(h)) },
    body: blob,
  });
  if (!up.ok) throw new Error(up.status === 413 ? 'A picture in this design is too big to share. Use a smaller one.' : 'A picture could not be saved for the team. Try again in a moment.');
}

/** A new id for a picture made here (a calendar thumbnail). */
export const newImageId = uid;
