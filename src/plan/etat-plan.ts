// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Mémoire de l'onglet « Plan de position » : page affichée, outil de dessin, sélection,
// réglages des outils (épaisseur des murs, couleur des lignes…) et options d'affichage.
// Les modifications du plan passent par modifierDocument : Annuler / Rétablir les reprend.

import { useSyncExternalStore } from 'react';
import { nouvelId } from '../modele/document';
import {
  pageVierge,
  type DomotiquePrevue,
  type ElementPlan,
  type ModelePorte,
  type PagePlan,
  type Plan,
  type Point,
  type SymbolePlace,
} from '../modele/plan';
import type { DocumentUnipos, Noeud } from '../modele/types';
import { deplacer, parcourir as parcourirNoeuds, supprimer, trouver } from '../modele/arbre';
import { afficherMessage, lireEtat, modifierDocument, modifierSchema } from '../editeur/etat';
import { liaison, relier } from './relier-adresse';
import {
  basculerGroupe,
  commandesDe,
  commandesDuPoint,
  estCommande,
  noeudDuDossier,
  peutEtreCommande,
} from '../editeur/commande-domotique';
import {
  CIBLE_DOMOTIQUE,
  domotiqueDuPlan,
  enAttenteDomotique,
  POSE_DOMOTIQUE,
  construireDomotique,
  finirDomotique,
  sortirDelies,
  HORS_DOMOTIQUE,
  sortieDomotiquePossible,
} from './domotique-plan';
import { numeroter } from '../modele/numerotation';
import { ajouter, deplacerElement, direction, distance, fois, tournerQuart } from './geometrie';
import {
  assembler,
  attribuer,
  attribuerDomotique,
  domotiqueDuSchema,
  entreeDomotique,
  LIGNE_ENSEMBLE,
  placeDansCircuit,
  reattribuable,
  type PoseEnsemble,
} from './raccorder';
import { lireReglages } from '../config/reglages';
import { garderPlace, resterContreLeMur } from './coller';
import { delierCommande, figerCommandes, ligneDe, membresCommande, relieeALaMain, relierCommande } from './relier-commande';
import { estBoiteDAppareil, estPriseDAppareil } from '../modele/elements';
import { estMural, etatPlacements, facteurSymboles, placables } from './symboles-plan';
import { t } from '../langues';

export type OutilPlan =
  | 'mur'
  | 'mur-rond'
  | 'fenetre'
  | 'porte'
  | 'garage'
  | 'escalier'
  | 'escalier-tournant'
  | 'rectangle'
  | 'zone'
  | 'ligne'
  | 'cote'
  | 'texte';

export interface ReglagesOutils {
  epaisseurMur: number;
  largeurEscalier: number;
  modelePorte: ModelePorte;
  sensPorte: 'droite' | 'gauche';
  /** Largeur standard des portes posées (mm) ; 0 : largeur tracée à la souris ou au doigt. */
  largeurPorte: number;
  couleurLigne: string;
  /** mm sur papier. */
  epaisseurLigne: number;
  couleurZone: string;
  transparenceZone: number;
  tailleTexte: 1 | 2 | 3;
  /** Texte posé par l'outil Texte (nom de pièce choisi dans la liste, ou « Texte »). */
  texte: string;
  uniteCote: 'mm' | 'cm' | 'm';
  avecUniteCote: boolean;
}

/** Ce que l'on pose sur le plan au prochain clic, en dehors des outils de dessin. */
export type Pose =
  | { genre: 'schema'; noeudId: string }
  | {
      genre: 'libre';
      id: string;
      type: string;
      proprietes?: Record<string, unknown>;
      ensemble?: PoseEnsemble;
      /** Appareil posé avec sa prise ou sa boîte de connexion (21/11/2026) : l'appareil, enfant de la prise. */
      enfants?: readonly { type: string; proprietes: Record<string, unknown> }[];
    }
  | { genre: 'clipart'; modele: string };

export interface EtatPlan {
  /** Numéro de la page affichée (0 = première). */
  page: number;
  outil: OutilPlan | null;
  /** Outil repris par « Dessiner » (Ctrl + D). */
  dernierOutil: OutilPlan;
  /** Symbole à poser au prochain clic (du schéma, libre, ou dessin d'objet). */
  pose: Pose | null;
  /** Quarts de tour donnés au clic droit au symbole tenu en main (en degrés). */
  rotationPose: number;
  /** Catégorie ouverte dans la colonne de gauche (« construction », « textes »… ou « circuit:A ») ; '' : repliée. */
  categorie: string;
  /** Bouton « Plusieurs » (au doigt, sans Ctrl) : chaque clic ajoute ou retire un élément de la sélection. */
  multiple: boolean;
  /** Identifiants des éléments et des symboles sélectionnés sur la page affichée. */
  selection: string[];
  grille: boolean;
  /** Cadres des feuilles A4 et A3 visibles sur le plan (mémorisé sur ce poste). */
  feuilles: boolean;
  collerGrille: boolean;
  collerMurs: boolean;
  transparent: boolean;
  /** Chaque circuit dans sa couleur, à l'écran seulement (mémorisé sur ce poste). */
  couleursCircuits: boolean;
  /** Schéma unifilaire affiché à côté du plan (mémorisé sur ce poste). */
  coteACote: boolean;
  reglages: ReglagesOutils;
  pressePapiers: ElementPlan[];
  /** Augmente pour demander « Tout voir » (après l'ajout d'une image de fond). */
  cadrage: number;
  /**
   * Domotique : commandes (nœuds) dont on touche les lampes qu'elles commandent (essai du 22/11/2026,
   * plusieurs boutons le 3/12/2026), ou sens « point » : points dont on touche les boutons qui les
   * commandent. La pose en cours est reprise à « Terminé ».
   */
  liaison: { sens: 'bouton' | 'point'; ids: string[]; poseAvant: Pose | null } | null;
  /**
   * Mode « Relier » (22/12/2026) : on touche un interrupteur, puis la ou les lampes qu'il commande.
   * `depart` : un symbole de la commande en cours, null avant le premier toucher.
   */
  relation: { depart: string | null } | null;
  /** Disjoncteur des lampes de la domotique où vont les lampes posées (null : le premier ; HORS_DOMOTIQUE). */
  cibleLampes: string | null;
  /** Fenêtre flottante « Inclure ma domotique » ouverte dans l'onglet Schéma (2/12/2026). */
  inclureDomotique: boolean;
}

