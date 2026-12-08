// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Onglet « Extra » : Configuration, légende des symboles, guides (schéma, plan, étiquettes,
// domotique, avec un exemple à ouvrir), aide (nos propres textes : premiers pas et raccourcis
// clavier) et « À propos ».

import { useLayoutEffect, useRef, useState } from 'react';
import { BookOpen, Cpu, FileText, House, Settings, Shapes, Tags } from 'lucide-react';
import { CONDITIONS } from '../config/conditions';
import { AUTEUR, LICENCE, NOM_PRODUIT, VERSION, VERSION_RGIE } from '../config/produit';
import { exempleDansLaLangue, GUIDES, type EtapeGuide, type ExempleGuide, type Guide } from '../guides/guides';
import { lireTexte } from '../modele/fichier';
import { BarreBoutons, GrosBouton, Groupe } from './BarreBoutons';
import { afficherConfiguration, ouvrirExemple } from './etat';
import { langueCourante, t, tx } from '../langues';

const ICONES_GUIDES = { schema: FileText, plan: House, etiquettes: Tags, domotique: Cpu } as const;

/**
 * Guide affiché et position dans la page : gardés quand on quitte l'onglet (pour regarder un
 * exemple), et retrouvés au retour.
 */
let guideAffiche: string | null = null;
let defilement = 0;

/** Ouvre l'exemple par-dessus le dossier en cours : « Fermer l'exemple » revient ici. */
function voirExemple(x: ExempleGuide): void {
  // Dans la langue choisie : noms de circuits, de pièces… traduits (outils/exemples-langues.mjs).
  void exempleDansLaLangue(x.texte).then((texte) => ouvrirExemple(lireTexte(texte).document, t(x.nom), x.onglet));
}

const dossierImages = () => (langueCourante() === 'fr' ? '' : `${langueCourante()}/`);

/** Une étape : du texte seul, ou une phrase avec sa capture d'écran. */
function Etape({ etape }: { etape: EtapeGuide }) {
  if (typeof etape === 'string') return <li>{t(etape)}</li>;
  return (
    <li className="etape-image">
      <p>{t(etape.texte)}</p>
      {/* Images du logiciel dans la langue choisie (public/guide/nl, de : npm run images-guide -- --langue=nl). */}
      <img src={`${import.meta.env.BASE_URL}guide/${dossierImages()}${etape.image}`} alt={t(etape.texte)} loading="lazy" />
    </li>
  );
}

