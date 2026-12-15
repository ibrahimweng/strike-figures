import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { HELP } from '../src/ui/help';

const files = ['src/social/ThreadTool.tsx', 'src/pattern/PatternTool.tsx', 'src/ui/SimpleInspector.tsx', 'src/ui/Inspector.tsx', 'src/pro/ProPanels.tsx', 'src/plan/CalendarPage.tsx'];

describe('help on every page', () => {
  it('gives every section of every right panel a ? with what it is for', () => {
    for (const f of files) {
      const src = readFileSync(f, 'utf8');
      const sections = src.match(/<Section title=/g)?.length ?? 0;
      const helped = src.match(/<Section title=[^>]*help=\{HELP\[/g)?.length ?? 0;
      expect(helped, f).toBe(sections);
      for (const [, key] of src.matchAll(/HELP\['([^']+)'\]/g)) expect(HELP[key!], `${f}: ${key}`).toBeTruthy();
    }
    for (const text of Object.values(HELP)) expect(text.length).toBeGreaterThan(20);
  });

  it('puts How it works in the top bar of every page, each with its own tour', async () => {
    const app = readFileSync('src/ui/App.tsx', 'utf8');
    for (const page of ['skill', 'gallery', 'patterns', 'post', 'figures', 'pro', 'calendar']) expect(app, page).toContain(`<HowItWorks page="${page}" />`);
    for (const page of ['skill', 'gallery', 'patterns', 'figures', 'pro', 'calendar']) expect(app, page).toContain(`<PageTour page="${page}" />`);
    const { TOURS } = await import('../src/ui/tours');
    for (const [page, steps] of Object.entries(TOURS)) {
      expect(steps.length, page).toBeGreaterThanOrEqual(3);
      expect(steps.length, page).toBeLessThanOrEqual(6);
    }
  });
});
