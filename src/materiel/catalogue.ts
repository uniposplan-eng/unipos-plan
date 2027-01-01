// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Catalogue du petit matériel (demande de l'auteur du 11/12/2026) : ce que le dessin ne dit pas, mais
// qu'un électricien utilise souvent. Jamais ajouté d'office : on coche ce qu'on veut dans l'onglet
// Matériel, puis on écrit le modèle et la quantité. Noms génériques, sans marque (chacun a ses
// fournisseurs). Les plus utilisés en tête de chaque groupe. Idées tirées des catalogues de grossistes
// belges, néerlandais et allemands et de sa propre liste de chantier ; aucun nom de produit recopié.

import type { CategorieMetre, UniteMetre } from './metre';

export interface ArticleCatalogue {
  /** Clé fixe, la même dans toutes les langues (gardée dans le dossier). */
  cle: string;
  /** Nom en français (traduit à l'affichage). */
  nom: string;
  unite: UniteMetre;
  /** Autre nom courant (souvent une marque) : trouvé par la recherche, jamais affiché. */
  aussi?: string;
}

export interface GroupeCatalogue {
  titre: string;
  /** Catégorie de la liste du matériel où vont les articles cochés. */
  categorie: CategorieMetre;
  articles: readonly ArticleCatalogue[];
}

