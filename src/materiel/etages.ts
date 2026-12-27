// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Étage de chaque page du plan, pour compter les étages traversés par un câble (métré). Lu dans le
// nom de la page, pas dans l'ordre des pages : dans ses plans convertis de Trikker, la cave est
// souvent la dernière page, et un câble de la cave au rez comptait trois étages au lieu d'un
// (17/12/2026, sa demande : « les étages, tu les remets automatiquement »).

const sansAccents = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

const SOUS_SOL = /\b(cave|caves|sous-sol|sous sol|kelder|kelders|keller|untergeschoss|souterrain)\b/;
const REZ = /\b(rez|rdc|gelijkvloers|benedenverdieping|erdgeschoss|eg)\b/;
const HAUT = /\b(grenier|greniers|combles|comble|zolder|dachboden|dachgeschoss|mansarde|dach)\b/;
const ORDINAUX: Record<string, number> = {
  premier: 1,
  premiere: 1,
  deuxieme: 2,
  second: 2,
  troisieme: 3,
  quatrieme: 4,
  eerste: 1,
  tweede: 2,
  derde: 3,
  erstes: 1,
  zweites: 2,
  drittes: 3,
};

/** Étage lu dans le nom d'une page (0 = rez) ; Infinity = tout en haut (grenier) ; null = inconnu. */
export function etageDuNom(titre: string): number | null {
  const s = sansAccents(titre);
  const chiffre = s.match(/(-?\d+)\s*(er|ere|e|eme|de|ste|e?\.)?\s*(etage|verdieping|stock|og|obergeschoss|sous-sol|kelder)/);
  if (chiffre) {
    // « Maison-1er étage » : un trait d'union, pas un étage sous le rez.
    const union = chiffre[1]!.startsWith('-') && /[a-z0-9]/.test(s[chiffre.index! - 1] ?? '');
    const n = Number(chiffre[1]);
    return /sous-sol|kelder/.test(chiffre[3]!) ? -Math.abs(n) : union ? Math.abs(n) : n;
  }
  // « Étage 2 », « Niveau -1 » (24/12/2026) ; pas une hauteur écrite sur le plan (« niveau 2,50 »).
  const apres = s.match(/\b(etage|niveau|verdieping|stockwerk|stock|ebene)(\s+-\d+|\s*\d+)(?!\d|[.,]\d)/);
  if (apres) return Number(apres[2]);
  if (SOUS_SOL.test(s)) return -1;
  if (REZ.test(s)) return 0;
  if (HAUT.test(s)) return Number.POSITIVE_INFINITY;
  for (const [mot, n] of Object.entries(ORDINAUX)) if (new RegExp(`\\b${mot}\\b`).test(s)) return n;
  if (/\b(etage|verdieping|obergeschoss|stockwerk)\b/.test(s)) return 1;
  return null;
}

const ANNEXE = /\b(garage|remise|abri|carport|car-port|atelier|jardin|serre|annexe|berging|tuinhuis|schuppen)\b/;

/**
 * Étage de chaque page. D'abord son nom ; sinon un texte de la page qui nomme un étage (« Rez-de-
 * chaussée » écrit sur le plan) ; sinon une page de garage, remise, abri… est au niveau du rez ;
 * sinon l'étage au-dessus de la page d'avant (« Page 3 » après le rez = 1er étage). Grenier juste
 * au-dessus du plus haut étage. Aucune page reconnue : d'après l'ordre des pages, comme avant.
 */
export function etagesDesPages(pages: readonly { titre: string; elements?: readonly { type: string; texte?: string }[] }[]): number[] {
  const textes = (p: (typeof pages)[number]) =>
    (p.elements ?? []).filter((e) => e.type === 'texte' && typeof e.texte === 'string').map((e) => e.texte as string);
  const lus: (number | null | 'annexe')[] = pages.map((p) => {
    const parNom = etageDuNom(p.titre);
    if (parNom !== null) return parNom;
    for (const t of textes(p)) {
      const x = etageDuNom(t);
      if (x !== null) return x;
    }
    return textes(p).some((t) => ANNEXE.test(sansAccents(t))) ? 'annexe' : null;
  });
  if (lus.every((x) => x === null)) return pages.map((_, i) => i);
  const connus = lus.filter((x): x is number => typeof x === 'number' && Number.isFinite(x));
  const haut = (connus.length ? Math.max(...connus) : 0) + 1;
  const res: number[] = [];
  lus.forEach((x, i) => {
    if (x === 'annexe') res.push(0);
    else if (x === null) res.push(i > 0 && lus[i - 1] !== 'annexe' ? res[i - 1]! + 1 : 0);
    else res.push(Number.isFinite(x) ? x : haut);
  });
  return res;
}
