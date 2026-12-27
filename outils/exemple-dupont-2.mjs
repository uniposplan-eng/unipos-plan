// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Exemple complet n° 2 des guides de l'onglet Extra (demande de l'utilisateur du 2/11/2026) : la
// deuxième maison de la famille Dupont (client inventé), en tétra (3 × 400 V + N), faite dans l'ordre
// inverse de la maison Dupont : d'abord le plan de position (prises, interrupteurs et lampes posés
// « à raccorder », repère « ? »), puis on les groupe en circuits avec « Attribuer à » (un 3D et
// ses lampes deviennent une seule ligne, A1), puis on finit le schéma (domotique, taque, borne,
// photovoltaïque). Les fonctions du programme lui-même (attribuer, assembler) font les circuits :
// le résultat est celui que l'électricien obtient.
// Règles de l'utilisateur : tout derrière des 30 mA (huit disjoncteurs au plus chacun), sauf la
// taque de cuisson laissée sur le 300 mA ; prises en parallèle ; domotique « comme Trikker » : les
// boutons-poussoirs sur la ligne de la sortie qu'ils commandent, puis le relais et la lampe.
//
//   node outils/exemple-dupont-2.mjs [dossier]   (écrit maison-dupont-2.unipos, -avant et -huit)

import path from 'node:path';
import { writeFile } from 'node:fs/promises';
import { createServer } from 'vite';

// Dossier de sortie au choix (essai sans toucher aux exemples) : node outils/exemple-dupont-2.mjs dossier
const dossier = path.resolve(process.argv[2] ?? 'src/guides/exemples');
const s = await createServer({ root: process.cwd(), logLevel: 'error', server: { middlewareMode: true } });
const { nouveauDocument, creerNoeud } = await s.ssrLoadModule('/src/modele/document.ts');
const { versTexte } = await s.ssrLoadModule('/src/modele/fichier.ts');
const { numeroter, numeroterNouveaux } = await s.ssrLoadModule('/src/modele/numerotation.ts');
const { parcourir } = await s.ssrLoadModule('/src/modele/arbre.ts');
const { nouvellePage } = await s.ssrLoadModule('/src/modele/plan.ts');
const { ENTREES, instancier, appliquerDefauts } = await s.ssrLoadModule('/src/editeur/bibliotheque.ts');
const { REGLAGES_PAR_DEFAUT } = await s.ssrLoadModule('/src/config/reglages.ts');
const { GROUPES_RACCORDER, NOUVEAU_DIFFERENTIEL, attribuer, assembler, circuitsExistants, differentielsPossibles } =
  await s.ssrLoadModule('/src/plan/raccorder.ts');
const { placables, accrocherAuMur, facteurSymboles } = await s.ssrLoadModule('/src/plan/symboles-plan.ts');
const reculMur = await (await import('./commun.mjs')).reculContreMur(s);
const { boitePage, ZONE_PLAN } = await s.ssrLoadModule('/src/plan/rendu.ts');

const DEFAUTS = REGLAGES_PAR_DEFAUT.defauts;
/** Élément de la bibliothèque du schéma, tel que le programme le pose (valeurs par défaut comprises). */
function bibliotheque(id) {
  const e = ENTREES.find((x) => x.id === id);
  if (!e) throw new Error(`bibliothèque : ${id}`);
  return instancier(appliquerDefauts(e, DEFAUTS));
}

// ----- 1. Document : client inventé, installateur inventé, réseau tétra -----
let doc = nouveauDocument({ polesPrincipal: 4, differentiels30: 1 });
Object.assign(doc.infos.client, {
  nom: 'Famille Dupont (client inventé)',
  adresse: { ...doc.infos.client.adresse, rue: 'Rue des Exemples', numero: '34', codePostal: '4000', commune: 'Liège' },
  telephone: '04 000 00 00',
});
Object.assign(doc.infos.installation, { memeAdresse: true, ean: '541400000000000034', nature: 'nouvelle' });
Object.assign(doc.infos.installateur, {
  nom: 'Électricité Exemple',
  qualite: 'Installateur électricien',
  adresse: { ...doc.infos.installateur.adresse, rue: 'Rue du Courant', numero: '1', codePostal: '4000', commune: 'Liège' },
});
Object.assign(doc.infos.reseau, { tension: '3 × 400 V + N ~ 50 Hz', schemaTerre: 'TT', priseTerre: 'Boucle de terre' });

