// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Essai du collage au mur dans la vraie interface (demande du 22/12/2026) : symboles posés puis glissés
// à la souris et au doigt contre des murs de toutes les épaisseurs, droits et en biais ; l'écart entre
// le dessin affiché et la face du mur est mesuré sur l'image elle-même (pas par le calcul du programme).
//
//   node outils/essai-collage-mur.mjs [graine]

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { lancerNavigateur } from './navigateur-essai.mjs';

const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const graine0 = Number(process.argv[2]) || Math.floor(Date.now() / 86_400_000);
const serveur = await createServer({ root: racine, logLevel: 'error', server: { port: 1452, strictPort: false } });
await serveur.listen();
const navigateur = await lancerNavigateur();
const P = (x, y) => ({ x, y });
// Une pièce : quatre murs d'épaisseurs différentes, une cloison en T et un mur en biais.
const MURS = [
  { id: 'haut', p1: P(0, 0), p2: P(8000, 0), epaisseur: 200 },
  { id: 'droite', p1: P(8000, 0), p2: P(8000, 6000), epaisseur: 100 },
  { id: 'bas', p1: P(8000, 6000), p2: P(0, 6000), epaisseur: 300 },
  { id: 'gauche', p1: P(0, 6000), p2: P(0, 0), epaisseur: 400 },
  { id: 'cloison', p1: P(4000, 0), p2: P(4000, 3000), epaisseur: 100 },
  { id: 'biais', p1: P(4800, 5000), p2: P(7200, 3400), epaisseur: 140 },
];
const SYMBOLES = [
  ['prise', {}],
  ['prise', { terre: false, enfant: true, nombre: 3 }],
  ['prise', { semiEtanche: true }],
  ['prise-data', { texte: 'RJ45' }],
  ['interrupteur', {}],
  ['interrupteur', { type: 'va-et-vient' }],
  ['interrupteur', { type: 'permutateur' }],
  ['bouton-poussoir', {}],
  ['point-lumineux', { applique: true }],
  ['tableau', { nomCoffret: 'TGBT' }],
  ['compteur', {}],
];
let echecs = 0;
let nb = 0;
const verifier = (nom, ok, detail) => {
  nb++;
  if (ok) return;
  echecs++;
  if (echecs <= 25) console.log(`  ÉCHEC ${nom} : ${detail}`);
};

/**
 * Une prise d'un côté d'un mur, une autre amenée juste en face, de l'autre côté : chacune sur sa face, la
 * première ne bouge pas. À plusieurs échelles, tailles et zooms, posée puis glissée.
 */
