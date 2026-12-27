// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Bibliothèque des éléments à placer sur le schéma, rangée par catégories. Une entrée peut
// être un élément seul (prise double…) ou un circuit tout fait (disjoncteur + câble + prise).

import { parcourir } from '../modele/arbre';
import type { DefautsBibliotheque } from '../config/reglages';
import { creerNoeud } from '../modele/document';
import { proprietesCompletes, typeElement, type Place } from '../modele/elements';
import { formatValeur } from '../modele/format';
import { PETITS_CABLES } from '../modele/valeurs';
import { origineDe, trouverSymbole } from '../symboles/catalogue';
import type { Origine } from '../symboles/types';
import type { Noeud } from '../modele/types';
import { deuxPoints, t, traduireDans, traduitSiConnu, type Langue } from '../langues';

export interface Modele {
  type: string;
  proprietes?: Record<string, unknown>;
  enfants?: Modele[];
}

export interface ElementPalette {
  id: string;
  nom: string;
  modele: Modele;
  /** Autres noms courants sur chantier, trouvés aussi par la recherche (ex. « bloc Vigi »). */
  aussi?: string;
  /** Nom composé, traduit morceau par morceau à l'affichage (voir nomEntree). */
  nomTraduit?: () => string;
  /** « Déplacer » : identifiant de l'élément du schéma déplacé (avec tout ce qui le suit). */
  deplace?: string;
  /** Autres lignes posées juste après la première (ex. double 2D : deux points, deux numéros). */
  freres?: Modele[];
  /** Symbole ajouté par l'utilisateur (voir bibliotheque-perso.ts) : son nom n'est pas traduit. */
  perso?: true;
  /** Ajout guidé : le point orange choisi ouvre les questions (voir FenetreAjoutGuide). */
  guide?: true;
  /** Élément composé avec les réglages d'un tiroir (pôles, ampères…), voir reglages-bibliotheque.ts. */
  reglage?: { genre: GenreReglage; valeurs: Record<string, string | number> };
}

/** Tiroirs qui se règlent (pôles, ampères, courbe…) au lieu d'un dessin par version (comme ElectriCAD). */
export type GenreReglage = 'disjoncteur' | 'differentiel' | 'cable';

/** Sous-menu d'une catégorie (ex. « Disjoncteurs », « Différentiels »). */
export interface GroupePalette {
  nom: string;
  elements: ElementPalette[];
  /** Menu en cascade à la place des lignes (ex. câbles : mode de pose → type → section). */
  cascade?: NiveauCascade[];
  /** Symboles rarement utilisés : rangés dans un seul dossier (une case, ouverte d'un clic). */
  dossier?: boolean;
  /** Dossier créé par l'utilisateur pour ses propres symboles (nom pas traduit). */
  perso?: true;
  /** Ligne réglable en tête du dossier ; ses éléments restent les modèles courants, derrière la flèche. */
  reglage?: GenreReglage;
}

/**
 * Une case d'un menu en cascade : son dessin (un clic le choisit) et, derrière la flèche ▸,
 * la colonne suivante.
 */
export interface NiveauCascade {
  /** Texte court sous le dessin (« Encastré sous tube », « XVB », « 2,5 mm² »). */
  nom: string;
  entree: ElementPalette;
  suite?: NiveauCascade[];
}

/**
 * Catégorie de la colonne de gauche. `icone` : identifiant de l'entrée dont le dessin sert
 * d'icône (les icônes sont nos propres symboles RGIE).
 */
export interface CategoriePalette {
  id: string;
  nom: string;
  icone: string;
  groupes: GroupePalette[];
}

const e = (id: string, nom: string, type: string, proprietes: Record<string, unknown> = {}, enfants?: Modele[]): ElementPalette => ({
  id,
  nom,
  modele: { type, proprietes, enfants },
});

/**
 * Symbole « h » du RGIE (tableau 2.23 : semi-étanche, étanche ou hermétique), nommé « hermétique »
 * comme sur chantier (demande de l'utilisateur du 20/11/2026) ; « semi-étanche » le trouve aussi.
 */
const hermetique = (x: ElementPalette, plus = ''): ElementPalette => ({
  ...x,
  aussi: `semi-étanche, étanche, IP44, extérieur, salle de bains${plus ? `, ${plus}` : ''}`, // pas-traduire (mots de recherche)
});

// Entrées rangées dans deux catégories (ex. le bouton-poussoir : commande classique et domotique).
const boutonPoussoir = e('bouton-poussoir', 'Bouton-poussoir', 'bouton-poussoir');
const boutonPoussoirTemoin = e('bouton-poussoir-temoin', 'Bouton-poussoir à lampe témoin', 'bouton-poussoir', { lampeTemoin: true });
const boutonPoussoirVariateur = e('bouton-poussoir-variateur', 'Bouton-poussoir variateur', 'bouton-poussoir', { variateur: true });
const boutonPoussoirVolets = e('bouton-poussoir-volets', 'Bouton-poussoir pour volets', 'bouton-poussoir', { volets: true, contacts: 2 });
const boutonPoussoirMultiple = e('bouton-poussoir-4', 'Bouton-poussoir à 4 contacts', 'bouton-poussoir', { contacts: 4 });
/** Lampe commandée de plusieurs endroits : 2D → permutateur(s) → 2D → lampe. */
const commandeLampe = (endroits: number): ElementPalette => {
  let suite: Modele = { type: 'interrupteur', proprietes: { type: 'va-et-vient' }, enfants: [{ type: 'point-lumineux' }] };
  for (let i = 2; i < endroits; i++) suite = { type: 'interrupteur', proprietes: { type: 'permutateur' }, enfants: [suite] };
  const permutateurs = endroits - 2;
  return {
    ...e(`lampe-${endroits}d`, `${endroits}D avec une lampe (${endroits} endroits)`, 'interrupteur', { type: 'va-et-vient' }, [suite]), // pas-traduire
    nomTraduit: () => t('{n}D avec une lampe ({n} endroits)', { n: endroits }),
    // pas-traduire (mots de recherche en français ; le nom traduit est cherché aussi)
    aussi: `va-et-vient, commande de ${endroits} endroits${permutateurs ? `, ${permutateurs} permutateur${permutateurs > 1 ? 's' : ''}` : ''}`,
  };
};
/** Double allumage : un seul endroit, deux lampes commandées séparément (RGIE, tableau 2.13 E). */
const doubleAllumageLampes: ElementPalette = {
  ...e('double-allumage-2-lampes', 'Double allumage avec deux lampes', 'interrupteur', { type: 'double-allumage' }, [
    { type: 'point-lumineux' },
    { type: 'point-lumineux' },
  ]),
  aussi: 'commutateur, deux allumages, un seul endroit',
};
/**
 * Double va-et-vient : deux lampes commandées chacune de deux endroits. Le RGIE n'a pas de symbole
 * « double va-et-vient » (tableau 2.23 E) : deux points, deux numéros, chacun avec ses deux
 * va-et-vient et sa lampe, comme les 2D de la figure 3.1. Sur le plan, les deux va-et-vient d'un même
 * endroit se posent en bloc, repérés par exemple B1 et B2 (numéro de la lampe commandée, 3.1.2.3).
 */
const doubleVaEtVientLampes: ElementPalette = {
  ...commandeLampe(2),
  id: 'double-2d-2-lampes',
  nom: 'Double 2D avec deux lampes (2 points)',
  // Sans cela, le nom traduit du 2D simple (repris ci-dessus) remplaçait celui-ci : deux entrées
  // s'appelaient « 2D avec une lampe (2 endroits) » (essai d'installation du 9/11/2026).
  nomTraduit: undefined,
  freres: [commandeLampe(2).modele],
  aussi: 'double va-et-vient, deux fois 2D, 2x2D',
};
/** Câble d'alimentation des circuits domotiques tout faits (comme les exemples des guides). */
const cableDomotique: Modele = { type: 'cable', proprietes: { typeCable: 'XVB', section: 1.5, nbConducteurs: 3, terre: true } };
const telerupteur = e('telerupteur', 'Télérupteur', 'relais', { type: 'telerupteur' });
// Commande et puissance sur deux circuits (BP « allume tout », horloge…) : la bobine dans le
// circuit de commande, le contact dans le circuit de puissance, avec le même repère (K1…).
const bobineTelerupteur = e('bobine-telerupteur', 'Bobine de télérupteur (circuit de commande)', 'relais', {
  type: 'telerupteur',
  partie: 'bobine',
});
const contactTelerupteur = e('contact-telerupteur', 'Contact de télérupteur (circuit de puissance)', 'relais', {
  type: 'telerupteur',
  partie: 'contact',
});
const bobineContacteur = e('bobine-contacteur', 'Bobine de contacteur (circuit de commande)', 'relais', {
  type: 'contacteur',
  partie: 'bobine',
});
const contactContacteur = e('contact-contacteur', 'Contact de contacteur (circuit de puissance)', 'relais', {
  type: 'contacteur',
  partie: 'contact',
});
const minuterie = e('minuterie', 'Minuterie', 'relais', { type: 'minuterie' });
const variateur = e('variateur', 'Variateur (dans le tableau)', 'relais', { type: 'variateur' });
const relais = e('relais', 'Relais', 'relais', { type: 'relais' });
const contacteur = e('contacteur', 'Contacteur', 'relais', { type: 'contacteur' });
const thermostat = e('thermostat', 'Thermostat', 'relais', { type: 'thermostat' });
const horaire = e('horaire', 'Interrupteur horaire', 'relais', { type: 'horaire' });
const crepusculaire = e('crepusculaire', 'Interrupteur crépusculaire', 'relais', { type: 'crepusculaire' });
const detecteurMouvement = e('detecteur-mouvement', 'Détecteur de mouvement', 'detecteur-mouvement', { technologie: 'IR' });
const transformateur = e('transformateur', 'Transformateur', 'transformateur');
const transformateurTbts = e('transformateur-tbts', 'Transformateur de sécurité 230/24 V', 'transformateur', {
  inscription: '230/24V\n63VA',
});
const compteur = e('compteur', 'Compteur kWh', 'compteur');
const compteurVert: ElementPalette = {
  ...e('compteur-vert', 'Compteur vert (production photovoltaïque)', 'compteur', { sens: 'vers' }),
  aussi: 'compteur de production, certificats verts, kWh, panneaux solaires',
};
const differentielB = e('differentiel-b', 'Différentiel 30 mA type B (borne de recharge)', 'differentiel', {
  sensibilite: 30,
  calibre: 40,
  typeDiff: 'B',
});

/**
 * Ligne domotique tout faite, à accrocher sur un module : bouton(s)-poussoir(s), puis l'organe
 * commandé (relais, télérupteur, variateur), puis le point lumineux.
 */
