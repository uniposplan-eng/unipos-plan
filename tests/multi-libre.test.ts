// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Multifilaire libre : liaisons, gestes, enregistrement. Aucun geste ne relie ou ne coupe sans que ce soit dit.

import { describe, expect, it } from 'vitest';
import { nouveauDocument } from '../src/modele/document';
import { lireTexte, versTexte } from '../src/modele/fichier';
import type { ElementLibre, FeuilleLibre, MultiLibre, PointLibre } from '../src/modele/types';
import {
  bougerBout,
  changement,
  coller,
  copier,
  deplacer,
  glisserTrait,
  poser,
  propositions,
  refaire,
  relier,
  supprimer,
  tourner,
} from '../src/multi/actions';
import { dessinDe, SYMBOLES } from '../src/multi/catalogue';
import { boiteDe, elementSvg } from '../src/multi/rendu';
import { contactsDe, lierContact, numerosDeFils, repereDe } from '../src/multi/reperes';
import { segments } from '../src/multi/grille';
import { bornesDe, boutsLibres, cleBorne, conducteurDuFil, jonctions, reseauDe } from '../src/multi/reseau';

let n = 0;
const el = (type: string, x: number, y: number, p?: ElementLibre['p'], plus: Partial<ElementLibre> = {}): ElementLibre => ({
  id: `e${++n}`,
  type,
  x,
  y,
  ...(p ? { p } : {}),
  ...plus,
});
const vide = (): FeuilleLibre => ({ id: 'f', titre: '', elements: [], fils: [], notes: [] });

/** Barres L1 L2 L3 et PE, puis disjoncteur, contacteur, thermique et moteur posés l'un sous l'autre. */
export function departMoteur(): FeuilleLibre {
  let f = vide();
  ['L1', 'L2', 'L3', 'PE'].forEach((nom, i) => {
    f = poser(f, el('potentiel', 4, 4 + 2 * i, { nom }), false);
    f = relier(f, [
      [4, 4 + 2 * i],
      [60, 4 + 2 * i],
    ]);
  });
  for (const [type, y] of [
    ['disjoncteur', 14],
    ['contacteur-poles', 22],
    ['relais-thermique', 30],
    ['moteur-tri', 38],
  ] as const)
    f = poser(f, el(type, 10, y), true);
  return f;
}
const de = (f: FeuilleLibre, type: string) => f.elements.find((e) => e.type === type)!;
const conducteurs = (f: FeuilleLibre, e: ElementLibre) => {
  const r = reseauDe([f]);
  return bornesDe(e).map((b) => r.conducteurs.get(r.potentiels.get(cleBorne(e, b.rang))!));
};

describe('départ moteur', () => {
  it('chaque pôle rejoint sa barre, le moteur reçoit L1 L2 L3 et la terre', () => {
    const f = departMoteur();
    expect(conducteurs(f, de(f, 'disjoncteur'))).toEqual(['L1', 'L1', 'L2', 'L2', 'L3', 'L3']);
    expect(conducteurs(f, de(f, 'moteur-tri'))).toEqual(['L1', 'L2', 'L3', 'PE']);
    expect(boutsLibres(f).bornes).toEqual([]);
    expect(reseauDe([f]).courts.size).toBe(0);
    // Un point par départ sur les barres : trois phases et la terre.
    expect(jonctions(f)).toHaveLength(4);
  });

  it('gardé dans le fichier, à l’identique ; rien d’écrit sans multifilaire libre', () => {
    const doc = { ...nouveauDocument(), multiLibre: { feuilles: [departMoteur()] } };
    expect(lireTexte(versTexte(doc)).document.multiLibre).toEqual(doc.multiLibre);
    expect('multiLibre' in lireTexte(versTexte(nouveauDocument())).document).toBe(false);
  });

  it('un appareil déplacé emmène ses fils et reste relié pareil', () => {
    const f = departMoteur();
    for (const type of ['disjoncteur', 'contacteur-poles', 'relais-thermique', 'moteur-tri'])
      for (const [dx, dy] of [
        [3, 0],
        [-4, 0],
        [0, 1],
        [0, -1],
        [12, 0],
      ] as const) {
        const g = deplacer(f, new Set([de(f, type).id]), dx, dy);
        // La terre du moteur tomberait sur la colonne de L2 : refusé, pas dessiné.
        if (type === 'moteur-tri' && dx === -4) {
          expect(changement(f, g).court).toEqual(['L2', 'PE']);
          continue;
        }
        expect(changement(f, g), `${type} ${dx},${dy}`).toEqual({ court: null, relie: false, coupe: false });
      }
  });
});

