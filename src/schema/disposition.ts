// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Placement automatique du schéma unifilaire : à partir de l'arbre, calcule la position de
// chaque symbole, des traits de liaison, des textes (lettres, numéros, caractéristiques) et
// des points d'insertion. L'utilisateur ne place jamais rien à la main : il choisit l'ordre
// et le contenu, le logiciel dessine (principe repris de Trikker).
//
// Repère : millimètres à l'impression, x vers la droite, y vers le bas. Le jeu de barres
// principal est en y = 0 ; les circuits montent (y négatif) ; l'alimentation est dessous.
//
// Chaque partie (ligne, colonne, jeu de barres) est d'abord dessinée dans son propre repère,
// puis déplacée à sa place : c'est ce qui permet d'empiler les lignes sans chevauchement.

import { optionsCompletes, trouverSymbole } from '../symboles/catalogue';
import { boiteEnglobante, transformerDessin, type Boite } from '../symboles/geometrie';
import { TAILLE_PETIT } from '../symboles/constantes';
import { largeurEm } from '../symboles/largeurs';
import type { Cote, Dessin, Point } from '../symboles/types';
import {
  estBoiteDAppareil,
  estPriseDAppareil,
  estProtection,
  proprietesCompletes,
  typeElement,
  type Morceau,
  type Place,
} from '../modele/elements';
import {
  aDesProtections,
  ALIMENTATION_SEULE,
  fonctionDomotique,
  numerosDifferentiels,
  numeroter,
  reperesRelais,
  type Repere,
} from '../modele/numerotation';
import { PAS_UN_POINT, parcourir, trouver } from '../modele/arbre';
import { PETITS_CABLES } from '../modele/valeurs';
import { alimentationCoffret, estCoffretSepare, nomCoffret } from '../modele/coffrets';
import type { Noeud } from '../modele/types';
import { alimentationSeule, analyserSchema, type Alimentation, type Bus, type Colonne } from './structure';
import { t } from '../langues';

// ----- Résultat -----

export interface SymbolePlace {
  noeud: string;
  /** Dessin déjà placé dans le repère de la feuille. */
  dessin: Dessin;
  boite: Boite;
  /** Cadre qui entoure d'autres dessins (jeu de barres) : une page du schéma peut le couper. */
  cadre?: boolean;
}

export interface Trait {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  /** Trait épais : jeu de barres d'un tableau (symbole du tableau, RGIE tableau 2.23 B). */
  epais?: boolean;
  /** Ligne de répartition d'un jeu de barres (tableau, ou trait fin sous un différentiel). */
  bus?: boolean;
  /** Cordon (trait ondulé) entre une prise et l'appareil qui y est branché : abscisse où il sort du symbole. */
  cordon?: number;
}

export interface EtiquettePlacee {
  /** Nœud dont les propriétés sont affichées (et modifiables en cliquant). */
  noeud?: string;
  x: number;
  y: number;
  /** 0 = horizontal ; -90 = vertical, lu de bas en haut. */
  angle: number;
  ancre: 'debut' | 'milieu' | 'fin';
  base: 'haut' | 'milieu' | 'bas';
  taille: number;
  gras?: boolean;
  morceaux: Morceau[];
  /** Un clic sur le texte affiche ce coffret (id de son tableau ; null : le principal). */
  lien?: string | null;
  role: 'lettre' | 'numero' | 'caracteristiques' | 'nom-circuit' | 'tableau';
}

export type Action =
  /** Ajouter comme enfant de `parent`, à la place `index`. */
  | { type: 'enfant'; parent: string; index: number }
  /** Insérer entre `parent` et son enfant `enfant`. */
  | { type: 'entre'; parent: string; enfant: string }
  /** Insérer juste après `parent` : le nouvel élément reprend tous ses enfants. */
  | { type: 'reprendre'; parent: string };

export interface Emplacement {
  x: number;
  y: number;
  /** Éléments acceptés à cet endroit. */
  places: readonly Place[];
  action: Action;
  /** Point d'insertion supplémentaire (deuxième branche…), affiché sur demande. */
  libre?: boolean;
}

/**
 * Un point d'insertion accepte-t-il l'élément choisi ? `compose` : l'entrée de la bibliothèque
 * compte plusieurs éléments (circuit tout fait…). Celle-ci ne s'insère jamais entre deux
 * éléments : ce qui suit se raccrocherait à son dernier élément (la prise…) et brouillerait le dessin.
 */
export function emplacementAccepte(e: Emplacement, places: readonly Place[], compose: boolean, brancheLibre: boolean): boolean {
  if (e.libre && !brancheLibre) return false;
  if (!e.places.some((p) => places.includes(p))) return false;
  return !compose || e.action.type === 'enfant';
}

export interface Disposition {
  symboles: SymbolePlace[];
  traits: Trait[];
  etiquettes: EtiquettePlacee[];
  emplacements: Emplacement[];
  boite: Boite;
  reperes: Map<string, Repere>;
}

export interface OptionsDisposition {
  /** Écrire le nom des circuits en haut des colonnes. */
  nomsCircuits?: boolean;
  /** Coffret à part affiché seul (id de son tableau) ; sinon le coffret principal. */
  coffret?: string | null;
}

// ----- Dimensions (mm) -----

const PIED = 3; // du jeu de barres au premier élément d'une colonne
const ECART_PILE = 2; // entre deux éléments d'une colonne
const DEBUT_LIGNES = 5; // du sommet de la pile à la première ligne
const PAS_LIGNE = 9; // écart minimal entre deux lignes
const ECART_LIGNES = 2.5; // espace libre minimal entre deux lignes
/** Branches empilées sur un même point au plus, avant de passer en plusieurs colonnes… */
const BRANCHES_PAR_COLONNE = 15;
/** … de BRANCHES_REPARTIES branches au plus chacune. */
const BRANCHES_REPARTIES = 10;
const ECART_COLONNES_BRANCHES = 4;
const DEBUT_LIGNE = 3; // trait entre la colonne et le premier symbole d'une ligne
const MARGE_FIL = 1; // espace libre minimal entre un fil et un dessin ou un texte qui le longe
const ECART_CHAINE = 2.5; // entre deux symboles d'une même ligne
const ECART_CORDON = 4.5; // entre une prise et le boîtier de l'appareil qui y est branché (cordon ondulé)
const ECART_COLONNES = 5;
const DEBUT_BUS = 9; // place à gauche du jeu de barres principal (terre)
const Y_ALIMENTATION = 16; // l'alimentation est dessinée sous le jeu de barres
const ECART_ALIMENTATION = 3;
const TAILLE_ETIQUETTE = TAILLE_PETIT;
const TAILLE_NUMERO = 2;
const TAILLE_LETTRE = 3;

// ----- Bloc : une partie du dessin, dans son propre repère -----

interface Bloc {
  symboles: SymbolePlace[];
  traits: Trait[];
  etiquettes: EtiquettePlacee[];
  emplacements: Emplacement[];
}

const vide = (): Bloc => ({ symboles: [], traits: [], etiquettes: [], emplacements: [] });

function deplacerBoite(b: Boite, dx: number, dy: number): Boite {
  return { x: b.x + dx, y: b.y + dy, l: b.l, h: b.h };
}

/** Ajoute `source`, décalé de (dx, dy), dans `cible`. */
function ajouter(cible: Bloc, source: Bloc, dx: number, dy: number): void {
  for (const s of source.symboles) {
    cible.symboles.push({ ...s, dessin: transformerDessin(s.dessin, { dx, dy }), boite: deplacerBoite(s.boite, dx, dy) });
  }
  for (const t of source.traits)
    cible.traits.push({
      ...t,
      ...(t.cordon !== undefined && { cordon: t.cordon + dx }),
      x1: t.x1 + dx,
      y1: t.y1 + dy,
      x2: t.x2 + dx,
      y2: t.y2 + dy,
    });
  for (const e of source.etiquettes) cible.etiquettes.push({ ...e, x: e.x + dx, y: e.y + dy });
  for (const e of source.emplacements) cible.emplacements.push({ ...e, x: e.x + dx, y: e.y + dy });
}

/** Largeur d'un texte (mm), d'après la largeur mesurée de chaque lettre. */
function largeur(morceaux: Morceau[], taille: number, gras = false): number {
  return morceaux.reduce((s, m) => s + largeurEm(m.texte, gras), 0) * taille;
}

/** Boîte englobante d'un bloc (symboles, traits et textes). */
function boiteBloc(b: Bloc): Boite {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  const pt = (x: number, y: number) => {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  };
  for (const s of b.symboles) {
    pt(s.boite.x, s.boite.y);
    pt(s.boite.x + s.boite.l, s.boite.y + s.boite.h);
  }
  for (const t of b.traits) {
    pt(t.x1, t.y1);
    pt(t.x2, t.y2);
  }
  for (const e of b.etiquettes) {
    const t = boiteEtiquette(e);
    pt(t.x, t.y);
    pt(t.x + t.l, t.y + t.h);
  }
  if (!Number.isFinite(x0)) return { x: 0, y: 0, l: 0, h: 0 };
  return { x: x0, y: y0, l: x1 - x0, h: y1 - y0 };
}

