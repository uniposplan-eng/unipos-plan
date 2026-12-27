// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Plan de position : symboles du schéma posés sur le plan (quantités, accroche au mur, repères).

import { describe, expect, it } from 'vitest';
import { creerNoeud, nouveauDocument } from '../src/modele/document';
import { numeroter } from '../src/modele/numerotation';
import type { SymbolePlace } from '../src/modele/plan';
import type { Noeud } from '../src/modele/types';
import {
  accrocherAuMur,
  circuitsPlan,
  titreCircuit,
  dessinerPose,
  dessinerPoses,
  ecarterLeLongDuMur,
  contreUnVoisin,
  rondSurPlan,
  rangerContreLeMur,
  serecouvrent,
  symboleSous,
  estMural,
  etatPlacements,
  placables,
  repereTexte,
  restant,
  type Placable,
} from '../src/plan/symboles-plan';
import { nouvellePage } from '../src/modele/plan';
import { tournerQuart } from '../src/plan/geometrie';
import { CLIPARTS } from '../src/plan/cliparts';
import { ENTREES, instancier } from '../src/editeur/bibliotheque';
import { elementsVersSvg, jonctionsEscaliers } from '../src/plan/rendu';
import { distance } from '../src/plan/geometrie';
import { dessinerNoeud } from '../src/schema/disposition';
import { dessinVersGroupeSvg } from '../src/symboles/rendu-svg';
import { estPriseDAppareil } from '../src/modele/elements';

/** Dossier : un circuit A (2 prises, un interrupteur, un point lumineux de 3 luminaires). */
function dossier() {
  const doc = nouveauDocument();
  const tableau = doc.schema.enfants[0]!.enfants[0]!.enfants[0]!.enfants[0]!.enfants[1]!; // différentiel 300 mA, dans le coffret (après le câble compteur → coffret)
  const lampe = creerNoeud('point-lumineux', { nombre: 3 });
  const inter = creerNoeud('interrupteur', {}, [lampe]);
  const prise2 = creerNoeud('prise');
  const prise1 = creerNoeud('prise', {}, [prise2]);
  const cable = creerNoeud('cable', {}, [prise1, inter]);
  tableau.enfants.push(creerNoeud('disjoncteur', { calibre: 16, nomCircuit: 'Prises chambre' }, [cable]));
  return { doc, lampe, inter, prise1, prise2, cable, tableau };
}

const pose = (noeudId: string, id = noeudId + Math.random()): SymbolePlace => ({
  id,
  noeudId,
  position: { x: 0, y: 0 },
  rotation: 0,
  texte: 'bas',
  miroirH: false,
  miroirV: false,
  couleur: '',
  verrouille: false,
});

describe('nom des coffrets dans leur rectangle (22/12/2026)', () => {
  const texte = (p: Placable, plus: Partial<SymbolePlace> = {}) => {
    const d = dessinerPose({ ...pose(p.noeud.id), ...plus }, p, 50, repereTexte(p, { lettrer: true, numeroter: true }))!;
    const [, x, y, angle, taille, nom] =
      /translate\(([-\d.]+) ([-\d.]+)\) rotate\(([-\d.]+)\)"><text[^>]*font-size="([\d.]+)"[^>]*>([^<]*)<\/text>/.exec(d.svg)!;
    expect(d.svg.match(/<text/g)).toHaveLength(1); // plus rien écrit à côté
    expect(d.cadreRepere).toBeUndefined();
    const xs = d.coins.map((c) => c.x);
    const ys = d.coins.map((c) => c.y);
    expect(Number(x)).toBeCloseTo((Math.min(...xs) + Math.max(...xs)) / 2, 0);
    expect(Number(y)).toBeCloseTo((Math.min(...ys) + Math.max(...ys)) / 2, 0);
    // Il tient dans le rectangle (10 × 2,6 unités).
    expect(Number(taille) * nom!.length * 0.5).toBeLessThan(500);
    expect(Number(taille)).toBeLessThan(130);
    return { nom, angle: Number(angle) };
  };
  const libre = (proprietes: Record<string, unknown> = {}) => creerNoeud('tableau', proprietes);

  it('TGBT, TD, TD2, un nom long ; jamais la tête en bas', () => {
    const { doc } = dossier();
    const tgbt = placables(doc.schema, [], new Map()).find((p) => p.noeud.type === 'tableau')!;
    for (const [rotation, angle] of [
      [0, 0],
      [90, -90],
      [180, 0],
      [270, -90],
      [45, 45],
    ] as const)
      expect(texte(tgbt, { rotation })).toEqual({ nom: 'TGBT', angle: expect.closeTo(angle, 5) });
    const td = (proprietes = {}) => ({ ...tgbt, noeud: libre(proprietes), divisionnaire: true });
    expect(texte(td()).nom).toBe('TD');
    expect(texte(td({ marque: '2/' })).nom).toBe('TD2');
    expect(texte(td({ marque: 'dépendance du jardin' })).nom).toBe('TDdépendance du jardin');
  });

  it('« Autre coffret » : le nom choisi, sinon rien d’inventé', () => {
    const { doc } = dossier();
    const autre = (proprietes = {}) => placables(doc.schema, [libre(proprietes)], new Map()).at(-1)!;
    expect(texte(autre({ nomCoffret: 'TD garage' })).nom).toBe('TD garage');
    expect(texte(autre({ marque: '2/' })).nom).toBe('TD2');
    expect(dessinerPose(pose('x'), autre(), 50, '')!.svg).not.toContain('<text');
  });
});

