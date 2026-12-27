// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Mémoire de l'éditeur : le dossier ouvert, la sélection, l'outil choisi dans la
// bibliothèque, et l'historique pour Annuler / Rétablir.
//
// Chaque modification remplace le dossier par une nouvelle version (l'ancienne n'est jamais
// modifiée) : Annuler revient simplement à la version précédente.

import { useSyncExternalStore } from 'react';
import { departNouveauDossier, lireReglages } from '../config/reglages';
import { nouveauDocument } from '../modele/document';
import { parcourir, rangerCoffret, trouver } from '../modele/arbre';
import { entrerLies, rangerLignesDomotique } from '../plan/domotique-plan';
import { coffretDe } from '../modele/coffrets';
import { rangerSousBoutons } from './commande-domotique';
import { pontsEnColonne } from './cables-module';
import type { DocumentUnipos, Noeud } from '../modele/types';
import { retraduireNoeud, type ElementPalette } from './bibliotheque';
import { choisirLangue, langueCourante, t, traduireDans, type Langue } from '../langues';

export type Onglet = 'document' | 'schema' | 'multifilaire' | 'plan' | 'materiel' | 'imprimer' | 'extra' | 'rgie' | 'personnalisation';

export interface Selection {
  id: string;
  /** Toute la branche en aval est sélectionnée (2e clic sur le même symbole). */
  branche: boolean;
}

/** Fichier ouvert : nom affiché, et de quoi le réécrire (chemin sur le disque ou poignée). */
export interface FichierOuvert {
  nom: string;
  chemin?: string;
  /** Dossier où proposer d'enregistrer (ex. celui du fichier Trikker importé). */
  dossier?: string;
  poignee?: unknown;
  /** Date de modification et taille du fichier à l'ouverture ou au dernier enregistrement. */
  empreinte?: string;
}

export interface EtatEditeur {
  document: DocumentUnipos;
  fichier: FichierOuvert | null;
  modifie: boolean;
  selection: Selection | null;
  outil: ElementPalette | null;
  /** Dernier élément de la bibliothèque choisi : « Dessiner » (Ctrl+D) le reprend. */
  dernierOutil: ElementPalette | null;
  /** « Symboles copiés » (Ctrl+C), la plus récente en premier. */
  copies: ElementPalette[];
  onglet: Onglet;
  /** Points d'insertion supplémentaires (deuxième branche…), comme « Dessiner librement ». */
  brancheLibre: boolean;
  nomsCircuits: boolean;
  passe: DocumentUnipos[];
  futur: DocumentUnipos[];
  message: { texte: string; type: 'info' | 'erreur' } | null;
  /** Augmente à chaque dossier ouvert : sert à recadrer le schéma. */
  ouvertures: number;
  /** Fenêtre « Configuration » ouverte. */
  configuration: boolean;
  /** Coffret affiché dans le schéma (id de son tableau) ; null : le coffret principal. */
  coffret: string | null;
  /**
   * Exemple d'un guide ouvert par-dessus le dossier en cours (demande de l'utilisateur du
   * 2/11/2026) : le dossier, son historique et l'onglet sont mis de côté, et reviennent tels quels
   * quand on ferme l'exemple.
   */
  exemple: { nom: string; avant: DossierMisDeCote } | null;
}

type DossierMisDeCote = Pick<EtatEditeur, 'document' | 'fichier' | 'modifie' | 'passe' | 'futur' | 'onglet' | 'coffret'>;

const LIMITE_HISTORIQUE = 200;

let etat: EtatEditeur = {
  document: nouveauDocument(departNouveauDossier()),
  fichier: null,
  modifie: false,
  selection: null,
  outil: null,
  dernierOutil: null,
  copies: [],
  onglet: 'schema',
  brancheLibre: false,
  nomsCircuits: true,
  passe: [],
  futur: [],
  message: null,
  ouvertures: 0,
  configuration: false,
  coffret: null,
  exemple: null,
};

const abonnes = new Set<() => void>();
let fusion: { cle: string; temps: number } | null = null;

export function lireEtat(): EtatEditeur {
  return etat;
}

/**
 * Du travail serait-il perdu (Nouveau, Ouvrir, Quitter) ? Le dossier affiché, mais aussi celui mis
 * de côté pendant qu'un exemple est ouvert : sans cela, il disparaissait sans question (essai de la
 * nuit du 2/11/2026).
 */
export function travailNonEnregistre(): boolean {
  return etat.modifie || !!etat.exemple?.avant.modifie;
}

function ecrire(changements: Partial<EtatEditeur>): void {
  etat = { ...etat, ...changements };
  abonnes.forEach((f) => f());
}

function abonner(f: () => void): () => void {
  abonnes.add(f);
  return () => abonnes.delete(f);
}

/** Lit une partie de l'état dans un composant (qui se redessine quand elle change). */
export function useEditeur<T>(choisir: (e: EtatEditeur) => T): T {
  return useSyncExternalStore(abonner, () => choisir(etat));
}

/** La sélection désigne-t-elle encore un nœud existant ? */
function selectionValide(doc: DocumentUnipos, s: Selection | null): Selection | null {
  return s && trouver(doc.schema, s.id) ? s : null;
}

