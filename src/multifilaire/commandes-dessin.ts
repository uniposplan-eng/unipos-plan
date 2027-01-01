// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Multifilaire, dessin des feuilles « Commande » : la phase en haut, le neutre (ou la deuxième phase) en
// bas, une bobine par colonne (A1 en haut, A2 en bas) et au-dessus d'elle ce qui ferme son circuit. Les
// contacts sont dessinés au repos. Ce qui est hors du coffret est entre deux bornes X2.

import { couperLignes, tenir } from '../impression/pages';
import { t } from '../langues';
import type { Noeud } from '../modele/types';
import { borne, type Coffret } from './bornes';
import { HORS_COFFRET, toutCe, type Commande, type Etage, type Raison } from './commandes';
import { bobineNumerotee, estContact, type Fil } from './conducteurs';
import type { Chantier } from './feuilles';
import { nomElement } from './noms';
import {
  bobine,
  cadreMinuterie,
  commandeMinuterie,
  GRIS_M,
  largeurSigne,
  petitContact,
  signeDeCommande,
  tailleQuiTient,
  type Toile,
} from './toile';

/** Un circuit (ou sa suite) sur une feuille de commande. */
export interface Segment {
  x: number;
  fin: number;
  titre: string;
  /** Appareils d'où viennent les conducteurs, de haut en bas. */
  amont: Noeud[];
  fils: Fil[];
  barreaux: { x: number; l: number; c: Commande }[];
  suite: boolean;
}

export interface FeuilleCommande {
  coffret: Coffret;
  segments: Segment[];
}

type CommandeDeBobine = Extract<Commande, { genre: 'bobine' }>;

/** Place des inscriptions à gauche d'un contact ou d'une bobine. */
const TEXTE = 20;
const PAS_BOUTON = 11;
/** Au-delà, un seul symbole avec « 10 × ». */
const MAX_BOBINES = 4;
const MAX_BOUTONS = 4;

/** Bobines à dessiner : une par une si elles sont peu nombreuses, sinon une par sorte avec leur nombre. */
export function grouper(bobines: readonly Noeud[]): Noeud[][] {
  if (bobines.length <= MAX_BOBINES) return bobines.map((n) => [n]);
  const g = new Map<string, Noeud[]>();
  for (const n of bobines) g.set(nomElement(n), [...(g.get(nomElement(n)) ?? []), n]);
  return [...g.values()];
}

const nbBoutons = (l: readonly Noeud[]): number => (l.length > MAX_BOUTONS ? 1 : l.length);

/** Largeur d'une commande sur la feuille (mm). */
export function largeurCommande(c: Commande): number {
  if (c.genre === 'bloc') return 30;
  const boutons = Math.max(1, ...c.etages.map((e) => (e.genre === 'boutons' ? nbBoutons(e.noeuds) : 1)));
  return TEXTE + Math.max((boutons - 1) * PAS_BOUTON, (grouper(c.bobines).length - 1) * TEXTE) + 11;
}

/** Clé d'une commande pour les retouches : son premier appareil. */
export const cleCommande = (c: Commande): string => `l:${(c.genre === 'bloc' ? c.noeuds[0] : c.bobines[0])?.id ?? ''}`;

/** Toutes les clés qu'elle a pu avoir : ses bobines ont chacune été seules dans leur colonne. */
export const clesCommande = (c: Commande): string[] => (c.genre === 'bloc' ? c.noeuds : c.bobines).map((n) => `l:${n.id}`);

/** Bobines côte à côte qui tiennent sur une feuille de cette largeur (mm). */
export const bobinesParFeuille = (largeur: number): number => Math.max(1, Math.floor((largeur - TEXTE - 11) / TEXTE) + 1);

const Y_TITRE = 11.4;
const Y_HAUT = 20;

export class DessinCommandes {
  constructor(
    readonly c: Chantier,
    readonly d: Toile,
    readonly numero: number,
  ) {}

  private get bas(): number {
    return this.c.zone.hauteur - 36;
  }
  private get yBobine(): number {
    return this.bas - 13;
  }

  feuille(f: FeuilleCommande): void {
    for (const s of f.segments) this.segment(s, f.coffret);
  }

