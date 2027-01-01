// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Onglet « Matériel » (demande de l'auteur du 10/12/2026) : le métré estimé d'après le schéma et le
// plan, à compléter avec le client. Chaque quantité se change, chaque ligne se retire ou se remet,
// on en ajoute à la main ; tout est gardé dans le dossier (document.metre). Les réglages de
// l'estimation (hauteur sous plafond, marge des câbles, coffret…) sont à gauche.

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  FileDown,
  FileSpreadsheet,
  PackagePlus,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  RotateCcw,
} from 'lucide-react';
import { BarreBoutons, GrosBouton, Groupe } from './BarreBoutons';
import { afficherMessage, changerOnglet, lireEtat, modifierDocument, useEditeur } from './etat';
import { enregistrerOctets } from './fichiers';
import { demander } from './commandes-fichier';
import { nouvelId } from '../modele/document';
import { modifierProprietes } from '../modele/arbre';
import { numeroter } from '../modele/numerotation';
import { formatNombre } from '../modele/format';
import type { DocumentUnipos } from '../modele/types';
import {
  NOM_MAX,
  type AjoutMetre,
  boitiersADisposer,
  clesAJour,
  metreEstime,
  coffretsSansGoulotte,
  CATEGORIES_METRE,
  REGLAGES_METRE,
  reglagesSurs,
  type DimensionsMaison,
  texteUnite,
  uniteSure,
  UNITES_METRE,
  nombreGarde,
  type LigneFinale,
  type ChoixCatalogue,
  type MetreDossier,
  type UniteMetre,
  type PieceMesuree,
  type ReglagesMetre,
} from '../materiel/metre';
import { lireMesure } from '../plan/pieces';
import { CATALOGUE, PRECISIONS, TAILLES, type ArticleCatalogue } from '../materiel/catalogue';
import { RappelMateriel } from './RappelMateriel';
import { CommentCompte } from './CommentCompte';
import { ApercuMateriel, optionsPdfMateriel } from './ApercuMateriel';
import { coffretsNonPoses, echelleDuPlan, posesDuPlan, utpSansDepart, type SourceEchelle } from '../materiel/longueurs';
import { csvMetre, metreDuDossier, type MesuresAngleDroit } from '../materiel/dossier';
import { aDesChangements, avecDesignation, avecQuantite, avecUnite, sansChangements, sansLigne } from '../materiel/modifier-ligne';
import { t, tn } from '../langues';
import { construirePages } from '../impression/pages';
import { articlesRetenus, retenirArticle, useReglages } from '../config/reglages';

export function changerMetre(changer: (m: MetreDossier) => MetreDossier, cleFusion?: string): void {
  modifierDocument(
    (d: DocumentUnipos) => ({ ...d, metre: changer(clesAJour(d.metre ?? {}, () => metreEstime(d, d.metre?.reglages))) }),
    cleFusion,
  );
}

/*
 * Tiroirs (sa demande du 13/12/2026 : « des tiroirs où je clique, tout s'ouvre, pour tout ») : chaque
 * partie de l'onglet est un titre qui s'ouvre ou se ferme d'un clic, comme « À raccorder » du plan.
 * Fermés d'office ; ceux qu'il ouvre restent ouverts d'une fois à l'autre (mémoire du programme).
 */
const CLE_TIROIRS = 'unipos-plan.tiroirs-materiel';
const CLE_VOLET = 'unipos-plan.volet-materiel';
const tiroirsOuverts: Set<string> = (() => {
  try {
    const v = JSON.parse(localStorage.getItem(CLE_TIROIRS) ?? '[]');
    return new Set(Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, 200) : []);
  } catch {
    return new Set<string>();
  }
})();
const abonnesTiroirs = new Set<() => void>();

/** Ouvre ou ferme des tiroirs ; tous ceux de l'onglet si `ids` est absent (fermer seulement). */
function changerTiroirs(ids: string[] | null, ouvrir: boolean): void {
  if (ids === null) tiroirsOuverts.clear();
  else for (const id of ids) ouvrir ? tiroirsOuverts.add(id) : tiroirsOuverts.delete(id);
  try {
    localStorage.setItem(CLE_TIROIRS, JSON.stringify([...tiroirsOuverts]));
  } catch {
    // Stockage refusé : les tiroirs se rouvriront fermés.
  }
  for (const f of abonnesTiroirs) f();
}

function useTiroirs(): ReadonlySet<string> {
  const [, maj] = useState(0);
  useEffect(() => {
    const f = () => maj((n) => n + 1);
    abonnesTiroirs.add(f);
    return () => void abonnesTiroirs.delete(f);
  }, []);
  return tiroirsOuverts;
}

export function Tiroir({
  cle,
  id,
  titre,
  info,
  alerte,
  className,
  children,
}: {
  cle: string;
  /** Identifiant de la page (pour y aller : « Petit matériel »). */
  id?: string;
  titre: string;
  info?: string;
  alerte?: string;
  className?: string;
  children: ReactNode;
}) {
  const ouverts = useTiroirs();
  const ouvert = ouverts.has(cle);
  return (
    <details
      className={`tiroir-metre${className ? ` ${className}` : ''}`}
      data-tiroir={cle}
      id={id}
      open={ouvert}
      onToggle={(e) => {
        const o = e.currentTarget.open;
        if (o !== tiroirsOuverts.has(cle)) changerTiroirs([cle], o);
      }}
    >
      <summary>
        <ChevronRight size={16} className="tiroir-metre-fleche" aria-hidden="true" />
        <span className="tiroir-metre-titre">{titre}</span>
        {alerte && <small className="tiroir-metre-alerte">{alerte}</small>}
        {info && <small className="tiroir-metre-info">{info}</small>}
      </summary>
      <div className="tiroir-metre-contenu">{children}</div>
    </details>
  );
}

/**
 * Lit « 2,5 » ou « 2.5 » ; vide : null ; autre chose : undefined (pas encore un nombre). Même limite
 * qu'à l'ouverture d'un dossier : un nombre plus grand serait perdu en le rouvrant.
 */
function lireNombre(texte: string): number | null | undefined {
  const s = texte.trim().replace(',', '.');
  if (!s) return null;
  const x = Number(s);
  return nombreGarde(x) ? x : undefined;
}

/** Case de nombre : la frappe en cours (« 2, ») est gardée telle quelle, le dossier change dès que c'est un nombre. */
export function ChampNombre({
  valeur,
  changer,
  nom,
  lire = lireNombre,
}: {
  valeur: number | null;
  changer: (v: number | null) => void;
  nom: string;
  lire?: (texte: string) => number | null | undefined;
}) {
  const [texte, setTexte] = useState<string | null>(null);
  return (
    <input
      type="text"
      inputMode="decimal"
      aria-label={nom}
      value={texte ?? (valeur === null ? '' : formatNombre(valeur))}
      onChange={(e) => {
        setTexte(e.target.value);
        const v = lire(e.target.value);
        if (v !== undefined) changer(v);
      }}
      onBlur={() => setTexte(null)}
    />
  );
}

