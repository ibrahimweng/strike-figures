/* The workings of the live preview (LivePreview.tsx), kept apart so they can be tested:
   made-up numbers that stay the same for a post, how X and LinkedIn write them,
   the links, @names, #tags and $tickers a feed colours, and how each feed crops a picture. */

import type { Network } from './api';
import { X_LIMIT, xLength } from '../social/text';

/** The same run of numbers in 0..1 every time for the same words. */
export function seeded(seed: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
}

export interface XStats {
  replies: number;
  reposts: number;
  likes: number;
  views: number;
}
export interface LiStats {
  reactions: number;
  comments: number;
  reposts: number;
}

/** Example numbers for the posts of a thread on X: the same for the same post, each reply seen less than the one before. */
export function xStats(seed: string, posts: number): XStats[] {
  const r = seeded(`x:${seed}`);
  const views0 = 4000 + Math.round(r() * 26000);
  return Array.from({ length: Math.max(1, posts) }, (_, i) => {
    const views = Math.round(views0 * 0.55 ** i * (0.85 + r() * 0.3));
    const likes = Math.max(3, Math.round(views * (0.008 + r() * 0.018)));
    return {
      views,
      likes,
      reposts: Math.round(likes * (0.08 + r() * 0.14)),
      replies: Math.round(likes * (0.03 + r() * 0.07)),
    };
  });
}

/** Example numbers for a post on LinkedIn. */
export function liStats(seed: string): LiStats {
  const r = seeded(`li:${seed}`);
  const reactions = 40 + Math.round(r() * 220);
  return { reactions, comments: Math.round(reactions * (0.04 + r() * 0.08)), reposts: Math.round(reactions * (0.02 + r() * 0.05)) };
}

/** As X writes a count under a post: 916, 1.2K, 12K, 1.4M ('' for none). */
export function xCount(n: number): string {
  if (n <= 0) return '';
  if (n < 1000) return String(n);
  const short = (v: number, unit: string) => `${v < 10 ? Math.floor(v * 10) / 10 : Math.floor(v)}${unit}`.replace('.0', '');
  return n < 1e6 ? short(n / 1000, 'K') : short(n / 1e6, 'M');
}

/** As LinkedIn writes a count: 86, 1,204. */
export const liCount = (n: number) => n.toLocaleString('en-US');

/** The parts of a post's words a feed shows in its link colour. */
export type Bit = { text: string; link: boolean };
const TOKEN = /(https?:\/\/[^\s]+|www\.[^\s]+|(?<![\w@])@[A-Za-z0-9_]{1,15}|(?<![\w#])#[\p{L}\p{N}_]*\p{L}[\p{L}\p{N}_]*|(?<![\w$])\$[A-Za-z]{1,6}(?![\w]))/gu;
export function bitsOf(text: string, n: Network): Bit[] {
  const out: Bit[] = [];
  let at = 0;
  for (const m of text.matchAll(TOKEN)) {
    let t = m[0];
    /* a full stop or bracket after a link belongs to the sentence */
    const tail = /^(?:https?:|www\.)/.test(t) ? (t.match(/[.,;:!?)\]'"]+$/)?.[0] ?? '') : '';
    if (tail) t = t.slice(0, -tail.length);
    /* LinkedIn colours links and #tags; X also @names and $tickers */
    const link = n === 'x' || t.startsWith('#') || /^(?:https?:|www\.)/.test(t);
    if (m.index! > at) out.push({ text: text.slice(at, m.index), link: false });
    out.push({ text: /^(?:https?:|www\.)/.test(t) && n === 'x' ? shortLink(t) : t, link });
    at = m.index! + t.length;
  }
  if (at < text.length) out.push({ text: text.slice(at), link: false });
  return out;
}

/** X shows a link without its https:// and www., cut after 23 letters. */
export function shortLink(url: string): string {
  const bare = url.replace(/^https?:\/\//, '').replace(/^www\./, '');
  return bare.length > 23 ? `${bare.slice(0, 22)}…` : bare;
}

/** How a feed fits a single picture: X shows it whole from 2:1 to 3:4 (taller is cut to 3:4),
    LinkedIn from 1.91:1 to 4:5. `cut` says the feed hides part of it. */
export function fitOf(w: number, h: number, n: Network): { ratio: number; cut: boolean } {
  const [wide, tall] = n === 'x' ? [2, 3 / 4] : [1.91, 4 / 5];
  const r = w / h;
  const ratio = Math.min(wide, Math.max(tall, r));
  return { ratio, cut: Math.abs(ratio - r) > 0.01 };
}

/** What's worth knowing before it goes out: too long for X, or a picture the feed cuts. */
export function warningsOf(n: Network, texts: string[], pics: { w: number; h: number }[]): string[] {
  const out: string[] = [];
  if (n === 'x') {
    const long = texts.findIndex(t => xLength(t) > X_LIMIT);
    if (long >= 0)
      out.push(
        `${texts.length > 1 ? `Post ${long + 1} of the thread` : 'The caption'} is ${xLength(texts[long]!)} characters: X takes ${X_LIMIT}, unless the account has Premium.`,
      );
  } else if (texts.some(t => t.length > 3000)) out.push('The caption is over 3,000 characters: LinkedIn takes 3,000.');
  if (pics.length === 1 && fitOf(pics[0]!.w, pics[0]!.h, n).cut) out.push(`${n === 'x' ? 'X' : 'LinkedIn'} crops this picture in the feed; people see all of it when they open it.`);
  return out;
}

/** "Dec 17", as X dates a post in a feed. */
export function xDate(day: string | null): string {
  if (!day) return 'now';
  const [, m, d] = day.split('-').map(Number);
  return `${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][(m ?? 1) - 1]} ${d}`;
}

/** "0:06", as X marks a video's length. */
export const clipLength = (s: number) => `${Math.floor(s / 60)}:${String(Math.max(1, Math.round(s % 60))).padStart(2, '0')}`;
