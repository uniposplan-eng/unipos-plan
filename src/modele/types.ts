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
export type EpoqueInstallation = '' | 'avant-1981' | 'ancien-rgie' | 'actuel';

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

export interface DocumentUnipos {
  format: 'unipos-plan';
  /** 1 : schéma seul ; 2 : avec le plan de position (étape 2). */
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
}
