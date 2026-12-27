// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
import { RETRAIT } from './06-dessiner-la-maison.mjs';

export const VIDEO = {
  titre: 'UniPos Plan, vidéo 7 : du schéma unifilaire vers le plan de position',
  montrer: [
    'Le schéma est fait, on met les prises, les lampes et le coffret sur le plan : une lettre par circuit, les étages, tourner, déplacer, vérifier que rien ne manque.',
  ],
};

export async function scenario(o) {
  const {
    page,
    parle,
    chapitre,
    attendre,
    zoom,
    pres,
    large,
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
    lettre,
    bouton,
    glisser,
  } = o;
  const surPlan = (x, y, q) => o.surPlan(x + RETRAIT[0], y + RETRAIT[1], q);
  const ecran = (x, y) => o.ecran(x + RETRAIT[0], y + RETRAIT[1]);
  const dansTiroir = (texte) => page.locator('.palette-panneau button').filter({ hasText: texte, visible: true }).first();
  const premier = () => page.locator('.palette-panneau button').filter({ visible: true }).first();
  const lacher = async () => {
    await touche('Escape', 0.1);
    await touche('Escape', 0.1);
  };
  const etage = (nom) =>
    page
      .locator('button')
      .filter({ hasText: new RegExp(`^${nom}`) })
      .last();
  const SEJOUR = [-300, -300, 5700, 7300];
  const HALL = [5300, 3200, 11300, 7200];
  await ouvrir(suite('dupont-06'), 'plan');

  await parle('Bonjour. La maison de Monsieur Dupont est dessinée, et son schéma unifilaire est fait.', async () => {
    await survoler(onglet('Schéma unifilaire'));
    await attendre(0.6);
    await survoler(onglet('Plan de position'));
  });
  await parle('Maintenant, on relie les deux. On met chaque prise, chaque lampe, à sa place dans la maison.');

  chapitre('Une lettre par circuit');
  await parle('Regardez à gauche. A, B, C, D. Ce sont les circuits du schéma. Les mêmes lettres.', async () => {
    const a = await lettre('A').boundingBox();
    const g = await lettre('G').boundingBox();
    await cadre([a.x, a.y, a.width, g.y + g.height - a.y], 4);
    await survoler(lettre('A'));
  });
  await parle('Je clique sur A, les prises du séjour. Et voilà les quatre prises, qui attendent d’être placées.', async () => {
    rien();
    await clic(lettre('A'), { apres: 0.4 });
    await photo('lettre');
  });
  await parle('Je prends la première, et je clique sur le mur.', async () => {
    await clic(premier());
    await surPlan(150, 1200, { apres: 0.4 });
  });
  await parle('Elle s’est collée au mur, dans le bon sens. Et son nom est écrit à côté : A1.', async () => {
    const [x, y] = await ecran(150, 1200);
    await survoler([x + 230, y + 170]);
    await zoom([x - 40, y - 40, 120, 90], 700);
    await bulle([x - 12, y - 14, 40, 36], 'A1, comme dans le schéma', 'droite');
    await photo('a1');
  });
  await parle('Pas besoin de retourner à gauche. La suivante est déjà au bout de la souris. A2, A3, et A4.', async () => {
    rien();
    await pres(...SEJOUR);
    for (const [x, y] of [
      [150, 6300],
      [1300, 6850],
      [5350, 6200],
    ])
      await surPlan(x, y, { apres: 0.35 });
    await lacher();
  });
  await parle('Et maintenant, le A est devenu gris. Ça veut dire que tout le circuit est posé.', async () => {
    await zoom([0, 280, 420, 300], 900);
    await cadre(lettre('A'), 3);
    await photo('gris');
  });

  chapitre('Les interrupteurs et les lampes');
  await parle(
    'Le circuit B, c’est l’éclairage. L’interrupteur du hall, près de la porte, du côté de la poignée. Puis sa lampe, au milieu.',
    async () => {
      rien();
      large();
      await clic(lettre('B'), { apres: 0.3 });
      await clic(premier());
      await pres(...HALL);
      await surPlan(7450, 6850, { apres: 0.5 });
      await surPlan(6750, 4400, { apres: 0.4 });
    },
  );
  await parle('Les deux s’appellent B1. C’est normal : cet interrupteur commande cette lampe.', async () => {
    const [x, y] = await ecran(6750, 4400);
    await survoler([x + 330, y + 30]);
    await bulle([x - 14, y - 14, 28, 36], 'B1', 'gauche', 40);
    const [a, b] = await ecran(7450, 6850);
    await bulle([a - 14, b - 14, 40, 24], 'B1 aussi', 'droite', 40);
    await photo('b1');
  });
  await parle('Puis la salle de bains. Un interrupteur, une lampe.', async () => {
    rien();
    await surPlan(8150, 5500);
    await surPlan(9500, 5200);
  });
  await parle('Et le séjour, avec ses deux va-et-vient. Un près de la porte, un près de l’escalier. Et la lampe.', async () => {
    await pres(...SEJOUR);
    await surPlan(5350, 5550);
    await surPlan(5350, 3500);
    await surPlan(2700, 2600);
    await lacher();
    await photo('eclairage');
  });
  await parle('Le four et le lave-vaisselle vont dans la cuisine. Le lave-linge et le sèche-linge, dans la salle de bains.', async () => {
    large();
    for (const [l, x, y] of [
      ['D', 5650, 1000],
      ['F', 9900, 150],
      ['E', 10850, 6200],
      ['G', 10200, 6850],
    ]) {
      await clic(lettre(l), { apres: 0.15 });
      await clic(premier(), { apres: 0.1 });
      await surPlan(x, y);
      await lacher();
    }
    await photo('appareils');
  });

  chapitre('Le coffret, le compteur et la terre');
  await parle('L’éclair, ici, c’est pour le tableau, le compteur, et la terre. Le règlement les demande aussi sur le plan.', async () => {
    await clic(rail('Tableau, compteur et terre'), { apres: 0.3 });
    await cadre(rail('Tableau, compteur et terre'), 3);
    await photo('tableau');
  });
  await parle('Le compteur, dans le hall. Le coffret, juste à côté. Et la prise de terre, dehors.', async () => {
    rien();
    for (const [n, x, y] of [
      ['Compteur kWh', 5650, 5900],
      ['Coffret (tableau)', 5650, 6500],
      ['Prise de terre (premier', 11900, 3000],
    ]) {
      if (
        !(await dansTiroir(n)
          .isVisible()
          .catch(() => false))
      )
        await clic(rail('Tableau, compteur et terre'), { apres: 0.2 });
      await clic(dansTiroir(n), { apres: 0.1 });
      await surPlan(x, y, { apres: 0.3 });
      await lacher();
    }
    await pres(5300, 3200, 12400, 7200);
    await photo('compteur');
  });

  chapitre('L’étage');
  await parle('Les prises des chambres, le circuit C, sont à l’étage. En bas, je clique sur étage.', async () => {
    large();
    await cadre(etage('Étage'), 4);
    await clic(etage('Étage'), { apres: 0.4 });
  });
  await parle('Et je pose. Une dans chaque chambre. Le C devient gris à son tour.', async () => {
    rien();
    await clic(lettre('C'), { apres: 0.2 });
    await clic(premier());
    await surPlan(150, 1200, { apres: 0.4 });
    await surPlan(10850, 1200);
    await lacher();
    await photo('etage');
  });

  chapitre('Déplacer, tourner, changer');
  await parle('Une prise au mauvais endroit ? Je la tire avec la souris. Elle reste collée au mur.', async () => {
    await clic(etage('Rez-de-chaussée'), { apres: 0.4 });
    await pres(-300, 3200, 6500, 7400);
    await glisser(await ecran(1300, 6910), await ecran(3600, 6900));
    await attendre(0.4);
    await photo('deplacer');
  });
  await parle(
    'Avec le clic droit, un menu s’ouvre. Tourner, mettre une prise double, une prise étanche. Le schéma change aussi, tout seul.',
    async () => {
      await touche('Escape');
      large();
      await clic(await ecran(3600, 6900), { droit: true, apres: 0.6 });
      await verifier('menu ouvert', await page.locator('.menu-rapide').isVisible());
      const n = page.locator('.menu-rapide').getByRole('button', { name: '2', exact: true }).first();
      await survoler(n);
      await photo('menu');
      await clic(n, { apres: 0.4 });
      await touche('Escape');
      await photo('double');
    },
  );
  await parle('Un double-clic, et on peut la mettre dans un autre circuit. Ça, on le verra dans la vidéo suivante.', async () => {
    await clic(await ecran(3600, 6900), { double: true, apres: 0.6 });
    await photo('attribuer');
  });
  await parle('Les symboles sont trop petits, ou trop grands ? À droite, rétrécir, agrandir. Et cette taille pour tous.', async () => {
    await touche('Escape');
    const b = page.getByRole('button', { name: 'Cette taille pour tous' }).first();
    if (!(await b.isVisible().catch(() => false))) await clic(await ecran(3600, 6900), { apres: 0.4 });
    await zoom(b, 1000);
    await cadre(b, 4);
  });

  chapitre('Les boutons du haut');
  await parle('Vous vous demandez où est cette prise dans le schéma ? Sur le schéma. Et il vous la montre.', async () => {
    rien();
    large();
    await clic(bouton('Sur le schéma'), { apres: 0.9 });
    await photo('surschema');
  });
  await parle('Dans l’autre sens aussi, vous avez côte à côte. Le plan et le schéma, en même temps.', async () => {
    await clic(onglet('Plan de position'), { apres: 0.4 });
    await touche('Escape');
    await clic(bouton('Côte à côte'), { apres: 0.8 });
    await photo('cote');
  });
  await parle('Une couleur par circuit, c’est très pratique pour s’y retrouver, sur le chantier.', async () => {
    await clic(bouton('Côte à côte'), { apres: 0.4 });
    await toutVoir();
    await o.casesDuPlan();
    await clic(page.getByLabel('Une couleur par circuit'), { apres: 0.5 });
    await pres(-300, -300, 11300, 7300);
    await photo('couleur');
  });
  await parle('Et je décoche, tout redevient noir. C’est comme vous préférez.', async () => {
    await clic(page.getByLabel('Une couleur par circuit'), { apres: 0.3 });
  });
  await parle('Plusieurs, pour prendre des symboles l’un après l’autre. Tout, pour tout prendre d’un coup.', async () => {
    await zoom(bouton('Plusieurs'), 800);
    await survoler(bouton('Plusieurs'));
    await bulle(bouton('Plusieurs'), 'Un après l’autre', 'bas', 50);
    await attendre(1.2);
    await survoler(bouton('Tout'));
    await bulle(bouton('Tout'), 'Tout d’un coup', 'bas', 120);
  });
  await parle('Et recoller, si des prises se sont décollées de leur mur. Elles y retournent toutes.', async () => {
    rien();
    large();
    await survoler(
      page
        .locator('button')
        .filter({ hasText: /^\s*Recoller\s*$/ })
        .first(),
    );
  });

  chapitre('Vérifier que rien ne manque');
  await parle('Le meilleur pour la fin : vérifier. Le logiciel compare le plan et le schéma.', async () => {
    await clic(bouton('Vérifier'), { apres: 0.6 });
    await photo('verifier');
  });
  await parle('Ici, il me dit ce qui est dans le schéma, et pas encore sur le plan. Il reste le coffret du garage.', async () => {
    const c = page.getByText('Tableau de répartition Garage').first();
    await zoom(c, 900);
    await cadre(c, 4);
  });
  await parle('Quand cette liste est vide, votre plan est complet.', async () => large());
  await parle(
    'Dans la prochaine vidéo, on fait le contraire. On commence par le plan, et le schéma se dessine tout seul. À tout de suite.',
    async () => {
      rien();
      await touche('Escape');
      await clic(page.getByRole('button', { name: /^Fermer/ }).last()).catch(() => {});
      await toutVoir();
      await photo('fin');
      await sauver('dupont-07');
    },
  );
}
