// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Tremblement réel d'un film pendant ses mouvements de caméra : glissement global entre images voisines (petits blocs), et ce qui n'est pas lisse.
import { spawn } from 'child_process';
const [, , film, de, duree] = process.argv;
const [W, H] = [1920, 1080];
const p = spawn('C:/outils/ffmpeg/ffmpeg.exe', [
  '-loglevel',
  'error',
  '-ss',
  de,
  '-t',
  duree,
  '-i',
  film,
  '-f',
  'rawvideo',
  '-pix_fmt',
  'gray',
  '-',
]);
let buf = [],
  n = 0;
const im = [];
for await (const c of p.stdout) {
  buf.push(c);
  n += c.length;
  while (n >= W * H) {
    const b = Buffer.concat(buf);
    im.push(b.subarray(0, W * H));
    buf = [b.subarray(W * H)];
    n -= W * H;
  }
}
// Lucas-Kanade : bloc central gauche et droit
const blocs = [
  [300, 300],
  [300, 600],
  [900, 300],
  [900, 600],
  [1300, 300],
  [1300, 600],
];
const B = 240;
const mouv = (a, b, x, y) => {
  let sxx = 0,
    sxy = 0,
    syy = 0,
    sxt = 0,
    syt = 0;
  for (let j = y; j < y + B; j++)
    for (let i = x; i < x + B; i++) {
      const k = j * W + i;
      const gx = (a[k + 1] - a[k - 1] + (b[k + 1] - b[k - 1])) / 4,
        gy = (a[k + W] - a[k - W] + (b[k + W] - b[k - W])) / 4,
        t = b[k] - a[k];
      sxx += gx * gx;
      sxy += gx * gy;
      syy += gy * gy;
      sxt += gx * t;
      syt += gy * t;
    }
  const d = sxx * syy - sxy * sxy;
  return d < 1e6 ? [NaN, NaN] : [-(syy * sxt - sxy * syt) / d, -(sxx * syt - sxy * sxt) / d];
};
const h = [];
for (const [x, y] of blocs) {
  const s = [];
  for (let i = 1; i < im.length; i++) s.push(mouv(im[i - 1], im[i], x, y));
  for (let i = 1; i < s.length - 1; i++) {
    for (const q of [0, 1]) {
      const v = [s[i - 1][q], s[i][q], s[i + 1][q]];
      if (v.some(isNaN) || v.some((z) => Math.abs(z) > 1.5 || Math.abs(z) < 0.02)) continue;
      h.push(Math.abs(v[1] - (v[0] + v[2]) / 2));
    }
  }
}
h.sort((a, b) => a - b);
console.log(
  film.split('/').at(-2) + '/' + film.split('/').at(-1),
  `${im.length} images, ${h.length} mesures : saut moyen ${Math.sqrt(h.reduce((a, b) => a + b * b, 0) / h.length).toFixed(3)}, 95 sur 100 sous ${h[Math.floor(h.length * 0.95)]?.toFixed(3)}`,
);
//   node outils/tutos/trembler.mjs film.mp4 début durée   (ancienne caméra : 0,76 ; nouvelle : 0,07)
