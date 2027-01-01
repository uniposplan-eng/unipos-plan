// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Modèle de données d'un dossier : les renseignements (onglet Document) et le schéma
// unifilaire, décrit comme un ARBRE. Chaque nœud est un élément (disjoncteur, câble,
// prise…) et ses enfants sont ce qui est raccordé en aval :
//
//   origine → câble d'alimentation → compteur → différentiel → tableau
//     → disjoncteur (circuit A) → câble → prise, prise, interrupteur → point lumineux…
//
// La position des symboles n'est jamais enregistrée : elle est recalculée à chaque fois
// (voir schema/disposition.ts). Les lettres des circuits et les numéros des points non plus.

import type { Plan } from './plan';
import type { MetreDossier } from '../materiel/metre';

/** Un élément du schéma unifilaire. */
export interface Noeud {
  /** Identifiant unique et stable (sert aussi au lien avec le plan de position). */
  id: string;
  /** Type d'élément (voir modele/elements.ts), ex. 'disjoncteur', 'cable', 'prise'. */
  type: string;
  /** Valeurs des propriétés (calibre, section, terre…), selon le type. */
  proprietes: Record<string, unknown>;
  /** Éléments raccordés en aval, dans l'ordre du schéma. */
  enfants: Noeud[];
}

export interface Adresse {
  rue: string;
  numero: string;
  boite: string;
  codePostal: string;
  commune: string;
  pays: string;
}

export interface Coordonnees {
  nom: string;
  adresse: Adresse;
  telephone: string;
  gsm: string;
  email: string;
}

/**
 * Installation nouvelle (ou modification importante) ou existante (visite de contrôle) ; '' quand
 * ce n'est pas précisé. Sert à la vérification RGIE : les dérogations des parties existantes (8.2).
 */
export type NatureInstallation = '' | 'nouvelle' | 'existante';

/**
 * Époque d'une installation existante (RGIE Livre 1, 8.1) : réalisée avant le 1/10/1981 (8.2.1),
 * contrôlée selon l'ancien RGIE (8.2.2), ou selon le RGIE actuel (aucune dérogation) ; '' quand
 * les parties sont d'époques différentes ou qu'on ne sait pas (cases « Partie ancienne » du schéma).
 */
export type EpoqueInstallation = '' | 'avant-1981' | 'ancien-rgie' | '2020-2023' | 'actuel';

export interface InfosDocument {
  client: Coordonnees & { numeroEntreprise: string };
  installation: {
    /** Même adresse que le client. */
    memeAdresse: boolean;
    adresse: Adresse;
    /** Code EAN du point de raccordement (18 chiffres, commence par 5414). */
    ean: string;
    gestionnaireReseau: string;
    nature: NatureInstallation;
    epoque: EpoqueInstallation;
  };
  /** Responsable de l'exécution des travaux (RGIE Livre 1, 3.1.2.1.a : nom, qualité, TVA). */
  installateur: Coordonnees & {
    qualite: string;
    tva: string;
    /** Le client fait lui-même les travaux : nom, adresse et téléphone repris du client. */
    client?: boolean;
  };
  organisme: Coordonnees;
  reseau: {
    /** Tension et nature du courant (mentionnées sur le schéma, RGIE Livre 1, 3.1.2.1.a). */
    tension: string;
    /** Schéma de mise à la terre (TT, TN-S…). */
    schemaTerre: string;
    /** Type de prise de terre (boucle de terre, piquets… RGIE Livre 1, 5.4.2.1 b). */
    priseTerre: string;
  };
  /** Numéro, version et date de la version (RGIE Livre 1, 3.1.2). */
  version: { numero: string; date: string };
  /** Journal des modifications du dossier (RGIE Livre 1, 6.4.6.4 b.7 b), du plus ancien au plus récent. */
  journal: LigneJournal[];
  remarques: string;
}

export interface LigneJournal {
  version: string;
  date: string;
  description: string;
}

/** Inscription du multifilaire changée à la main : déplacée (mm), réécrite ou cachée. */
export interface TexteRetouche {
  dx?: number;
  dy?: number;
  /** Texte automatique remplacé ou caché : s'il change dans l'unifilaire, la retouche ne vaut plus. */
  de?: string;
  t?: string;
  cache?: true;
}

/** Note ajoutée à la main sur une feuille, accrochée à un départ ou à la feuille (`ancre`). */
export type AjoutMultifilaire = {
  id: string;
  ancre: string;
  /** Hauteur comptée depuis le bas de la feuille (sinon depuis le haut) : A4 et A3 gardent la note au bon endroit. */
  bas?: true;
  /** Par rapport au bord gauche de l'ancre (mm). */
  x: number;
  y: number;
} & ({ genre: 'texte'; texte: string; gras?: true } | { genre: 'trait' | 'cadre'; dx: number; dy: number; tirets?: true });

