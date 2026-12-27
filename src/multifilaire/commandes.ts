// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Multifilaire : comment chaque ligne du schéma unifilaire se raccorde vraiment. Une ligne (interrupteur
// puis lampes, boutons puis télérupteur…) est d'abord lue comme un « barreau » (montage certain), sinon
// comme un « bloc » qui renvoie à l'unifilaire : jamais un câblage deviné.
// Ensuite `analyserLignes` partage le tout comme un vrai dossier de coffret : sur les feuilles « Commande »
// les bobines et ce qui les commande ; sur les feuilles « Puissance » les contacts des appareils du coffret
// et leur départ ; les interrupteurs des pièces, qui ne reviennent pas au coffret, sont seulement cités.

import { parcourir } from '../modele/arbre';
import type { Noeud } from '../modele/types';

/** Ce qui est alimenté au bout d'une commande : l'élément, et ce qui le suit (lampes pontées, appareil branché…). */
export interface Charge {
  noeud: Noeud;
  sorte: 'lampe' | 'moteur' | 'bobine' | 'autre';
}

export type Barreau =
  /** Contacts à la suite sur la phase, puis les charges en parallèle. */
  | { genre: 'serie'; contacts: Noeud[]; charges: Charge[] }
  /** Interrupteur à deux pôles : il coupe aussi l'autre conducteur. */
  | { genre: 'bipolaire'; interrupteur: Noeud; charges: Charge[] }
  /** Va-et-vient, permutateurs, va-et-vient. */
  | { genre: 'va-et-vient'; interrupteurs: Noeud[]; charges: Charge[] }
  /** Double allumage : deux contacts, deux départs. */
  | { genre: 'double'; interrupteur: Noeud; charges: [Charge[], Charge[]] }
  /** Interrupteur de volet : montée et descente du même moteur. */
  | { genre: 'volet'; interrupteur: Noeud; moteur: Charge }
  /** Boutons-poussoirs en parallèle qui alimentent directement les charges (sonnette…). */
  | { genre: 'boutons'; boutons: Noeud[]; charges: Charge[] }
  /** Boutons-poussoirs en parallèle sur une bobine ; le contact alimente les charges (vides : contact ailleurs). */
  | { genre: 'relais'; boutons: Noeud[]; relais: Noeud; charges: Charge[] }
  | { genre: 'bloc'; noeuds: Noeud[]; raison: Raison };

export type Raison = 'domotique' | 'montage' | 'incomplet' | 'tension' | 'phases';

const COMMANDES = new Set([
  'interrupteur',
  'bouton-poussoir',
  'relais',
  'detecteur-mouvement',
  'module',
  'unite-commande',
  'ecran-tactile',
]);
const DOMOTIQUE = new Set(['module', 'unite-commande', 'ecran-tactile']);
/** Contacts simples posés en série sur la phase, sans bouton : ils se commandent tout seuls. */
const AUTOMATIQUES = new Set(['horaire', 'crepusculaire', 'thermostat']);
/** Appareils à bobine commandés par des boutons-poussoirs. */
const A_BOBINE = new Set(['telerupteur', 'minuterie', 'relais', 'contacteur']);

const contient = (n: Noeud, test: (x: Noeud) => boolean): boolean => test(n) || n.enfants.some((e) => contient(e, test));
const type = (n: Noeud) => String(n.proprietes.type ?? '');

/**
 * Télérupteur, minuterie, horloge… d'une ligne : l'unifilaire ne dit pas s'il est dans le coffret. On propose
 * qu'il y soit ; `true` : l'électricien a dit dehors, `false` : il a confirmé dedans.
 */
export const HORS_COFFRET = 'horsCoffret';
/** Appareil d'une ligne dont l'électricien peut dire s'il est dans le coffret (une moitié repérée y est toujours). */
export const placeAuChoix = (n: Noeud): boolean =>
  n.type === 'relais' &&
  !['bobine', 'contact'].includes(String(n.proprietes.partie)) &&
  (A_BOBINE.has(type(n)) || AUTOMATIQUES.has(type(n))) &&
  type(n) !== 'thermostat';
