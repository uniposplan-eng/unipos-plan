// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Fenêtre « Vérifier la conformité » : ouverte par le bouton de la barre du schéma, elle liste
// les remarques RGIE, rouges (non conforme) puis orange (à vérifier), groupées par circuit.
// Un clic sur une remarque sélectionne l'élément. Rien n'est signalé pendant qu'on dessine.

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { CircleAlert, CircleCheck, Info, TriangleAlert, X } from 'lucide-react';
import { NOMS_REGLES, verifier, type Gravite, type Remarque } from '../verification/regles';
import type { EpoqueInstallation, NatureInstallation, Noeud } from '../modele/types';
import { modifierDocument, selectionner, useEditeur } from './etat';
import { t } from '../langues';
import { RGIE } from '../config/produit';
import { articlesDe } from '../rgie/livre';
import { LienArticleRgie } from './OngletRgie';
import { useTexteListeAjuste } from './liste-empilee';

const ICONES: Record<Gravite, typeof CircleAlert> = { erreur: CircleAlert, attention: TriangleAlert, info: Info };
/**
 * Vérification de conformité mise de côté le 28/10/2026 (les règles changent, il fallait d'abord
 * trouver comment les tenir à jour), remise le 13/12/2026 à sa demande : la version du RGIE suivie
 * est affichée (RGIE dans config/produit.ts), le texte officiel est contrôlé tous les 3 à 4 mois et
 * les règles arrivent avec les mises à jour du programme (elles marchent hors ligne). Bouton du
 * schéma, choix « Installation » (nouvelle / existante) et « Réalisée » du Document.
 */
export const VERIFICATION_VISIBLE = true;

/** « RGIE Livre 1, version 07 (arrêté royal du …, en vigueur depuis le …). Règles revues le …. » */
export function texteVersionRgie(): string {
  return t('RGIE Livre 1, version {version} (arrêté royal du {arrete}, en vigueur depuis le {vigueur}). Règles revues le {revu}.', {
    version: RGIE.version,
    arrete: RGIE.arrete,
    vigueur: RGIE.vigueur,
    revu: RGIE.revu,
  });
}

/** « 4.4.1.4 (tableau 4.11) », « 8.2.1, 3 et 5 » : les deux mots français dans la langue choisie. */
const articleDit = (article: string): string =>
  article
    .replace(/\(tableau ([\d.]+)\)/, (_, numero: string) => t('(tableau {numero})', { numero }))
    .replace(/^(.*\d) et (\d+)$/, (_, debut: string, fin: string) => t('{debut} et {fin}', { debut, fin }));

// liste-a-traduire (affichée avec t())
export const NOMS_GRAVITES: Record<Gravite, string> = { erreur: 'Non conforme', attention: 'À vérifier', info: 'À faire sur place' };
const GRAVITES: Gravite[] = ['erreur', 'attention', 'info'];

function Ligne({ r }: { r: Remarque }) {
  const Icone = ICONES[r.gravite];
  return (
    <button
      type="button"
      onClick={() => r.noeuds[0] && selectionner({ id: r.noeuds[0], branche: false })}
      title={t('Montrer cet élément sur le schéma')}
    >
      <Icone size={16} className="remarque-icone" aria-label={t(NOMS_GRAVITES[r.gravite])} />
      <span className="remarque-texte">
        <span className="remarque-message">{r.message}</span>
        {r.correction && (
          <span className="remarque-correction">{t('Correction proposée : {correction}', { correction: r.correction })}</span>
        )}
        <span className="remarque-article">
          {t('Règle : {regle} — RGIE Livre 1, art. {article}', {
            regle: t(NOMS_REGLES[r.regle] ?? r.regle),
            article: articleDit(r.article),
          })}
        </span>
        {r.citation && <q className="remarque-citation">{t(r.citation)}</q>}
      </span>
    </button>
  );
}

