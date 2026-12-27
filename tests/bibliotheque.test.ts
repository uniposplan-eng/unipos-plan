// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Bibliothèque du schéma : tous les symboles dessinés y sont (sauf l'alarme et l'incendie,
// retirés à la demande de l'utilisateur), chaque catégorie a son icône et ses sous-menus.

import { describe, expect, it } from 'vitest';
import { CATEGORIES, CATEGORIE_DE_DEPART, ENTREES, PALETTE, instancier, legendeEntree, lignesDe } from '../src/editeur/bibliotheque';
import { numeroterNouveaux } from '../src/modele/numerotation';
import { parcourir } from '../src/modele/arbre';
import type { Noeud } from '../src/modele/types';
import { ELEMENTS, typeElement } from '../src/modele/elements';
import { SYMBOLES } from '../src/symboles/catalogue';
import { nomPrecis } from '../src/editeur/description';
import { creerNoeud } from '../src/modele/document';

describe('bibliothèque', () => {
  it('chaque symbole qui a un élément se trouve dans la bibliothèque (sauf alarme, prises de communication et liaison équipotentielle, réservées au plan)', () => {
    const presents = new Set(ENTREES.map((e) => typeElement(e.modele.type)?.symbole));
    const avecElement = new Set(ELEMENTS.map((t) => t.symbole));
    const manquants = SYMBOLES.filter(
      (s) =>
        s.famille !== 'alarme' &&
        s.id !== 'prise-data' &&
        s.id !== 'liaison-equipotentielle' &&
        avecElement.has(s.id) &&
        !presents.has(s.id),
    ).map((s) => s.id);
    expect(manquants).toEqual([]);
  });

  it('chaque catégorie a une icône existante et des sous-menus non vides', () => {
    for (const c of PALETTE) {
      expect(
        ENTREES.some((e) => e.id === c.icone),
        c.id,
      ).toBe(true);
      expect(c.groupes.length, c.id).toBeGreaterThan(0);
      for (const g of c.groupes) expect(g.elements.length, `${c.id} / ${g.nom}`).toBeGreaterThan(0);
    }
  });

  it('une entrée rangée dans deux catégories est la même (même identifiant, même contenu)', () => {
    const vues = new Map<string, unknown>();
    for (const e of PALETTE.flatMap((c) => c.groupes.flatMap((g) => g.elements))) {
      if (vues.has(e.id)) expect(vues.get(e.id), e.id).toBe(e);
      vues.set(e.id, e);
    }
  });

  it('la domotique propose bouton-poussoir, télérupteur et variateur', () => {
    const domotique = PALETTE.find((c) => c.id === 'domotique')!.groupes.flatMap((g) => g.elements.map((e) => e.id));
    expect(domotique).toEqual(expect.arrayContaining(['bouton-poussoir', 'telerupteur', 'variateur']));
  });
});

describe('nom affiché au survol d’un symbole', () => {
  const nom = (type: string, proprietes: Record<string, unknown> = {}) => nomPrecis(creerNoeud(type, proprietes, []));
  it('donne le nom du métier, pas le nom général du symbole', () => {
    expect(nom('relais', { type: 'telerupteur' })).toBe('Télérupteur');
    expect(nom('relais', { type: 'contacteur' })).toBe('Contacteur');
    expect(nom('prise', { nombre: 3 })).toBe('Prise triple');
    expect(nom('appareil', { type: 'four' })).toBe('Four');
  });
  it('se rabat sur le nom du type quand rien ne correspond mieux', () => {
    expect(nom('disjoncteur', { calibre: 13 })).toBe('Disjoncteur');
  });
  it('hermétique : jamais le nom d’un autre hermétique (légende du PDF, Claude Linux 20/11/2026)', () => {
    expect(nom('interrupteur', { type: 'permutateur', semiEtanche: true })).toBe('Permutateur hermétique');
    expect(nom('interrupteur', { type: 'double-allumage', semiEtanche: true })).toBe('Double allumage hermétique');
    expect(nom('interrupteur', { semiEtanche: true })).toBe('Interrupteur unipolaire hermétique');
    expect(nom('interrupteur', { type: 'va-et-vient', semiEtanche: true })).toBe('Va-et-vient hermétique');
    expect(nom('prise', { nombre: 2, semiEtanche: true })).toBe('Prise double hermétique');
    expect(nom('prise', { nombre: 4, semiEtanche: true })).toBe('Prise quadruple hermétique');
    const dessin = (type: string, proprietes: Record<string, unknown>) => nomPrecis(creerNoeud(type, proprietes, []), true);
    expect(dessin('interrupteur', { type: 'permutateur', semiEtanche: true })).not.toBe('Interrupteur hermétique');
  });
});

