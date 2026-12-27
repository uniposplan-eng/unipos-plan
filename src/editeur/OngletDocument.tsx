// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Onglet « Document » : les renseignements du dossier, imprimés dans le cartouche.
// RGIE Livre 1, 3.1.2.1.a : le schéma et le plan mentionnent le nom, la qualité et le
// numéro de TVA du responsable de l'exécution des travaux, et l'adresse de l'installation.

import { useId } from 'react';
import { FilePlus2, FolderOpen, LogOut, Plus, Save, SaveAll, Settings, Trash2 } from 'lucide-react';
import { nouvelleVersion } from '../modele/document';
import type { Adresse, InfosDocument, LigneJournal } from '../modele/types';
import { GESTIONNAIRES_RESEAU, PRISES_TERRE, SCHEMAS_TERRE, TENSIONS } from '../modele/valeurs';
import { BarreBoutons, GrosBouton, Groupe } from './BarreBoutons';
import { enregistrer, enTauri, nouveau, ouvrir, quitter } from './commandes-fichier';
import { afficherConfiguration, modifierDocument, useEditeur } from './etat';
import { ChoixEpoque, ChoixNature, VERIFICATION_VISIBLE } from './VerificationRgie';
import { t } from '../langues';

/** Modifie un champ des renseignements, désigné par son chemin (ex. ['client', 'nom']). */
function modifierInfo(chemin: string[], valeur: unknown): void {
  modifierDocument(
    (d) => {
      const infos = structuredClone(d.infos) as unknown as Record<string, unknown>;
      let o = infos;
      for (const cle of chemin.slice(0, -1)) o = o[cle] as Record<string, unknown>;
      o[chemin[chemin.length - 1]!] = valeur;
      return { ...d, infos: infos as unknown as InfosDocument };
    },
    `infos.${chemin.join('.')}`,
  );
}

function lire(infos: InfosDocument, chemin: string[]): unknown {
  return chemin.reduce<unknown>((o, cle) => (o as Record<string, unknown>)?.[cle], infos);
}

function Champ({
  infos,
  chemin,
  libelle,
  suggestions,
  type = 'text',
  large,
  aide,
}: {
  infos: InfosDocument;
  chemin: string[];
  libelle: string;
  suggestions?: readonly string[];
  type?: string;
  large?: boolean;
  aide?: string;
}) {
  const id = useId();
  return (
    // Le libellé ne contient que le texte du champ : la liste à choix reste en dehors.
    <div className={`champ-doc${large ? ' champ-large' : ''}`}>
      <label htmlFor={id}>{libelle}</label>
      <input
        id={id}
        type={type}
        value={String(lire(infos, chemin) ?? '')}
        list={suggestions ? `${id}-liste` : undefined}
        onChange={(e) => modifierInfo(chemin, e.target.value)}
      />
      {suggestions && (
        <datalist id={`${id}-liste`}>
          {suggestions.map((s) => (
            <option key={s} value={t(s)} />
          ))}
        </datalist>
      )}
      {suggestions && (
        // La liste du navigateur ne montre que les choix qui ressemblent au texte déjà écrit :
        // cette liste-ci montre toujours tous les choix.
        <select
          className="choix-doc"
          aria-label={t('Choisir : {libelle}', { libelle })}
          value=""
          onChange={(e) => e.target.value && modifierInfo(chemin, e.target.value)}
        >
          {/* Court : la liste est étroite sur un petit écran (« Aus der Liste au », essai du 9/11/2026). */}
          <option value="">{t('Choisir…')}</option>
          {suggestions.map((s) => (
            <option key={s} value={t(s)}>
              {t(s)}
            </option>
          ))}
        </select>
      )}
      {aide && <small className="aide-champ">{aide}</small>}
    </div>
  );
}

function ChampsAdresse({ infos, base }: { infos: InfosDocument; base: string[] }) {
  const a = (cle: keyof Adresse) => [...base, cle];
  return (
    <>
      <Champ infos={infos} chemin={a('rue')} libelle={t('Rue')} large />
      <Champ infos={infos} chemin={a('numero')} libelle={t('Numéro')} />
      <Champ infos={infos} chemin={a('boite')} libelle={t('Boîte')} />
      <Champ infos={infos} chemin={a('codePostal')} libelle={t('Code postal')} />
      <Champ infos={infos} chemin={a('commune')} libelle={t('Commune')} />
      <Champ infos={infos} chemin={a('pays')} libelle={t('Pays')} />
    </>
  );
}

