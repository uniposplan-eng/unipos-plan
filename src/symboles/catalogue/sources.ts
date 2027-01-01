// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Tableau 2.23 H : sources (transformateur, panneau solaire, onduleurs) et batterie.
// Remarque du tableau 2.23 H : les caractéristiques des sources sont indiquées sur le
// schéma unifilaire ou tenues à disposition dans le dossier de l'installation.

import { Crayon } from '../crayon';
import { TAILLE_PETIT } from '../constantes';
import { t } from '../../langues';
import { definir, flechesLumiere } from './commun';

/**
 * En haut d'une colonne du schéma (option `colonne`, donnée par le placement) : dessin debout,
 * fil d'arrivée par le bas en (0, 0), et caractéristiques écrites à la verticale à sa droite, de
 * bas en haut, une colonne de texte par ligne (présentation habituelle d'un champ de panneaux).
 */
function debout(image: Crayon, bas: [number, number], droite: number, texte: string): Crayon {
  const c = new Crayon().inclure(image.dessin(), { dx: -bas[0], dy: -bas[1] });
  texte
    .split('\n')
    .filter((l) => l !== '')
    .forEach((l, i) => c.texte(droite + 0.8 + i * 2, 0, l, { ancre: 'debut', base: 'haut', taille: TAILLE_PETIT, angle: -90 }));
  return c.entree(0, 0, 'bas');
}

/** Écrit un texte de plusieurs lignes (séparées par « \n »). */
function lignes(c: Crayon, x: number, y: number, texte: string, ancre: 'debut' | 'milieu'): void {
  texte
    .split('\n')
    .filter((l) => l !== '')
    .forEach((l, i) => c.texte(x, y + i * 2, l, { ancre, base: 'haut', taille: TAILLE_PETIT, pivote: true }));
}

export const transformateur = definir<{ inscription: string }>({
  id: 'transformateur',
  nom: 'Transformateur',
  famille: 'sources',
  origine: 'rgie',
  elementTrik: 'Transformator',
  description: 'Inscription conseillée par le tableau 2.23 H : Uprim/Usec et puissance nominale Pn.',
  optionsParDefaut: { inscription: '' },
  champs: [
    {
      cle: 'inscription',
      nom: 'Caractéristiques (Uprim/Usec, Pn)',
      type: 'texte',
      suggestions: ['230/24V\n63VA', '230/12V\n50VA'],
      lignes: true,
    },
  ],
  dessiner: (o) => {
    const c = new Crayon().ligne(0, 0, 1.5, 0).cercle(3.3, 0, 1.8).cercle(5.5, 0, 1.8).ligne(7.3, 0, 8.8, 0);
    if (o.inscription) lignes(c, 4.4, 2.4, o.inscription, 'milieu');
    return c.entree().sortie(8.8).dessin();
  },
  variantes: [
    { id: 'transformateur', nom: 'Transformateur', options: {} },
    { id: 'transformateur-tbts', nom: 'Transformateur de sécurité 230/24 V', options: { inscription: '230/24V\n63VA' } },
  ],
});

export const panneauSolaire = definir<{ forme: 'fleches' | 'v'; inscription: string; colonne?: boolean }>({
  id: 'panneau-solaire',
  nom: 'Panneau solaire',
  famille: 'sources',
  origine: 'rgie',
  elementTrik: 'Zonnepaneel',
  description: 'Deux dessins sont admis par le tableau 2.23 H. Inscription : quantité (n) et Pmax par panneau.',
  optionsParDefaut: { forme: 'v', inscription: '' },
  champs: [
    {
      cle: 'forme',
      nom: 'Dessin',
      type: 'choix',
      choix: [
        { valeur: 'fleches', nom: 'Avec flèches' },
        { valeur: 'v', nom: 'Avec un V' },
      ],
    },
    {
      cle: 'inscription',
      nom: 'Quantité et Pmax par panneau',
      type: 'texte',
      lignes: true,
      get suggestions() {
        return [t('12 ×\n410 Wc')];
      },
    },
  ],
  dessiner: (o) => {
    const c = new Crayon();
    if (o.colonne) {
      // Dessin du tableau 2.23 H tel quel (debout), au sommet de la colonne.
      if (o.forme === 'fleches') {
        c.rect(0, -3.4, 5.4, 6).ligne(0, -0.8, 5.4, -0.8);
        flechesLumiere(c, 1.4, -2.9, 1.3);
        return debout(c, [2.7, 2.6], 2.7, o.inscription).sortie(0, -6, 'haut').dessin();
      }
      c.rect(0, -3.4, 5, 6.8).poly([
        [0, -3.4],
        [2.5, 0.6],
        [5, -3.4],
      ]);
      return debout(c, [2.5, 3.4], 2.5, o.inscription).sortie(0, -6.8, 'haut').dessin();
    }
    if (o.forme === 'fleches') {
      c.rect(0, -3.4, 5.4, 6).ligne(0, -0.8, 5.4, -0.8);
      flechesLumiere(c, 1.4, -2.9, 1.3);
    } else {
      c.rect(0, -3.4, 5, 6.8).poly([
        [0, -3.4],
        [2.5, 0.6],
        [5, -3.4],
      ]);
    }
    if (o.inscription) lignes(c, o.forme === 'fleches' ? 2.7 : 2.5, o.forme === 'fleches' ? 3.2 : 4, o.inscription, 'milieu');
    return c
      .entree()
      .sortie(o.forme === 'fleches' ? 5.4 : 5)
      .dessin();
  },
  variantes: [
    { id: 'panneau-solaire', nom: 'Panneau solaire', options: { forme: 'fleches' } },
    { id: 'panneau-solaire-v', nom: 'Panneau solaire (autre dessin admis)', options: { forme: 'v' } },
    { id: 'panneau-solaire-12', nom: '12 panneaux de 410 Wc', options: { inscription: '12 ×\n410 Wc' } },
  ],
});

