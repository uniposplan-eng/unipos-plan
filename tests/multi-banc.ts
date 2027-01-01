// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Banc d'essai des montages du multifilaire libre : les faire marcher par les repères.

import type { FeuilleLibre } from '../src/modele/types';
import { apresLeTemps, commandeDe, demarrer, mettre, preparer, suivante, type Essai, type VueEssai } from '../src/multi/essai';
import { feuillesDuMontage, MONTAGES } from '../src/multi/montages';

export const feuille = (cle: string): FeuilleLibre[] =>
  feuillesDuMontage(
    { feuilles: [] },
    MONTAGES.find((m) => m.cle === cle)!,
  );

/** Un montage qu'on fait marcher par les repères : `appuyer('S2')` appuie et relâche, `tenir` garde le doigt dessus. */
export function banc(f: readonly FeuilleLibre[]) {
  const x: Essai = preparer(f);
  let v: VueEssai = demarrer(x);
  const e = (repere: string) => {
    const r = x.elements.find((q) => q.repere === repere && !q.maitre);
    if (!r) throw new Error(`pas de ${repere} : ${x.elements.map((q) => q.repere).join(' ')}`);
    return r;
  };
  const poser = (repere: string, position: number) => (v = mettre(x, v.etat, commandeDe(x, e(repere))!.cible, position));
  return {
    x,
    vue: () => v,
    tenir: (r: string) => poser(r, 1),
    lacher: (r: string) => poser(r, 0),
    poser,
    appuyer(r: string) {
      poser(r, 1);
      poser(r, 0);
    },
    basculer: (r: string) => (v = mettre(x, v.etat, commandeDe(x, e(r))!.cible, suivante(x, v.etat, commandeDe(x, e(r))!))),
    attendre: () => (v = apresLeTemps(x, v.etat)),
    /** Ce que fait cet appareil ; vide : rien. */
    fait: (r: string) => v.marches.get(e(r).id) ?? '',
    /** Repères de tout ce qui est alimenté. */
    marche: () =>
      x.elements
        .filter((q) => v.marches.has(q.id) && q.repere)
        .map((q) => q.repere!)
        .sort()
        .join(' '),
  };
}
