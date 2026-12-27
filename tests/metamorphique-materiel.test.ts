// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Essais « métamorphiques » du matériel et de la vérification RGIE (voir metamorphique.ts) : le même
// dossier, un peu changé, doit donner une réponse qui change comme prévu.

import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { reglerLangueEssai } from '../src/langues';
import de from '../src/langues/de.json';
import nl from '../src/langues/nl.json';
import { retraduireNoeud } from '../src/editeur/bibliotheque';
import { metreDuDossier } from '../src/materiel/dossier';
import { longueursDuPlan } from '../src/materiel/longueurs';
import { copier, deplacerBranche, insererEnfant, insererEntre, modifierProprietes, supprimer } from '../src/modele/arbre';
import { creerNoeud } from '../src/modele/document';
import { CONSOMMATEURS } from '../src/modele/elements';
import { lireTexte, versTexte } from '../src/modele/fichier';
import { nouvellePage, type ElementPlan, type Point } from '../src/modele/plan';
import type { DocumentUnipos, Noeud } from '../src/modele/types';
import { attribuer } from '../src/plan/raccorder';
import { verifier } from '../src/verification/regles';
import {
  A_RACCORDER,
  avecPages,
  avecSchema,
  changer,
  circuits,
  DEFAUTS,
  differences,
  dossierAuHasard,
  Hasard,
  identifiantsFixes,
  noeuds,
  parentDe,
  poser,
  violations,
  type Cas,
  type Relation,
} from './metamorphique';

identifiantsFixes(2412);
// Pour chercher plus loin : CAS=1000 DEBUT=5000 npx vitest run tests/metamorphique-materiel.test.ts
const DEBUT = Number(process.env.DEBUT ?? 0);
const CAS: Cas[] = Array.from({ length: Number(process.env.CAS ?? 150) }, (_, i) => ({
  numero: DEBUT + i,
  doc: dossierAuHasard(DEBUT + i),
}));
afterAll(() => vi.restoreAllMocks());
afterEach(() => reglerLangueEssai('fr'));

const relation = (phrase: string, r: Relation, cas: readonly Cas[] = CAS) =>
  it(phrase, { timeout: 60_000 }, () => expect(violations(cas, r)).toBe(''));

// ----- Outils -----

const lignes = (d: DocumentUnipos) => metreDuDossier(d).lignes;
const quantites = (d: DocumentUnipos) => new Map(lignes(d).map((l) => [l.cle, l.quantite] as const));
/** Lignes comptées à la pièce : pas les longueurs, ni ce qui est estimé en gros (coffret, bornes, attaches…). */
const pieces = (d: DocumentUnipos) =>
  new Map(
    lignes(d)
      .filter((l) => l.unite === 'piece' && !l.estime && l.quantite !== null)
      .map((l) => [l.cle, l.quantite!] as const),
  );
const combiner = (f: (...x: number[]) => number, ...tables: ReadonlyMap<string, number>[]) => {
  const r = new Map<string, number>();
  for (const k of new Set(tables.flatMap((t) => [...t.keys()]))) {
    const v = f(...tables.map((t) => t.get(k) ?? 0));
    if (Math.abs(v) > 1e-6) r.set(k, Math.round(v * 100) / 100);
  }
  return r;
};
const moins = (a: ReadonlyMap<string, number>, b: ReadonlyMap<string, number>) => combiner((x, y) => x! - y!, a, b);