export const estDehors = (n: Noeud): boolean => n.proprietes[HORS_COFFRET] === true;
/** Contact dans le coffret : tout relais, sauf un thermostat (dans la pièce) et ce qui est dit dehors. */
const dansLeCoffret = (n: Noeud): boolean => n.type === 'relais' && type(n) !== 'thermostat' && !(placeAuChoix(n) && estDehors(n));
const oui = (n: Noeud, cle: string) => n.proprietes[cle] === true;
const poles = (n: Noeud) => Number(n.proprietes.poles ?? 0) || 0;

/** Enfants d'un élément, à travers les câbles (un câble entre deux points ne change rien au raccordement). */
function suivants(n: Noeud): Noeud[] {
  return n.enfants.flatMap((e) => (e.type === 'cable' ? suivants(e) : e.type === 'texte-libre' ? [] : [e]));
}

const branche = (n: Noeud): Noeud[] => {
  const l: Noeud[] = [];
  parcourir(n, (x) => {
    if (x.type !== 'cable' && x.type !== 'texte-libre') l.push(x);
  });
  return l;
};

/** Tous les éléments de ces branches, chacun une seule fois (les lampes pontées sont l'une derrière l'autre). */
export const toutCe = (noeuds: readonly Noeud[]): Noeud[] => [...new Map(noeuds.flatMap(branche).map((n) => [n.id, n])).values()];

/** Charges en parallèle ; null s'il y a encore une commande derrière. */
function lireCharges(enfants: readonly Noeud[]): Charge[] | null {
  const charges: Charge[] = [];
  for (const n of enfants) {
    if (n.type === 'relais' && n.proprietes.partie === 'bobine' && !suivants(n).length) {
      if (!bobineSurLeReseau(n)) return null;
      charges.push({ noeud: n, sorte: 'bobine' });
      continue;
    }
    if (COMMANDES.has(n.type) || contient(n, (x) => COMMANDES.has(x.type))) return null;
    const lampe = n.type === 'point-lumineux' || n.type === 'ballast';
    charges.push({ noeud: n, sorte: lampe ? 'lampe' : n.type === 'moteur' ? 'moteur' : 'autre' });
    // Lampe derrière une lampe : pontée, donc en parallèle. Derrière une prise ou un transformateur, c'est
    // l'appareil branché : il fait partie de la même charge.
    if (lampe) charges.push(...(lireCharges(suivants(n)) ?? []));
  }
  return charges;
}

/** Une bobine 12 ou 24 V a sa propre source, que l'unifilaire n'écrit pas : on ne la met pas sur le réseau. */
export const bobineSurLeReseau = (n: Noeud): boolean => {
  const volts = /\d+/.exec(String(n.proprietes.bobine ?? ''))?.[0];
  return !volts || Number(volts) >= 100;
};

const bloc = (n: Noeud, raison: Raison): Barreau => ({ genre: 'bloc', noeuds: branche(n), raison });

/** Barreaux d'une ligne du schéma. Vide : rien n'y est commandé (prises, lampes sans interrupteur). */
export function barreaux(ligne: Noeud): Barreau[] {
  if (ligne.type === 'cable') return ligne.enfants.flatMap(barreaux);
  if (contient(ligne, (n) => DOMOTIQUE.has(n.type))) return [bloc(ligne, 'domotique')];
  if (!COMMANDES.has(ligne.type)) return suivants(ligne).flatMap(barreaux);
  if (ligne.type === 'interrupteur') return [interrupteur(ligne)];
  if (ligne.type === 'bouton-poussoir') return [boutons(ligne)];
  return [enSerie(ligne)];
}

