// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Essai des zones de prise du plan de position (corrections du 9/11/2026, commits 38eb4e4,
// a74aed1 et 2731e72), à la souris puis au doigt (navigateur du PC qui imite un écran tactile) :
// - poignée ronde de rotation placée à 28 points (souris) ou 70 points (doigt) au-dessus du dessin
//   réel du mur, et saisissable même posée sur une pièce ou sur un autre mur : l'élément tourne et
//   reste choisi ;
// - au doigt, un symbole voisin posé dans la zone de la poignée (hors du rond dessiné) est choisi
//   quand on le touche ; dans le rond dessiné, la poignée fait toujours tourner ;
// - mur court : toucher près d'un bout prend ce bout (la poignée la plus proche) ;
// - deux murs voisins : le plus proche du point touché est choisi ;
// - au doigt, un tremblement de 5 points ne déplace rien et ne modifie aucune poignée (le panneau
//   de droite s'ouvre) ; à la souris, 5 points suffisent pour déplacer ;
// - un toucher sans mouvement sur un mur choisi ouvre le panneau de droite.
// Les cas sont fabriqués en mémoire dans la page (exemple « maison-dupont-2 », jamais modifié sur
// le disque). Résultat en texte.
//
//   node outils/essai-zones-prise.mjs

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { chromium, webkit } from 'playwright';

const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const serveur = await createServer({ root: racine, logLevel: 'error', server: { port: 1463, strictPort: false } });
await serveur.listen();
const navigateur = await (await import('./navigateur-essai.mjs')).lancerNavigateur();
const erreurs = [];
let etape = 0;
let echecs = 0;
function verifier(description, ok, detail = '') {
  etape++;
  console.log(`  ${ok ? 'OK    ' : 'ÉCHEC '} ${etape}. ${description}${detail ? ` (${detail})` : ''}`);
  if (!ok) echecs++;
}
const arrondi = (n) => Math.round(n * 10) / 10;
const ecartPoints = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

/** Pièce (zone colorée) qui couvre tout le dessin : la poignée de rotation se trouve toujours dessus. */
const PIECE = {
  id: 'essai-piece',
  type: 'zone',
  centre: { x: 0, y: 0 },
  largeur: 10000,
  hauteur: 6000,
  angle: 0,
  couleur: '#ffe0b0',
  transparence: 40,
};
const mur = (id, p1, p2, epaisseur = 200) => ({ id, type: 'mur', p1, p2, epaisseur, fleche: 0 });
const ID_SYMBOLE = 'essai-symbole';

/** Point dans un polygone (coordonnées d'écran). */
function dansPolygone([x, y], coins) {
  let dedans = false;
  for (let i = 0, j = coins.length - 1; i < coins.length; j = i++) {
    const [xi, yi] = coins[i];
    const [xj, yj] = coins[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) dedans = !dedans;
  }
  return dedans;
}

