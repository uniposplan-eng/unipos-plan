// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Multifilaire libre : les montages d'une maison, reliés borne à borne comme sur les notices des fabricants. Aucune
// valeur n'est écrite. Chacun est essayé par les tests : on appuie, on bascule, et on regarde ce qui s'allume.

import { t } from '../langues';
import { Dessin, Maison, N_BOITE, PE_BOITE, type Contenu, type Facon } from './montage-dessin';
import type { Montage } from './montages';

const MONO = { poles: 2, neutre: true };

/**
 * Un circuit commandé, à la belge ou direct. `x` : première borne de l'interrupteur, à droite des petites bornes de sa
 * boîte ; `x + e` : le reste, à sa droite. Les fils du haut s'arrêtent à la boîte si rien d'autre n'en part.
 */
function commande(facon: Facon, fin: number, seul = true): { d: Maison; belge: boolean; x: number } {
  const belge = facon === 'boite';
  const x = belge ? 24 + DECALAGE : 24;
  const d = new Maison(belge ? (seul ? x : fin + DECALAGE) : fin, 'Q1', belge && seul ? [x - N_BOITE, x - PE_BOITE] : undefined);
  return { d, belge, x };
}
/** La place des petites bornes, entre le disjoncteur et l'interrupteur (pas). */
const DECALAGE = 4;

function simple(facon: Facon): Contenu {
  const { d, belge, x } = commande(facon, 80, false);
  d.L(x, 28);
  d.pose('interrupteur', x, 28, { repere: 'S1' });
  // La prise prend ses trois fils avant la boîte : elle reste toujours alimentée.
  d.pose('prise', x + 48, 45, { repere: 'PC1' });
  d.L(x + 48, 45);
  d.N(x + 50, 45);
  d.PE(x + 52, 45);
  if (belge) d.boites(x, [[28, 'S1']], 0, [40, 42], x + 34);
  d.fil([x, 32], [x, 38], [x + 30, 38], [x + 30, 45]);
  d.fil([x + 16, 38], [x + 16, 45]);
  d.lampe(x + 16, 45, 'E1');
  d.lampe(x + 30, 45, 'E2');
  return d.contenu();
}

function doubleAllumage(facon: Facon): Contenu {
  const { d, belge, x } = commande(facon, 62);
  d.L(x, 28);
  d.pose('interrupteur-double', x, 28, { repere: 'S1' });
  if (belge) d.boites(x, [[28, 'S1']], 4, [41, 43], x + 34);
  d.fil([x, 32], [x, 39], [x + 16, 39], [x + 16, 46]);
  d.fil([x + 4, 32], [x + 4, 36], [x + 30, 36], [x + 30, 46]);
  d.lampe(x + 16, 46, 'E1');
  d.lampe(x + 30, 46, 'E2');
  return d.contenu();
}

/** Deux va-et-vient, et entre eux autant de permutateurs qu'on veut. */
function vaEtVient(permutateurs: number, facon: Facon): Contenu {
  const { d, belge, x } = commande(facon, 62);
  d.L(x, 26);
  d.pose('va-et-vient', x, 26, { repere: 'S1' });
  const boites: [number, string][] = [[26, 'S1']];
  // Entre deux boîtes, la place de leurs deux cadres.
  const saut = belge ? 5 : 4;
  let y = 30;
  for (let i = 0; i < permutateurs; i++) {
    d.fil([x - 1, y], [x - 1, y + saut]);
    d.fil([x + 1, y], [x + 1, y + saut]);
    d.pose('permutateur', x - 1, y + saut, { repere: `S${i + 2}` });
    boites.push([y + saut, `S${i + 2}`]);
    y += saut + 4;
  }
  d.fil([x - 1, y], [x - 1, y + 5]);
  d.fil([x + 1, y], [x + 1, y + 5]);
  // Tête en bas : son commun va vers les lampes.
  d.pose('va-et-vient', x, y + 9, { repere: `S${permutateurs + 2}`, rot: 180, miroir: true });
  boites.push([y + 5, `S${permutateurs + 2}`]);
  const bas = y + 11;
  const lampes = belge ? bas + 6 : bas + 4;
  if (belge) d.boites(x, boites, 1, [bas + 2, bas + 4], x + 34);
  d.fil([x, y + 9], [x, bas], [x + 30, bas], [x + 30, lampes]);
  d.fil([x + 16, bas], [x + 16, lampes]);
  d.lampe(x + 16, lampes, 'E1');
  d.lampe(x + 30, lampes, 'E2');
  return d.contenu();
}

function bipolaire(facon: Facon): Contenu {
  const { d, belge, x } = commande(facon, 54);
  d.L(x, 28);
  if (belge) d.fil([x - N_BOITE, 21], [x + 2, 21], [x + 2, 28]);
  else d.N(x + 2, 28);
  d.pose('interrupteur', x, 28, { repere: 'S1', p: MONO });
  d.fil([x, 32], [x, 43], [x + 20, 43], [x + 20, 48]);
  d.fil([x + 2, 32], [x + 2, 36], [x + 22, 36], [x + 22, 48]);
  d.pose('voyant', x + 11, 37, { repere: 'H1' });
  d.fil([x + 11, 36], [x + 11, 37]);
  d.fil([x + 11, 41], [x + 11, 43]);
  d.pose('luminaire', x + 20, 48, { repere: 'E1' });
  if (belge) d.boites(x, [[28, 'S1']], 2, [0, 45], x + 24, true);
  d.PE(x + 24, 48);
  return d.contenu();
}

