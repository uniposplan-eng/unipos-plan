// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Petite règle à côté du nom d'une pièce choisi sur le plan (demande de l'auteur du 13/12/2026) :
// un clic ouvre « Longueur » et « Largeur » mesurées sur place. Elles donnent l'échelle d'un plan
// dessiné à main levée pour le métré (onglet Matériel). Rien n'est dessiné ni imprimé. Aussi la pose
// des câbles dans la pièce, encastrée (d'office) ou apparente (point 7 du 15/12/2026, clic droit sur le nom).
import { useEffect, useRef, useState } from 'react';
import { Ruler } from 'lucide-react';
import type { ElementPlan, PagePlan } from '../modele/plan';
import { formatNombre } from '../modele/format';
import { pageAffichee, remplacerElement } from './etat-plan';
import { mesurePiece } from './pieces';
import { t } from '../langues';

type Texte = Extract<ElementPlan, { type: 'texte' }>;

/** Lit « 3,85 » ou « 3.85 » (mètres) ; vide : null ; autre chose : undefined (frappe en cours). */
function lireMetres(texte: string): number | null | undefined {
  const s = texte.trim().replace(',', '.');
  if (!s) return null;
  const x = Number(s);
  return Number.isFinite(x) && x >= 0.1 && x <= 200 ? x : undefined;
}

function Champ({ nom, valeur, changer }: { nom: string; valeur: number | undefined; changer: (v: number | null) => void }) {
  const [texte, setTexte] = useState<string | null>(null);
  // « 385 » sans virgule passe par « 38 », accepté en route : la mesure d'avant revient en quittant la case.
  const [avant, setAvant] = useState<number | null>(null);
  const remettre = useRef<(() => void) | null>(null);
  useEffect(() => {
    remettre.current = texte !== null && lireMetres(texte) === undefined ? () => changer(avant) : null;
  });
  // Clic sur un autre élément du plan : la règle disparaît avant que la case soit quittée.
  useEffect(() => () => remettre.current?.(), []);
  return (
    <label>
      <span>{nom}</span>
      <input
        type="text"
        inputMode="decimal"
        aria-label={nom}
        value={texte ?? (valeur === undefined ? '' : formatNombre(valeur))}
        onChange={(e) => {
          if (texte === null) setAvant(valeur ?? null);
          setTexte(e.target.value);
          const v = lireMetres(e.target.value);
          if (v !== undefined) changer(v);
        }}
        onBlur={() => {
          remettre.current?.();
          setTexte(null);
        }}
        onKeyDown={(e) => e.stopPropagation()}
      />
    </label>
  );
}

const sans = (e: Texte, cle: 'longueur' | 'largeur'): Texte => {
  const { [cle]: _retire, ...reste } = e;
  return reste;
};

/** Place de la règle dans la zone du plan (px) ; la fenêtre s'ouvre du côté où il y a la place. */
interface Place {
  gauche: number;
  haut: number;
  largeurZone: number;
  hauteurZone: number;
}

export function MesurePiece({
  e,
  page,
  gauche,
  haut,
  largeurZone,
  hauteurZone,
  ouvertDepart = false,
}: { e: Texte; page: PagePlan; ouvertDepart?: boolean } & Place) {
  const [ouvert, setOuvert] = useState(ouvertDepart);
  const poser = (apparent: boolean) => {
    const { apparent: _retire, ...reste } = e;
    remplacerElement(apparent ? { ...reste, apparent: true } : reste, `plan-${e.id}-apparent`);
  };
  const mesuree = !!(e.longueur && e.largeur);
  const changer = (cle: 'longueur' | 'largeur', v: number | null) => {
    // L'élément tel qu'il est maintenant (il a pu changer, ou ne plus être sur la page affichée).
    const ici = pageAffichee().elements.find((x): x is Texte => x.id === e.id && x.type === 'texte');
    if (ici) remplacerElement(v === null ? sans(ici, cle) : { ...ici, [cle]: v }, `plan-${e.id}-${cle}`);
  };
  const m = mesurePiece(page, e);
  let etat = t('Mesurez la pièce sur place : le métré met tout l’étage à l’échelle.');
  if (m && !m.taille) etat = t('Pas de mur tout autour de ce nom : la mesure ne sert pas.');
  else if (m?.aVerifier) etat = t('Les deux côtés ne collent pas avec le dessin : mesure pas utilisée, à vérifier.');
  else if (m) etat = t('Échelle donnée par cette pièce : × {f}.', { f: formatNombre(Math.round(m.facteur * 100) / 100) });
  return (
    <div
      className={`mesure-piece${largeurZone && gauche > largeurZone - 240 ? ' vers-gauche' : ''}${hauteurZone && haut > hauteurZone - 200 ? ' vers-haut' : ''}`}
      style={{ left: Math.max(4, largeurZone ? Math.min(gauche, largeurZone - 36) : gauche), top: Math.max(18, haut) }}
      onPointerDown={(x) => x.stopPropagation()}
    >
      <button
        type="button"
        className={`mesure-piece-bouton${mesuree ? ' mesuree' : ''}`}
        aria-expanded={ouvert}
        aria-label={t('Mesures et pose de la pièce')}
        title={t('Mesures et pose de la pièce')}
        onClick={() => setOuvert(!ouvert)}
      >
        <Ruler size={16} aria-hidden />
      </button>
      {ouvert && (
        <div className="mesure-piece-cadre" role="group" aria-label={t('Mesures de la pièce')}>
          <Champ nom={t('Longueur (m)')} valeur={e.longueur} changer={(v) => changer('longueur', v)} />
          <Champ nom={t('Largeur (m)')} valeur={e.largeur} changer={(v) => changer('largeur', v)} />
          <p>{etat}</p>
          <div className="mesure-piece-pose" role="group" aria-label={t('Pose des câbles dans cette pièce')}>
            <span>{t('Pose des câbles dans cette pièce')}</span>
            <div className="suggestions">
              <button type="button" className={e.apparent ? undefined : 'choisie'} aria-pressed={!e.apparent} onClick={() => poser(false)}>
                {t('Encastrée')}
              </button>
              <button type="button" className={e.apparent ? 'choisie' : undefined} aria-pressed={!!e.apparent} onClick={() => poser(true)}>
                {t('Apparente')}
              </button>
            </div>
            <p>
              {t(
                'Apparente : à partir de l’entrée dans cette pièce, tube PVC rigide, manchons, embouts, attaches, entrées lisses ou presse-étoupes comptés au matériel.',
              )}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
