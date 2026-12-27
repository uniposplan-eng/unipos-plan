// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Ouvrir et enregistrer des fichiers, de trois façons selon l'endroit où tourne le logiciel :
// - dans le programme Windows (Tauri) : fenêtres « Ouvrir » / « Enregistrer sous » de Windows ;
// - dans un navigateur récent : même chose, via le navigateur ;
// - sinon : téléchargement du fichier (enregistrer) et choix d'un fichier (ouvrir).

import { EXTENSION } from '../config/produit';
import type { FichierOuvert } from './etat';
import { t } from '../langues';

export interface FichierLu extends FichierOuvert {
  texte: string;
}

const enTauri = () => typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

/**
 * Dossier d'un chemin de fichier ordinaire (« C:\…\a.unipos » ou « /home/…/a.unipos »), sinon
 * undefined (adresse content:// d'Android, chemin inconnu).
 */
export function dossierDe(chemin: string | undefined): string | undefined {
  if (!chemin || !/^([a-zA-Z]:[\\/]|\/)/.test(chemin)) return undefined;
  const i = Math.max(chemin.lastIndexOf('/'), chemin.lastIndexOf('\\'));
  return i > 0 ? chemin.slice(0, i) : undefined;
}

/**
 * Chemin proposé par la fenêtre « Enregistrer sous » : dans le dossier du fichier ouvert (ou du
 * fichier Trikker importé). Sans dossier, Linux ouvrait la fenêtre dans le dossier de lancement
 * du programme (essai Linux du 8/11/2026) ; Windows, lui, se souvient du dernier dossier.
 */
function cheminPropose(nom: string, actuel: FichierOuvert | null | undefined): string {
  const dossier = dossierDe(actuel?.chemin) ?? actuel?.dossier;
  if (!dossier) return nom;
  return `${dossier}${dossier.includes('\\') ? '\\' : '/'}${nom}`;
}

function nomDe(chemin: string): string {
  // Android donne une adresse « content://…/primary%3ADownload%2FDossier.trik » (ou un simple
  // numéro, « msf%3A1234 ») : le nom est le dernier morceau, une fois décodé.
  let clair = chemin;
  try {
    clair = decodeURIComponent(chemin);
  } catch {
    // adresse mal formée : gardée telle quelle
  }
  return clair.split(/[\\/:]/).pop() || chemin;
}

/**
 * Nom du fichier tel que l'utilisateur le voit. Sur Android, l'adresse content:// ne contient
 * souvent qu'un numéro (« msf:1234 ») : le vrai nom est demandé à Android (basename de Tauri).
 */
async function nomAffiche(chemin: string): Promise<string> {
  if (chemin.startsWith('content://'))
    try {
      const { basename } = await import('@tauri-apps/api/path');
      const nom = await basename(chemin);
      if (nom) return nom;
    } catch {
      // Android ne donne pas le nom : celui tiré de l'adresse.
    }
  return nomDe(chemin);
}

/**
 * Fichier envoyé par une autre appli (Android : « Ouvrir avec », « Partager ») : lu sans garder son
 * adresse, qu'Android ne permet pas toujours de réécrire : « Enregistrer » demandera où le mettre.
 */
export async function lireAdresse(adresse: string): Promise<FichierLu> {
  const { readFile } = await import('@tauri-apps/plugin-fs');
  const texte = decoderTexte(await readFile(adresse));
  return { nom: await nomAffiche(adresse), texte };
}

// Types minimaux de l'API des fichiers des navigateurs (pas encore dans tous les navigateurs).
interface Poignee {
  name: string;
  getFile(): Promise<File>;
  createWritable(): Promise<{ write(d: string | Blob): Promise<void>; close(): Promise<void> }>;
}
interface FenetreFichiers {
  showOpenFilePicker?: (o: unknown) => Promise<Poignee[]>;
  showSaveFilePicker?: (o: unknown) => Promise<Poignee>;
}
const fen = () => window as unknown as FenetreFichiers;

/**
 * Lit les octets d'un fichier en texte : UTF-8 si possible, sinon Windows-1252 (ancien fichier
 * Trikker enregistré par un vieux Windows ; essai Linux du 8/11/2026). La marque BOM est retirée.
 */
