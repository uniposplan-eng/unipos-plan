// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Rendre ce qu'on a en main sans clavier (sa question du 29/12/2026 : pas de touche Échap sur une tablette) : le bouton
// « Arrêter » à côté de la consigne, dans le schéma, le plan et le multifilaire, au doigt et à la souris, dans les trois
// langues. Le dessin ne bouge pas quand le bouton apparaît, et la consigne n'est pas coupée.
//   node outils/essai-arreter.mjs [image.png]
import { createServer } from 'vite';
import { racine } from './commun.mjs';

const image = process.argv[2];
const serveur = await createServer({ root: racine, logLevel: 'error', server: { port: 1487, strictPort: false, watch: null } });
await serveur.listen();
const nav = await (await import('./navigateur-essai.mjs')).lancerNavigateur();
let rates = 0;

const essayer = async (langue, largeur, hauteur, doigt) => {
  const nom = `${langue} ${largeur}x${hauteur}${doigt ? ' doigt' : ''}`;
  const voir = (quoi, bon, detail = '') => {
    if (!bon) rates++;
    console.log(`${bon ? 'bon ' : 'RATÉ'} ${nom} : ${quoi}${!bon && detail !== '' ? ` : ${JSON.stringify(detail)}` : ''}`);
  };
  const contexte = await nav.newContext({ viewport: { width: largeur, height: hauteur }, hasTouch: doigt, isMobile: doigt });
  const page = await contexte.newPage();
  page.setDefaultTimeout(8000);
  const erreurs = [];
  page.on('pageerror', (e) => erreurs.push(e.message.split('\n')[0]));
  await page.addInitScript((l) => localStorage.setItem('unipos-plan.langue', l), langue);
  await page.goto(serveur.resolvedUrls.local[0], { waitUntil: 'networkidle' });
  const T = (fr) => page.evaluate(async (fr) => (await import('/src/langues/index.ts')).t(fr), fr);
  const appuyer = (cible) => (doigt ? cible.tap() : cible.click());
  const [arreter, echap] = [await T('Arrêter'), await T('Échap')];
  const bas = page.locator('.barre-bas');
  const bouton = page.locator('.arreter-outil');
  const mesurer = () => bas.evaluate((e) => Math.round(e.getBoundingClientRect().top));
  /** Avant, en main, puis rendu par le bouton. */
  const rendre = async (quoi, prendre) => {
    const avant = await mesurer();
    await prendre();
    await bouton.waitFor();
    const pendant = await mesurer();
    const r = await bouton.evaluate((e) => {
      const b = e.getBoundingClientRect();
      const c = document.querySelector('.barre-bas .mode-dessin');
      const dessus = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2);
      return {
        haut: Math.round(b.height),
        dedans: b.left >= 0 && b.right <= innerWidth && b.bottom <= innerHeight,
        libre: e.contains(dessus),
        coupee: c.scrollHeight > c.clientHeight + 1 || c.scrollWidth > c.clientWidth + 1,
        consigne: c.textContent,
        texte: e.innerText.replace(/\s+/g, ' ').trim(),
      };
    });
    voir(`${quoi}, bouton entier et libre`, r.dedans && r.libre && (!doigt || r.haut >= 40), r);
    voir(`${quoi}, texte du bouton`, r.texte === (doigt ? arreter : `${arreter} ${echap}`), r.texte);
    voir(`${quoi}, consigne entière, sans parler d’Échap`, !r.coupee && !r.consigne.includes(`(${echap}`), r);
    voir(`${quoi}, le dessin ne bouge pas`, avant === pendant, [avant, pendant]);
    if (image && doigt && langue === 'fr' && quoi.startsWith('multifilaire, symbole')) await page.screenshot({ path: image });
    await appuyer(bouton);
    await bouton.waitFor({ state: 'detached' });
    voir(`${quoi}, rendu`, (await page.locator('.barre-bas .mode-dessin').count()) === 0);
  };
  const etat = (fichier, f, ...a) => page.evaluate(async ([fichier, f, a]) => void (await import(fichier))[f](...a), [fichier, f, a]);

  await page.evaluate(async () => {
    const e = await import('/src/editeur/etat.ts');
    const { nouveauDocument } = await import('/src/modele/document.ts');
    e.ouvrirDocument(nouveauDocument({ differentiels30: 1 }), null);
    e.changerOnglet('schema');
  });
  await bas.waitFor();
  await page.waitForTimeout(400);
  await rendre('schéma, ajout guidé', async () => {
    const b = page.getByRole('button', { name: await T('Ajout guidé'), exact: true });
    if (await b.isVisible()) await appuyer(b);
    else await b.evaluate((e) => e.click());
  });
  await etat('/src/editeur/etat.ts', 'changerOnglet', 'plan');
  await page.waitForTimeout(500);
  await rendre('plan, mur', () => etat('/src/plan/etat-plan.ts', 'choisirOutilPlan', 'mur'));

  await appuyer(page.getByRole('button', { name: await T('Schéma multifilaire'), exact: true }));
  await appuyer(page.getByRole('button', { name: await T('Commencer une feuille vide'), exact: true }));
  await page.waitForTimeout(400);
  const prendreSymbole = async () => {
    const symbole = page.locator('.biblio-multi-grille button').first();
    if (!(await symbole.count())) await appuyer(page.locator('.biblio-multi-tete').first());
    await appuyer(symbole);
  };
  if (await page.locator('.biblio-multi-tete').first().isVisible()) {
    await rendre('multifilaire, symbole', prendreSymbole);
    await prendreSymbole();
    await appuyer(page.locator('.biblio-multi-grille button[aria-pressed="true"]').first());
    voir('multifilaire, retoucher le symbole le rend aussi', !(await bouton.count()));
  } else voir('multifilaire, bibliothèque visible', false);
  await rendre('multifilaire, fil', () => etat('/src/editeur/multi/etat-multi.ts', 'prendreOutil', { genre: 'fil' }));
  await rendre('multifilaire, texte', () => etat('/src/editeur/multi/etat-multi.ts', 'prendreOutil', { genre: 'note', note: 'texte' }));
  voir('aucune erreur', !erreurs.length, erreurs);
  await contexte.close();
};

const cas = [
  ['fr', 1280, 800, true],
  ['de', 1280, 800, true],
  ['nl', 800, 1280, true],
  ['de', 800, 1280, true],
  ['fr', 1920, 1080, false],
  ['de', 1366, 768, false],
];
await Promise.all(
  [0, 1].map(async (n) => {
    for (const c of cas.filter((_, i) => i % 2 === n))
      await essayer(...c).catch((e) => {
        rates++;
        console.log(`RATÉ ${c.join(' ')} : ${e.message.split('\n').slice(0, 3).join(' ')}`);
      });
  }),
);
await nav.close();
await serveur.close();
console.log(rates ? `${rates} raté(s)` : 'Tout est bon');
process.exit(rates ? 1 : 0);
