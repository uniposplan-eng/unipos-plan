// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
// pas-traduire-fichier (aucun texte de l'interface : modèles, mots du RGIE)
//
// « Poser une question » au RGIE : le programme répond par une phrase (demande de l'auteur du 22/12/2026).
// La phrase n'est jamais écrite par l'IA : elle vient des réponses préparées et vérifiées à la main
// (outils/rgie-fiches.mjs), montrées avec le texte officiel qui les prouve. L'IA sert à comprendre la question,
// posée avec n'importe quels mots, et à trouver la bonne réponse ; sinon les passages du Livre 1 qui en parlent.
//
// Deux modèles transforment un texte en une liste de nombres qui résume son sens (deux textes de même sens ont
// des nombres proches) : le grand, bge-m3 (BAAI, licence MIT), sur ordinateur ; le petit, multilingual-e5-small
// (intfloat, licence MIT), sur téléphone et tablette, ou si le grand ne peut pas démarrer. Tout se calcule sur
// l'appareil. Ce fichier ne charge rien : il sert au programme (ia-chargement.ts) comme aux outils.

import type { Langue } from '../langues';
import { parleFilEtAmperes } from './calibre';
import type { IndexRgie, TitreRgie } from './livre';
import { normaliser, titreDeArticle } from './livre';
import { blocsRgie, paragraphesRgie, type Bloc } from './paragraphes';

export interface ModeleIa {
  nom: string;
  dimension: number;
  /** Mots que le modèle attend devant une question, et devant un texte. */
  question: string;
  passage: string;
  /** La phrase est donnée comme réponse si la proximité et l'écart avec la suivante atteignent l'une de ces paires. */
  sur: readonly (readonly [number, number])[];
  /** Au-dessus : proposer les sujets les plus proches. En dessous : la question ne parle pas de ces sujets. */
  proche: number;
}
/** Seuils mesurés le 22/12/2026 par outils/rgie-ia-mesure.mjs. */
export const MODELES_IA: Record<'grand' | 'petit', ModeleIa> = {
  grand: {
    nom: 'bge-m3 (int8)',
    dimension: 1024,
    question: '',
    passage: '',
    sur: [
      [0.7, 0.03],
      [0.68, 0.05],
    ],
    proche: 0.58,
  },
  petit: {
    nom: 'multilingual-e5-small (int8)',
    dimension: 384,
    question: 'query: ',
    passage: 'passage: ',
    sur: [
      [0.93, 0.03],
      [0.92, 0.04],
    ],
    proche: 0.87,
  },
};

/** Paragraphe officiel qui prouve une réponse préparée. */
export interface Citation {
  /** Article, page du PDF et position dans son texte. */
  n: string;
  p: number;
  d: number;
  /** Texte exact ; vide pour un tableau, dont seul le numéro est montré. */
  t: string[];
  tableau?: string;
}
export interface Fiche {
  id: string;
  /** Réponse à calculer avec le tableau 4.11 quand la question donne des ampères ou des mm². */
  calibre?: boolean;
  /** Façons de demander ; la première sert de titre. */
  q: string[];
  r: string;
  c: Citation[];
}
export interface FichesRgie {
  langue: Langue;
  version: string | null;
  fiches: Fiche[];
}

/** Textes à transformer en nombres, dans l'ordre de l'index : blocs du Livre 1, puis chaque réponse préparée. */
export function textesIa(ix: IndexRgie, fiches: readonly Fiche[], m: ModeleIa): { blocs: Bloc[]; textes: string[] } {
  const blocs = blocsRgie(paragraphesRgie(ix)).filter((b) => b.titre >= 0);
  const textes = blocs.map((b) => {
    const x = ix.titres[b.titre]!;
    return `${m.passage}${x.n} ${x.t}. ${b.lignes.join(' ')}`;
  });
  for (const f of fiches) textes.push(...f.q.map((q) => m.question + q), m.passage + f.r);
  return { blocs, textes };
}

/** Ce qu'il faut du moteur (onnxruntime-web) et du découpeur de mots (tokenizers) : donnés par l'appelant. */
export interface Encodeur {
  vecteur(texte: string): Promise<Float32Array>;
}
interface Session {
  inputNames: readonly string[];
  run(entrees: Record<string, unknown>): Promise<Record<string, { data: unknown; dims: readonly number[] }>>;
}
interface Decoupeur {
  encode(texte: string): { ids: number[] };
}
type FabriqueTenseur = new (type: 'int64', data: BigInt64Array, dims: number[]) => unknown;

