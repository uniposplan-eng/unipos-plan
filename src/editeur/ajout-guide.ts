// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Ajout guidé (demande de l'utilisateur du 11/11/2026) : une ligne entière construite question par
// question (disjoncteur : pôles, calibre, courbe, pouvoir de coupure ; câble : pose, type,
// conducteurs, section ; puis ce qu'il y a au bout). Une question sans réponse (« Je ne sais pas »)
// laisse la valeur vide : le programme n'invente rien. Sans équipement, la ligne est posée telle quelle.

import { CALIBRES, COURBES, POUVOIRS_COUPURE } from '../modele/valeurs';
import { t } from '../langues';
import { ENTREES, PALETTE, POSES_CABLE, typesDePose, type ElementPalette, type Modele } from './bibliotheque';

/** « Je ne sais pas » : la question est passée, la valeur reste vide. */
export const PASSE = '' as const;
type Valeur<T> = T | typeof PASSE;

export type Equipement = { genre: 'prise'; nombre: number } | { genre: 'lampe' } | { genre: 'entree'; id: string };

export interface Reponses {
  poles?: Valeur<number>;
  calibre?: Valeur<number>;
  courbe?: Valeur<string>;
  pouvoirCoupure?: Valeur<number>;
  /** Le disjoncteur alimente un câble (non : il est posé seul). */
  cable?: boolean;
  pose?: Valeur<string>;
  typeCable?: Valeur<string>;
  nbConducteurs?: Valeur<number>;
  section?: Valeur<number>;
  equipements: Equipement[];
}

export type Etape =
  'poles' | 'calibre' | 'courbe' | 'pouvoirCoupure' | 'cable' | 'pose' | 'typeCable' | 'nbConducteurs' | 'section' | 'equipements';

/** Les étapes dans l'ordre ; sans câble, la ligne s'arrête au disjoncteur. */
export function etapes(r: Reponses): Etape[] {
  const debut: Etape[] = ['poles', 'calibre', 'courbe', 'pouvoirCoupure', 'cable'];
  return r.cable === false ? debut : [...debut, 'pose', 'typeCable', 'nbConducteurs', 'section', 'equipements'];
}

export const SECTIONS_GUIDE = [1.5, 2.5, 4, 6, 10, 16, 25, 35];
export const CONDUCTEURS_GUIDE = [3, 4, 5];

/** Choix proposés à une étape (valeurs enregistrées telles quelles). */
export function choixDe(etape: Etape, r: Reponses): (string | number)[] {
  switch (etape) {
    case 'poles':
      return [1, 2, 3, 4];
    case 'calibre':
      return CALIBRES.filter((x) => x <= 125);
    case 'courbe':
      return COURBES;
    case 'pouvoirCoupure':
      return POUVOIRS_COUPURE;
    case 'pose':
      return POSES_CABLE.map((p) => p.id);
    case 'typeCable': {
      const pose = POSES_CABLE.find((p) => p.id === r.pose);
      return pose ? typesDePose(pose) : ['XVB', 'VVB', 'EXVB', 'XGB', 'VOB'];
    }
    case 'nbConducteurs':
      return CONDUCTEURS_GUIDE;
    case 'section':
      return SECTIONS_GUIDE;
    default:
      return [];
  }
}

/** Équipements proposés au bout du câble : prises, lampes (entrées de la bibliothèque). */
export const LAMPES_GUIDE = ['lampe-2d', 'lampe-3d', 'double-allumage-2-lampes'];

/** Appareils de la bibliothèque, par dossier (Cuisine, Lessive, Chauffage…), sans les circuits tout faits. */
export function appareilsParDossier(): { dossier: string; entrees: ElementPalette[] }[] {
  const c = PALETTE.find((x) => x.id === 'appareils');
  return (c?.groupes ?? [])
    .filter((g) => !g.dossier && !g.cascade)
    .map((g) => ({ dossier: g.nom, entrees: g.elements.filter((e) => !e.modele.enfants?.length && !e.freres?.length) }))
    .filter((g) => g.entrees.length > 0);
}

const entree = (id: string) => ENTREES.find((e) => e.id === id);

/** Modèle d'un équipement posé au bout du câble. */
export function modeleEquipement(q: Equipement): Modele | null {
  if (q.genre === 'prise') return { type: 'prise', proprietes: q.nombre > 1 ? { nombre: q.nombre } : {} };
  if (q.genre === 'lampe') return { type: 'interrupteur', enfants: [{ type: 'point-lumineux' }] };
  return entree(q.id)?.modele ?? null;
}

const valeur = <T>(v: Valeur<T> | undefined): T | '' => (v === undefined ? PASSE : v);

/**
 * La ligne entière : disjoncteur → câble → équipements côte à côte sous le câble (comme les prises
 * d'un circuit, jamais l'une derrière l'autre). Les questions passées laissent leur valeur vide.
 */
export function construireLigne(r: Reponses): Modele {
  const disjoncteur: Modele = {
    type: 'disjoncteur',
    proprietes: {
      poles: valeur(r.poles),
      calibre: valeur(r.calibre),
      courbe: valeur(r.courbe),
      pouvoirCoupure: valeur(r.pouvoirCoupure),
    },
  };
  if (r.cable === false) return disjoncteur;
  const pose = POSES_CABLE.find((p) => p.id === r.pose);
  const cable: Modele = {
    type: 'cable',
    proprietes: {
      // Mode de pose passé : « Non précisé », la valeur prévue pour ça.
      ...(pose ? pose.p : { pose: 'indeterminee' }),
      typeCable: valeur(r.typeCable),
      nbConducteurs: valeur(r.nbConducteurs),
      section: valeur(r.section),
    },
    enfants: r.equipements.map(modeleEquipement).filter((m): m is Modele => !!m),
  };
  return { ...disjoncteur, enfants: [cable] };
}

/** L'outil « Ajout guidé » : les points orange d'un disjoncteur ; le point choisi ouvre les questions. */
export const ENTREE_GUIDE: ElementPalette = {
  id: 'ajout-guide',
  nom: 'Ajout guidé', // pas-traduire (nom traduit par nomTraduit)
  nomTraduit: () => t('Ajout guidé'),
  modele: { type: 'disjoncteur' },
  guide: true,
};