// liste-a-traduire (affichée avec t())
export const CATALOGUE: readonly GroupeCatalogue[] = [
  {
    titre: 'Tubes et gaines',
    categorie: 'tubes',
    articles: [
      { cle: 'attache-tube', nom: 'Attache pour tube PVC', unite: 'piece' },
      { cle: 'attache-u', nom: 'Attache métallique en U (tube au sol)', unite: 'piece' },
      { cle: 'gaine-flexible', nom: 'Gaine flexible', unite: 'm' },
      { cle: 'gaine-precablee', nom: 'Gaine flexible précâblée', unite: 'm' },
      { cle: 'tube-rigide', nom: 'Tube rigide PVC', unite: 'm' },
      { cle: 'manchon-tube', nom: 'Manchon pour tube', unite: 'piece' },
      { cle: 'coude-tube', nom: 'Coude pour tube', unite: 'piece' },
      { cle: 'embout-tube', nom: 'Embout de tube', unite: 'piece' },
      { cle: 'collier-clip', nom: 'Collier à clipser pour tube', unite: 'piece' },
      { cle: 'entree-lisse', nom: 'Entrée lisse', unite: 'piece' },
      { cle: 'presse-etoupe', nom: 'Presse-étoupe', unite: 'piece' },
      { cle: 'contre-ecrou', nom: 'Contre-écrou', unite: 'piece' },
      { cle: 'gaine-enterree', nom: 'Gaine pour pose enterrée', unite: 'm' },
      { cle: 'tire-fil', nom: 'Aiguille tire-fil', unite: 'piece' },
    ],
  },
  {
    titre: 'Goulottes et chemins de câbles',
    categorie: 'goulottes',
    articles: [
      { cle: 'goulotte', nom: 'Goulotte', unite: 'm' },
      { cle: 'goulotte-dlp', nom: 'Goulotte DLP', unite: 'm' },
      { cle: 'goulotte-coffret', nom: 'Goulotte de coffret', unite: 'm' },
      { cle: 'moulure', nom: 'Moulure (petite goulotte)', unite: 'm' },
      { cle: 'double-face', nom: 'Double face pour goulotte', unite: 'piece' },
      { cle: 'angle-plat', nom: 'Angle plat de goulotte', unite: 'piece' },
      { cle: 'angle-interieur', nom: 'Angle intérieur de goulotte', unite: 'piece' },
      { cle: 'angle-exterieur', nom: 'Angle extérieur de goulotte', unite: 'piece' },
      { cle: 'te-goulotte', nom: 'Té de goulotte', unite: 'piece' },
      { cle: 'embout-goulotte', nom: 'Embout de goulotte', unite: 'piece' },
      { cle: 'joint-goulotte', nom: 'Joint de couvercle de goulotte', unite: 'piece' },
      { cle: 'chemin-cables', nom: 'Chemin de câbles', unite: 'm' },
      { cle: 'couvercle-chemin', nom: 'Couvercle de chemin de câbles', unite: 'm' },
      { cle: 'eclisse', nom: 'Éclisse de chemin de câbles', unite: 'piece' },
      { cle: 'console', nom: 'Console murale', unite: 'piece' },
    ],
  },
  {
    titre: 'Fixations et colliers',
    categorie: 'fixations',
    articles: [
      { cle: 'colson', nom: 'Colliers de serrage', unite: 'boite', aussi: 'colson' },
      {
        cle: 'pied-colson',
        nom: 'Embases pour colliers de serrage',
        unite: 'piece',
        aussi: 'pieds de colson', // pas-traduire (cherché, jamais affiché)
      },
      { cle: 'colson-frapper', nom: 'Collier de serrage à frapper', unite: 'piece', aussi: 'colson' },
      { cle: 'colson-visser', nom: 'Collier de serrage à visser', unite: 'piece', aussi: 'colson' },
      { cle: 'attache-clou', nom: 'Attache à clou pour câble', unite: 'boite' },
      { cle: 'cheville-platre', nom: 'Chevilles pour plaque de plâtre (type Gyproc)', unite: 'boite' },
      { cle: 'cheville-frapper', nom: 'Chevilles à frapper', unite: 'boite' },
      { cle: 'cheville-isolation', nom: 'Chevilles pour isolation', unite: 'piece' },
      { cle: 'tige-filetee', nom: 'Tige filetée', unite: 'm' },
      { cle: 'ecrous', nom: 'Écrous', unite: 'boite' },
      { cle: 'rondelles', nom: 'Rondelles', unite: 'boite' },
      { cle: 'manchon-tige', nom: 'Manchon de tige filetée', unite: 'piece' },
      { cle: 'rail-montage', nom: 'Rail de montage perforé', unite: 'm' },
      { cle: 'vis', nom: 'Vis (en plus de celles comptées)', unite: 'boite' },
      { cle: 'cheville-nylon', nom: 'Chevilles nylon (en plus de celles comptées)', unite: 'boite' },
      { cle: 'feuillard', nom: 'Feuillard perforé', unite: 'm' },
      { cle: 'agrafe-plafond', nom: 'Crochet de plafond', unite: 'piece' },
    ],
  },
  {
    titre: 'Connexions et isolation',
    categorie: 'connexions',
    articles: [
      { cle: 'borne-connexion', nom: 'Bornes de connexion, type Wago (en plus de celles comptées)', unite: 'boite' },
      { cle: 'embout-cablage', nom: 'Embouts de câblage', unite: 'boite' },
      { cle: 'domino', nom: 'Barrette de connexion (domino)', unite: 'piece' },
      { cle: 'connecteur-auto', nom: 'Connecteurs autodénudants (fils fins)', unite: 'boite' },
      { cle: 'gaine-thermo', nom: 'Gaine thermorétractable', unite: 'm' },
      { cle: 'ruban-isolant', nom: 'Ruban isolant', unite: 'piece' },
      { cle: 'cosse-oeillet', nom: 'Cosse à œillet', unite: 'piece' },
      { cle: 'manchon-sertir', nom: 'Manchon à sertir', unite: 'piece' },
      { cle: 'reperes', nom: 'Repères de câbles', unite: 'piece' },
      { cle: 'etiquettes', nom: 'Étiquettes', unite: 'piece' },
    ],
  },
  {
    titre: 'Boîtiers et boîtes',
    categorie: 'boitiers',
    articles: [
      { cle: 'boitier-platre', nom: 'Boîtier pour plaque de plâtre (type Gyproc)', unite: 'piece' },
      { cle: 'boitier-profond', nom: 'Boîtier d’encastrement profond', unite: 'piece' },
      { cle: 'boitier-multiple', nom: 'Boîtier double ou triple', unite: 'piece' },
      { cle: 'boite-apparente', nom: 'Boîte de dérivation apparente', unite: 'piece' },
      { cle: 'boite-etanche', nom: 'Boîte étanche', unite: 'piece' },
      { cle: 'boite-sol', nom: 'Boîte de sol', unite: 'piece' },
      { cle: 'boitier-exterieur', nom: 'Boîtier de prise extérieure', unite: 'piece' },
      { cle: 'cache-trou', nom: 'Cache-trou (obturateur)', unite: 'piece' },
      { cle: 'boite-plafond', nom: 'Boîte de plafond pour luminaire', unite: 'piece' },
    ],
  },
  {
    titre: 'Coffret',
    categorie: 'coffret',
    articles: [
      { cle: 'rail-din', nom: 'Rail DIN', unite: 'm' },
      { cle: 'bornier', nom: 'Bornier de répartition', unite: 'piece' },
      { cle: 'borne-rail', nom: 'Bornes sur rail', unite: 'piece' },
      { cle: 'obturateur-modules', nom: 'Obturateurs de modules (en plus de ceux comptés)', unite: 'piece' },
      { cle: 'embout-peigne', nom: 'Embout de barrette de pontage', unite: 'piece' },
      { cle: 'cache-borne', nom: 'Cache-borne', unite: 'piece' },
      { cle: 'etiquettes-coffret', nom: 'Étiquettes de coffret', unite: 'piece' },
    ],
  },
  {
    titre: 'Mise à la terre',
    categorie: 'terre',
    articles: [
      { cle: 'fil-vj', nom: 'Fil vert-jaune (liaisons équipotentielles)', unite: 'm' },
      { cle: 'collier-terre', nom: 'Collier de terre (en plus de ceux comptés)', unite: 'piece' },
      { cle: 'griffe-terre', nom: 'Griffe de terre', unite: 'piece' },
      { cle: 'cuivre-nu', nom: 'Cuivre nu (boucle de terre)', unite: 'm' },
      { cle: 'piquet-terre', nom: 'Piquet de terre (en plus de ceux comptés)', unite: 'piece' },
      { cle: 'borne-equipotentielle', nom: 'Borne de liaison équipotentielle', unite: 'piece' },
    ],
  },
  {
    titre: 'Fils et câbles en plus',
    categorie: 'cables',
    articles: [
      { cle: 'fil-vob', nom: 'Fil VOB', unite: 'm' },
      { cle: 'cable-souple', nom: 'Câble souple', unite: 'm' },
      { cle: 'cable-donnees', nom: 'Câble de données (réseau)', unite: 'm' },
      { cle: 'cable-coaxial', nom: 'Câble coaxial (télévision)', unite: 'm' },
      { cle: 'cable-alarme', nom: 'Câble d’alarme', unite: 'm' },
      { cle: 'cable-hautparleur', nom: 'Câble de haut-parleur', unite: 'm' },
      { cle: 'cable-sonnette', nom: 'Câble de sonnette', unite: 'm' },
    ],
  },
  {
    titre: 'Chantier',
    categorie: 'divers',
    articles: [
      { cle: 'mousse', nom: 'Mousse expansive', unite: 'piece' },
      { cle: 'silicone', nom: 'Mastic silicone', unite: 'piece' },
      { cle: 'colle-pvc', nom: 'Colle PVC', unite: 'piece' },
      { cle: 'mortier-chimique', nom: 'Mortier de scellement chimique', unite: 'piece' },
      { cle: 'manchon-etancheite', nom: 'Manchon d’étanchéité à l’air (traversée)', unite: 'piece' },
      { cle: 'mastic-coupe-feu', nom: 'Mastic coupe-feu', unite: 'piece' },
    ],
  },
];

