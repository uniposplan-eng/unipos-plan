// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Schéma unifilaire affiché à côté du plan de position (bouton « Côte à côte », demande de
// l'utilisateur du 15/11/2026, comme dans Electricad). On choisit des symboles sur le plan, puis
// on clique sur le disjoncteur de leur circuit (ou sur un point de la ligne à rejoindre) : ils y
// entrent, ou y passent s'ils étaient dans un autre circuit. Sans symbole choisi, un clic sur un
// disjoncteur montre ses points sur le plan. Un symbole du schéma pris et glissé jusqu'à un point
// orange y va avec ce qui le suit (C5 lâché entre D1 et D2 devient D2 ; demande du 16/11/2026), et
// le schéma a son « Tout voir » et son zoom, comme le plan.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Maximize } from 'lucide-react';
import { depotSur, deplacerGroupeVers, deplacerVers, priseDe, priseGroupe, racinesGroupe } from '../editeur/actions';
import { Canevas } from '../editeur/Canevas';
import { ZoomCurseur } from '../editeur/OngletSchema';
import { OngletsCoffrets } from '../editeur/Coffrets';
import { nomPrecis } from '../editeur/description';
import { afficherMessage, lireEtat, useEditeur } from '../editeur/etat';
import { idsBranche, parcourir, trouver } from '../modele/arbre';
import { listeCoffrets } from '../modele/coffrets';
import { disposer } from '../schema/disposition';
import { attribuerDomotiqueSelection, attribuerSelection, selectionnerPlan, useEtatPlan } from './etat-plan';
import { attribuables } from './PanneauPlan';
import { cibleDuClic, circuitsExistants, differentielsPossibles, placeDomotique } from './raccorder';
import type { SymboleDessine } from './symboles-plan';
import { t, tn } from '../langues';
import { RelierAdresse } from './RelierAdresse';
import { RelierCommande } from './RelierCommande';
import { CircuitLampesDomotique } from './FenetreDomotique';
import { SchemaFlottantDomotique } from './LiaisonDomotique';
import { EditeurValeur, type ValeurOuverte } from '../editeur/EditeurValeur';

const AUCUN: ReadonlySet<string> = new Set();
const rien = () => {};