// liste-a-traduire (affichée avec t())
const GROUPES_REGLAGES: { titre: string; aide: string; reglages: [keyof ReglagesMetre, string, string][] }[] = [
  {
    titre: 'Câbles',
    aide: 'Du coffret à chaque point posé sur le plan, sans traverser les murs intérieurs (chemin au choix dans Personnalisation), avec une montée au plafond et une descente vers chaque point. Une longueur tapée dans les propriétés du câble est toujours gardée.',
    reglages: [
      ['hauteurPlafond', 'Hauteur sous plafond', 'm'],
      ['epaisseurPlancher', 'Épaisseur d’un plancher entre deux étages', 'm'],
      ['margeCables', 'Marge sur les câbles mesurés sur le plan', '%'],
      ['arrondiMetres', 'Longueurs estimées arrondies au-dessus, par', 'm'],
      ['largeurPorte', 'Largeur d’une porte intérieure courante', 'cm'],
      ['surfaceEtageNormal', 'Surface d’un étage d’une maison normale', 'm²'],
    ],
  },
  {
    titre: 'Coffret',
    aide: 'Un appareil uni- ou bipolaire prend 2 modules, un tripolaire 3, un tétrapolaire 4.',
    reglages: [
      ['modulesParRangee', 'Modules par rangée du coffret', ''],
      ['reserveCoffret', 'Place libre laissée dans le coffret', '%'],
    ],
  },
  {
    titre: 'Tubes et attaches',
    aide: '',
    reglages: [
      ['longueurTube', 'Longueur d’une barre de tube rigide', 'm'],
      ['ecartAttaches', 'Écart entre deux attaches (tube ou câble apparent)', 'm'],
    ],
  },
];

function changerDimensions(changer: (d: DimensionsMaison) => DimensionsMaison, cleFusion?: string): void {
  changerMetre((m) => ({ ...m, dimensions: changer(m.dimensions ?? { mode: 'auto' }) }), cleFusion);
}

function changerPiece(id: string, changement: Partial<PieceMesuree>, cleFusion: string): void {
  changerDimensions((d) => ({ ...d, pieces: (d.pieces ?? []).map((x) => (x.id === id ? { ...x, ...changement } : x)) }), cleFusion);
}

/**
 * Plan dessiné sans mesures (demande de l'auteur du 10/12/2026) : surface totale de la maison, ou
 * pièce par pièce (mesurée au mètre ou au pas) ; les distances du plan sont mises à l'échelle.
 */
