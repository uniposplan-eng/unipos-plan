// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Géométrie du plan de position (mm réels, y vers le bas) : aimantation à la grille et aux
// murs, murs ronds, boîte englobante, distance d'un point à un élément (pour le choisir au clic).

import type { ElementPlan, Point } from '../modele/plan';

export const ajouter = (a: Point, b: Point): Point => ({ x: a.x + b.x, y: a.y + b.y });
export const soustraire = (a: Point, b: Point): Point => ({ x: a.x - b.x, y: a.y - b.y });
export const fois = (a: Point, k: number): Point => ({ x: a.x * k, y: a.y * k });
export const distance = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);
export const milieu = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/** Vecteur unitaire de a vers b (nul si les points sont confondus). */
export function direction(a: Point, b: Point): Point {
  const l = distance(a, b);
  return l < 1e-9 ? { x: 1, y: 0 } : { x: (b.x - a.x) / l, y: (b.y - a.y) / l };
}

/** Normale « à gauche » d'une direction, telle qu'on la voit à l'écran (y vers le bas). */
export const gauche = (d: Point): Point => ({ x: d.y, y: -d.x });

/** Angle de a vers b, en degrés, sens horaire à l'écran, de 0 à 360. */
export function angleDegres(a: Point, b: Point): number {
  const v = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
  return v < 0 ? v + 360 : v;
}

export function tourner(p: Point, centre: Point, degres: number): Point {
  const r = (degres * Math.PI) / 180;
  const c = Math.cos(r);
  const s = Math.sin(r);
  const d = soustraire(p, centre);
  return { x: centre.x + d.x * c - d.y * s, y: centre.y + d.x * s + d.y * c };
}

/** Point de la grille le plus proche. */
export function aimanterGrille(p: Point, pas: number): Point {
  return { x: Math.round(p.x / pas) * pas, y: Math.round(p.y / pas) * pas };
}

/** Ctrl maintenu : horizontal ou vertical parfait depuis le point précédent. */
export function droit(p: Point, depuis: Point): Point {
  return Math.abs(p.x - depuis.x) >= Math.abs(p.y - depuis.y) ? { x: p.x, y: depuis.y } : { x: depuis.x, y: p.y };
}

export interface Projection {
  point: Point;
  /** Position sur le segment : 0 au début, 1 à la fin. */
  t: number;
  distance: number;
}

export function projeterSurSegment(p: Point, a: Point, b: Point): Projection {
  const ab = soustraire(b, a);
  const l2 = ab.x * ab.x + ab.y * ab.y;
  const t = l2 < 1e-12 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * ab.x + (p.y - a.y) * ab.y) / l2));
  const point = ajouter(a, fois(ab, t));
  return { point, t, distance: distance(p, point) };
}

// ----- Murs ronds -----------------------------------------------------------------------------

export interface Arc {
  centre: Point;
  rayon: number;
  /** Plus d'un demi-cercle. */
  grand: boolean;
  /** Sens de parcours de p1 vers p2 pour SVG (1 = horaire à l'écran). */
  balayage: 0 | 1;
}

/** Cercle d'un mur rond (p1, p2, flèche positive à gauche de p1 → p2). */
export function arcDeMur(p1: Point, p2: Point, fleche: number): Arc | null {
  const c = distance(p1, p2);
  if (Math.abs(fleche) < 1e-6 || c < 1e-6) return null;
  const s = Math.abs(fleche);
  const rayon = (c * c) / 4 / (2 * s) + s / 2;
  const n = gauche(direction(p1, p2));
  const signe = fleche > 0 ? 1 : -1;
  // Le centre est sur la médiatrice, à (rayon - flèche) du milieu, du côté opposé au bombé.
  const centre = ajouter(milieu(p1, p2), fois(n, signe * (s - rayon)));
  return { centre, rayon, grand: s > c / 2, balayage: fleche > 0 ? 1 : 0 };
}

/** Sommet de l'arc (milieu du bombé). */
export function sommetArc(p1: Point, p2: Point, fleche: number): Point {
  return ajouter(milieu(p1, p2), fois(gauche(direction(p1, p2)), fleche));
}

/**
 * Flèche du mur rond donnée par un point (3e clic, poignée du bombé) : sa distance à la corde,
 * comptée vers la gauche. Le sommet du bombé suit ainsi la souris de façon régulière, où
 * qu'elle soit le long du mur (un cercle passant par le point varierait d'un coup près des bouts).
 */
