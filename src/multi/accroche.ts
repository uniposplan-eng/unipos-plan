// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Multifilaire libre : où va un appareil qu'on pose. Jamais sur un autre : lâché sur un tableau, il s'accroche à ses
// départs (demande du 23/12/2026) ; lâché sur un appareil, il se met à la suite. Sous un différentiel ou un gros
// disjoncteur, des barres attendent les départs suivants.

import { nouvelId } from '../modele/document';
import type { ConducteurLibre, ElementLibre, FeuilleLibre, FilLibre, MultiLibre, PointLibre } from '../modele/types';
import { attendu, changement, conducteurLu, phaseLaMoinsPrise, poser, propositions } from './actions';
import { boiteDe, proprietesDe } from './catalogue';
import { memes, PAS, segments, simplifier, surFil } from './grille';
import { assezGrande, etendue, HAUT_UTILE, tailleDe } from './format';
import { bornesDe, cleBorne, conducteurDuFil, enFace, reseauDe, type BornePosee } from './reseau';

/** Dernière ligne, et dernière colonne d'une barre (pas). */
const basDe = (f: FeuilleLibre) => Math.floor(tailleDe(f).h / PAS) - 1;
const droiteDe = (f: FeuilleLibre) => Math.floor(tailleDe(f).l / PAS) - 4;
const GAUCHE = 8;
/** Une barre plus courte ne sert à rien. */
const BARRE_MIN = 10;
/** Place qu'il faut sous un tableau (pas) : lignes, différentiel, barres, disjoncteurs, et de quoi écrire dessous. */
const SUITE = 34;
/** Longueur des lignes entre un tableau et son différentiel. */
const LIGNES = 4;

const TABLEAUX = new Set(['tableau', 'tableau-depart']);
/** Ce qui se met en tête d'un tableau, avant ses barres. */
const TETES = new Set(['differentiel', 'disjoncteur-differentiel', 'disjoncteur-puissance', 'interrupteur-sectionneur', 'sectionneur']);

export const estEnTete = (e: ElementLibre): boolean => TETES.has(e.type);

interface Boite {
  x: number;
  y: number;
  l: number;
  h: number;
}
const seCouvrent = (a: Boite, b: Boite) => a.x < b.x + b.l - 0.1 && b.x < a.x + a.l - 0.1 && a.y < b.y + b.h - 0.1 && b.y < a.y + a.h - 0.1;
export const enHaut = (e: ElementLibre) => bornesDe(e).filter((b) => b.cote === 'haut');
export const enBas = (e: ElementLibre) => bornesDe(e).filter((b) => b.cote === 'bas');
const dansLaPage = (f: FeuilleLibre, b: Boite) => b.x >= 0 && b.y >= HAUT_UTILE && b.x + b.l <= tailleDe(f).l && b.y + b.h <= tailleDe(f).h;
export const libre = (f: FeuilleLibre, e: ElementLibre, marge = 0): boolean => {
  const b = boiteDe(e);
  const large = { ...b, x: b.x - marge, l: b.l + marge };
  return dansLaPage(f, b) && !f.elements.some((x) => x.id !== e.id && seCouvrent(large, boiteDe(x)));
};
export const branchee = (f: FeuilleLibre, b: BornePosee) =>
  f.fils.some((w) => surFil(b.point, w.points)) ||
  f.elements.some((x) => x.id !== b.element.id && bornesDe(x).some((c) => memes(c.point, b.point)));
/** Traits horizontaux assez longs pour être des barres. */
export const horizontaux = (f: FeuilleLibre) =>
  f.fils.flatMap((w) =>
    segments(w.points)
      .filter(([a, b]) => a[1] === b[1] && Math.abs(a[0] - b[0]) >= BARRE_MIN)
      .map(([a, b]) => ({ id: w.id, y: a[1], x1: Math.min(a[0], b[0]), x2: Math.max(a[0], b[0]) })),
  );

export interface Pose {
  /** La feuille où va l'appareil : celle qu'on voit, celle du tableau, ou une neuve. */
  feuille: FeuilleLibre;
  element: ElementLibre;
  /** Tableau auquel il s'est accroché, ou auquel il n'a pas pu l'être faute de place. */
  tableau?: ElementLibre;
  plein?: true;
  /** Feuille qui s'en va : elle portait les départs du tableau, ramenés sous lui. */
  partie?: string;
  /** Ses lignes viennent de ce qui est au-dessus de lui (alimentation.ts) : toutes les neuves sont à montrer. */
  relie?: true;
  /** Aucune ligne de terre ne passe jusqu'à lui : sa borne de terre reste libre. */
  sansTerre?: true;
  /** Celui sur qui on l'a lâché n'a pas les conducteurs qu'il lui faut, ou plus la place : posé sans lignes. */
  refus?: ElementLibre;
  /** Rien ne dit où va chacune de ses bornes : posé sans lignes. */
  doute?: true;
}

// ----- Barres -----