/** Article du catalogue par sa clé. */
export const ARTICLES_CATALOGUE: ReadonlyMap<string, ArticleCatalogue & { categorie: CategorieMetre; groupe: string }> = new Map(
  CATALOGUE.flatMap((g) => g.articles.map((a) => [a.cle, { ...a, categorie: g.categorie, groupe: g.titre }] as const)),
);

/**
 * Tailles à choisir sous un article coché (ses demandes du 20/12/2026 : « un angle plat, oui, mais pour quelle
 * goulotte ? », puis tiges filetées, écrous, rondelles et tout le petit matériel). Tailles courantes, d'après
 * Legrand, OBO et sa liste de chantier ; « Autre, à écrire » reste toujours possible. Des mesures seules,
 * les mêmes dans toutes les langues : rien à traduire.
 */
const avec = (unite: string, ...x: string[]) => x.map((v) => `${v} ${unite}`);
const diametres = (...x: number[]) => x.map((d) => `Ø ${d} mm`); // pas-traduire (mesure)
const TUBES = diametres(16, 20, 25, 32, 40, 50);
const METRIQUES = ['M16', 'M20', 'M25', 'M32', 'M40', 'M50', 'M63'];
const SECTIONS = avec('mm²', '1,5', '2,5', '4', '6', '10', '16', '25', '35');
const MOULURES = avec('mm', '20 × 12,5', '32 × 12,5', '32 × 16', '32 × 20', '40 × 12,5', '40 × 16', '60 × 20', '75 × 20');
const GRANDES = avec('mm', '40 × 40', '60 × 60', '60 × 110', '60 × 130', '105 × 50', '150 × 50');
const COFFRET = avec('mm', '60 × 230', '100 × 230');
const GOULOTTES = [...MOULURES, ...GRANDES, ...COFFRET];
const LARGEURS = avec('mm', '100', '150', '200', '300', '400');
const BOITES = avec('mm', '80 × 80', '90 × 90', '100 × 100', '110 × 110', '150 × 110', '190 × 140');
const VISSERIE = ['M4', 'M5', 'M6', 'M8', 'M10', 'M12'];

