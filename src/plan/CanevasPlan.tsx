// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Zone de dessin du plan de position : grille, zoom (molette), déplacement de la vue (clic
// droit ou bouton du milieu maintenu), outils de dessin, sélection (clic, Ctrl + clic, cadre),
// déplacement des éléments et poignées.

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as EvtSouris,
  type PointerEvent as EvtPointeur,
} from 'react';
import { nouvelId } from '../modele/document';
import type { ElementPlan, PagePlan, Point, SymbolePlace } from '../modele/plan';
import {
  ajouter,
  aimanterGrille,
  angleDegres,
  arcDeMur,
  boiteDePoints,
  coinsRectangle,
  dansPolygone,
  deplacerElement,
  tournerElementAutour,
  direction,
  croisement,
  distance,
  distanceElement,
  droit,
  extremiteProche,
  fois,
  flechePar,
  gauche,
  longueurMur,
  milieu,
  murProche,
  pointsElement,
  projeterSurMur,
  projeterSurSegment,
  flecheOuverture,
  sommetArc,
  soustraire,
  tourner,
  type Boite,
  type Mur,
} from './geometrie';
import { agrandirParCoin, tournerVers } from './fond';
import { guidesPoint, guidesSymboles, type TraitGuide } from './guides';
import { boitePage, elementsVersSvg, tailleTexte, ZONE_PLAN } from './rendu';
import { symboleSous, type SymboleDessine } from './symboles-plan';
import { MesurePiece } from './MesurePiece';
import { tailleDessinee } from './pieces';
import { useGestesTactiles } from '../editeur/gestesTactiles';
import {
  garderAuMur,
  ajouterElements,
  choisirOutilPlan,
  tournerPose,
  lireEtatPlan,
  PAS_GRILLE,
  remplacerElement,
  modifierPage,
  siChange,
  saCommande,
  selectionnerPlan,
  tournerAuClicDroit,
  toucherPendantLiaison,
  toucherPendantRelation,
  useEtatPlan,
  type OutilPlan,
  type ReglagesOutils,
} from './etat-plan';
import { t } from '../langues';

const AUCUN: readonly SymboleDessine[] = [];

export interface VuePlan {
  /** Pixels par mm réel. */
  echelle: number;
  x: number;
  y: number;
}

export const ECHELLE_PLAN_MIN = 0.004;
export const ECHELLE_PLAN_MAX = 1.5;
/** Distance (pixels) à laquelle un clic attrape un élément, une poignée ou une extrémité de mur. */
// Au doigt (tablette), moins précis que la souris : distances agrandies.
const DOIGT = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches ? 2.5 : 1;
const TOLERANCE = 8 * DOIGT;
// Bout de mur : aimant à peine plus grand au doigt, sinon le trait saute d'un coin à l'autre (les
// lignes vertes d'alignement aident à viser).
const AIMANT_MUR = DOIGT > 1 ? 20 : 14;
/** Porte ou fenêtre déplacée : elle reste sur un mur tant que le doigt en est à moins de ces pixels. */
const AIMANT_MUR_OUVERTURE = DOIGT > 1 ? 60 : 40;
/** Distance (pixels) sous laquelle un symbole se cale sur les lignes vertes d'alignement. */
const AIMANT_GUIDES = DOIGT > 1 ? 10 : 7;
/** Symbole mural : seuls les symboles à moins de cette distance (mm réels) le calent (pas la prise d'en face). */
const PROCHE_MURAL = 1200;
/**
 * Point du symbole le plus proche de celui où on l'a saisi : pris juste à côté (tolérance du doigt), ou
 * sur le mur derrière lui, le pointeur ne doit pas compter comme étant de l'autre côté du mur.
 */
function dansLeSymbole(p: Point, d: SymboleDessine): Point {
  if (dansPolygone(p, d.coins)) return p;
  return d.coins
    .map((c, i) => projeterSurSegment(p, c, d.coins[(i + 1) % d.coins.length]!))
    .reduce((a, b) => (b.distance < a.distance ? b : a)).point;
}

const proches = (fixes: readonly Point[], autour: readonly Point[]) =>
  fixes.filter((q) => autour.some((m) => Math.hypot(q.x - m.x, q.y - m.y) <= PROCHE_MURAL));
/** Mur, ligne ou cote à moins de ce nombre de degrés de l'horizontale ou de la verticale : redressé. */
const PRESQUE_DROIT = DOIGT > 1 ? 10 : 7;
/** Au doigt, au-delà de ce glissement (pixels), on trace au lieu de toucher. */
const SEUIL_TRACE = 12;

function presqueDroit(p: Point, depart: Point): boolean {
  const a = (Math.atan2(Math.abs(p.y - depart.y), Math.abs(p.x - depart.x)) * 180) / Math.PI;
  return Math.min(a, 90 - a) < PRESQUE_DROIT;
}
const VERT_GUIDES = '#16a34a';
/** Bords des feuilles A4 et A3 sur le plan (à l'écran seulement). */
const COULEUR_FEUILLE = { A4: '#3b82f6', A3: '#a855f7' } as const;
const ROUGE_FEUILLE = '#dc2626';

/** Nombre de clics de chaque outil. */
const CLICS: Record<OutilPlan, number> = {
  mur: 2,
  'mur-rond': 3,
  fenetre: 2,
  porte: 2,
  garage: 2,
  escalier: 2,
  'escalier-tournant': 2,
  rectangle: 2,
  zone: 2,
  ligne: 2,
  cote: 3,
  texte: 1,
};

/** Ce que l'outil attend au prochain clic (barre du bas). */
export function consigneOutil(outil: OutilPlan, clics: number): string {
  const ordres: Record<OutilPlan, string[]> = {
    mur: [
      t('cliquez sur le début du mur (au doigt : posez, glissez, levez)'),
      t('cliquez sur la fin du mur (le mur suivant part de là ; clic droit, appui long ou Échap pour arrêter)'),
    ],
    'mur-rond': [t('cliquez sur le début du mur'), t('cliquez sur la fin du mur'), t('cliquez sur un point de l’arrondi')],
    fenetre: [t('cliquez sur le mur au début de la fenêtre'), t('cliquez à la fin de la fenêtre')],
    porte: [t('cliquez sur le mur au début de la porte'), t('cliquez à la fin de la porte')],
    garage: [t('cliquez sur le mur au début de la porte de garage'), t('cliquez à la fin de la porte')],
    escalier: [t('cliquez au bas de l’escalier'), t('cliquez en haut de l’escalier')],
    'escalier-tournant': [t('cliquez au centre de l’escalier'), t('cliquez sur son bord extérieur')],
    rectangle: [t('cliquez sur un coin'), t('cliquez sur le coin opposé')],
    zone: [t('cliquez sur un coin de la zone'), t('cliquez sur le coin opposé')],
    ligne: [t('cliquez sur le début de la ligne'), t('cliquez sur la fin de la ligne')],
    cote: [t('cliquez sur le premier point à mesurer'), t('cliquez sur le second point'), t('cliquez où placer la ligne de cote')],
    texte: [t('cliquez où placer le texte')],
  };
  return ordres[outil][Math.min(clics, ordres[outil].length - 1)]!;
}

/** Élément que l'outil crée avec ces points (aperçu pendant le dessin, puis création). */
export function elementOutil(outil: OutilPlan, pts: readonly Point[], r: ReglagesOutils, mur?: Mur | null): ElementPlan | null {
  const [a, b, c] = pts;
  if (!a) return null;
  const id = nouvelId();
  const e = mur?.epaisseur ?? r.epaisseurMur;
  // Ouverture dans un mur rond : elle en suit l'arrondi.
  const f = mur && b ? flecheOuverture(a, b, mur) : 0;
  const courbe = f ? { fleche: f } : {};
  switch (outil) {
    case 'mur':
      return b ? { id, type: 'mur', p1: a, p2: b, epaisseur: r.epaisseurMur, fleche: 0 } : null;
    case 'mur-rond':
      return b ? { id, type: 'mur', p1: a, p2: b, epaisseur: r.epaisseurMur, fleche: c ? flechePar(a, b, c) : 0 } : null;
    case 'fenetre':
      return b ? { id, type: 'fenetre', p1: a, p2: b, epaisseur: e, ...courbe } : null;
    case 'porte': {
      // Largeur standard choisie : la porte part du premier point, dans le sens tracé (mur droit).
      const l = b ? distance(a, b) : 0;
      const fin = b && r.largeurPorte > 0 && !f && l > 1 ? ajouter(a, fois(direction(a, b), r.largeurPorte)) : b;
      return b && fin
        ? { id, type: 'porte', p1: a, p2: fin, epaisseur: e, modele: r.modelePorte, sens: r.sensPorte, retournee: false, ...courbe }
        : null;
    }
    case 'garage':
      return b ? { id, type: 'garage', p1: a, p2: b, epaisseur: e, retournee: false, ...courbe } : null;
    case 'escalier':
      return b ? { id, type: 'escalier', p1: a, p2: b, largeur: r.largeurEscalier } : null;
    case 'escalier-tournant':
      return b ? { id, type: 'escalier-tournant', centre: a, rayon: distance(a, b), sensHoraire: true } : null;
    case 'rectangle':
    case 'zone': {
      if (!b) return null;
      const centre = milieu(a, b);
      const largeur = Math.abs(b.x - a.x);
      const hauteur = Math.abs(b.y - a.y);
      return outil === 'rectangle'
        ? { id, type: 'rectangle', centre, largeur, hauteur, angle: 0 }
        : { id, type: 'zone', centre, largeur, hauteur, angle: 0, couleur: r.couleurZone, transparence: r.transparenceZone };
    }
    case 'ligne':
      return b ? { id, type: 'ligne', p1: a, p2: b, epaisseur: r.epaisseurLigne, couleur: r.couleurLigne } : null;
    case 'cote': {
      if (!b) return null;
      const g = gauche(direction(a, b));
      const decalage = c ? (c.x - a.x) * g.x + (c.y - a.y) * g.y : 0;
      return { id, type: 'cote', p1: a, p2: b, decalage, unite: r.uniteCote, avecUnite: r.avecUniteCote, valeurFixe: '' };
    }
    case 'texte':
      // Texte par défaut (« Texte ») : écrit dans la langue choisie.
      return { id, type: 'texte', position: a, texte: r.texte === 'Texte' ? t('Texte') : r.texte, taille: r.tailleTexte, angle: 0 };
  }
}

// ----- Mesures (barre d'état) -----------------------------------------------------------------

export interface Mesures {
  largeur?: number;
  longueur?: number;
  angle?: number;
  diametre?: number;
}

export function mesures(e: ElementPlan): Mesures {
  switch (e.type) {
    case 'mur': {
      const arc = arcDeMur(e.p1, e.p2, e.fleche);
      return {
        largeur: e.epaisseur,
        longueur: longueurMur(e.p1, e.p2, e.fleche),
        angle: angleDegres(e.p1, e.p2),
        diametre: arc ? arc.rayon * 2 : undefined,
      };
    }
    case 'fenetre':
    case 'porte':
    case 'garage':
      return { largeur: distance(e.p1, e.p2), angle: angleDegres(e.p1, e.p2) };
    case 'escalier':
      return { largeur: e.largeur, longueur: distance(e.p1, e.p2), angle: angleDegres(e.p1, e.p2) };
    case 'escalier-tournant':
      return { diametre: e.rayon * 2 };
    case 'rectangle':
    case 'zone':
    case 'clipart':
    case 'image':
      return { largeur: e.largeur, longueur: e.hauteur, angle: e.angle };
    case 'ligne':
    case 'cote':
      return { longueur: distance(e.p1, e.p2), angle: angleDegres(e.p1, e.p2) };
    case 'texte':
      return { angle: e.angle };
  }
}

