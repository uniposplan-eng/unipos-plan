// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
export const VIDEO = {
  titre: 'UniPos Plan, vidéo 14 : vérifier la conformité et interroger le RGIE',
  montrer: [
    'Le bouton Vérifier la conformité, une faute trouvée puis corrigée, le texte officiel du RGIE dans le logiciel, la recherche d’un mot ou d’un article, et les questions posées en français courant, sans Internet.',
  ],
};

export async function scenario(o) {
  const {
    page,
    parle,
    chapitre,
    attendre,
    zoom,
    large,
    cadre,
    bulle,
    rien,
    clic,
    survoler,
    onglet,
    bouton,
    remplir,
    touche,
    defiler,
    photo,
    ouvrir,
    suite,
    toutVoir,
    valeur,
    noeud,
    changer,
  } = o;
  const phrase = page.locator('.rgie-reponse-phrase').first();
  const question = page.locator('.rgie-question input').first();
  const texte = (r) => page.getByText(r).filter({ visible: true }).last();
  const demander = async (texte) => {
    await remplir(question, texte);
    await clic(page.locator('.rgie-question button[type=submit]'), { apres: 0.3 });
    await phrase.waitFor({ timeout: 40000 });
    await attendre(0.6);
  };
  const verifier = async () => {
    await clic(bouton('Vérifier la conformité'), { apres: 0.7 });
  };
  await ouvrir(suite('dupont-10'), 'schema');
  await toutVoir();

  await parle('Bonjour. Aujourd’hui, le RGIE. Le règlement. On va voir comment le logiciel vous aide à le respecter.');

  chapitre('Vérifier la conformité');
  await parle(
    'Pour vous montrer, je vais faire exprès une faute. Ici, un disjoncteur de 20 A, avec un câble de 2,5. Ça, c’est bon.',
    async () => {
      const c = await noeud({ type: 'cable', section: 2.5 }, 3);
      await zoom(c, 620);
      await cadre(c, 6);
      await photo('avant');
    },
  );
  await parle('Je mets du 1,5 à la place. Et ça, on ne peut pas : le câble serait trop petit.', async () => {
    rien();
    await clic(await noeud({ type: 'cable', section: 2.5 }, 3), { apres: 0.4 });
    await changer('Section', '1,5');
    await touche('Escape', 0.3);
    await photo('faute');
  });
  await parle('Maintenant, en haut : vérifier la conformité.', async () => {
    large();
    await toutVoir();
    await cadre(bouton('Vérifier la conformité'), 3);
    await attendre(0.7);
    rien();
    await verifier();
    await photo('question');
  });
  await parle(
    'Il demande si l’installation est nouvelle, ou existante. Les règles ne sont pas les mêmes. Ici, c’est une nouvelle.',
    async () => {
      await zoom(bouton('Lancer la vérification'), 1000);
      await attendre(2.6);
      await clic(bouton('Lancer la vérification'), { apres: 1 });
      large();
      await photo('resultat');
    },
  );
  await parle('Et voilà. Un non conforme. Il a trouvé ma faute.', async () => {
    await zoom(texte(/Vérification de la conformité$/), 900);
    await cadre(page.getByText(/^\d+ non conforme/).first(), 4);
  });
  await parle(
    'Il explique le problème, avec des mots simples. Il propose une correction. Et il donne l’article du règlement. Comme ça, vous pouvez vérifier.',
    async () => {
      rien();
      const a = page
        .locator('button, a')
        .filter({ hasText: /Lire l.article 4/ })
        .filter({ visible: true })
        .first();
      await cadre(a, 3);
      await photo('article');
    },
  );
  await parle(
    'Il y a aussi : à vérifier. Ça, c’est quand le schéma ne suffit pas pour savoir. Et à faire sur place, c’est ce que personne ne peut voir sur un dessin.',
    async () => {
      await cadre(page.getByText(/^\d+ à vérifier/).first(), 4);
      await attendre(2.5);
      await cadre(page.getByText(/^\d+ à faire sur place/).first(), 4);
    },
  );
  await parle('Je corrige. Je remets du 2,5, et je vérifie encore une fois.', async () => {
    rien();
    large();
    await touche('Escape', 0.3);
    await clic(await noeud({ type: 'cable', section: 1.5 }, 2), { apres: 0.4 });
    await changer('Section', '2,5');
    await touche('Escape', 0.3);
    await verifier();
    if (await bouton('Lancer la vérification').isVisible()) await clic(bouton('Lancer la vérification'), { apres: 0.8 });
    await photo('corrige');
  });
  await parle('Zéro non conforme. C’est vert.', async () => {
    await zoom(texte(/Aucune non-conformité/), 900);
    await cadre(texte(/Aucune non-conformité/), 5);
  });
  await parle('Mais attention. C’est une aide. Ça ne remplace pas le contrôle de l’organisme agréé.', async () => {
    await cadre(texte(/Aide à la vérification/), 4);
  });

  chapitre('Le texte officiel');
  await parle('Et si vous voulez lire le règlement lui-même ? Il est dans le logiciel. En entier. Onglet RGIE.', async () => {
    rien();
    large();
    await touche('Escape', 0.3);
    await clic(onglet('RGIE'), { apres: 0.3 });
    await page.locator('.rgie-sommaire').waitFor({ timeout: 20000 });
    await attendre(0.8);
    await photo('rgie');
  });
  await parle('À gauche, il y a le sommaire. Vous ouvrez une partie, vous cliquez, et la page arrive.', async () => {
    await clic(texte(/Mesures de protection$/), { apres: 1.2 });
    await photo('sommaire');
  });
  await parle('Vous pouvez aussi chercher un mot. Différentiel, par exemple. Et tous les endroits sont là.', async () => {
    const c = page.getByPlaceholder('Chercher dans le RGIE');
    await zoom(c, 900);
    await remplir(c, 'différentiel');
    await touche('Enter', 1.2);
    await photo('cherche');
  });

  chapitre('Poser une question');
  await parle('Mais le mieux, c’est juste en dessous. Vous pouvez lui poser une question. Avec vos mots à vous.', async () => {
    await page.getByPlaceholder('Chercher dans le RGIE').fill('');
    await zoom(question, 900);
    await cadre(question, 5);
  });
  await parle('Je lui demande : combien de prises sur un circuit ?', async () => {
    rien();
    await demander('Combien de prises sur un circuit ?');
    await photo('prises');
  });
  await parle('Et il répond. Huit prises au maximum. Et une prise double, ça compte pour une seule.', async () => {
    await zoom(phrase, 560);
    await cadre(phrase, 5);
  });
  await parle(
    'En dessous, il y a la vraie phrase du règlement, avec son numéro d’article. Il ne vous demande pas de le croire sur parole.',
    async () => {
      await cadre(page.locator('.rgie-citation').first(), 4);
      await photo('citation');
    },
  );
  await parle('Un clic, et la page officielle s’ouvre au bon endroit.', async () => {
    rien();
    await clic(page.locator('.rgie-citation').first(), { apres: 0.6 });
    large();
    await attendre(0.5);
    await photo('page');
  });
  await parle('Une autre. Est-ce que je peux mettre une prise dans la salle de bains ?', async () => {
    await zoom(question, 900);
    await demander('Est-ce que je peux mettre une prise dans la salle de bains ?');
    await photo('bain');
  });
  await parle(
    'Il parle des volumes, des distances autour de la baignoire, et du différentiel qu’il faut. Prenez le temps de lire.',
    async () => {
      await zoom(phrase, 620);
      await cadre(phrase, 4);
    },
  );
  await parle(
    'Et tout ça marche sans Internet. Rien ne sort de votre ordinateur. Même dans une cave, sans réseau, ça répond.',
    async () => {
      rien();
      large();
      await attendre(3);
      await zoom(question, 900);
      await remplir(question, 'Puis-je brancher un aquarium dans le salon ?');
    },
  );

  chapitre('Ses limites');
  await parle(
    'Je suis honnête avec vous : parfois, il ne trouve pas. Alors il le dit, et il montre les articles qui en parlent le plus.',
    async () => {
      await clic(page.locator('.rgie-question button[type=submit]'), { apres: 0.3 });
      const t = page.getByText(/^Pas de réponse toute prête/).first();
      await t.waitFor({ timeout: 40000 });
      await attendre(0.6);
      await zoom(t, 700);
      await cadre(t, 4);
      await photo('limite');
    },
  );
  await parle('Il n’invente pas de réponse. Et c’est toujours le texte officiel qui compte.', async () => {
    await attendre(2.4);
    rien();
    large();
    await cadre(texte(/Seule la publication au Moniteur belge/), 3);
    await photo('fin');
  });
  await parle(
    'Voilà pour le règlement. Dans la prochaine vidéo : imprimer, faire les étiquettes du coffret, et mettre son travail à l’abri. À tout de suite.',
    async () => {
      rien();
    },
  );
}
