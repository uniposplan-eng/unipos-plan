// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Multifilaire libre : essayer un montage. On appuie sur un bouton, on bascule un interrupteur ou une protection,
// et le calcul dit ce qui est sous tension, quelles bobines collent, quel moteur tourne et dans quel sens. Rien
// n'est écrit dans le schéma. Un montage qui ne marche pas ici est mal relié ; un montage qui marche ici n'est pas
// pour autant conforme (sections, calibres et temps ne sont pas regardés).

import type { ElementLibre, FeuilleLibre } from '../modele/types';
import { dessinDe, proprietesDe, symboleLibre } from './catalogue';
import { conducteurDuNom } from './catalogue-base';
import { bornesDe, cleBorne, reseauDe, type Reseau } from './reseau';

/** Ce qui a bougé depuis le début de l'essai. Jamais enregistré. */
export interface EtatEssai {
  /** Position de chaque appareil qu'on touche : 0 au repos, puis 1, 2… */
  positions: ReadonlyMap<string, number>;
  /** Bobines alimentées. */
  colles: ReadonlySet<string>;
  /** Bobines dont le retard est passé : au travail si elle colle, au repos sinon. */
  retards: ReadonlySet<string>;
  /** Télérupteurs et relais à accrochage : leur position, qu'ils gardent. */
  tenus: ReadonlySet<string>;
  /** Relais clignotants : allumés ou éteints. */
  clignote: boolean;
}

export type Marche =
  | 'alimente'
  | 'avant'
  | 'arriere'
  | 'etoile-avant'
  | 'etoile-arriere'
  | 'triangle-avant'
  | 'triangle-arriere'
  | 'petite-vitesse'
  | 'grande-vitesse'
  | 'monte'
  | 'descend'
  | 'deux-sens'
  | 'phase-manquante'
  | 'mal-couple';

export interface VueEssai {
  etat: EtatEssai;
  /** Fil (`id`) ou borne (`id:rang`) sous tension : le nom du conducteur (L1, N, +…). */
  vivant: (cle: string) => string | undefined;
  /** Fils et bornes où deux conducteurs différents se touchent maintenant. */
  court: (cle: string) => boolean;
  courts: boolean;
  /** Ce que fait chaque récepteur, chaque bobine ; absent : rien. */
  marches: ReadonlyMap<string, Marche>;
  /** Contacts fermés en ce moment : appareil et rangs des deux bornes. */
  fermes: readonly { element: ElementLibre; a: number; b: number }[];
  /** La commande s'ouvre et se ferme sans fin. */
  bat: boolean;
  /** Une temporisation est en cours : `apresLeTemps` la fait passer. */
  attend: boolean;
}

export interface Commande {
  /** Appareil qui bouge (la bobine ou la protection d'un contact, ou lui-même). */
  cible: string;
  /** `appui` : revient seul quand on relâche. */
  genre: 'appui' | 'bascule';
  positions: number;
}

export interface Essai {
  feuilles: readonly FeuilleLibre[];
  reseau: Reseau;
  elements: readonly ElementLibre[];
  parId: ReadonlyMap<string, ElementLibre>;
  sources: readonly { cle: string; etiquette: string }[];
}

// ----- Étiquettes de tension : « d'où:nom » -----

const RESEAU = 'reseau';
const CONTINU = 'continu';
/** « +24V », « 24V+ », « 0V » : une alimentation continue dessinée ailleurs. */
const continu = (nom: string) => (/^\+|\+$/.test(nom) ? '+' : /^(-|0\s*V)/i.test(nom) ? '-' : undefined);
const nomDe = (x: string) => x.slice(x.lastIndexOf('|') + 1);
const dOu = (x: string) => x.slice(0, x.lastIndexOf('|'));
export const etiquette = (source: string, nom: string) => `${nom === 'PE' ? RESEAU : source}|${nom === 'L' ? 'L1' : nom}`;
const phase = (n: string) => n[0] === 'L' || n === '+';

