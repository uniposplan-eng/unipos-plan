// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Petite fenêtre qui s'ouvre quand on clique sur une valeur dans le schéma (ex. « 16 » d'un
// disjoncteur) : valeurs courantes en un clic, ou n'importe quelle autre valeur tapée.

import { useEffect, useRef, useState } from 'react';
import { trouver } from '../modele/arbre';
import { formatValeur } from '../modele/format';
import { proprietesCompletes, typeElement } from '../modele/elements';
import type { Noeud } from '../modele/types';
import { modifierPropriete } from './actions';
import { champDe, lecteurPour } from './champs-communs';
import { SuggestionsGroupees } from './SuggestionsGroupees';
import { t } from '../langues';

export interface ValeurOuverte {
  noeud: string;
  cle: string;
  x: number;
  y: number;
}

export function EditeurValeur({ ouverte, racine, fermer }: { ouverte: ValeurOuverte; racine: Noeud; fermer: () => void }) {
  const noeud = trouver(racine, ouverte.noeud)?.noeud;
  const type = noeud ? typeElement(noeud.type) : undefined;
  const champ = type ? champDe(type, ouverte.cle) : undefined;
  const valeur = noeud && type ? proprietesCompletes(type, noeud.proprietes)[ouverte.cle] : undefined;
  const [texte, setTexte] = useState(formatValeur(valeur));
  const saisie = useRef<HTMLInputElement>(null);
  useEffect(() => saisie.current?.select(), []);

  if (!noeud || !type || !champ) return null;
  const choisir = (v: unknown) => {
    modifierPropriete(noeud.id, ouverte.cle, v);
    fermer();
  };
  const valider = () => choisir(lecteurPour(type)(ouverte.cle, texte));

  // Position : sous le pointeur, sans sortir de la fenêtre.
  // Avec des listes rangées par groupes (nom du circuit) : plus large, et défilante si besoin.
  const groupes = champ.type === 'texte' && !!champ.groupes;
  const largeur = groupes ? 440 : 280;
  const left = Math.max(10, Math.min(ouverte.x - 20, window.innerWidth - largeur - 12));
  const top = groupes
    ? Math.max(10, Math.min(ouverte.y + 14, window.innerHeight - 560))
    : Math.min(ouverte.y + 14, window.innerHeight - 260);

  let contenu;
  if (champ.type === 'oui-non') {
    contenu = (
      <div className="editeur-choix">
        <button type="button" className={valeur === true ? 'choisie' : undefined} onClick={() => choisir(true)}>
          {t('Oui')}
        </button>
        <button type="button" className={valeur === false ? 'choisie' : undefined} onClick={() => choisir(false)}>
          {t('Non')}
        </button>
      </div>
    );
  } else if (champ.type === 'choix') {
    contenu = (
      <div className="editeur-choix editeur-liste">
        {champ.choix.map((c) => (
          <button
            key={String(c.valeur)}
            type="button"
            className={c.valeur === valeur ? 'choisie' : undefined}
            onClick={() => choisir(c.valeur)}
          >
            {t(c.nom)}
          </button>
        ))}
      </div>
    );
  } else {
    // Valeurs proposées dans la langue choisie (elles sont écrites telles quelles dans le dossier).
    const suggestions = (champ.type === 'valeur' ? champ.suggestions : champ.type === 'texte' ? (champ.suggestions ?? []) : []).map((s) =>
      typeof s === 'string' ? t(s) : s,
    );
    contenu = (
      <>
        <div className="editeur-saisie">
          <input
            ref={saisie}
            value={texte}
            onChange={(e) => setTexte(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') valider();
              if (e.key === 'Escape') fermer();
            }}
            aria-label={t(champ.nom)}
          />
          {champ.type === 'valeur' && champ.unite && <span className="unite">{champ.unite}</span>}
          <button type="button" onClick={valider}>
            OK
          </button>
        </div>
        {suggestions.length > 0 && (
          <div className="suggestions">
            {suggestions.map((s) => (
              <button
                key={String(s)}
                type="button"
                className={formatValeur(s) === formatValeur(valeur) ? 'choisie' : undefined}
                onClick={() => choisir(s)}
              >
                {formatValeur(s) === '' ? '(vide)' : formatValeur(s)}
              </button>
            ))}
          </div>
        )}
        {champ.type === 'texte' && champ.groupes && (
          <SuggestionsGroupees
            groupes={champ.groupes}
            valeur={texte}
            choisir={(v, garder) => {
              if (!garder) return choisir(v);
              setTexte(v);
              modifierPropriete(noeud.id, ouverte.cle, v);
            }}
          />
        )}
        <p className="editeur-note">{t('Vous pouvez taper n’importe quelle valeur.')}</p>
      </>
    );
  }

  return (
    <div className="voile-editeur" onPointerDown={fermer}>
      <div
        className="editeur-valeur"
        style={{ left, top, width: largeur, ...(groupes && { maxHeight: window.innerHeight - top - 10, overflowY: 'auto' }) }}
        onPointerDown={(e) => e.stopPropagation()}
        role="dialog"
        aria-label={t(champ.nom)}
      >
        <h3>{t(champ.nom)}</h3>
        {contenu}
      </div>
    </div>
  );
}