/** Un tableau garde la place en dessous de lui, sauf si ses barres sont déjà dessinées plus haut que cette ligne. */
const gardeDessous = (f: FeuilleLibre, e: ElementLibre, y: number): boolean =>
  TABLEAUX.has(e.type) && !(enBas(e).length > 0 && (barresSous(f, e)?.bas ?? Infinity) < y);

/** De quelle colonne à quelle colonne des barres tiennent autour de `x`, entre ces hauteurs, sans rien toucher. */
export function plage(f: FeuilleLibre, x1: number, x2: number, y1: number, y2: number, sauf: ReadonlySet<string>): [number, number] {
  // Pas plus long qu'utile : elles s'allongent avec les départs.
  let [gauche, droite] = [Math.min(GAUCHE, Math.max(1, x1 - 2)), Math.min(droiteDe(f), x2 + 60)];
  const obstacle = (a: number, b: number) => {
    if (b < x1) gauche = Math.max(gauche, Math.ceil(b) + 2);
    else if (a > x2) droite = Math.min(droite, Math.floor(a) - 2);
    else [gauche, droite] = [x1, x1];
  };
  for (const e of f.elements) {
    if (sauf.has(e.id)) continue;
    const b = boiteDe(e);
    if (b.y < y2 * PAS && b.y + b.h > y1 * PAS) obstacle(b.x / PAS, (b.x + b.l) / PAS);
    else if (b.y < y1 * PAS && gardeDessous(f, e, y1)) {
      // Chaque tableau garde la place en dessous de lui, jusqu'au tableau suivant.
      if (b.x / PAS > x2) droite = Math.min(droite, Math.floor(b.x / PAS) - 3);
      else if ((b.x + b.l) / PAS < x1) gauche = Math.max(gauche, x1 - 2);
    }
  }
  for (const w of f.fils)
    for (const [a, b] of sauf.has(w.id) ? [] : segments(w.points)) {
      const [haut, bas] = [Math.min(a[1], b[1]), Math.max(a[1], b[1])];
      if (bas < y1 || haut > y2) continue;
      const [g, d] = [Math.min(a[0], b[0]), Math.max(a[0], b[0])];
      if (d < x1 || g > x2) obstacle(g, d);
    }
  return [gauche, droite];
}

/** Une barre par borne, l'une sous l'autre ; rien s'il n'y a pas la place. `terre` : borne de terre, qui passe à côté. */
function barres(f: FeuilleLibre, e: ElementLibre, bornes: readonly BornePosee[], terre?: BornePosee, courtes = false): FilLibre[] {
  const toutes = [...bornes, ...(terre ? [terre] : [])];
  if (!bornes.length) return [];
  const haut = bornes[0]!.point[1] + 2;
  const bas = haut + 2 * (toutes.length - 1);
  if (bas > basDe(f) - 2) return [];
  const r = reseauDe([f]);
  const xs = toutes.map((b) => b.point[0]);
  const [x1, x2] = [Math.min(...xs), Math.max(...xs)];
  // La terre descend du tableau à côté de l'appareil : elle ne gêne pas ses barres.
  const vert = f.fils.filter((w) => conducteurDuFil(r, w) === 'PE').map((w) => w.id);
  const [gauche, loin] = plage(f, x1, x2, haut - 1, bas + 1, new Set([e.id, ...vert, ...(terre ? [terre.element.id] : [])]));
  // Un différentiel parmi d'autres : courtes, pour laisser la place de celles du voisin ; elles s'allongent avec ses départs.
  const droite = courtes ? Math.min(loin, Math.max(x2 + 4, gauche + BARRE_MIN)) : loin;
  if (droite - gauche < BARRE_MIN || gauche > x1 || droite < x2) return [];
  return toutes.flatMap((b, i): FilLibre[] => [
    { id: nouvelId(), points: [b.point, [b.point[0], haut + 2 * i]] },
    {
      id: nouvelId(),
      points: [
        [gauche, haut + 2 * i],
        [droite, haut + 2 * i],
      ],
    },
  ]);
}

