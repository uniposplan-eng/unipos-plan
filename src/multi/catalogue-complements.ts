// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Multifilaire libre, suite des symboles (« faut que tu mettes tous les symboles », 23/12/2026) : interrupteurs,
// capteurs, sources, composants, appareils. Mêmes numéros de planches entre crochets. Ce qui n'a pas de symbole sûr est
// un rectangle avec son nom écrit dedans, jamais un signe inventé.

import type { ConducteurLibre } from '../modele/types';
import { dedansDuBloc } from './signes';
import { bobine, capteur, CRAN, liaisonCran, PROXIMITE, TOURNANT } from './catalogue-appareils';
import {
  appareil,
  CABLES,
  CARACTERISTIQUES,
  cercle,
  contact,
  deuxNoms,
  ECART,
  H,
  liaison,
  ligne,
  MILIEU,
  nb,
  NEUTRE,
  nombre,
  nPoles,
  pole,
  poles,
  puissance,
  rect,
  trace,
  type BorneLibre,
  type ChampLibre,
  type DessinLibre,
  type Proprietes,
  type SymboleLibre,
} from './catalogue-base';
import {
  arc,
  bloc,
  COMBIEN,
  connu,
  continu,
  deuxBornes,
  DU_RECEPTEUR,
  diagonale,
  LAMPE,
  milieu,
  mots,
  moteur,
  onde,
  pattes,
  recepteur,
  RESEAU,
  reseauDeTete,
  SIGNE,
  TERRE,
} from './catalogue-recepteurs';
import { ENTRE_POLES, HAUT_POLE } from './grille';

const DEUX_NUMEROS: ChampLibre = { cle: 'bornes', nom: 'Numéros des bornes', genre: 'texte' };
const fleche = (x1: number, y1: number, x2: number, y2: number, tete = 1.1) => {
  const a = Math.atan2(y2 - y1, x2 - x1);
  const coin = (d: number) => `${nb(x2 - tete * Math.cos(a + d))} ${nb(y2 - tete * Math.sin(a + d))}`;
  return ligne(x1, y1, x2, y2, 0.25) + trace(`M${coin(0.4)}L${nb(x2)} ${nb(y2)}L${coin(-0.4)}Z`, '#000');
};

/** Le petit contact dans la cellule photoélectrique. */
export const LAME_OPTIQUE = { ouverte: ligne(1.7, 3.7, 3.3, 2.8), fermee: ligne(1.7, 3.7, 3.5, 3.7) };

// ----- Alimentation et production -----

const deSource = (p: Proprietes): string[] =>
  p.entree === 'continu' ? ['+', '-'] : [...reseauDeTete(p), ...(p.terre === true ? ['PE'] : [])];
const conducteurs = (noms: readonly string[]) =>
  noms.map((nom): ConducteurLibre | undefined => (nom === '+' || nom === '-' ? nom : connu(nom)));
const enBas = (noms: readonly string[], y: number): BorneLibre[] => noms.map((nom, i) => ({ x: i * 2, y, nom, cote: 'bas' }));

