// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Relecture de nuit 2 (25/12/2026) : symboles comparés un par un aux images du tableau 2.23 du RGIE
// (Livre 1, 2.13), et noms de la légende imprimée. Chaque essai dit ce que montre l'image officielle.

import { afterEach, describe, expect, it } from 'vitest';
import { legende } from '../src/impression/pages';
import { reglerLangueEssai } from '../src/langues';
import de from '../src/langues/de.json';
import nl from '../src/langues/nl.json';
import { creerNoeud } from '../src/modele/document';
import { dessinerPose } from '../src/plan/symboles-plan';
import { demandeLegende, optionsCompletes, trouverSymbole } from '../src/symboles/catalogue';
import type { Dessin } from '../src/symboles/types';

type Options = Record<string, unknown>;
type Segment = { x1: number; y1: number; x2: number; y2: number };

const dessiner = (id: string, options: Options): Dessin => {
  const def = trouverSymbole(id)!;
  return def.dessiner(optionsCompletes(def, options));
};

/** Tous les traits droits d'un dessin, côtés des rectangles compris. */
const segments = (d: Dessin): Segment[] =>
  d.primitives.flatMap((p): Segment[] => {
    const points =
      p.type === 'ligne'
        ? [
            [p.x1, p.y1],
            [p.x2, p.y2],
          ]
        : p.type === 'polyligne'
          ? [...p.points, ...(p.ferme ? [p.points[0]!] : [])]
          : p.type === 'rect'
            ? [
                [p.x, p.y],
                [p.x + p.l, p.y],
                [p.x + p.l, p.y + p.h],
                [p.x, p.y + p.h],
                [p.x, p.y],
              ]
            : [];
    return points.slice(1).map((q, i) => ({ x1: points[i]![0]!, y1: points[i]![1]!, x2: q[0]!, y2: q[1]! }));
  });

const cercles = (d: Dessin) => d.primitives.flatMap((p) => (p.type === 'cercle' ? [p] : []));
const oblique = (s: Segment) => Math.abs(s.x1 - s.x2) > 0.1 && Math.abs(s.y1 - s.y2) > 0.1;
const pres = (a: number, b: number) => Math.abs(a - b) < 0.05;

afterEach(() => reglerLangueEssai('fr'));

describe('légende imprimée : plusieurs noms pour un même symbole', () => {
  const protections = () => creerNoeud('origine', {}, [creerNoeud('differentiel', {}, [creerNoeud('disjoncteur')])]);
  const nomReuni = () => {
    const l = legende(protections());
    expect(l).toHaveLength(1);
    return l[0]!.nom;
  };

  it('en néerlandais, pas de « ou » français entre les noms', () => {
    reglerLangueEssai('nl', nl);
    expect(nomReuni()).not.toMatch(/ ou /);
  });

  it('en allemand, pas de « ou » français, et les noms gardent leur majuscule', () => {
    reglerLangueEssai('de', de);
    const nom = nomReuni();
    expect(nom).not.toMatch(/ ou /);
    expect(nom).toMatch(/Leitungsschutzschalter/);
  });

  it('un sigle garde ses majuscules (TGBT, pas « tGBT »)', () => {
    const racine = creerNoeud('origine', {}, [creerNoeud('tableau', {}, [creerNoeud('disjoncteur', {}, [creerNoeud('tableau')])])]);
    const noms = legende(racine).map((e) => e.nom);
    expect(noms.some((n) => /TD/.test(n))).toBe(true);
    expect(noms.filter((n) => /tGBT/.test(n))).toEqual([]);
  });
});

