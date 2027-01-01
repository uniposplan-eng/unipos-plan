// Rassemble les licences de toutes les bibliothèques intégrées au programme
// (JavaScript livré avec le programme, polices, bibliothèques Rust de Tauri)
// dans public/licences-tiers.txt, affiché dans Extra › À propos.
// Ces licences (MIT, Apache, BSD…) demandent de garder leur texte avec le programme.
// Lancer : npm run licences (avant chaque publication).
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

const racine = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1')), '..');
const SORTIE = path.join(racine, 'public', 'licences-tiers.txt');
const NOMS_LICENCE = /^(licen[cs]e|copying|notice|unlicense|copyright)([-._].*)?$/i;

function textesLicence(dossier) {
  if (!fs.existsSync(dossier)) return [];
  return fs
    .readdirSync(dossier)
    .filter((f) => NOMS_LICENCE.test(f) && fs.statSync(path.join(dossier, f)).isFile())
    .sort()
    .map((f) => fs.readFileSync(path.join(dossier, f), 'utf8').replace(/\r\n/g, '\n').trim());
}

const paquets = [];

// 1. JavaScript : seulement ce qui est livré (dépendances de production et leurs dépendances).
const liste = execSync('npm ls --omit=dev --all --parseable', { cwd: racine, encoding: 'utf8' })
  .split(/\r?\n/)
  .filter((l) => l.includes('node_modules'));
for (const dossier of [...new Set(liste)].sort()) {
  const p = JSON.parse(fs.readFileSync(path.join(dossier, 'package.json'), 'utf8'));
  paquets.push({ nom: p.name, version: p.version, licence: p.license ?? '?', textes: textesLicence(dossier) });
}

// 2. Police du PDF (Liberation Sans), rangée dans le code.
const polices = path.join(racine, 'src', 'assets', 'polices');
paquets.push({
  nom: 'Liberation Sans (police du PDF)',
  version: '2',
  licence: 'OFL-1.1',
  textes: [fs.readFileSync(path.join(polices, 'LICENSE_LIBERATION'), 'utf8').replace(/\r\n/g, '\n').trim()],
});

// 2 ter. Décodeurs livrés avec pdf.js (plans scannés, profils de couleur).
const decodeurs = path.join(racine, 'node_modules', 'pdfjs-dist', 'wasm');
paquets.push({
  nom: 'Décodeurs de pdf.js (JBIG2 et fax, OpenJPEG, QCMS)',
  version: JSON.parse(fs.readFileSync(path.join(decodeurs, '..', 'package.json'), 'utf8')).version,
  licence: 'BSD, MIT et Apache-2.0',
  textes: fs
    .readdirSync(decodeurs)
    .filter((f) => f.startsWith('LICENSE'))
    .sort()
    .map((f) => fs.readFileSync(path.join(decodeurs, f), 'utf8').replace(/\r\n/g, '\n').trim()),
});

// 2 bis. Modèles de l'IA du RGIE (outils/rgie-ia.mjs) : le petit dans le programme, le grand à part.
paquets.push({
  nom: 'multilingual-e5-small (modèle de la recherche par question du RGIE)',
  version: '761b726',
  licence: 'MIT',
  textes: [
    fs
      .readFileSync(path.join(racine, 'public', 'ia', 'LICENCE.txt'), 'utf8')
      .replace(/\r\n/g, '\n')
      .trim(),
  ],
});

paquets.push({
  nom: 'bge-m3 (grand modèle de la recherche par question du RGIE, à part du programme)',
  version: '4de1325',
  licence: 'MIT',
  textes: [
    fs
      .readFileSync(path.join(racine, '..', 'sources', 'ia', 'bge-m3', 'LICENCE.txt'), 'utf8')
      .replace(/\r\n/g, '\n')
      .trim(),
  ],
});

// 3. Rust : paquets de Cargo.lock présents dans le cache de Cargo.
const lock = fs.readFileSync(path.join(racine, 'src-tauri', 'Cargo.lock'), 'utf8');
const caisses = [...lock.matchAll(/name = "([^"]+)"\nversion = "([^"]+)"\nsource = "registry/g)].map((m) => [m[1], m[2]]);
const registre = path.join(process.env.USERPROFILE ?? process.env.HOME ?? '', '.cargo', 'registry', 'src');
const index = fs.existsSync(registre) ? fs.readdirSync(registre).map((d) => path.join(registre, d)) : [];
const absents = [];
for (const [nom, version] of caisses) {
  const dossier = index.map((d) => path.join(d, `${nom}-${version}`)).find((d) => fs.existsSync(d));
  if (!dossier) {
    absents.push(`${nom} ${version}`);
    continue;
  }
  const toml = fs.readFileSync(path.join(dossier, 'Cargo.toml'), 'utf8');
  const licence = toml.match(/^license\s*=\s*"([^"]+)"/m)?.[1] ?? '?';
  paquets.push({ nom, version, licence, textes: textesLicence(dossier) });
}

// Écriture : chaque texte de licence n'est écrit qu'une fois, les autres paquets y renvoient.
const vus = new Map();
let n = 0;
// En-tête en français, néerlandais et allemand (le fichier est affiché tel quel dans les trois langues).
const lignes = [
  'UniPos Plan : licences des bibliothèques intégrées',
  'UniPos Plan est sous licence GNU AGPL version 3 ou ultérieure (fichier LICENSE).',
  'Il intègre les bibliothèques ci-dessous, chacune sous sa propre licence, dont le texte suit.',
  '',
  'UniPos Plan: licenties van de ingebouwde bibliotheken',
  'UniPos Plan valt onder de GNU AGPL-licentie, versie 3 of later (bestand LICENSE).',
  'Het bevat de onderstaande bibliotheken, elk onder een eigen licentie, waarvan de tekst volgt.',
  '',
  'UniPos Plan: Lizenzen der eingebauten Bibliotheken',
  'UniPos Plan steht unter der GNU AGPL, Version 3 oder neuer (Datei LICENSE).',
  'Es enthält die folgenden Bibliotheken, jede unter ihrer eigenen Lizenz, deren Text folgt.',
  '',
  'Fichier créé par outils/licences-tiers.mjs.',
  '',
];
for (const p of paquets) {
  lignes.push('='.repeat(72), `${p.nom} ${p.version} : ${p.licence}`);
  if (!p.textes.length) lignes.push('(aucun fichier de licence fourni avec le paquet ; licence indiquée ci-dessus)');
  for (const texte of p.textes) {
    if (vus.has(texte)) lignes.push(`(même texte de licence que le n° ${vus.get(texte)})`);
    else {
      vus.set(texte, ++n);
      lignes.push(`Texte de licence n° ${n} :`, '', texte);
    }
  }
  lignes.push('');
}
if (absents.length) lignes.push('='.repeat(72), 'Paquets Rust propres à d’autres systèmes (non compilés ici) :', absents.join(', '), '');
fs.writeFileSync(SORTIE, lignes.join('\n'));
console.log(
  `${paquets.length} bibliothèques, ${n} textes de licence différents, ${absents.length} paquets Rust d'autres systèmes, ${(fs.statSync(SORTIE).size / 1024).toFixed(0)} Ko`,
);
const inconnues = paquets.filter((p) => p.licence === '?').map((p) => p.nom);
if (inconnues.length) console.log('Licence inconnue :', inconnues.join(', '));
