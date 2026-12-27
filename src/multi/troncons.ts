// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Multifilaire libre : les tronçons. Un tronçon est la partie d'une ligne comprise entre deux endroits où quelque chose
// se raccorde (une borne, ou un point où trois départs se rejoignent) : ce qu'on voit comme « une ligne ».

import { nouvelId } from '../modele/document';
import type { FeuilleLibre, FilLibre, PointLibre } from '../modele/types';
import { cle, memes, PAS, segments, simplifier, surFil, surSegment } from './grille';
import { bornesDe } from './reseau';

const signe = (a: PointLibre, b: PointLibre): PointLibre => [Math.sign(b[0] - a[0]), Math.sign(b[1] - a[1])];

/** Le fil sans sa partie droite de `a` à `b` : rien, un ou deux morceaux. */
export function oter(w: FilLibre, a: PointLibre, b: PointLibre): FilLibre[] {
  const i = segments(w.points).findIndex(([p, q]) => surSegment(a, p, q) && surSegment(b, p, q));
  if (i < 0) return [w];
  const p = w.points[i]!;
  const loin = (x: PointLibre) => Math.abs(x[0] - p[0]) + Math.abs(x[1] - p[1]);
  const [un, deux] = loin(a) <= loin(b) ? [a, b] : [b, a];
  const avant = simplifier([...w.points.slice(0, i + 1), un]);
  const apres = simplifier([deux, ...w.points.slice(i + 1)]);
  return [
    ...(avant.length > 1 ? [{ ...w, points: avant }] : []),
    ...(apres.length > 1 ? [{ ...w, id: avant.length > 1 ? nouvelId() : w.id, points: apres }] : []),
  ];
}

/** Tous les fils sans ce chemin. */
export const oterChemin = (fils: readonly FilLibre[], chemin: readonly PointLibre[]): FilLibre[] =>
  segments(chemin).reduce<FilLibre[]>((r, [a, b]) => r.flatMap((w) => oter(w, a, b)), [...fils]);

/** Ce qu'il faut savoir d'une feuille pour y suivre une ligne. */
class Lignes {
  private readonly traits: [PointLibre, PointLibre][];
  private readonly bornes: Set<string>;
  /** Là où une ligne peut tourner, finir ou en rencontrer une autre. */
  private readonly points: PointLibre[];

  constructor(f: Pick<FeuilleLibre, 'elements' | 'fils'>) {
    this.traits = f.fils.flatMap((w) => segments(w.points));
    const b = f.elements.flatMap(bornesDe).map((x) => x.point);
    this.bornes = new Set(b.map(cle));
    this.points = [...b, ...f.fils.flatMap((w) => w.points)];
  }

  borne(p: PointLibre): boolean {
    return this.bornes.has(cle(p));
  }

  departs(p: PointLibre): PointLibre[] {
    const r = new Map<string, PointLibre>();
    for (const [a, b] of this.traits) {
      if (!surSegment(p, a, b)) continue;
      for (const bout of [a, b]) if (!memes(bout, p)) r.set(cle(signe(p, bout)), signe(p, bout));
    }
    return [...r.values()];
  }

  /** Le premier point rencontré en partant de `p` dans ce sens. */
  private suivant(p: PointLibre, sens: PointLibre): PointLibre | undefined {
    const long = (q: PointLibre) => Math.abs(q[0] - p[0]) + Math.abs(q[1] - p[1]);
    const devant = this.traits.filter(([a, b]) => surSegment(p, a, b) && [a, b].some((x) => !memes(x, p) && memes(signe(p, x), sens)));
    return this.points
      .filter((q) => !memes(p, q) && memes(signe(p, q), sens) && devant.some(([a, b]) => surSegment(q, a, b)))
      .sort((x, y) => long(x) - long(y))[0];
  }

