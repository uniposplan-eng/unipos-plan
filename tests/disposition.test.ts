// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Tests du placement automatique et de la bibliothèque.

import { describe, expect, it } from 'vitest';
import { deplacerBranche, insererEnfant, insererEntre, parcourir, rangerCoffret, reprendre, trouver } from '../src/modele/arbre';
import { creerNoeud, nouveauDocument } from '../src/modele/document';
import type { Noeud } from '../src/modele/types';
import { disposer, emplacementAccepte, type Disposition } from '../src/schema/disposition';
import { colonne } from '../src/schema/structure';
import { reperesRelais } from '../src/modele/numerotation';
import { ENTREES, PALETTE, instancier, placesDe } from '../src/editeur/bibliotheque';
import { boiteEnglobante, type Boite } from '../src/symboles/geometrie';

const n = (type: string, proprietes: Record<string, unknown> = {}, enfants: Noeud[] = []) => creerNoeud(type, proprietes, enfants);

/** Un dossier d'essai : prises, éclairage avec branches, cuisinière, différentiel avec 2 circuits. */
function exemple(): Noeud {
  const doc = nouveauDocument();
  let tableau!: Noeud;
  parcourir(doc.schema, (x) => x.type === 'tableau' && (tableau = x));
  const circuits = [
    n('disjoncteur', { calibre: 20, nomCircuit: 'Prises' }, [
      n('cable', {}, [n('prise', { nombre: 2 }), n('prise'), n('prise', { semiEtanche: true })]),
    ]),
    n('disjoncteur', { calibre: 16 }, [
      n('cable', { section: 1.5 }, [
        n('interrupteur', { type: 'va-et-vient' }, [n('interrupteur', { type: 'va-et-vient' }, [n('point-lumineux')])]),
        n('interrupteur', { type: 'double-allumage' }, [n('point-lumineux'), n('point-lumineux', { applique: true })]),
      ]),
    ]),
    n('disjoncteur', { calibre: 32 }, [n('cable', { section: 6 }, [n('appareil', { type: 'cuisiniere' })])]),
    n('differentiel', { sensibilite: 30 }, [
      n('disjoncteur', {}, [n('cable', {}, [n('appareil', { type: 'lave-linge' })])]),
      n('disjoncteur'),
    ]),
  ];
  return circuits.reduce((r, c) => insererEnfant(r, tableau.id, c), doc.schema);
}

const chevauche = (a: Boite, b: Boite) => a.x < b.x + b.l && b.x < a.x + a.l && a.y < b.y + b.h && b.y < a.y + a.h;

