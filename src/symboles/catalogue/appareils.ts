// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Tableau 2.23 G : appareils d'utilisation (électroménager, chauffage, chauffe-eau,
// moteur, borne de recharge), et appareils absents du tableau (pompe, vanne, chaudière).

import { Crayon } from '../crayon';
import { largeurEm } from '../largeurs';
import type { Dessin } from '../types';
import { AMENEE, boitierAppareil, definir, largeurPourTexte } from './commun';
import { t } from '../../langues';

// ----- Électroménager -----

export type TypeAppareil =
  | 'general'
  | 'cuisiniere'
  | 'micro-ondes'
  | 'four'
  | 'lave-linge'
  | 'seche-linge'
  | 'lave-vaisselle'
  | 'frigo'
  | 'congelateur'
  | 'ventilateur'
  | 'four-vapeur'
  | 'pompe-chaleur';

/**
 * Texte écrit dans le carré du symbole général (ex. « Adoucisseur ») : le carré s'élargit pour
 * le contenir ; un nom long de plusieurs mots passe sur deux lignes (demande du 25/10/2026).
 */
function texteDansLaCase(c: Crayon, texte: string): Dessin {
  const mots = texte.split(/\s+/);
  let lignes = [texte];
  if (texte.length > 10 && mots.length > 1) {
    // Coupure qui donne les deux lignes les plus égales.
    let mieux = 1;
    const ecart = (i: number) => Math.abs(largeurEm(mots.slice(0, i).join(' ')) - largeurEm(mots.slice(i).join(' ')));
    for (let i = 2; i < mots.length; i++) if (ecart(i) < ecart(mieux)) mieux = i;
    lignes = [mots.slice(0, mieux).join(' '), mots.slice(mieux).join(' ')];
  }
  const taille = lignes.length > 1 ? 1.6 : 1.9;
  const l = Math.max(...lignes.map((t) => largeurPourTexte(t, taille, 5)));
  const { cx } = boitierAppareil(c, l, 5);
  // Le texte tourne avec le symbole (dans une colonne, il ne tiendrait pas couché dans la case).
  lignes.forEach((t, i) => c.texte(cx, lignes.length > 1 ? (i - 0.5) * taille * 1.15 : 0, t, { taille, pivote: true }));
  return c.dessin();
}

export function dessinerAppareil(type: TypeAppareil, texte = ''): Dessin {
  const c = new Crayon();
  const nom = texte.trim();
  if (type === 'general' && nom) return texteDansLaCase(c, nom);
  if (type === 'congelateur') {
    const { cx } = boitierAppareil(c, 9, 4.6);
    for (const dx of [-2.8, 0, 2.8]) c.flocon(cx + dx, 0, 1.2);
    return c.dessin();
  }
  const { x, cx } = boitierAppareil(c);
  const point = (px: number, py: number, r = 0.55) => c.cercle(px, py, r, { plein: true });
  switch (type) {
    case 'cuisiniere':
      point(cx - 1.1, -1.1);
      point(cx + 1.1, -1.1);
      point(cx + 1.1, 1.1);
      break;
    case 'micro-ondes':
      for (const y of [-1.2, 0, 1.2]) c.tilde(cx, y, 2.6, 0.75);
      break;
    case 'four':
      c.ligne(x, -1.4, x + 5, -1.4);
      point(cx, 0.6, 0.6);
      break;
    case 'four-vapeur':
      c.ligne(x, -1.4, x + 5, -1.4);
      c.tilde(cx, -0.3, 1.8, 0.5);
      point(cx, 1.2, 0.55);
      break;
    case 'lave-linge':
      c.cercle(cx, 0, 1.6);
      point(cx, 0, 0.6);
      break;
    case 'seche-linge':
      c.ventilateur(cx, -1, 0.55);
      point(cx, 1.1, 0.6);
      break;
    case 'lave-vaisselle': {
      c.cercle(cx, 0, 1);
      for (const [px, py] of [
        [x, -2.5],
        [x + 5, -2.5],
        [x + 5, 2.5],
        [x, 2.5],
      ] as const) {
        const d = Math.hypot(px - cx, py);
        c.ligne(px, py, cx + ((px - cx) / d) * 1, (py / d) * 1);
      }
      break;
    }
    case 'frigo':
      c.flocon(cx, 0, 1.9);
      break;
    case 'ventilateur':
      c.ventilateur(cx, 0, 0.95);
      break;
    case 'pompe-chaleur': {
      // Dessin propre à UniPos Plan (choix de l'utilisateur du 11/11/2026, le RGIE n'en a pas) :
      // le carré d'appareil avec, dedans, la pompe du programme (rond et triangle plein).
      const r = 1.75;
      c.cercle(cx, 0, r);
      c.poly(
        [
          [cx - r / 2, -r * 0.866],
          [cx + r, 0],
          [cx - r / 2, r * 0.866],
        ],
        { ferme: true, plein: true },
      );
      break;
    }
    case 'general':
      break;
  }
  return c.dessin();
}