// ----- 2. Plan : les murs, puis les symboles « à raccorder » -----
let k = 0;
const id = () => `m${++k}`;
const P = (x, y) => ({ x, y });
const mur = (x1, y1, x2, y2, epaisseur = 100) => ({ id: id(), type: 'mur', p1: P(x1, y1), p2: P(x2, y2), epaisseur, fleche: 0 });
const contour = () => [
  mur(300, 300, 9900, 300, 300),
  mur(9900, 300, 9900, 7400, 300),
  mur(9900, 7400, 300, 7400, 300),
  mur(300, 7400, 300, 300, 300),
];
const porte = (x1, y1, x2, y2, p = {}) => ({
  id: id(),
  type: 'porte',
  p1: P(x1, y1),
  p2: P(x2, y2),
  epaisseur: 100,
  modele: 'pivotante',
  sens: 'droite',
  retournee: false,
  ...p,
});
const fenetre = (x1, y1, x2, y2) => ({ id: id(), type: 'fenetre', p1: P(x1, y1), p2: P(x2, y2), epaisseur: 300 });
const texte = (x, y, t) => ({ id: id(), type: 'texte', position: P(x, y), texte: t, taille: 2, angle: 0 });

// Rez : bureau, salle à manger et cuisine en haut ; WC et buanderie, hall, séjour en bas ; dehors,
// le car-port (borne) et la terrasse.
const rez = doc.plan.pages[0];
rez.titre = 'Rez-de-chaussée';
rez.elements.push(
  ...contour(),
  mur(300, 3800, 9900, 3800),
  mur(3800, 300, 3800, 3800),
  mur(6600, 300, 6600, 3800),
  mur(2600, 3800, 2600, 7400),
  mur(5000, 3800, 5000, 7400),
  mur(300, 5400, 2600, 5400),
  porte(3400, 7400, 4300, 7400, { epaisseur: 300 }), // porte d'entrée
  porte(5000, 4600, 5000, 5400),
  porte(2600, 4200, 2600, 4900),
  porte(2600, 6000, 2600, 6700),
  porte(2800, 3800, 3600, 3800),
  porte(4000, 3800, 4800, 3800),
  porte(6600, 1500, 6600, 2300),
  porte(5600, 3800, 6400, 3800),
  porte(9900, 4800, 9900, 6200, { epaisseur: 300, modele: 'double' }), // porte-fenêtre vers la terrasse
  fenetre(1200, 300, 2800, 300),
  fenetre(4400, 300, 6000, 300),
  fenetre(7400, 300, 9000, 300),
  fenetre(6400, 7400, 8600, 7400),
  fenetre(300, 4300, 300, 4900),
  texte(2050, 1100, 'Bureau'),
  texte(5200, 1100, 'Salle à manger'),
  texte(8250, 1100, 'Cuisine'),
  texte(1450, 4150, 'WC'),
  texte(1500, 5960, 'Buanderie'),
  texte(3800, 5250, 'Hall'),
  texte(7400, 6700, 'Séjour'),
  texte(11800, 6000, 'Terrasse'),
  texte(11800, 1000, 'Car-port'),
);

