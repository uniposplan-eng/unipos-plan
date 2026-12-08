// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Bouton « Relier par l'adresse X3 » : un bouton-poussoir (ou une autre commande domotique) choisi
// avec les lampes qu'il commande reçoit la même adresse qu'elles (demande du 21/11/2026, voir
// relier-adresse.ts). Affiché seulement quand la sélection s'y prête.

import { useMemo } from 'react';
import { Cable } from 'lucide-react';
import { afficherMessage, useEditeur } from '../editeur/etat';
import { choisisDomotique, indexPage, relierSelection, useEtatPlan } from './etat-plan';
import { liaison, sansAdresseMontree } from './relier-adresse';
import { enAttenteDomotique } from './domotique-plan';
import { domotiqueDuSchema } from './raccorder';
import { t, tn } from '../langues';

export function RelierAdresse({ apres, compact = false }: { apres?: () => void; compact?: boolean }) {
  const selection = useEtatPlan((e) => e.selection);
  useEtatPlan((e) => e.page);
  const document = useEditeur((e) => e.document);
  const l = useMemo(() => {
    if (selection.length < 2) return null;
    const ids = new Set(selection);
    const page = document.plan.pages[indexPage(document.plan)];
    return page
      ? (() => {
          const noeuds = page.symboles.filter((s) => ids.has(s.id)).map((s) => s.noeudId);
          // Bouton ou lampe de la domotique qui attend sur le plan : seulement par la liaison au toucher
          // (choisir le bouton, « Choisir ce qu'il commande » ; sa remarque du 30/11/2026).
          if (document.plan.libres.some((n) => noeuds.includes(n.id) && enAttenteDomotique(n))) return null;
          // Domotique reconnue (en préparation ou dans le schéma) : la bande du plan propose « Relier
          // ensemble » (3/12/2026) ; deux boutons pour la même chose portaient à confusion.
          if (document.plan.domotique || domotiqueDuSchema(document.schema).sorties.length) {
            const c = choisisDomotique();
            if (c.commandes.length && c.points.length) return null;
          }
          const x = liaison(document, noeuds);
          return x && { ...x, sansAdresse: sansAdresseMontree(document, [...x.entrees, ...x.sorties]) };
        })()
      : null;
  }, [document, selection]);
  if (!l) return null;
  return (
    <div className={compact ? 'ajouter-a' : 'proprietes-actions'}>
      <button
        type="button"
        onClick={() => {
          const adresse = relierSelection();
          if (adresse)
            afficherMessage(
              l.sansAdresse
                ? tn(l.sorties.length, 'Le bouton commande ce point.', 'Le bouton commande ces {n} points.')
                : tn(
                    l.sorties.length,
                    'Adresse {adresse} : le bouton commande ce point.',
                    'Adresse {adresse} : le bouton commande ces {n} points.',
                    {
                      adresse,
                    },
                  ),
            );
          apres?.();
        }}
        title={t(
          'Domotique : le bouton-poussoir choisi commande les points choisis avec lui (même adresse) ; sur le plan, il porte leur repère',
        )}
      >
        <Cable size={16} />{' '}
        {l.sansAdresse ? t('Relier le bouton à ce qu’il commande') : t('Relier par l’adresse {adresse}', { adresse: l.adresse })}
      </button>
    </div>
  );
}
