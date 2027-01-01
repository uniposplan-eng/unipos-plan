// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Multifilaire libre : répartir plusieurs départs sous un différentiel ou un gros disjoncteur (demande du 23/12/2026).
// Le premier disjoncteur lâché dessus crée les barres ; celui qui y pendait tout droit descend d'un cran et s'y met.

import { nouvelId } from '../modele/document';
import type { ElementLibre, FeuilleLibre, FilLibre, PointLibre } from '../modele/types';
import {
  accrocherAuxBarres,
  branchee,
  ecarterEntre,
  enBas,
  enHaut,
  estEnTete,
  horizontaux,
  plage,
  sousLesBarres,
  type Barres,
  type Pose,
} from './accroche';
import { attendu, deplacer } from './actions';
import { boiteDe } from './catalogue';
import { assezGrande } from './format';
import { PAS, segments } from './grille';
import { bornesDe, cleBorne, conducteurDuFil, reseauDe } from './reseau';

/** Ce qui se met l'un à côté de l'autre sur des barres. */
const SIMPLES = new Set(['disjoncteur', 'disjoncteur-moteur', 'fusible', 'sectionneur-fusibles']);
const DEPARTS = new Set([
  ...SIMPLES,
  'disjoncteur-puissance',
  'differentiel',
  'disjoncteur-differentiel',
  'interrupteur-sectionneur',
  'sectionneur',
]);
export const estDepart = (e: ElementLibre): boolean => DEPARTS.has(e.type) && !e.rot && !e.miroir;
export const teteQuiRepartit = (h: ElementLibre): boolean => estEnTete(h) && !h.rot && !h.miroir && enBas(h).length > 1;

/** Jusqu'où, sous un différentiel (mm), un disjoncteur lâché est pour lui. */
const PRES = 14 * PAS;

const nets = (f: FeuilleLibre, h: ElementLibre) => {
  const r = reseauDe([f]);
  return enBas(h).map((b) => r.potentiels.get(cleBorne(h, b.rang))!);
};

/** Celui qui alimente cet appareil par ses bornes du haut, s'il peut répartir. */
function parent(f: FeuilleLibre, e: ElementLibre): ElementLibre | undefined {
  const r = reseauDe([f]);
  const siens = new Set(enHaut(e).map((b) => r.potentiels.get(cleBorne(e, b.rang))));
  return f.elements.find((h) => h.id !== e.id && teteQuiRepartit(h) && nets(f, h).some((p) => siens.has(p)));
}

/** Le différentiel visé par un disjoncteur lâché ici (mm) : dessus, juste en dessous, ou sur un de ses disjoncteurs. */
export function teteVisee(f: FeuilleLibre, e: ElementLibre, x: number, y: number): ElementLibre | undefined {
  if (!estDepart(e)) return undefined;
  const dans = (k: ElementLibre, bas = 1) => {
    const b = boiteDe(k);
    return x >= b.x - 1 && x <= b.x + b.l + 1 && y >= b.y - 1 && y <= b.y + b.h + bas;
  };
  const autres = f.elements.filter((k) => k.id !== e.id);
  const dessus = autres.find((k) => dans(k));
  if (dessus) return teteQuiRepartit(dessus) ? dessus : SIMPLES.has(e.type) && SIMPLES.has(dessus.type) ? parent(f, dessus) : undefined;
  return autres.filter((k) => teteQuiRepartit(k) && dans(k, PRES)).sort((a, b) => boiteDe(b).y - boiteDe(a).y)[0];
}

