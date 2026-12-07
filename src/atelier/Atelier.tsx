// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// pas-traduire-fichier : textes laissés en français (voir src/langues/index.ts).
//
// Atelier des symboles : affiche tous les symboles d'un coup, pour vérifier leur dessin.
// Outil interne (étape 0), qui deviendra plus tard la page « Légende des symboles ».

import { useEffect, useMemo, useRef, useState } from 'react';
import { NOM_PRODUIT, VERSION } from '../config/produit';
import {
  FAMILLES,
  SYMBOLES,
  demandeLegende,
  dessinerVariante,
  optionsCompletes,
  origineDe,
  toutesLesVariantes,
  trouverVariante,
} from '../symboles/catalogue';
import type { VarianteTrouvee } from '../symboles/catalogue';
import { boiteEnglobante, transformerDessin, type Transformation } from '../symboles/geometrie';
import { dessinVersSvg } from '../symboles/rendu-svg';
import { chevauchements } from '../symboles/controle';
import { FormulaireOptions } from './FormulaireOptions';
import { PARTIES_TABLEAU, TABLEAU_2_23 } from '../symboles/tableau-2-23';
import type { FamilleId, Origine } from '../symboles/types';

type Vue = 'catalogue' | 'tableau';

interface Reglages {
  recherche: string;
  famille: FamilleId | 'toutes';
  origine: Origine | 'toutes';
  connexions: boolean;
  grille: boolean;
  rotation: number;
  miroir: boolean;
  taille: number;
}

const REGLAGES_DEFAUT: Reglages = {
  recherche: '',
  famille: 'toutes',
  origine: 'toutes',
  connexions: true,
  grille: false,
  rotation: 0,
  miroir: false,
  taille: 11,
};

const CLE_REGLAGES = 'unipos-plan.atelier.reglages';

/** Réglages gardés d'une visite à l'autre (si le navigateur le permet). */
function useReglages(): [Reglages, (r: Partial<Reglages>) => void] {
  const [reglages, setReglages] = useState<Reglages>(() => {
    try {
      const lu = window.localStorage.getItem(CLE_REGLAGES);
      return lu ? { ...REGLAGES_DEFAUT, ...JSON.parse(lu), recherche: '' } : REGLAGES_DEFAUT;
    } catch {
      return REGLAGES_DEFAUT;
    }
  });
  const modifier = (r: Partial<Reglages>) =>
    setReglages((avant) => {
      const apres = { ...avant, ...r };
      try {
        window.localStorage.setItem(CLE_REGLAGES, JSON.stringify(apres));
      } catch {
        // Stockage indisponible : les réglages ne seront simplement pas retenus.
      }
      return apres;
    });
  return [reglages, modifier];
}

const ETIQUETTES_ORIGINE: Record<Origine, string> = {
  rgie: 'RGIE 2.23',
  iec: 'IEC · légende',
  propre: 'Propre · légende',
};

const EXPLICATION_ORIGINE: Record<Origine, string> = {
  rgie: 'Dessin du tableau 2.23 du RGIE Livre 1 (chapitre 2.13). Pas besoin de légende.',
  iec: 'Forme usuelle de la norme IEC 60617, absente du tableau 2.23 : à expliquer dans la légende (RGIE Livre 1, 3.1.2.1.a).',
  propre: 'Dessin propre à UniPos Plan, absent du tableau 2.23 : à expliquer dans la légende (RGIE Livre 1, 3.1.2.1.a).',
};

const ORIENTATIONS = [
  { valeur: 0, nom: 'Ligne du schéma (→)' },
  { valeur: -90, nom: 'Circuit vertical (↑)' },
  { valeur: 90, nom: 'Quart de tour (↓)' },
  { valeur: 180, nom: 'Demi-tour (←)' },
];

function normaliser(texte: string): string {
  return texte.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
}

function correspond(v: VarianteTrouvee, recherche: string): boolean {
  if (!recherche) return true;
  const botte = normaliser(
    [v.variante.nom, v.variante.id, v.symbole.nom, v.symbole.id, v.symbole.description ?? '', v.symbole.elementTrik ?? ''].join(' '),
  );
  return normaliser(recherche)
    .split(/\s+/)
    .every((mot) => botte.includes(mot));
}

function Svg({ code, className }: { code: string; className?: string }) {
  return <div className={className} dangerouslySetInnerHTML={{ __html: code }} />;
}

