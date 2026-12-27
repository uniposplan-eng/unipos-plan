// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Plan de position : une ou plusieurs pages (une par étage, par exemple). Chaque page porte
// des éléments de construction (murs, portes, fenêtres…) et les symboles placés.
//
// Toutes les mesures sont en mm réels, l'axe y descend (comme à l'écran). Un symbole placé
// ne copie rien du schéma : il garde seulement l'identifiant du nœud (lien automatique).

import { nouvelId } from './document';
import type { Noeud } from './types';
import { t } from '../langues';

export interface Point {
  x: number;
  y: number;
}

/** Épaisseurs de mur proposées (mm), comme dans Trikker ; toute autre valeur peut être tapée. */
export const EPAISSEURS_MUR = [50, 100, 200] as const;

/** double : deux battants qui s'ouvrent depuis chaque bout (porte d'entrée, porte-fenêtre). */
export type ModelePorte = 'pivotante' | 'double' | 'coulissante' | 'aucune';

export type ElementPlan =
  /** Mur droit, ou rond quand `fleche` ≠ 0 (écart du milieu de l'arc, positif à gauche de p1 → p2). */
  | { id: string; type: 'mur'; p1: Point; p2: Point; epaisseur: number; fleche: number }
  /** Ouvertures (fenêtre, porte, porte de garage) : `fleche` ≠ 0 quand elles suivent un mur rond. */
  | { id: string; type: 'fenetre'; p1: Point; p2: Point; epaisseur: number; fleche?: number }
  | {
      id: string;
      type: 'porte';
      p1: Point;
      p2: Point;
      epaisseur: number;
      modele: ModelePorte;
      /** Côté des charnières (ou du coulissement) : à droite ou à gauche en entrant. */
      sens: 'droite' | 'gauche';
      /** Ouverture de l'autre côté du mur. */
      retournee: boolean;
      fleche?: number;
    }
  | { id: string; type: 'garage'; p1: Point; p2: Point; epaisseur: number; retournee: boolean; fleche?: number }
  /** Escalier droit : de p1 (bas) à p2 (haut), largeur en mm. */
  | { id: string; type: 'escalier'; p1: Point; p2: Point; largeur: number }
  /** Escalier tournant (colimaçon) : centre et rayon extérieur. */
  | { id: string; type: 'escalier-tournant'; centre: Point; rayon: number; sensHoraire: boolean }
  | { id: string; type: 'rectangle'; centre: Point; largeur: number; hauteur: number; angle: number }
  /** Zone colorée (pièce, local…), transparence de 0 (opaque) à 100 (invisible). */
  | {
      id: string;
      type: 'zone';
      centre: Point;
      largeur: number;
      hauteur: number;
      angle: number;
      couleur: string;
      transparence: number;
    }
  | { id: string; type: 'ligne'; p1: Point; p2: Point; epaisseur: number; couleur: string }
  /** Cote : distance entre p1 et p2, décalée de `decalage` (mm, positif à gauche). */
  | {
      id: string;
      type: 'cote';
      p1: Point;
      p2: Point;
      decalage: number;
      unite: 'mm' | 'cm' | 'm';
      avecUnite: boolean;
      /** Texte imposé (« Valeur fixe ») ; vide = longueur mesurée. */
      valeurFixe: string;
    }
  | {
      id: string;
      type: 'texte';
      position: Point;
      texte: string;
      taille: 1 | 2 | 3;
      angle: number;
      /** Taille un peu réduite (0 à 1) : nom traduit d'un exemple, pas plus large que le français. */
      reduction?: number;
      /**
       * Nom d'une pièce mesurée sur place (13/12/2026) : longueur et largeur en mètres, l'ordre
       * importe peu. Donne l'échelle d'un plan dessiné à main levée pour le métré ; rien n'est dessiné.
       */
      longueur?: number;
      largeur?: number;
      /**
       * Pièce posée en apparent (point 7 du 15/12/2026, clic droit sur son nom) : tubes, manchons et
       * attaches comptés pour les câbles de cette pièce. Absent : encastré (d'office). Rien n'est dessiné.
       */
      apparent?: boolean;
    }
  /** Dessin d'objet vu de dessus (baignoire, WC, voiture…), voir plan/cliparts.ts. */
  | { id: string; type: 'clipart'; modele: string; centre: Point; largeur: number; hauteur: number; angle: number }
  /**
   * Image (photo, plan importé). `fond` : calque de fond, sous tout le reste et non imprimé ;
   * `bloquee` : ne se prend plus au clic (pour dessiner dessus sans la bouger).
   */
  | {
      id: string;
      type: 'image';
      centre: Point;
      largeur: number;
      hauteur: number;
      angle: number;
      source: string;
      fond: boolean;
      bloquee: boolean;
      opacite: number;
    };

