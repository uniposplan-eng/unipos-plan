// Choix du matériel qui ne sont pas des nombres (demandes de l'auteur du 15/12/2026, points 1, 5, 10,
// 12, 13, 20) : boîtes, sens des plaques, contacteurs, fournitures en plusieurs tailles.
import { describe, expect, it } from 'vitest';
import { creerNoeud, infosVides } from '../src/modele/document';
import { planVide, type SymbolePlace } from '../src/modele/plan';
import type { DocumentUnipos, Noeud } from '../src/modele/types';
import {
  boitiersADisposer,
  estBorne,
  exempleTaille,
  fournituresOffice,
  lireMetre,
  metreEstime,
  metreFinal,
  type LigneMetre,
  type MetreDossier,
} from '../src/materiel/metre';
import { lireTexte, versTexte } from '../src/modele/fichier';
import { apparentsDuPlan, longueursDuPlan } from '../src/materiel/longueurs';
import { ensemblesDuPlan } from '../src/materiel/ensembles';
import { dessinerPose, estMural, rangerContreLeMur } from '../src/plan/symboles-plan';
import { typeElement } from '../src/modele/elements';
import { champsVisibles } from '../src/symboles/types';

const dossier = (enfants: Noeud[], symboles: SymbolePlace[] = [], metre?: MetreDossier): DocumentUnipos => {
  const plan = planVide();
  plan.pages[0]!.symboles = symboles;
  return {
    format: 'unipos-plan',
    versionFormat: 2,
    infos: infosVides(),
    schema: creerNoeud('origine', {}, enfants),
    plan,
    ...(metre ? { metre } : {}),
  };
};
const circuit = (...points: Noeud[]) =>
  creerNoeud('tableau', {}, [creerNoeud('disjoncteur', { calibre: 20, courbe: 'C', poles: 2 }, [creerNoeud('cable', {}, points)])]);
const ligne = (l: LigneMetre[], cle: string) => l.find((x) => x.cle === cle);
const pose = (noeudId: string, x: number, bloc: string): SymbolePlace => ({
  id: `s-${noeudId}`,
  noeudId,
  // Chaque groupe de l'essai à son endroit : les points d'un même groupe se touchent sur le plan.
  position: { x, y: 'xabcd'.indexOf(bloc) * 3000 },
  rotation: 0,
  texte: 'auto',
  miroirH: false,
  miroirV: false,
  couleur: '',
  verrouille: false,
});

