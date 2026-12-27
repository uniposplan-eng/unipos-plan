// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Valeurs courantes proposées dans les listes. Elles sont seulement des suggestions :
// on peut toujours taper une autre valeur, sans limite (demande du 3/10/2026). La
// vérification RGIE signalera plus tard une valeur qui pose un problème.

/** Courant nominal (A) des disjoncteurs, différentiels et fusibles. */
export const CALIBRES = [2, 4, 6, 10, 13, 16, 20, 25, 32, 40, 50, 63, 80, 100, 125, 160, 200, 250];

export const COURBES = ['B', 'C', 'D', 'K', 'Z', 'MA'];

/** Pouvoir de coupure (kA). */
export const POUVOIRS_COUPURE = [3, 4.5, 6, 10, 15, 20, 25, 30];

/** Sensibilité des différentiels (mA). */
export const SENSIBILITES = [10, 30, 100, 300, 500, 1000];

/**
 * Types de différentiel. Le type AC est proposé pour dessiner les installations
 * existantes ; la vérification le signalera (RGIE Livre 1, 5.3.5.3.a : au moins type A).
 */
export const TYPES_DIFFERENTIEL = ['AC', 'A', 'F', 'B'];

export const TYPES_FUSIBLE = ['gG', 'aM', 'gL'];

/** Types de câble. Photovoltaïque, côté continu : H1Z2Z2-K (norme EN 50618) et l'ancien PV1-F. */
export const TYPES_CABLE = [
  'XVB',
  'VOB',
  'XGB',
  'EXVB',
  'CTMB',
  'VVB',
  'VEVB',
  'VFVB',
  'XVB-F2',
  'XGB-F2',
  'H07V-U',
  'H07V-R',
  'H07V-K',
  'H1Z2Z2-K',
  'PV1-F',
  'SVV',
  'UTP',
];

/**
 * Petits câbles de commande, de bus, d'alarme et de réseau (recherche du 30/10/2026), écrits
 * comme sur la gaine : nombre de fils × diamètre du fil en mm (0,8 mm ≈ 0,5 mm²), ou paires.
 * - SVV : signalisation PVC, intérieur, 150 V (sonnerie, parlophone, boutons-poussoirs) ;
 *   SGG : la même, sans halogène ;
 * - TGGF : téléphone et signalisation sans halogène, blindé, de B-Cables (alarme, incendie) ;
 * - J-Y(St)Y et YCYM 2 × 2 × 0,8 : bus KNX (gaine verte, blindé) ;
 * - UTP, FTP : réseau ; aussi admis par Niko pour son bus (au moins AWG 24, 100 m au plus) ;
 * - câble d'alarme : fils de 0,22 mm² (détecteurs) et 2 × 0,75 mm² (alimentation), blindé.
 */
// Câbles d'alarme : nom traduit dans la langue choisie (Alarmkabel…), le reste est une désignation.
// liste-a-traduire
const CABLES_ALARME = ['Câble d’alarme 4×0,22 + 2×0,75', 'Câble d’alarme 6×0,22 + 2×0,75'];

// pas-traduire
export const PETITS_CABLES = [
  'SVV 2×0,8',
  'SVV 4×0,8',
  'SVV 6×0,8',
  'SGG 2×0,8',
  'SGG 4×0,8',
  'TGGF 1×2×0,8',
  'TGGF 1×4×0,8',
  'TGGF 4×2×0,8',
  'J-Y(St)Y 2×2×0,8',
  'YCYM 2×2×0,8',
  'UTP Cat 5e',
  'UTP Cat 6',
  'FTP Cat 6',
  ...CABLES_ALARME,
];

/** Câble de très basse tension (sonnerie, téléphone, bus, réseau, alarme), d'après son type. */
export const estPetitCable = (type: string): boolean =>
  PETITS_CABLES.includes(type.trim()) || /^(TGGF|SVV|SGG|J-Y|YCYM|UTP|FTP|STP|Câble d’alarme)/i.test(type.trim());

/** Section des conducteurs (mm²). */
export const SECTIONS = [0.5, 0.75, 1, 1.5, 2.5, 4, 6, 10, 16, 25, 35, 50, 70, 95];

export const NOMBRES_CONDUCTEURS = [2, 3, 4, 5, 7, 12];

/** Classes de réaction au feu des câbles. */
export const CLASSES_FEU = ['', 'Aca', 'B1ca', 'B2ca', 'Cca', 'Dca', 'Eca', 'Fca'];

/** Tension et nature du courant (comme dans le cartouche de Trikker). */
/**
 * Raccordements en Belgique. Deux réseaux de distribution : l'ancien réseau 3 × 230 V (sans
 * neutre) et le réseau 3 × 400 V + N (230 V entre une phase et le neutre). En monophasé, on reçoit
 * 2 phases du premier (2 × 230 V) ou 1 phase et le neutre du second (1 × 230 V + N).
 */
// « 1 × 400 V + N » : une phase et le neutre tirés du réseau 400 V (230 V chez le client), écrit ainsi
// sur certaines installations (demande de l'utilisateur du 29/10/2026).
// pas-traduire
export const TENSIONS = [
  '2 × 230 V ~ 50 Hz',
  '1 × 230 V + N ~ 50 Hz',
  '1 × 400 V + N ~ 50 Hz',
  '3 × 230 V ~ 50 Hz',
  '3 × 400 V + N ~ 50 Hz',
  '3 × 400 V ~ 50 Hz',
];

export const SCHEMAS_TERRE = ['TT', 'TN-S', 'TN-C', 'TN-C-S', 'IT'];

/** Types de prise de terre (RGIE Livre 1, 5.4.2.1 b : boucle, prises de terre complémentaires). */
// liste-a-traduire (affichée avec t())
export const PRISES_TERRE = [
  'Boucle de terre à fond de fouille',
  'Conducteur enfoui horizontalement',
  'Piquet(s) de terre',
  'Boucle de terre + piquet(s)',
  'Conducteur horizontal + piquet(s)',
];

/** Gestionnaires de réseau de distribution en Belgique. */
// pas-traduire
export const GESTIONNAIRES_RESEAU = ['ORES', 'RESA', 'AIEG', 'AIESH', 'REW', 'Fluvius', 'Sibelga'];
