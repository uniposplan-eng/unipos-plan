// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Fenêtre « Créer une domotique » du plan (demande de l’utilisateur du 21/11/2026, revue le 22/11, le
// 23/11 et le 2/12) : trois questions avec un exemple (sans lettre ni ampérage). La domotique se prépare
// ensuite sur le plan et entre dans le schéma par « Inclure ma domotique » (InclureDomotique.tsx).

import { useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { afficherMessage, useEditeur } from '../editeur/etat';
import type { DomotiquePrevue } from '../modele/plan';
import { alimentationSeule, enLignes, circuitDeLampe, symbolesDomotique, type RoleCircuitDomotique } from './domotique-plan';
import { changerCircuitLampes, commencerDomotique, noeudsChoisisPlan, useEtatPlan } from './etat-plan';
import { entreeDomotique, NOUVEAU_DIFFERENTIEL } from './raccorder';
import { t } from '../langues';
import { ApercuDomotique, exempleDomotique } from './ApercuDomotique';

type Reponses = Partial<DomotiquePrevue>;
type Question = 'boutons' | 'disjoncteurs' | 'telerupteur' | 'differentiel';
const QUESTIONS: readonly Question[] = ['boutons', 'disjoncteurs', 'telerupteur', 'differentiel'];
/** « Alimentation seule » : un disjoncteur et un télérupteur toujours, seulement le différentiel à choisir. */
const questionsDe = (r: Reponses): readonly Question[] => (r.boutons === 'alimentation' ? ['boutons', 'differentiel'] : QUESTIONS);

/**
 * Questions en mots d'électricien (essai du 22/11/2026) : d'abord comment les boutons arrivent au
 * module, puis combien de disjoncteurs pour le module et les lampes (1 = tout sur le même).
 */
const CHOIX: Record<Question, readonly (string | number)[]> = {
  boutons: ['bus-apart', 'bus-module', 'sans-fil', 'alimentation'],
  // « Tout sur le même » en dernier : aucun fabricant ne le montre (recherche du 22/11/2026).
  disjoncteurs: [2, 3, 4, 1],
  // Avec ou sans télérupteur devant les lampes (sa demande du 23/11/2026).
  telerupteur: ['sans', 'avec'],
  // 300 mA d'abord : beaucoup mettent l'éclairage sur le différentiel général (sa remarque du 3/12/2026).
  differentiel: [300, 30],
};

/** Nom court d'un circuit de la domotique, à côté de sa lettre. */
export function nomRole(role: RoleCircuitDomotique, k: number, alimentation = false): string {
  if (role === 'tout') return alimentation ? t('Alimentation et lampes') : t('Carte et lampes');
  if (role === 'carte') return t('Carte');
  if (role === 'bus') return t('Bus');
  return k ? t('Lampes {n}', { n: k }) : t('Lampes');
}

function titre(q: Question): string {
  if (q === 'boutons') return t('Comment les boutons-poussoirs arrivent-ils au module ?');
  if (q === 'telerupteur') return t('Les lampes passent-elles par un télérupteur ?');
  if (q === 'differentiel') return t('Sur quel différentiel va la domotique ?');
  return t('Combien de disjoncteurs pour le module et les lampes ?');
}

function texteChoix(q: Question, v: string | number, r: Reponses): string {
  if (q === 'differentiel')
    return v === 300 ? t('Sur le différentiel général 300 mA, comme l’éclairage le plus souvent') : t('Sur un différentiel 30 mA');
  if (q === 'telerupteur') {
    if (v === 'avec') return t('Oui : un télérupteur entre la sortie du module et la lampe (un pour les lampes commandées ensemble)');
    return enLignes(avec(r, q, v))
      ? t('Non : un relais entre la commande et la lampe')
      : t('Non : les sorties du module alimentent directement les lampes');
  }
  // Bus à part : il a toujours son disjoncteur en plus ; le dire, sinon « 1 » semble faux quand on voit
  // deux disjoncteurs dans l'exemple (sa remarque du 26/11/2026).
  if (q === 'disjoncteurs' && r.boutons === 'bus-apart')
    return [
      t('1 : le module de sorties et les lampes sur le même disjoncteur, plus celui du bus des boutons'),
      t('2 : un pour le module de sorties, un pour les lampes, plus celui du bus des boutons'),
      t('3 : un pour le module de sorties, deux pour les lampes, plus celui du bus des boutons'),
      t('4 : un pour le module de sorties, trois pour les lampes, plus celui du bus des boutons'),
    ][Number(v) - 1]!;
  if (q === 'disjoncteurs')
    return [
      t('1 : le module et les lampes sur le même disjoncteur'),
      t('2 : un pour le module, un pour les lampes'),
      t('3 : un pour le module, deux pour les lampes'),
      t('4 : un pour le module, trois pour les lampes'),
    ][Number(v) - 1]!;
  return {
    'bus-apart': t('Par un câble bus (TGGF) qui a sa propre alimentation et son disjoncteur'),
    'bus-module': t('Par un câble bus (TGGF) qui part directement du module'),
    'sans-fil': t('Sans fil (commandes à pile ou radio)'),
    alimentation: t(
      'Sans carte de sorties : le module Alimentation seul, puis bouton-poussoir → télérupteur → lampe sur chaque ligne (un disjoncteur)',
    ),
  }[String(v)]!;
}

/** Réponses avec ce choix (les autres questions gardent leur réponse, ou la plus simple). */
function avec(r: Reponses, q: Question, v: string | number): DomotiquePrevue {
  const p: DomotiquePrevue = {
    alimentation: r.alimentation ?? 'separe',
    boutons: r.boutons ?? 'bus-apart',
    circuitsLampes: r.circuitsLampes ?? 1,
    telerupteur: r.telerupteur,
    differentiel: r.differentiel,
  };
  if (q === 'differentiel') return { ...p, differentiel: v === 30 ? 30 : 300 };
  if (q === 'telerupteur') return { ...p, telerupteur: v === 'avec' };
  if (q === 'boutons') return alimentationSeule({ ...p, boutons: v as DomotiquePrevue['boutons'] });
  const n = Number(v);
  return { ...p, alimentation: n === 1 ? 'un' : 'separe', circuitsLampes: Math.max(1, n - 1) };
}

/** Réponse déjà donnée à cette question. */
function reponse(r: Reponses, q: Question): string | number | undefined {
  if (q === 'boutons') return r.boutons;
  if (q === 'telerupteur') return r.telerupteur === undefined ? undefined : r.telerupteur ? 'avec' : 'sans';
  if (q === 'differentiel') return r.differentiel;
  if (!r.alimentation) return undefined;
  return r.alimentation === 'un' ? 1 : (r.circuitsLampes ?? 1) + 1;
}

export function FenetreDomotique({ fermer }: { fermer: () => void }) {
  const [r, setR] = useState<Reponses>({});
  // Les questions seulement (2/12/2026) : la fin de la domotique se fait par « J'ai fini ma domotique »,
  // puis « Inclure ma domotique » dans l'onglet Schéma (InclureDomotique.tsx). L'ancienne étape
  // « où la mettre dans le coffret », qui ne s'ouvrait plus, est retirée.
  const [n, setN] = useState(0);
  const [survol, setSurvol] = useState<string | number | null>(null);

  useEffect(() => {
    const touche = (e: KeyboardEvent) => e.key === 'Escape' && fermer();
    addEventListener('keydown', touche);
    return () => removeEventListener('keydown', touche);
  }, [fermer]);

  const questions = questionsDe(r);
  const derniere = n >= questions.length - 1;
  const q = questions[Math.min(n, questions.length - 1)]!;
  const choisie = reponse(r, q);
  const montree = survol ?? choisie ?? CHOIX[q][0]!;
  const exemple = useMemo(() => exempleDomotique(avec(r, q, montree)), [r, q, montree]);
  const prevue: DomotiquePrevue = alimentationSeule({
    alimentation: r.alimentation ?? 'separe',
    boutons: r.boutons ?? 'bus-apart',
    circuitsLampes: r.alimentation === 'un' ? 1 : (r.circuitsLampes ?? 1),
    telerupteur: r.telerupteur,
    differentiel: r.differentiel,
  });

  // Seule la question posée reçoit la réponse (sinon la suivante paraissait déjà répondue).
  const repondre = (v: string | number) => {
    const p = avec(r, q, v);
    setR(
      q === 'boutons'
        ? { ...r, boutons: p.boutons }
        : q === 'telerupteur'
          ? { ...r, telerupteur: p.telerupteur }
          : q === 'differentiel'
            ? { ...r, differentiel: p.differentiel }
            : { ...r, alimentation: p.alimentation, circuitsLampes: p.circuitsLampes },
    );
  };

  const commencer = () => {
    commencerDomotique(prevue);
    fermer();
    afficherMessage(
      t(
        'Domotique en préparation : posez les lampes et les boutons sur le plan, puis reliez chaque bouton à ce qu’il commande. À la fin, « J’ai fini ma domotique », puis « Inclure ma domotique » dans l’onglet Schéma.',
      ),
    );
  };

  return (
    <div className="fenetre-fond" onMouseDown={(e) => e.target === e.currentTarget && fermer()}>
      <div
        className="fenetre fenetre-questions fenetre-guide fenetre-domotique"
        role="dialog"
        aria-modal="true"
        aria-label={t('Créer une domotique')}
      >
        <header>
          <h2>{t('Créer une domotique')}</h2>
          <button type="button" className="icone" aria-label={t('Fermer')} title={t('Fermer — Échap')} onClick={fermer}>
            <X size={18} />
          </button>
        </header>
        <fieldset>
          <legend>{`${t('Étape {n} sur {total}', { n: Math.min(n, questions.length - 1) + 1, total: questions.length })} : ${titre(q)}`}</legend>
          <div className="domotique-questions">
            <div className="guide-choix domotique-reponses">
              {CHOIX[q].map((v) => (
                <button
                  key={String(v)}
                  type="button"
                  className={`bouton choix-domotique${choisie === v ? ' bouton-principal' : ''}`}
                  aria-pressed={choisie === v}
                  onClick={() => repondre(v)}
                  onMouseEnter={() => setSurvol(v)}
                  onMouseLeave={() => setSurvol(null)}
                  onFocus={() => setSurvol(v)}
                  onBlur={() => setSurvol(null)}
                >
                  {texteChoix(q, v, r)}
                </button>
              ))}
            </div>
            {/* Sans lettre ni ampérage (« ? ») : ceux d'un exemple faisaient croire aux siens (sa remarque
                du 2/12/2026) ; ils se remplissent à « Inclure ma domotique ». */}
            <ApercuDomotique
              doc={exemple}
              sous={exemple.plan.domotique?.differentiel === 30 ? NOUVEAU_DIFFERENTIEL : undefined}
              titre={t('Exemple : votre schéma unifilaire ressemblera à ceci')}
              sansLettres
            />
          </div>
        </fieldset>
        <footer>
          {n > 0 && (
            <button type="button" className="bouton" onClick={() => setN(n - 1)}>
              {t('Précédent')}
            </button>
          )}
          {derniere ? (
            <button type="button" className="bouton bouton-principal" disabled={choisie === undefined} onClick={commencer}>
              {t('Commencer sur le plan')}
            </button>
          ) : (
            <button type="button" className="bouton bouton-principal" disabled={choisie === undefined} onClick={() => setN(n + 1)}>
              {t('Suivant')}
            </button>
          )}
        </footer>
      </div>
    </div>
  );
}

/**
 * Domotique en préparation avec plusieurs disjoncteurs pour les lampes : sur quel circuit vont les
 * lampes choisies (d'office le premier).
 */
export function CircuitLampesDomotique({ compact = false }: { compact?: boolean }) {
  const document = useEditeur((e) => e.document);
  const selection = useEtatPlan((e) => e.selection);
  const prevue = document.plan.domotique;
  const choisis = useMemo(() => {
    if (!prevue || prevue.circuitsLampes < 2 || prevue.alimentation === 'un') return [];
    const ids = new Set(noeudsChoisisPlan());
    // Les lampes de la domotique, reliées ou pas encore (26/11/2026 : elles attendent sur le plan).
    return document.plan.libres.filter(
      (n) => ids.has(n.id) && !entreeDomotique(n) && ('circuitDomotique' in n.proprietes || symbolesDomotique(document).includes(n)),
    );
  }, [document, prevue, selection]);
  if (!prevue || !choisis.length) return null;
  const actuel = new Set(choisis.map((n) => circuitDeLampe(n, prevue)));
  // Pas encore de lettre pendant la préparation : « Lampes 1 », « Lampes 2 »…
  return (
    <div className={compact ? 'ajouter-a' : 'proprietes-actions'} role="group" aria-label={t('Circuit des lampes')}>
      <span>{t('Circuit des lampes :')}</span>
      {Array.from({ length: prevue.circuitsLampes }, (_, i) => (
        <button
          key={i}
          type="button"
          className={actuel.size === 1 && actuel.has(i + 1) ? 'actif' : undefined}
          aria-pressed={actuel.size === 1 && actuel.has(i + 1)}
          onClick={() => changerCircuitLampes(i + 1)}
        >
          {t('Lampes {n}', { n: i + 1 })}
        </button>
      ))}
    </div>
  );
}
