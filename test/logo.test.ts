import { describe, expect, it } from 'vitest';
import { cmdsBounds, parsePath } from '../src/engine/decal';
import { importLogo, logoFile, LogoError, parseXml, resetParts, togglePart } from '../src/engine/logo';

/* NVIDIA's mark (Simple Icons, CC0): one path, no background */
const NVIDIA = 'M8.948 8.798v-1.43a6.7 6.7 0 0 1 .424-.018c3.922-.124 6.493 3.374 6.493 3.374s-2.774 3.851-5.75 3.851c-.398 0-.787-.062-1.158-.185v-4.346c1.528.185 1.837.857 2.747 2.385l2.04-1.714s-1.492-1.952-4-1.952a6.016 6.016 0 0 0-.796.035m0-4.735v2.138l.424-.027c5.45-.185 9.01 4.47 9.01 4.47s-4.08 4.964-8.33 4.964c-.37 0-.733-.035-1.095-.097v1.325c.3.035.61.062.91.062 3.957 0 6.82-2.023 9.593-4.408.459.371 2.34 1.263 2.73 1.652-2.633 2.208-8.772 3.984-12.253 3.984-.335 0-.653-.018-.971-.053v1.864H24V4.063zm0 10.326v1.131c-3.657-.654-4.673-4.46-4.673-4.46s1.758-1.944 4.673-2.262v1.237H8.94c-1.528-.186-2.73 1.245-2.73 1.245s.68 2.412 2.739 3.11M2.456 10.9s2.164-3.197 6.5-3.533V6.201C4.153 6.59 0 10.653 0 10.653s2.35 6.802 8.948 7.42v-1.237c-4.84-.6-6.492-5.936-6.492-5.936z';
const nvidiaOn = (bg: string, mark = '#76B900') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${bg}<g transform="translate(76 76) scale(15)"><path fill="${mark}" d="${NVIDIA}"/></g></svg>`;
/* Ethereum's official file: six facets in greys, two of them overlapping by a sliver */
const ETH = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 417"><g>
<polygon fill="#343434" points="127.9611 0 125.1661 9.5 125.1661 285.168 127.9611 287.958 255.9231 212.32"/>
<polygon fill="#8C8C8C" points="127.962 0 0 212.32 127.962 287.959 127.962 154.158"/>
<polygon fill="#3C3C3B" points="127.9611 312.1866 126.3861 314.1066 126.3861 412.3056 127.9611 416.9066 255.9991 236.5866"/>
<polygon fill="#8C8C8C" points="127.962 416.9052 127.962 312.1852 0 236.5852"/>
<polygon fill="#141414" points="127.9611 287.9577 255.9211 212.3207 127.9611 154.1587"/>
<polygon fill="#393939" points="0.0009 212.3208 127.9609 287.9578 127.9609 154.1588"/></g></svg>`;

const extent = (paths: string[]) => cmdsBounds(paths.flatMap(p => parsePath(p)));

