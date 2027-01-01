// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Multifilaire libre : protections, contacts, bobines, boutons et capteurs. Les numéros entre crochets sont ceux des
// planches de l'étude (EN 60617 partie 7 ; [t…] : planches « tout »).

import {
  appareil,
  CALIBRE,
  CARACTERISTIQUES,
  cercle,
  CLASSE,
  contact,
  deuxNoms,
  ECART,
  H,
  liaison,
  ligne,
  MILIEU,
  nb,
  nombre,
  nPoles,
  NEUTRE,
  pole,
  poles,
  POUVOIR,
  CABLES,
  SENSIBILITE,
  poussoir,
  puissance,
  rect,
  trace,
  type ChampLibre,
  type DessinLibre,
  type SymboleLibre,
} from './catalogue-base';
import { t } from '../langues';
import { ENTRE_POLES, HAUT_POLE } from './grille';

const plein = (d: string) => trace(d, '#000');

/** Le même appareil, plus haut : ses fils traversent `plus`, dessiné entre 10 mm et la nouvelle longueur. */
function allonger(d: DessinLibre, pas: number, plus: string): DessinLibre {
  const h = pas * 2.5;
  const bas = d.bornes.filter((b) => b.cote === 'bas');
  return {
    ...d,
    svg: d.svg + bas.map((b) => ligne(b.x * 2.5, H, b.x * 2.5, h)).join('') + plus,
    bornes: d.bornes.map((b) => (b.cote === 'bas' ? { ...b, y: pas } : b)),
    boite: { ...d.boite, h },
  };
}

/** Tore autour des conducteurs, relié au mécanisme : la partie différentielle [t203 à t215]. */
const tore = (n: number): string => {
  const l = (n - 1) * ECART;
  return (
    `<ellipse cx="${nb(l / 2)}" cy="12" rx="${nb(l / 2 + 2.2)}" ry="1.1" fill="none" stroke="#000" stroke-width="0.35"/>` +
    trace(`M-2.2 12H-3.6V${MILIEU}H-1.05`).replace('/>', ' stroke-dasharray="1 0.6"/>')
  );
};
const differentiel = (type: string, nom: string, sorte: 'interrupteur' | 'disjoncteur', mots: string): SymboleLibre => {
  const base = appareil(type, nom, sorte, 'Q', 4, mots);
  return {
    ...base,
    defauts: { poles: 4, neutre: true, sensibilite: '' },
    champs: [
      CALIBRE,
      SENSIBILITE,
      CLASSE,
      ...base.champs
        .filter((c) => c !== CALIBRE)
        .map((c) => (c.cle === 'poles' ? { ...c, choix: c.choix!.filter((k) => Number(k.valeur) > 1) } : c)),
    ],
    dessiner: (p) => {
      const n = nombre(p.poles, 4);
      const d = allonger(poles(n, sorte, puissance(n, p.neutre === true), 'ferme'), 6, tore(n));
      return {
        ...d,
        boite: { ...d.boite, x: -4, l: d.boite.l + 1.6 },
      };
    },
  };
};

const fusible = (x: number) => ligne(x, 0, x, H) + rect(x - 1.1, 2.4, 2.2, 5.2) + ligne(x, 2.4, x, 7.6);
/** Fusible porté par la lame d'un sectionneur [146, t162]. */
const lameFusible = (x: number) =>
  `<g transform="translate(${nb(x)} 7.2) rotate(-24.5)">` + rect(-0.75, -4, 1.5, 3) + ligne(0, -4, 0, -1) + '</g>';

// ----- Contacts -----

