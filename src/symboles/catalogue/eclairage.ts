// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Tableau 2.23 G (éclairage) : point lumineux, applique, tube fluorescent, projecteur
// (spot), éclairage de sécurité, appareil auxiliaire (ballast). LED et lampe de
// signalisation : formes de la norme IEC 60617.

import { Crayon } from '../crayon';
import { boiteEnglobante } from '../geometrie';
import { EPAISSEUR_EPAISSE } from '../constantes';
import type { Dessin, Origine } from '../types';
import { definir } from './commun';

export interface OptionsPointLumineux {
  type: 'standard' | 'spot' | 'tl' | 'led' | 'ruban-led' | 'signalisation';
  /** Spot (projecteur) : forme du faisceau. */
  faisceau: 'general' | 'peu-divergent' | 'divergent';
  /** Tube fluorescent : nombre de tubes. */
  tubes: number;
  /** Éclairage de sécurité : sur circuit de sécurité (central) ou bloc autonome. */
  secours: 'non' | 'central' | 'autonome';
  applique: boolean;
  /** Interrupteur unipolaire incorporé au luminaire. */
  interrupteur: boolean;
  /** Détecteur de mouvement intégré (dessin propre). */
  detecteur: boolean;
  semiEtanche: boolean;
  /** Nombre de luminaires identiques (écrit « ×n »). */
  nombre: number;
}

/** Diode électroluminescente (LED) partant de x, fil compris. Renvoie la fin du dessin. */
function diode(c: Crayon, x: number, fleches: boolean): number {
  c.ligne(x, 0, x + 0.8, 0);
  c.poly(
    [
      [x + 0.8, -1.25],
      [x + 0.8, 1.25],
      [x + 3, 0],
    ],
    { ferme: true },
  );
  c.ligne(x + 3, -1.25, x + 3, 1.25).ligne(x + 3, 0, x + 3.8, 0);
  if (fleches) c.fleche(x + 1.7, -1.3, x + 2.6, -2.5, 0.55).fleche(x + 2.5, -0.9, x + 3.4, -2.1, 0.55);
  return x + 3.8;
}

