// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Les conditions d'utilisation (src/config/conditions.ts) sont écrites aussi dans
// CONDITIONS.md et dans src-tauri/licence-installateur.txt (page « J'accepte » de
// l'installateur), en français, néerlandais et allemand. Ce test vérifie que ces deux
// fichiers sont à jour ; pour les refaire : ECRIRE_CONDITIONS=1 npx vitest run tests/conditions.test.ts
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { CONDITIONS } from '../src/config/conditions';
import { NOM_PRODUIT, VERSION_RGIE } from '../src/config/produit';
import { empreinteTexte, type Langue } from '../src/langues';

const dico = (l: string): Record<string, string> =>
  JSON.parse(fs.readFileSync(path.resolve(__dirname, '..', 'src', 'langues', `${l}.json`), 'utf8'));
const DICOS: Record<string, Record<string, string>> = { nl: dico('nl'), de: dico('de') };
const traduireDans = (fr: string, l: Langue) => (l === 'fr' ? fr : (DICOS[l][empreinteTexte(fr)] ?? fr));

const racine = path.resolve(__dirname, '..');
const LANGUES: Langue[] = ['fr', 'nl', 'de'];
const tr = (fr: string, l: Langue) => traduireDans(fr, l).replace('{date}', VERSION_RGIE);

function texte(markdown: boolean): string {
  const lignes: string[] = [];
  for (const l of LANGUES) {
    const titre = `${NOM_PRODUIT} : ${tr('Conditions d’utilisation', l)}`;
    lignes.push(markdown ? `## ${titre}` : titre.toUpperCase(), '');
    for (const c of CONDITIONS)
      lignes.push(markdown ? `**${tr(c.titre, l)}** ${tr(c.texte, l)}` : `${tr(c.titre, l)} ${tr(c.texte, l)}`, '');
  }
  return lignes.join('\n');
}

const fichierMd = path.join(racine, 'CONDITIONS.md');
const fichierInstallateur = path.join(racine, 'src-tauri', 'licence-installateur.txt');

function attendus() {
  const licence = fs.readFileSync(path.join(racine, 'LICENSE'), 'utf8').replace(/\r\n/g, '\n');
  const md =
    `# ${NOM_PRODUIT} : conditions d’utilisation\n\n` +
    'Licence : GNU AGPL version 3 ou ultérieure (fichier `LICENSE`). Licences des bibliothèques intégrées : `public/licences-tiers.txt`.\n\n' +
    texte(true);
  // Marque d'ordre des octets (BOM) : l'installateur lit alors le texte en UTF-8 (accents).
  const installateur =
    '﻿' + texte(false) + '='.repeat(72) + '\nGNU AFFERO GENERAL PUBLIC LICENSE (texte officiel, en anglais)\n\n' + licence;
  return { md, installateur: installateur.replace(/\n/g, '\r\n') };
}

describe('Conditions d’utilisation', () => {
  it('chaque condition est traduite en néerlandais et en allemand', () => {
    for (const c of CONDITIONS)
      for (const l of ['nl', 'de'] as const) {
        expect(traduireDans(c.titre, l)).not.toBe(c.titre);
        expect(traduireDans(c.texte, l)).not.toBe(c.texte);
      }
  });

  it('CONDITIONS.md et la page de l’installateur sont à jour', () => {
    const { md, installateur } = attendus();
    if (process.env.ECRIRE_CONDITIONS) {
      fs.writeFileSync(fichierMd, md);
      fs.writeFileSync(fichierInstallateur, installateur);
    }
    expect(fs.readFileSync(fichierMd, 'utf8')).toBe(md);
    expect(fs.readFileSync(fichierInstallateur, 'utf8')).toBe(installateur);
  });

  it('l’installateur montre ces conditions', () => {
    const conf = JSON.parse(fs.readFileSync(path.join(racine, 'src-tauri', 'tauri.conf.json'), 'utf8'));
    expect(conf.bundle.licenseFile).toBe('licence-installateur.txt');
  });
});
