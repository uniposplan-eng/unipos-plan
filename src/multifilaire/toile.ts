// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Schéma multifilaire : la « toile » d'une feuille (traits, points, textes en mm) et les symboles
// normalisés, un trait par conducteur. Le signe au contact fixe dit la fonction (norme IEC 60617) : croix =
// disjoncteur, petit rond = interrupteur, demi-rond = contacteur, barre = sectionneur, barre et rond =
// interrupteur-sectionneur. Un interrupteur différentiel coupe et sépare : barre et rond (notice Hager, cours
// et plans vus), et son tore autour des conducteurs. Sources de chaque symbole : RAPPORTS.md, 23/12/2026, et
// essais/multifilaire/etude-plans/SYNTHESE.md.

import { largeurEm } from '../symboles/largeurs';
import type { AjoutMultifilaire, RetouchesMultifilaire } from '../modele/types';
import type { CircuitCouche } from './circuits';
import type { Fil } from './conducteurs';
import { cleTexte } from './retouches';

export type Conducteur = Fil | 'PE';

const n = (v: number) => String(Math.round(v * 100) / 100);
const echapper = (s: string) =>
  s
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, ' ')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

export const ENCRE = '#111111';
export const GRIS_M = '#6b7280';
export const ALERTE = '#b42318';
/** Écriture d'une note ajoutée à la main (mm). */
export const TAILLE_NOTE = 2.3;
/** Trait d'un conducteur (mm). */
const FIL = 0.35;

/**
 * Couleurs des conducteurs : bleu réservé au neutre (RGIE Livre 1, 5.1.6.2) et vert-jaune à la protection
 * (5.4.3.3). Brun, noir et gris pour les phases : usage des câbles harmonisés, le RGIE ne l'impose pas.
 */
const COULEURS: Record<Conducteur, string> = { L1: '#8a4b1f', L2: '#111111', L3: '#8c939c', N: '#1f6fd6', PE: '#2f8f3a' };

export interface TexteToile {
  x: number;
  y: number;
  l: number;
  h: number;
  t: string;
  /** Pour le retoucher à la main ; absent : inscription de service (numéro de colonne, de feuille…). */
  cle?: string;
  /** Texte du dessin automatique. */
  de?: string;
  /** Se déplace, mais ne se réécrit pas : numéro de borne, phase… (ils se changent ailleurs). */
  verrou?: boolean;
}

/** Ce qu'on peut prendre à la souris : un appareil (glisse sur son fil), un départ (s'écarte), une note, la feuille. */
export interface ObjetToile {
  genre: 'appareil' | 'depart' | 'ajout' | 'feuille';
  cle: string;
  nom: string;
  /** Départ auquel il appartient. */
  depart?: string;
  x: number;
  y: number;
  l: number;
  h: number;
  /** Déplacements permis d'ici (mm) : l'appareil reste sur son fil, un écart ne descend pas sous zéro. */
  min: number;
  max: number;
  /** Appareil : de combien il a vraiment glissé (mm). Moins que la valeur gardée quand un voisin l'arrête. */
  glisse?: number;
}

/**
 * Un conducteur d'un circuit qui laisse le choix : il se glisse d'une barre à l'autre (c'est la phase du circuit qui
 * change), et un clic ouvre la liste. « liste » : l'appareil seul, sans fil, pour le clic.
 */
export interface PrisePhase {
  /** Appareil qui porte le choix, et son nom. */
  id: string;
  nom: string;
  fil: Conducteur | 'liste';
  x: number;
  /** Du haut du fil (sa barre) au haut de l'appareil. */
  y: number;
  bas: number;
  /** Barres permises et ce que le circuit y devient (« L2+N ») ; aucune : seulement le clic. */
  barres: { fil: Conducteur; y: number; choix: string }[];
  /** L'appareil lui-même se prend aussi (une seule phase), ou se clique (« liste »). */
  corps?: { x: number; y: number; l: number; h: number };
}

export interface OptionsTexteToile {
  taille?: number;
  gras?: boolean;
  couleur?: string;
  ancre?: 'start' | 'middle' | 'end';
  verrou?: boolean;
  /** Un renvoi : la feuille où un clic mène, à l'écran. */
  vers?: number;
  /** Inscription de service : pas de retouche. */
  service?: boolean;
}

