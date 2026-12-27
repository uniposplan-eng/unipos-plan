// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Compteur vert (sa demande du 23/12/2026) : sens de comptage IEC 60617 08-04-05 à 08-04-07, caractéristiques
// à côté, légende (RGIE Livre 1, 3.1.2.1), liste du matériel.
import { describe, expect, it } from 'vitest';
import { creerNoeud, nouveauDocument } from '../src/modele/document';
import { trouver } from '../src/modele/arbre';
import { lireTexte, versTexte } from '../src/modele/fichier';
import type { Noeud } from '../src/modele/types';
import { coupures, etenduesCircuits, legende, zoneUtile } from '../src/impression/pages';
import { metreEstime } from '../src/materiel/metre';
import { manquantsSurLePlan } from '../src/materiel/longueurs';
import { boiteEtiquette, disposer } from '../src/schema/disposition';
import { verifier } from '../src/verification/regles';
import { CATEGORIES } from '../src/editeur/bibliotheque';

const N = creerNoeud;
type Sens = '' | 'vers' | 'depuis' | 'deux';

/** Un dossier neuf (réseau, compteur, coffret, 300 mA), avec les panneaux : compteur avant ou après leur disjoncteur. */
function dossier(sens: Sens, avant: boolean, compteur: Record<string, unknown> = {}) {
  const doc = nouveauDocument();
  const vert = N('compteur', { sens, ...compteur });
  const ac = N('cable', { typeCable: 'XVB', section: 4, nbConducteurs: 3, longueur: 7 }, [
    N('onduleur', { inscription: '3,6 kVA' }, [N('cable', { typeCable: 'H1Z2Z2-K', section: 4 }, [N('panneau-solaire')])]),
  ]);
  const branche = avant
    ? { ...vert, enfants: [N('disjoncteur', { calibre: 25 }, [ac])] }
    : N('disjoncteur', { calibre: 25 }, [{ ...vert, enfants: [ac] }]);
  const trouve = (n: Noeud): Noeud | undefined => (n.type === 'differentiel' ? n : n.enfants.map(trouve).find(Boolean));
  trouve(doc.schema)!.enfants.push(branche);
  return { doc, id: vert.id };
}

/** Le dessin tel qu'on le voit : bande de la flèche, côté du petit trait (jeu de barres), pointes, sens du fil. */
function fleche(schema: Noeud, id: string) {
  const s = disposer(schema).symboles.find((x) => x.noeud === id)!;
  const e = s.dessin.connexions.find((c) => c.id === 'entree')!;
  const f = s.dessin.connexions.find((c) => c.id === 'sortie')!;
  const cadre = s.dessin.primitives.find((p) => p.type === 'rect' || (p.type === 'polyligne' && p.ferme && !p.plein))!;
  const pts: readonly (readonly [number, number])[] =
    cadre.type === 'rect'
      ? [
          [cadre.x, cadre.y],
          [cadre.x + cadre.l, cadre.y + cadre.h],
        ]
      : cadre.type === 'polyligne'
        ? cadre.points
        : [];
  const milieu = (Math.min(...pts.map((p) => p[0])) + Math.max(...pts.map((p) => p[0]))) / 2;
  const cy = (Math.min(...pts.map((p) => p[1])) + Math.max(...pts.map((p) => p[1]))) / 2;
  const pointes = s.dessin.primitives.flatMap((p) => {
    if (p.type !== 'polyligne' || !p.plein) return [];
    expect(p.points.every(([, y]) => y < cy)).toBe(true); // bande du haut
    return [p.points[0]![0] < p.points[1]![0] ? 'gauche' : 'droite'];
  });
  const barre = s.dessin.primitives.find((p) => p.type === 'ligne' && p.epaisseur === 0.22 && Math.abs(p.x1 - p.x2) < 0.01);
  return {
    pointes,
    barre: barre?.type === 'ligne' ? (barre.x1 < milieu ? 'gauche' : 'droite') : null,
    fil: Math.abs(f.x - e.x) < 0.01 ? 'debout' : 'couche',
  };
}

