// Liste du matériel : défauts trouvés et corrigés à la relecture du 24/12/2026 (quantités, articles différents réunis,
// longueurs de câble), et changements d'un ancien dossier gardés quand une clé de ligne a changé.
import { describe, expect, it } from 'vitest';
import { creerNoeud, infosVides } from '../src/modele/document';
import { planVide, type SymbolePlace } from '../src/modele/plan';
import type { DocumentUnipos, Noeud } from '../src/modele/types';
import { choixOffice, clesAJour, lireMetre, metreEstime, type LigneMetre, type MetreDossier } from '../src/materiel/metre';
import { metreDuDossier } from '../src/materiel/dossier';
import { aDesChangements } from '../src/materiel/modifier-ligne';
import { longueursDuPlan } from '../src/materiel/longueurs';
import { ENTREES } from '../src/editeur/bibliotheque';
import { etagesDesPages } from '../src/materiel/etages';

const dossier = (enfants: Noeud[], symboles: SymbolePlace[] = [], libres: Noeud[] = [], metre?: MetreDossier): DocumentUnipos => {
  const plan = planVide();
  plan.pages[0]!.symboles = symboles;
  plan.libres = libres;
  return {
    format: 'unipos-plan',
    versionFormat: 2,
    infos: infosVides(),
    schema: creerNoeud('origine', {}, enfants),
    plan,
    ...(metre ? { metre } : {}),
  };
};
const cable = (points: Noeud[], p: Record<string, unknown> = {}) =>
  creerNoeud('cable', { typeCable: 'XVB', nbConducteurs: 3, section: 2.5, ...p }, points);
const disj = (enfants: Noeud[]) => creerNoeud('disjoncteur', { calibre: 20, courbe: 'C', poles: 2 }, enfants);
const circuit = (...points: Noeud[]) => creerNoeud('tableau', {}, [disj([cable(points)])]);
const pose = (noeudId: string, x: number, y = 0): SymbolePlace => ({
  id: `s-${noeudId}`,
  noeudId,
  position: { x, y },
  rotation: 0,
  texte: 'auto',
  miroirH: false,
  miroirV: false,
  couleur: '',
  verrouille: false,
});
const total = (l: LigneMetre[], filtre: (x: LigneMetre) => boolean) => l.filter(filtre).reduce((s, x) => s + (x.quantite ?? 0), 0);
const noms = (l: LigneMetre[], filtre: (x: LigneMetre) => boolean) => l.filter(filtre).map((x) => `${x.quantite} ${x.designation}`);

