// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Exemple complet n° 3 des guides de l'onglet Extra (demande de l'utilisateur du 2/11/2026) : les
// parties communes d'un petit immeuble (copropriété Lambert, client inventé), un autre bâtiment
// que la maison Dupont, pour montrer les circuits de commande : minuterie d'escalier et
// contacteur, thermostat et relais de la chaudière, horloge et contacteur du boiler,
// crépusculaire de l'éclairage extérieur, télérupteur commandé d'un autre disjoncteur, détecteur, horloge seule,
// éclairage de sécurité.
// Chaque commande est dessinée comme les circuits tout faits de la bibliothèque (Relais et
// contacteurs) : un circuit de commande qui porte la bobine, un circuit de puissance qui porte le
// contact du même repère (KM1, KA1…), reliés par une adresse (K1…).
//
//   node outils/exemple-lambert.mjs "chemin du fichier.unipos"
//   node outils/exemple-lambert.mjs - liste      (repères seulement, rien n'est enregistré)

import path from 'node:path';
import { writeFile } from 'node:fs/promises';
import { createServer } from 'vite';

const sortie = path.resolve(process.argv[2] && process.argv[2] !== '-' ? process.argv[2] : 'src/guides/exemples/immeuble-lambert.unipos');
const s = await createServer({ root: process.cwd(), logLevel: 'error', server: { middlewareMode: true } });
const { nouveauDocument, creerNoeud } = await s.ssrLoadModule('/src/modele/document.ts');
const { versTexte } = await s.ssrLoadModule('/src/modele/fichier.ts');
const { numeroter } = await s.ssrLoadModule('/src/modele/numerotation.ts');
const { nouvellePage } = await s.ssrLoadModule('/src/modele/plan.ts');
const { placables, accrocherAuMur, facteurSymboles, dessinerPose } = await s.ssrLoadModule('/src/plan/symboles-plan.ts');
const reculMur = await (await import('./commun.mjs')).reculContreMur(s);
const { boitePage, ZONE_PLAN } = await s.ssrLoadModule('/src/plan/rendu.ts');

const N = (type, p = {}, enfants = []) => creerNoeud(type, p, enfants);
const cable = (section, enfants, p = {}) =>
  N('cable', { typeCable: 'XVB', section, nbConducteurs: 3, terre: true, pose: 'encastree', ...p }, enfants);
const circuit = (nom, calibre, enfants) => N('disjoncteur', { calibre, nomCircuit: nom }, enfants);
const lampes = (n, p = {}) => Array.from({ length: n }, () => N('point-lumineux', p));
const diff30 = (enfants) => N('differentiel', { sensibilite: 30, typeDiff: 'A', calibre: 40, poles: 2 }, enfants);
/** Boutons-poussoirs en chaîne devant l'organe commandé (comme les circuits tout faits). */
const boutons = (n, suite, p = {}) => {
  for (let i = 0; i < n; i++) suite = N('bouton-poussoir', p, [suite]);
  return suite;
};
/** Ce qui commande (minuterie, thermostat, horloge…) : entrée de l'adresse. */
const commande = (type, adresse, enfants) => N('relais', { type, adresse, fonctionDomotique: 'entree' }, enfants);
/** Bobine (circuit de commande) et contact (circuit de puissance) d'un même relais ou contacteur. */
const bobine = (type, repere, adresse) => N('relais', { type, repere, adresse, fonctionDomotique: 'sortie', partie: 'bobine' });
const contact = (type, repere, adresse, enfants) =>
  N('relais', { type, repere, adresse, fonctionDomotique: 'sortie', partie: 'contact' }, enfants);