/** Liens vers les articles cités, à lire dans l'onglet RGIE (13/12/2026). */
function LiensArticles({ r }: { r: Remarque }) {
  const articles = articlesDe(r.article);
  if (!articles.length) return null;
  return (
    <div className="remarque-lire">
      {articles.map((a) => {
        const numero = a.match(/^\d+(?:\.\d+)+(?:\s*[a-z]\b)?/)?.[0] ?? a;
        return (
          <LienArticleRgie key={a} article={a}>
            {t('Lire l’article {article}', { article: numero })}
          </LienArticleRgie>
        );
      })}
    </div>
  );
}

const NATURES: { valeur: NatureInstallation; nom: string }[] = [
  { valeur: '', nom: 'Non précisée' },
  { valeur: 'nouvelle', nom: 'Nouvelle (ou modification importante)' },
  { valeur: 'existante', nom: 'Existante (visite de contrôle)' },
];

/** Choix « installation nouvelle ou existante » (onglet Document et fenêtre de vérification). */
export function ChoixNature({ className }: { className?: string }) {
  const id = useId();
  const nature = useEditeur((e) => e.document.infos.installation.nature);
  // Choix trop long pour la liste (petit écran de PC) : texte un peu réduit au lieu d'être coupé (18/12/2026).
  const liste = useRef<HTMLSelectElement>(null);
  useTexteListeAjuste(liste, t(NATURES.find((n) => n.valeur === nature)?.nom ?? ''));
  return (
    <div className={className}>
      <label htmlFor={id}>{t('Installation')}</label>
      <select
        ref={liste}
        id={id}
        value={nature}
        onChange={(e) =>
          modifierDocument(
            (d) => ({
              ...d,
              infos: { ...d.infos, installation: { ...d.infos.installation, nature: e.target.value as NatureInstallation } },
            }),
            'infos.installation.nature',
          )
        }
      >
        {NATURES.map((n) => (
          <option key={n.valeur} value={n.valeur}>
            {t(n.nom)}
          </option>
        ))}
      </select>
    </div>
  );
}

const EPOQUES: { valeur: EpoqueInstallation; nom: string; aide: string }[] = [
  { valeur: 'avant-1981', nom: 'Avant le 1/10/1981', aide: 'ancienne installation : dérogations de l’article 8.2.1' },
  {
    valeur: 'ancien-rgie',
    nom: 'À partir du 1/10/1981, contrôlée selon l’ancien RGIE',
    aide: 'dérogations de l’article 8.2.2',
  },
  {
    valeur: '2020-2023',
    nom: 'Commencée du 1/6/2020 au 31/5/2023',
    aide: 'dérogations de l’article 6.5.8.1 : plus de 8 circuits par différentiel 30 mA admis',
  },
  { valeur: 'actuel', nom: 'Commencée à partir du 1/6/2023', aide: 'RGIE actuel, aucune dérogation' },
  {
    valeur: '',
    nom: 'Parties d’époques différentes, ou je ne sais pas',
    aide: 'cochez « Partie ancienne » ou « ancien RGIE » sur le tableau, le différentiel ou le disjoncteur concerné',
  },
];

/** Enregistre la nature et l'époque de l'installation (onglet Document). */
function reglerInstallation(nature: NatureInstallation, epoque: EpoqueInstallation): void {
  modifierDocument(
    (d) => ({ ...d, infos: { ...d.infos, installation: { ...d.infos.installation, nature, epoque } } }),
    'infos.installation.nature',
  );
}

/** Choix de l'époque d'une installation existante (onglet Document et fenêtre de vérification). */
export function ChoixEpoque({ className }: { className?: string }) {
  const id = useId();
  const { nature, epoque } = useEditeur((e) => e.document.infos.installation);
  if (nature !== 'existante') return null;
  return <ListeEpoque className={className} id={id} nature={nature} epoque={epoque ?? ''} />;
}

