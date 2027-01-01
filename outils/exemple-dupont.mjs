// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Exemple complet n° 1 des guides de l'onglet Extra (demande de l'utilisateur du 2/11/2026) : la
// maison de la famille Dupont (client inventé), maison traditionnelle en monophasé, faite dans
// l'ordre d'un électricien : Document, schéma unifilaire complet (cuisine équipée, extérieur,
// photovoltaïque, borne de recharge, éclairage du rez en domotique), puis plan de position sur deux
// pages (rez et étage), chacune dans la feuille A4 à 1:50 sans dépasser.
// Domotique avec le bus à part (façon préférée de l’utilisateur) : les boutons-poussoirs sont
// sur le bus (un câble TGGF qui passe par tous), reliés à leur sortie par une adresse (X1…) ; les
// sorties portent le relais et les lampes. Pas de nom de pièce sur les boutons : leur repère suffit.
//
//   node outils/exemple-dupont.mjs "chemin du fichier.unipos"

import path from 'node:path';
import { writeFile } from 'node:fs/promises';
import { createServer } from 'vite';

const sortie = path.resolve(process.argv[2] ?? 'src/guides/exemples/maison-dupont.unipos');
const s = await createServer({ root: process.cwd(), logLevel: 'error', server: { middlewareMode: true } });
const { nouveauDocument, creerNoeud } = await s.ssrLoadModule('/src/modele/document.ts');
const { versTexte } = await s.ssrLoadModule('/src/modele/fichier.ts');
const { numeroter } = await s.ssrLoadModule('/src/modele/numerotation.ts');
const { nouvellePage } = await s.ssrLoadModule('/src/modele/plan.ts');
const { ENTREES, instancier } = await s.ssrLoadModule('/src/editeur/bibliotheque.ts');
const { placables, accrocherAuMur, facteurSymboles } = await s.ssrLoadModule('/src/plan/symboles-plan.ts');
const reculMur = await (await import('./commun.mjs')).reculContreMur(s);
const { boitePage, ZONE_PLAN } = await s.ssrLoadModule('/src/plan/rendu.ts');

const N = (type, p = {}, enfants = []) => creerNoeud(type, p, enfants);
const cable = (section, enfants, p = {}) =>
  N('cable', { typeCable: 'XVB', section, nbConducteurs: 3, terre: true, pose: 'encastree', ...p }, enfants);
const circuit = (nom, calibre, section, enfants) => N('disjoncteur', { calibre, nomCircuit: nom }, [cable(section, enfants)]);
const bibliotheque = (id) => instancier(ENTREES.find((e) => e.id === id).modele);
const lampe = (p = {}) => N('point-lumineux', p);
const prises = (liste, p = {}) => liste.map((nombre) => N('prise', nombre > 1 ? { nombre, ...p } : { ...p }));
/** Appareil branché sur sa propre prise (cordon ondulé sur le schéma, un seul symbole sur le plan). */
const priseAppareil = (type, p = {}) => N('prise', p, [N('appareil', { type })]);
/** Appareil raccordé par une boîte de raccordement (taque de cuisson). */
const boiteAppareil = (type) => N('boite', {}, [N('appareil', { type })]);
const simple = (charge) => N('interrupteur', { type: 'simple' }, [charge]);
const vaEtVient = (charge) => N('interrupteur', { type: 'va-et-vient' }, [N('interrupteur', { type: 'va-et-vient' }, [charge])]);
const diff30 = (enfants) => N('differentiel', { sensibilite: 30, typeDiff: 'A', calibre: 40, poles: 2 }, enfants);

