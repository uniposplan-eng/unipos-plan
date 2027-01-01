// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Les éléments du schéma unifilaire : leurs propriétés électriques (calibre, section…),
// le symbole qui les dessine et le texte affiché à côté. Chaque morceau de ce texte est
// relié à une propriété : un clic sur « 16 » dans le schéma permet de changer le calibre.
//
// Où un élément peut-il se placer ?
// - 'colonne' : sur la ligne verticale d'un circuit (disjoncteur, câble, différentiel…) ;
// - 'ligne'   : sur une ligne horizontale d'un circuit (prise, interrupteur, lampe…) ;
// - 'terre'   : sous le tableau, à gauche (barrette et prise de terre).

import type { Champ } from '../symboles/types';
import type { Noeud } from './types';
import { trouverSymbole } from '../symboles/catalogue';
import { formatValeur } from './format';
import {
  CALIBRES,
  CLASSES_FEU,
  COURBES,
  NOMBRES_CONDUCTEURS,
  POUVOIRS_COUPURE,
  SECTIONS,
  SENSIBILITES,
  TYPES_CABLE,
  PETITS_CABLES,
  TYPES_DIFFERENTIEL,
  TYPES_FUSIBLE,
} from './valeurs';
import { t } from '../langues';

export type Place = 'colonne' | 'ligne' | 'terre';

/** Morceau de texte d'une étiquette ; `cle` = propriété modifiable en cliquant dessus. */
export interface Morceau {
  texte: string;
  cle?: string;
  /** Écrit en italique (ex. adresse domotique, comme dans Trikker). */
  italique?: boolean;
}
export type LigneEtiquette = Morceau[];

type Proprietes = Record<string, unknown>;
type ChampElement = Champ<Proprietes>;

export interface TypeElement {
  id: string;
  nom: string;
  /** Symbole qui le dessine (voir symboles/catalogue). */
  symbole: string;
  places: readonly Place[];
  proprietesParDefaut: Proprietes;
  champs: readonly ChampElement[];
  /** Options de dessin du symbole, d'après les propriétés. */
  optionsSymbole: (p: Proprietes) => Record<string, unknown>;
  /** Texte affiché à côté du symbole (une ou plusieurs lignes). */
  etiquette?: (p: Proprietes) => LigneEtiquette[];
  /** L'élément démarre un circuit et reçoit sa lettre (disjoncteur, fusible…). */
  protection?: (p: Proprietes) => boolean;
  /** Tableau de répartition : dessiné comme un jeu de barres. */
  tableau?: boolean;
  /** Réglages tout faits proposés dans le menu du clic droit (ex. type de socle de prise). */
  prereglages?: readonly { nom: string; proprietes: Proprietes }[];
  /** Lecture particulière d'une valeur tapée (ex. pouvoir de coupure « 4500 » → 4,5 kA). */
  lecture?: Record<string, 'pouvoir-coupure'>;
  /** Nom de l'élément dans les fichiers Trikker (.trik). */
  elementTrik?: string;
}

const v = formatValeur;

/** Une valeur est-elle renseignée ? (une valeur vide n'est pas affichée) */
const rempli = (x: unknown) => x !== '' && x !== undefined && x !== null;

/** Morceau lié à une propriété, seulement si elle est renseignée. */
function morceau(p: Proprietes, cle: string, avant = '', apres = ''): Morceau[] {
  return rempli(p[cle]) ? [...(avant ? [{ texte: avant }] : []), { texte: v(p[cle]), cle }, ...(apres ? [{ texte: apres }] : [])] : [];
}

/** « 2P - C16A » : pôles, courbe et calibre (les parties vides sont omises). */
function polesCalibre(p: Proprietes, avecCourbe: boolean): Morceau[] {
  const poles = rempli(p.poles) ? [{ texte: `${v(p.poles)}P`, cle: 'poles' }] : [];
  const calibre = [...(avecCourbe ? morceau(p, 'courbe') : []), ...morceau(p, 'calibre', '', 'A')];
  return [...poles, ...(poles.length && calibre.length ? [{ texte: ' - ' }] : []), ...calibre];
}

// ----- Protections et alimentation -----

const disjoncteur: TypeElement = {
  id: 'disjoncteur',
  nom: 'Disjoncteur',
  symbole: 'disjoncteur',
  places: ['colonne', 'ligne'],
  proprietesParDefaut: { calibre: 16, courbe: 'C', poles: 2, pouvoirCoupure: 3 },
  champs: [
    { cle: 'calibre', nom: 'Courant nominal', type: 'valeur', unite: 'A', suggestions: CALIBRES, nombre: true },
    { cle: 'courbe', nom: 'Courbe de déclenchement', type: 'valeur', suggestions: COURBES },
    { cle: 'poles', nom: 'Nombre de pôles', type: 'valeur', suggestions: [1, 2, 3, 4], nombre: true },
    { cle: 'pouvoirCoupure', nom: 'Pouvoir de coupure', type: 'valeur', unite: 'kA', suggestions: POUVOIRS_COUPURE, nombre: true },
  ],
  optionsSymbole: () => ({ forme: 'simple', inscription: '' }),
  etiquette: (p) => [polesCalibre(p, true), morceau(p, 'pouvoirCoupure', '', ' kA')],
  protection: () => true,
  lecture: { pouvoirCoupure: 'pouvoir-coupure' },
  elementTrik: 'AutomatischeSchakelaar',
};