describe('symboles à poser', () => {
  it('jamais un disjoncteur, même numéroté (derrière un différentiel qui alimente aussi un point sans disjoncteur)', () => {
    // Cas de l'utilisateur du 13/11/2026 : le plan proposait de poser ce disjoncteur dans une pièce.
    const doc = nouveauDocument();
    const d300 = doc.schema.enfants[0]!.enfants[0]!.enfants[0]!.enfants[0]!.enfants[1]!;
    const prise = creerNoeud('prise');
    const disjoncteur = creerNoeud('disjoncteur', { calibre: 20 }, [creerNoeud('cable', {}, [prise])]);
    const lampe = creerNoeud('point-lumineux');
    d300.enfants.push(creerNoeud('differentiel', { sensibilite: 30 }, [creerNoeud('interrupteur', {}, [lampe]), disjoncteur]));
    const ids = placables(doc.schema, [], numeroter(doc.schema)).map((p) => p.noeud.id);
    expect(ids).toContain(prise.id);
    expect(ids).toContain(lampe.id);
    expect(ids).not.toContain(disjoncteur.id);
  });

  it('appareils du circuit, tableau et terre ; jamais les câbles ni les protections', () => {
    const { doc, lampe, inter, prise1, prise2, cable } = dossier();
    const liste = placables(doc.schema, [], numeroter(doc.schema));
    const ids = liste.map((p) => p.noeud.id);
    for (const n of [lampe, inter, prise1, prise2]) expect(ids).toContain(n.id);
    expect(ids).not.toContain(cable.id);
    expect(liste.some((p) => p.noeud.type === 'disjoncteur')).toBe(false);
    expect(liste.some((p) => p.noeud.type === 'tableau')).toBe(true);
    expect(liste.find((p) => p.noeud.id === lampe.id)!.nombre).toBe(3);
    expect(liste.find((p) => p.noeud.id === prise1.id)!.mural).toBe(true);
    expect(liste.find((p) => p.noeud.id === lampe.id)!.mural).toBe(false);
    const circuits = circuitsPlan(liste);
    expect(circuits[0]!.lettre).toBe('');
    expect(circuits.map((c) => c.lettre)).toContain('A');
    // Le nom du circuit (bulle et titre de l’onglet du circuit).
    expect(circuitsPlan(liste, doc.schema, numeroter(doc.schema)).map(titreCircuit)).toContain('Circuit A – Prises chambre');
  });

  it('une applique (point lumineux mural) s’accroche au mur', () => {
    const n = creerNoeud('point-lumineux', { applique: true });
    expect(placables(n, [], new Map([[n.id, { circuit: 'B', numero: 1 }]]))[0]!.mural).toBe(true);
  });

  it('quantités : 3 poses pour 3 luminaires, une pose en trop est ignorée', () => {
    const { doc, lampe } = dossier();
    const liste = placables(doc.schema, [], numeroter(doc.schema));
    const index = new Map(liste.map((p) => [p.noeud.id, p]));
    doc.plan.pages[0]!.symboles.push(...[1, 2, 3, 4].map((i) => pose(lampe.id, `l${i}`)));
    const etat = etatPlacements(doc.plan, index);
    expect(etat.poses.get(lampe.id)).toBe(3);
    expect(etat.valides.has('l3')).toBe(true);
    expect(etat.valides.has('l4')).toBe(false);
    expect(restant(index.get(lampe.id)!, etat)).toBe(0);
  });

  it('un nœud effacé du schéma disparaît du plan', () => {
    const { doc, prise2 } = dossier();
    doc.plan.pages[0]!.symboles.push(pose('nœud-effacé', 'x'), pose(prise2.id, 'p'));
    const liste = placables(doc.schema, [], numeroter(doc.schema));
    const etat = etatPlacements(doc.plan, new Map(liste.map((p) => [p.noeud.id, p])));
    expect([...etat.valides]).toEqual(['p']);
  });

  it('repère : lettre et numéro selon les cases de la page ; rien pour un symbole libre', () => {
    const { doc, prise2, inter } = dossier();
    const liste = placables(doc.schema, [creerNoeud('prise-data')], numeroter(doc.schema));
    // Les deux prises sont sur la même ligne du schéma : même repère A1.
    expect(
      repereTexte(
        liste.find((x) => x.noeud.id === prise2.id)!,
        { lettrer: true, numeroter: true },
      ),
    ).toBe('A1');
    const p = liste.find((x) => x.noeud.id === inter.id)!;
    expect(repereTexte(p, { lettrer: true, numeroter: true })).toBe('A2');
    expect(repereTexte(p, { lettrer: false, numeroter: true })).toBe('2');
    expect(repereTexte(p, { lettrer: true, numeroter: false })).toBe('A');
    expect(
      repereTexte(
        liste.find((x) => x.libre)!,
        { lettrer: true, numeroter: true },
      ),
    ).toBe('');
  });
});

