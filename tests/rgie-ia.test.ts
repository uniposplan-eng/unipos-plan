// @vitest-environment node
// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// « Poser une question » au RGIE : découpage du texte, index à jour avec le texte et les réponses, numéro
// d'article tapé, et de vraies questions avec le vrai petit modèle (public/ia). La mesure complète, avec les deux
// modèles : node outils/rgie-ia-mesure.mjs grand|petit.

import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import * as ort from 'onnxruntime-web';
import { Tokenizer } from '@huggingface/tokenizers';
import {
  articleTape,
  creerEncodeur,
  ecrireIndexIa,
  empreinteTextes,
  lireIndexIa,
  MODELES_IA,
  preparerSavoir,
  repondre,
  textesIa,
  type FichesRgie,
  type IndexIa,
} from '../src/rgie/ia';
import { paragraphesRgie } from '../src/rgie/paragraphes';
import type { IndexRgie } from '../src/rgie/livre';

const LANGUES = ['fr', 'nl', 'de'] as const;
const json = <T>(f: string): T => JSON.parse(fs.readFileSync(f, 'utf8')) as T;
const livre = (l: string) => json<IndexRgie>(`public/rgie/livre1-${l}.json`);
const fiches = (l: string) => json<FichesRgie>(`public/rgie/fiches-${l}.json`).fiches;
const indexIa = (nom: string, l: string): IndexIa => {
  const b = fs.readFileSync(`public/rgie/${nom === 'grand' ? 'ia-grand' : 'ia'}-${l}.bin`);
  return lireIndexIa(b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer);
};

