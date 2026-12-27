// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Métré estimé (demande de l'auteur du 10/12/2026) : tout le matériel à prévoir pour l'installation
// dessinée (appareils, boîtiers, plaques, luminaires, coffret, câbles, tubes, manchons, attaches…),
// rempli ensuite avec le client dans l'onglet « Matériel ». C'est une ESTIMATION voulue par lui :
// exception décidée à la règle « rien inventer », qui reste vraie pour le schéma et le plan (rien
// n'y est écrit d'ici). Chaque nombre deviné passe par un réglage modifiable (ReglagesMetre) ; quand
// le dessin ne dit rien (longueur inconnue), la quantité reste vide.
//
// Chaque ligne a une clé fixe (« prise:terre-enfant », « cable:XVB|Cca|3|G|2.5 »), la même dans
// toutes les langues : les quantités changées à la main et les lignes retirées y sont attachées.

import { deuxPoints, t, tn } from '../langues';
import type { FaconCable } from '../plan/chemin';
import { proprietesCompletes, typeElement } from '../modele/elements';
import { numeroter } from '../modele/numerotation';
import type { DocumentUnipos, Noeud } from '../modele/types';
import { nomPrecis } from '../editeur/description';
import { formatNombre } from '../modele/format';
import { estPetitCable } from '../modele/valeurs';
import { ARTICLES_CATALOGUE, CATALOGUE } from './catalogue';
import { dansLeCoffret, placables } from '../plan/symboles-plan';
import { cadrePiece, cadresApparents, enApparent, textesDePage } from '../plan/pieces';
import { commandeDomotiqueMurale, ensemblesDuPlan } from './ensembles';
import { posesDuPlan } from './poses';

// liste-a-traduire (affichée avec t())
export const CATEGORIES_METRE = {
  coffret: 'Coffret et protections',
  cables: 'Câbles',
  tubes: 'Tubes, manchons et attaches',
  prises: 'Prises',
  commandes: 'Interrupteurs et commandes',
  boitiers: 'Boîtiers et plaques',
  eclairage: 'Éclairage',
  appareils: 'Raccordement des appareils',
  sonnerie: 'Sonnette et parlophone',
  securite: 'Alarme, incendie et réseau',
  domotique: 'Domotique',
  terre: 'Mise à la terre',
  goulottes: 'Goulottes et chemins de câbles',
  fixations: 'Fixations et colliers',
  connexions: 'Connexions et isolation',
  divers: 'Divers',
  ajouts: 'Ajouté à la main',
} as const;
export type CategorieMetre = keyof typeof CATEGORIES_METRE;

export interface ReglagesMetre {
  /** Hauteur sous plafond (m), pour les montées et descentes des câbles. */
  hauteurPlafond: number;
  /** Épaisseur d'un plancher entre deux étages (m). */
  epaisseurPlancher: number;
  /** Marge ajoutée aux longueurs de câble estimées (%). */
  margeCables: number;
  /** Largeur d'une rangée du coffret (modules de 17,5 mm). */
  modulesParRangee: number;
  /** Place laissée libre dans le coffret (%). */
  reserveCoffret: number;
  /** Écart entre deux attaches de tube ou de câble apparent (m). */
  ecartAttaches: number;
  /** Longueur d'une barre de tube rigide (m) : un manchon à chaque raccord. */
  longueurTube: number;
  /** Bornes de connexion (type Wago) par boîte de luminaire ou de dérivation. */
  bornesParBoite: number;
  /**
   * Longueurs estimées (câbles, gaines) arrondies au-dessus, par ce pas (m) : « toujours compter plus
   * gros » (demande de l'auteur du 10/12/2026). Le tube rigide est arrondi à la barre entière.
   */
  arrondiMetres: number;
  /** « Maison normale » (aucune mesure) : surface d'un étage dessiné, en m² (11/12/2026). */
  surfaceEtageNormal: number;
  /** Largeur d'une porte intérieure courante, en cm : donne l'échelle d'un plan dessiné sans mesures (11/12/2026). */
  largeurPorte: number;
}

/**
 * Valeurs d'office, toutes modifiables dans l'onglet. Rangée de 18 modules : la bande d'étiquettes
 * que l'auteur colle sous une rangée fait 32 cm (9 cases de 2 modules).
 */
export const REGLAGES_METRE: ReglagesMetre = {
  hauteurPlafond: 2.5,
  epaisseurPlancher: 0.3,
  margeCables: 15,
  modulesParRangee: 18,
  reserveCoffret: 20,
  ecartAttaches: 0.5,
  // Barre de tube rigide PVC pour l'apparent : 2,50 m (l'auteur, 13/12/2026).
  longueurTube: 2.5,
  bornesParBoite: 3,
  arrondiMetres: 5,
  surfaceEtageNormal: 75,
  largeurPorte: 83,
};

/** Unité d'une ligne : pièces, mètres ou boîtes (vis, chevilles… : demande de l'auteur du 11/12/2026). */
export type UniteMetre = 'piece' | 'm' | 'boite';
export const UNITES_METRE: readonly UniteMetre[] = ['piece', 'm', 'boite'];
export const uniteSure = (x: unknown): UniteMetre => (x === 'm' || x === 'boite' ? x : 'piece');
/** Unité écrite (écran, impression, tableur). */
export const texteUnite = (u: UniteMetre): string => (u === 'm' ? t('m') : u === 'boite' ? t('boîte(s)') : t('pièce(s)'));

export interface LigneMetre {
  /** Clé fixe, la même dans toutes les langues. */
  cle: string;
  categorie: CategorieMetre;
  designation: string;
  /** Vide : à remplir (longueur inconnue…). */
  quantite: number | null;
  unite: UniteMetre;
  /** Quantité estimée (devinée d'après le dessin et les réglages). */
  estime?: boolean;
  /** Explication courte (« 3 tronçons sans longueur »…). */
  note?: string;
  /**
   * Clé qu'avait cette ligne avant le 24/12/2026, quand des articles différents (sélectif ou non, gG ou aM…)
   * étaient réunis : les changements d'un ancien dossier y sont attachés (clesAJour).
   */
  cleAvant?: string;
  /** Première des lignes de cette ancienne clé : celle dont la ligne réunie portait le nom. */
  avantPremier?: boolean;
}

/** Article du catalogue coché, avec ce qu'on y a écrit. */
export interface ChoixCatalogue {
  designation?: string;
  quantite?: number | null;
  unite?: UniteMetre;
  /** Taille ou section tapée sous l'article coché (point 11 du 15/12/2026), ajoutée au nom. */
  taille?: string;
  /** Précisions choisies ou écrites (couleur, matière, marque, modèle…), ajoutées au nom (20/12/2026). */
  precision?: string;
  /** Autres tailles du même article (point 11 du 15/12/2026) : une ligne chacune. */
  autres?: AutreTaille[];
}

/** Ligne écrite à la main. */
export interface AjoutMetre {
  id: string;
  designation: string;
  quantite: number | null;
  unite: UniteMetre;
  /** Famille du petit matériel où elle a été écrite (titre français) : elle va dans cette partie de la liste. */
  famille?: string;
}

/** Autre taille d'un article coché (gaine thermo de 6 et de 12 mm…). */
export interface AutreTaille {
  id: string;
  /** Vide : le nom de l'article suivi de sa taille. */
  designation: string;
  taille?: string;
  precision?: string;
  quantite: number | null;
  unite: UniteMetre;
}

/** Type de boîte d'encastrement (points 12 et 13 du 15/12/2026) ; « creuse » : cloison creuse (type Gyproc). */
export const TYPES_BOITE = ['normale', 'moyenne', 'profonde', 'petite', 'creuse'] as const;
export type TypeBoite = (typeof TYPES_BOITE)[number];

/** Systèmes qui ont une centrale posée sur le plan (16/12/2026). */
export const SYSTEMES_CENTRALE = ['alarme', 'incendie', 'reseau'] as const;
export type SystemeCentrale = (typeof SYSTEMES_CENTRALE)[number];
/** Catégories de câble UTP au choix ; 5 d'office (sa décision du 16/12/2026). */
export const CATEGORIES_UTP = ['5', '5e', '6', '6A', '7'] as const;
export type CategorieUtp = (typeof CATEGORIES_UTP)[number];

/** Sections au choix pour l'alimentation des centrales ; 3G1,5 d'office (sa réponse du 16/12/2026 : « 3G1,5 pour l'alarme en général »). */
export const SECTIONS_ALIM_CENTRALES = ['1,5', '2,5'] as const;
export type SectionAlimCentrales = (typeof SECTIONS_ALIM_CENTRALES)[number];

/** Système d'une centrale posée sur le plan ; « video » : enregistreur vidéo (16/12/2026). */
export function systemeCentrale(n: Noeud): SystemeCentrale | 'video' {
  const s = n.proprietes.systeme;
  return s === 'incendie' || s === 'reseau' || s === 'video' ? s : 'alarme';
}

/**
 * Système d'un point posé sur le plan dont le câble va à une centrale (décisions du 16/12/2026) :
 * alarme (contact, détecteur de vibrations ou de bris de verre, détecteur de mouvement, sirène et codeur
 * posés sur le plan seuls), incendie (détecteurs, déclencheur manuel), réseau (caméra ; prise marquée
 * RJ45 ou UTP, pas une prise data sans texte (16/12/2026), ni la télévision, le téléphone ou la fibre).
 * Aucun : null.
 */
export function systemeDuPoint(n: Noeud): SystemeCentrale | null {
  switch (n.type) {
    case 'contact-securite':
    case 'detecteur-vibrations':
    case 'detecteur-intrusion':
    case 'codeur':
      return 'alarme';
    // « À raccorder » : il ira dans un circuit (éclairage), pas à la centrale d'alarme (24/12/2026).
    case 'detecteur-mouvement':
      return n.proprietes.aRaccorder === true ? null : 'alarme';
    case 'source-sonore':
      return n.proprietes.type === 'sirene' ? 'alarme' : null;
    // Numéroteur téléphonique posé seul (tiroir « Alarme ») : transmetteur relié à la centrale (16/12/2026).
    case 'parlophone':
      return n.proprietes.type === 'numeroteur' && n.proprietes.aRaccorder !== true ? 'alarme' : null;
    case 'detecteur-incendie':
      return 'incendie';
    case 'camera':
      return 'reseau';
    case 'prise-data': {
      const texte = String(n.proprietes.texte ?? '').trim();
      return /RJ ?45|UTP|FTP|STP|cat/i.test(texte) ? 'reseau' : null;
    }
    default:
      return null;
  }
}
/** Marque d'une caméra, d'un détecteur incendie ou d'un parlophone du plan mis dans un circuit : son autre câble reste compté. */
export const CABLE_FAIBLE = 'cableFaible';
/** Points du plan dont le câble faible (UTP, alarme) reste à compter en plus de celui du circuit (sa réponse du 27/12/2026). */
export const gardeSonCableFaible = (n: Noeud): boolean =>
  n.type === 'camera' || n.type === 'detecteur-incendie' || (n.type === 'parlophone' && n.proprietes.type !== 'numeroteur');
/** Ces points, une fois dans le schéma ; pas s'ils y sont déjà au bout d'un câble de cette sorte. */
export function pointsFaiblesDesCircuits(doc: DocumentUnipos): Noeud[] {
  const res: Noeud[] = [];
  const voir = (n: Noeud, cable: string) => {
    const ici = n.type === 'cable' ? String(p(n).typeCable ?? '') : cable;
    if (n.proprietes[CABLE_FAIBLE] === true && gardeSonCableFaible(n) && !estPetitCable(ici)) res.push(n);
    n.enfants.forEach((e) => voir(e, ici));
  };
  voir(doc.schema, '');
  return res;
}
export type UtpSansCentrale = '' | 'coffret' | 'centrale';
export type SensPlaque = 'horizontale' | 'verticale';

/** Fourniture comptée d'office (vis, chevilles, bornes type Wago…), en plusieurs tailles (points 10 et 20). */
export interface Fourniture {
  id: string;
  nom: string;
  taille: string;
  quantite: number | null;
  unite: UniteMetre;
  /** Borne de connexion rapide : sorte choisie (sa demande du 20/12/2026) ; elle donne le nom de l'article. */
  borne?: SorteBorne;
}

/**
 * Bornes de connexion rapide : automatique (sans vis, le fil entre directement : Wago 2273, Legrand Nylbloc
 * Auto, Bizline) ou à levier, dite « à clips » (Wago 221) ; pas précisée d'office.
 */
export const SORTES_BORNE = ['indifferent', 'automatique', 'levier'] as const;
export type SorteBorne = (typeof SORTES_BORNE)[number];

export type OrdreCable = 'proche' | 'numeros';
export type PassageCable = 'plafond' | 'sol';

/**
 * Choix du matériel qui ne sont pas des nombres (demande de l'auteur du 15/12/2026), gardés dans le
 * dossier : boîtes et plaques d'office, câbles déjà sous tube, fournitures.
 */
export interface ChoixMetre {
  boitePrises: TypeBoite;
  boiteCommandes: TypeBoite;
  plaquePrises: SensPlaque;
  plaqueCommandes: SensPlaque;
  /** Plaque qui réunit prise et commande. */
  plaqueMixte: SensPlaque;
  /** Câbles encastrés achetés déjà dans leur tube (pas de tube vide à compter). */
  cablesSousTube: boolean;
  /** Câble des détecteurs incendie : TGGF d'office, câble alarme au choix (16/12/2026). */
  cableIncendie: 'tggf' | 'alarme';
  /** Section du câble 3G qui alimente chaque centrale depuis le coffret (16/12/2026). */
  sectionAlimCentrales: SectionAlimCentrales;
  /** Catégorie des câbles UTP (prises RJ45, caméras). */
  categorieUtp: CategorieUtp;
  /** Centrale RJ45 pas posée : UTP estimés depuis le coffret, ou laissés à remplir ; vide = pas encore choisi (20/12/2026). */
  utpSansCentrale: UtpSansCentrale;
  /** Mesure des câbles sur le plan : au plus court par les portes, ou en longeant les murs (20/12/2026). */
  cheminCables: FaconCable;
  /** D'un point au suivant dans un circuit : dans l'ordre des numéros (d'office, sa décision du 26/12/2026), ou au plus proche. */
  ordreCables: OrdreCable;
  /** Câbles encastrés passés par le plafond, ou par le sol (nouvelle construction, avant la chape ; 26/12/2026). */
  passageCables: PassageCable;
  fournitures: Fourniture[];
}

/**
 * Noms et tailles des fournitures d'office, traduits à l'affichage : une fourniture d'office garde un nom
 * et une taille vides tant qu'ils ne sont pas changés (la liste gardée ne reste pas dans la langue du jour).
 */
const NOMS_BORNE: Record<SorteBorne, () => string> = {
  indifferent: () => t('Bornes de connexion rapide (type Wago, Legrand Nylbloc, Bizline)'),
  automatique: () => t('Bornes de connexion automatiques, sans vis (type Wago, Legrand Nylbloc, Bizline)'),
  levier: () => t('Bornes de connexion à levier, à clips (type Wago 221)'),
};
const OFFICE_FOURNITURES: Record<string, () => { nom: string; taille: string }> = {
  vis: () => ({ nom: t('Vis'), taille: '' }),
  chevilles: () => ({ nom: t('Chevilles'), taille: '' }),
  'wago-3': () => ({ nom: NOMS_BORNE.indifferent(), taille: t('3 entrées') }),
  'wago-5': () => ({ nom: NOMS_BORNE.indifferent(), taille: t('5 entrées') }),
  'wago-8': () => ({ nom: NOMS_BORNE.indifferent(), taille: t('8 entrées') }),
};

export const nomFourniture = (f: Fourniture): string =>
  f.nom || (f.borne ? NOMS_BORNE[f.borne]() : '') || OFFICE_FOURNITURES[f.id]?.().nom || '';
