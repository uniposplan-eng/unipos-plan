// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Onglet Multifilaire : les montages tout faits, rangés par famille, chacun avec son dessin et ce qu'il fait.

import { X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { langueCourante, t } from '../../langues';
import { FACONS, FAMILLES, feuillesDuMontage, MONTAGES, type Famille, type Montage } from '../../multi/montages';
import type { Facon } from '../../multi/montage-dessin';
import { apercuSvg } from '../../multi/rendu';
import { ajouterMontage } from './etat-multi';
import { contient } from './recherche';

const dessins = new Map<string, string>();
/** Son dessin en petit : fait une fois, gardé (il change avec la langue). */
function dessinDe(x: Montage, facon: Facon, alaTerre: boolean): string {
  const cle = `${langueCourante()} ${x.cle} ${x.deuxFacons ? facon : ''} ${alaTerre ? 'terre' : ''}`;
  const deja = dessins.get(cle);
  if (deja) return deja;
  const m = { feuilles: feuillesDuMontage({ feuilles: [] }, x, facon, alaTerre) };
  const svg = apercuSvg(m, m.feuilles[0]!);
  dessins.set(cle, svg);
  return svg;
}

/** Le choix reste celui de la dernière fois. */
const CLE_FACON = 'unipos-multi-facon';
function faconGardee(): Facon {
  try {
    return window.localStorage.getItem(CLE_FACON) === 'boite' ? 'boite' : 'direct';
  } catch {
    return 'direct';
  }
}

function Carte({ x, facon, fermer }: { x: Montage; facon: Facon; fermer?: () => void }) {
  // Jamais cochée d'office : c'est l'étude de la machine qui le dit.
  const [alaTerre, setAlaTerre] = useState(false);
  const svg = useMemo(() => dessinDe(x, facon, alaTerre), [x, facon, alaTerre]);
  const carte = (
    <button
      type="button"
      className="carte-montage"
      onClick={() => {
        ajouterMontage(x, facon, alaTerre);
        fermer?.();
      }}
    >
      <span className="carte-montage-dessin" dangerouslySetInnerHTML={{ __html: svg }} />
      <strong>{t(x.nom)}</strong>
      <span className="aide">{t((alaTerre && x.aideALaTerre) || x.aide)}</span>
    </button>
  );
  if (!x.aideALaTerre) return carte;
  return (
    <div className="carte-montage-et-choix">
      {carte}
      <label className="case">
        <input type="checkbox" checked={alaTerre} onChange={(e) => setAlaTerre(e.target.checked)} />
        {t('Relier le 0 V à la terre')}
      </label>
    </div>
  );
}

export function GalerieMontages({ fermer }: { fermer?: () => void }) {
  const [cherche, setCherche] = useState('');
  const [famille, setFamille] = useState<Famille | ''>('');
  const [facon, setFacon] = useState(faconGardee);
  const choisirFacon = (k: Facon) => {
    setFacon(k);
    try {
      window.localStorage.setItem(CLE_FACON, k);
    } catch {
      // Rangement refusé par le navigateur : le choix vaut pour cette fois.
    }
  };
  const vus = MONTAGES.filter(
    (x) => (cherche.trim() || !famille || x.famille === famille) && contient(cherche, [x.nom, t(x.nom), t(x.aide), t(FAMILLES[x.famille])]),
  );
  return (
    <div className="galerie-montages">
      <div className="galerie-montages-choix">
        <input
          type="search"
          className="palette-recherche"
          placeholder={t('Rechercher un montage')}
          aria-label={t('Rechercher un montage')}
          value={cherche}
          onChange={(e) => setCherche(e.target.value)}
        />
        {(['', ...Object.keys(FAMILLES)] as (Famille | '')[]).map((k) => (
          <button
            key={k}
            type="button"
            className="bouton"
            aria-pressed={!cherche.trim() && famille === k}
            onClick={() => {
              setFamille(k);
              setCherche('');
            }}
          >
            {k ? t(FAMILLES[k]) : t('Tout')}
          </button>
        ))}
      </div>
      {vus.some((x) => x.deuxFacons) && (
        <div className="galerie-montages-choix" role="group" aria-label={t('Neutre et terre des circuits commandés')}>
          <span className="aide">{t('Neutre et terre des circuits commandés')}</span>
          {(['direct', 'boite'] as const).map((k) => (
            <button
              key={k}
              type="button"
              className="bouton"
              aria-pressed={facon === k}
              title={t(FACONS[k].aide)}
              onClick={() => choisirFacon(k)}
            >
              {t(FACONS[k].nom)}
            </button>
          ))}
        </div>
      )}
      <div className="galerie-montages-liste">
        {(Object.keys(FAMILLES) as Famille[]).map((k) => {
          const liste = vus.filter((x) => x.famille === k);
          return (
            liste.length > 0 && (
              <section key={k}>
                <h3>{t(FAMILLES[k])}</h3>
                <div className="galerie-montages-grille">
                  {liste.map((x) => (
                    <Carte key={x.cle} x={x} facon={facon} fermer={fermer} />
                  ))}
                </div>
              </section>
            )
          );
        })}
        {!vus.length && <p className="aide">{t('Aucun montage trouvé.')}</p>}
      </div>
    </div>
  );
}

export function FenetreMontages({ fermer }: { fermer: () => void }) {
  useEffect(() => {
    const touche = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      fermer();
    };
    window.addEventListener('keydown', touche, true);
    return () => window.removeEventListener('keydown', touche, true);
  }, [fermer]);
  return (
    <div className="fenetre-fond" onMouseDown={(e) => e.target === e.currentTarget && fermer()}>
      <div className="fenetre fenetre-montages" role="dialog" aria-modal="true" aria-label={t('Montages tout faits')}>
        <header>
          <h2>{t('Montages tout faits')}</h2>
          <button type="button" className="icone" aria-label={t('Fermer')} title={t('Fermer — Échap')} onClick={fermer}>
            <X size={18} />
          </button>
        </header>
        <p className="aide fenetre-montages-aide">
          {t('Un clic ajoute le montage sur sa feuille, tout relié. Vous le modifiez ensuite comme vous voulez.')}
        </p>
        <GalerieMontages fermer={fermer} />
      </div>
    </div>
  );
}