const TROIS: ChampLibre = {
  cle: 'bornes',
  nom: 'Numéros : commun, repos, travail',
  genre: 'texte',
  suggestions: ['11-12-14', '21-22-24', '15-16-18'],
};
const troisNoms = (v: unknown): [string, string, string] => {
  const [a = '', b = '', c = ''] = String(v ?? '').split(/\s*[-/]\s*/);
  return [a, b, c];
};
/** Contact à deux directions [13] : commun en bas, repos en haut à gauche, travail en haut à droite. */
const deuxDirections = (noms: unknown, plus = '', gauche = 0): DessinLibre => {
  const [c, o, f] = troisNoms(noms);
  return {
    svg: ligne(0, 0, 0, 2.8) + ligne(0, 2.8, 1.9, 2.8) + ligne(5, 0, 5, 2.8) + ligne(5, 7.2, 0.9, 2.1) + ligne(5, 7.2, 5, H) + plus,
    textes: [],
    bornes: [
      { x: 0, y: 0, nom: o, cote: 'haut' },
      { x: ENTRE_POLES, y: 0, nom: f, cote: 'haut' },
      { x: ENTRE_POLES, y: HAUT_POLE, nom: c, cote: 'bas' },
    ],
    passages: [
      { a: 0, b: 2, genre: 'contact' },
      { a: 1, b: 2, genre: 'contact' },
    ],
    boite: { x: -0.6 - gauche, y: 0, l: 6.6 + gauche, h: H },
  };
};

/** Retard : au travail, l'arc s'ouvre vers le contact [26, 28] ; au repos, il lui tourne le dos [27, 29]. */
const parachute = (lame: number, sorte: 'travail' | 'repos') =>
  sorte === 'travail'
    ? ligne(lame, 4.6, -4.6, 4.6) + ligne(lame, 5.4, -4.6, 5.4) + trace('M-3.4 3.1A2 2 0 0 0 -3.4 6.9')
    : ligne(lame, 4.6, -3, 4.6) + ligne(lame, 5.4, -3, 5.4) + trace('M-4.2 3.1A2 2 0 0 1 -4.2 6.9');
const retarde = (
  type: string,
  nom: string,
  genre: 'contact' | 'ouverture',
  sorte: 'travail' | 'repos',
  bornes: string,
  mots: string,
): SymboleLibre => {
  const base = contact(type, nom, genre, mots, bornes, parachute(genre === 'contact' ? -1.05 : 0.8, sorte));
  return { ...base, dessiner: (p) => ({ ...base.dessiner(p), boite: { x: -5.6, y: 0, l: 7.8, h: H } }) };
};

// ----- Boutons et capteurs -----

/** Contact commandé par autre chose qu'une bobine : `signe` est dessiné à gauche, de -`large` à -`pres` mm. */
export const capteur = (
  type: string,
  nom: string,
  genre: 'contact' | 'ouverture',
  lettre: string,
  mots: string,
  signe: string,
  large: number,
  pres: number,
): SymboleLibre => {
  const lame = genre === 'contact' ? -1.05 : 0.8;
  const base = contact(
    type,
    nom,
    genre,
    mots,
    genre === 'contact' ? '13-14' : '21-22',
    (pres ? (signe.includes(CRAN) ? liaisonCran(pres, lame) : liaison(-pres, MILIEU, lame, MILIEU)) : '') + signe,
  );
  return {
    ...base,
    groupe: 'Boutons et capteurs',
    lettre,
    role: undefined,
    dessiner: (p) => ({ ...base.dessiner(p), boite: { x: -Math.max(large + 0.4, 2.4), y: 0, l: Math.max(large + 0.4, 2.4) + 2.2, h: H } }),
  };
};
const COUP_DE_POING = trace('M-5 3.1A1.9 1.9 0 0 0 -5 6.9Z', '#fff');
/** Contact d'une bobine ; numéroté 95 à 98, il est celui d'un relais thermique et en porte le signe [112]. */
const thermique = (base: SymboleLibre): SymboleLibre => ({
  ...base,
  dessiner: (p) => {
    const d = base.dessiner(p);
    if (!/^9[5-8]\b/.test(String(p.bornes ?? ''))) return d;
    return {
      ...d,
      svg: d.svg + trace('M-5.2 3V4H-3.6V6H-5.2V7') + liaison(-3.6, MILIEU, base.type === 'contact-f' ? -1.05 : 0.8, MILIEU),
      boite: { x: -5.6, y: 0, l: 7.8, h: H },
    };
  },
});

