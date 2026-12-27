// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Dimensions communes des symboles, en millimètres à l'impression (échelle 1).

/** Épaisseur normale du trait. */
export const EPAISSEUR_TRAIT = 0.25;
/** Trait épais (tube fluorescent, bloc autonome…). */
export const EPAISSEUR_EPAISSE = 0.6;
/** Hauteur normale des textes. */
export const TAILLE_TEXTE = 2.5;
/** Petits textes (indications à côté d'un symbole). */
export const TAILLE_PETIT = 1.8;
/** Police utilisée pour les textes des symboles. */
/**
 * Ligne de base d'un texte centré en hauteur : milieu + 0,36 × taille. Calculé à la main, car le PDF
 * (svg2pdf) ignore « dominant-baseline » : le repère « A1 » du plan remontait d'un tiers et touchait
 * le symbole (Claude Linux, 20/11/2026).
 */
export const MILIEU_LETTRES = 0.36;

export const POLICE = "'Inter Variable', Inter, Arial, sans-serif";
