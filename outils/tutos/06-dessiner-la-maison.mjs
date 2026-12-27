// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
export const VIDEO = {
  titre: 'UniPos Plan, vidéo 6 : dessiner la maison (murs, portes, fenêtres, étages)',
  montrer: [
    'Le plan de position : la feuille et l’échelle, les murs, les portes, les fenêtres, les pièces, les meubles, les étages, et partir du plan d’un architecte.',
  ],
};

/** Un petit plan « d'architecte » dessiné pour la vidéo (inventé). */
const IMAGE = 'C:/ProjetRGIE/publication/videos/.dossiers/plan-architecte.png';

/** Place du coin de la maison sur la feuille (mm). */
export const RETRAIT = [700, 300];

/** Les murs du rez, partagés avec les vidéos suivantes (mm). */
export const MURS = {
  dehors: [
    [0, 0],
    [11000, 0],
    [11000, 7000],
    [0, 7000],
    [0, 0],
  ],
  dedans: [
    [
      [5500, 0],
      [5500, 7000],
    ],
    [
      [5500, 3400],
      [11000, 3400],
    ],
    [
      [8000, 3400],
      [8000, 7000],
    ],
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
    pres,
    cadre,
    bulle,
    rien,
    clic,
    survoler,
    onglet,
    photo,
    ouvrir,
    sauver,
    suite,
    toutVoir,
    verifier,
    touche,
    rail,
    boutonPlan,
    ecran,
    partie,
    aller,
    ici,
    bouton,
    remplir,
    champ,
  } = o;
  // La maison un peu en retrait du coin de la feuille : l'épaisseur des murs reste dedans.
  const MAISON = [-300, -300, 11300, 7300];
  const HALL = [5300, 3200, 11300, 7300];
  const surPlan = (x, y, q) => o.surPlan(x + RETRAIT[0], y + RETRAIT[1], q);
  const prendre = async (cat, nom) => {
    if (
      !(await boutonPlan(nom)
        .isVisible()
        .catch(() => false))
    )
      await clic(rail(cat), { apres: 0.2 });
    await clic(boutonPlan(nom), { apres: 0.2 });
  };
  const CONS = 'Construction (murs, portes, fenêtres…)';
  /** Place de l'image de fond sur le plan (mm). */
  const image = () =>
    page.evaluate(async () => {
      const { lireEtat } = await import('/src/editeur/etat.ts');
      const p = lireEtat().document.plan.pages.at(-1);
      const i = p.elements.find((e) => e.type === 'image');
      return { x: i.centre.x - i.largeur / 2, y: i.centre.y - i.hauteur / 2, l: i.largeur, h: i.hauteur };
    });
  await ouvrir(suite('dupont-05'), 'plan');

  await parle('Bonjour. Aujourd’hui, on dessine la maison de Monsieur Dupont, vue du dessus. C’est le plan de position.', async () => {
    await survoler(onglet('Plan de position'));
  });
  await parle('Le règlement demande les deux : le schéma unifilaire, et le plan. Le plan dit où se trouve chaque chose.');

  chapitre('La feuille et l’échelle');
  await parle('Regardez ce cadre en pointillé. C’est votre feuille de papier, une A4.', async () => {
    const f = await partie(0, 0, 13800, 7700);
    await survoler([f[0] + f[2] - 30, f[1] + f[3] - 12]);
    await cadre([f[0] + f[2] - 82, f[1] + f[3] - 22, 84, 20], 4);
  });
  await parle('Elle est à l’échelle un cinquantième. Un centimètre sur le papier, c’est cinquante centimètres dans la maison.');
  await parle('Si vous dessinez dedans, tout tiendra sur la feuille. Ce cadre ne s’imprime jamais.', async () => {
    rien();
    await survoler(page.locator('.barre-bas .echelle-plan').first());
    await attendre(0.5);
    await cadre(await o.groupe('.barre-bas .echelle-plan'), 0);
  });

  chapitre('Les murs');
  await parle('On commence par les murs. À gauche, la petite maison : c’est la construction. Et je prends mur.', async () => {
    rien();
    await prendre(CONS, 'Mur');
  });
  await parle('Un clic pour le premier coin.', async () => {
    await pres(...MAISON);
    await surPlan(...MURS.dehors[0]);
  });
  await parle('Et j’avance. La longueur s’écrit pendant que je bouge. Onze mètres, un clic.', async () => {
    await aller(...(await ecran(7000 + RETRAIT[0], RETRAIT[1])));
    await attendre(0.5);
    await photo('longueur');
    await surPlan(...MURS.dehors[1]);
  });
  await parle('Le mur suivant part de là. Sept mètres. Puis le retour. Et je referme.', async () => {
    for (const p of MURS.dehors.slice(2)) {
      await surPlan(...p);
      await attendre(0.35);
    }
  });
  await parle('Clic droit, et j’arrête. Les murs de dehors sont faits.', async () => {
    const [x, y] = ici();
    await aller(x + 120, y + 90);
    await clic([x + 120, y + 90], { droit: true });
    await photo('dehors');
  });
  await parle('Un mur a une épaisseur. Si je clique dessus, je peux la changer, ici à droite.', async () => {
    large();
    await touche('Escape');
    await surPlan(3000, 0);
    await attendre(0.5);
    await photo('mur');
    await cadre(page.getByLabel(/^Épaisseur/).first(), 4);
  });
  await parle('Maintenant, les murs du dedans. Le séjour à gauche, la cuisine, le hall, et la salle de bains.', async () => {
    rien();
    await touche('Escape');
    for (const [a, b] of MURS.dedans) {
      await prendre(CONS, 'Mur');
      await pres(...MAISON);
      await surPlan(...a);
      await surPlan(...b);
      await touche('Escape', 0.15);
    }
    await touche('Escape');
    await photo('dedans');
  });

  chapitre('Les portes et les fenêtres');
  await parle('Les portes, maintenant. Avant de poser, je choisis à droite de quel côté sont les charnières. Ici, à gauche.', async () => {
    large();
    await prendre(CONS, 'Porte');
    const c = page.getByLabel(/^Charnières/).first();
    if (!(await c.isVisible().catch(() => false))) {
      await clic(page.getByRole('button', { name: 'Ouvrir les propriétés' }).first());
      await attendre(0.5);
    }
    await zoom(c, 1100);
    await cadre(c, 4);
    await attendre(1.5);
    await o.choisir(c, 'gauche');
    await photo('charnieres');
  });
  await parle(
    'C’est important pour la suite. Un interrupteur se met toujours du côté de la poignée. Jamais du côté des charnières : il serait caché derrière la porte ouverte.',
  );
  await parle('Un clic où elle commence, un clic où elle finit. Voilà la porte d’entrée.', async () => {
    rien();
    large();
    await pres(...HALL);
    await surPlan(6300, 7000);
    await surPlan(7200, 7000);
  });
  await parle('La porte du séjour. Celle de la cuisine. Et celle de la salle de bains.', async () => {
    for (const p of [
      [5500, 4400],
      [5500, 5230],
      [6000, 3400],
      [6830, 3400],
      [8000, 4400],
      [8000, 5230],
    ])
      await surPlan(...p);
    await touche('Escape');
    await photo('portes');
  });
  await parle('Une porte s’ouvre dans l’autre sens ? Je clique dessus, et je coche retournée.', async () => {
    await surPlan(5500, 4815);
    await attendre(0.4);
    await photo('porte');
    const c = page.getByLabel(/^Retournée/).first();
    await zoom(c, 1000);
    await clic(c);
  });
  await parle('Et les fenêtres, c’est pareil. Deux clics, sur le mur.', async () => {
    large();
    await touche('Escape');
    await prendre(CONS, 'Fenêtre');
    await pres(...MAISON);
    for (const p of [
      [1500, 0],
      [4000, 0],
      [0, 2200],
      [0, 4800],
      [7300, 0],
      [9300, 0],
      [11000, 4600],
      [11000, 5600],
    ])
      await surPlan(...p);
    await touche('Escape');
    await photo('fenetres');
  });

  chapitre('Les pièces et les meubles');
  await parle('Donnons un nom aux pièces. Tous les noms sont déjà dans la liste.', async () => {
    large();
    const T = 'Textes et noms des pièces';
    for (const [n, x, y] of [
      ['Séjour', 2700, 3900],
      ['Cuisine', 8200, 1700],
      ['Hall', 6750, 5600],
      ['Salle de bains', 9500, 5900],
    ]) {
      await prendre(T, n);
      await surPlan(x, y);
      await touche('Escape', 0.1);
    }
    await pres(...MAISON);
    await photo('pieces');
  });
  await parle('Ces noms servent aussi à calculer le matériel. Alors, mettez-les bien dans la pièce.');
  await parle('Et si vous voulez, il y a quelques meubles. Une baignoire, un évier.', async () => {
    large();
    const O = 'Objets (sanitaires, cuisine, lit, voiture)';
    for (const [n, x, y] of [
      ['Baignoire', 9300, 3900],
      ['Évier double', 8300, 450],
    ]) {
      await prendre(O, n);
      await surPlan(x, y);
      await touche('Escape', 0.15);
    }
    await pres(5300, -300, 11300, 7300);
    await photo('meubles');
  });
  await parle('Ce n’est pas obligatoire, mais ça aide. Par exemple, pour voir la distance entre une prise et la baignoire.');

  await parle('Il manque l’escalier. Un clic en bas des marches, un clic en haut.', async () => {
    large();
    await prendre(CONS, 'Escalier');
    await pres(...MAISON);
    await surPlan(4950, 3300);
    await surPlan(4950, 400);
    await touche('Escape');
    await photo('escalier');
  });

  chapitre('La grille et les cases du haut');
  await parle('Un mot sur ces cases, en haut. La grille aide à dessiner droit, et tout se colle dessus.', async () => {
    large();
    await o.casesDuPlan();
    await cadre(await o.groupe('label.case'), 4);
    await survoler(page.locator('label.case').filter({ hasText: 'Afficher la grille' }).first());
  });
  await parle('Coller aux murs, c’est pour les prises : elles se mettent toutes seules contre le mur.', async () => {
    await survoler(page.locator('label.case').filter({ hasText: 'Coller aux murs' }).first());
  });
  await parle('Et la molette de la souris rapproche ou éloigne. Tout voir ramène la maison en entier.', async () => {
    rien();
    await toutVoir();
  });

  chapitre('Un étage de plus');
  await parle('La maison a un étage. En bas, le petit plus ajoute une page.', async () => {
    await touche('Escape');
    await cadre(bouton('Ajouter une page'), 4);
    await survoler(bouton('Ajouter une page'));
  });
  await parle(
    'Mais il y a plus malin. Quand rien n’est choisi, à droite, vous avez les réglages de la page. Et là : dupliquer.',
    async () => {
      rien();
      const b = page.getByRole('button', { name: 'Dupliquer', exact: true }).first();
      if (!(await b.isVisible().catch(() => false))) await clic(page.getByRole('button', { name: 'Ouvrir les propriétés' }).first());
      await photo('page');
      await zoom(b, 1000);
      await cadre(b, 4);
      await attendre(1.2);
      await clic(b);
    },
  );
  await parle('Tous les murs sont recopiés, avec l’escalier au bon endroit. Je lui donne son nom : étage.', async () => {
    rien();
    large();
    const n = page.getByLabel('Nom de la page').first();
    await remplir(n, 'Étage');
    await page.keyboard.press('Enter');
    await photo('etage');
  });
  await parle(
    'Et je change ce qui est différent. Pas de porte d’entrée en haut, et pas d’évier : je clique dessus, et je supprime.',
    async () => {
      for (const [x, y] of [
        [6750, 7000],
        [8300, 450],
      ]) {
        await surPlan(x, y);
        await attendre(0.3);
        await touche('Delete', 0.3);
      }
      await photo('enlever');
    },
  );
  await parle('Les noms aussi. Le séjour devient la chambre un. La cuisine, la chambre deux. Et le hall, le palier.', async () => {
    for (const [x, y, n] of [
      [2700, 3900, 'Chambre 1'],
      [8200, 1700, 'Chambre 2'],
      [6750, 5600, 'Palier'],
    ]) {
      await surPlan(x, y);
      await attendre(0.2);
      const c = page.locator('textarea:visible').first();
      await remplir(c, n);
      await touche('Tab', 0.1);
      await touche('Escape', 0.15);
    }
    verifier('noms de l’étage changés', (await page.locator('svg text', { hasText: 'Palier' }).count()) > 0);
    await photo('noms');
    await sauver('dupont-06');
  });

  chapitre('Partir du plan d’un architecte');
  await parle(
    'Et si vous avez déjà un plan papier, ou un PDF de l’architecte ? Pas besoin de mesurer. On dessine par-dessus.',
    async () => {
      await toutVoir();
    },
  );
  await parle('Je prends une page vide, pour vous montrer.', async () => {
    await clic(bouton('Ajouter une page'), { apres: 0.6 });
  });
  await parle('À droite, image de fond. Ça peut être une photo, un PDF, ou un fichier DXF, celui des architectes.', async () => {
    const b = page.getByRole('button', { name: /^Choisir une photo/ }).first();
    if (!(await b.isVisible().catch(() => false))) await clic(page.getByRole('button', { name: 'Ouvrir les propriétés' }).first());
    await cadre(b, 4);
    await survoler(b);
  });
  await parle('Je choisis mon plan. Je peux recadrer l’image, et la poser sur la feuille.', async () => {
    rien();
    const [choix] = await Promise.all([
      page.waitForEvent('filechooser'),
      clic(page.getByRole('button', { name: /^Choisir une photo/ }).first()),
    ]);
    await choix.setFiles(IMAGE);
    const b = page.getByRole('button', { name: 'Placer sur la feuille A4' }).first();
    await b.waitFor();
    await attendre(1.8);
    await photo('import');
    await clic(b, { apres: 0.8 });
    await photo('image');
  });
  await parle('Il faut la mettre à la bonne taille. C’est écrit, le mur du haut fait onze mètres.', async () => {
    const r = await image();
    const [x, y] = await ecran(r.x + (750 / 1500) * r.l, r.y + (108 / 1060) * r.h);
    await zoom([x - 60, y - 20, 120, 40], 1000);
    await cadre([x - 45, y - 17, 90, 28], 0);
  });
  await parle('Et un grand carreau de la grille, c’est un mètre. Le mur doit donc couvrir onze carreaux.');
  await parle('Je tire le coin de l’image, jusqu’à ce que ça tombe juste.', async () => {
    rien();
    large();
    const r = await image();
    await o.glisser(await ecran(r.x + r.l, r.y + r.h), await ecran(r.x + 15000, r.y + 10600));
    await attendre(0.5);
    await photo('largeur');
  });
  await parle('Puis je la verrouille. Elle ne bouge plus.', async () => {
    const b = page.getByRole('button', { name: 'Verrouiller l’image' }).first();
    await cadre(b, 4);
    await attendre(0.8);
    rien();
    await clic(b);
  });
  await parle('Et je trace mes murs par-dessus, un clic à chaque coin. L’image, elle, ne sera pas imprimée.', async () => {
    rien();
    await prendre(CONS, 'Mur');
    await toutVoir();
    const r = await image();
    const p = (x, y) => [r.x + (x / 1500) * r.l, r.y + (y / 1060) * r.h];
    for (const [x, y] of [
      [200, 200],
      [1300, 200],
      [1300, 900],
      [200, 900],
      [200, 200],
    ]) {
      await o.surPlan(...p(x, y));
      await attendre(0.25);
    }
    await touche('Escape');
    await touche('Escape');
    const f = await image();
    if (Math.abs(f.l - 15000) > 150 || Math.abs(f.h - 10600) > 110) throw new Error(`image mal agrandie : ${f.l} x ${f.h}`);
    await photo('trace');
  });

  await parle('Si vos murs cachent le plan, cochez transparent, en haut. On voit à travers.', async () => {
    await o.casesDuPlan();
    const t = page.getByLabel('Transparent');
    await clic(t, { apres: 0.4 });
    await photo('transparent');
    await attendre(1.5);
    await clic(t, { apres: 0.2 });
  });
  await parle(
    'Le cadre est devenu rouge : la maison dépasse de la feuille. Un clic sur placer les feuilles, et le cadre vient autour.',
    async () => {
      const b = page.getByRole('button', { name: /^Placer les feuilles/ }).first();
      if (!(await b.isVisible().catch(() => false))) await clic(page.getByRole('button', { name: 'Ouvrir les propriétés' }).first());
      await cadre(b, 4);
      await clic(b, { apres: 0.6 });
      await photo('feuille');
    },
  );

  await parle('Voilà. La maison est dessinée.');
  await parle('Dans la prochaine vidéo, on y met les prises et les lampes, à partir du schéma. À tout de suite.', async () => {
    await clic(page.getByRole('button', { name: 'Rez-de-chaussée', exact: true }).first());
    await toutVoir();
    await photo('fin');
  });
}
