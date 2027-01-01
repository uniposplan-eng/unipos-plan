// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Multifilaire libre : les modules qu'on clipse dans un tableau et les petits appareils de la maison, dessinés comme sur
// leur notice : un cadre, leur nom et leurs bornes. Les numéros changent d'une marque à l'autre (la borne 3 d'une
// minuterie est la lampe chez l'un, le bouton chez l'autre) : un petit dessin dit à quoi sert la borne, son numéro
// s'écrit d'après la notice.

import { t } from '../langues';
import {
  CARACTERISTIQUES,
  cercle,
  H,
  liaison,
  ligne,
  MILIEU,
  nb,
  nombre,
  rect,
  trace,
  type ChampLibre,
  type DessinLibre,
  type SymboleLibre,
} from './catalogue-base';
import { bloc, DU_RECEPTEUR, moteur, mots, titreDans } from './catalogue-recepteurs';
import { gradateur } from './signes';

// liste-a-traduire
const GROUPE = 'Modules de tableau';
// Retour de lampe, écrit ainsi sur les détecteurs : pas-traduire
const RETOUR = 'L’';
/** Numéros écrits dans une case, un par borne ; « . » : borne sans numéro. */
const numeros = (v: unknown, n: number): string[] => {
  const l = mots(v).map((x) => (x === '.' ? '' : x));
  return Array.from({ length: n }, (_, i) => l[i] ?? '');
};
const HAUT: ChampLibre = { cle: 'haut', nom: 'Bornes du haut (séparées par un espace, un point : sans numéro)', genre: 'texte' };
const BAS: ChampLibre = { cle: 'bas', nom: 'Bornes du bas (séparées par un espace, un point : sans numéro)', genre: 'texte' };

// ----- Dans le cadre (mm depuis son coin ; ses bornes sont à 2,5, 7,5, 12,5…, il a 11 mm de haut) -----

const BAS_CADRE = 11;
/** À quoi sert une borne du bas. */
type Signe = 'lampe' | 'bouton' | 'sonde';
const croix = (x: number, y: number, r: number) =>
  trace(`M${nb(x - r)} ${nb(y - r)}L${nb(x + r)} ${nb(y + r)}M${nb(x + r)} ${nb(y - r)}L${nb(x - r)} ${nb(y + r)}`);
const SIGNES: Record<Signe, (x: number) => string> = {
  lampe: (x) => ligne(x, 7.4, x, BAS_CADRE) + cercle(x, 9, 1.1) + croix(x, 9, 0.78),
  bouton: (x) => ligne(x, 9, x, BAS_CADRE) + cercle(x, 8.8, 1.1) + cercle(x, 8.8, 0.45, '#000'),
  sonde: (x) => ligne(x, 9, x, BAS_CADRE) + cercle(x, 8.4, 0.6),
};
/** La lame de son contact : elle bouge pendant l'essai. */
const LAMES = {
  fermeture: (x: number, ferme: boolean) => ligne(x, 6, ferme ? x : x - 1.8, ferme ? 2 : 2.2),
  ouverture: (x: number, ferme: boolean) => ligne(x, 6, ferme ? x + 1.4 : x - 1.4, ferme ? 1.6 : 2),
  inverseur: (x: number, repos: boolean) => ligne(x, 2.6, repos ? x + 0.9 : x + 4.6, repos ? 6.9 : 6.4),
  // Son commun en bas, au milieu : l'horloge astronomique.
  inverseurBas: (x: number, repos: boolean) => ligne(x, 8, repos ? x - 3 : x + 3, 4.8),
  // Son commun en bas à gauche de ses deux sorties : le lecteur de badge.
  inverseurGauche: (x: number, repos: boolean) => ligne(x + 7.5, 4, repos ? x + 5 : x + 10, 7.2),
};
type Contact = keyof typeof LAMES;
const FIXES: Record<Contact, (x: number, bas: number) => string> = {
  fermeture: (x, bas) => ligne(x, 0, x, 2.2) + ligne(x, 6, x, bas),
  ouverture: (x, bas) => ligne(x, 0, x, 2) + ligne(x, 2, x + 1.6, 2) + ligne(x, 6, x, bas),
  inverseur: (x, bas) => ligne(x, 0, x, 2.6) + ligne(x, bas, x, 6.5) + ligne(x, 6.5, x + 1.5, 6.5) + ligne(x + 5, bas, x + 5, 6.4),
  inverseurBas: (x, bas) => ligne(x, bas, x, 8) + trace(`M${nb(x - 5)} ${bas}V4.6H${nb(x - 2.6)}M${nb(x + 5)} ${bas}V4.6H${nb(x + 2.6)}`),
  inverseurGauche: (x, bas) => trace(`M${nb(x)} ${bas}V4H${nb(x + 7.5)}`) + ligne(x + 5, bas, x + 5, 7) + ligne(x + 10, bas, x + 10, 7),
};

