// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Maison complète d'essai (sa demande du 17/12/2026 : « une maison complète, avec tout dedans », pour
// voir si le Matériel fait bien tout ce qui a été décidé). Client inventé. Rez : cuisine (cuisinière
// derrière une boîte, hotte), séjour (double allumage, volet), hall (sonnette, parlophone, moniteur,
// gâche), garage en apparent (compteur, coffret, centrales, prises en VOB), buanderie en apparent
// (extracteur) ; dehors : carport ouvert marqué apparent, abri de jardin fermé marqué apparent, câble
// 5G6 en attente pour la terrasse (réglé « sur paroi »). Étage : deux chambres, salle de bain
// (extracteur), bureau (deuxième centrale RJ45, enregistreur vidéo sur sa prise), grenier en apparent.
// Alarme, détecteurs incendie (sans centrale incendie : ils vont à la centrale d'alarme), caméras,
// prises RJ45.
//
//   node outils/exemple-maison-complete.mjs sortie.unipos
import path from 'node:path';
import { writeFile } from 'node:fs/promises';
import { createServer } from 'vite';

const sortie = path.resolve(process.argv[2] ?? 'maison-complete.unipos');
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
const { cadresApparents } = await s.ssrLoadModule('/src/plan/pieces.ts');

const N = (type, p = {}, enfants = []) => creerNoeud(type, p, enfants);
const cable = (section, enfants, p = {}) =>
  N('cable', { typeCable: 'XVB', section, nbConducteurs: 3, terre: true, pose: 'encastree', ...p }, enfants);
const circuit = (nom, calibre, section, enfants, p = {}) => N('disjoncteur', { calibre, nomCircuit: nom }, [cable(section, enfants, p)]);
const S = {};
const nomme = (nom, n) => (S[nom] = n);
const lampe = (nom) => nomme(`lampe ${nom}`, N('point-lumineux'));
const simple = (nom) => nomme(`int ${nom}`, N('interrupteur', { type: 'simple' }, [lampe(nom)]));
const prises = (nom, liste) => liste.map((nombre, i) => nomme(`prise ${nom} ${i + 1}`, N('prise', nombre > 1 ? { nombre } : {})));

// ----- Dossier -----
const doc = nouveauDocument();
Object.assign(doc.infos.client, {
  nom: 'Maison complète d’essai (client inventé)',
  adresse: { ...doc.infos.client.adresse, rue: 'Rue des Essais', numero: '7', codePostal: '5000', commune: 'Namur' },
});
Object.assign(doc.infos.installation, { memeAdresse: true, nature: 'nouvelle' });
Object.assign(doc.infos.reseau, { tension: '230 V + N ~ 50 Hz', schemaTerre: 'TT', priseTerre: 'Boucle de terre' });

