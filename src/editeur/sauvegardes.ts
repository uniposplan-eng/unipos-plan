// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Sauvegardes automatiques (réglées dans Configuration > Sauvegardes) : toutes les N minutes,
// si le dossier a changé depuis la dernière sauvegarde, une copie est écrite.
// Une seule sauvegarde par dossier, effacée dès que le dossier est bien enregistré : il n'en reste
// que si le programme a été fermé sans enregistrer ou s'est arrêté (demande du 8/11/2026).
// Chaque dossier a sa clé (deux « Nouveau dossier » ne se remplacent pas) : celle de son fichier
// une fois enregistré, sinon une clé propre à son ouverture.
// - Programme installé : dans un dossier interne du programme (partie Rust, src-tauri/src/sauvegardes.rs),
//   invisible dans les dossiers de l'utilisateur ; liste et dossier dans Configuration.
// - Navigateur (essais) : dans le stockage du navigateur.
// Une sauvegarde rouverte n'est liée à aucun fichier : « Enregistrer » demande un nouveau nom.

import { useSyncExternalStore } from 'react';
import { lireReglages } from '../config/reglages';
import { lireTexte, versTexte } from '../modele/fichier';
import type { DocumentUnipos } from '../modele/types';
import { demander, enTauri, QUESTION_PERTE } from './commandes-fichier';
import { afficherMessage, lireEtat, ouvrirDocument, travailNonEnregistre } from './etat';
import { t } from '../langues';

export interface InfoSauvegarde {
  fichier: string;
  dossier: string;
  /** « AAAA-MM-JJ HH.MM.SS ». */
  horodatage: string;
  /** Clé du dossier (vide pour les anciennes sauvegardes). */
  cle?: string;
}

const CLE = 'unipos-plan.sauvegardes';
const VERIFICATION_MS = 20_000;
/** Distingue les ouvertures de ce lancement du programme de celles des lancements précédents. */
const LANCEMENT = Math.random().toString(36).slice(2, 8) || 'x';
/** Sauvegarde rouverte (Configuration) : effacée elle aussi quand le dossier est enregistré. */
let origine: { ouvertures: number; cle: string } | null = null;