// ----- 1. Document : client inventé, installateur inventé -----
const doc = nouveauDocument();
const adresse = { rue: 'Rue des Exemples', numero: '30', boite: '', codePostal: '5000', commune: 'Namur' };
Object.assign(doc.infos.client, {
  nom: 'Copropriété Lambert, parties communes (client inventé)',
  adresse: { ...doc.infos.client.adresse, ...adresse },
  telephone: '081 00 00 00',
});
Object.assign(doc.infos.installation, { memeAdresse: true, ean: '541400000000000000', nature: 'nouvelle' });
Object.assign(doc.infos.installateur, {
  nom: 'Électricité Exemple',
  qualite: 'Installateur électricien',
  adresse: { ...doc.infos.installateur.adresse, rue: 'Rue du Courant', numero: '1', codePostal: '5000', commune: 'Namur' },
});
Object.assign(doc.infos.reseau, { tension: '230 V + N ~ 50 Hz', schemaTerre: 'TT', priseTerre: 'Boucle de terre' });

// ----- 2. Schéma unifilaire -----
const d300 = doc.schema.enfants[0].enfants[0].enfants[0].enfants[0].enfants[1];
d300.enfants.push(
  // Éclairage des communs.
  diff30([
    // Cage d'escalier sur 5 niveaux (cave, rez, 1er, 2e, 3e) : un bouton lumineux par niveau, qui
    // lance la minuterie ; la minuterie tient le contacteur KM1 le temps réglé, puis tout s'éteint.
    circuit('Cage d’escalier : boutons et minuterie', 10, [
      cable(1.5, [boutons(5, commande('minuterie', 'K1', [bobine('contacteur', 'KM1', 'K1')]), { lampeTemoin: true })]),
    ]),
    circuit('Cage d’escalier : 10 lampes', 16, [contact('contacteur', 'KM1', 'K1', [cable(1.5, lampes(10))])]),
    // Éclairage extérieur : le crépusculaire (cellule qui mesure la lumière) enclenche le contacteur
    // KM2 à la tombée de la nuit et le relâche au lever du jour. Pas d'horloge derrière lui : dessinés
    // à la suite, ils se lisaient comme « le crépusculaire alimente l'horloge » (remarque de
    // l'utilisateur du 2/11/2026).
    circuit('Éclairage extérieur : crépusculaire', 10, [
      cable(1.5, [commande('crepusculaire', 'K2', [bobine('contacteur', 'KM2', 'K2')])]),
    ]),
    circuit('Éclairage extérieur', 16, [
      // Deux appliques sur la façade, deux lampes le long de l'allée.
      contact('contacteur', 'KM2', 'K2', [
        cable(1.5, [...lampes(2, { semiEtanche: true, applique: true }), ...lampes(2, { semiEtanche: true })]),
      ]),
    ]),
    // Couloir des caves : télérupteur dont la commande est sur un autre disjoncteur (question de
    // l'utilisateur) : les trois boutons et la bobine sur E, le contact et les lampes sur F.
    circuit('Couloir des caves : boutons', 10, [cable(1.5, [boutons(3, bobine('telerupteur', 'KA1', 'K3'))])]),
    circuit('Couloir des caves : 3 lampes', 16, [contact('telerupteur', 'KA1', 'K3', [cable(1.5, lampes(3))])]),
    // Local vélos et poubelles : un détecteur de mouvement allume les deux lampes.
    circuit('Local vélos et poubelles', 16, [
      cable(1.5, [N('detecteur-mouvement', { technologie: 'IR' }, lampes(2, { semiEtanche: true }))]),
    ]),
    circuit('Prises des communs', 20, [cable(2.5, [N('prise', { nombre: 2 }), N('prise'), N('prise', { semiEtanche: true })])]),
  ]),
  // Chauffage, eau chaude et ventilation.
  diff30([
    // Chaudière collective : le thermostat du hall commande le relais KA2, dont le contact
    // alimente la chaudière et son circulateur.
    circuit('Chaudière : thermostat', 10, [cable(1.5, [commande('thermostat', 'K4', [bobine('relais', 'KA2', 'K4')])])]),
    circuit('Chaudière et circulateur', 16, [
      contact('relais', 'KA2', 'K4', [cable(1.5, [N('chaudiere', { energie: 'gaz-ventilateur' }), N('pompe')])]),
    ]),
    // Boiler : l'horloge (heures creuses) commande le contacteur KM3, qui coupe le boiler le jour.
    circuit('Boiler : horloge', 10, [commande('horaire', 'K5', [bobine('contacteur', 'KM3', 'K5')])]),
    circuit('Boiler', 20, [contact('contacteur', 'KM3', 'K5', [cable(2.5, [N('chauffe-eau')])])]),
    // Ventilation des caves : petit moteur, l'horloge le commande sans contacteur.
    circuit('Ventilation des caves', 16, [commande('horaire', '', [cable(1.5, [N('appareil', { type: 'ventilateur' })])])]),
    // Éclairage de sécurité : un bloc autonome par niveau, toujours sous tension (pas de commande).
    circuit('Éclairage de sécurité', 10, [cable(1.5, lampes(5, { secours: 'autonome' }))]),
    // Chaufferie et local compteurs : le même télérupteur que le couloir des caves, mais la commande
    // et la puissance sur le MÊME disjoncteur (demande de l'utilisateur du 2/11/2026) : deux lignes
    // partent du disjoncteur, l'une vers les boutons et la bobine KA3, l'autre vers le contact KA3 et
    // les lampes.
    circuit('Chaufferie et local compteurs', 16, [
      cable(1.5, [boutons(4, bobine('telerupteur', 'KA3', 'K6'))]),
      contact('telerupteur', 'KA3', 'K6', [cable(1.5, lampes(3))]),
    ]),
  ]),
);

