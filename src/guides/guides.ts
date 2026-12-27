// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Guides de l'onglet Extra (demande de l'utilisateur du 30/10/2026, comme le mode d'emploi de
// Trikker, mais court) : schéma unifilaire, plan de position, étiquettes du coffret, domotique.
// Nos propres textes. Chaque guide s'appuie sur un exemple fourni avec le programme (fabriqué par
// les scripts outils/exemple-maison.mjs, exemple-domotique-complete.mjs « cablage » et
// exemple-domotique-plan.mjs), qu'on ouvre d'un clic.

import type { Onglet } from '../editeur/etat';
import { langueCourante } from '../langues';
import domotiquePlan from './exemples/domotique-plan.unipos?raw';
import domotiqueUneCarte from './exemples/domotique-une-carte.unipos?raw';
import maisonClassique from './exemples/maison-classique.unipos?raw';
import maisonDupont from './exemples/maison-dupont.unipos?raw';
import maisonDupont2 from './exemples/maison-dupont-2.unipos?raw';
import immeubleLambert from './exemples/immeuble-lambert.unipos?raw';

export interface ExempleGuide {
  nom: string;
  description: string;
  texte: string;
  /** Onglet montré à l'ouverture. */
  onglet: Onglet;
}

/** Une étape : du texte, ou une phrase avec sa capture d'écran (fichier de public/guide, fabriqué par npm run images-guide). */
export type EtapeGuide = string | { texte: string; image: string };

export interface Guide {
  id: string;
  titre: string;
  intro: string;
  parties: { titre: string; etapes: EtapeGuide[] }[];
  exemples: ExempleGuide[];
}

// liste-a-traduire (affichée avec t())
const MAISON = 'Exemple maison classique';