/** Une tension entre deux conducteurs : ils viennent de la même source et portent deux noms différents. */
export const tension = (x: string, y: string): boolean => {
  if (dOu(x) !== dOu(y)) return false;
  const [a, b] = [nomDe(x), nomDe(y)];
  return a !== b && !((a === 'N' && b === 'PE') || (a === 'PE' && b === 'N') || (a === '-' && b === 'PE') || (a === 'PE' && b === '-'));
};
/** Deux conducteurs qui ne peuvent pas se toucher. */
const seTouchent = (x: string, y: string): boolean => {
  const [a, b] = [nomDe(x), nomDe(y)];
  if (dOu(x) === dOu(y)) return a !== b && !((a === '-' && b === 'PE') || (a === 'PE' && b === '-'));
  // Un onduleur se met sur le réseau ; deux moins ou deux neutres se rejoignent ; le reste, non.
  if (a === b && (!phase(a) || a === '+' || dOu(x).startsWith('onduleur') || dOu(y).startsWith('onduleur'))) return false;
  return (phase(a) && a !== '+') || (phase(b) && b !== '+');
};

const connecte = new Set(['PE', 'pe']);
const nomsDesBornes = (e: ElementLibre) => bornesDe(e).map((b) => b.nom);

/** Ce qu'un appareil donne à ses bornes quand il est alimenté : une alimentation, un transformateur, un variateur… */
export function donne(e: ElementLibre): { entrees: number[]; toutes: boolean; sorties: [number, string][] } | null {
  const n = nomsDesBornes(e);
  const p = proprietesDe(e);
  const dc = (i: number): [number, string][] => [
    [i, '+'],
    [i + 1, '-'],
  ];
  switch (e.type) {
    case 'alimentation': {
      const k = n.length - 2;
      return { entrees: Array.from({ length: n[k - 1] === 'PE' ? k - 1 : k }, (_, i) => i), toutes: true, sorties: dc(k) };
    }
    case 'convertisseur-continu':
      return { entrees: [0, 1], toutes: true, sorties: dc(2) };
    case 'transformateur':
      return {
        entrees: [0, 1],
        toutes: true,
        sorties: [
          [2, 'a'],
          [3, 'b'],
        ],
      };
    case 'onduleur':
      return { entrees: [0, 1], toutes: true, sorties: n.slice(2).map((x, i) => [i + 2, x]) };
    case 'transformateur-tri':
      return { entrees: [0, 1, 2], toutes: true, sorties: n.slice(3).map((x, i) => [i + 3, x === 'N' || x === 'PE' ? x : `L${i + 1}`]) };
    case 'variateur': {
      const k = p.entree === 'mono' ? 2 : 3;
      return { entrees: Array.from({ length: k }, (_, i) => i), toutes: true, sorties: [0, 1, 2].map((i) => [k + 1 + i, `L${i + 1}`]) };
    }
    default:
      return null;
  }
}

