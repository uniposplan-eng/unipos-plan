// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Multifilaire libre : la feuille pendant l'essai. Ce qui est sous tension est en couleur et plus épais, le reste
// est gris ; les contacts sont dessinés dans leur position du moment ; les lampes s'allument, les moteurs tournent.

import { t } from '../langues';
import type { ElementLibre, FeuilleLibre, MultiLibre } from '../modele/types';
import { boiteDe, dessinDe, proprietesDe, symboleLibre } from './catalogue';
import { ligne } from './catalogue-base';
import { LAMES_PERMUTATEUR, LAME_OPTIQUE } from './catalogue-complements';
import { moduleBouge } from './catalogue-modules';
import type { Marche, VueEssai } from './essai';
import { PAS } from './grille';
import { coffretsSvg, COULEURS_LIBRES, elementSvg, enteteSvg, notesSvg, texteSvg } from './rendu';
import { bornesDe, jonctions } from './reseau';

// liste-a-traduire
export const TEXTES_MARCHE: Record<Marche, string> = {
  alimente: 'Alimenté',
  avant: 'Tourne en marche avant',
  arriere: 'Tourne en marche arrière',
  'etoile-avant': 'Étoile, marche avant',
  'etoile-arriere': 'Étoile, marche arrière',
  'triangle-avant': 'Triangle, marche avant',
  'triangle-arriere': 'Triangle, marche arrière',
  'petite-vitesse': 'Petite vitesse',
  'grande-vitesse': 'Grande vitesse',
  monte: 'Monte',
  descend: 'Descend',
  'deux-sens': 'Alimenté dans les deux sens à la fois',
  'phase-manquante': 'Il manque une phase',
  'mal-couple': 'Enroulements mal reliés',
};
export const DANGERS: ReadonlySet<Marche> = new Set<Marche>(['deux-sens', 'phase-manquante', 'mal-couple']);

const LAMPES = new Set(['lampe', 'luminaire', 'voyant', 'voyant-clignotant', 'voyant-flash', 'gyrophare']);
const TEINTES: Record<string, string> = { RD: '#ff5a4d', OG: '#ff9d2e', YE: '#ffd93b', GN: '#4cd07a', BU: '#5aa9ff', WH: '#ffe9a8' };
const n = (v: number) => String(Math.round(v * 100) / 100);

/** Le symbole avec ses contacts dans leur position du moment. */
export function dessinBouge(e: ElementLibre, fermes: ReadonlySet<number>, position: number): string {
  const d = dessinDe(e)!;
  let s = d.svg;
  const changer = (avant: string, apres: string) => (s = s.replace(avant, apres));
  if (symboleLibre(e.type)?.groupe === 'Modules de tableau') return moduleBouge(e.type, s, fermes);
  if (e.type === 'va-et-vient') return fermes.has(1) ? (changer(ligne(0, 2.6, -2.5, 7.4), ligne(0, 2.6, 2.5, 7.4)), s) : s;
  if (e.type === 'permutateur') {
    if (!fermes.has(2)) return s;
    for (const l of LAMES_PERMUTATEUR) changer(l.droit, l.croise);
    return s;
  }
  if (e.type === 'optique-f') return fermes.has(0) ? (changer(LAME_OPTIQUE.ouverte, LAME_OPTIQUE.fermee), s) : s;
  if (/^contact-inverseur/.test(e.type)) return fermes.has(1) ? (changer(ligne(5, 7.2, 0.9, 2.1), ligne(5, 7.2, 5, 2.8)), s) : s;
  if (e.type === 'commutateur-n') {
    const x = ((d.passages.length - 1) * 5) / 2;
    changer(ligne(x, 7.4, 0.5, 2.9), ligne(x, 7.4, position * 5 + (position * 5 < x ? 0.5 : position * 5 > x ? -0.5 : 0), 2.9));
    return s;
  }
  if (e.type === 'inverseur-source') {
    const pas = position === 1 ? -2.5 : position === 2 ? 2.5 : 0;
    for (let i = 0; i < d.passages.length / 2; i++) {
      const x = i * 12.5 + 2.5;
      changer(ligne(x, 2.4, x, 6.6), ligne(x + pas, pas ? 2.7 : 2.4, x, 6.6));
    }
    return s;
  }
  d.passages.forEach((q, i) => {
    const x = e.type === 'relais-statique' ? 0 : d.bornes[q.b]!.x * PAS;
    // À fermeture : la lame se redresse ; à ouverture : elle s'écarte de son contact.
    if (fermes.has(i)) changer(ligne(x, 7.2, x - 2.1, 2.6), ligne(x, 7.2, x, 2.7));
    else changer(ligne(x, 7.2, x + 1.7, 2.1), ligne(x, 7.2, x - 1.7, 2.7));
    if (fermes.has(i)) changer('rotate(-24.5)', 'rotate(0)');
  });
  return s;
}

const tourne = (m: Marche) => (/avant|vitesse|monte/.test(m) ? 1 : /arriere|descend/.test(m) ? -1 : 0);

