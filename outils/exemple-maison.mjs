// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Petite maison classique (sans domotique), schéma ET plan de position : exemple des guides de
// l'onglet Extra (schéma unifilaire, plan de position, étiquettes du coffret ; demande de
// l'utilisateur du 30/10/2026). Même maison que l'exemple domotique (exemple-domotique-plan.mjs).
//
//   node outils/exemple-maison.mjs "chemin du fichier.unipos"

import path from 'node:path';
import { writeFile } from 'node:fs/promises';
import { createServer } from 'vite';

const sortie = path.resolve(process.argv[2] ?? '../essais/Exemple maison classique.unipos');
const s = await createServer({ root: process.cwd(), logLevel: 'error', server: { middlewareMode: true } });
const { nouveauDocument, creerNoeud } = await s.ssrLoadModule('/src/modele/document.ts');
const { versTexte } = await s.ssrLoadModule('/src/modele/fichier.ts');
const { numeroter } = await s.ssrLoadModule('/src/modele/numerotation.ts');
const { placables, accrocherAuMur, facteurSymboles } = await s.ssrLoadModule('/src/plan/symboles-plan.ts');
const reculMur = await (await import('./commun.mjs')).reculContreMur(s);

const N = (type, p = {}, enfants = []) => creerNoeud(type, p, enfants);
const circuit = (nom, calibre, section, enfants) =>
  N('disjoncteur', { calibre, nomCircuit: nom }, [
    N('cable', { typeCable: 'XVB', section, nbConducteurs: 3, terre: true, pose: 'encastree' }, enfants),
  ]);

// ----- Schéma -----
const doc = nouveauDocument();
doc.infos.client.nom = 'Exemple : maison classique';
const d300 = doc.schema.enfants[0].enfants[0].enfants[0].enfants[0].enfants[1];
const S = {}; // symboles à poser sur le plan, par nom
const nomme = (nom, noeud) => (S[nom] = noeud);
// Hall : lampe commandée de deux endroits (2D) ; cuisine et WC : interrupteurs simples.
const lampeHall = nomme('lampe hall', N('point-lumineux'));
const vvPied = nomme('2D pied d’escalier', N('interrupteur', { type: 'va-et-vient' }, [lampeHall]));
const vvEntree = nomme('2D entrée', N('interrupteur', { type: 'va-et-vient' }, [vvPied]));
const lampeCuisine = nomme('lampe cuisine', N('point-lumineux'));
const intCuisine = nomme('interrupteur cuisine', N('interrupteur', { type: 'simple' }, [lampeCuisine]));
const lampeWc = nomme('lampe WC', N('point-lumineux'));
const intWc = nomme('interrupteur WC', N('interrupteur', { type: 'simple' }, [lampeWc]));
// Séjour : double allumage (deux lampes séparées) ; terrasse : deux lampes semi-étanches.
const lampeSejour = nomme('lampe séjour', N('point-lumineux'));
const lampeTable = nomme('lampe table', N('point-lumineux'));
const intSejour = nomme('double allumage séjour', N('interrupteur', { type: 'double-allumage' }, [lampeSejour, lampeTable]));
const lampesTerrasse = nomme('lampes terrasse', N('point-lumineux', { nombre: 2, semiEtanche: true }));
const intTerrasse = nomme('interrupteur terrasse', N('interrupteur', { type: 'simple' }, [lampesTerrasse]));
const prises = (nom, liste) => liste.map((nombre, i) => nomme(`${nom} ${i + 1}`, N('prise', nombre > 1 ? { nombre } : {})));
const prisesSejour = prises('prise séjour', [2, 1, 2, 1]);
const prisesCuisine = prises('prise cuisine', [2, 2, 1]);
const cuisiniere = nomme('cuisinière', N('appareil', { type: 'cuisiniere' }));
const laveVaisselle = nomme('lave-vaisselle', N('appareil', { type: 'lave-vaisselle' }));
d300.enfants.push(
  N('differentiel', { sensibilite: 30, typeDiff: 'A', calibre: 40, poles: 2 }, [
    circuit('Éclairage hall, cuisine, WC', 16, 1.5, [vvEntree, intCuisine, intWc]),
    circuit('Éclairage séjour, terrasse', 16, 1.5, [intSejour, intTerrasse]),
    circuit('Prises séjour', 20, 2.5, prisesSejour),
    circuit('Prises cuisine', 20, 2.5, prisesCuisine),
    circuit('Cuisinière', 32, 6, [cuisiniere]),
    circuit('Lave-vaisselle', 20, 2.5, [laveVaisselle]),
  ]),
);

