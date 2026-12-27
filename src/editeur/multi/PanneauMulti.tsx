// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Onglet Multifilaire : à droite, les réglages de ce qui est choisi ; rien de choisi : ceux de la feuille.

import { ArrowLeft, ArrowRight, CopyPlus, Trash2 } from 'lucide-react';
import type { ReactNode } from 'react';
import { t, tn } from '../../langues';
import type { ConducteurLibre, ElementLibre, FeuilleLibre, FilLibre, FormatLibre, MultiLibre, NoteLibre } from '../../modele/types';
import { suiteDe } from '../../multi/accroche';
import { proprietesDe, SYMBOLES, symboleLibre, type ChampLibre } from '../../multi/catalogue';
import { BIBLIOTHEQUE, nomEntree, proprietesDEntree } from '../../multi/bibliotheque';
import { estRecepteur, peutRecevoir, poseSansLignes } from '../../multi/placer';
import { nouvelId } from '../../modele/document';
import { FORMATS, formatDe, tientEn } from '../../multi/format';
import { contactsDe, lierContact, numerosDeFils, placeDe, repereDe, tousElements } from '../../multi/reperes';
import { conducteurDuFil, reseauDe } from '../../multi/reseau';
import { demander } from '../commandes-fichier';
import { nomSymbole } from './BibliothequeMulti';
import {
  alimenterAvec,
  changerElement,
  reglerEnMain,
  reglerElement,
  changerFormat,
  changerMulti,
  choisir,
  deplacerFeuille,
  dupliquerFeuille,
  ecrireFeuille,
  effacerFeuille,
  prendre,
  ramener,
  reglerMulti,
  tronconsVus,
  useMulti,
  lireMulti,
} from './etat-multi';

const CONDUCTEURS: ConducteurLibre[] = ['L1', 'L2', 'L3', 'N', 'PE', '+', '-'];

function Champ({ nom, children }: { nom: string; children: ReactNode }) {
  return (
    <label className="multi-champ">
      <span>{nom}</span>
      {children}
    </label>
  );
}

function Case({ nom, coche, changer }: { nom: string; coche: boolean; changer: (v: boolean) => void }) {
  return (
    <label className="case">
      <input type="checkbox" checked={coche} onChange={(e) => changer(e.target.checked)} />
      {nom}
    </label>
  );
}

/** Va voir un appareil sur sa feuille. */
function aller(m: MultiLibre, id: string): void {
  const f = m.feuilles.find((x) => x.elements.some((e) => e.id === id));
  if (f) reglerMulti({ feuille: f.id, choix: new Set([id]), outil: { genre: 'choisir' }, recadrer: lireMulti().recadrer + 1 });
}

