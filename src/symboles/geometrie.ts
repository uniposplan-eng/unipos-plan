// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Calculs géométriques sur les dessins : déplacer, tourner, agrandir, retourner (miroir),
// et calculer la boîte englobante (le plus petit rectangle qui contient le dessin).

import type { Connexion, Cote, Dessin, Point, Primitive } from './types';
import { TAILLE_TEXTE } from './constantes';
import { largeurEm } from './largeurs';

export interface Transformation {
  /** Déplacement horizontal (mm), appliqué en dernier. */
  dx?: number;
  /** Déplacement vertical (mm), appliqué en dernier. */
  dy?: number;
  /** Agrandissement (1 = taille normale). */
  echelle?: number;
  /** Rotation en degrés, dans le sens des aiguilles d'une montre à l'écran. */
  rotation?: number;
  /** Retournement gauche-droite, appliqué en premier. */
  miroir?: boolean;
}

export interface Boite {
  x: number;
  y: number;
  l: number;
  h: number;
}

const RAD = Math.PI / 180;

/** Direction (dx, dy) d'un angle à l'écran : 0° = droite, 90° = bas, -90° = haut. */
export function direction(angle: number): Point {
  return [Math.cos(angle * RAD), Math.sin(angle * RAD)];
}

/** Applique une transformation à un point : miroir, puis agrandissement, rotation et déplacement. */
export function appliquer(p: Point, t: Transformation): Point {
  let x = t.miroir ? -p[0] : p[0];
  let y = p[1];
  const e = t.echelle ?? 1;
  x *= e;
  y *= e;
  const r = t.rotation ?? 0;
  if (r !== 0) {
    const c = Math.cos(r * RAD);
    const s = Math.sin(r * RAD);
    [x, y] = [x * c - y * s, x * s + y * c];
  }
  return [arrondir(x + (t.dx ?? 0)), arrondir(y + (t.dy ?? 0))];
}

/** Supprime les erreurs d'arrondi des calculs (ex. 2.9999999 → 3). */
function arrondir(v: number): number {
  const r = Math.round(v * 1e6) / 1e6;
  return Object.is(r, -0) ? 0 : r;
}

/**
 * Ramène un angle de texte entre -90° (compris) et 90° (non compris), pour que le texte ne
 * soit jamais à l'envers. Un texte vertical se lit de bas en haut (-90°), comme sur les plans.
 */
export function angleLisible(a: number): number {
  let r = ((a % 360) + 360) % 360;
  if (r >= 90 && r < 270) r -= 180;
  else if (r >= 270) r -= 360;
  return r;
}

function estAngleDroit(rotation: number): boolean {
  return Math.abs(rotation / 90 - Math.round(rotation / 90)) < 1e-9;
}

const VECTEURS: Record<Cote, Point> = {
  gauche: [-1, 0],
  droite: [1, 0],
  haut: [0, -1],
  bas: [0, 1],
};

function tournerCote(cote: Cote, t: Transformation): Cote {
  const [vx, vy] = appliquer(VECTEURS[cote], { miroir: t.miroir, rotation: t.rotation });
  if (Math.abs(vx) >= Math.abs(vy)) return vx < 0 ? 'gauche' : 'droite';
  return vy < 0 ? 'haut' : 'bas';
}

export function transformerPrimitive(p: Primitive, t: Transformation): Primitive {
  const e = t.echelle ?? 1;
  const rot = t.rotation ?? 0;
  const ep = (v: number | undefined) => (v === undefined ? undefined : v * e);
  switch (p.type) {
    case 'ligne': {
      const [x1, y1] = appliquer([p.x1, p.y1], t);
      const [x2, y2] = appliquer([p.x2, p.y2], t);
      return { ...p, x1, y1, x2, y2, epaisseur: ep(p.epaisseur) };
    }
    case 'polyligne':
      return { ...p, points: p.points.map((q) => appliquer(q, t)), epaisseur: ep(p.epaisseur) };
    case 'cercle': {
      const [cx, cy] = appliquer([p.cx, p.cy], t);
      return { ...p, cx, cy, r: p.r * e, epaisseur: ep(p.epaisseur) };
    }
    case 'arc': {
      const [cx, cy] = appliquer([p.cx, p.cy], t);
      let debut = p.debut;
      let fin = p.fin;
      if (t.miroir) [debut, fin] = [180 - fin, 180 - debut];
      return { ...p, cx, cy, r: p.r * e, debut: debut + rot, fin: fin + rot, epaisseur: ep(p.epaisseur) };
    }
    case 'rect': {
      const avant: Point[] = [
        [p.x, p.y],
        [p.x + p.l, p.y],
        [p.x + p.l, p.y + p.h],
        [p.x, p.y + p.h],
      ];
      const coins = avant.map((q) => appliquer(q, t));
      if (estAngleDroit(rot)) {
        const xs = coins.map((q) => q[0]);
        const ys = coins.map((q) => q[1]);
        const x = Math.min(...xs);
        const y = Math.min(...ys);
        return { ...p, x, y, l: Math.max(...xs) - x, h: Math.max(...ys) - y, arrondi: ep(p.arrondi), epaisseur: ep(p.epaisseur) };
      }
      return { type: 'polyligne', points: coins, ferme: true, epaisseur: ep(p.epaisseur), tirets: p.tirets, plein: p.plein, fond: p.fond };
    }
    case 'chemin':
      return {
        ...p,
        epaisseur: ep(p.epaisseur),
        commandes: p.commandes.map((c) => {
          if (c[0] === 'Z') return c;
          const valeurs = c.slice(1) as number[];
          const res: number[] = [];
          for (let i = 0; i < valeurs.length; i += 2) res.push(...appliquer([valeurs[i]!, valeurs[i + 1]!], t));
          return [c[0], ...res] as unknown as typeof c;
        }),
      };
    case 'texte': {
      const [x, y] = appliquer([p.x, p.y], t);
      // Le texte reste toujours lisible : seule sa position tourne. En miroir, on inverse
      // l'ancrage pour que le texte reste du bon côté de la forme.
      let ancre = p.ancre;
      if (t.miroir && ancre !== 'milieu') ancre = ancre === 'fin' ? 'debut' : 'fin';
      let angle = p.angle ?? 0;
      if (p.pivote) angle = angleLisible((t.miroir ? -angle : angle) + rot);
      return { ...p, x, y, ancre, angle, taille: (p.taille ?? TAILLE_TEXTE) * e };
    }
  }
}

