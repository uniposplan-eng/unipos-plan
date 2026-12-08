// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Tableau 2.23 F : socles de prise de courant et prise data.
//
// Le tableau 2.23 dessine la prise avec le fil arrivant par le haut, sur une coupelle
// ouverte vers le bas (∩). Sur les lignes horizontales du schéma unifilaire, la même
// prise est tournée d'un quart de tour : le fil arrive par la gauche et la coupelle
// s'ouvre vers la droite. C'est cette orientation qui sert de référence ici.

import { Crayon } from '../crayon';
import { TAILLE_PETIT } from '../constantes';
import type { Dessin } from '../types';
import { AMENEE, dansTableau, definir, levier, POLES } from './commun';

export interface OptionsPrise {
  /** Contact pour conducteur de protection (terre). */
  terre: boolean;
  /** Protection « enfant » (obturateurs). */
  enfant: boolean;
  /** Nombre de prises du socle (prise double, triple…). */
  nombre: number;
  /** Plusieurs prises : coupelles empilées, ou une coupelle et le nombre. */
  representation: 'empilee' | 'chiffre';
  semiEtanche: boolean;
  /** Interrupteur intégré : nombre de pôles (0 = sans interrupteur). */
  interrupteur: number;
  /** Interrupteur de verrouillage (point plein). */
  verrouillage: boolean;
  /** Transformateur de séparation des circuits (prise pour rasoir). */
  transformateur: boolean;
  dansTableau: boolean;
  /**
   * Nombre de phases. En triphasé, l'arrivée porte un trait oblique par conducteur, comme une
   * canalisation à n conducteurs (tableau 2.23 C) : un par phase, le neutre (trait terminé par un
   * point) et la terre (trait terminé par une barre).
   */
  phases: number;
  /** Prise triphasée avec neutre (3P+N+T, « tétra ») ou sans (3P+T). */
  neutre: boolean;
  /** Texte libre écrit à droite (ex. « USB », « 32A »). */
  texte: string;
}

const R = 1.7; // rayon de la coupelle
const PAS_TRAIT = 0.5;
const DEBUT_TRAITS = 0.5;

/** Traits des conducteurs sur l'arrivée d'une prise triphasée ; rend l'abscisse du dernier. */
function traitsConducteurs(c: Crayon, o: Pick<OptionsPrise, 'phases' | 'neutre' | 'terre'>): number {
  const traits: ('phase' | 'neutre' | 'terre')[] = [
    ...Array<'phase'>(Math.round(o.phases)).fill('phase'),
    ...(o.neutre ? (['neutre'] as const) : []),
    ...(o.terre ? (['terre'] as const) : []),
  ];
  // Le neutre et la terre, qui portent un point ou une barre au pied, sont un peu plus espacés.
  let x = DEBUT_TRAITS + 0.35 - PAS_TRAIT;
  traits.forEach((t) => {
    x += t === 'phase' ? PAS_TRAIT : PAS_TRAIT + 0.3;
    c.ligne(x - 0.35, 0.75, x + 0.35, -0.75);
    if (t === 'neutre') c.cercle(x - 0.35, 0.75, 0.17, { plein: true });
    if (t === 'terre') c.ligne(x - 0.6, 0.75, x - 0.1, 0.75);
  });
  return x + 0.35;
}

/** Une coupelle dont le sommet touche le point (x, 0). */
function coupelle(c: Crayon, x: number, o: Pick<OptionsPrise, 'terre' | 'enfant'>): void {
  c.arc(x + R, 0, R, 90, 270);
  if (o.terre) c.ligne(x, -R, x, R);
  if (o.enfant) c.ligne(x + R, -R, x + R, -R - 0.7).ligne(x + R, R, x + R, R + 0.7);
}

