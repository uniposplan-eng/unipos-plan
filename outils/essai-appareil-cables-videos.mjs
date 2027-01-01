// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Nouveautés du 26/12/2026 au vrai doigt, sur l'appareil Android branché : onglets qui défilent dans leur zone,
// « Annuler » et « Rétablir » toujours visibles (couché et debout, trois langues) ; réglages du métré « ordre des
// points » et « passage des câbles », qui changent les mètres et s'annulent ; recherche du collier de serrage sous
// ses deux noms ; liste de vidéos ouverte dans le navigateur, puis retour au dossier intact ; multifilaire caché sur
// l'appareil. À la fin, réglages, rotation et sauvegardes remis comme avant.
//   node outils/essai-appareil-cables-videos.mjs     (NAVIGATEUR=1280x800 : tablette simulée, sans la partie vidéos)
import { PAQUET, effacerSauvegardesEssai, lireStockage, listerSauvegardes, relierAppareil, remettreStockage } from './appareil.mjs';

const simule = !!process.env.NAVIGATEUR;
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
let echecs = 0;
const controle = (ok, texte) => {
  if (!ok) echecs++;
  console.log(`  ${ok ? 'OK    ' : 'ÉCHEC '} ${texte}`);
};

let { nav, page, adb } = await relierAppareil({ langue: null, relancer: true });
const sh = (c) => adb('shell', c);
if (await page.locator('.fenetre-reprise').count())
  throw new Error('Une reprise de travail attend une réponse sur l’appareil : pas touché.');
const stockage = await lireStockage(page);
const sauvegardes = simule ? [] : await listerSauvegardes(page);
const rotation = ['accelerometer_rotation', 'user_rotation'].map((r) => [r, sh(`settings get system ${r}`).trim()]);
await page.evaluate(() => localStorage.setItem('unipos-plan.rappel-materiel-jamais', 'oui'));
const erreurs = [];
page.on('pageerror', (e) => erreurs.push(e.message.split('\n')[0]));
const cdp = await page.context().newCDPSession(page);
const toucher = async (cible) => {
  await cible.scrollIntoViewIfNeeded({ timeout: 3000 }).catch(() => {});
  const b = await cible.boundingBox({ timeout: 5000 });
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x: b.x + Math.min(b.width / 2, 120), y: b.y + b.height / 2, id: 1 }],
  });
  await dormir(60);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await dormir(400);
};
const onglet = (n) => page.locator('.onglets-liste button:not([title$="+ 9"])').nth(n);
const bouton = (nom) => page.getByRole('button', { name: nom, exact: true }).first();

/** Chaque onglet peut être amené en entier dans sa zone ; Annuler et Rétablir entiers et au-dessus de tout. */
const barre = () =>
  page.evaluate(async () => {
    const zone = document.querySelector('.onglets-liste');
    const z = zone.getBoundingClientRect();
    const defauts = [];
    for (const b of zone.querySelectorAll('button')) {
      b.scrollIntoView({ inline: 'nearest', block: 'nearest' });
      await new Promise((r) => requestAnimationFrame(r));
      const r = b.getBoundingClientRect();
      if (r.left < z.left - 2 || r.right > z.right + 2) defauts.push(`${b.textContent.trim()} coupé`);
    }
    zone.scrollLeft = 0;
    const fin = [...document.querySelectorAll('.onglets-annuler button')];
    if (fin.length !== 2) defauts.push(`${fin.length} bouton(s) Annuler et Rétablir`);
    for (const b of fin) {
      const r = b.getBoundingClientRect();
      const dessus = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      if (r.left < z.right - 2 || r.right > innerWidth + 1 || !b.contains(dessus)) defauts.push('Annuler ou Rétablir caché');
      if (Math.min(r.width, r.height) < 24)
        defauts.push(`bouton trop petit pour un doigt : ${Math.round(r.width)} × ${Math.round(r.height)}`);
    }
    return { ecran: `${innerWidth} × ${innerHeight}`, defauts, deborde: document.documentElement.scrollWidth > innerWidth + 1 };
  });

