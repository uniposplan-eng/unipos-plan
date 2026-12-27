// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Multifilaire modifié à la main, à l'écran, à la souris et au doigt, dans les trois langues : glisser un
// appareil, un départ, une inscription ; réécrire, cacher, notes, nouvelle feuille, flèches, Suppr, Annuler,
// retour au dessin automatique, et rien de changé dans l'unifilaire.
//   node outils/essai-multifilaire-retouches.mjs [image.png]
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { createServer } from 'vite';
import { racine } from './commun.mjs';

const image = process.argv[2];
const serveur = await createServer({ root: racine, logLevel: 'error', server: { port: 1487, strictPort: false } });
await serveur.listen();
const nav = await (await import('./navigateur-essai.mjs')).lancerNavigateur();
const texte = await readFile(path.join(racine, 'src/guides/exemples/maison-dupont-2.unipos'), 'utf8');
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
  const questions = [];
  page.on('dialog', (d) => {
    questions.push(d.message());
    void d.accept();
  });
  await page.addInitScript((l) => localStorage.setItem('unipos-plan.langue', l), langue);
  await page.goto(serveur.resolvedUrls.local[0], { waitUntil: 'networkidle' });
  const nom = `${langue} ${largeur}x${hauteur}${doigt ? ' doigt' : ''}`;
  const T = (fr) => page.evaluate(async (fr) => (await import('/src/langues/index.ts')).t(fr), fr);
  const bouton = async (fr, dans = page) => dans.getByRole('button', { name: await T(fr), exact: true });
  const appuyer = (cible) => (doigt ? cible.tap() : cible.click());
  const retouches = () =>
    page.evaluate(async () => (await import('/src/editeur/etat.ts')).lireEtat().document.multifilaire?.retouches ?? null);
  const schema = () => page.evaluate(async () => JSON.stringify((await import('/src/editeur/etat.ts')).lireEtat().document.schema));
  await page.evaluate(async (texte) => {
    const etat = await import('/src/editeur/etat.ts');
    const { lireTexte } = await import('/src/modele/fichier.ts');
    etat.ouvrirDocument(lireTexte(texte).document, null);
    etat.changerOnglet('schema');
  }, texte);
  const avant = await schema();
  await appuyer(await bouton('Multifilaire'));
  /** Glisse de dx, dy points d'écran, depuis le milieu de la cible (souris ou doigt). */
  const doigts = doigt ? await contexte.newCDPSession(page) : null;
  const glisser = async (cible, dx, dy) => {
    await cible.scrollIntoViewIfNeeded();
    const b = await cible.boundingBox();
    const [x, y] = [b.x + b.width / 2, b.y + b.height / 2];
    const pas = [1, 2, 3, 4, 5].map((i) => [x + (dx * i) / 5, y + (dy * i) / 5]);
    if (doigts) {
      const toucher = (type, p) => doigts.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p[0], y: p[1] }] : [] });
      await toucher('touchStart', [x, y]);
      for (const p of pas) await toucher('touchMove', p);
      await toucher('touchEnd');
    } else {
      await page.mouse.move(x, y);
      await page.mouse.down();
      for (const p of pas) await page.mouse.move(...p);
      await page.mouse.up();
    }
    await page.waitForTimeout(60);
  };
  // Un circuit pris par son disjoncteur, puis par son fil : il change de phase, et lui seul.
  const phases = () =>
    page.evaluate(async () => {
      const { schemaMultifilaire } = await import('/src/multifilaire/feuilles.ts');
      const { zoneUtile } = await import('/src/impression/pages.ts');
      const m = schemaMultifilaire((await import('/src/editeur/etat.ts')).lireEtat().document, zoneUtile('A4'));
      const dites = [...m.passages].filter(([, p]) => p.choix.length).map(([id, p]) => [id, p.sortie.join('+')]);
      return { dites: Object.fromEntries(dites), prises: m.feuilles.flatMap((f) => f.prises).filter((p) => p.barres.length) };
    });
  for (const [mode, rang, forme] of [
    ['par le disjoncteur', 1, 'rect >> nth=1'],
    ['par le fil', 2, 'rect >> nth=0'],
    ['en modifiant à la main', 1, 'rect >> nth=0'],
  ]) {
    if (mode.startsWith('en')) await appuyer(await bouton('Modifier à la main'));
    const p0 = await phases();
    const prise = p0.prises[rang];
    const but = prise.barres.at(-1);
    const cible = page.locator(`[data-prise="${prise.id}"][data-fil="${prise.fil}"]`);
    const mmIci = (await page.locator('.feuille-multifilaire').first().boundingBox()).width / 297;
    await glisser(cible.locator(forme), 0, (but.y - prise.y) * mmIci);
    const p1 = await phases();
    const changes = Object.keys(p0.dites).filter((id) => p0.dites[id] !== p1.dites[id]);
    voir(`${nom} : phase changée ${mode}`, p1.dites[prise.id] === but.choix, [p0.dites[prise.id], p1.dites[prise.id], but.choix]);
    voir(`${nom} : les autres circuits restent (${mode})`, changes.length === 1 && changes[0] === prise.id, changes);
    await glisser(
      cible
        .locator(forme)
        .or(page.locator(`[data-prise="${prise.id}"] >> ${forme}`))
        .first(),
      0,
      200,
    );
    await page.keyboard.press('Control+z');
    if ((await schema()) !== avant) await page.keyboard.press('Control+z');
    voir(`${nom} : Annuler rend la phase (${mode})`, (await schema()) === avant);
  }
  const seule = page.locator('[data-prise]').first();
  await appuyer(seule.locator('rect').first());
  voir(`${nom} : un clic sur le fil ouvre le choix`, (await page.getByRole('dialog').count()) === 1);
  await page.keyboard.press('Escape');
  const barre = await page.evaluate(() => {
    const b = document.querySelector('.barre-boutons');
    return { page: document.documentElement.scrollWidth - innerWidth, barre: b.scrollWidth - b.clientWidth };
  });
  voir(`${nom} : rien ne déborde`, barre.page <= 0 && barre.barre <= 1, barre);

  const feuille = page.locator('.feuille-multifilaire').nth(1);
  const bande = page.locator('.bande-retouches');
  await feuille.scrollIntoViewIfNeeded();
  const mm = (await feuille.boundingBox()).width / 297;

  // Un appareil glisse sur son fil : seul il bouge, et le dessin suit.
  const appareil = feuille.locator('.calque-appareil').nth(1);
  const cleA = await appareil.getAttribute('data-cle');
  const place = async (l, a) => Number(await l.getAttribute(a));
  const y0 = await place(appareil, 'y');
  await glisser(appareil, 0, 4 * mm);
  let r = await retouches();
  voir(`${nom} : appareil glissé de 4 mm`, r?.appareils?.[cleA] === 4 && Object.keys(r).length === 1, r);
  voir(`${nom} : il est redessiné plus bas`, Math.abs((await place(appareil, 'y')) - y0 - 4) < 0.02, [y0, await place(appareil, 'y')]);
  await glisser(appareil, 0, 300 * mm);
  voir(`${nom} : arrêté au bout de son fil`, (await retouches()).appareils[cleA] < 60, await retouches());
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Control+z');
  voir(`${nom} : Annuler deux fois`, (await retouches()) === null, await retouches());

  // De côté : son départ s'écarte.
  await glisser(appareil, 7 * mm, 0);
  r = await retouches();
  voir(`${nom} : de côté, le départ s'écarte de 7 mm`, JSON.stringify(Object.values(r?.ecarts ?? {})) === '[7]', r);
  await appuyer(await bouton('Resserrer', bande));
  voir(`${nom} : resserré`, (await retouches()) === null, await retouches());

  // Nouvelle feuille à partir d'un départ (le deuxième de la feuille).
  const nb = await page.locator('.feuille-multifilaire').count();
  const depart = feuille.locator('.calque-depart').nth(1);
  await depart.scrollIntoViewIfNeeded();
  const bd = await depart.boundingBox();
  const vide = { x: bd.width - 2 * mm, y: 6 * mm };
  await (doigt ? depart.tap({ position: vide }) : depart.click({ position: vide }));
  await appuyer(await bouton('Nouvelle feuille ici', bande));
  voir(`${nom} : une feuille de plus`, (await page.locator('.feuille-multifilaire').count()) === nb + 1);
  await appuyer(await bouton('Plus de nouvelle feuille ici', bande));
  voir(`${nom} : feuille en moins`, (await page.locator('.feuille-multifilaire').count()) === nb && (await retouches()) === null);

  // Une inscription : déplacée, réécrite, cachée, remise.
  const cleT = await page.evaluate(async () => {
    const { schemaMultifilaire } = await import('/src/multifilaire/feuilles.ts');
    const { zoneUtile } = await import('/src/impression/pages.ts');
    const m = schemaMultifilaire((await import('/src/editeur/etat.ts')).lireEtat().document, zoneUtile('A4'));
    return m.feuilles[1].textes.find((x) => x.cle?.startsWith('d:') && !x.verrou && /\dG\d/.test(x.t)).cle;
  });
  const texteDe = feuille.locator(`.calque-texte[data-cle="${cleT}"]`);
  await glisser(texteDe, 3 * mm, 5 * mm);
  r = await retouches();
  voir(`${nom} : inscription déplacée`, r?.textes?.[cleT]?.dx === 3 && r.textes[cleT].dy === 5, r);
  const champ = bande.locator('input[type=text]');
  await champ.fill('Écrit à la main');
  await champ.press('Enter');
  voir(`${nom} : inscription réécrite`, (await feuille.locator('.imprimer-page').innerHTML()).includes('>Écrit à la main<'));
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.press('Delete');
  voir(`${nom} : cachée avec Suppr`, !(await feuille.locator('.imprimer-page').innerHTML()).includes('>Écrit à la main<'));
  voir(`${nom} : retrouvée en gris`, (await feuille.locator('.calque-texte.cache').count()) === 1);
  await appuyer(await bouton('Comme le programme', bande));
  voir(`${nom} : inscription remise`, (await retouches()) === null, await retouches());

  // Flèches du clavier.
  await appuyer(texteDe);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Shift+ArrowDown');
  r = await retouches();
  await page.keyboard.press('Control+z');
  voir(`${nom} : des appuis rapprochés, une seule étape d'Annuler`, (await retouches()) === null, await retouches());
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Shift+ArrowDown');
  // Retour arrière dans un champ de nombre ou une liste : pour le champ, pas pour le dessin.
  const avalees = await page.evaluate(() =>
    ['number', 'search'].map((type) => {
      const champ = Object.assign(document.createElement('input'), { type });
      document.body.append(champ);
      const passe = champ.dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true, cancelable: true }));
      champ.remove();
      return passe;
    }),
  );
  voir(`${nom} : Retour arrière laissé aux champs`, avalees.every(Boolean), avalees);
  voir(`${nom} : flèches`, r?.textes?.[cleT]?.dx === 0.5 && r.textes[cleT].dy === 5, r);

  // Notes : un texte, un trait.
  await appuyer(await bouton('Texte', page.locator('.barre-boutons')));
  const b = await feuille.boundingBox();
  const position = { x: b.width * 0.8, y: 14 * mm + 60 };
  await (doigt ? feuille.tap({ position }) : feuille.click({ position }));
  await champ.fill('Vu avec le client');
  await champ.press('Enter');
  voir(`${nom} : note écrite`, (await feuille.locator('.imprimer-page').innerHTML()).includes('>Vu avec le client<'));
  await page.evaluate(() => document.activeElement?.blur());
  await appuyer(await bouton('Trait', page.locator('.barre-boutons')));
  await glisser(feuille.locator('.calque-ajout').first(), 30 * mm, 0.5 * mm);
  r = await retouches();
  const trait = r?.ajouts?.find((a) => a.genre === 'trait');
  voir(`${nom} : trait droit posé`, r?.ajouts?.length === 2 && trait?.dx === 30 && trait.dy === 0, r?.ajouts);
  if (image && langue === 'fr') await page.screenshot({ path: image });
  await page.keyboard.press('Delete');
  voir(`${nom} : trait effacé avec Suppr`, (await retouches()).ajouts.length === 1);

  // Suppr sans rien de choisi ne touche jamais l'unifilaire.
  await page.keyboard.press('Escape');
  await page.keyboard.press('Delete');
  await page.keyboard.press('Control+ArrowRight');
  voir(`${nom} : unifilaire intact`, (await schema()) === avant);

  await appuyer(await bouton('Revenir au dessin automatique', bande));
  voir(`${nom} : tout enlevé, après une question`, (await retouches()) === null && questions.length === 1, questions);
  await page.keyboard.press('Control+z');
  voir(`${nom} : Annuler rend les retouches`, (await retouches())?.ajouts?.length === 1);

  // Hors du mode : le choix des phases marche comme avant.
  await appuyer(await bouton('Modifier à la main'));
  voir(`${nom} : calque parti`, (await page.locator('.calque-retouches').count()) === 0);
  const zone = page.locator('.vue-multifilaire [data-phases]').first();
  await zone.scrollIntoViewIfNeeded();
  await appuyer(zone);
  voir(`${nom} : choix des phases`, (await page.getByRole('dialog').count()) === 1);
  await page.keyboard.press('Escape');

  // Coffret sur deux phases et le neutre (3x6 sans terre) : un circuit mis sur L1+L2 se remet, par la liste en
  // cliquant l'appareil, un fil ou le texte, et en glissant une phase sur le neutre.
  await page.evaluate(async () => {
    const etat = await import('/src/editeur/etat.ts');
    const { creerNoeud, nouveauDocument } = await import('/src/modele/document.ts');
    const n = (type, p, enfants = []) => ({ ...creerNoeud(type, p), enfants });
    const c = () => n('disjoncteur', { poles: 2 }, [n('cable', { nbConducteurs: 3, terre: true }, [n('prise', {})])]);
    const circuits = [c(), c(), c()];
    const d = nouveauDocument();
    d.infos.reseau.tension = '3 × 400 V + N ~ 50 Hz';
    d.schema.enfants = [n('cable', { nbConducteurs: 3, terre: false }, [n('tableau', {}, [n('differentiel', { poles: 4 }, circuits)])])];
    window.__b = circuits[1].id;
    etat.ouvrirDocument(d, null);
    etat.changerOnglet('schema');
  });
  if (!(await page.locator('.vue-multifilaire').count())) await appuyer(await bouton('Multifilaire'));
  const milieu = await page.evaluate(() => window.__b);
  const choisie = () =>
    page.evaluate(async (id) => {
      const { trouver } = await import('/src/modele/arbre.ts');
      return trouver((await import('/src/editeur/etat.ts')).lireEtat().document.schema, id).noeud.proprietes.phaseChoisie ?? null;
    }, milieu);
  const prendre = async (texte) => {
    await page.getByRole('dialog').getByRole('button', { name: texte, exact: true }).click();
    return (await choisie()) === texte;
  };
  for (const [ou, cible, vers] of [
    ["l'appareil", `[data-prise="${milieu}"][data-fil="liste"] rect`, 'L2+N'],
    ['le premier fil', `[data-prise="${milieu}"][data-fil="L1"] rect`, 'L1+N'],
    ['le texte', `.vue-multifilaire [data-phases="${milieu}"]`, 'L2+N'],
  ]) {
    await page.locator(`.vue-multifilaire [data-phases="${milieu}"]`).first().scrollIntoViewIfNeeded();
    await appuyer(page.locator(`.vue-multifilaire [data-phases="${milieu}"]`).first());
    const mis = await prendre('L1+L2');
    await appuyer(page.locator(cible).first());
    voir(`${nom} : de L1+L2 à ${vers} en touchant ${ou}`, mis && (await prendre(vers)), await choisie());
  }
  await appuyer(page.locator(`.vue-multifilaire [data-phases="${milieu}"]`).first());
  await prendre('L1+L2');
  const fil = page.locator(`[data-prise="${milieu}"][data-fil="L2"] rect`).first();
  const ecart = await page.evaluate(async (id) => {
    const { schemaMultifilaire } = await import('/src/multifilaire/feuilles.ts');
    const { zoneUtile } = await import('/src/impression/pages.ts');
    const m = schemaMultifilaire((await import('/src/editeur/etat.ts')).lireEtat().document, zoneUtile('A4'));
    const p = m.feuilles.flatMap((f) => f.prises).find((x) => x.id === id && x.fil === 'L2');
    return p.barres.find((x) => x.fil === 'N').y - p.y;
  }, milieu);
  await glisser(fil, 0, (ecart * (await page.locator('.feuille-multifilaire').first().boundingBox()).width) / 297);
  voir(`${nom} : de L1+L2 à L1+N en glissant L2 sur le neutre`, (await choisie()) === 'L1+N', await choisie());
  voir(`${nom} : aucune erreur de page`, erreurs.length === 0, erreurs);
  await contexte.close();
};

try {
  const faits = await Promise.allSettled([essayer('fr', 1366, 768, false), essayer('nl', 1280, 800, true), essayer('de', 900, 1200, true)]);
  for (const f of faits) if (f.status === 'rejected') voir('essai arrêté', false, String(f.reason).slice(0, 600));
} finally {
  await nav.close();
  await serveur.close();
}
console.log(rates ? `${rates} RATÉ(S)` : 'Tout est bon');
process.exit(rates ? 1 : 0);
