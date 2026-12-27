// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Tableau 2.23 J : domotique. L'unité de commande est un rectangle en deux parties :
// en bas le symbole de base (interrupteur, prise…), en haut le type de commande.
// Le module (centrale, sorties) et l'écran tactile sont des dessins propres.

import { Crayon } from '../crayon';
import { largeurEm } from '../largeurs';
import { boiteEnglobante } from '../geometrie';
import { TAILLE_PETIT } from '../constantes';
import type { Dessin } from '../types';
import { AMENEE, definir } from './commun';
import { dessinerBouton, dessinerInterrupteur, interrupteur, boutonPoussoir } from './commande';
import { dessinerPrise, prise } from './prises';
import { dessinerPointLumineux, pointLumineux } from './eclairage';
import { dessinerCourant } from './generalites';
import { moteur } from './appareils';

export type TypeCommande = 'bouton' | 'sans-fil' | 'programmee' | 'detection';

/** Petit dessin d'un type de commande, centré en (x, y). */
function glypheCommande(c: Crayon, type: TypeCommande, x: number, y: number): void {
  switch (type) {
    case 'bouton':
      c.cercle(x, y, 0.75).cercle(x, y, 0.32);
      break;
    case 'sans-fil':
      c.cercle(x - 0.55, y, 0.16, { plein: true }).ondes(x + 0.25, y, 1.4);
      break;
    case 'programmee':
      c.horloge(x, y, 0.75);
      break;
    case 'detection':
      c.ondes(x, y, 1.6);
      break;
  }
}

const BANDE = 2.8;
const LARGEUR_GLYPHE = 2;

/** Bande des types de commande ; renvoie sa largeur. Coin haut-gauche en (0, y0). */
function bandeCommandes(c: Crayon, commandes: readonly TypeCommande[], y0: number, largeurMin: number, extension: boolean): number {
  const l = Math.max(largeurMin, commandes.length * LARGEUR_GLYPHE + 0.8);
  c.rect(0, y0, l, BANDE);
  const yc = y0 + BANDE / 2;
  commandes.forEach((t, i) => glypheCommande(c, t, 0.4 + LARGEUR_GLYPHE * (i + 0.5), yc));
  if (extension) {
    // Extension de commande par bouton-poussoir : bouton relié à l'extérieur de la bande.
    c.ligne(l, yc, l + 1.3, yc)
      .cercle(l + 2.05, yc, 0.75)
      .cercle(l + 2.05, yc, 0.32);
  }
  return l;
}

export type BaseUnite = 'aucune' | 'interrupteur' | 'gradateur' | 'volets' | 'prise' | 'point-lumineux' | 'bouton-poussoir' | 'moteur';

export interface OptionsUniteCommande {
  commandes: TypeCommande[];
  extension: boolean;
  base: BaseUnite;
  /** Nom écrit sous le carré (ex. « Hall »), comme celui des boutons-poussoirs (30/10/2026). */
  nom?: string;
}

function dessinBase(base: BaseUnite): Dessin | null {
  switch (base) {
    case 'interrupteur':
      return dessinerInterrupteur({ ...interrupteur.optionsParDefaut, poles: 1 });
    case 'gradateur':
      return dessinerInterrupteur({ ...interrupteur.optionsParDefaut, poles: 1, gradateur: true });
    case 'volets':
      return dessinerInterrupteur({ ...interrupteur.optionsParDefaut, type: 'double-allumage', volets: true });
    case 'moteur':
      return moteur.dessiner({ texte: 'M' });
    case 'prise':
      return dessinerPrise({ ...prise.optionsParDefaut, terre: true, interrupteur: 1 });
    case 'point-lumineux':
      return dessinerPointLumineux(pointLumineux.optionsParDefaut);
    case 'bouton-poussoir':
      return dessinerBouton(boutonPoussoir.optionsParDefaut);
    case 'aucune':
      return null;
  }
}

