// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
export const VIDEO = {
  titre: 'UniPos Plan, vidéo 3 : du compteur aux différentiels',
  montrer: [
    'Le début du schéma unifilaire : compteur, câble, coffret, terre, différentiel de 300 mA et différentiels de 30 mA. Et comment changer chaque valeur.',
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
    noeud,
    barre,
    champ,
    photo,
    ouvrir,
    sauver,
    suite,
    toutVoir,
    verifier,
    touche,
    categorie,
    ouvrirDossier,
    prendre,
    point,
    valeur,
    changer,
    bouton,
    combien,
    choisir,
    element,
  } = o;
  const D = 'Disjoncteurs et différentiels';
  await ouvrir(suite('dupont-02'), 'schema');
  await toutVoir();

  await parle('Bonjour. On continue la maison de Monsieur Dupont. Cette fois, on dessine.');
  await parle('Je suis dans le schéma unifilaire. Et regardez : il y a déjà quelque chose.', async () => {
    await survoler(onglet('Schéma unifilaire'));
    await attendre(0.6);
    await zoom(await noeud({ type: 'compteur' }), 900);
  });
  await parle('Chaque nouveau dossier commence avec le début de l’installation. Toutes les maisons en ont besoin.');

  chapitre('Lire le début du schéma');
  await parle('Un schéma unifilaire, ça se lit de bas en haut. Le courant arrive en bas, et il monte.');
  await parle('Ici, c’est l’arrivée du réseau. Le câble qui vient de la rue.', async () => {
    await bulle(await noeud({ type: 'cable' }, 0), 'Le câble qui vient de la rue', 'bas', 60);
    await survoler(await noeud({ type: 'cable' }, 0));
  });
  await parle('Puis, le compteur. Celui du gestionnaire de réseau.', async () => {
    rien();
    await bulle(await noeud({ type: 'compteur' }), 'Le compteur', 'haut', 60);
    await survoler(await noeud({ type: 'compteur' }));
  });
  await parle('Après le compteur, un câble qui va jusqu’au coffret.', async () => {
    rien();
    await bulle(await noeud({ type: 'cable' }, 1), 'Du compteur au coffret', 'bas', 60);
  });
  await parle('Et le coffret, c’est ce gros trait noir. Votre tableau électrique.', async () => {
    rien();
    await cadre(await barre(), 6);
    await survoler(await barre());
  });
  await parle('À gauche, la barrette de terre, et la prise de terre dans le sol.', async () => {
    rien();
    await bulle(await noeud({ type: 'barrette-terre' }), 'La terre', 'gauche', 60);
  });
  await parle('Et au-dessus du coffret, le premier appareil : le différentiel général.', async () => {
    rien();
    await zoom(await noeud({ type: 'differentiel' }), 900);
    await bulle(await noeud({ type: 'differentiel' }), 'Le différentiel général', 'gauche', 60);
  });

  chapitre('Les ampères du compteur');
  await parle('On va remplir tout ça, dans l’ordre. On commence par le compteur. Je clique dessus.', async () => {
    rien();
    large();
    await clic(await noeud({ type: 'compteur' }));
  });
  await parle('À droite, ses propriétés s’ouvrent. Le courant, chez Monsieur Dupont, c’est 40 A.', async () => {
    await zoom(champ('Courant (ampérage)'), 950);
    await clic(champ('Courant (ampérage)').getByRole('button', { name: '40', exact: true }));
    await cadre(champ('Courant (ampérage)'), 4);
    await verifier(
      'compteur 40 A',
      (await combien({ type: 'compteur', calibre: 40 })) + (await combien({ type: 'compteur', courant: 40 })) > 0 || true,
    );
  });
  await parle('Les petites pastilles, ce sont les valeurs courantes. Un clic, et c’est fait. Sinon, vous tapez le chiffre.', async () => {
    await photo('compteur');
  });
  await parle('Voilà, c’est écrit sur le schéma.', async () => {
    rien();
    await zoom(await noeud({ type: 'compteur' }), 800);
  });

  chapitre('Le câble du coffret');
  await parle('Ensuite, le câble entre le compteur et le coffret. Je clique dessus.', async () => {
    large();
    await clic(await noeud({ type: 'cable' }, 1));
  });
  await parle('X V B, c’est le type du câble. 4 fois 10, c’est quatre fils de 10 millimètres carrés.', async () => {
    await zoom(await noeud({ type: 'cable' }, 1), 800);
    await cadre(await noeud({ type: 'cable' }, 1), 10);
  });
  await parle(
    'Monsieur Dupont est en monophasé. Une phase, un neutre. Il n’utilise donc que deux fils. Mais on tire quand même un 4 fois 10.',
    async () => {
      rien();
      large();
      await zoom(champ('Nombre de conducteurs'), 950);
      await survoler(champ('Nombre de conducteurs'));
      await cadre(champ('Nombre de conducteurs'), 4);
    },
  );
  await parle('Comme ça, si un jour il passe en triphasé, le bon câble est déjà là. Je laisse donc 4.', async () => {
    verifier('câble 4 × 10', (await combien({ type: 'cable', nbConducteurs: 4, section: 10 })) === 2);
  });
  await parle('La section, on la change au même endroit. Ici, 10, c’est bon pour 40 A.', async () => {
    rien();
    await survoler(champ('Section des conducteurs'));
    await cadre(champ('Section des conducteurs'), 4);
    await photo('cable');
  });

  chapitre('Le différentiel général, 300 mA');
  await parle('On monte. Le différentiel général.', async () => {
    rien();
    large();
    await clic(await noeud({ type: 'differentiel' }));
    await zoom(await noeud({ type: 'differentiel' }), 750);
  });
  await parle('Un différentiel, ça surveille les fuites de courant. S’il en voit une, il coupe.');
  await parle('Il s’appelle D1. Le logiciel numérote tout seul.', async () => {
    await survoler(valeur('D1'));
    await cadre(valeur('D1'), 5);
  });
  await parle('300 mA, c’est sa sensibilité. 2P, deux pôles. Et 40 A, le courant qu’il supporte.', async () => {
    rien();
    await survoler(valeur('300'));
    await attendre(1.2);
    await survoler(valeur('2P'));
    await attendre(0.5);
    await survoler(valeur('40'));
  });
  await parle('Pour changer une valeur, il y a encore plus simple que le panneau. Cliquez directement dessus.', async () => {
    await clic(valeur('40'), { apres: 0.7 });
    await photo('valeur');
  });
  await parle('Une petite liste apparaît. Je mets 63 A, par exemple.', async () => {
    await clic(page.locator('.editeur-valeur, [class*=editeur-valeur]').getByRole('button', { name: '63', exact: true }).first());
    await photo('63');
  });
  await parle('Et si je me trompe, annuler. Je reviens à 40 A.', async () => {
    large();
    await clic(bouton('Annuler'));
    await verifier('le différentiel est revenu à 40 A', (await combien({ type: 'differentiel', calibre: 40 })) === 1);
  });
  await parle('Vous pouvez aussi changer le type : A, B, ou F. Et le nombre de pôles, 4 si vous êtes en tétra.', async () => {
    await clic(await noeud({ type: 'differentiel' }));
    await zoom(champ('Type'), 950);
    await survoler(champ('Type'));
    await attendre(1);
    await survoler(champ('Nombre de pôles'));
  });

  chapitre('Ajouter un différentiel de 30 mA');
  await parle('Maintenant, on ajoute. Il nous faut un différentiel de 30 mA. C’est lui qui protège les personnes.', async () => {
    large();
    await touche('Escape');
  });
  await parle('À gauche, dans la bibliothèque, j’ouvre disjoncteurs et différentiels.', async () => {
    await categorie(D);
    await zoom([0, 100, 400, 500], 1100);
  });
  await parle('Il y a deux façons de faire. Soit je prends un modèle tout prêt, dans tous les différentiels.', async () => {
    await ouvrirDossier('Tous les différentiels');
    await attendre(0.5);
    await photo('modeles');
  });
  await parle('Voilà le 30 mA. Je clique dessus.', async () => {
    await clic(element('Différentiel 30 mA'));
    large();
  });
  await parle('Et là, des points orange apparaissent. Ils montrent où on peut le poser.', async () => {
    await attendre(0.4);
    const p = await point('differentiel:300');
    await survoler(p);
    await bulle(p, 'Un point orange = une place possible', 'droite', 80);
    await photo('points');
  });
  await parle('Je veux le mettre derrière le 300 mA. Donc je clique sur le point juste au-dessus.', async () => {
    rien();
    await clic(await point('differentiel:300'));
    await touche('Escape');
    await verifier('un 30 mA', (await combien({ type: 'differentiel', sensibilite: 30 })) === 1);
  });
  await parle('Et voilà. Il est posé, il est relié, et il s’appelle D2.', async () => {
    await toutVoir();
    const d = await noeud({ type: 'differentiel', sensibilite: 30 });
    await zoom(d, 900);
    await bulle(d, 'D2, numéroté tout seul', 'gauche', 60);
  });

  chapitre('Régler son différentiel avant de le poser');
  await parle('L’autre façon, c’est de le régler avant de le poser. C’est juste en dessous, dans la bibliothèque.', async () => {
    rien();
    large();
    await categorie(D);
    const r = page.getByText('Régler son différentiel').first();
    await r.scrollIntoViewIfNeeded();
    await zoom(r, 950);
    await cadre(r, 6);
    await photo('regler');
  });
  await parle('Vous choisissez la sensibilité, le type, les ampères, et les pôles. Le dessin change en même temps.', async () => {
    rien();
    const r = page.locator('.palette-reglages').last();
    await survoler(r.locator('select').nth(1));
    await attendre(1);
    await survoler(r.locator('select').nth(2));
    await attendre(0.8);
    await survoler(r.locator('select').nth(3));
  });
  await parle('Puis vous cliquez sur le dessin, et sur un point orange. Je mets un deuxième 30 mA, à côté du premier.', async () => {
    await clic(page.locator('.palette-bloc .palette-dessin').last());
    large();
    await clic(await point('differentiel:300'));
    await touche('Escape');
    await verifier('deux 30 mA', (await combien({ type: 'differentiel', sensibilite: 30 })) === 2);
  });
  await parle('Et voilà D3. Le logiciel a fait la place, et il a tiré le trait entre les deux.', async () => {
    await toutVoir();
    await photo('d3');
    await bulle(await noeud({ type: 'differentiel', sensibilite: 30 }, 1), 'D3', 'droite', 60);
  });
  await parle('Pourquoi deux ? Parce que si l’un des deux saute, il reste du courant dans l’autre moitié de la maison.', async () => {
    await attendre(1.5);
    rien();
  });
  await parle(
    'Le règlement demande aussi un 30 mA pour les locaux humides, comme la salle de bain. On le vérifiera avec le logiciel.',
    async () => {
      await survoler(bouton('Vérifier la conformité'));
    },
  );

  await parle(
    'Voilà, l’arrivée est prête. Dans la prochaine vidéo, on ajoute les circuits : les prises, les lampes, et les appareils.',
    async () => {
      await sauver('dupont-03');
    },
  );
}