interface Module {
  type: string;
  nom: string;
  /** Écrit dans le cadre. */
  court: string;
  lettre: string;
  mots: string;
  /** Ses bornes, de 5 en 5 mm ; « _ » : pas de borne à cette place, « . » : borne sans numéro d'office. */
  haut: string;
  bas: string;
  signes?: readonly (Signe | undefined)[];
  contacts: readonly { genre: Contact; place: number }[];
  /** Place de son nom : du bord gauche au bord droit. */
  titre: readonly [number, number];
  /** De haut en bas : place de son nom, si ce n'est pas tout le cadre (mm). */
  titreHaut?: readonly [y: number, h: number];
  /** Dessiné en plus, sans bouger. */
  plus?: string;
  /** Traverse le module sans s'ouvrir. */
  traverse?: number;
  passages: DessinLibre['passages'];
}

const places = (v: string) => mots(v).map((x) => x !== '_');
const poser = (la: readonly boolean[], noms: readonly string[]): (string | null)[] => {
  let i = 0;
  return la.map((oui) => (oui ? noms[i++]! : null));
};
const sansVide = (v: string) =>
  mots(v)
    .filter((x) => x !== '_')
    .join(' ');
const X = (i: number) => i * 5 + 2.5;

const DESCRIPTIONS = new Map<string, Module>();
const module = (m: Module): SymboleLibre => {
  DESCRIPTIONS.set(m.type, m);
  const [haut, bas] = [places(m.haut), places(m.bas)];
  const combien = (l: readonly boolean[]) => l.filter(Boolean).length;
  return {
    type: m.type,
    nom: m.nom,
    groupe: GROUPE,
    mots: m.mots,
    lettre: m.lettre,
    defauts: { titre: '', haut: sansVide(m.haut), bas: sansVide(m.bas) },
    champs: [{ cle: 'titre', nom: 'Nom écrit dans le bloc', genre: 'texte' }, HAUT, BAS, CARACTERISTIQUES],
    dessiner: (p) => {
      const d = bloc(poser(haut, numeros(p.haut, combien(haut))), poser(bas, numeros(p.bas, combien(bas))), [], (_, h) => {
        const [g, dr] = m.titre;
        const svg =
          (m.signes ?? []).map((s, i) => (s ? SIGNES[s](X(i)) : '')).join('') +
          m.contacts
            .map(
              ({ genre, place }) =>
                FIXES[genre](X(place), m.signes?.[place] === 'lampe' ? 7.9 : BAS_CADRE) + LAMES[genre](X(place), genre !== 'fermeture'),
            )
            .join('') +
          (m.plus ?? '') +
          (m.traverse === undefined ? '' : ligne(X(m.traverse), 0, X(m.traverse), BAS_CADRE) + rect(X(m.traverse) - 1.4, 3.6, 2.8, 3.8));
        const [yt, ht] = m.titreHaut ?? [0, h - (m.signes ? 2 : 0) - 4];
        const textes = titreDans(String(p.titre || t(m.court)), dr - g, ht + 4).map((x) => ({ ...x, x: x.x + g, y: x.y + yt }));
        if (m.traverse !== undefined) textes.push({ x: X(m.traverse), y: 6.2, t: 'I >', taille: 1.7, ancre: 'middle' });
        return { svg, textes };
      });
      return { ...d, passages: m.passages };
    },
  };
};

/** Pendant l'essai : le dessin du module, ses contacts dans leur position. */
export function moduleBouge(type: string, svg: string, fermes: ReadonlySet<number>): string {
  const m = DESCRIPTIONS.get(type);
  if (!m) return svg;
  let rang = m.traverse === undefined ? 0 : 1;
  return m.contacts.reduce((s, { genre, place }) => {
    const ferme = fermes.has(rang);
    rang += genre.startsWith('inverseur') ? 2 : 1;
    return s.replace(LAMES[genre](X(place), genre !== 'fermeture'), LAMES[genre](X(place), ferme));
  }, svg);
}

const c = (a: number, b: number) => ({ a, b, genre: 'contact' as const });
const inverse = (place: number, a: number, repos: number) => ({
  contacts: [{ genre: 'inverseur', place }] as const,
  passages: [c(a, repos), c(a, repos + 1)],
});
/** L et N en haut, la lampe sous L par son contact, les boutons à côté. */
const ECLAIRAGE = { contacts: [{ genre: 'fermeture', place: 0 }], titre: [4, 15], passages: [c(0, 2)] } as const satisfies Partial<Module>;

