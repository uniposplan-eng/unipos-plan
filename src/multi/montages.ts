// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Multifilaire libre : montages tout faits, posés sur une feuille puis modifiables comme le reste. Aucune valeur
// (calibre, puissance) n'est écrite : c'est à l'électricien de les donner.

import { nouvelId } from '../modele/document';
import { t } from '../langues';
import type { FeuilleLibre, MultiLibre } from '../modele/types';
import { boiteDe } from './catalogue';
import { tailleDe } from './format';
import { PAS } from './grille';
import { auMilieuDesColonnes } from './colonnes';
import { commande, Dessin, FIN, HAUT_L, reseau, Y_PE, type Contenu, type Facon } from './montage-dessin';
import { MONTAGES_AUTOMATES } from './montages-automates';
import { MONTAGES_MAISON } from './montages-maison';
import { MONTAGES_MOTEURS } from './montages-moteurs';
import { copieNeuve } from './reperes';
import { familleDuNom, famillesDeBarres, nomDuFil } from './suites';

function direct(): Contenu {
  const d = new Dessin();
  reseau(d);
  d.pose('disjoncteur', 14, 17, { repere: 'Q1' });
  d.phases(14, HAUT_L, 17);
  d.phases(14, 21, 27);
  d.phases(14, 31, 36);
  d.phases(14, 40, 48);
  const f1 = d.pose('relais-thermique', 14, 36, { repere: 'F1' });
  d.pose('moteur-tri', 14, 48, { repere: 'M1' });
  d.fil([20, Y_PE], [20, 48]);

  commande(d, 58, 82, 60);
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
  d.pose('contacteur-poles', 14, 27, { maitre: km!.id });
  return d.contenu();
}

function deuxSens(): Contenu {
  const d = new Dessin();
  reseau(d);
  d.pose('disjoncteur', 14, 15, { repere: 'Q1' });
  d.phases(14, HAUT_L, 15);
  d.phases(14, 19, 26);
  // Le deuxième contacteur prend les mêmes phases, et rend L1 et L3 échangées.
  for (const i of [0, 1, 2]) {
    d.fil([14 + 2 * i, 21 + i], [34 + 2 * i, 21 + i], [34 + 2 * i, 26]);
    d.fil([34 + 2 * i, 30], [34 + 2 * i, 32 + i], [18 - 2 * i, 32 + i]);
  }
  d.phases(14, 30, 38);
  d.phases(14, 42, 49);
  const f1 = d.pose('relais-thermique', 14, 38, { repere: 'F1' });
  d.pose('moteur-tri', 14, 49, { repere: 'M1' });
  d.fil([20, Y_PE], [20, 49]);

  commande(d, 54, 96, 61);
  const [, , , , km1] = d.colonne(
    64,
    19,
    61,
    ['contact-o', 21, { maitre: f1.id, p: { bornes: '95-96' } }],
    ['poussoir-o', 27, { repere: 'S1' }],
    ['poussoir-f', 35, { repere: 'S2' }],
    ['contact-o', 45, { p: { bornes: '21-22' } }],
    ['bobine', 53, { repere: 'KM1' }],
  );
  const [, , km2] = d.colonne(
    84,
    33,
    61,
    ['poussoir-f', 35, { repere: 'S3' }],
    ['contact-o', 45, { maitre: km1!.id, p: { bornes: '21-22' } }],
    ['bobine', 53, { repere: 'KM2' }],
  );
  d.fil([64, 33], [94, 33]);
  for (const [x, km] of [
    [64, km1!],
    [84, km2!],
  ] as const) {
    d.pose('contact-f', x + 10, 35, { maitre: km.id, p: { bornes: '13-14' } });
    d.fil([x + 10, 33], [x + 10, 35]);
    d.fil([x + 10, 39], [x + 10, 42], [x, 42]);
  }
  // Verrouillage : chaque bobine passe par le contact de repos de l'autre.
  const i = d.elements.findIndex((e) => e.type === 'contact-o' && !e.maitre);
  d.elements[i] = { ...d.elements[i]!, maitre: km2!.id };
  d.pose('contacteur-poles', 14, 26, { maitre: km1!.id });
  d.pose('contacteur-poles', 34, 26, { maitre: km2!.id });
  // Verrouillage mécanique : même avec un contact soudé, les deux ne ferment jamais ensemble.
  d.pose('verrouillage', 18, 26, { p: { long: 12 } });
  return d.contenu();
}