describe('logos from SVG files', () => {
  it('reads elements, attributes, entities and style text', () => {
    const el = parseXml('<?xml version="1.0"?><!DOCTYPE svg [<!ENTITY a "#123456">]><svg:svg a="&a;"><style><![CDATA[.x{fill:red}]]></style><svg:path d="M0 0"/></svg:svg>')!;
    expect(el.tag).toBe('svg');
    expect(el.attrs.a).toBe('#123456');
    expect(el.children.map(c => c.tag)).toEqual(['style', 'path']);
    expect(el.children[0]!.text).toContain('.x{fill:red}');
  });

  it('takes away the square a logo sits on, whatever its color, and scales to the logo', () => {
    const bare = importLogo(`<svg viewBox="0 0 24 24"><path d="${NVIDIA}"/></svg>`);
    for (const [bg, mark] of [
      ['<rect width="100%" height="100%" rx="96" fill="#fff"/>', '#76B900'],
      ['<rect width="512" height="512" fill="#000"/>', '#76B900'],
      ['<rect width="512" height="512" style="fill:#76B900"/>', 'white'],
    ]) {
      const logo = importLogo(nvidiaOn(bg!, mark));
      expect(logo.dropped).toBe('square');
      expect(logo.cut.every(c => !c)).toBe(true);
      const b = extent(logo.paths);
      const a = extent(bare.paths);
      /* the same mark, filling the box as it does without the square */
      expect(Math.max(b.maxX - b.minX, b.maxY - b.minY)).toBeCloseTo(Math.max(a.maxX - a.minX, a.maxY - a.minY), 1);
    }
  });

  it('keeps a mark that has no background whole', () => {
    expect(importLogo(`<svg viewBox="0 0 24 24"><path d="${NVIDIA}"/></svg>`).dropped).toBeNull();
  });

  it('paints overlapping shapes on top of each other, never cancelling them (Ethereum)', () => {
    const logo = importLogo(ETH);
    expect(logo.cut.every(c => !c)).toBe(true);
    expect(logo.evenodd.every(e => !e)).toBe(true);
    /* the facets are joined into outlines all turned the same way, so the overlaps add up under the nonzero rule */
    expect(logo.paths.length).toBe(1);
  });

  it('drops a round badge and keeps the symbol on it (CSS classes, inherited fills, packed arc flags)', () => {
    const svg = '<svg viewBox="0 0 32 32"><style>.b{fill:#66F9A1}</style><g fill="none"><circle class="b" cx="16" cy="16" r="16"/><path fill="#FFF" d="M9.925 19.687a.59.59 0 01.415-.17h14.366a.29.29 0 01.207.497l-2.838 2.815a.59.59 0 01-.415.171H7.294a.291.291 0 01-.207-.498z"/></g></svg>';
    const logo = importLogo(svg);
    expect(logo.dropped).toBe('circle');
    expect(logo.paths.length).toBe(1);
    const b = extent(logo.paths);
    expect(b.maxX - b.minX).toBeCloseTo(1, 1);
  });

  it('turns a badge drawn as one shape, the symbol punched out, into the symbol', () => {
    /* a disc with a square hole */
    const logo = importLogo('<svg viewBox="0 0 32 32"><path fill-rule="evenodd" d="M16 0a16 16 0 1 1 0 32a16 16 0 1 1 0-32zM10 10h6v12h-6zM18 10h4v4h-4z"/></svg>');
    expect(logo.dropped).toBe('circle');
    const b = extent(logo.paths);
    /* scaled to the symbol, not the disc */
    expect(b.maxX - b.minX).toBeCloseTo(1, 2);
  });

  it('leaves a ring a ring', () => {
    const logo = importLogo('<svg viewBox="0 0 32 32"><path fill-rule="evenodd" d="M16 0a16 16 0 1 1 0 32a16 16 0 1 1 0-32zM16 6a10 10 0 1 0 0 20a10 10 0 1 0 0-20z"/></svg>');
    expect(logo.dropped).toBeNull();
    expect(logo.evenodd).toEqual([true]);
  });

  it('paints white details over the logo as cut-outs, in the face color', () => {
    const logo = importLogo('<svg viewBox="0 0 40 20"><rect width="30" height="20" fill="#e00"/><rect x="5" y="5" width="10" height="10" fill="#fff"/><rect x="32" y="0" width="8" height="20" fill="#e00"/></svg>');
    expect(logo.dropped).toBeNull();
    expect(logo.cut).toEqual([false, true, false]);
  });

  it('takes away a badge on a square, and keeps the symbol on the badge even in the square’s color', () => {
    const logo = importLogo('<svg viewBox="0 0 100 100"><rect width="100" height="100" fill="#fff"/><circle cx="50" cy="50" r="40" fill="#e11"/><path d="M30 35h40v10H55v25H45V45H30z" fill="#fff"/></svg>');
    expect(logo.dropped).toBe('circle');
    expect(logo.cut).toEqual([false]);
  });

  it('says why a file has no logo to draw', () => {
    expect(() => importLogo('<svg viewBox="0 0 10 10"><path d="M0 0L10 10" fill="none" stroke="#000"/></svg>')).toThrow(/Outline stroke/);
    expect(() => importLogo('<svg viewBox="0 0 10 10"><text>XYZ</text></svg>')).toThrow(/outline the text/);
    expect(() => importLogo('<svg viewBox="0 0 10 10"><image href="a.png"/></svg>')).toThrow(/picture/);
    expect(() => importLogo('not svg')).toThrow(LogoError);
    expect(() => importLogo('<svg viewBox="0 0 32 32"><circle cx="16" cy="16" r="16"/><path d="M8 8L24 24" stroke="#fff" fill="none"/></svg>')).toThrow(/Part of its logo is drawn with lines/);
    expect(() => importLogo(nvidiaOn('<rect width="512" height="512" fill="#76B900"/>'))).toThrow(/same color as the background/);
  });
});

