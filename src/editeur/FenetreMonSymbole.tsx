// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Fenêtre « Ajouter à la bibliothèque » et gestion de mes symboles (demande du 11/11/2026) :
// - ajouter : la sélection du schéma (seule ou avec tout ce qui la suit), son nom, sa catégorie et
//   son dossier (un dossier prévu, « Mes symboles » ou un nouveau) ; après « Modifier », elle
//   remplace le symbole modifié ;
// - un de mes symboles (clic droit ou appui long dans la bibliothèque) : renommer, déplacer,
//   modifier, retirer ;
// - un symbole prévu : le modifier (une copie qui prend sa place) ou le cacher.

import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { CATEGORIES, nomEntree, type ElementPalette } from './bibliotheque';
import {
  DOSSIER_PERSO,
  cacherOriginal,
  categorieDeType,
  placeDuCircuit,
  dossiersDe,
  lireMaBibliotheque,
  nomDossier,
  nouvelIdPerso,
  placeDe,
  rangerSymbole,
  retirerSymbole,
  useMaBibliotheque,
  type SymbolePerso,
} from './bibliotheque-perso';
import { nomDe, noeudSelectionne, versModele } from './copies-favoris';
import { afficherMessage, choisirOutil, lireEtat, modeDessiner } from './etat';
import { t } from '../langues';

export type DemandeSymbole = { genre: 'ajouter' } | { genre: 'mien'; id: string } | { genre: 'prevu'; entree: ElementPalette };

/** Symbole en cours de modification : la prochaine sélection ajoutée prendra sa place. */
interface Modification {
  /** Symbole prévu remplacé, ou mon symbole réécrit. */
  remplace: string;
  nom: string;
  categorie: string;
  groupe: string;
  avecSuite: boolean;
  /** Type du premier élément : « à la place de » n'est coché d'office que pour le même type. */
  type: string;
}

let demande: DemandeSymbole | null = null;
let modification: Modification | null = null;
const abonnes = new Set<() => void>();
const prevenir = () => abonnes.forEach((f) => f());

export function ouvrirFenetreSymbole(d: DemandeSymbole | null): void {
  if (d?.genre === 'ajouter' && !noeudSelectionne()) {
    afficherMessage(t('Sélectionnez d’abord sur le schéma le symbole à ajouter (2e clic : avec tout ce qui le suit).'));
    return;
  }
  demande = d;
  prevenir();
}

export function useDemandeSymbole(): DemandeSymbole | null {
  return useSyncExternalStore(
    (f) => {
      abonnes.add(f);
      return () => abonnes.delete(f);
    },
    () => demande,
  );
}

/** « Modifier » : le symbole devient l'élément à poser ; une fois changé, on l'ajoute à sa place. */
function commencerModification(entree: ElementPalette, m: Modification): void {
  modification = m;
  demande = null;
  prevenir();
  modeDessiner();
  choisirOutil(entree);
  afficherMessage(
    t(
      'Posez « {nom} » sur le schéma, changez-le, puis clic droit sur lui › « Ajouter à la bibliothèque » : il prendra la place de l’ancien.',
      { nom: m.nom },
    ),
  );
}

/** Choix de la catégorie et du dossier (avec « Nouveau dossier… »). */
function ChoixDossier({
  categorie,
  groupe,
  changer,
}: {
  categorie: string;
  groupe: string;
  changer: (categorie: string, groupe: string) => void;
}) {
  const b = useMaBibliotheque();
  const dossiers = dossiersDe(categorie, b);
  const [nouveau, setNouveau] = useState(!dossiers.includes(groupe));
  return (
    <fieldset>
      <legend>{t('Rangé dans :')}</legend>
      <label className="question-choix">
        <span>{t('Catégorie')}</span>
        <select
          value={categorie}
          onChange={(e) => {
            setNouveau(false);
            const d = dossiersDe(e.target.value, b);
            changer(e.target.value, d.includes(groupe) ? groupe : DOSSIER_PERSO);
          }}
        >
          {CATEGORIES.map((c) => (
            <option key={c.id} value={c.id}>
              {t(c.nom)}
            </option>
          ))}
        </select>
      </label>
      <label className="question-choix">
        <span>{t('Dossier')}</span>
        <select
          value={nouveau ? '' : groupe}
          onChange={(e) => {
            setNouveau(e.target.value === '');
            changer(categorie, e.target.value === '' ? '' : e.target.value);
          }}
        >
          {dossiers.map((d) => (
            <option key={d} value={d}>
              {nomDossier(d)}
            </option>
          ))}
          <option value="">{t('Nouveau dossier…')}</option>
        </select>
      </label>
      {nouveau && (
        <label className="question-choix">
          <span>{t('Nom du nouveau dossier')}</span>
          <input value={groupe} onChange={(e) => changer(categorie, e.target.value)} placeholder={t('ex. Mes contacteurs')} autoFocus />
        </label>
      )}
    </fieldset>
  );
}

