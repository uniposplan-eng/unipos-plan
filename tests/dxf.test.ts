// Lecture des plans DXF (src/plan/dxf.ts) sur des fichiers fabriqués ici, avec des mesures connues.
import { describe, expect, it } from 'vitest';
import { decoderDxf, devinerUnite, ErreurDxf, lireDxf, texteLisible } from '../src/plan/dxf';

/** Fichier DXF à partir de paires (code, valeur). */
const dxf = (...lignes: (string | number)[]) => lignes.join('\n') + '\n';
const section = (nom: string, ...corps: (string | number)[]) => [0, 'SECTION', 2, nom, ...corps, 0, 'ENDSEC'];
const ligne = (x1: number, y1: number, x2: number, y2: number, calque = '0') => [0, 'LINE', 8, calque, 10, x1, 20, y1, 11, x2, 21, y2];
const entete = (insunits?: number, extra: (string | number)[] = []) =>
  section('HEADER', 9, '$ACADVER', 1, 'AC1015', ...(insunits === undefined ? [] : [9, '$INSUNITS', 70, insunits]), ...extra);
/** Pièce de 4 m sur 3 m dessinée dans l'unité donnée (f = unités par mètre). */
const piece = (f: number) => [
  ...ligne(0, 0, 4 * f, 0),
  ...ligne(4 * f, 0, 4 * f, 3 * f),
  ...ligne(4 * f, 3 * f, 0, 3 * f),
  ...ligne(0, 3 * f, 0, 0),
];
const fichier = (...parties: (string | number)[][]) => dxf(...parties.flat(), 0, 'EOF');
const lire = (texte: string) => lireDxf(texte);

