// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Multifilaire modifié à la main : les retouches tiennent quand l'unifilaire change, ne cassent jamais un
// fil, ne cachent jamais un élément, et s'enlèvent toutes d'un coup.

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { modifierProprietes, parcourir } from '../src/modele/arbre';
import { lireTexte, versTexte } from '../src/modele/fichier';
import type { AjoutMultifilaire, DocumentUnipos } from '../src/modele/types';
import { zoneUtile } from '../src/impression/pages';
import { schemaMultifilaire, type FeuilleMulti } from '../src/multifilaire/feuilles';
import {
  ajouter,
  couperAvant,
  deplacerAppareil,
  ecarterDepart,
  lireRetouches,
  nombreRetouches,
  retirerAjouts,
  retoucherTexte,
  retouchesDe,
  sansRetouches,
} from '../src/multifilaire/retouches';
import { avecSymboles, controlerBornes as controler, dossier, fichiersEssai, n } from './multifilaire-controles';

const lire = (f: string) => lireTexte(readFileSync(f, 'utf8')).document;
const feuilles = (d: DocumentUnipos) => schemaMultifilaire(d, zoneUtile('A4')).feuilles;
/** Sans les appareils dessinés : toutes les places sont celles des départs. */
const dupont = (): DocumentUnipos => lire('src/guides/exemples/maison-dupont-2.unipos');
const objets = (l: FeuilleMulti[]) => l.flatMap((f, feuille) => f.objets.map((o) => ({ ...o, feuille })));
const objet = (d: DocumentUnipos, cle: string) => objets(feuilles(d)).find((o) => o.cle === cle)!;
const texte = (d: DocumentUnipos, cle: string) =>
  feuilles(d)
    .flatMap((f) => f.textes)
    .find((x) => x.cle === cle);

