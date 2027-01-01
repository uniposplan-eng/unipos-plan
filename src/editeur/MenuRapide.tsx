// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Menu du clic droit sur un symbole du schéma : changer vite les réglages courants (nombre
// de prises, semi-étanche, type de socle…) et les actions (supprimer, avancer, reculer).

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { basculerCommande, ciblesDomotique, derriereUnModule, estCommande, rangerSousBoutons, sontLies } from './commande-domotique';
import { numeroter } from '../modele/numerotation';
import { commanderAvecRelais, commanderTelerupteurCoteBouton } from '../plan/domotique-plan';
import { cableSepare, cablerModule, choixCables, choixPoint, ponterDepuisAvant } from './cables-module';
import { BookPlus, ChevronDown, ChevronUp, Cpu, Trash2 } from 'lucide-react';
import { trouver, modifierProprietes } from '../modele/arbre';
import { formatValeur } from '../modele/format';
import { proprietesCompletes, typeElement } from '../modele/elements';
import type { Noeud } from '../modele/types';
import { champsVisibles, type Champ } from '../symboles/types';
import { deplacerSelection, modifierPropriete, supprimerSelection } from './actions';
import { lireEtat, modifierSchema, selectionner } from './etat';
import { ouvrirFenetreSymbole } from './FenetreMonSymbole';
import { t } from '../langues';

export interface MenuOuvert {
  noeud: string;
  x: number;
  y: number;
}

type ChampElement = Champ<Record<string, unknown>>;

/** Valeurs proposées en boutons pour un champ (rien pour les textes longs). */
function valeursRapides(champ: ChampElement): (string | number)[] {
  switch (champ.type) {
    case 'nombre': {
      const fin = Math.min(champ.max, champ.min + 5);
      return Array.from({ length: fin - champ.min + 1 }, (_, i) => champ.min + i);
    }
    case 'choix':
      return champ.choix.map((c) => c.valeur);
    case 'valeur':
      return champ.suggestions.slice(0, 12).map((s) => (typeof s === 'string' ? t(s) : s));
    // Textes proposés en entier (ex. la liste des appareils du carré blanc, demande du 25/10/2026).
    case 'texte':
      return champ.suggestions ? ['', ...champ.suggestions.map((s) => t(s))] : [];
    default:
      return [];
  }
}

function nomValeur(champ: ChampElement, v: string | number): string {
  if (champ.type === 'choix') {
    const nom = champ.choix.find((c) => c.valeur === v)?.nom;
    return nom ? t(nom) : String(v);
  }
  return formatValeur(v) === '' ? '(vide)' : formatValeur(v) + (champ.type === 'valeur' && champ.unite ? ` ${champ.unite}` : '');
}

/**
 * « Ce bouton commande : » au clic droit sur un bouton-poussoir, un détecteur… (sa façon du 3/12/2026 :
 * boutons sur un disjoncteur, lampes sur un autre, module ajouté à la main, puis A1 commande B1). Une
 * case cochée relie ; pour une lampe ou un moteur, le programme demande d'abord avec ou sans relais.
 */
