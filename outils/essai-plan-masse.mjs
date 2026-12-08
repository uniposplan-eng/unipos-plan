// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Essai en masse du plan de position (nuit du 2/11/2026) : des schémas tirés au hasard (graine fixe),
// puis des pages de plan avec tous les éléments de construction (murs droits et ronds, portes de
// chaque modèle, fenêtres, garages, escaliers, cotes, textes, dessins d'objets, images) et tous les
// symboles posables (ceux du schéma et les symboles libres), tournés, agrandis, en miroir, collés au
// mur, rangés contre le mur. Pour chaque dossier : dessin de chaque page, échelle, impression A4 et
// A3, enregistrement puis réouverture. Aucune exception, aucun nombre faux.
//
//   node outils/essai-plan-masse.mjs [nombre de dossiers] [graine]

import { createServer } from 'vite';

const NOMBRE = Number(process.argv[2] ?? 100);
const GRAINE = Number(process.argv[3] ?? 1);

const s = await createServer({ root: process.cwd(), logLevel: 'error', server: { middlewareMode: true } });
const charger = (f) => s.ssrLoadModule(f);
const { nouveauDocument, creerNoeud } = await charger('/src/modele/document.ts');
const { versTexte, lireTexte } = await charger('/src/modele/fichier.ts');
const { numeroter, numeroterNouveaux } = await charger('/src/modele/numerotation.ts');
const { insererEnfant, insererEntre, reprendre, trouver } = await charger('/src/modele/arbre.ts');
const { nouvellePage, nouvelleSymbolePlace } = await charger('/src/modele/plan.ts');
const { disposer, emplacementAccepte } = await charger('/src/schema/disposition.ts');
const { ENTREES, instancier, appliquerDefauts, placesDe } = await charger('/src/editeur/bibliotheque.ts');
const { REGLAGES_PAR_DEFAUT } = await charger('/src/config/reglages.ts');
const { construirePages, OPTIONS_PAR_DEFAUT } = await charger('/src/impression/pages.ts');
const sp = await charger('/src/plan/symboles-plan.ts');
const { elementsVersSvg, jonctionsEscaliers, boitePage, echellePage, echelleSymboles } = await charger('/src/plan/rendu.ts');
const geo = await charger('/src/plan/geometrie.ts');
const { CLIPARTS } = await charger('/src/plan/cliparts.ts');
const { LIBRES } = await charger('/src/plan/PalettePlan.tsx');
void nouvelleSymbolePlace;