describe('placement automatique', () => {
  const racine = exemple();
  const d: Disposition = disposer(racine);

  it('dessine chaque élément une fois (sauf la racine et les tableaux, dessinés en jeu de barres)', () => {
    const attendus: string[] = [];
    parcourir(racine, (x) => x.type !== 'origine' && x.type !== 'tableau' && attendus.push(x.id));
    expect(d.symboles.map((s) => s.noeud).sort()).toEqual(attendus.sort());
  });

  it('ne fait se chevaucher aucun symbole', () => {
    const problemes: string[] = [];
    // Petite marge : deux symboles qui se touchent par un fil commun ne comptent pas.
    const reduite = (b: Boite): Boite => ({ x: b.x + 0.3, y: b.y + 0.3, l: Math.max(0, b.l - 0.6), h: Math.max(0, b.h - 0.6) });
    d.symboles.forEach((a, i) =>
      d.symboles.slice(i + 1).forEach((b) => {
        if (chevauche(reduite(a.boite), reduite(b.boite))) problemes.push(`${a.noeud} / ${b.noeud}`);
      }),
    );
    expect(problemes).toEqual([]);
  });

  it('ne fait traverser aucun symbole par un trait vertical (montée d’une 2e branche…)', () => {
    // Bug vu le 5/10 : la montée vers la 2e lampe d'un double allumage coupait sa 2e lame,
    // et celle d'une 2e chaîne de panneaux coupait le texte de l'onduleur.
    const pv = n('disjoncteur', {}, [
      n('cable', {}, [n('onduleur', { inscription: 'Pmax U prim.\nPmax U sec.' }, [n('panneau-solaire'), n('panneau-solaire')])]),
    ]);
    let tableau!: Noeud;
    parcourir(racine, (x) => x.type === 'tableau' && (tableau = x));
    const dd = disposer(insererEnfant(racine, tableau.id, pv));
    const problemes: string[] = [];
    for (const t of dd.traits.filter((t) => Math.abs(t.x1 - t.x2) < 1e-6 && Math.abs(t.y1 - t.y2) > 0.5)) {
      const [y1, y2] = [Math.min(t.y1, t.y2), Math.max(t.y1, t.y2)];
      for (const s of dd.symboles) {
        const b = s.boite;
        const dedans = t.x1 > b.x + 0.3 && t.x1 < b.x + b.l - 0.3 && y1 < b.y + b.h - 0.3 && y2 > b.y + 0.3;
        if (dedans) problemes.push(`${s.noeud} (x ${t.x1.toFixed(1)})`);
      }
    }
    expect(problemes).toEqual([]);
  });

  it('laisse un écart entre deux symboles qui dépassent à gauche de leur fil (doubles va-et-vient)', () => {
    // Bug vu le 6/10 : deux doubles va-et-vient à la suite se touchaient (0,1 mm d'écart).
    const second = n('interrupteur', { type: 'double-va-et-vient' }, [n('point-lumineux'), n('point-lumineux')]);
    const premier = n('interrupteur', { type: 'double-va-et-vient' }, [second]);
    let tableau!: Noeud;
    parcourir(racine, (x) => x.type === 'tableau' && (tableau = x));
    const dd = disposer(insererEnfant(racine, tableau.id, n('disjoncteur', {}, [n('cable', {}, [premier])])));
    const boite = (x: Noeud) => dd.symboles.find((s) => s.noeud === x.id)!.boite;
    expect(boite(second).x - (boite(premier).x + boite(premier).l)).toBeGreaterThan(2);
  });

  it('écrit la lettre de chaque circuit et le numéro de chaque ligne', () => {
    expect(d.etiquettes.filter((e) => e.role === 'lettre').map((e) => e.morceaux[0]!.texte)).toEqual(['A', 'B', 'C', 'D', 'E']);
    expect(d.etiquettes.filter((e) => e.role === 'numero').map((e) => e.morceaux[0]!.texte)).toEqual(['1', '2', '3', '1', '2', '1', '1']);
  });

  it('relie chaque texte modifiable à une propriété existante', () => {
    for (const e of d.etiquettes) {
      for (const m of e.morceaux) if (m.cle && e.role !== 'lettre') expect(e.noeud).toBeDefined();
    }
  });

  it('propose des points d’insertion valides, qui modifient bien le schéma', () => {
    expect(d.emplacements.length).toBeGreaterThan(20);
    for (const e of d.emplacements) {
      const nouveau = n(e.places.includes('ligne') ? 'prise' : e.places.includes('terre') ? 'terre' : 'disjoncteur');
      const a = e.action;
      const apres =
        a.type === 'enfant'
          ? insererEnfant(racine, a.parent, nouveau, a.index)
          : a.type === 'entre'
            ? insererEntre(racine, a.parent, a.enfant, nouveau)
            : reprendre(racine, a.parent, nouveau);
      expect(trouver(apres, nouveau.id), JSON.stringify(a)).not.toBeNull();
      expect(() => disposer(apres)).not.toThrow();
    }
  });

  it('n’insère jamais un circuit tout fait entre deux éléments', () => {
    // Bug vu le 5/10 : posé entre le différentiel 300 mA et le jeu de barres, le circuit
    // recevait tout le tableau sous sa prise, et le dessin se mélangeait.
    const circuitPrises = ENTREES.find((x) => x.id === 'circuit-prises')!;
    const acceptes = d.emplacements.filter((e) => emplacementAccepte(e, placesDe(circuitPrises), true, true));
    expect(acceptes.length).toBeGreaterThan(3);
    for (const e of acceptes) {
      expect(e.action.type, JSON.stringify(e.action)).toBe('enfant');
      const nouveau = instancier(circuitPrises.modele);
      const a = e.action as Extract<typeof e.action, { type: 'enfant' }>;
      const apres = insererEnfant(racine, a.parent, nouveau, a.index);
      const prise = trouver(apres, nouveau.enfants[0]!.enfants[0]!.id)!.noeud;
      expect(prise.enfants).toEqual([]);
    }
    // Un élément seul (ex. un 2e différentiel) se glisse toujours entre deux éléments.
    const simples = d.emplacements.filter((e) => emplacementAccepte(e, ['colonne'], false, true));
    expect(simples.some((e) => e.action.type === 'entre')).toBe(true);
  });

  it('fait passer le fil sous un symbole sans point de connexion (nature du courant « 3~ »)', () => {
    // Bug vu le 5/10 : « 3~ » posé au début de l'arrivée laissait un trou dans le fil.
    const r = n('origine', {}, [n('courant', { nature: 'triphase' }, [n('cable', {}, [n('compteur')])])]);
    const s = disposer(r).symboles.find((x) => x.noeud === r.enfants[0]!.id)!;
    const fil = s.dessin.primitives.find((p) => p.type === 'ligne' && p.y1 === p.y2 && p.x2 - p.x1 >= 2);
    expect(fil).toBeDefined();
    // Le « 3~ » est au-dessus du fil, sans le toucher.
    const autres = boiteEnglobante({ primitives: s.dessin.primitives.filter((p) => p !== fil), connexions: [] });
    expect(autres.y + autres.h).toBeLessThan((fil as { y1: number }).y1);
  });

  it('garde le texte sous la 1re ligne au-dessus de la colonne (borne 22 kW, 2 points, V2G)', () => {
    // Bug vu le 5/10 : le texte de la borne descendait sur le texte du câble « XVB 5G6 ».
    const borne = n('borne-recharge', { inscription: '22 kW', points: 2, bidirectionnelle: true });
    const cable = n('cable', { section: 6, nbConducteurs: 5 }, [borne]);
    const r = n('origine', {}, [n('tableau', {}, [n('disjoncteur', {}, [cable])])]);
    const d = disposer(r);
    const b = d.symboles.find((s) => s.noeud === borne.id)!.boite;
    const c = d.symboles.find((s) => s.noeud === cable.id)!.boite;
    expect(b.y + b.h).toBeLessThan(c.y);
  });

  it('dessine un dossier vide avec un point pour commencer', () => {
    const vide = disposer(n('origine'));
    expect(vide.symboles).toEqual([]);
    expect(vide.emplacements).toHaveLength(1);
  });
});

