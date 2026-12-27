// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
export const VIDEO = {
  titre: 'UniPos Plan, vidéo 12 : la domotique sans bus, avec ou sans relais, et sans fil',
  montrer: [
    'Les boutons-poussoirs câblés directement jusqu’au tableau, avec un relais ou sans relais, le variateur, les volets, un bouton qui commande une lampe d’un autre circuit, et la domotique sans fil.',
  ],
};

export async function scenario(o) {
  const {
    page,
    parle,
    chapitre,
    zoom,
    large,
    cadre,
    bulle,
    rien,
    clic,
    onglet,
    photo,
    ouvrir,
    suite,
    toutVoir,
    touche,
    noeud,
    point,
    prendre,
    poser,
    categorie,
    ouvrirDossier,
    element,
    attendre,
    survoler,
  } = o;
  const LIGNES = { cat: 'Domotique', dossier: 'Lignes toutes faites' };
  const E = { circuit: 'Éclairage domotique' };
  const lacher = async () => {
    await touche('Escape', 0.1);
    await touche('Escape', 0.1);
  };
  const vers = (...zones) => {
    const x = Math.min(...zones.map((z) => z[0]));
    const y = Math.min(...zones.map((z) => z[1]));
    return [x, y, Math.max(...zones.map((z) => z[0] + z[2])) - x, Math.max(...zones.map((z) => z[1] + z[3])) - y];
  };
  const menu = page.locator('.menu-rapide');
  const bp = (i) => noeud({ type: 'bouton-poussoir' }, i);
  const lampe = (i) => noeud({ type: 'point-lumineux' }, i);
  const ligne = async (nom) => {
    await prendre(nom, LIGNES);
    await clic(await point('module', E), { apres: 0.4 });
    await lacher();
    await toutVoir();
  };
  await ouvrir('src/guides/exemples/domotique-une-carte.unipos', 'schema');
  await toutVoir();

  await parle('Bonjour. Dans la vidéo précédente, tous les boutons étaient sur un même câble, le bus.', async () => {
    await zoom(vers(await bp(0), await bp(8)), 640);
    await cadre(vers(await bp(0), await bp(8)), 8);
  });
  await parle(
    'Mais il y a une autre façon de faire. Chaque bouton a son propre câble, qui revient au tableau. C’est ce qu’on va dessiner aujourd’hui.',
    async () => {
      await attendre(3.5);
      rien();
      large();
      await ouvrir(suite('dupont-03'), 'schema');
      await toutVoir();
    },
  );

  chapitre('Le module');
  await parle('Je pars encore d’un tableau vide. Domotique, circuits tout faits, et le circuit des sorties domotiques.', async () => {
    await categorie('Domotique');
    await ouvrirDossier('Circuits tout faits');
    await attendre(0.8);
    await poser('Circuit des sorties domotiques (16 A)', 'differentiel:30', {
      cat: 'Domotique',
      dossier: 'Circuits tout faits',
      enieme: 0,
    });
    await lacher();
    await toutVoir();
    await photo('module');
  });
  await parle('On a le module, et une lampe. Chaque ligne qui part du module, c’est une sortie.', async () => {
    await zoom(vers(await noeud({ type: 'module' }), await lampe(0)), 560);
  });

  chapitre('Avec un relais');
  await parle(
    'Regardez ce dossier : lignes toutes faites. Bouton-poussoir, relais, point lumineux. Je la pose sur le module.',
    async () => {
      large();
      await categorie('Domotique');
      await ouvrirDossier('Lignes toutes faites');
      await attendre(0.6);
      await photo('lignes');
      await ligne('Ligne : bouton-poussoir → relais → point lumineux');
      await photo('relais');
    },
  );
  await parle('On lit de gauche à droite. J’appuie sur le bouton. Le relais se ferme. La lampe s’allume.', async () => {
    const z = vers(await bp(0), await noeud({ type: 'relais' }), await lampe(1));
    await zoom(z, 480);
    await cadre(await bp(0), 5);
    await attendre(1.6);
    await cadre(await noeud({ type: 'relais' }), 5);
    await attendre(1.3);
    await cadre(await lampe(1), 5);
    await photo('lecture');
  });
  await parle('Deux boutons pour la même lampe ? Il y a la ligne avec deux boutons-poussoirs.', async () => {
    rien();
    large();
    await ligne('Ligne : 2 boutons-poussoirs → relais → point lumineux');
    await zoom(vers(await bp(1), await bp(2), await lampe(2)), 480);
    await photo('deux');
  });

  chapitre('Sans relais');
  await parle(
    'Si votre module a déjà ses relais à l’intérieur, vous ne les dessinez pas. Je mets juste un bouton sur le module.',
    async () => {
      large();
      await prendre('Bouton-poussoir', { cat: 'Domotique' });
      await clic(await point('module', E), { apres: 0.4 });
      await lacher();
    },
  );
  await parle('Puis une lampe, derrière le bouton. Un bouton, une lampe. C’est tout.', async () => {
    await prendre('Point lumineux', { cat: 'Éclairage' });
    await clic(await point('bouton-poussoir', E), { apres: 0.4 });
    await lacher();
    await toutVoir();
    await zoom(vers(await bp(-1), await lampe(-1)), 480);
    await cadre(vers(await bp(-1), await lampe(-1)), 6);
    await photo('sans');
  });

  chapitre('Varier la lumière');
  await parle(
    'Pour varier la lumière, il y a aussi une ligne toute prête. Le bouton a un petit triangle, et le relais devient un variateur.',
    async () => {
      rien();
      large();
      await ligne('Ligne : bouton-poussoir variateur → variateur → point lumineux');
      await zoom(await noeud({ genre: 'variateur' }), 480);
      await photo('variateur');
    },
  );

  chapitre('Les volets');
  await parle('Et les volets ? Le bouton pour volets a deux contacts : un pour monter, un pour descendre.', async () => {
    large();
    await categorie('Domotique');
    await clic(page.locator('.palette button[aria-label="Variantes : Bouton-poussoir"]').first(), { apres: 0.4 });
    await clic(element('Bouton-poussoir pour volets'), { apres: 0.2 });
    await clic(await point('module', E), { apres: 0.4 });
    await lacher();
  });
  await parle('Et derrière lui, le moteur du volet.', async () => {
    await prendre('Moteur', { cat: 'Appareils' });
    await clic(await point('bouton-poussoir', E), { apres: 0.4 });
    await lacher();
    await toutVoir();
    await zoom(await noeud({ type: 'moteur' }), 480);
    await cadre(vers(await bp(-1), await noeud({ type: 'moteur' })), 6);
    await photo('volet');
  });

  chapitre('Une lampe d’un autre circuit');
  await parle('Maintenant, un cas qu’on voit souvent. Pas de module du tout. Un bouton, et une lampe un peu plus loin.', async () => {
    rien();
    large();
    await poser("Circuit d'éclairage (16 A)", 'differentiel:30', {
      cat: 'Disjoncteurs et différentiels',
      dossier: 'Circuits tout faits',
      enieme: 1,
    });
    await lacher();
    await prendre('Point lumineux', { cat: 'Éclairage' });
    await clic(await point('cable'), { apres: 0.3 });
    await lacher();
    await prendre('Bouton-poussoir', { cat: 'Domotique' });
    await clic(await point('cable'), { apres: 0.3 });
    await lacher();
    await toutVoir();
    await photo('autre');
  });
  await parle('Même geste que la dernière fois. Clic droit sur le bouton, ce bouton commande, et je coche la lampe B2.', async () => {
    await clic(await bp(-1), { droit: true, apres: 0.5 });
    await zoom(menu.getByRole('button', { name: /^Domotique : ce bouton commande/ }), 700);
    await clic(menu.getByRole('button', { name: /^Domotique : ce bouton commande/ }), { apres: 0.5 });
    await clic(menu.getByLabel(/B2$/).first(), { apres: 0.6 });
    await photo('choix');
  });
  await parle(
    'Comme il n’y a pas de module, il propose autre chose. Sans télérupteur, télérupteur côté lampe, ou télérupteur côté bouton.',
    async () => {
      const x = await menu
        .getByText(/^Sans télérupteur/)
        .first()
        .boundingBox();
      const y = await menu
        .getByText(/^Télérupteur côté bouton/)
        .first()
        .boundingBox();
      await cadre(vers([x.x, x.y, x.width, x.height], [y.x, y.y, y.width, y.height]), 5);
    },
  );
  await parle('Je prends côté lampe. Le télérupteur vient se mettre devant elle.', async () => {
    rien();
    await clic(menu.getByText(/^Télérupteur côté lampe/).first(), { apres: 0.6 });
    await lacher();
    large();
    await toutVoir();
    await zoom(await noeud({ genre: 'telerupteur' }), 520);
    await photo('telerupteur');
  });

  chapitre('Le sans-fil');
  await parle(
    'Et la domotique sans fil ? Là, le bouton n’a même plus de câble. C’est souvent un bouton à pile, collé au mur.',
    async () => {
      large();
      await toutVoir();
    },
  );
  await parle(
    'Il a son propre symbole, celui du règlement. Dans domotique, tout en bas, les variantes de l’unité de commande. Commande sans fil.',
    async () => {
      await categorie('Domotique');
      const v = page.locator('.palette button[aria-label="Variantes : Unité de commande"]').first();
      await v.evaluate((e) => e.scrollIntoView({ block: 'center' }));
      await attendre(0.3);
      await clic(v, { apres: 0.5 });
      await zoom(element('Commande sans fil'), 800);
      await survoler(element('Commande sans fil'));
      await cadre(element('Commande sans fil'), 0);
      await photo('sansfil');
    },
  );
  await parle('Je le pose sur le module, et je mets sa lampe derrière. Comme pour un vrai bouton.', async () => {
    rien();
    await clic(element('Commande sans fil'), { apres: 0.2 });
    large();
    await clic(await point('module', E), { apres: 0.4 });
    await lacher();
    await prendre('Point lumineux', { cat: 'Éclairage' });
    await clic(await point('unite-commande', E), { apres: 0.4 });
    await lacher();
    await toutVoir();
    await zoom(vers(await noeud({ type: 'unite-commande' }), await lampe(5)), 480);
    await photo('sansfil2');
  });
  await parle('Le grand carré, c’est la commande. Et le petit signe, en haut, dit comment elle marche. Ici, sans fil.', async () => {
    await bulle(await noeud({ type: 'unite-commande' }), 'Sans fil', 'gauche', 50);
    await photo('sansfil3');
  });

  chapitre('Laquelle choisir ?');
  await parle(
    'Alors, laquelle choisir ? Celle qui est vraiment dans la maison. Le schéma doit montrer ce qui est installé, rien d’autre.',
    async () => {
      rien();
      large();
      await toutVoir();
      await photo('fin');
    },
  );
  await parle(
    'Un bus, des câbles séparés, des relais ou pas, du sans-fil. Vous pouvez même tout mélanger dans le même dossier.',
    async () => {
      await zoom(vers(await noeud({ type: 'module' }), await noeud({ type: 'unite-commande' })), 640);
      await attendre(1.6);
      await cadre(await noeud({ type: 'relais' }), 5);
      await attendre(1);
      await cadre(await noeud({ type: 'unite-commande' }), 5);
    },
  );
  await parle('Et sur le plan, chaque bouton prend le nom de ce qu’il commande. Comme on l’a vu la dernière fois.', async () => {
    rien();
    large();
    await ouvrir('src/guides/exemples/domotique-plan.unipos', 'plan');
    await toutVoir();
    await attendre(0.6);
    await zoom([60, 560, 420, 236], 760);
    await photo('plan');
  });
  await parle(
    'Dans la prochaine vidéo, on parle du matériel. Combien de câble, combien de prises, combien de boîtes. Le logiciel compte pour vous. À tout de suite.',
    async () => {
      large();
      await clic(onglet('Matériel'), { apres: 0.5 });
    },
  );
}
