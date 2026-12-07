// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Tests du modèle : arbre du schéma, numérotation, valeurs, fichiers.

import { describe, expect, it } from 'vitest';
import {
  copier,
  deplacer,
  deplacerBranche,
  insererEnfant,
  insererEntre,
  modifierProprietes,
  parcourir,
  reprendre,
  supprimer,
  trouver,
} from '../src/modele/arbre';
import { creerNoeud, nouveauDocument } from '../src/modele/document';
import { ELEMENTS, proprietesCompletes } from '../src/modele/elements';
import { ErreurFichier, lireTexte, versTexte } from '../src/modele/fichier';
import { formatNombre, lettre, lirePouvoirCoupure, lireValeur } from '../src/modele/format';
import { numeroter, prefixeCircuits } from '../src/modele/numerotation';
import type { Noeud } from '../src/modele/types';
import { trouverSymbole, optionsCompletes } from '../src/symboles/catalogue';
import { analyserSchema } from '../src/schema/structure';

const n = (type: string, proprietes: Record<string, unknown> = {}, enfants: Noeud[] = []) => creerNoeud(type, proprietes, enfants);
const types = (racine: Noeud) => {
  const res: string[] = [];
  parcourir(racine, (x) => res.push(x.type));
  return res;
};

describe('valeurs', () => {
  it('écrit les nombres avec une virgule', () => {
    expect(formatNombre(2.5)).toBe('2,5');
    expect(formatNombre(16)).toBe('16');
  });

  it('lit les valeurs tapées sans jamais les refuser', () => {
    expect(lireValeur('4,5', true)).toBe(4.5);
    expect(lireValeur('16 A', true)).toBe(16);
    expect(lireValeur('200', true)).toBe(200);
    expect(lireValeur('environ 20', true)).toBe('environ 20');
    expect(lireValeur(' gG ', false)).toBe('gG');
  });

  it('lit le pouvoir de coupure en kA, même tapé en ampères', () => {
    expect(lirePouvoirCoupure('4500')).toBe(4.5);
    expect(lirePouvoirCoupure('4,5kA')).toBe(4.5);
    expect(lirePouvoirCoupure('10')).toBe(10);
  });

  it('suit les lettres des circuits comme un tableur', () => {
    expect([0, 1, 25, 26, 27, 51, 52].map(lettre)).toEqual(['A', 'B', 'Z', 'AA', 'AB', 'AZ', 'BA']);
  });
});

describe('nouveau dossier', () => {
  it('contient le raccordement, le compteur, le câble vers le coffret, le différentiel principal, le tableau et la terre', () => {
    expect(types(nouveauDocument().schema)).toEqual([
      'origine',
      'cable',
      'compteur',
      'cable',
      'tableau',
      'barrette-terre',
      'terre',
      'differentiel',
    ]);
  });

  it('a un différentiel principal de 300 mA type A et 40 A', () => {
    let diff: Noeud | undefined;
    parcourir(nouveauDocument().schema, (x) => x.type === 'differentiel' && (diff = x));
    expect(diff?.proprietes).toMatchObject({ sensibilite: 300, typeDiff: 'A', calibre: 40 });
  });
});

