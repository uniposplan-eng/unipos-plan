// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Question posée à la pose d'une deuxième centrale d'un même système (demande de l'auteur du
// 16/12/2026) : y a-t-il une liaison avec l'autre centrale, et avec quel câble ? La réponse se
// change ensuite dans les propriétés de la centrale (« Liaison avec l'autre centrale »). « Plus
// tard » laisse « À préciser » : le métré le rappelle.
import { useEffect } from 'react';
import { t } from '../langues';
import { lireEtat } from '../editeur/etat';
import { remplacerLibre } from './etat-plan';
import type { LiaisonCentrale } from '../symboles/catalogue/alarme';

// liste-a-traduire (affichée avec t())
const REPONSES: readonly (readonly [LiaisonCentrale, string])[] = [
  ['aucune', 'Aucune liaison'],
  ['alarme', 'Câble alarme'],
  ['utp', 'Câble UTP'],
  ['alarme-utp', 'Câble alarme et câble UTP'],
];

export function FenetreLiaisonCentrale({ id, fermer }: { id: string; fermer: () => void }) {
  useEffect(() => {
    const echap = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      fermer();
    };
    window.addEventListener('keydown', echap, true);
    return () => window.removeEventListener('keydown', echap, true);
  }, [fermer]);
  const repondre = (liaison: LiaisonCentrale) => {
    const n = lireEtat().document.plan.libres.find((x) => x.id === id);
    if (n) remplacerLibre({ ...n, proprietes: { ...n.proprietes, liaison } });
    fermer();
  };
  return (
    <div className="fenetre-fond">
      <div
        className="fenetre fenetre-questions fenetre-liaison-centrale"
        role="dialog"
        aria-modal="true"
        aria-label={t('Liaison entre les centrales')}
      >
        <header>
          <h2>{t('Liaison entre les centrales')}</h2>
        </header>
        <p className="reprise-texte">
          {t(
            'Y a-t-il une liaison entre cette centrale et la centrale déjà posée ? Si oui, avec quel câble ? Vous pourrez le changer plus tard dans les propriétés de la centrale.',
          )}
        </p>
        <footer>
          <button type="button" className="bouton" onClick={fermer}>
            {t('Plus tard')}
          </button>
          {REPONSES.map(([v, nom]) => (
            <button key={v} type="button" className={v === 'alarme-utp' ? 'bouton bouton-principal' : 'bouton'} onClick={() => repondre(v)}>
              {t(nom)}
            </button>
          ))}
        </footer>
      </div>
    </div>
  );
}
