// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Tableau 2.23 E : interrupteurs, boutons-poussoirs, minuterie, télérupteur, thermostat,
// détecteur de mouvement…
//
// Sur le schéma unifilaire, l'interrupteur est posé SUR le fil : le fil arrive à gauche
// du petit cercle et repart à droite.

import { Crayon } from '../crayon';
import { TAILLE_PETIT } from '../constantes';
import { boiteEnglobante, direction } from '../geometrie';
import type { Dessin, Origine } from '../types';
import {
  boitierRelais,
  dansTableau,
  definir,
  flechesLumiere,
  flechesVolets,
  levier,
  petitContact,
  POLES,
  RELAIS_H,
  RELAIS_L,
  triangleGradateur,
} from './commun';

// ----- Interrupteur -----

export interface OptionsInterrupteur {
  type: 'simple' | 'va-et-vient' | 'double-allumage' | 'permutateur' | 'double-va-et-vient';
  /** Nombre de pôles : 0 = non précisé (symbole général). */
  poles: number;
  lampeTemoin: boolean;
  lampeSignalisation: boolean;
  ouvertureRetardee: boolean;
  gradateur: boolean;
  tirette: boolean;
  /** Interrupteur pour volets (dessin propre). */
  volets: boolean;
  semiEtanche: boolean;
  dansTableau: boolean;
}

const R = 1; // rayon du cercle de l'interrupteur
const LEVIER = 3.4;

export function dessinerInterrupteur(o: OptionsInterrupteur): Dessin {
  const c = new Crayon();
  let cx = R;
  if (o.lampeSignalisation) {
    // Lampe de signalisation reliée à l'interrupteur (⊗—○).
    c.cercleCroix(R, 0, R).ligne(2 * R, 0, 2 * R + 1, 0);
    cx = 3 * R + 1;
  }
  if (o.lampeTemoin) c.cercleCroix(cx, 0, R);
  else c.cercle(cx, 0, R);

  // Nombre de crochets : au moins un, même pour l'interrupteur simple sans nombre de pôles (dessiné
  // comme l'unipolaire, rond + levier + petite barre : choix de l'utilisateur du 23/10/2026, le
  // symbole général sans barre ne lui plaisait pas). Le gradateur simple reste sans crochet.
  const crochets = Math.max(1, o.poles);
  const depart = (angle: number): [number, number] => [cx + R * Math.cos((angle * Math.PI) / 180), R * Math.sin((angle * Math.PI) / 180)];
  const lev = (angle: number, sens: 1 | -1, n = crochets) => levier(c, ...depart(angle), angle, LEVIER, n, sens);

  let bout: readonly [number, number] = [cx, -R];
  switch (o.type) {
    case 'simple':
      bout = lev(-60, 1, o.gradateur ? 0 : crochets);
      break;
    case 'va-et-vient':
      bout = lev(-60, 1);
      lev(120, 1);
      break;
    case 'double-allumage':
      bout = lev(-60, 1);
      lev(-120, -1);
      break;
    case 'permutateur':
      bout = lev(-60, 1);
      lev(-120, -1);
      lev(60, -1);
      lev(120, 1);
      break;
    case 'double-va-et-vient': {
      // Deux leviers parallèles de chaque côté, partant de deux points du cercle.
      const parallele = (depuis: number, angle: number) => levier(c, ...depart(depuis), angle, LEVIER, crochets, 1);
      bout = parallele(-35, -60);
      parallele(-85, -60);
      parallele(145, 120);
      parallele(95, 120);
      break;
    }
  }
  if (o.gradateur) {
    // Comme le RGIE (Livre 1, tableau 2.23 E, « Gradateur » ; sa demande du 2/12/2026) : triangle couché,
    // pointe à gauche, traversé par le levier aux trois cinquièmes de sa longueur ; le levier dépasse
    // un peu au-dessus du triangle. Mesures relevées sur le dessin du RGIE, en rayons du rond.
    const [ux, uy] = direction(-60);
    const vx = bout[0] - ux * (LEVIER - 2.1);
    const vy = bout[1] - uy * (LEVIER - 2.1);
    c.poly(
      [
        [vx - 1.07, vy],
        [vx + 1.43, vy - 0.65],
        [vx + 1.43, vy + 0.65],
      ],
      { ferme: true },
    );
  }
  // Tirette : flèche qui pend sous le bout du levier, détachée du crochet (RGIE Livre 1, 2.13 ; comme
  // Trikker ; elle partait avant du bout du crochet, corrigé le 30/10/2026).
  if (o.tirette) c.fleche(bout[0] + 0.1, bout[1] + 0.9, bout[0] + 0.1, bout[1] + 2.85, 0.6);
  // Indications rangées à droite du bout du levier, après les crochets, la flèche et le triangle.
  let x = bout[0] + (o.gradateur ? 1.9 : 1.3);
  if (o.ouvertureRetardee) {
    c.texte(x, bout[1] + 1.6, 't', { ancre: 'debut', base: 'bas', taille: TAILLE_PETIT * 1.2 });
    // Avec le « h » derrière : un peu plus d'écart (sur le plan, les deux lettres restent droites et
    // peuvent se retrouver l'une au-dessus de l'autre).
    x += o.semiEtanche ? 2 : 1.3;
  }
  // « h » hermétique : le RGIE ne le donne que pour le socle de prise (Livre 1, 2.13, tableau 2.23 F :
  // « h » gras en haut à droite, à côté du trait, sans le toucher). Sur un interrupteur, il est rangé
  // comme la seule lettre que le RGIE y met, le « t » de l'ouverture retardée (tableau 2.23 E) : à
  // droite du bout du levier, après les crochets, même taille (demande de l'utilisateur du 20/11/2026 :
  // en haut à gauche, il touchait le levier du bas du va-et-vient).
  if (o.semiEtanche) {
    c.texte(x, bout[1] + 1.6, 'h', { ancre: 'debut', base: 'bas', taille: TAILLE_PETIT * 1.2, gras: true });
    x += 1.4;
  }
  if (o.volets) flechesVolets(c, x + 0.2, bout[1] + 2.3);

  c.entree().sortie(cx + R);
  const d = c.dessin();
  return o.dansTableau ? dansTableau(d) : d;
}

