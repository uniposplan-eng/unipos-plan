// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Le « crayon » sert à écrire les symboles de façon courte et lisible :
//
//   const c = new Crayon();
//   c.ligne(0, 0, 3, 0).cercle(4, 0, 1).entree().sortie(5, 0);
//   return c.dessin();

import { direction, transformerDessin, type Transformation } from './geometrie';
import { TAILLE_PETIT, TAILLE_TEXTE } from './constantes';
import type { CommandeChemin, Connexion, Cote, Dessin, MorceauTexte, Point, Primitive, Trait } from './types';

export interface OptionsTexte {
  taille?: number;
  ancre?: 'debut' | 'milieu' | 'fin';
  base?: 'haut' | 'milieu' | 'bas';
  gras?: boolean;
  italique?: boolean;
  /** Angle du texte en degrés. */
  angle?: number;
  /** Le texte tourne avec le symbole (voir Primitive 'texte'). */
  pivote?: boolean;
  /** Couleur (« #rrggbb »). */
  couleur?: string;
}

export class Crayon {
  private readonly primitives: Primitive[] = [];
  private readonly connexions: Connexion[] = [];
  private dessinsDroits = 0;

  ligne(x1: number, y1: number, x2: number, y2: number, trait: Trait = {}): this {
    this.primitives.push({ type: 'ligne', x1, y1, x2, y2, ...trait });
    return this;
  }

  /** Ligne brisée passant par plusieurs points. */
  poly(points: readonly Point[], trait: Trait & { ferme?: boolean } = {}): this {
    this.primitives.push({ type: 'polyligne', points, ...trait });
    return this;
  }

  cercle(cx: number, cy: number, r: number, trait: Trait = {}): this {
    this.primitives.push({ type: 'cercle', cx, cy, r, ...trait });
    return this;
  }

  /** Arc de `debut` à `fin` degrés, sens horaire (0 = droite, 90 = bas, 180 = gauche, 270 = haut). */
  arc(cx: number, cy: number, r: number, debut: number, fin: number, trait: Trait = {}): this {
    this.primitives.push({ type: 'arc', cx, cy, r, debut, fin, ...trait });
    return this;
  }

  rect(x: number, y: number, l: number, h: number, trait: Trait & { arrondi?: number } = {}): this {
    this.primitives.push({ type: 'rect', x, y, l, h, ...trait });
    return this;
  }

  /** Rectangle défini par son centre. */
  rectCentre(cx: number, cy: number, l: number, h: number, trait: Trait & { arrondi?: number } = {}): this {
    return this.rect(cx - l / 2, cy - h / 2, l, h, trait);
  }

  chemin(commandes: readonly CommandeChemin[], trait: Trait = {}): this {
    this.primitives.push({ type: 'chemin', commandes, ...trait });
    return this;
  }

  texte(x: number, y: number, texte: string | readonly MorceauTexte[], options: OptionsTexte = {}): this {
    this.primitives.push({
      type: 'texte',
      x,
      y,
      texte,
      taille: options.taille ?? TAILLE_TEXTE,
      ancre: options.ancre ?? 'milieu',
      base: options.base ?? 'milieu',
      gras: options.gras,
      italique: options.italique,
      angle: options.angle,
      pivote: options.pivote,
      couleur: options.couleur,
    });
    return this;
  }

  /** Petit texte d'indication (ex. « h » pour semi-étanche). */
  petitTexte(x: number, y: number, texte: string, options: OptionsTexte = {}): this {
    return this.texte(x, y, texte, { taille: TAILLE_PETIT, ...options });
  }

  connexion(id: string, x: number, y: number, cote: Cote): this {
    this.connexions.push({ id, x, y, cote });
    return this;
  }

  /** Point d'entrée : par convention en (0, 0), fil venant de la gauche. */
  entree(x = 0, y = 0, cote: Cote = 'gauche'): this {
    return this.connexion('entree', x, y, cote);
  }