/** Circuits mélangés : à chaque endroit, les circuits échangent leurs places. */
function melangerCircuits(d: DocumentUnipos, h: Hasard): DocumentUnipos {
  const ids = new Set(circuits(d).map((c) => c.id));
  return avecSchema(
    d,
    changer(d.schema, (n) => {
      const ordre = h.melanger(n.enfants.filter((e) => ids.has(e.id)));
      return ordre.length < 2 ? n : { ...n, enfants: n.enfants.map((e) => (ids.has(e.id) ? ordre.shift()! : e)) };
    }),
  );
}
/** Tous les points d'un plan déplacés de la même façon. */
const bougerPlan = (d: DocumentUnipos, f: (p: Point) => Point): DocumentUnipos =>
  avecPages(d, (page) => ({
    ...page,
    elements: page.elements.map((e) => {
      if ('p1' in e) return { ...e, p1: f(e.p1), p2: f(e.p2) } as ElementPlan;
      if (e.type === 'texte') return { ...e, position: f(e.position) };
      return { ...e, centre: f((e as { centre: Point }).centre) } as ElementPlan;
    }),
    symboles: page.symboles.map((s) => ({ ...s, position: f(s.position) })),
  }));
const longueurs = (d: DocumentUnipos, echelle = 1) => longueursDuPlan(d, {}, echelle);
/** Mêmes longueurs, à un arrondi près (10 cm). */
const memesLongueurs = (a: ReadonlyMap<string, number>, b: ReadonlyMap<string, number>, tolerance = 0.11): string | null => {
  const l: string[] = [];
  for (const k of new Set([...a.keys(), ...b.keys()])) {
    const [x, y] = [a.get(k), b.get(k)];
    if (x === undefined || y === undefined || Math.abs(x - y) > tolerance) l.push(`${k} : ${x} → ${y}`);
  }
  return l.length ? l.join(' | ') : null;
};
const sansPlan = (d: DocumentUnipos): DocumentUnipos => ({ ...d, plan: { pages: [], libres: [] } });
const renommer = (d: DocumentUnipos): DocumentUnipos => {
  let k = 0;
  return avecSchema(
    d,
    changer(d.schema, (n) =>
      n.type === 'disjoncteur' || n.type === 'fusible' ? { ...n, proprietes: { ...n.proprietes, nomCircuit: `Pièce ${++k} & « x »` } } : n,
    ),
  );
};