/** Mètres de câble additionnés à l'écran (lignes de la famille des câbles du Matériel). */
async function metres() {
  await toucher(onglet(onglets.materiel));
  await dormir(900);
  return page.evaluate(() => {
    const lignes = [...document.querySelectorAll('.metre-table tr')]
      .map((tr) => {
        const lire = (c) => {
          const td = tr.querySelector(c);
          return (td?.querySelector('input, select')?.value ?? td?.textContent ?? '').trim();
        };
        return {
          nom: tr.querySelector('.metre-designation')?.value ?? tr.cells[0]?.textContent ?? '',
          q: lire('.metre-quantite'),
          u: lire('.metre-unite'),
        };
      })
      .filter((x) => x.u === 'm' && /\b(XVB|XGB|VOB|XFVB|SVV|UTP|EXVB|YCYM)|câble/i.test(x.nom));
    return {
      total: Math.round(lignes.reduce((s, x) => s + (Number(x.q.replace(/\s/g, '').replace(',', '.')) || 0), 0) * 10) / 10,
      lignes,
      brut: document.querySelector('.metre-table')?.outerHTML.slice(0, 900),
    };
  });
}
async function cocher(texte) {
  await toucher(onglet(onglets.personnalisation));
  const titre = page.getByText('Chemin des câbles', { exact: true }).first();
  const c = page.getByLabel(texte, { exact: true });
  if (!(await c.isVisible())) await toucher(titre);
  await toucher(page.locator('label.option-case').filter({ hasText: texte }).first());
  controle(await c.isChecked(), `« ${texte} » coché au doigt`);
}
const onglets = {};

