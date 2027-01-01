// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Multifilaire libre, bouton « Vérifier » : rien à dire sur nos montages tout faits, et chaque oubli trouvé.

import { describe, expect, it } from 'vitest';
import type { MultiLibre } from '../src/modele/types';
import { controler } from '../src/multi/controles';
import { MONTAGES } from '../src/multi/montages';
import { repereDe } from '../src/multi/reperes';
import { bornesDe } from '../src/multi/reseau';
import { feuille } from './multi-banc';

const dit = (m: MultiLibre) => controler(m, (e) => repereDe(m, e) || e.type).map((c) => c.texte);
const attentes: Record<string, string> = {
  alimentation: '+24V, 0V',
  'depart-compteur': 'L1, L2, L3, N',
  'depart-cabine': 'L1, L2, L3, N',
  coffret: '1L1, 1L2, 1L3, 1N, 2L1, 2L2, 2L3, 2N, 3L1, 3L2, 3L3, 3N',
};
const direct = (): MultiLibre => ({ feuilles: feuille('direct') });

describe('vérifier le schéma', () => {
  it.each(MONTAGES.map((m) => m.cle))('rien à signaler sur le montage « %s »', (cle) => {
    expect(dit({ feuilles: feuille(cle) })).toEqual(
      // Ces feuilles-là se terminent par des renvois, à reprendre sur les feuilles suivantes.
      attentes[cle] ? [expect.stringContaining(` : ${attentes[cle]}.`)] : [],
    );
  });

  it('un fil effacé : les bornes en l’air sont dites', () => {
    const m = direct();
    const bobine = m.feuilles[0]!.elements.find((e) => e.type === 'bobine')!;
    const f = m.feuilles[0]!;
    f.fils = f.fils.filter((w) => !w.points.some((p) => p[0] === bobine.x && Math.abs(p[1] - bobine.y) <= 10));
    expect(dit(m).some((x) => x.includes('KM1') && x.includes('pas reli'))).toBe(true);
  });

  it('un contact sans bobine et un repère en double', () => {
    const m = direct();
    const f = m.feuilles[0]!;
    f.elements = f.elements.map((e) => (e.maitre ? { ...e, maitre: undefined } : e));
    expect(dit(m).some((x) => x.includes('aucune bobine'))).toBe(true);
    const n = direct();
    const [a, b] = n.feuilles[0]!.elements.filter((e) => e.type.startsWith('poussoir'));
    b!.repere = a!.repere;
    expect(dit(n).some((x) => x.includes(`${a!.repere} est donné à 2`))).toBe(true);
  });

  it('une lampe avec terre dont la phase et le neutre sont sur le même fil : dit, et grave', () => {
    const m: MultiLibre = { feuilles: feuille('simple') };
    const f = m.feuilles[0]!;
    const e = f.elements.find((x) => x.type === 'luminaire')!;
    const [ph, n] = ['L', 'N'].map((k) => bornesDe(e).find((b) => b.nom === k)!.point);
    f.fils = [...f.fils, { id: 'faux', points: [ph!, n!] }];
    const trouve = controler(m, (x) => repereDe(m, x) || x.type).find((c) => c.texte.includes('sur le même fil'));
    expect(trouve?.texte).toContain('E1');
    expect(trouve?.grave).toBe(true);
  });

  it('la terre d’un moteur sur le neutre, une phase sur la terre : dit, et grave', () => {
    const m = direct();
    const f = m.feuilles[0]!;
    f.elements = f.elements.map((e) => (e.type === 'potentiel' && e.p?.nom === 'PE' ? { ...e, p: { ...e.p, nom: 'N' } } : e));
    expect(controler(m, (e) => e.type).find((c) => c.texte.includes('borne de terre est sur N'))?.grave).toBe(true);
    const n = direct();
    const g = n.feuilles[0]!;
    g.elements = g.elements.map((e) => (e.type === 'potentiel' && (e.p?.nom ?? 'L1') === 'L1' ? { ...e, p: { ...e.p, nom: 'PE' } } : e));
    expect(dit(n).some((x) => x.includes('est sur la terre'))).toBe(true);
  });

  it('le 0 V d’une alimentation mis à la terre exprès : rien à dire', () => {
    const e = { id: 't', type: 'alimentation', x: 20, y: 10 };
    const moins = bornesDe(e).find((b) => b.nom === '-')!.point;
    const terre = { id: 'pe', type: 'terre', x: moins[0], y: moins[1] + 6 };
    const fil = { id: 'w', points: [moins, bornesDe(terre)[0]!.point] };
    const m = { feuilles: [{ id: 'f', titre: '', elements: [e, terre], fils: [fil], notes: [] }] };
    expect(controler(m, (x) => x.type).filter((c) => c.grave)).toEqual([]);
  });

  it('deux phases reliées ensemble : court-circuit', () => {
    const m = direct();
    const f = m.feuilles[0]!;
    const q = f.elements.find((e) => /disjoncteur|sectionneur|fusible/.test(e.type))!;
    f.fils.push({
      id: 'pont',
      points: [
        [q.x, q.y],
        [q.x + 5, q.y],
      ],
    });
    expect(dit(m)[0]).toContain('Court-circuit');
  });
});
