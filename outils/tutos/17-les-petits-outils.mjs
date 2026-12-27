// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
export const VIDEO = {
  titre: 'UniPos Plan, vidéo 17 : les petits outils, alarme, caméras et réseau',
  montrer: [
    'Écrire sur le schéma, changer l’ordre des symboles, dessiner librement, les raccourcis du clavier. Sur le plan : alarme, détecteurs de fumée, caméras, prises réseau, texte libre. Et où trouver l’aide.',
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
    photo,
    ouvrir,
    suite,
    toutVoir,
    verifier,
    touche,
    remplir,
    noeud,
    champ,
    point,
    rail,
    bouton,
    pres,
    boutonPlan,
  } = o;
  const LIBRES = 'Symboles libres (sans lien avec le schéma)';
  const TEXTES = 'Textes et noms des pièces';
  const p = (x, y) => [x + 700, y + 300];
  /** Ouvre ou ferme un tiroir de la case ouverte. */
  const tiroir = async (nom) => {
    if (!(await page.locator('.palette-plan .palette-panneau').count())) await clic(rail(LIBRES), { apres: 0.3 });
    const t = page.locator('.palette-plan .palette-panneau').getByText(nom, { exact: true }).first();
    await clic(t, { apres: 0.4 });
  };
  const poserLibre = async (groupe, nom, x, y) => {
    const b = page.locator('.palette-plan .palette-panneau button').filter({ hasText: nom }).last();
    if (!(await b.isVisible().catch(() => false))) await tiroir(groupe);
    await b.evaluate((e) => e.scrollIntoView({ block: 'nearest' }));
    await clic(b, { apres: 0.2 });
    await o.surPlan(...p(x, y), { apres: 0.4 });
    await touche('Escape', 0.15);
  };
  await ouvrir(suite('dupont-10'), 'schema');
  await toutVoir();

  await parle(
    'Bonjour. Dans cette vidéo, je vous montre des petits outils. On ne les voit pas tout de suite, mais ils rendent bien service.',
  );

  chapitre('Écrire sur le schéma');
  await parle(
    'D’abord, écrire quelque chose sur le schéma. En haut, il y a texte. Je clique sur le point orange, au bout du congélateur.',
    async () => {
      await cadre(bouton('Texte'), 3);
      await attendre(1);
      rien();
      await clic(bouton('Texte'), { apres: 0.5 });
      await clic(await point('appareil'), { apres: 0.6 });
      await touche('Escape', 0.2);
      await photo('texte');
    },
  );
  await parle('Et à droite, j’écris ce que je veux. À la cave, par exemple.', async () => {
    const n = await noeud({ type: 'texte-libre' }, -1);
    await clic(n, { apres: 0.5 });
    await zoom(champ('Texte'), 900);
    await remplir(champ('Texte').locator('input, textarea').first(), 'À la cave');
    await page.evaluate(() => document.activeElement.blur());
    await photo('ecrit');
    await attendre(0.5);
    await zoom(await noeud({ type: 'texte-libre' }, -1), 620);
  });

  chapitre('Changer l’ordre');
  await parle('Un symbole n’est pas à la bonne place dans son circuit ? Je clique dessus. Ici, la prise simple, au point 2.', async () => {
    large();
    await touche('Escape');
    await clic(await noeud({ type: 'prise' }, 1), { apres: 0.5 });
    await photo('ordre');
  });
  await parle(
    'Et en haut, ces deux petites flèches la changent de place. Regardez : elle passe au point 1. Les numéros suivent tout seuls.',
    async () => {
      const m = page.getByRole('button', { name: 'Monter', exact: true }).first();
      await cadre(m, 3);
      await attendre(1.2);
      rien();
      await clic(m, { apres: 0.5 });
      await zoom(await noeud({ type: 'prise' }, 0), 700);
      await photo('ordre2');
    },
  );

  chapitre('Dessiner librement');
  await parle(
    'À côté, il y a une case : dessiner librement. Elle ajoute des points orange clair, pour commencer une deuxième branche, où vous voulez.',
    async () => {
      large();
      await touche('Escape');
      const c = page.getByLabel('Dessiner librement');
      await cadre(page.locator('label').filter({ hasText: 'Dessiner librement' }).first(), 4);
      await attendre(1.4);
      await clic(c, { apres: 0.4 });
      rien();
      await o.prendre('Prise', { cat: 'Prises' });
      await zoom([530, 170, 180, 250], 640);
      await photo('libre');
      await attendre(2.2);
      large();
      await touche('Escape');
      await clic(c, { apres: 0.2 });
    },
  );

  chapitre('Le clavier');
  await parle('Si vous aimez le clavier, il y a des raccourcis. La liste est dans extra, puis aide.', async () => {
    await clic(onglet('Extra'), { apres: 0.4 });
    await clic(page.getByRole('button', { name: 'Aide', exact: true }).last(), { apres: 0.4 });
    const t = page.getByText('Raccourcis clavier').first();
    const b = await t.boundingBox();
    await zoom([b.x, b.y, 480, 270], 760);
    await photo('clavier');
  });
  await parle('Les plus utiles : contrôle Z, pour annuler. Contrôle S, pour enregistrer. Contrôle D, pour reprendre le dernier symbole.');
  verifier('raccourcis affichés', await page.getByText('Ctrl + D').first().isVisible());

  chapitre('Alarme, caméras, réseau');
  await parle('Passons au plan. Cette case, à gauche, ce sont les symboles libres. Ils ne sont dans aucun circuit du schéma.', async () => {
    large();
    await clic(onglet('Plan de position'), { apres: 0.4 });
    await toutVoir();
    await clic(rail(LIBRES), { apres: 0.4 });
    await cadre(rail(LIBRES), 3);
    await photo('libres');
  });
  await parle(
    'L’alarme, par exemple. La centrale, le clavier, les détecteurs dans les coins, les contacts de porte, et la sirène.',
    async () => {
      rien();
      await tiroir('Alarme (intrusion)');
      await zoom([0, 108, 640, 360], 900);
      await photo('alarme');
    },
  );
  await parle('Je mets un détecteur dans le coin du séjour, et le clavier dans le hall, près de la porte.', async () => {
    large();
    await poserLibre('Alarme (intrusion)', 'Détecteur de mouvement, coin de pièce', 250, 250);
    await pres(-300, -300, 3500, 2000);
    await attendre(1);
    large();
    await poserLibre('Alarme (intrusion)', 'Codeur (clavier d’alarme)', 7850, 6620);
    await pres(5200, 4900, 9000, 7300);
    await attendre(1);
    await photo('alarme2');
  });
  await parle('Il y a aussi l’incendie, avec les détecteurs de fumée. J’en pose un au milieu du hall.', async () => {
    large();
    await tiroir('Incendie');
    await poserLibre('Incendie', 'Détecteur de fumée', 6100, 4300);
    await pres(4900, 3000, 8700, 5400);
    await attendre(1);
    await photo('fumee');
  });
  await parle('Les caméras. J’en pose une dehors, contre la façade. Ici, à droite de la porte d’entrée.', async () => {
    // Toute la maison dans l'image avant de poser (sa remarque du 25/12/2026).
    large();
    await attendre(0.8);
    await tiroir('Caméras');
    await poserLibre('Caméras', 'Caméra extérieure', 8600, 7150);
    await attendre(1);
    await pres(5200, 4300, 11300, 8200);
    const [x, y] = await o.ecran(...p(8600, 7150));
    await cadre([x - 20, y - 20, 40, 40], 0);
    await photo('camera');
    await attendre(1.8);
    rien();
    large();
  });
  await parle(
    'Et le réseau : la prise RJ 45, la télévision, le téléphone, la fibre. Je mets une prise réseau dans le séjour.',
    async () => {
      large();
      await tiroir('Réseau et communication');
      await attendre(1);
      await poserLibre('Réseau et communication', 'Prise de communication RJ45', 150, 5300);
      await pres(-300, 3900, 3500, 6300);
      await attendre(1.2);
      await photo('reseau');
      await pres(-300, -300, 11300, 7600);
      await attendre(0.6);
    },
  );
  await parle('Et voilà. Le client voit tout sur un seul plan. Même ce qui n’est pas dans le tableau.');

  chapitre('Un mot sur le plan');
  await parle('Vous voulez écrire une remarque ? Dans les textes, il y a : texte libre.', async () => {
    large();
    await clic(rail(TEXTES), { apres: 0.4 });
    await clic(page.locator('.palette-plan .palette-panneau button').filter({ hasText: 'Texte libre' }).first(), { apres: 0.3 });
    await o.surPlan(...p(10100, 7230), { apres: 0.5 });
  });
  await parle('Un clic à côté de la caméra, et j’écris directement.', async () => {
    await page.keyboard.type('Caméra : 2,5 m', { delay: 45 });
    await attendre(0.3);
    await touche('Enter', 0.3);
    await pres(6500, 5600, 11600, 8000);
    await photo('note2');
  });

  chapitre('Coller, ou pas');
  await parle(
    'En haut du plan, vous avez ces cases. Coller aux murs : une prise se met toute seule contre le mur. Coller à la grille : tout reste bien aligné. Si ça vous gêne, vous décochez.',
    async () => {
      rien();
      large();
      await touche('Escape');
      const c = (n) => page.locator('label.case').filter({ hasText: n }).filter({ visible: true }).first();
      await o.casesDuPlan();
      await zoom(c('Coller aux murs'), 900);
      await cadre(c('Coller aux murs'), 2);
      await photo('coller');
      await attendre(3);
      await cadre(c('Coller à la grille'), 2);
      await attendre(1.5);
    },
  );

  chapitre('Imprimer autrement');
  await parle(
    'À l’impression, il y a encore deux choix utiles. La liste des circuits peut se mettre par ordre alphabétique. Et vous pouvez ajouter une page de garde, avec un sommaire.',
    async () => {
      rien();
      large();
      await clic(onglet('Imprimer'), { apres: 0.8 });
      const a = page.getByText('Par ordre alphabétique').filter({ visible: true }).first();
      await a.evaluate((e) => e.scrollIntoView({ block: 'center' }));
      await attendre(0.3);
      await zoom(a, 860);
      await cadre(a, 3);
      await attendre(2.4);
      rien();
      const g = page.getByText('Page de garde avec sommaire').filter({ visible: true }).first();
      await g.evaluate((e) => e.scrollIntoView({ block: 'center' }));
      await attendre(0.2);
      await cadre(g, 3);
      await clic(g, { apres: 0.6 });
      await photo('garde');
    },
  );
  await parle('Et la voilà, en première page.', async () => {
    rien();
    large();
    await attendre(1.5);
    await photo('garde2');
  });

  chapitre('Le règlement en trois langues');
  await parle('Le règlement aussi, vous pouvez le lire en néerlandais, ou en allemand. C’est ici, dans l’onglet RGIE.', async () => {
    await clic(onglet('RGIE'), { apres: 0.3 });
    await page.locator('.rgie-sommaire').waitFor({ timeout: 20000 });
    await attendre(0.6);
    const l = page.locator('select').filter({ hasText: 'Nederlands' }).filter({ visible: true }).first();
    await zoom(l, 900);
    await cadre(l, 3);
    await attendre(1.5);
    await survoler(l);
    await l.selectOption({ label: 'Nederlands' });
    await page.locator('.rgie-chargement').waitFor({ state: 'detached', timeout: 20000 });
    await attendre(2.5);
    rien();
    large();
    await attendre(1);
    await photo('rgie');
  });

  chapitre('Sur une tablette');
  await parle(
    'Le logiciel existe aussi pour les tablettes Android. Le doigt remplace la souris. Et si vous laissez le doigt appuyé, c’est comme le clic droit.',
    async () => {
      rien();
      large();
      await clic(onglet('Plan de position'), { apres: 0.4 });
      await toutVoir();
    },
  );

  chapitre('L’aide');
  await parle(
    'Et si vous êtes perdu, revenez dans extra. Il y a des guides avec des images, étape par étape. Et trois dossiers complets, à ouvrir et à regarder.',
    async () => {
      await clic(onglet('Extra'), { apres: 0.4 });
      await clic(page.getByText('Maison Dupont, premier exemple').filter({ visible: true }).first(), { apres: 1 });
      await photo('guide');
      await o.defiler([800, 550, 40, 40], 700);
    },
  );
  await parle('Il y a aussi la légende. Tous les symboles du logiciel, avec leur nom.', async () => {
    await clic(
      page
        .getByRole('button', { name: /^Légende/ })
        .filter({ visible: true })
        .first(),
      { apres: 0.8 },
    );
    await photo('legende');
    await attendre(1.2);
    await o.defiler([800, 550, 40, 40], 900);
  });
  await parle('Voilà, cette fois, vous connaissez tous les coins du logiciel. Bon travail, et à bientôt.');
}