const differentiel: TypeElement = {
  id: 'differentiel',
  nom: 'Interrupteur différentiel',
  symbole: 'disjoncteur',
  places: ['colonne', 'ligne'],
  proprietesParDefaut: {
    calibre: 40,
    sensibilite: 30,
    typeDiff: 'A',
    poles: 2,
    courbe: '',
    pouvoirCoupure: '',
    selectif: false,
    disjoncteur: false,
    calibreDisjoncteur: '',
    marquer: false,
    repere: '',
  },
  champs: [
    {
      cle: 'repere',
      nom: 'Numéro du différentiel (repère)',
      type: 'valeur',
      suggestions: ['', 'D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7', 'D8'],
    },
    { cle: 'sensibilite', nom: 'Sensibilité (courant de défaut)', type: 'valeur', unite: 'mA', suggestions: SENSIBILITES, nombre: true },
    { cle: 'typeDiff', nom: 'Type', type: 'valeur', suggestions: TYPES_DIFFERENTIEL },
    { cle: 'calibre', nom: 'Courant nominal (partie différentielle)', type: 'valeur', unite: 'A', suggestions: CALIBRES, nombre: true },
    { cle: 'poles', nom: 'Nombre de pôles', type: 'valeur', suggestions: [2, 4], nombre: true },
    { cle: 'disjoncteur', nom: 'Disjoncteur différentiel (protège aussi contre les surintensités)', type: 'oui-non' },
    // Disjoncteur avec bloc différentiel : la partie disjoncteur a souvent un autre courant nominal
    // (ex. bloc différentiel 300 mA 63 A sur un disjoncteur C40 A 3 kA). Vide = le même.
    {
      cle: 'calibreDisjoncteur',
      nom: 'Courant nominal de la partie disjoncteur (si différent)',
      type: 'valeur',
      unite: 'A',
      suggestions: ['', ...CALIBRES],
      nombre: true,
    },
    // Courbe et pouvoir de coupure : pour un disjoncteur différentiel (vides pour un interrupteur différentiel).
    { cle: 'courbe', nom: 'Courbe de déclenchement (disjoncteur différentiel)', type: 'valeur', suggestions: ['', ...COURBES] },
    { cle: 'pouvoirCoupure', nom: 'Pouvoir de coupure', type: 'valeur', unite: 'kA', suggestions: ['', ...POUVOIRS_COUPURE], nombre: true },
    { cle: 'selectif', nom: 'Sélectif (S)', type: 'oui-non' },
    { cle: 'marquer', nom: 'Donner une lettre de circuit', type: 'oui-non' },
  ],
  // Seul dessin que le RGIE nomme « différentiel » (tableau 2.23 D et figure 3.1) : la lame du
  // disjoncteur, avec « 40/0.3A type A ». L'ovale (ligne « disjoncteur ») retiré le 25/10/2026.
  optionsSymbole: () => ({ forme: 'simple', inscription: '' }),
  etiquette: (p) => [
    // Numéro du différentiel (« D1 »…), au-dessus de ses caractéristiques.
    morceau(p, 'repere'),
    [
      ...morceau(p, 'sensibilite', 'Δ', 'mA'),
      ...morceau(p, 'typeDiff', ' - type '),
      ...(p.selectif ? [{ texte: ' S', cle: 'selectif' }] : []),
    ],
    // Deux courants nominaux : « 4P - 63A » (partie différentielle) puis « C40A - 3 kA » (partie disjoncteur).
    polesCalibre(p, !rempli(p.calibreDisjoncteur)),
    rempli(p.calibreDisjoncteur)
      ? [...morceau(p, 'courbe'), ...morceau(p, 'calibreDisjoncteur', '', 'A'), ...morceau(p, 'pouvoirCoupure', ' - ', ' kA')]
      : morceau(p, 'pouvoirCoupure', '', ' kA'),
  ],
  protection: (p) => p.marquer === true || p.disjoncteur === true,
  lecture: { pouvoirCoupure: 'pouvoir-coupure' },
  elementTrik: 'AutomatischeSchakelaar',
};

const fusible: TypeElement = {
  id: 'fusible',
  nom: 'Coupe-circuit à fusible',
  symbole: 'fusible',
  places: ['colonne', 'ligne'],
  proprietesParDefaut: { calibre: 16, typeFusible: 'gG', poles: 1 },
  champs: [
    { cle: 'calibre', nom: 'Courant nominal', type: 'valeur', unite: 'A', suggestions: CALIBRES, nombre: true },
    { cle: 'typeFusible', nom: 'Type', type: 'valeur', suggestions: TYPES_FUSIBLE },
    { cle: 'poles', nom: 'Nombre de pôles', type: 'valeur', suggestions: [1, 2, 3, 4], nombre: true },
  ],
  optionsSymbole: () => ({ inscription: '' }),
  etiquette: (p) => [[...morceau(p, 'typeFusible', '', ' '), ...morceau(p, 'calibre', '', 'A')]],
  protection: () => true,
  elementTrik: 'Smeltveiligheid',
};

