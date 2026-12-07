// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Actions sur le schéma déclenchées par l'utilisateur (insérer, supprimer, déplacer, modifier).

import {
  deplacer,
  deplacerBranche,
  idsBranche,
  insererEnfant,
  insererDevantTous,
  remplacer,
  insererEntre,
  modifierProprietes,
  parcourir,
  reprendre,
  supprimer,
  trouver,
} from '../modele/arbre';
import { typeElement } from '../modele/elements';
import type { Noeud } from '../modele/types';
import type { Action, Emplacement } from '../schema/disposition';
import type { Prise } from './Canevas';
import { choisirOutil, lireEtat, modifierSchema, selectionner } from './etat';
import { appliquerDefauts, instancier, type ElementPalette, type Modele } from './bibliotheque';
import { lireReglages } from '../config/reglages';
import { numeroter, numeroterNouveaux } from '../modele/numerotation';
import { marqueUtilisee, prochaineMarque } from '../modele/coffrets';
import { t } from '../langues';
import { cableSepare, choixCables } from './cables-module';
import { rangerSousBoutons, relaisDerriereModules } from './commande-domotique';

/** Place une entrée de la bibliothèque à un point d'insertion, et sélectionne le nouvel élément. */
export function inserer(action: Action, entree: ElementPalette): void {
  if (entree.deplace) {
    const id = entree.deplace;
    modifierSchema((racine) => deplacerBranche(racine, id, action));
    choisirOutil(null);
    selectionner({ id, branche: true });
    return;
  }
  const defauts = lireReglages().defauts;
  const nouveau = instancier(appliquerDefauts(entree, defauts));
  const freres = (entree.freres ?? []).map((m) => instancier(appliquerDefauts({ ...entree, modele: m }, defauts)));
  // Double 2D : chaque va-et-vient connaît celui du même rang dans l'autre ligne (posés ensemble sur le plan).
  const chaine = (x: Noeud) => {
    const r: Noeud[] = [];
    for (let y: Noeud | undefined = x; y?.type === 'interrupteur'; y = y.enfants[0]) r.push(y);
    return r;
  };
  numeroterNouveaux(lireEtat().document.schema, [nouveau, ...freres]);
  // Coffret divisionnaire « 1/ » de la bibliothèque : marque déjà prise dans le dossier → la suivante
  // libre (2/, 3/…), comme « Nouveau coffret » (sinon deux coffrets 1/ et des circuits 1/A en double).
  const marquer = (x: Noeud) => {
    const marque = String(x.proprietes.marque ?? '').trim();
    if (x.type === 'tableau' && marque && marqueUtilisee(lireEtat().document.schema, marque))
      x.proprietes = { ...x.proprietes, marque: prochaineMarque(lireEtat().document.schema) };
    x.enfants.forEach(marquer);
  };
  [nouveau, ...freres].forEach(marquer);
  if (freres.length === 1) {
    const b = chaine(freres[0]!);
    chaine(nouveau).forEach((x, i) => {
      const y = b[i];
      if (!y) return;
      x.proprietes = { ...x.proprietes, jumeau: y.id };
      y.proprietes = { ...y.proprietes, jumeau: x.id };
    });
  }
  let choisi = nouveau.id;
  modifierSchema((racine) => {
    let r = racine;
    // Un module posé sur le câble d'un circuit prend toutes ses lignes (sa façon du 3/12/2026, redit le
    // 5/12 : « ça part du module ») : par le point du bas (entre le câble et la 1re ligne), par celui du
    // haut, ou au début de la 1re ligne. Un autre module déjà sur ce câble reste à côté.
    const parent = trouver(racine, action.parent)?.noeud;
    const pasModule = (n: Noeud) => n.type !== 'module';
    const prendLignes = nouveau.type === 'module' && parent?.type === 'cable' && parent.enfants.some(pasModule);
    switch (action.type) {
      case 'enfant':
        r = prendLignes
          ? insererDevantTous(racine, action.parent, nouveau, action.index, pasModule)
          : insererEnfant(racine, action.parent, nouveau, action.index);
        break;
      case 'entre': {
        // Un câble posé devant un point derrière un module (bouton, lampe…, ses demandes du 5/12/2026
        // au soir) : il va de ce module à ce point seulement ; devant un point ponté, la chaîne est coupée
        // là (deux TGGF : rez-de-chaussée et étage). Posé devant un câble d'une ligne : il lui donne son type.
        const enfant = trouver(racine, action.enfant)?.noeud;
        const separe = nouveau.type === 'cable' && enfant ? cableSepare(racine, enfant.id, nouveau) : undefined;
        const typeSeul =
          nouveau.type === 'cable' && enfant?.type === 'cable' && enfant.enfants.length > 0 && choixCables(racine, enfant.id) !== null;
        if (separe?.cable) {
          r = separe.racine;
          choisi = separe.cable;
        } else if (typeSeul) {
          r = remplacer(racine, enfant.id, (c) => ({ ...c, proprietes: { ...c.proprietes, ...nouveau.proprietes } }));
          choisi = enfant.id;
        } else
          r =
            prendLignes && parent?.enfants[0]?.id === action.enfant && pasModule(parent.enfants[0]!)
              ? insererDevantTous(racine, action.parent, nouveau, 0, pasModule)
              : insererEntre(racine, action.parent, action.enfant, nouveau);
        break;
      }
      case 'reprendre':
        r = reprendre(racine, action.parent, nouveau);
        break;
    }
    // Lignes suivantes de l'entrée : juste après la première, chez le même parent.
    const pos = trouver(r, nouveau.id);
    if (pos?.parent) freres.forEach((f, i) => (r = insererEnfant(r, pos.parent!.id, f, pos.index + 1 + i)));
    // Module posé après la domotique (sa remarque du 5/12/2026 au soir) : boutons et lampes déjà reliés
    // se rangent derrière leur bouton tout de suite.
    return nouveau.type === 'module' ? rangerSousBoutons(relaisDerriereModules(r)) : r;
  });
  selectionner({ id: choisi, branche: false });
}

