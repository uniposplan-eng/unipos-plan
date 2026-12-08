// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Dessin complet du schéma unifilaire en SVG (sans interaction) : pour les contrôles
// automatiques, les captures et plus tard l'impression.

import { dessinVersGroupeSvg } from '../symboles/rendu-svg';
import { EPAISSEUR_EPAISSE, EPAISSEUR_TRAIT, POLICE } from '../symboles/constantes';
import type { Disposition, EtiquettePlacee, Trait } from './disposition';

function n(v: number): string {
  const r = Math.round(v * 1000) / 1000;
  return Object.is(r, -0) ? '0' : String(r);
}

function echapper(t: string): string {
  return t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** Décalage vertical de la ligne d'écriture selon la position voulue du texte. */
export function decalageBase(e: Pick<EtiquettePlacee, 'base' | 'taille'>): number {
  return e.base === 'haut' ? e.taille * 0.72 : e.base === 'milieu' ? e.taille * 0.36 : 0;
}

export function etiquetteVersSvg(e: EtiquettePlacee): string {
  const ancre = e.ancre === 'debut' ? 'start' : e.ancre === 'fin' ? 'end' : 'middle';
  const rotation = e.angle ? ` transform="rotate(${n(e.angle)} ${n(e.x)} ${n(e.y)})"` : '';
  // Morceaux voisins de même style réunis : le PDF (svg2pdf) espace mal deux <tspan> qui se suivent.
  const morceaux = e.morceaux.reduce<{ texte: string; italique?: boolean }[]>((acc, m) => {
    const dernier = acc[acc.length - 1];
    if (dernier && !!dernier.italique === !!m.italique) dernier.texte += m.texte;
    else acc.push({ texte: m.texte, italique: m.italique });
    return acc;
  }, []);
  const texte = morceaux.map((m) => (m.italique ? `<tspan font-style="italic">${echapper(m.texte)}</tspan>` : echapper(m.texte))).join('');
  return `<text x="${n(e.x)}" y="${n(e.y + decalageBase(e))}" font-size="${n(e.taille)}" text-anchor="${ancre}"${e.gras ? ' font-weight="700"' : ''}${rotation} fill="currentColor">${texte}</text>`;
}

/**
 * Cordon entre une prise et son appareil : trait horizontal avec deux ondulations au milieu
 * (comme dans Trikker), pour montrer que l'appareil est branché par une fiche.
 */
export function cheminCordon(t: Trait): string {
  const debut = Math.max(t.x1, t.cordon ?? t.x1);
  const l = t.x2 - debut;
  const onde = Math.min(4, l * 0.7);
  const a = debut + (l - onde) / 2;
  const q = onde / 4;
  const h = 0.9; // creux et bosses à ±0,45 mm
  let d = `M${n(t.x1)} ${n(t.y1)}H${n(a)}`;
  for (let i = 0; i < 4; i++) d += `Q${n(a + q * i + q / 2)} ${n(t.y1 + (i % 2 ? h : -h))} ${n(a + q * (i + 1))} ${n(t.y1)}`;
  return d + `H${n(t.x2)}`;
}

/** Contenu du schéma (traits, symboles, textes) sans le cadre <svg>, dans le repère du schéma (mm). */
export function dispositionContenuSvg(d: Disposition): string {
  const traits = d.traits
    .map((t) =>
      t.cordon !== undefined
        ? `<path d="${cheminCordon(t)}"/>`
        : `<line x1="${n(t.x1)}" y1="${n(t.y1)}" x2="${n(t.x2)}" y2="${n(t.y2)}"${t.epais ? ` stroke-width="${EPAISSEUR_EPAISSE}"` : ''}/>`,
    )
    .join('');
  return (
    `<g fill="none" stroke="currentColor" stroke-width="${EPAISSEUR_TRAIT}" stroke-linecap="round">${traits}</g>` +
    d.symboles.map((s) => dessinVersGroupeSvg(s.dessin)).join('') +
    `<g font-family="${echapper(POLICE).replace(/"/g, '&quot;')}">${d.etiquettes.map(etiquetteVersSvg).join('')}</g>`
  );
}

export function dispositionVersSvg(d: Disposition, pixelsParMm = 4, marge = 6): string {
  const b = d.boite;
  const vx = b.x - marge;
  const vy = b.y - marge;
  const vl = b.l + 2 * marge;
  const vh = b.h + 2 * marge;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${n(vx)} ${n(vy)} ${n(vl)} ${n(vh)}" width="${n(vl * pixelsParMm)}" height="${n(vh * pixelsParMm)}" color="#111" style="background:#fff">` +
    dispositionContenuSvg(d) +
    '</svg>'
  );
}

/** Plusieurs dispositions l'une sous l'autre (aperçu d'une entrée de plusieurs lignes), alignées à gauche. */
export function dispositionsVersSvg(ds: readonly Disposition[], pixelsParMm = 4, marge = 6): string {
  const ecart = 3;
  const l = Math.max(...ds.map((d) => d.boite.l));
  const h = ds.reduce((t, d) => t + d.boite.h, 0) + ecart * (ds.length - 1);
  let y = 0;
  const contenu = ds
    .map((d) => {
      const g = `<g transform="translate(${n(-d.boite.x)} ${n(y - d.boite.y)})">${dispositionContenuSvg(d)}</g>`;
      y += d.boite.h + ecart;
      return g;
    })
    .join('');
  const vl = l + 2 * marge;
  const vh = h + 2 * marge;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${n(-marge)} ${n(-marge)} ${n(vl)} ${n(vh)}" width="${n(vl * pixelsParMm)}" height="${n(vh * pixelsParMm)}" color="#111" style="background:#fff">` +
    contenu +
    '</svg>'
  );
}