/** Position maintenue : le trait mécanique s'interrompt au V. */
export const CRAN = trace('M-3.4 5L-2.9 5.9L-2.4 5');
export const liaisonCran = (gauche: number, droite: number) =>
  liaison(-gauche, MILIEU, -3.4, MILIEU) + liaison(-2.4, MILIEU, droite, MILIEU);
const POSITIVE = cercle(-2.9, 2.6, 1.1) + trace('M-3.6 2.6H-2.3M-2.75 2.15L-2.25 2.6L-2.75 3.05');
export const TOURNANT = trace('M-5.8 6.6H-4.8V3.4H-3.8');
export const PROXIMITE = trace('M-6.4 5L-4.5 3.1L-2.6 5L-4.5 6.9Z', '#fff') + ligne(-5, 3.7, -5, 6.3) + ligne(-4, 3.7, -4, 6.3);
const boite = (dedans: string) => rect(-6.4, 3.2, 3.8, 3.6) + dedans;
/** Lettre dessinée en traits : elle tourne avec le symbole comme le reste de son signe. */
const LETTRE_P = trace('M-5.1 6.1V3.9H-4.3A0.65 0.65 0 0 1 -4.3 5.2H-5.1');
const THETA = `<ellipse cx="-4.5" cy="5" rx="0.75" ry="1.15" fill="none" stroke="#000" stroke-width="0.35"/>` + ligne(-5.2, 5, -3.8, 5);
const FLOTTEUR = `<ellipse cx="-4.6" cy="5" rx="1.9" ry="1" fill="#fff" stroke="#000" stroke-width="0.35"/>` + ligne(-4.6, 4, -4.6, 2.7);
const HORLOGE = cercle(-4.6, 5, 1.8) + trace('M-4.6 3.8V5H-3.7');
const SOLEIL = [0, 45, 90, 135, 180, 225, 270, 315]
  .map((a) => {
    const [c, s] = [Math.cos((a * Math.PI) / 180), Math.sin((a * Math.PI) / 180)];
    return ligne(-4.5 + 0.8 * c, 5 + 0.8 * s, -4.5 + 1.35 * c, 5 + 1.35 * s, 0.25);
  })
  .join('');
/** Contact de position : le triangle est toujours à gauche de la lame, petit côté en haut [41, 42]. */
const CAME = { contact: trace('M-1.26 4.44L-2.35 4.94L-0.32 6.51Z', '#fff'), ouverture: trace('M1.02 4.14L-0.12 3.76L0.26 6.4Z', '#fff') };

// ----- Bobines -----

export const bobine = (type: string, nom: string, lettre: string, mots: string, plus = '', gauche = 0, droite = 0): SymboleLibre => ({
  type,
  nom,
  groupe: 'Commande',
  mots: `${mots} a1 a2`,
  lettre,
  role: 'maitre',
  defauts: { bornes: 'A1-A2' },
  champs: [CARACTERISTIQUES, { cle: 'bornes', nom: 'Numéros des bornes', genre: 'texte', suggestions: ['A1-A2', '1-2'] }],
  dessiner: (p) => {
    const [a, b] = deuxNoms(p.bornes);
    return {
      svg: ligne(0, 0, 0, 3) + rect(-3, 3, 6, 4) + ligne(0, 7, 0, H) + plus,
      textes: [],
      bornes: [
        { x: 0, y: 0, nom: a, cote: 'haut' },
        { x: 0, y: HAUT_POLE, nom: b, cote: 'bas' },
      ],
      passages: [],
      boite: { x: -3 - gauche, y: 0, l: 6 + gauche + droite, h: H },
    };
  },
});