describe('opérations sur l’arbre', () => {
  const base = () => n('origine', {}, [n('disjoncteur', {}, [n('cable', {}, [n('prise'), n('prise', { nombre: 2 })])])]);

  it('ajoute un enfant à la place voulue sans modifier l’ancien arbre', () => {
    const avant = base();
    const cable = avant.enfants[0]!.enfants[0]!;
    const apres = insererEnfant(avant, cable.id, n('point-lumineux'), 1);
    expect(trouver(apres, cable.id)!.noeud.enfants.map((e) => e.type)).toEqual(['prise', 'point-lumineux', 'prise']);
    expect(cable.enfants).toHaveLength(2);
  });

  it('insère entre deux éléments : l’aval se raccroche au bout du nouvel élément', () => {
    const avant = base();
    const disj = avant.enfants[0]!;
    const apres = insererEntre(avant, disj.id, disj.enfants[0]!.id, n('differentiel', {}, [n('fusible')]));
    expect(types(apres)).toEqual(['origine', 'disjoncteur', 'differentiel', 'fusible', 'cable', 'prise', 'prise']);
  });

  it('supprime un élément seul : ses enfants prennent sa place', () => {
    const avant = base();
    const cable = avant.enfants[0]!.enfants[0]!;
    const apres = supprimer(avant, cable.id, false);
    expect(apres.enfants[0]!.enfants.map((e) => e.type)).toEqual(['prise', 'prise']);
  });

  it('supprime toute une branche', () => {
    const avant = base();
    expect(types(supprimer(avant, avant.enfants[0]!.enfants[0]!.id, true))).toEqual(['origine', 'disjoncteur']);
  });

  it('change l’ordre parmi les frères, sans sortir des limites', () => {
    const avant = base();
    const [p1, p2] = avant.enfants[0]!.enfants[0]!.enfants;
    const apres = deplacer(avant, p1!.id, 1);
    expect(trouver(apres, p1!.id)!.index).toBe(1);
    expect(deplacer(avant, p2!.id, 1)).toBe(avant);
  });

  it('insère après un élément en reprenant tous ses enfants', () => {
    const avant = n('origine', {}, [n('disjoncteur', {}, [n('prise'), n('prise')])]);
    const apres = reprendre(avant, avant.enfants[0]!.id, n('cable'));
    expect(types(apres)).toEqual(['origine', 'disjoncteur', 'cable', 'prise', 'prise']);
  });

  it('modifie une propriété et copie une branche avec de nouveaux identifiants', () => {
    const avant = base();
    const disj = avant.enfants[0]!;
    expect(trouver(modifierProprietes(avant, disj.id, { calibre: 125 }), disj.id)!.noeud.proprietes.calibre).toBe(125);
    const copie = copier(disj);
    const ids = new Set<string>();
    parcourir(disj, (x) => ids.add(x.id));
    parcourir(copie, (x) => expect(ids.has(x.id)).toBe(false));
  });

  describe('déplacer une branche (Déplacer, Ctrl+X)', () => {
    // Tableau 300 mA : circuit A, circuit B, puis un différentiel 30 mA sans circuit.
    const a = n('disjoncteur', { nomCircuit: 'A' }, [n('cable', {}, [n('prise')])]);
    const b = n('disjoncteur', { nomCircuit: 'B' });
    const d30 = n('differentiel', { sensibilite: 30 });
    const tableau = n('tableau', {}, [a, b, d30]);
    const racine = n('origine', {}, [tableau]);

    it('met un circuit, avec tout ce qui le suit, sous un autre élément', () => {
      const apres = deplacerBranche(racine, a.id, { type: 'enfant', parent: d30.id, index: 0 });
      const pos = trouver(apres, a.id)!;
      expect(pos.parent!.id).toBe(d30.id);
      expect(pos.noeud).toBe(a); // mêmes identifiants : la sélection et les lettres suivent
      expect(trouver(apres, tableau.id)!.noeud.enfants.map((x) => x.id)).toEqual([b.id, d30.id]);
    });

    it('tient compte du recul des places chez le même parent', () => {
      const apres = deplacerBranche(racine, a.id, { type: 'enfant', parent: tableau.id, index: 2 });
      expect(trouver(apres, tableau.id)!.noeud.enfants.map((x) => x.id)).toEqual([b.id, a.id, d30.id]);
    });

    it('refuse de mettre une branche dans elle-même', () => {
      const cable = a.enfants[0]!;
      expect(deplacerBranche(racine, a.id, { type: 'enfant', parent: cable.id, index: 0 })).toBe(racine);
      expect(deplacerBranche(racine, cable.id, { type: 'entre', parent: a.id, enfant: cable.id })).toBe(racine);
    });
  });
});

describe('lecture du schéma', () => {
  it('reconnaît l’alimentation, le tableau, les colonnes et les lignes', () => {
    const doc = nouveauDocument();
    let tableau!: Noeud;
    parcourir(doc.schema, (x) => x.type === 'tableau' && (tableau = x));
    const racine = insererEnfant(doc.schema, tableau.id, n('disjoncteur', {}, [n('cable', {}, [n('prise'), n('prise')])]));
    const [a] = analyserSchema(racine);
    expect(a!.chaine.map((x) => x.type)).toEqual(['cable', 'compteur', 'cable']);
    expect(a!.bus!.terre.map((x) => x.type)).toEqual(['barrette-terre']);
    const col = a!.bus!.colonnes.at(-1); // à côté du 300 mA
    expect(col!.pile.map((x) => x.type)).toEqual(['disjoncteur', 'cable']);
    expect(col!.lignes).toHaveLength(2);
  });

  it('dessine comme un jeu de barres un différentiel qui alimente plusieurs disjoncteurs', () => {
    const racine = n('origine', {}, [n('tableau', {}, [n('differentiel', {}, [n('disjoncteur'), n('disjoncteur')])])]);
    const col = analyserSchema(racine)[0]!.bus!.colonnes[0]!;
    expect(col.sousBus?.colonnes).toHaveLength(2);
  });
});

