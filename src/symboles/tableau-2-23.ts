// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// pas-traduire-fichier : tableau lu seulement dans l’atelier des symboles.
//
// Les lignes du tableau 2.23 « Symboles graphiques » du RGIE Livre 1 (chapitre 2.13,
// version 2026), avec les variantes du catalogue qui les dessinent.
// Les tests vérifient que chaque ligne a au moins un dessin : aucun symbole officiel
// ne peut être oublié. Les textes officiels belges ne sont pas protégés par le droit
// d'auteur (Code de droit économique, art. XI.172, § 2).

export interface LigneTableau {
  /** Partie du tableau : A (généralités) à J (domotique). */
  partie: 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G' | 'H' | 'J';
  description: string;
  /** Identifiants des variantes qui dessinent ce symbole. */
  variantes: string[];
}

// liste-a-traduire (affichée avec t())
export const PARTIES_TABLEAU: Record<LigneTableau['partie'], string> = {
  A: 'Généralités',
  B: 'Appareillages électriques',
  C: 'Canalisations électriques',
  D: 'Dispositifs de protection',
  E: 'Interrupteurs',
  F: 'Socles de prise de courant',
  G: "Appareils d'utilisation",
  H: 'Sources',
  J: 'Domotique',
};

export const TABLEAU_2_23: readonly LigneTableau[] = [
  { partie: 'A', description: 'Courant continu', variantes: ['courant-continu'] },
  { partie: 'A', description: 'Courant alternatif (symbole général)', variantes: ['courant-alternatif'] },
  { partie: 'A', description: 'Courant alternatif monophasé', variantes: ['courant-monophase'] },
  { partie: 'A', description: 'Courant alternatif triphasé', variantes: ['courant-triphase'] },

  { partie: 'B', description: 'Représentation générale d’un tableau de répartition et de manœuvre', variantes: ['tableau'] },
  {
    partie: 'B',
    description: 'Exemple de tableau de répartition et de manœuvre avec 5 canalisations électriques',
    variantes: ['tableau-5-canalisations'],
  },
  { partie: 'B', description: 'Boîte – Symbole général', variantes: ['boite'] },
  { partie: 'B', description: 'Boîte de connexion, de dérivation, de raccordement', variantes: ['boite-derivation'] },
  { partie: 'B', description: 'Coffret de branchement', variantes: ['coffret-branchement'] },
  { partie: 'B', description: 'Sectionneur de terre', variantes: ['sectionneur-terre'] },

  { partie: 'C', description: 'Canalisation électrique – Symbole général', variantes: ['canalisation'] },
  { partie: 'C', description: 'Canalisation électrique souterraine', variantes: ['canalisation-souterraine'] },
  { partie: 'C', description: 'Canalisation électrique aérienne', variantes: ['canalisation-aerienne'] },
  { partie: 'C', description: 'Canalisation électrique dans un conduit', variantes: ['canalisation-conduit'] },
  { partie: 'C', description: 'Exemple d’un faisceau de six conduits', variantes: ['canalisation-faisceau-6'] },
  { partie: 'C', description: 'Canalisation électrique encastrée dans une paroi', variantes: ['canalisation-encastree'] },
  { partie: 'C', description: 'Canalisation électrique apparente posée sur une paroi', variantes: ['canalisation-apparente'] },
  {
    partie: 'C',
    description: 'Canalisation électrique placée dans un conduit encastré dans une paroi',
    variantes: ['canalisation-conduit-encastre'],
  },
  { partie: 'C', description: 'Deux canalisations électriques', variantes: ['canalisation-deux'] },
  { partie: 'C', description: 'n canalisations électriques', variantes: ['canalisation-n'] },
  { partie: 'C', description: 'Canalisation électrique à 3 conducteurs', variantes: ['canalisation-3-conducteurs'] },
  { partie: 'C', description: 'Canalisation électrique à n conducteurs', variantes: ['canalisation-n-conducteurs'] },
  {
    partie: 'C',
    description: 'Exemple : câble XVB Cca à 5 conducteurs de 4 mm² placé dans un tube encastré dans une paroi',
    variantes: ['canalisation-exemple-xvb-5g4'],
  },
  {
    partie: 'C',
    description: 'Exemple : câble XVB Cca à 3 conducteurs de 2,5 mm² posé en apparent sur une paroi',
    variantes: ['canalisation-exemple-xvb-3g25'],
  },
  {
    partie: 'C',
    description: 'Exemple : 4 conducteurs isolés H07V-U Eca de 1,5 mm², placés dans un tube encastré dans une paroi',
    variantes: ['canalisation-exemple-h07vu'],
  },

  { partie: 'D', description: 'Coupe-circuit à fusible', variantes: ['fusible'] },
  { partie: 'D', description: 'Coupe-circuit à fusible d’une intensité nominale de 16 A type gG', variantes: ['fusible-gg-16a'] },
  { partie: 'D', description: 'Interrupteur automatique ou disjoncteur', variantes: ['disjoncteur', 'disjoncteur-detaille'] },
  {
    partie: 'D',
    description: 'Exemple : disjoncteur tripolaire muni de deux déclencheurs à maxima de courant et d’un déclencheur à manque de tension',
    variantes: ['disjoncteur-m2-o'],
  },
  {
    partie: 'D',
    description: 'Dispositif de protection à courant différentiel-résiduel (ΔIn = 300 mA, type A, In = 40 A)',
    variantes: ['differentiel-40a-300ma'],
  },
  { partie: 'D', description: 'Petit disjoncteur d’une intensité nominale de 20 A courbe C', variantes: ['petit-disjoncteur-c20'] },
  { partie: 'D', description: 'Prise de terre, mise à la terre', variantes: ['terre'] },

  { partie: 'E', description: 'Interrupteur – Symbole général', variantes: ['interrupteur'] },
  { partie: 'E', description: 'Interrupteur à lampe témoin', variantes: ['interrupteur-lampe-temoin'] },
  { partie: 'E', description: 'Interrupteur unipolaire à ouverture retardée', variantes: ['interrupteur-ouverture-retardee'] },
  { partie: 'E', description: 'Interrupteur bipolaire', variantes: ['interrupteur-bipolaire'] },
  { partie: 'E', description: 'Interrupteur tripolaire', variantes: ['interrupteur-tripolaire'] },
  { partie: 'E', description: 'Commutateur unipolaire (double allumage)', variantes: ['interrupteur-double-allumage'] },
  { partie: 'E', description: 'Interrupteur unipolaire va-et-vient', variantes: ['interrupteur-va-et-vient'] },
  { partie: 'E', description: 'Interrupteur bipolaire va-et-vient', variantes: ['interrupteur-va-et-vient-bipolaire'] },
  { partie: 'E', description: 'Commutateur intermédiaire pour va-et-vient (permutateur)', variantes: ['interrupteur-permutateur'] },
  { partie: 'E', description: 'Gradateur', variantes: ['interrupteur-gradateur'] },
  { partie: 'E', description: 'Interrupteur unipolaire à tirette', variantes: ['interrupteur-tirette'] },
  { partie: 'E', description: 'Interrupteur unipolaire à lampe de signalisation', variantes: ['interrupteur-lampe-signalisation'] },
  { partie: 'E', description: 'Bouton-poussoir', variantes: ['bouton-poussoir'] },
  { partie: 'E', description: 'Bouton-poussoir à lampe témoin', variantes: ['bouton-poussoir-lampe-temoin'] },
  { partie: 'E', description: 'Bouton-poussoir à accès protégé (glace à briser)', variantes: ['bouton-poussoir-acces-protege'] },
  { partie: 'E', description: 'Minuterie', variantes: ['minuterie'] },
  { partie: 'E', description: 'Interrupteur horaire', variantes: ['interrupteur-horaire'] },
  { partie: 'E', description: 'Télérupteur', variantes: ['telerupteur'] },
  { partie: 'E', description: 'Thermostat', variantes: ['thermostat'] },
  { partie: 'E', description: 'Contrôleur de ronde ou dispositif de verrouillage électrique par serrure', variantes: ['serrure-cle'] },
  {
    partie: 'E',
    description: 'Détecteur de mouvement – Symbole général (mention de la technologie : IR, radar…)',
    variantes: ['detecteur-mouvement'],
  },
  {
    partie: 'E',
    description: 'Interrupteur installé dans un tableau de répartition et de manœuvre',
    variantes: ['interrupteur-dans-tableau'],
  },

  { partie: 'F', description: 'Socle de prise de courant – Symbole général', variantes: ['prise'] },
  {
    partie: 'F',
    description: 'Socle pour plusieurs prises de courant (figuré pour trois)',
    variantes: ['prise-multiple', 'prise-multiple-chiffre'],
  },
  { partie: 'F', description: 'Socle de prise de courant semi-étanche, étanche ou hermétique', variantes: ['prise-semi-etanche'] },
  { partie: 'F', description: 'Socle de prise de courant avec contact pour conducteur de protection', variantes: ['prise-terre'] },
  { partie: 'F', description: 'Socle de prise de courant avec protection « enfant »', variantes: ['prise-enfant'] },
  {
    partie: 'F',
    description: 'Socle de prise de courant avec contact pour conducteur de protection et avec protection « enfant »',
    variantes: ['prise-terre-enfant'],
  },
  { partie: 'F', description: 'Socle de prise de courant avec interrupteur bipolaire', variantes: ['prise-interrupteur-bipolaire'] },
  { partie: 'F', description: 'Socle de prise de courant avec interrupteur bipolaire de verrouillage', variantes: ['prise-verrouillage'] },
  {
    partie: 'F',
    description: 'Socle de prise de courant avec transformateur de séparation des circuits (rasoir)',
    variantes: ['prise-rasoir'],
  },
  { partie: 'F', description: 'Socle de prise data', variantes: ['prise-data'] },
  {
    partie: 'F',
    description: 'Socle de prise de courant avec interrupteur unipolaire installé dans un tableau de répartition et de manœuvre',
    variantes: ['prise-dans-tableau'],
  },

  {
    partie: 'G',
    description: 'Point d’attente d’appareil d’éclairage représenté avec canalisation électrique – Point lumineux',
    variantes: ['point-lumineux'],
  },
  { partie: 'G', description: 'Point d’attente d’appareil d’éclairage en applique murale', variantes: ['point-lumineux-applique'] },
  { partie: 'G', description: 'Appareil d’éclairage à fluorescence – Symbole général', variantes: ['tube-fluorescent'] },
  { partie: 'G', description: 'Appareil d’éclairage à trois tubes fluorescents', variantes: ['tube-fluorescent-3'] },
  { partie: 'G', description: 'Projecteur – Symbole général', variantes: ['projecteur'] },
  { partie: 'G', description: 'Projecteur à faisceau peu divergent', variantes: ['projecteur-peu-divergent'] },
  { partie: 'G', description: 'Projecteur à faisceau divergent', variantes: ['projecteur-divergent'] },
  { partie: 'G', description: 'Luminaire avec interrupteur unipolaire incorporé', variantes: ['luminaire-interrupteur'] },
  { partie: 'G', description: 'Appareil d’éclairage de sécurité sur circuit de sécurité', variantes: ['eclairage-securite'] },
  { partie: 'G', description: 'Bloc autonome d’éclairage de sécurité', variantes: ['bloc-autonome'] },
  {
    partie: 'G',
    description: 'Appareil auxiliaire pour lampe à décharge (quand il n’est pas incorporé au luminaire)',
    variantes: ['ballast'],
  },
  { partie: 'G', description: 'Sonnerie', variantes: ['sonnerie'] },
  { partie: 'G', description: 'Vibreur, trembleur', variantes: ['vibreur'] },
  { partie: 'G', description: 'Trompe, corne', variantes: ['trompe'] },
  { partie: 'G', description: 'Sirène', variantes: ['sirene'] },
  { partie: 'G', description: 'Horloge', variantes: ['horloge'] },
  { partie: 'G', description: 'Horloge mère', variantes: ['horloge-mere'] },
  { partie: 'G', description: 'Gâche électrique (ouverture et fermeture de porte)', variantes: ['gache'] },
  { partie: 'G', description: 'Ventilateur (représenté avec canalisation électrique)', variantes: ['ventilateur'] },
  { partie: 'G', description: 'Appareil de chauffage', variantes: ['chauffage'] },
  { partie: 'G', description: 'Appareil de chauffage à accumulation', variantes: ['chauffage-accumulation'] },
  {
    partie: 'G',
    description: 'Appareil de chauffage à accumulation avec ventilateur incorporé',
    variantes: ['chauffage-accumulation-ventilateur'],
  },
  { partie: 'G', description: 'Chauffe-eau électrique', variantes: ['chauffe-eau'] },
  { partie: 'G', description: 'Chauffe-eau à accumulation', variantes: ['chauffe-eau-accumulation'] },
  { partie: 'G', description: 'Appareil électrodomestique fixe – Symbole général', variantes: ['appareil'] },
  { partie: 'G', description: 'Cuisinière électrique, taque de cuisson électrique', variantes: ['cuisiniere'] },
  { partie: 'G', description: 'Four à micro-ondes', variantes: ['micro-ondes'] },
  { partie: 'G', description: 'Four électrique', variantes: ['four'] },
  { partie: 'G', description: 'Lave-linge', variantes: ['lave-linge'] },
  { partie: 'G', description: 'Sèche-linge', variantes: ['seche-linge'] },
  { partie: 'G', description: 'Lave-vaisselle', variantes: ['lave-vaisselle'] },
  { partie: 'G', description: 'Frigo', variantes: ['frigo'] },
  { partie: 'G', description: 'Congélateur, surgélateur', variantes: ['congelateur'] },
  { partie: 'G', description: 'Moteur', variantes: ['moteur'] },
  { partie: 'G', description: 'Borne de charge pour véhicules électriques routiers', variantes: ['borne-recharge'] },
  { partie: 'G', description: 'Compteur kWh', variantes: ['compteur-kwh'] },

  { partie: 'H', description: 'Transformateur (Uprim/Usec, Pn)', variantes: ['transformateur'] },
  { partie: 'H', description: 'Panneau solaire (quantité, Pmax par panneau)', variantes: ['panneau-solaire', 'panneau-solaire-v'] },
  { partie: 'H', description: 'Redresseur/Onduleur AC ↔ DC', variantes: ['redresseur-onduleur'] },
  { partie: 'H', description: 'Onduleur DC → AC', variantes: ['onduleur'] },
  { partie: 'H', description: 'Hacheur DC → DC', variantes: ['hacheur'] },

  {
    partie: 'J',
    description: 'Unité de commande : rectangle en deux parties (en bas le symbole de base, en haut le type de commande)',
    variantes: ['unite-commande-interrupteur', 'unite-commande-prise'],
  },
];
