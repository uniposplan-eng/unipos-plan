// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Mes symboles (demande de l'utilisateur du 11/11/2026) : un symbole ou une ligne du schéma,
// rangé dans un dossier de la bibliothèque au choix (« Relais et contacteurs », « Circuits tout
// faits »…), à côté des symboles prévus. Remplace les favoris (même chose deux fois) : les anciens
// favoris sont rangés tout seuls dans la catégorie de leur premier symbole, dossier « Mes symboles ».
// - Un symbole prévu peut être « modifié » : on le pose, on le change, puis on l'ajoute en
//   remplacement ; l'original est caché (il revient par la Configuration). Les symboles prévus
//   eux-mêmes ne changent jamais.
// - Gardés sur cet appareil (stockage du programme) ; la Configuration les exporte dans un fichier
//   et les importe sur un autre appareil.

import { useSyncExternalStore } from 'react';
import {
  CATEGORIES,
  CATEGORIE_DE_DEPART,
  ENTREES,
  FUSIONS,
  NOUVEAUX_GROUPES,
  type CategoriePalette,
  type ElementPalette,
  type GroupePalette,
  type Modele,
} from './bibliotheque';
import { t } from '../langues';

export interface SymbolePerso {
  id: string;
  nom: string;
  modele: Modele;
  freres?: Modele[];
  /** Catégorie (id) et dossier (nom français d'un groupe prévu, ou nom libre) où il est rangé. */
  categorie: string;
  groupe: string;
  /** Symbole prévu qu'il remplace (caché tant que celui-ci existe). */
  remplace?: string;
}

export interface MaBibliotheque {
  symboles: SymbolePerso[];
  /** Symboles prévus cachés (identifiants). */
  caches: string[];
}

/** Dossier créé pour les symboles sans dossier choisi (et les anciens favoris). */
// liste-a-traduire (affichée avec t())
export const DOSSIER_PERSO = 'Mes symboles';
const CLE = 'unipos-plan.bibliotheque-perso';
const CLE_FAVORIS = 'unipos-plan.favoris';
const FORMAT = 'unipos-plan-bibliotheque';

let compteur = 0;
export const nouvelIdPerso = () => `perso-${Date.now().toString(36)}-${(++compteur).toString(36)}`;

function estModele(m: unknown): m is Modele {
  if (!m || typeof m !== 'object') return false;
  const x = m as Modele;
  return (
    typeof x.type === 'string' &&
    (x.proprietes === undefined || (typeof x.proprietes === 'object' && x.proprietes !== null)) &&
    (x.enfants === undefined || (Array.isArray(x.enfants) && x.enfants.every(estModele)))
  );
}

function estSymbole(s: unknown): s is SymbolePerso {
  if (!s || typeof s !== 'object') return false;
  const x = s as SymbolePerso;
  return (
    typeof x.id === 'string' &&
    typeof x.nom === 'string' &&
    typeof x.categorie === 'string' &&
    typeof x.groupe === 'string' &&
    estModele(x.modele) &&
    (x.freres === undefined || (Array.isArray(x.freres) && x.freres.every(estModele))) &&
    (x.remplace === undefined || typeof x.remplace === 'string')
  );
}

/**
 * Catégorie où se trouve d'habitude un élément de ce type : celle dont l'icône le montre (un
 * bouton-poussoir va dans « Boutons-poussoirs », pas dans « Domotique »), sinon celle qui en a le
 * plus (un relais est aussi dans « Boutons-poussoirs », mais surtout dans « Relais »).
 */
export function categorieDeType(type: string): string {
  const parIcone = CATEGORIES.find((c) => ENTREES.find((e) => e.id === c.icone)?.modele.type === type);
  if (parIcone) return parIcone.id;
  let meilleure = CATEGORIE_DE_DEPART;
  let nombre = 0;
  for (const c of CATEGORIES) {
    const n = c.groupes.reduce((x, g) => x + (g.cascade ? 0 : g.elements.filter((e) => e.modele.type === type).length), 0);
    if (n > nombre) [meilleure, nombre] = [c.id, n];
  }
  return meilleure;
}

