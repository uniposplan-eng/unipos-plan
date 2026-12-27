// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Tableau 2.23 B (appareillage) et éléments de raccordement : tableaux, boîtes,
// coffret de branchement, compteur, bornes.

import { Crayon } from '../crayon';
import { AMENEE, definir, largeurPourTexte } from './commun';
import { dessinerTerre } from './protections';
import { t } from '../../langues';

export const tableau = definir<{ canalisations: number; nom: string }>({
  id: 'tableau',
  nom: 'Tableau de répartition et de manœuvre',
  famille: 'appareillage',
  origine: 'rgie',
  elementTrik: 'Verdeelbord',
  description:
    'Rectangle du tableau 2.23 B, surtout utilisé sur le plan de position. Sur le schéma unifilaire, le tableau est dessiné par son jeu de barres.',
  optionsParDefaut: { canalisations: 0, nom: '' },
  champs: [
    { cle: 'canalisations', nom: 'Canalisations dessinées', type: 'nombre', min: 0, max: 12 },
    { cle: 'nom', nom: 'Marque du tableau', type: 'texte', suggestions: ['A', 'B', 'C'] },
  ],
  dessiner: (o) => {
    const c = new Crayon();
    const n = Math.max(0, Math.round(o.canalisations));
    const l = Math.max(10, n * 2 + 1);
    const h = 2.6;
    c.rect(0, -h / 2, l, h);
    if (o.nom) c.texte(l / 2, 0, o.nom, { gras: true });
    if (n === 0) return c.entree(0, 0).dessin();
    const pas = l / (n + 1);
    for (let i = 1; i <= n; i++) {
      c.ligne(i * pas, -h / 2, i * pas, -h / 2 - 3);
      c.connexion(`sortie-${i}`, i * pas, -h / 2 - 3, 'haut');
    }
    c.ligne(l / 2, h / 2, l / 2, h / 2 + 2.4);
    return c.entree(l / 2, h / 2 + 2.4, 'bas').dessin();
  },
  variantes: [
    { id: 'tableau', nom: 'Tableau (représentation générale)', options: {} },
    {
      id: 'tableau-5-canalisations',
      nom: 'Tableau avec 5 canalisations électriques',
      options: { canalisations: 5 },
      note: 'Exemple du tableau 2.23 B',
    },
    { id: 'tableau-nomme', nom: 'Tableau avec sa marque', options: { nom: 'A' } },
  ],
});

export const boite = definir<{ derivation: boolean }>({
  id: 'boite',
  nom: 'Boîte électrique',
  famille: 'appareillage',
  origine: 'rgie',
  elementTrik: 'Aftakkast',
  optionsParDefaut: { derivation: false },
  champs: [{ cle: 'derivation', nom: 'Boîte de connexion, de dérivation', type: 'oui-non' }],
  dessiner: (o) => {
    const c = new Crayon().cercle(2, 0, 2);
    if (o.derivation) c.cercle(2, 0, 0.75, { plein: true });
    return c.entree().sortie(4).connexion('derivation-haut', 2, -2, 'haut').connexion('derivation-bas', 2, 2, 'bas').dessin();
  },
  variantes: [
    { id: 'boite', nom: 'Boîte (symbole général)', options: {} },
    { id: 'boite-derivation', nom: 'Boîte de connexion, de dérivation, de raccordement', options: { derivation: true } },
  ],
});

export const coffretBranchement = definir<object>({
  id: 'coffret-branchement',
  nom: 'Coffret de branchement',
  famille: 'appareillage',
  origine: 'rgie',
  optionsParDefaut: {},
  champs: [],
  dessiner: () => new Crayon().ligne(0, 0, 10, 0).rect(2, -0.85, 6, 1.7).cercle(5, 0, 0.35, { plein: true }).entree().sortie(10).dessin(),
  variantes: [{ id: 'coffret-branchement', nom: 'Coffret de branchement', options: {} }],
});

export const sectionneurTerre = definir<object>({
  id: 'sectionneur-terre',
  nom: 'Sectionneur de terre',
  famille: 'appareillage',
  origine: 'rgie',
  optionsParDefaut: {},
  champs: [],
  dessiner: () => {
    const c = new Crayon();
    const paire = (x: number) => c.ligne(x, -1.1, x, 1.1).ligne(x + 0.5, -1.1, x + 0.5, 1.1);
    c.ligne(0, 0, 1.6, 0);
    paire(1.6);
    c.ligne(2.1, 0, 6.4, 0);
    paire(6.4);
    c.ligne(6.9, 0, 8.5, 0);
    return c.entree().sortie(8.5).dessin();
  },
  variantes: [{ id: 'sectionneur-terre', nom: 'Sectionneur de terre', options: {} }],
});

