// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Écriture et lecture des valeurs, à la belge : virgule décimale (2,5 et non 2.5).

/** Écrit un nombre avec une virgule décimale, sans zéros inutiles (2.5 → « 2,5 »). */
export function formatNombre(n: number): string {
  const arrondi = Math.round(n * 1000) / 1000;
  return String(arrondi).replace('.', ',');
}

/** Écrit une valeur quelconque (nombre, texte, vide). */
export function formatValeur(v: unknown): string {
  if (typeof v === 'number') return formatNombre(v);
  if (typeof v === 'boolean') return v ? 'Oui' : 'Non';
  if (v === undefined || v === null) return '';
  return String(v);
}

/**
 * Lit une valeur tapée par l'utilisateur. Avec `nombre`, « 4,5 », « 4.5 » ou « 16 A »
 * deviennent des nombres ; une saisie qui n'est pas un nombre est gardée telle quelle
 * (le logiciel ne refuse jamais une valeur).
 */
export function lireValeur(texte: string, nombre: boolean): string | number {
  const t = texte.trim();
  if (!nombre) return t;
  const m = /^(-?\d+(?:[.,]\d+)?)\s*[a-zA-ZΩ²µ]*$/.exec(t);
  if (m) return Number(m[1]!.replace(',', '.'));
  return t;
}

/** Pouvoir de coupure : une saisie en ampères (3000, « 4500 ») est convertie en kA. */
export function lirePouvoirCoupure(texte: string): string | number {
  const v = lireValeur(texte.trim().replace(/ka$/i, ''), true);
  if (typeof v === 'number' && v >= 100 && !/ka$/i.test(texte.trim())) return v / 1000;
  return v;
}

/** Suite des lettres de circuit : A … Z, puis AA, AB… (comme un tableur). */
export function lettre(index: number): string {
  let n = index + 1;
  let s = '';
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}
