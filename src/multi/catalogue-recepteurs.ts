// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Multifilaire libre : alimentation, récepteurs, électronique, mesure et bornes. [t…] : numéros des planches « tout »
// de l'étude.

import {
  CABLES,
  CARACTERISTIQUES,
  NOM,
  PUISSANCE,
  cercle,
  deuxNoms,
  ECART,
  H,
  liaison,
  ligne,
  nb,
  nombre,
  rect,
  trace,
  type BorneLibre,
  type ChampLibre,
  type DessinLibre,
  type SymboleLibre,
  type TexteLibre,
} from './catalogue-base';
import { HAUT_POLE } from './grille';
import { t } from '../langues';
import { dedansDuBloc } from './signes';
import type { ConducteurLibre } from '../modele/types';

const CONDUCTEURS = ['L1', 'L2', 'L3', 'N', 'PE', '+', '-'].map((v) => ({ valeur: v, nom: v }));
export const TERRE: ChampLibre = { cle: 'terre', nom: 'Borne de terre', genre: 'oui-non' };
/** Symbole officiel dessiné dans le bloc d'un appareil (signes.ts). */
export const SIGNE: ChampLibre = {
  cle: 'signe',
  nom: 'Symbole officiel',
  genre: 'choix',
  choix: [
    { valeur: '', nom: 'Aucun (le nom seul)' },
    { valeur: 'cuisiniere', nom: 'Cuisinière, taque' },
    { valeur: 'four', nom: 'Four électrique' },
    { valeur: 'micro-ondes', nom: 'Four à micro-ondes' },
    { valeur: 'lave-vaisselle', nom: 'Lave-vaisselle' },
    { valeur: 'lave-linge', nom: 'Lave-linge' },
    { valeur: 'seche-linge', nom: 'Sèche-linge' },
    { valeur: 'frigo', nom: 'Frigo' },
    { valeur: 'congelateur', nom: 'Congélateur' },
    { valeur: 'ventilateur', nom: 'Ventilateur' },
    { valeur: 'chauffage', nom: 'Appareil de chauffage' },
    { valeur: 'chauffe-eau', nom: 'Chauffe-eau électrique' },
    { valeur: 'chauffe-eau-accumulation', nom: 'Chauffe-eau à accumulation' },
    { valeur: 'borne', nom: 'Borne de recharge' },
    { valeur: 'moteur', nom: 'Moteur' },
    { valeur: 'pompe', nom: 'Pompe' },
    { valeur: 'interphone', nom: 'Interphone' },
  ],
};

export const SIGNE_BLOC: ChampLibre = {
  cle: 'signe',
  nom: 'Symbole dans le bloc',
  genre: 'choix',
  choix: [
    { valeur: '', nom: 'Aucun (le nom seul)' },
    { valeur: 'asi', nom: 'Alimentation secourue (UPS)' },
    { valeur: 'transfo', nom: 'Transformateur' },
  ],
};
const P = 2.5;
export const arc = (x1: number, y1: number, r: number, x2: number, y2: number, sens: 0 | 1) =>
  trace(`M${nb(x1)} ${nb(y1)}A${r} ${r} 0 0 ${sens} ${nb(x2)} ${nb(y2)}`);
/** Petite onde : courant alternatif. */
export const onde = (x: number, y: number, l = 2.4) =>
  trace(`M${nb(x - l / 2)} ${nb(y)}Q${nb(x - l / 4)} ${nb(y - l / 1.6)} ${nb(x)} ${nb(y)}T${nb(x + l / 2)} ${nb(y)}`);
/** Courant continu : un trait plein et un trait coupé. */
export const continu = (x: number, y: number) =>
  ligne(x - 1.3, y - 0.45, x + 1.3, y - 0.45) + ligne(x - 1.3, y + 0.45, x + 1.3, y + 0.45, 0.35, '0.7 0.25');

/** Deux bornes, une en haut et une en bas. */
export const deuxBornes = (a: string, b: string): BorneLibre[] => [
  { x: 0, y: 0, nom: a, cote: 'haut' },
  { x: 0, y: HAUT_POLE, nom: b, cote: 'bas' },
];

export const recepteur = (
  type: string,
  nom: string,
  lettre: string,
  mots: string,
  svg: string,
  boite: [number, number],
  bornes = 'X1-X2',
): SymboleLibre => ({
  type,
  nom,
  groupe: 'Récepteurs',
  mots,
  lettre,
  defauts: { bornes },
  champs: [...DU_RECEPTEUR, { cle: 'bornes', nom: 'Numéros des bornes', genre: 'texte', suggestions: ['X1-X2', 'L-N', '1-2'] }],
  dessiner: (p) => ({
    svg,
    textes: [],
    bornes: deuxBornes(...deuxNoms(p.bornes)),
    passages: [],
    boite: { x: boite[0], y: 0, l: boite[1] - boite[0], h: H },
  }),
});

export const DU_RECEPTEUR: readonly ChampLibre[] = [NOM, PUISSANCE, ...CABLES, CARACTERISTIQUES];

export const LAMPE = ligne(0, 0, 0, 2.4) + cercle(0, 5, 2.6) + trace('M-1.84 3.16L1.84 6.84M1.84 3.16L-1.84 6.84') + ligne(0, 7.6, 0, H);

