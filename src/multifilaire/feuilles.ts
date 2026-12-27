// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Schéma multifilaire : les feuilles du coffret, tirées de l'unifilaire. Première feuille : l'arrivée.
// Ensuite, « Puissance » : chaque répartition a ses feuilles, jeu de barres en haut (un trait par
// conducteur), départs côte à côte, bornes X1 et câbles en bas, sous la limite du coffret. Puis
// « Commande » (bobines et ce qui les commande, bornes X2) et le plan des bornes de chaque coffret.
// Colonnes 0 à 9 ; un renvoi « 3.5 » veut dire feuille 3, colonne 5. Les repères sont ceux de
// l'unifilaire (A, D1, KM1).
// Les mêmes feuilles servent à l'écran et à l'impression.

import { couperLignes, tenir } from '../impression/pages';
import { deuxPoints, t } from '../langues';
import { largeurEm } from '../symboles/largeurs';
import { parcourir } from '../modele/arbre';
import { nomCoffret } from '../modele/coffrets';
import { proprietesCompletes, typeElement } from '../modele/elements';
import { numeroter, numerosDifferentiels, reperesRelais, type Repere } from '../modele/numerotation';
import type { AjoutMultifilaire, DocumentUnipos, Noeud, RetouchesMultifilaire } from '../modele/types';
import { analyserSchema, estTableau, type Bus, type Colonne } from '../schema/structure';
import {
  A_POLES,
  actifsDuCable,
  conducteurs,
  ecrireFils,
  estBobine,
  contactNumerote,
  estContact,
  estPhase,
  FILS,
  reseauDe,
  type Fil,
  type Passage,
  glissements,
} from './conducteurs';
import { borne, dessinerPlan, nouveauCoffret, planDesBornes, type Coffret } from './bornes';
import {
  analyserLignes,
  commandesDeColonne,
  estDehors,
  HORS_COFFRET,
  placeAuChoix,
  surDeuxFils,
  toutCe,
  type Commande,
  type Sortie,
} from './commandes';
import {
  bobinesParFeuille,
  cleCommande,
  clesCommande,
  DessinCommandes,
  grouper,
  largeurCommande,
  type FeuilleCommande,
  type Segment,
} from './commandes-dessin';
import { inscriptions, nomElement } from './noms';
import { retouchesDe } from './retouches';
import {
  ALERTE,
  cable,
  cadreMinuterie,
  GRIS_M,
  HAUTEUR_POLE,
  liaisonPoles,
  pole,
  largeurSigne,
  priseDeTerre,
  signeDeCommande,
  tailleQuiTient,
  Toile,
  tore,
  type ObjetToile,
  type PrisePhase,
  type SorteContact,
  type TexteToile,
} from './toile';

export interface ZoneFeuille {
  x: number;
  y: number;
  largeur: number;
  hauteur: number;
}

export interface FeuilleMulti {
  titre: string;
  /** Dessin en mm, dans le repère de la page. */
  svg: string;
  textes: TexteToile[];
  segments: Toile['segments'];
  points: Toile['points'];
  bornes: Toile['bornes'];
  bobines: Toile['bobines'];
  contactsDeBobine: string[];
  rangsDePlan: string[];
  limite?: number;
  /** Ce qui se prend à la souris pour modifier la feuille, et les inscriptions cachées à la main. */
  objets: ObjetToile[];
  caches: TexteToile[];
  /** Phases qui se glissent d'une barre à l'autre. */
  prises: PrisePhase[];
}

export interface Multifilaire {
  /** Conducteurs actifs du réseau ; null : la tension du dossier ne le dit pas (aucune feuille). */
  reseau: Fil[] | null;
  feuilles: FeuilleMulti[];
  /** Ce qui ne va pas ensemble dans le schéma (pôles, câbles), en toutes lettres. */
  alertes: string[];
  /** Éléments du schéma représentés : chacun une seule fois. */
  couverts: string[];
  /** Éléments dessinés sur les feuilles « Commande ». */
  commandes: string[];
  /** Appareils dont l'électricien peut dire s'ils sont dans le coffret ou dehors. */
  aPlacer: Set<string>;
  passages: Map<string, Passage>;
  /** Notes ajoutées à la main dont le départ n'existe plus : gardées, mais pas dessinées. */
  sansPlace: AjoutMultifilaire[];
}

// ----- Mise en feuilles -----

/** Un départ : ses appareils de haut en bas, puis son câble, ou un renvoi vers sa propre répartition. */
interface Depart {
  col: Colonne;
  /** Appareils et câbles intermédiaires. */
  pile: Noeud[];
  /** Câble qui sort du coffret, en bas de la feuille. */
  cable: Noeud | null;
  /** Ce qui suit ce câble (thermostat et relais, autres câbles…) : hors du coffret, donc pas dessiné dedans. */
  dehors: readonly Noeud[] | null;
  /** Répartition dessinée sur ses propres feuilles. */
  suite: Bus | null;
  /** Ce qui sort en bas : le circuit tel quel, puis un départ par appareil commandé (télérupteur…). */
  sorties: (Sortie & { largeur: number })[];
  /** Bobines de ce départ et ce qui les commande : sur les feuilles « Commande ». */
  commandes: PoseCommande[];
  /** Éléments de la colonne qui sont sur la feuille « Commande ». */
  horsPile: Noeud[];
  /** Rien ne sort du coffret par ici : le circuit ne sert qu'à la commande. */
  fini: boolean;
  largeur: number;
}

interface PoseCommande {
  c: Commande;
  fils: Fil[];
  /** Appareils d'où viennent les conducteurs, de haut en bas. */
  amont: Noeud[];
}

/** Plusieurs départs derrière un même appareil (différentiel et ses disjoncteurs). */
interface Groupe {
  tete: Depart;
  pile: Noeud[];
  bus: Bus;
  departs: Depart[];
  largeurMin: number;
}

/** Un contact dessiné sous sa bobine. */
interface ContactDeBobine {
  bornes: [string, string] | null;
  /** Feuille.colonne. */
  place: string;
  circuit: string;
  puissance: boolean;
}

interface Pose {
  x: number;
  depart?: Depart;
  groupe?: Groupe;
  /** Départs du groupe posés sur cette feuille. */
  departs?: { x: number; depart: Depart }[];
  /** Le groupe a commencé sur une feuille d'avant, ou continue sur la suivante. */
  avant?: boolean;
  apres?: boolean;
}

interface FeuillePlan {
  bus: Bus;
  coffret: Coffret;
  terres: Noeud[];
  poses: Pose[];
  suiteAvant: boolean;
  suiteApres: boolean;
  numero: number;
  /** Feuille d'arrivée : bobines trouvées dans la chaîne d'alimentation. */
  commandes?: PoseCommande[];
}

/** Clé d'un départ pour les retouches : l'élément qui le commence. */
const cleDepart = (d: Depart): string => `d:${d.col.racine.id}`;
const departsDe = (p: Pose): Depart[] => (p.depart ? [p.depart] : p.departs!.map((x) => x.depart));

const GAUCHE = 12;
const TEXTE = 19;
const PAS = 4.5;
const LARGEUR_MIN = 31;
const ENTRE_BARRES = 3.6;

/** Nombre de conducteurs dessinés pour un départ. */
const besoin = (p: Passage): Fil[] => FILS.filter((f) => p.coupes.includes(f) || p.sortie.includes(f));

export class Chantier {
  readonly passages: Map<string, Passage>;
  readonly reperes: Map<string, Repere>;
  readonly differentiels: Map<string, string>;
  readonly relais: Map<string, string>;
  readonly couverts: string[] = [];
  /** Éléments dessinés sur les feuilles « Commande ». */
  readonly commandesDessinees: string[] = [];
  readonly alertes: string[] = [];
  readonly feuilles: FeuillePlan[] = [];
  /** Où commence la répartition d'un élément : feuille et colonne. */
  readonly debuts = new Map<string, string>();
  /** Où est dessiné chaque appareil. */
  readonly places = new Map<string, string>();
  /** Où est dessinée la bobine d'un relais (son contact est dans `places`). */
  readonly placesBobines = new Map<string, string>();
  /** Télérupteurs, horloges… des lignes : l'électricien peut dire s'ils sont dans le coffret. */
  readonly aPlacer = new Set<string>();
  /** Circuit que ferme chaque contact posé dans une colonne (« H : Boiler »), écrit sous sa bobine. */
  readonly circuits = new Map<string, string>();
  readonly coffrets: Coffret[] = [];
  /** Où commencent les commandes d'un circuit (feuille et colonne). */
  readonly commandes = new Map<string, string>();
  readonly feuillesCommandes: FeuilleCommande[] = [];
  /** Ce que l'électricien a changé à la main. */
  readonly retouches: RetouchesMultifilaire;
  readonly coupures: ReadonlySet<string>;
  /** Place vide réellement laissée devant chaque départ. */
  readonly ecartsPoses = new Map<string, number>();

  constructor(
    readonly doc: DocumentUnipos,
    readonly reseau: Fil[],
    readonly zone: ZoneFeuille,
  ) {
    this.retouches = retouchesDe(doc);
    this.coupures = new Set(this.retouches.coupures);
    this.passages = conducteurs(doc.schema, reseau);
    this.reperes = numeroter(doc.schema);
    this.differentiels = numerosDifferentiels(doc.schema);
    this.relais = reperesRelais(doc.schema);
  }

  coffret(tableau: Noeud | null): Coffret {
    const c = nouveauCoffret(tableau, this.doc.multifilaire?.borniers === true);
    this.coffrets.push(c);
    return c;
  }

  passage(n: Noeud): Passage {
    return this.passages.get(n.id)!;
  }

  colonneDe(x: number): number {
    return Math.max(0, Math.min(9, Math.floor((x / this.zone.largeur) * 10)));
  }

  /** Repère d'un appareil : numéro du différentiel, du contacteur, ou lettre du circuit. */
  repere(n: Noeud): string {
    const r = this.reperes.get(n.id);
    return (
      this.differentiels.get(n.id) ??
      this.relais.get(n.id) ??
      (String(n.proprietes.repere ?? '').trim() || (r?.porteLettre ? (r.circuit ?? '') : ''))
    );
  }