describe('liste du matériel : relecture du 24/12/2026', () => {
  it('prise avec interrupteur : une seule prise à acheter, pas deux', () => {
    const l = metreEstime(dossier([circuit(creerNoeud('prise', { interrupteur: 1 }))]));
    expect(noms(l, (x) => x.categorie === 'prises')).toHaveLength(1);
    expect(total(l, (x) => x.categorie === 'prises')).toBe(1);
  });

  it('jeu de barres large de 8 modules : sa place est comptée dans le coffret', () => {
    const barres = creerNoeud('jeu-de-barres', { modules: 8 }, [disj([cable([creerNoeud('prise')])])]);
    const l = metreEstime(dossier([creerNoeud('tableau', {}, [barres])]));
    expect(l.find((x) => x.cle.startsWith('coffret:'))?.note).toBe('10 modules occupés');
  });

  it('deux appareils en direct de noms différents : une ligne pour chacun', () => {
    const l = metreEstime(
      dossier([
        circuit(creerNoeud('appareil', { type: 'general', texte: 'Jacuzzi' }), creerNoeud('appareil', { type: 'general', texte: 'Sauna' })),
      ]),
    );
    const r = noms(l, (x) => x.cle.startsWith('raccordement:')).join(' | ');
    expect(r).toContain('Jacuzzi');
    expect(r).toContain('Sauna');
  });

  it('modules domotiques différents : une ligne par nom et sorties', () => {
    const m = (nom: string, sorties: string[]) => creerNoeud('module', { nom, sorties });
    const l = metreEstime(dossier([circuit(m('Gestion de charge', ['Borne']), m('Contrôleur', ['Bus', 'IP']), m('Centrale', ['Bus']))]));
    expect(noms(l, (x) => x.categorie === 'domotique')).toHaveLength(3);
  });

  it('chauffages, chauffe-eau et chaudières de sortes différentes : une ligne par sorte, chacune son nom', () => {
    const n = (type: string, p: Record<string, unknown> = {}) => creerNoeud(type, p);
    const f = [false, true];
    const appareils = [
      ...f.flatMap((accumulation) => f.flatMap((ventilateur) => f.map((noye) => n('chauffage', { accumulation, ventilateur, noye })))),
      ...f.map((accumulation) => n('chauffe-eau', { accumulation })),
      ...['indetermine', 'solide', 'liquide', 'gaz-atmospherique', 'gaz-ventilateur', 'electricite'].map((energie) =>
        n('chaudiere', { energie }),
      ),
    ];
    const l = metreEstime(dossier([circuit(...appareils)])).filter((x) => x.cle.startsWith('raccordement:'));
    expect(l.reduce((s, x) => s + x.quantite!, 0)).toBe(appareils.length);
    // Cinq sortes de chauffage, deux de chauffe-eau, six de chaudière : jamais deux lignes du même nom.
    expect(l).toHaveLength(13);
    expect(new Set(l.map((x) => x.designation)).size).toBe(13);
  });

  it('modules de la bibliothèque : écrits sous leur nom de la bibliothèque', () => {
    const modules = ENTREES.filter((e) => e.modele.type === 'module' && !e.modele.enfants?.length && !e.modele.proprietes?.commande);
    expect(modules.length).toBeGreaterThan(4);
    for (const e of modules) {
      const l = metreEstime(dossier([circuit(creerNoeud('module', { ...e.modele.proprietes }))])).filter(
        (x) => x.categorie === 'domotique',
      );
      expect(l.map((x) => x.designation)).toEqual([e.nom]);
    }
  });

  it('différentiel sélectif (S) : une ligne à part du différentiel ordinaire', () => {
    const d = (p: Record<string, unknown>) => creerNoeud('differentiel', { calibre: 63, sensibilite: 300, typeDiff: 'A', poles: 4, ...p });
    const l = metreEstime(dossier([creerNoeud('tableau', {}, [d({}), d({ selectif: true })])]));
    expect(noms(l, (x) => x.cle.startsWith('diff:'))).toHaveLength(2);
  });

  it('fusibles gG et aM : deux lignes', () => {
    const f = (typeFusible: string) => creerNoeud('fusible', { calibre: 16, poles: 1, typeFusible });
    const l = metreEstime(dossier([creerNoeud('tableau', {}, [f('gG'), f('aM')])]));
    expect(noms(l, (x) => x.cle.startsWith('fusible:'))).toHaveLength(2);
  });

  it('câble avec conducteur de protection séparé : « + PE » est écrit dans la liste', () => {
    const l = metreEstime(
      dossier([
        creerNoeud('tableau', {}, [
          disj([cable([creerNoeud('prise')], { typeCable: 'VOB', nbConducteurs: 2, terre: false, section: 4, peSepare: 4, longueur: 12 })]),
        ]),
      ]),
    );
    expect(noms(l, (x) => x.categorie === 'cables').join(' | ')).toMatch(/PE/);
  });

  it('UTP du parlophone mesuré : gardé quand une prise RJ45 attend sa centrale, et dit incomplet', () => {
    const tableau = circuit(creerNoeud('prise'));
    const parlophone = creerNoeud('parlophone', { type: 'interphone' });
    const rj45 = creerNoeud('prise-data', { texte: 'RJ45' });
    const faire = (libres: Noeud[]) => {
      const d = dossier([tableau], [pose(tableau.id, 0), ...libres.map((n, i) => pose(n.id, 5000 * (i + 1)))], libres, {
        choix: { ...choixOffice(), utpSansCentrale: 'centrale' },
      });
      return metreEstime(d, {}, longueursDuPlan(d)).find((x) => x.cle === 'cable-utp:5')?.quantite ?? 0;
    };
    expect(faire([parlophone])).toBeGreaterThan(0);
    expect(faire([parlophone, rj45])).toBe(faire([parlophone]));
  });

  it('quatre prises en apparent côte à côte : les plaques vont avec les boîtiers (triple et simple)', () => {
    const prises = Array.from({ length: 4 }, () => creerNoeud('prise'));
    const d = dossier(
      [circuit(...prises)],
      prises.map((n, i) => pose(n.id, 1000, 1000 + i * 80)),
    );
    const mur = (id: string, x1: number, y1: number, x2: number, y2: number) =>
      ({ id, type: 'mur', p1: { x: x1, y: y1 }, p2: { x: x2, y: y2 }, epaisseur: 100, fleche: 0 }) as const;
    d.plan.pages[0]!.elements = [
      mur('m1', 0, 0, 5000, 0),
      mur('m2', 5000, 0, 5000, 4000),
      mur('m3', 5000, 4000, 0, 4000),
      mur('m4', 0, 4000, 0, 0),
      { id: 't', type: 'texte', position: { x: 2500, y: 3000 }, texte: 'Garage', taille: 2, angle: 0, apparent: true },
    ];
    const l = metreEstime(d).filter((x) => x.categorie === 'boitiers');
    const tailles = (debut: string) =>
      l
        .filter((x) => x.cle.startsWith(debut))
        .map((x) => x.cle.split(':')[1])
        .sort();
    expect(tailles('boitier-apparent')).toEqual(['1', '3']);
    expect(tailles('plaque')).toEqual(['1', '3']);
  });

  it('coffret qui ne contient que des modules domotiques : compté', () => {
    const l = metreEstime(dossier([creerNoeud('tableau', { goulotte: 'normale' }, [cable([creerNoeud('module', { nom: 'Centrale' })])])]));
    expect(noms(l, (x) => x.cle.startsWith('coffret:') || x.cle.startsWith('goulotte'))).toHaveLength(2);
  });

  it('étages : « Niveau -1 » est sous le rez', () => {
    const e = (...titres: string[]) => etagesDesPages(titres.map((titre) => ({ titre })));
    expect(e('Niveau -1', 'Rez-de-chaussée', 'Niveau 1')).toEqual([-1, 0, 1]);
  });
  it('étages : « Étage -1 »', () => {
    expect(etagesDesPages(['Rez-de-chaussée', 'Étage 1', 'Étage -1'].map((titre) => ({ titre })))).toEqual([0, 1, -1]);
  });

  it('boîte de dérivation pas posée sur le plan : comptée au point le plus proche, le trajet depuis le coffret une seule fois', () => {
    const lampes = Array.from({ length: 5 }, () => creerNoeud('point-lumineux'));
    const boite = creerNoeud(
      'boite',
      {},
      lampes.map((l) => cable([l])),
    );
    const tableau = creerNoeud('tableau', {}, [disj([cable([boite])])]);
    const s = [pose(tableau.id, 0), ...lampes.map((l, i) => pose(l.id, 20000 + i * 1000))];
    const metres = (symboles: SymbolePlace[]) => {
      const d = dossier([tableau], symboles);
      return total(metreEstime(d, {}, longueursDuPlan(d)), (x) => x.categorie === 'cables');
    };
    const posee = metres([...s, pose(boite.id, 20000, 500)]);
    // Mesurée comme si elle était posée au point le plus proche : 5 m d'écart au plus (l'arrondi).
    expect(Math.abs(metres(s) - posee)).toBeLessThanOrEqual(5);
    const d = dossier([tableau], s);
    const longueurs = longueursDuPlan(d);
    expect(metreEstime(d, {}, longueurs).find((x) => x.categorie === 'cables')?.note).toMatch(/^1 boîte de dérivation pas posée/);
  });

  it('boîte pas posée à un seul départ : rien ne change', () => {
    const lampe = creerNoeud('point-lumineux');
    const arrivee = cable([creerNoeud('boite', {}, [cable([lampe])])]);
    const tableau = creerNoeud('tableau', {}, [disj([arrivee])]);
    const l = longueursDuPlan(dossier([tableau], [pose(tableau.id, 0), pose(lampe.id, 20000)]));
    expect(l.has(arrivee.id)).toBe(false);
    expect([...l.keys()].some((k) => k.startsWith('boite-supposee:'))).toBe(false);
  });

  it('prise rasoir (transformateur de séparation) : une ligne à part des prises ordinaires', () => {
    const l = metreEstime(dossier([circuit(creerNoeud('prise'), creerNoeud('prise', { transformateur: true }))]));
    expect(noms(l, (x) => x.cle.startsWith('prise:'))).not.toContain('2 Prise avec terre et protection enfant');
  });

  it('étages : trait d’union et hauteur écrite sur le plan ne sont pas un étage sous le rez', () => {
    expect(etagesDesPages(['Rez', 'Maison-1er étage', 'Maison-2e sous-sol'].map((titre) => ({ titre })))).toEqual([0, 1, -2]);
    expect(etagesDesPages([{ titre: 'Rez' }, { titre: 'Plan', elements: [{ type: 'texte', texte: 'Niveau 2,50' }] }])).toEqual([0, 1]);
  });

  it('circuit dont une partie des points est posée : la remarque dit que la longueur est incomplète', () => {
    const prises = [creerNoeud('prise'), creerNoeud('prise'), creerNoeud('prise')];
    const tableau = circuit(...prises);
    const note = (n: number) => {
      const d = dossier([tableau], [pose(tableau.id, 0), ...prises.slice(0, n).map((x, i) => pose(x.id, 4000 + i * 2000))]);
      return metreEstime(d, {}, longueursDuPlan(d)).find((x) => x.categorie === 'cables')?.note;
    };
    expect(note(1)).toBe('longueur incomplète : 2 points pas posés sur le plan');
    expect(note(3)).toBeUndefined();
  });

  it('coffret du schéma représenté par un coffret libre du plan : pas dit « pas posé »', () => {
    const prise = creerNoeud('prise');
    const td = circuit(prise);
    const depart = creerNoeud('tableau', {}, [disj([cable([td], { section: 10 })])]);
    const libre = creerNoeud('tableau');
    const d = dossier([depart], [pose(depart.id, 0), pose(libre.id, 8000), pose(prise.id, 12000)], [libre]);
    const l = metreEstime(d, {}, longueursDuPlan(d)).filter((x) => x.categorie === 'cables');
    expect(l).toHaveLength(2);
    expect(l.map((x) => x.note)).toEqual([undefined, undefined]);
    expect(l.every((x) => x.quantite! > 0)).toBe(true);
  });

  it('verrouillage, ouverture retardée, accès protégé : écrits, chacun sur sa ligne', () => {
    const l = metreEstime(
      dossier([
        circuit(
          creerNoeud('prise'),
          creerNoeud('prise', { interrupteur: 2, verrouillage: true }),
          creerNoeud('interrupteur'),
          creerNoeud('interrupteur', { ouvertureRetardee: true }),
          creerNoeud('bouton-poussoir'),
          creerNoeud('bouton-poussoir', { accesProtege: true }),
        ),
      ]),
    );
    const prises = noms(l, (x) => x.categorie === 'prises');
    expect(prises).toHaveLength(2);
    expect(prises.join()).toMatch(/avec interrupteur de verrouillage/);
    const commandes = noms(l, (x) => x.categorie === 'commandes');
    expect(commandes).toHaveLength(4);
    expect(commandes.some((x) => /ouverture retardée/.test(x))).toBe(true);
    expect(commandes.some((x) => /glace à briser/.test(x))).toBe(true);
  });

  it('deux différentiels pareils, D1 et D2 : une ligne, sans numéro', () => {
    const d = (repere: string) => creerNoeud('differentiel', { calibre: 40, sensibilite: 30, typeDiff: 'A', poles: 2, repere });
    const l = metreEstime(dossier([creerNoeud('tableau', {}, [d('D1'), d('D2')])]));
    expect(noms(l, (x) => x.cle.startsWith('diff:'))).toEqual(['2 Interrupteur différentiel Δ30mA - type A 2P - 40A']);
  });

  it('pontage de deux coffrets alimentés en 10 mm² : la remarque dit les fils des deux ; coffret connu par sa marque', () => {
    const dif = () => creerNoeud('differentiel', { poles: 2 });
    const td = creerNoeud('tableau', { marque: '2/' }, [dif(), dif()]);
    const tgbt = creerNoeud('tableau', {}, [dif(), disj([cable([td], { section: 10 })])]);
    const l = metreEstime(dossier([creerNoeud('compteur', {}, [cable([tgbt], { section: 10 })])]));
    expect(l.find((x) => x.cle === 'pontage:10')).toMatchObject({ quantite: 5, note: expect.stringMatching(/^6 fils/) });
    expect(l.find((x) => x.cle === `coffret:${td.id}`)?.note).toMatch(/^2\/.*4 modules occupés/);
  });

  it('« Annuler mes changements » : possible aussi pour une remarque seule', () => {
    expect(aDesChangements({ remarques: { vis: 'à voir' } })).toBe(true);
    expect(aDesChangements({ quantites: {}, remarques: {}, retirees: [] })).toBe(false);
  });
});