function ChampsContact({ infos, base }: { infos: InfosDocument; base: string[] }) {
  return (
    <>
      <Champ infos={infos} chemin={[...base, 'telephone']} libelle={t('Téléphone')} type="tel" />
      <Champ infos={infos} chemin={[...base, 'gsm']} libelle={t('GSM')} type="tel" />
      <Champ infos={infos} chemin={[...base, 'email']} libelle={t('E-mail')} type="email" large />
    </>
  );
}

function eanValide(ean: string): boolean {
  const chiffres = ean.replace(/\s/g, '');
  return chiffres === '' || /^5414\d{14}$/.test(chiffres);
}

function changerJournal(changer: (j: LigneJournal[]) => LigneJournal[], cle: string): void {
  modifierDocument((d) => ({ ...d, infos: { ...d.infos, journal: changer(d.infos.journal.map((l) => ({ ...l }))) } }), `journal.${cle}`);
}

/** Journal des modifications (RGIE Livre 1, 6.4.6.4 b.7 b : toute modification est notée au dossier). */
function Journal({ infos }: { infos: InfosDocument }) {
  const champ = (i: number, cle: keyof LigneJournal, type = 'text') => (
    <input
      type={type}
      aria-label={t('{cle} (ligne {v2} du journal)', {
        cle: { version: t('Version'), date: t('Date'), description: t('Description') }[cle],
        v2: i + 1,
      })}
      value={infos.journal[i]![cle]}
      onChange={(e) =>
        changerJournal((j) => {
          j[i]![cle] = e.target.value;
          return j;
        }, `${i}.${cle}`)
      }
    />
  );
  return (
    <div className="champ-large journal">
      <h3>{t('Journal des modifications')}</h3>
      {infos.journal.length > 0 && (
        <table className="tableau-mesures">
          <thead>
            <tr>
              <th>{t('Version')}</th>
              <th>{t('Date')}</th>
              <th>{t('Ce qui a été modifié')}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {infos.journal.map((_, i) => (
              <tr key={i}>
                <td className="journal-version">{champ(i, 'version')}</td>
                <td className="journal-date">{champ(i, 'date', 'date')}</td>
                <td>{champ(i, 'description')}</td>
                <td>
                  <button
                    type="button"
                    className="icone"
                    title={t('Retirer cette ligne du journal')}
                    aria-label={t('Retirer la ligne {v1} du journal', { v1: i + 1 })}
                    onClick={() => changerJournal((j) => j.filter((_, k) => k !== i), `retirer.${Date.now()}`)}
                  >
                    <Trash2 size={16} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <button
        type="button"
        className="bouton"
        title={t('Numéro de version suivant, date du jour, et une ligne au journal pour décrire la modification')}
        onClick={() => modifierDocument((d) => ({ ...d, infos: nouvelleVersion(d.infos) }), `version.${Date.now()}`)}
      >
        <Plus size={16} /> {t('Nouvelle version')}
      </button>
    </div>
  );
}

function BarreDocument() {
  return (
    <BarreBoutons nom={t('Document')}>
      <Groupe>
        <GrosBouton icone={FilePlus2} texte={t('Nouveau')} titre={t('Nouveau dossier')} onClick={() => void nouveau()} />
        <GrosBouton
          icone={FolderOpen}
          texte={t('Ouvrir')}
          titre={t('Ouvrir un dossier, un fichier Trikker (.trik) ou Eendraadschema (.eds) — Ctrl + O')}
          onClick={() => void ouvrir()}
        />
      </Groupe>
      <Groupe>
        <GrosBouton icone={Save} texte={t('Enregistrer')} titre={t('Enregistrer — Ctrl + S')} onClick={() => void enregistrer(false)} />
        <GrosBouton
          icone={SaveAll}
          texte={t('Enr. sous')}
          nom={t('Enregistrer sous')}
          titre={t('Enregistrer sous un autre nom — Ctrl + Maj + S')}
          onClick={() => void enregistrer(true)}
        />
      </Groupe>
      <Groupe>
        <GrosBouton
          icone={Settings}
          texte={t('Configuration')}
          titre={t('Réglages du programme : installateur, organisme, valeurs par défaut, sauvegardes')}
          onClick={() => afficherConfiguration(true)}
        />
      </Groupe>
      {enTauri() && (
        <Groupe>
          <GrosBouton icone={LogOut} texte={t('Quitter')} titre={t('Fermer le programme')} onClick={() => void quitter()} />
        </Groupe>
      )}
    </BarreBoutons>
  );
}

export function OngletDocument() {
  const infos = useEditeur((e) => e.document.infos);
  return (
    <div className="onglet-avec-barre">
      <BarreDocument />
      <div className="onglet-document">
        <section className="carte-doc">
          <h2>{t('Installation électrique')}</h2>
          <div className="grille-doc">
            {VERIFICATION_VISIBLE && <ChoixNature className="champ-doc champ-large" />}
            {VERIFICATION_VISIBLE && <ChoixEpoque className="champ-doc champ-large" />}
            <label className="champ-doc champ-large case-doc">
              <input
                type="checkbox"
                checked={infos.installation.memeAdresse}
                onChange={(e) => modifierInfo(['installation', 'memeAdresse'], e.target.checked)}
              />
              <span>{t('Même adresse que le client')}</span>
            </label>
            {!infos.installation.memeAdresse && <ChampsAdresse infos={infos} base={['installation', 'adresse']} />}
            <Champ
              infos={infos}
              chemin={['installation', 'ean']}
              libelle={t('Code EAN')}
              large
              aide={
                eanValide(infos.installation.ean)
                  ? t('18 chiffres, commence par 5414.')
                  : t('Attention : un code EAN belge compte 18 chiffres et commence par 5414.')
              }
            />
            <Champ
              infos={infos}
              chemin={['installation', 'gestionnaireReseau']}
              libelle={t('Gestionnaire de réseau')}
              suggestions={GESTIONNAIRES_RESEAU}
            />
            <Champ infos={infos} chemin={['reseau', 'tension']} libelle={t('Tension et nature du courant')} suggestions={TENSIONS} large />
            <Champ infos={infos} chemin={['reseau', 'schemaTerre']} libelle={t('Schéma de mise à la terre')} suggestions={SCHEMAS_TERRE} />
            <Champ infos={infos} chemin={['reseau', 'priseTerre']} libelle={t('Type de prise de terre')} suggestions={PRISES_TERRE} large />
          </div>
        </section>

        <section className="carte-doc">
          <h2>{t('Client')}</h2>
          <div className="grille-doc">
            <Champ infos={infos} chemin={['client', 'nom']} libelle={t('Nom')} large />
            <Champ infos={infos} chemin={['client', 'numeroEntreprise']} libelle={t('Numéro d’entreprise')} />
            <ChampsAdresse infos={infos} base={['client', 'adresse']} />
            <ChampsContact infos={infos} base={['client']} />
          </div>
        </section>

        <section className="carte-doc">
          <h2>{t('Installateur (responsable de l’exécution des travaux)')}</h2>
          <div className="grille-doc">
            <label className="champ-doc champ-large case-doc">
              <input
                type="checkbox"
                checked={infos.installateur.client === true}
                onChange={(e) => modifierInfo(['installateur', 'client'], e.target.checked)}
              />
              <span>{t('Le client lui-même (nom, adresse et téléphone repris du client)')}</span>
            </label>
            {!infos.installateur.client && <Champ infos={infos} chemin={['installateur', 'nom']} libelle={t('Nom')} large />}
            <Champ
              infos={infos}
              chemin={['installateur', 'qualite']}
              libelle={t('Qualité')}
              suggestions={[t('Installateur électricien'), t('Propriétaire'), t('Entrepreneur')]}
            />
            <Champ infos={infos} chemin={['installateur', 'tva']} libelle={t('Numéro de TVA')} />
            {!infos.installateur.client && <ChampsAdresse infos={infos} base={['installateur', 'adresse']} />}
            {!infos.installateur.client && <ChampsContact infos={infos} base={['installateur']} />}
          </div>
          <p className="note-rgie">
            {t('RGIE Livre 1, 3.1.2.1.a : nom, qualité et numéro de TVA (si d’application) figurent sur le schéma et le plan.')}
          </p>
        </section>

        <section className="carte-doc">
          <h2>{t('Organisme agréé')}</h2>
          <div className="grille-doc">
            <Champ infos={infos} chemin={['organisme', 'nom']} libelle={t('Nom')} large />
            <ChampsAdresse infos={infos} base={['organisme', 'adresse']} />
            <ChampsContact infos={infos} base={['organisme']} />
          </div>
        </section>

        <section className="carte-doc">
          <h2>{t('Version du dossier')}</h2>
          <div className="grille-doc">
            <Champ infos={infos} chemin={['version', 'numero']} libelle={t('Numéro de version')} />
            <Champ infos={infos} chemin={['version', 'date']} libelle={t('Date de la version')} type="date" />
            <label className="champ-doc champ-large">
              <span>{t('Remarques')}</span>
              <textarea rows={3} value={infos.remarques} onChange={(e) => modifierInfo(['remarques'], e.target.value)} />
            </label>
          </div>
          <Journal infos={infos} />
          <p className="note-rgie">
            {t(
              'RGIE Livre 1, 3.1.2 : les schémas et plans indiquent le numéro, la version et la date de la version. 6.4.6.4 b.7 : toute modification de l’installation est notée dans le dossier (journal imprimé avec le dossier complet).',
            )}
          </p>
        </section>
      </div>
    </div>
  );
}
