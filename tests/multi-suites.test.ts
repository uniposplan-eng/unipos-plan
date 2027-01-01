// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Multifilaire libre : suivre un fil d'une feuille à l'autre (« vers 4.0 », « depuis 2.9 »), et les barres derrière
// chaque différentiel (« si tu pars d'un coffret avec toutes les L1, L2, L3, neutre, il n'y a pas de suivi »).

import { describe, expect, it } from 'vitest';
import { nouveauDocument } from '../src/modele/document';
import { lireTexte, versTexte } from '../src/modele/fichier';
import type { FeuilleLibre, MultiLibre } from '../src/modele/types';
import { continuerAilleurs, peutContinuer } from '../src/multi/ailleurs';
import { controler } from '../src/multi/controles';
import { feuillesDuMontage, MONTAGES } from '../src/multi/montages';
import { liensDe } from '../src/multi/rendu';
import { repereDe } from '../src/multi/reperes';
import { bornesDe, cleBorne, reseauDe } from '../src/multi/reseau';
import { barresPrises, famillesDeBarres, nomDuFil, prendreSur, prisesPossibles, titresCites } from '../src/multi/suites';
import { banc } from './multi-banc';

const dossier = (...cles: string[]): MultiLibre =>
  cles.reduce<MultiLibre>(
    (m, cle) => ({
      feuilles: [
        ...m.feuilles,
        ...feuillesDuMontage(
          m,
          MONTAGES.find((x) => x.cle === cle)!,
        ),
      ],
    }),
    { feuilles: [] },
  );
/** Ce qui est écrit à côté de ce fil, sur cette feuille. */
const ecrit = (m: MultiLibre, i: number, nom: string): string[] =>
  m.feuilles[i]!.elements.filter((e) => nomDuFil(e) === nom).flatMap((e) =>
    liensDe(m, e).map((l) => l.svg.replace(/<path[^>]*>/g, '').replace(/<[^>]+>/g, '')),
  );
const place = (texte: string) => /(\d+)\.(\d)/.exec(texte)!.slice(1).map(Number);

describe('suivre un fil entre les feuilles', () => {
  it('du compteur au dernier circuit : chaque barre dit d’où elle vient et où elle va', () => {
    const m = dossier('depart-compteur', 'simple', 'va-et-vient');
    expect(ecrit(m, 0, 'L1')).toEqual(['vers 2.0']);
    expect(ecrit(m, 1, 'L1')).toEqual(['depuis 1.9 (Q1)', 'vers 3.0']);
    expect(ecrit(m, 2, 'N')).toEqual([expect.stringMatching(/^depuis 2\.\d \(Q1\)$/)]);
    // La terre ne passe par aucune protection.
    expect(ecrit(m, 2, 'PE')).toEqual([expect.stringMatching(/^depuis 2\.\d$/)]);
    // Devant le compteur, c'est un autre fil.
    expect(ecrit(m, 0, 'Réseau L1')).toEqual([]);
  });

  it('un texte mène là où il le dit', () => {
    const m = dossier('depart-compteur', 'coffret', 'direct', 'simple');
    for (const f of m.feuilles)
      for (const e of f.elements)
        for (const l of liensDe(m, e)) {
          const [feuille] = place(l.svg.replace(/^.*?>/, ''));
          expect(m.feuilles[feuille! - 1]!.elements.some((x) => x.id === l.vers)).toBe(true);
          expect(l.zone.l).toBeGreaterThan(3);
        }
  });

  it('une feuille déplacée ou effacée : tout se récrit seul, rien n’est enregistré', () => {
    const m = dossier('depart-compteur', 'simple', 'va-et-vient');
    const [a, b, c] = m.feuilles as [FeuilleLibre, FeuilleLibre, FeuilleLibre];
    const autre = { feuilles: [a, c, b] };
    expect(ecrit(autre, 2, 'L1')).toEqual([expect.stringMatching(/^depuis 2\.\d \(Q1\)$/)]);
    const moins = { feuilles: [a, c] };
    expect(ecrit(moins, 0, 'L1')).toEqual(['vers 2.0']);
    expect(ecrit({ feuilles: [b] }, 0, 'L1')).toEqual([]);
    expect(versTexte({ ...nouveauDocument(), multiLibre: m })).not.toMatch(/depuis|vers 2/);
  });

  it('essayer : Q1 ouvert sur la feuille du compteur coupe le circuit de l’autre feuille', () => {
    const b = banc(dossier('depart-compteur', 'direct').feuilles);
    const marche = b.x.elements.find((e) => e.type === 'poussoir-f')!.repere!;
    b.appuyer(marche);
    expect(b.fait('M1')).toBe('avant');
    b.basculer('Q1');
    expect(b.fait('M1')).toBe('');
  });
});

