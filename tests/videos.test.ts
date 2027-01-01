// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Bouton « Vidéos » : chaque langue du programme a sa propre liste, et le programme ouvre seulement ces adresses.

import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { adresseVideos } from '../src/config/videos';
import { LANGUES } from '../src/langues';

it('une liste YouTube différente par langue, acceptée par le programme', () => {
  const adresses = LANGUES.map((l) => adresseVideos(l.id));
  expect(new Set(adresses).size).toBe(LANGUES.length);
  const debut = /DEBUT: &str = "([^"]+)"/.exec(readFileSync('src-tauri/src/videos.rs', 'utf8'))![1]!;
  for (const a of adresses) expect(a.startsWith(debut) && /^[\w-]+$/.test(a.slice(debut.length))).toBe(true);
});