export function preparer(feuilles: readonly FeuilleLibre[]): Essai {
  const reseau = reseauDe(feuilles);
  const elements = feuilles.flatMap((f) => f.elements);
  const parId = new Map(elements.map((e) => [e.id, e]));
  const pot = (e: ElementLibre, i: number) => reseau.potentiels.get(cleBorne(e, i))!;
  // Un « + » écrit sur la sortie d'une alimentation ne fait que la nommer.
  const donnes = new Set(elements.flatMap((e) => donne(e)?.sorties.map(([i]) => pot(e, i)) ?? []));
  const sources: { cle: string; etiquette: string }[] = [];
  const nommes = new Set<string>();
  // Une barre qui vient d'une autre feuille n'a de courant que si sa protection, là-bas, est fermée.
  const renvoyes = new Set(elements.filter((e) => e.type === 'renvoi').map((e) => symboleLibre('renvoi')!.conducteur!(proprietesDe(e))));
  const venus: { e: ElementLibre; nom: string }[] = [];
  const ajouter = (e: ElementLibre, i: number, nom: string | undefined, source: string) => {
    if (!nom) return;
    sources.push({ cle: pot(e, i), etiquette: etiquette(source, nom) });
    nommes.add(pot(e, i));
  };
  for (const e of elements) {
    const s = symboleLibre(e.type);
    const p = proprietesDe(e);
    const ecrit = s?.conducteur?.(p);
    if (ecrit && !donnes.has(pot(e, 0))) {
      const nom = conducteurDuNom(ecrit);
      if (!nom || nom === '+' || nom === '-') ajouter(e, 0, continu(ecrit), CONTINU);
      else if (renvoyes.has(ecrit)) venus.push({ e, nom });
      else ajouter(e, 0, nom, RESEAU);
    }
    if (donne(e)) continue;
    const seul = ['generateur', 'batterie', 'photovoltaique'].includes(e.type);
    s?.connus?.(p).forEach((c, i) => ajouter(e, i, c, seul ? e.id : RESEAU));
  }
  // Compteur ou tableau sans rien au-dessus : c'est par lui que ça arrive.
  const amont = new Set<string>();
  const propager = () => {
    for (const p of nommes) amont.add(p);
    for (let encore = true; encore;) {
      encore = false;
      for (const e of elements)
        for (const q of dessinDe(e)?.passages ?? []) {
          const [a, b] = [pot(e, q.a), pot(e, q.b)];
          if (amont.has(a) === amont.has(b)) continue;
          amont.add(a).add(b);
          encore = true;
        }
    }
  };
  const supposer = (tableau: boolean) => {
    for (const e of elements) {
      const noms = (e.type === 'tableau') === tableau && symboleLibre(e.type)?.supposes?.(proprietesDe(e));
      if (!noms || noms.some((_, i) => amont.has(pot(e, i)))) continue;
      if (tableau && elements.some((x) => x.type === 'arrivee' || x.type === 'cabine-ht')) continue;
      noms.forEach((c, i) => ajouter(e, i, c, RESEAU));
    }
    propager();
  };
  propager();
  supposer(false);
  for (const { e, nom } of venus) if (!amont.has(pot(e, 0))) ajouter(e, 0, nom, RESEAU);
  propager();
  supposer(true);
  return { feuilles, reseau, elements, parId, sources };
}

// ----- Ce qu'on peut toucher -----

/** Sorties d'une carte d'automate : on choisit à la main celle qui est active. Deux alimentations : on ne devine pas. */
export function sortiesAutomate(e: ElementLibre): { de: number; vers: number[] } | null {
  if (e.type !== 'automate-sorties') return null;
  const b = bornesDe(e);
  const plus = b.filter((x) => x.cote === 'haut' && /L|\+/i.test(x.nom));
  return plus.length === 1 ? { de: plus[0]!.rang, vers: b.filter((x) => x.cote === 'bas').map((x) => x.rang) } : null;
}

const A_RELACHER = /^(poussoir|tirette|pedale|detecteur-mouvement|lecteur-badge)/;
/** Modules qu'on fait réagir en cliquant : il fait noir, il est l'heure, il y a trop de courant… */
const MODULES_A_CLIQUER = new Set([
  'horloge-module',
  'horloge-astro',
  'crepusculaire-module',
  'thermostat-module',
  'relais-niveau',
  'delesteur',
]);
// pas-traduire
const MODULES = 'Modules de tableau';
const GARDENT = new Set(['telerupteur', 'bobine-accrochage', 'televariateur']);
/** Restent actionnés un moment après la demande. */
const MINUTERIES = new Set(['minuterie', 'detecteur-mouvement', 'lecteur-badge']);
const TOUJOURS_FERMES = new Set(['parafoudre', 'relais-thermique']);

