// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Langues du logiciel : français (langue du code), néerlandais et allemand (demande du 8/11/2026).
//
// Le texte français reste écrit tel quel dans le code et sert de clé : t('Enregistrer sous').
// Les traductions sont rangées par empreinte du texte français (quelques lettres calculées à
// partir de lui) dans nl.json et de.json ; l'outil `node outils/traductions.mjs` les tient à jour
// et un test vérifie qu'aucune ne manque.
//
// Règles :
// - t() s'appelle au moment d'afficher (dans un composant, une fonction), jamais au chargement
//   d'un fichier : changer de langue redessine tout sans redémarrer.
// - Les textes des listes fixes (noms de la bibliothèque, des options…) restent en français dans
//   leurs listes et sont traduits là où ils s'affichent.
// - Valeurs variables : t('Dossier ouvert : {nom}', { nom }). Pluriels : tn(n, '{n} élément', '{n} éléments').

import { createElement, Fragment, useSyncExternalStore, type ReactNode } from 'react';

export type Langue = 'fr' | 'nl' | 'de';
export const LANGUES: readonly { id: Langue; nom: string }[] = [
  { id: 'fr', nom: 'Français' },
  { id: 'nl', nom: 'Nederlands' },
  { id: 'de', nom: 'Deutsch' },
];

const CLE = 'unipos-plan.langue';
type Dictionnaire = Record<string, string>;
const dictionnaires: Partial<Record<Langue, Dictionnaire>> = {};
let langue: Langue = 'fr';
let version = 0;
const abonnes = new Set<() => void>();

/** Empreinte d'un texte français (FNV-1a sur 32 bits, en base 36) : clé de sa traduction. */
export function empreinteTexte(fr: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < fr.length; i++) {
    h ^= fr.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(36);
}

const memo = new Map<string, string>();

/**
 * Un même mot français pour deux sens (« Annuler » une fenêtre, « Annuler » la dernière action :
 * « Abbrechen » et « Rückgängig » en allemand) : le texte porte une précision après « ¦ »,
 * jamais affichée — t('Annuler ¦ défaire la dernière action') montre « Annuler » en français et
 * a sa propre traduction (essai des guides du 9/11/2026).
 */
const PRECISION = ' ¦ ';
const sansPrecision = (fr: string) => (fr.includes(PRECISION) ? fr.slice(0, fr.indexOf(PRECISION)) : fr);

function traduire(fr: string): string {
  if (!fr) return fr;
  if (langue === 'fr') return sansPrecision(fr);
  const deja = memo.get(fr);
  if (deja !== undefined) return deja;
  const tr = dictionnaires[langue]?.[empreinteTexte(fr)] ?? sansPrecision(fr);
  memo.set(fr, tr);
  return tr;
}

function remplir(texte: string, valeurs?: Record<string, unknown>): string {
  if (!valeurs) return texte;
  return texte.replace(/\{(\w+)\}/g, (tout, nom: string) => (nom in valeurs ? String(valeurs[nom]) : tout));
}

/** Texte dans la langue choisie (le français sert de clé). */
export function t(fr: string, valeurs?: Record<string, unknown>): string {
  return remplir(traduire(fr), valeurs);
}

/**
 * Phrase avec des morceaux mis en forme (mot en gras, touche, lien…) : t('Cliquez sur un {point} du
 * schéma', { point: <span>…</span> }) couperait la phrase ; tx() garde la phrase entière à traduire
 * et y replace les morceaux, là où la traduction les met.
 */
export function tx(fr: string, morceaux: Record<string, ReactNode>): ReactNode {
  const parts = traduire(fr).split(/\{(\w+)\}/);
  return createElement(Fragment, null, ...parts.map((p, i) => (i % 2 ? (p in morceaux ? morceaux[p] : `{${p}}`) : p)));
}

/**
 * Singulier ou pluriel selon `n` : en français, 0 et 1 prennent le singulier ; en néerlandais et
 * en allemand, seulement 1. `{n}` est remplacé par le nombre.
 */
