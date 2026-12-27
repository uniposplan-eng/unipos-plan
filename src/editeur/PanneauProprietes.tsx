// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Panneau des propriétés (à droite du schéma) : grille des propriétés de l'élément choisi,
// rangée en groupes repliables (Circuit, caractéristiques du type, Mise en page, Domotique),
// deux colonnes nom | valeur, valeur différente du défaut en gras, champs calculés grisés.

import { useState, type ReactNode } from 'react';
import { ChevronDown, ChevronRight, ChevronUp, Trash2 } from 'lucide-react';
import { FormulaireOptions } from '../atelier/FormulaireOptions';
import { trouver } from '../modele/arbre';
import { adressesDe } from '../schema/disposition';
import { estProtection, proprietesCompletes, typeElement } from '../modele/elements';
import type { Repere } from '../modele/numerotation';
import type { Noeud } from '../modele/types';
import { deplacerSelection, modifierPropriete, supprimerSelection } from './actions';
import { CHAMPS_ANCIEN, CHAMPS_CIRCUIT, CHAMPS_DOMOTIQUE, CHAMPS_MISE_EN_PAGE, TYPES_ANCIEN, lecteurPour } from './champs-communs';
import { modifierSchema, selectionner, type Selection } from './etat';
import { basculerCommande, ciblesDomotique, commandesDomotique, estCommande, rangerSousBoutons, sontLies } from './commande-domotique';
import { nomEntree, type ElementPalette } from './bibliotheque';
import { t, tx } from '../langues';

/**
 * Groupes ouverts ou refermés par l'utilisateur : ils le restent d'une sélection à l'autre. Le
 * groupe « Domotique » est fermé au départ, les autres ouverts.
 */
const groupesBascules = new Set<string>();

function Groupe({ nom, children, ouvertDOffice }: { nom: string; children: ReactNode; ouvertDOffice?: boolean }) {
  const parDefaut = ouvertDOffice || nom !== t('Domotique');
  const [ouvert, setOuvert] = useState(parDefaut !== groupesBascules.has(nom));
  return (
    <section className="grille-groupe">
      <button
        type="button"
        className="grille-titre"
        aria-expanded={ouvert}
        onClick={() => {
          if (groupesBascules.has(nom)) groupesBascules.delete(nom);
          else groupesBascules.add(nom);
          setOuvert(!ouvert);
        }}
      >
        <ChevronRight size={14} className="grille-chevron" />
        {nom}
      </button>
      {ouvert && <div className="grille">{children}</div>}
    </section>
  );
}

/** Ligne calculée par le programme (lettre du circuit, numéro du point) : grisée, non modifiable. */
function LigneLecture({ nom, valeur }: { nom: string; valeur: string }) {
  return (
    <div className="option lecture-seule">
      <span>{nom}</span>
      <output aria-label={nom}>{valeur}</output>
    </div>
  );
}

interface Props {
  racine: Noeud;
  selection: Selection | null;
  reperes: Map<string, Repere>;
  outil: ElementPalette | null;
  /** Remarques de la vérification RGIE (on montre celles de l'élément choisi). */
}