async function essayer(doigt) {
  const D = doigt ? 2.5 : 1;
  const qui = doigt ? '[doigt]' : '[souris]';
  const contexte = await navigateur.newContext({
    viewport: { width: 1280, height: 800 },
    ...(doigt && { hasTouch: true, isMobile: true }),
  });
  const page = await contexte.newPage();
  page.on('pageerror', (e) => erreurs.push(`${qui} ${e.message.split('\n')[0]}`));
  page.on('dialog', (d) => d.dismiss().catch(() => {}));
  const cdp = doigt ? await contexte.newCDPSession(page) : null;
  const doigts = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y]) => ({ x, y, id: 0 })) });
  const attendre = (ms) => page.waitForTimeout(ms);

  /** Un doigt (ou le bouton gauche de la souris) posé au premier point, glissé par les suivants, levé au dernier. */
  const geste = async (points) => {
    const [x0, y0] = points[0];
    if (doigt) await doigts('touchStart', [[x0, y0]]);
    else {
      await page.mouse.move(x0, y0);
      await page.mouse.down();
    }
    for (const [x, y] of points.slice(1)) {
      await attendre(30);
      if (doigt) await doigts('touchMove', [[x, y]]);
      else await page.mouse.move(x, y);
    }
    await attendre(60);
    if (doigt) await doigts('touchEnd', []);
    else await page.mouse.up();
    await attendre(300);
  };
  /** Points d'un arc de `degres` (sens horaire à l'écran) autour de `centre`, depuis `depart`. */
  const arc = ([cx, cy], [x0, y0], degres) => {
    const r = Math.hypot(x0 - cx, y0 - cy);
    const a0 = Math.atan2(y0 - cy, x0 - cx);
    const n = Math.max(2, Math.round(degres / 10));
    return Array.from({ length: n + 1 }, (_, i) => {
      const a = a0 + (((degres * i) / n) * Math.PI) / 180;
      return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
    });
  };

  // Lecture de la page : vue du plan (mm vers points d'écran), éléments, choix, panneau, poignée.
  const vue = () =>
    page.evaluate(() => {
      const m = document.querySelector('[data-testid="canevas-plan"] svg > g').getScreenCTM();
      return { k: m.a, x: m.e, y: m.f };
    });
  const ecran = (v, q) => [v.x + q.x * v.k, v.y + q.y * v.k];
  const versPlan = (v, [x, y]) => ({ x: (x - v.x) / v.k, y: (y - v.y) / v.k });
  const lireElement = (id) =>
    page.evaluate(async (id) => (await import('/src/plan/etat-plan.ts')).pageAffichee().elements.find((e) => e.id === id) ?? null, id);
  const lireSymbole = () =>
    page.evaluate(
      async (id) => (await import('/src/plan/etat-plan.ts')).pageAffichee().symboles.find((s) => s.id === id) ?? null,
      ID_SYMBOLE,
    );
  const lireChoix = () => page.evaluate(async () => (await import('/src/plan/etat-plan.ts')).lireEtatPlan().selection);
  const panneau = async () => (await page.locator('.proprietes-cadre').count()) > 0;
  const choisir = async (ids) => {
    await page.evaluate(async (ids) => (await import('/src/plan/etat-plan.ts')).selectionnerPlan(ids), ids);
    await attendre(250);
  };
  /** Centre du rond de rotation dessiné (points d'écran), ou null. */
  const rond = () =>
    page.evaluate(() => {
      const c = document.querySelector('[data-testid="canevas-plan"] [data-poignee-rotation] circle');
      if (!c) return null;
      const b = c.getBoundingClientRect();
      return [b.x + b.width / 2, b.y + b.height / 2];
    });
  /** Contour bleu du symbole choisi seul (points d'écran). */
  const contourSymbole = async () => {
    const v = await vue();
    const pts = await page.evaluate(
      () => document.querySelector('[data-testid="canevas-plan"] polygon[stroke="var(--accent)"]')?.getAttribute('points') ?? '',
    );
    return pts
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .map((c) => ecran(v, { x: Number(c.split(',')[0]), y: Number(c.split(',')[1]) }));
  };
  /** Nouvelle scène : rien de choisi (panneau fermé), aimants coupés, éléments donnés, puis « Tout voir ». */
  const preparer = async (elements, avecSymbole = false) => {
    await page.evaluate(
      async ([elements, avecSymbole, id]) => {
        const ep = await import('/src/plan/etat-plan.ts');
        ep.selectionnerPlan([]);
        ep.choisirOutilPlan(null);
        ep.reglerPlan({ collerGrille: false, collerMurs: false });
        ep.modifierPage((p) => ({
          ...p,
          elements,
          symboles: avecSymbole ? [{ ...window.__symboleEssai, id, position: { x: 0, y: 2000 } }] : [],
        }));
        ep.cadrerPlan();
      },
      [elements, avecSymbole, ID_SYMBOLE],
    );
    await attendre(450);
    return vue();
  };
  /** Remplace les éléments de la page sans changer la vue. */
  const remplacer = async (elements) => {
    await page.evaluate(async (elements) => (await import('/src/plan/etat-plan.ts')).modifierPage((p) => ({ ...p, elements })), elements);
    await attendre(250);
  };
  /** Pose le milieu du symbole d'essai sur un point de l'écran ; rend son contour (points d'écran). */
  const centrerSymbole = async (cible) => {
    await choisir([ID_SYMBOLE]);
    const v = await vue();
    const coins = await contourSymbole();
    if (coins.length < 3) throw new Error('contour du symbole d’essai introuvable');
    const milieu = [coins.reduce((t, c) => t + c[0], 0) / coins.length, coins.reduce((t, c) => t + c[1], 0) / coins.length];
    const s = await lireSymbole();
    const position = { x: s.position.x + (cible[0] - milieu[0]) / v.k, y: s.position.y + (cible[1] - milieu[1]) / v.k };
    await page.evaluate(
      async ([id, position]) =>
        (await import('/src/plan/etat-plan.ts')).modifierPage((p) => ({
          ...p,
          symboles: p.symboles.map((x) => (x.id === id ? { ...x, position } : x)),
        })),
      [ID_SYMBOLE, position],
    );
    await attendre(250);
    const apres = await contourSymbole();
    await choisir([]);
    return apres;
  };
  const vertical = (m, longueur) => m && Math.abs(m.p1.x - m.p2.x) < 1 && Math.abs(Math.abs(m.p1.y - m.p2.y) - longueur) < 1;
  const egal = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  console.log(doigt ? 'Au doigt (écran tactile imité)' : 'À la souris');
  await page.goto(serveur.resolvedUrls.local[0], { waitUntil: 'networkidle' });
  const depart = await page.evaluate(async () => {
    const { lireTexte } = await import('/src/modele/fichier.ts');
    const etat = await import('/src/editeur/etat.ts');
    const ep = await import('/src/plan/etat-plan.ts');
    etat.ouvrirDocument(lireTexte(await (await fetch('/src/guides/exemples/maison-dupont-2.unipos')).text()).document, null);
    etat.changerOnglet('plan');
    const s = ep.pageAffichee().symboles[0] ?? etat.lireEtat().document.plan.pages.flatMap((p) => p.symboles)[0];
    if (s) {
      const { bloc: _b, orientation: _o, ...libre } = s;
      window.__symboleEssai = { ...libre, verrouille: false };
    }
    return { tactile: matchMedia('(pointer: coarse)').matches, symbole: !!s };
  });
  await attendre(500);
  if (!depart.symbole) throw new Error('aucun symbole dans l’exemple maison-dupont-2');
  verifier(
    `${qui} le programme se croit ${doigt ? 'sur un écran tactile (DOIGT = 2,5)' : 'à la souris (DOIGT = 1)'}`,
    depart.tactile === doigt,
  );

  // 1. Poignée de rotation au-dessus d'une pièce.
  const MUR = mur('essai-mur', { x: -2000, y: 0 }, { x: 2000, y: 0 }, 300);
  let v = await preparer([PIECE, MUR]);
  await choisir([MUR.id]);
  v = await vue();
  let h = await rond();
  const centre = ecran(v, { x: 0, y: 0 });
  const hautDuMur = ecran(v, { x: 0, y: -150 })[1];
  verifier(
    `${qui} poignée ronde à ${28 * D} points au-dessus du dessin du mur (son épaisseur comprise)`,
    !!h && Math.abs(hautDuMur - h[1] - 28 * D) < 1.5 && Math.abs(h[0] - centre[0]) < 1.5,
    h ? `${arrondi(hautDuMur - h[1])} points` : 'pas de poignée',
  );
  if (!h) throw new Error('poignée de rotation absente');
  const sousLaPoignee = versPlan(v, h);
  if (Math.abs(sousLaPoignee.x) > 5000 || Math.abs(sousLaPoignee.y) > 3000) throw new Error('la poignée n’est pas sur la pièce');
  await geste(arc(centre, h, 90));
  let m = await lireElement(MUR.id);
  verifier(
    `${qui} poignée posée sur une pièce : glissée d’un quart de tour, le mur tourne et reste choisi`,
    vertical(m, 4000) && egal(await lireChoix(), [MUR.id]),
    `p1 ${arrondi(m.p1.x)}, ${arrondi(m.p1.y)} ; choix ${(await lireChoix()).join(', ') || 'rien'}`,
  );

  // 1 bis. Poignée posée sur un autre mur (un mur est une surface : elle reste saisissable).
  v = await preparer([PIECE, MUR]);
  await choisir([MUR.id]);
  v = await vue();
  h = await rond();
  const dessous = mur('essai-mur-dessous', { x: -3000, y: versPlan(v, h).y }, { x: 3000, y: versPlan(v, h).y }, 200);
  await remplacer([PIECE, MUR, dessous]);
  await geste(arc(ecran(v, { x: 0, y: 0 }), h, 90));
  m = await lireElement(MUR.id);
  verifier(
    `${qui} poignée posée sur un autre mur : le mur choisi tourne (pas l’autre) et reste choisi`,
    vertical(m, 4000) && egal(await lireElement(dessous.id), dessous) && egal(await lireChoix(), [MUR.id]),
    `choix ${(await lireChoix()).join(', ') || 'rien'}`,
  );

  // 2. Symbole voisin dans la zone de la poignée, hors du rond dessiné (7 × DOIGT points) mais dans
  // la zone de prise (12 × DOIGT points).
  v = await preparer([PIECE, MUR], true);
  await choisir([MUR.id]);
  h = await rond();
  const decale = doigt ? 24 : 10;
  const touche = [h[0] + decale, h[1]];
  let contour = await centrerSymbole(touche);
  if (!dansPolygone(touche, contour)) throw new Error('le point touché n’est pas sur le symbole d’essai');
  await choisir([MUR.id]);
  const symboleAvant = await lireSymbole();
  await geste([touche]);
  const choix2 = await lireChoix();
  if (doigt)
    verifier(
      `${qui} toucher un symbole posé dans la zone de la poignée (à ${decale} points du rond) choisit ce symbole`,
      egal(choix2, [ID_SYMBOLE]) && egal(await lireElement(MUR.id), MUR) && egal(await lireSymbole(), symboleAvant),
      `choix ${choix2.join(', ') || 'rien'}`,
    );
  else
    verifier(
      `${qui} un clic sur un symbole dans la zone de la poignée (à ${decale} points du rond) garde la poignée : le mur reste choisi, rien ne tourne`,
      egal(choix2, [MUR.id]) && egal(await lireElement(MUR.id), MUR),
      `choix ${choix2.join(', ') || 'rien'}`,
    );

  // 2 bis. Symbole juste sous le rond dessiné : la poignée fait tourner.
  v = await preparer([PIECE, MUR], true);
  await choisir([MUR.id]);
  h = await rond();
  contour = await centrerSymbole(h);
  if (!dansPolygone(h, contour)) throw new Error('le rond n’est pas sur le symbole d’essai');
  await choisir([MUR.id]);
  v = await vue();
  h = await rond();
  await geste(arc(ecran(v, { x: 0, y: 0 }), h, 90));
  m = await lireElement(MUR.id);
  verifier(
    `${qui} dans le rond dessiné, même posé sur un symbole, la poignée fait tourner le mur choisi`,
    vertical(m, 4000) && egal(await lireChoix(), [MUR.id]),
    `choix ${(await lireChoix()).join(', ') || 'rien'}`,
  );

  // 3. Mur court : les deux bouts sont dans la zone de prise, le plus proche gagne.
  v = await preparer([PIECE]);
  const longueur = doigt ? 16 : 10; // points d'écran ; zone de prise : 8 × DOIGT points
  const pres = doigt ? 4 : 3;
  const court = mur('essai-court', { x: 0, y: 1500 }, { x: longueur / v.k, y: 1500 }, 100);
  await remplacer([PIECE, court]);
  await choisir([court.id]);
  v = await vue();
  const [x2, y2] = ecran(v, court.p2);
  await geste(Array.from({ length: 7 }, (_, i) => [x2 - pres, y2 + 10 * i]));
  m = await lireElement(court.id);
  const bougeP1 = ecartPoints(m.p1, court.p1) * v.k;
  const bougeP2 = ecartPoints(m.p2, court.p2) * v.k;
  verifier(
    `${qui} mur court de ${longueur} points : toucher à ${pres} points de p2 et glisser déplace p2, pas p1`,
    bougeP1 < 0.5 && bougeP2 > 30,
    `p1 déplacé de ${arrondi(bougeP1)} points, p2 de ${arrondi(bougeP2)} points`,
  );

  // 4. Deux murs fins voisins, tous deux dans la zone de prise : le plus proche est choisi, même
  // s'il est dessiné avant l'autre.
  v = await preparer([PIECE]);
  const ecart = doigt ? 14 : 7;
  const murA = mur('essai-mur-a', { x: -2000, y: 1500 }, { x: 2000, y: 1500 }, 1 / v.k);
  const murB = mur('essai-mur-b', { x: -2000, y: 1500 + ecart / v.k }, { x: 2000, y: 1500 + ecart / v.k }, 1 / v.k);
  await remplacer([PIECE, murA, murB]);
  const [xa, ya] = ecran(v, { x: 0, y: 1500 });
  await geste([[xa, ya + 2]]);
  const choix4 = await lireChoix();
  verifier(
    `${qui} deux murs à ${ecart} points l’un de l’autre : toucher à 2 points du premier choisit le premier (le plus proche)`,
    egal(choix4, [murA.id]),
    `choix ${choix4.join(', ') || 'rien'}`,
  );

  // 5. Léger mouvement de 5 points sur un mur non choisi.
  const LONG = mur('essai-long', { x: -2000, y: 1500 }, { x: 2000, y: 1500 }, 200);
  v = await preparer([PIECE, LONG]);
  let ferme = !(await panneau());
  let [mx, my] = ecran(v, { x: 0, y: 1500 });
  if (doigt) {
    await geste([
      [mx, my],
      [mx + 2, my + 1],
      [mx + 4, my - 2],
      [mx + 3, my + 4],
      [mx + 5, my],
    ]);
    m = await lireElement(LONG.id);
    verifier(
      `${qui} tremblement de 5 points sur un mur : il ne bouge pas, il est choisi et le panneau de droite s’ouvre`,
      ferme && egal(m, LONG) && egal(await lireChoix(), [LONG.id]) && (await panneau()),
      `panneau fermé avant ${ferme}, ouvert après ${await panneau()}, déplacé ${!egal(m, LONG)}`,
    );
  } else {
    await geste([
      [mx, my],
      [mx + 1, my],
      [mx + 3, my],
      [mx + 5, my],
    ]);
    m = await lireElement(LONG.id);
    const dx = (m.p1.x - LONG.p1.x) * v.k;
    const dy = (m.p1.y - LONG.p1.y) * v.k;
    verifier(
      `${qui} glisser un mur de 5 points le déplace de 5 points`,
      ferme && Math.abs(dx - 5) < 0.6 && Math.abs(dy) < 0.6 && Math.abs((m.p2.x - LONG.p2.x) * v.k - 5) < 0.6,
      `déplacé de ${arrondi(dx)} ; ${arrondi(dy)} points`,
    );
  }

  // 5 bis. Léger mouvement de 5 points sur la poignée p2 d'un mur choisi.
  v = await preparer([PIECE, LONG]);
  await choisir([LONG.id]);
  v = await vue();
  ferme = !(await panneau());
  const [px2, py2] = ecran(v, LONG.p2);
  if (doigt) {
    await geste([
      [px2, py2],
      [px2 + 3, py2 + 1],
      [px2 + 4, py2 - 3],
      [px2 + 5, py2],
    ]);
    m = await lireElement(LONG.id);
    verifier(
      `${qui} tremblement de 5 points sur le bout d’un mur choisi : le bout ne bouge pas, le panneau de droite s’ouvre`,
      ferme && egal(m, LONG) && (await panneau()),
      `panneau fermé avant ${ferme}, ouvert après ${await panneau()}, p2 déplacé de ${arrondi(ecartPoints(m.p2, LONG.p2) * v.k)} points`,
    );
  } else {
    await geste([
      [px2, py2],
      [px2 + 2, py2],
      [px2 + 5, py2],
    ]);
    m = await lireElement(LONG.id);
    const d2 = (m.p2.x - LONG.p2.x) * v.k;
    verifier(
      `${qui} glisser le bout d’un mur choisi de 5 points allonge le mur de 5 points (p1 ne bouge pas)`,
      ferme && Math.abs(d2 - 5) < 1 && Math.abs((m.p2.y - LONG.p2.y) * v.k) < 1 && ecartPoints(m.p1, LONG.p1) < 1e-6,
      `p2 déplacé de ${arrondi(d2)} points`,
    );
  }

  // 6. Toucher sans mouvement au milieu d'un mur déjà choisi.
  v = await preparer([PIECE, LONG]);
  await choisir([LONG.id]);
  v = await vue();
  ferme = !(await panneau());
  [mx, my] = ecran(v, { x: 0, y: 1500 });
  await geste([[mx, my]]);
  m = await lireElement(LONG.id);
  verifier(
    `${qui} ${doigt ? 'toucher' : 'clic'} sans mouvement sur un mur choisi : le panneau de droite s’ouvre, le mur ne bouge pas`,
    ferme && (await panneau()) && egal(m, LONG) && egal(await lireChoix(), [LONG.id]),
    `panneau fermé avant ${ferme}, ouvert après ${await panneau()}`,
  );

  await contexte.close();
}

try {
  await essayer(false);
  await essayer(true);
} catch (e) {
  verifier('essai sans plantage', false, String(e?.message ?? e).split('\n')[0]);
} finally {
  verifier('aucune erreur dans la page', erreurs.length === 0, erreurs.join(' | '));
  await navigateur.close();
  await serveur.close();
  console.log(echecs ? `${echecs} échec(s) sur ${etape}.` : `Tout est bon (${etape} vérifications).`);
  process.exit(echecs ? 1 : 0);
}
