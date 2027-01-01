// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa

import { describe, expect, it } from 'vitest';
import { creerNoeud, nouveauDocument } from '../src/modele/document';
import { modifierProprietes, parcourir, trouver } from '../src/modele/arbre';
import { numeroter } from '../src/modele/numerotation';
import {
  assemblage,
  assembler,
  attribuer,
  circuitsExistants,
  differentielsPossibles,
  GROUPES_RACCORDER,
  lignesCircuit,
  NOUVEAU_DIFFERENTIEL,
  NOMBRE_PRISES_MAX,
  poseePrise,
} from '../src/plan/raccorder';
import { placables } from '../src/plan/symboles-plan';
import { estPriseDAppareil } from '../src/modele/elements';
import type { DocumentUnipos, Noeud } from '../src/modele/types';

const DEFAUTS = { calibrePrises: 20, calibreEclairage: 16, typeCable: 'XVB' };
const entree = (id: string) => GROUPES_RACCORDER.flatMap((g) => g.entrees).find((e) => e.id === `raccorder:${id}`)!;
const libre = (id: string) => creerNoeud(entree(id).type, entree(id).proprietes);

function dossier(...libres: Noeud[]): DocumentUnipos {
  const d = nouveauDocument({ differentiels30: 1 });
  return { ...d, plan: { ...d.plan, libres } };
}