try {
  for (const debout of simule ? [false] : [false, true]) {
    if (!simule) {
      sh('settings put system accelerometer_rotation 0');
      const avant = await page.evaluate(() => innerWidth > innerHeight);
      if (avant === debout) {
        const r = Number(sh('settings get system user_rotation').trim()) || 0;
        sh(`settings put system user_rotation ${(r + 1) % 4}`);
        await dormir(2500);
      }
    }
    for (const l of ['fr', 'nl', 'de']) {
      await page.evaluate((x) => localStorage.setItem('unipos-plan.langue', x), l);
      await page.reload();
      await page.waitForSelector('.onglets-liste', { timeout: 30000 });
      await dormir(600);
      const v = await barre();
      controle(
        !v.defauts.length && !v.deborde,
        `${v.ecran} ${l} : tous les onglets atteignables, Annuler et Rétablir visibles ${v.defauts.join(' ; ')}`,
      );
    }
  }
  if (!simule) for (const [r, v] of rotation) sh(`settings put system ${r} ${v}`);
  await page.evaluate(() => localStorage.setItem('unipos-plan.langue', 'fr'));
  await page.reload();
  await page.waitForSelector('.onglets-liste', { timeout: 30000 });
  await dormir(1500);

  const noms = (await page.locator('.onglets-liste button:not([title$="+ 9"])').allTextContents()).map((x) => x.trim());
  onglets.personnalisation = noms.findIndex((x) => /Personnalisation/.test(x));
  onglets.materiel = noms.findIndex((x) => /Matériel/.test(x));
  onglets.extra = noms.findIndex((x) => /Extra/.test(x));
  if (!simule) {
    controle(!noms.some((x) => /multifilaire/i.test(x)), `onglets : ${noms.join(', ')}`);
    await toucher(onglet(onglets.extra));
    controle((await bouton('Vidéos').count()) === 1, 'bouton « Vidéos » montré (à tout le monde depuis le 27/12/2026)');
  }

  // Un exemple ouvert comme nouveau dossier.
  await toucher(onglet(onglets.extra));
  if (!(await page.locator('button[title^="Guide : "]').count()) && (await bouton('Aide').count())) await toucher(bouton('Aide'));
  if (await page.locator('.onglet-extra.guide').count()) await toucher(bouton('Retour à l’aide'));
  const guides = page.locator('button[title^="Guide : "]');
  const n = await guides.count();
  let ouvert = false;
  for (let i = 0; i < n && !ouvert; i++) {
    await toucher(guides.nth(i));
    if (await bouton('Ouvrir cet exemple').count()) {
      await toucher(bouton('Ouvrir cet exemple'));
      await dormir(1500);
      ouvert = true;
    } else await toucher(bouton('Retour à l’aide'));
  }
  controle(ouvert, 'un exemple ouvert depuis l’aide');

  const depart = await metres();
  controle(depart.total > 20, `câbles comptés : ${depart.total} m, ${depart.lignes.length} sortes`);
  if (!(depart.total > 20)) console.log(JSON.stringify(depart).slice(0, 2500));
  await cocher('Au plus proche d’abord, quel que soit le numéro');
  const proche = await metres();
  controle(proche.total < depart.total, `au plus proche : moins de câble (${depart.total} → ${proche.total} m)`);
  await cocher('Par le sol');
  const sol = await metres();
  controle(sol.total !== proche.total, `par le sol : autre compte (${proche.total} → ${sol.total} m)`);
  await toucher(page.locator('.onglets-annuler button').first());
  await toucher(page.locator('.onglets-annuler button').first());
  const annule = await metres();
  controle(annule.total === depart.total, `« Annuler » deux fois au doigt : comme au départ (${annule.total} m)`);
  await toucher(page.locator('.onglets-annuler button').nth(1));
  const refait = await metres();
  controle(refait.total === proche.total, `« Rétablir » : ${refait.total} m`);

  await toucher(bouton('Petit matériel'));
  await dormir(600);
  const recherche = page.getByPlaceholder('Chercher (goulotte, collier de serrage, cheville…)').first();
  for (const mot of ['colson', 'collier de serrage']) {
    await recherche.fill(mot);
    await dormir(500);
    const vus = await page.locator('.metre-article').allInnerTexts();
    controle(vus.length > 0 && vus.some((x) => /collier de serrage/i.test(x)), `« ${mot} » : ${vus.length} article(s) trouvé(s)`);
  }
  await recherche.fill('');

  if (!simule) {
    const titre = await page.title();
    const refus = await page.evaluate(() =>
      window.__TAURI_INTERNALS__.invoke('videos_ouvrir', { adresse: 'https://www.exemple.be/' }).then(
        () => 'acceptée',
        (e) => String(e),
      ),
    );
    controle(/refus/.test(refus), `une autre adresse que YouTube : ${refus}`);
    for (const liste of ['PLLzpfwAM869Q', 'PLMwxCWV04z3M', 'PLBJsdASdB4Go']) {
      // La liste française par le vrai bouton, au doigt ; les deux autres par la commande du programme.
      const auDoigt = liste === 'PLLzpfwAM869Q';
      if (auDoigt) {
        await toucher(onglet(onglets.extra));
        await toucher(bouton('Vidéos'));
      }
      const r = auDoigt
        ? 'ouverte'
        : await page.evaluate(
            (x) =>
              window.__TAURI_INTERNALS__.invoke('videos_ouvrir', { adresse: `https://www.youtube.com/playlist?list=${x}` }).then(
                () => 'ouverte',
                (e) => `refusée : ${e}`,
              ),
            liste,
          );
      await dormir(3500);
      const devant =
        /mResumedActivity.*|topResumedActivity.*/.exec(sh('dumpsys activity activities | grep -E "ResumedActivity" || true'))?.[0] ?? '';
      controle(
        r === 'ouverte' && !!devant && !devant.includes(PAQUET),
        `liste ${liste} ${r}${auDoigt ? ' par le bouton' : ''}, à l’écran : ${/u0 (\S+)/.exec(devant)?.[1] ?? devant}`,
      );
      sh(`am start -n ${PAQUET}/.MainActivity > /dev/null`);
      await dormir(2000);
    }
    controle((await page.title()) === titre, 'retour au programme : même dossier ouvert');
    await toucher(onglet(onglets.materiel));
    await dormir(800);
    controle((await metres()).total === proche.total, 'retour au programme : même travail');
    await toucher(page.locator('.onglets-annuler button').first());
    controle((await metres()).total === depart.total, 'retour au programme : « Annuler » marche encore');
  }
  controle(!erreurs.length, `erreurs de la page : ${erreurs.length} ${erreurs[0] ?? ''}`);
} catch (e) {
  controle(false, `arrêté : ${e.message.split('\n')[0]}`);
} finally {
  if (!simule) {
    for (const [r, v] of rotation) sh(`settings put system ${r} ${v}`);
    await remettreStockage(page, stockage, { recharger: false }).catch(() => {});
    await page
      .evaluate(() => Object.keys(localStorage).forEach((k) => k.startsWith('unipos-plan.reprise') && localStorage.removeItem(k)))
      .catch(() => {});
    sh(`am force-stop ${PAQUET}`);
    await nav.close().catch(() => {});
    ({ nav, page, adb } = await relierAppareil({ langue: null, relancer: true }));
    const effacees = await effacerSauvegardesEssai(page, sauvegardes);
    console.log(
      `Remis comme avant (${effacees} sauvegarde d’essai effacée), reprise proposée : ${await page.locator('.fenetre-reprise').count()}`,
    );
  }
  await nav.close();
}
console.log(echecs ? `${echecs} échec(s).` : 'Tout est bon.');
process.exit(echecs ? 1 : 0);