function interrupteur(n: Noeud): Barreau {
  if (oui(n, 'volets')) {
    const s = suivants(n);
    const moteur = s.length === 1 && s[0]!.type === 'moteur' ? s[0]! : null;
    if (!moteur || !['simple', 'double-allumage'].includes(type(n)) || poles(n) > 1) return bloc(n, s.length ? 'montage' : 'incomplet');
    return { genre: 'volet', interrupteur: n, moteur: { noeud: moteur, sorte: 'moteur' } };
  }
  const liste = [n];
  let fin = n;
  for (;;) {
    const s = suivants(fin);
    if (s.length !== 1 || s[0]!.type !== 'interrupteur') break;
    fin = s[0]!;
    liste.push(fin);
  }
  const reste = suivants(fin);
  if (!reste.length) return bloc(n, 'incomplet');
  if (liste.length === 1) {
    if (type(n) === 'double-allumage' && poles(n) <= 1) {
      if (reste.length !== 2) return bloc(n, 'montage');
      const [a, b] = reste.map((x) => lireCharges([x]));
      return a && b ? { genre: 'double', interrupteur: n, charges: [a, b] } : bloc(n, 'montage');
    }
    if (type(n) === 'va-et-vient' || type(n) === 'permutateur') return bloc(n, 'incomplet');
    if (type(n) !== 'simple' || poles(n) > 2) return bloc(n, 'montage');
    if (poles(n) < 2) return enSerie(n);
    const charges = lireCharges(reste);
    return charges ? { genre: 'bipolaire', interrupteur: n, charges } : bloc(n, 'montage');
  }
  const juste =
    liste.every((x, i) => type(x) === (i === 0 || i === liste.length - 1 ? 'va-et-vient' : 'permutateur') && poles(x) <= 1) &&
    !liste.some((x) => oui(x, 'volets'));
  const charges = juste ? lireCharges(reste) : null;
  return charges ? { genre: 'va-et-vient', interrupteurs: liste, charges } : bloc(n, 'montage');
}

/** Interrupteur simple, détecteur, horloge, crépusculaire, thermostat, contact d'un contacteur : à la suite. */
function enSerie(n: Noeud): Barreau {
  const contacts: Noeud[] = [];
  let x = n;
  for (;;) {
    const automatique =
      x.type === 'detecteur-mouvement' ||
      (x.type === 'relais' &&
        (x.proprietes.partie === 'contact' ? A_BOBINE.has(type(x)) || AUTOMATIQUES.has(type(x)) : AUTOMATIQUES.has(type(x))) &&
        x.proprietes.partie !== 'bobine');
    const simple = x.type === 'interrupteur' && type(x) === 'simple' && poles(x) < 2 && !oui(x, 'volets');
    // Deux interrupteurs simples l'un derrière l'autre : l'unifilaire ne dit pas s'ils sont en série.
    if (!(automatique || (simple && !contacts.some((c) => c.type === 'interrupteur')))) break;
    contacts.push(x);
    const s = suivants(x);
    if (s.length !== 1 || !COMMANDES.has(s[0]!.type) || (s[0]!.type === 'relais' && s[0]!.proprietes.partie === 'bobine')) {
      const charges = lireCharges(s);
      if (!s.length) return bloc(n, 'incomplet');
      return charges ? { genre: 'serie', contacts, charges } : bloc(n, 'montage');
    }
    x = s[0]!;
  }
  if (n.type === 'relais' && n.proprietes.partie === 'bobine') {
    const charges = lireCharges([n]);
    if (charges) return { genre: 'serie', contacts: [], charges };
    return bloc(n, suivants(n).length ? 'montage' : 'tension');
  }
  return bloc(n, 'montage');
}

function boutons(n: Noeud): Barreau {
  const liste = [n];
  let fin = n;
  for (;;) {
    const s = suivants(fin);
    if (s.length !== 1 || s[0]!.type !== 'bouton-poussoir') break;
    fin = s[0]!;
    liste.push(fin);
  }
  const s = suivants(fin);
  if (!s.length) return bloc(n, 'incomplet');
  if (liste.some((b) => Number(b.proprietes.contacts ?? 1) > 1 || oui(b, 'volets') || oui(b, 'variateur'))) return bloc(n, 'montage');
  const [seul] = s;
  if (s.length === 1 && seul!.type === 'relais') {
    const r = seul!;
    if (!A_BOBINE.has(type(r)) || r.proprietes.partie === 'contact') return bloc(n, 'montage');
    if (!bobineSurLeReseau(r)) return bloc(n, 'tension');
    const apres = suivants(r);
    const charges = lireCharges(apres);
    if (!charges || (r.proprietes.partie === 'bobine' && apres.length)) return bloc(n, 'montage');
    if (r.proprietes.partie !== 'bobine' && !apres.length) return bloc(n, 'incomplet');
    return { genre: 'relais', boutons: liste, relais: r, charges };
  }
  const charges = lireCharges(s);
  return charges ? { genre: 'boutons', boutons: liste, charges } : bloc(n, 'montage');
}