describe('sommaire', () => {
  it('un titre de feuille et son numéro mènent à la feuille ; un autre texte, nulle part', () => {
    const m0 = dossier('simple', 'va-et-vient');
    const texte = (id: string, y: number, t: string) => ({ id, genre: 'texte' as const, x: 10, y, texte: t });
    const s: FeuilleLibre = {
      id: 's',
      titre: 'Sommaire',
      elements: [],
      fils: [],
      notes: [
        texte('n2', 20, '2'),
        texte('t2', 20, m0.feuilles[0]!.titre),
        texte('n3', 25, '3'),
        texte('t3', 25, m0.feuilles[1]!.titre),
        texte('q', 25, 'Q2'),
        texte('soi', 30, 'Sommaire'),
      ],
    };
    const [a, b] = m0.feuilles.map((f) => f.id);
    expect([...titresCites({ feuilles: [s, ...m0.feuilles] }, s)]).toEqual([
      ['t2', a],
      ['n2', a],
      ['t3', b],
      ['n3', b],
    ]);
  });
});

describe('barres derrière chaque différentiel', () => {
  it('coffret : trois familles, chacune derrière le sien ; un deuxième coffret continue les numéros', () => {
    const m = dossier('depart-compteur', 'coffret');
    expect(famillesDeBarres(m).map((x) => `${x.prefixe}:${x.derriere}`)).toEqual([':Q1', '1:Q2', '2:Q3', '3:Q4']);
    const deux = dossier('depart-compteur', 'coffret', 'coffret');
    expect(famillesDeBarres(deux).map((x) => x.prefixe)).toEqual(['', '1', '2', '3', '4', '5', '6']);
    expect(deux.feuilles[2]!.notes[0]!.texte).toMatch(/4L1 et 4N derrière Q5/);
    expect(reseauDe(deux.feuilles).courts.size).toBe(0);
  });

  it('un circuit mono se prend sur la phase et le différentiel choisis, toujours avec le bon neutre', () => {
    const m = dossier('depart-compteur', 'coffret', 'simple');
    const f = m.feuilles[2]!;
    const prises = prisesPossibles(m, f);
    expect(prises.map((p) => p.noms.join(' '))).toEqual(
      ['', '1', '2', '3'].flatMap((p) => ['L1', 'L2', 'L3'].map((x) => `${p}${x} ${p}N`)),
    );
    const neuve = prendreSur(f, { prefixe: '2', phase: 'L3' });
    expect(barresPrises(neuve)).toEqual({ prefixe: '2', noms: ['2L3', '2N'], mono: true });
    const apres = { feuilles: [m.feuilles[0]!, m.feuilles[1]!, neuve] };
    const r = reseauDe(apres.feuilles);
    expect(r.courts.size).toBe(0);
    const q = neuve.elements.find((e) => e.type.startsWith('disjoncteur'))!;
    expect(
      bornesDe(q)
        .map((b) => r.conducteurs.get(r.potentiels.get(cleBorne(q, b.rang))!))
        .filter(Boolean)
        .sort(),
    ).toContain('L3');
    expect(ecrit(apres, 2, '2L3')[0]).toMatch(/^depuis 2\.\d \(Q3\)$/);
    expect(relu(apres)).toEqual(apres.feuilles);
    // Ce différentiel ouvert coupe ce circuit ; son voisin, non.
    const b = banc(apres.feuilles);
    const prise = neuve.elements.find((e) => e.type === 'prise')!.repere!;
    expect(b.fait(prise)).not.toBe('');
    b.basculer('Q2');
    expect(b.fait(prise)).not.toBe('');
    b.basculer('Q3');
    expect(b.fait(prise)).toBe('');
  });

  it('un triphasé ne va que sur des barres qui ont ses trois phases', () => {
    const m = dossier('depart-compteur', 'coffret', 'direct');
    expect(prisesPossibles(m, m.feuilles[2]!).map((p) => p.prefixe)).toEqual(['', '1', '2', '3']);
    const mono = dossier('petit-tableau', 'direct');
    expect(prisesPossibles(mono, mono.feuilles[0]!).length).toBeGreaterThan(0);
  });
});