describe('matériel', () => {
  relation('changer l’ordre des circuits ne change aucune quantité', (d, h) =>
    differences(quantites(d), quantites(melangerCircuits(d, h))),
  );
  relation('renommer les circuits ne change aucune quantité', (d) => differences(quantites(d), quantites(renommer(d))));
  relation('déplacer tout le plan ne change aucune quantité', (d) =>
    differences(quantites(d), quantites(bougerPlan(d, (p) => ({ x: p.x + 12_300, y: p.y - 4_700 })))),
  );
  relation('tourner tout le plan d’un quart de tour ne change aucune longueur de câble', (d) =>
    memesLongueurs(longueurs(d), longueurs(bougerPlan(d, (p) => ({ x: -p.y, y: p.x })))),
  );
  relation('retourner tout le plan en miroir ne change aucune longueur de câble', (d) =>
    memesLongueurs(longueurs(d), longueurs(bougerPlan(d, (p) => ({ x: -p.x, y: p.y })))),
  );
  relation('la part horizontale des câbles double quand l’échelle double (les montées et descentes restent)', (d) => {
    if (d.plan.pages.length > 1) return null; // d'un étage à l'autre, le meilleur passage peut changer avec l'échelle
    const [a, b, c] = [longueurs(d, 1), longueurs(d, 2), longueurs(d, 4)];
    const pas = new Map([...a].map(([k, v]) => [k, 2 * (b.get(k)! - v)] as const));
    const suivant = new Map([...a].map(([k]) => [k, c.get(k)! - b.get(k)!] as const));
    return memesLongueurs(pas, suivant, 0.41);
  });
  relation('l’ordre des murs, des portes et des symboles posés ne change rien', (d, h) =>
    differences(
      quantites(d),
      quantites(avecPages(d, (p) => ({ ...p, elements: h.melanger(p.elements), symboles: h.melanger(p.symboles) }))),
    ),
  );
  relation('un mur dessiné dans l’autre sens, ou en deux morceaux, donne les mêmes câbles', (d, h) =>
    memesLongueurs(
      longueurs(d),
      longueurs(
        avecPages(d, (p) => ({
          ...p,
          elements: p.elements.flatMap((e): ElementPlan[] => {
            if (e.type !== 'mur' || h.chance(0.3)) return [e];
            if (h.chance(0.5)) return [{ ...e, p1: e.p2, p2: e.p1 }];
            const m = { x: (e.p1.x + e.p2.x) / 2, y: (e.p1.y + e.p2.y) / 2 };
            // Coupé à quelques centimètres du bord d'une porte, les deux se soudent (voulu) : la porte change de largeur.
            const bord = (q: Point) => Math.hypot(q.x - m.x, q.y - m.y) < 100;
            if (p.elements.some((x) => x.type === 'porte' && (bord(x.p1) || bord(x.p2)))) return [e];
            return [
              { ...e, p2: m },
              { ...e, id: `${e.id}b`, p1: m },
            ];
          }),
        })),
      ),
    ),
  );
  relation('colorer ou verrouiller les symboles posés, ou déplacer leur repère, ne change aucune quantité', (d) =>
    differences(
      quantites(d),
      quantites(
        avecPages(d, (p) => ({
          ...p,
          symboles: p.symboles.map((s) => ({ ...s, verrouille: true, couleur: '#ff0000', texte: 'haut' as const })),
        })),
      ),
    ),
  );
  relation('copier un circuit entier ajoute exactement son matériel : une 2e copie ajoute autant que la 1re', (d, h) => {
    const base = sansPlan(d);
    const c = circuits(base);
    if (!c.length) return null;
    const x = h.un(c);
    const p = parentDe(base.schema, x.id)!;
    const une = avecSchema(base, insererEnfant(base.schema, p.id, copier(x)));
    const deux = avecSchema(base, insererEnfant(une.schema, p.id, copier(x)));
    const [a, b, e] = [pieces(base), pieces(une), pieces(deux)];
    const ajout = moins(b, a);
    return ajout.size ? differences(ajout, moins(e, b)) : 'rien d’ajouté';
  });
  relation('le matériel d’un circuit ne dépend pas des autres circuits', (d) => {
    const base = sansPlan(d);
    const c = circuits(base);
    const garder = (ids: ReadonlySet<string>) =>
      pieces(
        avecSchema(
          base,
          c.reduce((s, x) => (ids.has(x.id) ? s : supprimer(s, x.id, true)), base.schema),
        ),
      );
    const aucun = garder(new Set());
    const somme = c.reduce((t, x) => combiner((u, v) => u! + v!, t, moins(garder(new Set([x.id])), aucun)), aucun as Map<string, number>);
    return differences(moins(somme, new Map()), moins(pieces(base), new Map()));
  });
  relation('retirer un point retire son matériel et n’en ajoute pas', (d, h) => {
    const points = noeuds(d.schema).filter((n) => CONSOMMATEURS.has(n.type) && !n.enfants.length);
    if (!points.length) return null;
    const x = h.un(points);
    const sans = avecSchema(d, supprimer(d.schema, x.id, false));
    const delta = moins(pieces(d), pieces({ ...sans, plan: { ...d.plan, pages: retirerPoses(d, x.id) } }));
    const plus = [...delta].filter(([, v]) => v < 0);
    return plus.length ? `${x.type} : en plus ${JSON.stringify(plus)}` : null;
  });
  relation('dix mètres de plus tapés sur un câble font dix mètres de plus dans la liste', (d, h) => {
    // Pas le câble du réseau jusqu'au compteur : c'est le gestionnaire qui le pose, il n'est pas dans la liste.
    const cables = noeuds(d.schema).filter((n) => n.type === 'cable' && !noeuds(n).some((e) => e.type === 'compteur'));
    if (!cables.length) return null;
    const x = h.un(cables);
    const avec = (m: number) => quantites(avecSchema(d, modifierProprietes(d.schema, x.id, { longueur: m })));
    const [a, b] = [avec(20), avec(30)];
    const ecarts = [...b].filter(([k, v]) => v !== a.get(k)).map(([k, v]) => [k, (v ?? 0) - (a.get(k) ?? 0)] as const);
    const cable = ecarts.filter(([k]) => k.startsWith('cable') || k === 'pont-colonne');
    return cable.length === 1 && Math.abs(cable[0]![1] - 10) < 0.01 ? null : `${JSON.stringify(x.proprietes)} ${JSON.stringify(ecarts)}`;
  });
  relation('passer un circuit d’un différentiel 30 mA à l’autre du même coffret ne change aucune quantité', (d) => {
    const diffs = noeuds(d.schema).filter((n) => n.type === 'differentiel' && n.proprietes.sensibilite === 30);
    const [a, b] = diffs;
    const c = a?.enfants.find((e) => circuits(d).some((x) => x.id === e.id));
    if (!a || !b || !c || parentDe(d.schema, a.id) !== parentDe(d.schema, b.id)) return null;
    const apres = avecSchema(d, deplacerBranche(d.schema, c.id, { type: 'enfant', parent: b.id, index: 0 }));
    return differences(quantites(d), quantites(apres));
  });
  relation('ajouter une page vide, un meuble, une zone colorée ou un trait ne change aucune quantité', (d) => {
    const centre = { x: 1500, y: 1500 };
    const decor: ElementPlan[] = [
      { id: 'meuble', type: 'clipart', modele: 'baignoire', centre, largeur: 1700, hauteur: 700, angle: 0 },
      { id: 'zone', type: 'zone', centre, largeur: 2000, hauteur: 1000, angle: 0, couleur: '#c0c0c0', transparence: 50 },
      { id: 'trait', type: 'ligne', p1: centre, p2: { x: 9000, y: 200 }, epaisseur: 20, couleur: '#000000' },
    ];
    const plus = avecPages(d, (p) => ({ ...p, elements: [...p.elements, ...decor] }));
    return differences(quantites(d), quantites({ ...plus, plan: { ...plus.plan, pages: [...plus.plan.pages, nouvellePage('2e étage')] } }));
  });
  relation('un symbole posé sur le plan compte autant avant qu’après son attribution à un circuit', (depart, h) => {
    const e = h.un(A_RACCORDER);
    const n = creerNoeud(e.type, structuredClone(e.proprietes));
    const d = { ...sansPlan(depart), plan: { pages: [{ ...nouvellePage(), symboles: [poser(n.id, { x: 0, y: 0 })] }], libres: [n] } };
    const sans = { ...d, plan: { pages: [nouvellePage()], libres: [] } };
    const apres = attribuer(d, [n.id], null, DEFAUTS);
    const vide = supprimer(apres.schema, n.id, false);
    const libre = moins(pieces(d), pieces(sans));
    const range = moins(pieces(apres), pieces({ ...avecSchema(apres, vide), plan: sans.plan }));
    const v = differences(libre, range);
    return v && `${e.id} : ${v}`;
  });
  // Seuls sur le plan, ces trois symboles vont à la sonnette ou à l'alarme ; « à raccorder », ils attendent un circuit.
  const DOUBLE_SENS = A_RACCORDER.filter(
    (e) => ['bouton-poussoir', 'detecteur-mouvement'].includes(e.type) || e.proprietes.type === 'numeroteur',
  );
  const cablesAvec = (depart: DocumentUnipos, e: (typeof DOUBLE_SENS)[number] | null, aRaccorder = true) => {
    const poses = [
      creerNoeud('centrale', { systeme: 'alarme' }),
      creerNoeud('source-sonore', { type: 'sonnette' }),
      ...(e ? [creerNoeud(e.type, { ...structuredClone(e.proprietes), aRaccorder })] : []),
    ];
    const symboles = poses.map((n, i) => poser(n.id, { x: 3000 * i, y: 1000 * i }));
    const d = { ...sansPlan(depart), plan: { pages: [{ ...nouvellePage(), symboles }], libres: poses } };
    return new Map(
      metreDuDossier(d)
        .lignes.filter((l) => l.categorie === 'cables')
        .map((l) => [l.cle, l.quantite ?? 0] as const),
    );
  };
  relation('un bouton, un détecteur ou un numéroteur « à raccorder » ne demande aucun câble de sonnette ou d’alarme', (d, h) => {
    const e = h.un(DOUBLE_SENS);
    const v = differences(cablesAvec(d, null), cablesAvec(d, e));
    return v && `${e.id} : ${v}`;
  });
  it('les mêmes, posés seuls, demandent bien ce câble (sinon la relation ne dirait rien)', () => {
    const d = dossierAuHasard(DEBUT);
    for (const type of ['bouton-poussoir', 'detecteur-mouvement', 'parlophone']) {
      const e = DOUBLE_SENS.find((x) => x.type === type);
      expect(e, type).toBeDefined();
      expect(differences(cablesAvec(d, null), cablesAvec(d, e!, false)), type).not.toBe('');
    }
  });
  relation('enregistrer puis rouvrir ne change aucune quantité', (d) =>
    differences(quantites(d), quantites(lireTexte(versTexte(d)).document!)),
  );
});