describe('gestes', () => {
  it('trois fils à décaler sans la place pour trois marches : dit comme un court-circuit, donc refusé', () => {
    const f = departMoteur();
    expect(changement(f, deplacer(f, new Set([de(f, 'disjoncteur').id]), -4, 1)).court).not.toBeNull();
  });

  it('deux fils qui se croisent ne sont pas reliés ; un bout sur un fil, oui', () => {
    let f = relier(vide(), [
      [0, 5],
      [20, 5],
    ]);
    f = relier(f, [
      [10, 0],
      [10, 10],
    ]);
    f = relier(f, [
      [15, 5],
      [15, 12],
    ]);
    const p = f.fils.map((w) => reseauDe([f]).potentiels.get(w.id));
    expect(p[0]).not.toBe(p[1]);
    expect(p[0]).toBe(p[2]);
    expect(jonctions(f)).toEqual([[15, 5]]);
  });

  it('posé sur un fil, un appareil le coupe ; effacé, il emporte ses deux lignes', () => {
    let f = relier(vide(), [
      [10, 0],
      [10, 30],
    ]);
    f = poser(f, el('contact-f', 10, 10), true);
    expect(f.fils.map((w) => w.points)).toEqual([
      [
        [10, 0],
        [10, 10],
      ],
      [
        [10, 14],
        [10, 30],
      ],
    ]);
    f = supprimer(f, new Set([f.elements[0]!.id]));
    expect(f.fils).toEqual([]);
  });

  it('un fil proposé n’est écrit que si l’appareil est posé avec', () => {
    const f = departMoteur();
    const e = el('contact-f', 40, 20);
    expect(propositions(f, e)).toHaveLength(1);
    expect(poser(f, e, false).fils).toHaveLength(f.fils.length);
    expect(poser(f, e, true).fils).toHaveLength(f.fils.length + 1);
  });

  it('une terre ne va jamais proposée sur une phase, ni une phase sur la terre', () => {
    const f = departMoteur();
    for (let dx = -8; dx <= 8; dx++) {
      const sansMoteur = supprimer(f, new Set([de(f, 'moteur-tri').id, ...f.fils.slice(-4).map((w) => w.id)]));
      const m = el('moteur-tri', 10 + dx, 38);
      const g = poser(sansMoteur, m, true);
      const c = conducteurs(g, m);
      expect(c.slice(0, 3), String(dx)).not.toContain('PE');
      expect([undefined, 'PE'], String(dx)).toContain(c[3]);
    }
  });

  it('L1 sur L2 est dit, à travers une protection aussi ; deux contacteurs croisés, non', () => {
    const f = departMoteur();
    expect(
      changement(
        f,
        relier(f, [
          [30, 4],
          [30, 6],
        ]),
      ).court,
    ).toEqual(['L1', 'L2']);
    const q = bornesDe(de(f, 'disjoncteur'));
    expect(changement(f, relier(f, [q[1]!.point, q[3]!.point])).court).toEqual(['L1', 'L2']);
    const k = bornesDe(de(f, 'contacteur-poles'));
    expect(changement(f, relier(f, [k[1]!.point, k[3]!.point])).court).toBeNull();
  });

  it('une barre glisse avec ses départs et s’allonge ; son repère déplacé l’emmène', () => {
    const f = departMoteur();
    const l1 = f.fils[0]!;
    expect(changement(f, glisserTrait(f, l1.id, 0, -2))).toEqual({ court: null, relie: false, coupe: false });
    expect(changement(f, deplacer(f, new Set([f.elements[0]!.id]), 0, -2))).toEqual({ court: null, relie: false, coupe: false });
    const g = bougerBout(f, l1.id, false, [90, 4]);
    expect(g.fils[0]!.points).toEqual([
      [4, 4],
      [90, 4],
    ]);
    expect(changement(f, g)).toEqual({ court: null, relie: false, coupe: false });
    // Un trait entre deux appareils fait un détour, ses bouts restent.
    const w = f.fils.find((x) => x.points.some((p) => p[1] === 18) && x.points.some((p) => p[1] === 22))!;
    expect(changement(f, glisserTrait(f, w.id, 0, -2))).toEqual({ court: null, relie: false, coupe: false });
  });

  it('copie : nouveaux noms, contact lié à la bobine copiée, ou à la sienne s’il est seul', () => {
    let f = poser(vide(), el('bobine', 5, 5, undefined, { repere: 'KM1' }), false);
    f = poser(f, el('contact-f', 15, 5, undefined, { maitre: f.elements[0]!.id }), false);
    const tout = refaire(copier(f, new Set(f.elements.map((e) => e.id))), 0, 20, () => 'KM2');
    expect(tout.elements[1]!.maitre).toBe(tout.elements[0]!.id);
    expect(tout.elements[0]!.repere).toBe('KM2');
    const seul = refaire(copier(f, new Set([f.elements[1]!.id])), 0, 20, () => undefined);
    expect(seul.elements[0]!.maitre).toBe(f.elements[0]!.id);
    expect(coller(f, tout).elements).toHaveLength(4);
  });

  it('fichier abîmé : ce qui ne va pas est laissé, le reste est gardé', () => {
    const doc = { ...nouveauDocument(), multiLibre: { feuilles: [departMoteur()] } };
    const o = JSON.parse(versTexte(doc));
    o.multiLibre.feuilles[0].elements.push({ type: 'inconnu', x: 1, y: 1 }, { type: 'bobine', x: 1.5, y: 1 }, null);
    o.multiLibre.feuilles[0].fils.push(
      {
        points: [
          [0, 0],
          [3, 4],
        ],
      },
      { points: 'non' },
    );
    expect(lireTexte(JSON.stringify(o)).document.multiLibre).toEqual(doc.multiLibre);
  });
});

