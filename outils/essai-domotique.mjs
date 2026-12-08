// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Maison avec domotique « dans les règles de l'art », construite avec les éléments de la
// bibliothèque, puis contrôlée : règles du RGIE (article cité) et dessin (chevauchements).
//
//   npm run essai:domotique             →   ../essais/Maison domotique.unipos
//   npm run essai:domotique -- sans-fil →   ../essais/Maison domotique sans fil.unipos

import path from 'node:path';
import { writeFile } from 'node:fs/promises';
import { createServer } from 'vite';

const racine = process.cwd();
const sansFil = process.argv[2] === 'sans-fil';
const sortie = path.resolve(racine, sansFil ? '../essais/Maison domotique sans fil.unipos' : '../essais/Maison domotique.unipos');
const s = await createServer({ root: racine, logLevel: 'error', server: { middlewareMode: true } });
const { nouveauDocument, creerNoeud } = await s.ssrLoadModule('/src/modele/document.ts');
const { versTexte } = await s.ssrLoadModule('/src/modele/fichier.ts');
const { ENTREES, instancier } = await s.ssrLoadModule('/src/editeur/bibliotheque.ts');
const { typeElement, proprietesCompletes } = await s.ssrLoadModule('/src/modele/elements.ts');
const { disposer, boiteEtiquette } = await s.ssrLoadModule('/src/schema/disposition.ts');

const entree = (id) => {
  const e = ENTREES.find((x) => x.id === id);
  if (!e) throw new Error(`Entrée inconnue : ${id}`);
  return instancier(e.modele);
};
const N = (type, p = {}, enfants = []) => creerNoeud(type, p, enfants);
const cable = (section, enfants, p = {}) => N('cable', { typeCable: 'VOB', section, conduit: true, ...p }, enfants);
const circuit = (nom, calibre, section, enfants, p = {}) => N('disjoncteur', { calibre, nomCircuit: nom }, [cable(section, enfants, p)]);
/** Appareils en guirlande (chacun accroché au précédent), comme dans le schéma. */
const guirlande = (k, type, p = {}, fin = []) => {
  let suite = fin;
  for (let i = 0; i < k; i++) suite = [N(type, { ...p }, suite)];
  return suite;
};
/** Ligne domotique toute faite de la bibliothèque ; réglages du point lumineux au bout. */
const ligne = (id, nombre = 1, lampe = {}) => {
  const l = entree(id);
  let n = l;
  while (n.enfants.length) n = n.enfants[0];
  Object.assign(n.proprietes, { nombre, ...lampe });
  return l;
};
const adresse = (n, a) => ((n.proprietes.adresse = a), n);
const volets = () => N('bouton-poussoir', { volets: true, contacts: 2 }, [N('moteur', { texte: 'M 1~' })]);
const module = (nom, lignes) => N('module', { nom }, lignes);
const diff30 = (enfants) => N('differentiel', { sensibilite: 30, typeDiff: 'A', calibre: 40, poles: 2 }, enfants);

const doc = nouveauDocument();
const tableau = doc.schema.enfants[0].enfants[0].enfants[0].enfants[0].enfants[1]; // le 300 mA, dans le coffret (après le câble compteur → coffret)
if (tableau.type !== 'differentiel') throw new Error('Différentiel principal introuvable');

/**
 * Domotique sans fil (rénovation : pas de nouveaux fils vers les commandes). Seuls les récepteurs
 * (230 V, dans la boîte d'encastrement, le luminaire ou le tableau) sont sur le schéma : symbole
 * « unité de commande » du RGIE (2.13 J), type de commande « sans fil » en haut, appareil commandé
 * en bas. Les émetteurs à pile (boutons, télécommandes) n'ont aucun fil : ils figurent au plan
 * de position, avec la lettre et le numéro de ce qu'ils commandent (3.1.2.1).
 */
