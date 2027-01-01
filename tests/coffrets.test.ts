// @vitest-environment happy-dom
// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Plusieurs coffrets dans un même dossier (PLAN_coffrets.md) : onglets, renvoi, arrivée.

import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { importerTrik } from '../src/import/trik';
import { verifier } from '../src/verification/regles';
import { insererEnfant, parcourir } from '../src/modele/arbre';
import { creerNoeud, nouveauDocument } from '../src/modele/document';
import {
  alimentationCoffret,
  coffretDe,
  extraireCoffret,
  listeCoffrets,
  prochaineMarque,
  renouvelerIdentifiants,
} from '../src/modele/coffrets';
import { numeroter } from '../src/modele/numerotation';
import type { Noeud } from '../src/modele/types';
import { disposer } from '../src/schema/disposition';
import { lireTexte, versTexte } from '../src/modele/fichier';
import { nouvellePage } from '../src/modele/plan';

/** Maison avec un coffret principal et un coffret « garage » alimenté par un disjoncteur 40 A. */
function maison() {
  const doc = nouveauDocument();
  let diff300: Noeud | undefined;
  parcourir(doc.schema, (n) => {
    if (n.type === 'differentiel') diff300 = n;
  });
  const prise = creerNoeud('prise');
  const circuitGarage = creerNoeud('disjoncteur', { calibre: 16 }, [creerNoeud('cable', {}, [prise])]);
  const garage = creerNoeud('tableau', { marque: prochaineMarque(doc.schema), coffretSepare: true, nomCoffret: 'garage' }, [circuitGarage]);
  const depart = creerNoeud('disjoncteur', { calibre: 40 }, [creerNoeud('cable', { section: 6 }, [garage])]);
  const lampe = creerNoeud('disjoncteur', { calibre: 16 }, [creerNoeud('cable', {}, [creerNoeud('point-lumineux')])]);
  const racine = insererEnfant(insererEnfant(doc.schema, diff300!.id, lampe), diff300!.id, depart);
  return { racine, garage, depart, prise, lampe };
}

const textes = (d: ReturnType<typeof disposer>) => d.etiquettes.map((e) => e.morceaux.map((m) => m.texte).join(''));

describe('Coffrets à part', () => {
  it('liste les coffrets, avec la marque 2/ donnée automatiquement', () => {
    const { racine, garage } = maison();
    expect(listeCoffrets(racine).map((c) => c.nom)).toEqual(['Coffret principal', 'TD2 – garage']);
    expect(garage.proprietes.marque).toBe('2/');
    expect(prochaineMarque(racine)).toBe('3/');
  });

  it('range chaque élément dans son coffret et trouve ce qui alimente le garage', () => {
    const { racine, garage, depart, prise, lampe } = maison();
    expect(coffretDe(racine, prise.id)).toBe(garage.id);
    expect(coffretDe(racine, lampe.id)).toBeNull();
    const a = alimentationCoffret(racine, garage.id);
    expect(a.protection?.id).toBe(depart.id);
    expect(a.coffret).toBe('Coffret principal');
    // Lettres : le garage recommence à A, avec sa marque.
    expect(numeroter(racine).get(prise.id)?.circuit).toBe('TD2/A');
  });

  it('le coffret principal montre un renvoi, le coffret à part son contenu et son arrivée', () => {
    const { racine, garage, depart, prise } = maison();
    const principal = disposer(racine);
    expect(principal.symboles.some((s) => s.noeud === prise.id)).toBe(false);
    expect(textes(principal)).toContain('→ TD2 – garage (voir son onglet)');
    const vue = disposer(racine, { coffret: garage.id });
    expect(vue.symboles.some((s) => s.noeud === prise.id)).toBe(true);
    const lettre = numeroter(racine).get(depart.id)?.circuit;
    expect(lettre).toBeTruthy();
    expect(textes(vue)).toContain(`Alimenté par le circuit ${lettre} – Coffret principal`);
    // Aucun point d'insertion ne vise la racine (le coffret n'y est pas raccordé directement).
    expect(vue.emplacements.every((e) => !('enfant' in e.action) || e.action.enfant !== garage.id)).toBe(true);
  });
});

// Dossiers privés de l'utilisateur (jamais publiés) : un dossier en trois fichiers Trikker, « X »
// (coffret 1), « X 2 » et « X 3 », un coffret par fichier. Trouvé d'office, sans nom écrit ici.
const PRIVE = path.resolve(__dirname, '../../exemples');
const nomsPrives = fs.existsSync(PRIVE) ? fs.readdirSync(PRIVE) : [];
const base = nomsPrives
  .map((f) => /^(.+) 2\.trik$/.exec(f)?.[1])
  .find((b) => b && nomsPrives.includes(`${b}.trik`) && nomsPrives.includes(`${b} 3.trik`));
const fichiers = base ? [base, `${base} 2`, `${base} 3`].map((f) => path.join(PRIVE, `${f}.trik`)) : [];