/** Minuterie ou variateur : ses boutons en parallèle, à la phase ou au neutre, puis ses lampes. */
function aBoutons(type: string, repere: string, boutons: number, lampes: number, au: 'L' | 'N'): Contenu {
  const xl = 40 + 9 * boutons + 6;
  const d = new Maison(xl + 14 * (lampes - 1) + 8);
  d.L(22, 28);
  d.N(26, 28);
  d.pose(type, 22, 28, { repere });
  const dernier = 40 + 9 * (boutons - 1);
  for (let i = 0; i < boutons; i++) {
    const x = 40 + 9 * i;
    d[au](x, 28);
    d.pose('poussoir-f', x, 28, { repere: `S${i + 1}`, p: { bornes: '' } });
    if (x < dernier) d.fil([x, 32], [x, 36]);
  }
  d.fil([dernier, 32], [dernier, 36], [26, 36], [26, 34]);
  const fin = xl + 14 * (lampes - 1);
  d.fil([22, 34], [22, 40], [fin, 40], [fin, 45]);
  for (let i = 0; i < lampes; i++) {
    const x = xl + 14 * i;
    if (x < fin) d.fil([x, 40], [x, 45]);
    d.lampe(x, 45, `E${i + 1}`);
  }
  return d.contenu();
}

function detecteur(facon: Facon): Contenu {
  if (facon === 'boite') return detecteurParLaBoite();
  const d = new Maison(76);
  d.L(22, 28);
  d.N(26, 28);
  d.pose('detecteur-mouvement', 22, 28, { repere: 'B1' });
  d.L(42, 28);
  d.pose('interrupteur', 42, 28, { repere: 'S1' });
  d.fil([42, 32], [42, 39]);
  d.fil([22, 34], [22, 39], [68, 39], [68, 45]);
  d.fil([54, 39], [54, 45]);
  d.lampe(54, 45, 'E1');
  d.lampe(68, 45, 'E2');
  return d.contenu();
}

/** L'interrupteur d'abord, puis le détecteur : la phase non coupée, le neutre et la terre repartent de sa boîte. */
function detecteurParLaBoite(): Contenu {
  const { d, x } = commande('boite', 0);
  const b = x + 14;
  d.L(x, 28);
  d.pose('interrupteur', x, 28, { repere: 'S1' });
  d.boites(x, [[28, 'S1']], 3, [41, 43], b + 32);
  // La phase non coupée repart de la borne d'arrivée de l'interrupteur.
  d.fil([x, 27], [x + 3, 27], [x + 3, 24], [b, 24], [b, 28]);
  d.pose('detecteur-mouvement', b, 28, { repere: 'B1' });
  d.fil([b + 7, 41], [b + 7, 25], [b + 4, 25], [b + 4, 28]);
  d.fil([b, 34], [b, 39]);
  d.fil([x, 32], [x, 39], [b + 28, 39], [b + 28, 46]);
  d.fil([b + 14, 39], [b + 14, 46]);
  d.lampe(b + 14, 46, 'E1');
  d.lampe(b + 28, 46, 'E2');
  return d.contenu();
}

/** Le crépusculaire et sa cellule en (x, 28) : L, N et le commun en haut, repos et travail en bas. */
function cellule(d: Dessin, x: number, y: number): void {
  d.pose('crepusculaire-module', x, y, { repere: 'B1' });
  d.fil([x, y + 6], [x, y + 11]);
  d.fil([x + 2, y + 6], [x + 2, y + 11]);
  d.pose('bloc', x, y + 11, { repere: 'B2', p: { titre: t('Cellule'), haut: '1 2', bas: '', droite: '' } });
}

function crepusculaire(): Contenu {
  const d = new Maison(72);
  d.L(22, 28);
  d.N(24, 28);
  d.L(26, 28);
  cellule(d, 22, 28);
  d.fil([28, 34], [28, 37], [64, 37], [64, 45]);
  d.fil([50, 37], [50, 45]);
  d.lampe(50, 45, 'E1');
  d.lampe(64, 45, 'E2');
  return d.contenu();
}

/** Commutateur MAN - 0 - AUTO, puis la bobine d'un contacteur ; rend où finit la voie AUTO et où elle revient. */
function manZeroAuto(d: Maison): void {
  d.L(22, 28);
  d.L(26, 28);
  d.pose('commutateur-3', 22, 28, { repere: 'S1', p: { un: 'MAN', deux: 'AUTO' } });
}

function enseigne(): Contenu {
  const d = new Maison(100);
  manZeroAuto(d);
  for (const [x, type, repere] of [
    [38, 'crepusculaire-module', 'B1'],
    [58, 'horloge-module', 'KT1'],
  ] as const) {
    d.L(x, 31);
    d.N(x + 2, 31);
    if (type === 'crepusculaire-module') cellule(d, x, 31);
    else d.pose(type, x, 31, { repere });
  }
  // AUTO : il fait noir, puis il est l'heure.
  d.fil([26, 32], [26, 35], [33, 35], [33, 27], [42, 27], [42, 31]);
  d.fil([44, 37], [44, 40], [52, 40], [52, 27], [62, 27], [62, 31]);
  d.fil([64, 37], [64, 52], [22, 52]);
  const km = d.colonne(22, 32, 60, ['bobine', 54, { repere: 'KM1' }])[0]!;
  d.fil([22, 60], [15, 60], [15, 21]);
  d.L(78, 28);
  d.N(80, 28);
  d.pose('contacteur-poles', 78, 28, { maitre: km.id, p: MONO });
  d.fil([78, 32], [78, 47]);
  d.fil([80, 32], [80, 47]);
  d.pose('luminaire', 78, 47, { repere: 'E1' });
  d.PE(82, 47);
  d.fil([78, 40], [92, 40], [92, 47]);
  d.fil([80, 37], [94, 37], [94, 47]);
  d.pose('luminaire', 92, 47, { repere: 'E2' });
  d.PE(96, 47);
  return d.contenu();
}

function chauffeEau(): Contenu {
  const d = new Maison(76);
  manZeroAuto(d);
  d.L(38, 31);
  d.N(40, 31);
  d.pose('horloge-module', 38, 31, { repere: 'KT1' });
  d.fil([26, 32], [26, 35], [33, 35], [33, 27], [42, 27], [42, 31]);
  d.fil([44, 37], [44, 42], [22, 42]);
  const km = d.colonne(22, 32, 52, ['bobine', 45, { repere: 'KM1' }])[0]!;
  d.fil([22, 52], [15, 52], [15, 21]);
  d.L(64, 28);
  d.N(66, 28);
  d.pose('contacteur-poles', 64, 28, { maitre: km.id, p: MONO });
  d.fil([64, 32], [64, 44]);
  d.fil([66, 32], [66, 44]);
  d.pose('appareil', 64, 44, { repere: 'E1', p: { titre: t('Chauffe-eau'), signe: 'chauffe-eau' } });
  d.PE(68, 44);
  return d.contenu();
}