async function deLAutreCote({ page, ecran, mesurer, controler, nombre, toucher, doigt, hasard }) {
  const REGLAGES = [
    { valeur: 50, taille: 1, zoom: 1 },
    { valeur: 100, taille: 1, zoom: 0.7 },
    { valeur: 50, taille: 0.6, zoom: 1.6 },
    { valeur: 75, taille: 1.4, zoom: 1.2 },
  ];
  for (const [i, r] of [...REGLAGES, ...REGLAGES, ...REGLAGES].entries()) {
    const type = ['prise', 'interrupteur', 'point-lumineux'][i % 3];
    const proprietes = type === 'point-lumineux' ? { applique: true } : {};
    const m = MURS.find((x) => x.id === (i % 2 ? 'biais' : 'cloison'));
    const l = Math.hypot(m.p2.x - m.p1.x, m.p2.y - m.p1.y);
    const u = P((m.p2.x - m.p1.x) / l, (m.p2.y - m.p1.y) / l);
    const face = (cote, le) =>
      P(m.p1.x + u.x * le + u.y * cote * (m.epaisseur / 2 + 25), m.p1.y + u.y * le - u.x * cote * (m.epaisseur / 2 + 25));
    const le = l * (0.45 + hasard() * 0.1);
    const nom = `${doigt ? 'doigt' : 'souris'} ${type} en face d'un autre, échelle ${r.valeur}, taille ${r.taille}`;
    await page.evaluate(
      async ({ r, i }) => {
        const plan = await import('/src/plan/etat-plan.ts');
        const etat = await import('/src/editeur/etat.ts');
        etat.modifierDocument((d) => ({
          ...d,
          plan: {
            ...d.plan,
            libres: [],
            pages: d.plan.pages.map((p) => ({ ...p, symboles: [], echelle: { ...p.echelle, automatique: false, valeur: r.valeur } })),
          },
        }));
        plan.reglerPlan({ collerGrille: i % 3 !== 0 });
        plan.cadrerPlan();
      },
      { r, i },
    );
    await page.waitForTimeout(150);
    if (r.zoom !== 1) {
      const c = await ecran(face(1, le));
      await page.mouse.move(c.x, c.y);
      await page.keyboard.down('Control');
      await page.mouse.wheel(0, r.zoom > 1 ? -200 : 200);
      await page.keyboard.up('Control');
      await page.waitForTimeout(150);
    }
    const choisir = (id) =>
      page.evaluate(async (p) => (await import('/src/plan/etat-plan.ts')).choisirPose(p), id && { genre: 'libre', id, type, proprietes });
    const poser = async (p, id) => {
      await choisir(id);
      const q = await ecran(p);
      if (doigt) {
        await toucher('touchStart', q);
        await toucher('touchEnd');
      } else {
        await page.mouse.move(q.x - 5, q.y - 5);
        await page.mouse.move(q.x, q.y);
        await page.mouse.click(q.x, q.y);
      }
      await page.waitForTimeout(80);
      await choisir(null);
    };
    await poser(face(1, le), `un-${i}`);
    if (r.taille !== 1) {
      await page.evaluate(async (taille) => {
        const plan = await import('/src/plan/etat-plan.ts');
        const { lireEtat } = await import('/src/editeur/etat.ts');
        plan.remplacerSymbole({ ...lireEtat().document.plan.pages[0].symboles.at(-1), taille });
      }, r.taille);
      controler(`${nom}, sa taille changée`, m, 1, await mesurer(-1));
    }
    const premier = JSON.stringify((await mesurer(-1))?.s);
    await poser(face(-1, le), `deux-${i}`);
    if ((await nombre()) !== 2) {
      verifier(nom, false, 'pas posé');
      continue;
    }
    const pareil = async () => verifier(`${nom}, le premier`, JSON.stringify((await mesurer(0))?.s) === premier, 'il a bougé');
    controler(`${nom}, posé`, m, -1, await mesurer(-1));
    await pareil();
    // Éloigné le long de son mur, puis ramené juste en face.
    for (const vers of [le + 900, le]) {
      const dessin = await mesurer(-1);
      const milieu = (v) => (Math.min(...v) + Math.max(...v)) / 2;
      const a = await ecran(P(milieu(dessin.points.map((x) => x.x)), milieu(dessin.points.map((x) => x.y))));
      const b = await ecran(face(-1, vers));
      if (doigt) {
        await toucher('touchStart', a);
        await page.waitForTimeout(60);
        for (let k = 1; k <= 6; k++) await toucher('touchMove', P(a.x + ((b.x - a.x) * k) / 6, a.y + ((b.y - a.y) * k) / 6));
        await page.waitForTimeout(80);
        await toucher('touchEnd');
      } else {
        await page.mouse.move(a.x, a.y);
        await page.mouse.down();
        await page.mouse.move(b.x, b.y, { steps: 6 });
        await page.waitForTimeout(60);
        await page.mouse.up();
      }
      await page.waitForTimeout(80);
      controler(`${nom}, glissé`, m, -1, await mesurer(-1));
      await pareil();
    }
  }
}

