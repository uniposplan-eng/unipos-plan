// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Multifilaire libre : les fils d'un appareil suivent la souris jusqu'à l'endroit où on le raccorde (demande du
// 23/12/2026). Un clic sur un autre appareil ou sur une ligne : chaque borne y va par le nom (L1 à L1, N à N), en
// contournant les appareils et sans toucher les autres fils.

import { nouvelId } from '../modele/document';
import type { ConducteurLibre, ElementLibre, FeuilleLibre, FilLibre, PointLibre } from '../modele/types';
import { branchee, horizontaux, libre } from './accroche';
import { accepteArrivee, attendu, bornesSeparees, conducteurLu, phaseLaMoinsPrise } from './actions';
import { enAttente, juste, ouvert, peutAlimenter, surDesBarres, toutDroit } from './alimentation';
import { boiteDe, proprietesDe, symboleLibre } from './catalogue';
import { conducteurDuNom } from './catalogue-base';
import { tailleDe } from './format';
import { cle, memes, oppose, PAS, segments, simplifier, surFil, VERS, type Cote } from './grille';
import { bornesDe, cleBorne, reseauDe, type BornePosee } from './reseau';
import { brancher, estRecepteur, peutRecevoir } from './placer';
import { sousLePoint } from './toucher';

const PHASES: readonly (ConducteurLibre | undefined)[] = ['L1', 'L2', 'L3'];
const COTES: readonly Cote[] = ['haut', 'bas', 'gauche', 'droite'];

/** Bornes que les fils en main prolongent : un seul côté de l'appareil, celui qui n'est pas encore relié. */
export function enMain(f: FeuilleLibre, e: ElementLibre, versLeBas = false): BornePosee[] {
  const ordre = versLeBas ? [COTES[1]!, COTES[0]!, COTES[2]!, COTES[3]!] : COTES;
  for (const cote of ordre) {
    const bornes = bornesDe(e).filter((b) => b.cote === cote);
    if (bornes.length && !bornes.some((b) => branchee(f, b))) return bornes;
  }
  return [];
}

/** L'appareil qu'on vient de poser attend ses fils, et il y a de quoi le raccorder sur cette feuille. */
export function aRaccorder(f: FeuilleLibre, e: ElementLibre): boolean {
  const bornes = bornesDe(e);
  const premier = COTES.map((c) => bornes.filter((b) => b.cote === c)).find((x) => x.length) ?? [];
  return premier.length > 0 && !premier.some((b) => branchee(f, b)) && (f.elements.length > 1 || f.fils.length > 0);
}

/** Les fils en main, de l'appareil à la souris (mm), quand elle n'est encore sur rien. */
export function filsLibres(f: FeuilleLibre, e: ElementLibre, x: number, y: number): PointLibre[][] {
  const b = boiteDe(e);
  const bornes = enMain(f, e, y > b.y + b.h);
  const [cx, cy] = [Math.round(x / PAS), Math.round(y / PAS)];
  const n = bornes.length;
  return bornes.map((k, i) => {
    const [dx, dy] = VERS[k.cote];
    const debout = dy !== 0;
    const ecart = Math.round((i - (n - 1) / 2) * 2);
    const fin: PointLibre = debout ? [cx + ecart, cy] : [cx, cy + ecart];
    const vers = debout ? cx > k.point[0] : cy > k.point[1];
    const marche = 1 + (vers ? i : n - 1 - i);
    return simplifier(
      debout
        ? [k.point, [k.point[0], cy - dy * marche], [fin[0], cy - dy * marche], fin]
        : [k.point, [cx - dx * marche, k.point[1]], [cx - dx * marche, fin[1]], fin],
    );
  });
}

// ----- Chemin d'un fil -----

const [COUCHE, DEBOUT, MUR] = [1, 2, 4];
const DIRECTIONS: readonly PointLibre[] = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
];

interface But {
  points: ReadonlySet<string>;
  /** Arrivée sur une borne : par ce côté-là seulement. */
  cote?: Cote;
}