export const SOURCES: readonly SymboleLibre[] = [
  {
    // [t10 à t16] : un fil par conducteur, son nom au-dessus.
    type: 'arrivee',
    nom: 'Arrivée du réseau',
    groupe: 'Alimentation',
    mots: 'phase neutre pe alimentation secteur mono tri',
    lettre: '',
    defauts: { entree: 'tri', terre: true },
    champs: [CARACTERISTIQUES, ...CABLES, RESEAU, TERRE],
    connus: (p) => conducteurs(deSource(p)),
    dessiner: (p) => {
      const noms = deSource(p);
      const l = (noms.length - 1) * 5;
      return {
        svg: noms.map((_, i) => cercle(i * 5, 3.2, 0.7) + ligne(i * 5, 3.9, i * 5, 7.5)).join(''),
        textes: noms.map((nom, i) => ({ x: i * 5, y: 1.8, t: nom, taille: 2, gras: true, ancre: 'middle' as const })),
        bornes: enBas(
          noms.map(() => ''),
          3,
        ),
        passages: [],
        boite: { x: -1.8, y: 0, l: l + 3.6, h: 7.5 },
      };
    },
  },
  {
    // [t613, t614]
    type: 'generateur',
    nom: 'Générateur, groupe électrogène',
    groupe: 'Alimentation',
    mots: 'alternateur dynamo éolienne secours g',
    lettre: 'G',
    defauts: { entree: 'tri', terre: false },
    champs: [
      CARACTERISTIQUES,
      ...CABLES,
      { ...RESEAU, choix: [...RESEAU.choix!, { valeur: 'continu', nom: 'Courant continu (+ -)' }] },
      TERRE,
    ],
    connus: (p) => conducteurs(deSource(p)),
    dessiner: (p) => {
      const noms = deSource(p);
      const actifs = noms.filter((nom) => nom !== 'PE').map((_, i) => i * 5);
      const c = actifs.at(-1)! / 2;
      const terre = noms.includes('PE') ? (noms.length - 1) * 5 : 0;
      const sorte = p.entree === 'mono' ? '1 ~' : '3 ~';
      const droite = Math.max(c + 5, terre, actifs.at(-1)! + 0.8);
      return {
        svg:
          pattes(actifs, c, 5, 5, 15, 12) +
          (terre ? trace(`M${terre} 15V5H${nb(c + 5)}`) : '') +
          cercle(c, 5, 5) +
          (p.entree === 'continu' ? continu(c, 7.4) : ''),
        textes: [
          { x: c, y: 5.4, t: 'G', taille: 3.4, gras: true, ancre: 'middle' },
          ...(p.entree === 'continu' ? [] : [{ x: c, y: 8.4, t: sorte, taille: 2.2, ancre: 'middle' as const }]),
        ],
        bornes: enBas(noms, 6),
        passages: [],
        boite: { x: Math.min(c - 5, -0.8), y: 0, l: droite - Math.min(c - 5, -0.8), h: 15 },
      };
    },
  },
  {
    // Le dessin admis par le RGIE (tableau 2.23 H), avec ses deux bornes.
    type: 'photovoltaique',
    nom: 'Panneaux photovoltaïques',
    groupe: 'Alimentation',
    mots: 'pv solaire string chaîne dc',
    lettre: 'G',
    defauts: {},
    champs: [CARACTERISTIQUES],
    connus: () => ['+', '-'],
    dessiner: () => ({
      svg: rect(-1.5, 0, 8, 7.5) + trace('M-1.5 0L2.5 4.6L6.5 0') + ligne(0, 7.5, 0, H) + ligne(5, 7.5, 5, H),
      textes: [],
      bornes: enBas(['+', '-'], HAUT_POLE),
      passages: [],
      boite: { x: -1.5, y: 0, l: 8, h: H },
    }),
  },
  {
    // [t621]
    type: 'batterie',
    nom: 'Batterie',
    groupe: 'Alimentation',
    mots: 'accumulateur pile dc stockage 12v 24v 48v',
    lettre: 'G',
    defauts: {},
    champs: [CARACTERISTIQUES],
    connus: () => ['+', '-'],
    dessiner: () => ({
      svg:
        ligne(0, 0, 0, 3) +
        ligne(-2.4, 3, 2.4, 3) +
        ligne(-1.2, 4.1, 1.2, 4.1, 0.8) +
        ligne(0, 4.1, 0, 5.9, 0.35, '0.6 0.5') +
        ligne(-2.4, 5.9, 2.4, 5.9) +
        ligne(-1.2, 7, 1.2, 7, 0.8) +
        ligne(0, 7, 0, H),
      textes: [],
      bornes: deuxBornes('+', '-'),
      passages: [],
      boite: { x: -2.4, y: 0, l: 4.8, h: H },
    }),
  },
  {
    // [t361] : continu en haut à gauche, alternatif en bas à droite.
    type: 'onduleur',
    nom: 'Onduleur',
    groupe: 'Alimentation',
    mots: 'photovoltaïque convertisseur dc ac',
    lettre: 'T',
    defauts: { entree: 'mono', terre: true },
    champs: [CARACTERISTIQUES, ...CABLES, { ...RESEAU, nom: 'Sortie' }, TERRE],
    connus: (p) => [undefined, undefined, ...conducteurs(deSource(p))],
    dessiner: (p) =>
      bloc(['+', '-'], deSource(p), [], (l, h) => ({
        svg: diagonale(l, h) + continu(l * 0.24, (h - 4) * 0.28) + onde(l * 0.76, (h - 4) * 0.76),
        textes: [],
      })),
  },
  {
    // [t354, t357]
    type: 'convertisseur-continu',
    nom: 'Convertisseur continu - continu',
    groupe: 'Alimentation',
    mots: 'dc dc 48v 24v 12v',
    lettre: 'T',
    defauts: {},
    champs: [CARACTERISTIQUES],
    dessiner: () =>
      bloc(['+', '-'], ['+', '-'], [], (l, h) => ({
        svg: diagonale(l, h) + continu(l * 0.27, (h - 4) * 0.28) + continu(l * 0.73, (h - 4) * 0.76),
        textes: [],
      })),
  },
  {
    // [77] : deux arrivées par pôle, une position au milieu où rien n'est relié.
    type: 'inverseur-source',
    nom: 'Inverseur de source',
    groupe: 'Alimentation',
    mots: 'secours groupe réseau commutateur 1 0 2 normal',
    lettre: 'Q',
    defauts: { poles: 4, neutre: true },
    champs: [CARACTERISTIQUES, nPoles(4), NEUTRE],
    dessiner: (p) => {
      const n = nombre(p.poles, 4);
      const nom = (i: number) => (p.neutre === true && i === n - 1 ? 'N' : n - (p.neutre === true ? 1 : 0) === 1 ? 'L' : `L${i + 1}`);
      let svg = '';
      const bornes: BorneLibre[] = [];
      const passages: DessinLibre['passages'] = [];
      for (let i = 0; i < n; i++) {
        const x = i * 12.5;
        svg +=
          trace(`M${x} 0V2.6M${x - 0.9} 2.6H${x + 0.9}M${x + 5} 0V2.6M${nb(x + 4.1)} 2.6H${nb(x + 5.9)}`) +
          ligne(x + 2.5, 2.4, x + 2.5, 6.6) +
          cercle(x + 2.5, 7.1, 0.5) +
          ligne(x + 2.5, 7.6, x + 2.5, H);
        bornes.push(
          { x: i * 5, y: 0, nom: `1${nom(i)}`, cote: 'haut' },
          { x: i * 5 + 2, y: 0, nom: `2${nom(i)}`, cote: 'haut' },
          { x: i * 5 + 1, y: HAUT_POLE, nom: nom(i), cote: 'bas' },
        );
        passages.push({ a: 3 * i, b: 3 * i + 2, genre: 'contact' }, { a: 3 * i + 1, b: 3 * i + 2, genre: 'contact' });
      }
      const l = (n - 1) * 12.5 + 5;
      return {
        svg: svg + (n > 1 ? liaison(2.5, MILIEU, l - 2.5, MILIEU) : ''),
        textes: [],
        bornes,
        passages,
        boite: { x: -1.2, y: 0, l: l + 2.4, h: H },
      };
    },
  },
];

// ----- Contacts -----

/** Contact statique [153] : la barre au pied de la lame. */
const STATIQUE = ligne(-2, 7.2, 2, 7.2);

export const CONTACTS_PLUS: readonly SymboleLibre[] = [
  {
    // [74]
    ...appareil('contacteur-poles-o', 'Contacteur : contacts de puissance à ouverture', 'ouverture', 'KM', 1, 'km pôles rupteur repos'),
    groupe: 'Contacts',
    role: 'contact',
    dessiner: (p) => {
      const n = nombre(p.poles, 1);
      const d = poles(n, 'ouverture', puissance(n, p.neutre === true), 'contact');
      return {
        ...d,
        svg: d.svg + Array.from({ length: n }, (_, i) => trace(`M${nb(i * ECART)} 1.2A0.8 0.8 0 0 0 ${nb(i * ECART)} 2.8`)).join(''),
      };
    },
  },
  contact('contact-statique', 'Contact statique (électronique)', 'contact', 'semiconducteur triac relais statique ssr', '13-14', STATIQUE), // [153]
];

// ----- Commande -----

