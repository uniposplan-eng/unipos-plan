// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Lignes vertes d'alignement : en déplaçant ou en posant un symbole (ex. des spots), il se cale
// sur les autres symboles de la même ligne ou de la même colonne, et à égale distance de ses
// voisins. Une ligne verte montre l'alignement, des cotes vertes montrent les écarts égaux
// (quadrillage de spots).

import type { Point } from '../modele/plan';

/** Trait vert à dessiner : ligne d'alignement, ou écart égal entre deux symboles voisins. */
export interface TraitGuide {
  type: 'alignement' | 'ecart';
  a: Point;
  b: Point;
}

export interface Guides {
  /** Petit décalage à ajouter pour tomber pile sur l'alignement (mm réels). */
  correction: Point;
  traits: TraitGuide[];
}

/** Deux positions sont alignées à moins de ce jeu (mm réels). */
const JEU = 0.5;

type Axe = 'x' | 'y';
const autre = (a: Axe): Axe => (a === 'x' ? 'y' : 'x');

/** Positions possibles le long de la rangée : prolonger l'écart des voisins, ou se mettre au milieu. */
function positionsEgales(valeurs: number[], v: number): number[] {
  const avant = valeurs.filter((x) => x < v - JEU).sort((a, b) => b - a);
  const apres = valeurs.filter((x) => x > v + JEU).sort((a, b) => a - b);
  const res: number[] = [];
  if (avant.length >= 2) res.push(avant[0]! + (avant[0]! - avant[1]!));
  if (apres.length >= 2) res.push(apres[0]! - (apres[1]! - apres[0]!));
  if (avant.length && apres.length) res.push((avant[0]! + apres[0]!) / 2);
  return res;
}

/** Valeurs de la rangée (le long de `axe`) des symboles alignés sur `p` dans l'autre sens. */
function rangee(p: Point, autres: readonly Point[], axe: Axe): number[] {
  const t = autre(axe);
  return autres.filter((o) => Math.abs(o[t] - p[t]) <= JEU).map((o) => o[axe]);
}

/**
 * Calage des symboles déplacés (`bouges`, positions déjà déplacées) sur les autres symboles de la
 * page, à `tol` près (mm réels). Égale distance : seulement quand un seul symbole bouge.
 */