/** Liste proposée pour le texte du symbole général (demande du 25/10/2026). */
// liste-a-traduire (affichée avec t())
const APPAREILS_SANS_SYMBOLE = [
  'Adoucisseur',
  'Alarme (centrale)',
  'Arrosage automatique',
  'Ascenseur',
  'Aspiration centralisée',
  'Batterie domestique',
  'Box Internet',
  'Broyeur (WC)',
  'Caméras',
  'Cave à vin',
  'Climatisation',
  'Déshumidificateur',
  'Filtration piscine',
  'Hammam',
  'Jacuzzi',
  'Machine à café',
  'Monte-escalier',
  'Pergola',
  'Poêle à pellets',
  'Porte de garage',
  'Portail',
  'Robot tondeuse',
  'Sauna',
  'Store',
  'Tiroir chauffant',
];

export const appareil = definir<{ type: TypeAppareil; texte: string }>({
  id: 'appareil',
  nom: 'Appareil électrodomestique fixe',
  famille: 'appareils',
  origine: 'rgie',
  origineSelon: (o) => (o.type === 'four-vapeur' || o.type === 'pompe-chaleur' ? 'propre' : 'rgie'),
  elementTrik: 'Toestel',
  optionsParDefaut: { type: 'general', texte: '' },
  champs: [
    {
      cle: 'type',
      nom: 'Type',
      type: 'choix',
      choix: [
        { valeur: 'general', nom: 'Appareil (général)' },
        { valeur: 'cuisiniere', nom: 'Cuisinière, taque' },
        { valeur: 'micro-ondes', nom: 'Four à micro-ondes' },
        { valeur: 'four', nom: 'Four électrique' },
        { valeur: 'lave-linge', nom: 'Lave-linge' },
        { valeur: 'seche-linge', nom: 'Sèche-linge' },
        { valeur: 'lave-vaisselle', nom: 'Lave-vaisselle' },
        { valeur: 'frigo', nom: 'Frigo' },
        { valeur: 'congelateur', nom: 'Congélateur' },
        { valeur: 'ventilateur', nom: 'Ventilateur' },
        { valeur: 'four-vapeur', nom: 'Four à vapeur' },
        { valeur: 'pompe-chaleur', nom: 'Pompe à chaleur' },
      ],
    },
    {
      cle: 'texte',
      nom: 'Texte',
      type: 'texte',
      // Seulement pour le symbole général : les autres appareils ont déjà leur dessin du RGIE.
      visible: (o) => o.type === 'general',
      // Appareils d'une maison qui n'ont pas de symbole propre dans le RGIE (tableau 2.13 G).
      suggestions: APPAREILS_SANS_SYMBOLE,
    },
  ],
  dessiner: (o) => dessinerAppareil(o.type, o.texte),
  variantes: [
    { id: 'appareil', nom: 'Appareil électrodomestique fixe (symbole général)', options: {} },
    { id: 'cuisiniere', nom: 'Cuisinière électrique, taque de cuisson', options: { type: 'cuisiniere' } },
    { id: 'micro-ondes', nom: 'Four à micro-ondes', options: { type: 'micro-ondes' } },
    { id: 'four', nom: 'Four électrique', options: { type: 'four' } },
    { id: 'lave-linge', nom: 'Lave-linge', options: { type: 'lave-linge' } },
    { id: 'seche-linge', nom: 'Sèche-linge', options: { type: 'seche-linge' } },
    { id: 'lave-vaisselle', nom: 'Lave-vaisselle', options: { type: 'lave-vaisselle' } },
    { id: 'frigo', nom: 'Frigo', options: { type: 'frigo' } },
    { id: 'congelateur', nom: 'Congélateur, surgélateur', options: { type: 'congelateur' } },
    { id: 'ventilateur', nom: 'Ventilateur', options: { type: 'ventilateur' } },
    { id: 'four-vapeur', nom: 'Four à vapeur', options: { type: 'four-vapeur' } },
    { id: 'pompe-chaleur', nom: 'Pompe à chaleur', options: { type: 'pompe-chaleur' } },
  ],
});