const ligneDomotique = (id: string, nom: string, [organe]: [Modele], boutons = 1, bouton: Record<string, unknown> = {}): ElementPalette => {
  let suite: Modele = { ...organe, enfants: [{ type: 'point-lumineux' }] };
  for (let i = 1; i < boutons; i++) suite = { type: 'bouton-poussoir', proprietes: bouton, enfants: [suite] };
  return e(id, nom, 'bouton-poussoir', bouton, [suite]);
};

/** Circuit tout fait : disjoncteur, câble VOB sous tube encastré (l'habitude de l'installateur), appareil. */
/** Modes de pose des câbles (menu des câbles et ajout guidé). */
export const POSES_CABLE: {
  id: string;
  nom: string;
  texte: string;
  p: Record<string, unknown>;
  petits?: boolean;
  pv?: boolean;
  types?: string[];
}[] = [
  { id: 'encastre', nom: 'Encastré', texte: 'encastré', p: { pose: 'encastree' }, petits: true },
  { id: 'encastre-tube', nom: 'Encastré sous tube', texte: 'encastré sous tube', p: { pose: 'encastree', conduit: true }, petits: true },
  { id: 'paroi', nom: 'Sur paroi', texte: 'sur paroi', p: { pose: 'apparente' }, petits: true, pv: true },
  {
    id: 'paroi-tube',
    nom: 'Sur paroi sous tube',
    texte: 'sur paroi sous tube',
    p: { pose: 'apparente', conduit: true },
    petits: true,
    pv: true,
  },
  { id: 'souterrain', nom: 'Souterrain', texte: 'souterrain', p: { pose: 'souterraine' }, types: ['EXVB', 'XVB'] },
  { id: 'aerien', nom: 'Aérien', texte: 'aérien', p: { pose: 'aerienne' }, types: ['XVB'] },
];
/** La pose dans la langue choisie (« souterrain », sans accent, passerait pour un mot de code). */
export const poseDite = (texte: string): string => (texte === 'souterrain' ? t('souterrain') : t(texte));

/** Câbles d'alimentation proposés pour un mode de pose (VOB seulement sous tube). */
export const typesDePose = (pose: (typeof POSES_CABLE)[number]): string[] =>
  pose.types ?? ['XVB', 'VVB', 'EXVB', 'XGB', ...('conduit' in pose.p ? ['VOB'] : [])];

/**
 * Câbles, en cascade (demande de l'utilisateur du 11/11/2026 : tout rangé par étapes, plus de
 * longues listes) : mode de pose → famille de câble → modèle. Câbles d'alimentation : nombre de
 * conducteurs (3G, ou 5G pour le triphasé) → section. Les conducteurs VOB ne se posent que sous
 * tube ; un câble enterré est de préférence armé (EXVB). Petits câbles (commande, bus, alarme,
 * réseau) dans les bâtiments seulement ; câbles photovoltaïques (courant continu, panneaux →
 * onduleur, 2 conducteurs sans terre) posés sur paroi.
 */
const CASCADE_CABLES: NiveauCascade[] = (() => {
  const poses = POSES_CABLE;
  const sections = [1.5, 2.5, 4, 6, 10, 16, 25];
  const virgule = (x: number) => String(x).replace('.', ',');
  const slug = (x: string) =>
    x
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
  // Petits câbles par famille (liste de valeurs.ts, même ordre).
  const familles = [
    { nom: 'Sonnerie (SVV, SGG)', types: PETITS_CABLES.filter((x) => /^(SVV|SGG) /.test(x)) },
    { nom: 'TGGF', types: PETITS_CABLES.filter((x) => x.startsWith('TGGF ')) },
    { nom: 'Alarme', types: PETITS_CABLES.filter((x) => x.startsWith('Câble d’alarme ')) },
    { nom: 'Bus KNX', types: PETITS_CABLES.filter((x) => /^(J-Y|YCYM)/.test(x)) },
    { nom: 'Réseau (UTP, FTP)', types: PETITS_CABLES.filter((x) => /^(UTP|FTP) /.test(x)) },
  ];
  return poses.map((pose) => {
    const types = typesDePose(pose);
    const parType: NiveauCascade[] = types.map((type) => {
      const parSection = (n: 3 | 4 | 5) =>
        sections.map((x) => ({
          nom: `${virgule(x)} mm²`,
          entree: {
            ...e(
              // Identifiants du 3G inchangés (symboles déjà rangés, essais).
              `cable-${pose.id}-${type.toLowerCase()}-${n === 3 ? '' : `${n}g-`}${virgule(x).replace(',', '-')}`,
              n === 5
                ? `${t('Câble')} ${type} 5G${virgule(x)} ${pose.texte} (${t('triphasé')})`
                : n === 4
                  ? `${t('Câble')} ${type} 4G${virgule(x)} ${pose.texte}`
                  : `${type === 'VOB' ? t('Conducteurs') : t('Câble')} ${type} ${virgule(x)} mm² ${pose.texte}`,
              'cable',
              { ...pose.p, typeCable: type, section: x, ...(n === 3 ? {} : { nbConducteurs: n }) },
            ),
            // Nom composé : traduit morceau par morceau au moment de l'afficher.
            nomTraduit: () =>
              n === 5
                ? `${t('Câble')} ${type} 5G${virgule(x)} ${poseDite(pose.texte)} (${t('triphasé')})`
                : n === 4
                  ? `${t('Câble')} ${type} 4G${virgule(x)} ${poseDite(pose.texte)}`
                  : `${type === 'VOB' ? t('Conducteurs') : t('Câble')} ${type} ${virgule(x)} mm² ${poseDite(pose.texte)}`,
            // Écriture de chantier : « XVB 3G2,5 » (3 conducteurs dont la terre, 2,5 mm²). Le 4G sert
            // surtout au moteur de volet (montée, descente, neutre, terre).
            aussi: type === 'VOB' ? undefined : `${type} ${n}G${virgule(x)}${n === 4 ? ', volet, moteur de volet' : ''}`, // pas-traduire (mots de recherche)
          },
        }));
      if (type === 'VOB') {
        const suite = parSection(3);
        return { nom: type, entree: suite[1]!.entree, suite };
      }
      const trois = parSection(3);
      const quatre = parSection(4);
      const cinq = parSection(5);
      return {
        nom: type,
        entree: trois[1]!.entree,
        suite: [
          { nom: '3 conducteurs', entree: trois[1]!.entree, suite: trois },
          // Demande de l'utilisateur du 6/12/2026 : moteur de volet = montée, descente, neutre, terre.
          { nom: '4 conducteurs (moteur de volet)', entree: quatre[0]!.entree, suite: quatre },
          { nom: '5 conducteurs (triphasé)', entree: cinq[1]!.entree, suite: cinq },
        ],
      };
    });
    // Écrits comme sur la gaine (« SVV 4×0,8 ») : le nombre de fils et le diamètre sont dans le
    // type, la section et le nombre de conducteurs restent vides.
    const petits: NiveauCascade[] = pose.petits
      ? familles.map((f) => {
          const suite = f.types.map((type) => {
            const court = type.startsWith('Câble d’alarme ') ? type.slice('Câble d’alarme '.length) : type; // pas-traduire
            const nom = () =>
              type.startsWith('Câble d’alarme ')
                ? t('Câble d’alarme {fils}', { fils: court }) // pas-traduire
                : t('Câble {type}', { type });
            return {
              nom: court,
              entree: {
                ...e(`cable-${pose.id}-petit-${slug(type)}`, `${nom()} ${pose.texte}`, 'cable', {
                  ...pose.p,
                  typeCable: type,
                  nbConducteurs: '',
                  section: '',
                  terre: false,
                }),
                nomTraduit: () => `${nom()} ${poseDite(pose.texte)}`,
              },
            };
          });
          return { nom: f.nom, entree: suite[0]!.entree, suite };
        })
      : [];
    const pv: NiveauCascade[] = pose.pv
      ? (() => {
          const suite = ['H1Z2Z2-K', 'PV1-F'].flatMap((type) =>
            [4, 6, 10].map((x) => {
              const nom = () => t('Câble {type} 2×{x} mm² (panneaux → onduleur)', { type, x });
              return {
                nom: `${type} 2×${x} mm²`, // pas-traduire
                entree: {
                  ...e(`cable-${pose.id}-pv-${type.toLowerCase()}-${x}`, `${nom()} ${pose.texte}`, 'cable', {
                    ...pose.p,
                    typeCable: type,
                    section: x,
                    nbConducteurs: 2,
                    terre: false,
                  }),
                  nomTraduit: () => `${nom()} ${poseDite(pose.texte)}`,
                },
              };
            }),
          );
          return [{ nom: 'Photovoltaïque', entree: suite[0]!.entree, suite }];
        })()
      : [];
    const suite = [...parType, ...petits, ...pv];
    return { nom: pose.nom, entree: parType[0]!.entree, suite };
  });
})();

/** Toutes les dernières cases d'un menu en cascade (les modèles qu'on pose). */
const feuilles = (n: NiveauCascade): ElementPalette[] => (n.suite ? n.suite.flatMap(feuilles) : [n.entree]);

const circuit = (id: string, nom: string, calibre: number, section: number, appareil: Modele): ElementPalette =>
  e(id, nom, 'disjoncteur', { calibre }, [
    { type: 'cable', proprietes: { typeCable: 'VOB', section, conduit: true }, enfants: [appareil] },
  ]);

/**
 * Commande et puissance tout faites, comme l'exemple « thermostat, relais, chaudière » validé par
 * l'utilisateur le 29/10/2026 (mode d'emploi de Trikker, p. 33 à 36) : circuit 1, l'organe de
 * commande (thermostat, horloge…) et la bobine ; circuit 2, le contact et l'appareil. Même repère
 * (KA1, KM1…) sur la bobine et le contact, même adresse (K1…) sur les trois : « # » devient le
 * premier numéro libre du schéma à la pose (`numeroterNouveaux`).
 */
const commandePuissance = (
  id: string,
  nom: string,
  commande: string,
  organe: 'relais' | 'contacteur',
  calibre: number,
  section: number,
  appareil: Modele,
  aussi: string,
): ElementPalette => {
  const lien = { type: organe, repere: `${organe === 'contacteur' ? 'KM' : 'KA'}#`, adresse: 'K#', fonctionDomotique: 'sortie' };
  return {
    ...e(`circuit-${id}`, nom, 'disjoncteur', { calibre: 6 }, [
      {
        type: 'relais',
        proprietes: { type: commande, adresse: 'K#', fonctionDomotique: 'entree' },
        enfants: [{ type: 'relais', proprietes: { ...lien, partie: 'bobine' } }],
      },
    ]),
    freres: [
      {
        type: 'disjoncteur',
        proprietes: { calibre },
        enfants: [
          {
            type: 'relais',
            proprietes: { ...lien, partie: 'contact' },
            enfants: [{ type: 'cable', proprietes: { typeCable: 'VOB', section, conduit: true }, enfants: [appareil] }],
          },
        ],
      },
    ],
    aussi,
  };
};

