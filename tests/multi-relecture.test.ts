// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Multifilaire libre, relecture du 24/12/2026 : ne relier que ce qui est sûr, par le nom des bornes ; ne rien perdre
// sans le dire (contacts d'une bobine effacée, copie plus grande que la feuille) ; annuler remet exactement comme avant.

import { beforeEach, describe, expect, it } from 'vitest';
import {
  changerMulti,
  choisir,
  collerCopie,
  collerIci,
  copierChoix,
  dupliquerChoix,
  deplacerChoix,
  detacherChoix,
  dupliquerFeuille,
  effacerChoix,
  effacerFeuille,
  lacherOutil,
  lireMulti,
  multiDuDossier,
  poserAppareil,
  prendre,
  reglerElement,
  reglerMulti,
  tournerChoix,
  toutRelier,
} from '../src/editeur/multi/etat-multi';
import { annuler, effacerMessage, lireEtat, retablir } from '../src/editeur/etat';
import { lireTexte, versTexte } from '../src/modele/fichier';
import type { ElementLibre, FeuilleLibre, FilLibre, PointLibre } from '../src/modele/types';
import { changement, copier, poser } from '../src/multi/actions';
import { alimenter } from '../src/multi/alimentation';
import { boiteDe } from '../src/multi/catalogue';
import { ecartDans, etendue, formatDe, tailleDe } from '../src/multi/format';
import { feuillesDuMontage, MONTAGES } from '../src/multi/montages';
import { placerPartout, poseIncertaine, poserSous } from '../src/multi/placer';
import { raccorder } from '../src/multi/raccord';
import { copieNeuve, tousElements } from '../src/multi/reperes';
import { bornesDe, cleBorne, reseauDe } from '../src/multi/reseau';
import { boiteChoix } from '../src/multi/toucher';

const vide: FeuilleLibre = { id: 'f', titre: 'F', elements: [], fils: [], notes: [] };
const el = (id: string, type: string, x: number, y: number, p?: ElementLibre['p'], repere?: string): ElementLibre => ({
  id,
  type,
  x,
  y,
  ...(p ? { p } : {}),
  ...(repere ? { repere } : {}),
});
const fil = (id: string, ...points: PointLibre[]): FilLibre => ({ id, points });
const ici = (f: FeuilleLibre, id: string) => f.elements.find((e) => e.id === id)!;
/** Bornes d'autres appareils (« Q.N ») reliées à chaque borne de celui-ci. */
const avec = (f: FeuilleLibre, id: string): string[] => {
  const r = reseauDe([f]);
  const pot = (e: ElementLibre, rang: number) => r.potentiels.get(cleBorne(e, rang));
  const e = ici(f, id);
  return bornesDe(e).map((b) => {
    const la = f.elements
      .filter((x) => x.id !== id)
      .flatMap((x) => bornesDe(x).flatMap((c) => (pot(x, c.rang) === pot(e, b.rang) ? [`${x.id}.${c.nom}`] : [])));
    return `${b.nom} ${la.join('+') || '-'}`;
  });
};
const conducteurs = (f: FeuilleLibre, id: string): string[] => {
  const r = reseauDe([f]);
  const e = ici(f, id);
  return bornesDe(e).map((b) => r.conducteurs.get(r.potentiels.get(cleBorne(e, b.rang))!) ?? '-');
};
const lacher = (f: FeuilleLibre, e: ElementLibre, x: number, y: number) =>
  placerPartout({ feuilles: [f] }, f, e, x, y, { relier: true, large: false });

const NOMS = ['L1', 'L2', 'L3', 'N'];
const barres: FeuilleLibre = {
  ...vide,
  elements: NOMS.map((nom, i) => el(nom, 'potentiel', 8, 6 + 2 * i, { nom })),
  fils: NOMS.map((nom, i) => fil(`b${nom}`, [8, 6 + 2 * i], [80, 6 + 2 * i])),
};
const TETRA = { poles: 4, neutre: true };
const sous = (p: ElementLibre['p']): FeuilleLibre => ({ ...vide, elements: [el('Q', 'disjoncteur', 40, 10, p)] });
const montage = (cle: string) =>
  feuillesDuMontage(
    { feuilles: [] },
    MONTAGES.find((m) => m.cle === cle)!,
  )[0]!;

