// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Schéma multifilaire (nuit du 22 au 23/12/2026), première partie : quels conducteurs arrivent à chaque
// appareil, lesquels il coupe et lesquels en repartent. Tout vient du schéma unifilaire et de la tension
// du dossier ; rien n'est ajouté. En triphasé, l'unifilaire ne dit pas sur quelle phase est un circuit
// monophasé : une phase est PROPOSÉE à la suite (L1, L2, L3, puis L1…), et le choix de l'électricien,
// gardé dans la propriété `phaseChoisie` de l'appareil (« L2+N »), passe toujours avant.
// Quand les pôles et le câble ne vont pas ensemble, ce qui est écrit est gardé et signalé, jamais deviné.

import { proprietesCompletes, typeElement } from '../modele/elements';
import type { Noeud } from '../modele/types';

export type Fil = 'L1' | 'L2' | 'L3' | 'N';
const PHASES: readonly Fil[] = ['L1', 'L2', 'L3'];
export const FILS: readonly Fil[] = ['L1', 'L2', 'L3', 'N'];

/** Propriété du nœud : conducteurs choisis à la main (« L2+N », « L1+L3 »). */
export const CHOIX_PHASES = 'phaseChoisie';
/** Propriété d'un contact (contacteur, télérupteur, horloge…) : conducteurs qu'il coupe (« L1 », « L1+N »). */
export const CHOIX_COUPURE = 'coupureChoisie';

/**
 * Conducteurs actifs du réseau d'après le texte du dossier (« 3 × 400 V + N ~ 50 Hz », « 3N400 »…).
 * null : le texte ne le dit pas, ou se lit de deux façons (« 230/400 V + N ») : il faut le demander.
 */
export function reseauDe(tension: string): Fil[] | null {
  const s = tension.toUpperCase().replace(/\s+/g, '');
  const mots: string[] = tension.toUpperCase().match(/\p{L}+/gu) ?? [];
  // « N° », « PEN » : on ne sait pas si un neutre arrive.
  if (/N°/.test(s) || mots.includes('PEN')) return null;
  const n = /^(\d)N/.exec(s)?.[1];
  const fois = n ?? /^(\d)[X×*](?=\d{3})/.exec(s)?.[1];
  const cite = mots.some((m) => ['N', 'VN', 'NPE', 'VNPE'].includes(m) || /^(NEUTR|NULLEITER)/.test(m));
  const neutre = cite && !mots.some((m) => ['SANS', 'ZONDER', 'OHNE'].includes(m));
  // Deux tensions (« 3 × 230/400 V ») : il y a un neutre quelque part, mais arrive-t-il ici ? Rien ne le dit.
  const deux = /\d{3}V?\/\d{3}/.test(s);
  if (deux && (!fois || !cite)) return null;
  // « 230 V + N » : une phase et le neutre. À 400 V, ou avec un autre nombre à côté, ce n'est plus sûr.
  const nombres = s.replace(/[\d.,]+(HZ|K?A(?![A-Z]))/g, '').match(/\d+/g) ?? [];
  const mono = neutre && nombres.length === 1 && /^(1\d\d|2[0-5]\d)(?!\d)/.test(s);
  const phases = fois ? Number(fois) : mono ? 1 : 0;
  if (phases < 1 || phases > 3 || (phases === 1 && !neutre)) return null;
  return [...PHASES.slice(0, phases), ...(neutre ? (['N'] as Fil[]) : [])];
}

export type Alerte =
  /** Plus de pôles que de conducteurs actifs (4P sur un réseau à deux conducteurs). */
  | 'poles-en-trop'
  /** Le câble n'a pas assez de conducteurs pour tous les pôles qui l'alimentent (4P puis 3G2,5). */
  | 'cable-trop-petit'
  /** Un seul conducteur actif : le retour n'est pas écrit dans le schéma. */
  | 'un-seul-conducteur';

export interface Passage {
  entree: Fil[];
  /** Conducteurs qui passent par un pôle de l'appareil (vide : l'appareil ne coupe rien). */
  coupes: Fil[];
  sortie: Fil[];
  /** Choix possibles, quand il y en a plusieurs (vide : rien à choisir). */
  choix: Fil[][];
  /** Sortie proposée par le programme, pas encore choisie par l'électricien. */
  propose: boolean;
  /**
   * Contact de commande (contacteur, télérupteur, horloge…) : l'unifilaire n'écrit pas ses pôles. On propose
   * qu'il coupe la phase (les trois en triphasé) ; les autres façons possibles sont ici.
   */
  choixCoupure: Fil[][];
  /** Pôles écrits dans le schéma (0 : pas écrits). */
  poles: number;
  alerte?: Alerte;
}

