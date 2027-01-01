// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Multifilaire libre : un montage tout fait se pose avec ses appareils au milieu des dix colonnes de la feuille, pour
// que « Q1, colonne 1 » se lise d'un coup d'œil. Seules les distances de gauche à droite s'écartent : l'ordre des fils,
// leurs croisements et tout ce qui est relié restent les mêmes.

import type { ElementLibre } from '../modele/types';
import { boiteDe } from './catalogue';
import { PAS } from './grille';
import type { Contenu } from './montage-dessin';
import { bornesDe } from './reseau';

/** Pas les flèches des fils ni les petites bornes : seulement ce qui a une place à annoncer. */
const SANS_PLACE = /^(potentiel|renvoi|terre|connexion)$/;
/** En tête d'un circuit : c'est d'eux qu'on parle d'abord. */
const TETE = /disjoncteur|differentiel|sectionneur|fusible|compteur/;

/** Place gardée entre le dernier appareil et le bout des barres, avec sa flèche (pas). */
const APRES = 4;

/** Milieu de l'appareil (mm). */
export const milieuDe = (e: ElementLibre): number => {
  const b = boiteDe(e);
  // Les terres dessinées à droite d'une cabine ne déplacent pas le milieu de son transformateur.
  if (e.type === 'cabine-ht') {
    const xs = bornesDe(e).map((k) => k.point[0] * PAS);
    return (Math.min(...xs) + Math.max(...xs)) / 2;
  }
  return b.x + b.l / 2;
};

/** De combien ce point (mm) est loin du milieu de sa colonne ; `l` : largeur de la feuille. */
export function ecartColonne(x: number, l: number): number {
  const c = l / 10;
  return Math.abs(x - (Math.max(0, Math.min(9, Math.floor(x / c))) + 0.5) * c);
}

export function auMilieuDesColonnes(c: Contenu, l: number, fin: number): Contenu {
  const places = c.elements.map((e) => bornesDe(e).map((b) => b.point[0]));
  const xs = [...new Set([...c.elements.map((e) => e.x), ...places.flat(), ...c.fils.flatMap((w) => w.points.map((p) => p[0]))])].sort(
    (a, b) => a - b,
  );
  if (xs.length < 2) return c;
  const max = Math.max(fin, xs.at(-1)!);
  // Le bout droit des barres reste où il est ; juste avant lui, il y a de la place à prendre.
  const bout = xs.at(-1) === fin;
  // Entre deux bornes d'un même appareil, rien ne bouge.
  const fixe = xs.map(() => false);
  c.elements.forEach((e, i) => {
    const [a, b] = [Math.min(e.x, ...places[i]!), Math.max(e.x, ...places[i]!)];
    xs.forEach((x, k) => {
      if (x > a && x <= b) fixe[k] = true;
    });
  });
  // Ce que coûte chaque place : loin du milieu de sa colonne, compté à la première borne de l'appareil.
  const cout = xs.map(() => new Map<number, number>());
  const la = xs.map((): { milieu: number; poids: number }[] => []);
  c.elements.forEach((e, i) => {
    if (SANS_PLACE.test(e.type)) return;
    const k = xs.indexOf(Math.min(e.x, ...places[i]!));
    la[k]!.push({ milieu: milieuDe(e) - xs[k]! * PAS, poids: TETE.test(e.type) ? 4 : 1 });
  });
  const prix = (k: number, x: number): number => {
    const deja = cout[k]!.get(x);
    if (deja !== undefined) return deja;
    const p = la[k]!.reduce((s, m) => s + m.poids * Math.max(0, ecartColonne(x * PAS + m.milieu, l) - PAS / 2) ** 2, 0);
    cout[k]!.set(x, p);
    return p;
  };
  // Le meilleur, de gauche à droite : `mieux[x]` = coût le plus bas quand ce point est en x.
  let avant = new Map([[xs[0]!, prix(0, xs[0]!)]]);
  const venu: Map<number, number>[] = [new Map()];
  for (let k = 1; k < xs.length; k++) {
    const ecart = xs[k]! - xs[k - 1]!;
    const ici = new Map<number, number>();
    const de = new Map<number, number>();
    const dernier = bout && k === xs.length - 1;
    const min = dernier ? Math.min(ecart, APRES) : ecart;
    // Ce qu'il faut encore à droite de ce point.
    const reste = bout ? (dernier ? 0 : xs.at(-2)! - xs[k]! + Math.min(xs.at(-1)! - xs.at(-2)!, APRES)) : xs.at(-1)! - xs[k]!;
    for (const [x, p] of avant)
      for (let y = dernier ? max : x + min; y <= (fixe[k] ? x + ecart : max - reste); y++) {
        // Un tout petit prix par pas : à qualité égale, le montage reste serré.
        const total = p + prix(k, y) + 0.02 * Math.max(0, y - x - ecart);
        if (total < (ici.get(y) ?? Infinity) - 1e-9) {
          ici.set(y, total);
          de.set(y, x);
        }
      }
    avant = ici;
    venu.push(de);
  }
  let x = [...avant].reduce((a, b) => (b[1] < a[1] ? b : a))[0];
  const vers = new Map<number, number>();
  for (let k = xs.length - 1; k >= 0; k--) {
    vers.set(xs[k]!, x);
    x = venu[k]!.get(x) ?? x;
  }
  // Les notes suivent le point qui est juste à leur gauche.
  const mm = (v: number): number => {
    const k = Math.max(
      0,
      xs.findLastIndex((p) => p * PAS <= v),
    );
    return Math.round((v + (vers.get(xs[k]!)! - xs[k]!) * PAS) * 10) / 10;
  };
  return {
    elements: c.elements.map((e) => ({ ...e, x: vers.get(e.x)! })),
    fils: c.fils.map((w) => ({ ...w, points: w.points.map((p) => [vers.get(p[0])!, p[1]] as const) })) as Contenu['fils'],
    notes: c.notes.map((n) =>
      n.genre === 'texte' ? { ...n, x: mm(n.x) } : { ...n, x: mm(n.x), dx: Math.round((mm(n.x + (n.dx ?? 0)) - mm(n.x)) * 10) / 10 },
    ),
  };
}