function etoileTriangle(): Contenu {
  const d = new Dessin();
  reseau(d);
  d.pose('disjoncteur', 10, 15, { repere: 'Q1' });
  d.phases(10, HAUT_L, 15);
  d.phases(10, 19, 25);
  d.phases(10, 29, 34);
  const f1 = d.pose('relais-thermique', 10, 34, { repere: 'F1' });
  d.phases(10, 38, 46);
  d.pose('moteur-tri-6', 10, 46, { repere: 'M1' });
  d.fil([16, Y_PE], [16, 46]);
  for (const i of [0, 1, 2]) {
    // Triangle, marche avant : L1 sur V2, L2 sur W2, L3 sur U2 (l'autre ordre tourne aussi, mais avec une forte pointe
    // de courant au passage en triangle).
    const [bas, borne] = [
      [55, 14],
      [57, 10],
      [56, 12],
    ][i] as [number, number];
    d.fil([10 + 2 * i, 20 + i], [24 + 2 * i, 20 + i], [24 + 2 * i, 25]);
    d.fil([24 + 2 * i, 29], [24 + 2 * i, bas], [borne, bas], [borne, 52]);
    // Étoile : W2, U2 et V2 ensemble.
    d.fil([24 + 2 * i, 32 + i], [36 + 2 * i, 32 + i], [36 + 2 * i, 37]);
  }
  d.fil([36, 41], [36, 43], [40, 43], [40, 41]);
  d.fil([38, 41], [38, 43]);

  commande(d, 54, 104, 61);
  const [, , , km1] = d.colonne(
    64,
    19,
    61,
    ['contact-o', 21, { maitre: f1.id, p: { bornes: '95-96' } }],
    ['poussoir-o', 27, { repere: 'S1' }],
    ['poussoir-f', 34, { repere: 'S2' }],
    ['bobine', 54, { repere: 'KM1' }],
  );
  d.fil([64, 32], [73, 32], [73, 34]);
  d.pose('contact-f', 73, 34, { maitre: km1!.id, p: { bornes: '13-14' } });
  d.fil([73, 38], [73, 40]);
  d.fil([64, 40], [103, 40]);
  const [kt] = d.colonne(82, 40, 61, ['bobine-travail', 54, { repere: 'KT1' }]);
  const [, verrouEtoile, etoile] = d.colonne(
    92,
    40,
    61,
    ['contact-o-travail', 42, { maitre: kt!.id, p: { bornes: '15-16' } }],
    ['contact-o', 48, { p: { bornes: '21-22' } }],
    ['bobine', 54, { repere: 'KM3' }],
  );
  const [, , triangle] = d.colonne(
    103,
    40,
    61,
    ['contact-f-travail', 42, { maitre: kt!.id, p: { bornes: '27-28' } }],
    ['contact-o', 48, { maitre: etoile!.id, p: { bornes: '21-22' } }],
    ['bobine', 54, { repere: 'KM2' }],
  );
  d.elements[d.elements.indexOf(verrouEtoile!)] = { ...verrouEtoile!, maitre: triangle!.id };
  d.pose('contacteur-poles', 10, 25, { maitre: km1!.id });
  d.pose('contacteur-poles', 24, 25, { maitre: triangle!.id });
  d.pose('contacteur-poles', 36, 37, { maitre: etoile!.id });
  return d.contenu();
}

function variateur(): Contenu {
  const d = new Dessin();
  reseau(d);
  d.pose('disjoncteur', 14, 17, { repere: 'Q1' });
  d.phases(14, HAUT_L, 17);
  d.phases(14, 21, 28);
  d.fil([20, Y_PE], [20, 28]);
  d.pose('variateur', 14, 28, { repere: 'U1' });
  d.phases(14, 36, 46);
  d.fil([20, 36], [20, 46]);
  d.pose('moteur-tri', 14, 46, { repere: 'M1' });
  return d.contenu();
}

/** Deux barres L1 et N, un disjoncteur bipolaire, la phase en haut et le neutre en bas. */
function eclairage(fin: number): Dessin {
  const d = new Dessin();
  commande(d, 12, fin, 58);
  const i = d.elements.findIndex((e) => e.type === 'disjoncteur');
  d.elements[i] = { ...d.elements[i]!, repere: 'Q1' };
  return d;
}

function telerupteur(): Contenu {
  const d = eclairage(68);
  const [, k] = d.colonne(24, 19, 58, ['poussoir-f', 28, { repere: 'S1', p: { bornes: '' } }], ['telerupteur', 46, { repere: 'KA1' }]);
  for (const [x, s] of [
    [34, 'S2'],
    [44, 'S3'],
  ] as const) {
    d.pose('poussoir-f', x, 28, { repere: s, p: { bornes: '' } });
    d.fil([x, 25], [x, 28]);
    d.fil([x, 32], [x, 36]);
  }
  d.fil([24, 25], [44, 25]);
  d.fil([24, 36], [44, 36]);
  d.colonne(58, 19, 58, ['contact-f', 28, { maitre: k!.id, p: { bornes: '1-2' } }], ['lampe', 46, { repere: 'E1' }]);
  d.fil([58, 40], [67, 40], [67, 46]);
  d.pose('lampe', 67, 46, { repere: 'E2' });
  d.fil([67, 50], [67, 58]);
  return d.contenu();
}

