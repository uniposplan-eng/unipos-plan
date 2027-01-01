// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Format des symboles électriques.
//
// Un symbole est décrit par une liste de formes simples (lignes, cercles, arcs, textes…)
// dans un repère en millimètres : x vers la droite, y vers le bas (comme à l'écran).
// Ce format ne dépend ni de l'écran ni du PDF : chaque sortie (SVG à l'écran, PDF à
// l'impression) a son propre « traducteur ».
//
// Orientation de référence : le fil arrive par la GAUCHE et le point d'entrée est en (0, 0).
// C'est l'orientation des lignes horizontales du schéma unifilaire belge. Les symboles
// posés sur un circuit vertical (disjoncteurs, câbles…) sont simplement tournés.

/** Un point (x, y) en millimètres. */
export type Point = readonly [number, number];

/** Réglages de trait communs à toutes les formes. */
export interface Trait {
  /** Épaisseur du trait en mm (défaut : EPAISSEUR_TRAIT). */
  epaisseur?: number;
  /** Trait interrompu (tirets). */
  tirets?: boolean;
  /** Forme remplie en noir. */
  plein?: boolean;
  /** Forme remplie en blanc (pour masquer ce qui est dessous). */
  fond?: boolean;
  /**
   * Petit dessin (flamme, éclair, horloge) qui reste droit sur le plan quand le symbole tourne,
   * comme les textes. Même numéro = même dessin (tourné d'un bloc autour de son centre).
   */
  droit?: number;
}

/** Morceau de texte ; `indice` écrit le morceau plus petit et plus bas (ex. : M₂). */
export interface MorceauTexte {
  texte: string;
  indice?: boolean;
  exposant?: boolean;
}

/** Commande d'un chemin libre (sous-ensemble des chemins SVG, sans arcs). */
export type CommandeChemin =
  | readonly ['M', number, number]
  | readonly ['L', number, number]
  | readonly ['Q', number, number, number, number]
  | readonly ['C', number, number, number, number, number, number]
  | readonly ['Z'];

export type Primitive =
  | ({ type: 'ligne'; x1: number; y1: number; x2: number; y2: number } & Trait)
  | ({ type: 'polyligne'; points: readonly Point[]; ferme?: boolean } & Trait)
  | ({ type: 'cercle'; cx: number; cy: number; r: number } & Trait)
  /**
   * Arc de cercle tracé de `debut` à `fin` (degrés) dans le sens des aiguilles d'une
   * montre à l'écran. 0° = vers la droite, 90° = vers le bas, 180° = vers la gauche,
   * 270° = vers le haut.
   */
  | ({ type: 'arc'; cx: number; cy: number; r: number; debut: number; fin: number } & Trait)
  | ({ type: 'rect'; x: number; y: number; l: number; h: number; arrondi?: number } & Trait)
  | ({ type: 'chemin'; commandes: readonly CommandeChemin[] } & Trait)
  | {
      type: 'texte';
      x: number;
      y: number;
      texte: string | readonly MorceauTexte[];
      /** Hauteur des lettres en mm (défaut : TAILLE_TEXTE). */
      taille?: number;
      /** Position horizontale du texte par rapport au point. */
      ancre?: 'debut' | 'milieu' | 'fin';
      /** Position verticale du texte par rapport au point. */
      base?: 'haut' | 'milieu' | 'bas';
      gras?: boolean;
      italique?: boolean;
      /** Angle du texte en degrés (0 = horizontal). */
      angle?: number;
      /** Couleur du texte (« #rrggbb ») ; noir du schéma par défaut. */
      couleur?: string;
      /**
       * Le texte tourne avec le symbole (ex. : texte d'un câble, écrit le long du câble).
       * Sinon, il reste horizontal et seule sa position change.
       */
      pivote?: boolean;
    };

/** Côté par lequel le fil arrive sur un point de connexion (orientation de référence). */
export type Cote = 'gauche' | 'droite' | 'haut' | 'bas';

/** Point où un fil se raccorde au symbole. */
export interface Connexion {
  /** 'entree', 'sortie', ou un nom propre au symbole (ex. 'sortie-2', 'terre'). */
  id: string;
  x: number;
  y: number;
  cote: Cote;
}

/** Résultat du dessin d'un symbole. */
export interface Dessin {
  primitives: readonly Primitive[];
  connexions: readonly Connexion[];
}