// ----- Schéma -----
const d300 = doc.schema.enfants[0].enfants[0].enfants[0].enfants[0].enfants[1];
const doubleSejour = nomme('int séjour', N('interrupteur', { type: 'double-allumage' }, [lampe('séjour 1'), lampe('séjour 2')]));
const volet = nomme('int volet', N('interrupteur', { type: 'simple', volets: true }, [nomme('moteur volet', N('moteur'))]));
const cuisiniere = nomme('cuisinière', N('appareil', { type: 'cuisiniere' }));
const boiteCuisiniere = nomme('boîte cuisinière', N('boite', { derivation: true }, [cuisiniere]));
const hotte = nomme('hotte', N('appareil', { type: 'ventilateur' }));
const extracteurBuanderie = nomme('extracteur buanderie', N('appareil', { type: 'ventilateur' }));
const extracteurSdb = nomme('extracteur sdb', N('appareil', { type: 'ventilateur' }));
const attente = nomme('boîte terrasse', N('boite', {}));
d300.enfants.push(
  N('differentiel', { sensibilite: 30, typeDiff: 'A', calibre: 40, poles: 2 }, [
    circuit('Éclairage rez', 16, 1.5, [simple('cuisine'), doubleSejour, simple('hall'), simple('garage')]),
    circuit('Prises cuisine', 20, 2.5, [...prises('cuisine', [2, 2, 1])]),
    circuit('Prises séjour', 20, 2.5, [...prises('séjour', [2, 1, 2]), ...prises('hall', [1])]),
    // Garage en apparent : fils VOB sous tube (entrées lisses).
    circuit('Prises garage', 20, 2.5, [...prises('garage', [1, 2])], { typeCable: 'VOB' }),
    circuit('Hotte', 16, 2.5, [hotte]),
    circuit('Volet séjour', 16, 1.5, [volet]),
  ]),
  N('differentiel', { sensibilite: 30, typeDiff: 'A', calibre: 40, poles: 2 }, [
    circuit('Buanderie', 16, 1.5, [simple('buanderie'), extracteurBuanderie]),
    circuit('Lave-linge, séchoir', 20, 2.5, [...prises('buanderie', [1, 1])]),
    circuit('Carport', 16, 2.5, [simple('carport'), ...prises('carport', [1])]),
    circuit('Abri de jardin', 16, 2.5, [simple('abri'), ...prises('abri', [2])]),
    // Câble en attente pour la terrasse, réglé « sur paroi » : dehors, il n'a pas d'apparent.
    N('disjoncteur', { calibre: 20, nomCircuit: 'Attente terrasse' }, [
      N('cable', { typeCable: 'XVB', section: 6, nbConducteurs: 5, terre: true, pose: 'apparente' }, [attente]),
    ]),
  ]),
  N('differentiel', { sensibilite: 30, typeDiff: 'A', calibre: 40, poles: 2 }, [
    N('disjoncteur', { calibre: 32, nomCircuit: 'Cuisinière' }, [
      N('cable', { typeCable: 'XVB', section: 6, nbConducteurs: 3, terre: true, pose: 'encastree' }, [boiteCuisiniere]),
    ]),
    circuit('Éclairage étage', 16, 1.5, [simple('chambre 1'), simple('chambre 2'), simple('sdb'), simple('bureau'), simple('grenier')]),
    circuit('Prises chambres', 20, 2.5, [...prises('chambre 1', [2]), ...prises('chambre 2', [2])]),
    // La prise de l'enregistreur vidéo est une prise comme une autre (sa remarque du 16/12/2026).
    circuit('Prises bureau, grenier', 20, 2.5, [...prises('bureau', [2, 1]), ...prises('grenier', [1])]),
    circuit('Salle de bain', 16, 2.5, [...prises('sdb', [1]), extracteurSdb]),
  ]),
);
const reperes = numeroter(doc.schema);
const aPoser = placables(doc.schema, doc.plan.libres, reperes);
const index = new Map(aPoser.map((p) => [p.noeud.id, p]));
const typeA = (type) => aPoser.find((p) => p.noeud.type === type).noeud;

