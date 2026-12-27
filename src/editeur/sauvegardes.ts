// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Sauvegardes automatiques (réglées dans Configuration > Sauvegardes) : toutes les N minutes,
// si le dossier a changé depuis la dernière sauvegarde, une copie est écrite.
// Une seule sauvegarde par dossier, effacée dès que le dossier est bien enregistré : il n'en reste
// que si le programme a été fermé sans enregistrer ou s'est arrêté (demande du 8/11/2026).
// Chaque dossier a sa clé (deux « Nouveau dossier » ne se remplacent pas) : celle de son fichier et de cette
// fenêtre du programme une fois enregistré, sinon une clé propre à son ouverture.
// - Programme installé : dans un dossier interne du programme (partie Rust, src-tauri/src/sauvegardes.rs),
//   invisible dans les dossiers de l'utilisateur ; liste et dossier dans Configuration.
// - Navigateur (essais) : dans le stockage du navigateur.
// Une sauvegarde rouverte n'est liée à aucun fichier : « Enregistrer » demande un nouveau nom.

import { useSyncExternalStore } from 'react';
import { lireReglages } from '../config/reglages';
import { lireTexte, versTexte } from '../modele/fichier';
import type { DocumentUnipos } from '../modele/types';
import { demander, enTauri, MESSAGE_PERTE, QUESTION_PERTE } from './commandes-fichier';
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

/** Petite empreinte (FNV-1a) du chemin du fichier : même fichier, même début de clé, d'un lancement à l'autre. */
function empreinte(texte: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < texte.length; i++) h = Math.imul(h ^ texte.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(16).padStart(8, '0');
}

/**
 * Clé d'un fichier, propre à cette fenêtre du programme : le même fichier ouvert dans deux fenêtres donnait la même
 * clé, et la sauvegarde de l'une remplaçait celle de l'autre (sous Linux, une fenêtre ne voit pas les notes de
 * l'autre ; essai du 25/12/2026). Un travail perdu de ce même fichier attend encore d'être repris (arrêt brutal, ou autre fenêtre) :
 * une autre clé, pour que la sauvegarde de maintenant ne prenne pas la place de la sienne (25/12/2026).
 */
function cleFichier(chemin: string, secours: string): string {
  const cle = `f${empreinte(chemin)}-${LANCEMENT}`;
  return cle !== notee && cle !== remplacee && lireNotes().some((n) => n.cle === cle) ? secours : cle;
}

/** Clé choisie une fois pour toutes à chaque ouverture (et à chaque nouveau nom). */
let choisie: { ouvertures: number; chemin: string; cle: string } | null = null;

/** Clé du dossier en cours. */
export function cleSauvegarde(): string {
  const { fichier, ouvertures } = lireEtat();
  const secours = `${LANCEMENT}-${ouvertures}`;
  const chemin = fichier?.chemin;
  if (!chemin) return secours;
  if (choisie?.ouvertures !== ouvertures || choisie.chemin !== chemin) choisie = { ouvertures, chemin, cle: cleFichier(chemin, secours) };
  return choisie.cle;
}

/**
 * Sauvegardes du même fichier laissées par des lancements terminés et que personne n'attend (« Ne rien reprendre ») :
 * remplacées par celle de maintenant, une seule par plan (demande du 8/11/2026). Jamais celle d'un travail encore à
 * reprendre, ni rien tant qu'une autre fenêtre est ouverte : c'est peut-être la sienne.
 */
async function clesDepassees(chemin: string | undefined): Promise<string[]> {
  if (!chemin || (await autreFenetreOuverte())) return [];
  const debut = `f${empreinte(chemin)}`;
  const attendues = new Set([notee, remplacee, ...lireNotes().flatMap((n) => [n.cle, n.remplace])]);
  return (await listerSauvegardes()).flatMap((s) =>
    s.cle && (s.cle === debut || s.cle.startsWith(`${debut}-`)) && s.horodatage < DEBUT && !attendues.has(s.cle) ? [s.cle] : [],
  );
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
  const chemin = lireEtat().fichier?.chemin;
  try {
    await effacer([...cles]);
    const depassees = await clesDepassees(chemin);
    if (depassees.length) await effacer(depassees);
  } catch {
    // Sans gravité : la sauvegarde sera remplacée par la suivante.
  }
}