function CommandeDomotique({ racine, noeud }: { racine: Noeud; noeud: Noeud }) {
  const [question, setQuestion] = useState<string | null>(null);
  // Replié d'office : dans un grand dossier, la liste de toutes les lampes est longue.
  const [ouvert, setOuvert] = useState(false);
  const cibles = useMemo(() => ciblesDomotique(racine, numeroter(racine)), [racine]);
  const liees = cibles.filter((c) => {
    const a = trouver(racine, c.id)?.noeud;
    return !!a && sontLies(noeud, a);
  }).length;
  // Sans télérupteur, télérupteur devant la lampe, ou juste après le bouton (5/12/2026). Derrière un module
  // (sa décision du 6/12/2026, comme Trikker) : les sorties du module sont des relais, pour les lampes, les
  // prises et les volets ; le choix est alors sans relais ou avec un relais devant ce qui est commandé.
  const relier = (id: string, avec: 'rien' | 'relais' | 'telerupteur' | 'cote-bouton') => {
    modifierSchema((r) => {
      const a = trouver(r, id)?.noeud;
      const n = trouver(r, noeud.id)?.noeud;
      if (!a || !n) return r;
      // Module seul : la lampe se range derrière le bouton qui la commande (rangerSousBoutons).
      if (avec === 'cote-bouton') return rangerSousBoutons(commanderTelerupteurCoteBouton(r, n.id, a.id));
      return rangerSousBoutons(avec === 'rien' ? basculerCommande(r, n, a) : commanderAvecRelais(r, n.id, a.id, avec));
    });
    setQuestion(null);
  };
  return (
    <section className="menu-domotique">
      <button type="button" className="menu-ligne" aria-expanded={ouvert} onClick={() => setOuvert(!ouvert)}>
        <Cpu size={15} />
        <span>
          {t('Domotique : ce bouton commande…')}
          {liees ? ` (${liees})` : ''}
        </span>
      </button>
      {ouvert && cibles.length === 0 && <p className="editeur-note">{t('Aucune lampe ni aucun moteur dans le schéma pour l’instant.')}</p>}
      {ouvert &&
        cibles.map((c) => {
          const autre = trouver(racine, c.id)?.noeud;
          const coche = !!autre && sontLies(noeud, autre);
          const module = derriereUnModule(racine, noeud.id) || derriereUnModule(racine, c.id);
          return (
            <div key={c.id} className="menu-commande">
              <label className="option-case">
                <input
                  type="checkbox"
                  checked={coche}
                  onChange={() => (coche || autre?.type === 'relais' ? relier(c.id, 'rien') : setQuestion(question === c.id ? null : c.id))}
                />
                {c.texte}
              </label>
              {question === c.id && (
                <div
                  className="suggestions"
                  role="group"
                  aria-label={module ? t('Relais pour {point}', { point: c.texte }) : t('Télérupteur pour {point}', { point: c.texte })}
                >
                  {module && (
                    <>
                      <button type="button" onClick={() => relier(c.id, 'relais')}>
                        {t('Avec un relais (sortie du module)')}
                      </button>
                      <button type="button" onClick={() => relier(c.id, 'rien')}>
                        {t('Sans relais')}
                      </button>
                    </>
                  )}
                  {!module && (
                    <>
                      <button type="button" onClick={() => relier(c.id, 'rien')}>
                        {t('Sans télérupteur')}
                      </button>
                      <button type="button" onClick={() => relier(c.id, 'telerupteur')}>
                        {t('Télérupteur côté lampe')}
                      </button>
                      <button type="button" onClick={() => relier(c.id, 'cote-bouton')}>
                        {t('Télérupteur côté bouton')}
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          );
        })}
    </section>
  );
}

/** Câble derrière un module : ponté d'un point au suivant, ou un par point depuis le module (5/12/2026). */
function ChoixCables({ racine, noeud, action }: { racine: Noeud; noeud: Noeud; action: (faire: () => void) => () => void }) {
  // Câbles derrière un module (ses demandes du 5/12/2026 au soir) : pour ce point, câble séparé depuis
  // le module ou ponté depuis le point d'avant (deux TGGF : rez-de-chaussée et étage) ; pour tout le
  // module, un câble par point (jamais tous pontés d'un coup). Sur le module, un câble ou un bouton, une lampe…
  const choix = choixCables(racine, noeud.id);
  // Sur un câble : les choix du point où il mène.
  const point = noeud.type === 'cable' ? noeud.enfants.find((e) => e.type !== 'cable' && e.type !== 'module') : noeud;
  const pourPoint = point ? choixPoint(racine, point.id) : null;
  if (!choix && !pourPoint) return null;
  return (
    <section>
      <h4>{t('Câbles depuis le module')}</h4>
      {pourPoint?.separer && point && (
        <button type="button" className="menu-ligne" onClick={action(() => modifierSchema((r) => cableSepare(r, point.id).racine))}>
          {t('Ce point : câble séparé depuis le module')}
        </button>
      )}
      {pourPoint?.ponter && point && (
        <button type="button" className="menu-ligne" onClick={action(() => modifierSchema((r) => ponterDepuisAvant(r, point.id)))}>
          {t('Ce point : ponté depuis le point d’avant')}
        </button>
      )}
      {choix && choix !== 'parPoint' && (
        <button type="button" className="menu-ligne" onClick={action(() => modifierSchema((r) => cablerModule(r, noeud.id, 'parPoint')))}>
          {t('Tous les points : un câble séparé chacun depuis le module')}
        </button>
      )}
      {/* Jamais « tous pontés d'un coup » (sa décision du 5/12/2026 au soir, « on ne fait jamais ça ») :
          une boucle se fait point par point, chacun repart du module ou est ponté depuis le point d'avant. */}
    </section>
  );
}

export function MenuRapide({
  ouvert,
  racine,
  fermer,
  actions,
}: {
  ouvert: MenuOuvert;
  racine: Noeud;
  fermer: () => void;
  /** Boutons à la place de Supprimer / Avancer / Reculer (menu ouvert depuis le plan). */
  actions?: ReactNode;
}) {
  // Écoute du clavier posée une seule fois : si elle était remplacée à chaque affichage, une
  // touche Échap qui fait redessiner l'éditeur pourrait arriver pendant le remplacement et être perdue.
  const ouvertA = useRef(Date.now());
  const fermerRef = useRef(fermer);
  fermerRef.current = fermer;
  useEffect(() => {
    const surTouche = (e: KeyboardEvent) => e.key === 'Escape' && fermerRef.current();
    window.addEventListener('keydown', surTouche);
    return () => window.removeEventListener('keydown', surTouche);
  }, []);

  // Hauteur réelle du menu, mesurée avant l'affichage : il est remonté s'il dépasserait en bas.
  const boite = useRef<HTMLDivElement>(null);
  const [hauteur, setHauteur] = useState(0);
  // Mesurée aussi quand le menu grandit (« Domotique : ce bouton commande… » déplié, longue liste de
  // lampes) : sinon le bas du menu sortait de la fenêtre, hors d'atteinte (exemple du 6/12/2026).
  useLayoutEffect(() => {
    const b = boite.current;
    if (!b) return;
    setHauteur(b.scrollHeight);
    if (typeof ResizeObserver === 'undefined') return;
    const o = new ResizeObserver(() => setHauteur(b.scrollHeight));
    for (const e of [b, ...Array.from(b.children)]) o.observe(e);
    return () => o.disconnect();
  }, [ouvert.noeud]);

  const pos = trouver(racine, ouvert.noeud);
  const type = pos ? typeElement(pos.noeud.type) : undefined;
  if (!pos || !type) return null;
  const noeud = pos.noeud;
  const valeurs = proprietesCompletes(type, noeud.proprietes);
  const freres = pos.parent?.enfants.length ?? 1;
  const champs = champsVisibles(type.champs, valeurs);
  const cases = champs.filter((c) => c.type === 'oui-non');
  const listes = champs.filter((c) => valeursRapides(c).length > 0);

  const largeur = 300;
  const left = Math.min(ouvert.x + 4, window.innerWidth - largeur - 10);
  const marge = 10;
  const hauteurMax = window.innerHeight - 2 * marge;
  // Sous le pointeur s'il y a la place, sinon remonté pour tenir entièrement dans la fenêtre.
  const top = Math.max(marge, Math.min(ouvert.y + 4, window.innerHeight - marge - Math.min(hauteur, hauteurMax)));
  const action = (faire: () => void) => () => {
    faire();
    fermer();
  };

  return (
    <div
      className="voile-editeur"
      onPointerDown={fermer}
      onContextMenu={(e) => {
        e.preventDefault();
        // Sur le plan, le menu s'ouvre au relâchement du clic droit : l'événement « menu
        // contextuel » qui suit aussitôt ne doit pas le refermer.
        if (Date.now() - ouvertA.current > 400) fermer();
      }}
    >
      <div
        ref={boite}
        className="menu-rapide"
        style={{ left, top, width: largeur, maxHeight: hauteurMax }}
        onPointerDown={(e) => e.stopPropagation()}
        onContextMenu={(e) => e.preventDefault()}
        role="menu"
        aria-label={t('Réglages rapides : {nom}', { nom: type.nom })}
      >
        <h3>{t(type.nom)}</h3>
        {actions ?? (
          <>
            <div className="menu-actions">
              <button
                type="button"
                className="danger"
                onClick={action(() => {
                  // Ce symbole seulement, même si toute sa branche était choisie : elle a son propre bouton.
                  selectionner({ id: noeud.id, branche: false });
                  supprimerSelection();
                })}
                title={t('Supprimer ce symbole (touche Suppr)')}
              >
                <Trash2 size={15} /> {t('Supprimer')}
              </button>
              <button type="button" onClick={action(() => deplacerSelection(-1))} disabled={pos.index === 0}>
                <ChevronUp size={15} /> {t('Avancer')}
              </button>
              <button type="button" onClick={action(() => deplacerSelection(1))} disabled={pos.index >= freres - 1}>
                <ChevronDown size={15} /> {t('Reculer')}
              </button>
            </div>
            {noeud.enfants.length > 0 && (
              <button
                type="button"
                className="menu-ligne danger"
                onClick={action(() => {
                  selectionner({ id: noeud.id, branche: true });
                  supprimerSelection();
                })}
              >
                {t('Supprimer aussi tout ce qui suit (la branche)')}
              </button>
            )}
            <button
              type="button"
              className="menu-ligne"
              onClick={action(() => {
                if (lireEtat().selection?.id !== noeud.id) selectionner({ id: noeud.id, branche: false });
                ouvrirFenetreSymbole({ genre: 'ajouter' });
              })}
            >
              <BookPlus size={15} /> {t('Ajouter à la bibliothèque…')}
            </button>
          </>
        )}
        {estCommande(noeud) && <CommandeDomotique racine={racine} noeud={noeud} />}
        <ChoixCables racine={racine} noeud={noeud} action={action} />
        {type.prereglages && (
          <section>
            <h4>{t('Type')}</h4>
            <div className="suggestions">
              {type.prereglages.map((p) => {
                const actif = Object.entries(p.proprietes).every(([k, v]) => valeurs[k] === v);
                return (
                  <button
                    key={p.nom}
                    type="button"
                    className={actif ? 'choisie' : undefined}
                    onClick={() => modifierSchema((r) => modifierProprietes(r, noeud.id, p.proprietes))}
                  >
                    {t(p.nom)}
                  </button>
                );
              })}
            </div>
          </section>
        )}
        {cases.length > 0 && (
          <section className="menu-cases">
            {cases.map((champ) => (
              <label key={champ.cle} className="option-case">
                <input
                  type="checkbox"
                  checked={valeurs[champ.cle] === true}
                  onChange={(e) => modifierPropriete(noeud.id, champ.cle, e.target.checked)}
                />
                {t(champ.nom)}
              </label>
            ))}
          </section>
        )}
        {listes.map((champ) => (
          <section key={champ.cle}>
            <h4>{t(champ.nom)}</h4>
            <div className="suggestions">
              {valeursRapides(champ).map((v) => (
                <button
                  key={String(v)}
                  type="button"
                  className={formatValeur(v) === formatValeur(valeurs[champ.cle]) ? 'choisie' : undefined}
                  onClick={() => modifierPropriete(noeud.id, champ.cle, v)}
                >
                  {nomValeur(champ, v)}
                </button>
              ))}
            </div>
            {champ.type === 'texte' && (
              <input
                key={String(valeurs[champ.cle] ?? '')}
                className="menu-saisie"
                defaultValue={champ.suggestions?.some((s) => t(s) === String(valeurs[champ.cle])) ? '' : String(valeurs[champ.cle] ?? '')}
                placeholder={t('Autre : tapez puis Entrée')}
                aria-label={t('{nom} (autre)', { nom: t(champ.nom) })}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') action(() => modifierPropriete(noeud.id, champ.cle, e.currentTarget.value.trim()))();
                }}
              />
            )}
          </section>
        ))}
        <p className="editeur-note">{t('Toutes les propriétés : panneau de droite.')}</p>
      </div>
    </div>
  );
}