// ----- Chauffage et eau chaude -----

export const chauffage = definir<{ accumulation: boolean; ventilateur: boolean; noye: boolean }>({
  id: 'chauffage',
  nom: 'Appareil de chauffage',
  famille: 'appareils',
  origine: 'rgie',
  origineSelon: (o) => (o.ventilateur && !o.accumulation ? 'propre' : 'rgie'),
  elementTrik: 'Verwarmingstoestel',
  optionsParDefaut: { accumulation: false, ventilateur: false, noye: false },
  champs: [
    { cle: 'accumulation', nom: 'À accumulation', type: 'oui-non' },
    { cle: 'ventilateur', nom: 'Avec ventilateur', type: 'oui-non' },
    // Chauffage par le sol, le mur ou le plafond : différentiel séparé de 100 mA au plus (4.2.4.3 b).
    { cle: 'noye', nom: 'Résistances noyées dans une paroi (sol, mur, plafond)', type: 'oui-non' },
  ],
  dessiner: (o) => {
    const c = new Crayon().ligne(0, 0, AMENEE, 0);
    const x = AMENEE;
    let fin: number;
    if (o.accumulation && o.ventilateur) {
      c.rect(x, -2.4, 9, 4.8)
        .rect(x + 0.7, -1.4, 3.6, 2.8)
        .hachuresRect(x + 0.7, -1.4, 3.6, 2.8, 0.5);
      c.ventilateur(x + 6.7, 0, 0.65);
      fin = x + 9;
    } else if (o.accumulation) {
      c.rect(x, -2.8, 6, 5.6)
        .rect(x + 0.9, -1.9, 4.2, 3.8)
        .hachuresRect(x + 0.9, -1.9, 4.2, 3.8, 0.5);
      fin = x + 6;
    } else if (o.ventilateur) {
      c.rect(x, -2.4, 8.4, 4.8)
        .hachuresRect(x, -2.4, 4.4, 4.8, 0.5)
        .ligne(x + 4.4, -2.4, x + 4.4, 2.4);
      c.ventilateur(x + 6.4, 0, 0.75);
      fin = x + 8.4;
    } else {
      c.rect(x, -3, 4, 6).hachuresRect(x, -3, 4, 6, 0.5);
      fin = x + 4;
    }
    if (o.noye) c.texte((x + fin) / 2, 3.6, t('noyé'), { taille: 1.8, base: 'haut' });
    return c.entree().sortie(fin).dessin();
  },
  variantes: [
    { id: 'chauffage', nom: 'Appareil de chauffage', options: {} },
    { id: 'chauffage-accumulation', nom: 'Appareil de chauffage à accumulation', options: { accumulation: true } },
    {
      id: 'chauffage-accumulation-ventilateur',
      nom: 'Appareil de chauffage à accumulation avec ventilateur incorporé',
      options: { accumulation: true, ventilateur: true },
    },
    { id: 'chauffage-ventilateur', nom: 'Appareil de chauffage avec ventilateur', options: { ventilateur: true } },
    { id: 'chauffage-noye', nom: 'Chauffage noyé dans une paroi (sol, mur, plafond)', options: { noye: true } },
  ],
});