/** Pas de la grille (mm réels). */
export const PAS_GRILLE = 100;

function lireMemoire(cle: string, parDefaut: boolean): boolean {
  try {
    const v = localStorage.getItem(cle);
    return v === null ? parDefaut : v === 'oui';
  } catch {
    return parDefaut;
  }
}

function ecrireMemoire(cle: string, v: boolean): void {
  try {
    localStorage.setItem(cle, v ? 'oui' : 'non');
  } catch {
    // Pas de mémoire disponible : le réglage vaut pour cette fois.
  }
}

let etat: EtatPlan = {
  page: 0,
  outil: null,
  dernierOutil: 'mur',
  pose: null,
  rotationPose: 0,
  categorie: '',
  multiple: false,
  selection: [],
  grille: true,
  feuilles: lireMemoire('unipos-plan-feuilles', true),
  collerGrille: true,
  collerMurs: true,
  transparent: false,
  couleursCircuits: lireMemoire('unipos-plan-couleurs-circuits', false),
  coteACote: lireMemoire('unipos-plan-cote-a-cote', false),
  reglages: {
    epaisseurMur: 100,
    largeurEscalier: 900,
    modelePorte: 'pivotante',
    sensPorte: 'droite',
    largeurPorte: 0,
    couleurLigne: '#000000',
    epaisseurLigne: 0.5,
    couleurZone: '#c0c0c0',
    transparenceZone: 50,
    tailleTexte: 2,
    texte: 'Texte',
    uniteCote: 'mm',
    avecUniteCote: false,
  },
  pressePapiers: [],
  cadrage: 0,
  liaison: null,
  relation: null,
  cibleLampes: null,
  inclureDomotique: false,
};

const abonnes = new Set<() => void>();

export function lireEtatPlan(): EtatPlan {
  return etat;
}

function ecrire(changements: Partial<EtatPlan>): void {
  etat = { ...etat, ...changements };
  abonnes.forEach((f) => f());
}

export function useEtatPlan<T>(choisir: (e: EtatPlan) => T): T {
  return useSyncExternalStore(
    (f) => {
      abonnes.add(f);
      return () => abonnes.delete(f);
    },
    () => choisir(etat),
  );
}

export function choisirOutilPlan(outil: OutilPlan | null): void {
  ecrire({ outil, pose: null, relation: null, dernierOutil: outil ?? etat.dernierOutil, selection: outil ? [] : etat.selection });
}

export function choisirPose(pose: Pose | null): void {
  ecrire({ pose, outil: null, relation: null, selection: [], rotationPose: 0 });
}

/** Clic droit pendant la pose : le symbole tenu en main tourne d'un quart de tour. */
export function tournerPose(): void {
  ecrire({ rotationPose: (etat.rotationPose + 90) % 360 });
}

export function cadrerPlan(): void {
  ecrire({ cadrage: etat.cadrage + 1 });
}

export function choisirCategorie(categorie: string): void {
  ecrire({ categorie });
}

export function basculerMultiple(): void {
  ecrire({ multiple: !etat.multiple });
}

export function selectionnerPlan(selection: string[]): void {
  ecrire({ selection });
}

/**
 * Symboles de la page affichée qui forment avec `placeId` une même commande complète pas encore
 * attribuée (2D, 3D, 4D, 2x2D) : un clic les choisit tous (demande de l'utilisateur du 21/11/2026).
 * Sinon, `placeId` seul.
 */
export function saCommande(placeId: string): string[] {
  const d = lireEtat().document;
  const page = d.plan.pages[indexPage(d.plan)];
  const noeudId = page?.symboles.find((s) => s.id === placeId)?.noeudId;
  const cleDe = (id: string) => {
    const n = d.plan.libres.find((x) => x.id === id && x.proprietes.aRaccorder === true);
    const l = n?.proprietes[LIGNE_ENSEMBLE];
    // Relié à la main : chacun se choisit et se déplace seul (la couleur dit déjà ce qui va ensemble).
    return typeof l === 'string' && !relieeALaMain(l) ? (l.split(':')[0] ?? '') : '';
  };
  const cle = noeudId ? cleDe(noeudId) : '';
  if (!page || !cle) return [placeId];
  return page.symboles.filter((s) => cleDe(s.noeudId) === cle).map((s) => s.id);
}

/** Tout l'étage affiché (murs, portes, textes, symboles…), sauf l'image de fond verrouillée : pour le tourner ou le déplacer d'un bloc. */
export function toutSelectionnerPlan(): void {
  const page = pageAffichee();
  ecrire({
    selection: [
      ...page.elements.filter((e) => !(e.type === 'image' && (e.fond || e.bloquee))).map((e) => e.id),
      ...page.symboles.map((x) => x.id),
    ],
  });
}

export function reglerPlan(
  r: Partial<Pick<EtatPlan, 'grille' | 'feuilles' | 'collerGrille' | 'collerMurs' | 'transparent' | 'couleursCircuits' | 'coteACote'>>,
): void {
  if (r.feuilles !== undefined) ecrireMemoire('unipos-plan-feuilles', r.feuilles);
  if (r.couleursCircuits !== undefined) ecrireMemoire('unipos-plan-couleurs-circuits', r.couleursCircuits);
  if (r.coteACote !== undefined) ecrireMemoire('unipos-plan-cote-a-cote', r.coteACote);
  ecrire(r);
}

export function reglerOutils(r: Partial<ReglagesOutils>): void {
  ecrire({ reglages: { ...etat.reglages, ...r } });
}

export function changerPage(page: number): void {
  ecrire({ page, selection: [] });
}

// ----- Pages (étages) ---------------------------------------------------------------------------

/** Garde dans le dossier les symboles libres encore posés sur une page. */
function avecLibresUtiles(plan: Plan, pages: PagePlan[]): Plan {
  const poses = new Set(pages.flatMap((p) => p.symboles.map((s) => s.noeudId)));
  return { ...plan, pages, libres: plan.libres.filter((n) => poses.has(n.id)) };
}

/** Nom de page libre : « Page 2 », « Page 3 »… */
function nomLibre(plan: Plan, base: string): string {
  const pris = new Set(plan.pages.map((p) => p.titre));
  if (!pris.has(base)) return base;
  for (let i = 2; ; i++) if (!pris.has(`${base} (${i})`)) return `${base} (${i})`;
}