  private noter(n: Noeud, x: number, places: Map<string, string>): void {
    this.c.commandesDessinees.push(n.id);
    places.set(n.id, this.lieu(x));
  }

  private lieu(x: number): string {
    return `${this.numero}.${this.c.colonneDe(x)}`;
  }

  private segment(s: Segment, coffret: Coffret): void {
    const premiere = s.barreaux[0];
    this.d.dans(
      `s:${premiere ? cleCommande(premiere.c) : ''}`,
      () => this.dessinerSegment(s, coffret),
      undefined,
      s.barreaux.flatMap((b) => clesCommande(b.c).map((k) => `s:${k}`)),
    );
  }

  private dessinerSegment(s: Segment, coffret: Coffret): void {
    const { c, d, bas } = this;
    const [haut, retour] = [s.fils[0]!, s.fils[1]];
    const largeur = s.fin - s.x;
    const suite = s.suite ? ` (${t('suite')})` : '';
    const lignes = couperLignes(s.titre + suite, largeur - 1, 2.2, true);
    const vues = lignes.length > 2 ? [lignes[0]!, `${lignes[1]!}…`] : lignes;
    vues.forEach((l, i) => d.texte(s.x, Y_TITRE + i * 2.6, tenir(l, largeur - 1, 2.2, true), { taille: 2.2, gras: true }));
    // Dernier appareil dessiné avant elles, même sur une autre feuille : une bobine ne semble jamais alimentée en direct.
    const source = s.amont.findLast((n) => c.places.has(n.id));
    if (source) {
      const n = c.vueUnique ? c.nomAuPlan(source) : c.places.get(source.id)!;
      // Un contact (horloge…) est souvent dans la même colonne que son disjoncteur : son nom dit lequel des deux.
      const texte =
        estContact(source) && !c.vueUnique ? t('vient de {n}, {nom}', { n, nom: c.nomAuPlan(source) }) : t('vient de {n}', { n });
      d.texte(s.x, Y_TITRE + vues.length * 2.6 - 0.2, tenir(texte, largeur, 1.8), { taille: 1.8, couleur: GRIS_M });
    }
    const dessinees = s.barreaux.filter(({ c: x }) => x.genre === 'bobine');
    if (retour && dessinees.length) {
      const fin = Math.max(...dessinees.map(({ x, l }) => x + l)) - 5;
      d.fil(haut, [s.x, Y_HAUT], [fin, Y_HAUT]);
      d.fil(retour, [s.x, bas], [fin, bas]);
      d.texte(s.x - 0.8, Y_HAUT + 0.7, haut, { taille: 2.1, gras: true, ancre: 'end', verrou: true });
      d.texte(s.x - 0.8, bas + 0.7, retour, { taille: 2.1, gras: true, ancre: 'end', verrou: true });
    }
    for (const { x, l, c: commande } of s.barreaux) {
      const cle = cleCommande(commande);
      const [premier] = commande.genre === 'bloc' ? commande.noeuds : commande.bobines;
      d.objets.push({
        genre: 'depart',
        cle,
        nom: premier ? c.nomAuPlan(premier) : s.titre,
        depart: cle,
        x,
        y: Y_HAUT + 1,
        l,
        h: c.zone.hauteur - Y_HAUT - 1,
        min: -(c.ecartsPoses.get(cle) ?? 0),
        max: c.zone.largeur - x,
      });
      const dessiner = () => {
        if (commande.genre === 'bloc') this.bloc(commande.noeuds, commande.raison, x, l);
        else if (retour) this.commande(commande, x, haut, retour, s, coffret);
        this.legende(commande, x, l);
      };
      d.dans(cle, dessiner, cle, clesCommande(commande));
    }
  }