/** Moteur : cercle sous ses bornes ; `bas` : bornes du dessous (couplage étoile-triangle). */
export const moteur = (
  type: string,
  nom: string,
  mots: string,
  haut: readonly string[],
  sorte: string,
  bas: readonly string[] = [],
  terreDOffice = true,
): SymboleLibre => ({
  type,
  nom,
  groupe: 'Récepteurs',
  mots,
  lettre: 'M',
  defauts: { terre: terreDOffice },
  champs: [...DU_RECEPTEUR, TERRE],
  dessiner: (p) => {
    const terre = p.terre === true;
    const n = haut.length;
    const c = ((n - 1) * 2 * P) / 2;
    // Bornes serrées : le cercle est toujours le même, les fils y plongent.
    const y = 7.5;
    const patte = (x: number, dessus: boolean) => {
      const d = x - c;
      const dy = Math.sqrt(Math.max(0, 25 - (0.68 * d) ** 2));
      const bout = dessus ? y - dy : y + dy;
      const [a, b] = dessus ? [0, 2] : [15, 13];
      return d === 0 ? ligne(x, a, x, bout) : trace(`M${nb(x)} ${a}V${b}L${nb(c + 0.68 * d)} ${nb(bout)}`);
    };
    const xs = haut.map((_, i) => i * 2 * P);
    const xt = (n - 1) * 2 + 2;
    const bornes: BorneLibre[] = haut.map((nomB, i) => ({ x: i * 2, y: 0, nom: nomB, cote: 'haut' }));
    if (terre) bornes.push({ x: xt, y: 0, nom: 'PE', cote: 'haut' });
    bas.forEach((nomB, i) => bornes.push({ x: i * 2, y: 6, nom: nomB, cote: 'bas' }));
    const gauche = Math.min(0, c - 5);
    const droite = terre ? xt * P : Math.max(c + 5, (n - 1) * 2 * P);
    return {
      svg:
        xs.map((x) => patte(x, true)).join('') +
        (bas.length ? xs.map((x) => patte(x, false)).join('') : '') +
        (terre ? trace(`M${xt * P} 0V${y}H${nb(c + 4)}`) : '') +
        cercle(c, y, 5) +
        (sorte === '=' ? continu(c, 10) : ''),
      textes: [
        { x: c, y: 8, t: 'M', taille: 3.4, gras: true, ancre: 'middle' },
        ...(sorte === '=' ? [] : [{ x: c, y: 11, t: sorte, taille: 2.2, ancre: 'middle' as const }]),
      ],
      bornes,
      passages: [],
      boite: { x: gauche, y: 0, l: droite - gauche, h: bas.length ? 15 : 12.5 },
    };
  },
});

export const RECEPTEURS: readonly SymboleLibre[] = [
  moteur('moteur-tri', 'Moteur triphasé', 'm 3~ asynchrone', ['U1', 'V1', 'W1'], '3 ~'), // [t571, t573]
  moteur('moteur-tri-6', 'Moteur triphasé, 6 bornes (étoile-triangle)', 'm 3~ couplage y d', ['U1', 'V1', 'W1'], '3 ~', ['W2', 'U2', 'V2']), // [t575]
  moteur('moteur-mono', 'Moteur monophasé', 'm 1~ ventilateur pompe', ['L', 'N'], '1 ~'), // [t565, t578]
  moteur('moteur-continu', 'Moteur à courant continu', 'm dc', ['+', '-'], '=', [], false), // [t564, t568]
  {
    ...recepteur('voyant', 'Voyant', 'H', 'lampe témoin signalisation led', LAMPE, [-2.6, 2.6]), // [t389]
    defauts: { bornes: 'X1-X2', couleur: '' },
    champs: [
      CARACTERISTIQUES,
      {
        cle: 'couleur',
        nom: 'Couleur',
        genre: 'choix',
        choix: [
          { valeur: '', nom: 'Pas précisée' },
          { valeur: 'RD', nom: 'Rouge (RD)' },
          { valeur: 'OG', nom: 'Orange (OG)' },
          { valeur: 'YE', nom: 'Jaune (YE)' },
          { valeur: 'GN', nom: 'Vert (GN)' },
          { valeur: 'BU', nom: 'Bleu (BU)' },
          { valeur: 'WH', nom: 'Blanc (WH)' },
        ],
      },
      { cle: 'bornes', nom: 'Numéros des bornes', genre: 'texte', suggestions: ['X1-X2'] },
    ],
    dessiner: (p) => ({
      svg: LAMPE,
      textes: p.couleur ? [{ x: 3.1, y: 5.7, t: String(p.couleur), taille: 1.8 }] : [],
      bornes: deuxBornes(...deuxNoms(p.bornes)),
      passages: [],
      boite: { x: -2.6, y: 0, l: 5.2, h: H },
    }),
  },
  recepteur('lampe', 'Lampe (éclairage)', 'E', 'luminaire point lumineux', LAMPE, [-2.6, 2.6], 'L-N'), // [t389]
  recepteur(
    'resistance',
    'Résistance de chauffe',
    'E',
    'chauffage boiler élément chauffant',
    ligne(0, 0, 0, 2.2) +
      rect(-1.3, 2.2, 2.6, 5.6) +
      ligne(-1.3, 3.6, 1.3, 3.6) +
      ligne(-1.3, 5, 1.3, 5) +
      ligne(-1.3, 6.4, 1.3, 6.4) +
      ligne(0, 7.8, 0, H),
    [-1.6, 1.6],
    '1-2',
  ), // [t601]
  recepteur(
    'sonnerie',
    'Sonnerie',
    'P',
    'timbre signal sonore',
    trace('M0 0V3.6H2.4M0 10V6.4H2.4') + trace('M2.4 2.4V7.6A2.6 2.6 0 0 0 2.4 2.4Z', '#fff'),
    [-0.8, 5],
    '1-2',
  ), // [t403]
  recepteur(
    'ronfleur',
    'Ronfleur (buzzer)',
    'P',
    'signal sonore',
    trace('M0 0V3.6H2.8M0 10V6.4H2.8') + trace('M5 2.4A2.6 2.6 0 0 0 5 7.6Z', '#fff'),
    [-0.8, 5],
    '1-2',
  ), // [t399]
  recepteur(
    'sirene',
    'Sirène',
    'P',
    'alarme signal sonore',
    trace('M0 0V3.6H2.2M0 10V6.4H2.2') + trace('M2.2 2.4L6.2 5L2.2 7.6Z', '#fff'),
    [-0.8, 6.2],
    '1-2',
  ), // [t401], RGIE tableau 2.23 G
  {
    // EN 60617, 03-03-01 et 03-03-03 : un arc par alvéole, un rectangle plein pour une broche ; 03-03-07 : les contacts d'une
    // même prise reliés en pointillés. La terre est une broche sur la prise belge 2P+T, une alvéole sur les prises CEE triphasées.
    type: 'prise',
    nom: 'Prise de courant',
    groupe: 'Récepteurs',
    mots: 'pc cee force 16a 32a 63a',
    lettre: 'X',
    defauts: { genre: '2P+T' },
    champs: [
      ...DU_RECEPTEUR,
      { cle: 'genre', nom: 'Conducteurs', genre: 'choix', choix: ['2P+T', '3P+T', '3P+N+T', '2P'].map((v) => ({ valeur: v, nom: v })) },
    ],
    dessiner: (p) => {
      const noms =
        p.genre === '3P+N+T'
          ? ['L1', 'L2', 'L3', 'N', 'PE']
          : p.genre === '3P+T'
            ? ['L1', 'L2', 'L3', 'PE']
            : p.genre === '2P'
              ? ['L', 'N']
              : ['L', 'N', 'PE'];
      const svg = noms.map((nom, i) => {
        const x = i * 2 * P;
        return nom === 'PE' && p.genre !== '3P+T' && p.genre !== '3P+N+T'
          ? ligne(x, 0, x, 4.2) + rect(x - 0.6, 4.2, 1.2, 3.3, true)
          : ligne(x, 0, x, 5) + arc(x - 1.6, 6.8, 1.75, x + 1.6, 6.8, 1);
      });
      return {
        svg: liaison(0, 3.4, (noms.length - 1) * ECART, 3.4) + svg.join(''),
        textes: [],
        bornes: noms.map((nom, i) => ({ x: i * 2, y: 0, nom, cote: 'haut' })),
        passages: [],
        boite: { x: -1.9, y: 0, l: (noms.length - 1) * 5 + 3.8, h: 7.8 },
      };
    },
  },
];

