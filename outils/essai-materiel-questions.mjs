// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Liste du Matériel du 20/12/2026 dans la vraie page : questions de l'onglet (câbles UTP sans centrale,
// boîtiers à disposer, goulotte du coffret), tailles, précisions, articles écrits à la main, bornes et
// clic droit (schéma et plan). Chaque choix : liste changée, gardé à l'enregistrement, annulé d'un pas ;
// rien qui sorte de l'écran ni ne se recouvre. Puis ancien dossier, tableur et pages imprimées.
//
//   node outils/essai-materiel-questions.mjs [--langue fr] [--largeur 1366] [--doigt]

import { createServer } from 'vite';
import { lireArguments, racine } from './commun.mjs';

const { options } = lireArguments();
const doigt = 'doigt' in options;
const largeur = Number(options.largeur ?? (doigt ? 820 : 1366));
const serveur = await createServer({ root: racine, logLevel: 'error', server: { port: 1471, strictPort: false } });
await serveur.listen();
const nav = await (await import('./navigateur-essai.mjs')).lancerNavigateur();
const contexte = await nav.newContext({
  viewport: { width: largeur, height: doigt ? 900 : 800 },
  ...(doigt ? { hasTouch: true, isMobile: true } : {}),
});
const page = await contexte.newPage();
page.setDefaultTimeout(6000);
const erreurs = [];
page.on('pageerror', (e) => erreurs.push(e.message.split('\n')[0]));
page.on('console', (m) => m.type() === 'error' && !/Failed to load/.test(m.text()) && erreurs.push(m.text().slice(0, 160)));
await page.addInitScript((l) => {
  localStorage.setItem('unipos-plan.langue', l);
  localStorage.setItem('unipos-plan.rappel-materiel-jamais', 'oui');
}, options.langue ?? 'fr');
await page.goto(serveur.resolvedUrls.local[0], { waitUntil: 'networkidle' });

let bons = 0;
const rates = [];
const verifier = (nom, ok, detail = '') => {
  if (ok) bons++;
  else rates.push(`${nom}${detail ? ` : ${detail}` : ''}`);
  console.log(`${ok ? 'bon   ' : 'RATÉ  '} ${nom}${detail ? ` (${detail})` : ''}`);
};
const T = (fr, o) => page.evaluate(async ([x, y]) => (await import('/src/langues/index.ts')).t(x, y), [fr, o]);
const appuyer = (l) => (doigt ? l.tap() : l.click());
const lignes = () =>
  page.evaluate(async () => {
    const { lireEtat } = await import('/src/editeur/etat.ts');
    const { metreDuDossier } = await import('/src/materiel/dossier.ts');
    return metreDuDossier(lireEtat().document).lignes.map((l) => ({
      cle: l.cle,
      nom: l.designation,
      n: l.quantite,
      note: l.note ?? '',
      categorie: l.categorie,
    }));
  });
/** Le dossier relu après enregistrement donne exactement la même liste : les différences, ou rien. */
const relu = () =>
  page.evaluate(async () => {
    const { lireEtat } = await import('/src/editeur/etat.ts');
    const { lireTexte, versTexte } = await import('/src/modele/fichier.ts');
    const { metreDuDossier } = await import('/src/materiel/dossier.ts');
    const d = lireEtat().document;
    const [a, b] = [metreDuDossier(d).lignes, metreDuDossier(lireTexte(versTexte(d)).document).lignes].map((l) =>
      l.map((x) => JSON.stringify(x)),
    );
    return [...a.filter((x) => !b.includes(x)).map((x) => `avant ${x}`), ...b.filter((x) => !a.includes(x)).map((x) => `après ${x}`)].join(
      ' ; ',
    );
  });
