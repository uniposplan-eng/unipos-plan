// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Dessin d'une page du plan de position en SVG (texte), en mm réels. Le même dessin sert à
// l'écran, à l'impression et aux images de contrôle.
//
// Les épaisseurs de trait et la taille des textes sont données en mm « sur papier » puis
// multipliées par `k`, le nombre de mm réels par mm de papier (k = 50 pour une échelle 1:50).

import type { ElementPlan, PagePlan, Point } from '../modele/plan';
import type { Format } from '../impression/pages';
import { clipart } from './cliparts';
import { MILIEU_LETTRES } from '../symboles/constantes';
import {
  ajouter,
  arcDeMur,
  boiteDePoints,
  direction,
  distance,
  fois,
  gauche,
  milieu,
  pointsElement,
  soustraire,
  type Boite,
} from './geometrie';

export const COULEURS_PLAN = {
  mur: '#c3c3c3',
  contour: '#262626',
  fin: '#8c8c8c',
  trait: '#111111',
} as const;

/** Tailles des textes (mm sur papier) : petit, moyen, grand. */
export const TAILLES_TEXTE = { 1: 2.5, 2: 4, 3: 6 } as const;

const TRAIT_CONTOUR = 0.25;
const TRAIT_FIN = 0.18;
const TRAIT_BATTANT = 0.45;
const POLICE = "'Inter Variable', Inter, Arial, sans-serif";

// ----- Échelle --------------------------------------------------------------------------------

/**
 * Place disponible pour le plan sur une feuille paysage (mm) : zone utile de l'impression
 * (impression/pages.ts : feuille moins cadre, cartouche et marges) moins la ligne du titre.
 */
export const ZONE_PLAN: Record<Format, { l: number; h: number }> = {
  A4: { l: 277, h: 155 },
  A3: { l: 400, h: 242 },
};

/** Échelles proposées (1:20 … 1:1000). */
export const ECHELLES = [20, 25, 50, 75, 100, 125, 150, 200, 250, 300, 400, 500, 750, 1000] as const;

/** Contour d'un symbole dessiné sur le plan (mm réels) : son dessin et son repère écrit. */
export interface ContourSymbole {
  coins: readonly Point[];
  cadreRepere?: { x1: number; y1: number; x2: number; y2: number };
}

/**
 * Cadre du dessin ; l'image de fond verrouillée n'y compte que si `avecFond` (« Tout voir »).
 * Avec `dessins` (symboles dessinés), tout le dessin des symboles et leurs repères y comptent, pas
 * seulement leur centre : sinon un symbole posé au bord sortait à moitié de la feuille A4 ou A3, et
 * était coupé à l'impression (retour de l'utilisateur du 15/11/2026).
 */
export function boitePage(page: PagePlan, avecFond = false, dessins?: readonly ContourSymbole[]): Boite | null {
  const elements = avecFond ? page.elements : page.elements.filter((e) => !(e.type === 'image' && e.fond));
  const contours = (dessins ?? []).flatMap((d) => [
    ...d.coins,
    ...(d.cadreRepere
      ? [
          { x: d.cadreRepere.x1, y: d.cadreRepere.y1 },
          { x: d.cadreRepere.x2, y: d.cadreRepere.y2 },
        ]
      : []),
  ]);
  return boiteDePoints([...elements.flatMap(pointsAvecEpaisseur), ...page.symboles.map((s) => s.position), ...contours]);
}

/**
 * Points d'un élément, épaisseur comprise : un mur est dessiné à moitié de chaque côté de son axe
 * (plus le trait noir). Sans cela, la face extérieure des murs du bord était coupée à l'impression.
 */
function pointsAvecEpaisseur(e: ElementPlan): Point[] {
  const points = pointsElement(e);
  if (e.type !== 'mur' && e.type !== 'fenetre' && e.type !== 'porte' && e.type !== 'garage') return points;
  const d = e.epaisseur / 2 + 20;
  return points.flatMap((p) => [
    { x: p.x - d, y: p.y - d },
    { x: p.x + d, y: p.y + d },
  ]);
}

/**
 * Feuille A4 ou A3 telle qu'on la voit sur le plan (cadre bleu ou violet) : à 1:50, ou à l'échelle
 * choisie ; son coin est celui fixé pour la page, sinon le coin du dessin.
 */
export function feuilleDuPlan(page: PagePlan, format: Format, dessins?: readonly ContourSymbole[]): Boite {
  const echelle = page.echelle.automatique ? 50 : Math.max(1, page.echelle.valeur);
  const b = boitePage(page, false, dessins);
  const coin = page.feuille ?? (b ? { x: b.x, y: b.y } : { x: 0, y: 0 });
  return { x: coin.x, y: coin.y, l: ZONE_PLAN[format].l * echelle, h: ZONE_PLAN[format].h * echelle };
}

