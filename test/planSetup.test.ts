import { describe, expect, it } from 'vitest';
import type { PlanItem, TeamSetup } from '../src/plan/api';
import { DEFAULT_SETUP, handleOf, kindOf, usualTime, wordsOnly } from '../src/plan/setup';

const setup = (s: Partial<TeamSetup>): TeamSetup => ({ ...DEFAULT_SETUP, ...s });
const item = (kind?: string) => ({ meta: kind ? { kind } : {} }) as unknown as PlanItem;

describe('the team setup', () => {
  it('shows the X handle with one @, from a handle or a link', () => {
    expect(handleOf(setup({ handles: { x: 'strikelabs' } }), 'x')).toBe('@strikelabs');
    expect(handleOf(setup({ handles: { x: '@@strikelabs' } }), 'x')).toBe('@strikelabs');
    expect(handleOf(setup({ handles: { x: 'https://x.com/strikelabs?s=20' } }), 'x')).toBe('@strikelabs');
    expect(handleOf(setup({ handles: { x: 'twitter.com/strikelabs' } }), 'x')).toBe('@strikelabs');
    expect(handleOf(setup({ handles: { x: 'Strike Labs' } }), 'x')).toBe('Strike Labs');
    expect(handleOf(setup({ handles: {} }), 'x')).toBe('');
    expect(handleOf(null, 'x')).toBe('');
  });

  it('shows the LinkedIn page by its name, from a name or its link', () => {
    expect(handleOf(setup({ handles: { linkedin: 'https://www.linkedin.com/company/strike-labs/' } }), 'linkedin')).toBe('Strike Labs');
    expect(handleOf(setup({ handles: { linkedin: 'Strike' } }), 'linkedin')).toBe('Strike');
  });

  it('knows which kinds skip the design and where the rest start', () => {
    expect(kindOf('text')).toMatchObject({ design: false });
    expect(kindOf('listing')).toMatchObject({ shelf: 'listings', design: true });
    expect(kindOf('analytics')).toMatchObject({ shelf: 'data' });
    expect(kindOf('Weekly recap')).toEqual({ id: 'Weekly recap', name: 'Weekly recap', shelf: null, design: true });
    expect(kindOf(undefined)).toBeNull();
    expect(wordsOnly(item('text'))).toBe(true);
    expect(wordsOnly(item('listing'))).toBe(false);
    expect(wordsOnly(item())).toBe(false);
  });

  it('gives a new post the usual time of its first network', () => {
    const s = setup({ times: { x: '09:00', linkedin: '12:30' } });
    expect(usualTime(s, ['x', 'linkedin'])).toBe('09:00');
    expect(usualTime(s, ['linkedin'])).toBe('12:30');
    expect(usualTime(setup({ times: { linkedin: '12:30' } }), ['x', 'linkedin'])).toBe('12:30');
    expect(usualTime(setup({ times: {} }), ['x'])).toBeNull();
    expect(usualTime(null, ['x'])).toBeNull();
  });
});