export const chauffeEau = definir<{ accumulation: boolean }>({
  id: 'chauffe-eau',
  nom: 'Chauffe-eau électrique',
  famille: 'appareils',
  origine: 'rgie',
  elementTrik: 'Boiler',
  optionsParDefaut: { accumulation: false },
  champs: [{ cle: 'accumulation', nom: 'À accumulation', type: 'oui-non' }],
  dessiner: (o) => {
    const c = new Crayon().cercle(3, 0, 3);
    if (o.accumulation) c.cercle(3, 0, 2.1).hachuresCercle(3, 0, 2.1, 0.5);
    else c.hachuresCercle(3, 0, 3, 0.55);
    return c.entree().sortie(6).dessin();
  },
  variantes: [
    { id: 'chauffe-eau', nom: 'Chauffe-eau électrique', options: {} },
    { id: 'chauffe-eau-accumulation', nom: 'Chauffe-eau à accumulation', options: { accumulation: true } },
  ],
});

// ----- Moteur, pompe, vanne -----

export const moteur = definir<{ texte: string }>({
  id: 'moteur',
  nom: 'Moteur',
  famille: 'appareils',
  origine: 'rgie',
  elementTrik: 'Motor',
  optionsParDefaut: { texte: 'M' },
  champs: [{ cle: 'texte', nom: 'Texte', type: 'texte', suggestions: ['M', 'M 3~'] }],
  dessiner: (o) =>
    new Crayon()
      .ligne(0, 0, 2, 0)
      .cercle(4.5, 0, 2.5)
      // Texte réduit s'il est long (ex. « M 3~ »), pour rester dans le cercle.
      .texte(4.5, 0, o.texte, { gras: true, taille: Math.min(3, 3.9 / Math.max(0.62, largeurEm(o.texte, true))) })
      .entree()
      .sortie(7)
      .dessin(),
  variantes: [{ id: 'moteur', nom: 'Moteur', options: {} }],
});

export const pompe = definir<object>({
  id: 'pompe',
  nom: 'Pompe',
  famille: 'appareils',
  origine: 'propre',
  elementTrik: 'Pomp',
  optionsParDefaut: {},
  champs: [],
  dessiner: () =>
    new Crayon()
      .ligne(0, 0, 2, 0)
      .cercle(4.5, 0, 2.5)
      // Comme Trikker : triangle plein inscrit dans le cercle, pointe vers la sortie.
      .poly(
        [
          [3.25, -2.17],
          [7, 0],
          [3.25, 2.17],
        ],
        { ferme: true, plein: true },
      )
      .entree()
      .sortie(7)
      .dessin(),
  variantes: [{ id: 'pompe', nom: 'Pompe', options: {} }],
});

export const vanne = definir<{ texte: string }>({
  id: 'vanne',
  nom: 'Vanne motorisée',
  famille: 'appareils',
  origine: 'propre',
  elementTrik: 'Ventiel',
  optionsParDefaut: { texte: 'M' },
  champs: [{ cle: 'texte', nom: 'Texte', type: 'texte', suggestions: ['M', '230V', '24V'] }],
  dessiner: (o) => {
    const c = new Crayon().ligne(0, 0, 1.5, 0);
    c.poly(
      [
        [1.5, -1.4],
        [3.5, 0],
        [1.5, 1.4],
      ],
      { ferme: true },
    );
    c.poly(
      [
        [5.5, -1.4],
        [3.5, 0],
        [5.5, 1.4],
      ],
      { ferme: true },
    );
    const l = largeurPourTexte(o.texte, 1.7, 2.6, true);
    c.ligne(3.5, 0, 3.5, -2.5)
      .rect(3.5 - l / 2, -4.9, l, 2.4)
      .texte(3.5, -3.7, o.texte, { taille: 1.7, gras: true });
    return c.ligne(5.5, 0, 7, 0).entree().sortie(7).dessin();
  },
  variantes: [{ id: 'vanne', nom: 'Vanne motorisée', options: {} }],
});

