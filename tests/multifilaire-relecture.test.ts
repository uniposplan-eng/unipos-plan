// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Multifilaire automatique, défauts trouvés à la relecture du 24/12/2026 et corrigés : bobines derrière une horloge,
// phases et tensions, bornes de trop, retouches gardées quand les feuilles changent.

import { describe, expect, it } from 'vitest';
import type { DocumentUnipos, Noeud } from '../src/modele/types';
import { zoneUtile } from '../src/impression/pages';
import { conducteurs, ecrireFils, reseauDe, type Fil } from '../src/multifilaire/conducteurs';
import { schemaMultifilaire, type FeuilleMulti } from '../src/multifilaire/feuilles';
import { deplacerAppareil, retoucherTexte } from '../src/multifilaire/retouches';
import { pousser } from '../src/editeur/RetouchesMultifilaire';
import { lireEtat, modifierDocument } from '../src/editeur/etat';
import { controlerBornes, dossier, n } from './multifilaire-controles';

const TRI: Fil[] = ['L1', 'L2', 'L3', 'N'];
const zone = zoneUtile('A4');
const d = (poles: number, e: Noeud[]) => n('disjoncteur', { poles }, e);
const cable = (nb: number, e: Noeud[]) => n('cable', { nbConducteurs: nb }, e);
const prises = () => d(2, [cable(3, [n('prise')])]);
const relais = (type: string, partie: string, e: Noeud[] = [], repere = '') => n('relais', { type, partie, repere }, e);
const bobine = (repere: string, e: Noeud[] = []) => relais('contacteur', 'bobine', e, repere);
const telerupteur = () => n('bouton-poussoir', {}, [n('relais', { type: 'telerupteur' }, [n('point-lumineux')])]);
const dessiner = (enfants: Noeud[]) => controlerBornes(dossier([n('tableau', {}, enfants)]));
const textes = (f: FeuilleMulti) => f.textes.map((x) => x.t).join(' | ');
const commande = (f: FeuilleMulti[]) => f.find((x) => x.titre.startsWith('Commande'))!;
const fils = (enfants: Noeud[]) => {
  const m = conducteurs(n('origine', {}, [n('tableau', {}, enfants)]), TRI);
  return (x: Noeud) => m.get(x.id)!;
};

describe('commande : ce qui ferme le circuit d’une bobine', () => {
  it('une horloge et trois contacteurs : son contact est dessiné au-dessus des trois bobines en parallèle', () => {
    const t = textes(
      commande(dessiner([prises(), d(2, [relais('horaire', 'complet', [bobine('KM1'), bobine('KM2'), bobine('KM3')])])]).feuilles),
    );
    expect(t).toMatch(/horaire/);
    expect(t.match(/A1 /g)).toHaveLength(3);
    // Aussi quand c'est le seul circuit du tableau.
    const seul = dessiner([d(2, [relais('horaire', 'complet', [bobine('KM1'), bobine('KM2')])])]).feuilles;
    expect(textes(commande(seul))).toMatch(/horaire/);
  });

  it('l’horloge alimente aussi un câble : elle reste en puissance, et la bobine dit qu’elle en vient', () => {
    const f = dessiner([d(2, [relais('horaire', 'complet', [bobine('KM1'), cable(3, [n('point-lumineux')])])]), prises()]).feuilles;
    expect(textes(commande(f))).toMatch(/vient de 2\.\d, Interrupteur horaire/);
  });

  it('bobine en tête de plusieurs circuits : la feuille de puissance dit où est sa commande', () => {
    const f = dessiner([prises(), d(2, [bobine('KM1', [prises(), prises()])]), prises()]).feuilles;
    expect(f.map(textes).join(' | ')).toMatch(/commande : voir \d/);
    const groupe = dessiner([bobine('KM1', [prises(), prises()]), prises()]).feuilles;
    expect(textes(groupe[1]!)).toMatch(/commande : (\| )?voir 3\.0/);
  });

  it('deux bobines l’une derrière l’autre sous une horloge : son contact les commande toutes les deux', () => {
    const f = commande(dessiner([prises(), d(2, [relais('horaire', 'complet', [bobine('KM1', [bobine('KM2')])])])]).feuilles);
    // Chemin de la phase de sa barre à la bobine de KM1 : un contact y laisse un trou dans le fil.
    const b = f.bobines[0]!;
    const phase = f.segments.filter((s) => s.x1 === s.x2 && Math.abs(s.x1 - b.x) < 0.02 && Math.max(s.y1, s.y2) <= b.haut + 0.02);
    let y = b.haut;
    for (const s of phase.sort((p, q) => Math.max(q.y1, q.y2) - Math.max(p.y1, p.y2)))
      if (Math.max(s.y1, s.y2) >= y - 0.02) y = Math.min(y, s.y1, s.y2);
    expect(y, 'fil sans coupure depuis la barre du haut').toBeGreaterThan(21);
  });

  it('bobine, contact du même contacteur, puis télérupteur : ses boutons sont pris après ce contact', () => {
    const contact = relais('contacteur', 'contact', [cable(3, [telerupteur()])], 'KM1');
    const plan = dessiner([d(2, [bobine('KM1', [contact])])])
      .feuilles.at(-1)!
      .textes.map((x) => x.t);
    expect(plan[plan.indexOf('A1 : Bouton-poussoir') - 1]).toBe('KM1, borne 2');
  });

  it('télérupteur sur un circuit à quatre fils : montage pas dessiné, ni en commande ni en puissance', () => {
    const m = dessiner([d(4, [cable(5, [telerupteur()])])]);
    expect(commande(m.feuilles).bobines).toEqual([]);
    // Un seul câble sort du coffret (quatre fils) ; le départ du télérupteur n'est pas certain.
    expect(m.feuilles[1]!.bornes).toHaveLength(4);
  });

  it('beaucoup de bobines sur une même commande : les suivantes à côté, derrière le même contact', () => {
    const bobines = Array.from({ length: 14 }, (_, i) => bobine(`KM${i + 1}`));
    const f = dessiner([d(2, [cable(3, [n('detecteur-mouvement', {}, bobines)])])]).feuilles.filter((x) => x.bobines.length);
    expect(f.map((x) => x.bobines.length)).toEqual([12, 2]);
    for (const x of f) expect(Math.max(...x.bobines.map((b) => b.x))).toBeLessThan(zone.largeur);
    expect(textes(f[1]!)).toMatch(/vient de 3\.\d/);
  });
});

