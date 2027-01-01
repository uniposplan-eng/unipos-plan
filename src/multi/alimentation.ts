// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Multifilaire libre : ce qui alimente un appareil, au-dessus de lui (demande du 23/12/2026). Un tableau posé sous un
// compteur ou sous un autre tableau reçoit ses lignes, même décalé : les bornes se relient par leur nom (L1 à L1, N à
// N), jamais par leur place. Rien que des lignes : aucun appareil ajouté.

import { nouvelId } from '../modele/document';
import type { ConducteurLibre, ElementLibre, FeuilleLibre, FilLibre, MultiLibre, PointLibre } from '../modele/types';
import {
  accrocherAuTableau,
  barresSous,
  branchee,
  enBas,
  enHaut,
  horizontaux,
  libre,
  peutSAccrocher,
  placerAppareil,
  tableauSous,
  type Barres,
  type Pose,
} from './accroche';
import { attendu, conducteurLu, deplacer, phaseLaMoinsPrise } from './actions';
import { boiteDe } from './catalogue';
import { assezGrande, etendue } from './format';
import { memes, PAS, segments, simplifier, surFil } from './grille';
import { brancher, peutRecevoir, protectionVisee } from './placer';
import { estDepart, sousTete, teteQuiRepartit } from './repartition';
import { bornesDe, cleBorne, reseauDe, type BornePosee } from './reseau';

/** Ce qui alimente un tableau posé plus bas, même s'il n'est pas juste en dessous. */
const SOURCES = new Set([
  'tableau',
  'compteur-energie',
  'cabine-ht',
  'transformateur-tri',
  'disjoncteur-puissance',
  'arrivee',
  'generateur',
]);
/** Un appareil lâché juste sous un tableau (pas) s'y accroche ; plus bas, on l'a mis là exprès. */
const PRES = 16;

type Role = ConducteurLibre | undefined;
const PHASES: readonly Role[] = ['L1', 'L2', 'L3'];
const rolesDe = (bornes: readonly BornePosee[]) => bornes.map((b): [BornePosee, Role] => [b, attendu(b, bornes)]);
const phases = (roles: readonly Role[]) => roles.filter((c) => PHASES.includes(c));

/** Rôle de chaque borne du haut d'un appareil de puissance ; rien pour une bobine, une lampe, un contact. */
function besoins(e: ElementLibre): [BornePosee, Role][] | null {
  const r = rolesDe(enHaut(e));
  return e.rot || r.length < 2 || r.some(([, c]) => !c) ? null : r;
}

/** Bornes du bas ; celles d'un tableau même si elles ne sont pas encore dessinées. */
export const ouvert = (h: ElementLibre): ElementLibre =>
  h.type === 'tableau' && !enBas(h).length ? { ...h, p: { ...h.p, departs: true } } : h;
const donne = (h: ElementLibre): Role[] => rolesDe(enBas(ouvert(h))).map(([, c]) => c);

/** Rien n'est relié à ses bornes du haut. */
export const enAttente = (f: FeuilleLibre, e: ElementLibre): boolean => !!besoins(e) && !enHaut(e).some((b) => branchee(f, b));

/** Il a tout ce qu'il faut ; une terre qui manque reste à l'utilisateur, une phase ou un neutre qui manque, non. */
export function peutAlimenter(h: ElementLibre, e: ElementLibre): boolean {
  const [a, voulus] = [donne(h), besoins(e)?.map(([, c]) => c) ?? []];
  return !h.rot && voulus.every((c) => c === 'PE' || a.includes(c)) && voulus.some((c) => a.includes(c));
}

/** Ce qui est juste au-dessus et peut alimenter cet appareil. */
function sourceDe(f: FeuilleLibre, e: ElementLibre): ElementLibre | undefined {
  if (!besoins(e)) return undefined;
  const b = boiteDe(e);
  const tableau = e.type === 'tableau';
  const cote = (h: ElementLibre) => {
    const k = boiteDe(h);
    return Math.max(0, k.x - (b.x + b.l), b.x - (k.x + k.l));
  };
  const dessus = f.elements
    .filter((h) => {
      const k = boiteDe(h);
      return h.id !== e.id && k.y + k.h <= b.y + 0.1 && (cote(h) < 0.1 || (tableau && SOURCES.has(h.type)));
    })
    .map((h) => ({ h, bas: boiteDe(h).y + boiteDe(h).h, cote: cote(h) }))
    .sort((x, y) => y.bas - x.bas || x.cote - y.cote);
  for (const { h, bas } of dessus) {
    if (peutAlimenter(h, e) && (tableau || h.type !== 'tableau' || (peutSAccrocher(e) && b.y - bas <= PRES * PAS))) return h;
    // Un appareil ordinaire ne va qu'à celui qui est juste au-dessus de lui.
    if (!tableau) return undefined;
  }
  return undefined;
}

