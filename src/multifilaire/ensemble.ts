// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Multifilaire, vue d'ensemble (demande du 28/12/2026) : le schéma unifilaire en un seul dessin, avec tous ses fils. Du
// réseau au compteur, puis les différentiels, les disjoncteurs, les câbles et ce qu'ils alimentent, sans coupure ni
// renvoi. Se lit de haut en bas, comme les feuilles ; mêmes phases, mêmes repères.

import { couperLignes, type Page } from '../impression/pages';
import { t } from '../langues';
import { parcourir } from '../modele/arbre';
import type { DocumentUnipos, Noeud } from '../modele/types';
import { analyserSchema, estTableau, type Bus, type Colonne } from '../schema/structure';
import type { CircuitCouche } from './circuits';
import { reseauDe, type Fil } from './conducteurs';
import { DessinCommandes } from './commandes-dessin';
import {
  aLaTerre,
  besoin,
  Chantier,
  cleDepart,
  descendre,
  Dessinateur,
  lignesDe,
  nomCoffretCourt,
  nomDuCircuit,
  repartiteur,
  type Depart,
} from './feuilles';
import { toutCe } from './commandes';
import { decompte, inscriptions, nomElement } from './noms';
import { cable, GRIS_M, priseDeTerre, tailleQuiTient, Toile, type Conducteur, type TexteToile } from './toile';

export interface Ensemble {
  /** Dessin en mm, à partir de 0, 0. */
  svg: string;
  largeur: number;
  hauteur: number;
  /** Où commence chaque départ, du plus grand au plus petit : une page se coupe là. */
  debuts: number[];
  segments: Toile['segments'];
  points: Toile['points'];
  textes: TexteToile[];
  /** Appareils au bout de chaque départ, tels qu'ils sont raccordés. */
  circuits: { cle: string; x: number; y: number; rangs: readonly Fil[]; circuit: CircuitCouche }[];
  dessines: string[];
  blocs: string[];
  couverts: string[];
  /** Dessins des commandes du coffret. */
  commandes: Toile[];
}

/** Place des textes à gauche des fils, et espace entre deux fils : ceux des feuilles « Puissance ». */
const TEXTE = 19;
const PAS = 4.5;
const ENTRE_BARRES = 3.6;
/** À gauche du dessin : la prise de terre et son nom. */
const MARGE = 30;
const HAUT = 8;

const hauteurDe = (n: Noeud): number => (n.type === 'cable' ? 12 : n.type === 'differentiel' ? 23 : 20);

/** Un départ et tout ce qui est derrière lui. */
interface Bloc {
  p: Depart;
  cle: string;
  titre: string;
  fils: Fil[];
  terre: boolean;
  sous: Bloc[];
  lignes: Noeud[];
  sorties: Map<string, CircuitCouche>;
  /** Largeur de chaque sortie, puis du tout. */
  larges: number[];
  largeur: number;
}

class Vue {
  readonly d: Toile;
  readonly des: Dessinateur;
  readonly circuits: Ensemble['circuits'] = [];
  readonly debuts = new Set<number>();
  private readonly corps: string[] = [];
  bas = 0;
  /** Départs de chaque coffret : ce qui les commande est dessiné à part, coffret par coffret. */
  private plan: ReturnType<Chantier['ouvrir']> | null = null;
  constructor(
    readonly c: Chantier,
    readonly symboles: boolean,
    readonly sansCouleurs: boolean,
  ) {
    this.d = new Toile(!sansCouleurs);
    this.des = new Dessinateur(c, this.d, 1);
  }

  // ----- Mesurer -----