  /** Sous le neutre : le repère de l'appareil, puis ce qu'il alimente. */
  private legende(c: Commande, x: number, l: number): void {
    const { d } = this;
    let y = this.bas + 5;
    const premier = c.genre === 'bloc' ? c.noeuds[0] : c.bobines[0];
    const rep = premier ? this.c.nomAuPlan(premier) : '';
    if (rep) {
      for (const ligne of couperLignes(rep, l - 3, 2.3, true).slice(0, 2)) {
        d.texte(x + 2, y, tenir(ligne, l - 3, 2.3, true), { taille: 2.3, gras: true });
        y += 2.9;
      }
    }
    if (c.genre === 'bobine') y = this.contacts(c.bobines, x + 2, y, l - 3);
    const noms = new Map<string, number>();
    for (const n of c.genre === 'bloc' ? c.noeuds : toutCe(c.alimente)) noms.set(nomElement(n), (noms.get(nomElement(n)) ?? 0) + 1);
    for (const [nom, nb] of noms)
      for (const ligne of couperLignes(nb > 1 ? `${nb} × ${nom}` : nom, l - 3, 1.9)) {
        if (y > this.c.zone.hauteur) return;
        d.texte(x + 2, y, tenir(ligne, l - 3, 1.9), { taille: 1.9 });
        y += 2.35;
      }
  }

  /** Sous le repère de la bobine : chacun de ses contacts, ses bornes, sa feuille et sa colonne, son circuit. */
  private contacts(bobines: readonly Noeud[], x: number, y0: number, l: number): number {
    const { d } = this;
    let y = y0;
    const circuits = new Set<string>();
    const vus = new Set<string>();
    for (const n of bobines) {
      const nom = this.c.nomAuPlan(n);
      if (vus.has(nom)) continue;
      const lignes = this.c.contactsDe(n);
      // Plusieurs bobines côte à côte : chacune dit son nom au-dessus de ses contacts.
      if (vus.size && lignes.length) {
        d.texte(x, y, tenir(nom, l, 2.1, true), { taille: 2.1, gras: true });
        y += 2.5;
      }
      vus.add(nom);
      const place = Math.max(1, Math.floor((this.c.zone.hauteur - y) / 2.5));
      const montrees = lignes.length > place ? lignes.slice(0, place - 1) : lignes;
      for (const k of montrees) {
        if (k.bornes) {
          d.texte(x + 1.8, y, k.bornes[0], { taille: 1.6, couleur: GRIS_M, ancre: 'end' });
          d.texte(x + 7.8, y, k.bornes[1], { taille: 1.6, couleur: GRIS_M });
        }
        petitContact(d, x + 2.3, y - 0.7, k.puissance);
        if (!this.c.vueUnique) d.texte(x + 11.5, y, t('contact en {n}', { n: k.place }), { taille: 1.7 });
        d.contactsDeBobine.push(k.place);
        y += 2.5;
        if (k.circuit) circuits.add(k.circuit);
      }
      // Bas de la feuille atteint : dit, jamais tu.
      if (montrees.length < lignes.length) {
        d.texte(x, Math.min(y, this.c.zone.hauteur), `… + ${lignes.length - montrees.length}`, { taille: 1.7 });
        return y + 2.5;
      }
    }
    for (const titre of circuits)
      for (const ligne of couperLignes(titre, l, 1.9)) {
        if (y > this.c.zone.hauteur) return y;
        d.texte(x, y, tenir(ligne, l, 1.9), { taille: 1.9 });
        y += 2.35;
      }
    return y;
  }

  private inscrire(n: Noeud, x: number, y: number, largeur: number, nombre = 1, vue: 'contact' | 'bobine' = 'bobine'): void {
    const { d } = this;
    const entier = n.type === 'relais' && !this.c.repere(n);
    const rep = entier ? '' : this.c.repereDeLigne(n);
    let yl = y;
    if (rep) {
      d.texte(x, yl, tenir(rep, largeur, 2.3, true), { taille: 2.3, gras: true, ancre: 'end' });
      yl += 2.4;
    }
    const nom =
      n.type === 'relais' && n.proprietes.partie === 'bobine'
        ? t('bobine')
        : entier && this.c.repereDeLigne(n)
          ? this.c.nomAuPlan(n)
          : nomElement(n);
    const texte = nombre > 1 ? `${nombre} × ${nom}` : nom;
    const taille = tailleQuiTient(texte, largeur, 1.6);
    for (const l of couperLignes(texte, largeur, taille).slice(0, 3)) {
      d.texte(x, yl, tenir(l, largeur, taille), { taille, ancre: 'end' });
      yl += 2.1;
    }
    const renvoi = vue === 'contact' ? this.c.renvoi(n) : '';
    const place = this.c.aPlacer.has(n.id);
    const propose = place && n.proprietes[HORS_COFFRET] === undefined;
    for (const l of [
      ...(renvoi ? couperLignes(renvoi, largeur, 1.6) : []),
      ...(place ? couperLignes(t('dans le coffret'), largeur, 1.6) : []),
      propose ? t('proposé') : '',
    ].filter(Boolean)) {
      d.texte(x, yl, tenir(l, largeur, 1.6), { taille: 1.6, couleur: GRIS_M, ancre: 'end' });
      yl += 2;
    }
    if (place) d.zone(n.id, x - largeur, y - 2, largeur + 1, yl - y);
  }

