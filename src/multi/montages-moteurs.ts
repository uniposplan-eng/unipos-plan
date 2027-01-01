// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Multifilaire libre : montages de moteurs, de pompes et de mesure. Reliés d'après les dessins des fabricants ; chacun
// est essayé par les tests (marche, arrêt, défaut, coupure).

import { t } from '../langues';
import type { ElementLibre } from '../modele/types';
import { commande, Dessin, HAUT_L, reseau, Y_PE, type Contenu, type Facon } from './montage-dessin';
import type { Montage } from './montages';

const MONO = { poles: 2, neutre: true };

/** Départ d'un moteur : disjoncteur, contacteur (posé plus tard, avec sa bobine), relais thermique, moteur. */
export function depart(d: Dessin, x: number, n: number): ElementLibre {
  d.pose('disjoncteur', x, 17, { repere: n === 1 ? 'Q1' : 'Q3' });
  d.phases(x, HAUT_L, 17);
  d.phases(x, 21, 27);
  d.phases(x, 31, 36);
  d.phases(x, 40, 48);
  d.pose('moteur-tri', x, 48, { repere: `M${n}` });
  d.fil([x + 6, Y_PE], [x + 6, 48]);
  return d.pose('relais-thermique', x, 36, { repere: `F${n}` });
}

/** Plusieurs postes : les arrêts l'un après l'autre, les marches côte à côte ; voyants de marche et de défaut. */
function postes(): Contenu {
  const d = new Dessin();
  reseau(d);
  const f1 = depart(d, 14, 1);
  commande(d, 48, 106, 62);
  const [, , , , km] = d.colonne(
    60,
    19,
    62,
    ['contact-o', 21, { maitre: f1.id, p: { bornes: '95-96' } }],
    ['poussoir-o', 27, { repere: 'S1' }],
    ['poussoir-o', 33, { repere: 'S2' }],
    ['poussoir-f', 41, { repere: 'S3' }],
    ['bobine', 52, { repere: 'KM1' }],
  );
  d.fil([60, 39], [80, 39], [80, 41]);
  d.fil([70, 39], [70, 41]);
  d.pose('poussoir-f', 70, 41, { repere: 'S4' });
  d.pose('contact-f', 80, 41, { maitre: km!.id, p: { bornes: '13-14' } });
  d.fil([80, 45], [80, 48], [60, 48]);
  d.fil([70, 45], [70, 48]);
  d.colonne(
    92,
    19,
    62,
    ['contact-f', 30, { maitre: km!.id, p: { bornes: '23-24' } }],
    ['voyant', 46, { repere: 'H1', p: { couleur: 'GN' } }],
  );
  d.colonne(
    104,
    19,
    62,
    ['contact-f', 30, { maitre: f1.id, p: { bornes: '97-98' } }],
    ['voyant', 46, { repere: 'H2', p: { couleur: 'RD' } }],
  );
  d.pose('contacteur-poles', 14, 27, { maitre: km!.id });
  return d.contenu();
}

function commande24(_: Facon, alaTerre = false): Contenu {
  const d = new Dessin();
  reseau(d);
  const f1 = depart(d, 14, 1);
  // En miroir : la phase à droite, le neutre à gauche.
  d.pose('disjoncteur', 54, 15, { repere: 'Q2', miroir: true, p: MONO });
  d.fil([54, 6], [54, 15]);
  d.fil([52, 12], [52, 15]);
  d.pose('transformateur', 54, 20, { repere: 'T1', miroir: true });
  d.fil([54, 19], [54, 20]);
  d.fil([52, 19], [52, 20]);
  d.fil([52, 24], [52, 25], [46, 25], [46, 62], [84, 62]);
  // Juste à la sortie du transformateur, sur le fil commun.
  if (alaTerre) {
    d.fil([46, 30], [41, 30], [41, 32]);
    d.pose('terre', 41, 32);
  }
  d.pose('fusible', 54, 25, { repere: 'F2' });
  d.fil([54, 24], [54, 25]);
  d.fil([54, 29], [84, 29]);
  const [, , , km] = d.colonne(
    68,
    29,
    62,
    ['contact-o', 31, { maitre: f1.id, p: { bornes: '95-96' } }],
    ['poussoir-o', 36, { repere: 'S1' }],
    ['poussoir-f', 43, { repere: 'S2' }],
    ['bobine', 53, { repere: 'KM1' }],
  );
  d.fil([68, 41], [78, 41], [78, 43]);
  d.pose('contact-f', 78, 43, { maitre: km!.id });
  d.fil([78, 47], [78, 50], [68, 50]);
  d.pose('contacteur-poles', 14, 27, { maitre: km!.id });
  return d.contenu();
}

