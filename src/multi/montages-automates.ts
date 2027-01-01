// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Multifilaire libre : montages de machines. L'arrêt d'urgence suit la notice d'un relais de sécurité à deux canaux ;
// l'automate, les façons de raccorder de son manuel.

import { commande, Dessin, HAUT_L, reseau, Y_PE, type Contenu } from './montage-dessin';
import { depart } from './montages-moteurs';
import type { Montage } from './montages';

/** Deux canaux, réarmement surveillé, deux contacteurs l'un derrière l'autre. */
function arretUrgence(): Contenu {
  const d = new Dessin();
  reseau(d);
  // Disjoncteur moteur : le moteur est protégé contre la surcharge aussi, sans relais thermique à part.
  d.pose('disjoncteur-moteur', 12, 15, { repere: 'Q1' });
  d.phases(12, HAUT_L, 15);
  d.phases(12, 23, 24);
  d.phases(12, 28, 34);
  d.phases(12, 38, 48);
  d.pose('moteur-tri', 12, 48, { repere: 'M1' });
  d.fil([18, Y_PE], [18, 48]);

  const x = 50;
  d.barre('+24V', x - 14, 17);
  d.barre('0V', x - 14, 62);
  d.pose('relais-securite', x, 44, { repere: 'KA1' });
  d.pose('arret-urgence', x + 4, 25, { repere: 'S1', p: { contacts: 2, bornes: '11-12', bornes2: '21-22' } });
  d.fil([x, 44], [x, 40], [x - 8, 40], [x - 8, 17]);
  d.fil([x, 50], [x, 62]);
  // Premier canal : S11, le contact, S12 ; deuxième canal : S21, le contact, S22.
  d.fil([x + 2, 44], [x + 2, 38], [x - 6, 38], [x - 6, 22], [x + 4, 22], [x + 4, 25]);
  d.fil([x + 4, 29], [x + 4, 44]);
  d.fil([x + 6, 44], [x + 6, 36], [x + 11, 36], [x + 11, 22], [x + 8, 22], [x + 8, 25]);
  d.fil([x + 8, 29], [x + 8, 44]);
  d.fil([x + 16, 17], [x + 16, 44]);
  // Réarmer ne démarre rien : il faut encore la marche S4, tenue par les deux contacteurs l'un après l'autre.
  d.colonne(x + 41, 17, 43, ['poussoir-o', 19, { repere: 'S3' }], ['poussoir-f', 28, { repere: 'S4' }]);
  d.fil([x + 41, 43], [x + 12, 43], [x + 12, 44]);
  d.fil([x + 14, 43], [x + 14, 44]);

  const km1 = d.pose('bobine', x + 12, 54, { repere: 'KM1' });
  const km2 = d.pose('bobine', x + 24, 54, { repere: 'KM2' });
  d.fil([x + 12, 50], [x + 12, 54]);
  d.fil([x + 14, 50], [x + 14, 52], [x + 24, 52], [x + 24, 54]);
  d.fil([x + 16, 50], [x + 16, 51], [x + 36, 51], [x + 36, 54]);
  d.pose('voyant', x + 36, 54, { repere: 'H1', p: { couleur: 'RD' } });
  for (const i of [12, 24, 36]) d.fil([x + i, 58], [x + i, 62]);
  d.fil([x + 41, 25], [x + 52, 25], [x + 52, 26]);
  d.pose('contact-f', x + 52, 26, { maitre: km1.id, p: { bornes: '13-14' } });
  d.fil([x + 52, 30], [x + 52, 32]);
  d.pose('contact-f', x + 52, 32, { maitre: km2.id, p: { bornes: '13-14' } });
  d.fil([x + 52, 36], [x + 52, 38], [x + 41, 38]);
  // Réarmement : le bouton, puis les contacts de repos des deux contacteurs (un contacteur resté collé l'empêche).
  d.fil([x + 4, 33], [x + 20, 33], [x + 20, 22], [x + 28, 22]);
  d.colonne(
    x + 28,
    22,
    42,
    ['poussoir-f', 24, { repere: 'S2' }],
    ['contact-o', 30, { maitre: km1.id, p: { bornes: '21-22' } }],
    ['contact-o', 36, { maitre: km2.id, p: { bornes: '21-22' } }],
  );
  d.fil([x + 28, 42], [x + 10, 42], [x + 10, 44]);
  d.pose('contacteur-poles', 12, 24, { maitre: km1.id });
  d.pose('contacteur-poles', 12, 34, { maitre: km2.id });
  return d.contenu();
}

