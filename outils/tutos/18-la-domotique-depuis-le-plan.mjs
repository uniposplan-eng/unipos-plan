// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
export const VIDEO = {
  titre: 'UniPos Plan, vidéo 18 : la domotique en partant du plan',
  montrer: [
    'La même domotique faite de trois façons en partant du plan de position : un câble par bouton avec des relais, sans relais, puis un bus. Poser les boutons et les lampes, les attribuer, poser le module et relier chaque bouton à sa lampe.',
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
    touche,
    choisir,
    bouton,
    photo,
    ouvrir,
    sauver,
    suite,
    toutVoir,
    rail,
    element,
    noeud,
    verifier,
  } = o;
  const RACCORDER = 'À raccorder : poser prises, interrupteurs et lampes avant de faire le schéma';
  const MAISON = [-300, -300, 11300, 7300];
  const lampes = [
    [2700, 2600],
    [8200, 2300],
    [6750, 4300],
  ];
  const bps = [
    [5350, 5550],
    [7100, 3250],
    [5650, 5600],
    [7850, 5600],
  ];
  const menu = page.locator('.menu-rapide');
  const surPlan = ([x, y], q) => o.surPlan(x + 700, y + 300, q);
  const ecran = ([x, y]) => o.ecran(x + 700, y + 300);
  const bp = (i) => noeud({ type: 'bouton-poussoir' }, i);
  const vers = (...zones) => {
    const x = Math.min(...zones.map((z) => z[0]));
    const y = Math.min(...zones.map((z) => z[1]));
    return [x, y, Math.max(...zones.map((z) => z[0] + z[2])) - x, Math.max(...zones.map((z) => z[1] + z[3])) - y];
  };
  const etage = (nom) =>
    page
      .locator('button')
      .filter({ hasText: new RegExp(`^${nom}`) })
      .last();
  const tiroir = (nom) => page.locator('.tiroir-raccorder-titre').filter({ hasText: nom }).first();
  const prendre = async (dans, nom) => {
    if (
      !(await tiroir(dans)
        .isVisible()
        .catch(() => false))
    )
      await clic(rail(RACCORDER), { apres: 0.2 });
    if ((await tiroir(dans).getAttribute('aria-expanded')) !== 'true') await clic(tiroir(dans), { apres: 0.2 });
    await clic(page.locator('.palette-panneau').getByRole('button', { name: nom, exact: true }).first(), { apres: 0.15 });
  };
  const liste = (i) => page.locator('.attribuer-circuit select').nth(i);
  const attribuer = () => page.getByRole('button', { name: /^Attribuer à un circuit/ }).first();
  const lacher = async () => {
    await touche('Escape', 0.1);
    await touche('Escape', 0.1);
  };
  /** Choisit des points du plan et les met dans un nouveau circuit, sous le D2. */
  const nouveauCircuit = async (points) => {
    if ((await bouton('Plusieurs').getAttribute('aria-pressed')) !== 'true') await clic(bouton('Plusieurs'), { apres: 0.2 });
    for (const p of points) await surPlan(p, { apres: 0.12 });
    const d2 = await liste(1).evaluate((s) => [...s.options].map((x) => x.text).find((x) => x.startsWith('D2')));
    await choisir(liste(1), { label: d2 });
    await attendre(0.3);
    await clic(attribuer(), { apres: 0.7 });
    await touche('Escape');
  };
  /** Éléments de l'étage dans le schéma : { id, type, repere, mere, suite } des boutons ou des lampes, dans l'ordre du plan. */
  const points = (type) =>
    page.evaluate(
      async ([type]) => {
        const { lireEtat } = await import('/src/editeur/etat.ts');
        const { numeroter } = await import('/src/modele/numerotation.ts');
        const { trouver } = await import('/src/modele/arbre.ts');
        const d = lireEtat().document;
        const num = numeroter(d.schema);
        const { lireEtatPlan } = await import('/src/plan/etat-plan.ts');
        const p = d.plan.pages[lireEtatPlan().page];
        return p.symboles
          .map((s) => trouver(d.schema, s.noeudId))
          .filter((x) => x && x.noeud.type === type)
          .map((x) => ({
            id: x.noeud.id,
            mere: x.ancetres.at(-1).id,
            derriere: x.ancetres.map((a) => (a.type === 'relais' ? 'relais' : a.type)).join(' '),
            repere: `${num.get(x.noeud.id)?.circuit ?? ''}${num.get(x.noeud.id)?.numero ?? ''}`,
          }));
      },
      [type],
    );
  /** Pose un module sur le câble, au premier point orange : il prend toutes les lignes. */
  const poserSur = async (nom, cable) => {
    await o.categorie('Domotique');
    await clic(element(nom), { apres: 0.3 });
    const r = await page.locator(`circle.emplacement[data-action="enfant"][data-parent="${cable}"][data-index="0"]`).first().boundingBox();
    await clic([r.x, r.y, r.width, r.height], { apres: 0.6 });
    await lacher();
    await o.fermerBibliotheque();
    await toutVoir();
  };
  /** Clic droit sur le bouton, « ce bouton commande », et la lampe cochée (ou son relais, si elle en a déjà un). */
  const cocher = async (i, l, apres = 0.5) => {
    await clic(await bp(i), { droit: true, apres: 0.5 });
    await clic(menu.getByRole('button', { name: /^Domotique : ce bouton commande/ }), { apres: 0.5 });
    const rep = (await points('point-lumineux'))[l].repere;
    await clic(menu.getByLabel(new RegExp(`${rep}$`)).first(), { apres });
  };
  const repartir = async () => {
    await ouvrir(suite('domotique-18'), 'plan');
    await clic(etage('Étage'), { apres: 0.4 });
    await toutVoir();
  };
  await ouvrir(suite('dupont-07'), 'plan');
  await toutVoir();

  await parle('Bonjour. La domotique, on l’a déjà dessinée, dans le schéma. Aujourd’hui, on part du plan de position.');
  await parle(
    'Et on va la faire de trois façons. Les mêmes boutons, les mêmes lampes. C’est seulement le câblage qui change.',
    async () => {
      await attendre(1.5);
      await clic(etage('Étage'), { apres: 0.5 });
      await toutVoir();
    },
  );

  chapitre('Les boutons et les lampes sur le plan');
  await parle('On est à l’étage, chez Monsieur Dupont. Je prends à raccorder, éclairage, et je pose trois lampes.', async () => {
    await clic(rail(RACCORDER), { apres: 0.4 });
    await prendre('Éclairage', 'Point lumineux');
    await o.pres(...MAISON);
    for (const p of lampes) await surPlan(p, { apres: 0.3 });
    await touche('Escape');
  });
  await parle('Puis le tiroir des boutons-poussoirs. En domotique, on ne met pas d’interrupteurs, on met des boutons.', async () => {
    large();
    await prendre('Boutons-poussoirs', 'Bouton-poussoir');
    await photo('tiroir');
  });
  await parle('Un dans chaque chambre, près de la porte. Et deux sur le palier, un de chaque côté.', async () => {
    await o.pres(...MAISON);
    for (const p of bps) await surPlan(p, { apres: 0.4 });
    await touche('Escape');
    await photo('base');
    await sauver('domotique-18');
  });
  await parle('Le plan est prêt. Il servira pour les trois façons. On commence.', async () => {
    large();
  });

  chapitre('Première façon : un câble par bouton, avec des relais');
  await parle('Première façon. Chaque bouton a son propre câble, qui revient au coffret. Et là, un relais allume la lampe.');
  await parle(
    'J’allume plusieurs, et je choisis tout : les boutons et les lampes. Un nouveau circuit, sous le D2. Et j’attribue.',
    async () => {
      await nouveauCircuit([...bps, ...lampes]);
      await photo('attribue');
    },
  );
  await parle('Le schéma s’est dessiné. Mes boutons et mes lampes sont sur le même circuit, l’un à côté de l’autre.', async () => {
    await clic(onglet('Schéma unifilaire'), { apres: 0.4 });
    await toutVoir();
    const [b] = await points('bouton-poussoir');
    await verifier(
      'quatre boutons et trois lampes sur le circuit',
      (await points('point-lumineux')).every((l) => l.mere === b.mere),
    );
    await zoom(vers(await bp(0), await bp(3), await noeud({ type: 'point-lumineux' }, -1)), 620);
    await photo('schema');
  });
  await parle('Il manque le cerveau. Domotique, module domotique. Je le pose sur le point orange, tout en bas du câble.', async () => {
    large();
    const [b] = await points('bouton-poussoir');
    await poserSur('Module domotique', b.mere);
    await photo('module');
  });
  await parle('Et regardez : il a pris toutes les lignes derrière lui.', async () => {
    const [b] = await points('bouton-poussoir');
    await verifier('le module a pris les lignes', /module$/.test(b.derriere));
    await zoom(vers(await noeud({ type: 'module' }), await bp(0), await noeud({ type: 'point-lumineux' }, -1)), 620);
    await cadre(await noeud({ type: 'module' }), 5);
  });
  await parle('Maintenant, je relie. Clic droit sur le premier bouton, ce bouton commande, et je coche sa lampe.', async () => {
    rien();
    large();
    await attendre(0.8);
    await cocher(0, 0);
    await photo('coche');
  });
  await parle('Avec un relais. Il se met tout seul, entre le bouton et la lampe.', async () => {
    await zoom(menu, 760);
    await clic(menu.getByText(/^Avec un relais/).first(), { apres: 0.6 });
    await lacher();
    large();
    await toutVoir();
    await zoom(vers(await bp(0), await noeud({ type: 'relais' })), 520);
    await photo('relais');
  });
  await parle('Pareil pour la chambre deux.', async () => {
    large();
    await cocher(1, 1);
    await clic(menu.getByText(/^Avec un relais/).first(), { apres: 0.5 });
    await lacher();
    await toutVoir();
  });
  await parle('Sur le palier, il y a deux boutons pour une seule lampe. Le premier, avec un relais.', async () => {
    await cocher(2, 2);
    await clic(menu.getByText(/^Avec un relais/).first(), { apres: 0.5 });
    await lacher();
    await toutVoir();
    await photo('palier');
  });
  await parle('Et le deuxième, je coche la même lampe. Il vient se mettre avec le premier.', async () => {
    await cocher(3, 2);
    if (
      await menu
        .getByText(/^Avec un relais/)
        .first()
        .isVisible()
        .catch(() => false)
    )
      await clic(menu.getByText(/^Avec un relais/).first(), { apres: 0.4 });
    await lacher();
    await toutVoir();
    await verifier('trois relais', (await o.combien({ type: 'relais' })) === 3);
    await zoom(
      vers(await noeud({ type: 'module' }), await bp(3), await noeud({ type: 'relais' }, 0), await noeud({ type: 'relais' }, -1)),
      620,
    );
    await photo('un');
  });
  await parle('On lit de gauche à droite. Le bouton, le relais, la lampe.');
  await parle('Et sur le plan, chaque bouton a pris le nom de sa lampe. Les deux boutons du palier portent le même.', async () => {
    large();
    await clic(onglet('Plan de position'), { apres: 0.5 });
    await o.pres(...MAISON);
    await attendre(1);
    const [a, b] = await ecran(bps[2]);
    const [c, d] = await ecran(bps[3]);
    await cadre([a - 14, b - 14, 34, 44], 0);
    await cadre([c - 20, d - 14, 34, 44], 0);
    await photo('plan1');
  });
  await parle('Et dans le coin, une petite fenêtre montre la domotique, comme dans le schéma. Pratique pour vérifier.', async () => {
    rien();
    large();
    const f = page.getByText('Schéma de la domotique', { exact: true }).first();
    const b = await f.boundingBox();
    await survoler(f);
    await zoom([b.x - 10, b.y - 14, 330, 340], 700);
    await photo('fenetre');
    await attendre(1.2);
  });

  chapitre('Deuxième façon : sans relais');
  await parle('Deuxième façon. Je repars du même plan. Les câbles sont les mêmes, un par bouton.', async () => {
    rien();
    large();
    await repartir();
  });
  await parle('Mais ici, les relais sont déjà dans le module. Alors, on ne les dessine pas.', async () => {
    await nouveauCircuit([...bps, ...lampes]);
  });
  await parle('Même début. Je pose le module sur le câble.', async () => {
    await clic(onglet('Schéma unifilaire'), { apres: 0.4 });
    await toutVoir();
    const [b] = await points('bouton-poussoir');
    await poserSur('Module domotique', b.mere);
  });
  await parle('Clic droit, ce bouton commande, sa lampe. Et cette fois : sans relais.', async () => {
    await cocher(0, 0, 0.8);
    const s = menu.getByText(/^Sans relais/).first();
    await cadre(s, 3);
    await photo('sans');
    await attendre(0.8);
    rien();
    await clic(s, { apres: 0.5 });
    await lacher();
    await toutVoir();
  });
  await parle('Je fais pareil pour les autres.', async () => {
    for (const [i, l] of [
      [1, 1],
      [2, 2],
      [3, 2],
    ]) {
      await cocher(i, l, 0.3);
      const s = menu.getByText(/^Sans relais/).first();
      if (await s.isVisible().catch(() => false)) await clic(s, { apres: 0.3 });
      await lacher();
    }
    await toutVoir();
  });
  await parle('Voilà. Un bouton, une lampe, et rien entre les deux. C’est plus court.', async () => {
    await verifier('aucun relais', (await o.combien({ type: 'relais' })) === 0);
    await zoom(vers(await noeud({ type: 'module' }), await bp(0), await bp(3), await noeud({ type: 'point-lumineux' }, -1)), 620);
    await photo('deux');
  });

  chapitre('Troisième façon : le bus');
  await parle('Troisième façon : le bus. Un seul petit câble, qui passe d’un bouton à l’autre.', async () => {
    large();
    await repartir();
  });
  await parle('Ici, les boutons et les lampes sont séparés. Alors, je fais deux circuits. D’abord les quatre boutons.', async () => {
    await nouveauCircuit(bps);
  });
  await parle('Et ensuite les trois lampes, dans un autre circuit.', async () => {
    await nouveauCircuit(lampes);
    await photo('circuits');
  });
  await parle('Dans le schéma, sur le circuit des boutons, je pose l’alimentation de la domotique.', async () => {
    await clic(onglet('Schéma unifilaire'), { apres: 0.4 });
    await toutVoir();
    const [b] = await points('bouton-poussoir');
    const [l] = await points('point-lumineux');
    await verifier('deux circuits', b.mere !== l.mere);
    await poserSur('Alimentation de la domotique', b.mere);
  });
  await parle('Et sur le circuit des lampes, le module domotique.', async () => {
    const [l] = await points('point-lumineux');
    await poserSur('Module domotique', l.mere);
    await photo('bus1');
  });
  await parle('Il me faut le câble du bus. Je cherche : TGGF. Et je le pose entre l’alimentation et le premier bouton.', async () => {
    const [b] = await points('bouton-poussoir');
    await o.categorie('Rechercher un élément');
    await o.remplir(page.getByPlaceholder('Rechercher un élément').first(), 'TGGF');
    await attendre(0.4);
    await photo('tggf');
    await clic(page.locator('.palette').getByRole('button', { name: 'Câble TGGF 1×4×0,8 encastré', exact: true }).first(), { apres: 0.3 });
    const r = await page.locator(`circle.emplacement[data-action="entre"][data-enfant="${b.id}"]`).first().boundingBox();
    await clic([r.x, r.y, r.width, r.height], { apres: 0.5 });
    await lacher();
    await o.fermerBibliotheque();
    await toutVoir();
    await photo('tggf2');
  });
  await parle('Puis, clic droit sur le bouton suivant : ce point, ponté depuis le point d’avant. Et les deux autres, pareil.', async () => {
    for (const i of [1, 2, 3]) {
      await clic(await bp(i), { droit: true, apres: i === 1 ? 0.5 : 0.2 });
      const p = menu.getByRole('button', { name: /^Ce point : ponté/ });
      if (i === 1) await cadre(p, 3);
      if (i === 1) await photo('ponte');
      if (i === 1) await attendre(1);
      rien();
      await clic(p, { apres: 0.3 });
      await lacher();
    }
    await toutVoir();
    await photo('bus2');
  });
  await parle('Vous voyez ? Le câble passe par tous les boutons, l’un après l’autre.', async () => {
    await zoom(vers(await noeud({ type: 'module' }, 0), await bp(0), await bp(3)), 620);
    await attendre(1);
  });
  await parle('Il reste à relier. C’est toujours le même geste. Je coche la lampe, et je choisis avec un relais.', async () => {
    large();
    for (const [i, l] of [
      [0, 0],
      [1, 1],
      [2, 2],
      [3, 2],
    ]) {
      await cocher(i, l, 0.3);
      const s = menu.getByText(/^Avec un relais/).first();
      if (await s.isVisible().catch(() => false)) await clic(s, { apres: 0.3 });
      await lacher();
    }
    await toutVoir();
    await photo('trois');
  });
  await parle(
    'D’un côté, les boutons. De l’autre, les relais et les lampes. Et le petit numéro, X1, X2, X3, dit qui commande quoi.',
    async () => {
      await verifier('trois relais', (await o.combien({ type: 'relais' })) === 3);
      await zoom(
        vers(await noeud({ type: 'module' }, 0), await bp(3), await noeud({ type: 'relais' }, -1), await noeud({ type: 'module' }, 1)),
        900,
      );
      await photo('trois2');
    },
  );
  await parle('Et le plan ? Il n’a pas bougé. Les boutons ont le nom de leur lampe, comme les autres fois.', async () => {
    large();
    await clic(onglet('Plan de position'), { apres: 0.5 });
    await toutVoir();
    await o.pres(...MAISON);
    await photo('plan3');
  });

  chapitre('Laquelle choisir ?');
  await parle(
    'Alors, laquelle choisir ? Regardez votre matériel. C’est lui qui décide : des relais à part, dedans, ou un bus.',
    async () => {
      large();
    },
  );
  await parle('Le plan reste le même, et le schéma montre ce qui est vraiment dans la maison. À tout de suite.');
}
