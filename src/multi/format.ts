// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Multifilaire libre : la taille d'une feuille. Une feuille A3 fait vraiment la taille d'un A3 : imprimée en A4, elle
// est réduite. Mêmes proportions partout, celles de la zone utile d'une page.

import type { FeuilleLibre, FormatLibre } from '../modele/types';
import { boiteDe } from './catalogue';
import { PAS } from './grille';

export const FORMATS: readonly FormatLibre[] = ['A4', 'A3', 'A2', 'A1'];
/** Zone utile (mm). */
const TAILLES: Record<FormatLibre, { l: number; h: number }> = {
  A4: { l: 277, h: 160 },
  A3: { l: 390, h: 225 },
  A2: { l: 555, h: 320 },
  A1: { l: 780, h: 450 },
};
/** Sous le titre et les colonnes (mm). */
export const HAUT_UTILE = 9;

export const formatDe = (f: Pick<FeuilleLibre, 'format'>): FormatLibre => f.format ?? 'A4';
export const tailleDe = (f: Pick<FeuilleLibre, 'format'>): { l: number; h: number } => TAILLES[formatDe(f)];

export function auFormat(f: FeuilleLibre, format: FormatLibre): FeuilleLibre {
  const { format: _ancien, ...reste } = f;
  return format === 'A4' ? reste : { ...reste, format };
}

/** Bord droit et bord bas de ce qui est dessiné (mm). */
export function etendue(f: FeuilleLibre): { l: number; h: number } {
  const boites = f.elements.map(boiteDe);
  const points = f.fils.flatMap((w) => w.points);
  return {
    l: Math.max(0, ...boites.map((b) => b.x + b.l), ...points.map((p) => p[0] * PAS), ...f.notes.map((n) => n.x + Math.max(0, n.dx ?? 0))),
    h: Math.max(0, ...boites.map((b) => b.y + b.h), ...points.map((p) => p[1] * PAS), ...f.notes.map((n) => n.y + Math.max(0, n.dy ?? 0))),
  };
}

export function tientEn(f: FeuilleLibre, format: FormatLibre, e = etendue(f)): boolean {
  const t = TAILLES[format];
  return e.l <= t.l && e.h <= t.h;
}

/** La feuille, agrandie s'il le faut pour qu'on puisse dessiner jusque là (pas de grille) ; rien au-delà de l'A1. */
export function assezGrande(f: FeuilleLibre, x: number, y: number): FeuilleLibre | null {
  const depart = FORMATS.indexOf(formatDe(f));
  const voulu = FORMATS.find((k, i) => i >= depart && x * PAS <= TAILLES[k].l && y * PAS <= TAILLES[k].h);
  return voulu ? (voulu === formatDe(f) ? f : auFormat(f, voulu)) : null;
}

/** Place d'une copie dont la boîte (mm) irait ici : dans la feuille, agrandie si la copie est plus grande qu'elle. */
export function ecartDans(f: FeuilleLibre, b: { x: number; y: number; l: number; h: number }, dx: number, dy: number): [number, number] {
  const { l, h } = tailleDe(assezGrande(f, b.l / PAS, (b.h + HAUT_UTILE) / PAS) ?? f);
  const entre = (d: number, min: number, max: number) =>
    Math.max(Math.ceil(min / PAS), Math.min(Math.floor(max / PAS), Math.round(d / PAS)));
  return [entre(dx, -b.x, l - b.x - b.l), entre(dy, HAUT_UTILE - b.y, h - b.y - b.h)];
}
