// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Domotique avec le module seul (sa demande du 5/12/2026 au soir, photo de son schéma : boutons X1 à
// X5 et lampes côte à côte derrière le module) : un bouton relié à une lampe la prend derrière lui,
// bouton → télérupteur → lampe ; un bouton qui commande trois lampes : trois branches en parallèle.
import { describe, expect, it } from 'vitest';
import { creerNoeud } from '../src/modele/document';
import { remplacer, trouver } from '../src/modele/arbre';
import { basculerCommande, derriereUnModule, rangerSousBoutons, relaisDerriereModules } from '../src/editeur/commande-domotique';
import { commanderAvecRelais, commanderTelerupteurCoteBouton } from '../src/plan/domotique-plan';
import { numeroter } from '../src/modele/numerotation';
import { textesAdresses } from '../src/schema/disposition';
import type { Noeud } from '../src/modele/types';

const N = (type: string, p: Record<string, unknown> = {}, enfants: Noeud[] = []) => creerNoeud(type, p, enfants);
const forme = (n: Noeud): string => {
  const l =
    {
      cable: 'C',
      'bouton-poussoir': 'B',
      'point-lumineux': 'L',
      module: 'M',
      relais: 'T',
      moteur: 'V',
      prise: 'P',
      'detecteur-mouvement': 'D',
    }[n.type] ?? n.type;
  return n.enfants.length ? `${l}(${n.enfants.map(forme).join(' ')})` : l;
};
const n = (r: Noeud, id: string) => trouver(r, id)!.noeud;
const coteLampe = (r: Noeud, b: Noeud, l: Noeud) => rangerSousBoutons(commanderAvecRelais(r, b.id, l.id, 'telerupteur'));
const sans = (r: Noeud, b: Noeud, l: Noeud) => rangerSousBoutons(basculerCommande(r, n(r, b.id), n(r, l.id)));
const coteBouton = (r: Noeud, b: Noeud, l: Noeud) => rangerSousBoutons(commanderTelerupteurCoteBouton(r, b.id, l.id));

function moduleSeul(nb = 2, lampes = 4) {
  const bp = Array.from({ length: nb }, () => N('bouton-poussoir'));
  const l = Array.from({ length: lampes }, () => N('point-lumineux'));
  const m = N('module', { nom: 'Module domotique' }, [...bp, ...l]);
  const racine = N('disjoncteur', {}, [N('cable', {}, [m])]);
  return { racine, m, bp, l };
}

