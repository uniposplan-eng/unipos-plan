// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Multifilaire libre : les symboles de base, dessinés par nous d'après l'EN 60617 partie 7. Dessins en mm,
// origine sur la première borne du haut ; bornes en pas de grille.

import type { ConducteurLibre } from '../modele/types';
import { CALIBRES, COURBES, POUVOIRS_COUPURE, SENSIBILITES, TYPES_CABLE, TYPES_DIFFERENTIEL } from '../modele/valeurs';
import { ENTRE_POLES, HAUT_POLE, PAS, type Cote } from './grille';

export interface BorneLibre {
  x: number;
  y: number;
  nom: string;
  cote: Cote;
}

export interface TexteLibre {
  x: number;
  y: number;
  t: string;
  taille?: number;
  gras?: boolean;
  ancre?: 'start' | 'middle' | 'end';
}

export interface DessinLibre {
  /** Traits du symbole (SVG, mm), sans texte : les textes restent droits quand le symbole tourne. */
  svg: string;
  textes: TexteLibre[];
  bornes: BorneLibre[];
  /**
   * Bornes reliées par l'appareil : `ferme` : toujours le même conducteur (protection, borne) ; `contact` :
   * seulement quand il est fermé.
   */
  passages: { a: number; b: number; genre: 'ferme' | 'contact' }[];
  /** Place du corps (mm) : pour le choisir, et ne pas faire passer un fil dessus. */
  boite: { x: number; y: number; l: number; h: number };
}

export type Proprietes = Record<string, string | number | boolean>;

export interface ChampLibre {
  cle: string;
  nom: string;
  genre: 'texte' | 'choix' | 'oui-non';
  choix?: readonly { valeur: string | number; nom: string }[];
  suggestions?: readonly string[];
  /** Écrite après un nombre seul : « 16 » s'écrit « 16 A ». */
  unite?: string;
  /** Montré seulement quand ce qui est déjà rempli lui donne un sens. */
  si?: (p: Proprietes) => boolean;
}

export interface SymboleLibre {
  type: string;
  nom: string;
  groupe: string;
  /** Autres mots pour la recherche. */
  mots?: string;
  /** Lettres de son repère (« KM » : KM1, KM2…) ; vide : pas de repère. */
  lettre: string;
  defauts: Proprietes;
  champs: readonly ChampLibre[];
  /** Commande des contacts (bobine, thermique) ; ou en dépend. */
  role?: 'maitre' | 'contact';
  /** Impose ce conducteur aux fils qui y touchent. */
  conducteur?: (p: Proprietes) => string;
  /** Conducteur que donne chaque borne (sortie d'une cabine) : la couleur, sans relier au même nom ailleurs. */
  connus?: (p: Proprietes) => (ConducteurLibre | undefined)[];
  /** Conducteur écrit à chaque borne (L1, N…) : ne sert que si rien d'autre ne dit ce que c'est, et ne court-circuite jamais. */
  supposes?: (p: Proprietes) => (ConducteurLibre | undefined)[];
  /** Ce qu'il faut savoir avant de s'en servir ; écrit dans le panneau de droite. */
  aide?: string;
  /** Posé par le programme seulement : pas dans la bibliothèque. */
  cache?: true;
  dessiner: (p: Proprietes) => DessinLibre;
}

// ----- Traits -----

export const nb = (v: number) => String(Math.round(v * 1000) / 1000);
const E = 0.35;
export const ligne = (x1: number, y1: number, x2: number, y2: number, e = E, tirets = '') =>
  `<line x1="${nb(x1)}" y1="${nb(y1)}" x2="${nb(x2)}" y2="${nb(y2)}" stroke="#000" stroke-width="${e}"${tirets ? ` stroke-dasharray="${tirets}"` : ''}/>`;
export const rect = (x: number, y: number, l: number, h: number, plein = false) =>
  `<rect x="${nb(x)}" y="${nb(y)}" width="${nb(l)}" height="${nb(h)}" fill="${plein ? '#000' : '#fff'}" stroke="#000" stroke-width="${E}"/>`;