  /** Point de sortie, d'où part le fil vers le symbole suivant. */
  sortie(x: number, y = 0, cote: Cote = 'droite'): this {
    return this.connexion('sortie', x, y, cote);
  }

  /** Ajoute un autre dessin, déplacé, tourné ou agrandi (sans ses points de connexion). */
  inclure(d: Dessin, t: Transformation = {}): this {
    this.primitives.push(...transformerDessin(d, t).primitives);
    return this;
  }

  // ----- Formes composées, réutilisées par plusieurs symboles -----

  /** Croix (×) de demi-largeur `d` centrée en (cx, cy). */
  croix(cx: number, cy: number, d: number, trait: Trait = {}): this {
    return this.ligne(cx - d, cy - d, cx + d, cy + d, trait).ligne(cx - d, cy + d, cx + d, cy - d, trait);
  }

  /** Cercle barré d'une croix (lampe, ⊗). */
  cercleCroix(cx: number, cy: number, r: number): this {
    const d = r * Math.SQRT1_2;
    return this.cercle(cx, cy, r).croix(cx, cy, d);
  }

  /** Segment partant de (x, y) dans la direction `angle`, de longueur `l`. Renvoie l'extrémité. */
  segment(x: number, y: number, angle: number, l: number, trait: Trait = {}): Point {
    const [dx, dy] = direction(angle);
    const fin: Point = [x + dx * l, y + dy * l];
    this.ligne(x, y, fin[0], fin[1], trait);
    return fin;
  }