const annuler = () => page.evaluate(async () => (await import('/src/editeur/etat.ts')).annuler());
const retablir = () => page.evaluate(async () => (await import('/src/editeur/etat.ts')).retablir());
/** Champs et boutons d'une zone : aucun hors de l'écran, coupé ou sur un autre. */
const mise = (sel) =>
  page.evaluate((s) => {
    const pb = [];
    const l = [...document.querySelectorAll(s)]
      .flatMap((z) => [...z.querySelectorAll('button, select, input, p')])
      .filter((e) => e.checkVisibility() && e.getBoundingClientRect().width > 0);
    const r = l.map((e) => e.getBoundingClientRect());
    l.forEach((e, i) => {
      const nom = (e.getAttribute('aria-label') || e.textContent || e.tagName).trim().slice(0, 40);
      if (r[i].left < -1 || r[i].right > innerWidth + 1) pb.push(`${nom} sort de l'écran`);
      if (e.tagName === 'BUTTON' && e.scrollWidth > e.clientWidth + 2) pb.push(`${nom} coupé`);
      if (e.tagName === 'SELECT' && r[i].width < 60) pb.push(`${nom} trop étroit (${Math.round(r[i].width)})`);
      for (let k = i + 1; k < l.length; k++) {
        if (e.contains(l[k]) || l[k].contains(e)) continue;
        const x = Math.min(r[i].right, r[k].right) - Math.max(r[i].left, r[k].left);
        const y = Math.min(r[i].bottom, r[k].bottom) - Math.max(r[i].top, r[k].top);
        if (x > 2 && y > 2) pb.push(`${nom} recouvre ${(l[k].getAttribute('aria-label') || l[k].textContent).trim().slice(0, 40)}`);
      }
    });
    return [...new Set(pb)].slice(0, 6).join(' ; ');
  }, sel);

/** Deux endroits à disposer (deux interrupteurs hermétiques en bloc), deux RJ45 seules, un coffret sans goulotte. */
const ouvrir = (metre) =>
  page.evaluate(async (metre) => {
    const { creerNoeud, nouveauDocument } = await import('/src/modele/document.ts');
    const etat = await import('/src/editeur/etat.ts');
    const place = (n, x, y) => ({
      id: `s-${n.id}`,
      noeudId: n.id,
      position: { x, y },
      rotation: 0,
      texte: 'auto',
      miroirH: false,
      miroirV: false,
      couleur: '',
      verrouille: false,
    });
    const d = nouveauDocument();
    let tableau;
    const chercher = (n) => (n.type === 'tableau' ? (tableau = n) : n.enfants.forEach(chercher));
    chercher(d.schema);
    const symboles = [place(tableau, 300, 300)];
    const cote = [];
    for (const b of [1, 2]) {
      const herm = () => creerNoeud('interrupteur', { semiEtanche: true });
      const l = [herm(), herm(), creerNoeud('prise', {})];
      tableau.enfants.push(creerNoeud('disjoncteur', { calibre: 16 }, [creerNoeud('cable', {}, l)]));
      symboles.push(place(l[0], b * 2000, 1000), place(l[1], b * 2000 + 80, 1000), place(l[2], b * 2000, 2500));
      cote.push(l[0].id);
    }
    const libres = [1, 2].map(() => creerNoeud('prise-data', { texte: 'RJ45' }));
    libres.forEach((n, i) => symboles.push(place(n, 6000 + i * 800, 2000)));
    const pages = d.plan.pages.slice();
    pages[0] = {
      ...pages[0],
      symboles,
      elements: [
        [0, 0, 8000, 0],
        [8000, 0, 8000, 4000],
        [8000, 4000, 0, 4000],
        [0, 4000, 0, 0],
      ].map(([a, b, c, e], i) => ({ id: `m${i}`, type: 'mur', p1: { x: a, y: b }, p2: { x: c, y: e }, epaisseur: 200, fleche: 0 })),
    };
    etat.ouvrirDocument({ ...d, plan: { ...d.plan, libres, pages }, ...(metre ? { metre } : {}) }, null);
    etat.changerOnglet('materiel');
    window.__commande = cote[0];
    window.__tableau = tableau.id;
  }, metre);
const question = async (fr) => page.locator(`.metre-question[aria-label="${await T(fr)}"]`);
const bouton = async (q, fr) => q.locator('button', { hasText: await T(fr) }).first();

