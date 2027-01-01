// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Multifilaire libre : le plan de raccordement des borniers (sa demande du 28/12/2026). Tout vient des bornes posées
// sur les feuilles : d'où arrive le fil dans le coffret, le numéro de la borne, quel fil c'est, où il part, et sur
// quelle feuille. Rien n'est enregistré : une borne déplacée ou un fil changé, et le plan se récrit seul.

import { t } from '../langues';
import { dessinerPlan, pagesDeBornes, type GroupeDeBornes } from '../multifilaire/bornes';
import { Toile } from '../multifilaire/toile';
import type { ElementLibre, FeuilleLibre, MultiLibre } from '../modele/types';
import { proprietesDe, symboleLibre } from './catalogue';
import { tailleDe } from './format';
import { lignesDuCable } from './catalogue-base';
import { surFil } from './grille';
import { estBorne, nomDuBornier, numerosDeFils, placeDe, repereDe } from './reperes';
import { bornesDe, cleBorne } from './reseau';
import { reseauDuDossier } from './suites';

/** Une borne de bornier posée sur une feuille, avec ce qui la touche de chaque côté. */
export interface BorneDuPlan {
  id: string;
  numero: string;
  de: string;
  vers: string;
  fil: string;
  lieu: string;
  terre?: boolean;
}
export interface Bornier {
  nom: string;
  bornes: BorneDuPlan[];
}

export const aDesBornes = (m: MultiLibre): boolean => m.feuilles.some((f) => f.elements.some(estBorne));

// pas-traduire
const DANS_LE_COFFRET = new Set(['Alimentation', 'Protection et coupure', 'Commande', 'Contacts', 'Électronique et automates', 'Mesure']);
// pas-traduire
const DEHORS = new Set(['Appareils', 'Récepteurs', 'Boutons et capteurs', 'Interrupteurs']);

interface Touche {
  element: ElementLibre;
  rang: number;
  borne: string;
}

