// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// « Recoller aux murs » sur de vrais dossiers : la liste du matériel (câbles, plaques, boîtiers) ne doit pas
// changer d'une ligne, un deuxième clic ne doit rien faire, et « Annuler » doit tout remettre.
//   node outils/essai-recoller.mjs [dossier de fichiers .unipos]   (d'office : les exemples)
import fs from 'node:fs';
import path from 'node:path';
import { createServer } from 'vite';
import { racine } from './commun.mjs';

const dossier = path.resolve(process.argv[2] ?? path.join(racine, 'src/guides/exemples'));
const s = await createServer({ root: racine, server: { middlewareMode: true, ws: false }, appType: 'custom', logLevel: 'error' });
const { lireTexte } = await s.ssrLoadModule('/src/modele/fichier.ts');
const E = await s.ssrLoadModule('/src/editeur/etat.ts');
const R = await s.ssrLoadModule('/src/plan/recoller.ts');
const M = await s.ssrLoadModule('/src/materiel/metre.ts');
const liste = () => new Map(M.metreEstime(E.lireEtat().document).map((l) => [l.cle, l.quantite]));
let fautes = 0;
for (const f of fs.readdirSync(dossier).filter((x) => x.endsWith('.unipos') && !x.startsWith('GEANT'))) {
  const doc = lireTexte(fs.readFileSync(path.join(dossier, f), 'utf8')).document;
  if (!doc.plan.pages.some((p) => p.symboles.length)) continue;
  E.modifierDocument(() => doc);
  const depart = E.lireEtat().document;
  const avant = liste();
  const n = R.nombreARecoller(depart);
  R.recollerPlan();
  const apres = liste();
  const recolle = E.lireEtat().document;
  const reste = R.nombreARecoller(recolle);
  R.recollerPlan();
  const defauts = [...new Set([...avant.keys(), ...apres.keys()])]
    .filter((k) => avant.get(k) !== apres.get(k))
    .map((k) => `${k} ${avant.get(k)} > ${apres.get(k)}`);
  if (reste) defauts.push(`${reste} encore à recoller`);
  if (E.lireEtat().document !== recolle) defauts.push('un deuxième clic change encore quelque chose');
  if (recolle !== depart) E.annuler();
  if (E.lireEtat().document !== depart) defauts.push('« Annuler » ne remet pas tout');
  fautes += defauts.length;
  console.log(`${defauts.length ? 'ÉCHEC' : 'bon'}  ${f} : ${n} recollés${defauts.length ? ' — ' + defauts.slice(0, 6).join(' ; ') : ''}`);
}
await s.close();
console.log(fautes ? `${fautes} défaut(s)` : 'Tout est bon');
process.exit(fautes ? 1 : 0);