/** Tous les éléments représentés par un barreau (contrôle : chaque commande une seule fois). */
export function elementsDe(b: Barreau): Noeud[] {
  const charges = (l: readonly Charge[]) => l.map((c) => c.noeud);
  switch (b.genre) {
    case 'serie':
      return [...b.contacts, ...charges(b.charges)];
    case 'bipolaire':
      return [b.interrupteur, ...charges(b.charges)];
    case 'va-et-vient':
      return [...b.interrupteurs, ...charges(b.charges)];
    case 'double':
      return [b.interrupteur, ...charges(b.charges.flat())];
    case 'volet':
      return [b.interrupteur, b.moteur.noeud];
    case 'boutons':
      return [...b.boutons, ...charges(b.charges)];
    case 'relais':
      return [...b.boutons, b.relais, ...charges(b.charges)];
    case 'bloc':
      return b.noeuds;
  }
}

// ----- Puissance et commande -----

/** Ce qui ferme le circuit d'une bobine, de haut en bas ; `dehors` : hors du coffret, donc entre deux bornes. */
export interface Etage {
  genre: 'contact' | 'boutons' | 'va-et-vient';
  noeuds: Noeud[];
  dehors: boolean;
}

export type Commande =
  | { genre: 'bobine'; etages: Etage[]; bobines: Noeud[]; /** Ce qu'alimente le contact du même appareil. */ alimente: Noeud[] }
  | { genre: 'bloc'; noeuds: Noeud[]; raison: Raison };

/** Départ d'un appareil du coffret : ses contacts à la suite, puis ce qu'il alimente. */
export interface Sortie {
  contacts: Noeud[];
  noeuds: Noeud[];
}

export interface Analyse {
  commandes: Commande[];
  sorties: Sortie[];
  /** Éléments alimentés directement par le circuit (interrupteurs des pièces compris). */
  directs: Noeud[];
}

const contactSeul = (noeud: Noeud, dehors: boolean): Etage => ({ genre: 'contact', noeuds: [noeud], dehors });

/**
 * Bobines posées dans la colonne du coffret, avec les contacts juste au-dessus d'elles : tout est dans le coffret.
 * Plusieurs bobines (une horloge et trois contacteurs) : en parallèle, sous les mêmes contacts.
 */
export function commandesDeColonne(contacts: readonly Noeud[], bobines: readonly Noeud[]): Commande[] {
  const surReseau = bobines.filter(bobineSurLeReseau);
  const autres = bobines.filter((n) => !bobineSurLeReseau(n));
  const l: Commande[] = [];
  if (surReseau.length) l.push({ genre: 'bobine', etages: contacts.map((n) => contactSeul(n, false)), bobines: surReseau, alimente: [] });
  if (autres.length) l.push({ genre: 'bloc', noeuds: [...(surReseau.length ? [] : contacts), ...autres], raison: 'tension' });
  return l;
}

export const noeudsDeCommande = (c: Commande): Noeud[] =>
  c.genre === 'bloc' ? c.noeuds : [...c.etages.flatMap((e) => e.noeuds), ...c.bobines];

/** Une bobine se dessine entre deux conducteurs ; sur trois phases, on ne sait pas lesquels. */
export const surDeuxFils = (c: Commande, fils: number): Commande =>
  c.genre === 'bloc' || fils === 2 ? c : { genre: 'bloc', noeuds: noeudsDeCommande(c), raison: 'phases' };

