// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Aperçu modifiable du PDF du matériel (point 6 de l'auteur du 15/12/2026) : « d'abord un aperçu
// identique au PDF, feuille complète, sans tiroirs, modifiable (textes, quantités, remarques, lignes) ;
// bouton « Créer le PDF » ensuite ». Les pages montrées sont celles du PDF (même fonction) ; sur chaque
// case (désignation, quantité, unité, remarque) une zone se touche pour la changer sur place. Les
// changements vont dans le dossier, comme ceux de la liste du Matériel (src/materiel/modifier-ligne.ts).

import { useEffect, useMemo, useRef, useState } from 'react';
import { FileDown, Plus, Trash2, X } from 'lucide-react';
import { changerMetre } from './OngletMateriel';
import { lireOptions } from './OngletImprimer';
import { useEditeur } from './etat';
import { useReglages } from '../config/reglages';
import { nouvelId } from '../modele/document';
import { formatNombre } from '../modele/format';
import { construirePages, dispositionMateriel, type OptionsImpression } from '../impression/pages';
import { metreDuDossier, remarque, texteQuantite } from '../materiel/dossier';
import { avecDesignation, avecQuantite, avecRemarque, avecUnite, sansLigne } from '../materiel/modifier-ligne';
import { NOM_MAX, nombreGarde, texteUnite, uniteSure, UNITES_METRE, type LigneFinale } from '../materiel/metre';
import { deuxPoints, t } from '../langues';

/** Options d'« Imprimer » (format, cartouche), liste du matériel seule : la page du PDF du Matériel. */
export function optionsPdfMateriel(nomsCircuits: OptionsImpression['nomsCircuits']): OptionsImpression {
  return {
    ...lireOptions(),
    nomsCircuits,
    schema: false,
    multifilaire: false,
    multiLibre: false,
    listeCircuits: false,
    legende: false,
    plan: false,
    journal: false,
    garde: false,
    materiel: true,
  };
}

/** Colonnes qui se changent : 1 désignation, 2 quantité, 3 unité, 4 remarque (0 : catégorie, écrite par le programme). */
const COLONNES = [1, 2, 3, 4] as const;
type Colonne = (typeof COLONNES)[number];

function valeurCase(l: LigneFinale, c: Colonne): string {
  return c === 1 ? l.designation : c === 2 ? texteQuantite(l) : c === 3 ? texteUnite(l.unite) : remarque(l);
}

/** « 2,5 » ou « 2.5 » ; vide : null ; autre chose : undefined (pas un nombre). */
function lireNombre(texte: string): number | null | undefined {
  const s = texte.trim().replace(',', '.');
  if (!s) return null;
  const x = Number(s);
  return nombreGarde(x) ? x : undefined;
}

function Edition({ l, c, finir, taillePolice }: { l: LigneFinale; c: Colonne; finir: () => void; taillePolice: number }) {
  const [texte, setTexte] = useState(() => (c === 2 ? (l.quantite === null ? '' : formatNombre(l.quantite)) : valeurCase(l, c)));
  const champ = useRef<HTMLInputElement & HTMLSelectElement>(null);
  useEffect(() => {
    champ.current?.focus();
    if (champ.current instanceof HTMLInputElement) champ.current.select();
  }, []);
  const garder = () => {
    if (c === 1) changerMetre((m) => avecDesignation(m, l, texte), `apercu-nom:${l.cle}`);
    else if (c === 2) {
      const v = lireNombre(texte);
      if (v !== undefined) changerMetre((m) => avecQuantite(m, l, v), `apercu-qte:${l.cle}`);
    } else if (c === 4) changerMetre((m) => avecRemarque(m, l, texte), `apercu-rem:${l.cle}`);
    finir();
  };
  const style = { fontSize: `${taillePolice}px` };
  if (c === 3)
    return (
      <select
        ref={champ}
        className="apercu-champ"
        style={style}
        aria-label={t('Unité')}
        value={l.unite}
        onChange={(e) => {
          changerMetre((m) => avecUnite(m, l, uniteSure(e.target.value)));
          finir();
        }}
        onBlur={finir}
        onKeyDown={(e) => e.key === 'Escape' && (e.stopPropagation(), finir())}
      >
        {UNITES_METRE.map((u) => (
          <option key={u} value={u}>
            {texteUnite(u)}
          </option>
        ))}
      </select>
    );
  return (
    <input
      ref={champ}
      type="text"
      inputMode={c === 2 ? 'decimal' : undefined}
      maxLength={c === 1 ? NOM_MAX : c === 4 ? 500 : 20}
      className="apercu-champ"
      style={style}
      aria-label={c === 1 ? t('Désignation') : c === 2 ? t('Quantité') : t('Remarque')}
      value={texte}
      onChange={(e) => setTexte(e.target.value)}
      onBlur={garder}
      onKeyDown={(e) => {
        if (e.key === 'Enter') garder();
        if (e.key === 'Escape') {
          e.stopPropagation();
          finir();
        }
      }}
    />
  );
}