/** Ligne de bornes de connexion (on peut en choisir la sorte) : d'office, ou d'après le nom écrit. */
export const estBorne = (f: Fourniture): boolean => !!f.borne || BORNES.test(nomFourniture(f));
export const tailleFourniture = (f: Fourniture): string => f.taille || OFFICE_FOURNITURES[f.id]?.().taille || '';

/** Bornes de connexion, dans les trois langues (le nom est écrit par l'utilisateur). */
const BORNES = /borne|wago|klem/i;

/**
 * Exemple grisé de la case « Taille », selon l'article (sa remarque du 20/12/2026 : une cheville se choisit
 * au diamètre, pas en 4 x 40 ; les entrées ne vont qu'aux bornes). Article inconnu : pas d'exemple.
 */
export function exempleTaille(nom: string): string {
  // Mots cherchés en français, néerlandais et allemand : l'utilisateur écrit les noms lui-même.
  if (/cheville|plug|dübel/i.test(nom)) return t('ex. diamètre 6, 8, 10');
  if (/(^|[^\p{L}])vis($|[^\p{L}])|schroe[fv]|schraube/iu.test(nom)) return t('ex. 4 x 40');
  if (BORNES.test(nom)) return t('ex. 8 entrées');
  return '';
}

/** Fournitures d'office : une boîte de vis, une de chevilles, une de bornes de 3, une de 5 et une de 8 (sa demande). */
export function fournituresOffice(): Fourniture[] {
  return Object.keys(OFFICE_FOURNITURES).map((id) => ({ id, nom: '', taille: '', quantite: 1, unite: 'boite' as const }));
}

/** Choix d'office (sa décision du 15/12/2026 : plaque mixte verticale ; boîte normale à confirmer). */
export function choixOffice(): ChoixMetre {
  return {
    boitePrises: 'normale',
    boiteCommandes: 'normale',
    plaquePrises: 'horizontale',
    plaqueCommandes: 'verticale',
    plaqueMixte: 'verticale',
    cablesSousTube: true,
    cableIncendie: 'tggf',
    sectionAlimCentrales: '1,5',
    categorieUtp: '5',
    utpSansCentrale: '',
    cheminCables: 'court',
    ordreCables: 'numeros',
    passageCables: 'plafond',
    fournitures: fournituresOffice(),
  };
}

/** Choix du dossier complétés par ceux d'office. */
export function choixSurs(c: Partial<ChoixMetre> = {}): ChoixMetre {
  return { ...choixOffice(), ...c };
}

/** Ce que l'utilisateur a changé dans le métré, gardé dans le dossier. */
export interface MetreDossier {
  /** Clés des lignes d'après le 24/12/2026 ; absent : ancien dossier, à reprendre une fois (clesAJour). */
  versionCles?: 2;
  reglages?: Partial<ReglagesMetre>;
  /** Choix qui ne sont pas des nombres (boîtes, plaques, fournitures…, 15/12/2026). */
  choix?: Partial<ChoixMetre>;
  /** Quantité tapée à la main (null : vidée exprès). */
  quantites?: Record<string, number | null>;
  /** Lignes retirées (clés). */
  retirees?: string[];
  /** Lignes ajoutées à la main. */
  ajouts?: AjoutMetre[];
  /** Désignation et unité changées à la main (11/12/2026 : « tout doit pouvoir se modifier »). */
  designations?: Record<string, string>;
  unites?: Record<string, UniteMetre>;
  /** Remarque tapée dans l'aperçu du PDF, par clé de ligne (point 6 du 15/12/2026). */
  remarques?: Record<string, string>;
  /** Petit matériel coché dans le catalogue (clé de l'article) ; nom et unité absents : ceux du catalogue. */
  catalogue?: Record<string, ChoixCatalogue>;
  /** Dimensions de la maison, pour un plan dessiné sans mesures (10/12/2026). Absent : plan à l'échelle. */
  dimensions?: DimensionsMaison;
}

/** Pièce mesurée sur place (au mètre ou au pas) : sert seulement à faire la surface totale. */
export interface PieceMesuree {
  id: string;
  nom: string;
  longueur: number | null;
  largeur: number | null;
}

export interface DimensionsMaison {
  /**
   * plan : le plan est à l'échelle ; normale : aucune mesure, chaque étage compté comme un étage de
   * maison normale ; surface : surface totale donnée ; pieces : pièce par pièce.
   */
  mode: 'auto' | 'plan' | 'normale' | 'surface' | 'pieces';
  surface?: number | null;
  pieces?: PieceMesuree[];
}

/** Surface réelle de la maison (m²) d'après ce que l'utilisateur a donné ; null si rien d'utilisable. */
export function surfaceDonnee(d: DimensionsMaison | undefined): number | null {
  if (!d || d.mode === 'auto' || d.mode === 'plan' || d.mode === 'normale') return null;
  const s =
    d.mode === 'surface' ? (d.surface ?? 0) : (d.pieces ?? []).reduce((total, x) => total + (x.longueur ?? 0) * (x.largeur ?? 0), 0);
  return Number.isFinite(s) && s > 0 ? s : null;
}

/** Longueurs de câble estimées d'après le plan (m, sans la marge), par identifiant de câble. */
export type LongueursPlan = ReadonlyMap<string, number>;

const p = (n: Noeud) => {
  const type = typeElement(n.type);
  return type ? proprietesCompletes(type, n.proprietes) : n.proprietes;
};
const nb = (v: unknown, defaut = 0) => {
  const x = Number(v);
  return Number.isFinite(x) ? x : defaut;
};
const vrai = (v: unknown) => v === true;

/** Texte écrit à côté du symbole (calibre, câble…). */
function caracteristiques(n: Noeud, sans: Record<string, unknown> = {}): string {
  const type = typeElement(n.type);
  if (!type?.etiquette) return '';
  return type
    .etiquette({ ...proprietesCompletes(type, n.proprietes), ...sans })
    .map((l) => l.map((m) => m.texte).join(''))
    .filter((x) => x.trim())
    .join(' ');
}

/** Largeur d'un appareil modulaire (modules de 17,5 mm), comme pour les étiquettes : 1 ou 2 pôles = 2 modules. */
function modules(n: Noeud): number {
  const q = p(n);
  switch (n.type) {
    case 'disjoncteur':
    case 'differentiel':
    case 'fusible':
    case 'sectionneur-fusible':
    case 'protection': {
      const poles = nb(q.poles, 2);
      return poles >= 4 ? 4 : poles === 3 ? 3 : 2;
    }
    case 'parafoudre':
    case 'transformateur':
      return 2;
    case 'relais':
      return q.partie === 'contact' ? 0 : 1;
    case 'horloge':
      return 1;
    // Largeur écrite dans ses propriétés (vide : pas connue).
    case 'jeu-de-barres':
    case 'bornier':
      return Math.max(0, nb(q.modules));
    case 'prise':
      return vrai(q.dansTableau) ? 3 : 0;
    case 'interrupteur':
      return vrai(q.dansTableau) ? 1 : 0;
    default:
      return 0;
  }
}

/** Diamètre de tube conseillé (mm) d'après la section : estimation, modifiable dans la liste. */
function diametreTube(section: number, conducteurs: number): number {
  const s = section * Math.max(1, conducteurs);
  return s <= 5 ? 16 : s <= 12 ? 20 : s <= 30 ? 25 : 32;
}

/** Écrit « XVB Cca 3G2,5 » : type, classe de feu, conducteurs, terre, section, et « + PE 4 » (terre séparée). */
function nomCable(q: Record<string, unknown>): string {
  const section = nb(q.section);
  const c = nb(q.nbConducteurs);
  const coeur =
    c && section ? `${c}${q.terre === false ? '×' : 'G'}${formatNombre(section)}` : section ? `${formatNombre(section)} mm²` : '';
  const pe = nb(q.peSepare);
  return [String(q.typeCable ?? '').trim(), String(q.classeFeu ?? '').trim(), coeur, pe > 0 ? `+ PE ${formatNombre(pe)}` : '']
    .filter(Boolean)
    .join(' ');
}

class Comptes {
  lignes = new Map<string, LigneMetre>();
  /** Câbles : tronçons sans longueur connue, par clé. */
  manquants = new Map<string, number>();
  /** Câbles : explication de chaque tronçon sans longueur (circuit et raison, demande du 15/12/2026). */
  troncons = new Map<string, SansLongueur[]>();
  /** Câbles mesurés à angle droit, sans porte vers leur point, par clé (22/12/2026). */
  angles = new Map<string, number>();
  /** Câbles : boîtes de dérivation pas posées, comptées à la place d'un point, par clé (24/12/2026). */
  boites = new Map<string, number>();
  /** Câbles mesurés sans tous leurs points : points pas posés sur le plan, par clé (24/12/2026). */
  nonPoses = new Map<string, number>();
  /** Lignes en mètres : part estimée (arrondie au-dessus à la fin), le reste est tapé, donc exact. */
  partEstimee = new Map<string, number>();
  estimer(cle: string, metres: number): void {
    this.partEstimee.set(cle, (this.partEstimee.get(cle) ?? 0) + metres);
  }
  ajouter(categorie: CategorieMetre, cle: string, designation: string, quantite: number, options: Partial<LigneMetre> = {}): void {
    if (quantite <= 0 && options.quantite !== null) return;
    const l = this.lignes.get(cle);
    if (l) {
      if (l.quantite !== null) l.quantite += quantite;
      if (options.estime) l.estime = true;
      return;
    }
    const { cleAvant, ...reste } = options;
    this.lignes.set(cle, { cle, categorie, designation, quantite, unite: 'piece', ...reste, ...this.avant(cle, cleAvant) });
  }
  /** Ancienne clé d'une nouvelle ligne, et si elle est la première à la porter. */
  avant(cle: string, cleAvant: string | undefined): Pick<LigneMetre, 'cleAvant' | 'avantPremier'> {
    if (!cleAvant || cleAvant === cle) return {};
    const deja = [...this.lignes.values()].some((l) => l.cleAvant === cleAvant);
    return deja ? { cleAvant } : { cleAvant, avantPremier: true };
  }
}

/** Le bouton commande-t-il une sonnette (sonnette dans sa ligne) ? */
function commandeSonnette(n: Noeud): boolean {
  return n.enfants.some((e) => e.type === 'source-sonore' || (e.type !== 'cable' && commandeSonnette(e)));
}

/** Nœuds du dossier (schéma puis symboles libres du plan) avec leur parent. */
interface Place {
  n: Noeud;
  parent: Noeud | null;
  tableau: Noeud | null;
  /** Derrière un module domotique. */
  domotique: boolean;
}

function tousLesNoeuds(doc: DocumentUnipos): Place[] {
  const res: Place[] = [];
  const visiter = (n: Noeud, parent: Noeud | null, tableau: Noeud | null, domotique: boolean) => {
    res.push({ n, parent, tableau, domotique });
    const suivant = n.type === 'tableau' ? n : tableau;
    n.enfants.forEach((e) => visiter(e, n, suivant, domotique || n.type === 'module'));
  };
  visiter(doc.schema, null, null, false);
  for (const l of doc.plan.libres) visiter(l, null, null, false);
  return res;
}

/** Postes de plaque d'un symbole (prise : un par socle ; interrupteur, bouton : un). Hermétique : aucun. */
function postes(n: Noeud): number {
  const q = p(n);
  if (vrai(q.semiEtanche) || vrai(q.dansTableau)) return 0;
  switch (n.type) {
    case 'prise':
      return nb(q.phases, 1) > 1 ? 0 : Math.max(1, nb(q.nombre, 1));
    case 'interrupteur':
    case 'bouton-poussoir':
    case 'prise-data':
      return 1;
    case 'unite-commande':
      return commandeDomotiqueMurale(n) ? 1 : 0;
    default:
      return 0;
  }
}

/** Une plaque de finition. Sens écrit pour les plaques à plusieurs postes (point 1 du 15/12/2026) ; l'horizontale garde la clé d'avant. */
function ajouterPlaque(c: Comptes, taille: number, sens: SensPlaque): void {
  const verticale = taille > 1 && sens === 'verticale';
  const nom = taille > 1 ? `${nomPlaque(taille)}, ${sens === 'verticale' ? t('verticale') : t('horizontale')}` : nomPlaque(taille);
  c.ajouter('boitiers', `plaque:${taille}${verticale ? ':v' : ''}`, nom, 1, { estime: true });
}

/**
 * Plaques de finition des points encastrés : ceux qui se touchent sur un même mur du plan (ensembles.ts) = une
 * plaque de tous leurs postes. En apparent, la plaque va avec son boîtier (boitiersApparents).
 */
function plaques(doc: DocumentUnipos, tous: readonly Noeud[], c: Comptes, choix: ChoixMetre): void {
  const apparents = pointsApparents(doc);
  const noeuds = tous.filter((n) => !apparents.has(n.id));
  const parId = new Map(noeuds.map((n) => [n.id, n]));
  const vus = new Set<string>();
  const groupes: Noeud[][] = [];
  const ensembles = ensemblesDuPlan(doc);
  for (const page of doc.plan.pages) {
    const blocs = new Map<string, Noeud[]>();
    for (const s of page.symboles) {
      const n = parId.get(s.noeudId);
      if (!n || vus.has(n.id)) continue;
      if (!postes(n)) continue;
      vus.add(n.id);
      const e = ensembles.get(n.id);
      if (e) blocs.set(e, [...(blocs.get(e) ?? []), n]);
      else groupes.push([n]);
    }
    groupes.push(...blocs.values());
  }
  // Pas posé sur le plan : une plaque par symbole.
  for (const n of noeuds) if (!vus.has(n.id) && postes(n)) groupes.push([n]);
  for (const groupe of groupes) {
    const sens = sensPlaque(groupe, choix);
    let k = groupe.reduce((total, n) => total + postes(n), 0);
    // Au-delà de 4 postes : plusieurs plaques (4 + le reste).
    while (k > 0) {
      const taille = Math.min(4, k);
      ajouterPlaque(c, taille, sens);
      k -= taille;
    }
  }
}

/**
 * Sens d'une plaque : celui choisi au clic droit sur l'un de ses symboles (le plus souvent choisi), sinon
 * celui des réglages : prises seules, commandes seules ou mélange (sa décision : mélange vertical d'office).
 */
function sensPlaque(groupe: readonly Noeud[], choix: ChoixMetre): SensPlaque {
  const choisis = groupe.map((n) => n.proprietes.plaque).filter((v): v is SensPlaque => v === 'horizontale' || v === 'verticale');
  if (choisis.length) {
    const v = choisis.filter((x) => x === 'verticale').length;
    return v * 2 >= choisis.length ? 'verticale' : 'horizontale';
  }
  const estPrise = (n: Noeud) => n.type === 'prise' || n.type === 'prise-data' || commandeDomotiqueMurale(n) === 'prise';
  const prises = groupe.some(estPrise);
  const commandes = groupe.some((n) => !estPrise(n));
  return prises && commandes ? choix.plaqueMixte : prises ? choix.plaquePrises : choix.plaqueCommandes;
}

const nomBoite = (type: TypeBoite): string =>
  ({
    normale: t('normale, 40 mm'),
    moyenne: t('moyenne, 50 mm'),
    profonde: t('profonde, 60 à 65 mm'),
    petite: t('petite, 30 mm'),
    creuse: t('cloison creuse'),
  })[type];

/**
 * Boîtier d'une prise ou d'une commande, selon le type choisi au clic droit, sinon celui des réglages
 * (points 12 et 13 du 15/12/2026). La boîte normale garde la clé d'avant.
 */