export const COMMANDES_PLUS: readonly SymboleLibre[] = [
  bobine(
    'bobine-accrochage',
    'Relais à accrochage mécanique',
    'KA',
    'bistable verrouillage',
    rect(-5.4, 3, 2.4, 4) + trace('M-3 3L-5.4 5L-3 7'),
    2.4,
  ), // [105]
  {
    // [114 à 126] : ce qu'il surveille est écrit dedans.
    type: 'relais-mesure',
    nom: 'Relais de surveillance',
    groupe: 'Commande',
    mots: 'tension courant phases minimum maximum contrôle',
    lettre: 'KA',
    role: 'maitre',
    defauts: { signe: 'U <', haut: 'L1 L2 L3', bas: '' },
    champs: [
      {
        cle: 'signe',
        nom: 'Ce qu’il surveille',
        genre: 'choix',
        choix: [
          { valeur: 'U <', nom: 'Tension trop basse (U <)' },
          { valeur: 'U >', nom: 'Tension trop haute (U >)' },
          { valeur: 'I >', nom: 'Courant trop fort (I >)' },
          { valeur: 'I <', nom: 'Courant trop faible (I <)' },
          { valeur: 'm < 3', nom: 'Phase manquante (m < 3)' },
        ],
      },
      { cle: 'haut', nom: 'Bornes du haut (séparées par un espace)', genre: 'texte' },
      { cle: 'bas', nom: 'Bornes du bas (séparées par un espace)', genre: 'texte' },
      CARACTERISTIQUES,
    ],
    dessiner: (p) => bloc(mots(p.haut), mots(p.bas), [], (l, h) => ({ svg: '', textes: [milieu(String(p.signe), l, h, 2.6)] }), 4),
  },
  {
    // [156]
    type: 'relais-statique',
    nom: 'Relais statique, avec son contact',
    groupe: 'Commande',
    mots: 'ssr électronique semiconducteur triac',
    lettre: 'KA',
    defauts: { bornes: 'A1-A2', contacts: '1-2' },
    champs: [CARACTERISTIQUES, DEUX_NUMEROS, { cle: 'contacts', nom: 'Numéros du contact', genre: 'texte' }],
    dessiner: (p) => {
      const [a, b] = deuxNoms(p.bornes);
      const [c, d] = deuxNoms(p.contacts);
      return {
        svg:
          ligne(0, 0, 0, 3) +
          rect(-3, 3, 6, 4) +
          ligne(0, 7, 0, H) +
          liaison(3, MILIEU, 8.95, MILIEU) +
          `<g transform="translate(10 0)">${pole(0, 'contact') + STATIQUE}</g>`,
        textes: [],
        bornes: [
          { x: 0, y: 0, nom: a, cote: 'haut' },
          { x: 0, y: HAUT_POLE, nom: b, cote: 'bas' },
          { x: 4, y: 0, nom: c, cote: 'haut' },
          { x: 4, y: HAUT_POLE, nom: d, cote: 'bas' },
        ],
        passages: [{ a: 2, b: 3, genre: 'contact' }],
        boite: { x: -3, y: 0, l: 15, h: H },
      };
    },
  },
  {
    // [t596]
    ...bobine(
      'frein',
      'Frein électromagnétique',
      'Y',
      'électrofrein moteur palan manque de courant',
      liaison(-5.6, MILIEU, -3, MILIEU) + trace('M-5.6 3.2V6.8L-7 8.6V1.4Z', '#fff'),
      4.2,
    ),
    role: undefined,
  },
];

// ----- Boutons, capteurs -----

const CLE = cercle(-3.5, 1.3, 0.7) + trace('M-3.75 1.95L-4 3.2H-3L-3.25 1.95');
const NIVEAU_DEBIT = rect(-6, 3.4, 3.2, 3.2) + ligne(-2.8, 3.4, -2, 3.4);

/** Un commun en bas, plusieurs directions en haut [53, 59]. */
const directions = (n: number, noms: readonly string[]): DessinLibre => {
  const c = (n - 1) * ECART;
  const x = c / 2;
  return {
    svg:
      Array.from({ length: n }, (_, i) => ligne(i * ECART, 0, i * ECART, 2.6)).join('') +
      ligne(x, 7.4, 0.5, 2.9) +
      ligne(x, 7.4, x, H) +
      TOURNANT +
      CRAN +
      liaisonCran(4.8, x / 2 + 0.2),
    textes: [],
    bornes: [
      ...Array.from({ length: n }, (_, i): BorneLibre => ({ x: i * ENTRE_POLES, y: 0, nom: noms[i + 1] ?? '', cote: 'haut' })),
      { x: n - 1, y: HAUT_POLE, nom: noms[0] ?? '', cote: 'bas' },
    ],
    passages: Array.from({ length: n }, (_, i) => ({ a: i, b: n, genre: 'contact' as const })),
    boite: { x: -6.2, y: 0, l: c + 7.2, h: H },
  };
};

export const BOUTONS_PLUS: readonly SymboleLibre[] = [
  {
    // [t411, pour le bouton] : les deux contacts bougent ensemble.
    ...capteur('poussoir-double', 'Bouton-poussoir double (1 NF + 1 NO)', 'contact', 'S', 'bp inversion marche arrêt', '', 5, 5),
    defauts: { bornes: '21-22', bornes2: '13-14' },
    champs: [
      CARACTERISTIQUES,
      { cle: 'bornes', nom: 'Numéros du contact à ouverture', genre: 'texte' },
      { cle: 'bornes2', nom: 'Numéros du contact à fermeture', genre: 'texte' },
    ],
    dessiner: (p) => {
      const d = poles(2, 'contact', (i) => deuxNoms(i ? p.bornes2 : p.bornes), 'contact');
      const x = 3 * 2.5;
      return {
        ...d,
        svg: pole(0, 'ouverture') + pole(x, 'contact') + liaison(-5, MILIEU, x - 1.05, MILIEU) + trace('M-4 3.4H-5V6.6H-4'),
        bornes: d.bornes.map((b) => (b.x ? { ...b, x: 3 } : b)),
        boite: { x: -5.4, y: 0, l: x + 7.6, h: H },
      };
    },
  },
  capteur('tirette', 'Tirette', 'contact', 'S', 'bouton à tirer', trace('M-5 3.4H-4V6.6H-5'), 5, 4), // [37]
  capteur('pedale', 'Pédale', 'contact', 'S', 'interrupteur au pied', trace('M-5.8 5.2L-4.9 6.6L-3.4 3.4H-2.9'), 5.8, 4.1), // [t416]
  capteur('commutateur-cle', 'Commutateur à clé', 'contact', 'S', 'serrure contact à clé', TOURNANT + CRAN + CLE, 5.8, 4.8), // [t438]
  {
    ...capteur('commutateur-n', 'Commutateur à plusieurs positions', 'contact', 'S', 'sélecteur rotatif directions', '', 5.8, 4.8),
    defauts: { positions: 4, bornes: 'C-1-2-3-4-5-6' },
    champs: [
      CARACTERISTIQUES,
      { cle: 'positions', nom: 'Nombre de positions', genre: 'choix', choix: [3, 4, 5, 6].map((v) => ({ valeur: v, nom: String(v) })) },
      { cle: 'bornes', nom: 'Bornes : commun, puis chaque position', genre: 'texte' },
    ],
    dessiner: (p) => directions(nombre(p.positions, 4), String(p.bornes ?? '').split(/\s*[-/\s]\s*/)),
  },
  capteur('proximite-o', 'Détecteur de proximité à ouverture', 'ouverture', 'B', 'inductif capteur', PROXIMITE, 6.4, 2.6), // [138]
  capteur(
    'capacitif-f',
    'Détecteur capacitif à fermeture',
    'contact',
    'B',
    'proximité capteur',
    PROXIMITE + trace('M-8.6 4.6H-7M-8.6 5.4H-7M-7.8 3.7V4.6M-7.8 5.4V6.3'),
    8.6,
    2.6,
  ), // [t460]
  capteur(
    'magnetique-f',
    'Détecteur magnétique à fermeture',
    'contact',
    'B',
    'ils reed aimant contact de porte capteur',
    PROXIMITE + trace('M-7 3.6H-8.6V6.4H-7V5.7H-7.9V4.3H-7Z', '#fff'),
    8.6,
    2.6,
  ), // [t476]
  {
    ...capteur(
      'optique-f',
      'Cellule photoélectrique à fermeture',
      'contact',
      'B',
      'barrage optique lumière photocellule capteur',
      '',
      0,
      0,
    ),
    dessiner: (p) => {
      const [a, b] = deuxNoms(p.bornes);
      return {
        svg:
          ligne(0, 0, 0, 2) +
          rect(-5.5, 2, 11, 6) +
          ligne(0, 8, 0, H) +
          `<g transform="translate(1.6 0)">${PROXIMITE}</g>` +
          ligne(0.4, 3.7, 1.7, 3.7) +
          LAME_OPTIQUE.ouverte +
          ligne(3.5, 3.7, 4.7, 3.7) +
          ligne(0.4, 6.7, 4.7, 6.7) +
          trace('M1.8 5.9V7.5L3.1 6.7Z', '#fff') +
          ligne(3.1, 5.9, 3.1, 7.5) +
          fleche(4.7, 4.4, 3.7, 5.4, 0.8) +
          fleche(3.7, 4.4, 2.7, 5.4, 0.8),
        textes: [],
        bornes: [
          { x: 0, y: 0, nom: a, cote: 'haut' },
          { x: 0, y: HAUT_POLE, nom: b, cote: 'bas' },
        ],
        passages: [{ a: 0, b: 1, genre: 'contact' }],
        boite: { x: -5.5, y: 0, l: 11, h: H },
      };
    },
  }, // [t480] : le détecteur, son contact et sa lumière, dans un rectangle
  capteur('debit-f', 'Détecteur de débit à fermeture', 'contact', 'B', 'flow circulation eau fluide', NIVEAU_DEBIT, 6, 2.8), // [t489]
  capteur('debit-o', 'Détecteur de débit à ouverture', 'ouverture', 'B', 'flow circulation eau fluide', NIVEAU_DEBIT, 6, 2.8), // [t488]
];