/** Puissance d'un moteur à deux sens ; rend le relais thermique et de quoi poser les deux contacteurs. */
function puissanceDeuxSens(d: Dessin): { f1: ElementLibre; contacteurs: (km1: ElementLibre, km2: ElementLibre) => void } {
  const x2 = 34;
  reseau(d);
  d.pose('disjoncteur', 14, 15, { repere: 'Q1' });
  d.phases(14, HAUT_L, 15);
  d.phases(14, 19, 26);
  for (const i of [0, 1, 2]) {
    d.fil([14 + 2 * i, 21 + i], [x2 + 2 * i, 21 + i], [x2 + 2 * i, 26]);
    d.fil([x2 + 2 * i, 30], [x2 + 2 * i, 32 + i], [18 - 2 * i, 32 + i]);
  }
  d.phases(14, 30, 38);
  d.phases(14, 42, 49);
  d.pose('moteur-tri', 14, 49, { repere: 'M1' });
  d.fil([20, Y_PE], [20, 49]);
  return {
    f1: d.pose('relais-thermique', 14, 38, { repere: 'F1' }),
    contacteurs: (km1, km2) => {
      d.pose('contacteur-poles', 14, 26, { maitre: km1.id });
      d.pose('contacteur-poles', x2, 26, { maitre: km2.id });
      // Verrouillage mécanique : même avec un contact soudé, les deux ne ferment jamais ensemble. Il s'arrête avant le nom.
      d.pose('verrouillage', 18, 26, { p: { long: x2 - 24 } });
    },
  };
}

/** On passe d'un sens à l'autre sans appuyer sur arrêt : boutons doubles, en plus des contacts croisés. */
function deuxSensBoutons(): Contenu {
  const d = new Dessin();
  const { f1, contacteurs } = puissanceDeuxSens(d);
  commande(d, 50, 98, 62);
  d.colonne(66, 19, 33, ['contact-o', 20, { maitre: f1.id, p: { bornes: '95-96' } }], ['poussoir-o', 26, { repere: 'S1' }]);
  // S3 au-dessus, S2 en dessous et en miroir : chaque voie descend tout droit.
  d.pose('poussoir-double', 66, 33, { repere: 'S3' });
  d.pose('poussoir-double', 69, 42, { repere: 'S2', miroir: true });
  d.fil([66, 37], [66, 42]);
  d.fil([69, 37], [69, 42]);
  d.fil([66, 32], [69, 32], [69, 33]);
  const km1 = d.pose('bobine', 60, 56, { repere: 'KM1' });
  const km2 = d.pose('bobine', 84, 56, { repere: 'KM2' });
  d.fil([66, 46], [66, 48], [60, 48], [60, 50]);
  d.fil([69, 46], [69, 48], [84, 48], [84, 50]);
  for (const [x, autre] of [
    [60, km2],
    [84, km1],
  ] as const) {
    d.pose('contact-o', x, 50, { maitre: autre.id, p: { bornes: '21-22' } });
    d.fil([x, 54], [x, 56]);
    d.fil([x, 60], [x, 62]);
  }
  // Maintien, chacun sur le bouton de son sens.
  d.fil([66, 40], [56, 40], [56, 42]);
  d.pose('contact-f', 56, 42, { maitre: km1.id, p: { bornes: '13-14' } });
  d.fil([56, 46], [56, 48], [60, 48]);
  d.fil([69, 32], [80, 32], [80, 33]);
  d.pose('contact-f', 80, 33, { maitre: km2.id, p: { bornes: '13-14' } });
  d.fil([80, 37], [80, 39], [69, 39]);
  contacteurs(km1, km2);
  return d.contenu();
}

/** Portail, monte-charge, pont : chaque fin de course arrête son sens et laisse repartir dans l'autre. */
function finsDeCourse(): Contenu {
  const d = new Dessin();
  const { f1, contacteurs } = puissanceDeuxSens(d);
  commande(d, 52, 100, 62);
  d.colonne(66, 19, 31, ['contact-o', 20, { maitre: f1.id, p: { bornes: '95-96' } }], ['poussoir-o', 26, { repere: 'S1' }]);
  d.fil([66, 31], [98, 31]);
  const km = [66, 88].map((x, i) => {
    d.colonne(x, 31, 48, ['poussoir-f', 32, { repere: `S${i + 2}` }], ['fin-de-course-o', 41, { repere: `B${i + 1}` }]);
    return d.pose('bobine', x, 55, { repere: `KM${i + 1}` });
  });
  [66, 88].forEach((x, i) => {
    d.pose('contact-o', x, 48, { maitre: km[1 - i]!.id, p: { bornes: '21-22' } });
    d.fil([x, 52], [x, 55]);
    d.fil([x, 59], [x, 62]);
    d.fil([x + 10, 31], [x + 10, 32]);
    d.pose('contact-f', x + 10, 32, { maitre: km[i]!.id, p: { bornes: '13-14' } });
    d.fil([x + 10, 36], [x + 10, 39], [x, 39]);
  });
  contacteurs(km[0]!, km[1]!);
  return d.contenu();
}