const cable: TypeElement = {
  id: 'cable',
  nom: 'Câble',
  symbole: 'canalisation',
  places: ['colonne', 'ligne'],
  proprietesParDefaut: {
    typeCable: 'XVB',
    classeFeu: '',
    nbConducteurs: 3,
    terre: true,
    section: 2.5,
    pose: 'encastree',
    conduit: false,
    longueur: 0,
    ecrireLongueur: false,
    peSepare: '',
  },
  champs: [
    { cle: 'typeCable', nom: 'Type de câble', type: 'valeur', suggestions: [...TYPES_CABLE, ...PETITS_CABLES] },
    { cle: 'classeFeu', nom: 'Classe de réaction au feu', type: 'valeur', suggestions: CLASSES_FEU },
    { cle: 'nbConducteurs', nom: 'Nombre de conducteurs', type: 'valeur', suggestions: NOMBRES_CONDUCTEURS, nombre: true },
    { cle: 'terre', nom: 'Avec conducteur de protection (G)', type: 'oui-non' },
    { cle: 'section', nom: 'Section des conducteurs', type: 'valeur', unite: 'mm²', suggestions: SECTIONS, nombre: true },
    {
      cle: 'peSepare',
      nom: 'Conducteur de protection séparé (PE)',
      type: 'valeur',
      unite: 'mm²',
      suggestions: ['', ...SECTIONS.filter((s) => s >= 1.5 && s <= 35)],
      nombre: true,
    },
    {
      cle: 'pose',
      nom: 'Mode de pose',
      type: 'choix',
      choix: [
        { valeur: 'indeterminee', nom: 'Non précisé' },
        { valeur: 'encastree', nom: 'Encastré dans une paroi' },
        { valeur: 'apparente', nom: 'Apparent sur une paroi' },
        { valeur: 'souterraine', nom: 'Souterrain' },
        { valeur: 'aerienne', nom: 'Aérien' },
      ],
    },
    { cle: 'conduit', nom: 'Dans un conduit (tube)', type: 'oui-non' },
    {
      cle: 'longueur',
      nom: 'Longueur (m, pour la liste des matériaux)',
      type: 'valeur',
      unite: 'm',
      suggestions: [5, 10, 15, 20, 25],
      nombre: true,
    },
    { cle: 'ecrireLongueur', nom: 'Écrire la longueur sur le schéma', type: 'oui-non' },
  ],
  optionsSymbole: (p) => ({ pose: p.pose, conduit: p.conduit === true, longueur: 14, nbConducteurs: 0, inscription: '' }),
  etiquette: (p) => {
    // « XVB Cca 3G2,5 » : G = avec conducteur de protection, x = sans ; « VOB 2x4 + PE 4 » :
    // conducteur de protection séparé.
    const composition = [...morceau(p, 'nbConducteurs'), { texte: p.terre === false ? 'x' : 'G', cle: 'terre' }, ...morceau(p, 'section')];
    const parties = [
      morceau(p, 'typeCable'),
      morceau(p, 'classeFeu'),
      rempli(p.nbConducteurs) || rempli(p.section) ? composition : [],
      morceau(p, 'peSepare', '+ PE '),
      p.ecrireLongueur === true && Number(String(p.longueur).replace(',', '.')) > 0 ? morceau(p, 'longueur', '- ', ' m') : [],
    ].filter((m) => m.length);
    return [parties.flatMap((m, i) => (i ? [{ texte: ' ' }, ...m] : m))];
  },
  elementTrik: 'Leiding',
};

const tableau: TypeElement = {
  id: 'tableau',
  nom: 'Tableau de répartition',
  symbole: 'tableau',
  places: ['colonne'],
  proprietesParDefaut: { marque: '', coffretSepare: false, nomCoffret: '', goulotte: '' },
  champs: [
    { cle: 'marque', nom: 'Marque du tableau (préfixe des lettres de circuit)', type: 'valeur', suggestions: ['', 'A', 'B', '1/', '2/'] },
    // Coffret à part : son propre onglet au-dessus du schéma (voir modele/coffrets.ts).
    { cle: 'coffretSepare', nom: 'Coffret à part (son propre onglet)', type: 'oui-non' },
    {
      cle: 'nomCoffret',
      nom: 'Nom du coffret',
      type: 'texte',
      suggestions: ['garage', 'grenier', 'cave', 'annexe', 'atelier', 'abri de jardin', 'étage', 'appartement'],
      visible: (p) => p.coffretSepare === true,
    },
    // Goulotte du coffret, du sol au plafond (sa demande du 20/12/2026) : sert seulement au métré.
    {
      cle: 'goulotte',
      nom: 'Goulotte du coffret (matériel)',
      type: 'choix',
      choix: [
        { valeur: '', nom: 'Pas encore dit' },
        { valeur: 'normale', nom: 'Normale (environ 60 mm de profondeur)' },
        { valeur: 'profonde', nom: 'Profonde (environ 100 mm de profondeur)' },
        { valeur: 'sans', nom: 'Pas de goulotte' },
      ],
    },
  ],
  optionsSymbole: (p) => ({ nom: p.marque ?? '' }),
  tableau: true,
  elementTrik: 'Verdeelbord',
};

const terre: TypeElement = {
  id: 'terre',
  nom: 'Prise de terre',
  symbole: 'terre',
  places: ['terre'],
  proprietesParDefaut: { resistance: '' },
  champs: [{ cle: 'resistance', nom: 'Résistance de dispersion', type: 'valeur', unite: 'Ω', suggestions: ['< 30', '< 100'] }],
  optionsSymbole: () => ({}),
  etiquette: (p) => (p.resistance ? [[{ texte: v(p.resistance), cle: 'resistance' }, { texte: ' Ω' }]] : []),
  elementTrik: 'Aarding',
};

