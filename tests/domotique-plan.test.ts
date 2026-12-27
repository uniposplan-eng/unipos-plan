// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Domotique posée sur le plan avant le schéma (essai demandé par l'utilisateur le 21/11/2026) : les
// boutons-poussoirs vont sur le bus, les lampes derrière les sorties du module, puis « Relier par
// l'adresse » dit quel bouton commande quelles lampes.

import { describe, expect, it } from 'vitest';
import { creerNoeud, nouveauDocument } from '../src/modele/document';
import { parcourir, trouver } from '../src/modele/arbre';
import { numeroter } from '../src/modele/numerotation';
import { ENTREES } from '../src/editeur/bibliotheque';
import { attribuer, attribuerDomotique, parentNouveauCircuit, placeDomotique } from '../src/plan/raccorder';
import { construireDomotique, reperesPrevus } from '../src/plan/domotique-plan';
import { lireTexte, versTexte } from '../src/modele/fichier';
import type { DomotiquePrevue } from '../src/modele/plan';
import { adresseLibre, liaison, relier } from '../src/plan/relier-adresse';
import { placables, repereTexte } from '../src/plan/symboles-plan';
import { verifierPlan } from '../src/plan/verifier-plan';
import type { DocumentUnipos, Noeud } from '../src/modele/types';

const DEFAUTS = { calibrePrises: 20, calibreEclairage: 16, typeCable: 'XVB' };
type Modele = { type: string; proprietes?: Record<string, unknown>; enfants?: Modele[] };
const instancier = (m: Modele): Noeud => creerNoeud(m.type, m.proprietes ?? {}, (m.enfants ?? []).map(instancier));
const libre = (type: string, p: Record<string, unknown> = {}) => creerNoeud(type, { ...p, aRaccorder: true });

/** Dossier avec les trois circuits domotiques tout faits (carte, sorties, bus) sous le 30 mA. */
function dossier(libres: Noeud[]): { d: DocumentUnipos; carte: string; sorties: string; bus: string } {
  const d = nouveauDocument({ differentiels30: 1 });
  let diff = '';
  parcourir(d.schema, (n) => {
    if (n.type === 'differentiel' && Number(n.proprietes.sensibilite) === 30) diff = n.id;
  });
  const [carte, sorties, bus] = ['circuit-domotique-carte', 'circuit-domotique-sorties', 'circuit-domotique-bus'].map((id) =>
    instancier(ENTREES.find((e) => e.id === id)!.modele as Modele),
  );
  const ajout = (n: Noeud): Noeud =>
    n.id === diff ? { ...n, enfants: [...n.enfants, carte!, sorties!, bus!] } : { ...n, enfants: n.enfants.map(ajout) };
  return { d: { ...d, schema: ajout(d.schema), plan: { ...d.plan, libres } }, carte: carte!.id, sorties: sorties!.id, bus: bus!.id };
}
const parent = (d: DocumentUnipos, id: string) => trouver(d.schema, id)!.ancetres.at(-1)!;

