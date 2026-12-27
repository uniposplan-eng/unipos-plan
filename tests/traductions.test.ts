// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Traductions (néerlandais, allemand) : chaque texte français du code en a une, avec les mêmes
// valeurs {…} ; aucun texte affiché n'échappe à la traduction (voir outils/textes-commun.mjs).

import { describe, expect, it } from 'vitest';
// @ts-expect-error outil en JavaScript, sans types
import { bilan } from '../outils/traductions.mjs';
// @ts-expect-error outil en JavaScript, sans types
import { analyser, fichiersSource } from '../outils/textes-commun.mjs';
import { empreinteTexte, reglerLangueEssai, t, tn } from '../src/langues';
import nl from '../src/langues/nl.json';

interface Langue {
  manquants: string[];
  enTrop: string[];
  valeurs: string[];
}

describe('traductions', { timeout: 60000 }, () => {
  const b = bilan() as { collisions: unknown[]; parEmpreinte: Map<string, string>; langues: Record<'nl' | 'de', Langue> };

  it('aucun texte affiché hors de t()', () => {
    const libres = (fichiersSource() as string[]).flatMap((f) =>
      (analyser(f).trouves as { genre: string; gabarit: boolean; ligne: number; texte: string }[])
        .filter((x) => x.genre === 'libre' || (x.gabarit && x.genre !== 'exclu'))
        .map((x) => `${f}:${x.ligne} ${x.texte}`),
    );
    expect(libres).toEqual([]);
  });

  it('pas deux textes avec la même empreinte', () => {
    expect(b.collisions).toEqual([]);
  });

  for (const l of ['nl', 'de'] as const) {
    it(`${l} : tout est traduit, avec les mêmes valeurs {…}`, () => {
      const x = b.langues[l];
      expect(x.manquants.map((e) => `${e} ${b.parEmpreinte.get(e)}`)).toEqual([]);
      expect(x.valeurs).toEqual([]);
    });
  }

  it('t() et tn() dans une autre langue', () => {
    reglerLangueEssai('nl', nl as Record<string, string>);
    try {
      expect(t('Enregistrer sous')).toBe((nl as Record<string, string>)[empreinteTexte('Enregistrer sous')]);
      expect(t('texte inconnu {x}', { x: 2 })).toBe('texte inconnu 2');
      // Néerlandais : 0 prend le pluriel (« 0 pagina's »), le français le singulier.
      expect(tn(0, '{n} page', '{n} pages')).toBe('0 pages');
    } finally {
      reglerLangueEssai('fr');
    }
    expect(tn(0, '{n} page', '{n} pages')).toBe('0 page');
  });
});

describe('exemples traduits', () => {
  it('chaque exemple a sa version néerlandaise et allemande (sinon : node outils/exemples-langues.mjs)', async () => {
    const { readdirSync, existsSync } = await import('node:fs');
    const dossier = new URL('../src/guides/exemples/', import.meta.url);
    for (const f of readdirSync(dossier).filter((x) => x.endsWith('.unipos')))
      for (const l of ['nl', 'de']) expect(existsSync(new URL(`${l}/${f}`, dossier)), `${l}/${f}`).toBe(true);
  });
});
