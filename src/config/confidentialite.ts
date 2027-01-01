// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Politique de confidentialité (1/1/2027, exigée par le Play Store : dans l'appli ET sur une page du site). Un seul
// texte, affiché dans Extra et repris par le site (site/fabriquer.mjs). Tout changement du programme qui touche à
// Internet ou aux données doit être écrit ici.

/** Dernier changement de ce texte. */
export const DATE_CONFIDENTIALITE = '01.01.2027';
/** Page du projet où poser une question. */
export const PAGE_QUESTIONS = 'github.com/uniposplan-eng/unipos-plan/issues';

// liste-a-traduire (affichée avec t())
export const CONFIDENTIALITE: readonly { titre: string; texte: string }[] = [
  {
    titre: 'Aucune donnée recueillie.',
    texte:
      'UniPos Plan est un logiciel gratuit de Randy Billa (Belgique). Il ne demande aucun compte. Il ne recueille, n’envoie et ne partage aucune donnée personnelle avec l’auteur ou avec d’autres. Il ne contient ni publicité, ni mesure d’audience, ni traceur.',
  },
  {
    titre: 'Vos dossiers restent chez vous.',
    texte:
      'Vos dossiers, vos plans, vos photos, vos réglages et les sauvegardes automatiques restent sur votre appareil ou là où vous les enregistrez. L’auteur n’y a aucun accès. Si vous les placez vous-même dans un service en ligne, ou si la sauvegarde de votre appareil les copie (par exemple celle d’Android), les règles de ce service s’appliquent.',
  },
  {
    titre: 'Questions sur le RGIE.',
    texte:
      'Les réponses aux questions posées dans l’onglet RGIE sont calculées sur votre appareil : vos questions ne sont envoyées nulle part.',
  },
  {
    titre: 'Ce qui passe par Internet.',
    texte:
      'La version du Play Store ne se connecte pas d’elle-même à Internet : Google Play s’occupe de ses mises à jour. Les autres versions demandent à GitHub s’il existe une nouvelle version et la téléchargent ; sur ordinateur, l’IA plus complète du RGIE est téléchargée de GitHub seulement si vous le demandez. La version dans le navigateur est hébergée par GitHub. Le bouton « Vidéos » ouvre YouTube dans votre navigateur. Ces services voient alors l’adresse IP de votre appareil, comme pour toute visite d’un site, et suivent leurs propres règles ; aucun dossier ne leur est envoyé.',
  },
  {
    titre: 'Tout effacer.',
    texte:
      'L’auteur ne garde rien, il n’a donc rien à effacer. Sur votre appareil, supprimez vos dossiers et les sauvegardes automatiques, puis désinstallez le logiciel.',
  },
  {
    titre: 'Une question ?',
    texte:
      'Posez-la sur la page du projet ({page}), qui est publique : n’y mettez rien de personnel. Pour l’application du Play Store, vous pouvez aussi écrire à l’adresse e-mail indiquée sur sa fiche.',
  },
];