describe('domotique posée sur le plan', () => {
  const bp = [libre('bouton-poussoir'), libre('bouton-poussoir')];
  const lampes = [libre('point-lumineux'), libre('point-lumineux'), libre('point-lumineux')];

  it('boutons attribués au circuit du bus : sur le câble du bus (TGGF), pas sur le 230 V', () => {
    const x = dossier([...bp, ...lampes]);
    const d = attribuer(
      x.d,
      bp.map((n) => n.id),
      x.bus,
      DEFAUTS,
    );
    for (const n of bp) {
      const p = parent(d, n.id);
      expect(p.type).toBe('cable');
      expect(String(p.proprietes.typeCable)).toMatch(/^TGGF/);
    }
  });

  it('lampes attribuées au circuit des sorties : derrière le module', () => {
    const x = dossier([...bp, ...lampes]);
    const d = attribuer(
      x.d,
      lampes.map((n) => n.id),
      x.sorties,
      DEFAUTS,
    );
    for (const n of lampes) expect(parent(d, n.id).type).toBe('module');
  });

  it('alimentation de la carte (rien derrière elle) : le point reste derrière le câble, comme avant', () => {
    const p = libre('point-lumineux');
    const x = dossier([p]);
    const d = attribuer(x.d, [p.id], x.carte, DEFAUTS);
    expect(parent(d, p.id).type).toBe('cable');
  });

  it('« Relier » : le bouton et ses deux lampes ont la même adresse, le bouton porte leur repère', () => {
    const x = dossier([...bp, ...lampes]);
    let d = attribuer(
      x.d,
      bp.map((n) => n.id),
      x.bus,
      DEFAUTS,
    );
    d = attribuer(
      d,
      lampes.map((n) => n.id),
      x.sorties,
      DEFAUTS,
    );
    // Le circuit tout fait a déjà X1 : la nouvelle adresse est X2.
    expect(adresseLibre(d)).toBe('X2');
    const ids = [bp[0]!.id, lampes[1]!.id, lampes[2]!.id];
    expect(liaison(d, ids)?.adresse).toBe('X2');
    d = relier(d, ids);
    expect(liaison(d, ids)).toBeNull();
    for (const id of ids) expect(trouver(d.schema, id)!.noeud.proprietes.adresse).toBe('X2');
    const reperes = numeroter(d.schema);
    const surPlan = placables(d.schema, d.plan.libres, reperes).find((p) => p.noeud.id === bp[0]!.id)!;
    const lampe = reperes.get(lampes[1]!.id)!;
    expect(`${surPlan.circuit}${surPlan.numero}`).toBe(`${lampe.circuit}${lampe.numero}`);
  });

  it('« Relier » avant l’attribution, puis un point de plus avec l’adresse qu’il a déjà', () => {
    const x = dossier([...bp, ...lampes]);
    let d = relier(x.d, [bp[1]!.id, lampes[0]!.id]);
    expect(d.plan.libres.find((n) => n.id === bp[1]!.id)!.proprietes.adresse).toBe('X2');
    d = relier(d, [bp[1]!.id, lampes[2]!.id]);
    expect(d.plan.libres.find((n) => n.id === lampes[2]!.id)!.proprietes.adresse).toBe('X2');
    expect(liaison(d, [bp[0]!.id, bp[1]!.id])).toBeNull();
    expect(liaison(d, [lampes[0]!.id, lampes[1]!.id])).toBeNull();
  });

  it('bouton à 4 contacts relié à une lampe qui a déjà son adresse : une adresse de plus (une par touche)', () => {
    const b4 = libre('bouton-poussoir', { contacts: 4, adresse: 'X5' });
    const l = libre('point-lumineux', { adresse: 'X7' });
    const d = relier(dossier([b4, l]).d, [b4.id, l.id]);
    expect(d.plan.libres.find((n) => n.id === b4.id)!.proprietes.adresse).toBe('X5, X7');
  });

  it('Vérifier : bouton du bus sans adresse, lampe du module sans adresse, adresse sans bouton', () => {
    const x = dossier([...bp, ...lampes]);
    let d = attribuer(
      x.d,
      bp.map((n) => n.id),
      x.bus,
      DEFAUTS,
    );
    d = attribuer(
      d,
      lampes.map((n) => n.id),
      x.sorties,
      DEFAUTS,
    );
    const textes = () =>
      verifierPlan(d)
        .filter((r) => r.genre === 'a-verifier')
        .map((r) => r.texte);
    expect(textes().filter((s) => s.includes('sur le bus, sans adresse'))).toHaveLength(2);
    expect(textes().filter((s) => s.includes('derrière le module, sans adresse'))).toHaveLength(3);
    d = relier(d, [bp[0]!.id, lampes[0]!.id, lampes[1]!.id]);
    d = relier(d, [bp[1]!.id, lampes[2]!.id]);
    expect(textes()).toEqual([]);
    // Lampe seule avec une adresse qu'aucun bouton n'a.
    const l = trouver(d.schema, lampes[2]!.id)!.noeud;
    d = { ...d, schema: remplacerAdresse(d.schema, l.id, 'X9') };
    expect(textes()).toEqual([
      expect.stringContaining('aucun point n’a cette adresse'),
      expect.stringContaining('aucun bouton n’a cette adresse'),
    ]);
  });
});

