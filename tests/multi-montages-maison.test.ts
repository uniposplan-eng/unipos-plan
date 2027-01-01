// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Montages de la maison : on les fait marcher, un geste après l'autre.

import { describe, expect, it } from 'vitest';
import type { FeuilleLibre } from '../src/modele/types';
import { controler } from '../src/multi/controles';
import type { Facon } from '../src/multi/montage-dessin';
import { feuillesDuMontage, MONTAGES, type Montage } from '../src/multi/montages';
import { bornesDe, cleBorne, reseauDe } from '../src/multi/reseau';
import { banc, feuille } from './multi-banc';

const essai = (cle: string) => banc(feuille(cle));

it('double va-et-vient : chaque lampe de ses deux endroits, sans toucher l’autre', () => {
  const b = banc(feuille('double-va-et-vient'));
  const lampes = () => [b.fait('E1'), b.fait('E2')].map(Boolean);
  const depart = lampes();
  for (const [s, i] of [
    ['S1', 0],
    ['S2', 0],
    ['S3', 1],
    ['S4', 1],
  ] as const) {
    const avant = lampes();
    b.basculer(s);
    const apres = lampes();
    expect(apres[i]).toBe(!avant[i]);
    expect(apres[1 - i]).toBe(avant[1 - i]);
  }
  expect(lampes()).toEqual(depart);
});