  /** Chemin suivi depuis `p` jusqu'à une borne, un point de raccordement ou un bout libre. */
  suivre(p: PointLibre, sens: PointLibre): PointLibre[] {
    const chemin = [p];
    const vus = new Set([cle(p)]);
    let [ici, vers] = [p, sens];
    for (;;) {
      const q = this.suivant(ici, vers);
      if (!q) return chemin;
      chemin.push(q);
      if (vus.has(cle(q)) || this.borne(q)) return chemin;
      vus.add(cle(q));
      const suite = this.departs(q).filter((s) => !(s[0] === -vers[0] && s[1] === -vers[1]));
      if (suite.length !== 1) return chemin;
      [ici, vers] = [q, suite[0]!];
    }
  }

  /** Entre quels points voisins se trouve `p`, sur un trait. */
  autour(p: PointLibre, a: PointLibre, b: PointLibre): [PointLibre, PointLibre] {
    const k = a[0] === b[0] ? 1 : 0;
    const [bas, haut] = a[k] <= b[k] ? [a, b] : [b, a];
    const sur = this.points.filter((q) => surSegment(q, a, b));
    const avant = sur.filter((q) => q[k] <= p[k]).reduce((m, q) => (q[k] > m[k] ? q : m), bas);
    const apres = sur.filter((q) => q[k] > p[k]).reduce((m, q) => (q[k] < m[k] ? q : m), haut);
    return memes(avant, apres) ? [bas, haut] : [avant, apres];
  }
}

/**
 * Fils qui restent quand ces appareils s'en vont : chacun emporte les lignes de ses bornes, jusqu'au prochain appareil
 * ou au prochain point de raccordement. Une ligne qui ne fait que passer par sa borne reste.
 */
export function sansBranches(
  f: FeuilleLibre,
  partis: ReadonlySet<string>,
  oterDe: (chemin: PointLibre[], fils: FilLibre[]) => FilLibre[],
): FilLibre[] {
  const elements = f.elements.filter((e) => !partis.has(e.id));
  let fils = f.fils;
  for (const e of f.elements) {
    if (!partis.has(e.id)) continue;
    for (const { point } of bornesDe(e)) {
      const l = new Lignes({ elements, fils });
      const departs = l.departs(point);
      if (departs.length === 1 && !l.borne(point)) fils = oterDe(l.suivre(point, departs[0]!), fils);
    }
  }
  return fils;
}

/** Tronçon du fil `id` le plus proche de ce point (mm). */
export function tronconEn(f: FeuilleLibre, id: string, x: number, y: number): PointLibre[] | undefined {
  const w = f.fils.find((v) => v.id === id);
  if (!w) return undefined;
  const entre = (v: number, m: number, n: number) => Math.max(Math.min(m, n), Math.min(Math.max(m, n), v));
  const proche = segments(w.points)
    .map(([a, b]) => {
      const p: PointLibre = [entre(x / PAS, a[0], b[0]), entre(y / PAS, a[1], b[1])];
      return { a, b, p, d: Math.hypot(p[0] - x / PAS, p[1] - y / PAS) };
    })
    .sort((m, n) => m.d - n.d)[0];
  if (!proche) return undefined;
  const l = new Lignes(f);
  const [un, deux] = l.autour(proche.p, proche.a, proche.b);
  const sens = signe(un, deux);
  // Une borne ou un raccordement arrête la ligne ; un simple coin, non.
  const suite = (p: PointLibre, vient: PointLibre): PointLibre[] => {
    const autres = l.departs(p).filter((s) => !(s[0] === -vient[0] && s[1] === -vient[1]));
    return l.borne(p) || autres.length !== 1 ? [p] : l.suivre(p, autres[0]!);
  };
  return simplifier([...suite(un, [-sens[0], -sens[1]]).reverse(), ...suite(deux, sens)]);
}

/** Ce tronçon est encore dessiné, tel qu'on l'avait choisi. */
export const tronconLa = (f: FeuilleLibre, chemin: readonly PointLibre[]): boolean =>
  chemin.length > 1 &&
  segments(chemin).every(([a, b]) => {
    const n = Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]);
    const s = signe(a, b);
    return Array.from({ length: n + 1 }, (_, i): PointLibre => [a[0] + s[0] * i, a[1] + s[1] * i]).every((p) =>
      f.fils.some((w) => surFil(p, w.points)),
    );
  });
