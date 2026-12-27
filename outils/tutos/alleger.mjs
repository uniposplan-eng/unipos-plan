// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Copies légères des vidéos (moins de 10 Mo chacune) pour l'envoi sur YouTube par le navigateur intégré, qui
// n'accepte pas plus : image en AV1 en deux passes, voix en Opus (24/12/2026, comparé image par image : la différence
// ne se voit pas). Rangées dans publication/videos/.envoi/<langue>/, une déjà faite et plus récente est gardée.
//   node outils/tutos/alleger.mjs fr nl de            (--envers : de la dernière à la première, pour aller à deux)
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const FFMPEG = 'C:/outils/ffmpeg/ffmpeg.exe';
const D = 'C:/ProjetRGIE/publication/videos';
const LIMITE = 9_700_000;
const lancer = (...a) => spawnSync(FFMPEG, ['-hide_banner', ...a], { encoding: 'utf8', cwd: `${D}/.envoi`, maxBuffer: 1e8 }).stderr;

const envers = process.argv.includes('--envers');
for (const l of process.argv.slice(2).filter((a) => !a.startsWith('--'))) {
  const ici = l === 'fr' ? D : `${D}/${l}`;
  fs.mkdirSync(`${D}/.envoi/${l}`, { recursive: true });
  const films = fs.readdirSync(ici).filter((x) => /^\d\d-.*\.mp4$/.test(x));
  for (const f of envers ? films.reverse() : films) {
    const [de, vers] = [path.join(ici, f), `${D}/.envoi/${l}/${f}`];
    if (fs.existsSync(vers) && fs.statSync(vers).mtimeMs > fs.statSync(de).mtimeMs) continue;
    const [, h, m, s] = /Duration: (\d+):(\d+):([\d.]+)/.exec(lancer('-i', de));
    const duree = h * 3600 + m * 60 + Number(s);
    let debit = Math.floor((LIMITE * 8 * 0.985) / duree / 1000) - 58;
    for (let essai = 0; essai < 3; essai++, debit = Math.floor(debit * 0.95)) {
      const passe = (n, ...fin) =>
        lancer(
          ...`-y -loglevel error -i|${de}|-map|0:v|-map|0:a|-c:v libaom-av1 -cpu-used 6 -row-mt 1 -tiles 2x1 -b:v ${debit}k -g 300 -threads 4 -pass ${n}`
            .replace(/\|/g, '\u0001')
            .split(/[ \u0001]/),
          ...['-passlogfile', `passe-${process.pid}`, ...fin],
        );
      passe(1, '-an', '-f', 'null', '-');
      const provisoire = `${D}/.envoi/.${process.pid}-en-cours.mp4`;
      const erreur = passe(2, '-c:a', 'libopus', '-b:a', '56k', '-movflags', '+faststart', provisoire);
      const taille = fs.statSync(provisoire).size;
      if (erreur.trim() && !taille) throw new Error(`${f} : ${erreur.slice(0, 300)}`);
      if (taille > LIMITE + 200_000) continue;
      fs.renameSync(provisoire, vers);
      console.log(`${new Date().toTimeString().slice(0, 5)} ${l} ${f} : ${(taille / 1e6).toFixed(1)} Mo, image ${debit} kb/s`);
      break;
    }
  }
}