/** Sens de l'énergie comptée. Vide : le compteur du tableau 2.23 G, sans flèche. */
export type SensCompteur = '' | 'vers' | 'depuis' | 'deux';

/**
 * Flèche du sens de comptage, dans la bande du haut (IEC 60617 : 08-04-05 énergie reçue du jeu de barres,
 * 08-04-06 délivrée au jeu de barres, 08-04-07 dans les deux sens). Le petit trait est le jeu de barres :
 * à gauche comme dans la norme, sauf avant le tableau (`amont`), dessiné à droite sur la ligne du réseau.
 */
function flecheComptage(c: Crayon, sens: SensCompteur, x1: number, x2: number, y: number, amont: boolean): void {
  const [barre, bout] = amont ? [x2, x1] : [x1, x2];
  const d = Math.sign(bout - barre);
  const milieu = (barre + bout) / 2;
  const [tete, trait] = [1.15, 0.22];
  c.ligne(barre, y - 0.55, barre, y + 0.55, { epaisseur: trait });
  const pointe = (x: number, vers: number) =>
    c.poly(
      [
        [x, y],
        [x - vers * tete, y - 0.5],
        [x - vers * tete, y + 0.5],
      ],
      { ferme: true, plein: true, epaisseur: 0.1 },
    );
  c.ligne(barre, y, bout, y, { epaisseur: trait });
  if (sens === 'vers') pointe(milieu - (d * tete) / 2, -d);
  else if (sens === 'depuis') pointe(milieu + (d * tete) / 2, d);
  else {
    pointe(milieu - d * (0.3 + tete), -d);
    pointe(milieu + d * (0.3 + tete), d);
  }
}

export const compteur = definir<{ texte: string; courant: string | number; sens: SensCompteur; amont?: boolean; colonne?: boolean }>({
  id: 'compteur',
  nom: 'Compteur',
  famille: 'appareillage',
  origine: 'rgie',
  elementTrik: 'Teller',
  description: 'Compteur kWh (tableau 2.23 G). Avec une flèche : sens de comptage de la norme IEC 60617 (08-04-05 à 08-04-07).',
  optionsParDefaut: { texte: 'kWh', courant: '', sens: '' },
  // La flèche n'est pas au tableau 2.23 : ce compteur est défini par la légende (RGIE Livre 1, 3.1.2.1).
  origineSelon: (o) => (o.sens ? 'iec' : 'rgie'),
  champs: [
    { cle: 'texte', nom: 'Texte', type: 'texte', suggestions: ['kWh', 'kWh J/N', 'kWh ⇄'] },
    // Courant du compteur (ou du disjoncteur de branchement), écrit sous le cadre (demande du 23/10/2026).
    { cle: 'courant', nom: 'Courant (ampérage)', type: 'valeur', suggestions: [25, 32, 40, 50, 63, 80, 100], unite: 'A', nombre: true },
    {
      cle: 'sens',
      nom: 'Sens du comptage',
      type: 'choix',
      choix: [
        { valeur: '', nom: 'Sans flèche' },
        { valeur: 'vers', nom: 'Vers le tableau (compteur vert)' },
        { valeur: 'depuis', nom: 'Depuis le tableau' },
        { valeur: 'deux', nom: 'Dans les deux sens' },
      ],
    },
  ],
  dessiner: (o) => {
    const c = new Crayon();
    // Le cadre s'élargit si le texte est long.
    const taille = o.texte.length > 4 ? 1.6 : 1.9;
    const l = largeurPourTexte(o.texte, taille, 5.6);
    const h = 5;
    // Bande plus haute quand elle porte la flèche (un tiers du cadre, comme dans la norme) ; même cadre.
    const bande = o.sens ? 1.7 : 1.1;
    // Dans une colonne (option `colonne`, donnée par le placement), il reste droit comme celui du réseau : bande
    // en haut, texte couché, fil par le bas et par le haut (sa demande du 23/12/2026 ; avant, il était tourné).
    const debout = o.colonne === true;
    const [x0, cy] = debout ? [-l / 2, -AMENEE - h / 2] : [AMENEE, 0];
    if (debout) c.ligne(0, 0, 0, -AMENEE);
    else c.ligne(0, 0, AMENEE, 0);
    c.rect(x0, cy - h / 2, l, h).ligne(x0, cy - h / 2 + bande, x0 + l, cy - h / 2 + bande);
    if (o.sens) flecheComptage(c, o.sens, x0 + 0.7, x0 + l - 0.7, cy - h / 2 + bande / 2, o.amont === true);
    c.texte(x0 + l / 2, cy + (o.sens ? 0.85 : 0.6), o.texte, { taille, pivote: true });
    const courant = String(o.courant ?? '')
      .trim()
      .replace('.', ',');
    const amperes = /^[\d,]+$/.test(courant) ? `${courant} A` : courant;
    if (courant && debout) c.texte(x0 + l + 0.6, cy, amperes, { taille: 1.9, ancre: 'debut' });
    else if (courant) c.texte(x0 + l / 2, h / 2 + 2.2, amperes, { taille: 1.9, pivote: true });
    return debout
      ? c
          .entree(0, 0, 'bas')
          .sortie(0, -AMENEE - h, 'haut')
          .dessin()
      : c
          .entree()
          .sortie(AMENEE + l)
          .dessin();
  },
  variantes: [
    { id: 'compteur-kwh', nom: 'Compteur kWh', options: {} },
    { id: 'compteur-vert', nom: 'Compteur vert (énergie produite, vers le tableau)', options: { sens: 'vers' } },
    { id: 'compteur-depuis', nom: 'Compteur (énergie venant du tableau)', options: { sens: 'depuis' } },
    { id: 'compteur-deux-sens', nom: 'Compteur (énergie dans les deux sens)', options: { sens: 'deux' } },
  ],
});

