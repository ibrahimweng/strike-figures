import { describe, expect, it } from 'vitest';
import { cleanChanges } from '../server/plan';
import { onMove, picturesOfDoc, proFor, proOf } from '../src/plan/designs';
import { blankDoc } from '../src/pro/fromPost';
import type { ProDoc } from '../src/pro/model';
import { usePro } from '../src/pro/store';
import { useRemind } from '../src/plan/remind';

const doc = (id: string, postId: string | null): ProDoc => ({ ...blankDoc('portrait', 'dark'), id, from: postId ? { postId } : null });

describe('one flow while a calendar post is designed', () => {
  it('keeps the post across every page that changes its design', () => {
    for (const m of ['thread', 'patterns', 'figures', 'pro'] as const) expect(onMove(m, 'posts')).toBe('keep');
    /* one more post for a thread, or picking its design: still the same post */
    expect(onMove('gallery', 'thread')).toBe('keep');
    expect(onMove('gallery', 'plan')).toBe('keep');
  });

  it('sends the gallery back to picking, the calendar back to the steps, and anything else ends it', () => {
    expect(onMove('gallery', 'posts')).toBe('pick');
    expect(onMove('calendar', 'posts')).toBe('steps');
    expect(onMove('skill', 'posts')).toBe('end');
    expect(onMove('team', 'posts')).toBe('end');
  });
});

describe('Pro designs of a calendar post', () => {
  it('swaps in the post’s designs and gives your own back untouched', () => {
    const mine = doc('mine', 'p-own');
    usePro.setState({ docs: [mine], current: 'mine', kept: null });
    const theirs = doc('plan-1', 'p-plan');
    usePro.getState().holdPlan([theirs]);
    expect(usePro.getState().docs.map(d => d.id)).toEqual(['plan-1']);
    expect(usePro.getState().current).toBe('plan-1');
    expect(usePro.getState().kept?.docs.map(d => d.id)).toEqual(['mine']);
    /* a card opened in Pro during the flow joins the post's designs, not yours */
    usePro.getState().add(doc('plan-2', 'p-plan-2'));
    expect(usePro.getState().kept?.docs.map(d => d.id)).toEqual(['mine']);
    usePro.getState().releasePlan();
    expect(usePro.getState().docs.map(d => d.id)).toEqual(['mine']);
    expect(usePro.getState().current).toBe('mine');
    expect(usePro.getState().kept).toBeNull();
  });

  it('keeps your own last change before a post’s designs open', () => {
    const box = new Map<string, string>();
    const was = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => void box.set(k, v), removeItem: (k: string) => void box.delete(k) },
    });
    try {
      usePro.setState({ docs: [], current: null, kept: null });
      /* a change to your own design, still waiting the moment before it's kept */
      usePro.getState().add(doc('mine-2', 'p-own-2'));
      expect(box.get('strike-figures:pro')).toBeUndefined();
      usePro.getState().holdPlan([doc('plan-3', 'p-plan-3')]);
      expect(JSON.parse(box.get('strike-figures:pro')!).docs.map((d: ProDoc) => d.id)).toEqual(['mine-2']);
      usePro.getState().releasePlan();
    } finally {
      if (was) Object.defineProperty(globalThis, 'localStorage', was);
      else delete (globalThis as { localStorage?: unknown }).localStorage;
    }
  });

  it('reads the Pro designs kept with a design, and finds a card’s', () => {
    const a = doc('a', 'card-1');
    const raw = { kind: 'posts', posts: [{}], pro: [a, { nope: true }, 'x'] } as never;
    expect(proOf(raw).map(d => d.id)).toEqual(['a']);
    expect(proOf(null)).toEqual([]);
    expect(proFor([a], 'card-1')?.id).toBe('a');
    expect(proFor([a], 'card-2')).toBeNull();
  });

  it('lists the pictures a Pro design needs shared with the team', () => {
    const d = doc('d', 'c');
    const pic = { id: 'img-1', name: 'a.jpg', w: 800, h: 600 } as never;
    d.layers = [
      { ...d.layers[0]!, id: 'r', kind: 'raster', imageId: 'img-2', w: 100, h: 50 } as never,
      { ...d.layers[0]!, id: 'i', kind: 'image', image: pic, radius: 0, border: null } as never,
    ];
    expect(picturesOfDoc(d).map(p => p.id)).toEqual(['img-2', 'img-1']);
  });

  it('keeps the post’s “finished in Pro” mark on the server only when it’s true', () => {
    expect(cleanChanges({ meta: { pro: true } }).changes.meta?.pro).toBe(true);
    expect(cleanChanges({ meta: { pro: 'yes' } }).changes.meta?.pro).toBeUndefined();
  });
});

describe('the first-time reminders window', () => {
  it('remembers it was asked today, so Later lasts past a reload', () => {
    const box = new Map<string, string>();
    const was = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => void box.set(k, v), removeItem: (k: string) => void box.delete(k) },
    });
    try {
      useRemind.getState().openPrefs('first');
      expect(box.get('strike-figures:remind-asked')).toBe(new Date().toDateString());
      expect(useRemind.getState().askedFirst).toBe(true);
      /* the bell's settings don't count as the first-time ask */
      box.clear();
      useRemind.getState().openPrefs('settings');
      expect(box.size).toBe(0);
    } finally {
      useRemind.setState({ open: null });
      if (was) Object.defineProperty(globalThis, 'localStorage', was);
      else delete (globalThis as { localStorage?: unknown }).localStorage;
    }
  });
});