/** Moteur Dahlander : petite vitesse sur 1U 1V 1W ; grande vitesse sur 2U 2V 2W, avec 1U 1V 1W reliées ensemble. */
function deuxVitesses(): Contenu {
  const d = new Dessin();
  reseau(d);
  const q = [14, 28].map((x, i) => {
    d.phases(x, HAUT_L, 15);
    d.phases(x, 23, 28);
    return d.pose('disjoncteur-moteur', x, 15, { repere: `Q${i + 1}` });
  });
  d.phases(14, 32, 44);
  d.pose('moteur-deux-vitesses', 14, 44, { repere: 'M1' });
  d.fil([20, Y_PE], [20, 44]);
  d.fil([42, 28], [42, 26], [46, 26], [46, 28]);
  d.fil([44, 26], [44, 28]);
  for (const i of [0, 1, 2]) {
    d.fil([28 + 2 * i, 32], [28 + 2 * i, 56 - 2 * i], [14 + 2 * i, 56 - 2 * i], [14 + 2 * i, 50]);
    d.fil([42 + 2 * i, 32], [42 + 2 * i, 35 + 2 * i], [14 + 2 * i, 35 + 2 * i]);
  }

  commande(d, 58, 110, 62, 'Q3');
  d.colonne(
    70,
    19,
    35,
    ['contact-f', 20, { maitre: q[0]!.id, p: { bornes: '13-14' } }],
    ['contact-f', 25, { maitre: q[1]!.id, p: { bornes: '13-14' } }],
    ['poussoir-o', 30, { repere: 'S1' }],
  );
  d.fil([70, 35], [98, 35]);
  d.colonne(70, 35, 45, ['poussoir-f', 37, { repere: 'S2' }]);
  d.colonne(90, 35, 45, ['poussoir-f', 37, { repere: 'S3' }]);
  const [km1, km2, km3] = ([70, 104, 90] as const).map((x, i) => {
    d.fil([x, 60], [x, 62]);
    return d.pose('bobine', x, 56, { repere: `KM${i + 1}` });
  }) as [ElementLibre, ElementLibre, ElementLibre];
  for (const [x, maitre, p] of [
    [80, km1, '13-14'],
    [98, km3, '13-14'],
  ] as const) {
    d.fil([x, 35], [x, 37]);
    d.pose('contact-f', x, 37, { maitre: maitre.id, p: { bornes: p } });
    d.fil([x, 41], [x, 43], [x === 80 ? 70 : 90, 43]);
  }
  d.colonne(
    70,
    45,
    56,
    ['contact-o', 45, { maitre: km2.id, p: { bornes: '21-22' } }],
    ['contact-o', 50, { maitre: km3.id, p: { bornes: '21-22' } }],
  );
  d.colonne(90, 45, 56, ['contact-o', 45, { maitre: km1.id, p: { bornes: '21-22' } }]);
  // Le pont d'abord : KM2 n'est alimenté que par KM3 collé.
  d.fil([90, 50], [104, 50]);
  d.colonne(104, 50, 56, ['contact-f', 51, { maitre: km3.id, p: { bornes: '33-34' } }]);
  d.pose('contacteur-poles', 14, 28, { maitre: km1.id });
  d.pose('contacteur-poles', 28, 28, { maitre: km2.id });
  d.pose('contacteur-poles', 42, 28, { maitre: km3.id });
  return d.contenu();
}

/** Moteur monophasé : le courant traverse les trois pôles du relais thermique, sinon il déclenche tout seul. */
function monophase(): Contenu {
  const d = new Dessin();
  d.barre('L1', 4, 6);
  d.barre('N', 4, 8);
  d.barre('PE', 4, 10);
  d.pose('disjoncteur', 14, 14, { repere: 'Q1', p: MONO });
  d.fil([14, 6], [14, 14]);
  d.fil([16, 8], [16, 14]);
  d.fil([14, 18], [14, 23]);
  d.fil([16, 18], [16, 23]);
  d.fil([14, 27], [14, 34]);
  d.fil([16, 27], [16, 34]);
  const f1 = d.pose('relais-thermique', 14, 34, { repere: 'F1' });
  // Le neutre sort du deuxième pôle, remonte et repasse par le troisième.
  d.fil([16, 38], [16, 40], [22, 40], [22, 31], [18, 31], [18, 34]);
  d.fil([18, 38], [18, 43], [16, 43], [16, 48]);
  d.fil([14, 38], [14, 48]);
  d.pose('moteur-mono', 14, 48, { repere: 'M1' });
  d.fil([26, 10], [26, 46], [18, 46], [18, 48]);
  commande(d, 50, 76, 60);
  const [, , , km] = d.colonne(
    62,
    19,
    60,
    ['contact-o', 22, { maitre: f1.id, p: { bornes: '95-96' } }],
    ['poussoir-o', 29, { repere: 'S1' }],
    ['poussoir-f', 37, { repere: 'S2' }],
    ['bobine', 50, { repere: 'KM1' }],
  );
  d.fil([62, 35], [72, 35], [72, 37]);
  d.pose('contact-f', 72, 37, { maitre: km!.id });
  d.fil([72, 41], [72, 44], [62, 44]);
  d.pose('contacteur-poles', 14, 23, { maitre: km!.id, p: MONO });
  return d.contenu();
}