  /** Repère d'un élément d'une ligne : le sien, sinon le numéro de l'unifilaire et du plan (A1). */
  repereDeLigne(n: Noeud): string {
    const r = this.reperes.get(n.id);
    return this.repere(n) || (r?.circuit && r.numero ? `${r.circuit}${r.numero}` : '');
  }

  /** Nom d'un appareil au plan des bornes : « KM1 », « Télérupteur A1 » (A1 seul se lirait comme la borne d'une bobine). */
  nomAuPlan(n: Noeud): string {
    const r = this.reperes.get(n.id);
    if (this.repere(n)) return this.repere(n);
    const ou = r?.numero ? this.repereDeLigne(n) : (r?.circuit ?? '');
    return A_POLES.has(n.type) && ou ? ou : [nomElement(n), ou].filter(Boolean).join(' ');
  }

  /** Les parties d'un même contacteur, relais ou télérupteur : l'élément, et ceux qui portent son repère. */
  private partiesDe(n: Noeud): Noeud[] {
    const rep = String(n.proprietes.repere ?? '').trim();
    const l: Noeud[] = [];
    if (n.type === 'relais')
      parcourir(this.doc.schema, (x) => {
        if (x.type === 'relais' && (x.id === n.id || (rep && String(x.proprietes.repere ?? '').trim() === rep))) l.push(x);
      });
    return l;
  }

  /** À côté d'un contact : où est dessinée sa bobine. */
  renvoi(contact: Noeud): string {
    const ou = this.partiesDe(contact).flatMap((x) => this.placesBobines.get(x.id) ?? []);
    return ou.length ? t('bobine en {v}', { v: ou.join(', ') }) : '';
  }

  /** Les contacts d'une bobine, pôle par pôle : numéros de bornes, place, et le circuit qu'ils ferment. */
  contactsDe(bobine: Noeud): ContactDeBobine[] {
    return this.partiesDe(bobine).flatMap((x): ContactDeBobine[] => {
      const place = x.proprietes.partie === 'bobine' ? undefined : this.places.get(x.id);
      if (!place) return [];
      const circuit = this.circuits.get(x.id) ?? '';
      const puissance = x.proprietes.type === 'contacteur';
      const { coupes } = this.passage(x);
      if (!contactNumerote(x)) return [{ bornes: null, place, circuit, puissance }];
      let phase = 0;
      return coupes.map((f, i) => {
        const bornes: [string, string] = f === 'N' ? ['N', 'N'] : [String(2 * phase + 1), String(2 * phase + 2)];
        if (f !== 'N') phase++;
        return { bornes, place, circuit: i ? '' : circuit, puissance };
      });
    });
  }

  /** Appareil et borne d'où sort ce conducteur (« A, borne 2 ») ; aucun ne le coupe : le conducteur lui-même. */
  origine(amont: readonly Noeud[], f: Fil): string {
    for (const n of [...amont].reverse()) {
      // Avant ce coffret : le fil y arrive par ses barres.
      if (estTableau(n)) return f;
      const { coupes } = this.passage(n);
      if (!(A_POLES.has(n.type) || estContact(n)) || !coupes.includes(f)) continue;
      if (!A_POLES.has(n.type) && !contactNumerote(n)) return this.nomAuPlan(n);
      return t('{nom}, borne {n}', { nom: this.nomAuPlan(n), n: f === 'N' ? 'N' : 2 * coupes.filter(estPhase).indexOf(f) + 2 });
    }
    return f;
  }

  /**
   * Bobines de la colonne : elles vont sur la feuille « Commande ». `fini` : il n'y a rien derrière les
   * dernières, donc les contacts juste au-dessus d'elles (horloge…) ne servent qu'à les commander. `cote` : bobines
   * côte à côte en haut de la colonne. `amont` : appareils d'avant cette colonne.
   */
  extraire(
    pile: readonly Noeud[],
    fini: boolean,
    amont: readonly Noeud[] = [],
    cote: readonly Noeud[] = [],
  ): { reste: Noeud[]; commandes: PoseCommande[]; retires: Noeud[] } {
    const reste: Noeud[] = [];
    const commandes: PoseCommande[] = [];
    const retires: Noeud[] = [];
    // Où commencent les bobines qui finissent la colonne, et les contacts qui ne servent qu'à elles.
    let bobines = pile.length;
    while (bobines > 0 && estBobine(pile[bobines - 1]!)) bobines--;
    const dernieres = [...pile.slice(bobines), ...cote];
    let contacts = bobines;
    if (fini && dernieres.length) while (contacts > 0 && estContact(pile[contacts - 1]!)) contacts--;
    const noter = (cs: readonly Noeud[], bs: readonly Noeud[]) => {
      const fils = this.passage(bs[0]!).entree;
      for (const c of commandesDeColonne(cs, bs)) commandes.push({ c: surDeuxFils(c, fils.length), fils, amont: [...amont, ...reste] });
      retires.push(...cs, ...bs);
    };
    for (const n of pile.slice(0, contacts))
      if (estBobine(n)) noter([], [n]);
      else reste.push(n);
    if (dernieres.length) noter(pile.slice(contacts, bobines), dernieres);
    return { reste, commandes, retires };
  }

  /** Nom d'un élément pour un message : son repère, sinon la lettre de son circuit, sinon son type. */
  nommer(n: Noeud): string {
    return this.repere(n) || this.reperes.get(n.id)?.circuit || t(typeElement(n.type)?.nom ?? n.type);
  }

  /** `amont` : appareils d'où vient ce départ, avant sa colonne ; le tableau y marque l'entrée d'un coffret. */
  depart(col: Colonne, amont: readonly Noeud[]): Depart {
    let pile = [...col.pile];
    const suite = suiteDe(col);
    // Répartition qui n'a pas de feuille à elle : des bobines côte à côte, ou ce qu'un câble alimente dehors.
    const absorbe = col.sousBus && !col.sousBus.boitier && !suite ? col.sousBus : null;
    const cote = absorbe && !pile.some((n) => n.type === 'cable') ? absorbe.colonnes.flatMap((x) => x.pile) : [];
    const dernier = pile[pile.length - 1];
    let cable = dernier?.type === 'cable' ? dernier : null;
    let dehors: readonly Noeud[] | null = cable && absorbe ? cable.enfants : null;
    if (cable) pile.pop();
    // Jeu de barres ou bornier de la répartition qui suit : dessiné autour de ses barres, sur sa feuille.
    else if (suite && dernier === suite.proprietaire && repartiteur(dernier)) pile.pop();
    const barres = cote.length && dernier && repartiteur(dernier) ? [pile.pop()!] : [];
    const i = pile.findIndex((n) => n.type === 'cable');
    const apres = [...pile.slice(i + 1), ...(cable ? [cable] : [])];
    if (i >= 0 && (!col.sousBus || absorbe) && !apres.some((n) => A_POLES.has(n.type))) {
      cable = pile[i]!;
      dehors = apres[0] ? [apres[0]] : null;
      pile = pile.slice(0, i);
    }
    const lignes = lignesDe({ col, dehors, suite });
    for (const l of lignes) parcourir(l, (n) => void (placeAuChoix(n) && this.aPlacer.add(n.id)));
    const seul = !cable && (!col.sousBus || !!cote.length) && !lignes.length;
    const { reste, commandes, retires } = this.extraire(pile, seul, amont, cote);
    retires.push(...barres);
    const sortant = cable ?? pile[pile.length - 1] ?? col.racine;
    const fils = this.passage(sortant).sortie;
    const a = analyserLignes(lignes, fils.length);
    commandes.push(...a.commandes.map((c) => ({ c, fils, amont: [...amont, ...reste] })));

    const large = (nb: number) => Math.max(LARGEUR_MIN, TEXTE + (nb - 1) * PAS + (cable && aLaTerre(cable) ? PAS : 0) + 3);
    const premier = large(besoin(this.passage(col.pile[0] ?? col.racine)).length);
    const sorties: Depart['sorties'] = [];
    const ajouter = (x: Sortie) => sorties.push({ ...x, largeur: sorties.length ? large(fils.length) : premier });
    const queDesBobines = a.commandes.length > 0 && a.commandes.every((c) => c.genre === 'bobine');
    if (a.directs.length || (!a.sorties.length && !queDesBobines && !(seul && retires.length)))
      ajouter({ contacts: [], noeuds: a.directs });
    // Plus de départs commandés que la feuille n'en contient : les derniers sont cités, et signalés.
    const max = Math.max(1, Math.floor((this.zone.largeur - 3 - GAUCHE - premier) / large(fils.length)) + 1);
    const tiennent = a.sorties.slice(0, max - sorties.length);
    tiennent.forEach(ajouter);
    const refuses = a.sorties.slice(tiennent.length);
    if (refuses.length) {
      if (!sorties.length) ajouter({ contacts: [], noeuds: [] });
      sorties[0]!.noeuds.push(...refuses.flatMap((x) => [...x.contacts, ...x.noeuds]));
      const alerte = t('{nom} : départs commandés en trop pour la feuille ({n}), voir le schéma unifilaire.', {
        nom: this.nommer(col.pile[0] ?? col.racine),
        n: refuses.length,
      });
      if (!this.alertes.includes(alerte)) this.alertes.push(alerte);
    }
    return {
      col,
      pile: reste,
      cable,
      dehors,
      suite,
      sorties,
      commandes,
      horsPile: retires,
      fini: !sorties.length,
      largeur: sorties.reduce((s, x) => s + x.largeur, 0) || premier,
    };
  }