describe('IA du RGIE', () => {
  it.each(LANGUES)('le découpage %s couvre le Livre 1, sans signe perdu ; chaque bloc renvoie à un endroit réel', (l) => {
    const ix = livre(l);
    const { blocs } = textesIa(ix, [], MODELES_IA.petit);
    const titres = new Set(blocs.map((b) => b.titre));
    expect(titres.size).toBeGreaterThan(ix.titres.length * 0.6);
    for (const b of blocs) {
      expect(b.lignes.join(' ').length).toBeLessThan(1800);
      expect(b.debut).toBeLessThanOrEqual((ix.textes[b.page - 1] ?? '').length);
    }
    const perdus = paragraphesRgie(ix).filter((p) => /[\uE000-\uF8FF\uFFFD]/.test(p.texte));
    expect(perdus.map((p) => p.texte.slice(0, 80))).toEqual([]);
  });

  it.each(LANGUES.flatMap((l) => (['petit', 'grand'] as const).map((m) => [m, l] as const)))(
    'index %s %s à jour avec le texte et les réponses (sinon : node outils/rgie-ia.mjs)',
    (m, l) => {
      const { textes } = textesIa(livre(l), fiches(l), MODELES_IA[m]);
      const ia = indexIa(m, l);
      expect(ia).toMatchObject({ modele: MODELES_IA[m].nom, nombre: textes.length, empreinte: empreinteTextes(textes) });
      expect(ia.valeurs.length).toBe(textes.length * MODELES_IA[m].dimension);
    },
  );

  it('l’index réduit à un octet par nombre retrouve le même texte', () => {
    const ix = livre('fr');
    const m = MODELES_IA.petit;
    let graine = 7;
    const hasard = () => ((graine = (graine * 16807) % 2147483647) / 2147483647) * 2 - 1;
    const { blocs, textes } = textesIa(ix, [], m);
    const vecteurs = textes.map(() => {
      const v = Float32Array.from({ length: m.dimension }, hasard);
      const n = Math.hypot(...v);
      return v.map((x) => x / n);
    });
    const octets = ecrireIndexIa(ix, m, textes, vecteurs);
    const s = preparerSavoir(ix, [], m, lireIndexIa(octets.buffer as ArrayBuffer));
    expect(repondre(s, '', vecteurs[42]!).passages[0]!.titre).toBe(ix.titres[blocs[42]!.titre]);
    // Un index d'un autre texte est refusé.
    expect(() => preparerSavoir({ ...ix, textes: ix.textes.slice(1) }, [], m, lireIndexIa(octets.buffer as ArrayBuffer))).toThrow();
  }, 30000);

  it('un numéro d’article tapé va droit à l’article', () => {
    const ix = livre('fr');
    expect(articleTape(ix, '4.2.3.3')?.n).toBe('4.2.3.3');
    expect(articleTape(ix, 'article 5.3.5.2 b')?.n).toBe('5.3.5.2.b');
    expect(articleTape(ix, '30 mA')).toBeUndefined();
    expect(articleTape(ix, 'Combien de prises ?')).toBeUndefined();
  });

  it('le programme peut faire tourner l’IA, sans rien demander à Internet', () => {
    const csp = json<{ app: { security: { csp: string } } }>('src-tauri/tauri.conf.json').app.security.csp;
    expect(csp).toMatch(/script-src 'self' 'wasm-unsafe-eval';/);
    expect(csp).not.toMatch(/huggingface|jsdelivr|unpkg/);
  });

  it('vraies questions, vrai petit modèle : la bonne réponse est donnée ou proposée, en FR, NL et DE', async () => {
    ort.env.wasm.numThreads = 1;
    const dossier = path.join('public', 'ia');
    const liste = json<{ morceaux: string[] }>(path.join(dossier, 'modele.json'));
    const modele = Buffer.concat(liste.morceaux.map((m) => fs.readFileSync(path.join(dossier, m))));
    const lire = (f: string) => json<object>(path.join(dossier, f));
    const session = await ort.InferenceSession.create(modele);
    const e = creerEncodeur(session, new Tokenizer(lire('tokenizer.json'), lire('tokenizer_config.json')), ort.Tensor, 128);
    // Les sept premières : les exemples de l'auteur (22/12/2026), tels qu'il les a dictés.
    const questions: [(typeof LANGUES)[number], string, string][] = [
      ['fr', 'Pour une installation d’une nouvelle terre avec des piquets de terre, quelle est la section à utiliser?', 'terre-section'],
      ['fr', 'Pour un circuit de disjoncteur 16 ou 20 ampères, combien de poids de prise maximum je peux mettre?', 'prises-max'],
      ['fr', 'Et combien de poids je peux mettre maximum pour un circuit mixte, prise et éclairage?', 'mixte'],
      [
        'fr',
        'Quelle est la tolérance de défaut d’isolement sur un circuit ou pour une habitation datant d’après ou d’avant 1981?',
        'isolement',
      ],
      ['fr', 'Quelle est la résistance de la dispersion de la Terre pour qu’elle passe au niveau réception?', 'terre-valeur'],
      ['fr', 'Quelle est la section que l’on doit mettre pour un disjoncteur 32 ampères?', 'calibre'],
      ['fr', 'Quel est le volume d’un appareil électrique doit être par rapport à une douche?', 'volumes-douche'],
      ['nl', 'mag ik mijn elektrische auto aan een gewoon stopcontact laden', 'recharge-circuit'],
      ['de', 'wie tief muss das Kabel zur Gartenlaube', 'cable-enterre'],
    ];
    const m = MODELES_IA.petit;
    const savoirs = Object.fromEntries(LANGUES.map((l) => [l, preparerSavoir(livre(l), fiches(l), m, indexIa('petit', l))]));
    for (const [l, q, attendue] of questions) {
      const r = repondre(savoirs[l]!, q, await e.vecteur(m.question + q));
      expect(
        r.fiches.map((x) => x.fiche.id),
        q,
      ).toContain(attendue);
    }
    // Hors sujet : jamais une phrase donnée comme réponse.
    for (const q of ['quelle température pour cuire un poulet', 'combien coûte un tableau électrique'])
      expect(repondre(savoirs.fr!, q, await e.vecteur(m.question + q)).genre, q).not.toBe('sure');
  }, 60000);
});
