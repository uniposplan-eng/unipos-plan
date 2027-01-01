// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Étiquettes du coffret : bandes à coller sous chaque rangée de disjoncteurs, une lettre (ou
// un court texte) par case. Une bande de 32 cm est plus longue qu'une feuille A4 : elle est
// posée en diagonale, assez penchée pour que ses bouts restent loin des bords que
// l'imprimante n'imprime pas. Réglages par défaut : ceux validés par l'utilisateur sur sa
// propre imprimante (PDF fait avec ChatGPT : bande de 320 × 35 mm, 9 cases, 33°, une bande
// par feuille, lettres de 28 points en gras), à imprimer en taille réelle (100 %).

import type { Page } from './pages';

export interface ReglagesEtiquettes {
  /** Longueur de la bande (mm). */
  longueur: number;
  /** Nombre de cases par bande. */
  cases: number;
  /** Hauteur de la bande (mm). */
  hauteur: number;
  /** Inclinaison sur la feuille (degrés). */
  angle: number;
}

export const ETIQUETTES_PAR_DEFAUT: ReglagesEtiquettes = { longueur: 320, cases: 9, hauteur: 35, angle: 33 };

/**
 * Bornes des réglages (essai de la nuit du 2/11/2026 : « 99999999999 cases par bande » faisait planter
 * le programme, et ce réglage gardé en mémoire le faisait replanter à chaque ouverture).
 */
export const LIMITES_ETIQUETTES: Record<keyof ReglagesEtiquettes, { min: number; max: number }> = {
  longueur: { min: 50, max: 1000 },
  cases: { min: 1, max: 60 },
  hauteur: { min: 5, max: 200 },
  angle: { min: 0, max: 90 },
};

/** Réglages ramenés dans leurs bornes (valeur absente ou fausse : celle par défaut). */
export function reglagesSurs(r: Partial<Record<keyof ReglagesEtiquettes, unknown>>): ReglagesEtiquettes {
  const sur = { ...ETIQUETTES_PAR_DEFAUT };
  for (const cle of Object.keys(LIMITES_ETIQUETTES) as (keyof ReglagesEtiquettes)[]) {
    const v = r[cle];
    const { min, max } = LIMITES_ETIQUETTES[cle];
    if (typeof v === 'number' && Number.isFinite(v)) sur[cle] = Math.min(max, Math.max(min, cle === 'cases' ? Math.round(v) : v));
  }
  return sur;
}

/** Feuille A4 couchée (mm) et marge gardée contre les bords non imprimables. */
const FEUILLE = { l: 297, h: 210 };
const MARGE = 5;
/** Écart entre deux bandes sur la même feuille (mm). */
const ECART = 3;

/**
 * Les bandes sont faites de demi-cases (remarque de l'utilisateur du 30/10/2026 : un appareil
 * simple ou double prend une case, un tri une case et demie, un tétra deux cases). Une demi-case
 * « = » continue la précédente : un appareil d'une case s'écrit « A = », un tri « A = = ».
 */
export const CASE_SUITE = '=';

/** Demi-cases par case. */
export const DEMI = 2;

const n = (v: number) => String(Math.round(v * 100) / 100);
// Caractères de contrôle (saut de ligne collé depuis Word…) : interdits dans un dessin SVG.
const echapper = (t: string) =>
  t
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, ' ')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

/** Encombrement de `nombre` bandes parallèles une fois penchées (mm). */
function encombrement(r: ReglagesEtiquettes, nombre: number): { l: number; h: number } {
  const a = (r.angle * Math.PI) / 180;
  const epaisseur = nombre * r.hauteur + (nombre - 1) * ECART;
  return { l: r.longueur * Math.cos(a) + epaisseur * Math.sin(a), h: r.longueur * Math.sin(a) + epaisseur * Math.cos(a) };
}

/** Nombre de bandes qui tiennent sur une feuille (au moins une). */
export function bandesParFeuille(r: ReglagesEtiquettes): number {
  let nombre = 1;
  while (nombre < 20) {
    const e = encombrement(r, nombre + 1);
    if (e.l > FEUILLE.l - 2 * MARGE || e.h > FEUILLE.h - 2 * MARGE) break;
    nombre++;
  }
  return nombre;
}

