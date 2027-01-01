// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Recherche dans le texte du RGIE (sources\rgie\*.txt) sans ouvrir les livres entiers.
//
//   npm run rgie -- 4.2.3.3                  → texte de cette division (Livre 1 par défaut)
//   npm run rgie -- --plan 5.3               → sommaire des divisions sous 5.3
//   npm run rgie -- --chercher "30 mA"       → lignes trouvées, avec l'article où elles sont
//
// Options : --livre 1|2|3|tous (défaut 1), --max N (lignes ou résultats affichés).
// La recherche ignore les majuscules et les accents.

import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { afficherLignes, arreter, lireArguments, normaliser, projet } from './commun.mjs';

const { options, libres } = lireArguments();
const dossier = path.join(projet, 'sources', 'rgie');
const choixLivre = String(options.livre ?? '1');
const livres = (choixLivre === 'tous' ? ['1', '2', '3'] : [choixLivre]).map((n) => {
  const nom = readdirSync(dossier).find((f) => f.startsWith(`RGIE_Livre${n}_`) && f.endsWith('.txt'));
  if (!nom) arreter(`Livre ${n} introuvable dans ${dossier}`);
  return { numero: n, lignes: readFileSync(path.join(dossier, nom), 'utf8').split(/\r?\n/) };
});

const TITRE = /^(Partie|Chapitre|Section|Sous-section)\s+(\d+(?:\.\d+)*)\.?\s*(.*)$/;
const POINTS = /\.{4,}|\.{2,}\s*\d+\s*$/; // points de conduite des tables des matières
/** Ligne de table des matières (quand le titre est long, les points sont quelques lignes plus bas). */
function sommaire(lignes, i) {
  if (POINTS.test(lignes[i])) return true;
  if (!TITRE.test(lignes[i].trim())) return false;
  for (const l of lignes.slice(i + 1, i + 4)) {
    if (POINTS.test(l)) return true;
    if (TITRE.test(l.trim())) return false;
  }
  return false;
}

/**
 * Titres d'un livre. Un même numéro paraît dans la table des matières puis dans le texte :
 * on garde celui qui a le plus long texte avant le titre suivant.
 */
function titres(lignes) {
  const tous = [];
  lignes.forEach((l, i) => {
    const m = TITRE.exec(l.trim());
    if (m && !sommaire(lignes, i)) tous.push({ ligne: i, type: m[1], numero: m[2], titre: m[3] });
  });
  tous.forEach((t, k) => (t.corps = (tous[k + 1]?.ligne ?? lignes.length) - t.ligne));
  const meilleur = new Map();
  for (const t of tous) if (!meilleur.has(t.numero) || t.corps > meilleur.get(t.numero).corps) meilleur.set(t.numero, t);
  return { tous, retenus: [...meilleur.values()].sort((a, b) => a.ligne - b.ligne) };
}

const dans = (numero, parent) => numero === parent || numero.startsWith(`${parent}.`);

if (options.chercher) {
  // Un espace de la recherche accepte tout espacement : « 30 mA » trouve aussi « 30mA ».
  const mots = normaliser(String(options.chercher)).trim().split(/\s+/);
  const cherche = new RegExp(mots.map((m) => m.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s*'));
  const max = Number(options.max ?? 25);
  const resultats = [];
  for (const { numero, lignes } of livres) {
    const { tous } = titres(lignes);
    let k = -1;
    lignes.forEach((l, i) => {
      while (k + 1 < tous.length && tous[k + 1].ligne <= i) k++;
      if (sommaire(lignes, i)) return;
      // La phrase peut être coupée en fin de ligne : on regarde aussi la ligne suivante.
      const ici = normaliser(l);
      const trouve = cherche.exec(`${ici} ${normaliser(lignes[i + 1] ?? '')}`);
      if (!trouve || trouve.index >= ici.length) return;
      const article = k >= 0 ? tous[k].numero : '—';
      resultats.push(`L${numero} ${article} (l. ${i + 1}) : ${l.trim().slice(0, 160)}`);
    });
  }
  console.log(`${resultats.length} résultat(s) pour « ${options.chercher} »`);
  afficherLignes(resultats, max, 'préciser la recherche ou --max');
} else if (options.plan) {
  const parent = String(options.plan).replace(/\.$/, '');
  for (const { numero, lignes } of livres) {
    const liste = titres(lignes)
      .retenus.filter((t) => dans(t.numero, parent))
      .map((t) => `${'  '.repeat(Math.max(0, t.numero.split('.').length - 2))}${t.numero} ${t.titre} (l. ${t.ligne + 1})`);
    console.log(`RGIE Livre ${numero} — sommaire de ${parent} : ${liste.length} division(s)`);
    afficherLignes(liste, Number(options.max ?? 80), '--max');
  }
} else if (libres[0]) {
  const voulu = libres[0].replace(/\.$/, '');
  for (const { numero, lignes } of livres) {
    const { retenus } = titres(lignes);
    const debut = retenus.find((t) => t.numero === voulu);
    if (!debut) {
      console.log(`RGIE Livre ${numero} : ${voulu} introuvable.`);
      continue;
    }
    const suivant = retenus.find((t) => t.ligne > debut.ligne && !dans(t.numero, voulu));
    const fin = suivant?.ligne ?? lignes.length;
    console.log(`RGIE Livre ${numero} — ${debut.type} ${voulu} (lignes ${debut.ligne + 1} à ${fin})`);
    const texte = lignes.slice(debut.ligne, fin).filter((l) => l.trim() !== '');
    afficherLignes(texte, Number(options.max ?? 120), `--max, ou --plan ${voulu} pour le sommaire`);
  }
} else {
  arreter('Exemples : npm run rgie -- 4.2.3.3 | npm run rgie -- --plan 5.3 | npm run rgie -- --chercher "30 mA"');
}
