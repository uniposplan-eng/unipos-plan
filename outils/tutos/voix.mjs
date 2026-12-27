// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Vidéos d'explication : fabrique la voix de chaque phrase (parle('…')) des fichiers donnés, gardée par texte.
//   node outils/tutos/voix.mjs 01-ecran 02-document
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';

export const DOSSIER = 'C:/outils/voix/phrases';
const VOIX = 'estelle';
/** Du texte écrit au texte dit : prononciations essayées et réécoutées le 24/12/2026 (les nombres : parler.py). */
export const dire = (texte) =>
  texte
    .replace(/UniPos Plan/g, 'Uniposse Plan')
    .replace(/\bRGIE\b/g, 'R, G, I, E')
    .replace(/\bXVB\b/g, 'X V B')
    .replace(/\bVOB\b/g, 'V O B')
    .replace(/\bTGGF\b/g, 'T G G F')
    .replace(/\bEAN\b/g, 'E A N')
    .replace(/\bPDF\b/g, 'P D F')
    .replace(/\bIA\b/g, 'I A')
    .replace(/\bDXF\b/g, 'D X F')
    .replace(/\bTVA\b/g, 'T V A')
    .replace(/\bK([AM])\b/g, 'K $1')
    .replace(/\b(\d)P\b/g, '$1 P')
    .replace(/(\d)G(\d+),5/g, '$1 G $2 et demi')
    .replace(/(\d)G(\d)/g, '$1 G $2')
    .replace(/\b(\d+),5\b/g, '$1 et demi')
    .replace(/\b([KX])(A|M)?(\d+)\b/g, (_, a, b, n) => `${a} ${b ? `${b} ` : ''}${n}`)
    .replace(/\b([A-Z])(\d+)\b/g, '$1 $2')
    .replace(/(\d) mA\b/g, '$1 milliampères')
    .replace(/(\d) kW\b/g, '$1 kilowatts')
    .replace(/(\d) A\b/g, '$1 ampères')
    .replace(/(\d) V\b/g, '$1 volts')
    .replace(/ [«»] ?|« | »/g, ' ')
    .replace(/ +([,.])/g, '$1')
    .replace(/  +/g, ' ')
    .trim();
/** Voix née dans la langue (Pocket TTS, Kyutai, CC BY 4.0). */
const VOIX_DE = { fr: VOIX, nl: 'daan', de: 'juergen' };
const LETTRES = {
  nl: 'aa bee see dee ee ef gee haa ie jee kaa el em en oo pee kuu er es tee uu vee wee iks ei zet'.split(' '),
  de: 'A beh C deh eh eff geh hah I jott kah ell emm enn O peh kuh err ess teh U fau W iks Ypsilon zett'.split(' '),
};
/** Virgule dite mais pas écrite (allemand : jamais de virgule devant « und » dans une liste) : suivie d'un U+200B. */
export const ecrit = (texte) => texte.replace(/,\u200B/g, '');
/** Du texte néerlandais ou allemand écrit au texte dit : lettres épelées, unités et demis (essayé le 24/12/2026). */
function direAutre(texte, l) {
  const nl = l === 'nl';
  const lettre = (x) => LETTRES[l][x.charCodeAt(0) - 65];
  const epeler = (x) => [...x].map(lettre).join(' ');
  return texte
    .replace(/\u200B/g, '')
    .replace(/UniPos Plan/g, nl ? 'Unipos Plan' : 'UniPos Plan')
    .replace(/\bAREI\b/g, 'Arei')
    .replace(/\.trik\b/g, nl ? 'punt trik' : 'Punkt trik')
    .replace(/\.eds\b/g, nl ? 'punt ee dee es' : 'Punkt eh deh ess')
    .replace(/\bFI-/g, 'F I ')
    .replace(/\bEAN-/g, nl ? 'ee aa en-' : 'E A N-')
    .replace(/\bDXF-/g, nl ? 'dee iks ef-' : 'D X F-')
    .replace(/\bLED-/g, 'LED-')
    .replace(/(\d)G(\d)/g, (_, a, b) => `${a} ${lettre('G')} ${b}`)
    .replace(/\b1,5\b/g, nl ? 'anderhalf' : 'eins Komma fünf')
    .replace(/\b(\d+),5\b/g, nl ? '$1 en een half' : '$1 Komma fünf')
    .replace(/(\d) mA\b/g, nl ? '$1 milliampère' : '$1 Milliampere')
    .replace(/(\d) kW\b/g, nl ? '$1 kilowatt' : '$1 Kilowatt')
    .replace(/(\d) A\b/g, nl ? '$1 ampère' : '$1 Ampere')
    .replace(/(\d) V\b/g, nl ? '$1 volt' : '$1 Volt')
    .replace(/\b(XVB|VOB|TGGF|PDF|DXF|USB|RJ)\b/g, (x) => epeler(x))
    .replace(/\b([A-Z]{1,2})(\d+)\b/g, (_, a, n) => `${epeler(a)} ${n}`)
    .replace(/\b(\d)([PD])\b/g, (_, n, a) => `${n} ${lettre(a)}`)
    .replace(nl ? /(?<![\p{L}’'])[A-TV-Z](?![\p{L}’'])/gu : /(?<![\p{L}’'])[A-Z](?![\p{L}’'])/gu, (x) => lettre(x))
    .replace(/  +/g, ' ')
    .trim();
}
export const direEn = (texte, langue = 'fr') => (langue === 'fr' ? dire(texte) : direAutre(texte, langue));
export const fichierDe = (texte, langue = 'fr') =>
  `${DOSSIER}/${createHash('sha1')
    .update(`${VOIX_DE[langue]}|${direEn(texte, langue)}`)
    .digest('hex')
    .slice(0, 16)}.wav`;