  /** Flèche de (x1, y1) vers (x2, y2), avec une tête pleine. */
  fleche(x1: number, y1: number, x2: number, y2: number, tete = 0.9): this {
    const angle = (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI;
    const [ax, ay] = direction(angle + 180 - 22);
    const [bx, by] = direction(angle + 180 + 22);
    const [ux, uy] = direction(angle);
    // La ligne s'arrête dans la tête, pour garder une pointe nette.
    this.ligne(x1, y1, x2 - ux * tete * 0.6, y2 - uy * tete * 0.6);
    return this.poly(
      [
        [x2, y2],
        [x2 + ax * tete, y2 + ay * tete],
        [x2 + bx * tete, y2 + by * tete],
      ],
      { ferme: true, plein: true, epaisseur: 0.1 },
    );
  }

  /** Vague (∼) centrée en (cx, cy), de largeur `l` et d'amplitude `a`. */
  tilde(cx: number, cy: number, l: number, a: number, trait: Trait = {}): this {
    const x0 = cx - l / 2;
    const q = l / 4;
    return this.chemin(
      [
        ['M', x0, cy + a / 2],
        ['C', x0 + q * 0.6, cy - a * 0.9, x0 + q * 1.4, cy - a * 0.9, cx, cy],
        ['C', cx + q * 0.6, cy + a * 0.9, cx + q * 1.4, cy + a * 0.9, x0 + l, cy - a / 2],
      ],
      trait,
    );
  }

  /** Courant continu des onduleurs : un trait plein au-dessus d'un trait interrompu. */
  continu(cx: number, cy: number, l: number): this {
    this.ligne(cx - l / 2, cy - 0.35, cx + l / 2, cy - 0.35);
    const n = 3;
    const pas = l / n;
    for (let i = 0; i < n; i++) {
      const x = cx - l / 2 + i * pas + pas * 0.15;
      this.ligne(x, cy + 0.35, x + pas * 0.7, cy + 0.35);
    }
    return this;
  }

  /** Hachures verticales dans un rectangle. */
  hachuresRect(x: number, y: number, l: number, h: number, pas: number): this {
    const n = Math.floor(l / pas);
    const reste = (l - n * pas) / 2;
    for (let i = 1; i < n + (reste > pas * 0.4 ? 1 : 0); i++) {
      const xi = x + reste + i * pas;
      if (xi > x + 0.05 && xi < x + l - 0.05) this.ligne(xi, y, xi, y + h, { epaisseur: 0.18 });
    }
    return this;
  }

  /** Hachures verticales dans un cercle. */
  hachuresCercle(cx: number, cy: number, r: number, pas: number): this {
    const n = Math.floor((2 * r) / pas);
    for (let i = 1; i < n; i++) {
      const x = -r + ((2 * r) / n) * i;
      const demi = Math.sqrt(r * r - x * x);
      this.ligne(cx + x, cy - demi, cx + x, cy + demi, { epaisseur: 0.18 });
    }
    return this;
  }

  /** Petit dessin qui reste droit sur le plan quand le symbole tourne (voir Trait.droit). */
  droit(dessiner: (c: this) => void): this {
    const debut = this.primitives.length;
    dessiner(this);
    const n = ++this.dessinsDroits;
    for (let i = debut; i < this.primitives.length; i++) {
      const p = this.primitives[i]!;
      if (p.type !== 'texte') this.primitives[i] = { ...p, droit: n };
    }
    return this;
  }

  /** Horloge : cercle, aiguille vers le haut et une autre, à 9 heures (tableau 2.23 G et J), ou à 3 heures (interrupteur horaire, 2.23 E). */
  horloge(cx: number, cy: number, r: number, troisHeures = false): this {
    return this.droit((c) => {
      c.cercle(cx, cy, r);
      c.ligne(cx, cy, cx, cy - r * 0.75).ligne(cx, cy, cx + (troisHeures ? 0.6 : -0.6) * r, cy);
      c.cercle(cx, cy, Math.max(0.12, r * 0.12), { plein: true });
    });
  }

  /** Flocon de neige à 6 branches (frigo, congélateur). */
  flocon(cx: number, cy: number, r: number): this {
    for (let i = 0; i < 6; i++) {
      const angle = 90 + i * 60;
      this.segment(cx, cy, angle, r);
      const [dx, dy] = direction(angle);
      const bx = cx + dx * r * 0.55;
      const by = cy + dy * r * 0.55;
      this.segment(bx, by, angle + 45, r * 0.38);
      this.segment(bx, by, angle - 45, r * 0.38);
    }
    return this;
  }

  /** Deux petits cercles côte à côte (∞) : ventilateur. */
  ventilateur(cx: number, cy: number, r: number): this {
    return this.cercle(cx - r, cy, r).cercle(cx + r, cy, r);
  }

  /** Ondes (deux arcs « ) ) ») tournées vers la droite, centrées en (cx, cy). */
  ondes(cx: number, cy: number, h: number, n = 2): this {
    const pas = h * 0.32;
    for (let i = 0; i < n; i++) {
      const r = h * 0.62;
      const x = cx - ((n - 1) * pas) / 2 + i * pas - r * 0.8;
      this.arc(x, cy, r, -38, 38);
    }
    return this;
  }

  /** Flamme stylisée centrée en (cx, cy), de hauteur h. */
  flamme(cx: number, cy: number, h: number): this {
    const l = h * 0.62;
    const bas = cy + h / 2;
    const haut = cy - h / 2;
    return this.droit((c) =>
      c.chemin([
        ['M', cx, bas],
        ['C', cx - l * 0.75, bas, cx - l * 0.65, cy - h * 0.05, cx - l * 0.15, haut + h * 0.12],
        ['C', cx - l * 0.2, cy - h * 0.05, cx + l * 0.05, cy, cx + l * 0.1, haut],
        ['C', cx + l * 0.55, cy - h * 0.15, cx + l * 0.75, bas, cx, bas],
        ['Z'],
      ]),
    );
  }

  dessin(): Dessin {
    return { primitives: [...this.primitives], connexions: [...this.connexions] };
  }
}

/** Raccourci : morceaux de texte avec indice (ex. M₂ + O). */
export function avecIndice(...morceaux: (string | [string])[]): MorceauTexte[] {
  return morceaux.map((m) => (typeof m === 'string' ? { texte: m } : { texte: m[0], indice: true }));
}
