// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Pendant l'essai, le programme dit ce qu'attend un appareil à l'arrêt : jamais « mal relié » dans un montage juste,
// et faire ce qu'il dit le met en marche.

import { describe, expect, it } from 'vitest';
import type { FeuilleLibre } from '../src/modele/types';
import { apresLeTemps, commandeDe, demarrer, mettre, preparer, seraitAlimente, type Essai, type VueEssai } from '../src/multi/essai';
import { attente } from '../src/multi/essai-attente';
import { MONTAGES } from '../src/multi/montages';
import { accrocher } from '../src/multi/toucher';
import { feuille } from './multi-banc';

const attend = (x: Essai, v: VueEssai, repere: string) =>
  attente(
    x,
    v,
    x.elements.find((e) => e.repere === repere && !e.maitre)!,
  );

describe('ce qu’attend un appareil', () => {
  it.each(MONTAGES.map((m) => [m.cle]))('%s : à l’arrêt, chaque appareil dit ce qu’il attend', (cle) => {
    const x = preparer(feuille(cle));
    const v = demarrer(x);
    const muets = x.elements
      .filter((e) => seraitAlimente(e) && !v.marches.has(e.id))
      .map((e) => [e.repere ?? e.type, attente(x, v, e)] as const)
      .filter(([, mots]) => !mots?.length);
    expect(muets).toEqual([]);
  });

  it('démarrage direct : la bobine attend la marche, le moteur attend la bobine, l’arrêt appuyé se dit', () => {
    const x = preparer(feuille('direct'));
    const v = demarrer(x);
    expect(attend(x, v, 'KM1')).toEqual(['S2']);
    expect(attend(x, v, 'M1')).toEqual(['KM1']);
    const s1 = x.elements.find((e) => e.repere === 'S1')!;
    const appuye = mettre(x, v.etat, commandeDe(x, s1)!.cible, 1);
    expect(attend(x, appuye, 'KM1')).toEqual(['S1 relâché', 'S2']);
    const f1 = x.elements.find((e) => e.repere === 'F1' && !e.maitre)!;
    expect(attend(x, mettre(x, v.etat, f1.id, 1), 'KM1')).toEqual(['F1 refermé', 'S2']);
  });

  it('étoile-triangle : le triangle attend le temps', () => {
    const x = preparer(feuille('etoile-triangle'));
    let v = demarrer(x);
    v = mettre(x, v.etat, x.elements.find((e) => e.repere === 'S2')!.id, 1);
    v = mettre(x, v.etat, x.elements.find((e) => e.repere === 'S2')!.id, 0);
    expect(attend(x, v, 'KM2')?.join()).toMatch(/KT1/);
    expect(attend(x, apresLeTemps(x, v.etat), 'KM2')?.length ?? 0).toBeLessThan(2);
  });

  it('automate : on choisit une sortie, sa bobine colle et le moteur tourne', () => {
    const x = preparer(feuille('automate'));
    const v = demarrer(x);
    expect(attend(x, v, 'KA1')).toEqual(['la sortie Q0.0 de A1']);
    const carte = x.elements.find((e) => e.type === 'automate-sorties')!;
    const un = mettre(x, v.etat, carte.id, 1);
    expect(un.marches.get(x.elements.find((e) => e.repere === 'KA1' && !e.maitre)!.id)).toBe('alimente');
    expect(un.marches.get(x.elements.find((e) => e.repere === 'M1')!.id)).toBe('avant');
    const deux = mettre(x, v.etat, carte.id, 2);
    expect(deux.marches.has(x.elements.find((e) => e.repere === 'M1')!.id)).toBe(false);
    expect(deux.marches.get(x.elements.find((e) => e.repere === 'H1')!.id)).toBe('alimente');
  });

  it('un fil enlevé : aucun chemin', () => {
    const f = feuille('direct').map((q): FeuilleLibre => {
      const km = q.elements.find((e) => e.repere === 'KM1' && !e.maitre)!;
      const [bx, by] = [km.x, km.y];
      return { ...q, fils: q.fils.filter((w) => !w.points.some((p) => Math.abs(p[0] - bx) < 3 && p[1] >= by && p[1] <= by + 6)) };
    });
    const x = preparer(f);
    expect(attend(x, demarrer(x), 'KM1')).toBeNull();
  });
});

describe('fil lâché près d’une borne', () => {
  const f: FeuilleLibre = { id: 'f', titre: '', elements: [{ id: 'k', type: 'bobine', x: 20, y: 20 }], fils: [], notes: [] };
  it('va à la borne libre, seulement quand on le demande', () => {
    expect(accrocher(f, 20 * 2.5 + 4, 20 * 2.5 - 1, 1).tenu).toBe(false);
    expect(accrocher(f, 20 * 2.5 + 4, 20 * 2.5 - 1, 1, [40, 40])).toMatchObject({ tenu: true, point: [20, 20] });
    expect(accrocher(f, 20 * 2.5 + 9, 20 * 2.5 - 1, 1, [40, 40]).tenu).toBe(false);
  });
  it('ne revient jamais sur l’appareil d’où il part', () => {
    const g: FeuilleLibre = { ...f, elements: [{ id: 'q', type: 'disjoncteur', x: 20, y: 20 }] };
    for (const [dx, dy] of [
      [0, -1],
      [0, -2],
      [1, 0],
      [1, -1],
      [2, -1],
      [-1, -1],
    ] as const)
      expect(accrocher(g, (20 + dx) * 2.5, (20 + dy) * 2.5, 0.8, [20, 20]), `${dx},${dy}`).toMatchObject({ tenu: false });
  });
});
