// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Mini maison d'essai « alarme, incendie et réseau » (sa demande du 16/12/2026 : « pas un truc
// extravagant », pour voir si tout rentre et comment ça pourrait être fait). Client inventé. Rez :
// garage (compteurs, coffret, centrales), cuisine, séjour ; étage : deux chambres, bureau. Sur le plan :
// centrale d'alarme, centrale incendie, centrale RJ45 au garage, deuxième centrale RJ45 (switch) au
// bureau reliée en UTP, enregistreur vidéo au bureau sur sa prise, codeurs, détecteurs de mouvement,
// contacts, bris de verre, sirènes, détecteurs incendie, caméras, prises RJ45, liaisons eau et gaz.
// Détecteurs de mouvement d'alarme (« detecteur-intrusion », pas celui du RGIE qui allume une lampe),
// tournés vers la pièce depuis leur coin.
//
//   node outils/exemple-alarme.mjs sortie.unipos
import path from 'node:path';
import { writeFile } from 'node:fs/promises';
import { createServer } from 'vite';

const sortie = path.resolve(process.argv[2] ?? 'maison-alarme.unipos');
const s = await createServer({ root: process.cwd(), logLevel: 'error', server: { middlewareMode: true } });
const { nouveauDocument, creerNoeud } = await s.ssrLoadModule('/src/modele/document.ts');
const { versTexte } = await s.ssrLoadModule('/src/modele/fichier.ts');
const { numeroter } = await s.ssrLoadModule('/src/modele/numerotation.ts');
const { nouvellePage } = await s.ssrLoadModule('/src/modele/plan.ts');
const { placables, accrocherAuMur, facteurSymboles } = await s.ssrLoadModule('/src/plan/symboles-plan.ts');
const reculMur = await (await import('./commun.mjs')).reculContreMur(s);
const { boitePage, ZONE_PLAN } = await s.ssrLoadModule('/src/plan/rendu.ts');
const { metreDuDossier } = await s.ssrLoadModule('/src/materiel/dossier.ts');
const { manquantsSurLePlan } = await s.ssrLoadModule('/src/materiel/longueurs.ts');
const { verifierPlan } = await s.ssrLoadModule('/src/plan/verifier-plan.ts');

const N = (type, p = {}, enfants = []) => creerNoeud(type, p, enfants);
const cable = (section, enfants) => N('cable', { typeCable: 'XVB', section, nbConducteurs: 3, terre: true, pose: 'encastree' }, enfants);
const circuit = (nom, calibre, section, enfants) => N('disjoncteur', { calibre, nomCircuit: nom }, [cable(section, enfants)]);
const S = {};
const nomme = (nom, n) => (S[nom] = n);
const lampe = (nom) => nomme(`lampe ${nom}`, N('point-lumineux'));
const simple = (nom) => nomme(`int ${nom}`, N('interrupteur', { type: 'simple' }, [lampe(nom)]));
const prises = (nom, liste) => liste.map((nombre, i) => nomme(`prise ${nom} ${i + 1}`, N('prise', nombre > 1 ? { nombre } : {})));

// ----- Dossier -----
const doc = nouveauDocument();
Object.assign(doc.infos.client, {
  nom: 'Maison d’essai alarme et réseau (client inventé)',
  adresse: { ...doc.infos.client.adresse, rue: 'Rue des Essais', numero: '3', codePostal: '5000', commune: 'Namur' },
});
Object.assign(doc.infos.installation, { memeAdresse: true, nature: 'nouvelle' });
Object.assign(doc.infos.reseau, { tension: '230 V + N ~ 50 Hz', schemaTerre: 'TT', priseTerre: 'Boucle de terre' });

// ----- Schéma : éclairage et prises (les centrales ne vont jamais sur le schéma) -----
const d300 = doc.schema.enfants[0].enfants[0].enfants[0].enfants[0].enfants[1];
d300.enfants.push(
  N('differentiel', { sensibilite: 30, typeDiff: 'A', calibre: 40, poles: 2 }, [
    circuit('Éclairage rez', 16, 1.5, [simple('garage'), simple('cuisine'), simple('séjour')]),
    circuit('Prises rez', 20, 2.5, [...prises('garage', [1]), ...prises('cuisine', [2, 2]), ...prises('séjour', [2, 1, 2])]),
    circuit('Éclairage étage', 16, 1.5, [simple('chambre 1'), simple('chambre 2'), simple('bureau')]),
    // La prise de l'enregistreur vidéo est une prise comme une autre (sa remarque du 16/12/2026).
    circuit('Prises étage', 20, 2.5, [...prises('chambres', [2, 2]), ...prises('bureau', [2, 1])]),
  ]),
);
const reperes = numeroter(doc.schema);
const aPoser = placables(doc.schema, doc.plan.libres, reperes);
const index = new Map(aPoser.map((p) => [p.noeud.id, p]));
const typeA = (type) => aPoser.find((p) => p.noeud.type === type).noeud;