/** Hasard qui se répète : un essai raté se refait à l'identique. */
function hasard(graine: number): () => number {
  let a = graine;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let x = Math.imul(a ^ (a >>> 15), 1 | a);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

describe('retouches : tous les dossiers', () => {
  it.each(fichiersEssai.map((f, i) => [f.startsWith('src') ? f : `copie ${i}`, f, i]))('%s', (_, f, graine) => {
    // Un dossier sur deux avec des borniers : leurs inscriptions se retouchent aussi.
    const doc: DocumentUnipos = graine % 2 ? { ...lire(f), multifilaire: { borniers: true } } : lire(f);
    const auto = feuilles(doc);
    // Chaque clé ne désigne qu'une chose dans tout le dossier.
    const cles = [...objets(auto).map((o) => o.cle), ...auto.flatMap((x) => x.textes.flatMap((k) => k.cle ?? []))];
    expect(cles.filter((c, i) => cles.indexOf(c) !== i)).toEqual([]);

    const de = hasard(graine + 1);
    let d = doc;
    for (const o of objets(auto)) {
      if (o.genre === 'appareil' && de() < 0.5) d = deplacerAppareil(d, o.cle, (de() - 0.5) * 60);
      if (o.genre === 'depart' && de() < 0.3) d = ecarterDepart(d, o.cle, de() * 80);
      if (o.genre === 'depart' && de() < 0.15) d = couperAvant(d, o.cle, true);
      if (o.genre !== 'appareil' && de() < 0.2)
        d = ajouter(d, { id: `n${o.cle}`, ancre: o.cle, x: de() * 300, y: de() * 300, genre: 'texte', texte: 'Une note' });
    }
    for (const x of auto.flatMap((f) => f.textes))
      if (x.cle && de() < 0.2) d = retoucherTexte(d, x.cle, { dx: (de() - 0.5) * 400, dy: (de() - 0.5) * 300 });
    // Rien ne manque, aucun fil sur un autre, aucune borne sautée, renvois justes : dans les deux formats.
    controler(d, 'A4', true);
    controler(d, 'A3', true);
    // Gardé dans le fichier, puis enlevé : exactement le dessin automatique.
    const relu = lireTexte(versTexte(d)).document;
    expect(relu.multifilaire).toEqual(d.multifilaire);
    const rendu = sansRetouches(relu);
    expect(rendu.multifilaire).toEqual(doc.multifilaire);
    expect(feuilles(rendu).map((x) => x.svg)).toEqual(auto.map((x) => x.svg));
  });
});

describe('retouches : une par une', () => {
  const doc = dupont();
  const departs = objets(feuilles(doc)).filter((o) => o.genre === 'depart' && o.cle.startsWith('d:'));
  const appareil = objets(feuilles(doc)).find((o) => o.cle.startsWith('p:') && o.max > 5)!;

  it('un appareil glisse sur son fil, et s’arrête à ses voisins', () => {
    const d = deplacerAppareil(doc, appareil.cle, 4);
    expect(objet(d, appareil.cle).y).toBeCloseTo(appareil.y + 4, 5);
    const loin = objet(deplacerAppareil(doc, appareil.cle, 400), appareil.cle);
    expect(loin.y).toBeCloseTo(appareil.y + appareil.max, 5);
    expect(loin.max).toBeCloseTo(0, 5);
  });

  it('un départ s’écarte : lui et ceux de droite, jamais ceux de gauche', () => {
    const [avant, vise, apres] = departs as [(typeof departs)[0], (typeof departs)[0], (typeof departs)[0]];
    expect([avant.feuille, vise.feuille, apres.feuille]).toEqual([vise.feuille, vise.feuille, vise.feuille]);
    const d = ecarterDepart(doc, vise.cle, 6);
    expect(objet(d, avant.cle).x).toBe(avant.x);
    expect(objet(d, vise.cle).x).toBeCloseTo(vise.x + 6, 5);
    expect(objet(d, apres.cle).x).toBeCloseTo(apres.x + 6, 5);
    // Il peut revenir à gauche de 6 mm, pas plus.
    expect(objet(d, vise.cle).min).toBeCloseTo(-6, 5);
    expect(ecarterDepart(d, vise.cle, -3).multifilaire).toBeUndefined();
  });

  it('un départ commence une nouvelle feuille, et les renvois suivent', () => {
    const vise = departs[2]!;
    const d = couperAvant(doc, vise.cle, true);
    controler(d);
    expect(objet(d, vise.cle).feuille).toBe(vise.feuille + 1);
    expect(feuilles(d)).toHaveLength(feuilles(doc).length + 1);
    expect(couperAvant(d, vise.cle, false).multifilaire).toBeUndefined();
  });

  it('un texte réécrit ou caché revient si l’unifilaire change', () => {
    const cable = feuilles(doc)
      .flatMap((f) => f.textes)
      .find((x) => x.t.includes('G2,5') && x.cle?.startsWith('d:'))!;
    const d = retoucherTexte(doc, cable.cle!, { de: cable.t, t: 'XVB posé en 2027' });
    expect(texte(d, cable.cle!)!.t).toBe('XVB posé en 2027');
    const cache = retoucherTexte(doc, cable.cle!, { de: cable.t, cache: true });
    expect(texte(cache, cable.cle!)).toBeUndefined();
    expect(
      feuilles(cache)
        .flatMap((f) => f.caches)
        .map((x) => x.t),
    ).toEqual([cable.t]);
    // Section changée dans l'unifilaire : la vraie section se lit de nouveau.
    const change = (x: DocumentUnipos) => {
      let schema = x.schema;
      parcourir(x.schema, (k) => {
        if (k.type === 'cable') schema = modifierProprietes(schema, k.id, { section: '4' });
      });
      return { ...x, schema };
    };
    for (const x of [d, cache]) expect(texte(change(x), cable.cle!)!.t).toContain('G4');
    expect(retoucherTexte(d, cable.cle!, null).multifilaire).toBeUndefined();
  });

  it('un déplacement tient quand un numéro change ; borne et phase ne se réécrivent pas', () => {
    const renvoi = feuilles(doc)
      .flatMap((f) => f.textes)
      .find((x) => /^vient de \d/.test(x.t))!;
    const d = couperAvant(retoucherTexte(doc, renvoi.cle!, { dx: 3 }), departs[2]!.cle, true);
    expect(texte(d, renvoi.cle!)!.x).toBeCloseTo(renvoi.x + 3, 5);
    const avec: DocumentUnipos = { ...doc, multifilaire: { borniers: true } };
    const borne = feuilles(avec)
      .flatMap((f) => f.textes)
      .find((x) => x.t === 'X1' && x.cle)!;
    expect(borne.verrou).toBe(true);
    expect(texte(retoucherTexte(avec, borne.cle!, { de: 'X1', t: 'X9' }), borne.cle!)!.t).toBe('X1');
    expect(texte(retoucherTexte(avec, borne.cle!, { de: 'X1', cache: true }), borne.cle!)!.t).toBe('X1');
  });

  it('une note suit son départ ; son départ effacé, elle est gardée et signalée', () => {
    const c = (nom: string) => n('disjoncteur', { nomCircuit: nom }, [n('cable', {}, [n('prise')])]);
    const [a, b] = [c('Un'), c('Deux')];
    const avec = (...l: (typeof a)[]) => dossier([n('tableau', {}, l)]);
    const ancre = `d:${b.id}`;
    const note: AjoutMultifilaire = { id: 'x1', ancre, x: 2, y: -20, bas: true, genre: 'texte', texte: 'Vu avec le client' };
    const d = ajouter(avec(a, b), note);
    const place = (x: DocumentUnipos) => objet(x, 'x1').x - objet(x, ancre).x;
    expect(place(d)).toBeCloseTo(2, 5);
    expect(place(ecarterDepart(d, ancre, 10))).toBeCloseTo(2, 5);
    const sans = { ...avec(a), multifilaire: d.multifilaire };
    controler(sans);
    expect(schemaMultifilaire(sans, zoneUtile('A4')).sansPlace.map((x) => x.id)).toEqual(['x1']);
    expect(retirerAjouts(sans, ['x1']).multifilaire).toBeUndefined();
  });

  it('la suite d’un circuit se modifie aussi, et le dossier relu la garde', () => {
    const doc = avecSymboles(lire('src/guides/exemples/maison-dupont-2.unipos'));
    const suite = objets(feuilles(doc)).find((o) => o.genre === 'depart' && o.cle.includes('~'))!;
    const nom = feuilles(doc)
      .flatMap((f) => f.textes)
      .find((x) => x.cle?.startsWith(`${suite.cle}|`) || (x.cle?.startsWith(suite.cle) && x.t.startsWith('A')))!;
    const d = retoucherTexte(couperAvant(doc, suite.cle, true), nom.cle!, { dx: 1, dy: 2 });
    controler(d, 'A4', true);
    const relu = lireTexte(versTexte(d)).document;
    expect(relu.multifilaire).toEqual(d.multifilaire);
    expect(texte(relu, nom.cle!)!.y).toBeCloseTo(nom.y + 2, 5);
    expect(objet(relu, suite.cle).x).toBeLessThan(suite.x + 0.1);
  });

  it('un fichier abîmé ne casse rien', () => {
    expect(lireRetouches('x')).toBeUndefined();
    expect(lireRetouches([1])).toBeUndefined();
    const lu = lireRetouches({
      textes: { a: { dx: 'x', dy: 2 }, b: { dx: 1e9 }, c: { t: 'sans origine' }, d: null, e: { de: 'A', t: 'B', cache: 1 } },
      appareils: { a: Infinity, b: 3, c: '4' },
      ecarts: { a: -5, b: 5 },
      coupures: ['a', 'a', 3],
      ajouts: [
        null,
        { id: 'i', ancre: 'a', x: 1, y: 1, genre: 'texte', texte: ' ' },
        { id: 'i', ancre: 'a', x: 1, y: 1, genre: 'trait', dx: 5, dy: 0, tirets: true },
        { id: 'i', ancre: 'a', x: 1, y: 1, genre: 'cadre', dx: 5, dy: 5 },
      ],
    })!;
    expect(lu).toEqual({
      textes: { a: { dy: 2 }, e: { de: 'A', t: 'B' } },
      appareils: { b: 3 },
      ecarts: { b: 5 },
      coupures: ['a'],
      ajouts: [{ id: 'i', ancre: 'a', x: 1, y: 1, genre: 'trait', dx: 5, dy: 0, tirets: true }],
    });
    expect(nombreRetouches(lu)).toBe(6);
    expect(retouchesDe(doc)).toEqual({});
  });
});