  /** Contact à fermeture au repos, sur un fil vertical ; un interrupteur a le petit rond, un bouton son poussoir. */
  private contact(f: Fil, x: number, y: number, h: number, m: number, commande: 'interrupteur' | 'poussoir' | 'seul'): void {
    const { d } = this;
    d.fil(f, [x, y], [x, m - 2.6]);
    d.fil(f, [x, m + 2.4], [x, y + h]);
    d.ligne(x, m + 2.4, x - 2.1, m - 2.4, { e: 0.35 });
    if (commande === 'interrupteur') d.cercle(x, m - 2.6, 0.6);
    if (commande !== 'poussoir') return;
    d.ligne(x - 1.05, m, x - 4, m, { tirets: '0.8 0.5', e: 0.2 });
    d.ligne(x - 4, m - 1, x - 4, m + 1, { e: 0.3 });
    d.ligne(x - 4, m - 1, x - 3.3, m - 1, { e: 0.3 });
    d.ligne(x - 4, m + 1, x - 3.3, m + 1, { e: 0.3 });
  }

  /** Une commande : de la phase aux bobines, puis au neutre ; deux bornes autour de ce qui est dehors. */
  private commande(c: CommandeDeBobine, x0: number, f: Fil, retour: Fil, s: Segment, coffret: Coffret): void {
    const { d, bas, yBobine } = this;
    const x = x0 + TEXTE;
    const { etages } = c;
    const entre = etages.map((e, i) => e.dehors && !etages[i - 1]?.dehors);
    const sort = etages.map((e, i) => e.dehors && !etages[i + 1]?.dehors);
    const nb = [...entre, ...sort].filter(Boolean).length;
    const libre = yBobine - 8 - Y_HAUT;
    const hb = nb ? Math.min(6, libre / (nb + 3 * etages.length)) : 0;
    const h = etages.length ? Math.min(24, (libre - nb * hb) / etages.length) : 0;
    d.point(f, x, Y_HAUT);
    let y = Y_HAUT;
    const passer = (i: number, de: string, retour: boolean) => {
      let j = i;
      while (!entre[j]) j--;
      const noms: string[] = [];
      for (; etages[j]?.dehors; j++) noms.push(this.nomEtage(etages[j]!));
      d.fil(f, [x, y], [x, y + hb]);
      borne(
        d,
        coffret,
        'commande',
        x,
        y + hb / 2,
        { fil: f, de, vers: retour ? t('retour de {nom}', { nom: noms.join(' + ') }) : noms.join(' + '), lieu: this.lieu(x) },
        true,
      );
      y += hb;
    };
    etages.forEach((e, i) => {
      const avant = etages[i - 1];
      const apres = etages[i + 1];
      if (entre[i]) passer(i, avant ? this.c.nomAuPlan(avant.noeuds[0]!) : this.c.origine(s.amont, f), false);
      this.etage(e, x, y, h, f);
      y += h;
      if (sort[i])
        passer(
          i,
          apres
            ? this.c.nomAuPlan(apres.noeuds[0]!)
            : bobineNumerotee(c.bobines[0]!)
              ? t('{nom}, borne {n}', { nom: this.c.nomAuPlan(c.bobines[0]!), n: 'A1' })
              : this.c.nomAuPlan(c.bobines[0]!),
          true,
        );
    });

    // Bobines en parallèle : A1 vers la phase, A2 vers l'autre conducteur.
    const groupes = grouper(c.bobines);
    const xs = groupes.map((_, i) => x + i * TEXTE);
    const barre = yBobine - 6;
    d.fil(f, [x, y], [x, barre]);
    if (xs.length > 1) d.fil(f, [x, barre], [xs[xs.length - 1]!, barre]);
    groupes.forEach((tous, i) => {
      const xi = xs[i]!;
      if (xs.length > 1) d.point(f, xi, barre);
      d.fil(f, [xi, barre], [xi, yBobine - 2]);
      d.fil(retour, [xi, yBobine + 2], [xi, bas]);
      d.point(retour, xi, bas);
      const { type } = tous[0]!.proprietes;
      if (type === 'minuterie') commandeMinuterie(d, xi, yBobine, etages.some((e) => e.genre === 'boutons') ? t('boutons') : '');
      else bobine(d, xi, yBobine, bobineNumerotee(tous[0]!), type === 'telerupteur');
      this.inscrire(tous[0]!, xi - 4, yBobine - 1, i ? TEXTE - 8 : TEXTE - 5);
      if (tous.length > 1) d.texte(xi + 3.6, yBobine + 0.8, `${tous.length} ×`, { taille: 2.1, gras: true });
      for (const n of tous) this.noter(n, xi, this.c.placesBobines);
    });
  }

