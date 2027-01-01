// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa

import { describe, expect, it } from 'vitest';
import { creerNoeud, nouveauDocument } from '../src/modele/document';
import type { Noeud } from '../src/modele/types';
import { verifier } from '../src/verification/regles';

const N = creerNoeud;
const cable = (section: number, enfants: Noeud[] = [], p: Record<string, unknown> = {}) => N('cable', { section, ...p }, enfants);
const circuit = (calibre: number, section: number, enfants: Noeud[], p: Record<string, unknown> = {}, c: Record<string, unknown> = {}) =>
  N('disjoncteur', { calibre, ...p }, [cable(section, enfants, c)]);
const guirlande = (k: number, type: string, p: Record<string, unknown> = {}): Noeud[] => {
  let suite: Noeud[] = [];
  for (let i = 0; i < k; i++) suite = [N(type, { ...p }, suite)];
  return suite;
};
const diff30 = (enfants: Noeud[], p: Record<string, unknown> = {}) =>
  N('differentiel', { sensibilite: 30, typeDiff: 'A', calibre: 40, ...p }, enfants);

/** Schéma : différentiel général 300 mA, tableau, puis les départs donnés. */
function schema(...departs: Noeud[]): Noeud {
  const doc = nouveauDocument();
  const tableau = doc.schema.enfants[0]!.enfants[0]!.enfants[0]!.enfants[0]!.enfants[1]!; // différentiel 300 mA, dans le coffret (après le câble compteur → coffret)
  tableau.enfants.push(...departs);
  return doc.schema;
}
const regles = (racine: Noeud) => verifier(racine).map((r) => r.regle);
/** Deux circuits d'éclairage corrects, pour ne pas déclencher la règle « deux circuits ». */
const eclairages = () => [circuit(16, 1.5, guirlande(3, 'point-lumineux')), circuit(16, 1.5, guirlande(3, 'point-lumineux'))];

