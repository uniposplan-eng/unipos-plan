// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Sa demande du 26/11/2026 : la domotique se prépare sur le plan sans rien mettre dans le schéma
// unifilaire ni donner de lettre ; « J'ai fini ma domotique » demande sous quel différentiel et avec
// quelles lettres elle y entre. Par le magasin de l'éditeur, comme les gestes du plan.

import { describe, expect, it } from 'vitest';
import { annuler, lireEtat, modifierDocument, ouvrirDocument } from '../src/editeur/etat';
import { creerNoeud, nouveauDocument } from '../src/modele/document';
import { parcourir, trouver } from '../src/modele/arbre';
import { numeroter } from '../src/modele/numerotation';
import type { DomotiquePrevue, SymbolePlace } from '../src/modele/plan';
import type { DocumentUnipos, Noeud } from '../src/modele/types';
import { lireTexte, versTexte } from '../src/modele/fichier';
import { CIBLE_DOMOTIQUE, enAttenteDomotique, lettresDecalees, reperesPrevus } from '../src/plan/domotique-plan';
import {
  abandonnerDomotique,
  choisirCibleLampes,
  choisisDomotique,
  relierChoisisDomotique,
  relierDomotique,
  selectionnerPlan,
  commencerDomotique,
  commencerLiaison,
  finirLiaison,
  finirPreparationDomotique,
  noterPoseDomotique,
  reprendrePreparationDomotique,
  terminerDomotique,
  toucherPendantLiaison,
} from '../src/plan/etat-plan';
import { attribuer, domotiqueDuSchema } from '../src/plan/raccorder';
import { svgDomotique } from '../src/plan/ApercuDomotique';
import { commandesDe, commandesDuPoint } from '../src/editeur/commande-domotique';
import { placables, repereTexte } from '../src/plan/symboles-plan';

const DEFAUTS = { calibrePrises: 16, calibreEclairage: 10, typeCable: 'XVB 3G2,5' };
const doc = (): DocumentUnipos => lireEtat().document;
const dansSchema = (id: string) => !!trouver(doc().schema, id);

/** Un dossier avec trois circuits ordinaires (A, B, C), puis la domotique commencée sur le plan. */
function preparer(p: DomotiquePrevue): void {
  let d = nouveauDocument({ differentiels30: 1 });
  for (let i = 0; i < 3; i++) {
    const n = creerNoeud('prise', { aRaccorder: true });
    d = attribuer({ ...d, plan: { ...d.plan, libres: [...d.plan.libres, n] } }, [n.id], null, DEFAUTS);
  }
  ouvrirDocument(d, null);
  commencerDomotique(p);
}

function poser(n: Noeud): string {
  const place = { id: `p-${n.id}`, noeudId: n.id } as unknown as SymbolePlace;
  modifierDocument((d) => ({
    ...d,
    plan: {
      ...d.plan,
      libres: [...d.plan.libres, n],
      pages: d.plan.pages.map((g, i) => (i === 0 ? { ...g, symboles: [...g.symboles, place] } : g)),
    },
  }));
  noterPoseDomotique(n.id);
  return n.id;
}

function toucher(bouton: string, lampe: string): void {
  commencerLiaison(bouton);
  toucherPendantLiaison(`p-${lampe}`);
  finirLiaison();
}

const lettresProtections = (d: DocumentUnipos) => {
  const r = numeroter(d.schema);
  const res: string[] = [];
  parcourir(d.schema, (n) => {
    if (n.type === 'disjoncteur') res.push(r.get(n.id)?.circuit ?? '');
  });
  return res;
};

