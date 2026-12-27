// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Réglages du programme (fenêtre « Configuration »), gardés sur cet ordinateur pour tous les
// dossiers : installateur (avec logo et signature), organisme agréé par défaut, taille des
// points orange, valeurs par défaut de la bibliothèque et du nouveau dossier, sauvegardes
// automatiques. Comme dans Trikker, mais enregistrés dès qu'ils changent.

import { useSyncExternalStore } from 'react';
import type { DepartDossier } from '../modele/document';
import type { Coordonnees } from '../modele/types';
import { t } from '../langues';
import { selonModele } from './selon-modele';

export interface DefautsBibliotheque {
  /** Pouvoir de coupure des disjoncteurs (kA). */
  pouvoirCoupure: number;
  courbe: string;
  /** Calibre du circuit de prises et du circuit d'éclairage tout faits (A). */
  calibrePrises: number;
  calibreEclairage: number;
  /** Type de câble des circuits tout faits. */
  typeCable: string;
  /** Nouveau dossier : différentiel principal et nombre de différentiels 30 mA. */
  calibrePrincipal: number;
  polesPrincipal: number;
  differentiels30: number;
}

export interface Reglages {
  installateur: Coordonnees & { qualite: string; tva: string };
  /** Logo et signature de l'installateur (images réduites, en « data: URL »). */
  logo: string;
  signature: string;
  organisme: Coordonnees;
  /** Taille des points orange (1 = normale). */
  taillePoints: number;
  defauts: DefautsBibliotheque;
  sauvegardes: { actif: boolean; minutes: number };
  /**
   * Articles écrits à la main dans le Matériel, le plus récent d'abord : seulement proposés pendant qu'on
   * en écrit un autre, dans tous les dossiers ; jamais ajoutés d'eux-mêmes (22/12/2026).
   */
  articlesEcrits: string[];
}

const adresseVide = () => ({ rue: '', numero: '', boite: '', codePostal: '', commune: '', pays: t('Belgique') });
const coordonneesVides = (): Coordonnees => ({ nom: '', adresse: adresseVide(), telephone: '', gsm: '', email: '' });

/**
 * Réglages de départ, refaits à chaque demande : le pays (« Belgique ») suit la langue choisie au
 * démarrage (une constante faite au chargement restait en français, essai Linux du 15/11/2026).
 */
export function reglagesParDefaut(): Reglages {
  return {
    installateur: { ...coordonneesVides(), qualite: '', tva: '' },
    logo: '',
    signature: '',
    organisme: coordonneesVides(),
    taillePoints: 1,
    defauts: {
      pouvoirCoupure: 3,
      courbe: 'C',
      calibrePrises: 20,
      calibreEclairage: 16,
      typeCable: 'VOB',
      calibrePrincipal: 40,
      polesPrincipal: 2,
      differentiels30: 0,
    },
    sauvegardes: { actif: true, minutes: 5 },
    articlesEcrits: [],
  };
}

export const REGLAGES_PAR_DEFAUT: Reglages = reglagesParDefaut();

const CLE = 'unipos-plan.reglages';

/**
 * Complète ce qui a été lu avec les valeurs par défaut (réglages d'une version plus ancienne) ; une
 * valeur d'une autre forme (abîmée) est remplacée par celle d'office.
 */
function completer(lu: unknown): Reglages {
  return selonModele(reglagesParDefaut(), lu);
}

function lire(): Reglages {
  try {
    return completer(JSON.parse(window.localStorage.getItem(CLE) ?? '{}'));
  } catch {
    return reglagesParDefaut();
  }
}

let reglages: Reglages | null = null;
const abonnes = new Set<() => void>();

/** Relit les réglages une fois la langue connue (ils ont pu être lus avant, au chargement). */
export function relireReglages(): void {
  reglages = null;
}

export function lireReglages(): Reglages {
  reglages ??= typeof window === 'undefined' ? REGLAGES_PAR_DEFAUT : lire();
  return reglages;
}

/** Modifie les réglages et les enregistre aussitôt sur l'ordinateur. Renvoie false si l'écriture échoue. */
export function modifierReglages(changer: (r: Reglages) => Reglages): boolean {
  reglages = changer(lireReglages());
  abonnes.forEach((f) => f());
  try {
    window.localStorage.setItem(CLE, JSON.stringify(reglages));
    return true;
  } catch {
    return false;
  }
}

/** Retient un article écrit à la main, pour le proposer dans les prochains dossiers (300 au plus). */
export function retenirArticle(nom: string): void {
  modifierReglages((r) => ({ ...r, articlesEcrits: [nom, ...r.articlesEcrits.filter((x) => x !== nom)].slice(0, 300) }));
}

/** Articles à proposer (une valeur abîmée est laissée de côté). */
export const articlesRetenus = (r: Reglages): string[] => r.articlesEcrits.filter((x) => typeof x === 'string' && x.trim() !== '');

export function useReglages(): Reglages {
  return useSyncExternalStore((f) => {
    abonnes.add(f);
    return () => abonnes.delete(f);
  }, lireReglages);
}

/**
 * Réduit une image choisie (logo, signature) pour qu'elle tienne dans les réglages :
 * au plus `cote` pixels de large ou de haut, en PNG.
 */
export async function reduireImage(fichier: Blob, cote = 400): Promise<string> {
  const url = URL.createObjectURL(fichier);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const e = Math.min(1, cote / Math.max(img.naturalWidth, img.naturalHeight));
    const toile = document.createElement('canvas');
    toile.width = Math.max(1, Math.round(img.naturalWidth * e));
    toile.height = Math.max(1, Math.round(img.naturalHeight * e));
    toile.getContext('2d')!.drawImage(img, 0, 0, toile.width, toile.height);
    return toile.toDataURL('image/png');
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Départ d'un nouveau dossier selon la configuration (voir modele/document.ts). */
export function departNouveauDossier(): DepartDossier {
  const r = lireReglages();
  return {
    calibrePrincipal: r.defauts.calibrePrincipal,
    polesPrincipal: r.defauts.polesPrincipal,
    differentiels30: r.defauts.differentiels30,
    installateur: r.installateur,
    organisme: r.organisme,
  };
}
