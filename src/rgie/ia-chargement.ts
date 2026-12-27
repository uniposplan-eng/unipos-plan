// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Chargement de l'IA du RGIE, seulement à la première question (jamais au démarrage). Tout se passe sur
// l'appareil : rien n'est demandé à Internet. Le calcul se fait à part de la fenêtre (ia-ouvrier.ts) ; après dix
// minutes sans question, l'ouvrier est fermé et sa mémoire rendue (jusqu'à 2 Go avec le grand modèle).
// Le grand modèle (569 Mo) sert s'il est rangé sur cet ordinateur (src-tauri/src/ia_grande.rs) et s'il y a assez
// de mémoire ; sinon, ou s'il ne démarre pas, le petit modèle du programme.

import { assezDeMemoire } from './ia-grande';
import type { Langue } from '../langues';
import { lireIndexIa, MODELES_IA, preparerSavoir, repondre, type FichesRgie, type Reponse, type Savoir } from './ia';
import type { Demande, Retour } from './ia-ouvrier';
import type { IndexRgie } from './livre';
import grand from './modele-grand.json';

type Taille = keyof typeof MODELES_IA;
const adresse = (nom: string): string => `${import.meta.env.BASE_URL}${nom}`;
const enTauri = (): boolean => '__TAURI_INTERNALS__' in window;

async function lire(nom: string): Promise<Response> {
  const r = await fetch(adresse(nom));
  if (!r.ok) throw new Error(`${nom} : ${r.status}`);
  return r;
}
const json = async (r: Promise<Response>): Promise<object> => (await r).json() as Promise<object>;

interface Moteur {
  vecteur(texte: string): Promise<Float32Array>;
  /** Rend la mémoire. */
  fermer(): void;
}
type Travail = { ouvrir: Extract<Demande, { ouvrir: unknown }>['ouvrir'] } | { texte: string };

async function ouvrir(modele: Uint8Array<ArrayBuffer>, decoupeur: object, config: object): Promise<Moteur> {
  const ouvrier = new Worker(new URL('./ia-ouvrier.ts', import.meta.url), { type: 'module' });
  const attentes = new Map<number, { ok: (r: Retour) => void; rate: (e: Error) => void }>();
  let n = 0;
  let mort: Error | null = null;
  const tomber = (e: Error) => {
    mort = e;
    ouvrier.terminate();
    for (const a of attentes.values()) a.rate(e);
    attentes.clear();
  };
  ouvrier.onerror = (e) => tomber(new Error(e.message || 'IA arrêtée'));
  ouvrier.onmessage = ({ data }: MessageEvent<Retour>) => {
    const a = attentes.get(data.n);
    attentes.delete(data.n);
    if (data.erreur) a?.rate(new Error(data.erreur));
    else a?.ok(data);
  };
  const demander = (d: Travail, transferts: Transferable[] = []) =>
    new Promise<Retour>((ok, rate) => {
      if (mort) return rate(mort);
      attentes.set(++n, { ok, rate });
      ouvrier.postMessage({ n, ...d }, transferts);
    });
  const dossier = new URL(adresse('ia/'), window.location.href).href;
  try {
    // Le modèle est donné à l'ouvrier, pas recopié.
    await demander({ ouvrir: { modele, decoupeur, config, dossier } }, [modele.buffer]);
  } catch (e) {
    ouvrier.terminate();
    throw e;
  }
  return {
    vecteur: async (texte) => (await demander({ texte })).vecteur!,
    fermer: () => tomber(new Error('IA fermée')),
  };
}

/** Le petit modèle, dans le programme, en morceaux de moins de 100 Mo recollés ici. */
async function ouvrirPetit(): Promise<Moteur> {
  const liste = (await json(lire('ia/modele.json'))) as { taille: number; morceaux: string[] };
  const modele = new Uint8Array(liste.taille);
  let o = 0;
  for (const m of await Promise.all(liste.morceaux.map(async (m) => new Uint8Array(await (await lire(`ia/${m}`)).arrayBuffer())))) {
    modele.set(m, o);
    o += m.length;
  }
  if (o !== liste.taille) throw new Error('modèle incomplet');
  const [d, c] = await Promise.all([json(lire('ia/tokenizer.json')), json(lire('ia/tokenizer_config.json'))]);
  return ouvrir(modele, d, c);
}

// Grand modèle : s'il a fait planter le programme deux fois de suite, il n'est plus essayé (trace laissée avant,
// retirée après). Deux fois : une seule trace peut venir du programme fermé pendant l'ouverture.
const CLE_GRAND = 'unipos-plan.ia-grande';
const ESSAI = 'essai';
const DEUX_ESSAIS = 'essai 2';

async function lireGrand(nom: string): Promise<Uint8Array<ArrayBuffer>> {
  let octets: ArrayBuffer;
  if (enTauri()) {
    const { invoke } = await import('@tauri-apps/api/core');
    octets = await invoke<ArrayBuffer>('ia_grande_lire', { nom });
  } else octets = await (await lire(`ia-grand/${nom}`)).arrayBuffer();
  const attendu = grand.fichiers.find((f) => f.nom === nom)!;
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', octets));
  if ([...h].map((x) => x.toString(16).padStart(2, '0')).join('') !== attendu.sha256) throw new Error(`${nom} abîmé`);
  return new Uint8Array(octets);
}

