import { describe, expect, it } from 'vitest';
import { changement, devier, glisserTrait } from '../src/multi/actions';
import { segments } from '../src/multi/grille';
import { feuillesDuMontage, MONTAGES } from '../src/multi/montages';

const RIEN = { court: null, relie: false, coupe: false };

describe('faire un détour avec un seul fil', () => {
  it.each(MONTAGES.map((m) => m.cle))('%s : chaque fil peut passer à côté, sans rien changer au câblage', (cle) => {
    const f = feuillesDuMontage(
      { feuilles: [] },
      MONTAGES.find((m) => m.cle === cle)!,
    )[0]!;
    let longs = 0;
    let faits = 0;
    for (const w of f.fils) {
      const g = devier(f, w.id);
      if (segments(w.points).some(([a, b]) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) >= 6)) longs++;
      if (g === f) continue;
      if (segments(w.points).some(([a, b]) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) >= 6)) faits++;
      expect(changement(f, g)).toEqual(RIEN);
      // Les autres fils et les appareils ne bougent pas.
      expect(g.elements).toEqual(f.elements);
      expect(g.fils.filter((x) => x.id !== w.id)).toEqual(f.fils.filter((x) => x.id !== w.id));
      // Le nouveau trait se glisse ensuite tout seul.
      const p = g.fils.find((x) => x.id === w.id)!.points;
      const i = segments(p).findIndex(([a]) => !segments(w.points).some(([u, v]) => (u[0] === v[0] ? a[0] === u[0] : a[1] === u[1])));
      if (i > 0) expect(changement(g, glisserTrait(g, w.id, i, 1)).coupe).toBe(false);
    }
    expect(longs ? faits / longs : 1).toBeGreaterThan(0.5);
  });

  it('un fil trop court ne change pas', () => {
    const f = {
      id: 'f',
      titre: '',
      elements: [],
      notes: [],
      fils: [
        {
          id: 'w',
          points: [
            [10, 10],
            [10, 12],
          ] as [number, number][],
        },
      ],
    };
    expect(devier(f, 'w')).toBe(f);
  });
});