// Étage : palier au milieu ; salle de bain et chambre 1 au-dessus ; chambres 2 et 3 en dessous.
const etage = nouvellePage('Étage');
etage.feuille = P(0, 0);
doc.plan.pages.push(etage);
etage.elements.push(
  ...contour(),
  mur(300, 3200, 9900, 3200),
  mur(300, 4400, 9900, 4400),
  mur(3600, 300, 3600, 3200),
  mur(5000, 4400, 5000, 7400),
  porte(2400, 3200, 3200, 3200),
  porte(4000, 3200, 4800, 3200),
  porte(3800, 4400, 4600, 4400),
  porte(5400, 4400, 6200, 4400),
  fenetre(1200, 300, 2400, 300),
  fenetre(6000, 300, 8400, 300),
  fenetre(1600, 7400, 3400, 7400),
  fenetre(6600, 7400, 8600, 7400),
  texte(1950, 1100, 'Salle de bain'),
  texte(6750, 1100, 'Chambre 1'),
  texte(8300, 3800, 'Palier'),
  texte(2000, 3800, 'Escalier'),
  texte(2650, 6700, 'Chambre 2'),
  texte(7450, 6700, 'Chambre 3'),
);

/** Symbole « à raccorder » (catégorie du plan), comme le programme le crée à la pose. */
const RACCORDER = new Map(GROUPES_RACCORDER.flatMap((g) => g.entrees).map((e) => [e.id, e]));
function L(idEntree) {
  const e = RACCORDER.get(`raccorder:${idEntree}`);
  if (!e) throw new Error(`à raccorder : ${idEntree}`);
  const n = creerNoeud(e.type, { ...e.proprietes });
  doc.plan.libres.push(n);
  return n;
}

const poser = (page, noeud, x, y, rotation = 0) =>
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
/** Symboles d'une page : [nœud, x, y, contre le mur le plus proche ?, quart de tour en plus]. */
function garnir(page, liste) {
  const index = new Map(placables(doc.schema, doc.plan.libres, numeroter(doc.schema)).map((p) => [p.noeud.id, p]));
  const murs = page.elements.filter((e) => e.type === 'mur');
  const f = facteurSymboles(page);
  for (const [n, x, y, auMur, tourner = 0] of liste) {
    if (!index.has(n?.id)) throw new Error(`pas à poser : ${n?.type}`);
    if (!auMur) poser(page, n, x, y, tourner);
    else {
      const a = accrocherAuMur(P(x, y), murs, 800, reculMur(index.get(n.id), f));
      poser(page, n, a.position.x, a.position.y, a.rotation + tourner);
    }
  }
}