function ChampDuSymbole({ e, c, regler }: { e: ElementLibre; c: ChampLibre; regler?: (p: ElementLibre['p']) => void }) {
  const v = proprietesDe(e)[c.cle];
  const ecrire = (valeur: string | number | boolean) =>
    regler ? regler({ [c.cle]: valeur }) : reglerElement(e.id, { [c.cle]: valeur }, `${e.id}.${c.cle}`);
  if (c.genre === 'oui-non') return <Case nom={t(c.nom)} coche={v === true} changer={ecrire} />;
  if (c.genre === 'choix')
    return (
      <Champ nom={t(c.nom)}>
        <select value={String(v ?? '')} onChange={(x) => ecrire(c.choix!.find((k) => String(k.valeur) === x.target.value)!.valeur)}>
          {c.choix!.map((k) => (
            <option key={k.valeur} value={k.valeur}>
              {t(k.nom)}
            </option>
          ))}
        </select>
      </Champ>
    );
  if (c.cle === 'texte')
    return (
      <Champ nom={t(c.nom)}>
        <textarea
          rows={3}
          value={String(v ?? '')}
          placeholder={t('Une ligne par caractéristique')}
          onChange={(x) => ecrire(x.target.value)}
        />
      </Champ>
    );
  const liste = `multi-${c.cle}`;
  return (
    <Champ nom={t(c.nom)}>
      <input value={String(v ?? '')} list={c.suggestions ? liste : undefined} onChange={(x) => ecrire(x.target.value)} />
      {c.suggestions && (
        <datalist id={liste}>
          {c.suggestions.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
      )}
    </Champ>
  );
}

/** Ce qu'on a en main, pas encore posé : ce qu'on écrit ici va sur chacun de ceux qu'on pose ensuite. */
function PanneauEnMain({ e }: { e: ElementLibre }) {
  const s = symboleLibre(e.type);
  if (!s) return null;
  return (
    <>
      <h2>{t(s.nom)}</h2>
      <p className="aide">{t('Ce que vous remplissez ici sera sur chaque appareil que vous posez.')}</p>
      {s.champs.map((c) => (
        <ChampDuSymbole key={c.cle} e={e} c={c} regler={reglerEnMain} />
      ))}
    </>
  );
}

/** Les récepteurs que cet appareil peut alimenter, à poser juste en dessous. */
function CeQuIlAlimente({ f, e }: { f: FeuilleLibre; e: ElementLibre }) {
  const choix = BIBLIOTHEQUE.flatMap((k) => {
    const p = proprietesDEntree(k, t);
    const neuf: ElementLibre = { id: 'essai', type: k.type, x: 0, y: 0, ...(p ? { p } : {}) };
    return estRecepteur(neuf) && (peutRecevoir(f, e, neuf) || poseSansLignes(e, neuf)) ? [{ k, neuf }] : [];
  });
  if (!choix.length) return null;
  const groupes = [...new Set(choix.map((c) => c.k.groupe))];
  return (
    <Champ nom={t('Ce qu’il alimente')}>
      <select
        value=""
        data-multi="alimente"
        onChange={(x) => {
          const c = choix.find((y) => y.k.cle === x.target.value);
          if (c) alimenterAvec(e.id, { ...c.neuf, id: nouvelId() });
        }}
      >
        <option value="">{t('Poser dessous…')}</option>
        {groupes.map((g) => (
          <optgroup key={g} label={t(g)}>
            {choix
              .filter((c) => c.k.groupe === g)
              .map((c) => (
                <option key={c.k.cle} value={c.k.cle}>
                  {nomEntree(c.k, t)}
                </option>
              ))}
          </optgroup>
        ))}
      </select>
    </Champ>
  );
}

function PanneauElement({ m, f, e }: { m: MultiLibre; f: FeuilleLibre; e: ElementLibre }) {
  const s = symboleLibre(e.type);
  if (!s) return null;
  const maitres = tousElements(m).filter((x) => symboleLibre(x.type)?.role === 'maitre');
  const contacts = s.role === 'maitre' ? contactsDe(m, e.id) : [];
  const suite = e.type === 'tableau' ? suiteDe(m, e.id) : undefined;
  const double =
    !!e.repere &&
    !e.maitre &&
    // Un bouton à plusieurs contacts s'écrit plusieurs fois sous le même repère.
    s.groupe !== 'Boutons et capteurs' &&
    tousElements(m).some((x) => x.id !== e.id && !x.maitre && x.repere?.toUpperCase() === e.repere!.toUpperCase());
  return (
    <>
      <h2>{t(s.nom)}</h2>
      <p className="aide">{t('Feuille et colonne : {place}', { place: placeDe(m, f, e) })}</p>
      {s.role === 'contact' && (
        <Champ nom={t('Commandé par')}>
          <select value={e.maitre ?? ''} onChange={(x) => changerMulti((k) => lierContact(k, e.id, x.target.value || undefined))}>
            <option value="">{t('Pas encore choisi')}</option>
            {maitres.map((x) => (
              <option key={x.id} value={x.id}>
                {x.repere || t(symboleLibre(x.type)!.nom)}
              </option>
            ))}
          </select>
        </Champ>
      )}
      {s.role === 'contact' && !e.maitre && !maitres.length && (
        <p className="aide">
          {t('Posez d’abord la bobine (ou le relais thermique) qui commande ce contact, sur n’importe quelle feuille.')}
        </p>
      )}
      {suite && (
        <button type="button" className="bouton" onClick={() => aller(m, suite.element.id)}>
          {t('Voir ses départs ({place})', { place: placeDe(m, suite.feuille, suite.element) })}
        </button>
      )}
      {suite && (
        <button
          type="button"
          className="bouton"
          onClick={() => ramener(e.id)}
          title={t('Le différentiel, les barres et les disjoncteurs viennent sous le tableau, reliés par des lignes')}
        >
          {t('Ramener ses départs sur cette feuille')}
        </button>
      )}
      {e.maitre && (
        <button type="button" className="bouton" onClick={() => aller(m, e.maitre!)}>
          {t('Aller à {repere}', { repere: repereDe(m, e) || nomSymbole(tousElements(m).find((x) => x.id === e.maitre)?.type ?? '') })}
        </button>
      )}
      {s.lettre && !e.maitre && e.type !== 'borne' && (
        <Champ nom={t('Repère')}>
          <input
            value={e.repere ?? ''}
            data-multi="repere"
            onChange={(x) =>
              changerElement(
                e.id,
                ({ repere: _r, ...reste }) => ({ ...reste, ...(x.target.value ? { repere: x.target.value } : {}) }),
                `${e.id}.repere`,
              )
            }
          />
        </Champ>
      )}
      {double && <p className="multi-alerte">{t('Un autre appareil porte déjà ce repère.')}</p>}
      {s.champs.map((c) => (
        <ChampDuSymbole key={c.cle} e={e} c={c} />
      ))}
      <CeQuIlAlimente f={f} e={e} />
      {s.role === 'maitre' && (
        <>
          <h3>{t('Ses contacts')}</h3>
          {contacts.length ? (
            <ul className="multi-contacts">
              {contacts.map((c) => (
                <li key={c.element.id}>
                  <button type="button" onClick={() => aller(m, c.element.id)}>
                    <span>{nomSymbole(c.element.type)}</span>
                    <small>{[c.bornes, c.place].filter(Boolean).join(' · ')}</small>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="aide">{t('Aucun pour l’instant.')}</p>
          )}
          <Champ nom={t('Poser un contact de {repere}', { repere: e.repere || t(s.nom) })}>
            <select value="" onChange={(x) => x.target.value && prendre(x.target.value, { maitre: e.id })}>
              <option value="">{t('Choisir…')}</option>
              {SYMBOLES.filter((x) => x.role === 'contact').map((x) => (
                <option key={x.type} value={x.type}>
                  {t(x.nom)}
                </option>
              ))}
            </select>
          </Champ>
        </>
      )}
    </>
  );
}

function PanneauFil({ m, f, w }: { m: MultiLibre; f: FeuilleLibre; w: FilLibre }) {
  const partie = tronconsVus(f, useMulti().troncons).get(w.id);
  const r = reseauDe(m.feuilles);
  const suivi = conducteurDuFil(r, { ...w, conducteur: undefined });
  const changer = (fils: FilLibre[], cle?: string) => ecrireFeuille({ ...f, fils }, { cle });
  return (
    <>
      <h2>{t('Fil')}</h2>
      <Champ nom={t('Conducteur')}>
        <select
          value={w.conducteur ?? ''}
          onChange={(x) => {
            const { conducteur: _c, ...reste } = w;
            const v = x.target.value as ConducteurLibre | '';
            changer(f.fils.map((y) => (y.id === w.id ? { ...reste, ...(v ? { conducteur: v } : {}) } : y)));
          }}
        >
          <option value="">{suivi ? t('Suit ce qui y est relié ({conducteur})', { conducteur: suivi }) : t('Pas précisé')}</option>
          {CONDUCTEURS.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </Champ>
      <Champ nom={t('Numéro du fil')}>
        <input
          value={w.numero ?? ''}
          placeholder={numerosDeFils(m).get(w.id) ?? ''}
          onChange={(x) => {
            const { numero: _n, ...reste } = w;
            changer(
              f.fils.map((y) => (y.id === w.id ? { ...reste, ...(x.target.value ? { numero: x.target.value } : {}) } : y)),
              `${w.id}.numero`,
            );
          }}
        />
      </Champ>
      {!m.numerosFils && (
        <p className="aide">{t('Les numéros s’écrivent sur la feuille avec la case « Numéro des fils » (rien de choisi).')}</p>
      )}
      <p className="aide">{t('Glissez un trait pour le déplacer, un bout rond pour l’allonger ou le brancher ailleurs.')}</p>
      {partie && (
        <>
          <p className="aide">{t('« Effacer » enlève seulement la partie en couleur.')}</p>
          <button type="button" className="bouton" onClick={() => choisir([w.id])}>
            {t('Prendre toute la ligne')}
          </button>
        </>
      )}
    </>
  );
}

function PanneauNote({ f, n }: { f: FeuilleLibre; n: NoteLibre }) {
  const changer = (neuve: NoteLibre) =>
    ecrireFeuille({ ...f, notes: f.notes.map((x) => (x.id === n.id ? neuve : x)) }, { cle: `${n.id}.texte` });
  if (n.genre !== 'texte')
    return (
      <>
        <h2>{t(n.genre === 'trait' ? 'Trait' : 'Cadre')}</h2>
        <p className="aide">{t('Glissez-le pour le déplacer, ou son rond pour changer sa taille.')}</p>
      </>
    );
  return (
    <>
      <h2>{t('Texte')}</h2>
      <Champ nom={t('Texte')}>
        <textarea
          rows={3}
          autoFocus
          value={n.texte ?? ''}
          onFocus={(e) => e.target.select()}
          onChange={(x) => changer({ ...n, texte: x.target.value })}
        />
      </Champ>
      <Case
        nom={t('En gras')}
        coche={n.gras === true}
        changer={(v) => {
          const { gras: _g, ...reste } = n;
          changer({ ...reste, ...(v ? { gras: true as const } : {}) });
        }}
      />
    </>
  );
}

function PanneauFeuille({ m, f }: { m: MultiLibre; f: FeuilleLibre }) {
  const i = m.feuilles.indexOf(f);
  const vide = !f.elements.length && !f.fils.length && !f.notes.length;
  const regler = (cle: 'sansCouleurs' | 'numerosFils', v: boolean) =>
    changerMulti((x) => {
      const { [cle]: _a, ...reste } = x;
      return { ...reste, ...(v ? { [cle]: true as const } : {}) };
    });
  const la = new Set(tousElements(m).map((e) => e.id));
  const seuls = f.elements.filter((e) => symboleLibre(e.type)?.role === 'contact' && !(e.maitre && la.has(e.maitre)));
  return (
    <>
      <h2>{t('Feuille {n}', { n: i + 1 })}</h2>
      <Champ nom={t('Titre')}>
        <input
          value={f.titre}
          onChange={(x) =>
            changerMulti(
              (k) => ({ ...k, feuilles: k.feuilles.map((y) => (y.id === f.id ? { ...y, titre: x.target.value } : y)) }),
              `${f.id}.titre`,
            )
          }
        />
      </Champ>
      <Champ nom={t('Taille de la feuille')}>
        <select value={formatDe(f)} onChange={(x) => changerFormat(x.target.value as FormatLibre)}>
          {FORMATS.map((k) => (
            <option key={k} value={k} disabled={!tientEn(f, k)}>
              {k === 'A4' ? t('A4 (normale)') : k}
            </option>
          ))}
        </select>
      </Champ>
      <div className="proprietes-actions">
        <button type="button" disabled={!i} onClick={() => deplacerFeuille(-1)} title={t('Mettre cette feuille avant la précédente')}>
          <ArrowLeft size={16} /> {t('Avancer')}
        </button>
        <button
          type="button"
          disabled={i === m.feuilles.length - 1}
          onClick={() => deplacerFeuille(1)}
          title={t('Mettre cette feuille après la suivante')}
        >
          {t('Reculer')} <ArrowRight size={16} />
        </button>
        <button type="button" onClick={dupliquerFeuille} title={t('Copie de la feuille, avec les repères suivants (KM2, Q2…)')}>
          <CopyPlus size={16} /> {t('Dupliquer')}
        </button>
        <button
          type="button"
          onClick={async () => {
            if (vide || (await demander(t('Effacer la feuille « {titre} » et tout ce qu’elle contient ?', { titre: f.titre }))))
              effacerFeuille();
          }}
        >
          <Trash2 size={16} /> {t('Effacer')}
        </button>
      </div>
      <h3>{t('Toutes les feuilles')}</h3>
      <Case nom={t('Fils en couleur')} coche={!m.sansCouleurs} changer={(v) => regler('sansCouleurs', !v)} />
      <Case nom={t('Numéro des fils')} coche={m.numerosFils === true} changer={(v) => regler('numerosFils', v)} />
      {seuls.length > 0 && (
        <button type="button" className="multi-alerte" onClick={() => choisir(seuls.map((e) => e.id))}>
          {tn(
            seuls.length,
            '{n} contact n’est commandé par aucune bobine : le montrer',
            '{n} contacts ne sont commandés par aucune bobine : les montrer',
          )}
        </button>
      )}
    </>
  );
}

export function PanneauMulti({ m, f, choix }: { m: MultiLibre; f: FeuilleLibre; choix: ReadonlySet<string> }) {
  const { outil } = useMulti();
  const elements = f.elements.filter((e) => choix.has(e.id));
  const fils = f.fils.filter((w) => choix.has(w.id));
  const notes = f.notes.filter((n) => choix.has(n.id));
  const combien = elements.length + fils.length + notes.length;
  return (
    <aside className="proprietes panneau-multi">
      {outil.genre === 'poser' && !combien ? (
        <PanneauEnMain e={outil.element} />
      ) : combien === 0 ? (
        <PanneauFeuille m={m} f={f} />
      ) : combien > 1 ? (
        <>
          <h2>{tn(combien, '{n} élément choisi', '{n} éléments choisis')}</h2>
          <p className="aide">{t('Glissez-les ensemble, ou utilisez les boutons du haut : tourner, dupliquer, copier, effacer.')}</p>
        </>
      ) : elements[0] ? (
        <PanneauElement key={elements[0].id} m={m} f={f} e={elements[0]} />
      ) : fils[0] ? (
        <PanneauFil key={fils[0].id} m={m} f={f} w={fils[0]} />
      ) : (
        <PanneauNote key={notes[0]!.id} f={f} n={notes[0]!} />
      )}
    </aside>
  );
}
