// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
export const VIDEO = {
  titre: 'UniPos Plan, vidéo 2 : remplir le document',
  montrer: ['Le client, l’installation, le réseau, la terre, l’installateur, et la version du dossier. Puis où tout cela s’imprime.'],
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
    photo,
    ouvrir,
    remplir,
    choisir,
    verifier,
    touche,
  } = o;
  const carte = (titre) =>
    page
      .locator('.carte-doc')
      .filter({ has: page.getByRole('heading', { name: titre }) })
      .first();
  const case_ = (titre, nom) => carte(titre).getByLabel(nom, { exact: true });
  const liste = (titre, nom) => carte(titre).getByLabel(`Choisir : ${nom}`, { exact: true });
  const [INST, CLI, RESP, ORG, VERS] = ['Installation électrique', 'Client', /^Installateur/, 'Organisme agréé', 'Version du dossier'];
  await ouvrir(null, 'document');

  await parle('Bonjour. Dans cette vidéo, on commence un vrai dossier : celui de Monsieur Dupont.');
  await parle('On est dans le premier onglet, le document. C’est la carte d’identité du chantier.', async () => {
    await survoler(onglet('Document'));
    await cadre(onglet('Document'), 0);
  });
  await parle('Tout ce que vous écrivez ici s’imprime tout seul sur chaque page du dossier. Donc, on ne l’écrit qu’une fois.', async () =>
    rien(),
  );

  chapitre('Le client');
  await parle('On commence par le client. Son nom.', async () => {
    await zoom(carte(CLI), 1050);
    await remplir(case_(CLI, 'Nom'), 'Monsieur Dupont');
  });
  await parle('Puis son adresse.', async () => {
    await remplir(case_(CLI, 'Rue'), 'Rue des Exemples');
    await remplir(case_(CLI, 'Numéro'), '12');
    await remplir(case_(CLI, 'Code postal'), '5000');
    await remplir(case_(CLI, 'Commune'), 'Namur');
  });
  await parle('Le téléphone et l’adresse e-mail, c’est comme vous voulez. Rien n’est obligatoire pour continuer.', async () => {
    await survoler(case_(CLI, 'Téléphone'));
    await attendre(0.8);
    await survoler(case_(CLI, 'E-mail'));
  });

  chapitre('L’installation');
  await parle('À gauche, maintenant, c’est l’installation électrique elle-même.', async () => {
    await zoom(carte(INST), 1050);
    await cadre(carte(INST), 0);
  });
  await parle('D’abord, est-ce que c’est une nouvelle installation, ou une installation qui existe déjà ?', async () => {
    rien();
    await survoler(carte(INST).locator('select').first());
  });
  await parle('Ici, c’est une maison neuve. Je choisis nouvelle.', async () => {
    const s = carte(INST).locator('select').first();
    await choisir(s, await s.locator('option').evaluateAll((l) => l.find((x) => x.textContent.startsWith('Nouvelle')).value));
  });
  await parle('C’est important, parce que le règlement n’est pas toujours le même. Le logiciel en tient compte quand il vérifie.');
  await parle(
    'La même adresse que le client, c’est déjà coché. Si le chantier est ailleurs, décochez, et des cases s’ouvrent.',
    async () => {
      const c = carte(INST).getByLabel('Même adresse que le client');
      await verifier('la même adresse est cochée d’office', await c.isChecked());
      await survoler(c);
      await attendre(1.6);
      await clic(c);
      await attendre(1.2);
      await photo('adresse');
      await clic(c);
    },
  );
  await parle('Le code EAN, c’est le numéro du compteur. Vous le trouvez sur la facture d’électricité.', async () => {
    await remplir(case_(INST, 'Code EAN'), '541400000000000000');
    await bulle(case_(INST, 'Code EAN'), '18 chiffres, commence par 5414', 'droite', 60);
  });
  await parle('Le gestionnaire du réseau, on le choisit dans la liste. À Namur, c’est ORES.', async () => {
    rien();
    await choisir(liste(INST, 'Gestionnaire de réseau'), 'ORES');
  });

  chapitre('Le réseau et la terre');
  await parle('Et là, une case très importante : la tension. C’est le type de courant qui arrive dans la maison.', async () => {
    await cadre(case_(INST, 'Tension et nature du courant'), 6);
    await survoler(case_(INST, 'Tension et nature du courant'));
  });
  await parle('Chez Monsieur Dupont, c’est du monophasé. Une phase et un neutre, en 230 V.', async () => {
    rien();
    await choisir(liste(INST, 'Tension et nature du courant'), '1 × 230 V + N ~ 50 Hz');
  });
  await parle('Si vous avez du tétra, vous prenez 3 fois 400 V, plus neutre. C’est dans la même liste.', async () => {
    await bulle(liste(INST, 'Tension et nature du courant'), 'Toutes les tensions sont ici', 'droite', 60);
  });
  await parle('Le schéma de terre, chez les particuliers, c’est presque toujours T T. Votre terre à vous, dans votre sol.', async () => {
    rien();
    await choisir(liste(INST, 'Schéma de mise à la terre'), 'TT');
  });
  await parle('Et la prise de terre. Maison neuve, donc une boucle de terre, au fond des fondations.', async () => {
    const s = liste(INST, 'Type de prise de terre');
    await choisir(s, await s.locator('option').nth(1).getAttribute('value'));
    await photo('reseau');
  });
  await parle('Si aucun choix de la liste ne vous va, vous pouvez toujours taper votre propre texte.', async () => {
    await survoler(case_(INST, 'Type de prise de terre'));
  });

  chapitre('L’installateur');
  await parle('Passons à droite. L’installateur, c’est celui qui fait les travaux.', async () => {
    await zoom(carte(RESP), 1050);
    await cadre(carte(RESP), 0);
  });
  await parle('Si Monsieur Dupont fait tout lui-même, on coche cette case. Son nom et son adresse sont repris.', async () => {
    rien();
    const c = carte(RESP).getByLabel(/Le client lui-même/);
    await clic(c);
    await bulle(c, 'Le client fait les travaux', 'gauche', 60);
    await photo('installateur');
  });
  await parle('Et si c’est vous, l’électricien, il y a encore mieux.', async () => {
    rien();
    await clic(carte(RESP).getByLabel(/Le client lui-même/));
  });
  await parle('Allez dans configuration, puis installateur. Vous écrivez votre entreprise une seule fois.', async () => {
    large();
    await clic(bouton('Configuration'));
    await clic(page.getByRole('dialog').getByRole('button', { name: 'Installateur', exact: true }));
    await attendre(0.5);
    await cadre(page.getByRole('dialog').getByText('Logo', { exact: true }).first(), 6);
  });
  await parle('Elle sera mise d’office dans chaque nouveau dossier. Avec votre logo, et même votre signature.');
  await parle('Je referme.', async () => {
    rien();
    await touche('Escape');
  });

  chapitre('L’organisme et la version');
  await parle(
    'Plus bas, vous avez l’organisme agréé, celui qui viendra contrôler. Vous le remplirez quand vous le connaîtrez.',
    async () => {
      await o.defiler([560, 700], 500);
      await survoler(case_(ORG, 'Nom'));
    },
  );
  await parle('Et la version du dossier. Au début, c’est la version 1.', async () => {
    await zoom(carte(VERS), 1050);
    await survoler(case_(VERS, 'Numéro de version'));
  });
  await parle('Plus tard, si vous changez quelque chose dans la maison, cliquez sur nouvelle version.', async () => {
    await clic(bouton('Nouvelle version'));
    await photo('version');
  });
  await parle('Le numéro augmente, la date se met toute seule, et vous écrivez ce qui a changé.', async () => {
    const d = page.getByLabel(/^Description \(ligne/).last();
    await clic(d);
    await o.ecrire('Ajout d’une prise dans le garage');
  });

  chapitre('Où ça s’imprime');
  await parle('Et tout ça, ça va où ? Regardez, dans imprimer, voici une page du dossier.', async () => {
    large();
    await clic(onglet('Imprimer'));
    await attendre(1.5);
    await photo('imprimer');
  });
  await parle('En bas, dans le cartouche, on retrouve Monsieur Dupont, son adresse, la tension, et la version.', async () => {
    const mot = (t) => page.locator('.imprimer-apercu svg text').filter({ hasText: t }).filter({ visible: true }).last();
    const a = await mot('Monsieur Dupont').boundingBox();
    const b = await mot(/230 V/).boundingBox();
    const z = [a.x - 6, a.y - 20, b.x + 130 - a.x, 90];
    await zoom(z, 900);
    await cadre([a.x - 5, a.y - 6, 120, 56], 0);
    await survoler([a.x + 90, a.y + 30]);
    await attendre(1.6);
    await cadre([b.x - 5, b.y - 6, 130, 56], 0);
    await photo('cartouche');
  });
  await parle('Il ne reste plus qu’à enregistrer. Dans document, vous cliquez sur enregistrer, et vous choisissez où.', async () => {
    rien();
    large();
    await clic(onglet('Document'));
    await zoom([10, 44, 420, 60], 1000);
    await o.sauver('dupont-02');
    await survoler(bouton('Enregistrer'));
    await cadre(bouton('Enregistrer'), 0);
  });
  await parle(
    'Voilà, le document est prêt. Dans la prochaine vidéo, on attaque le schéma : le compteur, le coffret, et les différentiels.',
    async () => {
      rien();
      large();
    },
  );
}
