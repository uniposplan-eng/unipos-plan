// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Opérations sur l'arbre du schéma. Chaque opération renvoie un NOUVEL arbre et ne
// modifie jamais l'ancien : c'est ce qui rend « Annuler » simple et sûr.

import { nouvelId } from './document';
import { typeElement } from './elements';
import type { Noeud } from './types';

export interface Position {
  noeud: Noeud;
  parent: Noeud | null;
  /** Place du nœud parmi les enfants de son parent. */
  index: number;
  /** Ancêtres, de la racine au parent. */
  ancetres: Noeud[];
}

/** Trouve un nœud et sa position dans l'arbre. */
export function trouver(racine: Noeud, id: string): Position | null {
  const pile: Position[] = [{ noeud: racine, parent: null, index: 0, ancetres: [] }];
  while (pile.length) {
    const p = pile.pop()!;
    if (p.noeud.id === id) return p;
    p.noeud.enfants.forEach((e, i) => pile.push({ noeud: e, parent: p.noeud, index: i, ancetres: [...p.ancetres, p.noeud] }));
  }
  return null;
}

/** Parcourt tout l'arbre, dans l'ordre du schéma (parent avant enfants). */
export function parcourir(racine: Noeud, visiter: (n: Noeud, parent: Noeud | null) => void): void {
  const aller = (n: Noeud, parent: Noeud | null) => {
    visiter(n, parent);
    n.enfants.forEach((e) => aller(e, n));
  };
  aller(racine, null);
}

/** Remplace le nœud `id` par le résultat de `changer` (copie seulement le chemin modifié). */
export function remplacer(racine: Noeud, id: string, changer: (n: Noeud) => Noeud): Noeud {
  if (racine.id === id) return changer(racine);
  let modifie = false;
  const enfants = racine.enfants.map((e) => {
    const r = remplacer(e, id, changer);
    if (r !== e) modifie = true;
    return r;
  });
  return modifie ? { ...racine, enfants } : racine;
}

/** Ajoute `nouveau` comme enfant de `parentId`, à la place `index` (à la fin par défaut). */
export function insererEnfant(racine: Noeud, parentId: string, nouveau: Noeud, index?: number): Noeud {
  return remplacer(racine, parentId, (p) => {
    const enfants = [...p.enfants];
    enfants.splice(index ?? enfants.length, 0, nouveau);
    return { ...p, enfants };
  });
}

/** Dernier nœud de la première branche (là où se raccroche ce qui suivait). */
function bout(n: Noeud): Noeud {
  return n.enfants.length ? bout(n.enfants[0]!) : n;
}

/**
 * Insère `nouveau` entre `parentId` et son enfant `enfantId` : ce qui était raccordé au parent
 * se raccorde au bout de `nouveau`.
 */
export function insererEntre(racine: Noeud, parentId: string, enfantId: string, nouveau: Noeud): Noeud {
  return remplacer(racine, parentId, (p) => {
    const i = p.enfants.findIndex((e) => e.id === enfantId);
    if (i < 0) return p;
    const enfant = p.enfants[i]!;
    const extremite = bout(nouveau);
    const insere = remplacer(nouveau, extremite.id, (b) => ({ ...b, enfants: [...b.enfants, enfant] }));
    const enfants = [...p.enfants];
    enfants[i] = insere;
    return { ...p, enfants };
  });
}

/**
 * Insère `nouveau` (un module) juste derrière `parentId` : tout ce qui était raccordé au parent se
 * raccorde au bout de `nouveau`, dans le même ordre (sa façon du 3/12/2026 : les lampes attribuées
 * depuis le plan sont côte à côte sous le câble ; le module domotique posé derrière le câble doit
 * les prendre toutes, pas seulement la première). Avec `prend`, seuls ceux-là passent derrière lui ;
 * les autres restent à côté, et `nouveau` prend la place du point choisi (`index`) parmi eux.
 */
export function insererDevantTous(
  racine: Noeud,
  parentId: string,
  nouveau: Noeud,
  index = 0,
  prend: (n: Noeud) => boolean = () => true,
): Noeud {
  return remplacer(racine, parentId, (p) => {
    const pris = p.enfants.filter(prend);
    const restent = p.enfants.filter((e) => !prend(e));
    const extremite = bout(nouveau);
    const insere = remplacer(nouveau, extremite.id, (b) => ({ ...b, enfants: [...b.enfants, ...pris] }));
    // Place parmi ceux qui restent : autant devant lui qu'il y en avait devant le point choisi.
    const place = p.enfants.slice(0, index).filter((e) => !prend(e)).length;
    return { ...p, enfants: [...restent.slice(0, place), insere, ...restent.slice(place)] };
  });
}