// ----- Dessiner -----

/** Tout ce qui est à `y` ou plus bas descend de `d` pas, les lignes qui y passent s'allongent ; rien si ça coupe un appareil. */
export function abaisser(f: FeuilleLibre, y: number, d: number): FeuilleLibre | null {
  const elements: ElementLibre[] = [];
  for (const e of f.elements) {
    const b = boiteDe(e);
    if (b.y / PAS >= y) elements.push({ ...e, y: e.y + d });
    else if ((b.y + b.h) / PAS <= y) elements.push(e);
    else return null;
  }
  return {
    ...f,
    elements,
    fils: f.fils.map((w) =>
      w.points.some((p) => p[1] >= y) ? { ...w, points: w.points.map((p): PointLibre => (p[1] >= y ? [p[0], p[1] + d] : p)) } : w,
    ),
    notes: f.notes.map((n) => (n.y >= y * PAS ? { ...n, y: n.y + d * PAS } : n)),
  };
}

/** Le haut de l'appareil au moins à la ligne `y` : lui et ce qui est plus bas descendent s'il le faut. */
function descendre(f: FeuilleLibre, id: string, y: number, sousQuoi: number): FeuilleLibre | null {
  const e = f.elements.find((x) => x.id === id)!;
  const haut = Math.min(...enHaut(e).map((b) => b.point[1]));
  if (haut >= y) return f;
  for (let la = Math.floor(boiteDe(e).y / PAS) - 0.5; la > sousQuoi; la--) {
    const g = abaisser(f, la, y - haut);
    if (g) return g;
  }
  return null;
}

const ligne = (...points: PointLibre[]): FilLibre => ({ id: nouvelId(), points: simplifier(points) });

/** Fils neufs ou allongés qui passeraient à travers un appareil. */
export function traversent(avant: FeuilleLibre, g: FeuilleLibre): boolean {
  const boites = g.elements.map(boiteDe);
  return g.fils
    .filter((w) => !avant.fils.some((v) => v.id === w.id && `${v.points}` === `${w.points}`))
    .some((w) =>
      segments(w.points).some(([p, q]) =>
        boites.some(
          (k) =>
            Math.min(p[0], q[0]) * PAS < k.x + k.l - 0.1 &&
            Math.max(p[0], q[0]) * PAS > k.x + 0.1 &&
            Math.min(p[1], q[1]) * PAS < k.y + k.h - 0.1 &&
            Math.max(p[1], q[1]) * PAS > k.y + 0.1,
        ),
      ),
    );
}

/** Chaque borne est bien sur son conducteur, et rien d'autre n'a changé de liaison. */
export function juste(avant: FeuilleLibre, g: FeuilleLibre, id: string, paires: readonly [string, string][]): boolean {
  const [a, b] = [reseauDe([avant]), reseauDe([g])];
  if (b.courts.size > a.courts.size || traversent(avant, g)) return false;
  if (!paires.length || !paires.every(([x, y]) => b.potentiels.get(x) === b.potentiels.get(y))) return false;
  if (new Set(paires.map(([, y]) => b.potentiels.get(y))).size < paires.length) return false;
  const vers = new Map<string, string>();
  const depuis = new Map<string, string>();
  for (const e of avant.elements) {
    if (e.id === id) continue;
    for (const x of bornesDe(e)) {
      const k = cleBorne(e, x.rang);
      const [p, q] = [a.potentiels.get(k)!, b.potentiels.get(k)];
      if (q === undefined) continue;
      if ((vers.get(p) ?? q) !== q || (depuis.get(q) ?? p) !== p) return false;
      vers.set(p, q);
      depuis.set(q, p);
    }
  }
  return true;
}

