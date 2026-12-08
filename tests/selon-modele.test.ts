// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Réglages relus abîmés ou d'une autre forme : la valeur d'office les remplace (17/11/2026).
import { describe, expect, it } from 'vitest';
import { parmi, selonModele } from '../src/config/selon-modele';

const modele = { nom: '', n: 1, oui: true, liste: [1], sous: { rue: '', numero: '' } };

describe('selonModele', () => {
  it('garde les valeurs de la bonne forme', () => {
    const lu = { nom: 'A', n: 2, oui: false, liste: [], sous: { rue: 'R', numero: '5' } };
    expect(selonModele(modele, lu)).toEqual(lu);
  });

  it('remplace les valeurs d’une autre forme par celles d’office', () => {
    expect(selonModele(modele, { nom: -1, n: 'x', oui: null, liste: {}, sous: [] })).toEqual(modele);
    expect(selonModele(modele, { n: NaN })).toEqual(modele);
    expect(selonModele(modele, { sous: { rue: 3, numero: '7' } }).sous).toEqual({ rue: '', numero: '7' });
  });

  it('valeur lue pas du tout un objet : tout d’office', () => {
    for (const lu of [null, 42, 'texte', [], true, undefined]) expect(selonModele(modele, lu)).toEqual(modele);
  });

  it('garde les champs inconnus (version plus récente)', () => {
    expect(selonModele(modele, { futur: 'x' })).toEqual({ ...modele, futur: 'x' });
  });

  it('parmi : un choix permis, sinon le premier', () => {
    expect(parmi(['A4', 'A3'], 'A3')).toBe('A3');
    expect(parmi(['A4', 'A3'], 'x')).toBe('A4');
    expect(parmi(['A4', 'A3'], null)).toBe('A4');
  });
});