const nombre = (v: unknown): number => {
  const x = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v.replace(',', '.')) : 0;
  return Number.isFinite(x) && x > 0 ? Math.floor(x) : 0;
};
const ranger = (f: readonly Fil[]): Fil[] => FILS.filter((x) => f.includes(x));
export const ecrireFils = (f: readonly Fil[]): string => ranger(f).join('+');
const memes = (a: readonly Fil[], b: readonly Fil[]) => ecrireFils(a) === ecrireFils(b);
export const estPhase = (f: Fil): boolean => f !== 'N';

/** Appareils du coffret dont les pôles coupent les conducteurs. */
export const A_POLES = new Set(['disjoncteur', 'differentiel', 'fusible', 'interrupteur']);

/** Propriété comme l'unifilaire l'écrit : une valeur absente du dossier prend celle affichée d'office. */
const lue = (n: Noeud, cle: string): unknown => {
  const type = typeElement(n.type);
  return type ? proprietesCompletes(type, n.proprietes)[cle] : n.proprietes[cle];
};

/** Commandes qui ont un contact dans le circuit de puissance (pas un variateur, ni une bobine seule). */
const A_CONTACT = new Set(['contacteur', 'telerupteur', 'relais', 'minuterie', 'horaire', 'crepusculaire', 'thermostat']);
export const estContact = (n: Noeud): boolean =>
  n.type === 'relais' && n.proprietes.partie !== 'bobine' && A_CONTACT.has(String(n.proprietes.type));
export const estBobine = (n: Noeud): boolean => n.type === 'relais' && n.proprietes.partie === 'bobine';

/**
 * Coupures possibles d'un contact : la phase, les phases, tous les conducteurs. Avec un neutre, toutes les phases
 * d'abord : couper L1 seule laisserait sous tension les circuits de L2.
 */
function coupuresPossibles(entree: readonly Fil[]): Fil[][] {
  const phases = entree.filter(estPhase);
  const listes =
    phases.length === 3
      ? [phases, [...entree]]
      : entree.includes('N')
        ? [phases, phases.slice(0, 1), [...entree]]
        : [phases.slice(0, 1), phases];
  return listes.filter((l, i) => l.length > 0 && listes.findIndex((m) => memes(l, m)) === i);
}

/** Conducteurs actifs écrits dans un câble (3G2,5 : 2 ; 3x2,5 : 3) ; 0 : pas écrit. */
export const actifsDuCable = (n: Noeud): number => {
  const total = nombre(lue(n, 'nbConducteurs'));
  return lue(n, 'terre') === false ? total : Math.max(0, total - 1);
};

/** Toutes les façons de prendre `k` conducteurs actifs parmi `dispo`, les plus courantes d'abord. */
export function choixPossibles(dispo: readonly Fil[], k: number): Fil[][] {
  const phases = ranger(dispo).filter(estPhase);
  const neutre = dispo.includes('N');
  if (k >= dispo.length) return [ranger(dispo)];
  if (k <= 1) return [...phases.map((p) => [p]), ...(neutre ? [['N'] as Fil[]] : [])];
  const paires: Fil[][] =
    phases.length === 3
      ? [
          ['L1', 'L2'],
          ['L2', 'L3'],
          ['L1', 'L3'],
        ]
      : phases.length === 2
        ? [[...phases]]
        : [];
  if (k === 2) return [...(neutre ? phases.map((p): Fil[] => [p, 'N']) : []), ...paires];
  return [...(phases.length === 3 ? [[...phases]] : []), ...(neutre ? paires.map((p): Fil[] => [...p, 'N']) : [])];
}

/** Choix écrit dans le nœud, s'il est encore possible (le réseau ou les pôles ont pu changer depuis). */
function choisi(n: Noeud, possibles: readonly Fil[][]): Fil[] | undefined {
  const v = n.proprietes[CHOIX_PHASES];
  if (typeof v !== 'string' || !v) return undefined;
  return possibles.find((c) => ecrireFils(c) === v);
}

/** Ce qui est derrière ne fait que passer le courant : on regarde plus loin. */
const TRAVERSES = new Set([
  'cable',
  'tableau',
  'jeu-de-barres',
  'bornier',
  'boite',
  'borne',
  'compteur',
  'contact',
  'relais',
  'sectionneur-fusible',
  'interrupteur-rotatif',
  'protection',
]);
/** Ni un besoin de neutre, ni un besoin de trois phases : ces appareils existent dans les deux. */
const SANS_AVIS = new Set([
  'moteur',
  'pompe',
  'chauffe-eau',
  'chauffage',
  'onduleur',
  'transformateur',
  'terre',
  'barrette-terre',
  'couteau-terre',
  'liaison-equipotentielle',
  'parafoudre',
  'texte-libre',
]);

