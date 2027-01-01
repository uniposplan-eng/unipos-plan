// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Relecture du plan de position avant publication (24/12/2026) : commandes « Relier » attribuées à un
// circuit, suppression, annuler, pièces mesurées, hachures DXF.

import { describe, expect, it } from 'vitest';
import { creerNoeud, nouveauDocument } from '../src/modele/document';
import { parcourir, remplacer, trouver } from '../src/modele/arbre';
import { numeroter } from '../src/modele/numerotation';
import type { ElementPlan, PagePlan, Point, SymbolePlace } from '../src/modele/plan';
import type { DocumentUnipos, Noeud } from '../src/modele/types';
import { annuler, lireEtat, modifierDocument, ouvrirDocument, retablir } from '../src/editeur/etat';
import { assembler, attribuer as attribuerPlan, circuitsExistants, GROUPES_RACCORDER } from '../src/plan/raccorder';
import { relierCommande } from '../src/plan/relier-commande';
import {
  changerPage,
  commencerRelation,
  finirRelation,
  noeudsSchemaChoisis,
  portesCommeModele,
  relierEnsemble,
  selectionnerPlan,
  supprimerSelectionPlan,
  toucherPendantRelation,
} from '../src/plan/etat-plan';
import { lireMesure, mesurePiece } from '../src/plan/pieces';
import { lireDxf } from '../src/plan/dxf';
import { adressesDe } from '../src/schema/disposition';

const DEFAUTS = { calibrePrises: 20, calibreEclairage: 16, typeCable: 'XVB' };
const N = (type: string, p: Record<string, unknown> = {}, enfants: Noeud[] = []) => creerNoeud(type, p, enfants);
const pose = (type: string, p: Record<string, unknown> = {}) => N(type, { ...p, aRaccorder: true });
const inter = (type?: string) => pose('interrupteur', type ? { type } : {});
const lampe = () => pose('point-lumineux');
/** Symbole du tiroir « À raccorder ». */
const entree = (id: string) => {
  const e = GROUPES_RACCORDER.flatMap((g) => g.entrees).find((x) => x.id === `raccorder:${id}`)!;
  return N(e.type, e.proprietes);
};
const place = (n: Noeud, i: number): SymbolePlace => ({
  id: `s-${n.id}`,
  noeudId: n.id,
  position: { x: 1000 * i, y: 1000 },
  rotation: 0,
  texte: 'auto',
  miroirH: false,
  miroirV: false,
  couleur: '',
  verrouille: false,
});
function dossier(libres: Noeud[]): DocumentUnipos {
  const d = nouveauDocument({ differentiels30: 1 });
  return { ...d, plan: { pages: [{ ...d.plan.pages[0]!, symboles: libres.map(place) }], libres } };
}
const repere = (d: DocumentUnipos, n: Noeud) => {
  const r = numeroter(d.schema).get(n.id);
  return `${r?.circuit}${r?.numero}`;
};
/** Attribue, en vérifiant que rien n'est perdu ni rangé en double. */
const attribuer: typeof attribuerPlan = (d, ids, ...suite) => {
  const a = attribuerPlan(d, ids, ...suite);
  const vus: string[] = [];
  parcourir(a.schema, (n) => vus.push(n.id));
  expect(new Set(vus).size).toBe(vus.length);
  const restent = a.plan.libres.map((n) => n.id);
  for (const id of ids) expect(vus.includes(id) !== restent.includes(id)).toBe(true);
  return a;
};
/** `n` est-il derrière `devant` dans le schéma ? */
const derriere = (d: DocumentUnipos, n: Noeud, devant: { id: string }) =>
  !!trouver(d.schema, n.id)?.ancetres.some((a) => a.id === devant.id);
const circuitDe = (d: DocumentUnipos, n: Noeud) =>
  circuitsExistants(d.schema).find((c) => derriere(d, n, { id: c.protectionId }))!.protectionId;

