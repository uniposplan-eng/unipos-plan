// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Onglets des coffrets, au-dessus du schéma (un par coffret à part, voir modele/coffrets.ts),
// et fenêtre « Nouveau coffret » : son nom et le circuit qui l'alimente.

import { useEffect, useMemo, useState } from 'react';
import { Plus, X } from 'lucide-react';
import { insererEnfant, parcourir, trouver } from '../modele/arbre';
import {
  ajouterPlan,
  ajouterRemarques,
  coffretDe,
  extraireCoffret,
  listeCoffrets,
  nomCoffret,
  NOM_PRINCIPAL,
  prochaineMarque,
  renouvelerIdentifiants,
  type Coffret,
} from '../modele/coffrets';
import { ErreurFichier } from '../modele/fichier';
import type { Plan } from '../modele/plan';
import { ErreurImport } from '../import/trik';
import { choisirEtLire } from './fichiers';
import { lireAutreDossier } from './commandes-fichier';
import { creerNoeud } from '../modele/document';
import { estProtection, typeElement } from '../modele/elements';
import { numeroter } from '../modele/numerotation';
import type { Noeud } from '../modele/types';
import { alimentationSeule, analyserSchema } from '../schema/structure';
import { afficherCoffret, afficherMessage, modifierDocument } from './etat';
import { nomPrecis } from './description';
import { t } from '../langues';

export function OngletsCoffrets({
  coffrets,
  actif,
  ajouter,
  multifilaire,
}: {
  coffrets: readonly Coffret[];
  actif: string | null;
  /** Bouton « + TD » (absent à côté du plan : on ajoute les coffrets dans l'onglet du schéma). */
  ajouter?: () => void;
  /** Languette « Multifilaire », au bout de la rangée (absente à côté du plan). */
  multifilaire?: () => void;
}) {
  return (
    <nav className="pages-plan coffrets" aria-label={t('Coffrets')}>
      {coffrets.map((c) => (
        <button
          key={c.id ?? 'principal'}
          type="button"
          className={c.id === actif ? 'active' : undefined}
          aria-current={c.id === actif ? 'page' : undefined}
          onClick={() => afficherCoffret(c.id)}
          title={t('Afficher ce coffret')}
        >
          {c.nom}
        </button>
      ))}
      {ajouter && (
        <button
          type="button"
          className="pages-plan-ajouter"
          onClick={ajouter}
          title={t('Nouveau tableau divisionnaire (TD), alimenté depuis un autre tableau')}
        >
          <Plus size={15} /> TD
        </button>
      )}
      {multifilaire && (
        <button
          type="button"
          className="languette-multifilaire"
          onClick={multifilaire}
          title={t('Voir le coffret en multifilaire : un trait par fil, tiré du schéma unifilaire')}
        >
          {t('Multifilaire')}
        </button>
      )}
    </nav>
  );
}

/** Ce qui alimentera le nouveau coffret : un circuit libre existant, ou un nouveau disjoncteur dans un coffret. */
type Source = { protection: string } | { cable: string } | { coffret: string | null; direct?: boolean };

/**
 * Départ libre dont le nom correspond au fichier repris (« Alimentation TD2 » pour « Maison TD2 ») :
 * c'est lui qui alimente ce coffret. On cherche les mots du nom du fichier qui contiennent un chiffre
 * ou sont en capitales (TD2, TGBT, garage…), pour ne pas se tromper sur un mot courant.
 */
function departDuFichier(libres: readonly { source: Source; nom: string }[], nomFichier: string): Source | null {
  const mots = nomFichier.split(/[\s_\-–]+/).filter((m) => m.length >= 2 && (/\d/.test(m) || m === m.toUpperCase()));
  const trouves = libres.filter((l) =>
    mots.some((m) => new RegExp(`(^|[^\\p{L}\\d])${m.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^\\p{L}\\d])`, 'iu').test(l.nom)),
  );
  return trouves.length === 1 ? trouves[0]!.source : null;
}

/** Endroit où ajouter un départ au bout d'un coffret : derrière son différentiel général s’il y en a un, car tout le reste passe par lui. */
export function boutDuCoffret(racine: Noeud, coffret: Noeud | null): { parent: string; index: number } | null {
  const bus = coffret ? alimentationSeule(coffret).bus : analyserSchema(racine)[0]?.bus;
  if (!bus) return null;
  // Pas le 30 mA d'un circuit (salle de bain) : seul sur le jeu de barres, ou moins sensible que 30 mA.
  const estGeneral = (n: Noeud) => n.type === 'differentiel' && (bus.colonnes.length === 1 || Number(n.proprietes.sensibilite) > 30);
  const general = bus.colonnes.findLast((c) => estGeneral(c.racine))?.racine;
  const parent = general ?? bus.proprietaire;
  return { parent: parent.id, index: parent.enfants.length };
}

