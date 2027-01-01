// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Multifilaire libre : ce qu'il y a sous la souris ou le doigt (mm), où un fil s'accroche, et par où il passe.

import type { ElementLibre, FeuilleLibre, NoteLibre, PointLibre } from '../modele/types';
import { memes, PAS, segments, simplifier, type Cote } from './grille';
import { boiteDe } from './rendu';
import { bornesDe, boutsLibres, type BornePosee } from './reseau';

export type Touche = { genre: 'element'; id: string } | { genre: 'fil'; id: string; trait: number } | { genre: 'note'; id: string };

/** Distance d'un point à un trait droit. */
function loin(x: number, y: number, a: PointLibre, b: PointLibre): number {
  const [x1, x2] = [Math.min(a[0], b[0]) * PAS, Math.max(a[0], b[0]) * PAS];
  const [y1, y2] = [Math.min(a[1], b[1]) * PAS, Math.max(a[1], b[1]) * PAS];
  return Math.hypot(Math.max(x1 - x, 0, x - x2), Math.max(y1 - y, 0, y - y2));
}

/** Rectangle d'une note (mm) ; un texte prend la place de ses lettres. */
export function boiteNote(n: NoteLibre): { x: number; y: number; l: number; h: number } {
  if (n.genre === 'texte') {
    const lignes = (n.texte ?? '').split('\n');
    return { x: n.x, y: n.y - 2.4, l: Math.max(3, ...lignes.map((l) => l.length * 1.35)), h: lignes.length * 3 };
  }
  const [dx, dy] = [n.dx ?? 0, n.dy ?? 0];
  return { x: Math.min(n.x, n.x + dx), y: Math.min(n.y, n.y + dy), l: Math.abs(dx), h: Math.abs(dy) };
}

export function borneSous(f: FeuilleLibre, x: number, y: number, tolerance: number, sauf?: string): BornePosee | null {
  let mieux: { b: BornePosee; d: number } | null = null;
  for (const e of f.elements) {
    if (e.id === sauf) continue;
    for (const b of bornesDe(e)) {
      const d = Math.hypot(b.point[0] * PAS - x, b.point[1] * PAS - y);
      if (d <= tolerance && (!mieux || d < mieux.d)) mieux = { b, d };
    }
  }
  return mieux?.b ?? null;
}

/** Le plus petit appareil sous le point, sinon un fil, sinon une note (un cadre se prend par son bord). */
export function sousLePoint(f: FeuilleLibre, x: number, y: number, tolerance: number): Touche | null {
  let element: { id: string; s: number } | null = null;
  for (const e of f.elements) {
    const b = boiteDe(e);
    const m = Math.max(tolerance / 2, (4 - Math.min(b.l, b.h)) / 2);
    if (x < b.x - m || x > b.x + b.l + m || y < b.y - m / 4 || y > b.y + b.h + m / 4) continue;
    const s = b.l * b.h;
    if (!element || s < element.s) element = { id: e.id, s };
  }
  if (element) return { genre: 'element', id: element.id };
  let fil: { id: string; trait: number; d: number } | null = null;
  for (const w of f.fils)
    segments(w.points).forEach(([a, b], trait) => {
      const d = loin(x, y, a, b);
      if (d <= tolerance && (!fil || d < fil.d)) fil = { id: w.id, trait, d };
    });
  if (fil) return { genre: 'fil', id: (fil as { id: string }).id, trait: (fil as { trait: number }).trait };
  for (const n of [...f.notes].reverse()) {
    const b = boiteNote(n);
    const dedans = (m: number) => x >= b.x - m && x <= b.x + b.l + m && y >= b.y - m && y <= b.y + b.h + m;
    if (dedans(tolerance) && (n.genre !== 'cadre' || !dedans(-tolerance))) return { genre: 'note', id: n.id };
  }
  return null;
}

/** Tout ce qui est entièrement dans un cadre tracé à la souris. */
export function dansLeCadre(f: FeuilleLibre, x1: number, y1: number, x2: number, y2: number): Set<string> {
  const [a, b, c, d] = [Math.min(x1, x2), Math.max(x1, x2), Math.min(y1, y2), Math.max(y1, y2)];
  const dedans = (x: number, y: number, l: number, h: number) => x >= a && x + l <= b && y >= c && y + h <= d;
  const r = new Set<string>();
  for (const e of f.elements) {
    const k = boiteDe(e);
    if (dedans(k.x, k.y, k.l, k.h)) r.add(e.id);
  }
  for (const w of f.fils) if (w.points.every((p) => dedans(p[0] * PAS, p[1] * PAS, 0, 0))) r.add(w.id);
  for (const n of f.notes) {
    const k = boiteNote(n);
    if (dedans(k.x, k.y, k.l, k.h)) r.add(n.id);
  }
  return r;
}