/** Ce qui occupe chaque point de la feuille : un fil couché, un fil debout, ou rien ne passe. */
class Terrain {
  readonly l: number;
  readonly h: number;
  private readonly la: Uint8Array;
  private readonly pres: Uint8Array;
  constructor(f: FeuilleLibre) {
    const t = tailleDe(f);
    this.l = Math.floor(t.l / PAS) + 1;
    this.h = Math.floor(t.h / PAS) + 1;
    this.la = new Uint8Array(this.l * this.h);
    this.pres = new Uint8Array(this.l * this.h);
    for (const e of f.elements) {
      const b = boiteDe(e);
      for (let y = Math.floor(b.y / PAS) - 1; y <= Math.ceil((b.y + b.h) / PAS) + 1; y++)
        for (let x = Math.floor(b.x / PAS) - 1; x <= Math.ceil((b.x + b.l) / PAS) + 1; x++) {
          if (!this.dedans(x, y)) continue;
          this.pres[y * this.l + x] = 1;
          const [mx, my] = [x * PAS, y * PAS];
          if (mx > b.x - 0.1 && mx < b.x + b.l + 0.1 && my > b.y - 0.1 && my < b.y + b.h + 0.1) this.marquer(x, y, MUR);
        }
      for (const k of bornesDe(e)) this.marquer(k.point[0], k.point[1], MUR);
    }
    for (const w of f.fils) this.poser(w.points);
  }
  dedans = (x: number, y: number) => x >= 1 && y >= 4 && x < this.l - 1 && y < this.h - 1;
  private marquer(x: number, y: number, quoi: number) {
    if (x >= 0 && y >= 0 && x < this.l && y < this.h) this.la[y * this.l + x]! |= quoi;
  }
  poser(points: readonly PointLibre[]) {
    for (const [a, b] of segments(points)) {
      const [dx, dy] = [Math.sign(b[0] - a[0]), Math.sign(b[1] - a[1])];
      for (let [x, y] = a; ; x += dx, y += dy) {
        this.marquer(x, y, dx ? COUCHE : DEBOUT);
        if (x === b[0] && y === b[1]) break;
      }
    }
    // Un coin ou un bout toucherait : on n'y passe pas.
    for (const p of points) this.marquer(p[0], p[1], MUR);
  }

  /** Le chemin le plus simple : court, peu de coins, peu de croisements. */
  chemin(depart: PointLibre, sort: Cote, but: But): { points: PointLibre[]; cout: number } | null {
    const buts = [...but.points].map((c) => c.split(',').map(Number) as [number, number]);
    if (!buts.length) return null;
    const [bx1, bx2] = [Math.min(...buts.map((p) => p[0])), Math.max(...buts.map((p) => p[0]))];
    const [by1, by2] = [Math.min(...buts.map((p) => p[1])), Math.max(...buts.map((p) => p[1]))];
    const reste = (x: number, y: number) => Math.max(bx1 - x, 0, x - bx2) + Math.max(by1 - y, 0, y - by2);
    const entree = but.cote ? DIRECTIONS.findIndex((d) => memes(d, VERS[oppose(but.cote!)])) : -1;
    const n = this.l * this.h * 4;
    const cout = new Float64Array(n).fill(Infinity);
    const venu = new Int32Array(n).fill(-1);
    const files: number[][] = [];
    const ajouter = (s: number, c: number, x: number, y: number) => (files[c + reste(x, y)] ??= []).push(s);
    const d0 = DIRECTIONS.findIndex((d) => memes(d, VERS[sort]));
    const s0 = (depart[1] * this.l + depart[0]) * 4 + d0;
    cout[s0] = 0;
    ajouter(s0, 0, depart[0], depart[1]);
    for (let p = 0; p < files.length; p++)
      for (let i = 0; i < (files[p]?.length ?? 0); i++) {
        const s = files[p]![i]!;
        const [d, c] = [s % 4, (s - (s % 4)) / 4];
        const [x, y] = [c % this.l, Math.floor(c / this.l)];
        const ici = cout[s]!;
        if (ici + reste(x, y) !== p) continue;
        for (let k = 0; k < 4; k++) {
          if ((k + 2) % 4 === d || (s === s0 && k !== d)) continue;
          // Un coin sur un autre fil le toucherait.
          if (k !== d && this.la[c]! & (COUCHE | DEBOUT)) continue;
          const [nx, ny] = [x + DIRECTIONS[k]![0], y + DIRECTIONS[k]![1]];
          if (!this.dedans(nx, ny)) continue;
          const la = ny * this.l + nx;
          const fini = but.points.has(`${nx},${ny}`) && (entree < 0 || entree === k);
          const quoi = this.la[la]!;
          if (!fini && (quoi & MUR || quoi & (k % 2 ? COUCHE : DEBOUT))) continue;
          const v = ici + 1 + (k !== d ? 4 : 0) + (fini ? 0 : (quoi ? 5 : 0) + this.pres[la]! * 2);
          const suite = la * 4 + k;
          if (v >= cout[suite]!) continue;
          cout[suite] = v;
          venu[suite] = s;
          if (fini) {
            const points: PointLibre[] = [];
            for (let z = suite; z >= 0; z = venu[z]!) {
              const q = Math.floor(z / 4);
              points.push([q % this.l, Math.floor(q / this.l)]);
            }
            return { points: simplifier(points.reverse()), cout: v };
          }
          ajouter(suite, v, nx, ny);
        }
      }
    return null;
  }
}