export function dessinerUniteCommande(o: OptionsUniteCommande): Dessin {
  const c = new Crayon();
  const hBase = 6.4;
  const yBase = -3;
  const l = bandeCommandes(c, o.commandes, yBase - BANDE, 7.5, o.extension);
  c.rect(0, yBase, l, hBase);
  const base = dessinBase(o.base);
  if (base) {
    // Le symbole de base est réduit et centré dans la partie basse.
    const b = boiteEnglobante({ primitives: base.primitives, connexions: [] });
    const e = Math.min((l - 1.8) / b.l, (hBase - 1.8) / b.h, 1);
    c.inclure(base, {
      echelle: e,
      dx: l / 2 - (b.x + b.l / 2) * e,
      dy: yBase + hBase / 2 - (b.y + b.h / 2) * e,
    });
  }
  if (o.nom?.trim()) c.petitTexte(l / 2, yBase + hBase + 0.4, o.nom.trim(), { ancre: 'milieu', base: 'haut' });
  return c.entree(0, 0).sortie(l, 0).dessin();
}

export const uniteCommande = definir<OptionsUniteCommande>({
  id: 'unite-commande',
  nom: 'Unité de commande domotique',
  famille: 'domotique',
  origine: 'rgie',
  // Interrupteur pour volets : hors du tableau 2.23, comme le symbole seul.
  origineSelon: (o) => (o.base === 'volets' ? 'propre' : 'rgie'),
  elementTrik: 'DomoticaSturing',
  description: 'Types de commande : locale par bouton-poussoir, sans fil, programmée, par détection, et extension par bouton-poussoir.',
  optionsParDefaut: { commandes: ['bouton'], extension: false, base: 'interrupteur', nom: '' },
  champs: [
    {
      cle: 'commandes',
      nom: 'Types de commande',
      type: 'plusieurs',
      choix: [
        { valeur: 'bouton', nom: 'Bouton-poussoir' },
        { valeur: 'sans-fil', nom: 'Sans fil' },
        { valeur: 'programmee', nom: 'Programmée' },
        { valeur: 'detection', nom: 'Par détection' },
      ],
    },
    { cle: 'extension', nom: 'Extension par bouton-poussoir', type: 'oui-non' },
    { cle: 'nom', nom: 'Nom (écrit sous le carré, ex. Hall)', type: 'texte' },
    {
      cle: 'base',
      nom: 'Symbole de base',
      type: 'choix',
      choix: [
        { valeur: 'aucune', nom: 'Aucun' },
        { valeur: 'interrupteur', nom: 'Interrupteur' },
        { valeur: 'gradateur', nom: 'Gradateur (variateur)' },
        { valeur: 'volets', nom: 'Interrupteur pour volets' },
        { valeur: 'prise', nom: 'Prise avec interrupteur' },
        { valeur: 'point-lumineux', nom: 'Point lumineux' },
        { valeur: 'bouton-poussoir', nom: 'Bouton-poussoir' },
        { valeur: 'moteur', nom: 'Moteur (volet, store, vanne)' },
      ],
    },
  ],
  dessiner: dessinerUniteCommande,
  variantes: [
    {
      id: 'unite-commande-interrupteur',
      nom: 'Interrupteur commandé par détection et programmation, avec extension',
      options: { commandes: ['detection', 'programmee'], extension: true, base: 'interrupteur' },
      note: 'Exemple du tableau 2.23 J',
    },
    {
      id: 'unite-commande-prise',
      nom: 'Prise avec interrupteur, commandée par bouton, programmation et sans fil',
      options: { commandes: ['bouton', 'programmee', 'sans-fil'], base: 'prise' },
      note: 'Exemple du tableau 2.23 J',
    },
    {
      id: 'unite-commande-point-lumineux',
      nom: 'Point lumineux commandé sans fil',
      options: { commandes: ['sans-fil'], base: 'point-lumineux' },
    },
    { id: 'unite-commande-seule', nom: 'Commande domotique seule (bouton-poussoir)', options: { commandes: ['bouton'], base: 'aucune' } },
    {
      id: 'unite-commande-gradateur',
      nom: 'Gradateur commandé par bouton-poussoir',
      options: { commandes: ['bouton'], base: 'gradateur' },
    },
    {
      id: 'unite-commande-volets',
      nom: 'Volets commandés par bouton-poussoir et programmation',
      options: { commandes: ['bouton', 'programmee'], base: 'volets' },
    },
    { id: 'unite-commande-moteur', nom: 'Moteur commandé par programmation', options: { commandes: ['programmee'], base: 'moteur' } },
  ],
});

