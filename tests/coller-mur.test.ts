// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Collage au mur (demande du 22/12/2026) : le dessin du symbole touche exactement la face du mur, du
// côté où on l'amène, quels que soient le mur, le symbole, sa taille et le geste.

import { describe, expect, it } from 'vitest';
import { creerNoeud } from '../src/modele/document';
import type { Point, SymbolePlace } from '../src/modele/plan';
import { collerAuMur, contactMur, contoursMur, garderPlace, mursTouches, recollerAuxMurs, resterContreLeMur } from '../src/plan/coller';
import { ajouter, direction, fois, gauche, projeterSurMur, type Mur } from '../src/plan/geometrie';
import { dessinerPose, ecarterLeLongDuMur, estMural, pointsEncre, serecouvrent, type Placable } from '../src/plan/symboles-plan';

const F = 50;
const mur = (id: string, p1: Point, p2: Point, epaisseur: number, fleche = 0): Mur =>
  ({ id, type: 'mur', p1, p2, epaisseur, fleche }) as unknown as Mur;
const placable = (type: string, proprietes: Record<string, unknown> = {}): Placable => {
  const noeud = creerNoeud(type, proprietes);
  return { noeud, circuit: '', nombre: 1, mural: estMural(noeud), libre: true };
};
const pose = (p: Placable, plus: Partial<SymbolePlace> = {}): SymbolePlace => ({
  id: 's',
  noeudId: p.noeud.id,
  position: { x: 0, y: 0 },
  rotation: 0,
  texte: 'auto',
  miroirH: false,
  miroirV: false,
  couleur: '',
  verrouille: false,
  ...plus,
});
const SYMBOLES: readonly (readonly [string, Record<string, unknown>?])[] = [
  ['prise'],
  ['prise', { terre: false, enfant: true, nombre: 4 }],
  ['prise', { semiEtanche: true, nombre: 2 }],
  ['prise-data', { texte: 'RJ45' }],
  ['interrupteur'],
  ['interrupteur', { type: 'va-et-vient' }],
  ['interrupteur', { type: 'permutateur' }],
  ['interrupteur', { type: 'double-allumage' }],
  ['bouton-poussoir'],
  ['point-lumineux', { applique: true }],
  ['camera'],
  ['parlophone'],
  ['source-sonore'],
  ['tableau'],
  ['compteur'],
  ['centrale', { systeme: 'alarme' }],
  ['appareil'],
];

/** Écart (mm) entre le trait le plus proche et sa place contre la face du mur, du côté `n` (interrupteur, bouton : un petit jour). */
function ecart(s: SymbolePlace, p: Placable, m: Mur, n: Point): number {
  const o = projeterSurMur(s.position, m).point;
  const e = Math.min(...pointsEncre(s, p, F).map((q) => (q.x - o.x) * n.x + (q.y - o.y) * n.y));
  return e - m.epaisseur / 2 - contactMur(p) * F * (s.taille ?? 1);
}