describe('Module seul : la lampe se range derrière son bouton (5/12/2026 au soir)', () => {
  it('télérupteur côté lampe : bouton → télérupteur → lampe', () => {
    const { racine, m, bp, l } = moduleSeul();
    const r = coteLampe(racine, bp[0]!, l[0]!);
    expect(forme(n(r, m.id))).toBe('M(B(T(L)) B L L L)');
  });

  it('un bouton qui commande trois lampes : trois branches en parallèle, chacune son télérupteur', () => {
    const { racine, m, bp, l } = moduleSeul();
    let r = racine;
    for (const x of l.slice(0, 3)) r = coteLampe(r, bp[1]!, x);
    expect(forme(n(r, m.id))).toBe('M(B B(T(L) T(L) T(L)) L)');
  });

  it('sans télérupteur : bouton → lampe ; côté bouton : bouton → télérupteur → les lampes', () => {
    const { racine, m, bp, l } = moduleSeul();
    let r = sans(racine, bp[0]!, l[0]!);
    r = coteBouton(r, bp[1]!, l[1]!);
    r = coteBouton(r, bp[1]!, l[2]!);
    expect(forme(n(r, m.id))).toBe('M(B(L) B(T(L L)) L)');
  });

  it('décocher : la lampe redevient une ligne du module, avec son télérupteur', () => {
    const { racine, m, bp, l } = moduleSeul();
    let r = coteLampe(racine, bp[0]!, l[0]!);
    const t = n(r, bp[0]!.id).enfants[0]!;
    r = rangerSousBoutons(basculerCommande(r, n(r, bp[0]!.id), t));
    expect(forme(n(r, m.id))).toBe('M(B B L L L T(L))');
  });

  it('boutons sur une alimentation, lampes sur un autre module : rien ne bouge', () => {
    const bp = N('bouton-poussoir');
    const l = N('point-lumineux');
    const a = N('module', { nom: 'Alimentation' }, [N('cable', {}, [bp])]);
    const m = N('module', { nom: 'Module domotique' }, [N('cable', {}, [l])]);
    const racine = N('tableau', {}, [N('disjoncteur', {}, [N('cable', {}, [a])]), N('disjoncteur', {}, [N('cable', {}, [m])])]);
    const r = coteLampe(racine, bp, l);
    expect(forme(n(r, a.id))).toBe('M(C(B))');
    expect(forme(n(r, m.id))).toBe('M(C(T(L)))');
  });

  it('bouton de 4 touches : chaque lampe a sa touche, X1 à X4 (5/12/2026 au soir)', () => {
    const { racine, m, bp, l } = moduleSeul(2, 4);
    let r = remplacer(racine, bp[0]!.id, (b) => ({ ...b, proprietes: { ...b.proprietes, contacts: 4 } }));
    for (const x of l) r = coteLampe(r, bp[0]!, x);
    expect(forme(n(r, m.id))).toBe('M(B(T(L) T(L) T(L) T(L)) B)');
    expect(n(r, bp[0]!.id).proprietes.adresse).toBe('X1, X2, X3, X4');
    expect(n(r, bp[0]!.id).enfants.map((t) => t.proprietes.adresse)).toEqual(['X1', 'X2', 'X3', 'X4']);
    // Une lampe par touche : chacune son numéro (le bouton garde celui de la 1re).
    const rep = numeroter(r);
    const num = (id: string) => rep.get(id)?.numero;
    expect(l.map((x) => num(x.id))).toEqual([1, 2, 3, 4]);
    expect(num(bp[0]!.id)).toBe(1);
    // Un 2e bouton pour la 1re lampe : il prend X1, les autres touches ne changent pas.
    r = rangerSousBoutons(basculerCommande(r, n(r, bp[1]!.id), n(r, bp[0]!.id).enfants[0]!));
    expect(n(r, bp[1]!.id).proprietes.adresse).toBe('X1');
    expect(n(r, bp[0]!.id).proprietes.adresse).toBe('X1, X2, X3, X4');
    // Collé au 1er bouton (sa réponse du 5/12/2026 au soir).
    expect(forme(n(r, m.id))).toBe('M(B(B(T(L) T(L) T(L) T(L))))');
    // Une 5e lampe reliée au 2e bouton se range aussi derrière les deux.
    const l5 = N('point-lumineux');
    r = remplacer(r, m.id, (x) => ({ ...x, enfants: [...x.enfants, l5] }));
    r = coteLampe(r, bp[1]!, l5);
    expect(forme(n(r, m.id))).toBe('M(B(B(T(L) T(L) T(L) T(L) T(L))))');
    // Délié : le 2e bouton redevient seul sur sa ligne, la 5e lampe aussi.
    r = rangerSousBoutons(basculerCommande(r, n(r, bp[1]!.id), n(r, bp[0]!.id).enfants[0]!.enfants[4]!));
    r = rangerSousBoutons(basculerCommande(r, n(r, bp[1]!.id), n(r, bp[0]!.id).enfants[0]!.enfants[0]!));
    expect(forme(n(r, m.id))).toBe('M(B(T(L) T(L) T(L) T(L)) T(L) B)');
    expect(n(r, bp[1]!.id).proprietes.accoleDomotique).toBeUndefined();
  });

  it('fait avant : quatre télérupteurs tous X1 derrière un bouton de 4 touches, ils reçoivent X1 à X4', () => {
    const t = () => N('relais', { type: 'telerupteur', adresse: 'X1' }, [N('point-lumineux')]);
    const b = N('bouton-poussoir', { contacts: 4, adresse: 'X1' }, [t(), t(), t(), t()]);
    const m = N('module', {}, [b]);
    const r = rangerSousBoutons(N('disjoncteur', {}, [N('cable', {}, [m])]));
    expect(n(r, b.id).proprietes.adresse).toBe('X1, X2, X3, X4');
    expect(n(r, b.id).enfants.map((x) => x.proprietes.adresse)).toEqual(['X1', 'X2', 'X3', 'X4']);
  });
});

