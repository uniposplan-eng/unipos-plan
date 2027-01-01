// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// « Vérifier » : une faute plantée par contrôle, trouvée ; et rien de trop quand la faute n'y est plus.

import { afterAll, describe, expect, it } from 'vitest';
import { choisirLangue } from '../src/langues';
import type { ElementLibre, FeuilleLibre, FilLibre, MultiLibre } from '../src/modele/types';
import { boiteDe } from '../src/multi/catalogue';
import { controler } from '../src/multi/controles';
import { tailleDe } from '../src/multi/format';
import { feuillesDuMontage, MONTAGES } from '../src/multi/montages';
import { repereDe } from '../src/multi/reperes';
import { bornesDe } from '../src/multi/reseau';
import { feuille } from './multi-banc';

const dit = (f: FeuilleLibre) => {
  const m: MultiLibre = { feuilles: [f] };
  return controler(m, (e) => repereDe(m, e) || e.type).map((c) => `${c.grave ? 'grave' : 'à voir'} ${c.texte}`);
};
const un = (cle: string) => feuille(cle)[0]!;
const trouver = (f: FeuilleLibre, quoi: (e: ElementLibre) => boolean) => f.elements.find(quoi)!;
const borne = (e: ElementLibre, nom: string) => bornesDe(e).find((b) => b.nom === nom)!.point;
const pareil = (a: readonly number[], b: readonly number[]) => a[0] === b[0] && a[1] === b[1];
/** La borne perd son fil et prend ce fil nommé à la place. */
const rebrancher = (f: FeuilleLibre, e: ElementLibre, nom: string, vers: string, plus: ElementLibre[] = []): FeuilleLibre => ({
  ...f,
  fils: f.fils.filter((w) => !w.points.some((p) => pareil(p, borne(e, nom)))),
  elements: [...f.elements, ...plus, { id: 'renvoi', type: 'renvoi', x: 0, y: 0, p: { nom: vers } }],
});
const relier = (f: FeuilleLibre, ...fils: FilLibre['points'][]): FeuilleLibre => ({
  ...f,
  fils: [...f.fils, ...fils.map((points, i) => ({ id: `ajout${i}`, points }))],
});
const renvoiA = (f: FeuilleLibre) => bornesDe(f.elements.at(-1)!)[0]!.point;
/** L'appareil est enlevé, chaque pôle remplacé par un fil. */
const ponter = (f: FeuilleLibre, e: ElementLibre): FeuilleLibre => {
  const [haut, bas] = ['haut', 'bas'].map((c) => bornesDe(e).filter((b) => b.cote === c));
  return relier({ ...f, elements: f.elements.filter((x) => x !== e) }, ...haut!.map((b, i) => [b.point, bas![i]!.point]));
};

describe('chaque faute est trouvée', () => {
  it('un neutre pris avant le différentiel', () => {
    const f = un('petit-tableau');
    const e = trouver(f, (x) => x.type === 'luminaire');
    const g = rebrancher(f, e, 'N', 'N');
    expect(dit(relier(g, [borne(e, 'N'), renvoiA(g)]))).toContainEqual(expect.stringMatching(/^grave E1 : .* Q1 déclenchera/));
  });

  it('un fil de terre qui n’arrive nulle part, ou qui passe par un interrupteur', () => {
    const f = un('simple');
    const e = trouver(f, (x) => x.type === 'luminaire');
    const [x, y] = borne(e, 'PE');
    const vide = { ...rebrancher(f, e, 'PE', 'PE'), elements: f.elements };
    expect(dit(relier(vide, [[x, y], [x, y - 1]]))).toContainEqual(expect.stringMatching(/^grave .*n’arrive à aucune terre/)); // prettier-ignore
    const s: ElementLibre = { id: 'coupe', type: 'interrupteur', x: 150, y: 0, repere: 'S9' };
    const g = rebrancher(f, e, 'PE', 'PE', [s]);
    const [haut, bas] = bornesDe(s).map((b) => b.point);
    expect(dit(relier(g, [renvoiA(g), haut!], [bas!, [x, y]]))).toContainEqual(expect.stringMatching(/^grave .*passe par S9.*5\.4\.3\.5/));
  });

  it('un interrupteur sur le neutre', () => {
    const f = un('simple');
    const echange = (nom: unknown) => (nom === 'N' ? 'L1' : nom === undefined || nom === 'L1' ? 'N' : String(nom));
    const elements = f.elements.map((e) => (e.type === 'potentiel' ? { ...e, p: { ...e.p, nom: echange(e.p?.nom) } } : e));
    expect(dit({ ...f, elements })).toContainEqual(expect.stringMatching(/^grave S1 coupe le neutre/));
  });

  it('deux sens de marche sans l’un des verrouillages', () => {
    const f = un('deux-sens');
    const verrou = trouver(f, (e) => e.type === 'contact-o' && /^KM/.test(repereDe({ feuilles: [f] }, e)));
    const g = ponter(f, verrou);
    // Le verrouillage mécanique est dessiné : les deux ne peuvent pas se fermer ensemble.
    expect(dit(g)).toEqual([]);
    const sans = { ...g, elements: g.elements.filter((e) => e.type !== 'verrouillage') };
    expect(dit(sans)).toEqual([expect.stringMatching(/^à voir KM1 et KM2 fermés ensemble/)]);
  });

  it('un moteur sans protection contre la surcharge', () => {
    const f = un('direct');
    const g = ponter(
      f,
      trouver(f, (e) => e.type === 'relais-thermique'),
    );
    expect(dit(g)).toContainEqual(expect.stringMatching(/^à voir M1 : aucune protection contre la surcharge/));
  });

  it('un disjoncteur trop gros pour son câble', () => {
    const f = un('simple');
    const avec = (calibre: string, section: string) => ({
      ...f,
      elements: f.elements.map((e) => (e.type === 'disjoncteur' ? { ...e, p: { ...e.p, calibre, section } } : e)),
    });
    expect(dit(avec('20', '1,5'))).toContainEqual(expect.stringMatching(/^à voir .*20 A pour un câble de 1,5 mm².*4\.11/));
    expect(dit(avec('16', '1,5'))).toEqual([]);
    expect(dit(avec('20', '2,5'))).toEqual([]);
  });
});

describe.each(['fr', 'nl', 'de'] as const)('explications des montages en %s', (langue) => {
  afterAll(() => choisirLangue('fr'));
  it('dans la feuille, sans toucher un appareil', async () => {
    await choisirLangue(langue);
    const ratees: string[] = [];
    for (const m of MONTAGES)
      for (const facon of ['direct', 'boite'] as const) {
        const f = feuillesDuMontage({ feuilles: [] }, m, facon)[0]!;
        const n = f.notes[0]!;
        const l = n.texte!.split('\n');
        const z = { x: n.x, y: n.y - 2.4, l: Math.max(...l.map((x) => x.length)) * 1.2, h: l.length * 3 };
        if (z.x + z.l > tailleDe({}).l || z.y + z.h > tailleDe({}).h + 1) ratees.push(`${m.cle} ${facon} dehors`);
        for (const e of f.elements) {
          const b = boiteDe(e);
          if (b.x < z.x + z.l && z.x < b.x + b.l && b.y < z.y + z.h && z.y < b.y + b.h) ratees.push(`${m.cle} ${facon} ${e.type}`);
        }
      }
    expect(ratees).toEqual([]);
  });
});