  /** Une répartition : groupes (différentiel et ses départs) et départs directs, puis les suites. */
  repartition(bus: Bus, coffret: Coffret, terres: Noeud[], amont: readonly Noeud[]): void {
    const suites: { bus: Bus; amont: Noeud[] }[] = [];
    const morceaux: (Depart | Groupe)[] = bus.colonnes.map((col) => {
      const d = this.depart(col, amont);
      const sous = d.suite;
      if (!sous) return d;
      const avant = [...amont, ...d.pile, ...(d.cable ? [d.cable] : []), ...(sous.coffret ? [sous.proprietaire] : [])];
      const departs = sous.colonnes.map((c) => this.depart(c, avant));
      const simple = !sous.tableau && !d.cable && !d.pile.some((n) => n.type === 'cable') && sous.terre.length === 0 && departs.length > 0;
      const appareils = d.pile.filter((n) => !repartiteur(n));
      if (simple && d.pile.length <= 1 && appareils.length === d.pile.length && departs.every((x) => !x.suite && x.pile.length <= 3)) {
        const nb = appareils[0] ? besoin(this.passage(appareils[0])).length : 1;
        return {
          tete: d,
          pile: repartiteur(sous.proprietaire) ? [...d.pile, sous.proprietaire] : d.pile,
          bus: sous,
          departs,
          largeurMin: TEXTE + nb * PAS + (d.commandes.length ? RENVOI : 6),
        };
      }
      suites.push({ bus: sous, amont: avant });
      return d;
    });

    const max = this.zone.largeur - 3;
    let feuille = this.ouvrir(bus, coffret, terres, false);
    let x = GAUCHE;
    const suivante = () => {
      feuille.suiteApres = true;
      feuille = this.ouvrir(bus, coffret, [], true);
      x = GAUCHE;
    };
    // Retouches : place vide devant un départ, départ qui commence une feuille.
    const coupe = (d: Depart) => this.coupures.has(cleDepart(d));
    const ecart = (d: Depart) => Math.min(this.retouches.ecarts?.[cleDepart(d)] ?? 0, max - GAUCHE - d.largeur);
    const ecarter = (d: Depart) => {
      const e = Math.max(0, Math.min(ecart(d), max - x - d.largeur));
      this.ecartsPoses.set(cleDepart(d), e);
      x += e;
    };
    for (const m of morceaux) {
      if (!('departs' in m)) {
        if (x > GAUCHE && (coupe(m) || x + ecart(m) + m.largeur > max)) suivante();
        ecarter(m);
        feuille.poses.push({ x, depart: m });
        x += m.largeur;
        continue;
      }
      const total = Math.max(
        m.largeurMin,
        m.departs.reduce((s, d) => s + d.largeur + ecart(d), 0),
      );
      // Un groupe reste entier s'il tient sur une feuille ; sinon il continue sur la suivante.
      const premier = Math.max(m.largeurMin, m.departs[0]!.largeur) + ecart(m.departs[0]!);
      if (x > GAUCHE && (coupe(m.departs[0]!) || (x + total > max && (total <= max - GAUCHE || x + premier > max)))) suivante();
      ecarter(m.departs[0]!);
      let pose: Pose = { x, groupe: m, departs: [] };
      feuille.poses.push(pose);
      const debut = x;
      for (const d of m.departs) {
        const suite = pose.departs!.length > 0;
        if (suite && (coupe(d) || x + ecart(d) + d.largeur > max)) {
          pose.apres = true;
          suivante();
          pose = { x, groupe: m, departs: [], avant: true };
          feuille.poses.push(pose);
        }
        if (d !== m.departs[0]) ecarter(d);
        pose.departs!.push({ x, depart: d });
        x += d.largeur;
      }
      if (!pose.avant) x = Math.max(x, debut + m.largeurMin);
    }
    for (const s of suites) this.repartition(s.bus, s.bus.coffret ? this.coffret(s.bus.proprietaire) : coffret, s.bus.terre, s.amont);
  }

  /**
   * Plus de bobines sur une même commande que la feuille n'en contient : les suivantes sont à côté ou sur la feuille
   * d'après, prises derrière les mêmes contacts (« vient de … »).
   */
  private partager({ c, fils, amont }: PoseCommande, largeur: number): PoseCommande[] {
    const max = bobinesParFeuille(largeur);
    const groupes = c.genre === 'bobine' ? grouper(c.bobines) : [];
    if (c.genre === 'bloc' || groupes.length <= max) return [{ c, fils, amont }];
    const contacts = c.etages.flatMap((e) => e.noeuds);
    const l: PoseCommande[] = [];
    for (let i = 0; i < groupes.length; i += max) {
      const bobines = groupes.slice(i, i + max).flat();
      l.push(
        i
          ? { c: { genre: 'bobine', etages: [], bobines, alimente: [] }, fils, amont: [...amont, ...contacts] }
          : { c: { ...c, bobines }, fils, amont },
      );
    }
    return l;
  }

  /** Feuilles « Commande » : chaque circuit, ses bobines côte à côte ; chaque coffret commence sa feuille. */
  repartirCommandes(): void {
    const max = this.zone.largeur - 2;
    let feuille: FeuilleCommande | null = null;
    let x = 0;
    const memes = (a: readonly Noeud[], b: readonly Noeud[]) => a.length === b.length && a.every((n, i) => n === b[i]);
    const placer = (coffret: Coffret, titre: string, racine: Noeud | null, poses: readonly PoseCommande[]) => {
      let segment: Segment | null = null;
      for (const { c, fils, amont } of poses.flatMap((p) => this.partager(p, max - 8))) {
        const l = largeurCommande(c);
        const cle = cleCommande(c);
        const voulu = Math.min(this.retouches.ecarts?.[cle] ?? 0, max - 8 - l);
        const change = !feuille || feuille.coffret !== coffret || x + voulu + l > max || (this.coupures.has(cle) && x > 8);
        if (change) {
          feuille = { coffret, segments: [] };
          this.feuillesCommandes.push(feuille);
          x = 8;
        }
        const e = Math.max(0, Math.min(voulu, max - x - l));
        this.ecartsPoses.set(cle, e);
        x += e;
        // Pris derrière un autre appareil : ce n'est plus le même fil, il a ses propres traits.
        if (change || !segment || ecrireFils(segment.fils) !== ecrireFils(fils) || !memes(segment.amont, amont)) {
          const nouveau: Segment = { x, fin: x, titre, amont, fils, barreaux: [], suite: !!segment };
          feuille!.segments.push(nouveau);
          if (!segment && racine)
            this.commandes.set(racine.id, `${this.feuilles.length + this.feuillesCommandes.length}.${this.colonneDe(x)}`);
          segment = nouveau;
        }
        segment.barreaux.push({ x, l, c });
        x += l;
        segment.fin = x;
      }
      if (segment) x += 9;
    };
    const titre = (p: Depart, groupe?: Groupe) => {
      const lettre = this.reperes.get((p.col.pile[0] ?? p.col.racine).id)?.circuit ?? '';
      return [lettre, nomDuCircuit(p, groupe)].filter(Boolean).join(' : ');
    };
    for (const f of this.feuilles) {
      placer(f.coffret, t('Arrivée'), null, f.commandes ?? []);
      for (const pose of f.poses) {
        if (pose.depart) placer(f.coffret, titre(pose.depart), pose.depart.col.racine, pose.depart.commandes);
        const g = pose.groupe;
        if (!g) continue;
        if (!pose.avant) placer(f.coffret, titre(g.tete), g.tete.col.racine, g.tete.commandes);
        for (const { depart } of pose.departs!) placer(f.coffret, titre(depart, g), depart.col.racine, depart.commandes);
      }
    }
  }

  private ouvrir(bus: Bus, coffret: Coffret, terres: Noeud[], suiteAvant: boolean): FeuillePlan {
    const f: FeuillePlan = { bus, coffret, terres, poses: [], suiteAvant, suiteApres: false, numero: this.feuilles.length + 1 };
    this.feuilles.push(f);
    return f;
  }
}

/** Ce que le départ alimente hors du coffret (les lignes numérotées de l'unifilaire). */
const lignesDe = (p: Pick<Depart, 'col' | 'dehors' | 'suite'>): Noeud[] =>
  p.suite || p.col.sousBus?.boitier ? [] : [...(p.dehors ?? p.col.lignes)];

const contient = (n: Noeud, test: (x: Noeud) => boolean): boolean => test(n) || n.enfants.some((e) => contient(e, test));

/**
 * Répartition d'une colonne qui a sa propre feuille. Pas celle-ci : un onduleur ; des bobines seulement (une horloge et
 * trois contacteurs : en parallèle, sur la feuille « Commande ») ; ce qu'un câble alimente dehors sans tableau ni
 * protection (il se partage en deux câbles) : cela ne revient pas au coffret.
 */
function suiteDe(col: Colonne): Bus | null {
  const bus = col.sousBus;
  if (!bus || bus.boitier) return null;
  if (bus.tableau) return bus;
  const cable = col.pile.find((n) => n.type === 'cable');
  if (cable) return contient(cable, (n) => A_POLES.has(n.type) || estTableau(n) || n.type === 'onduleur') ? bus : null;
  const bobines = bus.colonnes.every((x) => x.pile.length > 0 && x.pile.every(estBobine) && !x.sousBus && !x.lignes.length);
  return bus.colonnes.length && bobines && !bus.terre.length ? null : bus;
}

const nomDuCircuit = (p: Depart, groupe?: Groupe): string =>
  [...p.col.pile, ...(groupe?.pile ?? [])].map((n) => String(n.proprietes.nomCircuit ?? '').trim()).find(Boolean) ?? '';

const aLaTerre = (cable: Noeud): boolean => proprietesCompletes(typeElement(cable.type)!, cable.proprietes).terre !== false;

// ----- Dessin -----

/** Hauteurs communes à toutes les feuilles de répartition (depuis le haut de la zone). */
const Y_TITRE = 3.2;
const Y_COLONNES = 5;
const Y_BARRES = 15;
const HAUTEUR_GROUPE = 24;
/** Place à droite d'un appareil de tête pour « commande : voir 4.0 » (mm). */
const RENVOI = 18;

interface Rangee {
  coffret: number;
  borne: number;
  pe: number;
  cable: number;
  texte: number;
}

class Dessinateur {
  constructor(
    readonly c: Chantier,
    readonly d: Toile,
    readonly numero: number,
  ) {}

  private get z() {
    return this.c.zone;
  }

  rangees(): Rangee {
    const h = this.z.hauteur;
    return { borne: h - 46, pe: h - 42, coffret: h - 38.5, cable: h - 33, texte: h - 25 };
  }