describe('Domotique faite avant le module (5/12/2026 au soir, sa photo)', () => {
  it('module posé ensuite : tout se range, chaque lampe porte son repère dans le schéma', () => {
    const t = (a: string) => N('relais', { type: 'telerupteur', adresse: a }, [N('point-lumineux')]);
    const b1 = N('bouton-poussoir', { adresse: 'X1' });
    const b2 = N('bouton-poussoir', { adresse: 'X1' });
    const b4 = N('bouton-poussoir', { contacts: 4, adresse: 'X2, X3, X4, X5' });
    const rel = ['X1', 'X2', 'X3', 'X4', 'X5'].map(t);
    const m = N('module', { nom: 'Module domotique' }, [b1, b2, b4, ...rel]);
    const r = rangerSousBoutons(N('origine', {}, [N('tableau', {}, [N('disjoncteur', {}, [N('cable', {}, [m])])])]));
    expect(forme(n(r, m.id))).toBe('M(B(B(T(L))) B(T(L) T(L) T(L) T(L)))');
    const rep = numeroter(r);
    const lampes = rel.map((x) => x.enfants[0]!.id);
    const noms = lampes.map((id) => `${rep.get(id)?.circuit}${rep.get(id)?.numero}`);
    expect(new Set(noms).size).toBe(5);
    const textes = textesAdresses(r, rep);
    expect(
      lampes.map((id) =>
        textes
          .get(id)
          ?.map((x) => x.texte)
          .join(''),
      ),
    ).toEqual(noms);
  });
});

// Sa décision du 6/12/2026 : dans un module domotique, toutes les sorties sont des relais (lampes,
// prises, volets) ; le télérupteur reste pour un bouton sans module. Comme Trikker.
describe('Derrière un module : des relais pour tout (6/12/2026)', () => {
  const avecRelais = (r: Noeud, b: Noeud, x: Noeud) => rangerSousBoutons(commanderAvecRelais(r, b.id, x.id, 'relais'));

  it('bouton → relais → lampe, la lampe porte son repère, le relais le type relais', () => {
    const { racine, m, bp, l } = moduleSeul();
    const r = avecRelais(racine, bp[0]!, l[0]!);
    expect(forme(n(r, m.id))).toBe('M(B(T(L)) B L L L)');
    const rel = n(r, bp[0]!.id).enfants[0]!;
    expect(rel.proprietes.type).toBe('relais');
    expect(rel.proprietes.adresse).toBe(n(r, bp[0]!.id).proprietes.adresse);
    expect(derriereUnModule(r, bp[0]!.id)).toBe(true);
    expect(derriereUnModule(N('disjoncteur', {}, [bp[1]!]), bp[1]!.id)).toBe(false);
  });

  it('bouton de 4 : quatre branches relais → lampe, X1 à X4, lampes de noms différents', () => {
    const { racine, m, l } = moduleSeul(0, 4);
    const b = N('bouton-poussoir', { contacts: 4 });
    let r = remplacer(racine, m.id, (x) => ({ ...x, enfants: [b, ...x.enfants] }));
    for (const x of l) r = avecRelais(r, b, x);
    expect(forme(n(r, m.id))).toBe('M(B(T(L) T(L) T(L) T(L)))');
    expect(n(r, b.id).proprietes.adresse).toBe('X1, X2, X3, X4');
    const rep = numeroter(r);
    expect(new Set(l.map((x) => `${rep.get(x.id)?.circuit}${rep.get(x.id)?.numero}`)).size).toBe(4);
  });

  it('volet : bouton (montée et descente) → relais → moteur ; deux moteurs sur un bouton de 2 contacts, une seule adresse', () => {
    const b = N('bouton-poussoir', { volets: true, contacts: 2 });
    const v1 = N('moteur');
    const v2 = N('moteur');
    const m = N('module', { nom: 'Volets' }, [b, v1, v2]);
    let r = N('origine', {}, [N('tableau', {}, [N('disjoncteur', {}, [N('cable', {}, [m])])])]);
    r = avecRelais(r, b, v1);
    expect(forme(n(r, m.id))).toBe('M(B(T(V)) V)');
    r = avecRelais(r, b, v2);
    expect(forme(n(r, m.id))).toBe('M(B(T(V) T(V)))');
    expect(n(r, b.id).proprietes.adresse).toBe('X1');
    expect(n(r, b.id).enfants.map((x) => x.proprietes.adresse)).toEqual(['X1', 'X1']);
    const rep = numeroter(r);
    const textes = textesAdresses(r, rep);
    expect(
      textes
        .get(v1.id)
        ?.map((x) => x.texte)
        .join(''),
    ).toBe(`${rep.get(v1.id)?.circuit}${rep.get(v1.id)?.numero}`);
  });

  it('volet double (4 contacts) : deux volets, X1 et X2', () => {
    const b = N('bouton-poussoir', { volets: true, contacts: 4 });
    const v = [N('moteur'), N('moteur')];
    const m = N('module', {}, [b, ...v]);
    let r = N('disjoncteur', {}, [N('cable', {}, [m])]);
    for (const x of v) r = avecRelais(r, b, x);
    expect(n(r, b.id).proprietes.adresse).toBe('X1, X2');
  });

  it('détecteur → relais → lampe, bouton → relais → prise commandée', () => {
    const d = N('detecteur-mouvement');
    const b = N('bouton-poussoir');
    const l = N('point-lumineux');
    const p = N('prise');
    const m = N('module', {}, [d, b, l, p]);
    let r = N('disjoncteur', {}, [N('cable', {}, [m])]);
    r = avecRelais(r, d, l);
    r = avecRelais(r, b, p);
    expect(forme(n(r, m.id))).toBe('M(D(T(L)) B(T(P)))');
  });

  it('module posé après la domotique : télérupteurs reliés derrière lui deviennent des relais, le reste ne change pas', () => {
    const lie = N('relais', { type: 'telerupteur', adresse: 'X1' }, [N('point-lumineux')]);
    const coteBoutonT = N('relais', { type: 'telerupteur' }, [N('point-lumineux')]);
    const b = N('bouton-poussoir', { adresse: 'X1' }, [lie]);
    const b2 = N('bouton-poussoir', {}, [coteBoutonT]);
    const horsModule = N('relais', { type: 'telerupteur', adresse: 'X1' }, [N('point-lumineux')]);
    const m = N('module', {}, [b, b2]);
    const deja = N('relais', { type: 'telerupteur', adresse: 'X1' }, [N('point-lumineux')]);
    const r = relaisDerriereModules(
      N('tableau', {}, [N('disjoncteur', {}, [N('cable', {}, [m])]), N('disjoncteur', {}, [horsModule, N('module', {}, [deja])])]),
      m.id,
    );
    // Derrière un module déjà là : changé à la main, gardé (27/12/2026).
    expect(n(r, deja.id).proprietes.type).toBe('telerupteur');
    expect(n(r, lie.id).proprietes.type).toBe('relais');
    expect(n(r, lie.id).proprietes.adresse).toBe('X1');
    expect(n(r, coteBoutonT.id).proprietes.type).toBe('telerupteur');
    expect(n(r, horsModule.id).proprietes.type).toBe('telerupteur');
  });
});