/** Permutateur : ses deux lames, tout droit (1-3 et 2-4) ou croisé (1-4 et 2-3). */
export const LAMES_PERMUTATEUR = [0, 5].map((x) => ({ droit: ligne(x, 2, x - 1.3, 5.6), croise: ligne(x, 2, x + 1.3, 5.6) }));

// ----- Interrupteurs de pièce -----

/** Commande à la main, qui reste où on la met [38]. */
const MAIN = trace('M-5 3.4V6.6');
const manuel = (x: number, lame: number) => liaison(x - 5, MILIEU, lame, MILIEU) + `<g transform="translate(${nb(x)} 0)">${MAIN}</g>`;
const rond = (x: number, y: number) => cercle(x, y, 0.45);

export const INTERRUPTEURS: readonly SymboleLibre[] = [
  {
    ...appareil('interrupteur', 'Interrupteur', 'contact', 'S', 1, 'simple allumage éclairage bipolaire'), // [35]
    groupe: 'Interrupteurs',
    dessiner: (p) => {
      const n = nombre(p.poles, 1);
      // Sur les vrais mécanismes, 1 et 2 sont les sorties vers la lampe : la phase arrive sur L (deux pôles : L1 et L2).
      const d = poles(
        n,
        'contact',
        (i) => (p.neutre === true && i === n - 1 ? ['N', 'N'] : [n === 1 || p.neutre === true ? 'L' : `L${i + 1}`, String(i + 1)]),
        'contact',
      );
      return { ...d, svg: d.svg + manuel(0, -1.05), boite: { ...d.boite, x: -5.4, l: d.boite.l + 3 } };
    },
  },
  {
    type: 'interrupteur-double',
    nom: 'Interrupteur double (deux allumages)',
    groupe: 'Interrupteurs',
    mots: 'série deux directions éclairage',
    lettre: 'S',
    defauts: {},
    champs: [CARACTERISTIQUES],
    dessiner: () => ({
      svg: pole(0, 'contact') + pole(10, 'contact') + ligne(0, 0, 10, 0) + manuel(0, -1.05) + manuel(10, 8.95),
      textes: [],
      bornes: [
        { x: 0, y: 0, nom: 'L', cote: 'haut' },
        { x: 0, y: HAUT_POLE, nom: '1', cote: 'bas' },
        { x: 4, y: HAUT_POLE, nom: '2', cote: 'bas' },
      ],
      passages: [
        { a: 0, b: 1, genre: 'contact' },
        { a: 0, b: 2, genre: 'contact' },
      ],
      boite: { x: -5.4, y: 0, l: 17.6, h: H },
    }),
  },
  {
    type: 'va-et-vient',
    nom: 'Interrupteur va-et-vient',
    groupe: 'Interrupteurs',
    mots: 'inverseur deux endroits navettes éclairage escalier',
    lettre: 'S',
    defauts: {},
    champs: [CARACTERISTIQUES],
    dessiner: () => ({
      svg:
        ligne(0, 0, 0, 2.6) +
        ligne(0, 2.6, -2.5, 7.4) +
        ligne(-2.5, 7.4, -2.5, H) +
        ligne(2.5, 7.4, 2.5, H) +
        rond(-2.5, 7.4) +
        rond(2.5, 7.4) +
        liaison(-6, MILIEU, -1.25, MILIEU) +
        trace('M-6 3.4V6.6'),
      textes: [],
      bornes: [
        { x: 0, y: 0, nom: 'L', cote: 'haut' },
        { x: -1, y: HAUT_POLE, nom: '1', cote: 'bas' },
        { x: 1, y: HAUT_POLE, nom: '2', cote: 'bas' },
      ],
      passages: [
        { a: 0, b: 1, genre: 'contact' },
        { a: 0, b: 2, genre: 'contact' },
      ],
      boite: { x: -6.4, y: 0, l: 9.7, h: H },
    }),
  },
  {
    type: 'permutateur',
    nom: 'Permutateur (croisement)',
    groupe: 'Interrupteurs',
    mots: 'va-et-vient trois endroits navettes éclairage escalier inverseur',
    lettre: 'S',
    defauts: {},
    champs: [CARACTERISTIQUES],
    // Deux contacts inverseurs liés, leurs sorties croisées : le schéma des circuits que la norme donne pour cet appareil.
    dessiner: () => ({
      svg:
        [0, 5].map((x) => ligne(x, 0, x, 2)).join('') +
        LAMES_PERMUTATEUR.map((l) => l.droit).join('') +
        trace('M-1.3 5.6V7.6H6.3V5.6') +
        trace('M1.3 5.6V6.6H5V10') +
        ligne(3.7, 5.6, 3.7, 6.6) +
        ligne(0, 7.6, 0, H) +
        cercle(3.7, 6.6, 0.35, '#000') +
        cercle(0, 7.6, 0.35, '#000') +
        manuel(-1.3, 3.9),
      textes: [],
      bornes: [
        { x: 0, y: 0, nom: '1', cote: 'haut' },
        { x: 2, y: 0, nom: '2', cote: 'haut' },
        { x: 0, y: HAUT_POLE, nom: '3', cote: 'bas' },
        { x: 2, y: HAUT_POLE, nom: '4', cote: 'bas' },
      ],
      passages: [
        [0, 2],
        [1, 3],
        [0, 3],
        [1, 2],
      ].map(([a, b]) => ({ a: a!, b: b!, genre: 'contact' as const })),
      boite: { x: -6.7, y: 0, l: 13.4, h: H },
    }),
  },
];