/** Barres sous un appareil de tête : celles qui l'attendent encore en dessous, sinon des neuves. */
function repartir(f: FeuilleLibre, e: ElementLibre, terre?: BornePosee, courtes = false): FeuilleLibre {
  const bas = enBas(e);
  if (!TETES.has(e.type) || !bas.length || bas.some((b) => branchee(f, b))) return f;
  const seule = terre && !branchee(f, terre) ? terre : undefined;
  const r = reseauDe([f]);
  const deTerre = new Set(f.fils.filter((w) => conducteurDuFil(r, w) === 'PE').map((w) => w.id));
  const y = bas[0]!.point[1];
  // Des barres qu'un autre alimente déjà ne sont pas pour lui : deux différentiels seraient en parallèle.
  const alimentees = new Set(
    f.elements.filter((k) => k.id !== e.id).flatMap((k) => enBas(k).map((b) => r.potentiels.get(cleBorne(k, b.rang))!)),
  );
  const dessous = horizontaux(f)
    .filter((l) => !alimentees.has(r.potentiels.get(l.id)!))
    .filter((l) => l.y > y && l.y <= y + 4 + 2 * bas.length && bas.every((b) => b.point[0] >= l.x1 && b.point[0] <= l.x2))
    .filter((l) => !deTerre.has(l.id))
    .sort((a, b) => a.y - b.y);
  if (dessous.length >= bas.length) {
    const attendent = [...bas, ...(seule ? [seule] : [])];
    const fils = attendent.flatMap((b, i): FilLibre[] => {
      const l = dessous[i];
      return l && b.point[0] >= l.x1 && b.point[0] <= l.x2 ? [{ id: nouvelId(), points: [b.point, [b.point[0], l.y]] }] : [];
    });
    return { ...f, fils: [...f.fils, ...fils] };
  }
  // Une barre de terre déjà là ne gêne pas ; autre chose en face, si.
  const pris = bas.some((b) => {
    const vu = enFace(f, b);
    return vu && !(vu.fil && deTerre.has(vu.fil.id));
  });
  return pris ? f : { ...f, fils: [...f.fils, ...barres(f, e, bas, seule, courtes)] };
}

export interface Barres {
  x1: number;
  x2: number;
  haut: number;
  /** La plus basse, terre comprise. */
  bas: number;
}

/** Les barres au bout de cet appareil, même derrière une protection. */
export function barresSous(f: FeuilleLibre, h: ElementLibre, vus = new Set<string>()): Barres | null {
  if (vus.has(h.id)) return null;
  vus.add(h.id);
  const r = reseauDe([f]);
  const pots = new Set(enBas(h).map((b) => r.potentiels.get(cleBorne(h, b.rang))));
  const y = Math.max(...enBas(h).map((b) => b.point[1]));
  const lignes = horizontaux(f);
  const siennes = lignes.filter((l) => l.y > y && pots.has(r.potentiels.get(l.id)));
  if (siennes.length > 1) {
    const [x1, x2] = [Math.max(...siennes.map((l) => l.x1)), Math.min(...siennes.map((l) => l.x2))];
    const ys = siennes.map((l) => l.y);
    return x2 - x1 < BARRE_MIN ? null : { x1, x2, haut: Math.min(...ys), bas: sousLesBarres(lignes, Math.max(...ys), x1, x2) };
  }
  for (const e of f.elements) {
    if (e.id === h.id || !enHaut(e).some((b) => pots.has(r.potentiels.get(cleBorne(e, b.rang))))) continue;
    const suite = enBas(e).length ? barresSous(f, e, vus) : null;
    if (suite) return suite;
  }
  return null;
}

/** La barre la plus basse d'un paquet de barres serrées. */
export function sousLesBarres(lignes: ReturnType<typeof horizontaux>, y: number, x1: number, x2: number): number {
  for (;;) {
    const suite = lignes.find((l) => l.y > y && l.y <= y + 2 && l.x1 < x2 && l.x2 > x1);
    if (!suite) return y;
    y = suite.y;
  }
}

/** Phases d'un appareil pris sur ces barres : celles d'un mono, ou d'un bipolaire entre deux phases, se partagent. */
function phasesPour(f: FeuilleLibre, e: ElementLibre, b: { haut: number; bas: number }): ConducteurLibre[] | undefined {
  const r = reseauDe([f]);
  const [x1, x2] = [boiteDe(e).x / PAS, (boiteDe(e).x + boiteDe(e).l) / PAS];
  const lu = conducteurLu(f, r);
  const siennes = horizontaux(f)
    .filter((l) => l.y >= b.haut && l.y <= b.bas && l.x1 < x2 && l.x2 > x1)
    .map((l) => ({ id: l.id, c: lu(f.fils.find((w) => w.id === l.id)!) }));
  const phasesDe = (k: ElementLibre) => {
    const haut = enHaut(k);
    return haut.filter((x) => ['L1', 'L2', 'L3'].includes(attendu(x, haut) ?? ''));
  };
  if (phasesDe(e).length !== 2) {
    const c = phaseLaMoinsPrise(f, siennes, e.id);
    return c && [c];
  }
  const net = (c: ConducteurLibre) => r.potentiels.get(siennes.find((l) => l.c === c)?.id ?? '');
  const doubles = f.elements
    .filter((k) => k.id !== e.id && phasesDe(k).length === 2)
    .map((k) => new Set(phasesDe(k).map((x) => r.potentiels.get(cleBorne(k, x.rang)))));
  const paires: ConducteurLibre[][] = [
    ['L1', 'L2'],
    ['L2', 'L3'],
    ['L1', 'L3'],
  ];
  return paires
    .filter((p) => p.every((c) => net(c)))
    .map((p) => ({ p, n: doubles.filter((d) => p.every((c) => d.has(net(c)))).length }))
    .sort((x, y) => x.n - y.n)[0]?.p;
}