function retirerPoses(d: DocumentUnipos, id: string) {
  return d.plan.pages.map((p) => ({ ...p, symboles: p.symboles.filter((s) => s.noeudId !== id) }));
}

// ----- Vérification RGIE -----

type Remarques = ReturnType<typeof verifier>;
const cle = (r: Remarques[number]) => `${r.regle} ${r.gravite} ${r.article} ${[...r.noeuds].sort().join(',')}`;
const table = (l: Remarques) => {
  const t = new Map<string, number>();
  for (const r of l) t.set(cle(r), (t.get(cle(r)) ?? 0) + 1);
  return t;
};
const verif = (n: Noeud, nature: '' | 'nouvelle' | 'existante' = 'nouvelle') => verifier(n, nature, '', { schemaTerre: 'TT' });
const reserve = (cable: boolean) =>
  creerNoeud('disjoncteur', { calibre: 20 }, cable ? [creerNoeud('cable', { typeCable: 'XVB', section: 2.5 })] : []);
const trente = (d: DocumentUnipos) => noeuds(d.schema).filter((n) => n.type === 'differentiel' && n.proprietes.sensibilite === 30);

describe('vérification RGIE', () => {
  relation('changer l’ordre des circuits ne change aucune remarque (à part les lettres)', (d, h) =>
    differences(table(verif(d.schema)), table(verif(melangerCircuits(d, h).schema))),
  );
  relation('renommer les circuits ne change aucune remarque', (d) => differences(table(verif(d.schema)), table(verif(renommer(d).schema))));
  relation('ajouter un disjoncteur de réserve, seul ou avec un câble vide, n’ajoute et ne cache aucune remarque', (d, h) => {
    const diffs = trente(d);
    if (!diffs.length) return null;
    const avec = insererEnfant(d.schema, h.un(diffs).id, reserve(h.chance(0.5)));
    // Une protection sans rien derrière qui reçoit la réserve n'est plus un circuit à elle seule : sa remarque part.
    const vides = new Set(
      noeuds(d.schema)
        .filter((n) => !noeuds(n).some((x) => CONSOMMATEURS.has(x.type)))
        .map((n) => n.id),
    );
    return differences(
      table(verif(d.schema).filter((r) => !vides.has(r.noeuds[0]!))),
      table(verif(avec).filter((r) => !vides.has(r.noeuds[0]!))),
    );
  });
  relation('ajouter un différentiel 30 mA devant un circuit n’ajoute aucune faute de protection', (d, h) => {
    const c = circuits(d);
    if (!c.length) return null;
    const x = h.un(c);
    const avant = new Set(
      verif(d.schema)
        .filter((r) => r.gravite === 'erreur')
        .map(cle),
    );
    const apres = insererEntre(
      d.schema,
      parentDe(d.schema, x.id)!.id,
      x.id,
      creerNoeud('differentiel', { sensibilite: 30, typeDiff: 'A', calibre: 40 }),
    );
    const neuves = verif(apres).filter((r) => r.gravite === 'erreur' && !avant.has(cle(r)));
    return neuves.length ? neuves.map((r) => r.message).join(' | ') : null;
  });
  relation('un câble plus gros ou un disjoncteur plus petit n’ajoute aucune faute de calibre ou de section', (d, h) => {
    const c = circuits(d);
    if (!c.length) return null;
    const x = h.un(c);
    const regles = ['calibre-section', 'section-minimale', 'section-pe'];
    const fautes = (s: Noeud) =>
      new Set(
        verif(s)
          .filter((r) => regles.includes(r.regle))
          .map(cle),
      );
    const avant = fautes(d.schema);
    const gros = changer(d.schema, (n) => n);
    const cables = new Set(
      noeuds(x)
        .filter((n) => n.type === 'cable')
        .map((n) => n.id),
    );
    const s = h.chance(0.5)
      ? modifierProprietes(gros, x.id, { calibre: 6 })
      : changer(gros, (n) => (cables.has(n.id) ? { ...n, proprietes: { ...n.proprietes, section: 16 } } : n));
    const neuves = [...fautes(s)].filter((k) => !avant.has(k));
    return neuves.length ? neuves.join(' | ') : null;
  });
  relation('un disjoncteur plus gros n’enlève jamais une faute de calibre', (d, h) => {
    const c = circuits(d);
    if (!c.length) return null;
    const x = h.un(c);
    const fautes = (s: Noeud) =>
      verif(s)
        .filter((r) => r.regle === 'calibre-section')
        .map(cle);
    const apres = new Set(fautes(modifierProprietes(d.schema, x.id, { calibre: 63, calibreDisjoncteur: 63 })));
    const perdues = fautes(d.schema).filter((k) => !apres.has(k));
    return perdues.length ? perdues.join(' | ') : null;
  });
  relation('montrer un sous-tableau dans son propre onglet ne change aucune remarque', (d) => {
    const s = changer(d.schema, (n) =>
      n.type === 'tableau' ? { ...n, proprietes: { ...n.proprietes, coffretSepare: n.proprietes.coffretSepare !== true } } : n,
    );
    return differences(table(verif(d.schema)), table(verif(s)));
  });
  relation('ajouter une prise à un circuit n’enlève jamais une faute de ce circuit', (d, h) => {
    const cables = circuits(d).flatMap((c) => c.enfants.filter((e) => e.type === 'cable').map((e) => [c, e] as const));
    if (!cables.length) return null;
    const [c, cable] = h.un(cables);
    const de = (s: Noeud) => verif(s).filter((r) => r.gravite === 'erreur' && r.noeuds.some((id) => noeuds(c).some((x) => x.id === id)));
    const apres = new Set(de(insererEnfant(d.schema, cable.id, creerNoeud('prise'))).map((r) => r.regle));
    // « La borne est seule sur son circuit » devient « jamais de prise avec une borne » (même article, plus précis).
    if (apres.has('borne-prise')) apres.add('borne-dediee');
    const perdues = de(d.schema).filter((r) => !apres.has(r.regle));
    return perdues.length ? perdues.map((r) => r.message).join(' | ') : null;
  });
  relation('une installation existante n’a jamais une faute qu’une nouvelle n’aurait pas', (d) => {
    const neuve = new Set(
      verif(d.schema)
        .filter((r) => r.gravite === 'erreur')
        .map((r) => `${r.regle} ${r.noeuds[0]}`),
    );
    const plus = (['', 'existante'] as const).flatMap((n) =>
      verif(d.schema, n).filter((r) => r.gravite === 'erreur' && !neuve.has(`${r.regle} ${r.noeuds[0]}`)),
    );
    return plus.length ? plus.map((r) => r.message).join(' | ') : null;
  });
  // Sauf les remarques faites une seule fois pour toute l'installation (terre, photovoltaïque, deux circuits d'éclairage)
  // ou pour tout un différentiel (chauffage noyé).
  relation('la copie d’un circuit a les mêmes fautes que l’original', (d, h) => {
    const uneFois = ['photovoltaique-mentions', 'terre-absente', 'deux-circuits-eclairage', 'chauffage-noye'];
    const c = circuits(d);
    if (!c.length) return null;
    const x = h.un(c);
    const y = copier(x);
    const s = insererEnfant(d.schema, parentDe(d.schema, x.id)!.id, y);
    const [ix, iy] = [new Set(noeuds(x).map((n) => n.id)), new Set(noeuds(y).map((n) => n.id))];
    const l = verif(s);
    const de = (ids: ReadonlySet<string>) =>
      l
        .filter((r) => !uneFois.includes(r.regle) && r.noeuds.some((id) => ids.has(id)))
        .map((r) => `${r.regle} ${r.gravite}`)
        .sort()
        .join(', ');
    return de(ix) === de(iy) ? null : `${de(ix)} → ${de(iy)}`;
  });
  relation('enregistrer puis rouvrir ne change aucune remarque', (d) =>
    differences(table(verif(d.schema)), table(verif(lireTexte(versTexte(d)).document!.schema))),
  );
});