/** Ajoute une page vide après la page affichée et l'affiche. */
export function ajouterPage(): void {
  const i = indexPage(lireEtat().document.plan) + 1;
  modifierDocument((d) => {
    const pages = d.plan.pages.slice();
    pages.splice(i, 0, pageVierge(nomLibre(d.plan, t('Page {v1}', { v1: d.plan.pages.length + 1 }))));
    return { ...d, plan: { ...d.plan, pages } };
  });
  changerPage(i);
}

/**
 * Duplique la page affichée (pour l'étage suivant) : murs, portes, textes… sont copiés ; les
 * symboles ne le sont pas, car chaque symbole du schéma ne se pose qu'une fois.
 */
export function dupliquerPage(): void {
  const i = indexPage(lireEtat().document.plan);
  modifierDocument((d) => {
    const page = d.plan.pages[i]!;
    const copie: PagePlan = {
      ...structuredClone(page),
      id: nouvelId(),
      titre: nomLibre(d.plan, t('{titre} (copie)', { titre: page.titre })),
      elements: page.elements.map((e) => ({ ...structuredClone(e), id: nouvelId() })),
      symboles: [],
    };
    const pages = d.plan.pages.slice();
    pages.splice(i + 1, 0, copie);
    return { ...d, plan: { ...d.plan, pages } };
  });
  changerPage(i + 1);
}

/** Supprime la page affichée (la dernière page restante ne se supprime pas). Ctrl + Z la rend. */
export function supprimerPage(): boolean {
  const plan = lireEtat().document.plan;
  if (plan.pages.length <= 1) return false;
  const i = indexPage(plan);
  modifierDocument((d) => {
    // Les commandes qui restent gardent leur numéro et leur couleur, comme en effaçant les symboles à la main.
    const plan = avecLibresUtiles(
      { ...d.plan, libres: figerCommandes(d.plan.libres) },
      d.plan.pages.filter((_, j) => j !== i),
    );
    return { ...d, plan: { ...plan, libres: figerCommandes(plan.libres) } };
  });
  changerPage(Math.max(0, i - 1));
  return true;
}

/** Déplace la page affichée d'un rang vers la gauche (-1) ou la droite (+1). */
export function deplacerPage(sens: -1 | 1): void {
  const plan = lireEtat().document.plan;
  const i = indexPage(plan);
  const j = i + sens;
  if (j < 0 || j >= plan.pages.length) return;
  modifierDocument((d) => {
    const pages = d.plan.pages.slice();
    [pages[i], pages[j]] = [pages[j]!, pages[i]!];
    return { ...d, plan: { ...d.plan, pages } };
  });
  changerPage(j);
}

// ----- Modifications du plan (avec Annuler) ------------------------------------------------------

/** Numéro de la page affichée, ramené dans les limites (après Annuler, ouverture d'un dossier…). */
export function indexPage(plan: Plan): number {
  return Math.max(0, Math.min(etat.page, plan.pages.length - 1));
}

export function pageAffichee(): PagePlan {
  const plan = lireEtat().document.plan;
  return plan.pages[indexPage(plan)]!;
}

/** La page d'avant si aucun élément ni symbole n'a changé : rien à annuler, et « Rétablir » n'est pas perdu. */
export function siChange(avant: PagePlan, apres: PagePlan): PagePlan {
  const pareil = <T>(a: readonly T[], b: readonly T[]) => a.length === b.length && a.every((x, i) => x === b[i]);
  return pareil(avant.elements, apres.elements) && pareil(avant.symboles, apres.symboles) ? avant : apres;
}

/** Modifie la page affichée. */
export function modifierPage(changer: (p: PagePlan) => PagePlan, cleFusion?: string): void {
  modifierDocument((d) => {
    const i = indexPage(d.plan);
    const ancienne = d.plan.pages[i]!;
    const nouvelle = changer(ancienne);
    if (nouvelle === ancienne) return d;
    const pages = d.plan.pages.slice();
    pages[i] = nouvelle;
    return { ...d, plan: { ...d.plan, pages } };
  }, cleFusion);
}

export function ajouterElements(elements: ElementPlan[], selectionner = false): void {
  if (elements.length === 0) return;
  modifierPage((p) => ({ ...p, elements: [...p.elements, ...elements] }));
  if (selectionner) ecrire({ selection: elements.map((e) => e.id) });
}

/** Remplace un élément (même identifiant). */
export function remplacerElement(e: ElementPlan, cleFusion?: string): void {
  modifierPage((p) => ({ ...p, elements: p.elements.map((x) => (x.id === e.id ? e : x)) }), cleFusion);
}

/**
 * Porte prise comme modèle : toutes les portes du plan (toutes les pages) prennent sa largeur, en
 * gardant leur premier bout, et les prochaines portes posées aussi. Celles d'un mur rond gardent la
 * leur. Une seule action à annuler ; chaque porte se change encore une par une ensuite.
 */
export function portesCommeModele(largeur: number): void {
  const l = Math.round(largeur);
  const changer = (e: ElementPlan): ElementPlan =>
    e.type === 'porte' && !e.fleche && Math.abs(distance(e.p1, e.p2) - l) >= 1 && distance(e.p1, e.p2) > 0
      ? { ...e, p2: ajouter(e.p1, fois(direction(e.p1, e.p2), l)) }
      : e;
  modifierDocument((d) => {
    const pages = d.plan.pages.map((p) => {
      const elements = p.elements.map(changer);
      return elements.some((e, i) => e !== p.elements[i]) ? { ...p, elements } : p;
    });
    // Déjà toutes à cette largeur : rien à annuler.
    return pages.some((p, i) => p !== d.plan.pages[i]) ? { ...d, plan: { ...d.plan, pages } } : d;
  });
  ecrire({ reglages: { ...etat.reglages, largeurPorte: l } });
}

/**
 * Nœuds du schéma unifilaire dont tous les symboles posés sur le plan sont choisis : Suppr peut
 * les ôter aussi du schéma (pas un point lumineux à 3 luminaires dont un seul est choisi). Un symbole en
 * trop, caché (3 luminaires posés, plus qu'un dans le schéma), ne compte pas : personne ne peut le choisir.
 */