/** Première place libre sous des barres, de gauche à droite. */
function sousBarres(f: FeuilleLibre, e: ElementLibre, b: Barres): ElementLibre | null {
  const haut = enHaut({ ...e, x: 0, y: 0 });
  if (!haut.length) return null;
  const y = b.bas + 3 - haut[0]!.point[1];
  const traits = f.fils.flatMap((w) => segments(w.points));
  for (let x = b.x1 + 2; x <= b.x2; x++) {
    const la = { ...e, x: x - haut[0]!.point[0], y };
    const k = boiteDe(la);
    // Un fil au ras du bout des barres les toucherait toutes en montant.
    if (k.x + k.l > b.x2 * PAS || haut.some((p) => p.point[0] + la.x >= b.x2)) return null;
    const traverse = traits.some(([p, q]) =>
      seCouvrent(
        { ...k, y: k.y - 4, h: k.h + 4 },
        {
          x: Math.min(p[0], q[0]) * PAS - 0.2,
          y: Math.min(p[1], q[1]) * PAS - 0.2,
          l: Math.abs(p[0] - q[0]) * PAS + 0.4,
          h: Math.abs(p[1] - q[1]) * PAS + 0.4,
        },
      ),
    );
    // Un de ses fils monterait le long d'un autre, jusqu'à sa barre.
    const longe = traits.some(
      ([p, q]) =>
        p[0] === q[0] && haut.some((k) => k.point[0] + la.x === p[0]) && Math.max(p[1], q[1]) > b.haut && Math.min(p[1], q[1]) < y,
    );
    // À gauche, la place de son repère et de ce qu'on écrit dessous (16 A, 30 mA).
    if (!traverse && !longe && libre(f, la, 17)) return la;
  }
  return null;
}

// ----- Faire de la place -----

/** Tout ce qui est à droite de `x` se décale de `d` pas, les lignes qui y passent s'allongent ; rien si ça coupe un appareil. */
function ecarter(f: FeuilleLibre, x: number, d: number): FeuilleLibre | null {
  const elements: ElementLibre[] = [];
  for (const e of f.elements) {
    const b = boiteDe(e);
    if (b.x / PAS >= x) elements.push({ ...e, x: e.x + d });
    else if ((b.x + b.l) / PAS <= x) elements.push(e);
    else return null;
  }
  return {
    ...f,
    elements,
    fils: f.fils.map((w) =>
      w.points.some((p) => p[0] >= x) ? { ...w, points: w.points.map((p): PointLibre => (p[0] >= x ? [p[0] + d, p[1]] : p)) } : w,
    ),
    notes: f.notes.map((n) => (n.x >= x * PAS ? { ...n, x: n.x + d * PAS } : n)),
  };
}

/** `ecarter` au premier endroit possible, de `de` vers `vers`. */
export function ecarterEntre(f: FeuilleLibre, de: number, vers: number, d: number): FeuilleLibre | null {
  const sens = Math.sign(vers - de) || 1;
  for (let x = Math.floor(de) + 0.5; sens * (vers - x) >= 0; x += sens) {
    const g = ecarter(f, x, d);
    if (g) return g;
  }
  return null;
}

/** Jusqu'où on peut dessiner à droite de `x`, entre ces hauteurs : le premier obstacle, ou le tableau suivant. */
function bordDroit(f: FeuilleLibre, x: number, y1: number, y2: number, sauf: ReadonlySet<string> = new Set()): number {
  let bord = Infinity;
  for (const e of f.elements) {
    if (sauf.has(e.id)) continue;
    const b = boiteDe(e);
    if (b.x / PAS <= x || b.y >= y2 * PAS) continue;
    // Un différentiel juste au-dessus garde aussi la place de ses propres barres.
    const voisin = TETES.has(e.type) && b.y + b.h > (y1 - 12) * PAS;
    if (b.y + b.h > y1 * PAS || gardeDessous(f, e, y1) || voisin) bord = Math.min(bord, Math.floor(b.x / PAS) - 3);
  }
  for (const w of f.fils)
    if (!sauf.has(w.id))
      for (const [a, b] of segments(w.points))
        if (Math.min(a[0], b[0]) > x && Math.max(a[1], b[1]) >= y1 && Math.min(a[1], b[1]) <= y2)
          bord = Math.min(bord, Math.min(a[0], b[0]) - 2);
  return bord;
}

