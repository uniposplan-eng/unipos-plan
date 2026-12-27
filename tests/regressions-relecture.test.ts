// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Relecture du 25/12/2026 : ce qui marchait dans la 1.0.107 et que les corrections de la nuit ont changé en mal.
import { describe, expect, it } from 'vitest';
import { metreDuDossier } from '../src/materiel/dossier';
import { nouveauDocument, creerNoeud } from '../src/modele/document';
import { lireTexte, versTexte } from '../src/modele/fichier';
import type { FeuilleLibre, Noeud } from '../src/modele/types';
import { verifier } from '../src/verification/regles';

const N = creerNoeud;
const racine = (...e: Noeud[]) => N('origine', {}, [N('compteur', {}, [N('tableau', {}, e)])]);
const general = (...e: Noeud[]) => N('differentiel', { calibre: 40, sensibilite: 300, typeDiff: 'A' }, e);
const feuille = (f: Partial<FeuilleLibre>): FeuilleLibre => ({ id: 'f', titre: 'F', elements: [], fils: [], notes: [], ...f });
const relire = (f: FeuilleLibre) => lireTexte(versTexte({ ...nouveauDocument(), multiLibre: { feuilles: [f] } }));

describe('ouverture normale prise pour une ouverture avec perte', () => {
  it('multifilaire libre : texte vidé par l’utilisateur', () => {
    const lu = relire(feuille({ notes: [{ id: 'n', genre: 'texte', x: 10, y: 40, texte: '' }] }));
    expect([lu.perte, lu.avertissements]).toEqual([false, []]);
  });
});

describe('vérification RGIE', () => {
  it('tableau commencé, aucun point encore dessiné : un différentiel de circuit de 25 A n’est pas « en tête »', () => {
    const s = racine(general(), N('disjoncteur', { calibre: 20 }, [N('differentiel', { calibre: 25, sensibilite: 30, typeDiff: 'A' })]));
    expect(verifier(s, 'nouvelle').filter((r) => r.regle === 'differentiel-tete-40a')).toEqual([]);
  });
  it('transformateur « 400/3x230V » : ce n’est pas de la très basse tension', () => {
    const prises = Array.from({ length: 10 }, () => N('prise', { enfant: false }));
    const circuit = N('disjoncteur', { calibre: 20 }, [N('cable', { section: 1.5, nbConducteurs: 3 }, prises)]);
    const s = racine(general(N('disjoncteur', { calibre: 32 }, [N('transformateur', { inscription: '400/3x230V' }, [circuit])])));
    const vues = new Set(verifier(s, 'nouvelle').map((r) => r.regle));
    for (const r of ['prises-par-circuit', 'differentiel-30ma', 'prise-enfant', 'section-minimale']) expect(vues).toContain(r);
  });
});

describe('transformateur sans tension écrite', () => {
  const avec = (inscription: string, e: Noeud) =>
    racine(general(N('disjoncteur', { calibre: 16 }, [N('transformateur', { inscription }, [N('cable', { section: 1.5 }, [e])])])));
  const vues = (s: Noeud) =>
    verifier(s, 'nouvelle')
      .filter((r) => r.regle === 'transformateur-tension')
      .map((r) => r.gravite);
  it('des prises derrière : à vérifier, pas une erreur', () => expect(vues(avec('', N('prise', {})))).toEqual(['attention']));
  it('tension écrite, ou une sonnette derrière : rien', () => {
    expect(vues(avec('230/24V', N('prise', {})))).toEqual([]);
    expect(vues(avec('', N('bouton-poussoir', {})))).toEqual([]);
  });
});

describe('ancien dossier avec changements dans la liste du matériel', () => {
  it('« Prise avec interrupteur » retirée (elle était comptée en double) : la prise reste comptée une fois', () => {
    const prises = [N('prise', {}), N('prise', {}), N('prise', { interrupteur: 1 })];
    const schema = racine(N('disjoncteur', {}, [N('cable', { section: 2.5, nbConducteurs: 3 }, prises)]));
    const { lignes } = metreDuDossier({ ...nouveauDocument(), schema, metre: { retirees: ['prise-inter'] } });
    expect(lignes.filter((l) => l.cle.startsWith('prise')).reduce((n, l) => n + (l.quantite ?? 0), 0)).toBe(3);
  });
  it('quantité tapée pour un détecteur « à raccorder » du plan : gardée', () => {
    const d = nouveauDocument();
    const plan = { ...d.plan, libres: [N('detecteur-mouvement', { aRaccorder: true })] };
    const { lignes } = metreDuDossier({ ...d, plan, metre: { quantites: { 'appareil:detecteur-mouvement': 7 } } });
    expect(lignes.map((l) => l.quantite)).toContain(7);
  });
});
