// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Aperçu modifiable du PDF du matériel (point 6 de l'auteur du 15/12/2026) : les changements faits dans
// l'aperçu vont dans le dossier, restent après l'enregistrement et se retrouvent dans le PDF et le CSV.

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { lireTexte, versTexte } from '../src/modele/fichier';
import type { DocumentUnipos } from '../src/modele/types';
import { csvMetre, metreDuDossier, remarque, remarqueCalculee } from '../src/materiel/dossier';
import { avecDesignation, avecQuantite, avecRemarque, avecUnite, sansChangements, sansLigne } from '../src/materiel/modifier-ligne';
import { optionsPdfMateriel } from '../src/editeur/ApercuMateriel';
import { construirePages, dispositionMateriel, OPTIONS_PAR_DEFAUT, type OptionsImpression } from '../src/impression/pages';
import type { MetreDossier } from '../src/materiel/metre';

const exemple = (): DocumentUnipos => lireTexte(readFileSync('src/guides/exemples/maison-dupont-2.unipos', 'utf8')).document;
const avec = (d: DocumentUnipos, changer: (m: MetreDossier) => MetreDossier): DocumentUnipos => ({ ...d, metre: changer(d.metre ?? {}) });
const relu = (d: DocumentUnipos) => lireTexte(versTexte(d)).document;
const PARTIES = ['schema', 'multifilaire', 'listeCircuits', 'legende', 'plan', 'journal', 'garde', 'materiel'];
const SOURCE = readFileSync('src/editeur/ApercuMateriel.tsx', 'utf8');
const options: OptionsImpression = {
  ...OPTIONS_PAR_DEFAUT,
  schema: false,
  listeCircuits: false,
  legende: false,
  plan: false,
  journal: false,
  garde: false,
  materiel: true,
};

describe('aperçu modifiable du PDF du matériel', () => {
  it('le PDF du matériel ne prend que lui, quoi que l’onglet Imprimer ait gardé de coché', () => {
    const o = optionsPdfMateriel(false);
    const cochees = Object.entries({ ...OPTIONS_PAR_DEFAUT, ...o }).filter(([cle, v]) => v === true && PARTIES.includes(cle));
    expect(cochees.map(([cle]) => cle)).toEqual(['materiel']);
    // Toutes les parties sont dites, pas laissées à l'onglet Imprimer.
    expect(PARTIES.filter((cle) => !SOURCE.includes(`    ${cle}: `))).toEqual([]);
  });

  it('remarque tapée : gardée, dans le PDF et le CSV ; retapée comme celle du programme, elle redevient automatique', () => {
    let d = exemple();
    const l = metreDuDossier(d).lignes[0]!;
    d = relu(avec(d, (m) => avecRemarque(m, l, 'Coffret Hager prévu')));
    const l2 = metreDuDossier(d).lignes[0]!;
    expect(remarque(l2)).toBe('Coffret Hager prévu');
    expect(
      construirePages(d, options)
        .map((p) => p.svg)
        .join(''),
    ).toContain('Coffret Hager prévu');
    expect(csvMetre(metreDuDossier(d).lignes)).toContain('Coffret Hager prévu');
    d = avec(d, (m) => avecRemarque(m, l2, remarqueCalculee(l2)));
    expect(d.metre?.remarques ?? {}).toEqual({});
  });

  it('désignation, quantité, unité, retrait : les mêmes changements que la liste', () => {
    let d = exemple();
    const [a, b, c] = metreDuDossier(d).lignes;
    d = avec(d, (m) => avecDesignation(m, a!, 'Coffret à 5 rangées'));
    d = avec(d, (m) => avecQuantite(m, b!, 12));
    d = avec(d, (m) => avecUnite(m, b!, 'boite'));
    d = relu(avec(d, (m) => sansLigne(m, c!)));
    const lignes = metreDuDossier(d).lignes;
    expect(lignes[0]!.designation).toBe('Coffret à 5 rangées');
    expect(lignes.find((l) => l.cle === b!.cle)).toMatchObject({ quantite: 12, unite: 'boite', main: true });
    expect(lignes.some((l) => l.cle === c!.cle)).toBe(false);
  });

  it('« Annuler mes changements » oublie aussi les remarques tapées, garde les lignes ajoutées', () => {
    let d = exemple();
    const [a, b] = metreDuDossier(d).lignes;
    d = avec(d, (m) => avecRemarque(m, a!, 'À revoir'));
    d = avec(d, (m) => avecQuantite(m, b!, 99));
    d = avec(d, (m) => ({ ...m, ajouts: [{ id: 'x', designation: 'Goulotte', quantite: 2, unite: 'm' }] }));
    d = relu(avec(d, sansChangements));
    const lignes = metreDuDossier(d).lignes;
    expect(d.metre?.remarques).toBeUndefined();
    expect(remarque(lignes[0]!)).toBe(remarqueCalculee(lignes[0]!));
    expect(lignes.find((l) => l.cle === b!.cle)?.quantite).toBe(b!.quantite);
    expect(lignes.some((l) => l.designation === 'Goulotte')).toBe(true);
  });

  it('les pages du PDF ont les lignes que l’aperçu montre, page par page', () => {
    const d = exemple();
    const { parPage } = dispositionMateriel(options.format);
    const lignes = metreDuDossier(d).lignes;
    const pages = construirePages(d, options);
    expect(pages.length).toBe(Math.ceil(lignes.length / parPage));
    // Chaque désignation (coupée à la largeur de sa colonne au besoin) est sur la page où l'aperçu la pose.
    pages.forEach((p, i) => {
      for (const l of lignes.slice(i * parPage, (i + 1) * parPage))
        expect(p.svg).toContain(l.designation.slice(0, 12).replace(/&/g, '&amp;'));
    });
  });
});