function construireSansFil() {
  const recepteur = (base, enfants = [], commandes = ['sans-fil']) => N('unite-commande', { commandes, base }, enfants);
  const lampes = (k, p = {}) => [N('point-lumineux', { nombre: k, ...p })];
  const moteur = () => [N('moteur', { texte: 'M 1~' })];
  tableau.enfants.push(
    diff30([
      circuit('Passerelle domotique', 10, 1.5, [N('module', { nom: 'Passerelle sans fil', sorties: ['IP'] })]),
      circuit('Éclairage rez', 16, 1.5, [
        recepteur('interrupteur', lampes(2)),
        recepteur('gradateur', lampes(1, { type: 'led' })),
        recepteur('interrupteur', lampes(1), ['sans-fil', 'detection']),
        recepteur('interrupteur', lampes(3, { type: 'led' })),
      ]),
      circuit('Éclairage étage', 16, 1.5, [
        recepteur('interrupteur', lampes(1)),
        recepteur('interrupteur', lampes(1)),
        recepteur('gradateur', lampes(2, { type: 'led' })),
        recepteur('point-lumineux'),
      ]),
      circuit('Volets', 16, 1.5, [
        recepteur('volets', moteur()),
        recepteur('volets', moteur()),
        recepteur('volets', moteur(), ['sans-fil', 'programmee']),
        recepteur('volets', moteur(), ['sans-fil', 'programmee']),
      ]),
      circuit('Prises séjour', 20, 2.5, guirlande(6, 'prise', { nombre: 2 }, [recepteur('prise')])),
      circuit('Prises cuisine', 20, 2.5, guirlande(6, 'prise', { nombre: 2 })),
      circuit('Prises étage', 20, 2.5, guirlande(8, 'prise')),
    ]),
    diff30([
      circuit('Salle de bain', 20, 2.5, guirlande(2, 'prise', { semiEtanche: true })),
      circuit('Lave-linge', 20, 2.5, guirlande(1, 'prise')),
      circuit('Sèche-linge', 20, 2.5, guirlande(1, 'prise')),
      circuit('Lave-vaisselle', 20, 2.5, guirlande(1, 'prise')),
      circuit('Extérieur', 16, 2.5, [
        ...guirlande(2, 'prise', { semiEtanche: true }, [
          recepteur('interrupteur', lampes(2, { semiEtanche: true }), ['sans-fil', 'detection']),
        ]),
      ]),
    ]),
    circuit('Four', 20, 2.5, [N('appareil', { type: 'four' })]),
    circuit('Taque', 32, 6, [N('appareil', { type: 'cuisiniere' })], { typeCable: 'XVB', conduit: false, nbConducteurs: 3, terre: true }),
  );
}

if (sansFil) construireSansFil();
else
  tableau.enfants.push(
    diff30([
      circuit('Alimentation domotique', 10, 1.5, [
        N('module', { nom: 'Alimentation', sorties: ['Bus'], symboleEntree: 'AC', symboleSorties: 'DC' }, [
          N('module', { nom: 'Contrôleur', sorties: ['Bus', 'IP'] }, [N('ecran-tactile')]),
        ]),
      ]),
      circuit('Éclairage rez', 16, 1.5, [
        module('Domotique rez', [
          ligne('ligne-domotique-relais', 2),
          ligne('ligne-domotique-2bp', 1),
          ligne('ligne-domotique-telerupteur', 3, { type: 'led' }),
          ligne('ligne-domotique-variateur', 4, { type: 'led' }),
        ]),
      ]),
      // Lampes de l'étage sur leur propre circuit : les boutons-poussoirs du module portent la
      // même adresse que les lampes et affichent leurs repères, ex. « X1 (→E1) ».
      circuit('Commandes étage', 16, 1.5, [
        module('Domotique étage', [
          adresse(entree('ligne-domotique-relais-seul'), 'X1'),
          adresse(entree('ligne-domotique-relais-seul'), 'X2'),
          adresse(entree('ligne-domotique-telerupteur-seul'), 'X3'),
        ]),
      ]),
      circuit('Éclairage étage', 16, 1.5, [
        adresse(N('point-lumineux'), 'X1'),
        adresse(N('point-lumineux', { nombre: 2 }), 'X2'),
        adresse(N('point-lumineux'), 'X3'),
        adresse(N('point-lumineux', { type: 'led' }), 'X3'),
      ]),
      circuit('Volets', 16, 1.5, [module('Volets', [volets(), volets(), volets(), volets()])]),
      circuit('Prises séjour', 20, 2.5, guirlande(8, 'prise', { nombre: 2 })),
      circuit('Prises cuisine', 20, 2.5, guirlande(6, 'prise', { nombre: 2 })),
      circuit('Prises étage', 20, 2.5, guirlande(8, 'prise')),
    ]),
    diff30([
      circuit('Salle de bain', 20, 2.5, guirlande(2, 'prise', { semiEtanche: true })),
      circuit('Lave-linge', 20, 2.5, guirlande(1, 'prise')),
      circuit('Sèche-linge', 20, 2.5, guirlande(1, 'prise')),
      circuit('Lave-vaisselle', 20, 2.5, guirlande(1, 'prise')),
      circuit('Prises extérieures', 20, 2.5, guirlande(2, 'prise', { semiEtanche: true })),
    ]),
    circuit('Four', 20, 2.5, [N('appareil', { type: 'four' })]),
    circuit('Taque', 32, 6, [N('appareil', { type: 'cuisiniere' })], { typeCable: 'XVB', conduit: false, nbConducteurs: 3, terre: true }),
  );

