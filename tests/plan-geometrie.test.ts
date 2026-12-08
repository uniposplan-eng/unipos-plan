// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Plan de position : géométrie (murs ronds, aimantation, choix au clic) et dessin.

import { describe, expect, it } from 'vitest';
import type { ElementPlan } from '../src/modele/plan';
import { nouvellePage } from '../src/modele/plan';
import {
  aimanterGrille,
  tournerElementAutour,
  arcDeMur,
  distance,
  distanceElement,
  droit,
  extremiteProche,
  flechePar,
  longueurMur,
  murProche,
  projeterSurMur,
  sommetArc,
  type Mur,
} from '../src/plan/geometrie';
import { echelleAutomatique, echellePage, elementsVersSvg, texteCote } from '../src/plan/rendu';
import { elementOutil, mesures } from '../src/plan/CanevasPlan';
import { iconeOutil, NOMS_OUTILS } from '../src/plan/outils';
import type { OutilPlan, ReglagesOutils } from '../src/plan/etat-plan';

const P = (x: number, y: number) => ({ x, y });
const mur = (x1: number, y1: number, x2: number, y2: number, fleche = 0): Mur => ({
  id: `${x1},${y1}`,
  type: 'mur',
  p1: P(x1, y1),
  p2: P(x2, y2),
  epaisseur: 100,
  fleche,
});

describe('murs ronds', () => {
  it('un demi-cercle : rayon = moitié de la corde, centre au milieu', () => {
    const arc = arcDeMur(P(0, 0), P(2000, 0), 1000)!;
    expect(arc.rayon).toBeCloseTo(1000);
    expect(arc.centre.x).toBeCloseTo(1000);
    expect(arc.centre.y).toBeCloseTo(0);
    expect(longueurMur(P(0, 0), P(2000, 0), 1000)).toBeCloseTo(Math.PI * 1000);
  });

  it('flèche positive = bombé à gauche du sens de dessin (vers le haut pour un mur dessiné vers la droite)', () => {
    expect(sommetArc(P(0, 0), P(2000, 0), 300).y).toBeCloseTo(-300);
  });

  it('le 3e clic ou la poignée donnent la flèche : distance régulière à la corde', () => {
    // Sur la médiatrice, le sommet du bombé est sous la souris.
    const r = Math.hypot(1000, 500);
    const f = flechePar(P(0, 0), P(2000, 0), P(1000, 500 - r));
    expect(f).toBeCloseTo(r - 500);
    expect(sommetArc(P(0, 0), P(2000, 0), f).y).toBeCloseTo(500 - r);
    // Grand arc possible, et de l'autre côté du mur la flèche change de signe.
    expect(arcDeMur(P(0, 0), P(2000, 0), flechePar(P(0, 0), P(2000, 0), P(1000, -1500)))!.grand).toBe(true);
    expect(flechePar(P(0, 0), P(2000, 0), P(1000, 400))).toBeLessThan(0);
    // Près d'un bout du mur, un petit mouvement ne change que peu la flèche.
    const pres = flechePar(P(0, 0), P(2000, 0), P(50, -300));
    const apres = flechePar(P(0, 0), P(2000, 0), P(50, -310));
    expect(Math.abs(apres - pres)).toBeCloseTo(10);
  });

  it('distance au mur rond mesurée sur l’arc', () => {
    const m = mur(0, 0, 2000, 0, 1000);
    expect(distanceElement(P(1000, -1000), m)).toBeCloseTo(0);
    expect(distanceElement(P(1000, -1200), m)).toBeCloseTo(150);
    expect(distanceElement(P(1000, 0), m)).toBeCloseTo(950);
  });
});

describe('aimantation', () => {
  it('grille, horizontal/vertical parfait, extrémité de mur, mur le plus proche', () => {
    expect(aimanterGrille(P(149, 251), 100)).toEqual(P(100, 300));
    expect(droit(P(1000, 80), P(0, 0))).toEqual(P(1000, 0));
    expect(droit(P(80, 1000), P(0, 0))).toEqual(P(0, 1000));
    const murs = [mur(0, 0, 4000, 0), mur(4000, 0, 4000, 3000)];
    expect(extremiteProche(P(3950, 40), murs, 100)).toEqual(P(4000, 0));
    expect(extremiteProche(P(3000, 40), murs, 100)).toBeNull();
    const proche = murProche(P(2000, 30), murs, 100)!;
    expect(proche.mur).toBe(murs[0]);
    expect(proche.projection.point).toEqual(P(2000, 0));
  });
});