/** Les barres reliées à ses propres bornes, pas à celles d'un appareil plus loin. */
export function barresPropres(f: FeuilleLibre, h: ElementLibre): Barres | null {
  const pots = new Set(nets(f, h));
  const r = reseauDe([f]);
  const y = Math.max(...enBas(h).map((b) => b.point[1]));
  const lignes = horizontaux(f);
  const siennes = lignes.filter((l) => l.y > y && pots.has(r.potentiels.get(l.id)!));
  if (new Set(siennes.map((l) => l.y)).size < Math.min(2, pots.size)) return null;
  const [x1, x2] = [Math.max(...siennes.map((l) => l.x1)), Math.min(...siennes.map((l) => l.x2))];
  const ys = siennes.map((l) => l.y);
  return x2 <= x1 ? null : { x1, x2, haut: Math.min(...ys), bas: sousLesBarres(lignes, Math.max(...ys), x1, x2) };
}

/** Tout ce qu'il alimente, de proche en proche ; rien si ça remonte au-dessus de lui. */
function dessousDe(f: FeuilleLibre, h: ElementLibre): Set<string> | null {
  const r = reseauDe([f]);
  const terre = (p: string) => r.conducteurs.get(p) === 'PE';
  const vus = new Set(nets(f, h));
  const pris = new Set<string>();
  const y = boiteDe(h).y + boiteDe(h).h - 0.1;
  for (let encore = true; encore;) {
    encore = false;
    for (const e of f.elements) {
      if (e.id === h.id || pris.has(e.id)) continue;
      const pots = bornesDe(e).map((b) => r.potentiels.get(cleBorne(e, b.rang))!);
      if (!pots.some((p) => vus.has(p) && !terre(p))) continue;
      if (boiteDe(e).y < y) return null;
      pris.add(e.id);
      for (const p of pots) if (!terre(p)) vus.add(p);
      encore = true;
    }
  }
  return pris;
}

/** Une colonne où une ligne de terre descend de la barre du dessus jusqu'à `bas`, sans rien toucher. */
function descenteDeTerre(f: FeuilleLibre, h: ElementLibre, bas: number): { x: number; y: number; id: string } | null {
  const r = reseauDe([f]);
  const b = boiteDe(h);
  const xs = enBas(h).map((k) => k.point[0]);
  const traits = f.fils.flatMap((w) => segments(w.points));
  const bornes = f.elements.flatMap((e) => bornesDe(e).map((k) => k.point));
  const barres = horizontaux(f)
    .filter(
      (l) =>
        l.y * PAS < b.y &&
        conducteurDuFil(
          r,
          f.fils.find((w) => w.id === l.id)!,
        ) === 'PE',
    )
    .sort((p, q) => q.y - p.y);
  for (const l of barres)
    for (const x of [Math.max(...xs) + 2, Math.max(...xs) + 3, Math.min(...xs) - 3, Math.min(...xs) - 4]) {
      if (x < l.x1 || x > l.x2) continue;
      const passe = (p: PointLibre) => p[0] === x && p[1] > l.y && p[1] <= bas;
      const gene =
        traits.some(
          ([p, q]) => passe(p) || passe(q) || (p[0] === x && q[0] === x && Math.min(p[1], q[1]) < bas && Math.max(p[1], q[1]) > l.y),
        ) ||
        bornes.some(passe) ||
        f.elements.some((e) => {
          const k = boiteDe(e);
          return x * PAS > k.x && x * PAS < k.x + k.l && k.y < bas * PAS && k.y + k.h > l.y * PAS;
        });
      if (!gene) return { x, y: l.y, id: l.id };
    }
  return null;
}

