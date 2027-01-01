// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Valeurs courantes rangées par groupes (ex. nom du circuit : usages, pièces). Un clic inscrit
// la valeur ; avec « Additionner », elle s'ajoute à ce qui est déjà écrit (« Prises chambre 1
// + chambre 2 »).

import { useState } from 'react';
import type { GroupeSuggestions } from '../symboles/types';
import { t } from '../langues';

/** Première lettre en minuscule, sauf pour un sigle (WC, VMC…). */
function minuscule(t: string): string {
  return t.length > 1 && t[1] === t[1]!.toLowerCase() ? t[0]!.toLowerCase() + t.slice(1) : t;
}

/** Groupe d'une valeur (indice), ou -1. */
function groupeDe(v: string, groupes: readonly GroupeSuggestions[]): number {
  const t = v.trim().toLowerCase();
  return groupes.findIndex((g) => g.valeurs.some((x) => x.toLowerCase() === t));
}

/**
 * Ajoute une valeur à un texte : collée avec une espace si elle vient d'un autre groupe que la
 * fin du texte (« Prises » + « Chambre 1 » → « Prises chambre 1 »), sinon avec « + »
 * (« Chambre 1 » + « Chambre 2 » → « Chambre 1 + chambre 2 »).
 */
export function additionner(actuel: string, ajout: string, groupes: readonly GroupeSuggestions[]): string {
  const debut = actuel.trim();
  if (!debut) return ajout;
  const mots = debut.split(/\s+/).filter((m) => m !== '+');
  // Fin du texte : le plus long groupe de mots final qui est une valeur connue.
  let fin = -1;
  for (let i = 0; i < mots.length && fin < 0; i++) fin = groupeDe(mots.slice(i).join(' '), groupes);
  const g = groupeDe(ajout, groupes);
  return `${debut}${fin >= 0 && g >= 0 && fin !== g ? ' ' : ' + '}${minuscule(ajout)}`;
}

export function SuggestionsGroupees({
  groupes,
  valeur,
  choisir,
}: {
  groupes: readonly GroupeSuggestions[];
  valeur: string;
  /** `garder` : la fenêtre reste ouverte (on additionne encore). */
  choisir: (v: string, garder: boolean) => void;
}) {
  const [plus, setPlus] = useState(false);
  // Valeurs dans la langue choisie : montrées et écrites telles quelles.
  groupes = groupes.map((g) => ({ ...g, valeurs: g.valeurs.map((v) => t(v)) }));
  return (
    <div className="suggestions-groupees">
      <label className="option-case" title={t('Chaque clic ajoute la valeur à ce qui est déjà écrit')}>
        <input type="checkbox" checked={plus} onChange={(e) => setPlus(e.target.checked)} />
        {t('Additionner (ex. Prises chambre 1 + chambre 2)')}
      </label>
      {groupes.map((g) => (
        <div key={g.nom}>
          <h4>{t(g.nom)}</h4>
          <div className="suggestions">
            {g.valeurs.map((v) => (
              <button
                key={v}
                type="button"
                className={v === valeur ? 'choisie' : undefined}
                onClick={() => (plus ? choisir(additionner(valeur, v, groupes), true) : choisir(v, false))}
              >
                {v}
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
