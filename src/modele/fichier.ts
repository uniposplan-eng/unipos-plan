// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Format de fichier du logiciel : du JSON (texte lisible), avec un numéro de version pour
// pouvoir lire les anciens fichiers quand le format évoluera.

import { parcourir } from './arbre';
import { infosVides, nouvelId } from './document';
import { proprietesValides, typeElement } from './elements';
import { lirePlan } from './plan';
import { lireMetre } from '../materiel/metre';
import type { DocumentUnipos, InfosDocument, Noeud, ReglagesMultifilaire } from './types';
import { lireRetouches } from '../multifilaire/retouches';
import { lireMultiLibre } from '../multi/fichier';
import { bandesEnDemiCases } from '../impression/etiquettes';
import { champInconnu, FORMAT_MAX, formatAEcrire } from './version-format';
import { t } from '../langues';

export class ErreurFichier extends Error {}

/** Texte du fichier à enregistrer. */
export function versTexte(doc: DocumentUnipos): string {
  // Métré écrit tel qu'il sera relu : une liste vide (ligne ajoutée à la main puis retirée) restait
  // dans le fichier et disparaissait à la réouverture (essai-fenetres du 15/12/2026). De même le lien d'un double 2D
  // vers son jumeau effacé (essai-singe du 25/12/2026).
  return JSON.stringify(
    doc,
    function (cle: string, v: unknown) {
      if (this !== doc) return v;
      if (cle === 'schema') return jumeauxReciproques(doc.schema);
      return cle === 'metre' ? lireMetre(v) : cle === 'versionFormat' ? formatAEcrire(doc) : v;
    },
    1,
  );
}

/** Complète un objet avec les valeurs par défaut (pour les champs absents d'un vieux fichier). */
function completer<T>(defaut: T, lu: unknown): T {
  if (typeof defaut !== 'object' || defaut === null || Array.isArray(defaut)) {
    return (lu === undefined || lu === null || typeof lu !== typeof defaut ? defaut : lu) as T;
  }
  const source = (typeof lu === 'object' && lu !== null ? lu : {}) as Record<string, unknown>;
  const res: Record<string, unknown> = {};
  for (const [cle, valeur] of Object.entries(defaut)) res[cle] = completer(valeur, source[cle]);
  return res as T;
}

/** Vérifie et répare un nœud lu dans un fichier. Un type inconnu devient un « petit appareil ». */
function lireNoeud(lu: unknown, avertissements: string[]): Noeud {
  const o = (typeof lu === 'object' && lu !== null ? lu : {}) as Record<string, unknown>;
  let type = typeof o.type === 'string' ? o.type : '?';
  let proprietes = typeof o.proprietes === 'object' && o.proprietes !== null ? (o.proprietes as Record<string, unknown>) : {};
  if (type !== 'origine' && !typeElement(type)) {
    avertissements.push(t('Élément inconnu « {type} » remplacé par un petit appareil.', { type }));
    proprietes = { texte: '?' };
    type = 'petit-appareil';
  }
  if (o.enfants !== undefined && !Array.isArray(o.enfants))
    avertissements.push(t('Élément « {type} » abîmé : une partie n’est pas reprise.', { type }));
  const enfants = Array.isArray(o.enfants) ? o.enfants.map((e) => lireNoeud(e, avertissements)) : [];
  // Le programme ne range jamais d'objet dans une option (seulement textes, nombres, oui/non et
  // listes). Un objet venu d'un fichier abîmé (nom du circuit, adresse domotique…) s'écrivait
  // « [object Object] » sur le schéma, la légende et la liste des circuits : il est retiré, l'option
  // reprend sa valeur par défaut (essai des fichiers abîmés du 9/11/2026).
  const objet = (v: unknown) => typeof v === 'object' && v !== null && !Array.isArray(v);
  const garder = ([k, v]: [string, unknown]) => !objet(v) && !(Array.isArray(v) && k !== 'texte' && v.some(objet));
  if (!Object.entries(proprietes).every(garder)) {
    proprietes = Object.fromEntries(Object.entries(proprietes).filter(garder));
    avertissements.push(t('Élément « {type} » abîmé : une partie n’est pas reprise.', { type }));
  }
  // Options dans la forme du panneau des propriétés (fichier abîmé ou modifié à la main).
  const def = typeElement(type);
  if (def) proprietes = proprietesValides(def, proprietes);
  return { id: typeof o.id === 'string' && o.id ? o.id : nouvelId(), type, proprietes, enfants };
}

export interface Lecture {
  document: DocumentUnipos;
  avertissements: string[];
  /**
   * Une partie du fichier n'a pas été reprise (élément ou partie inconnus d'une version plus récente, fichier
   * abîmé) : le réécrire la détruirait, « Enregistrer » doit demander un autre nom.
   */
  perte: boolean;
}

/**
 * Deux éléments avec le même identifiant (coffrets assemblés à partir de copies d'un même fichier,
 * avant la correction du 14/10/2026) : le second reçoit un nouvel identifiant, sinon supprimer ou
 * afficher l'un agit sur l'autre. Le plan reste relié au premier.
 */
function sansDoublons(racine: Noeud): Noeud {
  const vus = new Set<string>();
  const aller = (n: Noeud): Noeud => {
    const id = vus.has(n.id) ? nouvelId() : n.id;
    vus.add(id);
    return { ...n, id, enfants: n.enfants.map(aller) };
  };
  return jumeauxReciproques(aller(racine));
}

