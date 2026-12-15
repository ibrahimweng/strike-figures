/* What a dropped, pasted or chosen file really is. Names and types can't be
   trusted: Windows and some apps give an iPhone photo no type at all, and a
   photo sent through a chat app can arrive named .jpg while still HEIC.
   So the first bytes decide. Nothing here needs a browser, so it is tested
   directly. */

export type PictureKind = 'png' | 'jpeg' | 'gif' | 'webp' | 'avif' | 'heic' | 'svg' | 'bmp' | 'tiff' | 'video' | 'unknown';

const HEIF_BRANDS = new Set(['heic', 'heix', 'heim', 'heis', 'hevc', 'hevx', 'hevm', 'hevs', 'mif1', 'msf1', 'mif2', 'MiHE', 'MiHA', 'MiHB']);
const AVIF_BRANDS = new Set(['avif', 'avis']);
const VIDEO_BRANDS = new Set(['qt  ', 'isom', 'iso2', 'iso4', 'iso5', 'iso6', 'mp41', 'mp42', 'avc1', 'M4V ', 'M4VP', 'dash', '3gp4', '3gp5', '3gp6', '3g2a', 'MSNV', 'f4v ']);

const ascii = (b: Uint8Array, at: number, n: number) => String.fromCharCode(...b.subarray(at, at + n));

/** The kind of picture from a file's first bytes (64 are plenty). */
export function sniff(head: Uint8Array): PictureKind {
  const b = head;
  if (b.length >= 8 && b[0] === 0x89 && ascii(b, 1, 3) === 'PNG') return 'png';
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg';
  if (b.length >= 6 && /^GIF8[79]a$/.test(ascii(b, 0, 6))) return 'gif';
  if (b.length >= 12 && ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 4) === 'WEBP') return 'webp';
  if (b.length >= 2 && ascii(b, 0, 2) === 'BM') return 'bmp';
  if (b.length >= 4 && (ascii(b, 0, 4) === 'II*\0' || ascii(b, 0, 4) === 'MM\0*')) return 'tiff';
  if (b.length >= 12 && ascii(b, 4, 4) === 'ftyp') {
    const size = Math.min(b.length, ((b[0]! << 24) | (b[1]! << 16) | (b[2]! << 8) | b[3]!) >>> 0 || b.length);
    const brands = [ascii(b, 8, 4)];
    for (let at = 16; at + 4 <= size; at += 4) brands.push(ascii(b, at, 4));
    const major = brands[0]!;
    if (AVIF_BRANDS.has(major)) return 'avif';
    if (HEIF_BRANDS.has(major) && major !== 'mif1' && major !== 'msf1' && major !== 'mif2') return 'heic';
    if (major === 'mif1' || major === 'msf1' || major === 'mif2') return brands.some(x => AVIF_BRANDS.has(x)) ? 'avif' : 'heic';
    if (VIDEO_BRANDS.has(major) || brands.some(x => VIDEO_BRANDS.has(x))) return 'video';
    if (brands.some(x => HEIF_BRANDS.has(x))) return 'heic';
    if (brands.some(x => AVIF_BRANDS.has(x))) return 'avif';
    return 'unknown';
  }
  /* an SVG starts with text: an XML prolog, a comment or the tag itself */
  const text = ascii(b, 0, Math.min(b.length, 256)).replace(/^﻿/, '').trimStart();
  if (/^(<\?xml|<!--|<svg|<!DOCTYPE svg)/i.test(text) && (/<svg/i.test(text) || /^<\?xml|^<!--/.test(text))) return 'svg';
  return 'unknown';
}

const PICTURE_NAME = /\.(png|jpe?g|jfif|gif|webp|avif|heic|heif|hif|svg|bmp|tiff?)$/i;
const VIDEO_NAME = /\.(mp4|m4v|mov|qt|webm|3gp)$/i;

/** Could this be a picture, going by its type or name alone? (The bytes decide later.) */
export const looksLikePicture = (f: { type: string; name: string }) => f.type.startsWith('image/') || PICTURE_NAME.test(f.name);
export const looksLikeVideo = (f: { type: string; name: string }) => f.type.startsWith('video/') || VIDEO_NAME.test(f.name);

/** The picture to take from a drop or a paste. When a file is copied in Finder, Chrome
 *  also offers the file's icon as "image.png": the real file wins. */
export function pickPicture<F extends { type: string; name: string }>(files: Iterable<F>): F | null {
  const all = [...files].filter(looksLikePicture);
  return all.find(f => !/^image\.(png|tiff?)$/i.test(f.name)) ?? all[0] ?? null;
}

/** A first video among dropped or pasted files. */
export const pickVideo = <F extends { type: string; name: string }>(files: Iterable<F>): F | null => [...files].find(looksLikeVideo) ?? null;

