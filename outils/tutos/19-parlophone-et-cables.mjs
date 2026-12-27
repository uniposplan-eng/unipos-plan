// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
export const VIDEO = {
  titre: 'UniPos Plan, vidéo 19 : le parlophone et le chemin des câbles',
  montrer: [
    'Le comptage d’un parlophone dans l’onglet Matériel : la platine de rue, le moniteur et la gâche posés sur le plan, un câble par appareil jusqu’au coffret, un deuxième moniteur à l’étage, changer une quantité. Et le chemin des câbles : dans l’ordre des numéros ou au plus proche, par le plafond ou par le sol.',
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
    remplir,
    touche,
    photo,
    ouvrir,
    suite,
    toutVoir,
    rail,
    verifier,
  } = o;
  const LIBRES = 'Symboles libres (sans lien avec le schéma)';
  const GROUPE = 'Sonnette et parlophone';
  const MAISON = [-300, -300, 11300, 7500];
  const COFFRET = [5650, 6500];
  const PLATINE = [7750, 7200];
  const GACHE = [7150, 6950];
  const MONITEUR = [5650, 3860];
  const etage = (nom) =>
    page
      .locator('button')
      .filter({ hasText: new RegExp(`^${nom}`) })
      .last();
  const boite = async (l) => {
    const b = await l.boundingBox();
    return [b.x, b.y, b.width, b.height];
  };
  const mm = ([x, y]) => o.ecran(x + 700, y + 300);
  const autour = async (p) => {
    const [a, b] = await mm(p);
    return [a - 19, b - 19, 38, 38];
  };
  /** Prend un symbole libre et le pose sur le plan (la case s'ouvre s'il le faut). */
  const poserLibre = async (nom, [x, y]) => {
    if (!(await page.locator('.palette-plan .palette-panneau').count())) await clic(rail(LIBRES), { apres: 0.3 });
    const b = page.locator('.palette-plan .palette-panneau button').filter({ hasText: nom }).last();
    if (!(await b.isVisible().catch(() => false)))
      await clic(page.locator('.palette-plan .palette-panneau').getByText(GROUPE, { exact: true }).first(), { apres: 0.4 });
    await clic(b, { apres: 0.2 });
    await o.surPlan(x + 700, y + 300, { apres: 0.4 });
    await touche('Escape', 0.15);
  };
  /** Montre un appareil, puis le coffret où son câble revient. */
  const jusquAuCoffret = async (p) => {
    rien();
    await survoler(await mm(p));
    await cadre(await autour(p), 0);
    await attendre(1.1);
    await survoler(await mm(COFFRET));
    await cadre(await autour(COFFRET), 0);
  };
  const tiroir = (nom) => page.locator('summary').filter({ hasText: nom }).first();
  const ligne = (nom) => page.locator(`tr:has(input[value^="${nom}"])`).first();
  const quantite = (nom) => ligne(nom).locator('input').last();
  const metres = async () => Number((await quantite('Câble UTP').inputValue()).replace(',', '.'));
  const amener = async (l) => {
    await l.evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'smooth' }));
    await attendre(0.7);
  };
  const ouvrirTiroir = async (nom, temoin) => {
    if (!(await ligne(temoin).isVisible())) await clic(tiroir(nom), { apres: 0.4 });
    await amener(ligne(temoin));
  };
  await ouvrir(suite('dupont-10'), 'plan');
  await toutVoir();

  await parle(
    'Bonjour. Aujourd’hui, on compte. D’abord le parlophone. Et après, je vous montre par où passent les câbles, et comment le changer.',
  );
  await parle(
    'Monsieur Dupont en veut un. On sonne dans la rue, on se parle, et on ouvre la porte sans bouger. Combien de câble il me faut ?',
    async () => {
      await attendre(2.5);
      await o.pres(...MAISON);
    },
  );

  chapitre('La règle : tout revient au coffret');
  await parle('La règle est très simple. Dans un parlophone, tout revient au coffret. Un câble par appareil.', async () => {
    await attendre(1.5);
    const c = await autour(COFFRET);
    await survoler(await mm(COFFRET));
    await bulle(c, 'Tout revient ici', 'gauche', 60);
    await photo('regle');
  });

  chapitre('Poser les appareils sur le plan');
  await parle('Sur le plan, je prends les symboles libres. Et là : sonnette et parlophone.', async () => {
    rien();
    large();
    await clic(rail(LIBRES), { apres: 0.4 });
    await clic(page.locator('.palette-plan .palette-panneau').getByText(GROUPE, { exact: true }).first(), { apres: 0.5 });
    const b = page.locator('.palette-plan .palette-panneau button').filter({ hasText: 'Moniteur (intérieur)' }).last();
    await survoler(b);
    await photo('palette');
  });
  await parle('D’abord, la platine de rue. Elle va dehors, à côté de la porte d’entrée.', async () => {
    await poserLibre('Parlophone (extérieur)', PLATINE);
    await attendre(0.4);
    await cadre(await autour(PLATINE), 0);
    await photo('platine');
  });
  await parle('Ensuite, le moniteur. C’est l’écran, à l’intérieur. Je le mets dans le hall.', async () => {
    rien();
    await poserLibre('Moniteur (intérieur)', MONITEUR);
    await cadre(await autour(MONITEUR), 0);
  });
  await parle('Et la gâche électrique. C’est elle qui ouvre la porte. Elle se met dans le chambranle, du côté de la poignée.', async () => {
    rien();
    await poserLibre('Gâche électrique', GACHE);
    await cadre(await autour(GACHE), 0);
    await photo('poses');
  });
  await parle('Trois appareils, donc trois câbles. La platine, jusqu’au coffret.', async () => {
    rien();
    await o.pres(...MAISON);
    await attendre(1.2);
    await jusquAuCoffret(PLATINE);
  });
  await parle('Le moniteur, jusqu’au coffret. Et la gâche aussi, jusqu’au coffret.', async () => {
    await jusquAuCoffret(MONITEUR);
    await attendre(0.5);
    await jusquAuCoffret(GACHE);
    await photo('trois');
  });
  await parle(
    'On ne passe pas de la platine au moniteur. Tous les raccordements se font dans le coffret. Et si un jour il y a une panne, vous savez où chercher.',
    async () => {
      await attendre(1);
      rien();
      await cadre(await autour(COFFRET), 0);
    },
  );

  chapitre('Dans le matériel');
  let avant = 0;
  await parle('Maintenant, l’onglet matériel. Le tiroir sonnette et parlophone.', async () => {
    rien();
    large();
    await clic(onglet('Matériel'), { apres: 0.6 });
    await ouvrirTiroir(GROUPE, 'Platine de rue');
    await photo('tiroir');
  });
  await parle('Mes trois appareils sont là. La platine, le moniteur, et la gâche.', async () => {
    const a = await boite(ligne('Platine de rue'));
    const b = await boite(ligne('Gâche'));
    const c = await boite(ligne('Moniteur'));
    const haut = Math.min(a[1], b[1], c[1]);
    await zoom([a[0], haut, 1090, Math.max(a[1], b[1], c[1]) + a[3] - haut], 1120);
    await cadre(ligne('Platine de rue'), 0);
    await attendre(0.6);
    await cadre(ligne('Moniteur'), 0);
    await cadre(ligne('Gâche'), 0);
    await photo('appareils');
  });
  await parle('Et dans les câbles, il y a une ligne en plus : le câble réseau. C’est ce qu’on tire pour un parlophone.', async () => {
    rien();
    large();
    await ouvrirTiroir('Câbles', 'Câble UTP');
    await zoom([(await boite(ligne('Câble UTP')))[0], (await boite(ligne('Câble UTP')))[1] - 60, 1090, 160], 1120);
    await cadre(ligne('Câble UTP'), 2);
    avant = await metres();
    await verifier(`des mètres de câble réseau (${avant})`, avant > 0);
    await photo('cable');
  });
  await parle(
    'Le logiciel a mesuré les trois câbles sur le plan, un par un. Il monte au plafond, il passe par les portes, et il redescend au coffret.',
  );
  await parle('Et il ajoute quinze pour cent, pour ne jamais être trop court.', async () => {
    await cadre(quantite('Câble UTP'), 3);
  });

  chapitre('Un deuxième moniteur');
  await parle('Monsieur Dupont voudrait aussi un moniteur à l’étage. Pas de problème.', async () => {
    rien();
    large();
    await clic(onglet('Plan de position'), { apres: 0.4 });
    await clic(etage('Étage'), { apres: 0.5 });
    await toutVoir();
  });
  await parle('Je le pose sur le palier. Lui aussi, il a son propre câble, et il descend jusqu’au coffret.', async () => {
    await poserLibre('Moniteur (intérieur)', MONITEUR);
    await cadre(await autour(MONITEUR), 0);
    await photo('etage');
  });
  await parle('Je reviens dans le matériel. Deux moniteurs. Et le câble a augmenté tout seul, avec l’étage compté dedans.', async () => {
    rien();
    await clic(onglet('Matériel'), { apres: 0.6 });
    if (!(await ligne('Câble UTP').isVisible())) await clic(tiroir('Câbles'), { apres: 0.4 });
    await amener(ligne('Moniteur'));
    await cadre(ligne('Moniteur'), 2);
    await attendre(1.4);
    rien();
    await amener(ligne('Câble UTP'));
    await cadre(ligne('Câble UTP'), 2);
    const apres = await metres();
    await verifier(`plus de câble avec le deuxième moniteur (${avant} puis ${apres})`, apres > avant);
    await photo('plus');
  });

  chapitre('Et si vous faites autrement');
  await parle(
    'Et si votre marque demande autre chose ? Suivez toujours sa notice. Vous tapez votre quantité, et le logiciel la garde.',
    async () => {
      await attendre(3);
      rien();
      await zoom([(await boite(ligne('Câble UTP')))[0], (await boite(ligne('Câble UTP')))[1] - 60, 1090, 160], 1120);
      await remplir(quantite('Câble UTP'), '100');
      await touche('Tab', 0.5);
      await photo('change');
    },
  );

  chapitre('Dans l’ordre des numéros');
  let base = 0;
  const prisesM = async () => Number((await quantite('Câble XVB 3G2,5').inputValue()).replace(',', '.'));
  const regler = async (texte) => {
    large();
    await clic(onglet('Personnalisation'), { apres: 0.4 });
    const c = page.getByLabel(texte, { exact: true });
    if (!(await c.isVisible().catch(() => false))) {
      await amener(tiroir('Chemin des câbles'));
      await clic(tiroir('Chemin des câbles'), { apres: 0.5 });
    }
    await amener(c);
    const [x, y] = await boite(c);
    await zoom([x - 20, y - 110, 850, 260], 940);
    return c;
  };
  const voirCables = async (nom) => {
    large();
    await clic(onglet('Matériel'), { apres: 0.5 });
    if (!(await ligne('Câble XVB 3G2,5').isVisible())) await clic(tiroir('Câbles'), { apres: 0.4 });
    await amener(ligne('Câble XVB 3G2,5'));
    await cadre(quantite('Câble XVB 3G2,5'), 4);
    await photo(nom);
  };
  await parle('Maintenant, les autres câbles. Prenons les prises du séjour : A1, A2, A3, A4.', async () => {
    large();
    base = await prisesM();
    await clic(onglet('Plan de position'), { apres: 0.4 });
    await clic(etage('Rez-de-chaussée'), { apres: 0.4 });
    await toutVoir();
    await o.pres(...MAISON);
  });
  await parle('Le câble part du coffret, il va à A1. Puis de A1 à A2, de A2 à A3, et de A3 à A4. Dans l’ordre des numéros.', async () => {
    const prises = (await o.symbolesPlan()).filter((x) => /^A\d$/.test(x.repere)).sort((a, b) => a.repere.localeCompare(b.repere));
    await verifier('quatre prises A', prises.length === 4);
    await survoler(await mm(COFFRET));
    await cadre(await autour(COFFRET), 0);
    await attendre(0.6);
    for (const p of prises) {
      const [x, y] = await o.ecran(p.x, p.y);
      await survoler([x, y]);
      await cadre([x - 19, y - 19, 38, 38], 0);
      await attendre(0.5);
    }
    await photo('ordre');
  });
  await parle(
    'Il ne revient pas au coffret à chaque prise. Et entre deux prises, il compte la montée, la longueur au plafond, et la descente.',
  );
  await parle('Si vous préférez, il peut aller au plus proche. C’est dans personnalisation, et là : chemin des câbles.', async () => {
    rien();
    await regler('Au plus proche d’abord, quel que soit le numéro');
  });
  await parle('Je coche : au plus proche d’abord, quel que soit le numéro.', async () => {
    const c = page.getByLabel('Au plus proche d’abord, quel que soit le numéro', { exact: true });
    await cadre(c, 6);
    await attendre(1);
    rien();
    await clic(c, { apres: 0.5 });
    await photo('proche');
  });
  await parle('Il y a un peu moins de câble. Mais attention, sur place, il faut vraiment pouvoir passer par là.', async () => {
    await voirCables('proche2');
    await verifier(`au plus proche : pas plus de câble (${base} puis ${await prisesM()})`, (await prisesM()) <= base);
  });

  chapitre('Par le sol');
  await parle(
    'En rénovation, on passe souvent par en haut, parce qu’on refait un faux plafond. C’est comme ça qu’il compte de base.',
    async () => {
      rien();
      large();
    },
  );
  await parle('Mais dans une nouvelle construction, on met les tubes au sol, avant la chape.', async () => {
    const c = await regler('Dans l’ordre des numéros : A1, A2, A3…');
    await clic(c, { apres: 0.4 });
    const s = await regler('Par le sol');
    await cadre(s, 6);
    await photo('sol');
  });
  await parle(
    'Je coche : par le sol. Là, il compte autrement. De la prise, il descend au sol, il avance, et il remonte à la suivante.',
    async () => {
      await attendre(0.5);
      rien();
      await clic(await regler('Par le sol'), { apres: 0.5 });
    },
  );
  await parle('Et pour la lumière, l’interrupteur est alimenté par en bas. Puis le câble monte au plafond, jusqu’à la lampe.', async () => {
    await clic(onglet('Plan de position'), { apres: 0.4 });
    await o.pres(...MAISON);
    const s = (await o.symbolesPlan()).filter((x) => x.repere === 'B1');
    for (const type of ['interrupteur', 'point-lumineux']) {
      const p = s.find((x) => x.type === type);
      const [x, y] = await o.ecran(p.x, p.y);
      await survoler([x, y]);
      await cadre([x - 19, y - 19, 38, 38], 0);
      await attendre(1.2);
    }
  });
  await parle('Dans le matériel, les mètres ont changé tout seuls. En général, il en faut un peu moins.', async () => {
    rien();
    large();
    await voirCables('sol2');
    await verifier(`par le sol : moins de câble (${base} puis ${await prisesM()})`, (await prisesM()) < base);
  });
  await parle(
    'Voilà. Le parlophone, tout revient au coffret. Et pour le reste, c’est vous qui choisissez le chemin. À tout de suite.',
    async () => {
      rien();
    },
  );
}