/**
 * Échelle automatique : le plan remplit la feuille choisie (A4 ou A3), à l'échelle entière juste
 * au-dessus (ex. 1:63), sans arrondir à une échelle « ronde » qui laissait un tiers de la feuille
 * vide. 1:50 si la page est vide. Les échelles rondes restent proposées en échelle choisie.
 */
export function echelleAutomatique(boite: Boite | null, format: Format = 'A4'): number {
  if (!boite || (boite.l < 1 && boite.h < 1)) return 50;
  const zone = ZONE_PLAN[format];
  const k = Math.max(boite.l / zone.l, boite.h / zone.h) * 1.02;
  return Math.max(1, Math.ceil(k));
}

/**
 * Échelle qui fixe la taille des symboles en vrai (mm de la maison) : celle d'une feuille A4, arrondie à
 * une échelle ronde en automatique (avec 25 % de marge au-dessus de 1:50). Elle ne dépend pas du format imprimé : sur une A3, le plan grandit
 * et les symboles grandissent avec lui (blocs et écarts au mur restent les mêmes).
 * Seul le dessin de la maison (murs, portes, lignes…) compte, pas les symboles : sinon, sur une page
 * sans murs, les premiers symboles posés étaient minuscules (1:20) puis tous grandissaient d'un coup
 * (1:50) quand un symbole posé plus loin agrandissait le cadre (retour de l'utilisateur du 20/11/2026).
 */
export function echelleSymboles(page: PagePlan): number {
  if (!page.echelle.automatique) return Math.max(1, page.echelle.valeur);
  const k = echelleAutomatique(boitePage({ ...page, symboles: [] }), 'A4');
  // Une maison qui dépasse un peu la feuille (jusqu'à 25 %) garde la taille d'en dessous : sinon,
  // de 1:53 à 1:75, les symboles grandissaient d'un coup de moitié et n'avaient plus la taille de
  // ceux des autres pages (sa demande du 17/12/2026 : « garde la même taille » ; elle ne change que
  // pour un plan beaucoup plus grand).
  return ECHELLES.find((e) => e * (e >= 50 ? 1.25 : 1) >= k) ?? Math.ceil(k / 100) * 100;
}

/** Nombre de mm réels par mm de papier pour cette page (`dessins` : symboles entiers comptés). */
export function echellePage(page: PagePlan, format: Format = 'A4', dessins?: readonly ContourSymbole[]): number {
  return page.echelle.automatique ? echelleAutomatique(boitePage(page, false, dessins), format) : Math.max(1, page.echelle.valeur);
}

// ----- Petits outils SVG ----------------------------------------------------------------------

const n = (v: number) => String(Math.round(v * 100) / 100);
const pt = (p: Point) => `${n(p.x)},${n(p.y)}`;
export const echapper = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function ligne(a: Point, b: Point, couleur: string, epaisseur: number, extra = ''): string {
  return `<line x1="${n(a.x)}" y1="${n(a.y)}" x2="${n(b.x)}" y2="${n(b.y)}" stroke="${couleur}" stroke-width="${n(epaisseur)}"${extra}/>`;
}

function polygone(points: readonly Point[], attributs: string): string {
  return `<polygon points="${points.map(pt).join(' ')}" ${attributs}/>`;
}

/** Rectangle « posé » sur le segment a → b, d'une largeur donnée (centré sur le segment). */
function bande(a: Point, b: Point, largeur: number): Point[] {
  const v = fois(gauche(direction(a, b)), largeur / 2);
  return [ajouter(a, v), ajouter(b, v), soustraire(b, v), soustraire(a, v)];
}

function cheminMur(e: Extract<ElementPlan, { type: 'mur' }>): string {
  const arc = arcDeMur(e.p1, e.p2, e.fleche);
  if (!arc) return `M${pt(e.p1)}L${pt(e.p2)}`;
  return `M${pt(e.p1)}A${n(arc.rayon)},${n(arc.rayon)} 0 ${arc.grand ? 1 : 0} ${arc.balayage} ${pt(e.p2)}`;
}

/**
 * Murs droits de même épaisseur qui se touchent bout à bout : un seul tracé, coins taillés en onglet.
 * Avec un tracé par mur, le bout carré d'un mur en biais dépassait de l'angle (porte d'entrée de
 * plan d’un client, 29/10/2026). Les murs ronds restent seuls.
 */