// ----- Plan -----
let k = 0;
const id = () => `m${++k}`;
const P = (x, y) => ({ x, y });
const mur = (x1, y1, x2, y2, epaisseur = 100) => ({ id: id(), type: 'mur', p1: P(x1, y1), p2: P(x2, y2), epaisseur, fleche: 0 });
const contour = () => [
  mur(300, 300, 10300, 300, 300),
  mur(10300, 300, 10300, 7300, 300),
  mur(10300, 7300, 300, 7300, 300),
  mur(300, 7300, 300, 300, 300),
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
const texte = (x, y, t, apparent = false) => ({
  id: id(),
  type: 'texte',
  position: P(x, y),
  texte: t,
  taille: 2,
  angle: 0,
  ...(apparent ? { apparent: true } : {}),
});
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
      if (!index.has(n.id)) throw new Error(`pas à poser sur le plan : ${typeof nom === 'string' ? nom : n.type}`);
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

// Rez : cuisine (haut gauche), séjour (haut droite), garage (bas gauche), hall (bas milieu),
// buanderie (bas droite) ; dehors à droite : carport ouvert (seul le mur de la maison) et abri fermé.
const rez = doc.plan.pages[0];
rez.titre = 'Rez-de-chaussée';
rez.elements.push(
  ...contour(),
  mur(3800, 300, 3800, 7300), // cuisine et garage | séjour et hall
  mur(300, 3800, 10300, 3800), // haut | bas
  mur(6800, 3800, 6800, 7300), // hall | buanderie
  porte(3800, 1500, 3800, 2300), // cuisine | séjour
  porte(3800, 5000, 3800, 5800), // garage | hall
  porte(6800, 5000, 6800, 5800), // hall | buanderie
  porte(5000, 3800, 5800, 3800), // hall | séjour
  porte(4800, 7300, 5800, 7300, { epaisseur: 300 }), // porte d'entrée
  porte(700, 7300, 2900, 7300, { epaisseur: 300, modele: 'aucune' }), // porte de garage
  fenetre(1000, 300, 2600, 300),
  fenetre(5000, 300, 7000, 300),
  fenetre(8000, 300, 9600, 300),
  texte(2000, 1000, 'Cuisine'),
  texte(7000, 1000, 'Séjour'),
  texte(2400, 6400, 'Garage', true),
  texte(5300, 4400, 'Hall'),
  texte(8500, 4300, 'Buanderie', true),
  // Carport : ouvert, seulement le mur de la maison (marqué apparent : ses bords sont pris autour de ses points).
  texte(11900, 1300, 'Car-port', true),
  // Abri de jardin fermé, à part, marqué apparent.
  mur(11000, 4800, 13400, 4800),
  mur(13400, 4800, 13400, 7300),
  mur(13400, 7300, 11000, 7300),
  mur(11000, 7300, 11000, 4800),
  porte(11000, 5600, 11000, 6400),
  texte(12200, 5200, 'Abri de jardin', true),
  texte(5300, 8100, 'Terrasse'),
);
garnir(rez, [
  // Garage : compteur, coffret, terre, eau et gaz.
  [typeA('compteur'), 400, 4300, true],
  [typeA('tableau'), 530, 5000, false, 90],
  [typeA('terre'), 560, 6900, false, 90],
  [libre('liaison-equipotentielle', { element: 'eau' }), 1300, 4100],
  [libre('liaison-equipotentielle', { element: 'gaz' }), 2000, 4100],
  ['lampe garage', 2000, 5600],
  ['int garage', 3700, 4400, true],
  ['prise garage 1', 3700, 6500, true],
  ['prise garage 2', 2600, 3900, true],
  // Cuisine : cuisinière derrière sa boîte, hotte au-dessus.
  ['lampe cuisine', 2000, 2000],
  ['int cuisine', 3700, 2700, true],
  ['prise cuisine 1', 400, 1200, true],
  ['prise cuisine 2', 400, 2400, true],
  ['prise cuisine 3', 3000, 400, true],
  ['boîte cuisinière', 1300, 3700, true], // avec la cuisinière : posées ensemble
  ['hotte', 2100, 3700, true],
  // Séjour : double allumage, volet.
  ['lampe séjour 1', 5600, 2000],
  ['lampe séjour 2', 8600, 2000],
  ['int séjour', 6300, 3700, true],
  ['prise séjour 1', 3900, 1000, true],
  ['prise séjour 2', 10200, 1200, true],
  ['prise séjour 3', 10200, 3000, true],
  ['int volet', 9000, 3700, true],
  ['moteur volet', 8800, 400, true],
  // Hall.
  ['lampe hall', 5300, 5600],
  ['int hall', 3900, 6800, true],
  ['prise hall 1', 6700, 6600, true],
  // Buanderie en apparent : extracteur raccordé en direct.
  ['lampe buanderie', 8500, 5600],
  ['int buanderie', 6900, 6800, true],
  ['prise buanderie 1', 10200, 4800, true],
  ['prise buanderie 2', 10200, 6400, true],
  ['extracteur buanderie', 8600, 7200, true],
  // Carport : contre le mur de la maison, lampe au milieu.
  ['int carport', 10450, 2800, true],
  ['prise carport 1', 10450, 1200, true],
  ['lampe carport', 11900, 2500],
  // Abri de jardin.
  ['int abri', 11100, 6800, true],
  ['prise abri 1', 13300, 6000, true],
  ['lampe abri', 12200, 6100],
  // Câble en attente pour la terrasse : la boîte dehors, contre la façade.
  ['boîte terrasse', 7600, 7700],
]);
// Centrales au garage, à côté du coffret ; pas de centrale incendie : les détecteurs vont à l'alarme.
garnir(rez, [
  [libre('centrale', { systeme: 'alarme', liaison: '' }), 1400, 4700],
  [libre('centrale', { systeme: 'reseau', liaison: '' }), 1400, 6000],
  [libre('parlophone', { type: 'numeroteur' }), 2400, 4800],
  [libre('codeur'), 4100, 4300],
  [libre('codeur'), 3600, 5300],
  [libre('detecteur-intrusion', { zone: 'divergent' }), 3500, 7000, false, 225],
  [libre('detecteur-intrusion', { zone: 'divergent' }), 600, 600, false, 45],
  [libre('detecteur-intrusion', { zone: 'divergent' }), 10000, 3500, false, 225],
  [libre('detecteur-intrusion', { zone: 'divergent' }), 6500, 7000, false, 225],
  [libre('contact-securite', { type: 'magnetique' }), 5300, 7200, true], // porte d'entrée, contre le cadre
  [libre('contact-securite', { type: 'magnetique' }), 1800, 7200, true], // porte de garage, contre le cadre
  [libre('detecteur-vibrations', { type: 'bris-de-verre' }), 6000, 600],
  [libre('source-sonore', { type: 'sirene' }), 6700, 4600, true],
  [libre('source-sonore', { type: 'sirene', autonome: true }), 9000, 7600, true],
  // Incendie (sans centrale incendie).
  [libre('detecteur-incendie', { type: 'chaleur' }), 1400, 2000],
  [libre('detecteur-incendie', { type: 'fumee' }), 5300, 6300],
  [libre('detecteur-incendie', { type: 'fumee' }), 7000, 2600],
  // Réseau : prises RJ45 et caméras (les caméras vont à l'enregistreur de l'étage).
  [libre('prise-data', { texte: 'RJ45' }), 3900, 3000, true],
  [libre('prise-data', { texte: 'RJ45' }), 10200, 2200, true],
  [libre('camera', { type: 'exterieur' }), 6700, 7700],
  [libre('camera', { type: 'exterieur' }), 10500, 400],
  [libre('camera', { type: 'exterieur' }), 13600, 5000],
  // Sonnette au hall, alimentée depuis l'interrupteur le plus proche ; bouton à la porte d'entrée et à
  // la porte de garage ; parlophone dehors, moniteur dans le hall, gâche à la porte d'entrée.
  [libre('source-sonore', { type: 'sonnette' }), 6300, 3900, true],
  [libre('bouton-poussoir'), 4600, 7450, true],
  [libre('bouton-poussoir'), 3100, 7450, true],
  [libre('parlophone', { type: 'interphone' }), 6100, 7450, true],
  [libre('parlophone', { type: 'moniteur' }), 3900, 6000, true],
  [libre('gache'), 5850, 7200, true],
]);

// Étage : chambres et salle de bain en haut, bureau et grenier (apparent) en bas.
const etage = nouvellePage('Étage');
etage.feuille = P(0, 0);
doc.plan.pages.push(etage);
etage.elements.push(
  ...contour(),
  mur(3800, 300, 3800, 3800),
  mur(7300, 300, 7300, 3800),
  mur(300, 3800, 10300, 3800),
  mur(5300, 3800, 5300, 7300),
  porte(2800, 3800, 3500, 3800),
  porte(4300, 3800, 5000, 3800),
  porte(7600, 3800, 8300, 3800),
  porte(5300, 5000, 5300, 5800),
  fenetre(1300, 300, 2900, 300),
  fenetre(4700, 300, 6300, 300),
  fenetre(8300, 300, 9300, 300),
  texte(2000, 1000, 'Chambre 1'),
  texte(5500, 1000, 'Chambre 2'),
  texte(8800, 1000, 'Salle de bain'),
  texte(2800, 5300, 'Bureau et palier'),
  texte(7800, 5300, 'Grenier', true),
);
garnir(etage, [
  ['lampe chambre 1', 2000, 2000],
  ['int chambre 1', 2600, 3700, true],
  ['prise chambre 1 1', 400, 2000, true],
  ['lampe chambre 2', 5500, 2000],
  ['int chambre 2', 4100, 3700, true],
  ['prise chambre 2 1', 7200, 2000, true],
  ['lampe sdb', 8800, 2000],
  ['int sdb', 8500, 3700, true],
  ['prise sdb 1', 10200, 2000, true],
  ['extracteur sdb', 9600, 400, true],
  ['lampe bureau', 2800, 6000],
  ['int bureau', 3600, 3900, true],
  ['prise bureau 1', 400, 5300, true],
  ['prise bureau 2', 4800, 7200, true], // celle de l'enregistreur vidéo
  ['lampe grenier', 7800, 6000],
  ['int grenier', 5400, 6300, true],
  ['prise grenier 1', 10200, 6000, true],
]);
garnir(etage, [
  // Bureau : switch (deuxième centrale RJ45, reliée à celle du garage en UTP) et enregistreur vidéo.
  [libre('centrale', { systeme: 'reseau', liaison: 'utp' }), 3500, 6900],
  [libre('centrale', { systeme: 'video', liaison: '' }), 3500, 6300],
  [libre('prise-data', { texte: 'RJ45' }), 400, 1200, true],
  [libre('prise-data', { texte: 'RJ45' }), 7200, 1200, true],
  [libre('prise-data', { texte: 'RJ45' }), 400, 4600, true],
  [libre('detecteur-intrusion', { zone: 'peu-divergent' }), 600, 7000],
  [libre('detecteur-incendie', { type: 'fumee' }), 2000, 2900],
  [libre('detecteur-incendie', { type: 'fumee' }), 5500, 2900],
  [libre('detecteur-incendie', { type: 'fumee' }), 2800, 4600],
  [libre('detecteur-incendie', { type: 'chaleur' }), 7800, 4600],
  [libre('camera', { type: 'dome' }), 9900, 7000],
]);

// ----- Contrôles -----
const poses = new Set(doc.plan.pages.flatMap((p) => p.symboles.map((x) => x.noeudId)));
const oublies = aPoser.filter((p) => !poses.has(p.noeud.id));
if (oublies.length) console.log('PAS POSÉS :', oublies.map((p) => p.noeud.type).join(', '));
for (const page of doc.plan.pages) {
  const b = boitePage(page);
  const dans = b.x >= 0 && b.y >= 0 && b.x + b.l <= ZONE_PLAN.A4.l * 50 && b.y + b.h <= ZONE_PLAN.A4.h * 50;
  console.log(
    `${page.titre} : ${Math.round(b.l)} × ${Math.round(b.h)} mm${dans ? ', dans l’A4 au 1:50' : ' (échelle automatique : ajustée à la feuille)'}`,
  );
  console.log(
    '  pièces apparentes :',
    cadresApparents(page)
      .map((c) => `${Math.round(c.gauche)}-${Math.round(c.droite)} × ${Math.round(c.haut)}-${Math.round(c.bas)}`)
      .join(' ; '),
  );
}
console.log('Manque sur le plan :', manquantsSurLePlan(doc).join(', ') || 'rien');
console.log('Vérifier le plan :', verifierPlan(doc).length, 'remarque(s)');
console.log('\nMatériel :');
for (const l of metreDuDossier(doc).lignes)
  console.log(`  [${l.categorie}] ${l.quantite ?? '?'} ${l.unite === 'm' ? 'm' : '×'}  ${l.designation}${l.note ? `  (${l.note})` : ''}`);

doc.infos.version.date = '2026-12-17';
await writeFile(sortie, versTexte(doc), 'utf8');
console.log('\nÉcrit :', sortie);
await s.close();