function lireBarreau(b: Barreau): { commandes?: Commande[]; sortie?: Sortie } {
  const lebloc = (raison: Raison = 'montage') => ({ commandes: [{ genre: 'bloc' as const, noeuds: elementsDe(b), raison }] });
  const bobine = (etages: Etage[], charges: readonly Charge[]) => ({
    commandes: [{ genre: 'bobine' as const, etages, bobines: charges.map((c) => c.noeud), alimente: [] }],
  });
  switch (b.genre) {
    case 'bloc':
      return b.noeuds.some((n) => DOMOTIQUE.has(n.type) || (n.type === 'relais' && dansLeCoffret(n))) ? lebloc(b.raison) : {};
    case 'relais': {
      const bobines = b.charges.filter((c) => c.sorte === 'bobine').length;
      if (bobines && (bobines < b.charges.length || !dansLeCoffret(b.relais))) return lebloc();
      if (!dansLeCoffret(b.relais)) return {};
      const commande: Commande = {
        genre: 'bobine',
        etages: [{ genre: 'boutons', noeuds: b.boutons, dehors: true }],
        bobines: [b.relais],
        alimente: b.charges.map((c) => c.noeud),
      };
      // Le contact de ce relais ferme le circuit d'une autre bobine (minuterie puis contacteur) : tout est en commande.
      if (bobines) return { commandes: [{ ...commande, alimente: [] }, ...bobine([contactSeul(b.relais, false)], b.charges).commandes] };
      return b.charges.length
        ? { commandes: [commande], sortie: { contacts: [b.relais], noeuds: commande.alimente } }
        : { commandes: [commande] };
    }
    case 'serie': {
      const bobines = b.charges.filter((c) => c.sorte === 'bobine').length;
      if (bobines && bobines < b.charges.length) return lebloc();
      if (bobines)
        return bobine(
          b.contacts.map((n) => contactSeul(n, !dansLeCoffret(n))),
          b.charges,
        );
      const nb = b.contacts.findIndex((n) => !dansLeCoffret(n));
      const contacts = nb < 0 ? b.contacts : b.contacts.slice(0, nb);
      const reste = b.contacts.slice(contacts.length);
      // Le fil revient au coffret après un interrupteur : montage rare, l'unifilaire ne suffit pas.
      if (reste.some(dansLeCoffret)) return lebloc();
      return contacts.length ? { sortie: { contacts, noeuds: [...reste, ...b.charges.map((c) => c.noeud)] } } : {};
    }
    case 'boutons':
    case 'va-et-vient': {
      const bobines = b.charges.filter((c) => c.sorte === 'bobine').length;
      if (!bobines) return {};
      if (bobines < b.charges.length) return lebloc();
      return bobine([{ genre: b.genre, noeuds: b.genre === 'boutons' ? b.boutons : b.interrupteurs, dehors: true }], b.charges);
    }
    case 'bipolaire':
      return b.charges.some((c) => c.sorte === 'bobine') ? lebloc() : {};
    case 'double':
      return b.charges.flat().some((c) => c.sorte === 'bobine') ? lebloc() : {};
    case 'volet':
      return {};
  }
}

/** Partage les lignes d'un circuit entre la feuille de puissance et la feuille de commande. */
export function analyserLignes(lignes: readonly Noeud[], fils: number): Analyse {
  const a: Analyse = { commandes: [], sorties: [], directs: [] };
  const pris = new Set<string>();
  for (const b of lignes.flatMap(barreaux)) {
    const { commandes: lues = [], sortie: lue } = lireBarreau(b);
    const commandes = lues.map((c) => surDeuxFils(c, fils));
    // Commande pas dessinée parce que le circuit a plus de deux fils : ce que coupe son contact n'est pas sûr non plus.
    const sortie = commandes.some((c) => c.genre === 'bloc') ? undefined : lue;
    for (const c of commandes) {
      a.commandes.push(c);
      // Un montage pas dessiné reste cité sous le départ : on ne sait pas ce qui sort du coffret.
      if (c.genre === 'bobine') for (const n of noeudsDeCommande(c)) pris.add(n.id);
    }
    if (sortie) {
      a.sorties.push(sortie);
      for (const n of [...sortie.contacts, ...sortie.noeuds.flatMap(branche)]) pris.add(n.id);
    }
  }
  a.directs = lignes.flatMap(branche).filter((n) => !pris.has(n.id));
  return a;
}