function cheminsMurs(murs: readonly Extract<ElementPlan, { type: 'mur' }>[]): { d: string; e: number }[] {
  const cle = (p: Point) => `${Math.round(p.x)},${Math.round(p.y)}`;
  const droits = murs.filter((m) => !arcDeMur(m.p1, m.p2, m.fleche) && distance(m.p1, m.p2) > 0.5);
  const libres = new Set(droits);
  const chemins = murs.filter((m) => !droits.includes(m)).map((m) => ({ d: cheminMur(m), e: m.epaisseur }));
  // Mur libre de même épaisseur qui touche le point p (et l'autre bout de ce mur).
  const suivant = (p: Point, e: number): Point | null => {
    for (const m of libres) {
      if (m.epaisseur !== e) continue;
      const autre = cle(m.p1) === cle(p) ? m.p2 : cle(m.p2) === cle(p) ? m.p1 : null;
      if (autre) {
        libres.delete(m);
        return autre;
      }
    }
    return null;
  };
  for (const depart of droits) {
    if (!libres.has(depart)) continue;
    libres.delete(depart);
    const points = [depart.p1, depart.p2];
    for (let p = suivant(points.at(-1)!, depart.epaisseur); p; p = suivant(points.at(-1)!, depart.epaisseur)) points.push(p);
    for (let p = suivant(points[0]!, depart.epaisseur); p; p = suivant(points[0]!, depart.epaisseur)) points.unshift(p);
    const ferme = points.length > 3 && cle(points[0]!) === cle(points.at(-1)!);
    const corps = (ferme ? points.slice(0, -1) : points).map((p, i) => `${i ? 'L' : 'M'}${pt(p)}`).join('');
    chemins.push({ d: corps + (ferme ? 'Z' : ''), e: depart.epaisseur });
  }
  return chemins;
}

/** Pointe de flèche pleine en b, venant de a. */
function pointe(a: Point, b: Point, taille: number, couleur: string): string {
  const d = direction(a, b);
  const g = gauche(d);
  const base = soustraire(b, fois(d, taille));
  return polygone([b, ajouter(base, fois(g, taille * 0.4)), soustraire(base, fois(g, taille * 0.4))], `fill="${couleur}"`);
}

// ----- Éléments -------------------------------------------------------------------------------

type Ouvrant = { p1: Point; p2: Point; epaisseur: number; fleche?: number };

/**
 * Décalage perpendiculaire au mur en un point de l'ouverture, côté gauche de p1 → p2 : le long du
 * rayon pour un mur rond (la porte suit l'arrondi), sinon perpendiculaire au mur droit.
 */
function normale(o: Ouvrant, p: Point): Point {
  const g = gauche(direction(o.p1, o.p2));
  const arc = o.fleche ? arcDeMur(o.p1, o.p2, o.fleche) : null;
  if (!arc) return g;
  const r = direction(arc.centre, p);
  return r.x * g.x + r.y * g.y >= 0 ? r : fois(r, -1);
}

/** Trait de a à b, droit, ou en arc parallèle à celui de l'ouverture (décalé de `ecart` vers la gauche). */
function bordOuvrant(o: Ouvrant, ecart: number, attributs: string): string {
  const a = ajouter(o.p1, fois(normale(o, o.p1), ecart));
  const b = ajouter(o.p2, fois(normale(o, o.p2), ecart));
  const arc = o.fleche ? arcDeMur(o.p1, o.p2, o.fleche) : null;
  if (!arc) return `<line x1="${n(a.x)}" y1="${n(a.y)}" x2="${n(b.x)}" y2="${n(b.y)}" ${attributs}/>`;
  const r = distance(arc.centre, a);
  return `<path d="M${pt(a)}A${n(r)},${n(r)} 0 ${arc.grand ? 1 : 0} ${arc.balayage} ${pt(b)}" fill="none" ${attributs}/>`;
}

/** Ouverture dans un mur : on efface le mur, puis on redessine ses deux tableaux (bords). */
function ouverture(o: Ouvrant, k: number): string {
  const largeur = o.epaisseur + TRAIT_CONTOUR * k * 1.2;
  const masque = o.fleche
    ? bordOuvrant(o, 0, `stroke="#ffffff" stroke-width="${n(largeur + TRAIT_CONTOUR * k)}"`)
    : polygone(bande(o.p1, o.p2, largeur), 'fill="#ffffff"');
  const bord = (p: Point) => {
    const v = fois(normale(o, p), o.epaisseur / 2);
    return ligne(ajouter(p, v), soustraire(p, v), COULEURS_PLAN.contour, TRAIT_CONTOUR * k);
  };
  return masque + bord(o.p1) + bord(o.p2);
}

function fenetre(e: Extract<ElementPlan, { type: 'fenetre' }>, k: number): string {
  const trait = `stroke="${COULEURS_PLAN.trait}" stroke-width="${n(TRAIT_FIN * k)}"`;
  return ouverture(e, k) + bordOuvrant(e, e.epaisseur / 2, trait) + bordOuvrant(e, -e.epaisseur / 2, trait) + bordOuvrant(e, 0, trait);
}