/** Trois feuilles : les entrées, les sorties, et le moteur que l'automate commande. */
function automate(): Contenu[] {
  const e = new Dessin();
  e.barre('+24V', 8, 14);
  e.barre('0V', 8, 54);
  e.pose('automate-entrees', 40, 42, { repere: 'A1' });
  e.colonne(20, 14, 38, ['poussoir-f', 22, { repere: 'S1' }]);
  e.fil([20, 38], [40, 38], [40, 42]);
  e.colonne(32, 14, 36, ['poussoir-o', 22, { repere: 'S2' }]);
  e.fil([32, 36], [42, 36], [42, 42]);
  // Détecteur à trois fils : brun au plus, bleu au moins, noir vers l'entrée.
  e.fil([60, 14], [60, 22]);
  e.pose('proximite-3', 60, 22, { repere: 'B1' });
  e.fil([60, 26], [60, 54]);
  e.fil([62, 24], [65, 24], [65, 34], [44, 34], [44, 42]);
  e.colonne(76, 14, 36, ['fin-de-course-f', 22, { repere: 'B2' }]);
  e.fil([76, 36], [46, 36], [46, 42]);
  e.fil([40, 48], [40, 54]);

  const s = new Dessin();
  s.barre('+24V', 8, 14, 50);
  s.barre('0V', 8, 58, 50);
  s.fil([16, 14], [16, 22]);
  // Sorties à transistors : la carte reçoit le plus et le moins (à relais : une seule borne par groupe, « 1L »).
  s.pose('automate-sorties', 16, 22, { repere: 'A1', p: { alimentation: '3L+ 3M' } });
  s.fil([18, 22], [18, 18], [49, 18], [49, 58]);
  const [ka] = s.colonne(16, 28, 58, ['bobine-relais', 44, { repere: 'KA1' }]);
  s.fil([18, 28], [18, 38], [30, 38], [30, 44]);
  s.pose('voyant', 30, 44, { repere: 'H1', p: { couleur: 'GN' } });
  s.fil([30, 48], [30, 58]);
  s.fil([20, 28], [20, 36], [44, 36], [44, 44]);
  s.pose('electrovanne', 44, 44, { repere: 'Y1' });
  s.fil([44, 48], [44, 58]);
  commande(s, 64, 88, 58);
  const p = new Dessin();
  reseau(p);
  const f1 = depart(p, 14, 1);
  const [, , km] = s.colonne(
    80,
    19,
    58,
    ['contact-o', 22, { maitre: f1.id, p: { bornes: '95-96' } }],
    ['contact-f', 30, { maitre: ka!.id, p: { bornes: '11-14' } }],
    ['bobine', 44, { repere: 'KM1' }],
  );
  p.pose('contacteur-poles', 14, 27, { maitre: km!.id });
  return [e.contenu(), s.contenu(), p.contenu()];
}

// liste-a-traduire (affichée avec t())
export const MONTAGES_AUTOMATES: readonly Montage[] = [
  {
    cle: 'arret-urgence',
    nom: 'Arrêt d’urgence avec relais de sécurité',
    famille: 'automate',
    aide: 'S1 a deux contacts, un par canal. S2 réarme, seulement si KM1 et KM2 sont retombés ; réarmer ne démarre rien, il faut appuyer sur S4. S3 : arrêt de tous les jours. 41-42 : voyant seulement, jamais la sécurité. Numéros, départ du réarmement (S12 ou S33), fusible et protection des bobines : voir la notice. Le niveau de sécurité se décide d’après les risques.',
    faire: arretUrgence,
  },
  {
    cle: 'automate',
    nom: 'Automate et ses commandes en 24 V',
    feuilles: ['Entrées', 'Sorties', 'Puissance'],
    famille: 'automate',
    aide: 'Boutons et capteurs vont aux entrées (1M au 0 V : pour des capteurs PNP), bobines et voyants partent des sorties. Le relais KA1 sépare le 24 V de l’automate du 230 V de KM1. Ici, sorties à transistors. À relais : une seule borne par groupe, et une diode près de chaque bobine en continu. L’alimentation de l’automate n’est pas dessinée.',
    faire: automate,
  },
];