export const TAILLES: Readonly<Record<string, readonly string[]>> = {
  'attache-tube': TUBES,
  'attache-u': TUBES,
  'gaine-flexible': TUBES,
  'gaine-precablee': ['3G1,5', '3G2,5', '5G1,5', '5G2,5', '6G1,5', '6G2,5', '7G1,5', '7G2,5', '9G1,5'],
  'tube-rigide': TUBES,
  'manchon-tube': TUBES,
  'coude-tube': TUBES,
  'embout-tube': TUBES,
  'collier-clip': TUBES,
  'entree-lisse': METRIQUES,
  'presse-etoupe': METRIQUES,
  'contre-ecrou': METRIQUES,
  'gaine-enterree': diametres(40, 50, 63, 75, 90, 110, 160),
  'tire-fil': avec('m', '10', '15', '20', '25', '30'),
  goulotte: GOULOTTES,
  'goulotte-dlp': [...MOULURES, ...GRANDES],
  'goulotte-coffret': COFFRET,
  moulure: MOULURES,
  'double-face': avec('mm', '12', '19', '25'),
  'angle-plat': GOULOTTES,
  'angle-interieur': GOULOTTES,
  'angle-exterieur': GOULOTTES,
  'te-goulotte': GOULOTTES,
  'embout-goulotte': GOULOTTES,
  'joint-goulotte': GOULOTTES,
  'chemin-cables': LARGEURS,
  'couvercle-chemin': LARGEURS,
  eclisse: LARGEURS,
  console: LARGEURS,
  colson: avec('mm', '2,5 × 100', '2,6 × 200', '3,6 × 140', '3,6 × 200', '4,8 × 200', '4,8 × 290', '4,8 × 370', '7,8 × 365'),
  'pied-colson': avec('mm', '19 × 19', '28 × 28'),
  'colson-frapper': diametres(6, 8),
  'colson-visser': ['M6', 'M8'],
  'attache-clou': avec('mm', '3-5', '5-7', '7-10', '10-14', '14-20'),
  'cheville-platre': ['M4', 'M5', 'M6', 'M8'],
  'cheville-frapper': avec('mm', '5 × 30', '5 × 40', '5 × 50', '6 × 40', '6 × 60', '6 × 80', '8 × 60', '8 × 80', '8 × 100', '8 × 120'),
  'cheville-isolation': avec('mm', '50', '90'),
  'tige-filetee': ['M6', 'M8', 'M10', 'M12'],
  ecrous: VISSERIE,
  rondelles: VISSERIE,
  feuillard: avec('mm', '12', '17', '26'),
  'agrafe-plafond': ['M4', 'M5', 'M6'],
  'embout-cablage': avec('mm²', '0,5', '0,75', '1', '1,5', '2,5', '4', '6', '10', '16', '25', '35', '2 × 6', '2 × 10', '2 × 16'),
  domino: avec('mm²', '2,5', '4', '6', '10', '16', '25'),
  'gaine-thermo': diametres(3, 6, 9, 12, 19, 25, 40),
  'ruban-isolant': avec('mm', '15', '19', '25', '50'),
  'cosse-oeillet': ['4-6 mm² M6', ...['10', '16', '25', '35', '50', '70'].flatMap((s) => ['M6', 'M8', 'M10'].map((m) => `${s} mm² ${m}`))],
  'manchon-sertir': avec('mm²', '1,5', '2,5', '4', '6', '10', '16', '25', '35', '50', '70', '95', '120', '150'),
  'boitier-platre': avec('mm', '40', '47', '50', '60'),
  'boitier-profond': avec('mm', '60', '65'),
  'boite-apparente': BOITES,
  'boite-etanche': BOITES,
  'borne-rail': avec('mm²', '2,5', '4', '6', '10', '16', '35'),
  'embout-peigne': ['2P', '3P', '4P'],
  'fil-vj': SECTIONS,
  'collier-terre': ['8-50 mm', '1/2"', '3/4"', '1"', '5/4"', '6/4"', '2"'],
  'griffe-terre': avec('mm²', '6-25', '16-50'),
  'cuivre-nu': avec('mm²', '16', '25', '35', '50'),
  'piquet-terre': avec('m', '1', '1,5', '2'),
  'fil-vob': SECTIONS,
  'cable-souple': ['3G0,75', '3G1', '3G1,5', '3G2,5', '5G1,5', '5G2,5', '5G4', '5G6'],
  'cable-donnees': ['Cat 5e', 'Cat 6', 'Cat 6A', 'Cat 7'],
  'cable-coaxial': ['RG59', 'RG6', 'RG11'],
  'cable-alarme': avec('mm²', '4 × 0,22', '6 × 0,22', '8 × 0,22', '12 × 0,22', '2 × 0,75 + 6 × 0,22', '2 × 0,75 + 8 × 0,22'),
  'cable-hautparleur': avec('mm²', '2 × 0,75', '2 × 1,5', '2 × 2,5', '2 × 4'),
  'cable-sonnette': avec('mm', '2 × 0,8', '4 × 0,8', '6 × 0,8', '8 × 0,8'),
  mousse: avec('ml', '400', '500', '750'),
  silicone: avec('ml', '280', '300', '310'),
  'colle-pvc': avec('ml', '250', '500', '1000'),
  'mortier-chimique': avec('ml', '280', '300', '410'),
  'manchon-etancheite': TUBES,
  bornier: ['2P 40 A', '2P 100 A', '2P 125 A', '4P 40 A', '4P 100 A', '4P 125 A', '4P 160 A'],
  'rail-din': avec('mm', '35 × 7,5', '35 × 15'),
  'cache-borne': avec('mm²', '5-10', '12-15'),
  'obturateur-modules': avec('mod.', '1', '2'),
  'boitier-multiple': avec('mm', '2 × 71', '3 × 71', '4 × 71', '2 × 60', '3 × 60', '4 × 60'),
  'boite-sol': avec('mm', '45 × 45'),
  'mastic-coupe-feu': avec('ml', '310'),
  'borne-connexion': [
    ...['2', '3', '4', '5', '8'].map((n) => `${n} × 2,5 mm²`),
    ...['2', '3', '5'].map((n) => `${n} × 4 mm²`),
    ...['2', '3', '5'].map((n) => `${n} × 6 mm²`),
  ],
  vis: avec('mm', '3,5 × 16', '3,5 × 25', '4 × 20', '4 × 25', '4 × 30', '4 × 40', '4 × 50', '5 × 60', '6 × 80'),
  'cheville-nylon': avec('mm', '5', '6', '8', '10', '12'),
  'manchon-tige': ['M6', 'M8', 'M10', 'M12'],
  'rail-montage': avec('mm', '34 × 20', '41 × 21', '41 × 41'),
};