/** Le différentiel principal et les appareils de tête sont toujours rangés dans le coffret. */
function coffretRange(d: DocumentUnipos): DocumentUnipos {
  const schema = rangerCoffret(d.schema);
  return schema === d.schema ? d : { ...d, schema };
}

/** Adresses domotiques (X1, X2…) du schéma et du plan, pour voir si une liaison a changé. */
function adressesDu(d: DocumentUnipos): string {
  const res: string[] = [];
  const voir = (n: Noeud) => {
    const a = String(n.proprietes.adresse ?? '').trim();
    if (a) res.push(`${n.id}=${a}`);
  };
  parcourir(d.schema, voir);
  for (const n of d.plan.libres) parcourir(n, voir);
  return res.join('|');
}

/**
 * Un bouton relié à ce qu'il commande (ou délié), de quelque façon que ce soit (toucher sur le plan,
 * bouton « Relier » du plan, « Ce bouton commande : », adresse tapée à la main) : les points reliés
 * entrent dans le schéma (sa règle du 26/11/2026 ; les déliés ne ressortent qu'au geste du plan,
 * sortirDelies), puis les lignes de la
 * domotique sont rangées de nouveau, bouton → télérupteur (ou relais) → lampe.
 */
function domotiqueRangee(avant: DocumentUnipos, d: DocumentUnipos): DocumentUnipos {
  if (d === avant || (d.schema === avant.schema && d.plan.libres === avant.plan.libres)) return d;
  if (adressesDu(d) === adressesDu(avant)) return d;
  const e = entrerLies(d, lireReglages().defauts);
  const schema = rangerLignesDomotique(e.schema);
  return schema === e.schema ? e : { ...e, schema };
}

/**
 * Modifie le dossier et garde l'ancienne version pour Annuler. Avec `cleFusion`, les
 * modifications rapprochées d'un même champ (frappe au clavier) ne font qu'une étape.
 */
export function modifierDocument(changer: (d: DocumentUnipos) => DocumentUnipos, cleFusion?: string): void {
  const nouveau = coffretRange(domotiqueRangee(etat.document, changer(etat.document)));
  if (nouveau === etat.document) return;
  const maintenant = Date.now();
  const fusionner = cleFusion && fusion && fusion.cle === cleFusion && maintenant - fusion.temps < 1500;
  fusion = cleFusion ? { cle: cleFusion, temps: maintenant } : null;
  ecrire({
    document: nouveau,
    passe: fusionner ? etat.passe : [...etat.passe, etat.document].slice(-LIMITE_HISTORIQUE),
    futur: [],
    modifie: true,
    selection: selectionValide(nouveau, etat.selection),
  });
}

export function modifierSchema(changer: (racine: Noeud) => Noeud, cleFusion?: string): void {
  modifierDocument((d) => {
    const schema = changer(d.schema);
    return schema === d.schema ? d : { ...d, schema };
  }, cleFusion);
}

export function annuler(): void {
  const precedent = etat.passe[etat.passe.length - 1];
  if (!precedent) return;
  fusion = null;
  ecrire({
    document: precedent,
    passe: etat.passe.slice(0, -1),
    futur: [etat.document, ...etat.futur],
    modifie: true,
    selection: selectionValide(precedent, etat.selection),
  });
}

export function retablir(): void {
  const suivant = etat.futur[0];
  if (!suivant) return;
  fusion = null;
  ecrire({
    document: suivant,
    passe: [...etat.passe, etat.document],
    futur: etat.futur.slice(1),
    modifie: true,
    selection: selectionValide(suivant, etat.selection),
  });
}

/**
 * Refait le dossier vide du démarrage dans la langue choisie : il est créé au chargement du
 * logiciel, avant que la langue soit connue (en NL et DE, la 1re page du plan s'appelait
 * « Rez-de-chaussée », essai Linux du 15/11/2026). Sans effet si un dossier a déjà été ouvert,
 * modifié ou mis de côté.
 */
export function refaireDossierDeDepart(): void {
  if (etat.fichier || etat.modifie || etat.passe.length || etat.ouvertures || etat.exemple) return;
  ecrire({ document: nouveauDocument(departNouveauDossier()) });
}

/** Nom donné d'office à la 1re page du plan (src/modele/plan.ts), qui suit la langue. */
// liste-a-traduire (affichée avec traduireDans())
const PREMIERE_PAGE = 'Rez-de-chaussée';

/**
 * Change la langue du logiciel. Les textes posés par la bibliothèque dans le dossier (et dans son
 * historique, pour que Annuler ne les ramène pas dans l'ancienne langue) suivent ; le dossier
 * n'est pas marqué « modifié » pour autant.
 */