export function dessinerPrise(o: OptionsPrise): Dessin {
  const c = new Crayon();
  const triphasee = o.phases > 1 && !o.transformateur;
  // Avec un interrupteur, son levier part de la coupelle vers l'arrière : place en plus.
  const s = triphasee ? Math.max(AMENEE, traitsConducteurs(c, o) + (o.interrupteur > 0 ? 1.6 : 0.8)) : AMENEE;
  let fin: number;
  // Dos de la (dernière) coupelle : quand un élément suit la prise, le fil traverse la coupelle
  // de là jusqu'à la sortie (sinon il partait du creux, sans toucher la prise ; essai Linux du 8/11/2026).
  let dos: number;
  // Indications écrites en haut à droite de la prise, l'une après l'autre : nombre de prises, 3~.
  let xIndication: number;
  const indications: ((x: number) => number)[] = [];
  if (o.transformateur) {
    // Socle pour rasoir : transformateur (cercle) et coupelle qui se chevauchent.
    c.ligne(0, 0, s, 0).cercle(s + 1.1, 0, 1.1);
    c.arc(s + 1.1 + 1.5, 0, 1.5, 90, 270);
    fin = s + 2.6;
    dos = s + 2.2;
    xIndication = fin + 0.35;
  } else {
    const n = Math.max(1, Math.round(o.nombre));
    const empilees = o.representation === 'empilee' ? n : 1;
    const pas = R + 0.45;
    c.ligne(0, 0, s + (empilees - 1) * pas, 0);
    for (let i = 0; i < empilees; i++) coupelle(c, s + i * pas, o);
    fin = s + (empilees - 1) * pas + R;
    dos = s + (empilees - 1) * pas;
    xIndication = fin + 0.35;
    if (o.representation === 'chiffre' && n > 1) {
      // Trait oblique sur la coupelle et nombre de prises (tableau 2.23 F, « figuré pour trois »).
      const x = s + R * 0.5;
      c.ligne(x - 0.45, -R + 0.15, x + 0.45, -R - 0.85);
      indications.push((xi) => {
        c.petitTexte(xi, -R - 0.2, String(n), { ancre: 'debut', base: 'bas', gras: true });
        return String(n).length * 1.1 + 0.5;
      });
    }
  }
  for (const indiquer of indications) xIndication += indiquer(xIndication);
  if (o.interrupteur > 0) levier(c, s, 0, -125, 3.2, Math.round(o.interrupteur), 1);
  if (o.verrouillage) c.cercle(s, 0, 0.5, { plein: true });
  // « h » au-dessus du fil, ou en dessous quand le levier de l'interrupteur occupe le dessus.
  // Les traits des conducteurs occupent l'arrivée : le « h » passe alors sous la coupelle
  // (le dessus peut porter le levier d'un interrupteur ou le nombre de prises).
  if (o.semiEtanche) {
    if (triphasee) c.petitTexte(s + 0.2, R + 0.2, 'h', { gras: true, ancre: 'debut', base: 'haut' });
    else if (o.interrupteur > 0) c.petitTexte(s - 1.5, 0.5, 'h', { gras: true, base: 'haut' });
    else c.petitTexte(s - 1.5, -0.5, 'h', { gras: true, base: 'bas' });
  }
  // Texte libre juste au-dessus du fil, pour que le fil qui continue vers la droite ne le barre pas.
  if (o.texte) c.petitTexte(fin + 0.6, -0.35, o.texte, { ancre: 'debut', base: 'bas' });
  c.entree().sortie(fin).connexion('traversee', dos, 0, 'droite');
  const d = c.dessin();
  return o.dansTableau ? dansTableau(d) : d;
}

