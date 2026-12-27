// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Dossier d'exemple inventé, fait pour montrer le schéma multifilaire : réseau 3 × 400 V + N, différentiels,
// circuits sur les trois phases, contacteur et horloge, télérupteur, va-et-vient, double allumage, volet,
// coffret à part. Rien ne vient d'un client.
//
//   node outils/exemple-multifilaire.mjs sortie.unipos

import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createServer } from 'vite';
import { racine } from './commun.mjs';

const sortie = path.resolve(process.argv[2] ?? 'exemple-multifilaire.unipos');
const serveur = await createServer({ root: racine, logLevel: 'error', server: { middlewareMode: true, ws: false }, appType: 'custom' });
try {
  const { creerNoeud, nouveauDocument } = await serveur.ssrLoadModule('/src/modele/document.ts');
  const { versTexte } = await serveur.ssrLoadModule('/src/modele/fichier.ts');
  const n = (type, p = {}, ...enfants) => ({ ...creerNoeud(type, p), enfants });
  const cable = (nb, section, ...e) => n('cable', { typeCable: 'XVB', nbConducteurs: nb, section, terre: true }, ...e);
  const disj = (nom, calibre, poles, ...e) => n('disjoncteur', { nomCircuit: nom, calibre, poles, courbe: 'C', pouvoirCoupure: 3 }, ...e);
  const diff = (sensibilite, poles, calibre, ...e) => n('differentiel', { sensibilite, poles, calibre, typeDiff: 'A' }, ...e);
  const lampe = (k = 1) => Array.from({ length: k }, () => n('point-lumineux'));
  const prises = (k) => Array.from({ length: k }, () => n('prise', { terre: true }));
  const inter = (type, p, ...e) => n('interrupteur', { type, ...p }, ...e);
  const fil = (types, ...e) => types.reduceRight((suite, t) => [inter(t, {}, ...suite)], e)[0];

  const eclairage = disj(
    'Éclairage rez',
    16,
    2,
    cable(
      3,
      1.5,
      inter('simple', {}, ...lampe(1)),
      fil(['va-et-vient', 'va-et-vient'], ...lampe(2)),
      fil(['va-et-vient', 'permutateur', 'va-et-vient'], ...lampe(3)),
      inter('double-allumage', {}, ...lampe(1), ...lampe(1)),
      inter('simple', { poles: 2 }, ...lampe(1)),
    ),
  );
  const etage = disj(
    'Éclairage étage',
    16,
    2,
    cable(
      3,
      1.5,
      n('bouton-poussoir', {}, n('bouton-poussoir', {}, n('bouton-poussoir', {}, n('relais', { type: 'telerupteur' }, ...lampe(4))))),
      n('detecteur-mouvement', {}, ...lampe(1)),
      inter('simple', { volets: true }, n('moteur')),
    ),
  );
  const garage = n(
    'tableau',
    { marque: '2', coffretSepare: true, nomCoffret: 'Garage' },
    diff(
      30,
      4,
      40,
      disj('Prises garage', 20, 2, cable(3, 2.5, ...prises(4))),
      disj('Éclairage garage', 16, 2, cable(3, 1.5, inter('simple', {}, ...lampe(2)))),
      disj('Compresseur', 16, 4, cable(5, 2.5, n('prise', { terre: true, phases: 3 }))),
    ),
  );
  const tableau = n(
    'tableau',
    {},
    n('barrette-terre', {}, n('terre')),
    diff(
      300,
      4,
      40,
      diff(
        30,
        4,
        40,
        disj('Prises séjour', 20, 2, cable(3, 2.5, ...prises(6))),
        disj('Prises cuisine', 20, 2, cable(3, 2.5, ...prises(4))),
        eclairage,
        etage,
        disj('Prises chambres', 20, 2, cable(3, 2.5, ...prises(8))),
      ),
      diff(
        30,
        4,
        40,
        disj('Lave-linge', 20, 2, cable(3, 2.5, n('prise', { terre: true }, n('appareil', { type: 'lave-linge' })))),
        disj(
          'Boiler : horloge',
          10,
          2,
          n('relais', { type: 'horaire' }, n('relais', { type: 'contacteur', partie: 'bobine', repere: 'KM1' })),
        ),
        disj(
          'Boiler',
          20,
          2,
          n('relais', { type: 'contacteur', partie: 'contact', repere: 'KM1', calibre: 25 }, cable(3, 2.5, n('chauffe-eau'))),
        ),
      ),
      disj('Taque de cuisson', 20, 4, cable(5, 4, n('appareil', { type: 'cuisiniere' }))),
      disj('Garage', 32, 4, cable(5, 6, garage)),
    ),
  );
  const d = nouveauDocument();
  d.infos.client.nom = 'Maison Exemple (client inventé)';
  d.infos.client.adresse = { ...d.infos.client.adresse, rue: 'Rue des Exemples', numero: '12', codePostal: '4000', commune: 'Liège' };
  d.infos.reseau.tension = '3 × 400 V + N ~ 50 Hz';
  d.infos.reseau.schemaTerre = 'TT';
  d.schema = {
    ...d.schema,
    enfants: [
      n(
        'cable',
        { typeCable: 'EXVB', nbConducteurs: 4, terre: false, section: 10 },
        n('compteur', {}, n('cable', { typeCable: 'XVB', nbConducteurs: 4, terre: false, section: 10 }, tableau)),
      ),
    ],
  };
  await writeFile(sortie, versTexte(d));
  console.log(sortie);
} finally {
  await serveur.close();
}
process.exit(0);