export class Toile {
  private traits: string[] = [];
  private dessus: string[] = [];
  /** Place de chaque texte : sert à vérifier qu'aucun n'en couvre un autre. */
  readonly textes: TexteToile[] = [];
  readonly points: { c: Conducteur; x: number; y: number }[] = [];
  /** Segments de conducteurs : deux conducteurs différents ne se couvrent jamais (ce serait un court-circuit dessiné). */
  readonly segments: { c: Conducteur; x1: number; y1: number; x2: number; y2: number }[] = [];

  /** Bornes dessinées, bobines raccordées et lignes du plan des bornes : servent aux contrôles. */
  readonly bornes: { x: number; y: number; nom: string }[] = [];
  readonly bobines: { x: number; haut: number; bas: number }[] = [];
  /** Contacts dessinés sous leur bobine : la place écrite à côté (feuille.colonne). */
  readonly contactsDeBobine: string[] = [];
  readonly rangsDePlan: string[] = [];
  /** Hauteur du trait « limite du coffret » ; absent : la feuille n'en a pas. */
  limite?: number;

  /** Pour modifier la feuille à la main. */
  readonly objets: ObjetToile[] = [];
  readonly prises: PrisePhase[] = [];
  readonly caches: TexteToile[] = [];
  /** Feuille de service (plan des bornes) : aucune inscription ne s'y retouche. */
  service = false;
  private contexte = '';
  /**
   * Autres clés d'une feuille, d'un groupe ou d'une commande : ceux de tous ses départs. La clé d'une feuille de
   * suite nomme son premier départ ; quand un autre prend cette place, ce qui était accroché reste ainsi trouvé.
   */
  readonly alias = new Map<string, readonly string[]>();
  private departCourant: string | undefined;
  private readonly rangs = new Map<string, number>();

  constructor(
    readonly couleurs: boolean,
    readonly retouches: RetouchesMultifilaire = {},
    readonly bords: { largeur: number; hauteur: number } = { largeur: Infinity, hauteur: Infinity },
  ) {}

  /** Ce qui est dessiné par `faire` appartient à cet élément : ses inscriptions en gardent la clé. */
  dans<T>(cle: string, faire: () => T, depart?: string, alias: readonly string[] = []): T {
    const avant = [this.contexte, this.departCourant] as const;
    if (alias.length)
      this.alias.set(
        cle,
        alias.filter((a) => a !== cle),
      );
    this.contexte = cle;
    if (depart) this.departCourant = depart;
    try {
      return faire();
    } finally {
      [this.contexte, this.departCourant] = avant;
    }
  }

  /**
   * Hauteur d'un appareil : `auto`, plus ce que l'électricien l'a fait glisser sur son fil, sans jamais
   * sortir de `min`, `max`. `boite` : ce qu'il couvre, en hauteur par rapport à lui.
   */
  glisser(
    cle: string,
    nom: string,
    auto: number,
    min: number,
    max: number,
    boite: { x: number; l: number; haut: number; h: number },
  ): number {
    const libre = max > min + 0.2;
    const v = libre ? Math.max(min, Math.min(max, auto + (this.retouches.appareils?.[cle] ?? 0))) : auto;
    this.objets.push({
      genre: 'appareil',
      cle,
      nom,
      depart: this.departCourant,
      x: boite.x,
      y: v + boite.haut,
      l: boite.l,
      h: boite.h,
      min: libre ? min - v : 0,
      max: libre ? max - v : 0,
      glisse: v - auto,
    });
    return v;
  }

  /** Clé d'une retouche gardée pour cette inscription : la sienne, sinon la dernière écrite sous une autre clé de la même feuille. */
  private cleGardee(cle: string): string {
    const textes = this.retouches.textes;
    const alias = this.alias.get(this.contexte);
    if (!textes || !alias || textes[cle]) return cle;
    const fin = cle.slice(this.contexte.length);
    const autres = new Set(alias.map((a) => a + fin));
    return Object.keys(textes).findLast((k) => autres.has(k)) ?? cle;
  }

  couleur(c: Conducteur): string {
    return this.couleurs ? COULEURS[c] : ENCRE;
  }