const elementDe = (f: FeuilleLibre, id: string) => f.elements.find((x) => x.id === id)!;
const avecPlace = (g: FeuilleLibre): FeuilleLibre | null => {
  const { l, h } = etendue(g);
  return assezGrande(g, l / PAS + 1, h / PAS + 1);
};

/** Ligne à ligne, chaque borne à celle du même nom ; tout droit si on peut, sinon une marche chacune. */
export function toutDroit(f: FeuilleLibre, h: ElementLibre, id: string): FeuilleLibre | null {
  const bas = rolesDe(enBas(h));
  const paire = (g: FeuilleLibre) =>
    besoins(elementDe(g, id))!.flatMap(([b, c]) => {
      const s = bas.find(([, x]) => x === c)?.[0];
      return s ? [{ b, s }] : [];
    });
  const cles = (g: FeuilleLibre) => paire(g).map(({ b, s }): [string, string] => [cleBorne(b.element, b.rang), cleBorne(h, s.rang)]);
  const ecarts = new Set(paire(f).map(({ b, s }) => s.point[0] - b.point[0]));
  const [ecart] = ecarts;
  const seul = !bornesDe(elementDe(f, id)).some((b) => branchee(f, b));
  if (ecarts.size === 1 && seul && Math.abs(ecart!) <= 4) {
    const g = deplacer(f, new Set([id]), ecart!, 0);
    if (libre(g, elementDe(g, id))) {
      const droit = { ...g, fils: [...g.fils, ...paire(g).map(({ b, s }) => ligne(s.point, b.point))] };
      if (juste(f, droit, id, cles(droit))) return droit;
    }
  }
  const depart = Math.max(...bas.map(([b]) => b.point[1]));
  const place = descendre(f, id, depart + paire(f).length + 1, depart);
  if (!place) return null;
  for (const sens of [1, -1]) {
    let marche = 0;
    const fils = paire(place)
      .sort((x, y) => (x.b.point[0] - y.b.point[0]) * sens)
      .map(({ b, s }) => {
        const y = s.point[0] === b.point[0] ? s.point[1] : depart + ++marche;
        return ligne(s.point, [s.point[0], y], [b.point[0], y], b.point);
      });
    const g = avecPlace({ ...place, fils: [...place.fils, ...fils] });
    if (g && juste(f, g, id, cles(g))) return g;
  }
  return null;
}

