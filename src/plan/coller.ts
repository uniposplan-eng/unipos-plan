// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Collage au mur (sa demande du 22/12/2026 : « le symbole touche exactement la face du mur, du côté où
// je l'ai amené »). Tout est mesuré sur les traits du symbole tel qu'il se dessine (taille, sens,
// miroir et orientation compris), jamais sur son point de pose ni sur l'axe du mur.

import type { Point, SymbolePlace } from '../modele/plan';
import { EPAISSEUR_TRAIT } from '../symboles/constantes';
import { ajouter, arcDeMur, direction, fois, gauche, projeterSurMur, soustraire, type Mur } from './geometrie';
import { estCarreSurPlan, pointsEncre, serecouvrent, type Placable } from './symboles-plan';

/** Le bord du trait touche la face du mur : la moitié de son épaisseur, en unités de symbole. */
export const CONTACT_MUR = EPAISSEUR_TRAIT / 2;
/**
 * Interrupteurs, boutons, et tout ce qui est carré (coffret, centrale, appareil sans sa prise ni sa boîte) : petit jour
 * devant le mur, sinon leur trait se confond avec le sien (ses demandes du 31/12/2026).
 */
const JOUR_MUR = 0.8;
const AVEC_JOUR: ReadonlySet<string> = new Set(['interrupteur', 'bouton-poussoir']);

/** Du milieu du trait le plus proche à la face du mur, en unités de symbole. */
export const contactMur = (p: Pick<Placable, 'noeud' | 'mural'>): number =>
  CONTACT_MUR + (AVEC_JOUR.has(p.noeud.type) || estCarreSurPlan(p) ? JOUR_MUR : 0);

const scalaire = (a: Point, b: Point) => a.x * b.x + a.y * b.y;
const tour = (a: number) => ((a % 360) + 360) % 360;
/** Écart entre deux angles, de -180 à 180. */
const ecartAngle = (a: number, b: number) => tour(a - b + 180) - 180;
const centieme = (a: number) => Math.round(a * 100) / 100;
const angleDe = (n: Point) => (Math.atan2(n.y, n.x) * 180) / Math.PI;

interface Face {
  mur: Mur;
  /** Point de l'axe du mur en face du point donné. */
  axe: Point;
  /** Vers la pièce, perpendiculaire au mur. */
  n: Point;
  /** Distance du point à la face (0 dans l'épaisseur du mur). */
  distance: number;
  /** Le point est dans l'épaisseur du mur : son côté est incertain. */
  dedans: boolean;
}

/** Face du mur du côté du point `p`. */
function faceVers(p: Point, mur: Mur): Face {
  const projection = projeterSurMur(p, mur);
  const arc = arcDeMur(mur.p1, mur.p2, mur.fleche);
  const v = soustraire(p, projection.point);
  let n = gauche(direction(mur.p1, mur.p2));
  if (arc) {
    const r = soustraire(projection.point, arc.centre);
    const l = Math.hypot(r.x, r.y) || 1;
    n = { x: r.x / l, y: r.y / l };
  }
  if (scalaire(v, n) < 0) n = fois(n, -1);
  return {
    mur,
    axe: projection.point,
    n,
    distance: Math.max(0, projection.distance - mur.epaisseur / 2),
    dedans: projection.distance < mur.epaisseur / 2,
  };
}

/** Distance signée d'un point à la face du mur, du côté `n` : négative = dans le mur (ou derrière). */
function ecartFace(q: Point, mur: Mur, axe: Point, n: Point): number {
  const arc = arcDeMur(mur.p1, mur.p2, mur.fleche);
  if (!arc) return scalaire(soustraire(q, axe), n) - mur.epaisseur / 2;
  const d = Math.hypot(q.x - arc.centre.x, q.y - arc.centre.y);
  const dehors = scalaire(soustraire(axe, arc.centre), n) > 0;
  return (dehors ? d - arc.rayon : arc.rayon - d) - mur.epaisseur / 2;
}