/** Sous un appareil qui marche : une lueur, une bobine colorée, une flèche qui tourne. */
function dessous(e: ElementLibre, m: Marche): string {
  const b = boiteDe(e);
  const [cx, cy] = [b.x + b.l / 2, b.y + b.h / 2];
  if (LAMPES.has(e.type)) {
    const [bx, by] = e.type === 'luminaire' ? [b.x + 3.3, b.y + 5.6] : [cx, cy];
    const teinte = TEINTES[String(proprietesDe(e).couleur ?? '')] ?? '#ffd93b';
    return `<circle cx="${n(bx)}" cy="${n(by)}" r="4.8" fill="${teinte}" opacity="0.85"/>`;
  }
  return `<rect x="${n(b.x - 1)}" y="${n(b.y - 0.4)}" width="${n(b.l + 2)}" height="${n(b.h + 0.8)}" rx="1.2" fill="${DANGERS.has(m) ? '#ffc9c4' : '#c9f0d3'}"/>`;
}

function dessus(e: ElementLibre, m: Marche): string {
  const b = boiteDe(e);
  const moteur = /^moteur/.test(e.type);
  if (!moteur && !DANGERS.has(m)) return '';
  const cx = b.x + b.l / 2;
  const y = b.y + b.h + 3.4;
  const s = t(TEXTES_MARCHE[m]);
  const l = s.length * 1.25 + 3;
  const couleur = DANGERS.has(m) ? '#c62828' : '#177245';
  let svg = `<rect x="${n(cx - l / 2)}" y="${n(y - 2.2)}" width="${n(l)}" height="3.4" rx="1.7" fill="${couleur}"/>${texteSvg(cx, y + 0.2, s, { taille: 2, gras: true, ancre: 'middle', couleur: '#fff' })}`;
  const sens = tourne(m);
  if (sens && !/monte|descend/.test(m)) {
    // Le cercle du moteur : au milieu de ses bornes, à 7,5 mm.
    const trois = bornesDe(e).filter((x) => x.nom !== 'PE' && x.point[1] === bornesDe(e)[0]!.point[1]);
    const mx = (e.rot ?? 0) % 180 === 0 ? ((trois[0]!.point[0] + trois.at(-1)!.point[0]) * PAS) / 2 : cx;
    const my = (e.rot ?? 0) % 180 === 0 ? e.y * PAS + (e.rot === 180 ? -7.5 : 7.5) : b.y + b.h / 2;
    svg += `<g transform="translate(${n(mx)} ${n(my)})"><g class="essai-tourne${sens > 0 ? '' : ' essai-envers'}"><path d="M-6 0A6 6 0 0 1 0 -6" fill="none" stroke="${couleur}" stroke-width="0.7"/><path d="M6 0A6 6 0 0 1 0 6" fill="none" stroke="${couleur}" stroke-width="0.7"/>${sens > 0 ? `<path d="M0 -7.2L2 -6L0 -4.8ZM0 7.2L-2 6L0 4.8Z" fill="${couleur}"/>` : `<path d="M-7.2 0L-6 2L-4.8 0ZM7.2 0L6 -2L4.8 0Z" fill="${couleur}"/>`}</g></g>`;
  }
  return svg;
}

export function essaiSvg(m: MultiLibre, f: FeuilleLibre, v: VueEssai, positionDe: (id: string) => number): string {
  const fermes = new Map<string, Set<number>>();
  for (const x of v.fermes) {
    const i = dessinDe(x.element)!.passages.findIndex((q) => q.a === x.a && q.b === x.b);
    fermes.set(x.element.id, (fermes.get(x.element.id) ?? new Set()).add(i));
  }
  const tracer = (cle: string, d: string): string => {
    if (v.court(cle)) return `<path d="${d}" fill="none" stroke="#e11d1d" stroke-width="1.1" stroke-linejoin="round"/>`;
    const nom = v.vivant(cle);
    if (!nom) return `<path d="${d}" fill="none" stroke="#b3bac5" stroke-width="0.3" stroke-linejoin="round" stroke-dasharray="1.4 0.9"/>`;
    const fort = nom[0] === 'L' || nom === '+' || nom === 'a';
    const couleur = fort ? (nom === '+' ? COULEURS_LIBRES['+'] : '#e8590c') : nom === 'PE' ? COULEURS_LIBRES.PE : COULEURS_LIBRES.N;
    return `<path d="${d}" fill="none" stroke="${couleur}" stroke-width="${fort ? 0.75 : 0.4}" stroke-linejoin="round"/>`;
  };
  const fils = f.fils.map((w) => tracer(w.id, `M${w.points.map((p) => `${n(p[0] * PAS)} ${n(p[1] * PAS)}`).join('L')}`)).join('');
  const points = jonctions(f)
    .map((p) => `<circle cx="${n(p[0] * PAS)}" cy="${n(p[1] * PAS)}" r="0.65" fill="#333"/>`)
    .join('');
  let [fond, corps, haut] = ['', '', ''];
  for (const e of f.elements) {
    if (!dessinDe(e)) continue;
    const marche = v.marches.get(e.id);
    if (marche) {
      fond += dessous(e, marche);
      haut += dessus(e, marche);
    }
    corps += elementSvg(m, e, dessinBouge(e, fermes.get(e.id) ?? new Set(), positionDe(e.id)), tracer);
  }
  return enteteSvg(m, f) + coffretsSvg(m, f) + fond + fils + points + corps + notesSvg(f) + haut;
}

/** Nom qui se lit dans la liste : son repère, sinon son nom. */
export const nomEssai = (e: ElementLibre): string => {
  const nom = String(proprietesDe(e).nom ?? '').trim();
  const s = t(symboleLibre(e.type)?.nom ?? '');
  return [e.repere, nom || s].filter(Boolean).join(' · ');
};