function origineInterrupteur(o: OptionsInterrupteur): Origine {
  // Tirette : seul l'interrupteur unipolaire simple en a une dans le tableau 2.23 (le va-et-vient à
  // tirette, demandé le 29/10/2026, est expliqué dans la légende).
  return o.volets || o.type === 'double-va-et-vient' || (o.tirette && o.type !== 'simple') ? 'propre' : 'rgie';
}

export const interrupteur = definir<OptionsInterrupteur>({
  id: 'interrupteur',
  nom: 'Interrupteur',
  famille: 'commande',
  origine: 'rgie',
  origineSelon: origineInterrupteur,
  elementTrik: 'Schakelaar',
  optionsParDefaut: {
    type: 'simple',
    poles: 0,
    lampeTemoin: false,
    lampeSignalisation: false,
    ouvertureRetardee: false,
    gradateur: false,
    tirette: false,
    volets: false,
    semiEtanche: false,
    dansTableau: false,
  },
  champs: [
    {
      cle: 'type',
      nom: 'Type',
      type: 'choix',
      choix: [
        { valeur: 'simple', nom: 'Simple' },
        { valeur: 'va-et-vient', nom: 'Va-et-vient' },
        { valeur: 'double-allumage', nom: 'Double allumage' },
        { valeur: 'permutateur', nom: 'Permutateur' },
        { valeur: 'double-va-et-vient', nom: 'Double va-et-vient' },
      ],
    },
    // Le gradateur simple se dessine sans crochets de pôles (tableau 2.23 E).
    { cle: 'poles', nom: 'Nombre de pôles', type: 'choix', choix: POLES, visible: (o) => !(o.type === 'simple' && o.gradateur) },
    { cle: 'lampeTemoin', nom: 'Lampe témoin', type: 'oui-non' },
    { cle: 'lampeSignalisation', nom: 'Lampe de signalisation', type: 'oui-non' },
    { cle: 'ouvertureRetardee', nom: 'Ouverture retardée', type: 'oui-non' },
    { cle: 'gradateur', nom: 'Gradateur (variateur)', type: 'oui-non' },
    { cle: 'tirette', nom: 'À tirette', type: 'oui-non' },
    { cle: 'volets', nom: 'Pour volets', type: 'oui-non' },
    { cle: 'semiEtanche', nom: 'Hermétique', type: 'oui-non' },
    { cle: 'dansTableau', nom: 'Dans un tableau', type: 'oui-non' },
  ],
  dessiner: dessinerInterrupteur,
  variantes: [
    { id: 'interrupteur', nom: 'Interrupteur (symbole général)', options: {} },
    { id: 'interrupteur-unipolaire', nom: 'Interrupteur unipolaire', options: { poles: 1 } },
    { id: 'interrupteur-lampe-temoin', nom: 'Interrupteur à lampe témoin', options: { lampeTemoin: true } },
    {
      id: 'interrupteur-ouverture-retardee',
      nom: 'Interrupteur unipolaire à ouverture retardée',
      options: { poles: 1, ouvertureRetardee: true },
    },
    { id: 'interrupteur-bipolaire', nom: 'Interrupteur bipolaire', options: { poles: 2 } },
    { id: 'interrupteur-tripolaire', nom: 'Interrupteur tripolaire', options: { poles: 3 } },
    { id: 'interrupteur-double-allumage', nom: 'Commutateur unipolaire (double allumage)', options: { type: 'double-allumage' } },
    { id: 'interrupteur-va-et-vient', nom: 'Interrupteur unipolaire va-et-vient', options: { type: 'va-et-vient' } },
    { id: 'interrupteur-va-et-vient-bipolaire', nom: 'Interrupteur bipolaire va-et-vient', options: { type: 'va-et-vient', poles: 2 } },
    { id: 'interrupteur-permutateur', nom: 'Commutateur intermédiaire (permutateur)', options: { type: 'permutateur' } },
    { id: 'interrupteur-gradateur', nom: 'Gradateur (variateur)', options: { gradateur: true } },
    { id: 'interrupteur-tirette', nom: 'Interrupteur unipolaire à tirette', options: { poles: 1, tirette: true } },
    {
      id: 'interrupteur-lampe-signalisation',
      nom: 'Interrupteur unipolaire à lampe de signalisation',
      options: { poles: 1, lampeSignalisation: true },
    },
    { id: 'interrupteur-dans-tableau', nom: 'Interrupteur installé dans un tableau', options: { poles: 1, dansTableau: true } },
    { id: 'interrupteur-semi-etanche', nom: 'Interrupteur hermétique', options: { poles: 1, semiEtanche: true } },
    { id: 'interrupteur-double-va-et-vient', nom: 'Double va-et-vient', options: { type: 'double-va-et-vient' } },
    { id: 'interrupteur-volets', nom: 'Interrupteur pour volets', options: { type: 'double-allumage', volets: true } },
  ],
});

