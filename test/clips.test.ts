import { describe, expect, it } from 'vitest';
import { clipBitrate, clipBox, clipFps, clipTimeAt, clock, firstPart, fitTrim, MAX_CLIP, MIN_CLIP } from '../src/social/clips';
import { gifDelay, gifTiming } from '../src/social/pictureFile';

describe('clip size', () => {
  it('keeps Full HD and smaller as they are', () => {
    expect(clipBox(1920, 1080)).toEqual({ w: 1920, h: 1080 });
    expect(clipBox(1080, 1920)).toEqual({ w: 1080, h: 1920 });
    expect(clipBox(1280, 720)).toEqual({ w: 1280, h: 720 });
  });
  it('shrinks 4K either way up to fit Full HD, keeping its shape', () => {
    expect(clipBox(3840, 2160)).toEqual({ w: 1920, h: 1080 });
    expect(clipBox(2160, 3840)).toEqual({ w: 1080, h: 1920 });
  });
  it('makes both sides even', () => {
    const b = clipBox(1001, 563);
    expect(b.w % 2).toBe(0);
    expect(b.h % 2).toBe(0);
  });
  it('lifts tiny GIFs to at least 16 px', () => {
    const b = clipBox(8, 8);
    expect(Math.min(b.w, b.h)).toBeGreaterThanOrEqual(16);
  });
});

describe('clip frame rate and bitrate', () => {
  it('keeps 24, 25 and 30 fps; halves 60', () => {
    expect(clipFps(24)).toBe(24);
    expect(clipFps(25)).toBe(25);
    expect(clipFps(29.97)).toBeCloseTo(29.97, 2);
    expect(clipFps(60)).toBe(30);
    expect(clipFps(59.94)).toBeCloseTo(29.97, 2);
    expect(clipFps(120)).toBe(30);
    expect(clipFps(0)).toBe(30);
    expect(clipFps(Number.NaN)).toBe(30);
  });
  it('gives about 8 Mbps at Full HD 30 fps, less for smaller clips', () => {
    expect(clipBitrate(1920, 1080, 30)).toBeGreaterThan(7.5e6);
    expect(clipBitrate(1920, 1080, 30)).toBeLessThanOrEqual(10e6);
    expect(clipBitrate(640, 360, 30)).toBeLessThan(clipBitrate(1920, 1080, 30));
    expect(clipBitrate(16, 16, 30)).toBe(8e5);
  });
});

describe('the part that loops', () => {
  it('takes a whole short clip, and the first minute of a long one', () => {
    expect(firstPart(0, 12)).toEqual({ start: 0, end: 12 });
    expect(firstPart(0.5, 200)).toEqual({ start: 0.5, end: 60.5 });
  });
  it('never runs past a minute: dragging one end pushes the other', () => {
    expect(fitTrim(0, 90, 200, 'end')).toEqual({ start: 30, end: 90 });
    expect(fitTrim(10, 80, 200, 'start')).toEqual({ start: 10, end: 70 });
  });
  it('stays inside the clip and at least half a second long', () => {
    expect(fitTrim(-5, 10, 20, 'start')).toEqual({ start: 0, end: 10 });
    expect(fitTrim(5, 30, 20, 'end')).toEqual({ start: 5, end: 20 });
    const r = fitTrim(9.9, 10, 20, 'start');
    expect(r.end - r.start).toBeGreaterThanOrEqual(MIN_CLIP - 1e-9);
    const e = fitTrim(10, 10.1, 20, 'end');
    expect(e.end - e.start).toBeGreaterThanOrEqual(MIN_CLIP - 1e-9);
  });
  it('moves the part whole, keeping its length, without leaving the clip', () => {
    expect(fitTrim(150, 210, 200, 'both')).toEqual({ start: 140, end: 200 });
    expect(fitTrim(-10, 20, 200, 'both')).toEqual({ start: 0, end: 30 });
    expect(fitTrim(0, 120, 200, 'both').end).toBe(MAX_CLIP);
  });
  it('maps frames of the post onto the clip, looping', () => {
    const c = { start: 2, end: 4 };
    expect(clipTimeAt(c, 0, 30)).toBe(2);
    expect(clipTimeAt(c, 30, 30)).toBeCloseTo(3, 6);
    expect(clipTimeAt(c, 60, 30)).toBeCloseTo(2, 6);
    expect(clipTimeAt(c, 59, 30)).toBeLessThan(4);
  });
  it('writes times as minutes and seconds', () => {
    expect(clock(7.46)).toBe('0:07.4');
    expect(clock(62)).toBe('1:02.0');
    expect(clock(62, false)).toBe('1:02');
    expect(clock(3725, false)).toBe('1:02:05');
  });
});

/** A GIF with `delays` (hundredths of a second) for its frames: a 1×1 picture each. */
function gif(delays: number[], loop = true): Uint8Array {
  const b: number[] = [...'GIF89a'].map(c => c.charCodeAt(0));
  b.push(1, 0, 1, 0, 0x80, 0, 0); // 1×1, a 2-colour table
  b.push(0, 0, 0, 255, 255, 255);
  if (loop) b.push(0x21, 0xff, 11, ...[...'NETSCAPE2.0'].map(c => c.charCodeAt(0)), 3, 1, 0, 0, 0);
  for (const d of delays) {
    b.push(0x21, 0xf9, 4, 0, d & 0xff, d >> 8, 0, 0);
    b.push(0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0);
    b.push(2, 2, 0x4c, 0x01, 0);
  }
  b.push(0x3b);
  return new Uint8Array(b);
}

describe('moving GIFs', () => {
  it('counts frames and adds up their delays', () => {
    expect(gifTiming(gif([10, 10, 20]))).toEqual({ frames: 3, ms: 400 });
  });
  it('reads a one-frame GIF as a still', () => {
    expect(gifTiming(gif([0]))?.frames).toBe(1);
  });
  it('shows 0 and 10 ms frames for 100 ms, as browsers do', () => {
    expect(gifDelay(0)).toBe(100);
    expect(gifDelay(10)).toBe(100);
    expect(gifDelay(20)).toBe(20);
    expect(gifTiming(gif([0, 1]))).toEqual({ frames: 2, ms: 200 });
  });
  it('is not fooled by other files, or a GIF cut short', () => {
    expect(gifTiming(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]))).toBeNull();
    const cut = gif([5, 5, 5]).slice(0, 60);
    expect(gifTiming(cut)?.frames ?? 0).toBeLessThanOrEqual(3);
  });
});
