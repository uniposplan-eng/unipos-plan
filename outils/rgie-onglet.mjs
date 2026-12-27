// Prépare l'onglet RGIE (décision de l'auteur du 13/12/2026 : le Livre 1 consultable dans le programme,
// sans Internet). Le PDF officiel du SPF Économie est copié tel quel dans public/rgie (licence CC0 du
// SPF, actes officiels sans droit d'auteur : art. XI.172 §2 CDE), et un index est tiré de son texte :
// sommaire (Partie, Chapitre, Section, Sous-section), points a., b., c.1… pour les liens de la
// vérification, et texte de chaque page pour la recherche.
//
//   node outils/rgie-onglet.mjs fr ../sources/rgie/RGIE_Livre1_BT_2026_v07_2026-10-30
//
// (le .pdf et le .txt de même nom ; le .txt vient de outils/pdftext.mjs). À refaire à chaque nouveau
// texte du RGIE (veille-rgie/PROCEDURE.md).
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const [langue, base] = process.argv.slice(2);
if (!langue || !base) {
  console.error('Utilisation : node outils/rgie-onglet.mjs fr|nl|de chemin-sans-extension');
  process.exit(1);
}
const ici = dirname(fileURLToPath(import.meta.url));
const sortie = join(ici, '..', 'public', 'rgie');
mkdirSync(sortie, { recursive: true });

// Le texte : chaque page se termine par « === [page N] === ».
// Signes de la police « Symbol » du PDF, sortis en caractères invisibles (Ω, ≤, ·, •…) : remis un pour un (22/12/2026).
const SIGNES = {
  0xf02d: '−',
  0xf03d: '=',
  0xf040: '≅',
  0xf044: 'Δ',
  0xf057: 'Ω',
  0xf072: 'ρ',
  0xf0a3: '≤',
  0xf0a5: '∞',
  0xf0a7: '•',
  0xf0b7: '•',
  0xf0d7: '·',
  0xf0f2: '∫',
};
const brut = readFileSync(`${base}.txt`, 'utf8').replace(/[\uf000-\uf0ff]/g, (c) => SIGNES[c.charCodeAt(0)] ?? c);
const pages = [];
const morceaux = brut.split(/\n*=== \[page (\d+)\] ===\n*/);
for (let i = 0; i + 1 < morceaux.length; i += 2) pages[Number(morceaux[i + 1]) - 1] = morceaux[i];

// Mots des titres dans chaque langue.
const MOTS = {
  fr: { niveaux: ['Partie', 'Chapitre', 'Section', 'Sous-section'], livre: /^LIVRE 1\./, separateur: '\\.\\s+' },
  nl: { niveaux: ['Deel', 'Hoofdstuk', 'Afdeling', 'Onderafdeling'], livre: /^BOEK 1\./, separateur: '\\.\\s+' },
  de: { niveaux: ['Teil', 'Kapitel', 'Abschnitt', 'Unterabschnitt'], livre: /^BUCH 1\b/, separateur: '\\.?\\s+[-–]\\s*' },
}[langue];
if (!MOTS) throw new Error(`Langue inconnue : ${langue}`);

const pointilles = /\.{4,}|…{2,}/;
const echapper = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// « Sous-section 4.2.3.3. Titre », en allemand « Unterabschnitt 4.2.3.3 - Titre ». Avec sa majuscule
// (« Section » ou « SECTION ») : « section 4.2.3.3 » en début de ligne est une phrase qui y renvoie.
const reTitre = new RegExp(
  `^(${MOTS.niveaux.flatMap((n) => [n, n.toUpperCase()].map(echapper)).join('|')}) (\\d+(?:\\.\\d+)*)${MOTS.separateur}([\\p{Lu}\\p{N}«“(].*)$`,
  'u',
);
const lettres = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
const majuscules = (s) => s === s.toUpperCase() && /\p{Lu}{4}/u.test(s);
/**
 * Titre écrit normalement dans le texte (le sommaire allemand l'écrit en majuscules) : la ligne du
 * titre, plus les suivantes tant qu'elles continuent celui du sommaire ; sinon celui du sommaire.
 */
function titreNormal(lignes, k, debut, sommaire) {
  if (!sommaire) return debut.trim();
  if (!majuscules(sommaire)) return sommaire;
  let titre = debut.trim();
  for (let j = k + 1; j < lignes.length && lettres(titre).length < lettres(sommaire).length; j++) {
    if (!lettres(sommaire).startsWith(lettres(`${titre} ${lignes[j]}`))) break;
    titre = `${titre} ${lignes[j].trim()}`;
  }
  return lettres(titre) === lettres(sommaire) && !majuscules(titre) ? titre : sommaire;
}

// En-têtes de page (deux lignes « LIVRE 1… » et « … | 69 ») retirés du texte cherché.
function lignesUtiles(texte) {
  const lignes = texte.split('\n').map((l) => l.trim());
  const utiles = [];
  for (let i = 0; i < lignes.length; i++) {
    if (i < 3 && (MOTS.livre.test(lignes[i]) || / \| [0-9ivxl]+$/i.test(lignes[i]))) continue;
    utiles.push(lignes[i]);
  }
  return utiles;
}