/** Moteur monophasé sur un disjoncteur moteur : la phase passe par deux pôles, le neutre par le troisième (Eaton, p. 8-5). */
function monophaseDisjoncteur(): Contenu {
  const d = new Dessin();
  d.barre('L1', 4, 6);
  d.barre('N', 4, 8);
  d.barre('PE', 4, 10);
  d.pose('disjoncteur-moteur', 16, 20, { repere: 'Q1' });
  d.fil([16, 6], [16, 20]);
  d.fil([20, 8], [20, 20]);
  // La phase sort du premier pôle, remonte et repasse par le deuxième.
  d.fil([16, 28], [16, 31], [9, 31], [9, 17], [18, 17], [18, 20]);
  d.fil([18, 28], [18, 42]);
  d.fil([20, 28], [20, 42]);
  d.pose('moteur-mono', 18, 42, { repere: 'M1' });
  d.fil([26, 10], [26, 39], [22, 39], [22, 42]);
  return d.contenu();
}

function progressif(): Contenu {
  const d = new Dessin();
  reseau(d);
  d.pose('disjoncteur', 14, 17, { repere: 'Q1' });
  d.phases(14, HAUT_L, 17);
  d.phases(14, 21, 28);
  d.pose('demarreur', 14, 28, { repere: 'U1' });
  d.phases(14, 34, 46);
  d.fil([22, Y_PE], [22, 43], [20, 43], [20, 46]);
  d.pose('moteur-tri', 14, 46, { repere: 'M1' });
  return d.contenu();
}

/** Une pompe, ou deux : chacune son commutateur MAN - 0 - AUTO, son flotteur ; un voyant de défaut, ou l'alarme de trop-plein. */
function pompes(combien: 1 | 2): Contenu {
  const d = new Dessin();
  const xs = combien === 1 ? [14] : [12, 28];
  reseau(d);
  const f = xs.map((x, i) => depart(d, x, i + 1));
  const base = combien === 1 ? 50 : 48;
  // Une seule pompe : la ligne va jusqu'au voyant de défaut.
  commande(d, base, combien === 1 ? base + 34 : base + 60, 62);
  xs.forEach((x, i) => {
    const c = base + 12 + 24 * i;
    d.colonne(c, 19, 29, ['contact-o', 21, { maitre: f[i]!.id, p: { bornes: '95-96' } }]);
    d.fil([c, 27], [c + 4, 27], [c + 4, 29]);
    d.pose('commutateur-3', c, 29, { repere: `S${i + 1}`, p: { un: 'MAN', deux: 'AUTO' } });
    // AUTO passe par le flotteur, MAN descend directement.
    d.fil([c + 4, 33], [c + 4, 36], [c + 8, 36], [c + 8, 39]);
    d.pose('flotteur-f', c + 8, 39, { repere: `B${i + 1}` });
    d.fil([c + 8, 43], [c + 8, 47], [c, 47]);
    const km = d.colonne(c, 33, 62, ['bobine', 52, { repere: `KM${i + 1}` }])[0]!;
    d.pose('contacteur-poles', x, 27, { maitre: km.id });
  });
  if (combien === 1)
    d.colonne(
      base + 34,
      19,
      62,
      ['contact-f', 29, { maitre: f[0]!.id, p: { bornes: '97-98' } }],
      ['voyant', 46, { repere: 'H1', p: { couleur: 'RD' } }],
    );
  else {
    // Trop-plein : avant les commutateurs et les relais thermiques, l'alarme marche même si les deux pompes sont arrêtées.
    const a = base + 52;
    d.colonne(a, 19, 62, ['flotteur-f', 39, { repere: 'B3' }], ['voyant', 52, { repere: 'H1', p: { couleur: 'RD' } }]);
    d.fil([a, 47], [a + 8, 47], [a + 8, 52]);
    d.pose('ronfleur', a + 8, 52, { repere: 'P1' });
    d.fil([a + 8, 56], [a + 8, 62]);
  }
  return d.contenu();
}

