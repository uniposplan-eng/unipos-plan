// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
// pas-traduire-fichier (aucun texte de l'interface : modèles, mots du RGIE)
//
// Section et protection contre les surintensités d'une installation domestique : tableau 4.11 du RGIE
// (4.4.1.4), lu dans les deux sens. « Quelle section pour 32 A ? » et « quel disjoncteur sur du 6 mm² ? »
// reçoivent une phrase calculée ici, jamais par l'IA. tests/rgie-fiches.test.ts compare ce tableau au texte officiel.

import type { Langue } from '../langues';

/** Section (mm²), courant nominal maximum du fusible, puis du disjoncteur (A). */
export const TABLEAU_4_11: readonly (readonly [number, number, number])[] = [
  [0.5, 2, 4],
  [0.75, 4, 6],
  [1, 6, 10],
  [1.5, 10, 16],
  [2.5, 16, 20],
  [4, 20, 25],
  [6, 32, 40],
  [10, 50, 63],
  [16, 63, 80],
  [25, 80, 100],
  [35, 100, 125],
];

/** Phrases dans la langue du texte du RGIE montré, pas dans celle du programme : pas de t() ici. */
const PHRASES: Record<Langue, { protege: string; section: string; prise: string; fusible: string; trop: string }> = {
  fr: {
    protege: 'Des conducteurs de {s} mm² se protègent par un disjoncteur de {d} A au maximum, ou par un fusible de {f} A au maximum.',
    section: 'Pour un disjoncteur de {a} A, il faut des conducteurs d’au moins {s} mm².',
    prise: ' S’il y a une prise de courant sur le circuit, il faut au moins 2,5 mm².',
    fusible: ' Pour un fusible de {a} A, il faut au moins {g} mm².',
    trop: 'Le tableau 4.11 s’arrête au disjoncteur de 125 A, pour 35 mm² : il ne donne rien pour {a} A.',
  },
  nl: {
    protege: 'Geleiders van {s} mm² worden beschermd door een automaat van hoogstens {d} A, of door een smeltzekering van hoogstens {f} A.',
    section: 'Voor een automaat van {a} A zijn geleiders van minstens {s} mm² nodig.',
    prise: ' Met een contactdoos op de stroombaan is minstens 2,5 mm² nodig.',
    fusible: ' Voor een smeltzekering van {a} A is minstens {g} mm² nodig.',
    trop: 'Tabel 4.11 stopt bij een automaat van 125 A, voor 35 mm²: voor {a} A geeft ze niets.',
  },
  de: {
    protege:
      'Leiter mit {s} mm² werden durch einen Leitungsschutzschalter mit höchstens {d} A oder eine Schmelzsicherung mit höchstens {f} A geschützt.',
    section: 'Für einen Leitungsschutzschalter mit {a} A sind Leiter mit mindestens {s} mm² nötig.',
    prise: ' Mit einer Steckdose am Stromkreis sind mindestens 2,5 mm² nötig.',
    fusible: ' Für eine Schmelzsicherung mit {a} A sind mindestens {g} mm² nötig.',
    trop: 'Tabelle 4.11 endet beim Leitungsschutzschalter mit 125 A für 35 mm²: Für {a} A gibt sie nichts an.',
  },
};
const lire = (s: string): number => Number(s.replace(',', '.'));
const remplir = (s: string, v: Record<string, number>): string => s.replace(/\{(\w)\}/g, (_, k: string) => String(v[k]).replace('.', ','));

/** « de 20 a 25 mètres » : ce « a » est « à », pas des ampères (sans majuscule : « 20 A » reste un courant). */
const sansLongueurs = (q: string): string =>
  q.replace(/\d+(?:[.,]\d+)?\s+a\s+(?=\d+(?:[.,]\d+)?\s*(?:cm|m|m[eè]tres?|meter)(?![a-z0-9²]))/g, '');

/** Phrases qui répondent à une question sur un calibre ou une section, ou rien si elle n’en donne pas. */
export function reponseCalibre(langue: Langue, posee: string): string[] {
  const question = sansLongueurs(posee);
  const P = PHRASES[langue];
  const sections = [...question.matchAll(/(\d+(?:[.,]\d+)?)\s*(?:mm\s*(?:²|2|carr|q)|carrés?(?![a-z])|quadrat)/gi)].map((m) => lire(m[1]!));
  // « 5.3.5.2 a » est un numéro d'article : un nombre qui suit un point ou un chiffre n'est pas un courant.
  const amperes = [...question.matchAll(/(?<![\d.,])(\d+(?:[.,]\d+)?)\s*-?(?:a(?![a-zà-ÿ])|amp)/gi)].map((m) => lire(m[1]!));
  // « 16 ou 20 A » : le premier nombre compte aussi.
  for (const m of question.matchAll(/(?<![\d.,])(\d+)\s*(?:,|\/|ou|et|of|en|oder|und)\s*\d+\s*(?:a(?![a-zà-ÿ])|amp)/gi))
    amperes.unshift(lire(m[1]!));
  const phrases: string[] = [];
  for (const s of [...new Set(sections)].slice(0, 3)) {
    const x = TABLEAU_4_11.find((l) => l[0] === s);
    if (x) phrases.push(remplir(P.protege, { s, d: x[2], f: x[1] }));
  }
  if (phrases.length) return phrases;
  // Une ligne ordinaire fait au moins 1,5 mm² sans prise et 2,5 mm² avec prise (5.2.1.2).
  const lignes = TABLEAU_4_11.filter((l) => l[0] >= 1.5);
  for (const a of [...new Set(amperes)].slice(0, 3)) {
    if (!(a > 0)) continue;
    const d = lignes.find((l) => l[2] >= a);
    const f = lignes.find((l) => l[1] >= a);
    if (!d) phrases.push(remplir(P.trop, { a }));
    else
      phrases.push(
        remplir(P.section, { a, s: d[0] }) + (d[0] < 2.5 ? P.prise : '') + (f && f[0] !== d[0] ? remplir(P.fusible, { a, g: f[0] }) : ''),
      );
  }
  return phrases;
}

const FIL =
  /(?<![a-zà-ÿ])(?:c[aâ]bles?|fils?|sections?|conducteurs?|draad|draden|kabels?|geleiders?|doorsnede|leitung(?:en)?|leiter|querschnitt|draht|drähte)(?![a-zà-ÿ])/i;
/** La question parle-t-elle d'un fil et d'ampères ? Le tableau 4.11 y répond, quoi qu'en pense l'IA. */
export const parleFilEtAmperes = (question: string): boolean =>
  FIL.test(question) && /(?<![\d.,])\d+(?:[.,]\d+)?\s*-?(?:a(?![a-zà-ÿ])|amp)/i.test(sansLongueurs(question));
