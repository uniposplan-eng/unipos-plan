# Fiche de procédure : ajouter un symbole

## 1. Vérifier la source du dessin

1. Chercher le symbole dans le **tableau 2.23** du RGIE Livre 1 (chapitre 2.13, pages 50 à 57
   du livre). Pour voir les dessins officiels en grand :
   `node outils/pdf-images.mjs ../sources/rgie/RGIE_Livre1_BT_2026_v07.pdf captures/rgie 62 69 2`
2. S'il y est : origine `'rgie'`, et on reproduit le dessin officiel.
3. Sinon : origine `'iec'` (forme usuelle de la norme IEC 60617) ou `'propre'` (dessin à nous).
   Le symbole sera alors mis dans la légende (RGIE Livre 1, 3.1.2.1.a).
4. Ne jamais reprendre les icônes d'un autre logiciel.

## 2. Écrire le dessin

Ouvrir le fichier de la bonne famille dans `src/symboles/catalogue/` et ajouter une définition :

```ts
export const monSymbole = definir<{ variante: boolean }>({
  id: 'mon-symbole',              // identifiant stable, en minuscules avec des tirets
  nom: 'Mon symbole',
  famille: 'appareils',
  origine: 'propre',
  elementTrik: 'NomNeerlandais',  // nom de l'élément dans les fichiers .trik, s'il existe
  optionsParDefaut: { variante: false },
  champs: [{ cle: 'variante', nom: 'Variante', type: 'oui-non' }],  // une description par option
  dessiner: (o) => {
    const c = new Crayon();
    c.ligne(0, 0, 2, 0).rect(2, -2.5, 5, 5);  // dimensions en millimètres
    if (o.variante) c.cercle(4.5, 0, 1);
    return c.entree().sortie(7).dessin();
  },
  variantes: [
    { id: 'mon-symbole', nom: 'Mon symbole', options: {} },
    { id: 'mon-symbole-variante', nom: 'Mon symbole (variante)', options: { variante: true } },
  ],
});
```

Règles de dessin :
- unités en **millimètres** à l'impression ; x vers la droite, y vers le bas ;
- le fil arrive par la **gauche**, et le point d'entrée est en **(0, 0)** ;
- les arcs se tracent dans le sens des aiguilles d'une montre (0° = droite, 90° = bas) ;
- un texte qui doit suivre le fil (caractéristiques d'un câble, d'un disjoncteur) prend
  `pivote: true`.

Puis ajouter le symbole à la liste en bas du fichier (ex. `export const appareils = [...]`).
Chaque option doit avoir sa description dans `champs` (case à cocher, liste, nombre ou texte avec des valeurs proposées) : elle sert au formulaire de la fiche et au contrôle des combinaisons. Si une option ajoute un dessin hors du tableau 2.23, renseigner `origineSelon`.

## 3. Contrôler

1. `npm run dev`, puis ouvrir l'atelier (`#/atelier`) : vérifier le dessin, les points de
   connexion (points rouges) et l'orientation « circuit vertical ». Cliquer sur le symbole et
   essayer les options dans la fiche, surtout les combinaisons chargées.
2. Si le symbole correspond à une ligne du tableau 2.23, ajouter son identifiant dans
   `src/symboles/tableau-2-23.ts`.
3. `npx vitest run -u` pour enregistrer le nouveau dessin de référence, puis
   `npm run verifier` : tout doit être OK.