  entete(titre: string, total: number): void {
    const { d, z } = this;
    const droite = t('Multifilaire, feuille {n} / {total}', { n: this.numero, total });
    d.texte(0, Y_TITRE, tenir(titre, z.largeur - 60, 3.2, true), { taille: 3.2, gras: true });
    d.texte(z.largeur, Y_TITRE, droite, { taille: 2.4, ancre: 'end', service: true });
    const pas = z.largeur / 10;
    d.ligne(0, Y_COLONNES, z.largeur, Y_COLONNES, { e: 0.15 });
    d.ligne(0, Y_COLONNES + 3.4, z.largeur, Y_COLONNES + 3.4, { e: 0.15 });
    for (let i = 0; i < 10; i++) {
      d.texte((i + 0.5) * pas, Y_COLONNES + 2.5, String(i), { taille: 2.1, ancre: 'middle', service: true });
      if (i) d.ligne(i * pas, Y_COLONNES, i * pas, Y_COLONNES + 3.4, { e: 0.15 });
    }
  }

  /** Barres : un trait par conducteur ; rend la hauteur de chacune. */
  barres(fils: readonly Fil[], x1: number, x2: number, y: number, noms: number | null): Map<Fil, number> {
    const ys = new Map<Fil, number>();
    fils.forEach((f, i) => {
      const yi = y + i * ENTRE_BARRES;
      ys.set(f, yi);
      this.d.fil(f, [x1, yi], [x2, yi]);
      if (noms !== null) this.d.texte(noms, yi + 0.75, f, { taille: 2.1, gras: true, ancre: 'end', verrou: true });
    });
    return ys;
  }

  /** Repère et inscriptions à gauche d'un appareil. */
  private inscrire(n: Noeud, x: number, y: number, largeur: number, extra: string[] = [], ligne = false): number {
    const { c, d } = this;
    const p = c.passage(n);
    let yl = y + 2;
    const rep = c.repere(n);
    if (rep) {
      d.texte(x, yl, tenir(rep, largeur, 2.6, true), { taille: 2.6, gras: true, ancre: 'end' });
      yl += 2.7;
    }
    const textes = [...inscriptions(n), ...extra];
    const taille = tailleQuiTient(textes.join(' ') || '-', largeur, 1.8);
    for (const l of textes.flatMap((s) => couperLignes(s, largeur, taille)).slice(0, 4)) {
      d.texte(x, yl, tenir(l, largeur, taille), { taille, ancre: 'end' });
      yl += 2.3;
    }
    if (p.choix.length) {
      const phases = ecrireFils(p.sortie);
      d.texte(x, yl, phases, { taille: 1.9, gras: true, ancre: 'end', verrou: true });
      if (p.propose) d.texte(x, yl + 2.2, t('proposé'), { taille: 1.7, couleur: GRIS_M, ancre: 'end' });
      d.zone(n.id, x - largeur, yl - 2, largeur + 1, 5);
      yl += p.propose ? 4.4 : 2.3;
    }
    const coupe = p.choixCoupure.length > 1;
    const place = ligne && c.aPlacer.has(n.id);
    if (coupe || place) {
      const aChoisir = [
        coupe ? t('coupe {v}', { v: ecrireFils(p.coupes) }) : '',
        place ? t('dans le coffret') : '',
        (coupe && p.propose) || (place && n.proprietes[HORS_COFFRET] === undefined) ? t('proposé') : '',
      ].filter(Boolean);
      aChoisir.forEach((l, i) => {
        // À côté d'une horloge, la place est plus étroite : un peu plus petit plutôt que coupé.
        const taille = Math.max(1.3, Math.min(1.7, (largeur / largeurEm(l)) * 0.99));
        d.texte(x, yl + i * 2, tenir(l, largeur, taille), { taille, couleur: GRIS_M, ancre: 'end' });
      });
      d.zone(n.id, x - largeur, yl - 2, largeur + 1, 2 * aChoisir.length + 0.6);
      yl += 2 * aChoisir.length + 0.2;
    }
    const renvoi = c.renvoi(n);
    for (const l of renvoi ? couperLignes(renvoi, largeur, 1.7) : []) {
      d.texte(x, yl, tenir(l, largeur, 1.7), { taille: 1.7, couleur: GRIS_M, ancre: 'end' });
      yl += 2.1;
    }
    if (!p.alerte && p.poles > p.entree.length) {
      d.texte(x, yl, t('un pôle libre'), { taille: 1.7, couleur: GRIS_M, ancre: 'end' });
      yl += 2.1;
    }
    if (p.alerte) d.texte(x, yl, t('à vérifier'), { taille: 1.9, gras: true, couleur: ALERTE, ancre: 'end' });
    return yl;
  }

  /** Un appareil sur ses conducteurs, de y à y + h ; les fils entre deux appareils sont tirés ici. */
  appareil(n: Noeud, xs: Map<Fil, number>, y: number, h: number, largeurTexte: number, ligne = false): void {
    this.d.dans(`p:${n.id}`, () => this.dessinerAppareil(n, xs, y, h, largeurTexte, ligne));
  }

  private dessinerAppareil(n: Noeud, xs: Map<Fil, number>, y: number, h: number, largeurTexte: number, ligne: boolean): void {
    const { c, d } = this;
    // À la main, l'appareil glisse sur ses fils, entre ses deux voisins.
    const glisser = (auto: number, haut: number) =>
      d.glisser(`p:${n.id}`, c.nommer(n), auto, y + 0.4, y + h - haut - 0.4, {
        x: gauche - 3.2,
        l: droite - gauche + 5.4,
        haut: 0,
        h: haut,
      });
    // Contact d'une ligne : compté avec les autres éléments de sa ligne.
    if (!ligne) c.couverts.push(n.id);
    const p = c.passage(n);
    const fils = besoin(p).filter((f) => xs.has(f));
    const pos = fils.map((f) => xs.get(f)!);
    const gauche = Math.min(...pos);
    const droite = Math.max(...pos);
    c.places.set(n.id, `${this.numero}.${c.colonneDe(gauche)}`);
    if (A_POLES.has(n.type) || estContact(n)) {
      const differentiel = n.type === 'differentiel';
      const k = Math.min(1, h / (HAUTEUR_POLE + (differentiel ? 5 : 2)));
      const hp = HAUTEUR_POLE * k;
      const complet = proprietesCompletes(typeElement(n.type)!, n.proprietes);
      const sorte: SorteContact = estContact(n)
        ? n.proprietes.type === 'contacteur'
          ? 'contacteur'
          : 'contact'
        : n.type === 'fusible'
          ? 'fusible'
          : n.type === 'disjoncteur' || (differentiel && complet.disjoncteur === true)
            ? 'disjoncteur'
            : differentiel
              ? 'sectionneur'
              : 'interrupteur';
      const y0 = glisser(y + (h - hp - (differentiel ? 3 : 0)) / 2, hp + (differentiel ? 3 : 0));
      let phase = 0;
      for (const f of fils) {
        const x = xs.get(f)!;
        d.fil(f, [x, y], [x, y0]);
        d.fil(f, [x, y0 + hp], [x, y + h]);
        if (p.coupes.includes(f)) {
          const bornes: [string, string] | null =
            !A_POLES.has(n.type) && !contactNumerote(n) ? null : f === 'N' ? ['N', 'N'] : [String(2 * phase + 1), String(2 * phase + 2)];
          if (estPhase(f)) phase++;
          pole(d, f, x, y0, sorte, bornes, k);
        } else d.fil(f, [x, y0], [x, y0 + hp]);
      }
      const coupes = p.coupes.filter((f) => xs.has(f)).map((f) => xs.get(f)!);
      if (sorte !== 'fusible') liaisonPoles(d, coupes, y0, k);
      if (differentiel) tore(d, pos, y0, k);
      const signe = estContact(n) ? n.proprietes.type : null;
      if (coupes.length && signe === 'minuterie') cadreMinuterie(d, coupes, y0 + 6.6 * k);
      else if (coupes.length) signeDeCommande(d, signe, Math.min(...coupes), y0 + 6.6 * k);
      const place = differentiel ? 1.6 : largeurSigne(signe);
      this.inscrire(
        n,
        gauche - 3 - place,
        y0,
        largeurTexte - 3.2 - place,
        estContact(n) ? [ligne && !c.repere(n) ? c.nomAuPlan(n) : nomElement(n)] : [],
        ligne,
      );
    } else if (n.type === 'cable') {
      for (const f of fils) d.fil(f, [xs.get(f)!, y], [xs.get(f)!, y + h]);
      cable(d, pos, y + h / 2);
      this.inscrire(n, gauche - 3, y + h / 2 - 2.4, largeurTexte - 3.6);
    } else {
      // Appareil sans pôles écrits dans l'unifilaire (compteur, relais, télérupteur, module…) : un bloc.
      const hb = Math.min(9, h - 3);
      const y0 = glisser(y + (h - hb) / 2, hb);
      for (const f of fils) d.fil(f, [xs.get(f)!, y], [xs.get(f)!, y + h]);
      d.rect(gauche - 1.8, y0, droite - gauche + 3.6, hb, { fond: '#ffffff', e: 0.3 });
      if (n.type === 'compteur') {
        // Bande en haut du rectangle : compteur (RGIE, tableau 2.23 G).
        d.ligne(gauche - 1.8, y0 + hb * 0.22, droite + 1.8, y0 + hb * 0.22, { e: 0.3 });
        const texte = String(proprietesCompletes(typeElement(n.type)!, n.proprietes).texte ?? '');
        d.texte((gauche + droite) / 2, y0 + hb * 0.61 + 0.8, tenir(texte, droite - gauche + 3, 2.1, true), { gras: true, ancre: 'middle' });
      }
      const nom = nomElement(n);
      this.inscrire(n, gauche - 3, y0, largeurTexte - 3.6, inscriptions(n).includes(nom) ? [] : [nom]);
    }
  }

  /** Appareils l'un sous l'autre, de y1 à y2. Rend les conducteurs encore présents en bas. */
  pile(noeuds: readonly Noeud[], contacts: readonly Noeud[], xs: Map<Fil, number>, y1: number, y2: number, largeurTexte: number): void {
    const tous = [...noeuds, ...contacts];
    const h = (y2 - y1) / Math.max(1, tous.length);
    tous.forEach((n, i) => this.appareil(n, xs, y1 + i * h, h, largeurTexte, i >= noeuds.length));
    if (!tous.length) for (const [f, x] of xs) this.d.fil(f, [x, y1], [x, y2]);
  }