  /** Conducteur : un trait par segment. Le neutre est en tirets, le vert-jaune est rayé de jaune. */
  fil(c: Conducteur, ...points: [number, number][]): void {
    points.slice(1).forEach(([x2, y2], i) => this.segments.push({ c, x1: points[i]![0], y1: points[i]![1], x2, y2 }));
    const d = points.map(([x, y], i) => `${i ? 'L' : 'M'}${n(x)} ${n(y)}`).join('');
    const tirets = c === 'N' ? ' stroke-dasharray="2.2 0.8"' : c === 'PE' && !this.couleurs ? ' stroke-dasharray="2.4 0.7 0.5 0.7"' : '';
    this.traits.push(`<path d="${d}" fill="none" stroke="${this.couleur(c)}" stroke-width="${FIL}"${tirets}/>`);
    if (c === 'PE' && this.couleurs)
      this.traits.push(`<path d="${d}" fill="none" stroke="#f2c500" stroke-width="${FIL}" stroke-dasharray="1.2 1.2"/>`);
  }

  /** Point plein : deux conducteurs réellement raccordés (un simple croisement n'en a pas). */
  point(c: Conducteur, x: number, y: number): void {
    this.points.push({ c, x, y });
    this.dessus.push(`<circle cx="${n(x)}" cy="${n(y)}" r="0.65" fill="${this.couleur(c)}"/>`);
  }

  ligne(x1: number, y1: number, x2: number, y2: number, o: { e?: number; tirets?: string; couleur?: string } = {}): void {
    this.dessus.push(
      `<line x1="${n(x1)}" y1="${n(y1)}" x2="${n(x2)}" y2="${n(y2)}" stroke="${o.couleur ?? ENCRE}" stroke-width="${o.e ?? 0.25}"` +
        `${o.tirets ? ` stroke-dasharray="${o.tirets}"` : ''}/>`,
    );
  }

  cercle(x: number, y: number, r: number, o: { fond?: string; e?: number } = {}): void {
    this.dessus.push(
      `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" fill="${o.fond ?? '#ffffff'}" stroke="${ENCRE}" stroke-width="${o.e ?? 0.25}"/>`,
    );
  }

  ovale(x: number, y: number, rx: number, ry: number): void {
    this.dessus.push(`<ellipse cx="${n(x)}" cy="${n(y)}" rx="${n(rx)}" ry="${n(ry)}" fill="none" stroke="${ENCRE}" stroke-width="0.25"/>`);
  }

  /** Petit demi-rond contre le fil, à gauche : contact de puissance d'un contacteur (IEC 60617, S00284). */
  demiRond(x: number, y: number): void {
    this.dessus.push(`<path d="M${n(x)} ${n(y - 1.6)}A0.8 0.8 0 0 0 ${n(x)} ${n(y)}" fill="none" stroke="${ENCRE}" stroke-width="0.25"/>`);
  }

  /** Le même, couché sous un fil horizontal qui finit en x. */
  demiRondCouche(x: number, y: number): void {
    this.dessus.push(`<path d="M${n(x - 1)} ${n(y)}A0.5 0.5 0 0 0 ${n(x)} ${n(y)}" fill="none" stroke="${ENCRE}" stroke-width="0.2"/>`);
  }

  rect(x: number, y: number, l: number, h: number, o: { fond?: string; e?: number; tirets?: string } = {}): void {
    this.dessus.push(
      `<rect x="${n(x)}" y="${n(y)}" width="${n(l)}" height="${n(h)}" fill="${o.fond ?? 'none'}" stroke="${ENCRE}" stroke-width="${o.e ?? 0.25}"` +
        `${o.tirets ? ` stroke-dasharray="${o.tirets}"` : ''}/>`,
    );
  }

  /** Flèche pleine, pointe en (x, y). */
  fleche(x: number, y: number, sens: 'droite' | 'bas'): void {
    const p = sens === 'droite' ? [x - 2, y - 0.8, x, y, x - 2, y + 0.8] : [x - 0.8, y - 2, x, y, x + 0.8, y - 2];
    this.dessus.push(`<polygon points="${p.map(n).join(' ')}" fill="${ENCRE}"/>`);
  }