// Contrôle en texte : la lettre de chaque circuit, les repères des lampes et des boutons.
const reperes = numeroter(doc.schema);
const lignes = [];
const tour = (n) => {
  const r = reperes.get(n.id);
  if (n.type === 'disjoncteur') lignes.push(`\n${r?.circuit ?? '?'} ${n.proprietes.nomCircuit} :`);
  else if (r?.numero) lignes.push(` ${n.type}${n.proprietes.type ? `(${n.proprietes.type})` : ''}=${r.circuit}${r.numero}`);
  else if (n.type === 'relais') lignes.push(` ${n.proprietes.type}${n.proprietes.repere ? ' ' + n.proprietes.repere : ''}`);
  n.enfants.forEach(tour);
};
tour(doc.schema);
console.log(lignes.join(''));

// ----- 3. Plan de position : sous-sol, rez-de-chaussée, puis les trois paliers sur une page -----
// Chaque page dans la feuille A4 à 1:50 (13,85 × 7,75 m). Immeuble de 10 × 6,5 m : la cage
// d'escalier à gauche ; les appartements ont chacun leur compteur et leur dossier (ils ne sont pas
// dans les communs : seulement leur porte et leur nom sur le plan).
doc.plan.libres.push(N('parlophone')); // platine de rue à l'entrée, posée sans circuit
const aPoser = placables(doc.schema, doc.plan.libres, reperes);
/** Symbole libre du plan (liaison équipotentielle…), sans lien avec le schéma. */
const libre = (type, proprietes) => {
  const n = N(type, proprietes);
  doc.plan.libres.push(n);
  return n;
};
/** Nœuds d'un circuit dans l'ordre du schéma (« B » : B1 à B10), ou d'un type sans circuit. */
const de = (type, circuit = '') => aPoser.filter((p) => p.noeud.type === type && p.circuit === circuit).map((p) => p.noeud);
const un = (type, circuit = '') => de(type, circuit)[0];
const A = de('bouton-poussoir', 'A');
const B = de('point-lumineux', 'B');
const D = de('point-lumineux', 'D');
const E = de('bouton-poussoir', 'E');
const F = de('point-lumineux', 'F');
const G = de('point-lumineux', 'G');
const H = de('prise', 'H');
const SECOURS = de('point-lumineux', 'N');
const O = de('bouton-poussoir', 'O');
const OL = de('point-lumineux', 'O');

