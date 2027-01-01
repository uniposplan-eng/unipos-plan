// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Essais « métamorphiques » du dossier, du schéma, de l'impression et du plan (voir metamorphique.ts).

import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { inserer, modifierPropriete, supprimerSelection } from '../src/editeur/actions';
import { ENTREES } from '../src/editeur/bibliotheque';
import { copierSelection } from '../src/editeur/copies-favoris';
import { annuler, lireEtat, modifierDocument, modifierSchema, ouvrirDocument, retablir, selectionner } from '../src/editeur/etat';
import {
  casesEtiquettes,
  construirePages,
  DIMENSIONS,
  legende,
  listeCircuits,
  OPTIONS_PAR_DEFAUT,
  type OptionsImpression,
} from '../src/impression/pages';
import { reglerLangueEssai } from '../src/langues';
import de from '../src/langues/de.json';
import nl from '../src/langues/nl.json';
import { deplacer, deplacerBranche, insererEnfant, trouver } from '../src/modele/arbre';
import { listeCoffrets } from '../src/modele/coffrets';
import { creerNoeud } from '../src/modele/document';
import { lireTexte, versTexte } from '../src/modele/fichier';
import { lettresEnDouble, numeroter } from '../src/modele/numerotation';
import type { DocumentUnipos, Noeud } from '../src/modele/types';
import { attribuer, reattribuable } from '../src/plan/raccorder';
import { delierCommande, relierCommande } from '../src/plan/relier-commande';
import { verifierPlan } from '../src/plan/verifier-plan';
import { boiteEtiquette, disposer } from '../src/schema/disposition';
import { largeurEm } from '../src/symboles/largeurs';
import {
  A_RACCORDER,
  avecPages,
  avecSchema,
  changer,
  circuits,
  DEFAUTS,
  dossierAuHasard,
  Hasard,
  identifiantsFixes,
  noeuds,
  parentDe,
  poser,
  poserAuHasard,
  violations,
  type Cas,
  type Relation,
} from './metamorphique';

identifiantsFixes(1224);
const DEBUT = Number(process.env.DEBUT ?? 1000);
const CAS: Cas[] = Array.from({ length: Number(process.env.CAS ?? 120) }, (_, i) => ({
  numero: DEBUT + i,
  doc: dossierAuHasard(DEBUT + i),
}));
afterAll(() => vi.restoreAllMocks());
afterEach(() => reglerLangueEssai('fr'));

const relation = (phrase: string, r: Relation, cas: readonly Cas[] = CAS) =>
  it(phrase, { timeout: 60_000 }, () => expect(violations(cas, r)).toBe(''));
const pareil = (a: unknown, b: unknown, quoi = 'différent'): string | null => {
  const [x, y] = [JSON.stringify(a), JSON.stringify(b)];
  if (x === y) return null;
  const i = [...x].findIndex((c, k) => c !== y[k]);
  return `${quoi} : …${x.slice(Math.max(0, i - 60), i + 120)} → …${y.slice(Math.max(0, i - 60), i + 120)}`;
};
const melangerCircuits = (d: DocumentUnipos, h: Hasard): DocumentUnipos => {
  const ids = new Set(circuits(d).map((c) => c.id));
  return avecSchema(
    d,
    changer(d.schema, (n) => {
      const ordre = h.melanger(n.enfants.filter((e) => ids.has(e.id)));
      return ordre.length < 2 ? n : { ...n, enfants: n.enfants.map((e) => (ids.has(e.id) ? ordre.shift()! : e)) };
    }),
  );
};

