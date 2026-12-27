// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// IA de « Poser une question au RGIE » : prépare ce que le programme charge.
//   node outils/rgie-ia.mjs                       tout : modèles, puis index des trois langues (long)
//   node outils/rgie-ia.mjs --modele              seulement les modèles (rapide)
//   node outils/rgie-ia.mjs --index petit fr 2    un seul index (modèle, langue, nombre de fils) : plusieurs à la fois
//   node outils/rgie-ia.mjs --verifier            vérifie seulement que tout est là et intact
//
// Petit modèle (téléphone, tablette, secours) : public/ia, dans le programme.
// Grand modèle (ordinateur, 569 Mo) : ../sources/ia/dist/ia-grand, pas dans le programme ni dans Git : une mise à
// jour le renverrait chaque fois en entier. outils/mise-a-jour.mjs le met une fois sur OneDrive, où le programme va
// le prendre (src-tauri/src/ia_grande.rs) ; sa liste, avec les empreintes que le programme vérifie, est
// src/rgie/modele-grand.json. Le télécharger de Hugging Face (Xenova/bge-m3, révision et empreintes ci-dessous)
// dans ../sources/ia/bge-m3, puis « --modele ».
// Index : public/rgie/ia-xx.bin et ia-grand-xx.bin. À refaire après un changement du texte du RGIE
// (outils/rgie-onglet.mjs), des réponses (outils/rgie-fiches.mjs, puis rgie-fiches-lier.mjs) ou du découpage
// (src/rgie/paragraphes.ts). Les textes déjà calculés sont gardés dans ../sources/ia/calculs : seul ce qui a
// changé est recalculé.

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { racine } from './commun.mjs';

const SOURCES = path.join(racine, '..', 'sources', 'ia');
const MORCEAU = 60 * 1024 * 1024;
const MOTEUR = path.join(racine, 'node_modules', 'onnxruntime-web', 'dist');
const FICHIERS_MOTEUR = ['ort-wasm-simd-threaded.wasm', 'ort-wasm-simd-threaded.mjs'];
export const MODELES = {
  petit: {
    source: path.join(SOURCES, 'multilingual-e5-small'),
    sortie: path.join(racine, 'public', 'ia'),
    depot: 'Xenova/multilingual-e5-small',
    revision: '761b726dd34fb83930e26aab4e9ac3899aa1fa78',
    onnx: 'onnx/model_quantized.onnx',
    empreintes: {
      'onnx/model_quantized.onnx': 'f80102d3f2a1229f387d3c81909990d8945513e347b0eab049f7de3c6f98c193',
      'tokenizer.json': '0b44a9d7b51c3c62626640cda0e2c2f70fdacdc25bbbd68038369d14ebdf4c39',
    },
    prefixe: 'ia',
  },
  grand: {
    source: path.join(SOURCES, 'bge-m3'),
    sortie: path.join(SOURCES, 'dist', 'ia-grand'),
    depot: 'Xenova/bge-m3',
    revision: '4de13258303883538bd53b696b452bf8099f0858',
    onnx: 'onnx/sentence_transformers_int8.onnx',
    empreintes: {
      'onnx/sentence_transformers_int8.onnx': 'e5b42096865cef734247dd8c7a44e35d305b70ba0c3736758065e1cad50f6453',
      'tokenizer.json': '6710678b12670bc442b99edc952c4d996ae309a7020c1fa0096dd245c2faf790',
    },
    prefixe: 'ia-grand',
  },
};
const LANGUES = ['fr', 'nl', 'de'];
const AUTRES = ['tokenizer.json', 'tokenizer_config.json', 'LICENCE.txt'];
const fichierIndex = (nom, l) => path.join(racine, 'public', 'rgie', `${MODELES[nom].prefixe}-${l}.bin`);
const lireJson = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const empreinte = (octets) => crypto.createHash('sha256').update(octets).digest('hex');