  bloc(col: Colonne, amont: readonly Noeud[]): Bloc {
    const { c } = this;
    const p = c.depart(col, amont);
    this.plan?.poses.push({ x: 0, depart: p });
    const nom = [c.reperes.get((p.col.pile[0] ?? p.col.racine).id)?.circuit, nomDuCircuit(p)].filter(Boolean).join(' : ');
    for (const n of p.pile) if (n.type === 'relais') c.circuits.set(n.id, nom);
    const premier = p.col.pile[0] ?? p.col.racine;
    const fils = besoin(c.passage(premier));
    const avant = [...amont, ...p.pile, ...(p.cable ? [p.cable] : []), ...(p.suite?.coffret ? [p.suite.proprietaire] : [])];
    const plan = this.plan;
    if (p.suite?.coffret) this.plan = c.ouvrir(p.suite, c.coffret(p.suite.proprietaire), [], false);
    const sous = p.suite?.colonnes.map((x) => this.bloc(x, avant)) ?? [];
    this.plan = plan;
    const lignes = p.col.sousBus?.boitier ? [p.col.sousBus.proprietaire] : lignesDe(p);
    const lettre = c.reperes.get(premier.id)?.circuit ?? '';
    const titre = [lettre, nomDuCircuit(p)].filter(Boolean).join(' : ');
    const terre = p.suite ? !p.cable || aLaTerre(p.cable) : !p.fini && (p.cable ? aLaTerre(p.cable) : lignes.length > 0);
    const cle = cleDepart(p);
    const sorties = new Map([...(this.symboles ? c.appareilsDe(p) : [])].map(([i, l]) => [this.cleSortie(p, i), l[0]!]));
    const nb = fils.length + (terre ? 1 : 0);
    const larges = p.sorties.map((_, i) => TEXTE + Math.max((nb - 1) * PAS + 8, (sorties.get(this.cleSortie(p, i))?.largeur ?? 0) + 3));
    const seul = TEXTE + (nb - 1) * PAS + 8;
    const largeur = Math.max(
      seul,
      larges.reduce((s, l) => s + l, 0),
      sous.reduce((s, b) => s + b.largeur, 0),
    );
    return { p, cle, titre, fils, terre, sous, lignes, sorties, larges, largeur };
  }

  private cleSortie(p: Depart, i: number): string {
    const contact = p.sorties[i]?.contacts.at(-1);
    return i ? `${cleDepart(p)}:${contact?.id ?? ''}` : cleDepart(p);
  }

  // ----- Dessiner -----

  /** Les barres d'une répartition et tous ses départs. `xs` : où arrivent ses fils ; `y` : d'où ils viennent. */
  bus(b: Bus, blocs: readonly Bloc[], x: number, y: number, xs: ReadonlyMap<Conducteur, number>, terreAGauche = false): void {
    const { d } = this;
    const fils = [...xs.keys()];
    const barres = new Map(fils.map((k, i) => [k, y + 4 + i * ENTRE_BARRES] as const));
    let fin = Math.max(...xs.values());
    let xi = x;
    for (const e of blocs) {
      const nb = e.fils.length + (e.terre ? 1 : 0);
      fin = Math.max(fin, xi + TEXTE + (nb - 1) * PAS);
      xi += e.largeur;
    }
    const debut = Math.min(...xs.values());
    for (const [k, yk] of barres) {
      if (k !== 'PE' || !terreAGauche) {
        d.fil(k, [xs.get(k)!, y], [xs.get(k)!, yk]);
        d.point(k, xs.get(k)!, yk);
      }
      d.fil(k, [debut, yk], [fin, yk]);
      d.texte(debut - 1.5, k === 'PE' && terreAGauche ? yk + 2.3 : yk + 0.75, k, { taille: 2.1, gras: true, ancre: 'end' });
    }
    if (repartiteur(b.proprietaire)) {
      const ys = [...barres].filter(([k]) => k !== 'PE').map(([, v]) => v);
      this.des.cadreBarres(b.proprietaire, debut - 1, fin + 1, Math.min(...ys), Math.max(...ys), true, true);
    }
    xi = x;
    for (const e of blocs) {
      this.debuts.add(xi);
      this.depart(e, xi, barres);
      xi += e.largeur;
    }
  }

