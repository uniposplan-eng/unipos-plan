// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Onglet « Imprimer » : options de l'impression à gauche, aperçu des pages à droite (mis à jour
// à chaque changement), et « Créer le PDF » qui enregistre le dossier imprimé.
// Les options sont gardées sur cet ordinateur (elles servent pour tous les dossiers).

import { useEffect, useMemo, useRef, useState } from 'react';
import { FileDown, FolderCheck, RectangleHorizontal } from 'lucide-react';
import { construirePages, OPTIONS_PAR_DEFAUT, type Format, type OptionsImpression, type Page } from '../impression/pages';
import { useReglages } from '../config/reglages';
import { parmi, selonModele } from '../config/selon-modele';
import { BarreBoutons, GrosBouton, Groupe } from './BarreBoutons';
import { afficherMessage, lireEtat, useEditeur } from './etat';
import { enregistrerOctets } from './fichiers';
import { EtiquettesCoffret } from './EtiquettesCoffret';
import { csvMetre, metreDuDossier } from '../materiel/dossier';
import { t, tn } from '../langues';
import { useALEssai } from '../config/a-l-essai';

const CLE = 'unipos-plan.impression';

export function lireOptions(): OptionsImpression {
  try {
    // Valeur abîmée ou d'une autre forme : celle d'office (essai-reglages-abimes, 17/11/2026).
    const o = selonModele(OPTIONS_PAR_DEFAUT, JSON.parse(window.localStorage.getItem(CLE) ?? '{}'));
    return { ...o, format: parmi(['A4', 'A3'], o.format), ordreCircuits: parmi(['schema', 'alphabetique'], o.ordreCircuits) };
  } catch {
    return OPTIONS_PAR_DEFAUT;
  }
}

function Case({ nom, coche, changer }: { nom: string; coche: boolean; changer: (v: boolean) => void }) {
  return (
    <label className="option-case">
      <input type="checkbox" checked={coche} onChange={(e) => changer(e.target.checked)} />
      {nom}
    </label>
  );
}

/** Format de feuille choisi pour l'impression (montré aussi sous le plan de position). */
export function lireFormat(): Format {
  return lireOptions().format;
}

export function choisirFormat(format: Format): void {
  try {
    window.localStorage.setItem(CLE, JSON.stringify({ ...lireOptions(), format }));
  } catch {
    // Format non gardé (stockage indisponible) : sans conséquence.
  }
}

/**
 * Une page de l'aperçu. Son dessin n'est mis dans la page que lorsqu'elle approche de l'écran ;
 * les deux premières sont dessinées tout de suite. Essai sur la tablette du 13/11/2026 : un
 * dossier de mille symboles donnait 178 000 éléments de dessin, et quitter l'onglet prenait 4 à 5 s.
 */
export function ApercuPage({ page, immediat }: { page: Page; immediat: boolean }) {
  const cadre = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(immediat);
  useEffect(() => {
    const el = cadre.current;
    if (visible || !el) return;
    if (typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }
    const o = new IntersectionObserver((e) => e.some((x) => x.isIntersecting) && setVisible(true), { rootMargin: '25% 0px' });
    o.observe(el);
    return () => o.disconnect();
  }, [visible]);
  return (
    <div
      ref={cadre}
      className="imprimer-page"
      data-genre={page.genre}
      style={visible ? undefined : { aspectRatio: `${page.largeur} / ${page.hauteur}` }}
      dangerouslySetInnerHTML={visible ? { __html: page.svg } : undefined}
    />
  );
}

