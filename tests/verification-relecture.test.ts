// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Vérification RGIE : exceptions du texte et dessins moins courants, relus article par article le 24/12/2026.

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { creerNoeud as N, nouveauDocument } from '../src/modele/document';
import type { Noeud } from '../src/modele/types';
import { parleFilEtAmperes, reponseCalibre } from '../src/rgie/calibre';
import { chercherRgie, type IndexRgie } from '../src/rgie/livre';
import { verifier } from '../src/verification/regles';

type P = Record<string, unknown>;
const cable = (section: number, enfants: Noeud[] = [], p: P = {}) => N('cable', { section, ...p }, enfants);
const circuit = (calibre: number, section: number, enfants: Noeud[], p: P = {}, c: P = {}) =>
  N('disjoncteur', { calibre, ...p }, [cable(section, enfants, c)]);
const file = (k: number, type: string, p: P = {}): Noeud[] => {
  let suite: Noeud[] = [];
  for (let i = 0; i < k; i++) suite = [N(type, { ...p }, suite)];
  return suite;
};
const diff = (enfants: Noeud[], p: P = {}) => N('differentiel', { sensibilite: 30, typeDiff: 'A', calibre: 40, ...p }, enfants);
const premier = (n: Noeud, type: string): Noeud | undefined => (n.type === type ? n : n.enfants.map((e) => premier(e, type)).find(Boolean));
/** Dossier neuf (différentiel général 300 mA) avec ces départs. */
const schema = (...departs: Noeud[]) => {
  const racine = nouveauDocument().schema;
  premier(racine, 'differentiel')!.enfants.push(...departs);
  return racine;
};
const eclairages = () => diff([circuit(16, 1.5, file(3, 'point-lumineux')), circuit(16, 1.5, file(3, 'point-lumineux'))]);
const appareil = (type: string) => N('appareil', { type });
const remarques = (r: Noeud) => verifier(r, 'nouvelle').map((x) => `${x.gravite} ${x.regle}`);

describe('installation correcte : pas de fausse erreur', () => {
  it('30 mA placé après le disjoncteur et son câble : les prises sont protégées (4.2.4.3 b)', () => {
    expect(remarques(schema(eclairages(), circuit(20, 2.5, [diff(file(3, 'prise'))])))).toEqual([]);
  });

  it('câble sans terre qui aboutit à un interrupteur, sur un circuit de prises (5.4.3.6)', () => {
    const inter = cable(2.5, [N('interrupteur')], { terre: false, nbConducteurs: 2 });
    expect(remarques(schema(eclairages(), diff([circuit(20, 2.5, [N('prise', {}, [N('prise'), inter])])])))).toEqual([]);
  });

  it('câble sans terre qui aboutit à un interrupteur, sur un circuit d’appareil (5.4.3.6)', () => {
    const inter = cable(2.5, [N('interrupteur')], { terre: false, nbConducteurs: 2 });
    expect(remarques(schema(eclairages(), circuit(20, 2.5, [N('chauffe-eau'), inter])))).toEqual([]);
  });

  it('prises d’appareils fixes (frigo et congélateur) sous le 300 mA seul (4.2.4.3 b, point 1)', () => {
    const prises = [N('prise', {}, [appareil('frigo')]), N('prise', {}, [appareil('congelateur')])];
    expect(remarques(schema(eclairages(), circuit(20, 2.5, prises)))).not.toContain('erreur differentiel-30ma');
  });

  it('prise à verrouillage sans protection enfant (5.3.5.2 a, dernière dérogation)', () => {
    const prise = N('prise', { enfant: false, verrouillage: true });
    expect(remarques(schema(eclairages(), diff([circuit(20, 2.5, [prise])])))).toEqual([]);
  });

  it('prise 24 V derrière un transformateur : pas de terre ni de protection enfant exigées (5.3.5.2)', () => {
    const tbts = N('transformateur', { inscription: '230/24V\n63VA' }, [cable(2.5, [N('prise', { terre: false, enfant: false })])]);
    const r = remarques(schema(eclairages(), diff([circuit(16, 2.5, [tbts])])));
    expect(r).not.toContain('erreur prise-terre');
    expect(r).not.toContain('erreur prise-enfant');
  });

  it('H05VV-F est un câble (gaine), pas un fil (5.2.9.10)', () => {
    const r = schema(eclairages(), circuit(16, 1.5, [N('chaudiere')], {}, { typeCable: 'H05VV-F', pose: 'encastree' }));
    expect(remarques(r)).toEqual([]);
  });

  it('deux circuits d’éclairage dont un suivi d’un fusible : pas « seul circuit d’éclairage » (5.3.5.2 b)', () => {
    const sonnette = N('fusible', { calibre: 2 }, [N('source-sonore')]);
    const r = schema(diff([circuit(16, 1.5, file(3, 'point-lumineux')), circuit(16, 1.5, [N('point-lumineux'), sonnette])]));
    expect(remarques(r)).toEqual([]);
  });

  it('câble derrière un transformateur puis un fusible : pas de règle de section, comme sans fusible', () => {
    const lampe = () => cable(0.75, [N('point-lumineux')]);
    const avec = (suite: Noeud) => remarques(schema(eclairages(), diff([circuit(16, 1.5, [N('transformateur', {}, [suite])])])));
    expect(avec(lampe())).toEqual([]);
    expect(avec(N('fusible', { calibre: 2 }, [lampe()]))).toEqual([]);
  });
});