// ---- Règles du RGIE 2026, Livre 1 (article entre parenthèses) ----
const pb = [];
const complet = (n) => (typeElement(n.type) ? proprietesCompletes(typeElement(n.type), n.proprietes) : n.proprietes);
const tous = [];
const parcourir = (n, chemin) => {
  if (!typeElement(n.type) && n.type !== 'origine') pb.push(`type inconnu : ${n.type}`);
  tous.push([n, chemin]);
  n.enfants.forEach((e) => parcourir(e, [...chemin, n]));
};
parcourir(doc.schema, []);
const compter = (n, t) => (n.type === t ? 1 : 0) + n.enfants.reduce((a, e) => a + compter(e, t), 0);
let circuits = 0;
for (const [n, chemin] of tous) {
  const p = complet(n);
  if (n.type === 'differentiel') {
    if (!['A', 'F', 'B'].includes(p.typeDiff)) pb.push(`différentiel type ${p.typeDiff} (5.3.5.3 : type A minimum)`);
    if (p.calibre < 40) pb.push(`différentiel ${p.calibre} A (5.3.5.3 : 40 A minimum)`);
    const k = n.enfants.filter((e) => e.type === 'disjoncteur').length;
    if (p.sensibilite === 30 && k > 8) pb.push(`${k} circuits sur un 30 mA (4.2.4.3 b : 8 maximum)`);
  }
  if (n.type !== 'disjoncteur') continue;
  circuits++;
  const c = complet(n.enfants[0]);
  const max = { 1.5: 16, 2.5: 20, 4: 25, 6: 40, 10: 63 }[c.section];
  const nom = p.nomCircuit;
  if (p.calibre > max) pb.push(`${nom} : ${p.calibre} A sur ${c.section} mm² (4.4.1.4, tableau 4.11 : ${max} A max)`);
  if (p.poles < 2) pb.push(`${nom} : disjoncteur unipolaire (4.4.4.2)`);
  if (Number(p.pouvoirCoupure) < 3) pb.push(`${nom} : pouvoir de coupure ${p.pouvoirCoupure} kA (5.3.5.5)`);
  if (c.terre === false) pb.push(`${nom} : câble sans conducteur de protection (5.4)`);
  const np = compter(n, 'prise');
  if (np > 8) pb.push(`${nom} : ${np} prises (5.3.5.2 b : 8 maximum)`);
  if (np && c.section < 2.5) pb.push(`${nom} : prises en ${c.section} mm² (5.2.1.2 : 1,5 mm² interdit)`);
  const sous30 = chemin.some((a) => a.type === 'differentiel' && complet(a).sensibilite <= 30);
  if (((np && nom !== 'Four') || compter(n, 'point-lumineux')) && !sous30) pb.push(`${nom} : prises ou éclairage sans 30 mA (4.2.4.3 b)`);
  if (c.typeCable === 'VOB' && !c.conduit) pb.push(`${nom} : VOB sans conduit (5.2.9)`);
}
if (tous.filter(([n]) => n.type === 'disjoncteur' && compter(n, 'point-lumineux')).length < 2)
  pb.push('moins de 2 circuits d’éclairage (5.3.5.2 b)');