/** Écart entre le dessin du symbole et sa place contre la face du mur (0 = bien collé, négatif = trop près ou dans le mur). */
function ecartDessin(place: SymbolePlace, p: Placable, f: number, face: Pick<Face, 'mur' | 'axe' | 'n'>): number {
  const encre = pointsEncre(place, p, f);
  return Math.min(...encre.map((q) => ecartFace(q, face.mur, face.axe, face.n))) - contactMur(p) * f * (place.taille ?? 1);
}

/** Avance ou recule le symbole, perpendiculairement au mur, jusqu'à ce que son dessin touche la face. */
function toucher(place: SymbolePlace, p: Placable, f: number, face: Pick<Face, 'mur' | 'axe' | 'n'>): SymbolePlace {
  let s = place;
  // Mur droit : une fois suffit ; mur rond : quelques pas.
  for (let i = 0; i < 12; i++) {
    const e = ecartDessin(s, p, f, face);
    if (!Number.isFinite(e)) return place;
    if (Math.abs(e) < 0.01) return s;
    s = { ...s, position: ajouter(s.position, fois(face.n, -e)) };
  }
  // Symbole plus grand que le creux d'un petit mur rond : aucun endroit ne convient, il ne part pas au loin.
  return Math.abs(ecartDessin(s, p, f, face)) < 1 ? s : place;
}