  /** « A1 : 3 × Bouton-poussoir », pour le plan des bornes. */
  private nomEtage(e: Etage): string {
    const rep = this.c.repereDeLigne(e.noeuds[0]!);
    const nom = nomElement(e.noeuds[0]!);
    const quoi = e.noeuds.length > 1 ? `${e.noeuds.length} × ${nom}` : nom;
    return rep ? t('{titre} : {nom}', { titre: rep, nom: quoi }) : quoi;
  }

  private etage(e: Etage, x: number, y: number, h: number, f: Fil): void {
    this.d.dans(`c:${e.noeuds[0]!.id}`, () => this.dessinerEtage(e, x, y, h, f));
  }

  /** Milieu d'un contact : au centre de sa place, ou là où l'électricien l'a fait glisser sur son fil. */
  private milieu(n: Noeud, x: number, y: number, h: number, l = 4): number {
    return this.d.glisser(`c:${n.id}`, this.c.nomAuPlan(n), y + h / 2, y + 3, y + h - 3, { x: x - 4.2, l: l + 1.4, haut: -3, h: 6 });
  }

  private dessinerEtage(e: Etage, x: number, y: number, h: number, f: Fil): void {
    const { d, c } = this;
    const largeur = TEXTE - 6.8;
    if (e.genre === 'contact') {
      const n = e.noeuds[0]!;
      const m = this.milieu(n, x, y, h);
      this.contact(f, x, y, h, m, n.type === 'interrupteur' ? 'interrupteur' : 'seul');
      const signe = n.type === 'relais' ? n.proprietes.type : null;
      if (signe === 'minuterie') cadreMinuterie(d, [x], m);
      else signeDeCommande(d, signe, x, m);
      const place = Math.max(0, largeurSigne(signe) - 2);
      // Contact d'un relais entier (minuterie…) : l'élément est déjà compté avec sa bobine, à côté.
      if (c.placesBobines.has(n.id)) c.places.set(n.id, this.lieu(x));
      else this.noter(n, x, c.places);
      this.inscrire(n, x - 5 - place, m - 1, largeur - place, 1, 'contact');
      return;
    }
    if (e.genre === 'boutons') {
      const nb = nbBoutons(e.noeuds);
      const m = this.milieu(e.noeuds[0]!, x, y, h, 4 + (nb - 1) * PAS_BOUTON);
      for (let i = 0; i < nb; i++) {
        const xi = x + i * PAS_BOUTON;
        this.contact(f, xi, y, h, m, 'poussoir');
        if (nb > 1) for (const yi of [y, y + h]) d.point(f, xi, yi);
      }
      if (nb > 1) for (const yi of [y, y + h]) d.fil(f, [x, yi], [x + (nb - 1) * PAS_BOUTON, yi]);
      this.inscrire(e.noeuds[0]!, x - 5, m - 1, largeur, nb === 1 ? e.noeuds.length : 1);
      e.noeuds.forEach((n, i) => this.noter(n, x + Math.min(i, nb - 1) * PAS_BOUTON, c.places));
      return;
    }
    const hi = h / e.noeuds.length;
    e.noeuds.forEach((n, i) => {
      const yi = y + i * hi;
      d.dans(`c:${n.id}`, () => {
        const m = this.milieu(n, x, yi, hi, 6);
        if (i === 0) this.vaEtVient(f, x, yi, hi, m, false);
        else if (i === e.noeuds.length - 1) this.vaEtVient(f, x, yi, hi, m, true);
        else this.permutateur(f, x, yi, hi, m);
        this.noter(n, x, c.places);
        this.inscrire(n, x - 6, m - 1, largeur - 1);
      });
    });
  }