describe('choix au clic', () => {
  it('une porte battante se prend aussi par son battant', () => {
    const porte: ElementPlan = {
      id: 'p',
      type: 'porte',
      p1: P(0, 0),
      p2: P(900, 0),
      epaisseur: 100,
      modele: 'pivotante',
      sens: 'droite',
      retournee: false,
    };
    expect(distanceElement(P(450, -400), porte)).toBe(0);
    expect(distanceElement(P(450, 400), porte)).toBeGreaterThan(300);
    expect(distanceElement(P(450, 400), { ...porte, retournee: true })).toBe(0);
  });

  it('une zone se prend par l’intérieur, même tournée', () => {
    const z: ElementPlan = {
      id: 'z',
      type: 'zone',
      centre: P(0, 0),
      largeur: 2000,
      hauteur: 200,
      angle: 90,
      couleur: '#ccc',
      transparence: 50,
    };
    expect(distanceElement(P(0, 900), z)).toBe(0);
    expect(distanceElement(P(900, 0), z)).toBeCloseTo(800);
  });
});

describe('outils', () => {
  const r: ReglagesOutils = {
    epaisseurMur: 200,
    largeurEscalier: 900,
    modelePorte: 'coulissante',
    sensPorte: 'gauche',
    largeurPorte: 0,
    couleurLigne: '#ff0000',
    epaisseurLigne: 0.5,
    couleurZone: '#00ff00',
    transparenceZone: 40,
    tailleTexte: 3,
    texte: 'Salon',
    uniteCote: 'cm',
    avecUniteCote: true,
  };

  it('porte de largeur standard : même largeur quel que soit le tracé', () => {
    const mur = { id: 'm', type: 'mur', p1: P(0, 0), p2: P(3000, 0), epaisseur: 100, fleche: 0 } as const;
    const std = { ...r, largeurPorte: 830 };
    expect(elementOutil('porte', [P(1000, 0), P(1950, 0)], std, mur)).toMatchObject({ p1: P(1000, 0), p2: P(1830, 0) });
    expect(elementOutil('porte', [P(1000, 0), P(400, 0)], std, mur)).toMatchObject({ p2: P(170, 0) });
    expect(elementOutil('porte', [P(1000, 0), P(1950, 0)], r, mur)).toMatchObject({ p2: P(1950, 0) });
  });

  it('chaque outil crée son élément avec les réglages choisis', () => {
    expect(elementOutil('mur', [P(0, 0), P(3000, 0)], r)).toMatchObject({ type: 'mur', epaisseur: 200, fleche: 0 });
    expect(
      elementOutil('porte', [P(0, 0), P(900, 0)], r, { id: 'm', type: 'mur', p1: P(0, 0), p2: P(3000, 0), epaisseur: 100, fleche: 0 }),
    ).toMatchObject({
      type: 'porte',
      epaisseur: 100,
      modele: 'coulissante',
      sens: 'gauche',
    });
    expect(elementOutil('rectangle', [P(1000, 2000), P(0, 0)], r)).toMatchObject({ centre: P(500, 1000), largeur: 1000, hauteur: 2000 });
    expect(elementOutil('zone', [P(0, 0), P(10, 10)], r)).toMatchObject({ couleur: '#00ff00', transparence: 40 });
    expect(elementOutil('cote', [P(0, 0), P(4000, 0), P(2000, -500)], r)).toMatchObject({ decalage: 500, unite: 'cm', avecUnite: true });
    expect(elementOutil('texte', [P(5, 5)], r)).toMatchObject({ texte: 'Salon', taille: 3 });
    expect(elementOutil('escalier-tournant', [P(0, 0), P(0, 800)], r)).toMatchObject({ rayon: 800 });
    expect(elementOutil('mur', [P(0, 0)], r)).toBeNull();
  });

  it('chaque outil a un nom et une icône dessinée', () => {
    for (const o of Object.keys(NOMS_OUTILS) as OutilPlan[]) expect(iconeOutil(o)).toMatch(/^<svg[^>]*>.+<\/svg>$/s);
  });

  it('mesures de la barre d’état', () => {
    expect(mesures(mur(0, 0, 0, 3000))).toEqual({ largeur: 100, longueur: 3000, angle: 90, diametre: undefined });
    expect(mesures(mur(0, 0, 2000, 0, 1000)).diametre).toBeCloseTo(2000);
  });
});

