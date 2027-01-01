// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Lecture des textes français du code, partagée par outils/textes.mjs, outils/traductions.mjs
// et le test des traductions. Le code est lu par l'analyseur oxc fourni avec Vite.
//
// Chaque texte trouvé a un genre :
// - « t »      : passé à t() ou tn() : traduit à l'affichage ;
// - « liste »  : valeur d'une propriété de liste fixe (nom, description…) traduite là où elle
//                s'affiche (voir PROPRIETES) ;
// - « libre »  : ni l'un ni l'autre : à passer par t(), ou à marquer « pas-traduire ».
// Un texte qui ne s'affiche jamais (nom d'attribut Trikker, valeur enregistrée…) porte le
// commentaire « pas-traduire » sur sa ligne ou celle d'avant ; un fichier entier, le commentaire
// « pas-traduire-fichier » dans ses premières lignes.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseSync } from 'rolldown/utils';

export const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Propriétés des listes fixes dont la valeur s'affiche (traduite à l'affichage). */
export const PROPRIETES = new Set([
  'nom',
  'description',
  'aussi',
  'titre',
  'aide',
  'legende',
  'conseil',
  'explication',
  'etapes',
  'texte',
  'suggestions',
  'unite',
  'libelle',
  'question',
  'resume',
  'avertissement',
  'nomCircuit',
  'categorie',
  'detail',
  'remarque',
  'valeurs',
  'intro',
  'commande',
  'sorties',
]);

/** Propriétés qui ne s'affichent jamais dans le logiciel (noms Trikker, notes de l'atelier, inscriptions techniques). */
const PROPRIETES_IGNOREES = new Set([
  'elementTrik',
  'note',
  'inscription',
  'typeCable',
  // styles écrits dans le code
  'transform',
  'gridColumn',
  'gridTemplateColumns',
  'fontFamily',
  'width',
  'height',
  'left',
  'top',
  'background',
  'className',
  'key',
  'id',
]);

/** Attributs JSX techniques (jamais lus par l'utilisateur). */
const ATTRIBUTS_IGNORES =
  /^(className|key|cle|id|type|role|href|src|d|viewBox|fill|stroke|transform|name|htmlFor|accept|inputMode|autoComplete|lang|xmlns|preserveAspectRatio|textAnchor|dominantBaseline|fontFamily|style|points|x|y|x1|y1|x2|y2|cx|cy|r|rx|ry|dx|dy|width|height|value|defaultValue|data-[a-z-]+|download|pattern|step|min|max|strokeDasharray|clipPath|mask|filter|fontSize|fontWeight|offset|stopColor|xlinkHref|target|rel|list|form|aria-controls|aria-labelledby|aria-describedby|aria-current|aria-haspopup|aria-hidden|aria-pressed|aria-expanded|aria-modal|aria-live|aria-orientation|strokeLinecap|strokeLinejoin|autoCapitalize|autoCorrect|enterKeyHint|loading|scope|patternUnits|patternContentUnits|fillRule|clipRule|spellCheck|draggable|contentEditable|pointerEvents|vectorEffect|decoding|crossOrigin|referrerPolicy|tabIndex|dir)$/;

/** Texte technique (balises SVG, styles, polices) même s'il a des espaces. */
const TECHNIQUE = /^\s*<|="|\b(translate|rotate|scale|matrix|calc|repeat|minmax|rgba?|hsla?|url|var)\(|sans-serif|^[\d\s.,-]+$/;

/** Fonctions qui fabriquent les entrées de la bibliothèque : leurs textes sont des noms (traduits à l'affichage). */
const CONSTRUCTEURS = new Set([
  'e',
  'circuit',
  'circuitPV',
  'commandePuissance',
  'circuitBoutons',
  'ligneDomotique',
  'circuitBorne',
  'commandeLampe',
  'etape',
]);

/** Multifilaire libre (src/multi/catalogue* et bibliotheque) : ses propres constructeurs, le nom en 2e argument, et ses groupes. */
const CONSTRUCTEURS_MULTI = new Set([
  'retarde',
  'differentiel',
  'appareil',
  'contact',
  'poussoir',
  'capteur',
  'bobine',
  'moteur',
  'recepteur',
  'bloc',
  'composant',
  'transistor',
]);

/** Appels dont les textes ne s'affichent jamais (erreurs pour le programmeur, sélecteurs, journaux). */
const IGNORES =
  /^(console\.\w+|require|import|querySelector(All)?|closest|getAttribute|setAttribute|hasAttribute|addEventListener|removeEventListener|matchMedia|invoke|describe|it|test|expect|getItem|setItem|removeItem|startsWith|endsWith|includes|split|createElement|createElementNS|getPropertyValue)$/;