/** Le grand modèle est-il rangé ici ? S'il est en train d'être copié, il servira à une prochaine question. */
async function grandPresent(): Promise<boolean> {
  if (!assezDeMemoire() || localStorage.getItem(CLE_GRAND) === DEUX_ESSAIS) return false;
  if (!enTauri()) return import.meta.env.MODE === 'essai-ia-grande';
  const { invoke } = await import('@tauri-apps/api/core');
  return (await invoke<string>('ia_grande_etat')) === 'prete';
}

async function ouvrirGrand(): Promise<Moteur> {
  localStorage.setItem(CLE_GRAND, localStorage.getItem(CLE_GRAND) === ESSAI ? DEUX_ESSAIS : ESSAI);
  try {
    const modele = new Uint8Array(grand.taille);
    let o = 0;
    // Un morceau à la fois : la mémoire de chacun est rendue avant le suivant.
    for (const m of grand.morceaux) {
      const octets = await lireGrand(m);
      modele.set(octets, o);
      o += octets.length;
    }
    const enJson = async (n: string) => JSON.parse(new TextDecoder().decode(await lireGrand(n))) as object;
    const e = await ouvrir(modele, await enJson('tokenizer.json'), await enJson('tokenizer_config.json'));
    await e.vecteur('essai');
    return e;
  } catch (e) {
    if (enTauri() && /abîmé/.test(String(e))) await (await import('@tauri-apps/api/core')).invoke('ia_grande_effacer');
    throw e;
  } finally {
    // Erreur propre (pas un plantage) : on pourra réessayer une autre fois.
    localStorage.removeItem(CLE_GRAND);
  }
}

let ouvert: { taille: Taille; encodeur: Promise<Moteur> } | null = null;
/** Le grand modèle a raté depuis l'ouverture du programme : le petit suffit jusqu'à la prochaine fois. */
let grandRate = false;
async function encodeur(): Promise<{ taille: Taille; encodeur: Moteur }> {
  if (ouvert?.taille !== 'grand' && !grandRate && (await grandPresent().catch(() => false))) {
    const e = ouvrirGrand();
    const avant = ouvert;
    ouvert = { taille: 'grand', encodeur: e };
    // Le petit ne sert plus.
    e.then(() => avant?.encodeur.then((x) => x.fermer())).catch(() => undefined);
    e.catch((x) => {
      console.warn('Grand modèle de l’IA du RGIE :', x);
      grandRate = true;
      ouvert = avant;
    });
  }
  if (!ouvert) {
    const e = ouvrirPetit();
    ouvert = { taille: 'petit', encodeur: e };
    e.catch(() => (ouvert = null));
  }
  const ici = ouvert;
  try {
    return { taille: ici.taille, encodeur: await ici.encodeur };
  } catch (e) {
    if (ici.taille === 'petit') throw e;
    return encodeur();
  }
}

const savoirs = new Map<string, Promise<Savoir>>();
function chargerSavoir(ix: IndexRgie, taille: Taille): Promise<Savoir> {
  const cle = `${taille} ${ix.langue}`;
  let p = savoirs.get(cle);
  if (!p) {
    p = (async () => {
      const [f, i] = await Promise.all([
        json(lire(`rgie/fiches-${ix.langue}.json`)) as Promise<FichesRgie>,
        lire(`rgie/${taille === 'grand' ? 'ia-grand' : 'ia'}-${ix.langue}.bin`).then((r) => r.arrayBuffer()),
      ]);
      return preparerSavoir(ix, f.fiches, MODELES_IA[taille], lireIndexIa(i));
    })();
    p.catch(() => savoirs.delete(cle));
    savoirs.set(cle, p);
  }
  return p;
}

/** Sans question pendant ce temps, l'IA est fermée ; elle se rouvre à la suivante. */
const REPOS = 10 * 60_000;
let repos: ReturnType<typeof setTimeout> | undefined;

export interface ReponseLue extends Reponse {
  langue: Langue;
  question: string;
  modele: Taille;
}
/** Répond à une question, dans la langue du texte du RGIE montré. */
export async function poserQuestion(ix: IndexRgie, question: string): Promise<ReponseLue> {
  clearTimeout(repos);
  const { taille, encodeur: e } = await encodeur();
  try {
    const s = await chargerSavoir(ix, taille);
    const r = repondre(s, question, await e.vecteur(s.modele.question + question.trim()));
    return { ...r, langue: ix.langue, question, modele: taille };
  } catch (x) {
    // Un ouvrier tombé (mémoire) ne sert plus : la question suivante en ouvre un neuf.
    ouvert = null;
    e.fermer();
    throw x;
  } finally {
    clearTimeout(repos);
    repos = setTimeout(() => {
      ouvert = null;
      e.fermer();
    }, REPOS);
  }
}
