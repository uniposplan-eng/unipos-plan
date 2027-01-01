// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Identité du logiciel. Le NOM est écrit une seule fois, dans src-tauri/tauri.conf.json
// (« productName » et titre de la fenêtre) : pour renommer le logiciel, c'est ce fichier
// qu'il faut modifier.

import configuration from '../../src-tauri/tauri.conf.json';
import paquet from '../../package.json';

export const NOM_PRODUIT: string = configuration.productName;
// liste-a-traduire (affichée avec t())
export const SOUS_TITRE = 'Schéma unifilaire et plan de position RGIE';
export const VERSION: string = paquet.version;
// pas-traduire
export const AUTEUR = 'Randy Billa';
export const LICENCE = 'AGPL-3.0-or-later';
/**
 * Version du RGIE suivie par la vérification de conformité, affichée dans sa fenêtre et dans
 * « À propos » (sa demande du 13/12/2026 : que chacun voie la version, pour qu'on ne puisse pas dire
 * que ce n'est pas à jour). À changer à chaque contrôle du texte officiel (tous les 3 à 4 mois,
 * page du SPF Économie) : « revu » toujours, le reste si une nouvelle version est parue.
 */
export const RGIE = {
  livre: 1,
  /** Numéro de version du Livre 1 (« Aperçu des versions » du texte officiel). */
  version: '07',
  /** Arrêté royal de cette version et sa date d'application. */
  arrete: '13.08.2026',
  vigueur: '01.11.2026',
  /** Date du fichier officiel lu (sources/rgie). */
  texte: '30.10.2026',
  /** Dernier contrôle des règles contre le texte officiel. */
  revu: '24.12.2026',
} as const;
/** Date du texte du RGIE suivi par cette version (conditions d'utilisation). */
export const VERSION_RGIE = RGIE.texte;
/** Extension des fichiers de dossier (sans le point). */
export const EXTENSION = 'unipos';