describe('accroche au mur', () => {
  const mur = { id: 'm', type: 'mur' as const, p1: { x: 0, y: 0 }, p2: { x: 4000, y: 0 }, epaisseur: 200, fleche: 0 };

  it('sur la face du mur, tourné vers le côté du pointeur', () => {
    expect(accrocherAuMur({ x: 1000, y: 150 }, [mur], 300)).toEqual({ position: { x: 1000, y: 100 }, rotation: 90 });
    expect(accrocherAuMur({ x: 1000, y: -150 }, [mur], 300)).toEqual({ position: { x: 1000, y: -100 }, rotation: -90 });
    expect(accrocherAuMur({ x: 1000, y: 900 }, [mur], 300)).toBeNull();
  });

  it('dessin d’une pose : symbole tourné, repère écrit, couleur', () => {
    const n: Noeud = creerNoeud('prise');
    const p = { noeud: n, circuit: 'C', numero: 4, nombre: 1, mural: true, libre: false };
    const d = dessinerPose({ ...pose(n.id), rotation: 90, couleur: '#ff0000' }, p, 50, 'C4')!;
    expect(d.svg).toContain('rotate(90)');
    expect(d.svg).toContain('>C4</text>');
    expect(d.svg).toContain('color="#ff0000"');
    // Tourné de 90° : le symbole part du mur vers le bas.
    expect(Math.min(...d.coins.map((c) => c.y))).toBeGreaterThanOrEqual(-1);
    expect(Math.max(...d.coins.map((c) => c.y))).toBeGreaterThan(100);
  });

  it('repère d’un tableau divisionnaire : « K4 » puis « TD2 » plus petit dessous', () => {
    const n: Noeud = creerNoeud('prise');
    const p = { noeud: n, circuit: 'TD2/K', numero: 4, nombre: 1, mural: true, libre: false };
    const seul = dessinerPose(pose(n.id), p, 50, 'K4')!.cadreRepere!;
    const d = dessinerPose(pose(n.id), p, 50, 'TD2/K4')!;
    expect(d.svg).toContain('>K4</text>');
    expect(d.svg).toContain('>TD2</text>');
    expect(d.svg).not.toContain('TD2/K4');
    // Pas plus large que « K4 » seul (« TD2 » est plus petit), mais plus haut.
    const c = d.cadreRepere!;
    expect(c.x2 - c.x1).toBeLessThanOrEqual((seul.x2 - seul.x1) * 1.2);
    expect(c.y2 - c.y1).toBeGreaterThan(seul.y2 - seul.y1);
  });

  it('un interrupteur posé sur une prise glisse à côté, le long du mur', () => {
    const prise = creerNoeud('prise');
    const inter = creerNoeud('interrupteur');
    const pp = { noeud: prise, circuit: 'C', nombre: 1, mural: true, libre: false };
    const pi = { noeud: inter, circuit: 'A', nombre: 1, mural: true, libre: false };
    const place = { ...pose(prise.id), position: { x: 1000, y: 100 }, rotation: 90 };
    const occupe = dessinerPose(place, pp, 50, '')!.coins;
    const s = ecarterLeLongDuMur({ ...pose(inter.id), position: { x: 1060, y: 100 }, rotation: 90 }, pi, 50, [occupe]);
    // Toujours contre le mur (y = 100), poussé du côté le plus proche (x plus grand), sans recouvrement.
    expect(s.position.y).toBeCloseTo(100);
    expect(s.position.x).toBeGreaterThan(1060);
    const xs = (c: { x: number }[]) => c.map((m) => m.x);
    expect(Math.min(...xs(dessinerPose(s, pi, 50, '')!.coins))).toBeGreaterThanOrEqual(Math.max(...xs(occupe)));
    // Place libre : il ne bouge pas.
    const loin = { ...pose(inter.id), position: { x: 3000, y: 100 }, rotation: 90 };
    expect(ecarterLeLongDuMur(loin, pi, 50, [occupe])).toBe(loin);
  });

  // Blocs d'interrupteurs abandonnés le 28/10/2026 (gardés seulement pour le double 2D, essai:double2d).
  describe.skip('rangé comme sur un bloc (mur horizontal en y = 100, pièce vers les y croissants)', () => {
    const f = 50;
    const jeu = 0.15 * f;
    const placable = (type: string, proprietes = {}) => ({
      noeud: creerNoeud(type, proprietes),
      circuit: 'A',
      nombre: 1,
      mural: true,
      libre: false,
    });
    type P = ReturnType<typeof placable>;
    const etendue = (c: { x: number; y: number }[], k: 'x' | 'y') =>
      [Math.min(...c.map((m) => m[k])), Math.max(...c.map((m) => m[k]))] as const;
    /** Pose à la main, comme dans le logiciel : rangement, puis les voisins poussés prennent leur place. */
    const poser = (tous: { place: SymbolePlace; placable: P; coins: { x: number; y: number }[]; svg: string }[], p: P, x: number) => {
      const r = rangerContreLeMur({ ...pose(p.noeud.id), position: { x, y: 100 }, rotation: 90 }, p, f, tous);
      for (const q of r.pousses) {
        const v = tous.find((t) => t.place.id === q.id)!;
        v.place = q;
        v.coins = dessinerPose(q, v.placable, f, '')!.coins;
      }
      tous.push({ place: r.place, placable: p, coins: dessinerPose(r.place, p, f, '')!.coins, svg: '' });
      return r;
    };

    it('deux interrupteurs seuls (sans prise) : le 2e se met au-dessus du premier, même colonne', () => {
      const tous: Parameters<typeof poser>[0] = [];
      poser(tous, placable('interrupteur'), 1000);
      const avant = tous[0]!.place;
      const r = poser(tous, placable('interrupteur'), 1080);
      // Le premier ne bouge pas ; il entre seulement dans le bloc du second.
      expect(r.pousses.map((x) => x.position)).toEqual([avant.position]);
      expect(r.place.bloc).toBeTruthy();
      expect(tous[0]!.place.bloc).toBe(r.place.bloc);
      // Même colonne (ronds l'un devant l'autre), le 2e plus loin du mur, sans recouvrir le premier.
      const [ra, rb] = tous.map((t) => rondSurPlan(t, f)!);
      expect(rb!.centre.x).toBeCloseTo(ra!.centre.x, 3);
      const [a, b] = tous.map((t) => t.coins);
      expect(etendue(b!, 'y')[0]).toBeGreaterThanOrEqual(etendue(a!, 'y')[1] - 1e-6);
    });

    it('un 3e interrupteur : deux par rangée (deux côte à côte, le 3e devant)', () => {
      const tous: Parameters<typeof poser>[0] = [];
      poser(tous, placable('interrupteur'), 1000);
      poser(tous, placable('interrupteur'), 1080);
      poser(tous, placable('interrupteur'), 1160);
      const ronds = tous.map((t) => rondSurPlan(t, f)!);
      const memeRangee = ronds.filter((r) => Math.abs(r.centre.y - ronds[0]!.centre.y) < 1e-3);
      expect(memeRangee.length).toBe(2);
    });

    it('un permutateur (en X) dans le bloc : rien ne se recouvre (ses manettes croiseraient celles du voisin)', () => {
      const tous: Parameters<typeof poser>[0] = [];
      poser(tous, placable('interrupteur', { type: 'va-et-vient' }), 1000);
      poser(tous, placable('interrupteur', { type: 'permutateur' }), 1080);
      poser(tous, placable('interrupteur', { type: 'va-et-vient' }), 1040);
      tous.forEach((a, i) => tous.slice(i + 1).forEach((b) => expect(serecouvrent(a.coins, b.coins, 0)).toBe(false)));
    });

    it('bloc serré : le doigt choisit le symbole le plus proche, pas le premier qui touche', () => {
      const tous: Parameters<typeof poser>[0] = [];
      poser(tous, placable('interrupteur', { type: 'va-et-vient' }), 1000);
      poser(tous, placable('interrupteur', { type: 'va-et-vient' }), 1080);
      poser(tous, placable('interrupteur', { type: 'va-et-vient' }), 1040);
      for (const v of tous) {
        const c = v.coins;
        const milieu = { x: (c[0]!.x + c[1]!.x + c[2]!.x + c[3]!.x) / 4, y: (c[0]!.y + c[1]!.y + c[2]!.y + c[3]!.y) / 4 };
        expect(symboleSous(milieu, tous, 20)?.place.id).toBe(v.place.id);
      }
    });

    it('même mur, même si le sens est écrit autrement (-270° = 90°) : bloc formé', () => {
      const tous: Parameters<typeof poser>[0] = [];
      poser(tous, placable('interrupteur'), 1000);
      const p = placable('interrupteur');
      const r = rangerContreLeMur({ ...pose(p.noeud.id), position: { x: 1080, y: 100 }, rotation: -270 }, p, f, tous);
      expect(r.place.bloc).toBeTruthy();
      expect(r.pousses[0]!.bloc).toBe(r.place.bloc);
    });

    it('un 3e interrupteur garde le numéro du bloc déjà formé', () => {
      const tous: Parameters<typeof poser>[0] = [];
      poser(tous, placable('interrupteur'), 1000);
      const b = poser(tous, placable('interrupteur'), 1080).place.bloc;
      poser(tous, placable('interrupteur'), 1040);
      expect(tous.map((t) => t.place.bloc)).toEqual([b, b, b]);
    });

    it('sans mur, lâché tout près d’un interrupteur : même sens et même ligne que lui', () => {
      const tous: Parameters<typeof poser>[0] = [];
      poser(tous, placable('interrupteur'), 1000);
      const p = placable('interrupteur');
      const s = contreUnVoisin({ ...pose(p.noeud.id), position: { x: 1060, y: 160 }, rotation: 0 }, p, f, tous)!;
      expect(s.rotation).toBe(90);
      expect(etendue(dessinerPose(s, p, f, '')!.coins, 'y')[0]).toBeCloseTo(etendue(tous[0]!.coins, 'y')[0]);
      expect(contreUnVoisin({ ...pose(p.noeud.id), position: { x: 3000, y: 160 }, rotation: 0 }, p, f, tous)).toBeNull();
    });

    it('loin du premier : il reste où on le pose', () => {
      const tous: Parameters<typeof poser>[0] = [];
      poser(tous, placable('interrupteur'), 1000);
      const r = poser(tous, placable('interrupteur'), 2000);
      expect(r.place.position).toEqual({ x: 2000, y: 100 });
    });

    it('un interrupteur posé sur une prise se met devant elle, centré', () => {
      const tous: Parameters<typeof poser>[0] = [];
      poser(tous, placable('prise'), 1000);
      poser(tous, placable('interrupteur'), 1010);
      const [prise, inter] = tous.map((t) => t.coins);
      // Devant la prise, avec un petit écart (les ronds ne touchent pas la prise).
      const ecart = etendue(inter!, 'y')[0] - etendue(prise!, 'y')[1];
      expect(ecart).toBeGreaterThan(jeu);
      expect(ecart).toBeLessThan(etendue(inter!, 'y')[1] - etendue(inter!, 'y')[0]);
      // Centré comme dans Trikker : le rond de l'interrupteur au milieu de la prise.
      const milieu = (c: { x: number; y: number }[]) => (etendue(c, 'x')[0] + etendue(c, 'x')[1]) / 2;
      expect(rondSurPlan(tous[1]!, f)!.centre.x).toBeCloseTo(milieu(prise!));
    });

    it('3 interrupteurs puis une prise : la prise prend le mur, deux devant elle et le 3e devant eux', () => {
      const tous: Parameters<typeof poser>[0] = [];
      poser(tous, placable('interrupteur'), 1000);
      poser(tous, placable('interrupteur', { type: 'va-et-vient' }), 1060);
      poser(tous, placable('interrupteur'), 1020);
      const r = poser(tous, placable('prise'), 1030);
      expect(r.pousses).toHaveLength(3);
      const prise = tous[3]!.coins;
      const rangs = tous.slice(0, 3).map((t) => etendue(t.coins, 'y')[0]);
      expect(Math.min(...rangs)).toBeGreaterThan(etendue(prise, 'y')[1] + jeu);
      // Deux sur la 1re rangée (ronds à la même hauteur, même un simple à côté d’un va-et-vient), un plus loin.
      const ronds = tous.slice(0, 3).map((t) => rondSurPlan(t, f)!.centre.y);
      expect(ronds.filter((y) => Math.abs(y - Math.min(...ronds)) < 1e-6)).toHaveLength(2);
      // Aucun ne recouvre la prise (les interrupteurs, eux, se serrent comme dans Trikker).
      for (let i = 0; i < 3; i++) expect(serecouvrent(tous[i]!.coins, prise, 0.1)).toBe(false);
    });
  });
});

