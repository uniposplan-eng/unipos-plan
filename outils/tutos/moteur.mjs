// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Moteur des vidéos d'explication : le vrai programme, une souris, une caméra douce, des flèches et des bulles,
// calés sur la voix. Temps simulé, image par image ; une image qui ne change pas est seulement répétée.
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createServer } from 'vite';
import { ecrit, fichierDe } from './voix.mjs';
import { cadrer, ECHELLE } from './cadrer.mjs';
import { gestes } from './gestes.mjs';

export const FFMPEG = 'C:/outils/ffmpeg/ffmpeg.exe';
const [L, H] = [1600, 900];
const FPS = 30;
/** La voix un peu plus posée que d'origine : on explique, on ne récite pas. */
const POSEE = 0.93;

/** Les textes ajoutés à la description, par langue. */
const PIED = {
  fr: [
    'Chapitres :',
    'Début',
    'UniPos Plan est gratuit et libre (AGPLv3)',
    'La maison de Monsieur Dupont est inventée.',
    'Voix de synthèse',
  ],
  nl: ['Hoofdstukken:', 'Begin', 'UniPos Plan is gratis en vrij (AGPLv3)', 'Het huis van meneer Dupont is verzonnen.', 'Synthetische stem'],
  de: [
    'Kapitel:',
    'Anfang',
    'UniPos Plan ist kostenlos und frei (AGPLv3)',
    'Das Haus von Herrn Dupont ist erfunden.',
    'Synthetische Stimme',
  ],
};

/** Durée d'un son WAV (s). */
export function dureeDe(f) {
  const b = fs.readFileSync(f);
  let i = 12;
  let debit = 0;
  while (i < b.length) {
    const n = b.readUInt32LE(i + 4);
    const id = b.toString('ascii', i, i + 4);
    if (id === 'fmt ') debit = b.readUInt32LE(i + 16);
    if (id === 'data') return Math.min(n, b.length - i - 8) / debit;
    i += 8 + n + (n % 2);
  }
  throw new Error(`son illisible : ${f}`);
}

/**
 * Tourne une vidéo. `scenario(o)` reçoit la main : parle, clic, fleche, bulle…
 * options : dossier (sortie), nom, titre, exemple (fichier .unipos), rapide (pas d'image, pour vérifier les gestes),
 * largeur (la vue la plus serrée permise, sur 1600 : « tu zoomes de trop », sa remarque du 25/12/2026).
 */