/** Éclairage commandé par des boutons-poussoirs (télérupteur, minuterie) : BP → BP → BP → organe → lampe. */
const circuitBoutons = (id: string, nom: string, organe: string, aussi: string): ElementPalette => {
  let suite: Modele = { type: 'relais', proprietes: { type: organe }, enfants: [{ type: 'point-lumineux' }] };
  for (let i = 0; i < 3; i++) suite = { type: 'bouton-poussoir', enfants: [suite] };
  return { ...circuit(`circuit-${id}`, nom, 16, 1.5, suite), aussi };
};

/** Circuits de commande les plus fréquents (demande de l'utilisateur du 30/10/2026). */
const CIRCUITS_COMMANDE: ElementPalette[] = [
  commandePuissance(
    'thermostat-chaudiere',
    'Thermostat → relais → chaudière (2 circuits)',
    'thermostat',
    'relais',
    16,
    1.5,
    { type: 'chaudiere' },
    'chauffage central, commande de la chaudière',
  ),
  commandePuissance(
    'horloge-boiler',
    'Horloge → contacteur → boiler (2 circuits)',
    'horaire',
    'contacteur',
    20,
    2.5,
    { type: 'chauffe-eau' },
    'chauffe-eau, heures creuses, nuit, interrupteur horaire',
  ),
  commandePuissance(
    'crepusculaire-eclairage',
    'Crépusculaire → contacteur → éclairage extérieur (2 circuits)',
    'crepusculaire',
    'contacteur',
    16,
    1.5,
    { type: 'point-lumineux' },
    'interrupteur crépusculaire, lampe extérieure, jardin, façade',
  ),
  {
    ...circuit('circuit-detecteur', 'Détecteur de mouvement avec une lampe', 16, 1.5, {
      type: 'detecteur-mouvement',
      proprietes: { technologie: 'IR' },
      enfants: [{ type: 'point-lumineux' }],
    }),
    aussi: 'détecteur de présence, lampe extérieure',
  },
  circuitBoutons('telerupteur', 'Télérupteur avec 3 boutons-poussoirs et une lampe', 'telerupteur', 'BP, couloir, plusieurs endroits'),
  circuitBoutons(
    'minuterie',
    'Minuterie avec 3 boutons-poussoirs et une lampe',
    'minuterie',
    'BP, cage d’escalier, hall, minuterie d’escalier',
  ),
];

const circuitBorne = (id: string, nom: string, typeDiff: string, borne: Record<string, unknown>): ElementPalette =>
  e(id, nom, 'differentiel', { sensibilite: 30, calibre: 40, typeDiff }, [
    {
      type: 'disjoncteur',
      proprietes: { calibre: 40 },
      enfants: [{ type: 'cable', proprietes: { section: 10 }, enfants: [{ type: 'borne-recharge', proprietes: borne }] }],
    },
  ]);

/**
 * Installation photovoltaïque toute faite (RGIE Livre 1, 7.112 : domestique ≤ 10 kVA) : circuit
 * réservé à l'onduleur, à placer sous le différentiel général ; câble AC jusqu'à l'onduleur
 * (3.1.2.2 : sources sur le schéma), puis câble DC (2 conducteurs, sans terre) vers les panneaux.
 */
const DC = { typeCable: 'H1Z2Z2-K', section: 4, nbConducteurs: 2, terre: false };
const circuitPV = (
  id: string,
  nom: string,
  disjoncteur: Record<string, unknown>,
  cableAC: Record<string, unknown>,
  onduleur: Record<string, unknown>,
  panneaux: string,
  options: { compteur?: boolean; batterie?: boolean } = {},
): ElementPalette => {
  const champ: Modele = { type: 'cable', proprietes: DC, enfants: [{ type: 'panneau-solaire', proprietes: { inscription: panneaux } }] };
  const ond: Modele = {
    type: 'onduleur',
    proprietes: onduleur,
    enfants: options.batterie ? [champ, { type: 'batterie' }] : [champ],
  };
  const cable: Modele = { type: 'cable', proprietes: { typeCable: 'XVB', ...cableAC }, enfants: [ond] };
  const suite: Modele = options.compteur ? { type: 'compteur', proprietes: { sens: 'vers' }, enfants: [cable] } : cable;
  return e(id, nom, 'disjoncteur', { nomCircuit: 'Photovoltaïque', ...disjoncteur }, [suite]);
};