/** Les phrases d'un fichier : la chaîne, telle quelle, qui suit parle( . */
export const phrasesDe = (source) =>
  [...source.matchAll(/\bparle\(\s*(`[^`]*`|'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*")/g)].map((m) => new Function(`return ${m[1]}`)());

/** Dossier des scénarios d'une langue (les traductions sont fabriquées par langue.mjs). */
export const scenariosDe = (langue) => (langue === 'fr' ? 'outils/tutos' : `outils/tutos/.${langue}`);

if (process.argv[1]?.endsWith('voix.mjs')) {
  fs.mkdirSync(DOSSIER, { recursive: true });
  const langue = process.argv.find((a) => a.startsWith('--langue='))?.slice(9) ?? 'fr';
  if (langue !== 'fr') (await import('./langue.mjs')).generer(langue);
  const noms = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  const liste = fs
    .readdirSync(scenariosDe(langue))
    .filter((f) => /^\d\d-.*\.mjs$/.test(f) && (!noms.length || noms.some((n) => f.startsWith(n))));
  const toutes = liste.flatMap((f) => phrasesDe(fs.readFileSync(path.join(scenariosDe(langue), f), 'utf8')));
  const manque = [...new Set(toutes)].filter((t) => !fs.existsSync(fichierDe(t, langue)));
  console.log(`${toutes.length} phrases, ${manque.length} à fabriquer`);
  if (process.argv.includes('--dire')) for (const t of toutes) console.log(direEn(t, langue));
  else if (manque.length) {
    const p = spawn('C:/outils/voix/env/Scripts/python.exe', [langue === 'fr' ? 'parler.py' : 'parler-langues.py', langue], {
      cwd: 'C:/outils/voix',
      env: { ...process.env, HF_HOME: 'C:/outils/voix/modeles', HF_HUB_OFFLINE: '1', PYTHONUTF8: '1' },
      stdio: ['pipe', 'pipe', 'ignore'],
    });
    for (const texte of manque) p.stdin.write(`${JSON.stringify({ texte: direEn(texte, langue), fichier: fichierDe(texte, langue) })}\n`);
    p.stdin.end();
    let faites = 0;
    for await (const l of readline.createInterface({ input: p.stdout })) {
      if (!l.startsWith('{')) continue;
      const r = JSON.parse(l);
      const texte = manque.find((t) => fichierDe(t, langue) === r.fichier);
      faites++;
      if (r.trou) console.log(`À REVOIR (${r.trou}) : ${texte}\n      entendu : ${r.lu}`);
    }
    console.log(`${faites} faites`);
  }
}
