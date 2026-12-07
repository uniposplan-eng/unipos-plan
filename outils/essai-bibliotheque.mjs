// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Pose chaque élément de la bibliothèque dans un schéma (seul, puis deux fois de suite) et
// contrôle le dessin : aucun texte ne doit toucher un symbole, un autre texte ou un fil.
//
//   npm run essai:bibliotheque              →  tous les éléments
//   npm run essai:bibliotheque -- borne     →  seulement ceux dont l'identifiant ou le nom contient « borne »

import { createServer } from 'vite';

const filtre = (process.argv[2] ?? '').toLowerCase();
const s = await createServer({ root: process.cwd(), logLevel: 'error', server: { middlewareMode: true } });
const { nouveauDocument, creerNoeud } = await s.ssrLoadModule('/src/modele/document.ts');
const { ENTREES, instancier } = await s.ssrLoadModule('/src/editeur/bibliotheque.ts');
const { disposer, boiteEtiquette } = await s.ssrLoadModule('/src/schema/disposition.ts');
const { contourTexte } = await s.ssrLoadModule('/src/symboles/controle.ts');

const r = (b, m = 0.3) => ({ x: b.x + m, y: b.y + m, l: b.l - 2 * m, h: b.h - 2 * m });
const touche = (a, b) => a.l > 0 && b.l > 0 && a.x < b.x + b.l && b.x < a.x + a.l && a.y < b.y + b.h && b.y < a.y + a.h;
const fil = (t) => ({
  x: Math.min(t.x1, t.x2) - 0.1,
  y: Math.min(t.y1, t.y2) - 0.1,
  l: Math.abs(t.x2 - t.x1) + 0.2,
  h: Math.abs(t.y2 - t.y1) + 0.2,
});
const TETE = ['differentiel', 'disjoncteur', 'interrupteur-general', 'fusible'];

/** Défauts de dessin d'un schéma : paires d'objets (symbole ou texte) qui se touchent. */
function defauts(doc) {
  const types = new Map();
  const parcourir = (n) => (types.set(n.id, n.type), n.enfants.forEach(parcourir));
  parcourir(doc.schema);
  const d = disposer(doc.schema);
  const objets = [
    ...d.symboles.map((x) => ({ noeud: x.noeud, b: r(x.boite), t: types.get(x.noeud), texte: false })),
    ...d.etiquettes.map((x) => ({
      noeud: x.noeud,
      b: r(boiteEtiquette(x)),
      t: `« ${x.morceaux.map((m) => m.texte).join('')} » (${types.get(x.noeud)})`,
      texte: true,
    })),
  ];
  const res = [];
  for (let i = 0; i < objets.length; i++)
    for (let j = i + 1; j < objets.length; j++) {
      const [a, b] = [objets[i], objets[j]];
      if (a.noeud !== b.noeud && (a.texte || b.texte) && touche(a.b, b.b)) res.push(`${a.t} / ${b.t}`);
    }
  // Textes écrits dans le dessin d'un symbole (ex. « RDC-DD 6 mA » sous une borne).
  for (const x of d.symboles)
    for (const p of x.dessin.primitives.filter((p) => p.type === 'texte')) {
      const pts = contourTexte(p);
      const xs = pts.map((q) => q[0]);
      const ys = pts.map((q) => q[1]);
      const b = { x: Math.min(...xs), y: Math.min(...ys), l: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
      const texte = typeof p.texte === 'string' ? p.texte : p.texte.map((m) => m.texte).join('');
      objets.push({ noeud: x.noeud, b: r(b), t: `« ${texte} » (dans ${types.get(x.noeud)})`, texte: true });
    }
  // Texte et fil : au moins 0,3 mm d'écart (la boîte du texte est agrandie au lieu d'être réduite).
  for (const e of objets.filter((o) => o.texte)) for (const t of d.traits) if (touche(r(e.b, -0.6), fil(t))) res.push(`${e.t} / fil`);
  return res;
}

let total = 0;
let essayes = 0;
for (const e of ENTREES) {
  if (e.id === 'texte' || (filtre && !`${e.id} ${e.nom}`.toLowerCase().includes(filtre))) continue;
  essayes++;
  const doc = nouveauDocument();
  const tableau = doc.schema.enfants[0].enfants[0].enfants[0].enfants[0].enfants[1]; // le 300 mA, dans le coffret (après le câble compteur → coffret)
  const poser = () =>
    TETE.includes(e.modele.type)
      ? instancier(e.modele)
      : creerNoeud('disjoncteur', { calibre: 16 }, [creerNoeud('cable', { section: 2.5 }, [instancier(e.modele)])]);
  tableau.enfants.push(poser(), poser());
  const pb = [...new Set(defauts(doc))];
  if (pb.length) {
    total += pb.length;
    console.log(`${e.id} (${e.nom}) :\n  ${pb.slice(0, 8).join('\n  ')}`);
  }
}
await s.close();
console.log(`${essayes} éléments essayés : ${total ? total + ' contacts' : 'aucun chevauchement'}`);