describe('domotique préparée sur le plan, mise dans le schéma à la fin avec les lettres choisies', () => {
  it('« J’ai fini ma domotique » sans question, « ? » aux lettres et aux ampérages, puis « Inclure ma domotique » (2/12/2026)', () => {
    const p: DomotiquePrevue = { alimentation: 'separe', boutons: 'bus-apart', circuitsLampes: 1 };
    preparer(p);
    const lampe = poser(creerNoeud('point-lumineux', { aRaccorder: true }));
    const bouton = poser(creerNoeud('bouton-poussoir', { aRaccorder: true }));
    toucher(bouton, lampe);
    finirPreparationDomotique();
    // Finie : elle attend, rien dans le schéma, la liaison reste.
    expect(doc().plan.domotique?.finie).toBe(true);
    expect(dansSchema(lampe) || dansSchema(bouton)).toBe(false);
    // La petite fenêtre : « ? » à la place des lettres et de l'ampérage.
    const svg = svgDomotique(doc(), undefined, true)!;
    expect(svg).toContain('?A');
    expect(svg).not.toMatch(/C1[06]A/);
    // « Incorporer dans » avec les lettres D, E, H : lettres et ampérages remplis.
    const lettres = terminerDomotique(doc().plan.domotique!, undefined, ['D', 'E', 'H']);
    expect(lettres).toEqual(['D', 'E', 'H']);
    expect(doc().plan.domotique).toBeUndefined();
    expect(dansSchema(lampe) && dansSchema(bouton)).toBe(true);
    let calibres = 0;
    parcourir(doc().schema, (n) => {
      if (n.type === 'disjoncteur' && Number(n.proprietes.calibre) > 0) calibres++;
    });
    expect(calibres).toBeGreaterThanOrEqual(6);
  });

  it('« Modifier sur le plan » ne perd rien ; un abandon rend des points ordinaires, pas bloqués (2/12/2026)', () => {
    const p: DomotiquePrevue = { alimentation: 'separe', boutons: 'bus-apart', circuitsLampes: 1 };
    preparer(p);
    const lampe = poser(creerNoeud('point-lumineux', { aRaccorder: true }));
    const bouton = poser(creerNoeud('bouton-poussoir', { aRaccorder: true }));
    toucher(bouton, lampe);
    finirPreparationDomotique();
    const libresAvant = doc().plan.libres;
    reprendrePreparationDomotique();
    expect(doc().plan.domotique).toBeDefined();
    expect(doc().plan.domotique?.finie).toBeUndefined();
    expect(doc().plan.libres).toBe(libresAvant);
    // Abandon : les points restent sur le plan, sans marque de domotique ni liaison, « Attribuer à » permis.
    abandonnerDomotique();
    expect(doc().plan.domotique).toBeUndefined();
    for (const id of [lampe, bouton]) {
      const n = doc().plan.libres.find((x) => x.id === id)!;
      expect(n.proprietes.aRaccorder).toBe(true);
      expect(enAttenteDomotique(n)).toBe(false);
      expect(n.proprietes.adresse).toBeUndefined();
    }
    expect(doc().plan.pages[0]!.symboles.map((x) => x.noeudId)).toEqual(expect.arrayContaining([lampe, bouton]));
  });

  it('bus à part : rien dans le schéma pendant la préparation, puis F, V, W à la fin', () => {
    preparer({ alimentation: 'separe', boutons: 'bus-apart', circuitsLampes: 1, telerupteur: true });
    const avant = doc().schema;
    expect(lettresProtections(doc())).toEqual(['A', 'B', 'C']);
    const lampe = poser(creerNoeud('point-lumineux', { aRaccorder: true }));
    const bouton = poser(creerNoeud('bouton-poussoir', { aRaccorder: true }));
    const seule = poser(creerNoeud('point-lumineux', { aRaccorder: true }));
    expect(doc().plan.libres.find((n) => n.id === lampe)?.proprietes.circuitDomotique).toBe(1);
    toucher(bouton, lampe);
    // Relié : toujours rien dans le schéma ; le plan montre le numéro seul, sans lettre.
    expect(doc().schema).toBe(avant);
    const page = doc().plan.pages[0]!;
    const liste = placables(doc().schema, doc().plan.libres, numeroter(doc().schema), reperesPrevus(doc()));
    const texte = (id: string) =>
      repereTexte(
        liste.find((p) => p.noeud.id === id)!,
        page,
      );
    expect(texte(lampe)).toBe('1');
    expect(texte(bouton)).toBe('1');
    expect(texte(seule)).toBe('?');
    // Le petit schéma de la domotique dessine déjà la ligne, avec « ? » à la place des lettres.
    const svg = svgDomotique(doc(), undefined, true)!;
    expect(svg).toContain('>?</t');
    expect(svg).not.toMatch(/>[A-Z]<\/t/);
    // Enregistré puis rouvert en pleine préparation : tout est gardé.
    const relu = lireTexte(versTexte(doc())).document;
    expect(relu.plan.domotique?.boutons).toBe('bus-apart');
    expect(relu.plan.libres.find((n) => n.id === bouton)?.proprietes.adresse).toBeTruthy();
    // « J'ai fini ma domotique » : lettres F, V, W ; les circuits ordinaires gardent A, B, C.
    const lettres = terminerDomotique(doc().plan.domotique!, undefined, ['F', 'V', 'W']);
    expect(lettres).toEqual(['F', 'V', 'W']);
    expect(lettresProtections(doc())).toEqual(['A', 'B', 'C', 'F', 'V', 'W']);
    expect(doc().plan.domotique).toBeUndefined();
    expect(dansSchema(lampe) && dansSchema(bouton)).toBe(true);
    const r = numeroter(doc().schema);
    expect(r.get(lampe)?.circuit).toBe('V');
    expect(r.get(lampe)?.numero).toBe(1);
    const p = trouver(doc().schema, lampe)!.ancetres.at(-1)!;
    expect(p.proprietes.type).toBe('telerupteur');
    // La lampe pas reliée attend sur le plan, avec son disjoncteur (V) noté pour plus tard.
    expect(dansSchema(seule)).toBe(false);
    const v = domotiqueDuSchema(doc().schema).sorties.find((c) => r.get(c.protectionId)?.circuit === 'V')!;
    expect(doc().plan.libres.find((n) => n.id === seule)?.proprietes[CIBLE_DOMOTIQUE]).toBe(v.protectionId);
    // Une seule étape d'Annuler revient à la préparation.
    annuler();
    expect(doc().plan.domotique).toBeTruthy();
    expect(doc().schema).toBe(avant);
  });

  it('lettre déjà prise (C parmi A, B, C) : la domotique se range à sa place, avant l’ancien C', () => {
    preparer({ alimentation: 'un', boutons: 'alimentation', circuitsLampes: 1, telerupteur: true });
    const lampe = poser(creerNoeud('point-lumineux', { aRaccorder: true }));
    const bouton = poser(creerNoeud('bouton-poussoir', { aRaccorder: true }));
    toucher(bouton, lampe);
    const avant = numeroter(doc().schema);
    const ancienC = [...avant].find(([, r]) => r.porteLettre && r.circuit === 'C')![0];
    // La dernière étape prévient : l'ancien C deviendrait D ; une lettre libre (F) ne change rien.
    const p = doc().plan.domotique!;
    expect(lettresDecalees({ ...doc(), plan: { ...doc().plan, domotique: { ...p, lettres: ['C'] } } })).toEqual(['C → D']);
    expect(lettresDecalees({ ...doc(), plan: { ...doc().plan, domotique: { ...p, lettres: ['F'] } } })).toEqual([]);
    terminerDomotique(doc().plan.domotique!, undefined, ['C']);
    // Ordre dans le schéma : A, B, la domotique (C), l'ancien C devenu D.
    expect(lettresProtections(doc())).toEqual(['A', 'B', 'C', 'D']);
    const r = numeroter(doc().schema);
    expect(r.get(lampe)?.circuit).toBe('C');
    expect(r.get(ancienC)?.circuit).toBe('D');
  });

  it('deux disjoncteurs de lampes : la lampe posée sur « Lampes 2 » y va à la fin', () => {
    preparer({ alimentation: 'separe', boutons: 'bus-apart', circuitsLampes: 2, telerupteur: false });
    choisirCibleLampes('2');
    const lampe = poser(creerNoeud('point-lumineux', { aRaccorder: true }));
    choisirCibleLampes(null);
    const bouton = poser(creerNoeud('bouton-poussoir', { aRaccorder: true }));
    toucher(bouton, lampe);
    const lettres = terminerDomotique(doc().plan.domotique!, undefined, []);
    // Carte, lampes 1, lampes 2, bus.
    expect(lettres.length).toBe(4);
    expect(numeroter(doc().schema).get(lampe)?.circuit).toBe(lettres[2]);
  });

  it('domotique déjà dans le schéma et une autre en préparation : les liaisons attendent la fin', () => {
    preparer({ alimentation: 'un', boutons: 'alimentation', circuitsLampes: 1, telerupteur: true });
    const l1 = poser(creerNoeud('point-lumineux', { aRaccorder: true }));
    const b1 = poser(creerNoeud('bouton-poussoir', { aRaccorder: true }));
    toucher(b1, l1);
    terminerDomotique(doc().plan.domotique!, undefined, []);
    expect(dansSchema(l1) && dansSchema(b1)).toBe(true);
    commencerDomotique({ alimentation: 'un', boutons: 'alimentation', circuitsLampes: 1, telerupteur: true });
    const l2 = poser(creerNoeud('point-lumineux', { aRaccorder: true }));
    const b2 = poser(creerNoeud('bouton-poussoir', { aRaccorder: true }));
    toucher(b2, l2);
    expect(dansSchema(l2) || dansSchema(b2)).toBe(false);
  });

  it('bouton et lampe de la domotique : pas de « Attribuer à » (seulement la liaison au toucher), lampe hors domotique normale', () => {
    preparer({ alimentation: 'separe', boutons: 'bus-apart', circuitsLampes: 1, telerupteur: false });
    const lampe = poser(creerNoeud('point-lumineux', { aRaccorder: true }));
    const bouton = poser(creerNoeud('bouton-poussoir', { aRaccorder: true }));
    choisirCibleLampes('hors-domotique');
    const hors = poser(creerNoeud('point-lumineux', { aRaccorder: true }));
    choisirCibleLampes(null);
    const libre = (id: string) => doc().plan.libres.find((n) => n.id === id)!;
    expect(enAttenteDomotique(libre(lampe))).toBe(true);
    expect(enAttenteDomotique(libre(bouton))).toBe(true);
    expect(enAttenteDomotique(libre(hors))).toBe(false);
    // Sans domotique, un bouton-poussoir posé reste un symbole ordinaire.
    ouvrirDocument(nouveauDocument({ differentiels30: 1 }), null);
    const seul = poser(creerNoeud('bouton-poussoir', { aRaccorder: true }));
    expect(enAttenteDomotique(libre(seul))).toBe(false);
  });
});