const CATEGORIES_DE_BASE: readonly CategoriePalette[] = [
  {
    id: 'protections',
    nom: 'Disjoncteurs et différentiels',
    icone: 'disjoncteur-20',
    groupes: [
      {
        // Tout ce qui pose plusieurs symboles d'un coup est rangé dans un dossier « Circuits tout
        // faits » (demande de l'utilisateur du 8/11/2026 : sinon tout s'affichait mélangé).
        nom: 'Circuits tout faits',
        dossier: true,
        elements: [
          circuit('circuit-prises', 'Circuit de prises (20 A)', 20, 2.5, { type: 'prise' }),
          circuit('circuit-eclairage', "Circuit d'éclairage (16 A)", 16, 1.5, {
            type: 'interrupteur',
            enfants: [{ type: 'point-lumineux' }],
          }),
          // Circuits courants ajoutés le 11/11/2026 (choix de l'utilisateur, « les 10 premiers »).
          {
            // Trois prises doubles côte à côte au bout du câble (A1, A2, A3), jamais l'une derrière
            // l'autre en série (remarque de l'utilisateur du 11/11/2026).
            ...e('circuit-prises-cuisine', 'Circuit prises du plan de travail (20 A)', 'disjoncteur', { calibre: 20 }, [
              {
                type: 'cable',
                proprietes: { typeCable: 'VOB', section: 2.5, conduit: true },
                enfants: [1, 2, 3].map(() => ({ type: 'prise', proprietes: { nombre: 2 } })),
              },
            ]),
            aussi: 'cuisine, prises doubles, micro-ondes, bouilloire',
          },
          {
            ...circuit('circuit-prise-exterieure', 'Circuit prise extérieure semi-étanche (20 A)', 20, 2.5, {
              type: 'prise',
              proprietes: { semiEtanche: true },
            }),
            aussi: 'terrasse, jardin, façade, étanche',
          },
          e('differentiel-30-tableau', 'Différentiel 30 mA avec sous-tableau', 'differentiel', { sensibilite: 30, calibre: 40 }, [
            { type: 'tableau' },
          ]),
        ],
      },
      {
        nom: 'Disjoncteurs',
        reglage: 'disjoncteur',
        elements: [
          e('disjoncteur-10', 'Disjoncteur 10 A', 'disjoncteur', { calibre: 10 }),
          e('disjoncteur-16', 'Disjoncteur 16 A', 'disjoncteur', { calibre: 16 }),
          e('disjoncteur-20', 'Disjoncteur 20 A', 'disjoncteur', { calibre: 20 }),
          e('disjoncteur-25', 'Disjoncteur 25 A', 'disjoncteur', { calibre: 25 }),
          e('disjoncteur-32', 'Disjoncteur 32 A', 'disjoncteur', { calibre: 32 }),
          e('disjoncteur-40', 'Disjoncteur 40 A', 'disjoncteur', { calibre: 40 }),
          e('disjoncteur-3p', 'Disjoncteur tripolaire 16 A', 'disjoncteur', { calibre: 16, poles: 3 }),
          e('disjoncteur-3p-32', 'Disjoncteur tripolaire 32 A', 'disjoncteur', { calibre: 32, poles: 3 }),
          e('disjoncteur-4p', 'Disjoncteur tétrapolaire 16 A', 'disjoncteur', { calibre: 16, poles: 4 }),
          e('disjoncteur-4p-32', 'Disjoncteur tétrapolaire 32 A', 'disjoncteur', { calibre: 32, poles: 4 }),
          e('disjoncteur-4p-40', 'Disjoncteur tétrapolaire 40 A', 'disjoncteur', { calibre: 40, poles: 4 }),
        ],
      },
      {
        nom: 'Différentiels',
        reglage: 'differentiel',
        elements: [
          e('differentiel-30', 'Différentiel 30 mA', 'differentiel', { sensibilite: 30, calibre: 40 }),
          e('differentiel-30-4p', 'Différentiel 30 mA tétrapolaire', 'differentiel', { sensibilite: 30, calibre: 40, poles: 4 }),
          e('differentiel-300', 'Différentiel 300 mA', 'differentiel', { sensibilite: 300, calibre: 40 }),
          e('differentiel-300-4p', 'Différentiel 300 mA tétrapolaire 63 A', 'differentiel', { sensibilite: 300, calibre: 63, poles: 4 }),
          differentielB,
          {
            ...e('disjoncteur-differentiel-300', 'Disjoncteur + bloc différentiel 300 mA (63 A / C40 A)', 'differentiel', {
              sensibilite: 300,
              calibre: 63,
              poles: 4,
              disjoncteur: true,
              calibreDisjoncteur: 40,
              courbe: 'C',
              pouvoirCoupure: 3,
            }),
            aussi: 'bloc Vigi, bloc différentiel associé à un disjoncteur',
          },
          e('disjoncteur-differentiel-30', 'Disjoncteur différentiel 30 mA (C16 A)', 'differentiel', {
            sensibilite: 30,
            calibre: 16,
            disjoncteur: true,
            courbe: 'C',
            pouvoirCoupure: 3,
          }),
        ],
      },
      {
        nom: 'Fusibles, sectionneurs et parafoudres',
        dossier: true,
        elements: [
          { ...e('fusible', 'Coupe-circuit à fusible', 'fusible'), aussi: 'fusible, plomb, cartouche' },
          e('sectionneur-fusible', 'Sectionneur à fusible', 'sectionneur-fusible'),
          e('interrupteur-rotatif', 'Interrupteur rotatif', 'interrupteur-rotatif'),
          e('protection', 'Protection (déclencheur)', 'protection'),
          e('protection-electromagnetique', 'Protection électromagnétique', 'protection', { type: 'electromagnetique' }),
          e('parafoudre', 'Parafoudre', 'parafoudre'),
          e('eclateur', 'Éclateur', 'parafoudre', { type: 'eclateur' }),
        ],
      },
    ],
  },
  {
    id: 'alimentation',
    nom: 'Compteur, coffrets et terre',
    icone: 'compteur',
    groupes: [
      {
        nom: 'Arrivée du réseau',
        elements: [e('coffret-branchement', 'Coffret de branchement', 'coffret-branchement'), compteur],
      },
      {
        nom: 'Coffrets (tableaux)',
        elements: [
          {
            ...e('tableau', 'Coffret (tableau)', 'tableau'),
            aussi: 'tableau, sous-tableau, trait épais, grande barre noire, à poser après le compteur',
          },
          {
            ...e('tableau-marque', 'Coffret divisionnaire avec sa marque (1/)', 'tableau', { marque: '1/' }),
            aussi: 'sous-tableau, tableau divisionnaire',
          },
          {
            ...e('jeu-de-barres-4p', 'Jeu de barres 4P 125 A', 'jeu-de-barres'),
            aussi: 'répartiteur, peigne, barres, tétra, triphasé, Legrand, cadre en pointillés',
          },
          {
            ...e('jeu-de-barres-2p', 'Jeu de barres 2P', 'jeu-de-barres', { poles: 2, calibre: 63, connexions: 7 }),
            aussi: 'répartiteur, peigne, barres, mono, monophasé, cadre en pointillés',
          },
          {
            ...e('bornier', 'Bornier', 'bornier'),
            aussi: 'petit rond, borne, bornes, répartition, reprise d’un câble, Wago',
          },
        ],
      },
      {
        nom: 'Terre',
        elements: [
          e('terre', 'Barrette de terre et terre', 'barrette-terre', {}, [{ type: 'terre' }]),
          e('terre-seule', 'Prise de terre', 'terre'),
        ],
      },
      {
        nom: 'Nature du courant',
        elements: [
          e('nature-courant', 'Nature du courant', 'courant'),
          e('courant-monophase', 'Courant alternatif monophasé', 'courant', { nature: 'monophase' }),
          e('courant-triphase', 'Courant alternatif triphasé', 'courant', { nature: 'triphase' }),
          e('courant-continu', 'Courant continu', 'courant', { nature: 'continu' }),
        ],
      },
    ],
  },
  {
    id: 'cables',
    nom: 'Câbles et boîtes',
    icone: 'boite',
    groupes: [
      {
        nom: 'Câbles',
        reglage: 'cable',
        elements: CASCADE_CABLES.flatMap(feuilles),
        cascade: CASCADE_CABLES,
      },
      {
        nom: 'Boîtes et raccordements',
        elements: [
          e('boite', 'Boîte de dérivation', 'boite'),
          e('boite-connexion', 'Boîte de connexion', 'boite', { derivation: false }),
          e('borne-raccordement', 'Borne, point de raccordement', 'borne'),
          e('point-raccordement', 'Point de raccordement (plein)', 'borne', { pleine: true }),
        ],
      },
    ],
  },
  {
    id: 'prises',
    nom: 'Prises',
    icone: 'prise',
    groupes: [
      {
        nom: 'Prises de courant',
        elements: [
          e('prise', 'Prise', 'prise'),
          e('prise-double', 'Prise double', 'prise', { nombre: 2 }),
          e('prise-triple', 'Prise triple', 'prise', { nombre: 3 }),
          e('prise-quadruple', 'Prise quadruple', 'prise', { nombre: 4 }),
          e('prise-multiple-chiffre', 'Prises multiples (une coupelle et le nombre)', 'prise', { nombre: 3, representation: 'chiffre' }),
          e('prise-sans-enfant', 'Prise sans protection enfant', 'prise', { enfant: false }),
          e('prise-sans-terre', 'Prise sans terre (protection enfant)', 'prise', { terre: false }),
          e('prise-double-sans-terre', 'Prise double sans terre (protection enfant)', 'prise', { terre: false, nombre: 2 }),
          e('prise-triple-sans-terre', 'Prise triple sans terre (protection enfant)', 'prise', { terre: false, nombre: 3 }),
          e('prise-quadruple-sans-terre', 'Prise quadruple sans terre (protection enfant)', 'prise', { terre: false, nombre: 4 }),
          e('prise-sans-terre-sans-enfant', 'Prise sans terre ni protection enfant', 'prise', { terre: false, enfant: false }),
        ],
      },
      {
        nom: 'Prises spéciales',
        elements: [
          hermetique(e('prise-etanche', 'Prise hermétique', 'prise', { semiEtanche: true })),
          hermetique(e('prise-double-etanche', 'Prise double hermétique', 'prise', { nombre: 2, semiEtanche: true })),
          hermetique(e('prise-triple-etanche', 'Prise triple hermétique', 'prise', { nombre: 3, semiEtanche: true })),
          hermetique(e('prise-quadruple-etanche', 'Prise quadruple hermétique', 'prise', { nombre: 4, semiEtanche: true })),
          e('prise-triphasee', 'Prise triphasée tétra (3P+N+T)', 'prise', { phases: 3, neutre: true }),
          e('prise-triphasee-sans-neutre', 'Prise triphasée sans neutre (3P+T)', 'prise', { phases: 3 }),
          e('prise-interrupteur', 'Prise avec interrupteur', 'prise', { interrupteur: 2 }),
          e('prise-verrouillage', 'Prise avec interrupteur de verrouillage', 'prise', { interrupteur: 2, verrouillage: true }),
          e('prise-dans-tableau', 'Prise dans un tableau', 'prise', { interrupteur: 1, dansTableau: true }),
          e('prise-rasoir', 'Prise pour rasoir', 'prise', { transformateur: true, terre: false, enfant: false }),
          e('prise-usb', 'Prise USB', 'prise', { texte: 'USB' }),
        ],
      },
    ],
  },
  {
    id: 'interrupteurs',
    nom: 'Interrupteurs',
    icone: 'interrupteur',
    groupes: [
      {
        nom: 'Raccourcis (avec une lampe)',
        dossier: true,
        elements: [commandeLampe(2), commandeLampe(3), commandeLampe(4), doubleAllumageLampes, doubleVaEtVientLampes],
      },
      {
        nom: 'Interrupteurs simples',
        elements: [
          // Sans nombre de pôles, l'interrupteur simple est dessiné avec sa barre, comme l'unipolaire (23/10/2026).
          e('interrupteur', 'Interrupteur unipolaire', 'interrupteur'),
          e('interrupteur-bipolaire', 'Interrupteur bipolaire', 'interrupteur', { poles: 2 }),
          e('interrupteur-tripolaire', 'Interrupteur tripolaire', 'interrupteur', { poles: 3 }),
        ],
      },
      {
        nom: 'Va-et-vient et doubles allumages',
        elements: [
          e('va-et-vient', 'Va-et-vient', 'interrupteur', { type: 'va-et-vient' }),
          e('va-et-vient-bipolaire', 'Va-et-vient bipolaire', 'interrupteur', { type: 'va-et-vient', poles: 2 }),
          e('va-et-vient-tirette', 'Va-et-vient à tirette', 'interrupteur', { type: 'va-et-vient', tirette: true }),
          e('permutateur', 'Permutateur', 'interrupteur', { type: 'permutateur' }),
          e('double-allumage', 'Double allumage', 'interrupteur', { type: 'double-allumage' }),
        ],
      },
      {
        nom: 'Gradateurs et volets',
        elements: [
          e('gradateur', 'Gradateur (variateur)', 'interrupteur', { gradateur: true }),
          e('interrupteur-volets', 'Interrupteur pour volets', 'interrupteur', { type: 'double-allumage', volets: true }),
        ],
      },
      {
        nom: 'Interrupteurs spéciaux (témoin, tirette, étanche…)',
        elements: [
          e('interrupteur-temoin', 'Interrupteur à lampe témoin', 'interrupteur', { poles: 1, lampeTemoin: true }),
          e('interrupteur-signalisation', 'Interrupteur à lampe de signalisation', 'interrupteur', { poles: 1, lampeSignalisation: true }),
          e('interrupteur-retarde', 'Interrupteur à ouverture retardée', 'interrupteur', { poles: 1, ouvertureRetardee: true }),
          e('interrupteur-tirette', 'Interrupteur à tirette', 'interrupteur', { poles: 1, tirette: true }),
          hermetique(
            e('interrupteur-etanche', 'Interrupteur unipolaire hermétique', 'interrupteur', { poles: 1, semiEtanche: true }),
            'simple',
          ),
          hermetique(
            e('interrupteur-bipolaire-etanche', 'Interrupteur bipolaire hermétique', 'interrupteur', { poles: 2, semiEtanche: true }),
          ),
          hermetique(e('va-et-vient-etanche', 'Va-et-vient hermétique', 'interrupteur', { type: 'va-et-vient', semiEtanche: true }), '2D'),
          e('interrupteur-tableau', 'Interrupteur dans un tableau', 'interrupteur', { poles: 1, dansTableau: true }),
        ],
      },
    ],
  },
  {
    id: 'boutons',
    nom: 'Boutons-poussoirs et télérupteurs',
    icone: 'bouton-poussoir',
    groupes: [
      {
        nom: 'Boutons-poussoirs',
        elements: [
          boutonPoussoir,
          boutonPoussoirTemoin,
          boutonPoussoirVariateur,
          boutonPoussoirVolets,
          boutonPoussoirMultiple,
          hermetique(e('bouton-poussoir-etanche', 'Bouton-poussoir hermétique', 'bouton-poussoir', { semiEtanche: true })),
          e('bouton-poussoir-protege', 'Bouton-poussoir à accès protégé (glace à briser)', 'bouton-poussoir', { accesProtege: true }),
          e('bouton-poussoir-reduit', 'Bouton-poussoir (symbole réduit)', 'bouton-poussoir', { reduit: true }),
        ],
      },
      { nom: 'Télérupteurs, minuteries et variateurs', elements: [telerupteur, minuterie, variateur] },
      {
        nom: 'Commande sur un autre circuit (bobine et contact)',
        elements: [bobineTelerupteur, contactTelerupteur, bobineContacteur, contactContacteur],
      },
    ],
  },
  {
    id: 'eclairage',
    nom: 'Éclairage',
    icone: 'point-lumineux',
    groupes: [
      {
        nom: 'Points lumineux',
        elements: [
          e('point-lumineux', 'Point lumineux', 'point-lumineux'),
          e('applique', 'Applique murale', 'point-lumineux', { applique: true }),
          hermetique(e('point-lumineux-etanche', 'Point lumineux hermétique', 'point-lumineux', { semiEtanche: true })),
          e('luminaire-interrupteur', 'Luminaire avec interrupteur incorporé', 'point-lumineux', { interrupteur: true }),
          e('point-lumineux-detecteur', 'Point lumineux avec détecteur intégré', 'point-lumineux', { detecteur: true }),
        ],
      },
      {
        nom: 'Spots et tubes',
        elements: [
          e('spot', 'Spot', 'point-lumineux', { type: 'spot' }),
          e('spot-peu-divergent', 'Spot à faisceau peu divergent', 'point-lumineux', { type: 'spot', faisceau: 'peu-divergent' }),
          e('spot-divergent', 'Spot à faisceau divergent', 'point-lumineux', { type: 'spot', faisceau: 'divergent' }),
          { ...e('tube', 'Tube fluorescent', 'point-lumineux', { type: 'tl' }), aussi: 'TL, néon, réglette' },
          e('tube-2', 'Deux tubes fluorescents', 'point-lumineux', { type: 'tl', tubes: 2 }),
          e('tube-3', 'Trois tubes fluorescents', 'point-lumineux', { type: 'tl', tubes: 3 }),
          e('ballast', 'Ballast (lampe à décharge)', 'ballast'),
        ],
      },
      {
        nom: 'LED',
        elements: [
          e('led', 'LED', 'point-lumineux', { type: 'led' }),
          e('ruban-led', 'Ruban LED', 'point-lumineux', { type: 'ruban-led' }),
        ],
      },
      {
        nom: 'Sécurité et signalisation',
        elements: [
          {
            ...e('secours', 'Éclairage de sécurité', 'point-lumineux', { secours: 'central' }),
            aussi: 'éclairage de secours, sortie de secours',
          },
          {
            ...e('bloc-autonome', "Bloc autonome d'éclairage de sécurité", 'point-lumineux', { secours: 'autonome' }),
            aussi: 'BAES, éclairage de secours, sortie de secours',
          },
          e('signalisation', 'Lampe de signalisation', 'point-lumineux', { type: 'signalisation' }),
        ],
      },
    ],
  },
  {
    id: 'relais',
    nom: 'Relais, contacts et détecteurs',
    icone: 'relais',
    groupes: [
      { nom: 'Circuits tout faits', dossier: true, elements: CIRCUITS_COMMANDE },
      {
        nom: 'Relais et contacteurs',
        elements: [relais, contacteur, e('relais-indetermine', 'Relais (type non précisé)', 'relais', { type: 'indetermine' })],
      },
      { nom: 'Télérupteurs, minuteries et variateurs', elements: [telerupteur, minuterie, variateur] },
      {
        nom: 'Commande sur un autre circuit (bobine et contact)',
        elements: [bobineTelerupteur, contactTelerupteur, bobineContacteur, contactContacteur],
      },
      { nom: 'Thermostat, horaire et crépusculaire', elements: [thermostat, horaire, crepusculaire] },
      {
        nom: 'Contacts',
        elements: [
          e('contact', 'Contact', 'contact'),
          e('contact-ferme', 'Contact normalement fermé', 'contact', { normalementFerme: true }),
        ],
      },
      {
        nom: 'Détecteurs de mouvement',
        elements: [
          detecteurMouvement,
          e('detecteur-general', 'Détecteur de mouvement (symbole général)', 'detecteur-mouvement'),
          e('detecteur-ir-radar', 'Détecteur infrarouge et radar', 'detecteur-mouvement', { technologie: 'IR+R' }),
          e('detecteur-actif', 'Détecteur de mouvement actif', 'detecteur-mouvement', { technologie: 'actif' }),
        ],
      },
    ],
  },
  {
    id: 'appareils',
    nom: 'Appareils',
    icone: 'lave-linge',
    groupes: [
      {
        nom: 'Circuits tout faits',
        dossier: true,
        elements: [
          circuit('circuit-cuisiniere', 'Circuit cuisinière (32 A)', 32, 6, { type: 'appareil', proprietes: { type: 'cuisiniere' } }),
          circuit('circuit-four', 'Circuit four (20 A)', 20, 2.5, { type: 'appareil', proprietes: { type: 'four' } }),
          circuit('circuit-lave-linge', 'Circuit lave-linge (20 A)', 20, 2.5, { type: 'appareil', proprietes: { type: 'lave-linge' } }),
          circuit('circuit-seche-linge', 'Circuit sèche-linge (20 A)', 20, 2.5, { type: 'appareil', proprietes: { type: 'seche-linge' } }),
          circuit('circuit-lave-vaisselle', 'Circuit lave-vaisselle (20 A)', 20, 2.5, {
            type: 'appareil',
            proprietes: { type: 'lave-vaisselle' },
          }),
          // Circuits courants ajoutés le 11/11/2026 (choix de l'utilisateur, « les 10 premiers »).
          {
            ...circuit('circuit-taque-mono', 'Circuit taque de cuisson monophasée (32 A)', 32, 6, {
              type: 'appareil',
              proprietes: { type: 'cuisiniere' },
            }),
            aussi: 'induction, vitrocéramique, plaque de cuisson',
          },
          {
            ...e('circuit-taque-tri', 'Circuit taque de cuisson triphasée (4 pôles, 20 A)', 'disjoncteur', { calibre: 20, poles: 4 }, [
              {
                type: 'cable',
                proprietes: { typeCable: 'VOB', section: 2.5, nbConducteurs: 5, conduit: true },
                enfants: [{ type: 'appareil', proprietes: { type: 'cuisiniere' } }],
              },
            ]),
            aussi: 'induction, vitrocéramique, plaque de cuisson, tétrapolaire, 5G2,5',
          },
          {
            ...circuit('circuit-boiler', 'Circuit boiler (20 A)', 20, 2.5, { type: 'chauffe-eau', proprietes: { accumulation: true } }),
            aussi: 'chauffe-eau électrique, ballon d’eau chaude',
          },
          {
            ...circuit('circuit-chaudiere', 'Circuit chaudière (16 A)', 16, 1.5, { type: 'chaudiere' }),
            aussi: 'chauffage central, gaz, mazout',
          },
          {
            ...circuit('circuit-pompe-chaleur', 'Circuit pompe à chaleur (20 A)', 20, 2.5, {
              type: 'appareil',
              proprietes: { type: 'pompe-chaleur' },
            }),
            aussi: 'PAC, chauffage, unité extérieure',
          },
          {
            ...circuit('circuit-congelateur', 'Circuit congélateur (16 A)', 16, 2.5, {
              type: 'appareil',
              proprietes: { type: 'congelateur' },
            }),
            aussi: 'surgélateur, frigo, circuit séparé',
          },
          {
            ...circuit('circuit-volets', 'Circuit volets électriques (16 A)', 16, 1.5, {
              type: 'interrupteur',
              proprietes: { type: 'double-allumage', volets: true },
              enfants: [{ type: 'moteur', proprietes: { texte: 'M' } }],
            }),
            aussi: 'volets roulants, stores, moteur de volet',
          },
          {
            ...circuit('circuit-ventilation', 'Circuit ventilation (16 A)', 16, 1.5, {
              type: 'appareil',
              proprietes: { type: 'ventilateur' },
            }),
            aussi: 'VMC, système C, système D, extracteur',
          },
          {
            ...circuit('circuit-pompe-citerne', 'Circuit pompe de citerne (16 A)', 16, 2.5, { type: 'pompe' }),
            aussi: 'eau de pluie, citerne, puits, groupe hydrophore',
          },
        ],
      },
      {
        nom: 'Cuisine',
        elements: [
          e('cuisiniere', 'Cuisinière, taque', 'appareil', { type: 'cuisiniere' }),
          e('four', 'Four', 'appareil', { type: 'four' }),
          e('four-vapeur', 'Four à vapeur', 'appareil', { type: 'four-vapeur' }),
          e('micro-ondes', 'Four à micro-ondes', 'appareil', { type: 'micro-ondes' }),
          { ...e('lave-vaisselle', 'Lave-vaisselle', 'appareil', { type: 'lave-vaisselle' }), aussi: 'machine à vaisselle' },
          { ...e('hotte', 'Hotte (ventilateur)', 'appareil', { type: 'ventilateur' }), aussi: 'hotte aspirante, hotte de cuisine' },
          e('frigo', 'Frigo', 'appareil', { type: 'frigo' }),
          e('congelateur', 'Congélateur', 'appareil', { type: 'congelateur' }),
        ],
      },
      {
        nom: 'Lessive',
        elements: [
          e('lave-linge', 'Lave-linge', 'appareil', { type: 'lave-linge' }),
          e('seche-linge', 'Sèche-linge', 'appareil', { type: 'seche-linge' }),
        ],
      },
      {
        nom: 'Chauffage',
        elements: [
          e('chauffage', 'Appareil de chauffage', 'chauffage'),
          e('chauffage-ventilateur', 'Chauffage avec ventilateur', 'chauffage', { ventilateur: true }),
          e('chauffage-noye', 'Chauffage noyé dans une paroi (sol, mur, plafond)', 'chauffage', { noye: true }),
          e('accumulation', 'Chauffage à accumulation', 'chauffage', { accumulation: true }),
          {
            // Dessin propre à UniPos Plan (le RGIE n'a pas de symbole de pompe à chaleur).
            ...e('pompe-chaleur', 'Pompe à chaleur', 'appareil', { type: 'pompe-chaleur' }),
            aussi: 'PAC, chauffage, unité extérieure, air-eau, géothermie',
          },
          e('accumulation-ventilateur', 'Chauffage à accumulation avec ventilateur', 'chauffage', {
            accumulation: true,
            ventilateur: true,
          }),
        ],
      },
      {
        nom: 'Eau chaude et chaudières',
        elements: [
          e('chauffe-eau', 'Chauffe-eau', 'chauffe-eau'),
          e('chauffe-eau-accumulation', 'Chauffe-eau à accumulation', 'chauffe-eau', { accumulation: true }),
          e('chaudiere', 'Chaudière', 'chaudiere'),
          e('chaudiere-gaz', 'Chaudière au gaz', 'chaudiere', { energie: 'gaz-atmospherique' }),
          e('chaudiere-gaz-ventilateur', 'Chaudière au gaz à ventilateur', 'chaudiere', { energie: 'gaz-ventilateur' }),
          e('chaudiere-mazout', 'Chaudière au mazout', 'chaudiere', { energie: 'liquide' }),
          e('chaudiere-solide', 'Chaudière à combustible solide', 'chaudiere', { energie: 'solide' }),
          e('chaudiere-electrique', 'Chaudière électrique', 'chaudiere', { energie: 'electricite' }),
        ],
      },
      {
        nom: 'Ventilation, moteurs et pompes',
        elements: [
          {
            // RGIE, Livre 1, 2.13 : « Ventilateur (représenté avec canalisation électrique) ».
            ...e('ventilateur', 'Ventilateur, extracteur', 'appareil', { type: 'ventilateur' }),
            aussi: 'extracteur de salle de bain, aérateur, ventilation, VMC',
          },
          e('moteur', 'Moteur', 'moteur'),
          e('pompe', 'Pompe', 'pompe'),
          e('vanne', 'Vanne motorisée', 'vanne'),
        ],
      },
      {
        nom: 'Autres appareils',
        elements: [e('appareil', 'Appareil (général)', 'appareil'), e('petit-appareil', 'Petit appareil', 'petit-appareil')],
      },
    ],
  },
  {
    id: 'recharge',
    nom: 'Recharge de véhicules',
    icone: 'borne-recharge',
    groupes: [
      {
        nom: 'Circuits tout faits',
        dossier: true,
        elements: [
          circuitBorne('circuit-borne-b', 'Circuit borne 7,4 kW (différentiel type B)', 'B', { inscription: '7,4 kW' }),
          circuitBorne('circuit-borne-a', 'Circuit borne 7,4 kW (type A + RDC-DD dans la borne)', 'A', {
            inscription: '7,4 kW',
            rdcdd: true,
          }),
          e(
            'circuit-borne-tri',
            'Circuit borne 11 kW triphasée',
            'differentiel',
            { sensibilite: 30, calibre: 40, typeDiff: 'B', poles: 4 },
            [
              {
                type: 'disjoncteur',
                proprietes: { calibre: 20, poles: 4 },
                enfants: [
                  {
                    type: 'cable',
                    proprietes: { section: 6, nbConducteurs: 5 },
                    enfants: [{ type: 'borne-recharge', proprietes: { inscription: '11 kW' } }],
                  },
                ],
              },
            ],
          ),
        ],
      },
      {
        nom: 'Bornes et gestion',
        elements: [
          { ...e('borne-recharge', 'Borne de recharge', 'borne-recharge'), aussi: 'voiture électrique, wallbox, chargeur' },
          e('borne-recharge-7kw', 'Borne 7,4 kW avec RDC-DD 6 mA', 'borne-recharge', { inscription: '7,4 kW', rdcdd: true }),
          e('borne-recharge-double', 'Borne à deux points de connexion', 'borne-recharge', { points: 2 }),
          e('borne-recharge-22kw', 'Borne triphasée 22 kW, deux points de connexion', 'borne-recharge', {
            inscription: '22 kW',
            points: 2,
          }),
          e('borne-recharge-v2g', 'Borne bidirectionnelle (V2G)', 'borne-recharge', { bidirectionnelle: true }),
          differentielB,
          e('compteur-borne', 'Compteur de la borne (kWh)', 'compteur'),
          e('gestion-charge', 'Gestion de charge (délestage)', 'module', { nom: 'Gestion de charge', sorties: ['Borne'] }),
        ],
      },
    ],
  },
  {
    id: 'domotique',
    nom: 'Domotique',
    icone: 'domo-interrupteur',
    groupes: [
      {
        // Les trois circuits d'une domotique à une carte, comme les exemples des guides (demande de
        // l'utilisateur du 30/10/2026, pour le tuto, retiré le 2/11) : la carte, ses sorties (une première lampe X1),
        // et le bus des boutons-poussoirs sur un petit câble TGGF (sa façon de faire), bouton X1.
        nom: 'Circuits tout faits',
        dossier: true,
        elements: [
          e(
            'circuit-domotique-carte',
            'Circuit de la carte domotique (10 A)',
            'disjoncteur',
            { calibre: 10, nomCircuit: 'Carte domotique' },
            [
              {
                ...cableDomotique,
                enfants: [
                  { type: 'module', proprietes: { nom: 'Module domotique', commande: 'Alimentation de la carte', symboleEntree: 'AC' } },
                ],
              },
            ],
          ),
          e(
            'circuit-domotique-sorties',
            'Circuit des sorties domotiques (16 A)',
            'disjoncteur',
            { calibre: 16, nomCircuit: 'Éclairage domotique' },
            [
              {
                ...cableDomotique,
                enfants: [
                  {
                    type: 'module',
                    proprietes: { nom: 'Module domotique', commande: 'Sorties 1 à 12' },
                    enfants: [{ type: 'point-lumineux', proprietes: { adresse: 'X1', fonctionDomotique: 'sortie' } }],
                  },
                ],
              },
            ],
          ),
          e(
            'circuit-domotique-bus',
            'Circuit du bus des boutons-poussoirs (10 A)',
            'disjoncteur',
            { calibre: 10, nomCircuit: 'Alimentation du bus' },
            [
              {
                ...cableDomotique,
                enfants: [
                  {
                    type: 'module',
                    proprietes: { nom: 'Alimentation', sorties: ['Bus'], symboleEntree: 'AC', symboleSorties: 'DC' },
                    enfants: [
                      {
                        type: 'cable',
                        proprietes: { typeCable: 'TGGF 1×4×0,8', nbConducteurs: '', section: '', terre: false },
                        enfants: [{ type: 'bouton-poussoir', proprietes: { adresse: 'X1', fonctionDomotique: 'entree' } }],
                      },
                    ],
                  },
                ],
              },
            ],
          ),
        ],
      },
      {
        // Comme dans Trikker (dossier d'un utilisateur) : un module « Domotique » sans nombre fixe de
        // sorties ; chaque ligne qui en part est une commande BP → relais → appareil, et on en
        // ajoute autant qu'on veut par le point orange au-dessus des lignes.
        nom: 'Module domotique',
        elements: [e('module', 'Module domotique', 'module')],
      },
      {
        nom: 'Lignes toutes faites',
        dossier: true,
        elements: [
          ligneDomotique('ligne-domotique-relais', 'Ligne : bouton-poussoir → relais → point lumineux', [
            { type: 'relais', proprietes: { type: 'relais' } },
          ]),
          ligneDomotique(
            'ligne-domotique-2bp',
            'Ligne : 2 boutons-poussoirs → relais → point lumineux',
            [{ type: 'relais', proprietes: { type: 'relais' } }],
            2,
          ),
          ligneDomotique('ligne-domotique-telerupteur', 'Ligne : bouton-poussoir → télérupteur → point lumineux', [
            { type: 'relais', proprietes: { type: 'telerupteur' } },
          ]),
          ligneDomotique(
            'ligne-domotique-variateur',
            'Ligne : bouton-poussoir variateur → variateur → point lumineux',
            [{ type: 'relais', proprietes: { type: 'variateur' } }],
            1,
            { variateur: true },
          ),
          // Lampe alimentée par un autre circuit : on donne la même adresse au bouton-poussoir
          // et aux lampes ; le bouton affiche alors « X1 (→E1, E2) » comme dans Trikker.
          e('ligne-domotique-relais-seul', 'Ligne : bouton-poussoir → relais (lampe sur un autre circuit)', 'bouton-poussoir', {}, [
            { type: 'relais', proprietes: { type: 'relais' } },
          ]),
          e(
            'ligne-domotique-telerupteur-seul',
            'Ligne : bouton-poussoir → télérupteur (lampe sur un autre circuit)',
            'bouton-poussoir',
            {},
            [{ type: 'relais', proprietes: { type: 'telerupteur' } }],
          ),
        ],
      },
      {
        nom: 'Commandes classiques',
        elements: [
          boutonPoussoir,
          boutonPoussoirTemoin,
          boutonPoussoirVariateur,
          boutonPoussoirVolets,
          boutonPoussoirMultiple,
          telerupteur,
          variateur,
          minuterie,
          relais,
          contacteur,
          detecteurMouvement,
          thermostat,
          horaire,
          crepusculaire,
        ],
      },
      {
        nom: 'Modules et écran',
        elements: [
          e('module-alimentation', 'Alimentation de la domotique', 'module', {
            nom: 'Alimentation',
            sorties: ['Bus'],
            symboleEntree: 'AC',
            symboleSorties: 'DC',
          }),
          // Domotique centralisée (une carte) : l'électronique de la carte sur son propre disjoncteur,
          // les sorties des lampes dessinées à part, un module par disjoncteur (30/10/2026).
          e('module-carte', 'Alimentation de la carte domotique', 'module', {
            nom: 'Module domotique',
            commande: 'Alimentation de la carte',
            symboleEntree: 'AC',
          }),
          e('module-centrale', 'Centrale', 'module', { nom: 'Centrale', sorties: ['Bus'] }),
          e('module-controleur', 'Contrôleur (passerelle IP)', 'module', { nom: 'Contrôleur', sorties: ['Bus', 'IP'] }),
          e('ecran-tactile', 'Écran tactile', 'ecran-tactile'),
        ],
      },
      {
        // Symboles du tableau 2.23 du RGIE pour les systèmes domotiques (bus, sans fil) : rarement
        // employés sur chantier, gardés pour qui en a besoin, en fin de liste.
        nom: 'Symboles officiels du RGIE (peu employés)',
        elements: [
          e('unite-commande', 'Unité de commande', 'unite-commande'),
          e('domo-interrupteur', 'Interrupteur commandé', 'unite-commande', { commandes: ['bouton'], base: 'interrupteur' }),
          e('domo-gradateur', 'Gradateur commandé', 'unite-commande', { commandes: ['bouton'], base: 'gradateur' }),
          e('domo-volets', 'Volets commandés', 'unite-commande', { commandes: ['bouton', 'programmee'], base: 'volets' }),
          e('domo-prise', 'Prise commandée', 'unite-commande', { commandes: ['bouton'], base: 'prise' }),
          e('domo-point-lumineux', 'Point lumineux commandé', 'unite-commande', { commandes: ['bouton'], base: 'point-lumineux' }),
          e('domo-moteur', 'Moteur commandé (store, vanne)', 'unite-commande', { commandes: ['programmee'], base: 'moteur' }),
          e('domo-bouton', 'Bouton-poussoir domotique', 'unite-commande', { commandes: ['bouton'], base: 'bouton-poussoir' }),
          e('domo-extension', 'Interrupteur commandé avec extension', 'unite-commande', {
            commandes: ['detection', 'programmee'],
            extension: true,
            base: 'interrupteur',
          }),
          e('domo-detection', 'Commande par détection', 'unite-commande', { commandes: ['detection'], base: 'aucune' }),
          e('domo-programmee', 'Commande programmée (horaire)', 'unite-commande', { commandes: ['programmee'], base: 'aucune' }),
          e('commande-sans-fil', 'Commande sans fil', 'unite-commande', { commandes: ['sans-fil'], base: 'aucune' }),
        ],
      },
    ],
  },
  {
    id: 'sources',
    nom: 'Sources et photovoltaïque',
    icone: 'panneau-solaire',
    groupes: [
      {
        nom: 'Installations toutes faites',
        dossier: true,
        elements: [
          circuitPV(
            'pv-3kva',
            'Photovoltaïque 3 kVA (8 panneaux)',
            { calibre: 16 },
            { section: 2.5, nbConducteurs: 3 },
            { inscription: '3 kVA' },
            '8 ×\n375 Wc',
          ),
          circuitPV(
            'pv-5kva',
            'Photovoltaïque 5 kVA (13 panneaux)',
            { calibre: 25 },
            { section: 4, nbConducteurs: 3 },
            { inscription: '5 kVA' },
            '13 ×\n400 Wc',
          ),
          circuitPV(
            'pv-compteur',
            'Photovoltaïque 4 kVA avec compteur de production',
            { calibre: 20 },
            { section: 2.5, nbConducteurs: 3 },
            { inscription: '4 kVA' },
            '10 ×\n410 Wc',
            { compteur: true },
          ),
          circuitPV(
            'pv-batterie',
            'Photovoltaïque 5 kVA avec batterie (onduleur hybride)',
            { calibre: 25 },
            { section: 4, nbConducteurs: 3 },
            { inscription: '5 kVA', conversion: 'ac-dc' },
            '12 ×\n410 Wc',
            { batterie: true },
          ),
          circuitPV(
            'pv-triphase',
            'Photovoltaïque 10 kVA triphasé (réseau 3N400 V)',
            { calibre: 16, poles: 4 },
            { section: 2.5, nbConducteurs: 5 },
            { inscription: '10 kVA' },
            '24 ×\n410 Wc',
          ),
        ],
      },
      {
        nom: 'Panneaux solaires',
        elements: [
          e('panneau-solaire', 'Panneaux solaires', 'panneau-solaire'),
          e('panneau-solaire-v', 'Panneau solaire (autre dessin)', 'panneau-solaire', { forme: 'v' }),
          e('panneau-solaire-12', '12 panneaux de 410 Wc', 'panneau-solaire', { inscription: '12 ×\n410 Wc' }),
        ],
      },
      {
        nom: 'Compteur de production',
        elements: [compteurVert],
      },
      {
        nom: 'Onduleurs et convertisseurs',
        elements: [
          e('onduleur', 'Onduleur', 'onduleur'),
          e('onduleur-caracteristiques', 'Onduleur avec ses caractéristiques', 'onduleur', { inscription: 'Pmax U prim.\nPmax U sec.' }),
          e('module-onduleur', 'Onduleur (module)', 'module', {
            nom: 'Onduleur',
            sorties: ['AC'],
            symboleEntree: 'DC',
            symboleSorties: 'AC',
          }),
          e('redresseur-onduleur', 'Redresseur / onduleur AC ↔ DC', 'onduleur', { conversion: 'ac-dc' }),
          e('hacheur', 'Hacheur DC → DC', 'onduleur', { conversion: 'dc-dc' }),
        ],
      },
      { nom: 'Batteries', elements: [e('batterie', 'Batterie', 'batterie')] },
      { nom: 'Transformateurs', elements: [transformateur, transformateurTbts] },
    ],
  },
  {
    id: 'signalisation',
    nom: 'Sonnerie et parlophone',
    icone: 'sonnerie',
    groupes: [
      {
        nom: 'Sonneries et sirènes',
        elements: [
          e('sonnerie', 'Sonnerie', 'source-sonore'),
          e('vibreur', 'Vibreur', 'source-sonore', { type: 'vibreur' }),
          e('trompe', 'Trompe', 'source-sonore', { type: 'trompe' }),
          e('sirene', 'Sirène', 'source-sonore', { type: 'sirene' }),
          e('sirene-autonome', 'Sirène autonome (avec batterie)', 'source-sonore', { type: 'sirene', autonome: true }),
        ],
      },
      { nom: 'Transformateur de sonnerie', elements: [transformateurTbts] },
      {
        nom: 'Horloges',
        elements: [e('horloge', 'Horloge', 'horloge'), e('horloge-mere', 'Horloge mère', 'horloge', { mere: true })],
      },
      {
        nom: 'Parlophone et téléphone',
        elements: [
          e('parlophone', 'Parlophone', 'parlophone'),
          e('moniteur', 'Moniteur', 'parlophone', { type: 'moniteur' }),
          e('numeroteur', 'Numéroteur téléphonique', 'parlophone', { type: 'numeroteur' }),
          e('haut-parleur', 'Haut-parleur', 'haut-parleur'),
          e('microphone', 'Microphone', 'microphone'),
        ],
      },
      {
        nom: 'Gâches et serrures',
        elements: [
          e('gache', 'Gâche électrique', 'gache'),
          e('serrure', 'Serrure', 'serrure'),
          e('serrure-code', 'Serrure à code', 'serrure', { type: 'code' }),
          e('serrure-temps', 'Serrure de temps', 'serrure', { type: 'temps' }),
        ],
      },
    ],
  },
];

