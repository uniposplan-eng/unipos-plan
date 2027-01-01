// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Onglet « Schéma multifilaire » : d'abord son installation, tirée de l'unifilaire (demande du 28/12/2026) ; le dessin
// libre, pour un montage à part, est à un bouton de là. Sans disjoncteur dans l'unifilaire, le dessin libre tout de suite.

import { useMemo, useState } from 'react';
import type { Noeud } from '../../modele/types';
import { changerOnglet, useEditeur } from '../etat';
import { VueMultifilaire } from '../VueMultifilaire';
import { OngletMulti } from './OngletMulti';

/** Un dossier neuf a déjà son compteur et son différentiel, mais rien à montrer : aucun disjoncteur ni fusible. */
const aDesCircuits = (n: Noeud): boolean => n.type === 'disjoncteur' || n.type === 'fusible' || n.enfants.some(aDesCircuits);

/** Dossier où le dessin libre a été choisi : gardé quand on change d'onglet et qu'on revient. */
let libreVu: number | null = null;

export function OngletMultifilaire() {
  const ouvertures = useEditeur((e) => e.ouvertures);
  const schema = useEditeur((e) => e.document.schema);
  const circuits = useMemo(() => aDesCircuits(schema), [schema]);
  const [libre, setLibre] = useState(libreVu);
  const choisir = (v: number | null) => {
    libreVu = v;
    setLibre(v);
  };
  if (circuits && libre !== ouvertures) return <VueMultifilaire fermer={() => changerOnglet('schema')} libre={() => choisir(ouvertures)} />;
  return <OngletMulti installation={circuits ? () => choisir(null) : undefined} />;
}