/**
 * Origine du dessin :
 * - 'rgie' : repris du tableau 2.23 du RGIE Livre 1 (chapitre 2.13) ;
 * - 'iec' : forme usuelle de la norme internationale IEC 60617, absente du tableau 2.23 ;
 * - 'propre' : dessin propre à UniPos Plan, absent du tableau 2.23.
 * Hors du tableau 2.23, le symbole doit figurer dans la légende du schéma et du plan
 * (RGIE Livre 1, sous-section 3.1.2.1.a).
 */
export type Origine = 'rgie' | 'iec' | 'propre';

export type FamilleId =
  | 'generalites'
  | 'appareillage'
  | 'canalisations'
  | 'protections'
  | 'commande'
  | 'prises'
  | 'eclairage'
  | 'appareils'
  | 'signalisation'
  | 'alarme'
  | 'sources'
  | 'domotique';

/** Une variante présentée dans l'atelier et vérifiée par les tests. */
export interface Variante<O> {
  /** Identifiant stable, unique dans tout le catalogue (ex. 'prise-terre-enfant'). */
  id: string;
  nom: string;
  options: Partial<O>;
  /** Texte de l'exemple officiel, quand la variante reproduit un exemple du tableau 2.23. */
  note?: string;
}

/** Une valeur proposée dans une liste. */
export interface Choix {
  valeur: string | number;
  nom: string;
}

/** Valeurs courantes d'un texte, rangées par groupe (ex. nom du circuit : usages, pièces). */
export interface GroupeSuggestions {
  nom: string;
  valeurs: readonly string[];
}

/**
 * Description d'une option, pour l'afficher dans un formulaire (fiche de l'atelier, et plus
 * tard panneau des propriétés du schéma) et pour fabriquer toutes les combinaisons à tester.
 */
export type Champ<O> = {
  cle: keyof O & string;
  nom: string;
  /** Option proposée seulement quand elle change le dessin (ex. nombre de tubes : tube fluorescent). */
  visible?: (options: O) => boolean;
} & (
  | { type: 'oui-non' }
  | { type: 'nombre'; min: number; max: number }
  /** Texte libre ; `suggestions` = valeurs courantes proposées, la saisie restant libre. */
  | { type: 'texte'; suggestions?: readonly string[]; groupes?: readonly GroupeSuggestions[]; lignes?: boolean }
  | { type: 'choix'; choix: readonly Choix[] }
  /** Plusieurs valeurs cochées parmi une liste (ex. types de commande domotique). */
  | { type: 'plusieurs'; choix: readonly Choix[] }
  /** Liste de textes, saisie séparée par des virgules (ex. noms des sorties). */
  | { type: 'liste-textes' }
  /**
   * Valeur avec une liste de valeurs courantes et la saisie libre, sans limite (ex. calibre :
   * 16, 20… mais aussi 125 ou 200). Avec `nombre`, la valeur est gardée sous forme de nombre
   * quand c'est possible (« 4,5 » → 4.5), sinon telle qu'elle a été tapée.
   */
  | { type: 'valeur'; suggestions: readonly (string | number)[]; unite?: string; nombre?: boolean }
);

/** Définition d'un type de symbole : son dessin, qui dépend de ses options. */
export interface DefinitionSymbole<O extends object = object> {
  /** Identifiant stable (ex. 'prise'). */
  id: string;
  nom: string;
  famille: FamilleId;
  origine: Origine;
  /**
   * Origine selon les options, quand certaines options ajoutent un dessin absent du
   * tableau 2.23 (ex. : interrupteur pour volets). Par défaut : `origine`.
   */
  origineSelon?: (options: O) => Origine;
  /** Nom de l'élément correspondant dans les fichiers Trikker (.trik), pour l'import. */
  elementTrik?: string;
  description?: string;
  optionsParDefaut: O;
  /** Une description pour chaque option (les tests vérifient qu'aucune ne manque). */
  champs: readonly Champ<O>[];
  dessiner: (options: O) => Dessin;
  variantes: readonly Variante<O>[];
}

/** Options à proposer pour ces valeurs (sans celles qui ne changeraient rien au dessin). */
export function champsVisibles<O>(champs: readonly Champ<O>[], valeurs: O): Champ<O>[] {
  return champs.filter((c) => !c.visible || c.visible(valeurs));
}

/** Définition sans type d'options précis, pour les listes. */
export type DefinitionQuelconque = DefinitionSymbole<any>;
