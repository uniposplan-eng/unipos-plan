// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Suppr (ou « Supprimer ») sur le plan : si des symboles choisis sont aussi dans le schéma
// unifilaire, on demande s'il faut les ôter aussi du schéma (retour de l'utilisateur du
// 21/11/2026 : supprimés du plan, ils restaient dans le schéma). Ctrl + Z rend tout d'un coup.

import { demander } from '../editeur/commandes-fichier';
import { t, tn } from '../langues';
import { noeudsSchemaChoisis, supprimerSelectionPlan } from './etat-plan';

export async function supprimerSelectionPlanDemande(): Promise<void> {
  const n = noeudsSchemaChoisis().length;
  if (n === 0) return supprimerSelectionPlan();
  const aussi = await demander(
    tn(
      n,
      'Ce symbole est aussi dans le schéma unifilaire. Le supprimer aussi du schéma ?',
      '{n} de ces symboles sont aussi dans le schéma unifilaire. Les supprimer aussi du schéma ?',
    ),
    t('Aussi du schéma'),
    t('Du plan seulement'),
  );
  supprimerSelectionPlan(aussi);
}