describe('rangement de la liste des symboles (grands dessins et variantes ▸)', () => {
  it('chaque entrée d’une catégorie apparaît une seule fois, dans une ligne ou ses variantes', () => {
    for (const c of CATEGORIES) {
      for (const g of c.groupes) {
        const lignes = lignesDe(g);
        const vus = lignes.flatMap((l) => l.variantes.map((v) => v.id));
        expect(vus.sort()).toEqual(g.elements.map((x) => x.id).sort());
        for (const l of lignes) expect(l.variantes[0]).toBe(l.tete);
      }
    }
  });

  it('chaque circuit tout fait garde sa propre ligne ; les autres sont regroupés par type', () => {
    for (const c of CATEGORIES) {
      for (const l of c.groupes.flatMap(lignesDe)) {
        if (l.tete.modele.enfants?.length) expect(l.variantes).toHaveLength(1);
        else expect(new Set(l.variantes.map((v) => v.modele.type))).toEqual(new Set([l.tete.modele.type]));
      }
    }
  });

  it('toutes les catégories sont rangées, la bibliothèque s’ouvre sur « Prises »', () => {
    expect(CATEGORIES).toHaveLength(PALETTE.length);
    expect(CATEGORIES.map((c) => c.id)).toContain(CATEGORIE_DE_DEPART);
    expect(CATEGORIES[0]!.id).toBe('alimentation');
  });
});

describe('petit texte sous les disjoncteurs et différentiels (même symbole pour tous)', () => {
  const legende = (id: string) => legendeEntree(ENTREES.find((x) => x.id === id)!);

  it('dit le calibre, la sensibilité et le nombre de pôles', () => {
    expect(legende('disjoncteur-16')).toBe('16 A · 2 pôles');
    expect(legende('disjoncteur-3p')).toBe('16 A · 3 pôles');
    expect(legende('disjoncteur-4p-40')).toBe('40 A · 4 pôles');
    expect(legende('differentiel-300')).toBe('300 mA · 40 A · 2 pôles');
    expect(legende('differentiel-b')).toBe('30 mA · 40 A · 2 pôles · type B');
    expect(legende('differentiel-30-tableau')).toBe('30 mA · 40 A · 2 pôles · + sous-tableau');
    expect(legende('disjoncteur-differentiel-30')).toBe('30 mA · C16 A · 2 pôles · disj. diff.');
    expect(legende('disjoncteur-differentiel-300')).toBe('300 mA · 63 A · 4 pôles · + disj. C40 A');
  });

  it('chaque disjoncteur et chaque différentiel a un texte différent', () => {
    const groupes = PALETTE.flatMap((c) => c.groupes).filter((g) => g.nom === 'Disjoncteurs' || g.nom === 'Différentiels');
    const textes = groupes.flatMap((g) => g.elements).map(legendeEntree);
    expect(textes.length).toBeGreaterThan(15);
    expect(textes.every(Boolean)).toBe(true);
    expect(new Set(textes).size).toBe(textes.length);
    expect(legende('fusible')).toBeUndefined();
    expect(legende('circuit-prises')).toBeUndefined();
  });
});

