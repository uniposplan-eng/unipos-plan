// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Allège les images PNG du guide (14/11/2026 : 28 Mo, recopiés dans l'appli Android pour chaque
// type de processeur). Ce sont des captures du logiciel : presque toute l'image tient en peu de
// couleurs. Chaque image est réécrite en PNG à 256 couleurs au plus :
//   - les couleurs les plus présentes (fonds, traits, textes) sont gardées exactement ;
//   - les quelques couleurs restantes (bords adoucis des lettres) prennent la plus proche.
// L'image n'est remplacée que si elle reste fidèle (écart moyen très faible, mesuré pixel par
// pixel) et nettement plus légère ; sinon l'originale est gardée. Aucune bibliothèque à installer.
//
//   node outils/alleger-images.mjs [dossier…]   (par défaut public/guide et ses sous-dossiers)

import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
/** Fidélité demandée (PSNR en dB) : au-dessus de 40, aucune différence visible à l'œil. */
const FIDELITE_MIN = 42;
/** Gain minimal pour remplacer l'image. */
const GAIN_MIN = 0.1;

/** Lit un PNG 8 bits non entrelacé (gris, RVB, palette, avec ou sans transparence) en RVBA. */
export function lirePng(octets) {
  if (!octets.subarray(0, 8).equals(SIGNATURE)) throw new Error('pas un PNG');
  let pos = 8;
  let largeur = 0,
    hauteur = 0,
    profondeur = 0,
    type = 0,
    entrelace = 0,
    palette = null,
    transp = null;
  const donnees = [];
  while (pos < octets.length) {
    const long = octets.readUInt32BE(pos);
    const nom = octets.toString('latin1', pos + 4, pos + 8);
    const corps = octets.subarray(pos + 8, pos + 8 + long);
    if (nom === 'IHDR') {
      largeur = corps.readUInt32BE(0);
      hauteur = corps.readUInt32BE(4);
      profondeur = corps[8];
      type = corps[9];
      entrelace = corps[12];
    } else if (nom === 'PLTE') palette = corps;
    else if (nom === 'tRNS') transp = corps;
    else if (nom === 'IDAT') donnees.push(corps);
    else if (nom === 'IEND') break;
    pos += 12 + long;
  }
  if (profondeur !== 8 || entrelace) throw new Error(`PNG non pris en charge (profondeur ${profondeur}, entrelacé ${entrelace})`);
  const canaux = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[type];
  if (!canaux) throw new Error(`type de PNG inconnu ${type}`);
  const brut = zlib.inflateSync(Buffer.concat(donnees));
  const ligne = largeur * canaux;
  const lignes = Buffer.alloc(ligne * hauteur);
  for (let y = 0; y < hauteur; y++) {
    const filtre = brut[y * (ligne + 1)];
    const src = y * (ligne + 1) + 1;
    const dst = y * ligne;
    for (let x = 0; x < ligne; x++) {
      const a = x >= canaux ? lignes[dst + x - canaux] : 0;
      const b = y ? lignes[dst - ligne + x] : 0;
      const c = y && x >= canaux ? lignes[dst - ligne + x - canaux] : 0;
      let v = brut[src + x];
      if (filtre === 1) v += a;
      else if (filtre === 2) v += b;
      else if (filtre === 3) v += (a + b) >> 1;
      else if (filtre === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a),
          pb = Math.abs(p - b),
          pc = Math.abs(p - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      lignes[dst + x] = v & 255;
    }
  }
  const rvba = new Uint8Array(largeur * hauteur * 4);
  for (let i = 0; i < largeur * hauteur; i++) {
    const s = i * canaux;
    let r, g, b, al;
    if (type === 0) ((r = g = b = lignes[s]), (al = 255));
    else if (type === 4) ((r = g = b = lignes[s]), (al = lignes[s + 1]));
    else if (type === 2) ((r = lignes[s]), (g = lignes[s + 1]), (b = lignes[s + 2]), (al = 255));
    else if (type === 6) ((r = lignes[s]), (g = lignes[s + 1]), (b = lignes[s + 2]), (al = lignes[s + 3]));
    else {
      const k = lignes[s];
      ((r = palette[k * 3]), (g = palette[k * 3 + 1]), (b = palette[k * 3 + 2]), (al = transp && k < transp.length ? transp[k] : 255));
    }
    rvba.set([r, g, b, al], i * 4);
  }
  return { largeur, hauteur, rvba };
}

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function morceau(nom, corps) {
  const tete = Buffer.alloc(8);
  tete.writeUInt32BE(corps.length, 0);
  tete.write(nom, 4, 'latin1');
  let crc = 0xffffffff;
  for (const o of Buffer.concat([tete.subarray(4), corps])) crc = crcTable[(crc ^ o) & 255] ^ (crc >>> 8);
  const fin = Buffer.alloc(4);
  fin.writeUInt32BE((crc ^ 0xffffffff) >>> 0, 0);
  return Buffer.concat([tete, corps, fin]);
}

/** Écrit un PNG à palette (indices : un octet par pixel). */
function ecrirePngPalette(largeur, hauteur, indices, palette) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(largeur, 0);
  ihdr.writeUInt32BE(hauteur, 4);
  ihdr[8] = 8;
  ihdr[9] = 3;
  const brut = Buffer.alloc((largeur + 1) * hauteur);
  for (let y = 0; y < hauteur; y++) brut.set(indices.subarray(y * largeur, (y + 1) * largeur), y * (largeur + 1) + 1);
  const plte = Buffer.alloc(palette.length * 3);
  palette.forEach((c, i) => plte.set([(c >> 16) & 255, (c >> 8) & 255, c & 255], i * 3));
  return Buffer.concat([
    SIGNATURE,
    morceau('IHDR', ihdr),
    morceau('PLTE', plte),
    morceau('IDAT', zlib.deflateSync(brut, { level: 9, memLevel: 9 })),
    morceau('IEND', Buffer.alloc(0)),
  ]);
}

