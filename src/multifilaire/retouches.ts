// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Multifilaire modifié à la main. Le dessin reste tiré de l'unifilaire ; ce que l'électricien change est
// gardé à part, accroché à l'élément (jamais à une page ni à une position), et remis à chaque dessin :
//  - un appareil glisse sur son fil, un départ s'écarte sur ses barres, un départ commence une feuille ;
//  - une inscription se déplace, se réécrit ou se cache ;
//  - des notes (texte, trait, cadre) s'ajoutent.
// Un texte réécrit ou caché ne vaut que pour l'inscription d'origine : si l'unifilaire change, le nouveau
// texte revient. Aucun appareil, fil ou borne ne se cache : le multifilaire ne peut pas contredire l'unifilaire.

import type { AjoutMultifilaire, DocumentUnipos, ReglagesMultifilaire, RetouchesMultifilaire, TexteRetouche } from '../modele/types';

/** Clé d'une inscription : l'élément qui la porte et son texte sans ses chiffres (« bobine en 6.1 » reste la même en 7.2). */
export const cleTexte = (contexte: string, texte: string): string => `${contexte}|${texte.replace(/\d+([.,]\d+)*/g, '#').slice(0, 60)}`;

/** Aucune retouche : objet partagé, jamais modifié. */
const AUCUNE: RetouchesMultifilaire = {};
export const retouchesDe = (doc: DocumentUnipos): RetouchesMultifilaire => doc.multifilaire?.retouches ?? AUCUNE;

// ----- Lecture d'un fichier : rien que des valeurs possibles -----

const MAX = 5000;
const LONG = 300;
/** Plus grand déplacement gardé (mm) : au-delà d'une feuille A3, la valeur n'a pas de sens. */
const LOIN = 500;

const objet = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
const nombre = (v: unknown): number | undefined =>
  typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= LOIN && v !== 0 ? v : undefined;
const chaine = (v: unknown): string | undefined => (typeof v === 'string' && v.length <= LONG ? v : undefined);
const entrees = (v: unknown): [string, unknown][] =>
  Object.entries(objet(v))
    .filter(([c]) => c.length <= LONG && c !== '__proto__')
    .slice(0, MAX);

function lireAjout(v: unknown): AjoutMultifilaire | null {
  const o = objet(v);
  const [id, ancre] = [chaine(o.id), chaine(o.ancre)];
  const place = (k: unknown) => (typeof k === 'number' && Number.isFinite(k) && Math.abs(k) <= LOIN ? k : null);
  const [x, y] = [place(o.x), place(o.y)];
  if (!id || !ancre || x === null || y === null) return null;
  const commun = { id, ancre, x, y, ...(o.bas === true ? { bas: true as const } : {}) };
  if (o.genre === 'texte') {
    const texte = chaine(o.texte);
    return texte?.trim() ? { ...commun, genre: 'texte', texte, ...(o.gras === true ? { gras: true as const } : {}) } : null;
  }
  if (o.genre !== 'trait' && o.genre !== 'cadre') return null;
  const [dx, dy] = [place(o.dx), place(o.dy)];
  if (dx === null || dy === null || (!dx && !dy)) return null;
  return { ...commun, genre: o.genre, dx, dy, ...(o.tirets === true ? { tirets: true as const } : {}) };
}

/** Retouches lues d'un fichier ; ce qui n'a pas de sens est laissé de côté. */
export function lireRetouches(v: unknown): RetouchesMultifilaire | undefined {
  const o = objet(v);
  const nombres = (x: unknown) => Object.fromEntries(entrees(x).flatMap(([c, k]) => (nombre(k) === undefined ? [] : [[c, nombre(k)!]])));
  const textes = Object.fromEntries(
    entrees(o.textes).flatMap(([c, k]) => {
      const e = objet(k);
      const [de, texte] = [chaine(e.de), chaine(e.t)];
      return [
        [c, { dx: nombre(e.dx), dy: nombre(e.dy), ...(de ? (e.cache === true ? { de, cache: true as const } : { de, t: texte }) : {}) }],
      ];
    }),
  );
  const ids = new Set<string>();
  return ranger({
    textes,
    appareils: nombres(o.appareils),
    ecarts: Object.fromEntries(Object.entries(nombres(o.ecarts)).filter(([, k]) => k > 0)),
    coupures: Array.isArray(o.coupures) ? [...new Set(o.coupures.flatMap((c) => chaine(c) ?? []))].slice(0, MAX) : [],
    ajouts: (Array.isArray(o.ajouts) ? o.ajouts.slice(0, MAX) : []).flatMap((a) => {
      const lu = lireAjout(a);
      if (!lu || ids.has(lu.id)) return [];
      ids.add(lu.id);
      return [lu];
    }),
  });
}

