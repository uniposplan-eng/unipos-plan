// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
//   node outils/tutos/tourner.mjs 01-ecran                → la vidéo (la voix d'abord : voix.mjs 01-ecran)
//   node outils/tutos/tourner.mjs 01-ecran --rapide       → les gestes seulement, sans image ni son
//   node outils/tutos/tourner.mjs 01-ecran --langue=nl    → en néerlandais (ou de), dans publication/videos/nl
import { generer } from './langue.mjs';
import { tourner } from './moteur.mjs';

const nom = process.argv[2];
const langue = process.argv.find((a) => a.startsWith('--langue='))?.slice(9) ?? 'fr';
if (langue !== 'fr') generer(langue);
const { VIDEO, scenario } = await import(langue === 'fr' ? `./${nom}.mjs` : `./.${langue}/${nom}.mjs`);
const bon = await tourner(
  {
    ...VIDEO,
    nom,
    langue,
    dossier: `C:/ProjetRGIE/publication/videos${langue === 'fr' ? '' : `/${langue}`}`,
    rapide: process.argv.includes('--rapide'),
  },
  scenario,
);
process.exit(bon ? 0 : 1);
