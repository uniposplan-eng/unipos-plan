// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Multifilaire libre : ce que montre la bibliothèque. Un même symbole y est autant de fois qu'il y a de façons courantes
// de le prendre : « Disjoncteur mono », « Disjoncteur 4 pôles »… (demande du 23/12/2026 : il cherchait le mono).

import { SYMBOLES, type Proprietes, type SymboleLibre } from './catalogue';

export interface Entree {
  cle: string;
  type: string;
  nom: string;
  /** Façon d'écrire son nom : « {nom} mono (phase + neutre) ». */
  forme?: string;
  groupe: string;
  mots: string;
  /** Ce qui change par rapport au symbole d'office. */
  p?: Proprietes;
  /** Le nom de l'entrée est écrit dans le bloc. */
  titre?: true;
}
const FORMES = {
  mono: { nom: '{nom} mono (phase + neutre)' },
  un: { nom: '{nom} 1 pôle' },
  deux: { nom: '{nom} 2 pôles (deux phases)' },
  trois: { nom: '{nom} 3 pôles' },
  quatre: { nom: '{nom} 4 pôles (3 phases + neutre)' },
};

interface Variante {
  /** Rien : le nom du symbole. */
  nom?: string;
  /** Ce qui s'ajoute au nom du symbole. */
  forme?: string;
  p: Proprietes;
  mots?: string;
}

const MONO = { poles: 2, neutre: true };
const TETRA = { poles: 4, neutre: true };
const poles = (o: { un?: true } = {}): Variante[] => [
  { forme: FORMES.mono.nom, p: MONO, mots: 'monophasé 1p+n 2 pôles bipolaire' },
  ...(o.un ? [{ forme: FORMES.un.nom, p: { poles: 1, neutre: false }, mots: 'unipolaire 1p mono' }] : []),
  { forme: FORMES.deux.nom, p: { poles: 2, neutre: false }, mots: 'bipolaire 2p mono monophasé 3x230' },
  { forme: FORMES.trois.nom, p: { poles: 3, neutre: false }, mots: 'tripolaire 3p triphasé tri' },
  { forme: FORMES.quatre.nom, p: TETRA, mots: 'tétrapolaire 3p+n 4p triphasé tri tétra' },
];