/** Supprime la sélection : l'élément seul (l'aval se raccroche) ou toute sa branche. */
export function supprimerSelection(): void {
  const { selection, document } = lireEtat();
  if (!selection) return;
  const pos = trouver(document.schema, selection.id);
  if (!pos?.parent) return;
  const parent = pos.parent;
  modifierSchema((racine) => supprimer(racine, selection.id, selection.branche));
  // On sélectionne ce qui précède, pour pouvoir enchaîner les suppressions.
  selectionner(parent.type === 'origine' ? null : { id: parent.id, branche: false });
}

export function deplacerSelection(sens: 1 | -1): void {
  const { selection } = lireEtat();
  if (selection) modifierSchema((racine) => deplacer(racine, selection.id, sens));
}

/** Modifie une propriété d'un élément (les frappes rapprochées ne font qu'une étape d'annulation). */
export function modifierPropriete(id: string, cle: string, valeur: unknown): void {
  modifierSchema((racine) => modifierProprietes(racine, id, { [cle]: valeur }), `${id}.${cle}`);
}

const versModele = (n: Noeud): Modele => ({ type: n.type, proprietes: n.proprietes, enfants: n.enfants.map(versModele) });

/**
 * « Déplacer » (Ctrl+X) : l'élément sélectionné et tout ce qui le suit deviennent l'outil en
 * cours ; un clic sur un point orange les y déplace (une seule étape d'annulation).
 */
export function commencerDeplacement(): void {
  const { selection, document } = lireEtat();
  if (!selection) return;
  const pos = trouver(document.schema, selection.id);
  if (!pos?.parent) return;
  const nom = typeElement(pos.noeud.type)?.nom ?? pos.noeud.type;
  choisirOutil({
    id: 'deplacer',
    nom: pos.noeud.enfants.length ? t('{nom} et la suite', { nom }) : nom,
    modele: versModele(pos.noeud),
    deplace: pos.noeud.id,
  });
}

/**
 * Symbole pris pour le glisser (demande du 16/11/2026) : où il peut aller, lui et tout ce qui le suit.
 * Rien pour l'origine, ni pour ce qui n'a aucune place possible.
 */
export function priseDe(racine: Noeud, id: string): Prise | null {
  const pos = trouver(racine, id);
  if (!pos?.parent) return null;
  const places = typeElement(pos.noeud.type)?.places ?? [];
  if (!places.length) return null;
  return { places, compose: pos.noeud.enfants.length > 0, exclus: idsBranche(pos.noeud) };
}