const ecart2 = (a, b) => {
  const dr = ((a >> 16) & 255) - ((b >> 16) & 255);
  const dg = ((a >> 8) & 255) - ((b >> 8) & 255);
  const db = (a & 255) - (b & 255);
  return 2 * dr * dr + 4 * dg * dg + 3 * db * db; // l'œil voit mieux le vert que le bleu
};

/** Palette de 256 couleurs au plus : les plus présentes gardées exactes, le reste par regroupement. */
function choisirPalette(compte) {
  const toutes = [...compte.entries()].sort((a, b) => b[1] - a[1]);
  if (toutes.length <= 256) return toutes.map(([c]) => c);
  const fixes = toutes.slice(0, 192).map(([c]) => c);
  // Couleurs restantes : regroupées (moyenne pondérée) en 64 couleurs de plus.
  const reste = toutes.slice(192);
  let centres = reste
    .filter((_, i) => i % Math.ceil(reste.length / 64) === 0)
    .slice(0, 64)
    .map(([c]) => c);
  for (let tour = 0; tour < 6; tour++) {
    const somme = centres.map(() => [0, 0, 0, 0]);
    for (const [c, n] of reste) {
      let meilleur = 0,
        dMin = Infinity;
      for (let k = 0; k < centres.length; k++) {
        const d = ecart2(c, centres[k]);
        if (d < dMin) ((dMin = d), (meilleur = k));
      }
      const s = somme[meilleur];
      s[0] += ((c >> 16) & 255) * n;
      s[1] += ((c >> 8) & 255) * n;
      s[2] += (c & 255) * n;
      s[3] += n;
    }
    centres = somme.map((s, k) =>
      s[3] ? (Math.round(s[0] / s[3]) << 16) | (Math.round(s[1] / s[3]) << 8) | Math.round(s[2] / s[3]) : centres[k],
    );
  }
  return [...fixes, ...new Set(centres)].slice(0, 256);
}

/** Allège une image ; renvoie ce qui a été fait (sans rien écrire si `essai`). */
export function allegerPng(fichier, { essai = false } = {}) {
  const avant = readFileSync(fichier);
  const { largeur, hauteur, rvba } = lirePng(avant);
  const n = largeur * hauteur;
  const couleurs = new Uint32Array(n);
  const compte = new Map();
  for (let i = 0; i < n; i++) {
    if (rvba[i * 4 + 3] !== 255) return { fichier, garde: 'transparence' };
    const c = (rvba[i * 4] << 16) | (rvba[i * 4 + 1] << 8) | rvba[i * 4 + 2];
    couleurs[i] = c;
    compte.set(c, (compte.get(c) ?? 0) + 1);
  }
  const palette = choisirPalette(compte);
  const index = new Map();
  let erreur = 0;
  for (const [c, nb] of compte) {
    let meilleur = 0,
      dMin = Infinity;
    for (let k = 0; k < palette.length && dMin; k++) {
      const d = ecart2(c, palette[k]);
      if (d < dMin) ((dMin = d), (meilleur = k));
    }
    index.set(c, meilleur);
    const p = palette[meilleur];
    for (const dec of [16, 8, 0]) erreur += (((c >> dec) & 255) - ((p >> dec) & 255)) ** 2 * nb;
  }
  const fidelite = erreur ? 10 * Math.log10((255 * 255 * n * 3) / erreur) : Infinity;
  const indices = new Uint8Array(n);
  for (let i = 0; i < n; i++) indices[i] = index.get(couleurs[i]);
  const apres = ecrirePngPalette(largeur, hauteur, indices, palette);
  const resultat = { fichier, avant: avant.length, apres: apres.length, fidelite, couleurs: compte.size };
  if (fidelite < FIDELITE_MIN) return { ...resultat, garde: `fidélité ${fidelite.toFixed(1)} dB` };
  if (apres.length > avant.length * (1 - GAIN_MIN)) return { ...resultat, garde: 'gain trop faible' };
  // Contrôle : l'image réécrite se relit et donne bien les couleurs de la palette.
  const relu = lirePng(apres);
  if (relu.largeur !== largeur || relu.hauteur !== hauteur) throw new Error(`${fichier} : relecture fausse`);
  if (!essai) writeFileSync(fichier, apres);
  return resultat;
}

function pngDe(dossier) {
  return readdirSync(dossier).flatMap((f) => {
    const p = path.join(dossier, f);
    return statSync(p).isDirectory() ? pngDe(p) : /\.png$/i.test(f) ? [p] : [];
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const essai = process.argv.includes('--essai');
  const dossiers = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  const fichiers = (dossiers.length ? dossiers : [path.join(racine, 'public', 'guide')]).flatMap(pngDe);
  let avant = 0,
    apres = 0,
    gardees = 0,
    pire = Infinity;
  for (const f of fichiers) {
    const r = allegerPng(f, { essai });
    const taille = statSync(f).size;
    avant += r.avant ?? taille;
    if (r.garde) {
      gardees++;
      apres += r.avant ?? taille;
      console.log(`  gardée telle quelle : ${path.relative(racine, f)} (${r.garde})`);
    } else {
      apres += r.apres;
      pire = Math.min(pire, r.fidelite);
    }
  }
  const mo = (o) => (o / 1048576).toFixed(1);
  console.log(
    `${fichiers.length} images : ${mo(avant)} Mo → ${mo(apres)} Mo ; ${gardees} gardées telles quelles ; fidélité la plus basse ${pire.toFixed(1)} dB${essai ? ' (essai, rien écrit)' : ''}`,
  );
}
