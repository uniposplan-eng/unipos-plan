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
  tiroir: string;
  /** Rien : sert dans tous les réseaux. */
  reseaux: readonly ReseauDeSymbole[];
}

export type ReseauDeSymbole = 'mono' | 'tri' | 'tetra';
// liste-a-traduire
export const RESEAUX: Record<ReseauDeSymbole, { nom: string; aide: string }> = {
  mono: { nom: 'Mono', aide: 'Une phase et le neutre, ou deux phases' },
  tri: { nom: 'Tri', aide: 'Trois phases, sans neutre' },
  tetra: { nom: 'Tétra', aide: 'Trois phases et le neutre' },
};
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
    // Toujours trois pôles, même en mono : le courant passe par les trois (Eaton, manuel de câblage 2013, p. 8-5).
    { nom: 'Disjoncteur moteur 3 pôles', p: {}, mots: 'triphasé mono monophasé' },
  ],
  'optique-f': [{ nom: 'Cellule photoélectrique à fermeture', p: { bornes: 'BN-BU' } }],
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
  { nom: 'Relais différentiel', p: { haut: 'A1 A2 S1 S2', bas: '11 12 14', droite: '' }, mots: 'tore séparé' },
  { nom: 'Alimentation secourue (UPS)', p: { signe: 'asi', haut: 'L N PE', bas: 'L N PE', droite: '' }, mots: 'onduleur batterie asi' },
  { nom: 'Transformateur de sonnerie', p: { signe: 'transfo', haut: 'L N', bas: '8V 0V', droite: '' }, mots: 'parlophone' },
];
/** Les deux contacts d'un relais thermique, numérotés comme sur l'appareil. */
const CONTACTS_THERMIQUES: Record<string, Variante> = {
  'contact-o': { nom: 'Relais thermique : contact à ouverture (95-96)', p: { bornes: '95-96' }, mots: 'surcharge moteur arrêt' },
  'contact-f': {
    nom: 'Relais thermique : contact à fermeture (97-98)',
    p: { bornes: '97-98' },
    mots: 'surcharge moteur défaut signalisation',
  },
};
const APPAREILS: Variante[] = [
  { nom: 'Cuisinière', p: { signe: 'cuisiniere' }, mots: 'taque plaque de cuisson' },
  { nom: 'Plaque de cuisson', p: { signe: 'cuisiniere' }, mots: 'taque induction' },
  { nom: 'Four', p: { signe: 'four' } },
  { nom: 'Micro-ondes', p: { signe: 'micro-ondes' } },
  { nom: 'Hotte', p: {} },
  { nom: 'Lave-vaisselle', p: { signe: 'lave-vaisselle' } },
  { nom: 'Lave-linge', p: { signe: 'lave-linge' }, mots: 'machine à laver' },
  { nom: 'Sèche-linge', p: { signe: 'seche-linge' }, mots: 'séchoir' },
  { nom: 'Réfrigérateur', p: { signe: 'frigo' }, mots: 'frigo' },
  { nom: 'Congélateur', p: { signe: 'congelateur' } },
  { nom: 'Chauffe-eau', p: { signe: 'chauffe-eau' }, mots: 'boiler eau chaude' },
  { nom: 'Chaudière', p: {}, mots: 'chauffage' },
  { nom: 'Pompe à chaleur', p: {}, mots: 'pac chauffage' },
  { nom: 'Climatisation', p: {}, mots: 'airco split' },
  { nom: 'Convecteur', p: { signe: 'chauffage' }, mots: 'radiateur chauffage électrique' },
  { nom: 'Ventilation', p: { signe: 'ventilateur' }, mots: 'vmc ventilateur extracteur' },
  { nom: 'Pompe', p: { signe: 'pompe' }, mots: 'relevage circulateur' },
  { nom: 'Borne de recharge', p: { signe: 'borne' }, mots: 'voiture véhicule électrique' },
  { nom: 'Porte de garage', p: { signe: 'moteur' }, mots: 'portail moteur' },
  { nom: 'Vidéophone', p: { signe: 'interphone' }, mots: 'interphone parlophone visiophone sonnette' },
  { nom: 'Centrale d’alarme', p: {}, mots: 'intrusion incendie' },
  { nom: 'Baie informatique', p: {}, mots: 'réseau rack serveur' },
];