export function flechePar(p1: Point, p2: Point, q: Point): number {
  const n = gauche(direction(p1, p2));
  const m = milieu(p1, p2);
  return (q.x - m.x) * n.x + (q.y - m.y) * n.y;
}

/** Longueur réelle d'un mur (droit ou rond). */
export function longueurMur(p1: Point, p2: Point, fleche: number): number {
  const arc = arcDeMur(p1, p2, fleche);
  if (!arc) return distance(p1, p2);
  const demiAngle = Math.asin(Math.min(1, distance(p1, p2) / 2 / arc.rayon));
  const angle = arc.grand ? 2 * Math.PI - 2 * demiAngle : 2 * demiAngle;
  return arc.rayon * angle;
}

/** Distance d'un point à un mur rond (à son axe). */
function distanceArc(p: Point, p1: Point, p2: Point, fleche: number): number {
  const arc = arcDeMur(p1, p2, fleche);
  if (!arc) return projeterSurSegment(p, p1, p2).distance;
  // Le point est-il dans le secteur de l'arc ? On compare au sommet : même côté de la corde
  // que le bombé, ou de l'autre côté pour un grand arc.
  const vers = (a: Point) => Math.atan2(a.y - arc.centre.y, a.x - arc.centre.x);
  const a1 = vers(p1);
  const a2 = vers(p2);
  const ap = vers(p);
  const tour = (a: number) => ((a % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
  const balaye = arc.balayage === 1 ? tour(a2 - a1) : tour(a1 - a2);
  const vu = arc.balayage === 1 ? tour(ap - a1) : tour(a1 - ap);
  if (vu <= balaye) return Math.abs(distance(p, arc.centre) - arc.rayon);
  return Math.min(distance(p, p1), distance(p, p2));
}

// ----- Boîtes et distances ------------------------------------------------------------------------

export interface Boite {
  x: number;
  y: number;
  l: number;
  h: number;
}

/** Coins d'un rectangle tourné autour de son centre. */
export function coinsRectangle(centre: Point, largeur: number, hauteur: number, angle: number): Point[] {
  const l = largeur / 2;
  const h = hauteur / 2;
  return [
    { x: -l, y: -h },
    { x: l, y: -h },
    { x: l, y: h },
    { x: -l, y: h },
  ].map((c) => tourner(ajouter(centre, c), centre, angle));
}

/** Points qui délimitent un élément (pour la boîte englobante et la sélection par cadre). */
export function pointsElement(e: ElementPlan): Point[] {
  switch (e.type) {
    case 'mur': {
      if (!e.fleche) return [e.p1, e.p2];
      return [e.p1, e.p2, sommetArc(e.p1, e.p2, e.fleche)];
    }
    case 'fenetre':
    case 'porte':
    case 'garage':
    case 'ligne':
      return [e.p1, e.p2];
    case 'cote': {
      const n = fois(gauche(direction(e.p1, e.p2)), e.decalage);
      return [e.p1, e.p2, ajouter(e.p1, n), ajouter(e.p2, n)];
    }
    case 'escalier': {
      const n = fois(gauche(direction(e.p1, e.p2)), e.largeur / 2);
      return [ajouter(e.p1, n), soustraire(e.p1, n), ajouter(e.p2, n), soustraire(e.p2, n)];
    }
    case 'escalier-tournant':
      return [
        { x: e.centre.x - e.rayon, y: e.centre.y - e.rayon },
        { x: e.centre.x + e.rayon, y: e.centre.y + e.rayon },
      ];
    case 'rectangle':
    case 'zone':
    case 'clipart':
    case 'image':
      return coinsRectangle(e.centre, e.largeur, e.hauteur, e.angle);
    case 'texte':
      return [e.position];
  }
}

export function boiteDePoints(points: readonly Point[]): Boite | null {
  if (points.length === 0) return null;
  let x1 = Infinity;
  let y1 = Infinity;
  let x2 = -Infinity;
  let y2 = -Infinity;
  for (const p of points) {
    x1 = Math.min(x1, p.x);
    y1 = Math.min(y1, p.y);
    x2 = Math.max(x2, p.x);
    y2 = Math.max(y2, p.y);
  }
  return { x: x1, y: y1, l: x2 - x1, h: y2 - y1 };
}

/** Distance d'un point à un élément (0 à l'intérieur d'une surface). */
export function distanceElement(p: Point, e: ElementPlan): number {
  switch (e.type) {
    case 'mur':
      return Math.max(0, distanceArc(p, e.p1, e.p2, e.fleche) - e.epaisseur / 2);
    case 'fenetre':
    case 'porte':
    case 'garage': {
      // La porte compte aussi son battant (un carré du côté de l'ouverture).
      const d = projeterSurSegment(p, e.p1, e.p2).distance - e.epaisseur / 2;
      if (e.type !== 'porte' || (e.modele !== 'pivotante' && e.modele !== 'double')) return Math.max(0, d);
      const l = distance(e.p1, e.p2) / (e.modele === 'double' ? 2 : 1);
      const n = fois(gauche(direction(e.p1, e.p2)), e.retournee ? -l : l);
      const battant = [e.p1, e.p2, ajouter(e.p2, n), ajouter(e.p1, n)];
      return dansPolygone(p, battant) ? 0 : Math.max(0, d);
    }
    case 'ligne':
      return projeterSurSegment(p, e.p1, e.p2).distance;
    case 'cote': {
      const n = fois(gauche(direction(e.p1, e.p2)), e.decalage);
      return projeterSurSegment(p, ajouter(e.p1, n), ajouter(e.p2, n)).distance;
    }
    case 'escalier': {
      const n = fois(gauche(direction(e.p1, e.p2)), e.largeur / 2);
      const coins = [ajouter(e.p1, n), ajouter(e.p2, n), soustraire(e.p2, n), soustraire(e.p1, n)];
      return dansPolygone(p, coins) ? 0 : distancePolygone(p, coins);
    }
    case 'escalier-tournant':
      return Math.max(0, distance(p, e.centre) - e.rayon);
    case 'rectangle':
    case 'zone':
    case 'clipart':
    case 'image': {
      const coins = coinsRectangle(e.centre, e.largeur, e.hauteur, e.angle);
      return dansPolygone(p, coins) ? 0 : distancePolygone(p, coins);
    }
    case 'texte':
      return distance(p, e.position);
  }
}

export function dansPolygone(p: Point, poly: readonly Point[]): boolean {
  let dedans = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!;
    const b = poly[j]!;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) dedans = !dedans;
  }
  return dedans;
}