function horloge(): Contenu {
  const d = eclairage(80);
  const [kt] = d.colonne(22, 19, 58, ['horloge', 46, { repere: 'KT1' }]);
  d.pose('commutateur-3', 36, 24, { repere: 'S1', p: { un: 'MAN', deux: 'AUTO' } });
  d.fil([36, 19], [36, 24]);
  d.fil([40, 19], [40, 24]);
  d.fil([40, 28], [40, 30], [46, 30], [46, 33]);
  d.pose('contact-horloge', 46, 33, { maitre: kt!.id });
  d.fil([46, 37], [46, 41], [36, 41]);
  d.fil([36, 28], [36, 46]);
  const km = d.pose('bobine', 36, 46, { repere: 'KM1' });
  d.fil([36, 50], [36, 58]);
  d.colonne(64, 19, 58, ['contacteur-poles', 28, { maitre: km.id, p: { poles: 1 } }], ['lampe', 46, { repere: 'E1' }]);
  d.fil([64, 40], [73, 40], [73, 46]);
  d.pose('lampe', 73, 46, { repere: 'E2' });
  d.fil([73, 50], [73, 58]);
  return d.contenu();
}

function alimentation24(_: Facon, alaTerre = false): Contenu {
  const d = new Dessin();
  d.barre('L1', 4, 6);
  d.barre('N', 4, 8);
  d.barre('PE', 4, 10);
  d.pose('disjoncteur', 14, 14, { repere: 'Q1', p: { poles: 2, neutre: true } });
  d.fil([14, 6], [14, 14]);
  d.fil([16, 8], [16, 14]);
  d.fil([14, 18], [14, 25]);
  d.fil([16, 18], [16, 25]);
  d.fil([18, 10], [18, 25]);
  d.pose('alimentation', 14, 25, { repere: 'T1' });
  d.fil([14, 31], [14, 36]);
  d.pose('fusible', 14, 36, { repere: 'F1' });
  d.fil([14, 40], [14, 44], [26, 44]);
  d.pose('renvoi', 26, 44, { p: { nom: '+24V' } });
  d.fil([16, 31], [16, 48], [26, 48]);
  d.pose('renvoi', 26, 48, { p: { nom: '0V' } });
  // Juste à la sortie de l'alimentation, avant tout le reste du 0V.
  if (alaTerre) {
    d.fil([16, 34], [22, 34], [22, 36]);
    d.pose('terre', 22, 36);
  }
  return d.contenu();
}

/**
 * Une horloge, trois contacteurs 4P, chacun pour une rangée d'éclairage répartie sur les trois phases (d'après la
 * façon de faire d'un plan de l'utilisateur, 23/12/2026) : la puissance sur une feuille, la commande sur la suivante.
 */
function rangees(): Contenu[] {
  const [puissance, comm] = [new Dessin(), new Dessin()];
  commande(comm, 12, 84, 58);
  const [kt] = comm.colonne(28, 19, 58, ['horloge', 46, { repere: 'KT1' }]);
  comm.colonne(46, 19, 38, ['contact-horloge', 26, { maitre: kt!.id }]);
  comm.fil([46, 38], [78, 38]);
  const bobines = [46, 62, 78].map((x, i) => comm.colonne(x, 38, 58, ['bobine', 46, { repere: `KM${i + 1}` }])[0]!);

  const d = puissance;
  d.barre('L1', 4, 6);
  d.barre('L2', 4, 8);
  d.barre('L3', 4, 10);
  d.barre('N', 4, 12);
  for (const [k, km] of bobines.entries()) {
    const x = 14 + 30 * k;
    for (const i of [0, 1, 2, 3]) d.fil([x + 2 * i, 6 + 2 * i], [x + 2 * i, 18]);
    d.pose('contacteur-poles', x, 18, { maitre: km.id, p: { poles: 4 } });
    // Sous le contacteur : L1, L2 et L3 vont chacune à un disjoncteur, le neutre aux trois.
    d.fil([x, 22], [x, 38]);
    d.fil([x + 2, 22], [x + 2, 27], [x + 8, 27], [x + 8, 38]);
    d.fil([x + 4, 22], [x + 4, 29], [x + 16, 29], [x + 16, 38]);
    d.fil([x + 6, 22], [x + 6, 32]);
    d.fil([x + 2, 38], [x + 2, 32], [x + 18, 32], [x + 18, 38]);
    d.fil([x + 10, 32], [x + 10, 38]);
    for (const i of [0, 1, 2]) {
      const xd = x + 8 * i;
      const rang = 3 * k + i + 1;
      d.pose('disjoncteur', xd, 38, { repere: `Q${rang}`, p: { poles: 2, neutre: true } });
      d.fil([xd, 42], [xd, 47]);
      d.pose('lampe', xd, 47, { repere: `E${rang}` });
      d.fil([xd, 51], [xd, 54], [xd + 2, 54], [xd + 2, 42]);
    }
  }
  const q = comm.elements.findIndex((e) => e.type === 'disjoncteur');
  comm.elements[q] = { ...comm.elements[q]!, repere: 'Q10' };
  return [puissance.contenu(), comm.contenu()];
}