const poles = [...new Set(tous.filter(([n]) => n.type === 'disjoncteur').map(([n]) => complet(n).poles))];
const pdc = [...new Set(tous.filter(([n]) => n.type === 'disjoncteur').map(([n]) => complet(n).pouvoirCoupure))];

// ---- Domotique : chaque adresse relie au moins une commande et un appareil commandé ----
const { textesAdresses } = await s.ssrLoadModule('/src/schema/disposition.ts');
const { numeroter } = await s.ssrLoadModule('/src/modele/numerotation.ts');
const textes = textesAdresses(doc.schema, numeroter(doc.schema));
const marquages = [...textes.values()].map((m) => m.map((x) => x.texte).join(''));
for (const a of new Set(tous.map(([n]) => n.proprietes.adresse).filter(Boolean)))
  if (!marquages.some((m) => m.startsWith(a + ' (→'))) pb.push('adresse ' + a + ' : pas de commande reliée à un appareil');

// ---- Dessin : symboles et textes de deux éléments différents qui se touchent ----
const d = disposer(doc.schema);
const r = (b, m = 0.3) => ({ x: b.x + m, y: b.y + m, l: b.l - 2 * m, h: b.h - 2 * m });
const touche = (a, b) => a.l > 0 && b.l > 0 && a.x < b.x + b.l && b.x < a.x + a.l && a.y < b.y + b.h && b.y < a.y + a.h;
const nomDe = new Map(tous.map(([n]) => [n.id, n.type]));
const objets = [
  ...d.symboles.map((x) => ({ noeud: x.noeud, b: r(x.boite), t: nomDe.get(x.noeud) })),
  ...d.etiquettes.map((x) => ({ noeud: x.noeud, b: r(boiteEtiquette(x)), t: `« ${x.morceaux.map((m) => m.texte).join('')} »` })),
];
const dessin = [];
for (let i = 0; i < objets.length; i++)
  for (let j = i + 1; j < objets.length; j++)
    if (objets[i].noeud !== objets[j].noeud && touche(objets[i].b, objets[j].b)) dessin.push(`${objets[i].t} / ${objets[j].t}`);
// Textes traversés par un fil (le fil a 0,2 mm de large).
const fil = (t) => ({
  x: Math.min(t.x1, t.x2) - 0.1,
  y: Math.min(t.y1, t.y2) - 0.1,
  l: Math.abs(t.x2 - t.x1) + 0.2,
  h: Math.abs(t.y2 - t.y1) + 0.2,
});
for (const e of objets.filter((o) => o.t.startsWith('«'))) for (const t of d.traits) if (touche(e.b, fil(t))) dessin.push(`${e.t} / fil`);
const sansSymbole = tous.filter(([n]) => !['origine'].includes(n.type) && !d.symboles.some((x) => x.noeud === n.id));

await writeFile(sortie, versTexte(doc), 'utf8');
await s.close();
console.log(`${circuits} circuits, ${tous.length} éléments, ${d.symboles.length} symboles, ${d.etiquettes.length} textes`);
console.log(`Disjoncteurs : pôles ${poles.join('/')}, pouvoir de coupure ${pdc.join('/')}`);
console.log(`Marquages domotique : ${marquages.join(' ; ')}`);
console.log(`Règles RGIE : ${pb.length ? '\n  ' + pb.join('\n  ') : 'aucun problème'}`);
console.log(`Éléments sans dessin : ${sansSymbole.map(([n]) => n.type).join(', ') || 'aucun'}`);
console.log(`Dessin : ${dessin.length ? dessin.length + ' contacts\n  ' + dessin.slice(0, 15).join('\n  ') : 'aucun chevauchement'}`);
console.log(`Enregistré : ${sortie}`);
