// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Relecture des dossiers (24/12/2026) : copies, coffrets repris d'un fichier, numéro de format, ouverture avec
// perte, enregistrement, aperçu, import Eendraadschema.

import { readdirSync, readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { insererEnfant, parcourir, trouver } from '../src/modele/arbre';
import { ajouterPlan, ajouterRemarques, extraireCoffret, renouvelerIdentifiants } from '../src/modele/coffrets';
import { creerNoeud, nouveauDocument } from '../src/modele/document';
import { lireTexte, versTexte } from '../src/modele/fichier';
import { ELEMENTS } from '../src/modele/elements';
import { planVide } from '../src/modele/plan';
import { CHAMPS_DOSSIER, formatAEcrire, TYPES_1_0_37, TYPES_FORMAT_3 } from '../src/modele/version-format';
import type { DocumentUnipos, Noeud } from '../src/modele/types';
import { convertirEds } from '../src/import/eds';
import { construirePages, OPTIONS_PAR_DEFAUT } from '../src/impression/pages';
import { ENTREES } from '../src/editeur/bibliotheque';
import { inserer } from '../src/editeur/actions';
import { copierSelection } from '../src/editeur/copies-favoris';
import { enregistrer, lireAutreDossier, ouvrirContenu } from '../src/editeur/commandes-fichier';
import { lireEtat, modifierDocument, ouvrirDocument, selectionner } from '../src/editeur/etat';

const liste = (r: Noeud, type: string) => {
  const l: Noeud[] = [];
  parcourir(r, (n) => n.type === type && l.push(n));
  return l;
};
/** Dossier neuf avec, dans son tableau, les départs donnés. */
function dossier(...departs: Noeud[]): DocumentUnipos {
  const doc = nouveauDocument();
  const tableau = liste(doc.schema, 'tableau')[0]!;
  return { ...doc, schema: departs.reduce((s, d) => insererEnfant(s, tableau.id, d), doc.schema) };
}
const depart = (...enfants: Noeud[]) => creerNoeud('disjoncteur', {}, [creerNoeud('cable', {}, enfants)]);

afterEach(() => vi.unstubAllGlobals());

describe('copies', () => {
  it('coller une branche avec deux coffrets : deux marques différentes', () => {
    const interne = creerNoeud('tableau', { marque: '3/' }, [depart(creerNoeud('prise'))]);
    const td = creerNoeud('tableau', { marque: '2/' }, [depart(creerNoeud('prise')), depart(interne)]);
    const source = depart(td);
    const cible = depart();
    ouvrirDocument(dossier(source, cible), null);
    selectionner({ id: td.id, branche: true });
    copierSelection();
    inserer({ type: 'enfant', parent: cible.enfants[0]!.id, index: 0 }, lireEtat().copies[0]!);
    const marques = liste(lireEtat().document.schema, 'tableau')
      .map((x) => String(x.proprietes.marque))
      .filter(Boolean);
    expect(new Set(marques).size, marques.join(' ')).toBe(marques.length);
  });

  it('coffret repris d’un fichier qui a déjà un sous-coffret : deux marques différentes', () => {
    const sous = creerNoeud('tableau', { marque: '2/' }, [depart(creerNoeud('prise'))]);
    const autre = dossier(depart(sous));
    const ici = dossier(depart());
    const lu = renouvelerIdentifiants(autre.schema, autre.plan);
    const contenu = extraireCoffret(lu.schema, ici.schema, 'Annexe')!;
    const marques = liste(contenu, 'tableau').map((x) => String(x.proprietes.marque));
    expect(new Set(marques).size, marques.join(' ')).toBe(marques.length);
  });

  it('coffret repris d’un fichier : la domotique en préparation sur le plan reste', () => {
    const plan = { ...planVide(), domotique: { alimentation: 'un', boutons: 'bus-module', circuitsLampes: 1 } as const };
    expect(ajouterPlan(plan, planVide())).toEqual(plan);
  });

  it('coffret repris d’un fichier Eendraadschema', async () => {
    const contenu = {
      data: [
        { id: 1, parent: 0, props: { type: 'Aansluiting', bescherming: 'geen', adres: 'Kelder' } },
        { id: 2, parent: 1, props: { type: 'Bord' } },
        { id: 3, parent: 2, props: { type: 'Kring', bescherming: 'automatisch', amperage: '20', type_kabel: 'XVB 3G2,5' } },
      ],
    };
    const { document, remarques } = await lireAutreDossier({ nom: 'Garage.eds', texte: `TXT0040000${JSON.stringify(contenu)}` });
    expect(liste(extraireCoffret(document.schema, dossier().schema, 'Garage')!, 'disjoncteur').length).toBe(1);
    const infos = ajouterRemarques({ ...dossier().infos, remarques: 'Clé chez le voisin' }, remarques!);
    expect(infos.remarques).toBe('Clé chez le voisin\nEendraadschema, Aansluiting : Kelder');
  });

  const double2d = ENTREES.filter((e) => (e.freres?.length ?? 0) === 1);
  const jumeauxDehors = (r: Noeud, dans: Noeud) => {
    const ids = new Set<string>();
    parcourir(dans, (n) => ids.add(n.id));
    return liste(dans, 'interrupteur').filter(
      (n) => n.proprietes.jumeau && !ids.has(String(n.proprietes.jumeau)) && trouver(r, String(n.proprietes.jumeau)),
    );
  };
  it('copier un circuit avec un double 2D : la copie ne renvoie pas aux interrupteurs de l’original', () => {
    const a = depart();
    const b = creerNoeud('jeu-de-barres');
    ouvrirDocument(dossier(a, b), null);
    let ok = false;
    for (const e of double2d) {
      inserer({ type: 'enfant', parent: a.enfants[0]!.id, index: 0 }, e);
      if (liste(lireEtat().document.schema, 'interrupteur').some((n) => n.proprietes.jumeau)) {
        ok = true;
        break;
      }
    }
    expect(ok, 'double 2D posé').toBe(true);
    selectionner({ id: a.id, branche: true });
    copierSelection();
    const tableau = liste(lireEtat().document.schema, 'tableau')[0]!;
    inserer({ type: 'enfant', parent: tableau.id, index: tableau.enfants.length }, lireEtat().copies[0]!);
    const s = lireEtat().document.schema;
    const copie = trouver(s, lireEtat().selection!.id)!.noeud;
    expect(copie.id).not.toBe(a.id);
    expect(liste(copie, 'interrupteur').length).toBeGreaterThan(0);
    expect(jumeauxDehors(s, copie).length).toBe(0);
    // Dans la copie aussi, les deux va-et-vient se posent ensemble.
    const inter = new Map(liste(copie, 'interrupteur').map((n) => [n.id, n.proprietes.jumeau]));
    const paires = [...inter].filter(([, j]) => j !== undefined);
    expect(paires.length).toBe(liste(trouver(s, a.id)!.noeud, 'interrupteur').filter((n) => n.proprietes.jumeau).length);
    for (const [id, j] of paires) expect(inter.get(String(j))).toBe(id);
  });

  it('copie faite par une ancienne version : le renvoi à l’original est retiré à l’ouverture', () => {
    const x = creerNoeud('interrupteur');
    const y = creerNoeud('interrupteur', { jumeau: x.id });
    x.proprietes.jumeau = y.id;
    const copie = creerNoeud('interrupteur', { jumeau: y.id });
    const lu = lireTexte(versTexte(dossier(depart(x, y, copie)))).document;
    expect(liste(lu.schema, 'interrupteur').map((n) => n.proprietes.jumeau)).toEqual([y.id, x.id, undefined]);
  });

  it('nouveaux identifiants d’un dossier repris : le double 2D reste ensemble', () => {
    const x = creerNoeud('interrupteur');
    const y = creerNoeud('interrupteur', { jumeau: x.id });
    x.proprietes.jumeau = y.id;
    const d = dossier(depart(x, y));
    const { schema } = renouvelerIdentifiants(d.schema, d.plan);
    const [x2, y2] = liste(schema, 'interrupteur');
    expect([x2!.proprietes.jumeau, y2!.proprietes.jumeau]).toEqual([y2!.id, x2!.id]);
  });
});

describe('impression', () => {
  it('aperçu : deux pages n’ont pas le même identifiant de découpe', () => {
    const circuits = Array.from({ length: 12 }, () => depart(creerNoeud('prise'), creerNoeud('point-lumineux')));
    const td = creerNoeud('tableau', { marque: '2/', coffretSepare: true }, circuits);
    const pages = construirePages(dossier(depart(td)), OPTIONS_PAR_DEFAUT);
    const vus = new Map<string, string>();
    const fautes: string[] = [];
    for (const p of pages)
      for (const m of p.svg.matchAll(/<clipPath id="([^"]+)"><rect [^>]*width="([\d.]+)"/g)) {
        const avant = vus.get(m[1]!);
        if (avant !== undefined && avant !== m[2]) fautes.push(`${m[1]} : ${avant} mm puis ${m[2]} mm`);
        vus.set(m[1]!, m[2]!);
      }
    expect(fautes).toEqual([]);
  });
});

