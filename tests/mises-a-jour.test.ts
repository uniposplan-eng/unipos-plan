// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Mises à jour automatiques (24/11/2026) : comparaison des versions et lecture de la dernière
// publication de GitHub pour Android.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { lirePublication, plusRecente } from '../src/config/mises-a-jour';

describe('mises à jour', () => {
  it('compare les versions chiffre par chiffre', () => {
    expect(plusRecente('1.0.1', '1.0.0')).toBe(true);
    expect(plusRecente('v1.0.10', '1.0.9')).toBe(true);
    expect(plusRecente('1.1.0', '1.0.99')).toBe(true);
    expect(plusRecente('2.0.0', '1.9.9')).toBe(true);
    expect(plusRecente('1.0.0', '1.0.0')).toBe(false);
    expect(plusRecente('1.0.0', '1.0.1')).toBe(false);
    expect(plusRecente('1.0', '1.0.0')).toBe(false);
    expect(plusRecente('', '1.0.0')).toBe(false);
    expect(plusRecente('1.0.1-essai', '1.0.0')).toBe(false);
  });

  const publication = (tag: string, assets: { name: string; browser_download_url: string }[]) => ({
    tag_name: tag,
    body: 'Notes',
    assets,
  });
  const apk = (nom: string, adresse = `https://github.com/uniposplan-eng/unipos-plan/releases/download/v1.0.2/${nom}`) => ({
    name: nom,
    browser_download_url: adresse,
  });

  it('Android : propose seulement une version plus récente avec son fichier .apk', () => {
    const m = lirePublication(publication('v1.0.2', [apk('UniPos-Plan-1.0.2-setup.exe'), apk('UniPos-Plan-1.0.2.apk')]), '1.0.1');
    expect(m).toEqual({
      version: '1.0.2',
      notes: 'Notes',
      source: 'android',
      adresse: 'https://github.com/uniposplan-eng/unipos-plan/releases/download/v1.0.2/UniPos-Plan-1.0.2.apk',
    });
    expect(lirePublication(publication('v1.0.1', [apk('UniPos-Plan-1.0.1.apk')]), '1.0.1')).toBeNull();
    expect(lirePublication(publication('v1.0.2', [apk('UniPos-Plan-1.0.2-setup.exe')]), '1.0.1')).toBeNull();
    // Version pour émulateur : jamais proposée à un vrai appareil.
    expect(lirePublication(publication('v1.0.2', [apk('UniPos-Plan-1.0.2-emulateur.apk')]), '1.0.1')).toBeNull();
    // Adresse hors de GitHub : refusée.
    expect(lirePublication(publication('v1.0.2', [apk('x.apk', 'https://exemple.be/x.apk')]), '1.0.1')).toBeNull();
    expect(lirePublication({}, '1.0.1')).toBeNull();
  });

  // Essai sur la tablette du 6/12/2026 : la règle de sécurité de la page (CSP) refusait la question à
  // GitHub, Android n'aurait jamais vu une nouvelle version publiée.
  it('la règle de sécurité de la page laisse Android demander la dernière version à GitHub', () => {
    const conf = JSON.parse(fs.readFileSync(path.resolve(__dirname, '..', 'src-tauri', 'tauri.conf.json'), 'utf8'));
    const connect = String(conf.app.security.csp)
      .split(';')
      .map((x) => x.trim())
      .find((x) => x.startsWith('connect-src'));
    expect(connect?.split(' ')).toContain('https://api.github.com');
  });
});