describe('fautes signalées', () => {
  it('prises sans 30 mA : signalées même quand le circuit continue vers une autre protection (4.2.4.3 b)', () => {
    const suite = circuit(10, 1.5, [N('chaudiere')]);
    const r = schema(eclairages(), circuit(20, 2.5, [N('prise', {}, [N('prise')]), suite]));
    expect(remarques(r)).toContain('erreur differentiel-30ma');
  });

  it('12 prises derrière disjoncteur puis différentiel : comptées (5.3.5.2 b)', () => {
    const r = schema(eclairages(), N('disjoncteur', { calibre: 20 }, [diff([cable(2.5, file(12, 'prise'))])]));
    expect(remarques(r)).toContain('erreur prises-par-circuit');
  });

  it('borne de recharge et prise derrière disjoncteur puis différentiel : circuit non réservé (7.22.3)', () => {
    const r = schema(eclairages(), N('disjoncteur', { calibre: 40 }, [diff([cable(10, [N('borne-recharge'), N('prise')])])]));
    expect(remarques(r)).toContain('erreur borne-prise');
  });

  it('huit prises et une chaudière : neuf socles (5.3.5.2 b, dernier alinéa)', () => {
    const r = schema(eclairages(), diff([circuit(20, 2.5, [...file(8, 'prise'), N('chaudiere')])]));
    expect(remarques(r)).toContain('erreur prises-par-circuit');
  });

  it('prise de terre notée « > 30 » : plus de 30 Ω (4.2.4.3 b, 10e alinéa)', () => {
    const r = schema(eclairages(), circuit(32, 6, [appareil('cuisiniere')]));
    premier(r, 'terre')!.proprietes.resistance = '> 30';
    expect(remarques(r)).toContain('erreur terre-30-ohms');
  });

  it('disjoncteur différentiel de 1,5 kA en première ligne : 3 kA au moins (5.3.5.5 e)', () => {
    const p = { disjoncteur: true, calibre: 20, pouvoirCoupure: 1.5 };
    expect(remarques(schema(eclairages(), diff([cable(2.5, file(2, 'prise'))], p)))).toContain('erreur pouvoir-coupure');
  });

  it('différentiel général de 25 A derrière le disjoncteur de branchement : il est en tête (5.3.5.3 a)', () => {
    const r = schema(eclairages());
    const general = premier(r, 'differentiel')!;
    general.proprietes.calibre = 25;
    const coffret = premier(r, 'tableau')!;
    coffret.enfants = coffret.enfants.map((e) => (e === general ? N('disjoncteur', { calibre: 40 }, [general]) : e));
    expect(remarques(r)).toContain('erreur differentiel-tete-40a');
  });

  it('partie ancienne : prise avec broche de terre sur un câble sans terre, à vérifier (8.2.1, 6 b, dernier alinéa)', () => {
    const r = schema(eclairages(), diff([circuit(20, 2.5, file(2, 'prise', { terre: true }), {}, { terre: false })]));
    expect(verifier(r, 'existante', 'avant-1981').map((x) => [x.regle, x.gravite])).toEqual([['prise-terre', 'attention']]);
  });
});

