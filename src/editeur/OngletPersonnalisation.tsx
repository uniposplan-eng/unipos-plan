// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Onglet « Personnalisation » (point 17 de l'auteur du 15/12/2026) : tout ce que le métré met d'office,
// en tiroirs, modifiable : dimensions de la maison, réglages de l'estimation, boîtes et plaques, pose et
// tubes, fournitures en plusieurs tailles (vis, chevilles, bornes type Wago…). Gardé dans le dossier
// (document.metre), pour suivre le fichier sur la tablette et les autres ordinateurs.

import { Plus, RotateCcw } from 'lucide-react';
import { articlesRetenus, modifierReglages, useReglages } from '../config/reglages';
import { useEditeur } from './etat';
import { nouvelId } from '../modele/document';
import {
  choixSurs,
  fournituresOffice,
  estBorne,
  exempleTaille,
  SORTES_BORNE,
  type SorteBorne,
  nomFourniture,
  tailleFourniture,
  texteUnite,
  uniteSure,
  UNITES_METRE,
  NOM_MAX,
  type ChoixMetre,
  type Fourniture,
  type MetreDossier,
  type CategorieUtp,
  type SectionAlimCentrales,
  type SensPlaque,
  type TypeBoite,
  type UtpSansCentrale,
} from '../materiel/metre';
import { ChampNombre, changerMetre, Dimensions, Reglages, Tiroir } from './OngletMateriel';
import { t } from '../langues';

function changerChoix(changement: Partial<ChoixMetre>, cleFusion?: string): void {
  changerMetre((m: MetreDossier) => ({ ...m, choix: { ...m.choix, ...changement } }), cleFusion);
}

// liste-a-traduire (affichée avec t())
const BOITES: [TypeBoite, string][] = [
  ['normale', 'Normale (40 mm)'],
  ['moyenne', 'Moyenne (50 mm)'],
  ['profonde', 'Profonde (60 à 65 mm)'],
  ['petite', 'Petite (30 mm)'],
  ['creuse', 'Cloison creuse (type Gyproc)'],
];
// liste-a-traduire (affichée avec t())
const CABLES_INCENDIE: [ChoixMetre['cableIncendie'], string][] = [
  ['tggf', 'TGGF'],
  ['alarme', 'Câble alarme'],
];
// liste-a-traduire (affichée avec t())
const UTP: [CategorieUtp, string][] = [
  ['5', 'Catégorie 5'],
  ['5e', 'Catégorie 5e'],
  ['6', 'Catégorie 6'],
  ['6A', 'Catégorie 6A'],
  ['7', 'Catégorie 7'],
];
// liste-a-traduire (affichée avec t())
const UTP_SANS_CENTRALE: [UtpSansCentrale, string][] = [
  ['', 'Pas encore choisi (estimé depuis le coffret)'],
  ['coffret', 'Depuis le coffret'],
  ['centrale', 'À remplir : je poserai la centrale RJ45'],
];
// liste-a-traduire (affichée avec t())
const ALIM_CENTRALES: [SectionAlimCentrales, string][] = [
  ['1,5', '3G1,5'],
  ['2,5', '3G2,5'],
];
// liste-a-traduire (affichée avec t())
const SENS: [SensPlaque, string][] = [
  ['horizontale', 'Horizontale'],
  ['verticale', 'Verticale'],
];

function Choix<V extends string>({
  nom,
  valeurs,
  valeur,
  changer,
}: {
  nom: string;
  valeurs: [V, string][];
  valeur: V;
  changer: (v: V) => void;
}) {
  return (
    <label className="metre-reglage perso-choix">
      <span>{nom}</span>
      <select aria-label={nom} value={valeur} onChange={(e) => changer(e.target.value as V)}>
        {valeurs.map(([v, n]) => (
          <option key={v} value={v}>
            {t(n)}
          </option>
        ))}
      </select>
    </label>
  );
}

// liste-a-traduire (affichée avec t())
const TEXTES_BORNE: Record<SorteBorne, string> = {
  indifferent: 'Sorte pas précisée',
  automatique: 'Automatique, sans vis (le fil entre directement)',
  levier: 'À levier (à clips)',
};