/** Les tiroirs, dans l'ordre où on dessine : de l'arrivée aux appareils. */
// liste-a-traduire
const NOMS_TIROIRS: readonly string[] = [
  'Arrivées, compteur et cabine',
  'Différentiels',
  'Disjoncteurs',
  'Fusibles et sectionneurs',
  'Relais thermique et parafoudre',
  'Tableaux',
  'Contacteurs',
  'Relais, télérupteur et horloge',
  'Contacts de relais',
  'Interrupteurs',
  'Minuteries et modules de coffret',
  'Prises',
  'Lampes, voyants et sonneries',
  'Appareils de la maison',
  'Moteurs, ventilation et chauffage',
  'Boutons et commutateurs',
  'Capteurs et détecteurs',
  'Variateurs, démarreurs et automates',
  'Transformateurs et alimentations',
  'Groupe, solaire et batterie',
  'Mesure',
  'Bornes et barrettes',
  'Composants électroniques',
];
/** Ce que contient chacun : des clés (« bloc.1 »), des sortes, ou tout un groupe. Chaque symbole est dans un seul. */
// pas-traduire
const CONTENUS: readonly string[] = [
  'arrivee potentiel compteur-energie cabine-ht transformateur-tri renvoi terre',
  'differentiel disjoncteur-differentiel bloc.0 tore',
  'disjoncteur disjoncteur-puissance disjoncteur-moteur',
  'fusible sectionneur-fusibles interrupteur-sectionneur sectionneur',
  'relais-thermique contact-o.thermique contact-f.thermique parafoudre',
  'tableau',
  'contacteur-poles bobine contacteur-poles-o verrouillage',
  'bobine-relais telerupteur horloge bobine-travail bobine-repos clignoteur bobine-accrochage relais-mesure relais-statique',
  'contact-f contact-o contact-inverseur contact-f-travail contact-o-travail contact-f-repos contact-o-repos contact-inverseur-travail contact-horloge contact-statique',
  'interrupteur interrupteur-double va-et-vient permutateur variateur-mural',
  '# Modules de tableau',
  'prise',
  'lampe luminaire voyant voyant-clignotant voyant-flash gyrophare sonnerie ronfleur sirene haut-parleur detecteur-fumee',
  '# Appareils',
  'moteur-tri moteur-tri-6 moteur-mono moteur-deux-vitesses moteur-bagues moteur-continu moteur-volet ventilateur-deux-vitesses extracteur resistance resistances-tri frein electrovanne gache-electrique ventouse',
  'poussoir-f poussoir-o poussoir-double arret-urgence commutateur commutateur-3 commutateur-n commutateur-cle tirette pedale',
  '# Boutons et capteurs',
  'variateur demarreur automate-entrees automate-sorties bloc',
  'transformateur alimentation bloc.2',
  'generateur inverseur-source photovoltaique onduleur batterie convertisseur-continu bloc.1',
  '# Mesure',
  '# Bornes',
  '# Composants',
];
const LISTES = NOMS_TIROIRS.map((nom, i) => {
  const l = CONTENUS[i]!;
  return { nom, groupe: l.startsWith('# ') ? l.slice(2) : '', cles: l.split(' ') };
});
/** Sa clé d'abord (« bloc.1 »), puis sa sorte, puis son groupe. */
const tiroirDe = (cle: string, s: SymboleLibre): string =>
  (LISTES.find((l) => l.cles.includes(cle)) ?? LISTES.find((l) => l.cles.includes(s.type)) ?? LISTES.find((l) => l.groupe === s.groupe))
    ?.nom ?? s.groupe;

