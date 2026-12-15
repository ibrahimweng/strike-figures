/* Getting a picture (or, on a post, a clip) out of a drop or a paste, whichever way it came:
   a file from Finder or AirDrop, a photo dragged out of Photos, a picture
   copied on an iPhone and pasted on the Mac, or one dragged off a web page
   (Drive, Slack, WhatsApp Web). A drop's contents can only be read while
   the drop is happening, so `readDrop` copies what is needed at once and
   `resolveDrop` does the slow part after. */

import { pickPicture, pickVideo } from './pictureFile';

export type Taken = { file: File } | { note: string };

const VIDEO_NOTE = (name: string) => `${name} is a video. Clips go on a post's photo or screenshot; here, use a still picture.`;

/** Where clips are taken (a post's picture), a video counts as something to take. */
export interface TakeOptions {
  clips?: boolean;
}

function filesOf(dt: DataTransfer): File[] {
  const files = [...dt.files];
  if (files.length) return files;
  /* some browsers list a pasted picture only among the items */
  const out: File[] = [];
  for (const it of [...(dt.items ?? [])]) {
    if (it.kind !== 'file') continue;
    const f = it.getAsFile();
    if (f) out.push(f);
  }
  return out;
}

/** Is something being dragged in that could hold a picture? Then the card shows where to drop it. */
export const mayHoldPicture = (dt: DataTransfer | null) => !!dt && [...dt.types].some(t => t === 'Files' || t.startsWith('image/') || t === 'text/uri-list' || t === 'text/html');

export interface Drop {
  files: File[];
  url: string | null;
  hadFiles: boolean;
}

/** Everything a drop carried, read while it still can be. */
export function readDrop(dt: DataTransfer): Drop {
  const files = filesOf(dt);
  let url: string | null = null;
  if (!files.length) {
    const list = dt.getData('text/uri-list') || '';
    url = list.split(/\r?\n/).find(l => /^(https?|data):/i.test(l.trim()))?.trim() ?? null;
    if (!url) {
      const html = dt.getData('text/html') || '';
      url = /<img[^>]+src=["']([^"']+)["']/i.exec(html)?.[1] ?? null;
    }
  }
  return { files, url, hadFiles: [...dt.types].includes('Files') };
}

/** The picture in a drop, or a note saying why there isn't one; null when it held nothing to take. */
export async function resolveDrop(d: Drop, opts: TakeOptions = {}): Promise<Taken | null> {
  const f = pickPicture(d.files);
  if (f) return { file: f };
  const v = pickVideo(d.files);
  if (v) return opts.clips ? { file: v } : { note: VIDEO_NOTE(v.name) };
  if (d.files.length) return { note: `${d.files[0]!.name} isn't a picture. Use a photo (HEIC, JPG, PNG) or a screenshot.` };
  if (d.url) {
    try {
      const r = await fetch(d.url, { mode: 'cors', credentials: 'omit' });
      if (!r.ok) throw new Error(String(r.status));
      const blob = await r.blob();
      const name = decodeURIComponent(d.url.startsWith('data:') ? 'Dropped picture' : (new URL(d.url).pathname.split('/').pop() || 'Dropped picture')).slice(0, 80);
      return { file: new File([blob], name, { type: blob.type }) };
    } catch {
      return { note: "That web page won't hand the picture over. Save it to your computer first, then drop the file here." };
    }
  }
  /* Photos on a Mac sometimes promises a file and never delivers it */
  if (d.hadFiles) return { note: "The photo didn't come through. In Photos, copy it (⌘C) and paste it here (⌘V), or drag it to the desktop first." };
  return null;
}

/** The picture in a paste. Pasting into a text field with text on the clipboard is left to the field. */
export function readPaste(e: ClipboardEvent, opts: TakeOptions = {}): Taken | null {
  const dt = e.clipboardData;
  if (!dt) return null;
  const t = e.target as HTMLElement | null;
  const inField = !!t?.closest?.('input, textarea, [contenteditable=""], [contenteditable=true]');
  if (inField && dt.types.includes('text/plain') && dt.getData('text/plain').trim()) return null;
  const files = filesOf(dt);
  const f = pickPicture(files);
  if (f) return { file: f };
  const v = pickVideo(files);
  return v ? (opts.clips ? { file: v } : { note: VIDEO_NOTE(v.name) }) : null;
}
