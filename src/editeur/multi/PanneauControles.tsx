// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Onglet Multifilaire : ce qu'on a peut-être oublié ; un clic montre l'endroit.

import { t } from '../../langues';
import type { MultiLibre } from '../../modele/types';
import type { Controle } from '../../multi/controles';
import { lireMulti, reglerMulti } from './etat-multi';

export function PanneauControles({ m, liste, choix }: { m: MultiLibre; liste: readonly Controle[]; choix: ReadonlySet<string> }) {
  return (
    <aside className="proprietes panneau-multi" aria-label={t('À regarder')}>
      <h2>{liste.length ? t('À regarder ({n})', { n: liste.length }) : t('Rien à signaler')}</h2>
      <p className="aide">
        {liste.length
          ? t('Cliquez sur une ligne pour voir l’endroit. Ce sont des oublis possibles : certains peuvent être voulus.')
          : t('Tout est relié, chaque contact a sa bobine, aucun repère n’est donné deux fois. Testez le montage pour voir s’il marche.')}
      </p>
      <ul className="multi-contacts multi-controles">
        {liste.map((c, i) => (
          <li key={i}>
            <button
              type="button"
              className={c.grave ? 'grave' : undefined}
              aria-current={c.ids.some((id) => choix.has(id)) || undefined}
              onClick={() =>
                reglerMulti({
                  feuille: c.feuille,
                  choix: new Set(c.ids),
                  outil: { genre: 'choisir' },
                  recadrer: lireMulti().recadrer + 1,
                })
              }
            >
              <span>{c.texte}</span>
              {m.feuilles.length > 1 && <small>{t('Feuille {n}', { n: m.feuilles.findIndex((f) => f.id === c.feuille) + 1 })}</small>}
            </button>
          </li>
        ))}
      </ul>
    </aside>
  );
}