const barretteTerre: TypeElement = {
  id: 'barrette-terre',
  nom: 'Barrette de terre (sectionneur de terre)',
  symbole: 'sectionneur-terre',
  places: ['terre'],
  proprietesParDefaut: {},
  champs: [],
  optionsSymbole: () => ({}),
  elementTrik: 'Aardingsstrip',
};

/**
 * Couteau de terre (sectionneur de terre) posé hors du coffret, sur le plan seulement (sa demande du
 * 14/12/2026 : souvent sous le coffret, parfois 10 ou 15 m plus loin). Le conducteur de terre va du
 * dernier piquet au couteau puis du couteau au coffret, les liaisons équipotentielles partent du
 * couteau. Le sectionneur lui-même est compté par la barrette de terre du schéma.
 */
const couteauTerre: TypeElement = {
  id: 'couteau-terre',
  nom: 'Couteau de terre (sectionneur de terre)',
  symbole: 'sectionneur-terre',
  places: ['terre'],
  proprietesParDefaut: {},
  champs: [],
  optionsSymbole: () => ({}),
};

// liste-a-traduire (affichée avec t())
const ELEMENTS_EQUIPOTENTIELS: Record<string, string> = { eau: 'Eau', gaz: 'Gaz', chauffage: 'Chauffage' };

/** Nom de l'élément relié d'une liaison équipotentielle (« Eau », « Escalier »…), dans la langue choisie. */
export function nomLiaisonEquipotentielle(p: Record<string, unknown>): string {
  return p.element === 'autre' ? String(p.autre ?? '').trim() || t('Autre') : t(ELEMENTS_EQUIPOTENTIELS[String(p.element)] ?? 'Eau');
}

/**
 * Liaison équipotentielle principale (RGIE Livre 1, 4.2.3.2 : eau, gaz, chauffage central, structure
 * métallique…), posée sur le plan seulement : son fil vert-jaune part du sectionneur de terre (métré).
 */
const liaisonEquipotentielle: TypeElement = {
  id: 'liaison-equipotentielle',
  nom: 'Liaison équipotentielle',
  symbole: 'liaison-equipotentielle',
  places: ['terre'],
  proprietesParDefaut: { element: 'eau', autre: '' },
  champs: [
    {
      cle: 'element',
      nom: 'Élément relié',
      type: 'choix',
      choix: [
        { valeur: 'eau', nom: 'Eau' },
        { valeur: 'gaz', nom: 'Gaz' },
        { valeur: 'chauffage', nom: 'Chauffage' },
        { valeur: 'autre', nom: 'Autre (structure métallique, escalier…)' },
      ],
    },
    {
      cle: 'autre',
      nom: 'Nom de l’élément',
      type: 'texte',
      suggestions: ['Structure', 'Escalier', 'Armature', 'Citerne'],
      visible: (p) => p.element === 'autre',
    },
  ],
  // Le nom (eau, gaz…) est écrit sur le plan comme un repère : nomLiaisonEquipotentielle.
  optionsSymbole: () => ({}),
};

/** Caractéristiques d'un jeu de barres ou d'un bornier (ex. Legrand 400409 : 4P, 125 A, 15 connexions, 8M, à vis). */
const champsRepartiteur: ChampElement[] = [
  { cle: 'poles', nom: 'Nombre de pôles', type: 'valeur', suggestions: [2, 3, 4], nombre: true },
  { cle: 'calibre', nom: 'Courant nominal', type: 'valeur', unite: 'A', suggestions: [40, 63, 80, 100, 125, 160], nombre: true },
  { cle: 'connexions', nom: 'Nombre de connexions', type: 'valeur', suggestions: [4, 7, 11, 13, 15, 22], nombre: true },
  { cle: 'modules', nom: 'Largeur (modules)', type: 'valeur', unite: 'M', suggestions: ['', 4, 6, 8, 12], nombre: true },
  {
    cle: 'raccordement',
    nom: 'Raccordement',
    type: 'choix',
    choix: [
      { valeur: 'vis', nom: 'À vis' },
      { valeur: 'sans-vis', nom: 'Sans vis (à pousser)' },
      { valeur: '', nom: 'Non précisé' },
    ],
  },
  { cle: 'reference', nom: 'Marque et référence', type: 'texte', suggestions: ['Legrand 400409'] },
];

function etiquetteRepartiteur(nom: string, p: Proprietes): Morceau[][] {
  const details = [
    morceau(p, 'connexions', '', ' connexions'),
    morceau(p, 'modules', '', 'M'),
    p.raccordement === 'vis'
      ? [{ texte: 'à vis', cle: 'raccordement' }]
      : p.raccordement === 'sans-vis'
        ? [{ texte: 'sans vis', cle: 'raccordement' }]
        : [],
    morceau(p, 'reference'),
  ].filter((m) => m.length);
  return [
    [{ texte: nom }, ...(polesCalibre(p, false).length ? [{ texte: ' ' }] : []), ...polesCalibre(p, false)],
    ...(details.length ? [details.flatMap((m, i) => (i ? [{ texte: ' - ' }, ...m] : m))] : []),
  ];
}