describe('nuances', () => {
  const avecDiff = (max: number, contenu: Noeud[], p: P = {}) => circuit(20, 2.5, [diff(contenu, { sensibilite: max, ...p })]);

  it('prise placée avant le 30 mA du circuit : non protégée ; derrière un 300 mA de plus : non plus', () => {
    const avant = schema(eclairages(), circuit(20, 2.5, [N('prise'), N('prise'), diff(file(3, 'prise'))]));
    expect(remarques(avant)).toEqual(['erreur differentiel-30ma']);
    expect(remarques(schema(eclairages(), avecDiff(300, file(3, 'prise'))))).toEqual(['erreur differentiel-30ma']);
  });

  it('prise d’un appareil peut-être mobile : à vérifier ; prise libre à côté d’un frigo : non conforme', () => {
    const general = N('prise', {}, [appareil('general')]);
    expect(remarques(schema(eclairages(), circuit(20, 2.5, [general])))).toEqual(['attention differentiel-30ma']);
    const libre = [N('prise', {}, [appareil('frigo')]), N('prise')];
    expect(remarques(schema(eclairages(), circuit(20, 2.5, libre)))).toEqual(['erreur differentiel-30ma']);
  });

  it('huit prises et des lampes : à vérifier ; six prises et dix spots sur un interrupteur : rien', () => {
    const lampes = () => N('interrupteur', {}, file(10, 'point-lumineux'));
    const r = (k: number) => remarques(schema(eclairages(), diff([circuit(20, 2.5, [...file(k, 'prise'), lampes()])])));
    expect(r(8)).toEqual(['attention prises-par-circuit']);
    expect(r(6)).toEqual([]);
  });

  it('appareil de circuit dédié ou branché sur une prise : pas compté en plus (5.2.1.2)', () => {
    const four = remarques(schema(eclairages(), diff([circuit(20, 2.5, [...file(8, 'prise'), appareil('four')])])));
    expect(four).toEqual(['erreur circuit-dedie']);
    const huit = [...file(7, 'prise'), N('prise', {}, [appareil('frigo')])];
    expect(remarques(schema(eclairages(), diff([circuit(20, 2.5, huit)])))).toEqual([]);
  });

  it('plus de 30 Ω : 16 prises et un appareil fixe sur un 30 mA, à vérifier (4.2.4.3 b)', () => {
    const prises = () => circuit(20, 2.5, file(8, 'prise'));
    const r = schema(eclairages(), diff([prises(), prises(), circuit(16, 1.5, [N('chaudiere')])]));
    premier(r, 'terre')!.proprietes.resistance = '45';
    expect(remarques(r)).toEqual(['attention terre-30-ohms']);
  });

  it('deux bornes sur un circuit : une seule remarque, à vérifier (7.22.3) ; avec une prise, non conforme une seule fois', () => {
    const r = (contenu: Noeud[], typeDiff = 'B') => remarques(schema(eclairages(), diff([circuit(40, 10, contenu)], { typeDiff })));
    expect(r(file(2, 'borne-recharge'))).toEqual(['attention borne-dediee']);
    expect(r([...file(2, 'borne-recharge'), N('prise')])).toEqual(['erreur borne-prise']);
    expect(r(file(2, 'borne-recharge'), 'A')).toEqual(['attention borne-dediee', 'attention borne-differentiel']);
  });

  it('transformateur 230/230 V : la prise garde les règles du 230 V', () => {
    const t = N('transformateur', { inscription: '230/230V' }, [cable(2.5, [N('prise', { terre: false })])]);
    expect(remarques(schema(eclairages(), diff([circuit(16, 2.5, [t])])))).toContain('erreur prise-terre');
  });

  it('câble trop fin pour son fusible, même en très basse tension (tableau 4.11)', () => {
    const t = N('transformateur', {}, [N('fusible', { calibre: 10 }, [cable(0.75, [N('point-lumineux')])])]);
    expect(remarques(schema(eclairages(), diff([circuit(16, 1.5, [t])])))).toEqual(['erreur calibre-section']);
  });

  it('H07V-K reste un fil ; câble sans terre vers une lampe d’un circuit de prises : comme avant', () => {
    const fil = schema(eclairages(), circuit(16, 1.5, [N('chaudiere')], {}, { typeCable: 'H07V-K', pose: 'encastree' }));
    expect(remarques(fil)).toEqual(['erreur fils-sans-conduit']);
    const lampe = cable(2.5, [N('point-lumineux')], { terre: false });
    expect(remarques(schema(eclairages(), diff([circuit(20, 2.5, [N('prise', {}, [lampe])])])))).toEqual(['erreur prise-terre']);
  });

  it('différentiel de 25 A d’un seul circuit : pas en tête de l’installation', () => {
    const racine = nouveauDocument().schema;
    const general = premier(racine, 'differentiel')!;
    general.enfants.push(eclairages(), N('disjoncteur', { calibre: 20 }, [diff([cable(2.5, file(2, 'prise'))], { calibre: 25 })]));
    expect(remarques(racine)).toEqual([]);
  });

  it('un seul disjoncteur devant le différentiel de toute l’installation : à l’origine ; plusieurs circuits : à vérifier', () => {
    const sansGeneral = (...departs: Noeud[]) => {
      const racine = nouveauDocument().schema;
      const coffret = premier(racine, 'tableau')!;
      coffret.enfants = [...coffret.enfants.filter((e) => e.type !== 'differentiel'), ...departs];
      return racine;
    };
    const depart = () => avecDiff(30, file(3, 'prise'));
    expect(remarques(sansGeneral(depart()))).toEqual([]);
    expect(remarques(sansGeneral(depart(), depart()))).toEqual(['attention differentiel-general', 'attention differentiel-general']);
    expect(remarques(sansGeneral(circuit(20, 2.5, [N('chauffe-eau')])))).toEqual(['erreur differentiel-general']);
  });

  it('cadres des panneaux : sauf si le fabricant l’interdit (7.112.2)', () => {
    const r = verifier(schema(eclairages(), circuit(20, 4, [N('onduleur', {}, [N('panneau-solaire')])])));
    expect(r.find((x) => x.regle === 'photovoltaique-mentions')?.message).toContain('sauf si le fabricant l’interdit');
  });
});