/** Les borniers du dossier (X1, X2…), leurs bornes dans l'ordre des numéros. */
export function borniersDe(m: MultiLibre): Bornier[] {
  const r = reseauDuDossier(m);
  const potentiel = (e: ElementLibre, rang: number) => r.potentiels.get(cleBorne(e, rang))!;
  const parPotentiel = new Map<string, Touche[]>();
  for (const f of m.feuilles)
    for (const element of f.elements)
      for (const { rang, nom } of bornesDe(element)) {
        const p = potentiel(element, rang);
        const la = parPotentiel.get(p);
        const touche = { element, rang, borne: nom };
        if (la) la.push(touche);
        else parPotentiel.set(p, [touche]);
      }
  const numeros = m.numerosFils ? numerosDeFils(m) : null;
  const numeroDe = (p: string): string | undefined => {
    if (numeros)
      for (const f of m.feuilles) for (const w of f.fils) if (r.potentiels.get(w.id) === p && numeros.has(w.id)) return numeros.get(w.id);
    return undefined;
  };

  /** Un 0V relié à la terre a son potentiel, mais ce n'est pas un fil de terre : l'un n'est jamais écrit à la place de l'autre. */
  const retours = new Set(
    m.feuilles.flatMap((f) => {
      const fils = f.fils.filter((w) => r.porteurs.has(w.id));
      return !fils.length
        ? []
        : f.elements.flatMap((e) =>
            bornesDe(e)
              .filter((b) => fils.some((w) => surFil(b.point, w.points)))
              .map((b) => cleBorne(e, b.rang)),
          );
    }),
  );
  const filDe = (e: ElementLibre, rang: number): string | undefined =>
    numeroDe(potentiel(e, rang)) ?? ([0, 1].some((k) => retours.has(cleBorne(e, k))) ? undefined : r.conducteurs.get(potentiel(e, rang)));

  /** Ce qui touche ce côté de la borne, par son fil. Une petite connexion n'est qu'un passage. */
  const touches = (e: ElementLibre, rang: number): Touche[] =>
    (parPotentiel.get(potentiel(e, rang)) ?? []).filter(
      (x) =>
        x.element !== e && x.element.type !== 'connexion' && retours.has(cleBorne(x.element, x.rang)) === retours.has(cleBorne(e, rang)),
    );
  /** Un fil qui porte un nom (L1, N, un renvoi) : ce nom dit tout, partout dans le dossier. */
  const nomme = (l: readonly Touche[]): string => {
    for (const { element } of l) {
      const nom = symboleLibre(element.type)?.conducteur?.(proprietesDe(element)).trim();
      if (nom) return nom;
    }
    return '';
  };
  const ecrire = ({ element: e, borne }: Touche): string => {
    const p = proprietesDe(e);
    if (estBorne(e)) return [nomDuBornier(e), String(p.numero ?? '')].filter(Boolean).join(':');
    const titre = String(p.titre ?? '').trim();
    if (e.type === 'circuit-ecrit') return [titre || t('circuit sans nom'), lignesDuCable(p).join(', ')].filter(Boolean).join(', ');
    const nom = [repereDe(m, e), titre].filter(Boolean).join(' ') || t(symboleLibre(e.type)?.nom ?? '');
    return borne ? t('{nom}, borne {n}', { nom, n: borne }) : nom;
  };
  const feuilleDe = new Map(m.feuilles.flatMap((f) => f.elements.map((e) => [e, f] as const)));
  /** Un seul fil part de la borne : vers l'appareil le plus proche ; le câble continue ensuite de l'un à l'autre. */
  const dire = (l: readonly Touche[], e: ElementLibre, rang: number): string => {
    const nom = nomme(l);
    if (nom || l.length < 2) return nom || l.map(ecrire).join('');
    // Des bornes pontées entre elles : l'appareil d'abord, les autres bornes après.
    const pontees = l.filter((x) => estBorne(x.element));
    if (pontees.length) {
      const appareils = l.filter((x) => !estBorne(x.element));
      return [...new Set([...(appareils.length ? [dire(appareils, e, rang)] : []), ...pontees.map(ecrire)])].join(' + ');
    }
    const place = (x: ElementLibre, k: number) => bornesDe(x).find((b) => b.rang === k)!.point;
    const [x0, y0] = place(e, rang);
    const loin = (x: Touche) => {
      const [x1, y1] = place(x.element, x.rang);
      return (feuilleDe.get(x.element) === feuilleDe.get(e) ? 0 : 10000) + Math.abs(x1 - x0) + Math.abs(y1 - y0);
    };
    const [premier, ...suite] = [...l].sort((a, b) => loin(a) - loin(b));
    const autres = [...new Set(suite.map((x) => repereDe(m, x.element) || ecrire(x)))].filter((x) => x !== repereDe(m, premier!.element));
    return autres.length ? t('{a}, puis {b}', { a: ecrire(premier!), b: autres.join(', ') }) : ecrire(premier!);
  };
  /** Plus c'est grand, plus ce côté est celui du coffret. */
  const dedans = (l: readonly Touche[]): number => {
    if (nomme(l)) return 1;
    const groupes = l.map((x) => symboleLibre(x.element.type)?.groupe ?? '');
    return Number(groupes.some((g) => DANS_LE_COFFRET.has(g))) - Number(groupes.some((g) => DEHORS.has(g)));
  };

  const borniers = new Map<string, { ligne: BorneDuPlan; dehors: Touche[] }[]>();
  for (const f of m.feuilles)
    for (const e of f.elements.filter(estBorne)) {
      const [haut, bas] = [touches(e, 0), touches(e, 1)];
      // D'habitude le coffret est au-dessus ; une borne dessinée à l'envers se lit à l'envers.
      const envers = dedans(bas) > dedans(haut);
      const [de, vers] = envers ? [bas, haut] : [haut, bas];
      const fil = filDe(e, envers ? 1 : 0) ?? filDe(e, envers ? 0 : 1) ?? '';
      const ligne: BorneDuPlan = {
        id: e.id,
        numero: String(proprietesDe(e).numero ?? '').trim(),
        de: dire(de, e, envers ? 1 : 0),
        vers: dire(vers, e, envers ? 0 : 1),
        fil,
        lieu: placeDe(m, f, e),
      };
      const nom = nomDuBornier(e);
      borniers.set(nom, [...(borniers.get(nom) ?? []), { ligne, dehors: vers }]);
    }

  /** La terre de cet appareil va droit à sa barre, sans borne : le plan le dit aussi. */
  const terreSansBorne = (e: ElementLibre): boolean =>
    bornesDe(e).some(({ rang, nom }) => {
      const p = potentiel(e, rang);
      return nom === 'PE' && r.conducteurs.get(p) === 'PE' && !(parPotentiel.get(p) ?? []).some((x) => estBorne(x.element) && x.rang === 1);
    });
  const ordre = (a: string, b: string) => a.localeCompare(b, 'fr', { numeric: true });
  return [...borniers]
    .sort(([a], [b]) => ordre(a, b))
    .map(([nom, l]) => {
      const rangees = l.sort((a, b) => Number(!a.ligne.numero) - Number(!b.ligne.numero) || ordre(a.ligne.numero, b.ligne.numero));
      const bornes = rangees.map(({ ligne, dehors }, i) => {
        const [seul, ...autres] = new Set(dehors.map((x) => x.element));
        const encore = rangees.slice(i + 1).some((x) => x.dehors.some((y) => y.element === seul));
        return seul && !autres.length && !encore && terreSansBorne(seul) ? { ...ligne, terre: true } : ligne;
      });
      return { nom, bornes };
    });
}

/** Une feuille A4 en travers, comme les autres. */
const FEUILLE: Pick<FeuilleLibre, 'format'> = {};
export const TAILLE_PLAN = tailleDe(FEUILLE);

/** Le plan de raccordement, prêt à montrer et à imprimer : une ou plusieurs feuilles (mm, dans la zone utile) ; aucune sans borne. */
export function planDesBorniers(m: MultiLibre): string[] {
  if (!aDesBornes(m)) return [];
  const { l, h } = TAILLE_PLAN;
  const groupes = borniersDe(m).map(({ nom, bornes }): GroupeDeBornes => ({ nom, titre: t('Bornier {nom}', { nom }).trim(), bornes }));
  const pages = pagesDeBornes(groupes, l, h);
  return pages.map((page, i) => {
    const d = new Toile(!m.sansCouleurs);
    d.service = true;
    d.texte(0, 3.4, t('Plan de raccordement des borniers'), { taille: 3.2, gras: true });
    d.texte(l, 3.4, t('Multifilaire, plan des bornes {n} / {total}', { n: i + 1, total: pages.length }), { taille: 2.4, ancre: 'end' });
    d.ligne(0, 5, l, 5, { e: 0.15 });
    dessinerPlan(d, page);
    return d.svg();
  });
}
