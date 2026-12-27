// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Onglet RGIE (demande de l'auteur du 13/12/2026 : « un onglet avec les livres RGIE qu'on pourra
// consulter tout le temps », Livre 1 seulement). Les pages du PDF officiel du SPF Économie, telles
// quelles (figures et tableaux compris), avec à gauche le sommaire et la recherche. Tout est dans le
// programme : marche sans Internet. Les articles cités par la vérification y mènent d'un clic.

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  ArrowLeft,
  BookText,
  ChevronRight,
  MessageCircleQuestion,
  MoveHorizontal,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { BarreBoutons, GrosBouton, Groupe } from './BarreBoutons';
import { changerOnglet } from './etat';
import { GrandeIa } from './GrandeIa';
import { RGIE } from '../config/produit';
import { LANGUES, t, tn, useLangue, type Langue } from '../langues';
import {
  chargerIndexRgie,
  chargerPdfRgie,
  chercherRgie,
  langueRgie,
  LANGUES_RGIE,
  TEXTES_RGIE,
  normaliser,
  titreDeArticle,
  titreDePage,
  type DocumentRgie,
  type IndexRgie,
  type TitreRgie,
} from '../rgie/livre';
import { articleTape, type Fiche } from '../rgie/ia';
import { reponseCalibre } from '../rgie/calibre';
import type { ReponseLue } from '../rgie/ia-chargement';

const CLE_VOLET = 'unipos-plan.volet-rgie';
const ZOOMS = [0.5, 0.67, 0.8, 1, 1.25, 1.5, 2, 2.5, 3];

// Gardés d'une ouverture de l'onglet à l'autre (le programme reste ouvert).
/** Endroit lu, gardé d'une ouverture à l'autre : page, et titre pour le retrouver dans une autre langue. */
let gardee: { langue: Langue; page: number; titre?: string } = { langue: 'fr', page: 1 };
let zoomGarde = 1;
let rechercheGardee = '';
let questionGardee = '';
/** Langue du texte choisie dans l'onglet (sinon celle du programme). */
let texteChoisi: Langue | null = null;
let cibleEnAttente: { article: string } | null = null;
let venuDeLaVerification = false;
const tiroirsOuverts = new Set<string>();

/** Ouvre l'onglet RGIE à l'article cité (« 5.3.5.2 b », « 4.4.1.4 (tableau 4.11) »…). */
export function ouvrirArticleRgie(article: string): void {
  cibleEnAttente = { article };
  venuDeLaVerification = true;
  changerOnglet('rgie');
}

interface Cible {
  page: number;
  titre?: TitreRgie;
  /** Pour revenir au même endroit à chaque demande, même deux fois de suite. */
  fois: number;
}

interface Noeud {
  titre: TitreRgie;
  enfants: Noeud[];
}

function arbre(titres: readonly TitreRgie[]): Noeud[] {
  const racines: Noeud[] = [];
  const pile: Noeud[] = [];
  for (const x of titres) {
    if (x.v > 3) continue;
    const n: Noeud = { titre: x, enfants: [] };
    while (pile.length && pile[pile.length - 1]!.titre.v >= x.v) pile.pop();
    (pile.length ? pile[pile.length - 1]!.enfants : racines).push(n);
    pile.push(n);
  }
  return racines;
}

/** Numéros des titres qui contiennent celui-ci (4, 4.2, 4.2.3 pour 4.2.3.3). */
function parents(numero: string): string[] {
  const morceaux = numero.split('.');
  return morceaux.slice(1).map((_, i) => morceaux.slice(0, i + 1).join('.'));
}

