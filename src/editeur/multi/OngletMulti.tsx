// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Onglet Multifilaire : dessiner un schéma multifilaire à la main, sans passer par l'unifilaire (puissance,
// commande, moteurs, contacteurs…). Celui qui est tiré de l'unifilaire reste dans l'onglet du schéma.

import {
  Cable,
  ClipboardPaste,
  Copy,
  CopyPlus,
  FlipHorizontal2,
  House,
  Link2,
  ListChecks,
  Maximize,
  MousePointer2,
  PanelRightClose,
  PanelRightOpen,
  Play,
  Plus,
  RotateCw,
  Slash,
  Spline,
  Square,
  SquareStop,
  Trash2,
  Type,
  Unplug,
  Workflow,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { t } from '../../langues';
import { symboleLibre } from '../../multi/catalogue';
import { aDesBornes } from '../../multi/borniers';
import { controler } from '../../multi/controles';
import { nomEssai } from '../../multi/essai-rendu';
import { reseauDe } from '../../multi/reseau';
import { BarreBoutons, GrosBouton, Groupe } from '../BarreBoutons';
import { Consigne } from '../Consigne';
import { dansUnChamp } from '../champs';
import { useEditeur } from '../etat';
import { ZoomCurseur } from '../OngletSchema';
import { BibliothequeMulti } from './BibliothequeMulti';
import { CanevasMulti } from './CanevasMulti';
import {
  ajouterFeuille,
  choisir,
  collerCopie,
  copierChoix,
  deplacerChoix,
  detacherChoix,
  dupliquerChoix,
  effacerChoix,
  estRelieIci,
  feuilleVue,
  lacherOutil,
  lireMulti,
  multiDuDossier,
  prendreFils,
  prendreOutil,
  reglerMulti,
  tournerChoix,
  toutRelier,
  useMulti,
} from './etat-multi';
import { CanevasEssai, PanneauEssai, useEssai } from './EssaiMulti';
import { GalerieMontages } from './GalerieMontages';
import { PanneauControles } from './PanneauControles';
import { PanneauMulti } from './PanneauMulti';
import { PlanBorniers } from './PlanBorniers';
import { ZOOM_MAX, ZOOM_MIN, type CommandesMulti } from './vue-feuille';

/** `autreVue` : l'essai ou le plan des bornes est montré, le clavier ne touche plus au dessin ; Échap y revient. */
function useRaccourcisMulti(autreVue: boolean, finirEssai: () => void): void {
  const finir = useRef(finirEssai);
  finir.current = finirEssai;
  useEffect(() => {
    const touche = (e: KeyboardEvent) => {
      if (dansUnChamp(e.target) || e.altKey) return;
      if (autreVue) {
        if (e.key === 'Escape') finir.current();
        return;
      }
      const { outil, choix, feuille } = lireMulti();
      const k = (e.key ?? '').toLowerCase();
      const ctrl = e.ctrlKey || e.metaKey;
      const fleches: Record<string, [number, number]> = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] };
      const faire = (f: () => void) => {
        e.preventDefault();
        f();
      };
      if (ctrl) {
        if (k === 'c' && choix.size) faire(copierChoix);
        else if (k === 'x' && choix.size) faire(() => copierChoix() && effacerChoix());
        else if (k === 'v') faire(collerCopie);
        else if (k === 'd') faire(dupliquerChoix);
        else if (k === 'a') {
          const f = feuilleVue(multiDuDossier(), feuille);
          if (f) faire(() => choisir([...f.elements, ...f.fils, ...f.notes].map((x) => x.id)));
        }
        return;
      }
      if (k === 'escape') faire(() => (outil.genre === 'choisir' ? choisir([]) : lacherOutil()));
      else if (k === 'delete' || k === 'backspace') faire(effacerChoix);
      else if (k === 'r') faire(() => tournerChoix('tour'));
      else if (k === 'm') faire(() => tournerChoix('miroir'));
      else if (k === 'f') faire(() => prendreOutil({ genre: 'fil' }));
      else if (fleches[k] && choix.size) faire(() => deplacerChoix(...fleches[k]!, 'fleches-multi'));
    };
    window.addEventListener('keydown', touche);
    return () => window.removeEventListener('keydown', touche);
  }, [autreVue]);
}

const PANNEAU = 'unipos-plan.volet-multi';
const panneauOuvert = (): boolean => {
  try {
    return window.localStorage.getItem(PANNEAU) !== 'ferme';
  } catch {
    return true;
  }
};