  texte(xAuto: number, yAuto: number, de: string, o: OptionsTexteToile = {}): void {
    if (!de) return;
    let [x, y, t] = [xAuto, yAuto, de];
    const taille = o.taille ?? 2.1;
    let cle: string | undefined;
    if (!o.service && !this.service) {
      cle = cleTexte(this.contexte, de);
      const rang = (this.rangs.get(cle) ?? 0) + 1;
      this.rangs.set(cle, rang);
      if (rang > 1) cle += `~${rang}`;
      cle = this.cleGardee(cle);
    }
    const r = cle ? this.retouches.textes?.[cle] : undefined;
    if (r?.t !== undefined && r.de === de && !o.verrou) t = r.t;
    const l = largeurEm(t, o.gras) * taille;
    const gauche = (v: number) => (o.ancre === 'end' ? v - l : o.ancre === 'middle' ? v - l / 2 : v);
    if (r?.dx || r?.dy) {
      // Déplacé à la main : jamais hors de la feuille.
      const { largeur, hauteur } = this.bords;
      const vers = gauche(x) + (r.dx ?? 0);
      x += Math.max(0, Math.min(Math.max(0, largeur - l), vers)) - gauche(x);
      y = Math.max(taille * 0.74, Math.min(hauteur, y + (r.dy ?? 0)));
    }
    const vu: TexteToile = { x: gauche(x), y: y - taille * 0.74, l, h: taille * 0.95, t };
    if (cle) Object.assign(vu, { cle, de, verrou: o.verrou === true });
    if ((r?.cache && r.de === de && !o.verrou) || !t.trim()) {
      this.caches.push(vu);
      return;
    }
    this.textes.push(vu);
    this.dessus.push(
      `<text x="${n(x)}" y="${n(y)}" font-size="${n(taille)}" fill="${o.couleur ?? ENCRE}"${o.gras ? ' font-weight="700"' : ''}` +
        `${o.ancre && o.ancre !== 'start' ? ` text-anchor="${o.ancre}"` : ''}>${echapper(t)}</text>`,
    );
    // Par-dessus le texte, pour prendre le clic.
    if (o.vers) this.lien(o.vers, vu.x - 1, vu.y - 1, vu.l + 2, vu.h + 2);
  }

  /** Note ajoutée à la main, `x0` : bord gauche de son ancre. Toujours dans la feuille. */
  ajout(a: AjoutMultifilaire, x0: number): void {
    const { largeur, hauteur } = this.bords;
    const dans = (v: number, max: number) => Math.max(0, Math.min(max, v));
    const x = dans(x0 + a.x, largeur);
    const y = dans(a.bas ? hauteur + a.y : a.y, hauteur);
    const noter = (nom: string, bx: number, by: number, l: number, h: number) =>
      this.objets.push({ genre: 'ajout', cle: a.id, nom, x: bx, y: by, l, h, min: 0, max: 0 });
    if (a.genre === 'texte') {
      const l = largeurEm(a.texte, a.gras) * TAILLE_NOTE;
      const xt = Math.min(x, Math.max(0, largeur - l));
      const yt = Math.max(TAILLE_NOTE, y);
      this.texte(xt, yt, a.texte, { taille: TAILLE_NOTE, gras: a.gras, service: true });
      noter(a.texte, xt, yt - TAILLE_NOTE * 0.8, l, TAILLE_NOTE);
      return;
    }
    const [x2, y2] = [dans(x + a.dx, largeur), dans(y + a.dy, hauteur)];
    const [bx, by, l, h] = [Math.min(x, x2), Math.min(y, y2), Math.abs(x2 - x), Math.abs(y2 - y)];
    const o = { e: 0.3, tirets: a.tirets ? '1.2 0.8' : undefined };
    if (a.genre === 'trait') this.ligne(x, y, x2, y2, o);
    else this.rect(bx, by, l, h, o);
    noter('', bx, by, l, h);
  }

  /** Zone sur laquelle on peut cliquer à l'écran (jamais visible, donc sans effet à l'impression). */
  zone(id: string, x: number, y: number, l: number, h: number): void {
    this.dessus.push(
      `<rect data-phases="${echapper(id)}" x="${n(x)}" y="${n(y)}" width="${n(l)}" height="${n(h)}" fill="none" pointer-events="all"/>`,
    );
  }

  /** Renvoi à une autre feuille : un clic y mène à l'écran (jamais visible non plus). */
  lien(feuille: number, x: number, y: number, l: number, h: number): void {
    this.dessus.push(
      `<rect data-vers="${feuille}" x="${n(x)}" y="${n(y)}" width="${n(l)}" height="${n(h)}" fill="none" pointer-events="all"/>`,
    );
  }