export const GUIDES: readonly Guide[] = [
  {
    id: 'dupont',
    titre: 'Maison Dupont, premier exemple',
    intro:
      'Premier exemple complet : la maison de la famille Dupont (client inventé), en monophasé, avec cuisine équipée, extérieur, car-port avec borne de recharge, panneaux photovoltaïques, et l’éclairage du rez en domotique. Le travail est montré dans l’ordre d’un électricien : d’abord le Document, puis tout le schéma unifilaire, puis le plan de position. « Ouvrir cet exemple » (en bas) montre le dossier entier : votre dossier en cours est mis de côté et revient quand vous fermez l’exemple.',
    parties: [
      {
        titre: 'Le Document : les coordonnées',
        etapes: [
          {
            texte:
              'Commencez par l’onglet « Document ». Remplissez l’installation (cochez « Même adresse que le client » si c’est la même), le code EAN du compteur, le client et l’installateur. Tout cela s’imprime dans le cartouche de chaque page.',
            image: 'dupont-document.png',
          },
          {
            texte:
              'Juste en dessous : la tension (ici 230 V + N, monophasé), le schéma de mise à la terre (TT) et le type de prise de terre. Choisissez dans la liste ou tapez la valeur.',
            image: 'dupont-reseau.png',
          },
        ],
      },
      {
        titre: 'Le schéma : le départ et les différentiels 30 mA',
        etapes: [
          {
            texte:
              'Onglet « Schéma unifilaire ». Un nouveau dossier commence avec l’arrivée du réseau, le compteur, le coffret (la barre noire épaisse), la terre et le différentiel général de 300 mA (D1). Cliquez sur une valeur écrite (ex. « 40A ») pour la changer.',
            image: 'dupont-depart.png',
          },
          {
            texte: 'Dans la bibliothèque à gauche, ouvrez « Disjoncteurs et différentiels » et choisissez le différentiel de 30 mA.',
            image: 'dupont-choisir-30ma.png',
          },
          {
            texte:
              'Les points orange montrent où il peut aller. Cliquez sur le point de la barre du 300 mA : le 30 mA s’ajoute et reçoit son numéro (D2). Ajoutez de la même façon autant de 30 mA qu’il en faut pour vos circuits.',
            image: 'dupont-poser-30ma.png',
          },
          {
            texte:
              'Ouvrez le dossier « Circuits tout faits » et choisissez « Circuit de prises (20 A) » (un disjoncteur avec son câble) et cliquez sur le point du 30 mA : le circuit s’ajoute et reçoit sa lettre. Recommencez pour chaque circuit, puis ajoutez les prises, les interrupteurs et les lampes au bout du câble.',
            image: 'dupont-poser-circuit.png',
          },
          {
            texte:
              'Cliquez sur un disjoncteur : ses propriétés s’ouvrent à droite. Donnez-lui un « Nom du circuit » (Salle de bain, Lave-linge…) : il s’écrit au-dessus du circuit et aide à s’y retrouver.',
            image: 'dupont-nom-circuit.png',
          },
          {
            texte:
              'Le résultat : le premier 30 mA (D2) avec la salle de bain, les machines, le four, le frigo et le congélateur, les prises du plan de travail et de l’extérieur. Un appareil branché sur sa propre prise : posez la prise, puis l’appareil derrière elle (le petit fil ondulé).',
            image: 'dupont-30ma.png',
          },
        ],
      },
      {
        titre: 'Le schéma : les autres circuits',
        etapes: [
          {
            texte:
              'Le deuxième 30 mA (D3) porte la domotique, l’éclairage de l’étage et les autres prises. Les prises d’un circuit se posent l’une à côté de l’autre au bout du câble : chacune reçoit son numéro (1, 2, 3…).',
            image: 'dupont-circuits.png',
          },
          {
            texte:
              'L’éclairage de l’étage est fait avec des interrupteurs ordinaires. Pour la lampe du palier commandée de deux endroits, prenez « 2D avec une lampe » dans « Interrupteurs et boutons-poussoirs » › « Raccourcis (avec une lampe) ».',
            image: 'dupont-eclairage-etage.png',
          },
        ],
      },
      {
        titre: 'La domotique (les boutons sur le bus)',
        etapes: [
          {
            texte:
              'L’éclairage du rez est en domotique. Dans « Domotique », ouvrez le dossier « Circuits tout faits » et posez le circuit de la carte (son alimentation), puis le circuit du bus des boutons-poussoirs : l’alimentation du bus et un petit câble (ici TGGF) qui passe par tous les boutons. Enfin le circuit des sorties (image suivante), avec le module domotique : sur chaque ligne, le relais et les lampes.',
            image: 'dupont-domotique.png',
          },
          {
            texte:
              'Chaque bouton reçoit l’adresse de la sortie qu’il commande (X1, X2…) : elle s’écrit à côté de lui, avec le repère de la lampe. Deux boutons avec la même adresse commandent la même lampe de deux endroits. Le détecteur du car-port se met sur le bus comme un bouton. Sur le plan, les boutons portent le repère de leur lampe : pas besoin de les nommer.',
            image: 'dupont-domotique-sorties.png',
          },
        ],
      },
      {
        titre: 'Borne de recharge, photovoltaïque et taque de cuisson',
        etapes: [
          {
            texte:
              'La borne de recharge arrive toute faite, avec son propre différentiel 30 mA : « Appareils » › « Circuits tout faits ». Les panneaux photovoltaïques (« Sources et photovoltaïque » › « Installations toutes faites ») vont derrière un autre 30 mA. Tout est derrière un 30 mA, sauf la taque de cuisson : on peut la laisser sur le 300 mA (ici raccordée par une boîte).',
            image: 'dupont-borne-pv.png',
          },
          {
            texte: '« Tout voir » (en haut à droite) montre toute l’installation. La molette de la souris agrandit autour du pointeur.',
            image: 'dupont-schema.png',
          },
        ],
      },
      {
        titre: 'Le plan de position',
        etapes: [
          {
            texte:
              'Onglet « Plan de position ». Le cadre en pointillé est la feuille A4 à l’échelle 1:50 : dessinez dedans, et rien ne dépassera à l’impression. Ouvrez « Construction » et choisissez « Mur ».',
            image: 'dupont-mur.png',
          },
          {
            texte:
              'Un clic à chaque coin, un clic droit pour arrêter. Ajoutez de la même façon les cloisons, les portes et les fenêtres. Puis les noms des pièces : « Textes et noms des pièces », choisissez le nom, et un clic dans la pièce.',
            image: 'dupont-pieces.png',
          },
          {
            texte:
              'Posez les symboles : dans la colonne de gauche, une lettre par circuit du schéma. Cliquez sur la lettre du circuit (ici M, les prises du séjour)…',
            image: 'dupont-lettre.png',
          },
          {
            texte:
              '… puis sur le plan, à l’endroit voulu : le symbole se pose avec son repère (M1…), et le suivant du circuit est proposé tout de suite. Les prises et les interrupteurs se collent au mur le plus proche. Quand tout le circuit est posé, sa lettre devient grise.',
            image: 'dupont-poser.png',
          },
          {
            texte:
              'Le rez-de-chaussée fini : chaque pièce nommée, l’extérieur (terrasse, car-port avec la borne) à côté de la maison, et tout reste dans la feuille A4.',
            image: 'dupont-plan-rez.png',
          },
          {
            texte: 'Une page par étage : le « + » sous le plan ajoute une page, renommez-la « Étage ». Les onglets changent de page.',
            image: 'dupont-plan-etage.png',
          },
        ],
      },
      {
        titre: 'Imprimer',
        etapes: [
          {
            texte:
              'Onglet « Imprimer » : « Dossier complet » coche tout ce qu’il faut (schéma, liste des circuits, légende, plan de chaque étage…). Puis « Créer le PDF ».',
            image: 'dupont-imprimer.png',
          },
        ],
      },
    ],
    exemples: [
      {
        nom: 'Maison Dupont, premier exemple',
        description: 'Maison complète en monophasé : rez et étage, cuisine équipée, domotique, borne de recharge et photovoltaïque.',
        texte: maisonDupont,
        onglet: 'schema',
      },
    ],
  },
  {
    id: 'dupont2',
    titre: 'Maison Dupont, deuxième exemple',
    intro:
      'Deuxième exemple complet : une autre maison de la famille Dupont (client inventé), en tétra (3 × 400 V + N). Cette fois, on commence par le plan de position : on pose toutes les prises, tous les interrupteurs et toutes les lampes, puis on les regroupe en circuits, et le schéma unifilaire se dessine tout seul. On le finit ensuite : domotique, taque de cuisson, borne de recharge et panneaux photovoltaïques. « Ouvrir cet exemple » (en bas) montre le dossier entier : votre dossier en cours est mis de côté et revient quand vous fermez l’exemple.',
    parties: [
      {
        titre: 'Le Document : le réseau en tétra',
        etapes: [
          {
            texte:
              'Remplissez le Document comme dans le premier exemple. Dans « Tension et nature du courant », choisissez « 3 × 400 V + N ~ 50 Hz » : c’est le tétra.',
            image: 'dupont2-reseau.png',
          },
        ],
      },
      {
        titre: 'Le départ du schéma en tétra',
        etapes: [
          {
            texte:
              'Onglet « Schéma unifilaire ». Cliquez sur le différentiel de 300 mA : ses propriétés s’ouvrent à droite. Dans « Nombre de pôles », choisissez 4.',
            image: 'dupont2-poles.png',
          },
          {
            texte:
              'Cliquez sur le câble entre le compteur et le coffret : « Nombre de conducteurs » est déjà à 4. C’est ce qu’il faut en tétra, il n’y a rien à changer.',
            image: 'dupont2-cable.png',
          },
          {
            texte:
              'Dans « Disjoncteurs et différentiels », cliquez sur « Tous les différentiels » : tous les modèles s’ouvrent. Choisissez celui à 4 pôles, puis cliquez sur le point orange du 300 mA.',
            image: 'dupont2-choisir-30ma.png',
          },
          {
            texte:
              'Le premier 30 mA (D2) est en place. Chaque fois que vous ferez un nouveau circuit depuis le plan, vous choisirez sous quel différentiel il va ; un deuxième 30 mA pourra être ajouté à ce moment-là, sans revenir au schéma.',
            image: 'dupont2-30ma.png',
          },
        ],
      },
      {
        titre: 'Le plan : tout poser « à raccorder »',
        etapes: [
          'Onglet « Plan de position ». Dessinez les murs, les portes, les fenêtres et les noms des pièces, comme dans le premier exemple. Le « + » sous le plan ajoute la page de l’étage.',
          {
            texte:
              'Ouvrez « À raccorder » dans la colonne de gauche : les symboles sont rangés dans des tiroirs (prises, interrupteurs, éclairage, appareils…) ; un clic sur le titre d’un tiroir l’ouvre. Choisissez un symbole, puis cliquez sur le plan : il se pose avec un « ? », car il n’est pas encore dans un circuit.',
            image: 'dupont2-raccorder.png',
          },
          {
            texte:
              'Posez ainsi tout le rez : les interrupteurs, les lampes, les prises, et chaque appareil devant sa prise. Pour l’instant, tout porte un « ? ».',
            image: 'dupont2-a-raccorder.png',
          },
        ],
      },
      {
        titre: 'Grouper les symboles en circuits',
        etapes: [
          'Le principe est toujours le même, pour une lampe, une prise ou un appareil : (1) on choisit les symboles qui vont ensemble, (2) à droite, dans « Attribuer à », on choisit « Nouveau circuit » ou un circuit qui existe déjà ; pour un nouveau circuit, « Sous le différentiel » dit derrière quel différentiel il ira, (3) on clique sur « Attribuer à un circuit ». Le « ? » est remplacé par le repère (A1, B2…) et le schéma se dessine tout seul. Faites un groupe à la fois.',
          {
            texte:
              'Cliquez sur « Plusieurs » dans la barre du haut : maintenant, chaque clic sur un symbole l’ajoute à la sélection (un deuxième clic sur le même l’en retire). Pour un seul symbole, « Plusieurs » n’est pas nécessaire : un simple clic suffit.',
            image: 'dupont2-plusieurs.png',
          },
          {
            texte:
              'Premier groupe, le 3D du hall : cliquez sur les deux va-et-vient, le permutateur et les deux lampes. À droite, « Attribuer à » montre « Nouveau circuit » : laissez-le et cliquez sur « Attribuer à un circuit (5) ». Le chiffre entre parenthèses dit combien de symboles sont choisis : vérifiez-le avant de cliquer.',
            image: 'dupont2-attribuer.png',
          },
          {
            texte:
              'Les cinq symboles portent maintenant le même repère, A1 : le 3D et ses lampes ne font qu’un seul point. Dans le schéma, le circuit A est né avec un disjoncteur de 16 A et un câble 3G1,5 (car il y a de l’éclairage). Les autres symboles attendent encore avec leur « ? ».',
            image: 'dupont2-3d.png',
          },
          {
            texte:
              'Deuxième groupe, le 2D du séjour, à mettre dans le même circuit que le hall : cliquez sur ses deux va-et-vient et ses deux lampes. Cette fois, dans « Attribuer à », choisissez « Circuit A » au lieu de « Nouveau circuit », puis cliquez sur « Attribuer à un circuit ».',
            image: 'dupont2-joindre.png',
          },
          {
            texte:
              'Le séjour devient la ligne 2 du circuit A : tous ses symboles portent A2. Faites de même pour chaque pièce (une lampe avec son ou ses interrupteurs, « Circuit A ») : A3, A4, A5… Les prises, elles, ont encore leur « ? ».',
            image: 'dupont2-a2.png',
          },
          {
            texte:
              'Les prises du séjour : cliquez sur chaque prise de la pièce. Dans « Attribuer à », laissez « Nouveau circuit » (une prise ne va pas dans le circuit de l’éclairage), puis cliquez sur « Attribuer à un circuit ».',
            image: 'dupont2-prises-choisir.png',
          },
          {
            texte:
              'Juste en dessous, « Sous le différentiel » montre chaque différentiel avec ses circuits : ici « D2 (30 mA) : A, 1 circuit ». Le programme propose toujours le dernier 30 mA ; vous pouvez en choisir un autre dans la liste (D1, le 300 mA, par exemple).',
            image: 'dupont2-sous.png',
          },
          {
            texte:
              'Le circuit B est né, avec un disjoncteur de 20 A et un câble 3G2,5 (pas d’éclairage). Les prises sont en parallèle et chacune a son numéro : B1, B2, B3, B4. Ici, une prise a été oubliée en haut : elle a encore son « ? ».',
            image: 'dupont2-prises.png',
          },
          {
            texte:
              'Ajouter une prise à un circuit qui existe déjà : cliquez de nouveau sur « Plusieurs » pour l’éteindre, puis un simple clic sur la prise oubliée. À droite, choisissez « Circuit B » et cliquez sur « Attribuer à un circuit ». Elle devient B5. C’est la même chose pour une prise ajoutée plus tard.',
            image: 'dupont2-prise-oubliee.png',
          },
          {
            texte:
              'Un appareil (lave-vaisselle, four, frigo, lave-linge…) : avec « Plusieurs », cliquez sur sa prise puis sur l’appareil, et cliquez sur « Assembler la prise et l’appareil ». Ils ne font plus qu’un seul point, avec le petit fil ondulé sur le schéma.',
            image: 'dupont2-assembler.png',
          },
          {
            texte:
              'Ensuite, cliquez sur ce point seul, laissez « Nouveau circuit » et cliquez sur « Attribuer à un circuit » : le lave-vaisselle a son propre circuit, C1. Deux appareils peuvent aussi être choisis ensemble pour un même circuit (ici le frigo et le micro-ondes).',
            image: 'dupont2-appareil.png',
          },
          {
            texte:
              'Allez voir l’onglet « Schéma unifilaire » : chaque groupe y est déjà dessiné, derrière le 30 mA. Circuit A : la ligne 1 (le 3D) et la ligne 2 (le 2D) ; circuit B : les cinq prises ; circuit C : la prise et le lave-vaisselle.',
            image: 'dupont2-schema-debut.png',
          },
          {
            texte:
              'Cliquez sur le disjoncteur d’un circuit pour lui donner un « Nom du circuit » (ici « Prises séjour ») et, au besoin, changer son calibre ou son câble en cliquant sur les valeurs.',
            image: 'dupont2-nommer.png',
          },
          'Une erreur ? Le bouton « Annuler » en haut à droite défait le dernier geste. Un symbole mis dans le mauvais circuit : cliquez dessus, choisissez le bon circuit à droite et cliquez sur « Changer de circuit ».',
        ],
      },
      {
        titre: 'Le schéma qui s’est dessiné',
        etapes: [
          {
            texte:
              'Dans le schéma, le circuit A est déjà là : le 3D du hall sur la ligne 1, le 2D du séjour sur la ligne 2, puis une ligne par pièce. Cliquez sur chaque disjoncteur pour lui donner un « Nom du circuit ».',
            image: 'dupont2-eclairage.png',
          },
          {
            texte:
              'Continuez pièce par pièce. Le RGIE permet au maximum huit circuits derrière un 30 mA (Livre 1, 4.2.4.3) : le premier 30 mA (D2) a maintenant ses huit circuits, de A à H.',
            image: 'dupont2-d2.png',
          },
          {
            texte:
              'Revenez au plan. Pour le sèche-linge (déjà assemblé avec sa prise), cliquez sur son point, laissez « Nouveau circuit » et, dans « Sous le différentiel », choisissez « Nouveau différentiel 30 mA ». En cliquant sur « Attribuer à un circuit », le programme ajoute un 30 mA pareil au précédent (ici 4 pôles), juste après lui, et y met le circuit I.',
            image: 'dupont2-nouveau-30.png',
          },
          {
            texte:
              'Le circuit suivant (les prises extérieures) propose maintenant tout seul ce nouveau 30 mA : « D3 (30 mA) : I, 1 circuit ». Pour remettre un circuit sur D2, il suffirait de choisir D2 dans la liste.',
            image: 'dupont2-sous-d3.png',
          },
          {
            texte:
              'Dans le schéma, le deuxième 30 mA (D3) est dessiné à côté du premier, avec le sèche-linge (I) et les prises extérieures (J).',
            image: 'dupont2-schema-d3.png',
          },
          {
            texte:
              'À l’étage, posez et groupez les prises de la même façon. Le deuxième 30 mA porte le sèche-linge, les prises extérieures, les prises de l’étage et la domotique.',
            image: 'dupont2-d3.png',
          },
        ],
      },
      {
        titre: 'La domotique (les boutons sur les sorties)',
        etapes: [
          'L’éclairage de l’étage est en domotique, dessiné dans le schéma. Ici, tout tient sur un seul module : un seul disjoncteur, son câble, le module domotique, et sur chaque sortie du module le bouton-poussoir, le relais et la lampe. Dans « Domotique », ouvrez le dossier « Circuits tout faits » et choisissez « Circuit des sorties domotiques (16 A) » et cliquez sur le point orange du deuxième 30 mA.',
          {
            texte:
              'Ce circuit arrive avec une lampe X1, prévue pour les boutons sur le bus (premier exemple). Ici, cliquez dessus et effacez-la (touche Suppr).',
            image: 'dupont2-effacer-x1.png',
          },
          {
            texte:
              'Cliquez sur le module : il n’y en a qu’un pour toute la maison, alors videz la case « Ce qu’il commande (écrit au-dessus) », qui proposait « Sorties 1 à 12 ».',
            image: 'dupont2-module.png',
          },
          {
            texte:
              'Puis, dans le dossier « Lignes toutes faites », posez sur le module une ligne par sortie : « Ligne : 2 boutons-poussoirs → relais → point lumineux » pour une lampe commandée de deux endroits, « Ligne : bouton-poussoir → relais → point lumineux » pour les autres.',
            image: 'dupont2-ligne.png',
          },
          {
            texte: 'Chaque ligne du module : les boutons-poussoirs, le relais (KA1, KA2…), puis la lampe.',
            image: 'dupont2-lignes.png',
          },
          {
            texte:
              'Le module de cette maison : palier et chambre 1 commandés de deux endroits, salle de bain, chambres 2 et 3 d’un seul. Sur le plan, ces symboles se posent par la lettre du circuit, comme dans le premier exemple.',
            image: 'dupont2-domotique.png',
          },
        ],
      },
      {
        titre: 'Taque de cuisson, borne de recharge et photovoltaïque',
        etapes: [
          {
            texte:
              'Tout est derrière un 30 mA, sauf la taque de cuisson qu’on peut laisser sur le 300 mA : « Appareils » › « Circuits tout faits » › « Circuit cuisinière », sur le point du 300 mA, puis mis en tétra en cliquant sur ses valeurs (ici 4 pôles, 20 A, 5G2,5). La borne triphasée (« Appareils » › « Circuits tout faits ») arrive avec son propre 30 mA. Les panneaux (« Sources et photovoltaïque », installation triphasée) vont derrière un autre 30 mA tétrapolaire.',
            image: 'dupont2-fin.png',
          },
          {
            texte: 'Le schéma complet.',
            image: 'dupont2-schema.png',
          },
        ],
      },
      {
        titre: 'Le plan fini',
        etapes: [
          {
            texte:
              'Le rez : chaque symbole porte son repère. Le coffret, le compteur, la terre, la taque et la borne viennent du schéma : posez-les par la colonne de gauche, comme dans le premier exemple.',
            image: 'dupont2-plan-rez.png',
          },
          {
            texte: 'L’étage, avec la domotique : chaque bouton-poussoir porte le repère de sa ligne.',
            image: 'dupont2-plan-etage.png',
          },
          'Pour imprimer : onglet « Imprimer », « Dossier complet », puis « Créer le PDF ».',
        ],
      },
    ],
    exemples: [
      {
        nom: 'Maison Dupont, deuxième exemple',
        description:
          'Maison en tétra faite en partant du plan : un 3D groupé en un seul point, domotique avec les boutons sur les sorties, taque, borne triphasée et photovoltaïque.',
        texte: maisonDupont2,
        onglet: 'plan',
      },
    ],
  },
  {
    id: 'lambert',
    titre: 'Immeuble Lambert, troisième exemple',
    intro:
      'Troisième exemple : les parties communes d’un petit immeuble à appartements. On y voit les circuits de commande les plus courants : la minuterie de la cage d’escalier avec un contacteur, un télérupteur commandé depuis un autre disjoncteur et un autre sur le même disjoncteur, le thermostat et le relais de la chaudière, l’horloge du boiler, le crépusculaire de l’éclairage extérieur, un détecteur et l’éclairage de sécurité, puis le plan de position de tous les communs, de la cave au 3e étage. « Ouvrir cet exemple » (en bas) montre le dossier entier : votre dossier en cours est mis de côté et revient quand vous fermez l’exemple.',
    parties: [
      {
        titre: 'Commande et puissance',
        etapes: [
          'Un contacteur ou un relais se dessine en deux morceaux : la bobine (le petit rectangle) dans le circuit qui commande, et le contact dans le circuit qui alimente. Les deux portent le même repère : KM1 pour un contacteur, KA1 pour un relais ou un télérupteur. Ainsi, la commande peut être sur un disjoncteur et ce qu’elle allume sur un autre.',
          'Ce qui commande la bobine (bouton-poussoir, minuterie, thermostat, horloge, crépusculaire…) est dessiné devant elle, dans le même circuit. En dessous, l’adresse (K1, K2…) relie ce qui commande au contact qu’il fait travailler : « K1 (→ A1, B) » veut dire que ce K1 commande aussi le circuit B.',
        ],
      },
      {
        titre: 'Poser un circuit tout fait',
        etapes: [
          {
            texte:
              'Dans « Relais, télérupteurs et détecteurs », le dossier « Circuits tout faits » contient les commandes les plus courantes, chacune en deux circuits. Choisissez par exemple « Thermostat → relais → chaudière » et cliquez sur le point orange du différentiel.',
            image: 'lambert-bibliotheque.png',
          },
          {
            texte:
              'Les deux circuits arrivent ensemble : A porte le thermostat et la bobine KA1, B porte le contact KA1 et la chaudière. Il reste à régler le calibre, le câble et le nom de chaque circuit, comme pour les autres circuits.',
            image: 'lambert-tout-fait.png',
          },
          {
            texte:
              'Cliquez sur la bobine : à droite, « Partie dessinée » dit si c’est l’appareil entier, la bobine seule ou le contact seul, et « Repère » porte KA1. Changez « Type » pour passer d’un relais à un contacteur, ou d’une minuterie à un télérupteur.',
            image: 'lambert-bobine.png',
          },
          'Pour dessiner une commande qui n’est pas dans les circuits tout faits, prenez dans le même menu « Bobine de télérupteur (circuit de commande) » ; sa flèche ▸ montre aussi les contacts et la bobine de contacteur. Posez la bobine, puis le contact dans l’autre circuit, et donnez-leur le même repère.',
        ],
      },
      {
        titre: 'Les circuits de l’immeuble',
        etapes: [
          {
            texte:
              'Cage d’escalier (A et B) : un bouton-poussoir lumineux à chaque niveau, de la cave au 3e. Une pression lance la minuterie, qui tient le contacteur KM1 le temps réglé ; le contact KM1 allume les 10 lampes du circuit B, puis tout s’éteint à la fin du temps. Le contacteur soulage la minuterie quand il y a beaucoup de lampes.',
            image: 'lambert-escalier.png',
          },
          {
            texte:
              'Éclairage extérieur (C et D) : le crépusculaire est une cellule qui mesure la lumière du jour. À la tombée de la nuit, il enclenche la bobine du contacteur KM2 ; le contact KM2 allume les 4 lampes extérieures. Au lever du jour, il relâche la bobine et tout s’éteint.',
            image: 'lambert-exterieur.png',
          },
          {
            texte:
              'Couloir des caves (E et F) : un télérupteur dont la commande est sur un autre disjoncteur. Sur E, les trois boutons-poussoirs et la bobine du télérupteur KA1 ; sur F, le contact KA1 et les trois lampes. Une pression allume, une autre éteint. Pour le dessiner : posez « Télérupteur » deux fois, mettez « Partie dessinée » sur « Bobine seule » pour la première et « Contact seul » pour la seconde, et le même repère KA1 aux deux.',
            image: 'lambert-caves.png',
          },
          {
            texte:
              'Chaufferie et local compteurs (O) : le même télérupteur, mais cette fois la commande et les lampes sont sur le même disjoncteur. Deux lignes partent du disjoncteur : la première va aux quatre boutons-poussoirs puis à la bobine KA3 ; la seconde, prise entre le disjoncteur et les boutons, porte le contact KA3 puis les trois lampes. Pour le dessiner : posez les boutons et « Télérupteur » en « Bobine seule » sur le câble, puis « Télérupteur » en « Contact seul » directement sur le disjoncteur, et le même repère KA3 aux deux. Comparez avec E et F : là, la bobine et le contact sont sur deux disjoncteurs.',
            image: 'lambert-locaux.png',
          },
          {
            texte: 'Local vélos et poubelles (G) : un détecteur de mouvement allume les deux lampes, sans relais.',
            image: 'lambert-velos.png',
          },
          {
            texte:
              'Éclairage de sécurité (N) : un bloc autonome par niveau, sur son propre circuit, sans interrupteur, pour qu’il reste toujours en charge.',
            image: 'lambert-securite.png',
          },
          {
            texte:
              'Chaudière (I et J) : le thermostat du hall commande le relais KA2 ; son contact alimente la chaudière et le circulateur.',
            image: 'lambert-chaudiere.png',
          },
          {
            texte:
              'Boiler (K et L) : l’horloge commande le contacteur KM3, le boiler chauffe la nuit. Ventilation des caves (M) : le moteur est petit, l’horloge le commande directement, sans contacteur.',
            image: 'lambert-boiler.png',
          },
          {
            texte:
              'Le schéma entier : deux 30 mA derrière le 300 mA, l’éclairage des communs sur le premier, le chauffage, l’eau chaude, la ventilation, l’éclairage de sécurité et l’éclairage de la chaufferie sur le second.',
            image: 'lambert-schema.png',
          },
        ],
      },
      {
        titre: 'Le plan des communs',
        etapes: [
          'Trois pages, chacune dans une feuille A4 : le sous-sol, le rez-de-chaussée, puis les trois étages côte à côte (les paliers sont pareils). Les appartements ont chacun leur compteur et leur propre dossier : sur ce plan, on ne dessine que leur porte et leur nom.',
          {
            texte:
              'Sous-sol : dans la cage, deux lampes du circuit B, le bouton lumineux de la minuterie et un bloc de secours. La chaufferie porte la chaudière et le circulateur (J1, J2) et le boiler (L1). Le coffret, le compteur et la terre sont dans le local compteurs.',
            image: 'lambert-plan-sous-sol.png',
          },
          {
            texte:
              'Couloir des caves : les trois boutons du télérupteur portent E1, les lampes F1 à F3. Le ventilateur (M1) est au bout du couloir.',
            image: 'lambert-plan-caves.png',
          },
          {
            texte:
              'Chaufferie et local compteurs : un bouton à chaque porte (quatre boutons O1), deux lampes dans la chaufferie (O2, O3) et une dans le local compteurs (O4).',
            image: 'lambert-plan-locaux.png',
          },
          {
            texte:
              'Rez-de-chaussée : une lampe de la cage dans l’escalier, l’autre dans le hall ; le bouton de la minuterie près de la porte d’entrée ; le thermostat de la chaudière dans le hall. Il porte J1 : un thermostat porte le repère de l’appareil qu’il commande, même quand celui-ci est sur un autre disjoncteur.',
            image: 'lambert-plan-rez.png',
          },
          {
            texte:
              'Dehors : les quatre lampes extérieures (D1 à D4) et le crépusculaire sur la façade, qui porte D1 pour la même raison ; une prise extérieure ; la platine du parlophone à côté de la porte, posée comme symbole libre (sans circuit). Dans le local vélos, le détecteur et ses deux lampes portent G1.',
            image: 'lambert-plan-entree.png',
          },
          {
            texte:
              'Étages : sur chaque palier, une lampe dans l’escalier et une sur le palier (B5 à B10), un bouton de la minuterie et un bloc de secours (N3 à N5).',
            image: 'lambert-plan-etages.png',
          },
        ],
      },
    ],
    exemples: [
      {
        nom: 'Immeuble Lambert, troisième exemple',
        description:
          'Parties communes d’un petit immeuble : minuterie et contacteur, thermostat et relais, horloges, crépusculaire, télérupteur, détecteur, éclairage de sécurité, plan des communs sur trois pages.',
        texte: immeubleLambert,
        onglet: 'schema',
      },
    ],
  },
  {
    id: 'schema',
    titre: 'Schéma unifilaire',
    intro:
      'Le schéma se lit de bas en haut : arrivée du réseau, compteur, coffret, différentiels, puis un disjoncteur par circuit. Le programme range les symboles tout seul et calcule les lettres des circuits et les numéros des points.',
    parties: [
      {
        titre: 'Préparer le dossier',
        etapes: [
          'Onglet Document : remplissez le client, l’adresse de l’installation (avec le code EAN) et l’installateur. Ces informations vont dans le cartouche de chaque page.',
          'Un nouveau dossier commence déjà avec l’arrivée du réseau, le compteur, le coffret, la terre et le différentiel général. Cliquez sur leurs valeurs pour les adapter.',
        ],
      },
      {
        titre: 'Ajouter les circuits',
        etapes: [
          'Ouvrez la bibliothèque à gauche, choisissez une catégorie puis un élément. Les points orange montrent où il peut aller : cliquez sur l’un d’eux pour le poser.',
          'Un circuit, c’est un disjoncteur, puis son câble, puis les prises, interrupteurs et lampes. Les lettres A, B, C… et les numéros 1, 2, 3… se mettent tout seuls.',
          'Pour aller plus vite, prenez un circuit entier dans « Circuits tout faits » (cuisinière, four, lave-linge…), ou une lampe avec ses interrupteurs dans « Interrupteurs et boutons-poussoirs » › « Raccourcis (avec une lampe) » (2D, 3D, 4D, double allumage).',
          'Ctrl + D reprend le dernier élément choisi ; Échap arrête de poser.',
        ],
      },
      {
        titre: 'Changer les valeurs',
        etapes: [
          'Cliquez sur une valeur écrite dans le schéma (16 A, XVB 3G2,5…) : une liste s’ouvre, et vous pouvez aussi taper votre propre valeur.',
          'Ou sélectionnez le symbole : ses propriétés s’ouvrent à droite. Donnez un nom au circuit (« Nom du circuit ») : il s’écrit au-dessus du circuit et dans la bulle du plan.',
          'Ctrl + X déplace un élément avec tout ce qui le suit, Ctrl + C le copie, Suppr l’efface. Ctrl + Z annule.',
        ],
      },
      {
        titre: 'Plusieurs coffrets',
        etapes: [
          'Un coffret divisionnaire (TD2, TD3…) se trouve dans « Compteur, coffrets et terre ». Posez-le derrière le disjoncteur qui l’alimente : il est dessiné sous lui, ou dans son propre onglet si vous cochez « Dans son propre onglet ».',
        ],
      },
      {
        titre: 'Imprimer',
        etapes: ['Onglet Imprimer : choisissez A4 ou A3, cochez ce qu’il faut (« Dossier complet » coche tout), puis « Créer le PDF ».'],
      },
    ],
    exemples: [
      {
        nom: MAISON,
        description: 'Petite maison : éclairage avec 2D et double allumage, prises, cuisinière et lave-vaisselle.',
        texte: maisonClassique,
        onglet: 'schema',
      },
    ],
  },
  {
    id: 'plan',
    titre: 'Plan de position',
    intro:
      'Le plan montre où se trouve chaque point de l’installation. Chaque symbole y porte le repère du schéma (A1, B2…), comme le demande le RGIE (Livre 1, 3.1.2.1).',
    parties: [
      {
        titre: 'Dessiner la maison',
        etapes: [
          'Onglet Plan de position : la colonne de gauche commence par « Construction » (murs, portes, fenêtres, escaliers, cotes).',
          'Mur : cliquez au début, puis à la fin. Le mur suivant part de là ; clic droit, appui long ou Échap pour arrêter. Au doigt, glissez simplement. Les lignes vertes aident à aligner.',
          'Porte et fenêtre : deux clics sur un mur, elles prennent son épaisseur.',
          'Pour partir d’un plan d’architecte, ajoutez une image de fond (photo, image ou PDF) dans le panneau de droite, quand rien n’est sélectionné, puis tracez les murs par-dessus.',
          '« Textes et noms des pièces » pour écrire Cuisine, Hall, Séjour…',
        ],
      },
      {
        titre: 'Poser les symboles',
        etapes: [
          'Sous la construction, il y a une lettre par circuit du schéma. Cliquez sur une lettre : ses symboles à poser s’affichent. Choisissez-en un, puis cliquez sur le plan.',
          'Prises et interrupteurs s’accrochent tout seuls au mur le plus proche. Le repère s’écrit tout seul. Quand tout un circuit est posé, sa lettre devient grise.',
          'Clic droit sur un symbole : il tourne d’un quart de tour ou, s’il est déjà dans le schéma, un menu s’ouvre avec « Tourner d’un quart de tour » ; double-clic pour le changer de circuit. « Plusieurs » et « Tout » sélectionnent plusieurs symboles ; « Sur le schéma » montre le symbole dans le schéma.',
        ],
      },
      {
        titre: 'Commencer par le plan',
        etapes: [
          '« À raccorder » : posez d’abord prises, interrupteurs et lampes sur le plan, puis choisissez ceux qui vont ensemble et cliquez à droite sur « Attribuer à un circuit » : le schéma se dessine tout seul.',
        ],
      },
      {
        titre: 'Étages et impression',
        etapes: [
          'Une page par étage : le bouton « + » sous le plan en ajoute une.',
          'Les cadres A4 et A3 montrent ce qui tiendra sur la feuille ; l’échelle se calcule toute seule. Ils ne sont jamais imprimés.',
          'Onglet Imprimer : cochez « Plan de position (une page par étage) ».',
        ],
      },
    ],
    exemples: [
      {
        nom: MAISON,
        description: 'Le même dossier que le guide du schéma, avec ses murs, ses portes et tous ses symboles posés.',
        texte: maisonClassique,
        onglet: 'plan',
      },
    ],
  },
  {
    id: 'etiquettes',
    titre: 'Étiquettes du coffret',
    intro:
      'Les étiquettes se collent sur le coffret, sous les disjoncteurs et différentiels. Le programme les remplit avec les lettres du schéma.',
    parties: [
      {
        titre: 'Les bandes',
        etapes: [
          'Onglet Imprimer, partie « Étiquettes du coffret » : les bandes sont déjà remplies avec les lettres des circuits et les numéros des différentiels (D1, D2…).',
          'Tant que vous ne les changez pas, elles suivent le schéma. Changées à la main, elles sont gardées dans le dossier.',
        ],
      },
      {
        titre: 'Corriger',
        etapes: [
          'Cliquez sur une case pour y écrire.',
          'Clic droit sur une case (ou les boutons dessous) : simple, double, triple ou quadruple, vider, ajouter ou retirer une case.',
          '« Nombre de bandes » : une feuille par bande, une bande par rangée du coffret.',
        ],
      },
      {
        titre: 'Imprimer',
        etapes: ['« PDF des étiquettes », puis imprimez à 100 %, sans agrandir ni réduire, et découpez les bandes.'],
      },
    ],
    exemples: [
      {
        nom: MAISON,
        description: 'Six circuits A à F derrière deux différentiels : ouvre directement les étiquettes.',
        texte: maisonClassique,
        onglet: 'imprimer',
      },
    ],
  },
  {
    id: 'domotique',
    titre: 'Domotique',
    intro:
      'Une installation domotique se dessine avec deux sortes de circuits : le bus des boutons-poussoirs, derrière l’alimentation de la domotique, et les sorties, derrière le module domotique. Un clic droit sur un bouton relie ce bouton à ce qu’il commande, même sur un autre circuit.',
    parties: [
      {
        titre: 'Les modules',
        etapes: [
          'Un disjoncteur, son câble, puis « Domotique » › « Modules et écran » › « Alimentation de la domotique » : les boutons-poussoirs viendront derrière.',
          'Un disjoncteur, son câble, puis « Domotique » › « Module domotique » : les lampes, prises et volets commandés viendront derrière. L’alimentation et le module peuvent être sur le même disjoncteur.',
          'Un module posé sur un câble déjà rempli, par le point du bas ou du haut, prend toutes les lignes de ce câble.',
        ],
      },
      {
        titre: 'Les boutons-poussoirs',
        etapes: [
          'Derrière l’alimentation, un petit câble (« Câbles et boîtes » › « Câbles » › « Encastré » › « TGGF », par exemple TGGF 1×4×0,8), puis les boutons-poussoirs. Les boutons pontés de l’un au suivant sont sur ce seul câble, l’un au-dessus de l’autre.',
          'Un deuxième câble depuis l’alimentation pour un autre étage, par exemple.',
          'Bouton à plusieurs touches : « Nombre de contacts » dans ses propriétés ; chaque touche commande sa lampe.',
        ],
      },
      {
        titre: 'Relier un bouton à ce qu’il commande',
        etapes: [
          'Clic droit sur le bouton › « Domotique : ce bouton commande… », puis cochez la lampe, la prise ou le volet. Le nombre entre parenthèses dit combien de choses il commande.',
          'Derrière un module : « Avec un relais (sortie du module) » met un relais devant ce qui est commandé ; « Sans relais » le laisse directement sur la sortie du module.',
          'Sans module : « Sans télérupteur », « Télérupteur côté lampe » ou « Télérupteur côté bouton ».',
          'Plusieurs boutons pour une même lampe : cochez la même lampe depuis chaque bouton. Un volet prend deux contacts (monter, descendre).',
          'Le programme écrit seul les adresses (X1, X2…) et le repère de chaque chose commandée, sous elle et à côté du bouton.',
        ],
      },
      {
        titre: 'Les câbles derrière le module',
        etapes: [
          'Clic droit sur un point derrière le module : « Ce point : câble séparé depuis le module » ou « Ce point : ponté depuis le point d’avant ». Sur le module : « Tous les points : un câble séparé chacun depuis le module ».',
          'Au-delà de 15 branches, le programme les range en colonnes de 10. Une carte alimentée par plusieurs disjoncteurs (sorties 1 à 12, puis 13 à 24) : un module par disjoncteur.',
        ],
      },
      {
        titre: 'Sur le plan',
        etapes: [
          'Chaque bouton porte le repère de ce qu’il commande, comme un interrupteur (RGIE Livre 1, 3.1.2.1). Un bouton à deux touches porte les deux repères.',
          'Le module domotique, l’alimentation, les relais et les télérupteurs restent dans le coffret : ils ne vont pas sur le plan.',
        ],
      },
      {
        titre: 'L’unité de commande du RGIE',
        etapes: [
          'Le carré de « Symboles officiels du RGIE (peu employés) » montre qu’un appareil est commandé par la domotique : en bas l’appareil, en haut comment il est commandé (bouton, programmation, sans fil, détection). Pour les boutons eux-mêmes, prenez le bouton-poussoir ordinaire.',
        ],
      },
    ],
    exemples: [
      {
        nom: 'Exemple une carte domotique',
        description: 'Une carte, quatre disjoncteurs (carte, bus, sorties 1 à 12 et 13 à 24) et les boutons sur le câble du bus.',
        texte: domotiqueUneCarte,
        onglet: 'schema',
      },
      {
        nom: 'Exemple domotique sur le plan de position',
        description: 'Petite maison : lampes sur les sorties, boutons sur le bus, un bouton à deux touches à l’entrée.',
        texte: domotiquePlan,
        onglet: 'plan',
      },
    ],
  },
];

// Exemples traduits (src/guides/exemples/nl et de, faits par outils/exemples-langues.mjs) : chargés
// seulement quand on en ouvre un.
const FRANCAIS = import.meta.glob('./exemples/*.unipos', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const TRADUITS = import.meta.glob('./exemples/{nl,de}/*.unipos', { query: '?raw', import: 'default' }) as Record<
  string,
  () => Promise<string>
>;

/** Texte d'un exemple dans la langue choisie (le français si la traduction manque). */
export async function exempleDansLaLangue(texteFrancais: string): Promise<string> {
  const l = langueCourante();
  if (l === 'fr') return texteFrancais;
  const chemin = Object.keys(FRANCAIS).find((k) => FRANCAIS[k] === texteFrancais);
  const charger = chemin && TRADUITS[chemin.replace('./exemples/', `./exemples/${l}/`)];
  return charger ? await charger() : texteFrancais;
}