function bande(textes: readonly string[], r: ReglagesEtiquettes, y: number): string {
  const ld = r.longueur / (r.cases * DEMI);
  let s = `<rect x="0" y="${n(y)}" width="${n(r.longueur)}" height="${n(r.hauteur)}" fill="none" stroke="#111111" stroke-width="0.35"/>`;
  // Un trait au début de chaque appareil (jamais entre une demi-case et sa suite « = »).
  for (let i = 1; i < textes.length; i++)
    if (textes[i] !== CASE_SUITE)
      s += `<line x1="${n(i * ld)}" y1="${n(y)}" x2="${n(i * ld)}" y2="${n(y + r.hauteur)}" stroke="#111111" stroke-width="0.35"/>`;
  textes.forEach((t, i) => {
    if (!t || t === CASE_SUITE) return;
    const largeur = largeurCase(textes, i);
    // Taille : 28 % de la hauteur (lettres de 1 cm pour une bande de 35 mm), réduite pour un texte long (« 1/A », « H2 »…).
    const taille = Math.min(r.hauteur * 0.282, (ld * largeur * 0.85) / (t.length * 0.62));
    s += `<text x="${n((i + largeur / 2) * ld)}" y="${n(y + r.hauteur / 2 + taille * 0.36)}" font-size="${n(taille)}" font-weight="700" text-anchor="middle" fill="#111111">${echapper(t)}</text>`;
  });
  return s;
}

/** Pages A4 couchées, bandes centrées et penchées, sans titre ni repère (taille réelle). */
export function pagesEtiquettes(bandes: readonly (readonly string[])[], r: ReglagesEtiquettes): Page[] {
  const parFeuille = bandesParFeuille(r);
  const pages: Page[] = [];
  for (let i = 0; i < bandes.length; i += parFeuille) {
    const groupe = bandes.slice(i, i + parFeuille);
    const epaisseur = groupe.length * r.hauteur + (groupe.length - 1) * ECART;
    const contenu = groupe.map((b, k) => bande(b, r, k * (r.hauteur + ECART))).join('');
    const svg =
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${FEUILLE.l} ${FEUILLE.h}" width="${FEUILLE.l}mm" height="${FEUILLE.h}mm" font-family="'Inter Variable', Inter, Arial, sans-serif">` +
      `<rect x="0" y="0" width="${FEUILLE.l}" height="${FEUILLE.h}" fill="#ffffff"/>` +
      `<g transform="translate(${n(FEUILLE.l / 2)} ${n(FEUILLE.h / 2)}) rotate(${n(-r.angle)}) translate(${n(-r.longueur / 2)} ${n(-epaisseur / 2)})">${contenu}</g>` +
      '</svg>';
    pages.push({ genre: 'etiquettes', svg, largeur: FEUILLE.l, hauteur: FEUILLE.h });
  }
  return pages;
}

/*
 * Bandes modifiées case par case (demande de l'utilisateur du 30/10/2026 : le texte avec espaces
 * et « = » était trop difficile) : on voit les bandes, on clique sur une case pour y écrire, et le
 * clic droit lui donne sa largeur. Chaque bande garde sa longueur : ce qui ne tient plus passe sur
 * une nouvelle bande juste en dessous (jamais sur celle d'un autre coffret), et ce qu'on retire
 * laisse des cases vides au bout.
 */

/** Une case vide (deux demi-cases). */
const VIDE = ['', CASE_SUITE];

/** Bande vide de `cases` cases. */
export function bandeVide(cases: number): string[] {
  return Array.from({ length: cases }, () => VIDE).flat();
}

/** Bande sans aucun texte. */
export const estVide = (bande: readonly string[]) => bande.every((c) => c === '' || c === CASE_SUITE);

/** Première demi-case de l'appareil qui occupe la demi-case `i`. */
export function debutCase(bande: readonly string[], i: number): number {
  while (i > 0 && bande[i] === CASE_SUITE) i--;
  return i;
}

