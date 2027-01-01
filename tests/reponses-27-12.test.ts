// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Réponses de l'auteur du 27/12/2026 : boîtier et plaque d'une commande domotique murale, câble faible gardé
// quand le point entre dans un circuit, relais changé à la main gardé ; et trois règles lues dans le RGIE.
import { describe, expect, it } from 'vitest';
import { creerNoeud, infosVides, nouveauDocument } from '../src/modele/document';
import { planVide, type SymbolePlace } from '../src/modele/plan';
import { trouver } from '../src/modele/arbre';
import type { DocumentUnipos, Noeud } from '../src/modele/types';
import { metreEstime } from '../src/materiel/metre';
import { longueursDuPlan } from '../src/materiel/longueurs';
import { lireEtat, ouvrirDocument } from '../src/editeur/etat';
import { attribuer } from '../src/plan/raccorder';
import { verifier } from '../src/verification/regles';

const N = creerNoeud;
const r = { margeCables: 0 };
const ligne = (d: DocumentUnipos, cle: string) => metreEstime(d, r, longueursDuPlan(d, r)).find((l) => l.cle === cle);
const DEFAUTS = { calibrePrises: 16, calibreEclairage: 10, typeCable: 'XVB' };

function dossier(points: Noeud[], libres: Noeud[] = []): { d: DocumentUnipos; tableau: Noeud; disjoncteur: Noeud } {
  const disjoncteur = N('disjoncteur', { calibre: 16 }, [N('cable', {}, points)]);
  const tableau = N('tableau', {}, [disjoncteur]);
  const plan = planVide();
  plan.libres.push(...libres);
  [tableau, ...points, ...libres].forEach((n, i) =>
    plan.pages[0]!.symboles.push({ id: 's' + n.id, noeudId: n.id, position: { x: i * 3000, y: 0 }, rotation: 0 } as SymbolePlace),
  );
  return {
    d: { format: 'unipos-plan', versionFormat: 2, infos: infosVides(), schema: N('origine', {}, [tableau]), plan },
    tableau,
    disjoncteur,
  };
}

describe('Commande domotique au mur : un boîtier et une plaque', () => {
  const unite = (p: Record<string, unknown>) => dossier([N('unite-commande', p)]).d;
  it.each([
    [{}, 'boitier-commande'],
    [{ commandes: ['bouton'], base: 'aucune' }, 'boitier-commande'],
    [{ commandes: ['bouton'], base: 'bouton-poussoir' }, 'boitier-commande'],
    [{ commandes: ['bouton'], base: 'prise' }, 'boitier-prise'],
  ])('%j', (p, cle) => {
    expect(ligne(unite(p), cle)?.quantite).toBe(1);
    expect(ligne(unite(p), 'plaque:1')?.quantite).toBe(1);
  });
  it.each([
    { commandes: ['sans-fil'], base: 'aucune' },
    { commandes: ['detection'], base: 'aucune' },
    { commandes: ['programmee'], base: 'moteur' },
    { commandes: ['bouton'], base: 'point-lumineux' },
  ])('rien pour %j', (p) => {
    expect(metreEstime(unite(p), r).filter((l) => /^(boitier|plaque)/.test(l.cle))).toEqual([]);
  });
});

describe('Caméra, détecteur incendie, parlophone mis dans un circuit : les deux câbles', () => {
  it.each(['camera', 'detecteur-incendie', 'parlophone'])('%s', (type) => {
    const point = N(type, { aRaccorder: true });
    const { d, disjoncteur } = dossier([N('prise')], [point]);
    const cles = type === 'detecteur-incendie' ? /^cable-(alarme|incendie)/ : /utp/i;
    const faible = (x: DocumentUnipos) => metreEstime(x, r, longueursDuPlan(x, r)).find((l) => cles.test(l.cle))?.quantite;
    const avant = faible(d);
    expect(avant).toBeGreaterThan(0);
    const apres = attribuer(d, [point.id], disjoncteur.id, DEFAUTS as Parameters<typeof attribuer>[3]);
    expect(trouver(apres.schema, point.id)).toBeTruthy();
    expect(faible(apres)).toBe(avant);
    // Déjà au bout d'un câble réseau ou d'alarme dans le schéma : jamais compté une 2e fois.
    const cable = trouver(apres.schema, disjoncteur.id)!.noeud.enfants[0]!;
    cable.proprietes.typeCable = 'UTP Cat 6';
    expect(
      longueursDuPlan(apres, r).get(type === 'parlophone' ? 'sonnerie:utp' : type === 'camera' ? 'centrales:reseau' : 'centrales:incendie'),
    ).toBe(undefined);
  });
  it('dessiné dans le schéma : seulement son câble, comme avant', () => {
    const { d } = dossier([N('camera')]);
    expect(longueursDuPlan(d, r).has('centrales:reseau')).toBe(false);
  });
});

