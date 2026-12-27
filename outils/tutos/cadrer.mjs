// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// La caméra des vidéos (26/12/2026, sa remarque : « quand tu zoomes, elles tremblent légèrement »). Avant, chaque
// image d'un zoom était redessinée par le navigateur à une autre taille : lettres et traits sautaient de 1 à 2 points.
// Maintenant l'écran est pris en grand, toujours à la même taille (ECHELLE), et la caméra se déplace dans cette
// photo au centième de point près. moteur.mjs écrit les photos l'une après l'autre et la liste des vues ; ici, le film.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';

/** Taille des photos : la vue la plus serrée (1000 points de large) remplit l'image de 1920 sans être agrandie. */
export const ECHELLE = 1.92;
const [LS, HS] = [3072, 1728];
const [LF, HF] = [1920, 1080];
const TAILLE_S = (LS * HS * 3) / 2;
const TAILLE_F = (LF * HF * 3) / 2;

/** Courbe de Catmull-Rom. */
const courbe = (x) => {
  x = Math.abs(x);
  return x < 1 ? 1.5 * x ** 3 - 2.5 * x ** 2 + 1 : x < 2 ? -0.5 * x ** 3 + 2.5 * x ** 2 - 4 * x + 2 : 0;
};
/** Points mélangés dans chaque sens : 4 fois le plus grand pas (1,6), plus un. */
const M = 8;
/** Pour chaque point du film : le premier des 8 points de la photo à mélanger, et leur part. */
function parts(debut, pas, n, limite) {
  const r = Math.max(1, pas);
  const [de, p] = [new Int32Array(n), new Float32Array(n * M)];
  for (let i = 0; i < n; i++) {
    const c = debut + (i + 0.5) * pas - 0.5;
    const a = Math.min(limite - M, Math.max(0, Math.ceil(c - 2 * r)));
    let s = 0;
    for (let k = 0; k < M; k++) s += p[i * M + k] = courbe((a + k - c) / r);
    for (let k = 0; k < M; k++) p[i * M + k] /= s;
    de[i] = a;
  }
  return { de, p };
}
/** Une ligne de la photo, réduite en largeur (boucle déroulée : trois fois plus vite). */
function enLargeur(src, a, de, p, t, b, lf) {
  for (let i = 0, q = 0; i < lf; i++, q += 8) {
    const d = a + de[i];
    t[b + i] =
      src[d] * p[q] +
      src[d + 1] * p[q + 1] +
      src[d + 2] * p[q + 2] +
      src[d + 3] * p[q + 3] +
      src[d + 4] * p[q + 4] +
      src[d + 5] * p[q + 5] +
      src[d + 6] * p[q + 6] +
      src[d + 7] * p[q + 7];
  }
}
/** Une ligne du film : huit lignes mélangées. */
function enHauteur(t, b, lf, p, q, dst, c) {
  const [p0, p1, p2, p3] = [p[q], p[q + 1], p[q + 2], p[q + 3]];
  const [p4, p5, p6, p7] = [p[q + 4], p[q + 5], p[q + 6], p[q + 7]];
  const [b1, b2, b3, b4] = [b + lf, b + 2 * lf, b + 3 * lf, b + 4 * lf];
  const [b5, b6, b7] = [b + 5 * lf, b + 6 * lf, b + 7 * lf];
  for (let i = 0; i < lf; i++)
    dst[c + i] =
      t[b + i] * p0 + t[b1 + i] * p1 + t[b2 + i] * p2 + t[b3 + i] * p3 + t[b4 + i] * p4 + t[b5 + i] * p5 + t[b6 + i] * p6 + t[b7 + i] * p7;
}
function plan(src, oS, ls, hs, dst, oF, lf, hf, x, y, pas) {
  const h = parts(x, pas, lf, ls);
  const v = parts(y, pas, hf, hs);
  const [y0, y1] = [v.de[0], v.de[hf - 1] + M];
  const t = new Float32Array(lf * (y1 - y0));
  for (let j = y0; j < y1; j++) enLargeur(src, oS + j * ls, h.de, h.p, t, (j - y0) * lf, lf);
  for (let j = 0; j < hf; j++) enHauteur(t, (v.de[j] - y0) * lf, lf, v.p, j * M, dst, oF + j * lf);
}
/** Une image du film : vue centrée en x, y (points de l'écran), large de l. */
export function image(src, { x, y, l }) {
  const dst = new Uint8ClampedArray(new ArrayBuffer(TAILLE_F));
  const pas = (l * ECHELLE) / LF;
  const x0 = Math.max(0, (x - l / 2) * ECHELLE);
  const y0 = Math.max(0, (y - (l * HF) / LF / 2) * ECHELLE);
  plan(src, 0, LS, HS, dst, 0, LF, HF, x0, y0, pas);
  for (const n of [0, 1])
    plan(src, LS * HS + (n * LS * HS) / 4, LS / 2, HS / 2, dst, LF * HF + (n * LF * HF) / 4, LF / 2, HF / 2, x0 / 2, y0 / 2, pas);
  return dst;
}