describe('phases et conducteurs', () => {
  it('disjoncteur 3P et câble 5G : trois phases et le neutre, même avec un contacteur entre les deux', () => {
    const prise = () => n('prise', { phases: 3, neutre: true });
    const [seul, avec] = [d(3, [cable(5, [prise()])]), d(3, [relais('contacteur', 'contact', [cable(5, [prise()])], 'KM1')])];
    const p = fils([seul, avec]);
    expect(ecrireFils(p(seul).sortie)).toBe('L1+L2+L3+N');
    expect(ecrireFils(p(avec).sortie)).toBe('L1+L2+L3+N');
  });

  it('contacteur sur deux phases et le neutre : la deuxième phase est coupée aussi', () => {
    const km = relais('contacteur', 'contact', [prises(), prises()], 'KM1');
    const coffret = n('cable', { nbConducteurs: 3, terre: false }, [n('tableau', {}, [km])]);
    const p = fils([d(4, [coffret])]);
    expect(ecrireFils(p(km).entree)).toBe('L1+L2+N');
    expect(ecrireFils(p(km.enfants[1]!).sortie)).toBe('L2+N');
    expect(p(km).coupes).toContain('L2');
  });

  it('barres sans marque derrière chaque différentiel, dans le même coffret : la répartition continue', () => {
    const c = [1, 2, 3].map(() => prises());
    const p = fils(c.map((x) => n('differentiel', { poles: 4 }, [n('tableau', {}, [x])])));
    expect(c.map((x) => ecrireFils(p(x).sortie))).toEqual(['L1+N', 'L2+N', 'L3+N']);
  });

  it('tension écrite à la main : lue juste, et demandée quand elle se lit de deux façons', () => {
    for (const x of ['3x400V N', '3 × 400 V + Neutre', '3x400V+N+PE', '3 × 230/400 V + N', '3N400 V', '3x400V + NPE'])
      expect(reseauDe(x), x).toEqual(TRI);
    for (const x of ['3 x 400 V sans neutre', '3x400V TN-S']) expect(reseauDe(x), x).toEqual(['L1', 'L2', 'L3']);
    for (const x of ['230V+N', '1x230V+N 40A', '230 V + neutre ~ 50 Hz']) expect(reseauDe(x), x).toEqual(['L1', 'N']);
    for (const x of ['230/400 V + N', '3 x 230/400 V', '400 V + N', '400V 3+N', '3x400V + PEN', '3P+N 400V'])
      expect(reseauDe(x), x).toBeNull();
  });
});

