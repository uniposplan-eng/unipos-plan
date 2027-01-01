// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Pièces du plan (demande de l'auteur du 13/12/2026) : une pièce est un nom écrit entre des murs
// (« Garage », « Salon »…). Mesurée sur place (longueur et largeur), elle donne l'échelle d'un plan
// dessiné à main levée, pour le métré. Ici : la taille dessinée de la pièce autour de son nom.
import type { ElementPlan, PagePlan, Point } from '../modele/plan';
import { enMorceaux } from './chemin';

type Segment = { a: Point; b: Point; demi: number };

/** Murs et ouvertures (portes, fenêtres, porte de garage) : tout ce qui ferme une pièce ; ronds, en petits morceaux droits. */
function bords(page: PagePlan): Segment[] {
  const s: Segment[] = [];
  for (const e of page.elements) {
    if (e.type !== 'mur' && e.type !== 'porte' && e.type !== 'fenetre' && e.type !== 'garage') continue;
    const points = enMorceaux(e.p1, e.p2, e.fleche ?? 0);
    points.slice(1).forEach((b, i) => s.push({ a: points[i]!, b, demi: (e.epaisseur ?? 0) / 2 }));
  }
  return s;
}

/** Distance, depuis p dans la direction d (unitaire), jusqu'au segment ; null s'il n'est pas touché. */
function rayon(p: Point, d: Point, s: Segment): number | null {
  const ex = s.b.x - s.a.x;
  const ey = s.b.y - s.a.y;
  const den = d.x * ey - d.y * ex;
  if (Math.abs(den) < 1e-9) return null;
  const wx = s.a.x - p.x;
  const wy = s.a.y - p.y;
  const t = (wx * ey - wy * ex) / den; // le long du rayon
  const u = (wx * d.y - wy * d.x) / den; // le long du segment
  if (t <= 0 || u < -0.001 || u > 1.001) return null;
  // Face du mur : le rayon s'arrête à la moitié de l'épaisseur avant l'axe (mesure prise à l'intérieur).
  const sinus = Math.abs(den) / Math.hypot(ex, ey);
  return Math.max(0, t - s.demi / Math.max(sinus, 0.2));
}

/** Plus loin qu'une pièce : 40 m. Au-delà, la pièce n'est pas fermée de ce côté. */
const LOIN = 40000;

export interface TaillePiece {
  /** Largeur dessinée (de gauche à droite) et hauteur dessinée (de haut en bas), en mm du dessin. */
  largeur: number;
  hauteur: number;
}

/** Bord le plus proche de p dans la direction d, et sa distance ; null si rien à moins de LOIN. */
function toucher(segments: readonly Segment[], p: Point, d: Point): { s: Segment; l: number } | null {
  let mieux: { s: Segment; l: number } | null = null;
  for (const s of segments) {
    const l = rayon(p, d, s);
    if (l !== null && l < LOIN && (!mieux || l < mieux.l)) mieux = { s, l };
  }
  return mieux;
}

/** Les quatre bords autour de p, à droite, en bas, à gauche et en haut, le tout tourné de `angle` (radians). */
function autourDe(segments: readonly Segment[], p: Point, angle = 0): { s: Segment; l: number }[] | null {
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  const bords = [
    { x: c, y: s },
    { x: -s, y: c },
    { x: -c, y: -s },
    { x: s, y: -c },
  ].flatMap((d) => toucher(segments, p, d) ?? []);
  return bords.length === 4 ? bords : null;
}

/** Même mur, ou une porte ou une fenêtre dedans : les deux bouts de l'un sont sur la ligne de l'autre (à 5 cm près). */
function surLaMemeLigne(a: Segment, b: Segment): boolean {
  const [dx, dy] = [b.b.x - b.a.x, b.b.y - b.a.y];
  const l = Math.hypot(dx, dy) || 1;
  return [a.a, a.b].every((p) => Math.abs((p.x - b.a.x) * dy - (p.y - b.a.y) * dx) / l < 50);
}

/**
 * Un mur de travers : la pièce se mesure au milieu, où la largeur vaut la moyenne (surface exacte), pas là où son nom
 * est écrit. Seulement si, du milieu, on voit les mêmes quatre murs (pièce en L : on reste au nom).
 */