describe('numérotation (RGIE Livre 1, 3.1.2.1.a)', () => {
  const circuit = (proprietes: Record<string, unknown> = {}, lignes = 2) =>
    n('disjoncteur', proprietes, [
      n(
        'cable',
        {},
        Array.from({ length: lignes }, () => n('prise')),
      ),
    ]);
  const lettres = (racine: Noeud) => {
    const res: string[] = [];
    const reperes = numeroter(racine);
    parcourir(racine, (x) => reperes.get(x.id)?.porteLettre && res.push(reperes.get(x.id)!.circuit!));
    return res;
  };

  it('donne les lettres dans l’ordre du schéma et numérote les lignes', () => {
    const racine = n('origine', {}, [n('tableau', {}, [circuit(), circuit({}, 3), circuit()])]);
    expect(lettres(racine)).toEqual(['A', 'B', 'C']);
    const reperes = numeroter(racine);
    const lignesB = racine.enfants[0]!.enfants[1]!.enfants[0]!.enfants;
    expect(lignesB.map((l) => reperes.get(l.id))).toEqual([
      { circuit: 'B', numero: 1 },
      { circuit: 'B', numero: 2 },
      { circuit: 'B', numero: 3 },
    ]);
  });

  it('retire une lettre imposée de la série automatique', () => {
    const racine = n('origine', {}, [n('tableau', {}, [circuit(), circuit({ lettreFixe: 'B' }), circuit()])]);
    expect(lettres(racine)).toEqual(['A', 'B', 'C']);
    const racine2 = n('origine', {}, [n('tableau', {}, [circuit(), circuit(), circuit({ lettreFixe: 'B' })])]);
    expect(lettres(racine2)).toEqual(['A', 'C', 'B']);
  });

  it('ne consomme pas de lettre avec une lettre fixe « espace »', () => {
    const racine = n('origine', {}, [n('tableau', {}, [circuit({ lettreFixe: ' ' }), circuit()])]);
    expect(lettres(racine)).toEqual(['A']);
  });

  it('préfixe les lettres d’un sous-tableau qui a une marque, et recommence à A', () => {
    const sous = n('differentiel', {}, [n('tableau', { marque: '1/' }, [circuit(), circuit()])]);
    const racine = n('origine', {}, [n('tableau', {}, [circuit(), sous, circuit()])]);
    expect(lettres(racine)).toEqual(['A', 'TD1/A', 'TD1/B', 'B']);
  });

  it('continue la série sous un différentiel sans tableau (figure 3.1 du RGIE)', () => {
    const racine = n('origine', {}, [n('tableau', {}, [circuit(), n('differentiel', {}, [circuit(), circuit()]), circuit()])]);
    expect(lettres(racine)).toEqual(['A', 'B', 'C', 'D']);
  });
});

describe('éléments', () => {
  it.each(ELEMENTS.map((e) => [e.id, e] as const))('%s : symbole connu, dessin et texte calculables', (_id, type) => {
    const symbole = trouverSymbole(type.symbole);
    expect(symbole).toBeDefined();
    const p = proprietesCompletes(type, {});
    for (const c of type.champs) expect(Object.keys(p), c.cle).toContain(c.cle);
    const dessin = symbole!.dessiner(optionsCompletes(symbole!, type.optionsSymbole(p)));
    expect(dessin.primitives.length).toBeGreaterThan(0);
    // Avec toutes les valeurs vides, le texte se calcule encore (rien d'affiché pour le vide).
    const vides = Object.fromEntries(Object.keys(p).map((k) => [k, '']));
    expect(() => type.etiquette?.(vides)).not.toThrow();
  });
});