  /**
   * Les phases d'un circuit se glissent d'une barre à l'autre, si son premier appareil laisse le choix ; sans autre
   * barre possible, le fil et l'appareil se cliquent quand même (retour du 23/12/2026 : L1+L2 ne se changeait plus).
   */
  private prendrePhases(n: Noeud, xs: Map<Fil, number>, barres: Map<Fil, number>, haut: number): void {
    const { c, d } = this;
    const p = c.passage(n);
    if (!p.choix.length) return;
    const objet = d.objets.find((o) => o.genre === 'appareil' && o.cle === `p:${n.id}`);
    const corps = objet && { x: objet.x, y: objet.y, l: objet.l, h: objet.h };
    const seule = p.sortie.filter(estPhase).length === 1;
    p.sortie.forEach((f, i) => {
      const vers = [...glissements(p, f)].filter(([g]) => barres.has(g));
      const [x, y] = [xs.get(f), barres.get(f)];
      if (x === undefined || y === undefined) return;
      d.prises.push({
        id: n.id,
        nom: c.nommer(n),
        fil: f,
        x,
        y,
        bas: objet?.y ?? haut + 4,
        barres: vers.map(([g, choix]) => ({ fil: g, y: barres.get(g)!, choix: ecrireFils(choix) })),
        corps: seule && estPhase(f) ? corps : undefined,
      });
      // Plusieurs phases : l'appareil lui-même ouvre la liste, sans dire quelle phase il ferait glisser.
      if (!seule && !i && corps) d.prises.push({ id: n.id, nom: c.nommer(n), fil: 'liste', x, y, bas: y, barres: [], corps });
    });
  }

  /** Un départ pris sur des barres : appareils, bornes, câble, ce qu'il alimente. */
  depart(p: Depart, x: number, barres: Map<Fil, number>, f: FeuillePlan, groupe?: Groupe): { pe: number | null } {
    const { c, d } = this;
    const cle = cleDepart(p);
    const lettre = c.reperes.get((p.col.pile[0] ?? p.col.racine).id)?.circuit ?? '';
    const titre = [lettre, nomDuCircuit(p, groupe)].filter(Boolean).join(' : ');
    const y = Math.max(...barres.values()) + 1;
    d.objets.push({
      genre: 'depart',
      cle,
      nom: titre || c.nommer(p.col.pile[0] ?? p.col.racine),
      depart: cle,
      x,
      y,
      l: p.largeur,
      h: this.z.hauteur - y,
      min: -(c.ecartsPoses.get(cle) ?? 0),
      max: this.z.largeur - x,
    });
    return d.dans(cle, () => this.dessinerDepart(p, x, barres, f, titre, groupe), cle);
  }

  private dessinerDepart(
    p: Depart,
    x: number,
    barres: Map<Fil, number>,
    f: FeuillePlan,
    titre: string,
    groupe?: Groupe,
  ): { pe: number | null } {
    const { c, d } = this;
    const r = this.rangees();
    const fils = besoin(c.passage(p.col.pile[0] ?? p.col.racine)).filter((k) => barres.has(k));
    const xs = new Map(fils.map((k, i) => [k, x + TEXTE + i * PAS]));
    const haut = Math.max(...barres.values()) + 3;
    for (const k of fils) {
      d.fil(k, [xs.get(k)!, barres.get(k)!], [xs.get(k)!, haut]);
      d.point(k, xs.get(k)!, barres.get(k)!);
    }
    for (const n of p.horsPile) c.couverts.push(n.id);
    const bas = r.borne - 3;
    const dernier = p.pile[p.pile.length - 1];
    const sortis = (dernier ? c.passage(dernier).sortie : fils).filter((k) => xs.has(k));

    // Où passent les conducteurs de chaque sortie : la première suit les appareils, les autres se
    // prennent sur de petites barres sous le dernier appareil.
    let g = x;
    const sorties = p.sorties.map((s, i) => {
      const ici = { s, x: g, xs: i ? new Map(sortis.map((k, j) => [k, g + TEXTE + j * PAS])) : xs };
      g += s.largeur;
      return ici;
    });
    if (sorties.length <= 1) this.pile(p.pile, p.sorties[0]?.contacts ?? [], xs, haut, bas, TEXTE);
    else {
      const barresIci = (sortis.length - 1) * ENTRE_BARRES;
      const plus = Math.max(...p.sorties.map((s) => s.contacts.length));
      const y1 = haut + ((bas - haut - barresIci - 6) * p.pile.length) / (p.pile.length + plus);
      if (p.pile.length) this.pile(p.pile, [], xs, haut, y1, TEXTE);
      const y2 = y1 + 3 + barresIci + 3;
      sortis.forEach((k, j) => {
        const yk = y1 + 3 + j * ENTRE_BARRES;
        d.fil(k, [xs.get(k)!, y1], [xs.get(k)!, yk]);
        d.fil(k, [xs.get(k)!, yk], [sorties[sorties.length - 1]!.xs.get(k)!, yk]);
        for (const s of sorties) {
          d.fil(k, [s.xs.get(k)!, yk], [s.xs.get(k)!, y2]);
          d.point(k, s.xs.get(k)!, yk);
        }
      });
      for (const s of sorties) this.pile([], s.s.contacts, new Map(sortis.map((k) => [k, s.xs.get(k)!])), y2, bas, TEXTE);
    }
    if (p.cable) {
      c.couverts.push(p.cable.id);
      c.places.set(p.cable.id, `${this.numero}.${c.colonneDe(xs.get(fils[0]!) ?? x)}`);
    }

    this.prendrePhases(p.col.pile[0] ?? p.col.racine, xs, barres, haut);

    // Rien ne sort du coffret par ici (suite sur une autre feuille, ou commande) : arrêt au-dessus de la limite.
    const lignes = p.col.sousBus?.boitier ? [p.col.sousBus.proprietaire] : lignesDe(p);
    const dehors = !p.fini && (!!p.cable || (!p.suite && lignes.length > 0));
    for (const n of p.pile) if (estContact(n)) c.circuits.set(n.id, titre);
    const nomCable = p.cable ? inscriptions(p.cable).join(' ') || t('Câble') : '';
    const pied = dehors ? r.cable + 3 : r.borne - 1;
    const terre = dehors && !!p.cable && aLaTerre(p.cable);
    let pe: number | null = null;
    for (const s of sorties.length ? sorties : [{ s: null, x, xs }]) {
      const contacts = s.s?.contacts ?? [];
      const fin = contacts[contacts.length - 1] ?? p.cable;
      const pris = (fin && !p.fini ? c.passage(fin).sortie : sortis).filter((k) => s.xs.has(k));
      const amont = [...(groupe?.pile ?? []), ...p.pile, ...contacts];
      pris.forEach((k, i) => {
        const xk = s.xs.get(k)!;
        d.fil(k, [xk, bas], [xk, pied]);
        if (!dehors) return;
        const vers = [titre, contacts[0] ? c.nomAuPlan(contacts[0]) : '', s.x === x ? nomCable : ''].filter(Boolean).join(', ');
        const lieu = `${this.numero}.${c.colonneDe(xk)}`;
        d.texte(xk + 0.7, r.cable - 1.9, k, { taille: 1.7, gras: true, verrou: true });
        borne(d, f.coffret, 'puissance', xk, r.borne, { fil: k, de: c.origine(amont, k), vers, lieu }, i === 0);
      });
      const tous = pris.map((k) => s.xs.get(k)!);
      if (terre) {
        const xPe = s.x + TEXTE + s.xs.size * PAS;
        d.fil('PE', [xPe, r.pe], [xPe, r.cable + 3]);
        d.point('PE', xPe, r.pe);
        tous.push(xPe);
        pe = xPe;
        const derniere = f.coffret.bornes.puissance.at(-1);
        if (derniere && pris.length) derniere.terre = true;
        d.texte(xPe + 0.7, r.cable - 1.9, 'PE', { taille: 1.7, gras: true, verrou: true });
      }
      if (p.cable && dehors) cable(d, tous, r.cable);
      for (const xk of tous) d.fleche(xk, pied + 2, 'bas');
    }

    // Sous la feuille : lettre, nom, câble, et ce qui est raccordé à chaque sortie.
    let [xt, l, y] = [x + 1, (p.sorties[0]?.largeur ?? p.largeur) - 2, r.texte];
    const ecrire = (s: string, taille: number, gras: boolean, max: number, couleur?: string) => {
      const morceaux = couperLignes(s, l, taille, gras);
      const vues = morceaux.slice(0, max);
      if (morceaux.length > max) vues[max - 1] = `${vues[max - 1]}…`;
      for (const v of vues) {
        if (y > this.z.hauteur) return;
        d.texte(xt, y, tenir(v, l, taille, gras), { taille, gras, couleur });
        y += taille * 1.22;
      }
    };
    const lister = (noeuds: readonly Noeud[]) => {
      const noms = new Map<string, number>();
      for (const n of toutCe(noeuds)) {
        if (c.aPlacer.has(n.id) && estDehors(n)) {
          const avant = y;
          ecrire(t('{nom} : hors du coffret', { nom: nomElement(n) }), 1.9, false, 2);
          if (y > avant) d.zone(n.id, xt - 1, avant - 2, l, y - avant + 0.6);
        } else noms.set(nomElement(n), (noms.get(nomElement(n)) ?? 0) + 1);
      }
      for (const [quoi, nb] of noms) ecrire(nb > 1 ? `${nb} × ${quoi}` : quoi, 1.9, false, 2);
    };
    if (titre) ecrire(titre, 2.3, true, 2);
    if (p.cable) {
      ecrire(nomCable, 1.9, false, 2);
      const pc = c.passage(p.cable);
      if (pc.choix.length) {
        d.texte(xt, y, ecrireFils(pc.sortie), { taille: 1.9, gras: true, verrou: true });
        d.zone(p.cable.id, x, y - 2, l, 3);
        y += 2.3;
      }
      if (pc.alerte) ecrire(t('à vérifier'), 1.9, true, 1, ALERTE);
    }
    const commandes = p.commandes.length ? c.commandes.get(p.col.racine.id) : undefined;
    if (commandes) ecrire(t('commande : voir {feuille}', { feuille: commandes }), 1.9, true, 1);
    if (p.suite) {
      const cible = c.debuts.get(p.suite.proprietaire.id);
      const quoi = p.suite.tableau ? nomRepartition(c, p.suite) : t('Suite');
      ecrire(t('{quoi} : voir {feuille}', { quoi, feuille: cible ?? '' }), 1.9, true, 2);
    } else {
      for (const ligne of lignes) parcourir(ligne, (n) => void c.couverts.push(n.id));
      lister(p.col.sousBus?.boitier ? lignes : (p.sorties[0]?.noeuds ?? []));
      for (const s of sorties.slice(1)) {
        [xt, l, y] = [s.x + 1, s.s.largeur - 2, r.texte];
        const [contact] = s.s.contacts;
        d.dans(`${cleDepart(p)}:${contact?.id ?? ''}`, () => {
          if (contact) ecrire(c.nomAuPlan(contact), 2.3, true, 2);
          lister(s.s.noeuds);
        });
      }
    }
    return { pe };
  }