// Mots des précisions à choisir. liste-a-traduire (affichée avec t())
const MOTS = {
  blanc: 'blanc ¦ matériel',
  creme: 'crème',
  gris: 'gris ¦ matériel',
  anthracite: 'anthracite ¦ matériel',
  noir: 'noir ¦ matériel',
  bleu: 'bleu ¦ matériel',
  brun: 'brun ¦ matériel',
  rouge: 'rouge ¦ matériel',
  vertJaune: 'vert-jaune ¦ matériel',
  transparent: 'transparent ¦ matériel',
  lsoh: 'sans halogène (LSOH)',
  uv: 'résistant aux UV',
  exterieur: 'pour l’extérieur',
  galva: 'acier galvanisé',
  galvaChaud: 'galvanisé à chaud',
  zingue: 'acier zingué',
  inox: 'inox ¦ matériel',
  alu: 'aluminium ¦ matériel',
  laiton: 'laiton ¦ matériel',
  cuivre: 'cuivre ¦ matériel',
  cuivreEtame: 'cuivre étamé',
  plastique: 'plastique ¦ matériel',
  souple: 'souple ¦ matériel',
  rigide: 'rigide ¦ matériel',
  renforce: 'renforcé',
  tireFil: 'avec tire-fil',
  cloison: 'avec cloison de séparation',
  adhesif: 'avec adhésif',
  couvercle: 'avec couvercle',
  angle45: 'angle 45°',
  angle90: 'angle 90°',
  perfore: 'perforé',
  nonPerfore: 'non perforé',
  treillis: 'en treillis',
  h35: 'bord de 35 mm',
  h60: 'bord de 60 mm',
  h110: 'bord de 110 mm',
  l1: 'longueur 1 m',
  l2: 'longueur 2 m',
  l3: 'longueur 3 m',
  l10: 'rouleau de 10 m',
  l20: 'rouleau de 20 m',
  l100: 'rouleau de 100 m',
  reutilisable: 'réutilisable',
  collerette: 'avec collerette',
  sansCollerette: 'sans collerette',
  ressort: 'à ressort',
  metal: 'en métal',
  avecVis: 'avec vis',
  crochet: 'avec crochet',
  plate: 'plate ¦ matériel',
  large: 'large ¦ matériel',
  freine: 'autofreiné',
  torx: 'tête Torx',
  cruciforme: 'tête cruciforme',
  autoforante: 'autoforante ¦ matériel',
  beton: 'pour béton',
  bois: 'pour bois',
  isolant: 'avec isolant',
  sansIsolant: 'sans isolant',
  colle: 'avec colle',
  toile: 'en toile',
  vulcanisant: 'auto-vulcanisant ¦ matériel',
  automatique: 'automatique ¦ borne',
  levier: 'à levier',
  filSouple: 'pour fil souple',
  chiffres: 'chiffres ¦ matériel',
  lettres: 'lettres ¦ matériel',
  autocollant: 'autocollant ¦ matériel',
  glisser: 'à glisser',
  simple: 'simple ¦ boîtier',
  double: 'double ¦ boîtier',
  triple: 'triple ¦ boîtier',
  quadruple: 'quadruple ¦ boîtier',
  horizontal: 'horizontal ¦ matériel',
  vertical: 'vertical ¦ matériel',
  etancheAir: 'étanche à l’air',
  brique: 'pour maçonnerie',
  platre: 'pour plaque de plâtre',
  entrees: 'avec entrées',
  sansEntree: 'sans entrée',
  bornes: 'avec bornes',
  rj45: 'avec prise RJ45',
  vis: 'à vis',
  deuxEtages: 'à deux étages',
  contreEcrou: 'avec contre-écrou',
  griffe: 'avec griffe de raccordement',
  croix: 'en croix',
  blinde: 'blindé',
  nonBlinde: 'non blindé',
  connexions7: '7 connexions',
  connexions10: '10 connexions',
  connexions15: '15 connexions',
  pistolet: 'pour pistolet',
  coupeFeu: 'coupe-feu ¦ matériel',
  sanitaire: 'sanitaire ¦ matériel',
  embout: 'avec embout',
  imprimante: 'pour imprimante à étiquettes',
} as const;
const M = MOTS;
const TEINTES = [M.blanc, M.creme, M.gris, M.anthracite, M.noir];
const TUBE = ['RAL 7035', M.gris, M.blanc, M.noir, M.lsoh, M.uv, M.galva, M.renforce];
const PRESSE = ['RAL 7035', M.gris, M.noir, M.plastique, M.laiton, M.inox, 'IP68', M.contreEcrou];
const FINITION_GOULOTTE = [M.blanc, 'RAL 9010', M.creme, M.gris, 'RAL 7030', M.noir, M.alu, M.lsoh];
const FINITION_CHEMIN = [M.galva, M.galvaChaud, M.inox, M.alu];
const CHEMIN = [M.h35, M.h60, M.h110, M.perfore, M.nonPerfore, M.treillis, ...FINITION_CHEMIN, M.l3, M.cloison];
const METAL = [M.zingue, M.galvaChaud, M.inox];
const FIL = [M.bleu, M.brun, M.noir, M.gris, M.rouge, M.vertJaune, M.rigide, M.souple, M.lsoh, M.l100];
const BOITE = ['IP44', 'IP55', 'IP65', 'IP66', ...TEINTES, M.entrees, M.sansEntree, M.bornes, M.lsoh, M.uv];
const POSTES = [M.simple, M.double, M.triple, M.quadruple, M.horizontal, M.vertical];
const CABLE = [M.lsoh, M.blanc, M.gris, M.noir, M.exterieur, M.l100];

