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
/** Date du texte du RGIE suivi par cette version (sources/rgie, Livre 1 v07). */
export const VERSION_RGIE = '15.09.2026';
/** Extension des fichiers de dossier (sans le point). */
export const EXTENSION = 'unipos';
