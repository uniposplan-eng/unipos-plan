// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Registre de tous les symboles, rangés par famille.

import type { DefinitionQuelconque, Dessin, FamilleId, Origine, Variante } from '../types';
import { generalites } from './generalites';
import { appareillage } from './appareillage';
import { canalisations } from './canalisations';
import { protections } from './protections';
import { commande } from './commande';
import { prises } from './prises';
import { eclairage } from './eclairage';
import { appareils } from './appareils';
import { signalisation } from './signalisation';
import { alarme } from './alarme';
import { sources } from './sources';
import { domotique } from './domotique';

export interface Famille {
  id: FamilleId;
  nom: string;
  /** Lettre de la partie correspondante du tableau 2.23, s'il y en a une. */
  tableau?: string;
}

/** Familles dans l'ordre d'affichage. */
export const FAMILLES: readonly Famille[] = [
  { id: 'generalites', nom: 'Nature du courant', tableau: 'A' },
  { id: 'appareillage', nom: 'Tableaux, boîtes et raccordement', tableau: 'B' },
  { id: 'canalisations', nom: 'Canalisations', tableau: 'C' },
  { id: 'protections', nom: 'Protections et organes de coupure', tableau: 'D' },
  { id: 'commande', nom: 'Interrupteurs et commandes', tableau: 'E' },
  { id: 'prises', nom: 'Prises de courant et prises data', tableau: 'F' },
  { id: 'eclairage', nom: 'Éclairage', tableau: 'G' },
  { id: 'appareils', nom: "Appareils d'utilisation", tableau: 'G' },
  { id: 'signalisation', nom: 'Sonnerie, parlophone et accès' },
  { id: 'alarme', nom: 'Alarme et incendie' },
  { id: 'sources', nom: 'Sources et photovoltaïque', tableau: 'H' },
  { id: 'domotique', nom: 'Domotique', tableau: 'J' },
];

export const SYMBOLES: readonly DefinitionQuelconque[] = [
  ...generalites,
  ...appareillage,
  ...canalisations,
  ...protections,
  ...commande,
  ...prises,
  ...eclairage,
  ...appareils,
  ...signalisation,
  ...alarme,
  ...sources,
  ...domotique,
];

export function trouverSymbole(id: string): DefinitionQuelconque | undefined {
  return SYMBOLES.find((s) => s.id === id);
}

/** Options complètes : celles de la variante, complétées par les options par défaut. */
export function optionsCompletes<O extends object>(def: { optionsParDefaut: O }, options: Partial<O>): O {
  return { ...def.optionsParDefaut, ...options };
}

/** Origine du dessin pour des options données (RGIE, IEC ou propre). */
export function origineDe(def: DefinitionQuelconque, options: object): Origine {
  return def.origineSelon ? def.origineSelon(optionsCompletes(def, options)) : def.origine;
}

/** Faut-il expliquer ce symbole dans la légende ? (RGIE Livre 1, 3.1.2.1.a) */
export function demandeLegende(def: DefinitionQuelconque, options: object): boolean {
  return origineDe(def, options) !== 'rgie';
}

export function dessinerVariante(def: DefinitionQuelconque, variante: Variante<object>): Dessin {
  return def.dessiner(optionsCompletes(def, variante.options));
}

export interface VarianteTrouvee {
  symbole: DefinitionQuelconque;
  variante: Variante<object>;
}

/** Toutes les variantes du catalogue, avec leur symbole. */
export function toutesLesVariantes(): VarianteTrouvee[] {
  return SYMBOLES.flatMap((symbole) => symbole.variantes.map((variante: Variante<object>) => ({ symbole, variante })));
}

export function trouverVariante(id: string): VarianteTrouvee | undefined {
  return toutesLesVariantes().find((v) => v.variante.id === id);
}