/** Vecteur d'un texte, ramené à une longueur 1 : donné par le modèle, ou moyenne de ses morceaux. */
export function creerEncodeur(session: Session, decoupeur: Decoupeur, Tenseur: FabriqueTenseur, maxMorceaux = 500): Encodeur {
  return {
    async vecteur(texte) {
      const lus = decoupeur.encode(texte).ids;
      const ids = lus.length > maxMorceaux ? [...lus.slice(0, maxMorceaux - 1), lus[lus.length - 1]!] : lus;
      const dims = [1, ids.length];
      const entrees: Record<string, unknown> = {
        input_ids: new Tenseur('int64', BigInt64Array.from(ids, BigInt), dims),
        attention_mask: new Tenseur('int64', new BigInt64Array(ids.length).fill(1n), dims),
      };
      if (session.inputNames.includes('token_type_ids')) entrees.token_type_ids = new Tenseur('int64', new BigInt64Array(ids.length), dims);
      const sortie = await session.run(entrees);
      let r: Float32Array;
      if (sortie.sentence_embedding) r = Float32Array.from(sortie.sentence_embedding.data as Float32Array);
      else {
        const h = sortie.last_hidden_state!.data as Float32Array;
        const largeur = sortie.last_hidden_state!.dims[2]!;
        r = new Float32Array(largeur);
        for (let j = 0; j < ids.length; j++) for (let k = 0; k < largeur; k++) r[k]! += h[j * largeur + k]!;
      }
      let norme = 0;
      for (const x of r) norme += x * x;
      norme = Math.sqrt(norme) || 1;
      return r.map((x) => x / norme);
    },
  };
}

/**
 * Index d'une langue (public/rgie/ia-xx.bin et ia-grand-xx.bin) : en tête, en texte, la version du RGIE, le
 * modèle et l'empreinte des textes ; puis l'échelle de chaque texte (4 octets) et ses nombres ramenés à un octet
 * chacun (−127 à 127) : quatre fois plus petit, classement inchangé.
 */
export interface IndexIa {
  version: string | null;
  modele: string;
  /** Empreinte des textes : change dès qu'un mot du RGIE, d'une question ou d'une réponse change. */
  empreinte: string;
  nombre: number;
  dimension: number;
  echelles: Float32Array;
  valeurs: Int8Array;
}

/** Empreinte courte d'une suite de textes (FNV-1a, 2 fois 32 bits). */
export function empreinteTextes(textes: readonly string[]): string {
  let a = 0x811c9dc5;
  let b = 0x01000193;
  for (const s of textes) {
    for (let i = 0; i < s.length; i++) {
      a = Math.imul(a ^ s.charCodeAt(i), 0x01000193);
      b = Math.imul(b ^ s.charCodeAt(i), 0x5bd1e995) + i;
    }
    a = Math.imul(a ^ 0xffff, 0x01000193);
  }
  return [a, b].map((x) => (x >>> 0).toString(16).padStart(8, '0')).join('');
}

export function ecrireIndexIa(ix: IndexRgie, m: ModeleIa, textes: readonly string[], vecteurs: readonly Float32Array[]): Uint8Array {
  const n = vecteurs.length;
  const tete = new TextEncoder().encode(
    JSON.stringify({ version: ix.version, modele: m.nom, empreinte: empreinteTextes(textes), nombre: n, dimension: m.dimension }),
  );
  const aligne = Math.ceil((4 + tete.length) / 4) * 4;
  const octets = new Uint8Array(aligne + n * 4 + n * m.dimension);
  new DataView(octets.buffer).setUint32(0, tete.length, true);
  octets.set(tete, 4);
  const echelles = new Float32Array(octets.buffer, aligne, n);
  const valeurs = new Int8Array(octets.buffer, aligne + n * 4, n * m.dimension);
  vecteurs.forEach((v, i) => {
    let max = 0;
    for (const x of v) max = Math.max(max, Math.abs(x));
    const e = max / 127 || 1;
    echelles[i] = e;
    for (let k = 0; k < m.dimension; k++) valeurs[i * m.dimension + k] = Math.round(v[k]! / e);
  });
  return octets;
}

export function lireIndexIa(octets: ArrayBuffer): IndexIa {
  const l = new DataView(octets).getUint32(0, true);
  const tete = JSON.parse(new TextDecoder().decode(new Uint8Array(octets, 4, l))) as Omit<IndexIa, 'echelles' | 'valeurs'>;
  const aligne = Math.ceil((4 + l) / 4) * 4;
  return {
    ...tete,
    echelles: new Float32Array(octets.slice(aligne, aligne + tete.nombre * 4)),
    valeurs: new Int8Array(octets, aligne + tete.nombre * 4, tete.nombre * tete.dimension),
  };
}

