// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
export const VIDEO = {
  titre: 'UniPos Plan, vidéo 4 : les circuits (prises, lampes, appareils)',
  montrer: [
    'Construire un circuit pas à pas : disjoncteur, câble, prises. Puis l’éclairage simple et à deux endroits, et un appareil sur son propre circuit.',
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
    ouvrirDossier,
    prendre,
    point,
    poser,
    valeur,
    remplir,
    choisir,
    combien,
    element,
    branche,
  } = o;
  const D = 'Disjoncteurs et différentiels';
  const PR = 'Prises';
  const IN = 'Interrupteurs et boutons-poussoirs';
  await ouvrir(suite('dupont-03'), 'schema');
  await toutVoir();

  await parle('Bonjour. La dernière fois, on a mis le compteur, le coffret, et les différentiels.');
  await parle('Aujourd’hui, on ajoute les circuits. Un circuit, c’est toujours la même chose.');
  await parle('Un disjoncteur, puis un câble, puis ce qu’il y a au bout. Des prises, des lampes, ou un appareil.');

  chapitre('Un circuit de prises, pas à pas');
  await parle('On commence par les prises du séjour. Il me faut un disjoncteur de 20 A.', async () => {
    await categorie(D);
    await ouvrirDossier('Tous les disjoncteurs');
    await zoom([0, 100, 560, 500], 1150);
  });
  await parle('Je le choisis dans la liste. Et je le place derrière le premier 30 mA.', async () => {
    await clic(element('Disjoncteur 20 A'));
    large();
    await clic(await point('differentiel:30', { enieme: 0 }), { apres: 0.6 });
    await touche('Escape');
    await verifier('un disjoncteur de 20 A', (await combien({ type: 'disjoncteur', calibre: 20 })) === 1);
  });
  await parle('Il a reçu une lettre : A. C’est le nom du circuit. Le suivant sera B, puis C. C’est automatique.', async () => {
    await toutVoir();
    const d = await noeud({ type: 'disjoncteur' });
    await zoom(d, 800);
    await bulle(d, 'Circuit A', 'gauche', 70);
  });
  await parle('Ensuite, le câble. Dans câbles et boîtes, vous avez un petit cadre pour choisir votre câble.', async () => {
    rien();
    large();
    await categorie('Câbles et boîtes');
    await zoom([0, 100, 400, 460], 1000);
    await cadre(page.locator('.palette-reglages'), 4);
    await photo('cable');
  });
  await parle('D’abord, comment il est posé. Encastré dans le mur, sous tube, ou apparent.', async () => {
    rien();
    const s = page.locator('.palette-reglages select').nth(0);
    await choisir(s, await s.locator('option').evaluateAll((l) => l.find((x) => x.textContent.trim() === 'Encastré').value));
  });
  await parle('Puis le type : XVB.', async () => {
    const s = page.locator('.palette-reglages select').nth(1);
    await choisir(s, await s.locator('option').evaluateAll((l) => l.find((x) => x.textContent.trim() === 'XVB').value));
  });
  await parle('Et la taille : 3G2,5. Trois fils, dont la terre, de deux millimètres carrés et demi.', async () => {
    await survoler(page.locator('.palette-reglages select').nth(2));
    await attendre(0.6);
    await survoler(page.locator('.palette-reglages select').nth(3));
    await photo('cable2');
  });
  await parle('Je clique sur le dessin, puis sur le point orange, au-dessus du disjoncteur.', async () => {
    await clic(element('Câble XVB 3G2,5 encastré'));
    large();
    await clic(await point('disjoncteur'), { apres: 0.6 });
    await touche('Escape');
    await toutVoir();
  });
  await parle('Et maintenant, les prises. Je prends une prise.', async () => {
    await categorie(PR);
    await clic(element('Prise'));
  });
  await parle('Un clic, une prise. Je garde le symbole en main : encore un clic, une deuxième. Et une troisième.', async () => {
    for (const n of [1, 2, 3]) {
      await clic(await point('cable', { circuit: 'dernier' }), { apres: 0.7 });
      await verifier(`${n} prises`, (await combien({ type: 'prise' })) === n);
    }
    await photo('prises');
  });
  await parle('Quand j’ai fini, j’appuie sur la touche échap.', async () => {
    await touche('Escape');
    await toutVoir();
  });
  await parle('Regardez : elles sont numérotées. Prise 1, prise 2, prise 3. Ce sont A1, A2, et A3.', async () => {
    await zoom(await noeud({ type: 'prise' }, 1), 700);
    await cadre(await noeud({ type: 'prise' }, 0), 8);
    await attendre(0.8);
    await cadre(await noeud({ type: 'prise' }, 1), 8);
    await attendre(0.8);
    await cadre(await noeud({ type: 'prise' }, 2), 8);
  });

  chapitre('Une prise double');
  await parle('Et si je veux une prise double ? À côté de la prise, il y a une petite flèche.', async () => {
    rien();
    large();
    await categorie(PR);
    await zoom([0, 100, 400, 400], 1000);
    await survoler(page.locator('.palette button[aria-label="Variantes : Prise"]').first());
    await bulle(page.locator('.palette button[aria-label="Variantes : Prise"]').first(), 'Les autres modèles', 'droite', 50);
  });
  await parle('Elle ouvre tous les autres modèles : double, triple, sans terre.', async () => {
    rien();
    await clic(page.locator('.palette button[aria-label="Variantes : Prise"]').first());
    await attendre(0.5);
    await photo('variantes');
  });
  await parle('Je prends la double, et je la pose après les autres.', async () => {
    await clic(element('Prise double'));
    large();
    await clic(await point('cable', { circuit: 'dernier' }), { apres: 0.6 });
    await touche('Escape');
    await verifier('4 prises', (await combien({ type: 'prise' })) === 4);
  });

  chapitre('Donner un nom au circuit');
  await parle('Donnons un nom à ce circuit. Je clique sur le disjoncteur, et à droite, j’écris : prises séjour.', async () => {
    await clic(await noeud({ type: 'disjoncteur' }));
    await zoom(champ('Nom du circuit'), 1000);
    await remplir(champ('Nom du circuit').locator('input').first(), 'Prises séjour');
    await touche('Enter');
  });
  await parle(
    'Le nom s’écrit au-dessus du circuit. Et vous le retrouverez partout : sur le plan, dans la liste, sur les étiquettes.',
    async () => {
      large();
      await touche('Escape');
      await toutVoir();
      await zoom(await branche('Prises séjour'), 900);
      await photo('nom');
    },
  );

  chapitre('Un circuit tout fait : l’éclairage');
  await parle('Bon. Pour chaque circuit, on ne va pas refaire toutes ces étapes. Il y a plus rapide.', async () => {
    large();
  });
  await parle('Dans disjoncteurs et différentiels, ouvrez circuits tout faits. Je prends l’éclairage.', async () => {
    await categorie(D);
    await ouvrirDossier('Circuits tout faits');
    await zoom([0, 100, 560, 420], 1100);
    await attendre(0.4);
    await survoler(element("Circuit d'éclairage (16 A)"));
    await photo('toutfait');
  });
  await parle(
    'Je le pose à côté du circuit A. Le disjoncteur de 16 A, le câble en 1,5, et même un interrupteur avec sa lampe : tout est là.',
    async () => {
      await clic(element("Circuit d'éclairage (16 A)"));
      large();
      await clic(await point('differentiel:30', { enieme: 0 }), { apres: 0.6 });
      await touche('Escape');
      await toutVoir();
      await verifier('deux circuits', (await combien({ type: 'disjoncteur' })) === 2);
      await photo('eclairage');
    },
  );
  await parle('Et pour ajouter une deuxième lampe ? D’abord, un interrupteur, sur le câble.', async () => {
    await prendre('Interrupteur unipolaire', { cat: IN });
    await clic(await point('cable', { circuit: 'dernier' }), { apres: 0.5 });
    await touche('Escape');
  });
  await parle('L’interrupteur est là. Et maintenant, la lampe, juste après lui. Elle s’appelle point lumineux.', async () => {
    await prendre('Point lumineux', { cat: 'Éclairage' });
    await clic(await point('interrupteur', { circuit: 'dernier' }), { apres: 0.5 });
    await touche('Escape');
    await toutVoir();
    await zoom(await noeud({ type: 'point-lumineux' }, 1), 800);
    await photo('lampe');
  });
  await parle('L’interrupteur et sa lampe forment un seul point. Ils portent le même numéro.', async () => {
    await cadre(await noeud({ type: 'interrupteur' }, 1), 6);
    await cadre(await noeud({ type: 'point-lumineux' }, 1), 6);
  });

  chapitre('Une lampe commandée de deux endroits');
  await parle('Dans le hall, Monsieur Dupont veut allumer la lampe de deux endroits. En Belgique, on dit un 2D.', async () => {
    rien();
    large();
  });
  await parle('Il y a un raccourci pour ça. Dans interrupteurs, ouvrez raccourcis avec une lampe.', async () => {
    await categorie(IN);
    await ouvrirDossier('Raccourcis (avec une lampe)');
    await zoom([0, 100, 560, 420], 1100);
    await photo('raccourcis');
  });
  await parle('2D pour deux endroits, 3D pour trois, 4D pour quatre. Et le double allumage, avec ses deux lampes.', async () => {
    for (const n of [
      '2D avec une lampe (2 endroits)',
      '3D avec une lampe (3 endroits)',
      '4D avec une lampe (4 endroits)',
      'Double allumage avec deux lampes',
    ]) {
      await survoler(element(n));
      await attendre(0.5);
    }
  });
  await parle('Je prends le 2D, et je le pose sur le câble de l’éclairage.', async () => {
    await clic(element('2D avec une lampe (2 endroits)'));
    large();
    await clic(await point('cable', { circuit: 'dernier' }), { apres: 0.6 });
    await touche('Escape');
    await toutVoir();
    await verifier('trois lampes', (await combien({ type: 'point-lumineux' })) === 3);
  });
  await parle('Tout est venu d’un coup : les deux interrupteurs, et la lampe.', async () => {
    await zoom(await noeud({ type: 'point-lumineux' }, 2), 800);
    await photo('2d');
  });

  chapitre('Un appareil sur son propre circuit');
  await parle('Et pour finir, un appareil. Le lave-linge, par exemple. Lui, il a son circuit rien que pour lui.', async () => {
    large();
    await categorie('Appareils');
    await ouvrirDossier('Circuits tout faits');
    await zoom([0, 100, 560, 500], 1150);
    await photo('appareils');
  });
  await parle('Il est déjà prêt : le disjoncteur, le câble, et la machine. Je le mets derrière le deuxième 30 mA.', async () => {
    await clic(element('Circuit lave-linge (20 A)'));
    large();
    await clic(await point('differentiel:30', { enieme: -1 }), { apres: 0.6 });
    await touche('Escape');
    await toutVoir();
  });
  await parle('Et pareil pour le four.', async () => {
    await poser('Circuit four (20 A)', 'differentiel:30', { cat: 'Appareils', dossier: 'Circuits tout faits', enieme: -1 });
    await touche('Escape');
    await toutVoir();
    await verifier('quatre circuits', (await combien({ type: 'disjoncteur' })) === 4);
  });
  await parle('Et si l’appareil se branche dans une prise, comme un lave-vaisselle ? Je prends d’abord un circuit de prises.', async () => {
    await poser('Circuit de prises (20 A)', 'differentiel:30', { cat: D, dossier: 'Circuits tout faits', enieme: -1 });
    await touche('Escape');
    await toutVoir();
    await verifier('cinq circuits', (await combien({ type: 'disjoncteur' })) === 5);
  });
  await parle('Puis je pose l’appareil juste derrière la prise.', async () => {
    await categorie('Appareils');
    await clic(page.locator('.palette button[aria-label="Variantes : Cuisinière, taque"]').first());
    await clic(element('Lave-vaisselle'));
    await clic(await point('prise', { circuit: 'dernier' }), { apres: 0.6 });
    await touche('Escape');
    await toutVoir();
    await photo('fin');
  });
  await parle('Vous voyez le petit fil ondulé ? Ça veut dire que l’appareil est branché dans la prise.', async () => {
    const b = await noeud({ type: 'disjoncteur' }, 4);
    await zoom([b[0], b[1] - 130, 140, 100], 700);
    await photo('ondule');
  });
  await parle('Et voilà. Cinq circuits, en quelques minutes.', async () => {
    large();
    await sauver('dupont-04');
  });
  await parle('Dans la prochaine vidéo, je vous montre comment aller encore plus vite, et comment tout modifier.');
}
