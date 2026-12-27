// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Dossier complet : « Nouvelle version », journal des modifications, page de garde et sommaire.

import { describe, expect, it } from 'vitest';
import { creerNoeud, dateLocale, nouveauDocument, nouvelleVersion } from '../src/modele/document';
import { lireTexte, versTexte } from '../src/modele/fichier';
import { parcourir } from '../src/modele/arbre';
import { construirePages, OPTIONS_PAR_DEFAUT } from '../src/impression/pages';
import type { DocumentUnipos, Noeud } from '../src/modele/types';

function dossier(): { doc: DocumentUnipos; disjoncteur: Noeud } {
  const doc = nouveauDocument({ differentiels30: 1 });
  const disjoncteur = creerNoeud('disjoncteur', { calibre: 16 }, [creerNoeud('cable', { section: 2.5 }, [creerNoeud('prise')])]);
  parcourir(doc.schema, (n) => {
    if (n.type === 'differentiel' && n.proprietes.sensibilite === 30) n.enfants.push(disjoncteur);
  });
  return { doc, disjoncteur };
}

describe('dossier complet', () => {
  it('dossier créé juste après minuit : la date d’ici, pas la veille', () => {
    expect(dateLocale(new Date(2026, 11, 24, 0, 10))).toBe('2026-12-24');
    expect(nouveauDocument().infos.version.date).toBe(dateLocale(new Date()));
  });

  it('« Nouvelle version » : numéro suivant, date du jour, lignes au journal', () => {
    const { doc } = dossier();
    doc.infos.version = { numero: '1', date: '2026-10-01' };
    const v2 = nouvelleVersion(doc.infos, new Date(2026, 9, 10));
    expect(v2.version).toEqual({ numero: '2', date: '2026-10-10' });
    expect(v2.journal).toEqual([
      { version: '1', date: '2026-10-01', description: 'Première version du dossier' },
      { version: '2', date: '2026-10-10', description: '' },
    ]);
    expect(nouvelleVersion({ ...v2, version: { numero: '1.2', date: '' } }).version.numero).toBe('1.3');
    expect(nouvelleVersion({ ...v2, version: { numero: 'A', date: '' } }).version.numero).toBe('Ab');
    expect(nouvelleVersion(v2).journal).toHaveLength(3);
  });

  it('page de garde, sommaire et journal ; le journal est relu du fichier', () => {
    const { doc } = dossier();
    doc.infos = nouvelleVersion(doc.infos, new Date(2026, 9, 10));
    doc.infos.journal[1]!.description = 'Ajout du circuit A';
    expect(lireTexte(versTexte(doc)).document.infos.journal).toEqual(doc.infos.journal);
    const pages = construirePages(doc, { ...OPTIONS_PAR_DEFAUT, garde: true });
    const genres = pages.map((p) => p.genre);
    expect(genres[0]).toBe('garde');
    expect(genres[genres.length - 1]).toBe('journal');
    expect(pages[0]!.svg).toContain('Sommaire');
    expect(pages[0]!.svg).toContain('Journal des modifications');
    expect(pages[0]!.svg).toContain(`page ${pages.length}`);
    // L'organisme agréé n'est plus dans la liste de la page de garde (30/10/2026), seulement dans
    // la case de signature du cartouche.
    expect(pages[0]!.svg.split('Organisme agréé').length - 1).toBe(1);
    expect(pages[pages.length - 1]!.svg).toContain('Ajout du circuit A');
  });
});
