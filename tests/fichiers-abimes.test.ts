// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Dossiers .unipos abîmés au hasard (essai du 9/11/2026) : 300 copies (1 000 essayées le 9/11) des exemples des guides,
// chacune abîmée d'une façon tirée au hasard (graine fixe) : champ effacé, valeur du mauvais genre,
// identifiant en double, liste énorme, élément inconnu, texte coupé en plein milieu… Chaque fichier
// est soit refusé avec un message, soit ouvert ; ouvert, il se dessine (chaque coffret), se numérote,
// se vérifie, s'imprime, se pose sur le plan et se réenregistre à l'identique, sans plantage ni
// NaN ou « undefined ».

import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { listeCoffrets } from '../src/modele/coffrets';
import { lireTexte, versTexte } from '../src/modele/fichier';
import { numeroter } from '../src/modele/numerotation';
import { construirePages, OPTIONS_PAR_DEFAUT } from '../src/impression/pages';
import { placables } from '../src/plan/symboles-plan';
import { disposer } from '../src/schema/disposition';
import { verifier } from '../src/verification/regles';

const dossier = new URL('../src/guides/exemples/', import.meta.url);
const textes = readdirSync(dossier)
  .filter((f) => f.endsWith('.unipos'))
  .map((f) => readFileSync(new URL(f, dossier), 'utf8'));

function hasard(graine: number) {
  let s = graine >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let x = Math.imul(s ^ (s >>> 15), 1 | s);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}
const BIZARRES: unknown[] = [null, '', 'abc', -1, 0, 1e12, NaN, true, [], {}, [1, 2], 'x'.repeat(5000), { id: 'x' }];

/** Toutes les places d'un objet JSON : [parent, clé]. */
function places(o: unknown, sortie: [Record<string, unknown> | unknown[], string | number][] = []) {
  if (Array.isArray(o)) o.forEach((v, i) => (sortie.push([o, i]), places(v, sortie)));
  else if (o && typeof o === 'object')
    for (const [k, v] of Object.entries(o)) (sortie.push([o as Record<string, unknown>, k]), places(v, sortie));
  return sortie;
}

describe('dossiers abîmés au hasard', () => {
  it('fichiers abîmés : refusés proprement ou ouverts sans plantage', { timeout: 300000 }, () => {
    const h = hasard(91126);
    const pris = <T>(t: readonly T[]): T => t[Math.floor(h() * t.length)]!;
    const fautes: string[] = [];
    let refuses = 0;
    const abimes: string[] = [];
    // 300 à chaque vérification ; ABIMES=5000 npx vitest run tests/fichiers-abimes.test.ts pour plus.
    const nombre = Number(process.env.ABIMES ?? 300);
    for (let k = 0; k < nombre; k++) {
      const source = pris(textes);
      let texte: string;
      const genre = Math.floor(h() * 7);
      if (genre === 0)
        texte = source.slice(0, Math.floor(h() * source.length)); // coupé en plein milieu
      else {
        const o = JSON.parse(source) as unknown;
        const toutes = places(o);
        abimes.length = 0;
        for (let n = 1 + Math.floor(h() * 4); n > 0; n--) {
          const [p, c] = pris(toutes);
          abimes.push(String(c));
          const parent = p as Record<string | number, unknown>;
          if (genre === 1)
            delete parent[c]; // champ effacé
          else if (genre === 2)
            parent[c] = pris(BIZARRES); // mauvais genre
          else if (genre === 3 && Array.isArray(p) && p.length)
            p.push(structuredClone(p[0])); // double (même identifiant)
          else if (genre === 4 && Array.isArray(p) && p.length)
            for (let i = 0; i < 300; i++) p.push(structuredClone(p[0])); // liste énorme
          else if (genre === 5 && c === 'type')
            parent[c] = pris(['inconnu', 'tableau', 'origine', 'jeu-de-barres', '']); // élément changé
          else if (genre === 6 && c === 'enfants')
            parent[c] = [{ type: 'origine', enfants: [] }, 5, 'x']; // enfants bizarres
          else parent[c] = pris(BIZARRES);
        }
        texte = JSON.stringify(o);
        // Listes recopiées les unes dans les autres : dossier géant, essayé à part (npm run essai:gros-dossier).
        if (texte.length > 3 * source.length + 200000) continue;
      }
      let doc;
      try {
        doc = lireTexte(texte).document;
      } catch (e) {
        refuses++;
        if (!(e instanceof Error) || !e.message) fautes.push(`${k} : refusé sans message`);
        continue;
      }
      try {
        const reperes = numeroter(doc.schema);
        for (const c of listeCoffrets(doc.schema)) {
          const d = disposer(doc.schema, { nomsCircuits: true, coffret: c.id });
          if (/NaN|undefined/.test(JSON.stringify(d.boite))) fautes.push(`${k} : boîte du dessin fausse`);
        }
        verifier(doc.schema, '', '', { schemaTerre: doc.infos?.reseau?.schemaTerre });
        placables(doc.schema, doc.plan.libres, reperes);
        for (const p of construirePages(doc, { ...OPTIONS_PAR_DEFAUT, garde: true, journal: true }))
          if (/NaN|undefined|\[object/.test(p.svg))
            fautes.push(`${k} [${abimes.join(' ')}] : page ${p.genre} : ${p.svg.match(/.{30}(NaN|undefined|\[object).{20}/)?.[0]}`);
        const t1 = versTexte(doc);
        if (versTexte(lireTexte(t1).document) !== t1) fautes.push(`${k} : change à chaque enregistrement`);
      } catch (e) {
        fautes.push(`${k} (genre ${genre}) : ${String(e).split('\n')[0]}`);
      }
    }
    expect([...new Set(fautes)].slice(0, 20)).toEqual([]);
    expect(refuses).toBeGreaterThan(nombre / 20);
  });
});