// Rez : tout est posé « à raccorder ». Chaque groupe deviendra une ligne ou un circuit.
const R = {
  troisD: [L('va-et-vient'), L('permutateur'), L('va-et-vient'), L('point-lumineux'), L('point-lumineux')],
  sejour: [L('va-et-vient'), L('va-et-vient'), L('point-lumineux'), L('point-lumineux')],
  sam: [L('interrupteur'), L('point-lumineux')],
  cuisine: [L('interrupteur'), L('point-lumineux')],
  bureau: [L('interrupteur'), L('point-lumineux')],
  wc: [L('interrupteur'), L('point-lumineux')],
  buanderie: [L('interrupteur'), L('point-lumineux')],
  terrasse: [L('interrupteur'), L('point-lumineux-etanche'), L('point-lumineux-etanche')],
  prisesSejour: [L('prise-double'), L('prise'), L('prise-double'), L('prise'), L('prise')],
  prisesSam: [L('prise-double'), L('prise'), L('prise'), L('prise-double'), L('prise')],
  prisesCuisine: [L('prise-double'), L('prise-double'), L('prise-double')],
  laveVaisselle: [L('prise'), L('lave-vaisselle')],
  four: [L('prise'), L('four')],
  frigo: [L('prise'), L('frigo')],
  microOndes: [L('prise'), L('micro-ondes')],
  laveLinge: [L('prise'), L('lave-linge')],
  secheLinge: [L('prise'), L('seche-linge')],
  prisesExt: [L('prise-etanche'), L('prise-etanche')],
};
garnir(rez, [
  // Hall : le 3D (porte d'entrée, entre WC et buanderie, porte du séjour) et ses deux lampes.
  [R.troisD[0], 4600, 7300, true],
  [R.troisD[1], 2700, 5600, true],
  [R.troisD[2], 4900, 4300, true],
  [R.troisD[3], 3800, 4500],
  [R.troisD[4], 3800, 6050],
  // Séjour : 2D (porte du hall, porte-fenêtre) et deux lampes.
  [R.sejour[0], 5100, 5700, true],
  [R.sejour[1], 9800, 4400, true],
  [R.sejour[2], 6400, 5600],
  [R.sejour[3], 8400, 5600],
  [R.sam[0], 4900, 3700, true],
  [R.sam[1], 5200, 2000],
  [R.cuisine[0], 6700, 2600, true],
  [R.cuisine[1], 8250, 2000],
  [R.bureau[0], 2700, 3700, true],
  [R.bureau[1], 2050, 2000],
  [R.wc[0], 2500, 5100, true],
  [R.wc[1], 1450, 4650],
  [R.buanderie[0], 2500, 5800, true],
  [R.buanderie[1], 1450, 6450],
  [R.terrasse[0], 9800, 6600, true],
  [R.terrasse[1], 10600, 4400],
  [R.terrasse[2], 10600, 6800],
  // Prises.
  [R.prisesSejour[0], 5100, 6900, true],
  [R.prisesSejour[1], 9000, 7300, true],
  [R.prisesSejour[2], 6000, 7300, true],
  [R.prisesSejour[3], 5100, 4100, true],
  [R.prisesSejour[4], 8000, 3900, true],
  [R.prisesSam[0], 3900, 1500, true],
  [R.prisesSam[1], 6500, 3000, true],
  [R.prisesSam[2], 4900, 6800, true],
  [R.prisesSam[3], 400, 1500, true],
  [R.prisesSam[4], 3700, 2500, true],
  [R.prisesCuisine[0], 9800, 1000, true],
  [R.prisesCuisine[1], 9800, 2000, true],
  [R.prisesCuisine[2], 7600, 400, true],
  // Appareils : la prise contre le mur, l'appareil juste devant (assemblés ensuite).
  [R.laveVaisselle[0], 9800, 3000, true],
  [R.laveVaisselle[1], 9200, 3000],
  [R.four[0], 6900, 400, true],
  [R.four[1], 6900, 1000],
  [R.frigo[0], 6700, 3300, true],
  [R.frigo[1], 7300, 3300],
  [R.microOndes[0], 8000, 3700, true],
  [R.microOndes[1], 8000, 3100],
  [R.laveLinge[0], 1100, 7300, true],
  [R.laveLinge[1], 1100, 6800],
  [R.secheLinge[0], 1900, 7300, true],
  [R.secheLinge[1], 1900, 6800],
  [R.prisesExt[0], 10000, 7000, true],
  [R.prisesExt[1], 10000, 2600, true],
]);

// Étage : seulement les prises « à raccorder » (l'éclairage de l'étage est en domotique, dessinée
// dans le schéma puis posée par sa lettre).
const E = {
  prisesChambres: [L('prise-double'), L('prise-double'), L('prise'), L('prise-double'), L('prise'), L('prise')],
  prisesAutres: [L('prise-double'), L('prise'), L('prise'), L('prise-double'), L('prise')],
};
garnir(etage, [
  [E.prisesChambres[0], 3700, 1500, true],
  [E.prisesChambres[1], 9800, 800, true],
  [E.prisesChambres[2], 9800, 2600, true],
  [E.prisesChambres[3], 400, 5500, true],
  [E.prisesChambres[4], 2650, 7300, true],
  [E.prisesChambres[5], 4900, 6000, true],
  [E.prisesAutres[0], 5100, 6000, true],
  [E.prisesAutres[1], 9800, 6000, true],
  [E.prisesAutres[2], 7450, 7300, true],
  [E.prisesAutres[3], 400, 2500, true],
  [E.prisesAutres[4], 9200, 4300, true],
]);

// Date fixe : les images des guides et les dessins de référence ne changent pas à chaque fabrication.
doc.infos.version.date = '2026-11-02';
await writeFile(path.join(dossier, 'maison-dupont-2-avant.unipos'), versTexte(doc), 'utf8');