describe('montages de la maison, à l’essai', () => {
  it('interrupteur simple', () => {
    const b = essai('simple');
    expect(b.marche()).toBe('PC1');
    b.basculer('S1');
    expect(b.marche()).toBe('E1 E2 PC1');
    b.basculer('Q1');
    expect(b.marche()).toBe('');
  });

  it('double allumage : chaque touche sa lampe', () => {
    const b = essai('double-allumage');
    b.poser('S1', 1);
    expect(b.marche()).toBe('E1');
    b.poser('S1', 2);
    expect(b.marche()).toBe('E2');
    b.poser('S1', 3);
    expect(b.marche()).toBe('E1 E2');
  });

  it.each([
    ['va-et-vient', ['S1', 'S2']],
    ['permutateur', ['S1', 'S2', 'S3']],
  ])('%s : chaque interrupteur change l’état, dans n’importe quel ordre', (cle, inter) => {
    const b = essai(cle as string);
    let avant = b.fait('E1');
    for (const s of [...inter, ...inter, ...[...inter].reverse(), inter[0]!]) {
      b.basculer(s);
      expect(b.fait('E1'), s).not.toBe(avant);
      expect(b.fait('E2')).toBe(b.fait('E1'));
      expect(b.vue().courts).toBe(false);
      avant = b.fait('E1');
    }
  });

  it('interrupteur bipolaire : le témoin suit la lampe', () => {
    const b = essai('bipolaire');
    expect(b.marche()).toBe('');
    b.basculer('S1');
    expect(b.marche()).toBe('E1 H1');
  });

  it('télérupteur en très basse tension', () => {
    const b = essai('telerupteur-tbt');
    const repos = b.marche();
    for (const s of ['S1', 'S2', 'S3']) {
      b.appuyer(s);
      expect(b.fait('E1')).toBe('alimente');
      b.appuyer(s);
      expect(b.marche()).toBe(repos);
    }
  });

  it.each(['minuterie', 'minuterie-3-fils'])('%s : elle allume, puis éteint toute seule', (cle) => {
    const b = essai(cle);
    for (const s of ['S1', 'S2', 'S3']) {
      expect(b.fait('E1')).toBe('');
      b.appuyer(s);
      expect(b.fait('E1')).toBe('alimente');
      expect(b.fait('E2')).toBe('alimente');
      expect(b.vue().courts).toBe(false);
      expect(b.vue().attend).toBe(true);
      b.attendre();
    }
    expect(b.marche()).toBe('');
  });

  it('variateur à boutons : un appui allume, un autre éteint', () => {
    const b = essai('televariateur');
    b.appuyer('S1');
    expect(b.fait('E1')).toBe('alimente');
    b.appuyer('S2');
    expect(b.fait('E1')).toBe('');
  });

  it('détecteur de mouvement et marche forcée', () => {
    const b = essai('detecteur');
    b.appuyer('B1');
    expect(b.fait('E1')).toBe('alimente');
    b.attendre();
    expect(b.fait('E1')).toBe('');
    b.basculer('S1');
    expect(b.fait('E2')).toBe('alimente');
  });

  it('crépusculaire : il fait noir, il fait jour', () => {
    const b = essai('crepusculaire');
    expect(b.fait('E1')).toBe('');
    b.basculer('B1');
    expect(b.fait('E1')).toBe('alimente');
    b.basculer('B1');
    expect(b.fait('E1')).toBe('');
  });

  it('enseigne : noir et à l’heure, ou en manuel', () => {
    const b = essai('enseigne');
    b.poser('S1', 2);
    expect(b.fait('E1')).toBe('');
    b.basculer('B1');
    expect(b.fait('E1')).toBe('');
    b.basculer('KT1');
    expect(b.fait('E1')).toBe('alimente');
    b.basculer('B1');
    expect(b.fait('E1')).toBe('');
    b.poser('S1', 1);
    expect(b.fait('E2')).toBe('alimente');
    b.poser('S1', 0);
    expect(b.fait('E2')).toBe('');
  });

  it('chauffe-eau : horloge ou manuel', () => {
    const b = essai('chauffe-eau');
    b.poser('S1', 2);
    expect(b.fait('E1')).toBe('');
    b.basculer('KT1');
    expect(b.fait('E1')).toBe('alimente');
    b.poser('S1', 0);
    expect(b.fait('E1')).toBe('');
    b.poser('S1', 1);
    expect(b.fait('E1')).toBe('alimente');
  });

  it('horloge astronomique : les lampes quand il est l’heure, pas avant', () => {
    const b = essai('horloge-astro');
    expect(b.marche()).toBe('');
    b.basculer('KT1');
    expect(b.marche()).toBe('E1 E2 KT1');
    b.basculer('Q1');
    expect(b.marche()).toBe('');
  });

  it('porte à badge : la gâche reçoit le courant, la ventouse le perd ; par le badge ou par le bouton', () => {
    for (const [cle, repos, ouverte] of [
      ['badge-gache', '', 'alimente'],
      ['badge-ventouse', 'alimente', ''],
    ] as const) {
      for (const geste of ['B1', 'S1']) {
        const b = essai(cle);
        expect(b.fait('Y1'), cle).toBe(repos);
        b.poser(geste, 1);
        expect(b.fait('Y1'), `${cle} ${geste}`).toBe(ouverte);
      }
    }
  });

  it('volet : montée, arrêt, descente', () => {
    const b = essai('volet');
    b.poser('S1', 1);
    expect(b.fait('M1')).toBe('monte');
    b.poser('S1', 0);
    expect(b.fait('M1')).toBe('');
    b.poser('S1', 2);
    expect(b.fait('M1')).toBe('descend');
  });

  it('sonnette', () => {
    const b = essai('sonnette');
    expect(b.fait('P1')).toBe('');
    b.tenir('S1');
    expect(b.fait('P1')).toBe('alimente');
    b.lacher('S1');
    expect(b.fait('P1')).toBe('');
  });

  it('ventilation : toujours une vitesse, jamais deux', () => {
    const b = essai('vmc');
    const vitesses = new Set([b.fait('M1')]);
    b.basculer('S1');
    vitesses.add(b.fait('M1'));
    expect([...vitesses].sort()).toEqual(['grande-vitesse', 'petite-vitesse']);
  });

  it('extracteur avec la lumière', () => {
    const b = essai('extracteur');
    expect(b.marche()).toBe('');
    b.basculer('S1');
    expect(b.marche()).toBe('E1 M1');
  });

  it('délestage : trop de courant, le chauffe-eau s’arrête, la cuisinière reste', () => {
    const b = essai('delestage');
    expect([b.fait('E1'), b.fait('E2')]).toEqual(['alimente', 'alimente']);
    b.basculer('KA1');
    expect([b.fait('E1'), b.fait('E2')]).toEqual(['alimente', '']);
    b.basculer('KA1');
    expect(b.fait('E2')).toBe('alimente');
    // Chacun son disjoncteur : celui du chauffe-eau n'éteint pas la cuisinière, et l'inverse.
    b.basculer('Q2');
    expect([b.fait('E1'), b.fait('E2')]).toEqual(['alimente', '']);
    b.basculer('Q2');
    b.basculer('Q1');
    expect([b.fait('E1'), b.fait('E2')]).toEqual(['', 'alimente']);
  });

  it('petit tableau : chaque disjoncteur coupe son circuit, le différentiel coupe tout', () => {
    const b = essai('petit-tableau');
    b.basculer('S1');
    expect(b.marche()).toBe('E1 E2 E3 PC1 PC2');
    b.basculer('Q3');
    expect(b.marche()).toBe('E1 E2 E3');
    b.basculer('Q2');
    b.basculer('Q4');
    b.basculer('Q5');
    expect(b.marche()).toBe('');
    for (const q of ['Q2', 'Q3', 'Q4', 'Q5']) b.basculer(q);
    expect(b.marche()).toBe('E1 E2 E3 PC1 PC2');
    b.basculer('Q1');
    expect(b.marche()).toBe('');
  });

  it('tableau sans neutre : chaque circuit prend deux phases et se coupe seul', () => {
    const b = essai('tableau-sans-neutre');
    expect(b.marche()).toBe('E2 PC1 PC2');
    b.basculer('S1');
    expect(b.marche()).toBe('E1 E2 PC1 PC2');
    b.basculer('Q3');
    expect(b.marche()).toBe('E1 E2');
    b.basculer('Q2');
    expect(b.marche()).toBe('E2');
    b.basculer('Q3');
    b.basculer('Q1');
    expect(b.marche()).toBe('');
  });
});