export function PanneauProprietes({ racine, selection, reperes, outil }: Props) {
  if (outil) {
    return (
      <aside className="proprietes">
        <h2>{t('Placer : {nom}', { nom: nomEntree(outil) })}</h2>
        <p className="aide">
          {tx('Cliquez sur un {point} du schéma pour placer l’élément. Vous pouvez en placer plusieurs à la suite.', {
            point: <span className="pastille-orange">{t('point orange')}</span>,
          })}
        </p>
        <p className="aide">
          {tx('Pour arrêter : touche {echap}, ou cliquez à nouveau sur l’élément dans la bibliothèque.', {
            echap: <kbd>{t('Échap')}</kbd>,
          })}
        </p>
      </aside>
    );
  }
  const pos = selection ? trouver(racine, selection.id) : null;
  const noeud = pos?.noeud;
  const type = noeud ? typeElement(noeud.type) : undefined;
  if (!noeud || !type || !pos) {
    return (
      <aside className="proprietes">
        <h2>{t('Propriétés')}</h2>
        <p className="aide">{t('Choisissez un élément dans la bibliothèque à gauche, puis cliquez sur un point orange du schéma.')}</p>
        <p className="aide">
          {t('Cliquez sur un symbole pour voir et modifier ses caractéristiques. Un deuxième clic sélectionne toute la branche qui suit.')}
        </p>
        <p className="aide">
          {t(
            'Astuce : cliquez directement sur une valeur écrite dans le schéma (par exemple « 16 » à côté d’un disjoncteur) pour la changer.',
          )}
        </p>
      </aside>
    );
  }
  const repere = reperes.get(noeud.id);
  const valeurs = proprietesCompletes(type, noeud.proprietes);
  const defauts = proprietesCompletes(type, {});
  const protection = estProtection(type, noeud.proprietes);
  const freres = pos.parent?.enfants.length ?? 1;
  const modifier = (cle: string, v: unknown) => modifierPropriete(noeud.id, cle, v);

  // Une clé par symbole sur chaque formulaire : un appui long sur un autre symbole change la sélection sans quitter
  // la case, et ce qui y était tapé passait à cet autre symbole (25/12/2026).
  return (
    <aside className="proprietes">
      <h2>{t(type.nom)}</h2>
      <p className="repere">
        {repere?.circuit && (
          <span className="badge-circuit">
            {repere.numero
              ? t('Circuit {circuit}, point {numero}', { circuit: repere.circuit, numero: repere.numero })
              : t('Circuit {circuit}', { circuit: repere.circuit })}
          </span>
        )}
        {selection?.branche && <span className="badge-branche">{t('Branche entière sélectionnée')}</span>}
      </p>
      <div className="proprietes-actions">
        <button type="button" onClick={() => deplacerSelection(-1)} disabled={pos.index === 0} title={t('Avancer d’une place (Ctrl + ←)')}>
          <ChevronUp size={16} /> {t('Avancer')}
        </button>
        <button
          type="button"
          onClick={() => deplacerSelection(1)}
          disabled={pos.index >= freres - 1}
          title={t('Reculer d’une place (Ctrl + →)')}
        >
          <ChevronDown size={16} /> {t('Reculer')}
        </button>
        <button type="button" className="danger" onClick={supprimerSelection} title={t('Supprimer (touche Suppr)')}>
          <Trash2 size={16} /> {t('Supprimer')}
        </button>
      </div>
      {noeud.enfants.length > 0 && !selection?.branche && (
        <button type="button" className="lien" onClick={() => selectionner({ id: noeud.id, branche: true })}>
          {t('Sélectionner toute la branche qui suit')}
        </button>
      )}
      <Groupe nom={t('Circuit')}>
        <LigneLecture nom={t('Circuit')} valeur={repere?.circuit ?? '—'} />
        {repere?.numero !== undefined && <LigneLecture nom={t('Point')} valeur={String(repere.numero)} />}
        {protection && (
          <FormulaireOptions
            key={`CHAMPS_CIRCUIT-${noeud.id}`}
            champs={CHAMPS_CIRCUIT}
            valeurs={noeud.proprietes}
            modifier={modifier}
            defauts={{}}
          />
        )}
      </Groupe>
      <Groupe nom={t(type.nom)}>
        <FormulaireOptions
          key={`type.champs-${noeud.id}`}
          champs={type.champs}
          valeurs={valeurs}
          modifier={modifier}
          lire={lecteurPour(type)}
          defauts={defauts}
        />
      </Groupe>
      {/* Cases « Partie ancienne » / « ancien RGIE » retirées du panneau (demande de l'utilisateur du
          30/10/2026, avec le bouton de vérification caché) ; montrées seulement si l'une est déjà
          cochée dans un dossier, pour pouvoir la décocher. */}
      {TYPES_ANCIEN.includes(noeud.type) && CHAMPS_ANCIEN.some((c) => noeud.proprietes[c.cle] === true) && (
        <Groupe nom={t('Installation existante')}>
          <FormulaireOptions
            key={`CHAMPS_ANCIEN-${noeud.id}`}
            champs={CHAMPS_ANCIEN}
            valeurs={noeud.proprietes}
            modifier={modifier}
            defauts={{}}
          />
          <p className="aide">
            {t(
              'Mention « partie ancienne » sur le schéma (RGIE 3.1.2.1) et dérogations de l’article 8.2.1, pour cet élément et tout ce qui le suit.',
            )}
          </p>
        </Groupe>
      )}
      {protection && (
        <Groupe nom={t('Mise en page')}>
          <FormulaireOptions
            key={`CHAMPS_MISE_EN_PAGE-${noeud.id}`}
            champs={CHAMPS_MISE_EN_PAGE}
            valeurs={noeud.proprietes}
            modifier={modifier}
            defauts={{}}
          />
        </Groupe>
      )}
      <Domotique racine={racine} noeud={noeud} reperes={reperes} modifier={modifier} />
    </aside>
  );
}

