// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Commandes de fichier (Nouveau, Ouvrir, Enregistrer, Quitter), partagées par la barre de
// l'onglet Document et les raccourcis clavier.

import { NOM_PRODUIT } from '../config/produit';
import { departNouveauDossier } from '../config/reglages';
import { nouveauDocument } from '../modele/document';
import type { DocumentUnipos } from '../modele/types';
import { ErreurFichier, lireTexte, versTexte } from '../modele/fichier';
import { ErreurImport, importerTrik } from '../import/trik';
import { estEds, importerEds } from '../import/eds';
import { afficherMessage, changerOnglet, lireEtat, marquerEnregistre, ouvrirDocument, travailNonEnregistre } from './etat';
import {
  choisirEtLire,
  dossierDe,
  empreinteDe,
  enregistrerTexte,
  estTrik,
  nomPourEnregistrer,
  type FichierLu,
  lireAdresse,
} from './fichiers';
import { cleSauvegarde, oublierSauvegardes } from './sauvegardes';
import { t } from '../langues';

export const enTauri = () => '__TAURI_INTERNALS__' in window;

/**
 * Pose une question Oui/Non (fenêtre Windows dans le programme, sinon celle du navigateur).
 * `oui` et `non` : textes des deux boutons.
 */
export async function demander(question: string, oui = t('Continuer'), non = t('Annuler')): Promise<boolean> {
  if (enTauri()) {
    const { ask } = await import('@tauri-apps/plugin-dialog');
    return ask(question, { title: NOM_PRODUIT, kind: 'warning', okLabel: oui, cancelLabel: non });
  }
  return window.confirm(question);
}

/**
 * Texte d'une erreur de lecture ou d'écriture. Tauri rejette avec une simple chaîne (d'où
 * « undefined » avant, essai Linux du 8/11/2026) ; les cas courants sont dits en clair.
 */
export function texteErreur(e: unknown): string {
  const brut = e instanceof Error ? e.message : typeof e === 'string' ? e : String(e);
  if (/os error 2\b|no such file|not found|cannot find|introuvable/i.test(brut))
    return t('fichier introuvable (déplacé, renommé ou effacé ?)');
  if (
    /os error (5|13)\b|permission denied|permission denial|securityexception|access is denied|accès refusé|read-only|lecture seule/i.test(
      brut,
    )
  )
    return t('accès refusé (fichier en lecture seule, ou dossier protégé)');
  if (/os error 21\b|is a directory/i.test(brut)) return t('c’est un dossier de l’ordinateur, pas un fichier');
  if (/os error (28|112)\b|no space|disk full/i.test(brut)) return t('le disque est plein');
  // Essai du 9/11/2026 : ces erreurs arrivaient telles quelles (en anglais ou en français).
  if (/os error (123|206|36)\b|too long|syntaxe du nom|invalid filename/i.test(brut))
    return t('nom de fichier trop long ou avec des caractères interdits');
  if (/forbidden path|not allowed|non autorisé|extension non valable/i.test(brut))
    return t('accès refusé (fichier en lecture seule, ou dossier protégé)');
  return brut;
}

/** Message affiché quand un fichier ne s'ouvre pas. */
export function messageOuverture(e: unknown): string {
  if (e instanceof ErreurFichier || e instanceof ErreurImport) return e.message;
  return t('Impossible d’ouvrir ce fichier : {v1}', { v1: texteErreur(e) });
}

// liste-a-traduire (affichée avec t())
export const QUESTION_PERTE = 'Le dossier en cours n’est pas enregistré. Continuer sans l’enregistrer ?';

export async function nouveau(): Promise<void> {
  if (travailNonEnregistre() && !(await demander(t(QUESTION_PERTE)))) return;
  ouvrirDocument(nouveauDocument(departNouveauDossier()), null);
}