function porte(e: Extract<ElementPlan, { type: 'porte' }>, k: number): string {
  let svg = ouverture(e, k);
  if (e.modele === 'aucune') return svg;
  const l = distance(e.p1, e.p2);
  const d = direction(e.p1, e.p2);
  const signe = e.retournee ? -1 : 1;
  const cote = fois(gauche(d), signe);
  // Côté d'ouverture en un point (le long du rayon dans un mur rond).
  const coteEn = (p: Point) => fois(normale(e, p), signe);
  if (e.modele === 'coulissante') {
    // Panneau le long du mur, sur la face, avec une flèche dans le sens du coulissement.
    svg += bordOuvrant(e, (signe * e.epaisseur) / 2, `stroke="${COULEURS_PLAN.trait}" stroke-width="${n(TRAIT_BATTANT * k)}"`);
    const m = ajouter(milieu(e.p1, e.p2), fois(cote, e.epaisseur / 2 + 2.5 * k));
    const [de, vers] = e.sens === 'droite' ? [-1, 1] : [1, -1];
    const debut = ajouter(m, fois(d, (de * l) / 4));
    const fin = ajouter(m, fois(d, (vers * l) / 4));
    return svg + ligne(debut, fin, COULEURS_PLAN.trait, TRAIT_FIN * k) + pointe(debut, fin, 1.6 * k, COULEURS_PLAN.trait);
  }
  // Battant ouvert à 90° depuis sa charnière, et quart de cercle jusqu'à sa butée.
  const battant = (charniere: Point, butee: Point) => {
    const r = distance(charniere, butee);
    const c = ajouter(charniere, fois(coteEn(charniere), e.epaisseur / 2));
    const bout = ajouter(c, fois(coteEn(charniere), r));
    const depart = ajouter(butee, fois(coteEn(butee), e.epaisseur / 2));
    const horaire = (bout.x - c.x) * (depart.y - c.y) - (bout.y - c.y) * (depart.x - c.x) > 0 ? 1 : 0;
    return (
      ligne(c, bout, COULEURS_PLAN.trait, TRAIT_BATTANT * k) +
      `<path d="M${pt(bout)}A${n(r)},${n(r)} 0 0 ${horaire} ${pt(depart)}" fill="none" stroke="${COULEURS_PLAN.trait}" stroke-width="${n(TRAIT_FIN * k)}"/>`
    );
  };
  // Porte double : un battant à chaque bout, qui se rejoignent au milieu.
  if (e.modele === 'double') {
    const m = milieu(e.p1, e.p2);
    return svg + battant(e.p1, m) + battant(e.p2, m);
  }
  const [charniere, butee] = e.sens === 'droite' ? [e.p2, e.p1] : [e.p1, e.p2];
  return svg + battant(charniere, butee);
}

function garage(e: Extract<ElementPlan, { type: 'garage' }>, k: number): string {
  const cote = fois(gauche(direction(e.p1, e.p2)), e.retournee ? -1 : 1);
  const profondeur = Math.min(distance(e.p1, e.p2), 2500);
  const a = ajouter(e.p1, fois(cote, e.epaisseur / 2));
  const b = ajouter(e.p2, fois(cote, e.epaisseur / 2));
  const a2 = ajouter(a, fois(cote, profondeur));
  const b2 = ajouter(b, fois(cote, profondeur));
  const tirets = ` stroke-dasharray="${n(1.5 * k)} ${n(1 * k)}"`;
  return (
    ouverture(e, k) +
    bordOuvrant(e, 0, `stroke="${COULEURS_PLAN.trait}" stroke-width="${n(TRAIT_BATTANT * k)}"`) +
    ligne(a, a2, COULEURS_PLAN.trait, TRAIT_FIN * k, tirets) +
    ligne(b, b2, COULEURS_PLAN.trait, TRAIT_FIN * k, tirets) +
    ligne(a2, b2, COULEURS_PLAN.trait, TRAIT_FIN * k, tirets)
  );
}

/** Profondeur d'une marche (giron) dessinée. */
const GIRON = 250;
/**
 * Marches dessinées au plus (100 m d'escalier) : un escalier de 100 000 km tapé par erreur traçait
 * des centaines de millions de traits et faisait planter le plan (essai de la nuit du 2/11/2026).
 */
const MARCHES_MAX = 400;

function escalier(e: Extract<ElementPlan, { type: 'escalier' }>, k: number): string {
  const l = distance(e.p1, e.p2);
  const d = direction(e.p1, e.p2);
  const g = fois(gauche(d), e.largeur / 2);
  const fin = TRAIT_FIN * k;
  let svg = polygone(bande(e.p1, e.p2, e.largeur), `fill="none" stroke="${COULEURS_PLAN.fin}" stroke-width="${n(fin)}"`);
  for (let s = GIRON; s < Math.min(l - 1, GIRON * MARCHES_MAX); s += GIRON) {
    const p = ajouter(e.p1, fois(d, s));
    svg += ligne(ajouter(p, g), soustraire(p, g), COULEURS_PLAN.fin, fin);
  }
  // Ligne de foulée : un point au départ (bas), une flèche à l'arrivée (haut).
  const depart = ajouter(e.p1, fois(d, Math.min(GIRON / 2, l / 4)));
  const arrivee = soustraire(e.p2, fois(d, Math.min(GIRON / 4, l / 8)));
  svg += `<circle cx="${n(depart.x)}" cy="${n(depart.y)}" r="${n(0.9 * k)}" fill="${COULEURS_PLAN.fin}"/>`;
  svg += ligne(depart, arrivee, COULEURS_PLAN.fin, fin) + pointe(depart, arrivee, 2.2 * k, COULEURS_PLAN.fin);
  return svg;
}