/** Ce qui bouge quand on clique sur cet appareil ; rien : il ne se touche pas. */
export function commandeDe(x: Essai, e: ElementLibre): Commande | null {
  const s = symboleLibre(e.type);
  if (!s) return null;
  const n = (positions: number, genre: Commande['genre'] = 'bascule', cible = e.id): Commande => ({ cible, genre, positions });
  const chef = e.maitre ? x.parId.get(e.maitre) : undefined;
  if (s.role === 'contact') {
    if (!chef) return n(2);
    const g = symboleLibre(chef.type)?.groupe;
    return chef.type === 'horloge' || g === 'Protection et coupure' ? n(2, 'bascule', chef.id) : null;
  }
  if (A_RELACHER.test(e.type)) return n(2, 'appui');
  if (e.type === 'commutateur-3' || e.type === 'inverseur-source') return n(3);
  if (e.type === 'commutateur-n') return n(dessinDe(e)?.passages.length ?? 2);
  const sorties = sortiesAutomate(e);
  if (sorties) return n(sorties.vers.length + 1);
  if (e.type === 'interrupteur-double') return n(4);
  if (s.groupe === 'Boutons et capteurs' || s.groupe === 'Interrupteurs') return n(2);
  if (s.groupe === 'Protection et coupure') return e.type === 'parafoudre' ? null : n(2);
  if (['horloge', 'relais-mesure'].includes(e.type) || GARDENT.has(e.type) || MODULES_A_CLIQUER.has(e.type)) return n(2);
  return null;
}

/** Le contact bouge-t-il ? (bobine collée, bouton appuyé, protection fermée…) */
function actionne(x: Essai, etat: EtatEssai, e: ElementLibre): boolean {
  const pos = etat.positions.get(e.id) ?? 0;
  const chef = e.maitre ? x.parId.get(e.maitre) : undefined;
  if (!chef) return pos > 0;
  const la = etat.positions.get(chef.id) ?? 0;
  if (chef.type === 'horloge' || chef.type === 'relais-thermique') return la > 0;
  if (symboleLibre(chef.type)?.groupe === 'Protection et coupure') return la === 0;
  if (chef.type === 'telerupteur' || chef.type === 'bobine-accrochage') return etat.tenus.has(chef.id);
  const colle = etat.colles.has(chef.id);
  if (chef.type === 'relais-mesure') return /^(U <|m)/.test(String(proprietesDe(chef).signe)) ? colle && !la : colle && la > 0;
  if (chef.type === 'clignoteur') return colle && etat.clignote;
  if (/-travail$/.test(e.type)) return colle && etat.retards.has(chef.id);
  if (/-repos$/.test(e.type)) return colle || etat.retards.has(chef.id);
  return colle;
}

/** Ce passage de l'appareil est-il fermé ? */
export function passe(x: Essai, etat: EtatEssai, e: ElementLibre, i: number): boolean {
  const s = symboleLibre(e.type)!;
  const pos = etat.positions.get(e.id) ?? (e.type === 'inverseur-source' ? 1 : 0);
  if (s.groupe === 'Protection et coupure') return TOUJOURS_FERMES.has(e.type) || pos === 0;
  switch (e.type) {
    case 'commutateur-3':
      return pos === i + 1;
    case 'commutateur-n':
      return pos === i;
    case 'inverseur-source':
      return pos === (i % 2) + 1;
    case 'interrupteur-double':
      return !!(pos & (1 << i));
    case 'va-et-vient':
      return pos === i;
    case 'permutateur':
      return pos === (i < 2 ? 0 : 1);
    case 'poussoir-double':
      return pos === i;
    case 'relais-statique':
      return etat.colles.has(e.id);
    case 'delesteur':
      return i === 0 || pos === 0;
    case 'relais-securite':
      return etat.colles.has(e.id) === i < 2;
    case 'televariateur':
      return etat.tenus.has(e.id);
    case 'variateur-mural':
      return pos > 0;
  }
  // Contact inverseur d'un module, ou simple contact qui suit sa demande.
  if (s.groupe === MODULES) return (etat.colles.has(e.id) || etat.retards.has(e.id)) === (i === (dessinDe(e)?.passages.length ?? 1) - 1);
  if (s.role === 'contact' || s.groupe === 'Boutons et capteurs' || s.groupe === 'Interrupteurs') {
    const actif = actionne(x, etat, e);
    if (/^contact-inverseur/.test(e.type)) return actif === (i === 1);
    return actif !== (/-o($|-)/.test(e.type) || e.type === 'arret-urgence');
  }
  return true;
}