// ----- 3. Grouper : « Attribuer à » (et « Assembler » pour les appareils) -----
// Comme le bouton du programme : les symboles dans l'ordre de pose de la page.
const ordreDePose = (noeuds) => {
  const rang = new Map(doc.plan.pages.flatMap((p) => p.symboles.map((x) => x.noeudId)).map((x, i) => [x, i]));
  return noeuds.map((n) => n.id).sort((a, b) => rang.get(a) - rang.get(b));
};
const disjoncteurs = () => {
  const r = [];
  parcourir(doc.schema, (n) => n.type === 'disjoncteur' && r.push(n));
  return r;
};
/**
 * Nouveau circuit (sous le dernier 30 mA, ou le différentiel choisi dans « Sous le différentiel »),
 * nommé comme l'électricien le ferait ensuite.
 */
function nouveauCircuit(nom, noeuds, sous) {
  const avant = new Set(disjoncteurs().map((n) => n.id));
  doc = attribuer(doc, ordreDePose(noeuds), null, DEFAUTS, undefined, sous);
  const d = disjoncteurs().filter((n) => !avant.has(n.id));
  if (d.length !== 1) throw new Error(`nouveau circuit ${nom} : ${d.length}`);
  d[0].proprietes.nomCircuit = nom;
}
/** Ajouter à un circuit existant (par sa lettre). */
function dansCircuit(lettre, noeuds) {
  const c = circuitsExistants(doc.schema).find((x) => x.lettre === lettre);
  if (!c) throw new Error(`circuit ${lettre} absent`);
  doc = attribuer(doc, ordreDePose(noeuds), c.protectionId, DEFAUTS);
}
function assemblerPrise([prise, appareil]) {
  const avant = doc;
  doc = assembler(doc, [prise.id, appareil.id]);
  if (doc === avant) throw new Error(`assemblage refusé : ${appareil.proprietes.type}`);
}
const d300 = () => {
  let d;
  parcourir(doc.schema, (n) => n.type === 'differentiel' && Number(n.proprietes.sensibilite) === 300 && (d ??= n));
  return d;
};
/** Nouvel élément de la bibliothèque posé au bout du 300 mA (après ce qui y est déjà). */
function sur300(n) {
  numeroterNouveaux(doc.schema, [n]);
  d300().enfants.push(n);
  return n;
}

for (const g of [R.laveVaisselle, R.four, R.frigo, R.microOndes, R.laveLinge, R.secheLinge]) assemblerPrise(g);

// Premier 30 mA (D2) : huit circuits.
nouveauCircuit('Éclairage rez', R.troisD); // le 3D et ses deux lampes : une seule ligne, A1
for (const g of [R.sejour, R.sam, R.cuisine, R.bureau, R.wc, R.buanderie, R.terrasse]) dansCircuit('A', g);
nouveauCircuit('Prises séjour', R.prisesSejour);
nouveauCircuit('Prises salle à manger, hall et bureau', R.prisesSam);
nouveauCircuit('Prises plan de travail', R.prisesCuisine);
nouveauCircuit('Lave-vaisselle', [R.laveVaisselle[0]]);
nouveauCircuit('Four', [R.four[0]]);
nouveauCircuit('Frigo et micro-ondes', [R.frigo[0], R.microOndes[0]]);
nouveauCircuit('Lave-linge', [R.laveLinge[0]]);

