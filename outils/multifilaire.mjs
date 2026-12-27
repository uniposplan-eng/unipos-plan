// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Schéma multifilaire d'un dossier, fabriqué par le code du logiciel : un PDF, ou des images PNG à regarder.
//
//   npm run multifilaire -- dossier.unipos sortie.pdf [--noir] [--borniers] [--A3] [--langue nl]
//   npm run multifilaire -- dossier.unipos dossier-images\ --png [--feuilles 1,2]

import path from 'node:path';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const args = process.argv.slice(2);
const valeur = (nom) => (args.includes(nom) ? args[args.indexOf(nom) + 1] : undefined);
const [entree, sortie] = args.filter((a, i) => !a.startsWith('--') && !['--feuilles', '--langue'].includes(args[i - 1]));
if (!entree || !sortie) {
  console.error(
    'Usage : npm run multifilaire -- dossier.unipos sortie.pdf [--noir] [--borniers] [--A3] [--langue nl] | dossier-images --png',
  );
  process.exit(1);
}
const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const serveur = await createServer({ root: racine, logLevel: 'error', server: { port: 1452, strictPort: false } });
await serveur.listen();
const navigateur = await chromium.launch();
try {
  const page = await navigateur.newPage({ viewport: { width: 1485, height: 1050 } });
  page.on('pageerror', (e) => console.log('Erreur : ' + e.message));
  await page.goto(serveur.resolvedUrls.local[0]);
  const r = await page.evaluate(
    async ({ texte, o }) => {
      if (o.langue) await (await import('/src/langues/index.ts')).choisirLangue(o.langue);
      const { lireTexte } = await import('/src/modele/fichier.ts');
      const { construirePages, OPTIONS_PAR_DEFAUT, zoneUtile } = await import('/src/impression/pages.ts');
      const { schemaMultifilaire } = await import('/src/multifilaire/feuilles.ts');
      const doc = lireTexte(texte).document;

      if (o.borniers) doc.multifilaire = { ...doc.multifilaire, borniers: true };
      if (o.noir) doc.multifilaire = { ...doc.multifilaire, sansCouleurs: true };
      const rien = { schema: false, listeCircuits: false, legende: false, plan: false, journal: false, garde: false };
      const pages = construirePages(doc, { ...OPTIONS_PAR_DEFAUT, ...rien, multifilaire: true, format: o.format });
      const m = schemaMultifilaire(doc, zoneUtile(o.format));
      const octets = o.png ? null : Array.from(await (await import('/src/impression/pdf.ts')).creerPdf(pages));
      return { svg: pages.map((p) => p.svg), titres: m.feuilles.map((f) => f.titre), alertes: m.alertes, octets };
    },
    {
      texte: await readFile(path.resolve(entree), 'utf8'),
      o: {
        noir: args.includes('--noir'),
        borniers: args.includes('--borniers'),
        png: args.includes('--png'),
        format: args.includes('--A3') ? 'A3' : 'A4',
        langue: valeur('--langue'),
      },
    },
  );
  console.log(r.titres.map((t, i) => `${i + 1} ${t}`).join('\n'));
  if (r.alertes.length) console.log('À vérifier : ' + r.alertes.join(' | '));
  if (r.octets) {
    await writeFile(path.resolve(sortie), Uint8Array.from(r.octets));
    console.log(`PDF : ${path.resolve(sortie)}`);
  } else {
    await mkdir(sortie, { recursive: true });
    const voulues = valeur('--feuilles')?.split(',').map(Number);
    for (const [i, svg] of r.svg.entries()) {
      if (voulues && !voulues.includes(i + 1)) continue;
      await page.setContent(`<style>body{margin:0}svg{width:1485px;height:1050px}</style>${svg}`);
      await page.screenshot({ path: path.join(sortie, `f${i + 1}.png`) });
    }
  }
} finally {
  await navigateur.close();
  await serveur.close();
}