describe('dossier et schéma', () => {
  it('les dossiers tirés au hasard sont variés (sinon les relations ne diraient rien)', () => {
    const types = new Set(CAS.flatMap((c) => noeuds(c.doc.schema).map((n) => n.type)));
    expect(types.size).toBeGreaterThan(30);
    const compter = (f: (d: DocumentUnipos) => boolean) => CAS.filter((c) => f(c.doc)).length;
    expect(compter((d) => construirePages(d, { ...RIEN, schema: true }).length > 1)).toBeGreaterThan(5);
    expect(compter((d) => listeCoffrets(d.schema).length > 1)).toBeGreaterThan(3);
    expect(compter((d) => circuits(d).length > 4)).toBeGreaterThan(25);
    expect(compter((d) => d.plan.pages.length > 1)).toBeGreaterThan(30);
    expect(compter((d) => d.plan.libres.length > 0)).toBeGreaterThan(20);
  });
  relation('rouvrir un dossier déjà ouvert ne range plus rien', (d) => {
    ouvrirDocument(d, null);
    return pareil(d, lireEtat().document);
  });
  relation('enregistrer, ouvrir, enregistrer donne le même texte', (d) => {
    const texte = versTexte(d);
    return pareil(texte, versTexte(lireTexte(texte).document!));
  });
  relation('copier un élément avec sa branche, le coller puis le supprimer rend le schéma d’avant', (d, h) => {
    ouvrirDocument(d, null);
    const x = h.un(noeuds(d.schema).slice(1));
    selectionner({ id: x.id, branche: true });
    copierSelection();
    const p = parentDe(d.schema, x.id)!;
    inserer({ type: 'enfant', parent: p.id, index: p.enfants.length }, lireEtat().outil!);
    const colle = trouver(lireEtat().document.schema, p.id)?.noeud.enfants.at(-1);
    // Un module collé sur un câble prend les lignes qui y sont : le supprimer avec sa branche les emporte, c'est voulu.
    if (!colle || noeuds(colle).some((n) => trouver(d.schema, n.id))) return null;
    selectionner({ id: colle.id, branche: true });
    supprimerSelection();
    return pareil(d.schema, lireEtat().document.schema);
  });
  relation('dix gestes au hasard, tous annulés puis tous rétablis, rendent exactement les deux dossiers', (d, h) => {
    ouvrirDocument(d, null);
    for (let i = 0; i < 10; i++) {
      const s = lireEtat().document.schema;
      const x = h.un(noeuds(s));
      const geste = h.entier(0, 4);
      if (geste === 0) poserAuHasard(h, h.un(ENTREES));
      else if (geste === 1) modifierPropriete(x.id, 'nomCircuit', `n${i}`);
      else if (geste === 2) {
        selectionner({ id: x.id, branche: h.chance(0.5) });
        supprimerSelection();
      } else if (geste === 3) modifierSchema((r) => deplacer(r, x.id, h.chance(0.5) ? 1 : -1));
      else {
        const l = lireEtat().document.plan.libres.map((n) => n.id);
        const c = circuits(lireEtat().document);
        if (l.length) modifierDocument((y) => attribuer(y, l.slice(0, 2), c[0]?.id ?? null, DEFAUTS));
      }
    }
    const fin = lireEtat().document;
    const texte = JSON.stringify(fin);
    const pas = lireEtat().passe.length;
    for (let i = 0; i < pas; i++) annuler();
    if (lireEtat().document !== d) return pareil(d, lireEtat().document, 'annulé');
    for (let i = 0; i < pas; i++) retablir();
    return lireEtat().document === fin && JSON.stringify(fin) === texte
      ? null
      : pareil(texte, JSON.stringify(lireEtat().document), 'rétabli');
  });
  relation('avancer un circuit puis le reculer, ou le mettre ailleurs puis le remettre, rend le même schéma', (d, h) => {
    const c = circuits(d);
    if (!c.length) return null;
    const x = h.un(c);
    const p = parentDe(d.schema, x.id)!;
    const i = p.enfants.indexOf(x);
    if (i < p.enfants.length - 1) {
      const r = pareil(d.schema, deplacer(deplacer(d.schema, x.id, 1), x.id, -1), 'avancé puis reculé');
      if (r) return r;
    }
    const ailleurs = h.un(noeuds(d.schema).filter((n) => ['tableau', 'differentiel'].includes(n.type)));
    const la = deplacerBranche(d.schema, x.id, { type: 'enfant', parent: ailleurs.id, index: 0 });
    return pareil(
      d.schema,
      deplacerBranche(la, x.id, { type: 'enfant', parent: p.id, index: ailleurs === p && i > 0 ? i + 1 : i }),
      'déplacé puis remis',
    );
  });
  relation(
    'changer l’ordre des circuits garde les mêmes lettres, sans double, la même légende et les mêmes lignes dans la liste',
    (d, h) => {
      const m = melangerCircuits(d, h);
      const vue = (x: DocumentUnipos) => {
        const reperes = numeroter(x.schema);
        const l = listeCircuits(x.schema, reperes, 'schema');
        return {
          doubles: lettresEnDouble(x.schema),
          lettres: l.map((y) => y.lettre).sort(),
          lignes: l.map((y) => `${y.id} ${y.nom} ${y.protection} ${y.cable} ${y.differentiel}`).sort(),
          legende: legende(x.schema)
            .map((y) => y.nom)
            .sort(),
        };
      };
      return pareil(vue(d), vue(m));
    },
  );
  relation('chaque circuit de la liste a une case, et une seule, sur les étiquettes des coffrets', (d) => {
    const reperes = numeroter(d.schema);
    const cases = casesEtiquettes(d.schema, reperes)
      .flat()
      .filter((c) => c !== '=' && !/^D\d+$/.test(c));
    const lettres = listeCircuits(d.schema, reperes, 'schema').map((l) => l.lettre.slice(l.lettre.lastIndexOf('/') + 1));
    return pareil(lettres.sort(), cases.map((c) => c.slice(c.lastIndexOf('/') + 1)).sort());
  });
  relation('ajouter un circuit au bout d’un différentiel ne change ni la lettre ni le numéro des points devant lui', (d) => {
    const diff = noeuds(d.schema)
      .filter((n) => n.type === 'differentiel')
      .at(-1);
    if (!diff) return null;
    const plus = insererEnfant(d.schema, diff.id, creerNoeud('disjoncteur', {}, [creerNoeud('cable', {}, [creerNoeud('prise')])]));
    const [a, b] = [numeroter(d.schema), numeroter(plus)];
    const avant = noeuds(d.schema);
    const jusque = avant.indexOf(diff);
    // Pas les différentiels et coffrets au-dessus : ils ne portent une lettre que s'ils n'ont qu'un circuit.
    const change = avant
      .slice(0, jusque)
      .filter((n) => !trouver(n, diff.id) && JSON.stringify(a.get(n.id)) !== JSON.stringify(b.get(n.id)));
    return change.length
      ? change.map((n) => `${n.type} ${JSON.stringify(a.get(n.id))} → ${JSON.stringify(b.get(n.id))}`).join(' | ')
      : null;
  });
});

