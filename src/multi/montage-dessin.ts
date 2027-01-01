// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Multifilaire libre : de quoi écrire un montage tout fait (appareils, fils, barres), en pas de grille.

import { t } from '../langues';
import { nouvelId } from '../modele/document';
import type { ElementLibre, FeuilleLibre, PointLibre } from '../modele/types';
import { dessinDe } from './catalogue';
import { PAS, simplifier } from './grille';

export type Contenu = Pick<FeuilleLibre, 'elements' | 'fils' | 'notes'>;

/** Bout droit des barres : il reste la place de la flèche « vers ». */
export const FIN = 107;

/** Dans une boîte, à gauche de l'interrupteur : la borne du neutre, puis celle de la terre (pas). */
export const N_BOITE = 5;
export const PE_BOITE = 8;

export class Dessin {
  readonly elements: ElementLibre[] = [];
  readonly fils: { id: string; points: PointLibre[] }[] = [];

  pose(type: string, x: number, y: number, plus: Partial<ElementLibre> = {}): ElementLibre {
    const e: ElementLibre = { id: nouvelId(), type, x, y, ...plus };
    this.elements.push(e);
    return e;
  }

  fil(...points: PointLibre[]): void {
    this.fils.push({ id: nouvelId(), points: simplifier(points) });
  }

  /** Hauteur de chaque barre de la feuille. */
  readonly barres = new Map<string, number>();

  /** Arrivée et sa barre, de x jusqu'au bord droit : elle continue sur la feuille suivante. */
  barre(nom: string, x: number, y: number, fin = FIN): void {
    this.pose('potentiel', x, y, nom === 'L1' ? {} : { p: { nom } });
    this.fil([x, y], [fin, y]);
    this.barres.set(nom, y);
  }

  /** Appareils à une voie l'un sous l'autre, reliés, de `haut` à `bas`. */
  colonne(x: number, haut: number, bas: number, ...liste: [type: string, y: number, plus?: Partial<ElementLibre>][]): ElementLibre[] {
    let y = haut;
    const r = liste.map(([type, la, plus]) => {
      if (la > y) this.fil([x, y], [x, la]);
      const e = this.pose(type, x, la, plus);
      y = la + Math.max(...dessinDe(e)!.bornes.map((b) => b.y));
      return e;
    });
    if (bas > y) this.fil([x, y], [x, bas]);
    return r;
  }

  /** Trois phases, d'une hauteur à l'autre. */
  phases(x: number, haut: number | readonly [number, number, number], bas: number): void {
    for (const i of [0, 1, 2]) this.fil([x + 2 * i, typeof haut === 'number' ? haut : haut[i]!], [x + 2 * i, bas]);
  }

  readonly notes: FeuilleLibre['notes'] = [];

  /** Le cadre d'une boîte d'encastrement, de `g` à `dr` (pas), à la hauteur `y` de son interrupteur ; son nom à droite. */
  cadre(g: number, dr: number, y: number, nom: string): void {
    const h = y * PAS - 4;
    this.notes.push({ id: nouvelId(), genre: 'cadre', x: g * PAS, y: h, dx: (dr - g) * PAS, dy: 16 });
    this.notes.push({ id: nouvelId(), genre: 'texte', x: dr * PAS + 1, y: h + 9.8, texte: t('Boîte de {nom}', { nom }) });
  }

  /** Une boîte aux petites bornes à droite de l'interrupteur, dont la première borne est en `x`. */
  boite(x: number, y: number, nom: string, bornes: readonly number[]): void {
    for (const b of bornes) this.pose('connexion', b, y);
    this.cadre(x - 5, bornes.at(-1)! + 1, y, nom);
  }

  contenu(): Contenu {
    return { elements: this.elements, fils: this.fils, notes: this.notes };
  }
}

export const HAUT_L: readonly [number, number, number] = [6, 8, 10];

/** La terre, sous les quatre barres L1 L2 L3 N. */
export const Y_PE = 14;

/** Barres L1 L2 L3 N et terre, d'un bord à l'autre de la feuille ; la commande s'y prend aussi. */
export function reseau(d: Dessin, noms: readonly string[] = ['L1', 'L2', 'L3', 'N', 'PE']): void {
  for (const [i, nom] of noms.entries()) d.barre(nom, 4, nom === 'PE' ? Y_PE : 6 + 2 * i);
}

/**
 * Commande à droite : disjoncteur bipolaire pris sur les barres de la feuille (tracées ici s'il n'y en a pas), ligne
 * de phase en haut (y 19), ligne de neutre en bas (la phase L2 sur un réseau sans neutre).
 */