describe('objets', () => {
  it('chaque objet se dessine', () => {
    for (const c of CLIPARTS) {
      const svg = elementsVersSvg(
        [{ id: 'x', type: 'clipart', modele: c.id, centre: { x: 0, y: 0 }, largeur: c.largeur, hauteur: c.hauteur, angle: 0 }],
        { k: 50 },
      );
      expect(svg, c.id).toMatch(/<(rect|ellipse|line)/);
    }
  });
});

describe('repère en place automatique', () => {
  const page = (texte: SymbolePlace['texte'], avecMur: boolean) => {
    const n: Noeud = creerNoeud('prise');
    const p = { noeud: n, circuit: 'A', numero: 3, nombre: 1, mural: true, libre: false };
    const s = { ...pose(n.id, 's'), texte, position: { x: 1000, y: 4650 }, rotation: -90 };
    const pg = { ...nouvellePage('Rez'), symboles: [s], echelle: { automatique: false, valeur: 50, hauteurSymboles: 5 } };
    // Mur du bas (axe y = 4700, 100 mm) : la prise est accrochée sur sa face, tournée vers le haut.
    if (avecMur) pg.elements = [{ id: 'm', type: 'mur', p1: { x: 0, y: 4700 }, p2: { x: 5000, y: 4700 }, epaisseur: 100, fleche: 0 }];
    return dessinerPoses(pg, new Map([[n.id, p]]), new Set(['s']))[0]!;
  };

  it('sans obstacle, le repère se met dessous', () => {
    const d = page('auto', false);
    expect(d.cadreRepere!.y1).toBeGreaterThan(Math.max(...d.coins.map((c) => c.y)));
  });

  it('dessous, il toucherait le mur : il se met ailleurs, hors du mur', () => {
    const d = page('auto', true);
    expect(d.cadreRepere!.y2).toBeLessThan(4650);
  });

  it('une place choisie est gardée, même contre un mur', () => {
    const d = page('bas', true);
    expect(d.cadreRepere!.y1).toBeGreaterThan(4650);
  });

  it('deux symboles côte à côte : leurs repères ne se chevauchent pas', () => {
    const n1 = creerNoeud('point-lumineux');
    const n2 = creerNoeud('point-lumineux');
    const pl = (n: Noeud, numero: number) => ({ noeud: n, circuit: 'B', numero, nombre: 1, mural: false, libre: false });
    const pg = {
      ...nouvellePage('Rez'),
      echelle: { automatique: false, valeur: 50, hauteurSymboles: 5 },
      symboles: [
        { ...pose(n1.id, 's1'), texte: 'auto' as const, position: { x: 1000, y: 1000 } },
        { ...pose(n2.id, 's2'), texte: 'auto' as const, position: { x: 1000, y: 1280 } },
      ],
    };
    const [a, b] = dessinerPoses(
      pg,
      new Map([
        [n1.id, pl(n1, 1)],
        [n2.id, pl(n2, 2)],
      ]),
      new Set(['s1', 's2']),
    );
    const r1 = a!.cadreRepere!;
    const r2 = b!.cadreRepere!;
    expect(r1.x1 < r2.x2 && r2.x1 < r1.x2 && r1.y1 < r2.y2 && r2.y1 < r1.y2).toBe(false);
  });
});

