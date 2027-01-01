// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Calculs à toute épreuve avant de publier (essai du 18/12/2026), sans navigateur :
// 1. métré : pour chaque dossier (exemples du programme, dossiers donnés), enregistré puis rouvert, la
//    liste du matériel est la même ; calculée deux fois, la même ; aucun nombre faux ; plan déplacé,
//    tourné d'un quart de tour ou retourné : mêmes mètres de câble ; langue changée : mêmes quantités ;
// 2. dossiers de la version publique (étiquette v1.0.37) : ouverts, rien de perdu, métré calculé ;
// 3. vérification RGIE : aucune « Non conforme » sur une installation correcte, et chaque faute mise
//    exprès est trouvée, avec la bonne règle, et une seule sorte de faute à la fois.
//   node outils/essai-avant-publication.mjs [--dossier "chemin"] [--publique v1.0.37]
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createServer } from 'vite';
import { lireArguments, racine } from './commun.mjs';

const { options } = lireArguments();
const s = await createServer({ root: racine, logLevel: 'error', server: { middlewareMode: true } });
const { lireTexte, versTexte } = await s.ssrLoadModule('/src/modele/fichier.ts');
const { metreDuDossier } = await s.ssrLoadModule('/src/materiel/dossier.ts');
const { echelleDuPlan } = await s.ssrLoadModule('/src/materiel/longueurs.ts');
const { verifier: conformite } = await s.ssrLoadModule('/src/verification/regles.ts');
const { creerNoeud: N, nouveauDocument } = await s.ssrLoadModule('/src/modele/document.ts');
const langues = await s.ssrLoadModule('/src/langues/index.ts');

let n = 0;
const rates = [];
const noter = (nom, ok, detail = '') => {
  n++;
  if (!ok) rates.push(`${nom}${detail ? ` : ${detail}` : ''}`);
  if (!ok || !/^ {2}/.test(nom)) console.log(`${ok ? 'bon   ' : 'RATÉ  '} ${nom}${detail ? ` (${String(detail).slice(0, 260)})` : ''}`);
};

// ----- 1. Métré -----
const unipos = (d) =>
  fs.existsSync(d)
    ? fs
        .readdirSync(d)
        .filter((f) => f.endsWith('.unipos'))
        .map((f) => path.join(d, f))
    : [];
const dossiers = [path.join(racine, 'src/guides/exemples'), ...(options.dossier ? [path.resolve(String(options.dossier))] : [])].flatMap(
  unipos,
);
const lignes = (doc) => metreDuDossier(doc).lignes;
const metres = (doc) =>
  lignes(doc)
    .filter((l) => l.unite === 'm')
    .reduce((a, l) => a + (l.quantite ?? 0), 0);