// ----- Blocs : un rectangle, ses bornes autour -----

export const mots = (v: unknown) =>
  String(v ?? '')
    .split(/[\s,;]+/)
    .filter(Boolean);

/** Rectangle avec ses bornes en haut, en bas et à droite, serré sur ce qu'il porte ; `null` : pas de borne à cette place. */
export function bloc(
  haut: readonly (string | null)[],
  bas: readonly (string | null)[],
  droite: readonly string[],
  dedans: (l: number, h: number) => { svg: string; textes: TexteLibre[] },
  pasHaut = 6,
): DessinLibre {
  const n = Math.max(haut.length, bas.length, 2);
  const l = (n - 1) * 5 + 5;
  const pas = Math.max(pasHaut, droite.length * 2 + 2);
  const h = pas * P;
  // Sorties à droite : au bout d'un trait qui tombe sur la grille.
  const xd = (n - 1) * 2 + 2;
  const d = dedans(l, h);
  const yd = (i: number) => 2 + i * 2;
  return {
    svg:
      haut.map((x, i) => (x === null ? '' : ligne(i * 5, 0, i * 5, 2))).join('') +
      bas.map((x, i) => (x === null ? '' : ligne(i * 5, h - 2, i * 5, h))).join('') +
      droite.map((_, i) => ligne(l - 2.5, yd(i) * P, xd * P, yd(i) * P)).join('') +
      `<g transform="translate(-2.5 2)">${rect(0, 0, l, h - 4)}${d.svg}</g>`,
    textes: d.textes.map((x) => ({ ...x, x: x.x - 2.5, y: x.y + 2 })),
    bornes: [
      ...haut.flatMap((nom, i): BorneLibre[] => (nom === null ? [] : [{ x: i * 2, y: 0, nom, cote: 'haut' }])),
      ...bas.flatMap((nom, i): BorneLibre[] => (nom === null ? [] : [{ x: i * 2, y: pas, nom, cote: 'bas' }])),
      ...droite.map((nom, i): BorneLibre => ({ x: xd, y: yd(i), nom, cote: 'droite' })),
    ],
    passages: [],
    boite: { x: -2.5, y: 0, l: droite.length ? xd * P + 2.5 : l, h },
  };
}
export const milieu = (s: string, l: number, h: number, taille = 2.2): TexteLibre => ({
  x: l / 2,
  y: (h - 4) / 2 + taille * 0.35,
  t: s,
  taille,
  ancre: 'middle',
});
/** Nom écrit dans un bloc : sur plusieurs lignes, plus petit s'il le faut, jamais plus large que lui. */
export function titreDans(s: string, l: number, h: number): TexteLibre[] {
  const large = (x: string, taille: number) => x.length * taille * 0.56;
  for (let taille = 2.2; ; taille -= 0.1) {
    const lignes: string[] = [];
    for (const mot of s.split(/\s+/).filter(Boolean)) {
      const suite = `${lignes.at(-1) ?? ''} ${mot}`.trim();
      if (lignes.length && large(suite, taille) <= l - 1) lignes[lignes.length - 1] = suite;
      else lignes.push(mot);
    }
    const haut = lignes.length * taille * 1.25;
    if (taille > 1.2 && (haut > h - 5 || lignes.some((x) => large(x, taille) > l - 1))) continue;
    return lignes.map((x, i) => ({
      x: l / 2,
      y: (h - 4 - haut) / 2 + taille * (1.25 * i + 0.97),
      t: x,
      taille: Math.round(taille * 10) / 10,
      ancre: 'middle',
    }));
  }
}
/** Convertisseur : une diagonale, ce qui entre en haut à gauche, ce qui sort en bas à droite. */
export const diagonale = (l: number, h: number) => ligne(0, h - 4, l, 0);

const ENTREE: ChampLibre = {
  cle: 'entree',
  nom: 'Alimentation',
  genre: 'choix',
  choix: [
    { valeur: 'tri', nom: 'Triphasée (L1 L2 L3)' },
    { valeur: 'mono', nom: 'Monophasée (L N)' },
  ],
};
const COMMANDE: ChampLibre = { cle: 'commandes', nom: 'Bornes de commande (séparées par un espace)', genre: 'texte' };
const entrees = (p: Record<string, unknown>) => (p.entree === 'mono' ? ['L', 'N', 'PE'] : ['L1', 'L2', 'L3', 'PE']);

/** Bornes numérotées à la suite d'après la première : I0.0, I0.1… */
function suite(premiere: string, n: number): string[] {
  const m = /^(.*?)(\d+)$/.exec(premiere);
  return Array.from({ length: n }, (_, i) => (m ? `${m[1]}${Number(m[2]) + i}` : `${premiere}${i}`));
}
export const COMBIEN: ChampLibre = {
  cle: 'nombre',
  nom: 'Nombre',
  genre: 'choix',
  choix: [2, 4, 6, 8, 10, 12, 14, 16].map((v) => ({ valeur: v, nom: String(v) })),
};

