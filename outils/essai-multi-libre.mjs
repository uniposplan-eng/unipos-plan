// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Onglet Multifilaire, à l'écran, à la souris et au doigt : un départ moteur complet dessiné comme le ferait un
// électricien (barres, appareils posés, fils tirés, bobine et ses contacts), puis déplacer, copier, feuilles, Annuler.
//   node outils/essai-multi-libre.mjs [dossier d'images\]
import { createServer } from 'vite';
import { racine } from './commun.mjs';

const images = process.argv[2];
const serveur = await createServer({ root: racine, logLevel: 'error', server: { port: 1491, strictPort: false } });
await serveur.listen();
const nav = await (await import('./navigateur-essai.mjs')).lancerNavigateur();
let rates = 0;
const voir = (quoi, bon, detail = '') => {
  if (!bon) rates++;
  console.log(`${bon ? 'bon ' : 'RATÉ'} ${quoi}${!bon && detail !== '' ? ` : ${JSON.stringify(detail)}` : ''}`);
};

const essayer = async (langue, largeur, hauteur, doigt) => {
  const contexte = await nav.newContext({ viewport: { width: largeur, height: hauteur }, hasTouch: doigt });
  const page = await contexte.newPage();
  page.setDefaultTimeout(8000);
  const erreurs = [];
  page.on('pageerror', (e) => erreurs.push(e.message.split('\n')[0]));
  page.on('dialog', (d) => void d.accept());
  await page.addInitScript((l) => localStorage.setItem('unipos-plan.langue', l), langue);
  await page.goto(serveur.resolvedUrls.local[0], { waitUntil: 'networkidle' });
  const nom = `${langue} ${largeur}x${hauteur}${doigt ? ' doigt' : ''}`;
  const T = (fr, v) => page.evaluate(async ([fr, v]) => (await import('/src/langues/index.ts')).t(fr, v), [fr, v]);
  const appuyer = (cible) => (doigt ? cible.tap() : cible.click());
  const bouton = async (fr) => page.getByRole('button', { name: await T(fr), exact: true });
  const multi = () => page.evaluate(async () => (await import('/src/editeur/etat.ts')).lireEtat().document.multiLibre ?? null);
  const image = async (n) => images && (await page.screenshot({ path: `${images}/ecran-${langue}${doigt ? '-doigt' : ''}-${n}.png` }));
  await appuyer(await bouton('Schéma multifilaire'));
  await appuyer(await bouton('Commencer une feuille vide'));
  voir(`${nom} : première feuille`, (await multi())?.feuilles.length === 1);

  /** Point de l'écran d'une case de la grille. */
  const enPx = async (gx, gy) => {
    const m = await page
      .locator('.canevas-multi g')
      .first()
      .evaluate((g) => {
        const c = g.getScreenCTM();
        return { a: c.a, e: c.e, f: c.f };
      });
    return [gx * 2.5 * m.a + m.e, gy * 2.5 * m.a + m.f];
  };
  const toucher = async (gx, gy) => {
    const [x, y] = await enPx(gx, gy);
    if (doigt) return page.touchscreen.tap(x, y);
    await page.mouse.move(x, y);
    await page.mouse.click(x, y);
  };
  const cdp = doigt ? await contexte.newCDPSession(page) : null;
  const glisser = async (a, b) => {
    const [p, q] = [await enPx(...a), await enPx(...b)];
    const pas = [1, 2, 3, 4, 5, 6].map((i) => [p[0] + ((q[0] - p[0]) * i) / 6, p[1] + ((q[1] - p[1]) * i) / 6]);
    if (cdp) {
      const envoi = (type, c) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: c ? [{ x: c[0], y: c[1] }] : [] });
      await envoi('touchStart', p);
      for (const c of pas) await envoi('touchMove', c);
      await envoi('touchEnd');
      // Doigt simulé : le premier toucher après un glisser ne donne pas de clic (pareil sur le plan) ; perdu en bas.
      await page.touchscreen.tap(largeur - 20, hauteur - 8);
    } else {
      await page.mouse.move(...p);
      await page.mouse.down();
      for (const c of pas) await page.mouse.move(...c);
      await page.mouse.up();
    }
  };
  /** Bouton de la bibliothèque ; `forme` : « {nom} 3 pôles ». */
  const symbole = async (fr, forme) =>
    appuyer(
      page.locator('.biblio-multi').getByRole('button', { name: forme ? await T(forme, { nom: await T(fr) }) : await T(fr), exact: true }),
    );
  const choisirDans = async (fr, valeur) =>
    page
      .locator('.panneau-multi label')
      .filter({ hasText: await T(fr) })
      .locator('select')
      .first()
      .selectOption(valeur);
  const echap = async () => (doigt ? appuyer(await bouton('Sélectionner')) : page.keyboard.press('Escape'));

  // Barres : une arrivée posée, puis son fil tiré jusqu'au bout de la feuille.
  for (const [i, c] of ['L1', 'L2', 'L3', 'PE'].entries()) {
    await symbole('Arrivée d’un seul fil (L1, L2, L3, N, terre…)');
    await toucher(4, 6 + 2 * i);
    await echap();
    await toucher(3.2, 6 + 2 * i);
    if (c !== 'L1') await choisirDans('Conducteur', c);
  }
  let m = await multi();
  voir(`${nom} : quatre arrivées`, m.feuilles[0].elements.map((e) => e.p?.nom ?? 'L1').join() === 'L1,L2,L3,PE', m.feuilles[0].elements);
  const xs = m.feuilles[0].elements.map((e) => [e.x, e.y]);
  await appuyer(await bouton('Tirer un fil'));
  for (const [x, y] of xs) {
    await toucher(x, y);
    await toucher(70, y);
    await toucher(70, y);
  }
  await echap();
  m = await multi();
  voir(
    `${nom} : quatre barres tirées`,
    m.feuilles[0].fils.length === 4 && m.feuilles[0].fils.every((w) => w.points.length === 2),
    m.feuilles[0].fils,
  );

  for (const [s, y, forme] of [
    ['Disjoncteur', 20, '{nom} 3 pôles'],
    ['Contacteur 3 pôles : contacts de puissance', 30],
    ['Relais thermique', 40],
    ['Moteur triphasé', 51],
  ]) {
    await symbole(s, forme);
    await toucher(20, y);
    await echap();
  }
  await image(1);
  const relie = () =>
    page.evaluate(async () => {
      const { reseauDe, bornesDe, cleBorne, boutsLibres } = await import('/src/multi/reseau.ts');
      const m = (await import('/src/editeur/etat.ts')).lireEtat().document.multiLibre;
      const r = reseauDe(m.feuilles);
      const moteur = m.feuilles[0].elements.find((e) => e.type === 'moteur-tri');
      return {
        moteur: bornesDe(moteur)
          .map((b) => r.conducteurs.get(r.potentiels.get(cleBorne(moteur, b.rang))) ?? '?')
          .join(),
        libres: boutsLibres(m.feuilles[0]).bornes.length,
        courts: r.courts.size,
      };
    });
  let r = await relie();
  voir(`${nom} : le moteur reçoit L1 L2 L3 et la terre, rien d'oublié`, r.moteur === 'L1,L2,L3,PE' && !r.libres && !r.courts, r);

  // Déplacer le disjoncteur : ses fils suivent, un seul Annuler le remet.
  const q = () => multi().then((x) => x.feuilles[0].elements.find((e) => e.type === 'disjoncteur'));
  const q0 = await q();
  await toucher(q0.x + 2, q0.y + 2);
  await glisser([q0.x + 2, q0.y + 2], [q0.x + 14, q0.y + 2]);
  r = await relie();
  voir(`${nom} : disjoncteur déplacé, toujours relié`, (await q()).x === q0.x + 12 && r.moteur === 'L1,L2,L3,PE' && !r.libres, [
    await q(),
    r,
  ]);
  await image(2);
  await appuyer(page.locator('.onglets-annuler button').first());
  voir(`${nom} : un seul Annuler`, JSON.stringify(await q()) === JSON.stringify(q0), await q());

  // Deuxième feuille : la bobine, et le contacteur de puissance qui en dépend.
  await appuyer(await bouton('Feuille'));
  await symbole('Bobine de contacteur');
  await toucher(20, 40);
  await echap();
  await toucher(20, 40);
  m = await multi();
  const km = m.feuilles[1].elements[0];
  voir(`${nom} : bobine posée et nommée`, /^K\w?1$/.test(km?.repere ?? ''), km);
  await choisirDans('Poser un contact de {repere}'.split(' {')[0], 'contact-f').catch(async () => {
    await page.locator('.panneau-multi select').last().selectOption('contact-f');
  });
  await toucher(40, 30);
  await echap();
  m = await multi();
  const c = m.feuilles[1].elements[1];
  voir(`${nom} : contact lié, 13-14`, c?.maitre === km.id && c?.p?.bornes === '13-14', c);
  await appuyer(page.locator('.pages-plan button').first());
  const kp = m.feuilles[0].elements.find((e) => e.type === 'contacteur-poles');
  await toucher(kp.x + 2, kp.y + 2);
  await choisirDans('Commandé par', km.id);
  m = await multi();
  voir(`${nom} : puissance commandée par la bobine`, m.feuilles[0].elements.find((e) => e.id === kp.id).maitre === km.id);
  await image(3);

  // Tirer un fil d'une borne à une autre, sans changer d'outil (souris).
  await appuyer(page.locator('.pages-plan button').nth(1));
  if (!doigt) {
    await glisser([c.x, c.y + 4], [km.x, km.y]);
    m = await multi();
    voir(
      `${nom} : fil tiré de borne à borne, à angle droit`,
      m.feuilles[1].fils.length === 1 && m.feuilles[1].fils[0].points.length === 4,
      m.feuilles[1].fils,
    );
    await page.keyboard.press('Control+a');
    await page.keyboard.press('Control+d');
    await toucher(70, 40);
    m = await multi();
    const f2 = m.feuilles[1];
    voir(
      `${nom} : dupliqué avec le repère suivant, contact lié à sa copie`,
      f2.elements.length === 4 &&
        f2.elements[2].repere === km.repere.replace('1', '2') &&
        f2.elements[3].maitre === f2.elements[2].id &&
        f2.fils.length === 2,
      f2,
    );
    await page.keyboard.press('Delete');
    voir(`${nom} : Suppr enlève ce qui est choisi`, (await multi()).feuilles[1].elements.length === 2);
  }

  // Court-circuit refusé : un fil de L1 à L2.
  await appuyer(page.locator('.pages-plan button').first());
  const avant = JSON.stringify(await multi());
  await appuyer(await bouton('Tirer un fil'));
  await toucher(60, xs[0][1]);
  await toucher(60, xs[1][1]);
  voir(
    `${nom} : L1 sur L2 refusé et dit`,
    JSON.stringify(await multi()) === avant &&
      (await page.getByText(await T('Refusé : {conducteurs} se toucheraient.', { conducteurs: 'L1 + L2' })).count()) > 0,
  );
  await echap();

  // Texte et cadre.
  await appuyer(await bouton('Cadre'));
  await glisser([60, 20], [90, 40]);
  await appuyer(await bouton('Texte'));
  await toucher(62, 23);
  await page.locator('.panneau-multi textarea').fill('Armoire pompe');
  m = await multi();
  voir(
    `${nom} : cadre et texte`,
    m.feuilles[0].notes.map((n) => n.genre + (n.texte ?? '')).join() === 'cadre,texteArmoire pompe',
    m.feuilles[0].notes,
  );

  // Montage tout fait : sur sa propre feuille, repères à la suite, tout relié ; un seul Annuler l'enlève.
  await echap();
  if (!doigt) await page.locator('.biblio-multi input').fill(await T('Moteur : étoile-triangle'));
  await appuyer(page.locator('.biblio-multi').getByRole('button', { name: await T('Moteur : étoile-triangle'), exact: true }));
  m = await multi();
  const bouts = await page.evaluate(async () => {
    const { boutsLibres } = await import('/src/multi/reseau.ts');
    return boutsLibres((await import('/src/editeur/etat.ts')).lireEtat().document.multiLibre.feuilles.at(-1)).bornes.length;
  });
  const reperes = m.feuilles.flatMap((f) => f.elements.map((e) => (e.maitre ? '' : e.repere))).filter(Boolean);
  voir(
    `${nom} : montage étoile-triangle ajouté, tout relié, aucun repère en double`,
    m.feuilles.length === 3 && m.feuilles[2].elements.length > 20 && !bouts && new Set(reperes).size === reperes.length,
    reperes,
  );
  await image(5);
  await appuyer(page.locator('.onglets-annuler button').first());
  voir(`${nom} : montage enlevé d'un seul Annuler`, (await multi()).feuilles.length === 2);
  // Montage sur deux feuilles : la puissance s'affiche, la commande suit ; le même Annuler enlève les deux.
  const trois = await T('Éclairage : une horloge, trois contacteurs 4P');
  if (!doigt) await page.locator('.biblio-multi input').fill(trois);
  await appuyer(page.locator('.biblio-multi').getByRole('button', { name: trois, exact: true }));
  m = await multi();
  const [puissance, commande] = m.feuilles.slice(2);
  const bobines = commande?.elements.filter((e) => e.type === 'bobine') ?? [];
  voir(
    `${nom} : montage à trois contacteurs sur deux feuilles, contacts liés à leur bobine de l'autre feuille`,
    m.feuilles.length === 4 &&
      bobines.length === 3 &&
      bobines.every((b) => puissance.elements.some((e) => e.type === 'contacteur-poles' && e.maitre === b.id)),
    m.feuilles.map((f) => f.titre),
  );
  await appuyer(page.locator('.onglets-annuler button').first());
  voir(`${nom} : les deux feuilles enlevées d'un seul Annuler`, (await multi()).feuilles.length === 2);
  if (!doigt) await page.locator('.biblio-multi input').fill('');

  // Télérupteur : un poussoir s'en va avec ses lignes ; un clic sur une ligne n'en prend que la partie visée.
  const montage = async (fr) => {
    const x = await T(fr);
    if (!doigt) await page.locator('.biblio-multi input').fill(x);
    await appuyer(page.locator('.biblio-multi').getByRole('button', { name: x, exact: true }));
    if (!doigt) await page.locator('.biblio-multi input').fill('');
    return (await multi()).feuilles.at(-1);
  };
  const annuler = () => appuyer(page.locator('.onglets-annuler button').first());
  const enlever = async () => (doigt ? appuyer(await bouton('Effacer')) : page.keyboard.press('Delete'));
  const etatLignes = () =>
    page.evaluate(async () => {
      const f = (await import('/src/editeur/etat.ts')).lireEtat().document.multiLibre.feuilles.at(-1);
      const l = f.fils.flatMap((w) => w.points.slice(1).map((p, i) => Math.abs(p[0] - w.points[i][0]) + Math.abs(p[1] - w.points[i][1])));
      const { boutsLibres } = await import('/src/multi/reseau.ts');
      return { long: l.reduce((a, b) => a + b, 0), bouts: boutsLibres(f).fils.length, reperes: f.elements.map((e) => e.repere).join() };
    });
  let f = await montage('Éclairage : télérupteur');
  const bp = f.elements.filter((e) => e.type === 'poussoir-f');
  const depart = await etatLignes();
  await toucher(bp[2].x - 1, bp[2].y + 2);
  await enlever();
  const sansBp = await etatLignes();
  voir(
    `${nom} : un poussoir enlevé avec toutes ses lignes, aucun bout qui pend`,
    !sansBp.reperes.includes(bp[2].repere) && sansBp.long < depart.long && sansBp.bouts === depart.bouts,
    { depart, sansBp },
  );
  await image(6);
  await annuler();
  voir(`${nom} : un seul Annuler le remet`, (await etatLignes()).long === depart.long);
  // Ligne au-dessus du poussoir du milieu : elle seule s'en va.
  await toucher(bp[1].x, bp[1].y - 3);
  await enlever();
  const sansLigne = await etatLignes();
  voir(
    `${nom} : une ligne enlevée jusqu'au raccordement, pas plus loin`,
    depart.long - sansLigne.long < 20 && sansLigne.long < depart.long,
    {
      depart,
      sansLigne,
    },
  );
  await annuler();
  // Toute la ligne, avec le bouton du panneau (ou le double clic).
  const longueurDe = (p) => p.slice(1).reduce((r, q, i) => r + Math.abs(q[0] - p[i][0]) + Math.abs(q[1] - p[i][1]), 0);
  const longue = (await multi()).feuilles
    .at(-1)
    .fils.map((w) => w.points)
    .sort((p, q) => longueurDe(q) - longueurDe(p))[0];
  // Près de son bout, sur son dernier trait.
  const [p0, p1] = longue.slice(-2);
  const milieu = [p1[0] + Math.sign(p0[0] - p1[0]) * 1.5, p1[1] + Math.sign(p0[1] - p1[1]) * 1.5];
  await toucher(...milieu);
  const prendreTout = await bouton('Prendre toute la ligne');
  voir(`${nom} : le panneau propose toute la ligne`, (await prendreTout.count()) === 1);
  if (doigt) await appuyer(prendreTout);
  else await page.mouse.dblclick(...(await enPx(...milieu)));
  voir(`${nom} : toute la ligne prise`, (await prendreTout.count()) === 0);
  await enlever();
  const n = longueurDe(longue);
  voir(`${nom} : la ligne entière s'en va`, depart.long - (await etatLignes()).long === n, { depart, n, apres: await etatLignes() });
  await annuler();
  await annuler();

  // Départs : le compteur est en tête de la bibliothèque, la cabine alimente trois tableaux.
  const premiers = await page.locator('.biblio-multi section').first().innerText();
  voir(
    `${nom} : compteur et cabine en haut de la bibliothèque`,
    premiers.includes(await T('Compteur d’énergie mono (kWh)')) && premiers.includes(await T('Cabine haute tension')),
  );
  f = await montage('Départ : cabine haute tension vers trois tableaux');
  voir(
    `${nom} : cabine, gros disjoncteur et trois tableaux`,
    f.elements.filter((e) => e.type === 'tableau').length === 3 && f.elements.some((e) => e.type === 'cabine-ht'),
  );
  await image(7);

  // Son cas du 23/12 : un différentiel lâché sur TD1 s'y accroche, avec ses lignes et des barres pour la suite.
  const td = f.elements.find((e) => e.type === 'tableau');
  const surTd = [td.x + 4, td.y + 3];
  const avantTd = JSON.stringify(await multi());
  const chevauche = () =>
    page.evaluate(async () => {
      const { boiteDe } = await import('/src/multi/catalogue.ts');
      const m = (await import('/src/editeur/etat.ts')).lireEtat().document.multiLibre;
      return m.feuilles.flatMap((f) =>
        f.elements.flatMap((a, i) =>
          f.elements.slice(i + 1).flatMap((b) => {
            const [p, q] = [boiteDe(a), boiteDe(b)];
            const dessus = p.x < q.x + q.l - 0.1 && q.x < p.x + p.l - 0.1 && p.y < q.y + q.h - 0.1 && q.y < p.y + p.h - 0.1;
            return dessus ? [`${a.type} ${b.type}`] : [];
          }),
        ),
      );
    });
  const etatTd = () =>
    page.evaluate(async () => {
      const m = (await import('/src/editeur/etat.ts')).lireEtat().document.multiLibre;
      const vue = (await import('/src/editeur/multi/etat-multi.ts')).lireMulti().feuille;
      const f = m.feuilles.find((x) => x.id === vue);
      const td = f.elements.find((e) => e.repere === 'TD1') ?? f.elements.find((e) => e.type === 'tableau');
      const { boutsLibres, reseauDe, bornesDe, cleBorne } = await import('/src/multi/reseau.ts');
      const r = reseauDe([f]);
      const relies = (type) =>
        f.elements
          .filter((e) => e.type === type && e.y > td.y)
          .map((e) =>
            bornesDe(e)
              .filter((b) => b.cote === 'haut')
              .map((b) => r.conducteurs.get(r.potentiels.get(cleBorne(e, b.rang)) ?? '') ?? '-')
              .join(' '),
          );
      return {
        feuilles: m.feuilles.length,
        format: f.format ?? 'A4',
        td: [td.x, td.y],
        differentiel: relies('differentiel'),
        disjoncteurs: relies('disjoncteur'),
        barres: f.fils
          .filter((w) => w.points.length === 2 && w.points[0][1] === w.points[1][1] && w.points[0][1] > td.y)
          .map((w) => w.points),
        bouts: boutsLibres(f).bornes.filter((b) => b.cote === 'haut').length,
      };
    });
  const nFeuilles = (await multi()).feuilles.length;
  await symbole('Interrupteur différentiel', '{nom} 4 pôles (3 phases + neutre)');
  if (!doigt) {
    await page.mouse.move(...(await enPx(...surTd)));
    const montre = await page
      .locator('.multi-cible')
      .waitFor({ timeout: 3000 })
      .then(() => true)
      .catch(() => false);
    voir(`${nom} : le tableau visé est montré`, montre);
    await image(8);
  }
  await toucher(...surTd);
  const pose = await etatTd();
  voir(
    `${nom} : différentiel accroché au tableau, sur la même feuille agrandie, relié, avec ses barres`,
    pose.format === 'A3' &&
      pose.feuilles === nFeuilles &&
      `${pose.differentiel}` === 'L1 L2 L3 N' &&
      pose.barres.length === 5 &&
      !pose.bouts,
    pose,
  );
  // Les disjoncteurs à la suite : l'un sur les barres, les autres sur le tableau ; le mono prend une phase et le neutre.
  await symbole('Disjoncteur', '{nom} mono (phase + neutre)');
  await toucher(pose.barres[0][0][0] + 8, pose.barres[0][0][1] + 4);
  for (let i = 0; i < 2; i++) await toucher(pose.td[0] + 4, pose.td[1] + 3);
  await echap();
  const suite = await etatTd();
  voir(`${nom} : trois disjoncteurs mono à la suite, reliés`, `${suite.disjoncteurs}` === 'L1 N,L2 N,L3 N' && !suite.bouts, suite);
  voir(`${nom} : rien l'un sur l'autre`, !(await chevauche()).length, await chevauche());
  await image(9);
  for (let i = 0; i < 4; i++) await annuler();
  voir(`${nom} : tout annulé, taille de la feuille comprise`, JSON.stringify(await multi()) === avantTd);

  // Un différentiel déjà dessiné sur le tableau (fait avec la version d'avant) : glissé un peu, il s'accroche.
  await page.evaluate(async (td) => {
    const { changerMulti, multiDuDossier, reglerMulti } = await import('/src/editeur/multi/etat-multi.ts');
    changerMulti((m) => ({
      ...m,
      feuilles: m.feuilles.map((f) =>
        f.elements.some((e) => e.id === td.id)
          ? { ...f, elements: [...f.elements, { id: 'ancien', type: 'differentiel', x: td.x + 3, y: td.y + 1, repere: 'Q9' }] }
          : f,
      ),
    }));
    reglerMulti({ feuille: multiDuDossier().feuilles.at(-1).id });
  }, td);
  await glisser([td.x + 6, td.y + 4], [td.x + 4, td.y + 3]);
  const glisse = await etatTd();
  voir(
    `${nom} : un différentiel déjà posé dessus, glissé, s'accroche`,
    `${glisse?.differentiel}` === 'L1 L2 L3 N' && glisse.barres.length === 5 && !(await chevauche()).length,
    glisse,
  );
  for (let i = 0; i < 2; i++) await annuler();

  // Départs dessinés à part par la 1.0.101 : un bouton les ramène sous leur tableau.
  await page.evaluate(async (td) => {
    const { changerMulti, choisir, reglerMulti } = await import('/src/editeur/multi/etat-multi.ts');
    const { placerAppareil } = await import('/src/multi/accroche.ts');
    const seule = {
      id: 'apart',
      titre: 'TD1',
      elements: [{ id: 's', type: 'tableau-depart', x: 50, y: 5, maitre: td.id }],
      fils: [],
      notes: [],
    };
    const e = { id: 'd', type: 'differentiel', x: 0, y: 0, repere: 'Q9' };
    let feuille;
    changerMulti((m) => {
      const f = m.feuilles.find((x) => x.elements.some((k) => k.id === td.id));
      feuille = f.id;
      const avec = { ...m, feuilles: [...m.feuilles, seule] };
      const p = placerAppareil(avec, seule, e, 54 * 2.5, 8 * 2.5, { relier: true, large: false });
      return { ...avec, feuilles: avec.feuilles.map((x) => (x.id === 'apart' ? p.feuille : x)) };
    });
    reglerMulti({ feuille });
    choisir([td.id]);
  }, td);
  await appuyer(await bouton('Ramener ses départs sur cette feuille'));
  const ramene = await etatTd();
  voir(
    `${nom} : les départs d'une autre feuille reviennent sous leur tableau`,
    ramene.feuilles === nFeuilles && `${ramene.differentiel}` === 'L1 L2 L3 N' && ramene.barres.length === 5 && !(await chevauche()).length,
    ramene,
  );
  await image(10);
  // Même dossier, sans passer par le bouton : un disjoncteur lâché sur le tableau les ramène aussi ; un seul Annuler.
  await annuler();
  await echap();
  const aPart = JSON.stringify(await multi());
  await symbole('Disjoncteur', '{nom} mono (phase + neutre)');
  await toucher(...surTd);
  await echap();
  const revenu = await etatTd();
  voir(
    `${nom} : lâché sur le tableau, tout revient et reste sur la même feuille`,
    revenu.feuilles === nFeuilles &&
      `${revenu.disjoncteurs}` === 'L1 N' &&
      `${revenu.differentiel}` === 'L1 L2 L3 N' &&
      !(await chevauche()).length,
    revenu,
  );
  await annuler();
  voir(`${nom} : un seul Annuler remet les deux feuilles`, JSON.stringify(await multi()) === aPart);
  await page.evaluate(async (id) => (await import('/src/editeur/multi/etat-multi.ts')).choisir([id]), td.id);
  await appuyer(await bouton('Ramener ses départs sur cette feuille'));
  // La taille de la feuille se choisit ; trop petite, elle n'est pas proposée.
  await page.evaluate(async () => (await import('/src/editeur/multi/etat-multi.ts')).choisir([]));
  const taille = page.locator('.panneau-multi select').filter({ has: page.locator('option[value="A2"]') });
  if (await taille.count()) {
    voir(`${nom} : A4 refusé quand le dessin n'y tient pas`, await taille.locator('option[value="A4"]').evaluate((o) => o.disabled));
    await taille.selectOption('A2');
    voir(`${nom} : feuille en A2`, (await etatTd()).format === 'A2');
    await annuler();
  }
  for (let i = 0; i < 2; i++) await annuler();
  await annuler();

  // Sa feuille du 23/12 au soir : compteur, tableau principal et trois TD, chacun relié en le posant.
  const neuve = async () => {
    await page.evaluate(async () => (await import('/src/editeur/multi/etat-multi.ts')).ajouterFeuille());
    await page.waitForTimeout(200);
  };
  /** Bornes du haut (ou du bas) de chaque appareil de la feuille, et le conducteur qui y arrive. */
  const liens = (cote = 'haut') =>
    page.evaluate(async (cote) => {
      const m = (await import('/src/editeur/etat.ts')).lireEtat().document.multiLibre;
      const vue = (await import('/src/editeur/multi/etat-multi.ts')).lireMulti().feuille;
      const f = m.feuilles.find((x) => x.id === vue);
      const { reseauDe, bornesDe, cleBorne } = await import('/src/multi/reseau.ts');
      const r = reseauDe([f]);
      const relie = (b) => f.fils.some((w) => r.potentiels.get(w.id) === r.potentiels.get(cleBorne(b.element, b.rang)));
      return f.elements.map((e) =>
        bornesDe(e)
          .filter((b) => b.cote === cote)
          .map((b) => (relie(b) ? r.conducteurs.get(r.potentiels.get(cleBorne(e, b.rang))) : '-'))
          .join(' '),
      );
    }, cote);
  const outilVu = () => page.evaluate(async () => (await import('/src/editeur/multi/etat-multi.ts')).lireMulti().outil.genre);
  const chercher = async (fr) => (doigt ? undefined : page.locator('.biblio-multi input').fill(await T(fr)));
  await neuve();
  await chercher('Compteur d’énergie triphasé avec neutre (kWh)');
  await symbole('Compteur d’énergie triphasé avec neutre (kWh)');
  await toucher(7, 9);
  await echap();
  if (!doigt) await page.locator('.biblio-multi input').fill('');
  await symbole('Tableau triphasé avec neutre (TD)');
  await toucher(7, 28);
  await echap();
  await symbole('Tableau mono (TD)');
  for (const x of [6, 36, 62]) await toucher(x, 47);
  await echap();
  const pre = await liens();
  voir(
    `${nom} : compteur, tableau principal et trois TD reliés en les posant`,
    `${pre.slice(1)}` === 'L1 L2 L3 N -,L1 N PE,L2 N PE,L3 N PE',
    pre,
  );
  await image(11);
  // Les mêmes, déjà posés sans leurs lignes : « Tout relier ».
  const sansLignes = () =>
    page.evaluate(async () => {
      const { changerMulti, lireMulti } = await import('/src/editeur/multi/etat-multi.ts');
      const { feuille } = lireMulti();
      changerMulti((m) => ({ ...m, feuilles: m.feuilles.map((f) => (f.id === feuille ? { ...f, fils: [] } : f)) }));
    });
  await sansLignes();
  await appuyer(await bouton('Tout relier'));
  voir(`${nom} : « Tout relier » les remet`, `${await liens()}` === `${pre}`, await liens());

  // Ou en glissant un peu le tableau principal.
  await sansLignes();
  await toucher(7, 28);
  await glisser([7, 28], [9, 29]);
  voir(`${nom} : tableau principal glissé, tout se relie`, `${await liens()}` === `${pre}`, await liens());
  await echap();

  // Un disjoncteur posé à l'écart : ses fils suivent, un clic sur le compteur les raccorde.
  await neuve();
  if (!doigt) await chercher('Compteur d’énergie triphasé avec neutre (kWh)');
  await symbole('Compteur d’énergie triphasé avec neutre (kWh)');
  await toucher(20, 12);
  await echap();
  if (!doigt) await page.locator('.biblio-multi input').fill('');
  await symbole('Disjoncteur', '{nom} 4 pôles (3 phases + neutre)');
  await toucher(60, 35);
  voir(`${nom} : posé à l'écart, ses fils sont en main`, (await outilVu()) === 'raccorder', await outilVu());
  if (!doigt) {
    await page.mouse.move(...(await enPx(40, 25)));
    voir(`${nom} : quatre fils suivent la souris`, (await page.locator('.multi-fils .multi-propose').count()) === 4);
    await page.mouse.move(...(await enPx(20, 12)));
    voir(`${nom} : sur le compteur, leur vrai trajet est montré`, (await page.locator('.multi-tenu .multi-propose').count()) === 4);
    await image(12);
  }
  await toucher(20, 12);
  voir(`${nom} : raccordé au compteur, borne à borne`, (await liens())[1] === 'L1 L2 L3 N', await liens());
  voir(`${nom} : le même symbole est de nouveau en main`, (await outilVu()) === 'poser', await outilVu());
  await echap();
  // Un mono, raccordé à une ligne montrée : il prend cette phase.
  await symbole('Disjoncteur', '{nom} mono (phase + neutre)');
  await toucher(85, 50);
  await toucher(60, 35);
  voir(`${nom} : disjoncteur mono raccordé au disjoncteur d'à côté`, (await liens())[2] === 'L1 N', await liens());
  await toucher(100, 20);
  await toucher(105, 40);
  voir(`${nom} : clic dans le vide, il reste sans fils`, (await liens())[3] === '- -' && (await outilVu()) === 'poser', await liens());
  await echap();
  await toucher(100, 20);
  await appuyer(await bouton('Raccorder'));
  await toucher(60, 35);
  voir(`${nom} : bouton « Raccorder », plus tard`, /^L\d N$/.test((await liens())[3]), await liens());
  voir(`${nom} : rien l'un sur l'autre après les raccordements`, !(await chevauche()).length, await chevauche());
  await image(13);
  await annuler();
  voir(`${nom} : « Annuler » enlève ses fils`, (await liens())[3] === '- -', await liens());
  await echap();

  // Sa deuxième feuille du 23/12 : TD sans neutre, disjoncteurs mono dessous, terre, déplacer pour raccorder ailleurs.
  const rougeOuCourt = () =>
    page.evaluate(async () => {
      const { reseauDe } = await import('/src/multi/reseau.ts');
      const m = (await import('/src/editeur/etat.ts')).lireEtat().document.multiLibre;
      const vue = (await import('/src/editeur/multi/etat-multi.ts')).lireMulti().feuille;
      return {
        courts: reseauDe([m.feuilles.find((x) => x.id === vue)]).courts.size,
        rouges: document.querySelectorAll('.canevas-multi path[stroke="#e11d1d"]').length,
        dit: document.querySelectorAll('.multi-court').length,
      };
    });
  const net = async (quoi) => {
    const r = await rougeOuCourt();
    voir(`${nom} : ${quoi}, aucun court-circuit`, !r.courts && !r.rouges && !r.dit, r);
  };
  await neuve();
  if (!doigt) await chercher('Compteur d’énergie triphasé avec neutre (kWh)');
  await symbole('Compteur d’énergie triphasé avec neutre (kWh)');
  await toucher(7, 9);
  await echap();
  if (!doigt) await page.locator('.biblio-multi input').fill('');
  await symbole('Tableau triphasé avec neutre (TD)');
  await toucher(7, 26);
  await echap();
  await symbole('Tableau triphasé sans neutre (TD)');
  for (const x of [28, 60]) await toucher(x, 46);
  await echap();
  const tds = await liens();
  voir(`${nom} : TD sans neutre reliés`, `${tds.slice(2)}` === 'L1 L2 L3 PE,L1 L2 L3 PE', tds);
  await symbole('Disjoncteur', '{nom} mono (phase + neutre)');
  for (let i = 0; i < 3; i++) {
    await toucher(28, 46);
    if ((await outilVu()) === 'raccorder') await echap();
  }
  await echap();
  await net('trois mono sous un TD sans neutre');
  voir(`${nom} : une phase chacun, pas de neutre`, `${(await liens()).slice(4)}` === 'L1 -,L2 -,L3 -', await liens());
  await image(14);
  await toucher(28, 46);
  await page.locator('.panneau-multi select').first().selectOption('tri');
  await page.waitForTimeout(300);
  voir(
    `${nom} : « Réseau » avec neutre, le TD et ses départs le reçoivent`,
    `${(await liens()).slice(2)}` === 'L1 L2 L3 N PE,L1 L2 L3 PE,L1 N,L2 N,L3 N',
    await liens(),
  );
  await net('neutre ajouté');
  await echap();
  await image(15);
  await symbole('Terre');
  await toucher(7, 26);
  await echap();
  voir(`${nom} : prise de terre lâchée sur le tableau principal`, (await liens())[1] === 'L1 L2 L3 N PE', await liens());
  await net('terre reliée');
  await image(16);

  // Le dernier disjoncteur, tiré loin de tout : il se défait ; reposé sur l'autre TD, il s'y relie.
  const place = async (repere) =>
    page.evaluate(async (repere) => {
      const m = (await import('/src/editeur/etat.ts')).lireEtat().document.multiLibre;
      const vue = (await import('/src/editeur/multi/etat-multi.ts')).lireMulti().feuille;
      const { boiteDe } = await import('/src/multi/catalogue.ts');
      const b = boiteDe(m.feuilles.find((x) => x.id === vue).elements.find((e) => e.repere === repere));
      return [(b.x + b.l / 2) / 2.5, (b.y + b.h / 2) / 2.5];
    }, repere);
  const rangs = () =>
    page.evaluate(async () => {
      const m = (await import('/src/editeur/etat.ts')).lireEtat().document.multiLibre;
      const vue = (await import('/src/editeur/multi/etat-multi.ts')).lireMulti().feuille;
      return m.feuilles.find((x) => x.id === vue).elements.map((e) => e.repere ?? '');
    });
  const de = async (repere) => (await liens())[(await rangs()).indexOf(repere)];
  const [autre, q2, q3] = [3, 5, 6].map(
    (
      (t) => (k) =>
        t[k]
    )(await rangs()),
  );
  const a = await place(q3);
  await toucher(...a);
  await glisser(a, [a[0] + 40, a[1] + 1]);
  const seul = [await de(q3), await de(q2)];
  voir(`${nom} : tiré loin de tout, il se défait de ses lignes`, `${seul}` === '- -,L2 N', seul);
  await net('disjoncteur défait');
  voir(`${nom} : ses fils sont en main pour le remettre ailleurs`, (await outilVu()) === 'raccorder', await outilVu());
  await toucher(...(await place(q2)));
  voir(`${nom} : raccordé ailleurs d'un clic`, (await de(q3)) !== '- -', await liens());
  await annuler();
  await echap();
  const b = await place(q3);
  await toucher(...b);
  await glisser(b, await place(autre));
  voir(`${nom} : lâché sur l'autre TD, il prend ses lignes`, /^L\d -$/.test(await de(q3)), await liens());
  await net('disjoncteur déplacé');
  await echap();
  await toucher(...(await place(q2)));
  await appuyer(await bouton('Détacher'));
  voir(`${nom} : « Détacher »`, (await de(q2)) === '- -' && (await outilVu()) === 'raccorder', await liens());
  await echap();
  await net('disjoncteur détaché');
  voir(`${nom} : rien l'un sur l'autre à la fin`, !(await chevauche()).length, await chevauche());
  await image(17);

  // Son cas du 23/12, plus tard : des différentiels sur les barres, puis plusieurs disjoncteurs sous chacun, tout rempli.
  await neuve();
  await symbole('Compteur d’énergie triphasé avec neutre (kWh)');
  await toucher(8, 9);
  await symbole('Tableau triphasé avec neutre (TD)');
  await toucher(8, 24);
  await symbole('Interrupteur différentiel', '{nom} 4 pôles (3 phases + neutre)');
  await toucher(...(await place((await rangs())[1])));
  voir(
    `${nom} : le différentiel accroché est choisi, prêt à remplir`,
    (await outilVu()) === 'choisir' && (await page.locator('.panneau-multi').innerText()).includes(await T('Calibre (A)')),
  );
  await symbole('Interrupteur différentiel', '{nom} 4 pôles (3 phases + neutre)');
  await toucher(25, 48);
  await toucher(41, 48);
  await echap();
  const [dA, dB] = (await rangs()).slice(-2);
  voir(`${nom} : deux différentiels sur les barres`, (await de(dA)) === 'L1 L2 L3 N' && (await de(dB)) === 'L1 L2 L3 N', await liens());
  await symbole('Disjoncteur', '{nom} 2 pôles (deux phases)');
  for (const d of [dA, dB, dA]) await toucher(...(await place(d)));
  await symbole('Disjoncteur', '{nom} mono (phase + neutre)');
  // Ce qu'on écrit avec l'appareil en main va sur chacun de ceux qu'on pose.
  const ecrire = async (fr, v) => {
    const l = page
      .locator('.panneau-multi label')
      .filter({ hasText: await T(fr) })
      .locator('input')
      .first();
    await l.fill(v);
    await l.press('Enter');
  };
  await ecrire('Calibre (A)', '16');
  await ecrire('Courbe', 'C');
  for (const d of [dA, dB]) await toucher(...(await place(d)));
  await echap();
  const neufs = (await rangs()).slice(-5);
  const lus = [];
  for (const q of neufs) lus.push(await de(q));
  voir(`${nom} : trois disjoncteurs sous l'un, deux sous l'autre`, `${lus}` === 'L1 L2,L1 L2,L2 L3,L1 N,L1 N', lus);
  await net('disjoncteurs répartis');

  // Sa feuille telle qu'il l'a laissée : un disjoncteur collé sous le premier différentiel, un autre égaré à côté de lui.
  const saFeuille = () =>
    page.evaluate(
      async ([dA, garde, perdu]) => {
        const { ecrireFeuille, lireMulti } = await import('/src/editeur/multi/etat-multi.ts');
        const m = (await import('/src/editeur/etat.ts')).lireEtat().document.multiLibre;
        const f = m.feuilles.find((x) => x.id === lireMulti().feuille);
        const { bornesDe, reseauDe, cleBorne } = await import('/src/multi/reseau.ts');
        const h = f.elements.find((e) => e.repere === dA);
        const r = reseauDe([f]);
        const bas = bornesDe(h).filter((b) => b.cote === 'bas');
        const nets = new Set(bas.map((b) => r.potentiels.get(cleBorne(h, b.rang))));
        const x = bas[0].point[0];
        const pose = { [garde]: x, [perdu]: x + 4 };
        const dessous = f.elements.filter((e) =>
          bornesDe(e).some((b) => b.cote === 'haut' && nets.has(r.potentiels.get(cleBorne(e, b.rang)))),
        );
        const elements = f.elements
          .filter((e) => !dessous.includes(e) || e.repere in pose)
          .map((e) => {
            if (!(e.repere in pose)) return e;
            const b = bornesDe(e).find((k) => k.cote === 'haut').point;
            return { ...e, x: e.x + pose[e.repere] - b[0], y: e.y + bas[0].point[1] + 1 - b[1] };
          });
        const fils = f.fils.filter((w) => !nets.has(r.potentiels.get(w.id)));
        for (const b of bas.slice(0, 2)) fils.push({ id: `c${b.rang}`, points: [b.point, [b.point[0], b.point[1] + 1]] });
        ecrireFeuille({ ...f, elements, fils });
      },
      [dA, neufs[0], neufs[2]],
    );
  const paire = async () => `${await de(neufs[0])},${await de(neufs[2])}`;
  await saFeuille();
  voir(`${nom} : sa feuille refaite, le deuxième n'est pas relié`, (await paire()) === 'L1 L2,- -', await paire());
  await echap();
  await appuyer(await bouton('Tout relier'));
  voir(`${nom} : « Tout relier » le met à côté du premier`, (await paire()) === 'L1 L2,L2 L3', await paire());
  await net('sa feuille, tout relié');
  voir(`${nom} : rien l'un sur l'autre après « Tout relier »`, !(await chevauche()).length, await chevauche());
  await annuler();
  await echap();
  voir(`${nom} : annulé, il est de nouveau seul`, (await paire()) === 'L1 L2,- -', await paire());
  const perdu = await place(neufs[2]);
  await toucher(...perdu);
  await glisser(perdu, await place(dA));
  voir(`${nom} : tiré sur son différentiel, il s'y met`, (await paire()) === 'L1 L2,L2 L3', await paire());
  await net('sa feuille, disjoncteur tiré');
  voir(`${nom} : rien l'un sur l'autre après l'avoir tiré`, !(await chevauche()).length, await chevauche());
  await echap();
  await symbole('Disjoncteur', '{nom} mono (phase + neutre)');
  await toucher(...(await place(dA)));
  await echap();
  neufs[3] = (await rangs()).at(-1);
  voir(`${nom} : et un de plus`, (await de(neufs[3])) === 'L1 N', await liens());

  // Volet replié : il s'ouvre en choisissant un différentiel, et se remplit.
  await appuyer(await bouton('Fermer les propriétés'));
  voir(`${nom} : volet replié`, !(await page.locator('.panneau-multi').count()));
  await toucher(...(await place(dA)));
  voir(`${nom} : choisir un appareil ouvre ses réglages`, await page.locator('.proprietes-cadre.par-dessus .panneau-multi').isVisible());
  await ecrire('Calibre (A)', '125');
  await ecrire('Sensibilité (mA)', '300');
  await ecrire('Type (AC, A, F, B)', 'A');
  await image(18);
  const ecrits = await page.locator('.canevas-multi text').allTextContents();
  const attendus = ['125 A', '300 mA', await T('type {classe}', { classe: 'A' }), 'C 16 A'];
  voir(
    `${nom} : ce qu'on remplit est écrit sur la feuille`,
    attendus.every((x) => ecrits.includes(x)),
    ecrits,
  );
  await toucher(60, 14);
  voir(`${nom} : rien de choisi, le volet se replie`, !(await page.locator('.panneau-multi').count()));
  // Alimenter : choisi dans la liste du disjoncteur, ou lâché dessus.
  await toucher(...(await place(neufs[3])));
  await page.locator('[data-multi=alimente]').selectOption({ label: await T('Prise 2P+T') });
  await page.waitForTimeout(200);
  const alimente = async () => (await liens()).at(-1);
  voir(`${nom} : une prise choisie dans « Ce qu'il alimente »`, /^L\d N PE$/.test(await alimente()), await liens());
  voir(`${nom} : la prise est choisie, prête à remplir`, await page.locator('.panneau-multi').isVisible());
  await ecrire('Câble', 'XVB 3G2,5');
  await echap();
  await symbole('Luminaire avec borne de terre');
  await toucher(...(await place(neufs[4])));
  await echap();
  voir(`${nom} : un luminaire lâché sur un disjoncteur`, /^L\d N PE$/.test(await alimente()), await liens());
  await net('récepteurs posés');
  voir(`${nom} : rien l'un sur l'autre avec les récepteurs`, !(await chevauche()).length, await chevauche());
  await image(19);
  await appuyer(await bouton('Ouvrir les propriétés'));

  // Rien ne déborde, tout est enregistré et relu.
  const deborde = await page.evaluate(() =>
    [...document.querySelectorAll('.onglet-multi button, .panneau-multi *')]
      .filter(
        (e) =>
          e.scrollWidth > e.clientWidth + 1 &&
          getComputedStyle(e).overflow === 'visible' &&
          e.clientWidth > 0 &&
          !(e instanceof SVGElement),
      )
      .map((e) => e.textContent.slice(0, 40)),
  );
  voir(`${nom} : rien ne déborde`, !deborde.length, deborde);
  const pareil = await page.evaluate(async () => {
    const { lireTexte, versTexte } = await import('/src/modele/fichier.ts');
    const d = (await import('/src/editeur/etat.ts')).lireEtat().document;
    // L'ordre des clés n'a pas d'importance.
    const range = (v) =>
      JSON.stringify(v, (_, x) =>
        x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x,
      );
    return range(lireTexte(versTexte(d)).document.multiLibre) === range(d.multiLibre);
  });
  voir(`${nom} : enregistré et relu à l'identique`, pareil);
  await image(4);
  voir(`${nom} : aucune erreur`, !erreurs.length, erreurs);
  await contexte.close();
};

const essais = [
  ['fr', 1500, 900, false],
  ['nl', 1280, 720, false],
  ['de', 1138, 711, true],
];
await Promise.all(
  essais.map((e) => essayer(...e).catch((x) => voir(`${e.join(' ')} : ${String(x.message).split('\n').slice(0, 3).join(' ')}`, false))),
);
await nav.close();
await serveur.close();
console.log(rates ? `${rates} raté(s)` : 'Tout est bon');
process.exit(rates ? 1 : 0);