export const PROTECTIONS: readonly SymboleLibre[] = [
  { ...appareil('disjoncteur', 'Disjoncteur', 'disjoncteur', 'Q', 3, 'magnétothermique automate protection'), role: 'maitre' }, // [75]
  {
    // [75] : le même signe, quatre pôles d'office.
    ...appareil(
      'disjoncteur-puissance',
      'Disjoncteur de puissance',
      'disjoncteur',
      'Q',
      4,
      'gros général boîtier moulé compact tgbt cabine',
    ),
    defauts: { poles: 4, neutre: true },
    role: 'maitre',
  },
  {
    // [t186] : disjoncteur avec ses déclencheurs, thermique [112] et à maximum de courant.
    ...appareil('disjoncteur-moteur', 'Disjoncteur moteur', 'disjoncteur', 'Q', 3, 'magnétothermique gv2 protection moteur'),
    role: 'maitre',
    defauts: { poles: 3 },
    champs: [CALIBRE, POUVOIR, ...CABLES, CARACTERISTIQUES],
    dessiner: (p) => {
      const n = nombre(p.poles, 3);
      const l = (n - 1) * ECART + 4.8;
      let cases = '';
      const textes: DessinLibre['textes'] = [];
      for (let i = 0; i < n; i++) {
        const x = i * ECART;
        cases += trace(`M${nb(x)} 9.6V10.9H${nb(x + 1.5)}V13.3H${nb(x)}V14.4`);
        textes.push({ x, y: 17.1, t: 'I >', taille: 1.9, ancre: 'middle' });
      }
      const d = poles(n, 'disjoncteur', puissance(n, false), 'ferme');
      return {
        ...d,
        svg:
          d.svg +
          rect(-2.4, 9.6, l, 4.8) +
          rect(-2.4, 14.4, l, 4) +
          cases +
          d.bornes
            .filter((b) => b.cote === 'bas')
            .map((b) => ligne(b.x * 2.5, 18.4, b.x * 2.5, 20))
            .join(''),
        textes,
        bornes: d.bornes.map((b) => (b.cote === 'bas' ? { ...b, y: 8 } : b)),
        boite: { ...d.boite, h: 20 },
      };
    },
  },
  { ...differentiel('differentiel', 'Interrupteur différentiel', 'interrupteur', 'ddr id 30 ma'), role: 'maitre' }, // [t213 à t215]
  { ...differentiel('disjoncteur-differentiel', 'Disjoncteur différentiel', 'disjoncteur', 'ddr 30 ma'), role: 'maitre' }, // [t203 à t207]
  { ...appareil('interrupteur-sectionneur', 'Interrupteur-sectionneur', 'interrupteur', 'Q', 3, 'interrupteur général'), role: 'maitre' }, // [78]
  { ...appareil('sectionneur', 'Sectionneur', 'sectionneur', 'Q', 3), role: 'maitre' }, // [76]
  {
    // [139]
    ...appareil('fusible', 'Fusible', 'contact', 'F', 1, 'cartouche'),
    dessiner: (p) => {
      const n = nombre(p.poles, 1);
      const d = poles(n, 'contact', puissance(n, p.neutre === true), 'ferme');
      return { ...d, svg: Array.from({ length: n }, (_, i) => fusible(i * ECART)).join('') };
    },
  },
  {
    // [146]
    ...appareil('sectionneur-fusibles', 'Sectionneur à fusibles', 'sectionneur', 'Q', 3, 'porte-fusible cartouche coupe-circuit'),
    role: 'maitre',
    dessiner: (p) => {
      const n = nombre(p.poles, 3);
      const d = poles(n, 'sectionneur', puissance(n, p.neutre === true), 'ferme');
      // Le neutre n'a pas de fusible : une lame simple.
      const avec = p.neutre === true ? n - 1 : n;
      return { ...d, svg: d.svg + Array.from({ length: avec }, (_, i) => lameFusible(i * ECART)).join('') };
    },
  },
  {
    // [112]
    type: 'relais-thermique',
    nom: 'Relais thermique',
    groupe: 'Protection et coupure',
    mots: 'surcharge moteur f',
    lettre: 'F',
    role: 'maitre',
    defauts: { poles: 3 },
    champs: [CALIBRE, CARACTERISTIQUES, nPoles(3)],
    dessiner: (p) => {
      const n = nombre(p.poles, 3);
      const d = poles(n, 'contact', puissance(n, false), 'ferme');
      let svg = rect(-2.4, 2, (n - 1) * ECART + 4.8, 6);
      for (let i = 0; i < n; i++) {
        const x = i * ECART;
        svg += trace(`M${nb(x)} 0V3.6H${nb(x + 1.5)}V6.4H${nb(x)}V${H}`);
      }
      return { ...d, svg };
    },
  },
  {
    // [150] : une branche par conducteur, la terre en bas.
    type: 'parafoudre',
    nom: 'Parafoudre',
    groupe: 'Protection et coupure',
    mots: 'surtension foudre spd',
    lettre: 'F',
    defauts: { poles: 4, neutre: true },
    champs: [CARACTERISTIQUES, nPoles(4), NEUTRE],
    dessiner: (p) => {
      const n = nombre(p.poles, 4);
      const l = (n - 1) * ECART;
      const nom = (i: number) => (p.neutre === true && i === n - 1 ? 'N' : `L${i + 1}`);
      const svg = Array.from({ length: n }, (_, i) => {
        const x = i * ECART;
        return (
          ligne(x, 0, x, 2) +
          rect(x - 1.2, 2, 2.4, 5) +
          ligne(x, 2, x, 3.2) +
          plein(`M${nb(x - 0.75)} 3.2H${nb(x + 0.75)}L${nb(x)} 5Z`) +
          ligne(x, 7, x, 8.5)
        );
      }).join('');
      return {
        svg: svg + (n > 1 ? ligne(0, 8.5, l, 8.5) : '') + ligne(0, 8.5, 0, H),
        textes: [],
        bornes: [
          ...Array.from({ length: n }, (_, i) => ({ x: i * ENTRE_POLES, y: 0, nom: nom(i), cote: 'haut' as const })),
          { x: 0, y: HAUT_POLE, nom: 'PE', cote: 'bas' },
        ],
        passages: [],
        boite: { x: -1.8, y: 0, l: l + 3.6, h: H },
      };
    },
  },
];

