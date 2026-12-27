// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Exemple de maison avec domotique filaire, le plus complet possible, pour comprendre comment la
// dessiner (demande de l'utilisateur du 30/10/2026) : toutes les lampes reviennent au coffret,
// elles sont commandées par des boutons-poussoirs (un, deux, un boîtier à six touches), des
// détecteurs, des commandes sans fil ; prises commandées et prise connectée ; volets.
// Méthode du mode d'emploi de Trikker (module « Domotique », une ligne par sortie).
//
//   node outils/exemple-domotique-complete.mjs "chemin du fichier.unipos"
//   node outils/exemple-domotique-complete.mjs "chemin du fichier.unipos" une-carte   (une carte, trois disjoncteurs)
//   node outils/exemple-domotique-complete.mjs "chemin du fichier.unipos" cablage     (la même, boutons dessinés comme le câblage)

import path from 'node:path';
import { writeFile } from 'node:fs/promises';
import { createServer } from 'vite';

const sortie = path.resolve(process.argv[2] ?? '../essais/Exemple domotique complète.unipos');
const s = await createServer({ root: process.cwd(), logLevel: 'error', server: { middlewareMode: true } });
const { nouveauDocument, creerNoeud } = await s.ssrLoadModule('/src/modele/document.ts');
const { versTexte } = await s.ssrLoadModule('/src/modele/fichier.ts');

const N = (type, p = {}, enfants = []) => creerNoeud(type, p, enfants);
const cable = (section, enfants) => N('cable', { typeCable: 'XVB', section, nbConducteurs: 3, terre: true, pose: 'encastree' }, enfants);
const circuit = (nom, calibre, section, enfants) => N('disjoncteur', { calibre, nomCircuit: nom }, [cable(section, enfants)]);
/** Module domotique : « Module domotique » dans le rectangle, ce qu'il commande au-dessus. */
const module = (commande, lignes, nom = 'Module domotique') => N('module', { nom, commande }, lignes);
const lampe = (nombre = 1, p = {}) => N('point-lumineux', { nombre, ...p });
const relais = (charge, type = 'relais') => N('relais', { type }, [charge]);
/** Boutons-poussoirs en série sur la ligne (comme Trikker), puis l'organe et la charge. */
const bp = (noms, organe, p = {}) => {
  let suite = organe;
  for (const nom of [...noms].reverse()) suite = N('bouton-poussoir', { nom, ...p }, [suite]);
  return suite;
};

const doc = nouveauDocument();
doc.infos.client.nom = 'Exemple : maison avec domotique';
const d300 = doc.schema.enfants[0].enfants[0].enfants[0].enfants[0].enfants[1];
const diff30 = (enfants) => N('differentiel', { sensibilite: 30, typeDiff: 'A', calibre: 40, poles: 2 }, enfants);

/** Les 24 sorties de la carte : boutons-poussoirs (ou détecteur), nombre de lampes, réglages des lampes. */
const SORTIES_RE = [
  [['Hall', 'Escalier'], 1],
  [['Séjour'], 4, { type: 'led' }],
  [['Séjour', 'Salle à manger'], 2],
  [['Cuisine'], 3, { type: 'led' }],
  [['Cuisine îlot'], 2],
  [['WC'], 1],
  [['Buanderie'], 1],
  [['Bureau'], 2],
  [['Terrasse'], 2, { semiEtanche: true }],
  ['detecteur', 2, { semiEtanche: true }],
  [['Garage', 'Cuisine'], 2],
  [['Cave'], 1],
];
const SORTIES_ETAGE = [
  [['Palier', 'Escalier haut'], 1],
  [['Chambre 1', 'Lit 1'], 1],
  [['Chambre 2'], 1],
  [['Chambre 3'], 1],
  [['Dressing'], 1],
  [['Salle de bain'], 3, { type: 'led' }],
  [['Salle de bain miroir'], 1],
  [['Salle de douche'], 2, { type: 'led' }],
  ['detecteur', 1],
  [['Grenier'], 2],
  [['Façade'], 2, { semiEtanche: true }],
  [['Jardin'], 3, { semiEtanche: true }],
];

