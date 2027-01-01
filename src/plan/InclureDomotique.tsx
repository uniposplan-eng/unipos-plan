// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// « Inclure ma domotique » dans l'onglet Schéma (sa façon du 2/12/2026) : la domotique préparée sur le
// plan, finie par « J'ai fini ma domotique », attend sans lettre ni ampérage (« ? »). Une petite fenêtre
// flottante la montre ; on la glisse sur un différentiel du schéma unifilaire, ou on choisit
// « Incorporer dans » avec ses lettres (ex. D, E, H) : lettres et ampérages se remplissent alors seuls.

import { useMemo, useRef, useState } from 'react';
import { Cpu, X } from 'lucide-react';
import { afficherMessage, changerOnglet, useEditeur } from '../editeur/etat';
import { demander } from '../editeur/commandes-fichier';
import { GrosBouton } from '../editeur/BarreBoutons';
import { trouver } from '../modele/arbre';
import { lettresEnDouble } from '../modele/numerotation';
import {
  alimentationSeule,
  construireDomotique,
  lettresDecalees,
  lettresDomotique,
  parentDomotique,
  rolesCircuits,
} from './domotique-plan';
import { ChampLettre, LettresEnDouble, sansMarque } from './LettresDomotique';
import {
  abandonnerDomotique,
  finirPreparationDomotique,
  montrerInclusionDomotique,
  reprendrePreparationDomotique,
  terminerDomotique,
  useEtatPlan,
} from './etat-plan';
import { differentielsPossibles, NOUVEAU_DIFFERENTIEL, parentNouveauCircuit } from './raccorder';
import { ApercuDomotique } from './ApercuDomotique';
import { nomRole } from './FenetreDomotique';
import { t } from '../langues';

/**
 * Bouton de la barre du schéma : dès qu'une domotique est en préparation sur le plan (sa remarque du
 * 2/12/2026 : venu dans le schéma sans avoir touché « J'ai fini ma domotique », il ne trouvait pas
 * comment l'ajouter). Il finit alors la préparation, puis montre la petite fenêtre.
 */
export function BoutonInclureDomotique() {
  const prevue = useEditeur((e) => !!e.document.plan.domotique);
  const finie = useEditeur((e) => !!e.document.plan.domotique?.finie);
  const ouverte = useEtatPlan((e) => e.inclureDomotique);
  if (!prevue) return null;
  return (
    <GrosBouton
      icone={Cpu}
      texte={t('Inclure ma domotique')}
      actif={ouverte}
      titre={t('La domotique préparée sur le plan : la glisser sur un différentiel, ou taper ses lettres')}
      onClick={() => {
        if (!finie) finirPreparationDomotique();
        montrerInclusionDomotique(!ouverte || !finie);
      }}
    />
  );
}