describe('bibliothèque', () => {
  const entrees = ENTREES;

  it('a des identifiants uniques', () => {
    const ids = entrees.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it.each(entrees.map((e) => [e.id, e] as const))('%s : se crée et se place', (_id, entree) => {
    expect(placesDe(entree).length).toBeGreaterThan(0);
    const racine = n('origine', {}, [n('tableau', {}, [n('disjoncteur', {}, [n('cable')])])]);
    const noeud = instancier(entree.modele);
    const cable = racine.enfants[0]!.enfants[0]!.enfants[0]!;
    const tableau = racine.enfants[0]!;
    const parent = placesDe(entree).includes('ligne') ? cable : tableau;
    expect(() => disposer(insererEnfant(racine, parent.id, noeud))).not.toThrow();
  });
});

describe('sous-tableaux', () => {
  it('dessine des jeux de barres qui ne se chevauchent pas (un sous-tableau par différentiel)', () => {
    const circuit = () => n('disjoncteur', {}, [n('cable', {}, [n('prise')])]);
    const sous = () => n('differentiel', { marquer: true }, [n('tableau', {}, [circuit(), circuit()])]);
    const racine = n('origine', {}, [
      n('cable', {}, [n('compteur', {}, [n('differentiel', { sensibilite: 300 }, [n('tableau', {}, [sous(), sous(), sous()])])])]),
    ]);
    expect(disposer(racine).traits.filter((t) => t.epais)).toHaveLength(1); // seulement le coffret : les sous-tableaux sans marque sont dedans
    const barres = disposer(racine).traits.filter((t) => t.bus);
    expect(barres).toHaveLength(4);
    barres.forEach((a, i) =>
      barres.slice(i + 1).forEach((b) => {
        if (Math.abs(a.y1 - b.y1) < 0.01) expect(a.x2 < b.x1 || b.x2 < a.x1, JSON.stringify([a, b])).toBe(true);
      }),
    );
  });
});

describe('fiche de la bibliothèque', () => {
  it('décrit ce qu’est chaque entrée', async () => {
    const { descriptionEntree, origineEntree } = await import('../src/editeur/bibliotheque');
    const trouverEntree = (id: string) => ENTREES.find((e) => e.id === id)!;
    expect(descriptionEntree(trouverEntree('disjoncteur-16'))).toEqual(['Disjoncteur : 2P - C16A, 3 kA']);
    expect(descriptionEntree(trouverEntree('circuit-prises'))).toHaveLength(3);
    // Disjoncteur + bloc différentiel : deux courants nominaux (partie différentielle, partie disjoncteur).
    expect(descriptionEntree(trouverEntree('disjoncteur-differentiel-300'))[0]).toBe(
      'Interrupteur différentiel : Δ300mA - type A, 4P - 63A, C40A - 3 kA',
    );
    expect(descriptionEntree(trouverEntree('prise-double'))[0]).toMatch(/Nombre de prises : 2/);
    expect(descriptionEntree(trouverEntree('va-et-vient'))[0]).toMatch(/Va-et-vient/);
    expect(origineEntree(trouverEntree('prise'))).toBe('rgie');
    expect(origineEntree(trouverEntree('ecran-tactile'))).toBe('propre');
    for (const e of ENTREES) expect(descriptionEntree(e).length, e.id).toBeGreaterThan(0);
  });
});

describe('adresses domotiques (comme Trikker)', () => {
  it('le bouton-poussoir affiche les repères des lampes de même adresse, même sur un autre circuit', () => {
    const doc = nouveauDocument();
    const tableau = doc.schema.enfants[0].enfants[0].enfants[0].enfants[0].enfants[1]; // différentiel 300 mA (après le câble vers le coffret)
    const bp = creerNoeud('bouton-poussoir', { adresse: 'X1' }, [creerNoeud('relais', { type: 'telerupteur' })]);
    const cable = (enfants: Noeud[]) => creerNoeud('cable', { typeCable: 'VOB', section: 1.5, conduit: true }, enfants);
    tableau.enfants.push(
      creerNoeud('disjoncteur', { calibre: 16 }, [cable([creerNoeud('module', {}, [bp])])]),
      creerNoeud('disjoncteur', { calibre: 16 }, [
        cable([creerNoeud('point-lumineux', { adresse: 'X1' }), creerNoeud('point-lumineux', { adresse: 'X1' })]),
      ]),
    );
    const textes = disposer(doc.schema).etiquettes.map((e) => e.morceaux.map((m) => m.texte).join(''));
    expect(textes).toContain('X1 (→B1, B2)');
    expect(textes.filter((t) => t === 'X1')).toHaveLength(2);
  });
});

describe('différentiel avec un seul disjoncteur', () => {
  it('un différentiel 30 mA avec un seul disjoncteur reste en colonne (pas de trait) ; trait dès le 2e', () => {
    const diff = creerNoeud('differentiel', { sensibilite: 30 }, [creerNoeud('disjoncteur')]);
    expect(colonne(diff).sousBus).toBeNull();
    diff.enfants.push(creerNoeud('disjoncteur'));
    expect(colonne(diff).sousBus?.colonnes).toHaveLength(2);
  });

  it('un disjoncteur différentiel reste en colonne avec ce qui le suit', () => {
    const dd = creerNoeud('differentiel', { sensibilite: 30, disjoncteur: true }, [creerNoeud('disjoncteur')]);
    expect(colonne(dd).sousBus).toBeNull();
  });
});

describe('plusieurs disjoncteurs derrière un même différentiel 30 mA', () => {
  it('point orange pour ajouter un 2e disjoncteur à côté ; trait fin, pas le trait épais du tableau', () => {
    const doc = nouveauDocument();
    const tableau = doc.schema.enfants[0]!.enfants[0]!.enfants[0]!.enfants[0]!.enfants[1]!; // différentiel 300 mA, dans le coffret (après le câble compteur → coffret)
    const diff = creerNoeud('differentiel', { sensibilite: 30 }, [creerNoeud('disjoncteur')]);
    tableau.enfants.push(diff);
    const d = disposer(doc.schema);
    const ajout = d.emplacements.find((e) => e.action.type === 'enfant' && e.action.parent === diff.id && e.action.index === 1);
    expect(ajout).toBeDefined();
    expect(d.traits.filter((t) => t.epais)).toHaveLength(1); // seulement le jeu de barres du tableau
  });
});

describe('coffret : compteur → coffret → 300 mA → 30 mA → disjoncteurs ; terre avant le coffret', () => {
  const N = creerNoeud;
  // Ancien rangement (dossier « Exemple ») : compteur → 300 mA → 30 mA → tableau → disjoncteurs.
  const ancien = () =>
    N('origine', {}, [
      N('cable', {}, [
        N('compteur', {}, [
          N('differentiel', { sensibilite: 300, disjoncteur: true }, [
            N('differentiel', { sensibilite: 30 }, [
              N('tableau', {}, [N('barrette-terre', {}, [N('terre')]), N('disjoncteur'), N('disjoncteur')]),
            ]),
          ]),
        ]),
      ]),
    ]);

  it('range le 300 mA et le 30 mA dans le coffret ; la terre reste au coffret', () => {
    const r = rangerCoffret(ancien());
    const tableau = r.enfants[0]!.enfants[0]!.enfants[0]!;
    expect(tableau.type).toBe('tableau');
    expect(tableau.enfants.map((e) => e.type)).toEqual(['barrette-terre', 'differentiel']);
    const d30 = tableau.enfants[1]!.enfants[0]!;
    expect(d30.proprietes.sensibilite).toBe(30);
    expect(d30.enfants.map((e) => e.type)).toEqual(['disjoncteur', 'disjoncteur']);
    expect(rangerCoffret(r)).toBe(r); // déjà rangé : rien ne change
    const neuf = nouveauDocument().schema;
    expect(rangerCoffret(neuf)).toBe(neuf); // un nouveau dossier est déjà rangé ainsi
  });

  it('un seul trait épais (le coffret), la terre sur l’alimentation, à gauche du coffret ; pas de lettre au 300 mA', () => {
    const r = rangerCoffret(ancien());
    const d = disposer(r);
    const epais = d.traits.filter((t) => t.epais);
    expect(epais).toHaveLength(1);
    const terre = d.symboles.find((s) => s.noeud === r.enfants[0]!.enfants[0]!.enfants[0]!.enfants[0]!.id)!;
    const coffret = epais[0]!;
    expect(terre.boite.y).toBeGreaterThan(coffret.y1); // sous le coffret, sur l'alimentation
    const montee = d.traits.find((t) => t.x1 === t.x2 && t.y2 === coffret.y1 && t.y1 > coffret.y1)!;
    expect(terre.boite.x + terre.boite.l).toBeLessThan(montee.x1); // avant la montée vers le coffret
    const d300 = r.enfants[0]!.enfants[0]!.enfants[0]!.enfants[1]!;
    expect(d.reperes.get(d300.id)?.circuit).toBeUndefined();
    expect([...d.reperes.values()].filter((x) => x.porteLettre)).toHaveLength(2); // A et B : les disjoncteurs
  });
});

describe('point orange au bout du coffret', () => {
  const finCoffret = (racine: Noeud) => {
    const d = disposer(racine);
    return d.emplacements.filter((e) => e.y === 0 && e.places.includes('colonne')).sort((a, b) => b.x - a.x)[0]!.action;
  };
  it('le 300 mA seul sur le coffret : le point à sa droite ajoute à côté de lui, pas derrière (11/11/2026)', () => {
    const doc = nouveauDocument();
    let d300!: Noeud;
    let tableau!: Noeud;
    parcourir(doc.schema, (x) => (x.type === 'differentiel' && (d300 = x), x.type === 'tableau' && (tableau = x)));
    const r = [n('disjoncteur'), n('disjoncteur')].reduce((s, d) => insererEnfant(s, d300.id, d), doc.schema);
    expect(finCoffret(r)).toEqual({ type: 'enfant', parent: tableau.id, index: tableau.enfants.length });
    // Derrière le 300 mA : le point au bout de sa propre ligne (celle de A, B…).
    const derriere = disposer(r).emplacements.filter((e) => e.action.type === 'enfant' && e.action.parent === d300.id);
    expect(derriere.map((e) => (e.action as { index: number }).index)).toContain(2);
  });
  it('deux différentiels côte à côte : on ajoute un départ à côté du second, pas dedans (11/11/2026)', () => {
    const doc = nouveauDocument();
    let tableau!: Noeud;
    parcourir(doc.schema, (x) => x.type === 'tableau' && (tableau = x));
    const r = insererEnfant(doc.schema, tableau.id, n('differentiel', { sensibilite: 30 }, [n('disjoncteur'), n('disjoncteur')]));
    const nb = trouver(r, tableau.id)!.noeud.enfants.length;
    expect(finCoffret(r)).toEqual({ type: 'enfant', parent: tableau.id, index: nb });
    // La barrette de terre est un enfant du tableau sans être une colonne : chaque point du
    // coffret pose bien le départ à sa place (avant, après le 300 mA, après le 30 mA).
    const enfants = trouver(r, tableau.id)!.noeud.enfants;
    const points = disposer(r)
      .emplacements.filter((e) => e.y === 0 && e.action.type === 'enfant' && e.action.parent === tableau.id && e.places.includes('colonne'))
      .sort((a, b) => a.x - b.x);
    const ordre = points.map((p) => {
      const pose = insererEnfant(r, tableau.id, n('disjoncteur', { nomCircuit: 'nouveau' }), (p.action as { index: number }).index);
      return trouver(pose, tableau.id)!
        .noeud.enfants.filter((e) => e.type !== 'barrette-terre')
        .map((e) => (e.proprietes.nomCircuit === 'nouveau' ? 'N' : String(e.proprietes.sensibilite)))
        .join(' ');
    });
    expect(enfants.map((e) => e.type)).toEqual(['barrette-terre', 'differentiel', 'differentiel']);
    expect(ordre).toEqual(['N 300 30', '300 N 30', '300 30 N']);
  });
});

describe('extracteur de salle de bain', () => {
  it('la recherche « extracteur » trouve le ventilateur du RGIE (2.13)', () => {
    const trouve = ENTREES.filter((x) => `${x.nom} ${x.aussi ?? ''}`.toLowerCase().includes('extracteur'));
    expect(trouve.map((x) => x.id)).toContain('ventilateur');
  });
});

describe('trait épais : seulement pour un coffret', () => {
  const N = creerNoeud;
  const epais = (sous: Noeud) =>
    disposer(N('origine', {}, [N('compteur', {}, [N('tableau', {}, [N('differentiel', { sensibilite: 30 }, [sous])])])])).traits.filter(
      (t) => t.epais,
    ).length;
  const deux = () => [N('disjoncteur'), N('disjoncteur')];
  it('tableau sans marque posé sur un 30 mA : dans le même coffret, trait fin', () => {
    expect(epais(N('tableau', {}, deux()))).toBe(1);
  });
  it('sous-tableau avec sa marque, ou alimenté par un câble : coffret à part, trait épais', () => {
    expect(epais(N('tableau', { marque: '1/' }, deux()))).toBe(2);
    expect(epais(N('disjoncteur', {}, [N('cable', {}, [N('tableau', {}, deux())])]))).toBe(2);
  });
});

describe('câbles en cascade', () => {
  it('pose → type → section ; « XVB 3G2,5 » se trouve encore par la recherche', () => {
    const groupe = PALETTE.flatMap((c) => c.groupes).find((g) => g.cascade)!;
    expect(groupe.cascade!.map((p) => p.nom).slice(0, 4)).toEqual(['Encastré', 'Encastré sous tube', 'Sur paroi', 'Sur paroi sous tube']);
    const vob = groupe.cascade![1]!.suite!.find((t) => t.nom === 'VOB')!;
    expect(vob.suite!.find((x) => x.nom === '4 mm²')!.entree.modele.proprietes).toMatchObject({
      typeCable: 'VOB',
      section: 4,
      conduit: true,
    });
    expect(groupe.cascade![0]!.suite!.some((t) => t.nom === 'VOB')).toBe(false); // VOB seulement sous tube
    expect(ENTREES.some((x) => x.aussi === 'XVB 3G2,5')).toBe(true);
  });

  it('tous les câbles par étapes : pose → famille → modèle, plus de listes à plat (demande du 11/11/2026)', () => {
    const cables = PALETTE.find((c) => c.id === 'cables')!;
    expect(cables.groupes.filter((g) => g.elements.some((x) => x.modele.type === 'cable')).map((g) => g.nom)).toEqual(['Câbles']);
    const groupe = cables.groupes.find((g) => g.cascade)!;
    const paroi = groupe.cascade!.find((p) => p.nom === 'Sur paroi')!;
    expect(paroi.suite!.map((x) => x.nom)).toEqual([
      'XVB',
      'VVB',
      'EXVB',
      'XGB',
      'Sonnerie (SVV, SGG)',
      'TGGF',
      'Alarme',
      'Bus KNX',
      'Réseau (UTP, FTP)',
      'Photovoltaïque',
    ]);
    const xvb = paroi.suite!.find((x) => x.nom === 'XVB')!;
    expect(xvb.suite!.map((x) => x.nom)).toEqual(['3 conducteurs', '4 conducteurs (moteur de volet)', '5 conducteurs (triphasé)']);
    // Moteur de volet (6/12/2026) : 4G1,5 (montée, descente, neutre, terre).
    expect(xvb.suite![1]!.entree.modele.proprietes).toMatchObject({ typeCable: 'XVB', section: 1.5, nbConducteurs: 4 });
    expect(xvb.suite![2]!.suite!.find((x) => x.nom === '6 mm²')!.entree.modele.proprietes).toMatchObject({
      pose: 'apparente',
      typeCable: 'XVB',
      section: 6,
      nbConducteurs: 5,
    });
    const reseau = paroi.suite!.find((x) => x.nom === 'Réseau (UTP, FTP)')!;
    expect(reseau.suite!.map((x) => x.nom)).toEqual(['UTP Cat 5e', 'UTP Cat 6', 'FTP Cat 6']);
    expect(reseau.suite![1]!.entree.modele.proprietes).toMatchObject({ pose: 'apparente', typeCable: 'UTP Cat 6' });
    // Dehors : seulement les câbles d'alimentation qui s'y posent.
    expect(groupe.cascade!.find((p) => p.nom === 'Souterrain')!.suite!.map((x) => x.nom)).toEqual(['EXVB', 'XVB']);
    expect(groupe.cascade!.find((p) => p.nom === 'Aérien')!.suite!.map((x) => x.nom)).toEqual(['XVB']);
    // Chaque modèle une seule fois, avec un nom qui dit son mode de pose.
    const ids = groupe.elements.map((x) => x.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(groupe.elements.every((x) => /encastré|paroi|souterrain|aérien/.test(x.nom))).toBe(true);
  });
});

describe('30 mA entre un 300 mA et ses disjoncteurs', () => {
  it('un point orange entre le différentiel et sa ligne de répartition reprend tous les circuits', () => {
    const N = creerNoeud;
    const d300 = N('differentiel', { sensibilite: 300 }, [N('disjoncteur'), N('disjoncteur')]);
    const racine = N('origine', {}, [N('compteur', {}, [N('tableau', {}, [d300])])]);
    const point = disposer(racine).emplacements.find((e) => e.action.type === 'reprendre' && e.action.parent === d300.id);
    expect(point).toBeDefined();
    const apres = reprendre(racine, d300.id, N('differentiel', { sensibilite: 30 }));
    const d30 = trouver(apres, d300.id)!.noeud.enfants[0]!;
    expect(d30.proprietes.sensibilite).toBe(30);
    expect(d30.enfants).toHaveLength(2);
  });
});

describe('numéro des différentiels', () => {
  it('le repère « D1 » est écrit au-dessus des caractéristiques', () => {
    const N = creerNoeud;
    const d = N('differentiel', { sensibilite: 30, repere: 'D1' }, [N('disjoncteur'), N('disjoncteur')]);
    const racine = N('origine', {}, [N('compteur', {}, [N('tableau', {}, [d])])]);
    const textes = disposer(racine)
      .etiquettes.filter((e) => e.noeud === d.id)
      .map((e) => e.morceaux.map((m) => m.texte).join(''));
    expect(textes[0]).toBe('D1');
    expect(textes[1]).toContain('Δ30mA');
  });
});

describe('repères des contacteurs et des relais', () => {
  it('KM pour un contacteur, KA pour un relais ; un repère tapé est gardé, une bobine seule n’en reçoit pas', () => {
    const N = creerNoeud;
    const km = N('relais', { type: 'contacteur' });
    const kmManuel = N('relais', { type: 'contacteur', repere: 'KM1' });
    const ka = N('relais', { type: 'relais' });
    const bobine = N('relais', { type: 'contacteur', partie: 'bobine' });
    const tele = N('relais', { type: 'telerupteur' });
    const racine = N('origine', {}, [
      N(
        'tableau',
        {},
        [km, kmManuel, ka, bobine, tele].map((r) => N('disjoncteur', {}, [r])),
      ),
    ]);
    const r = reperesRelais(racine);
    expect(r.get(km.id)).toBe('KM2');
    expect(r.has(kmManuel.id)).toBe(false);
    expect(r.get(ka.id)).toBe('KA1');
    expect(r.has(bobine.id)).toBe(false);
    expect(r.has(tele.id)).toBe(false);
  });
});

describe('ligne d’alimentation qui porte elle-même le jeu de barres (essai de la nuit du 2/11/2026)', () => {
  // Compteur → câble à deux départs, sans coffret : le câble est le dernier de la ligne et porte le jeu de barres.
  const schema = () =>
    creerNoeud('origine', {}, [
      creerNoeud('compteur', {}, [
        creerNoeud('cable', {}, [creerNoeud('disjoncteur', { calibre: 16 }), creerNoeud('disjoncteur', { calibre: 20 })]),
      ]),
    ]);
  const compter = (r: Noeud) => {
    let k = 0;
    parcourir(r, () => k++);
    return k;
  };

  it('aucun point orange « entre un élément et lui-même »', () => {
    const d = disposer(schema());
    expect(d.emplacements.filter((e) => e.action.type === 'entre' && e.action.parent === e.action.enfant)).toEqual([]);
  });

  it('déplacer une branche vers un point qui ne mène nulle part ne la perd pas', () => {
    const r = schema();
    const cable = r.enfants[0]!.enfants[0]!;
    const disj = cable.enfants[1]!;
    const apres = deplacerBranche(r, disj.id, { type: 'entre', parent: cable.id, enfant: cable.id });
    expect(compter(apres)).toBe(compter(r));
    expect(trouver(apres, disj.id)).not.toBeNull();
  });
});