function volet(facon: Facon): Contenu {
  const { d, belge, x } = commande(facon, 54);
  d.L(x, 28);
  if (belge) d.fil([x, 27], [x + 4, 27], [x + 4, 28]);
  else d.L(x + 4, 28);
  d.pose('commutateur-3', x, 28, { repere: 'S1', p: { un: t('Montée'), deux: t('Descente'), bornes: '', bornes2: '' } });
  if (belge) d.boites(x, [[28, 'S1']], 7, [42, 44], x + 24);
  d.fil([x, 32], [x, 40], [x + 18, 40], [x + 18, 47]);
  d.fil([x + 4, 32], [x + 4, 37], [x + 20, 37], [x + 20, 47]);
  d.pose('moteur-volet', x + 18, 47, { repere: 'M1' });
  d.N(x + 22, 47);
  d.PE(x + 24, 47);
  return d.contenu();
}

function sonnette(): Contenu {
  const d = new Maison(44);
  d.L(24, 28);
  d.N(26, 28);
  d.pose('transformateur', 24, 28, { repere: 'T1' });
  d.colonne(24, 32, 52, ['poussoir-f', 36, { repere: 'S1', p: { bornes: '' } }], ['sonnerie', 44, { repere: 'P1' }]);
  d.fil([24, 52], [36, 52], [36, 34], [26, 34], [26, 32]);
  return d.contenu();
}

function telerupteurTbt(): Contenu {
  const d = new Maison(94);
  d.L(22, 28);
  d.N(24, 28);
  d.pose('transformateur', 22, 28, { repere: 'T1' });
  d.fil([24, 32], [24, 35], [54, 35], [54, 38]);
  for (const [i, x] of [36, 45, 54].entries()) {
    if (x < 54) d.fil([x, 35], [x, 38]);
    d.pose('poussoir-f', x, 38, { repere: `S${i + 1}`, p: { bornes: '' } });
    if (x > 36) d.fil([x, 42], [x, 45]);
  }
  d.fil([54, 45], [36, 45]);
  const k = d.colonne(36, 42, 55, ['telerupteur', 48, { repere: 'KA1' }])[0]!;
  d.fil([36, 55], [22, 55], [22, 32]);
  d.L(66, 28);
  d.pose('contact-f', 66, 28, { maitre: k.id, p: { bornes: '1-2' } });
  d.fil([66, 32], [66, 39], [86, 39], [86, 45]);
  d.fil([72, 39], [72, 45]);
  d.lampe(72, 45, 'E1');
  d.lampe(86, 45, 'E2');
  return d.contenu();
}

function vmc(facon: Facon): Contenu {
  const { d, belge, x } = commande(facon, 54);
  d.L(x, 28);
  d.pose('va-et-vient', x, 28, { repere: 'S1', p: { bornes: '' } });
  if (belge) d.boites(x, [[28, 'S1']], 1, [42, 44], x + 22);
  d.fil([x - 1, 32], [x - 1, 40], [x + 16, 40], [x + 16, 47]);
  d.fil([x + 1, 32], [x + 1, 36], [x + 18, 36], [x + 18, 47]);
  d.pose('ventilateur-deux-vitesses', x + 16, 47, { repere: 'M1' });
  d.N(x + 20, 47);
  d.PE(x + 22, 47);
  return d.contenu();
}

function extracteur(facon: Facon): Contenu {
  const { d, belge, x } = commande(facon, 68);
  d.L(x, 28);
  d.pose('interrupteur', x, 28, { repere: 'S1' });
  if (belge) d.boites(x, [[28, 'S1']], 3, [41, 43], x + 38, false, x + 18);
  d.fil([x, 32], [x, 39], [x + 36, 39], [x + 36, 46]);
  d.fil([x + 14, 39], [x + 14, 46]);
  d.lampe(x + 14, 46, 'E1');
  d.pose('extracteur', x + 34, 46, { repere: 'M1' });
  // La phase permanente repart de la borne d'arrivée de l'interrupteur, sans être coupée.
  if (belge) d.fil([x, 27], [x + 3, 27], [x + 3, 36], [x + 34, 36], [x + 34, 46]);
  else d.L(x + 34, 46);
  d.N(x + 38, 46);
  return d.contenu();
}

function chaudiere(): Contenu {
  const d = new Maison(50);
  d.L(24, 28);
  d.N(26, 28);
  d.PE(28, 28);
  d.pose('bloc', 24, 28, { repere: 'E1', p: { titre: t('Chaudière'), haut: 'L N PE', bas: '1 2', droite: '' } });
  d.fil([26, 34], [26, 37], [40, 37], [40, 40]);
  d.pose('thermostat-f', 40, 40, { repere: 'B1', p: { bornes: '' } });
  d.fil([40, 44], [40, 47], [24, 47], [24, 34]);
  return d.contenu();
}