export const ELECTRONIQUE: readonly SymboleLibre[] = [
  {
    // [t350, t356] : convertisseur de fréquence, une onde de chaque côté de la diagonale.
    type: 'variateur',
    nom: 'Variateur de fréquence',
    groupe: 'Électronique et automates',
    mots: 'convertisseur moteur vitesse vfd',
    lettre: 'U',
    defauts: { entree: 'tri', commandes: '' },
    champs: [CARACTERISTIQUES, ENTREE, COMMANDE],
    dessiner: (p) => {
      const d = bloc(
        entrees(p),
        ['U', 'V', 'W', 'PE'],
        mots(p.commandes),
        (l, h) => ({
          svg: diagonale(l, h) + onde(l * 0.24, (h - 4) * 0.3) + onde(l * 0.76, (h - 4) * 0.78),
          textes: [
            { x: l * 0.24 + 1.8, y: (h - 4) * 0.3 + 0.7, t: 'f1', taille: 2 },
            { x: l * 0.76 + 1.8, y: (h - 4) * 0.78 + 0.7, t: 'f2', taille: 2 },
          ],
        }),
        8,
      );
      // La terre passe de l'entrée à la sortie.
      const pe = entrees(p).length;
      return { ...d, passages: [{ a: pe - 1, b: pe + 3, genre: 'ferme' }] };
    },
  },
  {
    // Deux thyristors tête-bêche dans un rectangle (Eaton, manuel de câblage 2013, p. 2-18), bornes comprises.
    type: 'demarreur',
    nom: 'Démarreur progressif',
    groupe: 'Électronique et automates',
    mots: 'softstart moteur ralentisseur',
    lettre: 'U',
    defauts: { commandes: '' },
    champs: [CARACTERISTIQUES, COMMANDE],
    dessiner: (p) =>
      bloc(
        ['1/L1', '3/L2', '5/L3'],
        ['2/T1', '4/T2', '6/T3'],
        mots(p.commandes),
        (l, h) => {
          const [x, y] = [l / 2, (h - 4) / 2];
          // Un thyristor, sa gâchette vers le dehors : `sens` 1 pour le courant qui descend, -1 pour celui qui remonte.
          const thyristor = (dx: number, sens: 1 | -1) =>
            trace(`M${nb(x + dx - 1.1)} ${nb(y - 1.1 * sens)}H${nb(x + dx + 1.1)}L${nb(x + dx)} ${nb(y + 1.1 * sens)}Z`, '#fff') +
            ligne(x + dx - 1.1, y + 1.1 * sens, x + dx + 1.1, y + 1.1 * sens) +
            ligne(x + dx * 1.22, y, x + dx * 1.75, y);
          return {
            svg:
              ligne(x, 1, x, 2.8) +
              ligne(x, h - 6.8, x, h - 5) +
              rect(x - 2.4, 2.8, 4.8, h - 9.6) +
              thyristor(-2.4, -1) +
              thyristor(2.4, 1) +
              cercle(x, 2.8, 0.3, '#000') +
              cercle(x, h - 6.8, 0.3, '#000'),
            textes: [],
          };
        },
        6,
      ),
  },
  {
    // [t347, t348] : alternatif au-dessus, continu en dessous.
    type: 'alimentation',
    nom: 'Alimentation à courant continu',
    groupe: 'Électronique et automates',
    mots: '24v dc redresseur bloc secteur',
    lettre: 'T',
    defauts: { entree: 'mono', terre: true },
    champs: [CARACTERISTIQUES, ENTREE, TERRE],
    dessiner: (p) =>
      // Classe II : beaucoup d'alimentations de tableau n'ont pas de borne de terre.
      bloc(p.terre === false ? entrees(p).slice(0, -1) : entrees(p), ['+', '-'], [], (l, h) => ({
        svg: diagonale(l, h) + onde(l * 0.24, (h - 4) * 0.32) + continu(l * 0.74, (h - 4) * 0.72),
        textes: [],
      })),
  },
  {
    // [t338] : deux enroulements.
    type: 'transformateur',
    nom: 'Transformateur monophasé',
    groupe: 'Électronique et automates',
    mots: '230 24v sonnerie séparation tbts',
    lettre: 'T',
    defauts: { primaire: '', secondaire: '' },
    champs: [
      CARACTERISTIQUES,
      { cle: 'primaire', nom: 'Primaire', genre: 'texte', suggestions: ['230 V', '400 V'] },
      { cle: 'secondaire', nom: 'Secondaire', genre: 'texte', suggestions: ['24 V', '12 V', '8 V', '230 V'] },
    ],
    dessiner: (p) => {
      const bobinage = (y: number, sens: 0 | 1) => [0, 1, 2].map((i) => arc(0.25 + i * 1.5, y, 0.75, 1.75 + i * 1.5, y, sens)).join('');
      return {
        svg:
          trace('M0 0V3.4H0.25M5 0V3.4H4.75') +
          bobinage(3.4, 0) +
          ligne(0, 5, 5, 5) +
          bobinage(6.6, 1) +
          trace('M0 10V6.6H0.25M5 10V6.6H4.75'),
        textes: [
          { x: 5.8, y: 3.6, t: String(p.primaire ?? ''), taille: 1.7 },
          { x: 5.8, y: 7.8, t: String(p.secondaire ?? ''), taille: 1.7 },
        ].filter((x) => x.t),
        bornes: [
          { x: 0, y: 0, nom: '1', cote: 'haut' },
          { x: 2, y: 0, nom: '2', cote: 'haut' },
          { x: 0, y: HAUT_POLE, nom: '3', cote: 'bas' },
          { x: 2, y: HAUT_POLE, nom: '4', cote: 'bas' },
        ],
        passages: [],
        boite: { x: -0.8, y: 0, l: 6.6, h: H },
      };
    },
  },
  {
    type: 'automate-entrees',
    nom: 'Automate : entrées',
    groupe: 'Électronique et automates',
    mots: 'plc api input digital',
    lettre: 'A',
    defauts: { nombre: 8, premiere: 'I0.0', alimentation: '1M' },
    champs: [
      CARACTERISTIQUES,
      COMBIEN,
      { cle: 'premiere', nom: 'Première borne', genre: 'texte', suggestions: ['I0.0', 'I1', 'E0.0'] },
      { cle: 'alimentation', nom: 'Autres bornes, en bas (séparées par un espace)', genre: 'texte' },
    ],
    dessiner: (p) =>
      bloc(suite(String(p.premiere ?? ''), nombre(p.nombre, 8)), mots(p.alimentation), [], (l, h) => ({
        svg: '',
        textes: [milieu(t('Entrées'), l, h)],
      })),
  },
  {
    type: 'automate-sorties',
    nom: 'Automate : sorties',
    groupe: 'Électronique et automates',
    mots: 'plc api output digital',
    lettre: 'A',
    defauts: { nombre: 8, premiere: 'Q0.0', alimentation: '1L' },
    champs: [
      CARACTERISTIQUES,
      COMBIEN,
      { cle: 'premiere', nom: 'Première borne', genre: 'texte', suggestions: ['Q0.0', 'Q1', 'A0.0'] },
      {
        cle: 'alimentation',
        nom: 'Autres bornes, en haut (séparées par un espace)',
        genre: 'texte',
        suggestions: ['1L', '1L 2L', '3L+ 3M'],
      },
    ],
    dessiner: (p) =>
      bloc(mots(p.alimentation), suite(String(p.premiere ?? ''), nombre(p.nombre, 8)), [], (l, h) => ({
        svg: '',
        textes: [milieu(t('Sorties'), l, h)],
      })),
  },
  {
    type: 'bloc',
    nom: 'Bloc à bornes libres',
    groupe: 'Électronique et automates',
    mots: 'rectangle module appareil quelconque relais de sécurité régulateur domotique',
    lettre: 'A',
    defauts: { titre: '', signe: '', haut: '1 2 3', bas: '4 5 6', droite: '' },
    champs: [
      { cle: 'titre', nom: 'Nom écrit dans le bloc', genre: 'texte' },
      SIGNE_BLOC,
      { cle: 'haut', nom: 'Bornes du haut (séparées par un espace)', genre: 'texte' },
      { cle: 'bas', nom: 'Bornes du bas (séparées par un espace)', genre: 'texte' },
      { cle: 'droite', nom: 'Bornes de droite (séparées par un espace)', genre: 'texte' },
      CARACTERISTIQUES,
    ],
    dessiner: (p) => bloc(mots(p.haut), mots(p.bas), mots(p.droite), (l, h) => dedansDuBloc(p.signe, p.titre, l, h)),
  },
];