/** Texte humain : des lettres et une espace entre deux mots, une lettre accentuée, ou un mot en majuscule. */
export const humain = (s) =>
  /[A-Za-zÀ-ÿ]/.test(s) &&
  !/^[\w.-]+\.(ttf|png|svg|pdf|json|unipos|trik|woff2?)$/i.test(s.trim()) &&
  (/[a-zà-ÿ]{2,} +[a-zà-ÿ]{2,}/i.test(s.trim().replace(/\{\w*\}/g, '')) ||
    /[À-ÖØ-öø-ÿœ’«»…]/.test(s.replace(/\{\w*\}/g, '')) ||
    /^[A-ZÀ-Ý][a-zà-ÿ]{3,}(\s|$|[.,:;!?)])/.test(s.trim()));

function nomAppel(n, code) {
  const c = n.callee;
  if (!c) return '';
  if (c.type === 'Identifier') return c.name;
  if (c.type === 'MemberExpression' || c.type === 'StaticMemberExpression') {
    const p = c.property?.name ?? '';
    const o = c.object?.type === 'Identifier' ? c.object.name : '';
    return o === 'console' ? `console.${p}` : p;
  }
  return code.slice(c.start, c.end);
}

export function fichiersSource(d = path.join(racine, 'src')) {
  return fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(d, e.name);
    if (e.isDirectory()) return fichiersSource(p);
    return /\.(ts|tsx)$/.test(e.name) && !/\.test\./.test(e.name) && !/\.d\.ts$/.test(e.name) ? [p] : [];
  });
}

/** Clé d'une propriété (« nom: … », « 'nom': … »). */
const cleDe = (p) => (p.key?.type === 'Identifier' ? p.key.name : typeof p.key?.value === 'string' ? p.key.value : '');

/**
 * Textes d'un fichier : { ligne, debut, fin, texte, genre, gabarit, noeud }.
 * `gabarit` : texte à ${…} (impossible à traduire tel quel).
 */
