// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Traduction d'un dessin en SVG (le format de dessin des pages web), pour l'affichage.
// L'impression PDF aura son propre traducteur, à partir du même dessin.

import { boiteEnglobante, pointArc, transformerDessin, type Boite, type Transformation } from './geometrie';
import { EPAISSEUR_TRAIT, MILIEU_LETTRES, POLICE, TAILLE_TEXTE } from './constantes';
import type { Dessin, MorceauTexte, Primitive, Trait } from './types';

/** Écrit un nombre de façon compacte (3 décimales au plus). */
function n(v: number): string {
  const r = Math.round(v * 1000) / 1000;
  return Object.is(r, -0) ? '0' : String(r);
}

function echapper(texte: string): string {
  return texte.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function attributsTrait(t: Trait, fermable: boolean): string {
  let a = '';
  if (t.epaisseur !== undefined && t.epaisseur !== EPAISSEUR_TRAIT) a += ` stroke-width="${n(t.epaisseur)}"`;
  if (t.tirets) a += ` stroke-dasharray="0.8 0.6"`;
  if (fermable && t.plein) a += ` fill="currentColor"`;
  else if (fermable && t.fond) a += ` style="fill:var(--fond-symbole,#fff)"`;
  return a;
}

function texteSvg(p: Primitive & { type: 'texte' }): string {
  const taille = p.taille ?? TAILLE_TEXTE;
  const ancre = p.ancre === 'debut' ? 'start' : p.ancre === 'fin' ? 'end' : 'middle';
  // Décalage vertical calculé à la main plutôt qu'avec « dominant-baseline »,
  // pour obtenir le même placement à l'écran et dans le PDF.
  const base = p.base ?? 'bas';
  const dy = base === 'haut' ? taille * 0.72 : base === 'milieu' ? taille * MILIEU_LETTRES : 0;
  const morceaux: readonly MorceauTexte[] = typeof p.texte === 'string' ? [{ texte: p.texte }] : p.texte;
  let contenu = '';
  let decalage = 0;
  for (const m of morceaux) {
    const petit = m.indice || m.exposant;
    const cible = m.indice ? taille * 0.3 : m.exposant ? -taille * 0.4 : 0;
    const d = cible - decalage;
    decalage = cible;
    contenu += `<tspan${d !== 0 ? ` dy="${n(d)}"` : ''}${petit ? ` font-size="${n(taille * 0.7)}"` : ''}>${echapper(m.texte)}</tspan>`;
  }
  const style = `${p.gras ? ' font-weight="700"' : ''}${p.italique ? ' font-style="italic"' : ''}`;
  const rotation = p.angle ? ` transform="rotate(${n(p.angle)} ${n(p.x)} ${n(p.y)})"` : '';
  return `<text x="${n(p.x)}" y="${n(p.y + dy)}" font-size="${n(taille)}" text-anchor="${ancre}"${style}${rotation} fill="${p.couleur && /^#[0-9a-f]{6}$/i.test(p.couleur) ? p.couleur : 'currentColor'}" stroke="none">${contenu}</text>`;
}

export function primitiveVersSvg(p: Primitive): string {
  switch (p.type) {
    case 'ligne':
      return `<line x1="${n(p.x1)}" y1="${n(p.y1)}" x2="${n(p.x2)}" y2="${n(p.y2)}"${attributsTrait(p, false)}/>`;
    case 'polyligne': {
      const pts = p.points.map(([x, y]) => `${n(x)},${n(y)}`).join(' ');
      return `<${p.ferme ? 'polygon' : 'polyline'} points="${pts}"${attributsTrait(p, true)}/>`;
    }
    case 'cercle':
      return `<circle cx="${n(p.cx)}" cy="${n(p.cy)}" r="${n(p.r)}"${attributsTrait(p, true)}/>`;
    case 'arc': {
      let etendue = (((p.fin - p.debut) % 360) + 360) % 360;
      if (etendue === 0) etendue = 360;
      if (etendue >= 359.999) return `<circle cx="${n(p.cx)}" cy="${n(p.cy)}" r="${n(p.r)}"${attributsTrait(p, true)}/>`;
      const [x0, y0] = pointArc(p.cx, p.cy, p.r, p.debut);
      const [x1, y1] = pointArc(p.cx, p.cy, p.r, p.debut + etendue);
      const grand = etendue > 180 ? 1 : 0;
      return `<path d="M${n(x0)} ${n(y0)}A${n(p.r)} ${n(p.r)} 0 ${grand} 1 ${n(x1)} ${n(y1)}"${attributsTrait(p, true)}/>`;
    }
    case 'rect': {
      const arrondi = p.arrondi ? ` rx="${n(p.arrondi)}"` : '';
      return `<rect x="${n(p.x)}" y="${n(p.y)}" width="${n(p.l)}" height="${n(p.h)}"${arrondi}${attributsTrait(p, true)}/>`;
    }
    case 'chemin': {
      const d = p.commandes.map((c) => c[0] + (c.slice(1) as number[]).map(n).join(' ')).join('');
      return `<path d="${d}"${attributsTrait(p, true)}/>`;
    }
    case 'texte':
      return texteSvg(p);
  }
}

/** Les formes d'un dessin, sous forme d'un groupe SVG (sans le cadre <svg>). */
export function dessinVersGroupeSvg(d: Dessin): string {
  return (
    `<g fill="none" stroke="currentColor" stroke-width="${EPAISSEUR_TRAIT}" stroke-linecap="round" stroke-linejoin="round" font-family="${echapper(POLICE)}">` +
    d.primitives.map(primitiveVersSvg).join('') +
    '</g>'
  );
}

export interface OptionsSvg {
  /** Pixels par millimètre (défaut 10). */
  pixelsParMm?: number;
  /** Marge autour du dessin, en mm (défaut 1,5). */
  marge?: number;
  /** Rotation, miroir… appliqués avant l'affichage. */
  transformation?: Transformation;
  /** Affiche les points de connexion (points rouges) : utile dans l'atelier. */
  montrerConnexions?: boolean;
  /** Impose la zone affichée (mm) au lieu de la calculer. */
  cadre?: Boite;
  /** Texte d'accessibilité (lu par les lecteurs d'écran). */
  titre?: string;
  /** Quadrillage d'un millimètre derrière le dessin (axes du point (0, 0) plus foncés). */
  grille?: boolean;
}

function quadrillage(x: number, y: number, l: number, h: number): string {
  let traits = '';
  for (let i = Math.ceil(x); i <= x + l; i++) {
    traits += `<line x1="${i}" y1="${n(y)}" x2="${i}" y2="${n(y + h)}"${i === 0 ? ' class="axe"' : ''}/>`;
  }
  for (let j = Math.ceil(y); j <= y + h; j++) {
    traits += `<line x1="${n(x)}" y1="${j}" x2="${n(x + l)}" y2="${j}"${j === 0 ? ' class="axe"' : ''}/>`;
  }
  return `<g class="grille" stroke-width="0.05">${traits}</g>`;
}

/** Un dessin complet, prêt à afficher dans une page. */
export function dessinVersSvg(dessin: Dessin, options: OptionsSvg = {}): string {
  const d = options.transformation ? transformerDessin(dessin, options.transformation) : dessin;
  const ppm = options.pixelsParMm ?? 10;
  const marge = options.marge ?? 1.5;
  const b = options.cadre ?? boiteEnglobante(d);
  const vx = b.x - marge;
  const vy = b.y - marge;
  const vl = b.l + 2 * marge;
  const vh = b.h + 2 * marge;
  let points = '';
  if (options.montrerConnexions) {
    points = d.connexions
      .map(
        (c) =>
          `<circle class="connexion" cx="${n(c.x)}" cy="${n(c.y)}" r="0.45" fill="#e5484d" stroke="#fff" stroke-width="0.12"><title>${echapper(c.id)}</title></circle>`,
      )
      .join('');
  }
  const titre = options.titre ? `<title>${echapper(options.titre)}</title>` : '';
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${n(vx)} ${n(vy)} ${n(vl)} ${n(vh)}" width="${n(vl * ppm)}" height="${n(vh * ppm)}" role="img">` +
    titre +
    (options.grille ? quadrillage(vx, vy, vl, vh) : '') +
    dessinVersGroupeSvg(d) +
    points +
    '</svg>'
  );
}