// ----- Récepteurs -----

const chauffe = (x: number) =>
  ligne(x, 0, x, 2.2) +
  rect(x - 1.3, 2.2, 2.6, 5.6) +
  [3.6, 5, 6.4].map((y) => ligne(x - 1.3, y, x + 1.3, y)).join('') +
  ligne(x, 7.8, x, 8.8);

export const RECEPTEURS_PLUS: readonly SymboleLibre[] = [
  ((m: SymboleLibre): SymboleLibre => ({
    ...m,
    defauts: { ...m.defauts, bobinages: 'dahlander' },
    // Les mêmes noms de bornes pour les deux : seule la plaque du moteur dit lequel c'est.
    champs: [
      ...m.champs,
      {
        cle: 'bobinages',
        nom: 'Bobinages',
        genre: 'choix',
        choix: [
          { valeur: 'dahlander', nom: 'Dahlander (un pont en grande vitesse)' },
          { valeur: 'separes', nom: 'Deux bobinages séparés (sans pont)' },
        ],
      },
    ],
  }))(
    moteur('moteur-deux-vitesses', 'Moteur à deux vitesses, 6 bornes', 'm 3~ dahlander pv gv', ['1U', '1V', '1W'], '3 ~', [
      '2U',
      '2V',
      '2W',
    ]), // [t574]
  ),
  {
    // [t575] : le deuxième cercle est le rotor.
    ...moteur('moteur-bagues', 'Moteur à bagues (rotor bobiné)', 'm 3~ résistances rotoriques', ['U', 'V', 'W'], '3 ~', ['K', 'L', 'M']),
    dessiner: (p) => {
      const d = moteur('', '', '', ['U', 'V', 'W'], '3 ~', ['K', 'L', 'M']).dessiner(p);
      return { ...d, svg: d.svg + cercle(5, 7.5, 4, 'none') };
    },
  },
  moteur('moteur-volet', 'Moteur de volet (montée, descente)', 'm 1~ store porte screen', ['↑', '↓', 'N'], '1 ~'), // [t568]
  recepteur(
    'voyant-clignotant',
    'Voyant clignotant',
    'H',
    'lampe signalisation',
    LAMPE + trace('M3.1 5.7H3.7V4.3H4.7V5.7H5.3'),
    [-2.6, 5.4],
  ), // [t392]
  recepteur(
    'voyant-flash',
    'Feu à éclats',
    'H',
    'flash balise signalisation alarme stroboscope',
    LAMPE + trace('M0 5L-1.84 3.16A2.6 2.6 0 0 0 -1.84 6.84ZM0 5L1.84 3.16A2.6 2.6 0 0 1 1.84 6.84Z', '#000'),
    [-2.6, 2.6],
  ), // [t397]
  recepteur(
    'gyrophare',
    'Gyrophare',
    'H',
    'balise tournante feu tournant signalisation alarme',
    LAMPE + cercle(5.4, 5, 2.6) + cercle(5.4, 5, 2) + trace('M4.6 5.9V4.1L5.4 5.2L6.2 4.1V5.9'),
    [-2.6, 8],
  ), // la lampe et son moteur
  {
    type: 'luminaire',
    nom: 'Luminaire avec borne de terre',
    groupe: 'Récepteurs',
    mots: 'lampe éclairage tl led néon tube fluorescent réglette classe 1',
    lettre: 'E',
    defauts: { terre: true },
    champs: [...DU_RECEPTEUR, TERRE],
    dessiner: (p) => ({
      svg:
        ligne(0, 0, 0, 5) +
        ligne(5, 0, 5, 5) +
        (p.terre === false ? '' : trace('M10 0V7H4.2')) +
        cercle(2.5, 5.6, 2.6) +
        trace('M0.66 3.76L4.34 7.44M4.34 3.76L0.66 7.44'),
      textes: [],
      bornes: ['L', 'N', ...(p.terre === false ? [] : ['PE'])].map((nom, i) => ({ x: i * 2, y: 0, nom, cote: 'haut' })),
      passages: [],
      boite: { x: -0.8, y: 0, l: p.terre === false ? 6.6 : 11.6, h: 8.2 },
    }),
  },
  recepteur(
    'haut-parleur',
    'Haut-parleur',
    'P',
    'son sonorisation',
    trace('M0 0V3.6H2M0 10V6.4H2') + rect(2, 2.8, 1.8, 4.4) + trace('M3.8 2.8L6.4 0.9V9.1L3.8 7.2Z', '#fff'),
    [-0.8, 6.4],
    '1-2',
  ), // [t400]
  {
    // [t599, t600]
    type: 'resistances-tri',
    nom: 'Chauffage triphasé (trois résistances)',
    groupe: 'Récepteurs',
    mots: 'résistance boiler étoile triangle aérotherme',
    lettre: 'E',
    defauts: { couplage: 'Y' },
    champs: [
      ...DU_RECEPTEUR,
      {
        cle: 'couplage',
        nom: 'Couplage',
        genre: 'choix',
        choix: [
          { valeur: 'Y', nom: 'Étoile' },
          { valeur: 'D', nom: 'Triangle' },
        ],
      },
    ],
    dessiner: (p) => ({
      svg:
        [0, 5, 10].map(chauffe).join('') +
        (p.couplage === 'D'
          ? trace('M0 8.8V9H2.5V1.2H5M5 8.8V9H7.5V1.2H10M10 8.8V9.8H-2.5V1.2H0') +
            [0, 5, 10].map((x) => cercle(x, 1.2, 0.3, '#000')).join('')
          : trace('M0 8.8V9H10V8.8M5 8.8V9') + cercle(5, 9, 0.3, '#000')),
      textes: [],
      bornes: ['U', 'V', 'W'].map((nom, i) => ({ x: i * 2, y: 0, nom, cote: 'haut' })),
      passages: [],
      boite: { x: -2.9, y: 0, l: 14.6, h: H },
    }),
  },
];