describe('symboles du tableau 2.23 du RGIE', () => {
  it('C, canalisation aérienne : le trait traverse le rond (rond pas rempli de blanc)', () => {
    const ronds = cercles(dessiner('canalisation', { pose: 'aerienne' }));
    expect(ronds).toHaveLength(1);
    expect(ronds[0]!.fond ?? false).toBe(false);
  });

  it('C, faisceau de six conduits : le trait du chiffre part du centre du rond, sans le traverser', () => {
    const d = dessiner('canalisation', { nbConduits: 6 });
    const [rond] = cercles(d);
    const traits = segments(d).filter(oblique);
    expect(rond).toBeDefined();
    expect(traits).toHaveLength(1);
    const t = traits[0]!;
    const dehors = [Math.hypot(t.x1 - rond!.cx, t.y1 - rond!.cy), Math.hypot(t.x2 - rond!.cx, t.y2 - rond!.cy)].filter((r) => r > rond!.r);
    expect(dehors).toHaveLength(1);
  });

  it('E, interrupteur horaire : le levier du contact tient au trait de droite et se lève vers la gauche', () => {
    const leviers = segments(dessiner('relais', { type: 'horaire' })).filter(oblique);
    expect(leviers).toHaveLength(1);
    const t = leviers[0]!;
    const [bas, haut] = t.y1 > t.y2 ? [t.x1, t.x2] : [t.x2, t.x1];
    expect(haut).toBeLessThan(bas);
  });

  it('G, borne de charge : le tuyau part du corps de la borne', () => {
    const d = dessiner('borne-recharge', {});
    const corps = d.primitives.flatMap((p) => (p.type === 'rect' ? [p] : []))[0]!;
    const droite = corps.x + corps.l;
    const bas = corps.y + corps.h;
    const depart = segments(d).filter(
      (s) => pres(Math.min(s.x1, s.x2), droite) && Math.max(s.x1, s.x2) > droite + 0.1 && Math.max(s.y1, s.y2) < bas - 0.1,
    );
    expect(depart.length).toBeGreaterThan(0);
  });

  it('F, socle dans un tableau : rien ne sort de la prise vers le bord droit du cadre', () => {
    const d = dessiner('prise', { terre: true, enfant: true, interrupteur: 1, dansTableau: true });
    const cadre = d.primitives.flatMap((p) => (p.type === 'rect' ? [p] : []))[0]!;
    const droite = cadre.x + cadre.l;
    const versLeBord = segments(d).filter(
      (s) => pres(s.y1, s.y2) && pres(Math.max(s.x1, s.x2), droite) && s.y1 > cadre.y + 0.1 && Math.min(s.x1, s.x2) > cadre.x + 0.1,
    );
    expect(versLeBord).toEqual([]);
  });

  it('G, éclairage de sécurité sur circuit de sécurité : visible pour toute sorte de lampe', () => {
    const types = trouverSymbole('point-lumineux')!.champs.flatMap((c) =>
      c.cle === 'type' && 'choix' in c ? c.choix.map((x) => x.valeur) : [],
    );
    expect(types).toContain('spot');
    const perdus = types.filter(
      (type) =>
        JSON.stringify(dessiner('point-lumineux', { type, secours: 'central' })) === JSON.stringify(dessiner('point-lumineux', { type })),
    );
    expect(perdus).toEqual([]);
  });

  it('J, unité de commande pour volets : base hors du tableau, à définir par la légende (3.1.2.1)', () => {
    // Le même dessin seul (interrupteur pour volets) est déjà marqué d'une étoile.
    const complet = (id: string, o: Options) => demandeLegende(trouverSymbole(id)!, optionsCompletes(trouverSymbole(id)!, o));
    expect(complet('interrupteur', { volets: true })).toBe(true);
    expect(complet('unite-commande', { base: 'volets' })).toBe(true);
  });
});

describe('sur le plan', () => {
  it('borne au mur, retournée ou non : toujours debout, jamais la tête en bas (2/12/2026)', () => {
    const noeud = creerNoeud('borne-recharge');
    const p = { noeud, circuit: '', nombre: 1, mural: true, libre: false };
    for (const rotation of [0, 90, 180, 270])
      for (const miroirs of [{}, { miroirH: true }, { miroirV: true }, { miroirH: true, miroirV: true }]) {
        const pose = { noeudId: noeud.id, position: { x: 1000, y: 1000 }, rotation, ...miroirs };
        const [hautGauche, hautDroite, , basGauche] = dessinerPose(pose as never, p as never, 50, '')!.coins;
        const cas = JSON.stringify({ rotation, ...miroirs });
        expect(hautGauche!.y, cas).toBeCloseTo(hautDroite!.y, 3);
        expect(hautGauche!.y, cas).toBeLessThan(basGauche!.y);
      }
  });
});
