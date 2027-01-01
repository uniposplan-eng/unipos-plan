// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Nouveautés à l'essai : dans le programme, mais montrées seulement sur les ordinateurs de l'auteur (fichier
// lu par src-tauri/src/a_l_essai.rs). Pour les donner à tout le monde : retirer leur nom de Nouveaute et les
// « useALEssai » qui s'en servent. En développement elles sont montrées ; pour voir le programme des autres :
// localStorage « unipos-plan.a-l-essai » = « rien ».

import { useSyncExternalStore } from 'react';

export type Nouveaute = 'multifilaire';

const enTauri = () => typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

function auDepart(): readonly string[] {
  if (!import.meta.env.DEV || enTauri()) return [];
  try {
    if (window.localStorage.getItem('unipos-plan.a-l-essai') === 'rien') return [];
  } catch {
    // Pas de mémoire du navigateur : montrées, comme d'habitude en développement.
  }
  return ['multifilaire'];
}

let montrees = auDepart();
const abonnes = new Set<() => void>();

/** Au démarrage : demande au programme ce qui est à l'essai sur cet ordinateur. Rien trouvé : rien de montré. */
export async function chercherALEssai(): Promise<void> {
  if (!enTauri()) return;
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    montrees = (await invoke<string[]>('a_l_essai')) ?? [];
    for (const f of abonnes) f();
  } catch {
    // Commande absente ou refusée : rien de montré.
  }
}

export const aLEssai = (n: Nouveaute): boolean => montrees.includes(n);

export function useALEssai(n: Nouveaute): boolean {
  return useSyncExternalStore(
    (f) => {
      abonnes.add(f);
      return () => void abonnes.delete(f);
    },
    () => aLEssai(n),
  );
}