/**
 * Supprime un nœud. Sans la branche : ce qui était raccordé en aval se raccroche au parent,
 * à la même place. Avec la branche : tout l'aval disparaît aussi.
 */
export function supprimer(racine: Noeud, id: string, avecBranche: boolean): Noeud {
  const pos = trouver(racine, id);
  if (!pos?.parent) return racine;
  const enfants = [...pos.parent.enfants];
  enfants.splice(pos.index, 1, ...(avecBranche ? [] : pos.noeud.enfants));
  // Point ponté (câble qui part d'un point vers le suivant, 5/12/2026) : sans lui, le câble qui y
  // menait rejoint directement le suivant (pas deux câbles à la suite), ou disparaît s'il ne mène plus à rien.
  // (Le 1er point aussi : le câble du module rejoint le 2e.)
  const avant = pos.ancetres.at(-2);
  // Seulement pour un point dont la seule suite est son câble ponté (pas un module, ni le câble d'un voisin).
  const pont = pos.noeud.enfants.length === 1 && pos.noeud.enfants[0]!.type === 'cable' && !PAS_UN_POINT.has(pos.noeud.type);
  if (pos.parent.type === 'cable' && pos.parent.enfants.length === 1 && pont && !avecBranche)
    return remplacer(racine, pos.parent.id, (p) => ({ ...p, enfants: pos.noeud.enfants[0]!.enfants }));
  // Câble à lui seul depuis un module (une lampe, un bouton) : il part avec lui.
  if (
    pos.parent.type === 'cable' &&
    avant &&
    (!PAS_UN_POINT.has(avant.type) || avant.type === 'module') &&
    enfants.length === 0 &&
    !avecBranche
  )
    return supprimer(racine, pos.parent.id, true);
  return remplacer(racine, pos.parent.id, (p) => ({ ...p, enfants }));
}

/** Ce qui n'est pas un point d'où part un câble ponté (protections, coffret, module, relais…). */
export const PAS_UN_POINT = new Set([
  'origine',
  'cable',
  'module',
  'tableau',
  'compteur',
  'disjoncteur',
  'differentiel',
  'fusible',
  'sectionneur-fusible',
  'protection',
  'jeu-de-barres',
  'bornier',
  'relais',
]);

/** Avance (+1) ou recule (-1) un nœud parmi ses frères. */
export function deplacer(racine: Noeud, id: string, sens: 1 | -1): Noeud {
  const pos = trouver(racine, id);
  if (!pos?.parent) return racine;
  const cible = pos.index + sens;
  if (cible < 0 || cible >= pos.parent.enfants.length) return racine;
  return remplacer(racine, pos.parent.id, (p) => {
    const enfants = [...p.enfants];
    [enfants[pos.index], enfants[cible]] = [enfants[cible]!, enfants[pos.index]!];
    return { ...p, enfants };
  });
}

/** Modifie des propriétés d'un nœud. */
export function modifierProprietes(racine: Noeud, id: string, changements: Record<string, unknown>): Noeud {
  // Aucune valeur différente : le même arbre (sinon une étape d'annulation vide, et « Rétablir » perdu).
  const n = trouver(racine, id)?.noeud;
  if (n && Object.entries(changements).every(([cle, v]) => JSON.stringify(n.proprietes[cle]) === JSON.stringify(v))) return racine;
  return remplacer(racine, id, (x) => ({ ...x, proprietes: { ...x.proprietes, ...changements } }));
}

/**
 * Nouveaux identifiants pour toute la branche. `nouveaux` : ancien → nouvel identifiant (rempli ici).
 * Double 2D : la copie d'un va-et-vient connaît la copie de son jumeau, jamais l'original ; sans son
 * jumeau dans la branche, il est seul.
 */
export function avecNouveauxIds(n: Noeud, nouveaux = new Map<string, string>()): Noeud {
  parcourir(n, (x) => nouveaux.set(x.id, nouvelId()));
  const refaire = (x: Noeud): Noeud => {
    const { jumeau, ...reste } = x.proprietes;
    const autre = typeof jumeau === 'string' ? nouveaux.get(jumeau) : undefined;
    return { ...x, id: nouveaux.get(x.id)!, proprietes: autre ? { ...reste, jumeau: autre } : reste, enfants: x.enfants.map(refaire) };
  };
  return refaire(n);
}

/** Copie d'une branche, avec de nouveaux identifiants. */
export function copier(n: Noeud): Noeud {
  return avecNouveauxIds(structuredClone(n));
}