// Le premier 30 mA a huit circuits : état gardé pour les images du guide.
// Date fixe : les images des guides et les dessins de référence ne changent pas à chaque fabrication.
doc.infos.version.date = '2026-11-02';
await writeFile(path.join(dossier, 'maison-dupont-2-huit.unipos'), versTexte(doc), 'utf8');
// Deuxième 30 mA (D3) : « Sous le différentiel » › « Nouveau différentiel 30 mA » au sèche-linge
// (pareil au premier, 4 pôles) ; les circuits suivants proposent ce dernier 30 mA.
nouveauCircuit('Sèche-linge', [R.secheLinge[0]], NOUVEAU_DIFFERENTIEL);
const d3 = differentielsPossibles(doc.schema).at(-1);
if (d3.repere !== 'D3' || d3.circuits.join() !== 'I') throw new Error(`D3 : ${d3.repere} ${d3.circuits}`);
nouveauCircuit('Prises extérieures', R.prisesExt);
nouveauCircuit('Prises chambres 1 et 2', E.prisesChambres);
nouveauCircuit('Prises chambre 3, salle de bain et palier', E.prisesAutres);

// ----- 4. Finir le schéma -----
// Domotique « comme Trikker » sur le deuxième 30 mA : un seul disjoncteur et un seul module (pas de
// circuit à part pour la carte, demande de l'utilisateur du 2/11) ; sur chaque ligne du module, les
// boutons-poussoirs, le relais et la lampe.
const trouverD3 = () => {
  let d;
  parcourir(doc.schema, (n) => n.id === d3.id && (d = n));
  return d;
};
const sorties = bibliotheque('circuit-domotique-sorties');
sorties.proprietes.nomCircuit = 'Éclairage étage (domotique)';
const module = sorties.enfants[0].enfants[0];
module.enfants = []; // la lampe X1 proposée sert à la façon « bus » : effacée ici
module.proprietes.commande = ''; // un seul module : pas de « Sorties 1 à 12 » au-dessus
const LIGNES = {
  palier: 'ligne-domotique-2bp',
  sdb: 'ligne-domotique-relais',
  ch1: 'ligne-domotique-2bp',
  ch2: 'ligne-domotique-relais',
  ch3: 'ligne-domotique-relais',
};
const D = {};
for (const [nom, entree] of Object.entries(LIGNES)) {
  const ligne = bibliotheque(entree);
  numeroterNouveaux(doc.schema, [ligne]);
  module.enfants.push(ligne);
  const boutons = [];
  let lampe;
  parcourir(ligne, (n) => (n.type === 'bouton-poussoir' ? boutons.push(n) : n.type === 'point-lumineux' && (lampe = n)));
  D[nom] = { boutons, lampe };
}
numeroterNouveaux(doc.schema, [sorties]);
trouverD3().enfants.push(sorties);

// Taque de cuisson en tétra, la seule laissée sur le 300 mA : « Circuit cuisinière », passé en
// 4 pôles, 20 A, câble 5G2,5.
const taque = sur300(bibliotheque('circuit-cuisiniere'));
Object.assign(taque.proprietes, { poles: 4, calibre: 20, nomCircuit: 'Taque de cuisson' });
Object.assign(taque.enfants[0].proprietes, { section: 2.5, nbConducteurs: 5 });
// Borne triphasée : elle arrive avec son propre 30 mA (type B).
const borne = sur300(bibliotheque('circuit-borne-tri'));
borne.enfants[0].proprietes.nomCircuit = 'Borne de recharge';
// Photovoltaïque triphasé derrière son propre 30 mA.
const d5 = sur300(bibliotheque('differentiel-30-4p'));
d5.enfants.push(bibliotheque('pv-triphase'));