// ----- Le calcul -----

interface Instant {
  de: (cle: string) => ReadonlySet<string>;
  racine: (cle: string) => string;
  fermes: VueEssai['fermes'];
  courts: ReadonlySet<string>;
}
const RIEN: ReadonlySet<string> = new Set();
const entre = (a: ReadonlySet<string>, b: ReadonlySet<string>) => [...a].some((x) => [...b].some((y) => tension(x, y)));

function instant(x: Essai, etat: EtatEssai): Instant {
  const parent = new Map<string, string>();
  const trouver = (k: string): string => {
    let r = k;
    while (parent.has(r)) r = parent.get(r)!;
    if (r !== k) parent.set(k, r);
    return r;
  };
  const racine = (k: string) => trouver(x.reseau.potentiels.get(k) ?? k);
  const fermes: { element: ElementLibre; a: number; b: number }[] = [];
  const joindre = (e: ElementLibre, a: number, b: number) => {
    const [p, q] = [racine(cleBorne(e, a)), racine(cleBorne(e, b))];
    if (p !== q) parent.set(p, q);
  };
  for (const e of x.elements) {
    (dessinDe(e)?.passages ?? []).forEach((q, i) => {
      if (!passe(x, etat, e, i)) return;
      fermes.push({ element: e, a: q.a, b: q.b });
      joindre(e, q.a, q.b);
    });
    // Détecteur à trois fils : sa sortie donne le plus quand il voit quelque chose.
    if (e.type === 'proximite-3' && etat.positions.get(e.id)) joindre(e, 0, 2);
    const sortie = sortiesAutomate(e);
    const active = sortie?.vers[(etat.positions.get(e.id) ?? 0) - 1];
    if (active !== undefined) joindre(e, sortie!.de, active);
    if (e.type === 'demarreur') [0, 1, 2].forEach((i) => joindre(e, i, i + 3));
  }
  const ici = new Map<string, Set<string>>();
  const mettre = (k: string, v: string): boolean => {
    const s = ici.get(k) ?? new Set<string>();
    if (s.has(v)) return false;
    ici.set(k, s.add(v));
    return true;
  };
  for (const s of x.sources) mettre(trouver(s.cle), s.etiquette);
  const de = (k: string): ReadonlySet<string> => ici.get(racine(k)) ?? RIEN;
  for (let encore = true; encore;) {
    encore = false;
    for (const e of x.elements) {
      const d = donne(e);
      if (!d) continue;
      const la = d.entrees.map((i) => de(cleBorne(e, i)));
      if (!la.every((a, i) => la.every((b, j) => i === j || entre(a, b)))) continue;
      const source = e.type === 'onduleur' ? `onduleur ${e.id}` : e.id;
      for (const [i, nom] of d.sorties) if (mettre(racine(cleBorne(e, i)), etiquette(source, nom))) encore = true;
    }
  }
  const courts = new Set<string>();
  for (const [k, s] of ici) if ([...s].some((a) => [...s].some((b) => a !== b && seTouchent(a, b)))) courts.add(k);
  return { de, racine, fermes, courts };
}

const PHASES = ['L1', 'L2', 'L3'];
/** Trois phases différentes de la même source ? Dans l'ordre (L1 L2 L3, L2 L3 L1…) : marche avant. */
function triphase(trois: ReadonlySet<string>[]): 'avant' | 'arriere' | 'manque' | null {
  const lire = trois.map((s) => [...s].find((v) => PHASES.includes(nomDe(v))));
  const la = lire.filter((v) => v !== undefined);
  if (!la.length) return null;
  const rangs = la.map((v) => PHASES.indexOf(nomDe(v)));
  if (la.length < 3 || new Set(rangs).size < 3 || new Set(la.map(dOu)).size > 1) return 'manque';
  return (rangs[1]! - rangs[0]! + 3) % 3 === 1 ? 'avant' : 'arriere';
}