/** Chaque point {x, y} du plan transformé (déplacé, tourné, retourné). */
const bouger = (doc, f) => {
  const c = structuredClone(doc);
  const voir = (v) => {
    if (!v || typeof v !== 'object') return;
    if (typeof v.x === 'number' && typeof v.y === 'number') Object.assign(v, f(v.x, v.y));
    for (const x of Array.isArray(v) ? v : Object.values(v)) voir(x);
  };
  voir(c.plan);
  return c;
};
let k = 0;
const ecarts = [];
let traduit = false;
for (const f of dossiers) {
  const nom = `dossier ${++k}`;
  const doc = lireTexte(fs.readFileSync(f, 'utf8')).document;
  const t0 = JSON.stringify(lignes(doc));
  const relu = lireTexte(versTexte(doc)).document;
  noter(`  ${nom} : enregistré puis rouvert, même matériel`, JSON.stringify(lignes(relu)) === t0);
  noter(`  ${nom} : calculé deux fois, pareil`, JSON.stringify(lignes(doc)) === t0);
  noter(`  ${nom} : le calcul ne change pas le dossier`, versTexte(doc) === versTexte(relu));
  const faux = lignes(doc).filter((l) => l.quantite !== null && (!Number.isFinite(l.quantite) || l.quantite < 0));
  noter(`  ${nom} : aucune quantité fausse`, !faux.length && !/NaN|undefined|Infinity/.test(t0), faux.map((l) => l.designation).join(', '));
  const double = lignes(doc).map((l) => l.id ?? l.cle);
  noter(`  ${nom} : aucune ligne en double`, new Set(double).size === double.length);
  const m0 = metres(doc);
  const echelles = JSON.stringify(echelleDuPlan(doc, doc.metre?.dimensions ?? { mode: 'auto' }, undefined)?.sources ?? '');
  for (const [geste, fn] of [
    ['déplacé', (x, y) => ({ x: x + 3700, y: y - 1300 })],
    ['retourné', (x, y) => ({ x: -x, y })],
  ]) {
    const m1 = metres(bouger(doc, fn));
    if (Math.abs(m1 - m0) > 10 + m0 * 0.02) ecarts.push(`${nom} ${geste} : ${m0} puis ${m1} m ${echelles}`);
  }
  const chiffres = (d) => JSON.stringify(lignes(d).map((l) => [l.quantite, l.unite]));
  const q = chiffres(doc);
  const enFrancais = lignes(doc).map((x) => x.designation);
  for (const l of ['nl', 'de']) {
    await langues.choisirLangue?.(l);
    const memes = chiffres(doc);
    traduit ||= JSON.stringify(lignes(doc).map((x) => x.designation)) !== JSON.stringify(enFrancais);
    noter(`  ${nom} : mêmes quantités en ${l}`, JSON.stringify(JSON.parse(memes).sort()) === JSON.stringify(JSON.parse(q).sort()));
  }
  await langues.choisirLangue?.('fr');
}
noter(`métré de ${dossiers.length} dossiers : relu pareil, quantités justes, pareil en néerlandais et en allemand`, !rates.length);
noter('les listes sont bien traduites', traduit);
noter('plan déplacé ou retourné : mêmes mètres de câble', !ecarts.length, ecarts.join(' ; '));

// ----- 2. Dossiers de la version publique -----
const publique = String(options.publique ?? 'v1.0.37');
const git = (...a) => execFileSync('git', a, { cwd: racine, encoding: 'utf8', maxBuffer: 1 << 28 });
const compter = (x) => 1 + (x.enfants ?? []).reduce((a, b) => a + compter(b), 0);
const perdus = [];
const anciens = git('ls-tree', '-r', '--name-only', publique)
  .split('\n')
  .filter((f) => f.endsWith('.unipos'));
for (const f of anciens) {
  const texte = git('show', `${publique}:${f}`);
  const brut = JSON.parse(texte.replace(/^\uFEFF/, ''));
  const { document: doc, avertissements } = lireTexte(texte);
  if (compter(brut.schema) !== compter(doc.schema)) perdus.push(`${f} : schéma`);
  brut.plan?.pages?.forEach((p, i) => {
    const q = doc.plan.pages[i];
    if ((p.elements?.length ?? 0) !== q?.elements.length || (p.symboles?.length ?? 0) !== q?.symboles.length)
      perdus.push(`${f} : page ${i + 1}`);
  });
  if ((brut.plan?.libres?.length ?? 0) !== (doc.plan.libres?.length ?? 0)) perdus.push(`${f} : symboles libres`);
  if (avertissements?.length) perdus.push(`${f} : ${avertissements[0]}`);
  if (!lignes(doc).length) perdus.push(`${f} : métré vide`);
}
noter(
  `${anciens.length} dossiers de la version publique ${publique} : rien de perdu, matériel calculé`,
  anciens.length > 5 && !perdus.length,
  perdus.join(' ; '),
);