describe('porte double (deux battants)', () => {
  it('un battant à chaque bout, de la moitié de la largeur, qui se rejoignent au milieu', () => {
    const porte = {
      id: 'p',
      type: 'porte' as const,
      p1: { x: 0, y: 0 },
      p2: { x: 1500, y: 0 },
      epaisseur: 200,
      modele: 'double' as const,
      sens: 'droite' as const,
      retournee: false,
    };
    const arcs = elementsVersSvg([porte], { k: 50 }).match(/A750,750 /g) ?? [];
    expect(arcs).toHaveLength(2);
  });
});

describe('escaliers à angle droit : quart tournant (comme Trikker)', () => {
  // Cas du dossier « Exemple » : une volée descend, l'autre part vers la gauche depuis le coin.
  const a = { id: 'a', type: 'escalier' as const, p1: { x: 7000, y: 2500 }, p2: { x: 7000, y: 4500 }, largeur: 900 };
  const b = { id: 'b', type: 'escalier' as const, p1: { x: 7400, y: 4100 }, p2: { x: 5900, y: 4100 }, largeur: 900 };

  it('les volées s’arrêtent au carré du coin, arrondi à l’extérieur', () => {
    const { volees, tournants } = jonctionsEscaliers([a, b]);
    expect(volees[0]!.p2).toEqual({ x: 7000, y: 3650 });
    expect(volees[1]!.p1).toEqual({ x: 6550, y: 4100 });
    expect(tournants).toHaveLength(1);
    expect(tournants[0]!.coin).toEqual({ x: 6550, y: 3650 });
    expect(elementsVersSvg([a, b], { k: 50 })).toContain('<polyline');
  });

  it('petit escalier tournant : une 2e volée juste le virage ne garde que le quart tournant', () => {
    // La 2e volée ne dépasse pas le carré du coin (400 mm à partir du bord du premier escalier).
    const court = { ...b, p1: { x: 7400, y: 4100 }, p2: { x: 6800, y: 4100 } };
    const { volees, tournants } = jonctionsEscaliers([a, court]);
    expect(tournants).toHaveLength(1);
    expect(volees[1]!.p1).toEqual(volees[1]!.p2);
    const svg = elementsVersSvg([a, court], { k: 50 });
    expect(svg).toContain('<polyline');
    expect(svg).not.toContain('NaN');
  });

  it('virage en biais (30°) : marches en éventail autour du coin intérieur, 2e volée collée contre lui', () => {
    const droit = { id: 'd', type: 'escalier' as const, p1: { x: 0, y: 0 }, p2: { x: 2000, y: 0 }, largeur: 900 };
    const r = (Math.PI / 180) * 30;
    const biais = {
      id: 'e',
      type: 'escalier' as const,
      p1: { x: 2000, y: 0 },
      p2: { x: 2000 + 800 * Math.cos(r), y: -800 * Math.sin(r) },
      largeur: 900,
    };
    const { volees, tournants, eventails } = jonctionsEscaliers([droit, biais]);
    expect(tournants).toHaveLength(0);
    expect(eventails).toHaveLength(1);
    // Il tourne vers le haut (y négatif) : le coin intérieur est en haut du bout de la 1re volée.
    expect(eventails[0]!.centre.x).toBeCloseTo(2000);
    expect(eventails[0]!.centre.y).toBeCloseTo(-450);
    // La 2e volée garde sa direction et sa longueur, et son bord intérieur part du coin.
    expect(distance(volees[1]!.p1, volees[1]!.p2)).toBeCloseTo(800);
    expect(distance(volees[1]!.p1, eventails[0]!.centre)).toBeCloseTo(450);
    const svg = elementsVersSvg([droit, biais], { k: 50 });
    expect(svg).toContain('<polyline');
    expect(svg).not.toContain('NaN');
    // Tout droit (5°) : rien ne change.
    const presqueDroit = { ...biais, p2: { x: 2800, y: -70 } };
    expect(jonctionsEscaliers([droit, presqueDroit]).eventails).toHaveLength(0);
  });

  it('deux escaliers parallèles ou éloignés ne changent pas', () => {
    const loin = { ...b, p1: { x: 3000, y: 4100 }, p2: { x: 1500, y: 4100 } };
    expect(jonctionsEscaliers([a, loin]).tournants).toHaveLength(0);
    const parallele = { ...a, id: 'c', p1: { x: 8000, y: 2500 }, p2: { x: 8000, y: 4500 } };
    expect(jonctionsEscaliers([a, parallele]).tournants).toHaveLength(0);
  });

  it('un quart de tour au clic droit tourne la voiture', () => {
    const voiture = {
      id: 'v',
      type: 'clipart' as const,
      modele: 'voiture',
      centre: { x: 0, y: 0 },
      largeur: 2000,
      hauteur: 900,
      angle: 270,
    };
    expect(tournerQuart(voiture)).toMatchObject({ angle: 0 });
  });
});