const TETE: readonly string[] = ['L1', 'L2', 'L3', 'N'];

const BOUT = 98;
/** Barres de répartition sous un appareil de tête à quatre pôles, en x ; la terre dessous, avec sa prise à gauche. */
function repartition(d: Dessin, x: number, sort: number, haut: number): void {
  for (const i of [0, 1, 2, 3]) {
    d.fil([x + 2 * i, sort], [x + 2 * i, haut + 2 * i]);
    d.fil([10, haut + 2 * i], [BOUT, haut + 2 * i]);
    // Vers les autres feuilles : les circuits s'y prennent sur les mêmes noms.
    d.pose('renvoi', BOUT, haut + 2 * i, { p: { nom: TETE[i]! } });
  }
  d.fil([BOUT, haut + 8], [8, haut + 8], [8, haut + 11]);
  d.pose('renvoi', BOUT, haut + 8, { p: { nom: 'PE' } });
  d.pose('terre', 8, haut + 11, { p: { sectionneur: true } });
}

function departCompteur(): Contenu {
  const d = new Dessin();
  const x = 52;
  TETE.forEach((nom, i) => {
    // Le neutre en haut : les quatre lignes descendent sans se croiser. Avant le compteur, un autre nom que derrière.
    const y = 12 - 2 * i;
    d.pose('potentiel', x - 6, y, { p: { nom: `${t('Réseau')} ${nom}` } });
    d.fil([x - 6, y], [x + 2 * i, y], [x + 2 * i, 15]);
    d.fil([x + 2 * i, 21], [x + 2 * i, 25]);
  });
  d.pose('compteur-energie', x, 15, { repere: 'P1' });
  d.pose('differentiel', x, 25, { repere: 'Q1' });
  repartition(d, x, 31, 35);
  return d.contenu();
}

/** Le coffret : sous les barres générales, trois différentiels ; chacun a ses propres barres, envoyées aux circuits. */
function coffret(): Contenu {
  const d = new Dessin();
  reseau(d);
  [14, 48, 82].forEach((x, k) => {
    d.pose('differentiel', x, 19, { repere: `Q${k + 1}` });
    TETE.forEach((c, i) => {
      const [xi, y] = [x + 2 * i, 31 + 2 * i];
      d.fil([xi, 6 + 2 * i], [xi, 19]);
      d.fil([xi, 25], [xi, y], [x + 13, y]);
      d.pose('renvoi', x + 13, y, { p: { nom: `${k + 1}${c}` } });
    });
  });
  return d.contenu();
}

function departCabine(): Contenu {
  const d = new Dessin();
  const x = 52;
  // Le tableau général est dans la cabine : tout ce qui protège est dans son coffret (sa remarque du 28/12/2026).
  d.pose('cabine-ht', x, 4, { repere: 'T1', p: { terre: true } });
  d.pose('tableau', x, 15, { repere: 'TGBT', p: { departs: true, titre: t('Tableau général') } });
  d.pose('interrupteur-sectionneur', x, 22, { repere: 'Q1', p: { poles: 4, neutre: true } });
  for (const i of [0, 1, 2, 3, 4]) d.fil([x + 2 * i, 14], [x + 2 * i, 15]);
  for (const i of [0, 1, 2, 3]) d.fil([x + 2 * i, 21], [x + 2 * i, 22]);
  d.fil([x + 8, 21], [x + 8, 35]);
  repartition(d, x, 26, 27);
  for (const k of [0, 1, 2]) {
    const xd = 18 + 30 * k;
    d.pose('disjoncteur', xd, 39, { repere: `Q${k + 2}`, p: { poles: 4, neutre: true } });
    d.pose('tableau', xd, 50, { repere: `TD${k + 1}` });
    for (const i of [0, 1, 2, 3]) {
      d.fil([xd + 2 * i, 27 + 2 * i], [xd + 2 * i, 39]);
      d.fil([xd + 2 * i, 43], [xd + 2 * i, 50]);
    }
    d.fil([xd + 8, 35], [xd + 8, 50]);
  }
  return d.contenu();
}