  private depart(b: Bloc, x: number, barres: ReadonlyMap<Conducteur, number>): void {
    const { c, d, des } = this;
    const { p } = b;
    const x0 = x + TEXTE;
    const xs = new Map(b.fils.filter((k) => barres.has(k)).map((k, i) => [k, x0 + i * PAS] as const));
    const xPe = x0 + b.fils.length * PAS;
    let y = Math.max(...barres.values()) + 4;
    for (const [k, xk] of xs) {
      d.fil(k, [xk, barres.get(k)!], [xk, y]);
      d.point(k, xk, barres.get(k)!);
    }
    const hautPe = barres.get('PE');
    const terre = b.terre && hautPe !== undefined;
    if (terre) d.point('PE', xPe, hautPe);
    const finirTerre = (yk: number) => terre && d.fil('PE', [xPe, hautPe], [xPe, yk]);
    for (const n of p.horsPile) c.couverts.push(n.id);
    for (const n of p.pile) {
      des.appareil(n, xs, y, hauteurDe(n), TEXTE);
      y += hauteurDe(n);
    }
    const dernier = p.pile.at(-1);
    let sortis = (dernier ? c.passage(dernier).sortie : b.fils).filter((k) => xs.has(k));

    // Ce que commandent des appareils du coffret : chacun sa colonne, prise sur de petites barres.
    const colonnes: { x: number; xs: Map<Fil, number> }[] = [];
    let g = x;
    p.sorties.forEach((_, i) => {
      colonnes.push({
        x: g,
        xs: i ? new Map(sortis.map((k) => [k, g + TEXTE + b.fils.indexOf(k) * PAS])) : new Map(sortis.map((k) => [k, xs.get(k)!])),
      });
      g += b.larges[i]!;
    });
    const terres = [xPe];
    if (colonnes.length > 1) {
      const petites = [...sortis, ...(terre ? (['PE'] as const) : [])];
      const y0 = y;
      petites.forEach((k, i) => {
        const yk = y0 + 3 + i * ENTRE_BARRES;
        const place = (q: (typeof colonnes)[number]) => (k === 'PE' ? q.x + xPe - x : q.xs.get(k)!);
        if (k !== 'PE') d.fil(k, [xs.get(k)!, y0], [xs.get(k)!, yk]);
        d.fil(k, [place(colonnes[0]!), yk], [place(colonnes.at(-1)!), yk]);
        for (const q of colonnes) {
          d.point(k, place(q), yk);
          if (k !== 'PE') d.fil(k, [place(q), yk], [place(q), y0 + 6 + petites.length * ENTRE_BARRES]);
        }
        if (k === 'PE') {
          finirTerre(yk);
          terres[0] = yk;
        }
      });
      y = y0 + 6 + petites.length * ENTRE_BARRES;
    }

    if (p.cable && !p.sorties.some((s) => s.contacts.length)) y = this.cable(p.cable, xs, terre ? xPe : null, y);
    if (p.cable) sortis = c.passage(p.cable).sortie.filter((k) => xs.has(k));
    if (p.suite) {
      const suite = p.suite;
      const suivants = c.passage(suite.proprietaire).sortie.filter((k) => xs.has(k));
      const arrivent = new Map<Conducteur, number>(suivants.map((k) => [k, xs.get(k)!]));
      if (terre) arrivent.set('PE', xPe);
      finirTerre(y);
      if (suite.tableau) {
        c.couverts.push(suite.proprietaire.id);
        d.ligne(x + 1, y + 1.5, x + b.largeur - 1, y + 1.5, { tirets: '3 1.2', e: 0.2 });
        d.texte(xPe + 4, y + 0.4, nomCoffretCourt(suite.proprietaire), { taille: 2.6, gras: true });
        for (const k of suivants) d.fil(k, [xs.get(k)!, y], [xs.get(k)!, y + 3]);
        if (terre) d.fil('PE', [xPe, y], [xPe, y + 3]);
        y += 3;
      }
      for (const n of suite.terre) parcourir(n, (e) => void c.couverts.push(e.id));
      this.bus(suite, b.sous, x, y, arrivent);
      return;
    }
    for (const n of b.lignes) parcourir(n, (e) => void c.couverts.push(e.id));
    if (p.fini) {
      // Il n'alimente que des bobines : elles sont dessinées à droite, avec leurs boutons.
      if (p.commandes.length) for (const [, xk] of [...xs].filter(([k]) => sortis.includes(k))) d.fleche(xk, y + 2, 'bas');
      let yt = this.ecrire(b.titre, x + 1, y + 6, b.largeur - 2, 2.5, true);
      if (p.commandes.length) yt = this.ecrire(t('voir Commande, à droite'), x + 1, yt, b.largeur - 2, 2, false);
      this.bas = Math.max(this.bas, yt);
      return;
    }

    colonnes.forEach((q, i) => {
      const s = p.sorties[i]!;
      const xt = q.x + (xPe - x);
      let yi = y;
      for (const n of s.contacts) {
        des.appareil(n, q.xs, yi, 20, TEXTE, true);
        yi += 20;
      }
      if (colonnes.length > 1 || s.contacts.length) {
        if (p.cable && !i) yi = this.cable(p.cable, q.xs, terre ? xt : null, yi);
        if (terre) d.fil('PE', [xt, colonnes.length > 1 ? terres[0]! : hautPe], [xt, yi]);
      } else finirTerre(yi);
      this.fin(b, q, i, xt, yi, sortis, terre);
    });
    if (!colonnes.length) finirTerre(y);
  }