describe('fichier', () => {
  it('relit exactement ce qu’il a écrit', () => {
    const doc = nouveauDocument();
    doc.infos.client.nom = 'Client essai';
    const lu = lireTexte(versTexte(doc));
    expect(lu.document).toEqual(doc);
    expect(lu.avertissements).toEqual([]);
  });

  it('complète un fichier ancien auquel il manque des renseignements', () => {
    const doc = nouveauDocument();
    const brut = JSON.parse(versTexte(doc));
    delete brut.infos.reseau;
    delete brut.infos.client.adresse.boite;
    const lu = lireTexte(JSON.stringify(brut));
    expect(lu.document.infos.reseau.schemaTerre).toBe('TT');
    expect(lu.document.infos.client.adresse.boite).toBe('');
  });

  it('remplace un élément inconnu au lieu de refuser le fichier', () => {
    const doc = nouveauDocument();
    const brut = JSON.parse(versTexte(doc));
    brut.schema.enfants[0].type = 'machine-du-futur';
    const lu = lireTexte(JSON.stringify(brut));
    expect(lu.document.schema.enfants[0]!.type).toBe('petit-appareil');
    expect(lu.avertissements).toHaveLength(1);
  });

  it('refuse clairement ce qui n’est pas un dossier, ou un dossier d’une version plus récente', () => {
    expect(() => lireTexte('pas du json')).toThrow(ErreurFichier);
    expect(() => lireTexte('{"format":"autre"}')).toThrow(ErreurFichier);
    expect(() => lireTexte(JSON.stringify({ ...nouveauDocument(), versionFormat: 3 }))).toThrow(/plus récente/);
  });
});

describe('retours du 4/10/2026', () => {
  it('lit un dossier enregistré avec une marque BOM au début', () => {
    expect(lireTexte('﻿' + versTexte(nouveauDocument())).document.format).toBe('unipos-plan');
  });

  it('permet de donner une courbe et un pouvoir de coupure à un différentiel', () => {
    const type = ELEMENTS.find((e) => e.id === 'differentiel')!;
    expect(type.champs.map((c) => c.cle)).toEqual(expect.arrayContaining(['courbe', 'pouvoirCoupure']));
    const p = proprietesCompletes(type, { courbe: 'C', calibre: 40, poles: 2, pouvoirCoupure: 6 });
    const texte = type.etiquette!(p).map((l) => l.map((m) => m.texte).join(''));
    expect(texte).toContain('2P - C40A');
    expect(texte).toContain('6 kA');
  });
});

describe('câble avec conducteur de protection séparé', () => {
  it('écrit « VOB 2x4 + PE 4 » (2 conducteurs sans G, PE à part)', () => {
    const t = ELEMENTS.find((e) => e.id === 'cable')!;
    const p = proprietesCompletes(t, { typeCable: 'VOB', nbConducteurs: 2, terre: false, section: 4, peSepare: 4 });
    const texte = t.etiquette!(p).map((ligne) => ligne.map((m) => m.texte).join(''));
    expect(texte).toEqual(['VOB 2x4 + PE 4']);
    expect(proprietesCompletes(t, {}).peSepare).toBe('');
  });
});

describe('télérupteurs placés dans le tableau derrière un disjoncteur', () => {
  it('le disjoncteur garde sa lettre et les lampes sont numérotées à la suite (1, 2, 3, 4)', () => {
    const doc = nouveauDocument();
    const tableau = doc.schema.enfants[0]!.enfants[0]!.enfants[0]!.enfants[0]!.enfants[1]!;
    const lampes = [1, 2, 3, 4].map(() => creerNoeud('point-lumineux'));
    const tele = lampes.map((l, i) => creerNoeud('relais', { type: 'telerupteur', repere: `K${i + 1}` }, [creerNoeud('cable', {}, [l])]));
    const disj = creerNoeud('disjoncteur', { calibre: 16 }, tele);
    tableau.enfants.push(disj);
    const r = numeroter(doc.schema);
    expect(r.get(disj.id)).toMatchObject({ circuit: 'A', porteLettre: true });
    expect(lampes.map((l) => r.get(l.id))).toEqual([1, 2, 3, 4].map((numero) => ({ circuit: 'A', numero })));
  });
});

describe('préfixe des circuits d’un tableau divisionnaire', () => {
  it('« 2/ » devient « TD2/ », sans doubler un « TD » déjà écrit', () => {
    expect(prefixeCircuits('2/')).toBe('TD2/');
    expect(prefixeCircuits('TD3/')).toBe('TD3/');
    expect(prefixeCircuits('')).toBe('');
  });
});

describe('nouveau dossier avec l’installateur de la configuration (essai de la nuit du 2/11/2026)', () => {
  it('reste identique après enregistrer puis rouvrir', () => {
    const installateur = {
      nom: 'Électricité Exemple',
      adresse: { rue: '', numero: '', boite: '', codePostal: '', commune: '', pays: 'Belgique' },
      telephone: '',
      gsm: '',
      email: '',
      qualite: '',
      tva: '',
    };
    const t = versTexte(nouveauDocument({ installateur }));
    expect(versTexte(lireTexte(t).document)).toBe(t);
  });
});