function marcheDe(e: ElementLibre, v: Instant): Marche | undefined {
  const ici = bornesDe(e).map((b) => v.de(cleBorne(e, b.rang)));
  const r = bornesDe(e).map((b) => v.racine(cleBorne(e, b.rang)));
  const noms = nomsDesBornes(e);
  const sous = (a: number, b: number) => entre(ici[a]!, ici[b]!);
  if (e.type === 'moteur-tri' || e.type === 'moteur-bagues' || e.type === 'demarreur') {
    const s = triphase(ici.slice(0, 3));
    return s === 'manque' ? 'phase-manquante' : e.type === 'demarreur' && s ? 'alimente' : (s ?? undefined);
  }
  if (e.type === 'moteur-tri-6') {
    const [w2, u2, v2] = ['W2', 'U2', 'V2'].map((n) => noms.indexOf(n)) as [number, number, number];
    const s = triphase(ici.slice(0, 3));
    if (!s) return undefined;
    if (s === 'manque') return 'phase-manquante';
    if (r[u2] === r[v2] && r[v2] === r[w2]) return `etoile-${s}`;
    if (sous(0, u2) && sous(1, v2) && sous(2, w2)) return `triangle-${s}`;
    // Rien au bout des enroulements : il ne tourne pas.
    return [u2, v2, w2].some((i) => ici[i]!.size) ? 'mal-couple' : undefined;
  }
  if (e.type === 'moteur-deux-vitesses') {
    const [un, deux] = ['1U', '2U'].map((n) => noms.indexOf(n)) as [number, number];
    const [a, b] = [triphase(ici.slice(un, un + 3)), triphase(ici.slice(deux, deux + 3))];
    if (a === 'manque' || b === 'manque') return 'phase-manquante';
    if (a && b) return 'mal-couple';
    if (a) return 'petite-vitesse';
    if (b && proprietesDe(e).bobinages === 'separes') return 'grande-vitesse';
    if (b) return r[un] === r[un + 1] && r[un + 1] === r[un + 2] ? 'grande-vitesse' : undefined;
    return undefined;
  }
  if (e.type === 'ventilateur-deux-vitesses')
    return sous(0, 2) ? (sous(1, 2) ? 'deux-sens' : 'grande-vitesse') : sous(1, 2) ? 'petite-vitesse' : undefined;
  if (e.type === 'extracteur') return sous(1, 2) && sous(0, 2) ? 'alimente' : undefined;
  if (e.type === 'moteur-volet') {
    const [m, d] = [sous(0, 2), sous(1, 2)];
    return m && d ? 'deux-sens' : m ? 'monte' : d ? 'descend' : undefined;
  }
  if (e.type === 'moteur-continu') {
    if (!sous(0, 1)) return undefined;
    return [...ici[0]!].some((a) => ['-', 'b'].includes(nomDe(a))) ? 'arriere' : 'avant';
  }
  // Tout le reste : une tension entre deux de ses bornes, la terre à part.
  const utiles = noms.flatMap((n, i) => (connecte.has(n) ? [] : [i]));
  // Un appareil triphasé à qui il manque un fil ne marche pas comme il faut.
  const trois = PHASES.map((n) => noms.indexOf(n));
  if (trois.every((i) => i >= 0)) {
    const s = triphase(trois.map((i) => ici[i]!));
    return s === 'manque' ? 'phase-manquante' : s ? 'alimente' : undefined;
  }
  if (e.type === 'resistances-tri') {
    const s = triphase(ici.slice(0, 3));
    return s === 'manque' ? 'phase-manquante' : s ? 'alimente' : undefined;
  }
  return utiles.some((a) => utiles.some((b) => a < b && sous(a, b))) ? 'alimente' : undefined;
}

