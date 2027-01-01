// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Multifilaire, feuilles « Circuits » : les prises, interrupteurs, lampes et appareils d'une maison, fil par fil.

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parcourir } from '../src/modele/arbre';
import { zoneUtile } from '../src/impression/pages';
import { creerNoeud, nouveauDocument } from '../src/modele/document';
import { lireTexte, versTexte } from '../src/modele/fichier';
import type { DocumentUnipos, Noeud } from '../src/modele/types';
import { schemaMultifilaire } from '../src/multifilaire/feuilles';
import { commandeDe, mettre, preparer } from '../src/multi/essai';
import { fautesDesCircuits } from './multifilaire-circuits-controles';
import { avecSymboles } from './multifilaire-controles';

const n = (type: string, p: Record<string, unknown> = {}, enfants: Noeud[] = []): Noeud => ({ ...creerNoeud(type, p), enfants });
const lampe = (p: Record<string, unknown> = {}) => n('point-lumineux', p);
const inter = (type: string, enfants: Noeud[], p: Record<string, unknown> = {}) => n('interrupteur', { type, ...p }, enfants);

function maison(
  lignes: Noeud[],
  o: { poles?: number; tension?: string; terre?: boolean; fils?: number; petit?: boolean } = {},
): DocumentUnipos {
  const d = nouveauDocument();
  const cable = n(
    'cable',
    { typeCable: o.petit ? 'SVV 2×0,8' : 'XVB', nbConducteurs: o.fils ?? 3, terre: o.terre !== false, section: 1.5 },
    lignes,
  );
  const tableau = n('tableau', {}, [n('differentiel', { poles: o.poles ?? 2 }, [n('disjoncteur', { poles: o.poles ?? 2 }, [cable])])]);
  return {
    ...d,
    infos: { ...d.infos, reseau: { ...d.infos.reseau, tension: o.tension ?? '230 V + N ~ 50 Hz' } },
    schema: { ...d.schema, enfants: [n('cable', { nbConducteurs: 5 }, [tableau])] },
  };
}
const dessiner = (d: DocumentUnipos) => {
  const m = schemaMultifilaire(avecSymboles(d), zoneUtile('A4'));
  const c = m.circuits!;
  expect(fautesDesCircuits(c, d.schema)).toEqual([]);
  const types = c.feuilles.flatMap((f) => f.feuille.elements.map((e) => e.type)).filter((x) => x !== 'potentiel');
  return { m, c, types: types.sort() };
};

