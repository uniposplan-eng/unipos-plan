// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Multifilaire : conducteurs qui arrivent et repartent de chaque appareil.

import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { creerNoeud } from '../src/modele/document';
import { parcourir } from '../src/modele/arbre';
import { lireTexte } from '../src/modele/fichier';
import { TENSIONS } from '../src/modele/valeurs';
import type { Noeud } from '../src/modele/types';
import { conducteurs, ecrireFils, reseauDe, type Fil, glissements } from '../src/multifilaire/conducteurs';

const n = (type: string, p: Record<string, unknown> = {}, enfants: Noeud[] = []): Noeud => ({ ...creerNoeud(type, p), enfants });
const cable = (nb: number, terre = true, enfants: Noeud[] = []) => n('cable', { nbConducteurs: nb, terre }, enfants);
const circuit = (poles: number, nb: number, p: Record<string, unknown> = {}) => n('disjoncteur', { poles, ...p }, [cable(nb)]);
const calcul = (enfants: Noeud[], reseau: Fil[]) => {
  const racine = n('origine', {}, [n('tableau', {}, enfants)]);
  const m = conducteurs(racine, reseau);
  return (x: Noeud) => m.get(x.id)!;
};
const TRI: Fil[] = ['L1', 'L2', 'L3', 'N'];

describe('réseau du dossier', () => {
  it('les tensions du programme, et celles des anciens dossiers', () => {
    expect(TENSIONS.map((x) => ecrireFils(reseauDe(x)!))).toEqual(['L1+L2', 'L1+N', 'L1+N', 'L1+L2+L3', 'L1+L2+L3+N', 'L1+L2+L3']);
    expect(ecrireFils(reseauDe('230 V + N ~ 50 Hz')!)).toBe('L1+N');
    expect(ecrireFils(reseauDe('3N400 V')!)).toBe('L1+L2+L3+N');
    expect(ecrireFils(reseauDe('3x230V')!)).toBe('L1+L2+L3');
    for (const x of ['', '230 V', '24 V DC', 'triphasé', '9 x 230 V']) expect(reseauDe(x), x).toBeNull();
  });
});

