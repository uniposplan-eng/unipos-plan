// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Légende des symboles (onglet Extra) : tous les symboles qu'on peut poser, dessin et nom, rangés
// comme la bibliothèque, sans rien d'autre (demande de l'utilisateur du 30/10/2026 : l'atelier
// montrait des réglages, des détails techniques et des dessins introuvables dans la
// bibliothèque). L'atelier reste à l'adresse #/atelier pour les vérifications des dessins.

import { useMemo, useState } from 'react';
import { NOM_PRODUIT, VERSION } from '../config/produit';
import { groupesLegende } from './legende-symboles';
import { t } from '../langues';

const normaliser = (texte: string) => texte.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ß/g, 'ss');

export function Legende() {
  const [recherche, setRecherche] = useState('');
  const groupes = useMemo(groupesLegende, []);
  const mots = normaliser(recherche).split(/\s+/).filter(Boolean);
  const visibles = groupes
    .map((g) => ({ ...g, symboles: g.symboles.filter((s) => mots.every((m) => normaliser(s.nom).includes(m))) }))
    .filter((g) => g.symboles.length > 0);

  return (
    <div className="atelier legende">
      <header className="entete">
        <a className="marque" href="#/" title={t('Retour au programme')}>
          <img src="/icone.svg" alt="" width={28} height={28} />
          <span>{NOM_PRODUIT}</span>
        </a>
        <h1>{t('Légende des symboles')}</h1>
        <span className="version">v{VERSION}</span>
      </header>
      <div className="barre">
        <input
          type="search"
          className="recherche"
          placeholder={t('Rechercher (ex. : prise, va-et-vient, four)')}
          value={recherche}
          onChange={(e) => setRecherche(e.target.value)}
          aria-label={t('Rechercher un symbole')}
        />
      </div>
      <main className="contenu">
        {visibles.length === 0 && <p className="vide">{t('Aucun symbole ne correspond à la recherche.')}</p>}
        {visibles.map((g) => (
          <section key={g.nom} className="famille">
            <h2>{t(g.nom)}</h2>
            <div className="grille-cartes">
              {g.symboles.map((s, i) => (
                <div key={i} className="carte">
                  <div className="carte-dessin" dangerouslySetInnerHTML={{ __html: s.svg }} />
                  <span className="carte-nom">{t(s.nom)}</span>
                </div>
              ))}
            </div>
          </section>
        ))}
      </main>
    </div>
  );
}
