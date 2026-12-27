// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Formulaire des options d'un symbole, construit à partir de leur description (« champs ») :
// case à cocher, liste, nombre ou texte libre avec des valeurs courantes proposées.
// Sert aussi au panneau des propriétés du schéma (textes traduits : voir src/langues).

import { useEffect, useRef, useState } from 'react';
import { formatValeur, lireValeur } from '../modele/format';
import { champsVisibles, type Champ, type MorceauTexte } from '../symboles/types';
import { SuggestionsGroupees } from '../editeur/SuggestionsGroupees';
import { t } from '../langues';
import { useListeEmpilee } from '../editeur/liste-empilee';

type Valeurs = Record<string, unknown>;

/** Texte affiché pour une valeur (une inscription peut contenir des indices, ex. M₂). */
function enTexte(v: unknown): string {
  if (typeof v === 'string') return v;
  if (Array.isArray(v)) return (v as MorceauTexte[]).map((m) => m.texte).join('');
  return '';
}

function Suggestions({ valeurs, choisir }: { valeurs: readonly string[]; choisir: (v: string) => void }) {
  return (
    <span className="suggestions">
      {valeurs.map((v) => (
        <button key={v} type="button" onClick={() => choisir(t(v))}>
          {t(v).replace(/\n/g, ' / ')}
        </button>
      ))}
    </span>
  );
}

/** Lecture d'une valeur tapée ; peut être remplacée (ex. pouvoir de coupure en ampères → kA). */
export type Lecteur = (cle: string, texte: string) => unknown;

/**
 * Case où ce qui est tapé reste tel quel pendant la frappe (vide, espace, virgule, chiffre commencé) et n'est
 * remis en forme qu'en la quittant ou avec Entrée.
 */
function ChampFrappe({
  id,
  nom,
  texteDe,
  nombre,
  lire,
}: {
  id: string;
  nom: string;
  texteDe: string;
  nombre?: { min: number; max: number };
  lire: (texte: string, fini: boolean) => void;
}) {
  const [frappe, setFrappe] = useState<string | null>(null);
  const finir = () => {
    if (frappe !== null) lire(frappe, true);
    setFrappe(null);
  };
  return (
    <label className="option" htmlFor={id}>
      <span>{t(nom)}</span>
      <input
        id={id}
        type={nombre ? 'number' : 'text'}
        min={nombre?.min}
        max={nombre?.max}
        value={frappe ?? texteDe}
        onChange={(e) => {
          setFrappe(e.target.value);
          lire(e.target.value, false);
        }}
        onBlur={finir}
        onKeyDown={(e) => e.key === 'Enter' && finir()}
      />
    </label>
  );
}

/**
 * Valeur avec liste de valeurs courantes ET saisie libre : la valeur tapée est validée par
 * Entrée ou en quittant la case ; un clic sur une valeur courante la choisit aussitôt.
 */
function ChampValeur({
  champ,
  valeur,
  modifier,
  lire,
}: {
  champ: Champ<Valeurs> & { type: 'valeur' };
  valeur: unknown;
  modifier: (v: unknown) => void;
  lire?: Lecteur;
}) {
  const id = `option-${champ.cle}`;
  const [texte, setTexte] = useState(formatValeur(valeur));
  useEffect(() => setTexte(formatValeur(valeur)), [valeur]);
  const valider = (tape: string) => {
    const lu = lire ? lire(champ.cle, tape) : lireValeur(tape, champ.nombre === true);
    if (formatValeur(lu) !== formatValeur(valeur) || typeof lu !== typeof valeur) modifier(lu);
  };
  return (
    <div className="option">
      <label htmlFor={id}>{t(champ.nom)}</label>
      <span className="option-valeur">
        <input
          id={id}
          type="text"
          value={texte}
          onChange={(e) => setTexte(e.target.value)}
          onBlur={() => valider(texte)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') valider(texte);
            if (e.key === 'Escape') setTexte(formatValeur(valeur));
          }}
        />
        {champ.unite && <span className="unite">{t(champ.unite)}</span>}
      </span>
      <span className="suggestions">
        {champ.suggestions.map((v) => (
          <button
            key={String(v)}
            type="button"
            className={
              formatValeur(v) === formatValeur(valeur) || (typeof v === 'string' && v && t(v) === formatValeur(valeur))
                ? 'choisie'
                : undefined
            }
            onClick={() => modifier(typeof v === 'string' && v ? t(v) : v)}
          >
            {formatValeur(v) === '' ? t('(vide)') : typeof v === 'string' ? t(v) : formatValeur(v)}
          </button>
        ))}
      </span>
    </div>
  );
}

/** Liste de choix : passe sous son nom si le choix affiché n'y tient pas (liste-empilee.ts). */
function ChampChoix({
  champ,
  valeur,
  modifier,
  id,
}: {
  champ: Extract<Champ<Valeurs>, { type: 'choix' }>;
  valeur: unknown;
  modifier: (v: unknown) => void;
  id: string;
}) {
  const liste = useRef<HTMLSelectElement>(null);
  const index = champ.choix.findIndex((c) => c.valeur === valeur);
  // Valeur absente de la liste : la liste montre son premier choix.
  const montre = champ.choix[index >= 0 ? index : 0];
  useListeEmpilee(liste, montre ? t(montre.nom) : '');
  return (
    <label className="option" htmlFor={id}>
      <span>{t(champ.nom)}</span>
      <select ref={liste} id={id} value={String(index)} onChange={(e) => modifier(champ.choix[Number(e.target.value)]!.valeur)}>
        {champ.choix.map((c, i) => (
          <option key={String(c.valeur)} value={i}>
            {t(c.nom)}
          </option>
        ))}
      </select>
    </label>
  );
}