// ----- Chaudière -----

export type EnergieChaudiere = 'indetermine' | 'solide' | 'liquide' | 'gaz-atmospherique' | 'gaz-ventilateur' | 'electricite';

/**
 * Marque de la source d'énergie sous la flamme, comme Trikker : carré plein (solide), rond
 * plein (liquide), triangle vide (gaz atmosphérique), triangle plein (gaz à ventilateur).
 */
function marqueEnergie(c: Crayon, energie: EnergieChaudiere, cx: number, cy: number): void {
  const triangle = (plein: boolean) =>
    c.poly(
      [
        [cx - 0.65, cy + 0.55],
        [cx + 0.65, cy + 0.55],
        [cx, cy - 0.6],
      ],
      { ferme: true, plein },
    );
  if (energie === 'solide') c.rect(cx - 0.55, cy - 0.55, 1.1, 1.1, { plein: true });
  else if (energie === 'liquide') c.cercle(cx, cy, 0.6, { plein: true });
  else if (energie === 'gaz-atmospherique') triangle(false);
  else if (energie === 'gaz-ventilateur') triangle(true);
}

export const chaudiere = definir<{ energie: EnergieChaudiere }>({
  id: 'chaudiere',
  nom: 'Chaudière',
  famille: 'appareils',
  origine: 'propre',
  elementTrik: 'Ketel',
  description:
    'Rectangle avec une flamme (ou un éclair pour une chaudière électrique) et la marque de la source d’énergie (comme Trikker).',
  optionsParDefaut: { energie: 'indetermine' },
  champs: [
    {
      cle: 'energie',
      nom: "Source d'énergie",
      type: 'choix',
      choix: [
        { valeur: 'indetermine', nom: 'Non précisé' },
        { valeur: 'solide', nom: 'Combustible solide' },
        { valeur: 'liquide', nom: 'Combustible liquide (mazout)' },
        { valeur: 'gaz-atmospherique', nom: 'Gaz atmosphérique' },
        { valeur: 'gaz-ventilateur', nom: 'Gaz à ventilateur' },
        { valeur: 'electricite', nom: 'Électricité' },
      ],
    },
  ],
  dessiner: (o) => {
    const c = new Crayon().ligne(0, 0, AMENEE, 0).rect(AMENEE, -3, 5.4, 6);
    const cx = AMENEE + 2.7;
    const marque = o.energie !== 'indetermine' && o.energie !== 'electricite';
    const cy = marque ? -0.7 : 0;
    if (o.energie === 'electricite') {
      c.droit((d) =>
        d.poly(
          [
            [cx + 0.4, cy - 1.5],
            [cx - 0.6, cy + 0.2],
            [cx + 0.4, cy + 0.2],
            [cx - 0.4, cy + 1.5],
          ],
          { epaisseur: 0.35 },
        ),
      );
    } else {
      c.flamme(cx, cy, 2.9);
    }
    if (marque) marqueEnergie(c, o.energie, cx, 1.85);
    return c
      .entree()
      .sortie(AMENEE + 5.4)
      .dessin();
  },
  variantes: [
    { id: 'chaudiere', nom: 'Chaudière', options: {} },
    { id: 'chaudiere-gaz', nom: 'Chaudière au gaz (atmosphérique)', options: { energie: 'gaz-atmospherique' } },
    { id: 'chaudiere-gaz-ventilateur', nom: 'Chaudière au gaz à ventilateur', options: { energie: 'gaz-ventilateur' } },
    { id: 'chaudiere-mazout', nom: 'Chaudière au mazout', options: { energie: 'liquide' } },
    { id: 'chaudiere-solide', nom: 'Chaudière à combustible solide', options: { energie: 'solide' } },
    { id: 'chaudiere-electrique', nom: 'Chaudière électrique', options: { energie: 'electricite' } },
  ],
});