/** Trois transformateurs de courant, trois ampèremètres ; chaque secondaire a un point à la terre. */
function mesureCourant(): Contenu {
  const d = new Dessin();
  reseau(d);
  // Disjoncteur moteur : le moteur est protégé contre la surcharge aussi.
  d.pose('disjoncteur-moteur', 30, 15, { repere: 'Q1' });
  d.phases(30, HAUT_L, 15);
  d.fil([30, 23], [30, 25], [12, 25], [12, 28]);
  d.fil([32, 23], [32, 28]);
  d.fil([34, 23], [34, 25], [52, 25], [52, 28]);
  [12, 32, 52].forEach((x, i) => {
    d.pose('transformateur-courant', x, 28, { repere: `T${i + 1}` });
    d.pose('mesure', x + 10, 28, { repere: `P${i + 1}`, p: { signe: 'A' } });
    d.fil([x + 2, 29], [x + 5, 29], [x + 5, 26], [x + 10, 26], [x + 10, 28]);
    d.fil([x + 2, 31], [x + 5, 31], [x + 5, 34], [x + 10, 34], [x + 10, 32]);
    d.pose('terre', x + 10, 37);
    d.fil([x + 10, 34], [x + 10, 37]);
  });
  d.fil([12, 32], [12, 45], [30, 45], [30, 50]);
  d.fil([32, 32], [32, 50]);
  d.fil([52, 32], [52, 45], [34, 45], [34, 50]);
  d.pose('moteur-tri', 30, 50, { repere: 'M1' });
  d.fil([68, Y_PE], [68, 47], [36, 47], [36, 50]);
  return d.contenu();
}

/** Réseau ou groupe électrogène : l'inverseur ne relie jamais les deux. */
function secours(): Contenu {
  const d = new Dessin();
  d.barre('L1', 4, 6);
  d.barre('N', 4, 8);
  d.barre('PE', 4, 10);
  d.pose('disjoncteur', 12, 12, { repere: 'Q1', p: MONO });
  d.fil([12, 6], [12, 12]);
  d.fil([14, 8], [14, 12]);
  d.pose('generateur', 34, 12, { repere: 'G1', p: { entree: 'mono', terre: true } });
  d.fil([38, 18], [38, 20], [42, 20], [42, 10]);
  d.pose('disjoncteur', 34, 19, { repere: 'Q2', p: MONO });
  d.fil([34, 18], [34, 19]);
  d.fil([36, 18], [36, 19]);
  d.pose('inverseur-source', 20, 30, { repere: 'S1', p: MONO });
  // Réseau à gauche de chaque pôle, groupe à droite.
  d.fil([12, 16], [12, 26], [20, 26], [20, 30]);
  d.fil([14, 16], [14, 22], [25, 22], [25, 30]);
  d.fil([34, 23], [34, 24], [22, 24], [22, 30]);
  d.fil([36, 23], [36, 28], [27, 28], [27, 30]);
  d.fil([21, 34], [21, 46]);
  d.fil([26, 34], [26, 40], [23, 40], [23, 46]);
  d.pose('appareil', 21, 46, { repere: 'E1', p: { titre: t('Tableau secouru') } });
  d.fil([7, 10], [7, 42], [25, 42], [25, 46]);
  return d.contenu();
}

/** Pompe commandée par un relais de niveau et ses trois sondes. */
function niveauSondes(): Contenu {
  const d = new Dessin();
  reseau(d);
  const f1 = depart(d, 14, 1);
  commande(d, 50, 92, 62);
  d.pose('relais-niveau', 64, 28, { repere: 'KA1' });
  d.fil([64, 19], [64, 28]);
  d.fil([66, 28], [66, 25], [58, 25], [58, 62]);
  d.pose('bloc', 64, 42, { p: { titre: t('Sondes'), haut: 'B1 B2 B3', bas: '', droite: '' } });
  for (const x of [64, 66, 68]) d.fil([x, 34], [x, 42]);
  d.colonne(70, 19, 28, ['contact-o', 21, { maitre: f1.id, p: { bornes: '95-96' } }]);
  d.fil([72, 34], [72, 38], [82, 38], [82, 48]);
  const km = d.colonne(82, 48, 62, ['bobine', 48, { repere: 'KM1' }])[0]!;
  d.pose('contacteur-poles', 14, 27, { maitre: km.id });
  return d.contenu();
}

/** Un relais surveille les trois phases : son contact est dans la commande du moteur. */
function controlePhases(): Contenu {
  const d = new Dessin();
  reseau(d);
  const f1 = depart(d, 14, 1);
  d.pose('disjoncteur', 32, 17, { repere: 'Q3' });
  d.phases(32, HAUT_L, 17);
  d.phases(32, 21, 30);
  const ka = d.pose('relais-mesure', 32, 30, { repere: 'KA1', p: { signe: 'm < 3' } });
  commande(d, 54, 86, 62);
  const [, , , , km] = d.colonne(
    68,
    19,
    62,
    ['contact-f', 20, { maitre: ka.id, p: { bornes: '11-14' } }],
    ['contact-o', 26, { maitre: f1.id, p: { bornes: '95-96' } }],
    ['poussoir-o', 32, { repere: 'S1' }],
    ['poussoir-f', 40, { repere: 'S2' }],
    ['bobine', 52, { repere: 'KM1' }],
  );
  d.fil([68, 38], [78, 38], [78, 40]);
  d.pose('contact-f', 78, 40, { maitre: km!.id });
  d.fil([78, 44], [78, 47], [68, 47]);
  d.pose('contacteur-poles', 14, 27, { maitre: km!.id });
  return d.contenu();
}