// ----- Bouton-poussoir -----

export interface OptionsBouton {
  lampeTemoin: boolean;
  /** Bouton à accès protégé (glace à briser). */
  accesProtege: boolean;
  /** Nombre de contacts (au-delà de 1, le nombre est écrit). */
  contacts: number;
  variateur: boolean;
  volets: boolean;
  semiEtanche: boolean;
  /** Symbole réduit. */
  reduit: boolean;
  /** Nom du bouton (ex. « Allume tout »), écrit sous le symbole. */
  nom: string;
}

export function dessinerBouton(o: OptionsBouton): Dessin {
  const c = new Crayon();
  const r = o.reduit ? 1.15 : 1.6;
  c.cercle(r, 0, r);
  if (o.lampeTemoin) c.cercleCroix(r, 0, r * 0.5);
  else c.cercle(r, 0, r * 0.42);
  if (o.accesProtege) {
    const x = 2 * r + 0.15;
    c.poly([
      [x - 0.2, -r - 0.9],
      [x - 0.2, -r - 0.15],
      [x + 0.55, -r - 0.15],
      [x + 0.55, r + 0.15],
      [x - 0.2, r + 0.15],
      [x - 0.2, r + 0.9],
    ]);
  }
  if (o.contacts > 1) {
    // À droite du bouton, après la glace à briser et le triangle du variateur.
    let x = 2 * r + (o.accesProtege ? 1 : 0.3);
    if (o.variateur) x = Math.max(x, r + 2.3);
    c.petitTexte(x, -r - 0.1, String(Math.round(o.contacts)), { ancre: 'debut', base: 'bas' });
  }
  if (o.variateur) triangleGradateur(c, r + 0.6, -r - 1.2, 0.7);
  if (o.volets) flechesVolets(c, 2 * r + (o.accesProtege ? 1.3 : 0.6), r + 1);
  if (o.semiEtanche) c.petitTexte(0, -r - 0.3, 'h', { gras: true, base: 'bas', ancre: 'fin' });
  // Nom du bouton : un seul BP qui commande plusieurs télérupteurs (« Allume tout ») ne doit pas
  // passer pour plusieurs boutons différents.
  if (o.nom?.trim()) {
    const b = boiteEnglobante(c.dessin());
    c.petitTexte(r, b.y + b.h + 0.4, o.nom.trim(), { ancre: 'milieu', base: 'haut', pivote: true });
  }
  return c
    .entree()
    .sortie(2 * r)
    .dessin();
}