/** Nombre de demi-cases prises par l'appareil qui commence en `i` (2 : une case, 3 : un tri…). */
export function largeurCase(bande: readonly string[], i: number): number {
  let l = 1;
  while (bande[i + l] === CASE_SUITE) l++;
  return l;
}

/** Remet chaque bande à sa longueur : cases vides au bout, ou débordement sur une nouvelle bande. */
export function rangerBandes(bandes: readonly (readonly string[])[], cases: number): string[][] {
  const places = cases * DEMI;
  const r = bandes.map((b) => [...b]);
  for (let k = 0; k < r.length; k++) {
    const b = r[k]!;
    if (b[0] === CASE_SUITE) b[0] = '';
    // Cases vides du bout retirées tant que la bande déborde.
    while (b.length > places) {
      const s = debutCase(b, b.length - 1);
      if (b[s] !== '') break;
      b.length = s;
    }
    if (b.length > places) {
      // L'appareil coupé par le bout de la bande passe en entier, avec ceux qui le suivent.
      const s = debutCase(b, places);
      if (s === 0) b.length = places;
      else r.splice(k + 1, 0, b.splice(s));
    }
    while (b.length + DEMI <= places) b.push(...VIDE);
    if (b.length < places) b.push('');
  }
  return r;
}

/**
 * Bandes de départ : les appareils du schéma (en demi-cases, voir `casesEtiquettes`), chaque
 * coffret commençant sa propre bande ; un appareil n'est jamais coupé entre deux bandes.
 */
export function bandesDepuisSchema(groupes: readonly (readonly string[])[], cases: number): string[][] {
  const places = cases * DEMI;
  const bandes: string[][] = [];
  for (const g of groupes) {
    let b: string[] = [];
    bandes.push(b);
    g.forEach((t, i) => {
      if (t !== CASE_SUITE && b.length > 0 && b.length + Math.min(largeurCase(g, i), places) > places) bandes.push((b = []));
      b.push(t);
    });
  }
  return rangerBandes(
    bandes.filter((b) => b.length),
    cases,
  );
}

export type ActionCase =
  | { genre: 'texte'; texte: string }
  /** Largeur en demi-cases. */
  | { genre: 'largeur'; largeur: number }
  | { genre: 'inserer' }
  | { genre: 'retirer' }
  | { genre: 'bande-dessous' }
  | { genre: 'retirer-bande' };

/** Change l'appareil de la demi-case `i` de la bande `k` (ou sa bande), puis range les bandes. */
export function modifierCase(bandes: readonly (readonly string[])[], k: number, i: number, a: ActionCase, cases: number): string[][] {
  const r = bandes.map((b) => [...b]);
  const b = r[k];
  if (!b) return rangerBandes(r, cases);
  const s = debutCase(b, Math.min(i, b.length - 1));
  switch (a.genre) {
    case 'texte':
      b[s] = a.texte.trim() === CASE_SUITE ? '' : a.texte.trim();
      break;
    case 'largeur':
      b.splice(s + 1, largeurCase(b, s) - 1, ...Array<string>(Math.max(0, Math.round(a.largeur) - 1)).fill(CASE_SUITE));
      break;
    case 'inserer':
      b.splice(s, 0, ...VIDE);
      break;
    case 'retirer':
      b.splice(s, largeurCase(b, s));
      break;
    case 'bande-dessous':
      r.splice(k + 1, 0, bandeVide(cases));
      break;
    case 'retirer-bande':
      r.splice(k, 1);
      break;
  }
  return rangerBandes(r, cases);
}

/** Bandes enregistrées le 30/10/2026 au matin, en cases entières : chaque case devient deux demi-cases. */
export function bandesEnDemiCases(bandes: readonly (readonly string[])[]): string[][] {
  return bandes.map((b) => b.flatMap((c) => (c === CASE_SUITE ? [CASE_SUITE, CASE_SUITE] : [c, CASE_SUITE])));
}