function delestage(): Contenu {
  const d = new Dessin();
  d.barre('L1', 4, 6);
  d.barre('N', 4, 8);
  d.barre('PE', 4, 10);
  // La cuisinière a son propre circuit (RGIE 5.2.1.2) ; le contact de KA1 se prend sur celui du chauffe-eau.
  d.pose('disjoncteur', 22, 12, { repere: 'Q1', miroir: true, p: MONO });
  d.fil([22, 6], [22, 12]);
  d.fil([20, 8], [20, 12]);
  d.fil([22, 16], [22, 28]);
  d.fil([20, 16], [20, 19], [14, 19], [14, 40], [20, 40], [20, 46]);
  d.fil([10, 10], [10, 43], [18, 43], [18, 46]);
  d.pose('delesteur', 22, 28, { repere: 'KA1' });
  d.fil([22, 34], [22, 46]);
  d.pose('appareil', 22, 46, { repere: 'E1', miroir: true, p: { titre: t('Cuisinière'), signe: 'cuisiniere' } });
  d.pose('disjoncteur', 44, 12, { repere: 'Q2', p: MONO });
  d.fil([44, 6], [44, 12]);
  d.fil([46, 8], [46, 12]);
  d.fil([44, 16], [44, 21]);
  d.fil([28, 28], [28, 21], [74, 21], [74, 28]);
  d.fil([46, 16], [46, 19], [76, 19], [76, 28]);
  d.fil([28, 34], [28, 36], [56, 36]);
  const km = d.colonne(56, 36, 45, ['bobine', 38, { repere: 'KM1' }])[0]!;
  d.fil([56, 45], [65, 45], [65, 19]);
  d.pose('contacteur-poles', 74, 28, { maitre: km.id, p: MONO });
  d.fil([74, 32], [74, 46]);
  d.fil([76, 32], [76, 46]);
  d.pose('appareil', 74, 46, { repere: 'E2', p: { titre: t('Chauffe-eau'), signe: 'chauffe-eau' } });
  d.fil([78, 10], [78, 46]);
  return d.contenu();
}

function fumee(): Contenu {
  const d = new Maison(72);
  for (const [i, x] of [24, 42, 60].entries()) {
    d.L(x, 28);
    d.N(x + 2, 28);
    d.pose('detecteur-fumee', x, 28, { repere: `B${i + 1}` });
    if (i === 1) d.fil([x, 34], [x, 38]);
  }
  d.fil([24, 34], [24, 38], [60, 38], [60, 34]);
  return d.contenu();
}

/** Le tableau d'une petite maison : un différentiel, quatre circuits, chacun avec ce qu'il alimente. */
function petitTableau(facon: Facon): Contenu {
  const belge = facon === 'boite';
  const d = new Dessin();
  d.barre('L1', 4, 6);
  d.barre('N', 4, 8);
  d.barre('PE', 4, 10);
  d.pose('differentiel', 12, 12, { repere: 'Q1', p: { ...MONO, sensibilite: '30' } });
  d.fil([12, 6], [12, 12]);
  d.fil([14, 8], [14, 12]);
  // La terre passe au-dessus de l'interrupteur quand elle entre dans sa boîte.
  const yt = belge ? 34 : 43;
  d.fil([8, 10], [8, yt], [96, yt]);
  d.fil([12, 18], [12, 24], [88, 24]);
  d.fil([14, 18], [14, 22], [90, 22]);
  const circuits = [20, 44, 68, 88];
  circuits.forEach((x, i) => {
    d.fil([x, 24], [x, 28]);
    d.fil([x + 2, 22], [x + 2, 28]);
    d.pose('disjoncteur', x, 28, { repere: `Q${i + 2}`, p: MONO });
  });
  const terre = (x: number) => d.fil([x, yt], [x, 48]);
  // Éclairage.
  d.fil([20, 32], [20, 36]);
  d.pose('interrupteur', 20, 36, { repere: 'S1' });
  d.fil([20, 40], [20, 48]);
  if (belge) {
    d.boite(20, 36, 'S1', [22, 24]);
    d.fil([22, 32], [22, 36]);
    d.fil([22, 40], [22, 48]);
    d.fil([24, yt], [24, 36]);
    d.fil([24, 40], [24, 48]);
  } else {
    d.fil([22, 32], [22, 48]);
    terre(24);
  }
  d.pose('luminaire', 20, 48, { repere: 'E1' });
  // Prises, l'une après l'autre.
  for (const [i, x] of [44, 54].entries()) {
    d.pose('prise', x, 48, { repere: `PC${i + 1}` });
    terre(x + 4);
  }
  d.fil([44, 32], [44, 48]);
  d.fil([46, 32], [46, 48]);
  d.fil([44, 39], [54, 39], [54, 48]);
  d.fil([46, 36], [56, 36], [56, 48]);
  for (const [i, x] of [68, 88].entries()) {
    d.fil([x, 32], [x, 48]);
    d.fil([x + 2, 32], [x + 2, 48]);
    d.pose('appareil', x, 48, { repere: `E${i + 2}`, p: { titre: i ? t('Four') : t('Lave-linge'), signe: i ? 'four' : 'lave-linge' } });
    terre(x + 4);
  }
  return d.contenu();
}

/** Un coffret où chaque circuit finit par ce qu'il alimente, en toutes lettres : ni prise, ni lampe, ni interrupteur. */
/** `bornier` : chaque circuit sort du coffret par ses bornes ; la terre reste sur sa barre. */
function circuitsEcrits(bornier: boolean): Contenu {
  const d = tete(90, 'differentiel');
  const textes = [
    t('Éclairage hall'),
    t('Alimentation prises hall'),
    t('Prises cuisine'),
    t('Lave-linge'),
    t('Four'),
    t('Éclairage séjour'),
  ];
  d.fil([8, 10], [8, 36], [90, 36]);
  textes.forEach((titre, i) => {
    const x = 26 + 11 * i;
    d.fil([x, 24], [x, 28]);
    d.fil([x + 2, 22], [x + 2, 28]);
    d.pose('disjoncteur', x, 28, { repere: `Q${i + 2}`, p: MONO });
    for (const [j, xk] of [x, x + 2].entries()) {
      d.fil([xk, 32], [xk, bornier ? 38 : 42]);
      if (!bornier) continue;
      d.pose('borne', xk, 38, { p: { numero: String(2 * i + j + 1) } });
      d.fil([xk, 40], [xk, 44]);
    }
    const bas = bornier ? 44 : 42;
    d.fil([x + 4, 36], [x + 4, bas]);
    d.pose('circuit-ecrit', x, bas, { p: { titre } });
  });
  return d.contenu();
}