/** Texte libre (annotation) : un bouton « Texte » dans la barre du schéma (essai du 11/11/2026). */
export const TEXTE_LIBRE = e('texte', 'Texte', 'texte-libre');

/*
 * Rangement des tiroirs (essai du 11/11/2026, demande de l'utilisateur : comparé avec Visio,
 * ProfiCAD, QElectroTech, EPLAN, ElectriCAD…) : chaque symbole à un seul endroit, moins de tiroirs.
 * - « Boutons-poussoirs » rejoint « Interrupteurs » ; ses télérupteurs et sa « Commande sur un autre
 *   circuit », déjà dans « Relais », n'y sont plus en double.
 * - « Recharge de véhicules » rejoint « Appareils » (ses circuits avec ceux des appareils).
 * - Les circuits tout faits restent dans la catégorie de leurs appareils (un tiroir à part pour eux
 *   a été essayé, puis refusé par l'utilisateur : « beaucoup plus facile pour moi »).
 * - « Texte » n'est plus en bas de chaque tiroir (bouton de la barre du schéma).
 */
/** Ancienne catégorie → celle qui la reprend (aussi pour « Mes symboles » rangés avant). */
export const FUSIONS: Readonly<Record<string, string>> = { boutons: 'interrupteurs', recharge: 'appareils' };
/** Groupes retirés d'une catégorie : ils sont déjà ailleurs. */
const EN_DOUBLE: Readonly<Record<string, readonly string[]>> = {
  boutons: ['Télérupteurs, minuteries et variateurs', 'Commande sur un autre circuit (bobine et contact)'], // pas-traduire (noms de groupes)
};
/** Symboles retirés d'une catégorie : déjà dans un autre tiroir (le différentiel type B est dans « Différentiels »). */
const SYMBOLES_EN_DOUBLE: Readonly<Record<string, readonly string[]>> = {
  recharge: ['differentiel-b'],
  // Le transformateur 230/24 V reste dans « Sonnerie et parlophone » (transformateur de sonnerie).
  sources: ['transformateur-tbts'],
};
// liste-a-traduire (affichée avec t())
const NOUVEAUX_NOMS: Readonly<Record<string, string>> = {
  interrupteurs: 'Interrupteurs et boutons-poussoirs',
  relais: 'Relais, télérupteurs et détecteurs',
};
/** Groupes renommés en rejoignant une autre catégorie (aussi pour « Mes symboles » rangés avant). */
// liste-a-traduire (affichée avec t())
export const NOUVEAUX_GROUPES: Readonly<Record<string, string>> = { 'Bornes et gestion': 'Recharge de véhicules' };

