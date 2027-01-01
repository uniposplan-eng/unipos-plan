// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Multifilaire libre : lecture prudente du fichier. Ce qui est abîmé est laissé de côté, jamais deviné.

import type { ConducteurLibre, DocumentUnipos, ElementLibre, FeuilleLibre, FilLibre, NoteLibre, PointLibre } from '../modele/types';
import { nouvelId } from '../modele/document';
import { symboleLibre } from './catalogue';
import { simplifier } from './grille';

const objet = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
const liste = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const texte = (v: unknown): string => (typeof v === 'string' ? v : '');
/** Une place hors de toute feuille possible vient d'un fichier abîmé. */
const entier = (v: unknown): v is number => Number.isInteger(v) && Math.abs(v as number) < 1000;
const CONDUCTEURS = new Set(['L1', 'L2', 'L3', 'N', 'PE', '+', '-']);

function lireElement(v: unknown): ElementLibre[] {
  const o = objet(v);
  if (!symboleLibre(texte(o.type)) || !entier(o.x) || !entier(o.y)) return [];
  const p = Object.fromEntries(Object.entries(objet(o.p)).filter(([, x]) => ['string', 'number', 'boolean'].includes(typeof x)));
  return [
    {
      id: texte(o.id) || nouvelId(),
      type: texte(o.type),
      x: o.x,
      y: o.y,
      ...(o.rot === 90 || o.rot === 180 || o.rot === 270 ? { rot: o.rot } : {}),
      ...(o.miroir === true ? { miroir: true as const } : {}),
      ...(texte(o.repere) ? { repere: texte(o.repere) } : {}),
      ...(Object.keys(p).length ? { p: p as ElementLibre['p'] } : {}),
      ...(texte(o.maitre) ? { maitre: texte(o.maitre) } : {}),
    },
  ];
}

function lireFil(v: unknown): FilLibre[] {
  const o = objet(v);
  const bruts = liste(o.points);
  if (!bruts.every((p) => Array.isArray(p) && p.length === 2 && entier(p[0]) && entier(p[1]))) return [];
  const points = simplifier(bruts as PointLibre[]);
  const droits = points.every((p, i) => !i || p[0] === points[i - 1]![0] || p[1] === points[i - 1]![1]);
  if (points.length < 2 || !droits) return [];
  return [
    {
      id: texte(o.id) || nouvelId(),
      points,
      ...(CONDUCTEURS.has(texte(o.conducteur)) ? { conducteur: o.conducteur as ConducteurLibre } : {}),
      ...(texte(o.numero) ? { numero: texte(o.numero) } : {}),
      ...(texte(o.section) ? { section: texte(o.section) } : {}),
    },
  ];
}

function lireNote(v: unknown): NoteLibre[] {
  const o = objet(v);
  const fini = (x: unknown): x is number => typeof x === 'number' && Math.abs(x) < 2000;
  if (!fini(o.x) || !fini(o.y) || !['texte', 'trait', 'cadre'].includes(texte(o.genre))) return [];
  if (o.genre === 'texte' ? !texte(o.texte) : !fini(o.dx) || !fini(o.dy)) return [];
  return [
    {
      id: texte(o.id) || nouvelId(),
      genre: o.genre as NoteLibre['genre'],
      x: o.x,
      y: o.y,
      ...(o.genre === 'texte'
        ? { texte: texte(o.texte), ...(o.gras === true ? { gras: true as const } : {}) }
        : { dx: o.dx as number, dy: o.dy as number }),
    },
  ];
}

export function lireMultiLibre(v: unknown): Pick<DocumentUnipos, 'multiLibre'> {
  const o = objet(v);
  const vus = new Set<string>();
  /** Un identifiant répété désignerait deux choses. */
  const unique = <T extends { id: string }>(x: T): T => {
    const r = vus.has(x.id) ? { ...x, id: nouvelId() } : x;
    vus.add(r.id);
    return r;
  };
  const feuilles = liste(o.feuilles).map((x): FeuilleLibre => {
    const f = objet(x);
    return unique({
      id: texte(f.id) || nouvelId(),
      titre: texte(f.titre),
      ...(f.format === 'A3' || f.format === 'A2' || f.format === 'A1' ? { format: f.format } : {}),
      elements: liste(f.elements).flatMap(lireElement).map(unique),
      fils: liste(f.fils).flatMap(lireFil).map(unique),
      notes: liste(f.notes).flatMap(lireNote).map(unique),
    });
  });
  if (!feuilles.length) return {};
  return {
    multiLibre: {
      feuilles,
      ...(o.sansCouleurs === true ? { sansCouleurs: true as const } : {}),
      ...(o.numerosFils === true ? { numerosFils: true as const } : {}),
    },
  };
}
