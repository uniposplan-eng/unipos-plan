import { describe, expect, it } from 'vitest';
import { creerNoeud, nouveauDocument } from '../src/modele/document';
import { numeroter } from '../src/modele/numerotation';
import { lireTexte, versTexte } from '../src/modele/fichier';
import { casesEtiquettes } from '../src/impression/pages';
import {
  bandesDepuisSchema,
  bandesParFeuille,
  bandeVide,
  ETIQUETTES_PAR_DEFAUT,
  largeurCase,
  modifierCase,
  pagesEtiquettes,
  reglagesSurs,
} from '../src/impression/etiquettes';

/** Appareils d'une case chacun, en demi-cases : « A = B = … ». */
const une = (...textes: string[]) => textes.flatMap((t) => [t, '=']);
const LETTRES = 'ABCDEFGHIJKLMNOPQRSTUV'.split('');

describe('étiquettes du coffret', () => {
  it('range les lettres des circuits par bandes de 9 cases, cases vides au bout', () => {
    const bandes = bandesDepuisSchema([une(...LETTRES)], 9);
    expect(bandes).toHaveLength(3);
    expect(bandes[0]).toEqual(une(...'ABCDEFGHI'));
    expect(bandes[2]).toEqual(une('S', 'T', 'U', 'V', '', '', '', '', ''));
  });

  it('bande de 32 × 3,5 cm à 33° : une par feuille, tient sur un A4 couché, comme le PDF validé (bouts à plus de 3 mm des bords)', () => {
    const r = ETIQUETTES_PAR_DEFAUT;
    const nombre = bandesParFeuille(r);
    expect(nombre).toBe(1);
    const a = (r.angle * Math.PI) / 180;
    const epaisseur = nombre * r.hauteur + (nombre - 1) * 3;
    const l = r.longueur * Math.cos(a) + epaisseur * Math.sin(a);
    const h = r.longueur * Math.sin(a) + epaisseur * Math.cos(a);
    expect((297 - l) / 2).toBeGreaterThanOrEqual(3);
    expect((210 - h) / 2).toBeGreaterThanOrEqual(3);
  });

  it('PDF : feuilles A4 couchées, sans titre, une lettre par case, 8 traits entre 9 cases', () => {
    const pages = pagesEtiquettes(bandesDepuisSchema([une(...LETTRES)], 9), ETIQUETTES_PAR_DEFAUT);
    expect(pages).toHaveLength(3);
    expect(pages.every((p) => p.largeur === 297 && p.hauteur === 210 && p.genre === 'etiquettes')).toBe(true);
    expect(pages[0]!.svg).toContain('rotate(-33)');
    expect((pages[0]!.svg.match(/<text/g) ?? []).length).toBe(9);
    expect((pages[0]!.svg.match(/<line/g) ?? []).length).toBe(8);
    expect((pages[2]!.svg.match(/<text/g) ?? []).length).toBe(4);
  });
});