// ----- Les trois questions -------------------------------------------------------------------
await ouvrir();
await page.waitForTimeout(300);
const utp = await question('Comment voulez-vous mesurer les câbles UTP ?');
const boitiers = await question('Comment voulez-vous disposer les boîtiers ?');
const goulotte = await question('Mettez-vous une goulotte au coffret, du sol au plafond ?');
for (const [nom, q] of [
  ['UTP', utp],
  ['boîtiers', boitiers],
  ['goulotte', goulotte],
])
  verifier(`question « ${nom} » posée`, await q.isVisible());
{
  const pb = await mise('.metre-question');
  verifier('questions : rien ne sort de l’écran ni ne se recouvre', !pb, pb);
}
/** Répond ; la question disparaît (ou passe à la suivante), la liste change, « Annuler » la remet, « Rétablir » la reprend. */
const repondre = async (nom, q, choix, controle) => {
  const avant = JSON.stringify(await lignes());
  await appuyer(await bouton(q, choix));
  await page.waitForTimeout(80);
  const l = await lignes();
  const texte = await controle(l);
  verifier(`${nom}, « ${choix} » : bien compté`, texte === true, texte === true ? '' : String(texte));
  const change = await relu();
  verifier(`${nom}, « ${choix} » : gardé à l’enregistrement`, !change, change);
  await annuler();
  await page.waitForTimeout(50);
  verifier(`${nom}, « ${choix} » : un seul « Annuler » remet tout`, JSON.stringify(await lignes()) === avant);
  await page.evaluate(async () => (await import('/src/editeur/etat.ts')).changerOnglet('materiel'));
  verifier(`${nom} : la question revient après « Annuler »`, await q.isVisible());
  await retablir();
  await page.waitForTimeout(50);
  verifier(`${nom}, « ${choix} » : « Rétablir » le reprend`, JSON.stringify(await lignes()) === JSON.stringify(l));
};
const herm = (l) =>
  l
    .filter((x) => x.cle.startsWith('boitier-herm'))
    .map((x) => `${x.n} ${x.cle}`)
    .join(', ');
const cableUtp = (l) => l.filter((x) => /UTP/i.test(x.nom));

await repondre('UTP', utp, 'Depuis le coffret', (l) => (cableUtp(l).some((x) => x.n > 0) ? true : JSON.stringify(cableUtp(l))));
verifier('UTP : la question ne revient pas', !(await utp.isVisible()));
await annuler();
await repondre('UTP', utp, 'Depuis une centrale RJ45 : je la pose sur le plan', async (l) =>
  cableUtp(l).length && cableUtp(l).every((x) => x.n === null) ? true : JSON.stringify(cableUtp(l)),
);
verifier('UTP : la question ne revient pas (centrale)', !(await utp.isVisible()));

const sansChoix = herm(await lignes());
verifier('boîtiers sans réponse : simples et séparés', !/herm:[23]/.test(sansChoix), sansChoix);
await repondre('boîtiers', boitiers, 'Un seul boîtier', (l) =>
  /^1 boitier-herm:2/.test(herm(l)) || /, 1 boitier-herm:2/.test(herm(l)) ? true : herm(l),
);
verifier('boîtiers : le deuxième endroit est encore demandé', await boitiers.isVisible());
await annuler();
await page.evaluate(async () => (await import('/src/editeur/etat.ts')).changerOnglet('materiel'));
await appuyer(boitiers.locator('input[type=checkbox]'));
await repondre('boîtiers partout', boitiers, 'Boîtiers simples dos à dos, 2 entrées en haut et 2 en bas', (l) =>
  herm(l) === '4 boitier-herm:1:2' && l.some((x) => x.cle === 'boitier-herm:1:2' && x.note.includes('4')) ? true : herm(l),
);
verifier('boîtiers : plus rien à demander', !(await boitiers.isVisible()));
await annuler();
await page.evaluate(async () => (await import('/src/editeur/etat.ts')).changerOnglet('materiel'));
if (!(await boitiers.locator('input[type=checkbox]').isChecked())) await appuyer(boitiers.locator('input[type=checkbox]'));
await repondre('boîtiers partout', boitiers, 'Boîtiers simples séparés', (l) => (!/herm:[23]/.test(herm(l)) && herm(l) ? true : herm(l)));