// ----- Impression -----

const RIEN: OptionsImpression = {
  ...OPTIONS_PAR_DEFAUT,
  schema: false,
  multiLibre: false,
  listeCircuits: false,
  legende: false,
  plan: false,
  journal: false,
};
interface Zone {
  g: number;
  d: number;
  h: number;
  b: number;
}
/** Zones de découpe et mise à l'échelle écrites dans une page du schéma. */
function decoupe(svg: string): { rang: number; zone: Zone; x: number; y: number; k: number } {
  const [, id, ...z] = /<clipPath id="zone-([\d-]+)"><rect x="([-\d.]+)" y="([-\d.]+)" width="([-\d.]+)" height="([-\d.]+)"/.exec(svg)!;
  const [, x, y, k] = /<g transform="translate\(([-\d.]+) ([-\d.]+)\) scale\(([-\d.]+)\)">/.exec(svg)!;
  const [a, b, l, h] = z.map(Number) as [number, number, number, number];
  return {
    rang: id!.includes('-') ? Number(id!.split('-')[0]) : 0,
    zone: { g: a, d: a + l, h: b, b: b + h },
    x: Number(x),
    y: Number(y),
    k: Number(k),
  };
}

type Matrice = [number, number, number, number, number, number];
const produit = (m: Matrice, n: Matrice): Matrice => [
  m[0] * n[0] + m[2] * n[1],
  m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3],
  m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4],
  m[1] * n[4] + m[3] * n[5] + m[5],
];
function transformation(t: string): Matrice {
  let m: Matrice = [1, 0, 0, 1, 0, 0];
  for (const [, nom, valeurs] of t.matchAll(/(\w+)\(([^)]*)\)/g)) {
    const v = valeurs!.split(/[ ,]+/).map(Number);
    if (nom === 'translate') m = produit(m, [1, 0, 0, 1, v[0]!, v[1] ?? 0]);
    else if (nom === 'scale') m = produit(m, [v[0]!, 0, 0, v[1] ?? v[0]!, 0, 0]);
    else if (nom === 'matrix') m = produit(m, v as Matrice);
    else if (nom === 'rotate') {
      const a = (v[0]! * Math.PI) / 180;
      const [c, s, x, y] = [Math.cos(a), Math.sin(a), v[1] ?? 0, v[2] ?? 0];
      m = produit(m, [c, s, -s, c, x - c * x + s * y, y - s * x - c * y]);
    } else throw new Error(`transformation inconnue : ${nom}`);
  }
  return m;
}
/** Textes d'une page tels qu'ils seront sur la feuille : contenu et rectangle occupé (mm). */
function textes(svg: string): { texte: string; zone: Zone }[] {
  const pile: Matrice[] = [[1, 0, 0, 1, 0, 0]];
  const l: { texte: string; zone: Zone }[] = [];
  const attribut = (a: string, nom: string) => {
    const i = a.indexOf(` ${nom}="`);
    return i < 0 ? undefined : a.slice(i + nom.length + 3, a.indexOf('"', i + nom.length + 3));
  };
  for (const [tout, ferme, attributs, contenu] of svg.matchAll(/<(\/?)g\b([^>]*)>|<text\b[^>]*>[\s\S]*?<\/text>/g) as Iterable<string[]>) {
    if (tout!.startsWith('<text')) {
      const a = /<text\b([^>]*)>/.exec(tout!)![1]!;
      const texte = tout!
        .replace(/<[^>]*>/g, '')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&amp;/g, '&');
      const taille = Number(attribut(a, 'font-size'));
      const [x, y] = [Number(attribut(a, 'x') ?? 0), Number(attribut(a, 'y') ?? 0)];
      const large = largeurEm(texte, attribut(a, 'font-weight') === '700') * taille;
      const ancre = attribut(a, 'text-anchor');
      const x0 = ancre === 'middle' ? x - large / 2 : ancre === 'end' ? x - large : x;
      const m = produit(pile.at(-1)!, transformation(attribut(a, 'transform') ?? ''));
      const coins = [x0, x0 + large].flatMap((u) =>
        [y - taille * 0.7, y].map((v) => [m[0] * u + m[2] * v + m[4], m[1] * u + m[3] * v + m[5]] as const),
      );
      const [xs, ys] = [coins.map((c) => c[0]), coins.map((c) => c[1])];
      l.push({ texte, zone: { g: Math.min(...xs), d: Math.max(...xs), h: Math.min(...ys), b: Math.max(...ys) } });
    } else if (ferme) pile.pop();
    else if (!attributs!.endsWith('/')) pile.push(produit(pile.at(-1)!, transformation(attribut(attributs!, 'transform') ?? '')));
    void contenu;
  }
  return l;
}
const dedans = (a: Zone, b: Zone, marge = 0.05) => a.g >= b.g - marge && a.d <= b.d + marge && a.h >= b.h - marge && a.b <= b.b + marge;
const touche = (a: Zone, b: Zone, marge = 0.05) => a.g < b.d - marge && a.d > b.g + marge && a.h < b.b - marge && a.b > b.h + marge;