describe('commande reliée à la main (« Relier »), puis attribuée à un circuit', () => {
  for (const type of ['bouton-poussoir', 'detecteur-mouvement'])
    it(`${type} relié à une lampe, disjoncteur avec alimentation du bus et module domotique  : chacun de son côté, même adresse`, () => {
      const bus = N('module', { nom: 'Alimentation', sorties: ['Bus'], symboleEntree: 'AC', symboleSorties: 'DC' }, [
        N('cable', { typeCable: 'TGGF' }, [N('bouton-poussoir')]),
      ]);
      const module = N('module', { nom: 'Module domotique' }, [N('cable', {}, [N('point-lumineux')])]);
      const dj = N('disjoncteur', { calibre: 10 }, [N('cable', {}, [bus, module])]);
      const [c, l] = [pose(type), lampe()];
      const d0 = dossier([c, l]);
      const ajout = (n: Noeud): Noeud =>
        n.type === 'differentiel' && Number(n.proprietes.sensibilite) === 30
          ? { ...n, enfants: [...n.enfants, dj] }
          : { ...n, enfants: n.enfants.map(ajout) };
      const d = { ...d0, schema: ajout(d0.schema) };
      const range = (x: DocumentUnipos) => {
        const r = attribuer(x, [c.id, l.id], dj.id, DEFAUTS);
        return [derriere(r, c, bus), derriere(r, l, module)];
      };
      // Pas reliés : chacun à sa place (contrôle).
      expect(range(d)).toEqual([true, true]);
      const relie = relierCommande(d, [c.id, l.id]);
      expect(range(relie)).toEqual([true, true]);
      // Même schéma que sans « Relier », à l'adresse près : c'est elle qui garde la liaison.
      const sansAdresse = (n: Noeud): unknown => [n.id, n.type, { ...n.proprietes, adresse: '' }, n.enfants.map(sansAdresse)];
      ouvrirDocument(d, null);
      modifierDocument((x) => attribuer(x, [l.id], dj.id, DEFAUTS));
      modifierDocument((x) => attribuer(x, [c.id], dj.id, DEFAUTS));
      const simple = lireEtat().document;
      ouvrirDocument(relie, null);
      modifierDocument((x) => attribuer(x, [l.id], dj.id, DEFAUTS));
      const a = lireEtat().document;
      // Câbles neufs : leur identifiant change à chaque fois.
      const ids = (x: DocumentUnipos) =>
        JSON.stringify(sansAdresse(x.schema)).replace(/"[0-9a-f]{8}-[0-9a-f-]+"/g, (m) =>
          m.includes(c.id) || m.includes(l.id) ? m : '""',
        );
      expect(ids(a)).toBe(ids(simple));
      expect(a.plan.libres).toEqual([]);
      const [ac, al] = [c, l].map((n) => adressesDe(trouver(a.schema, n.id)!.noeud));
      expect(ac).toHaveLength(1);
      expect(al).toEqual(ac);
    });

  it('attribuée en même temps qu’un interrupteur et une lampe pas reliés : elle ne se mélange pas avec eux', () => {
    const [i1, l1, i2, l2] = [inter(), lampe(), inter(), lampe()];
    const d = relierCommande(dossier([i1, l1, i2, l2]), [i1.id, l1.id]);
    const a = attribuer(d, [i1.id, l1.id, i2.id, l2.id], null, DEFAUTS);
    expect({ i2DerriereI1: derriere(a, i2, i1), i1DerriereI2: derriere(a, i1, i2), l1DerriereI2: derriere(a, l1, i2) }).toEqual({
      i2DerriereI1: false,
      i1DerriereI2: false,
      l1DerriereI2: false,
    });
  });

  it('le permutateur pas relié qui complète la commande y entre ; la lampe pas reliée aussi, comme avant', () => {
    const [v1, v2, l1, p, l2] = [inter('va-et-vient'), inter('va-et-vient'), lampe(), inter('permutateur'), lampe()];
    const d = relierCommande(dossier([v1, v2, l1, p, l2]), [v1.id, v2.id, l1.id]);
    const a = attribuer(d, [v1.id, v2.id, l1.id, p.id, l2.id], null, DEFAUTS);
    expect(
      trouver(a.schema, l1.id)!
        .ancetres.slice(-3)
        .map((n) => n.id),
    ).toEqual([v1.id, p.id, v2.id]);
    expect(trouver(a.schema, l2.id)!.parent!.id).toBe(v2.id);
  });

  it('deux lampes reliées entre elles, puis leur interrupteur pas relié : il les commande, comme avant', () => {
    const [i, l1, l2] = [inter(), lampe(), lampe()];
    const a = attribuer(relierCommande(dossier([i, l1, l2]), [l1.id, l2.id]), [i.id, l1.id, l2.id], null, DEFAUTS);
    expect([l1, l2].map((l) => trouver(a.schema, l.id)!.parent!.id)).toEqual([i.id, i.id]);
  });

  it('prise commandée, jointe à une ligne choisie : elle reste derrière son interrupteur', () => {
    const [i0, l0, i1, p1] = [inter(), lampe(), inter(), pose('prise')];
    let d = attribuer(dossier([i0, l0, i1, p1]), [i0.id, l0.id], null, DEFAUTS);
    d = relierCommande(d, [i1.id, p1.id]);
    const a = attribuer(d, [i1.id, p1.id], circuitDe(d, i0), DEFAUTS, i0.id);
    expect(derriere(a, p1, i1)).toBe(true);
  });

  it('prise commandée par un va-et-vient, l’autre va-et-vient déjà dans le circuit : elle reste commandée', () => {
    const [v0, v1, p1] = [inter('va-et-vient'), inter('va-et-vient'), pose('prise')];
    let d = attribuer(dossier([v0, v1, p1]), [v0.id], null, DEFAUTS);
    d = relierCommande(d, [v1.id, p1.id]);
    const a = attribuer(d, [v1.id, p1.id], circuitDe(d, v0), DEFAUTS);
    expect(derriere(a, p1, v1)).toBe(true);
    expect(repere(a, p1)).toBe(repere(a, v1));
  });
});

