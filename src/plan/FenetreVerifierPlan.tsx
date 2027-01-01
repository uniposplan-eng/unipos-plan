// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Fenêtre du bouton « Vérifier » du plan : ce qui n'est pas encore dans le schéma, pas encore sur le
// plan, et ce qui est à vérifier dans le schéma. Elle se met à jour pendant qu'on corrige. Un clic
// sur une ligne choisit ses symboles sur le plan (et l'élément dans le schéma, visible en côte à côte).

import { useEffect, useMemo } from 'react';
import { CircleCheck, X } from 'lucide-react';
import { selectionner, useEditeur } from '../editeur/etat';
import { changerPage, selectionnerPlan } from './etat-plan';
import { nombreARecoller, recollerEtDire } from './recoller';
import { verifierPlan, type GenreRemarquePlan, type RemarquePlan } from './verifier-plan';
import { t } from '../langues';

// liste-a-traduire (affichée avec t())
const TITRES: Record<GenreRemarquePlan, string> = {
  'pas-dans-schema': 'Sur le plan, pas encore dans le schéma (repère « ? »)',
  'pas-sur-plan': 'Dans le schéma, pas encore sur le plan',
  'a-verifier': 'À vérifier dans le schéma',
};
// liste-a-traduire (affichée avec t())
const AIDES: Record<GenreRemarquePlan, string> = {
  'pas-dans-schema': 'Un clic les choisit tous : puis « Attribuer à un circuit », ou un clic sur un disjoncteur en côte à côte.',
  'pas-sur-plan': 'Choisissez-les dans la liste des circuits, à gauche, pour les poser.',
  'a-verifier': 'Peut-être voulu : seulement pour ne rien oublier.',
};
const GENRES: GenreRemarquePlan[] = ['pas-dans-schema', 'pas-sur-plan', 'a-verifier'];
/** Orange : pas fini ; neutre : peut-être voulu. */
const gravite = (g: GenreRemarquePlan) => (g === 'a-verifier' ? 'info' : 'attention');

function montrer(r: RemarquePlan) {
  if (r.noeud) selectionner({ id: r.noeud, branche: false });
  if (r.page !== undefined) {
    changerPage(r.page);
    selectionnerPlan(r.places);
  }
}

export function FenetreVerifierPlan({ fermer }: { fermer: () => void }) {
  const document = useEditeur((e) => e.document);
  const remarques = useMemo(() => verifierPlan(document), [document]);
  const aRecoller = useMemo(() => nombreARecoller(document), [document]);

  useEffect(() => {
    const echap = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      fermer();
    };
    window.addEventListener('keydown', echap, true);
    return () => window.removeEventListener('keydown', echap, true);
  }, [fermer]);

  return (
    <section className="fenetre-verification fenetre-verifier-plan" role="dialog" aria-label={t('Vérifier le plan et le schéma')}>
      <header>
        <h2>{t('Vérifier le plan et le schéma')}</h2>
        <button type="button" className="icone" aria-label={t('Fermer')} title={t('Fermer — Échap')} onClick={fermer}>
          <X size={18} />
        </button>
      </header>
      <div className="verification-corps">
        {remarques.length === 0 && (
          <p className="verification-aucune">
            <CircleCheck size={18} /> {t('Tout est posé sur le plan et dans le schéma.')}
          </p>
        )}
        {aRecoller > 0 && (
          <section className="verification-groupe verification-info">
            <h3>
              {t('À remettre bien contre leur mur')} ({aRecoller})
            </h3>
            <h4>
              {t(
                'Un clic les remet tous contre leur mur, sur toutes les pages ; les interrupteurs et les boutons gardent un petit écart, pour bien les voir. « Annuler » les remet comme avant.',
              )}
            </h4>
            <p>
              <button type="button" className="bouton" onClick={recollerEtDire}>
                {t('Recoller aux murs')}
              </button>
            </p>
          </section>
        )}
        {GENRES.map((g) => {
          const liste = remarques.filter((r) => r.genre === g);
          if (!liste.length) return null;
          return (
            <section key={g} className={`verification-groupe verification-${gravite(g)}`}>
              <h3>
                {t(TITRES[g])} ({liste.length})
              </h3>
              <h4>{t(AIDES[g])}</h4>
              <ul className="remarques">
                {liste.map((r, i) => (
                  <li key={i} className={`remarque remarque-${gravite(g)}`}>
                    <button
                      type="button"
                      disabled={r.page === undefined && !r.noeud}
                      title={r.page !== undefined ? t('Montrer sur le plan') : t('Montrer cet élément sur le schéma')}
                      onClick={() => montrer(r)}
                    >
                      <span className="remarque-texte">
                        <span className="remarque-message">{r.texte}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </section>
  );
}