export const MODULES: readonly SymboleLibre[] = [
  module({
    ...ECLAIRAGE,
    type: 'minuterie',
    nom: 'Minuterie d’escalier',
    court: 'Minuterie',
    lettre: 'KT',
    mots: 'éclairage cage temporisation 3 fils 4 fils trappenhuis',
    haut: 'L _ N',
    bas: '. _ .',
    signes: ['lampe', undefined, 'bouton'],
  }),
  module({
    ...ECLAIRAGE,
    type: 'televariateur',
    nom: 'Variateur de lumière à boutons',
    court: 'Variateur',
    lettre: 'A',
    mots: 'dimmer gradateur télévariateur télérupteur électronique',
    haut: 'L _ N',
    bas: '. _ .',
    signes: ['lampe', undefined, 'bouton'],
  }),
  module({
    ...ECLAIRAGE,
    type: 'detecteur-mouvement',
    nom: 'Détecteur de mouvement',
    court: 'Détecteur de mouvement',
    lettre: 'B',
    mots: 'pir présence infrarouge',
    haut: 'L _ N',
    bas: RETOUR,
    signes: ['lampe'],
  }),
  module({
    ...inverse(2, 2, 3),
    type: 'horloge-module',
    nom: 'Interrupteur horaire, contact inverseur',
    court: 'Horloge',
    lettre: 'KT',
    mots: 'programmateur hebdomadaire',
    haut: 'L N .',
    bas: '_ _ . .',
    titre: [0, 12],
  }),
  module({
    // Bornes et numéros d'une notice d'horloge astronomique : L N S en haut, 2 1 4 en bas ; à contrôler sur la sienne.
    type: 'horloge-astro',
    nom: 'Horloge astronomique (lever et coucher du soleil)',
    court: 'Horloge astronomique',
    lettre: 'KT',
    mots: 'interrupteur horaire astro éclairage extérieur parking soleil jour nuit',
    haut: 'L N _ S',
    bas: '_ 2 1 4',
    contacts: [{ genre: 'inverseurBas', place: 2 }],
    titre: [0, 20],
    titreHaut: [0.1, 4],
    passages: [c(4, 3), c(4, 5)],
  }),
  module({
    // C, R, T : commun, repos, travail ; les deux bornes du haut à droite : le bouton de sortie.
    type: 'lecteur-badge',
    nom: 'Lecteur de badge ou clavier à code',
    court: 'Lecteur de badge',
    lettre: 'B',
    mots: 'contrôle accès rfid digicode porte gâche ventouse',
    haut: '+ - _ . .',
    bas: 'C R T',
    contacts: [{ genre: 'inverseurGauche', place: 0 }],
    titre: [13.5, 25],
    titreHaut: [3.6, 7],
    plus: ligne(17.5, 0, 17.5, 1.6) + ligne(22.5, 0, 22.5, 1.6) + ligne(17.5, 1.6, 22, 2.6) + trace('M19.8 2.1V3.7M18.8 3.7H20.8'),
    passages: [c(4, 5), c(4, 6)],
  }),
  module({
    ...inverse(2, 2, 5),
    type: 'crepusculaire-module',
    nom: 'Interrupteur crépusculaire, cellule séparée',
    court: 'Crépusculaire',
    lettre: 'B',
    mots: 'luminosité jour nuit soir éclairage extérieur',
    haut: 'L N .',
    bas: '. . . .',
    signes: ['sonde', 'sonde'],
    titre: [0, 12],
  }),
  module({
    ...inverse(2, 2, 3),
    type: 'thermostat-module',
    nom: 'Thermostat d’ambiance alimenté',
    court: 'Thermostat',
    lettre: 'B',
    mots: 'chauffage température',
    haut: 'L N .',
    bas: '_ _ . .',
    titre: [0, 12],
  }),
  module({
    ...inverse(3, 2, 6),
    type: 'relais-niveau',
    nom: 'Relais de niveau à sondes',
    court: 'Niveau',
    lettre: 'KA',
    mots: 'pompe cuve eau citerne puits',
    haut: 'A1 A2 _ 11',
    bas: 'B1 B2 B3 12 14',
    signes: ['sonde', 'sonde', 'sonde'],
    titre: [0, 16],
  }),
  // Le courant du circuit prioritaire le traverse ; son contact s'ouvre quand il y en a trop.
  module({
    type: 'delesteur',
    nom: 'Relais de délestage',
    court: 'Délestage',
    lettre: 'KA',
    mots: 'délesteur prioritaire courant puissance chauffage',
    haut: '. _ _ .',
    bas: '. _ _ .',
    contacts: [{ genre: 'ouverture', place: 3 }],
    traverse: 0,
    titre: [4, 16],
    passages: [{ a: 0, b: 2, genre: 'ferme' }, c(1, 3)],
  }),
  // Façon de certains relais (réarmement de S12 à S34) ; sur beaucoup d'autres, il part de S33 : voir la notice.
  module({
    type: 'relais-securite',
    nom: 'Relais de sécurité (arrêt d’urgence, deux canaux)',
    court: 'Relais de sécurité',
    lettre: 'KA',
    mots: 'arrêt urgence catégorie barrière protecteur machine',
    haut: 'A1 S11 S12 S21 S22 S34 13 23 41',
    bas: 'A2 _ _ _ _ _ 14 24 42',
    contacts: [
      { genre: 'fermeture', place: 6 },
      { genre: 'fermeture', place: 7 },
      { genre: 'ouverture', place: 8 },
    ],
    titre: [0, 30],
    passages: [c(6, 10), c(7, 11), c(8, 12)],
  }),
];