// ----- Langues -----

describe('langue', () => {
  const DICOS = { nl, de } as Record<'nl' | 'de', Record<string, string>>;
  for (const l of ['nl', 'de'] as const) {
    relation(`${l} : même liste de matériel et même vérification, ligne pour ligne`, (d) => {
      reglerLangueEssai('fr');
      const [q, v] = [quantites(d), table(verif(d.schema))];
      reglerLangueEssai(l, DICOS[l]);
      const [q2, v2] = [quantites(d), table(verif(d.schema))];
      const x = lignes(d);
      reglerLangueEssai('fr');
      const fr = new Set(lignes(d).map((y) => `${y.categorie} ${y.designation}`)).size;
      const autre = new Set(x.map((y) => `${y.categorie} ${y.designation}`)).size;
      return (
        differences(q, q2) ??
        differences(
          new Map([...v].map(([k, n]) => [k.replace(/ .*? /, ' '), n])),
          new Map([...v2].map(([k, n]) => [k.replace(/ .*? /, ' '), n])),
        ) ??
        // Deux articles différents en français ne portent jamais le même nom dans l'autre langue.
        (fr === autre ? null : `${fr} noms différents en français, ${autre} en ${l}`)
      );
    });
    relation(
      `${l} : traduire le dossier garde les mêmes quantités et les mêmes remarques, et revenir au français le rend tel quel`,
      (d) => {
        reglerLangueEssai('fr');
        const nombre = (x: DocumentUnipos) =>
          lignes(x)
            .map((y) => `${y.categorie} ${y.quantite}`)
            .sort()
            .join(', ');
        const [q, v] = [nombre(d), table(verif(d.schema))];
        reglerLangueEssai(l, DICOS[l]);
        const tr = avecSchema(d, retraduireNoeud(d.schema, 'fr', l));
        const [q2, v2] = [nombre(tr), table(verif(tr.schema))];
        const retour = retraduireNoeud(tr.schema, l, 'fr');
        reglerLangueEssai('fr');
        if (q !== q2) return `${q} → ${q2}`;
        const regles = (t: ReadonlyMap<string, number>) =>
          [...t.keys()]
            .map((k) => k.split(' ').slice(0, 2).join(' '))
            .sort()
            .join(', ');
        if (regles(v) !== regles(v2)) return `${regles(v)} → ${regles(v2)}`;
        return JSON.stringify(retour) === JSON.stringify(d.schema) ? null : 'le dossier revenu en français a changé';
      },
    );
  }
});