function ListeEpoque({
  className,
  id,
  nature,
  epoque,
}: {
  className?: string;
  id: string;
  nature: NatureInstallation;
  epoque: EpoqueInstallation;
}) {
  const liste = useRef<HTMLSelectElement>(null);
  useTexteListeAjuste(liste, t(EPOQUES.find((n) => n.valeur === epoque)?.nom ?? ''));
  return (
    <div className={className}>
      <label htmlFor={id}>{t('Réalisée')}</label>
      <select ref={liste} id={id} value={epoque} onChange={(e) => reglerInstallation(nature, e.target.value as EpoqueInstallation)}>
        {EPOQUES.map((n) => (
          <option key={n.valeur} value={n.valeur}>
            {t(n.nom)}
          </option>
        ))}
      </select>
    </div>
  );
}

/**
 * Questions posées avant chaque vérification (demande du 9/10) : installation nouvelle ou
 * existante et, si elle existe, son époque ; elles orientent les dérogations (RGIE 8.2).
 * Les réponses sont gardées dans le dossier et proposées la fois suivante.
 */
export function QuestionsVerification({ lancer, fermer }: { lancer: () => void; fermer: () => void }) {
  const actuel = useEditeur((e) => e.document.infos.installation);
  const [nature, setNature] = useState<NatureInstallation>(actuel.nature);
  const [epoque, setEpoque] = useState<EpoqueInstallation>(actuel.epoque ?? '');
  const valider = () => {
    reglerInstallation(nature, nature === 'existante' ? epoque : '');
    lancer();
  };

  useEffect(() => {
    const touche = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      fermer();
    };
    window.addEventListener('keydown', touche, true);
    return () => window.removeEventListener('keydown', touche, true);
  }, [fermer]);

  const choix = <T extends string>(nom: string, valeur: T, courant: T, regler: (v: T) => void, texte: string, aide?: string) => (
    <label className="question-choix">
      <input type="radio" name={nom} checked={courant === valeur} onChange={() => regler(valeur)} />
      <span>
        {texte}
        {aide && <small>{aide}</small>}
      </span>
    </label>
  );

  return (
    <div className="fenetre-fond" onMouseDown={(e) => e.target === e.currentTarget && fermer()}>
      <form
        className="fenetre fenetre-questions"
        role="dialog"
        aria-modal="true"
        aria-label={t('Avant la vérification')}
        onSubmit={(e) => {
          e.preventDefault();
          valider();
        }}
      >
        <header>
          <h2>{t('Avant la vérification')}</h2>
          <button type="button" className="icone" aria-label={t('Fermer')} title={t('Fermer — Échap')} onClick={fermer}>
            <X size={18} />
          </button>
        </header>
        <fieldset>
          <legend>{t('Cette installation est :')}</legend>
          {choix('nature', 'nouvelle', nature, setNature, t('Nouvelle'), t('ou modification, extension importante'))}
          {choix('nature', 'existante', nature, setNature, t('Existante'), t('visite de contrôle, mise en conformité'))}
        </fieldset>
        {nature === 'existante' && (
          <fieldset>
            <legend>{t('Elle a été réalisée :')}</legend>
            {EPOQUES.map((x) => (
              <span key={x.valeur}>{choix('epoque', x.valeur, epoque, setEpoque, t(x.nom), t(x.aide))}</span>
            ))}
          </fieldset>
        )}
        <footer>
          <button type="button" className="bouton" onClick={fermer}>
            {t('Annuler')}
          </button>
          <button type="submit" className="bouton bouton-principal" autoFocus>
            {t('Lancer la vérification')}
          </button>
        </footer>
      </form>
    </div>
  );
}

