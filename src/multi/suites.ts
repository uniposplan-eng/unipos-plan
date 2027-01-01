// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Multifilaire libre : suivre un fil d'une feuille à l'autre (demande du 28/12/2026). Une barre ou un renvoi qui porte
// le même nom ailleurs dit d'où il vient (« depuis 2.9 ») et où il continue (« vers 4.0 ») : feuille et colonne. Rien
// n'est enregistré : une feuille déplacée ou effacée, et tout se récrit seul.

import type { ConducteurLibre, ElementLibre, FeuilleLibre, MultiLibre, PointLibre } from '../modele/types';
import { proprietesDe, symboleLibre } from './catalogue';
import { conducteurDuNom } from './catalogue-base';
import { memes, segments, surFil } from './grille';
import { placeDe, repereDe } from './reperes';
import { bornesDe, cleBorne, reseauDe, type Reseau } from './reseau';

/** Le même fil, à un endroit du dossier. */
export interface Endroit {
  element: ElementLibre;
  feuille: FeuilleLibre;
  /** « 2.0 » : là où il commence sur cette feuille. */
  debut: string;
  /** « 2.9 » : là où il finit ; pareil pour un renvoi. */
  fin: string;
  /** Bout libre de la barre, à droite : c'est là que « vers » s'écrit. */
  bout?: PointLibre;
}
export interface Suite extends Endroit {
  nom: string;
  avant?: Endroit;
  apres?: Endroit;
  /** Protection d'où part ce fil, dessinée sur une autre feuille. */
  derriere?: { element: ElementLibre; feuille: FeuilleLibre; repere: string };
  /** Tous les endroits de ce fil, dans l'ordre des feuilles. */
  tous: readonly Endroit[];
}

/** Bout libre d'une barre qui part vers la droite ; rien si elle finit sur un appareil ou tourne. */
function boutDeBarre(f: FeuilleLibre, e: ElementLibre): PointLibre | undefined {
  if (e.type !== 'potentiel' || e.rot || e.miroir) return undefined;
  const debut: PointLibre = [e.x, e.y];
  let bout = debut;
  for (let encore = true; encore;) {
    encore = false;
    for (const w of f.fils)
      for (const [a, b] of segments(w.points)) {
        const [g, d] = a[0] < b[0] ? [a, b] : [b, a];
        if (g[1] !== e.y || d[1] !== e.y || g[0] > bout[0] || d[0] <= bout[0]) continue;
        bout = d;
        encore = true;
      }
  }
  if (memes(bout, debut)) return undefined;
  const pris =
    f.elements.some((x) => bornesDe(x).some((b) => memes(b.point, bout))) ||
    f.fils.filter((w) => surFil(bout, w.points)).length > 1 ||
    !f.fils.some((w) => memes(w.points[0]!, bout) || memes(w.points.at(-1)!, bout));
  return pris ? undefined : bout;
}

const reseaux = new WeakMap<readonly FeuilleLibre[], Reseau>();
/** Le réseau de tout le dossier, calculé une seule fois tant que rien ne bouge. */
export function reseauDuDossier(m: MultiLibre): Reseau {
  let r = reseaux.get(m.feuilles);
  if (!r) reseaux.set(m.feuilles, (r = reseauDe(m.feuilles)));
  return r;
}

export const nomDuFil = (e: ElementLibre): string => {
  if (e.type !== 'potentiel' && e.type !== 'renvoi') return '';
  return symboleLibre(e.type)!.conducteur!(proprietesDe(e)).trim();
};

const vues = new WeakMap<readonly FeuilleLibre[], ReadonlyMap<string, Suite>>();

/** Les fils nommés du dossier, par identifiant de leur arrivée ou de leur renvoi. */
export function suitesDe(m: MultiLibre): ReadonlyMap<string, Suite> {
  const deja = vues.get(m.feuilles);
  if (deja) return deja;
  const parNom = new Map<string, Endroit[]>();
  for (const feuille of m.feuilles)
    for (const element of [...feuille.elements].sort((a, b) => a.x - b.x || a.y - b.y)) {
      const nom = nomDuFil(element);
      if (!nom) continue;
      const debut = placeDe(m, feuille, element);
      const bout = boutDeBarre(feuille, element);
      const fin = bout ? placeDe(m, feuille, { ...element, x: bout[0] }) : debut;
      parNom.set(nom, [...(parNom.get(nom) ?? []), { element, feuille, debut, fin, ...(bout ? { bout } : {}) }]);
    }
  const r = new Map<string, Suite>();
  for (const [nom, tous] of parNom) {
    const derriere = tous.length > 1 && conducteurDuNom(nom) !== 'PE' ? protection(m, tous) : undefined;
    tous.forEach((la, i) => {
      const [avant, apres] = [tous[i - 1], tous[i + 1]];
      r.set(la.element.id, {
        ...la,
        nom,
        ...(avant ? { avant } : {}),
        ...(apres ? { apres } : {}),
        ...(derriere && derriere.feuille !== la.feuille ? { derriere } : {}),
        tous,
      });
    });
  }
  vues.set(m.feuilles, r);
  return r;
}