/** Des barres sous la source, assez longues pour arriver jusqu'à lui, et il y prend chacun de ses conducteurs. */
export function surDesBarres(f: FeuilleLibre, h: ElementLibre, id: string): FeuilleLibre | null {
  const bas = enBas(h);
  const xs = enHaut(elementDe(f, id)).map((b) => b.point[0]);
  const [x1, x2] = [Math.min(...xs) - 2, Math.max(...xs) + 2];
  // Ses barres à elle, pas celles d'un autre tableau plus loin.
  const la = barresSous(f, h, new Set(f.elements.filter((x) => x.type === 'tableau' && x.id !== h.id).map((x) => x.id)));
  let g: FeuilleLibre | null;
  let b: Barres;
  if (la) {
    const siennes = new Set(
      horizontaux(f)
        .filter((l) => l.y >= la.haut && l.y <= la.bas && l.x1 <= la.x2 && l.x2 >= la.x1)
        .map((l) => l.id),
    );
    g = descendre(f, id, la.bas + 2, la.bas);
    if (!g) return null;
    const etendre = (w: FilLibre): FilLibre => {
      const [p, q] = [w.points[0]!, w.points[1]!];
      if (!siennes.has(w.id) || w.points.length !== 2) return w;
      return {
        ...w,
        points: [
          [Math.min(p[0], q[0], x1), p[1]],
          [Math.max(p[0], q[0], x2), p[1]],
        ],
      };
    };
    // Une barre qui part d'un fil debout s'allonge de l'autre côté seulement, sauf si l'appareil est par là.
    g = { ...g, fils: g.fils.map(etendre) };
    b = la;
  } else {
    const depart = Math.max(...bas.map((k) => k.point[1]));
    b = { x1, x2, haut: depart + 2, bas: depart + 2 * bas.length };
    g = descendre(f, id, b.bas + 2, depart);
    if (!g) return null;
    const prise = bas.some((k) => branchee(f, k));
    const [gauche, droite] = [Math.max(1, Math.min(x1, bas[0]!.point[0] - 2)), Math.max(x2, bas[bas.length - 1]!.point[0] + 2)];
    const fils = bas.flatMap((k, i): FilLibre[] => {
      const y = depart + 2 + 2 * i;
      const [x] = k.point;
      // Ses lignes descendent déjà plus loin : les barres partent d'elles, du côté de l'appareil.
      if (prise) return g!.fils.some((w) => surFil([x, y], w.points)) ? [ligne([Math.min(x, x1), y], [Math.max(x, x2), y])] : [];
      return [ligne(k.point, [x, y]), ligne([gauche, y], [droite, y])];
    });
    g = { ...g, fils: [...g.fils, ...fils] };
  }
  const lu = conducteurLu(g, reseauDe([g]));
  const barres = horizontaux(g)
    .filter((l) => l.y >= b.haut && l.y <= b.bas && l.x1 <= x1 && l.x2 >= x2)
    .map((l) => ({ ...l, c: lu(g!.fils.find((w) => w.id === l.id)!) }));
  const e = elementDe(g, id);
  const voulus = besoins(e)!;
  const une = phases(voulus.map(([, c]) => c)).length === 1;
  const prises: [string, string][] = [];
  const fils: FilLibre[] = [];
  for (const [k, role] of voulus) {
    const c = une && PHASES.includes(role) ? phaseLaMoinsPrise(g, barres, id) : role;
    // Sous un tableau mono, sa phase peut être L1, L2 ou L3 : on ne la connaît que par ce qui l'alimente.
    const barre =
      barres.find((l) => l.c === c) ?? (PHASES.includes(role) && une ? barres.find((l) => !l.c || PHASES.includes(l.c)) : undefined);
    if (!barre) {
      if (role === 'PE') continue;
      return null;
    }
    fils.push(ligne([k.point[0], barre.y], k.point));
    prises.push([cleBorne(e, k.rang), barre.id]);
  }
  g = avecPlace({ ...g, fils: [...g.fils, ...fils] });
  return g && juste(f, g, id, prises) ? g : null;
}

/** Les lignes de ce qui alimente cet appareil jusqu'à lui ; rien si rien ne peut l'alimenter, ou s'il l'est déjà. */
export function alimenter(m: MultiLibre, f: FeuilleLibre, id: string): FeuilleLibre | null {
  const e = f.elements.find((x) => x.id === id);
  if (!e || !enAttente(f, e)) return null;
  const s = sourceDe(f, e);
  if (!s) return null;
  if (s.type === 'tableau' && e.type !== 'tableau') {
    const sans = { ...f, elements: f.elements.filter((x) => x.id !== id) };
    const seul = !bornesDe(e).some((b) => branchee(f, b));
    const p = seul ? accrocherAuTableau(m, sans, s, e) : null;
    return p && p.feuille.id === f.id && !p.partie ? p.feuille : null;
  }
  if (estDepart(e) && teteQuiRepartit(s) && !bornesDe(e).some((b) => branchee(f, b))) {
    const sans = { ...f, elements: f.elements.filter((x) => x.id !== id) };
    const p = sousTete(sans, s, e);
    if (p) return p.feuille;
  }
  const h = ouvert(s);
  const g = h === s ? f : { ...f, elements: f.elements.map((x) => (x.id === s.id ? h : x)) };
  if (h !== s && !libre(g, h)) return null;
  const prise = enBas(h).some((b) => branchee(g, b));
  if (s.type !== 'tableau' && !prise) return toutDroit(g, h, id);
  if (e.type !== 'tableau') return null;
  // Un pas de côté si une de ses lignes toucherait la voisine.
  const seul = !bornesDe(e).some((b) => branchee(f, b));
  for (const d of seul ? [0, 1, -1, 2, -2, 3, -3] : [0]) {
    const k = d ? deplacer(g, new Set([id]), d, 0) : g;
    if (d && !libre(k, elementDe(k, id))) continue;
    const fait = surDesBarres(k, h, id);
    if (fait) return fait;
  }
  return null;
}