/** Barres allongées de `d` pas vers la droite ; la feuille s'agrandit s'il le faut. */
function elargir(f: FeuilleLibre, b: Barres, d: number): FeuilleLibre | null {
  const siennes = horizontaux(f).filter((l) => l.y >= b.haut && l.y <= b.bas && l.x1 < b.x2 && l.x2 > b.x1);
  const ids = new Set(siennes.map((l) => l.id));
  const bout = Math.max(...siennes.map((l) => l.x2));
  const voulu = b.x2 + d;
  const bord = bordDroit(f, bout, b.haut - 1, b.bas + 12, ids);
  let g: FeuilleLibre | null = f;
  if (voulu > bord) g = ecarterEntre(f, bout, bord + 3, voulu - bord);
  if (!g) return null;
  g = {
    ...g,
    fils: g.fils.map((w) => {
      const l = siennes.find((x) => x.id === w.id);
      const libre = (p: PointLibre) => l && p[0] === l.x2 && p[1] === l.y;
      const n = w.points.length - 1;
      return { ...w, points: w.points.map((p, i): PointLibre => ((i === 0 || i === n) && libre(p) ? [Math.max(voulu, p[0]), p[1]] : p)) };
    }),
  };
  return assezGrande(g, Math.max(voulu + 4, etendue(g).l / PAS + 2), 0);
}

// ----- S'accrocher -----

/** Fils des départs d'un tableau aux bornes du haut de l'appareil, chacun à son conducteur. */
function relierDeparts(h: ElementLibre, e: ElementLibre): FilLibre[] {
  const departs = enBas(h);
  const haut = enHaut(e);
  const paires = haut.flatMap((b, i) => {
    const nom = attendu(b, haut);
    const d = departs.find((x) => x.nom === nom) ?? (nom === 'L1' ? departs[0] : nom ? undefined : departs[i]);
    return d ? [{ b, d }] : [];
  });
  // Un fil décalé fait une marche ; chacun la sienne, sans croiser les autres.
  let marche = 0;
  return paires.map(({ b, d }) => {
    const y = d.point[1] + 1 + (d.point[0] === b.point[0] ? 0 : marche++);
    return { id: nouvelId(), points: simplifier([d.point, [d.point[0], y], [b.point[0], y], b.point]) };
  });
}

/** L'appareil au réseau du tableau : deux pôles sur un tableau monophasé, trois sans neutre. */
function auReseau(h: ElementLibre, e: ElementLibre): ElementLibre {
  const { entree } = proprietesDe(h);
  const p = proprietesDe(e);
  const n = Number(p.poles);
  if (!('neutre' in p) || !n) return e;
  if (entree === 'mono' && n > 2) return { ...e, p: { ...e.p, poles: 2, neutre: true } };
  if (entree === 'tri-3' && n > 3) return { ...e, p: { ...e.p, poles: 3, neutre: false } };
  return e;
}

/** Accroche un appareil sous un tableau dont les départs sont dessinés ; rien s'il ne tient pas. */
function sousTableau(f: FeuilleLibre, h: ElementLibre, choisi: ElementLibre): Pose | null {
  const e = auReseau(h, choisi);
  const fini = (g: FeuilleLibre, element: ElementLibre): Pose | null =>
    changement(f, g).court || reseauDe([g]).courts.size > reseauDe([f]).courts.size ? null : { feuille: g, element, tableau: h };
  const haut = enHaut({ ...e, x: 0, y: 0 });
  if (!haut.length) return null;
  const departs = enBas(h);
  const terre = departs.find((b) => b.nom === 'PE');
  let g = f;
  if (!departs.some((b) => b !== terre && branchee(f, b))) {
    if (TETES.has(e.type)) {
      const la = { ...e, x: departs[0]!.point[0] - haut[0]!.point[0], y: departs[0]!.point[1] + LIGNES - haut[0]!.point[1] };
      if (!libre(f, la)) return null;
      g = { ...f, elements: [...f.elements, la], fils: [...f.fils, ...relierDeparts(h, la)] };
      return fini(repartir(g, la, terre), la);
    }
    g = { ...f, fils: [...f.fils, ...barres(f, h, departs)] };
  }
  const p = accrocherAuxBarres(g, h, e, barresSous);
  return p && fini(p.feuille, p.element);
}

/** Un départ de plus sur des barres déjà là, à la première place libre ; elles s'allongent s'il le faut. */
export function accrocherAuxBarres(
  f: FeuilleLibre,
  h: ElementLibre,
  e: ElementLibre,
  trouver: (f: FeuilleLibre, h: ElementLibre) => Barres | null,
): Pose | null {
  let g = f;
  let b = trouver(g, h);
  if (!b) return null;
  const haut = enHaut({ ...e, x: 0, y: 0 });
  const k = boiteDe({ ...e, x: 0, y: 0 });
  const dessous = b.bas + 3 + Math.ceil(k.h / PAS) + (TETES.has(e.type) ? 2 * haut.length + 11 : 4);
  const grande = assezGrande(g, 0, dessous);
  if (!grande) return null;
  g = grande;
  let la = sousBarres(g, e, b);
  if (!la) {
    // Plus de place le long des barres : elles s'allongent, et ce qui est à droite se pousse.
    const large = elargir(g, b, Math.ceil((k.l + 17) / PAS) + 1);
    b =
      large &&
      trouver(
        large,
        large.elements.find((x) => x.id === h.id)!,
      );
    if (!large || !b) return null;
    g = large;
    la = sousBarres(g, e, b);
  }
  return la ? { feuille: repartir(poser(g, la, true, phasesPour(g, la, b)), la, undefined, true), element: la, tableau: h } : null;
}

