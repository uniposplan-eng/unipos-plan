// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Tiroirs réglables (essai du 11/11/2026, idée prise chez ElectriCAD) : au lieu d'un dessin par
// version (11 disjoncteurs presque pareils), une seule ligne « Disjoncteur » avec ses réglages
// juste en dessous (pôles, ampères, courbe, pouvoir de coupure). Les derniers réglages sont retenus.

import { SENSIBILITES, TYPES_DIFFERENTIEL } from '../modele/valeurs';
import { t } from '../langues';
import { POSES_CABLE, type ElementPalette, type GenreReglage } from './bibliotheque';
import { choixDe } from './ajout-guide';

export type Valeurs = Record<string, string | number>;

export interface ChampReglage {
  cle: string;
  /** Nom du réglage (traduit à l'affichage). */
  nom: string;
  choix: (v: Valeurs) => (string | number)[];
  texte: (x: string | number) => string;
  /** Réglage montré seulement dans certains cas (courbe : pour un disjoncteur différentiel). */
  visible?: (v: Valeurs) => boolean;
}

/** Interrupteur différentiel ou disjoncteur différentiel (qui protège aussi contre les surintensités). */
// liste-a-traduire (affichée avec t())
const APPAREILS_DIFF: Readonly<Record<string, string>> = {
  interrupteur: 'Interrupteur différentiel',
  disjoncteur: 'Disjoncteur différentiel',
};
const avecDisjoncteur = (v: Valeurs) => v.appareil === 'disjoncteur';

const virgule = (x: string | number) => String(x).replace('.', ',');

export const CHAMPS: Readonly<Record<GenreReglage, readonly ChampReglage[]>> = {
  disjoncteur: [
    { cle: 'poles', nom: 'Pôles', choix: () => choixDe('poles', { equipements: [] }), texte: (x) => `${x}P` },
    { cle: 'calibre', nom: 'Ampères', choix: () => choixDe('calibre', { equipements: [] }), texte: (x) => `${x} A` },
    { cle: 'courbe', nom: 'Courbe', choix: () => choixDe('courbe', { equipements: [] }), texte: String },
    {
      cle: 'pouvoirCoupure',
      nom: 'Pouvoir de coupure',
      choix: () => choixDe('pouvoirCoupure', { equipements: [] }),
      texte: (x) => `${virgule(x)} kA`,
    },
  ],
  differentiel: [
    { cle: 'appareil', nom: 'Appareil', choix: () => Object.keys(APPAREILS_DIFF), texte: (x) => t(APPAREILS_DIFF[x] ?? String(x)) },
    { cle: 'sensibilite', nom: 'Sensibilité', choix: () => SENSIBILITES.filter((x) => x <= 300), texte: (x) => `${x} mA` },
    { cle: 'typeDiff', nom: 'Type', choix: () => TYPES_DIFFERENTIEL, texte: (x) => t('type {type}', { type: x }) },
    {
      cle: 'calibre',
      nom: 'Ampères',
      choix: (v) => (avecDisjoncteur(v) ? choixDe('calibre', { equipements: [] }) : [25, 40, 63, 80, 100]),
      texte: (x) => `${x} A`,
    },
    { cle: 'poles', nom: 'Pôles', choix: () => [2, 4], texte: (x) => `${x}P` },
    { cle: 'courbe', nom: 'Courbe', choix: () => choixDe('courbe', { equipements: [] }), texte: String, visible: avecDisjoncteur },
    {
      cle: 'pouvoirCoupure',
      nom: 'Pouvoir de coupure',
      choix: () => choixDe('pouvoirCoupure', { equipements: [] }),
      texte: (x) => `${virgule(x)} kA`,
      visible: avecDisjoncteur,
    },
  ],
  cable: [
    {
      cle: 'pose',
      nom: 'Pose',
      choix: () => choixDe('pose', { equipements: [] }),
      texte: (x) => t(POSES_CABLE.find((p) => p.id === x)?.nom ?? String(x)),
    },
    // Les câbles qui se posent ainsi (pas de VOB sans tube, en terre : EXVB ou XVB…).
    { cle: 'typeCable', nom: 'Câble', choix: (v) => choixDe('typeCable', { equipements: [], pose: String(v.pose) }), texte: String },
    { cle: 'nbConducteurs', nom: 'Conducteurs', choix: () => choixDe('nbConducteurs', { equipements: [] }), texte: (x) => `${x}G` },
    { cle: 'section', nom: 'Section', choix: () => choixDe('section', { equipements: [] }), texte: (x) => `${virgule(x)} mm²` },
  ],
};