if (!isMainThread && workerData === 'cadrer')
  parentPort.on('message', ({ n, src, vue }) => {
    const dst = image(src, vue);
    parentPort.postMessage({ n, dst }, [dst.buffer]);
  });

/** `photos` : les photos JPEG à la suite ; `vues` : pour chaque image du film, { x, y, l, photo }. */
export async function cadrer({ ffmpeg, photos, vues, ips, sortie, aide = 3 }) {
  const couleurs = 'out_range=tv:out_color_matrix=bt709';
  const lire = spawn(
    ffmpeg,
    `-loglevel error -f mjpeg -i|${photos}|-vf scale=${LS}:${HS}:${couleurs},format=yuv420p -fps_mode passthrough -f rawvideo -`
      .split(/\|| /)
      .filter(Boolean),
    { stdio: ['ignore', 'pipe', 'inherit'] },
  );
  const ecrire = spawn(
    ffmpeg,
    `-y -loglevel error -f rawvideo -pix_fmt yuv420p -color_range tv -s ${LF}x${HF} -framerate ${ips} -i - -c:v libx264 -preset veryfast -tune animation -crf 19 -color_range tv -colorspace bt709 -color_primaries bt709 -color_trc bt709 -r ${ips}`
      .split(' ')
      .concat(sortie),
    { stdio: ['pipe', 'inherit', 'inherit'] },
  );
  const fini = once(ecrire, 'close');
  const flux = lire.stdout[Symbol.asyncIterator]();
  let reste = Buffer.alloc(0);
  const photo = async () => {
    const p = new Uint8Array(new SharedArrayBuffer(TAILLE_S));
    let n = 0;
    while (n < TAILLE_S) {
      if (!reste.length) {
        const { value, done } = await flux.next();
        if (done) throw new Error('il manque des photos');
        reste = value;
      }
      const c = reste.subarray(0, TAILLE_S - n);
      p.set(c, n);
      n += c.length;
      reste = reste.subarray(c.length);
    }
    return p;
  };
  const ouvriers = Array.from({ length: aide }, () => new Worker(new URL(import.meta.url), { workerData: 'cadrer' }));
  const libres = [...ouvriers];
  const attentes = new Map();
  let reveil = null;
  for (const o of ouvriers) {
    o.on('message', ({ n, dst }) => {
      attentes.get(n)(dst);
      attentes.delete(n);
      libres.push(o);
      reveil?.();
    });
    o.on('error', (e) => {
      throw e;
    });
  }
  const file = [];
  const vider = async () => {
    const d = await file.shift();
    if (!ecrire.stdin.write(d)) await once(ecrire.stdin, 'drain');
  };
  let [src, rang, avant, faite] = [null, -1, '', null];
  for (let n = 0; n < vues.length; n++) {
    const vue = vues[n];
    while (rang < vue.photo) {
      src = await photo();
      rang++;
    }
    const cle = JSON.stringify(vue);
    if (cle !== avant) {
      while (!libres.length) await new Promise((r) => (reveil = r));
      const o = libres.pop();
      faite = new Promise((r) => attentes.set(n, r));
      o.postMessage({ n, src, vue });
      avant = cle;
    }
    file.push(faite);
    if (file.length > 12) await vider();
  }
  while (file.length) await vider();
  ecrire.stdin.end();
  const [code] = await fini;
  for (const o of ouvriers) await o.terminate();
  lire.kill();
  if (code) throw new Error('film pas écrit');
}