/** Boîte approximative d'un texte du schéma (sert aussi à couper les pages à l'impression). */
export function boiteEtiquette(e: EtiquettePlacee): Boite {
  const l = largeur(e.morceaux, e.taille, e.gras);
  const debut = e.ancre === 'debut' ? 0 : e.ancre === 'milieu' ? -l / 2 : -l;
  const haut = e.base === 'haut' ? 0 : e.base === 'milieu' ? -e.taille / 2 : -e.taille;
  // Texte vertical lu de bas en haut : la longueur est verticale, la hauteur horizontale.
  if (e.angle !== 0) return { x: e.x + haut, y: e.y - debut - l, l: e.taille, h: l };
  return { x: e.x + debut, y: e.y + haut, l, h: e.taille };
}

// ----- Symboles -----

const ANGLE_COTE: Record<Cote, number> = { droite: 0, bas: 90, gauche: 180, haut: 270 };

/**
 * Retire le fil d'amenée d'un symbole (trait horizontal qui part de son entrée en (0, 0)) : après
 * un cordon ondulé, le boîtier de l'appareil suit directement l'ondulation, sans tiret.
 */
export function sansAmenee(d: Dessin): { dessin: Dessin; amenee: number } {
  const i = d.primitives.findIndex((p) => p.type === 'ligne' && p.x1 === 0 && p.y1 === 0 && p.y2 === 0 && p.x2 > 0);
  const p = d.primitives[i];
  if (!p || p.type !== 'ligne') return { dessin: d, amenee: 0 };
  return { dessin: { ...d, primitives: d.primitives.filter((_, k) => k !== i) }, amenee: p.x2 };
}

export interface SymboleCalcule {
  dessin: Dessin;
  entree: Point;
  sortie: Point;
  boite: Boite;
}

/**
 * Symbole sans point de connexion (ex. nature du courant « 3~ ») posé sur un fil : le fil passe
 * dessous, le symbole est relevé au-dessus (sinon le fil s'interrompait à cet endroit).
 */
function surFil(d: Dessin): Dessin {
  if (d.connexions.some((c) => c.id === 'entree')) return d;
  const b = boiteEnglobante(d);
  const leve = transformerDessin(d, { dy: -(b.y + b.h) - 0.8 });
  const [x0, x1] = [Math.min(0, b.x), Math.max(b.x + b.l, 2)];
  return {
    primitives: [...leve.primitives, { type: 'ligne', x1: x0, y1: 0, x2: x1, y2: 0 }],
    connexions: [
      { id: 'entree', x: x0, y: 0, cote: 'gauche' },
      { id: 'sortie', x: x1, y: 0, cote: 'droite' },
    ],
  };
}

/**
 * Dessin d'un nœud, tourné pour que son fil d'arrivée vienne du côté `arrivee`, entrée en (0, 0).
 * `extra` : options de dessin données par le placement (panneau debout, largeur d'un boîtier…).
 */
export function dessinerNoeud(n: Noeud, arrivee: Cote, extra: Record<string, unknown> = {}): SymboleCalcule | null {
  const type = typeElement(n.type);
  if (!type) return null;
  const symbole = trouverSymbole(type.symbole);
  if (!symbole) return null;
  // Contacteur ou relais sans repère tapé : son repère automatique (KM1, KA1…) au-dessus du boîtier.
  const auto = reperesRel.get(n.id);
  const proprietes = auto ? { ...n.proprietes, repere: auto } : n.proprietes;
  const options = optionsCompletes(symbole, { ...type.optionsSymbole(proprietesCompletes(type, proprietes)), ...extra });
  const brut = surFil(symbole.dessiner(options));
  const entreeBrute = brut.connexions.find((c) => c.id === 'entree') ?? { x: 0, y: 0, cote: 'gauche' as Cote };
  const rotation = ANGLE_COTE[arrivee] - ANGLE_COTE[entreeBrute.cote];
  const tourne = transformerDessin(brut, { rotation });
  const e = tourne.connexions.find((c) => c.id === 'entree') ?? { x: 0, y: 0 };
  const dessin = transformerDessin(tourne, { dx: -e.x, dy: -e.y });
  const boite = boiteEnglobante({ primitives: dessin.primitives, connexions: [] });
  const s = dessin.connexions.find((c) => c.id === 'sortie');
  // Sans point de sortie, le fil suivant part du bord opposé à l'entrée.
  const sortie: Point = s
    ? [s.x, s.y]
    : arrivee === 'gauche'
      ? [boite.x + boite.l, 0]
      : arrivee === 'bas'
        ? [0, boite.y]
        : arrivee === 'haut'
          ? [0, boite.y + boite.h]
          : [boite.x, 0];
  return { dessin, entree: [0, 0], sortie, boite };
}

/** Éléments qui commandent : avec une adresse, ce sont des entrées sauf choix contraire. */
// Le relais (télérupteur, contacteur…) est une sortie, comme dans Trikker (mode d'emploi, p. 35 :
// « les relais de lampes sont considérés comme des sorties »).
export { fonctionDomotique } from '../modele/numerotation';

/**
 * Adresses d'un élément : une seule en général ; un bouton-poussoir à plusieurs touches en a une par
 * touche, séparées par des virgules (« X1, X5 » ; demande de l'utilisateur du 30/10/2026).
 */
export function adressesDe(n: Noeud): string[] {
  return String(n.proprietes.adresse ?? '')
    .split(/[,;]/)
    .map((a) => a.trim())
    .filter((a) => a !== '');
}

/**
 * Domotique, comme dans Trikker : une même adresse relie les commandes (entrées) et ce
 * qu'elles commandent (sorties), même sur un autre circuit. Chaque élément avec une adresse
 * l'affiche en italique ; une entrée y ajoute les repères des sorties, ex. « X1 (→E1, E2) ».
 */
export function textesAdresses(racine: Noeud, reperes: Map<string, Repere>): Map<string, Morceau[]> {
  // « Alimentation seule » : pas de carte de sorties, le bouton est câblé à son télérupteur ; l'adresse
  // ne sert qu'au programme (ordre des lignes, repères), elle n'est pas écrite (sa remarque du 26/11/2026).
  const caches = new Set<string>();
  parcourir(racine, (n) => {
    if (n.type === 'module' && n.proprietes[ALIMENTATION_SEULE] === true) parcourir(n, (x) => caches.add(x.id));
  });
  const avec: Noeud[] = [];
  parcourir(racine, (n) => {
    if (adressesDe(n).length && !caches.has(n.id)) avec.push(n);
  });
  const sorties = new Map<string, Set<string>>();
  for (const n of avec) {
    if (fonctionDomotique(n) !== 'sortie') continue;
    const r = reperes.get(n.id);
    for (const a of adressesDe(n)) {
      if (!sorties.has(a)) sorties.set(a, new Set());
      if (r?.circuit) sorties.get(a)!.add(`${r.circuit}${r.numero ?? ''}`);
    }
  }
  const textes = new Map<string, Morceau[]>();
  for (const n of avec) {
    const a = adressesDe(n);
    const morceaux: Morceau[] = [{ texte: a.join(', '), cle: 'adresse', italique: true }];
    const liste = [...new Set(a.flatMap((x) => [...(sorties.get(x) ?? [])]))].sort((x, y) => x.localeCompare(y, 'fr', { numeric: true }));
    if (fonctionDomotique(n) === 'entree' && liste.length) morceaux.push({ texte: ` (→${liste.join(', ')})`, italique: true });
    textes.set(n.id, morceaux);
  }
  // Lampes (et autres points) derrière un module : leur repère est écrit à côté d'elles (sa demande du
  // 5/12/2026 au soir : le bouton dit « →A5 », la lampe doit montrer « A5 »).
  parcourir(racine, (m) => {
    if (m.type !== 'module' || caches.has(m.id)) return;
    parcourir(m, (x) => {
      if (x.id === m.id || PAS_UN_POINT.has(x.type) || x.type === 'relais' || fonctionDomotique(x) !== 'sortie') return;
      const r = reperes.get(x.id);
      if (!r?.circuit) return;
      const rep: Morceau = { texte: `${r.circuit}${r.numero ?? ''}` };
      const deja = textes.get(x.id);
      textes.set(x.id, deja ? [rep, { texte: ' ' }, ...deja] : [rep]);
    });
  });
  return textes;
}

