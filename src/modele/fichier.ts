// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Format de fichier du logiciel : du JSON (texte lisible), avec un numéro de version pour
// pouvoir lire les anciens fichiers quand le format évoluera.

import { infosVides, nouvelId } from './document';
import { proprietesValides, typeElement } from './elements';
import { lirePlan } from './plan';
import type { DocumentUnipos, InfosDocument, Noeud } from './types';
import { bandesEnDemiCases } from '../impression/etiquettes';
import { t } from '../langues';

export class ErreurFichier extends Error {}

/** Texte du fichier à enregistrer. */
export function versTexte(doc: DocumentUnipos): string {
  return JSON.stringify(doc, null, 1);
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
  let type = typeof o.type === 'string' ? o.type : 'petit-appareil';
  let proprietes = typeof o.proprietes === 'object' && o.proprietes !== null ? (o.proprietes as Record<string, unknown>) : {};
  if (type !== 'origine' && !typeElement(type)) {
    avertissements.push(t('Élément inconnu « {type} » remplacé par un petit appareil.', { type }));
    proprietes = { texte: '?' };
    type = 'petit-appareil';
  }
  const enfants = Array.isArray(o.enfants) ? o.enfants.map((e) => lireNoeud(e, avertissements)) : [];
  // Le programme ne range jamais d'objet dans une option (seulement textes, nombres, oui/non et
  // listes). Un objet venu d'un fichier abîmé (nom du circuit, adresse domotique…) s'écrivait
  // « [object Object] » sur le schéma, la légende et la liste des circuits : il est retiré, l'option
  // reprend sa valeur par défaut (essai des fichiers abîmés du 9/11/2026).
  const objet = (v: unknown) => typeof v === 'object' && v !== null && !Array.isArray(v);
  const garder = ([k, v]: [string, unknown]) => !objet(v) && !(Array.isArray(v) && k !== 'texte' && v.some(objet));
  if (!Object.entries(proprietes).every(garder)) proprietes = Object.fromEntries(Object.entries(proprietes).filter(garder));
  // Options dans la forme du panneau des propriétés (fichier abîmé ou modifié à la main).
  const def = typeElement(type);
  if (def) proprietes = proprietesValides(def, proprietes);
  return { id: typeof o.id === 'string' && o.id ? o.id : nouvelId(), type, proprietes, enfants };
}

export interface Lecture {
  document: DocumentUnipos;
  avertissements: string[];
}

/** Lit le texte d'un fichier enregistré par le logiciel. */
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
  return aller(racine);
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

export function lireTexte(texte: string): Lecture {
  let donnees: unknown;
  try {
    donnees = JSON.parse(texte.replace(/^\uFEFF/, ''));
  } catch {
    throw new ErreurFichier(t("Ce fichier n'est pas un dossier UniPos Plan (contenu illisible)."));
  }
  const o = donnees as Record<string, unknown>;
  if (o?.format !== 'unipos-plan') throw new ErreurFichier(t("Ce fichier n'est pas un dossier UniPos Plan."));
  if (typeof o.versionFormat !== 'number' || o.versionFormat > 2) {
    throw new ErreurFichier(t('Ce dossier a été créé par une version plus récente du logiciel : mettez le logiciel à jour pour l’ouvrir.'));
  }
  const avertissements: string[] = [];
  const schema = sansDoublons(lireNoeud(o.schema, avertissements));
  if (schema.type !== 'origine') throw new ErreurFichier(t('Le schéma de ce dossier est abîmé (racine absente).'));
  const infos = completer<InfosDocument>(infosVides(), o.infos);
  // Journal des modifications : des lignes de trois textes.
  infos.journal = (Array.isArray(infos.journal) ? infos.journal : []).map((l) => completer({ version: '', date: '', description: '' }, l));
  return {
    document: {
      format: 'unipos-plan',
      versionFormat: 2,
      infos,
      schema,
      plan: lirePlan(o.plan, (n) => lireNoeud(n, avertissements), avertissements),
      ...(bandesValides(o.bandesEtiquettes)
        ? { bandesEtiquettes: o.bandesEtiquettes }
        : bandesValides(o.etiquettes)
          ? { bandesEtiquettes: bandesEnDemiCases(o.etiquettes) }
          : {}),
    },
    avertissements,
  };
}