describe('choix du matériel (15/12/2026)', () => {
  it('boîtes : normale d’office (clé d’avant), type choisi au clic droit, cloison creuse à part', () => {
    const l = metreEstime(
      dossier([
        circuit(
          creerNoeud('prise'),
          creerNoeud('prise', { boite: 'profonde' }),
          creerNoeud('interrupteur', { boite: 'creuse' }),
          creerNoeud('interrupteur'),
        ),
      ]),
    );
    expect(ligne(l, 'boitier-prise')).toMatchObject({
      quantite: 1,
      designation: 'Boîtier d’encastrement pour prise (normale, 40 mm)',
    });
    expect(ligne(l, 'boitier-prise:profonde')).toMatchObject({
      quantite: 1,
      designation: 'Boîtier d’encastrement pour prise (profonde, 60 à 65 mm)',
    });
    expect(ligne(l, 'boitier-commande:creuse')!.designation).toBe('Boîtier pour cloison creuse (type Gyproc) pour interrupteur');
    expect(ligne(l, 'boitier-commande')!.quantite).toBe(1);
  });

  it('boîte d’office changée dans les choix du dossier', () => {
    const l = metreEstime(
      dossier([circuit(creerNoeud('prise'), creerNoeud('prise', { boite: 'normale' }))], [], { choix: { boitePrises: 'petite' } }),
    );
    expect(ligne(l, 'boitier-prise:petite')!.quantite).toBe(1);
    expect(ligne(l, 'boitier-prise')!.quantite).toBe(1);
  });

  it('boîte de 50 mm : ligne à part, gardée à la relecture ; un ancien dossier « normale » reste sur la même ligne', () => {
    const l = metreEstime(dossier([circuit(creerNoeud('prise', { boite: 'moyenne' }), creerNoeud('prise', { boite: 'normale' }))]));
    expect(ligne(l, 'boitier-prise:moyenne')).toMatchObject({
      quantite: 1,
      designation: 'Boîtier d’encastrement pour prise (moyenne, 50 mm)',
    });
    expect(ligne(l, 'boitier-prise')!.quantite).toBe(1);
    expect(lireMetre({ choix: { boitePrises: 'moyenne', boiteCommandes: 'normale' } })?.choix).toEqual({
      boitePrises: 'moyenne',
      boiteCommandes: 'normale',
    });
  });

  it('plaques : prises seules horizontales, commandes seules et mélange verticaux, choix au clic droit', () => {
    const p1 = creerNoeud('prise');
    const p2 = creerNoeud('prise');
    const i1 = creerNoeud('interrupteur');
    const i2 = creerNoeud('interrupteur');
    const m1 = creerNoeud('prise');
    const m2 = creerNoeud('interrupteur');
    const x1 = creerNoeud('interrupteur', { plaque: 'horizontale' });
    const x2 = creerNoeud('interrupteur');
    const l = metreEstime(
      dossier(
        [circuit(p1, p2, i1, i2, m1, m2, x1, x2)],
        [pose(p1.id, 0, 'a'), pose(p2.id, 80, 'a'), pose(i1.id, 0, 'b'), pose(i2.id, 80, 'b')].concat([
          pose(m1.id, 0, 'c'),
          pose(m2.id, 80, 'c'),
          pose(x1.id, 0, 'd'),
          pose(x2.id, 80, 'd'),
        ]),
      ),
    );
    expect(ligne(l, 'plaque:2')).toMatchObject({ quantite: 2, designation: 'Plaque de finition double, horizontale' });
    expect(ligne(l, 'plaque:2:v')).toMatchObject({ quantite: 2, designation: 'Plaque de finition double, verticale' });
  });

  it('points ensemble : ils se touchent sur le même mur, relus pareil ; « à part », éloignés ou de l’autre côté du mur : non', () => {
    const [a, b] = [creerNoeud('prise'), creerNoeud('prise')];
    const autour = (plus: Partial<SymbolePlace>, q: Noeud = b) => {
      const d = dossier([circuit(a, q)], [{ ...pose(a.id, 0, 'x') }, { ...pose(q.id, 0, 'x'), ...plus }]);
      const doubles = (x: DocumentUnipos) => metreEstime(x).filter((l) => l.cle === 'plaque:2').length;
      expect(doubles(lireTexte(versTexte(d)).document)).toBe(doubles(d));
      return doubles(d);
    };
    // Le mur va de haut en bas (sens 0) : à côté, c'est 220 mm plus bas à 1:50.
    expect(autour({ position: { x: 0, y: 220 } })).toBe(1);
    expect(autour({ position: { x: 0, y: 600 } })).toBe(0);
    expect(autour({ position: { x: -100, y: 0 }, rotation: 180 })).toBe(0);
    expect(autour({ position: { x: 0, y: 220 } }, creerNoeud('prise', { plaque: 'a-part' }))).toBe(0);
  });

  it('amenés l’un contre l’autre par le geste du plan (rangés contre le mur) : ils sont ensemble', () => {
    for (const [ta, tb] of [
      ['prise', 'prise'],
      ['interrupteur', 'interrupteur'],
      ['prise', 'interrupteur'],
      ['prise-data', 'prise'],
    ] as const)
      for (const rotation of [0, 90, 180, 270]) {
        const [a, b] = [creerNoeud(ta), creerNoeud(tb)];
        const place = (n: Noeud) => ({ noeud: n, circuit: '', nombre: 1, mural: estMural(n), libre: true });
        const premier = { ...pose(a.id, 0, 'x'), rotation };
        const voisin = dessinerPose(premier, place(a), 50, '')!;
        const { place: second } = rangerContreLeMur({ ...pose(b.id, 10, 'x'), rotation }, place(b), 50, [voisin]);
        const d = dossier([circuit(a, b)], [premier, second]);
        d.plan.pages[0]!.echelle = { ...d.plan.pages[0]!.echelle, automatique: false, valeur: 50 };
        expect([ta, tb, rotation, ensemblesDuPlan(d).size]).toEqual([ta, tb, rotation, 2]);
      }
  });

  it('contacteur et télérupteur : ampérage et bobine reportés, clé d’avant sans eux', () => {
    const l = metreEstime(
      dossier([
        circuit(creerNoeud('relais', { type: 'contacteur', calibre: 25, bobine: '230 V' }), creerNoeud('relais', { type: 'telerupteur' })),
      ]),
    );
    expect(ligne(l, 'relais:contacteur|25|230 V')!.designation).toBe('Contacteur modulaire, 25 A, bobine 230 V');
    expect(ligne(l, 'relais:telerupteur')!.designation).toBe('Télérupteur modulaire');
    // Champs proposés seulement pour le contacteur et le télérupteur.
    const type = typeElement('relais')!;
    const cles = (p: Record<string, unknown>) => champsVisibles(type.champs, { ...type.proprietesParDefaut, ...p }).map((c) => c.cle);
    expect(cles({ type: 'contacteur' })).toEqual(expect.arrayContaining(['calibre', 'bobine']));
    expect(cles({ type: 'minuterie' })).not.toContain('bobine');
  });

  it('exemple de taille selon l’article : diamètre pour une cheville, entrées pour une borne seulement', () => {
    for (const n of ['Vis', 'Vis à bois', 'Schroeven', 'Holzschrauben']) expect(exempleTaille(n)).toBe('ex. 4 x 40');
    for (const n of ['Chevilles', 'cheville à frapper', 'Pluggen', 'Dübel']) expect(exempleTaille(n)).toBe('ex. diamètre 6, 8, 10');
    for (const n of ['Bornes de connexion rapide (type Wago)', 'Wago', 'Steckklemmen']) expect(exempleTaille(n)).toBe('ex. 8 entrées');
    for (const n of ['', 'Colson', 'Collier de serrage', 'Visière', 'Ruban']) expect(exempleTaille(n)).toBe('');
  });

  it('fournitures : vis, chevilles, une boîte de bornes de 3 et une de 5 ; tailles en plus ; liste du dossier', () => {
    const d = dossier([circuit(creerNoeud('prise'))]);
    const l = metreEstime(d);
    expect(ligne(l, 'vis')).toMatchObject({ designation: 'Vis', quantite: 1, unite: 'boite' });
    expect(ligne(l, 'fourniture:wago-3')).toMatchObject({
      designation: 'Bornes de connexion rapide (type Wago, Legrand Nylbloc, Bizline), 3 entrées',
      quantite: 1,
      unite: 'boite',
    });
    expect(ligne(l, 'fourniture:wago-5')!.quantite).toBe(1);
    const fournitures = [
      { id: 'vis', nom: 'Vis', taille: '4 x 40', quantite: 2, unite: 'boite' as const },
      { id: 'v6', nom: 'Vis', taille: '6 x 60', quantite: 1, unite: 'boite' as const },
      { id: 'w8', nom: 'Bornes type Wago', taille: '8 entrées', quantite: 1, unite: 'boite' as const },
    ];
    const m = metreEstime(dossier([circuit(creerNoeud('prise'))], [], { choix: { fournitures } }));
    expect(ligne(m, 'vis')).toMatchObject({ designation: 'Vis, 4 x 40', quantite: 2 });
    expect(ligne(m, 'fourniture:v6')!.designation).toBe('Vis, 6 x 60');
    expect(ligne(m, 'fourniture:w8')!.designation).toBe('Bornes type Wago, 8 entrées');
    expect(ligne(m, 'fourniture:wago-3')).toBeUndefined();
  });

  it('bornes : 8 entrées d’office, sorte automatique ou à levier au choix, gardée dans le dossier', () => {
    const d = dossier([circuit(creerNoeud('prise'))]);
    expect(ligne(metreEstime(d), 'fourniture:wago-8')).toMatchObject({
      designation: 'Bornes de connexion rapide (type Wago, Legrand Nylbloc, Bizline), 8 entrées',
      quantite: 1,
      unite: 'boite',
    });
    const base = { nom: '', quantite: 1, unite: 'boite' as const };
    const fournitures = [
      { ...base, id: 'wago-8', taille: '', borne: 'levier' as const },
      { ...base, id: 'x', taille: '5 entrées', borne: 'automatique' as const },
      { ...base, id: 'y', nom: 'Wago 221', taille: '', borne: 'levier' as const },
    ];
    const e = dossier([circuit(creerNoeud('prise'))], [], { choix: { fournitures } });
    const l = metreEstime(lireTexte(versTexte(e)).document);
    expect(ligne(l, 'fourniture:wago-8')!.designation).toBe('Bornes de connexion à levier, à clips (type Wago 221), 8 entrées');
    expect(ligne(l, 'fourniture:x')!.designation).toBe(
      'Bornes de connexion automatiques, sans vis (type Wago, Legrand Nylbloc, Bizline), 5 entrées',
    );
    expect(ligne(l, 'fourniture:y')!.designation).toBe('Wago 221');
    expect(fournituresOffice().map(estBorne)).toEqual([false, false, true, true, true]);
    // Sorte abîmée dans le fichier : laissée de côté, la ligne reste.
    const abime = lireMetre({ choix: { fournitures: [{ id: 'z', nom: 'Wago', taille: '3', quantite: 1, unite: 'boite', borne: 'x' }] } });
    expect(abime?.choix?.fournitures).toEqual([{ id: 'z', nom: 'Wago', taille: '3', quantite: 1, unite: 'boite' }]);
  });

  it('choix gardés à l’enregistrement et relus prudemment', () => {
    const choix = {
      boitePrises: 'profonde' as const,
      plaqueMixte: 'horizontale' as const,
      cablesSousTube: false,
      fournitures: [{ id: 'w8', nom: 'Wago', taille: '8', quantite: null, unite: 'boite' as const }],
    };
    const d = dossier([circuit(creerNoeud('prise', { boite: 'creuse', plaque: 'verticale' }))], [], { choix });
    const relu = lireTexte(versTexte(d)).document;
    expect(relu.metre?.choix).toEqual(choix);
    expect(relu.schema.enfants[0]!.enfants[0]!.enfants[0]!.enfants[0]!.proprietes).toMatchObject({ boite: 'creuse', plaque: 'verticale' });
    // Valeurs abîmées laissées de côté.
    expect(lireMetre({ choix: { boitePrises: 'enorme', plaquePrises: 3, fournitures: 'x' } })?.choix).toBeUndefined();
  });
});

