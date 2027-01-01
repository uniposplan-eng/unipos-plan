// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Rappel à l'ouverture de l'onglet Matériel (demande de l'auteur du 14/12/2026) : « pour plus de
// précision, veuillez indiquer les équipos, la terre, le compteur, le coffret, afin que le métré de
// câble se fasse correctement ». Seulement s'il manque quelque chose sur le plan, une fois par dossier
// ouvert, avec « Ne plus me le rappeler ».
//
// Point 8 du 15/12/2026 : la fenêtre dit aussi, chaque fois, tout ce que le matériel compte d'office
// (estimation, boîtes, plaques, encastré, tube, sections, fournitures) et où le changer.

import { useEffect, useState } from 'react';
import { changerOnglet, lireEtat, useEditeur } from './etat';
import { manquantsSurLePlan, type ManquantPlan } from '../materiel/longueurs';
import { choixSurs, nomFourniture, tailleFourniture, type SensPlaque, type TypeBoite } from '../materiel/metre';
import { t } from '../langues';

const CLE_JAMAIS = 'unipos-plan.rappel-materiel-jamais';

// liste-a-traduire (affichée avec t())
const TEXTES: Record<ManquantPlan, string> = {
  compteur: 'le compteur ;',
  coffret: 'le coffret ;',
  divisionnaire: 'chaque tableau divisionnaire : son câble part du coffret, ses circuits partent de lui ;',
  terre: 'la prise de terre, et chaque piquet de terre en plus ;',
  equipotentielles: 'les liaisons équipotentielles : eau, gaz, chauffage, structure…',
  centrales: 'la centrale d’alarme, incendie ou RJ45 : sans elle, les câbles de ses points sont mesurés depuis le coffret.',
};

// liste-a-traduire (affichée avec t())
const BOITES: Record<TypeBoite, string> = {
  normale: 'normale, 40 mm',
  moyenne: 'moyenne, 50 mm',
  profonde: 'profonde, 60 à 65 mm',
  petite: 'petite, 30 mm',
  creuse: 'pour cloison creuse (type Gyproc)',
};
// liste-a-traduire (affichée avec t())
const SENS: Record<SensPlaque, string> = { horizontale: 'horizontale', verticale: 'verticale' };

/** Ce que le métré met d'office pour ce dossier (réglages de Personnalisation compris). */
function conditions(choix: Parameters<typeof choixSurs>[0]): string[] {
  const c = choixSurs(choix);
  const fournitures = c.fournitures
    .map((f) => [nomFourniture(f), tailleFourniture(f)].filter(Boolean).join(' '))
    .filter(Boolean)
    .join(', ');
  return [
    t('Boîtes d’encastrement : {p} pour les prises, {c} pour les interrupteurs et boutons.', {
      p: t(BOITES[c.boitePrises]),
      c: t(BOITES[c.boiteCommandes]),
    }),
    t(
      'Plaques doubles, triples ou quadruples : {p} pour les prises, {c} pour les interrupteurs, {m} quand prise et interrupteur sont ensemble.',
      {
        p: t(SENS[c.plaquePrises]),
        c: t(SENS[c.plaqueCommandes]),
        m: t(SENS[c.plaqueMixte]),
      },
    ),
    t('Toutes les pièces en encastré ; tubes, manchons et attaches comptés seulement dans les pièces mises en apparent.'),
    c.cablesSousTube
      ? t('Câbles encastrés achetés déjà sous tube : pas de tube vide compté.')
      : t('Câbles encastrés tirés après dans un tube vide : le tube est compté.'),
    t('Section d’un fil de pontage ou d’une colonne absente du schéma : à déterminer par l’installateur.'),
    fournitures ? t('Fournitures : {liste}.', { liste: fournitures }) : t('Aucune fourniture (vis, chevilles, bornes) comptée.'),
  ];
}

/** Dossiers déjà rappelés depuis le démarrage (par nom de fichier : le rappel ne revient pas à chaque visite). */
const dejaRappeles = new Set<string>();

function jamais(): boolean {
  try {
    return localStorage.getItem(CLE_JAMAIS) === 'oui';
  } catch {
    return false;
  }
}

export function RappelMateriel() {
  const document = useEditeur((e) => e.document);
  const cle = useEditeur((e) => e.fichier?.nom ?? '');
  // Ce qui manque au moment d'entrer dans l'onglet : la fenêtre ne change pas pendant qu'elle est ouverte.
  const [manquants] = useState(() => (jamais() || dejaRappeles.has(cle) ? [] : manquantsSurLePlan(document)));
  const [ouvert, setOuvert] = useState(() => !jamais() && !dejaRappeles.has(cle));
  const [lignes] = useState(() => conditions(document.metre?.choix));
  const [plusJamais, setPlusJamais] = useState(false);
  const fermer = (aller?: 'plan' | 'personnalisation') => {
    dejaRappeles.add(lireEtat().fichier?.nom ?? '');
    if (plusJamais)
      try {
        localStorage.setItem(CLE_JAMAIS, 'oui');
      } catch {
        // Stockage refusé : le rappel reviendra au prochain démarrage.
      }
    setOuvert(false);
    if (aller) changerOnglet(aller);
  };
  // Échap : comme « Compris ».
  useEffect(() => {
    if (!ouvert) return;
    const touche = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      fermer();
    };
    window.addEventListener('keydown', touche, true);
    return () => window.removeEventListener('keydown', touche, true);
    // `fermer` change à chaque dessin ; seul « Ne plus me le rappeler » change ce qu'il fait.
  }, [ouvert, plusJamais]);
  if (!ouvert) return null;
  return (
    <div className="fenetre-fond">
      <div
        className="fenetre fenetre-questions fenetre-rappel-materiel"
        role="dialog"
        aria-modal="true"
        aria-label={t('Ce que le matériel compte d’office')}
      >
        <header>
          <h2>{t('Ce que le matériel compte d’office')}</h2>
        </header>
        <p className="metre-estimation">{t('Attention : ceci est une estimation.')}</p>
        <ul>
          {lignes.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
        <p className="aide">
          {t(
            'Pour changer : clic droit sur une prise, un interrupteur ou le nom d’une pièce du plan, ou, pour tout le dossier, onglet Personnalisation (Ctrl + 8).',
          )}
        </p>
        {manquants.length > 0 && (
          <>
            <h3>{t('Pour un métré plus précis')}</h3>
            <p>{t('Les longueurs de câble sont mesurées sur le plan. Pour qu’elles soient justes, posez-y aussi :')}</p>
            <ul>
              {manquants.map((m) => (
                <li key={m}>{t(TEXTES[m])}</li>
              ))}
            </ul>
            <p className="aide">
              {t('Dans l’onglet Plan de position, colonne de gauche : bouton « Tableau, compteur et terre » (l’éclair).')}
            </p>
          </>
        )}
        <label className="rappel-jamais">
          <input type="checkbox" checked={plusJamais} onChange={(e) => setPlusJamais(e.target.checked)} />
          {t('Ne plus me le rappeler')}
        </label>
        <footer>
          <button type="button" className="bouton" onClick={() => fermer('personnalisation')}>
            {t('Personnalisation')}
          </button>
          {manquants.length > 0 && (
            <button type="button" className="bouton" onClick={() => fermer('plan')}>
              {t('Aller au plan')}
            </button>
          )}
          <button type="button" className="bouton bouton-principal" onClick={() => fermer()}>
            {t('Compris')}
          </button>
        </footer>
      </div>
    </div>
  );
}
