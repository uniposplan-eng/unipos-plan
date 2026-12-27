// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Outils de dessin du plan (colonne de gauche) : nom, aide, et petit dessin d'exemple tracé
// par le même moteur que le plan (les icônes ressemblent donc exactement au résultat).

import type { ElementPlan } from '../modele/plan';
import { elementsVersSvg } from './rendu';
import type { OutilPlan } from './etat-plan';

// liste-a-traduire (affichée avec t())
export const NOMS_OUTILS: Record<OutilPlan, string> = {
  mur: 'Mur',
  'mur-rond': 'Mur rond',
  fenetre: 'Fenêtre',
  porte: 'Porte',
  garage: 'Porte de garage',
  escalier: 'Escalier',
  'escalier-tournant': 'Escalier tournant',
  rectangle: 'Rectangle',
  zone: 'Zone colorée',
  ligne: 'Ligne',
  cote: 'Cote',
  texte: 'Texte',
};

/** Aide de chaque outil (bulle au survol). */
// liste-a-traduire (affichée avec t())
export const AIDES_OUTILS: Record<OutilPlan, string> = {
  mur: '2 clics ; le mur suivant part de la fin (s’arrête en revenant au point de départ, ou clic droit, appui long, Échap)',
  'mur-rond': '3 clics : début, fin, puis un point de l’arrondi',
  fenetre: '2 clics sur un mur : elle prend l’épaisseur du mur',
  porte: '2 clics sur un mur : battante, coulissante ou simple ouverture',
  garage: '2 clics sur un mur',
  escalier: '2 clics : du bas vers le haut',
  'escalier-tournant': 'Le centre, puis le bord extérieur',
  rectangle: '2 coins opposés (meuble, appareil…)',
  zone: '2 coins opposés ; couleur et transparence au choix',
  ligne: '2 clics ; épaisseur et couleur au choix',
  cote: '3 clics : les deux points à mesurer, puis la place de la cote',
  texte: '1 clic, puis tapez le texte (Entrée pour finir)',
};

/** Groupes de la colonne « Construction ». */
export const GROUPES_OUTILS: readonly (readonly OutilPlan[])[] = [
  ['mur', 'mur-rond'],
  ['porte', 'fenetre', 'garage'],
  ['escalier', 'escalier-tournant'],
  ['rectangle', 'zone', 'ligne'],
  ['cote', 'texte'],
];

const P = (x: number, y: number) => ({ x, y });

/** Exemple dessiné pour chaque outil, avec son cadre (x, y, largeur, hauteur en mm réels). */
const EXEMPLES: Record<OutilPlan, { elements: ElementPlan[]; cadre: [number, number, number, number] }> = {
  mur: { elements: [{ id: 'a', type: 'mur', p1: P(0, 0), p2: P(2400, 0), epaisseur: 220, fleche: 0 }], cadre: [-150, -800, 2700, 1600] },
  'mur-rond': {
    elements: [{ id: 'a', type: 'mur', p1: P(0, 500), p2: P(2400, 500), epaisseur: 200, fleche: 700 }],
    cadre: [-150, -500, 2700, 1300],
  },
  fenetre: {
    elements: [
      { id: 'a', type: 'mur', p1: P(0, 0), p2: P(2400, 0), epaisseur: 220, fleche: 0 },
      { id: 'b', type: 'fenetre', p1: P(500, 0), p2: P(1900, 0), epaisseur: 220 },
    ],
    cadre: [-150, -800, 2700, 1600],
  },
  porte: {
    elements: [
      { id: 'a', type: 'mur', p1: P(0, 600), p2: P(2400, 600), epaisseur: 220, fleche: 0 },
      { id: 'b', type: 'porte', p1: P(600, 600), p2: P(1800, 600), epaisseur: 220, modele: 'pivotante', sens: 'gauche', retournee: false },
    ],
    cadre: [-150, -700, 2700, 1500],
  },
  garage: {
    elements: [
      { id: 'a', type: 'mur', p1: P(0, 0), p2: P(2400, 0), epaisseur: 220, fleche: 0 },
      { id: 'b', type: 'garage', p1: P(300, 0), p2: P(2100, 0), epaisseur: 220, retournee: true },
    ],
    cadre: [-150, -500, 2700, 1500],
  },
  escalier: { elements: [{ id: 'a', type: 'escalier', p1: P(0, 0), p2: P(2400, 0), largeur: 1000 }], cadre: [-100, -700, 2600, 1400] },
  'escalier-tournant': {
    elements: [{ id: 'a', type: 'escalier-tournant', centre: P(0, 0), rayon: 700, sensHoraire: true }],
    cadre: [-1100, -750, 2200, 1500],
  },
  rectangle: {
    elements: [{ id: 'a', type: 'rectangle', centre: P(0, 0), largeur: 1800, hauteur: 1000, angle: 0 }],
    cadre: [-1100, -650, 2200, 1300],
  },
  zone: {
    elements: [{ id: 'a', type: 'zone', centre: P(0, 0), largeur: 1800, hauteur: 1000, angle: 0, couleur: '#c0c0c0', transparence: 30 }],
    cadre: [-1100, -650, 2200, 1300],
  },
  ligne: {
    elements: [{ id: 'a', type: 'ligne', p1: P(0, 800), p2: P(2200, 0), epaisseur: 0.9, couleur: '#111111' }],
    cadre: [-200, -200, 2600, 1200],
  },
  cote: {
    elements: [{ id: 'a', type: 'cote', p1: P(0, 300), p2: P(2400, 300), decalage: 0, unite: 'mm', avecUnite: false, valeurFixe: '1000' }],
    cadre: [-150, -500, 2700, 1100],
  },
  texte: { elements: [{ id: 'a', type: 'texte', position: P(0, 0), texte: 'Abc', taille: 3, angle: 0 }], cadre: [-1200, -600, 2400, 1200] },
};

/** Petit dessin SVG de l'outil (icône de la colonne de gauche). */
export function iconeOutil(outil: OutilPlan): string {
  const { elements, cadre } = EXEMPLES[outil];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${cadre.join(' ')}" width="54" height="32" aria-hidden="true">${elementsVersSvg(elements, { k: 60 })}</svg>`;
}

/** Noms de pièces et d'étages proposés par l'outil Texte. */
// liste-a-traduire (affichée avec t())
export const NOMS_PIECES: readonly (readonly string[])[] = [
  ['Cave', 'Sous-sol', 'Rez-de-chaussée', '1er étage', '2e étage', 'Grenier', 'Combles'],
  ['Hall', 'Entrée', 'Salon', 'Séjour', 'Salle à manger', 'Cuisine', 'Arrière-cuisine', 'Véranda'],
  ['Chambre 1', 'Chambre 2', 'Chambre 3', 'Chambre 4', 'Bureau', 'Dressing', 'Palier'],
  ['Salle de bains', 'Salle de douche', 'WC', 'Buanderie', 'Chaufferie', 'Local technique', 'Débarras'],
  ['Garage', 'Carport', 'Atelier', 'Terrasse', 'Jardin', 'Abri de jardin', 'Allée'],
];