/** Texte écrit au bout d'un circuit, coupé en lignes qui tiennent dans une colonne. */
function lignesDuTexte(s: string): string[] {
  return s
    .split(/\s+/)
    .filter(Boolean)
    .reduce<string[]>((l, mot) => {
      const suite = `${l.at(-1) ?? ''} ${mot}`.trim();
      return l.length && suite.length <= 14 ? [...l.slice(0, -1), suite] : [...l, mot];
    }, []);
}

/** Tout ce qu'on raccorde : un rectangle, son nom dedans. */
export const APPAREILS: readonly SymboleLibre[] = [
  {
    // Le circuit part vers l'installation : une flèche par fil, et ce qu'il alimente en toutes lettres.
    type: 'circuit-ecrit',
    nom: 'Fin de circuit écrite (sans symboles)',
    groupe: 'Appareils',
    mots: 'départ alimentation texte flèche prises éclairage hall vers installation',
    lettre: '',
    defauts: { titre: '', entree: 'mono', terre: true },
    champs: [{ cle: 'titre', nom: 'Ce que le circuit alimente', genre: 'texte' }, ...CABLES, RESEAU, TERRE],
    aide: 'Dans une maison, le RGIE (3.1.2.1 et 3.1.2.2) demande aussi les prises, les interrupteurs, les lampes et les appareils fixes sur le schéma des circuits : ce texte seul ne suffit pas. Le plan de position est obligatoire dans tous les cas.',
    connus: (p) => [...reseauDeTete(p), ...(p.terre === true ? ['PE'] : [])].map(connu),
    dessiner: (p) => {
      const noms = [...reseauDeTete(p), ...(p.terre === true ? ['PE'] : [])];
      const lignes = lignesDuTexte(String(p.titre ?? ''));
      const milieu = ((noms.length - 1) * ECART) / 2;
      const large = Math.max(milieu + 1.5, ...lignes.map((x) => x.length * 0.62));
      return {
        svg: noms
          .map(
            (_, i) => ligne(i * ECART, 0, i * ECART, 3.4) + trace(`M${nb(i * ECART - 0.9)} 3.2H${nb(i * ECART + 0.9)}L${nb(i * ECART)} 5Z`),
          )
          .join(''),
        textes: lignes.map((x, i) => ({ x: milieu, y: 7.8 + 2.7 * i, t: x, taille: 2.2, ancre: 'middle' as const })),
        bornes: noms.map((nom, i): BorneLibre => ({ x: i * 2, y: 0, nom, cote: 'haut' })),
        passages: [],
        boite: { x: milieu - large, y: 0, l: 2 * large, h: 5.4 + 2.7 * lignes.length },
      };
    },
  },
  {
    type: 'appareil',
    nom: 'Appareil raccordé (nom au choix)',
    groupe: 'Appareils',
    mots: 'électroménager machine récepteur',
    lettre: 'E',
    defauts: { titre: '', signe: '', entree: 'mono', terre: true },
    champs: [{ cle: 'titre', nom: 'Nom écrit dans le bloc', genre: 'texte' }, SIGNE, ...DU_RECEPTEUR, RESEAU, TERRE],
    dessiner: (p) =>
      bloc([...reseauDeTete(p), ...(p.terre === true ? ['PE'] : [])], [], [], (l, h) => dedansDuBloc(p.signe, p.titre, l, h)),
  },
];

// ----- Composants -----

const composant = (
  type: string,
  nom: string,
  lettre: string,
  autres: string,
  svg: string,
  boite: [number, number],
  bornes = '',
): SymboleLibre => ({
  ...recepteur(type, nom, lettre, autres, svg, boite, bornes),
  groupe: 'Composants',
  champs: [CARACTERISTIQUES, DEUX_NUMEROS],
});
const fils = (haut: number, bas: number) => ligne(0, 0, 0, haut) + ligne(0, bas, 0, H);
const RESISTANCE = fils(2.4, 7.6) + rect(-1.1, 2.4, 2.2, 5.2);
/** Valeur qui dépend d'autre chose : la barre en travers, avec son pied. */
const VARIE = trace('M-2.6 7.6H-1.7L1.9 2.4');
const DIODE = fils(3.4, 6.6) + trace('M-1.9 3.4H1.9L0 6.6Z', '#fff') + ligne(-1.9, 6.6, 1.9, 6.6) + ligne(0, 3.4, 0, 6.6);
const troisieme = (s: SymboleLibre, x: number, y: number, nom: string): SymboleLibre => ({
  ...s,
  dessiner: (p) => {
    const d = s.dessiner(p);
    return { ...d, bornes: [...d.bornes, { x, y, nom, cote: x < 0 ? 'gauche' : 'droite' }] };
  },
});
const transistor = (type: string, nom: string, sortant: boolean): SymboleLibre => ({
  type,
  nom,
  groupe: 'Composants',
  mots: 'bipolaire électronique',
  lettre: 'V',
  defauts: {},
  champs: [CARACTERISTIQUES],
  dessiner: () => ({
    svg:
      cercle(-1, 5, 3) +
      ligne(-5, 5, -1.8, 5) +
      ligne(-1.8, 3.2, -1.8, 6.8, 0.6) +
      trace('M0 0V3.1L-1.8 4.4') +
      trace('M0 10V6.9L-1.8 5.6') +
      (sortant ? fleche(-1.8, 5.6, -0.1, 6.83) : fleche(0, 6.9, -1.6, 5.74)),
    textes: [],
    bornes: [
      { x: 0, y: 0, nom: 'C', cote: 'haut' },
      { x: 0, y: HAUT_POLE, nom: 'E', cote: 'bas' },
      { x: -2, y: 2, nom: 'B', cote: 'gauche' },
    ],
    passages: [],
    boite: { x: -5, y: 0, l: 7, h: H },
  }),
});
const SPIRES = [2, 3.5, 5, 6.5].map((y) => arc(0, y, 0.75, 0, y + 1.5, 1)).join('');

