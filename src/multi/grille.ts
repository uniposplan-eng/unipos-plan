// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Multifilaire libre : la grille. Tout est placé en pas entiers de 2,5 mm ; deux points se touchent
// quand ils sont égaux, jamais « à peu près ».

import type { ElementLibre, PointLibre } from '../modele/types';

export const PAS = 2.5;
/** Écart entre deux pôles et hauteur d'un pôle, en pas. */
export const ENTRE_POLES = 2;
export const HAUT_POLE = 4;

export type Cote = 'haut' | 'bas' | 'gauche' | 'droite';
export const VERS: Record<Cote, PointLibre> = { haut: [0, -1], bas: [0, 1], gauche: [-1, 0], droite: [1, 0] };
const TOUR: Cote[] = ['haut', 'droite', 'bas', 'gauche'];
export const oppose = (c: Cote): Cote => TOUR[(TOUR.indexOf(c) + 2) % 4]!;

type Pose = Pick<ElementLibre, 'x' | 'y' | 'rot' | 'miroir'>;

/** Un point du symbole (son origine : première borne du haut), une fois le symbole miroir, tourné puis posé. */
export function placer(e: Pose, x: number, y: number, unite = 1): PointLibre {
  let [a, b] = [e.miroir ? -x : x, y];
  for (let i = (e.rot ?? 0) / 90; i > 0; i--) [a, b] = [-b, a];
  // « + 0 » : jamais de -0, qui ne serait pas égal à 0 une fois écrit en clé.
  return [e.x * unite + a + 0, e.y * unite + b + 0];
}

export function coteTourne(e: Pose, c: Cote): Cote {
  const i = TOUR.indexOf(e.miroir && (c === 'gauche' || c === 'droite') ? oppose(c) : c);
  return TOUR[(i + (e.rot ?? 0) / 90) % 4]!;
}

export const cle = (p: PointLibre): string => `${p[0]},${p[1]}`;
export const memes = (a: PointLibre, b: PointLibre): boolean => a[0] === b[0] && a[1] === b[1];

/** `p` est sur le segment [a, b], qui est horizontal ou vertical (bouts compris). */
export function surSegment(p: PointLibre, a: PointLibre, b: PointLibre): boolean {
  return (
    (a[0] === b[0] && p[0] === a[0] && p[1] >= Math.min(a[1], b[1]) && p[1] <= Math.max(a[1], b[1])) ||
    (a[1] === b[1] && p[1] === a[1] && p[0] >= Math.min(a[0], b[0]) && p[0] <= Math.max(a[0], b[0]))
  );
}

export const segments = (points: readonly PointLibre[]): [PointLibre, PointLibre][] => points.slice(1).map((p, i) => [points[i]!, p]);

export const surFil = (p: PointLibre, points: readonly PointLibre[]): boolean => segments(points).some(([a, b]) => surSegment(p, a, b));

/** Sans points répétés ni points au milieu d'un trait droit ; un aller-retour est coupé. */
export function simplifier(points: readonly PointLibre[]): PointLibre[] {
  const r: PointLibre[] = [];
  for (const p of points) {
    if (r.length && memes(r[r.length - 1]!, p)) continue;
    while (r.length > 1) {
      const [a, b] = [r[r.length - 2]!, r[r.length - 1]!];
      if (!((a[0] === b[0] && b[0] === p[0]) || (a[1] === b[1] && b[1] === p[1]))) break;
      r.pop();
    }
    if (!r.length || !memes(r[r.length - 1]!, p)) r.push(p);
  }
  return r;
}

/** Chemin à angle droit entre deux points ; `vertical` : part d'abord de haut en bas. */
export const coude = (a: PointLibre, b: PointLibre, vertical: boolean): PointLibre[] =>
  simplifier([a, vertical ? [a[0], b[1]] : [b[0], a[1]], b]);