/** Le même dossier avec des noms, des adresses et des remarques très longs, dans toutes les cases. */
function bavard(d: DocumentUnipos): DocumentUnipos {
  const LONG = 'Van den Broucke-Wuytswinkel & Fils, Installations électriques générales WWW ';
  const remplir = (v: unknown, cle = ''): unknown =>
    typeof v === 'string'
      ? ['nature', 'epoque', 'date', 'tension', 'schemaTerre', 'priseTerre'].includes(cle)
        ? v
        : LONG.repeat(cle === 'remarques' ? 12 : 1)
      : v && typeof v === 'object' && !Array.isArray(v)
        ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, remplir(x, k)]))
        : v;
  const infos = remplir(d.infos) as DocumentUnipos['infos'];
  infos.installation.memeAdresse = false;
  infos.version = { numero: '1.23', date: '2026-12-24' };
  infos.journal = Array.from({ length: 12 }, (_, i) => ({ version: `1.${i}`, date: '2026-12-24', description: LONG.repeat((i % 4) + 1) }));
  const schema = changer(d.schema, (n) =>
    'nomCircuit' in n.proprietes || n.type === 'disjoncteur' ? { ...n, proprietes: { ...n.proprietes, nomCircuit: LONG } } : n,
  );
  return { ...avecPages(d, (p) => ({ ...p, titre: LONG })), infos, schema };
}