/** Nombre de nœuds de la branche (nœud compris). */
export function taille(n: Noeud): number {
  return 1 + n.enfants.reduce((s, e) => s + taille(e), 0);
}

/** Insère `nouveau` juste après `parentId` : il reprend tous les enfants du parent. */
export function reprendre(racine: Noeud, parentId: string, nouveau: Noeud): Noeud {
  return remplacer(racine, parentId, (p) => {
    const extremite = bout(nouveau);
    const insere = remplacer(nouveau, extremite.id, (b) => ({ ...b, enfants: [...b.enfants, ...p.enfants] }));
    return { ...p, enfants: [insere] };
  });
}

/** Point d'arrivée d'un déplacement (mêmes formes que les points orange du schéma). */
export type Destination =
  | { type: 'enfant'; parent: string; index: number }
  | { type: 'entre'; parent: string; enfant: string }
  | { type: 'reprendre'; parent: string };

/** Identifiants d'une branche (le nœud et tout ce qui le suit). */
export function idsBranche(n: Noeud): Set<string> {
  const ids = new Set<string>();
  parcourir(n, (x) => ids.add(x.id));
  return ids;
}

/**
 * Déplace un nœud et tout ce qui le suit (« Déplacer » de Trikker) : une seule opération, donc
 * une seule étape d'annulation. Refusé (arbre inchangé) vers un point situé dans la branche elle-même.
 */
export function deplacerBranche(racine: Noeud, id: string, d: Destination): Noeud {
  const pos = trouver(racine, id);
  if (!pos?.parent) return racine;
  const branche = idsBranche(pos.noeud);
  if (branche.has(d.parent) || (d.type === 'entre' && branche.has(d.enfant))) return racine;
  const sans = supprimer(racine, id, true);
  let r: Noeud;
  switch (d.type) {
    case 'enfant': {
      // Même parent : la place visée a reculé d'un cran si le nœud était avant elle.
      const index = d.parent === pos.parent.id && pos.index < d.index ? d.index - 1 : d.index;
      if (d.parent === pos.parent.id && index === pos.index) return racine; // relâché à sa place
      r = insererEnfant(sans, d.parent, pos.noeud, index);
      break;
    }
    case 'entre':
      r = insererEntre(sans, d.parent, d.enfant, pos.noeud);
      break;
    case 'reprendre':
      r = reprendre(sans, d.parent, pos.noeud);
      break;
  }
  // Place introuvable (point d'arrivée qui ne mène nulle part) : rien ne bouge, plutôt que de perdre
  // la branche retirée (essai de la nuit du 2/11/2026).
  return trouver(r, id) ? r : racine;
}

/**
 * Range dans le coffret les appareils dessinés entre le compteur et le tableau (différentiel
 * 300 mA, interrupteur général…) : ils sont TOUJOURS dans le coffret. L'arbre devient
 * compteur → tableau → [terre, 300 mA → (ce que le tableau alimentait)]. Le câble et le
 * compteur restent avant le tableau. Renvoie le même arbre si rien ne change.
 */
export function rangerCoffret(racine: Noeud): Noeud {
  let modifie = false;
  const enfants = racine.enfants.map((depart) => {
    // Chemin à un seul enfant depuis le départ, jusqu'au tableau.
    const chemin: Noeud[] = [];
    let n: Noeud | undefined = depart;
    while (n && n.type !== 'tableau' && n.enfants.length === 1) {
      chemin.push(n);
      n = n.enfants[0];
    }
    if (!n || n.type !== 'tableau') return depart;
    const tableau = n;
    let debut = chemin.length;
    while (debut > 0 && !['cable', 'compteur'].includes(chemin[debut - 1]!.type)) debut--;
    const appareils = chemin.slice(debut);
    if (appareils.length === 0) return depart;
    const estTerre = (e: Noeud) => typeElement(e.type)?.places[0] === 'terre';
    let contenu: Noeud = { ...appareils[appareils.length - 1]!, enfants: tableau.enfants.filter((e) => !estTerre(e)) };
    for (let i = appareils.length - 2; i >= 0; i--) contenu = { ...appareils[i]!, enfants: [contenu] };
    let tete: Noeud = { ...tableau, enfants: [...tableau.enfants.filter(estTerre), contenu] };
    for (let i = debut - 1; i >= 0; i--) tete = { ...chemin[i]!, enfants: [tete] };
    modifie = true;
    return tete;
  });
  return modifie ? { ...racine, enfants } : racine;
}