  /** Appareils au bout d'un câble : où leurs fils arrivent, et la place qu'ils prennent. */
  readonly circuits: { x: number; y: number; rangs: readonly Conducteur[]; circuit: CircuitCouche }[] = [];
  circuit(x: number, y: number, rangs: readonly Conducteur[], circuit: CircuitCouche): void {
    this.circuits.push({ x, y, rangs, circuit });
    this.dessus.push(`<g transform="translate(${n(x)} ${n(y)})">${circuit.svg}</g>`);
  }

  svg(): string {
    return this.traits.join('') + this.dessus.join('');
  }
}

/** Taille d'écriture où le mot le plus long tient sans être coupé (« Stromstoßschalter ») ; jamais sous 1,2 mm. */
export function tailleQuiTient(texte: string, largeur: number, taille: number): number {
  const mot = Math.max(...texte.split(' ').map((m) => largeurEm(m)));
  return Math.max(1.2, Math.min(taille, (largeur / mot) * 0.995));
}

// ----- Symboles -----

export type SorteContact = 'disjoncteur' | 'sectionneur' | 'interrupteur' | 'fusible' | 'contact' | 'contacteur';

/** Hauteur d'un pôle, bornes comprises (mm). */
export const HAUTEUR_POLE = 13;

/** Un pôle posé sur le conducteur vertical en x, de y à y + HAUTEUR_POLE × k, avec ses deux bornes. */
export function pole(d: Toile, c: Conducteur, x: number, y: number, sorte: SorteContact, bornes: [string, string] | null, k = 1): void {
  const h = HAUTEUR_POLE * k;
  if (sorte === 'fusible') {
    d.fil(c, [x, y], [x, y + h]);
    d.rect(x - 1, y + 3.6 * k, 2, 5.8 * k);
  } else {
    d.fil(c, [x, y], [x, y + 4 * k]);
    d.fil(c, [x, y + 9 * k], [x, y + h]);
    d.ligne(x, y + 9 * k, x - 2.1, y + 4.2 * k, { e: 0.35 });
    if (sorte === 'disjoncteur') {
      d.ligne(x - 0.8, y + 4 * k - 0.8, x + 0.8, y + 4 * k + 0.8);
      d.ligne(x - 0.8, y + 4 * k + 0.8, x + 0.8, y + 4 * k - 0.8);
    } else if (sorte === 'sectionneur') {
      // Interrupteur-sectionneur : le rond pend sous la barre.
      d.cercle(x, y + 4 * k + 0.6, 0.6);
      d.ligne(x - 1, y + 4 * k, x + 1, y + 4 * k);
    } else if (sorte === 'interrupteur') d.cercle(x, y + 4 * k, 0.6);
    else if (sorte === 'contacteur') d.demiRond(x, y + 4 * k);
  }
  if (!bornes) return;
  d.texte(x + 0.6, y + 1.9 * k, bornes[0], { taille: 1.5, couleur: GRIS_M });
  d.texte(x + 0.6, y + h - 0.6 * k, bornes[1], { taille: 1.5, couleur: GRIS_M });
}

/** Un contact couché, en petit, sous sa bobine (largeur 5 mm) : c'est là qu'on lit à quoi elle sert. */
export function petitContact(d: Toile, x: number, y: number, puissance: boolean): void {
  d.ligne(x, y, x + 1.5, y, { e: 0.2 });
  d.ligne(x + 3.5, y, x + 5, y, { e: 0.2 });
  d.ligne(x + 3.5, y, x + 1.6, y + 0.9, { e: 0.25 });
  if (puissance) d.demiRondCouche(x + 1.5, y);
}

/** Place prise à gauche du contact par le signe de ce qui le commande (mm) ; 0 : pas de signe. */
export const largeurSigne = (type: unknown): number =>
  type === 'horaire' ? 4.4 : type === 'thermostat' ? 3.2 : type === 'minuterie' ? 0.8 : 0;

/** À gauche de la lame d'un contact (milieu en y) : l'horloge et sa liaison, ou le θ du thermostat. */
export function signeDeCommande(d: Toile, type: unknown, x: number, y: number): void {
  if (type === 'horaire') {
    d.ligne(x - 1.05, y, x - 3.4, y, { tirets: '0.8 0.5', e: 0.2 });
    d.cercle(x - 4.7, y, 1.3);
    d.ligne(x - 4.7, y, x - 4.7, y - 0.9);
    d.ligne(x - 4.7, y, x - 4, y);
  } else if (type === 'thermostat') {
    d.ovale(x - 3.8, y, 0.75, 1.2);
    d.ligne(x - 4.55, y, x - 3.05, y);
  }
}