export function OngletImprimer() {
  // Le PDF se prépare pendant qu'on choisit les pages : le bouton répond ensuite plus vite.
  useEffect(() => {
    const id = window.setTimeout(() => void import('../impression/pdf').then((m) => m.prechargerPdf()), 400);
    return () => window.clearTimeout(id);
  }, []);
  const document = useEditeur((e) => e.document);
  const nomsCircuits = useEditeur((e) => e.nomsCircuits);
  const [options, setOptions] = useState<OptionsImpression>(lireOptions);
  const [enCours, setEnCours] = useState(false);
  const regler = (r: Partial<OptionsImpression>) => setOptions((o) => ({ ...o, ...r }));
  useEffect(() => {
    try {
      window.localStorage.setItem(CLE, JSON.stringify(options));
    } catch {
      // Options non gardées (stockage indisponible) : sans conséquence.
    }
  }, [options]);

  const avecMultifilaire = useALEssai('multifilaire');
  const complet = {
    ...options,
    nomsCircuits,
    multifilaire: options.multifilaire && avecMultifilaire,
    multiLibre: options.multiLibre !== false && avecMultifilaire,
  };
  const { logo, signature } = useReglages();
  const extras = { logo, signature };
  const pages = useMemo(() => construirePages(document, complet, extras), [document, JSON.stringify(complet), logo, signature]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Liste du matériel pour un tableur (Excel, LibreOffice), à côté du dossier. */
  const exporterMateriel = async () => {
    try {
      const lignes = metreDuDossier(document).lignes;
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
  const creer = async () => {
    setEnCours(true);
    try {
      const { creerPdf, remarqueLettres } = await import('../impression/pdf');
      let absentes = 0;
      // Les pages de l'aperçu, déjà faites pour ce dossier et ces réglages (pas refaites une 2e fois).
      const octets = await creerPdf(pages, undefined, (n) => (absentes = n));
      const base = (lireEtat().fichier?.nom ?? t('Nouveau dossier')).replace(/\.(trik|unipos|json)$/i, '');
      const nom = await enregistrerOctets(
        octets,
        `${base}.pdf`,
        { nom: 'Document PDF', extension: 'pdf', mime: 'application/pdf' },
        lireEtat().fichier,
      );
      if (nom)
        afficherMessage(
          tn(pages.length, 'PDF enregistré : « {nom} » ({n} page).', 'PDF enregistré : « {nom} » ({n} pages).', { nom }) +
            '\n' +
            t('Dans le lecteur PDF, imprimez en taille réelle (100 %, aucun ajustement) : sinon le plan n’est plus à l’échelle écrite.') +
            remarqueLettres(absentes),
        );
    } catch (e) {
      afficherMessage(t('Le PDF n’a pas pu être créé : {v1}', { v1: (e as Error).message ?? String(e) }), 'erreur');
    } finally {
      setEnCours(false);
    }
  };

  return (
    <div className="onglet-avec-barre">
      <BarreBoutons nom={t('Imprimer')}>
        <Groupe>
          <GrosBouton
            icone={FileDown}
            texte={enCours ? t('Création…') : t('Créer le PDF')}
            nom={t('Créer le PDF')}
            titre={t('Créer le dossier imprimé en PDF et choisir où l’enregistrer — Ctrl + P')}
            desactive={enCours || pages.length === 0}
            onClick={() => void creer()}
          />
        </Groupe>
        <Groupe>
          <GrosBouton
            icone={FolderCheck}
            texte={t('Dossier complet')}
            titre={t('Cocher toutes les parties : page de garde, schéma, circuits, légende, plan, journal')}
            onClick={() =>
              regler({
                garde: true,
                schema: true,
                listeCircuits: true,
                legende: true,
                plan: true,
                journal: true,
              })
            }
          />
        </Groupe>
        <Groupe>
          {(['A4', 'A3'] as const).map((f) => (
            <GrosBouton
              key={f}
              icone={RectangleHorizontal}
              texte={t('{f} paysage', { f })}
              nom={f}
              actif={options.format === f}
              titre={t('Papier {f}, toujours en paysage', { f })}
              onClick={() => regler({ format: f })}
            />
          ))}
        </Groupe>
      </BarreBoutons>
      <div className="onglet-imprimer">
        <aside className="imprimer-options" aria-label={t('Options de l’impression')}>
          <h2>{t('Que faut-il imprimer ?')}</h2>
          <Case nom={t('Schéma unifilaire')} coche={options.schema} changer={(v) => regler({ schema: v })} />
          <p className="aide">
            {t(
              'Le schéma est mis à l’échelle de la hauteur de la page et coupé entre deux circuits. Pour commencer une page à un circuit précis : propriété « Démarrer sur une nouvelle page » de son disjoncteur.',
            )}
          </p>
          {avecMultifilaire && (
            <>
              <Case nom={t('Schéma multifilaire')} coche={options.multifilaire} changer={(v) => regler({ multifilaire: v })} />
              <p className="aide">
                {t('Un trait par fil, tiré de l’unifilaire. En plus du schéma unifilaire, jamais à sa place (RGIE, Livre 1, 3.1.2.1).')}
              </p>
              {document.multiLibre && (
                <Case
                  nom={t('Multifilaire dessiné à la main')}
                  coche={options.multiLibre !== false}
                  changer={(v) => regler({ multiLibre: v })}
                />
              )}
            </>
          )}
          <Case nom={t('Liste des circuits')} coche={options.listeCircuits} changer={(v) => regler({ listeCircuits: v })} />
          {options.listeCircuits && (
            <div className="imprimer-choix" role="radiogroup" aria-label={t('Ordre des circuits')}>
              {(
                [
                  ['schema', t('Dans l’ordre du schéma')],
                  ['alphabetique', t('Par ordre alphabétique')],
                ] as const
              ).map(([v, nom]) => (
                <label key={v} className="option-case">
                  <input type="radio" name="ordre" checked={options.ordreCircuits === v} onChange={() => regler({ ordreCircuits: v })} />
                  {nom}
                </label>
              ))}
            </div>
          )}
          <Case nom={t('Liste du matériel')} coche={options.materiel} changer={(v) => regler({ materiel: v })} />
          <p className="aide">
            {t('Le métré de l’onglet Matériel (Ctrl + 4), avec vos changements.')}{' '}
            <button type="button" className="lien" onClick={() => void exporterMateriel()}>
              {t('Enregistrer pour un tableur (CSV)…')}
            </button>
          </p>
          <Case nom={t('Légende des symboles')} coche={options.legende} changer={(v) => regler({ legende: v })} />
          <p className="aide">{t('Le RGIE demande une légende pour tout symbole absent de son tableau 2.23 (Livre 1, 2.13).')}</p>
          <Case nom={t('Plan de position (une page par étage)')} coche={options.plan} changer={(v) => regler({ plan: v })} />
          <p className="aide">{t('L’image de fond verrouillée (photo, PDF) sert à dessiner : elle n’est pas imprimée.')}</p>
          {/* Certains lecteurs PDF (Evince sous Linux) ignorent la taille réelle demandée dans le PDF (essai Linux, 18/11/2026). */}
          <p className="aide">
            {t('Dans le lecteur PDF, imprimez en taille réelle (100 %, aucun ajustement) : sinon le plan n’est plus à l’échelle écrite.')}
          </p>
          <Case nom={t('Journal des modifications')} coche={options.journal} changer={(v) => regler({ journal: v })} />
          <p className="aide">
            {t('Tenu dans l’onglet Document (bouton « Nouvelle version ») ; six lignes vides pour la suite, à la main.')}
          </p>
          <Case nom={t('Page de garde avec sommaire')} coche={options.garde} changer={(v) => regler({ garde: v })} />
          <h2>{t('Dans le cartouche')}</h2>
          <Case nom={t('Date d’impression')} coche={options.date} changer={(v) => regler({ date: v })} />
          <Case nom={t('Tension et nature du courant')} coche={options.tension} changer={(v) => regler({ tension: v })} />
          <Case nom={t('Schéma de mise à la terre')} coche={options.schemaTerre} changer={(v) => regler({ schemaTerre: v })} />
          <label className="option">
            <span>{t('Informations supplémentaires')}</span>
            <textarea rows={2} value={options.infos} onChange={(e) => regler({ infos: e.target.value })} />
          </label>
          <p className="aide">
            {t(
              'Le client, l’installateur, l’organisme agréé, la tension et la version viennent de l’onglet Document. Les cases de signature (installateur, propriétaire, organisme agréé) sont sur chaque page.',
            )}
          </p>
          <EtiquettesCoffret />
        </aside>
        <section className="imprimer-apercu" aria-label={t('Aperçu des pages')}>
          <p className="imprimer-nombre">
            {tn(pages.length, '{n} page · {format} paysage', '{n} pages · {format} paysage', { format: options.format })}
          </p>
          {pages.map((p, i) => (
            <ApercuPage key={i} page={p} immediat={i < 2} />
          ))}
          {pages.length === 0 && <p className="aide">{t('Cochez au moins une partie du dossier à imprimer.')}</p>}
        </section>
      </div>
    </div>
  );
}
