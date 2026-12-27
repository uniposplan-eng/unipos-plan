// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
export const VIDEO = {
  // Vues plus larges : « tu zoomes de trop, on ne voit pas bien ce que tu montres » (25/12/2026).
  largeur: 1250,
  titre: 'UniPos Plan, vidéo 16 : toute la bibliothèque, case par case',
  montrer: [
    'Où se trouve chaque symbole : compteur et coffrets, protections, câbles et boîtes, prises, interrupteurs, éclairage, relais, appareils, sonnerie et parlophone. Comment chercher, et comment changer l’affichage.',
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
    photo,
    ouvrir,
    suite,
    toutVoir,
    touche,
    remplir,
    noeud,
    categorie,
    ouvrirDossier,
    element,
    rail,
    bouton,
  } = o;
  const PROTECTIONS = 'Disjoncteurs et différentiels';
  const RELAIS = 'Relais, télérupteurs et détecteurs';
  const INTERS = 'Interrupteurs et boutons-poussoirs';
  /** Ouvre une case de la bibliothèque et rapproche l'image. */
  const ouvre = async (nom) => {
    rien();
    await categorie(nom);
    await zoom([0, 108, 640, 360], 760);
  };
  /** Ouvre les variantes d'un symbole (la petite flèche à sa droite). */
  const variantes = async (nom) => {
    const f = page.locator(`.palette button[aria-label="Variantes : ${nom}"]`).first();
    await f.evaluate((e) => e.scrollIntoView({ block: 'nearest' }));
    await clic(f, { apres: 0.4 });
  };
  const montre = async (nom, duree = 0.9) => {
    const e = element(nom);
    await e.evaluate((x) => x.scrollIntoView({ block: 'nearest' }));
    await survoler(e);
    await attendre(duree);
  };
  await ouvrir(suite('dupont-10'), 'schema');
  await toutVoir();

  await parle(
    'Bonjour. À gauche de l’écran, il y a la bibliothèque. Tout ce que vous pouvez dessiner est là. On va l’ouvrir, case par case.',
    async () => {
      await zoom([0, 108, 640, 360], 900);
      const a = await rail('Rechercher un élément').boundingBox();
      const b = await rail('Symboles copiés').boundingBox();
      await cadre([a.x, a.y, a.width, b.y + b.height - a.y], 3);
    },
  );
  await parle(
    'Si vous restez un instant sur un symbole, une carte s’ouvre. Elle vous dit ce que c’est, et si c’est un symbole du règlement.',
    async () => {
      await ouvre('Prises');
      await survoler(element('Prise'));
      await attendre(2.5);
      await photo('carte');
    },
  );

  chapitre('Compteur, coffrets et terre');
  await parle('La première case : le compteur, les coffrets, et la terre.', async () => {
    await ouvre('Compteur, coffrets et terre');
    await photo('compteur');
  });
  await parle(
    'Le jeu de barres sert à répartir le courant, dans un gros tableau. Et en bas, la nature du courant : monophasé, triphasé, ou continu.',
    async () => {
      await montre('Jeu de barres 4P 125 A', 2);
      await variantes('Nature du courant');
      await zoom(page.locator('.palette-variantes').first(), 760);
      await photo('nature');
    },
  );

  chapitre('Les protections');
  await parle(
    'La deuxième case, vous la connaissez : les disjoncteurs, et les différentiels. Mais tout en bas, il y a aussi les fusibles, les sectionneurs, et les parafoudres.',
    async () => {
      await ouvre(PROTECTIONS);
      await attendre(3);
      const d = o.dossier('Fusibles, sectionneurs');
      await d.evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'smooth' }));
      await attendre(0.6);
      await ouvrirDossier('Fusibles, sectionneurs');
      await zoom(page.locator('.palette-variantes').first(), 1100);
      await photo('fusibles');
    },
  );

  chapitre('Les câbles et les boîtes');
  await parle(
    'Les câbles. Et en dessous, les boîtes. Dans une boîte de dérivation, un câble se sépare en deux. La boîte de connexion, c’est pour raccorder un appareil sans prise.',
    async () => {
      await ouvre('Câbles et boîtes');
      await attendre(1.6);
      await montre('Boîte de dérivation', 1);
      await variantes('Boîte de dérivation');
      await zoom(element('Boîte de connexion'), 760);
      await attendre(1);
      await montre('Boîte de connexion');
      await photo('boites');
    },
  );

  chapitre('Les prises');
  await parle('Les prises. Simple, double, triple. Avec la terre, ou sans.', async () => {
    await ouvre('Prises');
    await variantes('Prise');
    await photo('prises');
  });
  await parle(
    'Et les prises spéciales. Une prise étanche, pour dehors. En triphasé, pour l’atelier. Avec un interrupteur, ou avec USB.',
    async () => {
      await variantes('Prise hermétique');
      await zoom(page.locator('.palette-variantes').first(), 1150);
      await photo('speciales');
      await montre('Prise triphasée tétra (3P+N+T)', 0.6);
      await montre('Prise USB');
    },
  );

  chapitre('Les interrupteurs');
  await parle(
    'Les interrupteurs. Le simple. Le va-et-vient, quand on allume à deux endroits. Le permutateur, à partir de trois. Et le double allumage.',
    async () => {
      await ouvre(INTERS);
      await attendre(0.8);
      await variantes('Va-et-vient');
      await zoom(page.locator('.palette-variantes').first(), 760);
      await montre('Va-et-vient', 1);
      await montre('Permutateur', 1);
      await montre('Double allumage');
      await photo('inters');
    },
  );
  await parle(
    'Il y a aussi le variateur, pour régler la lumière. L’interrupteur pour les volets. Et ceux avec une lampe témoin.',
    async () => {
      await variantes('Gradateur (variateur)');
      await zoom([0, 200, 640, 360], 800);
      await montre('Interrupteur pour volets', 0.8);
      await variantes('Interrupteur à lampe témoin');
      await photo('inters2');
    },
  );

  chapitre('L’éclairage');
  await parle('Les lampes. Au plafond, au mur, ou avec un détecteur dedans. Les spots, les tubes, les rubans à LED.', async () => {
    await ouvre('Éclairage');
    await variantes('Point lumineux');
    await montre('Applique murale', 0.6);
    await variantes('Spot');
    await photo('lampes');
    await variantes('LED');
  });
  await parle('Et l’éclairage de sécurité. Le bloc autonome, c’est celui qui s’allume quand le courant est coupé.', async () => {
    await variantes('Éclairage de sécurité');
    const e = element("Bloc autonome d'éclairage de sécurité");
    await zoom(e, 760);
    await cadre(e, 0);
    await photo('secours');
  });

  chapitre('Relais, domotique, photovoltaïque');
  await parle('Les relais, les télérupteurs, les détecteurs : pour eux, il y a une vidéo entière.', async () => {
    await ouvre(RELAIS);
  });
  await parle('Même chose pour la domotique. Et pour les panneaux solaires, avec les batteries.', async () => {
    await ouvre('Domotique');
    await attendre(1);
    await ouvre('Sources et photovoltaïque');
  });

  chapitre('Les appareils');
  await parle(
    'Les appareils. La cuisine, la lessive, le chauffage, l’eau chaude. Pour la chaudière, vous choisissez : gaz, mazout, électrique.',
    async () => {
      await ouvre('Appareils');
      await attendre(2.2);
      await variantes('Chaudière');
      await zoom(page.locator('.palette-variantes').first(), 860);
      await photo('chaudiere');
    },
  );
  await parle('Et si votre appareil n’y est pas ? Prenez : appareil, général. Je le pose, ici.', async () => {
    const e = element('Appareil (général)');
    await e.evaluate((x) => x.scrollIntoView({ block: 'center' }));
    await attendre(0.3);
    await zoom(e, 760);
    await cadre(e, 0);
    await photo('general');
    await attendre(0.8);
    rien();
    large();
    await o.poser('Appareil (général)', 'cable', { enieme: 4, cat: 'Appareils' });
    await touche('Escape', 0.2);
  });
  await parle(
    'Et à droite, je choisis son nom. La liste est longue : climatisation, ascenseur, porte de garage. Moi, je mets : store.',
    async () => {
      await clic(await noeud({ type: 'appareil', genre: 'general' }, -1), { apres: 0.5 });
      const b = page.getByRole('button', { name: 'Store', exact: true }).filter({ visible: true }).first();
      await b.evaluate((x) => x.scrollIntoView({ block: 'center' }));
      await attendre(0.3);
      await zoom(b, 700);
      await photo('noms');
      await attendre(3.5);
      await clic(b, { apres: 0.8 });
      await zoom(await noeud({ type: 'appareil', genre: 'general' }, -1), 620);
      await photo('store');
    },
  );

  chapitre('Sonnerie et parlophone');
  await parle(
    'La sonnerie, avec son petit transformateur. Le parlophone. La gâche, qui ouvre la porte. Et la serrure, qui s’ouvre avec un code.',
    async () => {
      await ouvre('Sonnerie et parlophone');
      await montre('Sonnerie', 0.4);
      await montre('Transformateur de sécurité 230/24 V', 0.6);
      await montre('Parlophone', 0.6);
      await montre('Gâche électrique', 0.6);
      await variantes('Serrure');
      await photo('sonnerie');
    },
  );

  chapitre('Chercher, et garder');
  await parle('Vous ne trouvez pas ? La loupe, tout en haut. J’écris frigo. Et voilà, je l’ai trouvé.', async () => {
    await clic(rail('Rechercher un élément'), { apres: 0.3 });
    await zoom([0, 108, 640, 360], 760);
    await remplir(page.locator('.palette-recherche'), 'frigo');
    await attendre(0.6);
    await photo('frigo');
  });
  await parle('Vous connaissez déjà les symboles ? Ce bouton cache les noms. On voit plus de dessins à la fois.', async () => {
    await page.locator('.palette-recherche').fill('');
    await ouvre(INTERS);
    const b = page.locator('.palette-affichage button').last();
    await cadre(b, 3);
    await attendre(0.8);
    await clic(b, { apres: 0.8 });
    await photo('dessins');
    await attendre(1);
    await clic(page.locator('.palette-affichage button').first(), { apres: 0.3 });
  });
  await parle('Et la dernière case garde ce que vous avez copié. Vous pouvez le reposer autant de fois que vous voulez.', async () => {
    rien();
    large();
    await touche('Escape');
    await clic(await noeud({ type: 'prise' }, 0), { apres: 0.4 });
    await clic(bouton('Copier'), { apres: 0.5 });
    await touche('Escape', 0.2);
    await categorie('Symboles copiés');
    await zoom([0, 108, 640, 560], 1040);
    await bulle(rail('Symboles copiés'), 'Vos symboles copiés', 'droite', 260);
    await photo('copies');
  });
  await parle('Voilà. Maintenant, vous savez où tout se trouve. À tout de suite.', async () => {
    rien();
    large();
  });
}
