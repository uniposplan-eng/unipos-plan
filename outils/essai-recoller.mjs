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
const { placables, facteurSymboles } = await s.ssrLoadModule('/src/plan/symboles-plan.ts');
const { numeroter } = await s.ssrLoadModule('/src/modele/numerotation.ts');
const M = await s.ssrLoadModule('/src/materiel/metre.ts');
const liste = () => new Map(M.metreEstime(E.lireEtat().document).map((l) => [l.cle, l.quantite]));
let fautes = 0;
for (const f of fs.readdirSync(dossier).filter((x) => x.endsWith('.unipos') && !x.startsWith('GEANT'))) {
  const doc = lireTexte(fs.readFileSync(path.join(dossier, f), 'utf8')).document;
  if (!doc.plan.pages.some((p) => p.symboles.length)) continue;
  // Exemples déjà bien collés (31/12/2026) : interrupteurs et boutons remis contre leur mur sans jour, comme avant.
  const genres = new Map(placables(doc.schema, doc.plan.libres, numeroter(doc.schema)).map((p) => [p.noeud.id, p.noeud.type]));
  for (const p of doc.plan.pages)
    p.symboles = p.symboles.map((x) => {
      if (!['interrupteur', 'bouton-poussoir'].includes(genres.get(x.noeudId))) return x;
      const a = (x.rotation * Math.PI) / 180;
      const d = 0.8 * facteurSymboles(p) * (x.taille ?? 1);
      return { ...x, position: { x: x.position.x - d * Math.cos(a), y: x.position.y - d * Math.sin(a) } };
    });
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
