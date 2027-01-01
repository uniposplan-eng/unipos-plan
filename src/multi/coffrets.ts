// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Multifilaire libre : le coffret de chaque tableau, dessiné autour de ses appareils (demande du 28/12/2026 : un appareil
// n'est jamais seul dans le vide). Rien n'est gardé dans le dossier : le cadre se déduit de ce qui est relié sous le
// tableau. Lampes, prises et autres tableaux restent dehors. Une cabine haute tension entoure aussi son tableau général.

import type { ElementLibre, FeuilleLibre } from '../modele/types';
import { boiteDe, proprietesDe, symboleLibre } from './catalogue';
import { PAS, segments } from './grille';
import { bornesDe, cleBorne, reseauDe } from './reseau';

export interface Boite {
  x: number;
  y: number;
  l: number;
  h: number;
}
export interface Coffret {
  genre: 'coffret' | 'cabine';
  /** Le tableau ou la cabine dont c'est le cadre. */
  id: string;
  /** Coins, en tournant (mm). */
  contour: [number, number][];
  /** Appareils dont le câble sort du coffret, et la hauteur (mm) où il en sort. */
  sorties: Map<string, number>;
}

const DEDANS = new Set(
  // pas-traduire
  'Protection et coupure|Commande|Contacts|Électronique et automates|Mesure|Bornes|Composants|Modules de tableau'.split('|'),
);
/** Vont dans une armoire comme les autres, malgré leur groupe. */
const AUSSI = new Set(['compteur-energie', 'transformateur-tri', 'inverseur-source']);
export const vaDedans = (e: ElementLibre): boolean => DEDANS.has(symboleLibre(e.type)?.groupe ?? '') || AUSSI.has(e.type);
/** Des signes sur un fil : ni dedans, ni dehors. */
const SIGNES = new Set(['terre', 'renvoi', 'potentiel']);

const MARGE = 2;
const LETTRE = 0.58;

/** Bord gauche d'un appareil, son repère et ses caractéristiques compris. */
export type Gauche = (e: ElementLibre) => number;

const seCouvrent = (a: Boite, b: Boite) => a.x < b.x + b.l && b.x < a.x + a.l && a.y < b.y + b.h && b.y < a.y + a.h;

/** Le bas du cadre remonte là où quelque chose qui n'en est pas passerait dedans ; rien si ça couperait un appareil. */
function contourSans(cadre: Boite, dedans: readonly Boite[], dehors: readonly Boite[]): [number, number][] | null {
  const [x2, bas] = [cadre.x + cadre.l, cadre.y + cadre.h];
  const genants = dehors.map((b) => ({ x: b.x - 1, y: b.y - 0.5, l: b.l + 2, h: b.h + 1 })).filter((b) => seCouvrent(b, cadre));
  if (!genants.length)
    return [
      [cadre.x, cadre.y],
      [x2, cadre.y],
      [x2, bas],
      [cadre.x, bas],
    ];
  const coupes = [...new Set([cadre.x, x2, ...genants.flatMap((b) => [b.x, b.x + b.l])])]
    .filter((x) => x >= cadre.x && x <= x2)
    .sort((a, b) => a - b);
  const marches: { x1: number; x2: number; y: number }[] = [];
  for (const [i, x1] of coupes.slice(0, -1).entries()) {
    const fin = coupes[i + 1]!;
    const la = (b: Boite) => b.x < fin - 0.01 && b.x + b.l > x1 + 0.01;
    const hauts = genants.filter(la).map((b) => b.y);
    const utile = Math.max(cadre.y + 4, ...dedans.filter(la).map((b) => b.y + b.h + 0.5));
    const y = hauts.length ? Math.min(utile + MARGE - 0.5, ...hauts) : bas;
    if (y < utile) return null;
    const avant = marches.at(-1);
    if (avant && Math.abs(avant.y - y) < 0.01) avant.x2 = fin;
    else marches.push({ x1, x2: fin, y });
  }
  return [
    [cadre.x, cadre.y],
    [x2, cadre.y],
    ...marches.reverse().flatMap((k): [number, number][] => [
      [k.x2, k.y],
      [k.x1, k.y],
    ]),
  ];
}

/** Hauteur du bas du cadre, là (mm). */
const basEn = (contour: readonly [number, number][], x: number): number => {
  for (let i = 2; i + 1 < contour.length; i += 2) if (x <= contour[i]![0] && x >= contour[i + 1]![0]) return contour[i]![1];
  return Math.max(...contour.map((p) => p[1]));
};