// ----- Plan -----
let k = 0;
const id = () => `d${++k}`;
const P = (x, y) => ({ x, y });
const mur = (x1, y1, x2, y2, epaisseur = 100) => ({ id: id(), type: 'mur', p1: P(x1, y1), p2: P(x2, y2), epaisseur, fleche: 0 });
const contour = () => [
  mur(300, 300, 8300, 300, 300),
  mur(8300, 300, 8300, 6300, 300),
  mur(8300, 6300, 300, 6300, 300),
  mur(300, 6300, 300, 300, 300),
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
/** [nom ou nœud, x, y, contre le mur le plus proche ?, quart de tour en plus]. */
function garnir(page, liste) {
  const murs = page.elements.filter((e) => e.type === 'mur');
  const f = facteurSymboles(page);
  for (const [nom, x, y, auMur, tourner = 0] of liste) {
    const n = typeof nom === 'string' ? S[nom] : nom;
    if (!n?.id) throw new Error(`symbole inconnu : ${nom}`);
    if (!auMur) poser(page, n, x, y, tourner);
    else {
      if (!index.has(n.id)) for (const p of placables(doc.schema, doc.plan.libres, reperes)) index.set(p.noeud.id, p);
      const a = accrocherAuMur(P(x, y), murs, 800, reculMur(index.get(n.id), f));
      poser(page, n, a.position.x, a.position.y, a.rotation + tourner);
    }
  }
}
const libre = (type, proprietes = {}) => {
  const n = creerNoeud(type, proprietes);
  doc.plan.libres.push(n);
  return n;
};

// Rez : garage en bas à gauche, cuisine en haut à gauche, séjour à droite.
const rez = doc.plan.pages[0];
rez.titre = 'Rez-de-chaussée';
rez.elements.push(
  ...contour(),
  mur(3300, 300, 3300, 6300), // garage et cuisine | séjour
  mur(300, 3300, 3300, 3300), // cuisine | garage
  porte(3300, 1400, 3300, 2200), // cuisine | séjour
  porte(3300, 4400, 3300, 5200), // garage | séjour
  porte(5200, 6300, 6100, 6300, { epaisseur: 300 }), // porte d'entrée
  porte(700, 6300, 2900, 6300, { epaisseur: 300, modele: 'aucune' }), // porte de garage
  porte(8300, 2000, 8300, 3600, { epaisseur: 300, modele: 'double' }), // porte-fenêtre du séjour
  fenetre(1000, 300, 2400, 300),
  fenetre(4600, 300, 6800, 300),
  texte(1800, 1300, 'Cuisine'),
  texte(2600, 4300, 'Garage'),
  texte(5800, 3600, 'Séjour'),
);
garnir(rez, [
  // Garage : compteur, coffret, terre, eau et gaz au compteur.
  [typeA('compteur'), 400, 3800, true],
  [typeA('tableau'), 530, 4400, false, 90],
  [typeA('terre'), 560, 5900, false, 90],
  [libre('liaison-equipotentielle', { element: 'eau' }), 1000, 3600],
  [libre('liaison-equipotentielle', { element: 'gaz' }), 1800, 3600],
  ['lampe garage', 1800, 5300],
  ['int garage', 3200, 4100, true],
  ['prise garage 1', 3200, 5700, true],
  ['lampe cuisine', 1800, 2000],
  ['int cuisine', 3200, 2500, true],
  ['prise cuisine 1', 400, 1200, true],
  ['prise cuisine 2', 400, 2400, true],
  ['lampe séjour', 5800, 2600],
  ['int séjour', 6400, 6200, true],
  ['prise séjour 1', 3400, 1000, true],
  ['prise séjour 2', 8200, 1000, true],
  ['prise séjour 3', 8200, 5200, true],
]);
// Centrales au garage, à côté du coffret (sa remarque du 16/12/2026).
garnir(rez, [
  [libre('centrale', { systeme: 'alarme', liaison: '' }), 1400, 4300],
  [libre('centrale', { systeme: 'incendie', liaison: '' }), 1400, 4800],
  [libre('centrale', { systeme: 'reseau', liaison: '' }), 900, 5400],
  // Alarme : un câble chacun jusqu'à la centrale.
  // Numéroteur téléphonique (transmetteur) à côté de la centrale.
  [libre('parlophone', { type: 'numeroteur' }), 2450, 4750],
  [libre('codeur'), 2500, 3450],
  [libre('codeur'), 4800, 6150],
  [libre('detecteur-intrusion', { zone: 'divergent' }), 2900, 5900, false, 225],
  [libre('detecteur-intrusion', { zone: 'divergent' }), 600, 600, false, 45],
  [libre('detecteur-intrusion', { zone: 'divergent' }), 7900, 5900, false, 225],
  [libre('contact-securite', { type: 'magnetique' }), 5650, 6000],
  [libre('contact-securite', { type: 'magnetique' }), 1800, 6000],
  [libre('contact-securite', { type: 'magnetique' }), 8000, 2800],
  [libre('detecteur-vibrations', { type: 'bris-de-verre' }), 5700, 600],
  [libre('source-sonore', { type: 'sirene' }), 3400, 2700, true], // contre le mur, côté séjour
  [libre('source-sonore', { type: 'sirene', autonome: true }), 8600, 4800, true], // dehors, contre la façade, sur batterie
  // Incendie : un câble chacun jusqu'à la centrale incendie.
  [libre('detecteur-incendie', { type: 'chaleur' }), 1000, 2000],
  [libre('detecteur-incendie', { type: 'fumee' }), 5800, 4600],
  [libre('detecteur-incendie', { type: 'chaleur' }), 2500, 5300],
  // Réseau : prises RJ45 jusqu'à la centrale RJ45 ; caméras jusqu'à l'enregistreur (étage).
  [libre('prise-data', { texte: 'RJ45' }), 3400, 3300, true],
  [libre('prise-data', { texte: 'RJ45' }), 8200, 4400, true],
  [libre('camera', { type: 'exterieur' }), 6300, 6800],
  [libre('camera', { type: 'exterieur' }), 1800, 6800],
  [libre('camera', { type: 'exterieur' }), 8800, 1500],
]);

// Étage : deux chambres en haut, bureau en bas.
const etage = nouvellePage('Étage');
etage.feuille = P(0, 0);
doc.plan.pages.push(etage);
etage.elements.push(
  ...contour(),
  mur(4300, 300, 4300, 4300),
  mur(300, 4300, 8300, 4300),
  porte(3400, 4300, 4100, 4300),
  porte(4500, 4300, 5200, 4300),
  fenetre(1400, 300, 3000, 300),
  fenetre(5600, 300, 7200, 300),
  fenetre(3600, 6300, 5600, 6300),
  texte(2300, 1300, 'Chambre 1'),
  texte(6300, 1300, 'Chambre 2'),
  texte(1800, 5300, 'Bureau et palier'),
);
garnir(etage, [
  ['lampe chambre 1', 2300, 2300],
  ['int chambre 1', 3000, 4200, true],
  ['prise chambres 1', 400, 2000, true],
  ['lampe chambre 2', 6300, 2300],
  ['int chambre 2', 5500, 4200, true],
  ['prise chambres 2', 8200, 2000, true],
  ['lampe bureau', 4300, 5300],
  ['int bureau', 2700, 4400, true],
  ['prise bureau 1', 400, 5300, true],
  ['prise bureau 2', 7200, 6200, true], // celle de l'enregistreur vidéo
]);
garnir(etage, [
  // Bureau : switch (deuxième centrale RJ45, reliée à celle du garage en UTP) et enregistreur vidéo.
  [libre('centrale', { systeme: 'reseau', liaison: 'utp' }), 6000, 5600],
  [libre('centrale', { systeme: 'video', liaison: '' }), 6900, 5000],
  [libre('prise-data', { texte: 'RJ45' }), 400, 1200, true],
  [libre('prise-data', { texte: 'RJ45' }), 8200, 1200, true],
  [libre('prise-data', { texte: 'RJ45' }), 400, 4700, true],
  [libre('detecteur-intrusion', { zone: 'peu-divergent' }), 700, 6050],
  [libre('detecteur-incendie', { type: 'fumee' }), 2300, 3300],
  [libre('detecteur-incendie', { type: 'fumee' }), 6300, 3300],
  [libre('detecteur-incendie', { type: 'fumee' }), 3200, 5400],
  [libre('camera', { type: 'dome' }), 7800, 4800],
]);

// ----- Contrôles -----
const poses = new Set(doc.plan.pages.flatMap((p) => p.symboles.map((x) => x.noeudId)));
const oublies = aPoser.filter((p) => !poses.has(p.noeud.id));
if (oublies.length) console.log('PAS POSÉS :', oublies.map((p) => p.noeud.type).join(', '));
for (const page of doc.plan.pages) {
  const b = boitePage(page);
  const dans = b.x >= 0 && b.y >= 0 && b.x + b.l <= ZONE_PLAN.A4.l * 50 && b.y + b.h <= ZONE_PLAN.A4.h * 50;
  console.log(`${page.titre} : ${Math.round(b.l)} × ${Math.round(b.h)} mm, ${dans ? 'dans l’A4' : 'DÉPASSE l’A4'}`);
}
console.log('Manque sur le plan :', manquantsSurLePlan(doc).join(', ') || 'rien');
console.log('Vérifier le plan :', verifierPlan(doc).length, 'remarque(s)');
console.log('\nMatériel (alarme, incendie, réseau, câbles) :');
for (const l of metreDuDossier(doc).lignes.filter(
  (x) => x.categorie === 'securite' || x.categorie === 'cables' || x.categorie === 'prises',
))
  console.log(`  ${l.quantite ?? '?'} ${l.unite === 'm' ? 'm' : '×'}  ${l.designation}${l.note ? `  (${l.note})` : ''}`);

doc.infos.version.date = '2026-12-16';
await writeFile(sortie, versTexte(doc), 'utf8');
console.log('\nÉcrit :', sortie);
await s.close();
