// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Onglet « Imprimer », partie « Étiquettes du coffret » : les bandes dessinées case par case
// (demande de l'utilisateur du 30/10/2026, à la place du texte avec espaces et « = ») : un clic
// sur une case pour y écrire, le clic droit (ou les boutons dessous) pour la rendre simple,
// double, triple ou quadruple, la vider, en ajouter ou en retirer. Les bandes changées à la main
// sont gardées dans le dossier ; sinon elles suivent les lettres du schéma.

import { useEffect, useMemo, useState } from 'react';
import { Tags } from 'lucide-react';
import {
  bandesDepuisSchema,
  bandeVide,
  CASE_SUITE,
  DEMI,
  estVide,
  ETIQUETTES_PAR_DEFAUT,
  LIMITES_ETIQUETTES,
  reglagesSurs,
  largeurCase,
  modifierCase,
  pagesEtiquettes,
  rangerBandes,
  type ActionCase,
  type ReglagesEtiquettes,
} from '../impression/etiquettes';
import { casesEtiquettes } from '../impression/pages';
import { numeroter } from '../modele/numerotation';
import type { DocumentUnipos } from '../modele/types';
import { afficherMessage, lireEtat, modifierDocument, useEditeur } from './etat';
import { enregistrerOctets } from './fichiers';
import { t, tn } from '../langues';

// Seuls les réglages changés à la main sont gardés : un changement des réglages par défaut
// s'applique donc aussi à qui a déjà ouvert les étiquettes. (L'ancienne clé gardait tout,
// et figeait la bande de 12 mm des premiers réglages.)
const CLE = 'unipos-plan.etiquettes.v2';

function lireReglages(): ReglagesEtiquettes {
  try {
    return reglagesSurs(JSON.parse(window.localStorage.getItem(CLE) ?? '{}') as Partial<ReglagesEtiquettes>);
  } catch {
    return ETIQUETTES_PAR_DEFAUT;
  }
}

// liste-a-traduire (affichée avec t())
const CHAMPS: [keyof ReglagesEtiquettes, string][] = [
  ['longueur', 'Longueur de la bande (mm)'],
  ['cases', 'Cases par bande'],
  ['hauteur', 'Hauteur de la bande (mm)'],
  ['angle', 'Inclinaison sur la feuille (°)'],
];

// Largeurs en demi-cases (remarques de l'utilisateur du 30/10/2026 : un appareil simple ou double
// prend une case, « l'espace du tri c'est une case et demie », un tétra deux cases).
// liste-a-traduire (affichée avec t())
const LARGEURS: [number, string][] = [
  [2, 'Simple ou double (1 case)'],
  [3, 'Tri (1 case ½)'],
  [4, 'Tétra (2 cases)'],
];

interface CaseChoisie {
  k: number;
  i: number;
}

/** Boutons d'une case : dans le menu du clic droit et sous les bandes (au doigt). */
function ActionsCase({ largeur, faire, ecrire }: { largeur: number; faire: (a: ActionCase) => void; ecrire?: () => void }) {
  return (
    <>
      <div className="menu-actions" role="group" aria-label={t('Largeur de la case')}>
        {LARGEURS.map(([l, nom]) => (
          <button
            key={l}
            type="button"
            aria-pressed={largeur === l}
            className={largeur === l ? 'actif' : undefined}
            onClick={() => faire({ genre: 'largeur', largeur: l })}
          >
            {t(nom)}
          </button>
        ))}
      </div>
      <div className="menu-actions">
        {ecrire && (
          <button type="button" onClick={ecrire}>
            {t('Écrire')}
          </button>
        )}
        <button type="button" onClick={() => faire({ genre: 'texte', texte: '' })}>
          {t('Vider')}
        </button>
        <button type="button" onClick={() => faire({ genre: 'inserer' })}>
          {t('Case vide avant')}
        </button>
        <button type="button" className="danger" onClick={() => faire({ genre: 'retirer' })}>
          {t('Retirer la case')}
        </button>
      </div>
      <div className="menu-actions">
        <button type="button" onClick={() => faire({ genre: 'bande-dessous' })}>
          {t('Bande en dessous')}
        </button>
        <button type="button" className="danger" onClick={() => faire({ genre: 'retirer-bande' })}>
          {t('Retirer la bande')}
        </button>
      </div>
    </>
  );
}