/** Réseau ou groupe, tout seul : deux contacteurs à quatre pôles qui se bloquent l'un l'autre. */
function secoursAuto(): Contenu {
  const d = new Dessin();
  const p = { poles: 4, neutre: true };
  reseau(d);
  [0, 1, 2, 3].forEach((i) => {
    d.fil([10 + 2 * i, 6 + 2 * i], [10 + 2 * i, 16]);
    d.fil([10 + 2 * i, 20], [10 + 2 * i, 26]);
    d.fil([10 + 2 * i, 30], [10 + 2 * i, 48]);
    d.fil([30 + 2 * i, 21], [30 + 2 * i, 24]);
    d.fil([30 + 2 * i, 28], [30 + 2 * i, 30]);
    d.fil([30 + 2 * i, 34], [30 + 2 * i, 37 + 2 * i], [10 + 2 * i, 37 + 2 * i]);
  });
  d.pose('disjoncteur', 10, 16, { repere: 'Q1', p });
  d.pose('generateur', 30, 15, { repere: 'G1', p: { terre: true } });
  d.fil([38, 21], [40, 21], [40, Y_PE]);
  d.pose('disjoncteur', 30, 24, { repere: 'Q2', p });
  d.pose('tableau', 10, 48, { repere: 'TD1' });
  d.fil([18, Y_PE], [18, 48]);
  // Commande du côté du groupe : prise sur ses propres bornes.
  d.pose('disjoncteur', 46, 24, { repere: 'Q4', miroir: true, p: MONO });
  d.fil([30, 23], [46, 23], [46, 24]);
  d.fil([36, 22], [44, 22], [44, 24]);
  d.fil([46, 28], [46, 30], [58, 30]);
  d.fil([44, 28], [44, 62], [58, 62]);
  commande(d, 72, 104, 62, 'Q3');
  const ka = d.colonne(84, 19, 62, ['bobine-relais', 48, { repere: 'KA1' }])[0]!;
  const [, , km1] = d.colonne(
    98,
    19,
    62,
    ['contact-f', 25, { maitre: ka.id, p: { bornes: '11-14' } }],
    ['contact-o', 33],
    ['bobine', 48, { repere: 'KM1' }],
  );
  const [, , km2] = d.colonne(
    56,
    30,
    62,
    ['contact-o', 32, { maitre: ka.id, p: { bornes: '21-22' } }],
    ['contact-o', 40, { maitre: km1!.id }],
    ['bobine', 48, { repere: 'KM2' }],
  );
  // Le contact de KM2 dans la colonne de KM1 : KM2 n'existe qu'une fois posé.
  const i = d.elements.findIndex((x) => x.x === 98 && x.y === 33);
  d.elements[i] = { ...d.elements[i]!, maitre: km2!.id };
  d.pose('contacteur-poles', 10, 26, { maitre: km1!.id, p });
  d.pose('contacteur-poles', 30, 30, { maitre: km2!.id, p });
  return d.contenu();
}

/**
 * Démarrage direct d'un moteur à six bornes, couplé pour de bon par ses barrettes. Réseau 3 × 230 V sans neutre : en
 * triangle, la commande entre deux phases. Réseau 3 × 400 V avec neutre : en étoile.
 */
function couple(en: 'triangle' | 'etoile'): Contenu {
  const d = new Dessin();
  reseau(d, en === 'triangle' ? ['L1', 'L2', 'L3', 'PE'] : undefined);
  d.pose('disjoncteur', 14, 16, { repere: 'Q1' });
  d.phases(14, HAUT_L, 16);
  d.phases(14, 20, 25);
  d.phases(14, 29, 34);
  d.phases(14, 38, 47);
  const f1 = d.pose('relais-thermique', 14, 34, { repere: 'F1' });
  d.pose('moteur-tri-6', 14, 47, { repere: 'M1' });
  d.fil([20, Y_PE], [20, 47]);
  if (en === 'triangle')
    // Barrettes U1-W2, V1-U2 et W1-V2.
    for (const i of [0, 1, 2])
      d.fil([14 + 2 * i, 41 + i], [30 - 2 * i, 41 + i], [30 - 2 * i, 57 - i], [14 + 2 * i, 57 - i], [14 + 2 * i, 53]);
  else {
    d.fil([14, 53], [14, 55], [18, 55], [18, 53]);
    d.fil([16, 53], [16, 55]);
  }

  commande(d, 58, 82, 60, 'Q2', en === 'triangle' ? 'L2' : 'N');
  const [, , , km] = d.colonne(
    70,
    19,
    60,
    ['contact-o', 22, { maitre: f1.id, p: { bornes: '95-96' } }],
    ['poussoir-o', 29, { repere: 'S1' }],
    ['poussoir-f', 37, { repere: 'S2' }],
    ['bobine', 50, { repere: 'KM1' }],
  );
  d.fil([70, 35], [80, 35], [80, 37]);
  d.pose('contact-f', 80, 37, { maitre: km!.id });
  d.fil([80, 41], [80, 44], [70, 44]);
  d.pose('contacteur-poles', 14, 25, { maitre: km!.id });
  return d.contenu();
}