/** Réglages d'un tiroir neuf : les valeurs par défaut du disjoncteur, du différentiel et du câble. */
export const VALEURS_DE_DEPART: Readonly<Record<GenreReglage, Valeurs>> = {
  disjoncteur: { poles: 2, calibre: 16, courbe: 'C', pouvoirCoupure: 3 },
  differentiel: { appareil: 'interrupteur', sensibilite: 30, typeDiff: 'A', calibre: 40, poles: 2, courbe: 'C', pouvoirCoupure: 3 },
  cable: { pose: 'encastre-tube', typeCable: 'VOB', nbConducteurs: 3, section: 2.5 },
};

/** Garde des valeurs possibles : un câble qui ne se pose pas ainsi est remplacé par le premier qui convient. */
export function corriger(genre: GenreReglage, v: Valeurs): Valeurs {
  const r: Valeurs = { ...VALEURS_DE_DEPART[genre], ...v };
  for (const c of CHAMPS[genre]) {
    if (c.visible && !c.visible(r)) continue;
    const possibles = c.choix(r);
    if (!possibles.includes(r[c.cle]!)) r[c.cle] = possibles[0]!;
  }
  return r;
}

/** L'élément de la bibliothèque qui correspond aux réglages (un clic le choisit, comme un dessin). */
export function entreeReglee(genre: GenreReglage, valeurs: Valeurs): ElementPalette {
  const v = corriger(genre, valeurs);
  const champs = CHAMPS[genre].filter((c) => !c.visible || c.visible(v));
  const id = `regle-${genre}-${champs.map((c) => v[c.cle]).join('-')}`;
  if (genre === 'cable') {
    const pose = POSES_CABLE.find((p) => p.id === v.pose)!;
    const ecriture = `${v.typeCable} ${v.nbConducteurs}G${virgule(v.section!)}`;
    return {
      id,
      nom: `Câble ${ecriture} ${pose.texte}`, // pas-traduire (nom traduit par nomTraduit)
      nomTraduit: () => `${t('Câble')} ${ecriture} ${t(pose.texte)}`,
      modele: {
        type: 'cable',
        proprietes: { ...pose.p, typeCable: v.typeCable, nbConducteurs: v.nbConducteurs, section: v.section, terre: true },
      },
      reglage: { genre, valeurs: v },
    };
  }
  // Le premier réglage du différentiel (interrupteur ou disjoncteur différentiel) donne son nom.
  const nom = genre === 'disjoncteur' ? 'Disjoncteur' : (APPAREILS_DIFF[String(v.appareil)] ?? 'Différentiel'); // pas-traduire (traduit par nomTraduit)
  const morceaux = (genre === 'differentiel' ? champs.slice(1) : champs).map((c) => c.texte(v[c.cle]!));
  const proprietes: Valeurs = {};
  for (const c of champs) if (c.cle !== 'appareil') proprietes[c.cle] = v[c.cle]!;
  return {
    id,
    nom: `${nom} ${morceaux.join(' ')}`, // pas-traduire (nom traduit par nomTraduit)
    nomTraduit: () => `${t(nom)} ${morceaux.join(' ')}`,
    modele: { type: genre, proprietes: genre === 'differentiel' && avecDisjoncteur(v) ? { ...proprietes, disjoncteur: true } : proprietes },
    reglage: { genre, valeurs: v },
  };
}

const CLE = 'unipos-plan.reglages-bibliotheque';

/** Derniers réglages de chaque tiroir (gardés sur l'appareil ; sans mémoire, ceux de départ). */
export function lireReglagesTiroirs(): Record<GenreReglage, Valeurs> {
  let lu: Partial<Record<GenreReglage, Valeurs>> = {};
  try {
    const brut: unknown = JSON.parse(localStorage.getItem(CLE) ?? '{}');
    if (brut && typeof brut === 'object') lu = brut as Partial<Record<GenreReglage, Valeurs>>;
  } catch {
    // Mémoire indisponible : réglages de départ.
  }
  return {
    disjoncteur: corriger('disjoncteur', lu.disjoncteur ?? {}),
    differentiel: corriger('differentiel', lu.differentiel ?? {}),
    cable: corriger('cable', lu.cable ?? {}),
  };
}

export function garderReglagesTiroirs(r: Record<GenreReglage, Valeurs>): void {
  try {
    localStorage.setItem(CLE, JSON.stringify(r));
  } catch {
    // Mémoire indisponible : les réglages repartent de zéro la prochaine fois.
  }
}