/** Case en cours d'écriture : Entrée ou Tab passe à la suivante, Échap annule. */
function SaisieCase({ texte, valider, annuler }: { texte: string; valider: (t: string, suivante: boolean) => void; annuler: () => void }) {
  const [valeur, setValeur] = useState(texte);
  return (
    <input
      className="etiquette-saisie"
      autoFocus
      // Clavier des lettres sur la tablette (pas le pavé des chiffres), en majuscules, sans correction.
      type="text"
      inputMode="text"
      autoCapitalize="characters"
      autoComplete="off"
      autoCorrect="off"
      spellCheck={false}
      enterKeyHint="next"
      value={valeur}
      aria-label={t('Texte de la case')}
      onFocus={(e) => e.target.select()}
      onChange={(e) => setValeur(e.target.value)}
      onBlur={() => valider(valeur, false)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === 'Tab') {
          e.preventDefault();
          valider(valeur, true);
        } else if (e.key === 'Escape') annuler();
      }}
    />
  );
}

export function EtiquettesCoffret() {
  const schema = useEditeur((e) => e.document.schema);
  const manuelles = useEditeur((e) => e.document.bandesEtiquettes);
  // Lettres des circuits et numéros des différentiels (D1…), dans l'ordre du schéma.
  const lettres = useMemo(() => casesEtiquettes(schema, numeroter(schema)), [schema]);
  const [r, setR] = useState<ReglagesEtiquettes>(lireReglages);
  const [frappe, setFrappe] = useState<{ cle: keyof ReglagesEtiquettes; texte: string } | null>(null);
  const bandes = useMemo(
    () => (manuelles ? rangerBandes(manuelles, r.cases) : bandesDepuisSchema(lettres, r.cases)),
    [manuelles, lettres, r.cases],
  );
  const [choisie, setChoisie] = useState<CaseChoisie | null>(null);
  const [saisie, setSaisie] = useState<CaseChoisie | null>(null);
  const [menu, setMenu] = useState<(CaseChoisie & { x: number; y: number }) | null>(null);
  const [enCours, setEnCours] = useState(false);
  useEffect(() => {
    try {
      const changes = Object.fromEntries(Object.entries(r).filter(([k, v]) => ETIQUETTES_PAR_DEFAUT[k as keyof ReglagesEtiquettes] !== v));
      window.localStorage.setItem(CLE, JSON.stringify(changes));
    } catch {
      // Réglages non gardés (stockage indisponible) : sans conséquence.
    }
  }, [r]);

  const pages = useMemo(() => pagesEtiquettes(bandes, r), [bandes, r]);
  const caseValide = (c: CaseChoisie | null) =>
    c && bandes[c.k] && bandes[c.k]![c.i] !== undefined && bandes[c.k]![c.i] !== CASE_SUITE ? c : null;
  const active = caseValide(choisie);

  // Bandes du dossier au moment du changement (pas celles du dernier affichage : un texte validé
  // en quittant la case, juste avant un clic sur un bouton, n'est pas perdu).
  const bandesDu = (d: DocumentUnipos) =>
    d.bandesEtiquettes
      ? rangerBandes(d.bandesEtiquettes, r.cases)
      : bandesDepuisSchema(casesEtiquettes(d.schema, numeroter(d.schema)), r.cases);
  const changer = (c: CaseChoisie, a: ActionCase) =>
    modifierDocument((d) => ({ ...d, bandesEtiquettes: modifierCase(bandesDu(d), c.k, c.i, a, r.cases) }));

  const faire = (c: CaseChoisie, a: ActionCase) => {
    changer(c, a);
    setMenu(null);
    setSaisie(null);
    if (a.genre === 'retirer-bande' || a.genre === 'retirer') setChoisie(null);
  };

  // Case suivante (après un appareil double, la case d'après lui), ou la première de la bande suivante.
  const suivante = (c: CaseChoisie): CaseChoisie | null => {
    const i = c.i + largeurCase(bandes[c.k]!, c.i);
    if (i < bandes[c.k]!.length) return { k: c.k, i };
    return bandes[c.k + 1] ? { k: c.k + 1, i: 0 } : null;
  };

  const valider = (c: CaseChoisie, texte: string, avancer: boolean) => {
    if (texte.trim() !== bandes[c.k]?.[c.i]) changer(c, { genre: 'texte', texte });
    const apres = avancer ? suivante(c) : null;
    setSaisie(apres);
    if (apres) setChoisie(apres);
  };

  const creer = async () => {
    setEnCours(true);
    try {
      const { creerPdf, remarqueLettres } = await import('../impression/pdf');
      let absentes = 0;
      const octets = await creerPdf(pages, t('Étiquettes du coffret'), (n) => (absentes = n));
      const base = (lireEtat().fichier?.nom ?? t('Nouveau dossier')).replace(/\.(trik|unipos|json)$/i, '');
      const nom = await enregistrerOctets(
        octets,
        t('{base} - étiquettes.pdf', { base }),
        {
          nom: 'Document PDF',
          extension: 'pdf',
          mime: 'application/pdf',
          titre: 'Enregistrer les étiquettes (PDF)',
        },
        lireEtat().fichier,
      );
      if (nom)
        afficherMessage(
          t('Étiquettes enregistrées : « {nom} ». Imprimez-les en taille réelle (100 %).{v2}', { nom, v2: remarqueLettres(absentes) }),
        );
    } catch (e) {
      afficherMessage(t('Le PDF n’a pas pu être créé : {v1}', { v1: (e as Error).message ?? String(e) }), 'erreur');
    } finally {
      setEnCours(false);
    }
  };

  const derniere = bandes[bandes.length - 1];
  const derniereVide = !!derniere && estVide(derniere);
  const ouvrirMenu = menu && caseValide(menu) ? menu : null;

  return (
    <>
      <h2>{t('Étiquettes du coffret')}</h2>
      <p className="aide etiquettes-aide">
        {t(
          'Cliquez sur une case pour écrire dedans (Entrée : case suivante). Clic droit ou boutons dessous : simple ou double (1 case), tri (1 case et demie) ou tétra (2 cases).',
        )}
      </p>
      <div className="etiquettes-bandes" aria-label={t('Bandes des étiquettes')}>
        {bandes.map((b, k) => (
          <div key={k} className="etiquette-bande" style={{ gridTemplateColumns: `repeat(${r.cases * DEMI}, minmax(0, 1fr))` }}>
            {b.map((ecrit, i) =>
              ecrit === CASE_SUITE ? null : (
                <div
                  key={i}
                  role="button"
                  tabIndex={0}
                  className={`etiquette-case${active?.k === k && active.i === i ? ' choisie' : ''}`}
                  style={{ gridColumn: `span ${largeurCase(b, i)}` }}
                  title={ecrit ? t('Case « {ecrit} »', { ecrit }) : t('Case vide')}
                  aria-label={ecrit ? t('Case {ecrit}', { ecrit }) : t('Case vide')}
                  onClick={() => {
                    setChoisie({ k, i });
                    setSaisie({ k, i });
                  }}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    setChoisie({ k, i });
                    setSaisie(null);
                    setMenu({ k, i, x: e.clientX, y: e.clientY });
                  }}
                >
                  {saisie?.k === k && saisie.i === i ? (
                    <SaisieCase
                      key={`${k}-${i}`}
                      texte={ecrit}
                      valider={(texte, avancer) => valider({ k, i }, texte, avancer)}
                      annuler={() => setSaisie(null)}
                    />
                  ) : (
                    ecrit
                  )}
                </div>
              ),
            )}
          </div>
        ))}
      </div>
      {active && (
        <div className="etiquettes-actions">
          <ActionsCase largeur={largeurCase(bandes[active.k]!, active.i)} faire={(a) => faire(active, a)} />
        </div>
      )}
      <div className="etiquettes-nombre">
        <span>{t('Nombre de bandes (une feuille par bande)')}</span>
        <button
          type="button"
          aria-label={t('Une bande de moins')}
          title={
            derniereVide ? t('Retirer la dernière bande (vide)') : t('La dernière bande n’est pas vide : utilisez « Retirer la bande »')
          }
          disabled={!derniereVide}
          onClick={() => modifierDocument((d) => ({ ...d, bandesEtiquettes: bandesDu(d).slice(0, -1) }))}
        >
          −
        </button>
        <strong>{bandes.length}</strong>
        <button
          type="button"
          aria-label={t('Une bande de plus')}
          title={t('Ajouter une bande vide au bout')}
          onClick={() => modifierDocument((d) => ({ ...d, bandesEtiquettes: [...bandesDu(d), bandeVide(r.cases)] }))}
        >
          +
        </button>
      </div>
      <div className="menu-actions">
        {manuelles && (
          <button
            type="button"
            onClick={() => {
              setChoisie(null);
              modifierDocument(({ bandesEtiquettes: _, ...d }) => d);
            }}
          >
            {t('Reprendre les lettres du schéma')}
          </button>
        )}
      </div>
      {CHAMPS.map(([cle, nom]) => (
        <label key={cle} className="option">
          <span>{t(nom)}</span>
          <input
            type="number"
            min={LIMITES_ETIQUETTES[cle].min}
            max={LIMITES_ETIQUETTES[cle].max}
            // Le texte tapé reste tel quel pendant la frappe : « 250 » passe par « 2 », hors des limites.
            value={frappe?.cle === cle ? frappe.texte : r[cle]}
            onBlur={() => setFrappe(null)}
            onChange={(e) => {
              setFrappe({ cle, texte: e.target.value });
              const v = e.target.value.trim() ? Number(e.target.value) : NaN;
              if (Number.isFinite(v) && v >= LIMITES_ETIQUETTES[cle].min && v <= LIMITES_ETIQUETTES[cle].max)
                setR({ ...r, [cle]: cle === 'cases' ? Math.round(v) : v });
            }}
          />
        </label>
      ))}
      {CHAMPS.some(([cle]) => r[cle] !== ETIQUETTES_PAR_DEFAUT[cle]) && (
        <button type="button" onClick={() => setR(ETIQUETTES_PAR_DEFAUT)}>
          {t('Remettre les réglages validés (320 × 35 mm, 9 cases, 33°)')}
        </button>
      )}
      <button type="button" disabled={enCours || pages.length === 0} onClick={() => void creer()}>
        <Tags size={16} />{' '}
        {enCours ? t('Création…') : tn(pages.length, 'PDF des étiquettes ({n} feuille)', 'PDF des étiquettes ({n} feuilles)')}
      </button>
      <p className="aide">
        {t('À imprimer en taille réelle (100 %), recto seul. Les bandes sont penchées pour que leurs bouts restent imprimés.')}
      </p>
      {pages[0] && <div className="etiquettes-apercu" dangerouslySetInnerHTML={{ __html: pages[0].svg }} />}
      {ouvrirMenu && (
        <div
          className="voile-editeur"
          onPointerDown={() => setMenu(null)}
          onContextMenu={(e) => {
            e.preventDefault();
            setMenu(null);
          }}
        >
          <div
            className="menu-rapide"
            style={{
              left: Math.min(ouvrirMenu.x + 4, window.innerWidth - 300),
              top: Math.min(ouvrirMenu.y + 4, window.innerHeight - 220),
              width: 290,
            }}
            onPointerDown={(e) => e.stopPropagation()}
            onContextMenu={(e) => e.preventDefault()}
            role="menu"
            aria-label={t('Case de l’étiquette')}
          >
            <h3>
              {bandes[ouvrirMenu.k]![ouvrirMenu.i] ? t('Case « {v1} »', { v1: bandes[ouvrirMenu.k]![ouvrirMenu.i] }) : t('Case vide')}
            </h3>
            <ActionsCase
              largeur={largeurCase(bandes[ouvrirMenu.k]!, ouvrirMenu.i)}
              faire={(a) => faire(ouvrirMenu, a)}
              ecrire={() => {
                setMenu(null);
                setSaisie({ k: ouvrirMenu.k, i: ouvrirMenu.i });
              }}
            />
          </div>
        </div>
      )}
    </>
  );
}