export function noeudsSchemaChoisis(d: DocumentUnipos = lireEtat().document, selection: readonly string[] = etat.selection): string[] {
  const ids = new Set(selection);
  const index = new Map(placables(d.schema, d.plan.libres, numeroter(d.schema)).map((p) => [p.noeud.id, p]));
  const { valides } = etatPlacements(d.plan, index);
  const symboles = d.plan.pages.flatMap((p) => p.symboles).filter((s) => valides.has(s.id) || ids.has(s.id));
  const noeuds = new Set(symboles.filter((s) => ids.has(s.id)).map((s) => s.noeudId));
  return [...noeuds].filter((id) => {
    const n = trouver(d.schema, id)?.noeud;
    return !!n && reattribuable(n) && symboles.every((s) => s.noeudId !== id || ids.has(s.id));
  });
}

/**
 * Supprime la sélection du plan. `avecSchema` : les symboles qui sont aussi dans le schéma
 * unifilaire en sont ôtés aussi (ce qui les suit se raccroche à leur place ; l'appareil branché sur sa
 * prise ou sa boîte, dessiné dans le même symbole, part avec elle), retour de
 * l'utilisateur du 21/11/2026 : supprimés du plan, ils restaient dans le schéma.
 */
export function supprimerSelectionPlan(avecSchema = false): void {
  const ids = new Set(etat.selection);
  if (ids.size === 0) return;
  modifierDocument((d) => {
    const aussiSchema = avecSchema ? noeudsSchemaChoisis(d, [...ids]) : [];
    const schema = aussiSchema.reduce((r, id) => {
      const n = trouver(r, id)?.noeud;
      const appareil = n && (estPriseDAppareil(n) || estBoiteDAppareil(n)) ? n.enfants[0]!.id : undefined;
      return supprimer(appareil ? supprimer(r, appareil, false) : r, id, false);
    }, d.schema);
    const i = indexPage(d.plan);
    const page = d.plan.pages[i]!;
    const retires = new Set(page.symboles.filter((s) => ids.has(s.id)).map((s) => s.noeudId));
    const pages = d.plan.pages.slice();
    pages[i] = { ...page, elements: page.elements.filter((e) => !ids.has(e.id)), symboles: page.symboles.filter((s) => !ids.has(s.id)) };
    // Un symbole libre retiré de toutes les pages disparaît du dossier.
    const encore = new Set(pages.flatMap((p) => p.symboles.map((s) => s.noeudId)));
    const libres = figerCommandes(figerCommandes(d.plan.libres).filter((n) => !retires.has(n.id) || encore.has(n.id)));
    return { ...d, schema, plan: { ...d.plan, pages, libres } };
  });
  ecrire({ selection: [] });
}

export function deplacerSelectionPlan(v: Point, cleFusion?: string): void {
  const ids = new Set(etat.selection);
  if (ids.size === 0 || (v.x === 0 && v.y === 0)) return;
  modifierPage((p) => {
    // Un symbole d'un bloc emmène tout son bloc.
    const blocs = new Set(p.symboles.filter((s) => ids.has(s.id) && s.bloc).map((s) => s.bloc));
    const bouge = (s: SymbolePlace) => ids.has(s.id) || (!!s.bloc && blocs.has(s.bloc));
    return siChange(p, {
      ...p,
      elements: p.elements.map((e) => (ids.has(e.id) ? deplacerElement(e, v) : e)),
      symboles: p.symboles.map((s) =>
        bouge(s) && !s.verrouille ? { ...s, position: { x: s.position.x + v.x, y: s.position.y + v.y } } : s,
      ),
    });
  }, cleFusion);
}

// ----- Symboles posés --------------------------------------------------------------------------

/**
 * Pose un symbole ; `pousses` : nouvelles places de symboles déjà posés (même action à annuler) ;
 * `avec` : symboles posés en même temps (double 2D), `autresLibres` : leurs nœuds s'ils sont libres.
 */
export function poserSymbole(
  s: SymbolePlace,
  libre?: Noeud,
  pousses: readonly SymbolePlace[] = [],
  avec: readonly SymbolePlace[] = [],
  autresLibres: readonly Noeud[] = [],
): void {
  modifierDocument((d) => {
    const i = indexPage(d.plan);
    const pages = d.plan.pages.slice();
    const deplaces = new Map(pousses.map((x) => [x.id, x]));
    // Posé pile sur un symbole « à raccorder » du même genre (ex. la lampe B1 posée sur une lampe « ? ») :
    // il le remplace, au lieu de le cacher dessous avec son « ? » (plan d’un client, 29/10/2026).
    let type = libre?.type;
    if (!type) parcourirNoeuds(d.schema, (n) => n.id === s.noeudId && (type = n.type));
    const aRaccorder = new Map(d.plan.libres.filter((n) => n.proprietes.aRaccorder === true).map((n) => [n.id, n]));
    const remplace = (x: SymbolePlace) => aRaccorder.get(x.noeudId)?.type === type && distance(x.position, s.position) < 5;
    const restants = pages[i]!.symboles.filter((x) => !remplace(x));
    pages[i] = { ...pages[i]!, symboles: [...restants.map((x) => deplaces.get(x.id) ?? x), s, ...avec] };
    const utilises = new Set(pages.flatMap((p) => p.symboles.map((x) => x.noeudId)));
    const libres = [
      ...d.plan.libres.filter((n) => !aRaccorder.has(n.id) || utilises.has(n.id)),
      ...(libre ? [libre] : []),
      ...autresLibres,
    ];
    return { ...d, plan: { ...d.plan, pages, libres } };
  });
}

/** Modifie un symbole libre (ex. le texte d'une prise de communication : RJ45, TV…). */
export function remplacerLibre(n: Noeud, cleFusion?: string): void {
  const pose = (noeud: Noeud) => ({ noeud, circuit: '', nombre: 1, mural: estMural(noeud), libre: true });
  modifierDocument((d) => {
    const avant = d.plan.libres.find((x) => x.id === n.id);
    const garder = avant && lireEtatPlan().collerMurs;
    const pages = d.plan.pages.map((p) => {
      if (!garder || !p.symboles.some((s) => s.noeudId === n.id)) return p;
      const murs = p.elements.filter((e) => e.type === 'mur');
      const f = facteurSymboles(p);
      return { ...p, symboles: p.symboles.map((s) => (s.noeudId === n.id ? garderPlace(s, pose(avant), pose(n), f, murs) : s)) };
    });
    return { ...d, plan: { ...d.plan, pages, libres: d.plan.libres.map((x) => (x.id === n.id ? n : x)) } };
  }, cleFusion);
}

