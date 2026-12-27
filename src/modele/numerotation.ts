// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Lettres des circuits et numéros des points (RGIE Livre 1, sous-section 3.1.2.1.a) :
// « Chaque circuit élémentaire est identifié par une lettre majuscule de l'alphabet.
// Chaque point lumineux, chaque socle de prise de courant et chaque unité de commande sont
// identifiés par un numéro donnant l'ordre dans lequel on rencontre ces éléments dans le
// circuit élémentaire en partant du dispositif de protection contre les surintensités. »
//
// Ils ne sont jamais enregistrés : on les recalcule à chaque modification, ils sont donc
// toujours justes. Règles reprises de Trikker :
// - la lettre va au premier disjoncteur (ou fusible) de chaque départ, dans l'ordre du schéma ;
// - une lettre imposée (« lettre fixe ») est retirée de la série automatique ;
// - une lettre fixe faite d'un espace alimente un sous-tableau sans consommer de lettre ;
// - un tableau qui a une marque (ex. « 2/ ») préfixe ses lettres et recommence à A ; le
//   préfixe porte le nom du tableau divisionnaire : « TD2/A », donc « TD2/A1 » sur le plan ;
// - chaque ligne d'un circuit reçoit un numéro (1, 2…) ; un interrupteur porte le numéro
//   de la ligne, donc du point lumineux qu'il commande ;
// - derrière un module domotique, chaque ligne du module a son propre numéro.

import { estProtection, typeElement } from './elements';
import { lettre } from './format';
import { parcourir } from './arbre';
import type { Noeud } from './types';
import { analyserSchema, type Bus } from '../schema/structure';

export interface Repere {
  /** Lettre complète du circuit (avec la marque du tableau), ex. « A » ou « TD2/B ». */
  circuit?: string;
  /** Numéro de la ligne dans le circuit. */
  numero?: number;
  /** Ce nœud porte la lettre du circuit (on l'écrit à côté de lui). */
  porteLettre?: boolean;
  /** Point d'une domotique pas encore relié (pas d'adresse) : pas de numéro, « ? » sur le plan. */
  aRelier?: boolean;
}

/** Marques posées par « Créer une domotique » sur ses modules et son câble de bus (plan/domotique-plan.ts). */
export const RANGER_DOMOTIQUE = 'rangerDomotique';
export const LIGNES_DOMOTIQUE = 'lignesDomotique';
/** Module « Alimentation » seul d'une domotique sans carte de sorties (24/11/2026). */
export const ALIMENTATION_SEULE = 'alimentationSeule';

const COMMANDES = new Set(['bouton-poussoir', 'unite-commande', 'detecteur-mouvement', 'module', 'ecran-tactile']);

/** Domotique : une commande (entrée : bouton, détecteur…) ou ce qu'elle commande (sortie). */
export function fonctionDomotique(n: Noeud): 'entree' | 'sortie' {
  const f = n.proprietes.fonctionDomotique;
  return f === 'entree' || f === 'sortie' ? f : COMMANDES.has(n.type) ? 'entree' : 'sortie';
}

/** Numéros des adresses domotiques d'un nœud (« X3, X5 » → 3, 5). */
function numerosAdresses(n: Noeud): number[] {
  const r: number[] = [];
  for (const a of String(n.proprietes.adresse ?? '').split(/[,;]/)) {
    const m = /^\s*X?(\d+)\s*$/i.exec(a);
    if (m) r.push(Number(m[1]));
  }
  return r;
}

/**
 * Domotique créée par le programme (demande de l'utilisateur du 24/11/2026) : derrière ses modules,
 * chaque point (bouton, lampe…) est numéroté dans l'ordre des liaisons, c'est-à-dire de son adresse
 * (X1, X2… donnée à chaque liaison) : la première liaison fait A1 et B1, la deuxième A2 et B2,
 * quel que soit l'ordre de pose. Un point pas encore relié n'a pas de numéro (« ? » sur le plan) :
 * avant, tous les boutons du bus portaient le même (A1), et les lampes pas reliées aussi.
 * Un relais ou un télérupteur prend le numéro de ce qu'il alimente.
 */
