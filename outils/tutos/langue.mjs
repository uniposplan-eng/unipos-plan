// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Les vidéos en néerlandais et en allemand : le scénario français reste la seule source. Chaque texte entre guillemets
// y est remplacé par sa traduction, et le résultat est écrit dans outils/tutos/.nl ou .de (fabriqué, jamais dans Git).
//   node outils/tutos/langue.mjs nl            → fabrique les scénarios et dit ce qui n'a pas de traduction
// Une traduction vient, dans l'ordre : de langues/nl.json (voix, bulles, chapitres, mots tapés ; « 05|Annuler » pour une
// seule vidéo), des noms des maisons d'exemple, puis du dictionnaire du logiciel (les vrais noms des boutons).
import fs from 'node:fs';
import path from 'node:path';
import MagicString from 'magic-string';
import { parseAst } from 'vite';
import { empreinteTexte, textesATraduire } from '../textes-commun.mjs';

const ICI = 'outils/tutos';
const net = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const lire = (f) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : {});
/** Mots techniques du programme (type d'élément, nom de fichier…) : jamais traduits. */
const CODE = /^[a-z0-9:_-]+$/;
const APPELS_CODE =
  /(^|\.)(noeud|noeuds|combien|point|photo|ouvrir|sauver|suite|querySelector|querySelectorAll|poser|mettre|import|touche|press|verifier|locator|scrollIntoView)$/;

