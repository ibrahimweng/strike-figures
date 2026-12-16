import { describe, expect, it } from 'vitest';
import { STEP_FIGURES, kindFigure } from '../src/plan/StepParts';
import { figureIcon } from '../src/ui/figureIcon';

describe('figures drawn small for the tool’s screens', () => {
  it('draws every figure the steps, the drop area and sign-in use', () => {
    for (const id of [...STEP_FIGURES, 'vault']) {
      const f = figureIcon(id);
      expect(f, id).not.toBeNull();
      const [, , w, h] = f!.viewBox.split(' ').map(Number);
      expect(w, id).toBe(h);
      expect(f!.paths.some(p => p.tone === 'main'), id).toBe(true);
      /* one green part at most, never a field of dots */
      expect(f!.paths.filter(p => p.tone === 'green' && p.fill).length, id).toBeLessThanOrEqual(1);
    }
  });

  it('gives a kind the team named themselves a figure too', () => {
    expect(kindFigure('weekly-recap')).toBe(kindFigure('own'));
    expect(figureIcon(kindFigure('weekly-recap'))).not.toBeNull();
  });

  it('returns nothing for a figure that isn’t in the library', () => {
    expect(figureIcon('no-such-figure')).toBeNull();
  });
});