function remplacerAdresse(n: Noeud, id: string, adresse: string): Noeud {
  return n.id === id
    ? { ...n, proprietes: { ...n.proprietes, adresse } }
    : { ...n, enfants: n.enfants.map((e) => remplacerAdresse(e, id, adresse)) };
}

describe('« Créer une domotique » depuis le plan (schéma préparé, ajouté à la fin)', () => {
  const avec = (libres: Noeud[], domotique: DomotiquePrevue): DocumentUnipos => {
    const d = nouveauDocument({ differentiels30: 1 });
    return { ...d, plan: { ...d.plan, libres, domotique } };
  };
  const modules = (d: DocumentUnipos) => {
    let n = 0;
    parcourir(d.schema, (x) => {
      if (x.type === 'module') n++;
    });
    return n;
  };

  it('carte, lampes et bus : 3 circuits, boutons sur le TGGF, lampes derrière le module, adresses gardées', () => {
    const b1 = libre('bouton-poussoir');
    const b2 = libre('bouton-poussoir');
    const l = libre('point-lumineux');
    let d = avec([b1, b2, l], { alimentation: 'separe', boutons: 'bus-apart', circuitsLampes: 1 });
    d = relier(d, [b1.id, b2.id, l.id]);
    const c = construireDomotique(d)!;
    expect(c.circuits.map((x) => x.role)).toEqual(['carte', 'lampes', 'bus']);
    const fin = c.doc;
    expect(fin.plan.libres).toEqual([]);
    expect(fin.plan.domotique).toBeUndefined();
    expect(modules(fin)).toBe(3);
    for (const b of [b1, b2]) expect(String(parent(fin, b.id).proprietes.typeCable)).toMatch(/^TGGF/);
    expect(parent(fin, l.id).type).toBe('module');
    for (const id of [b1.id, b2.id, l.id]) expect(trouver(fin.schema, id)!.noeud.proprietes.adresse).toBe('X1');
    expect(trouver(fin.schema, b1.id)!.noeud.proprietes.aRaccorder).toBeUndefined();
    expect(verifierPlan(fin).filter((r) => r.genre === 'a-verifier')).toEqual([]);
  });

  it('une seule alimentation : sur chaque ligne du module, la ou les commandes puis leur lampe', () => {
    const b1 = libre('bouton-poussoir');
    const b2 = libre('bouton-poussoir');
    const b3 = libre('bouton-poussoir');
    const l1 = libre('point-lumineux');
    const l2 = libre('point-lumineux');
    const l3 = libre('point-lumineux');
    const seule = libre('point-lumineux', { adresse: 'X9' });
    const libreBouton = libre('bouton-poussoir');
    for (const boutons of ['bus-module', 'sans-fil'] as const) {
      let d = avec([b1, b2, b3, l1, l2, l3, seule, libreBouton], { alimentation: 'un', boutons, circuitsLampes: 1 });
      d = relier(d, [b1.id, b2.id, l1.id]);
      d = relier(d, [b3.id, l2.id, l3.id]);
      const c = construireDomotique(d)!;
      expect(c.circuits.map((x) => x.role)).toEqual(['tout']);
      expect(modules(c.doc)).toBe(1);
      const module = trouver(c.doc.schema, c.circuits[0]!.id)!.noeud;
      let m: Noeud | undefined;
      parcourir(module, (x) => {
        if (!m && x.type === 'module') m = x;
      });
      // Hall : bouton → bouton → lampe ; cuisine : bouton → 2 lampes. Le bouton pas relié et la lampe X9
      // (sans bouton) attendent sur le plan, avec « ? » (sa règle du 26/11/2026).
      expect(m!.enfants.map((x) => x.id)).toEqual([b1.id, b3.id]);
      expect(c.doc.plan.libres.map((x) => x.id).sort()).toEqual([libreBouton.id, seule.id].sort());
      expect(parent(c.doc, b2.id).id).toBe(b1.id);
      // bouton → bouton → relais → lampe ; bouton → relais → 2 lampes (relais des lignes toutes faites).
      const r1 = parent(c.doc, l1.id);
      expect(r1.type).toBe('relais');
      expect(r1.proprietes.type).toBe('relais');
      expect(parent(c.doc, r1.id).id).toBe(b2.id);
      const r2 = parent(c.doc, l2.id);
      expect(r2.type).toBe('relais');
      expect(parent(c.doc, l3.id).id).toBe(r2.id);
      expect(parent(c.doc, r2.id).id).toBe(b3.id);
      let tggf = false;
      parcourir(c.doc.schema, (x) => {
        if (x.type === 'cable' && /^TGGF/.test(String(x.proprietes.typeCable))) tggf = true;
      });
      expect(tggf).toBe(false);
      // Le plan garde les repères prévus : chaque bouton porte celui de sa lampe.
      const page = d.plan.pages[0]!;
      const avant = placables(d.schema, d.plan.libres, numeroter(d.schema), reperesPrevus(d));
      const apres = placables(c.doc.schema, c.doc.plan.libres, numeroter(c.doc.schema));
      const texte = (id: string, x: typeof avant) =>
        repereTexte(
          x.find((p) => p.noeud.id === id)!,
          page,
        );
      // Pendant la préparation, le numéro seul (la lettre se choisit à la fin, 26/11/2026) ; ensuite la
      // lettre devant le même numéro.
      for (const id of [b1.id, b2.id, l1.id, b3.id]) {
        expect(texte(id, avant)).toMatch(/^\d+$/);
        expect(texte(id, apres)).toMatch(new RegExp(`^[A-Z]${texte(id, avant)}$`));
      }
      expect(texte(b2.id, apres)).toBe(texte(l1.id, apres));
    }
  });

  it('sans fil, deux disjoncteurs de lampes : sur chaque ligne de sortie, commande → relais → lampe (exemple du 30/10)', () => {
    const sf = libre('unite-commande', { commandes: ['sans-fil'], base: 'aucune' });
    const sf2 = libre('unite-commande', { commandes: ['sans-fil'], base: 'aucune' });
    const l1 = libre('point-lumineux');
    const l2 = libre('point-lumineux', { circuitDomotique: 2 });
    const l3 = libre('point-lumineux', { circuitDomotique: 2 });
    let d = avec([sf, sf2, l1, l2, l3], { alimentation: 'separe', boutons: 'sans-fil', circuitsLampes: 2 });
    d = relier(d, [sf.id, l1.id, l2.id]);
    d = relier(d, [sf2.id, l3.id]);
    const c = construireDomotique(d)!;
    expect(c.circuits.map((x) => x.role)).toEqual(['carte', 'lampes', 'lampes']);
    const dans = (id: string, k: number) => trouver(c.doc.schema, id)!.ancetres.some((a) => a.id === c.circuits[k]!.id);
    // Rien sur le module de la carte.
    expect(dans(sf.id, 0) || dans(sf2.id, 0)).toBe(false);
    // Circuit B : sf → relais → l1 ; circuit C : relais → l2 (sa commande est sur B), sf2 → relais → l3.
    expect(dans(sf.id, 1) && dans(l1.id, 1)).toBe(true);
    expect(parent(c.doc, sf.id).type).toBe('module');
    expect(parent(c.doc, l1.id).type).toBe('relais');
    expect(parent(c.doc, parent(c.doc, l1.id).id).id).toBe(sf.id);
    expect(dans(l2.id, 2) && dans(sf2.id, 2) && dans(l3.id, 2)).toBe(true);
    const r2 = parent(c.doc, l2.id);
    expect(r2.type).toBe('relais');
    expect(parent(c.doc, r2.id).type).toBe('module');
    expect(parent(c.doc, parent(c.doc, l3.id).id).id).toBe(sf2.id);
    expect(trouver(c.doc.schema, l2.id)!.noeud.proprietes.circuitDomotique).toBeUndefined();
    expect(verifierPlan(c.doc).filter((r) => r.genre === 'a-verifier')).toEqual([]);
  });

  it('repères prévus : le plan montre avant l’ajout le numéro qu’ils auront, sans lettre ; le bouton porte celui de sa lampe', () => {
    const b = libre('bouton-poussoir');
    const l = libre('point-lumineux');
    const d = relier(avec([b, l], { alimentation: 'separe', boutons: 'bus-apart', circuitsLampes: 1 }), [b.id, l.id]);
    const page = d.plan.pages[0]!;
    const prevus = reperesPrevus(d)!;
    const liste = placables(d.schema, d.plan.libres, numeroter(d.schema), prevus);
    const texte = (id: string, x: typeof liste) =>
      repereTexte(
        x.find((p) => p.noeud.id === id)!,
        page,
      );
    // Pendant la préparation : le numéro seul, sans lettre (26/11/2026).
    expect(texte(l.id, liste)).toMatch(/^\d+$/);
    expect(texte(b.id, liste)).toBe(texte(l.id, liste));
    const fin = construireDomotique(d)!.doc;
    const apres = placables(fin.schema, fin.plan.libres, numeroter(fin.schema));
    expect(texte(l.id, apres)).toMatch(new RegExp(`^[A-Z]${texte(l.id, liste)}$`));
    expect(texte(b.id, apres)).toBe(texte(l.id, apres));
  });

  it('lampe pas reliée : reste « à raccorder » ; sans domotique en préparation : rien de prévu', () => {
    const l = libre('point-lumineux');
    const d = avec([l], { alimentation: 'un', boutons: 'sans-fil', circuitsLampes: 1 });
    expect(construireDomotique(d)!.doc.plan.libres.map((n) => n.id)).toEqual([l.id]);
    expect(reperesPrevus({ ...d, plan: { ...d.plan, domotique: undefined } })).toBeUndefined();
  });

  it('sous le différentiel choisi ; d’office sous le dernier 30 mA', () => {
    const b = libre('bouton-poussoir');
    const l = libre('point-lumineux');
    const d = relier(avec([b, l], { alimentation: 'un', boutons: 'bus-module', circuitsLampes: 1 }), [b.id, l.id]);
    let premier = '';
    parcourir(d.schema, (n) => {
      if (n.type === 'differentiel' && !premier) premier = n.id;
    });
    const c = construireDomotique(d, premier)!;
    expect(trouver(c.doc.schema, b.id)!.ancetres.some((a) => a.id === premier)).toBe(true);
    const office = construireDomotique(d)!;
    expect(trouver(office.doc.schema, office.circuits[0]!.id)!.ancetres.at(-1)!.id).toBe(parentNouveauCircuit(d.schema));
  });

  it('« Mettre dans la domotique » : seulement avec un seul circuit des lampes et un seul bus déjà dans le schéma', () => {
    const b = libre('bouton-poussoir');
    const l = libre('point-lumineux', { adresse: 'X2' });
    const i = libre('interrupteur');
    const prevue: DomotiquePrevue = { alimentation: 'separe', boutons: 'bus-apart', circuitsLampes: 1 };
    const vide = avec([b, l, i], prevue);
    expect(placeDomotique(vide, [b.id])).toBeNull();
    const deja = construireDomotique({ ...vide, plan: { ...vide.plan, libres: [] } })!.doc;
    const d = { ...deja, plan: { ...deja.plan, libres: [b, l, i] } };
    expect(placeDomotique(d, [b.id, l.id])?.circuits).toBeDefined();
    expect(placeDomotique(d, [b.id, i.id])).toBeNull();
    const fin = attribuerDomotique(d, [b.id, l.id], DEFAUTS);
    expect(String(parent(fin, b.id).proprietes.typeCable)).toMatch(/^TGGF/);
    expect(parent(fin, l.id).type).toBe('module');
    const deux = construireDomotique({ ...d, plan: { ...d.plan, libres: [], domotique: prevue } })!.doc;
    expect(placeDomotique({ ...deux, plan: { ...deux.plan, libres: [b] } }, [b.id])).toBeNull();
  });

  it('les réponses sont gardées dans le fichier', () => {
    const d = avec([], { alimentation: 'separe', boutons: 'sans-fil', circuitsLampes: 2 });
    expect(lireTexte(versTexte(d)).document.plan.domotique).toEqual({ alimentation: 'separe', boutons: 'sans-fil', circuitsLampes: 2 });
  });
});