export const MESURES: readonly SymboleLibre[] = [
  {
    // [t528, t541, t550]
    type: 'mesure',
    nom: 'Appareil de mesure',
    groupe: 'Mesure',
    mots: 'ampèremètre voltmètre wattmètre fréquencemètre',
    lettre: 'P',
    defauts: { grandeur: 'A', bornes: '1-2' },
    champs: [
      CARACTERISTIQUES,
      {
        cle: 'grandeur',
        nom: 'Grandeur',
        genre: 'choix',
        choix: [
          { valeur: 'A', nom: 'Courant (A)' },
          { valeur: 'V', nom: 'Tension (V)' },
          { valeur: 'Hz', nom: 'Fréquence (Hz)' },
        ],
      },
      { cle: 'bornes', nom: 'Numéros des bornes', genre: 'texte' },
    ],
    dessiner: (p) => ({
      svg: ligne(0, 0, 0, 2.2) + cercle(0, 5, 2.8) + ligne(0, 7.8, 0, H),
      textes: [{ x: 0, y: 5.9, t: String(p.grandeur), taille: 2.4, ancre: 'middle' }],
      bornes: deuxBornes(...deuxNoms(p.bornes)),
      // Un ampèremètre laisse passer le conducteur, un voltmètre est entre deux.
      passages: p.grandeur === 'A' ? [{ a: 0, b: 1, genre: 'ferme' }] : [],
      boite: { x: -2.8, y: 0, l: 5.6, h: H },
    }),
  },
  {
    // [t538]
    type: 'compteur-heures',
    nom: 'Compteur horaire',
    groupe: 'Mesure',
    mots: 'heures de marche',
    lettre: 'P',
    defauts: { bornes: '1-2' },
    champs: [CARACTERISTIQUES, { cle: 'bornes', nom: 'Numéros des bornes', genre: 'texte' }],
    dessiner: (p) => ({
      svg: ligne(0, 0, 0, 2) + rect(-3, 2, 6, 6) + ligne(-3, 4, 3, 4) + ligne(0, 8, 0, H),
      textes: [{ x: 0, y: 6.8, t: 'h', taille: 2.2, ancre: 'middle' }],
      bornes: deuxBornes(...deuxNoms(p.bornes)),
      passages: [],
      boite: { x: -3, y: 0, l: 6, h: H },
    }),
  },
  {
    // [t374] : le conducteur passe tout droit, le secondaire est à droite.
    type: 'transformateur-courant',
    nom: 'Transformateur de courant',
    groupe: 'Mesure',
    mots: 'tc ti comptage tore',
    lettre: 'T',
    defauts: {},
    champs: [CARACTERISTIQUES],
    dessiner: () => ({
      svg: ligne(0, 0, 0, H) + arc(0, 2.5, 1.25, 0, 5, 1) + arc(0, 5, 1.25, 0, 7.5, 1) + ligne(0, 2.5, 5, 2.5) + ligne(0, 7.5, 5, 7.5),
      textes: [],
      bornes: [...deuxBornes('P1', 'P2'), { x: 2, y: 1, nom: 'S1', cote: 'droite' }, { x: 2, y: 3, nom: 'S2', cote: 'droite' }],
      passages: [{ a: 0, b: 1, genre: 'ferme' }],
      boite: { x: -0.8, y: 0, l: 5.8, h: H },
    }),
  },
];

/** Réseau d'un appareil de tête : ses conducteurs, dans l'ordre. */
export const RESEAU: ChampLibre = {
  cle: 'entree',
  nom: 'Réseau',
  genre: 'choix',
  choix: [
    { valeur: 'tri', nom: 'Triphasé avec neutre (L1 L2 L3 N)' },
    { valeur: 'tri-3', nom: 'Triphasé sans neutre (L1 L2 L3)' },
    { valeur: 'mono', nom: 'Monophasé (L N)' },
  ],
};
export const reseauDeTete = (p: Record<string, unknown>) =>
  p.entree === 'mono' ? ['L', 'N'] : p.entree === 'tri-3' ? ['L1', 'L2', 'L3'] : ['L1', 'L2', 'L3', 'N'];
export const connu = (nom: string): ConducteurLibre | undefined =>
  (({ L: 'L1', L1: 'L1', L2: 'L2', L3: 'L3', N: 'N', PE: 'PE', '2U': 'L1', '2V': 'L2', '2W': 'L3' }) as Record<string, ConducteurLibre>)[
    nom
  ];

