import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { heifPixels } from '../src/social/heif';
import { heifColourSpace, looksLikePicture, pickPicture, pickVideo, sniff } from '../src/social/pictureFile';

const bytes = (...parts: (string | number[])[]) => new Uint8Array(parts.flatMap(p => (typeof p === 'string' ? [...p].map(c => c.charCodeAt(0)) : p)));
/* an ISO box header: 4 bytes of size, then the type */
const ftyp = (major: string, ...compatible: string[]) => {
  const size = 16 + compatible.length * 4;
  return bytes([0, 0, 0, size], 'ftyp', major, [0, 0, 0, 0], ...compatible);
};
const fixture = (name: string) => new Uint8Array(readFileSync(new URL(`./fixtures/${name}`, import.meta.url)));

describe('what a file really is', () => {
  it('knows the common pictures by their first bytes', () => {
    expect(sniff(bytes([0x89], 'PNG', [13, 10, 26, 10]))).toBe('png');
    expect(sniff(bytes([0xff, 0xd8, 0xff, 0xe1]))).toBe('jpeg');
    expect(sniff(bytes('GIF89a'))).toBe('gif');
    expect(sniff(bytes('RIFF', [0, 0, 0, 0], 'WEBPVP8 '))).toBe('webp');
    expect(sniff(bytes('<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg"/>'))).toBe('svg');
    expect(sniff(bytes('<svg viewBox="0 0 1 1"/>'))).toBe('svg');
  });
  it('tells iPhone photos, AVIF and videos apart, though all start with ftyp', () => {
    expect(sniff(ftyp('heic', 'mif1', 'heic'))).toBe('heic');
    expect(sniff(ftyp('mif1', 'mif1', 'heic'))).toBe('heic');
    expect(sniff(ftyp('heix'))).toBe('heic');
    expect(sniff(ftyp('avif', 'mif1', 'avif'))).toBe('avif');
    expect(sniff(ftyp('mif1', 'avif', 'mif1'))).toBe('avif');
    expect(sniff(ftyp('qt  ', 'qt  '))).toBe('video');
    expect(sniff(ftyp('isom', 'isom', 'avc1', 'mp41'))).toBe('video');
    expect(sniff(ftyp('mp42', 'mp42', 'isom'))).toBe('video');
  });
  it('reads the real test photos as HEIC', () => {
    expect(sniff(fixture('p3.heic').subarray(0, 64))).toBe('heic');
  });
  it("doesn't take text or nothing for a picture", () => {
    expect(sniff(bytes('hello there'))).toBe('unknown');
    expect(sniff(new Uint8Array())).toBe('unknown');
  });
});

describe('picking the picture out of a drop or a paste', () => {
  const f = (name: string, type = '') => ({ name, type });
  it('takes an iPhone photo with no type, going by its name', () => {
    expect(looksLikePicture(f('IMG_0412.HEIC'))).toBe(true);
    expect(looksLikePicture(f('notes.txt'))).toBe(false);
    expect(pickPicture([f('notes.txt'), f('IMG_0412.HEIC')])?.name).toBe('IMG_0412.HEIC');
  });
  it('prefers the copied file to the icon Chrome adds next to it', () => {
    expect(pickPicture([f('image.png', 'image/png'), f('IMG_0412.HEIC', 'image/heic')])?.name).toBe('IMG_0412.HEIC');
    expect(pickPicture([f('image.png', 'image/png')])?.name).toBe('image.png');
  });
  it('notices a video, to say clips come later', () => {
    expect(pickPicture([f('IMG_0413.MOV', 'video/quicktime')])).toBeNull();
    expect(pickVideo([f('IMG_0413.MOV')])?.name).toBe('IMG_0413.MOV');
  });
});

describe('iPhone photos', () => {
  it('knows an iPhone photo is in P3 colours, and an ordinary one is not', () => {
    expect(heifColourSpace(fixture('p3.heic'))).toBe('display-p3');
    expect(heifColourSpace(fixture('srgb.heic'))).toBe('srgb');
    expect(heifColourSpace(new Uint8Array(10))).toBe('srgb');
  });
  it('opens a HEIC photo the right size, with its colours', async () => {
    const px = await heifPixels(fixture('p3.heic'));
    expect([px.w, px.h]).toEqual([64, 48]);
    expect(px.data.length).toBe(64 * 48 * 4);
    expect(px.colorSpace).toBe('display-p3');
    expect(px.alpha).toBe(false);
    /* top left is green, bottom right is red, as drawn (allowing for compression) */
    const at = (x: number, y: number) => [...px.data.subarray((y * 64 + x) * 4, (y * 64 + x) * 4 + 3)];
    const [r1, g1] = at(8, 8);
    const [r2, g2] = at(56, 40);
    expect(g1!).toBeGreaterThan(140);
    expect(r1!).toBeLessThan(60);
    expect(r2!).toBeGreaterThan(160);
    expect(g2!).toBeLessThan(80);
  });
  it("says so plainly when a file isn't a photo it can open", async () => {
    await expect(heifPixels(new Uint8Array([0, 0, 0, 16, 102, 116, 121, 112, 104, 101, 105, 99, 0, 0, 0, 0]))).rejects.toThrow(/couldn't be opened/);
  });
});