const ouvrir = (f: FeuilleLibre) => {
  changerMulti(() => ({ feuilles: [f] }));
  reglerMulti({ feuille: f.id });
};
const feuille = () => multiDuDossier().feuilles[0]!;
beforeEach(() => {
  lacherOutil();
  choisir([]);
});

describe('raccordement faux', () => {
  it.each([
    ['mono', { poles: 2, neutre: true }, ['Q.2', 'Q.N']],
    ['tétrapolaire', TETRA, ['Q.2', 'Q.4', 'Q.6', 'Q.N']],
  ])('disjoncteur %s sous un différentiel que rien n’alimente encore : chaque pôle à sa barre', (_nom, p, voulu) => {
    const f: FeuilleLibre = { ...vide, elements: [el('Q', 'differentiel', 40, 8, TETRA)] };
    const { feuille: g } = lacher(f, el('E', 'disjoncteur', 0, 0, p), 104, 27);
    const haut = avec(g, 'E').filter((_, i) => i % 2 === 0);
    expect(haut.map((s) => s.split(' ')[1])).toEqual(voulu);
  });

  it.each(['fusible', 'disjoncteur', 'contacteur-poles'])(
    '%s 1 pôle lâché sur un tableau : sur une phase, jamais sur le neutre',
    (type) => {
      const f: FeuilleLibre = { ...vide, elements: [el('TD', 'tableau', 40, 8)] };
      const { feuille: g } = lacher(f, el('E', type, 0, 0, { poles: 1, neutre: false }), 110, 28);
      expect(conducteurs(g, 'E')[0]).toMatch(/^L[123]$/);
    },
  );

  it('inverseur de source posé sous des barres : aucune phase sur le neutre', () => {
    const g = poser(barres, el('E', 'inverseur-source', 30, 20), true);
    const c = conducteurs(g, 'E');
    const phasesSurNeutre = bornesDe(ici(g, 'E')).filter((b, i) => b.nom.includes('L') && c[i] === 'N');
    expect(phasesSurNeutre.map((b) => b.nom)).toEqual([]);
  });

  it.each(['poussoir-double', 'commutateur-3', 'contact-inverseur', 'permutateur', 'relais-statique'])(
    '%s sous un disjoncteur : ses contacts ne sont pas pris pour des pôles L1 et L2',
    (type) => {
      const f = sous({ poles: 3, neutre: false });
      expect(alimenter({ feuilles: [] }, { ...f, elements: [...f.elements, el('E', type, 40, 24)] }, 'E')).toBeNull();
    },
  );

  it.each(['commutateur-3', 'poussoir-double', 'permutateur', 'relais-statique'])(
    'lampe lâchée sous %s : son neutre ne va pas sur le deuxième contact',
    (type) => {
      const f: FeuilleLibre = { ...vide, elements: [el('S', type, 40, 10)] };
      const pose = poserSous(f, f.elements[0]!, el('E', 'lampe', 0, 0));
      expect(pose ? avec(pose.feuille, 'E')[1] : 'N -').toBe('N -');
    },
  );

  it('sorties d’automate sous un disjoncteur mono : la sortie Q0.0 n’est pas mise au neutre', () => {
    const f = sous({ poles: 2, neutre: true });
    const pose = poserSous(f, f.elements[0]!, el('E', 'automate-sorties', 0, 0));
    expect(pose ? avec(pose.feuille, 'E') : []).not.toContain('Q0.0 Q.N');
  });

  it('moteur de volet sous un 4 pôles : jamais montée et descente alimentées ensemble', () => {
    const f = sous(TETRA);
    const pose = poserSous(f, f.elements[0]!, el('E', 'moteur-volet', 0, 0));
    const [montee, descente] = pose ? avec(pose.feuille, 'E') : ['1 -', '2 -'];
    expect(montee === '1 -' || descente === '2 -').toBe(true);
  });

  it('refusé par un différentiel mono, « posé sans ses lignes » : ses bornes ne touchent pas les siennes', () => {
    const f: FeuilleLibre = { ...vide, elements: [el('Q', 'differentiel', 40, 8, { poles: 2, neutre: true })] };
    const p = lacher(f, el('E', 'disjoncteur', 0, 0, { poles: 3, neutre: false }), 104, 27);
    expect(p.refus?.id).toBe('Q');
    expect(avec(p.feuille, 'E').filter((s) => !s.endsWith(' -'))).toEqual([]);
  });

  it('raccorder un fil près d’une borne ne change pas l’ordre des phases des appareils posés ensuite', () => {
    const TRI = { poles: 3, neutre: false };
    const f: FeuilleLibre = { ...vide, elements: [el('Q', 'differentiel', 60, 20, TRI)] };
    const avant = bornesDe(ici(f, 'Q')).map((b) => b.nom);
    const seul = { ...f, elements: [...f.elements, el('P', 'terre', 90, 50)] };
    raccorder(seul, 'P', 155, 64, 1);
    expect(bornesDe(ici(f, 'Q')).map((b) => b.nom)).toEqual(avant);
    expect(avec(lacher(f, el('E', 'disjoncteur', 0, 0, TRI), 154, 77).feuille, 'E').filter((_, i) => i % 2 === 0)).toEqual([
      '1 Q.2',
      '3 Q.4',
      '5 Q.6',
    ]);
  });

  it.each([
    ['contact-inverseur', 'disjoncteur'],
    ['commutateur-3', 'differentiel'],
    ['permutateur', 'disjoncteur'],
  ])('%s lâché sur un %s mono : aucun de ses contacts sur le neutre', (type, tete) => {
    const f: FeuilleLibre = { ...vide, elements: [el('Q', tete, 40, 10, { poles: 2, neutre: true })] };
    for (const y of [32, 50, 70]) expect(avec(lacher(f, el('E', type, 0, 0), 103, y).feuille, 'E').join(' ')).not.toContain('Q.N');
  });

  it('moteur de volet choisi dans la liste ou lâché sous un 4 pôles : posé sans ses lignes, et c’est dit', () => {
    const f = sous(TETRA);
    const p = lacher(f, el('E', 'moteur-volet', 0, 0), 104, 32);
    expect([p.doute, p.feuille.fils]).toEqual([true, []]);
    const q = poseIncertaine(f, f.elements[0]!, el('E', 'moteur-volet', 0, 0));
    expect([q.doute, q.feuille.fils, q.element.y > 14]).toEqual([true, [], true]);
  });

  const TD = { ...vide, elements: [el('Q', 'tableau', 40, 12, { entree: 'tri', terre: true })] };
  it.each<[string, FeuilleLibre, number, number]>([
    ['sur un tableau', TD, 0.5, 0],
    ['sous un tableau', TD, 1, 15],
    ['sous un disjoncteur 4 pôles', sous(TETRA), 1, 6],
    ['sous un différentiel', { ...vide, elements: [el('Q', 'differentiel', 40, 12, TETRA)] }, 1, 15],
  ])('raccordement pas certain, lâché %s : posé sans ses lignes, le message le dit', (_nom, f, part, plus) => {
    for (const type of [
      'inverseur-source',
      'permutateur',
      'commutateur-n',
      'relais-statique',
      'contact-inverseur',
      'moteur-volet',
      'bloc',
    ]) {
      ouvrir({ ...f, format: 'A3' });
      lacherOutil();
      effacerMessage();
      const b = boiteDe(ici(f, 'Q'));
      prendre(type);
      poserAppareil(b.x + b.l / 2, b.y + b.h * part + plus, false);
      expect([type, feuille().fils, lireEtat().message?.texte]).toEqual([type, [], expect.stringContaining('Raccordement pas certain')]);
      const e = feuille().elements.find((x) => x.type === type)!;
      expect([type, avec(feuille(), e.id).filter((x) => !x.endsWith(' -'))]).toEqual([type, []]);
    }
  });

  it('raccordement sûr : aucun message', () => {
    ouvrir(sous(TETRA));
    effacerMessage();
    const b = boiteDe(ici(feuille(), 'Q'));
    prendre('moteur-tri');
    poserAppareil(b.x + b.l / 2, b.y + b.h + 6, false);
    expect(feuille().fils.length).toBeGreaterThan(2);
    expect(lireEtat().message?.texte ?? '').not.toContain('pas certain');
  });

  it('un court-circuit L1 + L2 est refusé aussi quand la feuille en a déjà un ailleurs', () => {
    // Deux arrivées séparées (réseau et secours) : la première est déjà en court-circuit, la deuxième ne l'est pas.
    const f: FeuilleLibre = {
      ...vide,
      elements: [el('A', 'arrivee', 10, 8), el('B', 'arrivee', 40, 8)],
      fils: [fil('x', [10, 11], [12, 11])],
    };
    expect(changement({ ...f, fils: [] }, f).court).toEqual(['L1', 'L2']);
    expect(changement(f, { ...f, fils: [...f.fils, fil('y', [40, 11], [42, 11])] }).court).toEqual(['L1', 'L2']);
  });
});