export function traducteur(l) {
  const main = lire(`${ICI}/langues/${l}.json`);
  const rang = l === 'nl' ? 0 : 1;
  const exemples = Object.fromEntries(
    Object.entries(lire('src/guides/exemples/traductions.json')).map(([k, v]) => [k, v[rang] === '=' ? k : v[rang]]),
  );
  const dico = lire(`src/langues/${l}.json`);
  const francais = [...textesATraduire().keys()];
  const trad = (fr) => dico[empreinteTexte(fr)];
  const modeles = francais
    .filter((x) => /\{\w+\}/.test(x) && x.replace(/\{\w+\}/g, '').trim().length > 2)
    .map((x) => ({
      fr: x,
      noms: [...x.matchAll(/\{(\w+)\}/g)].map((m) => m[1]),
      re: new RegExp(
        `^${x
          .split(/\{\w+\}/)
          .map(net)
          .join('(.+?)')}$`,
      ),
    }))
    .sort((a, b) => b.fr.length - a.fr.length);
  /** Texte traduit, ou undefined. */
  const T = (fr, video = '') => {
    const s = fr.trim();
    const direct = main[`${video}|${s}`] ?? main[s] ?? trad(s) ?? trad(francais.find((x) => x.startsWith(`${s} ¦ `)) ?? '') ?? exemples[s];
    if (direct !== undefined) return fr.replace(s, () => direct);
    for (const m of modeles) {
      const r = m.re.exec(s);
      if (!r || !trad(m.fr)) continue;
      // « XVB 3G2,5 encastré » : ce qui se traduit est à la fin.
      const valeur = (v) => T(v, video) ?? v.replace(/ ([a-zà-ÿ][a-zà-ÿ ]*)$/, (_, w) => ` ${T(w, video) ?? w}`);
      return trad(m.fr).replace(/\{(\w+)\}/g, (_, n) => valeur(r[1 + m.noms.indexOf(n)]));
    }
    return undefined;
  };
  /** Recherche par morceau de nom : les noms français qu'elle trouve, dans l'autre langue. */
  const motif = (source, drapeaux, video) => {
    const m = main[`${video}|/${source}/`] ?? main[`/${source}/`];
    if (m) return m;
    const debut = source.startsWith('^');
    const fin = /(^|[^\\])\$$/.test(source);
    const re = new RegExp(source, drapeaux);
    const bons = francais.filter((x) => x.length < 90 && !x.includes('\n') && re.test(x.split(' ¦ ')[0]));
    if (!bons.length) return undefined;
    const choix = [
      ...new Set(
        bons.map((x) =>
          trad(x)
            .split(/\{\w+\}/)
            .map(net)
            .join('.*'),
        ),
      ),
    ].sort((a, b) => b.length - a.length);
    return `${source}|${debut ? '^\\s*' : ''}(?:${choix.join('|')})${fin ? '\\s*$' : ''}`.replace(/(?<!\\)\//g, '\\/');
  };
  return { T, motif, main };
}

const DANS = [/(aria-label=")([^"$]+)(")/g, /(has-text\(")([^"$]+)("\))/g, /(value\^=")([^"$]+)(")/g];

/** Écrit les scénarios traduits ; rend les textes sans traduction. */
export function generer(l, seulement) {
  const { T, motif, main } = traducteur(l);
  const sortie = `${ICI}/.${l}`;
  fs.mkdirSync(sortie, { recursive: true });
  const manque = new Map();
  for (const f of fs.readdirSync(ICI).filter((x) => /^\d\d-.*\.mjs$/.test(x))) {
    const video = f.slice(0, 2);
    const src = fs.readFileSync(path.join(ICI, f), 'utf8');
    const ms = new MagicString(src);
    const rate = (t, a) => {
      if (!seulement || f.startsWith(seulement)) manque.set(`${video}|${t}`, a);
    };
    const texteDe = (t, appel, dite) => {
      if (/^(haut|bas|gauche|droite)$/.test(t)) return t;
      if (main[`${video}|${t}`] !== undefined) return main[`${video}|${t}`];
      if (t.includes('src/guides/exemples/')) return t.replace('exemples/', `exemples/${l}/`);
      if (/^(\.\/|\/src|C:|src\/|node:)/.test(t) || !/[A-Za-zÀ-ÿ]{2}/.test(t)) return t;
      if (CODE.test(t) && !/(ecrire|remplir|type|tiroir|rep|bulle|chapitre|parle)$/.test(appel)) return t;
      if (DANS.some((r) => (r.lastIndex = 0) || r.test(t)))
        return DANS.reduce((x, r) => x.replace(r, (_, a, b, c) => `${a}${T(b, video) ?? (rate(b, appel), b)}${c}`), t);
      // Une phrase dite est traduite à la main, jamais assemblée avec les morceaux du dictionnaire.
      if (dite && main[t.trim()] === undefined) {
        rate(t, appel);
        return t;
      }
      const r = T(t, video);
      if (r !== undefined) return r;
      if (/[À-ÿ’]|[a-z] [a-zà-ÿ]/.test(t) || /^[A-Z][a-zà-ÿ]/.test(t) || appel === 'parle' || !APPELS_CODE.test(appel)) rate(t, appel);
      return t;
    };
    const voir = (n, appel, pere, cle, prop) => {
      if (!n || typeof n !== 'object') return;
      if (Array.isArray(n)) return n.forEach((x) => voir(x, appel, pere, cle, prop));
      if (!n.type) return;
      if (n.type === 'ImportDeclaration') return;
      if (n.type === 'Property') {
        voir(n.value, appel, n, 'value', n.key.name ?? n.key.value);
        return;
      }
      if (n.type === 'CallExpression') appel = src.slice(n.callee.start, n.callee.end).replace(/\s+/g, '');
      if (appel === 'verifier' && pere?.type === 'CallExpression' && cle === 'arguments' && n === pere.arguments[0]) return;
      if (n.type === 'Literal' && n.regex) {
        const m = motif(n.regex.pattern, n.regex.flags, video);
        if (m === undefined) rate(`/${n.regex.pattern}/`, appel);
        else ms.overwrite(n.start, n.end, `/${m}/${n.regex.flags}`);
      } else if (n.type === 'Literal' && typeof n.value === 'string') {
        const t = texteDe(n.value, appel, appel === 'parle' && cle === 'arguments');
        if (t !== n.value) ms.overwrite(n.start, n.end, JSON.stringify(t));
      } else if (n.type === 'TemplateLiteral') {
        n.quasis.forEach((q) => {
          const v = q.value.cooked;
          if (!/[A-Za-zÀ-ÿ]{3}/.test(v) || appel === 'verifier') return;
          const t = T(v, video) ?? v.replace(/(aria-label=")([^"]+)$/, (_, a, b) => `${a}${T(b, video) ?? (rate(b, appel), b)}`);
          if (t !== v) ms.overwrite(q.start, q.end, t.replace(/[`\\]|\$\{/g, '\\$&'));
          else if (!/^[.\w[\]="^:()\s>#-]*$/.test(v)) rate(v, appel);
        });
      }
      for (const k in n) if (k !== 'type' && k !== 'quasis') voir(n[k], appel, n, k, k === 'value' ? prop : undefined);
    };
    voir(parseAst(src), '');
    const but = path.join(sortie, f);
    // Plusieurs tournages en même temps : ne réécrire que ce qui change.
    if (!fs.existsSync(but) || fs.readFileSync(but, 'utf8') !== ms.toString()) fs.writeFileSync(but, ms.toString());
  }
  return manque;
}

if (process.argv[1]?.endsWith('langue.mjs')) {
  const l = process.argv[2];
  const m = generer(
    l,
    process.argv.slice(3).find((a) => /^\d\d/.test(a)),
  );
  console.log(`${l} : ${m.size} textes sans traduction`);
  if (process.argv.includes('--tout')) for (const [t, a] of m) console.log(`${a}\t${t}`);
}
