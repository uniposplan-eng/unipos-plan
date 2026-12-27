// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Le moteur de l'IA du RGIE : ouvre un modèle et transforme un texte en nombres. Il tourne à part de la fenêtre
// (« worker », ia-ouvrier.ts) : le programme reste utilisable pendant le calcul, et fermer cet ouvrier rend la
// mémoire. onnxruntime-web (WebAssembly) sur un seul fil : le programme n'est pas « isolé » comme l'exigent plusieurs.

import { creerEncodeur, type Encodeur } from './ia';

export interface Ouverture {
  modele: Uint8Array<ArrayBuffer>;
  decoupeur: object;
  config: object;
  /** Adresse complète du dossier où se trouve le moteur (public/ia). */
  dossier: string;
}

export async function ouvrirMoteur({ modele, decoupeur, config, dossier }: Ouverture): Promise<Encodeur> {
  const [ort, { Tokenizer }] = await Promise.all([import('onnxruntime-web/wasm'), import('@huggingface/tokenizers')]);
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.proxy = false;
  ort.env.wasm.wasmPaths = dossier;
  const session = await ort.InferenceSession.create(modele, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
  return creerEncodeur(session, new Tokenizer(decoupeur, config), ort.Tensor, 128);
}