export const CONTACTS: readonly SymboleLibre[] = [
  {
    ...appareil('contacteur-poles', 'Contacteur : contacts de puissance', 'contacteur', 'KM', 3, 'km pôles'),
    groupe: 'Contacts',
    role: 'contact',
  }, // [72]
  thermique(contact('contact-f', 'Contact à fermeture (NO)', 'contact', 'no travail auxiliaire', '13-14')), // [10]
  thermique(contact('contact-o', 'Contact à ouverture (NF)', 'ouverture', 'nc nf repos auxiliaire', '21-22')), // [12]
  {
    ...contact('contact-inverseur', 'Contact inverseur', 'contact', 'nonc deux directions commun', '11-12-14'), // [13]
    champs: [CARACTERISTIQUES, TROIS],
    dessiner: (p) => deuxDirections(p.bornes),
  },
  retarde('contact-f-travail', 'Contact à fermeture, retardé au travail', 'contact', 'travail', '17-18', 'temporisé kt tempo'), // [26]
  retarde('contact-o-travail', 'Contact à ouverture, retardé au travail', 'ouverture', 'travail', '15-16', 'temporisé kt tempo'), // [28]
  retarde('contact-f-repos', 'Contact à fermeture, retardé au repos', 'contact', 'repos', '17-18', 'temporisé kt tempo minuterie'), // [27]
  retarde('contact-o-repos', 'Contact à ouverture, retardé au repos', 'ouverture', 'repos', '15-16', 'temporisé kt tempo'), // [29]
  {
    ...contact('contact-inverseur-travail', 'Contact inverseur, retardé au travail', 'contact', 'temporisé kt tempo commun', '15-16-18'), // [t281]
    champs: [CARACTERISTIQUES, TROIS],
    dessiner: (p) => deuxDirections(p.bornes, parachute(3.1, 'travail'), 5),
  },
  {
    // [t308]
    ...contact(
      'contact-horloge',
      'Contact d’horloge',
      'contact',
      'interrupteur horaire programmateur',
      '1-2',
      liaison(-2.8, MILIEU, -1.05, MILIEU) + HORLOGE,
    ),
    dessiner: (p) => {
      const d = poles(1, 'contact', () => deuxNoms(p.bornes), 'contact');
      return { ...d, svg: d.svg + liaison(-2.8, MILIEU, -1.05, MILIEU) + HORLOGE, boite: { x: -6.8, y: 0, l: 9, h: H } };
    },
  },
];