describe('changements d’un ancien dossier gardés (clés des lignes changées le 24/12/2026)', () => {
  const dif = (p: Record<string, unknown> = {}) =>
    creerNoeud('differentiel', { calibre: 63, sensibilite: 300, typeDiff: 'A', poles: 4, ...p });
  const appareil = (texte: string) => creerNoeud('appareil', { type: 'general', texte });
  const cleDif = 'diff:300|A|63|4|';
  const lignes = (d: DocumentUnipos) => metreDuDossier(d);

  it('sans la nouvelle propriété : la clé d’avant, telle quelle', () => {
    const l = metreEstime(
      dossier([
        creerNoeud('tableau', {}, [
          dif(),
          creerNoeud('fusible', { calibre: 16, poles: 1 }),
          disj([
            cable([creerNoeud('prise'), creerNoeud('interrupteur'), creerNoeud('bouton-poussoir'), creerNoeud('module'), appareil('')]),
          ]),
        ]),
      ]),
    );
    expect(l.map((x) => x.cle)).toEqual(
      expect.arrayContaining([
        cleDif,
        'fusible:16|1',
        'cable:XVB||3|G|2.5',
        'prise:terre-enfant',
        'inter:simple|0|false|false|false|false|false|false',
        'bp:false|false|false|1|false|false',
        'module:|',
        'raccordement:appareil:general',
      ]),
    );
    expect(l.every((x) => !x.cleAvant)).toBe(true);
  });

  it('avec la nouvelle propriété : quantité, nom, unité et remarque suivent la ligne', () => {
    const cas: [Noeud, string][] = [
      [creerNoeud('tableau', {}, [dif({ selectif: true })]), cleDif],
      [creerNoeud('tableau', {}, [creerNoeud('fusible', { calibre: 16, poles: 1, typeFusible: 'aM' })]), 'fusible:16|1'],
      [creerNoeud('tableau', {}, [disj([cable([creerNoeud('prise')], { peSepare: 4 })])]), 'cable:XVB||3|G|2.5'],
      [circuit(creerNoeud('prise', { transformateur: true })), 'prise:terre-enfant'],
      [circuit(creerNoeud('prise', { interrupteur: 2, verrouillage: true })), 'prise-inter'],
      [circuit(creerNoeud('interrupteur', { ouvertureRetardee: true })), 'inter:simple|0|false|false|false|false|false|false'],
      [circuit(creerNoeud('bouton-poussoir', { accesProtege: true })), 'bp:false|false|false|1|false|false'],
      [circuit(creerNoeud('module', { nom: 'Centrale', sorties: ['Bus'] })), 'module:|'],
      [circuit(appareil('Jacuzzi')), 'raccordement:appareil:general'],
      [circuit(creerNoeud('chauffage', { accumulation: true })), 'raccordement:chauffage:'],
      [circuit(creerNoeud('chauffe-eau', { accumulation: true })), 'raccordement:chauffe-eau:'],
      [circuit(creerNoeud('chaudiere', { energie: 'liquide' })), 'raccordement:chaudiere:'],
    ];
    for (const [schema, cle] of cas) {
      const metre = lireMetre({
        quantites: { [cle]: 7 },
        designations: { [cle]: 'Mon nom' },
        unites: { [cle]: 'boite' },
        remarques: { [cle]: 'Ma remarque' },
      });
      const l = lignes(dossier([schema], [], [], metre)).lignes.filter((x) => x.main);
      expect(l, cle).toHaveLength(1);
      expect(l[0], cle).toMatchObject({ quantite: 7, designation: 'Mon nom', unite: 'boite', remarqueTapee: 'Ma remarque' });
      expect(l[0]!.cle, cle).not.toBe(cle);
      const retire = lignes(dossier([schema], [], [], { retirees: [cle] }));
      expect(
        retire.retirees.map((x) => x.cle),
        cle,
        // « Prise avec interrupteur » n'était qu'un double de la prise : retirée autrefois, la prise reste.
      ).toEqual(cle === 'prise-inter' ? [] : [l[0]!.cle]);
    }
  });

  it('ligne qui réunissait deux articles : la quantité à celui dont elle portait le nom, le retrait aux deux', () => {
    const deux = (metre: MetreDossier) => lignes(dossier([circuit(appareil('Sauna'), appareil('Jacuzzi'))], [], [], metre));
    const cle = 'raccordement:appareil:general';
    const l = deux({ quantites: { [cle]: 5 } }).lignes.filter((x) => x.cle.startsWith(cle));
    expect(l.map((x) => [x.cle.split(':').at(-1), x.quantite])).toEqual([
      ['Jacuzzi', 1],
      ['Sauna', 5],
    ]);
    expect(deux({ retirees: [cle] }).retirees).toHaveLength(2);
  });

  it('passé par une ancienne version (versionCles perdu) : repris une seconde fois, rien de perdu ni de doublé', () => {
    const schema = [circuit(appareil('Sauna'), appareil('Jacuzzi'), creerNoeud('chaudiere', { energie: 'liquide' }))];
    const cle = 'raccordement:appareil:general';
    const chaudiere = 'raccordement:chaudiere:';
    const avec = (metre: MetreDossier) => dossier(schema, [], [], metre);
    const reprendre = (m: MetreDossier) => clesAJour(m, () => metreEstime(avec(m)));
    const premier = reprendre({
      quantites: { [cle]: 5, vis: 3 },
      designations: { [cle]: 'Mon sauna' },
      unites: { [cle]: 'boite' },
      remarques: { [cle]: 'À voir' },
      retirees: [chaudiere, 'platre'],
    });
    expect(premier.quantites).toEqual({ [`${cle}:Sauna`]: 5, vis: 3 });
    // L'ancienne version enregistre sans le champ, le reste tel quel.
    const { versionCles: _v, ...perdu } = premier;
    expect(reprendre(perdu)).toEqual(premier);
    expect(metreDuDossier(avec(perdu))).toEqual(metreDuDossier(avec(premier)));
    // Elle y a aussi changé la ligne réunie et l'a retirée : ce qui est déjà sur la nouvelle clé gagne, sans doublon.
    const change = reprendre({
      ...perdu,
      quantites: { ...perdu.quantites, [cle]: 9 },
      retirees: [...perdu.retirees!, chaudiere],
    });
    expect(change.quantites![`${cle}:Sauna`]).toBe(5);
    expect(change.retirees).toEqual(premier.retirees);
    const lignes2 = metreDuDossier(avec(change)).lignes.filter((x) => x.cle.startsWith(cle));
    expect(lignes2.map((x) => [x.designation, x.quantite])).toEqual([
      ['Boîte de raccordement : Jacuzzi', 1],
      ['Mon sauna', 5],
    ]);
  });

  it('une seule fois par dossier : ensuite, rien ne passe d’un article à l’autre ; gardé à la relecture', () => {
    const estimer = () => metreEstime(dossier([creerNoeud('tableau', {}, [dif({ selectif: true })])]));
    const m = clesAJour({ quantites: { [cleDif]: 3 } }, estimer);
    expect(m).toEqual({ versionCles: 2, quantites: { [`${cleDif}|S`]: 3 } });
    expect(lireMetre(JSON.parse(JSON.stringify(m)))).toEqual(m);
    const nouveau: MetreDossier = { versionCles: 2, quantites: { [cleDif]: 3 } };
    expect(clesAJour(nouveau, estimer)).toBe(nouveau);
  });
});