describe('cases des étiquettes tirées du schéma', () => {
  it('le numéro de chaque différentiel, puis les lettres des circuits qu’il protège', () => {
    const doc = nouveauDocument();
    const d300 = doc.schema.enfants[0]!.enfants[0]!.enfants[0]!.enfants[0]!.enfants[1]!;
    d300.proprietes.repere = 'D1';
    d300.enfants.push(creerNoeud('disjoncteur', { calibre: 16 }, [creerNoeud('cable', {}, [creerNoeud('prise')])]));
    d300.enfants.push(
      creerNoeud('differentiel', { sensibilite: 30, calibre: 40, repere: 'D2' }, [
        creerNoeud('disjoncteur', { calibre: 16 }, [creerNoeud('cable', {}, [creerNoeud('point-lumineux')])]),
      ]),
    );
    expect(casesEtiquettes(doc.schema, numeroter(doc.schema))).toEqual([une('D1', 'A', 'D2', 'B')]);
  });

  it('un tri prend une case et demie, un tétra deux cases, texte centré', () => {
    const doc = nouveauDocument();
    const d300 = doc.schema.enfants[0]!.enfants[0]!.enfants[0]!.enfants[0]!.enfants[1]!;
    d300.proprietes.repere = 'D1';
    d300.proprietes.poles = 4;
    d300.enfants.push(creerNoeud('disjoncteur', { calibre: 16, poles: 3 }, [creerNoeud('cable', {}, [creerNoeud('prise')])]));
    d300.enfants.push(creerNoeud('disjoncteur', { calibre: 16 }, [creerNoeud('cable', {}, [creerNoeud('point-lumineux')])]));
    const cases = casesEtiquettes(doc.schema, numeroter(doc.schema));
    expect(cases).toEqual([['D1', '=', '=', '=', 'A', '=', '=', 'B', '=']]);
    // Jamais coupé entre deux bandes : le tri « A » passe en entier sur la bande suivante.
    expect(bandesDepuisSchema(cases, 3)).toEqual([
      ['D1', '=', '=', '=', '', '='],
      ['A', '=', '=', 'B', '=', ''],
    ]);
    const svg = pagesEtiquettes(bandesDepuisSchema(cases, 9), ETIQUETTES_PAR_DEFAUT)[0]!.svg;
    // 320 mm / 18 demi-cases : « D1 » au milieu des 2 premières cases (35,56 mm), « A » au milieu
    // des demi-cases 5 à 7 (sa case et demie : 5,5 × 17,78 = 97,78 mm).
    expect(svg).toContain('x="35.56"');
    expect(svg).toContain('x="97.78"');
    expect((svg.match(/<text/g) ?? []).length).toBe(3);
    // Un trait au début de chaque appareil et de chaque case vide : B, puis 5 cases vides, après D1 et A.
    expect((svg.match(/<line/g) ?? []).length).toBe(7);
  });

  it('un coffret à part commence sa propre bande, ses lettres sans « 2/ » (A, B… à nouveau)', () => {
    const doc = nouveauDocument();
    const d300 = doc.schema.enfants[0]!.enfants[0]!.enfants[0]!.enfants[0]!.enfants[1]!;
    const garage = creerNoeud('tableau', { marque: '2/', coffretSepare: true, nomCoffret: 'garage' }, [
      creerNoeud('differentiel', { sensibilite: 300, calibre: 40 }, [
        creerNoeud('disjoncteur', { calibre: 16 }, [creerNoeud('cable', {}, [creerNoeud('prise')])]),
        creerNoeud('disjoncteur', { calibre: 16 }, [creerNoeud('cable', {}, [creerNoeud('prise')])]),
      ]),
    ]);
    d300.enfants.push(creerNoeud('disjoncteur', { calibre: 40 }, [creerNoeud('cable', {}, [garage])]));
    d300.enfants.push(creerNoeud('disjoncteur', { calibre: 16 }, [creerNoeud('cable', {}, [creerNoeud('prise')])]));
    const r = numeroter(doc.schema);
    expect([...r.values()].some((x) => x.circuit === 'TD2/A')).toBe(true);
    expect(casesEtiquettes(doc.schema, r)).toEqual([une('D1', 'A', 'B'), une('D2', 'A', 'B')]);
  });
});

