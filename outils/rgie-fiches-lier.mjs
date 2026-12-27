// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Relie les réponses préparées (outils/rgie-fiches.mjs) au texte officiel de chaque langue et écrit
// public/rgie/fiches-xx.json : question(s), réponse, paragraphes officiels (texte, article, page).
//
//   node outils/rgie-fiches-lier.mjs            tout fabriquer (s'arrête si un contrôle échoue)
//   node outils/rgie-fiches-lier.mjs --voir     montrer aussi les paragraphes retrouvés en nl et de
//
// Les trois textes ont les mêmes articles dans le même ordre : le paragraphe néerlandais ou allemand est
// celui du même article qui a la même place et les mêmes nombres. Contrôles : chaque paragraphe cité existe,
// chaque nombre d'une réponse est écrit dans les paragraphes cités (sauf ceux de « ok », expliqués).
import { readFileSync, writeFileSync } from 'node:fs';
import { FICHES } from './rgie-fiches.mjs';
import { paragraphesRgie } from '../src/rgie/paragraphes.ts';

const voir = process.argv.includes('--voir');
const erreurs = [];
const LANGUES = ['fr', 'nl', 'de'];
// Nombres écrits en lettres dans l'un des trois textes.
const CHIFFRES = Object.fromEntries(
  Object.entries({
    1: 'un une een één ein eine einen einem einer',
    2: 'deux twee zwei',
    5: 'cinq vijf fünf vijfmaal fünffache',
    8: 'huit acht achtmaal achtfache',
    10: 'dix tien zehn tienmaal zehnfache',
    16: 'seize zestien sechzehn',
    18: 'achttien achtzehn',
    25: 'vijfentwintig fünfundzwanzig',
    1000: 'duizend tausend tausendfache duizendmaal',
  }).flatMap(([n, mots]) => mots.split(' ').map((m) => [m, Number(n)])),
);
/** Nombres d'un texte, écrits en chiffres (« 2,5 » et « 2.5 » pareils) ou en lettres. */
function nombres(s) {
  const r = new Set();
  // « 500 000 » : le nombre entier et ses morceaux (dans un tableau, « 75 120 » est deux nombres).
  for (const x of [s, s.replace(/(\d)[  ](?=\d{3}\b)/g, '$1')])
    for (const m of x.matchAll(/\d+(?:[.,]\d+)?/g)) r.add(Number(m[0].replace(',', '.')));
  // Haute et très haute sensibilité : au plus 30 et 10 mA (section 2.6.4).
  if (/sensibilité|gevoeligheid|Empfindlichkeit/.test(s)) r.add(30).add(10);
  for (const m of s.toLowerCase().matchAll(/\p{L}+/gu)) if (CHIFFRES[m[0]]) r.add(CHIFFRES[m[0]]);
  return r;
}
const parArticle = {};
for (const l of LANGUES) {
  const ix = JSON.parse(readFileSync(new URL(`../public/rgie/livre1-${l}.json`, import.meta.url), 'utf8'));
  const m = new Map();
  for (const p of paragraphesRgie(ix)) {
    if (p.titre < 0) continue;
    const n = ix.titres[p.titre].n;
    m.set(n, [...(m.get(n) ?? []), { ...p, n }]);
  }
  parArticle[l] = { ix, m };
}

/** Ressemblance de deux paragraphes de langues différentes : nombres, renvois, longueur, début, place. */
function ressemblance(a, b, i, j, na, nb) {
  const x = nombres(a.texte);
  const y = nombres(b.texte);
  const communs = [...x].filter((v) => y.has(v)).length;
  const s = x.size + y.size ? (2 * communs) / (x.size + y.size) : 1;
  const longueur = Math.min(a.texte.length, b.texte.length) / Math.max(a.texte.length, b.texte.length);
  const puce = /^[−–•-]/.test(a.texte) === /^[−–•-]/.test(b.texte) && /^\d+[.)]/.test(a.texte) === /^\d+[.)]/.test(b.texte) ? 0.2 : 0;
  const deux = a.texte.endsWith(':') === b.texte.endsWith(':') ? 0.1 : 0;
  return s + 0.6 * longueur + puce + deux - 0.5 * Math.abs(i / Math.max(1, na) - j / Math.max(1, nb));
}
/** Alignement de tout l'article, dans l'ordre (programmation dynamique) : rang fr -> rang(s) de l'autre langue. */
const alignements = new Map();
function aligner(l, n) {
  const cle = `${l} ${n}`;
  if (alignements.has(cle)) return alignements.get(cle);
  const A = parArticle.fr.m.get(n) ?? [];
  const B = parArticle[l].m.get(n) ?? [];
  let r;
  if (A.length === B.length) r = A.map((_, i) => [i]);
  else {
    const T = Array.from({ length: A.length + 1 }, () => new Float64Array(B.length + 1));
    const C = Array.from({ length: A.length + 1 }, () => new Uint8Array(B.length + 1));
    for (let i = 0; i <= A.length; i++)
      for (let j = 0; j <= B.length; j++) {
        if (!i && !j) continue;
        let mieux = -Infinity;
        let choix = 0;
        if (i && j) {
          const s = T[i - 1][j - 1] + ressemblance(A[i - 1], B[j - 1], i, j, A.length, B.length);
          if (s > mieux) [mieux, choix] = [s, 1];
        }
        if (i && T[i - 1][j] > mieux) [mieux, choix] = [T[i - 1][j], 2];
        if (j && T[i][j - 1] > mieux) [mieux, choix] = [T[i][j - 1], 3];
        T[i][j] = mieux;
        C[i][j] = choix;
      }
    r = A.map(() => []);
    let i = A.length;
    let j = B.length;
    while (i || j) {
      if (C[i][j] === 1) r[--i].push(--j);
      else if (C[i][j] === 2) i--;
      else j--;
    }
  }
  alignements.set(cle, r);
  return r;
}

