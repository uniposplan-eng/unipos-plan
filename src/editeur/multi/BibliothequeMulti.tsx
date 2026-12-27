// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Onglet Multifilaire : les symboles à gauche, par groupe, avec leur nom et une recherche.

import { useMemo, useState } from 'react';
import { t } from '../../langues';
import { BIBLIOTHEQUE, nomEntree, proprietesDEntree, type Entree } from '../../multi/bibliotheque';
import { symboleLibre } from '../../multi/catalogue';
import { MONTAGES } from '../../multi/montages';
import { ajouterMontage, lacherOutil, prendre, useMulti } from './etat-multi';

/** Sans accents ni majuscules, pour la recherche. */
const nu = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

function Dessin({ e }: { e: Entree }) {
  const d = useMemo(() => {
    const s = symboleLibre(e.type)!;
    return s.dessiner({ ...s.defauts, ...proprietesDEntree(e, t) });
  }, [e]);
  const { x, y, l, h } = d.boite;
  // Même échelle pour tous, sauf les grands, qui rapetissent pour tenir.
  const [w2, h2] = [Math.max(l + 2, 18), Math.max(h + 2, 12)];
  return (
    <svg viewBox={`${x + l / 2 - w2 / 2} ${y + h / 2 - h2 / 2} ${w2} ${h2}`} aria-hidden>
      <g dangerouslySetInnerHTML={{ __html: d.svg }} />
      {d.textes.map((x2, i) => (
        <text key={i} x={x2.x} y={x2.y} fontSize={x2.taille ?? 2} textAnchor={x2.ancre} fontWeight={x2.gras ? 700 : undefined}>
          {x2.t}
        </text>
      ))}
    </svg>
  );
}

export function BibliothequeMulti() {
  const { outil } = useMulti();
  const [cherche, setCherche] = useState('');
  const [seul, setSeul] = useState('');
  const groupes = useMemo(() => {
    const mots = nu(cherche).split(/\s+/).filter(Boolean);
    const vus = BIBLIOTHEQUE.filter((s) => {
      // Une recherche regarde partout, quel que soit le groupe montré.
      if (!mots.length) return !seul || s.groupe === seul;
      const tout = nu([s.nom, nomEntree(s, t), s.groupe, t(s.groupe), s.mots].join(' '));
      return mots.every((m) => tout.includes(m));
    });
    const r = new Map<string, Entree[]>();
    for (const s of vus) r.set(s.groupe, [...(r.get(s.groupe) ?? []), s]);
    return [...r];
  }, [cherche, seul]);
  const montages = MONTAGES.filter((x) => {
    if (!cherche.trim() && seul && seul !== 'montages') return false;
    const tout = nu(`${x.nom} ${t(x.nom)} ${t('Montages tout faits')}`);
    return nu(cherche)
      .split(/\s+/)
      .every((mot) => tout.includes(mot));
  });
  const cle = (type: string, p: object | undefined) => JSON.stringify([type, p ?? {}]);
  const pris = outil.genre === 'poser' ? cle(outil.element.type, outil.element.p) : null;
  const estPris = (s: Entree) => pris === cle(s.type, proprietesDEntree(s, t));
  const prendreEntree = (s: Entree) => {
    const p = proprietesDEntree(s, t);
    prendre(s.type, p ? { p } : {});
  };
  return (
    <aside className="biblio-multi" aria-label={t('Symboles')}>
      <input
        type="search"
        className="palette-recherche"
        placeholder={t('Rechercher un symbole')}
        aria-label={t('Rechercher un symbole')}
        value={cherche}
        onChange={(e) => setCherche(e.target.value)}
        onKeyDown={(e) => {
          // Entrée : prend le premier trouvé.
          const s = groupes[0]?.[1][0];
          if (e.key === 'Enter' && cherche && s) {
            prendreEntree(s);
            e.currentTarget.blur();
          }
        }}
      />
      {!cherche.trim() && (
        <select className="biblio-multi-groupe" value={seul} aria-label={t('Montrer')} onChange={(e) => setSeul(e.target.value)}>
          <option value="">{t('Tous les symboles')}</option>
          {[...new Set(BIBLIOTHEQUE.map((s) => s.groupe))].map((g) => (
            <option key={g} value={g}>
              {t(g)}
            </option>
          ))}
          <option value="montages">{t('Montages tout faits')}</option>
        </select>
      )}
      <div className="biblio-multi-liste">
        {groupes.map(([groupe, liste]) => (
          <section key={groupe}>
            <h3>{t(groupe)}</h3>
            <div className="biblio-multi-grille">
              {liste.map((s) => (
                <button
                  key={s.cle}
                  type="button"
                  aria-pressed={estPris(s)}
                  title={nomEntree(s, t)}
                  onClick={() => (estPris(s) ? lacherOutil() : prendreEntree(s))}
                >
                  <Dessin e={s} />
                  <span>{nomEntree(s, t)}</span>
                </button>
              ))}
            </div>
          </section>
        ))}
        {montages.length > 0 && (
          <section>
            <h3>{t('Montages tout faits')}</h3>
            <div className="biblio-multi-montages">
              {montages.map((x) => (
                <button
                  key={x.cle}
                  type="button"
                  title={t('Ajoute le montage complet, à modifier comme vous voulez')}
                  onClick={() => ajouterMontage(x)}
                >
                  {t(x.nom)}
                </button>
              ))}
            </div>
          </section>
        )}
        {!groupes.length && !montages.length && <p className="aide">{t('Aucun symbole trouvé.')}</p>}
      </div>
    </aside>
  );
}

export const nomSymbole = (type: string): string => t(symboleLibre(type)?.nom ?? '');