describe('plusieurs boutons pour une lampe, bouton et lampe choisis ensemble (sa demande du 3/12/2026)', () => {
  const p: DomotiquePrevue = { alimentation: 'separe', boutons: 'bus-apart', circuitsLampes: 1 };

  it('trois boutons et une lampe choisis : « Relier ensemble », sans relier les autres lampes du premier', () => {
    preparer(p);
    const lampe = poser(creerNoeud('point-lumineux', { aRaccorder: true }));
    const autre = poser(creerNoeud('point-lumineux', { aRaccorder: true }));
    const [b1, b2, b3] = [0, 1, 2].map(() => poser(creerNoeud('bouton-poussoir', { aRaccorder: true })));
    toucher(b1!, autre);
    selectionnerPlan([`p-${b1}`, `p-${b2}`, `p-${b3}`, `p-${lampe}`]);
    expect(choisisDomotique()).toEqual({ commandes: [b1, b2, b3], points: [lampe] });
    expect(relierChoisisDomotique()).toBe(true);
    expect(commandesDuPoint(doc(), lampe).sort()).toEqual([b1, b2, b3].sort());
    // Les 2e et 3e boutons ne commandent pas l'autre lampe du premier.
    expect(commandesDuPoint(doc(), autre)).toEqual([b1]);
  });

  it('liaison de deux boutons d’un coup : toucher la lampe la relie aux deux, la toucher encore la retire', () => {
    preparer(p);
    const lampe = poser(creerNoeud('point-lumineux', { aRaccorder: true }));
    const b1 = poser(creerNoeud('bouton-poussoir', { aRaccorder: true }));
    const b2 = poser(creerNoeud('bouton-poussoir', { aRaccorder: true }));
    commencerLiaison([b1, b2]);
    toucherPendantLiaison(`p-${lampe}`);
    expect(commandesDe(doc(), b1)).toEqual([lampe]);
    expect(commandesDe(doc(), b2)).toEqual([lampe]);
    toucherPendantLiaison(`p-${lampe}`);
    expect(commandesDuPoint(doc(), lampe)).toEqual([]);
    finirLiaison();
  });

  it('lampe choisie d’abord : on touche ses boutons, un par un', () => {
    preparer(p);
    const lampe = poser(creerNoeud('point-lumineux', { aRaccorder: true }));
    const [b1, b2, b3] = [0, 1, 2].map(() => poser(creerNoeud('bouton-poussoir', { aRaccorder: true })));
    commencerLiaison([lampe], 'point');
    for (const b of [b1, b2, b3]) toucherPendantLiaison(`p-${b}`);
    expect(commandesDuPoint(doc(), lampe).sort()).toEqual([b1, b2, b3].sort());
    toucherPendantLiaison(`p-${b2}`);
    expect(commandesDuPoint(doc(), lampe).sort()).toEqual([b1, b3].sort());
    finirLiaison();
  });

  it('lampe d’abord, boutons un par un : le 2e bouton ne prend pas les autres lampes du 1er', () => {
    preparer(p);
    const lampe = poser(creerNoeud('point-lumineux', { aRaccorder: true }));
    const autre = poser(creerNoeud('point-lumineux', { aRaccorder: true }));
    const b1 = poser(creerNoeud('bouton-poussoir', { aRaccorder: true }));
    const b2 = poser(creerNoeud('bouton-poussoir', { aRaccorder: true }));
    toucher(b1, autre);
    commencerLiaison([lampe], 'point');
    toucherPendantLiaison(`p-${b1}`);
    toucherPendantLiaison(`p-${b2}`);
    finirLiaison();
    expect(commandesDuPoint(doc(), lampe).sort()).toEqual([b1, b2].sort());
    expect(commandesDuPoint(doc(), autre)).toEqual([b1]);
  });

  it('un bouton, puis une lampe d’un simple clic : relierDomotique les relie et les montre ensemble', () => {
    preparer(p);
    const lampe = poser(creerNoeud('point-lumineux', { aRaccorder: true }));
    const autre = poser(creerNoeud('point-lumineux', { aRaccorder: true }));
    const b1 = poser(creerNoeud('bouton-poussoir', { aRaccorder: true }));
    const b2 = poser(creerNoeud('bouton-poussoir', { aRaccorder: true }));
    toucher(b1, autre);
    expect(relierDomotique([b1], [lampe])).toBe(true);
    expect(relierDomotique([b2], [lampe])).toBe(true);
    expect(commandesDuPoint(doc(), lampe).sort()).toEqual([b1, b2].sort());
    expect(commandesDuPoint(doc(), autre)).toEqual([b1]);
    expect(choisisDomotique()).toEqual({ commandes: [b2], points: [lampe] });
  });

  it('réponse « 300 mA » : la domotique va d’office sous le différentiel général', () => {
    preparer({ ...p, differentiel: 300 });
    const lampe = poser(creerNoeud('point-lumineux', { aRaccorder: true }));
    const bouton = poser(creerNoeud('bouton-poussoir', { aRaccorder: true }));
    toucher(bouton, lampe);
    expect(lireTexte(versTexte(doc())).document.plan.domotique?.differentiel).toBe(300);
    terminerDomotique(doc().plan.domotique!, undefined, []);
    const diff = trouver(doc().schema, lampe)!
      .ancetres.filter((a) => a.type === 'differentiel')
      .at(-1)!;
    expect(diff.proprietes.sensibilite).toBe(300);
  });

  it('sans réponse ou « 30 mA » : sous le dernier 30 mA, comme avant', () => {
    preparer({ ...p, differentiel: 30 });
    const lampe = poser(creerNoeud('point-lumineux', { aRaccorder: true }));
    const bouton = poser(creerNoeud('bouton-poussoir', { aRaccorder: true }));
    toucher(bouton, lampe);
    terminerDomotique(doc().plan.domotique!, undefined, []);
    const diff = trouver(doc().schema, lampe)!
      .ancetres.filter((a) => a.type === 'differentiel')
      .at(-1)!;
    expect(diff.proprietes.sensibilite).toBe(30);
  });
});