// ----- Poignées -------------------------------------------------------------------------------

type Poignee = 'p1' | 'p2' | 'arc' | 'decalage' | 'rayon' | 'coin' | 'c0' | 'c1' | 'c2' | 'c3' | 'tourner';

/** Distance (pixels d'écran) entre le haut d'une image et sa poignée ronde pour la tourner. */
const ECART_TOURNER = 28;

/** `px` : millimètres du plan par pixel d'écran (pour placer la poignée ronde d'une image). */
function poignees(e: ElementPlan, px: number): { cle: Poignee; p: Point }[] {
  switch (e.type) {
    case 'image': {
      // Comme dans Trikker : un carré à chaque coin (agrandir sans déformer), un rond au-dessus (tourner).
      const coins = coinsRectangle(e.centre, e.largeur, e.hauteur, e.angle);
      const haut = tourner({ x: e.centre.x, y: e.centre.y - e.hauteur / 2 - ECART_TOURNER * px }, e.centre, e.angle);
      return [...coins.map((p, i) => ({ cle: `c${i}` as Poignee, p })), { cle: 'tourner' as const, p: haut }];
    }
    case 'mur':
      return [
        { cle: 'p1', p: e.p1 },
        { cle: 'p2', p: e.p2 },
        ...(e.fleche ? [{ cle: 'arc' as const, p: sommetArc(e.p1, e.p2, e.fleche) }] : []),
      ];
    case 'fenetre':
    case 'porte':
    case 'garage':
    case 'escalier':
    case 'ligne':
      return [
        { cle: 'p1', p: e.p1 },
        { cle: 'p2', p: e.p2 },
      ];
    case 'cote': {
      const g = fois(gauche(direction(e.p1, e.p2)), e.decalage);
      return [
        { cle: 'p1', p: e.p1 },
        { cle: 'p2', p: e.p2 },
        { cle: 'decalage', p: ajouter(milieu(e.p1, e.p2), g) },
      ];
    }
    case 'escalier-tournant':
      return [{ cle: 'rayon', p: { x: e.centre.x + e.rayon, y: e.centre.y } }];
    case 'rectangle':
    case 'zone':
    case 'clipart':
      return [{ cle: 'coin', p: coinsRectangle(e.centre, e.largeur, e.hauteur, e.angle)[2]! }];
    case 'texte':
      return [];
  }
}

function appliquerPoignee(e: ElementPlan, cle: Poignee, p: Point, fleche?: number): ElementPlan {
  switch (e.type) {
    case 'fenetre':
    case 'porte':
    case 'garage': {
      const bouts = cle === 'p1' ? { p1: p } : { p2: p };
      return fleche === undefined ? { ...e, ...bouts } : { ...e, ...bouts, fleche };
    }
    case 'mur':
      if (cle === 'arc') return { ...e, fleche: flechePar(e.p1, e.p2, p) };
      return cle === 'p1' ? { ...e, p1: p } : { ...e, p2: p };
    case 'cote':
      if (cle === 'decalage') {
        const g = gauche(direction(e.p1, e.p2));
        return { ...e, decalage: (p.x - e.p1.x) * g.x + (p.y - e.p1.y) * g.y };
      }
      return cle === 'p1' ? { ...e, p1: p } : { ...e, p2: p };
    case 'escalier':
    case 'ligne':
      return cle === 'p1' ? { ...e, p1: p } : { ...e, p2: p };
    case 'escalier-tournant':
      return { ...e, rayon: Math.max(100, distance(e.centre, p)) };
    case 'image':
      if (cle === 'tourner') return tournerVers(e, p);
      if (cle === 'c0' || cle === 'c1' || cle === 'c2' || cle === 'c3') return agrandirParCoin(e, Number(cle[1]), p);
      return e;
    case 'rectangle':
    case 'zone':
    case 'clipart': {
      // Le coin opposé ne bouge pas ; on travaille dans le repère du rectangle (tourné).
      const fixe = coinsRectangle(e.centre, e.largeur, e.hauteur, e.angle)[0]!;
      const local = tourner(p, fixe, -e.angle);
      const largeur = Math.max(10, local.x - fixe.x);
      const hauteur = Math.max(10, local.y - fixe.y);
      const centre = tourner({ x: fixe.x + largeur / 2, y: fixe.y + hauteur / 2 }, fixe, e.angle);
      return { ...e, centre, largeur, hauteur };
    }
    case 'texte':
      return e;
  }
}

// ----- Choix d'un élément au clic -------------------------------------------------------------

/** Ordre de priorité au clic : ce qui est dessiné par-dessus d'abord. */
const PRIORITE: Record<ElementPlan['type'], number> = {
  texte: 0,
  cote: 1,
  ligne: 2,
  porte: 3,
  fenetre: 3,
  garage: 3,
  mur: 4,
  escalier: 5,
  'escalier-tournant': 5,
  rectangle: 6,
  zone: 7,
  clipart: 6,
  image: 8,
};

/** Boîte approximative d'un texte (pour le choisir au clic et l'entourer). */
export function boiteTexte(e: Extract<ElementPlan, { type: 'texte' }>, k: number): Boite {
  const taille = tailleTexte(e, k);
  const lignes = e.texte.split('\n');
  const l = Math.max(...lignes.map((x) => x.length), 1) * taille * 0.56;
  const h = lignes.length * taille * 1.2;
  return { x: e.position.x - l / 2, y: e.position.y - h / 2, l, h };
}

function distanceAuClic(p: Point, e: ElementPlan, k: number): number {
  if (e.type !== 'texte') return distanceElement(p, e);
  const b = boiteTexte(e, k);
  const local = tourner(p, e.position, -e.angle);
  const dx = Math.max(b.x - local.x, 0, local.x - (b.x + b.l));
  const dy = Math.max(b.y - local.y, 0, local.y - (b.y + b.h));
  return Math.hypot(dx, dy);
}

function elementSous(p: Point, page: PagePlan, k: number, tolerance: number): ElementPlan | null {
  let meilleur: ElementPlan | null = null;
  let ecart = Infinity;
  for (const e of page.elements) {
    if (e.type === 'image' && e.bloquee) continue; // le plan verrouillé ne se prend pas par erreur
    const d = distanceAuClic(p, e, k);
    if (d > tolerance) continue;
    // À priorité égale, le plus proche : au doigt (tolérance agrandie), un mur touché perdait
    // contre un mur voisin dessiné après lui (relecture du 9/11/2026). À distance égale, le
    // dernier dessiné (par-dessus) gagne, comme avant.
    if (!meilleur || PRIORITE[e.type] < PRIORITE[meilleur.type] || (PRIORITE[e.type] === PRIORITE[meilleur.type] && d <= ecart)) {
      meilleur = e;
      ecart = d;
    }
  }
  return meilleur;
}

/**
 * Points du dessin réel d'un élément : épaisseur d'un mur, battant d'une porte (des deux côtés),
 * cadre d'un texte. La poignée de rotation se place au-dessus d'eux, pas sur le dessin : placée
 * au-dessus du seul trait du milieu, elle retombait sur le mur, le battant ou le texte quand on
 * zoomait (relecture du 9/11/2026).
 */
function pointsDessines(e: ElementPlan, k: number): Point[] {
  if ((e.type === 'mur' || e.type === 'porte' || e.type === 'fenetre' || e.type === 'garage') && distance(e.p1, e.p2) > 0) {
    // Comme le dessin (rendu.ts) : l'épaisseur des deux côtés, plus le battant d'une porte
    // pivotante (sa largeur) ou double (la moitié), ou la profondeur d'une porte de garage, du seul
    // côté où elle s'ouvre. Fenêtre, porte coulissante ou simple ouverture : rien de plus.
    const longueur = distance(e.p1, e.p2);
    const ouverture =
      e.type === 'porte'
        ? e.modele === 'pivotante'
          ? longueur
          : e.modele === 'double'
            ? longueur / 2
            : 0
        : e.type === 'garage'
          ? Math.min(longueur, 2500)
          : 0;
    const demi = e.epaisseur / 2;
    const retournee = (e.type === 'porte' || e.type === 'garage') && e.retournee;
    const g = gauche(direction(e.p1, e.p2));
    const versGauche = fois(g, demi + (retournee ? 0 : ouverture));
    const versDroite = fois(g, demi + (retournee ? ouverture : 0));
    return pointsElement(e).flatMap((q) => [ajouter(q, versGauche), soustraire(q, versDroite)]);
  }
  if (e.type === 'texte') {
    const b = boiteTexte(e, k);
    return [
      { x: b.x, y: b.y },
      { x: b.x + b.l, y: b.y },
      { x: b.x, y: b.y + b.h },
      { x: b.x + b.l, y: b.y + b.h },
    ].map((q) => tourner(q, e.position, e.angle));
  }
  return pointsElement(e);
}

/** Contour de sélection d'un élément (SVG, en mm réels). */
function contourSelection(e: ElementPlan, k: number, px: number): string {
  const trait = `fill="none" stroke="var(--accent)" stroke-width="${2 * px}"`;
  const poly = (pts: Point[]) => `<polygon points="${pts.map((q) => `${q.x},${q.y}`).join(' ')}" ${trait}/>`;
  switch (e.type) {
    case 'mur': {
      const arc = arcDeMur(e.p1, e.p2, e.fleche);
      const d = arc
        ? `M${e.p1.x},${e.p1.y}A${arc.rayon},${arc.rayon} 0 ${arc.grand ? 1 : 0} ${arc.balayage} ${e.p2.x},${e.p2.y}`
        : `M${e.p1.x},${e.p1.y}L${e.p2.x},${e.p2.y}`;
      return `<path d="${d}" fill="none" stroke="var(--accent)" stroke-opacity="0.35" stroke-width="${e.epaisseur + 8 * px}" stroke-linecap="square"/>`;
    }
    case 'fenetre':
    case 'porte':
    case 'garage':
    case 'ligne':
    case 'cote': {
      const [a, b] =
        e.type === 'cote'
          ? [ajouter(e.p1, fois(gauche(direction(e.p1, e.p2)), e.decalage)), ajouter(e.p2, fois(gauche(direction(e.p1, e.p2)), e.decalage))]
          : [e.p1, e.p2];
      const largeur = 'epaisseur' in e && e.type !== 'ligne' ? e.epaisseur : 0;
      return `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="var(--accent)" stroke-opacity="0.35" stroke-width="${largeur + 10 * px}"/>`;
    }
    case 'escalier':
    case 'rectangle':
    case 'zone':
    case 'clipart':
    case 'image':
      return poly(
        pointsElement(e).length === 4 && e.type === 'escalier'
          ? [pointsElement(e)[0]!, pointsElement(e)[2]!, pointsElement(e)[3]!, pointsElement(e)[1]!]
          : pointsElement(e),
      );
    case 'escalier-tournant':
      return `<circle cx="${e.centre.x}" cy="${e.centre.y}" r="${e.rayon}" ${trait}/>`;
    case 'texte': {
      const b = boiteTexte(e, k);
      return poly(coinsRectangle(e.position, b.l + 6 * px, b.h + 6 * px, e.angle));
    }
  }
}