/** Textes d'adresse du schéma en cours de disposition (remplis par disposer()). */
let adresses = new Map<string, Morceau[]>();
/** Numéros des différentiels (D1…) du schéma en cours de disposition (remplis par disposer()). */
let numerosDiff = new Map<string, string>();
/** Repères automatiques des contacteurs et relais (KM1, KA1…) du schéma en cours de disposition. */
let reperesRel = new Map<string, string>();

/** Différentiel sans numéro tapé : son numéro automatique (D1…), écrit comme un numéro tapé. */
function avecNumero(n: Noeud): Noeud['proprietes'] {
  const auto = n.type === 'differentiel' && !String(n.proprietes.repere ?? '').trim() ? numerosDiff.get(n.id) : undefined;
  return auto ? { ...n.proprietes, repere: auto } : n.proprietes;
}

function etiquetteDe(n: Noeud): Morceau[][] {
  const type = typeElement(n.type);
  const lignes = type?.etiquette
    ? type.etiquette(proprietesCompletes(type, avecNumero(n))).filter((l) => l.some((m) => m.texte.trim() !== ''))
    : [];
  // RGIE 3.1.2.1 : toute partie réalisée avant le 1/10/1981 porte la mention « partie ancienne ».
  if (n.proprietes.partieAncienne === true && n.type !== 'tableau')
    lignes.push([{ texte: 'partie ancienne', cle: 'partieAncienne', italique: true }]);
  else if (n.proprietes.partieAncienRgie === true && n.type !== 'tableau')
    lignes.push([{ texte: 'partie ancien RGIE', cle: 'partieAncienRgie', italique: true }]);
  const adresse = adresses.get(n.id);
  return adresse ? [...lignes, adresse] : lignes;
}

// ----- Lignes horizontales (prises, interrupteurs, lampes…) -----

/**
 * Une ligne : le nœud, puis ce qui le suit. Le premier enfant continue la ligne ; les autres
 * enfants forment des branches au-dessus. Repère : entrée du nœud en (0, 0).
 */
/**
 * Câble de signal (bus des boutons-poussoirs : TGGF, SVV…) : chaque élément y est raccordé à part,
 * jamais en série. Le suivant se met donc toujours au-dessus, sur une nouvelle ligne (remarque de
 * l'utilisateur du 22/11/2026 : les boutons se mettaient l'un à côté de l'autre).
 */
export function estCableSignal(n: Noeud | undefined): boolean {
  if (n?.type !== 'cable') return false;
  const t = String(n.proprietes.typeCable ?? '');
  return PETITS_CABLES.includes(t) || /^(TGGF|SVV|SGG|J-Y|YCYM|UTP|FTP)/i.test(t);
}

function disposerLigne(n: Noeud, parent?: Noeud): Bloc {
  const bloc = vide();
  const s = dessinerNoeud(n, 'gauche');
  if (!s) return bloc;
  bloc.symboles.push({ noeud: n.id, dessin: s.dessin, boite: s.boite });
  const lignes = etiquetteDe(n);
  // Texte centré sous le symbole ; plus large que lui (ex. « X3 (→D3, D4) »), il ne déborde pas à
  // gauche du symbole, où passent le fil d'arrivée et la montée des branches.
  const gauche = Math.min(0, s.boite.x);
  lignes.forEach((l, i) => {
    const demi = largeur(l, TAILLE_ETIQUETTE) / 2;
    bloc.etiquettes.push({
      noeud: n.id,
      x: Math.max(s.boite.x + s.boite.l / 2, gauche + demi),
      y: s.boite.y + s.boite.h + 0.8 + i * 2.2,
      angle: 0,
      ancre: 'milieu',
      base: 'haut',
      taille: TAILLE_ETIQUETTE,
      morceaux: l,
      role: 'caracteristiques',
    });
  });
  const [sx, sy] = s.sortie;
  const droite = s.boite.x + s.boite.l;
  if (n.enfants.length === 0) {
    // Sur un câble de signal : le point au-dessus du symbole ajoute une ligne juste après la sienne.
    if (parent && estCableSignal(parent))
      bloc.emplacements.push({
        x: s.boite.x + s.boite.l / 2,
        y: s.boite.y - 2,
        places: ['ligne'],
        action: { type: 'enfant', parent: parent.id, index: parent.enfants.indexOf(n) + 1 },
      });
    else bloc.emplacements.push({ x: droite + 2, y: sy, places: ['ligne'], action: { type: 'enfant', parent: n.id, index: 0 } });
    return bloc;
  }
  // Premier enfant : dans le prolongement. Un symbole qui dépasse à gauche de son fil d'entrée
  // (barres d'un double va-et-vient…) est reculé d'autant, pour garder l'écart avec le précédent ;
  // toutes les branches restent alignées.
  const branches = n.enfants.map((e) => disposerLigne(e, n));
  if (n.enfants.length > BRANCHES_PAR_COLONNE)
    return enColonnes(
      bloc,
      n,
      branches,
      Math.max(sx, droite),
      sy,
      n.type === 'module' || (n.type === 'cable' && parent?.type === 'module'),
    );
  const premier = branches[0]!;
  const debord = Math.max(0, ...branches.map((b) => -(b.symboles[0]?.boite.x ?? 0)));
  // Un texte large sous ce symbole repousse la suite de la ligne, pour ne pas toucher le symbole
  // suivant ni son texte.
  const cordon = estPriseDAppareil(n) || estBoiteDAppareil(n);
  // Cordon : le boîtier de l'appareil suit directement l'ondulation (sans son fil d'amenée).
  let amenee = 0;
  const appareil = cordon ? premier.symboles[0] : undefined;
  if (appareil) {
    const r = sansAmenee(appareil.dessin);
    amenee = r.amenee;
    appareil.dessin = r.dessin;
    appareil.boite = { ...appareil.boite, x: appareil.boite.x + amenee, l: appareil.boite.l - amenee };
  }
  const xBase = Math.max(droite, sx) + (cordon ? ECART_CORDON - amenee : ECART_CHAINE) + debord;
  const suite = [...premier.symboles.map((x) => x.boite), ...premier.etiquettes.map(boiteEtiquette)];
  const recul = Math.max(
    0,
    ...bloc.etiquettes
      .map(boiteEtiquette)
      .flatMap((t) => suite.filter((b) => b.y + sy < t.y + t.h && t.y < b.y + sy + b.h).map((b) => t.x + t.l + 1 - (xBase + b.x))),
  );
  const xp = xBase + recul;
  // Prise suivie d'un élément : le fil traverse la coupelle, du dos jusqu'au point de sortie.
  const traversee = cordon ? undefined : s.dessin.connexions.find((c) => c.id === 'traversee');
  if (traversee && traversee.x < sx) bloc.traits.push({ x1: traversee.x, y1: sy, x2: sx, y2: sy });
  bloc.traits.push({ x1: sx, y1: sy, x2: xp + amenee, y2: sy, ...(cordon && { cordon: Math.max(sx, droite) }) });
  bloc.emplacements.push({
    x: (Math.max(sx, droite) + xp - debord) / 2,
    y: sy,
    places: ['ligne'],
    action: { type: 'entre', parent: n.id, enfant: n.enfants[0]!.id },
  });
  ajouter(bloc, premier, xp, sy);
  // Autres enfants : branches empilées au-dessus, reliées par un trait vertical. La montée part
  // après le symbole entier (ex. 2e lame d'un double allumage), pas juste après son point de sortie.
  const xMontee = Math.max(sx, droite) + 1;
  // L'écart se mesure entre les branches seulement (pas avec le symbole de départ, à gauche de la
  // montée) : sous un module plus haut qu'un télérupteur, la 1re ligne avait un écart plus grand que
  // les autres (remarque de l'utilisateur du 28/10/2026).
  const autres = branches.slice(1);
  // Derrière un module ou sur un câble : un point orange devant chaque ligne, pas seulement la 1re, pour
  // y poser un câble (un TGGF vers ce bouton, un câble vers cette lampe : sa remarque du 5/12/2026 au soir).
  const devantChaque = n.type === 'module' || (n.type === 'cable' && parent?.type === 'module');
  hauteursBranches(autres, sy + boiteBloc(premier).y, sy).forEach((y, i) => {
    bloc.traits.push({ x1: xMontee, y1: sy, x2: xMontee, y2: y }, { x1: xMontee, y1: y, x2: xp, y2: y });
    if (devantChaque)
      bloc.emplacements.push({
        x: (xMontee + xp) / 2,
        y,
        places: ['ligne'],
        action: { type: 'entre', parent: n.id, enfant: n.enfants[i + 1]!.id },
      });
    ajouter(bloc, autres[i]!, xp, y);
  });
  const haut = boiteBloc(bloc).y;
  // Câble de signal dont la dernière ligne finit par un symbole : son point au-dessus fait déjà ça.
  if (estCableSignal(n) && n.enfants[n.enfants.length - 1]!.enfants.length === 0) return bloc;
  bloc.emplacements.push({
    x: xMontee,
    y: haut - 3,
    places: ['ligne'],
    action: { type: 'enfant', parent: n.id, index: n.enfants.length },
    // Un module (domotique, centrale…) a toujours ce point : on y ajoute une ligne de plus, comme
    // dans Trikker. Ailleurs, une 2e branche ne se propose qu'avec « Dessiner librement ».
    libre: n.type !== 'module' && !estCableSignal(n),
  });
  return bloc;
}