/** Un numéro d'article tapé tel quel (« 4.2.3.3 », « 5.3.5.2 b ») va droit à l'article, sans l'IA. */
export function articleTape(ix: IndexRgie, question: string): TitreRgie | undefined {
  return /^\s*(art(icle|ikel)?\.?\s*)?\d+(\.\d+)+\.?\s*([a-z](\.\d+)*\.?)?\s*$/i.test(question)
    ? titreDeArticle(ix.titres, question.replace(/^\s*art(icle|ikel)?\.?\s*/i, '').replace(/\.\s*$/, ''))
    : undefined;
}

/** Mots courts ou vides de sens, ignorés pour comparer les mots (fr, nl, de). Jamais affichés. */
const VIDES = new Set(
  'les des une est que qui aux par sur dans pour avec quel quelle quels quelles sont doit doivent dois faut peut peuvent peux mettre faire combien comment plus moins entre sans sous leur cette elle elles etre avoir het een van met voor welke zijn moet mogen mag hoeveel zonder tussen naar door der die das den dem ein eine einen einem einer und oder mit fur muss mussen darf durfen welche welcher welches wie viele ohne zwischen nach durch sind ist'.split(
    ' ',
  ),
);
/** Mots utiles d'un texte, réduits à leur début : « différentiel » trouve « différentiels ». */
function mots(s: string): Set<string> {
  return new Set(
    normaliser(s)
      .split(/[^a-z0-9äöüß²]+/)
      .filter((m) => m.length >= 3 && !VIDES.has(m))
      .map((m) => m.slice(0, 6)),
  );
}
/** Valeurs données dans la question (« 30 mA », « 2,5 mm² », « 1,20 m »), écrites d'une seule façon. */
const enValeur = (s: string): string =>
  normaliser(s)
    .replace(/,/g, '.')
    .replace(/mm2/g, 'mm²')
    .replace(/(\d)\s+(?=[a-z%°])/g, '$1');
function valeurs(question: string): string[] {
  return (enValeur(question).match(/\d+(?:\.\d+)?(?:mm²|mm|ma|a|v|kw|w|m|cm|%)?(?![a-z0-9²])/g) ?? []).filter((x) => x.length >= 2);
}

/**
 * Le RGIE ne donne ni prix ni marque : ces questions-là ne reçoivent pas une phrase à côté. « Double tarif » (5.3.5.1.c)
 * et le verbe néerlandais « merken » (marquer les circuits) sont bien des sujets du RGIE.
 */
const HORS_RGIE =
  /\b(prix|(?<!(?:double|bi|deux)[ -]?)tarifs?(?! (?:de |jour|nuit|diff|réduit))|co[uû]te(nt)?|co[uû]ts?|marques?|devis|tva|prijs|prijzen|kost|kosten|merk|(?<=welke )merken|btw|preise?|kostet|kosten|marken?|mwst)\b/i;

export interface Passage {
  titre: TitreRgie;
  page: number;
  lignes: string[];
  /** Rang, dans lignes, de la phrase la plus proche de la question. */
  phrase: number;
}
export interface Reponse {
  /**
   * sure : la réponse est donnée ; choix : elle est peut-être l'un des sujets proposés ; rien : pas de réponse
   * préparée, seulement les passages du RGIE ; hors : la question ne parle pas de ce que règle le RGIE.
   */
  genre: 'sure' | 'choix' | 'rien' | 'hors';
  /** Réponse donnée (sure), puis autres sujets proches. */
  fiches: { fiche: Fiche; score: number }[];
  passages: Passage[];
}

/** Tout ce qu'il faut pour répondre dans une langue, préparé une fois. */
export interface Savoir {
  ix: IndexRgie;
  fiches: readonly Fiche[];
  modele: ModeleIa;
  index: IndexIa;
  blocs: Bloc[];
  motsBlocs: Set<string>[];
  motsFiches: Set<string>[];
  /** Rareté d'un mot : un mot qui est partout ne dit rien. */
  poids: (m: string) => number;
}
export function preparerSavoir(ix: IndexRgie, fiches: readonly Fiche[], modele: ModeleIa, index: IndexIa): Savoir {
  const { blocs, textes } = textesIa(ix, fiches, modele);
  if (index.modele !== modele.nom || index.nombre !== textes.length || index.empreinte !== empreinteTextes(textes))
    throw new Error('index de l’IA pas à jour avec le texte du RGIE');
  const motsBlocs = blocs.map((b) => mots(`${ix.titres[b.titre]!.t} ${b.lignes.join(' ')}`));
  const df = new Map<string, number>();
  for (const s of motsBlocs) for (const m of s) df.set(m, (df.get(m) ?? 0) + 1);
  return {
    ix,
    fiches,
    modele,
    index,
    blocs,
    motsBlocs,
    motsFiches: fiches.map((f) => mots(f.q.join(' '))),
    poids: (m) => Math.log(1 + blocs.length / ((df.get(m) ?? 0) + 1)),
  };
}