function ranger(base: readonly CategoriePalette[]): CategoriePalette[] {
  const sorties = new Map<string, CategoriePalette>();
  for (const c of base) {
    const id = FUSIONS[c.id] ?? c.id;
    const cible = sorties.get(id) ?? { ...c, id, nom: NOUVEAUX_NOMS[id] ?? c.nom, groupes: [] };
    sorties.set(id, cible);
    for (const g of c.groupes) {
      if (EN_DOUBLE[c.id]?.includes(g.nom)) continue;
      const retires = SYMBOLES_EN_DOUBLE[c.id] ?? [];
      const nom = NOUVEAUX_GROUPES[g.nom] ?? g.nom;
      const elements = g.elements.filter((x) => !retires.includes(x.id));
      // Même dossier des deux côtés (« Circuits tout faits » de la recharge et des appareils) : un seul.
      const deja = cible.groupes.findIndex((x) => x.nom === nom);
      if (deja >= 0) cible.groupes[deja] = { ...cible.groupes[deja]!, elements: [...cible.groupes[deja]!.elements, ...elements] };
      else cible.groupes.push({ ...g, nom, elements });
    }
  }
  return [...sorties.values()];
}

export const PALETTE: readonly CategoriePalette[] = ranger(CATEGORIES_DE_BASE);