/** Articles écrits à la main, proposés dans tous les dossiers de cet ordinateur ; une faute de frappe se retire ici. */
function ArticlesRetenus() {
  const articles = articlesRetenus(useReglages());
  if (!articles.length) return null;
  return (
    <Tiroir cle="perso:articles" titre={t('Vos articles écrits à la main')} info={String(articles.length)}>
      <p className="aide">
        {t(
          'Retenus sur cet ordinateur : dans le petit matériel, ils sont proposés pendant que vous écrivez, dans tous les dossiers. Rien n’est ajouté tout seul. Retirer un article d’ici ne change aucun dossier.',
        )}
      </p>
      {articles.map((x) => (
        <div key={x} className="article-retenu">
          <span>{x}</span>
          <button
            type="button"
            className="lien"
            onClick={() => modifierReglages((r) => ({ ...r, articlesEcrits: r.articlesEcrits.filter((y) => y !== x) }))}
          >
            {t('Retirer')}
          </button>
        </div>
      ))}
    </Tiroir>
  );
}

function Fournitures({ liste }: { liste: Fourniture[] }) {
  const changer = (nouvelle: Fourniture[], cleFusion?: string) => changerChoix({ fournitures: nouvelle }, cleFusion);
  const modifier = (id: string, changement: Partial<Fourniture>, cleFusion?: string) =>
    changer(
      liste.map((f) => (f.id === id ? { ...f, ...changement } : f)),
      cleFusion,
    );
  return (
    <>
      <table className="tableau-mesures metre-table perso-fournitures">
        <thead>
          <tr>
            <th>{t('Article')}</th>
            <th>{t('Taille')}</th>
            <th>{t('Quantité')}</th>
            <th>{t('Unité')}</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {liste.map((f) => (
            <tr key={f.id}>
              <td>
                <input
                  type="text"
                  aria-label={t('Article')}
                  value={nomFourniture(f)}
                  onChange={(e) => modifier(f.id, { nom: e.target.value.slice(0, NOM_MAX) }, `perso-nom:${f.id}`)}
                />
                {estBorne(f) && (
                  <select
                    aria-label={t('Sorte de bornes')}
                    value={f.borne ?? 'indifferent'}
                    onChange={(e) => modifier(f.id, { borne: e.target.value as SorteBorne, nom: '' })}
                  >
                    {SORTES_BORNE.map((s) => (
                      <option key={s} value={s}>
                        {t(TEXTES_BORNE[s])}
                      </option>
                    ))}
                  </select>
                )}
              </td>
              <td>
                <input
                  type="text"
                  aria-label={t('Taille')}
                  placeholder={exempleTaille(nomFourniture(f))}
                  value={tailleFourniture(f)}
                  onChange={(e) => modifier(f.id, { taille: e.target.value.slice(0, 200) }, `perso-taille:${f.id}`)}
                />
              </td>
              <td className="metre-quantite">
                <ChampNombre
                  nom={t('Quantité')}
                  valeur={f.quantite}
                  changer={(v) => modifier(f.id, { quantite: v }, `perso-qte:${f.id}`)}
                />
              </td>
              <td className="metre-unite">
                <select aria-label={t('Unité')} value={f.unite} onChange={(e) => modifier(f.id, { unite: uniteSure(e.target.value) })}>
                  {UNITES_METRE.map((u) => (
                    <option key={u} value={u}>
                      {texteUnite(u)}
                    </option>
                  ))}
                </select>
              </td>
              <td className="metre-actions">
                <button type="button" className="lien" onClick={() => changer(liste.filter((x) => x.id !== f.id))}>
                  {t('Retirer')}
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="perso-boutons">
        <button
          type="button"
          className="bouton"
          onClick={() => changer([...liste, { id: nouvelId(), nom: '', taille: '', quantite: 1, unite: 'boite' }])}
        >
          <Plus size={15} /> {t('Ajouter une fourniture ou une taille')}
        </button>
        <button
          type="button"
          className="bouton"
          onClick={() => changer([...liste, { id: nouvelId(), nom: '', taille: '', quantite: 1, unite: 'boite', borne: 'indifferent' }])}
        >
          <Plus size={15} /> {t('Ajouter des bornes')}
        </button>
        <button type="button" className="bouton" onClick={() => changer(fournituresOffice())}>
          <RotateCcw size={15} /> {t('Remettre la liste d’office')}
        </button>
      </div>
      <p className="aide">
        {t(
          'Une ligne par taille : par exemple « Vis » en 4 x 40 et en 6 x 60, « Chevilles » en diamètre 6, 8 et 10, ou des bornes de 3, de 5 et de 8 entrées. Chaque ligne va dans « Divers » de la liste du matériel.',
        )}
      </p>
    </>
  );
}

export function OngletPersonnalisation() {
  const document = useEditeur((e) => e.document);
  const m = document.metre ?? {};
  const c = choixSurs(m.choix);
  return (
    <div className="onglet-personnalisation">
      <h1>{t('Personnalisation')}</h1>
      <p className="aide">
        {t(
          'Tout ce que le matériel compte d’office se règle ici, pour ce dossier. Un choix fait au clic droit sur une prise, un interrupteur ou le nom d’une pièce du plan passe avant.',
        )}
      </p>
      <Dimensions document={document} />
      <Reglages m={m} />
      <Tiroir cle="perso:boites" titre={t('Blochets (boîtes encastrées) et plaques doubles, triples, quadruples')}>
        <Choix nom={t('Boîte des prises')} valeurs={BOITES} valeur={c.boitePrises} changer={(v) => changerChoix({ boitePrises: v })} />
        <Choix
          nom={t('Boîte des interrupteurs et boutons')}
          valeurs={BOITES}
          valeur={c.boiteCommandes}
          changer={(v) => changerChoix({ boiteCommandes: v })}
        />
        <p className="aide">
          {t(
            'Profondeurs courantes pour un mur maçonné : 30, 40, 50 et 60 mm chez Legrand (Batibox), 40, 50 et 65 mm chez Helia (Q-Range), 46 et 66 mm chez Kaiser (1055-04, dont 40 mm utiles, et 1555-04), fond réglable de 40 à 50 mm chez ABB (MD4050). Plus le blochet est profond, plus il y a de place pour les fils et les bornes.',
          )}
        </p>
        <p>{t('Sens des plaques quand plusieurs appareils sont côte à côte (double, triple, quadruple) :')}</p>
        <Choix
          nom={t('Prises ensemble (double, triple, quadruple)')}
          valeurs={SENS}
          valeur={c.plaquePrises}
          changer={(v) => changerChoix({ plaquePrises: v })}
        />
        <Choix
          nom={t('Interrupteurs ensemble (double, triple, quadruple)')}
          valeurs={SENS}
          valeur={c.plaqueCommandes}
          changer={(v) => changerChoix({ plaqueCommandes: v })}
        />
        <Choix
          nom={t('Prise et interrupteur ensemble (double, triple, quadruple)')}
          valeurs={SENS}
          valeur={c.plaqueMixte}
          changer={(v) => changerChoix({ plaqueMixte: v })}
        />
        <p className="aide">
          {t(
            'D’office : les prises doubles ou triples sont à l’horizontale, les interrupteurs doubles ou triples à la verticale. Pour une plaque simple, ce réglage ne change rien. Pour changer un seul endroit : clic droit sur la prise ou l’interrupteur, sur le schéma ou le plan.',
          )}
        </p>
      </Tiroir>
      <Tiroir cle="perso:chemin" titre={t('Chemin des câbles')}>
        <fieldset className="perso-pose">
          <legend>{t('Mesure des câbles sur le plan')}</legend>
          <label className="option-case">
            <input
              type="radio"
              name="chemin-cables"
              checked={c.cheminCables === 'court'}
              onChange={() => changerChoix({ cheminCables: 'court' })}
            />
            {t('Au plus court, en passant par les portes')}
          </label>
          <label className="option-case">
            <input
              type="radio"
              name="chemin-cables"
              checked={c.cheminCables === 'murs'}
              onChange={() => changerChoix({ cheminCables: 'murs' })}
            />
            {t('En longeant les murs, en passant par les portes')}
          </label>
        </fieldset>
        <p className="aide">
          {t(
            'Le câble ne traverse jamais un mur intérieur ; il perce le mur extérieur seulement pour un point posé dehors contre la façade. D’une prise à la suivante dans la même pièce, il suit toujours le mur. Dans une pièce marquée « Apparente », il suit toujours les murs, quel que soit ce choix. Un câble enterré va tout droit. Dessinez toutes les portes et les passages : sans porte vers une pièce, le câble est mesuré à angle droit, et la liste le dit.',
          )}
        </p>
        <fieldset className="perso-pose">
          <legend>{t('Ordre des points d’un circuit')}</legend>
          <label className="option-case">
            <input
              type="radio"
              name="ordre-cables"
              checked={c.ordreCables === 'numeros'}
              onChange={() => changerChoix({ ordreCables: 'numeros' })}
            />
            {t('Dans l’ordre des numéros : A1, A2, A3…')}
          </label>
          <label className="option-case">
            <input
              type="radio"
              name="ordre-cables"
              checked={c.ordreCables === 'proche'}
              onChange={() => changerChoix({ ordreCables: 'proche' })}
            />
            {t('Au plus proche d’abord, quel que soit le numéro')}
          </label>
        </fieldset>
        <p className="aide">
          {t(
            'Dans l’ordre des numéros, un aller-retour entre deux pièces est compté aussi : souvent un peu plus de câble. Un interrupteur et sa lampe, qui ont le même numéro, se suivent.',
          )}
        </p>
        <fieldset className="perso-pose">
          <legend>{t('Passage des câbles')}</legend>
          <label className="option-case">
            <input
              type="radio"
              name="passage-cables"
              checked={c.passageCables === 'plafond'}
              onChange={() => changerChoix({ passageCables: 'plafond' })}
            />
            {t('Par le plafond')}
          </label>
          <label className="option-case">
            <input
              type="radio"
              name="passage-cables"
              checked={c.passageCables === 'sol'}
              onChange={() => changerChoix({ passageCables: 'sol' })}
            />
            {t('Par le sol')}
          </label>
        </fieldset>
        <p className="aide">
          {t(
            'Par le plafond, comme souvent en rénovation, avec un faux plafond. Par le sol, comme dans une nouvelle construction, où l’on pose les tubes avant la chape : de chaque prise, le câble descend au sol et remonte à la suivante. Un interrupteur est alimenté par en bas, puis le câble monte au plafond vers sa lampe. En général, moins de câble que par le plafond.',
          )}
        </p>
      </Tiroir>
      <ArticlesRetenus />
      <Tiroir cle="perso:pose" titre={t('Pose et tubes')}>
        <fieldset className="perso-pose">
          <legend>{t('Câbles encastrés')}</legend>
          <label className="option-case">
            <input type="radio" name="sous-tube" checked={c.cablesSousTube} onChange={() => changerChoix({ cablesSousTube: true })} />
            {t('Déjà sous tube à l’achat : pas de tube vide compté')}
          </label>
          <label className="option-case">
            <input type="radio" name="sous-tube" checked={!c.cablesSousTube} onChange={() => changerChoix({ cablesSousTube: false })} />
            {t('Tirés après dans un tube vide : le tube est compté')}
          </label>
        </fieldset>
        <p className="aide">
          {t(
            'Toutes les pièces sont encastrées d’office. Clic droit sur le nom d’une pièce du plan pour la mettre en apparent : tubes, manchons et attaches sont alors comptés pour ses câbles. L’écart des attaches et la longueur des barres de tube se règlent dans « Tubes et attaches ».',
          )}
        </p>
      </Tiroir>
      <Tiroir cle="perso:securite" titre={t('Alarme, incendie et réseau')}>
        <Choix
          nom={t('Câble des détecteurs incendie')}
          valeurs={CABLES_INCENDIE}
          valeur={c.cableIncendie}
          changer={(v) => changerChoix({ cableIncendie: v })}
        />
        <Choix
          nom={t('Câble UTP (prises RJ45, caméras)')}
          valeurs={UTP}
          valeur={c.categorieUtp}
          changer={(v) => changerChoix({ categorieUtp: v })}
        />
        <Choix
          nom={t('Câbles UTP si la centrale RJ45 n’est pas posée')}
          valeurs={UTP_SANS_CENTRALE}
          valeur={c.utpSansCentrale}
          changer={(v) => changerChoix({ utpSansCentrale: v })}
        />
        <Choix
          nom={t('Alimentation des centrales (depuis le coffret)')}
          valeurs={ALIM_CENTRALES}
          valeur={c.sectionAlimCentrales}
          changer={(v) => changerChoix({ sectionAlimCentrales: v })}
        />
        <p className="aide">
          {t(
            'Posez les centrales sur le plan (Symboles libres) : chaque détecteur, contact, sirène ou codeur posé sur le plan seul est relié à la centrale d’alarme ou incendie par son propre câble. Chaque prise RJ45 et chaque caméra a son câble UTP depuis la centrale RJ45. Si vous posez un enregistreur vidéo, les caméras vont à lui, et lui est relié à la centrale RJ45 par un câble UTP. Une centrale pas encore posée n’a pas de place connue : ses câbles sont alors estimés depuis le coffret, et la liste le dit.',
          )}
        </p>
      </Tiroir>
      <Tiroir cle="perso:fournitures" titre={t('Fournitures (vis, chevilles, bornes de connexion…)')} info={String(c.fournitures.length)}>
        <Fournitures liste={c.fournitures} />
      </Tiroir>
    </div>
  );
}