export const boutonPoussoir = definir<OptionsBouton>({
  id: 'bouton-poussoir',
  nom: 'Bouton-poussoir',
  famille: 'commande',
  origine: 'rgie',
  origineSelon: (o) => (o.contacts > 1 || o.variateur || o.volets || o.reduit ? 'propre' : 'rgie'),
  elementTrik: 'Drukknop',
  optionsParDefaut: {
    lampeTemoin: false,
    accesProtege: false,
    contacts: 1,
    variateur: false,
    volets: false,
    semiEtanche: false,
    reduit: false,
    nom: '',
  },
  champs: [
    { cle: 'lampeTemoin', nom: 'Lampe témoin', type: 'oui-non' },
    { cle: 'accesProtege', nom: 'Accès protégé (glace à briser)', type: 'oui-non' },
    { cle: 'contacts', nom: 'Nombre de contacts', type: 'nombre', min: 1, max: 8 },
    { cle: 'variateur', nom: 'Variateur', type: 'oui-non' },
    { cle: 'volets', nom: 'Pour volets', type: 'oui-non' },
    { cle: 'semiEtanche', nom: 'Hermétique', type: 'oui-non' },
    { cle: 'reduit', nom: 'Symbole réduit', type: 'oui-non' },
    {
      cle: 'nom',
      nom: 'Nom du bouton (ex. Allume tout)',
      type: 'texte',
      suggestions: ['Allume tout', 'Éteint tout', 'Tout allumer', 'Tout éteindre'],
    },
  ],
  dessiner: dessinerBouton,
  variantes: [
    { id: 'bouton-poussoir', nom: 'Bouton-poussoir', options: {} },
    { id: 'bouton-poussoir-lampe-temoin', nom: 'Bouton-poussoir à lampe témoin', options: { lampeTemoin: true } },
    { id: 'bouton-poussoir-acces-protege', nom: 'Bouton-poussoir à accès protégé (glace à briser)', options: { accesProtege: true } },
    { id: 'bouton-poussoir-semi-etanche', nom: 'Bouton-poussoir hermétique', options: { semiEtanche: true } },
    { id: 'bouton-poussoir-4-contacts', nom: 'Bouton-poussoir à 4 contacts', options: { contacts: 4 } },
    { id: 'bouton-poussoir-variateur', nom: 'Bouton-poussoir variateur', options: { variateur: true } },
    { id: 'bouton-poussoir-volets', nom: 'Bouton-poussoir pour volets', options: { volets: true, contacts: 2 } },
    { id: 'bouton-poussoir-reduit', nom: 'Bouton-poussoir (symbole réduit)', options: { reduit: true } },
  ],
});

// ----- Relais, minuterie, télérupteur, thermostat… -----

export type TypeRelais =
  'indetermine' | 'minuterie' | 'horaire' | 'telerupteur' | 'thermostat' | 'relais' | 'contacteur' | 'variateur' | 'crepusculaire';

/**
 * Partie dessinée : le boîtier entier, ou, quand la commande et la puissance sont sur deux
 * circuits, la bobine seule (côté commande : rectangle simple, CEI 60617) ou le contact seul
 * (côté puissance, dans la colonne du tableau). Bobine et contact portent le même repère (K1…).
 */
export type PartieRelais = 'complet' | 'bobine' | 'contact';

function dessinerBobine(repere: string): Dessin {
  const c = new Crayon();
  // Rectangle simple : symbole général de bobine (CEI 60617, S00305), le même pour tous les
  // relais et contacteurs (le trait en biais du PDF SHEP n'est pas dans la norme).
  c.ligne(0, 0, 1, 0).rect(1, -1.2, 4.4, 2.4);
  if (repere.trim()) c.petitTexte(3.2, -1.6, repere.trim(), { ancre: 'milieu', base: 'bas', pivote: true });
  return c.entree().sortie(5.4).dessin();
}