export function ApercuMateriel({ fermer, creerPdf, enCours }: { fermer: () => void; creerPdf: () => void; enCours: boolean }) {
  const document = useEditeur((e) => e.document);
  const nomsCircuits = useEditeur((e) => e.nomsCircuits);
  const { logo, signature } = useReglages();
  const options = useMemo(() => optionsPdfMateriel(nomsCircuits), [nomsCircuits]);
  const pages = useMemo(() => construirePages(document, options, { logo, signature }), [document, options, logo, signature]);
  const { lignes } = useMemo(() => metreDuDossier(document), [document]);
  const { z, pas, entete, parPage, colonnes } = dispositionMateriel(options.format);
  const [edition, setEdition] = useState<{ cle: string; c: Colonne } | null>(null);
  // Largeur d'une page à l'écran : la police des cases suit la taille de la page (2,5 mm dans le PDF).
  const [pxParMm, setPxParMm] = useState(3);
  const premiere = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = premiere.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const o = new ResizeObserver(() => setPxParMm(el.clientWidth / (pages[0]?.largeur ?? 297)));
    o.observe(el);
    return () => o.disconnect();
  }, [pages]);
  // Échap : ferme l'aperçu (une case en cours se ferme d'abord elle-même).
  useEffect(() => {
    const touche = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      fermer();
    };
    window.addEventListener('keydown', touche);
    return () => window.removeEventListener('keydown', touche);
  }, [fermer]);
  const ajouter = () => {
    const id = nouvelId();
    changerMetre((m) => ({ ...m, ajouts: [...(m.ajouts ?? []), { id, designation: '', quantite: 1, unite: 'piece' }] }));
    setEdition({ cle: `ajout:${id}`, c: 1 });
    setTimeout(() => window.document.querySelector('.apercu-champ')?.scrollIntoView({ block: 'center' }), 50);
  };
  const pct = (x: number, total: number) => `${(x / total) * 100}%`;
  return (
    <div className="fenetre-fond apercu-materiel-fond">
      <div className="fenetre apercu-materiel" role="dialog" aria-modal="true" aria-label={t('Aperçu du PDF du matériel')}>
        <header>
          <h2>{t('Aperçu du PDF du matériel')}</h2>
          <button type="button" className="icone" aria-label={t('Fermer')} title={t('Fermer')} onClick={fermer}>
            <X size={18} />
          </button>
        </header>
        <p className="aide apercu-materiel-aide">
          {t('Touchez une désignation, une quantité, une unité ou une remarque pour la changer. La liste du Matériel change aussi.')}
        </p>
        <div className="apercu-materiel-pages">
          {pages.map((page, i) => {
            const debut = i * parPage;
            const ici = lignes.slice(debut, debut + parPage);
            return (
              <div
                key={i}
                ref={i === 0 ? premiere : undefined}
                className="apercu-materiel-page"
                style={{ aspectRatio: `${page.largeur} / ${page.hauteur}`, ['--page-mm' as string]: page.largeur }}
              >
                <div className="apercu-materiel-dessin" dangerouslySetInnerHTML={{ __html: page.svg }} />
                {ici.map((l, k) => {
                  const y = z.y + entete + k * pas;
                  const enEdition = edition?.cle === l.cle;
                  return COLONNES.map((c) => {
                    const col = colonnes[c]!;
                    const place = {
                      left: pct(col.x, page.largeur),
                      top: pct(y, page.hauteur),
                      width: pct(col.l, page.largeur),
                      height: pct(pas, page.hauteur),
                    };
                    if (enEdition && edition.c === c)
                      return (
                        <div key={`${l.cle}:${c}`} className="apercu-case apercu-case-edition" style={place}>
                          <Edition l={l} c={c} finir={() => setEdition(null)} taillePolice={Math.max(12, 2.5 * pxParMm * 1.15)} />
                        </div>
                      );
                    return (
                      <button
                        key={`${l.cle}:${c}`}
                        type="button"
                        className="apercu-case"
                        style={place}
                        aria-label={deuxPoints(col.titre, valeurCase(l, c) || t('vide'))}
                        title={t('Changer')}
                        onClick={() => setEdition({ cle: l.cle, c })}
                      />
                    );
                  });
                })}
                {ici.map((l, k) =>
                  edition?.cle === l.cle ? (
                    <button
                      key={`retirer:${l.cle}`}
                      type="button"
                      className="bouton apercu-retirer"
                      style={{
                        left: pct(colonnes[0]!.x, page.largeur),
                        top: pct(z.y + entete + k * pas, page.hauteur),
                        height: pct(pas, page.hauteur),
                      }}
                      // Avant que la case perde le doigt : sinon elle se ferme et le bouton disparaît.
                      onPointerDown={(e) => e.preventDefault()}
                      onClick={() => {
                        changerMetre((m) => sansLigne(m, l));
                        setEdition(null);
                      }}
                    >
                      <Trash2 size={14} /> {t('Retirer la ligne')}
                    </button>
                  ) : null,
                )}
              </div>
            );
          })}
        </div>
        <footer>
          <button type="button" className="bouton" onClick={ajouter}>
            <Plus size={15} /> {t('Ajouter une ligne')}
          </button>
          <button type="button" className="bouton" onClick={fermer}>
            {t('Fermer')}
          </button>
          <button
            type="button"
            className="bouton bouton-principal"
            disabled={enCours}
            onClick={() => {
              (window.document.activeElement as HTMLElement | null)?.blur();
              setEdition(null);
              // Après l'enregistrement de la case en cours.
              setTimeout(creerPdf, 0);
            }}
          >
            <FileDown size={15} /> {enCours ? t('Création…') : t('Créer le PDF')}
          </button>
        </footer>
      </div>
    </div>
  );
}