describe('pièces en apparent (point 7 du 15/12/2026)', () => {
  const mur = (id: string, x1: number, y1: number, x2: number, y2: number) =>
    ({ id, type: 'mur', p1: { x: x1, y: y1 }, p2: { x: x2, y: y2 }, epaisseur: 100, fleche: 0 }) as const;
  const garage = (apparent: boolean, cablesSousTube?: boolean) => {
    const prise = creerNoeud('prise');
    const cable = creerNoeud('cable', { typeCable: 'VOB', section: 2.5, nbConducteurs: 3, longueur: 10 }, [prise]);
    const d = dossier(
      [creerNoeud('tableau', {}, [creerNoeud('disjoncteur', { calibre: 20 }, [cable])])],
      [{ ...pose(prise.id, 2000, 'x'), position: { x: 2000, y: 2000 } }],
      cablesSousTube === undefined ? undefined : { choix: { cablesSousTube } },
    );
    d.plan.pages[0]!.elements = [
      mur('m1', 0, 0, 5000, 0),
      mur('m2', 5000, 0, 5000, 4000),
      mur('m3', 5000, 4000, 0, 4000),
      mur('m4', 0, 4000, 0, 0),
      {
        id: 't',
        type: 'texte',
        position: { x: 2500, y: 2000 },
        texte: 'Garage',
        taille: 2,
        angle: 0,
        ...(apparent ? { apparent: true } : {}),
      },
    ];
    return metreEstime(d);
  };

  it('encastré d’office, câbles déjà sous tube : aucun tube, manchon ni attache', () => {
    const l = garage(false);
    expect(l.filter((x) => x.categorie === 'tubes')).toEqual([]);
  });

  it('pièce marquée apparente : tube rigide, manchons et attaches pour ses câbles', () => {
    const l = garage(true);
    expect(l.find((x) => x.cle.startsWith('tube-rigide:'))!.quantite).toBeGreaterThanOrEqual(10);
    expect(l.find((x) => x.cle.startsWith('manchon:'))!.quantite).toBe(3);
    expect(l.find((x) => x.cle.startsWith('attache-tube:'))!.quantite).toBe(20);
    expect(l.some((x) => x.cle.startsWith('tube-flexible:'))).toBe(false);
    // VOB : une entrée lisse M20 pour la prise, plus 15 % (17/12/2026).
    expect(l.find((x) => x.cle === 'entree-lisse:20')!.quantite).toBe(2);
    expect(l.some((x) => x.cle === 'presse-etoupe:20')).toBe(false);
  });

  it('pièce ouverte marquée apparente (carport sans murs tout autour) : apparent à partir de ses points', () => {
    const prise = creerNoeud('prise');
    const cable = creerNoeud('cable', { typeCable: 'XVB', section: 2.5, nbConducteurs: 3 }, [prise]);
    const tableau = creerNoeud('tableau', {}, [creerNoeud('disjoncteur', { calibre: 20 }, [cable])]);
    const d = dossier(
      [tableau],
      [
        { ...pose(tableau.id, 1000, 'x'), position: { x: 1000, y: 2000 } },
        { ...pose(prise.id, 12000, 'x'), position: { x: 12000, y: 2000 } },
      ],
    );
    d.plan.pages[0]!.elements = [
      mur('m1', 0, 0, 5000, 0),
      mur('m2', 5000, 0, 5000, 4000),
      mur('m3', 5000, 4000, 0, 4000),
      mur('m4', 0, 4000, 0, 0),
      { id: 't', type: 'texte', position: { x: 2500, y: 2000 }, texte: 'Salon', taille: 2, angle: 0 },
      { id: 'c', type: 'texte', position: { x: 10000, y: 2000 }, texte: 'Car-port', taille: 2, angle: 0, apparent: true },
    ];
    const longueur = longueursDuPlan(d).get(cable.id)!;
    const apparent = apparentsDuPlan(d).get(cable.id)!;
    // Du nom à la prise (2 m), plus 15 % de chaque côté (0,3 m), plus la descente à la prise.
    expect(apparent).toBeGreaterThan(2);
    expect(apparent).toBeLessThan(longueur / 2);
    expect(ligne(metreEstime(d, {}, longueursDuPlan(d), apparentsDuPlan(d)), 'presse-etoupe:20')!.quantite).toBe(2);
  });

  it('XVB en apparent : presse-étoupes M20, un par câble, un de plus pour la lampe d’un interrupteur (17 et 20/12/2026)', () => {
    const p1 = creerNoeud('prise');
    const p2 = creerNoeud('prise');
    const inter = creerNoeud('interrupteur', {}, [creerNoeud('point-lumineux')]);
    const xvb = (enfants: ReturnType<typeof creerNoeud>[]) =>
      creerNoeud('cable', { typeCable: 'XVB', section: 2.5, nbConducteurs: 3, longueur: 10 }, enfants);
    const d = dossier(
      [
        creerNoeud('tableau', {}, [
          creerNoeud('disjoncteur', { calibre: 20 }, [xvb([p1, p2])]),
          creerNoeud('disjoncteur', {}, [xvb([inter])]),
        ]),
      ],
      [p1, p2, inter].map((n, i) => ({ ...pose(n.id, 1000 + i * 1000, 'x'), position: { x: 1000 + i * 1000, y: 2000 } })),
    );
    d.plan.pages[0]!.elements = [
      mur('m1', 0, 0, 5000, 0),
      mur('m2', 5000, 0, 5000, 4000),
      mur('m3', 5000, 4000, 0, 4000),
      mur('m4', 0, 4000, 0, 0),
      { id: 't', type: 'texte', position: { x: 2500, y: 3000 }, texte: 'Garage', taille: 2, angle: 0, apparent: true },
    ];
    const l = metreEstime(d);
    // Prise 1 : arrivée et départ (2) ; prise 2 : arrivée (1) ; interrupteur qui finit le circuit : 2. 5 + 15 % = 5,75 : 6.
    expect(l.find((x) => x.cle === 'presse-etoupe:20')!.quantite).toBe(6);
    // Boîtiers apparents, plus de boîte d'encastrement dans une pièce apparente (20/12/2026).
    expect(l.filter((x) => x.cle.startsWith('boitier')).map((x) => [x.designation, x.quantite])).toEqual([
      ['Boîtier apparent simple, 1 entrée', 1],
      ['Boîtier apparent simple, 2 entrées', 2],
    ]);
    expect(l.some((x) => x.cle === 'entree-lisse:20')).toBe(false);
  });

  it('interrupteur collé au mur d’une pièce apparente : son point de pose, un peu derrière la face, est dans la pièce (22/12/2026)', () => {
    const cles = (x: number) => {
      const inter = creerNoeud('interrupteur');
      const d = dossier([circuit(inter)], [{ ...pose(inter.id, x, 'x'), position: { x, y: 2000 } }]);
      d.plan.pages[0]!.elements = [
        mur('m1', 0, 0, 5000, 0),
        mur('m2', 5000, 0, 5000, 4000),
        mur('m3', 5000, 4000, 0, 4000),
        mur('m4', 0, 4000, 0, 0),
        { id: 't', type: 'texte', position: { x: 2500, y: 3000 }, texte: 'Garage', taille: 2, angle: 0, apparent: true },
      ];
      return metreEstime(d)
        .map((l) => l.cle)
        .filter((c) => c.startsWith('boitier'));
    };
    const face = (d: number) => mur('m4', 0, 4000, 0, 0).epaisseur / 2 - d;
    expect(cles(face(-200))).toEqual(['boitier-apparent:1:2']);
    expect(cles(face(5))).toEqual(['boitier-apparent:1:2']);
    // De l'autre côté du mur : pas dans la pièce.
    expect(cles(-face(5))).toEqual(['boitier-commande']);
  });

  it('boîtiers hermétiques : un bloc du plan = un boîtier double ou triple, quatre entrées au plus (20/12/2026)', () => {
    const herm = (type: string, p: Record<string, unknown> = {}) => creerNoeud(type, { semiEtanche: true, ...p });
    const boitiers = (noeuds: ReturnType<typeof creerNoeud>[], enBloc = true) => {
      const tableau = creerNoeud('tableau', {}, [
        creerNoeud('disjoncteur', { calibre: 20 }, [creerNoeud('cable', { typeCable: 'XVB' }, noeuds)]),
      ]);
      const d = dossier([tableau], enBloc ? noeuds.map((n, i) => pose(n.id, i * 80, 'x')) : []);
      return metreEstime(d)
        .filter((x) => x.cle.startsWith('boitier'))
        .map((x) => `${x.quantite} ${x.designation}`)
        .sort();
    };
    // Deux prises : le câble passe de l'une à l'autre dans le boîtier ; il n'entre qu'une fois.
    expect(boitiers([herm('prise'), herm('prise')])).toEqual(['1 Boîtier hermétique double horizontal, 1 entrée lisse']);
    expect(boitiers([herm('prise', { nombre: 2 })], false)).toEqual(['1 Boîtier hermétique double horizontal, 1 entrée lisse']);
    // Deux interrupteurs : une arrivée et deux lampes ; vertical d'office. L'horizontal n'a que deux entrées : deux boîtiers simples.
    expect(boitiers([herm('interrupteur'), herm('interrupteur')])).toEqual(['1 Boîtier hermétique double vertical, 3 entrées lisses']);
    const h = { plaque: 'horizontale' };
    const dossierSepare = (() => {
      const inters = [herm('interrupteur', h), herm('interrupteur', h)];
      const tableau = creerNoeud('tableau', {}, [creerNoeud('disjoncteur', {}, [creerNoeud('cable', { typeCable: 'XVB' }, inters)])]);
      return dossier(
        [tableau],
        inters.map((n, i) => pose(n.id, i * 80, 'x')),
      );
    })();
    // La question est posée pour cet endroit.
    expect(boitiersADisposer(dossierSepare).map((x) => x.ids.length)).toEqual([2]);
    const separes = metreEstime(dossierSepare).filter((x) => x.cle.startsWith('boitier-herm'));
    expect(separes.map((x) => x.note)).toEqual(
      Array(2).fill('dont 1 en boîtiers séparés : un double ou un triple n’aurait pas assez d’entrées'),
    );
    expect(boitiers([herm('interrupteur', h), herm('interrupteur', h)])).toEqual([
      '1 Boîtier hermétique simple, 2 entrées lisses',
      '1 Boîtier hermétique simple, 3 entrées lisses',
    ]);
    expect(boitiers([herm('interrupteur', { entrees: '2' }), herm('interrupteur')])).toEqual([
      '1 Boîtier hermétique double vertical, 2 entrées lisses',
    ]);
    // Disposition choisie (clic droit ou question du Matériel).
    expect(boitiers([herm('interrupteur', { disposition: 'dos-a-dos' }), herm('interrupteur')])).toEqual([
      '2 Boîtier hermétique simple, 2 entrées lisses',
    ]);
    expect(boitiers([herm('interrupteur', { ...h, disposition: 'ensemble' }), herm('interrupteur', h)])).toEqual([
      '1 Boîtier hermétique double horizontal, 3 entrées lisses',
    ]);
    // Trois interrupteurs ne tiennent pas dans un triple (deux entrées) : trois simples, puis un double.
    const cinq = boitiers(Array.from({ length: 5 }, () => herm('interrupteur')));
    expect(cinq).toEqual(['1 Boîtier hermétique double vertical, 3 entrées lisses', '3 Boîtier hermétique simple, 3 entrées lisses']);
  });

  it('câbles tirés après dans un tube vide : tube flexible pour la part encastrée', () => {
    const l = garage(false, false);
    expect(l.find((x) => x.cle.startsWith('tube-flexible:'))).toMatchObject({ designation: 'Tube flexible vide (gaine) Ø 20 mm' });
  });

  it('attaches seulement pour la part du trajet dans la pièce apparente (17/12/2026)', () => {
    // Coffret hors du garage, 10 m plus loin : le câble arrive encastré, puis apparent dans le garage.
    const prise = creerNoeud('prise');
    const cable = creerNoeud('cable', { typeCable: 'XVB', section: 2.5, nbConducteurs: 3 }, [prise]);
    const tableau = creerNoeud('tableau', {}, [creerNoeud('disjoncteur', { calibre: 20 }, [cable])]);
    const d = dossier(
      [tableau],
      [
        { ...pose(tableau.id, -6000, 'x'), position: { x: -6000, y: 2000 } },
        { ...pose(prise.id, 4000, 'x'), position: { x: 4000, y: 2000 } },
      ],
    );
    d.plan.pages[0]!.elements = [
      mur('m1', 0, 0, 5000, 0),
      mur('m2', 5000, 0, 5000, 4000),
      mur('m3', 5000, 4000, 0, 4000),
      mur('m4', 0, 4000, 0, 0),
      { id: 't', type: 'texte', position: { x: 2500, y: 2000 }, texte: 'Garage', taille: 2, angle: 0, apparent: true },
    ];
    const longueur = longueursDuPlan(d).get(cable.id)!;
    const apparent = apparentsDuPlan(d).get(cable.id)!;
    // 3,95 m dans le garage (du mur à la prise) et la descente du plafond à la prise.
    expect(apparent).toBeGreaterThan(5);
    expect(apparent).toBeLessThan(longueur / 2);
    const l = metreEstime(d, {}, longueursDuPlan(d), apparentsDuPlan(d));
    // Tout l'apparent en tube PVC rigide, même un XVB (17/12/2026) : attaches pour tube.
    expect(ligne(l, 'attache-tube:20')!.quantite).toBe(Math.ceil((apparent * 1.15) / 0.5));
    expect(ligne(l, 'attache-cable')).toBeUndefined();
    // Câble « sur paroi » : compté aussi seulement à partir de la pièce apparente.
    cable.proprietes.pose = 'apparente';
    expect(ligne(metreEstime(d, {}, longueursDuPlan(d), apparentsDuPlan(d)), 'attache-tube:20')!.quantite).toBe(
      Math.ceil((apparent * 1.15) / 0.5),
    );
    delete cable.proprietes.pose;
    // Sans la mesure du plan : tout le câble, ses points étant dans la pièce apparente.
    expect(ligne(metreEstime(d, {}, longueursDuPlan(d)), 'attache-tube:20')!.quantite).toBe(Math.ceil((longueur * 1.15) / 0.5));
  });

  it('câble « sur paroi » qui sort dehors : aucun apparent ; sans pièce apparente marquée : tout le câble', () => {
    // Coffret dans la maison, boîte posée dehors : chape, puis gaine du maçon (17/12/2026).
    const boite = creerNoeud('boite');
    const cable = creerNoeud('cable', { typeCable: 'XVB', section: 6, nbConducteurs: 5, pose: 'apparente' }, [boite]);
    const tableau = creerNoeud('tableau', {}, [creerNoeud('disjoncteur', { calibre: 32 }, [cable])]);
    const d = dossier(
      [tableau],
      [
        { ...pose(tableau.id, 1000, 'x'), position: { x: 1000, y: 2000 } },
        { ...pose(boite.id, 12000, 'x'), position: { x: 12000, y: 2000 } },
      ],
    );
    const tubes = () => metreEstime(d, {}, longueursDuPlan(d), apparentsDuPlan(d)).filter((x) => x.categorie === 'tubes');
    d.plan.pages[0]!.elements = [
      mur('m1', 0, 0, 5000, 0),
      mur('m2', 5000, 0, 5000, 4000),
      mur('m3', 5000, 4000, 0, 4000),
      mur('m4', 0, 4000, 0, 0),
      { id: 't', type: 'texte', position: { x: 2500, y: 2000 }, texte: 'Salon', taille: 2, angle: 0 },
      mur('c1', 20000, 0, 25000, 0),
      mur('c2', 25000, 0, 25000, 4000),
      mur('c3', 25000, 4000, 20000, 4000),
      mur('c4', 20000, 4000, 20000, 0),
      { id: 'g', type: 'texte', position: { x: 22500, y: 2000 }, texte: 'Cave', taille: 2, angle: 0, apparent: true },
    ];
    expect(tubes()).toEqual([]);
    // Aucune pièce marquée apparente dans le dossier : le câble « sur paroi » compte entier.
    (d.plan.pages[0]!.elements[9] as { apparent?: boolean }).apparent = false;
    expect(tubes().some((x) => x.cle.startsWith('tube-rigide:'))).toBe(true);
  });

  it('pièce apparente gardée à l’enregistrement', () => {
    const plan = planVide();
    plan.pages[0]!.elements = [{ id: 't', type: 'texte', position: { x: 0, y: 0 }, texte: 'Cave', taille: 2, angle: 0, apparent: true }];
    const d = { ...dossier([]), plan };
    expect(lireTexte(versTexte(d)).document.plan.pages[0]!.elements[0]).toMatchObject({ apparent: true });
  });
});