  /** Feuille d'une répartition. */
  repartition(f: FeuillePlan, total: number): void {
    const { c, d, z } = this;
    const r = this.rangees();
    this.entete(t('Puissance : {v}', { v: titreRepartition(c, f) }), total);
    const fils = f.bus.colonnes.length || f.bus.tableau ? c.passage(f.bus.proprietaire).sortie : c.reseau;
    const fin = f.suiteApres ? z.largeur : Math.max(...f.poses.map((p) => finDe(c, p)), GAUCHE + 6);
    const ys = this.barres(fils, 8, fin, Y_BARRES, 7);
    const basBarres = Math.max(...ys.values());
    if (f.suiteApres) {
      for (const y of ys.values()) d.fleche(z.largeur, y, 'droite');
      d.texte(z.largeur - 3, Y_BARRES - 2, t('suite en {n}', { n: `${f.numero + 1}.0` }), { taille: 1.9, ancre: 'end' });
    }
    const de = f.suiteAvant
      ? t('suite de {n}', { n: `${f.numero - 1}.9` })
      : c.places.has(origineDe(c, f.bus)?.id ?? '')
        ? t('vient de {n}', { n: c.places.get(origineDe(c, f.bus)!.id)! })
        : '';
    d.texte(8, Y_BARRES - 2, de, { taille: 1.9 });
    if (repartiteur(f.bus.proprietaire)) this.cadreBarres(f.bus.proprietaire, 9, fin + 1, Y_BARRES, basBarres, false, !f.suiteAvant);

    let finPe = 0;
    for (const p of f.poses) {
      if (p.depart) {
        finPe = Math.max(finPe, this.depart(p.depart, p.x, ys, f).pe ?? 0);
        continue;
      }
      const premierDepart = cleDepart(p.departs![0]!.depart);
      const deGroupe = () => this.groupe(p, f, ys, basBarres);
      const cle = `g:${p.groupe!.bus.proprietaire.id}`;
      const alias = departsDe(p).map((x) => `${cle}:${cleDepart(x)}`);
      finPe = Math.max(finPe, d.dans(p.avant ? `${cle}:${premierDepart}` : cle, deGroupe, premierDepart, alias));
    }

    // Conducteur de protection : barrette, puis un départ par câble qui a un vert-jaune.
    if (finPe || f.terres.length) {
      const y = r.pe;
      d.fil('PE', [8, y], [Math.max(finPe, 14), y]);
      d.texte(7, y + 0.75, 'PE', { taille: 2.1, gras: true, ancre: 'end', verrou: true });
    }
    if (f.terres.length) this.terres(f.terres, r);
    if (f.coffret.tableau) {
      d.limite = r.coffret;
      d.ligne(0, r.coffret, z.largeur, r.coffret, { tirets: '3 1.2', e: 0.2 });
      d.texte(z.largeur, r.coffret - 0.8, t('limite du coffret'), { taille: 1.7, couleur: GRIS_M, ancre: 'end' });
    }
  }

  /** Un différentiel (ou autre) et ses départs, sur ses propres barres. Rend jusqu'où va la barre de terre. */
  private groupe(p: Pose, f: FeuillePlan, ys: Map<Fil, number>, basBarres: number): number {
    const { c, d, z } = this;
    let finPe = 0;
    {
      const g = p.groupe!;
      const appareils = g.pile.filter((n) => !repartiteur(n));
      const premier = appareils[0];
      const sousFils = c.passage(g.bus.proprietaire).sortie;
      const ySous = Y_BARRES + 3 * ENTRE_BARRES + 3 + HAUTEUR_GROUPE + 3;
      const debut = p.avant ? 8 : p.x + TEXTE;
      const finSous = p.apres ? z.largeur - 1 : Math.max(...p.departs!.map(({ x, depart }) => x + TEXTE + (nbFils(c, depart) - 1) * PAS));
      const largeEntree = ((premier ? besoin(c.passage(premier)) : sousFils).length - 1) * PAS;
      const jusque = Math.max(finSous, p.avant ? 0 : debut + largeEntree);
      const sous = this.barres(sousFils, debut, jusque, ySous, p.avant ? 7 : null);
      if (p.apres) {
        for (const y of sous.values()) d.fleche(z.largeur - 1, y, 'droite');
        d.texte(z.largeur - 4, ySous - 2, t('suite en {n}', { n: `${f.numero + 1}.0` }), { taille: 1.9, ancre: 'end' });
      }
      if (p.avant)
        d.texte(8, ySous - 2, t('suite de {repere}, {n}', { repere: premier ? c.nommer(premier) : '', n: `${f.numero - 1}.9` }), {
          taille: 1.9,
        });
      if (!p.avant) {
        for (const n of g.tete.horsPile) c.couverts.push(n.id);
        const entrants = premier ? besoin(c.passage(premier)) : sousFils;
        const xs = new Map(entrants.map((k, i) => [k, p.x + TEXTE + i * PAS]));
        const haut = basBarres + 3;
        for (const k of entrants) {
          d.fil(k, [xs.get(k)!, ys.get(k)!], [xs.get(k)!, haut]);
          d.point(k, xs.get(k)!, ys.get(k)!);
        }
        const bas = ySous - 3;
        if (premier) {
          this.appareil(premier, xs, haut, bas - haut, TEXTE);
          this.prendrePhases(premier, xs, ys, haut);
        }
        for (const k of sousFils) {
          d.fil(k, [xs.get(k)!, premier ? bas : haut], [xs.get(k)!, sous.get(k)!]);
          d.point(k, xs.get(k)!, sous.get(k)!);
        }
      }
      const commandes = !p.avant && g.tete.commandes.length ? c.commandes.get(g.tete.col.racine.id) : undefined;
      if (commandes) {
        const x = p.x + TEXTE + largeEntree + 3;
        const large = Math.max(RENVOI - 6, Math.min(30, Math.max(...p.departs!.map((q) => q.x + q.depart.largeur)) - x));
        couperLignes(t('commande : voir {feuille}', { feuille: commandes }), large, 1.9, true).forEach((s, i) =>
          d.texte(x, basBarres + 7 + i * 2.4, s, { taille: 1.9, gras: true }),
        );
      }
      const rep = g.pile.find(repartiteur);
      if (rep) this.cadreBarres(rep, debut - 1.5, jusque + 1.5, ySous, Math.max(...sous.values()), !p.avant, !p.avant);
      for (const { x, depart } of p.departs!) finPe = Math.max(finPe, this.depart(depart, x, sous, f, g).pe ?? 0);
    }
    return finPe;
  }

  /** Barrette de terre et prise de terre, sous le début du conducteur de protection. */
  private terres(terres: readonly Noeud[], r: Rangee): void {
    const { c, d } = this;
    const noms: string[] = [];
    let prise = false;
    for (const racine of terres)
      parcourir(racine, (n) => {
        c.couverts.push(n.id);
        if (n.type === 'terre') prise = true;
        noms.push([nomElement(n), ...inscriptions(n)].join(' '));
      });
    if (prise) {
      d.fil('PE', [9, r.pe], [9, r.cable + 3]);
      d.point('PE', 9, r.pe);
      priseDeTerre(d, 9, r.cable + 3);
    }
    let y = r.texte;
    for (const s of noms.flatMap((x) => couperLignes(x, GAUCHE - 0.5, 1.7)).slice(0, 10)) {
      d.texte(0, y, tenir(s, GAUCHE - 0.5, 1.7), { taille: 1.7 });
      y += 2.1;
    }
  }

  /** Jeu de barres ou bornier de répartition : cadre en pointillés autour des barres. */
  private cadreBarres(n: Noeud, x1: number, x2: number, y1: number, y2: number, nommer: boolean, compter: boolean): void {
    this.d.rect(x1, y1 - 1.6, x2 - x1, y2 - y1 + 3.2, { tirets: '0.9 0.7', e: 0.25 });
    // Déjà compté s'il est dans la chaîne d'arrivée ; sur sa propre feuille, son nom est dans le titre.
    if (compter && !this.c.couverts.includes(n.id)) this.c.couverts.push(n.id);
    if (!nommer) return;
    const nom = [this.c.repere(n), ...inscriptions(n)].filter(Boolean).join(' ');
    this.d.texte(x2 - 1, y1 - 2.2, tenir(nom, Math.min(x2 - 1, Math.max(24, x2 - x1 - 1)), 1.8), { taille: 1.8, ancre: 'end' });
  }