/** Contour d'un mur droit (rectangle) ; mur rond : petits morceaux droits. */
export function contoursMur(m: Mur): Point[][] {
  const arc = arcDeMur(m.p1, m.p2, m.fleche);
  const points: Point[] = [m.p1];
  if (arc) {
    const angle = (q: Point) => Math.atan2(q.y - arc.centre.y, q.x - arc.centre.x);
    const sens = arc.balayage ? 1 : -1;
    const total = ((((angle(m.p2) - angle(m.p1)) * sens) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
    const nb = Math.max(2, Math.ceil(total / 0.15));
    for (let i = 1; i < nb; i++) {
      const a = angle(m.p1) + (sens * total * i) / nb;
      points.push({ x: arc.centre.x + arc.rayon * Math.cos(a), y: arc.centre.y + arc.rayon * Math.sin(a) });
    }
  }
  points.push(m.p2);
  return points.slice(1).map((b, i) => {
    const a = points[i]!;
    const n = fois(gauche(direction(a, b)), m.epaisseur / 2);
    return [ajouter(a, n), ajouter(b, n), soustraire(b, n), soustraire(a, n)];
  });
}

/** Rectangle du dessin, dans le sens du mur. */
function cadreEncre(place: SymbolePlace, p: Placable, f: number, n: Point): { coins: Point[]; milieu: number; long: Point } {
  const long = { x: -n.y, y: n.x };
  const encre = pointsEncre(place, p, f);
  const le = encre.map((q) => scalaire(q, long));
  const tr = encre.map((q) => scalaire(q, n));
  // Bords des traits, pas leur milieu : dans un coin, il touche aussi le mur d'à côté sans y mordre.
  const demi = contactMur(p) * f * (place.taille ?? 1);
  const [l0, l1, t0, t1] = [Math.min(...le) - demi, Math.max(...le) + demi, Math.min(...tr) - demi, Math.max(...tr) + demi];
  const point = (l: number, t: number) => ajouter(fois(long, l), fois(n, t));
  return { coins: [point(l0, t0), point(l1, t0), point(l1, t1), point(l0, t1)], milieu: (l0 + l1) / 2, long };
}

/**
 * Coin d'une pièce : le symbole collé à un mur ne doit pas entrer dans le mur d'à côté. Il glisse le
 * long de son mur, vers la pièce visée, juste assez pour en sortir ; trop à l'étroit, il reste là.
 */
function horsDesAutresMurs(place: SymbolePlace, p: Placable, f: number, face: Face, murs: readonly Mur[], vise: Point): SymbolePlace {
  if (arcDeMur(face.mur.p1, face.mur.p2, face.mur.fleche)) return place;
  const { coins, long, milieu } = cadreEncre(place, p, f, face.n);
  const obstacles = murs.filter((m) => m.id !== face.mur.id).map((m) => ({ m, contours: contoursMur(m) }));
  const gene = (contours: readonly Point[][], v: number) => {
    const c = coins.map((q) => ajouter(q, fois(long, v)));
    return contours.some((x) => serecouvrent(c, x, -0.5));
  };
  let v = 0;
  for (const { m, contours } of obstacles) {
    if (!gene(contours, v)) continue;
    const vers = scalaire(faceVers(vise, m).n, long);
    const sortir = (sens: number) => {
      let bas = 0;
      let haut = 50;
      while (haut < 3000 && gene(contours, v + sens * haut)) [bas, haut] = [haut, haut * 2];
      for (let i = 0; i < 24; i++) {
        const milieu = (bas + haut) / 2;
        if (gene(contours, v + sens * milieu)) bas = milieu;
        else haut = milieu;
      }
      return sens * haut;
    };
    // Mur presque dans le même sens (une suite du même mur) : le plus court des deux côtés.
    if (Math.abs(vers) < 0.1) {
      const [a, b] = [sortir(1), sortir(-1)];
      v += Math.abs(a) <= Math.abs(b) ? a : b;
    } else v += sortir(Math.sign(vers));
  }
  if (!v || obstacles.some((o) => gene(o.contours, v))) return place;
  // Jamais au-delà du bout de son mur : il n'y toucherait plus rien.
  const [a, b] = [scalaire(face.mur.p1, long), scalaire(face.mur.p2, long)];
  if (milieu + v < Math.min(a, b) - 1 || milieu + v > Math.max(a, b) + 1) return place;
  return { ...place, position: ajouter(place.position, fois(long, v)) };
}

interface Contact {
  face: Face;
  /** Sens du symbole par rapport à la perpendiculaire du mur (0 : son entrée est contre le mur). */
  relatif: number;
  /** De combien son milieu dépasse déjà le bout du mur (0 : en face du mur). */
  depasse: number;
}

/** Murs que le symbole touche déjà (à `tolerance` près) ; d'abord celui vers lequel il est tourné. */
export function mursTouches(place: SymbolePlace, p: Placable, f: number, murs: readonly Mur[], tolerance = p.mural ? 60 : 30): Contact[] {
  const encre = pointsEncre(place, p, f);
  if (!encre.length) return [];
  const milieu = {
    x: (Math.min(...encre.map((q) => q.x)) + Math.max(...encre.map((q) => q.x))) / 2,
    y: (Math.min(...encre.map((q) => q.y)) + Math.max(...encre.map((q) => q.y))) / 2,
  };
  // Interrupteur d'avant le 31/12/2026, collé sans son petit jour : il touche son mur aussi, quelle que soit l'échelle.
  const jour = (contactMur(p) - CONTACT_MUR) * f * (place.taille ?? 1);
  const contacts = murs.flatMap((mur) => {
    const face = faceVers(milieu, mur);
    const e = ecartDessin(place, p, f, face);
    const ecart = e < 0 ? Math.max(0, -e - jour) : e;
    // Loin des bouts du mur, son point le plus proche n'est pas en face : il ne le touche pas.
    const travers = Math.abs(scalaire(soustraire(milieu, face.axe), { x: -face.n.y, y: face.n.x }));
    if (ecart > tolerance || travers > 300) return [];
    const relatif = centieme(ecartAngle(place.rotation, angleDe(face.n)));
    return [{ face, relatif: Math.abs(relatif) < 1.5 ? 0 : relatif, ecart, depasse: travers < 1 ? 0 : travers }];
  });
  return contacts.sort(
    (a, b) => Number(a.relatif !== 0) - Number(b.relatif !== 0) || Number(a.depasse > 0) - Number(b.depasse > 0) || a.ecart - b.ecart,
  );
}

/**
 * Sens d'un symbole contre un mur dont la pièce est du côté `n`. Un symbole mural, ou à peu près carré,
 * a son entrée contre le mur ; un symbole long (coffret, compteur, centrale, codeur) est à plat le long
 * du mur, lisible de gauche à droite ou de bas en haut : il les tournait tous à la main (22/12/2026).
 */
function sensContre(place: SymbolePlace, p: Placable, n: Point): number {
  const normale = angleDe(n);
  if (p.mural) return centieme(normale);
  const encre = pointsEncre({ ...place, rotation: 0, position: { x: 0, y: 0 } }, p, 1);
  const etendue = (v: number[]) => Math.max(...v) - Math.min(...v);
  const plat = encre.length > 0 && etendue(encre.map((q) => q.x)) > 1.3 * etendue(encre.map((q) => q.y));
  if (!plat) return centieme(normale);
  const a = ecartAngle(normale + 90, 0);
  // De -90 (compris) à 90 degrés : jamais la tête en bas.
  return centieme(tour(a >= 89.5 ? a - 180 : a < -90.5 ? a + 180 : a));
}

export interface Collage {
  /** Symbole à coller : sa position ne compte pas, son sens non plus sauf `avant`. */
  place: SymbolePlace;
  placable: Placable;
  /** Taille des symboles de la page (facteurSymboles). */
  f: number;
  murs: readonly Mur[];
  /** Là où l'utilisateur l'amène, sans grille ni lignes vertes : choisit le mur et son côté. */
  vise: Point;
  /** Point qui donne la place le long du mur (mis sur la grille, calé) ; à défaut, `vise`. */
  long?: Point;
  /** Distance (mm) à la face du mur en deçà de laquelle il s'y colle. */
  tolerance: number;
  /** Glissement : le symbole avant de bouger, et de combien il a bougé (sans grille). */
  avant?: { place: SymbolePlace; vecteur: Point };
  /** Quarts de tour demandés pendant la pose (clic droit). */
  tourner?: number;
}

/** Symbole collé au mur le plus proche : son dessin touche la face, du côté visé. Null loin de tout mur. */
export function collerAuMur(c: Collage): SymbolePlace | null {
  const colle = collerIci(c);
  if (!colle) return null;
  const { place, mur } = colle;
  const touche = (s: SymbolePlace) => mursTouches(s, c.placable, c.f, [mur], 1).length > 0;
  if (!mur.fleche || touche(place)) return place;
  // Bout d'un mur rond : le cercle continue, pas le mur. Il revient vers le milieu jusqu'à toucher le mur.
  const arc = arcDeMur(mur.p1, mur.p2, mur.fleche);
  if (!arc) return place;
  const corde = fois(ajouter(mur.p1, mur.p2), 0.5);
  const u = direction(mur.p1, mur.p2);
  const sommet = [fois(gauche(u), Math.abs(mur.fleche)), fois(gauche(u), -Math.abs(mur.fleche))]
    .map((v) => ajouter(corde, v))
    .sort((a, b) => projeterSurMur(a, mur).distance - projeterSurMur(b, mur).distance)[0]!;
  const long = c.long ?? c.vise;
  for (let k = 0.1; k < 1.05; k += 0.1) {
    const essai = collerIci({ ...c, long: ajouter(long, fois(soustraire(sommet, long), k)) });
    if (essai && essai.mur.id === mur.id && touche(essai.place)) return essai.place;
  }
  return place;
}

function collerIci(c: Collage): { place: SymbolePlace; mur: Mur } | null {
  const { placable: p, f, murs, vise } = c;
  const contacts = c.avant ? mursTouches(c.avant.place, p, f, murs) : [];
  const ancien = contacts[0];
  let face: Face | null = null;
  let rang = Infinity;
  for (const mur of murs) {
    const x = faceVers(vise, mur);
    let d = x.distance;
    // Un symbole qui glisse le long de son mur y reste, même tenu par son bout le plus loin du mur ou
    // posé dans un coin : ce mur compte pour la distance dont le geste l'en écarte.
    const place = contacts.findIndex((k) => k.face.mur.id === mur.id);
    if (c.avant && place >= 0) {
      const { n, axe } = contacts[place]!.face;
      const arrive = ajouter(axe, c.avant.vecteur);
      const reste = projeterSurMur(arrive, mur).point;
      const auBout = Math.abs(scalaire(soustraire(arrive, reste), { x: -n.y, y: n.x }));
      d = Math.min(d, Math.abs(scalaire(c.avant.vecteur, n)) + auBout + place * 0.01);
    }
    if (d <= c.tolerance && d < rang) [face, rang] = [x, d];
  }
  if (!face) return null;
  // Pointeur dans l'épaisseur du mur : le symbole garde le côté où il était.
  const { id } = face.mur;
  const surLui = contacts.find((x) => x.face.mur.id === id);
  if (face.dedans && surLui && scalaire(surLui.face.n, face.n) < 0) face = { ...face, n: fois(face.n, -1) };

  const long = c.long ?? vise;
  let axe = projeterSurMur(long, face.mur).point;
  if (surLui && c.avant && !face.mur.fleche) {
    // Posé un peu au-delà du bout du mur : il y reste, au lieu de sauter en face du mur.
    const { mur } = face;
    const u = { x: -face.n.y, y: face.n.x };
    const { position } = c.avant.place;
    const auBout = (q: Point) => scalaire(soustraire(q, projeterSurMur(q, mur).point), u);
    const m = Math.abs(auBout(position));
    axe = ajouter(axe, fois(u, Math.max(-m, Math.min(m, auBout(long)))));
  }
  if (face.mur.fleche) {
    // Mur rond : la perpendiculaire change avec la place le long du mur.
    const ici = faceVers(long, face.mur);
    face = { ...face, axe, n: scalaire(ici.n, face.n) < 0 ? fois(ici.n, -1) : ici.n };
  } else face = { ...face, axe };

  const normale = angleDe(face.n);
  // Tourné à la main, ou posé à plat : il le reste. Dans un coin, il touche deux murs à la fois : son
  // sens est repris par rapport à celui où il va.
  const garde = ancien && (ancien.relatif || !p.mural) ? (surLui ?? ancien) : undefined;
  const rotation = garde ? centieme(tour(normale + garde.relatif)) : centieme(tour(sensContre(c.place, p, face.n) + (c.tourner ?? 0)));
  let s: SymbolePlace = { ...c.place, position: axe, rotation };
  // Interrupteur : il reste à l'écran comme il était (debout le plus souvent) en changeant de mur.
  if (c.avant && p.noeud.type === 'interrupteur') {
    const { orientation, ...sans } = s;
    const o = centieme(tour((orientation ?? 0) + c.avant.place.rotation - rotation));
    s = o ? { ...sans, orientation: o } : sans;
  }
  // Passé sur un autre mur : c'est le milieu du dessin, celui qu'on voit bouger, qui garde sa place.
  if (c.avant && Math.abs(ecartAngle(rotation, c.avant.place.rotation)) > 1) {
    const encre = pointsEncre(c.avant.place, p, f);
    if (encre.length && c.long) {
      const milieu = (v: number[]) => (Math.min(...v) + Math.max(...v)) / 2;
      const centre = { x: milieu(encre.map((q) => q.x)), y: milieu(encre.map((q) => q.y)) };
      const voulu = projeterSurMur(ajouter(centre, soustraire(c.long, c.avant.place.position)), face.mur).point;
      const cadre = cadreEncre(s, p, f, face.n);
      s = { ...s, position: ajouter(s.position, fois(cadre.long, scalaire(voulu, cadre.long) - cadre.milieu)) };
    }
  }
  s = toucher(s, p, f, face);
  return { place: horsDesAutresMurs(s, p, f, face, murs, vise), mur: face.mur };
}

/**
 * Réglage changé dans le panneau (applique, protection enfant, nombre…) : le dessin change, le symbole
 * reste contre son mur, ou au même endroit s'il n'en touche aucun.
 */
export function garderPlace(place: SymbolePlace, avant: Placable, apres: Placable, f: number, murs: readonly Mur[]): SymbolePlace {
  const contact = mursTouches(place, avant, f, murs)[0];
  if (contact) return toucher(place, apres, f, contact.face);
  if (avant.mural === apres.mural) return place;
  const milieu = (p: Placable) => {
    const e = pointsEncre(place, p, f);
    const m = (v: number[]) => (Math.min(...v) + Math.max(...v)) / 2;
    return { x: m(e.map((q) => q.x)), y: m(e.map((q) => q.y)) };
  };
  return { ...place, position: ajouter(place.position, soustraire(milieu(avant), milieu(apres))) };
}

/**
 * Symbole changé sur place (taille, sens, miroir, orientation) : s'il touchait un mur, il le touche
 * encore, au lieu de flotter devant ou d'y entrer.
 */
export function resterContreLeMur(avant: SymbolePlace, apres: SymbolePlace, p: Placable, f: number, murs: readonly Mur[]): SymbolePlace {
  const contact = mursTouches(avant, p, f, murs)[0];
  return contact ? toucher(apres, p, f, contact.face) : apres;
}

/**
 * « Recoller aux murs » (anciens plans, 22/12/2026) : les symboles déjà posés contre un mur, mais dont le
 * dessin ne le touche pas tout à fait ou y entre un peu, avancent ou reculent jusqu'à toucher sa face.
 * Ni leur sens ni leur place le long du mur ne changent ; un symbole loin des murs ne bouge pas. Ceux d'un
 * même `groupe` (bloc, points sous une même plaque) bougent d'un seul tenant, sans qu'aucun n'entre dans
 * le mur : sinon une plaque double devenait deux plaques simples. Un symbole verrouillé ne bouge jamais,
 * ni ceux de son groupe. Ne renvoie que ceux qui changent.
 */
export function recollerAuxMurs(
  symboles: readonly SymbolePlace[],
  placable: (s: SymbolePlace) => Placable | undefined,
  f: number,
  murs: readonly Mur[],
  groupe: (s: SymbolePlace) => string | undefined = (s) => s.bloc,
): SymbolePlace[] {
  // Dans un coin, un groupe s'écarte d'un mur, puis de l'autre : un seul clic doit suffire (31/12/2026).
  const changes = new Map<string, SymbolePlace>();
  for (let tour = 0; tour < 4; tour++) {
    const ici = symboles.map((s) => changes.get(s.id) ?? s);
    const bouges = recollerUneFois(ici, placable, f, murs, groupe);
    if (!bouges.length) break;
    for (const s of bouges) changes.set(s.id, s);
  }
  return symboles.flatMap((s) => changes.get(s.id) ?? []);
}

function recollerUneFois(
  symboles: readonly SymbolePlace[],
  placable: (s: SymbolePlace) => Placable | undefined,
  f: number,
  murs: readonly Mur[],
  groupe: (s: SymbolePlace) => string | undefined,
): SymbolePlace[] {
  /** De combien bouger, et vers la pièce (positif) ou vers le mur (négatif). */
  const pas = (s: SymbolePlace): { v: Point; sort: number } | null => {
    const p = placable(s);
    if (!p) return null;
    const pousses = mursTouches(s, p, f, murs).map(({ face }) => {
      const v = soustraire(toucher(s, p, f, face).position, s.position);
      return { v, sort: scalaire(v, face.n) };
    });
    // Dans un coin, un carré bien placé devant son mur garde aussi son petit jour devant l'autre.
    const bien = pousses[0] && Math.hypot(pousses[0].v.x, pousses[0].v.y) < 1;
    return (bien && !p.mural && estCarreSurPlan(p) && pousses.find((x) => x.sort >= 1)) || pousses[0] || null;
  };
  const fixes = new Set(symboles.filter((s) => s.verrouille).map(groupe));
  const deGroupe = new Map<string, { v: Point; sort: number } | null>();
  for (const s of symboles) {
    const g = groupe(s);
    if (g === undefined) continue;
    const [avant, ici] = [deGroupe.get(g) ?? null, pas(s)];
    deGroupe.set(g, avant && (!ici || avant.sort >= ici.sort) ? avant : ici);
  }
  return symboles.flatMap((s) => {
    const g = groupe(s);
    if (s.verrouille || (g !== undefined && fixes.has(g))) return [];
    const v = (g === undefined ? pas(s) : deGroupe.get(g))?.v;
    // Moins d'un millimètre : rien à voir, rien à changer.
    return v && Math.hypot(v.x, v.y) >= 1 ? [{ ...s, position: ajouter(s.position, v) }] : [];
  });
}