/** Les deux enroulements d'un transformateur triphasé, en (c, y) : deux cercles qui se coupent [transfo_tri de l'étude]. */
const enroulements = (c: number, y: number, r: number, couplage: unknown) => {
  const etoile = (cy: number) => ligne(c, cy, c, cy + 1.3) + ligne(c, cy, c - 1.1, cy - 0.7) + ligne(c, cy, c + 1.1, cy - 0.7);
  const triangle = (cy: number) => trace(`M${nb(c)} ${nb(cy - 1.1)}L${nb(c + 1.1)} ${nb(cy + 0.8)}H${nb(c - 1.1)}Z`);
  const [haut, bas] = [y - r * 0.68, y + r * 0.68];
  const [un, deux] = String(couplage ?? '').split('-');
  return (
    cercle(c, haut, r, 'none') +
    cercle(c, bas, r, 'none') +
    (un === 'D' ? triangle(haut - 0.6) : un === 'Y' ? etoile(haut - 0.6) : '') +
    (deux === 'Y' ? etoile(bas + 0.6) : '')
  );
};
const COUPLAGE: ChampLibre = {
  cle: 'couplage',
  nom: 'Couplage',
  genre: 'choix',
  choix: [
    { valeur: '', nom: 'Pas précisé' },
    { valeur: 'D-Y', nom: 'Triangle, étoile (Dy)' },
    { valeur: 'Y-Y', nom: 'Étoile, étoile (Yy)' },
  ],
};
// liste-a-traduire
const PRISES = ['boucle sous la cabine', 'boucle du bâtiment', 'électrode profonde, à 15 m au moins'];
/**
 * En TN comme en TT, un point du réseau est relié directement à la terre (RGIE 2.2.1.2, point b). Une seule prise de terre si le
 * réseau haute tension est en terre globale, deux à 15 m sinon (Synergrid C2/112, chapitre 14 et annexe 8) : dessiné si on le choisit.
 */
const TERRES: ChampLibre = {
  cle: 'terres',
  nom: 'Terres de la cabine',
  genre: 'choix',
  choix: [
    { valeur: '', nom: 'Pas dessinées' },
    { valeur: 'commune', nom: 'Une seule terre pour la haute et la basse tension' },
    { valeur: 'separees', nom: 'Deux terres séparées' },
  ],
};
const TERRE_BT: ChampLibre = {
  cle: 'terreBT',
  nom: 'Prise de terre du neutre',
  genre: 'texte',
  suggestions: PRISES,
  si: (p) => p.terres === 'commune' || p.terres === 'separees',
};
const TERRE_HT: ChampLibre = {
  cle: 'terreHT',
  nom: 'Prise de terre haute tension',
  genre: 'texte',
  suggestions: PRISES,
  si: (p) => p.terres === 'separees',
};
const AVEC_NEUTRE: ChampLibre = { cle: 'neutre', nom: 'Borne de neutre', genre: 'oui-non' };
const sortiesCabine = (p: Record<string, unknown>) => [
  'L1',
  'L2',
  'L3',
  ...(p.neutre === true ? ['N'] : []),
  ...(p.terre === true ? ['PE'] : []),
];
const sortiesTransfo = (p: Record<string, unknown>) => ['2U', '2V', '2W', ...(p.neutre === true ? ['N'] : [])];
/** Pattes d'un cercle vers ses bornes, comme celles d'un moteur. */
export const pattes = (xs: readonly number[], c: number, cy: number, r: number, bout: number, coin: number) =>
  xs
    .map((x) => {
      const dx = Math.max(-r * 0.86, Math.min(r * 0.86, x - c));
      const y = cy + Math.sign(bout - cy) * Math.sqrt(r * r - dx * dx);
      return trace(`M${nb(x)} ${nb(bout)}V${nb(coin)}L${nb(c + dx)} ${nb(y)}`);
    })
    .join('');

/** Hauteur (mm) où le neutre du transformateur part vers la terre, sous les cercles et au-dessus de toute coupure. */
const VERS_TERRE = 17.5;
/** Hauteur (mm) du fil de terre des masses haute tension et de la cuve du transformateur. */
const MASSES_HT = 7.5;
/** Les deux paires de traits du sectionneur de terre (RGIE, tableau 2.23, B ; demandé au 5.4.3.5), et la prise de terre au bout. */
const versLaTerre = (de: number, y: number, a: number): string => {
  const paire = (x: number) => ligne(x, y - 1.1, x, y + 1.1) + ligne(x + 0.5, y - 1.1, x + 0.5, y + 1.1);
  const bout = a + 8.5;
  return (
    ligne(de, y, a + 1.6, y) +
    paire(a + 1.6) +
    ligne(a + 2.1, y, a + 6.4, y) +
    paire(a + 6.4) +
    trace(`M${nb(a + 6.9)} ${nb(y)}H${nb(bout)}V${nb(y + 1.6)}`) +
    PRISE.map((d, i) => ligne(bout - d, y + 1.6 + i * 0.8, bout + d, y + 1.6 + i * 0.8)).join('')
  );
};
/** Demi-longueurs des trois traits d'une prise de terre. */
const PRISE = [2, 1.3, 0.6];

/** Les terres de la cabine, à droite du transformateur : de quel fil part celle du neutre, et jusqu'où va le dernier fil (mm). */
function terresCabine(
  p: Record<string, unknown>,
  depuis: number,
  fin: number,
  c: number,
): { svg: string; textes: TexteLibre[]; l: number } {
  const seule = p.terres === 'commune';
  const a = seule ? fin + 3 : fin;
  const x = a + 11.5;
  const ecrit = (cle: string) => String(p[cle] ?? '').trim();
  const mots = (y: number, nom: string, quoi: string): TexteLibre[] => [
    { x, y: y + 1.9, t: nom, taille: 1.8, gras: true },
    ...(quoi ? [{ x, y: y + 4.1, t: quoi, taille: 1.8 }] : []),
  ];
  const textes = [
    { x: c + 4.5, y: MASSES_HT - 1.9, t: t('Masses HT, cuve'), taille: 1.8 },
    ...(seule ? [] : mots(MASSES_HT, t('Terre HT'), ecrit('terreHT'))),
    ...mots(VERS_TERRE, seule ? t('Terre HT et BT') : t('Terre BT'), ecrit('terreBT')),
  ];
  return {
    svg:
      versLaTerre(depuis, VERS_TERRE, a) +
      (seule
        ? trace(`M${nb(c + 4.5)} ${nb(MASSES_HT)}H${nb(a)}V${nb(VERS_TERRE)}`) + cercle(a, VERS_TERRE, 0.5, '#000')
        : versLaTerre(c + 4.5, MASSES_HT, a)),
    textes,
    l: Math.max(...textes.map((k) => k.x + k.t.length * (k.taille ?? 1.8) * 0.6)) + 1,
  };
}