async function essayer(doigt) {
  let g = graine0 * 7 + (doigt ? 3 : 1);
  const hasard = () => ((g = (g * 16807) % 2147483647) - 1) / 2147483646;
  const contexte = await navigateur.newContext({
    viewport: { width: 1500, height: 900 },
    ...(doigt ? { hasTouch: true, isMobile: true } : {}),
  });
  const page = await contexte.newPage();
  const erreurs = [];
  page.on('pageerror', (e) => erreurs.push(e.message));
  await page.goto(serveur.resolvedUrls.local[0], { waitUntil: 'networkidle' });
  await page.evaluate(async (murs) => {
    const etat = await import('/src/editeur/etat.ts');
    const plan = await import('/src/plan/etat-plan.ts');
    etat.modifierDocument((d) => {
      const pages = d.plan.pages.slice();
      pages[0] = { ...pages[0], elements: murs.map((m) => ({ type: 'mur', fleche: 0, ...m })) };
      return { ...d, plan: { ...d.plan, pages } };
    });
    etat.changerOnglet('plan');
    plan.choisirCategorie('');
    setTimeout(() => plan.cadrerPlan(), 200);
  }, MURS);
  await page.waitForTimeout(700);
  const cdp = doigt ? await contexte.newCDPSession(page) : null;
  const toucher = (type, q) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: q ? [{ x: q.x, y: q.y }] : [] });
  const ecran = (p) =>
    page.evaluate(async ({ x, y }) => {
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const m = document.querySelector('[data-testid="canevas-plan"] svg > g').getScreenCTM();
      return { x: m.a * x + m.e, y: m.d * y + m.f };
    }, p);
  /** Points du dessin affiché d'un symbole, en mm du plan, lus dans l'image (sans les textes). */
  const mesurer = (rang) =>
    page.evaluate(async (i) => {
      const { lireEtat } = await import('/src/editeur/etat.ts');
      const s = lireEtat().document.plan.pages[0].symboles.at(i);
      if (!s) return null;
      const n = (v) => String(Math.round(v * 100) / 100);
      const plan = document.querySelector('[data-testid="canevas-plan"] svg > g');
      const dessin = [...plan.querySelectorAll('g[transform]')].find((x) =>
        x.getAttribute('transform').startsWith(`translate(${n(s.position.x)} ${n(s.position.y)}) rotate(`),
      );
      if (!dessin) return { s, points: [] };
      const inverse = plan.getScreenCTM().inverse();
      const points = [];
      for (const e of dessin.querySelectorAll('line,circle,path,rect,polyline,polygon')) {
        const m = inverse.multiply(e.getScreenCTM());
        const l = e.getTotalLength();
        const demi = (Number(getComputedStyle(e).strokeWidth.replace('px', '')) || 0) / 2;
        for (let k = 0; k <= 60; k++) {
          const q = e.getPointAtLength((l * k) / 60);
          points.push({ x: m.a * q.x + m.c * q.y + m.e, y: m.b * q.x + m.d * q.y + m.f, r: demi * Math.hypot(m.a, m.b) });
        }
      }
      return { s, points };
    }, rang);
  const nombre = () => page.evaluate(async () => (await import('/src/editeur/etat.ts')).lireEtat().document.plan.pages[0].symboles.length);
  /** Écart entre le bord du trait et la face du mur, du côté `cote`, et pénétration dans les autres murs. */
  const controler = (nom, m, cote, mesure) => {
    if (!mesure?.points.length) return verifier(nom, false, 'dessin introuvable');
    const l = Math.hypot(m.p2.x - m.p1.x, m.p2.y - m.p1.y);
    const u = P((m.p2.x - m.p1.x) / l, (m.p2.y - m.p1.y) / l);
    const v = P(u.y * cote, -u.x * cote);
    const e = Math.min(...mesure.points.map((q) => (q.x - m.p1.x) * v.x + (q.y - m.p1.y) * v.y - q.r)) - m.epaisseur / 2;
    verifier(nom, Math.abs(e) < 1.5, `écart ${e.toFixed(1)} mm avec la face du mur ${m.id}`);
    for (const o of MURS) {
      const lo = Math.hypot(o.p2.x - o.p1.x, o.p2.y - o.p1.y);
      const w = P((o.p2.x - o.p1.x) / lo, (o.p2.y - o.p1.y) / lo);
      const dedans = mesure.points.some((q) => {
        const a = (q.x - o.p1.x) * w.x + (q.y - o.p1.y) * w.y;
        const b = Math.abs((q.x - o.p1.x) * w.y - (q.y - o.p1.y) * w.x);
        return a > 0 && a < lo && b < o.epaisseur / 2 - 2;
      });
      verifier(nom, !dedans, `il entre dans le mur ${o.id}`);
    }
  };
  /** Point visé près d'un mur : dans son épaisseur ou devant, d'un côté choisi. */
  const cible = () => {
    const m = MURS[Math.floor(hasard() * MURS.length)];
    const l = Math.hypot(m.p2.x - m.p1.x, m.p2.y - m.p1.y);
    const u = P((m.p2.x - m.p1.x) / l, (m.p2.y - m.p1.y) / l);
    // Les murs du tour : du côté de la pièce ; cloison et biais : des deux côtés.
    let cote = hasard() < 0.5 ? 1 : -1;
    const v0 = P(u.y, -u.x);
    if (!['cloison', 'biais'].includes(m.id)) cote = Math.sign((4000 - m.p1.x) * v0.x + (3000 - m.p1.y) * v0.y) || 1;
    const le = m.id === 'haut' ? (hasard() < 0.5 ? 700 : 4700) + hasard() * 2600 : 700 + hasard() * (l - 1400);
    const loin = 15 + hasard() * (m.epaisseur / 2 + 60);
    return {
      m,
      cote,
      dedans: loin < m.epaisseur / 2,
      p: P(m.p1.x + u.x * le + v0.x * cote * loin, m.p1.y + u.y * le + v0.y * cote * loin),
    };
  };
  const total = doigt ? 22 : 44;
  for (let i = 0; i < total; i++) {
    const [type, proprietes] = SYMBOLES[i % SYMBOLES.length];
    const c = cible();
    await page.evaluate(
      async ({ type, proprietes, i }) => {
        const plan = await import('/src/plan/etat-plan.ts');
        const etat = await import('/src/editeur/etat.ts');
        // Un seul symbole à la fois : les voisins ont leur propre essai.
        etat.modifierDocument((d) => ({ ...d, plan: { ...d.plan, libres: [], pages: d.plan.pages.map((p) => ({ ...p, symboles: [] })) } }));
        plan.reglerPlan({ collerGrille: i % 3 !== 0 });
        plan.choisirPose({ genre: 'libre', id: `essai-${i}`, type, proprietes });
      },
      { type, proprietes, i },
    );
    const nom = `${doigt ? 'doigt' : 'souris'} ${type} ${JSON.stringify(proprietes)}`;
    const q = await ecran(c.p);
    if (doigt) {
      await toucher('touchStart', q);
      await toucher('touchEnd');
    } else {
      await page.mouse.move(q.x - 5, q.y - 5);
      await page.mouse.move(q.x, q.y);
      await page.mouse.click(q.x, q.y);
    }
    await page.waitForTimeout(80);
    if ((await nombre()) !== 1) {
      verifier(`${nom} posé`, false, 'pas posé');
      continue;
    }
    controler(`${nom} posé`, c.m, c.cote, await mesurer(-1));
    // Puis glissé vers un autre endroit, saisi par le milieu de son dessin.
    await page.evaluate(async () => (await import('/src/plan/etat-plan.ts')).choisirPose(null));
    const d = cible();
    const avant = await mesurer(-1);
    if (!avant?.points.length) continue;
    const milieu = (v) => (Math.min(...v) + Math.max(...v)) / 2;
    const a = await ecran(P(milieu(avant.points.map((x) => x.x)), milieu(avant.points.map((x) => x.y))));
    const b = await ecran(d.p);
    if (doigt) {
      await toucher('touchStart', a);
      await page.waitForTimeout(60);
      for (let k = 1; k <= 6; k++) await toucher('touchMove', P(a.x + ((b.x - a.x) * k) / 6, a.y + ((b.y - a.y) * k) / 6));
      await page.waitForTimeout(80);
      await toucher('touchEnd');
    } else {
      await page.mouse.move(a.x, a.y);
      await page.mouse.down();
      await page.mouse.move(b.x, b.y, { steps: 6 });
      await page.waitForTimeout(60);
      await page.mouse.up();
    }
    await page.waitForTimeout(80);
    // Glissé le long du même mur, pointeur dans son épaisseur : le symbole garde son côté (voulu).
    const cote = d.dedans && d.m === c.m ? c.cote : d.cote;
    controler(`${nom} glissé de ${c.m.id} à ${d.m.id}`, d.m, cote, await mesurer(-1));
  }
  await deLAutreCote({ page, ecran, mesurer, controler, nombre, toucher, doigt, hasard });
  verifier('aucune erreur', erreurs.length === 0, erreurs.join(' / '));
  await contexte.close();
}

try {
  await Promise.all([essayer(false), essayer(true)]);
  console.log(`${nb - echecs} contrôles réussis sur ${nb} (graine ${graine0})${echecs ? `, ${echecs} ÉCHECS` : ''}`);
} finally {
  await navigateur.close();
  await serveur.close();
}
process.exitCode = echecs ? 1 : 0;
