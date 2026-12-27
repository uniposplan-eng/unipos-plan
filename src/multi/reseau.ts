// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Multifilaire libre : ce qui est relié à quoi. Un bout ou un coin de fil sur une borne ou sur un autre fil est
// relié ; une borne posée sur un fil aussi ; deux fils qui se croisent, jamais. Un potentiel qui porte le même nom
// (L1, N…) est le même sur toutes les feuilles.

import type { ConducteurLibre, ElementLibre, FeuilleLibre, FilLibre, PointLibre } from '../modele/types';
import { boiteDe, dessinDe, proprietesDe, symboleLibre } from './catalogue';
import { cle, coteTourne, PAS, placer, segments, surFil, VERS, type Cote } from './grille';

export interface BornePosee {
  element: ElementLibre;
  rang: number;
  nom: string;
  point: PointLibre;
  cote: Cote;
}

const vues = new WeakMap<ElementLibre, readonly BornePosee[]>();

/** Bornes d'un appareil, à leur place ; gardées en mémoire, un appareil n'est jamais modifié sur place. */
export function bornesDe(e: ElementLibre): readonly BornePosee[] {
  let r = vues.get(e);
  if (!r) {
    r = (dessinDe(e)?.bornes ?? []).map((b, rang) => ({
      element: e,
      rang,
      nom: b.nom,
      point: placer(e, b.x, b.y),
      cote: coteTourne(e, b.cote),
    }));
    vues.set(e, r);
  }
  return r;
}

export interface Reseau {
  /** Potentiel de chaque borne (`id:rang`) et de chaque fil (`id`) : deux choses reliées ont le même. */
  potentiels: ReadonlyMap<string, string>;
  /** Conducteur de chaque potentiel, quand on peut le dire. */
  conducteurs: ReadonlyMap<string, ConducteurLibre>;
  /** Potentiels où deux conducteurs différents se touchent (court-circuit dessiné). */
  courts: ReadonlyMap<string, ConducteurLibre[]>;
  /** Potentiels en court-circuit réunis à travers ce qui est toujours fermé : le même nom, le même court-circuit. */
  groupes: ReadonlyMap<string, string>;
}

export const cleBorne = (e: ElementLibre, rang: number): string => `${e.id}:${rang}`;

class Union {
  private readonly parent = new Map<string, string>();
  trouver(a: string): string {
    let r = a;
    while (this.parent.has(r)) r = this.parent.get(r)!;
    if (r !== a) this.parent.set(a, r);
    return r;
  }
  relier(a: string, b: string): void {
    const [x, y] = [this.trouver(a), this.trouver(b)];
    if (x !== y) this.parent.set(x, y);
  }
}

const CONNUS = new Set(['L1', 'L2', 'L3', 'N', 'PE', '+', '-']);