describe('compteur vert : sens du comptage', () => {
  it('en colonne, avant ou après le disjoncteur : droit comme celui du réseau, dessin de la norme', () => {
    for (const avant of [true, false]) {
      const { doc, id } = dossier('vers', avant);
      expect(fleche(doc.schema, id)).toEqual({ pointes: ['gauche'], barre: 'gauche', fil: 'debout' });
      const texte = disposer(doc.schema)
        .symboles.find((x) => x.noeud === id)!
        .dessin.primitives.find((p) => p.type === 'texte');
      expect(texte?.type === 'texte' && (texte.angle ?? 0)).toBe(0);
    }
    const { doc, id } = dossier('depuis', true);
    expect(fleche(doc.schema, id)).toEqual({ pointes: ['droite'], barre: 'gauche', fil: 'debout' });
    const d = dossier('deux', true);
    expect(fleche(d.doc.schema, d.id).pointes.sort()).toEqual(['droite', 'gauche']);
  });

  it('sur la ligne du réseau, avant le tableau : le tableau est à droite, du côté de la sortie', () => {
    const doc = nouveauDocument();
    const c = doc.schema.enfants[0]!.enfants[0]!;
    expect(c.type).toBe('compteur');
    c.proprietes.sens = 'vers';
    expect(fleche(doc.schema, c.id)).toEqual({ pointes: ['droite'], barre: 'droite', fil: 'couche' });
    c.proprietes.sens = 'depuis';
    expect(fleche(doc.schema, c.id)).toEqual({ pointes: ['gauche'], barre: 'droite', fil: 'couche' });
  });

  it('couché au bout d’une ligne : vers l’entrée', () => {
    const doc = nouveauDocument();
    const c = N('compteur', { sens: 'vers' });
    const diff = doc.schema.enfants[0]!.enfants[0]!.enfants[0]!.enfants[0]!.enfants[1]!;
    diff.enfants.push(N('disjoncteur', {}, [N('cable', {}, [N('prise', {}, [c])])]));
    expect(fleche(doc.schema, c.id)).toEqual({ pointes: ['gauche'], barre: 'gauche', fil: 'couche' });
  });

  it('ampérage à droite du compteur droit, sans toucher ses caractéristiques', () => {
    const { doc, id } = dossier('vers', true, { courant: 32, inscription: 'Marque\nN° 123' });
    const d = disposer(doc.schema);
    const boite = d.symboles.find((x) => x.noeud === id)!.boite;
    const lignes = d.etiquettes.filter((e) => e.noeud === id && e.role === 'caracteristiques').map(boiteEtiquette);
    expect(lignes).toHaveLength(2);
    for (const b of lignes) expect(b.x).toBeGreaterThan(boite.x + boite.l);
  });

  it('sans sens choisi : le compteur du RGIE, dessiné comme avant', () => {
    const { doc, id } = dossier('', true);
    expect(fleche(doc.schema, id)).toMatchObject({ pointes: [], barre: null });
    const ancien = JSON.parse(versTexte(doc));
    const relu = lireTexte(JSON.stringify(ancien)).document;
    expect(disposer(relu.schema).boite).toEqual(disposer(doc.schema).boite);
  });
});