export function decoderTexte(octets: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(octets);
  } catch {
    return new TextDecoder('windows-1252').decode(octets);
  }
}

/**
 * Empreinte d'un fichier (date de modification et taille), pour voir s'il a été changé ailleurs
 * (autre ordinateur par OneDrive…) depuis son ouverture. undefined si on ne peut pas la lire.
 */
export async function empreinteDe(chemin: string | undefined): Promise<string | undefined> {
  if (!enTauri() || !dossierDe(chemin)) return undefined;
  try {
    const { stat } = await import('@tauri-apps/plugin-fs');
    const info = await stat(chemin!);
    return `${info.mtime?.getTime() ?? 0}:${info.size}`;
  } catch {
    return undefined;
  }
}

/**
 * Sous Linux, la fenêtre « Enregistrer sous » n'ajoute pas l'extension quand on tape un nom sans
 * elle (Windows, si) : on l'ajoute ici. Si un fichier de ce nom existe déjà, la fenêtre n'a pas
 * pu le signaler : on le demande. Renvoie null si l'utilisateur ne veut pas le remplacer.
 */
async function avecExtension(chemin: string, extension: string): Promise<string | null> {
  if (!dossierDe(chemin) || chemin.toLowerCase().endsWith(`.${extension.toLowerCase()}`)) return chemin;
  const { invoke } = await import('@tauri-apps/api/core');
  const r = await invoke<{ chemin: string; existe: boolean }>('chemin_avec_extension', { chemin, extension });
  if (r.existe) {
    const { ask } = await import('@tauri-apps/plugin-dialog');
    const ok = await ask(t('Le fichier « {v1} » existe déjà. Le remplacer ?', { v1: nomDe(r.chemin) }), {
      title: t('Enregistrer sous'),
      kind: 'warning',
      okLabel: t('Remplacer'),
      cancelLabel: t('Annuler'),
    });
    if (!ok) return null;
  }
  return r.chemin;
}

const TYPES_OUVRIR = [
  {
    description: 'Dossiers UniPos Plan, Trikker et Eendraadschema',
    accept: { 'application/octet-stream': [`.${EXTENSION}`, '.trik', '.eds'] },
  },
];
const TYPES_ENREGISTRER = [{ description: 'Dossier UniPos Plan', accept: { 'application/json': [`.${EXTENSION}`] } }];

/** Fait choisir un fichier à l'utilisateur et le lit. Renvoie null si l'utilisateur annule. */
export async function choisirEtLire(actuel?: FichierOuvert | null): Promise<FichierLu | null> {
  if (enTauri()) {
    const { open } = await import('@tauri-apps/plugin-dialog');
    const chemin = await open({
      title: t('Ouvrir un dossier'),
      // Dans le dossier du fichier ouvert (Linux ouvrait toujours le dossier personnel).
      defaultPath: dossierDe(actuel?.chemin) ?? actuel?.dossier,
      multiple: false,
      directory: false,
      filters: [{ name: t('Dossiers UniPos Plan, Trikker et Eendraadschema'), extensions: [EXTENSION, 'trik', 'eds'] }],
    });
    if (typeof chemin !== 'string') return null;
    const { readFile } = await import('@tauri-apps/plugin-fs');
    const texte = decoderTexte(await readFile(chemin));
    return { nom: await nomAffiche(chemin), chemin, texte, empreinte: await empreinteDe(chemin) };
  }
  if (fen().showOpenFilePicker) {
    try {
      const [poignee] = await fen().showOpenFilePicker!({ types: TYPES_OUVRIR, multiple: false });
      if (!poignee) return null;
      const f = await poignee.getFile();
      return { nom: f.name, poignee, texte: decoderTexte(new Uint8Array(await f.arrayBuffer())) };
    } catch (e) {
      if ((e as Error).name === 'AbortError') return null;
      throw e;
    }
  }
  return new Promise((resolve) => {
    const champ = document.createElement('input');
    champ.type = 'file';
    champ.accept = `.${EXTENSION},.trik,.eds`;
    champ.onchange = async () => {
      const f = champ.files?.[0];
      resolve(f ? { nom: f.name, texte: decoderTexte(new Uint8Array(await f.arrayBuffer())) } : null);
    };
    champ.click();
  });
}