describe('appareil court-circuité par le fil qui passe derrière lui', () => {
  const ligne = (...fils: FilLibre[]): FeuilleLibre => ({
    ...vide,
    elements: [el('A', 'potentiel', 10, 8), el('K', 'bobine', 10, 40), el('S', 'poussoir-f', 40, 20, undefined, 'S1')],
    fils,
  });
  const separe = (e: ElementLibre) => {
    const r = reseauDe([feuille()]);
    expect(r.potentiels.get(cleBorne(e, 0))).not.toBe(r.potentiels.get(cleBorne(e, 1)));
  };

  it('collé sur un fil : le fil est coupé, comme quand on le pose', () => {
    ouvrir(ligne(fil('w', [10, 8], [10, 40])));
    choisir(['S']);
    dupliquerChoix();
    collerIci(-30, 0);
    const e = feuille().elements.at(-1)!;
    expect([e.type, e.x, e.y]).toEqual(['poussoir-f', 10, 20]);
    separe(e);
  });

  it('posé là où deux fils se suivent tout droit (ligne tirée en deux fois) : coupés aussi', () => {
    ouvrir(ligne(fil('w', [10, 8], [10, 22]), fil('v', [10, 22], [10, 40])));
    prendre('poussoir-f');
    poserAppareil(23.4, 55, false);
    const e = feuille().elements.at(-1)!;
    expect([e.type, e.x, e.y]).toEqual(['poussoir-f', 10, 20]);
    separe(e);
  });
});