export type TypeElementPlan = ElementPlan['type'];

/** Place du repère (A1, H5…) autour du symbole. */
/** Place du repère (A1…) autour du symbole ; « auto » : là où il ne gêne ni un mur ni un autre symbole. */
export type PlaceTexte = 'auto' | 'haut' | 'bas' | 'gauche' | 'droite';

/** Un symbole du schéma (ou un symbole libre) posé sur une page. */
export interface SymbolePlace {
  id: string;
  /** Identifiant du nœud du schéma (ou de `plan.libres`). */
  noeudId: string;
  position: Point;
  /** Rotation en degrés, sens horaire. */
  rotation: number;
  texte: PlaceTexte;
  miroirH: boolean;
  miroirV: boolean;
  /** Couleur du symbole ; vide = noir. */
  couleur: string;
  verrouille: boolean;
  /** Bloc (plusieurs symboles serrés contre un mur, comme sur un même boîtier) : ils se déplacent ensemble. */
  bloc?: string;
  /**
   * Orientation choisie à la main (degrés, sens horaire) : le dessin tourne sur lui-même (autour du rond
   * d'un interrupteur), sans changer de mur ni quitter son bloc. Gardée quand le symbole sort du bloc
   * puis y revient (demande de l'utilisateur du 23/10/2026).
   */
  orientation?: number;
  /**
   * Taille propre à ce symbole (1 = la taille de la page ; 0,5 = moitié, 2 = double), réglée avec les
   * boutons Rétrécir / Agrandir (demande de l'utilisateur du 25/10/2026).
   */
  taille?: number;
}

export interface EchellePage {
  /** Automatique : ajustée à la feuille ; sinon 1:`valeur`. */
  automatique: boolean;
  valeur: number;
  /** Hauteur des symboles sur la feuille imprimée (mm). */
  hauteurSymboles: number;
}

export interface PagePlan {
  id: string;
  titre: string;
  elements: ElementPlan[];
  symboles: SymbolePlace[];
  echelle: EchellePage;
  /** Afficher la lettre du circuit et le numéro du point dans le repère des symboles. */
  lettrer: boolean;
  numeroter: boolean;
  /** Coin en haut à gauche des feuilles A4 et A3 dessinées sur le plan (mm), fixe comme dans Trikker.
   *  Absent (pages importées, anciens dossiers) : elles partent du coin du dessin. */
  feuille?: Point;
}

/**
 * Domotique en préparation sur le plan (demande de l'utilisateur du 21/11/2026) : ses réponses aux
 * questions de « Créer une domotique ». Le schéma qu'elles donnent n'est ajouté au schéma
 * unifilaire qu'à la fin, quand il le demande (voir plan/domotique-plan.ts).
 */