const deGoulotte = (l) => l.filter((x) => /goulotte|kabelgoot|kanal/i.test(x.nom + x.cle)).map((x) => `${x.nom} ${x.n}`);
const motProfonde = 'Profonde (environ 100 mm de profondeur)';
await repondre('goulotte', goulotte, motProfonde, (l) => (deGoulotte(l).length ? true : 'aucune goulotte dans la liste'));
await annuler();
await page.evaluate(async () => (await import('/src/editeur/etat.ts')).changerOnglet('materiel'));
await repondre('goulotte', goulotte, 'Pas de goulotte', (l) => (deGoulotte(l).length ? deGoulotte(l).join() : true));
verifier('goulotte : la question ne revient pas', !(await goulotte.isVisible()));

// ----- Petit matériel : tailles, précisions, articles écrits -------------------------------------
await ouvrir();
await page.waitForTimeout(200);
const ouvrirTiroirs = () => page.evaluate(() => document.querySelectorAll('.tiroir-metre, .metre-famille').forEach((d) => (d.open = true)));
if (await page.locator('.metre-volet-ouvrir').count()) await appuyer(page.locator('.metre-volet-ouvrir').first());
await ouvrirTiroirs();
await page.waitForTimeout(100);
const articles = await page.evaluate(async () => {
  const { TAILLES, PRECISIONS, ARTICLES_CATALOGUE } = await import('/src/materiel/catalogue.ts');
  const { t } = await import('/src/langues/index.ts');
  return [...ARTICLES_CATALOGUE.values()].map((a) => ({
    cle: a.cle,
    nom: t(a.nom),
    tailles: TAILLES[a.cle] ?? [],
    precisions: (PRECISIONS[a.cle] ?? []).map((x) => t(x)),
  }));
});
const bloc = (nom) =>
  page
    .locator('.metre-article-bloc')
    .filter({ has: page.locator('.metre-article', { hasText: new RegExp(`^\\s*${nom.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`) }) })
    .first();