/** Photos, images et PDF acceptés pour le fond du plan (aussi en majuscules : Linux les distingue). */
const TYPES_IMAGE: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  bmp: 'image/bmp',
  pdf: 'application/pdf',
  dxf: 'image/vnd.dxf',
};

/**
 * Photo, image ou PDF pour le fond du plan, dans le programme pour ordinateur (Windows, Linux) :
 * fenêtre de choix de Tauri, au titre traduit (celle du navigateur s'appelait « Select File » sous
 * Linux, essai du 14/11/2026). Renvoie null si l'utilisateur annule, et undefined ailleurs (Android,
 * où le champ du navigateur propose aussi l'appareil photo et la galerie ; navigateur).
 */
export async function choisirImageFond(): Promise<File | null | undefined> {
  if (!enTauri() || /Android/i.test(navigator.userAgent)) return undefined;
  const { open } = await import('@tauri-apps/plugin-dialog');
  const extensions = Object.keys(TYPES_IMAGE);
  const chemin = await open({
    title: t('Choisir une photo, un PDF ou un plan DXF'),
    multiple: false,
    directory: false,
    filters: [{ name: t('Photos, images, PDF et DXF'), extensions: [...extensions, ...extensions.map((e) => e.toUpperCase())] }],
  });
  if (typeof chemin !== 'string') return null;
  const { readFile } = await import('@tauri-apps/plugin-fs');
  const nom = nomDe(chemin);
  const type = TYPES_IMAGE[nom.split('.').pop()?.toLowerCase() ?? ''] ?? '';
  return new File([(await readFile(chemin)) as BlobPart], nom, { type });
}

/**
 * Fait choisir un fichier texte d'un autre genre (ex. une bibliothèque exportée, .json) et le lit.
 * Renvoie null si l'utilisateur annule.
 */
export async function choisirFichierTexte(type: { nom: string; extension: string; titre: string }): Promise<string | null> {
  if (enTauri()) {
    const { open } = await import('@tauri-apps/plugin-dialog');
    const chemin = await open({
      title: t(type.titre),
      multiple: false,
      directory: false,
      filters: [{ name: t(type.nom), extensions: [type.extension] }],
    });
    if (typeof chemin !== 'string') return null;
    const { readFile } = await import('@tauri-apps/plugin-fs');
    return decoderTexte(await readFile(chemin));
  }
  return new Promise((resolve) => {
    const champ = document.createElement('input');
    champ.type = 'file';
    champ.accept = `.${type.extension}`;
    champ.onchange = async () => {
      const fichier = champ.files?.[0];
      resolve(fichier ? decoderTexte(new Uint8Array(await fichier.arrayBuffer())) : null);
    };
    champ.click();
  });
}

/**
 * Écrit le dossier sans jamais abîmer l'ancien fichier (src-tauri/src/sauvegardes.rs, ecrire_sur). Adresse
 * d'Android (content://) : par l'extension de Tauri, seule à savoir y écrire.
 */
let ecriture: Promise<unknown> = Promise.resolve();
function ecrireSansAbimer(chemin: string, texte: string): Promise<void> {
  // L'une après l'autre : Ctrl + S deux fois de suite ne mélange pas deux écritures.
  const suite = ecriture.then(() => ecrire(chemin, texte));
  ecriture = suite.catch(() => undefined);
  return suite;
}

async function ecrire(chemin: string, texte: string): Promise<void> {
  if (!/^[a-z]{2,}:\/\//i.test(chemin)) {
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke('fichier_ecrire', { chemin, texte });
    return;
  }
  const { writeTextFile } = await import('@tauri-apps/plugin-fs');
  await writeTextFile(chemin, texte);
}

/**
 * Enregistre le texte. Sans `sous`, réécrit le fichier ouvert s'il est connu ; sinon (ou avec
 * « Enregistrer sous »), demande où enregistrer. Renvoie null si l'utilisateur annule.
 */
