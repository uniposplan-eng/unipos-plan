// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
export const VIDEO = {
  titre: 'UniPos Plan, vidéo 9 : télérupteur, minuterie, contacteur, relais, thermostat',
  montrer: [
    'À quoi servent un télérupteur, une minuterie, un contacteur, un relais, un thermostat, une horloge et un crépusculaire, et comment les dessiner. Puis un exemple entier : l’immeuble Lambert.',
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
    touche,
    noeud,
    poser,
    champ,
    changer,
    combien,
    enSerie,
    point,
    verifier,
    categorie,
    element,
    rail,
  } = o;
  const TOUT = { cat: 'Relais, télérupteurs et détecteurs', dossier: 'Circuits tout faits' };
  const mettre = async (nom, enieme) => {
    await poser(nom, 'differentiel:30', { ...TOUT, enieme });
    await touche('Escape', 0.1);
    await touche('Escape', 0.1);
  };
  const vers = (...zones) => {
    const x = Math.min(...zones.map((z) => z[0]));
    const y = Math.min(...zones.map((z) => z[1]));
    return [x, y, Math.max(...zones.map((z) => z[0] + z[2])) - x, Math.max(...zones.map((z) => z[1] + z[3])) - y];
  };
  await ouvrir('src/guides/exemples/immeuble-lambert.unipos', 'schema');
  await toutVoir();

  await parle('Bonjour. Aujourd’hui, on parle des commandes. Télérupteur, minuterie, contacteur, relais.', async () => {
    await zoom(await noeud({ genre: 'telerupteur' }), 760);
    await attendre(1.4);
    await zoom(await noeud({ genre: 'minuterie' }), 760);
  });
  await parle(
    'Ça fait un peu peur, mais vous allez voir, c’est simple. À chaque fois, la question est la même : qui commande, et qui est allumé ?',
    async () => {
      await attendre(1.5);
      await zoom(await noeud({ genre: 'thermostat' }), 760);
      await attendre(2.5);
      large();
    },
  );
  await parle(
    'J’ai pris un tableau vide, avec juste le compteur et les différentiels. Tout se trouve ici : relais, télérupteurs et détecteurs.',
    async () => {
      await ouvrir(suite('dupont-03'), 'schema');
      await toutVoir();
      await attendre(2);
      await survoler(rail(TOUT.cat));
      await cadre(rail(TOUT.cat), 3);
      await attendre(1.5);
      await categorie(TOUT.cat);
      await photo('biblio');
    },
  );

  chapitre('Le télérupteur');
  await parle('Commençons par le télérupteur. Vous avez un long couloir, et vous voulez allumer à trois endroits.', async () => rien());
  await parle(
    'Avec deux endroits, deux va-et-vient suffisent. À partir de trois, on met souvent un télérupteur, et des boutons-poussoirs.',
    async () => {
      await zoom(element('Télérupteur'), 1000);
    },
  );
  await parle(
    'Dans les circuits tout faits, il est déjà prêt. Télérupteur avec trois boutons-poussoirs et une lampe. Je le pose sur le différentiel.',
    async () => {
      large();
      await mettre('Télérupteur avec 3 boutons-poussoirs et une lampe', 0);
      await toutVoir();
      await photo('tele');
    },
  );
  await parle('Voilà les trois boutons. Ce sont ces petits ronds.', async () => {
    const a = await noeud({ type: 'bouton-poussoir' }, 0);
    const c = await noeud({ type: 'bouton-poussoir' }, 2);
    await zoom(vers(a, c), 620);
    await cadre(vers(a, c), 6);
    await attendre(0.6);
    await photo('boutons');
  });
  await parle('Et voici le télérupteur. Une pression, il allume. Une autre pression, il éteint. Peu importe le bouton.', async () => {
    rien();
    await bulle(await noeud({ genre: 'telerupteur' }), 'Télérupteur', 'bas', 40);
    await photo('telebulle');
  });
  await parle(
    'Dans un télérupteur, il y a deux morceaux. Une bobine, que les boutons commandent. Et un contact, qui allume la lampe.',
    async () => {
      rien();
      await cadre(await noeud({ genre: 'telerupteur' }), 8);
      await photo('deux-morceaux');
    },
  );
  await parle(
    'Ici, le logiciel dessine les deux ensemble, sur un seul disjoncteur. Vous pouvez aussi les séparer, sur deux disjoncteurs. Je vous montre ça juste après.',
  );
  await parle(
    'Vous avez quatre boutons, ou cinq ? Prenez-en un dans la bibliothèque, et mettez-le à la suite. Comme pour une prise.',
    async () => {
      rien();
      large();
      await poser('Bouton-poussoir', 'bouton-poussoir', { cat: 'Interrupteurs et boutons-poussoirs', enieme: 0 });
      await touche('Escape', 0.1);
      await touche('Escape', 0.1);
      await photo('quatre');
    },
  );

  chapitre('La minuterie');
  await parle('La minuterie, c’est presque pareil. Mais elle s’éteint toute seule. On la met dans une cage d’escalier.', async () => {
    await mettre('Minuterie avec 3 boutons-poussoirs et une lampe', 0);
    await toutVoir();
  });
  await parle('La différence sur le dessin, c’est ce petit t. T, comme temps.', async () => {
    const m = await noeud({ genre: 'minuterie' });
    await zoom(m, 520);
    await bulle(m, 'Minuterie', 'bas', 40);
    await photo('minuterie');
  });
  await parle('Et si vous changez d’avis, pas besoin de tout refaire. Je clique dessus, et à droite, je change le type.', async () => {
    rien();
    await clic(await noeud({ genre: 'minuterie' }), { apres: 0.5 });
    large();
    await zoom(champ('Type'), 900);
    await cadre(champ('Type'), 3);
    await photo('type');
  });

  chapitre('Le contacteur : la bobine et le contact');
  await parle('Passons au contacteur. C’est exactement la même chose que le télérupteur : une bobine, et un contact.', async () => {
    rien();
    large();
    await touche('Escape');
  });
  await parle('La bobine, c’est ce qui reçoit l’ordre. Le contact, c’est ce qui laisse passer le courant.');
  await parle('Prenons un boiler, qui doit chauffer la nuit. Horloge, contacteur, boiler. Je le pose sous le D3.', async () => {
    await mettre('Horloge → contacteur → boiler (2 circuits)', 1);
    await toutVoir();
    await photo('horloge');
  });
  await parle(
    'Regardez : il a fait deux circuits. Le premier, c’est la commande. Un petit disjoncteur, l’horloge, et la bobine.',
    async () => {
      const h = await noeud({ genre: 'horaire' });
      const b = await noeud({ genre: 'contacteur', partie: 'bobine' });
      await zoom(vers(h, b, await noeud({ type: 'chauffe-eau' })), 640);
      await cadre(vers(h, b), 5);
      await photo('commande');
    },
  );
  await parle('Le deuxième, c’est la puissance. Un plus gros disjoncteur, le contact, et le boiler au bout.', async () => {
    rien();
    const c = await noeud({ genre: 'contacteur', partie: 'contact' });
    await cadre(vers(c, await noeud({ type: 'chauffe-eau' })), 5);
  });
  await parle('Et comment on sait que les deux vont ensemble ? Par leur nom. Ici, KM1. Et là, KM1 aussi.', async () => {
    rien();
    const b = await noeud({ genre: 'contacteur', partie: 'bobine' });
    const c = await noeud({ genre: 'contacteur', partie: 'contact' });
    await bulle(b, 'La bobine KM1', 'haut', 50);
    await bulle(c, 'Le contact KM1', 'droite', 50);
    await photo('km1');
  });
  await parle('La nuit, l’horloge alimente la bobine. Le contact se ferme, et le boiler chauffe. Le matin, tout s’arrête.');
  await parle('La seule différence, c’est la commande. Le télérupteur marche par impulsion : une pression, et il change.');
  await parle('Le contacteur, lui, est maintenu. Il reste fermé tant que sa bobine est alimentée.');

  chapitre('Deux façons de les dessiner');
  const lacher = async () => {
    await touche('Escape', 0.1);
    await touche('Escape', 0.1);
  };
  /** Prend une pièce rangée derrière la flèche d'une autre, et la pose juste après le dernier disjoncteur, avant la suite. */
  const variante = async (mere, nom) => {
    await categorie(TOUT.cat);
    await element(mere).evaluate((e) => e.scrollIntoView({ block: 'center' }));
    await clic(page.locator(`.palette button[aria-label="Variantes : ${mere}"]`).first(), { apres: 0.5 });
    await clic(page.locator('.palette-variantes').first().locator(`button[aria-label="${nom}"]`), { apres: 0.3 });
    await clic(await point('disjoncteur', { circuit: 'dernier', entre: true }), { apres: 0.4 });
    await lacher();
    await toutVoir();
  };
  await parle(
    'Alors, pour les deux, vous avez deux façons de dessiner. Tout sur un seul disjoncteur, ou bien la commande sur un disjoncteur, et la lampe sur un autre.',
    async () => {
      rien();
      large();
      await attendre(1.5);
      await ouvrir(suite('dupont-03'), 'schema');
      await toutVoir();
    },
  );
  await parle('Faisons le télérupteur en deux circuits. Je reprends le même que tout à l’heure, et j’enlève la lampe.', async () => {
    await mettre('Télérupteur avec 3 boutons-poussoirs et une lampe', 0);
    await toutVoir();
    await clic(await noeud({ type: 'point-lumineux' }), { apres: 0.5 });
    await touche('Delete', 0.4);
    await lacher();
    await verifier('lampe enlevée', (await combien({ type: 'point-lumineux' })) === 0);
  });
  await parle('Je clique sur le télérupteur. À droite, partie dessinée : bobine seule. Et comme repère, K1.', async () => {
    await clic(await noeud({ genre: 'telerupteur' }), { apres: 0.5 });
    await zoom(champ('Partie dessinée'), 1000);
    await changer('Partie dessinée', 'Bobine seule (circuit de commande)');
    await attendre(0.6);
    await clic(champ('Repère').getByRole('button', { name: 'K1', exact: true }), { apres: 0.5 });
    await verifier('bobine K1', (await combien({ genre: 'telerupteur', partie: 'bobine', repere: 'K1' })) === 1);
    await photo('bobine-k1');
  });
  await parle('Ce premier disjoncteur alimente donc les boutons, et la bobine.', async () => {
    large();
    await lacher();
    await toutVoir();
    const z = vers(await noeud({ type: 'bouton-poussoir' }, 0), await noeud({ genre: 'telerupteur', partie: 'bobine' }));
    await zoom(z, 1000);
    await cadre(z, 8);
    await photo('commande-tele');
  });
  await parle(
    'Sur un deuxième disjoncteur, je mets un circuit d’éclairage. À la place de l’interrupteur, je pose le contact du télérupteur.',
    async () => {
      rien();
      large();
      await poser("Circuit d'éclairage (16 A)", 'differentiel:30', {
        cat: 'Disjoncteurs et différentiels',
        dossier: 'Circuits tout faits',
        enieme: 0,
      });
      await lacher();
      await toutVoir();
      await clic(await noeud({ type: 'interrupteur' }), { apres: 0.4 });
      await touche('Delete', 0.4);
      await verifier('interrupteur enlevé, lampe gardée', (await combien({ type: 'interrupteur' })) === 0);
      await lacher();
      await variante('Bobine de télérupteur (circuit de commande)', 'Contact de télérupteur (circuit de puissance)');
      await verifier('contact, câble, lampe à la suite', (await enSerie()) === 'telerupteur:contact > cable > point-lumineux');
      await photo('contact-tele');
    },
  );
  await parle('Je lui donne le même repère, K1. C’est comme ça qu’on sait qu’ils vont ensemble.', async () => {
    await clic(await noeud({ genre: 'telerupteur', partie: 'contact' }), { apres: 0.5 });
    await zoom(champ('Repère'), 1000);
    await clic(champ('Repère').getByRole('button', { name: 'K1', exact: true }), { apres: 0.5 });
    await verifier('contact K1', (await combien({ genre: 'telerupteur', partie: 'contact', repere: 'K1' })) === 1);
  });
  await parle('Et voilà. D’un côté, les boutons et la bobine. De l’autre, le contact et la lampe. Comme pour le contacteur.', async () => {
    large();
    await lacher();
    await toutVoir();
    const a = vers(await noeud({ type: 'bouton-poussoir' }, 0), await noeud({ genre: 'telerupteur', partie: 'bobine' }));
    const b = vers(await noeud({ genre: 'telerupteur', partie: 'contact' }), await noeud({ type: 'point-lumineux' }));
    await zoom(vers(a, b), 1000);
    await cadre(a, 8);
    await attendre(1.8);
    await cadre(b, 8);
    await photo('deux-circuits');
  });
  await parle(
    'Et dans l’autre sens, ça marche aussi. Un contacteur sur un seul disjoncteur : l’horloge, le contacteur en entier, et le boiler, à la suite.',
    async () => {
      rien();
      large();
      await poser('Circuit boiler (20 A)', 'differentiel:30', { cat: 'Appareils', dossier: 'Circuits tout faits', enieme: 1 });
      await lacher();
      await toutVoir();
      await variante('Relais', 'Contacteur');
      await variante('Thermostat', 'Interrupteur horaire');
      await verifier('horloge, contacteur, boiler à la suite', (await enSerie()) === 'horaire > contacteur > cable > chauffe-eau');
      const z = vers(await noeud({ genre: 'horaire' }), await noeud({ genre: 'contacteur' }), await noeud({ type: 'chauffe-eau' }));
      await zoom(z, 1000);
      await cadre(z, 8);
      await photo('contacteur-un');
    },
  );
  await parle(
    'Les deux façons sont bonnes, pour le télérupteur comme pour le contacteur. Prenez celle qui correspond à votre câblage.',
    async () => {
      rien();
      large();
      await photo('deux-facons');
    },
  );

  chapitre('Thermostat, crépusculaire, détecteur');
  await parle('Le thermostat, même principe. Il fait froid, il alimente un relais, et le relais démarre la chaudière.', async () => {
    rien();
    large();
    await mettre('Thermostat → relais → chaudière (2 circuits)', 1);
    await toutVoir();
    await zoom(vers(await noeud({ genre: 'thermostat' }), await noeud({ type: 'chaudiere' })), 620);
    await photo('thermostat');
  });
  await parle(
    'Un relais et un contacteur font le même travail. Le contacteur est simplement plus costaud. Le relais s’appelle KA, le contacteur KM.',
  );
  await parle('Le crépusculaire, lui, regarde la lumière du jour. Quand il fait noir, il allume dehors.', async () => {
    large();
    await mettre('Crépusculaire → contacteur → éclairage extérieur (2 circuits)', 1);
    await toutVoir();
    await zoom(await noeud({ genre: 'crepusculaire' }), 620);
    await photo('crepusculaire');
  });
  await parle('Et le détecteur de mouvement, c’est le plus simple. Il allume directement sa lampe. Pas besoin de relais.', async () => {
    large();
    await mettre('Détecteur de mouvement avec une lampe', 1);
    await toutVoir();
    await zoom(await noeud({ type: 'detecteur-mouvement' }), 620);
    await photo('detecteur');
  });

  chapitre('Le faire à la main');
  await parle('Tous ces circuits sont prêts. Mais un jour, il vous en faudra un qui n’est pas dans la liste.', async () => {
    large();
    await toutVoir();
  });
  await parle('C’est la même astuce que tout à l’heure. Je clique sur la bobine, et je regarde à droite.', async () => {
    await clic(await noeud({ genre: 'contacteur', partie: 'bobine' }), { apres: 0.5 });
    await photo('proprietes');
  });
  await parle('Partie dessinée. Vous avez le choix : l’appareil entier, la bobine seule, ou le contact seul.', async () => {
    await zoom(champ('Partie dessinée'), 900);
    await cadre(champ('Partie dessinée'), 3);
  });
  await parle(
    'Et juste en dessous, le repère, son nom. Vous posez la bobine d’un côté, le contact de l’autre. Et vous leur donnez le même repère.',
    async () => {
      rien();
      await cadre(champ('Repère'), 3);
      await photo('repere');
    },
  );

  await parle(
    'Et pour aller plus vite, les bobines et les contacts sont déjà séparés dans la bibliothèque. Pour le télérupteur, et pour le contacteur.',
    async () => {
      rien();
      large();
      await touche('Escape');
      await categorie('Relais, télérupteurs et détecteurs');
      const bobine = 'Bobine de télérupteur (circuit de commande)';
      const b = o.element(bobine);
      await b.evaluate((e) => e.scrollIntoView({ block: 'center' }));
      await attendre(0.4);
      await survoler(b);
      await clic(page.locator(`.palette button[aria-label="Variantes : ${bobine}"]`).first(), { apres: 0.6 });
      const v = page.locator('.palette-variantes').first();
      const parmi = (nom) => v.locator(`button[aria-label="${nom}"]`);
      await zoom(v, 1000);
      await cadre(parmi(bobine), 2);
      await attendre(1.2);
      await cadre(parmi('Contact de télérupteur (circuit de puissance)'), 2);
      await photo('tele-deux');
    },
  );

  chapitre('L’immeuble Lambert');
  await parle('Pour finir, il y a un exemple tout prêt, dans extra. L’immeuble Lambert.', async () => {
    rien();
    large();
    await touche('Escape');
    await clic(onglet('Extra'), { apres: 0.4 });
    const b = page.getByRole('button', { name: /^Immeuble Lambert/ }).first();
    await cadre(b, 3);
    await survoler(b);
    await attendre(0.8);
    await clic(b, { apres: 0.5 });
    await photo('extra');
  });
  await parle('Tout est expliqué, avec des images. Et tout en bas, un bouton ouvre le dossier entier.', async () => {
    rien();
    const b = page.getByRole('button', { name: 'Ouvrir cet exemple' }).first();
    await b.evaluate((e) => e.scrollIntoView({ block: 'center' }));
    await attendre(0.6);
    await cadre(b, 4);
    await clic(b, { apres: 1 });
    await photo('lambert');
  });
  await parle('Voici les communs d’un immeuble. La minuterie de la cage d’escalier, avec son contacteur, et ses dix lampes.', async () => {
    rien();
    await clic(onglet('Schéma unifilaire'), { apres: 0.3 });
    await toutVoir();
    await zoom(await noeud({ genre: 'minuterie' }), 700);
    await photo('lambert-esc');
  });
  await parle(
    'Le couloir des caves, avec un télérupteur en deux circuits. La chaudière et son thermostat. Le boiler et son horloge.',
    async () => {
      await zoom(await noeud({ genre: 'telerupteur' }), 700);
      await attendre(1.2);
      await zoom(await noeud({ genre: 'thermostat' }), 700);
      await attendre(1);
      await zoom(await noeud({ genre: 'horaire' }), 700);
    },
  );
  await parle('Et le plan de position qui va avec. Les boutons, les lampes, tout est à sa place.', async () => {
    large();
    await clic(onglet('Plan de position'), { apres: 0.4 });
    await toutVoir();
    await photo('lambert-plan');
  });
  await parle(
    'Ouvrez-le, cliquez partout, il est là pour ça. Votre dossier à vous n’est pas touché, il revient quand vous fermez l’exemple.',
  );
  await parle('Dans la prochaine vidéo, on met des panneaux solaires sur le toit de Monsieur Dupont. À tout de suite.');
}