function boitier(c: Comptes, choix: ChoixMetre, n: Noeud, pour: 'prise' | 'commande', quantite: number): void {
  const v = n.proprietes.boite;
  const type: TypeBoite = (TYPES_BOITE as readonly unknown[]).includes(v)
    ? (v as TypeBoite)
    : pour === 'prise'
      ? choix.boitePrises
      : choix.boiteCommandes;
  const base = pour === 'prise' ? 'boitier-prise' : 'boitier-commande';
  const nom =
    type === 'creuse'
      ? pour === 'prise'
        ? t('Boîtier pour cloison creuse (type Gyproc) pour prise')
        : t('Boîtier pour cloison creuse (type Gyproc) pour interrupteur')
      : pour === 'prise'
        ? t('Boîtier d’encastrement pour prise ({type})', { type: nomBoite(type) })
        : t('Boîtier d’encastrement pour interrupteur ({type})', { type: nomBoite(type) });
  c.ajouter('boitiers', type === 'normale' ? base : `${base}:${type}`, nom, quantite, { estime: true });
}

function nomPlaque(k: number): string {
  return [
    t('Plaque de finition simple'),
    t('Plaque de finition double'),
    t('Plaque de finition triple'),
    t('Plaque de finition quadruple'),
  ][k - 1]!;
}

/** Nom d'un interrupteur selon ce qui est dessiné. */
function nomInterrupteur(q: Record<string, unknown>): string {
  const genre = vrai(q.volets)
    ? t('Interrupteur pour volets')
    : vrai(q.gradateur)
      ? q.type === 'va-et-vient'
        ? t('Variateur va-et-vient')
        : t('Variateur')
      : ((
          {
            simple: nb(q.poles, 1) >= 2 ? t('Interrupteur bipolaire') : t('Interrupteur simple'),
            'va-et-vient': t('Interrupteur va-et-vient'),
            'double-allumage': t('Interrupteur double allumage'),
            permutateur: t('Interrupteur permutateur (inverseur)'),
            'double-va-et-vient': t('Interrupteur double va-et-vient'),
          } as Record<string, string>
        )[String(q.type)] ?? t('Interrupteur'));
  const options = [
    vrai(q.lampeTemoin) ? t('avec lampe témoin') : '',
    vrai(q.lampeSignalisation) ? t('avec lampe de signalisation') : '',
    vrai(q.tirette) ? t('à tirette') : '',
    vrai(q.ouvertureRetardee) ? t('à ouverture retardée') : '',
    vrai(q.semiEtanche) ? t('hermétique') : '',
  ].filter(Boolean);
  return [genre, ...options].join(', ');
}

function nomBouton(q: Record<string, unknown>, sonnette: boolean): string {
  const genre = sonnette
    ? t('Bouton de sonnette')
    : vrai(q.volets)
      ? t('Bouton-poussoir pour volets')
      : vrai(q.variateur)
        ? t('Bouton-poussoir pour variateur')
        : nb(q.contacts, 1) > 1
          ? t('Bouton-poussoir à {n} touches', { n: nb(q.contacts, 1) })
          : t('Bouton-poussoir');
  const options = [
    vrai(q.lampeTemoin) ? t('avec lampe témoin') : '',
    vrai(q.accesProtege) ? t('à accès protégé (glace à briser)') : '',
    vrai(q.semiEtanche) ? t('hermétique') : '',
  ].filter(Boolean);
  return [genre, ...options].join(', ');
}

/** Ce qui fait d'une prise un autre article : interrupteur de verrouillage, interrupteur, transformateur (rasoir). */
function optionsPrise(q: Record<string, unknown>): { cle: string; noms: string[] } {
  const verrouillage = vrai(q.verrouillage);
  const inter = !verrouillage && nb(q.interrupteur) > 0;
  const rasoir = vrai(q.transformateur);
  return {
    cle: [verrouillage ? ':verrouillage' : inter ? ':inter' : '', rasoir ? ':rasoir' : ''].join(''),
    noms: [
      verrouillage ? t('avec interrupteur de verrouillage') : inter ? t('avec interrupteur') : '',
      rasoir ? t('avec transformateur de séparation (rasoir)') : '',
    ].filter(Boolean),
  };
}

/** Nom d'un module domotique, d'après son nom et ses sorties (les mêmes que sa clé dans la liste). */
function nomModule(n: Noeud, nom: string, sorties: string): string {
  const { symboleEntree, symboleSorties } = n.proprietes;
  // Module ordinaire : son nom simple, quelle que soit sa première place dans le schéma.
  const dessin = nom === 'Module domotique' && !sorties ? {} : { symboleEntree, symboleSorties };
  const base = nomPrecis({ ...n, enfants: [], proprietes: { nom, sorties: n.proprietes.sorties ?? [], ...dessin } });
  if (!nom || base.toLowerCase().includes(nom.toLowerCase())) return base;
  return `${deuxPoints(base, nom)}${sorties ? ` (${sorties})` : ''}`;
}

/** Luminaire d'un point lumineux selon ce qui est dessiné (hermétique, détecteur, applique, spot…). */
function luminaire(q: Record<string, unknown>, c: Comptes, n: number): void {
  const herm = vrai(q.semiEtanche);
  const det = vrai(q.detecteur);
  const suffixe = [herm ? 'h' : '', det ? 'd' : ''].join('');
  const options = [herm ? t('hermétique') : '', det ? t('avec détecteur') : ''].filter(Boolean);
  const nom = (base: string) => [base, ...options].join(', ');
  // Pas de boîtier ni de boîte pour un luminaire (demande de l'auteur du 10/12/2026). Les bornes (type
  // Wago) sont comptées en boîtes dans les fournitures (15/12/2026), plus par luminaire.
  if (q.secours === 'autonome') {
    c.ajouter('eclairage', `secours-autonome:${suffixe}`, nom(t('Bloc d’éclairage de secours autonome')), n);
    return;
  }
  if (q.secours === 'central') c.ajouter('eclairage', 'secours-central', t('Luminaire de secours sur source centrale'), n);
  switch (q.type) {
    case 'spot':
      c.ajouter('eclairage', `spot:${suffixe}`, nom(t('Spot encastré')), n);
      return;
    case 'tl': {
      const tubes = Math.max(1, nb(q.tubes, 1));
      c.ajouter('eclairage', `tl:${tubes}:${suffixe}`, nom(t('Réglette TL à {n} tube(s)', { n: tubes })), n);
      c.ajouter('eclairage', 'tube-tl', t('Tube TL'), n * tubes);
      return;
    }
    case 'ruban-led':
      c.ajouter('eclairage', 'ruban-led', t('Ruban LED'), 0, { quantite: null, unite: 'm' });
      c.ajouter('eclairage', 'alim-ruban', t('Alimentation pour ruban LED'), n);
      return;
    case 'signalisation':
      c.ajouter('eclairage', 'signalisation', t('Lampe de signalisation'), n);
      return;
    default: {
      const applique = vrai(q.applique);
      const led = q.type === 'led';
      const base = applique
        ? led
          ? t('Applique murale LED')
          : t('Applique murale')
        : led
          ? t('Luminaire LED')
          : t('Luminaire (plafonnier)');
      c.ajouter('eclairage', `luminaire:${applique ? 'a' : 'p'}:${led ? 'led' : ''}:${suffixe}`, nom(base), n);
    }
  }
}

/** Noms des pièces où un point est posé sur le plan (textes du plan dont le cadre le contient). */
function piecesDesPoints(doc: DocumentUnipos): (id: string) => string[] {
  const noms = new Map<string, string[]>();
  for (const page of doc.plan.pages) {
    const cadres = textesDePage(page).flatMap((e) => {
      const c = cadrePiece(page, e.position);
      return c ? [{ nom: e.texte, c }] : [];
    });
    for (const s of page.symboles) {
      const { x, y } = s.position;
      const ici = cadres.filter(({ c }) => x >= c.gauche && x <= c.droite && y >= c.haut && y <= c.bas).map((k) => k.nom);
      noms.set(s.noeudId, [...(noms.get(s.noeudId) ?? []), ...ici]);
    }
  }
  return (id) => noms.get(id) ?? [];
}

/** Hotte : ventilateur dans une cuisine, ou nommé « hotte ». */
const estHotte = (n: Noeud, pieces: (id: string) => string[]): boolean =>
  n.type === 'appareil' &&
  n.proprietes.type === 'ventilateur' &&
  [String(n.proprietes.texte ?? ''), ...pieces(n.id)].some((x) => /hotte|cuisine|keuken|küche|dampfabzug|afzuigkap/i.test(x));

/** Seul appareil d'une boîte (directement, ou au bout d'un câble) ; aucun si elle en sert plusieurs. */
function seulAuBout(boite: Noeud): Noeud | undefined {
  const [seul, ...autres] = boite.enfants;
  if (!seul || autres.length) return undefined;
  return seul.type !== 'cable' ? seul : seul.enfants.length === 1 ? seul.enfants[0] : undefined;
}

/** Sorte d'un chauffage, d'un chauffe-eau ou d'une chaudière, telle que son nom la dit ; vide : sans précision. */
function sorteChauffage(n: Noeud, q: Record<string, unknown>): string {
  if (n.type === 'chaudiere') return q.energie === 'indetermine' ? '' : String(q.energie ?? '');
  if (n.type !== 'chauffage' && n.type !== 'chauffe-eau') return '';
  const accumulation = vrai(q.accumulation) ? 'accumulation' : '';
  if (vrai(q.ventilateur)) return [accumulation, 'ventilateur'].filter(Boolean).join('-');
  return vrai(q.noye) ? 'noye' : accumulation;
}

/**
 * Raccordement d'un appareil branché directement (sans prise). Sa façon de faire (17/12/2026) :
 * - cuisinière : boîte de jonction pour cuisinière, dans son boîtier d'encastrement ;
 * - hotte (ventilateur dans une cuisine, ou nommé « hotte ») : sortie de câble dans un boîtier, avec sa plaque simple (20/12/2026) ;
 *   extracteur (ventilateur ailleurs) : raccordé directement dedans, rien à compter ;
 * - moteur commandé par un interrupteur (volet) : raccordé dans le boîtier de l'interrupteur, rien à compter ;
 *   moteur alimenté en direct, ou par une boîte sans interrupteur : boîtier d'encastrement fermé par un
 *   obturateur encastré, avec sa plaque simple (20/12/2026) ;
 * - autres appareils : boîte de raccordement.
 */
function raccordement(
  n: Noeud,
  parent: Noeud | null,
  c: Comptes,
  pieces: (id: string) => string[],
  amont: (n: Noeud) => Noeud | null,
): void {
  if (parent?.type === 'prise') return; // branché sur une prise : la prise est comptée
  const q = p(n);
  if (n.type === 'appareil' && q.type === 'cuisiniere') {
    c.ajouter('appareils', 'boite-cuisiniere', t('Boîte de jonction pour cuisinière'), 1);
    c.ajouter('appareils', 'boitier-cuisiniere', t('Boîtier d’encastrement pour boîte de jonction de cuisinière'), 1);
    return;
  }
  if (n.type === 'appareil' && q.type === 'ventilateur') {
    if (!estHotte(n, pieces)) return;
    c.ajouter('appareils', 'sortie-cable', t('Sortie de câble (hotte), type Niko'), 1);
    c.ajouter('appareils', 'boitier-sortie-cable', t('Boîtier d’encastrement pour sortie de câble'), 1);
    c.ajouter('boitiers', 'plaque:1', nomPlaque(1), 1, { estime: true });
    return;
  }
  if (n.type === 'moteur') {
    const avant = amont(n);
    if (avant?.type === 'interrupteur' || (avant?.type === 'boite' && amont(avant)?.type === 'interrupteur')) return;
    c.ajouter('appareils', 'boitier-direct', t('Boîtier d’encastrement pour raccordement direct'), 1);
    c.ajouter('appareils', 'obturateur-encastre', t('Obturateur encastré'), 1);
    c.ajouter('boitiers', 'plaque:1', nomPlaque(1), 1, { estime: true });
    return;
  }
  const texte = n.type === 'appareil' && q.type === 'general' ? String(q.texte ?? '').trim() : '';
  const qui = texte || nomPrecis(n);
  const precision = texte.slice(0, 80) || sorteChauffage(n, q);
  const cle = `raccordement:${n.type}:${n.type === 'appareil' ? String(q.type) : ''}`;
  c.ajouter('appareils', precision ? `${cle}:${precision}` : cle, t('Boîte de raccordement : {appareil}', { appareil: qui }), 1, {
    cleAvant: cle,
  });
}

/** Entrées qu'un boîtier de prise ou de commande peut avoir au plus (l'auteur, 20/12/2026). */
const ENTREES_MAX = 4;

/** Entrées des boîtiers qui existent : double vertical trois, double horizontal et triple deux (Niko Hydro). */
const entreesDuModele = (postes: number, sens: SensPlaque): number =>
  postes <= 1 ? ENTREES_MAX : postes === 2 && sens === 'verticale' ? 3 : 2;

/** Nombre d'entrées choisi au clic droit, 0 s'il n'y en a pas. */
function entreesChoisies(n: Noeud): number {
  const v = Number(n.proprietes.entrees);
  return Number.isInteger(v) && v >= 1 && v <= 6 ? v : 0;
}

/**
 * Entrées d'un point en apparent ou hermétique : celles choisies au clic droit (20/12/2026), sinon une par
 * câble qui arrive ou repart (A1 vers A2 : deux ; le dernier du circuit : une). Un interrupteur en a une de
 * plus pour sa lampe : trois, ou deux s'il finit le circuit (ses règles du 17 et du 20/12/2026). Une prise
 * data n'a que son propre câble.
 */
function entreesPoint(n: Noeud, parent: Noeud | null): number {
  const choisies = entreesChoisies(n);
  if (choisies) return choisies;
  if (n.type === 'prise-data') return 1;
  const freres = parent ? parent.enfants.filter((e) => e.type !== 'cable') : [];
  const suite = freres.indexOf(n) < freres.length - 1 ? 1 : 0;
  if (n.type === 'interrupteur') return 2 + suite;
  return 1 + suite + n.enfants.filter((e) => e.type === 'cable' || n.type === 'boite').length;
}

/** Points posés dans une pièce marquée « apparent » sur le plan. */
function pointsApparents(doc: DocumentUnipos): Set<string> {
  const res = new Set<string>();
  for (const page of doc.plan.pages) {
    const dedans = enApparent(page);
    for (const s of page.symboles) if (dedans(s.position)) res.add(s.noeudId);
  }
  return res;
}

/** Postes d'un point dans un boîtier apparent ou hermétique (0 : pas de boîtier à compter). */
function postesBoitier(n: Noeud): number {
  const q = p(n);
  if (vrai(q.dansTableau)) return 0;
  return vrai(q.semiEtanche)
    ? n.type === 'prise-data'
      ? 0
      : postes({ ...n, proprietes: { ...n.proprietes, semiEtanche: false } })
    : postes(n);
}

/**
 * Boîtiers apparents et hermétiques (ses demandes du 20/12/2026, modèles vérifiés chez Niko et dans son
 * catalogue) : des points qui se touchent sur le plan = un seul boîtier simple, double ou triple, horizontal ou vertical, avec ses
 * entrées. Le câble qui passe d'un point à l'autre dans le même boîtier ne prend pas d'entrée. S'il faut plus
 * d'entrées que le boîtier n'en a (deux lampes derrière un double horizontal), on pose des boîtiers simples
 * bien distincts (sa règle du 20/12/2026). En apparent, chaque boîtier a sa plaque, de la même taille (24/12/2026).
 */
