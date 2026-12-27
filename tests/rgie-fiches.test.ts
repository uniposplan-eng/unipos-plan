// @vitest-environment node
// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Réponses préparées de « Poser une question au RGIE » (outils/rgie-fiches.mjs) : chacune est prouvée par le texte
// officiel cité, mot pour mot, dans les trois langues. Un nouveau RGIE qui change une phrase citée, ou qui ajoute
// une règle là où une réponse dit « le Livre 1 ne fixe pas… », fait échouer ce test : relire la réponse, puis
// node outils/rgie-fiches-lier.mjs et node outils/rgie-ia.mjs.

import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parleFilEtAmperes, reponseCalibre, TABLEAU_4_11 } from '../src/rgie/calibre';
import type { FichesRgie } from '../src/rgie/ia';
import type { IndexRgie } from '../src/rgie/livre';
import { paragraphesRgie } from '../src/rgie/paragraphes';

const LANGUES = ['fr', 'nl', 'de'] as const;
const json = <T>(f: string): T => JSON.parse(fs.readFileSync(f, 'utf8')) as T;
const livre = (l: string) => json<IndexRgie>(`public/rgie/livre1-${l}.json`);
const fichesDe = (l: string) => json<FichesRgie>(`public/rgie/fiches-${l}.json`);
const nombres = (s: string): string[] => [...new Set(s.replace(/(\d)[  ](?=\d{3}\b)/g, '$1').match(/\d+(?:[.,]\d+)?/g) ?? [])].sort();