/** Comment sont faites les terres d'une cabine : Synergrid C2/112, chapitre 14 et annexe 8 ; RGIE Livre 2, 4.2.4.2 et 5.4.2.2. */
function terresDeCabine(terres: 'commune' | 'separees', bt: string, ht = '', batiment = ''): Contenu {
  const d = new Dessin();
  const x = 22;
  d.pose('cabine-ht', x, 4, { repere: 'T1', p: { terre: true, terres, terreBT: bt, ...(ht ? { terreHT: ht } : {}) } });
  d.pose('tableau', x, 15, { repere: 'TGBT', p: { departs: true, titre: t('Tableau général') } });
  d.pose('interrupteur-sectionneur', x, 22, { repere: 'Q1', p: { poles: 4, neutre: true } });
  d.pose('disjoncteur', x, 39, { repere: 'Q2', p: { poles: 4, neutre: true } });
  d.pose('tableau', x, 50, { repere: 'TD1', p: { titre: t('Bâtiment') } });
  for (const i of [0, 1, 2, 3, 4]) d.fil([x + 2 * i, 14], [x + 2 * i, 15]);
  for (const i of [0, 1, 2, 3]) {
    d.fil([x + 2 * i, 21], [x + 2 * i, 22]);
    d.fil([x + 2 * i, 26], [x + 2 * i, 27 + 2 * i]);
    d.fil([x + 2 * i, 27 + 2 * i], [x + 2 * i, 39]);
    d.fil([x + 2 * i, 43], [x + 2 * i, 50]);
    d.fil([x - 6, 27 + 2 * i], [x + 14, 27 + 2 * i]);
  }
  d.fil([x + 8, 21], [x + 8, 35]);
  d.fil([x - 6, 35], [x + 14, 35]);
  if (!batiment) d.fil([x + 8, 35], [x + 8, 50]);
  else {
    // La terre du bâtiment : rien ne la relie à celle de la cabine.
    d.fil([x + 8, 50], [x + 8, 48], [x + 13, 48]);
    d.pose('terre', x + 13, 48, { p: { sectionneur: true, prise: batiment } });
  }
  return d.contenu();
}

export type Famille = 'depart' | 'eclairage' | 'maison' | 'moteur' | 'tertiaire' | 'automate';
// liste-a-traduire
export const FAMILLES: Record<Famille, string> = {
  depart: 'Départs et alimentation',
  eclairage: 'Éclairage',
  maison: 'Appareils de la maison',
  moteur: 'Moteurs et pompes',
  tertiaire: 'Tableaux et tertiaire',
  automate: 'Machines et automates',
};

export interface Montage {
  cle: string;
  nom: string;
  famille: Famille;
  /** Ce qu'il fait, en une ou deux phrases ; écrit aussi sur sa feuille. */
  aide: string;
  /** Titres des feuilles, quand ce n'est pas « puissance » puis « commande ». */
  feuilles?: readonly string[];
  /** Une feuille, ou deux : la puissance, puis la commande. */
  faire: (facon: Facon, alaTerre?: boolean) => Contenu | Contenu[];
  /** Par la boîte de l'interrupteur, ou tout droit aux appareils ; `terre` : l'interrupteur coupe aussi le neutre, seule la terre a sa petite borne. */
  deuxFacons?: true | 'terre';
  /** Sa source 24 V peut avoir son 0V relié à la terre, seulement si on le coche : l'explication écrite alors. */
  aideALaTerre?: string;
}
// liste-a-traduire
export const FACONS: Record<Facon | 'terre' | 'terre-direct', { nom: string; aide: string }> = {
  boite: {
    nom: 'Par la boîte de l’interrupteur',
    aide: 'Le neutre et la terre passent par la boîte de chaque interrupteur, chacun sur sa petite borne, puis repartent vers les appareils.',
  },
  terre: { nom: '', aide: 'La terre passe par la boîte de l’interrupteur, sur sa petite borne, puis repart vers les appareils.' },
  'terre-direct': { nom: '', aide: 'Ici, la terre va tout droit aux appareils.' },
  direct: {
    nom: 'Tout droit aux appareils',
    aide: 'Ici, le neutre va tout droit du disjoncteur aux appareils, et la terre tout droit de la barre de terre.',
  },
};

/** Coupe un texte en lignes, sans séparer un nombre de son unité ni un mot de sa ponctuation. */
const enLignes = (texte: string, large: number): string[] =>
  texte.split(/(?<!«) (?!(?:V|A|mA|mm²)\b|[:;?!»])/).reduce<string[]>((l, mot) => {
    const la = l.at(-1);
    return la !== undefined && la.length + mot.length < large ? [...l.slice(0, -1), `${la} ${mot}`] : [...l, mot];
  }, []);
/** 1,3 mm par lettre, largement compté : rien ne touche le texte. */
const largeur = (lignes: readonly string[]): number => Math.max(...lignes.map((k) => k.length)) * 1.3;