function numeroterDomotique(racine: Noeud, reperes: Map<string, Repere>): void {
  const points: Noeud[] = [];
  const relais: Noeud[] = [];
  const aller = (n: Noeud, marque: boolean) => {
    const ici = marque || n.proprietes[RANGER_DOMOTIQUE] === true || n.proprietes[LIGNES_DOMOTIQUE] === true;
    if (marque && reperes.get(n.id)?.circuit) {
      if (n.type === 'relais') relais.push(n);
      else if (n.type !== 'module' && n.type !== 'cable') points.push(n);
    }
    for (const e of n.enfants) aller(e, ici);
  };
  aller(racine, false);
  // Une adresse relie quelque chose seulement si une commande et un point la partagent : une lampe
  // déliée garde son adresse, mais redevient « ? » (et ne compte plus dans les numéros).
  const entrees = new Set<number>();
  const sorties = new Set<number>();
  parcourir(racine, (n) => {
    for (const a of numerosAdresses(n)) (fonctionDomotique(n) === 'entree' ? entrees : sorties).add(a);
  });
  const premiereReliee = (n: Noeud) => numerosAdresses(n).find((a) => entrees.has(a) && sorties.has(a));
  const adresses = new Map<string, Set<number>>();
  for (const n of points) {
    const a = premiereReliee(n);
    const c = reperes.get(n.id)!.circuit!;
    if (a !== undefined) adresses.set(c, (adresses.get(c) ?? new Set()).add(a));
  }
  const rangs = new Map([...adresses].map(([c, l]) => [c, new Map([...l].sort((x, y) => x - y).map((a, i) => [a, i + 1]))]));
  for (const n of points) {
    const r = reperes.get(n.id)!;
    const a = premiereReliee(n);
    const numero = a === undefined ? undefined : rangs.get(r.circuit!)?.get(a);
    const { numero: _, aRelier: __, ...reste } = r;
    reperes.set(n.id, numero === undefined ? { ...reste, aRelier: true } : { ...reste, numero });
  }
  for (const n of relais) {
    let min: number | undefined;
    parcourir(n, (x) => {
      const v = x === n ? undefined : reperes.get(x.id)?.numero;
      if (v !== undefined && (min === undefined || v < min)) min = v;
    });
    const { numero: _, aRelier: __, ...reste } = reperes.get(n.id)!;
    reperes.set(n.id, min === undefined ? { ...reste, aRelier: true } : { ...reste, numero: min });
  }
}

/**
 * Préfixe des circuits d'un tableau divisionnaire : la marque « 2/ » devient « TD2/ », comme le
 * nom du coffret (« TD2 »). Une marque déjà écrite « TD2/ » n'est pas doublée.
 */
export function prefixeCircuits(marque: string): string {
  const m = marque.trim().replace(/\/$/, '');
  if (!m) return '';
  return `${/^TD/i.test(m) ? m : `TD${m}`}/`;
}

interface Compteur {
  n: number;
  prefixe: string;
}

/** Le bus a-t-il au moins un départ protégé (disjoncteur, fusible…) ? */
export function aDesProtections(b: Bus): boolean {
  return b.colonnes.some(
    (c) => c.pile.some((n) => estProtection(typeElement(n.type), n.proprietes)) || (c.sousBus ? aDesProtections(c.sousBus) : false),
  );
}