function Controle({
  champ,
  valeur,
  modifier,
  lire,
}: {
  champ: Champ<Valeurs>;
  valeur: unknown;
  modifier: (v: unknown) => void;
  lire?: Lecteur;
}) {
  const id = `option-${champ.cle}`;
  switch (champ.type) {
    case 'valeur':
      return <ChampValeur champ={champ} valeur={valeur} modifier={modifier} lire={lire} />;
    case 'oui-non':
      return (
        <label className="option option-case" htmlFor={id}>
          <input id={id} type="checkbox" checked={valeur === true} onChange={(e) => modifier(e.target.checked)} />
          {t(champ.nom)}
        </label>
      );
    case 'choix':
      return <ChampChoix champ={champ} valeur={valeur} modifier={modifier} id={id} />;
    case 'nombre':
      return (
        <ChampFrappe
          id={id}
          nom={champ.nom}
          nombre={{ min: champ.min, max: champ.max }}
          texteDe={typeof valeur === 'number' ? String(valeur) : ''}
          lire={(s, fini) => {
            const n = Number(s);
            if (s.trim() === '' || !Number.isFinite(n)) return;
            // Hors des bornes en cours de frappe : on attend la suite ; en quittant la case, la borne la plus proche.
            const borne = Math.min(champ.max, Math.max(champ.min, n));
            if (borne === n || fini) modifier(borne);
          }}
        />
      );
    case 'texte':
      return (
        <div className="option">
          <label htmlFor={id}>{t(champ.nom)}</label>
          {champ.lignes ? (
            <textarea
              id={id}
              rows={Math.min(6, Math.max(2, enTexte(valeur).split('\n').length))}
              value={enTexte(valeur)}
              onChange={(e) => modifier(e.target.value)}
            />
          ) : (
            <input id={id} type="text" value={enTexte(valeur)} onChange={(e) => modifier(e.target.value)} />
          )}
          {champ.suggestions && champ.suggestions.length > 0 && <Suggestions valeurs={champ.suggestions} choisir={modifier} />}
          {champ.groupes && (
            <details className="suggestions-repliees">
              <summary>{t('Choisir dans la liste')}</summary>
              <SuggestionsGroupees groupes={champ.groupes} valeur={enTexte(valeur)} choisir={(v) => modifier(v)} />
            </details>
          )}
        </div>
      );
    case 'plusieurs': {
      const cochees = Array.isArray(valeur) ? valeur : [];
      return (
        <fieldset className="option">
          <legend>{t(champ.nom)}</legend>
          {champ.choix.map((c) => (
            <label key={String(c.valeur)} className="option-case">
              <input
                type="checkbox"
                checked={cochees.includes(c.valeur)}
                onChange={(e) => {
                  const suivantes = e.target.checked ? [...cochees, c.valeur] : cochees.filter((v) => v !== c.valeur);
                  // On garde l'ordre de la liste, qui est l'ordre du dessin.
                  modifier(champ.choix.map((x) => x.valeur).filter((v) => suivantes.includes(v)));
                }}
              />
              {t(c.nom)}
            </label>
          ))}
        </fieldset>
      );
    }
    case 'liste-textes':
      return (
        <ChampFrappe
          id={id}
          nom={champ.nom}
          texteDe={Array.isArray(valeur) ? valeur.join(', ') : ''}
          lire={(s) =>
            modifier(
              s
                .split(',')
                .map((x) => x.trim())
                .filter((x) => x !== ''),
            )
          }
        />
      );
  }
}

const vide = (v: unknown) => v === undefined || v === null || v === '' || v === false || (Array.isArray(v) && v.length === 0);

/** Deux valeurs sont-elles les mêmes (« 16 » et 16, vide et absent comptent pour pareil) ? */
function pareil(a: unknown, b: unknown): boolean {
  if (vide(a) && vide(b)) return true;
  return (
    JSON.stringify(a ?? null) === JSON.stringify(b ?? null) || (a !== undefined && b !== undefined && formatValeur(a) === formatValeur(b))
  );
}

/**
 * Formulaire des options. Avec `defauts`, une valeur différente de sa valeur par défaut est
 * écrite en gras (comme dans la grille des propriétés de Trikker).
 */
export function FormulaireOptions({
  champs,
  valeurs,
  modifier,
  lire,
  defauts,
}: {
  champs: readonly Champ<Valeurs>[];
  valeurs: Valeurs;
  modifier: (cle: string, valeur: unknown) => void;
  lire?: Lecteur;
  defauts?: Valeurs;
}) {
  if (champs.length === 0) return <p className="sans-option">{t('Ce symbole n’a pas d’option.')}</p>;
  return (
    <div className="formulaire-options">
      {champsVisibles(champs, valeurs).map((champ) => (
        <div key={champ.cle} className={`champ${defauts && !pareil(valeurs[champ.cle], defauts[champ.cle]) ? ' modifiee' : ''}`}>
          <Controle champ={champ} valeur={valeurs[champ.cle]} modifier={(v) => modifier(champ.cle, v)} lire={lire} />
        </div>
      ))}
    </div>
  );
}