describe('collage au mur', () => {
  it('touche la face, du côté visé : épaisseurs, sens du mur, tailles, tous les symboles', () => {
    const fautes: string[] = [];
    const tous = SYMBOLES.map(([type, proprietes]) => [type, placable(type, proprietes)] as const);
    for (const epaisseur of [50, 100, 200, 340, 400])
      for (const angle of [0, 27.3, 45, 90, 133, 180, 270])
        for (const [type, p] of tous)
          for (const taille of [0.6, 1, 1.7])
            for (const cote of [1, -1])
              for (const loin of [0.1, epaisseur / 2 - 1, epaisseur / 2 + 120]) {
                const r = (angle * Math.PI) / 180;
                const m = mur('m', { x: 0, y: 0 }, { x: 6000 * Math.cos(r), y: 6000 * Math.sin(r) }, epaisseur);
                const n = fois(gauche(direction(m.p1, m.p2)), cote);
                const vise = ajouter(fois(m.p2, 0.5), fois(n, loin));
                // La grille a ramené la place sur l'axe du mur : le côté vient du pointeur.
                const s = collerAuMur({
                  place: pose(p, { taille }),
                  placable: p,
                  f: F,
                  murs: [m],
                  vise,
                  long: fois(m.p2, 0.5),
                  tolerance: 250,
                });
                const e = s ? ecart(s, p, m, n) : NaN;
                if (!(Math.abs(e) < 0.05)) fautes.push(`${type} ép ${epaisseur} angle ${angle} taille ${taille} côté ${cote} : ${e}`);
              }
    expect(fautes.slice(0, 10)).toEqual([]);
  }, 20_000);

  it('le contour dessiné d’une prise commence à la face du mur (contrôle indépendant)', () => {
    const m = mur('m', { x: 0, y: 0 }, { x: 4000, y: 0 }, 200);
    const p = placable('prise');
    const s = collerAuMur({ place: pose(p), placable: p, f: F, murs: [m], vise: { x: 2000, y: 180 }, tolerance: 250 })!;
    expect(s.rotation).toBe(90);
    expect(Math.min(...dessinerPose(s, p, F, '')!.coins.map((c) => c.y))).toBeCloseTo(100 + 6.25, 1);
  });

  it('interrupteurs, boutons et carrés : un petit jour de 4 cm à 1:50 devant le mur ; les autres le touchent', () => {
    const m = mur('m', { x: 0, y: 0 }, { x: 4000, y: 0 }, 200);
    const avecJour = ['interrupteur', 'bouton-poussoir', 'parlophone', 'tableau', 'compteur', 'centrale', 'appareil'];
    for (const [type, proprietes] of SYMBOLES) {
      const p = placable(type, proprietes);
      const s = collerAuMur({ place: pose(p), placable: p, f: F, murs: [m], vise: { x: 2000, y: 180 }, tolerance: 250 })!;
      const jour = Math.min(...pointsEncre(s, p, F).map((q) => q.y)) - 100 - 6.25;
      expect(jour, type).toBeCloseTo(avecJour.includes(type) ? 40 : 0, 1);
    }
    // Ancien interrupteur collé sans jour : reconnu contre son mur à toutes les échelles, un clic lui donne son jour.
    const p = placable('interrupteur');
    for (const f of [20, 50, 100, 200]) {
      const s = collerAuMur({ place: pose(p), placable: p, f, murs: [m], vise: { x: 2000, y: 180 }, tolerance: 250 })!;
      const ancien = { ...s, position: { x: s.position.x, y: s.position.y - 0.8 * f } };
      expect(mursTouches(ancien, p, f, [m])).toHaveLength(1);
      expect(recollerAuxMurs([ancien], () => p, f, [m])[0]!.position.y).toBeCloseTo(s.position.y, 1);
    }
  });

  it('carrés (coffret, centrale, appareil) : le même petit jour ; avec sa prise, l’appareil touche le mur', () => {
    const m = mur('m', { x: 0, y: 0 }, { x: 4000, y: 0 }, 100);
    const jour = (p: Placable) => {
      const place = collerAuMur({ place: pose(p), placable: p, f: F, murs: [m], vise: { x: 2000, y: 300 }, tolerance: 1000 })!;
      return Math.min(...pointsEncre(place, p, F).map((q) => q.y)) - 50;
    };
    const avecPrise = placable('prise');
    avecPrise.noeud.enfants = [creerNoeud('appareil', { type: 'hotte' })];
    for (const p of [placable('tableau'), placable('centrale', { systeme: 'alarme' }), placable('appareil', { type: 'hotte' })])
      expect(jour(p), p.noeud.type).toBeGreaterThan(35);
    expect(jour(avecPrise)).toBeLessThan(10);
  });

  it('carré dans un coin : son petit jour devant les deux murs, en un seul passage', () => {
    const murs = [mur('a', { x: 0, y: 0 }, { x: 4000, y: 0 }, 100), mur('b', { x: 0, y: 0 }, { x: 0, y: 4000 }, 100)];
    const p = placable('appareil', { type: 'ventilateur' });
    const [e0x, e0y] = [0, 1].map((i) => Math.min(...pointsEncre(pose(p), p, F).map((q) => (i ? q.y : q.x)))) as [number, number];
    const s = pose(p, { position: { x: 52 - e0x, y: 52 - e0y } });
    const [n] = recollerAuxMurs(
      [s],
      () => p,
      F,
      murs,
      () => undefined,
    );
    const encre = pointsEncre(n!, p, F);
    expect(Math.min(...encre.map((q) => q.x)) - 50).toBeGreaterThan(35);
    expect(Math.min(...encre.map((q) => q.y)) - 50).toBeGreaterThan(35);
  });

  it('piquet et liaison équipotentielle : leur trait est dessiné ; le nom suit la taille', () => {
    for (const type of ['terre', 'liaison-equipotentielle']) {
      const p = placable(type);
      const encre = pointsEncre(pose(p), p, 1);
      // Le trait part de l'entrée (à gauche du dessin non tourné), au milieu de la hauteur.
      const gauche = Math.min(...encre.map((q) => q.x));
      expect(encre.filter((q) => Math.abs(q.y) < 0.01 && q.x < gauche + 1.5).length, type).toBeGreaterThan(5);
      const nom = (taille: number) => Number(/font-size="([\d.]+)"/.exec(dessinerPose(pose(p, { taille }), p, F, 'Piquet')!.svg)![1]);
      expect(nom(0.7) / nom(1)).toBeCloseTo(0.7, 2);
    }
  });

  it('coffret et compteur à plat le long du mur, lisibles', () => {
    const p = placable('tableau');
    for (const [p2, rotation] of [
      [{ x: 4000, y: 0 }, 0],
      [{ x: 0, y: 4000 }, 270],
    ] as const)
      for (const c of [1, -1]) {
        const m = mur('m', { x: 0, y: 0 }, p2, 200);
        const vise = ajouter(fois(p2, 0.5), fois(gauche(direction(m.p1, p2)), c * 150));
        expect(collerAuMur({ place: pose(p), placable: p, f: F, murs: [m], vise, tolerance: 250 })!.rotation).toBe(rotation);
      }
  });

  it('coin de pièce : jamais dans le mur d’à côté, du bon côté d’un T', () => {
    const fautes: string[] = [];
    for (const epaisseur of [100, 300])
      for (const incline of [0, 500, -500]) {
        const murs = [
          mur('a', { x: 0, y: 0 }, { x: 5000, y: 0 }, 200),
          mur('b', { x: 2500, y: 0 }, { x: 2500 + incline, y: 3000 }, epaisseur),
        ];
        for (const [type, proprietes] of SYMBOLES)
          for (const cote of [1, -1]) {
            const p = placable(type, proprietes);
            const vise = { x: 2500 + cote * (epaisseur / 2 + 60), y: 115 };
            const s = collerAuMur({ place: pose(p), placable: p, f: F, murs, vise, tolerance: 250 })!;
            const encre = pointsEncre(s, p, F);
            const xs = encre.map((q) => q.x);
            const milieu = (Math.min(...xs) + Math.max(...xs)) / 2;
            if (Math.sign(milieu - 2500) !== cote) fautes.push(`${type} de l'autre côté`);
            for (const m of murs)
              for (const c of contoursMur(m))
                for (const q of encre)
                  if (
                    serecouvrent(
                      [q, q, q, q].map((x, i) => ({ x: x.x + (i % 2), y: x.y + (i > 1 ? 1 : 0) })),
                      c,
                      -2,
                    )
                  ) {
                    fautes.push(`${type} dans le mur ${m.id} (${epaisseur}, ${incline}, ${cote})`);
                    break;
                  }
          }
      }
    expect([...new Set(fautes)]).toEqual([]);
  });

  it('mur rond : touche des deux côtés', () => {
    const m = mur('m', { x: 0, y: 0 }, { x: 4000, y: 0 }, 200, 1200);
    for (const loin of [250, -250]) {
      const sommet = projeterSurMur({ x: 2000, y: -5000 }, m).point.y < 0 ? -1200 : 1200;
      const p = placable('prise', { nombre: 3 });
      const s = collerAuMur({ place: pose(p), placable: p, f: F, murs: [m], vise: { x: 2000, y: sommet + loin }, tolerance: 250 })!;
      const bords = pointsEncre(s, p, F).map((q) => Math.abs(projeterSurMur(q, m).distance) - 100);
      expect(Math.min(...bords)).toBeCloseTo(6.25, 0);
      expect(Math.sign(s.position.y - sommet)).toBe(Math.sign(loin));
    }
  });

  describe('glissement', () => {
    const murs = [mur('haut', { x: 0, y: 0 }, { x: 5000, y: 0 }, 200), mur('droite', { x: 5000, y: 0 }, { x: 5000, y: 4000 }, 100)];
    const p = placable('prise');
    const avant = collerAuMur({ place: pose(p), placable: p, f: F, murs, vise: { x: 2000, y: 150 }, tolerance: 250 })!;
    const glisser = (q: Placable, a: SymbolePlace, depart: Point, vecteur: Point) =>
      collerAuMur({
        place: { ...a, position: ajouter(a.position, vecteur) },
        placable: q,
        f: F,
        murs,
        vise: ajouter(depart, vecteur),
        long: ajouter(a.position, vecteur),
        tolerance: 250,
        avant: { place: a, vecteur },
      });

    it('le long du mur, tenu par le bout : il reste collé et avance d’autant', () => {
      const s = glisser(p, avant, { x: 2000, y: 400 }, { x: 700, y: 30 })!;
      expect(s.position.x - avant.position.x).toBeCloseTo(700);
      expect(s.position.y).toBeCloseTo(avant.position.y);
    });

    it('de l’autre côté du mur quand le pointeur y passe, pas avant', () => {
      expect(glisser(p, avant, { x: 2000, y: 130 }, { x: 0, y: -100 })!.rotation).toBe(90);
      expect(glisser(p, avant, { x: 2000, y: 130 }, { x: 0, y: -280 })!.rotation).toBe(270);
    });

    it('à travers son mur puis loin de lui : il ne reste pas accroché', () => {
      expect(glisser(p, avant, { x: 2000, y: 200 }, { x: 0, y: -1500 })).toBeNull();
      expect(glisser(p, avant, { x: 2000, y: 200 }, { x: 0, y: 1500 })).toBeNull();
    });

    it('sur un autre mur : le milieu du dessin suit le geste', () => {
      const s = glisser(p, avant, { x: 2000, y: 200 }, { x: 2900, y: 1500 })!;
      expect(s.rotation).toBe(180);
      const ys = pointsEncre(s, p, F).map((q) => q.y);
      const y0 = pointsEncre(avant, p, F).map((q) => q.y);
      expect((Math.min(...ys) + Math.max(...ys)) / 2).toBeCloseTo((Math.min(...y0) + Math.max(...y0)) / 2 + 1500, 0);
    });

    it('un interrupteur garde son sens à l’écran, un coffret posé à plat le reste', () => {
      const i = placable('interrupteur');
      const a = collerAuMur({ place: pose(i, { orientation: 180 }), placable: i, f: F, murs, vise: { x: 2000, y: 150 }, tolerance: 250 })!;
      const s = glisser(i, a, { x: 2000, y: 200 }, { x: 2900, y: 1500 })!;
      expect((s.rotation + (s.orientation ?? 0)) % 360).toBeCloseTo((a.rotation + (a.orientation ?? 0)) % 360);
      const t = placable('tableau');
      const debout = resterContreLeMur(pose(t), { ...pose(t), rotation: 0, position: { x: 1500, y: 170 } }, t, F, murs);
      const pris = glisser(t, debout, { x: 1500, y: 170 }, { x: 600, y: 0 })!;
      expect(pris.rotation).toBe(0);
    });

    it('un coffret posé dans un coin, contre deux murs, garde son sens', () => {
      const t = placable('tableau');
      for (const rotation of [0, 270]) {
        const l = rotation ? 65 : 250;
        const h = rotation ? 250 : 65;
        const a = pose(t, { rotation, position: { x: 4950 - l - 10, y: 100 + h + 10 } });
        expect(mursTouches(a, t, F, murs)).toHaveLength(2);
        for (const vecteur of [
          { x: 0, y: 0 },
          { x: -300, y: 0 },
          { x: 0, y: 300 },
        ])
          expect(glisser(t, a, a.position, vecteur)!.rotation % 180).toBe(rotation % 180);
      }
    });
  });

  it('tourné, retourné ou agrandi : il touche encore son mur ; loin d’un mur, rien ne bouge', () => {
    const m = mur('m', { x: 0, y: 0 }, { x: 4000, y: 0 }, 200);
    for (const [type, proprietes] of SYMBOLES) {
      const p = placable(type, proprietes);
      const s = collerAuMur({ place: pose(p), placable: p, f: F, murs: [m], vise: { x: 2000, y: 150 }, tolerance: 250 })!;
      for (const change of [{ rotation: s.rotation + 90 }, { taille: 0.6 }, { taille: 2 }, { miroirH: true }, { orientation: 35 }]) {
        const r = resterContreLeMur(s, { ...s, ...change }, p, F, [m]);
        expect(Math.abs(ecart(r, p, m, { x: 0, y: 1 }))).toBeLessThan(0.05);
      }
      const loin = { ...s, position: { x: 2000, y: 1500 } };
      expect(resterContreLeMur(loin, { ...loin, taille: 2 }, p, F, [m]).position).toEqual(loin.position);
      expect(mursTouches(loin, p, F, [m])).toEqual([]);
    }
  });

  it('posé un peu au-delà du bout du mur : un petit geste ne le fait pas sauter', () => {
    const m = mur('m', { x: 0, y: 0 }, { x: 4000, y: 0 }, 200);
    for (const [type, proprietes] of SYMBOLES) {
      const p = placable(type, proprietes);
      const s = collerAuMur({ place: pose(p), placable: p, f: F, murs: [m], vise: { x: 4000, y: 150 }, tolerance: 250 })!;
      const dehors = { ...s, position: { x: s.position.x + 140, y: s.position.y } };
      const rien = { place: dehors, vecteur: { x: 0, y: 0 } };
      const r = collerAuMur({
        place: dehors,
        placable: p,
        f: F,
        murs: [m],
        vise: dehors.position,
        long: dehors.position,
        tolerance: 250,
        avant: rien,
      })!;
      expect(Math.hypot(r.position.x - dehors.position.x, r.position.y - dehors.position.y)).toBeLessThan(0.1);
    }
  });

  it('réglage changé dans le panneau (applique, protection enfant, hermétique) : il reste contre son mur', () => {
    const m = mur('m', { x: 0, y: 0 }, { x: 4000, y: 0 }, 200);
    for (const [type, a, b] of [
      ['point-lumineux', {}, { applique: true }],
      ['point-lumineux', { applique: true }, {}],
      ['prise', {}, { terre: false, enfant: true }],
      ['prise', { nombre: 3 }, { semiEtanche: true }],
    ] as const) {
      const [pa, pb] = [placable(type, a), placable(type, b)];
      const s = collerAuMur({ place: pose(pa), placable: pa, f: F, murs: [m], vise: { x: 2000, y: 150 }, tolerance: 250 })!;
      expect(Math.abs(ecart(garderPlace(s, pa, pb, F, [m]), pb, m, { x: 0, y: 1 }))).toBeLessThan(0.05);
    }
  });

  it('écarté d’un voisin, il ne traverse pas le mur d’à côté', () => {
    const murs = [mur('a', { x: 0, y: 0 }, { x: 5000, y: 0 }, 200), mur('b', { x: 2500, y: 0 }, { x: 2500, y: 3000 }, 100)];
    const p = placable('prise');
    const s = collerAuMur({ place: pose(p), placable: p, f: F, murs, vise: { x: 2620, y: 150 }, tolerance: 250 })!;
    const voisin = dessinerPose(s, p, F, '')!.coins;
    const r = ecarterLeLongDuMur(s, p, F, [voisin], { murs: murs.flatMap(contoursMur) });
    expect(r.position.x).toBeGreaterThan(s.position.x);
  });

  it('bout d’un mur rond serré, plan au 1:150 : il touche encore le mur, pas le cercle qui le prolonge', () => {
    const m = mur('m', { x: -3809, y: -7053 }, { x: -984, y: -6665 }, 50, -507.7962982468307);
    const p = placable('prise', { terre: true, enfant: true, interrupteur: 1, dansTableau: true });
    const avant = pose(p, {
      position: { x: -2736.093966097756, y: -6484.7279707866555 },
      rotation: 285.33,
      miroirV: true,
      orientation: -30,
    });
    const vers = { x: -2082.147196928039, y: -8023.115653047338 };
    const s = collerAuMur({
      place: avant,
      placable: p,
      f: 150,
      murs: [m],
      vise: vers,
      long: vers,
      tolerance: 100_000,
      avant: { place: avant, vecteur: { x: 608.2336353138089, y: -1371.6771472245455 } },
    })!;
    expect(mursTouches(s, p, 150, [m], 1)).toHaveLength(1);
  });
});

