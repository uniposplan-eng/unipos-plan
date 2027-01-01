// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// « Tester » un montage du multifilaire libre : ce qu'on touche, ce qui colle, ce qui tourne.

import { describe, expect, it } from 'vitest';
import { MONTAGES } from '../src/multi/montages';
import { banc, feuille } from './multi-banc';

describe('essayer un montage', () => {
  it.each(MONTAGES.map((m) => [m.cle]))('%s : au départ, ni court-circuit ni relais qui bat', (cle) => {
    const b = banc(feuille(cle));
    expect(b.vue().courts).toBe(false);
    expect(b.vue().bat).toBe(false);
  });

  it('démarrage direct : marche, maintien, arrêt, thermique, disjoncteur', () => {
    const b = banc(feuille('direct'));
    expect(b.fait('M1')).toBe('');
    b.appuyer('S2');
    expect(b.fait('KM1')).toBe('alimente');
    expect(b.fait('M1')).toBe('avant');
    b.appuyer('S1');
    expect(b.fait('M1')).toBe('');
    b.appuyer('S2');
    b.basculer('F1');
    expect(b.fait('M1')).toBe('');
    b.basculer('F1');
    expect(b.fait('M1')).toBe('');
    b.appuyer('S2');
    b.basculer('Q1');
    expect(b.fait('M1')).toBe('');
  });

  it('deux sens : avant, arrière, jamais ensemble', () => {
    const b = banc(feuille('deux-sens'));
    b.appuyer('S2');
    expect(b.fait('M1')).toBe('avant');
    b.appuyer('S3');
    expect(b.fait('M1')).toBe('avant');
    b.appuyer('S1');
    b.appuyer('S3');
    expect(b.fait('M1')).toBe('arriere');
    expect(b.vue().courts).toBe(false);
  });

  it('étoile puis triangle, même sens', () => {
    const b = banc(feuille('etoile-triangle'));
    b.appuyer('S2');
    expect(b.fait('M1')).toBe('etoile-avant');
    expect(b.vue().attend).toBe(true);
    b.attendre();
    expect(b.fait('M1')).toBe('triangle-avant');
    expect(b.vue().attend).toBe(false);
    b.appuyer('S1');
    expect(b.fait('M1')).toBe('');
  });

  it('télérupteur : un appui allume, le suivant éteint', () => {
    const b = banc(feuille('telerupteur'));
    b.appuyer('S1');
    expect(b.fait('E1')).toBe('alimente');
    b.appuyer('S3');
    expect(b.fait('E1')).toBe('');
  });
});
