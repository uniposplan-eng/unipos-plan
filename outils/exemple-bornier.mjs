// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Petit exemple pour expliquer le bornier (jeu de barres) sur le schéma unifilaire (questions de
// l'utilisateur du 3/11/2026) : compteur → coffret (grande barre noire) → 300 mA tétra → câble VOB
// 4 × 16 → bornier (le trait sous le 300 mA, pas de symbole dans le RGIE) → un câble par départ
// (VOB 2 × 10 vers un 30 mA mono, VOB 4 × 16 vers un 30 mA tétra, VOB 2 × 6 vers le disjoncteur de la
// taque) → leurs circuits. Remarque de l'utilisateur du 3/11/2026 : montrer aussi le bornier qui
// alimente les disjoncteurs (sous le 30 mA tétra : câble VOB 4 × 10 → bornier → un câble par
// disjoncteur). Puis (3/11 au soir) : le jeu de barres dans son cadre en pointillés, et le bornier
// (petit rond) gardé à part, ici sous le 30 mA tétra.
//
//   node outils/exemple-bornier.mjs [sortie.unipos]

import path from 'node:path';
import { writeFile } from 'node:fs/promises';
import { createServer } from 'vite';

const sortie = path.resolve(process.argv[2] ?? '../essais/Exemple bornier.unipos');
const s = await createServer({ root: process.cwd(), logLevel: 'error', server: { middlewareMode: true } });
const { nouveauDocument, creerNoeud } = await s.ssrLoadModule('/src/modele/document.ts');
const { versTexte } = await s.ssrLoadModule('/src/modele/fichier.ts');

const N = (type, p = {}, enfants = []) => creerNoeud(type, p, enfants);
const circuit = (nom, calibre, section, enfants) =>
  N('disjoncteur', { calibre, nomCircuit: nom }, [
    N('cable', { typeCable: 'XVB', section, nbConducteurs: 3, terre: true, pose: 'encastree' }, enfants),
  ]);
const prises = (n) => Array.from({ length: n }, () => N('prise'));

const doc = nouveauDocument();
doc.infos.client.nom = 'Exemple bornier';
const arrivee = doc.schema.enfants[0].enfants[0].enfants[0];
arrivee.proprietes = { ...arrivee.proprietes, nbConducteurs: 4, section: 16 };
const d300 = arrivee.enfants[0].enfants[1];
d300.proprietes = { ...d300.proprietes, poles: 4, calibre: 63 };
const fil = (section, n, enfants) =>
  N('cable', { typeCable: 'VOB', section, nbConducteurs: n, terre: false, pose: 'indeterminee' }, enfants);
d300.enfants = [
  fil(16, 4, [
    N('jeu-de-barres', { reference: 'Legrand 400409', modules: 8 }, [
      fil(10, 2, [
        N('differentiel', { sensibilite: 30, calibre: 40 }, [
          circuit('Prises cuisine', 20, 2.5, prises(3)),
          circuit('Éclairage', 16, 1.5, [N('interrupteur', {}, [N('point-lumineux')])]),
        ]),
      ]),
      fil(16, 4, [
        N('differentiel', { sensibilite: 30, calibre: 40, poles: 4 }, [
          fil(10, 4, [
            N('bornier', { poles: 4 }, [
              fil(2.5, 2, [circuit('Prises chambres', 20, 2.5, prises(4))]),
              fil(2.5, 2, [circuit('Lave-linge', 20, 2.5, prises(1))]),
              fil(2.5, 2, [circuit('Prises bureau', 20, 2.5, prises(2))]),
            ]),
          ]),
        ]),
      ]),
      fil(6, 2, [circuit('Taque de cuisson', 32, 6, [N('boite', {}, [N('appareil', { type: 'cuisiniere' })])])]),
    ]),
  ]),
];
await writeFile(sortie, versTexte(doc), 'utf8');
await s.close();
console.log(`Enregistré : ${sortie}`);