describe('« Recoller aux murs » (anciens plans)', () => {
  const m = mur('m', { x: 0, y: 0 }, { x: 5000, y: 0 }, 150);
  const colle = (p: Placable, x: number) =>
    collerAuMur({ place: pose(p, { id: `s${x}` }), placable: p, f: F, murs: [m], vise: { x, y: 200 }, tolerance: 300 })!;
  const plus = (s: SymbolePlace, dy: number, autre: Partial<SymbolePlace> = {}) => ({
    ...s,
    ...autre,
    position: { x: s.position.x, y: s.position.y + dy },
  });

  it('devant le mur ou un peu dedans : revient toucher la face, même sens, même place le long du mur ; une seule fois', () => {
    for (const [type, proprietes] of SYMBOLES) {
      const p = placable(type, proprietes);
      const bien = colle(p, 1500);
      expect(recollerAuxMurs([bien], () => p, F, [m])).toEqual([]);
      for (const dy of [25, -20]) {
        const r = recollerAuxMurs([plus(bien, dy)], () => p, F, [m]);
        expect(r, type).toHaveLength(1);
        expect(r[0]!.position.x).toBeCloseTo(bien.position.x, 1);
        expect(r[0]!.position.y).toBeCloseTo(bien.position.y, 1);
        expect(r[0]!.rotation).toBe(bien.rotation);
        expect(recollerAuxMurs(r, () => p, F, [m])).toEqual([]);
      }
    }
  });

  it('au milieu de la pièce : ne bouge pas ; bloc : d’un seul tenant', () => {
    const p = placable('interrupteur');
    const bien = colle(p, 1500);
    expect(recollerAuxMurs([plus(bien, 900)], () => p, F, [m])).toEqual([]);
    const a = plus(bien, 25, { id: 'a', bloc: 'b' });
    const b = plus(bien, 25 + 260, { id: 'b', bloc: 'b' });
    const r = recollerAuxMurs([a, b], () => p, F, [m]);
    expect(r.map((x) => x.id)).toEqual(['a', 'b']);
    expect(r[1]!.position.y - r[0]!.position.y).toBeCloseTo(260, 5);
    expect(r[0]!.position.y).toBeCloseTo(bien.position.y, 1);
  });

  it('trois interrupteurs d’une plaque dans un coin, collés sans jour aux deux murs : un seul passage suffit', () => {
    const murs = [m, mur('b', { x: 0, y: 0 }, { x: 0, y: 4000 }, 150)];
    const p = placable('interrupteur');
    const e = pointsEncre(pose(p, { rotation: 90 }), p, F);
    const [x0, y0] = [Math.min(...e.map((q) => q.x)), Math.min(...e.map((q) => q.y))];
    const place = (id: string, dx: number, dy: number) =>
      pose(p, { id, rotation: 90, position: { x: 75 + 6.25 - x0 + dx, y: 75 + 6.25 - y0 + dy } });
    const depart = [place('1', 0, 0), place('2', 110, 0), place('3', 0, 200)];
    const r = recollerAuxMurs(
      depart,
      () => p,
      F,
      murs,
      () => 'plaque',
    );
    expect(r).toHaveLength(3);
    expect(
      recollerAuxMurs(
        r,
        () => p,
        F,
        murs,
        () => 'plaque',
      ),
    ).toEqual([]);
  });

  it('verrouillé : ne bouge jamais, ni ceux de son bloc ; les autres si', () => {
    const p = placable('prise');
    const bien = colle(p, 1500);
    const seul = plus(bien, 25, { id: 'seul', verrouille: true });
    const a = plus(bien, 25, { id: 'a', bloc: 'b', verrouille: true });
    const b = plus(bien, 25, { id: 'b', bloc: 'b' });
    const libre = plus(bien, 25, { id: 'libre' });
    expect(recollerAuxMurs([seul, a, b, libre], () => p, F, [m]).map((x) => x.id)).toEqual(['libre']);
  });

  it('points sous une même plaque : jamais séparés, aucun n’entre dans le mur', () => {
    const p = placable('prise');
    const bien = colle(p, 1500);
    const [a, b] = [plus(bien, 25, { id: 'a' }), { ...plus(bien, 12, { id: 'b' }), position: { x: 1660, y: bien.position.y + 12 } }];
    const r = recollerAuxMurs(
      [a, b],
      () => p,
      F,
      [m],
      () => 'plaque',
    );
    expect(r[1]!.position.y).toBeCloseTo(bien.position.y, 1);
    expect(r[0]!.position.y - r[1]!.position.y).toBeCloseTo(13, 5);
    expect(
      recollerAuxMurs(
        r,
        () => p,
        F,
        [m],
        () => 'plaque',
      ),
    ).toEqual([]);
  });
});