export const COMMANDES: readonly SymboleLibre[] = [
  bobine('bobine', 'Bobine de contacteur', 'KM', 'km'), // [92]
  bobine('bobine-relais', 'Bobine de relais', 'KA', 'ka relais auxiliaire'), // [92]
  bobine('telerupteur', 'Télérupteur', 'KA', 'relais pas à pas impulsion éclairage', trace('M-1.9 6H0V4H1.9')), // [t256]
  bobine(
    'bobine-travail',
    'Relais retardé au travail',
    'KT',
    'temporisé tempo minuterie',
    rect(-5.4, 3, 2.4, 4) + trace('M-5.4 3L-3 7M-3 3L-5.4 7'),
    2.4,
  ), // [99]
  bobine('bobine-repos', 'Relais retardé au repos (minuterie)', 'KT', 'temporisé tempo escalier', rect(-5.4, 3, 2.4, 4, true), 2.4), // [98]
  bobine('clignoteur', 'Relais clignotant', 'KT', 'clignoteur', rect(-5.4, 3, 2.4, 4) + trace('M-4.9 5.8H-4.5V4.2H-3.9V5.8H-3.5'), 2.4), // [t251]
  {
    // [t525] : moteur de l'horloge ; ses contacts sont les « Contact d'horloge ».
    ...bobine('horloge', 'Horloge (alimentation)', 'KT', 'interrupteur horaire programmateur'),
    defauts: { bornes: 'L-N' },
    dessiner: (p) => {
      const [a, b] = deuxNoms(p.bornes);
      return {
        svg: ligne(0, 0, 0, 2.2) + cercle(0, 5, 2.8) + trace('M0 3.1V5H1.5') + ligne(0, 7.8, 0, H),
        textes: [],
        bornes: [
          { x: 0, y: 0, nom: a, cote: 'haut' },
          { x: 0, y: HAUT_POLE, nom: b, cote: 'bas' },
        ],
        passages: [],
        boite: { x: -2.8, y: 0, l: 5.6, h: H },
      };
    },
  },
  {
    ...bobine(
      'electrovanne',
      'Électrovanne',
      'Y',
      'vanne eau gaz',
      liaison(3, MILIEU, 6.2, MILIEU) + trace('M4.9 3H7.5L4.9 7H7.5Z'),
      0,
      4.8,
    ),
    role: undefined,
  }, // organe de commande, liaison mécanique et vanne
  // La gâche du RGIE (tableau 2.23, G) : l'enroulement dans son cadre et le pêne en biseau. La ventouse n'a pas de symbole : son nom dans un rectangle.
  {
    ...bobine(
      'gache-electrique',
      'Gâche électrique de porte',
      'Y',
      'serrure ouvre-porte badge',
      trace('M-3 5H-2A0.5 0.6 0 0 1 -1 5A0.5 0.6 0 0 1 0 5A0.5 0.6 0 0 1 1 5A0.5 0.6 0 0 1 2 5H3') + trace('M3 3L5.6 7H3Z', '#fff'),
      0,
      2.8,
    ),
    role: undefined,
    defauts: { bornes: '+--' },
  },
  {
    ...bobine('ventouse', 'Ventouse électromagnétique de porte', 'Y', 'serrure aimant badge issue'),
    role: undefined,
    defauts: { bornes: '+--' },
    dessiner: (p) => {
      const [a, b] = deuxNoms(p.bornes);
      return {
        svg: ligne(0, 0, 0, 2.2) + rect(-5, 2.2, 10, 5.6) + ligne(0, 7.8, 0, H),
        textes: [{ x: 0, y: 5.8, t: t('Ventouse'), taille: 1.7, ancre: 'middle' }],
        bornes: [
          { x: 0, y: 0, nom: a, cote: 'haut' },
          { x: 0, y: HAUT_POLE, nom: b, cote: 'bas' },
        ],
        passages: [],
        boite: { x: -5, y: 0, l: 10, h: H },
      };
    },
  },
];

