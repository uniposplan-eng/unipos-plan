// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Multifilaire libre, pendant l'essai : pourquoi cet appareil ne marche pas. On cherche, de ses bornes jusqu'à
// l'alimentation, le chemin où il y a le moins de contacts ouverts, et on dit lesquels : « KM1 attend S2 ».

import { t } from '../langues';
import type { ElementLibre } from '../modele/types';
import { dessinDe, proprietesDe, symboleLibre } from './catalogue';
import { donne, etiquette, passe, sortiesAutomate, tension, type Essai, type VueEssai } from './essai';
import { bornesDe, cleBorne } from './reseau';

interface Ouvert {
  e: ElementLibre;
  rang: number;
}
interface Chemin {
  prix: number;
  ouverts: readonly Ouvert[];
}

/** Ce qu'on doit faire coûte moins que ce qu'un relais doit faire tout seul ; son propre maintien, jamais. */
function prix(x: Essai, e: ElementLibre, pour: ElementLibre): number {
  if (e.maitre === pour.id) return 1000;
  if (!e.maitre) return 1;
  const g = symboleLibre(x.parId.get(e.maitre)?.type ?? '')?.groupe;
  return g === 'Protection et coupure' ? 1 : 3;
}

/** Depuis une borne : le meilleur chemin vers chaque conducteur de chaque source. */
function chemins(x: Essai, v: VueEssai, pour: ElementLibre, borne: number, sources: ReadonlyMap<string, string[]>): Map<string, Chemin> {
  const noeud = (e: ElementLibre, i: number) => x.reseau.potentiels.get(cleBorne(e, i))!;
  const liens = new Map<string, { vers: string; prix: number; ouvert?: Ouvert }[]>();
  const lier = (a: string, b: string, p: number, ouvert?: Ouvert) => {
    liens.set(a, [...(liens.get(a) ?? []), { vers: b, prix: p, ouvert }]);
    liens.set(b, [...(liens.get(b) ?? []), { vers: a, prix: p, ouvert }]);
  };
  for (const e of x.elements)
    (dessinDe(e)?.passages ?? []).forEach((q, rang) =>
      passe(x, v.etat, e, rang) ? lier(noeud(e, q.a), noeud(e, q.b), 0) : lier(noeud(e, q.a), noeud(e, q.b), prix(x, e, pour), { e, rang }),
    );
  for (const e of x.elements) {
    const s = sortiesAutomate(e);
    s?.vers.forEach((i, k) => {
      const la = v.etat.positions.get(e.id) === k + 1;
      lier(noeud(e, s.de), noeud(e, i), la ? 0 : 1, la ? undefined : { e, rang: k });
    });
  }
  const vus = new Map<string, Chemin>([[noeud(pour, borne), { prix: 0, ouverts: [] }]]);
  const faits = new Set<string>();
  const r = new Map<string, Chemin>();
  for (;;) {
    let ici: string | undefined;
    for (const [k, c] of vus) if (!faits.has(k) && (ici === undefined || c.prix < vus.get(ici)!.prix)) ici = k;
    if (ici === undefined) return r;
    faits.add(ici);
    const c = vus.get(ici)!;
    const la = sources.get(ici);
    // Une alimentation arrête la recherche : on ne traverse pas la phase pour revenir par ailleurs.
    if (la) {
      for (const s of la) if (!r.has(s)) r.set(s, c);
      continue;
    }
    for (const l of liens.get(ici) ?? []) {
      const p = c.prix + l.prix;
      if (p >= 1000 || (vus.get(l.vers)?.prix ?? Infinity) <= p) continue;
      vus.set(l.vers, { prix: p, ouverts: l.ouvert ? [l.ouvert, ...c.ouverts] : c.ouverts });
    }
  }
}