/** Nombre d'éléments du schéma (sans la racine), pour confirmer qu'un dossier est bien ouvert. */
function compterElements(n: { enfants: { enfants: unknown[] }[] }): number {
  return n.enfants.reduce((s, e) => s + 1 + compterElements(e as typeof n), 0);
}

// liste-a-traduire (affichée avec t())
export const MESSAGE_PERTE =
  'Une partie de ce fichier n’a pas pu être reprise (fichier abîmé, ou fait avec une version plus récente : mettez alors le logiciel à jour). Le fichier d’origine reste intact : « Enregistrer » demandera un autre nom.';

/** « Maison.unipos » → « Maison (copie).unipos ». */
const nomDeCopie = (nom: string): string => nomPourEnregistrer(t('{titre} (copie)', { titre: nom.replace(/\.(unipos|json)$/i, '') }));

/**
 * Dossier d'un autre fichier (coffret à reprendre) : du logiciel, de Trikker ou d'Eendraadschema.
 * `remarques` : textes d'Eendraadschema sans place sur le schéma, à garder dans celles du dossier ouvert.
 */
export async function lireAutreDossier(f: FichierLu): Promise<{ document: DocumentUnipos; avertissements: string[]; remarques?: string }> {
  if (estEds(f.nom, f.texte)) {
    const lu = await importerEds(f.texte);
    return { ...lu, remarques: lu.document.infos.remarques };
  }
  return estTrik(f.nom, f.texte) ? importerTrik(f.texte) : lireTexte(f.texte);
}

/** Ouvre le contenu d'un fichier : dossier du logiciel, ou fichier Trikker ou Eendraadschema à importer. */
export async function ouvrirContenu(f: FichierLu): Promise<void> {
  if (estEds(f.nom, f.texte)) {
    const r = await importerEds(f.texte);
    // Comme pour Trikker : le fichier d'origine n'est jamais réécrit.
    const nom = /\.eds$/i.test(f.nom) ? f.nom.replace(/\.eds$/i, '') : t('Import Eendraadschema');
    ouvrirDocument(r.document, { nom: nomPourEnregistrer(nom), dossier: dossierDe(f.chemin) }, true);
    changerOnglet('schema');
    afficherMessage(
      [
        t('Fichier Eendraadschema importé : {elements} éléments repris dans le schéma.', { elements: r.elements }),
        ...r.avertissements,
      ].join('\n'),
    );
  } else if (estTrik(f.nom, f.texte)) {
    const r = importerTrik(f.texte);
    // Le fichier Trikker n'est jamais réécrit : « Enregistrer » demandera un nouveau nom (sans le
    // vrai nom, qu'Android ne donne pas toujours : « Import Trikker »).
    const nom = /\.trik$/i.test(f.nom) ? f.nom : t('Import Trikker');
    ouvrirDocument(r.document, { nom: nomPourEnregistrer(nom), dossier: dossierDe(f.chemin) }, true);
    changerOnglet('schema');
    const pages = r.document.plan.pages.length;
    afficherMessage(
      [
        t('Fichier Trikker importé : {elements} éléments repris dans le schéma.', { elements: r.elements }),
        ...(pages > 1 ? [t('Plan de position : {pages} pages (onglets « Page 1 », « Page 2 »… sous le plan).', { pages })] : []),
        ...r.avertissements,
      ].join('\n'),
    );
  } else {
    const lu = lireTexte(f.texte);
    // Une partie n'a pas été reprise : le fichier d'origine est oublié, pour que « Enregistrer » ne le
    // réécrive jamais sans elle.
    ouvrirDocument(
      lu.document,
      lu.perte
        ? { nom: nomDeCopie(f.nom), dossier: dossierDe(f.chemin) }
        : { nom: f.nom, chemin: f.chemin, poignee: f.poignee, empreinte: f.empreinte },
    );
    changerOnglet('schema');
    afficherMessage(
      [
        t('Dossier ouvert : {nom} ({v2} éléments).', { nom: f.nom, v2: compterElements(lu.document.schema) }),
        ...(lu.perte ? [t(MESSAGE_PERTE)] : []),
        ...lu.avertissements,
      ].join('\n'),
      lu.perte ? 'erreur' : 'info',
    );
  }
}

