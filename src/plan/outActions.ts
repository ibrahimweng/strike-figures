/* Getting a post out: copy its words or picture, download its files, open X or LinkedIn with
   the words filled in. Shared by Get it out (the steps) and the live preview. Each says what it did. */

import { copyImage, download, videoSupport } from '../anim/encode';
import { docPng } from '../pro/draw';
import { cardPng, cardVideo, isMoving } from '../social/render';
import type { Network, PlanItem } from './api';
import { designAt, loadDesign, proFor, sizeOn } from './designs';
import { NET_LABEL } from './PlanBits';
import { usePlan } from './store';
import { textToPost } from './words';

const say = (text: string, tone?: 'info' | 'error') => usePlan.getState().say(text, tone);

export const fileBase = (item: PlanItem, n: Network) =>
  `${(item.day ?? 'idea').replace(/-/g, '')}-${(item.title || 'post').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'post'}-${n}`;

export async function copyTextFor(item: PlanItem, n: Network) {
  try {
    await navigator.clipboard.writeText(textToPost(item, n));
    say(`Copied the text for ${NET_LABEL[n]}.`);
  } catch {
    say("Your browser didn't let the text be copied. Select it in the box and copy it.", 'error');
  }
}

/** Call it inside the click: the picture is made there, so the browser allows the copy. */
export function copyImageFor(item: PlanItem, n: Network) {
  const png = loadDesign(item.id).then(d => {
    if (!d) throw new Error('no design');
    /* a card finished in Pro goes out as Pro made it, at its own size */
    const doc = proFor(d.pro, d.t.posts[0]?.id);
    if (doc) return docPng(doc);
    const at = designAt(d.t, sizeOn(d.t, item, n));
    return cardPng(at, at.posts[0]!, 0);
  });
  void copyImage(png).then(ok =>
    say(
      ok ? `Copied the image${(item.meta.posts ?? 1) > 1 ? ' of the first post' : ''}. Paste it into the post on ${NET_LABEL[n]}.` : "Your browser won't copy images. Use Download, then attach the file.",
      ok ? 'info' : 'error',
    ),
  );
}

/** Every card of the post as files for a network: pictures, or videos for cards that move. */
export async function downloadFor(item: PlanItem, n: Network) {
  const d = await loadDesign(item.id);
  if (!d) throw new Error('This post has no design yet.');
  const at = designAt(d.t, sizeOn(d.t, item, n));
  const video = at.posts.some(isMoving) ? await videoSupport(1600, 900) : null;
  for (const [i, p] of at.posts.entries()) {
    const suffix = at.posts.length > 1 ? `-${i + 1}` : '';
    const doc = proFor(d.pro, p.id);
    if (doc) download(await docPng(doc), `${fileBase(item, n)}${suffix}.png`);
    else if (isMoving(p) && video) {
      const v = await cardVideo(at, p, i, {});
      download(v.blob, `${fileBase(item, n)}${suffix}.${v.ext}`);
    } else download(await cardPng(at, p, i), `${fileBase(item, n)}${suffix}.png`);
  }
  say(`Downloaded ${at.posts.length > 1 ? `${at.posts.length} files` : 'the file'} for ${NET_LABEL[n]}. Attach ${at.posts.length > 1 ? 'them' : 'it'} to the post.`);
}

/** X or LinkedIn in a new tab, with the words filled in (a thread opens with its first post; the rest go in as replies). */
export function openOn(item: PlanItem, n: Network) {
  const t = textToPost(item, n);
  const first = n === 'x' && (item.meta.posts ?? 1) > 1 ? t.split(/\n\n\n/)[0]! : t;
  const url = n === 'x' ? `https://x.com/intent/post?text=${encodeURIComponent(first)}` : `https://www.linkedin.com/feed/?shareActive=true&text=${encodeURIComponent(t)}`;
  window.open(url, '_blank', 'noopener');
}