describe.skipIf(!base)('Trois fichiers Trikker réunis en un dossier (privé)', () => {
  it('chaque fichier devient un coffret, dessiné et vérifié', () => {
    const [un, ...autres] = fichiers.map((f) => importerTrik(fs.readFileSync(f, 'utf8')).document);
    let racine = un!.schema;
    for (const [i, d] of autres.entries()) {
      const contenu = extraireCoffret(d.schema, racine, `${base} ${i + 2}`, true);
      expect(contenu).not.toBeNull();
      // Raccordé derrière un nouveau disjoncteur 40 A, au bout du premier tableau trouvé.
      let tableau: Noeud | undefined;
      parcourir(racine, (n) => {
        if (!tableau && n.type === 'tableau') tableau = n;
      });
      racine = insererEnfant(racine, tableau!.id, creerNoeud('disjoncteur', { calibre: 40 }, [contenu!]));
    }
    const coffrets = listeCoffrets(racine);
    expect(coffrets.map((c) => c.nom)).toEqual(['Coffret principal', `TD2 – ${base} 2`, `TD3 – ${base} 3`]);
    for (const c of coffrets) expect(disposer(racine, { coffret: c.id }).symboles.length).toBeGreaterThan(3);
    // Les lettres des coffrets 2 et 3 ont leur marque ; la vérification voit tout le dossier.
    const lettres = [...numeroter(racine).values()].map((r) => r.circuit ?? '');
    expect(lettres.some((l) => l.startsWith('TD2/'))).toBe(true);
    expect(lettres.some((l) => l.startsWith('TD3/'))).toBe(true);
    expect(verifier(racine).some((r) => r.circuit?.startsWith('TD3/'))).toBe(true);
  });
});

describe('coffret repris d’une copie du même dossier (TD2 et TD3 faits à partir du TGBT)', () => {
  const copie = () => {
    const doc = nouveauDocument();
    const tableau = doc.schema.enfants[0]!.enfants[0]!.enfants[0]!.enfants[0]!;
    const lampe = creerNoeud('point-lumineux');
    tableau.enfants[1]!.enfants.push(creerNoeud('disjoncteur', { calibre: 16 }, [creerNoeud('cable', {}, [lampe])]));
    const page = nouvellePage('Rez');
    page.symboles.push({
      id: 's1',
      noeudId: lampe.id,
      position: { x: 0, y: 0 },
      rotation: 0,
      texte: 'auto',
      miroirH: false,
      miroirV: false,
      couleur: '',
      verrouille: false,
    });
    doc.plan.pages = [page];
    return { doc, lampe };
  };
  const ids = (n: Noeud) => {
    const l: string[] = [];
    parcourir(n, (x) => l.push(x.id));
    return l;
  };

  it('reçoit de nouveaux identifiants, et le plan reste relié à ses éléments', () => {
    const { doc, lampe } = copie();
    const neuf = renouvelerIdentifiants(doc.schema, doc.plan);
    const anciens = new Set(ids(doc.schema));
    expect(ids(neuf.schema).some((id) => anciens.has(id))).toBe(false);
    const lie = neuf.plan.pages[0]!.symboles[0]!.noeudId;
    expect(lie).not.toBe(lampe.id);
    expect(ids(neuf.schema)).toContain(lie);
  });

  it('n’emporte pas la terre de son fichier (sous-coffret)', () => {
    const { doc } = copie();
    const coffret = extraireCoffret(doc.schema, nouveauDocument().schema, 'TD2')!;
    const types: string[] = [];
    parcourir(coffret, (x) => types.push(x.type));
    expect(types.filter((t) => t === 'terre' || t === 'barrette-terre')).toEqual([]);
  });

  it('un dossier déjà assemblé avec des identifiants en double est réparé à l’ouverture', () => {
    const { doc } = copie();
    const double = creerNoeud('prise');
    const tableau = doc.schema.enfants[0]!.enfants[0]!.enfants[0]!.enfants[0]!;
    tableau.enfants[1]!.enfants.push(
      creerNoeud('disjoncteur', { calibre: 16 }, [creerNoeud('cable', {}, [{ ...double, id: tableau.id }])]),
    );
    const relu = lireTexte(versTexte(doc)).document;
    const liste = ids(relu.schema);
    expect(new Set(liste).size).toBe(liste.length);
  });
});

describe('coffret à part alimenté sans disjoncteur (câble direct derrière le 300 mA)', () => {
  it('a son onglet et dit par quel câble il est alimenté', () => {
    const doc = nouveauDocument();
    const d300 = doc.schema.enfants[0]!.enfants[0]!.enfants[0]!.enfants[0]!.enfants[1]!;
    const td2 = creerNoeud('tableau', { marque: '2/', coffretSepare: true, nomCoffret: 'TD2' }, [
      creerNoeud('disjoncteur', { calibre: 16 }, [creerNoeud('cable', {}, [creerNoeud('prise')])]),
    ]);
    d300.enfants.push(creerNoeud('cable', { nomCircuit: 'Alimentation TD2' }, [td2]));
    expect(listeCoffrets(doc.schema).map((c) => c.nom)).toEqual(['Coffret principal', 'TD2']);
    expect(alimentationCoffret(doc.schema, td2.id)).toMatchObject({ protection: null, coffret: 'Coffret principal' });
    const textes = disposer(doc.schema, { coffret: td2.id }).etiquettes.flatMap((e) => e.morceaux.map((m) => m.texte));
    expect(textes).toContain('Alimenté par « Alimentation TD2 » (sans disjoncteur) – Coffret principal');
  });
});