function boitiersApparents(
  doc: DocumentUnipos,
  liste: readonly Place[],
  c: Comptes,
  choix: ChoixMetre,
  marge: number,
  /** Reçoit les boîtiers à plusieurs postes sans assez d'entrées et sans disposition choisie. */
  aDisposer: Noeud[][] = [],
): void {
  const dosADos = new Set<string>();
  const faute = new Set<string>();
  // Nombre de boîtiers séparés par ligne : écrit à côté (« tu dois bien le dire », 20/12/2026).
  const separesParLigne = new Map<string, number>();
  const dosParLigne = new Map<string, number>();
  const parents = new Map(liste.map((x) => [x.n, x.parent] as const));
  const apparents = pointsApparents(doc);
  const blocs = ensemblesDuPlan(doc);
  let lisses = 0;
  let presses = 0;
  // Tout arrive en tube de 20, donc M20 ; entrée lisse pour le VOB, presse-étoupe pour le XVB ou le XGB.
  const entreesM20 = (n: Noeud, nombre: number) => {
    let cable = parents.get(n) ?? null;
    while (cable && cable.type !== 'cable') cable = parents.get(cable) ?? null;
    if (!cable) return;
    if (/^(VOB|H07V)/i.test(String(cable.proprietes.typeCable ?? ''))) lisses += nombre;
    else presses += nombre;
  };
  const groupes = new Map<string, Noeud[]>();
  for (const { n, parent } of liste) {
    if (!['prise', 'prise-data', 'interrupteur', 'bouton-poussoir', 'boite'].includes(n.type) && !commandeDomotiqueMurale(n)) continue;
    const herm = vrai(n.proprietes.semiEtanche);
    if (!herm && !apparents.has(n.id)) continue;
    if (!postesBoitier(n)) {
      // Boîte de dérivation, prise triphasée : leurs entrées seulement.
      if (!herm && !vrai(n.proprietes.dansTableau)) entreesM20(n, entreesPoint(n, parent));
      continue;
    }
    const cle = `${herm}|${blocs.get(n.id) ?? n.id}`;
    groupes.set(cle, [...(groupes.get(cle) ?? []), n]);
  }
  for (const groupe of groupes.values()) {
    const herm = vrai(groupe[0]!.proprietes.semiEtanche);
    const sens = sensPlaque(groupe, choix);
    // Trois postes au plus par boîtier : au-delà, plusieurs boîtiers côte à côte.
    const boites: Noeud[][] = [];
    let place = 0;
    for (const n of groupe) {
      const k = postesBoitier(n);
      if (!boites.length || place + k > 3) {
        boites.push([]);
        place = 0;
      }
      boites.at(-1)!.push(n);
      place += k;
    }
    for (const boite of boites) {
      const choisies = Math.max(...boite.map(entreesChoisies));
      const dedans = new Set(boite);
      const calculees = boite.reduce((total, n) => {
        const parent = parents.get(n) ?? null;
        const freres = parent ? parent.enfants.filter((e) => e.type !== 'cable') : [];
        const avant = freres[freres.indexOf(n) - 1];
        const interne = (avant && dedans.has(avant)) || (parent && dedans.has(parent));
        return total + entreesPoint(n, parent) - (interne ? 2 : 0);
      }, 0);
      let reste = boite.reduce((total, n) => total + postesBoitier(n), 0);
      // Disposition choisie au clic droit ou à la question de l'onglet Matériel (sa demande du 20/12/2026) ;
      // sans choix et sans assez d'entrées : boîtiers séparés, et la question est posée.
      const disposition = boite.map((n) => n.proprietes.disposition).find((v) => v === 'separes' || v === 'dos-a-dos' || v === 'ensemble');
      const manque = !disposition && !choisies && calculees > entreesDuModele(reste, sens);
      if (boite.length > 1 && (manque || disposition === 'separes' || disposition === 'dos-a-dos')) {
        if (manque) aDisposer.push(boite);
        for (const n of boite) {
          if (manque) faute.add(n.id);
          if (disposition === 'dos-a-dos') dosADos.add(n.id);
        }
        // Ajoutés à la fin de la liste en cours : chacun repasse seul, avec ses propres câbles.
        boites.push(...boite.map((n) => [n]));
        continue;
      }
      // Dos à dos : deux entrées chacun, vers le haut pour l'un, vers le bas pour l'autre ; le câble de l'un à
      // l'autre passe par le fond commun.
      const entrees = Math.min(ENTREES_MAX, Math.max(1, choisies || (dosADos.has(boite[0]!.id) ? 2 : calculees)));
      for (let premier = true; reste > 0; premier = false) {
        const taille = Math.min(3, reste);
        reste -= taille;
        // Une prise de plus de trois socles : le boîtier suivant n'a que le câble du précédent.
        const e = premier ? entrees : 1;
        const verticale = taille > 1 && sens === 'verticale';
        const genre =
          taille === 1
            ? t('simple ¦ boîtier')
            : taille === 2
              ? verticale
                ? t('double vertical ¦ boîtier')
                : t('double horizontal ¦ boîtier')
              : verticale
                ? t('triple vertical ¦ boîtier')
                : t('triple horizontal ¦ boîtier');
        const cle = `${herm ? 'boitier-herm' : 'boitier-apparent'}:${taille}${verticale ? ':v' : ''}:${e}`;
        if (dosADos.has(boite[0]!.id)) dosParLigne.set(cle, (dosParLigne.get(cle) ?? 0) + 1);
        if (faute.has(boite[0]!.id)) separesParLigne.set(cle, (separesParLigne.get(cle) ?? 0) + 1);
        c.ajouter(
          'boitiers',
          cle,
          herm
            ? `${t('Boîtier hermétique {genre}', { genre })}, ${e > 1 ? t('{n} entrées lisses', { n: e }) : t('1 entrée lisse')}`
            : `${t('Boîtier apparent {genre}', { genre })}, ${e > 1 ? t('{n} entrées ¦ boîtier', { n: e }) : t('1 entrée')}`,
          1,
          { estime: true },
        );
        if (herm) c.ajouter('boitiers', 'presse-etoupe', t('Presse-étoupe'), e, { estime: true, note: t('un par entrée') });
        else {
          entreesM20(boite[0]!, e);
          ajouterPlaque(c, taille, sens);
        }
      }
    }
  }
  for (const [cle, n] of separesParLigne) {
    const l = c.lignes.get(cle);
    if (l) l.note = t('dont {n} en boîtiers séparés : un double ou un triple n’aurait pas assez d’entrées', { n });
  }
  for (const [cle, n] of dosParLigne) {
    const l = c.lignes.get(cle);
    const note = t('dont {n} dos à dos, entrées vers le haut et vers le bas', { n });
    if (l) l.note = l.note ? `${l.note} ; ${note}` : note;
  }
  // Même marge que les câbles (15 % d'office, sa règle du 17/12/2026).
  if (lisses) c.ajouter('tubes', 'entree-lisse:20', t('Entrée lisse M20'), Math.ceil(lisses * marge), { estime: true });
  if (presses) c.ajouter('tubes', 'presse-etoupe:20', t('Presse-étoupe M20'), Math.ceil(presses * marge), { estime: true });
}

/** Endroits où un boîtier double ou triple n'a pas assez d'entrées : à demander (onglet Matériel). */
export function boitiersADisposer(doc: DocumentUnipos): { ids: string[]; piece: string }[] {
  const groupes: Noeud[][] = [];
  boitiersApparents(doc, tousLesNoeuds(doc), new Comptes(), choixSurs(doc.metre?.choix), 1, groupes);
  const pieces = piecesDesPoints(doc);
  return groupes.map((g) => ({ ids: g.map((n) => n.id), piece: pieces(g[0]!.id)[0] ?? '' }));
}

/** Boîtier hermétique : un presse-étoupe par entrée, estimés. */
function presseEtoupes(c: Comptes, n: Noeud, parent: Noeud | null): void {
  c.ajouter('boitiers', 'presse-etoupe', t('Presse-étoupe'), entreesPoint(n, parent), {
    estime: true,
    note: t('un par entrée'),
  });
}

/** Le câble mène-t-il au compteur du réseau ? Derrière un tableau, c'est un compteur de production, de borne… (23/12/2026). */
function versCompteur(n: Noeud): boolean {
  return n.enfants.some((e) => e.type === 'compteur' || (e.type !== 'cable' && e.type !== 'tableau' && versCompteur(e)));
}

/**
 * Pourquoi un câble n'a pas de longueur (demande de l'auteur du 15/12/2026 : dire quel tronçon et
 * pourquoi). Son circuit (nom ou disjoncteur), puis : il reste dans le coffret (il ne va qu'à des
 * appareils du coffret, jamais posés sur le plan), ou ses points ne sont pas posés sur le plan.
 */
interface SansLongueur {
  texte: string;
  genre: 'coffret' | 'plan' | 'vide' | 'sans-coffret';
}

function pourquoiSansLongueur(cable: Noeud, parents: ReadonlyMap<Noeud, Noeud | null>, coffretPose: (n: Noeud) => boolean): SansLongueur {
  let haut = parents.get(cable) ?? null;
  while (haut && haut.type !== 'disjoncteur' && haut.type !== 'tableau') haut = parents.get(haut) ?? null;
  const nomCircuit = haut?.type === 'disjoncteur' ? String(haut.proprietes.nomCircuit ?? '').trim() : '';
  const circuit = nomCircuit
    ? t('Circuit « {nom} »', { nom: nomCircuit })
    : haut?.type === 'disjoncteur'
      ? t('Circuit du {nom}', { nom: nomPrecis(haut) })
      : t('Câble');
  // Ce que dessert le câble : ses descendants jusqu'au câble ou au coffret suivant.
  const desservis: Noeud[] = [];
  const ramasser = (x: Noeud) => {
    for (const e of x.enfants) {
      if (e.type === 'cable' || e.type === 'tableau') continue;
      desservis.push(e);
      ramasser(e);
    }
  };
  ramasser(cable);
  const noms = [...new Set(desservis.map((x) => nomPrecis(x)))].join(', ');
  // Câble d'alimentation d'un tableau divisionnaire pas posé sur le plan (17/12/2026).
  const tableauSuivant = (x: Noeud): Noeud | undefined =>
    x.enfants.find((e) => e.type === 'tableau') ??
    x.enfants
      .filter((e) => e.type !== 'cable')
      .map(tableauSuivant)
      .find(Boolean);
  const divisionnaire = tableauSuivant(cable);
  if (divisionnaire && !coffretPose(divisionnaire))
    return {
      genre: 'sans-coffret',
      texte: t('{circuit} : pas de longueur, le tableau divisionnaire n’est pas posé sur le plan', { circuit }),
    };
  if (!desservis.length) return { genre: 'vide', texte: t('{circuit} : rien n’est raccordé derrière ce câble', { circuit }) };
  if (desservis.every(dansLeCoffret))
    return { genre: 'coffret', texte: t('{circuit} reste dans le coffret ({noms}) : longueur à mesurer sur place', { circuit, noms }) };
  // Points posés mais pas leur coffret (plan converti de Trikker, 17/12/2026) : le câble part de lui.
  let coffret = parents.get(cable) ?? null;
  while (coffret && coffret.type !== 'tableau') coffret = parents.get(coffret) ?? null;
  if (coffret && !coffretPose(coffret) && desservis.some(coffretPose))
    return { genre: 'sans-coffret', texte: t('{circuit} : pas de longueur, son coffret n’est pas posé sur le plan', { circuit }) };
  return {
    genre: 'plan',
    texte: t('{circuit} : pas de longueur, points pas posés sur le plan ou page sans échelle ({noms})', { circuit, noms }),
  };
}

/**
 * Remarque des tronçons sans longueur : chacun expliqué s'il y en a un ou deux ; au-delà (dossier sans
 * plan…), un compte par raison, pour que la remarque reste lisible dans la liste et le PDF.
 */
function noteSansLongueur(liste: readonly SansLongueur[]): string {
  const textes = [...new Set(liste.map((x) => x.texte))];
  if (textes.length <= 2) return textes.join(' ; ');
  const compte = (g: SansLongueur['genre']) => liste.filter((x) => x.genre === g).length;
  return [
    compte('plan')
      ? tn(
          compte('plan'),
          '{n} tronçon pas posé sur le plan (ou page sans échelle)',
          '{n} tronçons pas posés sur le plan (ou page sans échelle)',
        )
      : '',
    compte('sans-coffret')
      ? tn(
          compte('sans-coffret'),
          '{n} tronçon dont le coffret n’est pas posé sur le plan',
          '{n} tronçons dont le coffret n’est pas posé sur le plan',
        )
      : '',
    compte('coffret') ? tn(compte('coffret'), '{n} tronçon qui reste dans le coffret', '{n} tronçons qui restent dans le coffret') : '',
    compte('vide') ? tn(compte('vide'), '{n} tronçon sans rien de raccordé', '{n} tronçons sans rien de raccordé') : '',
  ]
    .filter(Boolean)
    .join(' ; ');
}

/**
 * Dans les longueurs du plan, trajet mesuré à angle droit faute de mieux : « angle-droit:murs:<câble> » (page sans murs),
 * « angle-droit:porte:<câble> » (aucune porte dessinée ne mène au point).
 */
export const ANGLE_DROIT = 'angle-droit:';
const noteAngleDroit = (n: number) =>
  tn(
    n,
    '{n} câble mesuré à angle droit : aucune porte n’est dessinée vers son point',
    '{n} câbles mesurés à angle droit : aucune porte n’est dessinée vers leurs points',
  );

/**
 * Dans les longueurs du plan, câble qui arrive à des boîtes de dérivation pas posées à plusieurs départs, comptées à
 * la place du point posé le plus proche (24/12/2026) : « boite-supposee:<câble> », leur nombre.
 */
export const BOITE_SUPPOSEE = 'boite-supposee:';

/** Points à poser sur le plan et pas encore posés, par nœud (nombre de fois). */
function resteAPoser(doc: DocumentUnipos): Map<string, number> {
  const poses = new Map<string, number>();
  for (const page of doc.plan.pages) for (const s of page.symboles) poses.set(s.noeudId, (poses.get(s.noeudId) ?? 0) + 1);
  const res = new Map<string, number>();
  for (const x of placables(doc.schema, [], numeroter(doc.schema))) {
    const reste = x.nombre - (poses.get(x.noeud.id) ?? 0);
    // Boîte pas posée : dite à part (BOITE_SUPPOSEE), ou sur le trajet vers son seul départ.
    if (reste > 0 && x.noeud.type !== 'boite') res.set(x.noeud.id, reste);
  }
  return res;
}