// ----- Module domotique, centrale, onduleur photovoltaïque -----

export interface OptionsModule {
  nom: string;
  sorties: string[];
  symboleEntree: 'aucun' | 'AC' | 'DC';
  symboleSorties: 'aucun' | 'AC' | 'DC';
  /** Ce que le module commande (« Éclairage rez »), écrit au-dessus du rectangle. */
  commande: string;
}

export function dessinerModule(o: OptionsModule): Dessin {
  const c = new Crayon();
  const n = Math.max(1, o.sorties.length);
  const pas = 2.4;
  const h = Math.max(5, n * pas + 1.2);
  // Sans sortie nommée (module domotique de Trikker) : pas de colonne de sorties, juste la boîte.
  const colonne = o.sorties.length ? Math.max(2.5, ...o.sorties.map((s) => largeurEm(s) * TAILLE_PETIT + 1)) : 0;
  const largeurNom = largeurEm(o.nom, true) * 2.2 + 2.5;
  const l = Math.max(9, largeurNom + colonne);
  c.ligne(0, 0, AMENEE, 0).rect(AMENEE, -h / 2, l, h);
  const x1 = AMENEE + l;
  c.texte(AMENEE + (l - colonne) / 2 + 0.3, 0, o.nom, { taille: 2.2, gras: true });
  if (o.commande) c.texte(AMENEE + l / 2, -h / 2 - 0.7, o.commande, { taille: 2.2, base: 'bas' });
  if (colonne) c.ligne(x1 - colonne, -h / 2, x1 - colonne, h / 2, { tirets: true });
  for (let i = 0; i < n; i++) {
    const y = -((n - 1) * pas) / 2 + i * pas;
    const nomSortie = o.sorties[i] ?? '';
    if (nomSortie) c.petitTexte(x1 - colonne / 2, y, nomSortie);
    c.ligne(x1, y, x1 + 1.6, y).connexion(n === 1 ? 'sortie' : `sortie-${i + 1}`, x1 + 1.6, y, 'droite');
  }
  // Nature du courant écrite au-dessus du fil d'entrée et du premier fil de sortie.
  const courant = (s: 'aucun' | 'AC' | 'DC', x: number, y: number) => {
    // Continu : trait plein sur trait interrompu, comme sur les onduleurs (tableau 2.23 H).
    if (s === 'AC') c.inclure(dessinerCourant('alternatif', 1.6), { dx: x, dy: y - 1.3 });
    if (s === 'DC') c.continu(x + 0.8, y - 1.5, 1.6);
  };
  courant(o.symboleEntree, 0.3, 0);
  courant(o.symboleSorties, x1, -((n - 1) * pas) / 2);
  return c.entree().dessin();
}