describe('bornes et retouches', () => {
  it('un câble qui se partage en deux dehors : seulement les bornes du premier', () => {
    const m = dessiner([prises(), d(2, [cable(3, [cable(3, [n('prise')]), cable(3, [n('prise')])])])]);
    expect(m.feuilles.flatMap((f) => f.bornes.map((b) => b.nom))).toEqual(['X1:1', 'X1:2', 'X1:3', 'X1:4']);
  });

  it('note posée sur la feuille de suite : toujours dessinée après l’ajout d’un circuit au début', () => {
    const circuits = Array.from({ length: 14 }, prises);
    const tableau = n('tableau', {}, circuits);
    const doc = dossier([tableau]);
    const ancre = schemaMultifilaire(doc, zone).feuilles[2]!.objets.find((o) => o.genre === 'feuille')!.cle;
    const multifilaire = { retouches: { ajouts: [{ id: 'x1', ancre, x: 200, y: 60, genre: 'texte' as const, texte: 'Vu' }] } };
    expect(schemaMultifilaire({ ...doc, multifilaire }, zone).sansPlace).toEqual([]);
    const plus = { ...doc, schema: { ...doc.schema, enfants: [{ ...tableau, enfants: [prises(), ...circuits] }] } };
    expect(schemaMultifilaire({ ...plus, multifilaire }, zone).sansPlace).toEqual([]);
    // Un titre déplacé de cette feuille le reste, et « Comme le programme » le remet.
    const titre = (x: DocumentUnipos) => schemaMultifilaire(x, zone).feuilles[2]!.textes.find((k) => k.t.startsWith('Puissance'))!;
    const deplace = { ...plus, multifilaire: retoucherTexte(doc, titre(doc).cle!, { dx: 9 }).multifilaire };
    expect(titre(deplace).x).toBeCloseTo(titre(plus).x + 9, 5);
    expect(titre(retoucherTexte(deplace, titre(deplace).cle!, null)).x).toBeCloseTo(titre(plus).x, 5);
  });

  it('note d’un ancien dossier sur une feuille qui n’existe plus : elle va au départ juste avant', () => {
    const horloge = relais('horaire', 'complet', [bobine('KM1'), bobine('KM2')]);
    const doc = dossier([n('tableau', {}, [prises(), d(2, [horloge])])]);
    const note = (id: string, ancre: string) => ({ id, ancre, x: 2, y: 60, genre: 'texte' as const, texte: 'Vu' });
    const ajouts = [note('a', `f:${horloge.id}`), note('b', `d:${horloge.enfants[0]!.id}`), note('c', `l:${horloge.enfants[1]!.id}`)];
    const m = schemaMultifilaire({ ...doc, multifilaire: { retouches: { ajouts } } }, zone);
    expect(m.sansPlace).toEqual([]);
    expect(m.feuilles.flatMap((f) => f.textes.filter((x) => x.t === 'Vu'))).toHaveLength(3);
  });

  it('deux alimentations sans tableau : chaque plan des bornes dit de quelle feuille il parle', () => {
    const m = controlerBornes(dossier([d(2, [prises(), prises()]), d(2, [prises(), prises()])]));
    expect(m.feuilles.slice(-2).map((f) => f.titre)).toEqual(['Plan des bornes : feuille 2', 'Plan des bornes : feuille 4']);
  });

  it('appareil en butée parce que la place a diminué : il repart dès qu’on le pousse', () => {
    const [cle, contacteur] = ['p:x', (e: Noeud[]) => relais('contacteur', 'contact', e, 'KM1')];
    const doc = (suite: (e: Noeud[]) => Noeud[]): DocumentUnipos =>
      deplacerAppareil(dossier([n('tableau', {}, [{ ...d(2, suite([cable(3, [n('prise')])])), id: 'x' }, prises()])]), cle, 30);
    const voir = (x: DocumentUnipos) => {
      const m = schemaMultifilaire(x, zone);
      return { m, o: m.feuilles.flatMap((f) => f.objets).find((o) => o.cle === cle)! };
    };
    // Seul sur son fil, 30 mm plus bas : permis. Un contacteur ajouté derrière prend la place : il s'arrête à ce voisin.
    expect(voir(doc((e) => e)).o.max).toBeGreaterThan(0);
    const apres = doc((e) => [contacteur(e)]);
    const avant = voir(apres);
    expect(avant.o.max).toBeCloseTo(0, 5);
    modifierDocument(() => apres);
    pousser(avant.m, { genre: 'appareil', cle }, 0, -5, apres.multifilaire!.retouches!);
    expect(voir(lireEtat().document).o.y).toBeCloseTo(avant.o.y - 5, 1);
  });
});