/**
 * Précisions proposées sous un article coché (sa demande du 20/12/2026 : « un maximum d'informations à
 * compléter »), d'après les descriptions de sa liste de chantier et des catalogues de fabricants. On en met
 * plusieurs, et on écrit ce qu'on veut dans la case : marque, modèle, référence. Les codes restent tels quels.
 */
export const PRECISIONS: Readonly<Record<string, readonly string[]>> = {
  'attache-tube': TUBE,
  'attache-u': [...METAL, M.plastique],
  'gaine-flexible': [M.gris, M.bleu, M.noir, M.blanc, M.tireFil, M.lsoh, M.uv, M.renforce, M.l100],
  'gaine-precablee': ['VOB', 'XVB', 'XGB', M.lsoh, M.gris, M.l100],
  'tube-rigide': [...TUBE, M.l3],
  'manchon-tube': TUBE,
  'coude-tube': [M.angle45, M.angle90, M.souple, ...TUBE],
  'embout-tube': TUBE,
  'collier-clip': TUBE,
  'entree-lisse': ['RAL 7035', M.gris, M.blanc, M.noir],
  'presse-etoupe': PRESSE,
  'contre-ecrou': PRESSE.filter((x) => x !== M.contreEcrou && x !== 'IP68'),
  'gaine-enterree': [M.rouge, M.noir, M.bleu, M.tireFil, M.souple, M.rigide],
  goulotte: [...FINITION_GOULOTTE, M.cloison, M.adhesif],
  'goulotte-dlp': [...FINITION_GOULOTTE, M.cloison],
  'goulotte-coffret': [...FINITION_GOULOTTE, M.cloison],
  moulure: [...FINITION_GOULOTTE, M.cloison, M.adhesif],
  'angle-plat': FINITION_GOULOTTE,
  'angle-interieur': FINITION_GOULOTTE,
  'angle-exterieur': FINITION_GOULOTTE,
  'te-goulotte': FINITION_GOULOTTE,
  'embout-goulotte': FINITION_GOULOTTE,
  'joint-goulotte': FINITION_GOULOTTE,
  'chemin-cables': CHEMIN,
  'couvercle-chemin': FINITION_CHEMIN,
  eclisse: [M.h35, M.h60, M.h110, ...FINITION_CHEMIN],
  console: FINITION_CHEMIN,
  colson: [M.noir, M.blanc, M.uv, M.reutilisable, M.inox],
  'pied-colson': [M.blanc, M.noir, M.adhesif, M.vis],
  'colson-frapper': [M.gris, M.noir, M.uv],
  'attache-clou': [M.blanc, M.gris, M.noir],
  'cheville-platre': [M.metal, M.plastique, M.ressort, M.avecVis, M.crochet],
  'cheville-frapper': [M.collerette, M.sansCollerette, M.inox],
  'cheville-isolation': [M.plastique, M.metal, M.avecVis],
  'cheville-nylon': [M.collerette, M.sansCollerette, M.avecVis, M.beton, M.brique],
  vis: [M.torx, M.cruciforme, M.autoforante, M.bois, M.beton, ...METAL],
  'tige-filetee': [M.l1, M.l2, M.l3, ...METAL],
  ecrous: [...METAL, M.freine],
  rondelles: [M.plate, M.large, M.ressort, ...METAL],
  'manchon-tige': METAL,
  'rail-montage': [M.l2, M.l3, ...FINITION_CHEMIN],
  feuillard: [...METAL, M.plastique, M.l10],
  'agrafe-plafond': [...METAL, M.blanc, M.ressort],
  'borne-connexion': [M.automatique, M.levier, M.filSouple],
  'embout-cablage': [M.isolant, M.sansIsolant],
  domino: [M.blanc, M.noir, M.transparent],
  'gaine-thermo': [M.noir, M.transparent, M.vertJaune, M.bleu, M.rouge, M.colle],
  'ruban-isolant': [M.noir, M.gris, M.blanc, M.bleu, M.brun, M.rouge, M.vertJaune, M.toile, M.vulcanisant, M.l10, M.l20],
  'cosse-oeillet': [M.cuivreEtame, M.isolant, M.sansIsolant, M.angle90],
  'manchon-sertir': [M.cuivreEtame, M.isolant, M.sansIsolant],
  reperes: [M.chiffres, M.lettres, M.glisser, M.autocollant],
  etiquettes: [M.autocollant, M.imprimante, M.uv],
  'boitier-platre': [...POSTES, M.etancheAir, M.lsoh],
  'boitier-profond': [M.brique, M.platre, M.etancheAir],
  'boitier-multiple': [...POSTES.slice(1), M.brique, M.platre, M.etancheAir],
  'boite-apparente': BOITE,
  'boite-etanche': BOITE,
  'boite-sol': [M.inox, M.laiton, M.rj45, 'IP44', 'IP67'],
  'boitier-exterieur': [...POSTES, 'IP44', 'IP55', ...TEINTES],
  'cache-trou': TEINTES,
  'boite-plafond': [M.crochet, M.couvercle, M.beton, M.platre],
  'rail-din': [M.perfore, M.nonPerfore, M.l1, M.l2, M.galva],
  bornier: [M.connexions7, M.connexions10, M.connexions15, M.couvercle],
  'borne-rail': [M.gris, M.bleu, M.vertJaune, M.vis, M.ressort, M.deuxEtages],
  'obturateur-modules': [M.blanc, M.gris],
  'etiquettes-coffret': [M.autocollant, M.imprimante],
  'fil-vj': [M.rigide, M.souple, M.lsoh, M.l100],
  'collier-terre': [M.laiton, M.cuivre, M.inox, M.galva],
  'griffe-terre': [M.laiton, M.cuivre],
  'cuivre-nu': [M.rigide, M.souple],
  'piquet-terre': [M.croix, M.galva, M.cuivre, M.inox, M.griffe],
  'borne-equipotentielle': [M.couvercle, M.connexions7, M.connexions10],
  'fil-vob': FIL,
  'cable-souple': ['H05VV-F', 'H07RN-F', M.blanc, M.noir, M.gris, M.lsoh],
  'cable-donnees': ['U/UTP', 'U/FTP', 'F/UTP', 'S/FTP', ...CABLE],
  'cable-coaxial': CABLE,
  'cable-alarme': [M.blinde, M.nonBlinde, ...CABLE],
  'cable-hautparleur': CABLE,
  'cable-sonnette': ['SVV', 'TGGF', ...CABLE],
  mousse: [M.pistolet, M.coupeFeu],
  silicone: [M.transparent, M.blanc, M.gris, M.noir, M.sanitaire],
  'mortier-chimique': [M.embout, M.pistolet],
};