const reseauDuTableau = (h: ElementLibre) => {
  const { entree, terre, titre } = proprietesDe(h);
  return { entree: entree!, terre: terre!, titre: titre! };
};

/** Là où les départs d'un tableau sont dessinés, quand c'est sur une autre feuille. */
export function suiteDe(m: MultiLibre, id: string): { feuille: FeuilleLibre; element: ElementLibre } | undefined {
  for (const feuille of m.feuilles) {
    const element = feuille.elements.find((x) => x.type === 'tableau-depart' && x.maitre === id);
    if (element) return { feuille, element };
  }
  return undefined;
}

/** Un tableau dessiné deux fois est le même : son nom, son réseau et sa terre suivent. */
export function accorderTableaux(m: MultiLibre): MultiLibre {
  const tableaux = new Map(m.feuilles.flatMap((f) => f.elements.filter((e) => e.type === 'tableau').map((e) => [e.id, e])));
  let change = false;
  const accorder = (e: ElementLibre): ElementLibre => {
    const h = e.type === 'tableau-depart' && e.maitre ? tableaux.get(e.maitre) : undefined;
    if (!h) return e;
    const [voulu, a] = [reseauDuTableau(h), reseauDuTableau(e)];
    if (voulu.entree === a.entree && voulu.terre === a.terre && voulu.titre === a.titre) return e;
    change = true;
    return { ...e, p: { ...e.p, ...voulu } };
  };
  const feuilles = m.feuilles.map((f) => ({ ...f, elements: f.elements.map(accorder) }));
  return change ? { ...m, feuilles } : m;
}

/** Suite d'un tableau : sous lui, sur la même feuille, agrandie s'il le faut. */
export function accrocherAuTableau(m: MultiLibre, f: FeuilleLibre, h: ElementLibre, e: ElementLibre): Pose | null {
  if (h.type === 'tableau-depart') return sousTableau(f, h, e);
  const la = suiteDe(m, h.id);
  if (la && la.feuille.id !== f.id) {
    // Ses départs étaient dessinés à part (1.0.101) : ils reviennent d'abord sous lui, tout reste sur cette feuille.
    const g = ramenerDeparts({ ...m, feuilles: m.feuilles.map((x) => (x.id === f.id ? f : x)) }, h.id)?.feuilles.find((x) => x.id === f.id);
    const pose =
      g &&
      sousTableau(
        g,
        g.elements.find((x) => x.id === h.id)!,
        e,
      );
    if (pose) return { ...pose, partie: la.feuille.id };
  }
  if (la) return sousTableau(la.feuille.id === f.id ? f : la.feuille, la.element, e);
  if (enBas(h).length) return sousTableau(f, h, e);
  if (h.rot) return null;
  const b = boiteDe(h);
  const g = assezGrande(f, 0, Math.ceil((b.y + b.h) / PAS) + SUITE);
  if (!g) return null;
  const ouvert = { ...h, p: { ...h.p, departs: true } };
  return sousTableau({ ...g, elements: g.elements.map((x) => (x.id === h.id ? ouvert : x)) }, ouvert, e);
}