/** Le premier endroit libre de la feuille, le plus haut possible, où ce texte tient sans toucher un symbole ni un fil. */
function dansUnVide(c: Contenu, texte: string): FeuilleLibre['notes'][number] {
  const { l, h } = tailleDe({});
  const pleins = [
    // À gauche d'un symbole, il y a son repère ; à droite, ses renvois.
    ...c.elements.map((k) => boiteDe(k)).map((k) => ({ x1: k.x - 12, x2: k.x + k.l + 6, y1: k.y, y2: k.y + k.h })),
    ...c.fils.flatMap((w) =>
      w.points.slice(1).map((q, i) => {
        const o = w.points[i]!;
        return {
          x1: Math.min(o[0], q[0]) * PAS - 1,
          x2: Math.max(o[0], q[0]) * PAS + 1,
          y1: Math.min(o[1], q[1]) * PAS,
          y2: Math.max(o[1], q[1]) * PAS,
        };
      }),
    ),
  ];
  for (const large of [80, 62, 54, 48, 42, 36]) {
    const lignes = enLignes(texte, large);
    const [w, haut] = [largeur(lignes), (lignes.length - 1) * 3];
    for (let y = 40; y + haut <= h - 1; y += PAS)
      for (let x = 3 * PAS; x + w <= l - 5; x += PAS)
        if (!pleins.some((k) => k.x1 < x + w && k.x2 > x - 2 && k.y1 < y + haut + 2 && k.y2 > y - 5))
          return { id: nouvelId(), genre: 'texte', x, y, texte: lignes.join('\n') };
  }
  // Jamais arrivé avec nos montages (essayé dans les trois langues) ; un texte trop long vaut mieux qu'une erreur.
  return { id: nouvelId(), genre: 'texte', x: 3 * PAS, y: h - 12, texte: enLignes(texte, 130).join('\n') };
}

/** Ce que fait le montage, écrit sous son dessin ; dans un endroit libre au milieu s'il n'y a plus de place en bas. */
function explication(c: Contenu, texte: string): FeuilleLibre['notes'][number] {
  const x = 3 * PAS;
  const pris = [
    ...c.elements.map((k) => boiteDe(k)).map((k) => ({ x: k.x, bas: k.y + k.h })),
    ...c.fils.flatMap((w) => w.points.map((q) => ({ x: q[0] * PAS, bas: q[1] * PAS }))),
  ];
  for (const large of [105, 130, 80, 62, 54, 48]) {
    const lignes = enLignes(texte, large);
    const dessus = pris.filter((k) => k.x < x + largeur(lignes) + 4).map((k) => k.bas);
    // Sous un moteur, « Tourne en marche avant » s'écrit pendant l'essai : la note commence dessous.
    const y = Math.max(...dessus) + (c.elements.some((k) => k.type.startsWith('moteur')) ? 7.5 : 6);
    if (y + (lignes.length - 1) * 3 <= tailleDe({}).h - 1) return { id: nouvelId(), genre: 'texte', x, y, texte: lignes.join('\n') };
  }
  return dansUnVide(c, texte);
}

/** Feuilles du montage prêtes à ajouter au dossier : repères à la suite des siens, contacts liés d'une feuille à l'autre. */
export function feuillesDuMontage(m: MultiLibre, montage: Montage, facon: Facon = 'direct', alaTerre = false): FeuilleLibre[] {
  const fait = montage.faire(facon, alaTerre);
  const pages = (Array.isArray(fait) ? fait : [fait]).map((p) => auMilieuDesColonnes(p, tailleDe({}).l, FIN));
  const tout = copieNeuve(m, { elements: pages.flatMap((p) => p.elements), fils: pages.flatMap((p) => p.fils), notes: [] }, 0, 0);
  // Les barres d'un deuxième coffret se numérotent à la suite : 4L1, 5L1…
  const deja = Math.max(0, ...famillesDeBarres(m).map((x) => Number(x.prefixe)));
  const elements = tout.elements.map((x) => {
    const la = familleDuNom(nomDuFil(x));
    return la?.prefixe && deja ? { ...x, p: { ...x.p, nom: `${Number(la.prefixe) + deja}${la.conducteur}` } } : x;
  });
  const nom = t(montage.nom);
  // L'explication parle des repères du dossier : le deuxième moteur est M2, sa marche S4…
  const noms = new Map(pages.flatMap((p) => p.elements).map((x, i) => [x.repere ?? '', tout.elements[i]!.repere ?? '']));
  const reperes = (s: string) => s.replace(/\b[A-Z]{1,2}\d+\b/g, (x) => noms.get(x) || x);
  const aide = reperes(
    [
      t((alaTerre && montage.aideALaTerre) || montage.aide),
      ...(montage.deuxFacons
        ? [t(FACONS[montage.deuxFacons === 'terre' ? (facon === 'boite' ? 'terre' : 'terre-direct') : facon].aide)]
        : []),
    ].join(' '),
  ).replace(/\b(\d)(L\d|N)\b/g, (_, k: string, c: string) => `${Number(k) + deja}${c}`);
  let [e, w] = [0, 0];
  return pages.map((p, i) => ({
    id: nouvelId(),
    titre: montage.feuilles
      ? `${nom} : ${t(montage.feuilles[i]!)}`
      : pages.length < 2
        ? nom
        : i
          ? t('{nom}, commande', { nom })
          : t('{nom}, puissance', { nom }),
    elements: elements.slice(e, (e += p.elements.length)),
    fils: tout.fils.slice(w, (w += p.fils.length)),
    notes: [
      ...(i ? [] : [explication(p, aide)]),
      ...p.notes.map((k) => ({ ...k, id: nouvelId(), ...(k.genre === 'texte' ? { texte: reperes(k.texte ?? '') } : {}) })),
    ],
  }));
}