/** Symbole glissé et lâché sur un point orange : il y va avec sa suite (une étape d'annulation). Vrai s'il a bougé. */
export function deplacerVers(id: string, action: Action): boolean {
  const avant = lireEtat().document.schema;
  modifierSchema((racine) => deplacerBranche(racine, id, action));
  return lireEtat().document.schema !== avant;
}

/**
 * Symbole glissé lâché sur un autre symbole (demande du 16/11/2026 soir : « le mettre sur un autre
 * disjoncteur, à n'importe quelle place ») : sur un disjoncteur (ou son câble), au bout de son
 * circuit ; sur un point d'une ligne, à sa place (lâché sur D2, il devient D2). Rien si cette place
 * n'est pas parmi « points » (ceux où il peut aller), ou s'il est lâché sur lui-même.
 */
export function depotSur(racine: Noeud, pris: string, sous: string, points: readonly Emplacement[]): Emplacement | null {
  const pos = trouver(racine, sous);
  const posPris = trouver(racine, pris);
  if (!pos || !posPris) return null;
  if (idsBranche(posPris.noeud).has(sous)) return null;
  const reperes = numeroter(racine);
  const chaine = [...pos.ancetres, pos.noeud];
  let cable: Noeud | undefined;
  let tete: Noeud | undefined;
  if (reperes.get(sous)?.porteLettre) cable = pos.noeud.enfants.find((e) => e.type === 'cable');
  else {
    const i = chaine.findIndex((n, k) => n.type === 'cable' && k > 0 && !!reperes.get(chaine[k - 1]!.id)?.porteLettre);
    if (i >= 0) {
      cable = chaine[i];
      tete = chaine[i + 1];
    }
  }
  if (!cable) return null;
  const parent = cable.id;
  let index = tete ? cable.enfants.indexOf(tete) : cable.enfants.length;
  // Même câble, plus bas dans la liste : après la ligne visée, pour prendre sa place (B1 sur B3 : B3).
  if (tete && posPris.parent?.id === parent && posPris.index < index) index++;
  return points.find((e) => e.action.type === 'enfant' && e.action.parent === parent && e.action.index === index) ?? null;
}

/**
 * Points choisis ensemble dans le schéma (« Plusieurs », demande du 16/11/2026 soir : un 3D complet,
 * ses deux va-et-vient, l'inverseur et la lampe) : ceux dont aucun ancêtre n'est choisi, dans
 * l'ordre du schéma. Les autres partent avec eux.
 */
export function racinesGroupe(racine: Noeud, ids: readonly string[]): string[] {
  const choisis = new Set(ids);
  const liste: string[] = [];
  parcourir(racine, (n) => {
    if (!choisis.has(n.id)) return;
    const pos = trouver(racine, n.id);
    if (pos && !pos.ancetres.some((a) => choisis.has(a.id))) liste.push(n.id);
  });
  return liste;
}

/** Groupe pris pour le glisser : places communes à tous, seulement comme nouvelles lignes (points « enfant »). */
export function priseGroupe(racine: Noeud, ids: readonly string[]): Prise | null {
  const racines = racinesGroupe(racine, ids);
  if (racines.length <= 1) return racines[0] ? priseDe(racine, racines[0]) : null;
  const prises = racines.map((id) => priseDe(racine, id));
  if (prises.some((p) => !p)) return null;
  const toutes = prises as Prise[];
  const places = toutes[0]!.places.filter((p) => toutes.every((q) => q.places.includes(p)));
  if (!places.length) return null;
  const exclus = new Set<string>();
  for (const p of toutes) for (const id of p.exclus) exclus.add(id);
  return { places, compose: true, exclus };
}

/** Groupe lâché sur un point orange : chacun à la suite du précédent, en une seule étape d'annulation. Vrai s'il a bougé. */
export function deplacerGroupeVers(ids: readonly string[], action: Action): boolean {
  const racines = racinesGroupe(lireEtat().document.schema, ids);
  if (racines.length <= 1) return racines[0] ? deplacerVers(racines[0], action) : false;
  if (action.type !== 'enfant') return false;
  const avant = lireEtat().document.schema;
  modifierSchema((racine) => {
    let r = racine;
    let destination: Action = action;
    for (const id of racines) {
      r = deplacerBranche(r, id, destination);
      const pos = trouver(r, id);
      if (!pos?.parent) break;
      destination = { type: 'enfant', parent: pos.parent.id, index: pos.index + 1 };
    }
    return r;
  });
  return lireEtat().document.schema !== avant;
}
