// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Domotique (sa remarque du 5/12/2026 au soir) : alimentation du bus et module domotique sur le
// même disjoncteur, les boutons vont au bus et les lampes derrière le module, jamais mélangés ;
// un seul point avec son câble n'est pas une boucle, le suivant a son câble à lui.
import { describe, expect, it } from 'vitest';
import { creerNoeud, nouveauDocument } from '../src/modele/document';
import { parcourir, trouver } from '../src/modele/arbre';
import { attribuer } from '../src/plan/raccorder';
import type { Noeud } from '../src/modele/types';

const N = (type: string, p: Record<string, unknown> = {}, enfants: Noeud[] = []) => creerNoeud(type, p, enfants);
const defauts = { calibrePrises: 16, calibreEclairage: 10, typeCable: 'XVB 3G2,5' };
/** Forme d'un nœud : C câble, B bouton, L lampe, M module ; enfants entre parenthèses. */
const forme = (n: Noeud): string => {
  const l = { cable: 'C', 'bouton-poussoir': 'B', 'point-lumineux': 'L', module: 'M' }[n.type] ?? n.type;
  return n.enfants.length ? `${l}(${n.enfants.map(forme).join(' ')})` : l;
};

function preparer(modules: Noeud[]) {
  const d0 = nouveauDocument({ differentiels30: 1 });
  let diff = '';
  parcourir(d0.schema, (x) => {
    if (x.type === 'differentiel' && Number(x.proprietes.sensibilite) === 30) diff = x.id;
  });
  const dj = N('disjoncteur', { calibre: 10 }, [N('cable', { typeCable: 'VOB' }, modules)]);
  const ajout = (x: Noeud): Noeud => (x.id === diff ? { ...x, enfants: [...x.enfants, dj] } : { ...x, enfants: x.enfants.map(ajout) });
  const bp = N('bouton-poussoir', { aRaccorder: true });
  const l = N('point-lumineux', { aRaccorder: true });
  const d = { ...d0, schema: ajout(d0.schema), plan: { ...d0.plan, libres: [...d0.plan.libres, bp, l] } };
  return { d, dj, bp, l };
}

describe('Domotique sur un même disjoncteur (5/12/2026 au soir)', () => {
  const alimentation = () =>
    N('module', { nom: 'Alimentation', sorties: ['Bus'], symboleEntree: 'AC', symboleSorties: 'DC' }, [
      N('cable', { typeCable: 'TGGF' }, [N('bouton-poussoir')]),
      N('cable', { typeCable: 'TGGF' }, [N('bouton-poussoir')]),
    ]);
  const moduleDomotique = () =>
    N('module', { nom: 'Module domotique' }, [
      N('cable', { typeCable: 'XVB' }, [N('point-lumineux')]),
      N('cable', { typeCable: 'XVB' }, [N('point-lumineux')]),
    ]);

  it('bouton et lampe attribués ensemble : le bouton au bus, la lampe derrière le module', () => {
    const a = alimentation();
    const m = moduleDomotique();
    const { d, dj, bp, l } = preparer([a, m]);
    const r = attribuer(d, [bp.id, l.id], dj.id, defauts);
    expect(forme(trouver(r.schema, a.id)!.noeud)).toBe('M(C(B) C(B) C(B))');
    expect(forme(trouver(r.schema, m.id)!.noeud)).toBe('M(C(L) C(L) C(L))');
    expect(trouver(r.schema, bp.id)!.ancetres.some((x) => x.id === a.id)).toBe(true);
    expect(trouver(r.schema, l.id)!.ancetres.some((x) => x.id === m.id)).toBe(true);
    // Rien à côté des modules, sur le câble 230 V.
    expect(trouver(r.schema, dj.id)!.noeud.enfants[0]!.enfants.map((e) => e.type)).toEqual(['module', 'module']);
  });

  it('l’ordre des modules ne change rien, et sans « Bus » écrit, celui qui a des boutons est l’alimentation', () => {
    const a = { ...alimentation(), proprietes: { nom: 'Voeding' } };
    const m = moduleDomotique();
    const { d, dj, bp, l } = preparer([m, a]);
    const r = attribuer(attribuer(d, [l.id], dj.id, defauts), [bp.id], dj.id, defauts);
    expect(trouver(r.schema, bp.id)!.ancetres.some((x) => x.id === a.id)).toBe(true);
    expect(trouver(r.schema, l.id)!.ancetres.some((x) => x.id === m.id)).toBe(true);
  });

  it('un seul point avec son câble : le suivant a son câble à lui depuis le module, pas ponté', () => {
    const m = N('module', { nom: 'Module domotique' }, [N('cable', { typeCable: 'XVB' }, [N('point-lumineux')])]);
    const { d, dj, l } = preparer([m]);
    const r = attribuer(d, [l.id], dj.id, defauts);
    expect(forme(trouver(r.schema, m.id)!.noeud)).toBe('M(C(L) C(L))');
  });
});
