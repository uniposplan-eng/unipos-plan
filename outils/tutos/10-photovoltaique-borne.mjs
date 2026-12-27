// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
import { RETRAIT } from './06-dessiner-la-maison.mjs';

export const VIDEO = {
  titre: 'UniPos Plan, vidéo 10 : panneaux photovoltaïques, batterie et borne de recharge',
  montrer: [
    'Les panneaux solaires, l’onduleur, le compteur vert, la batterie et la borne de recharge : ce que c’est, comment les mettre dans le schéma, puis sur le plan.',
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
    touche,
    noeud,
    point,
    prendre,
    poser,
    valeur,
    champ,
    categorie,
    ouvrirDossier,
    rail,
    bouton,
    lettre,
  } = o;
  const PV = { cat: 'Sources et photovoltaïque', dossier: 'Installations toutes faites' };
  const lacher = async () => {
    await touche('Escape', 0.1);
    await touche('Escape', 0.1);
  };
  const mettre = async (nom, ou, opt) => {
    await poser(nom, ou, opt);
    await lacher();
  };
  const vers = (...zones) => {
    const x = Math.min(...zones.map((z) => z[0]));
    const y = Math.min(...zones.map((z) => z[1]));
    return [x, y, Math.max(...zones.map((z) => z[0] + z[2])) - x, Math.max(...zones.map((z) => z[1] + z[3])) - y];
  };
  const pv = async () => vers(await noeud({ type: 'onduleur' }), await noeud({ type: 'panneau-solaire' }));
  await ouvrir(suite('dupont-08'), 'schema');
  await toutVoir();

  await parle('Bonjour. Monsieur Dupont veut des panneaux solaires sur son toit, et une borne pour sa voiture. On va les ajouter.');

  chapitre('Comment ça marche');
  await parle('D’abord, en deux mots. Les panneaux fabriquent du courant continu, comme une pile.', async () => {
    await categorie(PV.cat);
    const e = o.element('Panneaux solaires');
    await zoom(e, 700);
    await cadre(e, 0);
    await photo('panneau');
  });
  await parle(
    'La maison, elle, utilise du courant alternatif. Entre les deux, il faut donc un appareil qui transforme : l’onduleur.',
    async () => {
      rien();
      const e = o.element('Onduleur');
      await zoom(e, 700);
      await cadre(e, 0);
    },
  );

  chapitre('Un différentiel pour les panneaux');
  await parle(
    'Je commence par la protection. J’ajoute un différentiel trente milliampères, derrière le trois cents, rien que pour eux.',
    async () => {
      rien();
      large();
      await o.fermerBibliotheque();
      await categorie('Disjoncteurs et différentiels');
      await ouvrirDossier('Tous les différentiels');
      await clic(o.element('Différentiel 30 mA'), { apres: 0.3 });
      await clic(await point('differentiel:300'), { apres: 0.4 });
      await lacher();
      await toutVoir();
      await photo('diff');
    },
  );

  chapitre('Une installation toute faite');
  await parle('Maintenant, je vais dans sources et photovoltaïque, et j’ouvre les installations toutes faites.', async () => {
    await categorie(PV.cat);
    await ouvrirDossier(PV.dossier);
    await photo('toutfait');
  });
  await parle(
    'Trois kilovoltampères, cinq, avec un compteur, avec une batterie, et même en triphasé. Je prends la première, huit panneaux.',
    async () => {
      await attendre(2.4);
      await mettre('Photovoltaïque 3 kVA (8 panneaux)', 'differentiel:30', { ...PV, enieme: -1 });
      await toutVoir();
      await photo('pose');
    },
  );
  await parle('Tout est arrivé d’un coup. Je rapproche, et on regarde ensemble, de bas en haut.', async () => {
    await zoom(await pv(), 560);
    await photo('detail');
  });
  await parle('Un disjoncteur, puis un câble. Et cette grande boîte, c’est l’onduleur, trois kilovoltampères.', async () => {
    await bulle(await noeud({ type: 'onduleur' }), 'L’onduleur', 'gauche', 40);
    await photo('onduleur');
  });
  await parle('Au-dessus, un câble spécial, en continu. H 1 Z 2, c’est le câble solaire.', async () => {
    rien();
    await cadre(await noeud({ type: 'cable', typeCable: 'H1Z2Z2-K' }), 6);
  });
  await parle('Et tout en haut, les panneaux. Huit, de trois cent septante-cinq watts.', async () => {
    rien();
    await bulle(await noeud({ type: 'panneau-solaire' }), 'Les panneaux', 'gauche', 60);
  });
  await parle('Vous en avez dix ? Je clique sur les panneaux, et je l’écris, ici à droite.', async () => {
    rien();
    await clic(await noeud({ type: 'panneau-solaire' }), { apres: 0.5 });
    large();
    await photo('nombre');
    const c = page.locator('.option textarea:visible').first();
    await zoom(c, 900);
    await o.remplir(c, '10 ×\n375 Wc');
    await touche('Tab', 0.3);
    await cadre(c, 4);
    await photo('dix');
  });
  await parle('Même chose pour l’onduleur. Sa puissance est écrite sur sa plaque, et sur sa fiche technique.', async () => {
    rien();
    large();
    await touche('Escape', 0.3);
    await clic(await noeud({ type: 'onduleur' }), { apres: 0.5 });
    await zoom(champ('Caractéristiques'), 900);
    await cadre(champ('Caractéristiques'), 3);
    await photo('puissance');
  });

  chapitre('Le compteur vert');
  await parle('Parfois, il faut aussi un compteur vert. Il compte ce que les panneaux produisent.', async () => {
    rien();
    large();
    await touche('Escape');
    await toutVoir();
  });
  await parle('Dans la bibliothèque, il est là. Je le prends, et je le pose sur le câble, juste avant l’onduleur.', async () => {
    await prendre('Compteur vert (production photovoltaïque)', { cat: PV.cat });
    await clic(await point('cable', { circuit: 'Photovoltaïque', enieme: 0 }), { apres: 0.4 });
    await lacher();
    await zoom(await pv(), 560);
    await photo('compteur');
  });
  await parle(
    'Regardez le petit triangle, dans le compteur. Il montre que le courant va dans l’autre sens, de l’onduleur vers le tableau.',
    async () => {
      await cadre(await noeud({ type: 'compteur' }, -1), 5);
      await attendre(0.5);
      await photo('fleche');
    },
  );

  chapitre('Avec une batterie');
  await parle('Et si Monsieur Dupont veut une batterie ? Il y a aussi un modèle tout prêt, avec un onduleur hybride.', async () => {
    rien();
    large();
    await toutVoir();
    await mettre('Photovoltaïque 5 kVA avec batterie (onduleur hybride)', 'differentiel:30', { ...PV, enieme: -1 });
    await toutVoir();
    await zoom(vers(await noeud({ type: 'onduleur' }, -1), await noeud({ type: 'panneau-solaire' }, -1)), 560);
    await photo('batterie');
  });
  await parle('Hybride, ça veut dire qu’il gère les deux. Les panneaux d’un côté, et la batterie de l’autre.', async () => {
    await bulle(await noeud({ type: 'batterie' }), 'La batterie', 'droite', 40);
    await photo('batterie2');
  });
  await parle('C’était pour vous montrer. Annuler, et on garde la première installation.', async () => {
    rien();
    large();
    await clic(bouton('Annuler'), { apres: 0.5 });
    await toutVoir();
    await photo('annule');
  });

  chapitre('La borne de recharge');
  await parle('Passons à la voiture. Dans les appareils, les circuits tout faits, il y a trois bornes.', async () => {
    await categorie('Appareils');
    await ouvrirDossier('Circuits tout faits');
    const b = o.element('Circuit borne 7,4 kW (type A + RDC-DD dans la borne)');
    await b.evaluate((e) => e.scrollIntoView({ block: 'center' }));
    await attendre(0.4);
    await cadre(b, 0);
    await photo('bornes');
  });
  await parle('Une voiture peut envoyer un peu de courant continu dans l’installation. Et un différentiel normal, ça peut l’aveugler.');
  await parle(
    'Il y a deux solutions. Un différentiel de type B, qui coûte cher. Ou une borne qui surveille elle-même. C’est la deuxième que je prends.',
    async () => {
      rien();
      await mettre('Circuit borne 7,4 kW (type A + RDC-DD dans la borne)', 'differentiel:300', {
        cat: 'Appareils',
        dossier: 'Circuits tout faits',
      });
      await toutVoir();
      await photo('borne');
    },
  );
  await parle(
    'La borne arrive avec son propre différentiel, son disjoncteur, et un câble de dix carrés. Elle est écrite sept virgule quatre kilowatts.',
    async () => {
      await zoom(vers(await noeud({ type: 'borne-recharge' }), await noeud({ type: 'differentiel' }, -1)), 620);
      await photo('borne2');
    },
  );
  await parle('Dans ses propriétés, vous changez la puissance, et vous dites si la détection est dans la borne.', async () => {
    large();
    await clic(await noeud({ type: 'borne-recharge' }), { apres: 0.5 });
    const c = page.getByLabel(/^Détection courant continu/).first();
    await zoom(c, 900);
    await cadre(c, 4);
    await photo('rdc');
  });

  chapitre('Sur le plan');
  await parle('Et bien sûr, tout ça va aussi sur le plan. Deux nouvelles lettres sont arrivées à gauche.', async () => {
    rien();
    large();
    await touche('Escape');
    await clic(onglet('Plan de position'), { apres: 0.5 });
    await toutVoir();
    await photo('plan');
  });
  await parle('L’onduleur, dans le hall, près du coffret. Et la borne, dehors, contre la façade.', async () => {
    const p = (x, y) => o.surPlan(x + RETRAIT[0], y + RETRAIT[1], { apres: 0.5 });
    const tiroir = (t) => page.locator('.palette-panneau button').filter({ hasText: t, visible: true }).first();
    await clic(lettre('K'), { apres: 0.3 });
    await clic(tiroir('nduleur'));
    await p(7850, 5900);
    await lacher();
    await clic(lettre('L'), { apres: 0.3 });
    await clic(tiroir('Borne'));
    await p(11150, 1500);
    await lacher();
    await o.pres(5300, -300, 12400, 7300);
    await photo('plan2');
  });
  await parle(
    'Le K est encore noir. C’est normal, il reste les panneaux. Je vais à l’étage, et je les mets à côté de la maison, comme sur le toit.',
    async () => {
      large();
      await survoler(lettre('K'));
      await attendre(0.8);
      await clic(
        page
          .locator('button')
          .filter({ hasText: /^Étage/ })
          .last(),
        { apres: 0.4 },
      );
      await clic(lettre('K'), { apres: 0.3 });
      await clic(page.locator('.palette-panneau button').filter({ hasText: 'anneau', visible: true }).first());
      await o.surPlan(12600 + RETRAIT[0], 1500 + RETRAIT[1], { apres: 0.5 });
      await lacher();
      await photo('toit');
    },
  );
  await parle('Et voilà. Monsieur Dupont peut rouler au soleil.', async () => {
    await o.pres(-300, -300, 14200, 7300);
    await sauver('dupont-10');
  });
  await parle('Dans la prochaine vidéo, on attaque un gros morceau, mais je vais y aller doucement : la domotique. À tout de suite.');
}