/** Points d'un fil où l'on peut se brancher : pas là où un autre conducteur le croise. */
export function pointsDuFil(f: FeuilleLibre, w: FilLibre): string[] {
  const r = reseauDe([f]);
  const autres = f.fils.filter((v) => r.potentiels.get(v.id) !== r.potentiels.get(w.id));
  const bornes = f.elements.flatMap((e) => bornesDe(e)).map((b) => cle(b.point));
  return segments(w.points).flatMap(([a, b]) => {
    const [dx, dy] = [Math.sign(b[0] - a[0]), Math.sign(b[1] - a[1])];
    const points: string[] = [];
    for (let p = a; ; p = [p[0] + dx, p[1] + dy]) {
      if (!bornes.includes(cle(p)) && !autres.some((v) => surFil(p, v.points))) points.push(cle(p));
      if (memes(p, b)) return points;
    }
  });
}

export interface Trajet {
  borne: BornePosee;
  but: But;
  /** À quoi elle se relie : une borne ou un fil. */
  avec: string;
}

/** Un appareil déjà relié en partie garde ses autres bornes où elles étaient. */
function gardeLesSiennes(f: FeuilleLibre, g: FeuilleLibre, id: string): boolean {
  const nombre = (h: FeuilleLibre) => {
    const r = reseauDe([h]);
    return new Set(bornesDe(h.elements.find((e) => e.id === id)!).map((b) => r.potentiels.get(cleBorne(b.element, b.rang)))).size;
  };
  return nombre(f) === nombre(g);
}

/** Tous les fils ensemble : dans un ordre, puis dans l'autre ; le dessin le plus simple gagne. */
export function tirer(f: FeuilleLibre, id: string, trajets: readonly Trajet[], suite = false): FeuilleLibre | null {
  let mieux: { g: FeuilleLibre; cout: number } | null = null;
  for (const ordre of trajets.length > 1 ? [trajets, [...trajets].reverse()] : [trajets]) {
    const terrain = new Terrain(f);
    const fils: FilLibre[] = [];
    let cout = 0;
    for (const { borne, but } of ordre) {
      const c = terrain.chemin(borne.point, borne.cote, but);
      if (!c) break;
      terrain.poser(c.points);
      fils.push({ id: nouvelId(), points: c.points });
      cout += c.cout;
    }
    if (fils.length < ordre.length || (mieux && mieux.cout <= cout)) continue;
    const g = { ...f, fils: [...f.fils, ...fils] };
    const paires = trajets.map((t): [string, string] => [cleBorne(t.borne.element, t.borne.rang), t.avec]);
    if (juste(f, g, id, paires) && (!suite || gardeLesSiennes(f, g, id))) mieux = { g, cout };
  }
  return mieux?.g ?? null;
}

const loinDe = (x: number, y: number, p: PointLibre) => Math.hypot(p[0] * PAS - x, p[1] * PAS - y);
const distance = (x: number, y: number, w: FilLibre) =>
  Math.min(
    ...segments(w.points).map(([a, b]) =>
      Math.hypot(
        Math.max(Math.min(a[0], b[0]) * PAS - x, 0, x - Math.max(a[0], b[0]) * PAS),
        Math.max(Math.min(a[1], b[1]) * PAS - y, 0, y - Math.max(a[1], b[1]) * PAS),
      ),
    ),
  );