export const onduleur = definir<{ conversion: 'ac-dc' | 'dc-ac' | 'dc-dc'; inscription: string; largeur?: number }>({
  id: 'onduleur',
  nom: 'Onduleur, redresseur, hacheur',
  famille: 'sources',
  origine: 'rgie',
  elementTrik: 'Omvormer',
  description: 'Inscription conseillée par le tableau 2.23 H : Pmax, U prim. et U sec.',
  optionsParDefaut: { conversion: 'dc-ac', inscription: '' },
  champs: [
    {
      cle: 'conversion',
      nom: 'Conversion',
      type: 'choix',
      choix: [
        { valeur: 'ac-dc', nom: 'AC ↔ DC (redresseur/onduleur)' },
        { valeur: 'dc-ac', nom: 'DC → AC (onduleur)' },
        { valeur: 'dc-dc', nom: 'DC → DC (hacheur)' },
      ],
    },
    {
      cle: 'inscription',
      nom: 'Caractéristiques (Pmax, U prim., U sec.)',
      type: 'texte',
      suggestions: ['Pmax U prim.\nPmax U sec.'],
      lignes: true,
    },
  ],
  dessiner: (o) => {
    const [haut, bas] = o.conversion === 'ac-dc' ? ['ac', 'dc'] : o.conversion === 'dc-ac' ? ['dc', 'ac'] : ['dc', 'dc'];
    if (o.largeur) {
      // Boîtier allongé au sommet d'une colonne (option `largeur`, donnée par le placement) : le
      // carré barré du tableau 2.23 H étiré ; arrivée par le bas, départs (panneaux, batterie)
      // par le haut. Les caractéristiques sont écrites par le placement, à côté.
      const [g, l, h] = [-3, o.largeur, 6];
      const m = new Crayon().rect(g, -h, l, h, { epaisseur: 0.5 }).ligne(g, 0, g + l, -h);
      const signe = (type: string, x: number, y: number) => (type === 'ac' ? m.tilde(x, y, 2.2, 0.8) : m.continu(x, y, 2.2));
      signe(haut!, g + 2, -h + 1.6);
      signe(bas!, g + l - 2, o.conversion === 'ac-dc' ? -2.6 : -1.6);
      if (o.conversion === 'ac-dc') m.fleche(g + l - 2, -1, g + l - 0.8, -1, 0.5).fleche(g + l - 2, -1, g + l - 3.2, -1, 0.5);
      return m.entree(0, 0, 'bas').dessin();
    }
    const c = new Crayon().rect(0, -3, 6, 6).ligne(0, 3, 6, -3);
    const glyphe = (type: string, x: number, y: number) => (type === 'ac' ? c.tilde(x, y, 2.2, 0.8) : c.continu(x, y, 2.2));
    glyphe(haut!, 1.75, -1.7);
    glyphe(bas!, 4.25, o.conversion === 'ac-dc' ? 1.1 : 1.7);
    if (o.conversion === 'ac-dc') c.fleche(4.25, 2.3, 5.5, 2.3, 0.5).fleche(4.25, 2.3, 3, 2.3, 0.5);
    // Sous le boîtier : à droite, le texte croisait le fil de sortie et la montée d'une 2e branche.
    if (o.inscription) lignes(c, 3, 3.8, o.inscription, 'milieu');
    return c.entree().sortie(6).dessin();
  },
  variantes: [
    { id: 'redresseur-onduleur', nom: 'Redresseur/Onduleur AC ↔ DC', options: { conversion: 'ac-dc' } },
    { id: 'onduleur', nom: 'Onduleur DC → AC', options: {} },
    { id: 'hacheur', nom: 'Hacheur DC → DC', options: { conversion: 'dc-dc' } },
    { id: 'onduleur-caracteristiques', nom: 'Onduleur avec ses caractéristiques', options: { inscription: 'Pmax U prim.\nPmax U sec.' } },
  ],
});

export const batterie = definir<{ inscription: string; colonne?: boolean }>({
  id: 'batterie',
  nom: 'Batterie',
  famille: 'sources',
  origine: 'iec',
  elementTrik: 'Batterij',
  optionsParDefaut: { inscription: '' },
  champs: [
    {
      cle: 'inscription',
      nom: 'Caractéristiques (tension, capacité)',
      type: 'texte',
      suggestions: ['U: ___ V\nE: ___ kWh', '48 V\n10 kWh'],
      lignes: true,
    },
  ],
  dessiner: (o) => {
    const c = new Crayon().ligne(0, 0, 1.5, 0);
    for (const x of [1.5, 3.3]) c.ligne(x, -1.9, x, 1.9).ligne(x + 0.9, -0.9, x + 0.9, 0.9, { epaisseur: 0.6 });
    c.ligne(2.4, 0, 3.3, 0, { tirets: true });
    c.ligne(4.2, 0, 5.7, 0);
    // Debout, au sommet d'une colonne : plaques horizontales, fil d'arrivée par le bas.
    if (o.colonne) {
      const d = new Crayon().inclure(c.dessin(), { rotation: -90 });
      return debout(d, [0, 0], 1.9, o.inscription).sortie(0, -5.7, 'haut').dessin();
    }
    if (o.inscription) lignes(c, 2.85, 2.6, o.inscription, 'milieu');
    return c.entree().sortie(5.7).dessin();
  },
  variantes: [{ id: 'batterie', nom: 'Batterie', options: {} }],
});

export const sources = [transformateur, panneauSolaire, onduleur, batterie];
