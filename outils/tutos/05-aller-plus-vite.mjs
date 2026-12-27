// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
export const VIDEO = {
  titre: 'UniPos Plan, vidéo 5 : aller plus vite et tout modifier',
  montrer: [
    'L’ajout guidé, le clic droit, copier, déplacer, effacer, écrire un texte, ranger ses propres circuits, et ajouter un tableau divisionnaire.',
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
    noeud,
    champ,
    photo,
    ouvrir,
    sauver,
    suite,
    toutVoir,
    verifier,
    touche,
    categorie,
    point,
    remplir,
    combien,
    element,
    branche,
    bouton,
    rail,
    ecrire,
  } = o;
  const guide = page.locator('.fenetre-guide');
  const rep = (n) => guide.getByRole('button', { name: n, exact: true });
  await ouvrir(suite('dupont-04'), 'schema');
  await toutVoir();

  await parle('Bonjour. On a déjà cinq circuits chez Monsieur Dupont.');
  await parle('Dans cette vidéo, je vous montre comment aller plus vite. Et surtout, comment modifier ce qui est déjà dessiné.');

  chapitre('L’ajout guidé');
  await parle('D’abord, l’ajout guidé. C’est idéal quand on débute. Le logiciel pose les questions, et vous répondez.', async () => {
    await clic(bouton('Ajout guidé'));
  });
  await parle('Je clique sur le point orange où la ligne doit commencer.', async () => {
    await clic(await point('differentiel:30', { enieme: 0 }), { apres: 0.7 });
    await zoom(guide, 1000);
  });
  await parle('Combien de pôles ? Deux.', async () => {
    await clic(rep('2 pôles'));
  });
  await parle('Combien d’ampères ? 20.', async () => {
    await clic(rep('20 A'));
  });
  await parle('Quelle courbe ? C, la plus courante. Et 3 kiloampères.', async () => {
    await clic(rep('C'));
    await attendre(1);
    await clic(rep('3 kA'));
  });
  await parle('Si vous ne savez pas, il y a même un bouton pour ça : je ne sais pas.', async () => {
    await clic(rep('Un câble'));
    await survoler(rep('Je ne sais pas'));
    await bulle(rep('Je ne sais pas'), 'On passe à la suite', 'bas', 50);
  });
  await parle('Le câble : encastré, XVB, trois conducteurs, 2,5.', async () => {
    rien();
    await clic(rep('Encastré'));
    await clic(rep('XVB'));
    await clic(rep('3 conducteurs (3G)'));
    await clic(rep('2,5 mm²'));
  });
  await parle('Et au bout ? Je mets une prise double, et encore une prise double.', async () => {
    await clic(rep('Prise double'));
    await attendre(0.4);
    await clic(rep('Prise double'));
    await photo('guide');
  });
  await parle('Poser la ligne. Et voilà, le circuit est complet.', async () => {
    await clic(rep('Poser la ligne'));
    large();
    await toutVoir();
    await verifier('six circuits', (await combien({ type: 'disjoncteur' })) === 6);
  });
  await parle('Je lui donne un nom : prises chambres.', async () => {
    await clic(await noeud({ type: 'disjoncteur' }, 2));
    await remplir(champ('Nom du circuit').locator('input').first(), 'Prises chambres');
    await touche('Enter');
    await touche('Escape');
    await toutVoir();
  });

  chapitre('Le clic droit');
  await parle('Deuxième chose à connaître : le clic droit. Faites un clic droit sur un symbole. Tous ses réglages s’ouvrent.', async () => {
    await clic(await noeud({ type: 'prise' }, 0), { droit: true, apres: 0.7 });
    await photo('droit');
  });
  await parle('Par exemple, cette prise du séjour, je la veux double. Nombre de prises : deux.', async () => {
    const b = page.locator('.menu-rapide, [role=dialog], [role=menu]').getByRole('button', { name: '2', exact: true }).first();
    await zoom(b, 850);
    await clic(b);
  });
  await parle('C’est fait. Sur une tablette, on reste appuyé avec le doigt, et c’est la même chose.', async () => {
    await touche('Escape');
    large();
    await zoom(await noeud({ type: 'prise' }, 0), 750);
    await photo('double');
  });

  chapitre('Copier un circuit entier');
  await parle('Maintenant, copier. Monsieur Dupont veut un sèche-linge, juste comme le lave-linge.', async () => {
    large();
    await clic(await noeud({ type: 'disjoncteur' }, 3));
    await zoom([1290, 110, 300, 200], 1000);
  });
  await parle('Je clique sur le disjoncteur. À droite, je choisis sélectionner toute la branche. Donc, tout le circuit.', async () => {
    const b = page.getByRole('button', { name: 'Sélectionner toute la branche qui suit' });
    await bulle(b, 'Le disjoncteur et tout ce qui suit', 'gauche', 60);
    await attendre(1.6);
    await clic(b);
  });
  await parle('Puis copier. Et je clique là où je veux le coller.', async () => {
    rien();
    large();
    await clic(bouton('Copier'), { apres: 0.8 });
    await clic(await point('differentiel:30', { enieme: -1 }), { apres: 0.6 });
    await touche('Escape');
    await toutVoir();
    await verifier('sept circuits', (await combien({ type: 'disjoncteur' })) === 7);
    await photo('colle');
  });
  await parle(
    'Le circuit entier est copié. Il reste à changer l’appareil. Clic droit, ou ses propriétés, et je choisis sèche-linge.',
    async () => {
      await clic(await noeud({ type: 'appareil', genre: 'lave-linge' }, -1));
      await photo('appareil');
      const s = page.locator('.proprietes select').first();
      await o.zoom(s, 1000);
      const v = await s.locator('option').evaluateAll((x) => x.find((e) => /sèche-linge/i.test(e.textContent))?.value);
      await o.choisir(s, v);
    },
  );
  await parle('Et voilà. Le sèche linge a son circuit.', async () => {
    await touche('Escape');
    large();
    await toutVoir();
    await zoom(await noeud({ type: 'appareil', genre: 'seche-linge' }), 800);
    await photo('seche');
  });

  chapitre('Déplacer');
  await parle('On peut aussi déplacer. Le four, je préfère l’avoir derrière le premier différentiel.', async () => {
    large();
    await clic(await noeud({ type: 'disjoncteur' }, 4));
  });
  await parle('Je clique sur son disjoncteur, puis sur déplacer. Et je choisis un nouveau point orange.', async () => {
    await clic(bouton('Déplacer'), { apres: 0.6 });
    await photo('deplacer');
    await clic(await point('differentiel:30', { enieme: 0 }), { apres: 0.7 });
    await touche('Escape');
    await toutVoir();
    await verifier('toujours sept circuits', (await combien({ type: 'disjoncteur' })) === 7);
  });
  await parle('Tout a suivi : le câble, et le four. Et les lettres se sont remises dans l’ordre, toutes seules.', async () => {
    await photo('deplace');
  });

  chapitre('Effacer');
  await parle('Pour effacer, on clique sur le symbole, et sur la touche supprimer. Cette prise, par exemple.', async () => {
    await clic(await noeud({ type: 'prise' }, 2));
    await attendre(0.7);
    await touche('Delete', 0.8);
  });
  await parle('Oups, je voulais la garder. Annuler, et elle revient.', async () => {
    const n = await combien({ type: 'prise' });
    await clic(bouton('Annuler'));
    await verifier('la prise est revenue', (await combien({ type: 'prise' })) === n + 1);
  });

  chapitre('Garder ses propres circuits');
  await parle('Vous faites souvent le même circuit ? Alors, rangez-le dans votre bibliothèque.', async () => {
    await touche('Escape');
    await toutVoir();
    await clic(await noeud({ type: 'disjoncteur' }, 2));
    await clic(page.getByRole('button', { name: 'Sélectionner toute la branche qui suit' }));
  });
  await parle('Le circuit est choisi. Je clique sur ranger, et je lui donne un nom.', async () => {
    await clic(bouton('Ranger'), { apres: 0.8 });
    const d = page.getByRole('dialog');
    await zoom(d, 1000);
    await remplir(d.getByRole('textbox').first(), 'Mes prises de chambre');
    await photo('ranger');
  });
  await parle(
    'J’ajoute. Et regardez, il est maintenant dans les circuits tout faits. Vous l’aurez dans tous vos prochains dossiers.',
    async () => {
      await clic(page.getByRole('dialog').getByRole('button', { name: 'Ajouter', exact: true }));
      large();
      await touche('Escape');
      await categorie('Disjoncteurs et différentiels');
      await o.ouvrirDossier('Circuits tout faits');
      const e = page.locator('.palette button').filter({ hasText: 'Mes prises de chambre' }).first();
      await survoler(e);
      await cadre(e, 2);
      await photo('range');
    },
  );

  chapitre('Un tableau divisionnaire');
  await parle('Dernière chose. Monsieur Dupont a un garage, au fond du jardin. Il lui faut un deuxième tableau.', async () => {
    rien();
    await touche('Escape');
    await categorie('Disjoncteurs et différentiels');
    await o.fermerBibliotheque();
    await toutVoir();
    await zoom(o.plusTD(), 900);
    await cadre(o.plusTD(), 0);
  });
  await parle('Je clique sur plus T D. T D, ça veut dire tableau divisionnaire.', async () => {
    await clic(o.plusTD(), { apres: 0.9 });
    large();
    rien();
    await zoom(page.getByRole('dialog'), 1000);
    await photo('td');
  });
  await parle('Je l’appelle garage. Et je dis d’où vient son courant : un nouveau disjoncteur, avec son câble.', async () => {
    const d = page.getByRole('dialog');
    await remplir(d.locator('input:not([type=radio]):not([type=checkbox])').first(), 'Garage');
    await touche('Tab', 0.1);
    await clic(d.getByText(/Un nouveau disjoncteur 40 A/));
  });
  await parle('Et je le mets dans son propre onglet. C’est plus clair quand il y a beaucoup de circuits.', async () => {
    await clic(page.getByRole('dialog').getByText(/Dans son propre onglet/));
    await attendre(0.4);
    await photo('td2');
    await clic(page.getByRole('dialog').getByRole('button', { name: 'Créer le coffret' }), { apres: 0.8 });
    large();
  });
  await parle('Voilà son onglet, avec le garage. On y ajoute des circuits, exactement comme avant.', async () => {
    await attendre(0.5);
    await cadre(await o.groupe('.coffrets button'), 0);
    await photo('garage');
  });
  await parle('Et dans le coffret principal, vous voyez le départ qui va vers le garage.', async () => {
    rien();
    await clic(page.getByRole('button', { name: 'Coffret principal', exact: true }));
    await toutVoir();
    await photo('principal');
    await sauver('dupont-05');
  });
  await parle(
    'Vous savez maintenant tout dessiner, et tout modifier. Dans la prochaine vidéo, on dessine la maison elle-même : les murs, les portes, et les pièces.',
  );
}
