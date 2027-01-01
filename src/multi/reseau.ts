// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Multifilaire libre : ce qui est relié à quoi. Un bout ou un coin de fil sur une borne ou sur un autre fil est
// relié ; une borne posée sur un fil aussi ; deux fils qui se croisent, jamais. Un potentiel qui porte le même nom
// (L1, N…) est le même sur toutes les feuilles.

import type { ConducteurLibre, ElementLibre, FeuilleLibre, FilLibre, PointLibre } from '../modele/types';
import { boiteDe, dessinDe, proprietesDe, symboleLibre } from './catalogue';
import { conducteurDuNom } from './catalogue-base';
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
  /**
   * Fils qui portent du courant alors qu'un de leurs points est à la terre : secondaire d'un transformateur de courant,
   * 0V d'une source 24 V. Jamais en vert-jaune (RGIE 5.1.6.2) ; seul le fil qui descend à la terre l'est.
   */
  porteurs: ReadonlySet<string>;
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

/** Bornes d'où part un 0V : la sortie moins d'une alimentation, un secondaire de transformateur, un fil nommé 0V. */
function estRetour(b: BornePosee): boolean {
  const e = b.element;
  if (e.type === 'alimentation') return b.rang === bornesDe(e).length - 1;
  if (e.type === 'transformateur') return b.rang >= 2;
  return /^(-|0\s*V)/i.test(symboleLibre(e.type)?.conducteur?.(proprietesDe(e))?.trim() ?? '');
}
const estTerre = (b: BornePosee): boolean =>
  b.nom === 'PE' || conducteurDuNom(symboleLibre(b.element.type)?.conducteur?.(proprietesDe(b.element))) === 'PE';

/**
 * Un 0V relié à la terre a le même potentiel qu'elle, mais il porte du courant. Entre les deux, la liaison : le chemin de
 * la terre au premier fil du 0V. On la coupe ; tout ce qui reste relié au 0V n'est pas un fil de terre.
 */
function retoursALaTerre(
  f: FeuilleLibre,
  surLaTerre: (cle: string) => boolean,
  passages: readonly { a: string; b: string; genre: 'ferme' | 'contact' }[],
): Set<string> {
  const bornes = f.elements.flatMap(bornesDe).filter((b) => surLaTerre(cleBorne(b.element, b.rang)));
  const cleDe = (b: BornePosee) => cleBorne(b.element, b.rang);
  if (!bornes.some(estRetour)) return new Set();
  const fils = f.fils.filter((w) => surLaTerre(w.id));
  const voisins = new Map<string, string[]>();
  const lier = (a: string, b: string) => {
    voisins.set(a, [...(voisins.get(a) ?? []), b]);
    voisins.set(b, [...(voisins.get(b) ?? []), a]);
  };
  fils.forEach((w, i) => {
    for (const b of bornes) if (surFil(b.point, w.points)) lier(w.id, cleDe(b));
    for (const v of fils.slice(i + 1))
      if (v.points.some((p) => surFil(p, w.points)) || w.points.some((p) => surFil(p, v.points))) lier(w.id, v.id);
  });
  const premiere = new Map<string, string>();
  for (const b of bornes) {
    // Les fils d'une petite connexion se touchent ; deux bornes posées l'une sur l'autre aussi.
    for (const la of [cle(b.point), ...(b.element.type === 'connexion' ? [b.element.id] : [])]) {
      const deja = premiere.get(la);
      if (deja) lier(deja, cleDe(b));
      else premiere.set(la, cleDe(b));
    }
  }
  const ici = new Set(bornes.map(cleDe));
  const fermes = passages.filter((p) => ici.has(p.a) && ici.has(p.b));
  for (const p of fermes) if (p.genre === 'ferme') lier(p.a, p.b);

  // Le retour d'une bobine ou d'un voyant est du 0V aussi.
  const charge = (b: BornePosee) => /^(Commande|Récepteurs)$/.test(symboleLibre(b.element.type)?.groupe ?? '') && !estTerre(b); // pas-traduire
  const retours = new Set(bornes.filter((b) => estRetour(b) || charge(b)).map(cleDe));
  const idsFils = new Set(fils.map((w) => w.id));
  const liaison = new Set<string>();
  const terres = new Set(bornes.filter(estTerre).map(cleDe));
  const chemin = (): string[] | null => {
    const venu = new Map<string, string>([...terres].map((k) => [k, '']));
    for (const k of venu.keys()) {
      if (retours.has(k)) {
        const r: string[] = [];
        for (let x = k; x; x = venu.get(x)!) r.unshift(x);
        return r;
      }
      for (const v of voisins.get(k) ?? []) if (!venu.has(v) && !liaison.has(v)) venu.set(v, k);
    }
    return null;
  };
  for (let c = chemin(); c; c = chemin()) {
    const siens = c.filter((k) => idsFils.has(k));
    // Un seul fil, de la terre à la borne du 0V : c'est lui, la liaison. Sinon, le dernier est déjà le 0V.
    if (siens.length) for (const k of siens.length > 1 ? siens.slice(0, -1) : siens) liaison.add(k);
    else terres.delete(c[0]!);
  }
  for (const p of fermes) if (p.genre === 'contact') lier(p.a, p.b);
  const vus = new Set(retours);
  for (const k of vus) for (const v of voisins.get(k) ?? []) if (!liaison.has(v) && !terres.has(v)) vus.add(v);
  return new Set([...vus].filter((k) => idsFils.has(k)));
}