export function transformerConnexion(c: Connexion, t: Transformation): Connexion {
  const [x, y] = appliquer([c.x, c.y], t);
  return { ...c, x, y, cote: tournerCote(c.cote, t) };
}

export function transformerDessin(d: Dessin, t: Transformation): Dessin {
  return {
    primitives: d.primitives.map((p) => transformerPrimitive(p, t)),
    connexions: d.connexions.map((c) => transformerConnexion(c, t)),
  };
}

/** Largeur d'un texte (mm), d'après la largeur mesurée de chaque lettre (largeurs.ts). */
export function largeurTexte(texte: Primitive & { type: 'texte' }): number {
  const taille = texte.taille ?? TAILLE_TEXTE;
  const morceaux = typeof texte.texte === 'string' ? [{ texte: texte.texte }] : texte.texte;
  let l = 0;
  for (const m of morceaux) {
    const petit = 'indice' in m && (m.indice || m.exposant);
    l += largeurEm(m.texte, texte.gras) * taille * (petit ? 0.7 : 1);
  }
  return l;
}

/** Points caractéristiques d'une forme, utilisés pour la boîte englobante. */
function pointsDe(p: Primitive): Point[] {
  switch (p.type) {
    case 'ligne':
      return [
        [p.x1, p.y1],
        [p.x2, p.y2],
      ];
    case 'polyligne':
      return [...p.points];
    case 'cercle':
      return [
        [p.cx - p.r, p.cy - p.r],
        [p.cx + p.r, p.cy + p.r],
      ];
    case 'arc': {
      const res: Point[] = [];
      let etendue = (((p.fin - p.debut) % 360) + 360) % 360;
      if (etendue === 0) etendue = 360;
      const pas = 5;
      for (let a = 0; a <= etendue; a += pas) res.push(pointArc(p.cx, p.cy, p.r, p.debut + a));
      res.push(pointArc(p.cx, p.cy, p.r, p.debut + etendue));
      return res;
    }
    case 'rect':
      return [
        [p.x, p.y],
        [p.x + p.l, p.y + p.h],
      ];
    case 'chemin': {
      const res: Point[] = [];
      for (const c of p.commandes) {
        if (c[0] === 'Z') continue;
        const v = c.slice(1) as number[];
        for (let i = 0; i < v.length; i += 2) res.push([v[i]!, v[i + 1]!]);
      }
      return res;
    }
    case 'texte': {
      const l = largeurTexte(p);
      const h = p.taille ?? TAILLE_TEXTE;
      const x0 = p.ancre === 'milieu' ? -l / 2 : p.ancre === 'fin' ? -l : 0;
      const base = p.base ?? 'bas';
      const y0 = base === 'haut' ? 0 : base === 'milieu' ? -h / 2 : -h * 0.75;
      const coins: Point[] = [
        [x0, y0],
        [x0 + l, y0],
        [x0 + l, y0 + h],
        [x0, y0 + h],
      ];
      return coins.map((q) => appliquer(q, { rotation: p.angle ?? 0, dx: p.x, dy: p.y }));
    }
  }
}

export function pointArc(cx: number, cy: number, r: number, angle: number): Point {
  const [dx, dy] = direction(angle);
  return [cx + r * dx, cy + r * dy];
}

/** Boîte englobante d'un dessin (sans l'épaisseur des traits). */
export function boiteEnglobante(d: Dessin): Boite {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  const points = d.primitives.flatMap(pointsDe);
  for (const c of d.connexions) points.push([c.x, c.y]);
  for (const [x, y] of points) {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  if (!Number.isFinite(x0)) return { x: 0, y: 0, l: 0, h: 0 };
  return { x: x0, y: y0, l: x1 - x0, h: y1 - y0 };
}