export const barretteTerre = definir<object>({
  id: 'barrette-terre',
  nom: 'Barrette de terre',
  famille: 'appareillage',
  origine: 'propre',
  elementTrik: 'Aardingsstrip',
  description: 'Barrette (borne principale) de terre : absente du tableau 2.23, elle figure dans la légende.',
  optionsParDefaut: {},
  champs: [],
  dessiner: () => {
    const c = new Crayon().rect(0, -0.8, 8, 1.6);
    for (const x of [2, 4, 6]) c.cercle(x, 0, 0.4);
    c.inclure(dessinerTerre(), { dx: 4, dy: 0.8 });
    return c.entree(0, 0).sortie(8).dessin();
  },
  variantes: [{ id: 'barrette-terre', nom: 'Barrette de terre', options: {} }],
});

export const borne = definir<{ pleine: boolean }>({
  id: 'borne',
  nom: 'Borne, point de raccordement',
  famille: 'appareillage',
  origine: 'iec',
  elementTrik: 'Aansluitklem',
  description: 'Borne (petit cercle) ou point de raccordement (point plein), formes usuelles de la norme IEC 60617.',
  optionsParDefaut: { pleine: false },
  champs: [{ cle: 'pleine', nom: 'Point plein (point de raccordement)', type: 'oui-non' }],
  dessiner: (o) => new Crayon().ligne(0, 0, 1.4, 0).cercle(2, 0, 0.6, { plein: o.pleine }).entree().sortie(2.6).dessin(),
  variantes: [
    { id: 'borne', nom: 'Borne de raccordement', options: {} },
    { id: 'point-raccordement', nom: 'Point de raccordement', options: { pleine: true } },
  ],
});

/**
 * Jeu de barres (bornier de répartition) : le trait de répartition entouré d'un cadre en pointillés
 * noirs, ses départs partent du trait (choix de l'utilisateur du 3/11/2026 : un départ par endroit
 * du bornier, pas tous d'un même point). Le RGIE n'a pas de symbole de bornier : dessin propre,
 * expliqué dans la légende (RGIE Livre 1, 3.1.2.1.a).
 */
export const jeuDeBarres = definir<Record<string, never>>({
  id: 'jeu-de-barres',
  nom: 'Jeu de barres (bornier)',
  famille: 'appareillage',
  origine: 'propre',
  description: 'Trait de répartition dans un cadre en pointillés ; chaque départ part du trait.',
  optionsParDefaut: {},
  champs: [],
  dessiner: () =>
    new Crayon()
      .ligne(0, 0, 1.5, 0)
      .ligne(1.5, -2.4, 1.5, 2.4)
      .ligne(1.5, -1.8, 3.6, -1.8)
      .ligne(1.5, 0, 3.6, 0)
      .ligne(1.5, 1.8, 3.6, 1.8)
      .rect(0.8, -3.1, 1.4, 6.2, { tirets: true })
      .entree()
      .sortie(3.6)
      .dessin(),
  variantes: [{ id: 'jeu-de-barres', nom: 'Jeu de barres (bornier)', options: {} }],
});