/** Câbles : longueur tapée, sinon estimée d'après le plan, sinon vide. Tubes et attaches à la suite. */
function cables(
  liste: readonly Place[],
  longueurs: LongueursPlan | undefined,
  reglages: ReglagesMetre,
  pont: Noeud | undefined,
  c: Comptes,
  doc: DocumentUnipos,
  choix: ChoixMetre,
  apparentsPlan?: LongueursPlan,
): void {
  const parents = new Map(liste.map((x) => [x.n, x.parent] as const));
  const posesCoffrets = posesDuPlan(doc).poses;
  const coffretPose = (n: Noeud) => posesCoffrets.has(n.id);
  const aPoser = longueurs?.size ? resteAPoser(doc) : new Map<string, number>();
  // Points de ce câble (jusqu'au câble suivant) pas encore posés : sa longueur est trop courte. Coffret du schéma
  // représenté par un coffret libre du plan : posé.
  const nonPoses = (x: Noeud): number =>
    x.enfants.reduce(
      (total, e) =>
        e.type === 'cable'
          ? total
          : total + (coffretPose(e) && e.type === 'tableau' ? 0 : (aPoser.get(e.id) ?? 0)) + (e.type === 'tableau' ? 0 : nonPoses(e)),
      0,
    );
  // Points posés dans une pièce marquée « apparent » (point 7 du 15/12/2026), par nœud.
  const apparents = new Map<string, boolean[]>();
  doc.plan.pages.forEach((page) => {
    const dedans = enApparent(page);
    for (const s of page.symboles) apparents.set(s.noeudId, [...(apparents.get(s.noeudId) ?? []), dedans(s.position)]);
  });
  const piecesApparentes = doc.plan.pages.some((page) => cadresApparents(page).length > 0);
  // Part du câble en apparent : celle de ses points posés dans une pièce apparente.
  const partApparente = (cable: Noeud): number => {
    const vus: boolean[] = [];
    const ramasser = (x: Noeud) => {
      for (const e of x.enfants) {
        if (e.type === 'cable' || e.type === 'tableau') continue;
        vus.push(...(apparents.get(e.id) ?? []));
        ramasser(e);
      }
    };
    ramasser(cable);
    return vus.length ? vus.filter(Boolean).length / vus.length : 0;
  };
  // Embouts de tube : deux par câble en apparent, comptés à la fin avec la marge (17/12/2026).
  const embouts = new Map<number, number>();
  for (const { n, tableau } of liste) {
    if (n.type !== 'cable' || n === pont) continue;
    // Câble du réseau, avant le compteur : posé par le gestionnaire de réseau, pas par l'électricien.
    if (!tableau && versCompteur(n)) continue;
    const q = p(n);
    const nom = nomCable(q) || t('Câble');
    const cleSansPe = `cable:${String(q.typeCable)}|${String(q.classeFeu)}|${nb(q.nbConducteurs)}|${q.terre === false ? 'x' : 'G'}|${nb(q.section)}`;
    const cle = nb(q.peSepare) > 0 ? `${cleSansPe}|PE${nb(q.peSepare)}` : cleSansPe;
    const tapee = nb(q.longueur);
    const plan = longueurs?.get(n.id);
    const longueur = tapee > 0 ? tapee : plan !== undefined ? plan * (1 + reglages.margeCables / 100) : null;
    if (tapee <= 0 && longueur !== null) c.estimer(cle, longueur);
    const l = c.lignes.get(cle) ?? {
      cle,
      categorie: 'cables' as const,
      // Câble sans type ni section (plan converti de Trikker) : pas « Câble Câble » (17/12/2026).
      designation: nomCable(q) ? t('Câble {cable}', { cable: nom }) : t('Câble (type et section à préciser)'),
      quantite: 0,
      unite: 'm' as const,
      ...c.avant(cle, cleSansPe),
    };
    const manque = (c.manquants.get(cle) ?? 0) + (longueur === null ? 1 : 0);
    c.manquants.set(cle, manque);
    l.quantite = (l.quantite ?? 0) + (longueur ?? 0);
    if (tapee <= 0 && plan !== undefined) l.estime = true;
    if (longueur === null) c.troncons.set(cle, [...(c.troncons.get(cle) ?? []), pourquoiSansLongueur(n, parents, coffretPose)]);
    if (tapee <= 0 && longueurs?.has(`${ANGLE_DROIT}porte:${n.id}`)) c.angles.set(cle, (c.angles.get(cle) ?? 0) + 1);
    if (tapee <= 0 && plan !== undefined) {
      const boites = longueurs?.get(`${BOITE_SUPPOSEE}${n.id}`);
      if (boites) c.boites.set(cle, (c.boites.get(cle) ?? 0) + boites);
      const oublies = nonPoses(n);
      if (oublies) c.nonPoses.set(cle, (c.nonPoses.get(cle) ?? 0) + oublies);
    }
    const boites = c.boites.get(cle);
    const oublies = c.nonPoses.get(cle);
    l.note =
      [
        manque ? noteSansLongueur(c.troncons.get(cle) ?? []) : '',
        oublies
          ? tn(oublies, 'longueur incomplète : {n} point pas posé sur le plan', 'longueur incomplète : {n} points pas posés sur le plan')
          : '',
        boites
          ? tn(
              boites,
              '{n} boîte de dérivation pas posée sur le plan, comptée à la place du point le plus proche',
              '{n} boîtes de dérivation pas posées sur le plan, comptées à la place du point le plus proche',
            )
          : '',
        c.angles.has(cle) ? noteAngleDroit(c.angles.get(cle)!) : '',
      ]
        .filter(Boolean)
        .join(' ; ') || undefined;
    c.lignes.set(cle, l);
    if (longueur === null) continue;
    const d = diametreTube(nb(q.section), nb(q.nbConducteurs));
    const typeCable = String(q.typeCable ?? '').toUpperCase();
    const enTube = vrai(q.conduit) || /^(VOB|H07V)/.test(typeCable);
    // Apparent : part du trajet dans les pièces marquées « apparent » (cave du coffret, grenier…),
    // mesurée sur le plan (17/12/2026), avec la même marge que les câbles (il peut passer par une autre
    // pièce apparente). Même un câble « sur paroi » ne compte qu'à partir de la pièce apparente : il
    // peut partir encastré (sa règle du 17/12/2026). Un câble qui sort dehors (chape, puis gaine du
    // maçon) n'a donc pas d'apparent. Sans mesure sur le plan, ou sans aucune pièce apparente marquée :
    // câble « sur paroi » entier, sinon d'après la part de ses points dans ces pièces.
    const surPlan = apparentsPlan?.get(n.id);
    const fraction = q.pose === 'apparente' ? 1 : q.pose === 'souterraine' || q.pose === 'aerienne' ? 0 : partApparente(n);
    const apparent =
      q.pose === 'souterraine' || q.pose === 'aerienne' || surPlan === undefined || (q.pose === 'apparente' && !piecesApparentes)
        ? longueur * fraction
        : Math.min(longueur, surPlan * (1 + reglages.margeCables / 100));
    const encastre = longueur - apparent;
    // Tout ce qui est en apparent passe obligatoirement dans un tube PVC rigide, quel que soit le câble,
    // jamais dans un tube annelé ; pas de coude (sa règle du 17/12/2026).
    if (apparent > 0) {
      c.ajouter(
        'tubes',
        `tube-rigide:${d}`,
        t('Tube rigide PVC Ø {d} mm (barres de {l} m)', { d, l: formatNombre(reglages.longueurTube) }),
        apparent,
        { unite: 'm', estime: true },
      );
      c.estimer(`tube-rigide:${d}`, apparent);
      c.ajouter('tubes', `manchon:${d}`, t('Manchon Ø {d} mm', { d }), Math.max(0, Math.ceil(apparent / reglages.longueurTube) - 1), {
        estime: true,
      });
      embouts.set(d, (embouts.get(d) ?? 0) + 2);
      c.ajouter('tubes', `attache-tube:${d}`, t('Attache pour tube Ø {d} mm', { d }), Math.ceil(apparent / reglages.ecartAttaches), {
        estime: true,
      });
    }
    if (encastre <= 0) continue;
    // Gaine extérieure ou enterrée jamais comptée : souvent posée par le maçon (sa remarque du 17/12/2026).
    if (enTube && q.pose !== 'aerienne' && q.pose !== 'souterraine' && !choix.cablesSousTube) {
      // Câbles tirés après dans un tube vide (choix du dossier) : le tube est à compter. D'office, les
      // câbles sont achetés déjà sous tube (sa remarque du 15/12/2026 : c'est l'usage en Belgique).
      c.ajouter('tubes', `tube-flexible:${d}`, t('Tube flexible vide (gaine) Ø {d} mm', { d }), encastre, { unite: 'm', estime: true });
      c.estimer(`tube-flexible:${d}`, encastre);
    }
  }
  // Petit matériel de l'apparent : même marge que les câbles (15 % d'office, sa règle du 17/12/2026).
  const marge = 1 + reglages.margeCables / 100;
  for (const [d, nombre] of embouts)
    c.ajouter('tubes', `bouchon:${d}`, t('Embout (bouchon) Ø {d} mm', { d }), Math.ceil(nombre * marge), { estime: true });
}

/** Coffrets dont on n'a pas encore dit s'ils ont une goulotte (question de l'onglet Matériel). */
export function coffretsSansGoulotte(doc: DocumentUnipos): { id: string; nom: string }[] {
  return tousLesNoeuds(doc)
    .filter(({ n }) => n.type === 'tableau' && n.enfants.length && !['normale', 'profonde', 'sans'].includes(String(n.proprietes.goulotte)))
    .map(({ n }) => ({ id: n.id, nom: String(n.proprietes.nomCoffret || n.proprietes.marque || '').trim() }));
}

/** Câble entre le compteur et le premier coffret (pont de colonne), s'il est dessiné. */
function pontDeColonne(racine: Noeud): { compteur: Noeud; cable?: Noeud } | null {
  let res: { compteur: Noeud; cable?: Noeud } | null = null;
  const alimenteTableau = (n: Noeud): boolean => n.enfants.some((e) => e.type === 'tableau' || alimenteTableau(e));
  const chercher = (n: Noeud, dansTableau = false) => {
    if (res) return;
    // Derrière un tableau et sans tableau après lui : compteur de production ou de borne, pas celui du réseau.
    if (n.type === 'compteur' && (!dansTableau || alimenteTableau(n))) {
      const suite = (x: Noeud): Noeud | undefined =>
        x.type === 'cable' ? x : x.type === 'tableau' ? undefined : x.enfants.map(suite).find(Boolean);
      res = { compteur: n, cable: n.enfants.map(suite).find(Boolean) };
      return;
    }
    n.enfants.forEach((e) => chercher(e, dansTableau || n.type === 'tableau'));
  };
  chercher(racine);
  return res;
}