describe('vérification RGIE', () => {
  it('une installation correcte ne donne aucune remarque', () => {
    const r = schema(
      diff30([circuit(20, 2.5, guirlande(8, 'prise', { nombre: 2 })), ...eclairages()]),
      diff30([circuit(20, 2.5, [N('appareil', { type: 'lave-linge' })])]),
      circuit(32, 6, [N('appareil', { type: 'cuisiniere' })]),
    );
    expect(verifier(r)).toEqual([]);
  });

  it('calibre trop fort pour la section (4.4.1.4, tableau 4.11)', () => {
    const r = schema(diff30([circuit(32, 2.5, guirlande(2, 'prise')), ...eclairages()]));
    const [rem] = verifier(r);
    expect(rem?.regle).toBe('calibre-section');
    expect(rem?.article).toContain('4.4.1.4');
    expect(rem?.message).toContain('Au maximum 20 A');
    expect(rem?.correction).toContain('6 mm²');
    // Fusible : colonne des fusibles (16 A au plus sur 2,5 mm²).
    const f = schema(diff30([N('fusible', { calibre: 20, poles: 2 }, [cable(2.5, guirlande(2, 'prise'))]), ...eclairages()]));
    expect(regles(f)).toContain('calibre-section');
  });

  it('1 mm² : interdit, admis en partie ancienne à 10 A avec rappel de l’affichette (8.2.1)', () => {
    const neuf = schema(diff30([circuit(10, 1, guirlande(2, 'point-lumineux')), ...eclairages()]));
    expect(regles(neuf)).toContain('section-minimale');
    const ancien = schema(diff30([circuit(10, 1, guirlande(2, 'point-lumineux'), { partieAncienne: true }), ...eclairages()]));
    expect(regles(ancien)).toEqual(['affichette-1mm2']);
    const trop = schema(diff30([circuit(16, 1, guirlande(2, 'point-lumineux'), { partieAncienne: true }), ...eclairages()]));
    expect(regles(trop)).toContain('calibre-section');
  });

  it('prises en 1,5 mm² interdites (5.2.1.2), admises en partie ancienne', () => {
    expect(regles(schema(diff30([circuit(16, 1.5, guirlande(2, 'prise')), ...eclairages()])))).toEqual(['section-minimale']);
    expect(regles(schema(diff30([circuit(16, 1.5, guirlande(2, 'prise'), { partieAncienne: true }), ...eclairages()])))).toEqual([]);
  });

  it('plus de 8 prises (5.3.5.2 b), admis en partie ancienne (8.2.1, 6 b)', () => {
    expect(regles(schema(diff30([circuit(20, 2.5, guirlande(9, 'prise')), ...eclairages()])))).toEqual(['prises-par-circuit']);
    expect(regles(schema(diff30([circuit(20, 2.5, guirlande(9, 'prise'), { partieAncienne: true }), ...eclairages()])))).toEqual([]);
  });

  it('prises et éclairage sans 30 mA (4.2.4.3 b), admis en partie ancienne sauf lave-linge (8.2.1, 16)', () => {
    expect(regles(schema(circuit(20, 2.5, guirlande(3, 'prise')), diff30(eclairages())))).toEqual(['differentiel-30ma']);
    // Tableau entier coché « partie ancienne » : la case vaut pour tout ce qui suit.
    const r = schema(circuit(20, 2.5, guirlande(3, 'prise')), ...eclairages());
    const tableau = r.enfants[0]!.enfants[0]!.enfants[0]!.enfants[0]!.enfants[1]!; // différentiel 300 mA, dans le coffret
    tableau.proprietes.partieAncienne = true;
    expect(regles(r)).toEqual([]);
    tableau.enfants.push(circuit(20, 2.5, [N('appareil', { type: 'lave-linge' })]));
    expect(regles(r)).toEqual(['differentiel-30ma']);
    // Une seule prise : peut-être pour un appareil fixe → « à vérifier ».
    const seule = verifier(schema(circuit(20, 2.5, guirlande(1, 'prise')), diff30(eclairages())));
    expect(seule.map((x) => x.gravite)).toEqual(['attention']);
  });

  it('plus de 8 circuits par 30 mA (4.2.4.3 b), admis en partie ancienne', () => {
    const neuf = Array.from({ length: 7 }, () => circuit(20, 2.5, guirlande(2, 'prise')));
    expect(regles(schema(diff30([...neuf, ...eclairages()])))).toEqual(['circuits-par-30ma']);
    expect(regles(schema(diff30([...neuf, ...eclairages()], { partieAncienne: true })))).toEqual([]);
  });

  it('appareils sur circuit dédié (5.2.1.2), admis en partie ancienne', () => {
    const avec = [N('appareil', { type: 'four' }, [N('prise')])];
    expect(regles(schema(diff30([circuit(20, 2.5, avec), ...eclairages()])))).toEqual(['circuit-dedie']);
    const ancien = [N('appareil', { type: 'four' }, [N('prise')])];
    expect(regles(schema(diff30([circuit(20, 2.5, ancien, { partieAncienne: true }), ...eclairages()])))).toEqual([]);
  });

  it('appareil branché sur sa prise (cordon) : un seul point, circuit dédié permis (5.2.1.2)', () => {
    const branche = [N('prise', {}, [N('appareil', { type: 'lave-linge' })])];
    expect(regles(schema(diff30([circuit(20, 2.5, branche), ...eclairages()])))).toEqual([]);
    const four = [N('prise', {}, [N('appareil', { type: 'four' })])];
    expect(regles(schema(diff30([circuit(20, 2.5, four), ...eclairages()])))).toEqual([]);
    // Une autre prise sur le même circuit reste interdite.
    const deux = [N('prise', {}, [N('prise', {}, [N('appareil', { type: 'four' })])])];
    expect(regles(schema(diff30([circuit(20, 2.5, deux), ...eclairages()])))).toEqual(['circuit-dedie']);
  });

  it('différentiels : type AC, 300 mA, 40 A en tête (4.2.4.3 b, 5.3.5.3 a)', () => {
    const r = schema(diff30([circuit(20, 2.5, guirlande(2, 'prise')), ...eclairages()], { typeDiff: 'AC' }));
    expect(regles(r)).toEqual(['differentiel-type']);
    const general = r.enfants[0]!.enfants[0]!.enfants[0]!.enfants[0]!.enfants[1]!;
    general.proprietes.calibre = 25;
    expect(regles(r)).toContain('differentiel-tete-40a');
    general.proprietes.partieAncienne = true;
    expect(regles(r)).not.toContain('differentiel-tete-40a');
    const sans30 = schema(circuit(16, 1.5, [N('chauffage')]), diff30(eclairages()));
    sans30.enfants[0]!.enfants[0]!.enfants[0]!.enfants[0]!.enfants[1]!.proprietes.sensibilite = 500;
    expect(regles(sans30)).toEqual(['differentiel-general']);
  });

  it('disjoncteur unipolaire (4.4.4.2) et pouvoir de coupure (5.3.5.5)', () => {
    const r = schema(diff30([circuit(20, 2.5, guirlande(2, 'prise'), { poles: 1, pouvoirCoupure: 1.5 }), ...eclairages()]));
    expect(regles(r).sort()).toEqual(['disjoncteur-unipolaire', 'pouvoir-coupure']);
  });

  it('prises sans terre : interdit, admis en partie ancienne derrière un 30 mA (8.2.1, 6 b)', () => {
    const sans = () => circuit(20, 2.5, guirlande(2, 'prise', { terre: false }), {}, { terre: false });
    expect(regles(schema(diff30([sans(), ...eclairages()])))).toEqual(['prise-terre']);
    const ancien = sans();
    ancien.proprietes.partieAncienne = true;
    expect(regles(schema(diff30([ancien, ...eclairages()])))).toEqual([]);
    const ancienSans30 = sans();
    ancienSans30.proprietes.partieAncienne = true;
    expect(regles(schema(ancienSans30, diff30(eclairages())))).toEqual(['prise-terre']);
  });

  it('un seul circuit d’éclairage (5.3.5.2 b) : à vérifier, admis en partie ancienne (8.2.1, 14)', () => {
    expect(verifier(schema(diff30([circuit(16, 1.5, guirlande(3, 'point-lumineux'))]))).map((x) => [x.regle, x.gravite])).toEqual([
      ['deux-circuits-eclairage', 'attention'],
    ]);
    expect(regles(schema(diff30([circuit(16, 1.5, guirlande(3, 'point-lumineux'), { partieAncienne: true })])))).toEqual([]);
  });

  it('borne de recharge (7.22) : circuit dédié, 30 mA type B ou A + RDC-DD', () => {
    const borne = (p: Record<string, unknown> = {}) => N('borne-recharge', p);
    const bonne = schema(diff30([circuit(40, 10, [borne()])], { typeDiff: 'B' }), diff30(eclairages()));
    expect(regles(bonne)).toEqual([]);
    const typeA = schema(diff30([circuit(40, 10, [borne()])]), diff30(eclairages()));
    expect(regles(typeA)).toEqual(['borne-differentiel']);
    const rdcdd = schema(diff30([circuit(40, 10, [borne({ rdcdd: true })])]), diff30(eclairages()));
    expect(regles(rdcdd)).toEqual([]);
    const partage = schema(diff30([circuit(40, 10, [borne()]), ...eclairages()], { typeDiff: 'B' }));
    expect(regles(partage)).toEqual(['borne-differentiel']);
    const parPrise = schema(diff30([circuit(20, 2.5, [N('prise', {}, [borne()])])], { typeDiff: 'B' }), diff30(eclairages()));
    expect(regles(parPrise)).toContain('borne-prise');
  });

  it('les règles de section ne s’appliquent pas derrière un transformateur (TBTS)', () => {
    const r = schema(diff30([circuit(16, 1.5, [N('transformateur', {}, [cable(0.8, [N('point-lumineux')])])]), ...eclairages()]));
    expect(regles(r)).toEqual([]);
  });

  it('chaque remarque cite le texte du RGIE et porte un nom de règle', async () => {
    const { NOMS_REGLES } = await import('../src/verification/regles');
    const r = schema(
      N('disjoncteur', { calibre: 32, poles: 1, pouvoirCoupure: 1.5 }, [cable(1, guirlande(10, 'prise'), { terre: false })]),
      N('differentiel', { sensibilite: 30, typeDiff: 'AC', calibre: 25 }, [circuit(16, 1.5, [N('point-lumineux'), N('chauffage')])]),
    );
    const rem = verifier(r);
    expect(rem.length).toBeGreaterThan(5);
    for (const x of rem) {
      expect(x.citation, x.regle).toBeTruthy();
      expect(NOMS_REGLES[x.regle], x.regle).toBeTruthy();
    }
  });

  it('partie « ancien RGIE » : dérogations de 8.2.2 (30 mA, 8 prises, circuits dédiés), mais pas pour la terre ni le 1 mm² avec prises', () => {
    const a = { partieAncienRgie: true };
    const r = schema(
      circuit(20, 2.5, [...guirlande(10, 'prise'), N('point-lumineux'), N('appareil', { type: 'four' })], a),
      ...eclairages().map((e) => diff30([e])),
    );
    expect(regles(r)).toEqual([]);
    expect(regles(schema(diff30([circuit(16, 1.5, guirlande(2, 'prise'), a), ...eclairages()])))).toEqual(['section-minimale']);
    expect(regles(schema(diff30([circuit(20, 2.5, guirlande(2, 'prise'), a, { terre: false }), ...eclairages()])))).toEqual([
      'prise-terre',
    ]);
    // 1 mm² sans prises : admis pour certains câbles d'avant 1986, donc à vérifier.
    const fin = verifier(schema(diff30([circuit(10, 1, guirlande(2, 'point-lumineux'), a), ...eclairages()])));
    expect(fin.map((x) => [x.regle, x.gravite])).toEqual([['section-minimale', 'attention']]);
    // Type AC et différentiel général de 25 A : à vérifier, pas non conforme.
    const d = schema(N('differentiel', { sensibilite: 30, typeDiff: 'AC', calibre: 40, partieAncienRgie: true }, eclairages()));
    expect(verifier(d).map((x) => [x.regle, x.gravite])).toEqual([['differentiel-type', 'attention']]);
  });

  it('circuit sans rien à alimenter en 0,75 mm² : peut-être un circuit de commande, à vérifier (tableau 5.1)', () => {
    const r = schema(diff30([circuit(6, 0.75, [N('bouton-poussoir')]), ...eclairages()]));
    expect(verifier(r).map((x) => [x.regle, x.gravite])).toEqual([['section-minimale', 'attention']]);
  });

  it('pouvoir de coupure < 3 kA : non conforme en première ligne, à vérifier derrière une autre protection (5.3.5.5 e)', () => {
    const premier = verifier(schema(diff30([circuit(16, 1.5, [N('point-lumineux')], { pouvoirCoupure: 1.5 }), ...eclairages()])));
    expect(premier.map((x) => [x.regle, x.gravite])).toEqual([['pouvoir-coupure', 'erreur']]);
    const aval = verifier(
      schema(
        diff30([
          N('disjoncteur', { calibre: 25 }, [cable(4, [circuit(16, 1.5, [N('point-lumineux')], { pouvoirCoupure: 1.5 })])]),
          ...eclairages(),
        ]),
      ),
    );
    expect(aval.map((x) => [x.regle, x.gravite])).toEqual([['pouvoir-coupure', 'attention']]);
  });

  it('installation nouvelle, existante ou non précisée : dérogations de 8.2 (non conforme, rien, ou à vérifier)', () => {
    const r = schema(diff30([circuit(20, 2.5, guirlande(9, 'prise')), ...eclairages()]));
    const g = (nature: '' | 'nouvelle' | 'existante') => verifier(r, nature).map((x) => [x.regle, x.gravite]);
    expect(g('nouvelle')).toEqual([['prises-par-circuit', 'erreur']]);
    expect(g('')).toEqual([['prises-par-circuit', 'attention']]);
    expect(verifier(r)[0]?.article).toContain('8.2.2, 6');
    expect(g('existante')).toEqual([]);
    // Sans dérogation (calibre trop fort) : non conforme dans tous les cas.
    const c = schema(diff30([circuit(32, 2.5, guirlande(2, 'prise')), ...eclairages()]));
    expect(verifier(c, 'existante').map((x) => x.gravite)).toEqual(['erreur']);
    // Prises sans terre derrière un 30 mA : admis avant 1981 seulement, donc à vérifier si on ne sait pas.
    const t = schema(diff30([circuit(20, 2.5, guirlande(2, 'prise'), {}, { terre: false }), ...eclairages()]));
    expect(verifier(t).map((x) => x.gravite)).toEqual(['attention']);
    expect(verifier(t, 'nouvelle').map((x) => x.gravite)).toEqual(['erreur']);
  });

  it('installation existante : l’époque répondue avant la vérification remplace les cases du schéma', () => {
    // Prises sans terre derrière un 30 mA : admis avant 1981 (8.2.1, 6 b), pas en ancien RGIE.
    const t = schema(diff30([circuit(20, 2.5, guirlande(2, 'prise', { terre: false }), {}, { terre: false }), ...eclairages()]));
    expect(verifier(t, 'existante', 'avant-1981')).toEqual([]);
    expect(verifier(t, 'existante', 'ancien-rgie').map((x) => x.gravite)).toEqual(['erreur']);
    // 9 prises sur un circuit : admis pour l'existant (8.2.2, 6), pas selon le RGIE actuel.
    const r = schema(diff30([circuit(20, 2.5, guirlande(9, 'prise')), ...eclairages()]));
    expect(verifier(r, 'existante', 'ancien-rgie')).toEqual([]);
    expect(verifier(r, 'existante', 'actuel').map((x) => [x.regle, x.gravite])).toEqual([['prises-par-circuit', 'erreur']]);
    // Une époque n'a pas d'effet sur une installation nouvelle.
    expect(verifier(r, 'nouvelle', 'avant-1981').map((x) => x.gravite)).toEqual(['erreur']);
  });

  it('commencée du 1/6/2020 au 31/5/2023 : ce qu’a ajouté l’arrêté du 5/3/2023 est admis (6.5.8.1, 1), le reste non', () => {
    const neuf = Array.from({ length: 7 }, () => circuit(20, 2.5, guirlande(2, 'prise')));
    const de = (r: Noeud, epoque: '2020-2023' | 'actuel') => verifier(r, 'existante', epoque).map((x) => [x.regle, x.gravite]);
    const neufCircuits = schema(diff30([...neuf, ...eclairages()]));
    expect(de(neufCircuits, '2020-2023')).toEqual([]);
    expect(de(neufCircuits, 'actuel')).toEqual([['circuits-par-30ma', 'erreur']]);
    // Prises et éclairage sans 30 mA : admis ; un lave-linge, non.
    const sans30 = schema(circuit(20, 2.5, guirlande(2, 'prise')), ...eclairages());
    expect(de(sans30, '2020-2023')).toEqual([]);
    expect(de(sans30, 'actuel').map(([r]) => r)).toContain('differentiel-30ma');
    const linge = schema(circuit(20, 2.5, [N('appareil', { type: 'lave-linge' })]), diff30(eclairages()));
    expect(de(linge, '2020-2023')).toEqual([['differentiel-30ma', 'erreur']]);
    // Neuf prises sur un circuit : jamais admis depuis 2020.
    expect(de(schema(diff30([circuit(20, 2.5, guirlande(9, 'prise')), ...eclairages()])), '2020-2023')).toEqual([
      ['prises-par-circuit', 'erreur'],
    ]);
    // Une époque n'a pas d'effet sur une installation nouvelle ; la remarque dit depuis quand.
    const r = verifier(neufCircuits, 'nouvelle', '2020-2023');
    expect(r.map((x) => x.gravite)).toEqual(['erreur']);
    expect(r[0]!.message).toContain('1/6/2023');
  });

  it('les disjoncteurs de réserve (rien derrière) ne comptent pas dans les 8 circuits d’un 30 mA', () => {
    const r = schema(
      diff30([
        ...eclairages(),
        ...Array.from({ length: 6 }, () => circuit(16, 1.5, [N('point-lumineux')])),
        ...Array.from({ length: 4 }, () => N('disjoncteur', { calibre: 16 })),
      ]),
    );
    expect(regles(r)).toEqual([]);
  });
});