// liste-a-traduire (affichée avec t())
export const MONTAGES_MOTEURS: readonly Montage[] = [
  {
    cle: 'moteur-triangle',
    nom: 'Moteur en triangle, réseau 3 × 230 V sans neutre',
    famille: 'moteur',
    aide: 'Moteur marqué 230/400 V sur un réseau 3 × 230 V : barrettes en triangle. La commande est prise entre deux phases, L1 et L2. Régler F1 sur le plus grand courant de la plaque. Appuyer sur S1 avant de couper Q1 : sinon, le moteur repart quand on referme Q1.',
    faire: () => couple('triangle'),
  },
  {
    cle: 'moteur-etoile',
    nom: 'Moteur en étoile, réseau 3 × 400 V',
    famille: 'moteur',
    aide: 'Moteur marqué 230/400 V sur un réseau 3 × 400 V : barrettes en étoile, W2, U2 et V2 ensemble. Régler F1 sur le plus petit courant de la plaque. Appuyer sur S1 avant de couper Q1 : sinon, le moteur repart quand on referme Q1.',
    faire: () => couple('etoile'),
  },
  {
    cle: 'postes',
    nom: 'Moteur : commandé de deux endroits, avec voyants',
    famille: 'moteur',
    aide: 'Les arrêts S1 et S2 sont l’un après l’autre, les marches S3 et S4 côte à côte. H1 : en marche. H2 : le relais thermique a déclenché. Appuyer sur S1 avant de couper Q1 : sinon, le moteur repart quand on referme Q1.',
    faire: postes,
  },
  {
    cle: 'commande-24v',
    nom: 'Moteur : commande en 24 V',
    famille: 'moteur',
    aide: 'Le transformateur T1 donne 24 V aux boutons et à la bobine : KM1 doit avoir une bobine 24 V. Relier à la terre le fil commun du 24 V, côté A2 de la bobine : F2 seul suffit alors. Sans terre, protéger les deux fils et mettre un contrôleur d’isolement. D’après l’étude de la machine : sinon, un défaut reste caché et peut empêcher l’arrêt (RGIE 5.3.3.2 f).',
    aideALaTerre:
      'Le transformateur T1 donne 24 V aux boutons et à la bobine : KM1 doit avoir une bobine 24 V. Le fil commun, côté A2 de la bobine, est relié à la terre ici, à un seul endroit : F2 seul suffit alors, et un défaut vers la carcasse ne reste pas caché. Interdit sur un circuit en très basse tension de sécurité, TBTS (RGIE Livre 1, 4.2.5.5).',
    faire: commande24,
  },
  {
    cle: 'deux-sens-boutons',
    nom: 'Moteur : deux sens, sans passer par l’arrêt',
    famille: 'moteur',
    aide: 'S2 et S3 sont des boutons doubles : chacun coupe l’autre sens avant de lancer le sien. Les contacts croisés de KM1 et KM2 restent obligatoires. Appuyer sur S1 avant de couper Q1 : sinon, le moteur repart quand on referme Q1.',
    faire: deuxSensBoutons,
  },
  {
    cle: 'fins-de-course',
    nom: 'Moteur : deux sens avec fins de course',
    famille: 'moteur',
    aide: 'B1 arrête le premier sens, B2 le deuxième ; on peut toujours repartir dans l’autre sens. Pour un portail ou un monte-charge. Appuyer sur S1 avant de couper Q1 : sinon, le moteur repart quand on referme Q1.',
    faire: finsDeCourse,
  },
  {
    cle: 'deux-vitesses',
    nom: 'Moteur : deux vitesses (Dahlander)',
    famille: 'moteur',
    aide: 'S2 : petite vitesse, sur 1U 1V 1W. S3 : grande vitesse, KM3 relie 1U 1V 1W ensemble, puis KM2 alimente 2U 2V 2W. On passe par l’arrêt S1. Seulement pour un moteur Dahlander : avec deux bobinages séparés, pas de KM3, l’autre jeu de bornes reste libre.',
    faire: deuxVitesses,
  },
  {
    cle: 'monophase',
    nom: 'Moteur monophasé avec relais thermique',
    famille: 'moteur',
    aide: 'Le courant traverse les trois pôles de F1 : sans cela, le relais croit qu’il manque une phase et déclenche. Appuyer sur S1 avant de couper Q1 : sinon, le moteur repart quand on referme Q1.',
    faire: monophase,
  },
  {
    cle: 'monophase-disjoncteur',
    nom: 'Moteur monophasé avec disjoncteur moteur',
    famille: 'moteur',
    aide: 'Q1 a trois pôles et le courant les traverse tous : la phase par les deux premiers, le neutre par le troisième. Sans cela, il croit qu’il manque une phase et déclenche. Après une panne de courant, le moteur repart seul : s’il peut blesser quelqu’un, prendre un contacteur avec boutons, ou un déclencheur à minimum de tension.',
    faire: monophaseDisjoncteur,
  },
  {
    cle: 'progressif',
    nom: 'Moteur : démarreur progressif',
    famille: 'moteur',
    aide: 'Le démarreur U1 fait monter la tension doucement. Ses commandes et sa protection se raccordent d’après sa notice. Attention : moteur arrêté, ses bornes peuvent rester sous tension. Couper Q1 avant d’y toucher.',
    faire: progressif,
  },
  {
    cle: 'pompe',
    nom: 'Pompe : flotteur, manuel ou automatique',
    famille: 'moteur',
    aide: 'Sur AUTO, le flotteur B1 met la pompe en marche quand l’eau est haute. Sur MAN, elle tourne tout de suite. H1 : le relais thermique a déclenché. Le régler sur réarmement manuel : sinon, la pompe repart toute seule quand il a refroidi. Un flotteur a souvent trois fils : voir sa notice, et isoler celui qui ne sert pas.',
    faire: () => pompes(1),
  },
  {
    cle: 'deux-pompes',
    nom: 'Deux pompes, avec alarme de trop-plein',
    famille: 'moteur',
    aide: 'B1 est placé plus bas que B2 : la deuxième pompe vient aider quand l’eau monte encore. B3 est tout en haut : H1 et P1 préviennent que l’eau va déborder, même si les deux pompes sont en défaut. Si Q2 coupe, l’alarme se tait aussi : il existe des alarmes avec une pile. Chaque pompe a sa protection et son commutateur. Relais thermiques sur réarmement manuel : sinon, une pompe repart toute seule quand le sien a refroidi.',
    faire: () => pompes(2),
  },
  {
    cle: 'mesure-courant',
    nom: 'Mesure du courant : trois transformateurs, trois ampèremètres',
    famille: 'tertiaire',
    aide: 'Ne jamais ouvrir le secondaire d’un transformateur de courant quand le moteur tourne. D’habitude, une borne de chaque secondaire est à la terre, sauf si la notice dit autre chose.',
    faire: mesureCourant,
  },
  {
    cle: 'secours',
    nom: 'Réseau ou groupe électrogène',
    famille: 'depart',
    aide: 'S1 choisit le réseau ou le groupe, avec une position arrêt entre les deux : le groupe ne peut jamais envoyer du courant dans le réseau. La masse du groupe est reliée à la terre. La mise à la terre de son neutre n’est pas dessinée : sans elle, les différentiels peuvent ne pas couper, voir sa notice. Il faut des différentiels après S1, dans le tableau secouru : celui du réseau ne protège pas quand le groupe tourne.',
    faire: secours,
  },
  {
    cle: 'secours-auto',
    nom: 'Réseau ou groupe électrogène, automatique',
    famille: 'depart',
    aide: 'KA1 surveille ici une seule phase du réseau ; en vrai, un relais surveille les trois. Il colle KM1 (réseau) ; sans réseau, KM2 colle (groupe). Chacun est bloqué par le contact de repos de l’autre ; ajouter le verrouillage mécanique. Démarrage du groupe et mise à la terre de son neutre : voir sa notice. Il faut des différentiels dans TD1 : celui du réseau ne protège pas quand le groupe tourne.',
    faire: secoursAuto,
  },
  {
    cle: 'niveau-sondes',
    nom: 'Pompe : relais de niveau à trois sondes',
    famille: 'moteur',
    aide: 'Sondes B1 en haut, B2 en bas, B3 au fond (commun). KA1 fait tourner la pompe entre les deux niveaux ; remplir ou vider se choisit sur le relais, ou par le contact utilisé : voir la notice. Ailleurs, les bornes s’appellent C, MAX et MIN. Pour un liquide qui conduit, comme l’eau.',
    faire: niveauSondes,
  },
  {
    cle: 'controle-phases',
    nom: 'Moteur : contrôle des phases',
    famille: 'moteur',
    aide: 'S’il manque une phase, le contact de KA1 s’ouvre et KM1 retombe. Moteur en marche, certains relais ne voient pas une phase perdue : prendre un modèle prévu pour cela, voir la notice. F1 reste nécessaire. Quand la phase revient, il faut appuyer de nouveau sur S2.',
    faire: controlePhases,
  },
];