/**
 * Ce que demande la suite du schéma (retour de l'utilisateur, 23/12/2026 : un 3x6 sans terre sur 3 × 400 V + N, vers
 * un coffret de circuits 230 V, c'est deux phases et le neutre) : le neutre, trois phases, les deux, ou rien de sûr.
 */
function demande(n: Noeud): { neutre: boolean; trois: boolean } {
  const r = { neutre: false, trois: false };
  for (const e of n.enfants) {
    const choix = e.proprietes[CHOIX_PHASES];
    const colonne = A_POLES.has(e.type) && typeElement(e.type)?.places[0] === 'colonne';
    const poles = colonne ? nombre(lue(e, 'poles')) : 0;
    if (typeof choix === 'string' && choix) {
      if (choix.includes('N')) r.neutre = true;
      if (PHASES.every((p) => choix.includes(p))) r.trois = true;
      continue;
    }
    if (e.type === 'prise' && nombre(lue(e, 'phases')) === 3) {
      r.trois = true;
      if (lue(e, 'neutre') === true) r.neutre = true;
    } else if (poles === 1 || poles === 2) r.neutre = true;
    else if (poles === 3) r.trois = true;
    else if (e.type === 'cable' && [1, 2].includes(actifsDuCable(e))) r.neutre = true;
    else if (e.type === 'tableau' && !e.enfants.some((x) => !SANS_AVIS.has(x.type))) r.neutre = true;
    else if (colonne || TRAVERSES.has(e.type)) {
      const suite = demande(e);
      r.neutre ||= suite.neutre;
      r.trois ||= suite.trois;
    } else if (!SANS_AVIS.has(e.type) && !(e.type === 'appareil' && e.proprietes.type === 'pompe-chaleur')) r.neutre = true;
  }
  return r;
}

/** Ce qui se pose sur le fil sans rien changer aux conducteurs qui passent (contacteur, bobine, compteur…). */
const SUR_LE_FIL = new Set(['relais', 'contact', 'borne', 'compteur', 'protection', 'sectionneur-fusible', 'interrupteur-rotatif']);
/** Câble qui part d'un appareil, même derrière un contacteur. */
const cableDe = (n: Noeud): Noeud | undefined => {
  for (const e of n.enfants) {
    const c = e.type === 'cable' ? e : SUR_LE_FIL.has(e.type) ? cableDe(e) : undefined;
    if (c) return c;
  }
  return undefined;
};

/** Tour de rôle d'un coffret : le circuit suivant prend la phase suivante. */
interface Tour {
  n: number;
}

/**
 * Barres où l'on peut faire glisser la phase `f` d'un circuit : le choix que ça donne, par barre. Les autres
 * conducteurs restent où ils sont. Une phase peut aller sur le neutre (L1+L2 redevient L1+N) ; l'inverse, qui met
 * le circuit en 400 V, se fait seulement dans la liste.
 */
export function glissements(p: Passage, f: Fil): Map<Fil, Fil[]> {
  const vers = new Map<Fil, Fil[]>();
  if (!estPhase(f) || !p.sortie.includes(f)) return vers;
  for (const g of FILS) {
    const choix = p.sortie.includes(g) ? undefined : p.choix.find((c) => memes(c, [...p.sortie.filter((x) => x !== f), g]));
    if (choix) vers.set(g, choix);
  }
  return vers;
}

