// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Changements d'une ligne du métré (désignation, quantité, unité, remarque, retrait), les mêmes depuis
// la liste de l'onglet Matériel et depuis l'aperçu modifiable du PDF (point 6 de l'auteur du 15/12/2026).
// Tout est gardé dans le dossier (document.metre) : une ligne ajoutée change elle-même, un article coché
// change son choix du catalogue, une ligne estimée garde ses changements à part, attachés à sa clé
// (l'estimation peut suivre le dessin sans les perdre).

import { t } from '../langues';
import { ARTICLES_CATALOGUE } from './catalogue';
import { remarqueCalculee } from './dossier';
import { avecTaille, NOM_MAX, type ChoixCatalogue, type LigneFinale, type MetreDossier, type UniteMetre } from './metre';

/** Changement d'un article coché du catalogue, ou d'une de ses autres tailles (point 11 du 15/12/2026). */
function avecChoix(m: MetreDossier, l: LigneFinale, changement: ChoixCatalogue): MetreDossier {
  const avant = m.catalogue?.[l.catalogue!] ?? {};
  if (l.autre) {
    const autres = (avant.autres ?? []).map((x) =>
      x.id === l.autre
        ? {
            ...x,
            ...(changement.designation !== undefined ? { designation: changement.designation } : {}),
            ...('quantite' in changement ? { quantite: changement.quantite ?? null } : {}),
            ...(changement.unite ? { unite: changement.unite } : {}),
          }
        : x,
    );
    return { ...m, catalogue: { ...m.catalogue, [l.catalogue!]: { ...avant, autres } } };
  }
  const choix: ChoixCatalogue = { ...avant, ...changement };
  for (const k of Object.keys(choix) as (keyof ChoixCatalogue)[]) if (choix[k] === undefined) delete choix[k];
  return { ...m, catalogue: { ...m.catalogue, [l.catalogue!]: choix } };
}

/** Désignation tapée. Retapée comme l'estimation (ou « nom, taille » d'un article coché) : redevient automatique. */
export function avecDesignation(m: MetreDossier, l: LigneFinale, tape: string): MetreDossier {
  const v = tape.slice(0, NOM_MAX);
  if (l.ajout) return { ...m, ajouts: (m.ajouts ?? []).map((a) => (a.id === l.ajout ? { ...a, designation: v } : a)) };
  if (l.catalogue) {
    const choix = m.catalogue?.[l.catalogue];
    const ligne = l.autre ? choix?.autres?.find((x) => x.id === l.autre) : choix;
    const office = avecTaille(t(ARTICLES_CATALOGUE.get(l.catalogue)?.nom ?? ''), ligne?.taille, ligne?.precision);
    return avecChoix(m, l, { designation: v === office ? (l.autre ? '' : undefined) : v });
  }
  const designations = { ...m.designations };
  if (v === (l.designationEstimee ?? l.designation)) delete designations[l.cle];
  else designations[l.cle] = v;
  return { ...m, designations };
}

export function avecQuantite(m: MetreDossier, l: LigneFinale, v: number | null): MetreDossier {
  if (l.ajout) return { ...m, ajouts: (m.ajouts ?? []).map((a) => (a.id === l.ajout ? { ...a, quantite: v } : a)) };
  if (l.catalogue) return avecChoix(m, l, { quantite: v });
  return { ...m, quantites: { ...m.quantites, [l.cle]: v } };
}

export function avecUnite(m: MetreDossier, l: LigneFinale, v: UniteMetre): MetreDossier {
  if (l.ajout) return { ...m, ajouts: (m.ajouts ?? []).map((a) => (a.id === l.ajout ? { ...a, unite: v } : a)) };
  if (l.catalogue) return avecChoix(m, l, { unite: v });
  const unites = { ...m.unites };
  if (v === (l.uniteEstimee ?? l.unite)) delete unites[l.cle];
  else unites[l.cle] = v;
  return { ...m, unites };
}

/** Remarque tapée dans l'aperçu du PDF ; retapée comme celle du programme, elle redevient automatique. */
export function avecRemarque(m: MetreDossier, l: LigneFinale, tape: string): MetreDossier {
  const v = tape.slice(0, 500);
  const remarques = { ...m.remarques };
  if (v === remarqueCalculee(l)) delete remarques[l.cle];
  else remarques[l.cle] = v;
  return { ...m, remarques };
}

/** Retire la ligne : une ligne ajoutée ou une autre taille disparaît, un article est décoché, une ligne estimée est mise de côté. */
export function sansLigne(m: MetreDossier, l: LigneFinale): MetreDossier {
  if (l.ajout) return { ...m, ajouts: (m.ajouts ?? []).filter((a) => a.id !== l.ajout) };
  if (l.catalogue && l.autre) {
    const avant = m.catalogue?.[l.catalogue] ?? {};
    return {
      ...m,
      catalogue: { ...m.catalogue, [l.catalogue]: { ...avant, autres: (avant.autres ?? []).filter((x) => x.id !== l.autre) } },
    };
  }
  if (l.catalogue) {
    const catalogue = { ...m.catalogue };
    delete catalogue[l.catalogue];
    return { ...m, catalogue };
  }
  return { ...m, retirees: [...(m.retirees ?? []), l.cle] };
}

/** L'utilisateur a-t-il changé quelque chose que « Annuler mes changements » oublierait ? */
export function aDesChangements(m: MetreDossier): boolean {
  return !!m.retirees?.length || [m.quantites, m.designations, m.unites, m.remarques].some((x) => Object.keys(x ?? {}).length > 0);
}

/** « Annuler mes changements » : quantités, noms, unités, remarques tapées et lignes retirées oubliés ;
 *  les lignes ajoutées, le petit matériel coché et les réglages restent. */
export function sansChangements({
  quantites: _q,
  retirees: _r,
  designations: _d,
  unites: _u,
  remarques: _rm,
  ...reste
}: MetreDossier): MetreDossier {
  return reste;
}
