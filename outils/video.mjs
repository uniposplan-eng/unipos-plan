// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Vidéo de présentation, refaite le 22/12/2026 (l'ancienne « faisait trop intelligence artificielle », il la
// voulait plus fluide) : une petite maison dessinée du début à la fin, à la souris, sans carte de titre ni
// bandeau ; quelques mots en bas, une caméra qui suit doucement. Maison inventée, rien d'un client.
// Chaque image est prise une par une (temps simulé) : 60 images par seconde nettes, même sur un PC occupé.
//
//   node outils/video.mjs [dossier de sortie] [fr|nl] [--brouillon]   (--brouillon : 5 images par seconde)
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import { createServer } from 'vite';

const args = process.argv.slice(2);
const brouillon = args.includes('--brouillon');
const [dossier = '../publication/promotion', langue = 'fr'] = args.filter((a) => !a.startsWith('--'));
const sortie = path.resolve(dossier);
const FPS = brouillon ? 5 : 60;
const [L, H] = [1600, 900];
const ffmpeg = 'C:/outils/ffmpeg/ffmpeg.exe';
const TEXTES = {
  fr: {
    murs: 'On dessine les murs',
    ouvertures: 'Les portes, les fenêtres',
    lampes: 'Les interrupteurs et les lampes',
    relier: 'Quel interrupteur allume quoi ? Une couleur par commande',
    attribuer: 'On choisit les lampes, les interrupteurs suivent',
    prises: 'Pareil pour les prises',
    schema: 'Le schéma unifilaire s’est fait tout seul',
    dossier: 'Et le dossier est prêt à imprimer',
    fin: 'Gratuit, sans publicité, sans compte',
  },
  nl: {
    murs: 'We tekenen de muren',
    ouvertures: 'De deuren, de ramen',
    lampes: 'De schakelaars en de lampen',
    relier: 'Welke schakelaar bedient wat? Eén kleur per bediening',
    attribuer: 'We kiezen de lampen, de schakelaars volgen',
    prises: 'Hetzelfde voor de stopcontacten',
    schema: 'Het eendraadschema is vanzelf gemaakt',
    dossier: 'En het dossier is klaar om af te drukken',
    fin: 'Gratis, zonder reclame, zonder account',
  },
}[langue];

const serveur = await createServer({
  root: process.cwd(),
  logLevel: 'error',
  cacheDir: 'node_modules/.vite-video', // à part : elle ne dérange pas un essai qui tourne
  server: { port: 1495, strictPort: false },
  optimizeDeps: { include: ['onnxruntime-web/wasm', '@huggingface/tokenizers'] },
});
await serveur.listen();
const nav = await (await import('./navigateur-essai.mjs')).lancerNavigateur();
const page = await nav.newPage({ viewport: { width: L, height: H } });
page.setDefaultTimeout(5000);
const erreurs = [];
page.on('pageerror', (e) => erreurs.push(e.message.split('\n')[0]));
await page.addInitScript((l) => {
  localStorage.setItem('unipos-plan.langue', l);
  localStorage.setItem('unipos-plan.rappel-materiel-jamais', 'oui');
  // Le multifilaire est encore à l'essai chez l'auteur : jamais dans une vidéo.
  localStorage.setItem('unipos-plan.a-l-essai', 'rien');
}, langue);
await page.goto(serveur.resolvedUrls.local[0], { waitUntil: 'networkidle' });
await page.evaluate(async () => {
  const etat = await import('/src/editeur/etat.ts');
  const { nouveauDocument } = await import('/src/modele/document.ts');
  etat.ouvrirDocument(nouveauDocument({ differentiels30: 1 }), null);
  etat.changerOnglet('plan');
  (await import('/src/plan/etat-plan.ts')).reglerPlan({ feuilles: false });
  // Pointeur de Windows et quelques mots : dessinés par-dessus, jamais cliquables.
  const p = document.createElement('div');
  p.id = 'v-souris';
  p.style.cssText =
    'position:fixed;left:0;top:0;z-index:100000;pointer-events:none;transform-origin:0 0;filter:drop-shadow(0 1px 1.5px rgba(0,0,0,.35))';
  p.innerHTML =
    '<svg width="19" height="28" viewBox="0 0 12 19"><path d="M.7.9v14.4l3.4-3.2 2.3 5.4 2.4-1-2.3-5.3h4.7z" fill="#fff" stroke="#111" stroke-width=".9" stroke-linejoin="round"/></svg>';
  const m = document.createElement('div');
  m.id = 'v-mots';
  m.style.cssText =
    'position:fixed;z-index:99999;pointer-events:none;white-space:nowrap;color:#fff;background:rgba(17,24,39,.82);border-radius:.45em;padding:.38em .75em;font-family:Inter,system-ui,sans-serif;font-weight:500';
  document.body.append(p, m);
});
await page.waitForTimeout(600);
const T = (fr) => page.evaluate(async (x) => (await import('/src/langues/index.ts')).t(x), fr);
const cdp = await page.context().newCDPSession(page);