/** Réseau 3 × 230 V sans neutre : chaque circuit prend deux phases, réparties, et les deux se coupent. */
function tableauSansNeutre(facon: Facon): Contenu {
  const belge = facon === 'boite';
  const yt = belge ? 37 : 46;
  const d = new Dessin();
  for (const [i, nom] of ['L1', 'L2', 'L3'].entries()) {
    d.barre(nom, 4, 6 + 2 * i);
    d.fil([12 + 2 * i, 6 + 2 * i], [12 + 2 * i, 15]);
    d.fil([12 + 2 * i, 21], [12 + 2 * i, 28 - 2 * i], [84, 28 - 2 * i]);
  }
  d.pose('differentiel', 12, 15, { repere: 'Q1', p: { poles: 3, neutre: false } });
  d.barre('PE', 4, 12);
  d.fil([8, 12], [8, yt], [84, yt]);
  const barre = [28, 26, 24];
  const circuits: [number, number, number][] = [
    [26, 0, 1],
    [50, 1, 2],
    [78, 0, 2],
  ];
  for (const [i, [x, a, b]] of circuits.entries()) {
    d.fil([x, barre[a]!], [x, 32]);
    d.fil([x + 2, barre[b]!], [x + 2, 32]);
    d.pose('disjoncteur', x, 32, { repere: `Q${i + 2}`, p: { poles: 2 } });
    if (i || !belge) d.fil([x + 4, yt], [x + 4, 51]);
    if (i) for (const k of [x, x + 2]) d.fil([k, 36], [k, 51]);
  }
  // Éclairage : les deux phases coupées par l'interrupteur bipolaire.
  for (const k of [26, 28]) {
    d.fil([k, 36], [k, 39]);
    d.fil([k, 43], [k, 51]);
  }
  d.pose('interrupteur', 26, 39, { repere: 'S1', p: { poles: 2 } });
  if (belge) {
    d.boite(26, 39, 'S1', [30]);
    d.fil([30, yt], [30, 39]);
    d.fil([30, 43], [30, 51]);
  }
  d.pose('luminaire', 26, 51, { repere: 'E1' });
  d.pose('prise', 50, 51, { repere: 'PC1' });
  d.pose('prise', 62, 51, { repere: 'PC2' });
  d.fil([50, 42], [62, 42], [62, 51]);
  d.fil([52, 39], [64, 39], [64, 51]);
  d.fil([66, yt], [66, 51]);
  d.pose('appareil', 78, 51, { repere: 'E2', p: { titre: t('Lave-linge'), signe: 'lave-linge' } });
  return d.contenu();
}

/** Barres L, N et PE en tête de tableau, un appareil bipolaire, puis ses deux barres de répartition. */
function tete(fin: number, type: string): Dessin {
  const d = new Dessin();
  d.barre('L1', 4, 6);
  d.barre('N', 4, 8);
  d.barre('PE', 4, 10);
  d.pose(type, 12, 12, { repere: 'Q1', p: MONO });
  d.fil([12, 6], [12, 12]);
  d.fil([14, 8], [14, 12]);
  d.fil([12, 18], [12, 24], [fin, 24]);
  d.fil([14, 18], [14, 22], [fin, 22]);
  return d;
}

function parafoudre(): Contenu {
  const d = tete(52, 'differentiel');
  for (const [x, q] of [
    [24, 'Q2'],
    [44, 'Q3'],
  ] as const) {
    d.fil([x, 24], [x, 28]);
    d.fil([x + 2, 22], [x + 2, 28]);
    d.pose('disjoncteur', x, 28, { repere: q, p: MONO });
    d.fil([x, 32], [x, 40]);
    d.fil([x + 2, 32], [x + 2, 40]);
  }
  d.pose('parafoudre', 24, 40, { repere: 'F1', p: MONO });
  d.pose('tableau', 44, 40, { repere: 'TD1', p: { entree: 'mono' } });
  d.fil([8, 10], [8, 50], [54, 50], [54, 36], [48, 36], [48, 40]);
  d.fil([24, 44], [24, 50]);
  return d.contenu();
}

function recharge(): Contenu {
  const d = new Dessin();
  d.barre('L1', 4, 6);
  d.barre('N', 4, 8);
  d.barre('PE', 4, 10);
  d.pose('differentiel', 14, 14, { repere: 'Q1', p: { ...MONO, sensibilite: '30' } });
  d.fil([14, 6], [14, 14]);
  d.fil([16, 8], [16, 14]);
  d.fil([14, 20], [14, 26]);
  d.fil([16, 20], [16, 26]);
  d.pose('disjoncteur', 14, 26, { repere: 'Q2', p: MONO });
  d.fil([14, 30], [14, 42]);
  d.fil([16, 30], [16, 42]);
  d.fil([18, 10], [18, 42]);
  d.pose('appareil', 14, 42, { repere: 'E1', p: { titre: t('Borne de recharge'), signe: 'borne' } });
  return d.contenu();
}

function solaire(): Contenu {
  const d = new Dessin();
  d.pose('photovoltaique', 14, 6, { repere: 'G1' });
  d.fil([14, 10], [14, 14]);
  d.fil([16, 10], [16, 14]);
  // Il s'ouvre même quand les panneaux donnent : un simple sectionneur ferait un arc.
  d.pose('interrupteur-sectionneur', 14, 14, { repere: 'Q1', p: { poles: 2 } });
  d.fil([14, 18], [14, 24]);
  d.fil([16, 18], [16, 24]);
  d.pose('onduleur', 14, 24, { repere: 'U1', p: { entree: 'mono' } });
  d.fil([14, 30], [14, 35]);
  d.fil([16, 30], [16, 35]);
  d.pose('disjoncteur-differentiel', 14, 35, { repere: 'Q2', p: MONO });
  // Les barres du tableau.
  d.barre('L1', 4, 50);
  d.barre('N', 4, 48);
  d.barre('PE', 4, 46);
  d.fil([14, 41], [14, 50]);
  d.fil([16, 41], [16, 48]);
  d.fil([18, 30], [18, 46]);
  return d.contenu();
}

