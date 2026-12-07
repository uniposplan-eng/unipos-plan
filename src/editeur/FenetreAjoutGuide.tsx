// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Fenêtre de l'ajout guidé : une question à la fois, de gros boutons (tablette), « Je ne sais pas »
// pour passer, « Retour » pour changer une réponse. Les réponses déjà données s'affichent en haut ;
// un clic sur l'une d'elles y revient. À la fin, toute la ligne est posée d'un coup (un seul Annuler).

import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { t, tn } from '../langues';
import type { Action } from '../schema/disposition';
import { inserer } from './actions';
import { ENTREES, POSES_CABLE, nomEntree } from './bibliotheque';
import {
  LAMPES_GUIDE,
  PASSE,
  appareilsParDossier,
  choixDe,
  construireLigne,
  etapes,
  type Equipement,
  type Etape,
  type Reponses,
} from './ajout-guide';

const MEMOIRE = 'unipos-plan.ajout-guide';
type Derniers = Partial<Record<Etape, string | number | boolean>>;
const lireDerniers = (): Derniers => {
  try {
    return JSON.parse(localStorage.getItem(MEMOIRE) ?? '{}') as Derniers;
  } catch {
    return {};
  }
};
const garderDernier = (etape: Etape, v: string | number | boolean) => {
  try {
    localStorage.setItem(MEMOIRE, JSON.stringify({ ...lireDerniers(), [etape]: v }));
  } catch {
    // Mémoire du navigateur indisponible : seulement pas de choix mis en avant la prochaine fois.
  }
};

const virgule = (x: number) => String(x).replace('.', ',');

function question(etape: Etape): string {
  switch (etape) {
    case 'poles':
      return t('Combien de pôles ?');
    case 'calibre':
      return t('Combien d’ampères ?');
    case 'courbe':
      return t('Quelle courbe ?');
    case 'pouvoirCoupure':
      return t('Quel pouvoir de coupure ?');
    case 'cable':
      return t('Qu’est-ce qu’il alimente ?');
    case 'pose':
      return t('Comment le câble est-il posé ?');
    case 'typeCable':
      return t('Quel câble ?');
    case 'nbConducteurs':
      return t('Combien de conducteurs ?');
    case 'section':
      return t('Quelle section ?');
    case 'equipements':
      return t('Qu’y a-t-il au bout du câble ?');
  }
}

/** Texte d'une valeur sur son bouton et dans le résumé. */
function texteValeur(etape: Etape, v: string | number | boolean): string {
  switch (etape) {
    case 'poles':
      return v === 4 ? t('4 pôles (tétra)') : tn(Number(v), '{n} pôle', '{n} pôles');
    case 'calibre':
      return `${v} A`;
    case 'pouvoirCoupure':
      return `${virgule(Number(v))} kA`;
    case 'cable':
      return v ? t('Un câble') : t('Rien pour l’instant');
    case 'pose':
      return t(POSES_CABLE.find((p) => p.id === v)?.nom ?? String(v));
    case 'nbConducteurs':
      return t('{n} conducteurs ({n}G)', { n: v });
    case 'section':
      return `${virgule(Number(v))} mm²`;
    default:
      return String(v);
  }
}

function texteEquipement(q: Equipement): string {
  if (q.genre === 'prise') return q.nombre === 3 ? t('Prise triple') : q.nombre === 2 ? t('Prise double') : t('Prise');
  if (q.genre === 'lampe') return t('Lampe et interrupteur');
  const e = ENTREES.find((x) => x.id === q.id);
  return e ? nomEntree(e) : q.id;
}