  private cable(n: Noeud, xs: Map<Fil, number>, xPe: number | null, y: number): number {
    this.des.appareil(n, xs, y, hauteurDe(n), TEXTE);
    const pos = [...xs].filter(([k]) => this.c.passage(n).sortie.includes(k)).map(([, x]) => x);
    if (xPe !== null) cable(this.d, [...pos, xPe], y + hauteurDe(n) / 2);
    return y + hauteurDe(n);
  }

  /** Un texte sur plusieurs lignes, plus petit s'il a un mot trop long ; rend la hauteur de la ligne suivante. */
  private ecrire(
    texte: string,
    x: number,
    y: number,
    l: number,
    taille: number,
    gras: boolean,
    max = 3,
    ancre: 'start' | 'middle' = 'start',
  ): number {
    if (!texte) return y;
    const v = tailleQuiTient(texte, l / (gras ? 1.08 : 1), taille);
    const lignes = couperLignes(texte, l, v, gras).slice(0, max);
    lignes.forEach((s, i) => this.d.texte(x, y + i * v * 1.25, s, { taille: v, gras, ancre }));
    return y + lignes.length * v * 1.25;
  }

  /** Au bout du câble : le nom du circuit, et ses appareils (dessinés, ou écrits). */
  private fin(
    b: Bloc,
    q: { x: number; xs: Map<Fil, number> },
    i: number,
    xPe: number,
    y: number,
    sortis: readonly Fil[],
    terre: boolean,
  ): void {
    const { d } = this;
    const s = b.p.sorties[i]!;
    const circuit = b.sorties.get(this.cleSortie(b.p, i));
    const nom = i ? this.c.nomAuPlan(s.contacts.at(-1) ?? b.p.col.racine) : b.titre;
    if (circuit) {
      const yt = this.ecrire(nom, q.x + 1, y + 3, TEXTE - 4, 2.3, true, 5);
      if (!circuit.feuille.feuille.elements.length) {
        // Rien que des cadres (« selon la notice ») : les fils entrent dans le premier, sans dire à quelle borne.
        const fils = [...sortis.map((k) => [k, q.xs.get(k)!] as const), ...(terre ? [['PE', xPe] as const] : [])];
        const bord = Math.max(...fils.map(([, xk]) => xk)) + PAS;
        fils.forEach(([k, xk], j) => {
          const yk = y + 2 + j * 1.9;
          d.fil(k, [xk, y], [xk, yk], [bord, yk]);
        });
      }
      this.corps.push(`<g transform="translate(${q.x + TEXTE} ${y})">${circuit.svg}</g>`);
      this.circuits.push({ cle: this.cleSortie(b.p, i), x: q.x + TEXTE, y, rangs: b.fils, circuit });
      this.bas = Math.max(this.bas, y + circuit.hauteur, yt);
      return;
    }
    const tous = [...sortis.map((k) => [k, q.xs.get(k)!] as const), ...(terre ? [['PE', xPe] as const] : [])];
    for (const [k, xk] of tous) {
      d.fil(k, [xk, y], [xk, y + 3]);
      d.fleche(xk, y + 5, 'bas');
    }
    // Sans les appareils : au milieu, sous les fils, dans la largeur d'un départ à deux fils (le plus étroit). Avec eux,
    // les voisins écrivent à gauche de leur dessin : pareil ici.
    const ancre = this.symboles ? 'start' : 'middle';
    const l = this.symboles ? b.larges[i]! - 2 : TEXTE + PAS + 6;
    const xt = this.symboles ? q.x + 1 : (Math.min(...tous.map(([, v]) => v)) + Math.max(...tous.map(([, v]) => v))) / 2;
    let yt = this.ecrire(nom, xt, y + 9, l, 2.5, true, undefined, ancre);
    // Le nom du circuit suffit ; sans lui, ce qui y est raccordé.
    const noms = !i && nomDuCircuit(b.p) ? [] : decompte(toutCe(s.noeuds).filter((e) => e.type !== 'cable' && e.type !== 'texte-libre'));
    for (const [quoi, nb] of noms) yt = this.ecrire(nb > 1 ? `${nb} × ${quoi}` : quoi, xt, yt, l, 2, false, undefined, ancre);
    this.bas = Math.max(this.bas, yt);
  }

