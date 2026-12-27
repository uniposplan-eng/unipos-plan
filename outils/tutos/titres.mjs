// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Ce qu'on remplit sur YouTube pour chaque vidéo : « Épisode 1 : … » (sa demande du 24/12/2026), description,
// catégorie (liste de lecture). Écrit publication/videos/.envoi/youtube.json et le montre.
//   node outils/tutos/titres.mjs
import fs from 'node:fs';

const D = 'C:/ProjetRGIE/publication/videos';
const MOTS = {
  fr: ['Épisode', ' : ', 'UniPos Français'],
  nl: ['Aflevering', ': ', 'UniPos Nederlands'],
  de: ['Folge', ': ', 'UniPos Deutsch'],
};
const sortie = [];
for (const [l, [mot, points, liste]] of Object.entries(MOTS)) {
  const ici = l === 'fr' ? D : `${D}/${l}`;
  for (const f of fs.readdirSync(ici).filter((x) => /^\d\d-.*\.mp4$/.test(x))) {
    const base = f.slice(0, -4);
    const [tete, ...reste] = fs.readFileSync(`${ici}/${base}.txt`, 'utf8').split('\n');
    const [, n, nom] = /^UniPos Plan, vid[ée]o (\d+) ?: (.+)$/i.exec(tete);
    const titre = `${mot} ${n}${points}${nom[0].toUpperCase()}${nom.slice(1)}`;
    if (titre.length > 100) throw new Error(`titre trop long : ${titre}`);
    sortie.push({
      langue: l,
      n: Number(n),
      titre,
      description: reste.join('\n').trim(),
      liste,
      film: `${D}/.envoi/${l}/${f}`,
      srt: `${ici}/${base}.srt`,
    });
  }
}
fs.writeFileSync(`${D}/.envoi/youtube.json`, JSON.stringify(sortie, null, 1));
for (const v of sortie) console.log(`${v.titre}   [${v.liste}]`);
