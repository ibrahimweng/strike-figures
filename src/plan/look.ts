/* The look an idea from a meeting is suggested with: a design from the
   gallery, the library figure that suits what it says, the ticker on the
   coin, and a line under the headline from the notes. Picked by rules from
   the words, like the rest of the notes (there is no AI in the tool); the
   team changes any of it in the editor. Figures come only from the library
   (the illustration rule in CLAUDE.md). */
import { iconForTicker } from '../coins/shelf';
import { LIBRARY } from '../library';
import { newPost } from '../social/store';
import { TEMPLATES } from '../social/templates';
import type { Post } from '../social/types';
import { type PostShelf, tickers, withoutSaid } from './meeting';

export interface Look {
  /** a gallery design (a template id) */
  template: string;
  /** a library figure, on designs that show one */
  figure?: string;
  /** the ticker on the coin */
  ticker?: string;
  /** the line under the headline */
  sub?: string;
}

/** What a point is about, to the figure that shows it. The first that matches wins. */
const FIGURES: [RegExp, string][] = [
  [/\b(events?|meetups?|conferences?|summit|ama|spaces|podcasts?|webinars?|livestream|panel|community|giveaways?|competitions?|hackathons?|campaigns?)\b/i, 'bubbles'],
  [/\b(partner(s|ed|ship|ships)?|integrat(e|es|ed|ion|ions)|collab(oration)?s?)\b/i, 'network'],
  [/\b(apps?|mobile|ios|android|iphone)\b/i, 'phone'],
  [/\b(volatility|iv|smile|skew)\b/i, 'vol-smile'],
  [/\b(expir(y|ies|ation|ations)|weeklies|dailies|0dte)\b/i, 'expiry'],
  [/(24\/7|\baround the clock\b|\bweekends?\b|\balways open\b|\bevery hour\b|\b168 hours\b|\bovernight\b)/i, 'always-open'],
  [/\b(settle(s|d|ment)?|payouts?)\b/i, 'settlement'],
  [/\b(custody|vault|secur(e|ity)|audit(s|ed)?)\b/i, 'vault'],
  [/\b(wallets?|deposits?|withdraw(s|al|als)?)\b/i, 'wallet'],
  [/\b(global|worldwide|countries|regions?|international|time ?zones?)\b/i, 'globe'],
  [/\b(fast(er)?|speed|latency|instant(ly)?)\b/i, 'latency'],
  [/\b(terminal|screens?|dashboard|interface|redesign(ed)?)\b/i, 'terminal'],
  [/\b(features?|updates?|release[sd]?|ship(s|ped)?|launch(es|ed)?|tools?)\b/i, 'modules'],
  [/\b(markets?|stocks?|equities|assets?)\b/i, 'every-market'],
];
const FIGURE_ELSE = 'rising-blocks';

/** A number worth setting large: 40%, $2M, 10k, 1,200 traders. */
const BIG_NUMBER = /([$€£]\s?\d[\d,.]*\s?(k|m|bn|million|billion)?|\d[\d,.]*\s?(%|x\b|k\b|m\b|bn\b|million\b|billion\b)|\d{1,3}(,\d{3})+|\d{4,})/i;

const figureName = (id: string) => LIBRARY.find(f => f.id === id)?.title ?? id;
const templateOf = (id: string) => TEMPLATES.find(t => t.id === id);

/** The figure for some words. */
export function figureFor(words: string): string {
  return FIGURES.find(([re]) => re.test(words))?.[1] ?? FIGURE_ELSE;
}