/** Un but pour cette borne de l'autre appareil : elle-même, ou la ligne qui y est déjà. */
export function butSur(f: FeuilleLibre, s: BornePosee): But | null {
  if (!branchee(f, s)) return { points: new Set([cle(s.point)]), cote: s.cote };
  const r = reseauDe([f]);
  const p = r.potentiels.get(cleBorne(s.element, s.rang));
  const points = f.fils.filter((w) => r.potentiels.get(w.id) === p).flatMap((w) => pointsDuFil(f, w));
  return points.length ? { points: new Set(points) } : null;
}

/** Un bloc choisi à la souris : ses bornes sans nom se prennent dans l'ordre, l'aperçu le montre. */
const roleMontre = (k: BornePosee, i: number, l: readonly BornePosee[]): ConducteurLibre | 'libre' | undefined =>
  attendu(k, l) ?? (k.element.type === 'bloc' && l.length > 1 ? (PHASES[i] ?? 'libre') : undefined);
const fixe = (c: ConducteurLibre | 'libre' | undefined): boolean => c === 'N' || c === 'PE';

/** Jusqu'à un autre appareil, chaque borne à celle du même nom. */
export function versAppareil(f: FeuilleLibre, e: ElementLibre, s: ElementLibre, x: number, y: number): FeuilleLibre | null {
  const [a, b] = [boiteDe(e), boiteDe(s)];
  const dessous = b.y + b.h / 2 > a.y + a.h / 2;
  const h = ouvert(s);
  const g = h === s || !libre(f, h) ? f : { ...f, elements: f.elements.map((k) => (k.id === s.id ? h : k)) };
  const cible = g === f ? s : h;
  // Bien au-dessus : le même dessin propre que quand tout se relie seul (lignes droites, barres sous un tableau).
  if (b.y + b.h <= a.y && enAttente(g, e) && peutAlimenter(cible, e)) {
    const libreEnBas = !bornesDe(cible).some((k) => k.cote === 'bas' && branchee(g, k));
    const net = s.type === 'tableau' ? surDesBarres(g, cible, e.id) : libreEnBas ? toutDroit(g, cible, e.id) : null;
    if (net) return net;
  }
  const cotes: Cote[] = dessous ? ['bas', 'haut', 'gauche', 'droite'] : ['haut', 'bas', 'gauche', 'droite'];
  for (const cote of cotes) {
    const miennes = bornesDe(e).filter((k) => k.cote === cote);
    if (!miennes.length || miennes.some((k) => branchee(g, k))) continue;
    if (miennes.length === 1) {
      // Une seule borne : à celle de l'autre qui est la plus proche de la souris.
      const [borne] = miennes;
      // Une prise de terre va à la borne de terre, une arrivée L1 à L1.
      const sien = conducteurDuNom(symboleLibre(e.type)?.conducteur?.(proprietesDe(e)));
      const elles = bornesDe(cible);
      const memeNom = elles.filter((k) => attendu(k, elles) === sien);
      const vers = [...(sien && memeNom.length ? memeNom : elles)].sort(
        (p, q) => Number(branchee(g, p)) - Number(branchee(g, q)) || loinDe(x, y, p.point) - loinDe(x, y, q.point),
      )[0];
      const but = vers && butSur(g, vers);
      const fait = vers && but && tirer(g, e.id, [{ borne: borne!, but, avec: cleBorne(cible, vers.rang) }]);
      if (fait) return fait;
      continue;
    }
    const siennes = bornesDe(cible).filter((k) => k.cote === oppose(cote));
    // Alimenter ce qui l'est déjà mélangerait deux arrivées.
    if (!siennes.length || (cote === 'bas' && siennes.some((k) => branchee(g, k)))) continue;
    const [mr, sr] = [miennes, siennes].map((l) => l.map(roleMontre));
    const telle = accepteArrivee(e, cible);
    const nommes = !telle && [...mr!, ...sr!].every((c) => c && c !== 'libre');
    if (!nommes && miennes.length !== siennes.length) continue;
    // Dans l'ordre seulement si rien ne le contredit : jamais un contact ou une borne sans nom sur un neutre ou une terre.
    if (
      !nommes &&
      !telle &&
      (bornesSeparees(e) !== bornesSeparees(cible) ||
        mr!.some((c, i) => c !== sr![i] && c !== 'libre' && sr![i] !== 'libre' && (fixe(c) || fixe(sr![i]))))
    )
      continue;
    const trajets: Trajet[] = [];
    let manque = false;
    miennes.forEach((borne, i) => {
      const k = nommes ? sr!.indexOf(mr![i]) : i;
      const but = k >= 0 ? butSur(g, siennes[k]!) : null;
      if (but) trajets.push({ borne, but, avec: cleBorne(cible, siennes[k]!.rang) });
      else if (mr![i] !== 'PE') manque = true;
    });
    const fait = !manque && trajets.length ? tirer(g, e.id, trajets) : null;
    if (fait) return fait;
  }
  return null;
}