export function OngletRgie() {
  const langue = useLangue();
  const [choisi, choisirTexte] = useState<Langue | null>(texteChoisi);
  const lr = langueRgie(choisi ?? langue);
  const texte = TEXTES_RGIE[lr];
  const [ix, setIx] = useState<IndexRgie | null>(null);
  const [doc, setDoc] = useState<DocumentRgie | null>(null);
  const [erreur, setErreur] = useState(false);
  const [voletFerme, setVoletFerme] = useState(() => localStorage.getItem(CLE_VOLET) === '1');
  const [zoom, setZoom] = useState(zoomGarde);
  const [recherche, setRecherche] = useState(rechercheGardee);
  // Question au RGIE (IA locale) : la question, puis la réponse et le sujet choisi parmi ceux proposés.
  const [question, setQuestion] = useState(questionGardee);
  const [reponse, setReponse] = useState<ReponseLue | null>(null);
  const [fiche, setFiche] = useState<Fiche | null>(null);
  const [iaEnCours, setIaEnCours] = useState(false);
  const [iaErreur, setIaErreur] = useState(false);
  const [cible, setCible] = useState<Cible | null>(null);
  const [pageVue, setPageVue] = useState(gardee.page);
  const [, setOuverts] = useState(0);
  // Arrivé par un article de la vérification : un bouton y ramène.
  const [retour] = useState(() => {
    const r = venuDeLaVerification;
    venuDeLaVerification = false;
    return r;
  });

  const garderTitre = useRef<string | null>(null);
  useEffect(() => {
    let fini = false;
    setErreur(false);
    setIx(null);
    setDoc(null);
    Promise.all([chargerIndexRgie(lr), chargerPdfRgie(lr)])
      .then(([i, d]) => {
        if (fini) return;
        setIx(i);
        setDoc(d);
      })
      .catch(() => !fini && setErreur(true));
    return () => {
      fini = true;
    };
  }, [lr]);

  // Arrivée depuis la vérification : l'article cité, ses parents ouverts dans le sommaire.
  useEffect(() => {
    if (!ix) return;
    const attente = cibleEnAttente;
    cibleEnAttente = null;
    if (attente) {
      const titre = titreDeArticle(ix.titres, attente.article);
      if (titre) {
        aller(titre.p, titre);
        return;
      }
    }
    // Même titre qu'avant un changement de langue du texte, sinon la page gardée.
    const numero = garderTitre.current ?? (gardee.langue !== ix.langue ? gardee.titre : undefined);
    garderTitre.current = null;
    const titre = numero ? ix.titres.find((x) => x.n === numero) : undefined;
    if (titre) aller(titre.p);
    else aller(gardee.langue === ix.langue ? gardee.page : 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ix]);

  const fois = useRef(0);
  function aller(page: number, titre?: TitreRgie) {
    if (titre) for (const p of [...parents(titre.n), titre.n]) tiroirsOuverts.add(p);
    setOuverts((n) => n + 1);
    setCible({ page, titre, fois: ++fois.current });
  }

  function changerZoom(z: number) {
    zoomGarde = z;
    setZoom(z);
  }

  function fermerVolet(ferme: boolean) {
    localStorage.setItem(CLE_VOLET, ferme ? '1' : '0');
    setVoletFerme(ferme);
  }

  const racines = useMemo(() => (ix ? arbre(ix.titres) : []), [ix]);
  const resultat = useMemo(() => (ix ? chercherRgie(ix, recherche) : null), [ix, recherche]);
  async function demander() {
    const q = question.trim();
    if (!ix || q.length < 3 || iaEnCours) return;
    // Un numéro d'article tapé tel quel : l'article, sans l'IA.
    const article = articleTape(ix, q);
    if (article) {
      setReponse(null);
      setIaErreur(false);
      aller(article.p, article);
      return;
    }
    setIaEnCours(true);
    setIaErreur(false);
    try {
      const { poserQuestion } = await import('../rgie/ia-chargement');
      const r = await poserQuestion(ix, q);
      setReponse(r);
      montrerFiche(r.genre === 'sure' ? r.fiches[0]!.fiche : null);
    } catch (e) {
      console.warn('IA du RGIE :', e);
      setIaErreur(true);
      setReponse(null);
    } finally {
      setIaEnCours(false);
    }
  }
  /** Montre une réponse préparée, et son premier article dans les pages. */
  function montrerFiche(f: Fiche | null) {
    setFiche(f);
    const c = f?.c[0];
    if (c && ix) aller(c.p, titreDeCitation(ix, c));
  }
  const reponseVue = reponse && ix && reponse.langue === ix.langue ? reponse : null;
  // Plusieurs articles sur la même page : celui qu'on a demandé, pas le dernier de la page (18/12/2026).
  const demande = cible?.titre && cible.titre.v <= 3 && cible.titre.p === pageVue ? cible.titre : undefined;
  const titreVu = demande ?? (ix ? titreDePage(ix.titres, pageVue) : undefined);
  const iz = ZOOMS.indexOf(zoom);

  return (
    <div className="onglet-avec-barre">
      <BarreBoutons nom={t('RGIE')}>
        {retour && (
          <Groupe>
            <GrosBouton
              icone={ArrowLeft}
              texte={t('Retour')}
              titre={t('Revenir à la vérification du schéma')}
              onClick={() => changerOnglet('schema')}
            />
          </Groupe>
        )}
        <Groupe>
          <GrosBouton
            icone={voletFerme ? PanelLeftOpen : PanelLeftClose}
            texte={t('Sommaire')}
            titre={voletFerme ? t('Ouvrir le sommaire et la recherche') : t('Fermer le sommaire et la recherche')}
            actif={!voletFerme}
            onClick={() => fermerVolet(!voletFerme)}
          />
        </Groupe>
        <Groupe>
          <GrosBouton
            icone={ZoomOut}
            texte={t('Plus petit')}
            titre={t('Pages plus petites')}
            desactive={iz <= 0}
            onClick={() => changerZoom(ZOOMS[Math.max(0, iz - 1)]!)}
          />
          <GrosBouton
            icone={ZoomIn}
            texte={t('Plus grand')}
            titre={t('Pages plus grandes')}
            desactive={iz >= ZOOMS.length - 1}
            onClick={() => changerZoom(ZOOMS[Math.min(ZOOMS.length - 1, iz + 1)]!)}
          />
          <GrosBouton
            icone={MoveHorizontal}
            texte={t('Largeur')}
            titre={t('Pages à la largeur de la fenêtre')}
            actif={zoom === 1}
            onClick={() => changerZoom(1)}
          />
        </Groupe>
      </BarreBoutons>
      <div className={`onglet-rgie${voletFerme ? ' volet-ferme' : ''}`}>
        {voletFerme ? (
          <button
            type="button"
            className="metre-volet-ouvrir"
            aria-label={t('Ouvrir le sommaire et la recherche')}
            title={t('Ouvrir le sommaire et la recherche')}
            onClick={() => fermerVolet(false)}
          >
            <PanelLeftOpen size={18} />
            <span>{t('Sommaire')}</span>
          </button>
        ) : (
          <aside className="imprimer-options rgie-volet" aria-label={t('Sommaire et recherche')}>
            <div className="rgie-recherche">
              <Search size={16} aria-hidden />
              <input
                type="search"
                value={recherche}
                placeholder={t('Chercher dans le RGIE')}
                aria-label={t('Chercher dans le RGIE')}
                onChange={(e) => {
                  rechercheGardee = e.target.value;
                  setRecherche(e.target.value);
                }}
              />
              {recherche && (
                <button
                  type="button"
                  className="icone"
                  aria-label={t('Effacer la recherche')}
                  title={t('Effacer la recherche')}
                  onClick={() => {
                    rechercheGardee = '';
                    setRecherche('');
                  }}
                >
                  <X size={16} />
                </button>
              )}
              <button
                type="button"
                className="icone"
                aria-label={t('Fermer le sommaire et la recherche')}
                title={t('Fermer le sommaire et la recherche')}
                onClick={() => fermerVolet(true)}
              >
                <PanelLeftClose size={18} />
              </button>
            </div>
            <form
              className="rgie-question"
              onSubmit={(e) => {
                e.preventDefault();
                void demander();
              }}
            >
              <MessageCircleQuestion size={16} aria-hidden />
              <input
                type="search"
                enterKeyHint="search"
                value={question}
                maxLength={300}
                placeholder={t('Poser une question au RGIE')}
                aria-label={t('Poser une question au RGIE')}
                onChange={(e) => {
                  questionGardee = e.target.value;
                  setQuestion(e.target.value);
                  if (!e.target.value) {
                    setReponse(null);
                    setIaErreur(false);
                  }
                }}
              />
              <button type="submit" className="bouton" disabled={!ix || question.trim().length < 3 || iaEnCours}>
                {t('Demander')}
              </button>
            </form>
            <GrandeIa />
            {/* IA en panne : le dire, sans cacher la recherche par mots ni le sommaire. */}
            {iaErreur && !iaEnCours && (
              <p className="message-erreur" role="alert">
                {t('L’IA n’a pas pu démarrer sur cet appareil. La recherche par mots, au-dessus, reste possible.')}
              </p>
            )}
            {!ix ? null : iaEnCours ? (
              <p className="aide rgie-ia-attente" role="status">
                {t('L’IA lit le RGIE… (la première question prend quelques secondes)')}
              </p>
            ) : reponseVue ? (
              <Reponse
                ix={ix}
                reponse={reponseVue}
                fiche={fiche}
                choisir={montrerFiche}
                aller={aller}
                fermer={() => {
                  setReponse(null);
                  questionGardee = '';
                  setQuestion('');
                }}
              />
            ) : resultat && recherche.trim().length >= 2 ? (
              <Trouvailles resultat={resultat} aller={aller} />
            ) : (
              <nav className="rgie-sommaire" aria-label={t('Sommaire')}>
                {racines.map((n) => (
                  <Branche key={n.titre.n} noeud={n} aller={aller} actif={titreVu} />
                ))}
              </nav>
            )}
          </aside>
        )}
        <div className="rgie-lecture">
          <p className="aide rgie-version">
            <label className="rgie-langue">
              {t('Texte :')}{' '}
              <select
                value={lr}
                onChange={(e) => {
                  const l = e.target.value as Langue;
                  // Le même titre reste à l'écran dans l'autre langue (les pages ne tombent pas pareil).
                  if (ix) garderTitre.current = titreVu?.n ?? null;
                  texteChoisi = l === langue ? null : l;
                  choisirTexte(texteChoisi);
                }}
              >
                {LANGUES.filter((l) => LANGUES_RGIE.includes(l.id)).map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.nom}
                  </option>
                ))}
              </select>
            </label>{' '}
            {t('RGIE Livre 1, version {version} (arrêté royal du {arrete}, en vigueur depuis le {vigueur}).', {
              version: texte.version,
              arrete: texte.arrete,
              vigueur: texte.vigueur,
            })}{' '}
            {t('Texte officiel du SPF Économie, tel quel. Seule la publication au Moniteur belge fait foi.')}
          </p>
          {texte.version !== RGIE.version && (
            <p className="rgie-ancienne" role="note">
              {t(
                'Attention : cette traduction officielle est la version {version}. La version {actuelle}, en vigueur depuis le {vigueur}, n’existe encore qu’en français et en néerlandais. En cas de doute, lisez le texte français ou néerlandais (choix « Texte » ci-dessus).',
                { version: texte.version, actuelle: RGIE.version, vigueur: RGIE.vigueur },
              )}
            </p>
          )}
          {erreur ? (
            <p className="message-erreur">{t('Le texte du RGIE n’a pas pu être ouvert.')}</p>
          ) : !ix || !doc ? (
            <p className="aide rgie-chargement">{t('Ouverture du RGIE…')}</p>
          ) : (
            <>
              {titreVu && (
                <p className="rgie-ou">
                  {titreVu.n} {titreVu.t}
                </p>
              )}
              <Pages
                key={ix.langue}
                doc={doc}
                zoom={zoom}
                cible={cible}
                recherche={resultat && resultat.total ? recherche : ''}
                surPage={(p) => {
                  gardee = { langue: ix.langue, page: p, titre: titreDePage(ix.titres, p)?.n };
                  setPageVue(p);
                }}
              />
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function Branche({ noeud, aller, actif }: { noeud: Noeud; aller: (p: number, x?: TitreRgie) => void; actif?: TitreRgie }) {
  const { titre, enfants } = noeud;
  const estActif = actif?.n === titre.n;
  const libelle: ReactNode = (
    <>
      <span className="rgie-numero">{titre.n}</span> {titre.t}
    </>
  );
  if (!enfants.length) {
    return (
      <button type="button" className={`rgie-titre niveau-${titre.v}${estActif ? ' actif' : ''}`} onClick={() => aller(titre.p, titre)}>
        {libelle}
      </button>
    );
  }
  return (
    <details
      className={`rgie-branche niveau-${titre.v}`}
      open={tiroirsOuverts.has(titre.n)}
      onToggle={(e) => {
        if ((e.currentTarget as HTMLDetailsElement).open) tiroirsOuverts.add(titre.n);
        else tiroirsOuverts.delete(titre.n);
      }}
    >
      <summary className={estActif ? 'actif' : undefined} onClick={() => aller(titre.p, titre)}>
        <ChevronRight className="tiroir-metre-fleche" size={16} aria-hidden />
        <span>{libelle}</span>
      </summary>
      <div className="rgie-enfants">
        {enfants.map((n) => (
          <Branche key={n.titre.n} noeud={n} aller={aller} actif={actif} />
        ))}
      </div>
    </details>
  );
}

/** Titre d'un article cité, seulement s'il commence sur la page de la citation (sinon la page suffit). */
function titreDeCitation(ix: IndexRgie, c: { n: string; p: number }): TitreRgie | undefined {
  return ix.titres.find((x) => x.n === c.n && x.p === c.p);
}

/** Titre d'une réponse préparée : sa première façon de demander. */
const sujet = (f: Fiche): string => f.q[0]!.charAt(0).toUpperCase() + f.q[0]!.slice(1);

/**
 * Réponse à une question : la phrase préparée et vérifiée (jamais écrite par l'IA), le texte officiel qui la
 * prouve, puis les sujets et les articles proches. Pas sûr d'avoir compris : les sujets possibles, à choisir.
 */
function Reponse({
  ix,
  reponse,
  fiche,
  choisir,
  aller,
  fermer,
}: {
  ix: IndexRgie;
  reponse: ReponseLue;
  fiche: Fiche | null;
  choisir: (f: Fiche) => void;
  aller: (p: number, x?: TitreRgie) => void;
  fermer: () => void;
}) {
  const { genre, langue, question, passages } = reponse;
  const autres = reponse.fiches.map((x) => x.fiche).filter((f) => f !== fiche);
  const calcul = fiche?.calibre ? reponseCalibre(langue, question) : [];
  const articles = passages.map((x, i) => (
    <button
      key={i}
      type="button"
      className="rgie-trouve"
      lang={langue}
      onClick={() => aller(x.page, x.page === x.titre.p ? x.titre : undefined)}
    >
      <strong>
        {x.titre.n} {x.titre.t}
      </strong>
      {x.lignes.slice(Math.max(0, x.phrase - 1), x.phrase + 2).map((l) => (
        <span key={l} className={l === x.lignes[x.phrase] ? 'rgie-phrase' : undefined}>
          {l}
        </span>
      ))}
    </button>
  ));
  return (
    <div className="rgie-trouves rgie-reponses" data-modele={reponse.modele}>
      <p className="aide">
        <button type="button" className="lien" onClick={fermer}>
          {t('Revenir au sommaire')}
        </button>
      </p>
      <p className="rgie-question-posee">{question}</p>
      {fiche ? (
        <section className="rgie-reponse" aria-live="polite">
          <h3>{t('D’après le RGIE')}</h3>
          {/* Le sujet compris : une question mal comprise se voit tout de suite. */}
          <p className="rgie-sujet-compris" lang={langue}>
            {sujet(fiche)}
          </p>
          <div lang={langue}>
            {calcul.map((x) => (
              <p key={x} className="rgie-reponse-phrase">
                {x}
              </p>
            ))}
            <p className={calcul.length ? undefined : 'rgie-reponse-phrase'}>{fiche.r}</p>
          </div>
          <h4>{t('Texte officiel')}</h4>
          {fiche.c.map((c) => (
            <button
              key={`${c.n} ${c.d}`}
              type="button"
              className="rgie-trouve rgie-citation"
              title={t('Voir la page {n} du RGIE', { n: c.p })}
              onClick={() => aller(c.p, titreDeCitation(ix, c))}
            >
              <strong>{c.tableau ? t('Tableau {n}, article {a}', { n: c.tableau, a: c.n }) : t('Article {a}', { a: c.n })}</strong>
              {c.t.map((x, i) => (
                <span key={i} lang={langue}>
                  {x}
                </span>
              ))}
            </button>
          ))}
        </section>
      ) : (
        <p role="status">
          {genre === 'hors'
            ? t('Le RGIE ne donne ni prix ni marque : il ne répond pas à cette question.')
            : genre === 'choix'
              ? t('Votre question parle peut-être d’un de ces sujets :')
              : t('Pas de réponse toute prête à cette question. Voici ce qui s’en approche le plus dans le RGIE, à lire :')}
        </p>
      )}
      {fiche && autres.length > 0 && <h4>{t('Sujets proches')}</h4>}
      {autres.map((f) => (
        <button key={f.id} type="button" className="rgie-trouve rgie-sujet" lang={langue} onClick={() => choisir(f)}>
          {sujet(f)}
        </button>
      ))}
      {articles.length > 0 &&
        (fiche || genre === 'choix' ? (
          <details className="rgie-autres">
            <summary>{t('Autres articles du RGIE qui en parlent')}</summary>
            <div className="rgie-trouves">{articles}</div>
          </details>
        ) : (
          articles
        ))}
    </div>
  );
}

function Trouvailles({ resultat, aller }: { resultat: ReturnType<typeof chercherRgie>; aller: (p: number, x?: TitreRgie) => void }) {
  const { trouves, total } = resultat;
  return (
    <div className="rgie-trouves">
      <p className="aide">
        {total === 0
          ? t('Rien trouvé.')
          : total > trouves.length
            ? t('{n} endroits trouvés, les {m} premiers :', { n: total, m: trouves.length })
            : tn(total, '{n} endroit trouvé :', '{n} endroits trouvés :', { n: total })}
      </p>
      {trouves.map((x, i) => (
        <button key={i} type="button" className="rgie-trouve" onClick={() => aller(x.page)}>
          {x.titre && (
            <strong>
              {x.titre.n} {x.titre.t}
            </strong>
          )}
          <span>
            {x.avant}
            <mark>{x.mot}</mark>
            {x.apres}
          </span>
        </button>
      ))}
    </div>
  );
}

interface TaillePage {
  l: number;
  h: number;
}

function Pages({
  doc,
  zoom,
  cible,
  recherche,
  surPage,
}: {
  doc: DocumentRgie;
  zoom: number;
  cible: Cible | null;
  recherche: string;
  surPage: (p: number) => void;
}) {
  const zone = useRef<HTMLDivElement>(null);
  const [largeurZone, setLargeurZone] = useState(0);
  const [base, setBase] = useState<TaillePage | null>(null);
  const [tailles, setTailles] = useState<Record<number, TaillePage>>({});
  const [visibles, setVisibles] = useState<Set<number>>(new Set());

  // Taille de la 1re page : taille d'attente de toutes les autres.
  useEffect(() => {
    void doc.getPage(1).then((p) => {
      const v = p.getViewport({ scale: 1 });
      setBase({ l: v.width, h: v.height });
    });
  }, [doc]);

  useEffect(() => {
    const el = zone.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setLargeurZone(el.clientWidth));
    ro.observe(el);
    setLargeurZone(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  // Largeur d'une page à 100 % : celle de la fenêtre, jamais plus de 1100 points (lisible sur grand écran).
  const largeur = Math.max(200, Math.round(Math.min(Math.max(largeurZone - 32, 200), 1100) * zoom));
  const echelle = base ? largeur / base.l : 1;

  // Pages proches de l'écran : dessinées ; les autres vidées (mémoire des tablettes).
  useEffect(() => {
    const el = zone.current;
    if (!el || !base) return;
    const io = new IntersectionObserver(
      (entrees) => {
        setVisibles((avant) => {
          const s = new Set(avant);
          for (const e of entrees) {
            const n = Number((e.target as HTMLElement).dataset.page);
            if (e.isIntersecting) s.add(n);
            else s.delete(n);
          }
          return s;
        });
      },
      { root: el, rootMargin: '800px 0px' },
    );
    el.querySelectorAll<HTMLElement>('.rgie-page').forEach((p) => io.observe(p));
    return () => io.disconnect();
  }, [base, doc]);

  // Page en vue (celle qui passe au tiers haut de la zone).
  useEffect(() => {
    const el = zone.current;
    if (!el) return;
    let attente = 0;
    const sur = () => {
      cancelAnimationFrame(attente);
      attente = requestAnimationFrame(() => {
        const haut = el.getBoundingClientRect().top + el.clientHeight / 3;
        for (const p of el.querySelectorAll<HTMLElement>('.rgie-page')) {
          const r = p.getBoundingClientRect();
          if (r.bottom >= haut) {
            surPage(Number(p.dataset.page));
            break;
          }
        }
      });
    };
    el.addEventListener('scroll', sur, { passive: true });
    return () => {
      el.removeEventListener('scroll', sur);
      cancelAnimationFrame(attente);
    };
  }, [surPage]);

  // Aller à la page visée, puis au titre sur la page quand on l'y trouve.
  useEffect(() => {
    const el = zone.current;
    if (!el || !cible || !base) return;
    const page = el.querySelector<HTMLElement>(`.rgie-page[data-page="${cible.page}"]`);
    if (!page) return;
    el.scrollTop = page.offsetTop - 8;
    pageAvant.current = cible.page;
    const titre = cible.titre;
    if (!titre) return;
    let fini = false;
    void (async () => {
      const p = await doc.getPage(cible.page);
      const v = p.getViewport({ scale: echelle });
      const tc = await p.getTextContent();
      const y = positionTitre(tc.items, titre, v);
      if (fini || y === null) return;
      el.scrollTop = page.offsetTop + Math.max(0, y - 40);
    })();
    return () => {
      fini = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cible, base]);

  // Garder la même page en vue quand la taille change (zoom, fenêtre).
  const pageAvant = useRef(1);
  useEffect(() => {
    const el = zone.current;
    if (!el) return;
    const page = el.querySelector<HTMLElement>(`.rgie-page[data-page="${pageAvant.current}"]`);
    if (page) el.scrollTop = page.offsetTop - 8;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [largeur]);

  const nombre = doc.numPages;
  return (
    <div
      className="rgie-pages"
      ref={zone}
      onScroll={(e) => {
        const el = e.currentTarget;
        const haut = el.scrollTop + 8;
        for (const p of el.querySelectorAll<HTMLElement>('.rgie-page')) {
          if (p.offsetTop + p.offsetHeight > haut) {
            pageAvant.current = Number(p.dataset.page);
            break;
          }
        }
      }}
    >
      {base &&
        Array.from({ length: nombre }, (_, i) => i + 1).map((n) => {
          const taille = tailles[n] ?? base;
          return (
            <Page
              key={n}
              doc={doc}
              numero={n}
              largeur={largeur}
              hauteur={Math.round((largeur * taille.h) / taille.l)}
              visible={visibles.has(n)}
              recherche={recherche}
              titre={cible?.page === n ? cible.titre : undefined}
              surTaille={(tp) => (tp.l !== taille.l || tp.h !== taille.h) && setTailles((avant) => ({ ...avant, [n]: tp }))}
            />
          );
        })}
    </div>
  );
}

type ElementTexte = { str?: string; transform?: number[]; width?: number; height?: number };
type Vue = { convertToViewportPoint: (x: number, y: number) => number[]; scale: number };

/** Hauteur (en points de l'écran) du titre sur sa page : la ligne qui commence par son numéro. */
function positionTitre(items: readonly unknown[], titre: TitreRgie, v: Vue): number | null {
  const elements = items as ElementTexte[];
  const debut = normaliser(titre.d).replace(/\s/g, '');
  // Lignes reconstituées : morceaux de même hauteur mis bout à bout.
  const lignes = new Map<number, { y: number; texte: string }>();
  for (const e of elements) {
    if (!e.str || !e.transform) continue;
    const y = Math.round(e.transform[5]!);
    const l = lignes.get(y) ?? { y: e.transform[5]!, texte: '' };
    l.texte += e.str;
    lignes.set(y, l);
  }
  for (const l of [...lignes.values()].sort((a, b) => b.y - a.y)) {
    const plat = normaliser(l.texte).replace(/\s/g, '');
    if (plat && (plat.startsWith(debut.slice(0, 24)) || debut.startsWith(plat.slice(0, 24)))) {
      return v.convertToViewportPoint(0, l.y)[1]! - 14 * v.scale;
    }
  }
  return null;
}

function Page({
  doc,
  numero,
  largeur,
  hauteur,
  visible,
  recherche,
  titre,
  surTaille,
}: {
  doc: DocumentRgie;
  numero: number;
  largeur: number;
  hauteur: number;
  visible: boolean;
  recherche: string;
  titre?: TitreRgie;
  surTaille: (t: TaillePage) => void;
}) {
  const toile = useRef<HTMLCanvasElement>(null);
  const [dessinee, setDessinee] = useState(false);
  const [marques, setMarques] = useState<{ x: number; y: number; l: number; h: number; titre?: boolean }[]>([]);

  // Dessin de la page (seulement près de l'écran ; loin, l'image est libérée).
  useEffect(() => {
    const c = toile.current;
    if (!c) return;
    setDessinee(false);
    if (!visible) {
      c.width = 0;
      c.height = 0;
      return;
    }
    let fini = false;
    let tache: { cancel: () => void; promise: Promise<void> } | null = null;
    void (async () => {
      const p = await doc.getPage(numero);
      if (fini) return;
      const base = p.getViewport({ scale: 1 });
      surTaille({ l: base.width, h: base.height });
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      const v = p.getViewport({ scale: (largeur / base.width) * ratio });
      c.width = Math.round(v.width);
      c.height = Math.round(v.height);
      tache = p.render({ canvas: c, viewport: v, background: '#ffffff' });
      try {
        await tache.promise;
        if (!fini) setDessinee(true);
      } catch {
        // dessin annulé (zoom changé, page sortie de l'écran)
      }
    })();
    return () => {
      fini = true;
      tache?.cancel();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc, numero, largeur, visible]);

  // Mots cherchés surlignés, titre visé marqué.
  useEffect(() => {
    const cherche = normaliser(recherche.trim());
    if (!dessinee || (cherche.length < 2 && !titre)) {
      setMarques([]);
      return;
    }
    let fini = false;
    void (async () => {
      const p = await doc.getPage(numero);
      const vue = p.getViewport({ scale: largeur / p.getViewport({ scale: 1 }).width });
      const tc = await p.getTextContent();
      if (fini) return;
      const m: typeof marques = [];
      if (cherche.length >= 2) {
        for (const e of tc.items as ElementTexte[]) {
          if (!e.str || !e.transform || !normaliser(e.str).includes(cherche)) continue;
          const [x, y] = vue.convertToViewportPoint(e.transform[4]!, e.transform[5]!);
          const h = Math.hypot(e.transform[2]!, e.transform[3]!) * vue.scale;
          m.push({ x: x!, y: y! - h, l: (e.width ?? 0) * vue.scale, h: h * 1.25 });
        }
      }
      if (titre) {
        const y = positionTitre(tc.items, titre, vue);
        if (y !== null) m.push({ x: 0, y, l: largeur, h: 22 * vue.scale, titre: true });
      }
      setMarques(m);
    })();
    return () => {
      fini = true;
    };
  }, [doc, numero, largeur, dessinee, recherche, titre]);

  return (
    <div className="rgie-page" data-page={numero} style={{ width: largeur, height: hauteur }}>
      <canvas ref={toile} style={{ width: largeur, height: hauteur }} aria-label={t('Page {n}', { n: numero })} />
      {marques.map((m, i) => (
        <span key={i} className={m.titre ? 'rgie-marque-titre' : 'rgie-marque'} style={{ left: m.x, top: m.y, width: m.l, height: m.h }} />
      ))}
    </div>
  );
}

/** Lien vers l'article dans l'onglet RGIE (remarques de la vérification). */
export function LienArticleRgie({ article, children }: { article: string; children: ReactNode }) {
  return (
    <button
      type="button"
      className="lien-article-rgie"
      title={t('Lire l’article {article} dans l’onglet RGIE', { article })}
      onClick={() => ouvrirArticleRgie(article)}
    >
      <BookText size={13} aria-hidden /> {children}
    </button>
  );
}