const VARIANTES: Record<string, Variante[]> = {
  arrivee: [
    { nom: 'Arrivée mono (L, N, terre)', p: { entree: 'mono' }, mots: 'monophasé' },
    { nom: 'Arrivée triphasée avec neutre (L1, L2, L3, N, terre)', p: { entree: 'tri' }, mots: 'tétrapolaire 3n400' },
    { nom: 'Arrivée triphasée sans neutre (L1, L2, L3, terre)', p: { entree: 'tri-3' }, mots: '3x230' },
  ],
  'compteur-energie': [
    { nom: 'Compteur d’énergie mono (kWh)', p: { entree: 'mono' }, mots: 'monophasé' },
    { nom: 'Compteur d’énergie triphasé avec neutre (kWh)', p: { entree: 'tri' } },
    { nom: 'Compteur d’énergie triphasé sans neutre (kWh)', p: { entree: 'tri-3' } },
  ],
  tableau: [
    { nom: 'Tableau mono (TD)', p: { entree: 'mono' }, mots: 'monophasé' },
    { nom: 'Tableau triphasé avec neutre (TD)', p: { entree: 'tri' } },
    { nom: 'Tableau triphasé sans neutre (TD)', p: { entree: 'tri-3' } },
  ],
  generateur: [
    { nom: 'Groupe électrogène triphasé', p: { entree: 'tri' } },
    { nom: 'Groupe électrogène mono', p: { entree: 'mono' }, mots: 'monophasé' },
    { nom: 'Générateur à courant continu', p: { entree: 'continu' } },
  ],
  onduleur: [
    { nom: 'Onduleur mono', p: { entree: 'mono' }, mots: 'monophasé' },
    { nom: 'Onduleur triphasé', p: { entree: 'tri' } },
  ],
  'inverseur-source': [
    { nom: 'Inverseur de source mono', p: MONO, mots: 'monophasé' },
    { nom: 'Inverseur de source 4 pôles', p: TETRA },
  ],
  disjoncteur: poles({ un: true }),
  'disjoncteur-puissance': [
    { nom: 'Disjoncteur de puissance 3 pôles', p: { poles: 3, neutre: false } },
    { nom: 'Disjoncteur de puissance 4 pôles', p: TETRA },
  ],
  'disjoncteur-moteur': [
    { nom: 'Disjoncteur moteur 3 pôles', p: { poles: 3 }, mots: 'triphasé' },
    { nom: 'Disjoncteur moteur 2 pôles', p: { poles: 2 }, mots: 'mono monophasé' },
  ],
  differentiel: poles(),
  'disjoncteur-differentiel': poles(),
  'interrupteur-sectionneur': poles(),
  sectionneur: poles(),
  fusible: [
    { nom: 'Fusible 1 pôle', p: { poles: 1 }, mots: 'mono' },
    { nom: 'Fusible 2 pôles', p: { poles: 2 }, mots: 'mono bipolaire' },
    { nom: 'Fusible 3 pôles', p: { poles: 3 }, mots: 'triphasé' },
  ],
  'sectionneur-fusibles': [
    { nom: 'Sectionneur à fusibles mono (phase + neutre)', p: MONO, mots: 'monophasé' },
    { nom: 'Sectionneur à fusibles 3 pôles', p: { poles: 3, neutre: false } },
    { nom: 'Sectionneur à fusibles 4 pôles (3 phases + neutre)', p: TETRA },
  ],
  parafoudre: [
    { nom: 'Parafoudre mono', p: MONO, mots: 'monophasé' },
    { nom: 'Parafoudre triphasé', p: TETRA },
  ],
  'contacteur-poles': [
    { nom: 'Contacteur 1 pôle : contact de puissance', p: { poles: 1 }, mots: 'mono' },
    { nom: 'Contacteur 2 pôles : contacts de puissance', p: MONO, mots: 'mono monophasé' },
    { nom: 'Contacteur 3 pôles : contacts de puissance', p: { poles: 3 }, mots: 'triphasé' },
    { nom: 'Contacteur 4 pôles : contacts de puissance', p: TETRA },
  ],
  'relais-mesure': [
    { nom: 'Relais de tension minimale (U <)', p: { signe: 'U <' } },
    { nom: 'Relais de courant maximal (I >)', p: { signe: 'I >', haut: '1', bas: '2' } },
    { nom: 'Contrôleur de phases (m < 3)', p: { signe: 'm < 3' } },
  ],
  interrupteur: [
    { nom: 'Interrupteur simple', p: { poles: 1 }, mots: 'unipolaire' },
    { nom: 'Interrupteur bipolaire', p: MONO, mots: '2 pôles mono' },
  ],
  prise: [
    { nom: 'Prise 2P+T', p: { genre: '2P+T' }, mots: 'mono 230v' },
    { nom: 'Prise 3P+T', p: { genre: '3P+T' }, mots: 'triphasé' },
    { nom: 'Prise 3P+N+T', p: { genre: '3P+N+T' }, mots: 'triphasé 400v' },
  ],
  variateur: [
    { nom: 'Variateur de fréquence triphasé', p: { entree: 'tri' } },
    { nom: 'Variateur de fréquence, entrée mono', p: { entree: 'mono' }, mots: 'monophasé' },
  ],
  alimentation: [
    { nom: 'Alimentation à courant continu, entrée mono', p: { entree: 'mono' }, mots: 'monophasé dc' },
    { nom: 'Alimentation à courant continu, entrée triphasée', p: { entree: 'tri' }, mots: 'dc' },
  ],
  mesure: [
    { nom: 'Ampèremètre', p: { grandeur: 'A' }, mots: 'courant' },
    { nom: 'Voltmètre', p: { grandeur: 'V' }, mots: 'tension' },
    { nom: 'Fréquencemètre', p: { grandeur: 'Hz' } },
  ],
  borne: [
    { nom: 'Borne de bornier', p: {} },
    { nom: 'Borne de terre', p: { terre: true }, mots: 'pe vert jaune' },
  ],
  repartiteur: [
    { nom: 'Répartiteur', p: {} },
    { nom: 'Barrette de terre', p: { conducteur: 'PE' }, mots: 'pe' },
    { nom: 'Barrette de neutre', p: { conducteur: 'N' }, mots: 'bornier' },
  ],
};