// liste-a-traduire (affichée avec t())
export const MONTAGES: readonly Montage[] = [
  {
    cle: 'depart-compteur',
    nom: 'Départ : compteur et différentiel général',
    famille: 'depart',
    aide: 'Le compteur, le différentiel général, puis les barres de répartition d’où partent les circuits. La protection du gestionnaire de réseau, près du compteur, n’est pas dessinée.',
    faire: departCompteur,
  },
  {
    cle: 'coffret',
    nom: 'Coffret : trois différentiels et leurs départs',
    famille: 'depart',
    aide: 'Derrière chaque différentiel, ses propres barres : 1L1 et 1N derrière Q1, 2L1 et 2N derrière Q2. Les flèches disent sur quelle feuille chaque barre continue ; un circuit se prend dessus, sans jamais mélanger les neutres.',
    faire: coffret,
  },
  {
    cle: 'depart-cabine',
    nom: 'Départ : cabine haute tension vers trois tableaux',
    famille: 'depart',
    aide: 'Dans la cabine, le transformateur et le TGBT avec sa coupure générale ; puis un disjoncteur par tableau du bâtiment. La liaison du neutre du transformateur à la terre n’est pas dessinée ici : voir « Terres d’une cabine ».',
    faire: departCabine,
  },
  {
    cle: 'cabine-terre-commune',
    nom: 'Terres d’une cabine : une seule terre',
    famille: 'depart',
    aide: 'Seulement si le gestionnaire de réseau confirme la « terre globale », et si l’étude l’accepte : tout va sur le même sectionneur de terre. Les masses haute tension, la cuve du transformateur, son neutre, les masses basse tension, la porte et les armatures de la cabine. Le fil de terre du bâtiment part de là, avec le câble.',
    faire: () => terresDeCabine('commune', t('boucle sous la cabine')),
  },
  {
    cle: 'cabine-terre-bt',
    nom: 'Terres d’une cabine : cabine seule, deux terres',
    famille: 'depart',
    aide: 'Pas de terre globale, et la cabine est seule sur le terrain. Sa boucle de terre reçoit les masses haute tension, la cuve du transformateur, la porte et les armatures. Le neutre et les masses basse tension vont sur une autre terre : une électrode profonde, enfoncée d’au moins 6 m, à au moins 15 m de l’autre terre. Les deux ne se touchent jamais : 1,25 m au moins entre les masses haute et basse tension.',
    faire: () => terresDeCabine('separees', t('électrode profonde, à 15 m au moins'), t('boucle sous la cabine')),
  },
  {
    cle: 'cabine-terre-ht',
    nom: 'Terres d’une cabine : cabine contre un bâtiment, deux terres',
    famille: 'depart',
    aide: 'Pas de terre globale, et la cabine touche un bâtiment. C’est l’inverse : la terre haute tension est l’électrode profonde, enfoncée d’au moins 6 m, à au moins 15 m de l’autre terre. Le neutre, les masses basse tension, la porte et les armatures vont sur la boucle. Les masses haute tension en restent isolées. Cabine dans le bâtiment : pareil, mais la boucle est celle du bâtiment. Envoyer le fil de terre au bâtiment, comme ici, est à valider par l’étude : Synergrid y dessine le bâtiment en TT, avec sa propre terre.',
    faire: () => terresDeCabine('separees', t('boucle sous la cabine'), t('électrode profonde, à 15 m au moins')),
  },
  {
    cle: 'cabine-terre-tt',
    nom: 'Terres d’une cabine : cabine seule, bâtiment en TT',
    famille: 'depart',
    aide: 'Un exemple, à faire valider par l’étude. Cabine seule, sans terre globale. Le neutre est à la terre dans la cabine, mais le bâtiment a sa propre prise de terre, loin de celles de la haute tension et du neutre, et sans lien avec la cabine. Le câble du bâtiment n’a donc pas de fil de terre : trois phases et le neutre. La protection contre les défauts à la terre, souvent un différentiel, vient de votre étude.',
    faire: () => terresDeCabine('separees', t('électrode profonde, à 15 m au moins'), t('boucle sous la cabine'), t('boucle du bâtiment')),
  },
  {
    cle: 'direct',
    nom: 'Moteur : démarrage direct',
    famille: 'moteur',
    aide: 'S2 met en marche, KM1 se tient par son contact 13-14, S1 arrête. Le relais thermique F1 coupe la commande si le moteur force. Après une panne de courant, rien ne repart tout seul. Mais appuyer sur S1 avant de couper Q1 : sinon, le moteur repart quand on referme Q1. Un contact 13-14 de Q1 dans la commande l’évite.',
    faire: direct,
  },
  {
    cle: 'deux-sens',
    nom: 'Moteur : deux sens de marche',
    famille: 'moteur',
    aide: 'S2 : un sens, S3 : l’autre, S1 : arrêt. KM2 échange L1 et L3. Chaque bobine passe par le contact de repos de l’autre : les deux contacteurs ne sont jamais fermés ensemble. Appuyer sur S1 avant de couper Q1 : sinon, le moteur repart quand on referme Q1.',
    faire: deuxSens,
  },
  {
    cle: 'etoile-triangle',
    nom: 'Moteur : étoile-triangle',
    famille: 'moteur',
    aide: 'S2 démarre en étoile (KM1 et KM3) ; puis KT1 passe en triangle (KM1 et KM2). Retirer toutes les barrettes du moteur : sinon, court-circuit. Le moteur doit être prévu pour le triangle sur ce réseau. L’ordre du triangle n’est pas celui des barrettes : c’est voulu, la pointe de courant est plus petite. Ajouter le verrouillage mécanique de KM2 et KM3. Appuyer sur S1 avant de couper Q1 : sinon, le moteur repart quand on referme Q1.',
    faire: etoileTriangle,
  },
  {
    cle: 'variateur',
    nom: 'Moteur : variateur de fréquence',
    famille: 'moteur',
    aide: 'Le variateur U1 règle la vitesse et protège le moteur. Ses commandes (marche, consigne) se raccordent d’après sa notice. Lire les noms sur l’appareil : chez certains, U1 V1 W1 est l’arrivée et U2 V2 W2 le moteur. Se tromper le détruit.',
    faire: variateur,
  },
  {
    cle: 'telerupteur',
    nom: 'Éclairage : télérupteur',
    famille: 'eclairage',
    aide: 'Chaque appui sur S1, S2 ou S3 allume ou éteint E1 et E2. On peut ajouter autant de boutons ordinaires qu’on veut, en parallèle. Avec des boutons à petite lampe, le nombre est limité : voir la notice du télérupteur. Le fil de terre des lampes n’est pas dessiné : ne pas l’oublier.',
    faire: telerupteur,
  },
  {
    cle: 'horloge',
    nom: 'Éclairage : horloge et contacteur',
    famille: 'tertiaire',
    aide: 'Sur AUTO, l’horloge KT1 commande le contacteur KM1 ; sur MAN, il est collé tout de suite ; au milieu, tout est éteint. Numéros du contact de l’horloge : voir la notice, ils changent d’une marque à l’autre. Le fil de terre des lampes n’est pas dessiné : ne pas l’oublier.',
    faire: horloge,
  },
  {
    cle: 'rangees',
    nom: 'Éclairage : une horloge, trois contacteurs 4P',
    famille: 'tertiaire',
    aide: 'Une horloge commande trois contacteurs à quatre pôles ; chaque rangée de lampes est répartie sur les trois phases. Numéros du contact de l’horloge : voir la notice. Le neutre passe ici par le contacteur ; il peut aussi passer tout droit. La protection placée avant les contacteurs doit aussi protéger leurs fils et leurs contacts : voir leur notice. Le fil de terre des lampes n’est pas dessiné : ne pas l’oublier.',
    faire: rangees,
  },
  {
    cle: 'alimentation',
    nom: 'Alimentation 24 V',
    famille: 'automate',
    aide: 'Du 230 V au 24 V continu. Les renvois +24V et 0V reprennent ces deux fils sur les autres feuilles. Relier ou non le 0V à la terre : d’après l’étude de la machine (RGIE Livre 1, 5.3.3.2 f).',
    aideALaTerre:
      'Du 230 V au 24 V continu. Les renvois +24V et 0V reprennent ces deux fils sur les autres feuilles. Le 0V est relié à la terre ici, à un seul endroit : un +24V qui touche la carcasse fait un court-circuit, il ne reste pas caché. Interdit sur un circuit en très basse tension de sécurité, TBTS (RGIE Livre 1, 4.2.5.5).',
    faire: alimentation24,
  },
  ...MONTAGES_MAISON,
  ...MONTAGES_MOTEURS,
  ...MONTAGES_AUTOMATES,
];
