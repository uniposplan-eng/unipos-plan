// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Très gros dossier (essai de la nuit du 2/11/2026) : 12 différentiels 30 mA, 160 circuits de
// prises, 30 coffrets divisionnaires (la moitié dans leur propre onglet) avec encore 60 circuits.
// Dessin de chaque coffret, numérotation, vérification RGIE, étiquettes, plan, impression A4 et A3,
// enregistrement puis réouverture : aucune exception, aucun nombre faux.
//
//   node outils/essai-gros-dossier.mjs

import { createServer } from 'vite';

const s = await createServer({ root: process.cwd(), logLevel: 'error', server: { middlewareMode: true } });
const L = (f) => s.ssrLoadModule(f);
const { nouveauDocument } = await L('/src/modele/document.ts');
const { versTexte, lireTexte } = await L('/src/modele/fichier.ts');
const { numeroter, numeroterNouveaux, numerosDifferentiels } = await L('/src/modele/numerotation.ts');
const { insererEnfant, insererEntre, reprendre, parcourir, modifierProprietes } = await L('/src/modele/arbre.ts');
const { listeCoffrets, prochaineMarque } = await L('/src/modele/coffrets.ts');
const { disposer, emplacementAccepte } = await L('/src/schema/disposition.ts');
const { dispositionContenuSvg } = await L('/src/schema/rendu-svg.ts');
const { ENTREES, instancier, appliquerDefauts, placesDe } = await L('/src/editeur/bibliotheque.ts');
const { REGLAGES_PAR_DEFAUT } = await L('/src/config/reglages.ts');
const { verifier } = await L('/src/verification/regles.ts');
const { construirePages, OPTIONS_PAR_DEFAUT, casesEtiquettes } = await L('/src/impression/pages.ts');
const { placables } = await L('/src/plan/symboles-plan.ts');

let g = 5;
const hasard = () => (g = (g * 16807) % 2147483647) / 2147483647;
const un = (l) => l[Math.floor(hasard() * l.length)];
const problemes = [];
const faux = (x) => /NaN|undefined|Infinity|\[object/.test(x);

function poser(racine, action, entree) {
  const nouveau = instancier(appliquerDefauts(entree, REGLAGES_PAR_DEFAUT.defauts));
  // Un coffret reçoit la marque libre suivante, comme le bouton « Nouveau coffret ».
  if (nouveau.type === 'tableau')
    nouveau.proprietes = { ...nouveau.proprietes, marque: prochaineMarque(racine), coffretSepare: hasard() < 0.5 };
  numeroterNouveaux(racine, [nouveau]);
  if (action.type === 'enfant') return insererEnfant(racine, action.parent, nouveau, action.index);
  if (action.type === 'entre') return insererEntre(racine, action.parent, action.enfant, nouveau);
  return reprendre(racine, action.parent, nouveau);
}
function ajouter(doc, id, parents, n) {
  const e = ENTREES.find((x) => x.id === id);
  let fait = 0;
  for (let i = 0; i < n * 4 && fait < n; i++) {
    const types = new Map();
    parcourir(doc.schema, (x) => types.set(x.id, x.type));
    const ok = disposer(doc.schema).emplacements.filter(
      (x) =>
        x.action.type === 'enfant' &&
        parents.includes(types.get(x.action.parent)) &&
        emplacementAccepte(x, placesDe(e), (e.modele.enfants?.length ?? 0) > 0, false),
    );
    if (!ok.length) break;
    doc.schema = poser(doc.schema, un(ok).action, e);
    fait++;
  }
  console.log(`${fait} × ${id}`);
}

const t0 = Date.now();
const doc = nouveauDocument({ differentiels30: 3 });
ajouter(doc, 'disjoncteur-differentiel-30', ['differentiel', 'tableau'], 9);
ajouter(doc, 'circuit-prises', ['differentiel'], 160);
ajouter(doc, 'disjoncteur-40', ['differentiel'], 30);
ajouter(doc, 'tableau-marque', ['disjoncteur'], 30);
ajouter(doc, 'circuit-prises', ['tableau', 'differentiel'], 60);
// Un nom de circuit très long sur chaque dixième disjoncteur.
let k = 0;
parcourir(doc.schema, (n) => {
  if (n.type === 'disjoncteur' && ++k % 10 === 0)
    doc.schema = modifierProprietes(doc.schema, n.id, {
      nom: 'Prises de la cuisine, plan de travail côté fenêtre, lave-vaisselle et frigo américain',
    });
});

const coffrets = listeCoffrets(doc.schema);
for (const c of coffrets) {
  const svg = dispositionContenuSvg(disposer(doc.schema, { nomsCircuits: true, coffret: c.id }));
  if (faux(svg)) problemes.push(`nombre faux dans le dessin du coffret ${c.nom}`);
}
const r = numeroter(doc.schema);
const vus = new Map();
parcourir(doc.schema, (n) => {
  const x = r.get(n.id);
  if (n.type === 'disjoncteur' && x?.porteLettre) vus.set(x.circuit, (vus.get(x.circuit) ?? 0) + 1);
});
const doubles = [...vus].filter(([, n]) => n > 1);
if (doubles.length) problemes.push(`repères de circuits en double : ${doubles.slice(0, 5).join(' ')}`);
numerosDifferentiels(doc.schema);
for (const nature of ['nouvelle', 'existante']) verifier(doc.schema, nature, 'actuel', doc.infos.reseau);
const cases = casesEtiquettes(doc.schema, r);
if (faux(JSON.stringify(cases))) problemes.push('nombre faux dans les étiquettes');
placables(doc.schema, [], r);
for (const format of ['A4', 'A3']) {
  const pages = construirePages(doc, { ...OPTIONS_PAR_DEFAUT, format, garde: true, plan: true, journal: true });
  if (pages.some((p) => faux(p.svg))) problemes.push(`nombre faux dans les pages ${format}`);
  console.log(`${format} : ${pages.length} pages`);
}
const texte = versTexte(doc);
if (versTexte(lireTexte(texte).document) !== texte) problemes.push('dossier changé après enregistrer / rouvrir');
console.log(
  `${vus.size} circuits, ${coffrets.length} onglets de coffrets, ${cases.length} groupes d’étiquettes, ${Math.round(texte.length / 1024)} ko, ${Date.now() - t0} ms`,
);
console.log(problemes.length ? problemes.join('\n') : 'Aucun problème.');
await s.close();
process.exitCode = problemes.length ? 1 : 0;
