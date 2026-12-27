// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
export const VIDEO = {
  titre: 'UniPos Plan, vidéo 11 : la domotique avec un bus',
  montrer: [
    'La domotique filaire avec un bus : l’alimentation, le câble du bus, les boutons-poussoirs, le module et ses sorties, relier un bouton à sa lampe par un clic droit, avec ou sans relais, puis le plan de position.',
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
    noeud,
    point,
    prendre,
    poser,
    categorie,
    ouvrirDossier,
    rail,
    valeur,
  } = o;
  const TOUT = { cat: 'Domotique', dossier: 'Circuits tout faits' };
  const BUS = { circuit: 'Alimentation du bus' };
  const SORTIES = { circuit: 'Éclairage domotique' };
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
  const noeuds = (type, prop) =>
    page.evaluate(
      async ([type, prop]) => {
        const { lireEtat } = await import('/src/editeur/etat.ts');
        const l = [];
        const tour = (n) => (n.type === type && l.push(n.proprietes[prop]), n.enfants.forEach(tour));
        tour(lireEtat().document.schema);
        return l;
      },
      [type, prop],
    );
  const relier = async (bouton, ...lampes) => {
    await clic(await bp(bouton), { droit: true, apres: 0.4 });
    await clic(menu.getByRole('button', { name: /^Domotique : ce bouton commande/ }), { apres: 0.4 });
    for (const l of lampes) await clic(menu.getByLabel(new RegExp(`${l}$`)).first(), { apres: 0.4 });
  };
  await ouvrir('src/guides/exemples/domotique-une-carte.unipos', 'schema');
  await toutVoir();

  await parle('Bonjour. Aujourd’hui, la domotique. Je vais y aller doucement, vous allez voir, ce n’est pas si compliqué.', async () => {
    await photo('exemple');
  });

  chapitre('C’est quoi, la domotique');
  await parle('Dans une installation classique, l’interrupteur coupe le courant de la lampe. Le fil passe par lui.');
  await parle(
    'En domotique, non. Le bouton envoie juste un message. Et c’est un module, dans le tableau, qui allume la lampe.',
    async () => {
      const b = await bp(1);
      await zoom(b, 700);
      await attendre(0.8);
      await bulle(b, 'Il envoie un message', 'droite', 60);
      await attendre(2.2);
      rien();
      const m = await noeud({ type: 'module' }, 2);
      await zoom([m[0], m[1] - 60, m[2] + 120, m[3] + 60], 700);
      await attendre(0.8);
      await bulle(m, 'Il allume les lampes', 'bas', 50);
      await photo('idee');
    },
  );
  await parle('Donc, dans le schéma, on a deux sortes de circuits. D’un côté, les boutons. De l’autre, les lampes.', async () => {
    rien();
    large();
    await attendre(1.8);
    const h = await bp(-1);
    const b = await bp(0);
    await cadre(vers(h, b), 10);
    await attendre(1.2);
    await cadre(vers(await noeud({ type: 'relais' }, 0), await noeud({ type: 'relais' }, 11), await lampe(0)), 10);
    await photo('deux-sortes');
  });
  await parle('Tout se trouve dans la bibliothèque, ici, dans domotique.', async () => {
    rien();
    await survoler(rail('Domotique'));
    await cadre(rail('Domotique'), 3);
    await attendre(0.8);
    await categorie('Domotique');
    await photo('biblio');
  });

  chapitre('Le circuit des boutons : le bus');
  await parle('On va le dessiner ensemble. Je repars d’un tableau vide.', async () => {
    rien();
    large();
    await ouvrir(suite('dupont-03'), 'schema');
    await toutVoir();
    await attendre(0.6);
    await categorie('Domotique');
    await photo('vide');
  });
  await parle('Je commence par les boutons. Circuits tout faits, et je prends le circuit du bus des boutons-poussoirs.', async () => {
    rien();
    await ouvrirDossier('Circuits tout faits');
    await poser('Circuit du bus des boutons-poussoirs (10 A)', 'differentiel:30', { ...TOUT, enieme: 0 });
    await lacher();
    await toutVoir();
    await photo('bus');
  });
  await parle(
    'Regardons. Un petit disjoncteur de 10 A. Puis une alimentation. Elle transforme le 230 V en une petite tension, sans danger.',
    async () => {
      const a = await noeud({ type: 'module' }, 0);
      await zoom(vers(a, await bp(0)), 620);
      await bulle(a, 'L’alimentation du bus', 'bas', 50);
      await photo('alim');
    },
  );
  await parle('Derrière, il y a le câble du bus. Un petit câble, comme pour le téléphone. C’est écrit dessus : TGGF.', async () => {
    rien();
    await cadre(await noeud({ type: 'cable', typeCable: 'TGGF 1×4×0,8' }), 6);
  });
  await parle('Et au bout, un bouton-poussoir. Le petit rond.', async () => {
    rien();
    await cadre(await bp(0), 5);
  });
  await parle('Il en faut plus. Je prends un bouton-poussoir, et je le pose sur le câble du bus. Une fois, deux fois.', async () => {
    rien();
    large();
    await prendre('Bouton-poussoir', { cat: 'Domotique' });
    await clic(await point('cable', BUS), { apres: 0.4 });
    await clic(await point('cable', BUS), { apres: 0.4 });
    await lacher();
    await toutVoir();
    await photo('boutons');
  });
  await parle(
    'Ils sont tous sur le même câble, l’un après l’autre. C’est ça, un bus : un seul câble qui passe par tous les boutons.',
    async () => {
      await zoom(vers(await noeud({ type: 'module' }, 0), await bp(0), await bp(2)), 560);
      await cadre(vers(await bp(0), await bp(2)), 8);
    },
  );

  chapitre('Le circuit des lampes : les sorties');
  await parle('L’autre côté, maintenant. Dans le même dossier : le circuit des sorties domotiques.', async () => {
    rien();
    large();
    await poser('Circuit des sorties domotiques (16 A)', 'differentiel:30', { ...TOUT, enieme: 0 });
    await lacher();
    await toutVoir();
    await photo('sorties');
  });
  await parle('Un disjoncteur de 16 A, et le module domotique. C’est lui, le cerveau. Et derrière lui, une première lampe.', async () => {
    const m = await noeud({ type: 'module' }, 1);
    await zoom(m, 560);
    await bulle(m, 'Le module domotique', 'bas', 50);
  });
  await parle('Je rajoute deux lampes, directement sur le module. Chacune aura sa sortie.', async () => {
    rien();
    large();
    await prendre('Point lumineux', { cat: 'Éclairage' });
    await clic(await point('module', SORTIES), { apres: 0.4 });
    await clic(await point('module', SORTIES), { apres: 0.4 });
    await lacher();
    await toutVoir();
    await photo('lampes');
  });

  chapitre('Relier un bouton à sa lampe');
  await parle('On a trois boutons, et trois lampes. Mais lequel allume quoi ? C’est ça, le plus important.', async () => {
    await zoom(vers(await noeud({ type: 'module' }, 0), await lampe(2), await lampe(0)), 780);
  });
  await parle('Clic droit sur un bouton. Et là : domotique, ce bouton commande.', async () => {
    large();
    await clic(await bp(1), { droit: true, apres: 0.6 });
    const b = menu.getByRole('button', { name: /^Domotique : ce bouton commande/ });
    await zoom(b, 700);
    await cadre(b, 3);
    await survoler(b);
    await photo('menu');
  });
  await parle('Toutes les lampes sont dans la liste. Je coche la B2.', async () => {
    rien();
    await clic(menu.getByRole('button', { name: /^Domotique : ce bouton commande/ }), { apres: 0.5 });
    await clic(menu.getByLabel(/B2$/).first(), { apres: 0.6 });
    await photo('coche');
  });
  await parle('Et il me pose une question : avec un relais, ou sans relais ?', async () => {
    const x = await menu
      .getByText(/^Avec un relais/)
      .first()
      .boundingBox();
    const y = await menu
      .getByText(/^Sans relais/)
      .first()
      .boundingBox();
    await cadre(vers([x.x, x.y, x.width, x.height], [y.x, y.y, y.width, y.height]), 5);
  });
  await parle(
    'Ça dépend de votre matériel. Certains modules ont leurs relais dedans. D’autres commandent des relais à part, dans le tableau.',
  );
  await parle('Ici, je prends sans relais. C’est tout, ils sont reliés.', async () => {
    rien();
    await clic(menu.getByText(/^Sans relais/).first(), { apres: 0.6 });
    await lacher();
    large();
    await verifier('B2 reliée', (await noeuds('bouton-poussoir', 'adresse')).filter(Boolean).length === 2);
  });
  await parle(
    'Regardez sous le bouton. X2, puis une flèche, B2. Et sous la lampe, X2 aussi. C’est leur adresse. Le logiciel l’a écrite tout seul.',
    async () => {
      await zoom(vers(await bp(1), await lampe(1)), 560);
      await photo('adresse');
    },
  );

  chapitre('Avec un relais');
  await parle('Pour le troisième bouton, on fait l’autre choix. La B3, avec un relais.', async () => {
    large();
    await clic(await bp(2), { droit: true, apres: 0.4 });
    await zoom(menu.getByRole('button', { name: /^Domotique : ce bouton commande/ }), 700);
    await clic(menu.getByRole('button', { name: /^Domotique : ce bouton commande/ }), { apres: 0.4 });
    await clic(menu.getByLabel(/B3$/).first(), { apres: 0.5 });
    await clic(menu.getByText(/^Avec un relais/).first(), { apres: 0.6 });
    await lacher();
    await photo('trois');
  });
  await parle('Et voilà, un relais est venu se mettre tout seul devant la lampe.', async () => {
    large();
    await toutVoir();
    await zoom(await noeud({ type: 'relais' }), 520);
    await cadre(await noeud({ type: 'relais' }), 5);
    await photo('relais');
  });

  chapitre('Un bouton à plusieurs touches');
  await parle(
    'En domotique, un seul bouton a souvent plusieurs touches. Deux, quatre, six. Une pour le salon, une pour la terrasse.',
    async () => {
      rien();
      large();
    },
  );
  await parle('Clic droit, nombre de contacts, et je mets deux. Puis je lui donne deux lampes à commander.', async () => {
    await clic(await bp(0), { droit: true, apres: 0.5 });
    const n = menu.getByRole('button', { name: '2', exact: true }).first();
    await zoom(n, 700);
    await cadre(n, 4);
    await attendre(0.6);
    rien();
    await clic(n, { apres: 0.4 });
    await touche('Escape', 0.2);
    // Tout le schéma dans l'image pendant qu'on choisit les lampes (sa remarque du 25/12/2026).
    large();
    await attendre(0.8);
    await relier(0, 'B3');
    await photo('deux');
    await attendre(0.8);
    await lacher();
    await attendre(0.6);
    await zoom(vers(await bp(0), await bp(2)), 1100);
    await photo('deux2');
  });
  await parle('Le petit 2, à côté du rond, c’est le nombre de touches. Et en dessous, il y a maintenant deux adresses.');

  chapitre('Sur le plan de position');
  await parle('Et sur le plan ? On va prendre l’exemple tout prêt. Extra, domotique, et tout en bas, la petite maison.', async () => {
    large();
    await clic(onglet('Extra'), { apres: 0.4 });
    await clic(page.getByRole('button', { name: 'Domotique', exact: true }).last(), { apres: 0.5 });
    const b = page.getByRole('button', { name: 'Ouvrir cet exemple' }).last();
    await b.evaluate((e) => e.scrollIntoView({ block: 'center' }));
    await attendre(0.5);
    await zoom(b, 900);
    await cadre(b, 4);
    await photo('extra');
    await attendre(0.8);
    rien();
    large();
    await clic(b, { apres: 1 });
  });
  await parle('Voilà. Chaque bouton porte le nom de la lampe qu’il commande. Comme un interrupteur normal.', async () => {
    rien();
    await clic(onglet('Plan de position'), { apres: 0.4 });
    await toutVoir();
    await photo('plan');
  });
  await parle('À la porte d’entrée, il y a un bouton à deux touches. Il porte donc deux noms.', async () => {
    const s = (await o.symbolesPlan()).find((x) => x.type === 'bouton-poussoir');
    const [x, y] = await o.ecran(s.x, s.y);
    await zoom([x - 60, y - 45, 120, 90], 640);
    await cadre([x - 20, y - 18, 40, 44], 0);
    await photo('plan2');
  });
  await parle('Le module, l’alimentation et les relais ne vont pas sur le plan. Ils sont dans le coffret.', async () => {
    rien();
    large();
  });
  await parle(
    'Voilà pour la domotique avec un bus. Dans la prochaine vidéo : les boutons câblés sans bus, avec et sans relais, et la domotique sans fil. À tout de suite.',
  );
}
