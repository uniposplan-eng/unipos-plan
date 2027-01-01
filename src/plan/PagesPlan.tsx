// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Onglets des pages du plan (une par étage), sous le plan : un clic affiche la page, « + » en
// ajoute une. Quand le dossier a plusieurs coffrets, chaque onglet nomme le coffret de la page. Les réglages de la page (nom, échelle, repères…) sont dans le panneau de droite.

import { useMemo } from 'react';
import { Plus } from 'lucide-react';
import { coffretsDePage } from '../modele/coffrets';
import type { PagePlan } from '../modele/plan';
import type { Noeud } from '../modele/types';
import { ajouterPage, changerPage } from './etat-plan';
import { t } from '../langues';

export function OngletsPages({ pages, active, racine }: { pages: readonly PagePlan[]; active: number; racine: Noeud }) {
  // Plusieurs coffrets : chaque onglet dit à quel coffret appartiennent les symboles de la page.
  const coffrets = useMemo(
    () =>
      pages.map((p) =>
        coffretsDePage(
          racine,
          p.symboles.map((s) => s.noeudId),
        ),
      ),
    [pages, racine],
  );
  return (
    <nav className="pages-plan" aria-label={t('Pages du plan')}>
      {pages.map((p, i) => (
        <button
          key={p.id}
          type="button"
          className={i === active ? 'active' : undefined}
          aria-current={i === active ? 'page' : undefined}
          onClick={() => changerPage(i)}
          title={t('Afficher cette page (ses réglages sont à droite quand rien n’est sélectionné)')}
        >
          {p.titre || t('Page {v1}', { v1: i + 1 })}
          {coffrets[i]!.length > 0 && <small className="coffret-page"> · {coffrets[i]!.join(', ')}</small>}
        </button>
      ))}
      <button
        type="button"
        className="pages-plan-ajouter"
        onClick={ajouterPage}
        title={t('Ajouter une page (un étage)')}
        aria-label={t('Ajouter une page')}
      >
        <Plus size={15} />
      </button>
    </nav>
  );
}
