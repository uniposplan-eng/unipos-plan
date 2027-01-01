// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Onglet Multifilaire : les symboles à gauche. D'abord le réseau (mono, tri, tétra), puis des tiroirs fermés, un par
// sorte (différentiels, disjoncteurs…), demandés le 28/12/2026 ; une recherche regarde partout.

import { ChevronDown, ChevronRight, LayoutGrid } from 'lucide-react';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { t } from '../../langues';
import {
  BIBLIOTHEQUE,
  nomEntree,
  proprietesDEntree,
  RESEAUX,
  tiroirsDe,
  type Entree,
  type ReseauDeSymbole,
} from '../../multi/bibliotheque';
import { symboleLibre } from '../../multi/catalogue';
import { MONTAGES } from '../../multi/montages';
import { ajouterMontage, lacherOutil, prendre, useMulti } from './etat-multi';
import { FenetreMontages } from './GalerieMontages';
import { contient } from './recherche';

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

const CLE_RECENTS = 'unipos-plan.multi-recents';
/** Les derniers symboles pris, le plus récent en tête ; gardés sur l'appareil. */
function lireRecents(): string[] {
  try {
    const v: unknown = JSON.parse(window.localStorage.getItem(CLE_RECENTS) ?? '[]');
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

/** Gardés tant que le programme est ouvert : on revient d'un autre onglet, rien n'a bougé. */
let reseauVu: ReseauDeSymbole | undefined;
let tiroirVu: string | null = tiroirsDe(BIBLIOTHEQUE)[0]!.nom;
const ORDRE: readonly ReseauDeSymbole[] = ['mono', 'tri', 'tetra'];

export function BibliothequeMulti() {
  const { outil } = useMulti();
  const [cherche, setCherche] = useState('');
  const [reseau, setReseau] = useState(reseauVu);
  const [ouvert, setOuvert] = useState(tiroirVu);
  const [galerie, setGalerie] = useState(false);
  const recherche = cherche.trim();
  const tiroirs = useMemo(
    () =>
      recherche
        ? // Une recherche regarde partout, quel que soit le réseau choisi.
          tiroirsDe(
            BIBLIOTHEQUE.filter((s) =>
              contient(recherche, [
                s.nom,
                nomEntree(s, t),
                s.groupe,
                t(s.groupe),
                s.tiroir,
                t(s.tiroir),
                s.mots,
                ...s.reseaux.flatMap((r) => [RESEAUX[r].nom, t(RESEAUX[r].nom)]),
              ]),
            ),
          )
        : tiroirsDe(BIBLIOTHEQUE, reseau),
    [recherche, reseau],
  );
  const changerReseau = (r?: ReseauDeSymbole) => setReseau((reseauVu = r));
  // Un tiroir qu'on ouvre se montre : celui du dessus se referme, et la liste remonte.
  const liste = useRef<HTMLDivElement>(null);
  const auDebut = useRef(true);
  useLayoutEffect(() => {
    if (auDebut.current) {
      auDebut.current = false;
      return;
    }
    const [l, s] = [liste.current, liste.current?.querySelector<HTMLElement>('.biblio-multi-tiroir.ouvert')];
    if (!l || !s) return;
    const haut = s.getBoundingClientRect().top - l.getBoundingClientRect().top + l.scrollTop;
    const bas = haut + s.offsetHeight - l.clientHeight;
    if (haut < l.scrollTop) l.scrollTop = haut;
    else if (bas > l.scrollTop) l.scrollTop = Math.min(haut, bas);
  }, [ouvert]);
  const basculer = (nom: string) => setOuvert((tiroirVu = ouvert === nom ? null : nom));
  // Sans recherche : la galerie, avec leurs dessins, s'ouvre par son bouton.
  const montages = recherche ? MONTAGES.filter((x) => contient(cherche, [x.nom, t(x.nom), t('Montages tout faits')])) : [];
  const cle = (type: string, p: object | undefined) => JSON.stringify([type, p ?? {}]);
  const pris = outil.genre === 'poser' ? cle(outil.element.type, outil.element.p) : null;
  const estPris = (s: Entree) => pris === cle(s.type, proprietesDEntree(s, t));
  const [recents, setRecents] = useState(lireRecents);
  const derniers = recherche ? [] : recents.flatMap((k) => BIBLIOTHEQUE.find((s) => s.cle === k) ?? []);
  const prendreEntree = (s: Entree, garder = true) => {
    // Pris dans les récents : l'ordre ne bouge pas sous la souris.
    if (garder) {
      const r = [s.cle, ...recents.filter((k) => k !== s.cle)].slice(0, 4);
      setRecents(r);
      try {
        window.localStorage.setItem(CLE_RECENTS, JSON.stringify(r));
      } catch {
        // Pas de place : la liste vit jusqu'à la fermeture.
      }
    }
    const p = proprietesDEntree(s, t);
    prendre(s.type, p ? { p } : {});
  };
  const unSymbole = (s: Entree, garder = true) => (
    <button
      key={s.cle}
      type="button"
      aria-pressed={estPris(s)}
      title={nomEntree(s, t)}
      onClick={() => (estPris(s) ? lacherOutil() : prendreEntree(s, garder))}
    >
      <Dessin e={s} />
      <span>{nomEntree(s, t)}</span>
    </button>
  );
  /** Dans un tiroir : le mono, le triphasé, puis le triphasé avec neutre. Un titre seulement s'il y a un choix à faire. */
  const parReseau = (entrees: readonly Entree[]) => {
    const cases: [string, Entree[]][] = [
      ...ORDRE.map((r): [string, Entree[]] => [t(RESEAUX[r].nom), entrees.filter((s) => s.reseaux[0] === r)]),
      ['', entrees.filter((s) => !s.reseaux.length)],
    ];
    const pleines = cases.filter(([, l]) => l.length);
    return pleines.map(([nom, l]) => (
      <div key={nom}>
        {pleines.length > 1 && <h4>{nom || t('Tous réseaux')}</h4>}
        <div className="biblio-multi-grille">{l.map((s) => unSymbole(s))}</div>
      </div>
    ));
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
          const s = tiroirs[0]?.entrees[0];
          if (e.key === 'Enter' && cherche && s) {
            prendreEntree(s);
            e.currentTarget.blur();
          }
        }}
      />
      <button type="button" className="bouton biblio-multi-galerie" onClick={() => setGalerie(true)}>
        <LayoutGrid size={16} /> {t('Montages tout faits')}
      </button>
      {galerie && <FenetreMontages fermer={() => setGalerie(false)} />}
      {!recherche && (
        <div className="biblio-multi-reseau" role="group" aria-label={t('Réseau')}>
          <button type="button" aria-pressed={!reseau} onClick={() => changerReseau()}>
            {t('Tout')}
          </button>
          {ORDRE.map((r) => (
            <button key={r} type="button" aria-pressed={reseau === r} title={t(RESEAUX[r].aide)} onClick={() => changerReseau(r)}>
              {t(RESEAUX[r].nom)}
            </button>
          ))}
        </div>
      )}
      <div className="biblio-multi-liste" ref={liste}>
        {derniers.length > 0 && (
          <section className="biblio-multi-recents">
            <h3>{t('Derniers utilisés')}</h3>
            <div className="biblio-multi-grille">{derniers.map((s) => unSymbole(s, false))}</div>
          </section>
        )}
        {tiroirs.map(({ nom, entrees }) => {
          if (recherche)
            return (
              <section key={nom}>
                <h3>{t(nom)}</h3>
                <div className="biblio-multi-grille">{entrees.map((s) => unSymbole(s))}</div>
              </section>
            );
          const la = ouvert === nom;
          return (
            <section key={nom} className={`biblio-multi-tiroir${la ? ' ouvert' : ''}`}>
              <button type="button" className="biblio-multi-tete" data-tiroir={nom} aria-expanded={la} onClick={() => basculer(nom)}>
                <Dessin e={entrees[0]!} />
                <span>{t(nom)}</span>
                <small>{entrees.length}</small>
                {la ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
              </button>
              {la && parReseau(entrees)}
            </section>
          );
        })}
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
        {!tiroirs.length && !montages.length && <p className="aide">{t('Aucun symbole trouvé.')}</p>}
      </div>
    </aside>
  );
}

export const nomSymbole = (type: string): string => t(symboleLibre(type)?.nom ?? '');
