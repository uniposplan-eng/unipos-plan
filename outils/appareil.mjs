// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Relie un essai au programme installé sur l'appareil Android branché en USB (débogage USB
// autorisé) : la page du programme est pilotée comme dans un navigateur (Playwright, par le
// débogage de la page d'Android). Utilisé par les essais lancés avec --appareil.
// NAVIGATEUR=1280x800 devant un essai d'appareil : tablette simulée dans Chromium sur le PC (écran
// tactile, doigt par les mêmes événements), quand l'appareil n'est pas disponible (16/11/2026 :
// tablette verrouillée, et Playwright ne se relie pas à la WebView des émulateurs).

import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright';

export const ADB = 'C:\\Android\\sdk\\platform-tools\\adb.exe';
export const PAQUET = 'be.uniposplan.app';

/** Numéro de série du premier appareil branché et autorisé (ou celui demandé, ou APPAREIL=emulator-5554 devant la commande). */
export function serieAppareil(voulu = process.env.APPAREIL) {
  if (process.env.NAVIGATEUR) return 'navigateur';
  const liste = execFileSync(ADB, ['devices'], { encoding: 'utf8', timeout: 300000 })
    .split('\n')
    .slice(1)
    .map((l) => l.trim().split(/\s+/))
    .filter(([, e]) => e === 'device')
    .map(([id]) => id);
  return voulu && liste.includes(voulu) ? voulu : liste[0];
}

/**
 * Règle du 18/11/2026 (demande de l'auteur, après un essai bloqué 1 h 30 sur la tablette) : une
 * question posée à l'appareil sans réponse au bout de ATTENTE_MAX (2 min) arrête l'essai avec un
 * message, au lieu d'attendre sans fin (Playwright n'a pas de limite de temps sur page.evaluate). Le
 * lanceur d'essais (outils/lancer-essais.mjs) recommence alors l'essai une fois.
 */
export const ATTENTE_MAX = Number(process.env.ATTENTE_MAX ?? 120000);
/** Limite de temps sur une méthode d'un objet (page.evaluate, cdp.send…). */
function limiter(objet, methode, quoi) {
  if (!objet?.[methode] || objet[`__limite_${methode}`]) return objet;
  const appel = objet[methode].bind(objet);
  objet[methode] = (...a) => {
    let minuterie;
    const limite = new Promise((_, refus) => {
      minuterie = setTimeout(
        () => refus(new Error(`pas de réponse de l’appareil depuis ${Math.round(ATTENTE_MAX / 1000)} s (${quoi} abandonné)`)),
        ATTENTE_MAX,
      );
    });
    return Promise.race([appel(...a), limite]).finally(() => clearTimeout(minuterie));
  };
  objet[`__limite_${methode}`] = true;
  return objet;
}
/** Questions à la page du programme (page.evaluate, page.waitForFunction sans limite). */
export function limiterAttente(page) {
  limiter(page, 'evaluate', 'question');
  // Chaque liaison de gestes ouverte depuis cette page (essais au doigt) est limitée elle aussi.
  const contexte = page?.context?.();
  if (contexte && !contexte.__limite) {
    const ouvrir = contexte.newCDPSession.bind(contexte);
    contexte.newCDPSession = async (...a) => limiterGestes(await ouvrir(...a));
    contexte.__limite = true;
  }
  return page;
}
/** Gestes envoyés par la liaison de débogage (doigt, stylet) : cdp.send. */
export function limiterGestes(cdp) {
  return limiter(cdp, 'send', 'geste');
}

/**
 * Lance (ou relance) le programme sur l'appareil, en français ou dans la langue donnée, et
 * renvoie { nav, page, adb }. `port` : port du PC utilisé pour la liaison.
 */
/** Tablette simulée dans Chromium : la page du programme servie par Vite, écran tactile. */
async function relierNavigateur(langue) {
  const { createServer } = await import('vite');
  const path = await import('node:path');
  const { fileURLToPath } = await import('node:url');
  const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const serveur = await createServer({ root: racine, logLevel: 'error', server: { port: 1450, strictPort: false } });
  await serveur.listen();
  const [l, h] = process.env.NAVIGATEUR.split('x').map(Number);
  const navigateur = await chromium.launch();
  const contexte = await navigateur.newContext({
    viewport: { width: l || 1280, height: h || 800 },
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 2,
  });
  const page = await contexte.newPage();
  await page.goto(serveur.resolvedUrls.local[0], { waitUntil: 'networkidle' });
  await page.waitForSelector('nav.onglets-principaux', { timeout: 30000 });
  if (langue && langue !== 'fr') {
    await page.evaluate((x) => localStorage.setItem('unipos-plan.langue', x), langue);
    await page.reload();
    await page.waitForSelector('nav.onglets-principaux', { timeout: 20000 });
  }
  const nav = {
    close: async () => {
      await navigateur.close();
      await serveur.close();
    },
    contexts: () => [contexte],
  };
  return { nav, page: limiterAttente(page), adb: () => '' };
}

