// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Contrôle d'une vidéo finie, sur le film lui-même : durée, sons et images, et une planche d'images prises au milieu
// des phrases (ou aux secondes données).
//   node outils/tutos/controler.mjs 01-tour-de-l-ecran [--images=24] [--debut=0] [--langue=nl]
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { FFMPEG } from './moteur.mjs';

const nom = process.argv[2];
const opt = (n, d) => Number(process.argv.find((a) => a.startsWith(`--${n}=`))?.split('=')[1] ?? d);
const langue = process.argv.find((a) => a.startsWith('--langue='))?.slice(9);
const D = `C:/ProjetRGIE/publication/videos${langue ? `/${langue}` : ''}`;
const film = `${D}/${nom}.mp4`;
const info = spawnSync(FFMPEG, ['-hide_banner', '-i', film], { encoding: 'utf8' }).stderr;
console.log(info.match(/Duration.*|Stream.*/g).join('\n'));
const volume = spawnSync(FFMPEG, ['-hide_banner', '-i', film, '-vn', '-af', 'volumedetect', '-f', 'null', '-'], {
  encoding: 'utf8',
}).stderr;
console.log(volume.match(/(mean|max)_volume.*/g).join(' ; '));
const s = (t) => t.split(/[:,]/).reduce((x, v, i) => x + Number(v) * [3600, 60, 1, 0.001][i], 0);
const phrases = fs
  .readFileSync(`${D}/${nom}.srt`, 'utf8')
  .split('\n\n')
  .map((b) => b.trim().split('\n'))
  .filter((b) => b.length > 2)
  .map(([, t, x]) => ({ t: s(t.split(' --> ')[0]) * 0.25 + s(t.split(' --> ')[1]) * 0.75, x }));
const n = opt('images', 24);
const choisies = phrases.slice(opt('debut', 0), opt('debut', 0) + n);
const T = `${D}/.images`;
fs.rmSync(T, { recursive: true, force: true });
fs.mkdirSync(T);
choisies.forEach(({ t }, i) =>
  spawnSync(FFMPEG, [
    '-y',
    '-loglevel',
    'error',
    '-ss',
    String(t),
    '-i',
    film,
    '-frames:v',
    '1',
    '-vf',
    'scale=800:-1',
    `${T}/${String(i).padStart(3, '0')}.png`,
  ]),
);
spawnSync(FFMPEG, [
  '-y',
  '-loglevel',
  'error',
  '-i',
  `${T}/%03d.png`,
  '-vf',
  `tile=3x${Math.ceil(choisies.length / 3)}`,
  '-frames:v',
  '1',
  `${D}/.planche.png`,
]);
console.log(choisies.map((p, i) => `${i + 1 + opt('debut', 0)}. ${p.x}`).join('\n'));
fs.rmSync(T, { recursive: true });