export function remplacerSymbole(s: SymbolePlace, cleFusion?: string): void {
  modifierPage((p) => ({ ...p, symboles: p.symboles.map((x) => (x.id === s.id ? garderAuMur(p, x, s) : x)) }), cleFusion);
}

/**
 * Symbole changé sur place (tourné, retourné, agrandi, rétréci) : collé à un mur, il le touche encore,
 * au lieu d'y entrer ou de flotter devant (sa demande du 22/12/2026).
 */
export function garderAuMur(page: PagePlan, avant: SymbolePlace, apres: SymbolePlace): SymbolePlace {
  const change = (['rotation', 'orientation', 'miroirH', 'miroirV', 'taille'] as const).some((c) => avant[c] !== apres[c]);
  if (!change || !lireEtatPlan().collerMurs) return apres;
  const d = lireEtat().document;
  const noeud = trouver(d.schema, avant.noeudId)?.noeud ?? d.plan.libres.find((n) => n.id === avant.noeudId);
  if (!noeud) return apres;
  const placable = { noeud, circuit: '', nombre: 1, mural: estMural(noeud), libre: false };
  const murs = page.elements.filter((e) => e.type === 'mur');
  return resterContreLeMur(avant, apres, placable, facteurSymboles(page), murs);
}

/** Taille d'un symbole bornée et arrondie (de 30 % à 300 %, par pas de 5 %). */
const borneTaille = (t: number) => Math.min(3, Math.max(0.3, Math.round(t * 20) / 20));

/**
 * Rétrécit ou agrandit les symboles `ids` de la page affichée (`pas` : -0,1 = 10 % plus petit) ;
 * `pas` nul remet la taille normale (demande de l'utilisateur du 25/10/2026).
 */
export function changerTailleSymboles(ids: readonly string[], pas: number): void {
  modifierPage((p) => ({
    ...p,
    symboles: p.symboles.map((x) => {
      if (!ids.includes(x.id)) return x;
      const t = pas === 0 ? 1 : borneTaille((x.taille ?? 1) + pas);
      const { taille: _, ...reste } = x;
      return garderAuMur(p, x, t === 1 ? reste : { ...reste, taille: t });
    }),
  }));
}

/** Donne à tous les symboles de la page affichée la taille `taille`. */
export function tailleATous(taille: number): void {
  modifierPage((p) => ({
    ...p,
    symboles: p.symboles.map((x) => {
      const { taille: _, ...reste } = x;
      return garderAuMur(p, x, taille === 1 ? reste : { ...reste, taille });
    }),
  }));
}

/** Éléments qu'un clic droit fait tourner (les murs et ce qui s'y pose ne tournent pas ainsi). */
const TOURNENT: ReadonlySet<string> = new Set(['clipart', 'texte', 'rectangle', 'zone', 'image', 'escalier']);

/**
 * Clic droit sur un symbole posé ou un objet (voiture, baignoire, texte…) : le tourne d'un
 * quart de tour dans le sens des aiguilles d'une montre. Renvoie faux si rien n'a tourné.
 */
export function tournerAuClicDroit(id: string): boolean {
  const page = pageAffichee();
  const s = page.symboles.find((x) => x.id === id);
  if (s) {
    if (s.verrouille) return false;
    remplacerSymbole({ ...s, rotation: (((s.rotation + 90) % 360) + 360) % 360 });
    return true;
  }
  const e = page.elements.find((x) => x.id === id);
  if (!e || !TOURNENT.has(e.type)) return false;
  remplacerElement(tournerQuart(e));
  return true;
}

/** Déplace seulement le premier (p1) ou le second point (p2) des éléments à deux points. */
export function deplacerPointSelectionPlan(v: Point, point: 'p1' | 'p2'): void {
  const ids = new Set(etat.selection);
  modifierPage(
    (p) =>
      siChange(p, {
        ...p,
        elements: p.elements.map((e) => (ids.has(e.id) && 'p1' in e ? { ...e, [point]: { x: e[point].x + v.x, y: e[point].y + v.y } } : e)),
      }),
    `plan-fleches-${point}`,
  );
}

export function copierSelectionPlan(): void {
  const ids = new Set(etat.selection);
  const elements = pageAffichee().elements.filter((e) => ids.has(e.id));
  if (elements.length) ecrire({ pressePapiers: structuredClone(elements) });
}

/** Colle la copie, décalée de 500 mm pour la voir à côté de l'original. */
export function collerPlan(): void {
  if (etat.pressePapiers.length === 0) return;
  const copies = etat.pressePapiers.map((e) => ({ ...deplacerElement(e, { x: 500, y: 500 }), id: nouvelId() }));
  ecrire({ pressePapiers: copies.map((e) => structuredClone(e)) });
  ajouterElements(copies, true);
}

/** Fait entrer dans le schéma les symboles « à raccorder » sélectionnés (circuit existant ou nouveau). */
export function attribuerSelection(cible: string | null, ligne?: string, sous?: string): void {
  const ids = new Set(etat.selection);
  modifierDocument((d) => {
    const page = d.plan.pages[indexPage(d.plan)]!;
    const noeuds = page.symboles.filter((s) => ids.has(s.id)).map((s) => s.noeudId);
    return attribuer(d, noeuds, cible, lireReglages().defauts, ligne, sous);
  });
  // Circuit attribué : tout se désélectionne, on peut choisir les symboles suivants (demande de
  // l'utilisateur du 28/10/2026 ; le mode « Plusieurs » reste allumé).
  ecrire({ selection: [] });
}

/** « Mettre dans la domotique » pour les symboles choisis (voir attribuerDomotique). */
export function attribuerDomotiqueSelection(): void {
  const ids = new Set(etat.selection);
  modifierDocument((d) => {
    const page = d.plan.pages[indexPage(d.plan)]!;
    const noeuds = page.symboles.filter((s) => ids.has(s.id)).map((s) => s.noeudId);
    return attribuerDomotique(d, noeuds, lireReglages().defauts);
  });
  ecrire({ selection: [] });
}

/**
 * Change la place d'un point dans son circuit, avec toute sa ligne (interrupteur et lampes au même numéro), qui change de place avec la voisine d'avant (−1) ou d'après (+1) :
 * D2 devient D1 ou D3, et les repères du plan suivent (demande de l'utilisateur du 15/11/2026).
 */
export function deplacerDansCircuit(noeudId: string, sens: 1 | -1): void {
  modifierSchema((racine) => {
    const place = placeDansCircuit(racine, noeudId);
    return place ? deplacer(racine, place.tete, sens) : racine;
  });
}