export const COMPOSANTS: readonly SymboleLibre[] = [
  composant('resistance-r', 'Résistance', 'R', 'ohm r', RESISTANCE, [-1.6, 1.6]), // [t632]
  troisieme(
    composant('potentiometre', 'Potentiomètre', 'R', 'résistance réglable consigne', RESISTANCE + fleche(5, 5, 1.1, 5), [-1.6, 5]),
    2,
    2,
    '',
  ), // [t629]
  composant(
    'varistance',
    'Varistance',
    'R',
    'surtension vdr antiparasite',
    RESISTANCE + VARIE + trace('M2.4 5.8V7.2A0.6 0.6 0 0 0 3.6 7.2V5.8'),
    [-2.8, 3.8],
  ), // [t633]
  composant(
    'sonde-temperature',
    'Sonde de température',
    'B',
    'ctn ctp ptc ntc pt100 pt1000 thermistance',
    RESISTANCE +
      VARIE +
      `<ellipse cx="3.3" cy="6.6" rx="0.75" ry="1.15" fill="none" stroke="#000" stroke-width="0.35"/>` +
      ligne(2.6, 6.6, 4, 6.6),
    [-2.8, 4.2],
  ), // [t507]
  composant(
    'thermocouple',
    'Thermocouple',
    'B',
    'sonde température k j',
    trace('M0 0V2.6L3 5L0 7.4V10') + cercle(3, 5, 0.45, '#000'),
    [-0.8, 3.6],
    '+ / -',
  ), // [t508]
  composant(
    'condensateur',
    'Condensateur',
    'C',
    'capacité farad cos phi antiparasite',
    fils(4.5, 5.5) + ligne(-2, 4.5, 2, 4.5) + ligne(-2, 5.5, 2, 5.5),
    [-2, 2],
  ), // [t638]
  composant(
    'condensateur-polarise',
    'Condensateur polarisé',
    'C',
    'chimique électrolytique capacité',
    fils(4.5, 5.5) + ligne(-2, 4.5, 2, 4.5) + ligne(-2, 5.5, 2, 5.5) + trace('M1.2 3.2H2.4M1.8 2.6V3.8'),
    [-2, 2.6],
  ), // [t635]
  composant('inductance', 'Bobine d’inductance, self', 'L', 'réactance filtre', fils(2, 8) + SPIRES, [-0.8, 1]), // [t640]
  composant(
    'inductance-noyau',
    'Self avec noyau',
    'L',
    'réactance ballast filtre fer',
    fils(2, 8) + SPIRES + ligne(1.7, 2, 1.7, 8),
    [-0.8, 2],
  ), // [t646]
  composant('diode', 'Diode', 'V', 'redresseur roue libre', DIODE, [-1.9, 1.9]), // [t657]
  composant('zener', 'Diode Zener', 'V', 'stabilisation', DIODE + trace('M1.9 6.6V5.9'), [-1.9, 2.1]), // [t665]
  composant(
    'led',
    'Diode électroluminescente (LED)',
    'V',
    'del lumière',
    DIODE + fleche(1.6, 4.2, 3.8, 2.8, 0.9) + fleche(1.9, 5.6, 4.1, 4.2, 0.9),
    [-1.9, 4.3],
  ), // [t653]
  {
    // [t658, t661]
    ...composant('pont-diodes', 'Pont redresseur', 'V', 'graetz diodes ac dc', '', [-5, 5]),
    champs: [CARACTERISTIQUES],
    defauts: {},
    dessiner: () => ({
      svg:
        fils(1.4, 8.6) +
        ligne(-5, 5, -3.6, 5) +
        ligne(3.6, 5, 5, 5) +
        trace('M0 1.4L3.6 5L0 8.6L-3.6 5Z', '#fff') +
        ligne(0, 3, 0, 7) +
        trace('M-1.3 6.1H1.3L0 4Z', '#fff') +
        ligne(-1.3, 4, 1.3, 4),
      textes: [],
      bornes: [...deuxBornes('+', '-'), { x: -2, y: 2, nom: '~', cote: 'gauche' }, { x: 2, y: 2, nom: '~', cote: 'droite' }],
      passages: [],
      boite: { x: -5, y: 0, l: 10, h: H },
    }),
  },
  troisieme(
    {
      ...composant('thyristor', 'Thyristor', 'V', 'scr gâchette', DIODE + trace('M-5 7.5H-1.6L-0.5 6.6'), [-5, 1.9]),
      defauts: { bornes: '' },
    },
    -2,
    3,
    'G',
  ), // [t686]
  troisieme(
    composant(
      'triac',
      'Triac',
      'V',
      'gradateur gâchette',
      fils(3.4, 6.6) +
        ligne(-2.6, 3.4, 2.6, 3.4) +
        ligne(-2.6, 6.6, 2.6, 6.6) +
        trace('M-2.6 3.4H0L-1.3 6.6ZM0 6.6H2.6L1.3 3.4Z', '#fff') +
        trace('M-5 7.5H-1.6L-0.7 6.6'),
      [-5, 2.6],
    ),
    -2,
    3,
    'G',
  ), // [t687]
  transistor('transistor-npn', 'Transistor NPN', true), // [t672]
  transistor('transistor-pnp', 'Transistor PNP', false), // [t677]
];

// ----- Mesure et bornes -----

export const MESURES_PLUS: readonly SymboleLibre[] = [
  {
    // [t556] : le courant passe de haut en bas, la tension arrive à droite.
    type: 'wattmetre',
    nom: 'Wattmètre',
    groupe: 'Mesure',
    mots: 'puissance watt',
    lettre: 'P',
    defauts: {},
    champs: [CARACTERISTIQUES],
    dessiner: () => ({
      svg: fils(2.2, 7.8) + trace('M1.9 2.9L2.5 2.5H5M1.9 7.1L2.5 7.5H5') + cercle(0, 5, 2.8),
      textes: [{ x: 0, y: 5.9, t: 'W', taille: 2.4, ancre: 'middle' }],
      bornes: [...deuxBornes('1', '2'), { x: 2, y: 1, nom: 'U1', cote: 'droite' }, { x: 2, y: 3, nom: 'U2', cote: 'droite' }],
      passages: [{ a: 0, b: 1, genre: 'ferme' }],
      boite: { x: -2.8, y: 0, l: 7.8, h: H },
    }),
  },
  {
    // [t370 à t373]
    type: 'tore',
    nom: 'Tore différentiel',
    groupe: 'Mesure',
    mots: 'homopolaire courant de fuite relais différentiel séparé',
    lettre: 'T',
    defauts: { poles: 4, neutre: true },
    champs: [CARACTERISTIQUES, nPoles(4), NEUTRE],
    dessiner: (p) => {
      const n = nombre(p.poles, 4);
      const l = (n - 1) * ECART;
      const xs = Array.from({ length: n }, (_, i) => i * ECART);
      const droite = (n - 1) * 2 + 2;
      const nom = (i: number) => (p.neutre === true && i === n - 1 ? 'N' : '');
      return {
        svg:
          xs.map((x) => ligne(x, 0, x, H)).join('') +
          `<ellipse cx="${nb(l / 2)}" cy="5" rx="${nb(l / 2 + 2.2)}" ry="1.2" fill="none" stroke="#000" stroke-width="0.35"/>` +
          trace(`M${nb(l + 1.6)} 4.2V2.5H${droite * 2.5}M${nb(l + 1.6)} 5.8V7.5H${droite * 2.5}`),
        textes: [],
        bornes: [
          ...xs.flatMap((_, i): BorneLibre[] => [
            { x: i * 2, y: 0, nom: nom(i), cote: 'haut' },
            { x: i * 2, y: HAUT_POLE, nom: nom(i), cote: 'bas' },
          ]),
          { x: droite, y: 1, nom: 'S1', cote: 'droite' },
          { x: droite, y: 3, nom: 'S2', cote: 'droite' },
        ],
        passages: xs.map((_, i) => ({ a: 2 * i, b: 2 * i + 1, genre: 'ferme' as const })),
        boite: { x: -2.4, y: 0, l: droite * 2.5 + 2.4, h: H },
      };
    },
  },
];