type Escalier = Extract<ElementPlan, { type: 'escalier' }>;

/** Quart de tour entre deux volées : coin intérieur, et ses deux côtés (vers la fin de la 1re volée, vers le début de la 2e). */
export interface QuartTournant {
  coin: Point;
  versA: Point;
  versB: Point;
}

/**
 * Deux escaliers à angle droit dont l'un finit là où l'autre commence (comme dans Trikker) :
 * le carré du coin devient un quart de tour arrondi, avec des marches en éventail, et les deux
 * volées droites s'arrêtent au bord de ce carré.
 */
export function jonctionsEscaliers(escaliers: readonly Escalier[]): {
  volees: Escalier[];
  tournants: QuartTournant[];
  eventails: Eventail[];
} {
  const volees = escaliers.map((e) => ({ ...e }));
  const tournants: QuartTournant[] = [];
  const finUtilisee = new Set<number>();
  const debutUtilise = new Set<number>();
  for (let i = 0; i < escaliers.length; i++) {
    for (let j = 0; j < escaliers.length; j++) {
      if (i === j || finUtilisee.has(i) || debutUtilise.has(j)) continue;
      const a = escaliers[i]!;
      const b = escaliers[j]!;
      const la = distance(a.p1, a.p2);
      const lb = distance(b.p1, b.p2);
      if (la < 1 || lb < 1) continue;
      const da = direction(a.p1, a.p2);
      const db = direction(b.p1, b.p2);
      const croix = da.x * db.y - da.y * db.x;
      if (Math.abs(croix) < 0.97) continue; // pas à angle droit (à une quinzaine de degrés près)
      const w = soustraire(b.p1, a.p1);
      const t = (w.x * db.y - w.y * db.x) / croix;
      const croisement = ajouter(a.p1, fois(da, t));
      const sB = (w.x * da.y - w.y * da.x) / croix; // position du croisement sur la 2e volée
      if (distance(a.p2, croisement) > b.largeur || distance(b.p1, croisement) > a.largeur) continue;
      // Une volée très courte (juste le virage, « petit escalier tournant ») ne garde que le quart
      // tournant : elle s'arrête au bord du carré du coin (longueur nulle, plus dessinée).
      const finA = Math.max(0, t - b.largeur / 2);
      const debutB = Math.min(lb, sB + a.largeur / 2);
      if (finA < 1 && debutB > lb - 1) continue; // les deux volées seraient vides : pas d'escalier
      volees[i]!.p2 = ajouter(a.p1, fois(da, finA));
      volees[j]!.p1 = ajouter(b.p1, fois(db, debutB));
      tournants.push({
        coin: ajouter(soustraire(croisement, fois(da, b.largeur / 2)), fois(db, a.largeur / 2)),
        versA: fois(da, b.largeur),
        versB: fois(db, -a.largeur),
      });
      finUtilisee.add(i);
      debutUtilise.add(j);
    }
  }
  const eventails = jonctionsEnBiais(escaliers, volees, finUtilisee, debutUtilise);
  return { volees, tournants, eventails };
}

/** Virage d'un angle quelconque : secteur de cercle autour du coin intérieur, entre les bords des deux volées. */
export interface Eventail {
  centre: Point;
  /** Du centre au coin extérieur de la fin de la 1re volée, puis du début de la 2e (même longueur). */
  de: Point;
  vers: Point;
}

/** Angles (degrés) du virage en biais : en dessous, c'est tout droit ; au-dessus, c'est le quart tournant. */
const BIAIS_MIN = 8;
const BIAIS_MAX = 80;

/**
 * Un escalier qui part du bout d'un autre avec un angle (ni droit, ni à angle droit) : les marches
 * tournent en éventail autour du coin intérieur. La 2e volée est collée contre ce coin (sans changer
 * de direction ni de longueur), et le secteur entre les deux est dessiné avec ses marches.
 */
