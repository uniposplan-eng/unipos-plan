// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Dessins d'objets pour le plan (vus de dessus) : sanitaires, cuisine, lit, voiture. Ce sont
// des dessins simples, propres à UniPos Plan. Chacun est tracé dans un cadre largeur × hauteur
// centré sur (0, 0), en mm réels, et se déforme avec ce cadre.

export interface Clipart {
  id: string;
  nom: string;
  /** Taille réelle proposée (mm). */
  largeur: number;
  hauteur: number;
  /** Formes SVG dans le cadre (l × h) centré sur 0 ; trait fin `t`. */
  dessiner: (l: number, h: number, t: number) => string;
}

const n = (v: number) => String(Math.round(v * 10) / 10);
const rect = (x: number, y: number, l: number, h: number, r: number, t: number) =>
  `<rect x="${n(x)}" y="${n(y)}" width="${n(l)}" height="${n(h)}" rx="${n(r)}" fill="none" stroke="#111111" stroke-width="${n(t)}"/>`;
const ellipse = (cx: number, cy: number, rx: number, ry: number, t: number, plein = false) =>
  `<ellipse cx="${n(cx)}" cy="${n(cy)}" rx="${n(rx)}" ry="${n(ry)}" fill="${plein ? '#111111' : 'none'}" stroke="#111111" stroke-width="${n(t)}"/>`;
const ligne = (x1: number, y1: number, x2: number, y2: number, t: number) =>
  `<line x1="${n(x1)}" y1="${n(y1)}" x2="${n(x2)}" y2="${n(y2)}" stroke="#111111" stroke-width="${n(t)}"/>`;

export const CLIPARTS: readonly Clipart[] = [
  {
    id: 'baignoire',
    nom: 'Baignoire',
    largeur: 1700,
    hauteur: 750,
    dessiner: (l, h, t) =>
      rect(-l / 2, -h / 2, l, h, Math.min(l, h) * 0.08, t) +
      rect(-l / 2 + h * 0.12, -h / 2 + h * 0.12, l - h * 0.24, h * 0.76, h * 0.3, t) +
      ellipse(l / 2 - h * 0.32, 0, h * 0.05, h * 0.05, t),
  },
  {
    id: 'douche',
    nom: 'Douche',
    largeur: 900,
    hauteur: 900,
    dessiner: (l, h, t) =>
      rect(-l / 2, -h / 2, l, h, 0, t) +
      ligne(-l / 2, -h / 2, l / 2, h / 2, t) +
      ligne(l / 2, -h / 2, -l / 2, h / 2, t) +
      ellipse(0, 0, l * 0.06, h * 0.06, t),
  },
  {
    id: 'wc',
    nom: 'WC',
    largeur: 400,
    hauteur: 650,
    dessiner: (l, h, t) =>
      rect(-l / 2, -h / 2, l, h * 0.28, l * 0.06, t) +
      ellipse(0, h * 0.14, l * 0.42, h * 0.33, t) +
      ellipse(0, h * 0.16, l * 0.28, h * 0.22, t),
  },
  {
    id: 'lavabo',
    nom: 'Lavabo',
    largeur: 600,
    hauteur: 450,
    dessiner: (l, h, t) =>
      rect(-l / 2, -h / 2, l, h, l * 0.05, t) +
      ellipse(0, h * 0.06, l * 0.36, h * 0.32, t) +
      ellipse(0, -h * 0.36, l * 0.03, h * 0.04, t, true),
  },
  {
    id: 'evier',
    nom: 'Évier double',
    largeur: 1000,
    hauteur: 500,
    dessiner: (l, h, t) =>
      rect(-l / 2, -h / 2, l, h, l * 0.02, t) +
      rect(-l * 0.44, -h * 0.36, l * 0.4, h * 0.72, l * 0.04, t) +
      rect(l * 0.04, -h * 0.36, l * 0.4, h * 0.72, l * 0.04, t),
  },
  {
    id: 'taque',
    nom: 'Taque de cuisson',
    largeur: 600,
    hauteur: 520,
    dessiner: (l, h, t) =>
      rect(-l / 2, -h / 2, l, h, l * 0.03, t) +
      [
        [-1, -1],
        [1, -1],
        [-1, 1],
        [1, 1],
      ]
        .map(([sx, sy]) => ellipse(sx! * l * 0.22, sy! * h * 0.22, l * 0.15, h * 0.15, t))
        .join(''),
  },
  {
    id: 'lit',
    nom: 'Lit double',
    largeur: 1600,
    hauteur: 2000,
    dessiner: (l, h, t) =>
      rect(-l / 2, -h / 2, l, h, l * 0.02, t) +
      rect(-l * 0.44, -h * 0.46, l * 0.4, h * 0.14, l * 0.04, t) +
      rect(l * 0.04, -h * 0.46, l * 0.4, h * 0.14, l * 0.04, t) +
      ligne(-l / 2, -h * 0.26, l / 2, -h * 0.26, t),
  },
  {
    id: 'voiture',
    nom: 'Voiture',
    largeur: 4400,
    hauteur: 1800,
    dessiner: (l, h, t) =>
      rect(-l / 2, -h / 2, l, h, h * 0.25, t) +
      rect(-l * 0.22, -h * 0.4, l * 0.42, h * 0.8, h * 0.12, t) +
      ligne(-l * 0.1, -h * 0.4, -l * 0.1, h * 0.4, t) +
      ligne(l * 0.12, -h * 0.4, l * 0.12, h * 0.4, t),
  },
];

const PAR_ID = new Map(CLIPARTS.map((c) => [c.id, c]));

export function clipart(id: string): Clipart | undefined {
  return PAR_ID.get(id);
}