export function reseauDe(feuilles: readonly FeuilleLibre[]): Reseau {
  const u = new Union();
  const cles: string[] = [];
  const dits: { cle: string; c: ConducteurLibre }[] = [];
  const passages: { a: string; b: string; genre: 'ferme' | 'contact' }[] = [];
  for (const f of feuilles) {
    const points = new Map<string, string>();
    const toucher = (p: PointLibre, quoi: string) => {
      const la = points.get(cle(p));
      if (la === undefined) points.set(cle(p), quoi);
      else u.relier(quoi, la);
    };
    const bornes = f.elements.flatMap(bornesDe);
    for (const b of bornes) {
      const k = cleBorne(b.element, b.rang);
      cles.push(k);
      toucher(b.point, k);
    }
    for (const e of f.elements) {
      const c = symboleLibre(e.type)?.conducteur?.(proprietesDe(e));
      if (c) {
        u.relier(cleBorne(e, 0), `nom:${c}`);
        if (CONNUS.has(c)) dits.push({ cle: cleBorne(e, 0), c: c as ConducteurLibre });
      }
      symboleLibre(e.type)
        ?.connus?.(proprietesDe(e))
        .forEach((x, i) => x && dits.push({ cle: cleBorne(e, i), c: x }));
      for (const p of dessinDe(e)?.passages ?? []) passages.push({ a: cleBorne(e, p.a), b: cleBorne(e, p.b), genre: p.genre });
    }
    for (const w of f.fils) {
      cles.push(w.id);
      for (const p of w.points) toucher(p, w.id);
      if (w.conducteur) dits.push({ cle: w.id, c: w.conducteur });
    }
    for (const w of f.fils) {
      for (const b of bornes) if (surFil(b.point, w.points)) u.relier(cleBorne(b.element, b.rang), w.id);
      for (const v of f.fils) if (v !== w && v.points.some((p) => surFil(p, w.points))) u.relier(v.id, w.id);
    }
  }

  const potentiels = new Map(cles.map((k) => [k, u.trouver(k)]));
  // Court-circuit : ce qui se touche, et à travers ce qui est toujours fermé (protections, bornes) ; jamais à
  // travers un contact (deux contacteurs croisent exprès les phases d'un moteur à deux sens de marche).
  const fermes = new Union();
  for (const p of passages) if (p.genre === 'ferme') fermes.relier(u.trouver(p.a), u.trouver(p.b));
  const parGroupe = new Map<string, Set<ConducteurLibre>>();
  for (const { cle: k, c } of dits) {
    const g = fermes.trouver(u.trouver(k));
    parGroupe.set(g, (parGroupe.get(g) ?? new Set()).add(c));
  }
  // Ce qui est écrit aux bornes d'un compteur ou d'un tableau : une phase, un neutre et une terre ne se touchent
  // jamais, ni deux phases du même appareil. (Une phase écrite L1 peut recevoir L2 : on peut les permuter.)
  const ecrits = feuilles.flatMap((f) => f.elements.map((e) => ({ e, noms: symboleLibre(e.type)?.supposes?.(proprietesDe(e)) ?? [] })));
  const melanges = new Map<string, Set<ConducteurLibre>>();
  {
    const sorte = (c: ConducteurLibre) => (c[0] === 'L' ? 'L' : c);
    const vus = new Map<string, Set<ConducteurLibre>>();
    const siennes = new Map<string, ConducteurLibre>();
    for (const { e, noms } of ecrits)
      noms.forEach((c, i) => {
        if (!c) return;
        const g = fermes.trouver(u.trouver(cleBorne(e, i)));
        const la = vus.get(g) ?? new Set(parGroupe.get(g));
        const k = `${e.id} ${g}`;
        const deja = siennes.get(k);
        if ((deja && deja !== c) || [...la].some((x) => sorte(x) !== sorte(c))) melanges.set(g, la);
        siennes.set(k, c);
        vus.set(g, la.add(c));
      });
  }
  const conducteurs = new Map<string, ConducteurLibre>();
  const courts = new Map<string, ConducteurLibre[]>();
  const groupes = new Map<string, string>();
  const tous = new Set(potentiels.values());
  for (const p of tous) {
    const g = fermes.trouver(p);
    const [c, melange] = [parGroupe.get(g), melanges.get(g)];
    if (melange) courts.set(p, [...melange].sort());
    else if (c?.size === 1) conducteurs.set(p, [...c][0]!);
    else if (c) courts.set(p, [...c]);
    if (courts.has(p)) groupes.set(p, g);
  }
  for (const { cle: k, c } of dits) if (!conducteurs.has(u.trouver(k))) conducteurs.set(u.trouver(k), c);
  // Couleur derrière un contact : celle qui y arrive en premier, dans l'ordre du dessin.
  const passer = () => {
    for (let encore = true; encore;) {
      encore = false;
      for (const p of passages) {
        const [a, b] = [u.trouver(p.a), u.trouver(p.b)];
        const [ca, cb] = [conducteurs.get(a), conducteurs.get(b)];
        if (ca && !cb) conducteurs.set(b, ca);
        else if (cb && !ca) conducteurs.set(a, cb);
        else continue;
        encore = true;
      }
    }
  };
  passer();
  // Rien au-dessus du compteur ou du tableau : ses bornes disent quand même ce que c'est.
  // Le triphasé d'abord : le « L » d'un tableau mono peut être pris sur L2 ou L3.
  for (const { e, noms } of ecrits.sort((a, b) => Number(b.noms.includes('L2')) - Number(a.noms.includes('L2'))))
    noms.forEach((c, i) => {
      const p = u.trouver(cleBorne(e, i));
      if (!c || conducteurs.has(p)) return;
      conducteurs.set(p, c);
      passer();
    });
  return { potentiels, conducteurs, courts, groupes };
}