/** The line under the headline: what the notes said, past the title and who said it, kept short. */
export function subFor(title: string, said: string): string {
  let s = said.trim();
  /* the notes often start with the title ("DELL options. Ibrahim said …") */
  const lead = s.match(/^(.{2,90}?)[.:]\s+/);
  if (lead && title.toLowerCase().startsWith(lead[1]!.toLowerCase())) s = s.slice(lead[0].length);
  s = withoutSaid(s);
  const t = title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const bare = s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  if (!bare || bare === t || t.startsWith(bare) || bare.length < 12) return '';
  /* one sentence, ending on a full word */
  const first = (s.match(/^.+?[.!?](?=\s|$)/) ?? [s])[0]!.trim();
  if (first.length <= 110) return first;
  const cut = first.slice(0, 109);
  const sp = cut.lastIndexOf(' ');
  return `${(sp > 60 ? cut.slice(0, sp) : cut).replace(/[,;:.\s]+$/, '')}…`;
}

/** The look for an idea: from its shelf (or the shelf the team picked), its words, and a ticker it names. */
export function lookFor(idea: { title: string; said: string; shelf: PostShelf | null }): Look {
  const words = `${idea.title}. ${idea.said}`;
  const sub = subFor(idea.title, idea.said) || undefined;
  switch (idea.shelf) {
    case 'listings': {
      const ticker = tickers(words)[0];
      return ticker ? { template: 'new-token', ticker, sub } : { template: 'token-strike', sub };
    }
    case 'data':
      return BIG_NUMBER.test(idea.title) ? { template: 'campaign-number', sub } : { template: 'poster-wheel', sub };
    case 'words':
      return { template: 'quiet-statement', sub };
    default:
      return { template: 'poster-dots', figure: figureFor(words), sub };
  }
}

/** The headline, with a big number set off the way the Big number design does (*40%*). */
function headlineFor(look: Look, title: string): string {
  if (look.template !== 'campaign-number') return title;
  const m = BIG_NUMBER.exec(title);
  return m ? `${title.slice(0, m.index)}*${m[0].trim()}*${title.slice(m.index + m[0].trimEnd().length)}` : title;
}

/** The post a look makes, with the idea's title as its headline. */
export function postOfLook(look: Look, title: string): Post {
  const t = templateOf(look.template) ?? templateOf('poster-dots')!;
  const base = JSON.parse(JSON.stringify(t.post)) as Partial<Post>;
  const headline = headlineFor(look, title.trim() || 'Untitled');
  const p = newPost({
    ...base,
    size: null,
    headline,
    sub: look.sub ?? '',
    ...(look.figure && base.figure?.kind === 'library' ? { figure: { kind: 'library', id: look.figure } } : {}),
    ...(look.ticker ? { figureIcon: iconForTicker(look.ticker) } : {}),
  });
  /* what goes out with it starts from its words, as a design from the gallery does */
  return { ...p, text: `${title.trim()}${p.sub ? ` ${p.sub}` : ''}` };
}

/** In a few words, for the idea's card: "Coin with DELL", "Drawing: Share bubbles", "Big number". */
export function lookName(look: Look): string {
  const t = templateOf(look.template);
  if (look.ticker) return `${t?.label ?? 'Coin'} with ${look.ticker}`;
  if (look.figure) return `Drawing: ${figureName(look.figure)}`;
  return t?.label ?? 'A design';
}

/** A look as kept on a calendar entry (the server checks it too). */
export function cleanLook(v: unknown): Look | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  if (typeof o.template !== 'string' || !templateOf(o.template)) return null;
  return {
    template: o.template,
    ...(typeof o.figure === 'string' && LIBRARY.some(f => f.id === o.figure) ? { figure: o.figure } : {}),
    ...(typeof o.ticker === 'string' && /^[A-Z0-9]{1,8}$/.test(o.ticker) ? { ticker: o.ticker } : {}),
    ...(typeof o.sub === 'string' && o.sub.trim() ? { sub: o.sub.slice(0, 200) } : {}),
  };
}

/** What to know about a look before using it: sample numbers on a chart, a coin with letters for want of a logo. */
export function lookNote(look: Look): string | null {
  const t = templateOf(look.template);
  if (t?.post.visual === 'chart') return 'The chart shows sample numbers until you put in yours.';
  if (look.ticker && iconForTicker(look.ticker).kind !== 'svg') return `No ${look.ticker} logo on the shelf yet, so the coin shows the letters.`;
  return null;
}
