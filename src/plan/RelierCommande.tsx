// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// « Relier » : dire quel interrupteur commande quelle lampe avant de connaître le circuit (sa demande du
// 22/12/2026). La bande du haut guide les touchers ; les mêmes gestes existent pour les symboles choisis,
// dans le panneau de droite et dans la petite fenêtre du circuit. Voir relier-commande.ts.

import { useEffect, useMemo } from 'react';
import { Link2, Unlink } from 'lucide-react';
import { useEditeur } from '../editeur/etat';
import { choixARelier, commandeEnCours, commencerRelation, delier, finirRelation, relierEnsemble, useEtatPlan } from './etat-plan';
import { numerosCommandes } from './relier-commande';
import { couleurCommande } from './symboles-plan';
import { t } from '../langues';

export function BandeRelation() {
  const relation = useEtatPlan((e) => e.relation);
  const document = useEditeur((e) => e.document);
  useEffect(() => {
    if (!relation) return;
    const touche = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopImmediatePropagation();
      finirRelation();
    };
    addEventListener('keydown', touche, true);
    return () => removeEventListener('keydown', touche, true);
  }, [relation]);
  if (!relation) return null;
  const membres = commandeEnCours(document);
  const numero = membres.length ? numerosCommandes(document.plan.libres).get(membres[0]!) : undefined;
  return (
    <div className="bande-liaison bande-relation" role="status">
      <Link2 size={18} aria-hidden="true" />
      <span>
        {numero && (
          <strong className="pastille-commande" style={{ background: couleurCommande(numero) }}>
            ?{numero}
          </strong>
        )}{' '}
        {!membres.length
          ? t('Touchez un interrupteur, puis la ou les lampes qu’il commande.')
          : membres.length === 1
            ? t('Touchez maintenant ce qui va avec : lampe, deuxième va-et-vient, volet…')
            : t('Reliés. Touchez ses autres lampes, ou l’interrupteur suivant.')}
      </span>
      {membres.length > 1 && (
        <button type="button" className="bouton" onClick={() => commencerRelation()}>
          {t('Suivant')}
        </button>
      )}
      <button type="button" className="bouton bouton-principal" onClick={finirRelation}>
        {t('Terminé')}
      </button>
    </div>
  );
}

/** Pour les symboles choisis : les relier entre eux, en choisir d'autres, ou les délier. */
export function RelierCommande({ apres, compact = false }: { apres?: () => void; compact?: boolean }) {
  const selection = useEtatPlan((e) => e.selection);
  const page = useEtatPlan((e) => e.page);
  const relation = useEtatPlan((e) => e.relation);
  const document = useEditeur((e) => e.document);
  const c = useMemo(() => choixARelier(document, selection), [document, selection, page]); // eslint-disable-line react-hooks/exhaustive-deps
  if (relation || !c.ids.length) return null;
  const plusieurs = c.ids.length > 1;
  return (
    <div className={compact ? 'ajouter-a' : 'proprietes-actions'} role="group" aria-label={t('Ce qui se commande ensemble')}>
      {plusieurs && !c.ensemble && (
        <button
          type="button"
          onClick={() => {
            relierEnsemble(c.ids);
            apres?.();
          }}
          title={t('Même commande, même couleur : ils iront ensemble dans le circuit')}
        >
          <Link2 size={16} /> {t('Relier ensemble')}
        </button>
      )}
      {!plusieurs && (
        <button
          type="button"
          onClick={() => {
            commencerRelation(c.ids[0]);
            apres?.();
          }}
          title={t('Toucher ensuite l’interrupteur ou les lampes qui vont avec : même couleur sur le plan')}
        >
          <Link2 size={16} /> {t('Relier à…')}
        </button>
      )}
      {c.relies && (
        <button
          type="button"
          onClick={() => {
            delier(c.ids);
            apres?.();
          }}
        >
          <Unlink size={16} /> {t('Délier')}
        </button>
      )}
    </div>
  );
}
