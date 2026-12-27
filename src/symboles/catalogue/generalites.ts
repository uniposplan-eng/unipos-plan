// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Tableau 2.23 A (RGIE Livre 1, chapitre 2.13) : nature du courant.

import { Crayon } from '../crayon';
import { definir } from './commun';

export type NatureCourant = 'continu' | 'alternatif' | 'monophase' | 'triphase';

/** Dessin de la nature du courant, réutilisé par les modules et onduleurs. */
export function dessinerCourant(nature: NatureCourant, l = 6) {
  const c = new Crayon();
  if (nature === 'continu') return c.ligne(0, 0, l, 0).dessin();
  let x = 0;
  if (nature !== 'alternatif') {
    c.texte(0, 0, nature === 'monophase' ? '1' : '3', { ancre: 'debut', gras: true, taille: l * 0.5, base: 'bas' });
    x = l * 0.4;
  }
  return c.tilde(x + l / 2, 0, l, l * 0.42).dessin();
}

export const courant = definir<{ nature: NatureCourant }>({
  id: 'courant',
  nom: 'Nature du courant',
  famille: 'generalites',
  origine: 'rgie',
  description: 'Indication du type de courant, sans point de connexion.',
  optionsParDefaut: { nature: 'alternatif' },
  champs: [
    {
      cle: 'nature',
      nom: 'Nature du courant',
      type: 'choix',
      choix: [
        { valeur: 'continu', nom: 'Continu' },
        { valeur: 'alternatif', nom: 'Alternatif' },
        { valeur: 'monophase', nom: 'Alternatif monophasé' },
        { valeur: 'triphase', nom: 'Alternatif triphasé' },
      ],
    },
  ],
  dessiner: (o) => dessinerCourant(o.nature),
  variantes: [
    { id: 'courant-continu', nom: 'Courant continu', options: { nature: 'continu' } },
    { id: 'courant-alternatif', nom: 'Courant alternatif (symbole général)', options: { nature: 'alternatif' } },
    { id: 'courant-monophase', nom: 'Courant alternatif monophasé', options: { nature: 'monophase' } },
    { id: 'courant-triphase', nom: 'Courant alternatif triphasé', options: { nature: 'triphase' } },
  ],
});

export const generalites = [courant];
