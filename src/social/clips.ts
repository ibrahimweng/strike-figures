/* Clips: MP4 and MOV videos and moving GIFs that loop on a post's picture.

   A clip is taken in once: cut to the part chosen (a minute at most), made
   no bigger than Full HD and no faster than 30 frames a second, its sound
   kept as AAC, and saved here as a fresh MP4 with nothing carried over from
   the original file (where and when it was recorded, on which phone). Its
   first frame is kept as an ordinary picture, so everything that shows a
   still (the card when it isn't moving, PNGs, thumbnails, Pro, the calendar)
   works as it always has.

   Reading and writing video (Mediabunny, over the browser's own WebCodecs)
   loads on first use, so it stays out of the main bundle. The numbers at the
   top need no browser and are tested directly. */

import type { CanvasSink, Input, InputVideoTrack, WrappedCanvas } from 'mediabunny';
import { evenUp, paint, type EncodeOptions, type FrameSource } from '../anim/encode';
import { gifDelay } from './pictureFile';

/** A clip on a post's picture. The picture's own id is its still (the first frame of the loop). */
export interface Clip {
  /** the clip's file in this browser's picture store: an MP4 made here */
  file: string;
  /** seconds in that file */
  length: number;
  /** the part that loops, in seconds of the file */
  start: number;
  end: number;
  /** the file has sound */
  sound: boolean;
  /** the post's video leaves the sound out */
  muted: boolean;
  /** what it came from: GIFs have no sound */
  from: 'video' | 'gif';
}

/** The longest loop a post takes, in seconds. */
export const MAX_CLIP = 60;
/** The shortest part that can be kept. */
export const MIN_CLIP = 0.5;
/** A clip is kept no bigger than this (either way up): sharp on every card, small enough to store. */
const LONG_SIDE = 1920;
const SHORT_SIDE = 1080;
const MAX_FPS = 30;
const INK = '#0C0C0C';

/* ---------- Numbers (pure) ---------- */

/** The size a clip is kept at: its own shape, within Full HD either way up, never enlarged; even sides. */
export function clipBox(w: number, h: number): { w: number; h: number } {
  const long = Math.max(w, h);
  const short = Math.min(w, h);
  const k = Math.min(1, LONG_SIDE / long, SHORT_SIDE / short);
  /* H.264 wants even sides, and some encoders refuse anything under 16 */
  const up = Math.max(1, 16 / Math.max(1, Math.min(w * k, h * k)));
  return { w: evenUp(w * k * up), h: evenUp(h * k * up) };
}

/** Frames a second a clip is kept at: its own, up to 30 (a 60 fps iPhone clip halves). */
export function clipFps(fps: number): number {
  if (!(fps > 0) || !Number.isFinite(fps)) return MAX_FPS;
  if (fps <= MAX_FPS + 0.5) return Math.min(MAX_FPS, Math.round(fps * 1000) / 1000);
  return fps / Math.ceil(fps / MAX_FPS - 0.01);
}

/** Bits a second for a clip kept at w×h: about 8 Mbps at Full HD 30 fps, in proportion to the pixels. */
export function clipBitrate(w: number, h: number, fps: number): number {
  const b = 0.13 * w * h * Math.min(fps, MAX_FPS);
  return Math.round(Math.min(10e6, Math.max(8e5, b)) / 1000) * 1000;
}

/** The part to keep when a clip is first taken: all of it up to a minute, else its first minute. */
export const firstPart = (first: number, length: number) => ({ start: first, end: first + Math.min(length, MAX_CLIP) });

