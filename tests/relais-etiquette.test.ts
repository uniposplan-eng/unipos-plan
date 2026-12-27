// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Contacteur et télérupteur : ampères et bobine écrits à côté du dessin (demande du 16/12/2026),
// rien tant qu'ils ne sont pas remplis.
import { describe, expect, it } from 'vitest';
import { proprietesCompletes, typeElement } from '../src/modele/elements';

const texte = (p: Record<string, unknown>) => {
  const type = typeElement('relais')!;
  return type.etiquette!(proprietesCompletes(type, p))
    .map((l) => l.map((m) => m.texte).join(''))
    .filter((x) => x.trim());
};

describe('étiquette des contacteurs et télérupteurs', () => {
  it('ampères et bobine, l’un ou l’autre, ou rien', () => {
    expect(texte({ type: 'contacteur', calibre: 25, bobine: '230 V' })).toEqual(['25 A - bobine 230 V']);
    expect(texte({ type: 'telerupteur', calibre: 16 })).toEqual(['16 A']);
    expect(texte({ type: 'telerupteur', bobine: '24 V' })).toEqual(['bobine 24 V']);
    expect(texte({ type: 'contacteur' })).toEqual([]);
    expect(texte({ type: 'minuterie', calibre: 16 })).toEqual([]);
  });
});

describe('relais dessiné en deux parties', () => {
  it('contact sans bobine, bobine sans ampères', () => {
    expect(texte({ type: 'contacteur', partie: 'contact', calibre: 25, bobine: '230 V' })).toEqual(['25 A']);
    expect(texte({ type: 'contacteur', partie: 'bobine', calibre: 25, bobine: '230 V' })).toEqual(['bobine 230 V']);
  });
});
