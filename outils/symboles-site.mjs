// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Dessins des symboles du tableau 2.23 pour la page « symboles » du site : un fichier JSON
// { identifiant: { partie, fr, svg } }, seulement les dessins d'origine RGIE (jamais « iec » ni « propre »).
//   node outils/symboles-site.mjs ../site-guides/symboles.json
import { writeFileSync } from 'node:fs';
import { createServer } from 'vite';

const s = await createServer({ root: process.cwd(), logLevel: 'error', server: { middlewareMode: true } });
const { TABLEAU_2_23 } = await s.ssrLoadModule('/src/symboles/tableau-2-23.ts');
const { trouverVariante, origineDe, dessinerVariante } = await s.ssrLoadModule('/src/symboles/catalogue/index.ts');
const { dessinVersSvg } = await s.ssrLoadModule('/src/symboles/rendu-svg.ts');
const sortie = {};
for (const ligne of TABLEAU_2_23) {
  const id = ligne.variantes[0];
  const v = trouverVariante(id);
  const origine = origineDe(v.symbole, v.variante.options);
  if (origine !== 'rgie') {
    console.log(`laissé (${origine}) : ${id}`);
    continue;
  }
  sortie[id] = {
    partie: ligne.partie,
    fr: ligne.description,
    svg: dessinVersSvg(dessinerVariante(v.symbole, v.variante), { pixelsParMm: 5, marge: 1 }),
  };
}
writeFileSync(process.argv[2], JSON.stringify(sortie, null, 1) + '\n');
console.log(`${Object.keys(sortie).length} symboles`);
await s.close();