export function Atelier({ vue }: { vue: Vue }) {
  const [reglages, modifier] = useReglages();
  const [selection, setSelection] = useState<string | null>(null);

  const transformation: Transformation = { rotation: reglages.rotation, miroir: reglages.miroir };
  const toutes = useMemo(() => toutesLesVariantes(), []);
  const visibles = toutes.filter(
    (v) =>
      (reglages.famille === 'toutes' || v.symbole.famille === reglages.famille) &&
      (reglages.origine === 'toutes' || origineDe(v.symbole, v.variante.options) === reglages.origine) &&
      correspond(v, reglages.recherche),
  );

  const svgDe = (v: VarianteTrouvee, taille = reglages.taille) =>
    dessinVersSvg(dessinerVariante(v.symbole, v.variante), {
      pixelsParMm: taille,
      transformation,
      montrerConnexions: reglages.connexions,
      grille: reglages.grille,
      titre: v.variante.nom,
    });

  const nbLegende = toutes.filter((v) => demandeLegende(v.symbole, v.variante.options)).length;
  const lignesDessinees = TABLEAU_2_23.filter((l) => l.variantes.every((id) => trouverVariante(id))).length;

  return (
    <div className="atelier">
      <header className="entete">
        <a className="marque" href="#/" title="Retour à l’accueil">
          <img src="/icone.svg" alt="" width={28} height={28} />
          <span>{NOM_PRODUIT}</span>
        </a>
        <h1>Atelier des symboles</h1>
        <nav className="onglets" aria-label="Vues">
          <a href="#/atelier" aria-current={vue === 'catalogue' ? 'page' : undefined}>
            Catalogue
          </a>
          <a href="#/atelier/tableau" aria-current={vue === 'tableau' ? 'page' : undefined}>
            Tableau 2.23 du RGIE
          </a>
        </nav>
        <span className="version">v{VERSION}</span>
      </header>

      <div className="barre">
        <input
          type="search"
          className="recherche"
          placeholder="Rechercher (ex. : prise terre, va-et-vient, Lichtpunt)"
          value={reglages.recherche}
          onChange={(e) => modifier({ recherche: e.target.value })}
          aria-label="Rechercher un symbole"
        />
        {vue === 'catalogue' && (
          <>
            <select
              value={reglages.famille}
              onChange={(e) => modifier({ famille: e.target.value as Reglages['famille'] })}
              aria-label="Famille"
            >
              <option value="toutes">Toutes les familles</option>
              {FAMILLES.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.nom}
                </option>
              ))}
            </select>
            <select
              value={reglages.origine}
              onChange={(e) => modifier({ origine: e.target.value as Reglages['origine'] })}
              aria-label="Origine du dessin"
            >
              <option value="toutes">Toutes les origines</option>
              <option value="rgie">Tableau 2.23 du RGIE</option>
              <option value="iec">Norme IEC 60617 (légende)</option>
              <option value="propre">Dessins propres (légende)</option>
            </select>
          </>
        )}
        <select value={reglages.rotation} onChange={(e) => modifier({ rotation: Number(e.target.value) })} aria-label="Orientation">
          {ORIENTATIONS.map((o) => (
            <option key={o.valeur} value={o.valeur}>
              {o.nom}
            </option>
          ))}
        </select>
        <label className="case">
          <input type="checkbox" checked={reglages.miroir} onChange={(e) => modifier({ miroir: e.target.checked })} />
          Miroir
        </label>
        <label className="case">
          <input type="checkbox" checked={reglages.connexions} onChange={(e) => modifier({ connexions: e.target.checked })} />
          Points de connexion
        </label>
        <label className="case">
          <input type="checkbox" checked={reglages.grille} onChange={(e) => modifier({ grille: e.target.checked })} />
          Quadrillage (1 mm)
        </label>
        <label className="curseur">
          Taille
          <input
            type="range"
            min={5}
            max={20}
            step={1}
            value={reglages.taille}
            onChange={(e) => modifier({ taille: Number(e.target.value) })}
          />
        </label>
      </div>

      <p className="resume">
        <strong>{SYMBOLES.length}</strong> symboles · <strong>{toutes.length}</strong> variantes ·{' '}
        <strong>
          {lignesDessinees}/{TABLEAU_2_23.length}
        </strong>{' '}
        lignes du tableau 2.23 dessinées · <strong>{nbLegende}</strong> variantes à expliquer dans la légende
        {vue === 'catalogue' && visibles.length !== toutes.length && (
          <>
            {' '}
            · <strong>{visibles.length}</strong> affichées
          </>
        )}
      </p>

      <main className="contenu">
        {vue === 'catalogue' ? (
          <Catalogue visibles={visibles} svgDe={svgDe} choisir={setSelection} />
        ) : (
          <Tableau recherche={reglages.recherche} svgDe={(v) => svgDe(v, Math.min(reglages.taille, 8))} choisir={setSelection} />
        )}
      </main>

      <Detail id={selection} fermer={() => setSelection(null)} transformation={transformation} />
    </div>
  );
}