/**
 * Double 2D copié avant le 24/12/2026 : la copie renvoyait aux interrupteurs de l'original (posés à sa
 * place sur le plan). Seuls deux interrupteurs qui se renvoient l'un à l'autre restent ensemble.
 */
function jumeauxReciproques(racine: Noeud): Noeud {
  const jumeaux = new Map<string, unknown>();
  parcourir(racine, (n) => n.proprietes.jumeau !== undefined && jumeaux.set(n.id, n.proprietes.jumeau));
  const aller = (n: Noeud): Noeud => {
    const { jumeau, ...reste } = n.proprietes;
    const seul = jumeau !== undefined && jumeaux.get(String(jumeau)) !== n.id;
    return { ...n, proprietes: seul ? reste : n.proprietes, enfants: n.enfants.map(aller) };
  };
  return jumeaux.size ? aller(racine) : racine;
}

/**
 * Bandes d'étiquettes : des listes de textes, de taille raisonnable (20 000 demi-cases au plus, soit
 * plus de mille bandes). Au-delà, le fichier est abîmé : une bande de 300 000 cases bloquait le
 * programme (essai de la nuit du 2/11/2026) ; les étiquettes repartent alors du schéma.
 */
const bandesValides = (v: unknown): v is string[][] =>
  Array.isArray(v) &&
  v.every((b) => Array.isArray(b) && b.every((c) => typeof c === 'string')) &&
  v.reduce((n: number, b: unknown[]) => n + b.length, 0) <= 20000;

/** Réglages du multifilaire : seulement ce qui est coché ou retouché (rien d'écrit sinon). */
function lireMultifilaire(v: unknown): Pick<DocumentUnipos, 'multifilaire'> {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const retouches = lireRetouches(o.retouches);
  const reglages: ReglagesMultifilaire = {
    ...(o.sansCouleurs === true ? { sansCouleurs: true } : {}),
    ...(o.borniers === true ? { borniers: true } : {}),
    ...(o.avecSymboles === true ? { avecSymboles: true } : {}),
    ...(retouches ? { retouches } : {}),
  };
  return Object.keys(reglages).length ? { multifilaire: reglages } : {};
}

/** Symboles, fils, notes et feuilles d'un multifilaire libre (0 sans contenu de cette forme) ; un texte vidé ne compte pas. */
function tailleMulti(v: unknown): number {
  const liste = (x: unknown) => (Array.isArray(x) ? x : []);
  const notes = (x: unknown) => liste(x).filter((n) => !(n?.genre === 'texte' && String(n.texte ?? '').trim() === ''));
  return liste((v as { feuilles?: unknown } | undefined)?.feuilles).reduce(
    (n: number, f: Record<string, unknown> | null) => n + 1 + liste(f?.elements).length + liste(f?.fils).length + notes(f?.notes).length,
    0,
  );
}

/** Lit le texte d'un fichier enregistré par le logiciel. */
export function lireTexte(texte: string): Lecture {
  let donnees: unknown;
  try {
    donnees = JSON.parse(texte.replace(/^\uFEFF/, ''));
  } catch {
    throw new ErreurFichier(t("Ce fichier n'est pas un dossier UniPos Plan (contenu illisible)."));
  }
  const o = donnees as Record<string, unknown>;
  if (o?.format !== 'unipos-plan') throw new ErreurFichier(t("Ce fichier n'est pas un dossier UniPos Plan."));
  if (typeof o.versionFormat !== 'number' || o.versionFormat > FORMAT_MAX) {
    throw new ErreurFichier(t('Ce dossier a été créé par une version plus récente du logiciel : mettez le logiciel à jour pour l’ouvrir.'));
  }
  const avertissements: string[] = [];
  const schema = sansDoublons(lireNoeud(o.schema, avertissements));
  if (schema.type !== 'origine') throw new ErreurFichier(t('Le schéma de ce dossier est abîmé (racine absente).'));
  const infos = completer<InfosDocument>(infosVides(), o.infos);
  // Journal des modifications : des lignes de trois textes.
  infos.journal = (Array.isArray(infos.journal) ? infos.journal : []).map((l) => completer({ version: '', date: '', description: '' }, l));
  const plan = lirePlan(o.plan, (n) => lireNoeud(n, avertissements), avertissements);
  const multi = lireMultiLibre(o.multiLibre);
  if (o.plan !== undefined && !Array.isArray((o.plan as { pages?: unknown } | null)?.pages))
    avertissements.push(t('Le plan de position de ce dossier est illisible : il n’est pas repris.'));
  // Parties qu'une version plus récente aurait ajoutées : dites, jamais laissées de côté en silence.
  for (const cle of Object.keys(o).filter(champInconnu))
    avertissements.push(t('Partie « {nom} » de ce dossier inconnue de cette version : elle n’est pas reprise.', { nom: cle }));
  if (tailleMulti(o.multiLibre) > tailleMulti(multi.multiLibre))
    avertissements.push(t('Schéma multifilaire : une partie de ce dossier est inconnue ou abîmée, elle n’est pas reprise.'));
  return {
    document: {
      format: 'unipos-plan',
      versionFormat: 2,
      infos,
      schema,
      plan,
      ...(bandesValides(o.bandesEtiquettes)
        ? { bandesEtiquettes: o.bandesEtiquettes }
        : bandesValides(o.etiquettes)
          ? { bandesEtiquettes: bandesEnDemiCases(o.etiquettes) }
          : {}),
      ...(lireMetre(o.metre) ? { metre: lireMetre(o.metre) } : {}),
      ...lireMultifilaire(o.multifilaire),
      ...multi,
    },
    avertissements,
    perte: avertissements.length > 0,
  };
}