/** Départs dessinés sur une autre feuille, ramenés sous leur tableau ; l'autre feuille s'en va. Rien si c'est impossible. */
export function ramenerDeparts(m: MultiLibre, id: string): MultiLibre | null {
  const la = suiteDe(m, id);
  const f = m.feuilles.find((x) => x.elements.some((e) => e.id === id));
  let h = f?.elements.find((e) => e.id === id);
  if (!la || !f || !h || f === la.feuille || h.rot || h.miroir) return null;
  const { feuille: autre, element: s } = la;
  const departs = bornesDe(s).map((b) => b.point);
  const appareils = autre.elements.filter((e) => e.id !== s.id);
  const debout = autre.fils.flatMap((w) => segments(w.points)).filter(([a, b]) => a[0] === b[0]);
  const boites = [...appareils, s].map(boiteDe);
  const xs = [...boites.flatMap((b) => [b.x / PAS - 4, (b.x + b.l) / PAS + 2]), ...debout.flatMap(([a]) => [a[0] - 2, a[0] + 2])];
  const [gauche, droite] = [Math.floor(Math.min(...xs)), Math.ceil(Math.max(...xs))];
  // Les barres ne gardent que la longueur qui sert.
  const serre = (x: number) => Math.max(gauche, Math.min(droite, x));
  const fils = autre.fils.map((w) => ({ ...w, points: w.points.map((p): PointLibre => [serre(p[0]), p[1]]) }));
  // Des lignes un peu plus longues sous le tableau, si elles en partent toutes vers le bas.
  const partent = fils.flatMap((w) => [w.points, [...w.points].reverse()]).filter((p) => departs.some((d) => memes(d, p[0]!)));
  const plus = partent.every((p) => p[1]![0] === p[0]![0]) ? LIGNES - 2 : 0;
  const bas = Math.ceil(etendue(autre).h / PAS) + plus + h.y - s.y;

  let g: FeuilleLibre | null = f;
  const y1 = h.y + 7;
  // À gauche : la place qu'il manque, prise en poussant le tableau et tout ce qui est à sa droite.
  let bord = 2;
  for (const e of f.elements) {
    const b = boiteDe(e);
    if ((b.x + b.l) / PAS < h.x && e.id !== h.id && (b.y + b.h > y1 * PAS || TABLEAUX.has(e.type)))
      bord = Math.max(bord, Math.ceil((b.x + b.l) / PAS) + 2);
  }
  for (const [a, b] of f.fils.flatMap((w) => segments(w.points)))
    if (Math.max(a[0], b[0]) < h.x && Math.max(a[1], b[1]) > y1) bord = Math.max(bord, Math.max(a[0], b[0]) + 2);
  const manque = bord - (gauche + h.x - s.x);
  if (manque > 0) {
    g = ecarterEntre(f, h.x - 2, bord > 2 ? bord - 1 : -1, manque);
    h = g?.elements.find((e) => e.id === id);
  }
  if (!g || !h) return null;
  const [dx, dy] = [h.x - s.x, h.y - s.y];
  const finDroite = droite + dx;
  const limite = bordDroit(g, h.x + 9, y1, bas + 2);
  if (finDroite > limite) g = ecarterEntre(g, h.x + 9, limite + 3, finDroite - limite);
  g = g && assezGrande(g, Math.max(finDroite + 2, etendue(g).l / PAS), bas + 4);
  if (!g) return null;
  const ouvert = { ...h, p: { ...h.p, departs: true } };
  const reuni: FeuilleLibre = {
    ...g,
    elements: [...g.elements.map((e) => (e.id === id ? ouvert : e)), ...appareils.map((e) => ({ ...e, x: e.x + dx, y: e.y + dy + plus }))],
    fils: [
      ...g.fils,
      ...fils.map((w) => ({
        ...w,
        points: w.points.map((p): PointLibre => [p[0] + dx, p[1] + dy + (departs.some((d) => memes(d, p)) ? 0 : plus)]),
      })),
    ],
    notes: [...g.notes, ...autre.notes.map((n) => ({ ...n, x: n.x + dx * PAS, y: n.y + (dy + plus) * PAS }))],
  };
  if (reseauDe([reuni]).courts.size > reseauDe([f]).courts.size) return null;
  return { ...m, feuilles: m.feuilles.filter((x) => x !== autre).map((x) => (x === f ? reuni : x)) };
}

/** La place libre la plus proche, plutôt en dessous. */
function placeLibre(f: FeuilleLibre, e: ElementLibre): ElementLibre | null {
  for (let r = 0; r < 60; r++)
    for (let dx = -r; dx <= r; dx++) {
      const dy = r - Math.abs(dx);
      for (const s of dy ? [dy, -dy] : [0]) {
        const la = { ...e, x: e.x + dx, y: e.y + s };
        if (libre(f, la)) return la;
      }
    }
  return null;
}

/** Posé dans des lignes déjà là : son neutre sur le neutre, ses phases sur des phases. */
function neutreJuste(f: FeuilleLibre, e: ElementLibre): boolean {
  const r = reseauDe([f]);
  const bornes = bornesDe(e);
  return bornes.every((b) => {
    const w = f.fils.find((x) => surFil(b.point, x.points));
    const [role, c] = [attendu(b, bornes), w && conducteurDuFil(r, w)];
    return !role || !c || (role === 'N') === (c === 'N');
  });
}

/** À la suite de l'appareil sur lequel on le lâche : dessous, ou dessus si on vise sa moitié haute. */
function aLaSuite(f: FeuilleLibre, h: ElementLibre, e: ElementLibre, y: number): ElementLibre | null {
  const k = boiteDe(h);
  const essais: [BornePosee[], BornePosee[], number][] = [
    [enBas(h), enHaut(e), 1],
    [enHaut(h), enBas(e), -1],
  ];
  if (y < k.y + k.h / 2) essais.reverse();
  for (const [sien, mien, sens] of essais) {
    if (!sien.length || !mien.length) continue;
    for (const ecart of [LIGNES, 2]) {
      const la = { ...e, x: e.x + sien[0]!.point[0] - mien[0]!.point[0], y: e.y + sien[0]!.point[1] - mien[0]!.point[1] + sens * ecart };
      if (libre(f, la) && neutreJuste(f, la)) return la;
    }
  }
  return null;
}

