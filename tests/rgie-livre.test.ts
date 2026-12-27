// Onglet RGIE (13/12/2026) : le Livre 1 dans le programme doit être celui annoncé, et chaque article
// cité par la vérification doit mener à son texte (sinon un lien mort partirait sans qu'on le voie).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { RGIE } from '../src/config/produit';
import { articlesDe, chercherRgie, LANGUES_RGIE, TEXTES_RGIE, titreDeArticle, type IndexRgie } from '../src/rgie/livre';

const lire = (l: string): IndexRgie => JSON.parse(readFileSync(`public/rgie/livre1-${l}.json`, 'utf8')) as IndexRgie;

describe('Livre 1 du RGIE dans le programme', () => {
  for (const l of LANGUES_RGIE) {
    const ix = lire(l);

    it(`${l} : même version que celle affichée`, () => {
      expect(ix.version).toBe(TEXTES_RGIE[l].version);
      // Le français et le néerlandais sont toujours la version en vigueur (l'allemand peut traîner).
      if (l !== 'de') expect(ix.version).toBe(RGIE.version);
      expect(ix.pages).toBeGreaterThan(300);
      expect(ix.textes).toHaveLength(ix.pages);
    });

    it(`${l} : sommaire complet (9 parties, numéros uniques, pages croissantes)`, () => {
      expect(ix.titres.filter((x) => x.v === 0).map((x) => x.n)).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9']);
      expect(new Set(ix.titres.map((x) => x.n)).size).toBe(ix.titres.length);
      for (let i = 1; i < ix.titres.length; i++) expect(ix.titres[i]!.p).toBeGreaterThanOrEqual(ix.titres[i - 1]!.p);
      for (const x of ix.titres) expect(x.t.length).toBeGreaterThan(1);
    });

    it(`${l} : chaque article cité par la vérification mène à son titre`, () => {
      const source = readFileSync('src/verification/regles.ts', 'utf8');
      const references = [...source.matchAll(/'(\d+\.\d+[^']*)'/g)].map((m) => m[1]!);
      expect(references.length).toBeGreaterThan(20);
      for (const ref of references) {
        for (const a of articlesDe(ref)) {
          const titre = titreDeArticle(ix.titres, a);
          expect(titre, a).toBeDefined();
          const m = a.match(/^(\d+(?:\.\d+)+)(?:\s+([a-z])\b)?/)!;
          // Le point a., b.… quand il est cité, sinon l'article lui-même : jamais un parent plus large.
          expect(titre!.n, a).toBe(m[2] ? `${m[1]}.${m[2]}` : m[1]);
        }
      }
    });

    it(`${l} : la recherche trouve sans tenir compte des accents ni des majuscules`, () => {
      const [cherche, mot] = { fr: ['SECURITE', 'sécurité'], nl: ['VEILIGHEID', 'veiligheid'], de: ['SICHERHEIT', 'sicherheit'] }[l];
      const { total, trouves } = chercherRgie(ix, cherche);
      expect(total).toBeGreaterThan(50);
      expect(trouves[0]!.mot.toLowerCase()).toBe(mot);
      expect(chercherRgie(ix, 'x').total).toBe(0);
    });
  }
});