/**
 * Jeu de barres dans le coffret, avec ses caractéristiques (demande de l'utilisateur du 3/11/2026).
 * Le RGIE n'a pas de symbole de jeu de barres : sur le schéma, son trait de répartition est entouré
 * d'un cadre en pointillés noirs et chaque départ part de son propre endroit du trait.
 */
const jeuDeBarres: TypeElement = {
  id: 'jeu-de-barres',
  nom: 'Jeu de barres',
  symbole: 'jeu-de-barres',
  places: ['colonne', 'ligne'],
  proprietesParDefaut: { poles: 4, calibre: 125, connexions: 15, modules: '', raccordement: 'vis', reference: '' },
  champs: champsRepartiteur,
  optionsSymbole: () => ({}),
  etiquette: (p) => etiquetteRepartiteur(t('Jeu de barres'), p),
};

/**
 * Bornier : le petit rond (borne de la norme CEI 60617) sur la ligne, par exemple pour reprendre
 * un seul câble ; ses départs partent du trait qui suit. Distinct du jeu de barres (demande de
 * l'utilisateur du 3/11/2026 : « le bornier reste bornier, le jeu de barres, c'est jeu de barres »).
 * Rien de réglé d'office : l'électricien écrit ce qu'il a posé.
 */
const bornier: TypeElement = {
  id: 'bornier',
  nom: 'Bornier',
  symbole: 'borne',
  places: ['colonne', 'ligne'],
  proprietesParDefaut: { poles: '', calibre: '', connexions: '', modules: '', raccordement: '', reference: '' },
  champs: champsRepartiteur,
  optionsSymbole: () => ({ pleine: false }),
  etiquette: (p) => etiquetteRepartiteur(t('Bornier'), p),
};

// ----- Éléments repris directement des symboles -----

interface Reglages {
  prereglages?: TypeElement['prereglages'];
  id?: string;
  nom?: string;
  places?: readonly Place[];
  defauts?: Proprietes;
  elementTrik?: string;
}

/** Élément dont les propriétés sont celles de son symbole (prise, lampe, appareil…). */
function depuisSymbole(symbole: string, r: Reglages = {}): TypeElement {
  const s = trouverSymbole(symbole);
  if (!s) throw new Error(`Symbole inconnu : ${symbole}`);
  return {
    id: r.id ?? s.id,
    nom: r.nom ?? s.nom,
    symbole,
    places: r.places ?? ['ligne'],
    proprietesParDefaut: { ...s.optionsParDefaut, ...r.defauts },
    champs: s.champs as readonly ChampElement[],
    optionsSymbole: (p) => p,
    prereglages: r.prereglages,
    elementTrik: r.elementTrik ?? s.elementTrik,
  };
}

/**
 * Choix pour le matériel (demande de l'auteur du 15/12/2026, points 1, 12, 13) : type de boîte
 * d'encastrement et sens de la plaque de finition, au clic droit sur une prise ou une commande. Vides
 * d'office : ce sont alors les réglages du matériel du dossier qui comptent. Rien ne change au dessin.
 */
const pasHermetique = (p: Proprietes) => p.semiEtanche !== true && p.dansTableau !== true;
const CHAMP_BOITE: ChampElement = {
  cle: 'boite',
  nom: 'Boîte d’encastrement (matériel)',
  type: 'choix',
  choix: [
    { valeur: '', nom: 'D’office (réglage du matériel)' },
    { valeur: 'normale', nom: 'Normale (40 mm)' },
    { valeur: 'moyenne', nom: 'Moyenne (50 mm)' },
    { valeur: 'profonde', nom: 'Profonde (60 à 65 mm)' },
    { valeur: 'petite', nom: 'Petite (30 mm)' },
    { valeur: 'creuse', nom: 'Cloison creuse (type Gyproc)' },
  ],
  visible: pasHermetique,
};
const CHAMP_PLAQUE: ChampElement = {
  cle: 'plaque',
  nom: 'Plaque ou boîtier à plusieurs postes (matériel)',
  type: 'choix',
  choix: [
    { valeur: '', nom: 'D’office (réglage du matériel)' },
    { valeur: 'horizontale', nom: 'Horizontale' },
    { valeur: 'verticale', nom: 'Verticale' },
    { valeur: 'a-part', nom: 'À part, pas avec ses voisins' },
  ],
  visible: (p) => p.dansTableau !== true,
};
/**
 * Entrées du boîtier apparent ou hermétique (sa demande du 20/12/2026) : comptées d'office d'après les câbles
 * qui arrivent et repartent, à corriger ici ; quatre au plus, six pour une boîte de dérivation. Sert
 * seulement au métré.
 */