export function dessinerPointLumineux(o: OptionsPointLumineux): Dessin {
  const c = new Crayon();
  let sortie = 2;
  // Circuit de sécurité : point plein au centre de la lampe (tableau 2.23 G).
  const securite = (x: number, r = 0.5) => {
    if (o.secours === 'central') c.cercle(x, 0, r, { plein: true });
  };
  if (o.secours === 'autonome') {
    // Bloc autonome d'éclairage de sécurité : carré épais, croix et point.
    c.rect(0, -3, 6, 6, { epaisseur: EPAISSEUR_EPAISSE }).croix(3, 0, 1.9).cercle(3, 0, 0.55, { plein: true });
    sortie = 6;
  } else {
    switch (o.type) {
      case 'standard':
        c.ligne(0, 0, 2, 0).croix(2, 0, 1.5);
        securite(2);
        if (o.interrupteur) c.segment(3.5, -1.5, 30, 1);
        // L'applique s'écarte un peu quand le crochet de l'interrupteur incorporé est dessiné.
        if (o.applique) c.ligne(o.interrupteur ? 5.1 : 4.4, -2.2, o.interrupteur ? 5.1 : 4.4, 2.2);
        break;
      case 'spot': {
        // Comme Trikker : arc ouvert « ( » et petit rond barré à l'intérieur, de la largeur de la lampe
        // de signalisation (sans l'arc, on ne distinguait plus le spot de la lampe de signalisation).
        c.arc(1.48, 0, 1.48, 85, 275).cercleCroix(1.7, 0, 0.7);
        securite(1.7, 0.3);
        if (o.faisceau === 'peu-divergent') c.fleche(2.9, -0.7, 4.6, -0.7, 0.6).fleche(2.9, 0.7, 4.6, 0.7, 0.6);
        if (o.faisceau === 'divergent') c.fleche(2.7, -0.8, 4.2, -2.1, 0.6).fleche(2.7, 0.8, 4.2, 2.1, 0.6);
        sortie = 2.4;
        break;
      }
      case 'tl': {
        const n = Math.max(1, Math.round(o.tubes));
        const h = Math.max(1.3, (n - 1) * 0.3 + 0.7);
        // Trait normal, comme les autres symboles (le trait épais paraissait beaucoup plus foncé).
        c.ligne(0, -h, 0, h).ligne(7, -h, 7, h);
        for (let i = 0; i < n; i++) c.ligne(0, (i - (n - 1) / 2) * 0.6, 7, (i - (n - 1) / 2) * 0.6);
        // Interrupteur incorporé et applique, comme sur le point lumineux ordinaire (TL de Trikker).
        securite(3.5);
        if (o.interrupteur) c.segment(7, -h, 30, 1);
        if (o.applique) c.ligne(o.interrupteur ? 8.6 : 7.9, -2.2, o.interrupteur ? 8.6 : 7.9, 2.2);
        sortie = 7;
        break;
      }
      case 'led':
        sortie = diode(c, 0, true);
        securite(1.6);
        break;
      case 'ruban-led': {
        const milieu = diode(c, 0, true);
        sortie = diode(c, milieu, false);
        securite(milieu);
        c.rect(0.4, -3, sortie - 0.8, 4.6, { tirets: true, arrondi: 0.6 });
        break;
      }
      case 'signalisation':
        c.ligne(0, 0, 1, 0).cercleCroix(2.2, 0, 1.2);
        securite(2.2);
        sortie = 3.4;
        break;
    }
  }
  // Interrupteur incorporé sur toute lampe (spot, LED, ruban, signalisation, bloc de secours) : le même
  // petit crochet, en haut à droite du dessin (point lumineux ordinaire et TL : dessinés plus haut).
  const dejaFait = o.secours !== 'autonome' && (o.type === 'standard' || o.type === 'tl');
  if (o.interrupteur && !dejaFait) {
    const d = boiteEnglobante(c.dessin());
    c.segment(d.x + d.l, d.y, 30, 1);
  }
  const b = boiteEnglobante(c.dessin());
  if (o.detecteur) {
    const x = b.x + b.l + 0.3;
    c.rect(x, b.y - 2.2, 2.4, 2.4).ondes(x + 1.3, b.y - 1, 1.4);
  }
  if (o.semiEtanche)
    // Spot étroit : le « h » s'écarte vers la gauche pour ne pas toucher le « ×N ».
    c.petitTexte((o.type === 'spot' ? Math.min(b.x, b.x + b.l - 3.7) : b.x) - 0.2, b.y - 0.2, 'h', {
      gras: true,
      ancre: 'fin',
      base: 'bas',
    });
  if (o.nombre > 1) c.petitTexte(b.x + b.l, b.y - 0.3, `×${Math.round(o.nombre)}`, { ancre: 'fin', base: 'bas' });
  return c.entree().sortie(sortie).dessin();
}

function originePointLumineux(o: OptionsPointLumineux): Origine {
  if (o.detecteur || (o.type === 'ruban-led' && o.secours !== 'autonome')) return 'propre';
  // Le RGIE ne montre le point du circuit de sécurité que sur le point lumineux : ailleurs, la légende le dit.
  if (o.secours === 'central' && o.type !== 'standard') return 'propre';
  if ((o.type === 'led' || o.type === 'signalisation') && o.secours !== 'autonome') return 'iec';
  return 'rgie';
}