// ----- 5. Poser sur le plan ce qui vient du schéma -----
const typeA = (type) => placables(doc.schema, doc.plan.libres, numeroter(doc.schema)).find((p) => p.noeud.type === type).noeud;
/** Symbole libre du plan (liaison équipotentielle…), sans lien avec le schéma. */
const libre = (type, proprietes) => {
  const n = creerNoeud(type, proprietes);
  doc.plan.libres.push(n);
  return n;
};
const appareilDe = (n) => {
  let a;
  parcourir(n, (x) => x.type === 'appareil' && (a = x));
  return a;
};
const borneRecharge = (() => {
  let b;
  parcourir(borne, (x) => x.type === 'borne-recharge' && (b = x));
  return b;
})();
// « Assembler » a refait les pages : les reprendre dans le dossier.
garnir(doc.plan.pages[0], [
  [typeA('compteur'), 400, 6500, true],
  [typeA('tableau'), 530, 5950, false, 90], // le coffret, le long du mur
  [typeA('terre'), 560, 7050, false, 90], // la terre, fil par le haut
  [appareilDe(taque), 8500, 400, true],
  [borneRecharge, 10000, 1500, true],
  // Point 19 du 15/12/2026 : onduleur au car-port ; liaisons équipotentielles au compteur, dans la
  // buanderie (16/12/2026 : souvent au garage ou à la cave).
  [typeA('onduleur'), 10000, 600, true],
  [libre('liaison-equipotentielle', { element: 'eau' }), 1000, 5500],
  [libre('liaison-equipotentielle', { element: 'gaz' }), 1900, 5500],
]);
garnir(doc.plan.pages[1], [
  [D.palier.boutons[0], 1200, 3300, true],
  [D.palier.boutons[1], 9800, 3800, true],
  [D.palier.lampe, 6900, 3800],
  [D.sdb.boutons[0], 2300, 3100, true],
  [D.sdb.lampe, 1950, 1900],
  [D.ch1.boutons[0], 4950, 3100, true],
  [D.ch1.boutons[1], 9800, 1700, true],
  [D.ch1.lampe, 6750, 1900],
  [D.ch2.boutons[0], 3650, 4500, true],
  [D.ch2.lampe, 2650, 5900],
  [D.ch3.boutons[0], 6350, 4500, true],
  [D.ch3.lampe, 7450, 5900],
  // Panneaux photovoltaïques sur le toit, dessinés à côté de l'étage.
  [typeA('panneau-solaire'), 10800, 1500],
]);

// ----- 6. Contrôles -----
const reperes = numeroter(doc.schema);
const aPoser = placables(doc.schema, doc.plan.libres, reperes);
const poses = new Set(doc.plan.pages.flatMap((p) => p.symboles.map((x) => x.noeudId)));
const oublies = aPoser.filter((p) => !poses.has(p.noeud.id));
if (oublies.length) console.log('PAS POSÉS :', oublies.map((p) => `${p.noeud.type} ${reperes.get(p.noeud.id)?.circuit ?? ''}`).join(', '));
if (doc.plan.libres.some((n) => n.proprietes.aRaccorder)) console.log('ENCORE À RACCORDER');
// Huit disjoncteurs au plus derrière chaque 30 mA ; rien d'autre que la taque et des 30 mA sur le 300 mA.
parcourir(doc.schema, (n) => {
  if (n.type !== 'differentiel') return;
  const lettres = n.enfants
    .filter((e) => e.type === 'disjoncteur')
    .map((e) => `${reperes.get(e.id)?.circuit} ${e.proprietes.nomCircuit ?? ''}`);
  const nom = Number(n.proprietes.sensibilite) === 300 ? '300 mA' : `30 mA (${n.enfants.length} dessous)`;
  console.log(`${nom} : ${lettres.join(' | ') || '-'}`);
});
for (const page of doc.plan.pages) {
  const b = boitePage(page);
  const l = ZONE_PLAN.A4.l * 50;
  const h = ZONE_PLAN.A4.h * 50;
  const dans = b.x >= 0 && b.y >= 0 && b.x + b.l <= l && b.y + b.h <= h;
  console.log(
    `${page.titre} : ${Math.round(b.l)} × ${Math.round(b.h)} mm, ${dans ? 'dans l’A4' : 'DÉPASSE l’A4'} (x ${Math.round(b.x)}, y ${Math.round(b.y)})`,
  );
}

// Date fixe : les images des guides et les dessins de référence ne changent pas à chaque fabrication.
doc.infos.version.date = '2026-11-02';
await writeFile(path.join(dossier, 'maison-dupont-2.unipos'), versTexte(doc), 'utf8');
await s.close();
console.log('Enregistré : maison-dupont-2.unipos, maison-dupont-2-avant.unipos et maison-dupont-2-huit.unipos');