const autour = (boites: readonly Boite[], marge: number): Boite => {
  const x = Math.min(...boites.map((b) => b.x)) - marge;
  const y = Math.min(...boites.map((b) => b.y)) - marge;
  return {
    x,
    y,
    l: Math.max(...boites.map((b) => b.x + b.l)) + marge - x,
    h: Math.max(...boites.map((b) => b.y + b.h)) + marge - y,
  };
};

function calculer(f: FeuilleLibre, gauche: Gauche): Coffret[] {
  const tableaux = f.elements.filter((e) => e.type === 'tableau' && !e.rot && !e.miroir);
  const ouverts = tableaux.filter((e) => proprietesDe(e).departs === true);
  const cabines = f.elements.filter((e) => e.type === 'cabine-ht' && !e.rot && !e.miroir);
  if (!ouverts.length && !cabines.length) return [];
  const r = reseauDe([f]);
  const potentiel = (e: ElementLibre, rang: number) => r.potentiels.get(cleBorne(e, rang));
  const large = (e: ElementLibre): Boite => {
    const [b, g] = [boiteDe(e), gauche(e)];
    return { ...b, x: Math.min(b.x, g), l: b.x + b.l - Math.min(b.x, g) };
  };
  const touches = new Map<string, ElementLibre[]>();
  for (const e of f.elements)
    for (const b of bornesDe(e)) {
      const p = potentiel(e, b.rang);
      if (p) touches.set(p, [...(touches.get(p) ?? []), e]);
    }
  const renvois = new Set(f.elements.filter((e) => e.type === 'renvoi').map((e) => `${e.x},${e.y}`));
  const pris = new Set<string>();
  const coffrets: Coffret[] = [];
  for (const h of ouverts.sort((a, b) => a.y - b.y)) {
    const b = boiteDe(h);
    const departs = bornesDe(h).filter((x) => x.cote === 'bas');
    const terre = departs.find((x) => x.nom === 'PE');
    const vus = new Set<string>();
    const membres: ElementLibre[] = [];
    const file = departs.filter((x) => x !== terre).map((x) => potentiel(h, x.rang));
    for (let p = file.shift(); p !== undefined || file.length; p = file.shift()) {
      if (!p || vus.has(p)) continue;
      vus.add(p);
      for (const e of touches.get(p) ?? []) {
        if (pris.has(e.id) || membres.includes(e) || !vaDedans(e) || boiteDe(e).y < b.y) continue;
        membres.push(e);
        const siens = bornesDe(e);
        file.push(...siens.filter((x) => x.nom !== 'PE').map((x) => potentiel(e, x.rang)));
      }
    }
    if (!membres.length) continue;
    const boites = membres.map(large);
    const dernier = Math.max(...membres.map((e) => boiteDe(e).y));
    const pe = terre && potentiel(h, terre.rang);
    // Plus bas que le dernier appareil : une barre qui attend encore ses départs, jamais le fil d'un récepteur.
    const attend = (p: string) => (touches.get(p) ?? []).every((e) => e === h || membres.includes(e) || SIGNES.has(e.type));
    const barres = f.fils
      .flatMap((w) => {
        const p = r.potentiels.get(w.id) ?? '';
        return vus.has(p) || p === pe ? segments(w.points).map((s) => ({ s, bas: attend(p) ? Infinity : dernier })) : [];
      })
      .filter(({ s: [p, q], bas }) => p[1] === q[1] && p[1] * PAS > b.y && p[1] * PAS < bas)
      .map(({ s }) => s)
      .map(([p, q]): Boite => ({ x: Math.min(p[0], q[0]) * PAS, y: p[1] * PAS, l: Math.abs(p[0] - q[0]) * PAS, h: 0 }))
      // Une barre qui continue sur une autre feuille : sa flèche sort du coffret.
      .map((k) => (renvois.has(`${(k.x + k.l) / PAS},${k.y / PAS}`) ? { ...k, l: k.l - MARGE } : k));
    // Le haut du coffret : le haut de la boîte du tableau, sous le bout de ses bornes.
    // Le nom et les caractéristiques, écrits dans le coin, s'arrêtent avant le premier fil.
    const { titre = '', texte = '' } = proprietesDe(h);
    const ecrits = [
      String(titre).length * 2.2,
      ...String(texte)
        .split('\n')
        .map((l) => l.length * 1.8),
    ];
    const fil = Math.min(...bornesDe(h).map((x) => x.point[0])) * PAS;
    const place = { x: fil - Math.max(...ecrits) * LETTRE - 0.5, y: b.y + 2, l: 0, h: 0 };
    const dedans = [{ ...b, y: b.y + 2, h: b.h - 2 }, place, ...boites, ...barres];
    const cadre = autour(dedans, MARGE);
    const dehors = f.elements.filter((e) => e !== h && !membres.includes(e) && !SIGNES.has(e.type)).map(boiteDe);
    const contour = contourSans({ ...cadre, y: b.y + 2, h: cadre.y + cadre.h - b.y - 2 }, dedans, dehors);
    if (!contour) continue;
    for (const e of membres) pris.add(e.id);
    const sorties = new Map<string, number>();
    for (const e of membres) {
      const bas = bornesDe(e).filter((x) => x.cote === 'bas' && x.nom !== 'PE' && x.nom !== 'N');
      const suite = bas.some((x) => (touches.get(potentiel(e, x.rang) ?? '') ?? []).some((k) => k !== e && membres.includes(k)));
      if (bas.length && !suite) sorties.set(e.id, basEn(contour, boiteDe(e).x));
    }
    coffrets.push({ genre: 'coffret', id: h.id, contour, sorties });
  }
  for (const c of cabines) {
    const sort = new Set(
      bornesDe(c)
        .filter((x) => x.nom !== 'PE' && x.nom !== 'N')
        .map((x) => potentiel(c, x.rang)),
    );
    const h = tableaux.find(
      (e) => proprietesDe(e).horsCabine !== true && bornesDe(e).some((x) => x.cote === 'haut' && sort.has(potentiel(e, x.rang))),
    );
    if (!h) continue;
    const sien = coffrets.find((k) => k.id === h.id);
    const b = boiteDe(c);
    const xs = sien?.contour.map((p) => p[0]) ?? [];
    const ys = sien?.contour.map((p) => p[1]) ?? [];
    const tableau: Boite = sien
      ? { x: Math.min(...xs), y: Math.min(...ys), l: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) }
      : large(h);
    const dedans = [large(c), tableau];
    const cadre = autour(dedans, MARGE);
    // Ce qui est dans le coffret, ou à la fois au-dessus de son bas et relié à lui, est dans la cabine ; le reste, dehors.
    const dehors = f.elements.filter((e) => e !== c && e !== h && !SIGNES.has(e.type) && !seCouvrent(boiteDe(e), tableau)).map(boiteDe);
    const contour = contourSans({ ...cadre, y: b.y, h: cadre.y + cadre.h - b.y }, dedans, dehors);
    if (!contour) continue;
    coffrets.push({ genre: 'cabine', id: c.id, contour, sorties: new Map() });
    // Le câble d'un départ sort aussi de la cabine.
    for (const id of sien?.sorties.keys() ?? []) sien!.sorties.set(id, basEn(contour, boiteDe(f.elements.find((e) => e.id === id)!).x));
  }
  return coffrets;
}