/** Fenêtre d'un navigateur : fichier gardé en mémoire. */
function fausseFenetre(pendantEcriture?: () => void) {
  const ecrits: string[] = [];
  const poignee = {
    name: 'Maison.unipos',
    createWritable: async () => ({
      write: async (d: string) => {
        pendantEcriture?.();
        ecrits.push(d);
      },
      close: async () => {},
    }),
  };
  const memoire = new Map<string, string>();
  const questions: string[] = [];
  const proposes: string[] = [];
  vi.stubGlobal('window', {
    showSaveFilePicker: async (o: { suggestedName: string }) => (proposes.push(o.suggestedName), { ...poignee, name: o.suggestedName }),
    confirm: (q: string) => (questions.push(q), false),
    localStorage: {
      getItem: (k: string) => memoire.get(k) ?? null,
      setItem: (k: string, v: string) => void memoire.set(k, v),
      removeItem: (k: string) => void memoire.delete(k),
    },
  });
  return { poignee, ecrits, questions, proposes };
}

describe('enregistrement', () => {
  it('une modification faite pendant l’enregistrement reste « non enregistrée »', async () => {
    ouvrirDocument(dossier(depart()), null);
    const nommer = (nom: string) => modifierDocument((d) => ({ ...d, infos: { ...d.infos, remarques: nom } }));
    nommer('avant');
    const { ecrits } = fausseFenetre(() => nommer('pendant'));
    await enregistrer(false);
    expect(ecrits[0]).toContain('avant');
    expect(ecrits[0]).not.toContain('pendant');
    expect(lireEtat().modifie).toBe(true);
  });

  it('ouverture avec perte : message clair, puis « Enregistrer » demande un autre nom', async () => {
    const o = JSON.parse(versTexte(dossier(depart(creerNoeud('prise', { texte: 'x' }))))) as { schema: Noeud };
    const prise = liste(o.schema, 'prise')[0]!;
    prise.type = 'element-de-2027';
    prise.proprietes = { reglage: 'important' };
    const { poignee, proposes } = fausseFenetre();
    await ouvrirContenu({ nom: 'Maison.unipos', chemin: 'C:\\Plans\\Maison.unipos', texte: JSON.stringify(o), poignee });
    expect(lireEtat().fichier).toEqual({ nom: 'Maison (copie).unipos', dossier: 'C:\\Plans' });
    expect(lireEtat().message?.texte).toMatch(/pas pu être reprise/);
    await enregistrer(false);
    expect(proposes).toEqual(['Maison (copie).unipos']);
  });

  it('dossier normal : garde son fichier, « Enregistrer » le réécrit sans rien demander', async () => {
    const { poignee, ecrits, proposes } = fausseFenetre();
    await ouvrirContenu({ nom: 'Maison.unipos', texte: versTexte(dossier()), poignee });
    expect(lireEtat().fichier?.poignee).toBe(poignee);
    await enregistrer(false);
    expect([ecrits.length, proposes.length]).toEqual([1, 0]);
  });

  it('partie inconnue ou abîmée : signalée ; champ abandonné exprès : non', () => {
    const texte = versTexte(dossier());
    const lire = (plus: Record<string, unknown>) => lireTexte(JSON.stringify({ ...(JSON.parse(texte) as object), ...plus }));
    expect(lire({ partieDe2027: { lignes: ['travail'] } }).perte).toBe(true);
    expect(lire({ plan: { pages: 'abîmé' } }).perte).toBe(true);
    expect(lire({ multiLibre: { feuilles: [{ titre: 'x', elements: [{ type: 'de-2027', x: 1, y: 1 }] }] } }).perte).toBe(true);
    expect(lire({ etiquettes: [['A']], mesures: {} }).perte).toBe(false);
    expect(lire({ versionFormat: 1, plan: undefined }).perte).toBe(false);
  });

  it('exemples du programme : ouverts sans perte', () => {
    const racine = new URL('../src/guides/exemples/', import.meta.url);
    const fichiers = ['', 'nl/', 'de/'].flatMap((d) =>
      readdirSync(new URL(d || '.', racine))
        .filter((f) => f.endsWith('.unipos'))
        .map((f) => d + f),
    );
    expect(fichiers.length).toBeGreaterThan(20);
    for (const f of fichiers) {
      const lu = lireTexte(readFileSync(new URL(f, racine), 'utf8'));
      expect([f, lu.perte, lu.avertissements]).toEqual([f, false, []]);
    }
  });
});