export const BOUTONS: readonly SymboleLibre[] = [
  poussoir('poussoir-f', 'Bouton-poussoir à fermeture', 'contact', '13-14'), // [36]
  poussoir('poussoir-o', 'Bouton-poussoir à ouverture (arrêt)', 'ouverture', '21-22'), // [36]
  {
    // [40] : un contact, ou deux pour un relais de sécurité à deux canaux.
    ...capteur('arret-urgence', 'Arrêt d’urgence', 'ouverture', 'S', 'coup de poing', COUP_DE_POING + CRAN + POSITIVE, 7, 5),
    defauts: { bornes: '21-22', contacts: 1, bornes2: '11-12' },
    champs: [
      CARACTERISTIQUES,
      {
        cle: 'contacts',
        nom: 'Contacts',
        genre: 'choix',
        choix: [
          { valeur: 1, nom: 'Un contact' },
          { valeur: 2, nom: 'Deux contacts (deux canaux)' },
        ],
      },
      { cle: 'bornes', nom: 'Numéros des bornes', genre: 'texte' },
      { cle: 'bornes2', nom: 'Numéros du deuxième contact', genre: 'texte' },
    ],
    dessiner: (p) => {
      const un = capteur('', '', 'ouverture', '', '', COUP_DE_POING + CRAN + POSITIVE, 7, 5).dessiner(p);
      if (p.contacts !== 2) return un;
      const d = poles(2, 'ouverture', (i) => deuxNoms(i ? p.bornes2 : p.bornes), 'contact');
      return {
        ...d,
        svg: un.svg + pole(2 * ECART, 'ouverture') + liaison(0.8, MILIEU, 2 * ECART + 0.8, MILIEU),
        bornes: d.bornes.map((b) => (b.x ? { ...b, x: 2 * ENTRE_POLES } : b)),
        boite: { ...un.boite!, l: un.boite!.l + 2 * ECART },
      };
    },
  },
  capteur('commutateur', 'Commutateur 0 - 1', 'contact', 'S', 'bouton tournant sélecteur interrupteur', TOURNANT + CRAN, 5.8, 4.8), // [t442]
  {
    // [t439] : un contact par position, une seule commande.
    ...capteur('commutateur-3', 'Commutateur 1 - 0 - 2', 'contact', 'S', 'bouton tournant sélecteur manuel auto', '', 5.8, 4.8),
    defauts: { bornes: '13-14', bornes2: '23-24', un: '1', deux: '2' },
    champs: [
      CARACTERISTIQUES,
      { cle: 'un', nom: 'Position de gauche', genre: 'texte', suggestions: ['1', 'MAN', 'I'] },
      { cle: 'bornes', nom: 'Numéros des bornes, position de gauche', genre: 'texte' },
      { cle: 'deux', nom: 'Position de droite', genre: 'texte', suggestions: ['2', 'AUTO', 'II'] },
      { cle: 'bornes2', nom: 'Numéros des bornes, position de droite', genre: 'texte' },
    ],
    dessiner: (p) => {
      const d = poles(2, 'contact', (i) => deuxNoms(i ? p.bornes2 : p.bornes), 'contact');
      return {
        ...d,
        // 10 mm entre les deux contacts : la place d'écrire AUTO.
        svg: pole(0, 'contact') + pole(2 * ECART, 'contact') + liaisonCran(4.8, 2 * ECART - 1.05) + TOURNANT + CRAN,
        bornes: d.bornes.map((b) => (b.x ? { ...b, x: 2 * ENTRE_POLES } : b)),
        textes: [
          { x: 0.8, y: 4.3, t: String(p.un ?? ''), taille: 1.7, gras: true },
          { x: 2 * ECART + 0.8, y: 4.3, t: String(p.deux ?? ''), taille: 1.7, gras: true },
        ],
        boite: { x: -6.2, y: 0, l: 2 * ECART + 8.4, h: H },
      };
    },
  },
  capteur('fin-de-course-f', 'Fin de course à fermeture', 'contact', 'S', 'interrupteur de position porte', CAME.contact, 2.6, 0), // [41]
  capteur('fin-de-course-o', 'Fin de course à ouverture', 'ouverture', 'S', 'interrupteur de position porte', CAME.ouverture, 0, 0), // [42]
  capteur('proximite-f', 'Détecteur de proximité à fermeture', 'contact', 'B', 'inductif capteur', PROXIMITE, 6.4, 2.6), // [136]
  {
    // [t467] : trois fils, sortie à droite.
    type: 'proximite-3',
    nom: 'Détecteur de proximité, 3 fils',
    groupe: 'Boutons et capteurs',
    mots: 'inductif capteur pnp npn bn bu bk',
    lettre: 'B',
    defauts: {},
    champs: [CARACTERISTIQUES],
    dessiner: () => ({
      svg:
        ligne(0, 0, 0, 2) +
        rect(-3, 2, 6, 6) +
        ligne(0, 8, 0, H) +
        ligne(3, 5, 5, 5) +
        trace('M-1.9 5L0 3.1L1.9 5L0 6.9Z') +
        ligne(-0.5, 3.7, -0.5, 6.3) +
        ligne(0.5, 3.7, 0.5, 6.3),
      textes: [],
      bornes: [
        { x: 0, y: 0, nom: 'BN', cote: 'haut' },
        { x: 0, y: HAUT_POLE, nom: 'BU', cote: 'bas' },
        { x: 2, y: 2, nom: 'BK', cote: 'droite' },
      ],
      passages: [],
      boite: { x: -3, y: 0, l: 8, h: H },
    }),
  },
  capteur('pressostat-f', 'Pressostat à fermeture', 'contact', 'B', 'pression', boite(LETTRE_P), 6.4, 2.6), // [t499]
  capteur('pressostat-o', 'Pressostat à ouverture', 'ouverture', 'B', 'pression', boite(LETTRE_P), 6.4, 2.6), // [t501]
  capteur('thermostat-f', 'Thermostat à fermeture', 'contact', 'B', 'température', boite(THETA), 6.4, 2.6), // [t509]
  capteur('thermostat-o', 'Thermostat à ouverture', 'ouverture', 'B', 'température chauffage', boite(THETA), 6.4, 2.6), // [t509]
  capteur('flotteur-f', 'Flotteur à fermeture', 'contact', 'B', 'niveau eau pompe', FLOTTEUR, 6.5, 2.7), // [t495]
  capteur('flotteur-o', 'Flotteur à ouverture', 'ouverture', 'B', 'niveau eau pompe', FLOTTEUR, 6.5, 2.7), // [t494]
  capteur(
    'crepusculaire',
    'Interrupteur crépusculaire',
    'contact',
    'B',
    'luminosité jour nuit',
    boite(cercle(-4.5, 5, 0.5) + SOLEIL),
    6.4,
    2.6,
  ), // [t483]
];