describe('vérification RGIE, lot C', () => {
  /** Note la résistance de la prise de terre (symbole de terre du nouveau dossier). */
  const avecTerre = (racine: Noeud, resistance: string) => {
    const chercher = (n: Noeud): Noeud | undefined => (n.type === 'terre' ? n : n.enfants.map(chercher).find(Boolean));
    chercher(racine)!.proprietes.resistance = resistance;
    return racine;
  };

  it('chauffage noyé dans une paroi : différentiel séparé de 100 mA au plus (4.2.4.3 b)', () => {
    const sans = schema(...eclairages().map((c) => diff30([c])), circuit(16, 2.5, [N('chauffage', { noye: true })]));
    expect(regles(sans)).toEqual(['chauffage-noye']);
    expect(verifier(sans)[0]!.gravite).toBe('erreur');
    const separe = schema(
      ...eclairages().map((c) => diff30([c])),
      N('differentiel', { sensibilite: 100, typeDiff: 'A', calibre: 40 }, [circuit(16, 2.5, [N('chauffage', { noye: true })])]),
    );
    expect(regles(separe)).toEqual([]);
    const melange = schema(diff30([circuit(16, 2.5, [N('chauffage', { noye: true })]), ...eclairages()]));
    expect(verifier(melange).map((r) => [r.regle, r.gravite])).toEqual([['chauffage-noye', 'attention']]);
    // Chauffage ordinaire : rien.
    expect(regles(schema(...eclairages().map((c) => diff30([c])), circuit(16, 2.5, [N('chauffage')])))).toEqual([]);
  });

  it('prise de terre : moins de 100 Ω (4.2.3.2) ; plus de 30 Ω : deux 30 mA et 100 mA pour le reste (4.2.4.3 b)', () => {
    const base = () =>
      schema(diff30([circuit(20, 2.5, guirlande(2, 'prise')), ...eclairages()]), circuit(32, 6, [N('appareil', { type: 'cuisiniere' })]));
    expect(regles(avecTerre(base(), '< 30'))).toEqual([]);
    expect(regles(avecTerre(base(), '25'))).toEqual([]);
    expect(regles(avecTerre(base(), '120'))).toContain('terre-100-ohms');
    const r = verifier(avecTerre(base(), '59,1'), 'nouvelle');
    expect(r.map((x) => x.regle)).toEqual(['terre-30-ohms', 'terre-30-ohms']);
    expect(r.every((x) => x.gravite === 'erreur')).toBe(true);
    expect(r[1]!.message).toContain('100 mA');
    // Deux 30 mA et un 100 mA devant la cuisinière : conforme.
    const bon = schema(
      diff30([circuit(20, 2.5, guirlande(2, 'prise'))]),
      diff30(eclairages()),
      N('differentiel', { sensibilite: 100, typeDiff: 'A', calibre: 40 }, [circuit(32, 6, [N('appareil', { type: 'cuisiniere' })])]),
    );
    expect(regles(avecTerre(bon, '59,1'))).toEqual([]);
    // Plus de 16 socles sur un 30 mA.
    const seize = schema(
      diff30([circuit(20, 2.5, guirlande(8, 'prise')), circuit(20, 2.5, guirlande(8, 'prise')), circuit(20, 2.5, guirlande(1, 'prise'))]),
      diff30(eclairages()),
    );
    expect(regles(avecTerre(seize, '40'))).toEqual(['terre-30-ohms']);
    // Installation existante : « à vérifier ».
    expect(verifier(avecTerre(base(), '59,1'), 'existante').every((x) => x.gravite === 'attention')).toBe(true);
  });

  it('section du conducteur de protection séparé (5.4.3.2, tableau 5.10) : à vérifier', () => {
    const r = schema(
      ...eclairages().map((c) => diff30([c])),
      circuit(25, 4, [N('appareil', { type: 'cuisiniere' })], {}, { peSepare: '2,5' }),
    );
    expect(verifier(r).map((x) => [x.regle, x.gravite])).toEqual([['section-pe', 'attention']]);
    const ok = schema(
      ...eclairages().map((c) => diff30([c])),
      circuit(25, 4, [N('appareil', { type: 'cuisiniere' })], {}, { peSepare: '4' }),
    );
    expect(regles(ok)).toEqual([]);
  });

  it('appareil alimenté par un câble sans conducteur de protection (5.4.3.6) : non conforme si l’installation est nouvelle, sinon à vérifier', () => {
    const r = schema(...eclairages().map((c) => diff30([c])), circuit(16, 2.5, [N('chauffe-eau')], {}, { terre: false }));
    const gravite = (x: Parameters<typeof verifier>[1]) =>
      verifier(r, x)
        .filter((y) => y.regle === 'masse-terre')
        .map((y) => y.gravite);
    expect(verifier(r).map((x) => [x.regle, x.gravite])).toEqual([['masse-terre', 'attention']]);
    expect(gravite('nouvelle')).toEqual(['erreur']);
    expect(gravite('existante')).toEqual(['attention']);
  });

  it('fils sans conduit : encastrés interdits (5.2.9.10), apparents à vérifier (5.2.9.5)', () => {
    const fils = (pose: string, conduit: boolean) =>
      schema(
        diff30([
          circuit(16, 1.5, guirlande(2, 'point-lumineux'), {}, { typeCable: 'VOB', pose, conduit }),
          circuit(16, 1.5, guirlande(2, 'point-lumineux')),
        ]),
      );
    expect(verifier(fils('encastree', false)).map((x) => [x.regle, x.gravite])).toEqual([['fils-sans-conduit', 'erreur']]);
    expect(verifier(fils('apparente', false)).map((x) => [x.regle, x.gravite])).toEqual([['fils-sans-conduit', 'attention']]);
    expect(regles(fils('encastree', true))).toEqual([]);
  });

  it('schéma TN-C interdit en domestique (4.2.3.4) et sources dessinées (3.1.2.2 a)', () => {
    const r = schema(diff30(eclairages()));
    expect(verifier(r, '', '', { schemaTerre: 'TN-C' }).map((x) => x.regle)).toEqual(['schema-tn-c']);
    expect(verifier(r, '', '', { schemaTerre: 'TT' })).toEqual([]);
    const pv = schema(diff30(eclairages()), circuit(20, 4, [N('onduleur')]));
    expect(regles(pv)).toEqual(['sources-schema', 'photovoltaique-mentions']);
    const avecPanneaux = schema(diff30(eclairages()), circuit(20, 4, [N('onduleur', {}, [N('panneau-solaire')])]));
    expect(regles(avecPanneaux)).toEqual(['photovoltaique-mentions']);
  });
});