describe('réponses préparées du RGIE', () => {
  it.each(LANGUES)('%s : chaque paragraphe cité est mot pour mot dans le texte officiel', (l) => {
    const ix = livre(l);
    const f = fichesDe(l);
    expect(f.version).toBe(ix.version);
    const connus = new Set(paragraphesRgie(ix).map((p) => `${ix.titres[p.titre]?.n} ${p.texte}`));
    for (const x of f.fiches)
      for (const c of x.c) {
        expect(c.p).toBeGreaterThan(0);
        if (c.tableau) expect(c.t).toEqual([]);
        else expect(c.t.length, x.id).toBeGreaterThan(0);
        // Une seule phrase est coupée en deux par un tableau du PDF français (prises sans terre, 8.2.1).
        for (const tx of c.t)
          if (!(l === 'fr' && x.id === 'ancien-prise-sans-terre')) expect(connus.has(`${c.n} ${tx}`), `${x.id} ${c.n} ${tx}`).toBe(true);
      }
  });

  it('les trois langues disent la même chose : mêmes réponses, mêmes nombres, mêmes articles', () => {
    const [fr, nl, de] = LANGUES.map((l) => fichesDe(l).fiches) as [FichesRgie['fiches'], FichesRgie['fiches'], FichesRgie['fiches']];
    fr.forEach((x, i) => {
      for (const y of [nl[i]!, de[i]!]) {
        expect(y.id).toBe(x.id);
        expect(nombres(y.r), x.id).toEqual(nombres(x.r));
        expect(y.c.map((c) => c.n)).toEqual(x.c.map((c) => c.n));
      }
      expect(x.q.length).toBeGreaterThan(1);
    });
    expect(new Set(fr.map((x) => x.id)).size).toBe(fr.length);
  });

  it.each(LANGUES)('%s : le tableau 4.11 du programme est celui du texte officiel', (l) => {
    const ix = livre(l);
    const p = paragraphesRgie(ix)
      .filter((x) => ix.titres[x.titre]?.n === '4.4.1.4')
      .map((x) => x.texte);
    const lus = p.flatMap((x) => {
      const m = x.match(/^(\d+(?:,\d+)?) (\d+) ?A? (\d+) ?A?$/);
      return m ? [m.slice(1).map((n) => Number(n.replace(',', '.')))] : [];
    });
    expect(lus).toEqual(TABLEAU_4_11);
  });

  it('section et disjoncteur : calculés avec le tableau, dans les deux sens', () => {
    expect(reponseCalibre('fr', 'Quelle est la section que l’on doit mettre pour un disjoncteur 32 ampères?')).toEqual([
      'Pour un disjoncteur de 32 A, il faut des conducteurs d’au moins 6 mm².',
    ]);
    expect(reponseCalibre('fr', 'disjoncteur 16 ou 20A')).toHaveLength(2);
    expect(reponseCalibre('fr', 'section pour 16 A')[0]).toMatch(/1,5 mm².*prise.*2,5 mm²/);
    expect(reponseCalibre('fr', 'quel disjoncteur pour du 2,5 carré')[0]).toMatch(/2,5 mm².*20 A.*16 A/);
    expect(reponseCalibre('nl', 'welke automaat voor 6 mm²')[0]).toMatch(/40 A.*32 A/);
    expect(reponseCalibre('de', 'welcher Querschnitt für 63 A')[0]).toMatch(/10 mm².*16 mm²/);
    expect(reponseCalibre('fr', 'section pour 200 A')[0]).toMatch(/125 A/);
    expect(reponseCalibre('fr', 'quelle section')).toEqual([]);
    expect(reponseCalibre('fr', 'différentiel 30 mA')).toEqual([]);
    for (const q of ['câble pour un différentiel de 40 ampères', 'welke draad voor 25A', 'welche Leitung für 32 Ampere'])
      expect(parleFilEtAmperes(q), q).toBe(true);
    for (const q of ['combien de prises sur 20 A', 'fils derrière un 30 mA', 'profil de 16 a', 'section du fil de terre'])
      expect(parleFilEtAmperes(q), q).toBe(false);
  });

  it('« le Livre 1 ne fixe pas » : toujours vrai dans tout le texte français', () => {
    const ix = livre('fr');
    const textes = ix.textes.map((x) => x.replace(/\s+/g, ' '));
    const pages = (re: RegExp, de = 1, a = textes.length) => textes.flatMap((x, i) => (i + 1 >= de && i < a && re.test(x) ? [i + 1] : []));
    const article = (p: number) => ix.titres.filter((x) => x.p <= p).pop()?.n ?? '';
    // Hauteur des prises et interrupteurs : seulement l'interrupteur pompier (5.3.4.2) et les piscines (7.2).
    const hauteur =
      /(?:hauteur|au-dessus du (?:sol|plancher)|plinthe)[^.;]{0,160}(?:socle|prise de courant|interrupteur)|(?:socle|prise de courant|interrupteur)[^.;]{0,160}(?:hauteur|au-dessus du (?:sol|plancher)|plinthe|du sol)/i;
    expect(pages(hauteur).filter((p) => !/^(5\.3\.4\.2|7\.2)/.test(article(p)))).toEqual([]);
    // Distance entre une prise et l'évier ou la plaque d'une cuisine.
    expect(pages(/(?:évier|cuisine|cuisson)[^.;]{0,120}(?:distance|\d ?c?m\b)/i)).toEqual([]);
    // Section du câble entre le compteur et le tableau.
    expect(pages(/(?:compteur|comptage)[^.;]{0,120}(?:section|mm²)|(?:section|mm²)[^.;]{0,120}compteur/i)).toEqual([]);
    // Nombre maximum de points lumineux.
    expect(pages(/(?:maximum|au plus|limité)[^.;]{0,60}points? lumineux|points? lumineux[^.;]{0,60}(?:maximum|au plus|limité)/i)).toEqual(
      [],
    );
    // Pourcentage de chute de tension.
    expect(pages(/chutes? de tension[^.;]{0,120}(?:%|pour ?cent)/i)).toEqual([]);
    // Couleur imposée à la phase.
    expect(
      pages(/\b(?:brun|noir|gris|rouge)e?s?\b[^.;]{0,80}(?:phase|conducteur)|(?:phase|conducteur)[^.;]{0,80}\b(?:brun|noir|gris|rouge)/i),
    ).toEqual([]);
    // Remplissage des tubes.
    expect(pages(/taux de remplissage|nombre de conducteurs (?:par|dans)|section intérieure/i)).toEqual([]);
    // Parafoudre obligatoire.
    expect(pages(/(?:parafoudre|protection contre les surtensions)[^.;]{0,80}(?:obligatoire|exigé)/i)).toEqual([]);
    // Isolement des anciennes installations (partie 8) : aucune valeur ni renvoi à 6.4.5.1.
    const de = ix.titres.find((x) => x.n.startsWith('8'))!.p;
    const a = ix.titres.find((x) => x.n.startsWith('9'))!.p - 1;
    expect(pages(/résistance d[’']isolement|m[eé]gohm|kΩ|6\.4\.5/i, de, a)).toEqual([]);
  });
});