export const prise = definir<OptionsPrise>({
  id: 'prise',
  nom: 'Socle de prise de courant',
  famille: 'prises',
  origine: 'rgie',
  elementTrik: 'Contactdoos',
  description:
    'Dans le logiciel, une nouvelle prise aura par défaut la terre et la protection enfant (comme dans Trikker) ; ici, le symbole général est sans options.',
  optionsParDefaut: {
    terre: false,
    enfant: false,
    nombre: 1,
    representation: 'empilee',
    semiEtanche: false,
    interrupteur: 0,
    verrouillage: false,
    transformateur: false,
    dansTableau: false,
    phases: 1,
    neutre: false,
    texte: '',
  },
  champs: [
    // Le socle pour rasoir a son propre dessin (transformateur) : pas de terre, de protection enfant ni de nombre.
    { cle: 'terre', nom: 'Terre (conducteur de protection)', type: 'oui-non', visible: (o) => !o.transformateur },
    { cle: 'enfant', nom: 'Protection « enfant »', type: 'oui-non', visible: (o) => !o.transformateur },
    { cle: 'nombre', nom: 'Nombre de prises', type: 'nombre', min: 1, max: 10, visible: (o) => !o.transformateur },
    {
      cle: 'representation',
      nom: 'Dessin des prises multiples',
      type: 'choix',
      visible: (o) => !o.transformateur && Math.round(o.nombre) > 1,
      choix: [
        { valeur: 'empilee', nom: 'Coupelles empilées' },
        { valeur: 'chiffre', nom: 'Une coupelle et le nombre' },
      ],
    },
    { cle: 'semiEtanche', nom: 'Semi-étanche, étanche ou hermétique', type: 'oui-non' },
    { cle: 'interrupteur', nom: 'Interrupteur intégré', type: 'choix', choix: [{ valeur: 0, nom: 'Sans' }, ...POLES.slice(1)] },
    { cle: 'verrouillage', nom: 'Interrupteur de verrouillage', type: 'oui-non' },
    { cle: 'transformateur', nom: 'Transformateur de séparation (rasoir)', type: 'oui-non' },
    { cle: 'dansTableau', nom: 'Dans un tableau', type: 'oui-non' },
    {
      cle: 'phases',
      nom: 'Nombre de phases',
      type: 'choix',
      visible: (o) => !o.transformateur,
      choix: [
        { valeur: 1, nom: 'Monophasée' },
        { valeur: 3, nom: 'Triphasée' },
      ],
    },
    { cle: 'neutre', nom: 'Avec neutre (tétra : 3P+N+T)', type: 'oui-non', visible: (o) => o.phases > 1 && !o.transformateur },
    { cle: 'texte', nom: 'Texte libre', type: 'texte', suggestions: ['USB', '32A', '16A', 'Cuisinière'] },
  ],
  dessiner: dessinerPrise,
  variantes: [
    { id: 'prise', nom: 'Socle de prise de courant (symbole général)', options: {} },
    { id: 'prise-multiple', nom: 'Socle pour plusieurs prises (figuré pour trois)', options: { nombre: 3 } },
    {
      id: 'prise-multiple-chiffre',
      nom: 'Socle pour plusieurs prises (avec le nombre)',
      options: { nombre: 3, representation: 'chiffre' },
    },
    { id: 'prise-semi-etanche', nom: 'Socle semi-étanche, étanche ou hermétique', options: { semiEtanche: true } },
    { id: 'prise-terre', nom: 'Socle avec contact pour conducteur de protection', options: { terre: true } },
    { id: 'prise-enfant', nom: 'Socle avec protection « enfant »', options: { enfant: true } },
    { id: 'prise-terre-enfant', nom: 'Socle avec terre et protection « enfant »', options: { terre: true, enfant: true } },
    { id: 'prise-interrupteur-bipolaire', nom: 'Socle avec interrupteur bipolaire', options: { terre: true, interrupteur: 2 } },
    {
      id: 'prise-verrouillage',
      nom: 'Socle avec interrupteur bipolaire de verrouillage',
      options: { terre: true, interrupteur: 2, verrouillage: true },
    },
    { id: 'prise-rasoir', nom: 'Socle avec transformateur de séparation des circuits (rasoir)', options: { transformateur: true } },
    {
      id: 'prise-dans-tableau',
      nom: 'Socle avec interrupteur unipolaire installé dans un tableau',
      options: { terre: true, interrupteur: 1, dansTableau: true },
    },
    { id: 'prise-double', nom: 'Prise double (terre et protection enfant)', options: { terre: true, enfant: true, nombre: 2 } },
    { id: 'prise-triphasee', nom: 'Prise triphasée tétra (3P+N+T)', options: { terre: true, phases: 3, neutre: true } },
    { id: 'prise-usb', nom: 'Prise avec texte libre (USB)', options: { terre: true, enfant: true, texte: 'USB' } },
  ],
});

export const priseData = definir<{ texte: string }>({
  id: 'prise-data',
  nom: 'Socle de prise data, prise de communication',
  famille: 'prises',
  origine: 'rgie',
  elementTrik: 'ContactdoosCommunicatie',
  optionsParDefaut: { texte: '' },
  champs: [{ cle: 'texte', nom: 'Texte', type: 'texte', suggestions: ['UTP Cat6', 'RJ45', 'TV', 'TEL', 'Fibre'] }],
  dessiner: (o) => {
    const s = AMENEE;
    const c = new Crayon().ligne(0, 0, s, 0).poly([
      [s + 1.1, -R],
      [s, -R],
      [s, R],
      [s + 1.1, R],
    ]);
    if (o.texte) c.texte(s + 1.6, 0, o.texte, { ancre: 'debut', taille: TAILLE_PETIT });
    return c
      .entree()
      .sortie(s + 1.1)
      .dessin();
  },
  variantes: [
    { id: 'prise-data', nom: 'Socle de prise data', options: {} },
    { id: 'prise-data-utp', nom: 'Prise de communication UTP', options: { texte: 'UTP Cat6' } },
    { id: 'prise-data-tv', nom: 'Prise de télévision', options: { texte: 'TV' } },
  ],
});

export const prises = [prise, priseData];
