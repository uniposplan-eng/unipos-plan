// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Tableau 2.23 C : canalisations électriques (câbles et conducteurs).
// Une seule définition dessine toutes les combinaisons : mode de pose, conduit,
// nombre de conducteurs, nombre de canalisations et texte (ex. « XVB Cca 3G2,5 »).

import { Crayon } from '../crayon';
import { largeurEm } from '../largeurs';
import { TAILLE_PETIT } from '../constantes';
import { definir } from './commun';

export type Pose = 'indeterminee' | 'encastree' | 'apparente' | 'souterraine' | 'aerienne';

export interface OptionsCanalisation {
  /** Longueur dessinée (mm). */
  longueur: number;
  pose: Pose;
  /** Dans un conduit (tube). */
  conduit: boolean;
  /** Nombre de conduits d'un faisceau (au-delà de 1, le nombre est écrit). */
  nbConduits: number;
  /** Nombre total de conducteurs (0 = non indiqué). */
  nbConducteurs: number;
  /** Affichage du nombre de conducteurs : un trait par conducteur, ou un trait et un chiffre. */
  conducteurs: 'traits' | 'chiffre';
  /** Nombre de canalisations représentées par le trait (1 = une seule). */
  nbCanalisations: number;
  /** Texte écrit le long du câble (type, classe feu, composition). */
  inscription: string;
}

/**
 * Repère de paroi (peigne à trois dents), toujours au-dessus du câble (à gauche une fois le câble
 * vertical dans le schéma, comme dans Trikker) : dents vers le câble s'il est encastré dans la paroi,
 * peigne retourné (dents vers l'extérieur) s'il est posé sur la paroi.
 */
function peigne(c: Crayon, cx: number, encastre: boolean): void {
  const dos = encastre ? -1.35 : -0.8;
  const dents = encastre ? -0.55 : -1.6;
  c.ligne(cx - 0.9, dos, cx + 0.9, dos);
  for (const dx of [-0.9, 0, 0.9]) c.ligne(cx + dx, dos, cx + dx, dents);
}

/** Repère posé le long du câble : sa largeur (mm) et son dessin. */
interface Repere {
  largeur: number;
  /** Dessine le repère à partir de son bord gauche x0. */
  dessiner: (x0: number) => void;
}

const ECART_REPERES = 0.7;

/** Largeur d'un petit nombre écrit à côté d'un repère. */
function largeurNombre(n: number): number {
  return largeurEm(String(n)) * TAILLE_PETIT;
}