describe('compteur vert : texte, légende, matériel', () => {
  const inscription = 'Compteur vert (production PV)\nMarque et modèle\nN° 123\n230 V, 32 A, classe B, MID';

  it('caractéristiques écrites à côté, une ligne chacune, gardées dans le fichier', () => {
    const { doc, id } = dossier('vers', true, { inscription });
    const relu = lireTexte(versTexte(doc)).document;
    expect(trouver(relu.schema, id)!.noeud.proprietes).toMatchObject({ sens: 'vers', inscription });
    const lignes = disposer(relu.schema)
      .etiquettes.filter((e) => e.noeud === id && e.role === 'caracteristiques')
      .map((e) => e.morceaux.map((m) => m.texte).join(''));
    expect(lignes).toEqual(inscription.split('\n'));
  });

  it('légende : une ligne de plus, définie, à côté du compteur du réseau', () => {
    const l = legende(dossier('vers', true, { inscription }).doc.schema).filter((e) => /ompteur/.test(e.nom));
    expect(l.map((e) => [e.nom, e.rgie])).toEqual([
      ['Compteur kWh', true],
      ['Compteur vert (énergie produite, vers le tableau)', false],
    ]);
    expect(l[1]!.dessin).not.toContain('N° 123');
    // Le compteur du réseau avec la même flèche n'est pas un compteur vert.
    const doc = nouveauDocument();
    doc.schema.enfants[0]!.enfants[0]!.proprietes.sens = 'vers';
    expect(legende(doc.schema).map((e) => e.nom)).toContain('Compteur (énergie vers le tableau)');
  });

  it('matériel : le câble des panneaux compté, que le compteur vert soit avant ou après', () => {
    const metres = (sens: Sens, avant: boolean) => {
      const l = metreEstime(dossier(sens, avant).doc);
      expect(l.filter((x) => x.cle === 'pont-colonne')).toHaveLength(1);
      return l.filter((x) => x.categorie === 'cables').map((x) => [x.cle, x.quantite]);
    };
    expect(metres('vers', true)).toEqual(metres('vers', false));
    expect(metres('vers', true).some(([, q]) => q === 7)).toBe(true);
    // Compteur derrière le câble : ce câble est à l'électricien, pas au gestionnaire du réseau.
    const { doc } = dossier('vers', true);
    const diff = doc.schema.enfants[0]!.enfants[0]!.enfants[0]!.enfants[0]!.enfants[1]!;
    diff.enfants.push(
      N('disjoncteur', {}, [N('cable', { typeCable: 'XVB', section: 6, nbConducteurs: 3, longueur: 11 }, [N('compteur')])]),
    );
    expect(metreEstime(doc).some((x) => x.categorie === 'cables' && x.quantite === 11)).toBe(true);
  });

  it('à poser sur le plan pour les longueurs : le compteur du réseau, jamais le compteur vert à sa place', () => {
    const { doc } = dossier('vers', true);
    expect(manquantsSurLePlan(doc)).toContain('compteur');
    const c = doc.schema.enfants[0]!.enfants[0]!;
    doc.schema.enfants[0]!.enfants = c.enfants;
    expect(manquantsSurLePlan(doc)).not.toContain('compteur');
  });

  it('vérification RGIE : les mêmes remarques avec, sans, avant ou après', () => {
    const regles = (d: ReturnType<typeof dossier>) =>
      verifier(d.doc.schema)
        .map((r) => r.regle)
        .sort();
    const sans = regles(dossier('', true));
    expect(regles(dossier('vers', true))).toEqual(sans);
    expect(regles(dossier('vers', false))).toEqual(sans);
  });

  it('bibliothèque : dans « Sources et photovoltaïque », et dans le circuit tout fait', () => {
    const sources = CATEGORIES.find((c) => c.nom === 'Sources et photovoltaïque')!;
    const tous = sources.groupes.flatMap((g) => g.elements);
    expect(tous.find((x) => x.id === 'compteur-vert')).toMatchObject({ modele: { type: 'compteur', proprietes: { sens: 'vers' } } });
    expect(JSON.stringify(tous.find((x) => x.id === 'pv-compteur')!.modele)).toContain('"type":"compteur","proprietes":{"sens":"vers"}');
  });
});