function dessinerContact(type: TypeRelais, repere: string): Dessin {
  // Mêmes proportions que la lame du disjoncteur (protections.ts).
  const c = new Crayon();
  c.ligne(0, 0, 3.5, 0);
  c.segment(3.5, 0, -35, 4.6);
  c.ligne(8.1, 0, 11.6, 0);
  // Contacteur : demi-cercle au contact fixe (CEI 60617), comme le KM1 d'un schéma de tableau.
  if (type === 'contacteur') c.arc(8.1, -0.45, 0.45, 180, 360);
  if (repere.trim()) c.petitTexte(5.8, 1.3, repere.trim(), { ancre: 'milieu', base: 'haut', pivote: true });
  return c.entree().sortie(11.6).dessin();
}

export function dessinerRelais(type: TypeRelais, repere = '', partie: PartieRelais = 'complet'): Dessin {
  if (partie === 'bobine') return dessinerBobine(repere);
  if (partie === 'contact') return dessinerContact(type, repere);
  const c = new Crayon();
  boitierRelais(c);
  const m = RELAIS_L / 2;
  switch (type) {
    case 'minuterie':
      c.texte(m, 0, 't', { gras: true, taille: 2.4 });
      break;
    case 'horaire':
      c.horloge(2.6, 0, 1.05, true);
      petitContact(c, 6.1, 0.45, 3.2);
      break;
    case 'telerupteur':
      c.poly([
        [2.1, 0.45],
        [3.4, 0.45],
        [3.4, -0.5],
      ]);
      c.poly([
        [5.6, -0.5],
        [5.6, 0.45],
        [6.9, 0.45],
      ]);
      break;
    case 'thermostat':
      c.cercle(m, 0, 1.1).ligne(m - 1.1, 0, m + 1.1, 0);
      break;
    case 'relais':
    case 'contacteur':
      // Comme le « Relais » de Trikker (où l'on range aussi les contacteurs) : un trait en
      // oblique d'un coin à l'autre du boîtier.
      c.ligne(0, -RELAIS_H / 2, RELAIS_L, RELAIS_H / 2);
      break;
    case 'variateur':
      triangleGradateur(c, m - 1.1, 0, 1.1);
      break;
    case 'crepusculaire':
      flechesLumiere(c, 1.5, -1.2, 1.2);
      petitContact(c, 6.1, 0.45, 3.2);
      break;
    case 'indetermine':
      break;
  }
  // Repère (K1, K2…) au-dessus du boîtier : la bobine et le contact d'un même télérupteur
  // portent le même repère, même sur deux circuits différents (commande « tout allumer »).
  if (repere.trim()) c.petitTexte(m, -RELAIS_H / 2 - 0.4, repere.trim(), { ancre: 'milieu', base: 'bas', pivote: true });
  return c.dessin();
}

const RELAIS_RGIE: readonly TypeRelais[] = ['minuterie', 'horaire', 'telerupteur', 'thermostat'];