export function FenetreNouveauCoffret({ racine, fermer }: { racine: Noeud; fermer: () => void }) {
  useEffect(() => {
    const touche = (e: KeyboardEvent) => e.key === 'Escape' && fermer();
    window.addEventListener('keydown', touche);
    return () => window.removeEventListener('keydown', touche);
  }, [fermer]);
  const coffrets = useMemo(() => listeCoffrets(racine), [racine]);
  // Départs libres : une protection sans rien derrière, ou un câble qui ne mène nulle part (souvent
  // « Alimentation TD2 », directement derrière le 300 mA, sans disjoncteur). Ils peuvent alimenter le
  // nouveau coffret ; aucun disjoncteur n'est alors inventé.
  const libres = useMemo(() => {
    const reperes = numeroter(racine);
    const liste: { source: Source; texte: string; nom: string }[] = [];
    parcourir(racine, (n) => {
      const cable = n.type === 'cable';
      if (n.enfants.length || !(cable || estProtection(typeElement(n.type), n.proprietes))) return;
      const c = coffretDe(racine, n.id);
      const nomC = coffrets.find((x) => x.id === c)?.nom ?? t(NOM_PRINCIPAL);
      const lettre = reperes.get(n.id)?.circuit;
      const nom = String(n.proprietes.nomCircuit ?? '').trim();
      const quoi = cable ? t('Câble libre') : lettre ? t('Circuit {lettre}', { lettre }) : t('Protection');
      liste.push({
        source: cable ? { cable: n.id } : { protection: n.id },
        texte: `${quoi}${nom ? ` « ${nom} »` : ''} (${nomC}) – ${nomPrecis(n)}${cable ? '' : t(' (un câble XVB 3G6 est ajouté)')}`,
        nom: `${nom} ${nomPrecis(n)}`,
      });
    });
    return liste;
  }, [racine, coffrets]);
  const [nom, setNom] = useState('');
  // Par défaut, un seul schéma unifilaire : le coffret est dessiné à sa place, sous ce qui l'alimente
  // (tout part du coffret principal). Son propre onglet seulement si on le demande.
  const [aPart, setAPart] = useState(false);
  // Rien n'est choisi d'office : le programme n'invente ni disjoncteur ni câble.
  const [source, setSource] = useState<Source | null>(null);
  const choisie = (s: Source) => JSON.stringify(s) === JSON.stringify(source);

  /** Raccorde le contenu du coffret (câble → tableau…) à la source choisie, puis affiche son onglet. */
  const raccorder = (contenu: Noeud, tableau: string, src: Source, plan?: Plan, remarques = '') => {
    // Le câble va directement derrière une protection libre ; sinon, nouveau disjoncteur 40 A.
    const cable = contenu.type === 'cable' ? contenu : creerNoeud('cable', { nbConducteurs: 3, section: 6 }, [contenu]);
    // Câble libre existant : il amène déjà le courant ; le coffret s'y raccorde sans les câbles de tête du fichier.
    let sansCable = contenu;
    while (sansCable.type === 'cable' && sansCable.enfants.length === 1) sansCable = sansCable.enfants[0]!;
    const ajout = (r: Noeud): Noeud => {
      if ('cable' in src) return insererEnfant(r, src.cable, sansCable);
      if ('protection' in src) return insererEnfant(r, src.protection, cable);
      const t = src.coffret ? (trouver(r, src.coffret)?.noeud ?? null) : null;
      const bout = boutDuCoffret(r, t);
      if (!bout) return r;
      // Directement derrière le différentiel général, sans disjoncteur (comme « Alimentation TD2 »).
      if (src.direct) return insererEnfant(r, bout.parent, cable, bout.index);
      return insererEnfant(r, bout.parent, creerNoeud('disjoncteur', { calibre: 40 }, [cable]), bout.index);
    };
    modifierDocument((d) => ({
      ...d,
      schema: ajout(d.schema),
      plan: plan ? ajouterPlan(d.plan, plan) : d.plan,
      infos: ajouterRemarques(d.infos, remarques),
    }));
    afficherCoffret(aPart ? tableau : null);
    fermer();
  };

  const creer = () => {
    // Câble d'alimentation : XVB 3G6, la section qui va avec un disjoncteur de 40 A (tableau 4.11).
    const tableau = creerNoeud('tableau', { marque: prochaineMarque(racine), coffretSepare: aPart, nomCoffret: nom.trim() });
    if (!source) {
      afficherMessage(t('Choisissez d’abord ce qui alimente ce coffret.'), 'erreur');
      return;
    }
    raccorder(creerNoeud('cable', { nbConducteurs: 3, section: 6 }, [tableau]), tableau.id, source);
  };

  /** Coffret repris d'un autre fichier (Trikker, Eendraadschema ou UniPos Plan) : son schéma et ses pages de plan. */
  const depuisFichier = async () => {
    try {
      const f = await choisirEtLire();
      if (!f) return;
      const { document: brut, avertissements, remarques } = await lireAutreDossier(f);
      // Nouveaux identifiants : le fichier est peut-être une copie du dossier ouvert (même coffret, même terre).
      const lu = renouvelerIdentifiants(brut.schema, brut.plan);
      const nomFichier = f.nom.replace(/.[^.]+$/, '');
      const contenu = extraireCoffret(lu.schema, racine, nom.trim() || nomFichier, aPart);
      if (!contenu) {
        afficherMessage(t('« {nom} » ne contient pas de tableau : rien à ajouter.', { nom: f.nom }), 'erreur');
        return;
      }
      let tableau = contenu;
      while (tableau.type !== 'tableau') tableau = tableau.enfants[0]!;
      // Le départ dont le nom correspond au fichier (« Alimentation TD2 ») passe avant tout ; sinon, le choix fait.
      const trouve = departDuFichier(libres, nomFichier);
      const src = trouve ?? source;
      if (!src) {
        afficherMessage(
          t('Choisissez d’abord ce qui alimente « {nomFichier} » (aucun départ libre ne porte son nom).', { nomFichier }),
          'erreur',
        );
        return;
      }
      raccorder(contenu, tableau.id, src, lu.plan, remarques);
      const par = trouve
        ? t(' sur « {v1} »', { v1: libres.find((l) => JSON.stringify(l.source) === JSON.stringify(trouve))?.nom.trim() })
        : '';
      afficherMessage(
        t('Coffret ajouté depuis « {nom} »{par} ({v3} « {v4} »).', {
          nom: f.nom,
          par,
          v3: aPart ? 'onglet' : t('dans le même schéma'),
          v4: nomCoffret(tableau),
        }) + avertissements.map((a) => `\n${a}`).join(''),
      );
    } catch (e) {
      afficherMessage(
        e instanceof ErreurFichier || e instanceof ErreurImport
          ? e.message
          : t('Impossible de lire ce fichier : {message}', { message: (e as Error).message }),
        'erreur',
      );
    }
  };

  const choix = (s: Source, texte: string) => (
    <label className="question-choix" key={JSON.stringify(s)}>
      <input type="radio" name="source" checked={choisie(s)} onChange={() => setSource(s)} />
      <span>{texte}</span>
    </label>
  );

  return (
    <div className="fenetre-fond" onMouseDown={(e) => e.target === e.currentTarget && fermer()}>
      <form
        className="fenetre fenetre-questions"
        role="dialog"
        aria-modal="true"
        aria-label={t('Nouveau tableau divisionnaire')}
        onSubmit={(e) => {
          e.preventDefault();
          creer();
        }}
      >
        <header>
          <h2>{t('Nouveau tableau divisionnaire (TD)')}</h2>
          <button type="button" className="icone" aria-label={t('Fermer')} title={t('Fermer — Échap')} onClick={fermer}>
            <X size={18} />
          </button>
        </header>
        <label className="champ-nom-coffret">
          {t('Nom (facultatif) :')}{' '}
          <input value={nom} onChange={(e) => setNom(e.target.value)} placeholder={t('garage, grenier…')} list="noms-coffrets" autoFocus />
          <datalist id="noms-coffrets">
            {['garage', 'grenier', 'cave', 'annexe', 'atelier', t('abri de jardin'), t('étage'), 'appartement'].map((v) => (
              <option key={v} value={v} />
            ))}
          </datalist>
        </label>
        <label className="question-choix">
          <input type="checkbox" checked={aPart} onChange={(e) => setAPart(e.target.checked)} />
          <span>{t('Dans son propre onglet (sinon : dessiné dans le même schéma unifilaire, sous ce qui l’alimente)')}</span>
        </label>
        <fieldset>
          <legend>{t('Il est alimenté par :')}</legend>
          {libres.map((l) => choix(l.source, l.texte))}
          {coffrets.map((c) =>
            choix(
              { coffret: c.id, direct: true },
              t('Directement derrière le différentiel général de : {nom} (sans disjoncteur)', { nom: c.nom }),
            ),
          )}
          {coffrets.map((c) => choix({ coffret: c.id }, t('Un nouveau disjoncteur 40 A et un câble XVB 3G6 dans : {nom}', { nom: c.nom })))}
        </fieldset>
        <p className="aide-fenetre">
          {t(
            'Les valeurs se changent ensuite en cliquant dessus. Le nouveau tableau est dessiné sous ce qui l’alimente (ou à part, si la case du haut est cochée).',
          )}
        </p>
        <footer>
          <button type="button" className="bouton" onClick={fermer}>
            {t('Annuler')}
          </button>
          <button
            type="button"
            className="bouton"
            onClick={depuisFichier}
            title={t('Reprendre le schéma (et les pages du plan) d’un fichier Trikker ou UniPos Plan qui contient ce coffret')}
          >
            {t('Depuis un fichier…')}
          </button>
          <button type="submit" className="bouton bouton-principal">
            {t('Créer le coffret')}
          </button>
        </footer>
      </form>
    </div>
  );
}