export function OngletMulti({ installation }: { installation?: () => void }) {
  const m = useEditeur((e) => e.document.multiLibre) ?? multiDuDossier();
  const { feuille, choix, outil, relierSeul, copie, recadrer } = useMulti();
  // Le plan de raccordement des borniers : tiré des bornes posées, derrière les feuilles.
  const [planVoulu, setPlan] = useState(false);
  const plan = planVoulu && aDesBornes(m);
  const f = plan ? undefined : feuilleVue(m, feuille);
  const commandes = useRef<CommandesMulti | null>(null);
  // L'onglet de la feuille montrée reste en vue, quand on suit un fil d'une feuille à l'autre.
  const onglets = useRef<HTMLElement>(null);
  useEffect(() => {
    onglets.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [f?.id]);
  const suivre = useRef<(k: number) => void>(() => {});
  const [panneau, setPanneau] = useState(panneauOuvert);
  const donnerCommandes = useCallback((c: CommandesMulti) => void (commandes.current = c), []);
  const surEchelle = useCallback((k: number) => suivre.current(k), []);
  const abonner = useCallback((s: (k: number) => void) => void (suivre.current = s), []);
  const { essai, commencer, finir } = useEssai(m);
  const [verifie, setVerifie] = useState(false);
  useRaccourcisMulti(!!essai || plan, essai ? finir : () => setPlan(false));
  // Un appareil trouvé ailleurs (Vérifier, suivre un fil) ou une feuille neuve : on revient au dessin.
  useEffect(() => setPlan(false), [feuille, recadrer]);
  useEffect(() => lacherOutil, []);

  // Volet replié : il se montre par-dessus le dessin dès qu'un appareil est choisi, pour remplir ses cases.
  const [seul] = choix.size === 1 && outil.genre === 'choisir' ? choix : [];
  const [ferme, setFerme] = useState<string>();
  const dessus = !panneau && !!seul && ferme !== seul && !!f?.elements.some((e) => e.id === seul);
  const basculer = () => {
    if (dessus) return setFerme(seul);
    setPanneau(!panneau);
    try {
      window.localStorage.setItem(PANNEAU, panneau ? 'ferme' : 'ouvert');
    } catch {
      // Pas de mémoire du navigateur : ouvert la prochaine fois.
    }
  };
  const court = useMemo(() => (f ? [...reseauDe([f]).courts.values()][0] : undefined), [f]);
  const aRegarder = useMemo(() => (verifie && !essai ? controler(m, nomEssai) : []), [m, verifie, essai]);
  const rien = !choix.size;
  const enMain = outil.genre === 'poser';
  const outilNote = (note: 'texte' | 'trait' | 'cadre') =>
    outil.genre === 'note' && outil.note === note ? lacherOutil() : prendreOutil({ genre: 'note', note });

  return (
    <div className="onglet-avec-barre onglet-multi">
      <BarreBoutons nom={t('Schéma multifilaire')} className="barre-multi">
        {essai ? (
          <Groupe>
            <GrosBouton icone={SquareStop} texte={t('Arrêter le test')} titre={t('Revenir au dessin (Échap)')} actif onClick={finir} />
          </Groupe>
        ) : (
          <>
            {installation && (
              <Groupe>
                <GrosBouton
                  icone={House}
                  texte={t('Mon installation')}
                  titre={t('Revenir à toute l’installation, tirée du schéma unifilaire')}
                  onClick={installation}
                />
              </Groupe>
            )}
            <Groupe>
              <GrosBouton
                icone={MousePointer2}
                texte={t('Sélectionner')}
                titre={t('Choisir, déplacer (Échap)')}
                actif={outil.genre === 'choisir'}
                onClick={lacherOutil}
              />
              <GrosBouton
                icone={Spline}
                texte={t('Tirer un fil')}
                titre={t('Cliquez au départ, puis à l’arrivée (touche F)')}
                actif={outil.genre === 'fil'}
                desactive={!f}
                onClick={() => (outil.genre === 'fil' ? lacherOutil() : prendreOutil({ genre: 'fil' }))}
              />
              <GrosBouton
                icone={Link2}
                texte={t('Relier seul')}
                titre={t('En posant un appareil, relier ses bornes à celles qui leur font face (les fils proposés sont en pointillés)')}
                actif={relierSeul}
                onClick={() => reglerMulti({ relierSeul: !relierSeul })}
              />
              <GrosBouton
                icone={Workflow}
                texte={t('Tout relier')}
                titre={t(
                  'Tirer les lignes de ce qui est déjà posé : chaque appareil à ce qui l’alimente au-dessus de lui (le choix, sinon toute la feuille)',
                )}
                desactive={!f?.elements.length}
                onClick={toutRelier}
              />
              {f && outil.genre === 'choisir' && choix.size === 1 && estRelieIci(f, [...choix][0]) ? (
                <GrosBouton
                  icone={Unplug}
                  texte={t('Détacher')}
                  titre={t('Défaire l’appareil choisi de toutes ses lignes, pour le raccorder ailleurs')}
                  onClick={detacherChoix}
                />
              ) : (
                <GrosBouton
                  icone={Cable}
                  texte={t('Raccorder')}
                  titre={t('Prendre en main les fils de l’appareil choisi, puis cliquer sur l’appareil ou la ligne où il se raccorde')}
                  actif={outil.genre === 'raccorder'}
                  desactive={outil.genre !== 'raccorder' && !(choix.size === 1 && f?.elements.some((e) => choix.has(e.id)))}
                  onClick={() => (outil.genre === 'raccorder' ? lacherOutil() : prendreFils())}
                />
              )}
            </Groupe>
            <Groupe>
              <GrosBouton
                icone={Type}
                texte={t('Texte')}
                actif={outil.genre === 'note' && outil.note === 'texte'}
                desactive={!f}
                onClick={() => outilNote('texte')}
              />
              <GrosBouton
                icone={Slash}
                texte={t('Trait')}
                actif={outil.genre === 'note' && outil.note === 'trait'}
                desactive={!f}
                onClick={() => outilNote('trait')}
              />
              <GrosBouton
                icone={Square}
                texte={t('Cadre')}
                actif={outil.genre === 'note' && outil.note === 'cadre'}
                desactive={!f}
                onClick={() => outilNote('cadre')}
              />
            </Groupe>
            <Groupe>
              <GrosBouton
                icone={RotateCw}
                texte={t('Tourner')}
                titre={t('Un quart de tour (touche R)')}
                desactive={rien && !enMain}
                onClick={() => tournerChoix('tour')}
              />
              <GrosBouton
                icone={FlipHorizontal2}
                texte={t('Miroir')}
                titre={t('Retourner de gauche à droite (touche M)')}
                desactive={rien && !enMain}
                onClick={() => tournerChoix('miroir')}
              />
              <GrosBouton
                icone={CopyPlus}
                texte={t('Dupliquer')}
                titre={t('Une copie à poser où vous voulez, avec les repères suivants (Ctrl + D)')}
                desactive={rien}
                onClick={dupliquerChoix}
              />
              <GrosBouton
                icone={Copy}
                texte={t('Copier')}
                titre={t('Copier ce qui est choisi (Ctrl + C)')}
                desactive={rien}
                onClick={copierChoix}
              />
              <GrosBouton
                icone={ClipboardPaste}
                texte={t('Coller')}
                titre={t('Coller, aussi sur une autre feuille (Ctrl + V)')}
                desactive={!copie || !f}
                onClick={collerCopie}
              />
              <GrosBouton
                icone={Trash2}
                texte={t('Effacer')}
                titre={t('Effacer ce qui est choisi (Suppr)')}
                desactive={rien}
                onClick={effacerChoix}
              />
            </Groupe>
            <Groupe>
              <GrosBouton
                icone={ListChecks}
                texte={t('Vérifier')}
                titre={t('Ce qui a peut-être été oublié : bornes en l’air, contacts sans bobine, repères en double')}
                actif={verifie}
                desactive={!f}
                onClick={() => setVerifie(!verifie)}
              />
              <GrosBouton
                icone={Play}
                texte={t('Tester')}
                titre={t('Faire marcher le montage : appuyer sur les boutons et voir ce qui s’allume, colle ou tourne')}
                desactive={!f?.elements.length}
                onClick={() => {
                  setVerifie(false);
                  commencer();
                }}
              />
            </Groupe>
          </>
        )}
        <Groupe droite>
          <GrosBouton
            icone={Maximize}
            texte={t('Tout voir')}
            titre={t('Voir toute la feuille')}
            desactive={!f}
            onClick={() => commandes.current?.ajuster()}
          />
          <ZoomCurseur abonner={abonner} zoomer={(k) => commandes.current?.zoomer(k)} min={ZOOM_MIN} max={ZOOM_MAX} />
        </Groupe>
      </BarreBoutons>
      <div className={plan ? 'onglet-schema en-plan' : essai ? 'onglet-schema en-essai' : 'onglet-schema'}>
        {!essai && !plan && <BibliothequeMulti />}
        <section className="zone-schema">
          <nav className="pages-plan" ref={onglets} aria-label={t('Feuilles')}>
            {m.feuilles.map((x, i) => (
              <button
                key={x.id}
                type="button"
                className={x === f ? 'active' : undefined}
                aria-current={x === f ? 'page' : undefined}
                onClick={() => {
                  setPlan(false);
                  reglerMulti({ feuille: x.id, choix: new Set(), outil: outil.genre === 'coller' ? outil : { genre: 'choisir' } });
                }}
              >
                {x.titre ? (
                  <>
                    <small>{i + 1}</small> {x.titre}
                  </>
                ) : (
                  t('Feuille {n}', { n: i + 1 })
                )}
              </button>
            ))}
            {!essai && aDesBornes(m) && (
              <button
                type="button"
                className={plan ? 'active' : undefined}
                aria-current={plan ? 'page' : undefined}
                title={t('Plan de raccordement des borniers, imprimé derrière les feuilles')}
                onClick={() => {
                  reglerMulti({ choix: new Set(), outil: { genre: 'choisir' } });
                  setVerifie(false);
                  setPlan(true);
                }}
              >
                {t('Plan des bornes')}
              </button>
            )}
            {!essai && (
              <button type="button" className="pages-plan-ajouter" onClick={() => ajouterFeuille()} title={t('Nouvelle feuille vide')}>
                <Plus size={15} /> {t('Feuille')}
              </button>
            )}
          </nav>
          {plan ? (
            <PlanBorniers m={m} />
          ) : f && essai ? (
            <CanevasEssai f={f} essai={essai} commandes={donnerCommandes} surEchelle={surEchelle} />
          ) : f ? (
            <CanevasMulti m={m} f={f} commandes={donnerCommandes} surEchelle={surEchelle} />
          ) : (
            <div className="multi-depart">
              <h2>{t('Schéma multifilaire')}</h2>
              <p>
                {t(
                  'Dessinez ici un schéma multifilaire, sans passer par l’unifilaire : puissance, commande, moteurs, contacteurs, automates.',
                )}
              </p>
              <button type="button" className="bouton bouton-principal" onClick={() => ajouterFeuille()}>
                {t('Commencer une feuille vide')}
              </button>
              <h3>{t('Ou partir d’un montage tout fait')}</h3>
              <GalerieMontages />
            </div>
          )}
        </section>
        {f &&
          (essai ? (
            <div className="proprietes-cadre">
              <PanneauEssai essai={essai} f={f} />
            </div>
          ) : verifie ? (
            <div className="proprietes-cadre">
              <button
                type="button"
                className="icone proprietes-fermer"
                aria-label={t('Fermer')}
                title={t('Fermer')}
                onClick={() => setVerifie(false)}
              >
                <PanelRightClose size={18} />
              </button>
              <PanneauControles m={m} liste={aRegarder} choix={choix} />
            </div>
          ) : panneau || dessus ? (
            <div className={dessus ? 'proprietes-cadre par-dessus' : 'proprietes-cadre'}>
              <button
                type="button"
                className="icone proprietes-fermer"
                aria-label={t('Fermer les propriétés')}
                title={t('Fermer les propriétés')}
                onClick={basculer}
              >
                <PanelRightClose size={18} />
              </button>
              <PanneauMulti m={m} f={f} choix={choix} />
            </div>
          ) : (
            <nav className="proprietes-rail">
              <button
                type="button"
                className="icone"
                aria-label={t('Ouvrir les propriétés')}
                title={t('Ouvrir les propriétés')}
                onClick={basculer}
              >
                <PanelRightOpen size={18} />
              </button>
            </nav>
          ))}
      </div>
      <footer className="barre-bas">
        {court && (
          <span className="multi-court">
            {t('Court-circuit : {conducteurs} se touchent (lignes en rouge)', { conducteurs: court.join(' + ') })}
          </span>
        )}
        {plan || essai ? (
          <span className="mode-dessin">
            {plan
              ? t('Ce plan se fait tout seul, d’après les bornes posées sur les feuilles.')
              : t('Test : appuyez sur un bouton du dessin (Maj + clic : il reste appuyé), cliquez sur un interrupteur ou un disjoncteur')}
          </span>
        ) : outil.genre === 'choisir' ? (
          <span className="aide-bas">
            {t(
              'Prenez un symbole à gauche et posez-le ; tirez depuis une borne pour faire un fil ; un rond orange : borne pas encore reliée.',
            )}
          </span>
        ) : (
          <Consigne
            texte={
              outil.genre === 'poser'
                ? t('Placer « {nom} » : cliquez sur la feuille (R tourne, M retourne)', {
                    nom: t(symboleLibre(outil.element.type)!.nom),
                  })
                : outil.genre === 'fil'
                  ? t('Fil : cliquez au départ, puis à l’arrivée ; un clic dans le vide fait un coin')
                  : outil.genre === 'raccorder'
                    ? t('Ses fils vous suivent : cliquez sur l’appareil ou la ligne où le raccorder ; dans le vide, il reste sans fils')
                    : outil.genre === 'coller'
                      ? t('Cliquez où poser la copie')
                      : outil.note === 'texte'
                        ? t('Cliquez où écrire le texte')
                        : t('Tirez sur la feuille d’un coin à l’autre')
            }
            arreter={lacherOutil}
          />
        )}
      </footer>
    </div>
  );
}