export interface DomotiquePrevue {
  /** Un seul disjoncteur pour tout, ou le module sur un disjoncteur et les lampes sur d'autres. */
  alimentation: 'un' | 'separe';
  /**
   * Boutons-poussoirs : bus avec son propre disjoncteur, bus qui part du module, sans fil, ou
   * « alimentation » : le module Alimentation seul, puis bouton → télérupteur → lampe sur chaque
   * ligne (sa demande du 24/11/2026 ; un seul disjoncteur, télérupteur toujours).
   */
  boutons: 'bus-apart' | 'bus-module' | 'sans-fil' | 'alimentation';
  /** Nombre de disjoncteurs pour les lampes (« separe ») ; 1 avec « un ». */
  circuitsLampes: number;
  /**
   * Lettres voulues pour les circuits créés, dans l'ordre de rolesCircuits (vide : celle que le
   * programme donne). Pour reprendre les lettres d'une installation existante (23/11/2026).
   */
  lettres?: (string | undefined)[];
  /**
   * Un télérupteur entre la sortie du module et ses lampes (son choix du 23/11/2026) ; sinon un relais
   * sur les lignes, ou rien avec un bus (les sorties de la carte alimentent les lampes).
   */
  telerupteur?: boolean;
  /**
   * « J'ai fini ma domotique » cliqué (sa façon du 2/12/2026) : elle attend, sans lettre ni ampérage,
   * que « Inclure ma domotique » de l'onglet Schéma la mette dans le schéma unifilaire.
   */
  finie?: boolean;
  /**
   * Sensibilité du différentiel qui reçoit la domotique (sa demande du 3/12/2026 : beaucoup mettent
   * l'éclairage sur le différentiel général 300 mA). 300 : sous le 300 mA ; 30 (ou rien) : sous un 30 mA.
   */
  differentiel?: 30 | 300;
}

export interface Plan {
  pages: PagePlan[];
  /** Symboles libres : posés sur le plan sans exister dans le schéma (RJ45, détecteur…). */
  libres: Noeud[];
  domotique?: DomotiquePrevue;
}

function lireDomotique(v: unknown): DomotiquePrevue | undefined {
  if (!v || typeof v !== 'object') return undefined;
  const o = v as Record<string, unknown>;
  if (o.alimentation !== 'un' && o.alimentation !== 'separe') return undefined;
  if (o.boutons !== 'bus-apart' && o.boutons !== 'bus-module' && o.boutons !== 'sans-fil' && o.boutons !== 'alimentation') return undefined;
  const n = Number(o.circuitsLampes);
  const circuitsLampes = o.alimentation === 'un' ? 1 : Number.isInteger(n) && n >= 1 && n <= 6 ? n : 1;
  // Télérupteur et lettres voulues gardés à la relecture (ils étaient perdus avant le 24/11/2026).
  const lettres = Array.isArray(o.lettres) ? o.lettres.map((l) => (typeof l === 'string' && l ? l : undefined)) : undefined;
  return {
    alimentation: o.alimentation,
    boutons: o.boutons,
    circuitsLampes,
    ...(typeof o.telerupteur === 'boolean' ? { telerupteur: o.telerupteur } : {}),
    ...(lettres?.some(Boolean) ? { lettres } : {}),
    ...(o.finie === true ? { finie: true } : {}),
    ...(o.differentiel === 30 || o.differentiel === 300 ? { differentiel: o.differentiel } : {}),
  };
}

export function nouvellePage(titre = t('Rez-de-chaussée')): PagePlan {
  return {
    id: nouvelId(),
    titre,
    elements: [],
    symboles: [],
    echelle: { automatique: true, valeur: 50, hauteurSymboles: 5 },
    lettrer: true,
    numeroter: true,
  };
}

/** Page vide créée dans UniPos Plan : feuilles A4 et A3 fixes dès le départ (on dessine dedans). */
export function pageVierge(titre?: string): PagePlan {
  return { ...nouvellePage(titre), feuille: { x: 0, y: 0 } };
}

export function planVide(): Plan {
  return { pages: [pageVierge()], libres: [] };
}

// ---------------------------------------------------------------------------------------------
// Lecture prudente d'un plan enregistré : un élément abîmé est ignoré (avec un avertissement),
// jamais le dossier entier.

type Objet = Record<string, unknown>;
const objet = (v: unknown): Objet => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Objet) : {});
/**
 * Plus grande valeur admise pour une coordonnée ou une mesure du plan (en mm, soit 10 km). Un
 * fichier abîmé à la main (« x »: 1e308) rendait l'échelle d'impression infinie et le dessin plein
 * de NaN (essai Linux du 8/11/2026) : au-delà, la valeur est refusée.
 */
const LIMITE = 1e7;
const sensee = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= LIMITE;
const nombre = (v: unknown, defaut: number) => (sensee(v) ? v : defaut);
/** Mesure d'une pièce en mètres (0,1 à 200 m) ; sinon rien. */
const mesure = (v: unknown): number | undefined => (sensee(v) && v >= 0.1 && v <= 200 ? v : undefined);
const texte = (v: unknown, defaut = '') => (typeof v === 'string' ? v : defaut);
const oui = (v: unknown, defaut = false) => (typeof v === 'boolean' ? v : defaut);
const un = <T extends string>(v: unknown, permis: readonly T[], defaut: T): T => (permis.includes(v as T) ? (v as T) : defaut);