/** Nœuds des symboles choisis sur la page affichée. */
export function noeudsChoisisPlan(): string[] {
  const ids = new Set(etat.selection);
  const d = lireEtat().document;
  return d.plan.pages[indexPage(d.plan)]!.symboles.filter((s) => ids.has(s.id)).map((s) => s.noeudId);
}

/** Relie le bouton choisi et ce qu'il commande par une même adresse domotique (voir relier-adresse.ts). */
export function relierSelection(): string | null {
  const ids = noeudsChoisisPlan();
  const l = liaison(lireEtat().document, ids);
  if (!l) return null;
  modifierDocument((d) => relier(d, ids));
  return l.adresse;
}

/** Branche l'appareil sélectionné sur la prise sélectionnée : un seul point sur le plan et le schéma. */
export function assemblerSelection(): void {
  const ids = new Set(etat.selection);
  modifierDocument((d) => {
    const page = d.plan.pages[indexPage(d.plan)]!;
    return assembler(
      d,
      page.symboles.filter((s) => ids.has(s.id)).map((s) => s.noeudId),
    );
  });
  ecrire({ selection: [] });
}

/** « Créer une domotique » : ses réponses, la domotique est en préparation sur le plan. */
export function commencerDomotique(p: DomotiquePrevue): void {
  modifierDocument((d) => ({ ...d, plan: { ...d.plan, domotique: p } }));
}

/**
 * Abandonne la domotique en préparation : ses symboles restent sur le plan, redevenus des points
 * ordinaires « à raccorder » (« Attribuer à » permis). Avant le 2/12/2026, ils gardaient leurs marques
 * de domotique : sans domotique, ils restaient bloqués avec « ? » (sa remarque : « j'ai perdu tous les
 * points »).
 */
export function abandonnerDomotique(): void {
  modifierDocument((d) => {
    const { domotique: _, ...plan } = d.plan;
    const libres = plan.libres.map((n) => {
      if (!enAttenteDomotique(n)) return n;
      const { [POSE_DOMOTIQUE]: _p, circuitDomotique: _c, [CIBLE_DOMOTIQUE]: _d, adresse: _a, ...proprietes } = n.proprietes;
      return { ...n, proprietes };
    });
    return { ...d, plan: { ...plan, libres } };
  });
  ecrire({ inclureDomotique: false });
}

/**
 * « Modifier sur le plan » (2/12/2026) : la domotique finie redevient en préparation, sans rien perdre
 * (points, liaisons, réponses), pour y ajouter ou changer des boutons et des lampes.
 */
export function reprendrePreparationDomotique(): void {
  modifierDocument((d) => {
    if (!d.plan.domotique) return d;
    const { finie: _, ...domotique } = d.plan.domotique;
    return { ...d, plan: { ...d.plan, domotique } };
  });
  ecrire({ inclureDomotique: false });
}

/**
 * « J'ai fini ma domotique » (sa façon du 2/12/2026) : plus de question sur le plan ; la domotique
 * attend, sans lettre ni ampérage, que « Inclure ma domotique » de l'onglet Schéma la mette dans le
 * schéma unifilaire.
 */
export function finirPreparationDomotique(): void {
  modifierDocument((d) => (d.plan.domotique ? { ...d, plan: { ...d.plan, domotique: { ...d.plan.domotique, finie: true } } } : d));
}

/** Ouvre ou ferme la fenêtre flottante « Inclure ma domotique » de l'onglet Schéma. */
export function montrerInclusionDomotique(oui: boolean): void {
  ecrire({ inclureDomotique: oui });
}

/** Circuit de lampes (1, 2…) des points choisis de la domotique en préparation. */
export function changerCircuitLampes(k: number): void {
  const ids = new Set(noeudsChoisisPlan());
  modifierDocument((d) => ({
    ...d,
    plan: {
      ...d.plan,
      libres: d.plan.libres.map((n) => (ids.has(n.id) ? { ...n, proprietes: { ...n.proprietes, circuitDomotique: k } } : n)),
    },
  }));
}

/**
 * « J'ai fini ma domotique » (sa demande du 26/11/2026) : la domotique préparée sur le plan entre dans
 * le schéma sous le différentiel choisi, avec les lettres choisies (`lettres`, une par circuit, vide =
 * celle du programme), avec les réponses `p` (changées peut-être à la fin). Renvoie les lettres des circuits créés.
 */
export function terminerDomotique(p: DomotiquePrevue, sous?: string, lettres?: (string | undefined)[]): string[] {
  let ids: string[] = [];
  modifierDocument((d) => {
    if (!d.plan.domotique) return d;
    const avec = { ...d, plan: { ...d.plan, domotique: { ...p, lettres } } };
    const c = finirDomotique(avec, sous);
    if (!c) return d;
    ids = c.circuits.map((x) => x.id);
    return c.doc;
  });
  ecrire({ selection: [], cibleLampes: null, inclureDomotique: false });
  const reperes = numeroter(lireEtat().document.schema);
  return ids.map((id) => reperes.get(id)?.circuit ?? '');
}

// ----- Domotique : « Ce bouton commande quoi ? » (essai du 22/11/2026) ---------------------------

/** Symboles de la page affichée qui montrent ces nœuds. */
function placesDe(noeuds: readonly string[]): string[] {
  const ids = new Set(noeuds);
  const d = lireEtat().document;
  return (d.plan.pages[indexPage(d.plan)]?.symboles ?? []).filter((s) => ids.has(s.noeudId)).map((s) => s.id);
}

/** Choisit sur le plan les commandes et tout ce qu'elles commandent (pour les voir en couleur), ou les points et leurs boutons. */
function montrerLiaison(): void {
  const l = etat.liaison;
  if (!l) return;
  const d = lireEtat().document;
  const autres = l.ids.flatMap((id) => (l.sens === 'bouton' ? commandesDe(d, id) : commandesDuPoint(d, id)));
  ecrire({ selection: placesDe([...l.ids, ...autres]) });
}

/**
 * Commence « touchez la ou les lampes que ce bouton commande » (un ou plusieurs boutons), ou avec
 * sens « point » : « touchez les boutons qui commandent ce point ».
 */
export function commencerLiaison(ids: string | readonly string[], sens: 'bouton' | 'point' = 'bouton'): void {
  const liste = typeof ids === 'string' ? [ids] : [...new Set(ids)];
  ecrire({ liaison: { sens, ids: liste, poseAvant: etat.liaison?.poseAvant ?? etat.pose }, pose: null, outil: null });
  montrerLiaison();
}