describe('fixing a logo part by part', () => {
  const parts = (svg: string) => importLogo(svg).parts;

  it('keeps every shape of the file as a part, with what it became', () => {
    const p = parts(nvidiaOn('<rect width="512" height="512" fill="#fff"/>'));
    expect(p.map(x => x.role)).toEqual(['off', 'logo']);
    expect(p[0]!.color).toBe('#ffffff');
  });

  it('hides a part, brings it back, and never leaves nothing', () => {
    const red = parts('<svg viewBox="0 0 40 20"><rect width="30" height="20" fill="#e00"/><rect x="5" y="5" width="10" height="10" fill="#fff"/><rect x="32" y="0" width="8" height="20" fill="#e00"/></svg>');
    expect(red.map(x => x.role)).toEqual(['logo', 'hole', 'logo']);
    /* hiding the hole fills it in */
    const noHole = togglePart(red, 1)!;
    expect(noHole.parts.map(x => x.role)).toEqual(['logo', 'off', 'logo']);
    expect(noHole.cut.every(c => !c)).toBe(true);
    /* hiding the bar leaves the block, scaled to fill the face again */
    const noBar = togglePart(red, 2)!;
    expect(noBar.parts[2]!.role).toBe('off');
    const b = cmdsBounds(noBar.paths.flatMap(d => parsePath(d)));
    expect(b.maxX - b.minX).toBeCloseTo(1, 2);
    /* hiding the last part of the logo is refused */
    const solo = importLogo('<svg viewBox="0 0 10 10"><rect width="10" height="10"/></svg>');
    expect(togglePart(solo.parts, 0)).toBeNull();
  });

  it('brings back a background, with the logo cut out of it, and resets', () => {
    const p = parts(nvidiaOn('<rect width="512" height="512" fill="#fff"/>'));
    const square = togglePart(p, 0)!;
    expect(square.parts.map(x => x.role)).toEqual(['logo', 'hole']);
    expect(square.dropped).toBeNull();
    const back = resetParts(square.parts);
    expect(back.parts.map(x => x.role)).toEqual(['off', 'logo']);
    expect(back.parts.every(x => !x.user)).toBe(true);
  });

  it('brings back a badge drawn as one shape, the symbol cut out of it', () => {
    const p = parts('<svg viewBox="0 0 32 32"><path fill-rule="evenodd" d="M16 0a16 16 0 1 1 0 32a16 16 0 1 1 0-32zM10 10h6v12h-6zM18 10h4v4h-4z"/></svg>');
    expect(p.map(x => x.role)).toEqual(['off', 'logo']);
    expect(togglePart(p, 0)!.parts.map(x => x.role)).toEqual(['logo', 'hole']);
  });

  it('writes a one-color file for the shared shelf that reads back the same', () => {
    const red = importLogo('<svg viewBox="0 0 40 20"><rect width="30" height="20" fill="#e00"/><rect x="5" y="5" width="10" height="10" fill="#fff"/><rect x="32" y="0" width="8" height="20" fill="#e00"/></svg>');
    const again = importLogo(logoFile(red, 'Red & co'));
    expect(again.cut).toEqual(red.cut);
    expect(again.paths.length).toBe(red.paths.length);
  });
});