export function Dimensions({ document }: { document: DocumentUnipos }) {
  const d = document.metre?.dimensions ?? { mode: 'auto' as const };
  const reglages = reglagesSurs(document.metre?.reglages);
  const echelle = echelleDuPlan(document, d, reglages);
  const m2 = (x: number) => formatNombre(Math.round(x * 10) / 10);
  let etat = '';
  const fois = (x: number) => formatNombre(Math.round(x * 100) / 100);
  // Échelle de chaque étage et d'où elle vient (automatique : cotes, pièces mesurées, portes ou maison normale).
  // liste-a-traduire (affichée avec t())
  const SOURCES: Record<SourceEchelle, string> = {
    cotes: 'd’après ses cotes',
    pieces: 'd’après ses pièces mesurées',
    'pieces-maison': 'd’après les pièces mesurées de la maison',
    portes: 'd’après ses portes',
    'portes-maison': 'd’après les portes de la maison',
    normale: 'maison normale',
    surface: 'd’après la surface',
    plan: 'plan à l’échelle',
  };
  const parEtage = document.plan.pages
    .map((p, i) => ({ p, f: echelle.parPage[i], source: echelle.sources[i] }))
    .filter((x) => x.p.symboles.length)
    .map((x) =>
      x.f != null && x.source
        ? t('{page} : distances × {f} ({source})', { page: x.p.titre || t('Page'), f: fois(x.f), source: t(SOURCES[x.source]) })
        : t('{page} : échelle inconnue, câbles vides', { page: x.p.titre || t('Page') }),
    );
  if (d.mode === 'auto') {
    etat = '';
  } else if (d.mode === 'normale') {
    etat = echelle.parPage.some((x, i) => x === null && document.plan.pages[i]!.symboles.length)
      ? t('Posez d’abord les symboles (ou les murs) sur le plan : la surface dessinée sert de base.')
      : t('Chaque étage dessiné compte pour {s} m² (maison normale, réglable dans Personnalisation).', {
          s: m2(reglages.surfaceEtageNormal),
        });
  } else if (d.mode === 'surface' || d.mode === 'pieces') {
    if (echelle.donnee === null) etat = t('Donnez la surface pour estimer les câbles.');
    else if (echelle.dessinee < 1) etat = t('Posez d’abord les symboles (ou les murs) sur le plan : la surface dessinée sert de base.');
    else if (echelle.facteur === null)
      etat = t('La surface donnée ({donnee} m²) ne colle pas avec le dessin ({dessinee} m²) : câbles laissés vides.', {
        donnee: m2(echelle.donnee),
        dessinee: m2(echelle.dessinee),
      });
    else
      etat = t('Maison dessinée : {dessinee} m², réelle : {donnee} m². Distances du plan multipliées par {facteur}.', {
        dessinee: m2(echelle.dessinee),
        donnee: m2(echelle.donnee),
        facteur: formatNombre(Math.round(echelle.facteur * 100) / 100),
      });
  }
  // Un souci (coffret pas posé, étage sans échelle) se voit aussi tiroir fermé.
  const aVoir =
    coffretsNonPoses(document) > 0 || echelle.parPage.some((x, i) => x === null && (document.plan.pages[i]?.symboles.length ?? 0) > 0);
  return (
    <Tiroir cle="dimensions" titre={t('Dimensions de la maison')} alerte={aVoir ? t('à voir') : undefined}>
      <label className="option">
        <span>{t('Longueur des câbles')}</span>
        <select
          aria-label={t('Longueur des câbles')}
          value={d.mode}
          onChange={(e) => {
            const v = e.target.value;
            const mode = v === 'surface' || v === 'pieces' || v === 'normale' || v === 'plan' ? v : 'auto';
            changerDimensions((x) => ({ ...x, mode }));
          }}
        >
          <option value="auto">{t('Automatique')}</option>
          <option value="plan">{t('Mesurée sur le plan')}</option>
          <option value="normale">{t('Maison normale')}</option>
          <option value="surface">{t('D’après la surface')}</option>
          <option value="pieces">{t('D’après les pièces')}</option>
        </select>
      </label>
      {d.mode === 'surface' && (
        <label className="metre-reglage">
          <span>{t('Surface habitable totale')}</span>
          <ChampNombre
            nom={t('Surface habitable totale')}
            valeur={d.surface ?? null}
            changer={(v) => changerDimensions((x) => ({ ...x, surface: v }), 'metre-surface')}
          />
          <span className="metre-unite-reglage">m²</span>
        </label>
      )}
      {d.mode === 'pieces' && (
        <div className="metre-pieces">
          {(d.pieces ?? []).map((x) => (
            <div key={x.id} className="metre-piece">
              <input
                type="text"
                aria-label={t('Nom de la pièce')}
                placeholder={t('Pièce')}
                value={x.nom}
                onChange={(e) => changerPiece(x.id, { nom: e.target.value.slice(0, 200) }, `metre-piece-nom:${x.id}`)}
              />
              <ChampNombre
                nom={t('Longueur (m)')}
                lire={lireMesure}
                valeur={x.longueur}
                changer={(v) => changerPiece(x.id, { longueur: v }, `metre-piece-l:${x.id}`)}
              />
              <span aria-hidden="true">×</span>
              <ChampNombre
                nom={t('Largeur (m)')}
                lire={lireMesure}
                valeur={x.largeur}
                changer={(v) => changerPiece(x.id, { largeur: v }, `metre-piece-w:${x.id}`)}
              />
              <button
                type="button"
                className="lien"
                onClick={() => changerDimensions((dd) => ({ ...dd, pieces: (dd.pieces ?? []).filter((p) => p.id !== x.id) }))}
              >
                {t('Retirer')}
              </button>
            </div>
          ))}
          <button
            type="button"
            className="lien"
            onClick={() =>
              changerDimensions((dd) => ({
                ...dd,
                pieces: [...(dd.pieces ?? []), { id: nouvelId(), nom: '', longueur: null, largeur: null }],
              }))
            }
          >
            {t('Ajouter une pièce')}
          </button>
          {echelle.donnee !== null && <p className="aide">{t('Total : {s} m²', { s: m2(echelle.donnee) })}</p>}
        </div>
      )}
      {(d.mode === 'surface' || d.mode === 'pieces') && (
        <p className="aide">
          {t(
            'Pour un plan dessiné sans mesures : les distances entre les points du plan sont agrandies ou réduites pour que la maison dessinée ait cette surface. Les pièces servent seulement à faire le total.',
          )}
        </p>
      )}
      {d.mode === 'auto' && (
        <p className="aide">
          {t(
            'Plan dessiné sans mesures : chaque étage est mis à l’échelle par ses cotes à valeur fixe, sinon par ses pièces mesurées, sinon par ses portes (une porte intérieure fait {l} cm, réglable dans Personnalisation), sinon comme une maison normale.',
            { l: formatNombre(reglages.largeurPorte) },
          )}
        </p>
      )}
      {d.mode === 'plan' && <p className="aide">{t('Pour un plan dessiné à la vraie échelle.')}</p>}
      {d.mode === 'normale' && (
        <p className="aide">
          {t('Aucune mesure : chaque étage dessiné est agrandi ou réduit pour faire la surface d’un étage d’une maison normale (prorata).')}
        </p>
      )}
      {etat && <p className="aide metre-etat-dimensions">{etat}</p>}
      {parEtage.map((x, i) => (
        <p key={i} className="aide metre-etat-dimensions">
          {x}
        </p>
      ))}
      {posesDuPlan(document).libreUtilise && (
        <p className="aide metre-etat-dimensions">
          {t('Le coffret posé sur le plan (pris dans la bibliothèque du plan) sert de départ des câbles.')}
        </p>
      )}
      {coffretsNonPoses(document) > 0 && (
        <p className="aide metre-etat-dimensions metre-alerte">
          {tn(
            coffretsNonPoses(document),
            'Un coffret n’est pas posé sur le plan : ses câbles partent de lui, leurs longueurs restent vides. Posez-le à sa place dans l’onglet Plan (« À raccorder »).',
            '{n} coffrets ne sont pas posés sur le plan : leurs câbles partent d’eux, leurs longueurs restent vides. Posez-les à leur place dans l’onglet Plan (« À raccorder »).',
          )}
        </p>
      )}
      {echelle.pagesCotees > 0 && (
        <p className="aide metre-etat-dimensions">
          {tn(
            echelle.pagesCotees,
            '{n} étage mis à l’échelle par ses cotes à valeur fixe.',
            '{n} étages mis à l’échelle par leurs cotes à valeur fixe.',
          )}
        </p>
      )}
      <p className="aide">
        {t('Une cote du plan avec une « valeur fixe » (la vraie longueur mesurée) met son étage à l’échelle, quel que soit le choix.')}
      </p>
      <p className="aide metre-important">
        <strong>{t('Pour une bonne estimation, mesurez au moins une pièce par étage.')}</strong>{' '}
        {t(
          'Choisissez une pièce bien carrée ou rectangulaire. Sur le plan, faites un clic droit (au doigt : appui long) sur son nom (« Garage »…), puis tapez sa longueur et sa largeur : tout son étage est mis à l’échelle.',
        )}
      </p>
    </Tiroir>
  );
}

export function Reglages({ m }: { m: MetreDossier }) {
  // Valeurs réellement utilisées (un 0 ou un nombre absurde est ramené dans des limites raisonnables).
  const r = reglagesSurs(m.reglages);
  return (
    <>
      <h2>{t('Réglages de l’estimation')}</h2>
      {GROUPES_REGLAGES.map((g) => (
        <Tiroir key={g.titre} cle={`reglages:${g.titre}`} titre={t(g.titre)} className="metre-groupe">
          {g.reglages.map(([cle, nom, unite]) => (
            <label key={cle} className="metre-reglage">
              <span>{t(nom)}</span>
              <ChampNombre
                nom={t(nom)}
                valeur={r[cle]}
                changer={(v) =>
                  changerMetre(
                    (x) => ({ ...x, reglages: { ...x.reglages, [cle]: v === null ? REGLAGES_METRE[cle] : v } }),
                    `metre-reglage:${cle}`,
                  )
                }
              />
              <span className="metre-unite-reglage">{unite}</span>
            </label>
          ))}
          {g.aide && <p className="aide">{t(g.aide)}</p>}
        </Tiroir>
      ))}
    </>
  );
}

/** Doigt (tablette, téléphone) : le clavier d'Android s'ouvre par-dessus la page et en cache le bas. */
const AU_DOIGT = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;

/** Coche ou décoche un article du catalogue. */
function cocher(cle: string, oui: boolean): void {
  changerMetre((m) => {
    const catalogue = { ...m.catalogue };
    if (oui) catalogue[cle] = catalogue[cle] ?? {};
    else delete catalogue[cle];
    return { ...m, catalogue };
  });
}