// Son exemple du 6/12/2026 : un bouton qui commande deux prises, chacune son relais, la même adresse :
// les deux prises étaient C1. Chaque lampe, prise, moteur a toujours un nom différent.
describe('Chaque chose commandée a son repère, même avec la même adresse (6/12/2026)', () => {
  it('bouton → deux relais → deux prises : deux repères ; deux lampes derrière un même télérupteur : deux repères', () => {
    const p = [N('prise'), N('prise')];
    const b = N('bouton-poussoir', {});
    const m = N('module', {}, [b, ...p]);
    let r = N('origine', {}, [N('tableau', {}, [N('disjoncteur', {}, [N('cable', {}, [m])])])]);
    for (const x of p) r = rangerSousBoutons(commanderAvecRelais(r, b.id, x.id, 'relais'));
    expect(forme(n(r, m.id))).toBe('M(B(T(P) T(P)))');
    const rep = numeroter(r);
    expect(rep.get(p[0]!.id)?.numero).not.toBe(rep.get(p[1]!.id)?.numero);
    const l = [N('point-lumineux'), N('point-lumineux')];
    const b2 = N('bouton-poussoir', {}, [N('relais', { type: 'telerupteur' }, l)]);
    const r2 = N('origine', {}, [N('tableau', {}, [N('disjoncteur', {}, [N('cable', {}, [N('module', {}, [b2])])])])]);
    const rep2 = numeroter(r2);
    expect(rep2.get(l[0]!.id)?.numero).not.toBe(rep2.get(l[1]!.id)?.numero);
  });
});

// Son exemple du 6/12/2026 : sur le plan, un détecteur attribué avec les lampes les prend derrière lui
// (comme un interrupteur) ; un bouton relié à une de ces lampes se collait au détecteur.
describe('Lampes posées derrière un détecteur à l’attribution (6/12/2026)', () => {
  it('le bouton prend sa lampe derrière lui, il ne se colle pas au détecteur ; le détecteur garde la sienne', () => {
    const l = [N('point-lumineux'), N('point-lumineux')];
    const d = N('detecteur-mouvement', {}, l);
    const b = N('bouton-poussoir');
    const m = N('module', {}, [b, d]);
    let r = N('disjoncteur', {}, [N('cable', {}, [m])]);
    r = rangerSousBoutons(commanderAvecRelais(r, b.id, l[0]!.id, 'relais'));
    r = rangerSousBoutons(commanderAvecRelais(r, d.id, l[1]!.id, 'relais'));
    expect(forme(n(r, m.id))).toBe('M(B(T(L)) D(T(L)))');
    expect(n(r, b.id).proprietes.accoleDomotique).toBeUndefined();
  });
});
