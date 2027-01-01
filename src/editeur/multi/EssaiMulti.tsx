// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Onglet Multifilaire : essayer le montage. On appuie sur les boutons du dessin (ou de la liste à droite) et on voit
// ce qui se passe. Le schéma n'est jamais changé.

import { useEffect, useMemo, useRef, useState, type PointerEvent as Pointeur } from 'react';
import { t } from '../../langues';
import type { ElementLibre, FeuilleLibre, MultiLibre } from '../../modele/types';
import { proprietesDe, symboleLibre } from '../../multi/catalogue';
import {
  apresLeTemps,
  commandeDe,
  demarrer,
  mettre,
  positionDe,
  preparer,
  seraitAlimente,
  sortiesAutomate,
  suivante,
  type Commande,
  type Essai,
  type VueEssai,
} from '../../multi/essai';
import { attente } from '../../multi/essai-attente';
import { DANGERS, essaiSvg, nomEssai, TEXTES_MARCHE } from '../../multi/essai-rendu';
import { tailleDe } from '../../multi/format';
import { repereDe } from '../../multi/reperes';
import { bornesDe, cleBorne } from '../../multi/reseau';
import { boiteDe } from '../../multi/rendu';
import { useGestesTactiles } from '../gestesTactiles';
import { reglerMulti, useMulti } from './etat-multi';
import { useVueFeuille, type CommandesMulti } from './vue-feuille';

export interface EssaiEnCours {
  m: MultiLibre;
  x: Essai;
  vue: VueEssai;
  /** Touche un appareil : `presse` vrai quand on appuie, faux quand on relâche. */
  toucher: (e: ElementLibre, presse: boolean, garder?: boolean) => void;
}

/** Temps simulé d'une temporisation, et d'un clignotement (ms). */
const RETARD = 2500;
const CLIGNOTE = 700;

export function useEssai(m: MultiLibre): { essai: EssaiEnCours | null; commencer: () => void; finir: () => void } {
  const [etat, setEtat] = useState<{ m: MultiLibre; x: Essai; vue: VueEssai } | null>(null);
  // Le schéma a changé (annuler, autre dossier) : l'essai s'arrête.
  const ici = etat?.m === m ? etat : null;
  const { attend } = ici?.vue ?? {};
  useEffect(() => {
    if (!ici || !attend) return;
    const bat = ici.x.elements.some((e) => e.type === 'clignoteur' && ici.vue.etat.colles.has(e.id));
    const minuterie = window.setTimeout(
      () => setEtat((s) => (s ? { ...s, vue: apresLeTemps(s.x, s.vue.etat) } : s)),
      bat ? CLIGNOTE : RETARD,
    );
    return () => window.clearTimeout(minuterie);
  }, [ici, attend]);
  const toucher = (e: ElementLibre, presse: boolean, garder = false) =>
    setEtat((s) => {
      const c = s && commandeDe(s.x, e);
      if (!c) return s;
      const appui = c.genre === 'appui' && !garder;
      if (!presse && !appui) return s;
      const position = appui ? Number(presse) : suivante(s.x, s.vue.etat, c);
      return { ...s, vue: mettre(s.x, s.vue.etat, c.cible, position) };
    });
  return {
    essai: ici && { ...ici, toucher },
    commencer: () => {
      const x = preparer(m.feuilles);
      reglerMulti({ choix: new Set(), outil: { genre: 'choisir' } });
      setEtat({ m, x, vue: demarrer(x) });
    },
    finir: () => setEtat(null),
  };
}

/** Position écrite à côté d'une commande : « 1 », « AUTO », « ouvert »… ; rien au repos d'un bouton. */
function positionEcrite(x: Essai, v: VueEssai, e: ElementLibre, c: Commande): string {
  const pos = positionDe(x, v.etat, c.cible);
  const p = proprietesDe(e);
  const sortie = sortiesAutomate(e)?.vers[pos - 1];
  if (sortie !== undefined) return bornesDe(e).find((b) => b.rang === sortie)!.nom;
  if (e.type === 'commutateur-3') return pos === 0 ? '0' : String((pos === 1 ? p.un : p.deux) || pos);
  if (e.type === 'commutateur-n') return String(pos + 1);
  if (e.type === 'inverseur-source') return String(pos);
  const cible = x.parId.get(c.cible)!;
  if (symboleLibre(cible.type)?.groupe === 'Protection et coupure')
    return pos ? (cible.type === 'relais-thermique' ? t('déclenché') : t('ouvert')) : '';
  if (e.type === 'interrupteur-double') return ['0', '1', '2', '1 + 2'][pos]!;
  if (e.type === 'telerupteur' || e.type === 'bobine-accrochage') return v.etat.tenus.has(e.id) ? t('allumé') : '';
  return pos ? (c.genre === 'appui' ? t('appuyé') : t('actionné')) : '';
}