describe('dessin et échelle', () => {
  it('styles de cote : 1000, 100, 1,00 avec ou sans unité ; valeur fixe', () => {
    const c = {
      id: 'c',
      type: 'cote' as const,
      p1: P(0, 0),
      p2: P(3450, 0),
      decalage: 0,
      unite: 'mm' as const,
      avecUnite: false,
      valeurFixe: '',
    };
    expect(texteCote(c)).toBe('3450');
    expect(texteCote({ ...c, unite: 'cm', avecUnite: true })).toBe('345cm');
    expect(texteCote({ ...c, unite: 'm' })).toBe('3,45');
    expect(texteCote({ ...c, valeurFixe: '± 3 m' })).toBe('± 3 m');
  });

  it('échelle automatique : le plan remplit la feuille, A3 plus grand qu’A4', () => {
    expect(echelleAutomatique(null)).toBe(50);
    // 12 m × 7 m : la hauteur limite, 7000 / 155 × 1,02 = 46,1 → 1:47.
    expect(echelleAutomatique({ x: 0, y: 0, l: 12000, h: 7000 })).toBe(47);
    // 20 m × 8 m : 1:74 en A4, 1:51 en A3 (avant : 1:75 dans les deux cas).
    expect(echelleAutomatique({ x: 0, y: 0, l: 20000, h: 8000 })).toBe(74);
    expect(echelleAutomatique({ x: 0, y: 0, l: 20000, h: 8000 }, 'A3')).toBe(51);
    expect(echelleAutomatique({ x: 0, y: 0, l: 3000, h: 2000 })).toBe(14);
    const page = { ...nouvellePage(), echelle: { automatique: false, valeur: 100, hauteurSymboles: 5 } };
    expect(echellePage(page)).toBe(100);
  });

  it('les murs sont dessinés en deux passes (contour, puis gris), reliés bout à bout, et le texte est échappé', () => {
    const svg = elementsVersSvg(
      [mur(0, 0, 1000, 0), mur(1000, 0, 1000, 1000), { id: 't', type: 'texte', position: P(0, 0), texte: 'A<B', taille: 2, angle: 0 }],
      { k: 50 },
    );
    // Deux murs bout à bout : un seul tracé, coin taillé en onglet (rien ne dépasse d'un angle en biais).
    const contours = [...svg.matchAll(/stroke="#262626"/g)].length;
    expect(contours).toBe(1);
    expect(svg).toContain('M0,0L1000,0L1000,1000');
    expect(svg).toContain('stroke-linejoin="miter"');
    expect(svg.indexOf('#c3c3c3')).toBeGreaterThan(svg.lastIndexOf('#262626'));
    expect(svg).toContain('A&lt;B');
    expect(distance(P(0, 0), P(3, 4))).toBe(5);
  });
});

describe('ouverture dans un mur rond', () => {
  it('la porte se pose sur l’arc et en suit l’arrondi', () => {
    const mur: Mur = { id: 'm', type: 'mur', p1: P(0, 0), p2: P(6000, 0), epaisseur: 200, fleche: -1500 };
    const arc = arcDeMur(mur.p1, mur.p2, mur.fleche)!;
    const a = projeterSurMur(P(1500, 1200), mur).point;
    const b = projeterSurMur(P(2400, 1200), mur).point;
    for (const q of [a, b]) expect(distance(q, arc.centre)).toBeCloseTo(arc.rayon, 6);
    expect(murProche(P(1500, 1200), [mur], 300)).toBeNull();
    expect(murProche(P(1500, 1200), [mur], 300, true)?.mur).toBe(mur);
    const r = { epaisseurMur: 100, modelePorte: 'pivotante', sensPorte: 'droite', largeurEscalier: 900 } as unknown as ReglagesOutils;
    const porte = elementOutil('porte', [a, b], r, mur)!;
    expect(porte).toMatchObject({ type: 'porte', epaisseur: 200 });
    // Même cercle que le mur : l'arc de la porte a le même rayon.
    expect(arcDeMur(a, b, (porte as { fleche: number }).fleche)!.rayon).toBeCloseTo(arc.rayon, 3);
    expect(elementsVersSvg([mur, porte], { k: 30, transparent: false })).toContain('M1504.78,1189.01A3750,3750');
  });

  it('tourne toute une sélection autour d’un point (poignée ronde du plan)', () => {
    const c = { x: 1000, y: 1000 };
    const mur: ElementPlan = { id: 'm', type: 'mur', p1: { x: 0, y: 1000 }, p2: { x: 2000, y: 1000 }, epaisseur: 200, fleche: 0 };
    const m = tournerElementAutour(mur, c, 90) as typeof mur;
    expect(m.p1.x).toBeCloseTo(1000, 6);
    expect(m.p1.y).toBeCloseTo(0, 6);
    expect(m.p2.y).toBeCloseTo(2000, 6);
    const t: ElementPlan = { id: 't', type: 'texte', position: { x: 2000, y: 1000 }, texte: 'Cave', taille: 2, angle: 300 };
    const t2 = tournerElementAutour(t, c, 90) as typeof t;
    expect(t2.position.x).toBeCloseTo(1000, 6);
    expect(t2.position.y).toBeCloseTo(2000, 6);
    expect(t2.angle).toBe(30);
  });
});