/** Ce qu'un module demande à cet instant : il est alimenté, et son bouton, son horloge ou sa sonde l'actionne. */
function demande(e: ElementLibre, v: Instant, etat: EtatEssai): boolean {
  const r = (i: number) => v.racine(cleBorne(e, i));
  if (e.type === 'relais-securite') {
    // A1 ; S11 S12 ; S21 S22 ; S34 : les deux canaux fermés, puis le réarmement ; il tient tant que les canaux tiennent.
    if (!entre(v.de(cleBorne(e, 0)), v.de(cleBorne(e, 9)))) return false;
    return r(1) === r(2) && r(3) === r(4) && (etat.colles.has(e.id) || r(5) === r(2));
  }
  if (e.type === 'delesteur' || !entre(v.de(cleBorne(e, 0)), v.de(cleBorne(e, 1)))) return false;
  // Le bouton relie sa borne à la phase ou au neutre : les deux se font.
  if (e.type === 'minuterie' || e.type === 'televariateur') return r(3) === r(0) || r(3) === r(1);
  // Le lecteur ouvre pour un badge, ou pour son bouton de sortie.
  if (e.type === 'lecteur-badge' && r(2) === r(3)) return true;
  return (etat.positions.get(e.id) ?? 0) > 0;
}
// pas-traduire
const GROUPES_ALIMENTES = new Set(['Récepteurs', 'Appareils', 'Commande', 'Électronique et automates', 'Mesure']);
const estModule = (e: ElementLibre) => symboleLibre(e.type)?.groupe === MODULES;
const estBobine = (e: ElementLibre) => symboleLibre(e.type)?.groupe === 'Commande' || e.type === 'relais-statique' || estModule(e);

// pas-traduire
const A_DIRE = new Set(['Récepteurs', 'Appareils', 'Commande']);
/** Un appareil dont on attend qu'il marche : à l'arrêt, on dit pourquoi. */
export const seraitAlimente = (e: ElementLibre): boolean => A_DIRE.has(symboleLibre(e.type)?.groupe ?? '');

const egaux = (a: ReadonlySet<string>, b: ReadonlySet<string>) => a.size === b.size && [...a].every((v) => b.has(v));

/** Bobines qui ont un contact temporisé, ou qui clignotent : le temps change quelque chose pour elles. */
function minutees(x: Essai): Set<string> {
  return new Set(
    x.elements.flatMap((e) => (MINUTERIES.has(e.type) ? [e.id] : e.maitre && /-(travail|repos)$/.test(e.type) ? [e.maitre] : [])),
  );
}

function voir(x: Essai, etat: EtatEssai, bat: boolean): VueEssai {
  const v = instant(x, etat);
  const marches = new Map<string, Marche>();
  for (const e of x.elements) {
    if (estModule(e) && (etat.colles.has(e.id) || etat.retards.has(e.id) || (e.type === 'televariateur' && etat.tenus.has(e.id))))
      marches.set(e.id, 'alimente');
    if (!GROUPES_ALIMENTES.has(symboleLibre(e.type)?.groupe ?? '')) continue;
    // Relié à un court-circuit, il n'est pas montré en marche : en vrai, la protection saute.
    if (bornesDe(e).some((b) => v.courts.has(v.racine(cleBorne(e, b.rang))))) continue;
    const m = marcheDe(e, v);
    if (m) marches.set(e.id, m);
  }
  const lentes = minutees(x);
  const attend =
    [...lentes].some((id) => {
      const type = x.elements.filter((e) => e.maitre === id).map((e) => e.type);
      const travail = type.some((n) => /-travail$/.test(n));
      const repos = MINUTERIES.has(x.parId.get(id)?.type ?? '') || type.some((n) => /-repos$/.test(n));
      return etat.colles.has(id) ? travail && !etat.retards.has(id) : repos && etat.retards.has(id);
    }) || x.elements.some((e) => e.type === 'clignoteur' && etat.colles.has(e.id));
  const ordre = [...PHASES, '+', 'a', 'N', '-', 'b', 'PE'];
  return {
    etat,
    vivant: (k) => [...v.de(k)].map(nomDe).sort((a, b) => ordre.indexOf(a) - ordre.indexOf(b))[0],
    court: (k) => v.courts.has(v.racine(k)),
    courts: v.courts.size > 0,
    marches,
    fermes: v.fermes,
    bat,
    attend,
  };
}