// ----- Une image à la fois ----------------------------------------------------------------------
fs.mkdirSync(sortie, { recursive: true });
const mp4 = path.join(sortie, `UniPos Plan - présentation ${langue.toUpperCase()}${brouillon ? ' (brouillon)' : ''}.mp4`);
const film = spawn(
  ffmpeg,
  ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', `${FPS}`, '-i', '-']
    .concat(['-vf', 'scale=1920:1080:flags=lanczos,format=yuv420p', '-c:v', 'libx264', '-preset', 'slow', '-crf', '18'])
    .concat(['-movflags', '+faststart', '-an', mp4]),
  { stdio: ['pipe', 'inherit', 'inherit'] },
);
let images = 0;
const souris = { x: 900, y: 620, appui: 0 };
const camera = { x: L / 2, y: H / 2, l: L, vx: 0, vy: 0, vl: 0, cx: L / 2, cy: H / 2, cl: L };
const mots = { texte: '', force: 0, voulu: '', fin: 0 };
let voile = 0;
/** Ressort sans rebond : la caméra part et arrive doucement, même si on change d'avis en route. */
const suivre = (axe, but, dt) => {
  const w = 2.6;
  const v = `v${axe}`;
  camera[v] += (w * w * (but - camera[axe]) - 2 * w * camera[v]) * dt;
  camera[axe] += camera[v] * dt;
};
async function image() {
  for (let i = 0; i < 60 / FPS; i++) {
    suivre('l', camera.cl, 1 / 60);
    suivre('x', camera.cx, 1 / 60);
    suivre('y', camera.cy, 1 / 60);
  }
  const l = Math.min(L, camera.l);
  const h = (l * H) / L;
  const x = Math.max(0, Math.min(L - l, camera.x - l / 2));
  const y = Math.max(0, Math.min(H - h, camera.y - h / 2));
  // Les mots s'effacent, changent, reviennent.
  const pas = 1 / (0.28 * FPS);
  if (mots.voulu !== mots.texte) {
    mots.force = Math.max(0, mots.force - pas);
    if (!mots.force) mots.texte = mots.voulu;
  } else mots.force = Math.min(mots.texte ? 1 : 0, mots.force + pas);
  await page.evaluate(
    ([s, m, x, y, l, h, voile]) => {
      const p = document.getElementById('v-souris');
      p.style.transform = `translate(${s.x}px,${s.y}px) scale(${1 - 0.14 * s.appui})`;
      p.style.opacity = 1 - voile;
      const b = document.getElementById('v-mots');
      b.textContent = m.texte;
      const doux = m.force * m.force * (3 - 2 * m.force);
      b.style.opacity = doux;
      b.style.fontSize = `${l * 0.0165}px`;
      b.style.left = `${x + l * 0.5}px`;
      b.style.top = `${y + h * 0.955}px`;
      b.style.transform = `translate(-50%,${-50 + (1 - doux) * 25}%)`;
    },
    [souris, mots, x, y, l, h, voile],
  );
  const r = await cdp.send('Page.captureScreenshot', {
    format: 'jpeg',
    quality: 94,
    optimizeForSpeed: true,
    captureBeyondViewport: false,
    clip: { x, y, width: l, height: h, scale: 1920 / l },
  });
  if (!film.stdin.write(Buffer.from(r.data, 'base64'))) await once(film.stdin, 'drain');
  images++;
}
const attendre = async (s) => {
  for (let i = 0, n = Math.max(1, Math.round(s * FPS)); i < n; i++) await image();
};
const viser = (x, y, l) => Object.assign(camera, { cx: x, cy: y, cl: l });
const dire = (texte) => (mots.voulu = texte);

