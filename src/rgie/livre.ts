// Livre 1 du RGIE consultable dans le programme (onglet RGIE, demande de l'auteur du 13/12/2026).
// Le PDF officiel du SPF Économie (public/rgie/livre1-xx.pdf) et son index (livre1-xx.json, fait par
// outils/rgie-onglet.mjs) sont chargés seulement quand on ouvre l'onglet : rien au démarrage.
import { RGIE } from '../config/produit';
import type { Langue } from '../langues';

/** Un titre du Livre 1 : n = numéro (4.2.3.3, 5.3.5.2.b…), t = titre, v = niveau (0 partie … 4 point a., b.), p = page du PDF. */
export interface TitreRgie {
  n: string;
  t: string;
  v: number;
  p: number;
  /** Début de la ligne du titre dans le texte (pour le retrouver sur la page). */
  d: string;
}

export interface IndexRgie {
  langue: Langue;
  version: string | null;
  date: string | null;
  pages: number;
  titres: TitreRgie[];
  /** Texte de chaque page (sans les en-têtes), pour la recherche. */
  textes: string[];
}

/** Langues dont le Livre 1 est dans le programme ; les autres voient le texte français. */
export const LANGUES_RGIE: readonly Langue[] = ['fr', 'nl', 'de'];

/**
 * Version de chaque texte (SPF Économie). Le néerlandais suit toujours le français ; la traduction
 * allemande officielle arrive des mois plus tard : le 13/12/2026, elle est encore la version 06
 * (arrêté royal du 6/10/2025), alors que la 07 est en vigueur. Elle est affichée avec sa propre version.
 */
export const TEXTES_RGIE: Record<Langue, { version: string; arrete: string; vigueur: string }> = {
  fr: { version: RGIE.version, arrete: RGIE.arrete, vigueur: RGIE.vigueur },
  nl: { version: RGIE.version, arrete: RGIE.arrete, vigueur: RGIE.vigueur },
  de: { version: '06', arrete: '06.10.2025', vigueur: '01.04.2026' },
};

export function langueRgie(l: Langue): Langue {
  return LANGUES_RGIE.includes(l) ? l : 'fr';
}

function adresse(nom: string): string {
  return `${import.meta.env.BASE_URL}rgie/${nom}`;
}

const index = new Map<Langue, Promise<IndexRgie>>();
export function chargerIndexRgie(l: Langue): Promise<IndexRgie> {
  let p = index.get(l);
  if (!p) {
    p = fetch(adresse(`livre1-${l}.json`)).then((r) => {
      if (!r.ok) throw new Error(`livre1-${l}.json : ${r.status}`);
      return r.json() as Promise<IndexRgie>;
    });
    p.catch(() => index.delete(l));
    index.set(l, p);
  }
  return p;
}

export type DocumentRgie = Awaited<ReturnType<(typeof import('pdfjs-dist'))['getDocument']>['promise']>;

const documents = new Map<Langue, Promise<DocumentRgie>>();
/** Le PDF officiel (pdf.js « legacy », comme le fond du plan : marche sur les vieilles WebView d'Android). */
export function chargerPdfRgie(l: Langue): Promise<DocumentRgie> {
  let p = documents.get(l);
  if (!p) {
    p = (async () => {
      const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
      const travailleur = await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url');
      pdfjs.GlobalWorkerOptions.workerSrc = travailleur.default;
      // Lu en entier (pas de lecture par morceaux : le programme Tauri ne la permet pas partout).
      const r = await fetch(adresse(`livre1-${l}.pdf`));
      if (!r.ok) throw new Error(`livre1-${l}.pdf : ${r.status}`);
      return pdfjs.getDocument({ data: new Uint8Array(await r.arrayBuffer()) }).promise;
    })();
    p.catch(() => documents.delete(l));
    documents.set(l, p);
  }
  return p;
}