const choix = [
  articles.find((a) => a.cle === 'attache-tube'),
  articles.find((a) => !a.tailles.length),
  ...articles.filter((a, i) => i % 13 === 5 && a.tailles.length && a.precisions.length),
];
for (const a of choix) {
  const b = bloc(a.nom);
  await b.locator('.metre-article input').check();
  await ouvrirTiroirs();
  const taille = a.tailles.at(-1) ?? '45 x 95';
  if (a.tailles.length) await b.locator(`select[aria-label="${await T('Taille')}"]`).selectOption(taille);
  else await b.locator(`input[aria-label="${await T('Taille ou section')}"]`).fill(taille);
  const lp = b.locator(`select[aria-label="${await T('Ajouter une précision')}"]`);
  const precisions = a.precisions.slice(0, 2);
  for (const p of precisions) await lp.selectOption(p);
  const libre = b.locator(`input[aria-label="${await T('Couleur, matière, marque, modèle…')}"]`);
  await libre.focus();
  await page.keyboard.press('End');
  await page.keyboard.type(', Niko 12-3');
  const l = (await lignes()).find((x) => x.nom.startsWith(a.nom));
  const attendu = [taille, ...precisions, 'Niko 12-3'];
  verifier(`${a.cle} : taille et précisions dans le nom`, !!l && attendu.every((x) => l.nom.includes(x)), l?.nom ?? 'pas dans la liste');
  verifier(
    `${a.cle} : une précision choisie n’est plus proposée`,
    !(await lp.count()) || !(await lp.locator('option').allInnerTexts()).includes(precisions[0]),
  );
}
{
  // « Autre taille » : deuxième ligne du même article, « Autre, à écrire » dans la liste.
  const a = choix[0];
  const b = bloc(a.nom);
  await appuyer(b.locator('button', { hasText: await T('Autre taille') }).first());
  const s = b.locator(`select[aria-label="${await T('Taille')}"]`).nth(1);
  await s.selectOption('autre');
  await b.locator(`input[aria-label="${await T('Taille ou section')}"]`).fill('Ø 75 mm');
  const l = (await lignes()).filter((x) => x.nom.startsWith(a.nom));
  verifier(
    '« Autre taille » : deux lignes, chacune sa taille',
    l.length === 2 && l[1].nom.includes('Ø 75 mm'),
    l.map((x) => x.nom).join(' | '),
  );
}
{
  // Article écrit dans une famille, puis par la recherche (« Wago de 4 »).
  const f = page.locator('.metre-famille').nth(1);
  const champ = f.locator(`input[aria-label="${await T('Un autre article, à écrire')}"]`);
  await champ.fill('Bride spéciale de 63');
  await champ.press('Enter');
  const l = (await lignes()).find((x) => x.nom === 'Bride spéciale de 63');
  verifier('article écrit dans une famille : dans sa partie de la liste', !!l, l?.categorie ?? 'absent');
  const recherche = page.locator('.metre-recherche');
  await recherche.fill('zzWago de 47');
  await appuyer(page.locator('.metre-ecrits button', { hasText: 'zzWago de 47' }).first());
  verifier(
    'article écrit par la recherche',
    (await lignes()).some((x) => x.nom === 'zzWago de 47'),
  );
  await recherche.fill('');
}
await ouvrirTiroirs();
{
  const pb = await mise('.metre-articles, .metre-famille');
  verifier('petit matériel : rien ne sort de l’écran ni ne se recouvre', !pb, pb);
  const change = await relu();
  verifier('petit matériel : tout gardé à l’enregistrement', !change, change);
  const sortie = await page.evaluate(async () => {
    const { lireEtat } = await import('/src/editeur/etat.ts');
    const { metreDuDossier, csvMetre } = await import('/src/materiel/dossier.ts');
    const { construirePages, OPTIONS_PAR_DEFAUT } = await import('/src/impression/pages.ts');
    const { t } = await import('/src/langues/index.ts');
    const d = lireEtat().document;
    const o = { schema: false, listeCircuits: false, legende: false, plan: false, journal: false, garde: false, materiel: true };
    const pages = construirePages(d, { ...OPTIONS_PAR_DEFAUT, ...o }, {});
    const zone = document.createElement('div');
    zone.innerHTML = pages.map((p) => p.svg ?? p.contenu ?? '').join('');
    const pdf = zone.textContent.replace(/\s+/g, ' ');
    const csv = csvMetre(metreDuDossier(d).lignes);
    const mots = ['Niko 12-3', 'Ø 75 mm', 'Bride spéciale de 63', 'zzWago de 47', t('Attention : ceci est une estimation.').slice(0, 12)];
    return mots.flatMap((m) => [...(csv.includes(m) ? [] : [`tableur sans « ${m} »`]), ...(pdf.includes(m) ? [] : [`PDF sans « ${m} »`])]);
  });
  verifier('tableur et pages imprimées : tailles, précisions et articles écrits y sont', !sortie.length, sortie.join(' ; '));
}

// ----- Ancien dossier : taille écrite à la main, sans les nouveaux champs ----------------------------
await ouvrir({
  catalogue: { 'attache-tube': { taille: '19 mm maison', quantite: 4 } },
  ajouts: [{ id: 'a', designation: 'Vieux', quantite: 2, unite: 'piece' }],
});
await page.waitForTimeout(150);
if (await page.locator('.metre-volet-ouvrir').count()) await appuyer(page.locator('.metre-volet-ouvrir').first());
await ouvrirTiroirs();
{
  const b = bloc(articles.find((a) => a.cle === 'attache-tube').nom);
  const s = await b.locator(`select[aria-label="${await T('Taille')}"]`).inputValue();
  const v = await b.locator(`input[aria-label="${await T('Taille ou section')}"]`).inputValue();
  verifier('ancien dossier : la taille écrite reste, sous « Autre »', s === 'autre' && v === '19 mm maison', `${s}, ${v}`);
  const l = await lignes();
  verifier('ancien dossier : lignes gardées', l.some((x) => x.nom.includes('19 mm maison')) && l.some((x) => x.nom === 'Vieux'));
}