// ----- Borne de recharge -----

export interface OptionsBorneRecharge {
  /** Puissance (et phases), écrite sous la borne. */
  inscription: string;
  /** Points de connexion : chacun demande son circuit dédié (RGIE L1 7.22.3). */
  points: number;
  /** Détection du courant différentiel continu 6 mA intégrée à la borne (RGIE L1 7.22.4.1). */
  rdcdd: boolean;
  /** Borne qui peut aussi réinjecter l'énergie des batteries du véhicule (RGIE L1 7.22.1). */
  bidirectionnelle: boolean;
}

export const borneRecharge = definir<OptionsBorneRecharge>({
  id: 'borne-recharge',
  nom: 'Borne de charge pour véhicules électriques',
  famille: 'appareils',
  origine: 'rgie',
  description:
    'Tableau 2.23 G. RGIE L1 chapitre 7.22 : un circuit dédié par point de connexion, protégé par un différentiel de 30 mA au plus, de type B ou de type A avec détection du courant continu 6 mA (RDC-DD).',
  optionsParDefaut: { inscription: '', points: 1, rdcdd: false, bidirectionnelle: false },
  champs: [
    { cle: 'inscription', nom: 'Puissance', type: 'texte', suggestions: ['3,7 kW', '7,4 kW', '11 kW', '22 kW'] },
    { cle: 'points', nom: 'Points de connexion', type: 'nombre', min: 1, max: 4 },
    { cle: 'rdcdd', nom: 'Détection courant continu 6 mA intégrée (RDC-DD)', type: 'oui-non' },
    { cle: 'bidirectionnelle', nom: 'Bidirectionnelle (réinjection, V2G)', type: 'oui-non' },
  ],
  dessiner: (o) => {
    const c = new Crayon();
    c.rect(0, -4.2, 4.4, 7.6).rect(0.6, -3.6, 3.2, 1.7).ligne(2.2, -1.3, 2.2, 2.9);
    const petit = { taille: 1.25 };
    c.texte(1.3, -0.5, 'V', petit).texte(1.3, 1.5, 'E', petit).texte(3.1, -0.5, 'E', petit).texte(3.1, 1.5, 'V', petit);
    c.rect(-0.7, 3.4, 5.8, 0.8);
    // Le tuyau part du corps, descend et remonte au pistolet.
    c.poly([
      [4.4, -2.4],
      [4.8, -2.4],
      [4.8, 2.8],
      [5.22, 2.8],
      [5.22, -2.6],
    ]);
    c.rect(5.0, -4.6, 0.45, 2, { plein: true });
    const textes = [
      o.inscription,
      o.points > 1 ? t('{n} points', { n: o.points }) : '',
      o.rdcdd ? 'RDC-DD 6 mA' : '',
      o.bidirectionnelle ? 'V2G' : '',
    ];
    textes.filter(Boolean).forEach((texte, i) => c.petitTexte(2.2, 4.9 + i * 2, texte, { ancre: 'milieu', base: 'haut' }));
    return c.entree(0, 0).sortie(5.4, 0).dessin();
  },
  variantes: [
    { id: 'borne-recharge', nom: 'Borne de charge pour véhicules électriques routiers', options: {} },
    { id: 'borne-recharge-7kw', nom: 'Borne monophasée 7,4 kW, détection 6 mA intégrée', options: { inscription: '7,4 kW', rdcdd: true } },
    { id: 'borne-recharge-tri', nom: 'Borne triphasée 22 kW à deux points de connexion', options: { inscription: '22 kW', points: 2 } },
    { id: 'borne-recharge-v2g', nom: 'Borne bidirectionnelle (V2G)', options: { inscription: '11 kW', bidirectionnelle: true } },
  ],
});

export const appareils = [appareil, chauffage, chauffeEau, moteur, borneRecharge, pompe, vanne, chaudiere];