/**
 * Fichier envoyé par une autre appli (« Ouvrir avec » de Mes fichiers, pièce jointe, « Partager »),
 * au démarrage ou pendant que le programme est ouvert : il est ouvert, après la question « non
 * enregistré » s'il le faut. Renvoie false s'il n'y en avait pas.
 */
export async function ouvrirFichierRecu(): Promise<boolean> {
  if (!enTauri()) return false;
  const { invoke } = await import('@tauri-apps/api/core');
  const adresse = (await invoke<string[]>('fichiers_ouverts').catch(() => [] as string[]))[0];
  if (!adresse) return false;
  if (travailNonEnregistre() && !(await demander(t(QUESTION_PERTE)))) return true;
  try {
    await ouvrirContenu(await lireAdresse(adresse));
  } catch (e) {
    afficherMessage(messageOuverture(e), 'erreur');
  }
  return true;
}

export async function ouvrir(): Promise<void> {
  if (travailNonEnregistre() && !(await demander(t(QUESTION_PERTE)))) return;
  try {
    const f = await choisirEtLire(lireEtat().fichier);
    if (f) await ouvrirContenu(f);
  } catch (e) {
    afficherMessage(messageOuverture(e), 'erreur');
  }
}

/**
 * Le fichier a-t-il été changé par un autre programme (autre ordinateur par OneDrive…) depuis son
 * ouverture ou son dernier enregistrement ? Sans cette question, « Enregistrer » écrasait ces
 * changements sans rien dire (essai Linux du 8/11/2026).
 */
async function changeAilleurs(fichier: { chemin?: string; empreinte?: string } | null): Promise<boolean> {
  if (!fichier?.chemin || !fichier.empreinte) return false;
  const maintenant = await empreinteDe(fichier.chemin);
  return maintenant !== undefined && maintenant !== fichier.empreinte;
}

export async function enregistrer(sous: boolean): Promise<void> {
  const { document, fichier, ouvertures } = lireEtat();
  const cleAvant = cleSauvegarde();
  if (
    !sous &&
    (await changeAilleurs(fichier)) &&
    !(await demander(
      t(
        'Le fichier « {nom} » a été modifié ailleurs depuis son ouverture (par exemple sur un autre ordinateur). Le remplacer quand même ? Ses changements faits ailleurs seraient perdus.',
        { nom: fichier!.nom },
      ),
      t('Remplacer'),
      t('Enregistrer sous'),
    ))
  )
    sous = true;
  try {
    const res = await enregistrerTexte(versTexte(document), fichier, nomPourEnregistrer(fichier?.nom), sous);
    if (res) {
      if (marquerEnregistre(res, document, ouvertures)) void oublierSauvegardes(cleAvant);
      afficherMessage(t('Dossier enregistré : {nom}', { nom: res.nom }));
    }
  } catch (e) {
    const texte = t('Impossible d’enregistrer : {v1}', { v1: texteErreur(e) });
    afficherMessage(texte, 'erreur');
    // Le fichier ouvert ne peut pas être réécrit : proposer un autre nom ou un autre endroit.
    if (
      !sous &&
      fichier?.chemin &&
      (await demander(t('{texte}.\nL’enregistrer sous un autre nom ou ailleurs ?', { texte }), t('Enregistrer sous')))
    )
      await enregistrer(true);
  }
}

/** Ferme le programme, après la question « non enregistré » s'il le faut. */
export async function quitter(): Promise<void> {
  if (!enTauri() || (travailNonEnregistre() && !(await demander(t(QUESTION_PERTE))))) return;
  // Travail abandonné exprès : rien à proposer de reprendre au prochain démarrage.
  (await import('./sauvegardes')).oublierReprise();
  const { invoke } = await import('@tauri-apps/api/core');
  await invoke('quitter');
}
