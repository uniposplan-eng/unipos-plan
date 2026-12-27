// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Terre et liaisons équipotentielles à la souris dans la vraie page (essai du 18/12/2026) : onglet
// « Tableau, compteur et terre » du plan, piquets en plus, couteau de terre hors du coffret, chaque
// liaison posée ; le métré suit (colliers, piquets, fil de 6 mm², conducteur de 16 mm²), les longueurs
// concordent avec un calcul fait ici à part, annuler et enregistrer ne perdent rien, la légende les nomme.
//   node outils/essai-terre.mjs [--langue nl|de]
import { createServer } from 'vite';
import { lireArguments, racine } from './commun.mjs';

const { options } = lireArguments();
const serveur = await createServer({ root: racine, logLevel: 'error', server: { port: 1467, strictPort: false } });
await serveur.listen();
const nav = await (await import('./navigateur-essai.mjs')).lancerNavigateur();
const page = await nav.newPage({ viewport: { width: 1366, height: 800 } });
page.setDefaultTimeout(15000);
const erreurs = [];
page.on('pageerror', (e) => erreurs.push(e.message.split('\n')[0]));
await page.addInitScript((l) => {
  localStorage.setItem('unipos-plan.langue', l);
  localStorage.setItem('unipos-plan.rappel-materiel-jamais', 'oui');
}, options.langue ?? 'fr');
await page.goto(serveur.resolvedUrls.local[0], { waitUntil: 'networkidle' });
const T = (fr) => page.evaluate(async (fr) => (await import('/src/langues/index.ts')).t(fr), fr);
let n = 0;
const rates = [];
const verifier = (nom, ok, detail = '') => {
  n++;
  if (!ok) rates.push(nom);
  console.log(`${ok ? 'bon   ' : 'RATÉ  '} ${nom}${detail ? ` (${String(detail).slice(0, 300)})` : ''}`);
};
const lire = () =>
  page.evaluate(async () => {
    const { lireEtat } = await import('/src/editeur/etat.ts');
    const { metreDuDossier } = await import('/src/materiel/dossier.ts');
    const { longueursDuPlan } = await import('/src/materiel/longueurs.ts');
    const { versTexte, lireTexte } = await import('/src/modele/fichier.ts');
    const d = lireEtat().document;
    const texte = versTexte(d);
    const L = longueursDuPlan(d);
    const lignes = Object.fromEntries(metreDuDossier(d).lignes.map((l) => [l.cle, l.quantite]));
    const p = d.plan.pages[0];
    return {
      lignes,
      libres: d.plan.libres.map((x) => ({
        id: x.id,
        type: x.type,
        element: x.proprietes.element ?? '',
        m: L.get(x.id) ?? null,
        position: p.symboles.find((s) => s.noeudId === x.id)?.position ?? null,
      })),
      relu: versTexte(lireTexte(texte).document) === texte,
      texte,
    };
  });

