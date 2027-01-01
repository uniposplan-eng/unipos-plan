// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// En haut du tiroir « Prises » du plan : la prise voulue, avec les mêmes choix que dans le schéma
// (nombre, terre, protection enfant, hermétique), au lieu d'une longue liste où il en manquait
// toujours une (sa demande du 22/12/2026).

import { useMemo, useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import { creerNoeud } from '../modele/document';
import { t } from '../langues';
import { choisirPose, useEtatPlan } from './etat-plan';
import { NOMBRE_PRISES_MAX, poseePrise, PRISE_COMPOSEE_DEPART, type PriseComposee } from './raccorder';
import { iconeNoeud } from './symboles-plan';

/** Dernière prise composée : retrouvée en rouvrant le tiroir (il se referme à chaque pose). */
let derniere: PriseComposee = PRISE_COMPOSEE_DEPART;

export function ComposerPrise({ prendre }: { prendre: () => void }) {
  const pose = useEtatPlan((e) => e.pose);
  const [choix, setChoix] = useState(derniere);
  const icone = useMemo(() => {
    const { type, proprietes } = poseePrise(choix);
    return iconeNoeud(creerNoeud(type, proprietes));
  }, [choix]);
  const enMain = pose?.genre === 'libre' && pose.id.startsWith('prise-composee:');
  const tenir = (c: PriseComposee) => {
    prendre();
    choisirPose({ genre: 'libre', ...poseePrise(c) });
  };
  const changer = (c: Partial<PriseComposee>) => {
    derniere = { ...choix, ...c };
    setChoix(derniere);
    // Prise déjà en main : elle change tout de suite.
    if (enMain) tenir(derniere);
  };
  const cases: readonly (readonly ['terre' | 'enfant' | 'semiEtanche', string])[] = [
    ['terre', t('Avec terre')],
    ['enfant', t('Protection enfant')],
    ['semiEtanche', t('Hermétique')],
  ];
  return (
    <section className="composer-prise" aria-label={t('Composer une prise')}>
      <h4>{t('Composer une prise')}</h4>
      <div className="composer-prise-nombre" role="group" aria-label={t('Nombre de prises')}>
        <span>{t('Nombre de prises')}</span>
        <button
          type="button"
          disabled={choix.nombre <= 1}
          onClick={() => changer({ nombre: choix.nombre - 1 })}
          aria-label={t('Une prise de moins')}
        >
          <Minus size={16} />
        </button>
        <output>{choix.nombre}</output>
        <button
          type="button"
          disabled={choix.nombre >= NOMBRE_PRISES_MAX}
          onClick={() => changer({ nombre: choix.nombre + 1 })}
          aria-label={t('Une prise de plus')}
        >
          <Plus size={16} />
        </button>
      </div>
      {cases.map(([cle, nom]) => (
        <label key={cle} className="option-case">
          <input type="checkbox" checked={choix[cle]} onChange={(e) => changer({ [cle]: e.target.checked })} />
          {nom}
        </label>
      ))}
      <button type="button" className={`composer-prise-poser${enMain ? ' choisi' : ''}`} onClick={() => tenir(choix)}>
        <span className="palette-apercu" dangerouslySetInnerHTML={{ __html: icone }} />
        {t('Poser cette prise')}
      </button>
    </section>
  );
}