function VueGuide({ guide, fermer }: { guide: Guide; fermer: () => void }) {
  const zone = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const z = zone.current;
    if (!z) return;
    z.scrollTop = defilement;
    return () => {
      defilement = z.scrollTop;
    };
  }, []);
  const enImages = guide.parties.some((p) => p.etapes.some((e) => typeof e !== 'string'));
  return (
    <div ref={zone} className={`onglet-extra guide${enImages ? ' en-images' : ''}`}>
      <section className="carte-doc guide-intro">
        <h2>{t(guide.titre)}</h2>
        <p>{t(guide.intro)}</p>
        <button type="button" className="lien" onClick={fermer}>
          {t('Retour à l’aide')}
        </button>
      </section>
      {guide.parties.map((p, i) => (
        <section key={p.titre} className="carte-doc">
          <h2>
            {i + 1}. {t(p.titre)}
          </h2>
          <ul className="extra-etapes">
            {p.etapes.map((e, j) => (
              <Etape key={j} etape={e} />
            ))}
          </ul>
        </section>
      ))}
      <section className="carte-doc">
        <h2>{guide.exemples.length > 1 ? t('Exemples') : t('Exemple')}</h2>
        <ul className="guide-exemples">
          {guide.exemples.map((x) => (
            <li key={x.nom + x.onglet}>
              <strong>{t(x.nom)}</strong>
              <span>{t(x.description)}</span>
              <button type="button" className="bouton bouton-principal" onClick={() => voirExemple(x)}>
                {t('Ouvrir cet exemple')}
              </button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

// liste-a-traduire (affichée avec t())
const RACCOURCIS: [string, string][] = [
  ['Ctrl + 1, 2, 5, 6', 'Onglets Document, Schéma unifilaire, Imprimer, Extra'],
  ['Ctrl + O', 'Ouvrir un dossier ou un fichier Trikker (.trik)'],
  ['Ctrl + S / Ctrl + Maj + S', 'Enregistrer / Enregistrer sous'],
  ['Ctrl + Z / Ctrl + Y', 'Annuler / Rétablir'],
  ['Ctrl + D', 'Dessiner : reprendre le dernier élément choisi dans la bibliothèque'],
  ['Ctrl + E ou Échap', 'Sélectionner (arrêter de placer)'],
  ['Suppr', 'Effacer le symbole sélectionné (ou toute la branche après un 2e clic)'],
  ['Ctrl + C', 'Copier la sélection (catégorie « Symboles copiés »)'],
  ['Ctrl + X', 'Déplacer la sélection et tout ce qui la suit'],
  ['Ctrl + ← / Ctrl + →', 'Avancer / reculer le symbole d’une place'],
  ['Ctrl + P', 'Imprimer (PDF)'],
];

// liste-a-traduire (affichée avec t())
const ETAPES: [string, string][] = [
  ['Document', 'Remplissez le client, l’adresse de l’installation (avec le code EAN), l’installateur et l’organisme agréé.'],
  [
    'Schéma unifilaire',
    'Choisissez un élément dans la bibliothèque à gauche (la flèche ▸ montre ses variantes), puis cliquez sur un point orange. Le schéma se range tout seul ; les lettres des circuits et les numéros des points sont calculés.',
  ],
  [
    'Valeurs',
    'Cliquez sur une valeur écrite dans le schéma (ex. « 16 ») pour la changer, ou sélectionnez le symbole et utilisez la grille des propriétés à droite.',
  ],
  [
    'Imprimer',
    'Choisissez A4 ou A3, ce qu’il faut imprimer, puis « Créer le PDF ». Le cartouche reprend ce qu’exige le RGIE (Livre 1, 3.1.2).',
  ],
  [
    'Enregistrer',
    'Les dossiers sont des fichiers .unipos sur votre ordinateur. Les fichiers Trikker (.trik) s’ouvrent aussi : ils sont importés, jamais modifiés.',
  ],
];

export function OngletExtra() {
  const [guide, choisirGuide] = useState<Guide | null>(() => GUIDES.find((g) => g.id === guideAffiche) ?? null);
  const setGuide = (g: Guide | null) => {
    guideAffiche = g?.id ?? null;
    defilement = 0;
    choisirGuide(g);
  };
  return (
    <div className="onglet-avec-barre">
      <BarreBoutons nom={t('Extra')}>
        <Groupe>
          <GrosBouton
            icone={Settings}
            texte={t('Configuration')}
            titre={t('Réglages du programme')}
            onClick={() => afficherConfiguration(true)}
          />
          <GrosBouton
            icone={BookOpen}
            texte={t('Aide')}
            titre={t('Premiers pas et raccourcis clavier')}
            onClick={() => {
              setGuide(null);
              requestAnimationFrame(() => document.getElementById('aide')?.scrollIntoView({ behavior: 'smooth' }));
            }}
          />
        </Groupe>
        <Groupe>
          <GrosBouton
            icone={Shapes}
            texte={t('Légende')}
            nom={t('Légende des symboles')}
            titre={t('Tous les symboles du logiciel, avec leur nom')}
            onClick={() => (location.hash = '#/legende')}
          />
        </Groupe>
        <Groupe>
          {GUIDES.map((g) => (
            <GrosBouton
              key={g.id}
              icone={ICONES_GUIDES[g.id as keyof typeof ICONES_GUIDES] ?? BookOpen}
              texte={t(g.titre)}
              titre={t('Guide : {titre}, avec un exemple à ouvrir', { titre: t(g.titre) })}
              actif={guide?.id === g.id}
              onClick={() => setGuide(guide?.id === g.id ? null : g)}
            />
          ))}
        </Groupe>
      </BarreBoutons>
      {guide ? (
        <VueGuide guide={guide} fermer={() => setGuide(null)} />
      ) : (
        <div className="onglet-extra">
          <section className="carte-doc" id="aide">
            <h2>{t('Premiers pas')}</h2>
            <ol className="extra-etapes">
              {ETAPES.map(([titre, texte]) => (
                <li key={titre}>
                  <strong>{t(titre)}</strong> — {t(texte)}
                </li>
              ))}
            </ol>
          </section>
          <section className="carte-doc">
            <h2>{t('Raccourcis clavier')}</h2>
            <table className="extra-raccourcis">
              <tbody>
                {RACCOURCIS.map(([touches, action]) => (
                  <tr key={touches}>
                    <th scope="row">
                      <kbd>{t(touches)}</kbd>
                    </th>
                    <td>{t(action)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
          <section className="carte-doc">
            <h2>{t('À propos')}</h2>
            <p>{tx('{produit} version {version}.', { produit: <strong>{NOM_PRODUIT}</strong>, version: VERSION })}</p>
            <p>
              {t(
                'Logiciel libre et gratuit, sous licence GNU AGPL version 3 ou ultérieure ({licence}). © 2026 {auteur}. Vous pouvez l’utiliser, l’étudier, le modifier et le redistribuer ; une version modifiée mise à disposition d’autres personnes doit rester libre, avec son code source.',
                { licence: LICENCE, auteur: AUTEUR },
              )}
            </p>
            <p>
              {t(
                'Les dossiers sont enregistrés sur votre ordinateur uniquement, et le PDF est créé sur votre ordinateur : rien n’est envoyé sur Internet.',
              )}
            </p>
            <p>
              {t(
                'Symboles du schéma : tableau 2.23 du RGIE (Livre 1) et normes IEC ; les autres sont expliqués dans la légende imprimée. Bibliothèques employées : React, Tauri, jsPDF, svg2pdf.js et pdf.js, icônes Lucide, polices Inter et Liberation Sans, chacune sous sa propre licence libre (liste complète ci-dessous).',
              )}
            </p>
          </section>
          <ConditionsUtilisation />
        </div>
      )}
    </div>
  );
}

/** Conditions d'utilisation (src/config/conditions.ts) et licences des bibliothèques. */
function ConditionsUtilisation() {
  const [licences, setLicences] = useState<string | null>(null);
  const ouvrirLicences = (ouvert: boolean) => {
    if (!ouvert || licences !== null) return;
    fetch('licences-tiers.txt')
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))))
      .then(setLicences)
      .catch(() => setLicences(t('Liste introuvable : voir le fichier licences-tiers.txt fourni avec le code source.')));
  };
  return (
    <section className="carte-doc extra-conditions">
      <h2>{t('Conditions d’utilisation')}</h2>
      {CONDITIONS.map((c) => (
        <p key={c.titre}>
          <strong>{t(c.titre)}</strong> {t(c.texte, { date: VERSION_RGIE })}
        </p>
      ))}
      <details onToggle={(e) => ouvrirLicences((e.target as HTMLDetailsElement).open)}>
        <summary>{t('Licences des bibliothèques intégrées (texte complet)')}</summary>
        <pre className="extra-licences">{licences ?? t('Chargement…')}</pre>
      </details>
    </section>
  );
}