/**
 * Petit matériel à cocher (demande de l'auteur du 11/12/2026) : ce que le dessin ne dit pas (goulottes,
 * colliers de serrage, embouts de câblage…). Jamais coché d'office ; un article coché va dans sa famille de la liste,
 * sans modèle ni quantité, à compléter. Familles repliées ; la recherche les parcourt toutes.
 */
/**
 * Sous l'article coché (point 11 de l'auteur du 15/12/2026) : taille ou section, quantité et unité, et
 * d'autres tailles du même article, chacune reportée au matériel sur sa propre ligne.
 */
function SousArticle({ a, choix }: { a: ArticleCatalogue; choix: ChoixCatalogue }) {
  type Entree = { id: string | null; taille: string; precision: string; quantite: number | null; unite: UniteMetre };
  const tailles = TAILLES[a.cle];
  const precisions = PRECISIONS[a.cle];
  // Lignes où « Autre, à écrire » est choisi, encore sans taille écrite.
  const [aEcrire, setAEcrire] = useState<ReadonlySet<string | null>>(new Set());
  const entrees: Entree[] = [
    {
      id: null,
      taille: choix.taille ?? '',
      precision: choix.precision ?? '',
      quantite: choix.quantite ?? null,
      unite: choix.unite ?? a.unite,
    },
    ...(choix.autres ?? []).map((x) => ({
      id: x.id,
      taille: x.taille ?? '',
      precision: x.precision ?? '',
      quantite: x.quantite,
      unite: x.unite,
    })),
  ];
  const changer = (id: string | null, ch: Partial<Omit<Entree, 'id'>>, cleFusion?: string) =>
    changerMetre((m) => {
      const avant = m.catalogue?.[a.cle] ?? {};
      const suivant: ChoixCatalogue =
        id === null
          ? { ...avant, ...ch, ...('quantite' in ch ? { quantite: ch.quantite ?? null } : {}) }
          : { ...avant, autres: (avant.autres ?? []).map((x) => (x.id === id ? { ...x, ...ch } : x)) };
      return { ...m, catalogue: { ...m.catalogue, [a.cle]: suivant } };
    }, cleFusion);
  return (
    <div className="metre-sous-article">
      {entrees.map((x) => (
        <div key={x.id ?? 'premier'} className="metre-sous-ligne">
          <div className="metre-sous-taille">
            {tailles && (
              <select
                aria-label={t('Taille')}
                value={tailles.includes(x.taille) ? x.taille : x.taille || aEcrire.has(x.id) ? 'autre' : ''}
                onChange={(e) => {
                  const v = e.target.value;
                  setAEcrire((avant) => {
                    const suite = new Set(avant);
                    if (v === 'autre') suite.add(x.id);
                    else suite.delete(x.id);
                    return suite;
                  });
                  changer(x.id, { taille: v === 'autre' ? '' : v });
                }}
              >
                <option value="">{t('Choisir la taille')}</option>
                {tailles.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
                <option value="autre">{t('Autre, à écrire')}</option>
              </select>
            )}
            {(!tailles || aEcrire.has(x.id) || (x.taille && !tailles.includes(x.taille))) && (
              <input
                type="text"
                aria-label={t('Taille ou section')}
                placeholder={t('Taille ou section')}
                value={x.taille}
                onChange={(e) => changer(x.id, { taille: e.target.value.slice(0, 200) }, `taille:${a.cle}:${x.id ?? ''}`)}
              />
            )}
          </div>
          <ChampNombre
            nom={t('Quantité')}
            valeur={x.quantite}
            changer={(v) => changer(x.id, { quantite: v }, `qte:${a.cle}:${x.id ?? ''}`)}
          />
          <select aria-label={t('Unité')} value={x.unite} onChange={(e) => changer(x.id, { unite: uniteSure(e.target.value) })}>
            {UNITES_METRE.map((u) => (
              <option key={u} value={u}>
                {texteUnite(u)}
              </option>
            ))}
          </select>
          {x.id !== null && (
            <button
              type="button"
              className="lien"
              onClick={() =>
                changerMetre((m) => {
                  const avant = m.catalogue?.[a.cle] ?? {};
                  return {
                    ...m,
                    catalogue: { ...m.catalogue, [a.cle]: { ...avant, autres: (avant.autres ?? []).filter((y) => y.id !== x.id) } },
                  };
                })
              }
            >
              {t('Retirer')}
            </button>
          )}
          <div className="metre-sous-precision">
            {precisions && (
              <select
                aria-label={t('Ajouter une précision')}
                value=""
                onChange={(e) => {
                  const v = e.target.value;
                  if (v) changer(x.id, { precision: [x.precision.trim().replace(/,$/, ''), v].filter(Boolean).join(', ').slice(0, 300) });
                }}
              >
                <option value="">{t('Ajouter une précision')}</option>
                {precisions
                  .map((v) => t(v))
                  .filter((v) => !x.precision.split(',').some((y) => y.trim() === v))
                  .map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
              </select>
            )}
            <input
              type="text"
              aria-label={t('Couleur, matière, marque, modèle…')}
              placeholder={t('Couleur, matière, marque, modèle…')}
              value={x.precision}
              onChange={(e) => changer(x.id, { precision: e.target.value.slice(0, 300) }, `precision:${a.cle}:${x.id ?? ''}`)}
            />
          </div>
        </div>
      ))}
      <button
        type="button"
        className="lien"
        onClick={() =>
          changerMetre((m) => {
            const avant = m.catalogue?.[a.cle] ?? {};
            const autre = { id: nouvelId(), designation: '', taille: '', quantite: null, unite: choix.unite ?? a.unite };
            return { ...m, catalogue: { ...m.catalogue, [a.cle]: { ...avant, autres: [...(avant.autres ?? []), autre] } } };
          })
        }
      >
        {t('Autre taille')}
      </button>
    </div>
  );
}

/**
 * Article qui n'est pas dans la liste (sa demande du 20/12/2026 : « tu m'as mis des Wago de 3, 5 ou 8, mais
 * moi je veux des Wago de 4 »). Écrit dans une famille, il va avec elle dans la liste du matériel.
 */
/** Articles déjà écrits à la main sur cet ordinateur : proposés pendant la frappe, jamais ajoutés seuls. */
function ArticlesProposes() {
  const reglages = useReglages();
  return (
    <datalist id="articles-ecrits">
      {articlesRetenus(reglages).map((x) => (
        <option key={x} value={x} />
      ))}
    </datalist>
  );
}

function ArticlesEcrits({ m, famille, propose }: { m: MetreDossier; famille?: string; propose?: string }) {
  const [texte, setTexte] = useState('');
  const nom = (propose ?? texte).trim().slice(0, NOM_MAX);
  const ecrits = (m.ajouts ?? []).filter((x) => (propose === undefined ? x.famille === famille : x.designation.trim() === nom));
  const changer = (id: string, ch: Partial<AjoutMetre>, cleFusion?: string) =>
    changerMetre((x) => ({ ...x, ajouts: (x.ajouts ?? []).map((y) => (y.id === id ? { ...y, ...ch } : y)) }), cleFusion);
  const ajouter = () => {
    if (!nom) return;
    const ajout: AjoutMetre = { id: nouvelId(), designation: nom, quantite: 1, unite: 'piece', ...(famille ? { famille } : {}) };
    changerMetre((x) => ({ ...x, ajouts: [...(x.ajouts ?? []), ajout] }));
    retenirArticle(nom);
    setTexte('');
  };
  return (
    <div className="metre-ecrits">
      {ecrits.map((x) => (
        <div key={x.id} className="metre-sous-ligne">
          <input
            type="text"
            aria-label={t('Désignation')}
            readOnly={propose !== undefined}
            value={x.designation}
            onChange={(e) => changer(x.id, { designation: e.target.value.slice(0, NOM_MAX) }, `ecrit:${x.id}`)}
          />
          <ChampNombre nom={t('Quantité')} valeur={x.quantite} changer={(v) => changer(x.id, { quantite: v }, `qte-ecrit:${x.id}`)} />
          <select aria-label={t('Unité')} value={x.unite} onChange={(e) => changer(x.id, { unite: uniteSure(e.target.value) })}>
            {UNITES_METRE.map((u) => (
              <option key={u} value={u}>
                {texteUnite(u)}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="lien"
            onClick={() => changerMetre((y) => ({ ...y, ajouts: (y.ajouts ?? []).filter((z) => z.id !== x.id) }))}
          >
            {t('Retirer')}
          </button>
        </div>
      ))}
      {propose === undefined ? (
        <form
          className="metre-ecrire"
          onSubmit={(e) => {
            e.preventDefault();
            ajouter();
          }}
        >
          <input
            type="text"
            aria-label={t('Un autre article, à écrire')}
            placeholder={t('Un autre article, à écrire')}
            list="articles-ecrits"
            value={texte}
            onChange={(e) => setTexte(e.target.value)}
          />
          <button type="submit" disabled={!nom}>
            {t('Ajouter')}
          </button>
        </form>
      ) : (
        nom &&
        !ecrits.length && (
          <button type="button" onClick={ajouter}>
            {t('Ajouter « {x} » à la liste', { x: nom })}
          </button>
        )
      )}
    </div>
  );
}

function Catalogue({ m }: { m: MetreDossier }) {
  const [cherche, setCherche] = useState('');
  // Au doigt, dès que la recherche a servi : le bloc garde une hauteur d'écran, pour que la case tienne en
  // haut et que les résultats ne passent pas sous le clavier (essai sur la tablette du 12/12/2026).
  const [haut, setHaut] = useState(false);
  const coches = m.catalogue ?? {};
  // Comme on tape : sans accents ni majuscules, « oeillet » pour « œillet », mots dans n'importe quel
  // ordre (« attache pvc » trouve « Attache pour tube PVC »).
  const simple = (x: string) =>
    x
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/œ/g, 'oe')
      .replace(/ß/g, 'ss');
  const mots = simple(cherche).split(/\s+/).filter(Boolean);
  const article = (a: ArticleCatalogue) => (
    <div key={a.cle} className="metre-article-bloc">
      <label className="metre-article">
        <input type="checkbox" checked={a.cle in coches} onChange={(e) => cocher(a.cle, e.target.checked)} />
        <span>{t(a.nom)}</span>
      </label>
      {a.cle in coches && <SousArticle a={a} choix={coches[a.cle]!} />}
    </div>
  );
  const trouves = mots.length
    ? CATALOGUE.flatMap((g) => g.articles).filter((a) => mots.every((x) => simple(`${t(a.nom)} ${a.aussi ?? ''}`).includes(x)))
    : [];
  const nCoches = Object.keys(coches).length;
  return (
    <Tiroir
      cle="catalogue"
      id="metre-catalogue"
      titre={t('Ajouter du petit matériel')}
      info={nCoches ? tn(nCoches, '{n} coché', '{n} cochés') : undefined}
      className={`metre-catalogue${haut ? ' metre-catalogue-haut' : ''}`}
    >
      <p className="aide">
        {t('Rien n’est coché d’office. Cochez ce qu’il faut : la ligne s’ajoute à la liste, sans modèle ni quantité, à compléter.')}
      </p>
      <input
        type="search"
        className="metre-recherche"
        aria-label={t('Chercher un article')}
        placeholder={t('Chercher (goulotte, collier de serrage, cheville…)')}
        value={cherche}
        onFocus={(e) => {
          if (!AU_DOIGT) return;
          setHaut(true);
          const champ = e.currentTarget;
          // Après l'ouverture du clavier, qui déplace lui-même la page.
          for (const ms of [50, 500]) setTimeout(() => champ.scrollIntoView({ block: 'start' }), ms);
        }}
        onChange={(e) => setCherche(e.target.value)}
      />
      {mots.length ? (
        <div className="metre-articles">
          {trouves.length ? trouves.map(article) : <p className="aide">{t('Rien trouvé : ajoutez-le avec le bouton.')}</p>}
          <ArticlesEcrits m={m} propose={cherche} />
        </div>
      ) : (
        CATALOGUE.map((g) => {
          const n = g.articles.filter((a) => a.cle in coches).length;
          return (
            <Tiroir
              key={g.titre}
              cle={`famille:${g.titre}`}
              titre={t(g.titre)}
              info={n > 0 ? tn(n, '{n} coché', '{n} cochés') : undefined}
              className="metre-famille"
            >
              <div className="metre-articles">{g.articles.map(article)}</div>
              <ArticlesEcrits m={m} famille={g.titre} />
            </Tiroir>
          );
        })
      )}
    </Tiroir>
  );
}

function Ligne({ l }: { l: LigneFinale }) {
  let etat: ReactNode = null;
  if (l.catalogue) etat = <span className="metre-marque metre-main">{t('choisi')}</span>;
  else if (l.main) etat = <span className="metre-marque metre-main">{t('à la main')}</span>;
  else if (!l.ajout && !l.estime) etat = <span className="metre-marque metre-dessine">{t('dessiné')}</span>;
  // Les mêmes changements que dans l'aperçu du PDF (src/materiel/modifier-ligne.ts).
  const changerNom = (tape: string) => changerMetre((m) => avecDesignation(m, l, tape), `metre-nom:${l.cle}`);
  const changerUnite = (v: UniteMetre) => changerMetre((m) => avecUnite(m, l, v));
  return (
    <tr className={l.quantite === null ? 'metre-vide' : undefined}>
      <td>
        <input
          type="text"
          className="metre-designation"
          aria-label={t('Désignation')}
          data-ajout={l.ajout}
          value={l.designation}
          title={l.designationEstimee !== undefined ? t('Estimé : {v}', { v: l.designationEstimee }) : undefined}
          onChange={(e) => changerNom(e.target.value)}
          {...(l.ajout
            ? {
                list: 'articles-ecrits',
                onBlur: () => {
                  if (l.designation.trim()) retenirArticle(l.designation.trim());
                },
              }
            : {})}
        />
        {l.note && <span className="metre-note">{l.note}</span>}
      </td>
      <td className="metre-quantite">
        <ChampNombre
          nom={t('Quantité')}
          valeur={l.quantite}
          changer={(v) => changerMetre((m) => avecQuantite(m, l, v), `metre:${l.cle}`)}
        />
      </td>
      <td className="metre-unite">
        <select aria-label={t('Unité')} value={l.unite} onChange={(e) => changerUnite(uniteSure(e.target.value))}>
          {UNITES_METRE.map((u) => (
            <option key={u} value={u}>
              {texteUnite(u)}
            </option>
          ))}
        </select>
      </td>
      <td className="metre-etat">{etat}</td>
      <td className="metre-actions">
        {l.main && (
          <button
            type="button"
            className="lien"
            title={t('Remettre la ligne comme estimée (désignation, quantité, unité)')}
            onClick={() =>
              changerMetre((m) => {
                const quantites = { ...m.quantites };
                const designations = { ...m.designations };
                const unites = { ...m.unites };
                delete quantites[l.cle];
                delete designations[l.cle];
                delete unites[l.cle];
                return { ...m, quantites, designations, unites };
              })
            }
          >
            {t('Estimer')}
          </button>
        )}
        {l.catalogue && (
          <button
            type="button"
            className="lien"
            title={t('Ajouter une ligne de cet article dans une autre taille ou section')}
            onClick={() =>
              changerMetre((m) => {
                const avant = m.catalogue?.[l.catalogue!] ?? {};
                const autre = { id: nouvelId(), designation: '', taille: '', quantite: null, unite: l.unite };
                return { ...m, catalogue: { ...m.catalogue, [l.catalogue!]: { ...avant, autres: [...(avant.autres ?? []), autre] } } };
              })
            }
          >
            {t('Autre taille')}
          </button>
        )}
        <button type="button" className="lien" onClick={() => changerMetre((m) => sansLigne(m, l))}>
          {t('Retirer')}
        </button>
      </td>
    </tr>
  );
}

/** Prises RJ45 ou caméras sans centrale RJ45 sur le plan : l'utilisateur dit d'où mesurer (sa demande du 20/12/2026). */
function QuestionUtp() {
  const document = useEditeur((e) => e.document);
  const aPoser = useMemo(() => !document.metre?.choix?.utpSansCentrale && utpSansDepart(document), [document]);
  if (!aPoser) return null;
  const choisir = (v: 'coffret' | 'centrale') => changerMetre((m) => ({ ...m, choix: { ...m.choix, utpSansCentrale: v } }));
  return (
    <div className="metre-question" role="group" aria-label={t('Comment voulez-vous mesurer les câbles UTP ?')}>
      <p>
        <strong>{t('La centrale RJ45 n’est pas posée sur le plan.')}</strong> {t('Comment voulez-vous mesurer les câbles UTP ?')}
      </p>
      <div className="perso-boutons">
        <button type="button" className="bouton" onClick={() => choisir('coffret')}>
          {t('Depuis le coffret')}
        </button>
        <button
          type="button"
          className="bouton"
          onClick={() => {
            choisir('centrale');
            changerOnglet('plan');
          }}
        >
          {t('Depuis une centrale RJ45 : je la pose sur le plan')}
        </button>
      </div>
    </div>
  );
}

/** Goulotte du coffret : normale, profonde ou aucune (sa demande du 20/12/2026) ; même choix au clic droit. */
function QuestionGoulotte() {
  const document = useEditeur((e) => e.document);
  const premier = useMemo(() => coffretsSansGoulotte(document)[0], [document]);
  if (!premier) return null;
  const choisir = (goulotte: string) => modifierDocument((d) => ({ ...d, schema: modifierProprietes(d.schema, premier.id, { goulotte }) }));
  return (
    <div className="metre-question" role="group" aria-label={t('Mettez-vous une goulotte au coffret, du sol au plafond ?')}>
      <p>
        <strong>{premier.nom ? t('Coffret {nom}.', { nom: premier.nom }) : t('Coffret.')}</strong>{' '}
        {t('Mettez-vous une goulotte au coffret, du sol au plafond ?')}
      </p>
      <div className="perso-boutons">
        <button type="button" className="bouton" onClick={() => choisir('normale')}>
          {t('Normale (environ 60 mm de profondeur)')}
        </button>
        <button type="button" className="bouton" onClick={() => choisir('profonde')}>
          {t('Profonde (environ 100 mm de profondeur)')}
        </button>
        <button type="button" className="bouton" onClick={() => choisir('sans')}>
          {t('Pas de goulotte')}
        </button>
      </div>
    </div>
  );
}

/**
 * Interrupteurs ou prises ensemble dans un boîtier qui n'a pas assez d'entrées : l'utilisateur dit comment
 * poser les boîtiers (sa demande du 20/12/2026) ; le même choix existe au clic droit sur le symbole.
 */
function QuestionBoitiers() {
  const document = useEditeur((e) => e.document);
  const [partout, setPartout] = useState(false);
  const endroits = useMemo(() => boitiersADisposer(document), [document]);
  const premier = endroits[0];
  const noms = useMemo(() => {
    if (!premier) return '';
    const reperes = numeroter(document.schema);
    return premier.ids
      .map((id) => reperes.get(id))
      .flatMap((x) => (x?.circuit ? [`${x.circuit}${x.numero ?? ''}`] : []))
      .join(', ');
  }, [document, premier]);
  if (!premier) return null;
  const choisir = (disposition: string) => {
    const ids = new Set((partout ? endroits : [premier]).flatMap((x) => x.ids));
    modifierDocument((d) => {
      let schema = d.schema;
      for (const id of ids) schema = modifierProprietes(schema, id, { disposition });
      const libres = d.plan.libres.map((n) => (ids.has(n.id) ? { ...n, proprietes: { ...n.proprietes, disposition } } : n));
      return { ...d, schema, plan: { ...d.plan, libres } };
    });
  };
  return (
    <div className="metre-question" role="group" aria-label={t('Comment voulez-vous disposer les boîtiers ?')}>
      <p>
        <strong>
          {t('{n} appareils sont ensemble', { n: premier.ids.length })}
          {noms && ` : ${noms}`}
          {premier.piece && ` (${premier.piece})`}.
        </strong>{' '}
        {t('Un seul boîtier n’a pas assez d’entrées pour tous les câbles.')} {t('Comment voulez-vous disposer les boîtiers ?')}
      </p>
      <div className="perso-boutons">
        <button type="button" className="bouton" onClick={() => choisir('dos-a-dos')}>
          {t('Boîtiers simples dos à dos, 2 entrées en haut et 2 en bas')}
        </button>
        <button type="button" className="bouton" onClick={() => choisir('separes')}>
          {t('Boîtiers simples séparés')}
        </button>
        <button type="button" className="bouton" onClick={() => choisir('ensemble')}>
          {t('Un seul boîtier')}
        </button>
      </div>
      {endroits.length > 1 && (
        <label>
          <input type="checkbox" checked={partout} onChange={(e) => setPartout(e.target.checked)} />{' '}
          {t('Le même choix pour les {n} endroits semblables', { n: endroits.length })}
        </label>
      )}
      <p>{t('À changer ensuite : clic droit (ou appui long) sur l’appareil, « Disposition des boîtiers apparents ».')}</p>
    </div>
  );
}

/** Câbles mesurés à angle droit faute de murs ou de portes sur le plan (22/12/2026). */
function AlerteChemins({ murs, porte }: MesuresAngleDroit) {
  if (!murs && !porte) return null;
  return (
    <p className="aide metre-alerte metre-chemins">
      {[
        porte
          ? tn(
              porte,
              '{n} câble est mesuré à angle droit : aucune porte n’est dessinée vers son point. Ajoutez la porte ou le passage sur le plan pour une meilleure mesure.',
              '{n} câbles sont mesurés à angle droit : aucune porte n’est dessinée vers leurs points. Ajoutez les portes ou les passages sur le plan pour une meilleure mesure.',
            )
          : '',
        murs ? t('Un étage n’a aucune pièce fermée par des murs : ses câbles sont mesurés à angle droit.') : '',
      ]
        .filter(Boolean)
        .join(' ')}
    </p>
  );
}

export function OngletMateriel() {
  const document = useEditeur((e) => e.document);
  const m = document.metre ?? {};
  const { lignes, retirees, angleDroit } = useMemo(() => metreDuDossier(document), [document]);
  const categories = Object.keys(CATEGORIES_METRE) as (keyof typeof CATEGORIES_METRE)[];
  // « Tout ouvrir » : tous les tiroirs de l'onglet, liste, dimensions, réglages, petit matériel et ses
  // familles, lignes retirées (sa réponse du 13/12/2026 : « oui, tout »).
  const ouverts = useTiroirs();
  const tousTiroirs = [
    ...categories.filter((c) => lignes.some((l) => l.categorie === c)).map((c) => `cat:${c}`),
    'comment-compte',
    'dimensions',
    'catalogue',
    ...CATALOGUE.map((g) => `famille:${g.titre}`),
    ...(retirees.length ? ['retirees'] : []),
  ];
  const toutOuvert = tousTiroirs.every((x) => ouverts.has(x));
  // Volet des réglages à gauche, qu'on referme pour donner toute la place à la liste (sa demande du
  // 13/12/2026) ; gardé fermé d'une fois à l'autre.
  const [voletFerme, setVoletFerme] = useState(() => {
    try {
      return localStorage.getItem(CLE_VOLET) === 'ferme';
    } catch {
      return false;
    }
  });
  const fermerVolet = (ferme: boolean) => {
    setVoletFerme(ferme);
    try {
      if (ferme) localStorage.setItem(CLE_VOLET, 'ferme');
      else localStorage.removeItem(CLE_VOLET);
    } catch {
      // Stockage refusé : le volet se rouvrira ouvert.
    }
  };

  const exporter = async () => {
    try {
      const base = (lireEtat().fichier?.nom ?? t('Nouveau dossier')).replace(/\.(trik|eds|unipos|json)$/i, '');
      const nom = await enregistrerOctets(
        new TextEncoder().encode(csvMetre(lignes)),
        `${base} - ${t('matériel')}.csv`,
        { nom: 'Fichier pour tableur (CSV)', extension: 'csv', mime: 'text/csv', titre: 'Enregistrer la liste du matériel' },
        lireEtat().fichier,
      );
      if (nom)
        afficherMessage(
          t('Liste du matériel enregistrée : « {nom} » ({n} lignes). Elle s’ouvre dans Excel ou LibreOffice.', { nom, n: lignes.length }),
        );
    } catch (e) {
      afficherMessage(t('La liste du matériel n’a pas pu être enregistrée : {v1}', { v1: (e as Error).message ?? String(e) }), 'erreur');
    }
  };

  // PDF de la liste seule (demande de l'auteur du 10/12/2026), même page que dans « Imprimer ».
  const [pdfEnCours, setPdfEnCours] = useState(false);
  // Point 6 du 15/12/2026 : d'abord l'aperçu modifiable, le PDF ensuite.
  const [apercu, setApercu] = useState(false);
  const { logo, signature } = useReglages();
  const nomsCircuits = useEditeur((e) => e.nomsCircuits);
  const creerPdfMateriel = async () => {
    setPdfEnCours(true);
    try {
      // Format, cartouche, logo et signature d'« Imprimer » : la même page que la liste du dossier imprimé.
      const pages = construirePages(lireEtat().document, optionsPdfMateriel(nomsCircuits), { logo, signature });
      const { creerPdf } = await import('../impression/pdf');
      const octets = await creerPdf(pages);
      const base = (lireEtat().fichier?.nom ?? t('Nouveau dossier')).replace(/\.(trik|eds|unipos|json)$/i, '');
      const nom = await enregistrerOctets(
        octets,
        `${base} - ${t('matériel')}.pdf`,
        { nom: 'Document PDF', extension: 'pdf', mime: 'application/pdf' },
        lireEtat().fichier,
      );
      if (nom)
        afficherMessage(tn(pages.length, 'PDF enregistré : « {nom} » ({n} page).', 'PDF enregistré : « {nom} » ({n} pages).', { nom }));
    } catch (e) {
      afficherMessage(t('Le PDF n’a pas pu être créé : {v1}', { v1: (e as Error).message ?? String(e) }), 'erreur');
    } finally {
      setPdfEnCours(false);
    }
  };

  return (
    <div className="onglet-avec-barre">
      <ArticlesProposes />
      <RappelMateriel />
      <QuestionUtp />

      <QuestionBoitiers />
      <QuestionGoulotte />
      {apercu && <ApercuMateriel fermer={() => setApercu(false)} creerPdf={() => void creerPdfMateriel()} enCours={pdfEnCours} />}
      <BarreBoutons nom={t('Matériel')}>
        <Groupe>
          <GrosBouton
            icone={Plus}
            texte={t('Ajouter une ligne')}
            titre={t('Ajouter à la main un article qui n’est pas dans la liste')}
            onClick={() => {
              changerMetre((x) => ({
                ...x,
                ajouts: [...(x.ajouts ?? []), { id: nouvelId(), designation: '', quantite: 1, unite: 'piece' }],
              }));
              // La nouvelle ligne se voit : son tiroir s'ouvre et vient à l'écran, son nom prêt à taper.
              changerTiroirs(['cat:ajouts'], true);
              requestAnimationFrame(() => {
                const champs = window.document.querySelectorAll<HTMLInputElement>('[data-tiroir="cat:ajouts"] input.metre-designation');
                const champ = champs[champs.length - 1];
                champ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                if (!AU_DOIGT) champ?.focus({ preventScroll: true });
              });
            }}
          />
          <GrosBouton
            icone={PackagePlus}
            texte={t('Petit matériel')}
            titre={t('Aller au petit matériel à cocher (goulottes, colliers de serrage, chevilles…)')}
            onClick={() => {
              changerTiroirs(['catalogue'], true);
              // Après l'ouverture du tiroir.
              requestAnimationFrame(() => {
                const bloc = window.document.querySelector<HTMLElement>('[data-tiroir="catalogue"]');
                bloc?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                // Au doigt, la case choisie d'office ouvrirait le clavier sur les familles.
                if (!AU_DOIGT) bloc?.querySelector<HTMLInputElement>('input[type=search]')?.focus({ preventScroll: true });
              });
            }}
          />
          <GrosBouton
            icone={FileSpreadsheet}
            texte={t('Tableur (CSV)')}
            titre={t('Enregistrer pour un tableur (CSV)…')}
            onClick={() => void exporter()}
          />
          <GrosBouton
            icone={FileDown}
            texte={pdfEnCours ? t('Création…') : t('PDF')}
            titre={t('Voir et modifier la page du PDF, puis la créer…')}
            desactive={pdfEnCours || !lignes.length}
            onClick={() => setApercu(true)}
          />
        </Groupe>
        <Groupe>
          <GrosBouton
            icone={RotateCcw}
            texte={t('Annuler mes changements')}
            titre={t(
              'Remettre toute la liste comme le logiciel l’a calculée : quantités, noms et unités changés à la main oubliés, lignes retirées remises. Les lignes ajoutées à la main restent.',
            )}
            desactive={!aDesChangements(m)}
            onClick={() =>
              void demander(
                t(
                  'Remettre toute la liste comme le logiciel l’a calculée ? Les quantités, noms et unités changés à la main seront oubliés et les lignes retirées remises. Les lignes ajoutées à la main restent.',
                ),
                t('Annuler mes changements'),
              ).then((oui) => oui && changerMetre(sansChangements))
            }
          />
        </Groupe>
        <Groupe>
          <GrosBouton
            icone={toutOuvert ? ChevronsDownUp : ChevronsUpDown}
            texte={toutOuvert ? t('Tout fermer') : t('Tout ouvrir')}
            titre={toutOuvert ? t('Fermer tous les tiroirs') : t('Ouvrir tous les tiroirs')}
            onClick={() => changerTiroirs(tousTiroirs, !toutOuvert)}
          />
        </Groupe>
      </BarreBoutons>
      <div className={`onglet-materiel${voletFerme ? ' volet-ferme' : ''}`}>
        {voletFerme ? (
          <button
            type="button"
            className="metre-volet-ouvrir"
            aria-label={t('Ouvrir le volet des réglages')}
            title={t('Ouvrir le volet des réglages')}
            onClick={() => fermerVolet(false)}
          >
            <PanelLeftOpen size={18} />
            <span>{t('Réglages')}</span>
          </button>
        ) : (
          <aside className="imprimer-options" aria-label={t('Réglages de l’estimation')}>
            <div className="metre-volet-haut">
              <button
                type="button"
                className="icone"
                aria-label={t('Fermer le volet des réglages')}
                title={t('Fermer le volet des réglages')}
                onClick={() => fermerVolet(true)}
              >
                <PanelLeftClose size={18} />
              </button>
            </div>
            <Dimensions document={document} />
            <div className="metre-vers-perso">
              <p className="aide">
                {t('Réglages de l’estimation, boîtes, plaques, pose, tubes et fournitures : onglet Personnalisation (Ctrl + 8).')}
              </p>
              <button type="button" className="bouton" onClick={() => changerOnglet('personnalisation')}>
                {t('Personnalisation')}
              </button>
            </div>
          </aside>
        )}
        <section className="metre" aria-label={t('Liste du matériel')}>
          <p className="metre-estimation" role="note">
            {t('Attention : ceci est une estimation.')}
          </p>
          <AlerteChemins {...angleDroit} />
          <p className="aide">
            {t(
              '« dessiné » : compté sur le schéma ou le plan. Sans marque : calculé par le logiciel (coffret, boîtiers, plaques, câbles…), à vérifier avec le client. Une quantité tapée reste, même si le dessin change. Case vide : à remplir.',
            )}
          </p>
          <CommentCompte />
          {categories.map((c) => {
            const groupe = lignes.filter((l) => l.categorie === c);
            if (!groupe.length) return null;
            const vides = groupe.filter((l) => l.quantite === null).length;
            return (
              <Tiroir
                key={c}
                cle={`cat:${c}`}
                titre={t(CATEGORIES_METRE[c])}
                info={tn(groupe.length, '{n} ligne', '{n} lignes')}
                alerte={vides ? tn(vides, '{n} à remplir', '{n} à remplir') : undefined}
                className="metre-categorie"
              >
                <table className="tableau-mesures metre-table">
                  <colgroup>
                    <col />
                    <col className="metre-col-quantite" />
                    <col className="metre-col-unite" />
                    <col className="metre-col-etat" />
                    <col className="metre-col-actions" />
                  </colgroup>
                  <thead>
                    <tr>
                      <th>{t('Désignation')}</th>
                      <th>{t('Quantité')}</th>
                      <th>{t('Unité')}</th>
                      <th />
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {groupe.map((l) => (
                      <Ligne key={l.cle} l={l} />
                    ))}
                  </tbody>
                </table>
              </Tiroir>
            );
          })}
          {lignes.length === 0 && <p className="aide">{t('Aucun matériel : dessinez le schéma ou le plan, ou ajoutez une ligne.')}</p>}
          <Catalogue m={m} />
          {retirees.length > 0 && (
            <Tiroir
              cle="retirees"
              titre={t('Lignes retirées')}
              info={tn(retirees.length, '{n} ligne', '{n} lignes')}
              className="metre-retirees"
            >
              {retirees.map((l) => (
                <p key={l.cle}>
                  <span>{l.designation}</span>
                  <button
                    type="button"
                    className="lien"
                    onClick={() => changerMetre((x) => ({ ...x, retirees: (x.retirees ?? []).filter((k) => k !== l.cle) }))}
                  >
                    {t('Remettre')}
                  </button>
                </p>
              ))}
            </Tiroir>
          )}
        </section>
      </div>
    </div>
  );
}