let k = 0;
const id = () => `l${++k}`;
const P = (x, y) => ({ x, y });
const mur = (x1, y1, x2, y2, epaisseur = 100) => ({ id: id(), type: 'mur', p1: P(x1, y1), p2: P(x2, y2), epaisseur, fleche: 0 });
const contour = (x1, y1, x2, y2) => [
  mur(x1, y1, x2, y1, 300),
  mur(x2, y1, x2, y2, 300),
  mur(x2, y2, x1, y2, 300),
  mur(x1, y2, x1, y1, 300),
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
/** Cage d'escalier : deux volées côte à côte, palier de repos en haut. */
const volees = (x, y1, y2) => [
  { id: id(), type: 'escalier', p1: P(x + 600, y2), p2: P(x + 600, y1), largeur: 900 },
  { id: id(), type: 'escalier', p1: P(x + 1600, y1), p2: P(x + 1600, y2), largeur: 900 },
];
const texte = (x, y, t) => ({ id: id(), type: 'texte', position: P(x, y), texte: t, taille: 2, angle: 0 });
const index = new Map(aPoser.map((p) => [p.noeud.id, p]));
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
/**
 * Symboles d'une page : [nœud, x, y, contre le mur le plus proche ?, quart de tour en plus].
 * « droit » à la place de true : l'appareil reste droit (chaudière, thermostat, bloc de secours…)
 * et touche le mur par son bord (remarque de l'utilisateur du 2/11/2026 : symboles mal orientés
 * ou dans le mur).
 */
function garnir(page, liste) {
  const murs = page.elements.filter((e) => e.type === 'mur');
  const f = facteurSymboles(page);
  for (const [n, x, y, auMur, tourner = 0] of liste) {
    if (!n?.id) throw new Error(`symbole inconnu en ${x}, ${y}`);
    if (!auMur) poser(page, n, x, y, tourner);
    else if (auMur === 'droit') {
      const a = accrocherAuMur(P(x, y), murs, 800, 0);
      const t = (a.rotation * Math.PI) / 180;
      const vers = { x: Math.round(Math.cos(t)), y: Math.round(Math.sin(t)) };
      const essai = { id: 'essai', noeudId: n.id, position: a.position, rotation: tourner, texte: 'auto', miroirH: false, miroirV: false };
      const coins = dessinerPose(essai, index.get(n.id), f, '').coins;
      // Avancée du dessin vers le mur : on le recule d'autant, plus 3 cm d'air.
      const avance = -Math.min(...coins.map((c) => (c.x - a.position.x) * vers.x + (c.y - a.position.y) * vers.y));
      poser(page, n, a.position.x + vers.x * (avance + 30), a.position.y + vers.y * (avance + 30), tourner);
    } else {
      const a = accrocherAuMur(P(x, y), murs, 800, reculMur(index.get(n.id), f));
      poser(page, n, a.position.x, a.position.y, a.rotation + tourner);
    }
  }
}

// Sous-sol : cage, couloir des caves en L, quatre caves, chaufferie, local compteurs.
const sousSol = doc.plan.pages[0];
sousSol.titre = 'Sous-sol';
sousSol.elements.push(
  ...contour(300, 300, 10300, 6800),
  mur(2800, 300, 2800, 3800), // cage | couloir
  mur(300, 3800, 10300, 3800), // cage, caves | chaufferie, local compteurs
  mur(2800, 1800, 7300, 1800), // couloir | caves 1 à 3
  mur(7300, 1800, 7300, 3800), // cave 3 | couloir
  mur(8800, 1800, 8800, 3800), // couloir | cave 4
  mur(8800, 1800, 10300, 1800),
  mur(4300, 1800, 4300, 3800),
  mur(5800, 1800, 5800, 3800),
  mur(5300, 3800, 5300, 6800), // chaufferie | local compteurs
  porte(2800, 700, 2800, 1500),
  porte(3200, 1800, 3900, 1800, { retournee: true }), // portes des caves, ouvertes vers la cave
  porte(4700, 1800, 5400, 1800, { retournee: true }),
  porte(6200, 1800, 6900, 1800, { retournee: true }),
  porte(8800, 2400, 8800, 3100),
  porte(1500, 3800, 2300, 3800, { retournee: true }), // chaufferie, depuis la cage
  porte(7650, 3800, 8450, 3800), // local compteurs, depuis le couloir
  porte(5300, 5650, 5300, 6250), // chaufferie | local compteurs
  ...volees(450, 1300, 3000),
  texte(5000, 650, 'Couloir des caves'),
  texte(3550, 2800, 'Cave 1'),
  texte(5050, 2800, 'Cave 2'),
  texte(6550, 2800, 'Cave 3'),
  texte(9550, 3450, 'Cave 4'),
  texte(2800, 5300, 'Chaufferie'),
  texte(7800, 5600, 'Local compteurs'),
);
garnir(sousSol, [
  [B[0], 1550, 800],
  [B[1], 1550, 3400],
  [A[0], 2700, 2000, true],
  [SECOURS[0], 2200, 400, 'droit'],
  [F[0], 4000, 1300],
  [F[1], 6800, 1300],
  [F[2], 8050, 2700],
  [E[0], 2950, 1650, true],
  [E[1], 10150, 1100, true],
  [E[2], 7400, 3300, true],
  [un('appareil', 'M'), 9600, 400, 'droit'],
  [un('chaudiere', 'J'), 900, 6550, 'droit'],
  [un('pompe', 'J'), 1900, 6550, 'droit'],
  [un('chauffe-eau', 'L'), 3700, 6550, 'droit'],
  [H[1], 400, 4800, true],
  [un('tableau'), 5430, 5000, false, 90],
  [un('terre'), 5460, 6450, false, 90],
  [un('compteur'), 5400, 4300, true],
  [O[0], 2450, 3950, true], // chaufferie, à la porte de la cage
  [O[1], 5150, 5450, true], // chaufferie, à la porte du local compteurs
  [O[2], 5450, 5450, true], // local compteurs, à la porte de la chaufferie (entre coffret et porte)
  [O[3], 8600, 3950, true], // local compteurs, à la porte du couloir
  [OL[0], 1600, 5000],
  [OL[1], 4000, 5000],
  [OL[2], 7800, 4800],
  // Liaisons équipotentielles (point 19 du 15/12/2026) : eau et gaz au local compteurs (16/12/2026).
  [libre('liaison-equipotentielle', { element: 'gaz' }), 8200, 6300],
  [libre('liaison-equipotentielle', { element: 'eau' }), 6800, 6300],
]);

// Rez-de-chaussée : cage, hall d'entrée, local vélos et poubelles, un appartement ; dehors à droite.
const rez = nouvellePage('Rez-de-chaussée');
rez.feuille = P(0, 0);
doc.plan.pages.push(rez);
rez.elements.push(
  ...contour(300, 300, 10300, 6800),
  mur(2800, 300, 2800, 3800),
  mur(300, 3800, 2800, 3800),
  mur(2800, 2300, 10300, 2300), // hall | appartement, local vélos
  mur(6800, 2300, 6800, 6800), // appartement | local vélos
  porte(10300, 800, 10300, 1800, { epaisseur: 300, modele: 'double', retournee: true }), // entrée de l'immeuble
  porte(2800, 900, 2800, 1700),
  porte(4000, 2300, 4900, 2300, { retournee: true }),
  porte(7300, 2300, 8200, 2300, { retournee: true }),
  porte(10300, 4600, 10300, 5600, { epaisseur: 300 }), // local vélos, vers l'allée
  fenetre(3800, 6800, 5800, 6800),
  fenetre(1000, 6800, 2200, 6800),
  ...volees(450, 1300, 3000),
  texte(6000, 1300, 'Hall d’entrée'),
  texte(3800, 5000, 'Appartement 0.1'),
  texte(8550, 4300, 'Local vélos'),
  texte(8550, 4700, 'et poubelles'),
  texte(12000, 1300, 'Entrée'),
  texte(12000, 5000, 'Allée'),
);
garnir(rez, [
  [B[2], 1550, 800],
  [B[3], 8500, 1300], // dans le hall
  [SECOURS[1], 9500, 400, 'droit'], // à côté de la sortie, contre le mur du haut (pas dans le coin)
  [A[1], 10150, 2050, true],
  [un('relais', 'J'), 8000, 450, 'droit'], // thermostat du hall
  [H[0], 3300, 400, true],
  [un('detecteur-mouvement', 'G'), 6900, 3000, 'droit'],
  [G[0], 8550, 3300],
  [G[1], 8550, 5900],
  [D[0], 10500, 450, true],
  [D[1], 10500, 2600, true],
  [D[2], 12500, 3600],
  [D[3], 12500, 6200],
  [un('relais', 'D'), 10500, 3300, 'droit', 90], // crépusculaire, couché le long de la façade
  [H[2], 10450, 4100, true],
  [doc.plan.libres[0], 10450, 2050, true], // parlophone : platine de rue
]);

// Étages : les trois paliers côte à côte (même dessin), deux appartements par étage.
const etages = nouvellePage('1er, 2e et 3e étages');
etages.feuille = P(0, 0);
doc.plan.pages.push(etages);
['1er', '2e', '3e'].forEach((nom, i) => {
  const x = i * 4500;
  etages.elements.push(
    ...contour(x + 300, 300, x + 4300, 6300),
    mur(x + 2300, 300, x + 2300, 3000), // mur le long de l'escalier, ouvert sur le palier
    porte(x + 700, 6300, x + 1600, 6300, { epaisseur: 300, retournee: true }),
    porte(x + 2900, 6300, x + 3800, 6300, { epaisseur: 300, retournee: true }),
    ...volees(x + 300, 1300, 3000),
    texte(x + 3300, 4700, `Palier ${nom}`),
    texte(x + 1150, 5900, `App. ${i + 1}.1`),
    texte(x + 3350, 5900, `App. ${i + 1}.2`),
  );
  garnir(etages, [
    [B[4 + 2 * i], x + 1300, 800],
    [B[5 + 2 * i], x + 2300, 5000],
    [A[2 + i], x + 2400, 2700, true],
    [SECOURS[2 + i], x + 4200, 3900, 'droit'],
  ]);
});

// Contrôles : chaque symbole posé, et chaque page dans sa feuille A4 à 1:50.
const poses = new Set(doc.plan.pages.flatMap((p) => p.symboles.map((x) => x.noeudId)));
const oublies = aPoser.filter((p) => !poses.has(p.noeud.id));
if (oublies.length) console.log('PAS POSÉS :', oublies.map((p) => `${p.noeud.type} ${p.circuit}`).join(', '));
for (const page of doc.plan.pages) {
  const b = boitePage(page);
  const l = ZONE_PLAN.A4.l * 50;
  const h = ZONE_PLAN.A4.h * 50;
  const dans = b.x >= 0 && b.y >= 0 && b.x + b.l <= l && b.y + b.h <= h;
  console.log(
    `${page.titre} : ${Math.round(b.l)} × ${Math.round(b.h)} mm, ${dans ? 'dans l’A4' : 'DÉPASSE l’A4'} (x ${Math.round(b.x)}, y ${Math.round(b.y)})`,
  );
}

if (process.argv[3] !== 'liste') {
  // Date fixe : les images des guides et les dessins de référence ne changent pas à chaque fabrication.
  doc.infos.version.date = '2026-11-02';
  await writeFile(sortie, versTexte(doc), 'utf8');
  console.log(`\nEnregistré : ${sortie}`);
}
await s.close();