const sortie = { fr: [], nl: [], de: [] };
for (const f of FICHES) {
  for (const l of LANGUES) {
    const c = [];
    for (const brut of f.c) {
      const tableau = brut.match(/^tableau (\S+) = (.+)$/);
      const ref = tableau?.[2] ?? brut;
      const m = ref.match(/^(.+)#(\d+)(?:-(\d+))?$/);
      const article = parArticle.fr.m.get(m[1]) ?? [];
      const de = Number(m[2]);
      const a = Number(m[3] ?? m[2]);
      if (!article.length || a > article.length) {
        erreurs.push(`${f.id} : ${ref} n'existe pas dans le texte français`);
        continue;
      }
      const pages = [];
      // Paragraphes choisis à la main pour cette langue quand le texte est coupé autrement (f.nl.c, f.de.c).
      const rangs = [];
      const autre = f[l].c?.[ref];
      if (autre) {
        const [x, y] = autre.split('-').map(Number);
        for (let k = x; k <= (y ?? x); k++) rangs.push(k - 1);
      } else for (let k = de; k <= a; k++) rangs.push(...(l === 'fr' ? [k - 1] : aligner(l, m[1])[k - 1]));
      const L = parArticle[l].m.get(m[1]) ?? [];
      for (const k of rangs) if (L[k]) pages.push(L[k]);
      if (!pages.length) erreurs.push(`${f.id} (${l}) : ${ref} sans paragraphe`);
      else {
        const t = pages.map((x) => x.texte);
        const suite = f[l].suite?.[ref];
        if (suite) {
          const dernier = t.at(-1);
          const reste = L[suite[1] - 1]?.texte.replace(/^.*?(?=\p{Ll}{4})/u, '');
          if (!dernier.endsWith(suite[0]) || !reste) erreurs.push(`${f.id} (${l}) : la phrase coupée de ${ref} a changé`);
          t[t.length - 1] = `${dernier.slice(0, -suite[0].length).trim()} ${reste}`;
        }
        c.push({ n: m[1], p: pages[0].page, d: pages[0].debut, t, ...(tableau ? { tableau: tableau[1] } : {}) });
        if (l !== 'fr' && !autre) {
          const F = nombres(
            article
              .slice(de - 1, a)
              .map((x) => x.texte)
              .join(' '),
          );
          const X = nombres(pages.map((x) => x.texte).join(' '));
          const perdus = [...F].filter((v) => !X.has(v) && v > 2);
          if (voir || perdus.length || pages.length !== a - de + 1)
            console.log(
              `à relire ${l} ${f.id} ${ref} : ${perdus.join(' ')} | ${voir ? pages.map((x) => x.texte.slice(0, 220)).join(' // ') : ''}`,
            );
        }
      }
    }
    const cites = nombres(c.map((x) => x.t.join(' ')).join(' '));
    const inventes = [...nombres(f[l].r)].filter((v) => v > 2 && !cites.has(v) && !(f.ok ?? [230, 400]).includes(v));
    if (inventes.length) erreurs.push(`${f.id} (${l}) : nombre non cité ${inventes.join(' ')}`);
    sortie[l].push({
      id: f.id,
      ...(f.calibre ? { calibre: true } : {}),
      q: f[l].q.split('|'),
      r: f[l].r,
      c: c.map((x) => (x.tableau ? { ...x, t: [] } : x)),
    });
  }
}
if (erreurs.length) {
  console.error(erreurs.join('\n'));
  process.exit(1);
}
for (const l of LANGUES) {
  const { version, date } = parArticle[l].ix;
  writeFileSync(
    new URL(`../public/rgie/fiches-${l}.json`, import.meta.url),
    JSON.stringify({ langue: l, version, date, fiches: sortie[l] }),
  );
}
console.log(`${FICHES.length} réponses reliées au texte officiel (fr, nl, de)`);
