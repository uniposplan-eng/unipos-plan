// @vitest-environment happy-dom
// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Relecture du RGIE et de son IA avant publication (nuit du 25/12/2026) : un essai par défaut trouvé.
import fs from 'node:fs';
import path from 'node:path';
import { act, createElement, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { Tokenizer } from '@huggingface/tokenizers';
import * as ort from 'onnxruntime-web';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { nouveauDocument } from '../src/modele/document';
import { ouvrirDocument } from '../src/editeur/etat';
import { OngletRgie } from '../src/editeur/OngletRgie';
import { QuestionsVerification } from '../src/editeur/VerificationRgie';
import { reglerLangueEssai } from '../src/langues';
import nl from '../src/langues/nl.json';
import de from '../src/langues/de.json';
import { reponseCalibre } from '../src/rgie/calibre';
import {
  articleTape,
  creerEncodeur,
  lireIndexIa,
  MODELES_IA,
  preparerSavoir,
  repondre,
  type FichesRgie,
  type Reponse,
  type Savoir,
} from '../src/rgie/ia';
import type { IndexRgie } from '../src/rgie/livre';
import { paragraphesRgie } from '../src/rgie/paragraphes';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const LANGUES = ['fr', 'nl', 'de'] as const;
type L = (typeof LANGUES)[number];
const json = <T>(f: string): T => JSON.parse(fs.readFileSync(f, 'utf8')) as T;
const livre = Object.fromEntries(LANGUES.map((l) => [l, json<IndexRgie>(`public/rgie/livre1-${l}.json`)])) as Record<L, IndexRgie>;
const fiches = Object.fromEntries(LANGUES.map((l) => [l, json<FichesRgie>(`public/rgie/fiches-${l}.json`).fiches]));
const reponseDe = (l: L, id: string) => fiches[l]!.find((f) => f.id === id)!.r;
const officiel = (l: L) =>
  paragraphesRgie(livre[l])
    .map((p) => p.texte)
    .join('\n');

vi.mock('../src/rgie/livre', async (vrai) => ({
  ...(await vrai<typeof import('../src/rgie/livre')>()),
  chargerIndexRgie: () => Promise.resolve(livre.fr),
  chargerPdfRgie: () => Promise.resolve({ numPages: 0, getPage: () => new Promise(() => undefined) }),
}));
vi.mock('../src/rgie/ia-chargement', () => ({
  assezDeMemoire: () => false,
  poserQuestion: () => Promise.reject(new Error('modèle absent')),
}));

let racineReact: Root | null = null;
let boite: HTMLElement | null = null;
async function afficher(e: ReactElement): Promise<HTMLElement> {
  boite = document.body.appendChild(document.createElement('div'));
  racineReact = createRoot(boite);
  await act(async () => racineReact!.render(e));
  return boite;
}
afterEach(() => {
  act(() => racineReact?.unmount());
  boite?.remove();
  racineReact = boite = null;
  reglerLangueEssai('fr');
});
const champ = (nom: string) => document.querySelector<HTMLInputElement>(`input[aria-label="${nom}"]`)!;
const taper = (c: HTMLInputElement, valeur: string) =>
  act(async () => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(c), 'value')!.set!.call(c, valeur);
    c.dispatchEvent(new Event('input', { bubbles: true }));
  });

describe('IA qui ne démarre pas : le reste de l’onglet sert encore', () => {
  it('témoin : sans erreur de l’IA, la recherche par mots montre ses résultats', async () => {
    const b = await afficher(createElement(OngletRgie));
    await taper(champ('Chercher dans le RGIE'), 'piscine');
    await vi.waitFor(() => expect(b.querySelectorAll('.rgie-trouve').length).toBeGreaterThan(0));
  });
  async function erreurIa() {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const b = await afficher(createElement(OngletRgie));
    // La recherche de l'essai d'avant est gardée d'un onglet à l'autre : l'effacer.
    await taper(champ('Chercher dans le RGIE'), '');
    await vi.waitFor(() => expect(b.querySelector('.rgie-sommaire')).not.toBeNull());
    await taper(champ('Poser une question au RGIE'), 'combien de prises');
    await act(async () => {
      b.querySelector('form.rgie-question')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      await new Promise((r) => setTimeout(r, 50));
    });
    await vi.waitFor(() => expect(b.querySelector('.message-erreur')?.textContent).toMatch(/recherche par mots.*reste possible/));
    return b;
  }
  it('la recherche par mots, promise par le message, montre ses résultats', async () => {
    const b = await erreurIa();
    await taper(champ('Chercher dans le RGIE'), 'piscine');
    expect(b.querySelectorAll('.rgie-trouve').length).toBeGreaterThan(0);
  });
  it('question effacée : le sommaire revient', async () => {
    const b = await erreurIa();
    await taper(champ('Poser une question au RGIE'), '');
    expect(b.querySelector('.rgie-sommaire')).not.toBeNull();
  });
});

