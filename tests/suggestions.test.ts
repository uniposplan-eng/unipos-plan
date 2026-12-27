// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa

import { describe, expect, it } from 'vitest';
import { additionner } from '../src/editeur/SuggestionsGroupees';
import { CHAMPS_CIRCUIT } from '../src/editeur/champs-communs';

const champ = CHAMPS_CIRCUIT.find((c) => c.cle === 'nomCircuit')!;
const groupes = champ.type === 'texte' ? champ.groupes! : [];

describe('nom du circuit : additionner', () => {
  it('usage puis pièce : collés ; deux pièces : avec « + »', () => {
    expect(additionner('', 'Prises', groupes)).toBe('Prises');
    expect(additionner('Prises', 'Chambre 1', groupes)).toBe('Prises chambre 1');
    expect(additionner('Prises chambre 1', 'Chambre 2', groupes)).toBe('Prises chambre 1 + chambre 2');
    expect(additionner('Chambre 1', 'Éclairage', groupes)).toBe('Chambre 1 éclairage');
    expect(additionner('Éclairage', 'Hall de nuit', groupes)).toBe('Éclairage hall de nuit');
    expect(additionner('Prises', 'WC', groupes)).toBe('Prises WC');
    expect(additionner('Mon texte', 'Cave 2', groupes)).toBe('Mon texte + cave 2');
  });
});