export function analyser(f) {
  const code = fs.readFileSync(f, 'utf8');
  const { program, errors } = parseSync(f, code, { lang: f.endsWith('x') ? 'tsx' : 'ts' });
  if (errors?.length) throw new Error(`${f} : ${errors[0].message}`);
  const debuts = [0];
  for (let i = 0; i < code.length; i++) if (code[i] === '\n') debuts.push(i + 1);
  const ligneDe = (pos) => {
    let a = 0;
    let b = debuts.length - 1;
    while (a < b) {
      const m = (a + b + 1) >> 1;
      if (debuts[m] <= pos) a = m;
      else b = m - 1;
    }
    return a + 1;
  };
  const lignes = code.split('\n');
  const fichierExclu = lignes.slice(0, 15).some((l) => /pas-traduire-fichier/.test(l));
  const multi = /[\\/]multi[\\/](catalogue|bibliotheque)/.test(f);
  const trouves = [];

  const marque = (p, mot) => {
    const l = ligneDe(p.start);
    return new RegExp(mot).test(lignes[l - 1] ?? '') || new RegExp(mot).test(lignes[l - 2] ?? '');
  };
  const genreDe = (n, parents) => {
    // Remonte les parents : appel t()/tn() (en argument direct ou dans un ternaire), propriété de liste,
    // constructeur de la bibliothèque, liste marquée « liste-a-traduire ».
    let enfant = n;
    let repli = 'libre';
    for (let i = parents.length - 1; i >= 0; i--) {
      const p = parents[i];
      if (p.type === 'CallExpression') {
        const nom = nomAppel(p, code);
        // Seuls les textes traduits comptent : 1er argument de t(), 2e et 3e de tn() (pas les valeurs).
        if ((nom === 't' || nom === 'tx') && p.arguments[0] === enfant) return 't';
        if (nom === 'tn' && (p.arguments[1] === enfant || p.arguments[2] === enfant)) return 't';
        if (nom === 't' || nom === 'tn' || nom === 'tx') return repli;
        if (IGNORES.test(nom)) return 'ignore';
        // Constructeur de la bibliothèque : son 2e argument est le nom (le 1er est l'identifiant).
        if ((CONSTRUCTEURS.has(nom) || (multi && CONSTRUCTEURS_MULTI.has(nom))) && repli === 'libre')
          return p.arguments[1] === enfant ? 'liste' : 'ignore';
        return repli;
      }
      if (p.type === 'NewExpression') {
        const nom = p.callee?.name ?? '';
        return /Error$/.test(nom) && !/^Erreur/.test(nom) ? 'ignore' : repli;
      }
      if (p.type === 'Property' || p.type === 'ObjectProperty') {
        if (p.key === enfant) return 'ignore';
        const cle = cleDe(p);
        if (PROPRIETES_IGNOREES.has(cle)) return 'ignore';
        if (multi && (cle === 'groupe' || cle === 'court')) return 'liste';
        if (multi && cle === 'mots') return 'ignore';
        // Descriptions des symboles du catalogue : lues seulement dans l'atelier des symboles.
        if (cle === 'description' && /symboles[\\/]catalogue/.test(f)) return 'ignore';
        if (PROPRIETES.has(cle)) return 'liste';
        // Autre propriété : libre, sauf dans une liste marquée plus haut.
        enfant = p;
        continue;
      }
      if (p.type === 'ObjectExpression') {
        enfant = p;
        continue;
      }
      if (p.type === 'VariableDeclarator') {
        if (marque(p, 'liste-a-traduire')) return 'liste';
        if (marque(p, 'pas-traduire')) return 'exclu';
        return repli;
      }
      if (p.type === 'TSLiteralType' || p.type === 'TSEnumMember') return 'ignore';
      if (
        p.type === 'ImportDeclaration' ||
        p.type === 'ExportNamedDeclaration' ||
        p.type === 'ExportAllDeclaration' ||
        p.type === 'ImportExpression'
      )
        return 'ignore';
      if (p.type === 'BinaryExpression' && /^[=!]==?$/.test(p.operator)) return 'ignore';
      if (p.type === 'SwitchCase' && p.test === enfant) return 'ignore';
      if (p.type === 'JSXAttribute') {
        const nom = p.name?.name ?? '';
        return ATTRIBUTS_IGNORES.test(nom) ? 'ignore' : 'libre';
      }
      if (
        p.type === 'ConditionalExpression' ||
        p.type === 'JSXExpressionContainer' ||
        p.type === 'LogicalExpression' ||
        p.type === 'ArrayExpression' ||
        p.type === 'TSAsExpression' ||
        p.type === 'TSSatisfiesExpression' ||
        p.type === 'ParenthesizedExpression' ||
        p.type === 'SpreadElement'
      ) {
        enfant = p;
        continue;
      }
      return 'libre';
    }
    return 'libre';
  };

  const ajouter = (n, texte, parents, gabarit) => {
    if (!texte.trim()) return;
    let genre = genreDe(n, parents);
    if (genre === 'ignore') return;
    // Un texte passé à t() est toujours à traduire, même un seul mot (« fusible »). Un texte écrit
    // dans la page (JSX), ou un nom de liste, l'est dès qu'il a trois lettres (« Nom », « Va-et-vient »).
    // (Dans une liste, seulement s'il commence par une majuscule ou a une espace : « pivotante »,
    // « va-et-vient » y sont des valeurs enregistrées, pas des textes affichés.)
    const ecritDansLaPage = n.type === 'JSXText' || parents.at(-1)?.type === 'JSXAttribute';
    const affiche =
      !gabarit &&
      /[A-Za-zÀ-ÿ]{3}/.test(texte) &&
      !/\.(png|jpe?g|svg|webp|pdf|json|unipos|trik)$/i.test(texte.trim()) &&
      (ecritDansLaPage || (genre === 'liste' && /^[A-ZÀ-Ý]|\s/.test(texte.trim())));
    if (affiche && TECHNIQUE.test(texte)) return;
    if (genre !== 't' && !affiche) {
      if (TECHNIQUE.test(texte)) return;
      // Gabarit : on juge seulement ses morceaux fixes (« version.${x} » n'est pas un texte).
      if (!humain(gabarit ? n.quasis.map((q) => q.value.cooked ?? q.value.raw).join(' ') : texte)) return;
    }
    const ligne = ligneDe(n.start);
    if (genre !== 't' && (fichierExclu || /pas-traduire/.test(lignes[ligne - 1] ?? '') || /pas-traduire/.test(lignes[ligne - 2] ?? '')))
      genre = 'exclu';
    trouves.push({ ligne, debut: n.start, fin: n.end, texte, genre, gabarit, noeud: n, parents });
  };
  const visiter = (n, parents) => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) {
      for (const x of n) visiter(x, parents);
      return;
    }
    if (typeof n.type !== 'string') return;
    if ((n.type === 'Literal' || n.type === 'StringLiteral') && typeof n.value === 'string') ajouter(n, n.value, parents, false);
    else if (n.type === 'TemplateLiteral') {
      if (n.expressions.length === 0) ajouter(n, n.quasis[0].value.cooked ?? n.quasis[0].value.raw, parents, false);
      else ajouter(n, n.quasis.map((q) => q.value.cooked ?? q.value.raw).join('{…}'), parents, true);
    } else if (n.type === 'JSXText') {
      if (n.value.trim()) ajouter(n, n.value.replace(/\s+/g, ' ').trim(), parents, false);
    }
    const suite = [...parents, n];
    for (const k of Object.keys(n)) {
      if (k === 'type' || k === 'start' || k === 'end' || k === 'quasis') continue;
      const v = n[k];
      if (v && typeof v === 'object') visiter(v, suite);
    }
  };
  visiter(program, []);
  return { code, trouves };
}

/** Tous les textes à traduire (genres « t » et « liste », sans gabarit), sans doublons. */
export function textesATraduire() {
  const tous = new Map();
  for (const f of fichiersSource())
    for (const x of analyser(f).trouves)
      if ((x.genre === 't' || x.genre === 'liste') && !x.gabarit && !tous.has(x.texte))
        tous.set(x.texte, path.relative(racine, f).split(path.sep).join('/') + ':' + x.ligne);
  return tous;
}

/** Empreinte d'un texte (même calcul que src/langues/index.ts). */
export function empreinteTexte(fr) {
  let h = 0x811c9dc5;
  for (let i = 0; i < fr.length; i++) {
    h ^= fr.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(36);
}