export function SchemaACote({ symboles }: { symboles: readonly SymboleDessine[] }) {
  const racine = useEditeur((e) => e.document.schema);
  const nomsCircuits = useEditeur((e) => e.nomsCircuits);
  const ouvertures = useEditeur((e) => e.ouvertures);
  const coffretChoisi = useEditeur((e) => e.coffret);
  const coffrets = useMemo(() => listeCoffrets(racine), [racine]);
  // Seule la lettre d'un circuit se change ici d'un clic (pour reprendre les lettres d'une
  // installation existante, 23/11/2026) ; le reste se fait dans l'onglet Schéma.
  const [valeur, setValeur] = useState<ValeurOuverte | null>(null);
  const coffret = coffrets.some((c) => c.id === coffretChoisi) ? coffretChoisi : null;
  const disposition = useMemo(() => disposer(racine, { nomsCircuits, coffret }), [racine, nomsCircuits, coffret]);
  const selection = useEtatPlan((e) => e.selection);
  // « Tout voir » de lui-même quand des symboles entrent dans le schéma ou changent de circuit
  // (demande de l'utilisateur du 20/11/2026 : il cliquait « Tout voir » après chaque ajout) ;
  // entre deux, le zoom et le déplacement restent libres.
  const nombreNoeuds = useMemo(() => {
    let n = 0;
    parcourir(racine, () => void n++);
    return n;
  }, [racine]);
  const [attributions, setAttributions] = useState(0);
  // Juste après l'ajout, la place du schéma peut encore changer (panneau des propriétés refermé,
  // bande d'aide plus courte ; essai sur la tablette debout du 20/11/2026) : « Tout voir » refait
  // à chaque changement de taille pendant une seconde.
  const zone = useRef<HTMLElement>(null);
  const premier = useRef(true);
  useEffect(() => {
    if (premier.current) {
      premier.current = false;
      return;
    }
    const el = zone.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    let image = 0;
    const suivre = new ResizeObserver(() => {
      cancelAnimationFrame(image);
      image = requestAnimationFrame(() => commandes.current?.ajuster());
    });
    suivre.observe(el);
    const toile = el.querySelector('svg.canevas-svg');
    if (toile) suivre.observe(toile);
    const fin = setTimeout(() => suivre.disconnect(), 1000);
    return () => {
      clearTimeout(fin);
      cancelAnimationFrame(image);
      suivre.disconnect();
    };
  }, [nombreNoeuds, attributions]);
  const choisis = useMemo(() => symboles.filter((d) => selection.includes(d.place.id)), [symboles, selection]);

  // Circuit montré par un clic sur le schéma, avec la sélection du plan qu'il a faite. Tant que
  // cette sélection reste telle quelle, ce n'est qu'une vue : un autre disjoncteur cliqué montre
  // ses propres points au lieu d'y déplacer ceux-ci.
  const commandes = useRef<{ ajuster: () => void; zoomer: (f: number) => void } | null>(null);
  // Le curseur de zoom suit l'échelle du schéma (comme dans l'onglet Schéma).
  const echelle = useRef({ valeur: 1, suivre: null as ((e: number) => void) | null });
  const surEchelle = useCallback((e: number) => {
    echelle.current.valeur = e;
    echelle.current.suivre?.(e);
  }, []);
  const abonnerEchelle = useCallback((suivre: (e: number) => void) => {
    echelle.current.suivre = suivre;
    suivre(echelle.current.valeur);
  }, []);
  // Un point d'une ligne cliqué : lui seul (demande du 16/11/2026 soir : un clic sur une prise
  // choisissait tout son circuit) ; le disjoncteur (ou le câble) : tout le circuit.
  // Avec « Plusieurs », chaque point touché s'ajoute (ou se retire) : le groupe se glisse d'un bloc.
  const vu = useRef<{ protection?: string; noeuds?: string[]; selection: string[] } | null>(null);
  const multiple = useEtatPlan((e) => e.multiple);
  const enVue =
    vu.current && vu.current.selection.length === selection.length && vu.current.selection.every((id, i) => id === selection[i])
      ? vu.current
      : null;
  const { nouveaux, deplaces } = attribuables(choisis);
  const aAttribuer = enVue ? 0 : nouveaux + deplaces;

  // En bleu dans le schéma : les symboles choisis sur le plan, ou tout le circuit montré.
  const protectionVue = enVue?.protection;
  const noeudsVus = enVue?.noeuds;
  const selectionnes = useMemo(() => {
    const ids = new Set(choisis.map((d) => d.place.noeudId));
    const pos = protectionVue ? trouver(racine, protectionVue) : null;
    if (pos) for (const id of idsBranche(pos.noeud)) ids.add(id);
    for (const id of noeudsVus ?? []) ids.add(id);
    return ids;
  }, [choisis, protectionVue, noeudsVus, racine]);

  // Disjoncteurs où cliquer, marqués « Ajouter à C » (demande du 15/11/2026 : rien ne disait où
  // cliquer). Si tous les symboles choisis sont déjà dans un même circuit, pas sur celui-là.
  // Les mêmes en gros boutons dans la bande d'aide : l'étiquette du schéma devient petite quand
  // les colonnes sont serrées (tablette debout, essai du 15/11 : 47 × 10 px).
  const circuitsCibles = useMemo(() => {
    if (aAttribuer === 0) return [];
    const deja = new Set(choisis.map((d) => cibleDuClic(racine, d.place.noeudId)?.lettre ?? ''));
    const seul = nouveaux === 0 && deja.size === 1 ? [...deja][0] : undefined;
    return circuitsExistants(racine).filter((c) => c.lettre !== seul);
  }, [aAttribuer, choisis, nouveaux, racine]);
  // Différentiels où cliquer pour un nouveau circuit (demande du 21/11/2026 : un schéma sans
  // disjoncteur, plan fait d'abord, n'offrait rien où cliquer).
  const differentielsCibles = useMemo(
    () => (aAttribuer === 0 ? [] : differentielsPossibles(racine).filter((x) => x.repere)),
    [aAttribuer, racine],
  );
  // Domotique faite sur le plan avant les modules (demande du 21/11/2026) : « Nouveau circuit
  // domotique » crée carte, sorties et bus ; s'ils existent, les boutons vont sur le bus et le reste
  // derrière les sorties du module.
  const dossier = useEditeur((e) => e.document);
  const domotique = useMemo(
    () =>
      aAttribuer === 0
        ? null
        : placeDomotique(
            dossier,
            choisis.map((d) => d.place.noeudId),
          ),
    [aAttribuer, dossier, choisis],
  );
  const mettreDomotique = () => {
    vu.current = null;
    attribuerDomotiqueSelection();
    setAttributions((n) => n + 1);
    afficherMessage(
      tn(
        aAttribuer,
        '{n} symbole mis dans la domotique : boutons sur le bus, points derrière le module.',
        '{n} symboles mis dans la domotique : boutons sur le bus, points derrière le module.',
      ),
    );
  };
  const cibles = useMemo(
    () =>
      new Map([
        ...circuitsCibles.map((c) => [c.protectionId, { texte: t('Ajouter à {lettre}', { lettre: c.lettre }), court: c.lettre }] as const),
        ...differentielsCibles.map((x) => [x.id, { texte: t('Nouveau circuit sous {repere}', { repere: x.repere }), court: '+' }] as const),
      ]),
    [circuitsCibles, differentielsCibles],
  );

  const surNoeud = (id: string) => {
    const cible = cibleDuClic(racine, id);
    const differentiel = aAttribuer > 0 ? differentielsCibles.find((x) => x.id === id) : undefined;
    if (differentiel) {
      vu.current = null;
      const premier = choisis[0]?.place.noeudId;
      attribuerSelection(null, undefined, differentiel.id);
      setAttributions((n) => n + 1);
      const lettre = premier ? cibleDuClic(lireEtat().document.schema, premier)?.lettre : undefined;
      afficherMessage(
        tn(
          aAttribuer,
          '{n} symbole mis dans un nouveau circuit {lettre}, sous {repere}.',
          '{n} symboles mis dans un nouveau circuit {lettre}, sous {repere}.',
          { lettre: lettre ?? '', repere: differentiel.repere },
        ),
      );
      return;
    }
    if (aAttribuer > 0) {
      if (!cible) {
        afficherMessage(
          t(
            'Cliquez sur le disjoncteur d’un circuit, sur un point de la ligne à rejoindre, ou sur un différentiel pour un nouveau circuit.',
          ),
          'erreur',
        );
        return;
      }
      vu.current = null;
      attribuerSelection(cible.protection, cible.ligne);
      setAttributions((n) => n + 1);
      afficherMessage(
        tn(aAttribuer, '{n} symbole mis dans le circuit {lettre}.', '{n} symboles mis dans le circuit {lettre}.', {
          lettre: cible.lettre,
        }),
      );
      return;
    }
    if (!cible) {
      vu.current = null;
      selectionnerPlan([]);
      return;
    }
    // Point de domotique pas encore relié : choisi seul aussi, repéré « ? ».
    const numero = disposition.reperes.get(id)?.numero ?? (disposition.reperes.get(id)?.aRelier ? '?' : undefined);
    if (numero && id !== cible.protection) {
      // « Plusieurs » : le point s'ajoute aux points déjà choisis dans le schéma (ou s'en retire).
      if (multiple && enVue?.noeuds) {
        const noeuds = enVue.noeuds.includes(id) ? enVue.noeuds.filter((n) => n !== id) : [...enVue.noeuds, id];
        const ids = symboles.filter((d) => noeuds.includes(d.place.noeudId)).map((d) => d.place.id);
        vu.current = noeuds.length ? { noeuds, selection: ids } : null;
        selectionnerPlan(ids);
        afficherMessage(
          tn(noeuds.length, '{n} point choisi dans le schéma.', '{n} points choisis dans le schéma : glissez-en un, ils partent ensemble.'),
        );
        return;
      }
      const ids = symboles.filter((d) => d.place.noeudId === id).map((d) => d.place.id);
      vu.current = { noeuds: [id], selection: ids };
      selectionnerPlan(ids);
      afficherMessage(
        ids.length
          ? tn(
              ids.length,
              'Circuit {lettre}, point {numero} : {n} symbole sur cette page du plan.',
              'Circuit {lettre}, point {numero} : {n} symboles sur cette page du plan.',
              { lettre: cible.lettre, numero },
            )
          : t('Circuit {lettre}, point {numero} : pas sur cette page du plan.', { lettre: cible.lettre, numero }),
      );
      return;
    }
    const pos = trouver(racine, cible.protection);
    const branche = pos ? idsBranche(pos.noeud) : new Set<string>();
    const ids = symboles.filter((d) => branche.has(d.place.noeudId)).map((d) => d.place.id);
    vu.current = { protection: cible.protection, selection: ids };
    selectionnerPlan(ids);
    afficherMessage(
      ids.length
        ? tn(
            ids.length,
            'Circuit {lettre} : {n} symbole sur cette page du plan.',
            'Circuit {lettre} : {n} symboles sur cette page du plan.',
            {
              lettre: cible.lettre,
            },
          )
        : t('Circuit {lettre} : aucun symbole sur cette page du plan.', { lettre: cible.lettre }),
    );
  };

  // Symbole glissé jusqu'à un point orange : il y va, et on dit où il est maintenant.
  const groupeDe = (id: string) => (enVue?.noeuds && enVue.noeuds.length > 1 && enVue.noeuds.includes(id) ? enVue.noeuds : null);
  const deposer = (id: string, action: Parameters<typeof deplacerVers>[1]) => {
    const groupe = groupeDe(id);
    if (groupe) {
      const premier = racinesGroupe(racine, groupe)[0];
      if (!premier || !deplacerGroupeVers(groupe, action)) return;
      vu.current = null;
      selectionnerPlan([]);
      const repere = disposer(lireEtat().document.schema, { nomsCircuits, coffret }).reperes.get(premier);
      afficherMessage(
        repere?.circuit
          ? tn(groupe.length, '{n} point déplacé dans le circuit {circuit}.', '{n} points déplacés dans le circuit {circuit}.', {
              circuit: repere.circuit,
            })
          : t('Déplacé.'),
      );
      return;
    }
    if (!deplacerVers(id, action)) return;
    const r = lireEtat().document.schema;
    const repere = disposer(r, { nomsCircuits, coffret }).reperes.get(id);
    afficherMessage(
      repere?.circuit && repere.numero
        ? t('Déplacé : circuit {circuit}, point {numero}.', { circuit: repere.circuit, numero: repere.numero })
        : repere?.circuit
          ? t('Déplacé dans le circuit {circuit}.', { circuit: repere.circuit })
          : t('Déplacé.'),
    );
  };

  // Clic sur le fond du schéma : plus rien de choisi, même si le choix vient du plan (demande du
  // 24/11/2026 : après une liaison, les disjoncteurs restaient marqués en orange et aucun clic
  // dans le schéma ne les enlevait).
  const surFond = () => {
    if (!enVue && !selection.length) return;
    vu.current = null;
    selectionnerPlan([]);
  };

  return (
    <section ref={zone} className="zone-schema schema-a-cote" aria-label={t('Schéma unifilaire')}>
      <div className={`entete-a-cote${aAttribuer > 0 ? ' a-attribuer' : ''}`}>
        <div className="aide-a-cote-bloc">
          <p className="aide-a-cote" title={aAttribuer > 0 ? undefined : t('Un clic sur un disjoncteur montre ses points sur le plan.')}>
            {aAttribuer > 0
              ? tn(
                  aAttribuer,
                  '{n} symbole choisi sur le plan : cliquez sur le disjoncteur de son circuit (ou sur un point de la ligne à rejoindre), ou sur un différentiel pour un nouveau circuit.',
                  '{n} symboles choisis sur le plan : cliquez sur le disjoncteur de leur circuit (ou sur un point de la ligne à rejoindre), ou sur un différentiel pour un nouveau circuit.',
                )
              : t(
                  'Choisissez des symboles sur le plan, puis cliquez sur le disjoncteur de leur circuit. Glissez un symbole du schéma pour le changer de place.',
                )}
          </p>
          {circuitsCibles.length > 0 && (
            <div className="ajouter-a" role="group" aria-label={t('Ajouter au circuit')}>
              <span>{t('Ajouter à :')}</span>
              {circuitsCibles.map((c) => (
                <button
                  key={c.protectionId}
                  type="button"
                  aria-label={t('Ajouter à {lettre}', { lettre: c.lettre })}
                  onClick={() => surNoeud(c.protectionId)}
                >
                  {c.lettre}
                </button>
              ))}
            </div>
          )}
          {differentielsCibles.length > 0 && (
            <div className="ajouter-a" role="group" aria-label={t('Nouveau circuit sous')}>
              <span>{t('Nouveau circuit sous :')}</span>
              {differentielsCibles.map((x) => (
                <button
                  key={x.id}
                  type="button"
                  aria-label={t('Nouveau circuit sous {repere}', { repere: x.repere })}
                  title={t('Différentiel {sensibilite} mA', { sensibilite: x.sensibilite })}
                  onClick={() => surNoeud(x.id)}
                >
                  {x.repere}
                </button>
              ))}
            </div>
          )}
          {domotique && (
            <div className="ajouter-a" role="group" aria-label={t('Domotique')}>
              <button
                type="button"
                title={t('Les boutons-poussoirs vont sur le bus, les points derrière les sorties du module')}
                onClick={mettreDomotique}
              >
                {t('Mettre dans la domotique (circuits {sorties} et {bus})', {
                  sorties: domotique.circuits.sorties.lettre,
                  bus: domotique.circuits.bus.lettre,
                })}
              </button>
            </div>
          )}
          <RelierAdresse compact />
          <RelierCommande compact />
          <CircuitLampesDomotique compact />
        </div>
        {/* Comme le plan : « Tout voir » à côté du zoom (demande du 16/11/2026). */}
        <div className="zoom-a-cote">
          <button
            type="button"
            className="icone"
            aria-label={t('Tout voir')}
            title={t('Voir tout le schéma')}
            onClick={() => commandes.current?.ajuster()}
          >
            <Maximize size={18} />
          </button>
          <ZoomCurseur abonner={abonnerEchelle} zoomer={(f) => commandes.current?.zoomer(f)} />
        </div>
      </div>
      {coffrets.length > 1 && <OngletsCoffrets coffrets={coffrets} actif={coffret} />}
      <Canevas
        disposition={disposition}
        selectionnes={selectionnes}
        placesOutil={null}
        outilCompose={false}
        exclus={AUCUN}
        brancheLibre={false}
        cleCadrage={`${ouvertures}/${coffret}/a-cote/${nombreNoeuds}/${attributions}`}
        nomDe={(id) => {
          const pos = trouver(racine, id);
          return pos ? nomPrecis(pos.noeud) : '';
        }}
        cibles={cibles}
        surNoeud={surNoeud}
        surEmplacement={rien}
        surValeur={(noeud, cle, x, y) => cle === 'lettreFixe' && setValeur({ noeud, cle, x, y })}
        surFond={surFond}
        surMenu={rien}
        surEchelle={surEchelle}
        glissement={{
          prendre: (id) => {
            const groupe = groupeDe(id);
            return groupe ? priseGroupe(racine, groupe) : priseDe(racine, id);
          },
          surSymbole: (id, sous, points) => depotSur(racine, id, sous, points),
          deposer: (id, e) => deposer(id, e.action),
          sansMenu: true,
        }}
        commandes={(c) => {
          commandes.current = c;
        }}
      />
      {valeur && <EditeurValeur key={`${valeur.noeud}.${valeur.cle}`} ouverte={valeur} racine={racine} fermer={() => setValeur(null)} />}
      <SchemaFlottantDomotique dansCote />
    </section>
  );
}