// ----- Clic droit sur le schéma et sur le plan --------------------------------------------------------
const champsMenu = [
  'Boîte d’encastrement (matériel)',
  'Plaque ou boîtier à plusieurs postes (matériel)',
  'Entrées du boîtier apparent (matériel)',
  'Disposition des boîtiers apparents (matériel)',
];
await ouvrir();
for (const onglet of ['schema', 'plan']) {
  await page.evaluate(async (o) => {
    const etat = await import('/src/editeur/etat.ts');
    etat.changerOnglet(o);
    if (o === 'plan') setTimeout(() => import('/src/plan/etat-plan.ts').then((p) => p.cadrerPlan()), 100);
  }, onglet);
  await page.waitForTimeout(600);
  const point = await page.evaluate(async (o) => {
    if (o === 'plan') {
      const m = document.querySelector('[data-testid="canevas-plan"] svg > g').getScreenCTM();
      return { x: m.a * 2000 + m.e, y: m.d * 1000 + m.f };
    }
    const e = document.querySelector(`[data-noeud="${window.__commande}"], [data-id="${window.__commande}"]`);
    if (!e) return null;
    const r = e.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  }, onglet);
  if (point) {
    await page.mouse.move(point.x, point.y);
    await page.mouse.click(point.x, point.y, { button: 'right' });
    await page.waitForTimeout(300);
  }
  const menu = page.locator('.menu-rapide');
  verifier(`clic droit (${onglet}) : le menu s’ouvre`, !!point && (await menu.isVisible()));
  if (!(await menu.isVisible())) continue;
  const titres = await menu.locator('h4').allInnerTexts();
  const manque = [];
  // La boîte d'encastrement ne vaut pas pour un interrupteur hermétique.
  for (const c of champsMenu.slice(1)) if (!titres.includes(await T(c))) manque.push(c);
  verifier(`clic droit (${onglet}) : entrées, plaque et disposition proposées`, !manque.length, manque.join(', '));
  const pb = await mise('.menu-rapide');
  verifier(`clic droit (${onglet}) : tout tient dans le menu`, !pb, pb);
  const section = menu.locator('section', { hasText: await T('Entrées du boîtier apparent (matériel)') });
  await section
    .locator('button', { hasText: await T('4 entrées') })
    .first()
    .click();
  const n = await page.evaluate(async () => {
    const { lireEtat } = await import('/src/editeur/etat.ts');
    const { trouver } = await import('/src/modele/arbre.ts');
    return trouver(lireEtat().document.schema, window.__commande).noeud.proprietes.entrees;
  });
  verifier(`clic droit (${onglet}) : « 4 entrées » retenu`, n === '4', String(n));
  await page.keyboard.press('Escape');
  await annuler();
}

// ----- Personnalisation : bornes -----------------------------------------------------------------------
await page.evaluate(async () => (await import('/src/editeur/etat.ts')).changerOnglet('personnalisation'));
await page.waitForTimeout(200);
await page.evaluate(() => document.querySelectorAll('details').forEach((d) => (d.open = true)));
{
  const sorte = page.locator(`select[aria-label="${await T('Sorte de bornes')}"]`);
  verifier('bornes : trois lignes d’office (3, 5 et 8 entrées)', (await sorte.count()) === 3, String(await sorte.count()));
  await sorte.first().selectOption('levier');
  const noms = async () => (await lignes()).map((x) => x.nom);
  const attendu = await T('Bornes de connexion à levier, à clips (type Wago 221)');
  verifier(
    'bornes : « à levier » dans la liste',
    (await noms()).some((x) => x.startsWith(attendu)),
  );
  await appuyer(page.locator('button', { hasText: await T('Ajouter des bornes') }));
  verifier('bornes : une ligne de plus', (await sorte.count()) === 4);
  const change = await relu();
  verifier('bornes : gardées à l’enregistrement', !change, change);
  const large = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  verifier('personnalisation : pas plus large que l’écran', large <= 1, `${large} px`);
}
verifier('aucune erreur de page', !erreurs.length, [...new Set(erreurs)].join(' | '));
console.log(`\n${bons} bons, ${rates.length} ratés`);
rates.forEach((r) => console.log(`  ${r}`));
await nav.close();
await serveur.close();
process.exit(rates.length ? 1 : 0);