/** Bout d'un fil : où il est, et dans quel sens il en part (rien : peu importe). */
export interface Accroche {
  point: PointLibre;
  /** Sur une borne ou un autre fil : le fil s'arrête là. */
  tenu: boolean;
  sens?: 'debout' | 'couche';
  cote?: Cote;
}

/**
 * `depuis` : d'où part le fil qu'on lâche. Son bout va alors à une borne libre jusqu'à deux cases, au lieu de rester
 * en l'air à côté ; jamais à une borne de l'appareil d'où il part.
 */
export function accrocher(f: FeuilleLibre, x: number, y: number, tolerance: number, depuis?: PointLibre): Accroche {
  const b = borneSous(f, x, y, tolerance);
  if (b) return { point: b.point, tenu: true, sens: b.cote === 'haut' || b.cote === 'bas' ? 'debout' : 'couche', cote: b.cote };
  let mieux: { p: PointLibre; d: number; debout: boolean } | null = null;
  for (const w of f.fils)
    for (const [p, q] of segments(w.points)) {
      const d = loin(x, y, p, q);
      if (d > tolerance || (mieux && d >= mieux.d)) continue;
      const entre = (v: number, m: number, n: number) => Math.max(Math.min(m, n), Math.min(Math.max(m, n), Math.round(v / PAS)));
      mieux = { p: [entre(x, p[0], q[0]), entre(y, p[1], q[1])], d, debout: p[0] !== q[0] };
    }
  if (mieux) return { point: mieux.p, tenu: true, sens: mieux.debout ? 'debout' : 'couche' };
  if (depuis) {
    const depart = new Set(f.elements.filter((e) => bornesDe(e).some((b) => memes(b.point, depuis))).map((e) => e.id));
    const libres = boutsLibres(f)
      .bornes.filter((c) => !depart.has(c.element.id))
      .map((c) => ({ c, d: Math.hypot(c.point[0] * PAS - x, c.point[1] * PAS - y) }));
    const c = libres.filter((k) => k.d <= 2.2 * PAS).sort((k, l) => k.d - l.d)[0]?.c;
    if (c) return { point: c.point, tenu: true, sens: c.cote === 'haut' || c.cote === 'bas' ? 'debout' : 'couche', cote: c.cote };
  }
  return { point: [Math.round(x / PAS), Math.round(y / PAS)], tenu: false };
}

/** Chemin à angle droit entre deux accroches ; deux bornes du même côté : le fil passe au-delà, sans les traverser. */
export function trajet(a: Accroche, b: Accroche): PointLibre[] {
  const [p, q] = [a.point, b.point];
  const deboutA = a.sens ? a.sens === 'debout' : b.sens ? b.sens !== 'debout' : Math.abs(p[1] - q[1]) >= Math.abs(p[0] - q[0]);
  const deboutB = b.sens ? b.sens === 'debout' : !deboutA;
  if (a.cote && a.cote === b.cote) {
    const k = deboutA ? 1 : 0;
    const v = a.cote === 'haut' || a.cote === 'gauche' ? Math.min(p[k], q[k]) - 2 : Math.max(p[k], q[k]) + 2;
    if (p[1 - k] !== q[1 - k]) return simplifier(k ? [p, [p[0], v], [q[0], v], q] : [p, [v, p[1]], [v, q[1]], q]);
  }
  if (p[0] === q[0] || p[1] === q[1]) return simplifier([p, q]);
  if (deboutA && deboutB) {
    const v = Math.round((p[1] + q[1]) / 2);
    return simplifier([p, [p[0], v], [q[0], v], q]);
  }
  if (!deboutA && !deboutB) {
    const v = Math.round((p[0] + q[0]) / 2);
    return simplifier([p, [v, p[1]], [v, q[1]], q]);
  }
  return simplifier(deboutA ? [p, [p[0], q[1]], q] : [p, [q[0], p[1]], q]);
}

/** Boîte de tout ce qui est choisi (mm). */
export function boiteChoix(f: FeuilleLibre, choix: ReadonlySet<string>): { x: number; y: number; l: number; h: number } | null {
  const boites = [
    ...f.elements.filter((e) => choix.has(e.id)).map((e: ElementLibre) => boiteDe(e)),
    ...f.fils.filter((w) => choix.has(w.id)).flatMap((w) => w.points.map((p) => ({ x: p[0] * PAS, y: p[1] * PAS, l: 0, h: 0 }))),
    ...f.notes.filter((n) => choix.has(n.id)).map(boiteNote),
  ];
  if (!boites.length) return null;
  const x = Math.min(...boites.map((b) => b.x));
  const y = Math.min(...boites.map((b) => b.y));
  return { x, y, l: Math.max(...boites.map((b) => b.x + b.l)) - x, h: Math.max(...boites.map((b) => b.y + b.h)) - y };
}