export function commande(d: Dessin, x: number, fin: number, bas: number, repere = 'Q2', retour: 'N' | 'L2' = 'N'): void {
  if (!d.barres.has('L1')) reseau(d, ['L1', retour]);
  const [yl, yr] = [d.barres.get('L1')!, d.barres.get(retour)!];
  // Sous la dernière barre.
  const y = Math.max(...[...d.barres.values()].filter((k) => k <= Y_PE)) >= 12 ? 15 : 12;
  // En miroir : la phase à droite, le neutre descend à gauche sans rien croiser.
  d.pose('disjoncteur', x + 2, y, { repere, miroir: true, p: { poles: 2, neutre: retour === 'N' } });
  d.fil([x + 2, yl], [x + 2, y]);
  d.fil([x, yr], [x, y]);
  d.fil([x + 2, y + 4], [x + 2, 19], [fin, 19]);
  d.fil([x, y + 4], [x, bas], [fin, bas]);
}

/**
 * Où passent le neutre et la terre d'un circuit commandé : repris dans la boîte de l'interrupteur, chacun sur sa petite
 * borne, puis repartis avec le fil coupé (l'habitude en Belgique) ; ou tout droit du disjoncteur aux appareils.
 */
export type Facon = 'boite' | 'direct';

/**
 * Un circuit de la maison : son disjoncteur à gauche, puis trois barres en haut (la phase, le neutre, la terre) d'où
 * tout descend, jusqu'à `fin`.
 */
export class Maison extends Dessin {
  constructor(
    fin: number,
    q = 'Q1',
    /** Où s'arrêtent le neutre et la terre, quand ils entrent dans une boîte et n'en repartent pas par ici. */
    [finN, finPE]: readonly [number, number] = [fin, fin],
  ) {
    super();
    this.barre('L1', 4, 6);
    this.barre('N', 4, 8);
    this.barre('PE', 4, 10);
    // En miroir : la phase à droite, le neutre descend à gauche ; rien ne se croise.
    this.pose('disjoncteur', 14, 12, { repere: q, miroir: true, p: { poles: 2, neutre: true } });
    this.fil([14, 6], [14, 12]);
    this.fil([12, 8], [12, 12]);
    this.fil([14, 16], [14, 19], [fin, 19]);
    this.fil([12, 16], [12, 21], [finN, 21]);
    // Tout à gauche : la place d'un repère à trois caractères (Q12) reste libre.
    this.fil([6, 10], [6, 23], [finPE, 23]);
  }

  /** D'où partent le neutre et la terre des lampes : les barres du haut, ou la sortie de la boîte. */
  private hauts: readonly [n: number, pe: number] = [21, 23];

  /**
   * Boîtes d'encastrement l'une sous l'autre, chacune à la hauteur `y` de son interrupteur (son nom) : le neutre et la
   * terre y sont repris à gauche de l'interrupteur, qui a sa première borne en `x`, puis repartent en bas vers `fin`.
   * `bipolaire` : le neutre passe par l'interrupteur, seule la terre a sa borne. `finPE` : jusqu'où va la terre.
   */
  boites(
    x: number,
    liste: readonly [y: number, nom: string][],
    large: number,
    bas: readonly [n: number, pe: number],
    fin: number,
    bipolaire = false,
    finPE = fin,
  ): void {
    const [n, pe] = [x - N_BOITE, x - PE_BOITE];
    let [yn, ype] = [21, 23];
    for (const [y, nom] of liste) {
      if (!bipolaire) {
        this.fil([n, yn], [n, y]);
        this.pose('connexion', n, y);
        yn = y + 4;
      }
      this.fil([pe, ype], [pe, y]);
      this.pose('connexion', pe, y);
      ype = y + 4;
      this.cadre(pe - 1, x + large + 1, y, nom);
    }
    if (!bipolaire) this.fil([n, yn], [n, bas[0]], [fin, bas[0]]);
    this.fil([pe, ype], [pe, bas[1]], [finPE, bas[1]]);
    this.hauts = bas;
  }

  /** Prend la phase, le neutre ou la terre et descend en (x, y). */
  L(x: number, y: number): void {
    this.fil([x, 19], [x, y]);
  }
  N(x: number, y: number): void {
    this.fil([x, this.hauts[0]], [x, y]);
  }
  PE(x: number, y: number): void {
    this.fil([x, this.hauts[1]], [x, y]);
  }

  /** Point lumineux : son neutre et sa terre ; la phase vient de sa commande. */
  lampe(x: number, y: number, repere: string): void {
    this.pose('luminaire', x, y, { repere });
    this.N(x + 2, y);
    this.PE(x + 4, y);
  }
  /** Appareil raccordé en phase, neutre et terre. */
  appareil(x: number, y: number, repere: string, titre: string, signe: string, phase = true): void {
    this.pose('appareil', x, y, { repere, p: { titre, signe } });
    if (phase) this.L(x, y);
    this.N(x + 2, y);
    this.PE(x + 4, y);
  }
}