// 1. Titres complets lus dans les sommaires, une ligne coupée est recollée. Une entrée finit par des
// pointillés et le numéro de page, ou (texte allemand et néerlandais) par « . 180 » ou « 257 » seul.
const titresSommaire = new Map();
const finSommaire = /(?:\s*[.…]{4,}.*|\s+\.{1,3}\s*\d{1,3}|\s+\d{1,3})$/;
function ranger(numero, brut) {
  const titre = brut.replace(finSommaire, '').replace(/\s+/g, ' ').trim();
  const avant = titresSommaire.get(numero);
  // Le premier lu, sauf s'il est tout en majuscules et le nouveau non (sommaire général allemand).
  if (avant && !(majuscules(avant) && !majuscules(titre))) return null;
  titresSommaire.set(numero, titre);
  return numero;
}
pages.forEach((texte) => {
  if (!texte || !pointilles.test(texte)) return;
  const lignes = lignesUtiles(texte);
  let attente = null;
  let fini = null; // dernier titre lu : le sommaire officiel coupe parfois après les pointillés (3.1.2.2)
  lignes.forEach((l, i) => {
    const m = l.match(reTitre);
    if (m) attente = { numero: m[2], texte: m[3] };
    else if (attente) attente.texte += ' ' + l;
    else {
      if (fini && /^[a-zà-ÿ(]/.test(l) && pointilles.test(l))
        titresSommaire.set(fini, `${titresSommaire.get(fini)} ${l.replace(finSommaire, '').trim()}`);
      fini = null;
      return;
    }
    const suivante = lignes[i + 1] ?? '';
    const fin =
      pointilles.test(attente.texte) ||
      /\s\.{1,3}\s*\d{1,3}$/.test(attente.texte) ||
      (/\s\d{1,3}$/.test(attente.texte) && (!suivante || reTitre.test(suivante)));
    if (fin) {
      fini = ranger(attente.numero, attente.texte);
      attente = null;
    }
  });
});

// 2. Titres dans le corps du texte (pages sans pointillés), avec leur page.
const titres = [];
const vus = new Set();
let courant = null; // dernier titre numéroté, parent des points a., b.…
const textes = [];
const pagesParties = new Map(); // partie -> pages de sommaire où son titre paraît
pages.forEach((texte, i) => {
  const page = i + 1;
  const lignes = texte ? lignesUtiles(texte) : [];
  // Pages de sommaire (pointillés) : pas dans la recherche, elles répètent seulement les titres.
  textes[i] =
    texte && pointilles.test(texte)
      ? ''
      : lignes
          .join('\n')
          .replace(/\n{2,}/g, '\n')
          .trim();
  if (!texte) return;
  // Page de sommaire : seul le titre d'une partie y compte (« Partie 4. Mesures… »).
  if (pointilles.test(texte)) {
    lignes.forEach((l, k) => {
      const m = l.match(reTitre);
      if (!m || pointilles.test(l) || MOTS.niveaux.findIndex((n) => n.toLowerCase() === m[1].toLowerCase()) !== 0) return;
      const titre = titreNormal(lignes, k, m[3], titresSommaire.get(m[2]));
      pagesParties.set(m[2], [...(pagesParties.get(m[2]) ?? []), { page, ligne: l.slice(0, 60), titre }]);
    });
    return;
  }
  lignes.forEach((l, k) => {
    const m = l.match(reTitre);
    if (m) {
      const niveau = MOTS.niveaux.findIndex((n) => n.toLowerCase() === m[1].toLowerCase());
      const numero = m[2];
      if (vus.has(numero)) return;
      vus.add(numero);
      const titre = titreNormal(lignes, k, m[3], titresSommaire.get(numero));
      titres.push({ n: numero, t: titre, v: niveau, p: page, d: l.slice(0, 60) });
      courant = numero;
      return;
    }
    // Points a., b., c.1. d'une sous-section : « b. Protection au moyen… » (majuscule après).
    // (en allemand : « c.1 - Allgemeines »)
    const p = l.match(/^([a-z](?:\.\d+)*)(?:\.|\s+-)\s+([A-ZÀ-ÝÄÖÜ].{2,})$/);
    if (p && courant) {
      const numero = `${courant}.${p[1]}`;
      if (vus.has(numero)) return;
      vus.add(numero);
      titres.push({ n: numero, t: p[2].trim(), v: 4, p: page, d: l.slice(0, 60) });
    }
  });
});

// Chaque partie commence à son propre sommaire : la dernière page où son titre paraît avant son 1er chapitre
// (le sommaire général du début la cite aussi).
for (const [numero, liste] of pagesParties) {
  const premier = titres.find((x) => x.n.startsWith(numero + '.'));
  if (!premier) continue;
  const avant = liste.filter((x) => x.page <= premier.p).at(-1) ?? { page: premier.p, ligne: '' };
  const titre = avant.titre ?? titresSommaire.get(numero) ?? numero;
  // Juste avant son 1er chapitre : l'ordre du texte est gardé (les points a., b. suivent leur titre).
  titres.splice(titres.indexOf(premier), 0, { n: numero, t: titre, v: 0, p: avant.page, d: avant.ligne });
  vus.add(numero);
}

// 3. Version du texte : dernier numéro à deux chiffres suivi de sa date, dans l’aperçu des versions (premières pages).
const apercu = '\n' + pages.slice(0, 6).join('\n') + '\n';
const versions = [...apercu.matchAll(/\n(0\d)\n(\d{2}\/\d{2}\/\d{4})\n/g)];
const derniere = versions.at(-1);

const index = {
  langue,
  version: derniere?.[1] ?? null,
  date: derniere?.[2] ?? null,
  pages: pages.length,
  titres,
  textes,
};
writeFileSync(join(sortie, `livre1-${langue}.json`), JSON.stringify(index));
copyFileSync(`${base}.pdf`, join(sortie, `livre1-${langue}.pdf`));
const parNiveau = [0, 1, 2, 3, 4].map((v) => titres.filter((x) => x.v === v).length);
console.log(
  `livre1-${langue} : version ${index.version} du ${index.date}, ${pages.length} pages, titres par niveau ${parNiveau.join(' / ')}`,
);