describe('perdu sans rien dire', () => {
  it('changer les numéros de bornes d’un contact déjà relié garde ses fils', () => {
    const f = montage('direct');
    ouvrir(f);
    reglerElement(f.elements.find((e) => e.type === 'contact-f')!.id, { bornes: '43-44' });
    expect(feuille().fils).toHaveLength(f.fils.length);
  });

  it('une feuille A3 dupliquée reste en A3', () => {
    ouvrir({ ...vide, format: 'A3', elements: [el('M', 'moteur-tri', 140, 70)] });
    dupliquerFeuille();
    expect(multiDuDossier().feuilles.map(formatDe)).toEqual(['A3', 'A3']);
  });

  /** Une bobine sur la première feuille, ses contacts sur les deux. */
  const deuxFeuilles = () => {
    const contact = (id: string, x: number) => ({ ...el(id, 'contact-f', x, 10), maitre: 'K' });
    ouvrir({ ...vide, elements: [el('K', 'bobine', 10, 10, undefined, 'KM1'), contact('a', 30)] });
    changerMulti((m) => ({ ...m, feuilles: [...m.feuilles, { ...vide, id: 'g', elements: [contact('b', 20)] }] }));
  };
  const maitres = () => ['a', 'b'].map((id) => tousElements(multiDuDossier()).find((e) => e.id === id)?.maitre);

  it('bobine effacée : ses contacts restent sans maître, sur toutes les feuilles, et un seul « Annuler » remet tout', () => {
    deuxFeuilles();
    const avant = multiDuDossier();
    choisir(['K']);
    effacerChoix();
    expect(maitres()).toEqual([undefined, undefined]);
    annuler();
    expect(multiDuDossier()).toBe(avant);
    effacerFeuille();
    expect(tousElements(multiDuDossier()).map((e) => [e.id, e.maitre])).toEqual([['b', undefined]]);
  });

  it('bobine coupée puis collée : elle garde son repère et retrouve ses contacts, la deuxième copie n’en prend aucun', () => {
    deuxFeuilles();
    choisir(['K']);
    copierChoix();
    effacerChoix();
    collerCopie();
    collerIci(0, 20);
    const k = feuille().elements.at(-1)!;
    expect([k.repere, ...maitres()]).toEqual(['KM1', k.id, k.id]);
    collerCopie();
    collerIci(0, 30);
    expect([feuille().elements.at(-1)!.repere, ...maitres()]).toEqual(['KM2', k.id, k.id]);
  });

  it('déplacer, détacher ou régler une bobine garde ses contacts', () => {
    deuxFeuilles();
    choisir(['K']);
    deplacerChoix(12, 20);
    lacherOutil();
    choisir(['K']);
    detacherChoix();
    reglerElement('K', { bornes: '1-2' });
    expect(maitres()).toEqual(['K', 'K']);
  });

  it('contact collé quand sa bobine n’existe plus : sans maître', () => {
    deuxFeuilles();
    choisir(['a']);
    copierChoix();
    choisir(['K']);
    effacerChoix();
    collerCopie();
    collerIci(0, 20);
    expect(feuille().elements.at(-1)!.maitre).toBeUndefined();
  });

  it('bobine coupée puis collée : aucun contact ne dépend d’une bobine qui n’existe plus', () => {
    const f = montage('direct');
    ouvrir(f);
    choisir([f.elements.find((e) => e.repere === 'KM1')!.id]);
    copierChoix();
    effacerChoix();
    collerCopie();
    collerIci(0, 0);
    const ids = new Set(feuille().elements.map((e) => e.id));
    expect(feuille().elements.filter((e) => e.maitre && !ids.has(e.maitre))).toEqual([]);
  });

  it('copie : un contact garde un repère tapé à la main, un bouton à deux contacts un seul repère', () => {
    const f: FeuilleLibre = {
      ...vide,
      elements: [
        el('a', 'poussoir-f', 10, 10, undefined, 'S1'),
        el('b', 'poussoir-o', 20, 10, undefined, 'S1'),
        el('c', 'contact-f', 30, 10, undefined, 'KM9'),
      ],
    };
    const [a, b, c] = copieNeuve({ feuilles: [f] }, copier(f, new Set(['a', 'b', 'c'])), 0, 0).elements;
    expect.soft(a!.repere).toBe(b!.repere);
    expect.soft(c!.repere).toBeTruthy();
  });

  it('copie d’une A3 collée sur une A4 : la feuille s’agrandit, rien n’en sort', () => {
    ouvrir({
      ...vide,
      format: 'A3',
      elements: [el('A', 'bobine', 5, 10), el('B', 'bobine', 148, 75)],
      fils: [fil('w', [5, 14], [148, 14])],
    });
    choisir(['A', 'B', 'w']);
    copierChoix();
    changerMulti(() => ({ feuilles: [{ ...vide, id: 'petite' }] }));
    reglerMulti({ feuille: 'petite', choix: new Set() });
    collerCopie();
    const boite = boiteChoix({ ...vide, ...lireMulti().copie! }, new Set(['A', 'B', 'w']))!;
    collerIci(...ecartDans(feuille(), boite, 0, 0));
    const [e, { l, h }] = [etendue(feuille()), tailleDe(feuille())];
    expect([formatDe(feuille()), feuille().elements.map((x) => [x.x, x.y])]).toEqual([
      'A3',
      [
        [5, 10],
        [148, 75],
      ],
    ]);
    expect(e.l <= l && e.h <= h).toBe(true);
  });

  it('copie qui tient sur la feuille : ramenée dedans, sans l’agrandir', () => {
    const b = { x: 300, y: 180, l: 40, h: 20 };
    const [dx, dy] = ecartDans(vide, b, 0, 0);
    expect(b.x + dx * 2.5 + b.l).toBeLessThanOrEqual(277);
    expect(b.y + dy * 2.5 + b.h).toBeLessThanOrEqual(160);
  });

  it('tourné au bord : l’appareil reste dans la feuille', () => {
    ouvrir({ ...vide, elements: [el('V', 'variateur', 3, 30)] });
    choisir(['V']);
    tournerChoix('tour');
    expect(boiteDe(feuille().elements[0]!).x).toBeGreaterThanOrEqual(0);
  });
});

