// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Petites fonctions partagées par les outils en ligne de commande.

import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** Dossier `logiciel`. */
export const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
/** Dossier du projet (`C:\ProjetRGIE`). */
export const projet = path.resolve(racine, '..');

/**
 * Lit les arguments : `--nom valeur`, `--drapeau` (vrai) et les arguments libres.
 * `drapeaux` liste les options qui ne prennent pas de valeur.
 */
export function lireArguments(drapeaux = []) {
  const options = {};
  const libres = [];
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (!a.startsWith('--')) libres.push(a);
    else if (a.includes('=')) options[a.slice(2, a.indexOf('='))] = a.slice(a.indexOf('=') + 1);
    else if (drapeaux.includes(a.slice(2)) || i + 1 >= args.length) options[a.slice(2)] = true;
    else options[a.slice(2)] = args[++i];
  }
  return { options, libres };
}

/**
 * Retrouve un fichier donné par l'utilisateur : depuis le dossier où la commande a été
 * tapée (npm le garde dans INIT_CWD), sinon depuis le dossier du projet ou `logiciel`.
 */
export function trouverFichier(nom) {
  const essais = [path.resolve(process.env.INIT_CWD ?? process.cwd(), nom), path.resolve(projet, nom), path.resolve(racine, nom)];
  const trouve = essais.find((f) => existsSync(f));
  if (!trouve) arreter(`Fichier introuvable : ${nom}`);
  return trouve;
}

/** Minuscules, sans accents ni espaces insécables : pour chercher sans se soucier de l'écriture. */
export function normaliser(texte) {
  return texte
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\u00a0\u202f]/g, ' ')
    .replace(/[’‘]/g, "'")
    .toLowerCase();
}

/** Affiche au plus `max` lignes, puis le nombre de lignes cachées. */
export function afficherLignes(lignes, max, conseil = '') {
  for (const l of lignes.slice(0, max)) console.log(l);
  if (lignes.length > max) console.log(`… ${lignes.length - max} ligne(s) de plus${conseil ? ` (${conseil})` : ''}`);
}

export function arreter(message) {
  console.log(message);
  process.exit(1);
}

/**
 * Langue des essais dans le navigateur : LANGUE=nl ou de (sinon le français). `preparer(page)` la
 * règle avant le chargement ; `T(texte français)` donne le texte affiché dans cette langue.
 */
export const LANGUE = process.env.LANGUE || 'fr';
const dictionnaire = LANGUE === 'fr' ? {} : JSON.parse(readFileSync(path.join(racine, 'src/langues', `${LANGUE}.json`), 'utf8'));
/** Même empreinte que src/langues (FNV-1a 32 bits, base 36). */
const empreinte = (fr) => {
  let h = 0x811c9dc5;
  for (let i = 0; i < fr.length; i++) h = Math.imul(h ^ fr.charCodeAt(i), 0x01000193) >>> 0;
  return h.toString(36);
};
export async function preparerLangue(page) {
  await page.addInitScript((l) => localStorage.setItem('unipos-plan.langue', l), LANGUE);
}
export const T = (fr) => (LANGUE === 'fr' ? fr : (dictionnaire[empreinte(fr)] ?? fr));

/**
 * Graine des essais au hasard (demande de l'auteur du 19/12/2026 : pas toujours les mêmes gestes).
 * Donnée : reprise telle quelle, pour rejouer un défaut. Sinon : différente chaque jour, et écrite.
 */
export function graineDuJour(donnee) {
  if (donnee !== undefined && donnee !== '') return Number(donnee) >>> 0;
  const d = new Date();
  const graine = d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
  console.log(`Suite au hasard du jour : graine ${graine} (la redonner pour rejouer exactement les mêmes gestes).`);
  return graine;
}

/**
 * Pour les fabricants d'exemples : distance de la face du mur au point de pose d'un symbole, pour que son
 * dessin touche le mur (même règle que la pose à la main, src/plan/coller.ts). `s` : serveur vite.
 */
export async function reculContreMur(s) {
  const { pointsEncre } = await s.ssrLoadModule('/src/plan/symboles-plan.ts');
  const { contactMur } = await s.ssrLoadModule('/src/plan/coller.ts');
  const place = { position: { x: 0, y: 0 }, rotation: 0, miroirH: false, miroirV: false };
  return (p, f) => contactMur(p) * f - Math.min(...pointsEncre({ ...place, noeudId: p.noeud.id }, p, f).map((q) => q.x));
}
