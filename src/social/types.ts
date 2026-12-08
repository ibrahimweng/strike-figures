/* Posts: what goes into X (the text) and the card that goes with it (words,
   picture, look). Single posts and threads are both lists of posts; a
   thread numbers them. */
import type { LogoPart } from '../engine/logo';
import type { Scene } from '../model/types';
import type { PatternSpec } from '../pattern/spec';
import type { ChartSpec } from './chart';
import type { PostImage } from './images';
import type { CardSize, LogoChoice, PostLayout, Side, Visual, PostGround } from './layout';
import type { Corner, Cross } from './listing';

/** An icon for an illustration's face: a ticker in Geist, a logo (SVG paths), or the Strike mark. */
/** The icon on a coin: a ticker, a logo from an SVG file (its shapes in paint order; `cut` ones are painted in the face's color; `dropped` is the background it sat on, taken away; `parts` are the file's shapes, so a person can hide one or bring one back; `ticker` is the one it stands for), or the Strike mark. */
/** A drawing moved on a card: see Post.figurePlace. */
export interface FigurePlace {
  cx: number;
  cy: number;
  k: number;
}

export type FigureIcon =
  | { kind: 'text'; text: string }
  | { kind: 'svg'; paths: string[]; source: string; cut?: boolean[]; evenodd?: boolean[]; dropped?: 'square' | 'circle' | null; parts?: LogoPart[]; ticker?: string }
  | { kind: 'strike' };

export type FigureRef =
  | { kind: 'library'; id: string }
  /** one of My figures; the copy is kept in case the figure is later deleted */
  | { kind: 'mine'; id: string; name: string; snapshot: Scene };

export interface Post {
  id: string;
  /** what goes into X */
  text: string;
  /** the card's words: *asterisks* highlight */
  headline: string;
  eyebrow: string;
  sub: string;
  /** small technical details in mono capitals, one item per line: top right on a data poster, the row across a product poster */
  details: string;
  /** the kind of picture: an illustration (in a panel or from a corner), a screenshot, a photo, or none */
  visual: Visual;
  figure: FigureRef;
  /** the illustration in lines, or redrawn as halftone dots */
  figureStyle: 'lines' | 'dots';
  /** the icon on an illustration that carries one (the coin): a ticker, a logo file, or the Strike mark; null keeps the drawing's own */
  figureIcon: FigureIcon | null;
  /** where the drawing was moved to, per size: the center of what it draws (fractions of the card's width and height) and its scale against the layout's own (1 = as laid out) */
  figurePlace?: Partial<Record<CardSize, FigurePlace>>;
  /** the screenshot or photo, when the picture is one */
  image: PostImage | null;
  /** the photo under the white card (card layout), screened with quiet dots */
  backdrop: PostImage | null;
  /** the chart, when the picture is one */
  chart: ChartSpec;
  /** a halftone dot pattern behind everything, or none */
  pattern: PatternSpec | null;
  /** the pattern shrinks away behind the words and the logo */
  patternClear: boolean;
  /** the standard layout, or one of the brand book's poster layouts */
  layout: PostLayout;
  animated: boolean;
  /** seconds per loop; null keeps the figure's own */
  duration: number | null;
  side: Side;
  /** the full lockup when it fits (auto), or always the lockup, or the mark alone */
  logo: LogoChoice;
  /** the risk line; null: off (only ads carry it, and the panel's switch adds it) */
  risk: boolean | null;
  /** null follows the list */
  ground: PostGround | null;
  size: CardSize | null;
  /** suggestions this post has been told to ignore */
  dismissed: string[];
  /** a listing: where its cross was moved to, per size (missing: placed for the words) */
  cross?: Partial<Record<CardSize, Cross>>;
  /** a listing: the corner the words keep while the panels are level */
  corner?: Corner;
  /** a listing split into four panels (the default), or plain */
  panels?: boolean;
}

export interface Thread {
  /** 'posts': separate single posts; 'thread': one X thread, numbered */
  kind: 'posts' | 'thread';
  posts: Post[];
  ground: PostGround;
  size: CardSize;
  /** add "1/5" to each post's text */
  numberText: boolean;
  /** show "1/5" on each card */
  numberCards: boolean;
}

/** The poster system (data, quiet and product posters) is always on black. */
export const POSTER_SYSTEM: Post['layout'][] = ['poster', 'quiet', 'product'];
/** the poster system is always black; a profile picture may sit on black, green or white */
export const blackOnly = (p: Post) => (POSTER_SYSTEM.includes(p.layout) || p.layout === 'listing') && p.size !== 'avatar';
export const groundOfPost = (t: Thread, p: Post): PostGround => (blackOnly(p) ? 'dark' : p.ground ?? t.ground);
export const sizeOfPost = (t: Thread, p: Post): CardSize => p.size ?? t.size;
/** single posts stand alone: no numbers */
export const isSingle = (t: Thread) => t.kind === 'posts' || t.posts.length < 2;
export const riskOfPost = (_t: Thread, p: Post, _index: number): boolean => p.risk ?? false;