/** Place attirée par une borne ou une barre en face, à un ou deux pas près. */
function auMieux(f: FeuilleLibre, ici: ElementLibre, large: boolean): ElementLibre {
  // Une borne en face vaut plus qu'une barre en travers : un moteur se met sous son relais, pas à côté.
  const surBorne = (p: PointLibre) => f.elements.some((x) => bornesDe(x).some((b) => memes(b.point, p)));
  const noter = (e: ElementLibre) => (libre(f, e) ? propositions(f, e).reduce((n, p) => n + (surBorne(p[p.length - 1]!) ? 10 : 1), 0) : -1);
  let mieux = { e: ici, note: noter(ici) };
  if (!f.elements.length) return ici;
  for (const d of large ? [-1, 1, -2, 2, -3, 3] : [-1, 1, -2, 2])
    for (const e of [
      { ...ici, x: ici.x + d },
      { ...ici, y: ici.y + d },
    ]) {
      const note = noter(e);
      if (note > mieux.note) mieux = { e, note };
    }
  return mieux.e;
}

/** Tableau sous ce point (mm). */
export const tableauSous = (f: FeuilleLibre, x: number, y: number, sauf?: string): ElementLibre | undefined =>
  f.elements.find((h) => {
    const b = boiteDe(h);
    return h.id !== sauf && TABLEAUX.has(h.type) && x >= b.x && x <= b.x + b.l && y >= b.y - 1 && y <= b.y + b.h + 1;
  });

/** Centré sous la souris (mm), dans la feuille. */
export function sousLaSouris(f: FeuilleLibre, e: ElementLibre, x: number, y: number): ElementLibre {
  const { l, h } = tailleDe(f);
  const b = boiteDe({ ...e, x: 0, y: 0 });
  const serrer = (v: number, min: number, max: number) => Math.round(Math.max(min, Math.min(max, v)) / PAS);
  return {
    ...e,
    x: serrer(x - b.x - b.l / 2, -b.x, l - b.x - b.l),
    y: serrer(y - b.y - b.h / 2, HAUT_UTILE - b.y, h - b.y - b.h),
  };
}

/** Peut s'accrocher à un tableau : ce qui s'alimente par le haut et repart par le bas. */
export const peutSAccrocher = (e: ElementLibre): boolean => !e.rot && enHaut(e).length > 0 && enBas(e).length > 0;

/** Où va l'appareil lâché ici (mm), et la feuille avec lui dessus : c'est ce que montre l'aperçu, et ce qui est écrit. */
export function placerAppareil(
  m: MultiLibre,
  f: FeuilleLibre,
  neuf: ElementLibre,
  x: number,
  y: number,
  o: { relier: boolean; large: boolean },
): Pose {
  const e = sousLaSouris(f, neuf, x, y);
  const h = o.relier && peutSAccrocher(e) ? tableauSous(f, x, y) : undefined;
  const accroche = h && accrocherAuTableau(m, f, h, e);
  if (accroche) return accroche;
  const simple = (la: ElementLibre): Pose => ({
    feuille: poser(f, la, o.relier),
    element: la,
    ...(h ? { tableau: h, plein: true as const } : {}),
  });
  const la = boiteDe(e);
  const haut = enHaut(e);
  if (o.relier && haut.length && enBas(e).length) {
    // Lâché sur des barres : juste en dessous, prêt à s'y relier.
    const lignes = horizontaux(f);
    const sur = lignes.filter(
      (l) => (l.y + 1) * PAS >= la.y && (l.y - 1) * PAS <= la.y + la.h && l.x1 * PAS < la.x + la.l && l.x2 * PAS > la.x,
    );
    if (new Set(sur.map((l) => l.y)).size > 1) {
      const bas = sousLesBarres(lignes, Math.max(...sur.map((l) => l.y)), la.x / PAS, (la.x + la.l) / PAS);
      const dessous = { ...e, y: e.y + bas + 3 - haut[0]!.point[1] };
      if (libre(f, dessous)) return simple(dessous);
    }
  }
  const mieux = o.relier ? auMieux(f, e, o.large) : e;
  if (libre(f, mieux)) {
    // Un pas de côté plutôt qu'un refus, quand un de ses fils toucherait un autre conducteur.
    const avant = reseauDe([f]).courts.size;
    for (const d of o.relier && f.elements.length ? [0, 1, -1, 2, -2, 3, -3] : [0]) {
      const p = simple({ ...mieux, x: mieux.x + d });
      if (libre(f, p.element) && reseauDe([p.feuille]).courts.size <= avant) return p;
    }
    return { ...simple(mieux), feuille: poser(f, mieux, false) };
  }
  const loin = (k: ElementLibre) => {
    const b = boiteDe(k);
    return Math.hypot(b.x + b.l / 2 - x, b.y + b.h / 2 - y);
  };
  const couvert = f.elements.filter((k) => seCouvrent(la, boiteDe(k))).sort((a, b) => loin(a) - loin(b))[0];
  const p = simple((couvert && o.relier && aLaSuite(f, couvert, e, y)) || placeLibre(f, e) || e);
  return reseauDe([p.feuille]).courts.size > reseauDe([f]).courts.size ? { ...p, feuille: poser(f, p.element, false) } : p;
}
