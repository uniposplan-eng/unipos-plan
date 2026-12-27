// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Fenêtre « Configuration » (comme les réglages de Trikker) : colonne d'onglets à gauche,
// réglages à droite, enregistrés aussitôt sur cet ordinateur (config/reglages.ts).
// - Installateur : coordonnées, logo et signature (imprimés dans le cartouche du PDF) ;
// - Organisme agréé par défaut ;
// - Schéma : taille des points orange ;
// - Bibliothèque : valeurs par défaut des disjoncteurs, des circuits tout faits et du nouveau dossier ;
// - Sauvegardes : sauvegarde automatique et liste des sauvegardes à rouvrir.

import { useEffect, useId, useState, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { modifierReglages, reduireImage, useReglages, type Reglages } from '../config/reglages';
import { CALIBRES, COURBES, POUVOIRS_COUPURE, TYPES_CABLE } from '../modele/valeurs';
import type { Coordonnees } from '../modele/types';
import { afficherConfiguration, afficherMessage, choisirLangueDossier, modifierDocument } from './etat';
import { enTauri } from './commandes-fichier';
import { listerSauvegardes, ouvrirDossierSauvegardes, ouvrirSauvegarde, sauvegarderMaintenant, type InfoSauvegarde } from './sauvegardes';
import { LANGUES, t, tn, tx, useLangue } from '../langues';
import { ENTREES, nomEntree } from './bibliotheque';
import { cacherOriginal, exporterMaBibliotheque, importerMaBibliotheque, useMaBibliotheque } from './bibliotheque-perso';
import { choisirFichierTexte, enregistrerOctets } from './fichiers';

type Page = 'langue' | 'installateur' | 'organisme' | 'schema' | 'bibliotheque' | 'sauvegardes';

const PAGES: { id: Page; nom: string }[] = [
  { id: 'langue', nom: 'Langue' },
  { id: 'installateur', nom: 'Installateur' },
  { id: 'organisme', nom: 'Organisme agréé' },
  { id: 'schema', nom: 'Schéma unifilaire' },
  { id: 'bibliotheque', nom: 'Bibliothèque' },
  { id: 'sauvegardes', nom: 'Sauvegardes' },
];

function regler(changer: (r: Reglages) => Reglages) {
  if (!modifierReglages(changer)) afficherMessage(t('Les réglages n’ont pas pu être enregistrés sur cet ordinateur.'), 'erreur');
}

function Saisie({
  libelle,
  valeur,
  changer,
  large,
  type = 'text',
}: {
  libelle: string;
  valeur: string;
  changer: (v: string) => void;
  large?: boolean;
  type?: string;
}) {
  const id = useId();
  return (
    <label className={`champ-doc${large ? ' champ-large' : ''}`} htmlFor={id}>
      <span>{libelle}</span>
      <input id={id} type={type} value={valeur} onChange={(e) => changer(e.target.value)} />
    </label>
  );
}

function Liste<T extends string | number>({
  libelle,
  valeur,
  choix,
  changer,
  unite = '',
}: {
  libelle: string;
  valeur: T;
  choix: readonly T[];
  changer: (v: T) => void;
  unite?: string;
}) {
  const id = useId();
  return (
    <label className="champ-doc" htmlFor={id}>
      <span>{libelle}</span>
      <select id={id} value={String(valeur)} onChange={(e) => changer(choix.find((c) => String(c) === e.target.value) ?? valeur)}>
        {choix.map((c) => (
          <option key={String(c)} value={String(c)}>
            {String(c).replace('.', ',')}
            {unite}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Coordonnées (installateur ou organisme), avec la qualité et la TVA pour l'installateur. */
function Coordonnees_({
  c,
  changer,
  installateur,
}: {
  c: Coordonnees & { qualite?: string; tva?: string };
  changer: (c: Coordonnees & { qualite?: string; tva?: string }) => void;
  installateur?: boolean;
}) {
  const a = c.adresse;
  const adr = (cle: keyof Coordonnees['adresse']) => (v: string) => changer({ ...c, adresse: { ...a, [cle]: v } });
  return (
    <div className="grille-doc">
      <Saisie libelle={t('Nom')} valeur={c.nom} changer={(v) => changer({ ...c, nom: v })} large />
      {installateur && (
        <>
          <Saisie
            libelle={t('Qualité (ex. installateur électricien)')}
            valeur={c.qualite ?? ''}
            changer={(v) => changer({ ...c, qualite: v })}
            large
          />
          <Saisie libelle={t('Numéro de TVA')} valeur={c.tva ?? ''} changer={(v) => changer({ ...c, tva: v })} />
        </>
      )}
      <Saisie libelle={t('Rue')} valeur={a.rue} changer={adr('rue')} large />
      <Saisie libelle={t('Numéro')} valeur={a.numero} changer={adr('numero')} />
      <Saisie libelle={t('Boîte')} valeur={a.boite} changer={adr('boite')} />
      <Saisie libelle={t('Code postal')} valeur={a.codePostal} changer={adr('codePostal')} />
      <Saisie libelle={t('Commune')} valeur={a.commune} changer={adr('commune')} />
      <Saisie libelle={t('Téléphone')} valeur={c.telephone} changer={(v) => changer({ ...c, telephone: v })} type="tel" />
      <Saisie libelle={t('GSM')} valeur={c.gsm} changer={(v) => changer({ ...c, gsm: v })} type="tel" />
      <Saisie libelle={t('E-mail')} valeur={c.email} changer={(v) => changer({ ...c, email: v })} type="email" large />
    </div>
  );
}

/** Image (logo ou signature) : aperçu, « Choisir une image… » et « Retirer ». */
function Image_({ titre, valeur, changer, aide }: { titre: string; valeur: string; changer: (v: string) => void; aide: string }) {
  const id = useId();
  return (
    <div className="config-image">
      <h3>{titre}</h3>
      <div className="config-image-cadre">{valeur ? <img src={valeur} alt={titre} /> : <span>{t('Aucune image')}</span>}</div>
      <label className="bouton" htmlFor={id}>
        {t('Choisir une image…')}
      </label>
      <input
        id={id}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif,image/bmp"
        hidden
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (!f) return;
          try {
            changer(await reduireImage(f));
          } catch {
            afficherMessage(t('Cette image n’a pas pu être lue.'), 'erreur');
          }
        }}
      />
      {valeur && (
        <button type="button" onClick={() => changer('')}>
          {t('Retirer')}
        </button>
      )}
      <p className="aide">{aide}</p>
    </div>
  );
}

function Section({ titre, children }: { titre: string; children: ReactNode }) {
  return (
    <section className="config-section">
      <h3>{titre}</h3>
      {children}
    </section>
  );
}

let pageOuverte: Page = 'installateur';

/** Choix de la langue du logiciel (demande du 8/11/2026). Le titre est écrit dans les trois langues. */
function PageLangue() {
  const langue = useLangue();
  return (
    <Section titre="Langue / Taal / Sprache" /* pas-traduire */>
      <div className="config-boutons" role="group" aria-label="Langue / Taal / Sprache" /* pas-traduire */>
        {LANGUES.map((l) => (
          <button
            key={l.id}
            type="button"
            aria-pressed={langue === l.id}
            className={langue === l.id ? 'choisie' : undefined}
            onClick={() => void choisirLangueDossier(l.id)}
          >
            {l.nom}
          </button>
        ))}
      </div>
      <p className="aide">
        {t(
          'Toutes les fenêtres, le schéma, le plan et le PDF passent dans la langue choisie, ainsi que les noms posés par la bibliothèque (circuits tout faits, modules…). Les textes que vous avez écrits vous-même (noms de circuits, adresses…) ne sont pas changés.',
        )}
      </p>
    </Section>
  );
}

/**
 * Mes symboles (demande du 11/11/2026) : combien, exporter dans un fichier et importer sur un
 * autre appareil (PC, tablette, Fold), faire revenir les symboles prévus cachés.
 */
function PageMesSymboles() {
  const b = useMaBibliotheque();
  const caches = b.caches.map((id) => ENTREES.find((e) => e.id === id)).filter((e) => !!e);
  return (
    <>
      <Section titre={t('Mes symboles')}>
        <p className="aide">
          {tn(b.symboles.length, '{n} symbole ajouté par vous', '{n} symboles ajoutés par vous')}
          {' — '}
          {t(
            'Pour en ajouter : sélectionnez un symbole sur le schéma, puis « Ranger » ou clic droit › « Ajouter à la bibliothèque ». Ils sont gardés sur cet appareil : exportez-les pour les garder en lieu sûr (OneDrive…) ou les reprendre sur un autre appareil.',
          )}
        </p>
        <div className="config-boutons">
          <button
            type="button"
            disabled={!b.symboles.length && !b.caches.length}
            onClick={() =>
              void enregistrerOctets(new TextEncoder().encode(exporterMaBibliotheque()), t('Ma bibliothèque UniPos Plan') + '.json', {
                nom: 'Bibliothèque UniPos Plan',
                extension: 'json',
                mime: 'application/json',
                titre: 'Exporter mes symboles',
              })
                .then((nom) => nom && afficherMessage(t('Mes symboles sont exportés dans « {nom} ».', { nom })))
                .catch((e: unknown) => afficherMessage(t('L’export n’a pas pu se faire : {erreur}', { erreur: String(e) }), 'erreur'))
            }
          >
            {t('Exporter mes symboles…')}
          </button>
          <button
            type="button"
            onClick={() =>
              void choisirFichierTexte({ nom: 'Bibliothèque UniPos Plan', extension: 'json', titre: 'Importer des symboles' })
                .then((texte) => {
                  if (texte === null) return;
                  const n = importerMaBibliotheque(texte);
                  afficherMessage(
                    n === null
                      ? t('Ce fichier n’est pas une bibliothèque exportée par UniPos Plan.')
                      : tn(n, '{n} symbole repris dans la bibliothèque.', '{n} symboles repris dans la bibliothèque.'),
                    n === null ? 'erreur' : 'info',
                  );
                })
                .catch((e: unknown) => afficherMessage(t('L’import n’a pas pu se faire : {erreur}', { erreur: String(e) }), 'erreur'))
            }
          >
            {t('Importer des symboles…')}
          </button>
        </div>
      </Section>
      <Section titre={t('Symboles prévus supprimés')}>
        {caches.length === 0 ? (
          <p className="aide">
            {t('Aucun : clic droit ou appui long sur un symbole de la bibliothèque pour le modifier ou le supprimer.')}
          </p>
        ) : (
          <ul className="config-sauvegardes">
            {caches.map((e) => (
              <li key={e.id}>
                <span>{nomEntree(e)}</span>
                <button type="button" onClick={() => cacherOriginal(e.id, false)}>
                  {t('Faire revenir')}
                </button>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </>
  );
}

function PageSauvegardes({ r }: { r: Reglages }) {
  const [liste, setListe] = useState<InfoSauvegarde[] | null>(null);
  const recharger = () =>
    void listerSauvegardes()
      .then(setListe)
      .catch(() => setListe([]));
  useEffect(recharger, []);
  return (
    <>
      <Section titre={t('Sauvegarde automatique')}>
        <label className="option-case">
          <input
            type="checkbox"
            checked={r.sauvegardes.actif}
            onChange={(e) => regler((x) => ({ ...x, sauvegardes: { ...x.sauvegardes, actif: e.target.checked } }))}
          />
          {t('Créer automatiquement une sauvegarde de mon dossier')}
        </label>
        <label className="config-curseur">
          <span>
            {/* Une minute : « Chaque minute » (« Toutes les 1 minute », « Jede 1 Minute » sonnaient faux, essai Linux du 11/11/2026). */}
            {r.sauvegardes.minutes > 1 ? (
              tx('Toutes les {n} minutes', { n: <strong>{r.sauvegardes.minutes}</strong> })
            ) : (
              <strong>{t('Chaque minute')}</strong>
            )}
          </span>
          <input
            type="range"
            min={1}
            max={20}
            value={r.sauvegardes.minutes}
            aria-label={t('Intervalle des sauvegardes (minutes)')}
            onChange={(e) => regler((x) => ({ ...x, sauvegardes: { ...x.sauvegardes, minutes: Number(e.target.value) } }))}
          />
        </label>
        <p className="aide">
          {t(
            'Une sauvegarde n’est écrite que si le dossier a changé. Une seule par dossier, gardée par le programme (pas dans vos dossiers) et effacée dès que le dossier est enregistré : il n’en reste que si le programme a été fermé sans enregistrer.',
          )}
        </p>
      </Section>
      <Section titre={t('Sauvegardes existantes')}>
        <div className="config-boutons">
          <button
            type="button"
            onClick={() =>
              void sauvegarderMaintenant().then((ok) => {
                afficherMessage(ok ? t('Sauvegarde écrite.') : t('La sauvegarde n’a pas pu être écrite.'), ok ? 'info' : 'erreur');
                recharger();
              })
            }
          >
            {t('Sauvegarder maintenant')}
          </button>
          {enTauri() && (
            <button type="button" onClick={() => void ouvrirDossierSauvegardes()}>
              {t('Ouvrir le dossier')}
            </button>
          )}
        </div>
        {liste === null ? (
          <p className="aide">{t('Lecture…')}</p>
        ) : liste.length === 0 ? (
          <p className="aide">{t('Aucune sauvegarde pour le moment.')}</p>
        ) : (
          <ul className="config-sauvegardes">
            {liste.map((s) => (
              <li key={s.fichier}>
                <span>
                  <strong>{s.dossier}</strong> —{' '}
                  {t('{date} à {heure}', {
                    date: `${s.horodatage.slice(8, 10)}/${s.horodatage.slice(5, 7)}/${s.horodatage.slice(0, 4)}`,
                    heure: s.horodatage.slice(11).replace(/\./g, ':'),
                  })}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    afficherConfiguration(false);
                    void ouvrirSauvegarde(s);
                  }}
                >
                  {t('Ouvrir')}
                </button>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </>
  );
}

export function FenetreConfiguration() {
  const r = useReglages();
  // Page gardée quand on change de langue (le logiciel est alors redessiné).
  const [page, setPageLocale] = useState<Page>(pageOuverte);
  const setPage = (p: Page) => {
    pageOuverte = p;
    setPageLocale(p);
  };
  useEffect(() => {
    const touche = (e: KeyboardEvent) => {
      if (e.key === 'Escape') afficherConfiguration(false);
    };
    window.addEventListener('keydown', touche);
    return () => window.removeEventListener('keydown', touche);
  }, []);
  const d = r.defauts;
  const defaut =
    <K extends keyof Reglages['defauts']>(cle: K) =>
    (v: Reglages['defauts'][K]) =>
      regler((x) => ({ ...x, defauts: { ...x.defauts, [cle]: v } }));

  return (
    <div className="fenetre-fond" onMouseDown={(e) => e.target === e.currentTarget && afficherConfiguration(false)}>
      <div className="fenetre fenetre-configuration" role="dialog" aria-modal="true" aria-label={t('Configuration')}>
        <header>
          <h2>{t('Configuration')}</h2>
          <button
            type="button"
            className="icone"
            aria-label={t('Fermer')}
            title={t('Fermer — Échap')}
            onClick={() => afficherConfiguration(false)}
          >
            <X size={18} />
          </button>
        </header>
        <div className="fenetre-corps">
          <nav className="config-onglets" aria-label={t('Parties de la configuration')}>
            {PAGES.map((p) => (
              <button key={p.id} type="button" aria-current={p.id === page ? 'page' : undefined} onClick={() => setPage(p.id)}>
                {t(p.nom)}
              </button>
            ))}
          </nav>
          <div className="config-page">
            {page === 'langue' && <PageLangue />}
            {page === 'installateur' && (
              <>
                <p className="aide">
                  {t(
                    'Repris dans chaque nouveau dossier et imprimé dans le cartouche (RGIE Livre 1, 3.1.2 : nom, qualité et numéro de TVA du responsable des travaux).',
                  )}
                </p>
                <Coordonnees_
                  c={r.installateur}
                  installateur
                  changer={(c) => regler((x) => ({ ...x, installateur: { ...x.installateur, ...c } }))}
                />
                <div className="config-boutons">
                  <button
                    type="button"
                    onClick={() => {
                      modifierDocument((doc) => ({
                        ...doc,
                        infos: { ...doc.infos, installateur: { ...structuredClone(r.installateur), client: false } },
                      }));
                      afficherMessage(t('Installateur recopié dans le dossier ouvert.'));
                    }}
                  >
                    {t('Recopier dans le dossier ouvert')}
                  </button>
                </div>
                <div className="config-images">
                  <Image_
                    titre={t('Logo')}
                    valeur={r.logo}
                    changer={(v) => regler((x) => ({ ...x, logo: v }))}
                    aide={t('Imprimé dans la case de l’installateur.')}
                  />
                  <Image_
                    titre={t('Signature')}
                    valeur={r.signature}
                    changer={(v) => regler((x) => ({ ...x, signature: v }))}
                    aide={t('Imprimée dans la case « Installateur » des signatures (photo ou scan de votre signature).')}
                  />
                </div>
              </>
            )}
            {page === 'organisme' && (
              <>
                <p className="aide">
                  {t('Organisme agréé repris dans chaque nouveau dossier (modifiable ensuite dans l’onglet Document).')}
                </p>
                <Coordonnees_ c={r.organisme} changer={(c) => regler((x) => ({ ...x, organisme: { ...x.organisme, ...c } }))} />
                <div className="config-boutons">
                  <button
                    type="button"
                    onClick={() => {
                      modifierDocument((doc) => ({ ...doc, infos: { ...doc.infos, organisme: structuredClone(r.organisme) } }));
                      afficherMessage(t('Organisme agréé recopié dans le dossier ouvert.'));
                    }}
                  >
                    {t('Recopier dans le dossier ouvert')}
                  </button>
                </div>
              </>
            )}
            {page === 'schema' && (
              <Section titre={t('Points d’insertion (points orange)')}>
                <label className="config-curseur">
                  <span>{tx('Taille : {taille}', { taille: <strong>{Math.round(r.taillePoints * 100)} %</strong> })}</span>
                  <input
                    type="range"
                    min={0.6}
                    max={2}
                    step={0.1}
                    value={r.taillePoints}
                    aria-label={t('Taille des points orange')}
                    onChange={(e) => regler((x) => ({ ...x, taillePoints: Number(e.target.value) }))}
                  />
                </label>
                <p className="aide">{t('Des points plus gros sont plus faciles à toucher sur une tablette.')}</p>
              </Section>
            )}
            {page === 'bibliotheque' && (
              <>
                <Section titre={t('Disjoncteurs placés depuis la bibliothèque')}>
                  <div className="grille-doc">
                    <Liste
                      libelle={t('Pouvoir de coupure')}
                      valeur={d.pouvoirCoupure}
                      choix={POUVOIRS_COUPURE}
                      unite=" kA"
                      changer={defaut('pouvoirCoupure')}
                    />
                    <Liste libelle={t('Courbe')} valeur={d.courbe} choix={COURBES} changer={defaut('courbe')} />
                  </div>
                </Section>
                <Section titre={t('Circuits tout faits')}>
                  <div className="grille-doc">
                    <Liste
                      libelle={t('Circuit de prises')}
                      valeur={d.calibrePrises}
                      choix={[16, 20]}
                      unite=" A"
                      changer={defaut('calibrePrises')}
                    />
                    <Liste
                      libelle={t('Circuit d’éclairage')}
                      valeur={d.calibreEclairage}
                      choix={[10, 16]}
                      unite=" A"
                      changer={defaut('calibreEclairage')}
                    />
                    <Liste libelle={t('Type de câble')} valeur={d.typeCable} choix={TYPES_CABLE} changer={defaut('typeCable')} />
                  </div>
                </Section>
                <Section titre={t('Nouveau dossier')}>
                  <div className="grille-doc">
                    <Liste
                      libelle={t('Différentiel principal 300 mA')}
                      valeur={d.calibrePrincipal}
                      choix={CALIBRES.filter((c) => c >= 25 && c <= 100)}
                      unite=" A"
                      changer={defaut('calibrePrincipal')}
                    />
                    <Liste libelle={t('Pôles')} valeur={d.polesPrincipal} choix={[2, 4]} changer={defaut('polesPrincipal')} />
                    <Liste
                      libelle={t('Différentiels 30 mA déjà posés')}
                      valeur={d.differentiels30}
                      choix={[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]}
                      changer={defaut('differentiels30')}
                    />
                  </div>
                </Section>
                <PageMesSymboles />
              </>
            )}
            {page === 'sauvegardes' && <PageSauvegardes r={r} />}
          </div>
        </div>
      </div>
    </div>
  );
}