const relu = (m: MultiLibre) => {
  const doc = { ...nouveauDocument(), multiLibre: m };
  return lireTexte(versTexte(doc)).document.multiLibre!.feuilles;
};

describe('continuer sur une autre feuille', () => {
  const seul = (type: string, p: Record<string, string | number | boolean>): MultiLibre => ({
    feuilles: [{ id: 'f', titre: 'Une', elements: [{ id: 'q', type, x: 20, y: 10, repere: 'Q1', p }], fils: [], notes: [] }],
  });

  it('sous un différentiel posé seul : une flèche par fil, et les barres sur la feuille neuve', () => {
    const m = seul('differentiel', { poles: 4, neutre: true });
    const r = continuerAilleurs(m, m.feuilles[0]!, m.feuilles[0]!.elements[0]!);
    if ('refus' in r) throw new Error(r.refus);
    expect(r.m.feuilles).toHaveLength(2);
    expect(r.m.feuilles[1]!.elements.map(nomDuFil)).toEqual(['L1', 'L2', 'L3', 'N']);
    expect(ecrit(r.m, 1, 'L2')[0]).toMatch(/^depuis 1\.\d \(Q1\)$/);
    expect(reseauDe(r.m.feuilles).courts.size).toBe(0);
    // Rien que des lignes et des noms : aucun appareil ajouté.
    expect(new Set(r.m.feuilles.flatMap((f) => f.elements).map((e) => e.type))).toEqual(new Set(['differentiel', 'renvoi', 'potentiel']));
    // Deuxième fois : les bornes sont déjà prises.
    const encore = continuerAilleurs(r.m, r.m.feuilles[0]!, r.m.feuilles[0]!.elements[0]!);
    expect(encore).toEqual({ refus: 'relie' });
  });

  it('dans un dossier qui a déjà ses barres : 1L1 1N, avec la terre', () => {
    const m0 = dossier('depart-compteur', 'depart-compteur');
    const f = { ...m0.feuilles[0]!, id: 'x', elements: [], fils: [], notes: [] };
    const q = { id: 'q', type: 'differentiel', x: 20, y: 10, repere: 'Q9', p: { poles: 2, neutre: true } };
    const m = { feuilles: [m0.feuilles[0]!, { ...f, elements: [q] }] };
    const r = continuerAilleurs(m, m.feuilles[1]!, q);
    if ('refus' in r) throw new Error(r.refus);
    expect(r.m.feuilles[2]!.elements.map(nomDuFil)).toEqual(expect.arrayContaining(['1L1', '1N', 'PE']));
    expect(controler(r.m, (e) => repereDe(r.m, e) || e.type).filter((c) => c.grave)).toEqual([]);
  });

  it('proposé sous une protection ou un compteur, jamais sous un moteur ou un contact', () => {
    const e = (type: string) => ({ id: 'e', type, x: 20, y: 10 });
    for (const x of ['disjoncteur', 'differentiel', 'compteur-energie', 'cabine-ht']) expect(peutContinuer(e(x)), x).toBe(true);
    for (const x of ['moteur-tri', 'contact-f', 'relais-thermique', 'parafoudre', 'potentiel']) expect(peutContinuer(e(x)), x).toBe(false);
  });
});