/**
 * Mise à jour Android (6/12/2026) : tant que rien n'est publié, GitHub répond « introuvable » et la
 * page l'écrit en erreur ; pendant les essais, il répond « rien de nouveau ».
 */
export async function sansGithub(page) {
  if (!page.route) return; // liaison simple (émulateurs, WebView plus ancienne) : pas de blocage possible
  await page
    .route('https://api.github.com/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }))
    .catch(() => {});
}

/**
 * La page vraiment à l'écran : quand Android a refait l'écran du programme, les anciennes pages restent
 * en mémoire, détachées, et la première de la liste peut être l'une d'elles (25/12/2026).
 */
async function pageAffichee(nav, port) {
  const pages = nav.contexts()[0]?.pages() ?? [];
  if (pages.length < 2) return pages[0];
  const cibles = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
  const vraie = cibles.find((c) => /"attached":true/.test(c.description ?? ''))?.id;
  for (const p of pages) {
    const cdp = await p.context().newCDPSession(p);
    const { targetInfo } = await cdp.send('Target.getTargetInfo');
    await cdp.detach().catch(() => {});
    if (targetInfo.targetId === vraie) return p;
  }
  return pages[0];
}

/** PORT_APPAREIL : un port à part quand deux appareils (tablette et émulateur) sont essayés en même temps. */
export async function relierAppareil({
  serie = serieAppareil(),
  langue = 'fr',
  port = Number(process.env.PORT_APPAREIL) || 9338,
  relancer = true,
} = {}) {
  if (process.env.NAVIGATEUR) return relierNavigateur(langue);
  if (!serie) throw new Error('aucun appareil Android branché et autorisé (adb devices)');
  const adb = (...a) => execFileSync(ADB, ['-s', serie, ...a], { encoding: 'utf8', timeout: 300000 }).trim();
  const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
  // Écran verrouillé (rabat de l'étui refermé, 1/1/2027) : la page ne bouge plus et chaque clic attendait pour rien.
  adb('shell', 'input keyevent KEYCODE_WAKEUP');
  if (/isKeyguardShowing=true/.test(adb('shell', 'dumpsys window | grep isKeyguardShowing || true')))
    throw new Error('écran de l’appareil verrouillé : le déverrouiller et laisser le rabat de l’étui ouvert');
  if (relancer) {
    adb('shell', `am force-stop ${PAQUET}`);
    await dormir(600);
    adb('shell', `monkey -p ${PAQUET} -c android.intent.category.LAUNCHER 1 > /dev/null 2>&1`);
  }
  for (let essai = 0; essai < 40; essai++) {
    await dormir(500);
    const pid = adb('shell', `pidof ${PAQUET} || true`).split(/\s+/)[0];
    if (!pid) continue;
    let nav;
    try {
      adb('forward', `tcp:${port}`, `localabstract:webview_devtools_remote_${pid}`);
      let page;
      try {
        nav = await chromium.connectOverCDP(`http://127.0.0.1:${port}`, { timeout: 15000 }); // émulateur : plus lent qu'un vrai appareil
        page = await pageAffichee(nav, port);
      } catch (e) {
        // WebView plus ancienne (émulateurs) : Playwright n'y entre pas ; liaison simple (évaluer du code).
        if (!/not supported/i.test(e.message)) throw e;
        ({ nav, page } = await pageSimple(port));
      }
      if (!page) throw new Error('pas de page');
      await sansGithub(page);
      await page.waitForSelector('nav.onglets-principaux', { timeout: 30000 });
      // langue : null = ne rien changer (pour copier le stockage tel quel avant l'essai).
      if (langue && (await page.evaluate(() => localStorage.getItem('unipos-plan.langue'))) !== langue) {
        await page.evaluate((l) => localStorage.setItem('unipos-plan.langue', l), langue);
        await page.reload();
        await page.waitForSelector('nav.onglets-principaux', { timeout: 20000 });
      }
      return { nav, page: limiterAttente(page), adb };
    } catch {
      if (nav) await nav.close().catch(() => {});
    }
  }
  throw new Error('impossible de se relier au programme sur l’appareil');
}

/** Sauvegardes automatiques présentes sur l'appareil (noms de fichiers et clés). */
export async function listerSauvegardes(page) {
  return page.evaluate(() => window.__TAURI_INTERNALS__?.invoke('sauvegarde_lister') ?? []);
}

/**
 * Efface les sauvegardes automatiques faites pendant l'essai (dossiers d'essai, exemples
 * modifiés) : seulement les clés absentes de la liste d'avant. Celles de l'utilisateur restent.
 */
export async function effacerSauvegardesEssai(page, avant) {
  const connues = new Set(avant.map((s) => s.cle));
  const cles = [...new Set((await listerSauvegardes(page)).map((s) => s.cle))].filter((c) => c && !connues.has(c));
  if (!cles.length || !(await page.evaluate(() => !!window.__TAURI_INTERNALS__))) return 0;
  return page.evaluate((cles) => window.__TAURI_INTERNALS__.invoke('sauvegarde_effacer', { cles }), cles);
}

/** Tout le stockage du programme (langue, réglages d'impression, favoris…), en texte. */
export async function lireStockage(page) {
  return page.evaluate(() => JSON.stringify(Object.fromEntries(Object.entries(localStorage))));
}

/** Change la langue du programme (stockage, puis page rechargée). */
export async function changerLangue(page, langue) {
  await page.evaluate((l) => localStorage.setItem('unipos-plan.langue', l), langue);
  await page.reload();
  await page.waitForSelector('nav.onglets-principaux', { timeout: 20000 });
}

/**
 * Remet le stockage du programme tel qu'il était avant l'essai, puis recharge la page. La note de
 * reprise du moment est gardée : rechargée, la page perd le dossier ouvert, et sans elle son travail
 * pas enregistré n'était plus proposé (16/11/2026 : un dossier de l'utilisateur disparu de l'écran de la
 * tablette, resté seulement dans les sauvegardes).
 */
export async function remettreStockage(page, texte, { recharger = true } = {}) {
  await page.evaluate((texte) => {
    const reprises = Object.entries(localStorage).filter(([k]) => k.startsWith('unipos-plan.reprise'));
    localStorage.clear();
    for (const [k, v] of Object.entries(JSON.parse(texte))) localStorage.setItem(k, v);
    for (const [k, v] of reprises) localStorage.setItem(k, v);
  }, texte);
  // Sans rechargement (recharger: false) : le dossier ouvert de l'utilisateur reste à l'écran ; l'essai doit
  // alors avoir remis lui-même l'affichage comme avant.
  if (recharger) await page.reload({ waitUntil: 'domcontentloaded', timeout: 90000 }).catch(() => {});
}

/**
 * Le programme ouvert au premier plan sur l'appareil : quelqu'un s'en sert peut-être, avec un
 * travail pas encore enregistré, que l'essai perdrait en relançant le programme. L'essai s'arrête
 * alors, sauf avec --forcer.
 */
export function programmeEnCours(serie = serieAppareil()) {
  const devant = execFileSync(ADB, ['-s', serie, 'shell', 'dumpsys window | grep mCurrentFocus || true'], {
    encoding: 'utf8',
    timeout: 300000,
  });
  return devant.includes(PAQUET);
}

/**
 * Liaison simple à la page, sans Playwright (WebView trop ancienne pour lui, 14/11/2026) :
 * evaluate(fonction, valeur), title(), reload(), waitForSelector(sélecteur) et close().
 * Pas de « locator » : les essais qui s'en servent l'évitent quand page.simple est vrai.
 */
async function pageSimple(port) {
  const cibles = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
  const cible = cibles.find((c) => c.type === 'page') ?? cibles[0];
  const ws = new WebSocket(cible.webSocketDebuggerUrl);
  await new Promise((ok, ko) => {
    ws.onopen = ok;
    ws.onerror = () => ko(new Error('liaison simple impossible'));
  });
  let n = 0;
  const attente = new Map();
  ws.onmessage = (m) => {
    const r = JSON.parse(m.data);
    if (attente.has(r.id)) {
      attente.get(r.id)(r);
      attente.delete(r.id);
    }
  };
  const envoyer = (method, params) =>
    new Promise((ok) => {
      const id = ++n;
      attente.set(id, ok);
      ws.send(JSON.stringify({ id, method, params }));
    });
  const evaluate = async (fn, valeur) => {
    const expression = typeof fn === 'function' ? `(${fn.toString()})(${JSON.stringify(valeur)})` : fn;
    const r = await envoyer('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description ?? 'erreur dans la page');
    return r.result?.result?.value;
  };
  const page = {
    simple: true,
    evaluate,
    title: () => evaluate(() => document.title),
    reload: () => evaluate(() => location.reload()),
    on: () => {},
    async waitForSelector(s, { timeout = 30000 } = {}) {
      const fin = Date.now() + timeout;
      while (Date.now() < fin) {
        if (await evaluate((x) => !!document.querySelector(x), s).catch(() => false)) return;
        await new Promise((r) => setTimeout(r, 500));
      }
      throw new Error(`${s} absent`);
    },
  };
  return { nav: { close: async () => ws.close() }, page };
}