export function reseauDe(feuilles: readonly FeuilleLibre[]): Reseau {
  const u = new Union();
  const cles: string[] = [];
  const dits: { cle: string; c: ConducteurLibre }[] = [];
  const passages: { a: string; b: string; genre: 'ferme' | 'contact'; seul: boolean }[] = [];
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
        const connu = conducteurDuNom(c);
        if (connu) dits.push({ cle: cleBorne(e, 0), c: connu });
      }
      symboleLibre(e.type)
        ?.connus?.(proprietesDe(e))
        .forEach((x, i) => x && dits.push({ cle: cleBorne(e, i), c: x }));
      const siens = dessinDe(e)?.passages ?? [];
      // Un seul contact (bouton, contact de relais, va-et-vient) : ce qui en sort n'est plus le neutre.
      const poles = Math.min(new Set(siens.map((p) => p.a)).size, new Set(siens.map((p) => p.b)).size);
      for (const p of siens)
        passages.push({ a: cleBorne(e, p.a), b: cleBorne(e, p.b), genre: p.genre, seul: p.genre === 'contact' && poles < 2 });
    }
    for (const w of f.fils) {
      cles.push(w.id);
      for (const p of w.points) toucher(p, w.id);
      if (w.conducteur) dits.push({ cle: w.id, c: w.conducteur });
    }
    // Dans une petite borne, tous les fils n'en font qu'un : même numéro, même couleur.
    for (const e of f.elements) if (e.type === 'connexion') for (const b of bornesDe(e)) u.relier(cleBorne(e, b.rang), cleBorne(e, 0));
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
        // Derrière un contact seul, le bleu s'arrête : il est réservé au neutre (RGIE 5.1.6.2).
        if (p.seul && (ca ?? cb) === 'N') continue;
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
  // Le secondaire d'un transformateur de courant a un point à la terre ; de l'autre côté de l'ampèremètre, son fil
  // porte du courant : pas en vert-jaune.
  // On s'arrête à la terre : derrière elle, les autres fils de terre du dossier gardent leur couleur.
  const terre = u.trouver('nom:PE');
  const secondaires = new Set(
    feuilles
      .flatMap((f) => f.elements.filter((e) => e.type === 'transformateur-courant'))
      .flatMap((e) => [2, 3].map((i) => u.trouver(cleBorne(e, i))))
      .filter((p) => p !== terre),
  );
  for (const p of secondaires)
    for (const x of passages) {
      if (x.genre !== 'ferme') continue;
      const [a, b] = [u.trouver(x.a), u.trouver(x.b)];
      const autre = a === p ? b : b === p ? a : terre;
      if (autre !== terre) secondaires.add(autre);
    }
  for (const p of secondaires) if (conducteurs.get(p) === 'PE') conducteurs.delete(p);
  // Entre ce secondaire et l'appareil de mesure, même du côté mis à la terre : seul le fil qui va à la terre est vert-jaune.
  const porteurs = new Set<string>();
  for (const f of feuilles) {
    const courant = f.elements.filter((e) => /^(transformateur-courant|mesure|wattmetre)$/.test(e.type));
    if (!courant.some((e) => e.type === 'transformateur-courant')) continue;
    const siennes = courant.flatMap((e) => bornesDe(e).filter((b) => e.type !== 'transformateur-courant' || b.rang >= 2));
    const deTerre = f.elements
      .filter((e) => symboleLibre(e.type)?.conducteur?.(proprietesDe(e)) === 'PE')
      .flatMap((e) => bornesDe(e).map((b) => b.point));
    for (const w of f.fils)
      if (siennes.some((b) => surFil(b.point, w.points)) && !deTerre.some((p) => surFil(p, w.points))) porteurs.add(w.id);
  }
  const surLaTerre = (k: string) => conducteurs.get(u.trouver(k)) === 'PE';
  for (const f of feuilles) for (const id of retoursALaTerre(f, surLaTerre, passages)) porteurs.add(id);
  return { potentiels, conducteurs, courts, groupes, porteurs };
}

export const conducteurDuFil = (r: Reseau, w: FilLibre): ConducteurLibre | undefined =>
  w.conducteur ??
  (r.porteurs.has(w.id) && r.conducteurs.get(r.potentiels.get(w.id) ?? '') === 'PE'
    ? undefined
    : r.conducteurs.get(r.potentiels.get(w.id) ?? ''));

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