// ----- 3. Vérification RGIE -----
const cable = (section, enfants = [], p = {}) => N('cable', { section, ...p }, enfants);
const circuit = (calibre, section, enfants, p = {}, c = {}) => N('disjoncteur', { calibre, ...p }, [cable(section, enfants, c)]);
const suite = (combien, type, p = {}) => {
  let l = [];
  for (let i = 0; i < combien; i++) l = [N(type, { ...p }, l)];
  return l;
};
const diff = (enfants, p = {}) => N('differentiel', { sensibilite: 30, typeDiff: 'A', calibre: 40, ...p }, enfants);
const lampes = () => circuit(16, 1.5, suite(3, 'point-lumineux'));
const prises = (combien = 8) => circuit(20, 2.5, suite(combien, 'prise', { nombre: 2 }));
const schema = (departs, general = {}) => {
  const doc = nouveauDocument();
  const trouver = (x) => (x.type === 'differentiel' ? x : x.enfants.map(trouver).find(Boolean));
  const tete = trouver(doc.schema);
  Object.assign(tete.proprietes, general);
  tete.enfants.push(...departs);
  return doc.schema;
};
const correcte = () => [
  diff([prises(), lampes(), lampes()]),
  diff([circuit(20, 2.5, [N('appareil', { type: 'lave-linge' })])]),
  circuit(32, 6, [N('appareil', { type: 'cuisiniere' })]),
];
const erreurs = (racineSchema, nature = 'nouvelle', epoque = '', reseau) => [
  ...new Set(
    conformite(racineSchema, nature, epoque, reseau)
      .filter((r) => r.gravite === 'erreur')
      .map((r) => r.regle),
  ),
];
/** Toutes les remarques, aussi « À vérifier » (un seul circuit d'éclairage : permis jusqu'à deux pièces). */
const remarques = (racineSchema) => [...new Set(conformite(racineSchema, 'nouvelle', '').map((r) => r.regle))];
for (const [nature, epoque] of [
  ['nouvelle', ''],
  ['existante', 'avant-1981'],
  ['existante', 'ancien-rgie'],
  ['existante', '2020-2023'],
  ['existante', 'actuel'],
  ['existante', ''],
  ['', ''],
]) {
  const e = erreurs(schema(correcte()), nature, epoque);
  noter(`installation correcte (${nature || 'non précisée'} ${epoque}) : aucune « Non conforme »`, !e.length, e.join(', '));
}
const FAUTES = [
  ['prises de 20 A sur du 1,5 mm²', [diff([circuit(20, 1.5, suite(4, 'prise')), lampes(), lampes()])], 'calibre-section'],
  ['prises de 32 A sur du 2,5 mm²', [diff([circuit(32, 2.5, suite(4, 'prise')), lampes(), lampes()])], 'calibre-section'],
  ['neuf prises sur un circuit', [diff([prises(9), lampes(), lampes()])], 'prises-par-circuit'],
  ['éclairage hors du 30 mA', [diff([prises(), lampes()]), lampes()], 'differentiel-30ma'],
  [
    'lave-linge hors du 30 mA',
    [diff([prises(), lampes(), lampes()]), circuit(20, 2.5, [N('appareil', { type: 'lave-linge' })])],
    'differentiel-30ma',
  ],
  ['neuf circuits sur un 30 mA', [diff([prises(), ...Array.from({ length: 8 }, lampes)])], 'circuits-par-30ma'],
  ['un seul circuit d’éclairage', [diff([prises(), lampes()])], 'deux-circuits-eclairage'],
  ['différentiel de type AC', [diff([prises(), lampes(), lampes()], { typeDiff: 'AC' })], 'differentiel-type'],
  [
    'pouvoir de coupure de 1,5 kA',
    [diff([circuit(20, 2.5, suite(4, 'prise'), { pouvoirCoupure: 1.5 }), lampes(), lampes()])],
    'pouvoir-coupure',
  ],
  ['tête de 500 mA', correcte(), 'differentiel-general', { sensibilite: 500 }],
  ['tête de 25 A', correcte(), 'differentiel-tete-40a', { calibre: 25 }],
];
for (const [nom, departs, regle, general] of FAUTES) {
  const e = erreurs(schema(departs, general));
  const trouvees = regle === 'deux-circuits-eclairage' ? remarques(schema(departs, general)) : e;
  noter(`faute « ${nom} » trouvée`, trouvees.includes(regle), trouvees.join(', ') || 'rien trouvé');
  noter(
    `  faute « ${nom} » : rien d’autre accusé à tort`,
    e.every((x) => x === regle || (regle === 'calibre-section' && x === 'section-minimale')),
    e.join(', '),
  );
}

await s.close();
console.log(`\n${n - rates.length} bons sur ${n}${rates.length ? '' : ' : tout est bon'}`);
for (const r of rates) console.log(`  RATÉ ${r.slice(0, 700)}`);
process.exit(rates.length ? 1 : 0);