export function dessinerCanalisation(o: OptionsCanalisation) {
  const c = new Crayon();
  const nombre = (x: number, y: number, n: number) => c.petitTexte(x, y, String(n), { ancre: 'debut', base: 'bas', pivote: true });

  // Repères dans l'ordre du tableau 2.23 (« ⊓ /5 O ⊓ »), chacun avec la place qu'il occupe.
  const reperes: Repere[] = [];
  const n = Math.round(o.nbConducteurs);
  if (n > 0) {
    const traits = o.conducteurs === 'traits' && n <= 4 ? n : 1;
    const zone = (traits - 1) * 0.5 + 0.7;
    reperes.push({
      largeur: zone + (traits === 1 ? 0.25 + largeurNombre(n) : 0),
      dessiner: (x0) => {
        for (let i = 0; i < traits; i++) {
          const xi = x0 + 0.35 + i * 0.5;
          c.ligne(xi - 0.35, 0.75, xi + 0.35, -0.75);
        }
        if (traits === 1) nombre(x0 + zone + 0.25, -0.75, n);
      },
    });
  }
  const nc = Math.round(o.nbCanalisations);
  if (nc > 1) {
    reperes.push({
      largeur: nc === 2 ? 0.8 : 0.5 + largeurNombre(nc),
      dessiner: (x0) => {
        if (nc === 2) {
          c.ligne(x0 + 0.15, -0.8, x0 + 0.15, 0.8).ligne(x0 + 0.65, -0.8, x0 + 0.65, 0.8);
        } else {
          c.ligne(x0 + 0.1, -0.8, x0 + 0.1, 0.8);
          nombre(x0 + 0.5, -0.8, nc);
        }
      },
    });
  }
  if (o.pose === 'souterraine') {
    reperes.push({
      largeur: 2.4,
      dessiner: (x0) => {
        const x = x0 + 1.2;
        c.ligne(x - 1.2, -2.2, x + 1.2, -2.2)
          .ligne(x - 0.8, -1.7, x + 0.8, -1.7)
          .ligne(x - 0.4, -1.2, x + 0.4, -1.2);
      },
    });
  }
  if (o.pose === 'aerienne') reperes.push({ largeur: 1.3, dessiner: (x0) => c.cercle(x0 + 0.65, 0, 0.65, { fond: true }) });
  const nbConduits = Math.round(o.nbConduits);
  if (nbConduits > 1) {
    reperes.push({
      largeur: 1.9 + largeurNombre(nbConduits),
      dessiner: (x0) => {
        const x = x0 + 0.9;
        c.cercle(x, -1.3, 0.6).ligne(x - 0.9, -0.4, x + 0.9, -2.2);
        nombre(x + 1, -2.2, nbConduits);
      },
    });
  } else if (o.conduit) {
    reperes.push({ largeur: 1.2, dessiner: (x0) => c.cercle(x0 + 0.6, -1.3, 0.6) });
  }

  // Le câble s'allonge si nécessaire, pour que les repères et le texte ne se touchent pas.
  const paroi = o.pose === 'encastree' || o.pose === 'apparente';
  const marge = paroi ? 3 : 1;
  const largeurReperes = reperes.reduce((s, r) => s + r.largeur, 0) + Math.max(0, reperes.length - 1) * ECART_REPERES;
  const tailleTexte = TAILLE_PETIT * 1.1;
  const largeurInscription = o.inscription ? largeurEm(o.inscription) * tailleTexte + 1 : 0;
  const L = Math.max(6, o.longueur, largeurReperes + 2 * marge, largeurInscription);
  c.ligne(0, 0, L, 0);

  if (paroi) {
    peigne(c, 1.4, o.pose === 'encastree');
    peigne(c, L - 1.4, o.pose === 'encastree');
  }

  let x = (L - largeurReperes) / 2;
  for (const r of reperes) {
    r.dessiner(x);
    x += r.largeur + ECART_REPERES;
  }

  // Texte sous le câble (à droite une fois vertical), du côté opposé aux repères.
  if (o.inscription) c.texte(L / 2, 1, o.inscription, { base: 'haut', taille: tailleTexte, pivote: true });
  return c.entree().sortie(L).dessin();
}