/** Métré estimé d'après le dossier (schéma et plan). */
export function metreEstime(
  doc: DocumentUnipos,
  reglagesDossier: Partial<ReglagesMetre> = {},
  longueurs?: LongueursPlan,
  /** Part de chaque câble dans les pièces en apparent, mesurée sur le plan (apparentsDuPlan). */
  apparents?: LongueursPlan,
): LigneMetre[] {
  const reglages = reglagesSurs(reglagesDossier);
  const choix = choixSurs(doc.metre?.choix);
  const c = new Comptes();
  const liste = tousLesNoeuds(doc);
  // Posés seuls sur le plan ; un symbole « à raccorder » attend son circuit : compté comme dans le schéma (24/12/2026).
  const libres = new Set(doc.plan.libres.filter((n) => n.proprietes.aRaccorder !== true).map((n) => n.id));
  const aRaccorder = new Set(doc.plan.libres.filter((n) => n.proprietes.aRaccorder === true).map((n) => n.id));
  const coffrets = new Map<Noeud, number>();
  const pieces = piecesDesPoints(doc);

  // Pont de colonne : toujours une ligne quand un compteur est dessiné, vide si la longueur n'est pas connue.
  const pont = pontDeColonne(doc.schema);
  if (pont) {
    const q = pont.cable ? p(pont.cable) : {};
    const tapee = nb(q.longueur);
    const plan = pont.cable ? longueurs?.get(pont.cable.id) : undefined;
    const longueur = tapee > 0 ? tapee : plan !== undefined ? plan * (1 + reglages.margeCables / 100) : null;
    if (tapee <= 0 && longueur !== null) c.estimer('pont-colonne', longueur);
    // Toujours quatre conducteurs, 4×10, 4×16 ou 4×25, quoi que dise un ancien schéma (sa règle du 20/12/2026).
    const nom = pont.cable ? nomCable({ ...q, nbConducteurs: 4, terre: false }) : '';
    const autre = pont.cable && nb(q.nbConducteurs) > 0 && nb(q.nbConducteurs) !== 4 ? nb(q.nbConducteurs) : 0;
    const notes = [
      // Section du schéma gardée si elle y est (sa décision du 15/12/2026), sinon à déterminer.
      pont.cable && nb(q.section) > 0 ? '' : t('Section à déterminer par l’installateur'),
      autre ? t('toujours quatre conducteurs : le schéma en indique {n}', { n: autre }) : '',
    ].filter(Boolean);
    c.ajouter(
      'coffret',
      'pont-colonne',
      nom ? t('Pont de colonne (compteur → coffret) : {cable}', { cable: nom }) : t('Pont de colonne (compteur → coffret)'),
      longueur ?? 0,
      {
        ...(longueur === null ? { quantite: null } : {}),
        unite: 'm',
        estime: tapee <= 0 && plan !== undefined,
        ...(notes.length ? { note: notes.join(' ; ') } : {}),
      },
    );
  }

  // Boîtier apparent ou hermétique : compté par boitiersApparents, jamais une boîte d'encastrement en plus.
  const dansPieceApparente = pointsApparents(doc);
  const parentDe = new Map(liste.map((x) => [x.n, x.parent] as const));
  /** Ce qui précède un point, sans compter le câble. */
  const amont = (n: Noeud): Noeud | null => {
    let x = parentDe.get(n) ?? null;
    while (x?.type === 'cable') x = parentDe.get(x) ?? null;
    return x;
  };
  const enApparents = (n: Noeud) => vrai(n.proprietes.semiEtanche) || dansPieceApparente.has(n.id);
  for (const { n, parent, tableau, domotique } of liste) {
    const q = p(n);
    const m = modules(n);
    // Coffret sans largeur connue (modules domotiques seulement) : compté aussi (24/12/2026).
    if (n.type === 'tableau' && n.enfants.length && !coffrets.has(n)) coffrets.set(n, 0);
    if (m && tableau) coffrets.set(tableau, (coffrets.get(tableau) ?? 0) + m);
    switch (n.type) {
      case 'origine':
      case 'texte-libre':
      case 'courant':
      case 'cable':
      case 'compteur':
      case 'tableau':
        break;
      case 'disjoncteur':
        c.ajouter(
          'coffret',
          `disj:${q.poles}|${q.courbe}|${q.calibre}|${q.pouvoirCoupure}`,
          t('Disjoncteur {v}', { v: caracteristiques(n) }),
          1,
        );
        break;
      case 'differentiel': {
        const cle = `diff:${q.sensibilite}|${q.typeDiff}|${q.calibre}|${q.poles}|${vrai(q.disjoncteur) ? `${q.courbe}${q.calibreDisjoncteur}` : ''}`;
        // Sans son numéro (D1, D2…) : une ligne pour tous les mêmes.
        const v = caracteristiques(n, { repere: '' });
        c.ajouter(
          'coffret',
          [cle, vrai(q.selectif) ? 'S' : '', nb(q.pouvoirCoupure) > 0 ? `${nb(q.pouvoirCoupure)}kA` : ''].filter(Boolean).join('|'),
          vrai(q.disjoncteur) ? t('Disjoncteur différentiel {v}', { v }) : t('Interrupteur différentiel {v}', { v }),
          1,
          { cleAvant: cle },
        );
        break;
      }
      case 'fusible': {
        const cle = `fusible:${q.calibre}|${q.poles}`;
        const sorte = String(q.typeFusible ?? '').trim();
        c.ajouter('coffret', sorte && sorte !== 'gG' ? `${cle}|${sorte}` : cle, t('Fusible {v}', { v: caracteristiques(n) }), 1, {
          cleAvant: cle,
        });
        break;
      }
      case 'relais': {
        if (q.partie === 'contact') break;
        // Contacteur, télérupteur : ampérage et bobine reportés (point 5 du 15/12/2026). Sans eux, la clé
        // reste celle d'avant.
        const puissance = q.type === 'contacteur' || q.type === 'telerupteur';
        const calibre = puissance && nb(q.calibre) > 0 ? nb(q.calibre) : 0;
        const bobine = puissance && typeof q.bobine === 'string' ? q.bobine.trim() : '';
        const precisions = [calibre ? `${formatNombre(calibre)} A` : '', bobine ? t('bobine {v}', { v: bobine }) : ''].filter(Boolean);
        c.ajouter(
          domotique ? 'domotique' : 'commandes',
          `relais:${q.type}${precisions.length ? `|${calibre}|${bobine}` : ''}`,
          [
            (
              {
                telerupteur: t('Télérupteur modulaire'),
                minuterie: t('Minuterie modulaire'),
                horaire: t('Interrupteur horaire modulaire'),
                contacteur: t('Contacteur modulaire'),
                thermostat: t('Thermostat'),
                variateur: t('Variateur modulaire'),
                crepusculaire: t('Interrupteur crépusculaire'),
              } as Record<string, string>
            )[String(q.type)] ?? t('Relais modulaire'),
            ...precisions,
          ].join(', '),
          1,
        );
        break;
      }
      case 'barrette-terre': {
        c.ajouter('terre', 'barrette', t('Sectionneur de terre'), 1);
        // Longueur d'après le plan quand le coffret et la prise de terre y sont posés (longueursDuPlan).
        const terre = n.enfants.find((e) => e.type === 'terre');
        const plan = terre ? longueurs?.get(terre.id) : undefined;
        const designation = t('Conducteur de terre 16 mm² (piquets → sectionneur de terre → coffret)');
        if (plan === undefined) c.ajouter('terre', 'conducteur-terre', designation, 0, { quantite: null, unite: 'm' });
        else {
          const longueur = plan * (1 + reglages.margeCables / 100);
          c.estimer('conducteur-terre', longueur);
          c.ajouter('terre', 'conducteur-terre', designation, longueur, { unite: 'm', estime: true });
        }
        break;
      }
      case 'couteau-terre': {
        // Couteau posé hors du coffret : le sectionneur est déjà compté par la barrette de terre du schéma.
        let barrette = false;
        const voir = (x: Noeud) => {
          if (x.type === 'barrette-terre') barrette = true;
          x.enfants.forEach(voir);
        };
        voir(doc.schema);
        if (!barrette) c.ajouter('terre', 'barrette', t('Sectionneur de terre'), 1);
        break;
      }
      case 'liaison-equipotentielle': {
        // Un fil séparé du sectionneur de terre à chaque liaison posée sur le plan (longueursDuPlan),
        // 6 mm² au moins (RGIE Livre 1, 5.4.4.1). Vide si le coffret n'est pas posé.
        const plan = longueurs?.get(n.id);
        // Un collier de terre (collier métallique à vis serré sur le tuyau, le fil de terre vissé dessus) sur
        // chaque élément relié (sa demande du 14/12/2026), coffret posé ou non.
        c.ajouter('terre', 'colliers-equipotentiels', t('Collier de terre (liaison équipotentielle)'), 1);
        const designation = t('Fil vert-jaune 6 mm² (sectionneur de terre → liaisons équipotentielles)');
        if (plan === undefined) c.ajouter('terre', 'equipotentielles', designation, 0, { quantite: null, unite: 'm' });
        else {
          const longueur = plan * (1 + reglages.margeCables / 100);
          c.estimer('equipotentielles', longueur);
          c.ajouter('terre', 'equipotentielles', designation, longueur, { unite: 'm', estime: true });
        }
        break;
      }
      case 'terre':
        // Piquets posés en plus sur le plan (symboles libres) : ligne à part (demande du 15/12/2026), pas
        // mêlés à la prise de terre du schéma.
        if (!parent) c.ajouter('terre', 'piquets-terre', t('Piquet de terre (en plus de la prise de terre)'), 1);
        else {
          const type = doc.infos.reseau.priseTerre;
          c.ajouter('terre', 'prise-terre', t('Prise de terre : {type}', { type: type ? t(type) : t('à préciser') }), 1);
        }
        break;
      case 'prise': {
        const socles = Math.max(1, nb(q.nombre, 1));
        const triphasee = nb(q.phases, 1) > 1;
        const options = optionsPrise(q);
        if (vrai(q.dansTableau)) {
          c.ajouter('coffret', 'prise-modulaire', t('Prise modulaire pour coffret'), 1);
        } else if (triphasee) {
          const neutre = vrai(q.neutre) ? '3P+N+T' : '3P+T';
          const cle = `prise-tri:${neutre}:${vrai(q.semiEtanche)}`;
          const nom = [t('Prise triphasée {v}', { v: neutre }), vrai(q.semiEtanche) ? t('hermétique') : '', ...options.noms];
          c.ajouter('prises', cle + options.cle, nom.filter(Boolean).join(', '), 1, { cleAvant: cle });
        } else if (vrai(q.semiEtanche)) {
          // Prise hermétique (souvent extérieure) : la prise et son boîtier hermétique.
          const nom = [
            t('Prise hermétique (IP44)'),
            socles > 1 ? t('{n} socles', { n: socles }) : '',
            vrai(q.terre) ? '' : t('sans terre'),
            ...options.noms,
          ]
            .filter(Boolean)
            .join(', ');
          const cle = `prise-herm:${socles}:${vrai(q.terre)}`;
          c.ajouter('prises', cle + options.cle, nom, 1, { cleAvant: cle });
        } else {
          const genre = !vrai(q.terre) ? 'sans-terre' : vrai(q.enfant) ? 'terre-enfant' : 'terre';
          const nom = {
            'sans-terre': t('Prise sans terre'),
            'terre-enfant': t('Prise avec terre et protection enfant'),
            terre: t('Prise avec terre, sans protection enfant'),
          }[genre];
          // Avec interrupteur, verrouillage ou transformateur : un autre article, à la place d'un des socles
          // ordinaires, pas en plus (24/12/2026).
          const special = options.cle ? 1 : 0;
          if (options.cle === ':inter') {
            const terre = vrai(q.terre);
            const nomInter = [t('Prise avec interrupteur'), terre ? '' : t('sans terre')].filter(Boolean).join(', ');
            c.ajouter('prises', terre ? 'prise-inter' : 'prise-inter:sans-terre', nomInter, 1, { cleAvant: 'prise-inter' });
          } else if (special)
            c.ajouter('prises', `prise:${genre}${options.cle}`, [nom, ...options.noms].join(', '), 1, {
              cleAvant: nb(q.interrupteur) > 0 ? 'prise-inter' : `prise:${genre}`,
            });
          c.ajouter('prises', `prise:${genre}`, nom, socles - special);
          if (!enApparents(n)) boitier(c, choix, n, 'prise', socles);
        }
        break;
      }
      case 'prise-data': {
        // Selon ce qui est écrit dessus (16/12/2026 : la télévision, le téléphone ou la fibre étaient
        // comptés comme des prises RJ45).
        const texte = String(q.texte ?? '').trim();
        const sorte = /RJ ?45|UTP|FTP|STP|cat/i.test(texte)
          ? 'rj45'
          : /^TV/i.test(texte)
            ? 'tv'
            : /^T[EÉ]L/i.test(texte)
              ? 'tel'
              : /fibre|FO\b/i.test(texte)
                ? 'fibre'
                : 'data';
        c.ajouter(
          'prises',
          sorte === 'rj45' ? 'rj45' : `data:${sorte}`,
          {
            rj45: t('Prise informatique RJ45'),
            tv: t('Prise de télévision'),
            tel: t('Prise de téléphone'),
            fibre: t('Prise fibre optique'),
            data: t('Prise data'),
          }[sorte],
          1,
        );
        if (!enApparents(n)) boitier(c, choix, n, 'prise', 1);
        break;
      }
      case 'interrupteur':
        if (vrai(q.dansTableau)) {
          c.ajouter('coffret', 'inter-modulaire', t('Interrupteur modulaire'), 1);
          break;
        }
        {
          const cle = `inter:${q.type}|${q.poles}|${vrai(q.gradateur)}|${vrai(q.volets)}|${vrai(q.lampeTemoin)}|${vrai(q.lampeSignalisation)}|${vrai(q.tirette)}|${vrai(q.semiEtanche)}`;
          c.ajouter('commandes', vrai(q.ouvertureRetardee) ? `${cle}|retard` : cle, nomInterrupteur(q), 1, { cleAvant: cle });
        }
        if (!enApparents(n)) boitier(c, choix, n, 'commande', 1);
        break;
      case 'bouton-poussoir': {
        // Bouton posé seul sur le plan : le bouton de sonnette du tiroir « Sonnette et parlophone ».
        const sonnette = commandeSonnette(n) || libres.has(n.id);
        const suite = `${vrai(q.volets)}|${vrai(q.variateur)}|${nb(q.contacts, 1)}|${vrai(q.lampeTemoin)}|${vrai(q.semiEtanche)}`;
        const cle = `bp:${sonnette}|${suite}`;
        c.ajouter(sonnette ? 'sonnerie' : 'commandes', vrai(q.accesProtege) ? `${cle}|glace` : cle, nomBouton(q, sonnette), 1, {
          // « À raccorder » : compté comme bouton de sonnette avant le 24/12/2026.
          cleAvant: aRaccorder.has(n.id) ? `bp:true|${suite}` : cle,
        });
        if (!enApparents(n)) boitier(c, choix, n, 'commande', 1);
        break;
      }
      case 'detecteur-intrusion':
        c.ajouter(
          'securite',
          q.zone === 'barriere' ? 'appareil:barriere' : 'appareil:detecteur-mouvement',
          q.zone === 'barriere' ? t('Barrière infrarouge (alarme)') : t('Détecteur de mouvement (alarme)'),
          1,
        );
        break;
      case 'detecteur-mouvement':
        // Posé seul sur le plan : détecteur d'alarme (son câble va à la centrale, 16/12/2026). Depuis le
        // soir du 16/12, l'alarme a son propre symbole (detecteur-intrusion) ; ceux déjà posés restent comptés ici.
        if (libres.has(n.id)) c.ajouter('securite', 'appareil:detecteur-mouvement', t('Détecteur de mouvement (alarme)'), 1);
        else
          c.ajouter('commandes', 'detecteur', t('Détecteur de mouvement'), 1, {
            cleAvant: aRaccorder.has(n.id) ? 'appareil:detecteur-mouvement' : 'detecteur',
          });
        break;
      // Appareils d'alarme, d'incendie et caméras comptés aussi (sa demande du 16/12/2026).
      case 'contact-securite': {
        const noms: Record<string, string> = {
          mecanique: t('Contact mécanique'),
          sabotage: t('Contact de sabotage'),
          vibrant: t('Contact vibrant'),
          tapis: t('Tapis de pression'),
          decrochage: t('Contact de décrochage'),
        };
        c.ajouter('securite', `appareil:contact:${String(q.type)}`, noms[String(q.type)] ?? t('Contact magnétique'), 1);
        break;
      }
      case 'detecteur-vibrations':
        c.ajouter(
          'securite',
          `appareil:vibrations:${q.type === 'mecanique' ? 'mecanique' : 'verre'}`,
          q.type === 'mecanique' ? t('Détecteur de vibrations') : t('Détecteur de bris de verre'),
          1,
        );
        break;
      case 'codeur':
        c.ajouter('securite', 'appareil:codeur', t('Codeur (clavier d’alarme)'), 1);
        break;
      case 'detecteur-incendie': {
        const noms: Record<string, string> = {
          fumee: t('Détecteur de fumée'),
          flamme: t('Détecteur de flamme'),
          chaleur: t('Détecteur de chaleur'),
          gaz: t('Détecteur de gaz'),
          rayon: t('Détecteur par rayon (barrière)'),
          manuel: t("Déclencheur manuel d'alarme incendie"),
        };
        c.ajouter('securite', `appareil:incendie:${String(q.type)}`, noms[String(q.type)] ?? t('Détecteur d’incendie'), 1);
        break;
      }
      case 'camera': {
        const noms: Record<string, string> = { exterieur: t('Caméra extérieure'), dome: t('Caméra dôme') };
        c.ajouter('securite', `appareil:camera:${String(q.type)}`, noms[String(q.type)] ?? t('Caméra'), 1);
        break;
      }
      case 'point-lumineux':
        luminaire(q, c, Math.max(1, nb(q.nombre, 1)));
        break;
      case 'boite':
        // Boîte dessinée devant une cuisinière : c'est le boîtier de la cuisinière, déjà compté avec
        // elle (sa règle du 17/12/2026). De même devant une hotte : un boîtier, une sortie de câble et une plaque,
        // comptés avec la hotte, et devant un moteur de volet sans interrupteur : un boîtier, un obturateur
        // et une plaque simple, comptés avec le moteur (ses règles du 20/12/2026).
        if (n.enfants.some((e) => e.type === 'appareil' && p(e).type === 'cuisiniere')) break;
        {
          const seul = seulAuBout(n);
          // Cuisinière au bout d'un câble dessiné après sa boîte (20/12/2026).
          if (seul?.type === 'appareil' && p(seul).type === 'cuisiniere') break;
          if (seul && (estHotte(seul, pieces) || (seul.type === 'moteur' && amont(n)?.type !== 'interrupteur'))) break;
        }
        c.ajouter(
          'divers',
          vrai(q.derivation) ? 'boite-derivation' : 'boite',
          vrai(q.derivation) ? t('Boîte de dérivation') : t('Boîte de connexion'),
          1,
        );
        if (vrai(q.semiEtanche)) presseEtoupes(c, n, parent);
        break;
      case 'appareil':
      case 'chauffe-eau':
      case 'chauffage':
      case 'moteur':
      case 'chaudiere':
      case 'pompe':
        raccordement(n, parent, c, pieces, amont);
        break;
      case 'borne-recharge':
        c.ajouter('appareils', 'borne-recharge', t('Borne de recharge pour véhicule électrique'), 1);
        break;
      case 'source-sonore':
        if (q.type === 'sirene' && vrai(q.autonome)) {
          // Sirène extérieure sur batterie : un autre article que la sirène intérieure (16/12/2026).
          c.ajouter('securite', 'sonore:sirene-autonome', t('Sirène autonome (avec batterie)'), 1);
          break;
        }
        c.ajouter(
          // La sirène d'alarme avec l'alarme, pas avec la sonnette (16/12/2026).
          q.type === 'sirene' ? 'securite' : 'sonnerie',
          `sonore:${q.type}`,
          (
            { sonnette: t('Sonnette (carillon)'), vibreur: t('Vibreur'), trompe: t('Trompe'), sirene: t('Sirène') } as Record<
              string,
              string
            >
          )[String(q.type)] ?? t('Sonnette (carillon)'),
          1,
        );
        break;
      case 'transformateur':
        c.ajouter('sonnerie', 'transfo', t('Transformateur modulaire (sonnette)'), 1);
        break;
      case 'parlophone':
        if (q.type === 'numeroteur' && libres.has(n.id)) {
          c.ajouter('securite', 'appareil:numeroteur', t('Numéroteur téléphonique (transmetteur d’alarme)'), 1);
          break;
        }
        c.ajouter(
          'sonnerie',
          `parlophone:${q.type}`,
          (
            {
              // Interphone = l'appareil de la porte (on sonne et on parle, sans écran), moniteur = celui de
              // dedans, avec l'écran (sa réponse du 17/12/2026).
              interphone: t('Platine de rue de parlophone'),
              moniteur: t('Moniteur de parlophone (intérieur)'),
              numeroteur: t('Platine de rue à clavier'),
            } as Record<string, string>
          )[String(q.type)] ?? t('Parlophone'),
          1,
        );
        break;
      case 'gache':
        c.ajouter('sonnerie', 'gache', t('Gâche électrique'), 1);
        break;
      case 'module': {
        // Un article par nom et sorties (24/12/2026) ; le module ordinaire garde la clé d'avant.
        const nom = String(q.nom ?? '').trim();
        const sorties = (Array.isArray(q.sorties) ? q.sorties : []).map(String).join(', ');
        const ordinaire = (!nom || nom === 'Module domotique') && !sorties;
        c.ajouter(
          'domotique',
          ordinaire ? 'module:|' : `module:${nom.slice(0, 80)}|${sorties.slice(0, 100)}`,
          nomModule(n, nom, sorties),
          1,
          {
            cleAvant: 'module:|',
          },
        );
        break;
      }
      case 'parafoudre':
        c.ajouter('coffret', 'parafoudre', t('Parafoudre'), 1);
        break;
      case 'sectionneur-fusible':
        c.ajouter('coffret', 'sectionneur-fusible', t('Sectionneur à fusibles'), 1);
        break;
      case 'centrale':
        // Centrales et enregistreur vidéo : déjà comptés avec la sécurité (centrales()), pas une 2e fois
        // dans « Divers » (vu sur la maison complète d'essai du 17/12/2026).
        break;
      default: {
        // Autre symbole : son nom, compté tel quel.
        const props = Object.keys(n.proprietes)
          .filter((k) => !['nomCircuit', 'lettreFixe', 'adresse', 'nouvellePage'].includes(k))
          .sort();
        const cleDe = (cles: string[]) => `autre:${n.type}:${cles.map((k) => `${k}=${String(n.proprietes[k])}`).join('|')}`;
        const murale = commandeDomotiqueMurale(n);
        if (murale && !enApparents(n)) boitier(c, choix, n, murale, 1);
        // Les marques du plan (« à raccorder », relié à un interrupteur) ne font pas un autre article (24/12/2026).
        const cleAutre = cleDe(props.filter((k) => !['aRaccorder', 'ligneEnsemble', 'numeroCommande'].includes(k)));
        const nom = n.type === 'panneau-solaire' ? t(typeElement(n.type)?.nom ?? '') : nomPrecis(n);
        c.ajouter('divers', cleAutre, nom, 1, { cleAvant: cleDe(props) });
      }
    }
  }

  // Coffret : nombre de rangées d'après la largeur des appareils, avec la réserve.
  for (const [tableau, m] of coffrets) {
    const rangees = Math.max(1, Math.ceil((m * (1 + reglages.reserveCoffret / 100)) / reglages.modulesParRangee));
    const nom = String(tableau.proprietes.nomCoffret || tableau.proprietes.marque || '').trim();
    const occupes = m ? t('{n} modules occupés', { n: formatNombre(m) }) : t('largeur des appareils pas connue, à vérifier');
    c.ajouter(
      'coffret',
      `coffret:${tableau.id}`,
      t('Coffret de {r} rangée(s) de {m} modules', { r: rangees, m: reglages.modulesParRangee }),
      1,
      { estime: true, note: nom ? deuxPoints(nom, occupes) : occupes },
    );
    // Goulotte du coffret, du sol au plafond, seulement si elle est choisie (sa demande du 20/12/2026).
    // Hauteur entière, sans retirer celle du coffret : toujours compter plus gros.
    const goulotte = tableau.proprietes.goulotte;
    if (goulotte === 'normale' || goulotte === 'profonde') {
      const longueur = reglages.hauteurPlafond;
      c.ajouter(
        'goulottes',
        `goulotte-coffret:${goulotte}`,
        goulotte === 'profonde'
          ? t('Goulotte de coffret profonde (environ 100 mm ; type Legrand, OBO)')
          : t('Goulotte de coffret normale (environ 60 mm ; type Legrand, OBO)'),
        longueur,
        { unite: 'm', estime: true, note: t('du sol au plafond, {l} m par coffret', { l: formatNombre(longueur) }) },
      );
    }
    if (!m) continue;
    c.ajouter('coffret', 'peigne', t('Barrette de pontage (une par rangée)'), rangees, { estime: true });
    // Obturateurs de barrette de pontage : les places libres du coffret à fermer (point 9 du 15/12/2026,
    // nom qu'il emploie redit le 17/12/2026).
    const libres = rangees * reglages.modulesParRangee - Math.ceil(m);
    // Une ligne par coffret, comme le coffret lui-même.
    const place = t('places libres : {r} rangée(s) de {m} modules, {o} occupés', {
      r: rangees,
      m: reglages.modulesParRangee,
      o: formatNombre(m),
    });
    c.ajouter('coffret', `obturateurs:${tableau.id}`, t('Obturateurs pour barrette de pontage'), libres, {
      estime: true,
      note: nom ? deuxPoints(nom, place) : place,
    });
  }
  // Pontages du coffret en H07V-K, l'ancien VOBst (nom changé le 20/12/2026 ; demande de l'auteur du 10/12/2026) : de la tête du coffret à chaque
  // différentiel, un fil par pôle d'environ 50 cm, à la section du câble qui alimente le coffret.
  const parents = new Map(liste.map((x) => [x.n, x.parent] as const));
  const filsParSection = new Map<number, number>();
  for (const tableau of coffrets.keys()) {
    const diffs = liste.filter((x) => x.tableau === tableau && x.n.type === 'differentiel');
    if (!diffs.length) continue;
    let alim = parents.get(tableau);
    while (alim && alim.type !== 'cable') alim = parents.get(alim);
    const section = alim ? nb(p(alim).section) : 0;
    const fils = diffs.reduce((total, x) => total + Math.max(2, nb(p(x.n).poles, 2)), 0);
    filsParSection.set(section, (filsParSection.get(section) ?? 0) + fils);
  }
  for (const [section, fils] of filsParSection) {
    const cle = `pontage:${section || '?'}`;
    c.ajouter('coffret', cle, t('Fil de pontage H07V-K (VOBST)'), fils * 0.5, {
      unite: 'm',
      estime: true,
      // Section à déterminer par l'installateur (demande du 15/12/2026) ; celle de la colonne pour repère.
      note: section
        ? t('{n} fils d’environ 50 cm ; section à déterminer par l’installateur (colonne en {s} mm²)', {
            n: fils,
            s: formatNombre(section),
          })
        : t('{n} fils d’environ 50 cm ; section à déterminer par l’installateur', { n: fils }),
    });
    c.estimer(cle, fils * 0.5);
  }

  // Fournitures (demande de l'auteur du 10/12/2026) : plâtre et mortier sans quantité (on ne sait pas la
  // mesurer), une boîte de vis et une de chevilles.
  if ([...c.lignes.keys()].some((k) => /^boitier-(prise|commande)(:(normale|moyenne|profonde|petite))?$/.test(k))) {
    c.ajouter('divers', 'platre', t('Plâtre'), 0, { quantite: null, note: t('quantité à remplir') });
    c.ajouter('divers', 'mortier', t('Mortier'), 0, { quantite: null, note: t('quantité à remplir') });
  }
  if (c.lignes.size) {
    // Fournitures en plusieurs tailles (points 10 et 20 du 15/12/2026). Vis et chevilles gardent leur clé
    // d'avant : une quantité tapée à la main dans un ancien dossier reste.
    for (const f of choix.fournitures) {
      if (f.quantite !== null && f.quantite <= 0) continue;
      const cle = f.id === 'vis' || f.id === 'chevilles' ? f.id : `fourniture:${f.id}`;
      const designation = [nomFourniture(f).trim() || t('Fourniture'), tailleFourniture(f).trim()].filter(Boolean).join(', ');
      c.ajouter('divers', cle, designation, f.quantite ?? 0, {
        estime: true,
        unite: f.unite,
        ...(f.quantite === null ? { quantite: null } : {}),
      });
    }
  }

  const schemaEtLibres = liste.map((x) => x.n);
  boitiersApparents(doc, liste, c, choix, 1 + reglages.margeCables / 100);
  plaques(doc, schemaEtLibres, c, choix);
  cables(liste, longueurs, reglages, pont?.cable, c, doc, choix, apparents);
  centrales(doc, longueurs, reglages, c, choix);
  // « Toujours compter plus gros » : part estimée arrondie au-dessus (tube rigide : barres entières).
  for (const [cle, estimee] of c.partEstimee) {
    const l = c.lignes.get(cle);
    if (!l || l.quantite === null) continue;
    const pas = cle.startsWith('tube-rigide:') ? reglages.longueurTube : reglages.arrondiMetres;
    const exacte = Math.max(0, l.quantite - estimee);
    l.quantite = Math.round((exacte + Math.ceil(estimee / pas - 1e-9) * pas) * 100) / 100;
  }
  // Câble dont aucun tronçon n'a de longueur connue : quantité vide, à remplir.
  for (const [cle, manque] of c.manquants) {
    const l = c.lignes.get(cle);
    if (l && manque && !l.quantite) l.quantite = null;
  }

  const ordre = Object.keys(CATEGORIES_METRE);
  // Le coffret et le pont de colonne en tête de leur catégorie.
  const enTete = (l: LigneMetre) => (l.cle.startsWith('coffret:') || l.cle === 'pont-colonne' ? 0 : 1);
  return [...c.lignes.values()]
    .filter((l) => l.quantite === null || l.quantite > 0)
    .sort(
      (a, b) =>
        ordre.indexOf(a.categorie) - ordre.indexOf(b.categorie) ||
        enTete(a) - enTete(b) ||
        a.designation.localeCompare(b.designation, 'fr', { numeric: true }),
    );
}