function auMilieu(segments: Parameters<typeof toucher>[0], p: Point, bords: NonNullable<ReturnType<typeof autourDe>>) {
  const [dr, b, g, h] = bords.map((x) => x.l) as [number, number, number, number];
  const milieu = autourDe(segments, { x: p.x + (dr - g) / 2, y: p.y + (b - h) / 2 });
  return milieu?.every((x, i) => surLaMemeLigne(x.s, bords[i]!.s)) ? milieu : null;
}

/** En dessous, un mur est droit (plan dessiné à main levée) : la mesure ne change que d'un ou deux centièmes. */
const DE_TRAVERS = (10 * Math.PI) / 180;

/**
 * Taille dessinée de la pièce autour d'un point (le nom de la pièce) : du mur de gauche au mur de
 * droite, et du mur du haut au mur du bas, à l'intérieur. Pièce dessinée de travers (ses quatre murs
 * tournés du même angle) : dans le sens de ses murs, sinon c'est sa diagonale qui serait mesurée. null si
 * un côté n'a pas de mur (pièce ouverte : « Extérieur », « Terrasse »…).
 */
export function tailleDessinee(page: PagePlan, p: Point): TaillePiece | null {
  const segments = bords(page);
  const droits = autourDe(segments, p);
  if (!droits) return null;
  const quart = Math.PI / 2;
  /** Angle ramené entre -45 et 45 degrés. */
  const ramener = (a: number) => a - Math.round(a / quart) * quart;
  const angles = droits.map(({ s }) => ramener(Math.atan2(s.b.y - s.a.y, s.b.x - s.a.x)));
  const angle = angles[0]!;
  const tournee = angles.every((a) => Math.abs(a) > DE_TRAVERS && Math.abs(ramener(a - angle)) < DE_TRAVERS);
  const cotes = tournee ? autourDe(segments, p, angle) : (auMilieu(segments, p, droits) ?? droits);
  return cotes && { largeur: cotes[0]!.l + cotes[2]!.l, hauteur: cotes[1]!.l + cotes[3]!.l };
}

/** Intérieur de la pièce autour d'un point (mm du dessin), d'un mur à l'autre ; null si elle n'est pas fermée. */
export function cadrePiece(page: PagePlan, p: Point): { gauche: number; droite: number; haut: number; bas: number } | null {
  const segments = bords(page);
  const cotes = autourDe(segments, p);
  if (!cotes) return null;
  const [dr, b, g, h] = cotes.map((x) => x.l) as [number, number, number, number];
  return { gauche: p.x - g, droite: p.x + dr, haut: p.y - h, bas: p.y + b };
}

/**
 * Le point est-il dans une pièce posée en apparent (point 7 du 15/12/2026) ? Le nom marqué « apparent »
 * donne la pièce : l'intérieur d'un mur à l'autre autour de lui.
 */
export function enApparent(page: PagePlan): (p: Point) => boolean {
  const cadres = cadresApparents(page);
  return (p) => cadres.some((c) => dans(c, p));
}

/** Intérieur d'une pièce ; `ouvert` : sans murs tout autour (carport), bords pris autour de ses points. */
export type Cadre = { gauche: number; droite: number; haut: number; bas: number; ouvert?: true };
const dans = (c: Cadre, p: Point) => p.x >= c.gauche && p.x <= c.droite && p.y >= c.haut && p.y <= c.bas;

/**
 * Un symbole collé au mur a son point de pose quelques millimètres derrière la face (22/12/2026) : il est
 * quand même dans la pièce. Bien moins que la moitié d'une cloison : jamais la pièce d'à côté.
 */
const FACE = 20;

/**
 * Intérieur des pièces marquées « apparent » d'une page (mm du dessin). Pièce ouverte, sans murs tout
 * autour (carport, 17/12/2026) : le rectangle de son nom et des symboles posés hors de toute pièce
 * fermée dont le nom de pièce le plus proche est le sien (fermée ou pas : une caméra contre l'abri
 * revient à l'abri), agrandi de 15 %.
 */