const RESEAU_DE: Record<string, readonly ReseauDeSymbole[]> = {
  'cabine-ht': ['tetra'],
  'transformateur-tri': ['tri', 'tetra'],
  'relais-thermique': ['tri', 'tetra'],
  demarreur: ['tri'],
  'moteur-tri': ['tri'],
  'moteur-tri-6': ['tri'],
  'moteur-deux-vitesses': ['tri'],
  'moteur-bagues': ['tri'],
  'moteur-mono': ['mono'],
  'moteur-volet': ['mono'],
  'resistances-tri': ['tri'],
  'ventilateur-deux-vitesses': ['mono'],
  extracteur: ['mono'],
};
function reseauxDe(s: SymboleLibre, p: Proprietes): readonly ReseauDeSymbole[] {
  const connu = RESEAU_DE[s.type];
  if (connu) return connu;
  // Le contrôleur de phases en regarde trois ; les autres relais, une seule tension.
  if (s.type === 'relais-mesure') return p.signe === 'm < 3' ? ['tri', 'tetra'] : [];
  if (s.type === 'prise') return p.genre === '3P+T' ? ['tri'] : p.genre === '3P+N+T' ? ['tetra'] : ['mono'];
  if (p.entree === 'mono') return ['mono'];
  if (p.entree === 'tri-3') return ['tri'];
  // Un variateur ou une alimentation triphasés n'ont pas de borne de neutre.
  if (p.entree === 'tri') return s.type === 'variateur' || s.type === 'alimentation' ? ['tri'] : ['tetra'];
  if (typeof p.poles !== 'number' || s.groupe === 'Interrupteurs' || s.type === 'contacteur-poles-o') return [];
  return p.poles <= 2 ? ['mono'] : p.poles === 3 ? ['tri'] : ['tetra'];
}

const entree = (s: SymboleLibre, cle: string, { nom = s.nom, forme, p, mots = '' }: Variante, titre?: true): Entree => ({
  tiroir: tiroirDe(cle, s),
  reseaux: reseauxDe(s, { ...s.defauts, ...p }),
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
  const autre = CONTACTS_THERMIQUES[s.type];
  if (autre) return [seule, entree(s, `${s.type}.thermique`, autre)];
  if (s.type === 'appareil') return [...APPAREILS.map((v, i) => entree(s, `appareil.${i}`, v, true)), seule];
  return [seule];
});

export interface Tiroir {
  nom: string;
  entrees: Entree[];
}
/** Les tiroirs qui ont quelque chose à montrer, pour ce réseau. */
export function tiroirsDe(entrees: readonly Entree[], reseau?: ReseauDeSymbole): Tiroir[] {
  return LISTES.flatMap(({ nom, cles }) => {
    const siennes = entrees.filter((e) => e.tiroir === nom && (!reseau || !e.reseaux.length || e.reseaux.includes(reseau)));
    const rang = (e: Entree) => {
      const i = cles.indexOf(e.cle);
      const k = i < 0 ? cles.indexOf(e.type) : i;
      return k < 0 ? cles.length : k;
    };
    return siennes.length ? [{ nom, entrees: siennes.sort((a, b) => rang(a) - rang(b)) }] : [];
  });
}

type Traduire = (s: string, valeurs?: Record<string, string>) => string;
export const nomEntree = (e: Entree, t: Traduire): string => (e.forme ? t(e.forme, { nom: t(e.nom) }) : t(e.nom));

/** Propriétés à donner à l'appareil neuf ; `traduire` : pour le nom écrit dans le bloc. */
export function proprietesDEntree(e: Entree, traduire: Traduire): Proprietes | undefined {
  const p = { ...e.p, ...(e.titre ? { titre: traduire(e.nom) } : {}) };
  return Object.keys(p).length ? p : undefined;
}