/** Une prise, une lampe ou un moteur qui attend sous une protection : ses lignes, sans le déplacer. */
function alimenterRecepteur(f: FeuilleLibre, id: string): FeuilleLibre | null {
  const e = f.elements.find((x) => x.id === id);
  const b = e && boiteDe(e);
  const h = e && b ? protectionVisee(f, e, b.x + b.l / 2, b.y) : undefined;
  return h && peutRecevoir(f, h, e!) ? (brancher(f, h, id)?.feuille ?? null) : null;
}

/** De haut en bas, tout ce qui attend encore ses lignes ; `seuls` : seulement ceux-là. */
export function relierTout(m: MultiLibre, f: FeuilleLibre, seuls?: ReadonlySet<string>): { feuille: FeuilleLibre; relies: number } {
  const ordre = [...f.elements].sort((a, b) => boiteDe(a).y - boiteDe(b).y || a.x - b.x).map((e) => e.id);
  let feuille = f;
  let relies = 0;
  for (const id of ordre) {
    if (seuls && !seuls.has(id)) continue;
    const g = alimenterRecepteur(feuille, id) ?? alimenter(m, feuille, id);
    if (g) [feuille, relies] = [g, relies + 1];
  }
  return { feuille, relies };
}

/** L'appareil qu'on vient de poser reçoit ses lignes, et alimente ce qui l'attendait en dessous. */
export function alimenterAutour(m: MultiLibre, f: FeuilleLibre, id: string): FeuilleLibre {
  let g = alimenter(m, f, id) ?? f;
  const attendent = g.elements.filter((k) => k.id !== id && enAttente(g, k) && sourceDe(g, k)?.id === id);
  for (const k of attendent.sort((a, b) => a.y - b.y || a.x - b.x)) g = alimenter(m, g, k.id) ?? g;
  return g;
}

/** Un tableau lâché sur un autre : en dessous, au bout de ses barres, à côté de ceux qui y sont déjà. */
function sousUnTableau(m: MultiLibre, f: FeuilleLibre, h: ElementLibre, e: ElementLibre): Pose | null {
  const b = boiteDe(h);
  const y = Math.ceil((b.y + b.h) / PAS) + 1 + 2 * enBas(ouvert(h)).length + 5;
  for (let x = h.x; x < h.x + 260; x++) {
    const la = { ...e, x, y };
    const grande = assezGrande(f, (boiteDe(la).x + boiteDe(la).l) / PAS + 3, (boiteDe(la).y + boiteDe(la).h) / PAS + 1);
    if (!grande) return null;
    // La place de son nom, à gauche.
    if (!libre(grande, la, 14)) continue;
    const g = alimenter(m, { ...grande, elements: [...grande.elements, la] }, e.id);
    if (g) return { feuille: g, element: elementDe(g, e.id), tableau: h };
  }
  return null;
}

/** `placerAppareil`, puis les lignes de ce qui l'alimente. */
export function placerEtAlimenter(
  m: MultiLibre,
  f: FeuilleLibre,
  neuf: ElementLibre,
  x: number,
  y: number,
  o: { relier: boolean; large: boolean },
): Pose {
  const sur = o.relier && neuf.type === 'tableau' && !neuf.rot ? tableauSous(f, x, y, neuf.id) : undefined;
  const dessous = sur && sousUnTableau(m, f, sur, neuf);
  if (dessous) return dessous;
  const p = placerAppareil(m, f, neuf, x, y, o);
  if (!o.relier || p.tableau || p.feuille.id !== f.id) return p;
  const id = p.element.id;
  const voulus = besoins(p.element);
  let g = p.feuille;
  if (voulus) {
    const relie = voulus.filter(([b]) => branchee(g, b)).length;
    // Relié à moitié par ce qui lui fait face : on reprend par le nom des bornes.
    if (relie && relie < voulus.filter(([, c]) => c !== 'PE').length) {
      const neufs = g.fils.filter((w) => !f.fils.some((v) => v.id === w.id));
      const siens = new Set(neufs.filter((w) => voulus.some(([b]) => w.points.some((q) => memes(q, b.point)))).map((w) => w.id));
      const sans = { ...g, fils: g.fils.filter((w) => !siens.has(w.id)) };
      g = alimenter(m, sans, id) ?? g;
    }
  }
  g = alimenterAutour(m, g, id);
  if (g === p.feuille) return p;
  return { feuille: g, element: elementDe(g, id), relie: true };
}