function Cadre({ titre, fermer, children }: { titre: string; fermer: () => void; children: ReactNode }) {
  useEffect(() => {
    const touche = (e: KeyboardEvent) => e.key === 'Escape' && fermer();
    window.addEventListener('keydown', touche);
    return () => window.removeEventListener('keydown', touche);
  }, [fermer]);
  return (
    <div className="fenetre-fond" onMouseDown={(e) => e.target === e.currentTarget && fermer()}>
      <div className="fenetre fenetre-questions fenetre-mon-symbole" role="dialog" aria-modal="true" aria-label={titre}>
        <header>
          <h2>{titre}</h2>
          <button type="button" className="icone" aria-label={t('Fermer')} title={t('Fermer — Échap')} onClick={fermer}>
            <X size={18} />
          </button>
        </header>
        {children}
      </div>
    </div>
  );
}

const fermer = () => ouvrirFenetreSymbole(null);

function FenetreAjouter() {
  const s = noeudSelectionne();
  const m = modification;
  const aSuite = !!s?.noeud.enfants.length;
  const [avecSuite, setAvecSuite] = useState(s ? (s.branche || (m?.avecSuite ?? false)) && aSuite : false);
  const [remplacer, setRemplacer] = useState(!!m && s?.noeud.type === m.type);
  const [nom, setNom] = useState(m && remplacer ? m.nom : s ? nomDe(s.noeud, avecSuite) : '');
  const [nomTouche, setNomTouche] = useState(false);
  // Un circuit entier va d'office dans « Circuits tout faits » ; un symbole seul dans « Mes symboles ».
  const placeProposee = (avec: boolean) =>
    m
      ? { categorie: m.categorie, groupe: m.groupe }
      : !s
        ? { categorie: CATEGORIES[0]!.id, groupe: DOSSIER_PERSO }
        : avec
          ? placeDuCircuit(versModele(s.noeud, true))
          : { categorie: categorieDeType(s.noeud.type), groupe: DOSSIER_PERSO };
  const [place, setPlace] = useState(() => placeProposee(avecSuite));
  const [placeTouchee, setPlaceTouchee] = useState(false);
  if (!s) return null;
  const valider = () => {
    const groupe = place.groupe.trim() || DOSSIER_PERSO;
    const ancien =
      m && remplacer && m.remplace.startsWith('perso-') ? lireMaBibliotheque().symboles.find((x) => x.id === m.remplace) : undefined;
    const symbole: SymbolePerso = {
      id: ancien?.id ?? nouvelIdPerso(),
      nom: nom.trim() || nomDe(s.noeud, avecSuite),
      modele: versModele(s.noeud, avecSuite),
      categorie: place.categorie,
      groupe,
      ...(ancien?.remplace ? { remplace: ancien.remplace } : m && remplacer && !ancien ? { remplace: m.remplace } : {}),
    };
    const ok = rangerSymbole(symbole);
    if (remplacer) modification = null;
    fermer();
    afficherMessage(
      ok
        ? t('Ajouté à la bibliothèque : « {nom} » (dossier « {dossier} »).', { nom: symbole.nom, dossier: nomDossier(groupe) })
        : t('La bibliothèque n’a pas pu être enregistrée sur cet appareil.'),
      ok ? 'info' : 'erreur',
    );
  };
  return (
    <Cadre titre={t('Ajouter à la bibliothèque')} fermer={fermer}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          valider();
        }}
      >
        <fieldset>
          <label className="question-choix">
            <span>{t('Nom')}</span>
            <input
              value={nom}
              onChange={(e) => {
                setNom(e.target.value);
                setNomTouche(true);
              }}
              autoFocus
            />
          </label>
          {aSuite && (
            <label className="question-choix">
              <input
                type="checkbox"
                checked={avecSuite}
                onChange={(e) => {
                  setAvecSuite(e.target.checked);
                  if (!nomTouche && !(m && remplacer)) setNom(nomDe(s.noeud, e.target.checked));
                  if (!placeTouchee) setPlace(placeProposee(e.target.checked));
                }}
              />
              <span>{t('Avec tout ce qui le suit (sa ligne et ses branches)')}</span>
            </label>
          )}
          {m && (
            <label className="question-choix">
              <input type="checkbox" checked={remplacer} onChange={(e) => setRemplacer(e.target.checked)} />
              <span>
                {t('À la place de « {nom} »', { nom: m.nom })}
                <small>{t('L’ancien est retiré de la bibliothèque (il revient par Configuration › Bibliothèque).')}</small>
              </span>
            </label>
          )}
        </fieldset>
        <ChoixDossier
          categorie={place.categorie}
          groupe={place.groupe}
          changer={(categorie, groupe) => {
            setPlace({ categorie, groupe });
            setPlaceTouchee(true);
          }}
        />
        <p className="aide-fenetre">
          {t(
            'Il apparaît dans ce dossier de la bibliothèque, pour tous vos dossiers. Clic droit ou appui long dessus pour le renommer, le déplacer, le modifier ou le retirer.',
          )}
        </p>
        <footer>
          <button type="button" className="bouton" onClick={fermer}>
            {t('Annuler')}
          </button>
          <button type="submit" className="bouton bouton-principal">
            {t('Ajouter')}
          </button>
        </footer>
      </form>
    </Cadre>
  );
}

