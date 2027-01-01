// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Montages tout faits : « Q1, colonne 1 » se lit parce que Q1 est au milieu de la colonne 1.

import { expect, it } from 'vitest';
import type { ElementLibre } from '../src/modele/types';
import { ecartColonne, milieuDe } from '../src/multi/colonnes';
import { tailleDe } from '../src/multi/format';
import { feuillesDuMontage, MONTAGES } from '../src/multi/montages';
import { placeDe } from '../src/multi/reperes';

/** Trop d'appareils pour dix colonnes : ils sont placés au mieux. */
const CHARGES = new Set(
  'coffret depart-cabine deux-sens etoile-triangle rangees enseigne delestage petit-tableau tableau-sans-neutre minuterie minuterie-3-fils postes deux-sens-boutons fins-de-course deux-vitesses deux-pompes secours-auto niveau-sondes arret-urgence pompe automate'.split(
    ' ',
  ),
);
const lointains = (cle: string, facon: 'boite' | 'direct') =>
  feuillesDuMontage(
    { feuilles: [] },
    MONTAGES.find((m) => m.cle === cle)!,
    facon,
  ).flatMap((f) =>
    f.elements
      .filter((e) => !/^(potentiel|renvoi|terre|connexion)$/.test(e.type))
      .map((e) => ({ e, ecart: ecartColonne(milieuDe(e), tailleDe(f).l) }))
      // Deux pas de la grille : le milieu exact n'est pas toujours sur la grille.
      .filter((x) => x.ecart > 5)
      .map((x) => `${x.e.repere ?? x.e.type} à ${x.ecart.toFixed(1)} mm`),
  );

it.each(
  MONTAGES.filter((m) => !CHARGES.has(m.cle)).flatMap((m) =>
    m.deuxFacons
      ? [
          [m.cle, 'boite'],
          [m.cle, 'direct'],
        ]
      : [[m.cle, 'boite']],
  ),
)('%s (%s) : chaque appareil au milieu de sa colonne', (cle, facon) => {
  expect(lointains(cle!, facon as 'boite')).toEqual([]);
});

it('la colonne annoncée est celle du milieu de l’appareil, même en miroir', () => {
  const [f] = feuillesDuMontage(
    { feuilles: [] },
    MONTAGES.find((m) => m.cle === 'simple')!,
  );
  const q = f!.elements.find((e) => e.repere === 'Q1')!;
  expect(placeDe({ feuilles: [f!] }, f!, q)).toBe('1.1');
  const large: ElementLibre = { id: 'a', type: 'disjoncteur', x: 23, y: 20, miroir: true, p: { poles: 4 } };
  // Sa première borne est dans la colonne 2, son milieu dans la colonne 1.
  expect(placeDe({ feuilles: [f!] }, f!, large)).toBe('1.1');
});
