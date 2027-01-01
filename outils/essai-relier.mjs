// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// « Relier » sur le plan, à l'écran, dans les trois langues, à la souris et au doigt (22/12/2026) : toucher un
// interrupteur puis sa lampe leur donne la même couleur et le même numéro ; une lampe attribuée à un circuit
// emmène son interrupteur ; « Relier ensemble » et « Délier » du panneau ; bouton « Recoller » de la barre.
//   node outils/essai-relier.mjs [image.png]
import { createServer } from 'vite';
import { racine } from './commun.mjs';

const image = process.argv[2];
const serveur = await createServer({ root: racine, logLevel: 'error', server: { port: 1483, strictPort: false } });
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
  await page.addInitScript((l) => localStorage.setItem('unipos-plan.langue', l), langue);
  await page.goto(serveur.resolvedUrls.local[0], { waitUntil: 'networkidle' });
  const nom = `${langue} ${largeur}x${hauteur}${doigt ? ' doigt' : ''}`;
  const T = (fr) => page.evaluate(async (fr) => (await import('/src/langues/index.ts')).t(fr), fr);
  const bouton = async (fr, dans = page) => dans.getByRole('button', { name: await T(fr), exact: true });
  const appuyer = (cible) => (doigt ? cible.tap() : cible.click());

  // Une pièce, trois interrupteurs (dont deux va-et-vient) et quatre lampes, rien dans le schéma.
  const ids = await page.evaluate(async () => {
    const etat = await import('/src/editeur/etat.ts');
    const { creerNoeud, nouveauDocument } = await import('/src/modele/document.ts');
    const d = nouveauDocument({ differentiels30: 1 });
    const murs = [
      [0, 0, 8000, 0],
      [8000, 0, 8000, 5000],
      [8000, 5000, 0, 5000],
      [0, 5000, 0, 0],
    ].map(([x1, y1, x2, y2], i) => ({
      id: `m${i}`,
      type: 'mur',
      p1: { x: x1, y: y1 },
      p2: { x: x2, y: y2 },
      epaisseur: 100,
      fleche: 0,
    }));
    const poses = {
      i1: ['interrupteur', {}, 1000, 130, 90],
      v1: ['interrupteur', { type: 'va-et-vient' }, 3500, 130, 90],
      v2: ['interrupteur', { type: 'va-et-vient' }, 6500, 130, 90],
      l1: ['point-lumineux', {}, 1500, 2500, 0],
      l2: ['point-lumineux', {}, 3500, 2500, 0],
      l3: ['point-lumineux', {}, 5500, 2500, 0],
      l4: ['point-lumineux', {}, 6800, 3600, 0],
    };
    const libres = Object.entries(poses).map(([id, [type, p]]) => ({ ...creerNoeud(type, { ...p, aRaccorder: true }), id }));
    const symboles = Object.entries(poses).map(([id, [, , x, y, rotation]]) => ({
      id: `s-${id}`,
      noeudId: id,
      position: { x, y },
      rotation,
      texte: 'auto',
      miroirH: false,
      miroirV: false,
      couleur: '',
      verrouille: false,
    }));
    etat.ouvrirDocument({ ...d, plan: { pages: [{ ...d.plan.pages[0], elements: murs, symboles }], libres } }, null);
    etat.changerOnglet('plan');
    await new Promise((r) => setTimeout(r, 700));
    return Object.keys(poses);
  });
  /** Milieu à l'écran du dessin d'un symbole. */
  const ou = (id) =>
    page.evaluate(
      ([id, ids]) => {
        const g = [...document.querySelectorAll('[data-testid="canevas-plan"] svg g[color]')][ids.indexOf(id)];
        const r = g.getBoundingClientRect();
        return { x: r.x + r.width / 2, y: r.y + r.height / 2, couleur: g.getAttribute('color') };
      },
      [id, ids],
    );
  const toucher = async (id) => {
    // Le plan a fini de bouger (panneau ou bande qui s'ouvre).
    let p = await ou(id);
    for (let i = 0; i < 20; i++) {
      await page.waitForTimeout(60);
      const q = await ou(id);
      const calme = Math.abs(q.x - p.x) < 0.5 && Math.abs(q.y - p.y) < 0.5;
      p = q;
      if (calme) break;
    }
    if (doigt) await page.touchscreen.tap(p.x, p.y);
    else await page.mouse.click(p.x, p.y);
    await page.waitForTimeout(200);
  };
  const commandes = () =>
    page.evaluate(async () => {
      const { lireEtat } = await import('/src/editeur/etat.ts');
      const { numerosCommandes } = await import('/src/plan/relier-commande.ts');
      return Object.fromEntries(numerosCommandes(lireEtat().document.plan.libres));
    });
  const egal = (a, b) => JSON.stringify(Object.entries(a).sort()) === JSON.stringify(Object.entries(b).sort());

  const relier = await bouton('Relier');
  const recoller = await bouton('Recoller aux murs');
  const cadre = async (b) => {
    const r = await b.boundingBox();
    return !!r && r.x >= 0 && r.x + r.width <= largeur + 1 && r.y >= 0;
  };
  voir(`${nom} : « Relier » et « Recoller » visibles dans la barre`, (await cadre(relier)) && (await cadre(recoller)));
  await appuyer(relier);
  const bande = page.locator('.bande-liaison');
  voir(`${nom} : la bande guide`, await bande.isVisible());
  for (const id of ['i1', 'l1', 'v1', 'v2', 'l2', 'l3']) await toucher(id);
  voir(`${nom} : deux commandes`, egal(await commandes(), { i1: 1, l1: 1, v1: 2, v2: 2, l2: 2, l3: 2 }), await commandes());
  const [i1, l1, v2, l3, l4] = [await ou('i1'), await ou('l1'), await ou('v2'), await ou('l3'), await ou('l4')];
  voir(
    `${nom} : même couleur ensemble, noir sinon`,
    i1.couleur === l1.couleur && v2.couleur === l3.couleur && i1.couleur !== l3.couleur && l4.couleur === '#111111',
  );
  const textes = await page.locator('[data-testid="canevas-plan"] svg text').allTextContents();
  voir(
    `${nom} : repères ?1, ?2 et ?`,
    ['?1', '?2', '?'].every((x) => textes.includes(x)),
    textes,
  );
  const r = await bande.boundingBox();
  voir(`${nom} : la bande tient dans l’écran`, r.x >= 0 && r.x + r.width <= largeur + 1);
  if (image && langue === 'fr' && !doigt) await page.screenshot({ path: image });
  await toucher('l3');
  voir(`${nom} : touchée encore, elle quitte la commande`, (await commandes()).l3 === undefined);
  await appuyer(await bouton('Terminé', bande));
  voir(`${nom} : « Terminé » ferme la bande`, (await bande.count()) === 0);

  // Panneau : relier deux lampes à l'interrupteur choisi, puis délier.
  await toucher('l4');
  // Petit écran : le panneau s'ouvre sous le doigt, sans que ce toucher y appuie sur un bouton.
  voir(`${nom} : le panneau ouvert sous le doigt ne reçoit pas ce toucher`, (await bande.count()) === 0);
  const ouvrirPanneau = await bouton('Ouvrir les propriétés');
  if (await ouvrirPanneau.isVisible()) await appuyer(ouvrirPanneau);
  await appuyer(await bouton('Relier à…'));
  await toucher('l3');
  voir(`${nom} : « Relier à… » du panneau`, (await commandes()).l3 === 3 && (await commandes()).l4 === 3, await commandes());
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  await toucher('l3'); // l4 est sous le panneau sur le petit écran
  await appuyer(await bouton('Délier'));
  voir(`${nom} : « Délier »`, (await commandes()).l4 === undefined);

  // Une seule lampe attribuée à un nouveau circuit : son interrupteur la suit.
  await page.evaluate(async () => (await import('/src/plan/etat-plan.ts')).selectionnerPlan(['s-l1']));
  await page.evaluate(async () => (await import('/src/plan/etat-plan.ts')).attribuerSelection(null));
  await page.waitForTimeout(200);
  const apres = await page.locator('[data-testid="canevas-plan"] svg text').allTextContents();
  voir(
    `${nom} : attribués ensemble (A1 deux fois), la commande 2 garde son numéro`,
    apres.filter((x) => x === 'A1').length === 2 && apres.includes('?2'),
    apres,
  );

  await appuyer(recoller);
  await page.waitForTimeout(300);
  const colles = await page.evaluate(async () => {
    const { lireEtat } = await import('/src/editeur/etat.ts');
    return (await import('/src/plan/recoller.ts')).nombreARecoller(lireEtat().document);
  });
  voir(`${nom} : « Recoller » fait toucher les murs`, colles === 0);
  await appuyer(recoller);
  const rien = await T('Rien à recoller : les symboles posés contre un mur le touchent déjà.');
  voir(`${nom} : plus rien à recoller, il le dit`, await page.getByText(rien).first().isVisible());
  voir(`${nom} : aucune erreur`, erreurs.length === 0, erreurs);
  await contexte.close();
};
const essais = [
  ['fr', 1366, 768, false],
  ['nl', 1280, 800, true],
  ['de', 900, 720, true],
];
await Promise.all(
  essais.map((e) => essayer(...e).catch((x) => voir(`${e.join(' ')} : ${x.message.split('\n').slice(0, 14).join(' / ')}`, false))),
);
console.log(rates ? `${rates} raté(s)` : 'Tout est bon');
await nav.close();
await serveur.close();
process.exit(rates ? 1 : 0);