export const canalisation = definir<OptionsCanalisation>({
  id: 'canalisation',
  nom: 'Canalisation électrique',
  famille: 'canalisations',
  origine: 'rgie',
  elementTrik: 'Leiding',
  optionsParDefaut: {
    longueur: 16,
    pose: 'indeterminee',
    conduit: false,
    nbConduits: 1,
    nbConducteurs: 0,
    conducteurs: 'traits',
    nbCanalisations: 1,
    inscription: '',
  },
  champs: [
    { cle: 'longueur', nom: 'Longueur dessinée (mm)', type: 'nombre', min: 6, max: 40 },
    {
      cle: 'pose',
      nom: 'Mode de pose',
      type: 'choix',
      choix: [
        { valeur: 'indeterminee', nom: 'Non précisé' },
        { valeur: 'encastree', nom: 'Encastrée dans une paroi' },
        { valeur: 'apparente', nom: 'Apparente sur une paroi' },
        { valeur: 'souterraine', nom: 'Souterraine' },
        { valeur: 'aerienne', nom: 'Aérienne' },
      ],
    },
    // Un faisceau de conduits se dessine déjà avec son conduit.
    { cle: 'conduit', nom: 'Dans un conduit', type: 'oui-non', visible: (o) => o.nbConduits <= 1 },
    { cle: 'nbConduits', nom: 'Nombre de conduits (faisceau)', type: 'nombre', min: 1, max: 12 },
    { cle: 'nbConducteurs', nom: 'Nombre de conducteurs', type: 'nombre', min: 0, max: 12 },
    {
      cle: 'conducteurs',
      nom: 'Affichage des conducteurs',
      type: 'choix',
      // Au-delà de 4 conducteurs, toujours un trait et le nombre ; pour 1, c'est pareil.
      visible: (o) => Math.round(o.nbConducteurs) >= 2 && Math.round(o.nbConducteurs) <= 4,
      choix: [
        { valeur: 'traits', nom: 'Un trait par conducteur' },
        { valeur: 'chiffre', nom: 'Un trait et le nombre' },
      ],
    },
    { cle: 'nbCanalisations', nom: 'Nombre de canalisations', type: 'nombre', min: 1, max: 10 },
    {
      cle: 'inscription',
      nom: 'Texte du câble',
      type: 'texte',
      suggestions: ['XVB Cca 3G2,5', 'XVB Cca 3G1,5', 'XVB Cca 5G6', 'VOB 3G2,5', 'EXVB 4x10', 'XGB Cca 3G2,5'],
    },
  ],
  dessiner: dessinerCanalisation,
  variantes: [
    { id: 'canalisation', nom: 'Canalisation (symbole général)', options: {} },
    { id: 'canalisation-souterraine', nom: 'Canalisation souterraine', options: { pose: 'souterraine' } },
    { id: 'canalisation-aerienne', nom: 'Canalisation aérienne', options: { pose: 'aerienne' } },
    { id: 'canalisation-conduit', nom: 'Canalisation dans un conduit', options: { conduit: true } },
    { id: 'canalisation-faisceau-6', nom: 'Faisceau de six conduits', options: { nbConduits: 6 }, note: 'Exemple du tableau 2.23 C' },
    { id: 'canalisation-encastree', nom: 'Canalisation encastrée dans une paroi', options: { pose: 'encastree' } },
    { id: 'canalisation-apparente', nom: 'Canalisation apparente posée sur une paroi', options: { pose: 'apparente' } },
    { id: 'canalisation-conduit-encastre', nom: 'Canalisation dans un conduit encastré', options: { pose: 'encastree', conduit: true } },
    { id: 'canalisation-deux', nom: 'Deux canalisations', options: { nbCanalisations: 2 } },
    { id: 'canalisation-n', nom: 'n canalisations (ex. 4)', options: { nbCanalisations: 4 } },
    { id: 'canalisation-3-conducteurs', nom: 'Canalisation à 3 conducteurs', options: { nbConducteurs: 3 } },
    {
      id: 'canalisation-n-conducteurs',
      nom: 'Canalisation à n conducteurs (ex. 5)',
      options: { nbConducteurs: 5, conducteurs: 'chiffre' },
    },
    {
      id: 'canalisation-exemple-xvb-5g4',
      nom: 'XVB Cca 5G4 dans un tube encastré',
      options: { pose: 'encastree', conduit: true, nbConducteurs: 5, conducteurs: 'chiffre', inscription: 'XVB Cca 5G4' },
      note: 'Exemple du tableau 2.23 C',
    },
    {
      id: 'canalisation-exemple-xvb-3g25',
      nom: 'XVB Cca 3G2,5 apparent sur une paroi',
      options: { pose: 'apparente', nbConducteurs: 3, inscription: 'XVB Cca 3G2,5' },
      note: 'Exemple du tableau 2.23 C',
    },
    {
      id: 'canalisation-exemple-h07vu',
      nom: '4 conducteurs H07V-U Eca 1,5 dans un tube encastré',
      options: { pose: 'encastree', conduit: true, nbConducteurs: 4, conducteurs: 'chiffre', inscription: 'H07V-U Eca 1,5' },
      note: 'Exemple du tableau 2.23 C',
    },
  ],
});

export const canalisations = [canalisation];