export const conducteurDuFil = (r: Reseau, w: FilLibre): ConducteurLibre | undefined =>
  w.conducteur ?? r.conducteurs.get(r.potentiels.get(w.id) ?? '');

/** Points de jonction : là où trois départs au moins se rejoignent (fils et bornes). */
export function jonctions(f: FeuilleLibre): PointLibre[] {
  const candidats = new Map<string, PointLibre>();
  const bornes = f.elements.flatMap(bornesDe);
  for (const p of [...bornes.map((b) => b.point), ...f.fils.flatMap((w) => w.points)]) candidats.set(cle(p), p);
  return [...candidats.values()].filter((p) => {
    const departs = new Set<string>();
    let n = 0;
    for (const b of bornes) if (cle(b.point) === cle(p)) n++;
    for (const w of f.fils)
      for (const [a, b] of segments(w.points)) {
        if (!surFil(p, [a, b])) continue;
        const dx = Math.sign(b[0] - a[0]);
        const dy = Math.sign(b[1] - a[1]);
        if (cle(p) !== cle(b)) departs.add(`${dx},${dy}`);
        if (cle(p) !== cle(a)) departs.add(`${-dx},${-dy}`);
      }
    // Un seul appareil au bout d'un fil : son trait prolonge le fil, ce n'est pas une jonction.
    return departs.size + n > 2;
  });
}

/** Bornes et bouts de fil que rien ne touche. */
export function boutsLibres(f: FeuilleLibre): { bornes: BornePosee[]; fils: { fil: FilLibre; point: PointLibre }[] } {
  const bornes = f.elements.flatMap(bornesDe);
  return {
    bornes: bornes.filter(
      (b) =>
        !f.fils.some((w) => surFil(b.point, w.points)) && !bornes.some((c) => c.element !== b.element && cle(c.point) === cle(b.point)),
    ),
    fils: f.fils.flatMap((fil) =>
      [fil.points[0]!, fil.points[fil.points.length - 1]!]
        .filter((p) => !bornes.some((b) => cle(b.point) === cle(p)) && !f.fils.some((w) => w !== fil && surFil(p, w.points)))
        .map((point) => ({ fil, point })),
    ),
  };
}

/** Ce que touche un rayon parti d'une borne : une borne qui lui fait face, ou un fil en travers. */
export function enFace(f: FeuilleLibre, b: BornePosee, max = 60): { borne?: BornePosee; fil?: FilLibre; point: PointLibre } | null {
  const [dx, dy] = VERS[b.cote];
  const autres = f.elements.filter((e) => e.id !== b.element.id);
  const bornes = autres.flatMap(bornesDe);
  const boites = autres.map(boiteDe);
  // Jamais à travers le corps d'un autre appareil.
  const traverse = (p: PointLibre) =>
    boites.some((k) => p[0] * PAS > k.x && p[0] * PAS < k.x + k.l && p[1] * PAS > k.y && p[1] * PAS < k.y + k.h);
  for (let i = 1; i <= max; i++) {
    const point: PointLibre = [b.point[0] + dx * i, b.point[1] + dy * i];
    const borne = bornes.find((c) => cle(c.point) === cle(point));
    if (borne) {
      const [ox, oy] = VERS[borne.cote];
      return ox === -dx && oy === -dy ? { borne, point } : null;
    }
    const fil = f.fils.find((w) => surFil(point, w.points));
    if (fil) return { fil, point };
    if (traverse(point)) return null;
  }
  return null;
}