/** Ce qu'il faut faire pour que ce contact se ferme. */
function dire(x: Essai, { e, rang }: Ouvert): string {
  const chef = e.maitre ? x.parId.get(e.maitre) : undefined;
  const nom = (chef ?? e).repere || t(symboleLibre((chef ?? e).type)?.nom ?? '');
  const p = proprietesDe(e);
  const sortie = sortiesAutomate(e)?.vers[rang];
  if (sortie !== undefined)
    return t('la sortie {borne} de {repere}', { borne: bornesDe(e).find((b) => b.rang === sortie)!.nom, repere: nom });
  if (e.type === 'commutateur-3')
    return t('{repere} sur {position}', { repere: nom, position: String((rang ? p.deux : p.un) || rang + 1) });
  if (e.type === 'commutateur-n' || e.type === 'inverseur-source')
    return t('{repere} sur {position}', { repere: nom, position: String(e.type === 'commutateur-n' ? rang + 1 : (rang % 2) + 1) });
  const cible = symboleLibre((chef ?? e).type)?.groupe;
  if (cible === 'Protection et coupure') return t('{repere} refermé', { repere: nom });
  // Un contact de repos ouvert : il faut que ce qui l'actionne se relâche.
  if (/-o($|-)/.test(e.type) || e.type === 'arret-urgence') return t('{repere} relâché', { repere: nom });
  if (/-travail$/.test(e.type) && chef) return t('le temps de {repere}', { repere: nom });
  return nom;
}

/** Ce qu'il attend pour marcher ; `null` : rien ne peut l'alimenter, il est mal relié. */
export function attente(x: Essai, v: VueEssai, e: ElementLibre): string[] | null {
  const sources = new Map<string, string[]>();
  const ajouter = (k: string, s: string) => sources.set(k, [...(sources.get(k) ?? []), s]);
  for (const s of x.sources) ajouter(s.cle, s.etiquette);
  const eteintes = new Map<string, ElementLibre>();
  for (const q of x.elements) {
    if (q.id === e.id) continue;
    for (const [i, nom] of donne(q)?.sorties ?? []) {
      const k = x.reseau.potentiels.get(cleBorne(q, i))!;
      const s = etiquette(q.type === 'onduleur' ? `onduleur ${q.id}` : q.id, nom);
      ajouter(k, s);
      if (!v.vivant(cleBorne(q, i))) eteintes.set(s, q);
    }
  }
  const bornes = bornesDe(e).filter((b) => b.nom !== 'PE');
  const de = bornes.map((b) => chemins(x, v, e, b.rang, sources));
  const phases = ['L1', 'L2', 'L3'];
  const triphase =
    /^(moteur-tri|moteur-bagues|moteur-deux|resistances-tri|demarreur)/.test(e.type) ||
    phases.every((n) => bornes.some((b) => b.nom === n));
  let choisis: Chemin[] | null = null;
  const sesSources: string[] = [];
  if (triphase) {
    const trois = de
      .slice(0, 3)
      .map((m) => [...m].filter(([s]) => phases.some((n) => s.endsWith(`|${n}`))).sort((a, b) => a[1].prix - b[1].prix)[0]);
    if (trois.every((c) => c !== undefined)) {
      choisis = trois.map((c) => c[1]);
      sesSources.push(...trois.map((c) => c[0]));
    }
  } else {
    let mieux = Infinity;
    de.forEach((a, i) =>
      de.slice(i + 1).forEach((b) => {
        for (const [s1, c1] of a)
          for (const [s2, c2] of b) {
            const p = c1.prix + c2.prix;
            // Sous tension entre ces deux bornes et pourtant à l'arrêt : c'est une autre qui lui manque.
            const deja = p === 0 && !eteintes.has(s1) && !eteintes.has(s2);
            if (p >= mieux || deja || !tension(s1, s2)) continue;
            mieux = p;
            choisis = [c1, c2];
            sesSources.splice(0, 2, s1, s2);
          }
      }),
    );
  }
  if (!choisis) return null;
  const mots = (choisis as Chemin[]).flatMap((c) => c.ouverts).map((o) => dire(x, o));
  for (const s of sesSources) {
    const q = eteintes.get(s);
    if (q) mots.push(t('{repere} alimenté', { repere: q.repere || t(symboleLibre(q.type)?.nom ?? '') }));
  }
  return [...new Set(mots)];
}