export function numeroter(racine: Noeud): Map<string, Repere> {
  const reperes = new Map<string, Repere>();
  const fixes = new Set<string>();
  parcourir(racine, (n) => {
    const f = n.proprietes.lettreFixe;
    if (typeof f === 'string' && f.trim()) fixes.add(f.trim());
  });

  const marquer = (n: Noeud, r: Repere) => parcourir(n, (x) => reperes.set(x.id, { ...reperes.get(x.id), ...r }));

  // Une ligne porte un numéro ; derrière un module domotique, chaque ligne du module (bouton
  // poussoir → relais → lampe) a le sien, à la suite. Le module n'est pas un point (ni lampe, ni
  // prise, ni commande) : sa première ligne prend son numéro (A1, A2… et pas A2, A3… ; demande de
  // l'utilisateur le 22/11/2026). Renvoie le numéro suivant.
  const numeroterLigne = (ligne: Noeud, circuit: string | undefined, numero: number): number => {
    let suivant = numero;
    const aller = (n: Noeud) => {
      reperes.set(n.id, { ...reperes.get(n.id), circuit, numero });
      if (n.type === 'module' && n.enfants.length)
        for (const e of n.enfants) {
          // Câbles derrière le module (5/12/2026) : un câble qui part d'un point (bouton ponté en TGGF
          // vers le suivant) commence un nouveau numéro, et chaque ligne d'un même câble a le sien ;
          // ainsi A1, A2, A3… que les points soient pontés, côte à côte ou chacun sur son câble.
          const pointe = (x: Noeud) => x.type !== 'cable' && x.type !== 'module' && x.type !== 'relais';
          const numeroterSous = (x: Noeud, numero: number, apresPoint: boolean): void => {
            reperes.set(x.id, { ...reperes.get(x.id), circuit, numero });
            const plusieurs = x.type === 'cable' && x.enfants.length > 1;
            for (const [i, y] of x.enfants.entries()) {
              // Branches côte à côte derrière un point ou un relais (bouton de 4, une lampe par touche ;
              // un bouton qui commande deux prises ; deux lampes derrière un même télérupteur) : chacune
              // a son numéro (A1, A2…), même commandées par la même adresse. Sa règle du 5/12/2026 au
              // soir, redite le 6/12 : chaque lampe a toujours un nom différent.
              const separee = (pointe(x) || x.type === 'relais') && i > 0 && y.type !== 'cable';
              const nouveau = (y.type === 'cable' && (apresPoint || pointe(x))) || (plusieurs && i > 0) || separee;
              numeroterSous(y, nouveau ? suivant++ : numero, apresPoint || pointe(x));
            }
          };
          numeroterSous(e, suivant++, false);
        }
      else n.enfants.forEach(aller);
    };
    aller(ligne);
    return Math.max(suivant, numero + 1);
  };

  const suivante = (c: Compteur): string => {
    while (fixes.has(lettre(c.n))) c.n++;
    return lettre(c.n++);
  };

  // herite : départs sans protection propre (télérupteurs, contacteurs… placés dans le tableau
  // derrière un disjoncteur) : ils font partie du circuit de ce disjoncteur, numérotés à la suite.
  const numeroterBus = (b: Bus, parent: Compteur, herite?: { circuit: string | undefined; numero: { n: number } }) => {
    const marque = b.tableau ? String(b.proprietaire.proprietes.marque ?? '').trim() : '';
    const c: Compteur = marque ? { n: 0, prefixe: prefixeCircuits(marque) } : parent;
    for (const col of b.colonnes) {
      const porteur = col.pile.find((n) => estProtection(typeElement(n.type), n.proprietes));
      let circuit: string | undefined;
      if (porteur) {
        const fixe = porteur.proprietes.lettreFixe;
        if (typeof fixe === 'string' && fixe !== '') circuit = fixe.trim() ? c.prefixe + fixe.trim() : undefined;
        // Protection générale qui alimente une ligne de répartition (disjoncteur différentiel
        // 300 mA du coffret…) : ce n'est pas un circuit, pas de lettre.
        else if (col.sousBus && !col.sousBus.tableau && !col.sousBus.boitier && aDesProtections(col.sousBus)) circuit = undefined;
        else circuit = c.prefixe + suivante(c);
        if (circuit) reperes.set(porteur.id, { ...reperes.get(porteur.id), porteLettre: true });
      } else if (herite) circuit = herite.circuit;
      if (circuit) {
        for (const n of col.pile) reperes.set(n.id, { ...reperes.get(n.id), circuit });
      }
      const compte = !porteur && herite ? herite.numero : { n: 1 };
      for (const ligne of col.lignes) compte.n = numeroterLigne(ligne, circuit, compte.n);
      // Onduleur : lui et ses départs (panneaux, batterie) font partie du circuit qui l'alimente.
      if (col.sousBus?.boitier) marquer(col.sousBus.proprietaire, { circuit });
      else if (col.sousBus)
        numeroterBus(col.sousBus, c, porteur ? (aDesProtections(col.sousBus) ? undefined : { circuit, numero: compte }) : herite);
    }
  };

  for (const a of analyserSchema(racine)) {
    if (a.bus) numeroterBus(a.bus, { n: 0, prefixe: '' });
  }
  numeroterDomotique(racine, reperes);
  return reperes;
}

/**
 * Numéros des différentiels (« D1 », « D2 »…), dans l'ordre du schéma, comme les lettres des
 * circuits : calculés, jamais enregistrés. Un numéro tapé à la main (champ « repère ») est gardé
 * et n'est pas redonné à un autre. Un disjoncteur différentiel qui porte une lettre de circuit
 * n'en reçoit pas (il est repéré par sa lettre). Servent au schéma et aux étiquettes du coffret.
 */