describe('Avant la vérification', () => {
  it.each([
    ['nl', nl, 'Vóór 1/10/1981'],
    ['de', de, 'Vor dem'],
  ] as const)('les époques sont écrites en %s', async (l, dictionnaire, attendu) => {
    const d = nouveauDocument();
    ouvrirDocument({ ...d, infos: { ...d.infos, installation: { ...d.infos.installation, nature: 'existante' } } }, null);
    reglerLangueEssai(l, dictionnaire as Record<string, string>);
    const b = await afficher(createElement(QuestionsVerification, { lancer: () => undefined, fermer: () => undefined }));
    const texte = b.textContent!;
    expect(texte).not.toMatch(/Avant le 1\/10\/1981|dérogations|aucune dérogation|je ne sais pas/);
    expect(texte).toContain(attendu);
  });
});

describe('Réponses écrites d’avance, contre le texte officiel', () => {
  it.each(LANGUES)('%s : « prise sans terre autorisée » ne commence pas par oui (5.3.5.2.b)', (l) => {
    expect(reponseDe(l, 'prise-terre')).not.toMatch(/^(Oui|Ja)\b/);
  });
  it('nl : tableau 5.4, « ondergedompeld » est IPX8 et les « waterstralen » AD5 sont IPX5', () => {
    expect(officiel('nl')).toMatch(/AD7 overstroomde ruimten IPX7\nAD8 permanent ondergedompeld IPX8/);
    expect(reponseDe('nl', 'exterieur-ip')).not.toMatch(/ondergedompeld IPX7/);
    expect(reponseDe('nl', 'exterieur-ip')).not.toMatch(/waterstralen[^,]*IPX6/);
  });
  it('de : tableau 5.4, Spritzwasser est IPX4 et Strahlwasser IPX5', () => {
    expect(officiel('de')).toMatch(/AD4 Spritzwasser IPX4\nAD5 Strahlwasser IPX5/);
    expect(reponseDe('de', 'exterieur-ip')).not.toMatch(/[Ss]pritz\w* IPX5/);
  });
  it.each([
    ['fr', /tous les ans|chaque année|annuel|un an/],
    ['nl', /elk jaar|jaarlijks|ieder jaar/],
    ['de', /jährlich|jedes Jahr/],
  ] as const)('%s : un chantier ou une zone explosible est contrôlé tous les ans (6.5.2)', (l, attendu) => {
    expect(reponseDe(l, 'visite-25-ans')).toMatch(attendu);
  });
  it.each(LANGUES)('%s : chauffage noyé dans une paroi, différentiel de 100 mA au plus (4.2.4.3.b)', (l) => {
    expect(reponseDe(l, 'diff-300-autres')).toMatch(/100 mA/);
  });
  it.each([
    ['fr', /commande/],
    ['nl', /stuur|bediening/],
    ['de', /Steuer/],
  ] as const)('%s : jaune ou vert permis en commande sous 1,5 mm² (5.1.6.2)', (l, attendu) => {
    expect(reponseDe(l, 'vert-jaune')).toMatch(attendu);
  });
  it.each([
    ['fr', /fourreau.*(couverture|armé)|(couverture|armé).*fourreau/],
    ['nl', /(koker|buis).*(afdek|gewapend|pantser)|(afdek|gewapend|pantser).*(koker|buis)/],
    ['de', /(rohr|Hülle).*([Aa]bdeck|[Aa]bgedeckt|bewehr|Bewehr)|([Aa]bdeck|[Aa]bgedeckt|bewehr|Bewehr).*(rohr|Hülle)/],
  ] as const)('%s : un câble enterré est protégé même à 0,60 m (5.2.9.2.a)', (l, attendu) => {
    expect(reponseDe(l, 'cable-enterre')).toMatch(attendu);
  });
  it.each([
    ['fr', /habitation|domestique/],
    ['nl', /woning|huishoudelijk/],
    ['de', /Wohnung|Haushalt/],
  ] as const)('%s : les règles des installations domestiques le disent (4.2.4.3, 5.3.5.2.b)', (l, attendu) => {
    for (const id of ['prises-max', 'diff-30-circuits', 'diff-300-autres', 'diff-tete']) expect.soft(reponseDe(l, id), id).toMatch(attendu);
  });
});