function jonctionsEnBiais(
  escaliers: readonly Escalier[],
  volees: Escalier[],
  finUtilisee: Set<number>,
  debutUtilise: Set<number>,
): Eventail[] {
  const eventails: Eventail[] = [];
  for (let i = 0; i < escaliers.length; i++) {
    for (let j = 0; j < escaliers.length; j++) {
      if (i === j || finUtilisee.has(i) || debutUtilise.has(j)) continue;
      const a = volees[i]!;
      const b = volees[j]!;
      if (distance(a.p1, a.p2) < 1 || distance(b.p1, b.p2) < 1) continue;
      if (distance(a.p2, b.p1) > Math.max(a.largeur, b.largeur) * 0.6) continue;
      const da = direction(a.p1, a.p2);
      const db = direction(b.p1, b.p2);
      const angle = (Math.acos(Math.min(1, Math.max(-1, da.x * db.x + da.y * db.y))) * 180) / Math.PI;
      if (angle < BIAIS_MIN || angle > BIAIS_MAX) continue;
      // Côté vers lequel l'escalier tourne : le coin intérieur est de ce côté.
      const signe = db.x * gauche(da).x + db.y * gauche(da).y > 0 ? 1 : -1;
      const interieurA = fois(gauche(da), signe);
      const interieurB = fois(gauche(db), signe);
      const centre = ajouter(a.p2, fois(interieurA, a.largeur / 2));
      const debut = soustraire(centre, fois(interieurB, b.largeur / 2));
      const decalage = soustraire(debut, b.p1);
      volees[j] = { ...b, p1: debut, p2: ajouter(b.p2, decalage) };
      eventails.push({ centre, de: fois(interieurA, -a.largeur), vers: fois(interieurB, -a.largeur) });
      finUtilisee.add(i);
      debutUtilise.add(j);
    }
  }
  return eventails;
}

function eventail(e: Eventail, k: number): string {
  const fin = TRAIT_FIN * k;
  const r = Math.hypot(e.de.x, e.de.y);
  const debut = Math.atan2(e.de.y, e.de.x);
  let ecart = Math.atan2(e.vers.y, e.vers.x) - debut;
  while (ecart > Math.PI) ecart -= 2 * Math.PI;
  while (ecart < -Math.PI) ecart += 2 * Math.PI;
  const point = (t: number) => ajouter(e.centre, { x: r * Math.cos(debut + ecart * t), y: r * Math.sin(debut + ecart * t) });
  const arc = Array.from({ length: 13 }, (_, i) => point(i / 12));
  let svg = `<polyline points="${arc.map(pt).join(' ')}" fill="none" stroke="${COULEURS_PLAN.fin}" stroke-width="${n(fin)}"/>`;
  // Marches en éventail : à peu près une marche (giron) mesurée sur le bord extérieur.
  const marches = Math.min(MARCHES_MAX, Math.max(1, Math.round((r * Math.abs(ecart)) / GIRON)));
  for (let m = 1; m < marches; m++) svg += ligne(e.centre, point(m / marches), COULEURS_PLAN.fin, fin);
  return svg;
}

function quartTournant(q: QuartTournant, k: number): string {
  const fin = TRAIT_FIN * k;
  const point = (angle: number) => ajouter(q.coin, ajouter(fois(q.versA, Math.cos(angle)), fois(q.versB, Math.sin(angle))));
  const arc = Array.from({ length: 25 }, (_, i) => point((i / 24) * (Math.PI / 2)));
  let svg = `<polyline points="${arc.map(pt).join(' ')}" fill="none" stroke="${COULEURS_PLAN.fin}" stroke-width="${n(fin)}"/>`;
  for (const angle of [Math.PI / 6, Math.PI / 3]) svg += ligne(q.coin, point(angle), COULEURS_PLAN.fin, fin);
  return svg;
}

function escalierTournant(e: Extract<ElementPlan, { type: 'escalier-tournant' }>, k: number): string {
  const fin = TRAIT_FIN * k;
  const { centre: c, rayon: r } = e;
  const noyau = r * 0.14;
  const attributs = `fill="none" stroke="${COULEURS_PLAN.fin}" stroke-width="${n(fin)}"`;
  let svg = `<circle cx="${n(c.x)}" cy="${n(c.y)}" r="${n(r)}" ${attributs}/><circle cx="${n(c.x)}" cy="${n(c.y)}" r="${n(noyau)}" ${attributs}/>`;
  const marches = 16;
  for (let i = 0; i < marches; i++) {
    const a = (i / marches) * 2 * Math.PI;
    const u = { x: Math.cos(a), y: Math.sin(a) };
    svg += ligne(ajouter(c, fois(u, noyau)), ajouter(c, fois(u, r)), COULEURS_PLAN.fin, fin);
  }
  // Flèche de montée sur les trois quarts du tour.
  const rf = r * 0.6;
  const sens = e.sensHoraire ? 1 : -1;
  const a0 = Math.PI / 2;
  const a1 = a0 + sens * 1.5 * Math.PI;
  const p0 = ajouter(c, { x: rf * Math.cos(a0), y: rf * Math.sin(a0) });
  const p1 = ajouter(c, { x: rf * Math.cos(a1), y: rf * Math.sin(a1) });
  const avant = ajouter(c, { x: rf * Math.cos(a1 - sens * 0.15), y: rf * Math.sin(a1 - sens * 0.15) });
  svg += `<circle cx="${n(p0.x)}" cy="${n(p0.y)}" r="${n(0.9 * k)}" fill="${COULEURS_PLAN.fin}"/>`;
  svg += `<path d="M${pt(p0)}A${n(rf)},${n(rf)} 0 1 ${e.sensHoraire ? 1 : 0} ${pt(p1)}" ${attributs}/>`;
  return svg + pointe(avant, p1, 2.2 * k, COULEURS_PLAN.fin);
}