const BLOCS: Variante[] = [
  { nom: 'Variateur de lumière', p: { haut: 'L N', bas: '1', droite: '' }, mots: 'dimmer gradateur' },
  { nom: 'Détecteur de mouvement', p: { haut: 'L N', bas: '1', droite: '' }, mots: 'pir présence' },
  { nom: 'Thermostat d’ambiance', p: { haut: 'L N', bas: '1', droite: '' }, mots: 'chauffage température' },
  { nom: 'Relais différentiel', p: { haut: 'A1 A2 S1 S2', bas: '11 12 14', droite: '' }, mots: 'tore séparé' },
  { nom: 'Alimentation secourue (UPS)', p: { haut: 'L N PE', bas: 'L N PE', droite: '' }, mots: 'onduleur batterie asi' },
  { nom: 'Transformateur de sonnerie', p: { haut: 'L N', bas: '8V 0V', droite: '' }, mots: 'parlophone' },
];
const APPAREILS: Variante[] = [
  { nom: 'Cuisinière', p: {}, mots: 'taque plaque de cuisson' },
  { nom: 'Plaque de cuisson', p: {}, mots: 'taque induction' },
  { nom: 'Four', p: {} },
  { nom: 'Micro-ondes', p: {} },
  { nom: 'Hotte', p: {} },
  { nom: 'Lave-vaisselle', p: {} },
  { nom: 'Lave-linge', p: {}, mots: 'machine à laver' },
  { nom: 'Sèche-linge', p: {}, mots: 'séchoir' },
  { nom: 'Réfrigérateur', p: {}, mots: 'frigo' },
  { nom: 'Congélateur', p: {} },
  { nom: 'Chauffe-eau', p: {}, mots: 'boiler eau chaude' },
  { nom: 'Chaudière', p: {}, mots: 'chauffage' },
  { nom: 'Pompe à chaleur', p: {}, mots: 'pac chauffage' },
  { nom: 'Climatisation', p: {}, mots: 'airco split' },
  { nom: 'Convecteur', p: {}, mots: 'radiateur chauffage électrique' },
  { nom: 'Ventilation', p: {}, mots: 'vmc ventilateur extracteur' },
  { nom: 'Pompe', p: {}, mots: 'relevage circulateur' },
  { nom: 'Borne de recharge', p: {}, mots: 'voiture véhicule électrique' },
  { nom: 'Porte de garage', p: {}, mots: 'portail moteur' },
  { nom: 'Vidéophone', p: {}, mots: 'parlophone visiophone sonnette' },
  { nom: 'Centrale d’alarme', p: {}, mots: 'intrusion incendie' },
  { nom: 'Détecteur de fumée', p: {}, mots: 'incendie' },
  { nom: 'Baie informatique', p: {}, mots: 'réseau rack serveur' },
];

const entree = (s: SymboleLibre, cle: string, { nom = s.nom, forme, p, mots = '' }: Variante, titre?: true): Entree => ({
  cle,
  type: s.type,
  nom,
  groupe: s.groupe,
  mots: [s.mots, mots, s.lettre].filter(Boolean).join(' '),
  p,
  ...(forme ? { forme } : {}),
  ...(titre ? { titre } : {}),
});

export const BIBLIOTHEQUE: readonly Entree[] = SYMBOLES.filter((s) => !s.cache).flatMap((s) => {
  const variantes = VARIANTES[s.type]?.map((v, i) => entree(s, `${s.type}.${i}`, v));
  if (variantes) return variantes;
  const seule = entree(s, s.type, { p: {} });
  if (s.type === 'bloc') return [seule, ...BLOCS.map((v, i) => entree(s, `bloc.${i}`, v, true))];
  if (s.type === 'appareil') return [...APPAREILS.map((v, i) => entree(s, `appareil.${i}`, v, true)), seule];
  return [seule];
});

type Traduire = (s: string, valeurs?: Record<string, string>) => string;
export const nomEntree = (e: Entree, t: Traduire): string => (e.forme ? t(e.forme, { nom: t(e.nom) }) : t(e.nom));

/** Propriétés à donner à l'appareil neuf ; `traduire` : pour le nom écrit dans le bloc. */
export function proprietesDEntree(e: Entree, traduire: Traduire): Proprietes | undefined {
  const p = { ...e.p, ...(e.titre ? { titre: traduire(e.nom) } : {}) };
  return Object.keys(p).length ? p : undefined;
}