export const INTERRUPTEURS_MODULES: readonly SymboleLibre[] = [
  {
    type: 'variateur-mural',
    nom: 'Variateur de lumière, deux fils',
    groupe: 'Interrupteurs',
    mots: 'dimmer gradateur rotatif',
    lettre: 'S',
    defauts: { bornes: 'L-1' },
    champs: [CARACTERISTIQUES, { cle: 'bornes', nom: 'Numéros des bornes', genre: 'texte' }],
    dessiner: (p) => {
      const [a = '', b = ''] = String(p.bornes ?? '').split('-');
      return {
        svg: ligne(0, 0, 0, 2.2) + rect(-5, 2.2, 10, 5.6) + gradateur(0, 2.6, 3) + ligne(0, 7.8, 0, H),
        textes: [{ x: 0, y: 7.3, t: t('Variateur'), taille: 1.6, ancre: 'middle' }],
        bornes: [
          { x: 0, y: 0, nom: a, cote: 'haut' },
          { x: 0, y: 4, nom: b, cote: 'bas' },
        ],
        passages: [{ a: 0, b: 1, genre: 'contact' }],
        boite: { x: -5, y: 0, l: 10, h: H },
      };
    },
  },
];

export const RECEPTEURS_MODULES: readonly SymboleLibre[] = [
  moteur('ventilateur-deux-vitesses', 'Ventilation à deux vitesses', 'vmc extracteur double flux grande petite', ['GV', 'PV', 'N'], '1~'),
  // Phase permanente, retour de la lampe, neutre : il continue un peu après l'extinction.
  moteur('extracteur', 'Extracteur temporisé (avec la lumière)', 'ventilateur salle de bain wc', ['L', 'LT', 'N'], '1~', [], false),
  {
    type: 'detecteur-fumee',
    nom: 'Détecteur de fumée, liaison entre détecteurs',
    groupe: 'Récepteurs',
    mots: 'incendie interconnexion alarme',
    lettre: 'B',
    defauts: { haut: 'L N', bas: 'IC' },
    champs: [...DU_RECEPTEUR, HAUT, BAS],
    dessiner: (p) =>
      bloc(numeros(p.haut, 2), numeros(p.bas, 1), [], (l, h) => ({ svg: '', textes: titreDans(t('Détecteur de fumée'), l, h) })),
  },
];

/** Verrouillage mécanique : deux contacteurs qui ne peuvent pas être fermés ensemble. Se pose entre leurs pôles. */
export const VERROUILLAGE: SymboleLibre = {
  type: 'verrouillage',
  nom: 'Verrouillage mécanique entre deux contacteurs',
  groupe: 'Contacts',
  mots: 'interverrouillage inverseur triangle',
  lettre: '',
  defauts: { long: 4 },
  champs: [
    {
      cle: 'long',
      nom: 'Longueur',
      genre: 'choix',
      choix: [2, 4, 6, 8, 10, 12, 14, 16, 20].map((v) => ({ valeur: v, nom: `${String(v * 2.5).replace('.', ',')} mm` })),
    },
  ],
  dessiner: (p) => {
    const l = nombre(p.long, 4) * 2.5;
    const m = l / 2;
    return {
      svg:
        liaison(0, MILIEU, m - 1.5, MILIEU) +
        trace(`M${nb(m - 1.5)} ${nb(MILIEU - 1.2)}H${nb(m + 1.5)}L${nb(m)} ${nb(MILIEU + 1.4)}Z`, '#fff') +
        liaison(m + 1.5, MILIEU, l, MILIEU),
      textes: [],
      bornes: [],
      passages: [],
      boite: { x: 0, y: 3, l, h: 4 },
    };
  },
};
