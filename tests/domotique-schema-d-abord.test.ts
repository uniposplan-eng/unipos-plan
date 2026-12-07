// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
import { describe, expect, it } from 'vitest';
import { creerNoeud, nouveauDocument } from '../src/modele/document';
import { trouver } from '../src/modele/arbre';
import type { Noeud } from '../src/modele/types';
import { construireDomotique, LIGNES_DOMOTIQUE, rangerLignesDomotique, sortiesDuCircuit } from '../src/plan/domotique-plan';
import { domotiqueDuSchema } from '../src/plan/raccorder';
import { lettresEnDouble, lireLettreCircuit, numeroter } from '../src/modele/numerotation';
import { lettresDomotique, RANGER_DOMOTIQUE, RELAIS_DOMOTIQUE } from '../src/plan/domotique-plan';

describe('domotique créée dans le schéma d’abord', () => {
  it('chaque disjoncteur de lampes porte ses sorties de la carte de 12', () => {
    expect(sortiesDuCircuit(1, 1)).toBe('Sorties 1 à 12');
    expect([1, 2].map((k) => sortiesDuCircuit(k, 2))).toEqual(['Sorties 1 à 6', 'Sorties 7 à 12']);
    expect([1, 2, 3].map((k) => sortiesDuCircuit(k, 3))).toEqual(['Sorties 1 à 4', 'Sorties 5 à 8', 'Sorties 9 à 12']);
    const d = nouveauDocument({ differentiels30: 1 });
    const c = construireDomotique({
      ...d,
      plan: { ...d.plan, domotique: { alimentation: 'separe', boutons: 'sans-fil', circuitsLampes: 2 } },
    })!;
    const modules: Noeud[] = [];
    const voir = (n: Noeud) => (n.type === 'module' ? modules.push(n) : n.enfants.forEach(voir));
    c.circuits.filter((x) => x.role === 'lampes').forEach((x) => voir(trouver(c.doc.schema, x.id)!.noeud));
    expect(modules.map((m) => m.proprietes.commande)).toEqual(['Sorties 1 à 6', 'Sorties 7 à 12']);
    expect(modules.every((m) => m.proprietes[LIGNES_DOMOTIQUE] === true)).toBe(true);
    // Sans fil : pas de bus, les commandes iront sur les lignes des modules des lampes.
    const ex = domotiqueDuSchema(c.doc.schema);
    expect(ex.sorties.length).toBe(2);
    expect(ex.bus.length).toBe(0);
  });

  it('une commande reliée rejoint la ligne de sa lampe, sur le disjoncteur de la lampe', () => {
    const lampe1 = creerNoeud('point-lumineux', { adresse: 'X1' });
    const lampe2 = creerNoeud('point-lumineux', { adresse: 'X2' });
    const commande = creerNoeud('unite-commande', { commandes: ['sans-fil'], base: 'aucune', adresse: 'X2' });
    const m1 = creerNoeud('module', { [LIGNES_DOMOTIQUE]: true }, [lampe1, commande]);
    const m2 = creerNoeud('module', { [LIGNES_DOMOTIQUE]: true }, [lampe2]);
    const autre = creerNoeud('module', {}, [creerNoeud('point-lumineux')]);
    const racine = creerNoeud('origine', {}, [m1, m2, autre]);
    const r = rangerLignesDomotique(racine);
    const n1 = trouver(r, m1.id)!.noeud;
    const n2 = trouver(r, m2.id)!.noeud;
    expect(n1.enfants.map((e) => e.id)).toEqual([lampe1.id]);
    // Commande → relais → lampe, sur le module de la lampe.
    expect(n2.enfants.map((e) => e.type)).toEqual(['unite-commande']);
    expect(n2.enfants[0]!.enfants.map((e) => e.type)).toEqual(['relais']);
    expect(n2.enfants[0]!.enfants[0]!.enfants.map((e) => e.id)).toEqual([lampe2.id]);
    // Un module fait à la main n'est jamais rangé.
    expect(trouver(r, autre.id)!.noeud).toBe(autre);
    // Ranger deux fois ne change rien de plus.
    const r2 = rangerLignesDomotique(r);
    expect(trouver(r2, m2.id)!.noeud.enfants[0]!.enfants[0]!.enfants.map((e) => e.id)).toEqual([lampe2.id]);
  });

  it('les lettres des circuits créés se choisissent (installation existante, 23/11/2026)', () => {
    const d = nouveauDocument({ differentiels30: 1 });
    const p = { alimentation: 'separe', boutons: 'bus-apart', circuitsLampes: 2 } as const;
    const auto = lettresDomotique({ ...d, plan: { ...d.plan, domotique: p } }).map((l) => l.lettre);
    expect(new Set(auto).size).toBe(auto.length);
    const voulues = auto.map((_, i) => (i === 1 ? 'G' : i === 2 ? 'F' : undefined));
    const c = construireDomotique({ ...d, plan: { ...d.plan, domotique: { ...p, lettres: voulues } } })!;
    const r = numeroter(c.doc.schema);
    const lettres = c.circuits.map((x) => r.get(x.id)?.circuit);
    expect(lettres[1]).toBe('G');
    expect(lettres[2]).toBe('F');
    expect(lettres[0]).toBe(auto[0]);
    expect(lettresEnDouble(c.doc.schema)).toEqual([]);
    const deux = construireDomotique({ ...d, plan: { ...d.plan, domotique: { ...p, lettres: ['G', 'G'] } } })!;
    expect(lettresEnDouble(deux.doc.schema)).toEqual(['G']);
    expect(lireLettreCircuit(' g1 ')).toBe('G');
    expect(lireLettreCircuit('abc')).toBe('AB');
  });

  it('les lignes suivent l’ordre des liaisons, pas l’ordre de pose (23/11/2026)', () => {
    // Avec un bus : 3 lampes posées, la 3e reliée la première (X1), la 1re ensuite (X2).
    const l1 = creerNoeud('point-lumineux', { adresse: 'X2' });
    const l2 = creerNoeud('point-lumineux');
    const l3 = creerNoeud('point-lumineux', { adresse: 'X1' });
    const b1 = creerNoeud('bouton-poussoir');
    const b2 = creerNoeud('bouton-poussoir', { adresse: 'X2' });
    const b3 = creerNoeud('bouton-poussoir', { adresse: 'X1' });
    const bus = creerNoeud('cable', { typeCable: 'TGGF', [RANGER_DOMOTIQUE]: true }, [b1, b2, b3]);
    const m = creerNoeud('module', { [RANGER_DOMOTIQUE]: true }, [l1, l2, l3, bus]);
    const r = rangerLignesDomotique(creerNoeud('origine', {}, [m]));
    const mod = trouver(r, m.id)!.noeud;
    expect(mod.enfants.map((e) => e.id)).toEqual([l3.id, l1.id, l2.id, bus.id]);
    expect(trouver(r, bus.id)!.noeud.enfants.map((e) => e.id)).toEqual([b3.id, b2.id, b1.id]);
    // En lignes (sans fil) : la ligne du bouton relié le premier vient en premier.
    const c1 = creerNoeud('unite-commande', { commandes: ['sans-fil'], base: 'aucune', adresse: 'X2' });
    const c2 = creerNoeud('unite-commande', { commandes: ['sans-fil'], base: 'aucune', adresse: 'X1' });
    const la = creerNoeud('point-lumineux', { adresse: 'X2' });
    const lb = creerNoeud('point-lumineux', { adresse: 'X1' });
    const ml = creerNoeud('module', { [LIGNES_DOMOTIQUE]: true }, [la, lb, c1, c2]);
    const rl = trouver(rangerLignesDomotique(creerNoeud('origine', {}, [ml])), ml.id)!.noeud;
    expect(rl.enfants.map((e) => e.id)).toEqual([c2.id, c1.id]);
  });

  it('avec télérupteur : sortie du module → télérupteur → lampe (23/11/2026)', () => {
    const d = nouveauDocument({ differentiels30: 1 });
    // Avec un bus : chaque lampe par un télérupteur, les lampes d'une même adresse ensemble.
    const la = creerNoeud('point-lumineux', { adresse: 'X1' });
    const lb = creerNoeud('point-lumineux', { adresse: 'X1' });
    const lc = creerNoeud('point-lumineux');
    const m = creerNoeud('module', { [RANGER_DOMOTIQUE]: true, [RELAIS_DOMOTIQUE]: 'telerupteur' }, [lc, la, lb]);
    const r = trouver(rangerLignesDomotique(creerNoeud('origine', {}, [m])), m.id)!.noeud;
    expect(r.enfants.map((e) => [e.type, e.proprietes.type, e.enfants.length])).toEqual([
      ['relais', 'telerupteur', 2],
      ['relais', 'telerupteur', 1],
    ]);
    // Sans fil, en lignes : télérupteur au lieu du relais, et la création marque le module.
    const c = construireDomotique({
      ...d,
      plan: { ...d.plan, domotique: { alimentation: 'separe', boutons: 'sans-fil', circuitsLampes: 1, telerupteur: true } },
    })!;
    const modules: Noeud[] = [];
    const voir = (n: Noeud) => (n.type === 'module' ? modules.push(n) : n.enfants.forEach(voir));
    c.circuits.forEach((x) => voir(trouver(c.doc.schema, x.id)!.noeud));
    expect(modules.some((x) => x.proprietes[RELAIS_DOMOTIQUE] === 'telerupteur')).toBe(true);
    const lampe = creerNoeud('point-lumineux', { adresse: 'X1' });
    const cmd = creerNoeud('unite-commande', { commandes: ['sans-fil'], base: 'aucune', adresse: 'X1' });
    const ml = creerNoeud('module', { [LIGNES_DOMOTIQUE]: true, [RELAIS_DOMOTIQUE]: 'telerupteur' }, [lampe, cmd]);
    const rl = trouver(rangerLignesDomotique(creerNoeud('origine', {}, [ml])), ml.id)!.noeud;
    expect(rl.enfants[0]!.enfants[0]!.proprietes.type).toBe('telerupteur');
  });
});

describe('deux circuits avec la même lettre', () => {
  it('chacun reste dans la liste des circuits (bandes, fenêtre flottante)', async () => {
    const { circuitsExistants } = await import('../src/plan/raccorder');
    const d = nouveauDocument({ differentiels30: 1 });
    const p = { alimentation: 'separe', boutons: 'sans-fil', circuitsLampes: 2, lettres: [undefined, 'G', 'G'] } as const;
    const c = construireDomotique({ ...d, plan: { ...d.plan, domotique: { ...p, lettres: [...p.lettres] } } })!;
    const g = circuitsExistants(c.doc.schema).filter((x) => x.lettre === 'G');
    expect(g.map((x) => x.protectionId)).toEqual([c.circuits[1]!.id, c.circuits[2]!.id]);
    expect(domotiqueDuSchema(c.doc.schema).sorties.length).toBe(2);
  });
});
