// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Contrôle automatique des dessins : repère un texte qui touche un trait ou un autre texte
// (ex. le « h » de semi-étanche posé sur le levier d'un interrupteur). Utilisé par les
// tests, sur toutes les combinaisons d'options, et par la fiche de l'atelier.

import { TAILLE_TEXTE } from './constantes';
import { appliquer, largeurTexte, pointArc } from './geometrie';
import type { Dessin, Point, Primitive } from './types';

type Segment = readonly [Point, Point];
type Texte = Primitive & { type: 'texte' };

export interface Chevauchement {
  /** Le texte en cause. */
  texte: string;
  /** Ce qu'il touche : 'trait' ou le texte d'un autre texte. */
  avec: string;
}

function texteDe(p: Texte): string {
  return typeof p.texte === 'string' ? p.texte : p.texte.map((m) => m.texte).join('');
}

/**
 * Contour des lettres d'un texte (4 coins), un peu plus petit que la boîte complète :
 * hauteur des majuscules au-dessus de la ligne d'écriture, petite marge sur les côtés.
 */
export function contourTexte(p: Texte): Point[] {
  const h = p.taille ?? TAILLE_TEXTE;
  const l = largeurTexte(p) * 0.9;
  const base = p.base ?? 'bas';
  // Position de la ligne d'écriture, comme dans rendu-svg.ts.
  const ligne = base === 'haut' ? h * 0.72 : base === 'milieu' ? h * 0.36 : 0;
  const haut = ligne - h * 0.68;
  const bas = ligne + h * 0.05;
  const x0 = p.ancre === 'milieu' ? -l / 2 : p.ancre === 'fin' ? -l : 0;
  const coins: Point[] = [
    [x0, haut],
    [x0 + l, haut],
    [x0 + l, bas],
    [x0, bas],
  ];
  return coins.map((q) => appliquer(q, { rotation: p.angle ?? 0, dx: p.x, dy: p.y }));
}

/** Traits d'une forme, en petits segments (courbes et cercles découpés). */
function segmentsDe(p: Primitive): Segment[] {
  const suite = (pts: Point[], ferme = false): Segment[] => {
    const res: Segment[] = [];
    for (let i = 0; i + 1 < pts.length; i++) res.push([pts[i]!, pts[i + 1]!]);
    if (ferme && pts.length > 2) res.push([pts[pts.length - 1]!, pts[0]!]);
    return res;
  };
  const arc = (cx: number, cy: number, r: number, debut: number, fin: number): Point[] => {
    let etendue = (((fin - debut) % 360) + 360) % 360;
    if (etendue === 0) etendue = 360;
    const n = Math.max(4, Math.ceil(etendue / 10));
    return Array.from({ length: n + 1 }, (_, i) => pointArc(cx, cy, r, debut + (etendue * i) / n));
  };
  switch (p.type) {
    case 'ligne':
      return [
        [
          [p.x1, p.y1],
          [p.x2, p.y2],
        ],
      ];
    case 'polyligne':
      return suite([...p.points], p.ferme);
    case 'cercle':
      return suite(arc(p.cx, p.cy, p.r, 0, 360));
    case 'arc':
      return suite(arc(p.cx, p.cy, p.r, p.debut, p.fin));
    case 'rect':
      return suite(
        [
          [p.x, p.y],
          [p.x + p.l, p.y],
          [p.x + p.l, p.y + p.h],
          [p.x, p.y + p.h],
        ],
        true,
      );
    case 'chemin': {
      const pts: Point[] = [];
      let courant: Point = [0, 0];
      for (const c of p.commandes) {
        if (c[0] === 'M' || c[0] === 'L') {
          courant = [c[1], c[2]];
          pts.push(courant);
        } else if (c[0] === 'Q' || c[0] === 'C') {
          const v = c.slice(1) as number[];
          const ctrl: Point[] = [];
          for (let i = 0; i < v.length; i += 2) ctrl.push([v[i]!, v[i + 1]!]);
          const depart = courant;
          for (let k = 1; k <= 8; k++) pts.push(bezier([depart, ...ctrl], k / 8));
          courant = ctrl[ctrl.length - 1]!;
        } else if (c[0] === 'Z' && pts.length) {
          pts.push(pts[0]!);
        }
      }
      return suite(pts);
    }
    case 'texte':
      return [];
  }
}

function bezier(pts: Point[], t: number): Point {
  let courants = pts;
  while (courants.length > 1) {
    const suivants: Point[] = [];
    for (let i = 0; i + 1 < courants.length; i++) {
      const [a, b] = [courants[i]!, courants[i + 1]!];
      suivants.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
    courants = suivants;
  }
  return courants[0]!;
}

function vectoriel(o: Point, a: Point, b: Point): number {
  return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
}

function segmentsSeCroisent([a, b]: Segment, [c, d]: Segment): boolean {
  const d1 = vectoriel(c, d, a);
  const d2 = vectoriel(c, d, b);
  const d3 = vectoriel(a, b, c);
  const d4 = vectoriel(a, b, d);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

/** Le point est-il dans le polygone convexe (coins dans l'ordre) ? */
function dedans(p: Point, poly: Point[]): boolean {
  let signe = 0;
  for (let i = 0; i < poly.length; i++) {
    const v = vectoriel(poly[i]!, poly[(i + 1) % poly.length]!, p);
    if (v === 0) continue;
    if (signe === 0) signe = Math.sign(v);
    else if (Math.sign(v) !== signe) return false;
  }
  return true;
}

function bords(poly: Point[]): Segment[] {
  return poly.map((p, i) => [p, poly[(i + 1) % poly.length]!] as const);
}

function segmentTouche(s: Segment, poly: Point[]): boolean {
  return dedans(s[0], poly) || dedans(s[1], poly) || bords(poly).some((b) => segmentsSeCroisent(s, b));
}

function polygonesSeTouchent(a: Point[], b: Point[]): boolean {
  return a.some((p) => dedans(p, b)) || b.some((p) => dedans(p, a)) || bords(a).some((s) => bords(b).some((t) => segmentsSeCroisent(s, t)));
}

/** Liste des textes qui touchent un trait ou un autre texte. */
export function chevauchements(d: Dessin): Chevauchement[] {
  const textes = d.primitives.filter((p): p is Texte => p.type === 'texte' && texteDe(p).trim() !== '');
  const traits = d.primitives.flatMap(segmentsDe);
  const res: Chevauchement[] = [];
  const contours = textes.map(contourTexte);
  textes.forEach((t, i) => {
    if (traits.some((s) => segmentTouche(s, contours[i]!))) res.push({ texte: texteDe(t), avec: 'trait' });
    for (let j = i + 1; j < textes.length; j++) {
      if (polygonesSeTouchent(contours[i]!, contours[j]!)) res.push({ texte: texteDe(t), avec: texteDe(textes[j]!) });
    }
  });
  return res;
}