  /** Première feuille : du réseau à la première répartition, et le résumé des phases. */
  arrivee(chaine: readonly Noeud[], suite: Bus | null, total: number): void {
    const { c, d, z } = this;
    this.entete(t('Arrivée'), total);
    const texteG = 46;
    const xs = new Map(c.reseau.map((f, i) => [f, texteG + i * 7]));
    const reseau = c.doc.infos.reseau;
    d.texte(texteG - 6, 14, reseau.tension, { taille: 2.4, gras: true, ancre: 'end' });
    if (reseau.schemaTerre)
      d.texte(texteG - 6, 17.4, t('Schéma de terre : {schemaTerre}', { schemaTerre: reseau.schemaTerre }), { taille: 1.9, ancre: 'end' });
    for (const [f, x] of xs) {
      d.texte(x, 13, f, { taille: 2.4, gras: true, ancre: 'middle', verrou: true });
      d.fil(f, [x, 14], [x, 18]);
    }
    const [haut, bas] = [18, Math.min(z.hauteur - 12, 18 + 26 * Math.max(1, chaine.length))];
    const pas = (bas - haut) / Math.max(1, chaine.length);
    chaine.forEach((n, i) => {
      const y = haut + i * pas;
      if (!estTableau(n)) return this.appareil(n, xs, y, pas, texteG - 4);
      c.couverts.push(n.id);
      for (const f of c.passage(n).sortie) d.fil(f, [xs.get(f)!, y], [xs.get(f)!, y + pas]);
      d.ligne(2, y + pas / 2, 90, y + pas / 2, { tirets: '3 1.2', e: 0.2 });
      d.texte(2, y + pas / 2 + 3, nomCoffretCourt(n), { taille: 2.3, gras: true });
    });
    const fin = chaine[chaine.length - 1];
    const sortie = fin ? c.passage(fin).sortie : c.reseau;
    for (const f of sortie) {
      d.fil(f, [xs.get(f)!, bas], [xs.get(f)!, bas + 5]);
      d.fleche(xs.get(f)!, bas + 6.5, 'bas');
    }
    if (suite)
      d.texte(texteG - 6, bas + 5.5, t('suite en {n}', { n: c.debuts.get(suite.proprietaire.id) ?? '' }), {
        taille: 2.1,
        gras: true,
        ancre: 'end',
      });
    this.resume(105);
  }

  /** À droite de l'arrivée : circuits par phase, conducteurs, ce qui est à vérifier. */
  private resume(x: number): void {
    const { c, d, z } = this;
    const l = z.largeur - x;
    let y = 14;
    const titre = (s: string) => {
      d.texte(x, y, s, { taille: 2.6, gras: true });
      d.ligne(x, y + 1.2, z.largeur, y + 1.2, { e: 0.15 });
      y += 5;
    };
    const ecrire = (s: string, couleur?: string) => {
      for (const v of couperLignes(s, l, 2.1)) {
        if (y > z.hauteur) return;
        d.texte(x, y, v, { taille: 2.1, couleur });
        y += 3;
      }
    };
    titre(t('Conducteurs'));
    const noms: [Conduit, string][] = [
      ...c.reseau.filter(estPhase).map((f): [Conduit, string] => [f, t('phase {v}', { v: f })]),
      ...(c.reseau.includes('N') ? [['N', t('neutre')] as [Conduit, string]] : []),
      ['PE', t('conducteur de protection (terre)')],
    ];
    for (const [f, nom] of noms) {
      d.fil(f, [x, y - 0.7], [x + 14, y - 0.7]);
      d.texte(x + 17, y, nom, { taille: 2.1 });
      y += 3.4;
    }
    y += 2;
    const circuits = [...c.reperes].filter(([, r]) => r.porteLettre && r.circuit);
    if (c.reseau.filter(estPhase).length === 3 && circuits.length) {
      titre(t('Circuits par phase'));
      for (const f of c.reseau.filter(estPhase)) {
        const lettres = circuits.filter(([id]) => c.passages.get(id)?.sortie.includes(f)).map(([, r]) => r.circuit);
        ecrire(deuxPoints(`${f} (${lettres.length})`, lettres.join(', ') || t('aucun')));
      }
      y += 1;
      if ([...c.passages.values()].some((p) => p.propose))
        ecrire(
          t(
            'L’unifilaire ne dit pas sur quelle phase est chaque circuit. Les phases marquées « proposé » sont réparties à la suite par le programme : à contrôler ou à changer.',
          ),
          GRIS_M,
        );
      y += 2;
    }
    if (c.alertes.length) {
      titre(t('À vérifier dans le schéma'));
      c.alertes.forEach((a) => ecrire(a, ALERTE));
      y += 3;
    }
    // Une aide : seulement s'il reste de la place pour l'écrire en entier.
    if (z.hauteur - y > 32) this.pourLire(titre, ecrire);
  }

  /** Aide de lecture : seulement ce qui se trouve dans ce dossier. */
  private pourLire(titre: (s: string) => void, ecrire: (s: string) => void): void {
    const { c } = this;
    const types = new Set<string>();
    parcourir(c.doc.schema, (n) => {
      const seul = n.type === 'differentiel' && proprietesCompletes(typeElement(n.type)!, n.proprietes).disjoncteur !== true;
      types.add(seul ? 'interrupteur-differentiel' : n.type === 'differentiel' ? 'disjoncteur' : n.type);
    });
    titre(t('Pour lire ce schéma'));
    ecrire(t('2.5 veut dire : feuille 2, colonne 5 (les chiffres en haut de chaque feuille).'));
    if (types.has('disjoncteur')) ecrire(t('Une croix sur le contact : disjoncteur, ou disjoncteur différentiel.'));
    if (types.has('interrupteur-differentiel'))
      ecrire(t('Un petit rond sous une barre : interrupteur différentiel. L’ovale autour des fils : la mesure du défaut.'));
    const bornes = c.doc.multifilaire?.borniers === true;
    if (!bornes) ecrire(t('Pas de bornes dessinées : cochez « Borniers » si ce coffret en a.'));
    else
      ecrire(
        c.reseau.includes('N')
          ? t(
              'X1 : une borne numérotée par fil qui part vers un circuit, dans l’ordre : phase, neutre, puis le circuit suivant. La terre va sur sa barre.',
            )
          : t('X1 : une borne numérotée par fil qui part vers un circuit, circuit après circuit. La terre va sur sa barre.'),
      );
    if (c.feuillesCommandes.length) {
      ecrire(
        bornes
          ? t('X2 : bornes des fils des boutons et des interrupteurs.')
          : t('Commande : ce qui est entre deux petits traits en tirets est hors du coffret.'),
      );
      ecrire(
        t('Contacteur ou télérupteur : son contact est sur la feuille « Puissance », sa bobine (A1 et A2) sur la feuille « Commande ».'),
      );
    }
  }
}

type Conduit = Fil | 'PE';

const repartiteur = (n: Noeud): boolean => n.type === 'jeu-de-barres' || n.type === 'bornier';
const nbFils = (c: Chantier, p: Depart): number => besoin(c.passage(p.col.pile[0] ?? p.col.racine)).length;
/** Dernier conducteur pris sur les barres par ce qui est posé là. */
const finDe = (c: Chantier, p: Pose): number => {
  const premier = p.groupe?.pile.find((n) => !repartiteur(n));
  if (p.groupe)
    return p.avant
      ? 0
      : p.x + TEXTE + ((premier ? besoin(c.passage(premier)) : c.passage(p.groupe.bus.proprietaire).sortie).length - 1) * PAS;
  return p.x + TEXTE + (nbFils(c, p.depart!) - 1) * PAS;
};

const nomCoffretCourt = (n: Noeud): string =>
  String(n.proprietes.marque ?? '').trim() || n.proprietes.nomCoffret ? nomCoffret(n) : t('Tableau');

function nomRepartition(c: Chantier, bus: Bus): string {
  const n = bus.proprietaire;
  return bus.tableau
    ? nomCoffretCourt(n)
    : t('derrière {v}', {
        v: (inscriptions(n)[0]?.startsWith(c.nommer(n)) ? inscriptions(n) : [c.nommer(n), ...inscriptions(n)]).join(' '),
      });
}

function titreRepartition(c: Chantier, f: FeuillePlan): string {
  const morceaux = [
    f.coffret.tableau && f.coffret.tableau !== f.bus.proprietaire ? nomCoffretCourt(f.coffret.tableau) : '',
    nomRepartition(c, f.bus),
  ].filter(Boolean);
  const titre = morceaux.join(', ');
  return titre.charAt(0).toUpperCase() + titre.slice(1);
}

/** Dernier appareil dessiné avant cette répartition : d'où viennent ses barres. */
function origineDe(c: Chantier, bus: Bus): Noeud | undefined {
  let trouve: Noeud | undefined;
  if (c.places.has(bus.proprietaire.id)) return bus.proprietaire;
  parcourir(c.doc.schema, (n, parent) => {
    if (n.id === bus.proprietaire.id) trouve = parent ?? undefined;
  });
  return trouve;
}

/** Un élément et tout ce qui est avant lui, du plus proche au plus loin. */
function ancetres(racine: Noeud, id: string): Noeud[] {
  const parents = new Map<string, Noeud | null>();
  const parId = new Map<string, Noeud>();
  parcourir(racine, (n, parent) => {
    parId.set(n.id, n);
    parents.set(n.id, parent ?? null);
  });
  const l: Noeud[] = [];
  for (let n = parId.get(id) ?? null; n; n = parents.get(n.id) ?? null) l.push(n);
  return l;
}

/** Colonnes qui comptent vraiment : le tableau principal qui n'a qu'un différentiel général est traversé. */
function descendre(chaine: Noeud[], bus: Bus | null, terres: Noeud[]): Bus | null {
  let b = bus;
  while (b) {
    const [seule] = b.colonnes;
    const suite = b.colonnes.length === 1 && seule ? suiteDe(seule) : null;
    if (!suite || (suite.tableau && suite.coffret)) return b;
    if (b.tableau) {
      chaine.push(b.proprietaire);
      terres.push(...b.terre);
    }
    chaine.push(...seule!.pile);
    b = suite;
  }
  return b;
}

const RESEAU_INCONNU: Multifilaire = {
  reseau: null,
  feuilles: [],
  alertes: [],
  couverts: [],
  commandes: [],
  aPlacer: new Set(),
  passages: new Map(),
  sansPlace: [],
};