export const ALIMENTATIONS: readonly SymboleLibre[] = [
  {
    type: 'potentiel',
    nom: 'Arrivée d’un seul fil (L1, L2, L3, N, terre…)',
    groupe: 'Alimentation',
    mots: 'phase neutre pe potentiel barre',
    lettre: '',
    defauts: { nom: 'L1' },
    champs: [{ cle: 'nom', nom: 'Conducteur', genre: 'choix', choix: CONDUCTEURS }],
    conducteur: (p) => String(p.nom),
    dessiner: (p) => ({
      // Un triangle pointe vers le fil : il vient d'ailleurs.
      svg: ligne(0, 0, -0.2, 0) + trace('M-2.5 -0.9V0.9L-0.2 0Z'),
      textes: [{ x: -3.2, y: 0.8, t: String(p.nom), taille: 2.3, gras: true, ancre: 'end' }],
      bornes: [{ x: 0, y: 0, nom: '', cote: 'droite' }],
      passages: [],
      boite: { x: -7, y: -1.6, l: 7, h: 3.2 },
    }),
  },
  {
    // [t533, t534]
    type: 'compteur-energie',
    nom: 'Compteur d’énergie (kWh)',
    groupe: 'Alimentation',
    mots: 'kwh comptage sous-compteur électrique arrivée',
    lettre: 'P',
    defauts: { entree: 'tri' },
    champs: [CARACTERISTIQUES, ...CABLES, RESEAU],
    supposes: (p) => reseauDeTete(p).map(connu),
    dessiner: (p) => {
      const noms = reseauDeTete(p);
      const d = bloc(noms, noms, [], (l, h) => ({ svg: ligne(0, 3, l, 3), textes: [{ ...milieu('kWh', l, h), y: (h - 4) / 2 + 2.2 }] }));
      return { ...d, passages: noms.map((_, i) => ({ a: i, b: noms.length + i, genre: 'ferme' })) };
    },
  },
  {
    // Un cadre en traits mixtes (enveloppe), et dedans le transformateur ; la basse tension sort en bas.
    type: 'cabine-ht',
    nom: 'Cabine haute tension',
    groupe: 'Alimentation',
    mots: 'ht mt moyenne tension transformateur poste arrivée réseau 15 kv',
    lettre: 'T',
    defauts: { neutre: true, terre: false, couplage: '' },
    champs: [CARACTERISTIQUES, ...CABLES, COUPLAGE, AVEC_NEUTRE, TERRE, TERRES, TERRE_BT, TERRE_HT],
    connus: (p) => sortiesCabine(p).map(connu),
    dessiner: (p) => {
      const noms = sortiesCabine(p);
      const xs = noms.map((_, i) => i * 5);
      const c = xs.at(-1)! / 2;
      // Le neutre à la terre : le fil de terre part de ce point-là, plus du transformateur.
      const relie = p.terres === 'commune' || p.terres === 'separees';
      const pe = noms.indexOf('PE');
      const n = noms.indexOf('N');
      const depuis = n >= 0 ? xs[n]! : pe >= 0 ? xs[pe]! : xs.at(-1)! + 5;
      const fin = Math.max(depuis, xs.at(-1)!);
      const terres = relie ? terresCabine(p, depuis, fin, c) : undefined;
      const l = terres ? terres.l + 4 : xs.at(-1)! + 8;
      const dePoint = relie && n >= 0 && pe >= 0;
      const jambes = dePoint ? xs.filter((_, i) => i !== pe) : xs;
      return {
        svg:
          // Avec son tableau basse tension, le cadre de la cabine les entoure tous les deux (coffrets.ts).
          (p.sansCadre === true
            ? ''
            : `<rect x="-4" y="0" width="${nb(l)}" height="22" fill="none" stroke="#000" stroke-width="0.35" stroke-dasharray="3 0.8 0.6 0.8"/>`) +
          ligne(c, 3.6, c, 5) +
          enroulements(c, 10, 3, p.couplage) +
          pattes(jambes, c, 12.04, 3, 25, relie ? VERS_TERRE : 19) +
          (terres
            ? terres.svg +
              (n < 0 && pe < 0 ? pattes([depuis], c, 12.04, 3, VERS_TERRE, VERS_TERRE) : cercle(depuis, VERS_TERRE, 0.5, '#000')) +
              (dePoint ? cercle(xs[pe]!, VERS_TERRE, 0.5, '#000') + ligne(xs[pe]!, VERS_TERRE, xs[pe]!, 25) : '')
            : ''),
        textes: [{ x: c, y: 3, t: t('HT'), taille: 2.2, gras: true, ancre: 'middle' }, ...(terres?.textes ?? [])],
        bornes: noms.map((nom, i) => ({ x: i * 2, y: 10, nom, cote: 'bas' })),
        passages: [],
        boite: { x: -4, y: 0, l, h: 25 },
      };
    },
  },
  {
    // [transfo_tri, transformateur_triphase_neutre de l'étude]
    type: 'transformateur-tri',
    nom: 'Transformateur triphasé',
    groupe: 'Alimentation',
    mots: 'ht bt haute tension cabine séparation',
    lettre: 'T',
    defauts: { neutre: true, couplage: '' },
    champs: [CARACTERISTIQUES, ...CABLES, COUPLAGE, AVEC_NEUTRE],
    connus: (p) => [undefined, undefined, undefined, ...sortiesTransfo(p).map(connu)],
    dessiner: (p) => {
      const bas = sortiesTransfo(p);
      return {
        svg:
          pattes([0, 5, 10], 5, 7.96, 3, 0, 2.5) +
          enroulements(5, 10, 3, p.couplage) +
          pattes(
            bas.map((_, i) => i * 5),
            5,
            12.04,
            3,
            20,
            17.5,
          ),
        textes: [],
        bornes: [
          ...['1U', '1V', '1W'].map((nom, i): BorneLibre => ({ x: i * 2, y: 0, nom, cote: 'haut' })),
          ...bas.map((nom, i): BorneLibre => ({ x: i * 2, y: 8, nom, cote: 'bas' })),
        ],
        passages: [],
        boite: { x: -0.8, y: 0, l: bas.length * 5 - 3.4 + (bas.length < 4 ? 1 : 0), h: 20 },
      };
    },
  },
  {
    type: 'tableau',
    nom: 'Tableau divisionnaire (TD)',
    groupe: 'Alimentation',
    mots: 'td coffret sous-tableau armoire distribution',
    lettre: 'TD',
    defauts: { entree: 'tri', terre: true, titre: '', departs: false },
    champs: [
      { cle: 'titre', nom: 'Nom écrit dans le tableau', genre: 'texte' },
      CARACTERISTIQUES,
      RESEAU,
      TERRE,
      { cle: 'departs', nom: 'Départs dessinés en dessous', genre: 'oui-non' },
      { cle: 'horsCabine', nom: 'Hors de la cabine', genre: 'oui-non' },
    ],
    supposes: (p) => [...reseauDeTete(p), ...(p.terre === true ? ['PE'] : [])].map(connu),
    dessiner: (p) => {
      const bornes = [...reseauDeTete(p), ...(p.terre === true ? ['PE'] : [])];
      // Dans son coffret dessiné (coffrets.ts), ses fils entrent tout droit : plus de boîte.
      if (p.sansCadre === true) {
        return { ...bloc(bornes, bornes, [], () => ({ svg: '', textes: [] })), svg: '' };
      }
      const d = bloc(bornes, p.departs === true ? bornes : [], [], (l, h) => ({
        svg: '',
        textes: titreDans(String(p.titre || t('TD')), l, h),
      }));
      return p.departs === true ? { ...d, passages: bornes.map((_, i) => ({ a: i, b: bornes.length + i, genre: 'ferme' as const })) } : d;
    },
  },
  {
    // Le même tableau, dessiné une deuxième fois sur sa propre feuille : ses départs.
    type: 'tableau-depart',
    nom: 'Départs d’un tableau',
    groupe: 'Alimentation',
    cache: true,
    lettre: '',
    defauts: { entree: 'tri', terre: true, titre: '' },
    champs: [],
    connus: (p) => [...reseauDeTete(p), ...(p.terre === true ? ['PE'] : [])].map(connu),
    dessiner: (p) =>
      bloc([], [...reseauDeTete(p), ...(p.terre === true ? ['PE'] : [])], [], (l, h) => ({
        svg: '',
        textes: titreDans(String(p.titre || t('TD')), l, h),
      })),
  },
  {
    // [t1, t2] : le fil continue ailleurs, là où il y a le même nom.
    type: 'renvoi',
    nom: 'Renvoi (même nom, même fil)',
    groupe: 'Alimentation',
    mots: 'flèche suite autre feuille potentiel',
    lettre: '',
    defauts: { nom: '' },
    champs: [{ cle: 'nom', nom: 'Nom du fil', genre: 'texte' }],
    conducteur: (p) => String(p.nom ?? '').trim(),
    dessiner: (p) => ({
      svg: ligne(0, 0, 2.4, 0) + trace('M2.4 -1V1L4.9 0Z'),
      textes: [{ x: 6, y: 0.8, t: String(p.nom ?? ''), taille: 2.3, gras: true }],
      bornes: [{ x: 0, y: 0, nom: '', cote: 'gauche' }],
      passages: [],
      boite: { x: 0, y: -1.6, l: 5.6, h: 3.2 },
    }),
  },
  {
    type: 'terre',
    nom: 'Terre',
    groupe: 'Alimentation',
    mots: 'pe prise de terre masse',
    lettre: '',
    defauts: {},
    champs: [
      { cle: 'sectionneur', nom: 'Avec son sectionneur de terre', genre: 'oui-non' },
      { cle: 'prise', nom: 'Prise de terre', genre: 'texte', suggestions: PRISES },
    ],
    conducteur: () => 'PE',
    dessiner: (p) => {
      const bas = p.sectionneur === true ? 9.5 : 2.6;
      const prise = String(p.prise ?? '').trim();
      const paire = (y: number) => ligne(-1.1, y, 1.1, y) + ligne(-1.1, y + 0.5, 1.1, y + 0.5);
      return {
        svg:
          (p.sectionneur === true
            ? ligne(0, 0, 0, 1.6) + paire(1.6) + ligne(0, 2.1, 0, 6.4) + paire(6.4) + ligne(0, 6.9, 0, bas)
            : ligne(0, 0, 0, bas)) + PRISE.map((d, i) => ligne(-d, bas + i * 0.8, d, bas + i * 0.8)).join(''),
        textes: prise ? [{ x: 3, y: bas + 1.4, t: prise, taille: 1.8 }] : [],
        bornes: [{ x: 0, y: 0, nom: '', cote: 'haut' }],
        passages: [],
        boite: { x: -2, y: 0, l: prise ? 5.5 + prise.length * 1.08 : 4, h: bas + 2 },
      };
    },
  },
];