/**
 * Hauteurs des branches empilées au-dessus du point de départ (sy) : le même pas pour toutes, le plus
 * grand qu'il faut pour qu'aucune ne touche la précédente (remarque de l'utilisateur du 22/11/2026 :
 * entre le 1er et le 2e bouton-poussoir, l'écart était plus grand qu'entre les suivants).
 */
function hauteursBranches(blocs: Bloc[], haut: number, sy: number): number[] {
  let pas = 0;
  let precedent = sy;
  for (const b of blocs) {
    const bb = boiteBloc(b);
    const y = Math.min(haut - ECART_LIGNES - (bb.y + bb.h), sy - PAS_LIGNE);
    pas = Math.max(pas, precedent - y);
    precedent = y;
    haut = y + bb.y;
  }
  return blocs.map((_, i) => sy - (i + 1) * pas);
}

/**
 * Beaucoup d'éléments sur un même point (30 boutons-poussoirs sur un câble de commande) : une ligne
 * toute droite part du symbole, et plusieurs montées en partent, de BRANCHES_REPARTIES branches au
 * plus chacune, de même hauteur (demande de l'utilisateur du 30/10/2026 : une seule ligne ou une
 * seule colonne était démesurée).
 */
function enColonnes(bloc: Bloc, n: Noeud, branches: Bloc[], depart: number, sy: number, devantChaque: boolean): Bloc {
  const parColonne = Math.ceil(branches.length / Math.ceil(branches.length / BRANCHES_REPARTIES));
  let montee = depart + ECART_CHAINE;
  let derniere = montee;
  let haut = sy;
  for (let debut = 0; debut < branches.length; debut += parColonne) {
    const groupe = branches.slice(debut, debut + parColonne);
    // Un texte qui dépasse à gauche de son symbole (nom du bouton) éloigne la colonne de la montée.
    const decalage = Math.max(DEBUT_LIGNE, MARGE_FIL - Math.min(...groupe.map((b) => boiteBloc(b).x)));
    let hautBranches = sy;
    let largeur = 0;
    let y = sy;
    hauteursBranches(groupe, sy, sy).forEach((yb, i) => {
      const branche = groupe[i]!;
      const bb = boiteBloc(branche);
      y = yb;
      bloc.traits.push({ x1: montee, y1: y, x2: montee + decalage, y2: y });
      if (devantChaque && debut + i > 0)
        bloc.emplacements.push({
          x: montee + decalage / 2,
          y,
          places: ['ligne'],
          action: { type: 'entre', parent: n.id, enfant: n.enfants[debut + i]!.id },
        });
      ajouter(bloc, branche, montee + decalage, y);
      hautBranches = y + bb.y;
      largeur = Math.max(largeur, decalage + bb.x + bb.l);
    });
    bloc.traits.push({ x1: montee, y1: sy, x2: montee, y2: y });
    haut = Math.min(haut, hautBranches);
    derniere = montee;
    montee += largeur + ECART_COLONNES_BRANCHES;
  }
  bloc.traits.push({ x1: depart, y1: sy, x2: derniere, y2: sy });
  bloc.emplacements.push({
    x: (depart + depart + ECART_CHAINE) / 2,
    y: sy,
    places: ['ligne'],
    action: { type: 'entre', parent: n.id, enfant: n.enfants[0]!.id },
  });
  bloc.emplacements.push({
    x: derniere,
    y: haut - 3,
    places: ['ligne'],
    action: { type: 'enfant', parent: n.id, index: n.enfants.length },
    libre: n.type !== 'module' && !estCableSignal(n),
  });
  return bloc;
}

// ----- Colonnes (un départ du tableau) -----

interface Contexte {
  reperes: Map<string, Repere>;
  options: OptionsDisposition;
}

