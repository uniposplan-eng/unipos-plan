// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Multifilaire libre : la bibliothèque montre chaque symbole sous ses formes courantes (« j'ai pas de disjoncteur mono »).

import { describe, expect, it } from 'vitest';
import { BIBLIOTHEQUE, nomEntree, proprietesDEntree, tiroirsDe } from '../src/multi/bibliotheque';
import { proprietesDe, SYMBOLES, symboleLibre } from '../src/multi/catalogue';
import { bornesDe } from '../src/multi/reseau';
import { titreDans } from '../src/multi/catalogue-recepteurs';

const nom = (e: (typeof BIBLIOTHEQUE)[number]) => nomEntree(e, (s, v) => s.replace('{nom}', v?.nom ?? ''));
const el = (cle: string) => {
  const e = BIBLIOTHEQUE.find((x) => nom(x) === cle)!;
  return { id: 'e', type: e.type, x: 0, y: 0, p: proprietesDEntree(e, (s) => s) };
};

describe('tiroirs et réseaux (« mono, tri, tétra, puis tous les différentiels, tous les disjoncteurs »)', () => {
  const dans = (tiroir: string, reseau?: 'mono' | 'tri' | 'tetra') =>
    tiroirsDe(BIBLIOTHEQUE, reseau)
      .find((x) => x.nom === tiroir)
      ?.entrees.map(nom) ?? [];

  it('chaque symbole est dans un tiroir, et un seul', () => {
    const tout = tiroirsDe(BIBLIOTHEQUE).flatMap((x) => x.entrees.map((e) => e.cle));
    expect([...tout].sort()).toEqual(BIBLIOTHEQUE.map((e) => e.cle).sort());
    for (const x of tiroirsDe(BIBLIOTHEQUE)) expect(x.entrees.length, x.nom).toBeLessThan(25);
  });

  it('tous les disjoncteurs ensemble, tous les différentiels ensemble ; le réseau trie dedans', () => {
    for (const n of dans('Disjoncteurs')) expect(n).toMatch(/^Disjoncteur (mono|\d pôle|de puissance|moteur)/);
    expect(dans('Disjoncteurs')).toHaveLength(8);
    for (const n of dans('Différentiels')) expect(n).toMatch(/[Dd]ifférentiel/);
    expect(dans('Différentiels', 'mono').slice(0, 2)).toEqual([
      'Interrupteur différentiel mono (phase + neutre)',
      'Interrupteur différentiel 2 pôles (deux phases)',
    ]);
    expect(dans('Disjoncteurs', 'tri')).toEqual(['Disjoncteur 3 pôles', 'Disjoncteur de puissance 3 pôles', 'Disjoncteur moteur 3 pôles']);
    expect(dans('Disjoncteurs', 'tetra')).toEqual(['Disjoncteur 4 pôles (3 phases + neutre)', 'Disjoncteur de puissance 4 pôles']);
    expect(dans('Prises', 'tetra')).toEqual(['Prise 3P+N+T']);
  });

  it('le réseau dit vrai : les bornes sont celles qu’on attend', () => {
    for (const e of BIBLIOTHEQUE.filter((x) => x.tiroir !== 'Mesure' && x.reseaux.length === 1)) {
      // Une arrivée est à droite, un onduleur prend du continu en haut : on lit le côté qui a le plus de bornes.
      const cote = (c: string) => bornesDe(el(nom(e))).filter((x) => x.cote === c);
      const b = ['haut', 'bas', 'droite', 'gauche'].map(cote).reduce((x, y) => (y.length > x.length ? y : x));
      const phases = b.filter((x) => x.nom !== 'N' && x.nom !== 'PE').length;
      const neutre = b.some((x) => x.nom.endsWith('N')) || e.p?.neutre === true; // contacteur : 7-8, pas N-N
      // Les fils d'une arrivée portent leur nom dans le dessin, pas sur la borne.
      if (b.every((x) => !x.nom)) continue;
      if (e.reseaux[0] === 'mono')
        expect(phases, nom(e)).toBeLessThanOrEqual(4); // inverseur : deux sources
      else expect(phases, nom(e)).toBeGreaterThanOrEqual(3);
      if (e.reseaux[0] === 'tri') expect(neutre, nom(e)).toBe(false);
      if (e.reseaux[0] === 'tetra') expect(neutre, nom(e)).toBe(true);
    }
  });
});

describe('bibliothèque', () => {
  it('tous les symboles y sont, chaque entrée une seule fois', () => {
    expect(new Set(BIBLIOTHEQUE.map((e) => e.type))).toEqual(new Set(SYMBOLES.filter((s) => !s.cache).map((s) => s.type)));
    for (const de of [(e: (typeof BIBLIOTHEQUE)[number]) => e.cle, nom])
      expect(new Set(BIBLIOTHEQUE.map(de)).size).toBe(BIBLIOTHEQUE.length);
  });

  it.each(BIBLIOTHEQUE.map((e) => [nom(e), e] as const))('%s : ses réglages existent, avec une valeur permise', (_nom, e) => {
    const s = symboleLibre(e.type)!;
    for (const [cle, v] of Object.entries(e.p ?? {})) {
      const champ = s.champs.find((c) => c.cle === cle);
      expect(champ, cle).toBeDefined();
      if (champ!.choix) expect(champ!.choix.map((c) => c.valeur)).toContain(v);
      expect(typeof v).toBe(typeof (s.defauts[cle] ?? v));
    }
    // Le verrouillage mécanique n'est pas électrique : il n'a pas de borne.
    expect(bornesDe(el(nom(e))).length > 0).toBe(e.type !== 'verrouillage');
  });

  it('le mono : une phase et le neutre', () => {
    for (const base of ['Disjoncteur', 'Interrupteur différentiel', 'Disjoncteur différentiel', 'Interrupteur-sectionneur', 'Sectionneur'])
      expect(bornesDe(el(`${base} mono (phase + neutre)`)).map((b) => b.nom)).toEqual(['1', '2', 'N', 'N']);
    expect(bornesDe(el('Disjoncteur 1 pôle')).map((b) => b.nom)).toEqual(['1', '2']);
    expect(bornesDe(el('Tableau mono (TD)')).map((b) => b.nom)).toEqual(['L', 'N', 'PE']);
    expect(proprietesDe(el('Cuisinière')).titre).toBe('Cuisinière');
  });

  it('un nom long tient dans son bloc', () => {
    for (const s of ['Four', 'Lave-vaisselle', 'Pompe à chaleur air eau du rez-de-chaussée', 'Donaudampfschifffahrtsgesellschaft'])
      for (const t of titreDans(s, 15, 15)) {
        expect(t.y).toBeGreaterThan(0);
        expect(t.y).toBeLessThan(11);
        if (t.taille! > 1.2) expect(t.t.length * t.taille! * 0.56).toBeLessThanOrEqual(14.5);
      }
  });
});