const champEntrees = (max: number): ChampElement => ({
  cle: 'entrees',
  nom: 'Entrées du boîtier apparent (matériel)',
  type: 'choix',
  choix: [
    { valeur: '', nom: 'D’office (d’après les câbles)' },
    { valeur: '1', nom: '1 entrée' },
    { valeur: '2', nom: '2 entrées' },
    { valeur: '3', nom: '3 entrées ¦ boîtier' },
    { valeur: '4', nom: '4 entrées' },
    { valeur: '5', nom: '5 entrées ¦ boîtier' },
    { valeur: '6', nom: '6 entrées' },
  ].slice(0, max + 1),
  visible: (p) => p.dansTableau !== true,
});
/** Plusieurs points ensemble sans assez d'entrées : comment poser les boîtiers (sa demande du 20/12/2026). */
const CHAMP_DISPOSITION: ChampElement = {
  cle: 'disposition',
  nom: 'Disposition des boîtiers apparents (matériel)',
  type: 'choix',
  choix: [
    { valeur: '', nom: 'D’office (d’après les entrées)' },
    { valeur: 'dos-a-dos', nom: 'Boîtiers simples dos à dos, 2 entrées en haut et 2 en bas' },
    { valeur: 'separes', nom: 'Boîtiers simples séparés' },
    { valeur: 'ensemble', nom: 'Un seul boîtier' },
  ],
  visible: (p) => p.dansTableau !== true,
};
function avecDisposition(base: TypeElement): TypeElement {
  return { ...base, proprietesParDefaut: { ...base.proprietesParDefaut, disposition: '' }, champs: [...base.champs, CHAMP_DISPOSITION] };
}
function avecEntrees(base: TypeElement, max = 4): TypeElement {
  return { ...base, proprietesParDefaut: { ...base.proprietesParDefaut, entrees: '' }, champs: [...base.champs, champEntrees(max)] };
}
function avecChoixMateriel(base: TypeElement, plaque = true): TypeElement {
  const champs = plaque ? [CHAMP_BOITE, CHAMP_PLAQUE] : [CHAMP_BOITE];
  return {
    ...base,
    proprietesParDefaut: { ...base.proprietesParDefaut, boite: '', ...(plaque ? { plaque: '' } : {}) },
    champs: [...base.champs, ...champs],
  };
}

/**
 * Liaison d'une centrale avec la plus proche du même système (demande de l'auteur du 16/12/2026) :
 * demandée à la pose de la deuxième, changeable ensuite ; sert seulement au métré. Vide : pas encore dit.
 */
function avecLiaisonCentrale(base: TypeElement): TypeElement {
  const champ: ChampElement = {
    cle: 'liaison',
    nom: 'Liaison avec l’autre centrale',
    type: 'choix',
    choix: [
      { valeur: '', nom: 'À préciser' },
      { valeur: 'aucune', nom: 'Aucune' },
      { valeur: 'alarme', nom: 'Câble alarme' },
      { valeur: 'utp', nom: 'Câble UTP' },
      { valeur: 'alarme-utp', nom: 'Câble alarme et câble UTP' },
    ],
    visible: (p) => p.systeme !== 'video',
  };
  return { ...base, proprietesParDefaut: { ...base.proprietesParDefaut, liaison: '' }, champs: [...base.champs, champ] };
}

/**
 * Contacteur et télérupteur : ampérage et tension de bobine, reportés au matériel (point 5 du
 * 15/12/2026) et écrits à côté du dessin (« 25 A - bobine 230 V », sa demande du 16/12). Vides
 * d'office (rien d'inventé) : rien d'écrit tant qu'ils ne sont pas remplis.
 */
const relais: TypeElement = (() => {
  const base = depuisSymbole('relais', { places: ['colonne', 'ligne'] });
  const puissance = (p: Proprietes) => p.type === 'contacteur' || p.type === 'telerupteur';
  return {
    ...base,
    proprietesParDefaut: { ...base.proprietesParDefaut, calibre: '', bobine: '' },
    etiquette: (p) => {
      if (!puissance(p)) return [];
      // Contact seul : pas de bobine ; bobine seule : pas d'ampères (dessins séparés du relais).
      const amperes = p.partie === 'bobine' ? [] : morceau(p, 'calibre', '', ' A');
      const bobine =
        p.partie !== 'contact' && rempli(p.bobine) && String(p.bobine).trim()
          ? [{ texte: t('bobine {v}', { v: v(p.bobine) }), cle: 'bobine' }]
          : [];
      return [[...amperes, ...(amperes.length && bobine.length ? [{ texte: ' - ' }] : []), ...bobine]];
    },
    champs: [
      ...base.champs,
      {
        cle: 'calibre',
        nom: 'Courant assigné',
        type: 'valeur',
        unite: 'A',
        suggestions: [16, 20, 25, 32, 40, 63],
        nombre: true,
        visible: puissance,
      },
      {
        cle: 'bobine',
        nom: 'Tension de la bobine',
        type: 'choix',
        choix: [
          { valeur: '', nom: 'Non précisée' },
          { valeur: '12 V', nom: '12 V' },
          { valeur: '24 V', nom: '24 V' },
          { valeur: '230 V', nom: '230 V' },
        ],
        visible: puissance,
      },
    ],
  };
})();

/** Onduleur : en plus du dessin, son réglage côté réseau (courant AC maximal), lu par la vérification. */
const onduleur: TypeElement = (() => {
  const base = depuisSymbole('onduleur', { places: ['colonne', 'ligne'] });
  return {
    ...base,
    proprietesParDefaut: { ...base.proprietesParDefaut, courantAc: '' },
    champs: [
      ...base.champs,
      {
        cle: 'courantAc',
        nom: 'Courant AC maximal (réglage de l’onduleur)',
        type: 'valeur',
        unite: 'A',
        suggestions: [10, 13, 16, 20, 25, 32],
        nombre: true,
      },
    ],
    etiquette: (p) => (rempli(p.courantAc) ? [[{ texte: 'AC max ' }, { texte: v(p.courantAc), cle: 'courantAc' }, { texte: ' A' }]] : []),
  };
})();