function distancePolygone(p: Point, poly: readonly Point[]): number {
  let d = Infinity;
  for (let i = 0; i < poly.length; i++) d = Math.min(d, projeterSurSegment(p, poly[i]!, poly[(i + 1) % poly.length]!).distance);
  return d;
}

/** Déplace un élément d'un vecteur. */
export function deplacerElement(e: ElementPlan, v: Point): ElementPlan {
  switch (e.type) {
    case 'texte':
      return { ...e, position: ajouter(e.position, v) };
    case 'escalier-tournant':
    case 'rectangle':
    case 'zone':
    case 'clipart':
    case 'image':
      return { ...e, centre: ajouter(e.centre, v) };
    default:
      return { ...e, p1: ajouter(e.p1, v), p2: ajouter(e.p2, v) };
  }
}

// ----- Aimantation aux murs -------------------------------------------------------------------

export type Mur = Extract<ElementPlan, { type: 'mur' }>;

/** Extrémité de mur la plus proche, à moins de `tolerance`. */
export function extremiteProche(p: Point, murs: readonly Mur[], tolerance: number): Point | null {
  let meilleur: Point | null = null;
  let d = tolerance;
  for (const m of murs) {
    for (const q of [m.p1, m.p2]) {
      const dq = distance(p, q);
      if (dq <= d) {
        d = dq;
        meilleur = q;
      }
    }
  }
  return meilleur;
}