describe('numéro de format (la 1.0.37 refuse tout ce qui est au-dessus de 2)', () => {
  const format = (d: DocumentUnipos) => (JSON.parse(versTexte(d)) as { versionFormat: number }).versionFormat;
  const avecLibre = (n: Noeud): DocumentUnipos => ({ ...dossier(), plan: { ...planVide(), libres: [n] } });

  it('dossier simple : 2, même avec les options du matériel, qu’elle garde', () => {
    expect(format(dossier(depart(creerNoeud('prise', { boite: 'profonde', plaque: 'verticale' }), creerNoeud('relais'))))).toBe(2);
    expect(format({ ...dossier(), metre: {} })).toBe(2);
  });

  it('ce qu’elle perdrait ou ne dessinerait pas : 3, et le dossier se relit entier', () => {
    const texte = { id: 't', type: 'texte', position: { x: 0, y: 0 }, texte: 'Cuisine', taille: 2, angle: 0, longueur: 4 } as const;
    const vide = planVide();
    const cas: Record<string, DocumentUnipos> = {
      ...Object.fromEntries([...TYPES_FORMAT_3].map((type) => [type, avecLibre(creerNoeud(type))])),
      compteur: dossier(creerNoeud('compteur', { inscription: 'Compteur vert' })),
      relais: dossier(depart(creerNoeud('relais', { type: 'contacteur', calibre: 25 }))),
      metre: { ...dossier(), metre: { quantites: { x: 3 } } },
      multifilaire: { ...dossier(), multifilaire: { borniers: true } },
      multiLibre: { ...dossier(), multiLibre: { feuilles: [{ id: 'f', titre: 'F1', elements: [], fils: [], notes: [] }] } },
      piece: { ...dossier(), plan: { ...vide, pages: [{ ...vide.pages[0]!, elements: [texte] }] } },
    };
    for (const [nom, d] of Object.entries(cas)) {
      expect([nom, format(d)]).toEqual([nom, 3]);
      const lu = lireTexte(versTexte(d));
      expect([nom, lu.perte]).toEqual([nom, false]);
      expect(lu.document).toEqual(d);
    }
  });

  it('format 4 : refusé avec « mettez le logiciel à jour »', () => {
    expect(() => lireTexte(JSON.stringify({ ...dossier(), versionFormat: 4 }))).toThrow(/mettez le logiciel à jour/);
  });

  it('type d’élément ou champ du dossier ajouté : à décider dans src/modele/version-format.ts', () => {
    const indecis = ELEMENTS.map((e) => e.id).filter((id) => TYPES_1_0_37.has(id) === TYPES_FORMAT_3.has(id));
    expect(indecis).toEqual([]);
    // Liste figée : la 1.0.37 est publiée, elle n'apprendra plus de type.
    expect(TYPES_1_0_37.size).toBe(56);
    const types = readFileSync(new URL('../src/modele/types.ts', import.meta.url), 'utf8');
    const corps = types.slice(types.indexOf('export interface DocumentUnipos {')).split('\n}')[0]!;
    const champs = [...corps.matchAll(/^ {2}(\w+)\??:/gm)].map((m) => m[1]);
    expect(champs.length).toBeGreaterThan(5);
    expect(champs.sort()).toEqual(Object.keys(CHAMPS_DOSSIER).sort());
    expect(formatAEcrire(dossier())).toBe(2);
  });
});