/** Ce que l'électricien a changé à la main sur le multifilaire, élément par élément (src/multifilaire/retouches.ts). */
export interface RetouchesMultifilaire {
  textes?: Record<string, TexteRetouche>;
  /** Appareil glissé sur son fil (mm vers le bas). */
  appareils?: Record<string, number>;
  /** Place vide devant un départ (mm). */
  ecarts?: Record<string, number>;
  /** Départs qui commencent une nouvelle feuille. */
  coupures?: string[];
  ajouts?: AjoutMultifilaire[];
}

/** Schéma multifilaire : tout est tiré du schéma unifilaire ; le style se règle, le dessin se retouche. */
export interface ReglagesMultifilaire {
  /** Conducteurs dessinés en noir (toujours nommés). */
  sansCouleurs?: true;
  /** Le coffret a des borniers : chaque fil qui sort y passe. Jamais d'office (sa demande du 23/12/2026). */
  borniers?: true;
  /** Prises, interrupteurs et lampes dessinés ; d'office le circuit finit par ses fils et son nom (sa demande du 28/12/2026). */
  avecSymboles?: true;
  retouches?: RetouchesMultifilaire;
}

// ----- Multifilaire libre (src/multi, conception/multifilaire-libre.md) -----

export type ConducteurLibre = 'L1' | 'L2' | 'L3' | 'N' | 'PE' | '+' | '-';
/** En pas de grille (2,5 mm), toujours des entiers. */
export type PointLibre = [number, number];

export interface ElementLibre {
  id: string;
  /** Clé du catalogue (src/multi/catalogue.ts). */
  type: string;
  x: number;
  y: number;
  rot?: 90 | 180 | 270;
  miroir?: true;
  repere?: string;
  p?: Record<string, string | number | boolean>;
  /** Appareil dont ce contact fait partie (sa bobine, son thermique…). */
  maitre?: string;
}

export interface FilLibre {
  id: string;
  points: PointLibre[];
  /** Choisi à la main ; sinon il suit ce à quoi il est relié. */
  conducteur?: ConducteurLibre;
  /** Numéro tapé à la main : jamais renuméroté. */
  numero?: string;
  /** Section tapée à la main (« 2,5 mm² »), écrite le long du fil. */
  section?: string;
}

export interface NoteLibre {
  id: string;
  genre: 'texte' | 'trait' | 'cadre';
  x: number;
  y: number;
  dx?: number;
  dy?: number;
  texte?: string;
  gras?: true;
}

export type FormatLibre = 'A4' | 'A3' | 'A2' | 'A1';

export interface FeuilleLibre {
  id: string;
  /** Taille de la feuille ; rien : A4. */
  format?: Exclude<FormatLibre, 'A4'>;
  titre: string;
  elements: ElementLibre[];
  fils: FilLibre[];
  notes: NoteLibre[];
}

export interface MultiLibre {
  feuilles: FeuilleLibre[];
  sansCouleurs?: true;
  /** Numéro écrit sur chaque fil. */
  numerosFils?: true;
}

export interface DocumentUnipos {
  format: 'unipos-plan';
  /**
   * 1 : schéma seul ; 2 : avec le plan de position (étape 2). Toujours 2 en mémoire : le numéro écrit dans
   * le fichier (2 ou 3) est calculé à l'enregistrement (version-format.ts).
   */
  versionFormat: 2;
  infos: InfosDocument;
  /** Racine du schéma (type 'origine', invisible) : ses enfants sont les alimentations. */
  schema: Noeud;
  plan: Plan;
  /**
   * Étiquettes du coffret changées à la main : une liste de demi-cases par bande (« = » : suite
   * de la demi-case d'avant ; « A = » prend une case, « A = = » une case et demie). Absentes : les
   * lettres du schéma, recalculées à chaque modification.
   */
  bandesEtiquettes?: string[][];
  /** Métré de l'onglet « Matériel » : quantités changées, lignes retirées ou ajoutées, réglages (10/12/2026). */
  metre?: MetreDossier;
  /** Réglages du schéma multifilaire (22/12/2026) ; les phases choisies sont dans les nœuds (`phaseChoisie`, `coupureChoisie`). */
  multifilaire?: ReglagesMultifilaire;
  /** Schémas multifilaires dessinés à la main, sans l'unifilaire (23/12/2026) ; absent : aucun. */
  multiLibre?: MultiLibre;
}