describe('symboles', () => {
  it.each(SYMBOLES.map((s) => [s.type]))('%s : bornes sur la grille, à leur place après quatre quarts de tour', (type) => {
    const e = el(type, 20, 20);
    const d = dessinDe(e)!;
    expect(d.svg).not.toMatch(/NaN|undefined/);
    expect(new Set(d.bornes.map((b) => `${b.x},${b.y}`)).size).toBe(d.bornes.length);
    let f = poser(vide(), e, false);
    const depart = bornesDe(f.elements[0]!).map((b) => b.point);
    for (let i = 0; i < 4; i++) {
      f = tourner(f, new Set([e.id]), 'tour');
      expect(bornesDe(f.elements[0]!).every((b) => b.point.every(Number.isInteger))).toBe(true);
    }
    expect(bornesDe(f.elements[0]!).map((b) => b.point)).toEqual(depart);
    expect(f.elements[0]).toEqual(e);
  });
});

describe('au hasard', () => {
  it.each([1, 2, 3, 4, 5, 6])(
    'fils toujours à angle droit et entiers, aucun court-circuit non dit, fichier relu à l’identique (%i)',
    (depart) => {
      let a = 0;
      const de = () => {
        a = (a + 0x6d2b79f5) | 0;
        let x = Math.imul(a ^ (a >>> 15), 1 | a);
        x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
        return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
      };
      const entier = (k: number) => Math.floor(de() * k);
      a = depart;
      for (let essai = 0; essai < 5; essai++) {
        let f = departMoteur();
        for (let i = 0; i < 40; i++) {
          const e = f.elements[entier(f.elements.length)];
          const quoi = entier(8);
          let g = f;
          if (quoi === 0 || !e) g = poser(f, el(SYMBOLES[entier(SYMBOLES.length)]!.type, entier(100), 14 + entier(40)), de() < 0.7);
          else if (quoi === 6 || quoi === 7) {
            const w = f.fils[entier(f.fils.length)];
            if (w && quoi === 6) g = glisserTrait(f, w.id, entier(w.points.length - 1), entier(9) - 4);
            else if (w) g = bougerBout(f, w.id, de() < 0.5, [entier(100), entier(60)]);
          } else if (quoi === 1) g = tourner(f, new Set([e.id]), de() < 0.5 ? 'tour' : 'miroir');
          else if (quoi === 2) {
            const p: PointLibre = [entier(100), entier(60)];
            g = relier(
              f,
              [p, [p[0], p[1] + entier(20)], [p[0] + entier(20), p[1] + entier(20)]].reduce<PointLibre[]>((r, q) => {
                const d = r[r.length - 1];
                return d && d[0] !== q[0] && d[1] !== q[1] ? [...r, [d[0], q[1]!], q as PointLibre] : [...r, q as PointLibre];
              }, []),
            );
          } else if (quoi === 3 && de() < 0.3) g = supprimer(f, new Set([e.id]));
          else
            g = deplacer(
              f,
              new Set(de() < 0.5 ? [e.id] : f.elements.filter(() => de() < 0.3).map((x) => x.id)),
              entier(9) - 4,
              entier(9) - 4,
            );
          // Un court-circuit est refusé à l'écran : la feuille reste comme avant.
          if (changement(f, g).court) continue;
          f = g;
          expect(reseauDe([f]).courts.size).toBe(0);
          for (const w of f.fils) {
            expect(w.points.length).toBeGreaterThan(1);
            for (const [p, q] of segments(w.points)) {
              expect(p[0] === q[0] || p[1] === q[1]).toBe(true);
              expect([...p, ...q].every(Number.isInteger)).toBe(true);
            }
          }
          const r = reseauDe([f]);
          f.fils.forEach((w) => conducteurDuFil(r, w));
        }
        const doc = { ...nouveauDocument(), multiLibre: { feuilles: [f] } };
        expect(lireTexte(versTexte(doc)).document.multiLibre).toEqual(doc.multiLibre);
      }
    },
  );
});

