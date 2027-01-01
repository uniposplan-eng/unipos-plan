// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Langues et résultats (essai du 9/11/2026) : la langue ne doit rien changer au fond.
// - Chaque exemple des guides et sa version néerlandaise et allemande donnent la même vérification
//   RGIE (mêmes règles, mêmes articles) et la même numérotation ;
// - les remarques de la vérification, dites en néerlandais et en allemand, n'ont plus de valeur
//   {…} non remplacée, ni de « undefined » ou « NaN », et ne restent pas en français ;
// - un dossier traduit s'enregistre et se rouvre à l'identique.

import { readdirSync, readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { reglerLangueEssai } from '../src/langues';
import de from '../src/langues/de.json';
import nl from '../src/langues/nl.json';
import { typeElement } from '../src/modele/elements';
import { lireTexte, versTexte } from '../src/modele/fichier';
import { numeroter } from '../src/modele/numerotation';
import type { DocumentUnipos, Noeud } from '../src/modele/types';
import { verifier } from '../src/verification/regles';

const dossier = new URL('../src/guides/exemples/', import.meta.url);
const exemples = readdirSync(dossier).filter((f) => f.endsWith('.unipos'));
const lire = (chemin: string): DocumentUnipos => {
  const l = lireTexte(readFileSync(new URL(chemin, dossier), 'utf8'));
  if (!l.document) throw new Error(`${chemin} illisible`);
  return l.document;
};
const DICOS = { nl, de } as Record<'nl' | 'de', Record<string, string>>;
/** Toutes les façons d'appeler la vérification (installation neuve, existante de chaque époque). */
const CAS = [
  ['', ''],
  ['existante', 'avant-1981'],
  ['existante', 'ancien-rgie'],
  ['existante', '2020-2023'],
] as const;
const verification = (d: DocumentUnipos) =>
  CAS.map(([n, e]) => verifier(d.schema, n as never, e as never, { schemaTerre: 'TT' }).map((r) => `${r.regle} ${r.article ?? ''}`));
const reperes = (d: DocumentUnipos) => [...numeroter(d.schema).values()].map((r) => JSON.stringify(r));

afterEach(() => reglerLangueEssai('fr'));

describe('la langue ne change rien au fond', () => {
  for (const f of exemples)
    for (const l of ['nl', 'de'] as const) {
      it(`${f} (${l}) : même vérification, même numérotation, aller-retour du fichier`, () => {
        const fr = lire(f);
        const tr = lire(`${l}/${f}`);
        expect(verification(tr)).toEqual(verification(fr));
        expect(reperes(tr)).toEqual(reperes(fr));
        const relu = lireTexte(versTexte(tr)).document;
        expect(relu).toEqual(tr);
      });
    }
});

describe('remarques de la vérification traduites', () => {
  for (const l of ['nl', 'de'] as const)
    it(`${l} : aucune valeur oubliée, rien en français`, () => {
      const enFrancais = new Set<string>();
      for (const f of exemples)
        for (const c of CAS) verifier(lire(f).schema, c[0] as never, c[1] as never).forEach((r) => enFrancais.add(r.message));
      reglerLangueEssai(l, DICOS[l]);
      const fautes: string[] = [];
      for (const f of exemples)
        for (const c of CAS)
          for (const r of verifier(lire(`${l}/${f}`).schema, c[0] as never, c[1] as never)) {
            const textes = [r.message, r.citation ?? ''].join(' ');
            if (/\{[a-z0-9]+\}|undefined|NaN/.test(textes)) fautes.push(`${f} : ${textes}`);
            if (enFrancais.has(r.message) && /[a-zé]{4}/.test(r.message)) fautes.push(`${f} : en français : ${r.message}`);
          }
      expect(fautes).toEqual([]);
    });
});

/** Tirage rejouable (graine fixe). */
function hasard(graine: number) {
  let s = graine >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let x = Math.imul(s ^ (s >>> 15), 1 | s);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

describe('toutes les remarques possibles, dans chaque langue', () => {
  it('exemples abîmés au hasard : chaque remarque traduite, sans valeur oubliée', { timeout: 120000 }, () => {
    const h = hasard(9112026);
    const pris = <T>(t: readonly T[]): T => t[Math.floor(h() * t.length)]!;
    const fautes: string[] = [];
    const regles = new Set<string>();
    for (let essai = 0; essai < 1500; essai++) {
      const doc = lire(pris(exemples));
      const abimer = (n: Noeud) => {
        const t = typeElement(n.type);
        if (t?.champs.length && h() < 0.35) {
          const c = pris(t.champs);
          if (c.type === 'oui-non') n.proprietes[c.cle] = !n.proprietes[c.cle];
          else if (c.type === 'nombre') n.proprietes[c.cle] = c.min + Math.floor(h() * (c.max - c.min + 1));
          else if (c.type === 'choix') n.proprietes[c.cle] = pris(c.choix).valeur;
          else if (c.type === 'valeur') n.proprietes[c.cle] = pris(c.suggestions);
        }
        // Un élément retiré de temps en temps (différentiel, coffret…) : ses suivants remontent.
        // Ou recopié plusieurs fois (trop de prises, trop de circuits derrière un différentiel).
        n.enfants = n.enfants.flatMap((e) => {
          const x = h();
          return x < 0.04 ? e.enfants : x > 0.97 ? Array.from({ length: 2 + Math.floor(h() * 8) }, () => structuredClone(e)) : [e];
        });
        n.enfants.forEach(abimer);
      };
      abimer(doc.schema);
      const [nature, epoque] = pris(CAS);
      const reseau = { schemaTerre: pris(['TT', 'TN-S', 'TN-C', 'IT', '']) };
      const enFrancais = verifier(doc.schema, nature as never, epoque as never, reseau);
      for (const l of ['nl', 'de'] as const) {
        reglerLangueEssai(l, DICOS[l]);
        const r = verifier(doc.schema, nature as never, epoque as never, reseau);
        reglerLangueEssai('fr');
        expect(r.map((x) => x.regle)).toEqual(enFrancais.map((x) => x.regle));
        r.forEach((x, i) => {
          regles.add(x.regle);
          const textes = `${x.message} ${x.citation ?? ''}`;
          if (/\{[a-z0-9]+\}|undefined|NaN|\[object/.test(textes)) fautes.push(`${l} : ${textes}`);
          if (x.message === enFrancais[i]!.message) fautes.push(`${l} : en français : ${x.message}`);
        });
      }
      for (const x of enFrancais) if (/\{[a-z0-9]+\}|undefined|NaN|\[object/.test(x.message)) fautes.push(`fr : ${x.message}`);
    }
    expect([...new Set(fautes)]).toEqual([]);
    // Assez de règles différentes déclenchées pour que l'essai ait un sens.
    expect(regles.size).toBeGreaterThan(10);
    if (process.env.REGLES) console.log([...regles].sort().join(' '));
  });
});
