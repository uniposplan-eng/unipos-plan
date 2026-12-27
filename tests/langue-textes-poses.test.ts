// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Changement de langue et textes posés par la bibliothèque (erreur trouvée par l'utilisateur le
// 10/11/2026) : des circuits tout faits posés en allemand (« Hausautomationskarte », « Versorgung
// der Karte », « Photovoltaik ») restaient en allemand après le retour au français. Chaque entrée
// de la bibliothèque posée en néerlandais ou en allemand doit, après le changement de langue, être
// identique à la même entrée posée directement dans la nouvelle langue ; les textes écrits par
// l'utilisateur ne bougent pas.

import { afterEach, describe, expect, it } from 'vitest';
import { reglerLangueEssai, type Langue } from '../src/langues';
import de from '../src/langues/de.json';
import nl from '../src/langues/nl.json';
import { ENTREES, instancier, retraduireNoeud } from '../src/editeur/bibliotheque';
import type { Noeud } from '../src/modele/types';

afterEach(() => reglerLangueEssai('fr'));

/** Les nœuds sans leurs identifiants (nouveaux à chaque pose). */
const sansIds = (n: Noeud): unknown => ({ type: n.type, proprietes: n.proprietes, enfants: n.enfants.map(sansIds) });
const poser = (l: Langue): Noeud[] => {
  reglerLangueEssai(l);
  return ENTREES.flatMap((e) => [e.modele, ...(e.freres ?? [])]).map(instancier);
};

describe('changement de langue : textes posés par la bibliothèque', () => {
  reglerLangueEssai('nl', nl as Record<string, string>);
  reglerLangueEssai('de', de as Record<string, string>);
  reglerLangueEssai('fr');
  const LANGUES: Langue[] = ['fr', 'nl', 'de'];

  for (const de_ of LANGUES) {
    for (const vers of LANGUES.filter((l) => l !== de_)) {
      it(`${de_} vers ${vers} : comme posé directement en ${vers}`, () => {
        const attendu = poser(vers).map(sansIds);
        const poses = poser(de_);
        reglerLangueEssai(vers);
        expect(poses.map((n) => sansIds(retraduireNoeud(n, de_, vers)))).toEqual(attendu);
      });
    }
  }

  it('aller-retour FR, NL, DE, FR : tout revient en français', () => {
    const attendu = poser('fr').map(sansIds);
    const poses = poser('fr');
    const fin = poses.map((n) => retraduireNoeud(retraduireNoeud(retraduireNoeud(n, 'fr', 'nl'), 'nl', 'de'), 'de', 'fr'));
    expect(fin.map(sansIds)).toEqual(attendu);
  });

  it('panneaux solaires : « Wc » en français, « Wp » en néerlandais et en allemand', () => {
    const textes = (l: Langue) => JSON.stringify(poser(l).map(sansIds));
    expect(textes('fr')).toContain('410 Wc');
    for (const l of ['nl', 'de'] as const) {
      expect(textes(l)).toContain('410 Wp');
      expect(textes(l)).not.toMatch(/\d Wc/);
    }
  });

  it('les textes écrits par l’utilisateur ne changent pas, et un nœud inchangé reste le même objet', () => {
    reglerLangueEssai('de');
    const n: Noeud = { id: 'x', type: 'disjoncteur', proprietes: { nomCircuit: 'Garage de Paul', calibre: 16 }, enfants: [] };
    expect(retraduireNoeud(n, 'de', 'fr')).toBe(n);
  });
});