export function numerosDifferentiels(racine: Noeud): Map<string, string> {
  const manuels = new Set<string>();
  parcourir(racine, (n) => {
    const m = n.type === 'differentiel' ? String(n.proprietes.repere ?? '').trim() : '';
    if (m) manuels.add(m);
  });
  const numeros = new Map<string, string>();
  let k = 1;
  const aller = (n: Noeud) => {
    if (n.type === 'differentiel' && n.proprietes.marquer !== true) {
      const m = String(n.proprietes.repere ?? '').trim();
      if (m) numeros.set(n.id, m);
      else {
        while (manuels.has(`D${k}`)) k++;
        numeros.set(n.id, `D${k++}`);
      }
    }
    n.enfants.forEach(aller);
  };
  aller(racine);
  return numeros;
}

/** Lettres des repères automatiques : contacteur (puissance) et relais (petit courant, auxiliaire). */
const LETTRES_RELAIS: Record<string, string> = { contacteur: 'KM', relais: 'KA' };

/**
 * Repères des contacteurs (« KM1 »…) et des relais (« KA1 »…) dessinés entiers, dans l'ordre du
 * schéma : ils ont le même dessin (celui de Trikker), le repère dit lequel c'est (demande de
 * l'utilisateur du 29/10/2026). Calculés comme les numéros des différentiels ; un repère tapé à la
 * main est gardé et n'est pas redonné. Une bobine ou un contact seul n'en reçoit pas : son repère,
 * tapé à la main, le relie à l'autre moitié.
 */
export function reperesRelais(racine: Noeud): Map<string, string> {
  const manuels = new Set<string>();
  parcourir(racine, (n) => {
    const m = n.type === 'relais' ? String(n.proprietes.repere ?? '').trim() : '';
    if (m) manuels.add(m);
  });
  const reperes = new Map<string, string>();
  const suivants: Record<string, number> = {};
  parcourir(racine, (n) => {
    const lettres = n.type === 'relais' ? LETTRES_RELAIS[String(n.proprietes.type)] : undefined;
    const partie = n.proprietes.partie ?? 'complet';
    if (!lettres || partie !== 'complet' || String(n.proprietes.repere ?? '').trim()) return;
    let k = suivants[lettres] ?? 1;
    while (manuels.has(`${lettres}${k}`)) k++;
    reperes.set(n.id, `${lettres}${k}`);
    suivants[lettres] = k + 1;
  });
  return reperes;
}

/**
 * Circuits de commande tout faits : un « # » dans un repère (« KA# », « KM# ») ou une adresse
 * (« K# ») devient le premier numéro encore libre dans le schéma, le même pour tous les « # »
 * identiques des éléments posés ensemble (la bobine et le contact d'un même relais).
 */
export function numeroterNouveaux(racine: Noeud | null, nouveaux: readonly Noeud[]): void {
  const CLES = ['repere', 'adresse'];
  const pris = new Set<string>();
  if (racine) {
    parcourir(racine, (n) => CLES.forEach((c) => pris.add(String(n.proprietes[c] ?? '').trim())));
    for (const r of reperesRelais(racine).values()) pris.add(r);
  }
  const choisis = new Map<string, string>();
  const libre = (modele: string) => {
    let v = choisis.get(modele);
    if (v === undefined) {
      let k = 1;
      while (pris.has(modele.replace('#', String(k)))) k++;
      v = modele.replace('#', String(k));
      pris.add(v);
      choisis.set(modele, v);
    }
    return v;
  };
  for (const x of nouveaux)
    parcourir(x, (n) => {
      for (const c of CLES) {
        const v = n.proprietes[c];
        if (typeof v === 'string' && v.includes('#')) n.proprietes = { ...n.proprietes, [c]: libre(v) };
      }
    });
}

/** Lettres de circuit portées par plus d'un circuit (deux lettres imposées identiques). */
export function lettresEnDouble(racine: Noeud): string[] {
  const vues = new Set<string>();
  const doubles = new Set<string>();
  for (const r of numeroter(racine).values()) {
    if (!r.porteLettre || !r.circuit) continue;
    if (vues.has(r.circuit)) doubles.add(r.circuit);
    vues.add(r.circuit);
  }
  return [...doubles];
}

/** Lettre tapée par l'utilisateur : majuscules seulement, deux au plus (vide : lettre automatique). */
export function lireLettreCircuit(texte: string): string {
  return texte
    .toUpperCase()
    .replace(/[^A-Z]/g, '')
    .slice(0, 2);
}