let graine = GRAINE >>> 0;
const hasard = () => {
  graine = (graine + 0x6d2b79f5) >>> 0;
  let t = graine;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const un = (liste) => liste[Math.floor(hasard() * liste.length)];
const entre = (a, b) => a + hasard() * (b - a);
const pt = (m = 12000) => ({ x: Math.round(entre(-m, m)), y: Math.round(entre(-m, m)) });
const entrees = ENTREES.filter((e) => !e.deplace);
const defauts = REGLAGES_PAR_DEFAUT.defauts;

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

const problemes = new Map();
function signaler(genre, detail) {
  const p = problemes.get(genre) ?? { nombre: 0, exemples: [] };
  p.nombre++;
  if (p.exemples.length < 4) p.exemples.push(detail);
  problemes.set(genre, p);
}
const essayer = (genre, contexte, f) => {
  try {
    return f();
  } catch (e) {
    signaler(
      `plantage : ${genre}`,
      `${contexte} ${String(e?.stack ?? e)
        .split('\n')
        .slice(0, 6)
        .join(' | ')}`,
    );
    return undefined;
  }
};
const faux = (svg) => /NaN|undefined|Infinity|\[object/.test(svg);
const extrait = (svg) => svg.match(/.{40}(NaN|undefined|Infinity|\[object).{20}/)?.[0];
let id = 0;
const nid = () => `e${++id}`;

/** Un élément de construction de chaque genre, parfois idiot (longueur nulle, très grand, négatif). */
function elementAuHasard() {
  const idiot = hasard() < 0.1;
  const p1 = pt();
  const p2 = idiot ? un([p1, { x: p1.x + 0.001, y: p1.y }, pt(1e6)]) : pt();
  const ouverture = () => ({ p1, p2: idiot ? p1 : { x: p1.x + entre(400, 2500), y: p1.y }, epaisseur: un([50, 100, 200, 0, -10]) });
  switch (
    un([
      'mur',
      'mur',
      'murRond',
      'fenetre',
      'porte',
      'garage',
      'escalier',
      'tournant',
      'rectangle',
      'zone',
      'ligne',
      'cote',
      'texte',
      'clipart',
    ])
  ) {
    case 'mur':
      return { id: nid(), type: 'mur', p1, p2, epaisseur: un([50, 100, 200, idiot ? 0 : 100]), fleche: 0 };
    case 'murRond':
      return {
        id: nid(),
        type: 'mur',
        p1,
        p2,
        epaisseur: un([50, 100, 200]),
        fleche: idiot ? un([1e7, -1e7, 0.0001]) : entre(-3000, 3000),
      };
    case 'fenetre':
      return { id: nid(), type: 'fenetre', ...ouverture(), ...(hasard() < 0.3 ? { fleche: entre(-800, 800) } : {}) };
    case 'porte':
      return {
        id: nid(),
        type: 'porte',
        ...ouverture(),
        modele: un(['pivotante', 'double', 'coulissante', 'aucune']),
        sens: un(['droite', 'gauche']),
        retournee: hasard() < 0.5,
        ...(hasard() < 0.3 ? { fleche: entre(-800, 800) } : {}),
      };
    case 'garage':
      return { id: nid(), type: 'garage', ...ouverture(), retournee: hasard() < 0.5 };
    case 'escalier':
      return { id: nid(), type: 'escalier', p1, p2, largeur: idiot ? un([0, -500, 1e6]) : entre(700, 1200) };
    case 'tournant':
      return {
        id: nid(),
        type: 'escalier-tournant',
        centre: p1,
        rayon: idiot ? un([0, -5, 1e6]) : entre(600, 1500),
        sensHoraire: hasard() < 0.5,
      };
    case 'rectangle':
      return { id: nid(), type: 'rectangle', centre: p1, largeur: entre(0, 5000), hauteur: entre(0, 5000), angle: entre(-720, 720) };
    case 'zone':
      return {
        id: nid(),
        type: 'zone',
        centre: p1,
        largeur: entre(0, 5000),
        hauteur: entre(0, 5000),
        angle: entre(0, 360),
        couleur: un(['#ff0000', '', 'rouge']),
        transparence: un([0, 50, 100, 150, -20]),
      };
    case 'ligne':
      return { id: nid(), type: 'ligne', p1, p2, epaisseur: un([1, 5, 0]), couleur: un(['#000000', '']) };
    case 'cote':
      return {
        id: nid(),
        type: 'cote',
        p1,
        p2,
        decalage: entre(-1000, 1000),
        unite: un(['mm', 'cm', 'm']),
        avecUnite: hasard() < 0.5,
        valeurFixe: un(['', '', '3,50 m', 'x'.repeat(80)]),
      };
    case 'texte':
      return {
        id: nid(),
        type: 'texte',
        position: p1,
        texte: un(['Salon', '', '<b>&"\'</b>', 'Chambre parentale avec dressing et salle de douche attenante'.repeat(idiot ? 5 : 1)]),
        taille: un([1, 2, 3]),
        angle: entre(-360, 360),
      };
    default: {
      const c = un(CLIPARTS);
      return { id: nid(), type: 'clipart', modele: c.id, centre: p1, largeur: c.largeur, hauteur: c.hauteur, angle: entre(0, 360) };
    }
  }
}

let poses = 0;
const debut = Date.now();
for (let k = 0; k < NOMBRE; k++) {
  const contexte = `[dossier ${k}, graine ${GRAINE}]`;
  const doc = nouveauDocument({ differentiels30: 1 + Math.floor(hasard() * 3) });
  for (let i = 0; i < 30; i++) {
    const d = essayer('disposition', contexte, () => disposer(doc.schema));
    if (!d) break;
    const entree = un(entrees);
    const compose = (entree.modele.enfants?.length ?? 0) > 0 || (entree.freres?.length ?? 0) > 0;
    const possibles = d.emplacements.filter((e) => emplacementAccepte(e, placesDe(entree), compose, false));
    if (!possibles.length) continue;
    const r = essayer('pose dans le schéma', contexte, () => poser(doc.schema, un(possibles).action, entree));
    if (r) doc.schema = r;
  }
  // Tous les symboles libres (prises data, parlophone, sonnette…).
  doc.plan.libres = LIBRES.map((l) => creerNoeud(l.type, l.proprietes ?? {}));
  const reperes = numeroter(doc.schema);
  const liste = essayer('placables', contexte, () => sp.placables(doc.schema, doc.plan.libres, reperes)) ?? [];
  const index = new Map(liste.map((p) => [p.noeud.id, p]));
  doc.plan.pages = [];
  const nPages = 1 + Math.floor(hasard() * 3);
  for (let n = 0; n < nPages; n++) {
    const page = nouvellePage(un(['Rez-de-chaussée', 'Étage', '', 'x'.repeat(100)]));
    if (hasard() < 0.5) page.echelle = { automatique: false, valeur: un([20, 50, 100, 1000, 0, -5]), hauteurSymboles: un([5, 3, 10, 0]) };
    page.lettrer = hasard() < 0.8;
    page.numeroter = hasard() < 0.8;
    if (hasard() < 0.3) page.feuille = pt();
    for (let i = 0; i < 25; i++) page.elements.push(elementAuHasard());
    // Une image (fond ou non) : petite image transparente.
    if (hasard() < 0.3)
      page.elements.push({
        id: nid(),
        type: 'image',
        centre: pt(),
        largeur: entre(100, 20000),
        hauteur: entre(100, 20000),
        angle: entre(0, 360),
        source: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
        fond: hasard() < 0.5,
        bloquee: hasard() < 0.5,
        opacite: un([0, 0.5, 1, 2]),
      });
    doc.plan.pages.push(page);
  }
  // Chaque symbole posable posé (autant de fois que demandé, 3 au plus), sur une page au hasard.
  const murs = (page) => page.elements.filter((e) => e.type === 'mur');
  for (const p of liste) {
    for (let j = 0; j < Math.min(3, Math.max(1, p.nombre)); j++) {
      const page = un(doc.plan.pages);
      const f = essayer('taille des symboles', contexte, () => sp.facteurSymboles(page)) ?? 1;
      let place = {
        id: nid(),
        noeudId: p.noeud.id,
        position: pt(),
        rotation: un([0, 90, 180, 270, entre(-720, 720)]),
        texte: un(['auto', 'haut', 'bas', 'gauche', 'droite']),
        miroirH: hasard() < 0.3,
        miroirV: hasard() < 0.3,
        couleur: un(['', '#ff0000']),
        verrouille: hasard() < 0.2,
        ...(hasard() < 0.3 ? { orientation: un([45, 90, 180, -30]) } : {}),
        ...(hasard() < 0.3 ? { taille: un([0.5, 2, 0.25, 4]) } : {}),
      };
      // Collé au mur le plus proche, puis rangé contre le mur comme à la pose à la main.
      if (p.mural && hasard() < 0.7) {
        const m = un(murs(page));
        if (m) {
          const a = essayer('accroche au mur', contexte, () =>
            sp.accrocherAuMur(geo.milieu(m.p1, m.p2), murs(page), 100000, sp.reculMur(p, f)),
          );
          if (a) place = { ...place, position: a.position, rotation: a.rotation };
          const voisins =
            essayer('dessin des poses', contexte, () => sp.dessinerPoses(page, index, new Set(page.symboles.map((x) => x.id)))) ?? [];
          const r = essayer('rangement contre le mur', contexte, () => sp.rangerContreLeMur(place, p, f, voisins, hasard() < 0.2));
          if (r) {
            place = r.place;
            for (const q of r.pousses) page.symboles = page.symboles.map((x) => (x.id === q.id ? q : x));
          }
          const e = essayer('écart le long du mur', contexte, () =>
            sp.ecarterLeLongDuMur(
              place,
              p,
              f,
              voisins.map((v) => v.coins),
            ),
          );
          if (e) place = e;
        }
      }
      if (geo && JSON.stringify(place).match(/null|NaN/))
        signaler('place fausse après rangement', `${contexte} ${p.noeud.type} ${JSON.stringify(place).slice(0, 200)}`);
      page.symboles.push(place);
      poses++;
    }
  }
  // Gestes sur les éléments : tourner d'un quart, déplacer, tourner autour d'un point.
  for (const page of doc.plan.pages)
    page.elements = page.elements.map((e) => {
      const g = hasard();
      return (
        essayer('geste sur un élément', `${contexte} ${e.type}`, () =>
          g < 0.2
            ? geo.tournerQuart(e)
            : g < 0.4
              ? geo.deplacerElement(e, pt(500))
              : g < 0.5
                ? geo.tournerElementAutour(e, pt(), entre(0, 360))
                : e,
        ) ?? e
      );
    });
  const etat = essayer('état des poses', contexte, () => sp.etatPlacements(doc.plan, index));
  for (const page of doc.plan.pages) {
    const pc = `${contexte} page « ${page.titre.slice(0, 20)} »`;
    const svgE = essayer('dessin des éléments', pc, () => elementsVersSvg(page.elements, { k: 50 }));
    if (svgE && faux(svgE)) signaler('nombre faux dans le dessin des éléments', `${pc} ${extrait(svgE)}`);
    const dessines = essayer('dessin des symboles', pc, () => sp.dessinerPoses(page, index, etat?.valides ?? new Set()));
    for (const d of dessines ?? [])
      if (faux(d.svg)) signaler('nombre faux dans un symbole du plan', `${pc} ${d.placable.noeud.type} ${extrait(d.svg)}`);
    for (const d of dessines ?? []) if (sp.symboleSous(d.pivot, dessines, 50) === undefined) signaler('symbole introuvable au clic', pc);
    const b = essayer('boîte de la page', pc, () => boitePage(page, true));
    if (b && !Object.values(b).every(Number.isFinite)) signaler('boîte de page fausse', `${pc} ${JSON.stringify(b)}`);
    for (const format of ['A4', 'A3']) {
      const e = essayer('échelle', pc, () => echellePage(page, format));
      if (e !== undefined && !(Number.isFinite(e) && e > 0)) signaler('échelle fausse', `${pc} ${format} ${e}`);
    }
    const es = essayer('échelle des symboles', pc, () => echelleSymboles(page));
    if (es !== undefined && !(Number.isFinite(es) && es > 0)) signaler('échelle des symboles fausse', `${pc} ${es}`);
    essayer('jonctions des escaliers', pc, () => jonctionsEscaliers(page.elements.filter((e) => e.type === 'escalier')));
    for (const e of page.elements) {
      const pts = essayer('points d’un élément', `${pc} ${e.type}`, () => geo.pointsElement(e));
      if (pts && !pts.every((q) => Number.isFinite(q.x) && Number.isFinite(q.y)) && JSON.stringify(e).indexOf('null') < 0)
        signaler('points d’un élément faux', `${pc} ${e.type} ${JSON.stringify(e).slice(0, 160)}`);
    }
  }
  for (const format of ['A4', 'A3']) {
    const pages = essayer('impression du plan', contexte, () =>
      construirePages(doc, { ...OPTIONS_PAR_DEFAUT, format, plan: true, schema: false }),
    );
    for (const p of pages ?? []) if (faux(p.svg)) signaler('nombre faux à l’impression du plan', `${contexte} ${format} ${extrait(p.svg)}`);
  }
  const texte = essayer('enregistrement', contexte, () => versTexte(doc));
  if (texte) {
    const relu = essayer('réouverture', contexte, () => lireTexte(texte));
    const doc2 = relu?.document;
    if (doc2 && versTexte(doc2) !== versTexte(lireTexte(versTexte(doc2)).document))
      signaler('plan changé après enregistrer / rouvrir / enregistrer', contexte);
    if (doc2 && doc2.plan.pages.reduce((n, p) => n + p.symboles.length, 0) !== doc.plan.pages.reduce((n, p) => n + p.symboles.length, 0))
      signaler('symboles perdus à la réouverture', contexte);
  }
  if ((k + 1) % 25 === 0) console.log(`${k + 1} dossiers, ${poses} symboles posés, ${Math.round((Date.now() - debut) / 1000)} s`);
}

console.log(`\nGraine ${GRAINE} : ${NOMBRE} dossiers, ${poses} symboles posés.`);
if (!problemes.size) console.log('Aucun problème trouvé.');
for (const [genre, p] of [...problemes].sort((a, b) => b[1].nombre - a[1].nombre)) {
  console.log(`\n${genre} : ${p.nombre} fois`);
  for (const x of p.exemples) console.log(`   ${x.slice(0, 500)}`);
}
await s.close();
process.exitCode = problemes.size ? 1 : 0;
