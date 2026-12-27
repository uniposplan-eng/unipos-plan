// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Nom précis d'un élément du schéma (ex. « Télérupteur » plutôt que « Relais, minuterie,
// télérupteur, thermostat »), pour la bulle qui apparaît au survol d'un symbole.

import { proprietesCompletes, typeElement } from '../modele/elements';
import type { Noeud } from '../modele/types';
import { optionsCompletes, trouverSymbole } from '../symboles/catalogue';
import { ENTREES, nomEntree } from './bibliotheque';
import { t } from '../langues';

const pareil = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Ce qui correspond le mieux : le plus de réglages identiques ; `null` si rien ne colle. */
function meilleur<T>(candidats: readonly T[], reglages: (c: T) => Record<string, unknown>, valeurs: Record<string, unknown>) {
  let choix: { candidat: T; precision: number } | null = null;
  for (const c of candidats) {
    const r = Object.entries(reglages(c));
    if (!r.every(([cle, valeur]) => pareil(valeurs[cle], valeur))) continue;
    if (!choix || r.length > choix.precision) choix = { candidat: c, precision: r.length };
  }
  return choix?.candidat ?? null;
}

/**
 * Comme `meilleur`, avec le « h » (semi-étanche, étanche ou hermétique) : sans candidat hermétique
 * qui dit aussi tout le reste (permutateur, double allumage, prise quadruple…), le meilleur nom
 * sans « h » suivi de « hermétique », pas le nom d'un autre hermétique (rapport de Claude Linux du
 * 20/11/2026 : le permutateur hermétique était nommé « Interrupteur unipolaire hermétique »).
 */
function nomAvecH<T>(
  candidats: readonly T[],
  reglages: (c: T) => Record<string, unknown>,
  valeurs: Record<string, unknown>,
  nom: (c: T) => string,
): string | null {
  const choix = meilleur(candidats, reglages, valeurs);
  if (!choix) return null;
  if (valeurs.semiEtanche !== true) return nom(choix);
  const r = reglages(choix);
  const dit = (c: T) => !!r.semiEtanche && Object.entries(reglages(c)).every(([cle, v]) => pareil(r[cle], v));
  // Ce que dit un nom sans « h » et que le nom choisi ne dit pas (ex. « permutateur »).
  const oublie = meilleur(
    candidats.filter((c) => !reglages(c).semiEtanche && !dit(c)),
    reglages,
    valeurs,
  );
  if (oublie) return t('{nom} hermétique', { nom: nom(oublie) });
  if (r.semiEtanche) return nom(choix);
  const sans = meilleur(
    candidats.filter((c) => !reglages(c).semiEtanche),
    reglages,
    valeurs,
  );
  return t('{nom} hermétique', { nom: nom(sans ?? choix) });
}

const alimenteTableau = (n: Noeud): boolean => n.enfants.some((e) => e.type === 'tableau' || alimenteTableau(e));

/**
 * Nom à afficher : celui de la bibliothèque (mots du métier, ex. « Prise triple »), sinon celui
 * de la variante du symbole, sinon le nom du type d'élément.
 */
export function nomPrecis(n: Noeud, selonDessin = false): string {
  const nom = nomSansSecurite(n, selonDessin);
  // Spot, TL, LED… sur circuit de sécurité : un point de plus sur le dessin, dit dans la légende.
  return n.type === 'point-lumineux' && n.proprietes.secours === 'central' && (n.proprietes.type ?? 'standard') !== 'standard'
    ? t('{nom}, sur circuit de sécurité', { nom })
    : nom;
}

function nomSansSecurite(n: Noeud, selonDessin: boolean): string {
  const type = typeElement(n.type);
  if (!type) return n.type;
  const valeurs = proprietesCompletes(type, n.proprietes);
  // « Compteur vert » : seulement celui de la production, pas celui du réseau, qui alimente le tableau.
  if (n.type === 'compteur' && valeurs.sens === 'vers' && alimenteTableau(n)) return t('Compteur (énergie vers le tableau)');
  // `selonDessin` : le nom de ce qui est dessiné (légende), pas celui de la bibliothèque. Un câble
  // « XVB 5G6 (triphasé) » est dessiné comme toute canalisation encastrée ; « 5G6 » est écrit à côté.
  const entree = selonDessin
    ? null
    : nomAvecH(
        ENTREES.filter((e) => e.modele.type === n.type && !e.modele.enfants?.length),
        (e) => e.modele.proprietes ?? {},
        valeurs,
        nomEntree,
      );
  if (entree) return entree;
  const symbole = trouverSymbole(type.symbole);
  if (!symbole) return t(type.nom);
  const options = optionsCompletes(symbole, type.optionsSymbole(valeurs)) as Record<string, unknown>;
  const variante = nomAvecH(
    symbole.variantes.filter((v) => Object.keys(v.options).length > 0),
    (v) => v.options as Record<string, unknown>,
    options,
    (v) => t(v.nom),
  );
  if (variante) return variante;
  return options.semiEtanche === true ? t('{nom} hermétique', { nom: t(type.nom) }) : t(type.nom);
}