describe('partir du plan', () => {
  it('prises : toutes les combinaisons du schéma, de 1 à 10 (22/12/2026)', () => {
    const vues = new Set<string>();
    for (let nombre = 1; nombre <= NOMBRE_PRISES_MAX; nombre++)
      for (const terre of [true, false])
        for (const enfant of [true, false])
          for (const semiEtanche of [true, false]) {
            const p = poseePrise({ nombre, terre, enfant, semiEtanche });
            vues.add(p.id);
            const n = creerNoeud(p.type, p.proprietes);
            const d = attribuer(dossier(n), [n.id], null, DEFAUTS);
            let pose: Noeud | undefined;
            parcourir(d.schema, (x) => {
              if (x.id === n.id) pose = x;
            });
            expect(pose?.proprietes).toMatchObject({ nombre, terre, enfant, semiEtanche });
          }
    expect(vues.size).toBe(80);
    // Celles qui manquaient, aussi toutes prêtes dans la liste.
    for (const [id, nombre] of [
      ['prise-sans-terre', 1],
      ['prise-double-sans-terre', 2],
      ['prise-triple-sans-terre', 3],
      ['prise-quadruple-sans-terre', 4],
    ] as const) {
      const n = libre(id);
      expect([n.proprietes.terre, n.proprietes.enfant, n.proprietes.nombre ?? 1]).toEqual([false, true, nombre]);
    }
  }, 20_000);

  it('onduleur et panneaux posés depuis le plan : ils restent sur le plan une fois attribués (22/12/2026)', () => {
    const o = libre('onduleur');
    const p = libre('panneau-solaire');
    const d = attribuer(dossier(p, o), [p.id, o.id], null, DEFAUTS);
    expect(d.plan.libres).toEqual([]);
    const surLePlan = placables(d.schema, [], numeroter(d.schema)).map((x) => x.noeud.id);
    expect(surLePlan).toContain(o.id);
    expect(surLePlan).toContain(p.id);
    let onduleur: Noeud | undefined;
    parcourir(d.schema, (x) => {
      if (x.id === o.id) onduleur = x;
    });
    // Les panneaux derrière lui, et rien d'inventé entre les deux.
    expect(onduleur!.enfants.map((x) => x.id)).toEqual([p.id]);
    // Attribués en deux fois : pareil.
    const o2 = libre('onduleur');
    const p2 = libre('panneau-solaire');
    const seul = attribuer(dossier(p2, o2), [o2.id], null, DEFAUTS);
    const circuit = circuitsExistants(seul.schema).at(-1)!;
    const complet = attribuer(seul, [p2.id], circuit.protectionId, DEFAUTS);
    expect(trouver(complet.schema, o2.id)!.noeud.enfants.map((x) => x.id)).toEqual([p2.id]);
  });

  it('propose prises, interrupteurs, éclairage et appareils, tous marqués « à raccorder »', () => {
    // « Volets » : le moteur de volet, avec l'interrupteur pour volets (21/11/2026).
    // Tous les autres symboles qui ont leur place dans une pièce, domotique comprise (21/11/2026).
    expect(GROUPES_RACCORDER.map((g) => g.nom)).toEqual([
      'Prises',
      'Interrupteurs',
      'Éclairage',
      'Boutons-poussoirs',
      'Détecteurs',
      'Volets',
      // Tiroirs du 2/12/2026 : les appareils et les sonneries rangés plus finement.
      'Cuisine et électroménager',
      'Chauffage et eau chaude',
      'Autres appareils',
      'Bornes de recharge',
      'Photovoltaïque',
      'Alarme et sirènes',
      'Sonnerie et parlophone',
      'Serrures',
      'Domotique',
    ]);
    expect(GROUPES_RACCORDER.filter((g) => g.appareils).map((g) => g.nom)).toEqual([
      'Cuisine et électroménager',
      'Chauffage et eau chaude',
      'Autres appareils',
    ]);
    for (const g of GROUPES_RACCORDER) {
      expect(g.entrees.length).toBeGreaterThan(g.nom === 'Volets' ? 0 : 1);
      for (const e of g.entrees) expect(e.proprietes.aRaccorder).toBe(true);
    }
  });

  it('nouveau circuit de prises : 20 A, 2,5 mm², sous le 30 mA, dans l’ordre de pose, même identifiant', () => {
    const [p1, p2] = [libre('prise'), libre('prise-double')];
    const d = attribuer(dossier(p1, p2), [p2.id, p1.id], null, DEFAUTS);
    expect(d.plan.libres).toEqual([]);
    const dj = trouver(d.schema, p2.id)!.ancetres.find((n) => n.type === 'disjoncteur')!;
    expect(dj.proprietes.calibre).toBe(20);
    const cable = dj.enfants[0]!;
    expect(cable.proprietes).toMatchObject({ section: 2.5, typeCable: 'XVB' });
    expect(cable.enfants.map((n) => n.id)).toEqual([p2.id, p1.id]);
    expect(cable.enfants[0]!.proprietes.aRaccorder).toBeUndefined();
    const parent = trouver(d.schema, dj.id)!.parent!;
    expect(parent.proprietes.sensibilite).toBe(30);
    expect(numeroter(d.schema).get(p1.id)?.circuit).toBe('A');
  });

  it('nouveau circuit sous le différentiel choisi, ou sous un nouveau 30 mA pareil au dernier', () => {
    const [p1, p2, p3, p4] = [libre('prise'), libre('prise'), libre('prise'), libre('prise')];
    let d = attribuer(dossier(p1, p2, p3, p4), [p1.id], null, DEFAUTS);
    const d30 = trouver(d.schema, p1.id)!.ancetres.find((n) => n.type === 'differentiel' && n.proprietes.sensibilite === 30)!;
    d = { ...d, schema: modifierProprietes(d.schema, d30.id, { poles: 4 }) };
    // Un nouveau 30 mA : mêmes valeurs (4 pôles), juste après le premier.
    d = attribuer(d, [p2.id], null, DEFAUTS, undefined, NOUVEAU_DIFFERENTIEL);
    let liste = differentielsPossibles(d.schema);
    expect(liste.map((x) => [x.repere, x.sensibilite, x.circuits])).toEqual([
      ['D1', 300, []],
      ['D2', 30, ['A']],
      ['D3', 30, ['B']],
    ]);
    const d3 = trouver(d.schema, liste[2]!.id)!;
    expect(d3.noeud.proprietes.poles).toBe(4);
    expect(d3.parent!.id).toBe(liste[0]!.id);
    // Sans choix : le dernier 30 mA (D3) ; avec un choix : celui-là (D2), et les lettres suivent le schéma.
    d = attribuer(d, [p3.id], null, DEFAUTS);
    d = attribuer(d, [p4.id], null, DEFAUTS, undefined, liste[1]!.id);
    liste = differentielsPossibles(d.schema);
    expect(liste.map((x) => x.circuits)).toEqual([[], ['A', 'B'], ['C', 'D']]);
    expect(numeroter(d.schema).get(p4.id)?.circuit).toBe('B');
    expect(numeroter(d.schema).get(p2.id)?.circuit).toBe('C');
  });

  it('éclairage : 16 A, 1,5 mm², lampes derrière les interrupteurs en chaîne', () => {
    const [v1, v2, l1, l2] = [libre('va-et-vient'), libre('va-et-vient'), libre('point-lumineux'), libre('applique')];
    const d = attribuer(dossier(v1, v2, l1, l2), [l1.id, v1.id, l2.id, v2.id], null, DEFAUTS);
    const dj = trouver(d.schema, v1.id)!.ancetres.find((n) => n.type === 'disjoncteur')!;
    expect(dj.proprietes.calibre).toBe(16);
    const premier = dj.enfants[0]!.enfants[0]!;
    expect(premier.id).toBe(v1.id);
    expect(premier.enfants[0]!.id).toBe(v2.id);
    expect(premier.enfants[0]!.enfants.map((n) => n.id)).toEqual([l1.id, l2.id]);
  });

  it('circuit existant : ajouté derrière son câble', () => {
    const p1 = libre('prise');
    const d1 = attribuer(dossier(p1), [p1.id], null, DEFAUTS);
    const [c] = circuitsExistants(d1.schema);
    expect(c?.lettre).toBe('A');
    const p2 = libre('lave-linge');
    const d2 = attribuer({ ...d1, plan: { ...d1.plan, libres: [p2] } }, [p2.id], c!.protectionId, DEFAUTS);
    expect(circuitsExistants(d2.schema)).toHaveLength(1);
    expect(trouver(d2.schema, p2.id)!.parent!.enfants.map((n) => n.id)).toEqual([p1.id, p2.id]);
    let disjoncteurs = 0;
    parcourir(d2.schema, (n) => void (n.type === 'disjoncteur' && disjoncteurs++));
    expect(disjoncteurs).toBe(1);
  });

  it('réattribuer : un symbole déjà raccordé quitte son circuit pour un autre, la suite reste en place', () => {
    const [p1, p2, p3] = [libre('prise'), libre('prise'), libre('prise')];
    const l1 = libre('point-lumineux');
    let d = attribuer(dossier(p1, p2, p3, l1), [p1.id, p2.id, p3.id], null, DEFAUTS);
    d = attribuer(d, [l1.id], null, DEFAUTS);
    const [a, b] = circuitsExistants(d.schema);
    expect([a?.lettre, b?.lettre]).toEqual(['A', 'B']);
    // La 2e prise passe du circuit A au circuit B ; les deux autres restent dans A.
    const d2 = attribuer(d, [p2.id], b!.protectionId, DEFAUTS);
    const r = numeroter(d2.schema);
    expect([p1.id, p2.id, p3.id, l1.id].map((id) => r.get(id)?.circuit)).toEqual(['A', 'B', 'A', 'B']);
    let n = 0;
    parcourir(d2.schema, (x) => void (x.id === p2.id && n++));
    expect(n).toBe(1);
    // Vers un nouveau circuit : nouveau disjoncteur.
    const d3 = attribuer(d2, [p3.id], null, DEFAUTS);
    expect(numeroter(d3.schema).get(p3.id)?.circuit).toBe('C');
    // Déjà dans ce circuit : rien ne change.
    expect(attribuer(d3, [p1.id], a!.protectionId, DEFAUTS)).toBe(d3);
  });

  it('réattribuer un interrupteur : il emporte les points lumineux qu’il commande', () => {
    const [v, l, p] = [libre('interrupteur'), libre('point-lumineux'), libre('prise')];
    let d = attribuer(dossier(v, l, p), [v.id, l.id], null, DEFAUTS);
    d = attribuer(d, [p.id], null, DEFAUTS);
    const b = circuitsExistants(d.schema)[1]!;
    const d2 = attribuer(d, [v.id], b.protectionId, DEFAUTS);
    const r = numeroter(d2.schema);
    expect([r.get(v.id)?.circuit, r.get(l.id)?.circuit]).toEqual(['B', 'B']);
    expect(trouver(d2.schema, l.id)!.parent!.id).toBe(v.id);
  });

  it('3 directions choisies ensemble, dans n’importe quel ordre : va-et-vient → permutateur → va-et-vient → lampe', () => {
    const [l, v1, p, v2] = [libre('point-lumineux'), libre('va-et-vient'), libre('permutateur'), libre('va-et-vient')];
    const d = attribuer(dossier(l, v1, p, v2), [l.id, p.id, v1.id, v2.id], null, DEFAUTS);
    const tete = trouver(d.schema, v1.id)!.noeud;
    expect(tete.enfants[0]!.id).toBe(p.id);
    expect(tete.enfants[0]!.enfants[0]!.id).toBe(v2.id);
    expect(tete.enfants[0]!.enfants[0]!.enfants.map((n) => n.id)).toEqual([l.id]);
  });

  it('un 2e va-et-vient attribué plus tard au même circuit rejoint le 1er, puis un permutateur se glisse entre les deux', () => {
    const [v1, l, v2, p] = [libre('va-et-vient'), libre('point-lumineux'), libre('va-et-vient'), libre('permutateur')];
    let d = attribuer(dossier(v1, l, v2, p), [v1.id, l.id], null, DEFAUTS);
    const a = circuitsExistants(d.schema)[0]!;
    d = attribuer(d, [v2.id], a.protectionId, DEFAUTS);
    let tete = trouver(d.schema, v1.id)!.noeud;
    expect(tete.enfants.map((n) => n.id)).toEqual([v2.id]);
    expect(tete.enfants[0]!.enfants.map((n) => n.id)).toEqual([l.id]);
    d = attribuer(d, [p.id], a.protectionId, DEFAUTS);
    tete = trouver(d.schema, v1.id)!.noeud;
    expect(tete.enfants.map((n) => n.id)).toEqual([p.id]);
    expect(tete.enfants[0]!.enfants[0]!.id).toBe(v2.id);
    expect(tete.enfants[0]!.enfants[0]!.enfants.map((n) => n.id)).toEqual([l.id]);
    // Chaîne complète : un 3e va-et-vient part sur sa propre ligne.
    const v3 = libre('va-et-vient');
    d = attribuer({ ...d, plan: { ...d.plan, libres: [v3] } }, [v3.id], a.protectionId, DEFAUTS);
    expect(trouver(d.schema, v3.id)!.parent!.type).toBe('cable');
  });

  it('un va-et-vient déjà sur sa propre ligne du circuit (B3) rejoint la chaîne restée seule (B1) en rechoisissant ce circuit', () => {
    const [v1, l, p, v2] = [libre('va-et-vient'), libre('point-lumineux'), libre('prise'), libre('va-et-vient')];
    let d = attribuer(dossier(v1, l, p, v2), [v1.id, l.id], null, DEFAUTS);
    const a = circuitsExistants(d.schema)[0]!;
    d = attribuer(d, [p.id], a.protectionId, DEFAUTS);
    // Ancien état : le 2e va-et-vient sur une 3e ligne du circuit.
    const cable = trouver(d.schema, a.protectionId)!.noeud.enfants.find((e) => e.type === 'cable')!;
    const { aRaccorder: _, ...proprietes } = v2.proprietes;
    cable.enfants.push({ ...v2, proprietes });
    expect(numeroter(d.schema).get(v2.id)?.numero).toBe(3);
    const d2 = attribuer(d, [v2.id], a.protectionId, DEFAUTS);
    const r = numeroter(d2.schema);
    expect([r.get(v1.id)?.numero, r.get(v2.id)?.numero, r.get(l.id)?.numero]).toEqual([1, 1, 1]);
    expect(trouver(d2.schema, v2.id)!.parent!.id).toBe(v1.id);
    expect(trouver(d2.schema, l.id)!.parent!.id).toBe(v2.id);
  });

  it('deux va-et-vient intervertis entre A et B : chacun renvoyé sur la bonne ligne choisie, les lampes ne bougent pas', () => {
    const [a1, b2, la, b1, a2, lb] = [
      libre('va-et-vient'),
      libre('va-et-vient'),
      libre('point-lumineux'),
      libre('va-et-vient'),
      libre('va-et-vient'),
      libre('point-lumineux'),
    ];
    let d = attribuer(dossier(a1, b2, la, b1, a2, lb), [a1.id, b2.id, la.id], null, DEFAUTS);
    d = attribuer(d, [b1.id, a2.id, lb.id], null, DEFAUTS);
    const [A, B] = circuitsExistants(d.schema);
    expect(lignesCircuit(d.schema, B!.protectionId).map((n) => n.id)).toEqual([b1.id]);
    d = attribuer(d, [b2.id], B!.protectionId, DEFAUTS, b1.id);
    d = attribuer(d, [a2.id], A!.protectionId, DEFAUTS, a1.id);
    const r = numeroter(d.schema);
    expect([a1, a2, la].map((n) => r.get(n.id)?.circuit + String(r.get(n.id)?.numero))).toEqual(['A1', 'A1', 'A1']);
    expect([b1, b2, lb].map((n) => r.get(n.id)?.circuit + String(r.get(n.id)?.numero))).toEqual(['B1', 'B1', 'B1']);
    expect(trouver(d.schema, la.id)!.parent!.id).toBe(a2.id);
    expect(trouver(d.schema, lb.id)!.parent!.id).toBe(b2.id);
  });

  it('« nouvelle ligne » : le symbole part sur une ligne à part, même dans son circuit', () => {
    const [v1, v2, l] = [libre('va-et-vient'), libre('va-et-vient'), libre('point-lumineux')];
    let d = attribuer(dossier(v1, v2, l), [v1.id, v2.id, l.id], null, DEFAUTS);
    const a = circuitsExistants(d.schema)[0]!;
    d = attribuer(d, [v2.id], a.protectionId, DEFAUTS, 'nouvelle');
    const r = numeroter(d.schema);
    expect([r.get(v1.id)?.numero, r.get(l.id)?.numero, r.get(v2.id)?.numero]).toEqual([1, 1, 2]);
  });
});