describe('symboles muraux', () => {
  it('tube fluorescent : le tube reste dessiné (seul le petit trait du fil est retiré)', () => {
    const n = creerNoeud('point-lumineux', { type: 'tl' });
    const p = { noeud: n, circuit: 'C', numero: 4, nombre: 1, mural: false, libre: false };
    const d = dessinerPose(pose(n.id), p, 50, 'C4')!;
    expect(d.svg).toContain('x1="0" y1="0" x2="7" y2="0"');
    const lampe = creerNoeud('point-lumineux');
    const dl = dessinerPose(pose(lampe.id), { ...p, noeud: lampe }, 50, 'C4')!;
    expect(dl.svg).not.toContain('x1="0" y1="0" x2="2" y2="0"');
  });

  it('tous les symboles de la bibliothèque : sur le plan, il ne manque au plus que le petit trait du fil', () => {
    const formes = (svg: string): string[] => svg.match(/<(line|path|circle|ellipse|rect|polyline|polygon)\b[^>]*>/g) ?? [];
    let essayes = 0;
    for (const e of ENTREES) {
      const noeud = instancier(e.modele);
      const seul = noeud.type === 'point-lumineux' ? { ...noeud, proprietes: { ...noeud.proprietes, nombre: 1 } } : noeud;
      const schema = dessinerNoeud(seul, 'gauche');
      const p = { noeud, circuit: 'C', numero: 1, nombre: 1, mural: estMural(noeud), libre: false };
      const plan = dessinerPose(pose(noeud.id), p, 50, '');
      if (!schema || !plan) continue;
      essayes++;
      const restants = formes(plan.svg);
      const manquants = formes(dessinVersGroupeSvg(schema.dessin)).filter((f) => {
        const i = restants.indexOf(f);
        if (i < 0) return true;
        restants.splice(i, 1);
        return false;
      });
      // Dessin retourné ou complété (interrupteur, prise d'appareil), ou réduit (unité de commande) sur le plan.
      if (noeud.type === 'interrupteur' || noeud.type === 'unite-commande' || noeud.type === 'terre' || estPriseDAppareil(noeud)) continue;
      expect(manquants.length, e.id).toBeLessThanOrEqual(1);
      for (const m of manquants) {
        const x2 = Number(/x2="([-\d.]+)"/.exec(m)?.[1]);
        expect(m.startsWith('<line x1="0" y1="0"') && x2 > 0 && x2 <= 3, `${e.id} : ${m}`).toBe(true);
      }
    }
    expect(essayes).toBeGreaterThan(100);
  });

  it('dessins de référence du plan : restent identiques', () => {
    // Photographie du dessin de chaque symbole sur le plan (avec son repère) : un changement
    // involontaire fait échouer ce test. Après une modification voulue : « npx vitest run -u ».
    const tout: Record<string, string> = {};
    for (const e of ENTREES) {
      const noeud = instancier(e.modele);
      const p = { noeud, circuit: 'A', numero: 1, nombre: 1, mural: estMural(noeud), libre: false };
      const d = dessinerPose(pose(noeud.id), p, 50, 'A1');
      if (d) tout[e.id in tout ? `${e.id} (2)` : e.id] = d.svg.replaceAll(noeud.id, 'ID');
    }
    expect(Object.keys(tout).length).toBeGreaterThan(300);
    expect(tout).toMatchSnapshot();
  });

  it('aucun dessin n’entre dans le mur (barre arrière d’un va-et-vient, d’un double allumage…)', () => {
    const place: SymbolePlace = {
      id: 's',
      noeudId: '',
      position: { x: 0, y: 0 },
      rotation: 0,
      texte: 'auto',
      miroirH: false,
      miroirV: false,
      couleur: '',
      verrouille: false,
    };
    let essayes = 0;
    for (const e of ENTREES) {
      const noeud = instancier(e.modele);
      if (!estMural(noeud)) continue;
      const d = dessinerPose({ ...place, noeudId: noeud.id }, { noeud, circuit: '', nombre: 1, mural: true, libre: true }, 1, '');
      if (!d) continue;
      essayes++;
      expect(Math.min(...d.coins.map((c) => c.x)), e.id).toBeGreaterThanOrEqual(-0.01);
    }
    expect(essayes).toBeGreaterThan(40);
  });
});