const DICOS = { nl, de } as Record<'nl' | 'de', Record<string, string>>;

describe('impression', () => {
  relation('chaque élément et chaque texte du schéma est imprimé en entier, une fois et une seule, en A4 comme en A3', (depart, h) => {
    const d = h.chance(0.5) ? bavard(depart) : depart;
    const problemes: string[] = [];
    for (const format of ['A4', 'A3'] as const) {
      const pages = construirePages(d, { ...RIEN, format, schema: true }).map((p) => decoupe(p.svg));
      const dessines = new Map<string, number>();
      for (const [rang, c] of listeCoffrets(d.schema).entries()) {
        const vue = disposer(d.schema, { nomsCircuits: true, ...(c.id ? { coffret: c.id } : {}) });
        const ici = pages.filter((p) => p.rang === rang);
        const formes = [
          ...vue.symboles.filter((s) => !s.cadre).map((s) => ({ quoi: s.noeud, boite: s.boite })),
          ...vue.etiquettes.map((e) => ({ quoi: e.morceaux.map((m) => m.texte).join(''), boite: boiteEtiquette(e) })),
        ];
        for (const s of vue.symboles) if (!s.cadre) dessines.set(s.noeud, (dessines.get(s.noeud) ?? 0) + 1);
        for (const { quoi, boite: b } of formes) {
          const sur = ici.map((p) => ({
            p,
            z: { g: p.x + b.x * p.k, d: p.x + (b.x + b.l) * p.k, h: p.y + b.y * p.k, b: p.y + (b.y + b.h) * p.k },
          }));
          const entier = sur.filter(({ p, z }) => dedans(z, p.zone)).length;
          const morceaux = sur.filter(({ p, z }) => touche(z, p.zone)).length;
          if (entier !== 1 || morceaux > 1) problemes.push(`${format} ${quoi} : entier sur ${entier} page(s), visible sur ${morceaux}`);
        }
      }
      for (const n of noeuds(d.schema).slice(1)) {
        const fois = dessines.get(n.id) ?? 0;
        if (fois > 1) problemes.push(`${n.type} dessiné ${fois} fois`);
        if (!fois && !['cable', 'tableau', 'jeu-de-barres', 'texte-libre', 'courant'].includes(n.type))
          problemes.push(`${n.type} pas dessiné`);
      }
    }
    return problemes.length ? problemes.slice(0, 6).join(' | ') : null;
  });
  for (const l of ['fr', 'nl', 'de'] as const)
    relation(
      `${l} : aucun texte ne sort de la feuille, sur aucune page, dans aucun format`,
      (d) => {
        if (l !== 'fr') reglerLangueEssai(l, DICOS[l]);
        const problemes: string[] = [];
        for (const format of ['A4', 'A3'] as const) {
          const { l: large, h } = DIMENSIONS[format];
          const o: OptionsImpression = { ...OPTIONS_PAR_DEFAUT, format, schema: false, materiel: true, garde: true, journal: true };
          for (const p of construirePages(bavard(d), o))
            for (const t of textes(p.svg))
              if (t.texte.trim() && !dedans(t.zone, { g: 7, d: large - 7, h: 7, b: h - 7 }, 0.3))
                problemes.push(`${format} ${p.genre} « ${t.texte} » ${Object.values(t.zone).map((v) => v.toFixed(1))}`);
        }
        return problemes.length ? problemes.slice(0, 5).join(' | ') : null;
      },
      CAS.filter((_, i) => i % 3 === 0),
    );
  relation('liste des circuits alphabétique ou dans l’ordre du schéma : les mêmes textes', (d) => {
    const de = (ordreCircuits: 'schema' | 'alphabetique') =>
      construirePages(d, { ...RIEN, listeCircuits: true, ordreCircuits })
        .flatMap((p) => textes(p.svg).map((t) => t.texte))
        .sort();
    return pareil(de('schema'), de('alphabetique'));
  });
  relation('écrire ou non le nom des circuits garde les mêmes symboles sur le schéma', (d) => {
    const de = (nomsCircuits: boolean) =>
      disposer(d.schema, { nomsCircuits })
        .symboles.map((s) => s.noeud)
        .sort();
    return pareil(de(true), de(false));
  });
});