/** Toutes les entrées de la bibliothèque, une seule fois chacune (le texte libre compris). */
export const ENTREES: readonly ElementPalette[] = [
  ...new Map([...PALETTE.flatMap((c) => c.groupes.flatMap((g) => g.elements)), TEXTE_LIBRE].map((x) => [x.id, x])).values(),
];

/**
 * Ordre des catégories dans la colonne d'icônes : dans l'ordre du schéma (compteur et coffret,
 * protections, câbles), puis comme Trikker (prises, interrupteurs, éclairage,
 * relais, appareils, sonnerie, domotique, puis le reste). La bibliothèque s'ouvre sur « Prises ».
 */
const ORDRE_CATEGORIES = [
  'alimentation',
  'protections',
  'cables',
  'prises',
  'interrupteurs',
  'eclairage',
  'relais',
  'appareils',
  'signalisation',
  'domotique',
  'sources',
];

export const CATEGORIES: readonly CategoriePalette[] = [...PALETTE].sort(
  (a, b) => (ORDRE_CATEGORIES.indexOf(a.id) + 1 || 99) - (ORDRE_CATEGORIES.indexOf(b.id) + 1 || 99),
);

export const CATEGORIE_DE_DEPART = 'prises';

/**
 * Ligne de la liste des symboles : un grand dessin (la première variante) et, derrière la
 * flèche ▸, toutes ses variantes (celle-ci comprise).
 */
export interface LignePalette {
  tete: ElementPalette;
  variantes: readonly ElementPalette[];
}

/**
 * Lignes d'un sous-menu : les éléments d'un même type (ex. toutes les prises de courant) sont
 * rangés derrière une seule ligne ; chaque circuit tout fait garde sa propre ligne.
 */
export function lignesDe(g: GroupePalette): LignePalette[] {
  const lignes: { tete: ElementPalette; variantes: ElementPalette[] }[] = [];
  const parType = new Map<string, ElementPalette[]>();
  for (const x of g.elements) {
    // Un symbole de l'utilisateur garde sa propre ligne (rangé derrière un autre, on ne le verrait pas).
    const seul = !!x.modele.enfants?.length || !!x.perso;
    const deja = seul ? undefined : parType.get(x.modele.type);
    if (deja) {
      deja.push(x);
      continue;
    }
    const variantes = [x];
    lignes.push({ tete: x, variantes });
    if (!seul) parType.set(x.modele.type, variantes);
  }
  return lignes;
}

/** Endroits où l'entrée de la bibliothèque peut se placer (ceux de son premier élément). */
export function placesDe(entree: ElementPalette): readonly Place[] {
  return typeElement(entree.modele.type)?.places ?? [];
}

/** Crée les nœuds (avec de nouveaux identifiants) d'une entrée de la bibliothèque. */
/** Propriétés textuelles des entrées toutes faites, écrites dans la langue choisie (« Prises » → « Stopcontacten »). */
const PROPRIETES_TEXTE = ['nomCircuit', 'nom', 'commande', 'texte', 'sorties'];

/** Puissance d'un panneau solaire : « 410 Wc » (watt-crête) en français, « 410 Wp » en néerlandais et en allemand. */
const wattCrete = (v: unknown, ancien: string, nouveau: string): unknown =>
  typeof v === 'string' && ancien !== nouveau ? v.replace(new RegExp(`(\\d\\s?)${ancien}\\b`, 'g'), `$1${nouveau}`) : v;

