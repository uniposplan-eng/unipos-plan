// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Propriétés communes à tous les éléments qui démarrent un circuit (disjoncteur, fusible…).

import type { Champ } from '../symboles/types';
import { lirePouvoirCoupure, lireValeur } from '../modele/format';
import type { TypeElement } from '../modele/elements';

export const CHAMPS_CIRCUIT: readonly Champ<Record<string, unknown>>[] = [
  {
    cle: 'nomCircuit',
    nom: 'Nom du circuit',
    type: 'texte',
    groupes: [
      {
        nom: 'Usage',
        valeurs: [
          'Prises',
          'Éclairage',
          'Éclairage et prises',
          'Cuisinière',
          'Taque de cuisson',
          'Four',
          'Micro-ondes',
          'Hotte',
          'Lave-vaisselle',
          'Frigo',
          'Congélateur',
          'Lave-linge',
          'Sèche-linge',
          'Chaudière',
          'Chauffe-eau',
          'Pompe à chaleur',
          'Chauffage',
          'Climatisation',
          'Ventilation (VMC)',
          'Extracteur',
          'Volets',
          'Porte de garage',
          'Portail',
          'Sonnerie',
          'Parlophone',
          'Alarme',
          'Domotique',
          'Borne de recharge',
          'Photovoltaïque',
          'Pompe',
          'Réserve',
        ],
      },
      {
        nom: 'Pièce',
        valeurs: [
          'Hall d’entrée',
          'Hall de nuit',
          'Salon',
          'Salle à manger',
          'Séjour',
          'Cuisine',
          'Arrière-cuisine',
          'Véranda',
          'Bureau',
          'WC',
          'Salle de bain',
          'Salle de douche',
          'Chambre',
          'Chambre 1',
          'Chambre 2',
          'Chambre 3',
          'Chambre 4',
          'Chambre 5',
          'Dressing',
          'Buanderie',
          'Garage',
          'Cave',
          'Cave 2',
          'Cave 3',
          'Grenier',
          'Combles',
          'Mezzanine',
          'Escalier',
          'Palier',
          'Chaufferie',
          'Atelier',
          'Débarras',
          'Salle de jeux',
          'Terrasse',
          'Jardin',
          'Abri de jardin',
          'Extérieur',
          'Rez-de-chaussée',
          'Étage',
          'Sous-sol',
        ],
      },
    ],
  },
  { cle: 'lettreFixe', nom: 'Lettre imposée', type: 'texte' },
];

/**
 * Partie d'installation réalisée avant le 1/10/1981 : la mention « partie ancienne » est écrite
 * sur le schéma (RGIE Livre 1, 3.1.2.1) et la vérification applique les dérogations de 8.2.1.
 * Partie existante examinée selon l'ancien RGIE (après le 1/10/1981, avant le Livre 1 de 2020) :
 * mention « partie ancien RGIE », dérogations de 8.2.2.
 * Vaut pour l'élément coché et tout ce qui le suit.
 */
export const CHAMPS_ANCIEN: readonly Champ<Record<string, unknown>>[] = [
  { cle: 'partieAncienne', nom: 'Partie ancienne (réalisée avant le 1/10/1981)', type: 'oui-non' },
  { cle: 'partieAncienRgie', nom: 'Partie existante « ancien RGIE » (contrôlée avant le RGIE de 2020)', type: 'oui-non' },
];
/** Éléments qui portent la case « Partie ancienne ». */
export const TYPES_ANCIEN = ['tableau', 'differentiel', 'disjoncteur', 'fusible'];

/** Mise en page du circuit à l'impression. */
export const CHAMPS_MISE_EN_PAGE: readonly Champ<Record<string, unknown>>[] = [
  { cle: 'nouvellePage', nom: 'Démarrer sur une nouvelle page', type: 'oui-non' },
];

/**
 * Domotique (comme dans Trikker) : une même adresse relie une commande (entrée) et ce qu'elle
 * commande (sortie). Gardé dans le dossier pour le plan de position et les vérifications.
 */
export const CHAMPS_DOMOTIQUE: readonly Champ<Record<string, unknown>>[] = [
  { cle: 'adresse', nom: 'Adresse (bouton à plusieurs touches : X1, X2…)', type: 'texte' },
  {
    cle: 'fonctionDomotique',
    nom: 'Fonction domotique',
    type: 'choix',
    choix: [
      { valeur: '', nom: '(automatique)' },
      { valeur: 'entree', nom: 'Entrée (commande)' },
      { valeur: 'sortie', nom: 'Sortie (commandé)' },
    ],
  },
];

/** Description d'une propriété d'un élément, y compris les propriétés communes. */
export function champDe(type: TypeElement, cle: string): Champ<Record<string, unknown>> | undefined {
  return [...type.champs, ...CHAMPS_CIRCUIT, ...CHAMPS_ANCIEN, ...CHAMPS_MISE_EN_PAGE, ...CHAMPS_DOMOTIQUE].find((c) => c.cle === cle);
}

/** Lecture d'une valeur tapée pour un élément (le pouvoir de coupure accepte « 4500 » ou « 4,5 kA »). */
export function lecteurPour(type: TypeElement) {
  return (cle: string, texte: string): unknown => {
    if (type.lecture?.[cle] === 'pouvoir-coupure') return lirePouvoirCoupure(texte);
    const champ = type.champs.find((c) => c.cle === cle);
    return lireValeur(texte, champ?.type === 'valeur' && champ.nombre === true);
  };
}