/** Poids de la moyenne des façons de demander, à côté de la plus proche, et des mots communs. */
const MOYENNE = 0.4;
const MOTS_FICHE = 0.05;
const MOTS_BLOC = 0.1;
const VALEUR_BLOC = 0.02;

/** Proximité de la question avec un texte de l'index. */
function proximite({ index }: Savoir, q: Float32Array, i: number): number {
  const D = index.dimension;
  let r = 0;
  for (let k = 0; k < D; k++) r += q[k]! * index.valeurs[i * D + k]!;
  return r * index.echelles[i]!;
}
/** Part des mots de la question qui se trouvent aussi dans un autre texte, les mots rares comptant plus. */
function motsCommuns(s: Savoir, question: string): (ici: Set<string>) => number {
  const demandes = [...mots(question)];
  const total = demandes.reduce((a, m) => a + s.poids(m), 0) || 1;
  return (ici) => demandes.reduce((a, m) => a + (ici.has(m) ? s.poids(m) : 0), 0) / total;
}

/** Toutes les réponses préparées, de la plus proche de la question à la plus éloignée. */
export function noterFiches(s: Savoir, question: string, q: Float32Array): { fiche: Fiche; score: number }[] {
  const communs = motsCommuns(s, question);
  let o = s.blocs.length;
  const notes = s.fiches.map((fiche, k) => {
    let max = -1;
    let somme = 0;
    const n = fiche.q.length + 1;
    for (let j = 0; j < n; j++) {
      const x = proximite(s, q, o++);
      somme += x;
      if (x > max) max = x;
    }
    return { fiche, score: (1 - MOYENNE) * max + (MOYENNE * somme) / n + MOTS_FICHE * communs(s.motsFiches[k]!) };
  });
  return notes.sort((a, b) => b.score - a.score);
}

export function repondre(s: Savoir, question: string, q: Float32Array): Reponse {
  const { blocs, modele } = s;
  const communs = motsCommuns(s, question);
  const notes = noterFiches(s, question, q);
  // Un fil et des ampères : le tableau des sections est la réponse, ou au moins le premier sujet proposé.
  const filEtAmperes = parleFilEtAmperes(question);
  const compris = !!notes[0]?.fiche.calibre;
  const rang = filEtAmperes && !compris ? notes.findIndex((x) => x.fiche.calibre) : -1;
  if (rang > 0) notes.unshift({ ...notes.splice(rang, 1)[0]!, score: notes[0]!.score });
  const [un, deux] = notes;
  const hors = HORS_RGIE.test(question);
  const genre = hors
    ? 'hors'
    : un && ((filEtAmperes && compris) || modele.sur.some(([n, e]) => un.score >= n && un.score - (deux?.score ?? 0) >= e))
      ? 'sure'
      : un && un.score >= modele.proche
        ? 'choix'
        : 'rien';

  // Passages du Livre 1 : sens, mots rares communs, valeurs écrites pareil ; un seul par article.
  const chiffres = valeurs(question);
  const scores = blocs.map((b, i) => {
    let r = proximite(s, q, i) + MOTS_BLOC * communs(s.motsBlocs[i]!);
    if (chiffres.length) {
      const tx = enValeur(b.lignes.join(' '));
      for (const v of chiffres) if (tx.includes(v)) r += VALEUR_BLOC;
    }
    return r;
  });
  const vus = new Set<number>();
  const passages: Passage[] = [];
  for (const i of scores.map((_, i) => i).sort((a, b) => scores[b]! - scores[a]!)) {
    const b = blocs[i]!;
    if (vus.has(b.titre)) continue;
    vus.add(b.titre);
    let phrase = 0;
    let mieux = -1;
    b.lignes.forEach((l, k) => {
      const tx = enValeur(l);
      const note = communs(mots(l)) + chiffres.filter((v) => tx.includes(v)).length * 0.3 + Math.min(l.length, 200) / 2000;
      if (note > mieux) [mieux, phrase] = [note, k];
    });
    passages.push({ titre: s.ix.titres[b.titre]!, page: b.page, lignes: b.lignes, phrase });
    if (passages.length >= 6) break;
  }
  const montrees = genre === 'sure' || genre === 'choix' ? notes.filter((x, i) => i < 3 && (i === 0 || x.score >= modele.proche)) : [];
  return {
    genre,
    fiches: montrees,
    passages: genre === 'hors' ? [] : passages,
  };
}