/** Modèle en morceaux de moins de 100 Mo (limite de GitHub) + liste lue par le programme. */
function preparerModele(nom) {
  const m = MODELES[nom];
  for (const [f, e] of Object.entries(m.empreintes)) {
    const p = path.join(m.source, f);
    if (!fs.existsSync(p)) throw new Error(`${p} manque : ${m.depot} (Hugging Face), révision ${m.revision}`);
    if (empreinte(fs.readFileSync(p)) !== e) throw new Error(`${p} : empreinte différente, fichier abîmé ou autre version`);
  }
  fs.rmSync(m.sortie, { recursive: true, force: true });
  fs.mkdirSync(m.sortie, { recursive: true });
  const modele = fs.readFileSync(path.join(m.source, m.onnx));
  const morceaux = [];
  for (let o = 0, i = 1; o < modele.length; o += MORCEAU, i++) {
    const f = `modele-${i}.bin`;
    fs.writeFileSync(path.join(m.sortie, f), modele.subarray(o, o + MORCEAU));
    morceaux.push(f);
  }
  for (const f of AUTRES) fs.copyFileSync(path.join(m.source, f), path.join(m.sortie, f));
  if (nom === 'petit') for (const f of FICHIERS_MOTEUR) fs.copyFileSync(path.join(MOTEUR, f), path.join(m.sortie, f));
  const liste = { modele: m.depot, revision: m.revision, taille: modele.length, empreinte: m.empreintes[m.onnx], morceaux };
  if (nom === 'grand')
    liste.fichiers = [...morceaux, ...AUTRES].map((f) => {
      const o = fs.readFileSync(path.join(m.sortie, f));
      return { nom: f, taille: o.length, sha256: empreinte(o) };
    });
  const texte = JSON.stringify(liste, null, 2) + '\n';
  fs.writeFileSync(path.join(m.sortie, 'modele.json'), texte);
  if (nom === 'grand') fs.writeFileSync(path.join(racine, 'src', 'rgie', 'modele-grand.json'), texte);
  console.log(`${nom} : ${morceaux.length} morceaux (${(modele.length / 1e6).toFixed(1)} Mo)`);
}

/** Vérifie un modèle préparé et ses index : appelé avant la fabrication (sans eux, pas d'IA). */
export function verifierModele(nom = 'petit') {
  const m = MODELES[nom];
  if (
    nom === 'grand' &&
    fs.readFileSync(path.join(m.sortie, 'modele.json'), 'utf8') !==
      fs.readFileSync(path.join(racine, 'src', 'rgie', 'modele-grand.json'), 'utf8')
  )
    throw new Error('src/rgie/modele-grand.json ne va pas avec le grand modèle préparé');
  const liste = lireJson(path.join(m.sortie, 'modele.json'));
  const h = crypto.createHash('sha256');
  let taille = 0;
  for (const f of liste.morceaux) {
    const o = fs.readFileSync(path.join(m.sortie, f));
    h.update(o);
    taille += o.length;
  }
  if (taille !== liste.taille || h.digest('hex') !== m.empreintes[m.onnx]) throw new Error(`${m.sortie} : modèle incomplet ou abîmé`);
  for (const f of [...AUTRES, ...(nom === 'petit' ? FICHIERS_MOTEUR : [])])
    if (!fs.existsSync(path.join(m.sortie, f))) throw new Error(`${m.sortie} : ${f} manque`);
  for (const l of LANGUES) if (!fs.existsSync(fichierIndex(nom, l))) throw new Error(`${fichierIndex(nom, l)} manque`);
}

/** Modèle ouvert dans Node, comme dans le programme : { vecteur(texte) }. */
export async function ouvrirModele(nom, fils = 1) {
  const ort = await import('onnxruntime-web');
  const { Tokenizer } = await import('@huggingface/tokenizers');
  const { creerEncodeur } = await importerIa();
  ort.env.wasm.numThreads = fils;
  const m = MODELES[nom];
  const session = await ort.InferenceSession.create(new Uint8Array(fs.readFileSync(path.join(m.source, m.onnx))));
  const decoupeur = new Tokenizer(lireJson(path.join(m.source, 'tokenizer.json')), lireJson(path.join(m.source, 'tokenizer_config.json')));
  return creerEncodeur(session, decoupeur, ort.Tensor);
}

let serveur;
/** src/rgie/ia.ts, lu par Vite (il importe d'autres fichiers TypeScript). */
export async function importerIa() {
  if (!serveur) {
    const { createServer } = await import('vite');
    serveur = await createServer({
      root: racine,
      logLevel: 'error',
      configFile: false,
      server: { middlewareMode: true, watch: null, hmr: false },
    });
  }
  return serveur.ssrLoadModule('/src/rgie/ia.ts');
}
export const fermerIa = async () => serveur?.close();