export const cercle = (x: number, y: number, r: number, fond = '#fff') =>
  `<circle cx="${nb(x)}" cy="${nb(y)}" r="${nb(r)}" fill="${fond}" stroke="#000" stroke-width="${E}"/>`;
export const trace = (d: string, fond = 'none') => `<path d="${d}" fill="${fond}" stroke="#000" stroke-width="${E}"/>`;

/** Liaison mécanique entre pôles, ou vers sa commande. */
export const liaison = (x1: number, y1: number, x2: number, y2: number) => ligne(x1, y1, x2, y2, 0.25, '1 0.6');

export type SortePole = 'contact' | 'ouverture' | 'disjoncteur' | 'contacteur' | 'sectionneur' | 'interrupteur';
export const H = HAUT_POLE * PAS;
export const ECART = ENTRE_POLES * PAS;
/** Milieu de la lame : là où s'accroche la liaison mécanique. */
export const MILIEU = 5;

/** Un pôle de haut en bas en x (mm), au repos. */
export function pole(x: number, sorte: SortePole): string {
  const bas = ligne(x, 7.2, x, H);
  if (sorte === 'ouverture') return ligne(x, 0, x, 2.8) + ligne(x, 2.8, x + 2, 2.8) + ligne(x, 7.2, x + 1.7, 2.1) + bas;
  const haut = ligne(x, 0, x, 2.8);
  const lame = ligne(x, 7.2, x - 2.1, 2.6);
  const signe: Record<Exclude<SortePole, 'ouverture'>, string> = {
    contact: '',
    disjoncteur: ligne(x - 0.8, 2, x + 0.8, 3.6) + ligne(x - 0.8, 3.6, x + 0.8, 2),
    contacteur: trace(`M${nb(x)} 1.2A0.8 0.8 0 0 0 ${nb(x)} 2.8`),
    sectionneur: ligne(x - 1, 2.8, x + 1, 2.8),
    interrupteur: ligne(x - 1, 1.2, x + 1, 1.2) + cercle(x, 2, 0.8),
  };
  return haut + signe[sorte] + lame + bas;
}

/** `n` pôles côte à côte ; `noms` : bornes du haut et du bas de chacun. */
export function poles(n: number, sorte: SortePole, noms: (i: number) => [string, string], genre: 'ferme' | 'contact'): DessinLibre {
  const bornes: BorneLibre[] = [];
  const passages: DessinLibre['passages'] = [];
  let svg = '';
  for (let i = 0; i < n; i++) {
    const [a, b] = noms(i);
    bornes.push({ x: i * ENTRE_POLES, y: 0, nom: a, cote: 'haut' }, { x: i * ENTRE_POLES, y: HAUT_POLE, nom: b, cote: 'bas' });
    passages.push({ a: 2 * i, b: 2 * i + 1, genre });
    svg += pole(i * ECART, sorte);
  }
  if (n > 1) svg += liaison(-1.05, MILIEU, (n - 1) * ECART - 1.05, MILIEU);
  return { svg, textes: [], bornes, passages, boite: { x: -2.4, y: 0, l: (n - 1) * ECART + 4.8, h: H } };
}

export const nombre = (v: unknown, defaut: number): number => (Number.isFinite(Number(v)) && v !== '' ? Number(v) : defaut);
/** Bornes de puissance 1-2, 3-4, 5-6 ; le neutre s'écrit N, sauf sur un contacteur (1-2, 3-4…, 7-8). */
export const puissance =
  (n: number, neutre: boolean) =>
  (i: number): [string, string] =>
    neutre && i === n - 1 ? ['N', 'N'] : [String(2 * i + 1), String(2 * i + 2)];