const deux = (v: number) => String(v).padStart(2, '0');

export function horodatage(d = new Date()): string {
  return `${d.getFullYear()}-${deux(d.getMonth() + 1)}-${deux(d.getDate())} ${deux(d.getHours())}.${deux(d.getMinutes())}.${deux(d.getSeconds())}`;
}

/** Début de ce lancement du programme. */
const DEBUT = horodatage();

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
 * Une note par dossier, chacune à sa place (« unipos-plan.reprise.clé ») : avec une seule pour tout le programme, deux
 * fenêtres arrêtées ensemble n'en faisaient retrouver qu'une (essai sous Linux du 25/12/2026).
 */
const PREFIXE_REPRISE = 'unipos-plan.reprise.';
/** Note unique des versions jusqu'à la 1.0.110. */
const ANCIENNE_REPRISE = 'unipos-plan.reprise';

interface NoteReprise {
  cle: string;
  dossier?: string;
  nom?: string;
  /** Note précédente de la même fenêtre, à oublier dès que la sauvegarde de celle-ci existe. */
  remplace?: string;
}

/** Clé notée par ce lancement : la note d'une autre fenêtre du programme n'est jamais effacée d'ici. */
let notee: string | null = null;
/** Clé notée avant elle, gardée tant que la nouvelle sauvegarde n'est pas écrite. */
let remplacee: string | null = null;

/** Notes laissées par toutes les fenêtres du programme. */
function lireNotes(): NoteReprise[] {
  const notes: NoteReprise[] = [];
  try {
    for (const k of Object.keys(window.localStorage)) {
      if (k !== ANCIENNE_REPRISE && !k.startsWith(PREFIXE_REPRISE)) continue;
      try {
        const n = JSON.parse(window.localStorage.getItem(k) ?? 'null') as NoteReprise | null;
        if (n && typeof n.cle === 'string' && n.cle && !notes.some((x) => x.cle === n.cle)) notes.push(n);
      } catch {
        // Note illisible : laissée de côté.
      }
    }
  } catch {
    // Stockage indisponible : rien à reprendre.
  }
  return notes;
}

/** Efface la note de reprise de ce dossier, jamais celle d'une autre fenêtre. */
function effacerNote(cle: string | null | undefined): void {
  if (!cle) return;
  try {
    window.localStorage.removeItem(PREFIXE_REPRISE + cle);
    const note = JSON.parse(window.localStorage.getItem(ANCIENNE_REPRISE) ?? 'null') as { cle?: string } | null;
    if (note?.cle === cle) window.localStorage.removeItem(ANCIENNE_REPRISE);
  } catch {
    // Note illisible ou stockage indisponible : rien à effacer.
  }
}

/**
 * Note le dossier à reprendre, avant même d'écrire sa sauvegarde : quand Android refait l'écran du programme ou
 * l'arrête, la page n'a plus la réponse du disque et la reprise n'était pas proposée (essai sur la tablette du
 * 25/12/2026). Renvoie la fonction à appeler ensuite : sauvegarde écrite, la note d'avant de cette fenêtre est
 * oubliée ; ratée, elle est remise.
 */
function noterReprise(quoi: NoteReprise): (ecrite: boolean) => void {
  const place = PREFIXE_REPRISE + quoi.cle;
  if (notee && notee !== quoi.cle) {
    // Une note pas encore confirmée par sa sauvegarde ne sert à rien : seule la dernière confirmée est gardée.
    if (remplacee) effacerNote(notee);
    else remplacee = notee;
  }
  if (remplacee === quoi.cle) remplacee = null;
  notee = quoi.cle;
  try {
    const avant = window.localStorage.getItem(place);
    window.localStorage.setItem(place, JSON.stringify({ ...quoi, ...(remplacee ? { remplace: remplacee } : {}) }));
    return (ecrite) => {
      if (notee !== quoi.cle) return;
      if (ecrite) {
        effacerNote(remplacee);
        remplacee = null;
      } else if (avant === null) {
        window.localStorage.removeItem(place);
        notee = remplacee;
        remplacee = null;
      }
    };
  } catch {
    // Stockage indisponible : pas de proposition au démarrage, les sauvegardes restent.
    return () => undefined;
  }
}