function point(v: unknown): Point | null {
  const o = objet(v);
  return sensee(o.x) && sensee(o.y) ? { x: o.x, y: o.y } : null;
}

function lireElement(v: unknown): ElementPlan | null {
  const o = objet(v);
  const id = texte(o.id) || nouvelId();
  const p1 = point(o.p1);
  const p2 = point(o.p2);
  const centre = point(o.centre);
  const deuxPoints = p1 && p2;
  // Ouverture dans un mur rond : sa flèche (absente pour un mur droit).
  const courbe = nombre(o.fleche, 0) ? { fleche: nombre(o.fleche, 0) } : {};
  switch (o.type) {
    case 'mur':
      return deuxPoints ? { id, type: 'mur', p1, p2, epaisseur: nombre(o.epaisseur, 100), fleche: nombre(o.fleche, 0) } : null;
    case 'fenetre':
      return deuxPoints ? { id, type: 'fenetre', p1, p2, epaisseur: nombre(o.epaisseur, 100), ...courbe } : null;
    case 'porte':
      return deuxPoints
        ? {
            id,
            type: 'porte',
            p1,
            p2,
            epaisseur: nombre(o.epaisseur, 100),
            modele: un(o.modele, ['pivotante', 'double', 'coulissante', 'aucune'] as const, 'pivotante'),
            sens: un(o.sens, ['droite', 'gauche'] as const, 'droite'),
            retournee: oui(o.retournee),
            ...courbe,
          }
        : null;
    case 'garage':
      return deuxPoints
        ? { id, type: 'garage', p1, p2, epaisseur: nombre(o.epaisseur, 100), retournee: oui(o.retournee), ...courbe }
        : null;
    case 'escalier':
      return deuxPoints ? { id, type: 'escalier', p1, p2, largeur: nombre(o.largeur, 900) } : null;
    case 'escalier-tournant':
      return centre ? { id, type: 'escalier-tournant', centre, rayon: nombre(o.rayon, 800), sensHoraire: oui(o.sensHoraire, true) } : null;
    case 'rectangle':
      return centre
        ? { id, type: 'rectangle', centre, largeur: nombre(o.largeur, 1000), hauteur: nombre(o.hauteur, 1000), angle: nombre(o.angle, 0) }
        : null;
    case 'zone':
      return centre
        ? {
            id,
            type: 'zone',
            centre,
            largeur: nombre(o.largeur, 1000),
            hauteur: nombre(o.hauteur, 1000),
            angle: nombre(o.angle, 0),
            couleur: texte(o.couleur, '#c0c0c0'),
            transparence: nombre(o.transparence, 50),
          }
        : null;
    case 'ligne':
      return deuxPoints ? { id, type: 'ligne', p1, p2, epaisseur: nombre(o.epaisseur, 0.5), couleur: texte(o.couleur, '#000000') } : null;
    case 'cote':
      return deuxPoints
        ? {
            id,
            type: 'cote',
            p1,
            p2,
            decalage: nombre(o.decalage, 500),
            unite: un(o.unite, ['mm', 'cm', 'm'] as const, 'mm'),
            avecUnite: oui(o.avecUnite),
            valeurFixe: texte(o.valeurFixe),
          }
        : null;
    case 'texte': {
      const position = point(o.position);
      const taille = o.taille === 1 || o.taille === 3 ? o.taille : 2;
      const reduction = nombre(o.reduction, 1);
      return position
        ? {
            id,
            type: 'texte',
            position,
            texte: texte(o.texte),
            taille,
            angle: nombre(o.angle, 0),
            ...(reduction > 0.2 && reduction < 1 ? { reduction } : {}),
            ...(mesure(o.longueur) ? { longueur: mesure(o.longueur) } : {}),
            ...(mesure(o.largeur) ? { largeur: mesure(o.largeur) } : {}),
            ...(o.apparent === true ? { apparent: true } : {}),
          }
        : null;
    }
    case 'clipart':
      return centre && typeof o.modele === 'string'
        ? {
            id,
            type: 'clipart',
            modele: o.modele,
            centre,
            largeur: nombre(o.largeur, 1000),
            hauteur: nombre(o.hauteur, 1000),
            angle: nombre(o.angle, 0),
          }
        : null;
    case 'image':
      return centre && typeof o.source === 'string'
        ? {
            id,
            type: 'image',
            centre,
            largeur: nombre(o.largeur, 1000),
            hauteur: nombre(o.hauteur, 1000),
            angle: nombre(o.angle, 0),
            source: o.source,
            fond: oui(o.fond),
            // Anciens dossiers : le calque de fond était toujours verrouillé.
            bloquee: o.bloquee === undefined ? oui(o.fond) : oui(o.bloquee),
            opacite: nombre(o.opacite, 1),
          }
        : null;
    default:
      return null;
  }
}