/** Ce tableau est le premier après la cabine : lui seul peut être dedans, ou « Hors de la cabine ». */
export function apresLaCabine(f: FeuilleLibre, e: ElementLibre): boolean {
  if (e.type !== 'tableau') return false;
  const cabines = f.elements.filter((x) => x.type === 'cabine-ht');
  if (!cabines.length) return false;
  const p = reseauDe([f]).potentiels;
  const phases = (x: ElementLibre, cote: string) =>
    bornesDe(x)
      .filter((b) => b.cote === cote && b.nom !== 'PE' && b.nom !== 'N')
      .map((b) => p.get(cleBorne(x, b.rang)));
  const sort = new Set(cabines.flatMap((c) => phases(c, 'bas')));
  return phases(e, 'haut').some((k) => k !== undefined && sort.has(k));
}

const connus = new WeakMap<FeuilleLibre, Coffret[]>();
/** Les coffrets d'une feuille, le plus grand d'abord. */
export function coffretsDe(f: FeuilleLibre, gauche: Gauche): Coffret[] {
  let la = connus.get(f);
  if (!la) connus.set(f, (la = calculer(f, gauche)));
  return la;
}

/** Bord gauche d'un appareil avec ses textes : le repère en 2,4 mm, le reste en 1,8. */
export const gaucheAvecTextes = (e: ElementLibre, repere: string, lignes: readonly string[]): number => {
  const l = Math.max(repere.length * 2.4, ...lignes.map((s) => s.length * 1.8)) * LETTRE;
  return boiteDe(e).x - (l ? l + 1 : 0);
};