try {
  await page.evaluate(async () => {
    const { lireTexte } = await import('/src/modele/fichier.ts');
    const etat = await import('/src/editeur/etat.ts');
    etat.ouvrirDocument(lireTexte(await (await fetch('/src/guides/exemples/maison-dupont-2.unipos')).text()).document, null);
    etat.changerOnglet('plan');
  });
  await page.waitForTimeout(800);
  const depart = await lire();
  const onglet = page.locator(`.palette-rail button[aria-label*="${await T('Tableau, compteur et terre')}"]`).first();
  // La touche Échap referme aussi le panneau : rouvert avant chaque pose.
  const ouvrirPanneau = async () => {
    if ((await onglet.getAttribute('aria-pressed')) !== 'true') await onglet.click();
  };
  const bouton = async (nom) => page.locator('.palette-plan .palette-panneau button', { hasText: await T(nom) }).first();
  const cliquerPlan = async (x, y) => {
    const p = await page.evaluate(
      ([x, y]) => {
        const svg = document.querySelector('[data-testid="canevas-plan"] svg');
        const m = /translate\(([-\d.e]+)[ ,]([-\d.e]+)\) scale\(([-\d.e]+)\)/.exec(
          svg.querySelector(':scope > g').getAttribute('transform'),
        );
        const r = svg.getBoundingClientRect();
        return { x: r.left + Number(m[1]) + x * Number(m[3]), y: r.top + Number(m[2]) + y * Number(m[3]) };
      },
      [x, y],
    );
    await page.mouse.click(p.x, p.y);
    await page.waitForTimeout(250);
  };
  const ecart = (a, b, cle) => (b.lignes[cle] ?? 0) - (a.lignes[cle] ?? 0);

  const POSES = [
    ['Liaison équipotentielle : eau', 'liaison-equipotentielle', 1200, 6800],
    ['Liaison équipotentielle : gaz', 'liaison-equipotentielle', 8000, 2000],
    ['Liaison équipotentielle : chauffage', 'liaison-equipotentielle', 6000, 2500],
    ['Liaison équipotentielle : autre (structure, escalier…)', 'liaison-equipotentielle', 8200, 6500],
    ['Piquet de terre en plus', 'terre', 1500, 2000],
    ['Couteau de terre hors du coffret', 'couteau-terre', 7000, 5200],
  ];
  let avant = depart;
  for (const [nom, type, x, y] of POSES) {
    await ouvrirPanneau();
    const b = await bouton(nom);
    verifier(`bouton « ${nom} »`, (await b.count()) === 1);
    await b.click();
    await cliquerPlan(x, y);
    await page.keyboard.press('Escape');
    const apres = await lire();
    const neuf = apres.libres.filter((l) => !avant.libres.some((a) => a.id === l.id));
    verifier(
      `${nom} : un symbole posé, et un seul`,
      neuf.length === 1 && neuf[0].type === type && !!neuf[0].position,
      JSON.stringify(neuf),
    );
    if (type === 'liaison-equipotentielle') {
      verifier('  un collier de terre de plus', ecart(avant, apres, 'colliers-equipotentiels') === 1);
      verifier(
        '  du fil de 6 mm² en plus',
        ecart(avant, apres, 'equipotentielles') > 0,
        `${avant.lignes.equipotentielles} puis ${apres.lignes.equipotentielles} m`,
      );
      verifier('  conducteur de 16 mm² inchangé', ecart(avant, apres, 'conducteur-terre') === 0);
    } else if (type === 'terre') {
      verifier('  un piquet en plus compté à part', ecart(avant, apres, 'piquets-terre') === 1 && ecart(avant, apres, 'prise-terre') === 0);
      verifier(
        '  conducteur de 16 mm² plus long',
        ecart(avant, apres, 'conducteur-terre') > 0,
        `${avant.lignes['conducteur-terre']} puis ${apres.lignes['conducteur-terre']} m`,
      );
    } else {
      verifier('  sectionneur toujours compté une seule fois', apres.lignes.barrette === 1);
      // Tous les fils partent maintenant du couteau : au plus court par les portes, tout droit dehors
      // (22/12/2026), à l'échelle du dossier, qu'on retrouve ici à partir des liaisons elles-mêmes (droite parfaite).
      const couteau = neuf[0].position;
      const liaisons = apres.libres.filter((l) => l.type === 'liaison-equipotentielle' && l.position);
      const chemins = await page.evaluate(
        async ({ couteau, positions }) => {
          const { cheminsDeLaPage } = await import('/src/plan/chemin.ts');
          const doc = (await import('/src/editeur/etat.ts')).lireEtat().document;
          const c = cheminsDeLaPage(
            doc.plan.pages.find((p) => p.symboles.some((s) => s.position.x === couteau.x && s.position.y === couteau.y)),
          );
          return positions.map((q) =>
            c.dehors(q) || c.dehors(couteau)
              ? Math.hypot(q.x - couteau.x, q.y - couteau.y)
              : (c.chemin(couteau, q, 'court')?.longueur ?? null),
          );
        },
        { couteau, positions: liaisons.map((l) => l.position) },
      );
      const points = liaisons.map((l, i) => [chemins[i], l.m]).sort((a, b) => a[0] - b[0]);
      const [p0, p1] = [points[0], points.at(-1)];
      const pente = (p1[1] - p0[1]) / (p1[0] - p0[0]);
      const loin = points.filter(([d, m]) => Math.abs(m - (p0[1] + pente * (d - p0[0]))) > 0.11);
      verifier(
        '  chaque fil mesuré depuis le couteau',
        pente > 0 && points.every(([d, m]) => d !== null && m > 0) && !loin.length,
        JSON.stringify(points),
      );
    }
    verifier('  dossier relu à l’identique', apres.relu);
    avant = apres;
  }
  // Dessins et textes sur le plan, légende.
  const textePlan = await page
    .locator('[data-testid="canevas-plan"] svg')
    .first()
    .evaluate((s) => s.textContent);
  verifier('aucun texte abîmé sur le plan', !/NaN|undefined/.test(textePlan));
  await page.evaluate(async () => (await import('/src/editeur/etat.ts')).changerOnglet('materiel'));
  await page.waitForTimeout(500);
  const bloc = await page.locator('.onglet-materiel').innerText();
  verifier('onglet Matériel sans nombre faux', !/NaN|undefined/.test(bloc));
  const designations = await page.locator('.metre-table input.metre-designation').evaluateAll((l) => l.map((i) => i.value));
  for (const nom of ['Collier de terre (liaison équipotentielle)', 'Piquet de terre (en plus de la prise de terre)'])
    verifier(`ligne « ${nom} » affichée`, designations.includes(await T(nom)));
  // Tout annuler : exactement le dossier de départ.
  await page.evaluate(async () => (await import('/src/editeur/etat.ts')).changerOnglet('plan'));
  for (let i = 0; i < 40 && (await lire()).texte !== depart.texte; i++) {
    await page.keyboard.press('Control+z');
    await page.waitForTimeout(60);
  }
  verifier('Ctrl + Z jusqu’au début : dossier de départ retrouvé', (await lire()).texte === depart.texte);
} catch (e) {
  verifier('essai jusqu’au bout', false, String(e.message).split('\n').slice(0, 2).join(' '));
}
verifier('aucune erreur de la page', !erreurs.length, erreurs.join(' | '));
console.log(`\n${n - rates.length} bons sur ${n}${rates.length ? ` : RATÉ ${rates.join(' ; ')}` : ' : tout est bon'}`);
await nav.close();
await serveur.close();
process.exit(rates.length ? 1 : 0);
