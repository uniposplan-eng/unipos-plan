// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Mesure de l'IA du RGIE, avec le vrai moteur du programme (src/rgie/ia.ts) et les vrais index.
//   node outils/rgie-ia-mesure.mjs grand [fr|nl|de] [--detail] [--seuils]
// Séries : 1 (outils/rgie-questions.mjs, écrite avant les réponses), 2 (rgie-questions2.mjs, écrite après),
// 3 (rgie-questions3.mjs, écrite après les seuils), et pièges du métier sans réponse préparée. Ce qui compte le plus : aucune phrase donnée comme sûre et fausse.
//   sûre juste / sûre FAUSSE / proposée (parmi les sujets à choisir) / pas trouvée ; pièges : phrase donnée à tort.
// Passages : le bon article est dans les 6 montrés ; la phrase mise en avant dit la règle attendue.

import { donnees, importerIa, lireIndex, ouvrirCalculs, ouvrirModele } from './rgie-ia.mjs';
import { QUESTIONS } from './rgie-questions.mjs';
import { PIEGES, QUESTIONS2 } from './rgie-questions2.mjs';
import { QUESTIONS3 } from './rgie-questions3.mjs';
import { QUESTIONS4 } from './rgie-questions4.mjs';

const [nom = 'petit', ...reste] = process.argv.slice(2);
const langues = reste.filter((x) => /^(fr|nl|de)$/.test(x));
const detail = reste.includes('--detail');
const ia = await importerIa();
const m = ia.MODELES_IA[nom];
let encodeur;
const lignes = [];
for (const l of langues.length ? langues : ['fr', 'nl', 'de']) {
  const { ix, fiches } = donnees(l);
  const savoir = ia.preparerSavoir(ix, fiches, m, lireIndex(ia, nom, l));
  const calculs = ouvrirCalculs(`questions-${nom}`, l, m.dimension);
  const series = [
    ...QUESTIONS.map((x) => ({ ...x, s: x.a.length ? 'série 1' : 'hors sujet' })),
    ...QUESTIONS2.map((x) => ({ ...x, s: x.f.length ? 'série 2' : 'hors sujet' })),
    ...PIEGES.map((x) => ({ ...x, s: x.f.length ? 'série 2' : 'pièges' })),
    ...QUESTIONS3.map((x) => ({ ...x, s: x.f.length ? 'série 3' : 'pièges 3' })),
    ...QUESTIONS4.map((x) => ({ ...x, s: x.f.length ? 'série 4' : 'pièges 4' })),
  ];
  for (const x of series.filter((x) => x.l === l)) {
    let v = calculs.lire(x.q);
    if (!v) {
      encodeur ??= await ouvrirModele(nom, 4);
      v = await encodeur.vecteur(m.question + x.q);
      calculs.garder(x.q, v);
    }
    const r = ia.repondre(savoir, x.q, v);
    const article = (n) => x.a?.some((a) => n === a || n.startsWith(a + '.'));
    const bonne = (f) => (x.f ? x.f.includes(f.id) : f.c.some((c) => article(c.n)) && x.r.test(f.r));
    const attendue = !/hors|pièges/.test(x.s);
    const rang = attendue ? r.fiches.findIndex((y) => bonne(y.fiche)) : -1;
    // Note de la première réponse et écart avec la suivante, avant les seuils.
    const [n1, n2] = ia.noterFiches(savoir, x.q, v);
    const brut = r.genre === 'hors' ? null : [n1.score, n1.score - n2.score];
    const bon = attendue && bonne(n1.fiche);
    const etat =
      r.genre === 'sure' ? (rang === 0 ? 'juste' : 'FAUSSE') : rang >= 0 ? 'proposée' : attendue ? 'pas trouvée' : `refusée (${r.genre})`;
    const p = x.a?.length ? r.passages.findIndex((y) => article(y.titre.n)) : -2;
    const phrase = p >= 0 && r.passages.some((y) => article(y.titre.n) && x.r.test(y.lignes.join(' ')));
    lignes.push({
      l,
      s: x.s,
      q: x.q,
      etat,
      brut,
      bon,
      un: r.fiches[0]?.score ?? 0,
      ecart: (r.fiches[0]?.score ?? 0) - (r.fiches[1]?.score ?? 0),
      id: r.fiches[0]?.fiche.id,
      p,
      phrase,
    });
  }
}
const compter = (t) => t.reduce((a, x) => ({ ...a, [x.etat]: (a[x.etat] ?? 0) + 1 }), {});
for (const s of ['série 1', 'série 2', 'pièges', 'hors sujet', 'série 3', 'pièges 3', 'série 4', 'pièges 4'])
  console.log(nom, s, JSON.stringify(compter(lignes.filter((x) => x.s === s))));
const un = lignes.filter((x) => x.p !== -2);
console.log(
  nom,
  `passages (série 1, ${un.length}) : bon article premier ${un.filter((x) => x.p === 0).length}, parmi les 6 ${un.filter((x) => x.p >= 0).length}, avec la règle ${un.filter((x) => x.phrase).length}`,
);
if (detail)
  for (const x of lignes.filter((x) => !/juste|refusée/.test(x.etat)))
    console.log(`${x.etat.padEnd(11)} ${x.l} ${x.un.toFixed(3)} (+${x.ecart.toFixed(3)}) ${x.id} | ${x.q}`);
// Seuils : parmi les réponses qui ne sont pas les bonnes, les plus trompeuses ; puis ce que donnerait chaque seuil.
if (reste.includes('--seuils')) {
  const notes = lignes.filter((x) => x.brut);
  for (const x of notes
    .filter((x) => !x.bon)
    .sort((a, b) => b.brut[1] - a.brut[1])
    .slice(0, 14))
    console.log(`piège ${x.brut[0].toFixed(3)} (+${x.brut[1].toFixed(3)}) ${x.l} ${x.q}`);
  const [lo, hi, pas] = nom === 'petit' ? [0.89, 0.95, 0.01] : [0.56, 0.76, 0.02];
  for (let sur = lo; sur <= hi + 1e-9; sur += pas)
    console.log(
      sur.toFixed(2),
      [0.005, 0.01, 0.015, 0.02, 0.025, 0.03, 0.04, 0.05]
        .map((e) => {
          const pris = notes.filter((x) => x.brut[0] >= sur && x.brut[1] >= e);
          return `${e} : ${pris.filter((x) => x.bon).length}/${pris.filter((x) => !x.bon).length}`;
        })
        .join('   '),
    );
}
process.exit(0);