/**
 * Une seule carte domotique de 24 sorties alimentée par trois disjoncteurs (cas décrit par
 * l'utilisateur le 30/10/2026, une domotique centralisée) : A, l'électronique de la carte ; B, les
 * sorties 1 à 12 ; C, les sorties 13 à 24. Sur le schéma, la carte est dessinée une fois par
 * disjoncteur qui l'alimente, pour voir quelles lampes chaque disjoncteur protège.
 *
 * Deux façons de dessiner les boutons-poussoirs :
 * - comme Trikker : sur la ligne de la sortie qu'ils commandent, juste avant le relais ;
 * - « câblage » : comme ils sont tirés (remarque de l'utilisateur du 30/10/2026) : le module bus
 *   (alimentation, disjoncteur A), puis un seul câble TGGF 1 × 4 × 0,8 (4 fils de 0,8 mm, soit 0,5 mm²) qui passe par tous les
 *   boutons-poussoirs (une boucle qui revient au module), chacun relié à sa sortie par une adresse
 *   (X1…) : le bouton affiche « X1 (→ B2) », les lampes qu'il commande.
 */
function construireUneCarte(cablage) {
  doc.infos.client.nom = cablage
    ? 'Exemple : une carte domotique, boutons dessinés comme le câblage'
    : 'Exemple : une carte domotique, trois disjoncteurs';
  const entrees = [];
  let k = 0;
  const sorties = (lignes) =>
    lignes.map(([noms, nombre, p = {}]) => {
      const charge = lampe(nombre, p);
      if (!cablage)
        return noms === 'detecteur' ? N('detecteur-mouvement', { technologie: 'IR' }, [relais(charge)]) : bp(noms, relais(charge));
      const adresse = 'X' + ++k;
      const commande = { adresse, fonctionDomotique: 'entree' };
      if (noms === 'detecteur') entrees.push(N('detecteur-mouvement', { technologie: 'IR', ...commande }));
      else for (const nom of noms) entrees.push(N('bouton-poussoir', { nom, ...commande }));
      return N('relais', { type: 'relais', adresse, fonctionDomotique: 'sortie' }, [charge]);
    });
  const re = sorties(SORTIES_RE);
  const etage = sorties(SORTIES_ETAGE);
  d300.enfants.push(
    diff30([
      // Alimentation de la carte (son électronique), sur son propre disjoncteur.
      circuit('Carte domotique', 10, 1.5, [
        N('module', { nom: 'Module domotique', commande: 'Alimentation de la carte', symboleEntree: 'AC' }),
      ]),
      ...(cablage
        ? [
            // Module bus, puis un seul câble TGGF qui passe par tous les boutons-poussoirs (une
            // boucle) : sur le schéma, le câble monte et les boutons s'y accrochent l'un au-dessus
            // de l'autre, comme les lignes d'un module.
            circuit('Alimentation du bus', 10, 1.5, [
              N('module', { nom: 'Alimentation', sorties: ['Bus'], symboleEntree: 'AC', symboleSorties: 'DC' }, [
                N('cable', { typeCable: 'TGGF 1×4×0,8', nbConducteurs: '', terre: false, section: '', pose: 'encastree' }, entrees),
              ]),
            ]),
          ]
        : []),
      circuit('Éclairage, sorties 1 à 12', 16, 1.5, [module('Sorties 1 à 12', re)]),
      circuit('Éclairage, sorties 13 à 24', 16, 1.5, [module('Sorties 13 à 24', etage)]),
    ]),
  );
}

/**
 * La même carte, dessinée avec le seul symbole « unité de commande » du RGIE (Livre 1, 2.13, J) :
 * une unité par sortie, en bas le point lumineux commandé, en haut la commande (bouton-poussoir ou
 * détection). Ni module, ni relais, ni bouton-poussoir séparé (comparaison demandée le 30/10/2026).
 */