describe('supprimer et annuler', () => {
  it('prise avec son four (un seul symbole sur le plan), supprimée aussi du schéma : le four part aussi', () => {
    const [p, f] = [pose('prise'), entree('four')];
    const d = attribuer(assembler(dossier([p, f]), [p.id, f.id]), [p.id], null, DEFAUTS);
    expect(derriere(d, f, p)).toBe(true);
    ouvrirDocument(d, null);
    changerPage(0);
    selectionnerPlan([`s-${p.id}`]);
    supprimerSelectionPlan(true);
    const { schema } = lireEtat().document;
    expect([trouver(schema, p.id), trouver(schema, f.id)].map((x) => x === null)).toEqual([true, true]);
  });

  it('« Aussi du schéma » proposé même si des luminaires en trop, cachés, sont restés sur le plan', () => {
    const l = N('point-lumineux', { nombre: 1 });
    const d = attribuer(dossier([{ ...l, proprietes: { ...l.proprietes, aRaccorder: true } }]), [l.id], null, DEFAUTS);
    // Trois luminaires posés, puis un seul dans le schéma : les deux autres ne se voient plus.
    const symboles = [0, 1, 2].map((i) => ({ ...place(l, i), id: `l${i}` }));
    const avec = (nombre: number): DocumentUnipos => ({
      ...d,
      schema: remplacer(d.schema, l.id, (n) => ({ ...n, proprietes: { ...n.proprietes, nombre } })),
      plan: { ...d.plan, pages: [{ ...d.plan.pages[0]!, symboles }] },
    });
    expect(noeudsSchemaChoisis(avec(1), ['l0'])).toEqual([l.id]);
    // Tous visibles : un seul choisi ne suffit pas, comme avant.
    expect(noeudsSchemaChoisis(avec(3), ['l0'])).toEqual([]);
    expect(noeudsSchemaChoisis(avec(3), ['l0', 'l1', 'l2'])).toEqual([l.id]);
  });

  /** Un geste qui ne change rien n'efface pas « Rétablir » et n'ajoute pas un « Annuler » sans effet. */
  const sansEffet = (geste: (libres: Noeud[]) => void) => {
    const libres = [inter(), lampe(), inter()];
    const d = dossier(libres);
    const porte: ElementPlan = {
      id: 'porte',
      type: 'porte',
      p1: { x: 0, y: 0 },
      p2: { x: 800, y: 0 },
      epaisseur: 100,
      modele: 'pivotante',
      sens: 'droite',
      retournee: false,
    };
    ouvrirDocument({ ...d, plan: { ...d.plan, pages: d.plan.pages.map((x) => ({ ...x, elements: [porte] })) } }, null);
    changerPage(0);
    relierEnsemble([libres[0]!.id, libres[1]!.id]);
    const relie = lireEtat().document;
    annuler();
    geste(libres);
    retablir();
    expect(lireEtat().document === relie).toBe(true);
  };
  it('mode « Relier » : interrupteur touché deux fois', () => {
    sansEffet((libres) => {
      commencerRelation();
      toucherPendantRelation(`s-${libres[2]!.id}`);
      toucherPendantRelation(`s-${libres[2]!.id}`);
      finirRelation();
    });
  });
  it('« Toutes les portes comme celle-ci » quand elles ont déjà cette largeur', () => {
    sansEffet(() => portesCommeModele(800));
  });
});

