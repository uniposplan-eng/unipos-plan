// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Chaque option proposée pour un symbole change son dessin (sinon elle doit être cachée,
// voir `visible`) : cliquer dessus doit toujours avoir un effet.

import { describe, expect, it } from 'vitest';
import { SYMBOLES } from '../src/symboles/catalogue';
import { valeursEssayees } from '../src/symboles/combinaisons';
import { champsVisibles, type Champ } from '../src/symboles/types';

function sansEffet(): string[] {
  const res = new Set<string>();
  for (const def of SYMBOLES) {
    const champs = def.champs as readonly Champ<Record<string, unknown>>[];
    for (const v of def.variantes) {
      const base = { ...def.optionsParDefaut, ...v.options } as Record<string, unknown>;
      const dessin = JSON.stringify(def.dessiner(base));
      for (const c of champsVisibles(champs, base)) {
        const autres = valeursEssayees(c, base[c.cle]).filter((x) => JSON.stringify(x) !== JSON.stringify(base[c.cle]));
        if (autres.length === 0) continue;
        if (autres.every((x) => JSON.stringify(def.dessiner({ ...base, [c.cle]: x })) === dessin))
          res.add(`${def.id} / ${v.id} : ${c.cle}`);
      }
    }
  }
  return [...res];
}

describe('options proposées', () => {
  it('chaque option visible change le dessin', () => {
    expect(sansEffet()).toEqual([]);
  });
});