describe('messages justes', () => {
  it('différentiel réservé à la borne : une réserve vide n’est pas « d’autres circuits » (7.22.4.1)', () => {
    const r = schema(eclairages(), diff([circuit(40, 10, [N('borne-recharge')]), N('disjoncteur', { calibre: 16 })], { typeDiff: 'B' }));
    expect(remarques(r)).toEqual([]);
  });

  it('différentiel de la borne placé après son disjoncteur et son câble : il est bien réservé à la borne (7.22.4.1)', () => {
    const r = schema(eclairages(), circuit(40, 10, [diff([N('borne-recharge')], { typeDiff: 'B' })]));
    expect(remarques(r)).toEqual([]);
  });

  it('borne : type du différentiel non précisé, dit en toutes lettres', () => {
    const r = schema(eclairages(), diff([circuit(40, 10, [N('borne-recharge')])], { typeDiff: '' }));
    expect(verifier(r, 'nouvelle').find((x) => x.regle === 'borne-differentiel')?.message).toContain('non précisé');
  });

  it('recherche dans le RGIE : la phrase du tableau 4.11 est dans 4.4.1.4, pas dans 4.4.2.2', () => {
    const ix = JSON.parse(readFileSync('public/rgie/livre1-fr.json', 'utf8')) as IndexRgie;
    expect(chercherRgie(ix, 'intensité nominale maximale des coupe-circuit').trouves[0]?.titre?.n).toBe('4.4.1.4');
  });

  it('recherche dans le RGIE : chaque endroit est annoncé sous le titre qui le précède (fr, nl, de)', () => {
    for (const l of ['fr', 'nl', 'de']) {
      const ix = JSON.parse(readFileSync(`public/rgie/livre1-${l}.json`, 'utf8')) as IndexRgie;
      const { trouves } = chercherRgie(ix, { fr: 'différentiel', nl: 'differentieel', de: 'Differenzstrom' }[l]!);
      expect(trouves.length).toBeGreaterThan(20);
      for (const x of trouves) expect(x.titre!.p).toBeLessThanOrEqual(x.page);
    }
  });

  it('« 5.3.5.2 a » est un article, pas 5,2 ampères', () => {
    expect(reponseCalibre('fr', 'quel câble selon 5.3.5.2 a')).toEqual([]);
    expect(parleFilEtAmperes('quel câble selon 5.3.5.2 a')).toBe(false);
    expect(reponseCalibre('fr', 'quel câble pour 12,5 A').join()).toContain('12,5 A');
    expect(reponseCalibre('fr', 'quel câble pour 16 ou 20 A')).toHaveLength(2);
  });
});