/** Deux va-et-vient l'un à côté de l'autre : deux lampes, chacune de deux endroits. */
function doubleVaEtVient(facon: Facon): Contenu {
  const { d, belge, x } = commande(facon, 78);
  // Deux mécanismes dans la même boîte : un seul neutre et une seule terre pour les deux.
  const chaine = (xs: number, n: number, lampe: number, y: number) => {
    d.pose('va-et-vient', xs, 26, { repere: `S${n}` });
    d.fil([xs - 1, 30], [xs - 1, 35]);
    d.fil([xs + 1, 30], [xs + 1, 35]);
    d.pose('va-et-vient', xs, 39, { repere: `S${n + 1}`, rot: 180, miroir: true });
    d.fil([xs, 39], [xs, y], [lampe, y], [lampe, 50]);
    d.lampe(lampe, 50, `E${(n + 1) / 2}`);
  };
  const deux = x + (belge ? 9 : 16);
  if (belge)
    d.boites(
      x,
      [
        [26, 'S1 + S3'],
        [35, 'S2 + S4'],
      ],
      10,
      [46, 48],
      x + 46,
    );
  d.L(x, 26);
  if (belge) d.fil([x, 25], [deux, 25], [deux, 26]);
  else d.L(deux, 26);
  chaine(x, 1, x + 28, 44);
  chaine(deux, 3, x + 42, 41);
  return d.contenu();
}

// liste-a-traduire (affichée avec t())
/** L'éclairage du dehors : l'horloge connaît le lever et le coucher du soleil ; son entrée S reçoit un bouton. */
function horlogeAstro(): Contenu {
  const d = new Maison(76);
  d.L(34, 36);
  d.N(36, 36);
  d.pose('horloge-astro', 34, 36, { repere: 'KT1' });
  d.L(50, 27);
  d.pose('poussoir-f', 50, 27, { repere: 'S1', p: { bornes: '' } });
  d.fil([50, 31], [50, 34], [40, 34], [40, 36]);
  // Le commun prend la phase ; le contact 4 alimente les lampes.
  d.L(26, 46);
  d.fil([26, 46], [38, 46], [38, 42]);
  d.fil([40, 42], [40, 44], [68, 44], [68, 49]);
  d.fil([54, 44], [54, 49]);
  d.lampe(54, 49, 'E1');
  d.lampe(68, 49, 'E2');
  return d.contenu();
}

/** Une porte à badge. Gâche : elle s'ouvre quand le courant arrive (contact T) ; ventouse : quand il s'arrête (contact R). */
function porteBadge(ventouse: boolean): Contenu {
  const d = new Dessin();
  d.barre('L1', 4, 6);
  d.barre('N', 4, 8);
  d.fil([14, 6], [14, 13]);
  d.fil([16, 8], [16, 13]);
  d.pose('disjoncteur', 14, 13, { repere: 'Q1', p: MONO });
  d.fil([14, 17], [14, 22]);
  d.fil([16, 17], [16, 22]);
  // Sur la notice, l'alimentation de tableau n'a pas de borne de terre.
  d.pose('alimentation', 14, 22, { repere: 'T1', p: { terre: false } });
  d.fil([14, 28], [14, 33], [36, 33], [36, 37]);
  d.fil([16, 28], [16, 30], [38, 30], [38, 37]);
  d.pose('lecteur-badge', 36, 37, { repere: 'B1' });
  d.pose('poussoir-f', 52, 30, { repere: 'S1', p: { bornes: '' } });
  d.fil([42, 37], [42, 28], [52, 28], [52, 30]);
  d.fil([44, 37], [44, 35], [52, 35], [52, 34]);
  // Le pont de + à C, comme sur la notice : le contact donne le + à la porte.
  d.fil([36, 43], [36, 45], [30, 45], [30, 33]);
  d.fil(ventouse ? [38, 43] : [40, 43], [ventouse ? 38 : 40, 47], [60, 47], [60, 50]);
  d.pose(ventouse ? 'ventouse' : 'gache-electrique', 60, 50, { repere: 'Y1' });
  d.fil([60, 54], [60, 56], [22, 56], [22, 30]);
  if (!ventouse) {
    // Diode à l'envers du courant, au plus près de la gâche : elle protège le contact du lecteur.
    d.fil([50, 47], [50, 50]);
    d.pose('diode', 50, 54, { repere: 'V1', rot: 180 });
    d.fil([50, 54], [50, 56]);
  }
  return d.contenu();
}