/** Contact d'une minuterie (milieu en y) : dans un cadre en tirets, la borne L en haut, la sortie en bas. */
export function cadreMinuterie(d: Toile, xs: readonly number[], y: number): void {
  const [a, b] = [Math.min(...xs), Math.max(...xs)];
  d.rect(a - 2.9, y - 4.4, b - a + 4.8, 8.4, { tirets: '0.8 0.5' });
  d.texte(a + 0.5, y - 2.9, 'L', { taille: 1.4, couleur: GRIS_M });
}

/** Côté commande d'une minuterie : le même cadre, entre ses boutons et le neutre (ses numéros changent selon la marque). */
export function commandeMinuterie(d: Toile, x: number, y: number, entree: string): void {
  d.rect(x - 3, y - 2, 6, 4, { fond: '#ffffff', tirets: '0.8 0.5' });
  d.texte(x + 0.7, y - 2.6, entree, { taille: 1.6, couleur: GRIS_M });
  d.texte(x + 0.7, y + 4, 'N', { taille: 1.6, couleur: GRIS_M });
  d.bobines.push({ x, haut: y - 2, bas: y + 2 });
}

/** Câble : un trait en travers de ses conducteurs, une petite barre oblique sur chacun (l'ovale de l'EN 60617 dit la même chose, mais il ressemble au tore d'un différentiel). */
export function cable(d: Toile, xs: readonly number[], y: number): void {
  d.ligne(Math.min(...xs) - 1.6, y, Math.max(...xs) + 1.6, y, { e: 0.2 });
  for (const x of xs) d.ligne(x - 0.7, y - 0.7, x + 0.7, y + 0.7, { e: 0.35 });
}

/**
 * Bobine sur un fil vertical : la phase arrive en haut (A1), l'autre conducteur repart en bas (A2) ;
 * `numeros` : les écrire ; `impulsion` : la marche d'un télérupteur dans le rectangle.
 */
export function bobine(d: Toile, x: number, y: number, numeros: boolean, impulsion = false): void {
  d.rect(x - 3, y - 2, 6, 4, { fond: '#ffffff', e: 0.35 });
  if (impulsion) {
    d.ligne(x - 1.6, y + 1, x, y + 1);
    d.ligne(x, y + 1, x, y - 1);
    d.ligne(x, y - 1, x + 1.6, y - 1);
  }
  if (numeros) {
    d.texte(x + 0.7, y - 2.6, 'A1', { taille: 1.6, couleur: GRIS_M });
    d.texte(x + 0.7, y + 4, 'A2', { taille: 1.6, couleur: GRIS_M });
  }
  d.bobines.push({ x, haut: y - 2, bas: y + 2 });
}

/** Commande commune des pôles : ils s'ouvrent ensemble (trait en tirets entre les lames). */
export function liaisonPoles(d: Toile, xs: readonly number[], y: number, k = 1): void {
  if (xs.length > 1) d.ligne(xs[0]! - 1.05, y + 6.6 * k, xs[xs.length - 1]! - 1.05, y + 6.6 * k, { tirets: '0.9 0.6', e: 0.2 });
}

/** Tore du différentiel, sous les pôles posés en y, autour des conducteurs surveillés et relié à leur commande. */
export function tore(d: Toile, xs: readonly number[], y: number, k = 1): void {
  const [a, b] = [xs[0]!, xs[xs.length - 1]!];
  const yt = y + HAUTEUR_POLE * k + 1.6;
  const yp = y + 6.6 * k;
  d.ovale((a + b) / 2, yt, (b - a) / 2 + 2, 1.1);
  const g = a - 3.6;
  d.ligne(a - 2, yt, g, yt, { e: 0.2 });
  d.ligne(g, yt, g, yp, { e: 0.2 });
  d.ligne(g, yp, a - 1.05, yp, { tirets: '0.9 0.6', e: 0.2 });
}

/** Prise de terre, fil arrivant par le haut. */
export function priseDeTerre(d: Toile, x: number, y: number): void {
  d.ligne(x - 2.2, y, x + 2.2, y, { e: 0.35 });
  d.ligne(x - 1.4, y + 0.8, x + 1.4, y + 0.8, { e: 0.35 });
  d.ligne(x - 0.6, y + 1.6, x + 0.6, y + 1.6, { e: 0.35 });
}