export async function enregistrerTexte(
  texte: string,
  actuel: FichierOuvert | null,
  nomPropose: string,
  sous: boolean,
): Promise<FichierOuvert | null> {
  if (enTauri()) {
    let chemin = !sous ? actuel?.chemin : undefined;
    if (!chemin) {
      const { save } = await import('@tauri-apps/plugin-dialog');
      const choisi = await save({
        title: t('Enregistrer sous'),
        defaultPath: cheminPropose(nomPropose, actuel),
        filters: [{ name: t('Dossier UniPos Plan'), extensions: [EXTENSION] }],
      });
      chemin = choisi ? ((await avecExtension(choisi, EXTENSION)) ?? undefined) : undefined;
      if (!chemin) return null;
    }
    await ecrireSansAbimer(chemin, texte);
    return { nom: await nomAffiche(chemin), chemin, empreinte: await empreinteDe(chemin) };
  }
  if (fen().showSaveFilePicker) {
    try {
      let poignee = !sous ? (actuel?.poignee as Poignee | undefined) : undefined;
      if (!poignee) poignee = await fen().showSaveFilePicker!({ suggestedName: nomPropose, types: TYPES_ENREGISTRER });
      const ecriture = await poignee.createWritable();
      await ecriture.write(texte);
      await ecriture.close();
      return { nom: poignee.name, poignee };
    } catch (e) {
      if ((e as Error).name === 'AbortError') return null;
      throw e;
    }
  }
  const lien = document.createElement('a');
  lien.href = URL.createObjectURL(new Blob([texte], { type: 'application/json' }));
  lien.download = nomPropose;
  lien.click();
  URL.revokeObjectURL(lien.href);
  return { nom: nomPropose };
}

/**
 * Enregistre un fichier binaire (ex. le PDF) à l'endroit choisi par l'utilisateur. Renvoie le
 * nom du fichier enregistré, ou null si l'utilisateur annule.
 */
export async function enregistrerOctets(
  octets: Uint8Array,
  nomPropose: string,
  type: { nom: string; extension: string; mime: string; titre?: string },
  pres?: FichierOuvert | null,
): Promise<string | null> {
  if (enTauri()) {
    const { save } = await import('@tauri-apps/plugin-dialog');
    const choisi = await save({
      title: t(type.titre ?? 'Enregistrer le PDF'),
      defaultPath: cheminPropose(nomPropose, pres),
      filters: [{ name: t(type.nom), extensions: [type.extension] }],
    });
    const chemin = choisi && (await avecExtension(choisi, type.extension));
    if (!chemin) return null;
    const { writeFile } = await import('@tauri-apps/plugin-fs');
    await writeFile(chemin, octets);
    return nomAffiche(chemin);
  }
  const blob = new Blob([octets as BlobPart], { type: type.mime });
  if (fen().showSaveFilePicker) {
    try {
      const poignee = await fen().showSaveFilePicker!({
        suggestedName: nomPropose,
        types: [{ description: t(type.nom), accept: { [type.mime]: [`.${type.extension}`] } }],
      });
      const ecriture = await poignee.createWritable();
      await ecriture.write(blob);
      await ecriture.close();
      return poignee.name;
    } catch (e) {
      if ((e as Error).name === 'AbortError') return null;
      throw e;
    }
  }
  const lien = document.createElement('a');
  lien.href = URL.createObjectURL(blob);
  lien.download = nomPropose;
  lien.click();
  URL.revokeObjectURL(lien.href);
  return nomPropose;
}

/**
 * Le fichier ouvert vient-il de Trikker (à ne jamais réécrire) ? Par son nom, ou par son contenu
 * (XML, alors qu'un dossier du logiciel est en JSON) : sur Android, le nom n'arrive pas toujours.
 */
export function estTrik(nom: string, texte?: string): boolean {
  return nom.toLowerCase().endsWith('.trik') || (texte !== undefined && /^﻿?\s*<(\?xml|Document)\b/.test(texte));
}

/** Nom proposé pour enregistrer : même nom, avec l'extension du logiciel. */
export function nomPourEnregistrer(nom: string | undefined): string {
  const base = (nom ?? t('Nouveau dossier')).replace(/\.(trik|eds|unipos|json)$/i, '');
  return `${base}.${EXTENSION}`;
}
