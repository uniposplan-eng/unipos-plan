// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Conditions d'utilisation (demande de l'utilisateur du 11/11/2026 : se protéger au maximum).
// Elles reprennent et précisent les articles 15 et 16 de la licence GNU AGPL (absence de
// garantie, limitation de responsabilité) et son article 7 (versions modifiées signalées
// comme telles, nom de l'auteur). Un seul texte, affiché dans Extra › À propos, écrit dans
// CONDITIONS.md et montré par l'installateur (tests/conditions.test.ts les tient à jour).
// « {date} » : date du texte du RGIE suivi (VERSION_RGIE).

// liste-a-traduire (affichée avec t())
export const CONDITIONS: readonly { titre: string; texte: string }[] = [
  {
    titre: 'Fourni tel quel, sans garantie.',
    texte:
      'Ce logiciel est donné gratuitement, « tel quel », sans aucune garantie, expresse ou implicite : ni de bon fonctionnement, ni d’absence d’erreur, ni de conformité au RGIE, ni d’adéquation à un usage particulier (articles 15 et 16 de la licence GNU AGPL).',
  },
  {
    titre: 'Aucune responsabilité de l’auteur.',
    texte:
      'Dans toute la mesure permise par la loi, l’auteur et les contributeurs ne sont responsables d’aucun dommage, direct ou indirect, causé par l’utilisation du logiciel ou par l’impossibilité de l’utiliser : erreur dans un schéma, un plan, un calcul, une vérification ou un PDF, fichier perdu ou abîmé, accident, installation refusée au contrôle, frais, perte de temps ou de revenus.',
  },
  {
    titre: 'Une aide, pas un contrôle.',
    texte:
      'Le logiciel aide à dessiner. Celui qui conçoit, réalise ou fait contrôler une installation électrique reste seul responsable de sa conformité au RGIE et aux règles de l’art. La vérification RGIE du logiciel peut oublier une erreur ou en signaler une à tort : elle ne remplace ni la lecture du RGIE, ni l’avis d’un professionnel, ni le contrôle par un organisme agréé.',
  },
  {
    titre: 'Pas de promesse de mise à jour.',
    texte:
      'Le RGIE et les normes changent. Cette version suit le texte du RGIE disponible au {date} (Livre 1). L’auteur ne promet ni mise à jour, ni correction, ni assistance, ni suivi, et peut arrêter le projet à tout moment. Avant chaque usage, vérifiez le texte en vigueur sur le site du SPF Économie.',
  },
  {
    titre: 'Vos fichiers.',
    texte:
      'Gardez vos propres copies de vos dossiers : l’auteur n’a aucun accès à vos fichiers et ne peut pas récupérer un fichier perdu ou abîmé.',
  },
  {
    titre: 'Gratuit et sans but commercial.',
    texte:
      'Le logiciel est donné gratuitement, sans vente, sans publicité, sans dons et sans collecte de données. Il n’est lié à aucune activité commerciale.',
  },
  {
    titre: 'Œuvre originale, marques des autres.',
    texte:
      'Le code, les dessins et les textes du logiciel ont été écrits pour lui : aucun code, dessin ni texte d’un autre logiciel n’y a été copié. Les symboles suivent le RGIE, texte officiel, et les normes IEC. Les noms de logiciels et de marques cités (par exemple Trikker, pour ouvrir ses fichiers .trik) appartiennent à leurs propriétaires ; le logiciel n’est ni lié à eux, ni approuvé par eux.',
  },
  {
    titre: 'Versions modifiées.',
    texte:
      'Toute version modifiée par une autre personne doit être clairement signalée comme modifiée et ne peut pas être présentée comme la version de l’auteur ; l’auteur n’en est pas responsable. Le nom de l’auteur ne peut pas servir à la publicité d’une version modifiée (article 7 de la licence GNU AGPL).',
  },
  {
    titre: 'Signaler un problème de droits.',
    texte:
      'Si vous pensez qu’un élément du logiciel porte atteinte à vos droits, signalez-le sur la page du projet : la demande sera examinée et l’élément retiré si elle est fondée.',
  },
];