/**
 * Commandes et points de la domotique choisis sur le plan (sa demande du 3/12/2026 : choisir bouton et
 * lampe ensemble, ou plusieurs boutons). Les points : ce qui peut aller derrière une sortie (lampe…).
 */
export function choisisDomotique(): { commandes: string[]; points: string[] } {
  const d = lireEtat().document;
  const noeuds = [...new Set(noeudsChoisisPlan())].map((id) => noeudDuDossier(d, id)).filter((n): n is Noeud => !!n);
  return {
    commandes: noeuds.filter(estCommande).map((n) => n.id),
    points: noeuds.filter((n) => peutEtreCommande(n) && sortieDomotiquePossible(n)).map((n) => n.id),
  };
}

/** « Relier ensemble » : chaque bouton choisi commande chaque point choisi. Renvoie faux s'il n'y avait rien à relier. */
export function relierChoisisDomotique(): boolean {
  const { commandes, points } = choisisDomotique();
  return relierDomotique(commandes, points);
}

/**
 * Relie ces boutons à ces points (rien n'est délié), puis les montre choisis ensemble. Sert aussi
 * quand on a touché un bouton, puis une lampe, sans « Plusieurs » (sa demande du 3/12/2026).
 */
export function relierDomotique(commandes: readonly string[], points: readonly string[]): boolean {
  if (!commandes.length || !points.length) return false;
  modifierDocument((x) => basculerGroupe(x, commandes, points, true, commandes.length === 1 && points.length === 1));
  ecrire({ selection: placesDe([...commandes, ...points]) });
  return true;
}

/** « Terminé » : la pose d'avant reprend (pour poser le bouton suivant). */
export function finirLiaison(): void {
  const avant = etat.liaison?.poseAvant ?? null;
  ecrire({ liaison: null, pose: avant, selection: [] });
}

/**
 * Toucher un symbole pendant la liaison : une lampe (ou un autre point) est cochée ou décochée ;
 * une autre commande devient celle qu'on relie. Renvoie vrai si le toucher a servi.
 */
export function toucherPendantLiaison(placeId: string): boolean {
  const l = etat.liaison;
  if (!l) return false;
  const d = lireEtat().document;
  const noeudId = d.plan.pages[indexPage(d.plan)]?.symboles.find((s) => s.id === placeId)?.noeudId;
  const n = noeudId ? noeudDuDossier(d, noeudId) : undefined;
  if (!n) return true;
  // Un du groupe touché encore : il quitte le groupe (s'il n'est pas seul).
  if (l.ids.includes(n.id)) {
    if (l.ids.length > 1) {
      ecrire({ liaison: { ...l, ids: l.ids.filter((id) => id !== n.id) } });
      montrerLiaison();
    }
    return true;
  }
  const commande = estCommande(n);
  if (!commande && !peutEtreCommande(n)) return true;
  // Un autre de la même sorte (bouton en sens « bouton », point en sens « point ») : on passe à lui.
  if (commande === (l.sens === 'bouton')) {
    commencerLiaison(n.id, l.sens);
    return true;
  }
  // Délié : le bouton et la lampe reprennent leur « ? » sur le plan. Relié : ils entrent dans le
  // schéma, lignes rangées de nouveau (modifierDocument, adresses changées).
  const [commandes, points] = l.sens === 'bouton' ? [l.ids, [n.id]] : [[n.id], l.ids];
  // Sa façon du 3/12/2026 (points attribués par lui, domotique du plan cachée) : un point délié reste
  // à sa place dans le schéma ; il ne ressort que pour la domotique préparée sur le plan.
  const ressortir = !!d.plan.domotique || domotiqueDuPlan.visible;
  modifierDocument((x) => {
    const y = basculerGroupe(x, commandes, points, false, l.sens === 'point');
    return ressortir ? sortirDelies(x, y) : y;
  });
  montrerLiaison();
  return true;
}

// ----- « Relier » : cet interrupteur commande cette lampe, avant de connaître le circuit (22/12/2026) -

/** Symbole posé sur le plan, pas encore dans le schéma, qu'on peut relier à d'autres. */
export function reliable(d: DocumentUnipos, noeudId: string): Noeud | undefined {
  const n = d.plan.libres.find((x) => x.id === noeudId);
  return n && n.proprietes.aRaccorder === true && !enAttenteDomotique(n) ? n : undefined;
}

/** Symboles de la commande en cours dans le mode « Relier » (vide avant le premier toucher). */
export function commandeEnCours(d: DocumentUnipos, e: EtatPlan = etat): string[] {
  const depart = e.relation?.depart;
  return depart && reliable(d, depart) ? membresCommande(d.plan.libres, depart) : [];
}

export function commencerRelation(depart: string | null = null): void {
  ecrire({ relation: { depart }, pose: null, outil: null, liaison: null });
  ecrire({ selection: placesDe(commandeEnCours(lireEtat().document)) });
}

export function finirRelation(): void {
  ecrire({ relation: null, selection: [] });
}

/**
 * L'interrupteur touché en commence une autre : la commande en cours a déjà le sien (ou ses deux
 * va-et-vient). Un permutateur ou un détecteur peut toujours s'y ajouter.
 */
function commenceUneAutre(d: DocumentUnipos, membres: readonly string[], n: Noeud): boolean {
  if (n.type !== 'interrupteur' || n.proprietes.type === 'permutateur') return false;
  const types = membres.flatMap((id) => {
    const m = d.plan.libres.find((x) => x.id === id);
    return m?.type === 'interrupteur' && m.proprietes.type !== 'permutateur' ? [m.proprietes.type] : [];
  });
  return n.proprietes.type === 'va-et-vient' ? types.length >= 2 || types.some((x) => x !== 'va-et-vient') : types.length >= 1;
}