export interface LigneFinale extends LigneMetre {
  /** Quantité, désignation ou unité changée à la main. */
  main?: boolean;
  /** Ce que l'estimation disait, si la désignation ou l'unité a été changée. */
  designationEstimee?: string;
  uniteEstimee?: UniteMetre;
  /** Ligne ajoutée à la main (identifiant). */
  ajout?: string;
  /** Article coché dans le catalogue (clé). */
  catalogue?: string;
  /** Autre taille de cet article (identifiant). */
  autre?: string;
  /** Remarque tapée dans l'aperçu du PDF (remplace celle du programme). */
  remarqueTapee?: string;
}

/** « Gaine thermorétractable, 6 mm » : nom de l'article et taille tapée sous l'article coché. */
export const avecTaille = (nom: string, taille?: string, precision?: string): string =>
  [nom, taille?.trim(), precision?.trim()].filter(Boolean).join(', ');

/**
 * Changements d'un dossier d'avant le 24/12/2026, remis sur les nouvelles clés : des lignes qui réunissaient des
 * articles différents ont été séparées. Un changement va à la ligne dont la ligne réunie portait le nom ; une ligne
 * retirée retire toutes celles qu'elle réunissait. Une clé encore utilisée ne bouge pas. Une seule fois par dossier
 * (versionCles), au premier changement : ensuite, rien ne passe d'un article à un autre.
 */
export function clesAJour(m: MetreDossier, estimer: () => readonly LigneMetre[]): MetreDossier {
  if (m.versionCles === 2) return m;
  const CHAMPS = ['quantites', 'designations', 'unites', 'remarques'] as const;
  const res: MetreDossier = { ...m, versionCles: 2 };
  if (!m.retirees?.length && !CHAMPS.some((k) => Object.keys(m[k] ?? {}).length)) return res;
  const lignes = estimer();
  const actuelles = new Set(lignes.map((l) => l.cle));
  const changees = lignes.filter((l) => l.cleAvant && !actuelles.has(l.cleAvant));
  for (const champ of CHAMPS) {
    const avant = m[champ] as Record<string, unknown> | undefined;
    if (!avant) continue;
    const suite = { ...avant };
    for (const l of changees) {
      if (!l.avantPremier || !(l.cleAvant! in suite) || l.cle in suite) continue;
      suite[l.cle] = suite[l.cleAvant!];
      delete suite[l.cleAvant!];
    }
    Object.assign(res, { [champ]: suite });
  }
  if (m.retirees) {
    // « Prise avec interrupteur » était comptée en plus de la prise : retirée, elle ne cachait qu'un double.
    const suite = m.retirees
      .filter((k) => k !== 'prise-inter')
      .flatMap((k) => {
        const lignesDeK = changees.filter((l) => l.cleAvant === k).map((l) => l.cle);
        return lignesDeK.length ? lignesDeK : [k];
      });
    // Dossier repris une seconde fois (champ perdu par une ancienne version) : jamais deux fois la même.
    res.retirees = [...new Set(suite)];
  }
  return res;
}

/** Métré final : l'estimation, avec ce que l'utilisateur a changé, retiré ou ajouté. Les lignes retirées sont à part. */
export function metreFinal(estime: readonly LigneMetre[], m: MetreDossier = {}): { lignes: LigneFinale[]; retirees: LigneMetre[] } {
  const retirees = new Set(m.retirees ?? []);
  const lignes: LigneFinale[] = [];
  for (const l of estime) {
    if (retirees.has(l.cle)) continue;
    const q = m.quantites && l.cle in m.quantites ? m.quantites[l.cle]! : undefined;
    const nom = m.designations?.[l.cle];
    const unite = m.unites?.[l.cle];
    const f: LigneFinale = { ...l };
    if (q !== undefined) f.quantite = q;
    if (nom !== undefined && nom !== l.designation) Object.assign(f, { designation: nom, designationEstimee: l.designation });
    if (unite !== undefined && unite !== l.unite) Object.assign(f, { unite, uniteEstimee: l.unite });
    if (q !== undefined || f.designationEstimee !== undefined || f.uniteEstimee !== undefined) f.main = true;
    lignes.push(f);
  }
  // Petit matériel coché : dans sa famille, après ce qui est compté (tri stable par famille).
  for (const [cle, choix] of Object.entries(m.catalogue ?? {})) {
    const a = ARTICLES_CATALOGUE.get(cle);
    if (!a) continue;
    lignes.push({
      cle: `catalogue:${cle}`,
      categorie: a.categorie,
      designation: choix.designation ?? avecTaille(t(a.nom), choix.taille, choix.precision),
      quantite: choix.quantite ?? null,
      unite: choix.unite ?? a.unite,
      catalogue: cle,
    });
    for (const x of choix.autres ?? [])
      lignes.push({
        cle: `catalogue:${cle}:${x.id}`,
        categorie: a.categorie,
        designation: x.designation || avecTaille(t(a.nom), x.taille, x.precision),
        quantite: x.quantite,
        unite: x.unite,
        catalogue: cle,
        autre: x.id,
      });
  }
  const ligneAjoutee = (a: AjoutMetre, categorie: CategorieMetre): LigneFinale => ({
    cle: `ajout:${a.id}`,
    categorie,
    designation: a.designation,
    quantite: a.quantite,
    unite: a.unite,
    ajout: a.id,
  });
  // Article écrit dans une famille du petit matériel : avec ceux de sa famille (20/12/2026).
  const familleDe = (a: AjoutMetre) => CATALOGUE.find((g) => g.titre === a.famille)?.categorie;
  for (const a of m.ajouts ?? []) {
    const categorie = familleDe(a);
    if (categorie) lignes.push(ligneAjoutee(a, categorie));
  }
  const ordre = Object.keys(CATEGORIES_METRE);
  lignes.sort((x, y) => ordre.indexOf(x.categorie) - ordre.indexOf(y.categorie));
  for (const a of m.ajouts ?? []) if (!familleDe(a)) lignes.push(ligneAjoutee(a, 'ajouts'));
  for (const l of lignes) if (m.remarques && l.cle in m.remarques) l.remarqueTapee = m.remarques[l.cle]!;
  return { lignes, retirees: estime.filter((l) => retirees.has(l.cle)) };
}

/**
 * Réglages complétés et ramenés dans des limites raisonnables : un 0 tapé (ou « 0 » en tapant « 0,5 »)
 * ne doit jamais donner une division par zéro ni une liste absurde.
 */
export function reglagesSurs(r: Partial<ReglagesMetre> = {}): ReglagesMetre {
  const x = { ...REGLAGES_METRE, ...r };
  const borne = (v: number, min: number, max: number) => Math.min(max, Math.max(min, Number.isFinite(v) ? v : min));
  return {
    hauteurPlafond: borne(x.hauteurPlafond, 1.5, 10),
    epaisseurPlancher: borne(x.epaisseurPlancher, 0, 2),
    margeCables: borne(x.margeCables, 0, 200),
    modulesParRangee: Math.round(borne(x.modulesParRangee, 6, 48)),
    reserveCoffret: borne(x.reserveCoffret, 0, 200),
    ecartAttaches: borne(x.ecartAttaches, 0.1, 5),
    longueurTube: borne(x.longueurTube, 0.5, 10),
    bornesParBoite: Math.round(borne(x.bornesParBoite, 0, 20)),
    arrondiMetres: borne(x.arrondiMetres, 0.5, 100),
    surfaceEtageNormal: borne(x.surfaceEtageNormal, 10, 1000),
    largeurPorte: borne(x.largeurPorte, 50, 150),
  };
}

/** Nombre gardé dans un dossier : au-delà, il est laissé de côté à l'ouverture (et refusé à la frappe). */
export const nombreGarde = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x) && x >= 0 && x < 1e7;
/** Longueur la plus grande d'une désignation. */
export const NOM_MAX = 500;