/** Compteur : ses caractéristiques (modèle, numéro, classe…) s'écrivent à côté, ligne par ligne, comme celles d'un onduleur. */
const compteur: TypeElement = (() => {
  const base = depuisSymbole('compteur', { places: ['colonne', 'ligne'] });
  return {
    ...base,
    proprietesParDefaut: { ...base.proprietesParDefaut, inscription: '' },
    champs: [
      ...base.champs,
      {
        cle: 'inscription',
        nom: 'Caractéristiques (modèle, numéro, classe…)',
        type: 'texte',
        suggestions: ['Compteur vert (production PV)\nMarque et modèle\nN°\n230 V, 32 A, classe B, MID'],
        lignes: true,
      },
    ],
    etiquette: (p) =>
      String(p.inscription ?? '')
        .split('\n')
        .filter((l) => l.trim())
        .map((l) => [{ texte: l.trim() }]),
  };
})();

export const ELEMENTS: readonly TypeElement[] = [
  disjoncteur,
  differentiel,
  fusible,
  cable,
  tableau,
  terre,
  barretteTerre,
  couteauTerre,
  liaisonEquipotentielle,
  jeuDeBarres,
  bornier,
  compteur,
  depuisSymbole('contact', { places: ['colonne', 'ligne'] }),
  depuisSymbole('sectionneur-fusible', { places: ['colonne', 'ligne'] }),
  depuisSymbole('interrupteur-rotatif', { places: ['colonne', 'ligne'] }),
  depuisSymbole('protection', { places: ['colonne', 'ligne'] }),
  depuisSymbole('transformateur', { places: ['colonne', 'ligne'] }),
  relais,
  depuisSymbole('parafoudre'),
  depuisSymbole('coffret-branchement', { places: ['colonne', 'ligne'] }),
  depuisSymbole('courant', { places: ['colonne', 'ligne'] }),
  // Prises
  avecDisposition(
    avecEntrees(
      avecChoixMateriel(
        depuisSymbole('prise', {
          defauts: { terre: true, enfant: true },
          prereglages: [
            { nom: 'Avec terre et protection enfant', proprietes: { terre: true, enfant: true, transformateur: false } },
            { nom: 'Avec terre, sans protection enfant', proprietes: { terre: true, enfant: false, transformateur: false } },
            { nom: 'Sans terre, avec protection enfant', proprietes: { terre: false, enfant: true, transformateur: false } },
            { nom: 'Sans terre ni protection enfant', proprietes: { terre: false, enfant: false, transformateur: false } },
            { nom: 'Pour rasoir (transformateur)', proprietes: { terre: false, enfant: false, transformateur: true } },
          ],
        }),
      ),
    ),
  ),
  avecChoixMateriel(depuisSymbole('prise-data')),
  // Commande et éclairage
  avecDisposition(avecEntrees(avecChoixMateriel(depuisSymbole('interrupteur')))),
  avecDisposition(avecEntrees(avecChoixMateriel(depuisSymbole('bouton-poussoir')))),
  depuisSymbole('detecteur-mouvement'),
  depuisSymbole('point-lumineux'),
  depuisSymbole('ballast'),
  // Appareils
  depuisSymbole('appareil'),
  depuisSymbole('chauffage'),
  depuisSymbole('chauffe-eau'),
  depuisSymbole('moteur'),
  depuisSymbole('borne-recharge'),
  depuisSymbole('pompe'),
  depuisSymbole('vanne'),
  depuisSymbole('chaudiere'),
  avecEntrees(depuisSymbole('boite', { defauts: { derivation: true } }), 6),
  depuisSymbole('petit-appareil'),
  depuisSymbole('texte-libre', { places: ['colonne', 'ligne'] }),
  depuisSymbole('borne'),
  // Sonnerie, parlophone, accès
  depuisSymbole('source-sonore'),
  depuisSymbole('horloge'),
  depuisSymbole('gache'),
  depuisSymbole('serrure'),
  depuisSymbole('parlophone'),
  depuisSymbole('haut-parleur'),
  depuisSymbole('microphone'),
  // Alarme et incendie
  depuisSymbole('detecteur-incendie'),
  depuisSymbole('contact-securite'),
  depuisSymbole('detecteur-vibrations'),
  depuisSymbole('camera'),
  // Centrales : sur le plan seulement (16/12/2026), comme les liaisons équipotentielles.
  avecLiaisonCentrale(depuisSymbole('centrale', { places: [] })),
  depuisSymbole('codeur', { places: [] }),
  depuisSymbole('detecteur-intrusion', { places: [] }),
  // Domotique
  depuisSymbole('unite-commande'),
  depuisSymbole('module'),
  depuisSymbole('ecran-tactile'),
  // Sources
  // En colonne d'abord : l'onduleur est un boîtier au sommet de la colonne, panneaux et batterie
  // montent au-dessus (dessin debout) ; ils restent possibles sur une ligne.
  depuisSymbole('panneau-solaire', { places: ['colonne', 'ligne'] }),
  onduleur,
  depuisSymbole('batterie', { places: ['colonne', 'ligne'] }),
];

const PAR_ID = new Map(ELEMENTS.map((e) => [e.id, e]));

export function typeElement(id: string): TypeElement | undefined {
  return PAR_ID.get(id);
}

