// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Montages de moteurs, de sources et de machines : on les fait marcher, et on provoque les pannes.

import { describe, expect, it } from 'vitest';
import type { FeuilleLibre } from '../src/modele/types';
import { banc, feuille } from './multi-banc';

const essai = (cle: string) => banc(feuille(cle));
/** Le même montage sans un de ses contacts, remplacé par un fil : l'erreur que le verrouillage évite. */
const ponte = (f: FeuilleLibre[], choix: (e: FeuilleLibre['elements'][number]) => boolean): FeuilleLibre[] =>
  f.map((x) => ({
    ...x,
    fils: [
      ...x.fils,
      ...x.elements.filter(choix).map((e, i) => ({
        id: `pont${i}`,
        points: [
          [e.x, e.y],
          [e.x, e.y + 4],
        ] as [number, number][],
      })),
    ],
  }));

describe('montages de moteurs, à l’essai', () => {
  it('réseau ou groupe, tout seul : le réseau tant qu’il est là, sinon le groupe, jamais les deux', () => {
    const b = essai('secours-auto');
    const etat = () => [b.fait('KM1'), b.fait('KM2')].map(Boolean);
    expect(etat()).toEqual([true, false]);
    // Le réseau de commande disparaît : KA1 retombe.
    b.basculer('Q3');
    expect(etat()).toEqual([false, true]);
    expect(b.vue().courts).toBe(false);
    b.basculer('Q3');
    expect(etat()).toEqual([true, false]);
    b.basculer('Q4');
    b.basculer('Q3');
    expect(etat()).toEqual([false, false]);
  });

  it('relais de niveau : la pompe suit le niveau, le thermique l’arrête', () => {
    const b = essai('niveau-sondes');
    expect(b.fait('M1')).toBe('');
    b.basculer('KA1');
    expect(b.fait('M1')).toBe('avant');
    b.basculer('F1');
    expect(b.fait('M1')).toBe('');
  });

  it('contrôle des phases : une phase manque, tout s’arrête ; elle revient, rien ne repart', () => {
    const b = essai('controle-phases');
    b.appuyer('S2');
    expect(b.fait('M1')).toBe('avant');
    b.basculer('KA1');
    expect(b.fait('M1')).toBe('');
    b.basculer('KA1');
    expect(b.fait('M1')).toBe('');
    b.appuyer('S2');
    b.basculer('Q3');
    expect(b.fait('M1')).toBe('');
  });

  it('deux postes : deux marches, deux arrêts, voyants', () => {
    const b = essai('postes');
    for (const [marche, arret] of [
      ['S3', 'S1'],
      ['S4', 'S2'],
    ] as const) {
      b.appuyer(marche);
      expect([b.fait('M1'), b.fait('H1'), b.fait('H2')]).toEqual(['avant', 'alimente', '']);
      b.appuyer(arret);
      expect([b.fait('M1'), b.fait('H1')]).toEqual(['', '']);
    }
    b.appuyer('S3');
    b.basculer('F1');
    expect([b.fait('M1'), b.fait('H1'), b.fait('H2')]).toEqual(['', '', 'alimente']);
    b.basculer('F1');
    expect([b.fait('M1'), b.fait('H2')]).toEqual(['', '']);
  });

  it.each(['commande-24v', 'monophase'])('%s : marche, maintien, arrêt, coupure, rien ne repart', (cle) => {
    const b = essai(cle);
    b.appuyer('S2');
    expect(b.fait('M1')).not.toBe('');
    b.appuyer('S1');
    expect(b.fait('M1')).toBe('');
    b.appuyer('S2');
    b.basculer('F1');
    expect(b.fait('M1')).toBe('');
    b.basculer('F1');
    expect(b.fait('M1')).toBe('');
    b.appuyer('S2');
    b.basculer('Q2');
    expect(b.fait('M1')).toBe('');
    b.basculer('Q2');
    expect(b.fait('M1')).toBe('');
  });

  it('commande en 24 V : le fusible du transformateur coupe la bobine', () => {
    const b = essai('commande-24v');
    b.appuyer('S2');
    b.basculer('F2');
    expect(b.fait('M1')).toBe('');
  });

  it('deux sens par boutons doubles : l’autre sens tout de suite, jamais les deux', () => {
    const b = essai('deux-sens-boutons');
    b.appuyer('S2');
    expect(b.fait('M1')).toBe('avant');
    b.appuyer('S3');
    expect(b.fait('M1')).toBe('arriere');
    b.appuyer('S2');
    expect(b.fait('M1')).toBe('avant');
    b.tenir('S3');
    b.tenir('S2');
    expect(b.vue().courts).toBe(false);
    b.lacher('S3');
    b.lacher('S2');
    expect(b.vue().courts).toBe(false);
    b.appuyer('S1');
    expect(b.fait('M1')).toBe('');
  });

  it('fins de course : arrêt au bout, départ dans l’autre sens permis', () => {
    const b = essai('fins-de-course');
    b.appuyer('S2');
    expect(b.fait('M1')).toBe('avant');
    b.appuyer('S3');
    expect(b.fait('M1')).toBe('avant');
    b.tenir('B1');
    expect(b.fait('M1')).toBe('');
    b.appuyer('S2');
    expect(b.fait('M1')).toBe('');
    b.appuyer('S3');
    expect(b.fait('M1')).toBe('arriere');
    b.lacher('B1');
    b.tenir('B2');
    expect(b.fait('M1')).toBe('');
    b.appuyer('S2');
    expect(b.fait('M1')).toBe('avant');
  });

  it('deux vitesses : jamais les deux ensemble, le pont avant le réseau', () => {
    const b = essai('deux-vitesses');
    b.appuyer('S2');
    expect(b.fait('M1')).toBe('petite-vitesse');
    b.appuyer('S3');
    expect(b.fait('M1')).toBe('petite-vitesse');
    b.appuyer('S1');
    b.appuyer('S3');
    expect(b.fait('M1')).toBe('grande-vitesse');
    b.appuyer('S2');
    expect(b.fait('M1')).toBe('grande-vitesse');
    expect(b.vue().courts).toBe(false);
    b.basculer('Q1');
    expect(b.fait('M1')).toBe('');
  });

  it('sans les contacts de repos croisés, le court-circuit se voit', () => {
    const f = ponte(feuille('deux-sens'), (e) => e.type === 'contact-o' && e.p?.bornes === '21-22');
    const b = banc(f);
    b.appuyer('S2');
    b.appuyer('S3');
    expect(b.vue().courts).toBe(true);
    // Dans un court-circuit, la protection saute : le moteur n'est pas montré en marche.
    expect(b.fait('M1')).toBe('');
  });

  it('une pompe : manuel, flotteur, défaut', () => {
    const b = essai('pompe');
    expect(b.marche()).toBe('');
    b.poser('S1', 1);
    expect(b.fait('M1')).toBe('avant');
    b.poser('S1', 2);
    expect(b.fait('M1')).toBe('');
    b.tenir('B1');
    expect(b.fait('M1')).toBe('avant');
    b.basculer('F1');
    expect([b.fait('M1'), b.fait('H1')]).toEqual(['', 'alimente']);
  });

  it('deux pompes : chacune son flotteur', () => {
    const b = essai('deux-pompes');
    b.poser('S1', 2);
    b.poser('S2', 2);
    b.tenir('B1');
    expect([b.fait('M1'), b.fait('M2')]).toEqual(['avant', '']);
    b.tenir('B2');
    expect([b.fait('M1'), b.fait('M2')]).toEqual(['avant', 'avant']);
    b.basculer('F1');
    expect([b.fait('M1'), b.fait('M2')]).toEqual(['', 'avant']);
  });

  it('deux pompes : l’alarme de trop-plein marche seule, même tout en défaut', () => {
    const b = essai('deux-pompes');
    const alarme = () => [b.fait('H1'), b.fait('P1')];
    b.tenir('B1');
    b.tenir('B2');
    expect(alarme()).toEqual(['', '']);
    for (const r of ['F1', 'F2', 'Q1', 'Q3']) b.basculer(r);
    b.tenir('B3');
    expect(alarme()).toEqual(['alimente', 'alimente']);
    expect([b.fait('M1'), b.fait('M2'), b.fait('KM1'), b.fait('KM2')]).toEqual(['', '', '', '']);
    b.lacher('B3');
    expect(alarme()).toEqual(['', '']);
    b.tenir('B3');
    b.basculer('Q2');
    expect(alarme()).toEqual(['', '']);
  });

  it('réseau ou groupe : un seul à la fois, et rien au milieu', () => {
    const b = essai('secours');
    b.poser('S1', 1);
    expect(b.fait('E1')).toBe('alimente');
    b.basculer('Q1');
    expect(b.fait('E1')).toBe('');
    b.poser('S1', 0);
    b.basculer('Q1');
    expect(b.fait('E1')).toBe('');
    b.poser('S1', 2);
    expect(b.fait('E1')).toBe('alimente');
    b.basculer('Q2');
    expect(b.fait('E1')).toBe('');
    expect(b.vue().courts).toBe(false);
  });

  it('arrêt d’urgence : il coupe, il faut réarmer puis appuyer sur marche', () => {
    const b = essai('arret-urgence');
    expect([b.fait('M1'), b.fait('H1')]).toEqual(['', 'alimente']);
    b.appuyer('S4');
    expect(b.fait('M1')).toBe('');
    b.appuyer('S2');
    // Réarmé : le voyant s'éteint, mais rien ne démarre.
    expect([b.fait('M1'), b.fait('H1')]).toEqual(['', '']);
    b.appuyer('S4');
    expect([b.fait('M1'), b.fait('H1')]).toEqual(['avant', '']);
    b.basculer('S1');
    expect([b.fait('M1'), b.fait('H1')]).toEqual(['', 'alimente']);
    b.appuyer('S2');
    expect(b.fait('M1')).toBe('');
    b.basculer('S1');
    expect(b.fait('M1')).toBe('');
    b.appuyer('S2');
    expect(b.fait('M1')).toBe('');
    b.appuyer('S4');
    expect(b.fait('M1')).toBe('avant');
    // L'arrêt de tous les jours n'oblige pas à réarmer.
    b.appuyer('S3');
    expect([b.fait('M1'), b.fait('H1')]).toEqual(['', '']);
    b.appuyer('S4');
    expect(b.fait('M1')).toBe('avant');
  });

  it('parafoudre, borne de recharge, panneaux solaires', () => {
    expect(essai('parafoudre').vue().courts).toBe(false);
    const r = essai('recharge');
    expect(r.fait('E1')).toBe('alimente');
    r.basculer('Q1');
    expect(r.fait('E1')).toBe('');
    expect(essai('solaire').vue().courts).toBe(false);
  });

  it.each([
    ['moteur-triangle', 'triangle-avant'],
    ['moteur-etoile', 'etoile-avant'],
  ])('%s : barrettes bien mises, marche, arrêt, défaut', (cle, etat) => {
    const b = essai(cle);
    expect(b.fait('M1')).toBe('');
    b.appuyer('S2');
    expect(b.fait('M1')).toBe(etat);
    b.appuyer('S1');
    expect(b.fait('M1')).toBe('');
    b.appuyer('S2');
    b.basculer('F1');
    expect(b.fait('M1')).toBe('');
    b.basculer('F1');
    expect(b.fait('M1')).toBe('');
  });

  it('deux bobinages séparés : la grande vitesse tourne sans pont, un Dahlander non', () => {
    const sansPont = (bobinages?: string) => {
      const [f] = feuille('deux-vitesses');
      const km3 =
        f.elements.find((e) => e.type === 'contacteur-poles' && e.repere === 'KM3') ??
        f.elements.filter((e) => e.type === 'contacteur-poles')[2]!;
      const elements = f!.elements
        .filter((e) => e.id !== km3.id)
        .map((e) => (e.type === 'moteur-deux-vitesses' && bobinages ? { ...e, p: { ...e.p, bobinages } } : e));
      const b = banc([{ ...f!, elements }]);
      b.appuyer('S3');
      return b.fait('M1');
    };
    expect(sansPont()).toBe('');
    expect(sansPont('separes')).toBe('grande-vitesse');
  });
});