describe('phases des circuits', () => {
  it('3 × 400 V + N : les circuits 2P vont à la suite sur L1, L2, L3, puis L1', () => {
    const c = [1, 2, 3, 4].map(() => circuit(2, 3));
    const p = calcul(c, TRI);
    expect(c.map((x) => ecrireFils(p(x).sortie))).toEqual(['L1+N', 'L2+N', 'L3+N', 'L1+N']);
    expect(c.every((x) => p(x).propose)).toBe(true);
    // Le câble suit son disjoncteur, sans rien proposer de plus.
    expect(ecrireFils(p(c[1]!.enfants[0]!).sortie)).toBe('L2+N');
    expect(p(c[1]!.enfants[0]!).propose).toBe(false);
  });

  it('phase choisie : gardée, plus une proposition, et les autres circuits gardent la leur', () => {
    const c = [circuit(2, 3, { phaseChoisie: 'L3+N' }), circuit(2, 3), circuit(2, 3, { phaseChoisie: 'L1+L3' })];
    const p = calcul(c, TRI);
    expect(c.map((x) => ecrireFils(p(x).sortie))).toEqual(['L3+N', 'L2+N', 'L1+L3']);
    expect(c.map((x) => p(x).propose)).toEqual([false, true, false]);
    // Un choix devenu impossible (réseau changé) ne compte plus.
    expect(ecrireFils(calcul(c, ['L1', 'N'])(c[0]!).sortie)).toBe('L1+N');
  });

  it('glisser une phase : seules les barres permises, le neutre seulement s’il n’y est pas encore', () => {
    const vers = (r: Fil[], poles: number, f: Fil, choisie?: string) => {
      const c = circuit(poles, poles + 1, choisie ? { phaseChoisie: choisie } : {});
      return [...glissements(calcul([c], r)(c), f)].map(([g, p]) => `${g} ${ecrireFils(p)}`);
    };
    expect(vers(TRI, 2, 'L1')).toEqual(['L2 L2+N', 'L3 L3+N']);
    expect(vers(TRI, 2, 'N')).toEqual([]);
    expect(vers(TRI, 2, 'L2')).toEqual([]);
    expect(vers(TRI, 4, 'L1')).toEqual([]);
    expect(vers(TRI, 2, 'L1', 'L1+L2')).toEqual(['L3 L2+L3', 'N L2+N']);
    // Coffret alimenté par deux phases et le neutre : L1+L2 se remet sur le neutre en glissant.
    expect(vers(['L1', 'L2', 'N'], 2, 'L1', 'L1+L2')).toEqual(['N L2+N']);
    expect(vers(['L1', 'L2', 'N'], 2, 'L2', 'L1+L2')).toEqual(['N L1+N']);
    expect(vers(['L1', 'L2', 'L3'], 2, 'L2')).toEqual(['L3 L1+L3']);
    expect(vers(['L1', 'N'], 2, 'L1')).toEqual([]);
  });

  it('3 × 230 V sans neutre : deux phases par circuit', () => {
    const c = [1, 2, 3, 4].map(() => circuit(2, 3));
    const p = calcul(c, ['L1', 'L2', 'L3']);
    expect(c.map((x) => ecrireFils(p(x).sortie))).toEqual(['L1+L2', 'L2+L3', 'L1+L3', 'L1+L2']);
  });

  it('monophasé : rien à choisir', () => {
    for (const r of [
      ['L1', 'N'],
      ['L1', 'L2'],
    ] as Fil[][]) {
      const c = circuit(2, 3);
      const p = calcul([c], r)(c);
      expect(ecrireFils(p.sortie)).toBe(ecrireFils(r));
      expect(p.choix).toEqual([]);
      expect(p.propose).toBe(false);
    }
  });

  it('derrière un différentiel 2P en triphasé, tous ses circuits sont sur sa phase', () => {
    const a = [circuit(2, 3), circuit(2, 3)];
    const b = [circuit(2, 3), circuit(2, 3)];
    const [d1, d2] = [n('differentiel', { poles: 2 }, a), n('differentiel', { poles: 4 }, b)];
    const p = calcul([d1, d2], TRI);
    expect(a.map((x) => ecrireFils(p(x).sortie))).toEqual(['L1+N', 'L1+N']);
    expect(b.map((x) => ecrireFils(p(x).sortie))).toEqual(['L2+N', 'L3+N']);
  });

  it('un pôle : la phase est coupée, le neutre passe à côté', () => {
    const f = n('fusible', { poles: 1 }, [cable(3)]);
    const p = calcul([f], ['L1', 'N'])(f);
    expect(p.coupes).toEqual(['L1']);
    expect(p.sortie).toEqual(['L1', 'N']);
  });

  it('trois pôles : neutre à côté seulement si le câble a quatre conducteurs actifs', () => {
    const [a, b] = [circuit(3, 4), circuit(3, 5)];
    const p = calcul([a, b], TRI);
    expect(ecrireFils(p(a).sortie)).toBe('L1+L2+L3');
    expect(ecrireFils(p(b).sortie)).toBe('L1+L2+L3+N');
    expect(p(b).coupes).toEqual(['L1', 'L2', 'L3']);
  });

  it('4 pôles sur trois phases sans neutre : courant, rien à signaler', () => {
    const x = circuit(4, 3);
    const p = calcul([x], ['L1', 'L2', 'L3']);
    expect(p(x).alerte).toBeUndefined();
    expect(p(x)).toMatchObject({ poles: 4, coupes: ['L1', 'L2', 'L3'], propose: false });
  });

  it('câble de trois fils actifs sur 3 × 400 V + N : le neutre dès que la suite en a besoin', () => {
    const vers = (...suite: Noeud[]) => cable(3, false, suite);
    const essai = (c: Noeud) => {
      const p = calcul([n('differentiel', { poles: 4 }, [c])], TRI)(c);
      return `${ecrireFils(p.sortie)} ${p.alerte ?? '-'}`;
    };
    // Le cas vu chez lui : 3x6 sans terre vers un coffret de circuits 2P derrière un différentiel 4P.
    const circuits = [1, 2, 3].map(() => circuit(2, 3));
    const diff = n('differentiel', { poles: 4 }, circuits);
    const coffret = vers(n('tableau', {}, [diff]));
    expect(essai(coffret)).toBe('L1+L2+N -');
    const p = calcul([n('differentiel', { poles: 4 }, [coffret])], TRI);
    expect(p(diff)).toMatchObject({ coupes: ['L1', 'L2', 'N'], poles: 4 });
    expect(p(diff).alerte).toBeUndefined();
    expect(circuits.map((x) => ecrireFils(p(x).sortie))).toEqual(['L1+N', 'L2+N', 'L1+N']);
    expect(ecrireFils(p(coffret).choix[0]!)).toBe('L1+L2+L3');
    expect(essai(vers(n('tableau')))).toBe('L1+L2+N -');
    expect(essai(vers(n('prise')))).toBe('L1+L2+N -');
    expect(essai(vers(n('appareil', { type: 'cuisiniere' })))).toBe('L1+L2+N -');
    // Du vrai triphasé sans neutre : trois phases.
    expect(essai(vers(n('moteur')))).toBe('L1+L2+L3 cable-trop-petit');
    expect(essai(vers(n('prise', { phases: 3 })))).toBe('L1+L2+L3 -');
    // Les deux derrière le même câble : trois fils ne suffisent pas, c'est dit.
    expect(essai(vers(n('tableau', {}, [circuit(2, 3), circuit(3, 4)])))).toBe('L1+L2+N cable-trop-petit');
    // Son choix passe toujours avant.
    expect(essai({ ...coffret, proprietes: { ...coffret.proprietes, phaseChoisie: 'L2+L3+N' } })).toBe('L2+L3+N -');
  });

  it('ce qui ne va pas ensemble est signalé, pas corrigé', () => {
    const [trop, petit] = [circuit(4, 3), circuit(4, 3)];
    expect(calcul([trop], ['L1', 'N'])(trop).alerte).toBe('poles-en-trop');
    const p = calcul([petit], TRI);
    expect(p(petit).coupes).toHaveLength(4);
    expect(p(petit.enfants[0]!)).toMatchObject({ alerte: 'cable-trop-petit', propose: true });
  });
});

describe('dossiers d’exemple', () => {
  const dossier = 'src/guides/exemples';
  it.each(readdirSync(dossier).filter((f) => f.endsWith('.unipos')))('%s : chaque élément a ses conducteurs', (f) => {
    const d = lireTexte(readFileSync(`${dossier}/${f}`, 'utf8')).document;
    const reseau = reseauDe(d.infos.reseau.tension)!;
    const m = conducteurs(d.schema, reseau);
    parcourir(d.schema, (x, parent) => {
      const p = m.get(x.id)!;
      expect(p.sortie.length, x.type).toBeGreaterThan(0);
      expect(p.sortie.every((c) => p.entree.includes(c))).toBe(true);
      if (parent) expect(p.entree).toEqual(m.get(parent.id)!.sortie);
    });
  });
});