describe('neutre et terre : par la boîte de l’interrupteur, ou tout droit', () => {
  const deux = MONTAGES.filter((m) => m.deuxFacons);
  const faire = (m: Montage, facon: Facon) => feuillesDuMontage({ feuilles: [] }, m, facon);
  /** Ce qui est relié à quoi, sans les petites bornes : chaque borne d'appareil avec ses voisines. */
  const relies = (f: FeuilleLibre[]) => {
    const r = reseauDe(f);
    const groupes = new Map<string, string[]>();
    for (const e of f.flatMap((x) => x.elements))
      if (e.type !== 'connexion')
        for (const b of bornesDe(e)) {
          const p = r.potentiels.get(cleBorne(e, b.rang))!;
          groupes.set(p, [...(groupes.get(p) ?? []), `${e.repere ?? e.p?.nom ?? 'L1'} ${b.rang}`]);
        }
    return [...groupes.values()].map((g) => g.sort().join(' + ')).sort();
  };

  it.each(deux.map((m) => [m.cle, m] as const))('%s : le même circuit des deux façons', (_, m) => {
    expect(relies(faire(m, 'boite'))).toEqual(relies(faire(m, 'direct')));
  });

  it.each(deux.map((m) => [m.cle, m] as const))('%s : la terre et le neutre des lampes passent par une petite borne', (_, m) => {
    const f = faire(m, 'boite')[0]!;
    // Sans les petites bornes, plus une seule lampe n'a sa terre.
    const sans = { ...f, elements: f.elements.filter((e) => e.type !== 'connexion') };
    const r = reseauDe([sans]);
    for (const e of f.elements.filter((x) => x.type === 'luminaire')) {
      expect(r.conducteurs.get(r.potentiels.get(cleBorne(e, 2))!)).not.toBe('PE');
      if (m.deuxFacons === true) expect(r.conducteurs.get(r.potentiels.get(cleBorne(e, 1))!)).not.toBe('N');
    }
    expect(faire(m, 'direct')[0]!.elements.some((e) => e.type === 'connexion')).toBe(false);
  });

  it('un circuit écrit est bien alimenté, et rien ne manque', () => {
    const b = banc(feuille('circuits-ecrits'));
    expect(b.vue().courts).toBe(false);
    const f = feuille('circuits-ecrits');
    expect(controler({ feuilles: f }, (e) => e.repere ?? '')).toEqual([]);
  });
});