/**
 * Groupe « Domotique » : pour un bouton, « Ce bouton commande : » (cases à cocher) ; pour un relais
 * ou une lampe derrière le module, « Commandé par : ». Les adresses X1, X2… sont écrites par le
 * programme ; le réglage à la main reste dessous, replié (essai du 22/11/2026).
 */
function Domotique({
  racine,
  noeud,
  reperes,
  modifier,
}: {
  racine: Noeud;
  noeud: Noeud;
  reperes: Map<string, Repere>;
  modifier: (cle: string, v: unknown) => void;
}) {
  const commande = estCommande(noeud);
  const cibles = ciblesDomotique(racine, reperes);
  const estCible = cibles.some((c) => c.id === noeud.id);
  const liste = commande ? cibles : estCible ? commandesDomotique(racine, reperes) : [];
  const basculer = (autre: string) =>
    modifierSchema((r) => {
      const a = trouver(r, autre)?.noeud;
      const n = trouver(r, noeud.id)?.noeud;
      if (!a || !n) return r;
      return rangerSousBoutons(commande ? basculerCommande(r, n, a) : basculerCommande(r, a, n));
    });
  return (
    // Ouvert d'office pour un bouton, ou une lampe déjà reliée ou derrière un module (depuis le 3/12/2026,
    // toutes les lampes peuvent être commandées : le groupe ouvert partout prenait trop de place).
    <Groupe
      nom={t('Domotique')}
      ouvertDOffice={
        commande || (estCible && (adressesDe(noeud).length > 0 || !!trouver(racine, noeud.id)?.ancetres.some((a) => a.type === 'module')))
      }
    >
      {(commande || estCible) && (
        <div className="liste-commande">
          <p className="aide">{commande ? t('Ce bouton commande :') : t('Commandé par :')}</p>
          {liste.length === 0 && (
            <p className="aide">
              {commande
                ? t('Rien à commander pour l’instant : posez d’abord les relais ou les lampes derrière le module.')
                : t('Aucun bouton pour l’instant : posez d’abord les boutons-poussoirs.')}
            </p>
          )}
          {liste.map((c) => {
            const autre = trouver(racine, c.id)?.noeud;
            const coche = !!autre && sontLies(noeud, autre);
            return (
              <label key={c.id} className="case-commande">
                <input type="checkbox" checked={coche} onChange={() => basculer(c.id)} />
                {c.texte}
              </label>
            );
          })}
        </div>
      )}
      <details className="reglage-main">
        <summary>{t('Adresses à la main')}</summary>
        <FormulaireOptions
          key={`CHAMPS_DOMOTIQUE-${noeud.id}`}
          champs={CHAMPS_DOMOTIQUE}
          valeurs={noeud.proprietes}
          modifier={modifier}
          defauts={{}}
        />
      </details>
    </Groupe>
  );
}