export const petitAppareil = definir<{ texte: string }>({
  id: 'petit-appareil',
  nom: 'Petit appareil',
  famille: 'appareillage',
  origine: 'propre',
  elementTrik: 'ToestelKlein',
  description: 'Petit carré avec un texte libre (ex. « C » pour une centrale).',
  optionsParDefaut: { texte: 'C' },
  champs: [{ cle: 'texte', nom: 'Texte', type: 'texte', suggestions: ['C', 'R', 'A'] }],
  dessiner: (o) => {
    const l = largeurPourTexte(o.texte, 2.2, 3.6);
    return new Crayon()
      .ligne(0, 0, 1.6, 0)
      .rect(1.6, -1.8, l, 3.6)
      .texte(1.6 + l / 2, 0, o.texte, { taille: 2.2 })
      .entree()
      .sortie(1.6 + l)
      .dessin();
  },
  variantes: [
    { id: 'petit-appareil', nom: 'Petit appareil', options: {} },
    { id: 'petit-appareil-texte', nom: 'Petit appareil « R »', options: { texte: 'R' } },
  ],
});

/** Couleurs proposées pour un texte libre (le noir du schéma par défaut). */
export const COULEURS_TEXTE = [
  { valeur: '#111111', nom: 'Noir' },
  { valeur: '#c62828', nom: 'Rouge' },
  { valeur: '#1d4ed8', nom: 'Bleu' },
  { valeur: '#15803d', nom: 'Vert' },
  { valeur: '#c2410c', nom: 'Orange' },
  { valeur: '#6b7280', nom: 'Gris' },
] as const;

/**
 * Texte libre (annotation, « Nota » dans Trikker) : il se place comme un symbole, sur un point
 * orange, et le fil peut continuer après lui. Écrit à l'horizontale, il coupe le fil
 * (« —— Prise sol —— ») ; à la verticale, il se lève au-dessus du fil.
 */
export const texteLibre = definir<{ texte: string; taille: number; couleur: string; vertical: boolean }>({
  id: 'texte-libre',
  nom: 'Texte',
  famille: 'appareillage',
  origine: 'propre',
  elementTrik: 'Nota',
  description: 'Texte libre écrit sur le schéma (remarque, nom d’un appareil, tension…), en couleur au besoin.',
  optionsParDefaut: { texte: 'Texte', taille: 2.5, couleur: '#111111', vertical: false },
  champs: [
    { cle: 'texte', nom: 'Texte', type: 'texte', suggestions: ['220V', '400V', 'Prise sol', 'Extracteur', 'Hotte', 'PAC'] },
    {
      cle: 'taille',
      nom: 'Taille du texte',
      type: 'choix',
      choix: [
        { valeur: 1.8, nom: 'Petit' },
        { valeur: 2.5, nom: 'Normal' },
        { valeur: 3.5, nom: 'Grand' },
        { valeur: 5, nom: 'Très grand' },
      ],
    },
    { cle: 'couleur', nom: 'Couleur', type: 'choix', choix: COULEURS_TEXTE },
    { cle: 'vertical', nom: 'Écrit à la verticale', type: 'oui-non' },
  ],
  dessiner: (o) => {
    const texte = o.texte.trim() || t('Texte');
    const l = largeurPourTexte(texte, o.taille, 2);
    const c = new Crayon();
    if (o.vertical) {
      return c
        .ligne(0, 0, 2, 0)
        .texte(1, -(o.taille * 0.6 + 0.6), texte, { taille: o.taille, ancre: 'debut', base: 'milieu', angle: -90, couleur: o.couleur })
        .entree()
        .sortie(2)
        .dessin();
    }
    return c.texte(0.6, 0, texte, { taille: o.taille, ancre: 'debut', base: 'milieu', couleur: o.couleur }).entree().sortie(l).dessin();
  },
  variantes: [
    { id: 'texte-libre', nom: 'Texte', options: {} },
    { id: 'texte-libre-rouge', nom: 'Texte en rouge', options: { couleur: '#c62828' } },
    { id: 'texte-libre-vertical', nom: 'Texte vertical', options: { vertical: true } },
  ],
});

export const appareillage = [
  tableau,
  boite,
  coffretBranchement,
  sectionneurTerre,
  compteur,
  barretteTerre,
  borne,
  jeuDeBarres,
  petitAppareil,
  texteLibre,
];
