// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
export const VIDEO = {
  titre: 'UniPos Plan, vidéo 1 : le tour complet de l’écran',
  montrer: ['Découvrir le logiciel : chaque onglet, chaque barre, la bibliothèque, les propriétés, les réglages et les exemples.'],
};
const DUPONT = 'src/guides/exemples/maison-dupont.unipos';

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
    rail,
    categorie,
    element,
    noeud,
    champ,
    bouton,
    photo,
    ouvrir,
    toutVoir,
    verifier,
    touche,
    groupe,
  } = o;
  await ouvrir(DUPONT, 'schema');
  await toutVoir();

  await parle('Bonjour, et bienvenue.');
  await parle('Je vais vous expliquer comment fonctionne UniPos Plan.', async () => {
    await zoom(await o.branche('Salle de bain', 'Four'), 760);
  });
  await parle('C’est un logiciel gratuit, pour dessiner le schéma électrique et le plan de position d’une maison.', async () => {
    await zoom(await o.branche('Four', 'Frigo et congélateur'), 760);
    await attendre(2.4);
    large();
    await clic(onglet('Plan de position'), { apres: 0.3 });
    await toutVoir();
    await photo('debut-plan');
  });
  await parle('Dans cette première vidéo, on ne dessine rien. On regarde juste où se trouve chaque chose, et à quoi ça sert.', async () => {
    await attendre(1.2);
    await clic(onglet('Schéma unifilaire'), { apres: 0.4 });
    await toutVoir();
  });
  await parle('Pour que ce soit plus parlant, j’ai ouvert un exemple. C’est la maison de Monsieur Dupont, un client inventé.');

  chapitre('Les onglets, en haut');
  await parle('Commençons par le haut. Ici, vous avez les onglets.', async () => {
    await cadre(await groupe('.onglets-principaux button'), 0);
    await survoler(onglet('Document'));
  });
  await parle('Chaque onglet, c’est une étape du travail.', async () => rien());
  await parle('Le premier, c’est le document. On y écrit le nom du client, l’adresse, et le type de réseau.', async () => {
    await clic(onglet('Document'));
    await attendre(1.2);
    await cadre(page.getByRole('heading', { name: 'Client', exact: true }), 8);
    await cadre(page.getByRole('heading', { name: 'Installation électrique' }), 8);
  });
  await parle('Ensuite, le schéma unifilaire. Unifilaire, ça veut dire qu’on dessine une seule ligne pour tout un câble.', async () => {
    rien();
    await clic(onglet('Schéma unifilaire'));
    await zoom(await o.branche('Four', 'Frigo et congélateur'), 700);
    await attendre(1);
    await bulle(await noeud({ type: 'cable', section: 2.5 }, 5), 'Une ligne = un câble', 'droite', 60);
  });
  await parle('Puis, le plan de position. Lui, il montre où sont les prises et les lampes, dans la maison.', async () => {
    rien();
    large();
    await clic(onglet('Plan de position'));
    await toutVoir();
  });
  await parle('Le matériel, c’est la liste de tout ce qu’il faut acheter. Le logiciel la calcule tout seul.', async () => {
    await clic(onglet('Matériel'));
  });
  await parle('Imprimer, pour sortir le dossier complet en PDF.', async () => {
    await clic(onglet('Imprimer'));
  });
  await parle('Extra, c’est l’aide : des guides, et des exemples à ouvrir.', async () => {
    await clic(onglet('Extra'));
  });
  await parle('RGIE, c’est le règlement belge des installations électriques. Vous l’avez en entier, dans le logiciel.', async () => {
    await clic(onglet('RGIE'));
  });
  await parle('Et la personnalisation, pour régler la façon dont le matériel est compté.', async () => {
    await clic(onglet('Personnalisation'));
  });

  chapitre('Annuler et rétablir');
  await parle('Tout à droite, il y a deux boutons très utiles : annuler, et rétablir.', async () => {
    await clic(onglet('Schéma unifilaire'));
    await toutVoir();
    await zoom(page.locator('.onglets-annuler'), 800);
    await survoler(page.locator('.onglets-annuler button').first());
    await attendre(0.8);
    await bulle(await groupe('.onglets-annuler button'), 'Une erreur ? On revient en arrière', 'bas', 40);
  });
  await parle('Vous pouvez essayer sans crainte. Si ça ne va pas, vous annulez, et c’est comme avant.');

  chapitre('La barre d’outils');
  await parle('Juste en dessous des onglets, c’est la barre d’outils. Elle change selon l’onglet où vous êtes.', async () => {
    rien();
    large();
    await cadre(await groupe('.barre-schema .gros-bouton', 0, 8), 0);
    await survoler(bouton('Ajout guidé'));
  });
  await parle('Dans le schéma, on a dessiner, et sélectionner.', async () => {
    rien();
    await zoom(await groupe('.barre-schema .gros-bouton', 0, 3), 900);
    await survoler(bouton('Dessiner'));
    await attendre(0.7);
    await survoler(bouton('Sélectionner'));
  });
  await parle('Dessiner, c’est pour ajouter quelque chose. Sélectionner, c’est pour cliquer dessus, et le modifier.', async () => {
    await bulle(bouton('Dessiner'), 'Ajouter', 'bas', 60);
    await attendre(2.2);
    await bulle(bouton('Sélectionner'), 'Modifier', 'bas', 130);
  });
  await parle('L’ajout guidé vous pose des questions, et construit la ligne à votre place. On le verra dans une autre vidéo.', async () => {
    rien();
    await survoler(bouton('Ajout guidé'));
  });
  await parle('Puis, effacer, copier, déplacer, et ranger. Ils s’allument quand un symbole est choisi.', async () => {
    await clic(await noeud({ type: 'disjoncteur' }, 0));
    await zoom(await groupe('.barre-schema .gros-bouton', 4, 7), 900);
    await cadre(await groupe('.barre-schema .gros-bouton', 4, 7), 0);
  });
  await parle('Et ici, vérifier la conformité. Le logiciel relit votre schéma, et le compare au règlement.', async () => {
    rien();
    await zoom(bouton('Vérifier la conformité'), 1000);
    await survoler(bouton('Vérifier la conformité'));
    await attendre(0.5);
    await bulle(bouton('Vérifier la conformité'), 'Relit le schéma avec le RGIE', 'bas', 60);
  });

  chapitre('Agrandir et tout voir');
  await parle('À droite, vous avez de quoi agrandir le dessin. La molette de la souris fait la même chose.', async () => {
    rien();
    large();
    await survoler([360, 560]);
    for (let i = 0; i < 9; i++) {
      await page.mouse.wheel(0, -100);
      await attendre(0.12);
    }
  });
  await parle('Et si vous êtes perdu, cliquez sur tout voir. Le schéma revient en entier.', async () => {
    await attendre(0.8);
    await toutVoir();
  });

  chapitre('La bibliothèque, à gauche');
  await parle('À gauche, c’est la bibliothèque. C’est là que se trouvent tous les symboles.', async () => {
    await touche('Escape', 0.1);
    await cadre([2, 110, 48, 540], 0);
    await survoler([26, 175]);
  });
  await parle('Ils sont rangés par famille. Par exemple, voici les prises.', async () => {
    rien();
    await categorie('Prises');
    await zoom([0, 100, 380, 400], 1050);
  });
  await parle('Voici l’éclairage, avec les lampes, les spots, et les tubes.', async () => {
    await categorie('Éclairage');
  });
  await parle('Et là, les appareils : le four, le lave-linge, la borne de recharge.', async () => {
    await categorie('Appareils');
  });
  await parle('Vous cherchez quelque chose de précis ? Cliquez sur la loupe, et écrivez le nom.', async () => {
    await clic(rail('Rechercher un élément'));
    await o.ecrire('congél', 0.12);
    await attendre(0.6);
    await photo('recherche');
  });
  await parle('Les dessins suivent le tableau des symboles du règlement belge.', async () => {
    await touche('Escape');
  });

  chapitre('Les propriétés, à droite');
  await parle('Maintenant, à droite. Quand je clique sur un symbole, ses propriétés s’ouvrent ici.', async () => {
    large();
    await o.fermerBibliotheque();
    await toutVoir();
    const d = await noeud({ type: 'disjoncteur' }, 3);
    await clic(d);
    await attendre(0.5);
    await cadre(page.locator('.proprietes').first(), 0);
  });
  await parle('Là, j’ai choisi un disjoncteur. Je vois son nom, ses ampères, son nombre de pôles. Et je peux tout changer.', async () => {
    rien();
    const b = await page.locator('.proprietes').first().boundingBox();
    await zoom([b.x, b.y, b.width, 460], 1000);
    await survoler(champ('Nom du circuit'));
    await attendre(0.6);
    await cadre(champ('Nom du circuit'), 3);
    await photo('proprietes');
  });

  chapitre('Les tableaux et les étages');
  await parle('Juste au-dessus du dessin, ce sont les tableaux. Ici, il n’y en a qu’un, le coffret principal.', async () => {
    rien();
    large();
    await cadre(o.tableau('Coffret principal'), 0);
    await survoler(o.tableau('Coffret principal'));
  });
  await parle('Avec le petit plus, on ajoute un tableau divisionnaire, dans un garage par exemple.', async () => {
    rien();
    await survoler(o.plusTD());
    await bulle(o.plusTD(), 'Un deuxième tableau', 'droite', 60);
  });
  await parle('Dans le plan, c’est pareil, mais avec les étages. Ils sont en bas : le rez-de-chaussée, et l’étage.', async () => {
    rien();
    await clic(onglet('Plan de position'));
    await toutVoir();
    await cadre(await groupe('.pages-plan button'), 2);
    await survoler(page.locator('.pages-plan button').nth(0));
    await attendre(0.6);
    await clic(page.locator('.pages-plan button').nth(1));
    await toutVoir();
  });

  chapitre('Ouvrir, enregistrer et régler');
  await parle('Revenons au document. C’est ici qu’on commence un nouveau dossier, qu’on l’ouvre, et qu’on l’enregistre.', async () => {
    rien();
    await clic(onglet('Document'));
    await zoom([10, 44, 420, 60], 950);
    await cadre(await groupe('.barre-boutons .gros-bouton', 0, 3), 0);
  });
  await parle('Le logiciel sait aussi ouvrir vos anciens fichiers Trikker, et ceux d’Eendraadschema.', async () => {
    rien();
    await survoler(bouton('Ouvrir'));
    await bulle(bouton('Ouvrir'), 'Aussi les fichiers .trik et .eds', 'bas', 70);
  });
  await parle('Et dans configuration, vous mettez vos réglages. Votre entreprise, votre logo, vos valeurs habituelles.', async () => {
    rien();
    await clic(bouton('Configuration'));
    large();
    await attendre(0.6);
    await clic(page.locator('.fenetre, [role=dialog]').getByRole('button', { name: 'Installateur', exact: true }).first());
    await photo('configuration');
  });
  await parle('La langue se choisit ici aussi : français, néerlandais, ou allemand.', async () => {
    await clic(page.locator('.fenetre, [role=dialog]').getByRole('button', { name: 'Langue', exact: true }).first());
    await photo('langue');
  });
  await parle('Et la sauvegarde automatique est là. Si l’ordinateur s’éteint d’un coup, vous retrouvez votre travail.', async () => {
    await clic(
      page
        .locator('.fenetre, [role=dialog]')
        .getByRole('button', { name: /^Sauvegardes/ })
        .first(),
    );
    await photo('sauvegardes');
  });

  chapitre('Les guides et les exemples');
  await parle('Une dernière chose. Dans extra, vous avez des guides écrits, avec des images.', async () => {
    await touche('Escape');
    await clic(onglet('Extra'));
    await verifier('la configuration est fermée', () => !document.querySelector('[role=dialog]'));
  });
  await parle(
    'Et la maison de Monsieur Dupont, vous pouvez l’ouvrir, et fouiller dedans. Votre dossier à vous est mis de côté.',
    async () => {
      await clic(page.getByRole('button', { name: /Maison Dupont, premier/ }).first());
      await photo('guide');
    },
  );
  await parle('Voilà pour le tour de l’écran.', async () => {
    await clic(onglet('Schéma unifilaire'));
    await toutVoir();
  });
  await parle('Dans la prochaine vidéo, on remplit le document. Et après, on dessine cette maison, depuis le début. À tout de suite.');
}