/** Sans accents ni majuscules, espaces simples : pour chercher sans se soucier de l'orthographe exacte. */
export function normaliser(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[’‘`´]/g, "'")
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

/**
 * Titre visé par un article cité par la vérification : « 5.3.5.2 b », « 4.4.1.4 (tableau 4.11) »,
 * « 8.2.1, 3 et 5 »… Le point le plus précis connu (5.3.5.2.b), sinon son parent (5.3.5.2), sinon rien.
 */
export function titreDeArticle(titres: readonly TitreRgie[], article: string): TitreRgie | undefined {
  const m = article.match(/(\d+(?:\.\d+)+)\.?(?:\s*([a-z](?:\.\d+)*)\b)?/);
  if (!m) return undefined;
  const parNumero = new Map(titres.map((x) => [x.n, x]));
  const essais = [m[2] ? `${m[1]}.${m[2]}` : null, m[1]].filter((x): x is string => !!x);
  for (let numero of essais) {
    while (numero) {
      const trouve = parNumero.get(numero);
      if (trouve) return trouve;
      numero = numero.includes('.') ? numero.slice(0, numero.lastIndexOf('.')) : '';
    }
  }
  return undefined;
}

/** Numéros d'articles d'une référence de la vérification (« 5.2.1.2 (tableau 5.1) ; 8.2.1, 5 »). */
export function articlesDe(reference: string): string[] {
  return reference
    .split(';')
    .map((x) => x.trim())
    .filter((x) => /^\d+\.\d+/.test(x));
}

/** Titre d'une page entière (le dernier commencé dessus ou avant). Pour un endroit précis : titreDeLEndroit. */
export function titreDePage(titres: readonly TitreRgie[], page: number): TitreRgie | undefined {
  let dernier: TitreRgie | undefined;
  for (const x of titres) {
    if (x.p > page) break;
    if (x.v < 4) dernier = x;
  }
  return dernier;
}

const debuts = new WeakMap<IndexRgie, number[]>();
/** Endroit où commence chaque titre dans le texte de sa page. */
function debutsDesTitres(ix: IndexRgie): number[] {
  let r = debuts.get(ix);
  if (!r) {
    r = [];
    for (const [i, x] of ix.titres.entries()) {
      // Un titre déjà cité plus haut sur sa page (rare) : jamais avant le précédent.
      const avant = ix.titres[i - 1]?.p === x.p ? r[i - 1]! : 0;
      const pos = (ix.textes[x.p - 1] ?? '').indexOf(x.d, avant);
      r.push(pos < 0 ? avant : pos);
    }
    debuts.set(ix, r);
  }
  return r;
}

/** Titre sous lequel se trouve un endroit du texte d'une page (le dernier commencé avant cet endroit). */
export function titreDeLEndroit(ix: IndexRgie, page: number, position: number): TitreRgie | undefined {
  const positions = debutsDesTitres(ix);
  let dernier: TitreRgie | undefined;
  for (const [i, x] of ix.titres.entries()) {
    if (x.p > page || (x.p === page && positions[i]! > position)) break;
    if (x.v < 4) dernier = x;
  }
  return dernier;
}

export interface Trouve {
  page: number;
  /** Morceau du texte autour du mot cherché. */
  avant: string;
  mot: string;
  apres: string;
  titre?: TitreRgie;
}

/** Cherche dans le texte de toutes les pages (sans accents ni majuscules). */
export function chercherRgie(ix: IndexRgie, cherche: string, max = 300): { trouves: Trouve[]; total: number } {
  const c = normaliser(cherche.trim());
  const trouves: Trouve[] = [];
  let total = 0;
  if (c.length < 2) return { trouves, total };
  ix.textes.forEach((texte, i) => {
    if (!texte) return;
    // Le texte normalisé garde la même longueur que l'original (une lettre accentuée = une lettre).
    const plat = texte.replace(/\s/g, ' ');
    const norm = normaliser(plat.replace(/ /g, '\u0001')).replace(/\u0001/g, ' ');
    let pos = norm.indexOf(c);
    while (pos >= 0) {
      total++;
      if (trouves.length < max) {
        trouves.push({
          page: i + 1,
          avant: plat.slice(Math.max(0, pos - 50), pos).replace(/^\S*\s/, '… '),
          mot: plat.slice(pos, pos + c.length),
          apres: plat.slice(pos + c.length, pos + c.length + 70).replace(/\s\S*$/, ' …'),
          titre: titreDeLEndroit(ix, i + 1, pos),
        });
      }
      pos = norm.indexOf(c, pos + c.length);
    }
  });
  return { trouves, total };
}