/** Lignes vertes : alignement en tirets (un peu prolongés), écarts égaux en cotes à côté de la rangée. */
function svgGuides(traits: readonly TraitGuide[], px: number): string {
  let svg = '';
  for (const t of traits) {
    const d = direction(t.a, t.b);
    if (t.type === 'alignement') {
      const a = ajouter(t.a, fois(d, -12 * px));
      const b = ajouter(t.b, fois(d, 12 * px));
      svg += `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="${VERT_GUIDES}" stroke-width="${1.2 * px}" stroke-dasharray="${5 * px} ${3 * px}"/>`;
      continue;
    }
    const g = fois(gauche(d), 14 * px);
    const a = ajouter(t.a, g);
    const b = ajouter(t.b, g);
    const tic = fois(gauche(d), 4 * px);
    svg +=
      `<g stroke="${VERT_GUIDES}" stroke-width="${1.5 * px}">` +
      `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}"/>` +
      [a, b].map((q) => `<line x1="${q.x - tic.x}" y1="${q.y - tic.y}" x2="${q.x + tic.x}" y2="${q.y + tic.y}"/>`).join('') +
      '</g>';
  }
  return svg;
}

// ----- Composant -------------------------------------------------------------------------------

interface Props {
  page: PagePlan;
  /** mm réels par mm de papier (taille des traits et des textes). */
  k: number;
  cleCadrage: string;
  surEchelle?: (echelle: number) => void;
  commandes?: (c: { ajuster: () => void; zoomer: (facteur: number) => void }) => void;
  /** Mesures à afficher dans la barre du bas (élément en cours de dessin ou sélectionné). */
  surMesures?: (m: Mesures | null) => void;
  /** Nombre de clics déjà faits avec l'outil (pour la consigne). */
  surClics?: (n: number) => void;
  /** Symboles posés sur la page (déjà dessinés). */
  symboles?: readonly SymboleDessine[];
  /** Symbole à poser : aperçu sous le pointeur, puis pose au clic (point visé, mm par pixel). */
  /** `p` : sur la grille et calé sur les lignes vertes ; `pointeur` : tel quel (côté du mur). */
  apercuPose?: (p: Point, mmParPixel: number, ctrl: boolean, pointeur: Point) => string | null;
  surPose?: (p: Point, mmParPixel: number, ctrl: boolean, pointeur: Point) => void;
  /**
   * Symbole (ou bloc) qu'on fait glisser, à sa place provisoire : raccroché au mur et rangé avec ses
   * voisins. Renvoie les symboles changés, déjà dessinés (vide : simple déplacement).
   */
  raccrocher?: (deplaces: SymbolePlace[], glisse: { vecteur: Point; pointeur: Point; saisi?: string }) => SymboleDessine[];
  /** Élément touché sans le faire glisser, ou choisis par un cadre : le panneau de droite s'ouvre. */
  surChoix?: () => void;
  /** Le symbole tenu en main se pose contre un mur : seuls ses voisins proches le calent. */
  poseMurale?: boolean;
  /** Ouvre le choix du circuit (double-clic sur un symbole, ou Ctrl relâché après plusieurs Ctrl + clic). */
  surMenuCircuit?: (x: number, y: number) => void;
  /** Clic droit sur un symbole posé : vrai si un menu s'est ouvert (sinon le symbole tourne). */
  surMenuSymbole?: (s: SymbolePlace, x: number, y: number) => boolean;
}

type Glisse =
  | { mode: 'vue'; x: number; y: number; vx: number; vy: number; bouge: boolean; droit?: boolean }
  // Doigt posé avec un outil ; « trace » : il glisse, l'élément va du point de départ au lever.
  | { mode: 'toucher'; bouge: boolean; depart: Point; ecran: { x: number; y: number }; trace: boolean }
  | { mode: 'cadre'; depart: Point; bouge: boolean; ajout: boolean; clavier: boolean }
  | { mode: 'deplacer'; depart: Point; bouge: boolean; saisi?: string; doigt?: boolean; seul?: string }
  | { mode: 'poignee'; id: string; cle: Poignee; bouge: boolean; depart: Point; doigt: boolean }
  // Poignée ronde de la sélection : on la fait tourner autour de son centre (angle de départ en degrés).
  | { mode: 'tourner'; centre: Point; depart: number; bouge: boolean; chacun: boolean };

/** Angle (degrés) du point p vu depuis c. */
const angleVers = (c: Point, p: Point) => (Math.atan2(p.y - c.y, p.x - c.x) * 180) / Math.PI;
/** Angle ramené entre -180 et 180. */
const normaliser = (a: number) => ((((a + 180) % 360) + 360) % 360) - 180;