describe('Questions neuves', () => {
  let poser: (l: L, q: string) => Promise<Reponse>;
  beforeAll(async () => {
    ort.env.wasm.numThreads = 1;
    const dossier = path.join('public', 'ia');
    const liste = json<{ morceaux: string[] }>(path.join(dossier, 'modele.json'));
    const modele = Buffer.concat(liste.morceaux.map((x) => fs.readFileSync(path.join(dossier, x))));
    const lire = (f: string) => json<object>(path.join(dossier, f));
    const session = await ort.InferenceSession.create(modele);
    const e = creerEncodeur(session, new Tokenizer(lire('tokenizer.json'), lire('tokenizer_config.json')), ort.Tensor, 128);
    const m = MODELES_IA.petit;
    const savoirs = new Map<L, Savoir>();
    poser = async (l, q) => {
      if (!savoirs.has(l)) {
        const b = fs.readFileSync(`public/rgie/ia-${l}.bin`);
        const i = lireIndexIa(b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer);
        savoirs.set(l, preparerSavoir(livre[l], fiches[l]!, m, i));
      }
      return repondre(savoirs.get(l)!, q, await e.vecteur(m.question + q));
    };
  }, 60000);

  it.each(['merken van de kringen verplicht', 'zekeringen merken', 'mag ik de kringen merken met letters'])(
    'nl : « %s » parle du repérage, pas d’une marque (3.1.3.1)',
    async (q) => {
      expect((await poser('nl', q)).genre).not.toBe('hors');
    },
  );
  it('fr : le double tarif est réglé par le Livre 1, ce n’est pas une question de prix', async () => {
    expect(officiel('fr')).toMatch(/circuits dont l’énergie est soumise à des tarifs différents sont groupés sur des panneaux distincts/);
    expect((await poser('fr', 'compteur double tarif, faut il deux tableaux séparés')).genre).not.toBe('hors');
  });
  it.each(['câble de terre pour 63A', 'câble de terre compteur 63 A', 'fil de la terre 40 ampères'])(
    'fr : « %s » : pas 6 ou 10 mm² donnés comme réponse sûre, le conducteur de terre a 16 mm² au moins (5.4.2.2)',
    async (q) => {
      const r = await poser('fr', q);
      expect([r.genre, r.fiches[0]?.fiche.id]).not.toEqual(['sure', 'calibre']);
    },
  );
  it('fr : garder le rapport de contrôle : pas la réponse sur la fréquence des contrôles', async () => {
    const r = await poser('fr', 'garder le rapport de contrôle combien d’années');
    expect([r.genre, r.fiches[0]?.fiche.id]).not.toEqual(['sure', 'visite-25-ans']);
  });
  it('fr : ancien différentiel de 25 A : la réponse parle du différentiel, pas seulement de l’interrupteur (8.2.1, 2)', async () => {
    const r = await poser('fr', 'différentiel de 25 A ancienne maison on peut le laisser');
    if (r.genre === 'sure') expect(r.fiches[0]!.fiche.r).toMatch(/différentiel/);
  });
  it.each([
    ['fr', 'section du câble pour 20 a 25 mètres de long'],
    ['fr', 'câble de 5 a 10 mètres quelle section'],
    ['fr', 'câble enterré entre 60 a 80 cm'],
    ['nl', 'doorsnede kabel 5 a 10 meter'],
  ] as const)('%s : « %s » : une longueur n’est pas un courant', (l, q) => {
    expect(reponseCalibre(l, q)).toEqual([]);
  });
});

describe('Numéro d’article tapé', () => {
  it.each([
    ['nl', 'artikel 4.2.3.3', '4.2.3.3'],
    ['de', 'Artikel 5.3.5.2 b', '5.3.5.2.b'],
    ['fr', 'article 5.3.5.2.b.', '5.3.5.2.b'],
  ] as const)('%s : « %s » va droit à l’article', (l, q, n) => {
    expect(articleTape(livre[l], q)?.n).toBe(n);
  });
});