  /** Va-et-vient : un commun (sans rond), deux bornes vers les navettes ; `fin` : retourné (commun en bas). */
  private vaEtVient(f: Fil, x: number, y: number, h: number, m: number, fin: boolean): void {
    const { d } = this;
    const s = fin ? -1 : 1;
    const [commun, navettes] = fin ? [y + h, y] : [y, y + h];
    d.fil(f, [x, commun], [x, m - s * 2.4]);
    for (const dx of [-2.5, 2.5]) d.fil(f, [x + dx, m + s * 2.4], [x + dx, navettes]);
    // Au repos, la lampe est éteinte : le premier touche une navette, le dernier l'autre.
    d.ligne(x, m - s * 2.4, x + (fin ? 2.5 : -2.5), m + s * 2.4, { e: 0.35 });
    for (const dx of [-2.5, 2.5]) d.cercle(x + dx, m + s * 2.4, 0.45);
  }

  /** Permutateur : il laisse passer les deux navettes, ou les croise (tirets : l'autre position). */
  private permutateur(f: Fil, x: number, y: number, h: number, m: number): void {
    const { d } = this;
    for (const dx of [-2.5, 2.5]) {
      d.fil(f, [x + dx, y], [x + dx, m - 2.4]);
      d.fil(f, [x + dx, m + 2.4], [x + dx, y + h]);
      d.ligne(x + dx, m - 2.4, x + dx, m + 2.4, { e: 0.35 });
      d.ligne(x + dx, m - 2.4, x - dx, m + 2.4, { e: 0.2, tirets: '0.7 0.5' });
      d.cercle(x + dx, m - 2.4, 0.45);
      d.cercle(x + dx, m + 2.4, 0.45);
    }
  }

  /** Montage pas dessiné : ce que c'est, pourquoi, et où le voir. Aucun fil. */
  private bloc(noeuds: readonly Noeud[], raison: Raison, x: number, l: number): void {
    const { d } = this;
    const y = Y_HAUT + 12;
    const textes: Record<Raison, string> = {
      domotique: t('Domotique : raccordement selon le module, voir le schéma unifilaire.'),
      montage: t('Montage pas dessiné ici : voir le schéma unifilaire.'),
      incomplet: t('Commande incomplète dans le schéma unifilaire.'),
      tension: t('Bobine en très basse tension : sa source n’est pas écrite dans le schéma unifilaire.'),
      phases: t('Circuit à plus de deux conducteurs : voir le schéma unifilaire.'),
    };
    d.rect(x + 1.5, y, l - 4, 26, { tirets: '1.2 0.8', e: 0.25 });
    let yl = y + 3.6;
    for (const s of couperLignes(textes[raison], l - 7, 1.9)) {
      d.texte(x + 3, yl, s, { taille: 1.9 });
      yl += 2.5;
    }
    // Il n'est pas dessiné en puissance : c'est ici qu'on peut encore dire qu'il est hors du coffret.
    const aDire = raison === 'phases' ? noeuds.find((n) => this.c.aPlacer.has(n.id)) : undefined;
    if (aDire) {
      const lignes = [t('dans le coffret'), ...(aDire.proprietes[HORS_COFFRET] === undefined ? [t('proposé')] : [])];
      lignes.forEach((s, i) => d.texte(x + 3, y + 21.5 + i * 2.1, s, { taille: 1.7, couleur: GRIS_M }));
      d.zone(aDire.id, x + 1.5, y + 19.5, l - 4, 6.5);
    }
    for (const n of noeuds) this.c.commandesDessinees.push(n.id);
  }
}