/** Toucher un symbole dans le mode « Relier ». Renvoie vrai si le toucher a servi (même pour un refus expliqué). */
export function toucherPendantRelation(placeId: string): boolean {
  if (!etat.relation) return false;
  const d = lireEtat().document;
  const noeudId = d.plan.pages[indexPage(d.plan)]?.symboles.find((s) => s.id === placeId)?.noeudId;
  if (!noeudId) return true;
  const n = reliable(d, noeudId);
  if (!n) {
    const repere = numeroter(d.schema).get(noeudId);
    afficherMessage(
      repere?.circuit
        ? t('Déjà sur le circuit {lettre} : son repère dit ce qui va ensemble.', { lettre: repere.circuit })
        : t('Ce symbole ne se relie pas ici.'),
    );
    return true;
  }
  const membres = commandeEnCours(d);
  let depart: string | null = noeudId;
  if (membres.includes(noeudId)) {
    // Touché encore : il quitte la commande.
    modifierDocument((x) => delierCommande(x, [noeudId]));
    depart = membres.find((id) => id !== noeudId) ?? null;
  } else if (membres.length && !commenceUneAutre(d, membres, n)) {
    modifierDocument((x) => relierCommande(x, [...membres, noeudId]));
    depart = membres[0]!;
  }
  commencerRelation(depart);
  return true;
}

/** Symboles choisis sur la page affichée : ceux qui se relient, et s'ils le sont déjà tous ensemble. */
export function choixARelier(d: DocumentUnipos, selection: readonly string[]): { ids: string[]; ensemble: boolean; relies: boolean } {
  const choisis = new Set(selection);
  const noeuds = [
    ...new Set((d.plan.pages[indexPage(d.plan)]?.symboles ?? []).filter((s) => choisis.has(s.id)).map((s) => s.noeudId)),
  ].flatMap((id) => reliable(d, id) ?? []);
  const lies = noeuds.filter((n) => membresCommande(d.plan.libres, n.id).length > 1);
  return {
    ids: noeuds.map((n) => n.id),
    ensemble: lies.length === noeuds.length && new Set(noeuds.map(ligneDe)).size === 1,
    relies: lies.length > 0,
  };
}

export function relierEnsemble(ids: readonly string[]): void {
  modifierDocument((d) => relierCommande(d, ids));
}

export function delier(ids: readonly string[]): void {
  modifierDocument((d) => delierCommande(d, ids));
}

/** Couleur choisie pour un symbole relié : toute sa commande la prend, sur toutes les pages. */
export function colorerCommande(noeudId: string, couleur: string, cleFusion: string): void {
  modifierDocument((d) => {
    const ids = new Set(membresCommande(d.plan.libres, noeudId));
    const pages = d.plan.pages.map((p) => ({
      ...p,
      symboles: p.symboles.map((s) => (ids.has(s.noeudId) ? { ...s, couleur } : s)),
    }));
    return { ...d, plan: { ...d.plan, pages } };
  }, cleFusion);
}

// ----- Domotique dans le schéma d'abord (essai du 22/11/2026, sa demande : « obliger les gens à
// choisir déjà les modules dans le schéma unifilaire et les disjoncteurs ») -------------------------

export { HORS_DOMOTIQUE, sortieDomotiquePossible } from './domotique-plan';

export function choisirCibleLampes(cible: string | null): void {
  ecrire({ cibleLampes: cible });
}

/** Crée tout de suite dans le schéma la carte, les disjoncteurs des lampes et le bus. Renvoie leurs lettres. */
export function creerDomotiqueDansSchema(p: DomotiquePrevue, sous?: string): string[] {
  let ids: string[] = [];
  modifierDocument((d) => {
    const c = construireDomotique({ ...d, plan: { ...d.plan, domotique: p } }, sous);
    if (!c) return d;
    ids = c.circuits.map((x) => x.id);
    return c.doc;
  });
  ecrire({ selection: [], cibleLampes: null, inclureDomotique: false });
  const reperes = numeroter(lireEtat().document.schema);
  return ids.map((id) => reperes.get(id)?.circuit ?? '');
}

/**
 * Symbole qu'on vient de poser sur le plan, quand le schéma a déjà une domotique : il reste sur le
 * plan, « à raccorder » avec « ? », jusqu'à ce qu'on le relie (sa règle du 26/11/2026 ; il entre alors
 * dans le schéma, voir entrerLies). Une lampe garde le disjoncteur choisi dans la bande.
 */
export function noterPoseDomotique(noeudId: string): void {
  const d = lireEtat().document;
  const n = d.plan.libres.find((x) => x.id === noeudId);
  if (!n) return;
  // Domotique faite comme Trikker (30/11/2026) : rien de marqué hors d'une préparation.
  if (!domotiqueDuPlan.visible && !d.plan.domotique) return;
  // Commande posée quand une domotique existe (en préparation ou dans le schéma) : marquée, elle
  // n'entre dans le schéma que par la liaison (enAttenteDomotique).
  if (entreeDomotique(n)) {
    if (!d.plan.domotique && !domotiqueDuSchema(d.schema).sorties.length) return;
    modifierDocument((x) => ({
      ...x,
      plan: {
        ...x.plan,
        libres: x.plan.libres.map((l) => (l.id === noeudId ? { ...l, proprietes: { ...l.proprietes, [POSE_DOMOTIQUE]: true } } : l)),
      },
    }));
    return;
  }
  if (!sortieDomotiquePossible(n)) return;
  // Domotique en préparation : la lampe garde le numéro de son disjoncteur de lampes (1, 2…) choisi
  // dans la bande, ou « hors domotique ».
  const prevue = d.plan.domotique;
  if (prevue) {
    const hors = etat.cibleLampes === HORS_DOMOTIQUE;
    const k = Math.min(Math.max(1, Number(etat.cibleLampes) || 1), prevue.circuitsLampes);
    modifierDocument((x) => ({
      ...x,
      plan: {
        ...x.plan,
        libres: x.plan.libres.map((l) =>
          l.id === noeudId
            ? { ...l, proprietes: hors ? { ...l.proprietes, [CIBLE_DOMOTIQUE]: HORS_DOMOTIQUE } : { ...l.proprietes, circuitDomotique: k } }
            : l,
        ),
      },
    }));
    return;
  }
  const ex = domotiqueDuSchema(d.schema);
  if (!ex.sorties.length) return;
  const cible =
    etat.cibleLampes === HORS_DOMOTIQUE
      ? HORS_DOMOTIQUE
      : (ex.sorties.find((c) => c.protectionId === etat.cibleLampes) ?? ex.sorties[0])!.protectionId;
  modifierDocument((x) => ({
    ...x,
    plan: {
      ...x.plan,
      libres: x.plan.libres.map((l) => (l.id === noeudId ? { ...l, proprietes: { ...l.proprietes, [CIBLE_DOMOTIQUE]: cible } } : l)),
    },
  }));
}