export function guidesSymboles(bouges: readonly Point[], autres: readonly Point[], tol: number): Guides {
  if (!bouges.length || !autres.length) return { correction: { x: 0, y: 0 }, traits: [] };
  // 1. Alignement simple (même x ou même y qu'un autre symbole), axe par axe.
  const aligner = (axe: Axe): number => {
    let mieux = 0;
    let ecart = tol;
    for (const m of bouges)
      for (const o of autres) {
        const d = o[axe] - m[axe];
        if (Math.abs(d) <= ecart) [ecart, mieux] = [Math.abs(d), d];
      }
    return mieux;
  };
  const correction = { x: aligner('x'), y: aligner('y') };
  // 2. Égale distance dans la rangée (une fois calé dans l'autre sens).
  if (bouges.length === 1) {
    const m = bouges[0]!;
    const cale = { x: m.x + correction.x, y: m.y + correction.y };
    for (const axe of ['x', 'y'] as const) {
      let ecart = Math.abs(correction[axe]) > 0 ? Math.abs(correction[axe]) : tol;
      for (const c of positionsEgales(rangee(cale, autres, axe), m[axe])) {
        const d = c - m[axe];
        if (Math.abs(d) <= ecart) [ecart, correction[axe]] = [Math.abs(d), d];
      }
    }
  }
  // 3. Traits verts autour de la position finale.
  const finales = bouges.map((m) => ({ x: m.x + correction.x, y: m.y + correction.y }));
  const traits: TraitGuide[] = [];
  for (const axe of ['x', 'y'] as const) {
    const t = autre(axe);
    // Ligne d'alignement : même `axe` → ligne le long de `t`, d'un bout à l'autre des symboles alignés.
    for (const f of finales) {
      const alignes = autres.filter((o) => Math.abs(o[axe] - f[axe]) <= JEU);
      if (!alignes.length) continue;
      const vals = [f[t], ...alignes.map((o) => o[t])];
      const a = { [axe]: f[axe], [t]: Math.min(...vals) } as unknown as Point;
      const b = { [axe]: f[axe], [t]: Math.max(...vals) } as unknown as Point;
      if (!traits.some((x) => x.type === 'alignement' && x.a.x === a.x && x.a.y === a.y && x.b.x === b.x && x.b.y === b.y))
        traits.push({ type: 'alignement', a, b });
    }
  }
  if (finales.length === 1) {
    const f = finales[0]!;
    for (const axe of ['x', 'y'] as const) {
      const t = autre(axe);
      const vals = [...new Set([f[axe], ...rangee(f, autres, axe)])].sort((a, b) => a - b);
      const i = vals.indexOf(f[axe]);
      if (vals.length < 3) continue;
      // Écarts égaux de part et d'autre du symbole, de proche en proche.
      const ecarts: [number, number][] = [];
      const suivre = (pas: -1 | 1, gabarit: number) => {
        for (let j = i; j + pas >= 0 && j + pas < vals.length; j += pas) {
          if (Math.abs(Math.abs(vals[j + pas]! - vals[j]!) - gabarit) > JEU) break;
          ecarts.push([vals[j]!, vals[j + pas]!]);
        }
      };
      const gauche = i > 0 ? vals[i]! - vals[i - 1]! : NaN;
      const droite = i < vals.length - 1 ? vals[i + 1]! - vals[i]! : NaN;
      if (i > 0) suivre(-1, gauche);
      if (i < vals.length - 1) suivre(1, Number.isNaN(gauche) ? droite : gauche);
      if (ecarts.length < 2 && i < vals.length - 1 && !Number.isNaN(gauche) && Math.abs(gauche - droite) > JEU) {
        ecarts.length = 0;
        suivre(1, droite);
      }
      if (ecarts.length < 2) continue;
      for (const [u, v] of ecarts)
        traits.push({
          type: 'ecart',
          a: { [axe]: u, [t]: f[t] } as unknown as Point,
          b: { [axe]: v, [t]: f[t] } as unknown as Point,
        });
    }
  }
  return { correction, traits };
}

/**
 * Calage d'un point qu'on dessine (bout de mur, de ligne…) sur les points de la page : même x ou
 * même y qu'un coin existant, à `tol` près (mm réels). Seulement sur les axes demandés (un mur déjà
 * redressé à l'horizontale ne se cale qu'en x).
 */
export function guidesPoint(p: Point, autres: readonly Point[], tol: number, axes = { x: true, y: true }): Guides {
  const correction = { x: 0, y: 0 };
  const cibles: Partial<Record<Axe, Point>> = {};
  for (const axe of ['x', 'y'] as const) {
    if (!axes[axe]) continue;
    let ecart = tol;
    for (const o of autres) {
      const d = Math.abs(o[axe] - p[axe]);
      if (d > ecart || (o.x === p.x && o.y === p.y)) continue;
      // À égalité, le point le plus proche (le trait vert est plus court).
      const proche = cibles[axe] && d === ecart && Math.hypot(o.x - p.x, o.y - p.y) > Math.hypot(cibles[axe].x - p.x, cibles[axe].y - p.y);
      if (proche) continue;
      [ecart, cibles[axe]] = [d, o];
    }
    if (cibles[axe]) correction[axe] = cibles[axe][axe] - p[axe];
  }
  const q = { x: p.x + correction.x, y: p.y + correction.y };
  const traits: TraitGuide[] = (['x', 'y'] as const).flatMap((axe) =>
    cibles[axe] ? [{ type: 'alignement' as const, a: cibles[axe], b: q }] : [],
  );
  return { correction, traits };
}