/** Conducteurs de chaque élément du schéma. `reseau` : voir reseauDe. */
export function conducteurs(racine: Noeud, reseau: readonly Fil[]): Map<string, Passage> {
  const passages = new Map<string, Passage>();

  /** Prend `k` conducteurs parmi `dispo` : le choix de l'électricien, sinon le suivant à tour de rôle. */
  const prendre = (n: Noeud, dispo: Fil[], k: number, tour: Tour, troisPhases = false): Pick<Passage, 'sortie' | 'choix' | 'propose'> => {
    const possibles = choixPossibles(dispo, k);
    if (possibles.length <= 1) return { sortie: possibles[0] ?? dispo, choix: [], propose: false };
    const deja = choisi(n, possibles);
    // Trois conducteurs sur trois phases et neutre : deux phases et le neutre dès que la suite a besoin du neutre.
    if (k === 3 && !deja && !troisPhases && demande(n).neutre)
      return { sortie: possibles.find((c) => c.includes('N'))!, choix: possibles, propose: true };
    // À tour de rôle seulement entre les choix de même sorte (phase et neutre), pas les plus rares.
    const phases = dispo.filter(estPhase).length;
    const courants = k === 3 || phases < 2 ? 1 : k === 2 && dispo.includes('N') ? phases : Math.min(possibles.length, 3);
    const sortie = deja ?? possibles[k === 3 ? 0 : tour.n % courants]!;
    // Un choix à la main ne change que ce circuit : les propositions des autres restent où elles sont.
    if (k < 3) tour.n++;
    return { sortie, choix: possibles, propose: !deja };
  };

  const passer = (n: Noeud, entree: Fil[], tour: Tour): Passage => {
    const tout: Passage = { entree, coupes: [], sortie: entree, choix: [], propose: false, choixCoupure: [], poles: 0 };
    const lieu = typeElement(n.type)?.places[0];
    if (n.type === 'cable') {
      const actifs = actifsDuCable(n);
      if (!actifs || actifs >= entree.length) return tout;
      const pris = prendre(n, entree, actifs, tour);
      // Trois fils actifs qui suffisent à tout ce qui est derrière : courant, rien à signaler.
      const suite = demande(n);
      const suffit = pris.sortie.includes('N') ? !suite.trois : suite.trois && !suite.neutre;
      if (actifs === 3 && suffit) return { ...tout, ...pris };
      return { ...tout, ...pris, alerte: actifs === 1 ? 'un-seul-conducteur' : 'cable-trop-petit' };
    }
    if (estContact(n)) {
      const choixCoupure = coupuresPossibles(entree);
      const voulu = choixCoupure.find((c) => ecrireFils(c) === n.proprietes[CHOIX_COUPURE]);
      return { ...tout, coupes: voulu ?? choixCoupure[0] ?? [], choixCoupure, propose: !voulu && choixCoupure.length > 1 };
    }
    if (!A_POLES.has(n.type) || lieu !== 'colonne') return tout;
    const poles = nombre(lue(n, 'poles'));
    if (!poles) return { ...tout, coupes: entree };
    // Appareil 4 pôles sur trois conducteurs (trois phases, ou deux phases et le neutre) : courant, un pôle reste libre.
    if (poles === 4 && entree.length === 3) return { ...tout, coupes: entree, poles };
    if (poles > entree.length) return { ...tout, coupes: entree, poles, alerte: 'poles-en-trop' };
    if (poles === entree.length) return { ...tout, coupes: entree, poles };
    if (poles === 1) {
      // Un pôle : il coupe la phase ; l'autre conducteur (neutre, ou deuxième phase) passe à côté.
      const pris = prendre(n, entree, 2, tour);
      return { ...tout, ...pris, coupes: [pris.sortie.find(estPhase) ?? pris.sortie[0]!], poles };
    }
    const cable = cableDe(n);
    const quatre = poles === 3 && !!cable && actifsDuCable(cable) !== 3;
    const pris = prendre(n, entree, poles, tour, quatre);
    // Trois pôles et un câble à quatre conducteurs actifs : le neutre passe à côté.
    const neutreAcote = poles === 3 && memes(pris.sortie, PHASES) && entree.includes('N') && !!cable && actifsDuCable(cable) >= 4;
    return { ...tout, ...pris, coupes: pris.sortie, sortie: neutreAcote ? [...pris.sortie, 'N'] : pris.sortie, poles };
  };

  /** `dehors` : premier tableau, ou un câble y mène ; c'est alors un vrai coffret (comme dans schema/structure.ts). */
  const aller = (n: Noeud, entree: Fil[], tour: Tour, dehors: boolean) => {
    const p = passer(n, entree, tour);
    passages.set(n.id, p);
    // Chaque coffret répartit ses circuits à partir de L1 ; de simples barres derrière un différentiel continuent.
    const tableau = typeElement(n.type)?.tableau === true;
    const coffret = tableau && (dehors || String(n.proprietes.marque ?? '').trim() !== '');
    const suivant = coffret ? { n: 0 } : tour;
    const apres = tableau ? false : n.type === 'cable' || (dehors && (n === racine || n.enfants.length < 2));
    for (const e of n.enfants) aller(e, p.sortie, suivant, apres);
  };
  aller(racine, ranger(reseau), { n: 0 }, true);
  return passages;
}

/**
 * Numéros de bornes écrits seulement s'ils sont les mêmes partout : A1 et A2 pour la bobine d'un contacteur,
 * d'un relais ou d'un télérupteur ; 1-2, 3-4… pour les pôles d'un contacteur ou d'un télérupteur. Ceux d'une
 * minuterie ou d'une horloge (N, 3, 4…) changent selon la marque : rien n'est écrit.
 */
export const bobineNumerotee = (n: Noeud): boolean => ['contacteur', 'relais', 'telerupteur'].includes(String(n.proprietes.type));
export const contactNumerote = (n: Noeud): boolean => ['contacteur', 'telerupteur'].includes(String(n.proprietes.type));