function Catalogue({
  visibles,
  svgDe,
  choisir,
}: {
  visibles: VarianteTrouvee[];
  svgDe: (v: VarianteTrouvee) => string;
  choisir: (id: string) => void;
}) {
  if (visibles.length === 0) return <p className="vide">Aucun symbole ne correspond à la recherche.</p>;
  return (
    <>
      {FAMILLES.map((famille) => {
        const symboles = SYMBOLES.filter((s) => s.famille === famille.id)
          .map((s) => ({ symbole: s, variantes: visibles.filter((v) => v.symbole === s) }))
          .filter((g) => g.variantes.length > 0);
        if (symboles.length === 0) return null;
        return (
          <section key={famille.id} className="famille">
            <h2>
              {famille.nom}
              {famille.tableau && <span className="pastille">Tableau 2.23 {famille.tableau}</span>}
            </h2>
            {symboles.map(({ symbole, variantes }) => (
              <div key={symbole.id} className="symbole">
                <div className="symbole-entete">
                  <h3>{symbole.nom}</h3>
                  <code>{symbole.id}</code>
                  {symbole.elementTrik && <span className="trik">Trikker : {symbole.elementTrik}</span>}
                </div>
                {symbole.description && <p className="symbole-description">{symbole.description}</p>}
                <div className="grille-cartes">
                  {variantes.map((v) => {
                    const origine = origineDe(v.symbole, v.variante.options);
                    return (
                      <button key={v.variante.id} type="button" className="carte" onClick={() => choisir(v.variante.id)}>
                        <Svg className="carte-dessin" code={svgDe(v)} />
                        <span className="carte-nom">{v.variante.nom}</span>
                        <span className="carte-pied">
                          <code>{v.variante.id}</code>
                          <span className={`badge badge-${origine}`}>{ETIQUETTES_ORIGINE[origine]}</span>
                        </span>
                        {v.variante.note && <span className="carte-note">{v.variante.note}</span>}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </section>
        );
      })}
    </>
  );
}

function Tableau({
  recherche,
  svgDe,
  choisir,
}: {
  recherche: string;
  svgDe: (v: VarianteTrouvee) => string;
  choisir: (id: string) => void;
}) {
  const parties = Object.keys(PARTIES_TABLEAU) as (keyof typeof PARTIES_TABLEAU)[];
  const filtre = normaliser(recherche);
  return (
    <>
      <p className="intro-tableau">
        Chaque ligne du tableau 2.23 « Symboles graphiques » (RGIE Livre 1, chapitre 2.13) et le dessin d’{NOM_PRODUIT} correspondant.
        Cliquez sur un dessin pour l’agrandir.
      </p>
      {parties.map((partie) => {
        const lignes = TABLEAU_2_23.filter((l) => l.partie === partie && (!filtre || normaliser(l.description).includes(filtre)));
        if (lignes.length === 0) return null;
        return (
          <section key={partie} className="famille">
            <h2>
              {partie}. {PARTIES_TABLEAU[partie]}
            </h2>
            <table className="tableau-rgie">
              <thead>
                <tr>
                  <th>Description officielle</th>
                  <th>Dessin</th>
                </tr>
              </thead>
              <tbody>
                {lignes.map((ligne) => (
                  <tr key={ligne.description}>
                    <td>{ligne.description}</td>
                    <td>
                      <div className="dessins-ligne">
                        {ligne.variantes.map((id) => {
                          const v = trouverVariante(id);
                          if (!v)
                            return (
                              <span key={id} className="manquant">
                                Manquant : {id}
                              </span>
                            );
                          return (
                            <button key={id} type="button" className="mini" onClick={() => choisir(id)} title={v.variante.nom}>
                              <Svg code={svgDe(v)} />
                            </button>
                          );
                        })}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        );
      })}
    </>
  );
}

function Detail({ id, fermer, transformation }: { id: string | null; fermer: () => void; transformation: Transformation }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [copie, setCopie] = useState(false);
  // Calculé une seule fois par symbole ouvert : sinon les options choisies seraient effacées à chaque affichage.
  const v = useMemo(() => (id ? trouverVariante(id) : undefined), [id]);
  // Options en cours d'essai : au départ celles de la variante, puis celles choisies dans le formulaire.
  const [options, setOptions] = useState<Record<string, unknown>>({});

  useEffect(() => {
    const dialogue = ref.current;
    if (!dialogue) return;
    if (v && !dialogue.open) dialogue.showModal();
    if (!v && dialogue.open) dialogue.close();
    setCopie(false);
    if (v) setOptions(optionsCompletes(v.symbole, v.variante.options));
  }, [v]);

  const { rotation, miroir } = transformation;
  const contenu = useMemo(() => {
    if (!v || Object.keys(options).length === 0) return null;
    const transformation = { rotation, miroir };
    const dessin = v.symbole.dessiner(optionsCompletes(v.symbole, options));
    const tourne = transformerDessin(dessin, transformation);
    const boite = boiteEnglobante({ primitives: tourne.primitives, connexions: [] });
    const svg = dessinVersSvg(dessin, { pixelsParMm: 24, transformation, montrerConnexions: true, grille: true, marge: 2 });
    const svgPropre = dessinVersSvg(dessin, { pixelsParMm: 10, transformation });
    return { tourne, boite, svg, svgPropre, defauts: chevauchements(dessin) };
  }, [v, options, rotation, miroir]);

  const copier = async () => {
    if (!contenu) return;
    try {
      await navigator.clipboard.writeText(contenu.svgPropre);
      setCopie(true);
    } catch {
      setCopie(false);
    }
  };

  const modifiee = v ? JSON.stringify(options) !== JSON.stringify(optionsCompletes(v.symbole, v.variante.options)) : false;
  const origine = v ? origineDe(v.symbole, options) : 'rgie';
  return (
    <dialog ref={ref} className="detail" onClose={fermer} onClick={(e) => e.target === ref.current && fermer()}>
      {v && contenu && (
        <div className="detail-corps">
          <header className="detail-entete">
            <div>
              <h2>{modifiee ? `${v.symbole.nom} (combinaison personnalisée)` : v.variante.nom}</h2>
              <p>
                {v.symbole.nom} · <code>{v.symbole.id}</code>
              </p>
            </div>
            <button type="button" className="fermer" onClick={fermer} aria-label="Fermer">
              ×
            </button>
          </header>
          <div className="detail-colonnes">
            <div className="detail-gauche">
              <Svg className="detail-dessin" code={contenu.svg} />
              {contenu.defauts.length > 0 && (
                <p className="alerte">
                  Attention :{' '}
                  {contenu.defauts.map((d) => `« ${d.texte} » touche ${d.avec === 'trait' ? 'un trait' : `« ${d.avec} »`}`).join(', ')}.
                </p>
              )}
              <dl className="detail-infos">
                <dt>Origine</dt>
                <dd>
                  <span className={`badge badge-${origine}`}>{ETIQUETTES_ORIGINE[origine]}</span> {EXPLICATION_ORIGINE[origine]}
                </dd>
                {v.symbole.elementTrik && (
                  <>
                    <dt>Élément Trikker</dt>
                    <dd>
                      <code>{v.symbole.elementTrik}</code> (pour l’import des fichiers .trik)
                    </dd>
                  </>
                )}
                <dt>Taille</dt>
                <dd>
                  {contenu.boite.l.toFixed(1).replace('.', ',')} × {contenu.boite.h.toFixed(1).replace('.', ',')} mm à l’impression
                </dd>
                <dt>Connexions</dt>
                <dd>
                  {contenu.tourne.connexions.length === 0
                    ? 'aucune'
                    : contenu.tourne.connexions
                        .map((c) => `${c.id} (${c.x}; ${c.y}) fil par ${c.cote === 'haut' || c.cote === 'bas' ? 'le' : 'la'} ${c.cote}`)
                        .join(' · ')}
                </dd>
              </dl>
            </div>
            <aside className="detail-options" aria-label="Options du symbole">
              <div className="detail-options-entete">
                <h3>Essayer les options</h3>
                {modifiee && (
                  <button type="button" className="lien" onClick={() => setOptions(optionsCompletes(v.symbole, v.variante.options))}>
                    Rétablir
                  </button>
                )}
              </div>
              <FormulaireOptions
                champs={v.symbole.champs}
                valeurs={options}
                modifier={(cle, valeur) => setOptions((o) => ({ ...o, [cle]: valeur }))}
              />
            </aside>
          </div>
          <footer className="detail-pied">
            <button type="button" className="bouton" onClick={copier}>
              {copie ? 'SVG copié' : 'Copier le dessin (SVG)'}
            </button>
          </footer>
        </div>
      )}
    </dialog>
  );
}