/** Une colonne. Repère : pied de la colonne (sur le jeu de barres) en (0, 0). */
function disposerColonne(col: Colonne, parentBus: Noeud, ctx: Contexte): Bloc {
  const bloc = vide();
  let y = -PIED;
  bloc.traits.push({ x1: 0, y1: 0, x2: 0, y2: y });
  bloc.emplacements.push({
    x: 0,
    y: -PIED / 2,
    places: ['colonne'],
    action: { type: 'entre', parent: parentBus.id, enfant: col.racine.id },
  });

  // Jeu de barres en haut de la pile : pas de symbole dans la pile, son cadre entoure le trait de
  // répartition (plus bas).
  const jeu = col.sousBus?.proprietaire.type === 'jeu-de-barres' ? col.sousBus.proprietaire : null;
  // Pile verticale : disjoncteur, câble…
  col.pile.forEach((n, i) => {
    if (n === jeu) return;
    const s = dessinerNoeud(n, 'bas', {
      ...(DEBOUT.has(n.type) ? { colonne: true } : {}),
      ...(A_L_HORIZONTALE.has(n.type) && n.type !== 'compteur' ? { inscription: '' } : {}),
    });
    if (!s) return;
    // Couché : compteur, panneaux, batterie, transformateur. Le reste garde son texte debout, le long du fil.
    const couche = A_L_HORIZONTALE.has(n.type);
    const lignes = couche ? [...(n.type === 'compteur' ? [] : lignesTapees(n)), ...etiquetteDe(n)] : [];
    const debout = couche ? [] : etiquetteDe(n);
    // Texte (écrit debout) plus long que le symbole (ex. « H1Z2Z2-K 2x4 + PE 4 », « Δ300mA - type A ») :
    // on allonge le trait des deux côtés, sinon il touche le texte du voisin (30 mA sur un 300 mA…).
    const texte = Math.max(0, ...debout.map((l) => largeur(l, TAILLE_ETIQUETTE)));
    const marge = n.type === 'cable' ? 2 : 3;
    const rallonge = couche ? 0 : Math.max(0, (texte + marge - Math.abs(s.sortie[1] - s.entree[1]) - ECART_PILE) / 2);
    // Dessin qui déborde de son entrée ou de sa sortie plus que l'écart entre deux éléments (ex. relais
    // au repère « K1, K2, K3, K4 » écrit debout) : le fil s'allonge d'autant (essai en masse du 9/11/2026).
    // Pareil pour des caractéristiques à l'horizontale plus hautes que le symbole.
    const cadre = milieuCadre(n, s);
    const demi = (lignes.length * PAS_COUCHE) / 2;
    const bas = Math.max(s.boite.y + s.boite.h, demi ? cadre + demi : -Infinity);
    const haut = Math.min(s.boite.y, demi ? cadre - demi : Infinity);
    const dessous = Math.max(0, bas - s.entree[1] - ECART_PILE / 2 + 0.3);
    const dessus = Math.max(0, s.sortie[1] - haut - ECART_PILE / 2 + 0.3);
    const avant = Math.max(rallonge, dessous);
    if (avant > 0) {
      bloc.traits.push({ x1: 0, y1: y, x2: 0, y2: y - avant });
      y -= avant;
    }
    const dessin = transformerDessin(s.dessin, { dy: y });
    const boite = deplacerBoite(s.boite, 0, y);
    bloc.symboles.push({ noeud: n.id, dessin, boite });
    lignes.forEach((morceaux, k) =>
      bloc.etiquettes.push({
        noeud: n.id,
        x: boite.x + boite.l + 0.8,
        y: y + cadre - demi + k * PAS_COUCHE,
        angle: 0,
        ancre: 'debut',
        base: 'haut',
        taille: TAILLE_ETIQUETTE,
        morceaux,
        role: 'caracteristiques',
      }),
    );
    const milieu = y + (s.sortie[1] + s.entree[1]) / 2;
    debout.forEach((l, k) =>
      bloc.etiquettes.push({
        noeud: n.id,
        x: Math.max(1.2, boite.x + boite.l + 0.6) + k * 2.3,
        y: milieu,
        angle: -90,
        ancre: 'milieu',
        base: 'haut',
        taille: TAILLE_ETIQUETTE,
        morceaux: l,
        role: 'caracteristiques',
      }),
    );
    const r = ctx.reperes.get(n.id);
    if (r?.porteLettre && r.circuit) {
      bloc.etiquettes.push({
        noeud: n.id,
        x: Math.min(-2, boite.x - 0.8),
        y: y - 0.5,
        angle: 0,
        ancre: 'fin',
        base: 'bas',
        taille: TAILLE_LETTRE,
        gras: true,
        morceaux: [{ texte: r.circuit, cle: 'lettreFixe' }],
        role: 'lettre',
      });
    }
    y += s.sortie[1];
    const apres = Math.max(rallonge, dessus);
    if (apres > 0) {
      bloc.traits.push({ x1: 0, y1: y, x2: 0, y2: y - apres });
      y -= apres;
    }
    const suivant = col.pile[i + 1];
    if (suivant) {
      bloc.traits.push({ x1: 0, y1: y, x2: 0, y2: y - ECART_PILE });
      bloc.emplacements.push({
        x: 0,
        y: y - ECART_PILE / 2,
        places: ['colonne'],
        action: { type: 'entre', parent: n.id, enfant: suivant.id },
      });
      // Différentiel qui n'alimente qu'un élément : point orange à côté pour en ajouter un 2e
      // derrière lui (la ligne de répartition se dessine alors).
      if (n.type === 'differentiel' && !n.proprietes.disjoncteur && n.enfants.length === 1)
        bloc.emplacements.push({ x: 2.5, y: y - ECART_PILE / 2, places: ['colonne'], action: { type: 'enfant', parent: n.id, index: 1 } });
      y -= ECART_PILE;
    }
  });
  const sommet = col.pile[col.pile.length - 1];

  // Haut du fil qui monte de la colonne (dernière ligne) : le nom du circuit s'écrit juste au-dessus.
  let hautFil: number | undefined;
  if (col.sousBus) {
    // Sous-tableau (ou différentiel qui alimente plusieurs circuits) : nouveau jeu de barres.
    const onduleur = col.sousBus.boitier ? disposerBoitier(col.sousBus, ctx, formesDuBloc(bloc, y - 4)) : null;
    // Les caractéristiques écrites sous un onduleur restent au-dessus de la barre d'où il part
    // (« AC max 10 A » sur « TD1 », essai au hasard du 19/12/2026).
    const bo = onduleur ? boiteBloc(onduleur) : null;
    const yBus = Math.min(y - 4, bo ? -MARGE_FIL - (bo.y + bo.h) : 0);
    bloc.traits.push({ x1: 0, y1: y, x2: 0, y2: yBus });
    if (sommet && col.sousBus.proprietaire !== sommet) {
      bloc.emplacements.push({
        x: 0,
        y: (y + yBus) / 2,
        places: ['colonne'],
        action: { type: 'entre', parent: sommet.id, enfant: col.sousBus.proprietaire.id },
      });
    } else if (sommet && !jeu) {
      // Entre un différentiel et sa ligne de répartition : le nouvel élément (un 30 mA derrière
      // le 300 mA, par exemple) reprend tous les circuits.
      bloc.emplacements.push({ x: 0, y: (y + yBus) / 2, places: ['colonne'], action: { type: 'reprendre', parent: sommet.id } });
    }
    if (onduleur) ajouter(bloc, onduleur, 0, yBus);
    else {
      const obstacles = [...bloc.symboles.map((sy) => sy.boite), ...bloc.etiquettes.map(boiteEtiquette)];
      const sb = disposerBus(
        col.sousBus,
        ctx,
        false,
        obstacles.map((o) => deplacerBoite(o, 0, -yBus)),
      );
      if (jeu) cadreJeuDeBarres(sb, jeu);
      ajouter(bloc, sb, 0, yBus);
    }
  } else if (col.lignes.length) {
    // Lignes horizontales numérotées, de bas en haut.
    let yLigne = y - (sommet ? DEBUT_LIGNES : 0);
    if (col.porteLignes) {
      bloc.emplacements.push({ x: 0, y: y - 2, places: ['colonne'], action: { type: 'reprendre', parent: col.porteLignes.id } });
    }
    let hautPrecedent = Infinity;
    // Colonne sans protection propre (télérupteur placé dans le tableau derrière un disjoncteur) :
    // ses lignes suivent la numérotation de tout le circuit (1, 2, 3… d'une colonne à l'autre).
    const suiteDuCircuit = !col.pile.some((n) => estProtection(typeElement(n.type), n.proprietes));
    col.lignes.forEach((ligne, i) => {
      const l = disposerLigne(ligne, col.porteLignes ?? undefined);
      const bl = boiteBloc(l);
      if (i > 0) yLigne = Math.min(hautPrecedent - ECART_LIGNES - (bl.y + bl.h), yLigne - PAS_LIGNE);
      // 1re ligne : ce qui est écrit sous ses symboles (ex. « 22 kW / 2 points / V2G ») reste au-dessus
      // du haut de la colonne et du texte du câble.
      else if (sommet) yLigne = Math.min(yLigne, y - ECART_LIGNES - (bl.y + bl.h));
      // Élément branché directement sur le jeu de barres : son dessin ne descend jamais jusqu'à la
      // barre (module domotique dessiné dessus, essai au hasard du 19/12/2026).
      else yLigne = Math.min(yLigne, y + PIED - MARGE_FIL - (bl.y + bl.h));
      // Un dessin ou un texte qui dépasse à gauche de l'entrée (ex. « RDC-DD 6 mA » centré sous une
      // borne) éloigne la ligne de la colonne, pour ne pas toucher le fil qui monte.
      const debut = Math.max(DEBUT_LIGNE, MARGE_FIL - bl.x);
      ajouter(bloc, l, debut, yLigne);
      bloc.traits.push({ x1: 0, y1: yLigne, x2: debut, y2: yLigne });
      bloc.etiquettes.push({
        x: -1.2,
        y: yLigne,
        angle: 0,
        ancre: 'fin',
        base: 'milieu',
        taille: TAILLE_NUMERO,
        morceaux: [{ texte: String((suiteDuCircuit && ctx.reperes.get(ligne.id)?.numero) || i + 1) }],
        role: 'numero',
      });
      if (col.porteLignes) {
        const yEntre = i === 0 ? (y + yLigne) / 2 : yLigne + PAS_LIGNE / 2 - 0.5;
        bloc.emplacements.push({ x: 0, y: yEntre, places: ['ligne'], action: { type: 'enfant', parent: col.porteLignes.id, index: i } });
        // Début de la ligne : glisser un élément devant le premier (ex. un thermostat devant une chaudière).
        bloc.emplacements.push({
          x: debut / 2,
          y: yLigne,
          places: ['ligne'],
          action: { type: 'entre', parent: col.porteLignes.id, enfant: ligne.id },
        });
      }
      hautPrecedent = yLigne + bl.y;
    });
    // Le trait vertical monte jusqu'à la dernière ligne.
    bloc.traits.push({ x1: 0, y1: y, x2: 0, y2: yLigne });
    hautFil = yLigne;
    if (col.porteLignes) {
      bloc.emplacements.push({
        x: 0,
        y: yLigne - 4,
        places: ['ligne'],
        action: { type: 'enfant', parent: col.porteLignes.id, index: col.lignes.length },
      });
    }
  } else if (sommet) {
    // Colonne sans suite : on peut y ajouter un câble, ou directement une prise, une lampe…
    bloc.emplacements.push({ x: 0, y: y - 3, places: ['colonne', 'ligne'], action: { type: 'enfant', parent: sommet.id, index: 0 } });
  }

  // Nom du circuit, écrit à la verticale au-dessus du fil de la colonne, à côté des lignes (demande
  // de l'utilisateur du 30/10/2026 : en haut de tout, il partait très loin au-dessus d'un module ou
  // d'un câble de boutons-poussoirs en plusieurs colonnes).
  // Nom du circuit : celui du premier élément de la colonne qui en porte un (souvent le disjoncteur).
  const porteur = col.pile.find((n) => String(n.proprietes.nomCircuit ?? '').trim() !== '');
  const nom = porteur ? String(porteur.proprietes.nomCircuit).trim() : '';
  if (nom && ctx.options.nomsCircuits !== false && (!col.sousBus || col.sousBus.boitier || !aDesProtections(col.sousBus))) {
    const haut = hautFil !== undefined ? hautFil - 3 : boiteBloc(bloc).y - 2;
    bloc.etiquettes.push({
      noeud: porteur!.id,
      x: 0,
      y: haut,
      angle: -90,
      ancre: 'debut',
      base: 'milieu',
      taille: TAILLE_NUMERO,
      gras: true,
      morceaux: [{ texte: nom, cle: 'nomCircuit' }],
      role: 'nom-circuit',
    });
  }
  return bloc;
}

/**
 * Jeu de barres (bornier) : cadre en pointillés noirs autour de son trait de répartition (le
 * premier trait « bus » du bloc, repère du bloc en (0, 0)), ses caractéristiques écrites à droite
 * (choix de l'utilisateur du 3/11/2026). Le cadre est le symbole de l'élément : un clic le choisit.
 */
