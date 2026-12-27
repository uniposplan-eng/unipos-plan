// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
export const VIDEO = {
  titre: 'UniPos Plan, vidéo 15 : imprimer, étiquettes du coffret, réglages et sauvegardes',
  montrer: [
    'Choisir ce qu’on imprime, le dossier complet en PDF, les étiquettes du coffret, les coordonnées de l’installateur et son logo, ses réglages d’office, les langues, les sauvegardes automatiques et les nouvelles versions du dossier.',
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
  } = o;
  const texte = (r) => page.getByText(r).filter({ visible: true }).last();
  const amener = async (l, bloc = 'center') => {
    await l.evaluate((e, bloc) => e.scrollIntoView({ block: bloc, behavior: 'smooth' }), bloc);
    await attendre(0.8);
  };
  const coche = (nom) => page.locator('label').filter({ hasText: nom }).filter({ visible: true }).first();
  await ouvrir(suite('dupont-10'), 'schema');
  await toutVoir();

  await parle('Bonjour. Cette fois, le dossier est fini, on va le sortir sur papier.');

  chapitre('Imprimer');
  await parle('Onglet imprimer. À droite, vous voyez tout de suite les pages. Exactement comme elles vont sortir.', async () => {
    await clic(onglet('Imprimer'), { apres: 1.2 });
    await photo('imprimer');
  });
  await parle('Je descends. Le schéma d’abord. Puis la liste des circuits, la légende, et les plans, un par étage.', async () => {
    await defiler([950, 550, 40, 40], 1100);
    await attendre(0.8);
    await defiler([950, 550, 40, 40], 1400);
    await attendre(0.6);
    await defiler([950, 550, 40, 40], 1400);
    await photo('pages');
  });
  await parle('À gauche, vous cochez ce que vous voulez. Je rajoute la liste du matériel, par exemple.', async () => {
    await defiler([950, 550, 40, 40], -5000);
    await zoom(coche(/^\s*Liste du matériel/), 900);
    await clic(coche(/^\s*Liste du matériel/), { apres: 0.8 });
    await photo('coche');
  });
  await parle('Le format aussi se choisit. A4, ou A3 si le tableau est grand.', async () => {
    large();
    await clic(texte(/^A3 paysage$/), { apres: 1 });
    await photo('a3');
    await attendre(0.8);
    await clic(texte(/^A4 paysage$/), { apres: 0.6 });
  });
  await parle('En bas de chaque page, il y a le cadre avec le client, l’installateur, et la place pour les trois signatures.', async () => {
    await defiler([950, 550, 40, 40], 330);
    await zoom([425, 470, 1050, 111], 1090);
    await photo('cartouche');
  });
  await parle('Et pour l’organisme agréé, il y a un raccourci : dossier complet. Tout est dedans.', async () => {
    large();
    await defiler([950, 550, 40, 40], -5000);
    await zoom(bouton('Dossier complet'), 900);
    await cadre(bouton('Dossier complet'), 4);
  });
  await parle(
    'Créer le PDF, et c’est fini. Quand vous l’imprimez, gardez cent pour cent. Sinon, le plan n’est plus à l’échelle.',
    async () => {
      large();
      await cadre(bouton('Créer le PDF'), 4);
    },
  );

  chapitre('Les étiquettes du coffret');
  await parle('Un peu plus bas, il y a une petite chose bien pratique. Les étiquettes du coffret.', async () => {
    rien();
    await amener(texte(/^Étiquettes du coffret$/), 'start');
    await photo('etiquettes');
  });
  await parle('Elles sont déjà remplies, avec les lettres de votre schéma. D1, D2, A, B, C.', async () => {
    await zoom(page.locator('.etiquettes-bandes').first(), 520);
    await cadre(page.locator('.etiquettes-bandes').first(), 4);
  });
  await parle('Vous pouvez changer une case. Vous cliquez dedans, et vous écrivez.', async () => {
    rien();
    const c = page.locator('.etiquette-case').last();
    await clic(c, { apres: 0.4 });
    await page.keyboard.type('Libre', { delay: 60 });
    await touche('Enter', 0.4);
    await photo('case');
  });
  await parle('Sur la feuille, la bande est en biais. C’est voulu. Comme ça, elle tient en entier sur un A4.', async () => {
    large();
    await amener(bouton(/PDF des étiquettes/), 'start');
    const z = await bouton(/PDF des étiquettes/).boundingBox();
    await zoom([z.x, z.y, z.width, 290], 640);
    await attendre(1);
    await cadre(bouton(/PDF des étiquettes/), 4);
    await photo('biais');
  });

  chapitre('Vos réglages');
  await parle('Maintenant, un réglage à faire une seule fois. Document, puis configuration.', async () => {
    rien();
    large();
    await clic(onglet('Document'), { apres: 0.4 });
    await clic(bouton('Configuration'), { apres: 0.6 });
  });
  const fenetre = page.locator('.fenetre').last();
  const page_ = (nom) => fenetre.getByText(nom, { exact: true }).first();
  await parle(
    'Ici, vous mettez votre nom, votre numéro de TVA, même votre logo et votre signature. Ils iront tout seuls dans chaque nouveau dossier.',
    async () => {
      await zoom(fenetre, 1050);
      await clic(page_('Installateur'), { apres: 0.5 });
      await photo('installateur');
    },
  );
  await parle(
    'Dans bibliothèque, vous choisissez ce que vous utilisez d’habitude. Le câble, le pouvoir de coupure, les ampères.',
    async () => {
      await clic(page_('Bibliothèque'), { apres: 0.6 });
      await photo('bibliotheque');
    },
  );
  await parle('Et la langue. Français, néerlandais, ou allemand. Le schéma et le PDF changent aussi.', async () => {
    await clic(page_('Langue'), { apres: 0.6 });
    await cadre(fenetre.getByRole('button', { name: 'Nederlands' }), 4);
    await photo('langue');
  });

  chapitre('Mettre son travail à l’abri');
  await parle('Enregistrez votre dossier, comme n’importe quel fichier. C’est vous qui choisissez où.', async () => {
    rien();
    large();
    await touche('Escape', 0.4);
    await zoom(bouton('Enregistrer'), 1000);
    await cadre(bouton('Enregistrer'), 4);
    await photo('enregistrer');
  });
  await parle(
    'Et si l’ordinateur s’éteint d’un coup ? Le logiciel garde une copie de secours, toutes les cinq minutes. Au prochain démarrage, il vous propose de la reprendre.',
    async () => {
      rien();
      large();
      await clic(bouton('Configuration'), { apres: 0.4 });
      await clic(page_('Sauvegardes'), { apres: 0.5 });
      await zoom(fenetre.getByText(/^Créer automatiquement une sauvegarde/).first(), 900);
      await cadre(fenetre.getByText(/^Créer automatiquement une sauvegarde/).first(), 4);
      await photo('sauvegardes');
    },
  );

  chapitre('Quand vous changez quelque chose');
  await parle('Un an plus tard, vous ajoutez une prise. Dans document, il y a le journal des modifications.', async () => {
    rien();
    large();
    await touche('Escape', 0.4);
    await amener(bouton('Nouvelle version'));
    await zoom(bouton('Nouvelle version'), 1000);
    await photo('journal');
  });
  await parle('Nouvelle version, et vous écrivez ce que vous avez changé. Le numéro et la date se mettent tout seuls.', async () => {
    await clic(bouton('Nouvelle version'), { apres: 0.7 });
    await photo('version');
  });

  chapitre('Pour finir');
  await parle(
    'Et si vous avez déjà des dossiers faits avec Trikker, vous pouvez les ouvrir. Le bouton ouvrir, tout simplement. Votre fichier d’origine n’est jamais modifié.',
    async () => {
      large();
      await zoom(bouton('Ouvrir'), 1000);
      await cadre(bouton('Ouvrir'), 4);
    },
  );
  await parle('Voilà. Vous savez tout faire. Le schéma, le plan, la domotique, le matériel, et le dossier sur papier.', async () => {
    rien();
    large();
    await clic(onglet('Schéma unifilaire'), { apres: 0.4 });
    await toutVoir();
    await attendre(1.6);
    await clic(onglet('Plan de position'), { apres: 0.4 });
    await toutVoir();
    await photo('fin');
  });
  await parle('Et quand une nouvelle version sort, un petit message vous le dit, en bas de l’écran.');
  await parle('Il reste deux vidéos, pour aller plus loin. Toute la bibliothèque, et les petits outils.');
  await parle(
    'Le logiciel est gratuit, et il le restera. Si vous avez une question, ou une idée, écrivez-la sous la vidéo. Merci d’avoir regardé, et bon travail.',
  );
}
