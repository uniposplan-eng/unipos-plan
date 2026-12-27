// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
export const VIDEO = {
  titre: 'UniPos Plan, vidéo 13 : compter le matériel et les câbles',
  montrer: [
    'L’onglet Matériel : les tiroirs, le coffret, les longueurs de câble mesurées sur le plan, corriger une quantité, ajouter une ligne, ajouter du petit matériel, les réglages, et sortir la liste en PDF ou en tableur.',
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
    ecrire,
    remplir,
    touche,
    choisir,
    defiler,
    photo,
    ouvrir,
    suite,
    toutVoir,
    verifier,
  } = o;
  const vers = (...zones) => {
    const x = Math.min(...zones.map((z) => z[0]));
    const y = Math.min(...zones.map((z) => z[1]));
    return [x, y, Math.max(...zones.map((z) => z[0] + z[2])) - x, Math.max(...zones.map((z) => z[1] + z[3])) - y];
  };
  const boite = async (l) => {
    const b = await l.boundingBox();
    return [b.x, b.y, b.width, b.height];
  };
  /** Rapproche les lignes de la liste, avec le nom à gauche et la quantité. */
  const lignes = async (a, b) => {
    const z = vers(await boite(ligne(a)), await boite(ligne(b)));
    await zoom([z[0], z[1], 1090, z[3]], 1120);
  };
  const tiroir = (nom) => page.locator('summary').filter({ hasText: nom }).first();
  const ligne = (nom) => page.locator(`tr:has(input[value^="${nom}"])`).first();
  const case_ = (nom) => ligne(nom).locator('input').last();
  const amener = async (l, bloc = 'center') => {
    await l.evaluate((e, bloc) => e.scrollIntoView({ block: bloc, behavior: 'smooth' }), bloc);
    await attendre(0.7);
  };
  const ALARME = 'Alarme (intrusion)';
  const RESEAU = 'Réseau et communication';
  const LIBRES = 'Symboles libres (sans lien avec le schéma)';
  /** Point de la maison (mm) à l'écran, et un petit carré autour. */
  const mm = (x, y) => o.ecran(x + 700, y + 300);
  const autour = async (x, y) => {
    const [a, b] = await mm(x, y);
    return [a - 19, b - 19, 38, 38];
  };
  /** Pose un symbole libre (la case s'ouvre s'il le faut). */
  const poserLibre = async (groupe, nom, x, y) => {
    if (!(await page.locator('.palette-plan .palette-panneau').count())) await clic(o.rail(LIBRES), { apres: 0.3 });
    const b = page.locator('.palette-plan .palette-panneau button').filter({ hasText: nom }).last();
    if (!(await b.isVisible().catch(() => false)))
      await clic(page.locator('.palette-plan .palette-panneau').getByText(groupe, { exact: true }).first(), { apres: 0.4 });
    await b.evaluate((e) => e.scrollIntoView({ block: 'nearest' }));
    await clic(b, { apres: 0.2 });
    await o.surPlan(x + 700, y + 300, { apres: 0.4 });
    await touche('Escape', 0.15);
  };
  await ouvrir(suite('dupont-10'), 'schema');
  await toutVoir();

  await parle('Bonjour. Le schéma est fait, le plan est fait. Et là, vous vous dites : qu’est-ce que je dois acheter, maintenant ?');
  await parle('Eh bien, le logiciel a déjà compté. Onglet matériel.', async () => {
    await survoler(onglet('Matériel'));
    await cadre(onglet('Matériel'), 3);
    await attendre(0.6);
    rien();
    await clic(onglet('Matériel'), { apres: 0.6 });
    await photo('arrivee');
  });

  chapitre('Les tiroirs');
  await parle(
    'Il pose juste une question, en haut. Est-ce que vous mettez une goulotte au coffret, du sol au plafond ? Ici, non.',
    async () => {
      const b = page.getByRole('button', { name: 'Pas de goulotte', exact: true });
      await cadre(b, 4);
      await attendre(1.2);
      rien();
      await clic(b, { apres: 0.5 });
    },
  );
  await parle('Tout est rangé par tiroirs. Le coffret, les câbles, les prises, l’éclairage.', async () => {
    await survoler(tiroir('Coffret et protections'));
    await survoler(tiroir('Câbles'));
    await survoler(tiroir('Prises'));
    await survoler(tiroir('Éclairage'));
  });
  await parle('J’ouvre le premier. Il a compté les disjoncteurs et les différentiels, un par un.', async () => {
    await clic(tiroir('Coffret et protections'), { apres: 0.4 });
    await lignes('Coffret de', 'Disjoncteur 2P - C40A');
    await cadre(vers(await boite(ligne('Disjoncteur 2P - C16A')), await boite(ligne('Disjoncteur 2P - C40A'))), 3);
    await photo('coffret');
  });
  await parle(
    'Et il a même choisi la taille du coffret : trois rangées de dix-huit modules. Avec un peu de place libre, pour plus tard.',
    async () => {
      await cadre(ligne('Coffret de'), 3);
    },
  );
  await parle(
    'Vous voyez ce petit mot, dessiné ? Ça veut dire : c’est sur votre schéma. Quand il n’y est pas, c’est le logiciel qui a calculé.',
    async () => {
      rien();
      const d = ligne('Disjoncteur 2P - C16A').getByText('dessiné', { exact: true });
      await bulle(d, 'Compté sur le dessin', 'bas', 40);
      await photo('dessine');
    },
  );
  await parle('Et c’est une estimation. Relisez toujours la liste avant de commander.', async () => {
    rien();
    large();
    await clic(tiroir('Coffret et protections'), { apres: 0.4 });
    await cadre(page.getByText('Attention : ceci est une estimation.'), 3);
  });

  chapitre('Les longueurs de câble');
  await parle('Le plus impressionnant, ce sont les câbles. Quatre-vingt-cinq mètres de 1,5. Cinquante-cinq mètres de 2,5.', async () => {
    rien();
    await clic(tiroir('Câbles'), { apres: 0.4 });
    await lignes('Câble H1Z2Z2', 'Câble XVB 3G10');
    await cadre(case_('Câble VOB 3G1,5'), 3);
    await attendre(1.2);
    await cadre(case_('Câble VOB 3G2,5'), 3);
    await photo('cables');
  });
  await parle(
    'Comment il fait ? Il suit le chemin sur votre plan. Il part du coffret, il monte au plafond, il passe par les portes, il redescend à la prise. Et il ajoute quinze pour cent de marge.',
    async () => {
      rien();
      large();
      await clic(onglet('Plan de position'), { apres: 0.3 });
      await toutVoir();
      await o.pres(-300, 2600, 7400, 7300);
      const p = (x, y) => o.ecran(x + 700, y + 300);
      const [a, b] = await p(5650, 6500);
      await cadre([a - 12, b - 12, 26, 26], 3);
      await survoler([a, b]);
      await attendre(2.2);
      await survoler(await p(5900, 4815));
      await survoler(await p(5100, 4815));
      await attendre(1);
      const [c, d] = await p(150, 6300);
      await survoler([c + 14, d]);
      await cadre([c - 12, d - 14, 30, 34], 3);
      await photo('trajet');
    },
  );
  await parle('Tout est expliqué ici : comment le programme compte. À lire une fois, tranquillement.', async () => {
    rien();
    large();
    await clic(onglet('Matériel'), { apres: 0.4 });
    await amener(tiroir('Comment le programme compte'));
    await clic(tiroir('Comment le programme compte'), { apres: 0.8 });
    await defiler([700, 600, 60, 40], 500);
    await photo('compte');
  });
  await parle('Pour que ce soit juste, il doit connaître les vraies dimensions. Une seule pièce par étage suffit.', async () => {
    await amener(tiroir('Comment le programme compte'));
    await clic(tiroir('Comment le programme compte'), { apres: 0.3 });
    await clic(onglet('Plan de position'), { apres: 0.4 });
    await toutVoir();
  });
  await parle('Sur le plan, clic droit sur le nom d’une pièce. Une petite règle apparaît.', async () => {
    const t = page
      .locator('svg text')
      .filter({ hasText: /^Séjour$/ })
      .first();
    await clic(await boite(t), { droit: true, apres: 0.6 });
    const [x, y] = await boite(t);
    await zoom([x - 60, y - 40, 300, 330], 700);
    await photo('regle');
  });
  await parle('Je tape la longueur et la largeur, mesurées sur place. Et voilà, tout l’étage est à l’échelle.', async () => {
    const champs = page
      .locator('label')
      .filter({ hasText: /^(Longueur|Largeur) \(m\)/ })
      .locator('input');
    await remplir(champs.nth(0), '6,85');
    await touche('Tab', 0.3);
    await remplir(champs.nth(1), '5,35');
    await touche('Tab', 0.5);
    await photo('mesures');
    await attendre(0.6);
    large();
  });

  chapitre('L’alarme et le réseau');
  await parle(
    'Et l’alarme, comment ça se compte ? Je pose une centrale dans le hall, un clavier, un détecteur, et un contact sur la porte.',
    async () => {
      await touche('Escape', 0.2);
      await toutVoir();
      await poserLibre(ALARME, 'Centrale d’alarme', 5650, 3860);
      await poserLibre(ALARME, 'Codeur (clavier d’alarme)', 7850, 6620);
      await poserLibre(ALARME, 'Détecteur de mouvement, coin de pièce', 250, 250);
      await poserLibre(ALARME, 'Contact magnétique (porte, fenêtre)', 6750, 7000);
      await photo('alarme');
    },
  );
  await parle('Là, c’est très simple : un câble pour chacun. Le détecteur a le sien, il va directement à la centrale.', async () => {
    await o.pres(-300, -300, 11300, 7300);
    await survoler(await mm(250, 250));
    await cadre(await autour(250, 250), 0);
    await attendre(1.6);
    await survoler(await mm(5650, 3860));
    await cadre(await autour(5650, 3860), 0);
  });
  await parle('Le contact de porte aussi, directement à la centrale. Et le clavier, pareil, directement à la centrale.', async () => {
    rien();
    await cadre(await autour(5650, 3860), 0);
    await survoler(await mm(6750, 7000));
    await cadre(await autour(6750, 7000), 0);
    await attendre(1.6);
    await survoler(await mm(7850, 6620));
    await cadre(await autour(7850, 6620), 0);
    await photo('etoile');
  });
  await parle('Les prises réseau, les RJ 45, c’est la même idée. Un câble par prise, et ils reviennent tous au coffret.', async () => {
    rien();
    large();
    await poserLibre(RESEAU, 'Prise de communication RJ45', 150, 5300);
    await poserLibre(RESEAU, 'Prise de communication RJ45', 5650, 2100);
    await cadre(await autour(150, 5300), 0);
    await cadre(await autour(5650, 2100), 0);
    await attendre(0.8);
    await survoler(await mm(5650, 6500));
    await cadre(await autour(5650, 6500), 0);
    await photo('rj45');
  });
  await parle(
    'Sauf si vous mettez un enregistreur, pour des caméras. Là, le câble de chaque caméra va jusqu’à l’enregistreur.',
    async () => {
      rien();
      await poserLibre('Caméras', 'Enregistreur vidéo', 5150, 6850);
      await poserLibre('Caméras', 'Caméra extérieure', 8600, 7150);
      await cadre(await autour(8600, 7150), 0);
      await attendre(1.4);
      await survoler(await mm(5150, 6850));
      await cadre(await autour(5150, 6850), 0);
      await photo('enregistreur');
    },
  );
  await parle(
    'Et attention : l’enregistreur doit être branché. Sa prise n’est pas comptée avec lui. Pensez à en mettre une, juste à côté.',
    async () => {
      rien();
      await bulle(await autour(5150, 6850), 'Une prise à côté', 'haut', 60);
      await photo('prise');
    },
  );
  await parle('Retour au matériel. Il me demande d’où partent les câbles réseau. Du coffret.', async () => {
    rien();
    large();
    await touche('Escape', 0.2);
    await clic(onglet('Matériel'), { apres: 0.6 });
    const b = page.getByRole('button', { name: 'Depuis le coffret', exact: true });
    await cadre(b, 4);
    await photo('question-utp');
    await attendre(1.2);
    rien();
    await clic(b, { apres: 0.6 });
  });
  await parle('Et voilà. Le câble d’alarme et le câble réseau sont dans la liste, avec leurs mètres.', async () => {
    if (!(await ligne('Câble XVB 3G6').isVisible())) await clic(tiroir('Câbles'), { apres: 0.4 });
    await amener(ligne('Câble alarme'));
    await cadre(ligne('Câble alarme'), 2);
    await cadre(ligne('Câble UTP'), 2);
    await photo('cables-alarme');
  });

  chapitre('Corriger une quantité');
  await parle(
    'Regardez, juste au-dessus : un à remplir. Là, le logiciel n’a pas pu calculer. Alors il ne devine pas. Il laisse la case vide.',
    async () => {
      rien();
      if (!(await ligne('Câble XVB 3G6').isVisible())) await clic(tiroir('Câbles'), { apres: 0.3 });
      large();
      await cadre(tiroir('Câbles'), 2);
      await attendre(2.2);
      rien();
      await lignes('Câble H1Z2Z2', 'Câble XVB 3G10');
      await cadre(case_('Câble XVB 3G6'), 4);
      await photo('vide');
    },
  );
  await parle('Et il dit pourquoi, juste en dessous. Le deuxième tableau n’est pas encore posé sur le plan.', async () => {
    await cadre(ligne('Câble XVB 3G6').locator('td').first(), 2);
  });
  await parle('Moi, je sais. Il y a douze mètres. Je le tape.', async () => {
    rien();
    await remplir(case_('Câble XVB 3G6'), '12');
    await touche('Tab', 0.5);
    await photo('douze');
  });
  await parle('Vous pouvez changer n’importe quel chiffre comme ça. Il reste, même si vous modifiez le dessin après.');
  await parle(
    'Si vous changez d’avis, il y a ce bouton : annuler mes changements. Tout revient comme le logiciel l’avait compté.',
    async () => {
      large();
      await cadre(bouton('Annuler mes changements'), 3);
    },
  );

  chapitre('Le petit matériel');
  await parle(
    'Maintenant, tout ce qui ne se dessine pas. Les colliers de serrage, les tubes, les chevilles. Je clique sur petit matériel.',
    async () => {
      rien();
      await clic(tiroir('Câbles'), { apres: 0.2 });
      await clic(bouton('Petit matériel'), { apres: 0.7 });
      await photo('petit');
    },
  );
  await parle('C’est rangé aussi. Et on peut chercher. Je tape : collier de serrage.', async () => {
    const c = page.getByPlaceholder(/Chercher \(goulotte/);
    await zoom([(await boite(c))[0], (await boite(c))[1], 700, 150], 900);
    await remplir(c, 'collier de serrage');
    await attendre(0.5);
    await photo('serrage');
  });
  await parle('Je coche, et la ligne s’ajoute dans la liste. Il reste à choisir la taille, et à mettre la quantité.', async () => {
    await clic(
      page
        .locator('label')
        .filter({ hasText: /^Colliers de serrage/ })
        .first(),
      { apres: 0.7 },
    );
    await photo('coche');
  });

  chapitre('Ajouter une ligne');
  await parle('Et si ce que vous cherchez n’existe pas ? Ajouter une ligne. Vous écrivez ce que vous voulez.', async () => {
    large();
    await clic(bouton('Ajouter une ligne'), { apres: 0.6 });
    const z = await boite(page.locator('tr:has(input:focus)').first());
    await zoom([z[0], z[1], 1090, z[3]], 1120);
    await page.keyboard.type('Lampe de secours du garage', { delay: 45 });
    await photo('ligne');
  });

  chapitre('Les réglages');
  await parle('Tout ce que le logiciel compte d’office se règle, dans l’onglet personnalisation.', async () => {
    large();
    await clic(onglet('Personnalisation'), { apres: 0.6 });
    await photo('perso');
  });
  await parle('La marge des câbles, par exemple. Ou les boîtes d’encastrement que vous utilisez.', async () => {
    await clic(tiroir('Câbles'), { apres: 0.5 });
    await zoom([(await boite(tiroir('Câbles')))[0], (await boite(tiroir('Câbles')))[1], 800, 280], 900);
    await attendre(1);
    await clic(tiroir('Câbles'), { apres: 0.2 });
    await clic(tiroir('Blochets'), { apres: 0.5 });
    await photo('perso2');
  });
  await parle(
    'Et le chemin des câbles : au plus court, ou en longeant les murs. C’est vous qui savez comment vous travaillez.',
    async () => {
      await clic(tiroir('Blochets'), { apres: 0.2 });
      await clic(tiroir('Chemin des câbles'), { apres: 0.5 });
      await photo('perso3');
      await attendre(0.8);
      large();
    },
  );

  chapitre('Sortir la liste');
  await parle(
    'Et pour finir, la liste sort en un clic. En PDF, pour l’imprimer. Ou en tableur, si vous voulez y mettre vos prix.',
    async () => {
      await clic(onglet('Matériel'), { apres: 0.5 });
      await cadre(bouton('PDF'), 3);
      await attendre(1.6);
      await cadre(bouton('Tableur (CSV)'), 3);
      await photo('sortir');
    },
  );
  await parle(
    'Voilà pour le matériel. Dans la prochaine vidéo, on parle du règlement. Et vous verrez, on peut même lui poser des questions. À tout de suite.',
    async () => {
      rien();
    },
  );
}