describe('import Eendraadschema', () => {
  const eds = (props: Record<string, unknown>) =>
    convertirEds(
      {
        data: [
          { id: 1, parent: 0, props: { type: 'Aansluiting', bescherming: 'geen' } },
          { id: 2, parent: 1, props: { type: 'Bord' } },
          { id: 3, parent: 2, props: { type: 'Kring', aantal_polen: '2', amperage: '20', type_kabel: 'XVB Cca 3G2,5', ...props } },
          { id: 4, parent: 3, props: { type: 'Contactdoos', aantal: '2', adres: 'Keuken' } },
        ],
      },
      4,
    );
  it('disjoncteur différentiel : pouvoir de coupure gardé', () => {
    const pdc = { kortsluitvermogen: '6', differentieel_delta_amperage: '30' };
    const simple = liste(eds({ ...pdc, bescherming: 'automatisch' }).document.schema, 'disjoncteur')[0]!;
    const vigi = liste(eds({ ...pdc, bescherming: 'differentieelautomaat' }).document.schema, 'differentiel')[0]!;
    expect(simple.proprietes.pouvoirCoupure).toBeTruthy();
    expect(vigi.proprietes.pouvoirCoupure).toBe(simple.proprietes.pouvoirCoupure);
  });
  it('nom de circuit tapé à la main (« 12 ») : dans le nom du circuit, et signalé', () => {
    const r = eds({ bescherming: 'automatisch', autoKringNaam: 'manueel', naam: '12', tekst: 'Prises' });
    expect(liste(r.document.schema, 'disjoncteur')[0]!.proprietes.nomCircuit).toBe('12 – Prises');
    expect(r.avertissements.join()).toMatch(/nom de circuit/);
  });
  it('texte tapé sous un point (« Keuken ») : repris à côté de lui, et signalé', () => {
    const r = eds({ bescherming: 'automatisch' });
    expect(liste(r.document.schema, 'prise')[0]!.proprietes.texte).toBe('Keuken');
    expect(r.avertissements.join()).toMatch(/à côté d’un symbole/);
  });
  it('texte sous une lampe : texte libre après elle, la suite de la ligne derrière ; sous un câble : remarques', () => {
    const r = convertirEds(
      {
        data: [
          { id: 1, parent: 0, props: { type: 'Aansluiting', bescherming: 'geen', adres: 'Kelder' } },
          { id: 2, parent: 1, props: { type: 'Bord', adres: 'Garage' } },
          { id: 3, parent: 2, props: { type: 'Kring', bescherming: 'automatisch', type_kabel: 'XVB 3G1,5', adres: 'Boven' } },
          { id: 4, parent: 3, props: { type: 'Lichtpunt', adres: 'Hal' } },
          { id: 5, parent: 4, props: { type: 'Lichtpunt' } },
        ],
      },
      4,
    );
    const lampe = liste(r.document.schema, 'point-lumineux')[0]!;
    expect([lampe.enfants[0]!.type, lampe.enfants[0]!.proprietes.texte]).toEqual(['texte-libre', 'Hal']);
    expect(lampe.enfants[0]!.enfants[0]!.type).toBe('point-lumineux');
    expect(r.document.infos.remarques).toContain('Garage');
    expect(liste(r.document.schema, 'disjoncteur')[0]!.proprietes.nomCircuit).toBe('Boven');
    expect(r.document.infos.remarques).toContain('Kelder');
  });
  it('ancien fichier (liste « keys ») : le texte est lu aussi', () => {
    const cles = (type: string, valeurs: Record<number, unknown>) =>
      Array.from({ length: 26 }, (_, i) => ['', '', i === 0 ? type : (valeurs[i] ?? '')]);
    const r = convertirEds({ data: [{ id: 1, parent: 0, keys: cles('Contactdoos', { 4: '1', 15: 'Keuken' }) }] }, 1);
    expect(liste(r.document.schema, 'prise')[0]!.proprietes.texte).toBe('Keuken');
  });
});