/** Texte d'une cote selon son style (1000, 100, 1,00, avec ou sans unité). */
export function texteCote(e: Extract<ElementPlan, { type: 'cote' }>): string {
  if (e.valeurFixe) return e.valeurFixe;
  const l = distance(e.p1, e.p2);
  const valeur =
    e.unite === 'mm' ? String(Math.round(l)) : e.unite === 'cm' ? String(Math.round(l / 10)) : (l / 1000).toFixed(2).replace('.', ',');
  return e.avecUnite ? `${valeur}${e.unite}` : valeur;
}

/** Angle (degrés) qui garde un texte lisible : jamais la tête en bas. */
function angleLisible(a: Point, b: Point): number {
  let angle = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
  if (angle > 90.01) angle -= 180;
  if (angle <= -90) angle += 180;
  return angle;
}

function cote(e: Extract<ElementPlan, { type: 'cote' }>, k: number): string {
  const d = direction(e.p1, e.p2);
  const g = gauche(d);
  const signe = e.decalage >= 0 ? 1 : -1;
  const a = ajouter(e.p1, fois(g, e.decalage));
  const b = ajouter(e.p2, fois(g, e.decalage));
  const fin = TRAIT_FIN * k;
  const depasse = fois(g, signe * 1.5 * k);
  const ecart = fois(g, signe * 1 * k);
  const trait = (p: Point) => {
    const t = fois(ajouter(d, fois(g, -1)), (1.2 * k) / Math.SQRT2);
    return ligne(soustraire(p, t), ajouter(p, t), COULEURS_PLAN.trait, fin * 1.6);
  };
  const m = ajouter(milieu(a, b), fois(g, signe * 1.4 * k));
  const angle = angleLisible(a, b);
  const taille = 2.5 * k;
  return (
    ligne(ajouter(e.p1, ecart), ajouter(a, depasse), COULEURS_PLAN.trait, fin) +
    ligne(ajouter(e.p2, ecart), ajouter(b, depasse), COULEURS_PLAN.trait, fin) +
    ligne(a, b, COULEURS_PLAN.trait, fin) +
    trait(a) +
    trait(b) +
    `<text x="${n(m.x)}" y="${n(m.y + taille * MILIEU_LETTRES)}" font-size="${n(taille)}" font-family="${POLICE}" fill="${COULEURS_PLAN.trait}" text-anchor="middle" transform="rotate(${n(angle)} ${n(m.x)} ${n(m.y)})">${echapper(texteCote(e))}</text>`
  );
}

/** Hauteur des lettres d'un texte du plan (mm réels). */
export const tailleTexte = (e: Extract<ElementPlan, { type: 'texte' }>, k: number) => TAILLES_TEXTE[e.taille] * k * (e.reduction ?? 1);

function texte(e: Extract<ElementPlan, { type: 'texte' }>, k: number): string {
  const taille = tailleTexte(e, k);
  const lignes = e.texte.split('\n');
  const debut = -((lignes.length - 1) * taille * 1.2) / 2;
  const rot = e.angle ? ` transform="rotate(${n(e.angle)} ${n(e.position.x)} ${n(e.position.y)})"` : '';
  return (
    `<text x="${n(e.position.x)}" y="${n(e.position.y + taille * MILIEU_LETTRES)}" font-size="${n(taille)}" font-family="${POLICE}" fill="${COULEURS_PLAN.trait}" text-anchor="middle"${rot}>` +
    lignes.map((l, i) => `<tspan x="${n(e.position.x)}" dy="${n(i === 0 ? debut : taille * 1.2)}">${echapper(l) || ' '}</tspan>`).join('') +
    '</text>'
  );
}

function image(e: Extract<ElementPlan, { type: 'image' }>): string {
  const x = e.centre.x - e.largeur / 2;
  const y = e.centre.y - e.hauteur / 2;
  const rot = e.angle ? ` transform="rotate(${n(e.angle)} ${n(e.centre.x)} ${n(e.centre.y)})"` : '';
  const opacite = e.opacite < 1 ? ` opacity="${n(e.opacite)}"` : '';
  return `<image href="${echapper(e.source)}" x="${n(x)}" y="${n(y)}" width="${n(e.largeur)}" height="${n(e.hauteur)}" preserveAspectRatio="none"${rot}${opacite}/>`;
}

export interface OptionsRendu {
  /** mm réels par mm de papier. */
  k: number;
  /** « Transparent » : éléments de construction translucides (pour décalquer un plan importé). */
  transparent?: boolean;
}

