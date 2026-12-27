// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// « Copier » : la sélection devient une entrée de la bibliothèque.
// - Copier (Ctrl+C) : l'élément sélectionné (ou toute sa branche, après un 2e clic) va dans la
//   catégorie « Symboles copiés » (les 7 dernières copies, pour ce dossier-ci et cette séance).
// Les favoris d'avant le 11/11/2026 sont devenus « Mes symboles », rangés dans les dossiers de la
// bibliothèque (bibliotheque-perso.ts) ; ce fichier fournit aussi la sélection mise en forme.

import { trouver } from '../modele/arbre';
import type { Noeud } from '../modele/types';
import { PAIRE, type ElementPalette, type Modele } from './bibliotheque';
import { nomPrecis } from './description';
import { afficherMessage, choisirOutil, lireEtat, reglerRecueils } from './etat';
import { t, tn } from '../langues';
import { CHOIX_COUPURE, CHOIX_PHASES } from '../multifilaire/conducteurs';

export const MAX_COPIES = 7;

let compteur = 0;
const nouvelId = (prefixe: string) => `${prefixe}-${Date.now().toString(36)}-${++compteur}`;

/** Phases choisies dans le multifilaire : elles appartiennent à ce circuit-là, pas à sa copie (qui reste « proposé »). */
const sansPhases = (p: Noeud['proprietes']): Noeud['proprietes'] =>
  Object.fromEntries(Object.entries(p).filter(([cle]) => cle !== CHOIX_PHASES && cle !== CHOIX_COUPURE));

/** Double 2D : un modèle n'a pas d'identifiants ; les deux jumeaux y portent la même clé (voir `instancier`). */
const avecPaire = (n: Noeud, p: Noeud['proprietes']): Noeud['proprietes'] =>
  typeof p.jumeau === 'string' ? { ...p, jumeau: PAIRE + [n.id, p.jumeau].sort().join('+') } : p;

export const versModele = (n: Noeud, avecSuite: boolean): Modele => ({
  type: n.type,
  proprietes: avecPaire(n, sansPhases(n.proprietes)),
  ...(avecSuite && n.enfants.length ? { enfants: n.enfants.map((e) => versModele(e, true)) } : {}),
});

/** Nom d'une copie ou d'un favori : l'élément, puis ce qui le suit sur sa ligne (ex. « Disjoncteur 20 A → Prise »). */
export function nomDe(n: Noeud, avecSuite: boolean): string {
  if (!avecSuite || !n.enfants.length) return nomPrecis(n);
  const noms: string[] = [];
  let x: Noeud | undefined = n;
  while (x && noms.length < 4) {
    if (x.type !== 'cable') noms.push(nomPrecis(x));
    x = x.enfants[0];
  }
  const autres = n.enfants.length > 1 ? ' ' + tn(n.enfants.length - 1, '(+ {n} branche)', '(+ {n} branches)') : '';
  return `${noms.join(' → ')}${x ? ' …' : ''}${autres}`;
}

export function noeudSelectionne(): { noeud: Noeud; branche: boolean } | null {
  const { selection, document } = lireEtat();
  if (!selection) return null;
  const pos = trouver(document.schema, selection.id);
  return pos?.parent ? { noeud: pos.noeud, branche: selection.branche } : null;
}

/**
 * Lettre imposée (« F ») : pas dans la copie, qui ferait un second circuit F ; elle reçoit la lettre suivante.
 * Une espace seule (circuit voulu sans lettre) reste.
 */
function sansLettre(m: Modele): Modele {
  const enfants = m.enfants?.map(sansLettre);
  const { lettreFixe, ...reste } = m.proprietes ?? {};
  const garder = typeof lettreFixe !== 'string' || lettreFixe.trim() === '';
  return { ...m, ...(m.proprietes ? { proprietes: garder ? m.proprietes : reste } : {}), ...(enfants ? { enfants } : {}) };
}

/** Copier : la sélection va dans « Symboles copiés » et devient l'élément à placer. */
export function copierSelection(): void {
  const s = noeudSelectionne();
  if (!s) {
    afficherMessage(t('Sélectionnez d’abord un symbole à copier (2e clic : toute sa branche).'));
    return;
  }
  const copie: ElementPalette = {
    id: nouvelId('copie'),
    nom: nomDe(s.noeud, s.branche),
    modele: sansLettre(versModele(s.noeud, s.branche)),
  };
  reglerRecueils({ copies: [copie, ...lireEtat().copies].slice(0, MAX_COPIES) });
  choisirOutil(copie);
  afficherMessage(
    t('Copié : « {nom} ». Cliquez sur un point orange pour le coller (il est aussi dans « Symboles copiés »).', { nom: copie.nom }),
  );
}