export const pointLumineux = definir<OptionsPointLumineux>({
  id: 'point-lumineux',
  nom: "Point d'éclairage",
  famille: 'eclairage',
  origine: 'rgie',
  origineSelon: originePointLumineux,
  elementTrik: 'Lichtpunt',
  optionsParDefaut: {
    type: 'standard',
    faisceau: 'general',
    tubes: 1,
    secours: 'non',
    applique: false,
    interrupteur: false,
    detecteur: false,
    semiEtanche: false,
    nombre: 1,
  },
  champs: [
    {
      cle: 'type',
      nom: 'Type',
      type: 'choix',
      visible: (o) => o.secours !== 'autonome',
      choix: [
        { valeur: 'standard', nom: 'Point lumineux' },
        { valeur: 'spot', nom: 'Spot (projecteur)' },
        { valeur: 'tl', nom: 'Tube fluorescent' },
        { valeur: 'led', nom: 'LED' },
        { valeur: 'ruban-led', nom: 'Ruban LED' },
        { valeur: 'signalisation', nom: 'Lampe de signalisation' },
      ],
    },
    {
      cle: 'faisceau',
      nom: 'Faisceau du spot',
      type: 'choix',
      visible: (o) => o.type === 'spot' && o.secours !== 'autonome',
      choix: [
        { valeur: 'general', nom: 'Général' },
        { valeur: 'peu-divergent', nom: 'Peu divergent' },
        { valeur: 'divergent', nom: 'Divergent' },
      ],
    },
    { cle: 'tubes', nom: 'Nombre de tubes', type: 'nombre', min: 1, max: 4, visible: (o) => o.type === 'tl' && o.secours !== 'autonome' },
    {
      cle: 'secours',
      nom: 'Éclairage de secours',
      type: 'choix',
      // Le point du circuit de sécurité ne se dessine que sur le point lumineux (tableau 2.23 G).
      visible: (o) => o.type === 'standard' || o.secours !== 'non',
      choix: [
        { valeur: 'non', nom: 'Non' },
        { valeur: 'central', nom: 'Sur circuit de sécurité' },
        { valeur: 'autonome', nom: 'Bloc autonome' },
      ],
    },
    // Applique et interrupteur incorporé : dessins du tableau 2.23 G pour le point lumineux seulement.
    {
      cle: 'applique',
      nom: 'Applique murale',
      type: 'oui-non',
      visible: (o) => (o.type === 'standard' || o.type === 'tl') && o.secours !== 'autonome',
    },
    {
      cle: 'interrupteur',
      nom: 'Interrupteur incorporé',
      type: 'oui-non',
    },
    { cle: 'detecteur', nom: 'Détecteur intégré', type: 'oui-non' },
    { cle: 'semiEtanche', nom: 'Hermétique', type: 'oui-non' },
    { cle: 'nombre', nom: 'Nombre de luminaires', type: 'nombre', min: 1, max: 50 },
  ],
  dessiner: dessinerPointLumineux,
  variantes: [
    { id: 'point-lumineux', nom: "Point d'attente d'appareil d'éclairage (point lumineux)", options: {} },
    { id: 'point-lumineux-applique', nom: "Point d'attente en applique murale", options: { applique: true } },
    { id: 'tube-fluorescent', nom: "Appareil d'éclairage à fluorescence", options: { type: 'tl' } },
    { id: 'tube-fluorescent-3', nom: "Appareil d'éclairage à trois tubes fluorescents", options: { type: 'tl', tubes: 3 } },
    { id: 'projecteur', nom: 'Projecteur (spot)', options: { type: 'spot' } },
    { id: 'projecteur-peu-divergent', nom: 'Projecteur à faisceau peu divergent', options: { type: 'spot', faisceau: 'peu-divergent' } },
    { id: 'projecteur-divergent', nom: 'Projecteur à faisceau divergent', options: { type: 'spot', faisceau: 'divergent' } },
    { id: 'luminaire-interrupteur', nom: 'Luminaire avec interrupteur unipolaire incorporé', options: { interrupteur: true } },
    { id: 'eclairage-securite', nom: "Appareil d'éclairage de sécurité sur circuit de sécurité", options: { secours: 'central' } },
    { id: 'bloc-autonome', nom: "Bloc autonome d'éclairage de sécurité", options: { secours: 'autonome' } },
    { id: 'point-lumineux-semi-etanche', nom: 'Point lumineux hermétique, 3 luminaires', options: { semiEtanche: true, nombre: 3 } },
    { id: 'led', nom: 'Éclairage LED', options: { type: 'led' } },
    { id: 'ruban-led', nom: 'Ruban LED', options: { type: 'ruban-led' } },
    { id: 'lampe-signalisation', nom: 'Lampe de signalisation', options: { type: 'signalisation' } },
    { id: 'point-lumineux-detecteur', nom: 'Point lumineux avec détecteur intégré', options: { detecteur: true } },
  ],
});

export const ballast = definir<object>({
  id: 'ballast',
  nom: 'Appareil auxiliaire pour lampe à décharge (ballast)',
  famille: 'eclairage',
  origine: 'rgie',
  elementTrik: 'Voorschakelapparaat',
  description: "Utilisé uniquement quand cet appareil n'est pas incorporé au luminaire.",
  optionsParDefaut: {},
  champs: [],
  dessiner: () => new Crayon().rect(0, -1.6, 7, 3.2).rect(1.2, -0.6, 4.6, 1.2).entree().sortie(7).dessin(),
  variantes: [{ id: 'ballast', nom: 'Appareil auxiliaire pour lampe à décharge', options: {} }],
});

export const eclairage = [pointLumineux, ballast];