export const moduleDomotique = definir<OptionsModule>({
  id: 'module',
  nom: 'Module (domotique, centrale, onduleur)',
  famille: 'domotique',
  origine: 'propre',
  elementTrik: 'DomoticaModule',
  description: "Nom du module, noms des sorties et nature du courant à l'entrée et aux sorties.",
  // Comme dans Trikker : pas de sortie nommée au départ, autant de lignes qu'on veut en sortent.
  // « Module domotique » dans le rectangle, ce qu'il commande au-dessus (demande de l'utilisateur du
  // 30/10/2026 : le nom de ce qu'il alimente dans le rectangle ne disait plus que c'était un module).
  optionsParDefaut: { nom: 'Module domotique', sorties: [], symboleEntree: 'aucun', symboleSorties: 'aucun', commande: '' },
  champs: [
    {
      cle: 'nom',
      nom: 'Nom du module',
      type: 'texte',
      suggestions: [
        'Module domotique',
        'Domotique',
        'Sorties',
        'Variateur',
        'Volets',
        'Entrées',
        'Alimentation',
        'Contrôleur',
        'Gestion de charge',
        'Centrale',
        'Onduleur',
      ],
    },
    {
      cle: 'commande',
      nom: 'Ce qu’il commande (écrit au-dessus)',
      type: 'texte',
      suggestions: ['Éclairage rez', 'Éclairage étage', 'Prises commandées', 'Volets', 'Sorties 1 à 12', 'Sorties 13 à 24'],
    },
    { cle: 'sorties', nom: 'Noms des sorties (séparés par des virgules)', type: 'liste-textes' },
    {
      cle: 'symboleEntree',
      nom: "Courant à l'entrée",
      type: 'choix',
      choix: [
        { valeur: 'aucun', nom: 'Pas de symbole' },
        { valeur: 'AC', nom: 'Alternatif (AC)' },
        { valeur: 'DC', nom: 'Continu (DC)' },
      ],
    },
    {
      cle: 'symboleSorties',
      nom: 'Courant aux sorties',
      type: 'choix',
      choix: [
        { valeur: 'aucun', nom: 'Pas de symbole' },
        { valeur: 'AC', nom: 'Alternatif (AC)' },
        { valeur: 'DC', nom: 'Continu (DC)' },
      ],
    },
  ],
  dessiner: dessinerModule,
  variantes: [
    { id: 'module-domotique', nom: 'Module domotique', options: {} },
    { id: 'module-domotique-4', nom: 'Module domotique à 4 sorties nommées', options: { sorties: ['S1', 'S2', 'S3', 'S4'] } },
    { id: 'module-centrale', nom: 'Centrale', options: { nom: 'Centrale', sorties: ['Bus'] } },
    {
      id: 'module-sorties',
      nom: 'Module de sorties à relais (8 sorties)',
      options: { nom: 'Sorties', sorties: ['S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7', 'S8'] },
    },
    { id: 'module-variateur', nom: 'Module variateur (4 sorties)', options: { nom: 'Variateur', sorties: ['D1', 'D2', 'D3', 'D4'] } },
    { id: 'module-volets', nom: 'Module volets (4 moteurs)', options: { nom: 'Volets', sorties: ['V1', 'V2', 'V3', 'V4'] } },
    {
      id: 'module-alimentation',
      nom: 'Alimentation de la domotique (bus)',
      options: { nom: 'Alimentation', sorties: ['Bus'], symboleEntree: 'AC', symboleSorties: 'DC' },
    },
    {
      id: 'module-onduleur-pv',
      nom: 'Onduleur photovoltaïque (module DC → AC)',
      options: { nom: 'Onduleur', sorties: ['AC'], symboleEntree: 'DC', symboleSorties: 'AC' },
    },
  ],
});

export const ecranTactile = definir<object>({
  id: 'ecran-tactile',
  nom: 'Écran tactile',
  famille: 'domotique',
  origine: 'propre',
  elementTrik: 'Touchscreen',
  optionsParDefaut: {},
  champs: [],
  dessiner: () =>
    new Crayon()
      .ligne(0, 0, 1.6, 0)
      .rect(1.6, -2.4, 6.4, 4.8, { arrondi: 0.4 })
      .rect(2.4, -1.7, 4.8, 2.9)
      .cercle(4.8, 1.8, 0.3)
      .entree()
      .sortie(8)
      .dessin(),
  variantes: [{ id: 'ecran-tactile', nom: 'Écran tactile', options: {} }],
});

export const domotique = [uniteCommande, moduleDomotique, ecranTactile];
