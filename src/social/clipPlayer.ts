/* Clips playing in the editor: one hidden <video> per clip file, shared by
   the card that draws it and the trim bar that listens to it, so what is
   seen and what is heard stay together. It plays silently and loops the
   chosen part; the trim bar can turn the sound on while someone listens,
   or hold it on one frame while a handle is dragged. Exports never use
   these: they read the file frame by frame (see clips.ts). */

import type { Clip } from './clips';
import { clipFile } from './images';

export interface Player {
  video: HTMLVideoElement;
  /** false when this browser doesn't have the clip, or can't play it */
  ready: Promise<boolean>;
  /** cards drawing it; it pauses when none are */
  users: number;
  /** held on a frame (a handle being dragged) */
  hold: boolean;
}

const players = new Map<string, Player>();
const KEEP = 6;

/** The player for a clip's file, made on first use. */
export function playerOf(clip: Pick<Clip, 'file'>): Player {
  let p = players.get(clip.file);
  if (p) {
    /* most recently used last, so the oldest goes first */
    players.delete(clip.file);
    players.set(clip.file, p);
    return p;
  }
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.loop = false;
  const ready = clipFile(clip).then(
    blob =>
      new Promise<boolean>(res => {
        if (!blob) return res(false);
        video.addEventListener('loadeddata', () => res(true), { once: true });
        video.addEventListener('error', () => res(false), { once: true });
        video.src = URL.createObjectURL(blob);
      }),
  );
  p = { video, ready, users: 0, hold: false };
  players.set(clip.file, p);
  for (const [file, old] of players) {
    if (players.size <= KEEP) break;
    if (old.users > 0) continue;
    players.delete(file);
    old.video.pause();
    if (old.video.src) URL.revokeObjectURL(old.video.src);
    old.video.removeAttribute('src');
  }
  return p;
}

/** A card starts drawing the clip. Returns the call that stops it. */
export function attachPlayer(p: Player): () => void {
  p.users++;
  let done = false;
  return () => {
    if (done) return;
    done = true;
    p.users = Math.max(0, p.users - 1);
    if (!p.users) {
      p.video.pause();
      p.video.muted = true;
    }
  };
}

/** Called every frame by a card: keeps the video inside the loop and playing. True when there is a frame to draw. */
export function keepLooping(p: Player, c: Pick<Clip, 'start' | 'end'>): boolean {
  const v = p.video;
  if (v.readyState < 2) return false;
  if (p.hold) return true;
  const t = v.currentTime;
  if (t < c.start - 0.15 || t >= c.end - 0.02 || v.ended) {
    v.currentTime = c.start;
  }
  if (v.paused) void v.play().catch(() => undefined);
  return true;
}

/** How far through the loop the clip is, 0–1 (for anything else on the card that moves with it). */
export function loopPhase(p: Player, c: Pick<Clip, 'start' | 'end'>): number {
  const len = Math.max(1e-3, c.end - c.start);
  return Math.min(1, Math.max(0, (p.video.currentTime - c.start) / len));
}

/** Hold on one moment (while a trim handle is dragged), or let it play on. */
export function holdAt(p: Player, t: number | null) {
  if (t === null) {
    p.hold = false;
    return;
  }
  p.hold = true;
  p.video.pause();
  if (Math.abs(p.video.currentTime - t) > 0.01) p.video.currentTime = t;
}

/** Listen to the clip (the person pressed play with sound), from the start of the loop. Must run from a click. */
export function listen(p: Player, c: Pick<Clip, 'start'>, on: boolean) {
  const v = p.video;
  v.muted = !on;
  if (on) {
    v.currentTime = c.start;
    void v.play().catch(() => {
      v.muted = true;
    });
  }
}
