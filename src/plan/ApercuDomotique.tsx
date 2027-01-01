// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Vrai petit schéma unifilaire de la domotique, dessiné par le programme lui-même (essai demandé par
// l'utilisateur le 22/11/2026 : les petits dessins des réponses n'étaient pas parlants, « on dirait
// un jeu de fléchettes » ; il proposait de montrer un unifilaire dans une fenêtre). Pendant les
// questions : un exemple avec quelques boutons et lampes ; à la fin : ce qui sera vraiment ajouté.

import { useMemo } from 'react';
import { creerNoeud, nouveauDocument } from '../modele/document';
import { trouver } from '../modele/arbre';
import type { DomotiquePrevue } from '../modele/plan';
import type { DocumentUnipos, Noeud } from '../modele/types';
import { disposer } from '../schema/disposition';
import { dispositionVersSvg } from '../schema/rendu-svg';
import { circuitsDomotiqueSchema, construireDomotique, lettresDomotique } from './domotique-plan';
import { numeroter } from '../modele/numerotation';
import { t } from '../langues';

/** Exemple pour les questions : un bouton et sa lampe par disjoncteur de lampes (deux au moins). */
export function exempleDomotique(p: DomotiquePrevue): DocumentUnipos {
  const doc = nouveauDocument();
  const lampes = p.alimentation === 'un' ? 1 : p.circuitsLampes;
  const paires = Math.max(2, lampes);
  const libres: Noeud[] = [];
  for (let i = 1; i <= paires; i++) {
    const adresse = `X${i}`;
    libres.push(
      p.boutons === 'sans-fil'
        ? creerNoeud('unite-commande', { commandes: ['sans-fil'], base: 'aucune', aRaccorder: true, adresse })
        : creerNoeud('bouton-poussoir', { aRaccorder: true, adresse }),
      creerNoeud('point-lumineux', { aRaccorder: true, adresse, circuitDomotique: Math.min(i, lampes) }),
    );
  }
  return { ...doc, plan: { ...doc.plan, domotique: p, libres } };
}

/**
 * Schéma de la domotique dans son coffret : le chemin depuis le compteur jusqu'au différentiel qui la
 * reçoit, et sous lui seulement les circuits de la domotique, avec les lettres qu'ils auront vraiment.
 */
export function svgDomotique(doc: DocumentUnipos, sous?: string, sansLettres = false): string | null {
  const c = construireDomotique(doc, sous);
  if (!c?.circuits.length) return null;
  // Pendant la préparation sur le plan : « ? » à la place des lettres, choisies à la fin (26/11/2026),
  // et à la place de l'ampérage des disjoncteurs, rempli à l'inclusion dans le schéma (2/12/2026).
  const lettres = new Map(lettresDomotique(doc, sous).map((l, i) => [c.circuits[i]?.id, sansLettres ? '?' : l.lettre]));
  return svgCircuits(
    c.doc.schema,
    c.circuits.map((x) => x.id),
    lettres,
    sansLettres,
  );
}

/** La domotique déjà dans le schéma (ses circuits seulement), pour la petite fenêtre du plan. */
export function svgDomotiqueSchema(doc: DocumentUnipos): string | null {
  const ids = circuitsDomotiqueSchema(doc.schema);
  if (!ids.length) return null;
  const reperes = numeroter(doc.schema);
  return svgCircuits(doc.schema, ids, new Map(ids.map((id) => [id, reperes.get(id)?.circuit ?? ''])));
}

/**
 * Le chemin depuis le compteur jusqu'à ces circuits, et sous leurs parents seulement eux, avec les
 * lettres qu'ils ont dans le schéma complet.
 */
function svgCircuits(
  schema: Noeud,
  circuits: readonly string[],
  lettres: ReadonlyMap<string | undefined, string>,
  sansCalibre = false,
): string {
  const inconnu = sansCalibre ? { calibre: '?', courbe: '' } : {};
  const ids = new Set(circuits);
  const parents = new Set(circuits.map((id) => trouver(schema, id)?.parent?.id).filter(Boolean));
  const contient = (n: Noeud): boolean => parents.has(n.id) || n.enfants.some(contient);
  const garder = (n: Noeud): Noeud =>
    parents.has(n.id)
      ? {
          ...n,
          enfants: n.enfants
            .filter((e) => ids.has(e.id) || (contient(e) && e.id !== n.id))
            .map((e) =>
              ids.has(e.id) ? { ...e, proprietes: { ...e.proprietes, ...inconnu, lettreFixe: lettres.get(e.id) ?? '' } } : garder(e),
            ),
        }
      : { ...n, enfants: n.enfants.filter(contient).map(garder) };
  return dispositionVersSvg(disposer(garder(schema)), 3);
}

export function ApercuDomotique({
  doc,
  sous,
  titre,
  schema,
  sansLettres,
}: {
  doc: DocumentUnipos;
  sous?: string;
  titre?: string;
  schema?: boolean;
  sansLettres?: boolean;
}) {
  const svg = useMemo(() => {
    try {
      return schema ? svgDomotiqueSchema(doc) : svgDomotique(doc, sous, sansLettres);
    } catch {
      return null;
    }
  }, [doc, sous, schema, sansLettres]);
  if (!svg) return null;
  return (
    <figure className="apercu-domotique">
      <figcaption>{titre ?? t('Votre schéma unifilaire ressemblera à ceci')}</figcaption>
      <div className="apercu-domotique-dessin" dangerouslySetInnerHTML={{ __html: svg }} />
    </figure>
  );
}
