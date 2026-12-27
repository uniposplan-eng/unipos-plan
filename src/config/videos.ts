// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Vidéos d'explication sur YouTube : une liste de lecture par langue. Les adresses des listes ne changent
// pas quand on y ajoute des vidéos : pas besoin d'une mise à jour du programme pour une vidéo de plus.
// Bouton « Vidéos » de l'onglet Extra, à l'essai chez l'auteur tant que les listes sont privées.

import type { Langue } from '../langues';

const LISTES: Record<Langue, string> = {
  fr: 'PLLzpfwAM869Q',
  nl: 'PLMwxCWV04z3M',
  de: 'PLBJsdASdB4Go',
};

/** Adresse de la liste dans cette langue (src-tauri/src/videos.rs n'accepte que ces adresses-là). */
export const adresseVideos = (l: Langue): string => `https://www.youtube.com/playlist?list=${LISTES[l]}`;

/** Ouvre la liste dans le navigateur de l'appareil ; faux si rien n'a pu l'ouvrir. */
export async function ouvrirVideos(l: Langue): Promise<boolean> {
  const adresse = adresseVideos(l);
  try {
    if ('__TAURI_INTERNALS__' in window) {
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('videos_ouvrir', { adresse });
    } else window.open(adresse, '_blank', 'noopener');
    return true;
  } catch {
    return false;
  }
}