describe('plans DXF', () => {
  it('pièce de 4 m sur 3 m : bonne taille en mm, cm et m (unité du fichier)', () => {
    for (const [unite, f, mm] of [
      [4, 1000, 1],
      [5, 100, 10],
      [6, 1, 1000],
    ] as const) {
      const d = lire(fichier(entete(unite), section('ENTITIES', ...piece(f))));
      expect(d.uniteFichier).toBe(mm);
      expect(d.cadre.l * d.unite).toBeCloseTo(4000);
      expect(d.cadre.h * d.unite).toBeCloseTo(3000);
    }
  });

  it('sans unité dans le fichier : unité devinée d’après la taille d’un bâtiment', () => {
    expect(lire(fichier(entete(), section('ENTITIES', ...piece(1000)))).unite).toBe(1);
    expect(lire(fichier(entete(0), section('ENTITIES', ...piece(100)))).unite).toBe(10);
    expect(lire(fichier(entete(0), section('ENTITIES', ...piece(1)))).unite).toBe(1000);
    expect(devinerUnite({ l: 12000, h: 9000 })).toBe(1);
    expect(devinerUnite({ l: 1250, h: 980 })).toBe(10);
    expect(devinerUnite({ l: 12.5, h: 9.8 })).toBe(1000);
  });

  it('élément perdu très loin du dessin : le cadre reste celui de la maison', () => {
    const murs = Array.from({ length: 40 }, (_, i) => ligne(i * 100, 0, i * 100, 3000)).flat();
    const d = lire(fichier(entete(4), section('ENTITIES', ...piece(1000), ...murs, ...ligne(9e6, 9e6, 9e6 + 10, 9e6))));
    expect(d.traits).toHaveLength(45); // dessiné quand même, seulement hors du cadre
    expect(d.cadre.l).toBeCloseTo(4000);
  });

  it('calques éteints ou gelés, Defpoints, espace papier et invisibles : pas dessinés', () => {
    const tables = section(
      'TABLES',
      0,
      'TABLE',
      2,
      'LAYER',
      0,
      'LAYER',
      2,
      'ETEINT',
      62,
      -7,
      70,
      0,
      0,
      'LAYER',
      2,
      'GELE',
      62,
      1,
      70,
      1,
      0,
      'ENDTAB',
    );
    const d = lire(
      fichier(
        entete(4),
        tables,
        section(
          'ENTITIES',
          ...piece(1000),
          ...ligne(0, 0, 50000, 0, 'ETEINT'),
          ...ligne(0, 0, 50000, 0, 'GELE'),
          ...ligne(0, 0, 50000, 0, 'Defpoints'),
          ...[0, 'LINE', 8, '0', 67, 1, 10, 0, 20, 0, 11, 50000, 21, 0],
          ...[0, 'LINE', 8, '0', 60, 1, 10, 0, 20, 0, 11, 50000, 21, 0],
        ),
      ),
    );
    expect(d.traits).toHaveLength(4);
    expect(d.cadre.l).toBeCloseTo(4000);
  });

  it('bloc inséré avec rotation, échelle et point de base ; bloc en miroir (extrusion vers le bas)', () => {
    const blocs = section('BLOCKS', 0, 'BLOCK', 2, 'PORTE', 10, 100, 20, 0, 70, 0, ...ligne(100, 0, 1100, 0), 0, 'ENDBLK');
    const ins = (rot: number, ext?: number) => [
      0,
      'INSERT',
      8,
      '0',
      2,
      'PORTE',
      10,
      5000,
      20,
      5000,
      41,
      2,
      42,
      2,
      50,
      rot,
      ...(ext ? [230, ext] : []),
    ];
    const d = lire(fichier(entete(4), blocs, section('ENTITIES', ...ins(90))));
    const [a, b] = d.traits[0]!;
    expect(a!.x).toBeCloseTo(5000);
    expect(a!.y).toBeCloseTo(5000);
    expect(b!.x).toBeCloseTo(5000);
    expect(b!.y).toBeCloseTo(7000); // 1000 mm x 2, tourné d'un quart de tour
    const m = lire(fichier(entete(4), blocs, section('ENTITIES', ...ins(0, -1))));
    expect(m.traits[0]![0]!.x).toBeCloseTo(-5000);
    expect(m.traits[0]![1]!.x).toBeCloseTo(-7000);
  });

  it('polyligne fermée avec un arc (bulge), cercle, arc, ellipse et spline', () => {
    const d = lire(
      fichier(
        entete(4),
        section(
          'ENTITIES',
          ...[0, 'LWPOLYLINE', 8, '0', 90, 2, 70, 1, 10, 0, 20, 0, 42, 1, 10, 2000, 20, 0],
          ...[0, 'CIRCLE', 8, '0', 10, 0, 20, 0, 40, 500],
          ...[0, 'ARC', 8, '0', 10, 0, 20, 0, 40, 500, 50, 0, 51, 90],
          ...[0, 'ELLIPSE', 8, '0', 10, 0, 20, 0, 11, 1000, 21, 0, 40, 0.5, 41, 0, 42, 6.283185307],
          ...[0, 'SPLINE', 8, '0', 71, 1, 40, 0, 40, 0, 40, 1, 40, 1, 10, 0, 20, 0, 10, 300, 20, 300],
        ),
      ),
    );
    expect(d.traits).toHaveLength(5);
    // Demi-cercle de 1 m de rayon sous la corde (bulge 1 : sens inverse des aiguilles) puis retour.
    const poly = d.traits[0]!;
    expect(Math.min(...poly.map((p) => p.y))).toBeCloseTo(-1000, 0);
    const fin = d.traits[2]!.at(-1)!;
    expect(fin.x).toBeCloseTo(0, 3);
    expect(fin.y).toBeCloseTo(500, 3);
    expect(Math.max(...d.traits[3]!.map((p) => p.y))).toBeCloseTo(500, 0);
    expect(d.traits[4]!.at(-1)!.x).toBeCloseTo(300, 0);
  });

  it('textes : TEXT aligné, MTEXT avec mise en forme, attributs, accents et caractères spéciaux', () => {
    const blocs = section('BLOCKS', 0, 'BLOCK', 2, 'B', 10, 0, 20, 0, 70, 2, 0, 'ENDBLK');
    const d = lire(
      fichier(
        entete(4),
        blocs,
        section(
          'ENTITIES',
          ...piece(1000),
          ...[0, 'TEXT', 8, '0', 10, 0, 20, 0, 11, 2000, 21, 1500, 40, 200, 72, 1, 73, 2, 1, 'Séjour'],
          ...[0, 'MTEXT', 8, '0', 10, 100, 20, 2900, 40, 150, 71, 1, 1, '{\\fArial|b1;Cuisine}\\P%%c 90 mm \\U+00E9'],
          ...[
            0,
            'INSERT',
            8,
            '0',
            66,
            1,
            2,
            'B',
            10,
            0,
            20,
            0,
            0,
            'ATTRIB',
            8,
            '0',
            10,
            10,
            20,
            10,
            40,
            100,
            1,
            'Visible',
            2,
            'A',
            70,
            0,
            0,
            'ATTRIB',
            8,
            '0',
            10,
            10,
            20,
            10,
            40,
            100,
            1,
            'Cache',
            2,
            'C',
            70,
            1,
            0,
            'SEQEND',
          ],
        ),
      ),
    );
    const sejour = d.textes.find((x) => x.texte === 'Séjour')!;
    expect([sejour.x, sejour.y, sejour.horizontal, sejour.vertical]).toEqual([2000, 1500, 1, 1]);
    expect(d.textes.map((x) => x.texte)).toEqual(['Séjour', 'Cuisine\nØ 90 mm é', 'Visible']);
    expect(d.textes[1]!.vertical).toBe(2);
    expect(texteLisible('A\\~B \\Lsouligné\\l 3%%d', true)).toBe('A B souligné 3°');
    expect(texteLisible('\\pxi-3,l5;Titre\\PSuite', true)).toBe('Titre\nSuite');
    expect(texteLisible('a^ b^Jc', false)).toBe('a^b\nc');
  });

  it('accents : page de codes Windows-1252 des anciens fichiers, UTF-8 à partir de 2007', () => {
    const ancien = new Uint8Array([
      ...new TextEncoder().encode(dxf(0, 'SECTION', 2, 'HEADER', 9, '$DWGCODEPAGE', 3, 'ANSI_1252', 0, 'ENDSEC', 1, 'S')),
      0xe9,
    ]);
    expect(decoderDxf(ancien).endsWith('S\né')).toBe(true);
    const recent = new TextEncoder().encode(
      dxf(0, 'SECTION', 2, 'HEADER', 9, '$ACADVER', 1, 'AC1032', 9, '$DWGCODEPAGE', 3, 'ANSI_1252', 0, 'ENDSEC', 1, 'Séjour'),
    );
    expect(decoderDxf(recent)).toContain('Séjour');
    expect(decoderDxf(new TextEncoder().encode('0\nSECTION\n1\nSéjour\n'))).toContain('Séjour');
  });

  it('fichiers refusés avec un message clair : binaire, DWG, pas un DXF, vide', () => {
    const essai = (b: Uint8Array | string) => () => (typeof b === 'string' ? lire(b) : decoderDxf(b));
    expect(essai(new TextEncoder().encode('AutoCAD Binary DXF\r\n\x1a\0'))).toThrow(ErreurDxf);
    expect(essai(new TextEncoder().encode('AC1032\0\0\0'))).toThrow(/DWG/);
    expect(essai('bonjour\nmonde\n')).toThrow(ErreurDxf);
    expect(essai(fichier(entete(4), section('ENTITIES')))).toThrow(ErreurDxf);
    expect(essai(fichier(entete(4)))).toThrow(ErreurDxf);
  });

  it('bloc qui s’insère lui-même : pas de boucle sans fin', () => {
    const blocs = section(
      'BLOCKS',
      0,
      'BLOCK',
      2,
      'X',
      10,
      0,
      20,
      0,
      ...ligne(0, 0, 10, 0),
      0,
      'INSERT',
      8,
      '0',
      2,
      'X',
      10,
      1,
      20,
      0,
      0,
      'ENDBLK',
    );
    const d = lire(fichier(entete(4), blocs, section('ENTITIES', 0, 'INSERT', 8, '0', 2, 'X', 10, 0, 20, 0)));
    expect(d.traits.length).toBeGreaterThan(5);
    expect(d.traits.length).toBeLessThan(20);
  });
});