/** Toutes les feuilles multifilaires d'un dossier, dans la zone utile d'une page (mm). */
export function schemaMultifilaire(doc: DocumentUnipos, zone: ZoneFeuille): Multifilaire {
  const reseau = reseauDe(doc.infos.reseau.tension);
  if (!reseau) return RESEAU_INCONNU;
  const c = new Chantier(doc, reseau, zone);

  // 1. Quelle feuille porte quoi. Chaque alimentation a sa feuille d'arrivée, puis ses répartitions.
  interface Arrivee {
    chaine: Noeud[];
    /** Bobines de la chaîne, sur la feuille « Commande ». */
    retires: Noeud[];
    suite: Bus | null;
    numero: number;
  }
  const arrivees: Arrivee[] = [];
  for (const a of analyserSchema(doc.schema)) {
    const toute = [...a.chaine];
    const terres: Noeud[] = [];
    const bus = descendre(toute, a.bus, terres);
    const numero = c.feuilles.length + 1;
    const { reste: chaine, commandes, retires } = c.extraire(toute, !bus);
    arrivees.push({ chaine, retires, suite: bus, numero });
    const coffret = c.coffret(bus?.tableau ? bus.proprietaire : (chaine.findLast(estTableau) ?? null));
    // Place gardée pour la feuille d'arrivée dans la suite des numéros.
    c.feuilles.push({
      bus: bus!,
      coffret,
      commandes,
      terres: [],
      poses: [],
      suiteAvant: false,
      suiteApres: false,
      numero,
    });
    if (!bus) continue;
    c.repartition(bus, coffret, [...terres, ...bus.terre], [...chaine, ...(bus.tableau ? [bus.proprietaire] : [])]);
  }
  c.repartirCommandes();
  const deArrivee = new Map(arrivees.map((a) => [a.numero, a]));
  for (const f of c.feuilles) if (!deArrivee.has(f.numero) && !f.suiteAvant) c.debuts.set(f.bus.proprietaire.id, `${f.numero}.0`);

  // 2. Ce qui ne va pas ensemble dans le schéma.
  parcourir(doc.schema, (n) => {
    const p = c.passages.get(n.id);
    if (!p?.alerte) return;
    const valeurs = { nom: c.nommer(n), poles: p.poles, arrivent: p.entree.length, cable: n.type === 'cable' ? actifsDuCable(n) : 0 };
    c.alertes.push(
      p.alerte === 'poles-en-trop'
        ? t('{nom} : {poles} pôles, mais seulement {arrivent} conducteurs actifs y arrivent.', valeurs)
        : p.alerte === 'cable-trop-petit'
          ? t('{nom} : {arrivent} conducteurs actifs arrivent au câble, qui n’en a que {cable} (sans la terre).', valeurs)
          : t('{nom} : un seul conducteur actif dans le câble (sans la terre), l’autre n’est pas écrit dans le schéma.', valeurs),
    );
  });

  // 3. Dessin.
  let total = c.feuilles.length + c.feuillesCommandes.length;
  const poses = new Set<string>();
  // Tout ce qui peut porter une note, et ses autres clés : relevé à la première passe.
  const cles = new Set<string>();
  const autresCles = new Map<string, string>();
  /**
   * Ancre d'une note aujourd'hui : la sienne, sinon la feuille ou la commande où est maintenant le départ qu'elle nomme,
   * sinon le départ juste avant cet élément (une bobine passée sous la commande de ses voisines…).
   */
  const ancreDe = (ancre: string): string | undefined => {
    if (cles.has(ancre)) return ancre;
    const autre = autresCles.get(ancre);
    if (autre !== undefined) return autre;
    const bornes = /^b:[^:]*:/.exec(ancre)?.[0];
    if (bornes) return [...cles].find((k) => k.startsWith(bornes));
    const id = ancre.slice(ancre.lastIndexOf(':') + 1);
    for (const n of ancetres(doc.schema, id)) {
      const cle = [`d:${n.id}`, `l:${n.id}`, `f:${n.id}`].find((k) => cles.has(k));
      if (cle) return cle;
    }
    return undefined;
  };
  let ancresDesNotes = new Map<string, string | undefined>();
  const notes = (toile: Toile) => {
    const ancres = new Map(toile.objets.filter((o) => o.genre !== 'appareil').map((o) => [o.cle, o.x]));
    for (const k of ancres.keys()) {
      cles.add(k);
      for (const a of toile.alias.get(k) ?? []) autresCles.set(a, k);
    }
    for (const a of c.retouches.ajouts ?? []) {
      const x = ancres.get(ancresDesNotes.get(a.ancre) ?? a.ancre);
      if (x === undefined || poses.has(a.id)) continue;
      poses.add(a.id);
      toile.ajout(a, x);
    }
  };
  const finir = (toile: Toile, titre: string): FeuilleMulti => ({
    titre,
    objets: toile.objets,
    prises: toile.prises,
    caches: toile.caches,
    svg: `<g transform="translate(${zone.x} ${zone.y})">${toile.svg()}</g>`,
    textes: toile.textes,
    segments: toile.segments,
    points: toile.points,
    bornes: toile.bornes,
    bobines: toile.bobines,
    contactsDeBobine: toile.contactsDeBobine,
    rangsDePlan: toile.rangsDePlan,
    limite: toile.limite,
  });
  /** Une feuille et sa clé : ses titres et les notes qui ne sont devant aucun départ s'y accrochent. */
  const surFeuille = (cle: string, dessin: (toile: Toile) => void, service = false, alias: readonly string[] = []): Toile => {
    const toile = new Toile(doc.multifilaire?.sansCouleurs !== true, c.retouches, zone);
    toile.service = service;
    toile.objets.push({ genre: 'feuille', cle, nom: '', x: 0, y: 0, l: zone.largeur, h: zone.hauteur, min: 0, max: 0 });
    toile.dans(cle, () => dessin(toile), undefined, alias);
    notes(toile);
    return toile;
  };
  const clePremier = (p: Pose | undefined) => (p ? cleDepart(departsDe(p)[0]!) : '');
  const dessiner = (f: FeuillePlan): FeuilleMulti => {
    const a = deArrivee.get(f.numero);
    const cle = a ? `a:${arrivees.indexOf(a)}` : `f:${f.bus.proprietaire.id}${f.suiteAvant ? `:${clePremier(f.poses[0])}` : ''}`;
    // Une feuille de suite est nommée par son premier départ : tous ses départs la font retrouver.
    const alias = a ? [] : f.poses.flatMap(departsDe).map((d) => `f:${f.bus.proprietaire.id}:${cleDepart(d)}`);
    const dessin = (d: Toile) => {
      const dessin = new Dessinateur(c, d, f.numero);
      if (a) {
        for (const n of a.retires) c.couverts.push(n.id);
        dessin.arrivee(a.chaine, a.suite, total);
      } else {
        if (f.bus.tableau && !f.suiteAvant) c.couverts.push(f.bus.proprietaire.id);
        dessin.repartition(f, total);
      }
    };
    const toile = surFeuille(cle, dessin, false, alias);
    return finir(toile, a ? t('Arrivée') : titreRepartition(c, f));
  };
  const avecCoffret = (titre: string, x: Coffret) => (x.tableau ? t('{titre} : {nom}', { titre, nom: nomCoffretCourt(x.tableau) }) : titre);
  const dessinerCommandes = (f: FeuilleCommande, i: number): FeuilleMulti => {
    const numero = c.feuilles.length + i + 1;
    const titre = avecCoffret(t('Commande'), f.coffret);
    const premiere = f.segments[0]?.barreaux[0]?.c;
    const alias = f.segments.flatMap((s) => s.barreaux.flatMap((b) => clesCommande(b.c).map((k) => `k:${k}`)));
    const dessin = (d: Toile) => {
      new Dessinateur(c, d, numero).entete(titre, total);
      new DessinCommandes(c, d, numero).feuille(f);
    };
    const toile = surFeuille(`k:${premiere ? cleCommande(premiere) : ''}`, dessin, false, alias);
    return finir(toile, titre);
  };
  // Deux passes : la première dit où est chaque appareil et combien il y a de bornes, la seconde peut
  // écrire les renvois et le nombre de feuilles.
  c.feuilles.forEach(dessiner);
  c.feuillesCommandes.forEach(dessinerCommandes);
  const clePlan = (x: Coffret, i: number) => `b:${x.tableau?.id ?? ''}:${i}`;
  const plans = planDesBornes(c.coffrets, zone.largeur, zone.hauteur);
  total += plans.length;
  plans.forEach((p, i) => cles.add(clePlan(p.coffret, i)));
  ancresDesNotes = new Map((c.retouches.ajouts ?? []).map((a) => [a.ancre, ancreDe(a.ancre)]));
  // Deux coffrets du même nom, ou sans nom : la feuille où commencent leurs départs les distingue.
  const nomDuPlan = (x: Coffret) => (x.tableau ? nomCoffretCourt(x.tableau) : '');
  const titreDuPlan = (x: Coffret): string => {
    const nom = nomDuPlan(x);
    const seul = new Set(plans.map((p) => p.coffret).filter((y) => nomDuPlan(y) === nom)).size < 2;
    const n = c.feuilles.find((f) => f.coffret === x && f.poses.length)?.numero;
    if (seul || !n) return avecCoffret(t('Plan des bornes'), x);
    return t('{titre} : {nom}', { titre: t('Plan des bornes'), nom: [nom, t('feuille {n}', { n })].filter(Boolean).join(', ') });
  };
  poses.clear();
  c.couverts.length = 0;
  c.commandesDessinees.length = 0;
  for (const x of c.coffrets) x.bornes = { puissance: [], commande: [] };
  const feuilles = [...c.feuilles.map(dessiner), ...c.feuillesCommandes.map(dessinerCommandes)];
  planDesBornes(c.coffrets, zone.largeur, zone.hauteur).forEach((plan, i) => {
    const titre = titreDuPlan(plan.coffret);
    const cle = clePlan(plan.coffret, i);
    const toile = surFeuille(
      cle,
      (d) => {
        new Dessinateur(c, d, feuilles.length + 1).entete(titre, total);
        dessinerPlan(d, plan);
      },
      true,
    );
    feuilles.push(finir(toile, titre));
  });
  return {
    reseau,
    feuilles,
    alertes: c.alertes,
    couverts: c.couverts,
    commandes: c.commandesDessinees,
    aPlacer: c.aPlacer,
    passages: c.passages,
    sansPlace: (c.retouches.ajouts ?? []).filter((a) => !poses.has(a.id)),
  };
}