describe('bandes changées case par case (30/10/2026)', () => {
  const depart = () => bandesDepuisSchema([une('D1', 'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'), une('D2', 'A')], 9);

  it('chaque coffret commence sa bande, cases vides au bout', () => {
    const b = depart();
    expect(b).toHaveLength(2);
    expect(b[1]).toEqual(une('D2', 'A', '', '', '', '', '', '', ''));
  });

  it('tétra (2 cases) : il pousse les suivantes, ce qui ne tient plus passe sur une nouvelle bande juste en dessous', () => {
    let b = modifierCase(depart(), 0, 0, { genre: 'largeur', largeur: 4 }, 9);
    expect(b[0]).toEqual(['D1', '=', '=', '=', ...une('A', 'B', 'C', 'D', 'E', 'F', 'G')]);
    expect(b[1]).toEqual(une('H', '', '', '', '', '', '', '', ''));
    // Le coffret suivant reste sur sa propre bande.
    expect(b[2]![0]).toBe('D2');
    expect(largeurCase(b[0]!, 0)).toBe(4);
    // Retour à une case : les cases se recollent, une case vide au bout.
    b = modifierCase(b, 0, 3, { genre: 'largeur', largeur: 2 }, 9);
    expect(b[0]).toEqual(une('D1', 'A', 'B', 'C', 'D', 'E', 'F', 'G', ''));
  });

  it('tri (1 case et demie) : la case vide du bout est prise, il reste une demi-case vide', () => {
    const b = modifierCase(depart(), 1, 2, { genre: 'largeur', largeur: 3 }, 9);
    expect(b[1]).toEqual(['D2', '=', 'A', '=', '=', ...une('', '', '', '', '', ''), '']);
    expect(b[1]).toHaveLength(18);
    expect(b).toHaveLength(2);
  });

  it('une case vide avant prend d’abord une case vide du bout', () => {
    const b = modifierCase(depart(), 1, 2, { genre: 'inserer' }, 9);
    expect(b[1]).toEqual(une('D2', '', 'A', '', '', '', '', '', ''));
    expect(b).toHaveLength(2);
  });

  it('écrire, vider, retirer une case, ajouter et retirer une bande', () => {
    let b = modifierCase(depart(), 1, 4, { genre: 'texte', texte: ' Cuisine ' }, 9);
    expect(b[1]!.slice(0, 6)).toEqual(une('D2', 'A', 'Cuisine'));
    // Une demi-case « = » vise l'appareil entier.
    b = modifierCase(b, 1, 3, { genre: 'retirer' }, 9);
    expect(b[1]!.slice(0, 6)).toEqual(une('D2', 'Cuisine', ''));
    b = modifierCase(b, 1, 0, { genre: 'texte', texte: '' }, 9);
    expect(b[1]![0]).toBe('');
    b = modifierCase(b, 0, 0, { genre: 'bande-dessous' }, 9);
    expect(b[1]).toEqual(bandeVide(9));
    b = modifierCase(b, 1, 0, { genre: 'retirer-bande' }, 9);
    expect(b).toHaveLength(2);
  });
});

describe('étiquettes gardées dans le dossier', () => {
  it('les bandes changées à la main sont relues à l’ouverture ; un dossier sans elles suit le schéma', () => {
    const doc = { ...nouveauDocument(), bandesEtiquettes: [['D1', '=', '=', 'A', '=']] };
    expect(lireTexte(versTexte(doc)).document.bandesEtiquettes).toEqual([['D1', '=', '=', 'A', '=']]);
    expect(lireTexte(versTexte(nouveauDocument())).document.bandesEtiquettes).toBeUndefined();
  });

  it('les bandes du 30/10 au matin (cases entières) sont reprises en demi-cases', () => {
    const ancien = JSON.parse(versTexte(nouveauDocument()));
    ancien.etiquettes = [['D1', '=', 'A', '']];
    expect(lireTexte(JSON.stringify(ancien)).document.bandesEtiquettes).toEqual([['D1', '=', '=', '=', 'A', '=', '', '=']]);
  });
});

describe('réglages des étiquettes hors bornes (essai de la nuit du 2/11/2026)', () => {
  it('un nombre énorme de cases ou une valeur fausse gardée en mémoire est ramené dans ses bornes', () => {
    const r = reglagesSurs({ cases: 99999999999, longueur: -5, hauteur: 'abc', angle: 1e9 });
    expect(r).toEqual({ cases: 60, longueur: 50, hauteur: 35, angle: 90 });
    expect(() => pagesEtiquettes(bandesDepuisSchema([['A', '=']], r.cases), r)).not.toThrow();
  });
});

describe('étiquettes d’un fichier abîmé (essai de la nuit du 2/11/2026)', () => {
  it('une bande de 300 000 cases n’est pas reprise : les étiquettes repartent du schéma', () => {
    const doc = { ...nouveauDocument(), bandesEtiquettes: [Array<string>(300000).fill('A')] };
    expect(lireTexte(versTexte(doc)).document.bandesEtiquettes).toBeUndefined();
  });
});
