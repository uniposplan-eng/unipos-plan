// Cas trouvés par les essais au hasard du 19/12/2026 : rien ne se dessine sur autre chose quand un
// élément est branché directement sur une barre, ou quand une terre descend sous un sous-tableau.
import { describe, expect, it } from 'vitest';
import { creerNoeud } from '../src/modele/document';
import type { Noeud } from '../src/modele/types';
import { boiteEtiquette, disposer } from '../src/schema/disposition';
import type { Boite } from '../src/symboles/geometrie';

const n = (type: string, proprietes: Record<string, unknown> = {}, ...enfants: Noeud[]): Noeud => ({
  ...creerNoeud(type, proprietes as Noeud['proprietes']),
  enfants,
});
const schema = (...suite: Noeud[]) => n('origine', {}, n('cable', {}, n('compteur', {}, ...suite)));
const touche = (a: Boite, b: Boite, m = 0.4) =>
  a.x + m < b.x + b.l - m && b.x + m < a.x + a.l - m && a.y + m < b.y + b.h - m && b.y + m < a.y + a.h - m;

/** Dessins et textes d'éléments différents qui se touchent, et dessins posés sur une barre épaisse. */
function chevauchements(racine: Noeud): string[] {
  const noms = new Map<string, string>();
  const nommer = (x: Noeud) => (noms.set(x.id, x.type), x.enfants.forEach(nommer));
  nommer(racine);
  const d = disposer(racine, { nomsCircuits: true });
  const formes = [
    ...d.symboles.map((s) => ({ noeud: s.noeud, boite: s.boite, texte: '' })),
    ...d.etiquettes
      .filter((e) => e.noeud && e.morceaux.some((m) => m.texte.trim()))
      .map((e) => ({ noeud: e.noeud!, boite: boiteEtiquette(e), texte: e.morceaux.map((m) => m.texte).join('') })),
  ];
  const trouves: string[] = [];
  formes.forEach((a, i) =>
    formes.slice(i + 1).forEach((b) => {
      if (a.noeud !== b.noeud && touche(a.boite, b.boite))
        trouves.push(`${noms.get(a.noeud)} ${a.texte} / ${noms.get(b.noeud)} ${b.texte}`);
    }),
  );
  for (const t of d.traits.filter((x) => x.bus && x.epais))
    for (const s of d.symboles)
      if (s.boite.y + 0.1 < t.y1 && s.boite.y + s.boite.h - 0.1 > t.y1 && s.boite.x < t.x2 && s.boite.x + s.boite.l > t.x1)
        trouves.push(`${noms.get(s.noeud)} sur la barre`);
  return trouves;
}

const LONG = 'Prises cuisine plan de travail côté fenêtre et frigo';
const terre = () => n('barrette-terre', {}, n('terre', { resistance: '< 30' }));
const td = (...enfants: Noeud[]) => n('tableau', { marque: '1/' }, ...enfants);

describe('essais au hasard du 19/12/2026', () => {
  it.each<[string, Noeud]>([
    ['module branché directement sur la barre', schema(td(n('interrupteur'), n('unite-commande', { commandes: ['detection'], nom: 'x' })))],
    [
      'terre d’un sous-tableau près d’une nature de courant',
      schema(n('differentiel', {}, n('courant', {}, td(n('cable'), terre())), n('cable'))),
    ],
    ['terre d’un tableau alimenté par un onduleur', schema(td(n('onduleur', {}, n('cable'), td(n('cable'), terre()), n('cable'))))],
    [
      'transformateur en tête, à côté de la terre',
      n('origine', {}, n('transformateur', { inscription: LONG }, n('cable', {}, td(n('cable'), terre())))),
    ],
    [
      'transformateur derrière un disjoncteur',
      n(
        'origine',
        {},
        n(
          'disjoncteur',
          { calibre: 32, poles: 4, pouvoirCoupure: 3 },
          n('transformateur', { inscription: LONG }, n('cable', {}, td(n('cable')))),
        ),
      ),
    ],
    [
      'textes d’un onduleur branché directement sur la barre',
      n('origine', {}, td(n('onduleur', { conversion: 'dc-ac', inscription: 'Pmax U prim.\nPmax U sec.', courantAc: 10 }, n('cable')))),
    ],
  ])('%s', (_, racine) => {
    expect(chevauchements(racine)).toEqual([]);
  });
});