/** Propriétés textuelles (nom d'un module, texte…) écrites dans la langue choisie. */
export function traduireProprietes(p: Record<string, unknown>): Record<string, unknown> {
  for (const k of PROPRIETES_TEXTE) {
    const v = p[k];
    if (typeof v === 'string') p[k] = traduitSiConnu(v);
    else if (Array.isArray(v)) p[k] = v.map((x) => (typeof x === 'string' ? traduitSiConnu(x) : x));
  }
  if (p.inscription) p.inscription = wattCrete(p.inscription, 'Wc', t('Wc'));
  return p;
}

/** Textes français que la bibliothèque écrit dans un dossier (nom d'un circuit tout fait, d'un module…). */
let textesPoses: string[] | null = null;
function textesDeLaBibliotheque(): string[] {
  if (textesPoses) return textesPoses;
  const s = new Set<string>();
  const parcourir = (m: Modele) => {
    const p = creerNoeud(m.type, m.proprietes ?? {}, []).proprietes;
    for (const k of PROPRIETES_TEXTE) {
      for (const v of Array.isArray(p[k]) ? (p[k] as unknown[]) : [p[k]]) if (typeof v === 'string' && v) s.add(v);
    }
    m.enfants?.forEach(parcourir);
  };
  const cascade = (n: NiveauCascade) => {
    parcourir(n.entree.modele);
    n.suite?.forEach(cascade);
  };
  for (const c of PALETTE) {
    for (const g of c.groupes) {
      for (const x of g.elements) [x.modele, ...(x.freres ?? [])].forEach(parcourir);
      g.cascade?.forEach(cascade);
    }
  }
  // Le texte libre n'est plus dans un tiroir (bouton « Texte » de la barre du schéma).
  parcourir(TEXTE_LIBRE.modele);
  return (textesPoses = [...s]);
}

/**
 * Changement de langue : les textes posés par la bibliothèque passent de l'ancienne langue à la
 * nouvelle (« Hausautomationskarte » redevient « Carte domotique »). Les autres textes du dossier,
 * écrits par l'utilisateur, ne sont pas touchés (erreur trouvée par l'utilisateur le 10/11/2026 :
 * des circuits posés en allemand restaient en allemand après le retour au français).
 */
export function retraduireNoeud(racine: Noeud, de: Langue, vers: Langue): Noeud {
  if (de === vers) return racine;
  const table = new Map<string, string>();
  for (const fr of textesDeLaBibliotheque()) {
    const ancien = traduireDans(fr, de);
    if (!table.has(ancien)) table.set(ancien, traduireDans(fr, vers));
  }
  const changer = (v: unknown) => (typeof v === 'string' ? (table.get(v) ?? v) : v);
  const parcourir = (n: Noeud): Noeud => {
    let proprietes = n.proprietes;
    for (const k of PROPRIETES_TEXTE) {
      const v = proprietes[k];
      const w = Array.isArray(v) ? v.map(changer) : changer(v);
      if (Array.isArray(v) ? v.some((x, i) => x !== (w as unknown[])[i]) : w !== v) proprietes = { ...proprietes, [k]: w };
    }
    const w = wattCrete(proprietes.inscription, traduireDans('Wc', de), traduireDans('Wc', vers));
    if (w !== proprietes.inscription) proprietes = { ...proprietes, inscription: w };
    const enfants = n.enfants.map(parcourir);
    return proprietes === n.proprietes && enfants.every((x, i) => x === n.enfants[i]) ? n : { ...n, proprietes, enfants };
  };
  return parcourir(racine);
}

/** Clé commune des deux va-et-vient jumeaux d'un double 2D dans un modèle copié (copies-favoris.ts). */
export const PAIRE = 'paire:';

/**
 * Jumeaux d'une branche copiée : chacun reçoit l'identifiant neuf de l'autre. Sans l'autre dans la copie
 * (ou copie rangée avant le 24/12/2026, qui renvoyait à l'original), il est seul.
 */
function relierPaires(racine: Noeud): Noeud {
  const paires = new Map<string, Noeud[]>();
  parcourir(racine, (n) => {
    const { jumeau, ...reste } = n.proprietes;
    if (jumeau === undefined) return;
    n.proprietes = reste;
    if (typeof jumeau === 'string' && jumeau.startsWith(PAIRE)) paires.set(jumeau, [...(paires.get(jumeau) ?? []), n]);
  });
  for (const [a, b, ...autres] of paires.values()) {
    if (!a || !b || autres.length) continue;
    a.proprietes = { ...a.proprietes, jumeau: b.id };
    b.proprietes = { ...b.proprietes, jumeau: a.id };
  }
  return racine;
}

export function instancier(m: Modele): Noeud {
  return relierPaires(instancierNoeud(m));
}

function instancierNoeud(m: Modele): Noeud {
  // Après creerNoeud : les valeurs par défaut (ex. « Texte » d'un texte libre) sont traduites aussi.
  const n = creerNoeud(m.type, m.proprietes ?? {}, (m.enfants ?? []).map(instancierNoeud));
  traduireProprietes(n.proprietes);
  return n;
}

/**
 * Petit texte écrit sous le dessin d'un disjoncteur ou d'un différentiel dans la bibliothèque :
 * ils ont tous le même symbole, le texte dit lequel c'est (ex. « 16 A · 2 pôles »).
 */
export function legendeEntree(entree: ElementPalette): string | undefined {
  const m = entree.modele;
  const type = typeElement(m.type);
  // Câbles hors cascade (triphasés, photovoltaïques) : l'écriture de chantier, ex. « XVB 5G2,5 ».
  if (type && m.type === 'cable') {
    const p = proprietesCompletes(type, m.proprietes ?? {});
    return `${p.typeCable} ${p.nbConducteurs}${p.terre ? 'G' : '×'}${String(p.section).replace('.', ',')}`;
  }
  if (!type || (m.type !== 'disjoncteur' && m.type !== 'differentiel')) return undefined;
  // Les circuits tout faits montrent déjà leurs valeurs dans leur dessin.
  if (m.enfants?.some((x) => x.type !== 'tableau')) return undefined;
  const p = proprietesCompletes(type, m.proprietes ?? {});
  const poles = t('{poles} pôles', { poles: p.poles });
  if (m.type === 'disjoncteur') return `${p.calibre} A · ${poles}`;
  const calibre = p.disjoncteur && !p.calibreDisjoncteur ? `${p.courbe}${p.calibre} A` : `${p.calibre} A`;
  const morceaux = [`${p.sensibilite} mA`, calibre, poles];
  if (p.typeDiff && p.typeDiff !== 'A') morceaux.push(t('type {type}', { type: p.typeDiff }));
  if (p.disjoncteur)
    morceaux.push(p.calibreDisjoncteur ? t('+ disj. {calibre} A', { calibre: `${p.courbe}${p.calibreDisjoncteur}` }) : t('disj. diff.'));
  if (m.enfants?.some((x) => x.type === 'tableau')) morceaux.push(t('+ sous-tableau'));
  return morceaux.join(' · ');
}

/** Lignes de description d'une entrée : chaque élément et ses caractéristiques principales. */
export function descriptionEntree(entree: ElementPalette): string[] {
  const lignes: string[] = [];
  const decrire = (m: Modele) => {
    const type = typeElement(m.type);
    if (!type) return;
    const p = proprietesCompletes(type, m.proprietes ?? {});
    let detail = '';
    // Relais : décrit par ses champs (type, ampères, bobine), plus complet que le texte écrit au schéma.
    if (type.etiquette && type.id !== 'relais') {
      detail = type
        .etiquette(p)
        .map((l) => l.map((x) => x.texte).join(''))
        .filter((t) => t.trim())
        .join(', ');
    } else {
      const symbole = trouverSymbole(type.symbole);
      const parDefaut = (symbole?.optionsParDefaut ?? {}) as Record<string, unknown>;
      detail = type.champs
        .map((c) => {
          const v = p[c.cle];
          if (c.type === 'oui-non') return v === true ? t(c.nom) : '';
          if (JSON.stringify(v) === JSON.stringify(parDefaut[c.cle]) || v === '' || v === undefined) return '';
          if (c.type === 'choix') return deuxPoints(t(c.nom), t(c.choix.find((x) => x.valeur === v)?.nom ?? String(v)));
          if (Array.isArray(v)) return '';
          return deuxPoints(t(c.nom), formatValeur(v));
        })
        .filter(Boolean)
        .join(', ');
    }
    lignes.push(detail ? deuxPoints(t(type.nom), detail) : t(type.nom));
    (m.enfants ?? []).forEach(decrire);
  };
  decrire(entree.modele);
  return lignes;
}

/** Le symbole de l'entrée vient-il du tableau 2.23 du RGIE (sinon, il ira dans la légende) ? */
export function origineEntree(entree: ElementPalette): Origine | undefined {
  const type = typeElement(entree.modele.type);
  const symbole = type && trouverSymbole(type.symbole);
  if (!type || !symbole) return undefined;
  return origineDe(symbole, type.optionsSymbole(proprietesCompletes(type, entree.modele.proprietes ?? {})));
}

/**
 * Valeurs par défaut de la configuration appliquées à une entrée au moment de la placer :
 * pouvoir de coupure et courbe des disjoncteurs (s'ils ne sont pas imposés par l'entrée),
 * calibre des circuits de prises et d'éclairage tout faits, type de câble des circuits tout faits.
 */
/** Circuits tout faits d'éclairage : leur disjoncteur prend le calibre choisi dans la configuration. */
const ECLAIRAGE_TOUT_FAIT = new Set(['circuit-eclairage', 'circuit-detecteur', 'circuit-telerupteur', 'circuit-minuterie']);

export function appliquerDefauts(entree: ElementPalette, d: DefautsBibliotheque): Modele {
  const toutFait = entree.id.startsWith('circuit-');
  const changer = (m: Modele, racine: boolean): Modele => {
    const p = { ...m.proprietes };
    if (m.type === 'disjoncteur') {
      if (p.pouvoirCoupure === undefined) p.pouvoirCoupure = d.pouvoirCoupure;
      if (p.courbe === undefined) p.courbe = d.courbe;
      if (racine && entree.id === 'circuit-prises') p.calibre = d.calibrePrises;
      if (racine && ECLAIRAGE_TOUT_FAIT.has(entree.id)) p.calibre = d.calibreEclairage;
    }
    if (toutFait && m.type === 'cable' && p.typeCable === 'VOB') p.typeCable = d.typeCable;
    return { ...m, proprietes: p, ...(m.enfants ? { enfants: m.enfants.map((e) => changer(e, false)) } : {}) };
  };
  return entree.deplace ? entree.modele : changer(entree.modele, true);
}

/** Nom d'une entrée dans la langue choisie (nom composé traduit morceau par morceau). */
export function nomEntree(entree: ElementPalette): string {
  return entree.nomTraduit?.() ?? t(entree.nom);
}