/**
 * Dossier d'une catégorie qui range ce qui pose plusieurs symboles d'un coup : « Circuits tout
 * faits », « Installations toutes faites », « Raccourcis (avec une lampe) »… (le premier, s'il y en a deux).
 * Pour un circuit qui part d'un disjoncteur : seulement « Circuits tout faits » ou « Installations
 * toutes faites » (une lampe et ses interrupteurs ne vont pas dans les raccourcis sans disjoncteur).
 */
export function dossierToutFait(categorie: string, avecProtection = false): string | undefined {
  return CATEGORIES.find((c) => c.id === categorie)?.groupes.find(
    (g) =>
      g.dossier &&
      g.elements.some((e) => !!e.modele.enfants?.length || !!e.freres?.length) &&
      (!avecProtection || g.nom === 'Circuits tout faits' || g.nom === 'Installations toutes faites'),
  )?.nom;
}

/**
 * Où ranger un circuit entier (demande du 11/11/2026 : « dans le dossier Circuits tout faits ») :
 * le dossier des circuits tout faits de la catégorie de ses appareils (lave-linge : « Appareils »,
 * thermostat et relais : « Relais… ») ; « Disjoncteurs et différentiels » s'il n'y a que des
 * protections, des câbles ou des appareils dont la catégorie n'a pas ce dossier (prises…).
 */
export function placeDuCircuit(m: Modele): { categorie: string; groupe: string } {
  const avecProtection = categorieDeType(m.type) === 'protections';
  const compte = new Map<string, number>();
  const voir = (x: Modele) => {
    const c = categorieDeType(x.type);
    if (c !== 'protections' && dossierToutFait(c, avecProtection)) compte.set(c, (compte.get(c) ?? 0) + 1);
    x.enfants?.forEach(voir);
  };
  voir(m);
  let categorie = 'protections';
  let n = 0;
  for (const [c, k] of compte) if (k > n) [categorie, n] = [c, k];
  return { categorie, groupe: dossierToutFait(categorie, avecProtection) ?? DOSSIER_PERSO };
}

/**
 * Symbole rangé avant le nouveau rangement des tiroirs (essai du 11/11/2026) : sa catégorie
 * reprise (« Boutons-poussoirs » dans « Interrupteurs », « Recharge » dans « Appareils »).
 */
export function remisAJour(s: SymbolePerso): SymbolePerso {
  const categorie = FUSIONS[s.categorie] ?? s.categorie;
  const groupe = NOUVEAUX_GROUPES[s.groupe] ?? s.groupe;
  return categorie === s.categorie && groupe === s.groupe ? s : { ...s, categorie, groupe };
}

/** Anciens favoris (10 au plus, gardés sur l'appareil) rangés dans « Mes symboles ». */
function favorisRanges(): SymbolePerso[] {
  try {
    const lu: unknown = JSON.parse(window.localStorage.getItem(CLE_FAVORIS) ?? '[]');
    if (!Array.isArray(lu)) return [];
    return lu
      .filter(
        (f): f is { id: string; nom: string; modele: Modele } =>
          !!f && typeof f.id === 'string' && typeof f.nom === 'string' && estModele(f.modele),
      )
      .map((f) => ({ id: f.id, nom: f.nom, modele: f.modele, categorie: categorieDeType(f.modele.type), groupe: DOSSIER_PERSO }));
  } catch {
    return [];
  }
}

function lire(): MaBibliotheque {
  try {
    const brut = window.localStorage.getItem(CLE);
    if (brut === null) {
      // Premier démarrage de cette version : les favoris deviennent des symboles personnels.
      const b = { symboles: favorisRanges(), caches: [] };
      if (b.symboles.length) ecrire(b);
      return b;
    }
    const lu = JSON.parse(brut) as Partial<MaBibliotheque>;
    return {
      symboles: Array.isArray(lu.symboles) ? lu.symboles.filter(estSymbole).map(remisAJour) : [],
      caches: Array.isArray(lu.caches) ? lu.caches.filter((x): x is string => typeof x === 'string') : [],
    };
  } catch {
    return { symboles: [], caches: [] };
  }
}