export async function choisirLangueDossier(l: Langue): Promise<void> {
  const ancienne = langueCourante();
  await choisirLangue(l);
  if (ancienne === l) return;
  const avantNom = traduireDans(PREMIERE_PAGE, ancienne);
  const r = (d: DocumentUnipos): DocumentUnipos => {
    const schema = retraduireNoeud(d.schema, ancienne, l);
    // Page encore nommée d'office (« Rez-de-chaussée ») : son nom suit la langue, comme la bibliothèque.
    const renommer = d.plan.pages.some((p) => p.titre === avantNom);
    if (schema === d.schema && !renommer) return d;
    return {
      ...d,
      schema,
      plan: renommer
        ? { ...d.plan, pages: d.plan.pages.map((p) => (p.titre === avantNom ? { ...p, titre: traduireDans(PREMIERE_PAGE, l) } : p)) }
        : d.plan,
    };
  };
  const avant = etat.exemple?.avant;
  ecrire({
    document: r(etat.document),
    passe: etat.passe.map(r),
    futur: etat.futur.map(r),
    exemple:
      etat.exemple && avant
        ? { ...etat.exemple, avant: { ...avant, document: r(avant.document), passe: avant.passe.map(r), futur: avant.futur.map(r) } }
        : etat.exemple,
  });
}

/** Ouvre un dossier (nouveau, lu sur le disque ou importé). L'historique repart de zéro. */
export function ouvrirDocument(lu: DocumentUnipos, fichier: FichierOuvert | null, modifie = false): void {
  fusion = null;
  // Domotique (5/12/2026 au soir) : touches d'un même bouton séparées (X1 à X4) et lampes rangées
  // derrière leur bouton dès l'ouverture, sans attendre une liaison. Points pontés d'un dossier d'avant
  // le 6/12/2026 : sur un seul câble, l'un au-dessus de l'autre (unifilaire).
  const range = coffretRange(lu);
  const document = { ...range, schema: rangerSousBoutons(pontsEnColonne(range.schema)) };
  ecrire({
    document,
    fichier,
    modifie,
    selection: null,
    outil: null,
    passe: [],
    futur: [],
    ouvertures: etat.ouvertures + 1,
    coffret: null,
    exemple: null,
  });
}

/** Ouvre l'exemple d'un guide sans perdre le dossier en cours (voir `exemple`). */
export function ouvrirExemple(lu: DocumentUnipos, nom: string, onglet: Onglet): void {
  const { document, fichier, modifie, passe, futur, coffret } = etat;
  const avant = etat.exemple?.avant ?? { document, fichier, modifie, passe, futur, onglet: etat.onglet, coffret };
  ouvrirDocument(lu, { nom: `${nom}.unipos` });
  ecrire({ exemple: { nom, avant }, onglet });
}

/** Ferme l'exemple : le dossier mis de côté revient, à l'onglet d'où l'exemple a été ouvert. */
export function fermerExemple(): void {
  const avant = etat.exemple?.avant;
  if (!avant) return;
  fusion = null;
  ecrire({ ...avant, exemple: null, selection: null, outil: null, ouvertures: etat.ouvertures + 1 });
}

/**
 * Dossier écrit dans `fichier`. `ecrit` et `ouvertures` : le dossier tel qu'il était au départ de l'écriture.
 * Modifié pendant ce temps (gros dossier, disque lent), il reste « non enregistré » ; remplacé par un autre,
 * rien ne change. Vrai si tout est enregistré.
 */
export function marquerEnregistre(fichier: FichierOuvert, ecrit: DocumentUnipos, ouvertures: number): boolean {
  if (etat.ouvertures !== ouvertures) return false;
  const complet = etat.document === ecrit;
  ecrire({ fichier, modifie: !complet });
  return complet;
}

/** Sélectionner un élément affiche aussi le coffret où il est dessiné (clic sur une remarque RGIE, sur un renvoi…). */
export function selectionner(selection: Selection | null): void {
  const schema = etat.document.schema;
  const coffret = selection && trouver(schema, selection.id) ? coffretDe(schema, selection.id) : etat.coffret;
  ecrire({ selection, coffret });
}

export function afficherCoffret(coffret: string | null): void {
  ecrire({ coffret, selection: null });
}

export function choisirOutil(outil: ElementPalette | null): void {
  const dernierOutil = outil && !outil.deplace && !outil.guide ? outil : etat.dernierOutil;
  ecrire({ outil, dernierOutil, selection: outil ? null : etat.selection });
}

/** Mode « Dessiner » : reprend le dernier élément choisi dans la bibliothèque. */
export function modeDessiner(): void {
  if (etat.outil && !etat.outil.deplace) return;
  if (etat.dernierOutil) choisirOutil(etat.dernierOutil);
  else afficherMessage(t('Choisissez d’abord un élément dans la bibliothèque, à gauche.'));
}

export function changerOnglet(onglet: Onglet): void {
  ecrire({ onglet });
}

export function reglerAffichage(r: Partial<Pick<EtatEditeur, 'brancheLibre' | 'nomsCircuits'>>): void {
  ecrire(r);
}

export function reglerRecueils(r: Partial<Pick<EtatEditeur, 'copies'>>): void {
  ecrire(r);
}

export function afficherConfiguration(configuration: boolean): void {
  ecrire({ configuration });
}

export function afficherMessage(texte: string, type: 'info' | 'erreur' = 'info'): void {
  ecrire({ message: { texte, type } });
}

export function effacerMessage(): void {
  ecrire({ message: null });
}
