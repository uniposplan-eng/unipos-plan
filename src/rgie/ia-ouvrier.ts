// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Ouvrier de l'IA du RGIE : reçoit le modèle, puis des textes ; rend leurs nombres (src/rgie/ia-moteur.ts).

import type { Encodeur } from './ia';
import { ouvrirMoteur, type Ouverture } from './ia-moteur';

export type Demande = { n: number; ouvrir: Ouverture } | { n: number; texte: string };
export type Retour = { n: number; vecteur?: Float32Array; erreur?: string };

const ici = self as unknown as { onmessage: ((e: MessageEvent<Demande>) => void) | null; postMessage(r: Retour): void };
let moteur: Promise<Encodeur> | null = null;
ici.onmessage = ({ data }) => {
  void (async () => {
    try {
      if ('ouvrir' in data) {
        moteur = ouvrirMoteur(data.ouvrir);
        await moteur;
        ici.postMessage({ n: data.n });
      } else ici.postMessage({ n: data.n, vecteur: await (await moteur!).vecteur(data.texte) });
    } catch (e) {
      ici.postMessage({ n: data.n, erreur: e instanceof Error ? e.message : String(e) });
    }
  })();
};