it('relais changé en télérupteur derrière un module : gardé à la réouverture', () => {
  const t = N('relais', { type: 'telerupteur', adresse: 'X1' }, [N('point-lumineux')]);
  const { d } = dossier([N('module', {}, [N('bouton-poussoir', { adresse: 'X1' }, [t])])]);
  ouvrirDocument(d, null);
  expect(trouver(lireEtat().document.schema, t.id)!.noeud.proprietes.type).toBe('telerupteur');
});

describe('RGIE', () => {
  const avec = (...departs: Noeud[]) => {
    const doc = nouveauDocument();
    doc.schema.enfants[0]!.enfants[0]!.enfants[0]!.enfants[0]!.enfants[1]!.enfants.push(
      ...departs.map((x) => N('differentiel', { sensibilite: 30, typeDiff: 'A', calibre: 40 }, [x])),
    );
    return doc.schema;
  };
  const trouvee = (s: Noeud, regle: string, nature: 'nouvelle' | 'existante' | '' = 'nouvelle') =>
    verifier(s, nature)
      .filter((x) => x.regle === regle)
      .map((x) => [x.gravite, x.article]);
  const eclairage = (cable: Record<string, unknown>, disj: Record<string, unknown> = {}, points = [N('point-lumineux')]) =>
    N('disjoncteur', { calibre: 10, ...disj }, [N('cable', { section: 1.5, ...cable }, points)]);

  it('câble sans terre vers une lampe : non conforme (5.4.3.6) ; vers un interrupteur seul ou câble de sonnerie : rien', () => {
    expect(trouvee(avec(eclairage({ terre: false })), 'masse-terre')).toEqual([['erreur', '5.4.3.6']]);
    expect(trouvee(avec(eclairage({})), 'masse-terre')).toEqual([]);
    expect(trouvee(avec(eclairage({ terre: false, peSepare: '2,5' })), 'masse-terre')).toEqual([]);
    expect(trouvee(avec(eclairage({ terre: false }, {}, [N('interrupteur')])), 'masse-terre')).toEqual([]);
    expect(trouvee(avec(eclairage({ terre: false, typeCable: 'SVV 2×0,8' })), 'masse-terre')).toEqual([]);
    expect(trouvee(avec(eclairage({ terre: false })), 'masse-terre', 'existante')).toEqual([['attention', '5.4.3.6']]);
    expect(trouvee(avec(eclairage({ terre: false })), 'masse-terre', '')).toEqual([['attention', '5.4.3.6']]);
  });

  it('alimentation 4 × 10 sans terre avant les différentiels : exceptée par l’article', () => {
    const s = avec(eclairage({}));
    const alimentation = N('disjoncteur', { calibre: 40 }, [
      N('cable', { typeCable: 'XVB', nbConducteurs: 4, terre: false, section: 10 }, s.enfants),
    ]);
    expect(trouvee(N('origine', {}, [alimentation]), 'masse-terre')).toEqual([]);
  });

  it('fil de terre séparé sous 2,5 mm² à côté d’un câble : à vérifier (5.4.3.2) ; avec des fils dans un tube : rien', () => {
    expect(trouvee(avec(eclairage({ terre: false, peSepare: '1,5' })), 'section-pe')).toEqual([['attention', '5.4.3.2']]);
    expect(trouvee(avec(eclairage({ terre: false, peSepare: '1,5', typeCable: 'VOB', conduit: true })), 'section-pe')).toEqual([]);
    expect(trouvee(avec(eclairage({ terre: false, peSepare: '2,5' })), 'section-pe')).toEqual([]);
  });

  it('disjoncteur un pôle : non conforme, mais à vérifier derrière un transformateur 24 V (4.4.4.2)', () => {
    expect(trouvee(avec(eclairage({}, { poles: 1 })), 'disjoncteur-unipolaire')).toEqual([['erreur', '4.4.4.2']]);
    const tbt = N('disjoncteur', { calibre: 10, poles: 2 }, [
      N('cable', {}, [N('transformateur', { inscription: '230/24V' }, [eclairage({}, { poles: 1 })])]),
    ]);
    expect(trouvee(avec(tbt), 'disjoncteur-unipolaire')).toEqual([['attention', '4.4.4.2']]);
  });
});