/** Petite empreinte (FNV-1a) du chemin du fichier : même fichier, même clé, d'un lancement à l'autre. */
function empreinte(texte: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < texte.length; i++) h = Math.imul(h ^ texte.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** Clé du dossier en cours. */
export function cleSauvegarde(): string {
  const { fichier, ouvertures } = lireEtat();
  return fichier?.chemin ? `f${empreinte(fichier.chemin)}` : `${LANCEMENT}-${ouvertures}`;
}

/** Efface les sauvegardes des clés données (dossier qui vient d'être enregistré). */
async function effacer(cles: string[]): Promise<void> {
  if (enTauri()) {
    await invoquer('sauvegarde_effacer', { cles });
    return;
  }
  window.localStorage.setItem(CLE, JSON.stringify(lireNavigateur().filter((s) => !s.cle || !cles.includes(s.cle))));
}

/**
 * Après un enregistrement réussi : plus besoin des sauvegardes de ce dossier (clé d'avant
 * l'enregistrement, clé de son fichier, et sauvegarde d'où il a été rouvert).
 */
export async function oublierSauvegardes(cleAvant: string): Promise<void> {
  const cles = new Set([cleAvant, cleSauvegarde()]);
  if (origine && origine.ouvertures === lireEtat().ouvertures) cles.add(origine.cle);
  try {
    await effacer([...cles]);
  } catch {
    // Sans gravité : la sauvegarde sera remplacée par la suivante.
  }
}

const deux = (v: number) => String(v).padStart(2, '0');

export function horodatage(d = new Date()): string {
  return `${d.getFullYear()}-${deux(d.getMonth() + 1)}-${deux(d.getDate())} ${deux(d.getHours())}.${deux(d.getMinutes())}.${deux(d.getSeconds())}`;
}

function nomDe(fichier: { nom: string } | null | undefined): string {
  return (fichier?.nom ?? t('Nouveau dossier')).replace(/\.(trik|unipos|json)$/i, '');
}

function nomDossier(): string {
  return nomDe(lireEtat().fichier);
}

/**
 * Reprise après un arrêt brutal (demande du 13/11/2026). À chaque sauvegarde automatique d'un
 * dossier pas enregistré, on note lequel ; la note est effacée quand tout est enregistré ou quand
 * l'utilisateur ferme le programme en acceptant de perdre son travail. Au démarrage, une note
 * restée là veut dire que le programme s'est arrêté sans prévenir (batterie, Android qui le ferme,
 * plantage) : on propose de reprendre la dernière sauvegarde de ce dossier.
 */
const CLE_REPRISE = 'unipos-plan.reprise';

function noterReprise(quoi: { cle: string; dossier: string; nom?: string } | null): void {
  try {
    if (quoi) window.localStorage.setItem(CLE_REPRISE, JSON.stringify(quoi));
    else window.localStorage.removeItem(CLE_REPRISE);
  } catch {
    // Stockage indisponible : pas de proposition au démarrage, les sauvegardes restent.
  }
}

/** L'utilisateur ferme en acceptant de perdre son travail : ne rien proposer au démarrage. */
export function oublierReprise(): void {
  noterReprise(null);
}

/**
 * Sauvegarde proposée au démarrage, montrée par la fenêtre de reprise (FenetreReprise). La question
 * est posée dans la page et non par une fenêtre d'Android : posée dans la première seconde du
 * démarrage, la fenêtre d'Android perdait la réponse (essai sur la tablette du 13/11/2026).
 */
let proposee: InfoSauvegarde | null = null;
/** Nom du dossier repris (« Maison.unipos ») : sans lui, le travail repris s'appelait « Nouveau dossier ». */
let nomRepris: string | undefined;
const abonnesReprise = new Set<() => void>();
const changerProposee = (s: InfoSauvegarde | null) => {
  proposee = s;
  abonnesReprise.forEach((f) => f());
};
export function useRepriseProposee(): InfoSauvegarde | null {
  return useSyncExternalStore(
    (f) => (abonnesReprise.add(f), () => abonnesReprise.delete(f)),
    () => proposee,
  );
}

/** Au démarrage : propose de reprendre le travail d'un dossier laissé non enregistré. */
export async function proposerReprise(): Promise<void> {
  let note: { cle?: string; nom?: string } | null = null;
  try {
    note = JSON.parse(window.localStorage.getItem(CLE_REPRISE) ?? 'null') as { cle?: string; nom?: string } | null;
  } catch {
    note = null;
  }
  if (!note?.cle) return;
  const s = (await listerSauvegardes().catch(() => [])).find((x) => x.cle === note.cle);
  nomRepris = typeof note.nom === 'string' ? note.nom : undefined;
  if (s) changerProposee(s);
  else noterReprise(null);
}

/** Réponse à la fenêtre de reprise : la note est effacée, et la sauvegarde ouverte si « Reprendre ». */
export async function repondreReprise(reprendre: boolean): Promise<void> {
  const s = proposee;
  changerProposee(null);
  noterReprise(null);
  if (reprendre && s) await ouvrirSauvegarde(s, nomRepris);
}

async function invoquer<T>(commande: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<T>(commande, args);
}

type Gardee = InfoSauvegarde & { texte: string };

function lireNavigateur(): Gardee[] {
  try {
    const lu: unknown = JSON.parse(window.localStorage.getItem(CLE) ?? '[]');
    // Seulement les sauvegardes complètes : une entrée abîmée donnait un écran blanc
    // (essai-reglages-abimes, 17/11/2026).
    const texte = (v: unknown) => typeof v === 'string';
    return Array.isArray(lu)
      ? (lu.filter(
          (s) =>
            typeof s === 'object' &&
            s !== null &&
            texte(s.fichier) &&
            texte(s.dossier) &&
            texte(s.horodatage) &&
            texte(s.texte) &&
            (s.cle === undefined || texte(s.cle)),
        ) as Gardee[])
      : [];
  } catch {
    return [];
  }
}

/**
 * Écrit une sauvegarde du dossier en cours (ou de celui donné par `quoi`). Renvoie false si elle
 * n'a pas pu être écrite.
 */
export async function sauvegarderMaintenant(
  document: DocumentUnipos = lireEtat().document,
  quoi: { cle: string; dossier: string } = { cle: cleSauvegarde(), dossier: nomDossier() },
): Promise<boolean> {
  const texte = versTexte(document);
  const { dossier, cle } = quoi;
  const quand = horodatage();
  try {
    if (enTauri()) {
      await invoquer('sauvegarde_ecrire', { nom: dossier, cle, horodatage: quand, texte });
      return true;
    }
    const fichier = t('Sauvegarde - {quand} - {dossier} [{cle}].unipos', { quand, dossier, cle });
    const gardees = [{ fichier, dossier, horodatage: quand, cle, texte }, ...lireNavigateur().filter((s) => s.cle !== cle)];
    window.localStorage.setItem(CLE, JSON.stringify(gardees.slice(0, 25)));
    return true;
  } catch {
    return false;
  }
}

/** Sauvegardes existantes, les plus récentes d'abord. */
export async function listerSauvegardes(): Promise<InfoSauvegarde[]> {
  if (enTauri()) return invoquer<InfoSauvegarde[]>('sauvegarde_lister');
  return lireNavigateur()
    .map(({ fichier, dossier, horodatage: h, cle }) => ({ fichier, dossier, horodatage: h, cle }))
    .sort((a, b) => b.horodatage.localeCompare(a.horodatage));
}

/** Rouvre une sauvegarde comme un nouveau dossier non enregistré (après la question si le dossier en cours ne l’est pas). */
export async function ouvrirSauvegarde(s: InfoSauvegarde, nom?: string): Promise<void> {
  if (travailNonEnregistre() && !(await demander(t(QUESTION_PERTE)))) return;
  try {
    const texte = enTauri()
      ? await invoquer<string>('sauvegarde_lire', { fichier: s.fichier })
      : (lireNavigateur().find((x) => x.fichier === s.fichier)?.texte ?? '');
    const { document } = lireTexte(texte);
    // Sans chemin : « Enregistrer » demandera où l'écrire (essai sur la tablette du 13/11/2026).
    ouvrirDocument(document, nom ? { nom } : null, true);
    origine = s.cle ? { ouvertures: lireEtat().ouvertures, cle: s.cle } : null;
    afficherMessage(
      t('Sauvegarde du {v1} ouverte (« {dossier} »). Enregistrez-la sous un nouveau nom.', {
        v1: s.horodatage.replace(/\./g, ':'),
        dossier: s.dossier,
      }),
    );
  } catch (e) {
    afficherMessage(t('Cette sauvegarde n’a pas pu être ouverte : {v1}', { v1: (e as Error).message ?? String(e) }), 'erreur');
  }
}

/** Ouvre le dossier des sauvegardes dans le gestionnaire de fichiers (Windows, Linux, Mac) et renvoie son chemin. */
export async function ouvrirDossierSauvegardes(): Promise<string | null> {
  return enTauri() ? invoquer<string>('sauvegarde_ouvrir_dossier') : null;
}

/**
 * Lance la surveillance : une sauvegarde est écrite quand le dossier a changé et que
 * l'intervalle choisi est écoulé depuis la précédente, et aussi dès que le programme passe en
 * arrière-plan. Renvoie la fonction qui l'arrête.
 */
export function demarrerSauvegardesAuto(): () => void {
  let dernierDocument = lireEtat().document;
  let dernierMisDeCote: DocumentUnipos | null = null;
  let dernierTemps = Date.now();
  const sauvegarder = (maintenant: boolean) => {
    const { actif, minutes } = lireReglages().sauvegardes;
    const etat = lireEtat();
    // Tout est enregistré : rien à proposer de reprendre au prochain démarrage.
    // (sauf pendant que la fenêtre de reprise attend sa réponse).
    if (!travailNonEnregistre() && !proposee) noterReprise(null);
    if (!actif) return;
    // Dossier mis de côté pendant qu'un exemple est ouvert, pas enregistré : sauvegardé lui aussi,
    // c'est lui qu'on proposera de reprendre (pas l'exemple).
    const cote = etat.exemple?.avant;
    if (cote?.modifie && cote.document !== dernierMisDeCote) {
      dernierMisDeCote = cote.document;
      const quoi = {
        cle: cote.fichier?.chemin ? `f${empreinte(cote.fichier.chemin)}` : `${LANCEMENT}-cote`,
        dossier: nomDe(cote.fichier),
      };
      void sauvegarderMaintenant(cote.document, quoi).then((ok) => ok && noterReprise({ ...quoi, nom: cote.fichier?.nom }));
    }
    const { document, modifie } = etat;
    if (!modifie || document === dernierDocument) return;
    if (!maintenant && Date.now() - dernierTemps < minutes * 60_000) return;
    dernierDocument = document;
    dernierTemps = Date.now();
    const quoi = { cle: cleSauvegarde(), dossier: nomDossier() };
    void sauvegarderMaintenant(document, quoi).then((ok) => {
      if (!ok) afficherMessage(t('La sauvegarde automatique n’a pas pu être écrite.'), 'erreur');
      else if (!etat.exemple) noterReprise({ ...quoi, nom: etat.fichier?.nom });
    });
  };
  const minuterie = window.setInterval(() => sauvegarder(false), VERIFICATION_MS);
  // Programme mis en arrière-plan (autre appli, écran éteint) : sur tablette et téléphone, Android
  // peut alors l'arrêter sans prévenir pour libérer de la mémoire. Essai sur la tablette du
  // 13/11/2026 : tout ce qui suivait la dernière sauvegarde était perdu ; on sauvegarde donc tout
  // de suite.
  // Sur Android, la page n'est pas prévenue (elle reste « visible ») : c'est la partie Rust du
  // programme qui envoie « unipos-arriere-plan » (src-tauri/src/lib.rs).
  const surCache = () => {
    if (window.document.visibilityState === 'hidden') sauvegarder(true);
  };
  const surArrierePlan = () => sauvegarder(true);
  window.document.addEventListener('visibilitychange', surCache);
  window.addEventListener('unipos-arriere-plan', surArrierePlan);
  return () => {
    window.clearInterval(minuterie);
    window.document.removeEventListener('visibilitychange', surCache);
    window.removeEventListener('unipos-arriere-plan', surArrierePlan);
  };
}