// ----- La main ------------------------------------------------------------------------------------
let graine = 7;
const hasard = () => ((graine = (graine * 16807) % 2147483647) / 2147483647) * 2 - 1;
let vitesse = 1;
/** Geste d'une vraie main : départ et arrivée doux, chemin un peu courbe, plus long quand c'est loin. */
async function aller(x, y) {
  const [x0, y0] = [souris.x, souris.y];
  const d = Math.hypot(x - x0, y - y0);
  if (d < 1) return;
  const duree = (0.14 + 0.115 * Math.log2(1 + d / 28)) / vitesse;
  const courbe = d * 0.07 * hasard();
  const n = Math.max(1, Math.round(duree * FPS));
  for (let i = 1; i <= n; i++) {
    const u = i / n;
    const s = u * u * u * (10 - 15 * u + 6 * u * u);
    const c = Math.sin(Math.PI * s) * courbe;
    souris.x = x0 + (x - x0) * s - ((y - y0) / d) * c;
    souris.y = y0 + (y - y0) * s + ((x - x0) / d) * c;
    await page.mouse.move(souris.x, souris.y);
    await image();
  }
}
async function clic(apres = 0.12) {
  const n = Math.max(1, Math.round(0.05 * FPS));
  await page.mouse.down();
  for (let i = 1; i <= n; i++) ((souris.appui = i / n), await image());
  await page.mouse.up();
  for (let i = n - 1; i >= 0; i--) ((souris.appui = i / n), await image());
  await attendre(apres / vitesse);
}
/** Bouton, sans viser pile son milieu. */
async function presser(cible, apres = 0.18) {
  await cible.scrollIntoViewIfNeeded();
  const b = await cible.boundingBox();
  await aller(b.x + b.width * (0.5 + 0.12 * hasard()), b.y + b.height * (0.5 + 0.12 * hasard()));
  await clic(apres);
}
const bouton = async (fr, dans = page) => dans.getByRole('button', { name: await T(fr), exact: true }).first();
/** Point du plan (mm) à l'écran. */
const ecran = (x, y) =>
  page.evaluate(
    ([x, y]) => {
      const svg = document.querySelector('[data-testid="canevas-plan"] svg');
      const r = svg.getBoundingClientRect();
      const [, tx, ty, e] = /translate\(([-\d.e]+) ([-\d.e]+)\) scale\(([-\d.e]+)\)/.exec(
        svg.querySelector(':scope > g').getAttribute('transform'),
      );
      return [r.x + Number(tx) + x * Number(e), r.y + Number(ty) + y * Number(e)];
    },
    [x, y],
  );
const surPlan = async (x, y, apres) => {
  await aller(...(await ecran(x, y)));
  await clic(apres);
};
/** Ligne d'un volet de gauche ; le volet, refermé dès qu'on dessine, est rouvert d'abord. */
let volet = '';
const ouvrirVolet = async (nom, apres = 0.12) => {
  volet = nom;
  await presser(await bouton(nom), apres);
};
const tiroir = async (nom) => {
  const b = page
    .locator('.palette button')
    .filter({ hasText: new RegExp(`^\\s*${await T(nom)}\\d*\\s*$`) })
    .first();
  if (!(await b.isVisible())) await ouvrirVolet(volet, 0.06);
  return b;
};
/** Symbole d'un tiroir, rouvert s'il s'est refermé. */
const symbole = async (nom, dans) => {
  const b = page
    .locator('.palette-elements button')
    .filter({ hasText: new RegExp(`^\\s*${await T(nom)}\\s*$`) })
    .first();
  if (!(await b.isVisible())) await presser(await tiroir(dans), 0.05);
  return b;
};
const attribuerA = async () => page.getByRole('button', { name: await T('Attribuer à un circuit') }).last();
const controle = async (nom) => brouillon && (await page.screenshot({ path: path.join(sortie, `controle-${nom}.png`) }));