function construireUnites() {
  doc.infos.client.nom = 'Exemple : une carte domotique, dessinée en unités de commande';
  const unites = (lignes) =>
    lignes.map(([noms]) => N('unite-commande', { commandes: [noms === 'detecteur' ? 'detection' : 'bouton'], base: 'point-lumineux' }));
  d300.enfants.push(
    diff30([
      circuit('Carte domotique', 10, 1.5, [
        N('module', { nom: 'Module domotique', commande: 'Alimentation de la carte', symboleEntree: 'AC' }),
      ]),
      circuit('Éclairage, sorties 1 à 12', 16, 1.5, unites(SORTIES_RE)),
      circuit('Éclairage, sorties 13 à 24', 16, 1.5, unites(SORTIES_ETAGE)),
    ]),
  );
}

if (process.argv[3] === 'unites') construireUnites();
else if (process.argv[3] === 'une-carte' || process.argv[3] === 'cablage') construireUneCarte(process.argv[3] === 'cablage');
else
  d300.enfants.push(
    diff30([
      // Le « cerveau » et son alimentation : l'alimentation donne le courant du bus (fil vert des
      // boutons-poussoirs), le contrôleur garde la programmation et relie à Internet (appli).
      circuit('Alimentation domotique', 10, 1.5, [
        N('module', { nom: 'Alimentation', sorties: ['Bus'], symboleEntree: 'AC', symboleSorties: 'DC' }, [
          N('module', { nom: 'Contrôleur', sorties: ['Bus', 'IP'] }, [N('ecran-tactile')]),
        ]),
      ]),
      circuit('Éclairage rez', 16, 1.5, [
        module('Éclairage rez', [
          // Une lampe, deux endroits : deux boutons-poussoirs sur la même sortie.
          bp(['Hall', 'Escalier'], relais(lampe(1))),
          // Boîtier à six touches à l'entrée du séjour : une touche par ligne (S1 à S6).
          bp(['S1'], relais(lampe(4, { type: 'led' }), 'variateur'), { variateur: true }),
          bp(['S2'], relais(lampe(2))),
          bp(['S3'], relais(lampe(3, { type: 'led' }))),
          bp(['S4'], relais(lampe(2, { semiEtanche: true }))),
          // Détecteur de mouvement : il remplace le bouton-poussoir.
          N('detecteur-mouvement', { technologie: 'IR' }, [relais(lampe(1))]),
        ]),
      ]),
      circuit('Éclairage étage', 16, 1.5, [
        module('Éclairage étage', [
          bp(['Palier', 'Chambre 1'], relais(lampe(1))),
          // Commande sans fil (bouton à pile collé au mur) : sans fil vers le contrôleur.
          N('unite-commande', { commandes: ['sans-fil'], base: 'aucune' }, [relais(lampe(1))]),
          N('unite-commande', { commandes: ['sans-fil'], base: 'aucune' }, [relais(lampe(2, { type: 'led' }), 'variateur')]),
          N('detecteur-mouvement', { technologie: 'IR' }, [relais(lampe(1))]),
        ]),
      ]),
      // Prises commandées : la prise est alimentée à travers une sortie du module (2,5 mm² : prises).
      circuit('Prises commandées', 20, 2.5, [
        module('Prises commandées', [bp(['S5'], relais(N('prise'))), bp(['S6'], relais(N('prise', { nombre: 2 })))]),
      ]),
      circuit('Volets', 16, 1.5, [
        module('Volets', [
          N('bouton-poussoir', { volets: true, contacts: 2, nom: 'Séjour' }, [N('moteur', { texte: 'M 1~' })]),
          N('bouton-poussoir', { volets: true, contacts: 2, nom: 'Cuisine' }, [N('moteur', { texte: 'M 1~' })]),
          N('bouton-poussoir', { volets: true, contacts: 2, nom: 'Chambre 1' }, [N('moteur', { texte: 'M 1~' })]),
        ]),
      ]),
      // Prise connectée : une prise normale, avec un adaptateur (ou une prise) sans fil qui coupe
      // l'appareil branché ; elle reste sur un circuit de prises ordinaire.
      circuit('Prises séjour (dont une prise connectée)', 20, 2.5, [
        N('prise', { nombre: 2 }, [
          N('prise', { nombre: 2 }, [N('prise', {}, [N('unite-commande', { commandes: ['sans-fil'], base: 'prise' })])]),
        ]),
      ]),
    ]),
  );

await writeFile(sortie, versTexte(doc), 'utf8');
await s.close();
console.log(`Enregistré : ${sortie}`);