describe('petit matériel en plusieurs tailles (point 11 du 15/12/2026)', () => {
  it('une ligne par autre taille, gardée à l’enregistrement', () => {
    const metre: MetreDossier = {
      catalogue: {
        'gaine-thermo': {
          designation: 'Gaine thermorétractable, 6 mm',
          quantite: 2,
          unite: 'm',
          autres: [{ id: 'a', designation: 'Gaine thermorétractable, 12 mm', quantite: 1, unite: 'm' }],
        },
      },
    };
    const cle = Object.keys(metre.catalogue!)[0]!;
    const d = dossier([circuit(creerNoeud('prise'))], [], metre);
    const relu = lireTexte(versTexte(d)).document;
    const lignes = metreFinal(metreEstime(relu), relu.metre).lignes.filter((l) => l.catalogue === cle);
    expect(lignes.map((l) => [l.cle, l.designation, l.quantite, l.unite])).toEqual([
      [`catalogue:${cle}`, 'Gaine thermorétractable, 6 mm', 2, 'm'],
      [`catalogue:${cle}:a`, 'Gaine thermorétractable, 12 mm', 1, 'm'],
    ]);
  });
});

describe('taille tapée sous l’article coché (point 11 du 15/12/2026)', () => {
  it('nom suivi de la taille, pour l’article et ses autres tailles', () => {
    const metre: MetreDossier = {
      catalogue: {
        'gaine-thermo': {
          taille: '6 mm',
          quantite: 2,
          autres: [{ id: 'b', designation: '', taille: '12 mm', quantite: 1, unite: 'm' }],
        },
      },
    };
    const d = dossier([circuit(creerNoeud('prise'))], [], metre);
    const relu = lireTexte(versTexte(d)).document;
    const lignes = metreFinal(metreEstime(relu), relu.metre).lignes.filter((l) => l.catalogue === 'gaine-thermo');
    expect(lignes.map((l) => l.designation)).toEqual(['Gaine thermorétractable, 6 mm', 'Gaine thermorétractable, 12 mm']);
  });
});
