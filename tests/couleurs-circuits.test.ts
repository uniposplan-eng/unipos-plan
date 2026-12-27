// Une couleur par circuit sur le plan (à l'écran seulement) : src/plan/symboles-plan.ts.
import { describe, expect, it } from 'vitest';
import { couleursDesCircuits } from '../src/plan/symboles-plan';

describe('une couleur par circuit', () => {
  it('chaque lettre a sa couleur, toujours la même, sans couleur pour « pas de circuit »', () => {
    const c = couleursDesCircuits(['A', 'B', 'A', '', 'C', 'TD2/A']);
    expect([...c.keys()]).toEqual(['A', 'B', 'C', 'TD2/A']);
    expect(new Set(c.values()).size).toBe(4);
    expect(c.get('A')).toBe(couleursDesCircuits(['A']).get('A'));
  });

  it('douze couleurs différentes avant de recommencer, jamais de noir', () => {
    const lettres = Array.from({ length: 13 }, (_, i) => String.fromCharCode(65 + i));
    const c = couleursDesCircuits(lettres);
    expect(new Set(lettres.slice(0, 12).map((l) => c.get(l))).size).toBe(12);
    expect(c.get('M')).toBe(c.get('A'));
    expect([...c.values()].includes('#111111')).toBe(false);
  });
});