/** Jusqu'aux lignes sous la souris : chaque borne à la sienne ; un appareil mono prend la phase qu'on montre. */
function versLignes(f: FeuilleLibre, e: ElementLibre, id: string, x: number, y: number): FeuilleLibre | null {
  const lu = conducteurLu(f, reseauDe([f]));
  const visee = f.fils.find((w) => w.id === id)!;
  const c = lu(visee);
  const b = boiteDe(e);
  const bornes = enMain(f, e, y > b.y + b.h);
  const sur = (borne: BornePosee, w: FilLibre): Trajet => ({ borne, but: { points: new Set(pointsDuFil(f, w)) }, avec: w.id });
  const roles = bornes.map((k, i, l) => {
    const r = roleMontre(k, i, l);
    return r === 'libre' ? undefined : r;
  });
  if (!bornes.length) return null;
  if (bornes.length === 1 || !roles.every(Boolean)) {
    // La borne la plus proche ; son neutre ou sa terre seulement sur la ligne du même nom.
    const pres = bornes
      .filter((_k, i) => bornes.length === 1 || !roles[i] || !c || roles[i] === c || !(fixe(roles[i]) || fixe(c)))
      .sort((p, q) => loinDe(x, y, p.point) - loinDe(x, y, q.point))[0];
    return pres ? tirer(f, e.id, [sur(pres, visee)]) : null;
  }
  const autour = f.fils.map((w) => ({ w, c: lu(w), d: distance(x, y, w) })).filter((k) => k.d <= 16 * PAS);
  autour.sort((p, q) => p.d - q.d);
  const une = roles.filter((k) => PHASES.includes(k)).length === 1;
  const barres = horizontaux(f).flatMap((l) => autour.filter((k) => k.w.id === l.id).map((k) => ({ id: l.id, c: k.c })));
  const phase = PHASES.includes(c) ? c : (phaseLaMoinsPrise(f, barres, e.id) ?? 'L1');
  const trajets: Trajet[] = [];
  for (const [i, borne] of bornes.entries()) {
    const voulu = une && PHASES.includes(roles[i]) ? phase : roles[i];
    const w = voulu === c ? visee : autour.find((k) => k.c === voulu)?.w;
    if (w) trajets.push(sur(borne, w));
    else if (voulu !== 'PE') return null;
  }
  return trajets.length ? tirer(f, e.id, trajets) : null;
}

export type Raccord = { vise: false } | { vise: true; element?: ElementLibre; feuille: FeuilleLibre | null };

/** Ce que donne un clic ici (mm) avec les fils de cet appareil en main ; `feuille` vide : rien ne peut passer. */
export function raccorder(f: FeuilleLibre, id: string, x: number, y: number, tolerance: number): Raccord {
  const e = f.elements.find((k) => k.id === id);
  const quoi = e && sousLePoint({ ...f, elements: f.elements.filter((k) => k.id !== id) }, x, y, tolerance);
  if (!e || !quoi || quoi.genre === 'note') return { vise: false };
  if (quoi.genre === 'fil') return { vise: true, feuille: versLignes(f, e, quoi.id, x, y) };
  const s = f.elements.find((k) => k.id === quoi.id)!;
  // Une prise, une lampe, un moteur sur un disjoncteur : toutes ses bornes, la terre à la ligne de terre.
  const tout = estRecepteur(e) && peutRecevoir(f, s, e) ? brancher(f, s, e.id) : null;
  return { vise: true, element: s, feuille: tout?.feuille ?? versAppareil(f, e, s, x, y) };
}
