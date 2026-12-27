// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Chemin des câbles essayé sur de vrais plans (22/12/2026) : portes hors d'un mur, points posés dans l'axe d'un mur,
// points sans chemin depuis le coffret, rapport entre le chemin et l'ancienne mesure à angle droit, durée.
//   node outils/chemin-diagnostic.mjs [--dossier ../essais/chemin] [--detail]
import fs from 'node:fs';
import path from 'node:path';
import { createServer } from 'vite';
import { lireArguments, racine } from './commun.mjs';

const { options } = lireArguments();
const dossier = path.resolve(String(options.dossier ?? path.join(racine, '../essais/chemin')));
const serveur = await createServer({ root: racine, logLevel: 'error', server: { middlewareMode: true, ws: false }, appType: 'custom' });
const { lireTexte } = await serveur.ssrLoadModule('/src/modele/fichier.ts');
const { cheminsDeLaPage } = await serveur.ssrLoadModule('/src/plan/chemin.ts');
const { posesDuPlan } = await serveur.ssrLoadModule('/src/materiel/poses.ts');
const milieu = (x) => [...x].sort((a, b) => a - b)[Math.floor(x.length / 2)] ?? 0;
const n2 = (x) => (Number.isFinite(x) ? x.toFixed(2) : '-');
for (const f of fs.readdirSync(dossier).filter((x) => /\.unipos$/.test(x))) {
  try {
    const texte = fs.readFileSync(path.join(dossier, f), 'utf8');
    const doc = lireTexte(texte).document;
    const noeuds = new Map();
    const voir = (n) => (noeuds.set(n.id, n), n.enfants.forEach(voir));
    voir(doc.schema);
    doc.plan.libres.forEach((n) => noeuds.set(n.id, n));
    const poses = posesDuPlan(doc).poses;
    const coffrets = [...noeuds.values()].filter((n) => n.type === 'tableau').flatMap((n) => poses.get(n.id) ?? []);
    doc.plan.pages.forEach((page, i) => {
      if (!page.symboles.length) return;
      const debut = performance.now();
      const c = cheminsDeLaPage(page);
      const murs = page.elements.filter((e) => e.type === 'mur');
      const tete = `${f} p${i + 1} : ${page.symboles.length} symboles, ${murs.length} murs (ép. ${milieu(murs.map((m) => m.epaisseur))})`;
      if (!c) return console.log(`${tete}, SANS MURS`);
      const depart = coffrets.find((p) => p.page === i)?.position;
      const escalier = page.elements.find((e) => e.type === 'escalier' || e.type === 'escalier-tournant');
      const a =
        depart ??
        (escalier
          ? (escalier.centre ?? { x: (escalier.p1.x + escalier.p2.x) / 2, y: (escalier.p1.y + escalier.p2.y) / 2 })
          : page.symboles[0].position);
      const absents = [];
      const court = [];
      const long = [];
      let dehors = 0;
      let axe = 0;
      let auMur = 0;
      for (const s of page.symboles) {
        const b = s.position;
        const droit = Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
        if (c.dehors(b)) dehors++;
        if (c.auMur(b)) auMur++;
        if (
          murs.some(
            (m) =>
              !m.fleche &&
              Math.abs((m.p2.x - m.p1.x) * (b.y - m.p1.y) - (m.p2.y - m.p1.y) * (b.x - m.p1.x)) /
                Math.hypot(m.p2.x - m.p1.x, m.p2.y - m.p1.y) <
                1 &&
              (b.x - m.p1.x) * (b.x - m.p2.x) + (b.y - m.p1.y) * (b.y - m.p2.y) <= 0,
          )
        )
          axe++;
        const x = c.chemin(a, b, 'court');
        const y = c.chemin(a, b, 'murs');
        if (!x || !y)
          absents.push(
            `${noeuds.get(s.noeudId)?.type ?? '?'}(${Math.round(b.x)},${Math.round(b.y)})${x ? ' murs' : ''}${c.dehors(b) ? ' dehors' : ''}`,
          );
        else if (droit > 500) (court.push(x.longueur / droit), long.push(y.longueur / droit));
      }
      const duree = performance.now() - debut;
      console.log(
        `${tete}, départ ${depart ? 'coffret' : escalier ? 'escalier' : '1er symbole'}${c.dehors(a) ? ' DEHORS' : ''}, portes ${c.portes.dansUnMur}+${c.portes.horsMur} hors mur, au mur ${auMur}, dans l’axe ${axe}, dehors ${dehors}, SANS CHEMIN ${absents.length}, court ${n2(Math.min(...court))}/${n2(milieu(court))}/${n2(Math.max(...court))}, murs ${n2(Math.min(...long))}/${n2(milieu(long))}/${n2(Math.max(...long))}, ${Math.round(duree)} ms`,
      );
      if (options.detail && absents.length) console.log('   ' + absents.slice(0, 14).join(' ; '));
    });
  } catch (e) {
    console.log(`${f} : ERREUR ${e.message.split('\n')[0]}`);
  }
}
await serveur.close();
process.exit(0);