/** Angle ramené entre 0 et 2π. */
const tour = (a: number) => ((a % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);

/** Point le plus proche sur un mur, droit ou rond (t : position de 0 au début à 1 à la fin). */
export function projeterSurMur(p: Point, mur: Pick<Mur, 'p1' | 'p2' | 'fleche'>): Projection {
  const arc = arcDeMur(mur.p1, mur.p2, mur.fleche);
  if (!arc) return projeterSurSegment(p, mur.p1, mur.p2);
  const v = soustraire(p, arc.centre);
  const lv = Math.hypot(v.x, v.y);
  const angle = (q: Point) => Math.atan2(q.y - arc.centre.y, q.x - arc.centre.x);
  // Parcours de p1 vers p2 dans le sens du dessin (balayage 1 = angles croissants à l'écran).
  const s = arc.balayage ? 1 : -1;
  const total = tour((angle(mur.p2) - angle(mur.p1)) * s);
  const part = lv < 1e-9 ? 0 : tour((angle(p) - angle(mur.p1)) * s);
  if (lv > 1e-9 && part <= total) {
    const point = ajouter(arc.centre, fois(v, arc.rayon / lv));
    return { point, t: total ? part / total : 0, distance: distance(p, point) };
  }
  // Hors de l'arc : l'extrémité la plus proche.
  const [point, t] = distance(p, mur.p1) <= distance(p, mur.p2) ? [mur.p1, 0] : [mur.p2, 1];
  return { point, t, distance: distance(p, point) };
}

/** Flèche d'une ouverture de a à b posée dans un mur rond (0 pour un mur droit). */
export function flecheOuverture(a: Point, b: Point, mur: Pick<Mur, 'p1' | 'p2' | 'fleche'>): number {
  const arc = arcDeMur(mur.p1, mur.p2, mur.fleche);
  if (!arc || distance(a, b) < 1e-6) return 0;
  const m = milieu(a, b);
  const v = soustraire(m, arc.centre);
  const lv = Math.hypot(v.x, v.y);
  if (lv < 1e-9) return 0;
  return flechePar(a, b, ajouter(arc.centre, fois(v, arc.rayon / lv)));
}

/**
 * Mur le plus proche du point. Par défaut les murs droits seulement (accroche des symboles) ;
 * avec `ronds`, aussi les murs ronds (pour poser une porte ou une fenêtre dessus).
 */
export function murProche(p: Point, murs: readonly Mur[], tolerance: number, ronds = false): { mur: Mur; projection: Projection } | null {
  let meilleur: { mur: Mur; projection: Projection } | null = null;
  for (const mur of murs) {
    if (mur.fleche && !ronds) continue;
    const projection = projeterSurMur(p, mur);
    if (
      projection.distance <= Math.max(tolerance, mur.epaisseur / 2) &&
      (!meilleur || projection.distance < meilleur.projection.distance)
    ) {
      meilleur = { mur, projection };
    }
  }
  return meilleur;
}

/** Tourne un élément d'un quart de tour (sens horaire) autour de son milieu. */
/**
 * Élément tourné de `degres` (sens des aiguilles d'une montre à l'écran) autour du point `c` :
 * pour faire pivoter toute une sélection, voire tout un étage, d'un seul tenant (comme dans Visio).
 */
export function tournerElementAutour(e: ElementPlan, c: Point, degres: number): ElementPlan {
  const angle = (a: number) => (((a + degres) % 360) + 360) % 360;
  switch (e.type) {
    case 'texte':
      return { ...e, position: tourner(e.position, c, degres), angle: angle(e.angle) };
    case 'rectangle':
    case 'zone':
    case 'clipart':
    case 'image':
      return { ...e, centre: tourner(e.centre, c, degres), angle: angle(e.angle) };
    case 'escalier-tournant':
      return { ...e, centre: tourner(e.centre, c, degres) };
    default:
      return { ...e, p1: tourner(e.p1, c, degres), p2: tourner(e.p2, c, degres) };
  }
}

export function tournerQuart(e: ElementPlan): ElementPlan {
  switch (e.type) {
    case 'texte':
      return { ...e, angle: (e.angle + 90) % 360 };
    case 'rectangle':
    case 'zone':
    case 'clipart':
    case 'image':
      return { ...e, angle: (e.angle + 90) % 360 };
    case 'escalier-tournant':
      return e;
    default: {
      const m = milieu(e.p1, e.p2);
      return { ...e, p1: tourner(e.p1, m, 90), p2: tourner(e.p2, m, 90) };
    }
  }
}

/**
 * Point où la droite (a, b), prolongée des deux côtés, croise le segment [c, d] ; null si elle ne le
 * croise pas (ou lui est parallèle).
 */
export function croisement(a: Point, b: Point, c: Point, d: Point): Point | null {
  const r = soustraire(b, a);
  const s = soustraire(d, c);
  const det = r.x * s.y - r.y * s.x;
  if (Math.abs(det) < 1e-9) return null;
  const ac = soustraire(c, a);
  const u = (ac.x * r.y - ac.y * r.x) / det;
  if (u < 0 || u > 1) return null;
  return ajouter(c, fois(s, u));
}
