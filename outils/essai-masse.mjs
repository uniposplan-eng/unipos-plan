// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Essai en masse : des centaines de schémas tirés au hasard (graine fixe, donc rejouables), posés
// comme dans le programme (points d'insertion de la disposition, entrées de la bibliothèque), avec
// des options changées au hasard. Pour chaque schéma : disposition (chaque coffret), numérotation,
// vérification RGIE, étiquettes, légende, liste des circuits, pages imprimées, plan (placables),
// enregistrement puis réouverture. Aucune exception, aucun nombre faux, aucun texte posé sur un autre.
//
//   node outils/essai-masse.mjs [nombre de schémas] [graine] [éléments par schéma]

import { createServer } from 'vite';
import { graineDuJour } from './commun.mjs';

const NOMBRE = Number(process.argv[2] ?? 200);
const GRAINE = graineDuJour(process.argv[3]);
const TAILLE = Number(process.argv[4] ?? 40);

const s = await createServer({ root: process.cwd(), logLevel: 'error', server: { middlewareMode: true } });
const charger = (f) => s.ssrLoadModule(f);
const { nouveauDocument } = await charger('/src/modele/document.ts');
const { versTexte, lireTexte } = await charger('/src/modele/fichier.ts');
const { numeroter, numerosDifferentiels, reperesRelais } = await charger('/src/modele/numerotation.ts');
const { insererEnfant, insererEntre, reprendre, trouver, parcourir, modifierProprietes, supprimer, deplacerBranche, rangerCoffret } =
  await charger('/src/modele/arbre.ts');
const { typeElement } = await charger('/src/modele/elements.ts');
const { listeCoffrets } = await charger('/src/modele/coffrets.ts');
const { disposer, emplacementAccepte, boiteEtiquette } = await charger('/src/schema/disposition.ts');
const { dispositionContenuSvg, dispositionVersSvg } = await charger('/src/schema/rendu-svg.ts');
const { ENTREES, instancier, appliquerDefauts, placesDe } = await charger('/src/editeur/bibliotheque.ts');
const { REGLAGES_PAR_DEFAUT } = await charger('/src/config/reglages.ts');
const { numeroterNouveaux } = await charger('/src/modele/numerotation.ts');
const { verifier } = await charger('/src/verification/regles.ts');
const { construirePages, OPTIONS_PAR_DEFAUT, casesEtiquettes, legende, listeCircuits } = await charger('/src/impression/pages.ts');
const { placables } = await charger('/src/plan/symboles-plan.ts');
// Langue des textes posés et dessinés (LANGUE=nl ou de) : les textes traduits, souvent plus longs,
// ne doivent pas se chevaucher davantage.
if (process.env.LANGUE) {
  const { readFileSync } = await import('node:fs');
  const { reglerLangueEssai } = await charger('/src/langues/index.ts');
  reglerLangueEssai(process.env.LANGUE, JSON.parse(readFileSync(`src/langues/${process.env.LANGUE}.json`, 'utf8')));
}

