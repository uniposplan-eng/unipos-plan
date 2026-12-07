// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Lettres des circuits de la domotique, à changer d'un geste (demande de l'utilisateur du
// 23/11/2026) : la domotique créée sur A et B est peut-être sur G et F dans l'installation ; on
// tape la lettre voulue, qui devient la « lettre imposée » du disjoncteur.

import { useMemo, useState } from 'react';
import { modifierPropriete } from '../editeur/actions';
import { useEditeur } from '../editeur/etat';
import { lettresEnDouble, lireLettreCircuit, numeroter } from '../modele/numerotation';
import { trouver } from '../modele/arbre';
import { circuitsDomotiqueSchema } from './domotique-plan';
import { domotiqueDuSchema } from './raccorder';
import { t } from '../langues';

/** Lettre sans la marque du tableau (« 2/B » → « B ») : c'est elle qu'on impose. */
export const sansMarque = (l: string) => l.slice(l.lastIndexOf('/') + 1);

/** Une case pour la lettre d'un circuit : validée en quittant la case ou par Entrée. */
export function ChampLettre({ nom, lettre, changer }: { nom: string; lettre: string; changer: (l: string) => void }) {
  // null : rien en cours de frappe, la case montre la lettre du schéma. Sinon une case vidée puis
  // quittée aussitôt reprenait l'ancienne lettre (essai du 24/11/2026).
  const [texte, setTexte] = useState<string | null>(null);
  const valider = () => {
    if (texte === null) return;
    const v = lireLettreCircuit(texte);
    setTexte(null);
    if (v !== lettre) changer(v);
  };
  return (
    <label className="champ-lettre">
      <span>{nom}</span>
      <input
        value={texte ?? lettre}
        maxLength={2}
        size={2}
        inputMode="text"
        autoCapitalize="characters"
        aria-label={t('Lettre du circuit : {nom}', { nom })}
        onChange={(e) => setTexte(e.target.value.toUpperCase())}
        onBlur={valider}
        onKeyDown={(e) => {
          if (e.key === 'Enter') valider();
          e.stopPropagation();
        }}
      />
    </label>
  );
}

/** Avertissement si deux circuits ont la même lettre. */
export function LettresEnDouble({ doubles }: { doubles: readonly string[] }) {
  if (!doubles.length) return null;
  return <p className="aide avertissement">{t('Deux circuits ont la même lettre : {lettres}.', { lettres: doubles.join(', ') })}</p>;
}

/** Les lettres des circuits de la domotique déjà dans le schéma (fenêtre flottante). */
export function LettresDuSchema() {
  const schema = useEditeur((e) => e.document.schema);
  const circuits = useMemo(() => {
    const ids = circuitsDomotiqueSchema(schema);
    const { sorties, bus } = domotiqueDuSchema(schema);
    // Lettre de chaque disjoncteur, même en double (circuitsExistants n'en garde qu'un par lettre).
    const reperes = numeroter(schema);
    const carte = ids.some((id) => !sorties.some((c) => c.protectionId === id) && !bus.some((c) => c.protectionId === id));
    // Module « Alimentation » seul, lignes bouton → télérupteur → lampe (24/11/2026).
    const alimentation = (id: string) =>
      trouver(schema, id)
        ?.noeud.enfants.find((e) => e.type === 'cable')
        ?.enfants.some((e) => e.type === 'module' && e.proprietes.nom === 'Alimentation');
    return ids.map((id) => ({
      id,
      lettre: reperes.get(id)?.circuit ?? '',
      nom: bus.some((c) => c.protectionId === id)
        ? t('Bus')
        : sorties.some((c) => c.protectionId === id)
          ? carte
            ? t('Lampes')
            : alimentation(id)
              ? t('Alimentation et lampes')
              : t('Carte et lampes')
          : t('Carte'),
    }));
  }, [schema]);
  const doubles = useMemo(() => lettresEnDouble(schema), [schema]);
  if (!circuits.length) return null;
  return (
    <div className="lettres-domotique" role="group" aria-label={t('Lettres des circuits')}>
      <span>{t('Lettres :')}</span>
      {circuits.map((c) => (
        <ChampLettre key={c.id} nom={c.nom} lettre={sansMarque(c.lettre)} changer={(l) => modifierPropriete(c.id, 'lettreFixe', l)} />
      ))}
      <LettresEnDouble doubles={doubles.filter((l) => circuits.some((c) => c.lettre === l))} />
    </div>
  );
}