export function CanevasPlan(props: Props) {
  const { page, k, cleCadrage, surEchelle, commandes, surMesures, surClics } = props;
  const symboles = props.symboles ?? AUCUN;
  const outil = useEtatPlan((e) => e.outil);
  const pose = useEtatPlan((e) => e.pose);
  // Redessine l'aperçu du symbole en main quand un clic droit le fait tourner.
  useEtatPlan((e) => e.rotationPose);
  const [pointPose, setPointPose] = useState<{ p: Point; pointeur: Point; ctrl: boolean } | null>(null);
  // Nom de pièce touché au clic droit : sa petite fenêtre (mesures, pose) s'ouvre aussitôt (15/12/2026).
  const [pieceOuverte, setPieceOuverte] = useState<string | null>(null);
  const selection = useEtatPlan((e) => e.selection);
  const grille = useEtatPlan((e) => e.grille);
  const voirFeuilles = useEtatPlan((e) => e.feuilles);
  const transparent = useEtatPlan((e) => e.transparent);
  const reglages = useEtatPlan((e) => e.reglages);
  const conteneur = useRef<HTMLDivElement>(null);
  const [vue, setVue] = useState<VuePlan>({ echelle: 0.08, x: 60, y: 60 });
  // Clics déjà faits avec l'outil : ils appartiennent à un outil et à une page, et sont donc
  // oubliés dès qu'on change d'outil ou de page (même au clic suivant, sans attendre).
  const [trace, setTrace] = useState<{ cle: string; points: Point[] }>({ cle: '', points: [] });
  const [curseur, setCurseur] = useState<Point | null>(null);
  const [cadre, setCadre] = useState<{ a: Point; b: Point } | null>(null);
  /** Changement en cours (déplacement ou poignée), appliqué au relâchement du bouton. */
  // Lignes vertes d'alignement du symbole qu'on déplace ou qu'on pose.
  const [guides, setGuides] = useState<TraitGuide[]>([]);
  const [apercu, setApercu] = useState<{
    vecteur?: Point;
    /** Symboles raccrochés au mur pendant le glissement (bloc formé…), à leur nouvelle place. */
    ranges?: readonly SymboleDessine[];
    /** Porte ou fenêtre qu'on fait glisser le long d'un mur, à sa place provisoire. */
    element?: ElementPlan;
    /** `fleche` : arrondi d'une porte ou d'une fenêtre dans un mur rond, recalculé. */
    poignee?: { id: string; cle: Poignee; p: Point; fleche?: number };
    /** Sélection qu'on fait tourner avec sa poignée ronde : autour de « centre », de « angle » degrés. */
    rotation?: { centre: Point; angle: number; chacun: boolean };
  } | null>(null);
  const [edition, setEdition] = useState<{ id: string; texte: string } | null>(null);
  const glisse = useRef<Glisse | null>(null);
  // Dernier Ctrl + clic sur un symbole (position à l'écran) : au relâchement de Ctrl, s'il y a
  // plusieurs symboles choisis, la fenêtre du circuit s'ouvre là.
  const ctrlChoix = useRef<{ x: number; y: number } | null>(null);
  /** Point du plan touché pour choisir un élément (le coin d'un mur…) : la vue le garde en vue. */
  const pointChoisi = useRef<Point | null>(null);
  const derniers = useRef({ symboles, surMenuCircuit: props.surMenuCircuit });
  derniers.current = { symboles, surMenuCircuit: props.surMenuCircuit };
  useEffect(() => {
    const relache = (e: KeyboardEvent) => {
      if (e.key !== 'Control' || !ctrlChoix.current) return;
      const { x, y } = ctrlChoix.current;
      ctrlChoix.current = null;
      const { symboles: s, surMenuCircuit } = derniers.current;
      const choisis = new Set(lireEtatPlan().selection);
      if (s.filter((d) => choisis.has(d.place.id)).length >= 2) surMenuCircuit?.(x, y);
    };
    window.addEventListener('keyup', relache);
    return () => window.removeEventListener('keyup', relache);
  }, []);
  /** Mur sur lequel la porte ou la fenêtre en cours est posée. */
  const murOuverture = useRef<Mur | null>(null);
  /** Premier point de la chaîne de murs en cours (la pièce est fermée quand on y revient). */
  const debutChaine = useRef<Point | null>(null);
  // Taille de la zone de dessin, suivie quand elle change (panneau replié, fenêtre agrandie) :
  // la grille couvre toujours toute la zone.
  const [taille, setTaille] = useState<{ width: number; height: number; left: number; top: number; ecran: string } | null>(null);
  useEffect(() => {
    const el = conteneur.current;
    if (!el) return;
    const suivre = new ResizeObserver(() => {
      const b = el.getBoundingClientRect();
      setTaille({ width: b.width, height: b.height, left: b.left, top: b.top, ecran: `${innerWidth}x${innerHeight}` });
    });
    suivre.observe(el);
    return () => suivre.disconnect();
  }, []);

  const cleTrace = `${outil}|${page.id}`;
  const clics = trace.cle === cleTrace ? trace.points : [];
  const setClics = (points: Point[]) => setTrace({ cle: cleTrace, points });
  const murs = useMemo(() => page.elements.filter((e): e is Mur => e.type === 'mur'), [page.elements]);
  const tousMurs = murs;
  /** Coins de la page, sauf ceux d'un élément (le mur dont on tire un bout ne s'aligne pas sur lui-même). */
  const coinsSauf = (id: string) =>
    page.elements
      .filter((e) => e.id !== id && ['mur', 'ligne', 'cote', 'rectangle', 'zone'].includes(e.type))
      .flatMap((e) => pointsElement(e));
  // Coins de la page pour les lignes vertes du dessin : bouts des murs, lignes, cotes, rectangles…
  const coins = useMemo(
    () => page.elements.filter((e) => ['mur', 'ligne', 'cote', 'rectangle', 'zone'].includes(e.type)).flatMap((e) => pointsElement(e)),
    [page.elements],
  );
  const choisis = useMemo(() => new Set(selection), [selection]);
  // Ce qui bouge quand on fait glisser la sélection : elle, plus tout le bloc de chaque symbole choisi.
  const deplaces = useMemo(() => {
    const blocs = new Set(symboles.filter((d) => choisis.has(d.place.id) && d.place.bloc).map((d) => d.place.bloc));
    if (!blocs.size) return choisis;
    return new Set([...choisis, ...symboles.filter((d) => d.place.bloc && blocs.has(d.place.bloc)).map((d) => d.place.id)]);
  }, [symboles, choisis]);
  // Poignée ronde au-dessus de la sélection (une image seule a déjà la sienne) : on la saisit et on
  // tourne, comme dans Visio. Un symbole seul tourne sur lui-même (un interrupteur reste contre son
  // mur) ; plusieurs éléments, ou tout un étage, tournent ensemble autour du milieu de la sélection.
  const poigneeRotation = useMemo(() => {
    if (outil || pose || !selection.length) return null;
    const elems = page.elements.filter((e) => choisis.has(e.id));
    const syms = symboles.filter((d) => choisis.has(d.place.id) && !d.place.verrouille);
    if (elems.length === 1 && !syms.length && elems[0]!.type === 'image') return null;
    const b = boiteDePoints([...elems.flatMap(pointsElement), ...syms.flatMap((d) => d.coins)]);
    if (!b) return null;
    // Que des symboles muraux (interrupteurs, prises…) : chacun tourne sur lui-même (son orientation
    // propre, gardée dans son bloc) ; sinon tout tourne ensemble autour du milieu.
    const chacun = !elems.length && syms.length > 0 && syms.every((d) => d.placable.mural);
    const centre =
      !elems.length && syms.length === 1
        ? chacun
          ? (syms[0]!.pivot ?? syms[0]!.place.position)
          : syms[0]!.place.position
        : { x: b.x + b.l / 2, y: b.y + b.h / 2 };
    const dessin = boiteDePoints([...elems.flatMap((e) => pointsDessines(e, k)), ...syms.flatMap((d) => d.coins)]) ?? b;
    const haut = { x: b.x + b.l / 2, y: Math.min(b.y, dessin.y) };
    // Au doigt, la poignée est plus loin : sa zone de prise (agrandie pour le doigt) couvrait le
    // milieu d'un mur choisi, qu'un toucher faisait tourner au lieu de le déplacer ou de l'ouvrir
    // (essai sur la tablette du 9/11/2026).
    return { centre, haut, chacun, p: { x: haut.x, y: haut.y - (28 * DOIGT) / vue.echelle } };
  }, [outil, pose, selection, page.elements, symboles, choisis, vue.echelle, k]);
  // Le panneau des propriétés (ou la colonne de gauche) s'ouvre et le plan rétrécit : s'il cachait
  // l'élément choisi, la vue glisse juste assez pour qu'on le voie encore.
  // Si la zone a aussi bougé à l'écran, le dessin reste d'abord où il était sous le doigt (côte à
  // côte, tablette couchée : le panneau qui s'ouvre au premier toucher rétrécit le schéma à gauche,
  // le plan glissait de 140 px vers la gauche et le toucher suivant de « Plusieurs » tombait à côté ;
  // essai du 15/11/2026). Pas au passage en côte à côte ni quand l'écran tourne : le plan change
  // alors de place exprès.
  const coteACote = useEtatPlan((e) => e.coteACote);
  const tailleAvant = useRef({ taille, coteACote });
  useEffect(() => {
    const { taille: avant, coteACote: avantCote } = tailleAvant.current;
    tailleAvant.current = { taille, coteACote };
    if (!avant || !taille) return;
    // Côte à côte ouvert ou fermé : ce qu'on voyait reste vu en entier, centré, dans la nouvelle zone
    // (essai Linux du 20/11/2026 : après « Tout voir », ouvrir le côte à côte coupait la droite du plan).
    if (avantCote !== coteACote && avant.width > 0 && avant.height > 0 && taille.width > 0 && taille.height > 0) {
      setVue((v) => {
        const l = avant.width / v.echelle;
        const h = avant.height / v.echelle;
        const cx = -v.x / v.echelle + l / 2;
        const cy = -v.y / v.echelle + h / 2;
        const echelle = Math.min(ECHELLE_PLAN_MAX, Math.max(ECHELLE_PLAN_MIN, Math.min(taille.width / l, taille.height / h)));
        return { ...v, echelle, x: taille.width / 2 - cx * echelle, y: taille.height / 2 - cy * echelle };
      });
      return;
    }
    const garderPlace = avantCote === coteACote && avant.ecran === taille.ecran;
    const decalX = garderPlace ? avant.left - taille.left : 0;
    const decalY = garderPlace ? avant.top - taille.top : 0;
    const memeTaille = avant.width === taille.width && avant.height === taille.height;
    const b = choisis.size
      ? boiteDePoints([
          ...symboles.filter((d) => choisis.has(d.place.id)).flatMap((d) => d.coins),
          ...page.elements.filter((e) => choisis.has(e.id)).flatMap(pointsElement),
        ])
      : null;
    if (!b || memeTaille) {
      if (decalX || decalY) setVue((v) => ({ ...v, x: v.x + decalX, y: v.y + decalY }));
      return;
    }
    // Élément choisi en le touchant : c'est l'endroit touché qui reste en vue (le coin d'un long mur,
    // vu de près), à au moins un quart de la largeur des bords, et non le début de l'élément.
    const t = pointChoisi.current;
    const tol = TOLERANCE / vue.echelle;
    if (t && t.x >= b.x - tol && t.x <= b.x + b.l + tol && t.y >= b.y - tol && t.y <= b.y + b.h + tol) {
      const garder = (ecran: number, longueur: number) => Math.min(Math.max(ecran, longueur / 4), (longueur * 3) / 4) - ecran;
      setVue((v0) => {
        const v = { ...v0, x: v0.x + decalX, y: v0.y + decalY };
        const dx = avant.width !== taille.width ? garder(v.x + t.x * v.echelle, taille.width) : 0;
        const dy = avant.height !== taille.height ? garder(v.y + t.y * v.echelle, taille.height) : 0;
        return dx || dy || decalX || decalY ? { ...v, x: v.x + dx, y: v.y + dy } : v0;
      });
      return;
    }
    const marge = 24;
    const glisser = (debut: number, fin: number, longueur: number) =>
      fin > longueur - marge ? Math.max(longueur - marge - fin, marge - debut) : debut < marge ? marge - debut : 0;
    setVue((v0) => {
      const v = { ...v0, x: v0.x + decalX, y: v0.y + decalY };
      const dx = glisser(v.x + b.x * v.echelle, v.x + (b.x + b.l) * v.echelle, taille.width);
      const dy = glisser(v.y + b.y * v.echelle, v.y + (b.y + b.h) * v.echelle, taille.height);
      return dx || dy || decalX || decalY ? { ...v, x: v.x + dx, y: v.y + dy } : v0;
    });
  }, [taille]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Symboles qu'on fait glisser, raccrochés au mur (un seul symbole, ou un seul bloc). */
  const raccrochage = (v: Point, vecteur: Point, depart: Point, saisi?: string): SymboleDessine[] => {
    const bougent = symboles.filter((d) => deplaces.has(d.place.id) && !d.place.verrouille);
    if (!props.raccrocher || !bougent.length || page.elements.some((e) => deplaces.has(e.id))) return [];
    const bloc = bougent[0]!.place.bloc;
    if (bougent.length > 1 && !bougent.every((d) => d.place.bloc === bloc)) return [];
    return props.raccrocher(
      bougent.map((d) => ({ ...d.place, position: ajouter(d.place.position, v) })),
      { vecteur, pointeur: ajouter(dansLeSymbole(depart, bougent.find((d) => d.place.id === saisi) ?? bougent[0]!), vecteur), saisi },
    );
  };

  useEffect(() => surClics?.(clics.length), [clics.length, surClics]);

  // Échap : arrête le dessin en cours, puis l'outil, puis vide la sélection.
  useEffect(() => {
    const surTouche = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || edition) return;
      if (clics.length) setClics([]);
      else if (lireEtatPlan().outil || lireEtatPlan().pose) choisirOutilPlan(null);
      else selectionnerPlan([]);
    };
    window.addEventListener('keydown', surTouche);
    return () => window.removeEventListener('keydown', surTouche);
  }, [clics.length, edition]);

  const ajuster = useCallback(() => {
    const el = conteneur.current;
    if (!el) return;
    const { width, height } = el.getBoundingClientRect();
    // Page vide : on voit tout de suite la feuille A4 où commencer.
    const k = page.echelle.automatique ? 50 : Math.max(1, page.echelle.valeur);
    const b = boitePage(page, true, derniers.current.symboles) ?? {
      ...(page.feuille ?? { x: 0, y: 0 }),
      l: ZONE_PLAN.A4.l * k,
      h: ZONE_PLAN.A4.h * k,
    };
    const marge = 1000;
    const l = Math.max(b.l, 3000) + 2 * marge;
    const h = Math.max(b.h, 2000) + 2 * marge;
    const echelle = Math.min(ECHELLE_PLAN_MAX, Math.max(ECHELLE_PLAN_MIN, Math.min(width / l, height / h)));
    const cx = b.x + b.l / 2;
    const cy = b.y + b.h / 2;
    setVue({ echelle, x: width / 2 - cx * echelle, y: height / 2 - cy * echelle });
  }, [page]);

  const ajusterRef = useRef(ajuster);
  ajusterRef.current = ajuster;
  useLayoutEffect(() => {
    ajusterRef.current();
  }, [cleCadrage]);

  const zoomer = useCallback((facteur: number, cx?: number, cy?: number) => {
    const r = conteneur.current?.getBoundingClientRect();
    const px = cx ?? (r ? r.width / 2 : 0);
    const py = cy ?? (r ? r.height / 2 : 0);
    setVue((v) => {
      const echelle = Math.min(ECHELLE_PLAN_MAX, Math.max(ECHELLE_PLAN_MIN, v.echelle * facteur));
      const f = echelle / v.echelle;
      return { echelle, x: px - (px - v.x) * f, y: py - (py - v.y) * f };
    });
  }, []);

  useLayoutEffect(() => surEchelle?.(vue.echelle), [vue.echelle, surEchelle]);
  useEffect(() => commandes?.({ ajuster, zoomer }), [ajuster, zoomer, commandes]);

  useEffect(() => {
    const el = conteneur.current;
    if (!el) return;
    const surMolette = (evt: WheelEvent) => {
      evt.preventDefault();
      const r = el.getBoundingClientRect();
      zoomer(Math.exp(-evt.deltaY * 0.0015), evt.clientX - r.left, evt.clientY - r.top);
    };
    el.addEventListener('wheel', surMolette, { passive: false });
    return () => el.removeEventListener('wheel', surMolette);
  }, [zoomer]);

  const versPlan = (evt: { clientX: number; clientY: number }): Point => {
    const r = conteneur.current!.getBoundingClientRect();
    return { x: (evt.clientX - r.left - vue.x) / vue.echelle, y: (evt.clientY - r.top - vue.y) / vue.echelle };
  };

  /**
   * Point visé, après aimantation (extrémités de murs, grille, Ctrl = droit, mur des ouvertures).
   * `bout` : bout d'un mur (ou d'une ligne, d'une cote) qu'on tire par sa poignée ; il se cale comme
   * pendant le dessin, depuis l'autre bout (`depart`), sans s'aimanter à lui-même (`sauf`).
   */
  /**
   * Porte ou fenêtre déplacée en entier, centrée près de `centre` : posée sur l'axe du mur droit le plus
   * proche (même largeur, dans son alignement, sans dépasser les bouts du mur), de 5 cm en 5 cm avec
   * la grille. Aucun mur assez proche : null.
   */
  const ouvertureSurMur = <E extends Extract<ElementPlan, { type: 'porte' | 'fenetre' | 'garage' }>>(o: E, centre: Point): E | null => {
    const proche = murProche(centre, murs, AIMANT_MUR_OUVERTURE / vue.echelle);
    if (!proche) return null;
    const { mur } = proche;
    const long = distance(mur.p1, mur.p2);
    const l = distance(o.p1, o.p2);
    if (long < 1 || l < 1) return null;
    let d = direction(mur.p1, mur.p2);
    let s = (centre.x - mur.p1.x) * d.x + (centre.y - mur.p1.y) * d.y;
    if (lireEtatPlan().collerGrille) s = Math.round(s / (PAS_GRILLE / 2)) * (PAS_GRILLE / 2);
    s = long > l ? Math.min(Math.max(s, l / 2), long - l / 2) : long / 2;
    const c = ajouter(mur.p1, fois(d, s));
    // Elle garde son sens (charnières, côté d'ouverture) quand c'est possible.
    const avant = direction(o.p1, o.p2);
    if (d.x * avant.x + d.y * avant.y < 0) d = fois(d, -1);
    return { ...o, p1: ajouter(c, fois(d, -l / 2)), p2: ajouter(c, fois(d, l / 2)), epaisseur: mur.epaisseur };
  };

  const aimanter = (brut: Point, ctrl: boolean, avecMurs = true, bout?: { depart: Point; sauf: string }): Point => {
    const { collerGrille, collerMurs } = lireEtatPlan();
    const precedent = bout ? bout.depart : clics[clics.length - 1];
    const murs = bout ? tousMurs.filter((m) => m.id !== bout.sauf) : tousMurs;
    // Ctrl, ou trait presque droit (mur, ligne, cote) : bien horizontal ou vertical.
    const redresse =
      !!precedent && (ctrl || ((!!bout || outil === 'mur' || outil === 'ligne' || outil === 'cote') && presqueDroit(brut, precedent)));
    let p = redresse ? droit(brut, precedent!) : brut;
    const ouvrant = outil === 'fenetre' || outil === 'porte' || outil === 'garage';
    if (ouvrant) {
      // Porte, fenêtre : toujours posées sur l'axe d'un mur (droit ou rond).
      const mur = (clics.length ? murOuverture.current : null) ?? murProche(p, murs, AIMANT_MUR / vue.echelle, true)?.mur;
      if (mur) {
        let q = projeterSurMur(p, mur).point;
        if (collerGrille) q = projeterSurMur(aimanterGrille(q, PAS_GRILLE / 2), mur).point;
        return q;
      }
    }
    if (collerMurs && avecMurs) {
      // Trait redressé : il reste droit, il ne s'accroche qu'au bout d'un mur qui est dans son alignement
      // (sinon, un mur du bas qui dépasse de 10 cm rendrait le mur de travers).
      const aligne = (q: Point) => !!precedent && (Math.abs(q.x - precedent.x) < 0.5 || Math.abs(q.y - precedent.y) < 0.5);
      const ext = extremiteProche(
        p,
        redresse
          ? murs.map((m) => ({ ...m, p1: aligne(m.p1) ? m.p1 : { x: NaN, y: NaN }, p2: aligne(m.p2) ? m.p2 : { x: NaN, y: NaN } }))
          : murs,
        AIMANT_MUR / vue.echelle,
      );
      if (ext) {
        const droitJusque = aligne(ext);
        setGuides(droitJusque ? traitDroit(precedent!, ext) : []);
        return ext;
      }
      // Bout de mur près d'un autre mur : il s'arrête pile contre lui (pour fermer une pièce). Trait
      // droit : là où son prolongement croise l'autre mur ; sinon, sur l'axe du mur le plus proche.
      if (bout || outil === 'mur' || outil === 'ligne') {
        const tol = AIMANT_MUR / vue.echelle;
        let contre: Point | null = null;
        if (redresse) {
          let d = tol;
          for (const m of murs) {
            if (m.fleche) continue;
            const x = croisement(precedent!, p, m.p1, m.p2);
            if (x && distance(x, p) <= d) [d, contre] = [distance(x, p), x];
          }
        } else {
          const proche = murProche(p, murs, tol);
          contre = proche?.projection.point ?? null;
          // Sur un mur bien droit, le point avance de 10 cm en 10 cm le long du mur (grille).
          if (contre && proche && collerGrille) {
            const g = aimanterGrille(contre, PAS_GRILLE);
            if (Math.abs(proche.mur.p1.x - proche.mur.p2.x) < 0.5) contre = { x: proche.mur.p1.x, y: g.y };
            else if (Math.abs(proche.mur.p1.y - proche.mur.p2.y) < 0.5) contre = { x: g.x, y: proche.mur.p1.y };
          }
        }
        if (contre) {
          contre = { x: Math.round(contre.x * 1000) / 1000, y: Math.round(contre.y * 1000) / 1000 };
          setGuides(redresse ? traitDroit(precedent!, contre) : []);
          return contre;
        }
      }
    }
    if (collerGrille) {
      const g = aimanterGrille(p, PAS_GRILLE);
      p = redresse ? (p.y === precedent!.y ? { x: g.x, y: p.y } : { x: p.x, y: g.y }) : g;
    }
    // Lignes vertes : même x ou même y qu'un coin de la page ou un point de la chaîne en cours
    // (pour fermer une pièce bien d'équerre). Un trait redressé ne se cale que le long de sa direction.
    const horizontal = redresse && p.y === precedent!.y;
    const res = guidesPoint(p, bout ? coinsSauf(bout.sauf) : [...coins, ...clics], AIMANT_GUIDES / vue.echelle, {
      x: !redresse || horizontal,
      y: !redresse || !horizontal,
    });
    const q = ajouter(p, res.correction);
    // Trait redressé : une ligne verte le long du trait montre qu'il est bien droit.
    setGuides(redresse ? [...traitDroit(precedent!, q), ...res.traits] : res.traits);
    return q;
  };

  /**
   * Ligne verte le long d'un trait bien horizontal ou vertical, prolongée loin de part et d'autre :
   * elle montre son niveau (alignement avec les autres murs, d'un bout à l'autre de l'écran).
   */
  const traitDroit = (a: Point, b: Point): TraitGuide[] => {
    if (distance(a, b) < 1e-6) return [];
    const d = direction(a, b);
    const l = 3000 / vue.echelle;
    return [{ type: 'alignement', a: ajouter(a, fois(d, -l)), b: ajouter(b, fois(d, l)) }];
  };

  /** Point de pose d'un symbole : sur la grille, puis calé sur les lignes vertes d'alignement. */
  const caler = (brut: Point): Point => {
    const q = lireEtatPlan().collerGrille ? aimanterGrille(brut, PAS_GRILLE) : brut;
    const tous = symboles.map((d) => d.place.position);
    const res = guidesSymboles([q], props.poseMurale ? proches(tous, [q]) : tous, AIMANT_GUIDES / vue.echelle);
    setGuides(res.traits);
    return ajouter(q, res.correction);
  };

  const terminerTexte = (id: string, texte: string) => {
    setEdition(null);
    const e = page.elements.find((x) => x.id === id);
    if (!e || e.type !== 'texte') return;
    if (!texte.trim()) modifierPage((p) => ({ ...p, elements: p.elements.filter((x) => x.id !== id) }));
    else if (texte !== e.texte) remplacerElement({ ...e, texte });
  };

  const clicOutil = (p: Point) => {
    if (!outil) return;
    const pts = [...clics, p];
    if (outil === 'mur' && clics.length === 0) debutChaine.current = p;
    if (outil === 'mur' && clics.length === 1) {
      // Mur enchaîné : on repart de la fin ; un clic sur le même point arrête la chaîne, et la
      // chaîne s'arrête d'elle-même quand elle revient à son point de départ (pièce fermée).
      if (distance(clics[0]!, p) < 1) return setClics([]);
      ajouterElements([elementOutil('mur', pts, reglages)!]);
      const ferme = !!debutChaine.current && distance(debutChaine.current, p) < 1;
      return setClics(ferme ? [] : [p]);
    }
    if ((outil === 'fenetre' || outil === 'porte' || outil === 'garage') && clics.length === 0) {
      murOuverture.current = murProche(p, murs, AIMANT_MUR / vue.echelle, true)?.mur ?? null;
    }
    if (pts.length < CLICS[outil]) return setClics(pts);
    const e = elementOutil(outil, pts, reglages, murOuverture.current);
    murOuverture.current = null;
    setClics([]);
    if (!e || (e.type !== 'texte' && boiteDePoints(pointsElement(e))!.l + boiteDePoints(pointsElement(e))!.h < 1)) return;
    ajouterElements([e]);
    if (e.type === 'texte' && (e.texte === 'Texte' || e.texte === t('Texte'))) {
      selectionnerPlan([e.id]);
      choisirOutilPlan(null);
      // Après le clic (qui donne le clavier au plan), sinon la case se refermerait aussitôt.
      window.setTimeout(() => setEdition({ id: e.id, texte: '' }), 0);
    }
  };

  /** Clic d'un outil ou d'un symbole à poser ; faux sinon. */
  const poser = (p: Point, ctrl: boolean): boolean => {
    if (outil) {
      clicOutil(aimanter(p, ctrl));
      return true;
    }
    if (pose) {
      props.surPose?.(caler(p), 1 / vue.echelle, ctrl, p);
      return true;
    }
    return false;
  };

  const debut = (evt: EvtPointeur<HTMLDivElement>) => {
    if (edition) return;
    // Le clavier revient au plan (Échap, Suppr, flèches), même après une saisie dans le panneau.
    conteneur.current?.focus({ preventScroll: true });
    const p = versPlan(evt);
    if (evt.button === 1 || evt.button === 2) {
      glisse.current = { mode: 'vue', x: evt.clientX, y: evt.clientY, vx: vue.x, vy: vue.y, bouge: false, droit: evt.button === 2 };
      evt.currentTarget.setPointerCapture(evt.pointerId);
      return;
    }
    if (evt.button !== 0) return;
    // Au doigt, le point est posé au lever : un appui long ou deux doigts ne posent rien.
    // Le stylet (S Pen) aussi : poser, glisser, lever trace le mur (essai sur la tablette du
    // 13/11/2026 : comme une souris, le trait du stylet ne dessinait rien).
    if ((evt.pointerType === 'touch' || evt.pointerType === 'pen') && (outil || pose)) {
      const depart = outil ? aimanter(p, false) : p;
      glisse.current = { mode: 'toucher', bouge: false, depart, ecran: { x: evt.clientX, y: evt.clientY }, trace: false };
      setCurseur(outil ? depart : null);
      setPointPose(pose ? { p: caler(p), pointeur: p, ctrl: false } : null);
      return;
    }
    if (poser(p, evt.ctrlKey)) return;
    const tol = TOLERANCE / vue.echelle;
    // Poignée ronde de la sélection : la faire tourner (comme dans Visio).
    // Au doigt, la zone de la poignée est large : un symbole, un texte, une cote, une ligne ou une
    // ouverture (pas choisis) juste sous le doigt passent avant elle, sauf dans le rond dessiné.
    // Les surfaces (pièce, mur, image…) ne comptent pas : sinon la poignée posée sur une pièce ne se
    // saisissait plus (relecture du 9/11/2026). À la souris, rien ne change.
    const dansRond = !!poigneeRotation && distance(poigneeRotation.p, p) * vue.echelle <= 7 * DOIGT;
    const toucheAutre =
      evt.pointerType === 'touch' &&
      !dansRond &&
      (() => {
        const proche = tol / 4;
        const sym = symboleSous(p, symboles, proche)?.place;
        const el = sym ? null : elementSous(p, page, k, proche);
        const dessus = el && ['texte', 'cote', 'ligne', 'porte', 'fenetre', 'garage'].includes(el.type) ? el : null;
        const x = sym ?? dessus;
        return !!x && !choisis.has(x.id);
      })();
    if (poigneeRotation && !toucheAutre && distance(poigneeRotation.p, p) <= tol * 1.5) {
      glisse.current = {
        mode: 'tourner',
        centre: poigneeRotation.centre,
        depart: angleVers(poigneeRotation.centre, p),
        bouge: false,
        chacun: poigneeRotation.chacun,
      };
      evt.currentTarget.setPointerCapture(evt.pointerId);
      return;
    }
    // Poignée de l'élément sélectionné ?
    if (selection.length === 1) {
      const e = page.elements.find((x) => x.id === selection[0]);
      // La plus proche : sur un mur court, le bout p1 prenait tout (relecture du 9/11/2026).
      const h =
        e &&
        poignees(e, 1 / vue.echelle)
          .filter((q) => distance(q.p, p) <= tol)
          .sort((a, b) => distance(a.p, p) - distance(b.p, p))[0];
      if (e && h) {
        glisse.current = { mode: 'poignee', id: e.id, cle: h.cle, bouge: false, depart: p, doigt: evt.pointerType === 'touch' };
        evt.currentTarget.setPointerCapture(evt.pointerId);
        return;
      }
    }
    const sous = symboleSous(p, symboles, tol)?.place;
    // Domotique : « ce bouton commande quoi ? », chaque toucher coche ou décoche un point.
    if (sous && (toucherPendantLiaison(sous.id) || toucherPendantRelation(sous.id))) return;
    // Mode « Relier » : un toucher à côté d'un symbole ne prend pas le mur.
    const e = sous ?? (lireEtatPlan().relation ? null : elementSous(p, page, k, tol));
    pointChoisi.current = e ? p : null;
    if (e) {
      const ajout = evt.ctrlKey || evt.shiftKey || lireEtatPlan().multiple;
      if (sous && evt.ctrlKey) ctrlChoix.current = { x: evt.clientX, y: evt.clientY };
      // Commande complète pas encore attribuée (2D… 2x2D) : un clic la choisit toute ; un 2e clic,
      // sans glisser, sur un de ses symboles ne choisit plus que lui (pour le déplacer seul).
      const groupe = sous ? saCommande(e.id) : [e.id];
      const toutLeGroupe = groupe.length > 1 && selection.length === groupe.length && groupe.every((x) => choisis.has(x));
      if (ajout)
        selectionnerPlan(choisis.has(e.id) ? selection.filter((x) => !groupe.includes(x)) : [...new Set([...selection, ...groupe])]);
      else if (!choisis.has(e.id)) selectionnerPlan(groupe);
      glisse.current = {
        mode: 'deplacer',
        depart: p,
        bouge: false,
        saisi: sous?.id,
        doigt: evt.pointerType === 'touch',
        seul: !ajout && toutLeGroupe ? e.id : undefined,
      };
    } else {
      glisse.current = {
        mode: 'cadre',
        depart: p,
        bouge: false,
        ajout: evt.ctrlKey || evt.shiftKey || lireEtatPlan().multiple,
        clavier: evt.ctrlKey || evt.shiftKey,
      };
    }
    evt.currentTarget.setPointerCapture(evt.pointerId);
  };

  const bouger = (evt: EvtPointeur<HTMLDivElement>) => {
    const p = versPlan(evt);
    const g = glisse.current;
    if (!g) {
      setCurseur(outil ? aimanter(p, evt.ctrlKey) : null);
      setPointPose(pose ? { p: caler(p), pointeur: p, ctrl: evt.ctrlKey } : null);
      if (!pose && !outil && guides.length) setGuides([]);
      return;
    }
    if (g.mode === 'toucher') {
      // Mur, ligne, cote, rectangle, porte… au doigt : poser, glisser, lever. Le tracé part toujours
      // de l'endroit où le doigt s'est posé (une chaîne de murs en cours est abandonnée).
      if (!g.trace && outil && CLICS[outil] === 2 && Math.hypot(evt.clientX - g.ecran.x, evt.clientY - g.ecran.y) > SEUIL_TRACE) {
        g.trace = true;
        murOuverture.current =
          outil === 'fenetre' || outil === 'porte' || outil === 'garage'
            ? (murProche(g.depart, murs, AIMANT_MUR / vue.echelle, true)?.mur ?? null)
            : null;
        debutChaine.current = g.depart;
        setClics([g.depart]);
        return;
      }
      setCurseur(outil ? aimanter(p, false) : null);
      setPointPose(pose ? { p: caler(p), pointeur: p, ctrl: false } : null);
      return;
    }
    if (g.mode === 'vue') {
      const dx = evt.clientX - g.x;
      const dy = evt.clientY - g.y;
      if (Math.abs(dx) + Math.abs(dy) > 3) g.bouge = true;
      if (g.bouge) setVue((v) => ({ ...v, x: g.vx + dx, y: g.vy + dy }));
      return;
    }
    if (g.mode === 'cadre') {
      if (distance(g.depart, p) * vue.echelle > 4) g.bouge = true;
      if (g.bouge) setCadre({ a: g.depart, b: p });
      return;
    }
    if (g.mode === 'tourner') {
      // Par crans de 15° (droits à 90°) ; Ctrl ou Alt : librement, degré par degré.
      const brut = normaliser(angleVers(g.centre, p) - g.depart);
      const angle = evt.ctrlKey || evt.altKey ? Math.round(brut) : Math.round(brut / 15) * 15;
      if (angle !== 0) g.bouge = true;
      setApercu({ rotation: { centre: g.centre, angle, chacun: g.chacun } });
      return;
    }
    if (g.mode === 'deplacer') {
      let v = soustraire(p, g.depart);
      if (evt.ctrlKey) v = Math.abs(v.x) >= Math.abs(v.y) ? { x: v.x, y: 0 } : { x: 0, y: v.y };
      if (lireEtatPlan().collerGrille) v = aimanterGrille(v, PAS_GRILLE);
      // Au doigt, un léger tremblement (moins de 10 points, mesuré avant la grille) ne déplace rien :
      // le toucher ouvre le panneau, comme voulu (relecture du 9/11/2026).
      const seuil = g.doigt ? 10 : 3;
      if ((g.doigt ? distance(p, g.depart) : Math.hypot(v.x, v.y)) * vue.echelle > seuil || g.bouge) g.bouge = true;
      if (!g.bouge) return;
      // Porte ou fenêtre seule : elle glisse le long du mur le plus proche (droite, sur son axe), ou
      // passe sur un autre mur ; loin de tout mur, elle se déplace librement.
      const seul = deplaces.size === 1 ? page.elements.find((x) => deplaces.has(x.id)) : undefined;
      if (seul && (seul.type === 'porte' || seul.type === 'fenetre' || seul.type === 'garage') && !seul.fleche && !evt.ctrlKey) {
        const posee = ouvertureSurMur(seul, ajouter(milieu(seul.p1, seul.p2), soustraire(p, g.depart)));
        if (posee) {
          setGuides([]);
          setApercu({ element: posee });
          return;
        }
      }
      // Lignes vertes : les symboles déplacés se calent sur les autres (alignés, à égale distance).
      const bouges = symboles.filter((d) => deplaces.has(d.place.id) && !d.place.verrouille).map((d) => d.place.position);
      const tousFixes = symboles.filter((d) => !deplaces.has(d.place.id) || d.place.verrouille).map((d) => d.place.position);
      const muraux = symboles.filter((d) => deplaces.has(d.place.id)).every((d) => d.placable.mural);
      const cale = (w: Point, tol: number) => {
        const ici = bouges.map((q) => ajouter(q, w));
        return guidesSymboles(ici, muraux ? proches(tousFixes, ici) : tousFixes, tol);
      };
      let res = cale(v, AIMANT_GUIDES / vue.echelle);
      let c = res.correction;
      // Ctrl (déplacement droit) : seulement le long du sens choisi.
      if (evt.ctrlKey) {
        c = v.y === 0 ? { x: c.x, y: 0 } : { x: 0, y: c.y };
        res = cale(ajouter(v, c), 0);
      }
      // Près d'un mur ou d'un autre interrupteur : il s'y range (bloc serré), on le voit tout de suite.
      const ranges = evt.ctrlKey ? [] : raccrochage(ajouter(v, c), soustraire(p, g.depart), g.depart, g.saisi);
      setGuides(ranges.length ? [] : res.traits);
      setApercu({ vecteur: ajouter(v, c), ranges });
      return;
    }
    // Poignée : au doigt, un léger tremblement ne modifie pas l'élément (le toucher ouvre le panneau).
    if (!g.bouge && distance(p, g.depart) * vue.echelle <= (g.doigt ? 10 : 0)) return;
    g.bouge = true;
    const { collerGrille, collerMurs } = lireEtatPlan();
    const autres = murs.filter((m) => m.id !== g.id);
    const e = page.elements.find((x) => x.id === g.id);
    // Bout d'un mur, d'une ligne ou d'une cote : redressé, calé sur les autres murs et les lignes
    // vertes, comme pendant le dessin (pour rallonger un mur jusqu'à un autre et fermer la pièce).
    if (e && (e.type === 'mur' || e.type === 'ligne' || e.type === 'cote') && (g.cle === 'p1' || g.cle === 'p2')) {
      const q = aimanter(p, evt.ctrlKey, true, { depart: g.cle === 'p1' ? e.p2 : e.p1, sauf: e.id });
      setApercu({ poignee: { id: g.id, cle: g.cle, p: q } });
      return;
    }
    // Bout d'une porte ou d'une fenêtre : il glisse le long de son mur, comme pendant la pose
    // (sans s'accrocher aux coins des murs ni à la grille du plan, qui le faisaient sauter).
    if (e && (e.type === 'porte' || e.type === 'fenetre' || e.type === 'garage') && (g.cle === 'p1' || g.cle === 'p2')) {
      const fixe = g.cle === 'p1' ? e.p2 : e.p1;
      const mur = murProche(fixe, murs, e.epaisseur, true)?.mur;
      if (mur) {
        let q = projeterSurMur(p, mur).point;
        if (collerGrille) q = projeterSurMur(aimanterGrille(q, PAS_GRILLE / 2), mur).point;
        const fleche = mur.fleche ? flecheOuverture(g.cle === 'p1' ? q : e.p1, g.cle === 'p1' ? e.p2 : q, mur) : undefined;
        setApercu({ poignee: { id: g.id, cle: g.cle, p: q, fleche } });
        return;
      }
    }
    // Image : libre, sans grille ni murs (on la cale à l'œil sur le dessin).
    if (e?.type === 'image') {
      setApercu({ poignee: { id: g.id, cle: g.cle, p } });
      return;
    }
    let q = p;
    const ext = collerMurs && g.cle !== 'arc' && g.cle !== 'decalage' ? extremiteProche(p, autres, AIMANT_MUR / vue.echelle) : null;
    if (ext) q = ext;
    else if (collerGrille && g.cle !== 'arc') q = aimanterGrille(p, PAS_GRILLE / (g.cle === 'decalage' ? 2 : 1));
    setApercu({ poignee: { id: g.id, cle: g.cle, p: q } });
  };

  /** Clic droit (ou appui long au doigt) sans bouger, ou bouton du milieu (droit = false). */
  const actionDroite = (evt: { clientX: number; clientY: number }, droit?: boolean) => {
    if (clics.length) setClics([]);
    else if (pose && droit) tournerPose();
    else if (outil || pose) choisirOutilPlan(null);
    else if (droit) {
      const p = versPlan(evt);
      const tol = TOLERANCE / vue.echelle;
      const s = symboleSous(p, symboles, tol)?.place;
      // Appareil du schéma : menu pour changer son type (applique, spot, prise avec ou sans terre…),
      // comme dans le schéma, avec un bouton pour le tourner. Autres objets : tournés d'un quart de tour.
      if (s && props.surMenuSymbole?.(s, evt.clientX, evt.clientY)) return;
      const e = s ?? elementSous(p, page, k, tol);
      // Nom d'une pièce (texte entre des murs) : choix de la pose (encastrée ou apparente) et mesures,
      // au lieu de le tourner (point 7 du 15/12/2026).
      if (!s && e && 'type' in e && e.type === 'texte' && tailleDessinee(page, e.position)) {
        selectionnerPlan([e.id]);
        setPieceOuverte(e.id);
        return;
      }
      if (e) tournerAuClicDroit(e.id);
    }
  };

  // Au doigt : deux doigts déplacent et zooment, un appui long fait comme le clic droit.
  useGestesTactiles(conteneur, {
    annuler: () => {
      if (glisse.current?.mode === 'toucher' && glisse.current.trace) setClics([]);
      glisse.current = null;
      setCadre(null);
      setGuides([]);
    },
    deplacer: (dx, dy) => setVue((v) => ({ ...v, x: v.x + dx, y: v.y + dy })),
    zoomer,
    appuiLong: (x, y) => actionDroite({ clientX: x, clientY: y }, true),
    // Sans outil, le doigt maintenu sur un élément sert à le déplacer (tourner : boutons du panneau).
    accepteAppuiLong: () => !!(lireEtatPlan().outil || lireEtatPlan().pose),
  });

  const fin = (evt: EvtPointeur<HTMLDivElement>) => {
    const g = glisse.current;
    glisse.current = null;
    if (guides.length && !pose) setGuides([]);
    if (!g) return;
    if (g.mode === 'toucher') {
      if (g.trace) {
        clicOutil(aimanter(versPlan(evt), false));
        // Mur tracé au doigt : pas de chaîne, le prochain mur part de là où le doigt se posera.
        if (outil === 'mur') setClics([]);
        return;
      }
      poser(versPlan(evt), false);
      return;
    }
    if (g.mode === 'vue') {
      // Clic droit sans bouger : arrête le dessin en cours (fin d'une chaîne de murs) ; sinon,
      // sur un symbole ou un objet (voiture, texte…), le tourne d'un quart de tour.
      if (!g.bouge) actionDroite(evt, g.droit);
      return;
    }
    if (g.mode === 'cadre') {
      setCadre(null);
      if (!g.bouge) {
        // Clic dans le vide : la sélection est vidée, même en mode « Plusieurs » (sa remarque du
        // 5/12/2026 au soir : la bande « Point choisi » ne partait plus) ; Ctrl ou Maj la gardent.
        if (!g.clavier) selectionnerPlan([]);
        return;
      }
      const p = versPlan(evt);
      const x1 = Math.min(g.depart.x, p.x);
      const x2 = Math.max(g.depart.x, p.x);
      const y1 = Math.min(g.depart.y, p.y);
      const y2 = Math.max(g.depart.y, p.y);
      const dedans = page.elements
        .filter((e) => !(e.type === 'image' && (e.fond || e.bloquee)))
        .filter((e) => pointsElement(e).every((q) => q.x >= x1 && q.x <= x2 && q.y >= y1 && q.y <= y2))
        .map((e) => e.id);
      for (const d of symboles) {
        if (d.coins.every((q) => q.x >= x1 && q.x <= x2 && q.y >= y1 && q.y <= y2)) dedans.push(d.place.id);
      }
      selectionnerPlan(g.ajout ? [...new Set([...selection, ...dedans])] : dedans);
      if (dedans.length) props.surChoix?.();
      return;
    }
    const a = apercu;
    setApercu(null);
    if (g.mode === 'deplacer' && !g.bouge && g.seul) selectionnerPlan([g.seul]);
    if (g.mode === 'deplacer' && !g.bouge) props.surChoix?.();
    if (g.mode === 'deplacer' && a?.element && g.bouge) remplacerElement(a.element);
    if (g.mode === 'deplacer' && a?.vecteur && g.bouge) {
      const ids = deplaces;
      const v = a.vecteur;
      // Rangé contre le mur (bloc formé, voisins poussés) : les places vues pendant le glissement.
      const ranges = new Map((a.ranges ?? []).map((d) => [d.place.id, d.place]));
      modifierPage((pg) =>
        siChange(pg, {
          ...pg,
          elements: pg.elements.map((e) => (ids.has(e.id) ? deplacerElement(e, v) : e)),
          symboles: pg.symboles.map((x) => {
            const r = ranges.get(x.id);
            if (r) return r;
            if (!ids.has(x.id) || x.verrouille) return x;
            return { ...x, position: ajouter(x.position, v) };
          }),
        }),
      );
    }
    // Poignée de rotation touchée sans bouger : comme un toucher sur l'élément.
    if (g.mode === 'tourner' && !g.bouge) props.surChoix?.();
    if (g.mode === 'tourner') {
      const rot = a?.rotation;
      if (rot && rot.angle !== 0) {
        const tourne = (deg: number) => (((deg + rot.angle) % 360) + 360) % 360;
        if (rot.chacun)
          modifierPage((pg) => ({
            ...pg,
            symboles: pg.symboles.map((x) => {
              if (!choisis.has(x.id) || x.verrouille) return x;
              const { orientation: _o, ...sans } = x;
              const o = normaliser((x.orientation ?? 0) + rot.angle);
              return garderAuMur(pg, x, o ? { ...sans, orientation: o } : sans);
            }),
          }));
        else
          modifierPage((pg) => ({
            ...pg,
            elements: pg.elements.map((e) => (choisis.has(e.id) ? tournerElementAutour(e, rot.centre, rot.angle) : e)),
            symboles: pg.symboles.map((x) =>
              choisis.has(x.id) && !x.verrouille
                ? { ...x, position: tourner(x.position, rot.centre, rot.angle), rotation: tourne(x.rotation) }
                : x,
            ),
          }));
      }
      return;
    }
    if (g.mode === 'poignee') setGuides([]);
    // Poignée touchée sans bouger : comme un toucher sur l'élément, le panneau de droite s'ouvre.
    // Au doigt, les poignées sont plus grandes : celle du milieu d'un mur choisi prenait tout
    // toucher au milieu du mur, qui n'ouvrait plus rien (essai sur la tablette du 9/11/2026).
    if (g.mode === 'poignee' && !g.bouge) props.surChoix?.();
    if (g.mode === 'poignee' && a?.poignee) {
      const e = page.elements.find((x) => x.id === a.poignee!.id);
      if (e) remplacerElement(appliquerPoignee(e, a.poignee.cle, a.poignee.p, a.poignee.fleche));
    }
  };

  const doubleClic = (evt: EvtSouris<HTMLDivElement>) => {
    // Mode « Relier » : deux touchers rapides sur la même lampe l'ajoutent puis la retirent, rien d'autre.
    if (outil || lireEtatPlan().relation) return;
    const s = symboleSous(versPlan(evt), symboles, TOLERANCE / vue.echelle)?.place;
    if (s) {
      if (!choisis.has(s.id)) selectionnerPlan(saCommande(s.id));
      props.surMenuCircuit?.(evt.clientX, evt.clientY);
      return;
    }
    const e = elementSous(versPlan(evt), page, k, TOLERANCE / vue.echelle);
    if (e?.type === 'texte') setEdition({ id: e.id, texte: e.texte });
  };

  // Page telle qu'elle apparaît pendant un déplacement ou le tirage d'une poignée.
  const elementsVus = useMemo(() => {
    if (!apercu) return page.elements;
    const posee = apercu.element;
    if (posee) return page.elements.map((e) => (e.id === posee.id ? posee : e));
    if (apercu.vecteur) return page.elements.map((e) => (choisis.has(e.id) ? deplacerElement(e, apercu.vecteur!) : e));
    const rot = apercu.rotation;
    if (rot) return page.elements.map((e) => (choisis.has(e.id) ? tournerElementAutour(e, rot.centre, rot.angle) : e));
    const h = apercu.poignee!;
    return page.elements.map((e) => (e.id === h.id ? appliquerPoignee(e, h.cle, h.p, h.fleche) : e));
  }, [page.elements, apercu, choisis]);

  const svgPage = useMemo(
    () => elementsVersSvg(edition ? elementsVus.filter((e) => e.id !== edition.id) : elementsVus, { k, transparent }),
    [elementsVus, k, transparent, edition],
  );

  // Aperçu de l'élément en cours de dessin.
  const enCours = outil && curseur && clics.length > 0 ? elementOutil(outil, [...clics, curseur], reglages, murOuverture.current) : null;
  const svgEnCours = enCours ? elementsVersSvg([enCours], { k }) : '';

  // Symboles posés (ceux qu'on déplace suivent le pointeur) et symbole à poser.
  const vecteur = apercu?.vecteur;
  const bouge = (d: SymboleDessine) => !!vecteur && deplaces.has(d.place.id) && !d.place.verrouille;
  const ranges = useMemo(() => new Map((apercu?.ranges ?? []).map((d) => [d.place.id, d])), [apercu]);
  /** Symbole tel qu'on le voit pendant le glissement : rangé, déplacé, ou à sa place. */
  const vu = (d: SymboleDessine): { svg: string; coins: readonly Point[] } => {
    const r = ranges.get(d.place.id);
    if (r) return r;
    const rot = apercu?.rotation;
    if (rot && choisis.has(d.place.id) && !d.place.verrouille) {
      // Chacun sur lui-même (autour de son rond) ou tous ensemble autour du milieu.
      const c = rot.chacun ? (d.pivot ?? d.place.position) : rot.centre;
      return {
        svg: `<g transform="rotate(${rot.angle} ${c.x} ${c.y})">${d.svg}</g>`,
        coins: d.coins.map((q) => tourner(q, c, rot.angle)),
      };
    }
    if (!bouge(d)) return d;
    return {
      svg: `<g transform="translate(${vecteur!.x} ${vecteur!.y})">${d.svg}</g>`,
      coins: d.coins.map((q) => ajouter(q, vecteur!)),
    };
  };
  const svgSymboles = useMemo(
    () => symboles.map((d) => vu(d).svg).join(''),
    [symboles, vecteur, deplaces, ranges, apercu?.rotation, choisis],
  );
  const svgPose = pose && pointPose ? (props.apercuPose?.(pointPose.p, 1 / vue.echelle, pointPose.ctrl, pointPose.pointeur) ?? '') : '';

  // Mesures pour la barre du bas.
  const choisi = selection.length === 1 ? elementsVus.find((e) => e.id === selection[0]) : undefined;
  const symboleChoisi = selection.length === 1 ? symboles.find((d) => d.place.id === selection[0]) : undefined;
  const aMesurer = enCours ?? choisi ?? null;
  const cleMesures = aMesurer
    ? JSON.stringify(mesures(aMesurer))
    : symboleChoisi
      ? JSON.stringify({ angle: symboleChoisi.place.rotation })
      : '';
  useEffect(() => {
    surMesures?.(cleMesures ? (JSON.parse(cleMesures) as Mesures) : null);
  }, [cleMesures, surMesures]);

  const px = 1 / vue.echelle;
  const contours =
    elementsVus
      .filter((e) => choisis.has(e.id))
      .map((e) => contourSelection(e, k, px))
      .join('') +
    symboles
      .filter((d) => deplaces.has(d.place.id))
      .map((d) => {
        const pts = vu(d)
          .coins.map((q) => `${q.x},${q.y}`)
          .join(' ');
        // Les autres symboles du bloc : entourés en pointillé fin (ils bougent avec lui).
        if (!choisis.has(d.place.id))
          return `<polygon points="${pts}" fill="none" stroke="var(--accent)" stroke-width="${px}" stroke-dasharray="${2 * px} ${2 * px}"/>`;
        return `<polygon points="${pts}" fill="none" stroke="var(--accent)" stroke-width="${2 * px}" stroke-dasharray="${d.place.verrouille ? `${3 * px} ${2 * px}` : 'none'}"/>`;
      })
      .join('');
  const poigneesVues = choisi ? poignees(choisi, px) : [];

  // Grille : traits tous les 100 mm, plus marqués tous les mètres (seulement si assez écartés).
  const r = taille;
  const visible = r
    ? { x: -vue.x / vue.echelle, y: -vue.y / vue.echelle, l: r.width / vue.echelle, h: r.height / vue.echelle }
    : { x: 0, y: 0, l: 0, h: 0 };
  const finVisible = PAS_GRILLE * vue.echelle >= 6;
  // Feuilles A4 et A3 (comme Trikker) : où dessiner, à 1:50 (ou à l'échelle choisie).
  // Seulement à l'écran, jamais imprimées.
  // Symboles entiers comptés : le cadre devient rouge si l'un d'eux sort de la feuille.
  const boitePlan = useMemo(() => boitePage(page, false, symboles), [page, symboles]);
  // Le point qu'on dessine (ou le bout de mur qu'on tire) compte aussi : on voit tout de suite si
  // on sort de la feuille.
  const pointEnCours = apercu?.poignee?.p ?? (outil && clics.length ? curseur : null);
  const boiteDessin = pointEnCours
    ? boiteDePoints([
        ...(boitePlan
          ? [
              { x: boitePlan.x, y: boitePlan.y },
              { x: boitePlan.x + boitePlan.l, y: boitePlan.y + boitePlan.h },
            ]
          : []),
        pointEnCours,
      ])
    : boitePlan;
  const echelleFeuilles = page.echelle.automatique ? 50 : Math.max(1, page.echelle.valeur);
  // Coin des feuilles : fixe (page créée ici), sinon coin du dessin ; page vide : toujours visibles.
  const coinFeuilles = page.feuille ?? (boiteDessin ? { x: boiteDessin.x, y: boiteDessin.y } : { x: 0, y: 0 });
  const feuilles =
    voirFeuilles && coinFeuilles
      ? (['A4', 'A3'] as const).map((format) => {
          const l = ZONE_PLAN[format].l * echelleFeuilles;
          const h = ZONE_PLAN[format].h * echelleFeuilles;
          const depasse =
            !!boiteDessin &&
            boiteDessin.l + boiteDessin.h > 1 &&
            (boiteDessin.x < coinFeuilles.x - 0.5 ||
              boiteDessin.y < coinFeuilles.y - 0.5 ||
              boiteDessin.x + boiteDessin.l > coinFeuilles.x + l + 0.5 ||
              boiteDessin.y + boiteDessin.h > coinFeuilles.y + h + 0.5);
          return { format, x: coinFeuilles.x, y: coinFeuilles.y, l, h, depasse };
        })
      : [];

  const textEdite = edition ? page.elements.find((e) => e.id === edition.id) : undefined;
  // Nom de pièce choisi seul : petite règle pour ses mesures (métré, 13/12/2026).
  const nomPiece =
    !edition && !outil && !pose && !apercu && selection.length === 1
      ? page.elements.find((e): e is Extract<ElementPlan, { type: 'texte' }> => e.id === selection[0] && e.type === 'texte')
      : undefined;
  const boiteNom = nomPiece ? boiteTexte(nomPiece, k) : null;

  return (
    <div
      ref={conteneur}
      className={`canevas canevas-plan${outil || pose ? ' en-dessin' : ''}`}
      onPointerDown={debut}
      onPointerMove={bouger}
      onPointerUp={fin}
      onPointerLeave={() => {
        if (glisse.current) return;
        setGuides([]);
        setCurseur(null);
        setPointPose(null);
      }}
      onDoubleClick={doubleClic}
      onContextMenu={(e) => e.preventDefault()}
      tabIndex={-1}
      data-testid="canevas-plan"
    >
      <svg width="100%" height="100%" role="img" aria-label={t('Plan de position : {titre}', { titre: page.titre })}>
        <defs>
          <pattern id="grille-fine" width={PAS_GRILLE} height={PAS_GRILLE} patternUnits="userSpaceOnUse">
            <path d={`M${PAS_GRILLE} 0L0 0 0 ${PAS_GRILLE}`} fill="none" stroke="var(--grille)" strokeWidth={px} />
          </pattern>
          <pattern id="grille-metre" width={1000} height={1000} patternUnits="userSpaceOnUse">
            <path d="M1000 0L0 0 0 1000" fill="none" stroke="var(--axe)" strokeWidth={px} />
          </pattern>
        </defs>
        <g transform={`translate(${vue.x} ${vue.y}) scale(${vue.echelle})`}>
          {grille && (
            <>
              {finVisible && <rect x={visible.x} y={visible.y} width={visible.l} height={visible.h} fill="url(#grille-fine)" />}
              <rect x={visible.x} y={visible.y} width={visible.l} height={visible.h} fill="url(#grille-metre)" />
            </>
          )}
          {feuilles.map((r) => (
            <g
              key={r.format}
              stroke={r.depasse ? ROUGE_FEUILLE : COULEUR_FEUILLE[r.format]}
              fill="none"
              strokeWidth={(r.depasse ? 2.5 : 1.2) * px}
              data-feuille={r.format}
              data-depasse={r.depasse || undefined}
            >
              <rect x={r.x} y={r.y} width={r.l} height={r.h} strokeDasharray={`${8 * px} ${5 * px}`} />
              <text
                x={r.x + r.l - 4 * px}
                y={r.y + r.h - 4 * px}
                fill={r.depasse ? ROUGE_FEUILLE : COULEUR_FEUILLE[r.format]}
                stroke="none"
                fontSize={12 * px}
                textAnchor="end"
                fontFamily="'Inter Variable', Inter, Arial, sans-serif"
              >
                {r.depasse
                  ? t('Le plan sort de la feuille {format} à 1:{echelleFeuilles}', { format: r.format, echelleFeuilles })
                  : t('{format} à 1:{echelleFeuilles}', { format: r.format, echelleFeuilles })}
              </text>
            </g>
          ))}
          <g dangerouslySetInnerHTML={{ __html: svgPage }} />
          <g dangerouslySetInnerHTML={{ __html: svgSymboles }} />
          {svgPose && <g opacity={0.6} dangerouslySetInnerHTML={{ __html: svgPose }} />}
          <g dangerouslySetInnerHTML={{ __html: contours }} />
          {svgEnCours && <g opacity={0.75} dangerouslySetInnerHTML={{ __html: svgEnCours }} />}
          {/* Lignes vertes par-dessus le mur en cours : on voit qu'il est bien droit. */}
          {(pose ? !!svgPose : !!vecteur || !!outil || !!apercu?.poignee) && (
            <g dangerouslySetInnerHTML={{ __html: svgGuides(guides, px) }} />
          )}
          {outil && clics.length > 0 && curseur && (
            <line
              x1={clics[clics.length - 1]!.x}
              y1={clics[clics.length - 1]!.y}
              x2={curseur.x}
              y2={curseur.y}
              stroke="var(--orange)"
              strokeWidth={1.2 * px}
              strokeDasharray={`${4 * px} ${3 * px}`}
            />
          )}
          {outil && clics.map((c, i) => <circle key={i} cx={c.x} cy={c.y} r={3.5 * px} fill="var(--orange)" />)}
          {outil && curseur && (
            <g stroke="var(--orange)" strokeWidth={1.2 * px}>
              <line x1={curseur.x - 8 * px} y1={curseur.y} x2={curseur.x + 8 * px} y2={curseur.y} />
              <line x1={curseur.x} y1={curseur.y - 8 * px} x2={curseur.x} y2={curseur.y + 8 * px} />
            </g>
          )}
          {choisi?.type === 'image' && (
            <line
              x1={milieu(poigneesVues[0]!.p, poigneesVues[1]!.p).x}
              y1={milieu(poigneesVues[0]!.p, poigneesVues[1]!.p).y}
              x2={poigneesVues[4]!.p.x}
              y2={poigneesVues[4]!.p.y}
              stroke="var(--accent)"
              strokeWidth={1.5 * px}
            />
          )}
          {poigneesVues.map((h) =>
            h.cle === 'tourner' ? (
              <circle
                key={h.cle}
                cx={h.p.x}
                cy={h.p.y}
                r={6 * px}
                fill="var(--surface)"
                stroke="var(--accent)"
                strokeWidth={1.5 * px}
                className="poignee-plan"
              >
                <title>{t('Tourner l’image')}</title>
              </circle>
            ) : (
              <rect
                key={h.cle}
                x={h.p.x - 4 * px}
                y={h.p.y - 4 * px}
                width={8 * px}
                height={8 * px}
                fill="var(--surface)"
                stroke="var(--accent)"
                strokeWidth={1.5 * px}
                className="poignee-plan"
              />
            ),
          )}
          {poigneeRotation &&
            (() => {
              // Pendant qu'on tourne, la poignée suit la sélection et l'angle s'affiche à côté.
              const rot = apercu?.rotation;
              const tourne = (q: Point) => (rot ? tourner(q, rot.centre, rot.angle) : q);
              const h = tourne(poigneeRotation.p);
              const b = tourne(poigneeRotation.haut);
              return (
                <g data-poignee-rotation="">
                  <line x1={b.x} y1={b.y} x2={h.x} y2={h.y} stroke="var(--accent)" strokeWidth={1.5 * px} />
                  <circle
                    cx={h.x}
                    cy={h.y}
                    r={7 * px}
                    fill="var(--surface)"
                    stroke="var(--accent)"
                    strokeWidth={2 * px}
                    className="poignee-plan"
                  >
                    <title>{t('Tourner : glisser (crans de 15°, Ctrl : librement)')}</title>
                  </circle>
                  <path
                    d={`M${h.x - 3 * px} ${h.y - 1 * px}A${3.2 * px} ${3.2 * px} 0 1 1 ${h.x + 1 * px} ${h.y + 3 * px}`}
                    fill="none"
                    stroke="var(--accent)"
                    strokeWidth={1.4 * px}
                    pointerEvents="none"
                  />
                  {rot && (
                    <text
                      x={h.x + 12 * px}
                      y={h.y + 4 * px}
                      fontSize={13 * px}
                      fill="var(--accent)"
                      fontFamily="'Inter Variable', Inter, Arial, sans-serif"
                      pointerEvents="none"
                    >
                      {`${rot.angle > 0 ? '+' : ''}${rot.angle}°`}
                    </text>
                  )}
                </g>
              );
            })()}
          {cadre && (
            <rect
              x={Math.min(cadre.a.x, cadre.b.x)}
              y={Math.min(cadre.a.y, cadre.b.y)}
              width={Math.abs(cadre.b.x - cadre.a.x)}
              height={Math.abs(cadre.b.y - cadre.a.y)}
              fill="var(--accent-fond)"
              fillOpacity={0.4}
              stroke="var(--accent)"
              strokeWidth={px}
              strokeDasharray={`${4 * px} ${3 * px}`}
            />
          )}
        </g>
      </svg>
      {edition && textEdite?.type === 'texte' && (
        <textarea
          className="edition-texte-plan"
          autoFocus
          aria-label={t('Texte')}
          value={edition.texte}
          style={{
            left: vue.x + textEdite.position.x * vue.echelle,
            top: vue.y + textEdite.position.y * vue.echelle,
            fontSize: Math.max(12, tailleTexte(textEdite, k) * vue.echelle),
          }}
          onPointerDown={(e) => e.stopPropagation()}
          onChange={(e) => setEdition({ ...edition, texte: e.target.value })}
          onBlur={() => terminerTexte(edition.id, edition.texte)}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || !e.shiftKey))) {
              e.preventDefault();
              terminerTexte(edition.id, edition.texte);
            }
          }}
        />
      )}
      {nomPiece && boiteNom && (
        <MesurePiece
          key={nomPiece.id + (pieceOuverte === nomPiece.id ? '-ouverte' : '')}
          ouvertDepart={pieceOuverte === nomPiece.id}
          e={nomPiece}
          page={page}
          gauche={vue.x + (nomPiece.position.x + (nomPiece.angle ? Math.max(boiteNom.l, boiteNom.h) : boiteNom.l) / 2) * vue.echelle + 6}
          haut={vue.y + nomPiece.position.y * vue.echelle}
          largeurZone={conteneur.current?.clientWidth ?? 0}
          hauteurZone={conteneur.current?.clientHeight ?? 0}
        />
      )}
    </div>
  );
}