export const CARACTERISTIQUES: ChampLibre = { cle: 'texte', nom: 'Caractéristiques', genre: 'texte' };
const mots = (v: readonly (string | number)[], unite = '') => v.map((x) => `${String(x).replace('.', ',')}${unite}`);
/** Ce qu'on remplit case par case, écrit à gauche de l'appareil ; vide : rien d'écrit. */
export const CALIBRE: ChampLibre = { cle: 'calibre', nom: 'Calibre (A)', genre: 'texte', unite: 'A', suggestions: mots(CALIBRES, ' A') };
export const COURBE: ChampLibre = { cle: 'courbe', nom: 'Courbe', genre: 'texte', suggestions: COURBES };
export const POUVOIR: ChampLibre = {
  cle: 'pouvoir',
  nom: 'Pouvoir de coupure (kA)',
  genre: 'texte',
  unite: 'kA',
  suggestions: mots(POUVOIRS_COUPURE, ' kA'),
};
export const SENSIBILITE: ChampLibre = {
  cle: 'sensibilite',
  nom: 'Sensibilité (mA)',
  genre: 'texte',
  unite: 'mA',
  suggestions: mots(SENSIBILITES, ' mA'),
};
export const CLASSE: ChampLibre = { cle: 'classe', nom: 'Type (AC, A, F, B)', genre: 'texte', suggestions: TYPES_DIFFERENTIEL };
/** Le câble : ce que le RGIE demande sur le schéma hors logement (3.1.2.2, point b) : nature, nombre, section, longueur, pose. */
export const CABLE: ChampLibre = { cle: 'cable', nom: 'Type de câble', genre: 'texte', suggestions: TYPES_CABLE };
export const SECTION: ChampLibre = {
  cle: 'section',
  nom: 'Conducteurs et section (mm²)',
  genre: 'texte',
  suggestions: ['3G1,5', '3G2,5', '3G4', '3G6', '5G2,5', '5G4', '5G6', '5G10', '5G16', '5G25', '5G35', '5G50', '5G70', '5G95'],
};
export const LONGUEUR: ChampLibre = { cle: 'longueur', nom: 'Longueur (m)', genre: 'texte' };
export const POSE: ChampLibre = {
  cle: 'pose',
  nom: 'Mode de pose',
  genre: 'texte',
  suggestions: [
    'encastré',
    'apparent',
    'souterrain',
    'fourreau enterré',
    'aérien',
    'sur chemin de câbles',
    'échelle à câbles',
    'dans un tube',
  ],
};
export const CABLES: readonly ChampLibre[] = [CABLE, SECTION, LONGUEUR, POSE];

/** « 2,5 » s'écrit « 2,5 mm² » ; « 5G10 » reste comme sur le schéma unifilaire. */
export const sectionEcrite = (s: string): string => (/^\d+([.,]\d+)?$/.test(s.trim()) ? `${s.trim().replace('.', ',')} mm²` : s.trim());

/** « XVB 5G10 », « 25 m », « souterrain » : seulement ce qui est rempli. */
export function lignesDuCable(p: Proprietes): string[] {
  const lire = (c: ChampLibre) => String(p[c.cle] ?? '').trim();
  const longueur = lire(LONGUEUR);
  return [
    [lire(CABLE), sectionEcrite(lire(SECTION))].filter(Boolean).join(' '),
    /^\d+([.,]\d+)?$/.test(longueur) ? `${longueur.replace('.', ',')} m` : longueur,
    lire(POSE),
  ].filter(Boolean);
}
export const PUISSANCE: ChampLibre = {
  cle: 'puissance',
  nom: 'Puissance',
  genre: 'texte',
  suggestions: ['1,5 kW', '3 kW', '7,4 kW', '11 kW'],
};
export const NOM: ChampLibre = { cle: 'nom', nom: 'Nom (prises cuisine, four…)', genre: 'texte' };

/** Un nom long se coupe entre deux mots, pour ne pas aller sur l'appareil d'à côté. */
const couper = (s: string, large = 13): string[] =>
  s.split(/\s+/).reduce<string[]>((l, mot) => {
    const fin = l[l.length - 1];
    return fin !== undefined && fin.length + mot.length < large ? [...l.slice(0, -1), `${fin} ${mot}`] : [...l, mot];
  }, []);