export const BORNES: readonly SymboleLibre[] = [
  {
    type: 'borne',
    nom: 'Borne de bornier',
    groupe: 'Bornes',
    mots: 'x1 bornier klemme',
    lettre: 'X',
    defauts: { bornier: 'X1', numero: '', terre: false },
    champs: [
      { cle: 'bornier', nom: 'Bornier', genre: 'texte', suggestions: ['X1', 'X2', 'X3'] },
      { cle: 'numero', nom: 'Numéro', genre: 'texte' },
      { cle: 'terre', nom: 'Borne de terre', genre: 'oui-non' },
    ],
    connus: (p) => (p.terre === true ? ['PE', 'PE'] : []),
    dessiner: (p) => ({
      svg:
        ligne(0, 0, 0, 1.6) +
        cercle(0, 2.5, 0.9) +
        ligne(0, 3.4, 0, 5) +
        // [t48] : le signe de terre, à gauche.
        (p.terre === true ? trace('M-0.9 2.5H-2M-2 1.4V3.6M-2.5 1.8V3.2M-3 2.2V2.8') : ''),
      textes: [{ x: 1.4, y: 3.1, t: String(p.numero ?? ''), taille: 2, gras: true }],
      bornes: [
        { x: 0, y: 0, nom: '', cote: 'haut' },
        { x: 0, y: 2, nom: '', cote: 'bas' },
      ],
      passages: [{ a: 0, b: 1, genre: 'ferme' }],
      boite: { x: p.terre === true ? -3.3 : -1.6, y: 0, l: p.terre === true ? 4.9 : 3.2, h: 5 },
    }),
  },
];
