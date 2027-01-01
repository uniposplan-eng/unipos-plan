// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Métré d'un dossier : estimation (metre.ts), longueurs d'après le plan (longueurs.ts) et
// changements de l'utilisateur (document.metre). Une seule liste pour l'onglet « Matériel »,
// la page imprimée et le fichier pour tableur.

import { t } from '../langues';
import { formatNombre } from '../modele/format';
import type { DocumentUnipos } from '../modele/types';
import { apparentsDuPlan, echelleDuPlan, longueursDuPlan } from './longueurs';
import { ANGLE_DROIT, CATEGORIES_METRE, clesAJour, metreEstime, metreFinal, texteUnite, type LigneFinale, type LigneMetre } from './metre';

/** Câbles mesurés à angle droit faute de mieux : page sans murs, ou aucune porte dessinée vers leur point. */
export interface MesuresAngleDroit {
  murs: number;
  porte: number;
}

export function metreDuDossier(doc: DocumentUnipos): { lignes: LigneFinale[]; retirees: LigneMetre[]; angleDroit: MesuresAngleDroit } {
  const reglages = doc.metre?.reglages ?? {};
  const { parPage } = echelleDuPlan(doc, doc.metre?.dimensions, reglages);
  const longueurs = longueursDuPlan(doc, reglages, parPage);
  const combien = (raison: string) => [...longueurs.keys()].filter((cle) => cle.startsWith(`${ANGLE_DROIT}${raison}:`)).length;
  const estime = metreEstime(doc, reglages, longueurs, apparentsDuPlan(doc, reglages, parPage));
  return {
    ...metreFinal(
      estime,
      clesAJour(doc.metre ?? {}, () => estime),
    ),
    angleDroit: { murs: combien('murs'), porte: combien('porte') },
  };
}

/** Quantité écrite comme en Belgique (« 12,5 ») ; vide si elle n'est pas connue. */
export function texteQuantite(l: LigneFinale): string {
  return l.quantite === null ? '' : formatNombre(Math.round(l.quantite * 100) / 100);
}

/**
 * Remarque d'une ligne : changée à la main, tronçons sans longueur… Plus de « estimé » ligne par ligne
 * (demande de l'auteur du 15/12/2026) : un seul avertissement en tête de la liste.
 */
/** Remarque écrite par le programme (changée à la main, raison d'une case vide…). */
export function remarqueCalculee(l: LigneFinale): string {
  return [l.main ? t('à la main') : '', l.note ?? ''].filter(Boolean).join(' ; ');
}

/** Remarque de la ligne : celle tapée dans l'aperçu du PDF, sinon celle du programme. */
export function remarque(l: LigneFinale): string {
  return l.remarqueTapee ?? remarqueCalculee(l);
}

/**
 * Fichier CSV pour un tableur (Excel, LibreOffice) : point-virgule entre les colonnes, comme le
 * veulent les tableurs réglés en français, néerlandais ou allemand ; marque UTF-8 au début pour
 * que les accents s'affichent.
 */
export function csvMetre(lignes: readonly LigneFinale[]): string {
  const champ = (v: string) => (/[;"\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const entete = [t('Catégorie'), t('Désignation'), t('Quantité'), t('Unité'), t('Remarque')];
  const corps = lignes.map((l) => [t(CATEGORIES_METRE[l.categorie]), l.designation, texteQuantite(l), texteUnite(l.unite), remarque(l)]);
  // Avertissement à la fin : l'en-tête reste la première ligne pour le tableur.
  return (
    '﻿' +
    [entete, ...corps, ['', '', '', '', ''], [t('Attention : ceci est une estimation.'), '', '', '', '']]
      .map((r) => r.map(champ).join(';'))
      .join('\r\n') +
    '\r\n'
  );
}