export async function tourner({ nom, titre, dossier, langue = 'fr', rapide = false, montrer = [], largeur = 1000 }, scenario) {
  const rang = ['fr', 'nl', 'de'].indexOf(langue);
  fs.mkdirSync(dossier, { recursive: true });
  const serveur = await createServer({
    root: process.cwd(),
    logLevel: 'error',
    cacheDir: `node_modules/.vite-tuto-${rang ? langue : ''}${nom.slice(0, 2)}`,
    server: { port: 1500 + 20 * rang + Number(nom.slice(0, 2)), strictPort: false, hmr: false, watch: null },
    optimizeDeps: { include: ['onnxruntime-web/wasm', '@huggingface/tokenizers'] },
  });
  await serveur.listen();
  const nav = await (await import('../navigateur-essai.mjs')).lancerNavigateur();
  const contexte = await nav.newContext({ viewport: { width: L, height: H }, acceptDownloads: true });
  const page = await contexte.newPage();
  page.setDefaultTimeout(6000);
  const erreurs = [];
  page.on('pageerror', (e) => erreurs.push(e.message.split('\n')[0]));
  page.on('dialog', (d) => void d.accept());
  await page.addInitScript((langue) => {
    localStorage.setItem('unipos-plan.langue', langue);
    localStorage.setItem('unipos-plan.rappel-materiel-jamais', 'oui');
    localStorage.setItem('unipos-plan.a-l-essai', 'rien');
    delete window.showSaveFilePicker;
    delete window.showOpenFilePicker;
  }, langue);
  await page.goto(serveur.resolvedUrls.local[0], { waitUntil: 'networkidle', timeout: 60000 });
  await page.evaluate(() => {
    const s = document.createElement('div');
    s.id = 't-souris';
    s.style.cssText = 'position:fixed;left:0;top:0;z-index:2147483647;pointer-events:none;transform-origin:3px 3px';
    s.innerHTML =
      '<svg width="26" height="34" viewBox="0 0 26 34"><path d="M3 2v24l6-5.6 4 9.2 4.4-2-4-9H22z" fill="#fff" stroke="#111" stroke-width="1.6" stroke-linejoin="round"/></svg>';
    const c = document.createElement('div');
    c.id = 't-couche';
    c.style.cssText = 'position:fixed;inset:0;z-index:2147483646;pointer-events:none;overflow:hidden';
    document.body.append(c, s);
  });
  /** Le multifilaire est encore à l'essai chez l'auteur : il ne doit jamais se voir. */
  const sansMultifilaire = async () => {
    if (
      await page
        .getByText(/multifil|meerdraad|mehrstrich/i)
        .filter({ visible: true })
        .count()
    )
      throw new Error('le multifilaire se voit');
  };
  await sansMultifilaire();
  const cdp = await contexte.newCDPSession(page);

  // ----- Le film : une suite d'images, chacune avec sa durée ------------------------------------------------
  const muet = path.join(dossier, `.${nom}-muet.mp4`);
  // Les photos de l'écran, l'une après l'autre, et la vue de chaque image du film (cadrer.mjs les réunit à la fin).
  const photos = path.join(os.tmpdir(), `unipos-video-${langue}-${nom}-${process.pid}.mjpeg`);
  const film = rapide ? null : fs.createWriteStream(photos);
  const vues = [];
  let prises = 0;
  let images = 0;
  let derniere = null;
  let sale = true;
  const souris = { x: 820, y: 470, appui: 0 };
  const camera = { x: L / 2, y: H / 2, l: L, vx: 0, vy: 0, vl: 0, cx: L / 2, cy: H / 2, cl: L };
  const marques = [];
  const maintenant = () => images / FPS;
  const bouge = () => camera.l !== camera.cl || camera.x !== camera.cx || camera.y !== camera.cy;
  const suivre = (axe, but) => {
    const [w, dt, v] = [3, 1 / FPS, `v${axe}`];
    camera[v] += (w * w * (but - camera[axe]) - 2 * w * camera[v]) * dt;
    camera[axe] += camera[v] * dt;
  };
  async function image() {
    const dessin = marques.some((m) => m.force !== m.but);
    const enCours = bouge() || dessin;
    if (enCours) {
      suivre('l', camera.cl);
      suivre('x', camera.cx);
      suivre('y', camera.cy);
      // Presque arrivée et presque arrêtée : posée exactement (image nette).
      const pres = (axe) => Math.abs(camera[axe] - camera[`c${axe}`]) < 0.05 && Math.abs(camera[`v${axe}`]) < 0.3;
      if (pres('l') && pres('x') && pres('y')) for (const a of ['l', 'x', 'y']) ((camera[a] = camera[`c${a}`]), (camera[`v${a}`] = 0));
      for (const m of [...marques]) {
        m.force = m.but > m.force ? Math.min(1, m.force + 1 / (0.3 * FPS)) : Math.max(0, m.force - 1 / (0.22 * FPS));
        if (!m.but && !m.force) marques.splice(marques.indexOf(m), 1);
      }
    }
    images++;
    if (rapide) return;
    // La caméra seule qui bouge ne redessine rien : la même photo sert.
    if (dessin || sale || !derniere) {
      // L'image se prend dans la page entière : ajouter ce qui a déjà défilé (page de la légende).
      const [dx, dy] = await page.evaluate(
        ([s, m]) => {
          document.getElementById('t-souris').style.transform = `translate(${s.x}px,${s.y}px) scale(${1 - 0.16 * s.appui})`;
          document.getElementById('t-couche').innerHTML = m;
          return [window.scrollX, window.scrollY];
        },
        [souris, marques.map((m) => m.dessin(m.force * m.force * (3 - 2 * m.force))).join('')],
      );
      const r = await cdp.send('Page.captureScreenshot', {
        format: 'jpeg',
        quality: 95,
        optimizeForSpeed: true,
        captureBeyondViewport: false,
        clip: { x: dx, y: dy, width: L, height: H, scale: ECHELLE },
      });
      const prise = Buffer.from(r.data, 'base64');
      sale = false;
      if (!derniere?.equals(prise)) {
        derniere = prise;
        prises++;
        if (!film.write(prise)) await once(film, 'drain');
      }
    }
    const l = Math.min(L, camera.l);
    const h = (l * H) / L;
    vues.push({
      x: Math.max(l / 2, Math.min(L - l / 2, camera.x)),
      y: Math.max(h / 2, Math.min(H - h / 2, camera.y)),
      l,
      photo: prises - 1,
    });
  }
  /** Laisse passer du temps ; l'écran est regardé quatre fois par seconde, au cas où le programme bouge seul. */
  const attendre = async (s) => {
    for (let i = 0, n = Math.max(1, Math.round(s * FPS)); i < n; i++) {
      if (i % 8 === 0) sale = true;
      await image();
    }
  };

  // ----- La voix --------------------------------------------------------------------------------------------
  const sons = [];
  let fin = 0;
  /** Dit la phrase, fait les gestes pendant ce temps, et attend la fin de la phrase. */
  async function parle(texte, gestes, pause = 0.7) {
    const f = fichierDe(texte, langue);
    const prete = fs.existsSync(f);
    if (!prete && !rapide) throw new Error(`voix pas faite : ${texte}`);
    if (maintenant() < fin) await attendre(fin - maintenant());
    if (nouveau) await attendre(0.7);
    nouveau = false;
    const debut = maintenant();
    const d = prete ? dureeDe(f) / POSEE : texte.length / 18;
    sons.push({ f, debut, d, texte });
    fin = debut + d;
    if (typeof gestes === 'function') {
      await attendre(0.25);
      await gestes();
    }
    if (maintenant() < fin + pause) await attendre(fin + pause - maintenant());
  }
  const chapitres = [];
  let nouveau = false;
  const chapitre = (t) => {
    chapitres.push([maintenant(), t]);
    nouveau = true;
  };

  // ----- Trouver, viser, montrer ----------------------------------------------------------------------------
  const bouton = (n, dans = page) => dans.getByRole('button', { name: n, exact: true }).first();
  const cibleDe = (c) => (typeof c === 'string' ? bouton(c) : c);
  /** Rectangle à l'écran d'un bouton (par son nom), d'un élément, ou [x, y] ou [x, y, l, h]. */
  const zone = async (c) => {
    c = await c;
    if (Array.isArray(c)) return { x: c[0], y: c[1], width: c[2] ?? 0, height: c[3] ?? 0 };
    const e = cibleDe(c);
    await e.waitFor({ state: 'visible' });
    await e.scrollIntoViewIfNeeded();
    return e.boundingBox();
  };
  const borner = (v, a, b) => Math.max(a, Math.min(b, v));
  /** Rapproche l'image ; `l` : largeur de l'écran montrée (1600 = tout). */
  const zoom = async (c, l = 900) => {
    const z = await zone(c);
    // Jamais trop serré, et ce qui est montré tient en entier dans l'image.
    const entier = Math.max(z.width, (z.height * L) / H) * 1.12;
    l = Math.max(l, largeur, entier <= 1350 ? entier : 0);
    const h = (l * H) / L;
    // Arrêtée juste sur un point de la photo : le texte reste net.
    const juste = (v, demi) => Math.round((v - demi) * ECHELLE) / ECHELLE + demi;
    Object.assign(camera, {
      cl: l,
      cx: borner(juste(z.x + z.width / 2, l / 2), l / 2, L - l / 2),
      cy: borner(juste(z.y + z.height / 2, h / 2), h / 2, H - h / 2),
    });
  };
  const large = () => Object.assign(camera, { cl: L, cx: L / 2, cy: H / 2 });
  /**
   * Ce qu'on montre ou touche reste toujours dans l'image : si c'est hors de la vue rapprochée, la caméra s'écarte
   * d'abord (la souris ou la caméra posée sortait de l'image, vidéos 11, 16 et 17, sa remarque du 25/12/2026).
   */
  const garderEnVue = async (z, marge = 45) => {
    if (camera.cl > L - 1) return;
    // Seulement la partie visible à l'écran (le bas du cartouche dépasse de la fenêtre).
    const [x0, y0] = [borner(z.x, 0, L), borner(z.y, 0, H)];
    z = { x: x0, y: y0, width: borner(z.x + z.width, 0, L) - x0, height: borner(z.y + z.height, 0, H) - y0 };
    const h = (camera.cl * H) / L;
    const v = { g: camera.cx - camera.cl / 2, d: camera.cx + camera.cl / 2, h: camera.cy - h / 2, b: camera.cy + h / 2 };
    // Le bord de l'écran n'a pas besoin de marge.
    const bon =
      z.x >= (v.g < 2 ? -1 : v.g + marge) &&
      z.x + z.width <= (v.d > L - 2 ? L + 1 : v.d - marge) &&
      z.y >= (v.h < 2 ? -1 : v.h + marge) &&
      z.y + z.height <= (v.b > H - 2 ? H + 1 : v.b - marge);
    if (bon) return;
    if (rapide) console.log(`  ${maintenant().toFixed(0)} s : vue élargie (${sons.at(-1)?.texte.slice(0, 60)})`);
    const [x1, y1] = [Math.min(souris.x, z.x), Math.min(souris.y, z.y)];
    const [x2, y2] = [Math.max(souris.x, z.x + z.width), Math.max(souris.y, z.y + z.height)];
    const l = Math.max(largeur, (x2 - x1) * 1.3, ((y2 - y1) * 1.3 * L) / H);
    if (l > 1300) large();
    else await zoom([x1, y1, x2 - x1, y2 - y1], l);
    await attendre(0.6);
  };
  const poser = (dessin) => {
    const m = { force: 0, but: 1, dessin };
    marques.push(m);
    return m;
  };
  const BLEU = '#1d4ed8';
  /** Cadre arrondi autour de quelque chose. */
  const cadre = async (c, marge = 5) => {
    const z = await zone(c);
    await garderEnVue(z, 12);
    return poser(
      (f) =>
        `<div style="position:absolute;left:${z.x - marge}px;top:${z.y - marge}px;width:${z.width + 2 * marge}px;height:${z.height + 2 * marge}px;border:3px solid ${BLEU};border-radius:10px;box-sizing:border-box;opacity:${f};transform:scale(${1.12 - 0.12 * f});box-shadow:0 0 0 4px rgba(29,78,216,.18)"></div>`,
    );
  };
  /** Bulle avec sa flèche vers la cible. `ou` : haut, bas, gauche, droite (place de la bulle). */
  const bulle = async (c, texte, ou = 'bas', loin = 70) => {
    const z = await zone(c);
    await garderEnVue(z);
    const taille = camera.cl / L > 0.8 ? 21 : 21 * Math.max(0.62, camera.cl / L);
    const l = Math.min(420, texte.length * taille * 0.56 + 34);
    const lignes = Math.ceil((texte.length * taille * 0.56) / (l - 30));
    const h = lignes * taille * 1.32 + 20;
    const [cx, cy] = [z.x + z.width / 2, z.y + z.height / 2];
    // La bulle reste dans l'image filmée et ne couvre jamais ce qu'elle montre.
    const vue = { x: camera.cx - camera.cl / 2, y: camera.cy - (camera.cl * H) / L / 2, l: camera.cl, h: (camera.cl * H) / L };
    const but0 = { haut: [cx, z.y - 6], bas: [cx, z.y + z.height + 6], gauche: [z.x - 6, cy], droite: [z.x + z.width + 6, cy] };
    const d0 = { haut: [0, -1], bas: [0, 1], gauche: [-1, 0], droite: [1, 0] };
    const place = (o) => {
      const [b, e] = [but0[o], d0[o]];
      const x = borner(b[0] + e[0] * (loin + l / 2) - l / 2, vue.x + 10, vue.x + vue.l - l - 10);
      const y = borner(b[1] + e[1] * (loin + h / 2) - h / 2, vue.y + 10, vue.y + vue.h - h - 10);
      const couvre = x < z.x + z.width + 12 && x + l > z.x - 12 && y < z.y + z.height + 12 && y + h > z.y - 12;
      return { x, y, but: b, d: e, couvre };
    };
    const choix = [ou, 'bas', 'haut', 'droite', 'gauche'].map(place).find((p) => !p.couvre);
    if (!choix) throw new Error(`pas de place pour la bulle « ${texte} »`);
    const { x: bx, y: by, but, d } = choix;
    const depart = d[0]
      ? [d[0] > 0 ? bx : bx + l, borner(but[1], by + 14, by + h - 14)]
      : [borner(but[0], bx + 18, bx + l - 18), d[1] > 0 ? by : by + h];
    return poser((f) => {
      const [x, y] = [depart[0] + (but[0] - depart[0]) * f, depart[1] + (but[1] - depart[1]) * f];
      const a = Math.atan2(but[1] - depart[1], but[0] - depart[0]);
      const p = (r, o) => `${x - r * Math.cos(a + o)},${y - r * Math.sin(a + o)}`;
      return `<svg width="${L}" height="${H}" style="position:absolute;inset:0;opacity:${f}"><line x1="${depart[0]}" y1="${depart[1]}" x2="${x - 9 * Math.cos(a)}" y2="${y - 9 * Math.sin(a)}" stroke="${BLEU}" stroke-width="4" stroke-linecap="round"/><polygon points="${x},${y} ${p(17, 0.45)} ${p(17, -0.45)}" fill="${BLEU}"/></svg><div style="position:absolute;left:${bx}px;top:${by}px;width:${l}px;box-sizing:border-box;padding:9px 15px;background:${BLEU};color:#fff;border-radius:12px;font:600 ${taille}px/1.32 Inter,'Segoe UI',sans-serif;text-align:center;opacity:${f};box-shadow:0 6px 18px rgba(0,0,0,.22)">${texte}</div>`;
    });
  };
  /** Enlève les flèches, cadres et bulles. */
  const rien = () => marques.forEach((m) => (m.but = 0));

  // ----- La main --------------------------------------------------------------------------------------------
  let graine = 7;
  const hasard = () => ((graine = (graine * 16807) % 2147483647) / 2147483647) * 2 - 1;
  async function aller(x, y) {
    await garderEnVue({ x, y, width: 0, height: 0 });
    const [x0, y0] = [souris.x, souris.y];
    const d = Math.hypot(x - x0, y - y0);
    if (d < 1) return;
    const n = Math.max(3, Math.round((0.3 + 0.15 * Math.log2(1 + d / 28)) * FPS));
    const courbe = d * 0.06 * hasard();
    for (let i = 1; i <= n; i++) {
      const u = i / n;
      const s = u * u * u * (10 - 15 * u + 6 * u * u);
      const c = Math.sin(Math.PI * s) * courbe;
      souris.x = x0 + (x - x0) * s - ((y - y0) / d) * c;
      souris.y = y0 + (y - y0) * s + ((x - x0) / d) * c;
      await page.mouse.move(souris.x, souris.y);
      sale = true;
      await image();
    }
  }
  async function appuyer(bouton = 'left', apres = 0.35) {
    await page.mouse.down({ button: bouton });
    for (const a of [0.5, 1]) ((souris.appui = a), (sale = true), await image());
    await page.mouse.up({ button: bouton });
    for (const a of [0.5, 0]) ((souris.appui = a), (sale = true), await image());
    await page.waitForTimeout(60);
    await attendre(apres);
  }
  const survoler = async (c) => {
    const z = await zone(c);
    await aller(z.x + z.width * (0.5 + 0.1 * hasard()), z.y + z.height * (0.5 + 0.1 * hasard()));
  };
  const clic = async (c, o = {}) => {
    await survoler(c);
    await appuyer(o.droit ? 'right' : 'left', o.apres);
    if (o.double) await appuyer('left', o.apres);
  };
  const glisser = async (a, b) => {
    await aller(...a);
    await page.mouse.down();
    souris.appui = 1;
    await aller(...b);
    await page.mouse.up();
    souris.appui = 0;
    await attendre(0.35);
  };
  /** Écrit comme quelqu'un qui tape. */
  const ecrire = async (texte, vite = 0.055) => {
    for (const c of texte) {
      await page.keyboard.type(c);
      await attendre(vite * (1 + 0.5 * hasard()));
    }
    await attendre(0.2);
  };
  const remplir = async (c, texte) => {
    await clic(c, { apres: 0.1 });
    await page.keyboard.press('Control+a');
    await ecrire(texte);
  };
  const touche = async (k, apres = 0.3) => {
    await page.keyboard.press(k);
    await attendre(apres);
  };
  /** Choix dans une liste déroulante : la liste de Windows ne se filme pas, le choix se voit dans la case. */
  const choisir = async (c, valeur) => {
    await survoler(c);
    await attendre(0.2);
    await cibleDe(await c).selectOption(valeur);
    await attendre(0.4);
  };
  const defiler = async (c, dy) => {
    await survoler(c);
    // Page entière (légende) : la molette bouge entre le calcul et la photo, l'image tressaute ; avancer d'un pas exact.
    const entiere = await page.evaluate(() => document.documentElement.scrollHeight > window.innerHeight + 5);
    for (let i = 0; i < (entiere ? 30 : 12); i++) {
      if (entiere) await page.evaluate((y) => window.scrollBy({ top: y, behavior: 'instant' }), dy / 30);
      else await page.mouse.wheel(0, dy / 12);
      await attendre(entiere ? 1 / FPS : 0.05);
    }
  };
  /** Ouvre un dossier (exemple inventé des guides ou nouveau). */
  const ouvrir = async (fichier, onglet) => {
    const texte = fichier && fs.readFileSync(fichier, 'utf8');
    await page.evaluate(
      async ([texte, onglet]) => {
        const etat = await import('/src/editeur/etat.ts');
        const { nouveauDocument } = await import('/src/modele/document.ts');
        const { lireTexte } = await import('/src/modele/fichier.ts');
        etat.ouvrirDocument(texte ? lireTexte(texte).document : nouveauDocument(), null);
        if (onglet) etat.changerOnglet(onglet);
      },
      [texte, onglet],
    );
    await page.waitForTimeout(400);
    await sansMultifilaire();
    sale = true;
  };
  /** Garde le dossier obtenu : la vidéo suivante repart de là. */
  const sauver = async (n) => {
    const texte = await page.evaluate(async () => {
      const { versTexte } = await import('/src/modele/fichier.ts');
      return versTexte((await import('/src/editeur/etat.ts')).lireEtat().document);
    });
    fs.mkdirSync(path.join(dossier, '.dossiers'), { recursive: true });
    fs.writeFileSync(path.join(dossier, '.dossiers', `${n}.unipos`), texte);
  };
  const suite = (n) => path.join(dossier, '.dossiers', `${n}.unipos`);
  const photo = async (n) => {
    await page.screenshot({ path: path.join(dossier, `.controle-${nom.slice(0, 2)}-${n}.png`) });
  };
  /** Vérifie que ce qu'on vient de dire est vrai à l'écran. */
  const verifier = async (quoi, vrai) => {
    const v = typeof vrai === 'function' ? await page.evaluate(vrai) : vrai;
    if (!v) throw new Error(`pas vrai à l'écran : ${quoi}`);
  };

  const mots = {
    fr: { fermer: 'Fermer la bibliothèque', toutVoir: 'Tout voir' },
    nl: { fermer: 'De bibliotheek sluiten', toutVoir: 'Alles zien' },
    de: { fermer: 'Bibliothek schließen', toutVoir: 'Alles zeigen' },
  }[langue];
  const o = {
    mots,
    langue,
    page,
    bouton,
    zone,
    parle,
    chapitre,
    attendre,
    zoom,
    large,
    cadre,
    bulle,
    rien,
    aller,
    clic,
    survoler,
    glisser,
    ecrire,
    remplir,
    touche,
    choisir,
    defiler,
    ouvrir,
    sauver,
    suite,
    photo,
    verifier,
    ici: () => [souris.x, souris.y],
  };
  Object.assign(o, gestes(o));
  let rate = null;
  try {
    await attendre(0.5);
    await scenario(o);
    if (maintenant() < fin) await attendre(fin - maintenant());
    await attendre(1);
  } catch (e) {
    rate = e;
    await page.screenshot({ path: path.join(dossier, `.erreur-${nom}.png`) });
  }
  const total = maintenant();
  if (film) {
    film.end();
    await once(film, 'close');
  }
  await nav.close();
  await serveur.close();
  const mn = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  if (rate) {
    fs.rmSync(photos, { force: true });
    console.log(
      `RATÉ ${nom} à ${mn(total)} après « ${sons.at(-1)?.texte ?? 'le début'} » : ${rate.message.split('\n').slice(0, 3).join(' ')}`,
    );
    return false;
  }
  if (erreurs.length) console.log(`erreurs dans la page : ${erreurs.join(' | ')}`);
  console.log(`${nom} : ${mn(total)}, ${sons.length} phrases, gestes bons`);
  if (rapide) return !erreurs.length;
  await cadrer({ ffmpeg: FFMPEG, photos, vues, ips: FPS, sortie: muet });
  fs.rmSync(photos);

  // ----- Son, sous-titres, chapitres ------------------------------------------------------------------------
  const sr = 24000;
  const piste = new Float32Array(Math.ceil(total * sr) + sr);
  // La même voix, un peu plus lente, sans changer sa hauteur.
  const pose = (f) => {
    const x = spawnSync(
      FFMPEG,
      ['-loglevel', 'error', '-i', f, '-af', `atempo=${POSEE}`, '-f', 's16le', '-ar', String(sr), '-ac', '1', '-'],
      { maxBuffer: 1e8 },
    );
    return x.stdout;
  };
  for (const s of sons) {
    const b = pose(s.f);
    const deb = Math.round(s.debut * sr);
    for (let k = 0; 2 * k + 1 < b.length; k++) piste[deb + k] += b.readInt16LE(2 * k) / 32768;
  }
  const pcm = path.join(dossier, `.${nom}.f32`);
  fs.writeFileSync(pcm, Buffer.from(piste.buffer));
  const sortie = path.join(dossier, `${nom}.mp4`);
  const f = spawn(
    FFMPEG,
    [
      '-y',
      '-loglevel',
      'error',
      '-i',
      muet,
      '-f',
      'f32le',
      '-ar',
      String(sr),
      '-ac',
      '1',
      '-i',
      pcm,
      '-map',
      '0:v',
      '-map',
      '1:a',
      '-c:v',
      'copy',
      '-af',
      'highpass=f=70,loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000',
      '-c:a',
      'aac',
      '-b:a',
      '160k',
      '-shortest',
      '-movflags',
      '+faststart',
      sortie,
    ],
    { stdio: 'inherit' },
  );
  const [code] = await once(f, 'close');
  const h = (s) => new Date(s * 1000).toISOString().slice(11, 23).replace('.', ',');
  fs.writeFileSync(
    path.join(dossier, `${nom}.srt`),
    sons.map((s, i) => `${i + 1}\n${h(s.debut)} --> ${h(s.debut + s.d + 0.2)}\n${ecrit(s.texte)}\n`).join('\n'),
  );
  fs.writeFileSync(
    path.join(dossier, `${nom}.txt`),
    `${titre}\n\n${montrer.join('\n')}\n\n${PIED[langue][0]}\n${[[0, PIED[langue][1]], ...chapitres.filter(([t]) => t > 5)].map(([t, n]) => `${mn(t)} ${n}`).join('\n')}\n\n${PIED[langue][2]}${rang ? '' : ' '}: https://uniposplan-eng.github.io/\n${PIED[langue][3]}\n${PIED[langue][4]}${rang ? '' : ' '}: Pocket TTS, Kyutai (CC BY 4.0).\n`,
  );
  if (!code) for (const x of [muet, pcm]) fs.rmSync(x);
  return !code && !erreurs.length;
}
