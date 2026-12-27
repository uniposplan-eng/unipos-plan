// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Série complète d'essais, tablette puis PC, indépendante de Claude (demande de l'auteur du 14/12/2026 :
// essais intensifs sur la tablette et le PC, rapport à la fin, sans dépendre d'un réveil de Claude).
// Chaque partie passe par lancer-essais.mjs (essai muet 10 min = annulé, une reprise, puis « bloqué »).
// À la fin (ou si la tablette n'est jamais autorisée), le rapport est écrit en tête de RAPPORTS.md et
// dans OneDrive\UniPos Plan\Rapport des essais (date).txt.
//
//   node outils/serie-complete.mjs [--sans-tablette] [--sans-pc]

import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync, appendFileSync } from 'node:fs';
import { join } from 'node:path';

const ADB = 'C:/Android/sdk/platform-tools/adb.exe';
const RACINE = join(import.meta.dirname, '..');
const jour = new Date().toISOString().slice(0, 10);
const DOSSIER = join(RACINE, '..', 'essais', `serie-complete-${jour}`);
mkdirSync(DOSSIER, { recursive: true });
const JOURNAL = join(DOSSIER, 'journal.txt');
const args = process.argv.slice(2);
const heure = () => new Date().toLocaleTimeString('fr-BE', { hour: '2-digit', minute: '2-digit' });
const noter = (t) => {
  const l = `${heure()} ${t}`;
  console.log(l);
  appendFileSync(JOURNAL, l + '\n');
};

const TABLETTE = [
  'essai-appareil-materiel',
  'essai-appareil-fichiers',
  'essai-appareil-nouveautes',
  'essai-appareil-cote-a-cote',
  'essai-appareil-glisser',
  'essai-appareil-stylet',
  'essai-appareil-situations',
  'essai-appareil-gros-dossier',
  'essai-appareil-commandes-completes',
  'essai-appareil-singe',
  'essai-appareil-singe-cote-a-cote',
  'essai-appareil-serie-glisser-3',
  'essai-appareil-retour',
  'essai-appareil-coupure',
];
const PC = [
  'essai-plan',
  'essai-reperes-plan',
  'essai-cote-a-cote',
  'essai-materiel --gestes 1500 --graine 1412',
  'essai-installation',
  'essai-dossier',
  'essai-coffrets',
  'essai-cables',
  'essai-raccorder',
  'essai-commandes-completes',
  'essai-bibliotheque',
  'essai-langue-bibliotheque',
  'essai-langues',
  'essai-pdf',
  'essai-pdf-echelle',
  'essai-pdf-langues',
  'essai-reglages-abimes',
  'essai-anciens-fichiers',
  'essai-textes-extremes',
  'essai-memoire-pleine',
  'essai-saisies',
  'essai-fenetres',
  'essai-menus',
  'essai-touches',
  'essai-tabulation',
  'essai-vitesse',
  'essai-singe',
  'essai-longue-seance',
  'essai-gros-dossier',
  'essai-ecrans',
];

/** Lance lancer-essais.mjs sur une liste, rend son bilan (fin de sa sortie). */
function serie(nom, essais) {
  return new Promise((ok) => {
    const sortie = join(DOSSIER, `${nom}.txt`);
    const morceaux = essais.flatMap((e) =>
      e.includes(' ') ? [`node outils/${e.split(' ')[0]}.mjs ${e.split(' ').slice(1).join(' ')}`] : [e],
    );
    const p = spawn(process.execPath, ['outils/lancer-essais.mjs', '--dossier', join(DOSSIER, nom), ...morceaux], {
      cwd: RACINE,
      shell: false,
    });
    let texte = '';
    const garder = (d) => {
      texte += d;
      appendFileSync(sortie, d);
    };
    p.stdout.on('data', garder);
    p.stderr.on('data', garder);
    p.on('close', (code) => {
      noter(`${nom} terminé (code ${code})`);
      ok(texte);
    });
  });
}

function appareils() {
  try {
    return execFileSync(ADB, ['devices'], { encoding: 'utf8' });
  } catch {
    return '';
  }
}

const bilan = (texte) => {
  const i = texte.lastIndexOf('Bilan');
  return (i >= 0 ? texte.slice(i) : texte.split('\n').slice(-40).join('\n')).trim();
};

const parties = [];
noter('Début de la série complète');
// Le PC ne se met pas en veille pendant la série (arrêté à la fin).
const eveil = spawn(
  'powershell',
  [
    '-NoProfile',
    '-Command',
    `Add-Type -Name E -Namespace W -MemberDefinition '[DllImport(\"kernel32.dll\")] public static extern uint SetThreadExecutionState(uint f);'; while ($true) { [W.E]::SetThreadExecutionState(0x80000001) | Out-Null; Start-Sleep 50 }`,
  ],
  { stdio: 'ignore' },
);

if (!args.includes('--sans-tablette')) {
  // La tablette doit être autorisée (débogage USB) et déverrouillée : on attend jusqu'à 45 min.
  let pret = false;
  for (let i = 0; i < 90 && !pret; i++) {
    pret = /R52T40F4XZZ\s+device/.test(appareils());
    if (!pret) await new Promise((r) => setTimeout(r, 30000));
  }
  if (!pret) {
    noter('Tablette jamais autorisée (débogage USB) : essais de la tablette pas faits');
    parties.push('## Tablette\nPas faite : la tablette n’a jamais autorisé le débogage USB (45 min d’attente).');
  } else {
    noter('Tablette prête : installation de la version du PC (npm run android)');
    try {
      execFileSync('npm', ['run', 'android'], { cwd: RACINE, shell: true, stdio: ['ignore', 'pipe', 'pipe'], timeout: 40 * 60000 });
      noter('Installation sur la tablette faite');
    } catch (e) {
      noter(`Installation sur la tablette ratée : ${String(e.message).slice(0, 200)}`);
    }
    parties.push(`## Tablette\n${bilan(await serie('tablette', TABLETTE))}`);
  }
}
if (!args.includes('--sans-pc')) parties.push(`## PC\n${bilan(await serie('pc', PC))}`);

const rapport = `# Série complète d'essais du ${jour} (écrite seule par outils/serie-complete.mjs, fin à ${heure()})\n\nComptes rendus : essais/serie-complete-${jour}.\n\n${parties.join('\n\n')}\n\n`;
const rapports = join(RACINE, '..', 'RAPPORTS.md');
writeFileSync(rapports, rapport + readFileSync(rapports, 'utf8'));
const onedrive = 'C:/Users/Randy/OneDrive/UniPos Plan';
if (existsSync(onedrive)) writeFileSync(join(onedrive, `Rapport des essais (${jour.split('-').reverse().join('-')}).txt`), rapport, 'utf8');
noter('Rapport écrit (RAPPORTS.md et OneDrive)');
eveil.kill();