describe('annuler puis refaire', () => {
  /** Tirage toujours le même pour un même départ : un échec se rejoue. */
  const tirage = (graine: number) => {
    let a = graine;
    return (n: number): number => {
      a = (a * 1103515245 + 12345) % 2147483648;
      return Math.floor((a / 2147483648) * n);
    };
  };
  const TYPES = [
    'disjoncteur',
    'differentiel',
    'fusible',
    'tableau',
    'bobine',
    'contact-f',
    'poussoir-double',
    'moteur-tri',
    'prise',
    'lampe',
    'bloc',
  ];

  it.each([1, 2, 3, 4, 5, 6])(
    'des gestes au hasard (tirage %i) : annuler rend chaque état d’avant, refaire chaque état d’après',
    (graine) => {
      const h = tirage(graine);
      ouvrir(montage(['direct', 'telerupteur', 'deux-sens'][graine % 3]!));
      const etats = [multiDuDossier()];
      let gestes = 0;
      const pris = () => {
        const l = [...feuille().elements, ...feuille().fils];
        choisir(l.length ? [l[h(l.length)]!.id] : []);
      };
      const GESTES: (() => void)[] = [
        () => (prendre(TYPES[h(TYPES.length)]!), poserAppareil(10 + h(250), 15 + h(135), false)),
        () => (pris(), deplacerChoix(h(41) - 20, h(25) - 12)),
        () => (pris(), tournerChoix(h(2) ? 'tour' : 'miroir')),
        () => (pris(), effacerChoix()),
        () => (pris(), dupliquerChoix(), collerIci(h(20), h(10))),
        () => (pris(), copierChoix(), effacerChoix()),
        () => (collerCopie(), collerIci(h(9) - 4, h(9) - 4)),
        () => (pris(), detacherChoix()),
        () => reglerElement(feuille().elements[h(feuille().elements.length)]?.id ?? '', { poles: 1 + h(4), neutre: !h(2) }),
        () => toutRelier(),
      ];
      for (let i = 0; i < 60; i++) {
        GESTES[h(GESTES.length)]!();
        lacherOutil();
        const m = multiDuDossier();
        if (m === etats.at(-1)) continue;
        gestes++;
        etats.push(m);
        // Un geste, un seul « Annuler » ; aucun court-circuit écrit, aucun maître disparu, aucun nom donné deux fois.
        const tout = tousElements(m);
        const ids = new Set(tout.map((e) => e.id));
        expect([ids.size, reseauDe(m.feuilles).courts.size]).toEqual([tout.length, 0]);
        expect(tout.filter((e) => e.maitre && !ids.has(e.maitre))).toEqual([]);
      }
      expect(gestes).toBeGreaterThan(20);
      for (const m of [...etats].reverse().slice(1)) {
        annuler();
        expect(multiDuDossier()).toEqual(m);
      }
      for (const m of etats.slice(1)) {
        retablir();
        expect(multiDuDossier()).toEqual(m);
      }
      expect(lireTexte(versTexte(lireEtat().document)).document!.multiLibre).toEqual(multiDuDossier());
    },
  );
});