// ----- Plan : maison de 10 × 8 m (mm, y vers le bas) -----
const page = doc.plan.pages[0];
let k = 0;
const id = () => `e${++k}`;
const P = (x, y) => ({ x, y });
const mur = (x1, y1, x2, y2, epaisseur = 300) => ({ id: id(), type: 'mur', p1: P(x1, y1), p2: P(x2, y2), epaisseur, fleche: 0 });
const murs = [
  mur(0, 0, 10000, 0),
  mur(10000, 0, 10000, 8000),
  mur(10000, 8000, 0, 8000),
  mur(0, 8000, 0, 0),
  mur(4000, 0, 4000, 8000, 100), // cuisine et hall | séjour
  mur(0, 4000, 4000, 4000, 100), // cuisine | hall
  mur(1500, 6000, 1500, 8000, 100), // WC
  mur(0, 6000, 1500, 6000, 100),
];
const porte = (x1, y1, x2, y2, epaisseur, p = {}) => ({
  id: id(),
  type: 'porte',
  p1: P(x1, y1),
  p2: P(x2, y2),
  epaisseur,
  modele: 'pivotante',
  sens: 'droite',
  retournee: false,
  ...p,
});
const fenetre = (x1, y1, x2, y2) => ({ id: id(), type: 'fenetre', p1: P(x1, y1), p2: P(x2, y2), epaisseur: 300 });
const texte = (x, y, t) => ({ id: id(), type: 'texte', position: P(x, y), texte: t, taille: 2, angle: 0 });
page.elements.push(
  ...murs,
  porte(2300, 8000, 3200, 8000, 300), // porte d'entrée
  porte(4000, 6000, 4000, 6900, 100),
  porte(2600, 4000, 3400, 4000, 100),
  porte(1500, 6500, 1500, 7200, 100),
  porte(10000, 3200, 10000, 4800, 300, { modele: 'double' }), // porte-fenêtre vers la terrasse
  fenetre(1000, 0, 2600, 0),
  fenetre(5800, 0, 8400, 0),
  fenetre(5800, 8000, 8400, 8000),
  texte(1500, 3300, 'Cuisine'),
  texte(2400, 5000, 'Hall'),
  texte(300, 7600, 'WC'),
  texte(7000, 7300, 'Séjour'),
  texte(11200, 1200, 'Terrasse'),
);

const index = new Map(placables(doc.schema, doc.plan.libres, numeroter(doc.schema)).map((p) => [p.noeud.id, p]));
const f = facteurSymboles(page);
const poser = (noeud, x, y, rotation = 0) =>
  page.symboles.push({
    id: id(),
    noeudId: noeud.id,
    position: P(x, y),
    rotation,
    texte: 'auto',
    miroirH: false,
    miroirV: false,
    couleur: '',
    verrouille: false,
  });
const contreLeMur = (noeud, x, y, choix = murs) => {
  const a = accrocherAuMur(P(x, y), choix, 800, reculMur(index.get(noeud.id), f));
  poser(noeud, a.position.x, a.position.y, a.rotation);
};
// Au plafond.
poser(lampeHall, 2750, 5600);
poser(lampeCuisine, 2000, 2000);
poser(lampeWc, 750, 7000);
poser(lampeSejour, 7000, 4000);
poser(lampeTable, 7000, 1800);
poser(lampesTerrasse, 10700, 2300);
poser(lampesTerrasse, 10700, 5700);
// Contre les murs.
const MURAUX = [
  [vvEntree, 3600, 7800, [murs[2]]],
  [vvPied, 3800, 4600],
  [intCuisine, 3900, 3300],
  [intWc, 1300, 6300],
  [intSejour, 4200, 7350],
  [intTerrasse, 9800, 5300],
  [prisesSejour[0], 4200, 2500],
  [prisesSejour[1], 6200, 7800],
  [prisesSejour[2], 9800, 1500],
  [prisesSejour[3], 9800, 6800],
  [prisesCuisine[0], 300, 1500],
  [prisesCuisine[1], 300, 3000],
  [prisesCuisine[2], 3200, 300],
  [cuisiniere, 2100, 3800, [murs[5]]],
  [laveVaisselle, 1200, 3800, [murs[5]]],
];
for (const [noeud, x, y, choix] of MURAUX) contreLeMur(noeud, x, y, choix);

await writeFile(sortie, versTexte(doc), 'utf8');
await s.close();
console.log(`Enregistré : ${sortie}`);