export function FenetreAjoutGuide({ action, fermer }: { action: Action; fermer: () => void }) {
  const [r, setR] = useState<Reponses>({ equipements: [] });
  const [n, setN] = useState(0);
  const [appareils, setAppareils] = useState(false);
  const derniers = useState(lireDerniers)[0];
  const liste = etapes(r);
  const etape = liste[Math.min(n, liste.length - 1)]!;

  useEffect(() => {
    const touche = (e: KeyboardEvent) => e.key === 'Escape' && fermer();
    window.addEventListener('keydown', touche);
    return () => window.removeEventListener('keydown', touche);
  }, [fermer]);

  const poser = (fin: Reponses) => {
    inserer(action, { id: 'ajout-guide', nom: t('Ajout guidé'), modele: construireLigne(fin) });
    fermer();
  };

  const repondre = (v: string | number | boolean) => {
    const suite: Reponses = { ...r, [etape]: v };
    // Autre mode de pose : un câble qui ne s'y pose pas est à redemander.
    if (etape === 'pose' && suite.typeCable && !choixDe('typeCable', suite).includes(suite.typeCable)) delete suite.typeCable;
    if (v !== PASSE) garderDernier(etape, v);
    if (etape === 'cable' && v === false) return poser(suite);
    setR(suite);
    setN(n + 1);
  };

  const ajouter = (q: Equipement) => {
    setR({ ...r, equipements: [...r.equipements, q] });
    setAppareils(false);
  };

  // Réponses déjà données, dans l'ordre ; « ? » pour une question passée.
  const resume = liste
    .slice(0, n)
    .filter((x) => x !== 'equipements')
    .map((x, i) => ({ i, x, v: r[x] as string | number | boolean | undefined }));
  const choix: (string | number | boolean)[] = etape === 'cable' ? [true, false] : choixDe(etape, r);
  const avecPasse = etape !== 'cable' && etape !== 'equipements';

  // Équipements regroupés pour la liste : « 3 × Prise double ».
  const comptes = new Map<string, number>();
  for (const q of r.equipements) comptes.set(texteEquipement(q), (comptes.get(texteEquipement(q)) ?? 0) + 1);

  return (
    <div className="fenetre-fond" onMouseDown={(e) => e.target === e.currentTarget && fermer()}>
      <div className="fenetre fenetre-questions fenetre-guide" role="dialog" aria-modal="true" aria-label={t('Ajout guidé')}>
        <header>
          <h2>{t('Ajout guidé')}</h2>
          <button type="button" className="icone" aria-label={t('Fermer')} title={t('Fermer — Échap')} onClick={fermer}>
            <X size={18} />
          </button>
        </header>
        {resume.length > 0 && (
          <p className="guide-resume" aria-label={t('Réponses déjà données')}>
            {resume.map(({ i, x, v }) => (
              <button
                key={x}
                type="button"
                className="guide-reponse"
                title={t('Changer : {question}', { question: question(x) })}
                onClick={() => {
                  setAppareils(false);
                  setN(i);
                }}
              >
                {v === PASSE || v === undefined ? '?' : texteValeur(x, v)}
              </button>
            ))}
          </p>
        )}
        <fieldset>
          <legend>{question(etape)}</legend>
          {etape !== 'equipements' ? (
            <div className="guide-choix">
              {choix.map((v) => (
                <button
                  key={String(v)}
                  type="button"
                  className={`bouton${derniers[etape] === v ? ' guide-dernier' : ''}${r[etape] === v ? ' bouton-principal' : ''}`}
                  title={derniers[etape] === v ? t('Votre dernier choix') : undefined}
                  onClick={() => repondre(v)}
                >
                  {texteValeur(etape, v)}
                </button>
              ))}
            </div>
          ) : appareils ? (
            appareilsParDossier().map((g) => (
              <div key={g.dossier} className="guide-dossier">
                <strong>{t(g.dossier)}</strong>
                <div className="guide-choix guide-choix-larges">
                  {g.entrees.map((e) => (
                    <button key={e.id} type="button" className="bouton" onClick={() => ajouter({ genre: 'entree', id: e.id })}>
                      {nomEntree(e)}
                    </button>
                  ))}
                </div>
              </div>
            ))
          ) : (
            <>
              <div className="guide-choix guide-choix-larges">
                {[1, 2, 3].map((nombre) => (
                  <button key={nombre} type="button" className="bouton" onClick={() => ajouter({ genre: 'prise', nombre })}>
                    {texteEquipement({ genre: 'prise', nombre })}
                  </button>
                ))}
                <button type="button" className="bouton" onClick={() => ajouter({ genre: 'lampe' })}>
                  {t('Lampe et interrupteur')}
                </button>
                {LAMPES_GUIDE.map((id) => (
                  <button key={id} type="button" className="bouton" onClick={() => ajouter({ genre: 'entree', id })}>
                    {texteEquipement({ genre: 'entree', id })}
                  </button>
                ))}
                <button type="button" className="bouton" onClick={() => setAppareils(true)}>
                  {t('Un appareil…')}
                </button>
              </div>
              <p className="guide-equipements" aria-live="polite">
                {r.equipements.length
                  ? [...comptes].map(([nom, x]) => (x > 1 ? `${x} × ${nom}` : nom)).join(', ')
                  : t('Rien pour l’instant. Si vous ne savez pas encore, posez la ligne sans équipement.')}
              </p>
            </>
          )}
        </fieldset>
        <footer>
          {n > 0 && (
            <button
              type="button"
              className="bouton"
              onClick={() => (appareils ? setAppareils(false) : setN(Math.min(n, liste.length - 1) - 1))}
            >
              {t('Retour')}
            </button>
          )}
          {avecPasse && (
            <button
              type="button"
              className="bouton"
              onClick={() => repondre(PASSE)}
              title={t('Laisser cette valeur vide et passer à la suivante')}
            >
              {t('Je ne sais pas')}
            </button>
          )}
          {etape === 'equipements' && !appareils && r.equipements.length > 0 && (
            <button type="button" className="bouton" onClick={() => setR({ ...r, equipements: r.equipements.slice(0, -1) })}>
              {t('Retirer le dernier')}
            </button>
          )}
          {etape === 'equipements' && !appareils && (
            <button type="button" className="bouton bouton-principal" onClick={() => poser(r)}>
              {r.equipements.length ? t('Poser la ligne') : t('Poser sans équipement')}
            </button>
          )}
        </footer>
      </div>
    </div>
  );
}