function cadreJeuDeBarres(bloc: Bloc, jeu: Noeud): void {
  const ligne = bloc.traits.find((t) => t.bus)!;
  const x0 = Math.min(ligne.x1, ligne.x2) - 1.5;
  const x1 = Math.max(ligne.x1, ligne.x2) + 1.5;
  const boite = { x: x0, y: -1.5, l: x1 - x0, h: 3 };
  bloc.symboles.push({
    noeud: jeu.id,
    dessin: { primitives: [{ type: 'rect', ...boite, tirets: true }], connexions: [] },
    boite,
    cadre: true,
  });
  etiquetteDe(jeu).forEach((l, k, tout) => {
    bloc.etiquettes.push({
      noeud: jeu.id,
      x: x1 + 1,
      y: tout.length === 1 ? 0 : k === 0 ? -0.3 : 0.3 + (k - 1) * TAILLE_ETIQUETTE * 1.3,
      angle: 0,
      ancre: 'debut',
      base: tout.length === 1 ? 'milieu' : k === 0 ? 'bas' : 'haut',
      taille: TAILLE_ETIQUETTE,
      morceaux: l,
      role: 'caracteristiques',
    });
  });
}

// ----- Onduleur : boîtier et départs -----

/** Dessinés droits dans une colonne : panneaux et batterie au sommet, compteur (comme celui du réseau). */
const DEBOUT = new Set(['panneau-solaire', 'batterie', 'compteur']);
const HAUTEUR_BOITIER = 6;
/**
 * Leurs caractéristiques sont écrites à l'horizontale, à droite, comme celles de l'onduleur (sa demande du
 * 23/12/2026 : « des choses comme ça, pas tout »). Protections, câbles et relais gardent leur texte debout.
 */
const A_L_HORIZONTALE = new Set(['compteur', 'panneau-solaire', 'batterie', 'transformateur']);
const PAS_COUCHE = 2.2;

/** Milieu du dessin en hauteur : celui du cadre pour un symbole droit, sans son fil d'amenée. */
function milieuCadre(n: Noeud, s: SymboleCalcule): number {
  const cadre = DEBOUT.has(n.type) ? s.dessin.primitives.find((p) => p.type === 'rect') : undefined;
  return cadre?.type === 'rect' ? cadre.y + cadre.h / 2 : (s.entree[1] + s.sortie[1]) / 2;
}

/** Caractéristiques tapées, une ligne chacune. */
const lignesTapees = (n: Noeud): Morceau[][] =>
  String(n.proprietes.inscription ?? '')
    .split('\n')
    .filter((l) => l.trim() !== '')
    .map((l) => [{ texte: l }]);

/** Symboles et textes d'un bloc, vus depuis la hauteur `y`. */
const formesDuBloc = (bloc: Bloc, y: number): Boite[] =>
  [...bloc.symboles.map((s) => s.boite), ...bloc.etiquettes.map(boiteEtiquette)].map((o) => deplacerBoite(o, 0, -y));

const contient = (n: Noeud, type: string): boolean => n.type === type || n.enfants.some((e) => contient(e, type));

/**
 * Onduleur au sommet d'une colonne, comme dans Trikker : un boîtier allongé (carré barré du
 * tableau 2.23 H étiré) ; ses départs montent au-dessus, nommés S1, S2… (chaînes de panneaux)
 * ou Batt ; ses caractéristiques sont écrites sous lui, à droite de ce qui l'alimente à cette
 * hauteur (`pile` : symboles et textes de la colonne, dans son repère). Repère : arrivée sous le boîtier en (0, 0).
 */
function disposerBoitier(b: Bus, ctx: Contexte, pile: readonly Boite[]): Bloc {
  const bloc = vide();
  const h = HAUTEUR_BOITIER;
  let x = 0;
  let dernierPied = 0;
  let chaines = 0;
  b.colonnes.forEach((col, i) => {
    const c = disposerColonne(col, b.proprietaire, ctx);
    const bc = boiteBloc(c);
    const nom = contient(col.racine, 'panneau-solaire') ? `S${++chaines}` : contient(col.racine, 'batterie') ? t('Batt') : '';
    const texte = [{ texte: nom }];
    // Le nom est écrit à gauche du départ : on lui laisse la place après la colonne précédente.
    const pied = i === 0 ? 0 : x - bc.x + (nom ? largeur(texte, TAILLE_NUMERO) + 0.6 : 0);
    // Départ sans élément en colonne (prise, borne… branchée sur l'onduleur) : ses lignes partent
    // d'un fil qui monte du boîtier, sinon la première était dessinée sur le bord du boîtier
    // (essai en masse du 9/11/2026).
    // La terre d'un tableau alimenté par l'onduleur descend sous sa barre : la tige s'allonge, pour
    // que la terre reste au-dessus du boîtier (essai au hasard du 19/12/2026).
    const bas = bc.y + bc.h;
    const tige = Math.max(col.pile.length ? 0 : DEBUT_LIGNES, bas > 0.5 ? bas + MARGE_FIL : 0);
    if (tige) bloc.traits.push({ x1: pied, y1: -h, x2: pied, y2: -h - tige });
    ajouter(bloc, c, pied, -h - tige);
    if (nom) {
      bloc.etiquettes.push({
        x: pied - 0.6,
        y: -h - 0.5,
        angle: 0,
        ancre: 'fin',
        base: 'bas',
        taille: TAILLE_NUMERO,
        morceaux: texte,
        role: 'numero',
      });
    }
    bloc.emplacements.push({
      x: i === 0 ? pied - 2 : (dernierPied + pied) / 2,
      y: -h,
      places: ['colonne'],
      action: { type: 'enfant', parent: b.proprietaire.id, index: i },
    });
    x = pied + bc.x + bc.l + ECART_COLONNES;
    dernierPied = pied;
  });
  const droite = Math.max(b.colonnes.length ? dernierPied + 6 : 0, 12);
  const s = dessinerNoeud(b.proprietaire, 'bas', { largeur: droite + 3 });
  if (s) bloc.symboles.push({ noeud: b.proprietaire.id, dessin: s.dessin, boite: s.boite });
  bloc.emplacements.push({
    x: b.colonnes.length ? dernierPied + 3.5 : 0,
    y: -h - 2,
    places: ['colonne'],
    action: { type: 'enfant', parent: b.proprietaire.id, index: b.colonnes.length },
  });
  // Caractéristiques (marque, type, puissances…) sous le boîtier, à droite de la colonne.
  // Puis le courant AC maximal et les mentions (« partie ancienne »…).
  const lignes: Morceau[][] = [...lignesTapees(b.proprietaire), ...etiquetteDe(b.proprietaire)];
  // Seulement ce qui est à sa hauteur : le texte d'un compteur plus bas ne l'éloigne pas (23/12/2026).
  const basTexte = 0.8 + lignes.length * 2.2 + 0.5;
  const xTexte = Math.max(2, ...pile.filter((o) => o.y < basTexte).map((o) => o.x + o.l + 1));
  lignes.forEach((morceaux, i) =>
    bloc.etiquettes.push({
      noeud: b.proprietaire.id,
      x: xTexte,
      y: 0.8 + i * 2.2,
      angle: 0,
      ancre: 'debut',
      base: 'haut',
      taille: TAILLE_ETIQUETTE,
      morceaux,
      role: 'caracteristiques',
    }),
  );
  return bloc;
}

// ----- Jeux de barres -----

/** Barrette et prise de terre, sous le jeu de barres. Repère : point de raccordement en (0, 0). */
function disposerTerre(noeuds: Noeud[]): Bloc {
  const bloc = vide();
  let y = 0;
  const empiler = (n: Noeud) => {
    const s = dessinerNoeud(n, 'haut');
    if (!s) return;
    bloc.traits.push({ x1: 0, y1: y, x2: 0, y2: y + 2 });
    y += 2;
    bloc.symboles.push({ noeud: n.id, dessin: transformerDessin(s.dessin, { dy: y }), boite: deplacerBoite(s.boite, 0, y) });
    etiquetteDe(n).forEach((l, k) =>
      bloc.etiquettes.push({
        noeud: n.id,
        // À gauche de la terre : à droite, la valeur semblait se rapporter à l'arrivée du compteur.
        x: s.boite.x - 1,
        y: y + s.boite.y + s.boite.h / 2 + k * 2.2,
        angle: 0,
        ancre: 'fin',
        base: 'milieu',
        taille: TAILLE_ETIQUETTE,
        morceaux: l,
        role: 'caracteristiques',
      }),
    );
    y += s.sortie[1];
    n.enfants.forEach(empiler);
  };
  noeuds.forEach(empiler);
  return bloc;
}

/**
 * Un jeu de barres et ses colonnes. Repère : extrémité gauche du jeu de barres en (0, 0).
 * `obstacles` : ce qui est déjà dessiné sous un sous-tableau (la colonne qui l'alimente).
 */