function ecrire(b: MaBibliotheque): boolean {
  try {
    window.localStorage.setItem(CLE, JSON.stringify(b));
    return true;
  } catch {
    return false;
  }
}

let biblio: MaBibliotheque | null = null;
const abonnes = new Set<() => void>();

export function lireMaBibliotheque(): MaBibliotheque {
  return (biblio ??= typeof window === 'undefined' ? { symboles: [], caches: [] } : lire());
}

/** Change la bibliothèque personnelle ; false si elle n'a pas pu être enregistrée sur l'appareil. */
export function changerMaBibliotheque(changer: (b: MaBibliotheque) => MaBibliotheque): boolean {
  biblio = changer(lireMaBibliotheque());
  const ok = ecrire(biblio);
  abonnes.forEach((f) => f());
  return ok;
}

export function useMaBibliotheque(): MaBibliotheque {
  return useSyncExternalStore((f) => {
    abonnes.add(f);
    return () => abonnes.delete(f);
  }, lireMaBibliotheque);
}

/** Pour les essais : repart d’une bibliothèque donnée (null : relue sur l’appareil au prochain accès). */
export function reglerMaBibliothequeEssai(b: MaBibliotheque | null): void {
  biblio = b;
  abonnes.forEach((f) => f());
}

export const versEntree = (s: SymbolePerso): ElementPalette => ({
  id: s.id,
  nom: s.nom,
  modele: s.modele,
  ...(s.freres?.length ? { freres: s.freres } : {}),
  perso: true,
});

export const estPerso = (e: ElementPalette | null | undefined) => !!e?.perso;

/**
 * Dossiers d'une catégorie avec mes symboles : un symbole qui en remplace un prévu prend sa place,
 * les autres viennent à la fin de leur dossier ; les dossiers créés par l'utilisateur suivent.
 * Un dossier dont tout est caché disparaît.
 */
export function groupesAvecPerso(c: CategoriePalette, b: MaBibliotheque): GroupePalette[] {
  const miens = b.symboles.filter((s) => s.categorie === c.id);
  if (!miens.length && !b.caches.length) return c.groupes;
  const caches = new Set(b.caches);
  const places = new Set<string>();
  const groupes: GroupePalette[] = c.groupes.map((g) => {
    if (g.cascade) return g;
    const elements = g.elements.flatMap((e) => {
      if (!caches.has(e.id)) return [e];
      const remplacant = miens.find((s) => s.remplace === e.id && s.groupe === g.nom);
      if (!remplacant) return [];
      places.add(remplacant.id);
      return [versEntree(remplacant)];
    });
    const ajoutes = miens.filter((s) => s.groupe === g.nom && !places.has(s.id));
    ajoutes.forEach((s) => places.add(s.id));
    return { ...g, elements: [...elements, ...ajoutes.map(versEntree)] };
  });
  const autres = new Map<string, SymbolePerso[]>();
  for (const s of miens) if (!places.has(s.id)) autres.set(s.groupe, [...(autres.get(s.groupe) ?? []), s]);
  for (const [nom, liste] of autres) groupes.push({ nom, elements: liste.map(versEntree), perso: true });
  return groupes.filter((g) => g.cascade || g.elements.length > 0);
}

/** Toutes les entrées pour la recherche : les prévues non cachées, puis les miennes. */
export function entreesAvecPerso(b: MaBibliotheque): ElementPalette[] {
  const caches = new Set(b.caches);
  return [...ENTREES.filter((e) => !caches.has(e.id)), ...b.symboles.map(versEntree)];
}