/** Dessin d'une liste d'éléments, dans l'ordre des calques (fond, surfaces, murs, ouvertures, textes). */
export function elementsVersSvg(elements: readonly ElementPlan[], { k, transparent }: OptionsRendu): string {
  const de = <T extends ElementPlan['type']>(...types: T[]) =>
    elements.filter((e): e is Extract<ElementPlan, { type: T }> => (types as string[]).includes(e.type));
  const images = de('image');
  let construction = '';
  for (const e of de('zone')) {
    const x = e.centre.x - e.largeur / 2;
    const y = e.centre.y - e.hauteur / 2;
    const rot = e.angle ? ` transform="rotate(${n(e.angle)} ${n(e.centre.x)} ${n(e.centre.y)})"` : '';
    construction += `<rect x="${n(x)}" y="${n(y)}" width="${n(e.largeur)}" height="${n(e.hauteur)}" fill="${e.couleur}" fill-opacity="${n(1 - e.transparence / 100)}"${rot}/>`;
  }
  for (const e of de('rectangle')) {
    const x = e.centre.x - e.largeur / 2;
    const y = e.centre.y - e.hauteur / 2;
    const rot = e.angle ? ` transform="rotate(${n(e.angle)} ${n(e.centre.x)} ${n(e.centre.y)})"` : '';
    construction += `<rect x="${n(x)}" y="${n(y)}" width="${n(e.largeur)}" height="${n(e.hauteur)}" fill="none" stroke="${COULEURS_PLAN.fin}" stroke-width="${n(TRAIT_FIN * k)}"${rot}/>`;
  }
  for (const e of de('clipart')) {
    const c = clipart(e.modele);
    if (c)
      construction += `<g transform="translate(${n(e.centre.x)} ${n(e.centre.y)}) rotate(${n(e.angle)})">${c.dessiner(e.largeur, e.hauteur, TRAIT_FIN * k)}</g>`;
  }
  const { volees, tournants, eventails } = jonctionsEscaliers(de('escalier'));
  for (const e of volees) if (distance(e.p1, e.p2) >= 1) construction += escalier(e, k);
  for (const q of tournants) construction += quartTournant(q, k);
  for (const v of eventails) construction += eventail(v, k);
  for (const e of de('escalier-tournant')) construction += escalierTournant(e, k);
  // Murs en deux passes : tout le contour noir, puis tout le gris par-dessus. Les jonctions
  // se fondent ainsi sans trait parasite, quel que soit l'ordre de dessin.
  const chemins = cheminsMurs(de('mur'));
  construction += chemins
    .map(
      (c) =>
        `<path d="${c.d}" fill="none" stroke="${COULEURS_PLAN.contour}" stroke-width="${n(c.e + 2 * TRAIT_CONTOUR * k)}" stroke-linecap="square" stroke-linejoin="miter"/>`,
    )
    .join('');
  construction += chemins
    .map(
      (c) =>
        `<path d="${c.d}" fill="none" stroke="${COULEURS_PLAN.mur}" stroke-width="${n(c.e)}" stroke-linecap="square" stroke-linejoin="miter"/>`,
    )
    .join('');
  for (const e of elements) {
    if (e.type === 'fenetre') construction += fenetre(e, k);
    else if (e.type === 'porte') construction += porte(e, k);
    else if (e.type === 'garage') construction += garage(e, k);
  }
  for (const e of de('ligne')) construction += ligne(e.p1, e.p2, e.couleur, e.epaisseur * k, ' stroke-linecap="round"');
  let svg = images
    .filter((e) => e.fond)
    .map(image)
    .join('');
  svg += transparent ? `<g opacity="0.4">${construction}</g>` : construction;
  svg += images
    .filter((e) => !e.fond)
    .map(image)
    .join('');
  for (const e of de('cote')) svg += cote(e, k);
  for (const e of de('texte')) svg += texte(e, k);
  return svg;
}

/**
 * « Remplir une feuille A4 / A3 » (demande du 11/11/2026 : plan dessiné trop grand pour la feuille) :
 * tout le plan passe à l'échelle qui remplit au mieux la feuille, et les feuilles partent du coin du
 * dessin. Les symboles gardent leur taille par rapport aux murs (ils rapetissent ou grandissent sur la
 * feuille avec le reste) : rien ne bouge sur le plan.
 */
export function remplirFeuille(page: PagePlan, format: Format, dessins?: readonly ContourSymbole[]): PagePlan {
  // Les symboles gardent leur taille en vrai : leur dessin d'avant compte tel quel.
  const b = boitePage(page, false, dessins);
  if (!b) return page;
  const valeur = echelleAutomatique(b, format);
  const hauteurSymboles = Math.max(0.5, Math.round(((page.echelle.hauteurSymboles * echelleSymboles(page)) / valeur) * 10) / 10);
  return { ...page, echelle: { automatique: false, valeur, hauteurSymboles }, feuille: { x: b.x, y: b.y } };
}