  /** Du réseau à la première répartition. Rend la largeur prise. */
  arrivee(chaine: readonly Noeud[], b: Bus | null, terres: readonly Noeud[], commandes: Depart['commandes'], x: number): number {
    const { c, d, des } = this;
    if (b) {
      this.plan = c.ouvrir(b, c.coffret(b.tableau ? b.proprietaire : (chaine.findLast(estTableau) ?? null)), [], false);
      this.plan.commandes = [...commandes];
    }
    const x0 = x + MARGE + TEXTE;
    const xs = new Map(c.reseau.map((k, i) => [k, x0 + i * PAS] as const));
    const reseau = c.doc.infos.reseau;
    d.texte(x0 - 4, HAUT + 0.5, reseau.tension, { taille: 2.6, gras: true, ancre: 'end' });
    if (reseau.schemaTerre)
      d.texte(x0 - 4, HAUT + 4, t('Schéma de terre : {schemaTerre}', { schemaTerre: reseau.schemaTerre }), { taille: 2, ancre: 'end' });
    let y = HAUT + 6;
    for (const [k, xk] of xs) {
      d.texte(xk, HAUT, k, { taille: 2.4, gras: true, ancre: 'middle' });
      d.fil(k, [xk, HAUT + 1], [xk, y]);
    }
    for (const n of chaine) {
      if (!estTableau(n)) {
        des.appareil(n, xs, y, hauteurDe(n), TEXTE + MARGE - 4);
        y += hauteurDe(n);
        continue;
      }
      c.couverts.push(n.id);
      for (const k of c.passage(n).sortie) d.fil(k, [xs.get(k)!, y], [xs.get(k)!, y + 6]);
      d.ligne(x, y + 3, x0 + 60, y + 3, { tirets: '3 1.2', e: 0.2 });
      d.texte(x + 1, y + 2, nomCoffretCourt(n), { taille: 2.6, gras: true });
      y += 6;
    }
    if (!b) {
      this.bas = Math.max(this.bas, y);
      return MARGE + TEXTE + 30;
    }
    const amont = [...chaine, ...(b.tableau ? [b.proprietaire] : [])];
    const blocs = b.colonnes.map((k) => this.bloc(k, amont));
    const fils = c.passage(b.proprietaire).sortie.filter((k) => xs.has(k));
    const arrivent = new Map<Conducteur, number>(fils.map((k) => [k, xs.get(k)!]));
    if (b.tableau) {
      c.couverts.push(b.proprietaire.id);
      for (const k of fils) d.fil(k, [xs.get(k)!, y], [xs.get(k)!, y + 5]);
      d.ligne(x, y + 3, x + MARGE + blocs.reduce((s, e) => s + e.largeur, 0), y + 3, { tirets: '3 1.2', e: 0.2 });
      d.texte(x + 1, y + 2, nomCoffretCourt(b.proprietaire), { taille: 2.6, gras: true });
      y += 5;
    }
    // La terre : sa barre part de la prise de terre, à gauche.
    const yPe = y + 4 + fils.length * ENTRE_BARRES;
    this.terres(terres, x, yPe, x0);
    // Le vert-jaune n'arrive pas du réseau : il entre par la gauche, à la hauteur de sa barre.
    arrivent.set('PE', x0);
    this.bus(b, blocs, x + MARGE, y, arrivent, true);
    this.bas = Math.max(this.bas, yPe + 40);
    return (
      MARGE +
      Math.max(
        TEXTE + 30,
        blocs.reduce((s, e) => s + e.largeur, 0),
      ) +
      10
    );
  }