// ----- 1. Document : client inventé, installateur inventé -----
const doc = nouveauDocument();
const adresse = { rue: 'Rue des Exemples', numero: '12', boite: '', codePostal: '5000', commune: 'Namur' };
Object.assign(doc.infos.client, {
  nom: 'Famille Dupont (client inventé)',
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
// Comme sur chantier (remarque de l'utilisateur du 2/11/2026) : le 300 mA en tête, puis toute
// l’installation derrière des 30 mA, huit disjoncteurs au plus chacun, sauf la taque de
// cuisson, laissée sur le 300 mA. Les prises d'un circuit sont en parallèle : chacune part du câble
// et a son numéro (I1, I2…).
const d300 = doc.schema.enfants[0].enfants[0].enfants[0].enfants[0].enfants[1];
const S = {}; // nœuds à poser sur le plan, par nom
const nomme = (nom, n) => (S[nom] = n);
const lesPrises = (nom, liste, p = {}) => prises(liste, p).map((x, i) => nomme(`${nom} ${i + 1}`, x));

const sdb = [
  nomme('int sdb', simple(nomme('lampe sdb', lampe()))),
  nomme('int miroir', simple(nomme('lampe miroir', lampe()))),
  ...lesPrises('prise sdb', [2]),
];

// Domotique de l'éclairage du rez : la carte (son alimentation), le bus des boutons-poussoirs
// d'un côté (un câble TGGF qui passe par tous les boutons, chacun relié à sa sortie par une
// adresse X1…), les sorties de l'autre (relais KA, puis les lampes).
const SORTIES = [
  // [nom, lampe, nombre de boutons (0 : détecteur)]
  ['hall', lampe(), 2],
  ['sejour', lampe({ nombre: 2 }), 2],
  ['sam', lampe(), 1],
  ['cuisine', lampe({ nombre: 4, type: 'led' }), 2],
  ['wc', lampe(), 1],
  ['buanderie', lampe(), 1],
  ['terrasse', lampe({ nombre: 2, semiEtanche: true }), 1],
  ['car-port', lampe({ semiEtanche: true }), 0],
];
const boutons = {};
const entrees = [];
const sorties = SORTIES.map(([nom, charge, n], i) => {
  const adresse = `X${i + 1}`;
  nomme(`lampe ${nom}`, charge);
  const commande = { adresse, fonctionDomotique: 'entree' };
  boutons[nom] = n
    ? Array.from({ length: n }, () => N('bouton-poussoir', commande))
    : [N('detecteur-mouvement', { technologie: 'IR', ...commande })];
  entrees.push(...boutons[nom]);
  return N('relais', { type: 'relais', adresse, fonctionDomotique: 'sortie' }, [charge]);
});

// Étage : éclairage traditionnel (interrupteurs).
const lampesEtage = ['chambre 1', 'chambre 2', 'chambre 3', 'bureau'].map((p) => [p, nomme(`lampe ${p}`, lampe())]);
const eclairageEtage = [
  nomme('2D palier', vaEtVient(nomme('lampe palier', lampe()))),
  ...lampesEtage.map(([p, l]) => nomme(`int ${p}`, simple(l))),
];

const borne = bibliotheque('circuit-borne-a');
borne.enfants[0].proprietes.nomCircuit = 'Borne de recharge';
const pv = bibliotheque('pv-3kva');
d300.enfants.push(
  diff30([
    circuit('Salle de bain', 20, 2.5, sdb),
    circuit('Lave-linge', 20, 2.5, [nomme('lave-linge', priseAppareil('lave-linge'))]),
    circuit('Sèche-linge', 20, 2.5, [nomme('seche-linge', priseAppareil('seche-linge'))]),
    circuit('Lave-vaisselle', 20, 2.5, [nomme('lave-vaisselle', priseAppareil('lave-vaisselle'))]),
    circuit('Four', 20, 2.5, [nomme('four', priseAppareil('four'))]),
    circuit('Frigo et congélateur', 20, 2.5, [nomme('frigo', priseAppareil('frigo')), nomme('congélateur', priseAppareil('congelateur'))]),
    circuit('Prises plan de travail', 20, 2.5, lesPrises('prise cuisine', [2, 2, 2])),
    circuit('Prises extérieures', 20, 2.5, lesPrises('prise ext', [1, 1], { semiEtanche: true })),
  ]),
  diff30([
    circuit('Carte domotique', 10, 1.5, [
      N('module', { nom: 'Module domotique', commande: 'Alimentation de la carte', symboleEntree: 'AC' }),
    ]),
    circuit('Bus des boutons-poussoirs', 10, 1.5, [
      N('module', { nom: 'Alimentation', sorties: ['Bus'], symboleEntree: 'AC', symboleSorties: 'DC' }, [
        N('cable', { typeCable: 'TGGF 1×4×0,8', nbConducteurs: '', terre: false, section: '', pose: 'encastree' }, entrees),
      ]),
    ]),
    circuit('Éclairage rez (domotique)', 16, 1.5, [N('module', { nom: 'Module domotique', commande: 'Sorties 1 à 8' }, sorties)]),
    circuit('Éclairage étage', 16, 1.5, eclairageEtage),
    circuit('Prises séjour', 20, 2.5, lesPrises('prise séjour', [2, 1, 2, 1, 1])),
    circuit('Prises salle à manger et hall', 20, 2.5, lesPrises('prise sam', [2, 1, 1])),
    circuit('Prises chambres', 20, 2.5, lesPrises('prise chambres', [2, 1, 2, 1, 2, 1])),
    circuit('Prises bureau et palier', 20, 2.5, lesPrises('prise bureau', [2, 2, 1])),
  ]),
  circuit('Taque de cuisson', 32, 6, [nomme('taque', boiteAppareil('cuisiniere'))]),
  borne,
  diff30([pv]),
);

// Tous les nœuds à poser sur le plan, avec leur repère (ex. « G1 »).
const reperes = numeroter(doc.schema);
const aPoser = placables(doc.schema, doc.plan.libres, reperes);
if (process.argv[3] === 'liste') {
  for (const p of aPoser)
    console.log(p.noeud.type, p.noeud.proprietes.type ?? '', reperes.get(p.noeud.id)?.circuit ?? '', reperes.get(p.noeud.id)?.numero ?? '');
  await s.close();
  process.exit(0);
}

// ----- 3. Plan de position : deux pages, chacune dans la feuille A4 à 1:50 (13,85 × 7,75 m) -----
let k = 0;
const id = () => `d${++k}`;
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
/** Symboles d'une page : [nom ou nœud, x, y, contre le mur le plus proche ?, quart de tour en plus]. */
function garnir(page, liste) {
  const murs = page.elements.filter((e) => e.type === 'mur');
  const f = facteurSymboles(page);
  for (const [nom, x, y, auMur, tourner = 0] of liste) {
    const n = typeof nom === 'string' ? S[nom] : nom;
    if (!n?.id) throw new Error(`symbole inconnu : ${nom}`);
    if (!auMur) poser(page, n, x, y, tourner);
    else {
      const a = accrocherAuMur(P(x, y), murs, 800, reculMur(index.get(n.id), f));
      poser(page, n, a.position.x, a.position.y, a.rotation + tourner);
    }
  }
}
const typeA = (type) => aPoser.find((p) => p.noeud.type === type).noeud;
/** Symbole libre du plan (liaison équipotentielle…), sans lien avec le schéma. */
const libre = (type, proprietes) => {
  const n = creerNoeud(type, proprietes);
  doc.plan.libres.push(n);
  return n;
};

// Rez-de-chaussée : maison de 9,6 × 7,1 m ; dehors, à droite, le car-port et la terrasse.
const rez = doc.plan.pages[0];
rez.titre = 'Rez-de-chaussée';
rez.elements.push(
  ...contour(),
  mur(4300, 300, 4300, 7400), // cuisine et hall | salle à manger et séjour
  mur(300, 3600, 4300, 3600), // cuisine | hall
  mur(1800, 3600, 1800, 7400), // WC et buanderie | hall
  mur(300, 5300, 1800, 5300), // WC | buanderie
  porte(2600, 7400, 3500, 7400, { epaisseur: 300 }), // porte d'entrée
  porte(4300, 5000, 4300, 5900),
  porte(2800, 3600, 3600, 3600),
  porte(1800, 4000, 1800, 4700),
  porte(1800, 6000, 1800, 6700),
  porte(4300, 1500, 4300, 2300),
  porte(9900, 4600, 9900, 6200, { epaisseur: 300, modele: 'double' }), // porte-fenêtre vers la terrasse
  fenetre(1200, 300, 2600, 300),
  fenetre(6000, 300, 8400, 300),
  fenetre(6000, 7400, 8400, 7400),
  texte(1300, 1900, 'Cuisine'),
  texte(3000, 6300, 'Hall'),
  texte(3300, 4500, 'Escalier'),
  texte(1050, 4900, 'WC'),
  texte(1200, 5900, 'Buanderie'),
  texte(7200, 1300, 'Salle à manger'),
  texte(7200, 6600, 'Séjour'),
  texte(12000, 6000, 'Terrasse'),
  texte(12000, 1000, 'Car-port'),
);
garnir(rez, [
  // Buanderie : arrivée, coffret, terre, machines.
  [typeA('compteur'), 400, 6500, true],
  [typeA('tableau'), 530, 5950, false, 90], // le coffret, le long du mur
  [typeA('terre'), 560, 7050, false, 90], // la terre, fil par le haut
  ['lave-linge', 1000, 7300, true],
  ['seche-linge', 1700, 7000, true],
  ['lampe buanderie', 1050, 6450],
  [boutons.buanderie[0], 1700, 5500, true],
  // Cuisine équipée.
  // Éclairage LED de la cuisine : les 4 spots posés (point 19 du 15/12/2026).
  ['lampe cuisine', 1300, 1300],
  ['lampe cuisine', 3300, 1300],
  ['lampe cuisine', 1300, 2600],
  ['lampe cuisine', 3300, 2600],
  [boutons.cuisine[0], 3700, 3500, true],
  [boutons.cuisine[1], 4200, 2700, true],
  ['prise cuisine 1', 400, 900, true],
  ['prise cuisine 2', 400, 2000, true],
  ['lave-vaisselle', 400, 2900, true],
  ['prise cuisine 3', 3000, 400, true],
  ['taque', 3500, 400, true],
  ['four', 4000, 400, true],
  ['frigo', 800, 3500, true],
  ['congélateur', 1400, 3500, true],
  // Hall et WC.
  ['lampe hall', 3000, 5300],
  [boutons.hall[0], 3800, 7300, true],
  [boutons.hall[1], 1900, 4400, true],
  ['prise sam 1', 4200, 6800, true],
  ['lampe wc', 1050, 4400],
  [boutons.wc[0], 1700, 5000, true],
  // Salle à manger et séjour.
  ['lampe sam', 7000, 1900],
  [boutons.sam[0], 4400, 1200, true],
  ['prise sam 2', 5200, 400, true],
  ['prise sam 3', 9300, 400, true],
  ['lampe sejour', 6200, 5300],
  ['lampe sejour', 8200, 5300],
  [boutons.sejour[0], 4400, 6200, true],
  [boutons.sejour[1], 9800, 4300, true],
  ['prise séjour 1', 5200, 7300, true],
  ['prise séjour 2', 9000, 7300, true],
  ['prise séjour 3', 9800, 7000, true],
  ['prise séjour 4', 4400, 4200, true],
  ['prise séjour 5', 9800, 2800, true],
  // Dehors : terrasse et car-port.
  [boutons.terrasse[0], 9800, 6600, true],
  ['lampe terrasse', 10500, 4400],
  ['lampe terrasse', 10500, 6800],
  ['prise ext 1', 10000, 7000, true],
  ['prise ext 2', 10000, 3900, true],
  [borne.enfants[0].enfants[0].enfants[0], 10000, 1500, true],
  [boutons['car-port'][0], 10000, 2700, true],
  ['lampe car-port', 11700, 2000],
  // Photovoltaïque : onduleur au car-port (point 19 du 15/12/2026).
  [typeA('onduleur'), 10000, 600, true],
  // Liaisons équipotentielles : eau au WC, gaz à la cuisine (point 19 du 15/12/2026).
  // Eau et gaz au compteur (16/12/2026 : souvent au garage ou à la cave ; ici, la buanderie).
  [libre('liaison-equipotentielle', { element: 'eau' }), 800, 5450],
  [libre('liaison-equipotentielle', { element: 'gaz' }), 1500, 6200],
]);

// Étage : couloir au milieu (palier) ; salle de bain et chambre 1 au-dessus ; bureau, chambres 2 et 3 en dessous.
const etage = nouvellePage('Étage');
etage.feuille = P(0, 0);
doc.plan.pages.push(etage);
etage.elements.push(
  ...contour(),
  mur(300, 3200, 9900, 3200),
  mur(300, 4400, 9900, 4400),
  mur(3600, 300, 3600, 3200),
  mur(3600, 4400, 3600, 7400),
  mur(6800, 4400, 6800, 7400),
  porte(2400, 3200, 3200, 3200),
  porte(4000, 3200, 4800, 3200),
  porte(2400, 4400, 3200, 4400),
  porte(4000, 4400, 4800, 4400),
  porte(7200, 4400, 8000, 4400),
  fenetre(1200, 300, 2400, 300),
  fenetre(6000, 300, 8400, 300),
  fenetre(1200, 7400, 2600, 7400),
  fenetre(4600, 7400, 6000, 7400),
  fenetre(7600, 7400, 9000, 7400),
  texte(1300, 1300, 'Salle de bain'),
  texte(6700, 1300, 'Chambre 1'),
  texte(6700, 3800, 'Palier'),
  texte(1000, 3800, 'Escalier'),
  texte(1900, 6800, 'Bureau'),
  texte(5200, 6800, 'Chambre 2'),
  texte(8350, 6800, 'Chambre 3'),
);
garnir(etage, [
  ['lampe sdb', 1950, 1900],
  ['int sdb', 2100, 3100, true],
  ['lampe miroir', 500, 1700],
  ['int miroir', 1500, 3100, true],
  ['prise sdb 1', 400, 2700, true],
  ['lampe chambre 1', 6750, 1900],
  ['int chambre 1', 5000, 3100, true],
  ['prise chambres 1', 3700, 1500, true],
  ['prise chambres 2', 9800, 1200, true],
  ['prise chambres 3', 9800, 2600, true],
  ['lampe palier', 5000, 3800],
  ['2D palier', 2000, 3300, true],
  [S['2D palier'].enfants[0], 8500, 3300, true],
  ['lampe bureau', 1950, 5900],
  ['int bureau', 2200, 4500, true],
  ['prise bureau 1', 400, 5200, true],
  ['prise bureau 2', 400, 6600, true],
  ['prise bureau 3', 3500, 6000, true],
  ['lampe chambre 2', 5200, 5900],
  ['int chambre 2', 4950, 4500, true],
  ['prise chambres 4', 3700, 6000, true],
  ['prise chambres 5', 6700, 6000, true],
  ['lampe chambre 3', 8350, 5900],
  ['int chambre 3', 8150, 4500, true],
  ['prise chambres 6', 9800, 6000, true],
  // Panneaux photovoltaïques sur le toit, dessinés à côté de l'étage.
  [typeA('panneau-solaire'), 10800, 1500],
]);

// Contrôles : chaque symbole posé, et chaque page dans sa feuille A4 à 1:50.
const poses = new Set(doc.plan.pages.flatMap((p) => p.symboles.map((x) => x.noeudId)));
const oublies = aPoser.filter((p) => !poses.has(p.noeud.id));
if (oublies.length) console.log('PAS POSÉS :', oublies.map((p) => `${p.noeud.type} ${reperes.get(p.noeud.id)?.circuit ?? ''}`).join(', '));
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
await writeFile(sortie, versTexte(doc), 'utf8');
await s.close();
console.log(`Enregistré : ${sortie}`);