export function tn(n: number, singulier: string, pluriel: string, valeurs?: Record<string, unknown>): string {
  const un = langue === 'fr' ? Math.abs(n) < 2 : n === 1;
  return t(un ? singulier : pluriel, { n: formatNombre(n), ...valeurs });
}

/** Nombre écrit avec une virgule décimale (les trois langues l'utilisent). */
function formatNombre(n: number): string {
  return String(n).replace('.', ',');
}

/** Texte français dans une langue donnée, pas forcément celle choisie (dictionnaire déjà chargé). */
export function traduireDans(fr: string, l: Langue): string {
  if (!fr || l === 'fr') return sansPrecision(fr);
  return dictionnaires[l]?.[empreinteTexte(fr)] ?? sansPrecision(fr);
}

/** Texte traduit seulement s'il a une traduction (valeurs enregistrées dans un dossier, ex. nom de circuit). */
export function traduitSiConnu(fr: string): string {
  return traduire(fr);
}

export function langueCourante(): Langue {
  return langue;
}

/**
 * Un nom au milieu d'une phrase (« Disjoncteur ou interrupteur différentiel ») : sans sa majuscule, sauf en
 * allemand (tous les noms en prennent une) et pour un sigle (TGBT, LED).
 */
export function sansMajuscule(nom: string): string {
  const sigle = /^\p{Lu}[\p{Lu}\d]/u.test(nom);
  return sigle || langueCourante() === 'de' ? nom : nom.charAt(0).toLowerCase() + nom.slice(1);
}

/** « nom : valeur » : espace avant les deux-points en français seulement. */
export function deuxPoints(nom: string, valeur: string): string {
  return `${nom}${langue === 'fr' ? ' : ' : ': '}${valeur}`;
}

/** Langue de départ : celle choisie avant, sinon celle de l'ordinateur ou du téléphone. */
function langueDeDepart(): Langue {
  try {
    const lu = window.localStorage.getItem(CLE);
    if (lu === 'fr' || lu === 'nl' || lu === 'de') return lu;
  } catch {
    // stockage indisponible : langue du système
  }
  const systeme = (typeof navigator !== 'undefined' ? navigator.language : 'fr').toLowerCase();
  return systeme.startsWith('nl') ? 'nl' : systeme.startsWith('de') ? 'de' : 'fr';
}

async function chargerDictionnaire(l: Langue): Promise<void> {
  if (l === 'fr' || dictionnaires[l]) return;
  dictionnaires[l] = l === 'nl' ? (await import('./nl.json')).default : (await import('./de.json')).default;
}

/** À appeler avant d'afficher le logiciel. */
export async function preparerLangue(): Promise<void> {
  const l = langueDeDepart();
  await chargerDictionnaire(l);
  langue = l;
  document.documentElement.lang = l;
}

/** Change de langue : tout le logiciel est redessiné dans la nouvelle langue. */
export async function choisirLangue(l: Langue): Promise<void> {
  await chargerDictionnaire(l);
  langue = l;
  memo.clear();
  version++;
  if (typeof document !== 'undefined') document.documentElement.lang = l;
  try {
    window.localStorage.setItem(CLE, l);
  } catch {
    // stockage indisponible : la langue ne sera pas retenue
  }
  abonnes.forEach((f) => f());
}

/** Pour les essais : langue et dictionnaire donnés directement. */
export function reglerLangueEssai(l: Langue, dictionnaire?: Dictionnaire): void {
  if (dictionnaire) dictionnaires[l] = dictionnaire;
  langue = l;
  memo.clear();
  version++;
  abonnes.forEach((f) => f());
}

/** Redessine le composant quand la langue change ; rend la langue courante. */
export function useLangue(): Langue {
  useSyncExternalStore(
    (f) => {
      abonnes.add(f);
      return () => abonnes.delete(f);
    },
    () => version,
  );
  return langue;
}