/** Remarques d'une gravité, groupées par circuit (dans l'ordre des lettres ; l'installation entière en premier). */
function Groupe({ gravite, remarques }: { gravite: Gravite; remarques: Remarque[] }) {
  const parCircuit = new Map<string, Remarque[]>();
  for (const r of remarques) {
    const cle = r.circuit ?? '';
    parCircuit.set(cle, [...(parCircuit.get(cle) ?? []), r]);
  }
  const cles = [...parCircuit.keys()].sort((a, b) => a.length - b.length || a.localeCompare(b, 'fr', { numeric: true }));
  return (
    <section className={`verification-groupe verification-${gravite}`}>
      <h3>
        {t(NOMS_GRAVITES[gravite])} ({remarques.length})
      </h3>
      {cles.map((cle) => (
        <div key={cle}>
          <h4>{cle ? t('Circuit {cle}', { cle }) : t('Installation')}</h4>
          <ul className="remarques">
            {parCircuit.get(cle)!.map((r, i) => (
              <li key={i} className={`remarque remarque-${r.gravite}`}>
                <Ligne r={r} />
                <LiensArticles r={r} />
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}

/** Fenêtre de la vérification ; elle se met à jour si on corrige le schéma pendant qu'elle est ouverte. */
export function FenetreVerification({ racine, fermer }: { racine: Noeud; fermer: () => void }) {
  const { nature, epoque } = useEditeur((e) => e.document.infos.installation);
  const reseau = useEditeur((e) => e.document.infos.reseau);
  const remarques = useMemo(() => verifier(racine, nature, epoque, reseau), [racine, nature, epoque, reseau]);
  const nombre = (g: Gravite) => remarques.filter((r) => r.gravite === g).length;

  useEffect(() => {
    // Échap ferme seulement la fenêtre (sans désélectionner l'élément montré).
    const echap = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      fermer();
    };
    window.addEventListener('keydown', echap, true);
    return () => window.removeEventListener('keydown', echap, true);
  }, [fermer]);

  return (
    <section className="fenetre-verification" role="dialog" aria-label={t('Vérification de la conformité')}>
      <header>
        <h2>{t('Vérification de la conformité')}</h2>
        <button type="button" className="icone" aria-label={t('Fermer')} title={t('Fermer — Échap')} onClick={fermer}>
          <X size={18} />
        </button>
      </header>
      <p className="aide verification-version">{texteVersionRgie()}</p>
      <div className="verification-compteurs">
        {GRAVITES.filter((g) => g !== 'info' || nombre(g) > 0).map((g) => (
          <span key={g} className={`compteur compteur-${g}`}>
            {nombre(g)} {t(NOMS_GRAVITES[g]).replace(/^./, (x) => x.toLowerCase())}
          </span>
        ))}
      </div>
      <ChoixNature className="verification-nature" />
      <ChoixEpoque className="verification-nature" />
      {nature === '' && (
        <p className="aide verification-nature-aide">
          {t(
            'Choisissez « Nouvelle » ou « Existante » : ce qui est permis dans une installation existante (RGIE 8.2) reste « à vérifier » tant que ce n’est pas précisé.',
          )}
        </p>
      )}
      <div className="verification-corps">
        {nombre('erreur') === 0 && (
          <p className="verification-aucune">
            <CircleCheck size={18} /> {t('Aucune non-conformité trouvée sur les règles vérifiées.')}
          </p>
        )}
        {GRAVITES.map((g) => {
          const liste = remarques.filter((r) => r.gravite === g);
          return liste.length ? <Groupe key={g} gravite={g} remarques={liste} /> : null;
        })}
      </div>
      <p className="aide verification-pied">
        <strong>{t('Aide à la vérification : ne remplace pas le contrôle par un organisme agréé.')}</strong>{' '}
        {t(
          '« Non conforme » : le RGIE l’écrit en toutes lettres (article cité). « À vérifier » : le schéma ne permet pas de trancher. Seul ce qui est dessiné est vérifié. Pour une partie existante, cochez sur son tableau, différentiel ou disjoncteur « Partie ancienne » (avant le 1/10/1981, article 8.2.1) ou « ancien RGIE » (contrôlée selon l’ancien RGIE, article 8.2.2) : ses dérogations s’appliquent.',
        )}
      </p>
    </section>
  );
}