const PIECES = ['Séjour', 'Cuisine', 'Chambre 1'];
const sejour = { l1: [1700, 2300], l2: [1700, 4700], v1: [2050, 6500], v2: [5100, 1500] };
const cuisine = { l: [7100, 1700], i: [5300, 3080] };
const chambre = { l: [7100, 5000], i: [5300, 3820] };
try {
  await attendre(0.4);
  // Les murs.
  dire(TEXTES.murs);
  viser(680, 450, 1360);
  await ouvrirVolet('Construction (murs, portes, fenêtres…)');
  await presser(await tiroir('Mur'));
  const mur = async (...points) => {
    for (const p of points) await surPlan(...p, 0.05);
  };
  await mur([0, 0], [9000, 0], [9000, 6600], [0, 6600], [0, 0]);
  vitesse = 1.9;
  await mur([5200, 0], [5200, 6600]);
  await page.keyboard.press('Escape');
  await presser(await tiroir('Mur'), 0.05);
  await mur([5200, 3400], [9000, 3400]);
  await page.keyboard.press('Escape');
  await controle('murs');

  // Portes et fenêtres.
  dire(TEXTES.ouvertures);
  await presser(await tiroir('Porte'), 0.05);
  await mur([700, 6600], [1600, 6600]);
  await mur([5200, 2100], [5200, 2950]);
  await mur([5200, 4850], [5200, 4000]);
  await presser(await tiroir('Fenêtre'), 0.05);
  vitesse = 2.2;
  await mur([1200, 0], [3600, 0]);
  await mur([9000, 900], [9000, 2400]);
  await mur([9000, 4200], [9000, 5900]);
  await mur([0, 2300], [0, 4300]);
  await page.keyboard.press('Escape');
  await ouvrirVolet('Textes et noms des pièces', 0.05);
  vitesse = 2.4;
  for (const [i, [x, y]] of [
    [2600, 3500],
    [7100, 2600],
    [7100, 5900],
  ].entries()) {
    await presser(await tiroir(PIECES[i]), 0.02);
    await surPlan(x, y, 0.05);
  }
  await page.keyboard.press('Escape');
  await controle('ouvertures');

  // Interrupteurs et lampes.
  vitesse = 1.4;
  dire(TEXTES.lampes);
  await ouvrirVolet('À raccorder : poser prises, interrupteurs et lampes avant de faire le schéma');
  await presser(await symbole('Va-et-vient', 'Interrupteurs'));
  await surPlan(...sejour.v1);
  await surPlan(...sejour.v2);
  await presser(await symbole('Interrupteur unipolaire', 'Interrupteurs'));
  await surPlan(...cuisine.i);
  await surPlan(...chambre.i);
  await presser(await symbole('Point lumineux', 'Éclairage'));
  vitesse = 1.9;
  for (const p of [sejour.l1, sejour.l2, cuisine.l, chambre.l]) await surPlan(...p);
  await page.keyboard.press('Escape');
  await attendre(0.3);
  await controle('lampes');

  // Quel interrupteur allume quoi.
  vitesse = 1;
  dire(TEXTES.relier);
  await presser(await bouton('Relier'), 0.3);
  const milieu = await ecran(4500, 3300);
  viser(milieu[0], milieu[1] + 10, 1020);
  for (const p of [sejour.v1, sejour.v2, sejour.l1, sejour.l2, cuisine.i, cuisine.l, chambre.i, chambre.l]) await surPlan(...p, 0.16);
  await attendre(1.3);
  await controle('relier');
  viser(L / 2, H / 2, L);
  await presser(await bouton('Terminé', page.locator('.bande-liaison')));

  // Sur leur circuit : choisir les lampes suffit.
  dire(TEXTES.attribuer);
  await presser(await bouton('Plusieurs'));
  for (const p of [sejour.l1, cuisine.l, chambre.l]) await surPlan(...p, 0.05);
  await controle('choix');
  await presser(await attribuerA(), 0.9);
  await controle('attribuer');

  // Les prises.
  dire(TEXTES.prises);
  await page.keyboard.press('Escape');
  await presser(await symbole('Prise', 'Prises'));
  vitesse = 2.4;
  const prises = [
    [4300, 100],
    [100, 5400],
    [3400, 6500],
    [6000, 100],
    [8200, 100],
    [6300, 6500],
    [8900, 3700],
  ];
  for (const p of prises) await surPlan(...p, 0.05);
  await page.keyboard.press('Escape');
  for (const p of prises) await surPlan(...p, 0.02);
  vitesse = 1;
  await presser(await attribuerA(), 0.7);
  await controle('prises');

  // Le schéma s'est fait tout seul.
  dire(TEXTES.schema);
  await presser(page.locator('nav.onglets-principaux button').nth(1), 0.4);
  await presser(await bouton('Tout voir'), 0.3);
  viser(800, 500, 1240);
  await aller(1010, 640);
  await attendre(2.6);
  await controle('schema');

  // Le dossier.
  viser(L / 2, H / 2, L);
  dire(TEXTES.dossier);
  await presser(page.locator('nav.onglets-principaux button').nth(4), 0.4);
  await presser(await bouton('Dossier complet'), 0.6);
  const zone = await page.locator('.imprimer-apercu').boundingBox();
  await aller(zone.x + zone.width * 0.55, zone.y + zone.height * 0.5);
  // Molette : élan qui part et qui s'arrête doucement.
  const total = await page.locator('.imprimer-apercu').evaluate((e) => {
    while (e && e.scrollHeight <= e.clientHeight + 5) e = e.parentElement;
    if (e) e.id ||= 'v-defile';
    return e ? e.scrollHeight - e.clientHeight : 0;
  });
  const n = Math.round(5.5 * FPS);
  for (let i = 1; i <= n && total; i++) {
    const u = i / n;
    await page.evaluate((y) => (document.getElementById('v-defile').scrollTop = y), total * (u * u * (3 - 2 * u)));
    await image();
  }
  await controle('dossier');
  dire('');
  await attendre(0.6);

  // Fin : le nom, par-dessus le dossier qui s'estompe.
  await page.evaluate(
    ([mot]) => {
      const f = document.createElement('div');
      f.id = 'v-fin';
      f.style.cssText =
        'position:fixed;inset:0;z-index:100001;opacity:0;background:rgba(255,255,255,.94);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;color:#111827;font-family:Inter,system-ui,sans-serif';
      f.innerHTML = `<div style="font-weight:650;font-size:64px;letter-spacing:-.02em">UniPos Plan</div><div style="font-size:25px;color:#4b5563">${mot}</div><div style="font-size:25px;color:#1d4ed8;margin-top:10px">uniposplan-eng.github.io</div>`;
      document.body.append(f);
    },
    [TEXTES.fin],
  );
  for (let i = 1, m = Math.round(0.8 * FPS); i <= m; i++) {
    voile = i / m;
    await page.evaluate((o) => (document.getElementById('v-fin').style.opacity = o), voile * voile * (3 - 2 * voile));
    await image();
  }
  await attendre(3);
} catch (e) {
  erreurs.push(e.message);
  await page.screenshot({ path: path.join(sortie, 'controle-echec.png') });
}
film.stdin.end();
await once(film, 'close');
await nav.close();
await serveur.close();
console.log(erreurs.length ? `ÉCHEC : ${erreurs.join('\n')}` : 'Tout bon');
console.log(`${(images / FPS).toFixed(1)} s, ${images} images : ${mp4}`);
process.exit(erreurs.length ? 1 : 0);