/** L'utilisateur ferme en acceptant de perdre son travail : ne rien proposer au démarrage. */
export function oublierReprise(): void {
  effacerNote(notee);
  effacerNote(remplacee);
  notee = null;
  remplacee = null;
}

/** Un autre UniPos Plan est-il ouvert sur cet ordinateur ? (src-tauri/src/fenetres.rs) */
export async function autreFenetreOuverte(): Promise<boolean> {
  return enTauri() && (await invoquer<boolean>('fenetre_seule').catch(() => true)) === false;
}

/**
 * Sauvegardes proposées au démarrage, montrées par la fenêtre de reprise (FenetreReprise). La question
 * est posée dans la page et non par une fenêtre d'Android : posée dans la première seconde du
 * démarrage, la fenêtre d'Android perdait la réponse (essai sur la tablette du 13/11/2026).
 * Avec le nom du dossier repris (« Maison.unipos ») : sans lui, le travail repris s'appelait « Nouveau dossier ».
 */
export type RepriseProposee = InfoSauvegarde & { cle: string; nom?: string };
let proposees: RepriseProposee[] = [];
const abonnesReprise = new Set<() => void>();
const changerProposees = (s: RepriseProposee[]) => {
  proposees = s;
  abonnesReprise.forEach((f) => f());
};
export function useReprisesProposees(): RepriseProposee[] {
  return useSyncExternalStore(
    (f) => (abonnesReprise.add(f), () => abonnesReprise.delete(f)),
    () => proposees,
  );
}

/** Au démarrage : propose de reprendre le travail des dossiers laissés non enregistrés, le plus récent d'abord. */
export async function proposerReprise(): Promise<void> {
  if (!lireNotes().length) return;
  // Travail d'une autre fenêtre encore ouverte : elle ne s'est pas arrêtée.
  if (await autreFenetreOuverte()) return;
  // Sauvegardes illisibles pour le moment : les notes restent, pour la prochaine fois.
  const liste = await listerSauvegardes().catch(() => null);
  if (!liste) return;
  const existe = (cle: string) => liste.some((s) => s.cle === cle);
  for (const n of lireNotes()) if (n.remplace && existe(n.cle)) effacerNote(n.remplace);
  const notes = lireNotes();
  for (const n of notes) if (!existe(n.cle)) effacerNote(n.cle);
  const vues = new Set<string>();
  changerProposees(
    liste.flatMap((s) => {
      const note = notes.find((n) => n.cle === s.cle);
      if (!note || vues.has(note.cle)) return [];
      vues.add(note.cle);
      return [{ ...s, cle: note.cle, nom: typeof note.nom === 'string' ? note.nom : undefined }];
    }),
  );
}

/**
 * Réponse à la fenêtre de reprise. Sauvegarde choisie : elle est ouverte, et sa note reste jusqu'à ce que le travail
 * soit enregistré ou sauvegardé de nouveau (un deuxième arrêt juste après « Reprendre » ne proposait plus rien, essai
 * sous Linux du 25/12/2026). Celles des autres dossiers aussi : reproposées au prochain démarrage. Pas ouverte
 * (« Annuler » à la question, fichier illisible) : tout reste. Rien à reprendre (null) : les notes sont effacées, les
 * sauvegardes restent dans Configuration.
 */