describe('dessin', () => {
  it.each(SYMBOLES.map((s) => [s.type]))('%s : repère et caractéristiques à côté du symbole, jamais dessus, debout ou couché', (type) => {
    for (const rot of [undefined, 90, 180, 270] as const) {
      const e = el(type, 40, 30, { texte: 'Une ligne' }, { repere: 'KM1', ...(rot ? { rot } : {}) });
      const m = { feuilles: [{ ...vide(), elements: [e] }] };
      const b = boiteDe(e);
      const textes = [...elementSvg(m, e).matchAll(/<text ([^>]*)>(KM1|Une ligne)</g)].map(([, a, t]) => {
        const de = (cle: string) => new RegExp(`${cle}="([^"]*)"`).exec(a!)?.[1];
        return { x: Number(de(' x') ?? de('^x')), y: Number(de(' y')), taille: Number(de('font-size')), ancre: de('text-anchor'), t: t! };
      });
      expect(textes).toHaveLength(2);
      for (const { x, y, taille, ancre, t } of textes) {
        const l = t.length * taille * 0.6;
        const x0 = x - (ancre === 'end' ? l : ancre === 'middle' ? l / 2 : 0);
        const dedans = x0 < b.x + b.l - 0.05 && x0 + l > b.x + 0.05 && y > b.y + 0.05 && y - taille * 0.7 < b.y + b.h - 0.05;
        expect(dedans, `${type} ${rot} ${t}`).toBe(false);
      }
    }
  });

  it('bobine et contacts se disent leur feuille et leur colonne ; numéros libres chez la même bobine', () => {
    const km = el('bobine', 20, 20, undefined, { repere: 'KM1' });
    const c = [el('contact-f', 60, 20), el('contact-f', 70, 20), el('contact-o', 80, 20), el('contacteur-poles', 30, 20)];
    let m: MultiLibre = {
      feuilles: [
        { ...vide(), id: 'a', elements: [km] },
        { ...vide(), id: 'b', elements: c },
      ],
    };
    for (const x of c) m = lierContact(m, x.id, km.id);
    const contacts = contactsDe(m, km.id);
    expect(contacts.map((x) => `${x.bornes} ${x.place}`)).toEqual(['13-14 2.5', '23-24 2.6', '31-32 2.7', ' 2.2']);
    expect(
      c.map((x) =>
        repereDe(
          m,
          m.feuilles[1]!.elements.find((y) => y.id === x.id)!,
        ),
      ),
    ).toEqual(['KM1', 'KM1', 'KM1', 'KM1']);
    expect(elementSvg(m, m.feuilles[1]!.elements[0]!)).toContain('(1.1)');
    // Bobine effacée : le contact reste, sans repère.
    m = { feuilles: [supprimer(m.feuilles[0]!, new Set([km.id])), m.feuilles[1]!] };
    expect(repereDe(m, m.feuilles[1]!.elements[0]!)).toBe('');
  });

  it('un numéro de fil par potentiel ; les barres n’en ont pas, un numéro tapé est gardé', () => {
    const f = departMoteur();
    const m: MultiLibre = { feuilles: [f] };
    const nos = numerosDeFils(m);
    // Trois phases entre disjoncteur et contacteur, puis thermique, puis moteur.
    expect(new Set(nos.values()).size).toBe(9);
    const w = f.fils.find((x) => nos.has(x.id))!;
    const tape = { feuilles: [{ ...f, fils: f.fils.map((x) => (x.id === w.id ? { ...x, numero: '3' } : x)) }] };
    const apres = numerosDeFils(tape);
    expect(apres.get(w.id)).toBe('3');
    expect([...apres.values()].filter((x) => x === '3')).toHaveLength(1);
  });
});