/** A browser shows a GIF frame of 10 ms or less for 100 ms (old GIFs say 0 and mean "as fast as you can"). */
export const gifDelay = (ms: number) => (ms <= 10 ? 100 : ms);

/** How many frames a GIF holds and how long one pass lasts, in ms, read from its blocks without
 *  decoding a pixel; null when it isn't a GIF. A GIF cut short counts the frames it got to. */
export function gifTiming(b: Uint8Array): { frames: number; ms: number } | null {
  if (b.length < 13 || !/^GIF8[79]a$/.test(ascii(b, 0, 6))) return null;
  const table = (flags: number) => (flags & 0x80 ? 3 * (1 << ((flags & 7) + 1)) : 0);
  /* data sub-blocks: a length byte, that many bytes, until a zero */
  const skip = (at: number) => {
    while (at < b.length) {
      const n = b[at++]!;
      if (n === 0) break;
      at += n;
    }
    return at;
  };
  let at = 13 + table(b[10]!);
  let frames = 0;
  let ms = 0;
  let delay = 0;
  while (at < b.length) {
    const block = b[at++];
    if (block === 0x3b) break;
    if (block === 0x21) {
      const label = b[at++];
      /* the graphic control block carries the next frame's delay, in hundredths of a second */
      if (label === 0xf9 && b[at] === 4 && at + 4 < b.length) delay = (b[at + 2]! | (b[at + 3]! << 8)) * 10;
      at = skip(at);
      continue;
    }
    if (block === 0x2c) {
      if (at + 9 > b.length) break;
      at += 9 + table(b[at + 8]!);
      /* the LZW code size, then the picture's data */
      at = skip(at + 1);
      frames++;
      ms += gifDelay(delay);
      delay = 0;
      continue;
    }
    break;
  }
  return frames ? { frames, ms } : null;
}

/* ---- the colour space of a HEIF photo ----
   iPhones shoot in Display P3. The decoder hands back the numbers as they are,
   so they must be read as P3, or every photo looks a little dull. The file says
   which: an 'nclx' colour box names the primaries (12 is P3), an ICC profile
   names itself. */

function* boxes(b: Uint8Array, from: number, to: number): Generator<{ type: string; start: number; end: number }> {
  let at = from;
  while (at + 8 <= to) {
    let size = ((b[at]! << 24) | (b[at + 1]! << 16) | (b[at + 2]! << 8) | b[at + 3]!) >>> 0;
    const type = ascii(b, at + 4, 4);
    let head = 8;
    if (size === 1) {
      if (at + 16 > to) return;
      const hi = ((b[at + 8]! << 24) | (b[at + 9]! << 16) | (b[at + 10]! << 8) | b[at + 11]!) >>> 0;
      const lo = ((b[at + 12]! << 24) | (b[at + 13]! << 16) | (b[at + 14]! << 8) | b[at + 15]!) >>> 0;
      size = hi * 2 ** 32 + lo;
      head = 16;
    } else if (size === 0) size = to - at;
    if (size < head) return;
    yield { type, start: at + head, end: Math.min(to, at + size) };
    at += size;
  }
}

const utf16 = (s: string) => {
  const out = new Uint8Array(s.length * 2);
  for (let i = 0; i < s.length; i++) out[i * 2 + 1] = s.charCodeAt(i);
  return out;
};
const find = (b: Uint8Array, needle: Uint8Array, from: number, to: number) => {
  outer: for (let i = from; i + needle.length <= to; i++) {
    for (let k = 0; k < needle.length; k++) if (b[i + k] !== needle[k]) continue outer;
    return true;
  }
  return false;
};
const P3_NAMES = ['Display P3', 'P3 D65', 'DCI-P3', 'Display-P3'].flatMap(s => [new TextEncoder().encode(s), utf16(s)]);

/** 'display-p3' when a HEIF file says its pixels are in P3, else 'srgb'. */
export function heifColourSpace(b: Uint8Array): 'display-p3' | 'srgb' {
  for (const top of boxes(b, 0, b.length)) {
    if (top.type !== 'meta') continue;
    /* meta is a full box: 4 bytes of version and flags before its children */
    for (const m of boxes(b, top.start + 4, top.end)) {
      if (m.type !== 'iprp') continue;
      for (const p of boxes(b, m.start, m.end)) {
        if (p.type !== 'ipco') continue;
        for (const c of boxes(b, p.start, p.end)) {
          if (c.type !== 'colr') continue;
          const kind = ascii(b, c.start, 4);
          if (kind === 'nclx') return b[c.start + 4] === 0 && b[c.start + 5] === 12 ? 'display-p3' : 'srgb';
          if (kind === 'prof' || kind === 'rICC') return P3_NAMES.some(n => find(b, n, c.start, c.end)) ? 'display-p3' : 'srgb';
        }
      }
    }
    return 'srgb';
  }
  return 'srgb';
}