describe('caractéristiques à l’horizontale : compteur et panneaux (sa demande du 23/12/2026)', () => {
  const COMPTEUR = 'Compteur vert (production PV)\nMarque WX12B-32A\nN° 123456-0000\n230 V, 32 A, classe B, MID';
  const PANNEAUX = '16 × 250 Wc\nMarque et modèle de panneau très long\nVoc 37,47 V – Isc 8,76 A';
  const prises = () =>
    N('disjoncteur', { calibre: 20, nomCircuit: 'Prises cuisine' }, [N('cable', { typeCable: 'XVB', section: 2.5 }, [N('prise')])]);
  const pv = (avant: boolean, lignes: number, chaines: number, courant: string) => {
    const compteur = (enfants: Noeud[]) =>
      N(
        'compteur',
        { sens: 'vers', courant, inscription: Array.from({ length: lignes }, (_, i) => COMPTEUR.split('\n')[i % 4]).join('\n') },
        enfants,
      );
    const champ = () => N('cable', { typeCable: 'H1Z2Z2-K', section: 4 }, [N('panneau-solaire', { inscription: PANNEAUX })]);
    const ac = N('cable', { typeCable: 'XVB', section: 4 }, [
      N('onduleur', { inscription: 'Marque 3600\nN° 1\nAC : 230 V' }, Array.from({ length: chaines }, champ)),
    ]);
    const p = { calibre: 25, nomCircuit: 'Photovoltaïque' };
    return avant ? compteur([N('disjoncteur', p, [ac])]) : N('disjoncteur', p, [compteur([ac])]);
  };
  const avecDeparts = (departs: Noeud[]) => {
    const doc = nouveauDocument();
    doc.schema.enfants[0]!.enfants[0]!.enfants[0]!.enfants[0]!.enfants[1]!.enfants.push(...departs);
    return doc;
  };
  const touche = (a: { x: number; y: number; l: number; h: number }, b: typeof a, m = 0.05) =>
    a.x + m < b.x + b.l - m && b.x + m < a.x + a.l - m && a.y + m < b.y + b.h - m && b.y + m < a.y + a.h - m;

  it('lignes couchées, l’une sous l’autre, alignées à gauche, à droite du symbole ; protections et câbles restent debout', () => {
    const doc = avecDeparts([pv(true, 4, 1, ''), prises()]);
    const types = new Map<string, string>();
    const voir = (n: Noeud) => (types.set(n.id, n.type), n.enfants.forEach(voir));
    voir(doc.schema);
    const d = disposer(doc.schema);
    for (const type of ['compteur', 'panneau-solaire']) {
      const e = d.etiquettes.filter((x) => types.get(x.noeud ?? '') === type && x.role === 'caracteristiques');
      const symbole = d.symboles.find((x) => x.noeud === e[0]?.noeud)!;
      expect(e.length).toBe(type === 'compteur' ? 4 : 3);
      expect(new Set(e.map((x) => x.angle))).toEqual(new Set([0]));
      expect(new Set(e.map((x) => x.x)).size).toBe(1);
      expect(e[0]!.x).toBeGreaterThan(symbole.boite.x + symbole.boite.l);
      expect(e.map((x) => x.y)).toEqual([...e.map((x) => x.y)].sort((a, b) => a - b));
      expect(JSON.stringify(symbole.dessin)).not.toContain('250 Wc');
    }
    for (const type of ['disjoncteur', 'cable']) {
      const e = d.etiquettes.filter((x) => types.get(x.noeud ?? '') === type && x.role === 'caracteristiques' && x.y < 0);
      expect(e.length).toBeGreaterThan(0);
      expect(new Set(e.map((x) => x.angle))).toEqual(new Set([-90]));
    }
  });

  it('batterie et transformateur pareil ; un relais garde son repère debout', () => {
    const doc = avecDeparts([
      N('disjoncteur', { calibre: 10 }, [
        N('transformateur', { inscription: '230/24V\n63VA\nModèle au nom très long' }, [
          N('cable', {}, [N('relais', { type: 'relais', repere: 'KA7' })]),
        ]),
      ]),
      prises(),
      N('disjoncteur', { calibre: 25 }, [
        N('cable', {}, [
          N('onduleur', { inscription: '5 kVA' }, [
            N('cable', {}, [N('panneau-solaire', { inscription: PANNEAUX })]),
            N('cable', {}, [N('batterie', { inscription: '48 V\n10 kWh\nMarque et modèle long' })]),
            N('cable', {}, [N('panneau-solaire', { inscription: PANNEAUX })]),
          ]),
        ]),
      ]),
      prises(),
    ]);
    const d = disposer(doc.schema);
    for (const l of ['230/24V', '63VA', '48 V', '10 kWh']) {
      const e = d.etiquettes.filter((x) => x.morceaux.some((m) => m.texte === l));
      expect(e.map((x) => x.angle)).toEqual([0]);
      expect(JSON.stringify(d.symboles.map((x) => x.dessin))).not.toContain(l);
    }
    const debout = d.symboles
      .flatMap((x) => x.dessin.primitives)
      .filter((p) => p.type === 'texte' && JSON.stringify(p.texte).includes('KA7'));
    expect(debout.map((p) => p.type === 'texte' && Math.abs(p.angle ?? 0))).toEqual([90]);
    const b = d.etiquettes.map((e) => ({ e, b: boiteEtiquette(e) }));
    b.forEach((x, i) => {
      for (const y of b.slice(i + 1)) if (touche(x.b, y.b)) expect.fail(JSON.stringify([x.e.morceaux, y.e.morceaux]));
      for (const y of d.symboles)
        if (!y.cadre && y.noeud !== x.e.noeud && touche(x.b, y.boite)) expect.fail(JSON.stringify(x.e.morceaux) + ' sur un symbole');
    });
  });

  it('aucun texte ne touche un autre circuit, un symbole ou un fil, dans tous les cas', () => {
    const cas = [true, false].flatMap((avant) =>
      [0, 1, 4, 9].flatMap((lignes) => [1, 2, 3].flatMap((chaines) => ['', '32'].map((a) => [avant, lignes, chaines, a] as const))),
    );
    for (const c of cas) {
      const d = disposer(avecDeparts([prises(), pv(...c), pv(...c), prises(), prises()]).schema, { nomsCircuits: true });
      const textes = d.etiquettes.filter((e) => e.morceaux.some((m) => m.texte.trim())).map((e) => ({ e, b: boiteEtiquette(e) }));
      textes.forEach((a, i) => {
        for (const b of textes.slice(i + 1)) if (touche(a.b, b.b)) expect.fail(`${c} : ${JSON.stringify([a.e.morceaux, b.e.morceaux])}`);
        for (const y of d.symboles)
          if (!y.cadre && y.noeud !== a.e.noeud && touche(a.b, y.boite))
            expect.fail(`${c} : ${JSON.stringify(a.e.morceaux)} sur un symbole`);
        for (const t of d.traits) {
          const f = {
            x: Math.min(t.x1, t.x2) - 0.1,
            y: Math.min(t.y1, t.y2) - 0.1,
            l: Math.abs(t.x2 - t.x1) + 0.2,
            h: Math.abs(t.y2 - t.y1) + 0.2,
          };
          if (a.e.angle === 0 && a.e.role === 'caracteristiques' && touche(a.b, f, 0))
            expect.fail(`${c} : ${JSON.stringify(a.e.morceaux)} sur un fil`);
        }
      });
    }
  });

  it('le texte de l’onduleur reste près de lui, même avec un compteur au long texte plus bas', () => {
    const x = (texte: string) => {
      const n = pv(true, 1, 1, '');
      n.proprietes.inscription = texte;
      const d = disposer(avecDeparts([n]).schema);
      return d.etiquettes.find((e) => e.morceaux.some((m) => m.texte === 'Marque 3600'))!.x;
    };
    expect(x('Un texte vraiment très très long pour un compteur de production')).toBeCloseTo(x(''));
  });

  it('le fil du compteur n’est plus allongé par la longueur du texte', () => {
    const haut = (texte: string) => {
      const n = pv(true, 1, 1, '');
      n.proprietes.inscription = texte;
      return disposer(avecDeparts([n]).schema).boite.h;
    };
    expect(haut('Un texte vraiment très très long pour un compteur de production')).toBe(haut('Court'));
  });

  it('impression : jamais coupé entre deux pages', () => {
    const doc = avecDeparts([prises(), prises(), pv(true, 4, 2, ''), prises(), pv(false, 4, 1, '32'), prises(), prises(), prises()]);
    const d = disposer(doc.schema, { nomsCircuits: true });
    for (const largeur of [150, 200, zoneUtile('A4').largeur]) {
      const xs = coupures(d, largeur, [], etenduesCircuits(d, d.reperes));
      for (const x of xs)
        for (const e of d.etiquettes) {
          const b = boiteEtiquette(e);
          if (b.x + 0.05 < x && b.x + b.l - 0.05 > x) expect.fail(`coupé à ${x} : ${JSON.stringify(e.morceaux)}`);
        }
    }
  });

  it('légende : onduleur, panneaux et batterie une seule fois, sans leurs caractéristiques', () => {
    const doc = avecDeparts([pv(true, 4, 2, '')]);
    const l = legende(doc.schema, [
      N('onduleur'),
      N('panneau-solaire'),
      N('panneau-solaire', { inscription: '12 ×\n410 Wc' }),
      N('batterie', { inscription: '48 V' }),
      N('transformateur', { inscription: '63VA' }),
    ]);
    expect(l.filter((e) => /nduleur/.test(e.nom)).map((e) => e.nom)).toEqual(['Onduleur']);
    expect(l.filter((e) => /anneau/.test(e.nom))).toHaveLength(1);
    expect(l.map((e) => e.dessin).join('')).not.toMatch(/Marque|Wc|48 V|63VA/);
  });
});
