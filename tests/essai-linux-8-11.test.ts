// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Corrections après l'essai sous Linux du 8/11/2026 : coordonnées absurdes du plan, fichiers en
// Windows-1252, messages d'erreur en clair, circuits tout faits rangés en dossiers.

import { describe, expect, it } from 'vitest';
import { nouveauDocument } from '../src/modele/document';
import { lireTexte, versTexte } from '../src/modele/fichier';
import { decoderTexte } from '../src/editeur/fichiers';
import { texteErreur } from '../src/editeur/commandes-fichier';
import { CATEGORIES } from '../src/editeur/bibliotheque';

describe('coordonnées absurdes du plan', () => {
  it('un mur à x = 1e308 est ignoré, avec un avertissement', () => {
    const doc = nouveauDocument();
    const o = JSON.parse(versTexte(doc));
    o.plan.pages[0].elements = [
      { id: 'a', type: 'mur', p1: { x: 1e308, y: 0 }, p2: { x: 1000, y: 0 }, epaisseur: 100 },
      { id: 'b', type: 'mur', p1: { x: 0, y: 0 }, p2: { x: 1000, y: 0 }, epaisseur: 1e308 },
    ];
    const lu = lireTexte(JSON.stringify(o));
    const elements = lu.document.plan.pages[0]!.elements;
    expect(elements.map((e) => e.id)).toEqual(['b']);
    expect(elements[0]).toMatchObject({ epaisseur: 100 });
    expect(lu.avertissements.join(' ')).toMatch(/abîmé/);
  });
});

describe('lecture des fichiers', () => {
  it('UTF-8 gardé, Windows-1252 relu, marque BOM retirée', () => {
    expect(decoderTexte(new TextEncoder().encode('﻿Câble é'))).toBe('Câble é');
    expect(decoderTexte(new Uint8Array([0x43, 0xe2, 0x62, 0x6c, 0x65, 0x20, 0x80]))).toBe('Câble €');
  });
  it('erreurs de Tauri (simples chaînes) dites en clair, jamais « undefined »', () => {
    expect(texteErreur('failed to open file at path: /x/a.unipos with error: No such file or directory (os error 2)')).toMatch(
      /introuvable/,
    );
    expect(texteErreur('Permission denied (os error 13)')).toMatch(/accès refusé/);
    // Android : refus d'écrire dans un fichier dont il n'a donné que la lecture (relecture du 9/11/2026).
    expect(texteErreur('java.lang.SecurityException: Permission Denial: writing com.android.providers.downloads uri content://x')).toMatch(
      /accès refusé/,
    );
    // Messages de Windows en français (9/11/2026 : un caractère invisible à la place de « \b »
    // empêchait de reconnaître les numéros d'erreur ; « disque plein » restait en texte brut).
    expect(texteErreur('Il n’y a pas assez d’espace sur le disque. (os error 112)')).toMatch(/disque est plein/);
    expect(texteErreur('Accès refusé. (os error 5)')).toMatch(/accès refusé/);
    expect(texteErreur('Le fichier spécifié est introuvable. (os error 2)')).toMatch(/introuvable/);
    expect(texteErreur('La syntaxe du nom de fichier, de répertoire ou de volume est incorrecte. (os error 123)')).toMatch(
      /nom de fichier trop long/,
    );
    expect(texteErreur('Le nom de fichier ou l’extension est trop long. (os error 206)')).toMatch(/nom de fichier trop long/);
    expect(texteErreur('forbidden path: C:\\Windows\\x.unipos')).toMatch(/accès refusé/);
    // « os error 20 » ou « 213 » ne sont pas « os error 2 » ni « 21 ».
    expect(texteErreur('Erreur inconnue (os error 213)')).toBe('Erreur inconnue (os error 213)');
    expect(texteErreur(new Error('autre'))).toBe('autre');
    expect(texteErreur(undefined)).toBe('undefined');
  });
});

describe('bibliothèque', () => {
  it('tout ce qui pose plusieurs symboles d’un coup est dans un dossier', () => {
    const dehors = CATEGORIES.flatMap((c) =>
      c.groupes
        .filter((g) => !g.dossier)
        .flatMap((g) => g.elements.filter((x) => (x.modele.enfants?.length ?? 0) > 0 || (x.freres?.length ?? 0) > 0))
        .map((x) => `${c.nom} › ${x.nom}`),
    );
    // Seule exception : la barrette de terre, toujours posée avec sa prise de terre.
    expect(dehors).toEqual(['Compteur, coffrets et terre › Barrette de terre et terre']);
  });
});