function disposerBus(b: Bus, ctx: Contexte, principal: boolean, obstacles: Boite[] = []): Bloc {
  if (!principal && b.tableau && estCoffretSepare(b.proprietaire) && b.proprietaire.id !== ctx.options.coffret)
    return renvoiCoffret(b.proprietaire);
  const bloc = vide();
  // Le jeu de barres est le PREMIER trait « bus » du bloc (l'alimentation le retrouve ainsi) ;
  // sa longueur est connue une fois les colonnes placées. Épais seulement pour un tableau : le
  // trait épais représente le tableau (RGIE, Livre 1, tableau 2.23 B) ; sous un différentiel qui
  // alimente plusieurs circuits, c'est un simple trait de répartition.
  const ligneBus: Trait = { x1: 0, y1: 0, x2: 0, y2: 0, bus: true, ...(b.coffret ? { epais: true } : {}) };
  bloc.traits.push(ligneBus);
  // Jeu de barres : son premier départ est décalé à droite de ce qui l'alimente, pour ne pas se lire
  // comme la suite du même fil (demande de l'utilisateur du 3/11/2026).
  const decale = b.proprietaire.type === 'jeu-de-barres';
  let x = principal ? DEBUT_BUS : decale ? 3 : 0;
  let premier = true;
  let dernierPied = x;
  const pieds: number[] = [];
  // Terre : à gauche du jeu de barres, vers le bas (comme le RGIE, Livre 1, figure 3.1, et Trikker).
  // Sous-tableau : la ligne qui l'alimente arrive par le bas à gauche (x = 0) ; sa terre part à
  // gauche de cette ligne, sinon elle était dessinée dessus (essai en masse du 2/11/2026).
  if (b.terre.length) {
    const terre = disposerTerre(b.terre);
    const bt = boiteBloc(terre);
    let xTerre = principal ? 3 : -3 - Math.max(0, bt.x + bt.l);
    // Symbole ou texte large juste sous le jeu de barres (« ~ » d'une nature de courant) : la terre
    // passe à sa gauche au lieu d'être dessinée dessus (essai au hasard du 19/12/2026).
    for (const o of [...obstacles].sort((p, q) => q.x - p.x))
      if (o.y < bt.y + bt.h && o.y + o.h > bt.y && o.x < xTerre + bt.x + bt.l && o.x + o.l > xTerre + bt.x)
        xTerre = o.x - MARGE_FIL - (bt.x + bt.l);
    ajouter(bloc, terre, xTerre, 0);
    if (!principal) ligneBus.x1 = xTerre - 1;
  }
  // Place parmi les enfants du tableau : la barrette de terre en fait partie sans être une colonne.
  // Compter les colonnes seules posait le nouveau départ un cran trop à gauche (11/11/2026).
  const place = (i: number) =>
    i < b.colonnes.length ? b.proprietaire.enfants.indexOf(b.colonnes[i]!.racine) : b.proprietaire.enfants.length;
  b.colonnes.forEach((col, i) => {
    const c = disposerColonne(col, b.proprietaire, ctx);
    const bc = boiteBloc(c);
    // La première colonne d'un sous-tableau prolonge la ligne qui l'alimente (sauf jeu de barres).
    const pied = premier && !principal && !decale ? 0 : x - bc.x;
    ajouter(bloc, c, pied, 0);
    bloc.emplacements.push({
      x: i === 0 ? pied - 2 : (dernierPied + pied) / 2,
      y: 0,
      places: ['colonne'],
      action: { type: 'enfant', parent: b.proprietaire.id, index: place(i) },
    });
    x = pied + bc.x + bc.l + ECART_COLONNES;
    dernierPied = pied;
    pieds.push(pied);
    premier = false;
  });
  // Jeu de barres : un point plein à chaque départ (le « T » où le fil quitte le trait de
  // répartition), pour montrer la connexion (demande de l'utilisateur du 4/11/2026).
  if (decale && pieds.length) {
    const r = 0.45;
    bloc.symboles.push({
      noeud: b.proprietaire.id,
      dessin: { primitives: pieds.map((px) => ({ type: 'cercle' as const, cx: px, cy: 0, r, plein: true })), connexions: [] },
      boite: { x: pieds[0] - r, y: -r, l: pieds[pieds.length - 1] - pieds[0] + 2 * r, h: 2 * r },
      cadre: true,
    });
  }
  const fin = Math.max(dernierPied + 4, principal ? DEBUT_BUS + 4 : 4);
  // Au bout du coffret : un nouveau départ sur le coffret, à côté du dernier. Avant le 11/11/2026,
  // ce point ajoutait derrière le différentiel 300 mA ; l'utilisateur veut que la ligne se pose
  // là où il clique (derrière le 300 mA, c'est le point au bout de sa propre ligne).
  bloc.emplacements.push({
    x: fin,
    y: 0,
    places: ['colonne'],
    action: { type: 'enfant', parent: b.proprietaire.id, index: place(b.colonnes.length) },
  });
  if (b.terre.length === 0 && b.tableau) {
    bloc.emplacements.push({
      x: 1.5,
      y: 1.5,
      places: ['terre'],
      action: { type: 'enfant', parent: b.proprietaire.id, index: b.proprietaire.enfants.length },
    });
  }
  ligneBus.x2 = fin;
  const marque = b.tableau ? String(b.proprietaire.proprietes.marque ?? '').trim() : '';
  const ancien = !b.tableau
    ? null
    : b.proprietaire.proprietes.partieAncienne === true
      ? { texte: 'partie ancienne', cle: 'partieAncienne' }
      : b.proprietaire.proprietes.partieAncienRgie === true
        ? { texte: 'partie ancien RGIE', cle: 'partieAncienRgie' }
        : null;
  if (marque || ancien) {
    bloc.etiquettes.push({
      noeud: b.proprietaire.id,
      x: fin + 1,
      y: 0,
      angle: 0,
      ancre: 'debut',
      base: 'milieu',
      taille: TAILLE_NUMERO,
      gras: true,
      morceaux: [
        // Tableau secondaire : « TD2 » (tableau divisionnaire), la marque « 2/ » sans sa barre.
        ...(marque ? [{ texte: 'TD' }, { texte: marque.replace(/\/$/, ''), cle: 'marque' }] : []),
        ...(ancien
          ? [
              {
                texte: marque ? ` – ${ancien.texte}` : ancien.texte[0]!.toUpperCase() + ancien.texte.slice(1),
                cle: ancien.cle,
                italique: true,
              },
            ]
          : []),
      ],
      role: 'tableau',
    });
  }
  return bloc;
}

/**
 * Coffret à part, vu depuis le coffret d'amont : un bout de trait épais (le coffret) et son nom.
 * Son contenu est dessiné dans son propre onglet ; un clic sur le nom l'y affiche.
 */
function renvoiCoffret(tableau: Noeud): Bloc {
  const bloc = vide();
  bloc.traits.push({ x1: -3, y1: 0, x2: 3, y2: 0, bus: true, epais: true });
  bloc.etiquettes.push({
    noeud: tableau.id,
    x: 4,
    y: 0,
    angle: 0,
    ancre: 'debut',
    base: 'milieu',
    taille: TAILLE_NUMERO,
    gras: true,
    morceaux: [{ texte: t('→ {coffret} (voir son onglet)', { coffret: nomCoffret(tableau) }) }],
    lien: tableau.id,
    role: 'tableau',
  });
  return bloc;
}

/**
 * Début d'un coffret à part affiché seul : ce qui l'alimente (circuit et coffret d'amont,
 * caractéristiques de la protection et du câble, modifiables en cliquant), puis le trait qui
 * monte au jeu de barres, comme une alimentation ordinaire.
 */
function arriveeCoffret(racine: Noeud, tableau: Noeud, ctx: Contexte): Bloc {
  const bloc = vide();
  const { protection, coffret, id: amont } = alimentationCoffret(racine, tableau.id);
  const pos = trouver(racine, tableau.id);
  const ancetres = pos?.ancetres ?? [];
  // Sans protection (câble « Alimentation TD2 » directement derrière le différentiel) : les câbles
  // qui arrivent au coffret, juste au-dessus de lui.
  let depuis = protection ? ancetres.indexOf(protection) : ancetres.length;
  if (!protection) while (depuis > 0 && ancetres[depuis - 1]!.type === 'cable') depuis--;
  const cables = ancetres.slice(protection ? depuis + 1 : depuis).filter((n) => n.type === 'cable');
  const nomCable = cables.map((n) => String(n.proprietes.nomCircuit ?? '').trim()).find(Boolean);
  const circuit = protection ? ctx.reperes.get(protection.id)?.circuit : undefined;
  const x = DEBUT_BUS + 1;
  const y = Y_ALIMENTATION;
  const xMontee = x + 22;
  bloc.traits.push({ x1: x, y1: y, x2: xMontee, y2: y }, { x1: xMontee, y1: y, x2: xMontee, y2: 0 });
  const lignes: { noeud?: string; lien?: string | null; morceaux: Morceau[]; gras?: boolean }[] = [
    {
      lien: amont,
      gras: true,
      morceaux: [
        {
          texte: circuit
            ? t('Alimenté par le circuit {circuit} – {coffret}', { circuit, coffret })
            : nomCable
              ? t('Alimenté par « {nomCable} » (sans disjoncteur) – {coffret}', { nomCable, coffret })
              : t('Alimenté par un départ sans disjoncteur – {coffret}', { coffret }),
        },
      ],
    },
    ...[protection, ...cables].flatMap((n) => (n ? etiquetteDe(n).map((morceaux) => ({ noeud: n.id, morceaux })) : [])),
  ];
  lignes.forEach((l, k) =>
    bloc.etiquettes.push({
      ...(l.noeud ? { noeud: l.noeud } : {}),
      ...(l.lien !== undefined ? { lien: l.lien } : {}),
      x,
      y: y + 0.8 + k * 2.4,
      angle: 0,
      ancre: 'debut',
      base: 'haut',
      taille: k ? TAILLE_ETIQUETTE : TAILLE_NUMERO,
      ...(l.gras ? { gras: true } : {}),
      morceaux: l.morceaux,
      role: 'caracteristiques',
    }),
  );
  return bloc;
}