describe('circuits d’une maison', () => {
  const cas: [string, Noeud, string[]][] = [
    ['prises', n('prise', {}, [n('prise', { nombre: 3 })]), ['prise', 'prise']],
    ['prise et son appareil', n('prise', {}, [n('appareil', { type: 'lave-linge' })]), ['prise']],
    ['interrupteur simple', inter('simple', [lampe(), lampe()]), ['interrupteur', 'luminaire', 'luminaire']],
    ['interrupteur à deux pôles', inter('simple', [lampe(), lampe()], { poles: 2 }), ['interrupteur', 'luminaire', 'luminaire']],
    ['double allumage', inter('double-allumage', [lampe(), lampe()]), ['interrupteur-double', 'luminaire', 'luminaire']],
    [
      'trois endroits',
      inter('va-et-vient', [inter('permutateur', [inter('va-et-vient', [lampe()])])]),
      ['luminaire', 'permutateur', 'va-et-vient', 'va-et-vient'],
    ],
    ['volet', inter('simple', [n('moteur')], { volets: true }), ['commutateur-3', 'moteur-volet']],
    ['détecteur', n('detecteur-mouvement', {}, [lampe(), lampe()]), ['detecteur-mouvement', 'luminaire', 'luminaire']],
    ['sonnette', n('bouton-poussoir', {}, [n('source-sonore')]), ['appareil', 'poussoir-f']],
    ['boîte puis appareil', n('boite', {}, [n('appareil', { type: 'cuisiniere' })]), ['appareil']],
    ['prise commandée', inter('simple', [n('prise', {}, [lampe()])]), ['interrupteur', 'luminaire', 'prise']],
    ['thermostat', n('relais', { type: 'thermostat' }, [n('chauffage')]), ['appareil', 'thermostat-f']],
  ];
  it.each(cas)('%s', (_, ligne, attendus) => {
    for (const o of [{}, { tension: '2 × 230 V ~ 50 Hz' }, { terre: false, fils: 2 }]) {
      const { c, types } = dessiner(maison([structuredClone(ligne)], o));
      expect(types).toEqual(attendus);
      expect(c.blocs).toEqual([]);
    }
  });

  it('à l’essai : chaque interrupteur change ses lampes, et seulement les siennes', () => {
    const jouer = (ligne: Noeud, gestes: (repere: number) => [number, number][]) => {
      const { c } = dessiner(maison([ligne]));
      const x = preparer([c.feuilles[0]!.feuille]);
      const inter = x.elements.filter((e) => commandeDe(x, e));
      const lampes = x.elements.filter((e) => /^(luminaire|moteur)/.test(e.type));
      let etat = mettre(x, { positions: new Map(), colles: new Set(), retards: new Set(), tenus: new Set(), clignote: false }, '', 0).etat;
      return gestes(0).map(([k, position]) => {
        const v = mettre(x, etat, commandeDe(x, inter[k]!)!.cible, position);
        etat = v.etat;
        expect(v.courts).toBe(false);
        return lampes.map((e) => v.marches.has(e.id));
      });
    };
    expect(jouer(inter('simple', [lampe(), lampe()]), () => [[0, 1], [0, 0]])).toEqual([[true, true], [false, false]]); // prettier-ignore
    const trois = inter('va-et-vient', [inter('permutateur', [inter('va-et-vient', [lampe()])])]);
    const etats = jouer(trois, () => [[0, 1], [1, 1], [2, 1], [1, 0], [0, 0]]).flat(); // prettier-ignore
    for (const [i, e] of etats.entries()) if (i) expect(e).toBe(!etats[i - 1]);
  });

  it('un télérupteur du coffret : ici, seulement ses lampes ; dehors : ses boutons, sa bobine et son contact', () => {
    const ligne = (p: Record<string, unknown>) =>
      n('bouton-poussoir', {}, [n('bouton-poussoir', {}, [n('relais', { type: 'telerupteur', ...p }, [lampe(), lampe()])])]);
    const dedans = dessiner(maison([ligne({})]));
    expect(dedans.types).toEqual(['luminaire', 'luminaire']);
    expect(dedans.m.commandes).toHaveLength(3);
    const dehors = dessiner(maison([ligne({ horsCoffret: true })]));
    expect(dehors.types).toEqual(['contact-f', 'luminaire', 'luminaire', 'poussoir-f', 'poussoir-f', 'telerupteur']);
  });

  it('triphasé : la cuisinière prend tous les fils, une prise ordinaire reste un cadre', () => {
    const o = { poles: 4, fils: 5, tension: '3 × 400 V + N ~ 50 Hz' };
    expect(dessiner(maison([n('appareil', { type: 'cuisiniere' })], o)).types).toEqual(['appareil']);
    expect(dessiner(maison([n('prise', { phases: 3, neutre: true })], o)).types).toEqual(['prise']);
    const { c, types } = dessiner(maison([n('prise')], o));
    expect([types, c.blocs.length]).toEqual([[], 1]);
  });

  it('rien de deviné : domotique, parlophone, câble de sonnerie', () => {
    const domotique = n('module', {}, [lampe(), n('prise')]);
    for (const [l, o] of [
      [domotique, {}],
      [n('parlophone'), {}],
      [n('source-sonore'), { petit: true }],
    ] as const) {
      const { m, c, types } = dessiner(maison([l], o));
      expect(types).toEqual([]);
      expect(c.blocs.length + m.commandes.length).toBeGreaterThan(0);
    }
  });

  it('chaque élément une seule fois ; trop de lampes pour une feuille : regroupées avec leur nombre', () => {
    const { c } = dessiner(
      maison([
        inter(
          'simple',
          Array.from({ length: 30 }, () => lampe()),
        ),
        ...Array.from({ length: 25 }, () => n('prise')),
      ]),
    );
    expect(new Set(c.dessines).size).toBe(56);
    expect(c.dessines).toHaveLength(56);
    const nb = c.feuilles.flatMap((f) => f.feuille.elements).filter((e) => e.type === 'luminaire');
    expect(nb.length).toBeLessThan(30);
    expect(nb.reduce((s, e) => s + (parseInt(String(e.p?.nom ?? ''), 10) || 1), 0)).toBe(30);
  });

  it('sur la feuille du disjoncteur, sous son câble ; sans les symboles : le nom de ce qu’il alimente', () => {
    const d = maison([n('prise')]);
    const { m } = dessiner(d);
    expect(m.feuilles.map((f) => f.circuits.length)).toEqual([0, 1]);
    const sans = schemaMultifilaire(d, zoneUtile('A4'));
    expect(sans.circuits).toBeUndefined();
    expect(sans.feuilles.flatMap((f) => f.circuits)).toEqual([]);
    expect(sans.feuilles[1]!.textes.map((x) => x.t)).toContain('Socle de prise de courant');
    expect(sans.feuilles).toHaveLength(m.feuilles.length);
  });

  it('appareil en triphasé avec neutre : chaque borne porte le nom de son fil', () => {
    const d = maison([n('appareil')], { poles: 4, fils: 5, tension: '3 × 400 V + N ~ 50 Hz' });
    const svg = dessiner(d)
      .m.feuilles.flatMap((f) => f.circuits)
      .map((c) => c.circuit.svg)
      .join('');
    for (const nom of ['L1', 'L2', 'L3', 'N', 'PE']) expect(svg.split(`>${nom}</text>`), nom).toHaveLength(2);
  });

  it('le choix reste dans le dossier', () => {
    const d = { ...maison([n('prise')]), multifilaire: { avecSymboles: true as const } };
    expect(lireTexte(versTexte(d)).document.multifilaire).toEqual({ avecSymboles: true });
    // Un dossier d'avant le 28/12/2026 au soir : l'ancien réglage ne compte plus.
    expect('multifilaire' in lireTexte(versTexte(d).replace('avecSymboles', 'sansSymboles')).document).toBe(false);
  });

  // Les exemples livrés : tout ce qui est au bout d'un circuit se retrouve quelque part, une seule fois, bien relié.
  it.each(['maison-dupont-2', 'immeuble-lambert'])('%s : rien d’oublié, rien deux fois, rien de mal relié', (nom) => {
    const d = lireTexte(readFileSync(`src/guides/exemples/${nom}.unipos`, 'utf8')).document;
    const { m, c } = dessiner(d);
    const vus = [...c.dessines, ...c.blocs];
    expect(new Set(vus).size).toBe(vus.length);
    const partout = new Set([...vus, ...m.commandes, ...m.couverts]);
    const oublies: string[] = [];
    parcourir(d.schema, (e) => {
      const dedans =
        /^(point-lumineux|prise|interrupteur|bouton-poussoir|appareil|moteur|detecteur|chauff|petit-appareil|source-sonore|prise-data|borne|relais)/;
      if (dedans.test(e.type) && !partout.has(e.id)) oublies.push(e.type);
    });
    expect(oublies).toEqual([]);
    expect(c.dessines.length).toBeGreaterThan(20);
    expect(fautesDesCircuits(c, d.schema)).toEqual([]);
  });
});