function lireSymbole(v: unknown): SymbolePlace | null {
  const o = objet(v);
  const position = point(o.position);
  if (!position || typeof o.noeudId !== 'string') return null;
  return {
    id: texte(o.id) || nouvelId(),
    noeudId: o.noeudId,
    position,
    rotation: nombre(o.rotation, 0),
    texte: un(o.texte, ['auto', 'haut', 'bas', 'gauche', 'droite'] as const, 'auto'),
    miroirH: oui(o.miroirH),
    miroirV: oui(o.miroirV),
    couleur: texte(o.couleur),
    verrouille: oui(o.verrouille),
    // Blocs d'interrupteurs abandonnés le 28/10/2026 (ingérables sur tablette) : un ancien bloc est
    // défait à l'ouverture, chaque symbole reste où il est et se déplace seul.
    ...(nombre(o.orientation, 0) ? { orientation: nombre(o.orientation, 0) } : {}),
    ...(nombre(o.taille, 1) > 0 && nombre(o.taille, 1) !== 1 ? { taille: nombre(o.taille, 1) } : {}),
  };
}

function lirePage(v: unknown, numero: number, avertissements: string[]): PagePlan {
  const o = objet(v);
  const defaut = nouvellePage(t('Page {numero}', { numero }));
  const liste = <T>(brut: unknown, lire: (x: unknown) => T | null, quoi: string): T[] => {
    // Autre chose qu'une liste (fichier abîmé) : compté comme un élément ignoré, pas passé sous silence.
    const tous = Array.isArray(brut) ? brut : brut === undefined ? [] : [null];
    const lus = tous.map(lire).filter((x): x is T => x !== null);
    if (lus.length < tous.length)
      avertissements.push(t('Plan, page {numero} : {v2} {quoi} abîmé(s) ignoré(s).', { numero, v2: tous.length - lus.length, quoi }));
    return lus;
  };
  const e = objet(o.echelle);
  return {
    id: texte(o.id) || defaut.id,
    titre: texte(o.titre, defaut.titre),
    elements: liste(o.elements, lireElement, t('élément(s)')),
    symboles: liste(o.symboles, lireSymbole, 'symbole(s)'),
    echelle: {
      automatique: oui(e.automatique, true),
      valeur: nombre(e.valeur, defaut.echelle.valeur),
      hauteurSymboles: nombre(e.hauteurSymboles, defaut.echelle.hauteurSymboles),
    },
    lettrer: oui(o.lettrer, true),
    numeroter: oui(o.numeroter, true),
    ...(point(o.feuille) ? { feuille: point(o.feuille)! } : {}),
  };
}

/** Lit le plan d'un dossier (absent dans les fichiers de la version 1 : plan vide). */
export function lirePlan(v: unknown, lireNoeud: (n: unknown) => Noeud, avertissements: string[]): Plan {
  const o = objet(v);
  if (!Array.isArray(o.pages) || o.pages.length === 0) return planVide();
  return {
    pages: o.pages.map((p, i) => lirePage(p, i + 1, avertissements)),
    libres: Array.isArray(o.libres) ? o.libres.map(lireNoeud) : [],
    ...(lireDomotique(o.domotique) ? { domotique: lireDomotique(o.domotique) } : {}),
  };
}