/** Relecture prudente du métré gardé dans un dossier : ce qui est abîmé est laissé de côté. */
export function lireMetre(v: unknown): MetreDossier | undefined {
  if (!v || typeof v !== 'object') return undefined;
  const o = v as Record<string, unknown>;
  const res: MetreDossier = {};
  const nombre = nombreGarde;
  if (o.reglages && typeof o.reglages === 'object') {
    const r: Partial<ReglagesMetre> = {};
    for (const cle of Object.keys(REGLAGES_METRE) as (keyof ReglagesMetre)[]) {
      const x = (o.reglages as Record<string, unknown>)[cle];
      if (nombre(x)) r[cle] = x as number;
    }
    if (Object.keys(r).length) res.reglages = r;
  }
  if (o.choix && typeof o.choix === 'object') {
    const x = o.choix as Record<string, unknown>;
    const ch: Partial<ChoixMetre> = {};
    const boite = (v: unknown) => (TYPES_BOITE as readonly unknown[]).includes(v);
    const sens = (v: unknown) => v === 'horizontale' || v === 'verticale';
    if (boite(x.boitePrises)) ch.boitePrises = x.boitePrises as TypeBoite;
    if (boite(x.boiteCommandes)) ch.boiteCommandes = x.boiteCommandes as TypeBoite;
    if (sens(x.plaquePrises)) ch.plaquePrises = x.plaquePrises as SensPlaque;
    if (sens(x.plaqueCommandes)) ch.plaqueCommandes = x.plaqueCommandes as SensPlaque;
    if (sens(x.plaqueMixte)) ch.plaqueMixte = x.plaqueMixte as SensPlaque;
    if (typeof x.cablesSousTube === 'boolean') ch.cablesSousTube = x.cablesSousTube;
    if (x.cableIncendie === 'tggf' || x.cableIncendie === 'alarme') ch.cableIncendie = x.cableIncendie;
    if ((CATEGORIES_UTP as readonly unknown[]).includes(x.categorieUtp)) ch.categorieUtp = x.categorieUtp as CategorieUtp;
    if (x.utpSansCentrale === 'coffret' || x.utpSansCentrale === 'centrale') ch.utpSansCentrale = x.utpSansCentrale;
    if (x.cheminCables === 'court' || x.cheminCables === 'murs') ch.cheminCables = x.cheminCables;
    if (x.ordreCables === 'proche' || x.ordreCables === 'numeros') ch.ordreCables = x.ordreCables;
    if (x.passageCables === 'plafond' || x.passageCables === 'sol') ch.passageCables = x.passageCables;
    if ((SECTIONS_ALIM_CENTRALES as readonly unknown[]).includes(x.sectionAlimCentrales))
      ch.sectionAlimCentrales = x.sectionAlimCentrales as SectionAlimCentrales;
    if (Array.isArray(x.fournitures))
      ch.fournitures = x.fournitures
        .filter((f): f is Record<string, unknown> => !!f && typeof f === 'object')
        .map((f) => ({
          id: typeof f.id === 'string' && f.id ? f.id.slice(0, 100) : Math.random().toString(36).slice(2),
          nom: typeof f.nom === 'string' ? f.nom.slice(0, NOM_MAX) : '',
          taille: typeof f.taille === 'string' ? f.taille.slice(0, 200) : '',
          quantite: f.quantite === null || nombre(f.quantite) ? (f.quantite as number | null) : null,
          unite: uniteSure(f.unite),
          ...((SORTES_BORNE as readonly unknown[]).includes(f.borne) ? { borne: f.borne as SorteBorne } : {}),
        }))
        .slice(0, 200);
    if (Object.keys(ch).length) res.choix = ch;
  }
  if (o.quantites && typeof o.quantites === 'object') {
    const q: Record<string, number | null> = {};
    for (const [cle, x] of Object.entries(o.quantites as Record<string, unknown>).slice(0, 5000))
      if (x === null || nombre(x)) q[cle] = x as number | null;
    if (Object.keys(q).length) res.quantites = q;
  }
  if (o.designations && typeof o.designations === 'object') {
    const n: Record<string, string> = {};
    for (const [cle, x] of Object.entries(o.designations as Record<string, unknown>).slice(0, 5000))
      if (typeof x === 'string') n[cle] = x.slice(0, NOM_MAX);
    if (Object.keys(n).length) res.designations = n;
  }
  if (o.unites && typeof o.unites === 'object') {
    const u: Record<string, UniteMetre> = {};
    for (const [cle, x] of Object.entries(o.unites as Record<string, unknown>).slice(0, 5000))
      if (typeof x === 'string') u[cle] = uniteSure(x);
    if (Object.keys(u).length) res.unites = u;
  }
  if (o.catalogue && typeof o.catalogue === 'object') {
    const c: Record<string, ChoixCatalogue> = {};
    for (const [cle, x] of Object.entries(o.catalogue as Record<string, unknown>)) {
      if (!ARTICLES_CATALOGUE.has(cle) || !x || typeof x !== 'object') continue;
      const v = x as Record<string, unknown>;
      const choix: ChoixCatalogue = {};
      if (typeof v.designation === 'string') choix.designation = v.designation.slice(0, NOM_MAX);
      if (v.quantite === null || nombre(v.quantite)) choix.quantite = v.quantite as number | null;
      if (typeof v.unite === 'string') choix.unite = uniteSure(v.unite);
      if (typeof v.taille === 'string' && v.taille) choix.taille = v.taille.slice(0, 200);
      if (typeof v.precision === 'string' && v.precision) choix.precision = v.precision.slice(0, 300);
      if (Array.isArray(v.autres))
        choix.autres = v.autres
          .filter((x): x is Record<string, unknown> => !!x && typeof x === 'object')
          .map((x) => ({
            id: typeof x.id === 'string' && x.id ? x.id.slice(0, 100) : Math.random().toString(36).slice(2),
            designation: typeof x.designation === 'string' ? x.designation.slice(0, NOM_MAX) : '',
            ...(typeof x.taille === 'string' && x.taille ? { taille: x.taille.slice(0, 200) } : {}),
            ...(typeof x.precision === 'string' && x.precision ? { precision: x.precision.slice(0, 300) } : {}),
            quantite: x.quantite === null || nombre(x.quantite) ? (x.quantite as number | null) : null,
            unite: uniteSure(x.unite),
          }))
          .slice(0, 100);
      c[cle] = choix;
    }
    if (Object.keys(c).length) res.catalogue = c;
  }
  if (Array.isArray(o.retirees)) {
    const r = o.retirees.filter((x): x is string => typeof x === 'string').slice(0, 5000);
    if (r.length) res.retirees = r;
  }
  if (o.remarques && typeof o.remarques === 'object' && !Array.isArray(o.remarques)) {
    const r = Object.fromEntries(
      Object.entries(o.remarques as Record<string, unknown>)
        .filter((e): e is [string, string] => typeof e[1] === 'string')
        .slice(0, 5000)
        .map(([k, v]) => [k.slice(0, 200), v.slice(0, 500)]),
    );
    if (Object.keys(r).length) res.remarques = r;
  }
  if (o.dimensions && typeof o.dimensions === 'object') {
    const d = o.dimensions as Record<string, unknown>;
    const nombreOuVide = (x: unknown) => (nombre(x) ? (x as number) : null);
    if (d.mode === 'auto' || d.mode === 'surface' || d.mode === 'pieces' || d.mode === 'plan' || d.mode === 'normale') {
      const dim: DimensionsMaison = { mode: d.mode };
      if (d.surface !== undefined) dim.surface = nombreOuVide(d.surface);
      if (Array.isArray(d.pieces))
        dim.pieces = d.pieces
          .filter((x): x is Record<string, unknown> => !!x && typeof x === 'object')
          .map((x) => ({
            id: typeof x.id === 'string' && x.id ? x.id : Math.random().toString(36).slice(2),
            nom: typeof x.nom === 'string' ? x.nom.slice(0, 200) : '',
            longueur: nombreOuVide(x.longueur),
            largeur: nombreOuVide(x.largeur),
          }))
          .slice(0, NOM_MAX);
      res.dimensions = dim;
    }
  }
  if (Array.isArray(o.ajouts)) {
    const a = o.ajouts
      .filter((x): x is Record<string, unknown> => !!x && typeof x === 'object')
      .map((x) => ({
        id: typeof x.id === 'string' && x.id ? x.id : Math.random().toString(36).slice(2),
        designation: typeof x.designation === 'string' ? x.designation.slice(0, NOM_MAX) : '',
        quantite: x.quantite === null || nombre(x.quantite) ? (x.quantite as number | null) : null,
        unite: uniteSure(x.unite),
        ...(typeof x.famille === 'string' && x.famille ? { famille: x.famille.slice(0, 100) } : {}),
      }))
      .slice(0, 2000);
    if (a.length) res.ajouts = a;
  }
  if (!Object.keys(res).length) return undefined;
  if (o.versionCles === 2) res.versionCles = 2;
  return res;
}

/**
 * Alarme, incendie, réseau (décisions de l'auteur du 16/12/2026) : chaque centrale et
 * enregistreur vidéo posé sur le plan, le câble des points posés sur le plan seuls, mesuré par
 * longueursDuPlan depuis la centrale la plus proche (un câble par point, en étoile) : câble alarme
 * pour l'alarme, TGGF d'office ou câble alarme pour l'incendie, UTP pour les prises RJ45 et les
 * caméras (catégorie 5 d'office). Sans centrale posée : depuis le coffret, dit dans la remarque.
 * Liaisons entre centrales (si elles sont dites) et alimentation de chaque centrale en 3G depuis le
 * coffret. Longueur inconnue (rien de posé pour partir, plan sans échelle) : vide.
 */
function centrales(
  doc: DocumentUnipos,
  longueurs: LongueursPlan | undefined,
  reglages: ReglagesMetre,
  c: Comptes,
  choix: ChoixMetre,
): void {
  const NOMS: Record<SystemeCentrale | 'video', () => string> = {
    alarme: () => t('Centrale d’alarme'),
    incendie: () => t('Centrale incendie'),
    reseau: () => t('Centrale RJ45'),
    video: () => t('Enregistreur vidéo'),
  };
  const utp = { cle: `cable-utp:${choix.categorieUtp}`, designation: t('Câble UTP catégorie {c}', { c: choix.categorieUtp }) };
  const alarme = { cle: 'cable-alarme', designation: t('Câble alarme') };
  const nombreDe = (s: SystemeCentrale | 'video') =>
    doc.plan.libres.filter((n) => n.type === 'centrale' && systemeCentrale(n) === s).length;
  const metres = (cle: string, designation: string, plan: number | undefined, note?: string) => {
    const deja = c.lignes.get(cle);
    if (deja && (deja.quantite === null) !== (plan === undefined)) {
      // Une partie mesurée, l'autre pas : la somme connue reste, et la remarque le dit (24/12/2026).
      if (plan !== undefined) {
        const longueur = plan * (1 + reglages.margeCables / 100);
        c.estimer(cle, longueur);
        Object.assign(deja, { quantite: longueur, estime: true });
      }
      const parties = [t('Longueur incomplète'), ...(deja.note?.split(' ; ') ?? []), note ?? ''].filter(Boolean);
      deja.note = [...new Set(parties)].join(' ; ');
      return;
    }
    if (plan === undefined) {
      c.ajouter('cables', cle, designation, 0, { quantite: null, unite: 'm', ...(note ? { note } : {}) });
      return;
    }
    const longueur = plan * (1 + reglages.margeCables / 100);
    c.estimer(cle, longueur);
    c.ajouter('cables', cle, designation, longueur, { unite: 'm', estime: true, ...(note ? { note } : {}) });
  };
  const desCircuits = pointsFaiblesDesCircuits(doc);
  for (const systeme of SYSTEMES_CENTRALE) {
    const nombre = nombreDe(systeme);
    if (nombre)
      c.ajouter('securite', `centrale:${systeme}`, NOMS[systeme](), nombre, {
        ...(longueurs?.has(`centrales:${systeme}:liaison-a-preciser`)
          ? { note: t('Liaison entre les centrales à préciser (propriétés d’une centrale du plan)') }
          : {}),
      });
    const enregistreurs = systeme === 'reseau' ? nombreDe('video') : 0;
    if (enregistreurs) c.ajouter('securite', 'centrale:video', NOMS.video(), enregistreurs);
    const points = [...doc.plan.libres, ...desCircuits].filter((n) => systemeDuPoint(n) === systeme).length;
    if (!points && !(enregistreurs && nombre)) continue;
    const { cle, designation } =
      systeme === 'reseau'
        ? utp
        : systeme === 'incendie' && choix.cableIncendie === 'tggf'
          ? { cle: 'cable-incendie:tggf', designation: t('Câble TGGF (détecteurs incendie)') }
          : alarme;
    // Sa demande du 20/12/2026 : sans centrale RJ45, l'utilisateur peut refuser la mesure depuis le coffret.
    if (systeme === 'reseau' && !nombre && choix.utpSansCentrale === 'centrale' && longueurs?.has('centrales:reseau:coffret')) {
      metres(cle, designation, undefined, t('Posez la centrale RJ45 sur le plan pour mesurer ces câbles'));
      continue;
    }
    const note = nombre
      ? undefined
      : longueurs?.has(`centrales:${systeme}:alarme`)
        ? t('{centrale} pas posée sur le plan : mesuré depuis la centrale d’alarme', { centrale: NOMS[systeme]() })
        : longueurs?.has(`centrales:${systeme}:coffret`)
          ? t('{centrale} pas posée sur le plan : mesuré depuis le coffret', { centrale: NOMS[systeme]() })
          : longueurs?.has(`centrales:${systeme}`)
            ? undefined
            : t('{centrale} pas posée sur le plan', { centrale: NOMS[systeme]() });
    const angle = longueurs?.has(`${ANGLE_DROIT}porte:centrales:${systeme}`)
      ? t('Mesuré en partie à angle droit : une porte manque sur le plan')
      : '';
    metres(cle, designation, longueurs?.get(`centrales:${systeme}`), [note, angle].filter(Boolean).join(' ; ') || undefined);
  }
  // Liaisons entre centrales : ajoutées aux mêmes lignes de câble.
  const liaisonAlarme = longueurs?.get('centrales:liaison:alarme');
  if (liaisonAlarme) metres(alarme.cle, alarme.designation, liaisonAlarme);
  const liaisonUtp = longueurs?.get('centrales:liaison:utp');
  if (liaisonUtp) metres(utp.cle, utp.designation, liaisonUtp);
  // Alimentation de chaque centrale depuis le coffret.
  if (SYSTEMES_CENTRALE.some((s) => nombreDe(s)))
    metres(
      `cable-alim-centrales:${choix.sectionAlimCentrales}`,
      t('Câble 3G{s} (alimentation des centrales)', { s: choix.sectionAlimCentrales }),
      longueurs?.get('centrales:alimentation'),
      longueurs?.has('centrales:alimentation') ? undefined : t('Coffret pas posé sur le plan'),
    );
  // Sonnette, parlophone et gâche posés seuls sur le plan (17/12/2026) : 3G1,5 de la sonnette depuis
  // l'interrupteur le plus proche, UTP des boutons de sonnette, du parlophone et de la gâche.
  const libres = doc.plan.libres;
  if (libres.some((n) => n.type === 'source-sonore' && n.proprietes.type !== 'sirene'))
    metres(
      'cable-sonnette:1,5',
      t('Câble 3G1,5 (alimentation de la sonnette)'),
      longueurs?.get('sonnerie:alimentation'),
      longueurs?.has('sonnerie:sans-interrupteur') ? t('Aucun interrupteur posé sur le plan') : undefined,
    );
  const utpSonnerie = longueurs?.get('sonnerie:utp');
  if (utpSonnerie !== undefined) metres(utp.cle, utp.designation, utpSonnerie);
  // Des longueurs déjà sur la ligne UTP : gardées, la remarque dit ce qui manque.
  else if (longueurs?.has('sonnerie:sans-coffret')) metres(utp.cle, utp.designation, undefined, t('Coffret pas posé sur le plan'));
}