const POUR: ChampLibre = {
  cle: 'conducteur',
  nom: 'Conducteur',
  genre: 'choix',
  choix: [{ valeur: '', nom: 'Pas précisé' }, ...['L1', 'L2', 'L3', 'N', 'PE', '+', '-'].map((v) => ({ valeur: v, nom: v }))],
};

export const BORNES_PLUS: readonly SymboleLibre[] = [
  {
    // [t68] : une arrivée, plusieurs départs, tous le même fil.
    type: 'repartiteur',
    nom: 'Répartiteur, barrette',
    groupe: 'Bornes',
    mots: 'jeu de barres bornier de neutre barrette de terre distribution wago',
    lettre: 'X',
    defauts: { nombre: 4, conducteur: '' },
    champs: [CARACTERISTIQUES, { ...COMBIEN, nom: 'Nombre de départs' }, POUR],
    connus: (p) =>
      Array.from({ length: nombre(p.nombre, 4) + 1 }, () => (p.conducteur ? (String(p.conducteur) as ConducteurLibre) : undefined)),
    dessiner: (p) => {
      const n = nombre(p.nombre, 4);
      const l = (n - 1) * 5;
      return {
        svg:
          ligne(0, 0, 0, 2) +
          rect(-2, 2, l + 4, 3.5) +
          ligne(0, 3.75, l, 3.75) +
          Array.from({ length: n }, (_, i) => cercle(i * 5, 3.75, 0.55, '#000') + ligne(i * 5, 5.5, i * 5, 7.5)).join(''),
        textes: p.conducteur ? [{ x: 1.2, y: 1.4, t: String(p.conducteur), taille: 1.8, gras: true }] : [],
        bornes: [
          { x: 0, y: 0, nom: '', cote: 'haut' },
          ...Array.from({ length: n }, (_, i): BorneLibre => ({ x: i * 2, y: 3, nom: String(i + 1), cote: 'bas' })),
        ],
        passages: Array.from({ length: n }, (_, i) => ({ a: 0, b: i + 1, genre: 'ferme' as const })),
        boite: { x: -2, y: 0, l: l + 4, h: 7.5 },
      };
    },
  },
  {
    // La petite borne rapide d'une boîte (sucre, Wago) : tous ses trous sont le même fil. Il n'existe pas de symbole pour
    // elle : c'est le rond de toute borne (voir « Borne de bornier »), les autres fils partent du même rond.
    type: 'connexion',
    nom: 'Connexion dans une boîte (borne rapide)',
    groupe: 'Bornes',
    mots: 'wago connex sucre domino épissure boîte de dérivation neutre interrupteur',
    lettre: '',
    defauts: { nombre: 2 },
    champs: [
      {
        cle: 'nombre',
        nom: 'Nombre de fils',
        genre: 'choix',
        choix: [2, 3, 4, 5].map((v) => ({ valeur: v, nom: String(v) })),
      },
    ],
    dessiner: (p) => {
      const n = nombre(p.nombre, 2) - 1;
      const l = (n - 1) * 5;
      return {
        svg:
          ligne(0, 0, 0, 4.1) +
          ligne(0, 5.9, 0, H) +
          (n > 1 ? ligne(0.9, 5, l, 5) + Array.from({ length: n - 1 }, (_, i) => ligne(i * 5 + 5, 5, i * 5 + 5, H)).join('') : '') +
          cercle(0, 5, 0.9),
        textes: [],
        bornes: [
          { x: 0, y: 0, nom: '', cote: 'haut' },
          ...Array.from({ length: n }, (_, i): BorneLibre => ({ x: i * 2, y: HAUT_POLE, nom: '', cote: 'bas' })),
        ],
        passages: Array.from({ length: n }, (_, i) => ({ a: 0, b: i + 1, genre: 'ferme' as const })),
        boite: { x: -1.5, y: 0, l: l + 3, h: H },
      };
    },
  },
  {
    // La fiche en bas, la prise en haut ; plusieurs fils : reliés en pointillés de chaque côté (EN 60617, 03-03-07).
    type: 'connecteur',
    nom: 'Connecteur (prise et fiche)',
    groupe: 'Bornes',
    mots: 'débrochable prolongateur wieland harting',
    lettre: 'X',
    defauts: { poles: 3 },
    champs: [
      CARACTERISTIQUES,
      { cle: 'poles', nom: 'Nombre de fils', genre: 'choix', choix: [1, 2, 3, 4, 5, 6].map((v) => ({ valeur: v, nom: String(v) })) },
    ],
    dessiner: (p) => {
      const n = nombre(p.poles, 3);
      const xs = Array.from({ length: n }, (_, i) => i * ECART);
      return {
        svg:
          (n > 1 ? liaison(0, 2.2, xs[n - 1]!, 2.2) + liaison(0, 5.6, xs[n - 1]!, 5.6) : '') +
          xs
            .map(
              (x) =>
                ligne(x, 0, x, 3) +
                trace(`M${nb(x - 1.4)} 4.6A1.45 1.45 0 0 1 ${nb(x + 1.4)} 4.6`) +
                rect(x - 0.45, 4, 0.9, 3, true) +
                ligne(x, 7, x, H),
            )
            .join(''),
        textes: [],
        bornes: xs.flatMap((_, i): BorneLibre[] => [
          { x: i * 2, y: 0, nom: String(i + 1), cote: 'haut' },
          { x: i * 2, y: HAUT_POLE, nom: String(i + 1), cote: 'bas' },
        ]),
        passages: xs.map((_, i) => ({ a: 2 * i, b: 2 * i + 1, genre: 'ferme' as const })),
        boite: { x: -1.8, y: 0, l: (n - 1) * ECART + 3.6, h: H },
      };
    },
  },
];