/** A trim kept sensible: inside the clip, at least MIN_CLIP long, at most MAX_CLIP. `moved` is the end that was dragged; the other one gives way. */
export function fitTrim(start: number, end: number, length: number, moved: 'start' | 'end' | 'both' = 'both'): { start: number; end: number } {
  const span = Math.min(Math.max(MIN_CLIP, end - start), MAX_CLIP, length);
  let s = Math.min(Math.max(0, start), length);
  let e = Math.min(Math.max(0, end), length);
  if (moved === 'both') {
    s = Math.min(Math.max(0, s), length - span);
    e = s + span;
  } else if (moved === 'start') {
    s = Math.min(s, e - MIN_CLIP);
    if (s < 0) s = 0;
    if (e - s > MAX_CLIP) e = s + MAX_CLIP;
    if (e - s < MIN_CLIP) e = Math.min(length, s + MIN_CLIP);
  } else {
    e = Math.max(e, s + MIN_CLIP);
    if (e > length) e = length;
    if (e - s > MAX_CLIP) s = e - MAX_CLIP;
    if (e - s < MIN_CLIP) s = Math.max(0, e - MIN_CLIP);
  }
  const r = (x: number) => Math.round(x * 1000) / 1000;
  return { start: r(s), end: r(e) };
}

/** Seconds as "0:07.4" (or "1:02:07" for very long files). */
export function clock(sec: number, tenths = true): string {
  const t = Math.max(0, sec);
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = t % 60;
  const ss = tenths ? (Math.floor(s * 10) / 10).toFixed(1).padStart(4, '0') : String(Math.floor(s)).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

/** Where in the file frame i of a post's loop falls, `fps` frames a second. */
export const clipTimeAt = (c: Pick<Clip, 'start' | 'end'>, i: number, fps: number) => {
  const len = Math.max(1e-3, c.end - c.start);
  return c.start + (((i / fps) % len) + len) % len;
};

/* ---------- Words ---------- */

export const NO_CLIPS = "This browser can't make clips. Use Chrome, Edge or Safari.";
const HEVC_HELP =
  "it's HEVC (the iPhone's High Efficiency format), which this browser can't open. Open it in QuickTime Player, choose File → Export As → 1080p, and add that file. Or use Safari, which opens it.";
export const MISSING_CLIP = "The clip in this post isn't in this browser (it was added on another computer). Download the video where it was added, or add the clip again here.";

/** Cancelled by the person (closing the trim window, or a cancel button). */
export const cancelled = () => new DOMException('Nothing was added.', 'AbortError');
export const isCancel = (e: unknown) => e instanceof DOMException && e.name === 'AbortError';

/* ---------- The media library, loaded on first use ---------- */

type MB = typeof import('mediabunny');
let mbp: Promise<MB> | null = null;
const media = () => (mbp ??= import('mediabunny'));

let aac: Promise<boolean> | null = null;
/** Can this browser write AAC sound? Chrome on a Mac or Windows can itself; elsewhere a small encoder loads. */
export function aacReady(): Promise<boolean> {
  aac ??= (async () => {
    const M = await media();
    if (await M.canEncodeAudio('aac', { numberOfChannels: 2, sampleRate: 48000, bitrate: 160_000 })) return true;
    try {
      const { registerAacEncoder } = await import('@mediabunny/aac-encoder');
      registerAacEncoder();
      return await M.canEncodeAudio('aac', { numberOfChannels: 2, sampleRate: 48000, bitrate: 160_000 });
    } catch {
      return false;
    }
  })();
  return aac;
}

const open = (M: MB, blob: Blob) => new M.Input({ source: new M.BlobSource(blob), formats: M.ALL_FORMATS });

async function canvasBlob(c: HTMLCanvasElement | OffscreenCanvas, type: string, quality?: number): Promise<Blob> {
  if ('convertToBlob' in c) return c.convertToBlob({ type, quality });
  return new Promise((res, rej) => c.toBlob(b => (b ? res(b) : rej(new Error("The frame couldn't be saved."))), type, quality));
}

/* ---------- Taking a clip in ---------- */

/** What a video file holds, read from its header (nothing decoded yet). Times in seconds of the file. */
export interface ClipProbe {
  first: number;
  length: number;
  /** as shown, turned the right way up */
  w: number;
  h: number;
  fps: number;
  sound: boolean;
}

/** Read a video file's header; throws a plain-words error when it can't be used. */
export async function probeClip(file: Blob, name: string): Promise<ClipProbe> {
  const M = await media();
  const input = open(M, file);
  try {
    if (!(await input.canRead().catch(() => false))) throw new Error(`${name} couldn't be read as a video. Use an MP4 or MOV, or a moving GIF.`);
    const v = await input.getPrimaryVideoTrack();
    if (!v) throw new Error(`${name} has only sound in it, no picture.`);
    if (!(await v.canDecode())) {
      const codec = v.codec;
      if (codec === 'hevc') throw new Error(`${name} can't be used here: ${HEVC_HELP}`);
      throw new Error(`${name} is in a video format this browser can't open${codec ? ` (${codec.toUpperCase()})` : ''}. Save it as an MP4 (H.264) and add it again.`);
    }
    const a = await input.getPrimaryAudioTrack();
    const sound = !!a && (await a.canDecode().catch(() => false));
    const tracks = a && sound ? [v, a] : [v];
    const first = Math.max(0, await input.getFirstTimestamp(tracks));
    const end = await input.computeDuration(tracks);
    const stats = await v.computePacketStats(120);
    const length = Math.max(0, end - first);
    if (length < 0.05) throw new Error(`${name} is too short to loop.`);
    return { first, length, w: v.displayWidth, h: v.displayHeight, fps: stats.averagePacketRate, sound };
  } finally {
    input.dispose();
  }
}

export interface MadeClip {
  blob: Blob;
  w: number;
  h: number;
  length: number;
  sound: boolean;
}

/** Make the clip kept here from part of a video file: cut, turned upright, scaled, 30 fps at most, H.264 with AAC sound, no details from the original. */
export async function makeClip(file: Blob, name: string, probe: ClipProbe, part: { start: number; end: number }, onProgress?: (k: number) => void, signal?: AbortSignal): Promise<MadeClip> {
  const M = await media();
  const box = clipBox(probe.w, probe.h);
  const fps = clipFps(probe.fps);
  const bitrate = clipBitrate(box.w, box.h, fps);
  if (!(await M.canEncodeVideo('avc', { width: box.w, height: box.h, bitrate }))) throw new Error(NO_CLIPS);
  const sound = probe.sound && (await aacReady());
  const input = open(M, file);
  const output = new M.Output({ format: new M.Mp4OutputFormat({ fastStart: 'in-memory' }), target: new M.BufferTarget() });
  try {
    const conv = await M.Conversion.init({
      input,
      output,
      tracks: 'primary',
      showWarnings: false,
      /* nothing about where, when or on what it was recorded */
      tags: {},
      trim: { start: part.start, end: part.end },
      video: { width: box.w, height: box.h, fit: 'cover', frameRate: fps, codec: 'avc', bitrate, keyFrameInterval: 1, forceTranscode: true, allowTransformationMetadata: false },
      audio: sound ? { codec: 'aac', bitrate: 160_000 } : { discard: true },
    });
    if (!conv.isValid) throw new Error(`${name} couldn't be turned into a clip here. Save it as an MP4 (H.264) and add it again.`);
    if (onProgress) conv.onProgress = k => onProgress(Math.min(1, Math.max(0, k)));
    const stop = () => void conv.cancel();
    if (signal?.aborted) throw cancelled();
    signal?.addEventListener('abort', stop);
    try {
      await conv.execute();
    } catch (e) {
      if (signal?.aborted || (e instanceof Error && e.name === 'ConversionCanceledError')) throw cancelled();
      throw e;
    } finally {
      signal?.removeEventListener('abort', stop);
    }
    const buffer = output.target.buffer;
    if (!buffer) throw new Error(`${name} came out empty. Try another file.`);
    const blob = new Blob([buffer], { type: 'video/mp4' });
    const hasSound = conv.utilizedTracks.some(t => t.isAudioTrack());
    return { blob, w: box.w, h: box.h, length: await lengthOf(blob, part.end - part.start), sound: hasSound };
  } finally {
    input.dispose();
  }
}

/** A clip file's length in seconds (what was asked for, if it can't be read). */
async function lengthOf(blob: Blob, fallback: number): Promise<number> {
  const M = await media();
  const input = open(M, blob);
  try {
    const first = await input.getFirstTimestamp();
    return Math.max(MIN_CLIP / 2, (await input.computeDuration()) - first);
  } catch {
    return fallback;
  } finally {
    input.dispose();
  }
}

/** Can this browser read a moving GIF frame by frame? (Chrome, Edge, Firefox; not older Safari.) */
export const canReadGif = () => typeof ImageDecoder !== 'undefined';

/** A moving GIF made into a clip: each frame held as long as the GIF says, on black where it is see-through. */
export async function gifClip(file: Blob, name: string, onProgress?: (k: number) => void, signal?: AbortSignal): Promise<MadeClip> {
  const M = await media();
  const dec = new ImageDecoder({ data: await file.arrayBuffer(), type: 'image/gif' });
  try {
    await dec.tracks.ready;
    await dec.completed.catch(() => undefined);
    const n = dec.tracks.selectedTrack?.frameCount ?? 0;
    if (n < 1) throw new Error(`${name} couldn't be read.`);
    const first = (await dec.decode({ frameIndex: 0 })).image;
    const box = clipBox(first.displayWidth, first.displayHeight);
    const bitrate = clipBitrate(box.w, box.h, MAX_FPS);
    if (!(await M.canEncodeVideo('avc', { width: box.w, height: box.h, bitrate }))) {
      first.close();
      throw new Error(NO_CLIPS);
    }
    const canvas = document.createElement('canvas');
    canvas.width = box.w;
    canvas.height = box.h;
    const ctx = canvas.getContext('2d', { alpha: false })!;
    ctx.imageSmoothingQuality = 'high';
    const output = new M.Output({ format: new M.Mp4OutputFormat({ fastStart: 'in-memory' }), target: new M.BufferTarget() });
    const track = new M.CanvasSource(canvas, { codec: 'avc', bitrate, keyFrameInterval: 1 });
    output.addVideoTrack(track);
    await output.start();
    let t = 0;
    try {
      for (let i = 0; i < n && t < MAX_CLIP; i++) {
        if (signal?.aborted) throw cancelled();
        const frame = i === 0 ? first : (await dec.decode({ frameIndex: i })).image;
        const ms = gifDelay(frame.duration == null ? 0 : frame.duration / 1000);
        ctx.fillStyle = INK;
        ctx.fillRect(0, 0, box.w, box.h);
        ctx.drawImage(frame, 0, 0, box.w, box.h);
        frame.close();
        const d = Math.min(ms / 1000, MAX_CLIP - t);
        await track.add(t, d);
        t += d;
        onProgress?.((i + 1) / n);
      }
      track.close();
      await output.finalize();
    } catch (e) {
      await output.cancel().catch(() => undefined);
      throw e;
    }
    const buffer = output.target.buffer;
    if (!buffer) throw new Error(`${name} came out empty.`);
    return { blob: new Blob([buffer], { type: 'video/mp4' }), w: box.w, h: box.h, length: Math.round(t * 1000) / 1000, sound: false };
  } finally {
    dec.close();
  }
}

/** One frame of a clip file as a JPEG, for the picture that stands for it. */
export async function stillOf(blob: Blob, t: number): Promise<{ blob: Blob; w: number; h: number }> {
  const M = await media();
  const input = open(M, blob);
  try {
    const v = await input.getPrimaryVideoTrack();
    if (!v) throw new Error('The clip has no picture.');
    const sink = new M.CanvasSink(v);
    const first = await v.getFirstTimestamp();
    const hit = (await sink.getCanvas(Math.max(first, first + t))) ?? (await sink.getCanvas(first));
    if (!hit) throw new Error("The clip's first frame couldn't be read.");
    const c = hit.canvas;
    return { blob: await canvasBlob(c, 'image/jpeg', 0.9), w: c.width, h: c.height };
  } finally {
    input.dispose();
  }
}

/** A strip of `n` small frames across a clip file, for the trim bar: one JPEG, frames side by side. */
export async function filmstrip(blob: Blob, n: number, height: number): Promise<{ url: string; frameW: number }> {
  const M = await media();
  const input = open(M, blob);
  try {
    const v = await input.getPrimaryVideoTrack();
    if (!v) throw new Error('The clip has no picture.');
    const h = Math.max(8, Math.round(height));
    const w = Math.max(8, Math.round((h * v.displayWidth) / Math.max(1, v.displayHeight)));
    const sink = new M.CanvasSink(v, { width: w, height: h, fit: 'cover' });
    const first = await v.getFirstTimestamp();
    const end = await input.computeDuration([v]);
    const step = (end - first) / n;
    const strip = document.createElement('canvas');
    strip.width = w * n;
    strip.height = h;
    const ctx = strip.getContext('2d')!;
    ctx.fillStyle = INK;
    ctx.fillRect(0, 0, strip.width, h);
    let i = 0;
    for await (const hit of sink.canvasesAtTimestamps(Array.from({ length: n }, (_, k) => first + (k + 0.5) * step))) {
      if (hit) ctx.drawImage(hit.canvas, i * w, 0, w, h);
      i++;
    }
    return { url: URL.createObjectURL(await canvasBlob(strip, 'image/jpeg', 0.8)), frameW: w };
  } finally {
    input.dispose();
  }
}

/* ---------- Reading a clip back, frame by frame (exports) ---------- */

/** A clip file's frames, in order or not: in order they are decoded once each; going back starts again from the key frame before. */
export class ClipReader {
  private it: AsyncGenerator<WrappedCanvas, void, unknown> | null = null;
  private cur: WrappedCanvas | null = null;
  private next: WrappedCanvas | null = null;
  private done = false;

  private constructor(
    private readonly input: Input,
    private readonly sink: CanvasSink,
    private readonly first: number,
  ) {}

  static async open(blob: Blob): Promise<ClipReader> {
    const M = await media();
    const input = open(M, blob);
    const v: InputVideoTrack | null = await input.getPrimaryVideoTrack();
    if (!v) {
      input.dispose();
      throw new Error('The clip has no picture.');
    }
    return new ClipReader(input, new M.CanvasSink(v), await v.getFirstTimestamp());
  }

  /** The frame on screen `t` seconds into the clip. */
  async at(t: number): Promise<HTMLCanvasElement | OffscreenCanvas | null> {
    const at = this.first + Math.max(0, t);
    const eps = 1e-4;
    if (!this.it || !this.cur || at < this.cur.timestamp - eps) {
      await this.it?.return();
      this.it = this.sink.canvases(at);
      this.done = false;
      this.cur = await this.pull();
      this.next = await this.pull();
    }
    while (this.next && this.next.timestamp <= at + eps) {
      this.cur = this.next;
      this.next = await this.pull();
    }
    return this.cur?.canvas ?? null;
  }

  private async pull(): Promise<WrappedCanvas | null> {
    if (this.done || !this.it) return null;
    const r = await this.it.next();
    if (r.done) {
      this.done = true;
      return null;
    }
    return r.value;
  }

  close() {
    void this.it?.return();
    this.it = null;
    this.input.dispose();
  }
}

/** A clip file's sound from `start` to `end` seconds, as AudioBuffers end to end; null when it has none. */
export async function clipSound(blob: Blob, start: number, end: number): Promise<AudioBuffer[] | null> {
  const M = await media();
  const input = open(M, blob);
  try {
    const a = await input.getPrimaryAudioTrack();
    if (!a || !(await a.canDecode())) return null;
    const first = await a.getFirstTimestamp();
    const t0 = first + start;
    const t1 = first + end;
    const out: AudioBuffer[] = [];
    for await (const w of new M.AudioBufferSink(a).buffers(t0, t1)) {
      const b = w.buffer;
      const rate = b.sampleRate;
      /* keep only what falls inside the loop */
      const from = Math.max(0, Math.round((t0 - w.timestamp) * rate));
      const to = Math.min(b.length, Math.round((t1 - w.timestamp) * rate));
      if (to <= from) continue;
      if (from === 0 && to === b.length) {
        out.push(b);
        continue;
      }
      const cut = new AudioBuffer({ length: to - from, numberOfChannels: b.numberOfChannels, sampleRate: rate });
      for (let ch = 0; ch < b.numberOfChannels; ch++) cut.copyToChannel(b.getChannelData(ch).subarray(from, to), ch);
      out.push(cut);
    }
    return out.length ? out : null;
  } finally {
    input.dispose();
  }
}

const NO_MP4 = "This browser can't make MP4 files, so this is a WebM. Chrome, Edge and Safari make MP4.";
const NO_SOUND = "This browser can't add sound to the video, so it's silent. Chrome on a Mac or Windows can.";

/** A moving card with a clip's sound under it: MP4 (H.264 and AAC), or WebM where MP4 can't be made. */
export async function encodeWithSound(
  src: FrameSource,
  sound: { blob: Blob; start: number; end: number } | null,
  opts: EncodeOptions & { bitrate?: number } = {},
): Promise<{ blob: Blob; ext: 'mp4' | 'webm'; note?: string }> {
  const M = await media();
  const { signal, onProgress } = opts;
  const W = evenUp(src.width);
  const H = evenUp(src.height);
  const bitrate = Math.round(opts.bitrate ?? clipBitrate(W, H, src.fps));
  const mp4 = await M.canEncodeVideo('avc', { width: W, height: H, bitrate });
  const vp = mp4 ? null : (await M.canEncodeVideo('vp9', { width: W, height: H, bitrate })) ? 'vp9' : (await M.canEncodeVideo('vp8', { width: W, height: H, bitrate })) ? 'vp8' : null;
  if (!mp4 && !vp) throw new Error("This browser can't make videos. Chrome, Edge and Safari can.");
  const notes: string[] = mp4 ? [] : [NO_MP4];
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d', { alpha: false, willReadFrequently: false })!;
  const output = new M.Output({ format: mp4 ? new M.Mp4OutputFormat({ fastStart: 'in-memory' }) : new M.WebMOutputFormat(), target: new M.BufferTarget() });
  const video = new M.CanvasSource(canvas, { codec: mp4 ? 'avc' : vp!, bitrate, keyFrameInterval: 2 });
  output.addVideoTrack(video, { frameRate: src.fps });
  let buffers: AudioBuffer[] | null = null;
  let audio: InstanceType<MB['AudioBufferSource']> | null = null;
  if (sound) {
    buffers = await clipSound(sound.blob, sound.start, sound.end);
    const can = buffers && (mp4 ? await aacReady() : await M.canEncodeAudio('opus'));
    if (buffers && can) {
      audio = new M.AudioBufferSource({ codec: mp4 ? 'aac' : 'opus', bitrate: 160_000 });
      output.addAudioTrack(audio);
    } else if (buffers) notes.push(NO_SOUND);
  }
  const stop = () => void output.cancel();
  signal?.addEventListener('abort', stop);
  try {
    await output.start();
    /* the sound goes in first: it's quick, and the file is put together in memory either way */
    if (audio && buffers) {
      const length = src.frames / src.fps;
      let placed = 0;
      for (const b of buffers) {
        if (placed >= length) break;
        await audio.add(b);
        placed += b.duration;
      }
      audio.close();
    }
    for (let i = 0; i < src.frames; i++) {
      if (signal?.aborted) throw cancelled();
      await paint(src, i, ctx);
      await video.add(i / src.fps, 1 / src.fps);
      onProgress?.(i + 1, src.frames);
    }
    video.close();
    await output.finalize();
  } catch (e) {
    if (output.state !== 'canceled') await output.cancel().catch(() => undefined);
    if (signal?.aborted) throw new DOMException('The export was cancelled.', 'AbortError');
    throw e;
  } finally {
    signal?.removeEventListener('abort', stop);
  }
  const buffer = output.target.buffer;
  if (!buffer) throw new Error('The video came out empty.');
  return { blob: new Blob([buffer], { type: mp4 ? 'video/mp4' : 'video/webm' }), ext: mp4 ? 'mp4' : 'webm', note: notes.length ? notes.join(' ') : undefined };
}