export const donnees = (l) => ({
  ix: lireJson(path.join(racine, 'public', 'rgie', `livre1-${l}.json`)),
  fiches: lireJson(path.join(racine, 'public', 'rgie', `fiches-${l}.json`)).fiches,
});
export function lireIndex(ia, nom, l) {
  const b = fs.readFileSync(fichierIndex(nom, l));
  return ia.lireIndexIa(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
}

/** Vecteurs déjà calculés d'un modèle et d'une langue, retrouvés par l'empreinte de leur texte. */
export function ouvrirCalculs(nom, l, dimension) {
  const base = path.join(SOURCES, 'calculs', `${nom}-${l}`);
  fs.mkdirSync(path.dirname(base), { recursive: true });
  const connus = new Map();
  if (fs.existsSync(base + '.txt')) {
    const cles = fs
      .readFileSync(base + '.txt', 'utf8')
      .split('\n')
      .filter(Boolean);
    const b = fs.readFileSync(base + '.bin');
    cles.forEach((c, i) => {
      const o = i * dimension * 4;
      if (o + dimension * 4 <= b.length)
        connus.set(c, new Float32Array(b.buffer.slice(b.byteOffset + o, b.byteOffset + o + dimension * 4)));
    });
  }
  const cle = (t) => crypto.createHash('sha1').update(t).digest('hex');
  return {
    lire: (t) => connus.get(cle(t)),
    garder(t, v) {
      connus.set(cle(t), v);
      fs.appendFileSync(base + '.bin', Buffer.from(v.buffer, v.byteOffset, v.byteLength));
      fs.appendFileSync(base + '.txt', cle(t) + '\n');
    },
  };
}

async function preparerIndex(nom, l, fils) {
  // Deux calculs du même index mélangeraient leurs résultats : le second s'arrête.
  const verrou = path.join(SOURCES, 'calculs', `${nom}-${l}.en-cours`);
  fs.mkdirSync(path.dirname(verrou), { recursive: true });
  if (fs.existsSync(verrou)) {
    try {
      process.kill(Number(fs.readFileSync(verrou, 'utf8')), 0);
      throw new Error(`${nom} ${l} : déjà en cours`);
    } catch (e) {
      if (e.code !== 'ESRCH') throw e;
    }
  }
  fs.writeFileSync(verrou, String(process.pid));
  const ia = await importerIa();
  const { ix, fiches } = donnees(l);
  const modele = ia.MODELES_IA[nom];
  const { textes } = ia.textesIa(ix, fiches, modele);
  const calculs = ouvrirCalculs(nom, l, modele.dimension);
  const reste = textes.filter((t) => !calculs.lire(t));
  const t0 = Date.now();
  if (reste.length) {
    const encodeur = await ouvrirModele(nom, fils);
    for (let i = 0; i < reste.length; i++) {
      if (!calculs.lire(reste[i])) calculs.garder(reste[i], await encodeur.vecteur(reste[i]));
      if (i % 200 === 199) console.log(`${nom} ${l} : ${i + 1} / ${reste.length}, ${Math.round((Date.now() - t0) / 1000)} s`);
    }
  }
  fs.writeFileSync(
    fichierIndex(nom, l),
    ia.ecrireIndexIa(
      ix,
      modele,
      textes,
      textes.map((t) => calculs.lire(t)),
    ),
  );
  fs.rmSync(verrou);
  console.log(`${nom} ${l} : ${textes.length} textes, ${reste.length} calculés en ${Math.round((Date.now() - t0) / 1000)} s`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args.includes('--verifier')) {
    verifierModele('petit');
    console.log('modèle et index : complets et intacts');
  } else if (args[0] === '--index') {
    await preparerIndex(args[1], args[2], Number(args[3] ?? 1));
    process.exit(0);
  } else {
    for (const nom of Object.keys(MODELES)) preparerModele(nom);
    if (!args.includes('--modele')) {
      // Un programme par index : la mémoire du moteur est rendue à chaque fois.
      for (const nom of Object.keys(MODELES))
        for (const l of LANGUES)
          await new Promise((ok, non) =>
            spawn(process.execPath, [fileURLToPath(import.meta.url), '--index', nom, l, '6'], { stdio: 'inherit' }).on('exit', (c) =>
              c ? non(new Error(`${nom} ${l}`)) : ok(),
            ),
          );
      for (const nom of Object.keys(MODELES)) verifierModele(nom);
    }
  }
}