export function cadresApparents(page: PagePlan): Cadre[] {
  const textes = textesDePage(page);
  if (!textes.some((e) => e.apparent)) return [];
  const fermes = textes.map((e) => cadrePiece(page, e.position));
  const res: Cadre[] = [];
  textes.forEach((e, i) => {
    if (!e.apparent) return;
    const ferme = fermes[i];
    if (ferme) {
      res.push({ gauche: ferme.gauche - FACE, droite: ferme.droite + FACE, haut: ferme.haut - FACE, bas: ferme.bas + FACE });
      return;
    }
    const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
    const points = page.symboles
      .map((s) => s.position)
      .filter(
        (p) =>
          !fermes.some((c) => c && dans(c, p)) &&
          textes.reduce((a, b) => (distance(b.position, p) < distance(a.position, p) ? b : a)) === e,
      );
    if (!points.length) return;
    const xs = [e.position.x, ...points.map((p) => p.x)];
    const ys = [e.position.y, ...points.map((p) => p.y)];
    const marge = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) * 0.15;
    res.push({
      gauche: Math.min(...xs) - marge,
      droite: Math.max(...xs) + marge,
      haut: Math.min(...ys) - marge,
      bas: Math.max(...ys) + marge,
      ouvert: true,
    });
  });
  return res;
}

/** Noms de pièces d'une page : les textes du plan. */
export function textesDePage(page: PagePlan): Extract<ElementPlan, { type: 'texte' }>[] {
  return page.elements.filter((e): e is Extract<ElementPlan, { type: 'texte' }> => e.type === 'texte');
}

/**
 * Lit un côté de pièce comme il s'écrit sur le chantier (demande de l'auteur du 30/12/2026 : « 285 » ne rentrait pas) :
 * « 2,85 », « 2.85 m », « 2m85 », « 285 », « 285 cm », « 2850 mm ». Sans unité, un grand nombre ne peut pas être des
 * mètres : des centimètres à partir de 40, des millimètres à partir de 2000. Rend des mètres ; vide : null ;
 * autre chose : undefined (frappe en cours).
 */
export function lireMesure(texte: string): number | null | undefined {
  const s = texte.trim().toLowerCase().replace(/\s+/g, '').replace(',', '.');
  if (!s) return null;
  const coupe = /^(\d+)m(\d{1,2})$/.exec(s);
  const m = coupe ? [s, `${coupe[1]}.${coupe[2]!.padEnd(2, '0')}`, 'm'] : /^(\d+\.?\d*|\.\d+)(mm|cm|m)?$/.exec(s);
  if (!m) return undefined;
  const x = Number(m[1]);
  const unite = m[2] ?? (x >= 2000 ? 'mm' : x >= 40 ? 'cm' : 'm');
  const metres = Math.round(x * { mm: 1, cm: 10, m: 1000 }[unite as 'mm' | 'cm' | 'm']) / 1000;
  return metres >= 0.1 && metres <= 200 ? metres : undefined;
}

export interface MesurePiece {
  /** Échelle tirée de la pièce : longueur vraie / longueur dessinée. */
  facteur: number;
  /** Les deux côtés ne donnent pas la même échelle (plus de 40 % d'écart) : pièce pas prise. */
  aVerifier: boolean;
  /** null : la pièce n'est pas fermée autour de son nom (pas de mur d'un côté). */
  taille: TaillePiece | null;
}

/**
 * Échelle donnée par une pièce mesurée : √(surface vraie / surface dessinée), donc peu importe quel
 * côté est appelé longueur. Le grand côté vrai est comparé au grand côté dessiné, et le petit au petit :
 * s'ils ne disent pas la même chose, la pièce est « à vérifier » et ne compte pas.
 */
export function mesurePiece(page: PagePlan, t: Extract<ElementPlan, { type: 'texte' }>): MesurePiece | null {
  if (!t.longueur || !t.largeur) return null;
  const taille = tailleDessinee(page, t.position);
  if (!taille || taille.largeur < 100 || taille.hauteur < 100) return { facteur: Number.NaN, aVerifier: true, taille: null };
  const vrai = [t.longueur, t.largeur].sort((a, b) => b - a);
  const dessin = [taille.largeur, taille.hauteur].map((x) => x / 1000).sort((a, b) => b - a);
  const grand = vrai[0]! / dessin[0]!;
  const petit = vrai[1]! / dessin[1]!;
  const facteur = Math.sqrt((vrai[0]! * vrai[1]!) / (dessin[0]! * dessin[1]!));
  return { facteur, aVerifier: Math.max(grand, petit) / Math.min(grand, petit) > 1.4, taille };
}

/** Échelles des pièces mesurées et bonnes d'une page. */
export function echellesDesPieces(page: PagePlan): number[] {
  return textesDePage(page)
    .map((t) => mesurePiece(page, t))
    .filter((m): m is MesurePiece => !!m && !m.aVerifier && Number.isFinite(m.facteur))
    .map((m) => m.facteur);
}