/** Laisse les relais bouger jusqu'à ce que plus rien ne change. */
function stabiliser(x: Essai, depart: EtatEssai): VueEssai {
  let etat = depart;
  const bobines = x.elements.filter(estBobine);
  const lentes = minutees(x);
  for (let tour = 0; tour < 60; tour++) {
    const v = instant(x, etat);
    const sous = new Set(bobines.filter((e) => (estModule(e) ? demande(e, v, etat) : marcheDe(e, v))).map((e) => e.id));
    if (egaux(sous, etat.colles)) return voir(x, etat, false);
    // Ce qui décolle d'abord, tous ensemble ; ce qui colle ensuite, un à la fois : comme de vrais relais, où un
    // contact s'ouvre avant qu'un autre se ferme.
    const lache = [...etat.colles].filter((id) => !sous.has(id));
    const colles = new Set(etat.colles);
    const tenus = new Set(etat.tenus);
    const retards = new Set(etat.retards);
    if (lache.length) {
      for (const id of lache) {
        colles.delete(id);
        // Retard au repos : il reste actionné jusqu'à ce que le temps passe. Retard au travail : remis à zéro.
        const repos = MINUTERIES.has(x.parId.get(id)!.type) || x.elements.some((e) => e.maitre === id && /-repos$/.test(e.type));
        if (lentes.has(id)) repos ? retards.add(id) : retards.delete(id);
      }
    } else {
      const id = bobines.find((e) => sous.has(e.id) && !etat.colles.has(e.id))!.id;
      colles.add(id);
      if (lentes.has(id)) retards.delete(id);
      const type = x.parId.get(id)!.type;
      if (type === 'telerupteur' || type === 'televariateur') tenus.has(id) ? tenus.delete(id) : tenus.add(id);
      if (type === 'bobine-accrochage') tenus.add(id);
    }
    etat = { ...etat, colles, tenus, retards };
  }
  return voir(x, etat, true);
}

export const auRepos: EtatEssai = {
  positions: new Map(),
  colles: new Set(),
  retards: new Set(),
  tenus: new Set(),
  clignote: false,
};

export const demarrer = (x: Essai): VueEssai => stabiliser(x, auRepos);

/** Met un appareil dans une position (0 : au repos). */
export function mettre(x: Essai, etat: EtatEssai, cible: string, position: number): VueEssai {
  const type = x.parId.get(cible)?.type;
  // Télérupteur et relais à accrochage : on peut les bouger à la main.
  if (type && GARDENT.has(type)) {
    const tenus = new Set(etat.tenus);
    if (tenus.has(cible)) tenus.delete(cible);
    else tenus.add(cible);
    return stabiliser(x, { ...etat, tenus });
  }
  return stabiliser(x, { ...etat, positions: new Map(etat.positions).set(cible, position) });
}

export const positionDe = (x: Essai, etat: EtatEssai, cible: string): number =>
  etat.positions.get(cible) ?? (x.parId.get(cible)?.type === 'inverseur-source' ? 1 : 0);

/** Position suivante quand on clique. */
export const suivante = (x: Essai, etat: EtatEssai, c: Commande): number => (positionDe(x, etat, c.cible) + 1) % c.positions;

/** Le temps des temporisations est passé. */
export function apresLeTemps(x: Essai, etat: EtatEssai): VueEssai {
  const retards = new Set(etat.retards);
  for (const id of minutees(x)) {
    const travail = x.elements.some((e) => e.maitre === id && /-travail$/.test(e.type));
    if (etat.colles.has(id)) travail ? retards.add(id) : retards.delete(id);
    else retards.delete(id);
  }
  return stabiliser(x, { ...etat, retards, clignote: !etat.clignote });
}