describe('pièce mesurée sur place', () => {
  it('mur bombé vers l’extérieur : l’échelle reste celle du dessin', () => {
    const P = (x: number, y: number): Point => ({ x, y });
    const mur = (id: string, p1: Point, p2: Point, fleche = 0): ElementPlan => ({ id, type: 'mur', p1, p2, epaisseur: 100, fleche });
    const nom = {
      id: 't',
      type: 'texte',
      position: P(2000, 2000),
      texte: 'Salon',
      taille: 2,
      angle: 0,
      longueur: 4.9,
      largeur: 3.9,
    } as const;
    // Pièce de 4 m sur 4 m (axe des murs), mur du haut bombé de 1 m : 3,9 m sur 4,9 m à l'intérieur.
    const page: PagePlan = {
      ...nouveauDocument().plan.pages[0]!,
      elements: [
        mur('a', P(0, 0), P(4000, 0), 1000),
        mur('b', P(4000, 0), P(4000, 4000)),
        mur('c', P(4000, 4000), P(0, 4000)),
        mur('d', P(0, 4000), P(0, 0)),
        nom,
      ],
    };
    expect(mesurePiece(page, nom)!.facteur).toBeCloseTo(1, 1);
  });

  it('pièce dessinée de travers : mesurée dans le sens de ses murs, où que soit son nom', () => {
    for (const degres of [0, 5, 20, 45, 70, 90, 135]) {
      const a = (degres * Math.PI) / 180;
      const T = (x: number, y: number): Point => ({ x: x * Math.cos(a) - y * Math.sin(a), y: x * Math.sin(a) + y * Math.cos(a) });
      const coins = [T(0, 0), T(4000, 0), T(4000, 3000), T(0, 3000)];
      const murs = coins.map((p1, i): ElementPlan => ({
        id: `m${i}`,
        type: 'mur',
        p1,
        p2: coins[(i + 1) % 4]!,
        epaisseur: 100,
        fleche: 0,
      }));
      for (const position of [T(2000, 1500), T(900, 800)]) {
        const nom = { id: 't', type: 'texte', position, texte: 'Salon', taille: 2, angle: 0, longueur: 3.9, largeur: 2.9 } as const;
        const m = mesurePiece({ ...nouveauDocument().plan.pages[0]!, elements: [...murs, nom] }, nom)!;
        expect(m.aVerifier, String(degres)).toBe(false);
        expect(m.facteur, String(degres)).toBeCloseTo(1, 1);
      }
    }
  });
});