// ----- Plan -----

const enTas = (racine: Noeud, id: string) => {
  const n = trouver(racine, id)?.noeud;
  return n
    ? noeuds(n)
        .map((x) => x.id)
        .sort()
    : [];
};
/** Dossier avec deux à cinq nouveaux symboles « à raccorder », posés sur la première page. */
function avecLibres(d: DocumentUnipos, h: Hasard): { d: DocumentUnipos; ids: string[] } {
  const neufs = Array.from({ length: h.entier(2, 5) }, () => {
    const e = h.un(A_RACCORDER);
    return creerNoeud(e.type, structuredClone(e.proprietes));
  });
  const page = d.plan.pages[0]?.id;
  const doc = avecPages(d, (p) =>
    p.id === page ? { ...p, symboles: [...p.symboles, ...neufs.map((n, i) => poser(n.id, { x: 500 + 700 * i, y: 900 }))] } : p,
  );
  return { d: { ...doc, plan: { ...doc.plan, libres: [...doc.plan.libres, ...neufs] } }, ids: neufs.map((n) => n.id) };
}
/** Tout ce qui n'est ni câble ni protection : rien ne doit se perdre ni se doubler. */
const points = (d: DocumentUnipos) =>
  [...noeuds(d.schema), ...d.plan.libres]
    .filter(reattribuable)
    .map((n) => n.id)
    .sort();