/** Où se trouve une entrée prévue : catégorie et dossier (le premier, si elle est dans deux catégories). */
export function placeDe(id: string): { categorie: string; groupe: string } | null {
  for (const c of CATEGORIES) {
    for (const g of c.groupes) if (g.elements.some((e) => e.id === id)) return { categorie: c.id, groupe: g.nom };
  }
  return null;
}

/** Dossiers où l'on peut ranger un symbole (pas les menus en cascade des câbles). */
export function dossiersDe(categorie: string, b: MaBibliotheque): string[] {
  const c = CATEGORIES.find((x) => x.id === categorie);
  const prevus = c ? c.groupes.filter((g) => !g.cascade).map((g) => g.nom) : [];
  const miens = b.symboles.filter((s) => s.categorie === categorie).map((s) => s.groupe);
  return [...new Set([...prevus, ...miens, DOSSIER_PERSO])];
}

/** Ajoute (ou, avec un identifiant existant, remplace) un symbole personnel. */
export function rangerSymbole(s: SymbolePerso): boolean {
  return changerMaBibliotheque((b) => {
    const avant = b.symboles.find((x) => x.id === s.id);
    const existe = !!avant;
    // Seulement quand le remplacement est nouveau : un original que l'utilisateur a fait revenir reste visible.
    const aCacher = s.remplace && !s.remplace.startsWith('perso-') && avant?.remplace !== s.remplace && !b.caches.includes(s.remplace);
    const caches = aCacher ? [...b.caches, s.remplace!] : b.caches;
    return { caches, symboles: existe ? b.symboles.map((x) => (x.id === s.id ? s : x)) : [...b.symboles, s] };
  });
}

/** Retire un symbole personnel ; le symbole prévu qu'il remplaçait revient. */
export function retirerSymbole(id: string): boolean {
  return changerMaBibliotheque((b) => {
    const s = b.symboles.find((x) => x.id === id);
    const autres = b.symboles.filter((x) => x.id !== id);
    const revient = s?.remplace && !autres.some((x) => x.remplace === s.remplace) ? s.remplace : null;
    return { symboles: autres, caches: revient ? b.caches.filter((c) => c !== revient) : b.caches };
  });
}

export function cacherOriginal(id: string, cache: boolean): boolean {
  return changerMaBibliotheque((b) => ({
    ...b,
    caches: cache ? [...new Set([...b.caches, id])] : b.caches.filter((c) => c !== id),
  }));
}

/** Texte du fichier d'export. */
export function exporterMaBibliotheque(): string {
  const b = lireMaBibliotheque();
  return JSON.stringify({ format: FORMAT, version: 1, symboles: b.symboles, caches: b.caches }, null, 1);
}

/**
 * Reprend un fichier exporté : ses symboles s'ajoutent (un symbole déjà là, même identifiant, est
 * remplacé par celui du fichier) et ses originaux cachés le sont aussi. Renvoie le nombre de
 * symboles repris, ou null si le fichier n'est pas une bibliothèque UniPos Plan.
 */
export function importerMaBibliotheque(texte: string): number | null {
  let lu: { format?: unknown; symboles?: unknown; caches?: unknown };
  try {
    lu = JSON.parse(texte) as typeof lu;
  } catch {
    return null;
  }
  if (!lu || lu.format !== FORMAT || !Array.isArray(lu.symboles)) return null;
  const symboles = lu.symboles.filter(estSymbole).map(remisAJour);
  const caches = Array.isArray(lu.caches) ? lu.caches.filter((x): x is string => typeof x === 'string') : [];
  changerMaBibliotheque((b) => {
    const ids = new Set(symboles.map((s) => s.id));
    return { symboles: [...b.symboles.filter((s) => !ids.has(s.id)), ...symboles], caches: [...new Set([...b.caches, ...caches])] };
  });
  return symboles.length;
}

/** Nom d'un dossier : traduit si c'est un dossier prévu, tel quel si l'utilisateur l'a créé. */
export const nomDossier = (nom: string) => t(nom);