// Tirage au hasard rejouable (mulberry32).
let graine = GRAINE >>> 0;
const hasard = () => {
  graine = (graine + 0x6d2b79f5) >>> 0;
  let t = graine;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const un = (liste) => liste[Math.floor(hasard() * liste.length)];

const entrees = ENTREES.filter((e) => !e.deplace);
const defauts = REGLAGES_PAR_DEFAUT.defauts;

/** Pose une entrée comme le programme (editeur/actions.ts, inserer). */
function poser(racine, action, entree) {
  const nouveau = instancier(appliquerDefauts(entree, defauts));
  const freres = (entree.freres ?? []).map((m) => instancier(appliquerDefauts({ ...entree, modele: m }, defauts)));
  numeroterNouveaux(racine, [nouveau, ...freres]);
  let r = racine;
  if (action.type === 'enfant') r = insererEnfant(racine, action.parent, nouveau, action.index);
  else if (action.type === 'entre') r = insererEntre(racine, action.parent, action.enfant, nouveau);
  else r = reprendre(racine, action.parent, nouveau);
  const pos = trouver(r, nouveau.id);
  if (pos?.parent) freres.forEach((f, i) => (r = insererEnfant(r, pos.parent.id, f, pos.index + 1 + i)));
  return r;
}

/** Une valeur au hasard que le panneau des propriétés peut donner (parfois une valeur idiote, mais du bon genre). */
function valeurAuHasard(c) {
  const idiot = hasard() < 0.08;
  switch (c.type) {
    case 'oui-non':
      return hasard() < 0.5;
    case 'nombre':
      return idiot ? un([c.min, c.max]) : c.min + Math.floor(hasard() * (c.max - c.min + 1));
    case 'choix':
      return un(c.choix).valeur;
    case 'plusieurs':
      return c.choix.filter(() => hasard() < 0.4).map((x) => x.valeur);
    case 'liste-textes':
      return idiot ? ['', 'x'.repeat(80)] : ['Salon', 'Cuisine'];
    case 'valeur':
      if (!idiot) return un(c.suggestions);
      return c.nombre ? un(['', 'abc', -5, 0, 100000, 4.5, 0.001]) : un(['', 'abc', '-5', '100000', '4,5', 'x'.repeat(60)]);
    case 'texte':
      return idiot
        ? un(['', 'Prises cuisine plan de travail côté fenêtre et frigo', '<b>&"\'</b>', '   '])
        : un(c.suggestions?.length ? c.suggestions : ['Salon', 'Garage', 'A1']);
  }
  return undefined;
}

const problemes = new Map(); // genre → { nombre, exemple }
function signaler(genre, detail, cas = '') {
  const p = problemes.get(genre) ?? { nombre: 0, exemples: [], cas: new Map() };
  p.nombre++;
  if (cas) p.cas.set(cas, (p.cas.get(cas) ?? 0) + 1);
  // TOUS=1 : tous les cas, pas seulement les 3 premiers.
  if (p.exemples.length < (process.env.TOUS ? 1000 : 3)) p.exemples.push(detail);
  problemes.set(genre, p);
}

/** Tous les nombres d'un objet sont-ils finis ? (renvoie le chemin du premier qui ne l'est pas) */
function nombreFaux(x, chemin = '') {
  if (typeof x === 'number') return Number.isFinite(x) ? null : chemin || '(racine)';
  if (Array.isArray(x)) {
    for (let i = 0; i < x.length; i++) {
      const r = nombreFaux(x[i], `${chemin}[${i}]`);
      if (r) return r;
    }
  } else if (x && typeof x === 'object' && !(x instanceof Map)) {
    for (const [k, v] of Object.entries(x)) {
      const r = nombreFaux(v, `${chemin}.${k}`);
      if (r) return r;
    }
  }
  return null;
}

const seTouchent = (a, b, marge = 0.2) =>
  a.x + marge < b.x + b.l - marge && b.x + marge < a.x + a.l - marge && a.y + marge < b.y + b.h - marge && b.y + marge < a.y + a.h - marge;
const sorte = (e) => `${e.role}:${typeDe.get(e.noeud) ?? '-'}`;
const texteDe = (e) => e.morceaux.map((m) => m.texte).join('');

/** Chevauchements à regarder de près : ZOOM=« cas » (ex. « caracteristiques:cable / terre ») → une image par cas. */
const zones = new Map();
const zone = (d, a, b, genre, cas) => {
  if (!process.env.ZOOM || zones.has(cas) || !cas.includes(process.env.ZOOM)) return;
  const x = Math.min(a.x, b.x) - 15,
    y = Math.min(a.y, b.y) - 15;
  zones.set(cas, { d, x, y, l: Math.max(a.x + a.l, b.x + b.l) + 15 - x, h: Math.max(a.y + a.h, b.y + b.h) + 15 - y });
};
function controlerDisposition(d, nom, contexte, racine) {
  // Chaque point orange désigne des éléments qui existent ; « entre » : un enfant direct du parent.
  const enfantsDe = new Map();
  if (racine) parcourir(racine, (n) => enfantsDe.set(n.id, new Set(n.enfants.map((x) => x.id))));
  for (const e of racine ? d.emplacements : []) {
    const a = e.action;
    if (!enfantsDe.has(a.parent)) signaler('point orange vers un élément absent', `${contexte} ${nom} ${a.type}`);
    else if (a.type === 'entre' && !enfantsDe.get(a.parent).has(a.enfant))
      signaler(
        'point orange « entre » deux éléments qui ne se suivent pas',
        `${contexte} ${nom} ${typeDe.get(a.parent)} / ${typeDe.get(a.enfant)}`,
      );
    else if (a.type === 'enfant' && (a.index < 0 || a.index > enfantsDe.get(a.parent).size))
      signaler('point orange à une place impossible', `${contexte} ${nom} ${typeDe.get(a.parent)} ${a.index}`);
  }
  for (const e of d.emplacements)
    if (e.action.type === 'entre' && e.action.parent === e.action.enfant)
      signaler('point orange « entre un élément et lui-même »', `${contexte} ${nom} ${typeDe.get(e.action.parent)}`);
  const faux = nombreFaux({ s: d.symboles.map((x) => x.boite), t: d.traits, e: d.etiquettes, b: d.boite });
  if (faux) signaler('nombre faux dans le dessin', `${contexte} ${nom} ${faux}`);
  const svg = dispositionContenuSvg(d);
  if (/NaN|undefined|\[object/.test(svg))
    signaler('NaN ou undefined dans le dessin', `${contexte} ${nom} ${svg.match(/.{40}(NaN|undefined|\[object).{20}/)?.[0]}`);
  const textes = d.etiquettes.filter((e) => texteDe(e).trim()).map((e) => ({ e, b: boiteEtiquette(e) }));
  for (let i = 0; i < textes.length; i++)
    for (let j = i + 1; j < textes.length; j++)
      if (seTouchent(textes[i].b, textes[j].b))
        (zone(d, textes[i].b, textes[j].b, 'textes', `${sorte(textes[i].e)} / ${sorte(textes[j].e)}`),
          signaler(
            'texte sur un autre texte',
            `${contexte} « ${texteDe(textes[i].e)} » / « ${texteDe(textes[j].e)} »`,
            `${sorte(textes[i].e)} / ${sorte(textes[j].e)}`,
          ));
  for (const t of textes)
    for (const sy of d.symboles)
      if (sy.noeud !== t.e.noeud && seTouchent(t.b, sy.boite, 0.4))
        (zone(d, t.b, sy.boite, 'texte-symbole', `${sorte(t.e)} / ${typeDe.get(sy.noeud)}`),
          signaler(
            'texte sur un symbole',
            `${contexte} « ${texteDe(t.e)} » / ${typeDe.get(sy.noeud) ?? sy.noeud}`,
            `${sorte(t.e)} / ${typeDe.get(sy.noeud)}`,
          ));
  for (let i = 0; i < d.symboles.length; i++)
    for (let j = i + 1; j < d.symboles.length; j++)
      // Deux morceaux d'un même élément (jeu de barres : cadre et point de chaque départ) : normal.
      if (d.symboles[i].noeud !== d.symboles[j].noeud && seTouchent(d.symboles[i].boite, d.symboles[j].boite, 0.4))
        (zone(
          d,
          d.symboles[i].boite,
          d.symboles[j].boite,
          'symboles',
          [typeDe.get(d.symboles[i].noeud), typeDe.get(d.symboles[j].noeud)].sort().join(' / '),
        ),
          signaler(
            'symbole sur un autre symbole',
            `${contexte} ${typeDe.get(d.symboles[i].noeud)} / ${typeDe.get(d.symboles[j].noeud)}`,
            [typeDe.get(d.symboles[i].noeud), typeDe.get(d.symboles[j].noeud)].sort().join(' / '),
          ));
}

const typeDe = new Map();
const typeDe2 = (r, id) => {
  let t = '?';
  parcourir(r, (x) => x.id === id && (t = x.type));
  return t;
};
const essayer = (genre, contexte, f) => {
  try {
    return f();
  } catch (e) {
    signaler(
      `plantage : ${genre}`,
      `${contexte} ${String(e?.stack ?? e)
        .split('\n')
        .slice(0, 9)
        .join(' | ')}`,
    );
    return undefined;
  }
};

let elementsPoses = 0;
const debut = Date.now();
for (let k = 0; k < NOMBRE; k++) {
  const contexte = `[schéma ${k}, graine ${GRAINE}]`;
  const doc = nouveauDocument({
    differentiels30: Math.floor(hasard() * 4),
    calibrePrincipal: un([25, 32, 40, 63]),
    polesPrincipal: un([2, 4]),
  });
  doc.infos.reseau.tension = un(['230 V + N ~ 50 Hz', '3 × 230 V ~ 50 Hz', '3 × 400 V + N ~ 50 Hz', '1 × 400 V + N ~ 50 Hz']);
  doc.infos.reseau.schemaTerre = un(['TT', 'TN-S', 'IT', '']);
  const journal = [];
  for (let i = 0; i < TAILLE; i++) {
    const geste = hasard();
    if (geste < 0.68) {
      const d = essayer('disposition', contexte, () => disposer(doc.schema));
      if (!d) break;
      const entree = un(entrees);
      const libre = hasard() < 0.3;
      const compose = (entree.modele.enfants?.length ?? 0) > 0 || (entree.freres?.length ?? 0) > 0;
      const possibles = d.emplacements.filter((e) => emplacementAccepte(e, placesDe(entree), compose, libre));
      if (!possibles.length) continue;
      const e = un(possibles);
      journal.push(`poser ${entree.id} ${e.action.type}`);
      const r = essayer('pose', `${contexte} ${entree.id} ${JSON.stringify(e.action)}`, () => poser(doc.schema, e.action, entree));
      if (r) {
        doc.schema = rangerCoffret(r);
        elementsPoses++;
      }
    } else if (geste < 0.78) {
      // « Déplacer » (Ctrl+X) : un élément et sa suite vers un point orange permis, comme le programme.
      const d = essayer('disposition', contexte, () => disposer(doc.schema));
      const noeuds = [];
      parcourir(doc.schema, (n, p) => p && p.type !== 'origine' && noeuds.push(n));
      if (!d || !noeuds.length) continue;
      const n = un(noeuds);
      const exclus = new Set();
      parcourir(n, (x) => exclus.add(x.id));
      const libre = hasard() < 0.3;
      const possibles = d.emplacements.filter(
        (e) =>
          emplacementAccepte(e, typeElement(n.type)?.places ?? [], n.enfants.length > 0, libre) &&
          !exclus.has(e.action.parent) &&
          !(e.action.type === 'entre' && exclus.has(e.action.enfant)),
      );
      if (!possibles.length) continue;
      const e = un(possibles);
      journal.push(`déplacer ${n.type} ${e.action.type}`);
      const avant = JSON.stringify(doc.schema).length;
      const r = essayer('déplacement', `${contexte} ${n.type} ${JSON.stringify(e.action)}`, () =>
        rangerCoffret(deplacerBranche(doc.schema, n.id, e.action)),
      );
      if (r) {
        let compte = 0;
        parcourir(r, () => compte++);
        let compteAvant = 0;
        parcourir(doc.schema, () => compteAvant++);
        if (compte !== compteAvant)
          signaler(
            'éléments perdus ou doublés par un déplacement',
            `${contexte} ${n.type} ${compteAvant} → ${compte} (sans rangement : ${(() => {
              let k = 0;
              parcourir(deplacerBranche(doc.schema, n.id, e.action), () => k++);
              return k;
            })()}) ${JSON.stringify(e.action)} ; parent visé ${typeDe2(doc.schema, e.action.parent)}${e.action.enfant ? `, enfant ${typeDe2(doc.schema, e.action.enfant)}` : ''}`,
          );
        doc.schema = r;
      }
    } else if (geste < 0.95) {
      // Changer une option d'un élément au hasard.
      const noeuds = [];
      parcourir(doc.schema, (n) => noeuds.push(n));
      const n = un(noeuds);
      const champs = typeElement(n.type)?.champs ?? [];
      if (!champs.length) continue;
      const c = un(champs);
      const v = valeurAuHasard(c);
      journal.push(`régler ${n.type}.${c.cle} = ${JSON.stringify(v)}`);
      doc.schema = rangerCoffret(modifierProprietes(doc.schema, n.id, { [c.cle]: v }));
    } else {
      // Supprimer un élément (seul ou avec sa branche), comme la touche Suppr.
      const noeuds = [];
      parcourir(doc.schema, (n, p) => p && p.type !== 'origine' && noeuds.push(n));
      if (!noeuds.length) continue;
      const n = un(noeuds);
      journal.push(`supprimer ${n.type}`);
      doc.schema = essayer('suppression', contexte, () => rangerCoffret(supprimer(doc.schema, n.id, hasard() < 0.5))) ?? doc.schema;
    }
  }
  typeDe.clear();
  parcourir(doc.schema, (n) => typeDe.set(n.id, n.type));

  // Chaque coffret dessiné, avec et sans le nom des circuits.
  const coffrets = essayer('liste des coffrets', contexte, () => listeCoffrets(doc.schema)) ?? [];
  for (const c of coffrets) {
    const d = essayer('disposition', contexte, () => disposer(doc.schema, { nomsCircuits: true, coffret: c.id }));
    if (d) controlerDisposition(d, c.nom ?? 'principal', contexte, doc.schema);
  }
  const reperes = essayer('numérotation', contexte, () => numeroter(doc.schema));
  essayer('numéros des différentiels', contexte, () => numerosDifferentiels(doc.schema));
  essayer('repères des relais', contexte, () => reperesRelais(doc.schema));
  for (const nature of ['', 'nouvelle', 'existante'])
    for (const epoque of ['', 'actuel', 'avant-1981', 'ancien-rgie', '2020-2023'])
      essayer('vérification RGIE', contexte, () => verifier(doc.schema, nature, epoque, doc.infos.reseau));
  if (reperes) {
    const cases = essayer('étiquettes', contexte, () => casesEtiquettes(doc.schema, reperes));
    if (cases && /undefined|NaN/.test(JSON.stringify(cases)))
      signaler('undefined dans les étiquettes', `${contexte} ${JSON.stringify(cases).slice(0, 120)}`);
    essayer('liste des circuits', contexte, () => listeCircuits(doc.schema, reperes, 'schema'));
    essayer('liste des circuits', contexte, () => listeCircuits(doc.schema, reperes, 'alphabetique'));
    const pl = essayer('plan (placables)', contexte, () => placables(doc.schema, doc.plan.libres, reperes));
    if (pl && nombreFaux(pl.map((p) => p.nombre))) signaler('nombre faux sur le plan', contexte);
  }
  essayer('légende', contexte, () => legende(doc.schema));
  if (k % 5 === 0)
    for (const format of ['A4', 'A3']) {
      const pages = essayer('pages imprimées', contexte, () =>
        construirePages(doc, { ...OPTIONS_PAR_DEFAUT, format, garde: true, journal: true, plan: true }),
      );
      for (const p of pages ?? [])
        if (/NaN|undefined|\[object/.test(p.svg))
          signaler(
            'NaN ou undefined à l’impression',
            `${contexte} page ${p.genre} ${p.svg.match(/.{40}(NaN|undefined|\[object).{20}/)?.[0]}`,
          );
    }
  // GARDER=6,11 : ces schémas sont écrits dans le dossier GARDER_DANS, pour les regarder (npm run image).
  if ((process.env.GARDER ?? '').split(',').includes(String(k)))
    (await import('node:fs')).writeFileSync(`${process.env.GARDER_DANS ?? '.'}/masse-${GRAINE}-${k}.unipos`, versTexte(doc));
  // Enregistrer puis rouvrir : le même dossier.
  const texte = essayer('enregistrement', contexte, () => versTexte(doc));
  if (texte) {
    const relu = essayer('réouverture', contexte, () => lireTexte(texte));
    const doc2 = relu?.document ?? relu?.doc ?? relu;
    if (doc2 && JSON.stringify(doc2.schema) !== JSON.stringify(doc.schema)) signaler('schéma changé après réouverture', contexte);
    if (doc2 && versTexte(doc2) !== texte) signaler('dossier changé après enregistrer / rouvrir / enregistrer', contexte);
  }
  if (k === NOMBRE - 1 || (k + 1) % 50 === 0)
    console.log(`${k + 1} schémas, ${elementsPoses} éléments posés, ${Math.round((Date.now() - debut) / 1000)} s`);
}

if (zones.size) {
  const { chromium, webkit } = await import('playwright');
  const nav = await (await import('./navigateur-essai.mjs')).lancerNavigateur();
  const page = await nav.newPage();
  let i = 0;
  for (const [cas, z] of zones) {
    const svg = dispositionVersSvg(z.d, 8).replace(
      /viewBox="[^"]*" width="[^"]*" height="[^"]*"/,
      `viewBox="${z.x} ${z.y} ${z.l} ${z.h}" width="${z.l * 8}" height="${z.h * 8}"`,
    );
    await page.setContent(`<body style="margin:0;background:#fff">${svg}</body>`);
    const chemin = `${process.env.GARDER_DANS ?? '.'}/zoom-${++i}.png`;
    await page.locator('svg').first().screenshot({ path: chemin });
    console.log(`Zoom ${cas} : ${chemin}`);
  }
  await nav.close();
}
console.log(`\nGraine ${GRAINE} : ${NOMBRE} schémas, ${elementsPoses} éléments posés.`);
if (!problemes.size) console.log('Aucun problème trouvé.');
for (const [genre, p] of [...problemes].sort((a, b) => b[1].nombre - a[1].nombre)) {
  console.log(`\n${genre} : ${p.nombre} fois`);
  for (const x of p.exemples) console.log(`   ${x.slice(0, 400)}`);
  for (const [c, n] of [...p.cas].sort((a, b) => b[1] - a[1]).slice(0, 15)) console.log(`     ${n} × ${c}`);
}
await s.close();
process.exitCode = problemes.size ? 1 : 0;