export async function repondreReprise(choix: RepriseProposee | null): Promise<void> {
  const toutes = proposees;
  changerProposees([]);
  if (!choix) {
    toutes.forEach((s) => effacerNote(s.cle));
    return;
  }
  if (!(await ouvrirSauvegarde(choix, choix.nom))) return;
  if (notee !== choix.cle) oublierReprise();
  notee = choix.cle;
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

/** Rouvre une sauvegarde comme un nouveau dossier non enregistré (après la question si le dossier en cours ne l’est pas). Vrai si elle est ouverte. */
export async function ouvrirSauvegarde(s: InfoSauvegarde, nom?: string): Promise<boolean> {
  if (travailNonEnregistre() && !(await demander(t(QUESTION_PERTE)))) return false;
  try {
    const texte = enTauri()
      ? await invoquer<string>('sauvegarde_lire', { fichier: s.fichier })
      : (lireNavigateur().find((x) => x.fichier === s.fichier)?.texte ?? '');
    const { document, perte, avertissements } = lireTexte(texte);
    // Sans chemin : « Enregistrer » demandera où l'écrire (essai sur la tablette du 13/11/2026).
    ouvrirDocument(document, nom ? { nom } : null, true);
    // Partie pas reprise : la sauvegarde n'est pas effacée quand le dossier est enregistré.
    origine = s.cle && !perte ? { ouvertures: lireEtat().ouvertures, cle: s.cle } : null;
    afficherMessage(
      [
        t('Sauvegarde du {v1} ouverte (« {dossier} »). Enregistrez-la sous un nouveau nom.', {
          v1: s.horodatage.replace(/\./g, ':'),
          dossier: s.dossier,
        }),
        ...(perte ? [t(MESSAGE_PERTE), ...avertissements] : []),
      ].join('\n'),
      perte ? 'erreur' : 'info',
    );
    return true;
  } catch (e) {
    afficherMessage(t('Cette sauvegarde n’a pas pu être ouverte : {v1}', { v1: (e as Error).message ?? String(e) }), 'erreur');
    return false;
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
  let dernierDocument: DocumentUnipos | null = null;
  let dernierMisDeCote: DocumentUnipos | null = null;
  let dernierTemps = Date.now();
  const sauvegarder = (maintenant: boolean) => {
    const { actif, minutes } = lireReglages().sauvegardes;
    const etat = lireEtat();
    // Tout est enregistré : rien à proposer de reprendre au prochain démarrage.
    if (!travailNonEnregistre()) oublierReprise();
    if (!actif) return;
    // Dossier mis de côté pendant qu'un exemple est ouvert, pas enregistré : sauvegardé lui aussi,
    // c'est lui qu'on proposera de reprendre (pas l'exemple).
    const cote = etat.exemple?.avant;
    if (cote?.modifie && cote.document !== dernierMisDeCote) {
      dernierMisDeCote = cote.document;
      const quoi = {
        cle: cote.fichier?.chemin ? cleFichier(cote.fichier.chemin, `${LANCEMENT}-cote`) : `${LANCEMENT}-cote`,
        dossier: nomDe(cote.fichier),
      };
      const confirmer = noterReprise({ ...quoi, nom: cote.fichier?.nom });
      void sauvegarderMaintenant(cote.document, quoi).then(confirmer);
    }
    const { document, modifie } = etat;
    if (!modifie || document === dernierDocument) return;
    if (!maintenant && Date.now() - dernierTemps < minutes * 60_000) return;
    dernierDocument = document;
    dernierTemps = Date.now();
    const quoi = { cle: cleSauvegarde(), dossier: nomDossier() };
    const confirmer = etat.exemple ? () => undefined : noterReprise({ ...quoi, nom: etat.fichier?.nom });
    void sauvegarderMaintenant(document, quoi).then((ok) => {
      confirmer(ok);
      if (ok)
        void clesDepassees(etat.fichier?.chemin)
          .then((cles) => (cles.length ? effacer(cles) : undefined))
          .catch(() => undefined);
      else {
        // Réessayée après le même délai, même sans nouveau changement.
        dernierDocument = null;
        afficherMessage(t('La sauvegarde automatique n’a pas pu être écrite.'), 'erreur');
      }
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