  private terres(terres: readonly Noeud[], x: number, y: number, x0: number): void {
    const { c, d } = this;
    const noms: string[] = [];
    let prise = false;
    for (const racine of terres)
      parcourir(racine, (n) => {
        c.couverts.push(n.id);
        if (n.type === 'terre') prise = true;
        noms.push([nomElement(n), ...inscriptions(n)].join(' '));
      });
    if (!terres.length) return;
    d.fil('PE', [x0, y], [x + 8, y], [x + 8, y + 12]);
    if (prise) priseDeTerre(d, x + 8, y + 12);
    let yt = y + 21;
    for (const s of noms.flatMap((v) => couperLignes(v, MARGE - 4, 1.9)).slice(0, 12)) {
      d.texte(x + 1, yt, s, { taille: 1.9, couleur: GRIS_M });
      yt += 2.4;
    }
  }

  /** Bobines, boutons et modules : à droite, coffret par coffret. Rend la largeur prise. */
  commandes(x0: number): number {
    const { c } = this;
    c.repartirCommandes();
    let x = x0;
    for (const f of c.feuillesCommandes) {
      const toile = new Toile(!this.sansCouleurs);
      new DessinCommandes(c, toile, 1).feuille(f);
      const l = Math.max(...f.segments.map((s) => s.fin), 60) + 10;
      const nom = f.coffret.tableau ? nomCoffretCourt(f.coffret.tableau) : '';
      this.d.texte(x + 8, HAUT, nom ? t('{titre} : {nom}', { titre: t('Commande'), nom }) : t('Commande'), { taille: 3.2, gras: true });
      this.corps.push(`<g transform="translate(${x} ${HAUT})">${toile.svg()}</g>`);
      this.commandesDessinees.push({ x, toile });
      this.debuts.add(x);
      const fonds = [...toile.segments.map((s) => Math.max(s.y1, s.y2)), ...toile.textes.map((e) => e.y + e.h)];
      this.bas = Math.max(this.bas, HAUT + Math.max(0, ...fonds));
      x += l;
    }
    return x - x0;
  }
  readonly commandesDessinees: { x: number; toile: Toile }[] = [];

  svg(): string {
    return this.d.svg() + this.corps.join('');
  }
}

/** Toute l'installation en un seul dessin ; null : la tension du dossier ne dit pas quels conducteurs arrivent. */
export function schemaEnsemble(doc: DocumentUnipos, symboles = doc.multifilaire?.avecSymboles === true): Ensemble | null {
  const reseau = reseauDe(doc.infos.reseau.tension);
  if (!reseau) return null;
  const c = new Chantier(doc, reseau, { x: 0, y: 0, largeur: 1e6, hauteur: 110 });
  c.vueUnique = true;
  const v = new Vue(c, symboles, doc.multifilaire?.sansCouleurs === true);
  let x = 0;
  for (const a of analyserSchema(doc.schema)) {
    const toute = [...a.chaine];
    const terres: Noeud[] = [];
    const bus = descendre(toute, a.bus, terres);
    const { reste, retires, commandes } = c.extraire(toute, !bus);
    for (const n of retires) c.couverts.push(n.id);
    x += v.arrivee(reste, bus, [...terres, ...(bus?.terre ?? [])], commandes, x);
  }
  x += v.commandes(x);
  return {
    svg: v.svg(),
    largeur: x,
    hauteur: v.bas + 6,
    debuts: [...v.debuts],
    segments: v.d.segments,
    points: v.d.points,
    textes: v.d.textes,
    circuits: v.circuits,
    dessines: c.circuitsDessines.dessines,
    blocs: c.circuitsDessines.blocs,
    couverts: c.couverts,
    commandes: v.commandesDessinees.map((k) => k.toile),
  };
}

const MARGE_PAGE = 10;

/** Toute l'installation sur une seule grande page, à l'échelle : à agrandir à l'écran, ou à faire imprimer en grand. */
export function pageEnsemble(e: Ensemble): Page {
  const [l, h] = [e.largeur + 2 * MARGE_PAGE, e.hauteur + 2 * MARGE_PAGE];
  return {
    genre: 'multifilaire',
    largeur: l,
    hauteur: h,
    svg:
      `<svg xmlns="http://www.w3.org/2000/svg" width="${l}mm" height="${h}mm" viewBox="0 0 ${l} ${h}" font-family="Arial, sans-serif">` +
      `<rect width="${l}" height="${h}" fill="#ffffff"/><g transform="translate(${MARGE_PAGE} ${MARGE_PAGE})">${e.svg}</g></svg>`,
  };
}