export function CanevasEssai({
  f,
  essai,
  commandes,
  surEchelle,
}: {
  f: FeuilleLibre;
  essai: EssaiEnCours;
  commandes: (c: CommandesMulti) => void;
  surEchelle: (k: number) => void;
}) {
  const { m, x, vue: v, toucher } = essai;
  const { recadrer } = useMulti();
  const { l: large, h: haute } = tailleDe(f);
  const conteneur = useRef<HTMLDivElement>(null);
  const { vue, setVue, vueChoisie, zoomer } = useVueFeuille(conteneur, { large, haute, recadrer }, commandes, surEchelle);
  const glisse = useRef<{ cx: number; cy: number; vx: number; vy: number } | null>(null);
  const tenu = useRef<ElementLibre | null>(null);
  const lacher = () => {
    if (tenu.current) toucher(tenu.current, false);
    tenu.current = null;
    glisse.current = null;
  };
  useGestesTactiles(conteneur, {
    annuler: lacher,
    deplacer: (dx, dy) => setVue((w) => ({ ...w, x: w.x + dx, y: w.y + dy })),
    zoomer,
    appuiLong: () => {},
    accepteAppuiLong: () => false,
  });
  const dessin = useMemo(() => essaiSvg(m, f, v, (id) => positionDe(x, v.etat, id)), [m, f, v, x]);
  const bas = (evt: Pointeur) => {
    conteneur.current?.setPointerCapture(evt.pointerId);
    const id = (evt.target as Element).closest('[data-commande]')?.getAttribute('data-commande');
    const e = evt.button === 0 && id ? x.parId.get(id) : undefined;
    if (e) {
      toucher(e, true, evt.shiftKey);
      tenu.current = evt.shiftKey ? null : e;
    } else glisse.current = { cx: evt.clientX, cy: evt.clientY, vx: vue.x, vy: vue.y };
  };
  const bouge = (evt: Pointeur) => {
    const g = glisse.current;
    if (!g) return;
    vueChoisie.current = true;
    setVue((w) => ({ ...w, x: g.vx + evt.clientX - g.cx, y: g.vy + evt.clientY - g.cy }));
  };
  return (
    <div
      ref={conteneur}
      className="canevas canevas-multi canevas-essai"
      onPointerDown={bas}
      onPointerMove={bouge}
      onPointerUp={lacher}
      onPointerCancel={lacher}
      onContextMenu={(e) => e.preventDefault()}
    >
      <svg className="canevas-svg" role="img" aria-label={t('Test du montage : {titre}', { titre: f.titre })}>
        <g transform={`translate(${vue.x} ${vue.y}) scale(${vue.k})`}>
          <rect x={-3} y={-3} width={large + 6} height={haute + 6} fill="#fff" stroke="#177245" strokeWidth={3 / vue.k} />
          <g className="multi-dessin" dangerouslySetInnerHTML={{ __html: dessin }} />
          {f.elements.map((e) => {
            const c = commandeDe(x, e);
            if (!c) return null;
            const b = boiteDe(e);
            const ecrit = positionEcrite(x, v, e, c);
            const l = Math.max(b.l, 7);
            const gauche = b.x - (l - b.l) / 2 - 0.6;
            return (
              <g key={e.id} data-commande={e.id} className={ecrit ? 'essai-commande essai-actionnee' : 'essai-commande'}>
                <title>
                  {c.genre === 'appui'
                    ? t('Appuyez et gardez le doigt dessus (Maj + clic : il reste appuyé)')
                    : t('Cliquez pour changer sa position')}
                </title>
                <rect x={gauche} y={b.y - 0.4} width={l + 1.2} height={b.h + 0.8} rx={1} strokeWidth={0.3} />
                {ecrit && (
                  <text x={gauche + (l + 1.2) / 2} y={b.y - 1.1} fontSize={2} textAnchor="middle">
                    {ecrit}
                  </text>
                )}
              </g>
            );
          })}
        </g>
      </svg>
    </div>
  );
}

// Noms de groupes, jamais affichés d'ici : pas-traduire
const ORDRE = [
  'Boutons et capteurs',
  'Interrupteurs',
  'Électronique et automates',
  'Contacts',
  'Commande',
  'Protection et coupure',
  'Alimentation',
];