export const relais = definir<{ type: TypeRelais; repere: string; partie: PartieRelais }>({
  id: 'relais',
  nom: 'Relais, minuterie, télérupteur, thermostat',
  famille: 'commande',
  origine: 'rgie',
  // Bobine et contact seuls : formes de la norme CEI 60617, absentes du tableau 2.23 (dans la légende).
  origineSelon: (o) => (o.partie && o.partie !== 'complet' ? 'iec' : RELAIS_RGIE.includes(o.type) ? 'rgie' : 'propre'),
  elementTrik: 'Relais',
  description: `Boîtier de ${RELAIS_L} × ${RELAIS_H} mm. L'interrupteur crépusculaire de Trikker est rangé ici.`,
  optionsParDefaut: { type: 'relais', repere: '', partie: 'complet' },
  champs: [
    {
      cle: 'type',
      nom: 'Type',
      type: 'choix',
      choix: [
        { valeur: 'indetermine', nom: 'Non précisé' },
        { valeur: 'minuterie', nom: 'Minuterie' },
        { valeur: 'horaire', nom: 'Interrupteur horaire' },
        { valeur: 'telerupteur', nom: 'Télérupteur' },
        { valeur: 'thermostat', nom: 'Thermostat' },
        { valeur: 'relais', nom: 'Relais' },
        { valeur: 'contacteur', nom: 'Contacteur' },
        { valeur: 'variateur', nom: 'Variateur' },
        { valeur: 'crepusculaire', nom: 'Interrupteur crépusculaire' },
      ],
    },
    {
      cle: 'partie',
      nom: 'Partie dessinée',
      type: 'choix',
      choix: [
        { valeur: 'complet', nom: 'Appareil entier' },
        { valeur: 'bobine', nom: 'Bobine seule (circuit de commande)' },
        { valeur: 'contact', nom: 'Contact seul (circuit de puissance)' },
      ],
    },
    {
      cle: 'repere',
      nom: 'Repère (même repère pour la bobine et le contact, ex. K1)',
      type: 'texte',
      suggestions: ['K1', 'K2', 'K3', 'K4', 'K5', 'K6', 'K1, K2, K3, K4', 'K1 à K4'],
    },
  ],
  dessiner: (o) => dessinerRelais(o.type, o.repere, o.partie),
  variantes: [
    { id: 'minuterie', nom: 'Minuterie', options: { type: 'minuterie' } },
    { id: 'interrupteur-horaire', nom: 'Interrupteur horaire', options: { type: 'horaire' } },
    { id: 'telerupteur', nom: 'Télérupteur', options: { type: 'telerupteur' } },
    { id: 'thermostat', nom: 'Thermostat', options: { type: 'thermostat' } },
    { id: 'relais', nom: 'Relais', options: { type: 'relais' } },
    { id: 'contacteur', nom: 'Contacteur', options: { type: 'contacteur' } },
    { id: 'relais-variateur', nom: 'Variateur (dans le tableau)', options: { type: 'variateur' } },
    { id: 'interrupteur-crepusculaire', nom: 'Interrupteur crépusculaire', options: { type: 'crepusculaire' } },
    { id: 'relais-indetermine', nom: 'Relais (type non précisé)', options: { type: 'indetermine' } },
  ],
});

// ----- Détecteur de mouvement -----

export interface OptionsDetecteurMouvement {
  /** Zone couverte (lue dans les anciens fichiers et les .trik) : toujours dessinée en symbole général. */
  zone?: 'general' | 'peu-divergent' | 'divergent' | 'autour';
  /** Technologie écrite en bas : IR, radar, ultrasons ou combinaison (« * » si non précisée). */
  technologie: string;
}

export function dessinerDetecteurMouvement(o: OptionsDetecteurMouvement): Dessin {
  const c = new Crayon();
  const l = 5;
  // Partie haute : zone couverte ; compartiment du bas : technologie.
  c.rect(0, -2.6, l, 7.4).ligne(0, 2.6, l, 2.6);
  const cx = l / 2;
  const cy = 0;
  // Toujours le symbole général du RGIE (tableau 2.23 E) : la zone couverte n'a pas de dessin officiel.
  c.ondes(cx + 0.2, cy, 2.2);
  c.texte(cx, 3.7, o.technologie || '*', { taille: o.technologie.length > 3 ? 1.3 : 1.6 });
  return c.entree().sortie(l).dessin();
}

export const detecteurMouvement = definir<OptionsDetecteurMouvement>({
  id: 'detecteur-mouvement',
  nom: 'Détecteur de mouvement',
  famille: 'commande',
  origine: 'rgie',
  elementTrik: 'Bewegingsdetector',
  description: 'Mention de la technologie en bas : IR (infrarouge), R (radar), US (ultrasons) ou combinaison.',
  optionsParDefaut: { technologie: '' },
  champs: [{ cle: 'technologie', nom: 'Technologie', type: 'texte', suggestions: ['IR', 'R', 'US', 'IR+R', 'IR+US', 'actif'] }],
  dessiner: dessinerDetecteurMouvement,
  variantes: [
    { id: 'detecteur-mouvement', nom: 'Détecteur de mouvement (symbole général)', options: {} },
    { id: 'detecteur-mouvement-ir', nom: 'Détecteur de mouvement infrarouge', options: { technologie: 'IR' } },
    { id: 'detecteur-mouvement-ir-radar', nom: 'Détecteur infrarouge et radar', options: { technologie: 'IR+R' } },
    { id: 'detecteur-mouvement-actif', nom: 'Détecteur de mouvement actif', options: { technologie: 'actif' } },
  ],
});

export const commande = [interrupteur, boutonPoussoir, relais, detecteurMouvement];