export const MONTAGES_MAISON: readonly Montage[] = [
  {
    cle: 'simple',
    nom: 'Interrupteur simple et prise',
    famille: 'eclairage',
    aide: 'S1 allume E1 et E2 ensemble. L’interrupteur coupe la phase, jamais le neutre. La prise reste toujours alimentée. Avec une prise sur le circuit, tout se câble en 2,5 mm² au moins.',
    faire: simple,
    deuxFacons: true,
  },
  {
    cle: 'double-allumage',
    nom: 'Double allumage',
    famille: 'eclairage',
    aide: 'Un interrupteur double : une arrivée de phase, deux départs. Chaque touche allume sa lampe. Sur certains modèles, chaque touche a sa propre borne L : on les relie ensemble.',
    faire: doubleAllumage,
    deuxFacons: true,
  },
  {
    cle: 'va-et-vient',
    nom: 'Va-et-vient (deux endroits)',
    famille: 'eclairage',
    aide: 'S1 et S2 allument et éteignent E1 et E2 de deux endroits. La phase entre par le commun de S1, les lampes partent du commun de S2.',
    faire: (f) => vaEtVient(0, f),
    deuxFacons: true,
  },
  {
    cle: 'double-va-et-vient',
    nom: 'Double va-et-vient (deux lampes)',
    famille: 'eclairage',
    aide: 'S1 et S2 commandent E1, S3 et S4 commandent E2. S1 et S3 peuvent être dans le même mécanisme (interrupteur double va-et-vient), S2 et S4 aussi.',
    faire: doubleVaEtVient,
    deuxFacons: true,
  },
  {
    cle: 'permutateur',
    nom: 'Va-et-vient et permutateur (trois endroits)',
    famille: 'eclairage',
    aide: 'Les lampes se commandent de trois endroits. Le permutateur S2 se met entre les deux va-et-vient ; on peut en mettre plusieurs à la suite. Au dos du permutateur, regarder quelles bornes vont par deux : ce ne sont pas toujours les deux voisines.',
    faire: (f) => vaEtVient(1, f),
    deuxFacons: true,
  },
  {
    cle: 'bipolaire',
    nom: 'Interrupteur bipolaire avec témoin',
    famille: 'eclairage',
    aide: 'S1 coupe la phase et le neutre. Le voyant H1 s’allume en même temps que la lampe : pratique pour une cave ou un grenier. Sur l’appareil, le neutre sort souvent sur la borne 2.',
    faire: bipolaire,
    deuxFacons: 'terre',
  },
  {
    cle: 'telerupteur-tbt',
    nom: 'Télérupteur, boutons en très basse tension',
    famille: 'eclairage',
    aide: 'Les boutons travaillent à la tension du transformateur T1, les lampes en 230 V. La bobine de KA1 doit être prévue pour la tension de T1.',
    faire: telerupteurTbt,
  },
  {
    cle: 'minuterie',
    nom: 'Minuterie d’escalier, boutons à la phase (4 fils)',
    famille: 'eclairage',
    aide: 'Un appui sur S1, S2 ou S3 allume les lampes ; la minuterie les éteint après son temps. Numéros des bornes : voir la notice, ils changent d’une marque à l’autre.',
    faire: () => aBoutons('minuterie', 'KT1', 3, 2, 'L'),
  },
  {
    cle: 'minuterie-3-fils',
    nom: 'Minuterie d’escalier, boutons au neutre (3 fils)',
    famille: 'eclairage',
    aide: 'Même chose, mais les boutons sont reliés au neutre : un fil de moins dans la cage d’escalier. Pour une ancienne installation seulement ; pour du neuf, prendre le montage à 4 fils. La minuterie doit accepter ce raccordement ; si elle a un sélecteur 3 ou 4, le mettre sur 3 avant de brancher.',
    faire: () => aBoutons('minuterie', 'KT1', 3, 2, 'N'),
  },
  {
    cle: 'televariateur',
    nom: 'Variateur de lumière à boutons',
    famille: 'eclairage',
    aide: 'Un appui court allume ou éteint, un appui long règle la lumière. On peut mettre plusieurs boutons en parallèle.',
    faire: () => aBoutons('televariateur', 'A1', 2, 1, 'L'),
  },
  {
    cle: 'detecteur',
    nom: 'Détecteur de mouvement et marche forcée',
    famille: 'eclairage',
    aide: 'B1 allume quand quelqu’un passe. S1, en parallèle sur sa sortie, garde les lampes allumées.',
    faire: detecteur,
    deuxFacons: true,
  },
  {
    cle: 'crepusculaire',
    nom: 'Interrupteur crépusculaire',
    famille: 'eclairage',
    aide: 'Les lampes s’allument quand il fait noir. La cellule B2 se place dehors, à l’abri de la lumière des lampes. Numéros et sorte de contact : voir la notice.',
    faire: crepusculaire,
  },
  {
    cle: 'horloge-astro',
    nom: 'Horloge astronomique : éclairage extérieur',
    famille: 'tertiaire',
    aide: 'L’horloge calcule le coucher et le lever du soleil : pas de cellule dehors. La borne 1 prend la phase, la borne 4 va aux lampes, la 2 reste libre. Le bouton S1, sur S, fait ce qui est réglé dans l’horloge. Numéros à contrôler sur votre notice.',
    faire: horlogeAstro,
  },
  {
    cle: 'badge-gache',
    nom: 'Porte à badge, avec gâche électrique',
    famille: 'tertiaire',
    aide: 'Le badge ou le bouton de sortie S1 ferme le contact C-T : la gâche reçoit le courant et la porte s’ouvre. La diode V1, près de la gâche, protège le contact. Tension et numéros à contrôler sur votre notice.',
    faire: () => porteBadge(false),
  },
  {
    cle: 'badge-ventouse',
    nom: 'Porte à badge, avec ventouse',
    famille: 'tertiaire',
    aide: 'La ventouse tient la porte tant qu’elle a du courant, par le contact C-R. Le badge ou le bouton de sortie S1 le coupe : la porte s’ouvre. Si la ventouse n’a pas de protection à l’intérieur, mettre une diode à ses bornes, le trait vers le plus : sa notice le dit. Tension et numéros à contrôler sur votre notice. Issue de secours : l’étude incendie dit comment elle se libère.',
    faire: () => porteBadge(true),
  },
  {
    cle: 'enseigne',
    nom: 'Enseigne : crépusculaire, horloge et contacteur',
    famille: 'tertiaire',
    aide: 'Sur AUTO, l’éclairage marche s’il fait noir et qu’il est l’heure (les deux contacts sont l’un après l’autre). Sur MAN, il marche tout de suite. Numéros du contact de l’horloge : voir la notice, ils changent d’une marque à l’autre.',
    faire: enseigne,
  },
  {
    cle: 'chauffe-eau',
    nom: 'Chauffe-eau : horloge et contacteur',
    famille: 'maison',
    aide: 'Sur AUTO, l’horloge fait chauffer aux heures creuses. Sur MAN, il chauffe tout de suite. Le contacteur coupe la phase et le neutre.',
    faire: chauffeEau,
  },
  {
    cle: 'volet',
    nom: 'Volet roulant',
    famille: 'maison',
    aide: 'Un commutateur montée - arrêt - descente : les deux sens ne sont jamais alimentés ensemble. Deux commandes ne se mettent jamais en parallèle sur un même moteur. S’il part à l’envers, couper le courant et échanger les deux fils des flèches.',
    faire: volet,
    deuxFacons: true,
  },
  {
    cle: 'sonnette',
    nom: 'Sonnette avec transformateur',
    famille: 'maison',
    aide: 'Le bouton et la sonnerie sont du côté très basse tension du transformateur T1. Beaucoup de transformateurs ont deux tensions, par exemple 8 et 12 V : prendre celle de la sonnerie, jamais les deux ensemble. Numéros : voir la notice.',
    faire: sonnette,
  },
  {
    cle: 'vmc',
    nom: 'Ventilation à deux vitesses',
    famille: 'maison',
    aide: 'S1 choisit la petite ou la grande vitesse : la ventilation ne s’arrête jamais et une seule vitesse est alimentée à la fois. D’autres appareils gardent la phase en permanence et ajoutent un fil pour la grande vitesse : voir la notice.',
    faire: vmc,
    deuxFacons: true,
  },
  {
    cle: 'extracteur',
    nom: 'Extracteur de salle de bain temporisé',
    famille: 'maison',
    aide: 'L’extracteur part avec la lumière et continue un moment après. Il lui faut la phase en permanence (L), le retour de la lampe (LT) et le neutre. Le retour de la lampe s’appelle LT, Ls, S ou SL selon la marque. S’il a une borne de terre, la raccorder.',
    faire: extracteur,
    deuxFacons: true,
  },
  {
    cle: 'chaudiere',
    nom: 'Chaudière et thermostat d’ambiance',
    famille: 'maison',
    aide: 'Ici, le thermostat est un simple contact entre deux bornes de la chaudière : aucune tension n’y est amenée du tableau. D’autres chaudières attendent du 230 V envoyé par le thermostat. S’il y a un pont d’usine entre les deux bornes, le retirer. Numéros des bornes : voir la notice, et couper avant de toucher.',
    faire: chaudiere,
  },
  {
    cle: 'delestage',
    nom: 'Délestage : cuisinière d’abord, chauffe-eau ensuite',
    famille: 'maison',
    aide: 'La cuisinière et le chauffe-eau ont chacun leur disjoncteur. Le courant de la cuisinière traverse KA1. Quand il est trop fort, le contact de KA1 s’ouvre, KM1 retombe et le chauffe-eau s’arrête. D’autres délesteurs mesurent par un anneau et marchent à l’envers : voir la notice.',
    faire: delestage,
  },
  {
    cle: 'fumee',
    nom: 'Détecteurs de fumée reliés entre eux',
    famille: 'maison',
    aide: 'Quand un détecteur sonne, tous sonnent grâce au fil de liaison (IC). Ce fil ne touche jamais la phase, le neutre ni la terre. Relier seulement des détecteurs que la notice permet de relier, et pas plus que le nombre indiqué.',
    faire: fumee,
  },
  {
    cle: 'petit-tableau',
    nom: 'Tableau d’un petit logement',
    famille: 'depart',
    aide: 'Q1 est le différentiel de 30 mA ; derrière lui, un disjoncteur par circuit : éclairage, prises, lave-linge et four. Avant lui, il faut encore le différentiel général, de 300 mA au plus, à l’origine de l’installation (RGIE 4.2.4.3). La barre de terre passe à côté des protections.',
    faire: petitTableau,
    deuxFacons: true,
  },
  {
    cle: 'circuits-ecrits',
    nom: 'Coffret : circuits écrits, sans symboles',
    famille: 'depart',
    aide: 'Chaque circuit s’arrête après son disjoncteur, avec le nom de ce qu’il alimente. Dans une maison, le RGIE demande aussi les prises, les interrupteurs, les lampes et les appareils fixes sur le schéma, et un plan de position.',
    faire: () => circuitsEcrits(false),
  },
  {
    cle: 'circuits-bornier',
    nom: 'Coffret : circuits écrits, avec bornier et son plan',
    famille: 'depart',
    aide: 'Les deux fils de chaque disjoncteur passent par deux bornes numérotées (X1), puis partent vers leur circuit. Le plan de raccordement du bornier se fait tout seul, derrière les feuilles.',
    faire: () => circuitsEcrits(true),
  },
  {
    cle: 'tableau-sans-neutre',
    nom: 'Petit tableau, réseau 3 × 230 V sans neutre',
    famille: 'depart',
    aide: 'Pas de neutre : chaque circuit prend deux phases, réparties, et son disjoncteur coupe les deux. Le bouton test du différentiel doit fonctionner sur ce réseau. Avec un modèle à quatre pôles, les bornes changent, il faut parfois un pont, et certains sont interdits sur ce réseau : voir sa notice.',
    faire: tableauSansNeutre,
    deuxFacons: 'terre',
  },
  {
    cle: 'parafoudre',
    nom: 'Parafoudre en tête de tableau',
    famille: 'depart',
    aide: 'F1 se branche à côté des circuits, derrière son propre disjoncteur Q2. Ses fils vers les barres et vers la terre restent les plus courts possible : 50 cm au plus, si on peut. Derrière un différentiel, celui-ci est sélectif ou retardé, sinon il risque de couper pour rien. En TT, avant le différentiel, il faut un modèle prévu pour (1P+N ou 3P+N). La notice donne sa place et le calibre de Q2.',
    faire: parafoudre,
  },
  {
    cle: 'recharge',
    nom: 'Borne de recharge pour voiture',
    famille: 'depart',
    aide: 'Un circuit rien que pour la borne, avec son disjoncteur et son différentiel de 30 mA : type B, ou type A si la borne détecte elle-même le courant continu (6 mA). Section du câble : voir la notice de la borne et le RGIE. Vérifier aussi le différentiel général : il doit accepter la borne.',
    faire: recharge,
  },
  {
    cle: 'solaire',
    nom: 'Panneaux solaires et onduleur',
    famille: 'depart',
    aide: 'Du continu entre les panneaux et l’onduleur, du 230 V après. Q1 peut être déjà dans l’onduleur. L’onduleur a son propre départ : rien d’autre n’est branché dessus. Type du différentiel : voir sa notice. Le courant des panneaux s’ajoute à celui du réseau : vérifier aussi le calibre des différentiels du tableau. Les cadres des panneaux se relient aussi à la terre, sans passer par l’onduleur (RGIE 7.112.2).',
    faire: solaire,
  },
];