/** Sans rien de vide ; `undefined` : aucune retouche. */
function ranger(r: RetouchesMultifilaire): RetouchesMultifilaire | undefined {
  const sansVide = <T>(o: Record<string, T> | undefined, garder: (v: T) => boolean): Record<string, T> | undefined => {
    const l = Object.entries(o ?? {}).filter(([, v]) => garder(v));
    return l.length ? Object.fromEntries(l) : undefined;
  };
  const textes = sansVide(
    Object.fromEntries(
      Object.entries(r.textes ?? {}).map(([c, e]): [string, TexteRetouche] => [
        c,
        {
          ...(e.dx ? { dx: e.dx } : {}),
          ...(e.dy ? { dy: e.dy } : {}),
          ...(e.de && e.cache ? { de: e.de, cache: true } : e.de && e.t !== undefined && e.t !== e.de ? { de: e.de, t: e.t } : {}),
        },
      ]),
    ),
    (e) => Object.keys(e).length > 0,
  );
  const appareils = sansVide(r.appareils, (v) => v !== 0);
  const ecarts = sansVide(r.ecarts, (v) => v > 0);
  const range: RetouchesMultifilaire = {
    ...(textes ? { textes } : {}),
    ...(appareils ? { appareils } : {}),
    ...(ecarts ? { ecarts } : {}),
    ...(r.coupures?.length ? { coupures: r.coupures } : {}),
    ...(r.ajouts?.length ? { ajouts: r.ajouts } : {}),
  };
  return Object.keys(range).length ? range : undefined;
}

// ----- Modifications : chacune rend un nouveau document -----

/** Réglages du multifilaire ; rien n'est écrit dans le dossier quand il n'y a plus de réglage. */
export function avecReglages(d: DocumentUnipos, reglages: ReglagesMultifilaire): DocumentUnipos {
  const { multifilaire: _ancien, ...sans } = d;
  const utiles = Object.fromEntries(Object.entries(reglages).filter(([, v]) => v !== undefined)) as ReglagesMultifilaire;
  return Object.keys(utiles).length ? { ...sans, multifilaire: utiles } : _ancien ? sans : d;
}

export const avecRetouches = (d: DocumentUnipos, changer: (r: RetouchesMultifilaire) => RetouchesMultifilaire): DocumentUnipos =>
  avecReglages(d, { ...d.multifilaire, retouches: ranger(changer(retouchesDe(d))) });

const arrondi = (v: number): number => Math.round(v * 100) / 100;

export const deplacerAppareil = (d: DocumentUnipos, cle: string, dy: number): DocumentUnipos =>
  avecRetouches(d, (r) => ({ ...r, appareils: { ...r.appareils, [cle]: arrondi(dy) } }));

/** Place vide laissée devant un départ (mm) ; jamais moins que celle du dessin automatique. */
export const ecarterDepart = (d: DocumentUnipos, cle: string, ecart: number): DocumentUnipos =>
  avecRetouches(d, (r) => ({ ...r, ecarts: { ...r.ecarts, [cle]: arrondi(Math.max(0, ecart)) } }));

export const couperAvant = (d: DocumentUnipos, cle: string, couper: boolean): DocumentUnipos =>
  avecRetouches(d, (r) => ({ ...r, coupures: [...(r.coupures ?? []).filter((c) => c !== cle), ...(couper ? [cle] : [])] }));

/** Change une inscription ; `null` : comme le dessin automatique. */
export const retoucherTexte = (d: DocumentUnipos, cle: string, changer: Partial<TexteRetouche> | null): DocumentUnipos =>
  avecRetouches(d, (r) => {
    const { [cle]: avant, ...textes } = r.textes ?? {};
    if (!changer) return { ...r, textes };
    const apres = { ...avant, ...changer };
    return { ...r, textes: { ...textes, [cle]: { ...apres, dx: arrondi(apres.dx ?? 0), dy: arrondi(apres.dy ?? 0) } } };
  });

export const ajouter = (d: DocumentUnipos, a: AjoutMultifilaire): DocumentUnipos =>
  avecRetouches(d, (r) => ({ ...r, ajouts: [...(r.ajouts ?? []).filter((x) => x.id !== a.id), a] }));

export const retirerAjouts = (d: DocumentUnipos, ids: readonly string[]): DocumentUnipos =>
  avecRetouches(d, (r) => ({ ...r, ajouts: (r.ajouts ?? []).filter((a) => !ids.includes(a.id)) }));

export const sansRetouches = (d: DocumentUnipos): DocumentUnipos => avecRetouches(d, () => ({}));

export const nombreRetouches = (r: RetouchesMultifilaire): number =>
  Object.keys(r.textes ?? {}).length +
  Object.keys(r.appareils ?? {}).length +
  Object.keys(r.ecarts ?? {}).length +
  (r.coupures?.length ?? 0) +
  (r.ajouts?.length ?? 0);