/** Lignes écrites à côté d'un appareil : nom, « C 16 A », « 300 mA », « type A », « 6 kA », câble, puis le reste. */
export function lignesDe(p: Proprietes, ecrireType: (classe: string) => string, cable = true): string[] {
  const lire = (c: ChampLibre) => {
    const v = String(p[c.cle] ?? '').trim();
    return c.unite && /^\d+([.,]\d+)?$/.test(v) ? `${v} ${c.unite}` : v;
  };
  const classe = lire(CLASSE);
  return [
    ...couper(lire(NOM)),
    [lire(COURBE), lire(CALIBRE)].filter(Boolean).join(' '),
    lire(SENSIBILITE),
    classe && ecrireType(classe),
    lire(POUVOIR),
    lire(PUISSANCE),
    ...String(p.texte ?? '').split('\n'),
    ...(cable ? lignesDuCable(p) : []),
  ]
    .map((l) => l.trim())
    .filter(Boolean);
}
export const nPoles = (max: number): ChampLibre => ({
  cle: 'poles',
  nom: 'Nombre de pôles',
  genre: 'choix',
  choix: [1, 2, 3, 4].slice(0, max).map((v) => ({ valeur: v, nom: String(v) })),
});
export const NEUTRE: ChampLibre = { cle: 'neutre', nom: 'Le dernier pôle est le neutre', genre: 'oui-non' };
export const NUMEROS: ChampLibre = {
  cle: 'bornes',
  nom: 'Numéros des bornes',
  genre: 'texte',
  suggestions: ['13-14', '23-24', '21-22', '95-96', '97-98'],
};

/** Numéros tapés « 13-14 » ; vide : rien d'écrit. */
export const deuxNoms = (v: unknown): [string, string] => {
  const [a = '', b = ''] = String(v ?? '').split(/\s*[-/]\s*/);
  return [a, b];
};

export const appareil = (type: string, nom: string, sorte: SortePole, lettre: string, n: number, mots = ''): SymboleLibre => ({
  type,
  nom,
  groupe: 'Protection et coupure',
  mots,
  lettre,
  defauts: { poles: n, neutre: false },
  champs: [
    ...(sorte === 'disjoncteur' ? [CALIBRE, COURBE, POUVOIR] : [CALIBRE]),
    ...(sorte === 'contacteur' ? [] : CABLES),
    CARACTERISTIQUES,
    nPoles(4),
    NEUTRE,
  ],
  dessiner: (p) => {
    const k = nombre(p.poles, n);
    return poles(k, sorte, puissance(k, p.neutre === true && sorte !== 'contacteur'), sorte === 'contacteur' ? 'contact' : 'ferme');
  },
});

export const contact = (type: string, nom: string, sorte: SortePole, mots: string, bornes: string, plus = ''): SymboleLibre => ({
  type,
  nom,
  groupe: 'Contacts',
  mots,
  lettre: 'KA',
  role: 'contact',
  defauts: { bornes },
  champs: [CARACTERISTIQUES, NUMEROS],
  dessiner: (p) => {
    const d = poles(1, sorte, () => deuxNoms(p.bornes), 'contact');
    return { ...d, svg: d.svg + plus };
  },
});

export const poussoir = (type: string, nom: string, sorte: 'contact' | 'ouverture', bornes: string): SymboleLibre => {
  const lame = sorte === 'contact' ? -1.05 : 0.8;
  const base = contact(
    type,
    nom,
    sorte,
    'bp bouton-poussoir marche arrêt',
    bornes,
    liaison(-5, MILIEU, lame, MILIEU) + trace('M-4 3.4H-5V6.6H-4'),
  );
  return {
    ...base,
    dessiner: (p) => ({ ...base.dessiner(p), boite: { x: -5.4, y: 0, l: 7.6, h: H } }),
    groupe: 'Boutons et capteurs',
    lettre: 'S',
    role: undefined,
  };
};

/** Conducteur que dit le nom d'un fil : L1, L1 derrière une deuxième protection (2L1), L1 avant le compteur (Réseau L1). */
export function conducteurDuNom(nom: string | undefined): ConducteurLibre | undefined {
  const x = /^(?:\d*|.*\s)(L[123]|N|PE)$/.exec(nom ?? '')?.[1] ?? (nom === '+' || nom === '-' ? nom : undefined);
  return x as ConducteurLibre | undefined;
}