describe('assembler une prise et un appareil (un seul point)', () => {
  // Les deux symboles posés sur la page du plan.
  const poses = (d: DocumentUnipos, ...ids: string[]): DocumentUnipos => {
    const page = d.plan.pages[0]!;
    const symboles = ids.map((noeudId, i) => ({ ...page.symboles[0], id: `s${i}`, noeudId, x: i * 500, y: 0, rotation: 0 }) as never);
    return { ...d, plan: { ...d.plan, pages: [{ ...page, symboles }, ...d.plan.pages.slice(1)] } };
  };

  it('deux « à raccorder » : le four se branche sur la prise, puis le circuit ne compte qu’un point A1', () => {
    const [p, f] = [libre('prise'), libre('four')];
    const d = assembler(poses(dossier(p, f), p.id, f.id), [f.id, p.id]);
    expect(d.plan.libres.map((n) => n.id)).toEqual([p.id]);
    expect(d.plan.libres[0]!.enfants.map((n) => n.id)).toEqual([f.id]);
    expect(d.plan.libres[0]!.enfants[0]!.proprietes.aRaccorder).toBeUndefined();
    expect(d.plan.pages[0]!.symboles.map((s) => s.noeudId)).toEqual([p.id]);
    const a = attribuer(d, [p.id], null, DEFAUTS);
    const prise = trouver(a.schema, p.id)!.noeud;
    expect(estPriseDAppareil(prise)).toBe(true);
    const r = numeroter(a.schema);
    expect([r.get(p.id), r.get(f.id)].map((x) => `${x?.circuit}${x?.numero}`)).toEqual(['A1', 'A1']);
  });

  it('déjà dans le schéma en A1 et A2 : l’appareil passe derrière la prise, A1 seul', () => {
    const [p, f] = [libre('prise'), libre('four')];
    const a = attribuer(poses(dossier(p, f), p.id, f.id), [p.id, f.id], null, DEFAUTS);
    expect(numeroter(a.schema).get(f.id)?.numero).toBe(2);
    const d = assembler(a, [p.id, f.id]);
    const r = numeroter(d.schema);
    expect([r.get(p.id), r.get(f.id)].map((x) => `${x?.circuit}${x?.numero}`)).toEqual(['A1', 'A1']);
    expect(estPriseDAppareil(trouver(d.schema, p.id)!.noeud)).toBe(true);
    expect(d.plan.pages[0]!.symboles.map((s) => s.noeudId)).toEqual([p.id]);
  });

  it('prise dans le schéma, appareil encore à raccorder : il entre dans le schéma derrière elle', () => {
    const [p, f] = [libre('prise'), libre('lave-linge')];
    const a = attribuer(dossier(p, f), [p.id], null, DEFAUTS);
    const d = assembler(poses(a, p.id, f.id), [p.id, f.id]);
    expect(d.plan.libres).toEqual([]);
    expect(trouver(d.schema, p.id)!.noeud.enfants.map((n) => n.id)).toEqual([f.id]);
  });

  it('refusé : deux prises, une lampe, ou une prise qui a déjà quelque chose derrière elle', () => {
    const [p1, p2, l, f] = [libre('prise'), libre('prise'), libre('point-lumineux'), libre('four')];
    expect(assemblage(dossier(p1, p2), [p1.id, p2.id])).toBeNull();
    expect(assemblage(dossier(p1, l), [p1.id, l.id])).toBeNull();
    expect(assemblage(dossier(p1, f), [p1.id, f.id])).toEqual({ prise: p1.id, appareil: f.id });
    const pleine = { ...p1, enfants: [libre('four')] };
    expect(assemblage(dossier(pleine, f), [p1.id, f.id])).toBeNull();
  });
});