function FenetreMien({ id }: { id: string }) {
  const s = lireMaBibliotheque().symboles.find((x) => x.id === id);
  const [nom, setNom] = useState(s?.nom ?? '');
  const [place, setPlace] = useState({ categorie: s?.categorie ?? '', groupe: s?.groupe ?? DOSSIER_PERSO });
  if (!s) return null;
  const entree: ElementPalette = { id: s.id, nom: s.nom, modele: s.modele, ...(s.freres ? { freres: s.freres } : {}), perso: true };
  return (
    <Cadre titre={t('Mon symbole : {nom}', { nom: s.nom })} fermer={fermer}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const ok = rangerSymbole({
            ...s,
            nom: nom.trim() || s.nom,
            categorie: place.categorie,
            groupe: place.groupe.trim() || DOSSIER_PERSO,
          });
          fermer();
          if (!ok) afficherMessage(t('La bibliothèque n’a pas pu être enregistrée sur cet appareil.'), 'erreur');
        }}
      >
        <fieldset>
          <label className="question-choix">
            <span>{t('Nom')}</span>
            <input value={nom} onChange={(e) => setNom(e.target.value)} autoFocus />
          </label>
        </fieldset>
        <ChoixDossier categorie={place.categorie} groupe={place.groupe} changer={(categorie, groupe) => setPlace({ categorie, groupe })} />
        <footer>
          <button
            type="button"
            className="bouton danger"
            onClick={() => {
              retirerSymbole(s.id);
              if (lireEtat().outil?.id === s.id) choisirOutil(null);
              fermer();
              afficherMessage(t('Retiré de la bibliothèque : « {nom} ».', { nom: s.nom }));
            }}
          >
            {t('Retirer')}
          </button>
          {!s.freres?.length && (
            <button
              type="button"
              className="bouton"
              title={t('Le poser sur le schéma, le changer, puis l’ajouter à sa place')}
              onClick={() =>
                commencerModification(entree, {
                  remplace: s.id,
                  nom: s.nom,
                  categorie: s.categorie,
                  groupe: s.groupe,
                  avecSuite: !!s.modele.enfants?.length,
                  type: s.modele.type,
                })
              }
            >
              {t('Modifier')}
            </button>
          )}
          <button type="submit" className="bouton bouton-principal">
            {t('Enregistrer')}
          </button>
        </footer>
      </form>
    </Cadre>
  );
}

function FenetrePrevu({ entree }: { entree: ElementPalette }) {
  const place = placeDe(entree.id);
  // Double 2D, bobine et contact : seule la première ligne serait rangée, l'autre moitié se perdrait (25/12/2026).
  const plusieursLignes = !!entree.freres?.length;
  return (
    <Cadre titre={nomEntree(entree)} fermer={fermer}>
      <p className="aide-fenetre">
        {plusieursLignes
          ? t(
              'Symbole prévu par le programme, fait de plusieurs lignes : il ne se modifie pas ici. « Supprimer » le retire de la bibliothèque. Il n’est jamais perdu : il revient par Configuration › Bibliothèque.',
            )
          : t(
              'Symbole prévu par le programme. « Modifier » le pose sur le schéma : changez-le, puis ajoutez-le à la bibliothèque à sa place. « Supprimer » le retire de la bibliothèque. Il n’est jamais perdu : il revient par Configuration › Bibliothèque.',
            )}
      </p>
      <footer>
        <button type="button" className="bouton" onClick={fermer}>
          {t('Annuler')}
        </button>
        <button
          type="button"
          className="bouton"
          onClick={() => {
            cacherOriginal(entree.id, true);
            if (lireEtat().outil?.id === entree.id) choisirOutil(null);
            fermer();
            afficherMessage(
              t('Supprimé de la bibliothèque : « {nom} » (il revient par Configuration › Bibliothèque).', { nom: nomEntree(entree) }),
            );
          }}
        >
          {t('Supprimer')}
        </button>
        {!plusieursLignes && (
          <button
            type="button"
            className="bouton bouton-principal"
            onClick={() =>
              commencerModification(entree, {
                remplace: entree.id,
                nom: nomEntree(entree),
                categorie: place?.categorie ?? categorieDeType(entree.modele.type),
                groupe: place?.groupe ?? DOSSIER_PERSO,
                avecSuite: !!entree.modele.enfants?.length,
                type: entree.modele.type,
              })
            }
          >
            {t('Modifier')}
          </button>
        )}
      </footer>
    </Cadre>
  );
}

export function FenetreMonSymbole() {
  const d = useDemandeSymbole();
  if (!d) return null;
  if (d.genre === 'ajouter') return <FenetreAjouter key="ajouter" />;
  if (d.genre === 'mien') return <FenetreMien key={d.id} id={d.id} />;
  return <FenetrePrevu key={d.entree.id} entree={d.entree} />;
}
