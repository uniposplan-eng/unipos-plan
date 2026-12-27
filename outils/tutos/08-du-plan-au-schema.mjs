// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
import { RETRAIT } from './06-dessiner-la-maison.mjs';

export const VIDEO = {
  titre: 'UniPos Plan, vidéo 8 : du plan de position vers le schéma unifilaire',
  montrer: [
    'Commencer par le plan : poser les prises, les interrupteurs et les lampes dans la maison, dire quel interrupteur allume quelle lampe, et le schéma se dessine tout seul.',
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
    sauver,
    suite,
    toutVoir,
    verifier,
    touche,
    rail,
    bouton,
    choisir,
    pres,
  } = o;
  const MAISON = [-300, -300, 11300, 7300];
  const surPlan = (x, y, q) => o.surPlan(x + RETRAIT[0], y + RETRAIT[1], q);
  const ecran = (x, y) => o.ecran(x + RETRAIT[0], y + RETRAIT[1]);
  const etage = (nom) =>
    page
      .locator('button')
      .filter({ hasText: new RegExp(`^${nom}`) })
      .last();
  const RACCORDER = 'À raccorder : poser prises, interrupteurs et lampes avant de faire le schéma';
  const tiroir = (nom) => page.locator('.tiroir-raccorder-titre').filter({ hasText: nom }).first();
  const prendre = async (dans, nom) => {
    if (
      !(await tiroir(dans)
        .isVisible()
        .catch(() => false))
    )
      await clic(rail(RACCORDER), { apres: 0.2 });
    if ((await tiroir(dans).getAttribute('aria-expanded')) !== 'true') await clic(tiroir(dans), { apres: 0.2 });
    const b = page.locator('.palette-panneau').getByRole('button', { name: nom, exact: true }).first();
    await clic(b, { apres: 0.15 });
  };
  const attribuer = () => page.getByRole('button', { name: /^Attribuer à un circuit/ }).first();
  const liste = (i) => page.locator('.attribuer-circuit select').nth(i);
  const lampes = [
    [2700, 2600],
    [8200, 2300],
    [6750, 4300],
    [9500, 5200],
  ];
  const inters = [
    [5350, 5550],
    [7100, 3250],
    [8150, 5500],
  ];
  const vv = [
    [7850, 5600],
    [5650, 5600],
  ];
  await ouvrir(suite('dupont-07'), 'plan');

  await parle('Bonjour. La dernière fois, on est partis du schéma, pour remplir le plan. Aujourd’hui, on fait l’inverse.');
  await parle(
    'Souvent, on visite la maison avec le client. Il vous montre où il veut ses prises et ses lampes. Alors, on commence par le plan.',
  );
  await parle('On va le faire pour l’étage de Monsieur Dupont. Il n’a pas encore d’éclairage.', async () => {
    await clic(etage('Étage'), { apres: 0.5 });
    await toutVoir();
  });

  chapitre('Poser sans circuit : à raccorder');
  await parle('À gauche, je prends la petite prise de courant. Ça s’appelle : à raccorder.', async () => {
    await clic(rail(RACCORDER), { apres: 0.4 });
    await cadre(rail(RACCORDER), 3);
    await photo('raccorder');
  });
  await parle(
    'Tout est rangé dans des tiroirs. Les prises, les interrupteurs, l’éclairage, la cuisine, le chauffage, et ainsi de suite.',
    async () => {
      rien();
      const b = await page.locator('.palette-plan .palette-panneau').first().boundingBox();
      await cadre([b.x, b.y, b.width, b.height], -2);
      await survoler([b.x + 60, b.y + 200]);
      await attendre(1);
      await survoler([b.x + 60, b.y + 420]);
    },
  );
  await parle('Je commence par les lampes. Une dans chaque chambre, une sur le palier, une dans la salle de bains.', async () => {
    rien();
    await prendre('Éclairage', 'Point lumineux');
    await pres(...MAISON);
    for (const p of lampes) await surPlan(...p, { apres: 0.3 });
    await touche('Escape');
  });
  await parle('Vous voyez le point d’interrogation ? Ça veut dire que cette lampe n’a pas encore de circuit.', async () => {
    const [x, y] = await ecran(...lampes[1]);
    await zoom([x - 60, y - 40, 120, 90], 800);
    await bulle([x - 14, y - 14, 28, 38], 'Pas encore de circuit', 'droite');
    await photo('question');
  });
  await parle('Les interrupteurs, maintenant. Toujours près de la porte, du côté de la poignée.', async () => {
    rien();
    large();
    await prendre('Interrupteurs', 'Interrupteur unipolaire');
    await pres(...MAISON);
    for (const p of inters) await surPlan(...p, { apres: 0.3 });
    await touche('Escape');
  });
  await parle('Et deux va-et-vient, pour allumer le palier des deux côtés.', async () => {
    large();
    await prendre('Interrupteurs', 'Va-et-vient');
    await pres(...MAISON);
    for (const p of vv) await surPlan(...p, { apres: 0.3 });
    await touche('Escape');
    await photo('inters');
  });

  chapitre('Relier : quel interrupteur allume quoi');
  await parle(
    'Mais le logiciel ne peut pas deviner quel interrupteur allume quelle lampe. C’est à vous de lui dire. Avec relier.',
    async () => {
      large();
      await cadre(bouton('Relier'), 3);
      await clic(bouton('Relier'), { apres: 0.5 });
      await photo('relier');
    },
  );
  await parle('Je clique sur l’interrupteur de la chambre un, puis sur sa lampe. Ils prennent la même couleur.', async () => {
    rien();
    await pres(...MAISON);
    await surPlan(...inters[0], { apres: 0.4 });
    await surPlan(...lampes[0], { apres: 0.4 });
    await photo('relier1');
  });
  await parle('Chambre deux. Salle de bains. Et le palier : les deux va-et-vient, et la lampe.', async () => {
    for (const p of [inters[1], lampes[1], inters[2], lampes[3], vv[0], vv[1], lampes[2]]) await surPlan(...p, { apres: 0.4 });
    await photo('relier2');
  });
  await parle('Une couleur, c’est un groupe. C’est fini, je clique sur terminé.', async () => {
    large();
    const b = page.locator('.bande-liaison').getByRole('button', { name: 'Terminé' }).first();
    await cadre(b, 4);
    await attendre(0.8);
    rien();
    await clic(b);
  });

  chapitre('Attribuer à un circuit');
  await parle('Il reste à mettre tout ça dans un circuit. J’allume plusieurs, et je choisis les quatre lampes.', async () => {
    rien();
    await clic(bouton('Plusieurs'), { apres: 0.3 });
    await pres(...MAISON);
    for (const p of lampes) await surPlan(...p, { apres: 0.2 });
    await photo('choix');
  });
  await parle(
    'À droite, il me propose un nouveau circuit. Et en dessous, le différentiel. Je prends le D2, celui des chambres.',
    async () => {
      large();
      await cadre(liste(0), 4);
      await survoler(liste(0));
      await attendre(1.4);
      const texte = await liste(1).evaluate((s) => [...s.options].map((x) => x.text).find((x) => x.startsWith('D2')));
      await cadre(liste(1), 4);
      await choisir(liste(1), { label: texte });
      await photo('d2');
    },
  );
  await parle('Et je clique sur attribuer. Les interrupteurs suivent leurs lampes, puisqu’ils sont reliés.', async () => {
    rien();
    await clic(attribuer(), { apres: 0.8 });
    await photo('attribue');
  });
  await parle('Les points d’interrogation ont disparu. Chaque lampe a sa lettre, et son numéro.', async () => {
    await touche('Escape');
    const [x, y] = await ecran(...lampes[1]);
    await zoom([x - 60, y - 40, 120, 90], 800);
    await attendre(1);
  });

  chapitre('Les prises, dans un circuit qui existe déjà');
  await parle('Les prises, maintenant. J’en ajoute deux dans les chambres.', async () => {
    large();
    await clic(bouton('Plusieurs'), { apres: 0.2 });
    await prendre('Prises', 'Prise double');
    await pres(...MAISON);
    await surPlan(150, 6000, { apres: 0.3 });
    await surPlan(5650, 1200, { apres: 0.3 });
    await touche('Escape');
  });
  await parle(
    'Il y a déjà un circuit pour les chambres, c’est le C. Je les choisis toutes les deux, et dans la liste, je prends le circuit C.',
    async () => {
      large();
      await touche('Escape', 0.1);
      await clic(bouton('Plusieurs'), { apres: 0.2 });
      await surPlan(150, 6000, { apres: 0.2 });
      await surPlan(5650, 1200, { apres: 0.3 });
      const texte = await liste(0).evaluate((s) => [...s.options].map((x) => x.text).find((x) => x.startsWith('Circuit C')));
      await cadre(liste(0), 4);
      await choisir(liste(0), { label: texte });
      await attendre(0.5);
      await clic(attribuer(), { apres: 0.7 });
      const c = (await o.symbolesPlan()).filter((x) => /^C\d/.test(x.repere ?? ''));
      verifier(`quatre prises C (${c.length})`, c.length === 4);
      await photo('c34');
    },
  );
  await parle('Voilà. Les prises C3 et C4, à la suite des deux autres.', async () => {
    rien();
    await touche('Escape');
    const [x, y] = await ecran(150, 6000);
    await pres(...MAISON);
    await bulle([x - 10, y - 16, 40, 40], 'À la suite : C3', 'droite');
  });

  chapitre('Un appareil sur une prise');
  await parle('Un appareil, à présent. Monsieur Dupont veut un congélateur dans la cuisine. Je redescends.', async () => {
    rien();
    large();
    await clic(bouton('Plusieurs'), { apres: 0.2 });
    await clic(etage('Rez-de-chaussée'), { apres: 0.5 });
  });
  await parle('Ici, je choisis comment il est raccordé. Par une prise. Et je pose le congélateur.', async () => {
    await clic(rail(RACCORDER), { apres: 0.3 });
    const b = page.locator('.palette-panneau').getByRole('button', { name: 'Une prise', exact: true }).first();
    await clic(b, { apres: 0.4 });
    await cadre(b, 4);
    await attendre(0.6);
    rien();
    await prendre('Cuisine et électroménager', 'Congélateur');
    await surPlan(10850, 1500, { apres: 0.4 });
    await touche('Escape');
    await photo('congelateur');
  });
  await parle('La prise et l’appareil sont arrivés ensemble, avec leur petit cordon.', async () => {
    const [x, y] = await ecran(10700, 1500);
    await zoom([x - 60, y - 45, 120, 90], 800);
    await attendre(0.8);
  });
  await parle('Son propre circuit, sous le D3. Et j’attribue.', async () => {
    large();
    await surPlan(10700, 1500, { apres: 0.4 });
    const texte = await liste(1).evaluate((s) => [...s.options].map((x) => x.text).find((x) => x.startsWith('D3')));
    await choisir(liste(1), { label: texte });
    await cadre(liste(1), 4);
    await photo('d3');
    await attendre(0.6);
    rien();
    await clic(attribuer(), { apres: 0.7 });
  });
  await parle('Dans cette liste, il y a aussi : nouveau différentiel trente milliampères. C’est pour quand vos différentiels sont pleins.');

  chapitre('Le schéma s’est dessiné tout seul');
  await parle('Et maintenant, regardez le schéma unifilaire.', async () => {
    await touche('Escape');
    await clic(onglet('Schéma unifilaire'), { apres: 0.4 });
    await toutVoir();
    await photo('schema');
  });
  await parle(
    'Le circuit d’éclairage de l’étage est là, avec ses interrupteurs, ses va-et-vient et ses lampes. Le logiciel a tout dessiné.',
    async () => {
      await zoom(await o.noeud({ type: 'interrupteur' }, -1), 700);
      await attendre(1);
      await photo('zoom');
    },
  );
  await parle(
    'Il a mis le disjoncteur et le câble. Vérifiez toujours, et changez ce qu’il faut. Le plus simple, c’est de lui donner un nom.',
    async () => {
      large();
      await toutVoir();
    },
  );

  chapitre('Côte à côte');
  await parle('Il y a encore une façon de faire. Côte à côte. Le schéma à gauche, le plan à droite.', async () => {
    await clic(onglet('Plan de position'), { apres: 0.4 });
    await clic(bouton('Côte à côte'), { apres: 0.8 });
    await photo('cote');
  });
  await parle(
    'Je choisis une prise sur le plan. Et les circuits où elle peut aller s’allument en orange. Un clic, et c’est fait.',
    async () => {
      await surPlan(3600, 6850, { apres: 0.8 });
      await photo('cote2');
    },
  );
  await parle(
    'Voilà. Du schéma vers le plan, ou du plan vers le schéma, c’est vous qui choisissez. Et vous pouvez mélanger les deux.',
    async () => {
      await touche('Escape');
      await clic(bouton('Côte à côte'), { apres: 0.4 });
      await toutVoir();
      await photo('fin');
      await sauver('dupont-08');
    },
  );
  await parle(
    'Dans la prochaine vidéo, on va dans un immeuble, voir les télérupteurs, les contacteurs et les minuteries. À tout de suite.',
  );
}