describe('plan', () => {
  relation(
    'attribuer des symboles un par un, d’un coup ou dans un autre ordre range les mêmes éléments dans le même circuit',
    (depart, h) => {
      const c = circuits(depart);
      if (!c.length) return null;
      const { d, ids } = avecLibres(depart, h);
      const x = h.un(c).id;
      const un = attribuer(d, ids, x, DEFAUTS);
      const parUn = ids.reduce((y, id) => attribuer(y, [id], x, DEFAUTS), d);
      const autre = attribuer(d, h.melanger(ids), x, DEFAUTS);
      // Les câbles que le programme ajoute derrière un module ont un nouvel identifiant à chaque fois.
      const vue = (y: DocumentUnipos) => {
        const connus = new Set([...points(y)]);
        return {
          dedans: enTas(y.schema, x).filter((id) => connus.has(id)),
          tout: points(y),
          libres: y.plan.libres.map((n) => n.id).sort(),
        };
      };
      return (
        pareil(vue(un), vue(parUn), 'un par un') ??
        pareil(vue(un), vue(autre), 'autre ordre') ??
        pareil(points(d), points(un), 'perdu ou doublé')
      );
    },
  );
  relation('attribuer deux fois au même circuit ne change rien la 2e fois', (depart, h) => {
    const c = circuits(depart);
    if (!c.length) return null;
    const { d, ids } = avecLibres(depart, h);
    const x = h.un(c).id;
    const une = attribuer(d, ids, x, DEFAUTS);
    const deux = attribuer(une, ids, x, DEFAUTS);
    return pareil(points(une), points(deux)) ?? pareil(noeuds(une.schema).length, noeuds(deux.schema).length, 'nombre d’éléments');
  });
  relation('passer des symboles d’un circuit à un autre puis revenir garde tous les éléments, dans le bon circuit', (depart, h) => {
    const c = circuits(depart).filter((n) => n.enfants.some((e) => e.type === 'cable'));
    if (c.length < 2) return null;
    const [a, b] = h.melanger(c);
    const { d, ids } = avecLibres(depart, h);
    const une = attribuer(d, ids, a!.id, DEFAUTS);
    const la = attribuer(une, ids, b!.id, DEFAUTS);
    const retour = attribuer(la, ids, a!.id, DEFAUTS);
    const manque = ids.filter((id) => !enTas(la.schema, b!.id).includes(id));
    if (manque.length) return `pas passé : ${manque.map((id) => trouver(la.schema, id)?.noeud.type)}`;
    return (
      pareil(points(d), points(la), 'perdu') ??
      pareil(
        enTas(une.schema, a!.id).filter((id) => ids.includes(id)),
        enTas(retour.schema, a!.id).filter((id) => ids.includes(id)),
        'retour',
      )
    );
  });
  relation('attribuer à un nouveau circuit laisse tous les autres circuits comme ils étaient', (depart, h) => {
    const { d, ids } = avecLibres(depart, h);
    const apres = attribuer(d, ids, null, DEFAUTS);
    const de = (y: DocumentUnipos) => circuits(depart).map((c) => trouver(y.schema, c.id)?.noeud);
    return pareil(de(d), de(apres));
  });
  relation('relier A à B ou B à A donne le même schéma ; relier puis délier ne laisse rien', (depart, h) => {
    const { d, ids } = avecLibres(depart, h);
    const [a, b] = ids as [string, string];
    const fini = (y: DocumentUnipos) => {
      const connus = new Map<string, string>();
      return JSON.stringify(attribuer(y, ids, null, DEFAUTS).schema).replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, (id) =>
        trouver(depart.schema, id) || ids.includes(id) ? id : (connus.get(id) ?? (connus.set(id, `neuf${connus.size}`), connus.get(id)!)),
      );
    };
    const ab = relierCommande(d, [a, b]);
    return (
      pareil(fini(ab), fini(relierCommande(d, [b, a])), 'A-B et B-A') ??
      pareil(d.plan.libres, delierCommande(ab, [a, b]).plan.libres, 'relié puis délié')
    );
  });
  relation(
    'vérifier le plan : même nombre de remarques après avoir déplacé le plan, renommé la page, ou en néerlandais et en allemand',
    (d) => {
      const nombre = (x: DocumentUnipos) =>
        verifierPlan(x)
          .map((r) => `${r.genre} ${r.page ?? ''} ${r.noeud ?? ''} ${r.places.length}`)
          .sort();
      const avant = nombre(d);
      const bouge = avecPages(d, (p) => ({
        ...p,
        titre: `${p.titre} bis`,
        symboles: p.symboles.map((s) => ({ ...s, position: { x: s.position.x + 5000, y: s.position.y } })),
        elements: p.elements.map((e) =>
          'p1' in e ? { ...e, p1: { x: e.p1.x + 5000, y: e.p1.y }, p2: { x: e.p2.x + 5000, y: e.p2.y } } : e,
        ),
      }));
      let r = pareil(avant, nombre(bouge), 'déplacé');
      for (const l of ['nl', 'de'] as const) {
        reglerLangueEssai(l, DICOS[l]);
        r ??= pareil(avant, nombre(d), l);
      }
      reglerLangueEssai('fr');
      return r;
    },
  );
  relation('supprimer une page puis la remettre rend le même dossier enregistré', (d) => {
    const pages = d.plan.pages;
    if (pages.length < 2) return null;
    const sans = { ...d, plan: { ...d.plan, pages: pages.slice(0, 1) } };
    const relu = lireTexte(versTexte(sans)).document!;
    return pareil(versTexte(d), versTexte({ ...relu, plan: { ...relu.plan, pages: [...relu.plan.pages, ...pages.slice(1)] } }));
  });
});
