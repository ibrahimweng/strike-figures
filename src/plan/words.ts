/* What goes out with a post on each network: its thread, no text, or a caption.
   Shared by the steps (CalendarPage) and the live preview. */

import type { Network, PlanItem } from './api';
import { wordsOnly } from './setup';

export const isThreadPost = (it: PlanItem) => (it.meta.posts ?? 0) > 1;
export const textOf = (it: PlanItem, n: Network) => (n === 'x' ? it.textX : it.textLi);
/** What goes out with the post on a network: its thread, no text, or a caption (words only always has one). */
export function captionOn(it: PlanItem, n: Network): 'thread' | 'none' | 'text' | null {
  if (n === 'x' && (isThreadPost(it) || it.meta.kind === 'thread')) return 'thread';
  if (wordsOnly(it)) return 'text';
  return it.meta.caption?.[n] ?? null;
}
/** The network's text is settled: its thread, no text, or a caption that isn't empty. */
export const captionSet = (it: PlanItem, n: Network) => {
  const c = captionOn(it, n);
  return c === 'thread' || c === 'none' || (c === 'text' && !!textOf(it, n).trim());
};
/** The words to copy and post on a network ('' for image only). */
export const textToPost = (it: PlanItem, n: Network) => (captionOn(it, n) === 'none' ? '' : textOf(it, n));
/** Finished: a day, its card (or words only), and its text settled for every network. Such a post opens as it looks live. */
export const isFinished = (it: PlanItem) => !!it.day && (it.hasDesign || wordsOnly(it)) && !!it.meta.textOk && it.networks.every(n => captionSet(it, n));