/** La protection dont une borne du bas donne ce fil : « L1 vient de Q1 ». */
function protection(m: MultiLibre, tous: readonly Endroit[]): Suite['derriere'] {
  const r = reseauDuDossier(m);
  const p = r.potentiels.get(cleBorne(tous[0]!.element, 0));
  for (const feuille of new Set(tous.map((x) => x.feuille)))
    for (const element of feuille.elements) {
      if (symboleLibre(element.type)?.groupe !== 'Protection et coupure' || element.maitre || element.type === 'parafoudre') continue;
      if (!bornesDe(element).some((b) => b.cote === 'bas' && r.potentiels.get(cleBorne(element, b.rang)) === p)) continue;
      const repere = repereDe(m, element);
      if (repere) return { element, feuille, repere };
    }
  return undefined;
}

/** Une famille de barres : « » pour L1 L2 L3 N, « 1 » pour 1L1 1L2 1L3 1N. */
const DECOUPE = /^(\d*)(L[123]|N)$/;
export function familleDuNom(nom: string): { prefixe: string; conducteur: ConducteurLibre } | null {
  const x = DECOUPE.exec(nom);
  return x ? { prefixe: x[1]!, conducteur: x[2] as ConducteurLibre } : null;
}

export interface FamilleDeBarres {
  prefixe: string;
  noms: string[];
  /** « Q2 » : la protection d'où partent ces barres, quand elle est dessinée. */
  derriere?: string;
}
/** Les barres du dossier, par famille, dans l'ordre. */
export function famillesDeBarres(m: MultiLibre): FamilleDeBarres[] {
  const r = new Map<string, FamilleDeBarres>();
  for (const s of suitesDe(m).values()) {
    const x = familleDuNom(s.nom);
    if (!x) continue;
    const la = r.get(x.prefixe) ?? { prefixe: x.prefixe, noms: [] };
    if (!la.noms.includes(s.nom)) la.noms.push(s.nom);
    const q = protection(m, s.tous);
    if (q) la.derriere ??= q.repere;
    r.set(x.prefixe, la);
  }
  return [...r.values()].sort((a, b) => Number(a.prefixe) - Number(b.prefixe));
}

/** Les barres où cette feuille prend son courant ; rien si elle n'en a pas, ou si elles sont mélangées. */
export function barresPrises(f: FeuilleLibre): { prefixe: string; noms: string[]; mono: boolean } | null {
  const la = f.elements.flatMap((e) => (e.type === 'potentiel' ? (familleDuNom(nomDuFil(e)) ?? []) : []));
  if (!la.length || la.some((x) => x.prefixe !== la[0]!.prefixe)) return null;
  const conducteurs = [...new Set(la.map((x) => x.conducteur))];
  return {
    prefixe: la[0]!.prefixe,
    noms: conducteurs.map((c) => la[0]!.prefixe + c),
    mono: conducteurs.filter((c) => c !== 'N').length === 1,
  };
}

export interface Prise {
  prefixe: string;
  /** Phase d'un circuit mono ; rien : toutes ses phases. */
  phase?: ConducteurLibre;
  noms: string[];
  derriere?: string;
}
/** Les barres du dossier qui ont tout ce que cette feuille prend. */
export function prisesPossibles(m: MultiLibre, f: FeuilleLibre): Prise[] {
  const ici = barresPrises(f);
  if (!ici) return [];
  const siens = ici.noms.map((x) => familleDuNom(x)!.conducteur);
  return famillesDeBarres(m).flatMap(({ prefixe, noms, derriere }) => {
    const plus = derriere ? { derriere } : {};
    if (!ici.mono) return siens.every((c) => noms.includes(prefixe + c)) ? [{ prefixe, noms: siens.map((c) => prefixe + c), ...plus }] : [];
    return (['L1', 'L2', 'L3'] as const).flatMap((phase) => {
      const voulus = siens.map((c) => prefixe + (c === 'N' ? c : phase));
      return voulus.every((x) => noms.includes(x)) ? [{ prefixe, phase, noms: voulus, ...plus }] : [];
    });
  });
}

/** Toutes les arrivées de cette feuille prises sur d'autres barres (L1 devient 1L1, ou 1L2). */
export function prendreSur(f: FeuilleLibre, { prefixe, phase }: Pick<Prise, 'prefixe' | 'phase'>): FeuilleLibre {
  return {
    ...f,
    elements: f.elements.map((e) => {
      const x = e.type === 'potentiel' ? familleDuNom(nomDuFil(e)) : null;
      return x ? { ...e, p: { ...e.p, nom: prefixe + (x.conducteur === 'N' ? 'N' : (phase ?? x.conducteur)) } } : e;
    }),
  };
}

/**
 * Un sommaire : chaque texte qui est le titre d'une autre feuille y mène, et le numéro écrit sur la même ligne aussi.
 * Par identifiant de note, la feuille où aller ; deux feuilles du même titre se prennent dans l'ordre.
 */
export function titresCites(m: MultiLibre, f: FeuilleLibre): ReadonlyMap<string, string> {
  const r = new Map<string, string>();
  const textes = f.notes.filter((n) => n.genre === 'texte');
  const vus = new Map<string, number>();
  for (const n of textes) {
    const titre = (n.texte ?? '').trim();
    if (!titre) continue;
    const k = vus.get(titre) ?? 0;
    const la = m.feuilles.filter((x) => x.id !== f.id && x.titre.trim() === titre)[k];
    if (!la) continue;
    vus.set(titre, k + 1);
    r.set(n.id, la.id);
    const numero = textes.find((x) => x.y === n.y && (x.texte ?? '').trim() === String(m.feuilles.indexOf(la) + 1));
    if (numero) r.set(numero.id, la.id);
  }
  return r;
}
