// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Petite maison en domotique, schéma ET plan de position, dessinée comme le RGIE le décrit
// (Livre 1, 2.13 J et 3.1.2.1 ; demande de l'utilisateur du 30/10/2026) :
// - chaque sortie de la carte alimente ses lampes (C2, C3…), sans relais dessiné ;
// - les boutons-poussoirs sont dessinés normalement (petit rond du RGIE), sur le câble du bus,
//   reliés à leur sortie par une adresse (X1…) ; sur le plan, chacun porte le repère de la lampe
//   qu'il commande, comme un interrupteur. Bouton à deux touches : deux adresses (« X1, X5 »), les
//   deux repères sur le plan. Les unités de commande ne servent pas pour les boutons (décision de
//   l'utilisateur du 30/10/2026 : illisible avec un clavier à plusieurs touches).
//
//   node outils/exemple-domotique-plan.mjs "chemin du fichier.unipos"

import path from 'node:path';
import { writeFile } from 'node:fs/promises';
import { createServer } from 'vite';

const sortie = path.resolve(process.argv[2] ?? '../essais/Exemple domotique sur le plan.unipos');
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

/** Sorties de la carte : adresse, pièce, nombre de lampes, réglages. */
const SORTIES = [
  ['X1', 'Hall', 1, {}],
  ['X2', 'Séjour', 2, {}],
  ['X3', 'Cuisine', 1, {}],
  ['X4', 'WC', 1, {}],
  ['X5', 'Terrasse', 2, { semiEtanche: true }],
];
/** Commandes : nom, adresses (une par touche). La porte d'entrée a deux touches : hall et terrasse. */
const COMMANDES_BUS = [
  ['Porte d’entrée', 'X1, X5'],
  ['Pied d’escalier', 'X1'],
  ['Séjour', 'X2'],
  ['Salle à manger', 'X2'],
  ['Cuisine', 'X3'],
  ['WC', 'X4', 'détection'],
  ['Terrasse', 'X5'],
];

const doc = nouveauDocument();
doc.infos.client.nom = 'Exemple : domotique sur le plan de position';
const d300 = doc.schema.enfants[0].enfants[0].enfants[0].enfants[0].enfants[1];
const lampes = {};
const unites = COMMANDES_BUS.map(([nom, adresse, detection]) => {
  const touches = adresse.split(',').length;
  const u = detection
    ? N('detecteur-mouvement', { adresse, fonctionDomotique: 'entree' })
    : N('bouton-poussoir', { nom, adresse, contacts: touches, fonctionDomotique: 'entree' });
  return [u, nom, detection];
});
const lignes = SORTIES.map(([adresse, piece, nombre, p]) => {
  return (lampes[piece] = N('point-lumineux', { nombre, ...p, adresse, fonctionDomotique: 'sortie' }));
});
d300.enfants.push(
  N('differentiel', { sensibilite: 30, typeDiff: 'A', calibre: 40, poles: 2 }, [
    circuit('Carte domotique', 10, 1.5, [
      N('module', { nom: 'Module domotique', commande: 'Alimentation de la carte', symboleEntree: 'AC' }),
    ]),
    circuit('Alimentation du bus', 10, 1.5, [
      N('module', { nom: 'Alimentation', sorties: ['Bus'], symboleEntree: 'AC', symboleSorties: 'DC' }, [
        N(
          'cable',
          { typeCable: 'TGGF 1×4×0,8', nbConducteurs: '', section: '', terre: false, pose: 'encastree' },
          unites.map(([u]) => u),
        ),
      ]),
    ]),
    circuit('Éclairage, sorties 1 à 5', 16, 1.5, [N('module', { nom: 'Module domotique', commande: 'Sorties 1 à 5' }, lignes)]),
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
  texte(1000, 3300, 'Cuisine'),
  texte(2400, 5000, 'Hall'),
  texte(300, 7600, 'WC'),
  texte(7000, 7300, 'Séjour'),
  texte(11200, 1200, 'Terrasse'),
);

// Symboles : lampes au plafond (au centre de leur place), commandes contre le mur.
const reperes = numeroter(doc.schema);
const index = new Map(placables(doc.schema, doc.plan.libres, reperes).map((p) => [p.noeud.id, p]));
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
poser(lampes.Hall, 2750, 5600);
poser(lampes['Séjour'], 5800, 3000);
poser(lampes['Séjour'], 8200, 5000);
poser(lampes.Cuisine, 2000, 2000);
poser(lampes.WC, 750, 7300);
poser(lampes.Terrasse, 10700, 2300);
poser(lampes.Terrasse, 10700, 5700);
const COMMANDES = {
  'Porte d’entrée': [3600, 7800, [murs[2]]], // à côté de la porte, sur la façade
  'Pied d’escalier': [3800, 4600],
  Séjour: [4200, 7350],
  'Salle à manger': [9800, 2600],
  Cuisine: [3900, 3300],
  Terrasse: [9800, 5300],
};
for (const [u, nom, detection] of unites) {
  // Le détecteur du WC est au plafond, au-dessus de la porte.
  if (detection) poser(u, 1000, 6500);
  else contreLeMur(u, ...COMMANDES[nom]);
}

await writeFile(sortie, versTexte(doc), 'utf8');
await s.close();
console.log(`Enregistré : ${sortie}`);