describe('vérification RGIE, lot D (photovoltaïque)', () => {
  const pv = (cable: Record<string, unknown>, onduleur: Record<string, unknown>, diff: Record<string, unknown> = {}) =>
    schema(diff30(eclairages()), diff30([circuit(20, 4, [N('onduleur', onduleur, [N('panneau-solaire')])], {}, cable)], diff));

  it('rappel des mesures sur place (7.112.2) seulement s’il y a du photovoltaïque', () => {
    expect(verifier(pv({}, {})).map((r) => [r.regle, r.gravite])).toEqual([['photovoltaique-mentions', 'info']]);
    expect(regles(schema(diff30(eclairages())))).toEqual([]);
  });

  it('type du différentiel de l’onduleur non précisé (5.3.5.3 a) : à vérifier', () => {
    // Le différentiel général (type A) protège aussi l'onduleur : rien.
    expect(regles(pv({}, {}, { typeDiff: '' }))).toEqual(['photovoltaique-mentions']);
    const r = pv({}, {}, { typeDiff: '' });
    const general = (n: Noeud): Noeud | undefined =>
      n.type === 'differentiel' && n.proprietes.sensibilite === 300 ? n : n.enfants.map(general).find(Boolean);
    general(r)!.proprietes.typeDiff = '';
    expect(regles(r)).toEqual(['onduleur-differentiel', 'photovoltaique-mentions']);
  });

  it('section du câble selon le courant AC maximal de l’onduleur (tableau 4.11) : à vérifier', () => {
    expect(regles(pv({ section: 2.5 }, { courantAc: 25 }))).toContain('onduleur-section');
    expect(regles(pv({ section: 4 }, { courantAc: 16 }))).not.toContain('onduleur-section');
  });
  it('prise sans protection « enfant » (5.3.5.2 a) : erreur si neuf, à vérifier si inconnu, rien en existant ni pour un appareil', () => {
    const sans = () => diff30([circuit(20, 2.5, guirlande(2, 'prise', { enfant: false })), ...eclairages()]);
    const regle = (nature: '' | 'nouvelle' | 'existante', epoque: '' | 'actuel' | 'avant-1981' = '') =>
      verifier(schema(sans()), nature, epoque).filter((r) => r.regle === 'prise-enfant');
    expect(regle('nouvelle').map((r) => r.gravite)).toEqual(['erreur']);
    expect(regle('nouvelle')[0]?.article).toBe('5.3.5.2 a');
    expect(regle('').map((r) => r.gravite)).toEqual(['attention']);
    expect(regle('existante', 'avant-1981')).toEqual([]);
    // Prise réservée à un appareil précis (lave-linge branché dessus) : dérogation du même point.
    const appareil = schema(
      diff30([circuit(20, 2.5, [N('prise', { enfant: false }, [N('appareil', { type: 'lave-linge' })])]), ...eclairages()]),
    );
    expect(regles(appareil)).not.toContain('prise-enfant');
    // Par défaut, une prise a la protection enfant.
    expect(regles(schema(diff30([circuit(20, 2.5, guirlande(2, 'prise')), ...eclairages()])))).not.toContain('prise-enfant');
  });

  it('aucune prise de terre dessinée : à vérifier (4.2.3.2)', () => {
    const r = schema(diff30([circuit(20, 2.5, guirlande(2, 'prise')), ...eclairages()]));
    const ote = (n: Noeud) => {
      n.enfants = n.enfants.filter((e) => e.type !== 'barrette-terre' && e.type !== 'terre');
      n.enfants.forEach(ote);
    };
    expect(regles(r)).not.toContain('terre-absente');
    ote(r);
    const rem = verifier(r).find((x) => x.regle === 'terre-absente');
    expect(rem?.gravite).toBe('attention');
    expect(rem?.article).toBe('4.2.3.2');
  });
});
