// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Tiroir « Comment le programme compte » de l'onglet Matériel (demande de l'auteur du 17/12/2026) :
// expliquer simplement aux gens comment le logiciel calcule chaque partie (câbles, apparent, appareils,
// coffret, alarme, sonnette, terre, marges), avec ses règles et ses exemples (abri de jardin, carport).
// À tenir à jour quand une règle du métré change (src/materiel/metre.ts et longueurs.ts).

import { Tiroir } from './OngletMateriel';
import { t } from '../langues';

// liste-a-traduire (affichée avec t())
const PARTIES: readonly (readonly [titre: string, texte: string, suite?: string])[] = [
  [
    'En général',
    'Le matériel est estimé d’après le schéma et le plan. Rien n’est ajouté qui n’est pas dessiné. Quand une quantité ne peut pas être calculée, sa case reste vide, à remplir. Toute quantité tapée à la main est gardée.',
  ],
  [
    'Câbles',
    'Une longueur tapée dans les propriétés du câble est toujours gardée. Sinon, le câble est mesuré sur le plan : il part du coffret (ou de la boîte d’où il repart), va de point en point dans l’ordre des numéros (A1, A2, A3…) sans traverser les murs intérieurs, monte au plafond et redescend à la hauteur de chaque point, et compte les étages traversés. Au choix dans Personnalisation : au plus proche d’abord, quel que soit le numéro, et par le sol au lieu du plafond (une lampe est toujours atteinte par le plafond). On ajoute 15 % de marge (réglable), puis on arrondit au-dessus par 5 m. Sans plan à l’échelle : d’après la surface ou les pièces, sinon la case reste vide.',
    'Une boîte de dérivation pas posée sur le plan, d’où partent plusieurs câbles, est comptée à la place du point posé le plus proche : la liste le dit.',
  ],
  [
    'Chemin des câbles',
    'Deux façons au choix dans Personnalisation. Au plus court (d’office) : en ligne droite, en passant par les portes et les passages. En longeant les murs : le câble suit les murs et passe aussi par les portes. Dans les deux cas, d’une prise ou d’un interrupteur au suivant dans la même pièce, le câble suit le mur. Tous les câbles sont mesurés de la même façon : circuits, alarme, incendie, réseau, sonnette, terre, tableau divisionnaire. Seul un câble enterré ou aérien va tout droit. D’un étage à l’autre, le câble monte ou descend tout droit, ou passe par l’escalier dessiné si c’est plus court. Pour un point dehors contre la façade (à 60 cm au plus), le câble perce le mur extérieur ; plus loin, il passe par la porte extérieure. Les trous faits dans les murs ne sont pas comptés. Si le plan n’a aucune pièce fermée par des murs, ou si aucune porte ne mène à une pièce, le câble est mesuré à angle droit et la liste le dit.',
  ],
  [
    'Tableau divisionnaire',
    'Son câble est mesuré du TGBT jusqu’au tableau divisionnaire posé sur le plan, et ses circuits partent de lui. Tant qu’un coffret n’est pas posé sur le plan, les câbles qui partent de lui restent vides : la liste dit lequel.',
  ],
  [
    'Pièces en apparent',
    'Toutes les pièces sont en encastré d’office. Pour une pièce en apparent : clic droit sur son nom sur le plan, puis « Apparente ». Dans cette pièce, le câble suit toujours les murs, quel que soit le choix du chemin. Dès qu’il y entre, il passe obligatoirement en tube PVC rigide, jamais en tube annelé : tube en barres de 2,50 m, manchons, embouts, une attache tous les 50 cm, et à chaque boîtier une entrée lisse M20 (fils VOB) ou un presse-étoupe M20 (câbles XVB, XGB) : une par câble qui arrive ou repart (la dernière prise d’un circuit n’en a donc qu’une), et une de plus pour la lampe d’un interrupteur ; quatre au plus par boîtier. Les symboles serrés en bloc sur le plan ne font qu’un boîtier, simple, double ou triple, horizontal ou vertical ; s’il n’a pas assez d’entrées (deux lampes derrière un double horizontal), des boîtiers simples séparés sont comptés. Pour changer ce nombre : clic droit sur la prise, l’interrupteur ou la boîte, « Entrées du boîtier apparent ». Pas de coude. Tout ce matériel reçoit 15 % de marge. Avant d’entrer dans la pièce, le câble est encastré : rien n’est compté pour lui en apparent, même s’il est réglé « sur paroi » dans le schéma. Si aucune pièce n’est marquée « Apparente », un câble réglé « sur paroi » est compté en apparent sur toute sa longueur.',
    'Chaque boîtier apparent a sa plaque, de la même taille que lui.',
  ],
  [
    'Exemple : abri de jardin, carport',
    'Le câble part du coffret dans la chape, sort dehors dans une gaine posée par le maçon (pas comptée) et arrive dans l’abri. Il est compté comme câble jusqu’à l’abri ; l’apparent ne commence qu’à l’abri, si l’abri est marqué « Apparente ». Un carport sans murs tout autour peut aussi être marqué : cliquez sur son nom, puis sur la petite règle à côté (ici, le clic droit ferait tourner le nom) ; ses bords sont pris autour des points posés dedans. Un câble laissé en attente dehors n’a aucun apparent.',
  ],
  [
    'Appareils, boîtiers et plaques',
    'Chaque prise, interrupteur, lampe ou appareil dessiné est compté une fois, sans marge. Pour chaque point encastré : un boîtier d’encastrement (normal d’office, réglable), une plaque de finition simple, double ou plus : des points qui se touchent sur le même mur du plan sont sous une même plaque (sinon, clic droit, « À part, pas avec ses voisins »). Cuisinière : boîte de jonction et son boîtier. Hotte : sortie de câble, son boîtier et sa plaque. Moteur alimenté en direct : boîtier, obturateur encastré et plaque ; derrière un interrupteur de volet : rien de plus.',
  ],
  [
    'Coffret',
    'Les appareils du coffret sont comptés d’après le schéma. Les rangées sont calculées d’après la largeur des appareils, plus 20 % de place libre (réglable). La goulotte du coffret, du sol au plafond, est comptée si vous la choisissez, normale ou profonde : à la question de cet onglet, ou au clic droit sur le coffret.',
  ],
  [
    'Alarme, incendie, réseau',
    'Chaque point posé sur le plan a son propre câble jusqu’à la centrale de son système la plus proche (en étoile) : câble alarme pour l’alarme, TGGF d’office pour l’incendie (ou câble alarme), UTP catégorie 5 d’office pour les prises RJ45 et les caméras, depuis la centrale RJ45. Sans centrale incendie, les détecteurs incendie vont à la centrale d’alarme. Les caméras vont à l’enregistreur s’il y en a un, lui-même relié à la centrale RJ45 par un UTP ; l’enregistreur se branche sur une prise à dessiner dans le schéma. Chaque centrale est alimentée depuis le coffret (3G1,5 d’office). Deux centrales : la liaison entre elles est demandée à la pose. Une centrale pas encore posée n’a pas de place connue : ses câbles sont estimés depuis le coffret, et la liste le dit.',
  ],
  [
    'Sonnette, parlophone, gâche',
    'La sonnette est alimentée en 3G1,5 depuis l’interrupteur le plus proche ; chaque bouton de sonnette a son UTP jusqu’à la sonnette. Le parlophone de dehors, le moniteur de dedans et la gâche électrique ont chacun leur UTP jusqu’au coffret, où se font les raccordements.',
  ],
  [
    'Terre',
    'Les piquets de terre sont reliés entre eux en 16 mm², puis vont au sectionneur de terre et au coffret, toujours en 16 mm². Un fil séparé de 6 mm² va du sectionneur à chaque liaison équipotentielle posée sur le plan.',
  ],
  [
    'Marges',
    'Câbles et matériel de l’apparent : 15 % ; coffret : 20 % de place libre. Aucune marge sur les appareils, boîtiers et plaques, comptés point par point.',
  ],
];

/** Tiroir fermé d'office, en tête de la liste du Matériel. */
export function CommentCompte() {
  return (
    <Tiroir cle="comment-compte" titre={t('Comment le programme compte')} className="metre-comment">
      {PARTIES.map(([titre, texte, suite]) => (
        <div key={titre} className="metre-comment-partie">
          <h3>{t(titre)}</h3>
          <p>{t(texte)}</p>
          {suite && <p>{t(suite)}</p>}
        </div>
      ))}
    </Tiroir>
  );
}