export function FenetreInclureDomotique() {
  const document = useEditeur((e) => e.document);
  const ouverte = useEtatPlan((e) => e.inclureDomotique);
  const p = document.plan.domotique;
  const [lettresVoulues, setLettres] = useState<(string | undefined)[] | undefined>(p?.lettres);
  const [sous, setSous] = useState('');
  // Fenêtre glissée par son titre.
  const [place, setPlace] = useState<{ x: number; y: number } | null>(null);
  const glisse = useRef<{ dx: number; dy: number } | null>(null);
  const boite = useRef<HTMLElement>(null);
  // Domotique glissée vers le schéma : position du petit carré qui suit le pointeur.
  const [porte, setPorte] = useState<{ x: number; y: number; dans: string | null } | null>(null);

  const prevue = p ? alimentationSeule({ ...p, lettres: lettresVoulues }) : null;
  const vrai = useMemo(() => (prevue ? { ...document, plan: { ...document.plan, domotique: prevue } } : null), [document, lettresVoulues]);
  const differentiels = useMemo(() => differentielsPossibles(document.schema).filter((d) => d.repere), [document.schema]);
  // Sous le 300 mA si on l'a répondu aux questions (3/12/2026), sinon sous le dernier 30 mA.
  const office = differentiels.find((d) => d.id === (p ? parentDomotique(document.schema, p) : parentNouveauCircuit(document.schema)));
  const officeRepondu = p?.differentiel === 300 && !!office && office.sensibilite > 30;
  const sousChoisi = sous === NOUVEAU_DIFFERENTIEL || differentiels.some((d) => d.id === sous) ? sous : '';
  const roles = prevue ? rolesCircuits(prevue) : [];
  const auto = useMemo(
    () =>
      vrai && prevue
        ? lettresDomotique({ ...vrai, plan: { ...vrai.plan, domotique: { ...prevue, lettres: undefined } } }, sousChoisi || undefined)
        : [],
    [vrai, sousChoisi],
  );
  const finales = useMemo(() => (vrai ? lettresDomotique(vrai, sousChoisi || undefined) : []), [vrai, sousChoisi]);
  const doubles = useMemo(() => {
    if (!vrai) return [];
    const c = construireDomotique(vrai, sousChoisi || undefined);
    return c ? lettresEnDouble(c.doc.schema).filter((l) => finales.some((f) => f.lettre === l)) : [];
  }, [vrai, sousChoisi, finales]);
  const decales = useMemo(() => (vrai ? lettresDecalees(vrai, sousChoisi || undefined) : []), [vrai, sousChoisi]);

  if (!ouverte || !p?.finie || !prevue) return null;

  const changerLettre = (i: number, l: string) => {
    const lettres = roles.map((_, k) => (k === i ? l : lettresVoulues?.[k]));
    lettres[i] = l && l !== sansMarque(auto[i]?.lettre ?? '') ? l : undefined;
    setLettres(lettres.some(Boolean) ? lettres : undefined);
  };
  const incorporer = (dans?: string) => {
    const lettres = terminerDomotique(prevue, dans, lettresVoulues);
    setLettres(undefined);
    setSous('');
    afficherMessage(t('Domotique mise dans le schéma unifilaire (circuits {lettres}).', { lettres: lettres.join(', ') }));
  };
  /** Le différentiel sous le pointeur (ou celui du symbole lâché : son disjoncteur, sa ligne…). */
  const differentielSous = (x: number, y: number): string | null => {
    const id = globalThis.document.elementFromPoint(x, y)?.closest('[data-noeud]')?.getAttribute('data-noeud');
    if (!id) return null;
    const ids = new Set(differentiels.map((d) => d.id));
    if (ids.has(id)) return id;
    const pos = trouver(document.schema, id);
    return [...(pos?.ancetres ?? [])].reverse().find((a) => ids.has(a.id))?.id ?? null;
  };

  return (
    <aside
      ref={boite}
      className="schema-flottant-domotique inclure-domotique"
      aria-label={t('Inclure ma domotique')}
      style={place ? { left: place.x, top: place.y, right: 'auto', bottom: 'auto' } : undefined}
    >
      <header
        title={t('Glisser pour déplacer')}
        onPointerDown={(e) => {
          if ((e.target as HTMLElement).closest('button')) return;
          const r = boite.current?.getBoundingClientRect();
          const parent = boite.current?.offsetParent?.getBoundingClientRect();
          if (!r || !parent) return;
          glisse.current = { dx: e.clientX - r.left + parent.left, dy: e.clientY - r.top + parent.top };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const g = glisse.current;
          if (g) setPlace({ x: Math.max(0, e.clientX - g.dx), y: Math.max(0, e.clientY - g.dy) });
        }}
        onPointerUp={() => (glisse.current = null)}
      >
        <strong>{t('Inclure ma domotique')}</strong>
        <button
          type="button"
          className="icone"
          aria-label={t('Fermer')}
          title={t('Fermer')}
          onClick={() => montrerInclusionDomotique(false)}
        >
          <X size={16} />
        </button>
      </header>
      <div
        className="inclure-domotique-dessin"
        title={t('Glisser sur un différentiel du schéma unifilaire')}
        onPointerDown={(e) => {
          setPorte({ x: e.clientX, y: e.clientY, dans: null });
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        // Le petit carré qui suit le pointeur dit où la domotique ira (sa remarque du 2/12/2026 : il
        // n'arrivait pas à la mettre dans le schéma, sans savoir pourquoi).
        onPointerMove={(e) => porte && setPorte({ x: e.clientX, y: e.clientY, dans: differentielSous(e.clientX, e.clientY) })}
        onPointerUp={(e) => {
          if (!porte) return;
          setPorte(null);
          // Lâchée sur la petite fenêtre elle-même : rien.
          if (boite.current?.contains(globalThis.document.elementFromPoint(e.clientX, e.clientY))) return;
          const dans = differentielSous(e.clientX, e.clientY);
          if (dans) incorporer(dans);
          else afficherMessage(t('Lâchez la domotique sur un différentiel du schéma unifilaire.'));
        }}
        onPointerCancel={() => setPorte(null)}
      >
        <ApercuDomotique doc={vrai!} sous={sousChoisi || undefined} titre="" sansLettres />
      </div>
      <p className="aide">{t('Glissez ce dessin sur un différentiel du schéma, ou choisissez ci-dessous.')}</p>
      <label className="choix-differentiel">
        <span>{t('Incorporer dans')}</span>
        <select value={sousChoisi} onChange={(e) => setSous(e.target.value)}>
          <option value="">
            {officeRepondu
              ? t('Comme répondu : sous {repere} ({sensibilite} mA)', { repere: office.repere, sensibilite: office.sensibilite })
              : office
                ? t('Je ne sais pas : sous {repere}, le dernier 30 mA', { repere: office.repere })
                : t('Je ne sais pas : le dernier différentiel')}
          </option>
          {differentiels.map((d) => (
            <option key={d.id} value={d.id}>{`${d.repere} (${d.sensibilite} mA)`}</option>
          ))}
          <option value={NOUVEAU_DIFFERENTIEL}>{t('Nouveau différentiel 30 mA')}</option>
        </select>
      </label>
      <div className="lettres-domotique" role="group" aria-label={t('Lettres des circuits')}>
        <span>{t('Lettres des circuits :')}</span>
        {roles.map((role, i) => (
          <ChampLettre
            key={i}
            nom={nomRole(
              role,
              roles.filter((x) => x === 'lampes').length > 1 ? roles.slice(0, i + 1).filter((x) => x === 'lampes').length : 0,
              prevue.boutons === 'alimentation',
            )}
            lettre={sansMarque(finales[i]?.lettre ?? '')}
            changer={(l) => changerLettre(i, l)}
          />
        ))}
        <LettresEnDouble doubles={doubles} />
        {decales.length > 0 && (
          <p className="aide avertissement" role="status">
            {t('Attention : ces circuits du schéma changeraient de lettre : {liste}. Choisissez une lettre libre pour les garder.', {
              liste: decales.join(', '),
            })}
          </p>
        )}
      </div>
      <footer className="inclure-domotique-boutons">
        {/* Plus d'« Abandonner » ici (sa remarque du 2/12/2026 : abandonnée, il perdait tous ses points) :
            la croix ferme la fenêtre sans rien changer, « Modifier sur le plan » reprend la préparation. */}
        <button
          type="button"
          className="bouton"
          onClick={() => {
            reprendrePreparationDomotique();
            setLettres(undefined);
            changerOnglet('plan');
            afficherMessage(t('La domotique est de nouveau en préparation sur le plan : rien n’est perdu.'));
          }}
        >
          {t('Modifier sur le plan')}
        </button>
        <button
          type="button"
          className="bouton"
          onClick={async () => {
            const oui = await demander(
              t(
                'Abandonner la domotique ? Les boutons et les lampes restent sur le plan, comme des points ordinaires « à raccorder » ; seules leurs liaisons sont retirées.',
              ),
              t('Abandonner la domotique'),
              t('Garder la domotique'),
            );
            if (!oui) return;
            abandonnerDomotique();
            setLettres(undefined);
          }}
        >
          {t('Abandonner…')}
        </button>
        <button type="button" className="bouton bouton-principal" onClick={() => incorporer(sousChoisi || undefined)}>
          {t('Incorporer')}
        </button>
      </footer>
      {porte && (
        <div
          className={`domotique-portee${porte.dans ? ' sur-differentiel' : ''}`}
          style={{ left: porte.x + 12, top: porte.y + 12 }}
          aria-hidden="true"
        >
          {porte.dans
            ? t('Lâcher ici : sous {repere}', { repere: differentiels.find((d) => d.id === porte.dans)?.repere ?? '' })
            : t('Glissez sur un différentiel')}
        </div>
      )}
    </aside>
  );
}