describe('circuits de commande tout faits (30/10/2026)', () => {
  const entree = (id: string) => ENTREES.find((x) => x.id === id)!;
  const relaisDe = (n: Noeud) => {
    const r: Record<string, unknown>[] = [];
    parcourir(n, (x) => x.type === 'relais' && r.push(x.proprietes));
    return r;
  };

  it('thermostat → relais → chaudière : commande et puissance, même repère KA et même adresse K', () => {
    const e = entree('circuit-thermostat-chaudiere');
    const [commande, puissance] = [e.modele, ...e.freres!].map(instancier);
    numeroterNouveaux(null, [commande!, puissance!]);
    expect(relaisDe(commande!).map((p) => [p.type, p.partie, p.repere, p.adresse])).toEqual([
      ['thermostat', 'complet', '', 'K1'],
      ['relais', 'bobine', 'KA1', 'K1'],
    ]);
    expect(relaisDe(puissance!).map((p) => [p.partie, p.repere, p.adresse])).toEqual([['contact', 'KA1', 'K1']]);
    const types: string[] = [];
    parcourir(puissance!, (x) => types.push(x.type));
    expect(types).toEqual(['disjoncteur', 'relais', 'cable', 'chaudiere']);
  });

  it('posé une deuxième fois : les numéros libres suivants (KM2, K2), jamais un repère déjà pris', () => {
    const e = entree('circuit-horloge-boiler');
    const racine = creerNoeud('origine', {}, [e.modele, ...e.freres!].map(instancier));
    numeroterNouveaux(null, racine.enfants);
    const encore = [e.modele, ...e.freres!].map(instancier);
    numeroterNouveaux(racine, encore);
    expect(relaisDe(encore[0]!)[1]).toMatchObject({ type: 'contacteur', partie: 'bobine', repere: 'KM2', adresse: 'K2' });
    expect(relaisDe(encore[1]!)[0]).toMatchObject({ partie: 'contact', repere: 'KM2', adresse: 'K2' });
  });

  it('les six circuits sont dans « Relais, contacts et détecteurs »', () => {
    const groupe = CATEGORIES.find((c) => c.id === 'relais')!.groupes.find((g) => g.nom === 'Circuits tout faits')!;
    expect(groupe.elements.map((x) => x.id)).toEqual([
      'circuit-thermostat-chaudiere',
      'circuit-horloge-boiler',
      'circuit-crepusculaire-eclairage',
      'circuit-detecteur',
      'circuit-telerupteur',
      'circuit-minuterie',
    ]);
  });
});

describe('circuits tout faits : prises côte à côte (remarque du 11/11/2026)', () => {
  it('aucune prise n’est posée derrière une autre (en série)', () => {
    const fautes: string[] = [];
    const voir = (m: { type: string; enfants?: { type: string }[] }, id: string) => {
      if (m.type === 'prise' && m.enfants?.some((x) => x.type === 'prise')) fautes.push(id);
      (m.enfants ?? []).forEach((x) => voir(x, id));
    };
    for (const e of ENTREES) voir(e.modele, e.id);
    expect(fautes).toEqual([]);
  });

  it('prises du plan de travail : trois prises doubles numérotées A1, A2, A3', async () => {
    const { nouveauDocument } = await import('../src/modele/document');
    const { insererEnfant } = await import('../src/modele/arbre');
    const { numeroter } = await import('../src/modele/numerotation');
    const doc = nouveauDocument();
    let diff: Noeud | undefined;
    parcourir(doc.schema, (n) => {
      if (n.type === 'differentiel') diff = n;
    });
    const circuit = instancier(ENTREES.find((e) => e.id === 'circuit-prises-cuisine')!.modele);
    const racine = insererEnfant(doc.schema, diff!.id, circuit);
    const reperes = numeroter(racine);
    const prises: Noeud[] = [];
    parcourir(racine, (n) => {
      if (n.type === 'prise') prises.push(n);
    });
    expect(prises.map((p) => `${reperes.get(p.id)?.circuit}${reperes.get(p.id)?.numero}`)).toEqual(['A1', 'A2', 'A3']);
  });
});