/** Les barres d'un autre qui passent sous lui pour rien : leur bout libre s'arrête avant. */
function raccourcirVoisines(f: FeuilleLibre, x1: number, y1: number, y2: number): FeuilleLibre {
  const bornes = f.elements.flatMap((e) => bornesDe(e).map((b) => b.point));
  const fin = new Map<string, number>();
  for (const l of horizontaux(f)) {
    if (l.y < y1 || l.y > y2 || l.x1 >= x1 || l.x2 < x1 - 2) continue;
    const w = f.fils.find((k) => k.id === l.id)!;
    if (w.points.length !== 2) continue;
    const prises = [...bornes, ...f.fils.filter((k) => k.id !== l.id).flatMap((k) => k.points)]
      .filter((p) => p[1] === l.y && p[0] >= l.x1 && p[0] <= l.x2)
      .map((p) => p[0]);
    const bout = Math.max(l.x1 + 10, ...prises.map((x) => x + 1));
    if (bout <= x1 - 4) fin.set(l.id, Math.min(l.x2, x1 - 4));
  }
  return {
    ...f,
    fils: f.fils.map((w) => {
      const x = fin.get(w.id);
      if (x === undefined) return w;
      const d = Math.max(...w.points.map((p) => p[0]));
      return { ...w, points: w.points.map((p): PointLibre => (p[0] === d ? [x, p[1]] : p)) };
    }),
  };
}

/** Des barres sous cet appareil ; ce qui y pend déjà descend et s'y accroche. Rien si la place manque vraiment. */
export function creerBarres(f: FeuilleLibre, h: ElementLibre, terre = true): FeuilleLibre | null {
  const bas = enBas(h);
  const y0 = bas[0]!.point[1];
  const siens = dessousDe(f, h);
  if (!siens) return null;
  const pots = nets(f, h);
  const r = reseauDe([f]);
  // Les bornes déjà prises directement sur les siennes : elles les reprendront à la barre du même conducteur.
  const prises = f.elements.flatMap((e) =>
    siens.has(e.id)
      ? bornesDe(e).flatMap((b) => {
          const i = pots.indexOf(r.potentiels.get(cleBorne(e, b.rang))!);
          return i < 0 ? [] : [{ id: e.id, rang: b.rang, i, haut: b.cote === 'haut', y: b.point[1] }];
        })
      : [],
  );
  if (prises.some((p) => !p.haut)) return null;
  let g: FeuilleLibre | null = { ...f, fils: f.fils.filter((w) => !pots.includes(r.potentiels.get(w.id)!)) };
  const xs = bas.map((b) => b.point[0]);
  const [x1, x2] = [Math.min(...xs), Math.max(...xs)];
  const n = bas.length;
  const basTerre = y0 + 2 * (n + 1);
  const plusBas = siens.size ? Math.min(...prises.map((p) => p.y)) : Infinity;
  const d = Math.max(0, basTerre + 3 - plusBas);
  const fond = Math.max(0, ...f.elements.filter((e) => siens.has(e.id)).map((e) => (boiteDe(e).y + boiteDe(e).h) / PAS));
  g = assezGrande(g, 0, Math.max(basTerre + 9, fond ? fond + d + 1 : 0));
  if (!g) return null;
  if (siens.size && d) g = deplacer(g, siens, 0, d);
  const descente = terre ? descenteDeTerre(g, h, basTerre) : null;
  g = raccourcirVoisines(g, Math.min(x1, descente?.x ?? x1), y0 + 1, basTerre);
  const gardes = new Set([h.id]);
  let [gauche, droite] = plage(g, Math.min(x1, descente?.x ?? x1), Math.max(x2, descente?.x ?? x2), y0 + 1, basTerre, gardes);
  const voulu = Math.max(x2 + 4, Math.max(gauche, x1 - 2) + 10);
  if (droite < voulu) {
    // Le voisin de droite se pousse, et les lignes du dessus s'allongent.
    g = ecarterEntre(g, x2 + 1, droite + 3, voulu - droite);
    if (!g) return null;
    [gauche, droite] = plage(g, Math.min(x1, descente?.x ?? x1), Math.max(x2, descente?.x ?? x2), y0 + 1, basTerre, gardes);
  }
  gauche = Math.max(gauche, Math.min(x1 - 2, (descente?.x ?? x1) - 1));
  droite = Math.min(droite, voulu);
  if (gauche > x1 || droite < x2 + 1 || droite - gauche < 10) return null;
  const y = (i: number) => y0 + 2 + 2 * i;
  const trait = (a: PointLibre, b: PointLibre): FilLibre => ({ id: nouvelId(), points: [a, b] });
  const fils = bas.flatMap((b, i) => [trait(b.point, [b.point[0], y(i)]), trait([gauche, y(i)], [droite, y(i)])]);
  for (const p of prises) {
    const b = bornesDe(g.elements.find((e) => e.id === p.id)!).find((k) => k.rang === p.rang)!;
    fils.push(trait([b.point[0], y(p.i)], b.point));
  }
  if (descente) fils.push(trait([descente.x, descente.y], [descente.x, y(n)]), trait([gauche, y(n)], [droite, y(n)]));
  g = assezGrande({ ...g, fils: [...g.fils, ...fils] }, droite + 3, 0);
  if (!g || reseauDe([g]).courts.size > r.courts.size) return descente ? creerBarres(f, h, false) : null;
  return g;
}