// ----- Alimentation -----

/**
 * Alimentation (horizontale, sous le tableau) et son jeu de barres.
 */
function disposerAlimentation(a: Alimentation, origine: Noeud, ctx: Contexte): Bloc {
  const bloc = vide();
  const busBloc = a.bus ? disposerBus(a.bus, ctx, true) : vide();
  let x = DEBUT_BUS + 1;
  const y = Y_ALIMENTATION;
  const premier = a.chaine[0] ?? a.bus?.proprietaire;
  if (premier && !ctx.options.coffret) {
    bloc.emplacements.push({ x: x - 2, y, places: ['colonne'], action: { type: 'entre', parent: origine.id, enfant: premier.id } });
  }
  // Largeur du texte écrit sous chaque élément : centré sous lui, il dépasse des deux côtés (essai en
  // masse du 2/11/2026 : deux câbles à la suite, le texte du second mordait sur celui du premier).
  const textes = a.chaine.map((n) => Math.max(0, ...etiquetteDe(n).map((l) => largeur(l, TAILLE_ETIQUETTE))));
  // Compteur avant le tableau : le jeu de barres est du côté de sa sortie (flèche du sens de comptage).
  const formes = a.chaine.map((n) => dessinerNoeud(n, 'gauche', n.type === 'compteur' && a.bus ? { amont: true } : {}));
  // Un boîtier large (transformateur) dépasse à gauche de son entrée : il commence à droite de la terre.
  const tete = formes[0];
  if (tete)
    for (const o of [...busBloc.symboles.map((sy) => sy.boite), ...busBloc.etiquettes.map(boiteEtiquette)])
      if (o.x < x && o.y < y + tete.boite.y + tete.boite.h && o.y + o.h > y + tete.boite.y)
        x = Math.max(x, o.x + o.l + MARGE_FIL - tete.boite.x);
  a.chaine.forEach((n, i) => {
    const s = formes[i];
    if (!s) return;
    bloc.symboles.push({ noeud: n.id, dessin: transformerDessin(s.dessin, { dx: x, dy: y }), boite: deplacerBoite(s.boite, x, y) });
    etiquetteDe(n).forEach((l, k) =>
      bloc.etiquettes.push({
        noeud: n.id,
        x: x + s.boite.x + s.boite.l / 2,
        y: y + s.boite.y + s.boite.h + 0.8 + k * 2.2,
        angle: 0,
        ancre: 'milieu',
        base: 'haut',
        taille: TAILLE_ETIQUETTE,
        morceaux: l,
        role: 'caracteristiques',
      }),
    );
    const fin = x + Math.max(s.sortie[0], s.boite.x + s.boite.l, s.boite.x + (s.boite.l + textes[i]!) / 2);
    const suivant = a.chaine[i + 1];
    if (suivant) {
      // Le texte du suivant commence au moins 1 mm après la fin de celui-ci.
      const autre = formes[i + 1];
      const debutTexte = autre ? autre.boite.x + autre.boite.l / 2 - textes[i + 1]! / 2 : 0;
      // Son dessin aussi (boîtier large, qui dépasse à gauche de son entrée : transformateur, panneaux).
      const xSuivant = Math.max(fin + ECART_ALIMENTATION, fin + 1 - debutTexte, fin + MARGE_FIL - (autre?.boite.x ?? 0));
      bloc.traits.push({ x1: x + s.sortie[0], y1: y, x2: xSuivant, y2: y });
      bloc.emplacements.push({
        x: (fin + xSuivant) / 2,
        y,
        places: ['colonne'],
        action: { type: 'entre', parent: n.id, enfant: suivant.id },
      });
      x = xSuivant;
    } else {
      // Raccordement au jeu de barres : vers la droite, puis vers le haut.
      const xMontee = fin + 4;
      bloc.traits.push({ x1: x + s.sortie[0], y1: y, x2: xMontee, y2: y });
      if (a.bus) {
        bloc.traits.push({ x1: xMontee, y1: y, x2: xMontee, y2: 0 });
        bloc.emplacements.push({
          x: xMontee,
          y: y / 2,
          places: ['colonne'],
          // Dernier élément de la ligne qui porte lui-même le jeu de barres (câble sans coffret à
          // plusieurs départs) : le nouvel élément reprend tous ses départs. « Entre lui et lui-même »
          // ne posait rien, et y déplacer une branche la perdait (essai de la nuit du 2/11/2026).
          action:
            a.bus.proprietaire.id === n.id
              ? { type: 'reprendre', parent: n.id }
              : { type: 'entre', parent: n.id, enfant: a.bus.proprietaire.id },
        });
        // Le jeu de barres doit au moins s'étendre jusqu'au raccordement.
        const finBus = busBloc.traits.find((t) => t.bus);
        if (finBus && finBus.x2 < xMontee + 2) {
          finBus.x2 = xMontee + 2;
          // « TD1 » reste au bout du jeu de barres, pas sur le trait rallongé (essai en masse du 2/11/2026).
          for (const e of busBloc.etiquettes) if (e.role === 'tableau' && e.noeud === a.bus.proprietaire.id) e.x = finBus.x2 + 1;
        }
      } else {
        bloc.emplacements.push({ x: xMontee + 2, y, places: ['colonne'], action: { type: 'enfant', parent: n.id, index: 0 } });
      }
    }
  });
  ajouter(bloc, busBloc, 0, 0);
  return bloc;
}

// ----- Point d'entrée -----

export function disposer(racine: Noeud, options: OptionsDisposition = {}): Disposition {
  const reperes = numeroter(racine);
  const ctx: Contexte = { reperes, options };
  adresses = textesAdresses(racine, reperes);
  numerosDiff = numerosDifferentiels(racine);
  reperesRel = reperesRelais(racine);
  const total = vide();
  let x = 0;
  const vue = options.coffret ? trouver(racine, options.coffret)?.noeud : undefined;
  const alimentations = vue ? [alimentationSeule(vue)] : analyserSchema(racine);
  for (const a of alimentations) {
    const b = disposerAlimentation(a, racine, ctx);
    if (vue) {
      const arrivee = arriveeCoffret(racine, vue, ctx);
      // Le jeu de barres s'étend au moins jusqu'au trait qui monte.
      const montee = arrivee.traits[1]!.x1;
      const finBus = b.traits.find((t) => t.bus);
      if (finBus && finBus.x2 < montee + 2) {
        finBus.x2 = montee + 2;
        // « Tableau 2/ » reste au bout du jeu de barres, à droite du trait qui monte.
        for (const e of b.etiquettes) if (e.role === 'tableau' && e.noeud === vue.id) e.x = finBus.x2 + 1;
      }
      ajouter(b, arrivee, 0, 0);
    }
    const bb = boiteBloc(b);
    ajouter(total, b, x - Math.min(0, bb.x), 0);
    x += Math.max(bb.l, 40) + 15;
  }
  if (alimentations.length === 0) {
    total.emplacements.push({
      x: DEBUT_BUS,
      y: Y_ALIMENTATION,
      places: ['colonne'],
      action: { type: 'enfant', parent: racine.id, index: 0 },
    });
  }
  const boite = boiteBloc(total);
  return { ...total, boite, reperes };
}

/**
 * Un élément et ce qui le suit, dessinés sur une seule ligne horizontale, sans jeu de barres
 * (ex. aperçu d'un circuit tout fait dans la bibliothèque : disjoncteur, câble, prise).
 */
export function disposerEnLigne(n: Noeud): Disposition {
  adresses = new Map();
  const b = disposerLigne(n);
  return { ...b, emplacements: [], boite: boiteBloc(b), reperes: numeroter(n) };
}