/** Propriétés complètes d'un nœud : celles du nœud, complétées par les valeurs par défaut. */
export function proprietesCompletes(type: TypeElement, proprietes: Proprietes): Proprietes {
  return proprietesValides(type, { ...type.proprietesParDefaut, ...proprietes });
}

/**
 * Chaque option dans la forme que le panneau des propriétés lui donne (essai en masse du 2/11/2026) :
 * un fichier abîmé, ancien ou importé peut porter un nombre à la place d'un texte, un texte à la
 * place d'une liste, ou « 1000000 prises » (dessin sans fin). Le panneau ne produit jamais ces
 * valeurs ; elles sont ramenées à une valeur sûre au lieu de faire planter le dessin.
 */
export function proprietesValides(type: TypeElement, proprietes: Proprietes): Proprietes {
  const p = { ...proprietes };
  const defaut = (cle: string) => type.proprietesParDefaut[cle];
  for (const c of type.champs) {
    if (!(c.cle in p)) continue;
    const v = p[c.cle];
    switch (c.type) {
      case 'nombre':
        if (typeof v === 'number' && Number.isFinite(v)) p[c.cle] = Math.min(c.max, Math.max(c.min, v));
        else if (v !== undefined) p[c.cle] = defaut(c.cle);
        break;
      case 'texte':
        // Un objet (fichier abîmé) s'écrivait « [object Object] » sur le schéma, la légende, la
        // liste des circuits et le plan (essai des fichiers abîmés du 9/11/2026).
        if (typeof v !== 'string')
          p[c.cle] =
            v === null || v === undefined || typeof v === 'boolean' || (typeof v === 'object' && !Array.isArray(v))
              ? ''
              : Array.isArray(v)
                ? v
                    .map((x) => (typeof x === 'string' || typeof x === 'number' ? String(x) : ''))
                    .filter(Boolean)
                    .join(', ')
                : String(v);
        break;
      case 'valeur':
        if (typeof v === 'number' && !Number.isFinite(v)) p[c.cle] = defaut(c.cle) ?? '';
        else if (typeof v === 'number' && !c.nombre) p[c.cle] = String(v);
        else if (typeof v !== 'number' && typeof v !== 'string') p[c.cle] = defaut(c.cle) ?? '';
        break;
      case 'liste-textes':
        if (typeof v === 'string')
          p[c.cle] = v
            .split(',')
            .map((x) => x.trim())
            .filter(Boolean);
        else if (!Array.isArray(v)) p[c.cle] = defaut(c.cle) ?? [];
        else if (v.some((x) => typeof x !== 'string')) p[c.cle] = v.map((x) => (x === null || x === undefined ? '' : String(x)));
        break;
      case 'plusieurs':
        if (!Array.isArray(v)) p[c.cle] = c.choix.some((x) => x.valeur === v) ? [v] : (defaut(c.cle) ?? []);
        break;
      case 'oui-non':
        if (typeof v !== 'boolean') p[c.cle] = v === 'true' || v === 1;
        break;
      case 'choix':
        // Valeur hors de la liste (« 1000000000 phases ») : celle par défaut. Un nombre écrit en
        // texte (« 3 ») est rendu à la valeur de la liste.
        if (!c.choix.some((x) => x.valeur === v)) {
          const proche = c.choix.find((x) => String(x.valeur) === String(v));
          p[c.cle] = proche ? proche.valeur : defaut(c.cle);
        }
        break;
    }
  }
  return p;
}

/** Le nœud démarre-t-il un circuit (et reçoit-il une lettre) ? */
export function estProtection(type: TypeElement | undefined, proprietes: Proprietes): boolean {
  return !!type?.protection?.(proprietesCompletes(type, proprietes));
}

/** Ce qui consomme de l'énergie au bout d'un circuit. */
export const CONSOMMATEURS: ReadonlySet<string> = new Set([
  'prise',
  'point-lumineux',
  'appareil',
  'chauffage',
  'chauffe-eau',
  'moteur',
  'borne-recharge',
  'pompe',
  'chaudiere',
  'petit-appareil',
]);

/**
 * Prise qui sert à brancher l'appareil dessiné juste après elle (cordon et fiche, dessiné en trait
 * ondulé) : la prise et l'appareil ne font qu'un seul point d'utilisation (RGIE 5.2.1.2 : un circuit
 * dédié peut se terminer par une prise).
 */
/**
 * Boîte (de dérivation ou de raccordement) suivie d'un seul appareil, par exemple une cuisinière :
 * sur le schéma, le fil vers l'appareil est dessiné ondulé comme après une prise (demande de
 * l'utilisateur du 23/10/2026 : le trait droit ne lui plaisait pas). Seul le dessin change.
 */
export function estBoiteDAppareil(n: Noeud): boolean {
  return estPriseDAppareil({ ...n, type: n.type === 'boite' ? 'prise' : n.type + '-pas-une-boite' });
}

export function estPriseDAppareil(n: Noeud): boolean {
  const suivant = n.enfants[0];
  // Une lampe après une prise est un point de la ligne, pas un appareil branché sur la prise
  // (Trikker : prise → TL à interrupteur incorporé, dessinée à tort avec un cordon ondulé).
  return (
    n.type === 'prise' &&
    n.enfants.length === 1 &&
    !!suivant &&
    suivant.type !== 'prise' &&
    suivant.type !== 'point-lumineux' &&
    CONSOMMATEURS.has(suivant.type)
  );
}