describe('côté de pièce tapé comme sur le chantier (30/12/2026)', () => {
  it.each([
    ['285', 2.85],
    ['426', 4.26],
    ['2,85', 2.85],
    ['2.85 m', 2.85],
    ['2m85', 2.85],
    ['3m5', 3.5],
    ['285 cm', 2.85],
    ['2850', 2.85],
    ['2850 mm', 2.85],
    ['1200', 12],
    ['12', 12],
    ['12 m', 12],
    ['', null],
    ['abc', undefined],
    ['0', undefined],
  ])('« %s »', (tape, metres) => expect(lireMesure(tape)).toBe(metres));

  it('mur de travers : la mesure au milieu donne l’échelle juste, où que soit le nom', () => {
    const mur = (id: string, a: Point, b: Point): ElementPlan => ({ id, type: 'mur', p1: a, p2: b, epaisseur: 100, fleche: 0 });
    const [a, b, c, d] = [
      { x: 0, y: 0 },
      { x: 4000, y: 0 },
      { x: 4000, y: 5000 },
      { x: 0, y: 3000 },
    ];
    for (const x of [500, 2000, 3600]) {
      const nom = {
        id: 't',
        type: 'texte',
        position: { x, y: 1000 },
        texte: 'Cave',
        taille: 2,
        angle: 0,
        longueur: 3.9,
        largeur: 3.9,
      } as const;
      const page = {
        ...nouveauDocument().plan.pages[0]!,
        elements: [
          mur('a', a, b),
          { id: 'p', type: 'fenetre', p1: { x: 4000, y: 1500 }, p2: { x: 4000, y: 2500 }, epaisseur: 100 } as ElementPlan,
          mur('b', b, c),
          mur('c', c, d),
          mur('d', d, a),
          nom,
        ],
      };
      expect(mesurePiece(page, nom)!.facteur, String(x)).toBeCloseTo(1, 1);
    }
  });
});

describe('hachure pleine d’un plan DXF', () => {
  // Quart de disque en haut à droite, du haut (90 degrés) vers la droite (0) : sens des aiguilles, donc
  // début 360 - 90 et fin 360 - 0 dans le fichier.
  const contour = (...arc: number[]) => {
    const bords = [72, 1, 10, 0, 20, 0, 11, 0, 21, 10, ...arc, 72, 1, 10, 10, 20, 0, 11, 0, 21, 0];
    const hachure = [0, 'HATCH', 8, '0', 2, 'SOLID', 70, 1, 71, 0, 91, 1, 92, 1, 93, 3, ...bords, 97, 0, 75, 0, 76, 1, 98, 0];
    return lireDxf([0, 'SECTION', 2, 'ENTITIES', ...hachure, 0, 'ENDSEC', 0, 'EOF'].join('\n')).hachures[0]![0]!;
  };
  it('arc et ellipse dans le sens des aiguilles : du bon côté, bout à bout avec les segments', () => {
    for (const points of [
      contour(72, 2, 10, 0, 20, 0, 40, 10, 50, 270, 51, 360, 73, 0),
      contour(72, 3, 10, 0, 20, 0, 11, 10, 21, 0, 40, 1, 50, 270, 51, 360, 73, 0),
    ]) {
      expect(points.every((p) => p.x > -0.01 && p.y > -0.01)).toBe(true);
      // Le contour tourne dans l'ordre : aucun grand saut au passage du segment à l'arc.
      expect(Math.hypot(points[1]!.x - points[2]!.x, points[1]!.y - points[2]!.y)).toBeLessThan(0.01);
      expect(Math.hypot(points.at(-3)!.x - 10, points.at(-3)!.y)).toBeLessThan(0.01);
    }
  });
});