/** À droite : les mêmes commandes en liste, et ce que fait chaque appareil. */
export function PanneauEssai({ essai, f }: { essai: EssaiEnCours; f: FeuilleLibre }) {
  const { m, x, vue: v, toucher } = essai;
  const commandes = x.elements
    .filter((e) => commandeDe(x, e)?.cible === e.id)
    .sort((a, b) => ORDRE.indexOf(symboleLibre(a.type)!.groupe) - ORDRE.indexOf(symboleLibre(b.type)!.groupe));
  const marche = x.elements.filter((e) => v.marches.has(e.id));
  // Pourquoi une bobine ne colle pas, pourquoi un moteur ne tourne pas.
  const arrets = useMemo(
    () => x.elements.filter((e) => seraitAlimente(e) && !v.marches.has(e.id)).map((e) => ({ e, mots: attente(x, v, e) })),
    [x, v],
  );
  const place = (e: ElementLibre) => {
    const i = m.feuilles.findIndex((q) => q.elements.includes(e));
    return m.feuilles[i] === f ? '' : t('Feuille {n}', { n: i + 1 });
  };
  return (
    <aside className="proprietes panneau-multi panneau-essai" aria-label={t('Test du montage')}>
      <h2>{t('Test du montage')}</h2>
      <p className="aide">
        {t(
          'Appuyez sur les boutons du dessin : ce qui est sous tension devient orange, le neutre et la terre restent en bleu et en vert, le reste est gris. Votre schéma ne change pas.',
        )}
      </p>
      {v.courts && <p className="multi-alerte essai-danger">{t('Court-circuit : deux conducteurs différents se touchent (en rouge).')}</p>}
      {v.bat && <p className="multi-alerte essai-danger">{t('La commande s’ouvre et se ferme sans arrêt : regardez ses contacts.')}</p>}
      {v.attend && <p className="multi-alerte">{t('Une temporisation est en cours…')}</p>}
      {!x.sources.length && (
        <p className="multi-alerte">{t('Rien n’alimente ce schéma : posez une arrivée du réseau, un compteur ou une arrivée L1, N.')}</p>
      )}
      <h3>{t('À manœuvrer')}</h3>
      {!commandes.length && <p className="aide">{t('Aucun bouton, interrupteur ni disjoncteur dans ce schéma.')}</p>}
      <ul className="multi-contacts">
        {commandes.map((e) => {
          const c = commandeDe(x, e)!;
          const appui = c.genre === 'appui';
          const ecrit = positionEcrite(x, v, e, c);
          return (
            <li key={e.id}>
              <button
                type="button"
                className={ecrit ? 'essai-la' : undefined}
                onPointerDown={(evt) => {
                  if (!appui) return;
                  evt.currentTarget.setPointerCapture(evt.pointerId);
                  toucher(e, true);
                }}
                onPointerUp={() => appui && toucher(e, false)}
                onPointerCancel={() => appui && toucher(e, false)}
                onClick={(evt) => {
                  if (!appui) toucher(e, true);
                  // Au clavier : un appui court.
                  else if (!evt.detail) {
                    toucher(e, true);
                    toucher(e, false);
                  }
                }}
              >
                <span>{nomEssai(e)}</span>
                <small>{[ecrit, place(e)].filter(Boolean).join(' · ')}</small>
              </button>
            </li>
          );
        })}
      </ul>
      {arrets.length > 0 && <h3>{t('À l’arrêt')}</h3>}
      <ul className="multi-contacts essai-arrets">
        {arrets.map(({ e, mots }) => (
          <li key={e.id} className={mots ? undefined : 'essai-danger'}>
            <span>{nomEssai(e)}</span>
            <small>
              {bornesDe(e).some((b) => v.court(cleBorne(e, b.rang)))
                ? t('Relié au court-circuit')
                : !mots
                  ? t('Aucun chemin jusqu’à l’alimentation : il manque un fil')
                  : mots.length
                    ? t('Attend : {liste}', { liste: mots.join(', ') })
                    : t('Mal relié')}
            </small>
          </li>
        ))}
      </ul>
      <h3>{t('En marche')}</h3>
      {!marche.length && <p className="aide">{t('Rien n’est alimenté pour l’instant.')}</p>}
      <ul className="multi-contacts essai-marche">
        {marche.map((e) => {
          const s = v.marches.get(e.id)!;
          return (
            <li key={e.id} className={DANGERS.has(s) ? 'essai-danger' : undefined}>
              <span>{repereDe(m, e) ? nomEssai(e) : t(symboleLibre(e.type)!.nom)}</span>
              <small>{t(TEXTES_MARCHE[s])}</small>
            </li>
          );
        })}
      </ul>
      <p className="aide">{t('Le test regarde seulement ce qui est relié : ni les sections, ni les calibres, ni les temps.')}</p>
    </aside>
  );
}