/** Ses conducteurs suffisent à cet appareil. */
export function donneAssez(h: ElementLibre, e: ElementLibre): boolean {
  const roles = (bornes: ReturnType<typeof enBas>) => bornes.map((b) => attendu(b, bornes));
  const a = roles(enBas(h));
  return roles(enHaut(e)).every((c) => c && a.includes(c));
}

/** Un départ de plus sous un différentiel ; ceux qui attendaient déjà juste en dessous prennent leur place avec lui. */
export function sousTete(f: FeuilleLibre, h: ElementLibre, e: ElementLibre): Pose | null {
  if (!donneAssez(h, e)) return null;
  const barres = barresPropres(f, h);
  let g = f;
  if (!barres) {
    const b = boiteDe(h);
    const bas = b.y + b.h;
    const attendent = f.elements.filter((k) => {
      const q = boiteDe(k);
      const dessous = q.x < b.x + b.l && q.x + q.l > b.x && q.y >= bas - 0.1 && q.y < bas + (2 * enBas(h).length + 6) * PAS;
      return k.id !== e.id && dessous && estDepart(k) && !bornesDe(k).some((c) => branchee(f, c)) && donneAssez(h, k);
    });
    const sans = { ...f, elements: f.elements.filter((k) => !attendent.includes(k)) };
    const neuf = creerBarres(sans, h);
    if (!neuf) return null;
    g = neuf;
    for (const k of attendent.sort((p, q) => p.x - q.x)) {
      const p = accrocherAuxBarres(
        g,
        g.elements.find((x) => x.id === h.id)!,
        k,
        barresPropres,
      );
      if (!p) return null;
      g = p.feuille;
    }
  }
  const tete = g.elements.find((x) => x.id === h.id)!;
  const p = accrocherAuxBarres(g, tete, e, barresPropres);
  if (!p || reseauDe([p.feuille]).courts.size > reseauDe([f]).courts.size) return null;
  // Rien d'autre n'a changé de conducteur en se poussant.
  return memesLiaisons(f, p.feuille) ? p : null;
}

/** Les appareils déjà reliés le sont encore aux mêmes. */
function memesLiaisons(avant: FeuilleLibre, apres: FeuilleLibre): boolean {
  const [a, b] = [reseauDe([avant]), reseauDe([apres])];
  const vers = new Map<string, string>();
  const depuis = new Map<string, string>();
  for (const e of avant.elements) {
    const la = apres.elements.find((x) => x.id === e.id);
    if (!la) return false;
    for (const k of bornesDe(e)) {
      const seule = !branchee(avant, k);
      const [p, q] = [a.potentiels.get(cleBorne(e, k.rang))!, b.potentiels.get(cleBorne(la, k.rang))!];
      if (seule) continue;
      if ((vers.get(p) ?? q) !== q || (depuis.get(q) ?? p) !== p) return false;
      vers.set(p, q);
      depuis.set(q, p);
    }
  }
  return true;
}
