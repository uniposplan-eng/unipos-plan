// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Réponses préparées de « Poser une question au RGIE » (demande de l'auteur du 22/12/2026 : le programme doit
// répondre par une phrase). Chaque réponse est écrite et vérifiée à la main dans le texte officiel, jamais par
// un modèle ; elle est montrée avec les paragraphes officiels qui la prouvent (c), recopiés du Livre 1.
//
// c : paragraphes du texte français, « article#rang » (rang dans src/rgie/paragraphes.ts ; « #2-5 » = du 2 au 5).
//     Les paragraphes néerlandais et allemands qui correspondent sont retrouvés par outils/rgie-fiches-lier.mjs.
//     « tableau 4.11 = … » : seul le nom du tableau est montré, ses lignes servent au contrôle.
// q : façons de poser la question (séparées par |) ; r : la réponse. Rien qui ne soit écrit dans le texte cité.
// nl.c, de.c : paragraphes choisis à la main quand cette langue coupe le texte autrement.
// calibre : la réponse est calculée avec le tableau 4.11 si la question donne des ampères ou des mm².
// À chaque nouveau texte du RGIE : relire ce que le test « fiches » signale (veille-rgie/PROCEDURE.md).

export const FICHES = [
  // ——— Terre ———
  {
    id: 'terre-section',
    c: ['5.4.2.2#1-6', 'tableau 5.10 = 5.4.3.2#55-61'],
    fr: {
      q: 'section du conducteur de terre|quelle section de fil entre le piquet de terre et le tableau|section du fil de terre pour une nouvelle prise de terre|nouvelle terre avec piquets, quel câble de terre prendre|fil de terre 16 mm² ou 25 mm²|section du fil de terre|fil de terre pour un disjoncteur de 40 A|fil de terre pour un compteur de 63 A',
      r: 'Le conducteur de terre a une section d’au moins 16 mm² en cuivre s’il a un revêtement qui le protège contre la corrosion, et d’au moins 25 mm² en cuivre dans les autres cas. En aluminium ou en acier : au moins 50 mm² ; l’aluminium ne peut pas être enterré. Le fil vert-jaune d’un circuit est un autre fil : jusqu’à 16 mm², il a la même section que les conducteurs du circuit.',
    },
    nl: {
      c: { '5.4.3.2#55-61': '56-62' },
      q: 'doorsnede van de aardgeleider|welke doorsnede tussen aardpen en verdeelbord|dikte van de aarddraad voor een nieuwe aarding|aarding met aardpennen, welke kabel|aarddraad 16 mm² of 25 mm²|doorsnede van de aarddraad|draad van de aarding voor 40 A|aardingsdraad voor 63 A',
      r: 'De aardgeleider heeft een doorsnede van minstens 16 mm² in koper als hij een bekleding heeft die hem tegen corrosie beschermt, en minstens 25 mm² in koper in de andere gevallen. In aluminium of staal: minstens 50 mm²; aluminium mag niet in de grond. De groengele draad van een stroombaan is een andere draad: tot 16 mm² heeft hij dezelfde doorsnede als de geleiders van de stroombaan.',
    },
    de: {
      c: { '5.4.3.2#55-61': '57-63' },
      q: 'Querschnitt des Erdungsleiters|welcher Querschnitt zwischen Erdungsstab und Verteiler|Dicke des Erdungskabels für eine neue Erdung|Erdung mit Staberdern, welches Kabel|Erdungsleiter 16 mm² oder 25 mm²|Querschnitt des Erdungskabels|Erdungskabel für 40 A|Erdungsleiter bei 63 A',
      r: 'Der Erdungsleiter hat einen Querschnitt von mindestens 16 mm² Kupfer, wenn er eine Umhüllung zum Schutz gegen Korrosion hat, und mindestens 25 mm² Kupfer in den anderen Fällen. Aus Aluminium oder Stahl: mindestens 50 mm²; Aluminium darf nicht in die Erde verlegt werden. Der grün-gelbe Leiter eines Stromkreises ist ein anderer Leiter: Bis 16 mm² hat er denselben Querschnitt wie die Leiter des Stromkreises.',
    },
  },
  {
    id: 'terre-valeur',
    c: ['4.2.3.2#7', '4.2.4.3.b#16'],
    fr: {
      q: 'valeur de la prise de terre en ohms pour être conforme|résistance de terre maximum dans une habitation|combien d’ohms pour la terre à la réception|résistance de dispersion de la prise de terre exigée|la terre doit faire combien d’ohms|valeur de la terre',
      r: 'Dans une installation domestique, la résistance de dispersion de la prise de terre doit être inférieure à 100 ohms. Au-dessus de 30 ohms, il faut des protections différentielles en plus : au moins deux différentiels de 30 mA (ou moins), avec 16 prises au maximum chacun, et des différentiels de 100 mA au maximum pour les autres circuits.',
    },
    nl: {
      q: 'aardingsweerstand hoeveel ohm om goedgekeurd te worden|maximale waarde van de aarding in een woning|spreidingsweerstand van de aardverbinding|hoeveel ohm moet de aarding zijn bij de keuring|waarde van de aarding',
      r: 'In een huishoudelijke installatie moet de spreidingsweerstand van de aardverbinding lager zijn dan 100 ohm. Boven 30 ohm zijn er extra differentiëlen nodig: minstens twee van 30 mA (of minder), met elk hoogstens 16 contactdozen, en differentiëlen van hoogstens 100 mA voor de andere stroombanen.',
    },
    de: {
      q: 'Erdungswiderstand wie viel Ohm für die Abnahme|höchster Wert der Erdung in einer Wohnung|zulässiger Erdungswiderstand|wie viel Ohm muss die Erdung haben|Wert der Erdung',
      r: 'In einer Haushaltsanlage muss der Erdungswiderstand des Erders unter 100 Ohm liegen. Über 30 Ohm sind zusätzliche Fehlerstrom-Schutzeinrichtungen nötig: mindestens zwei mit 30 mA (oder weniger) mit je höchstens 16 Steckdosen, und solche mit höchstens 100 mA für die übrigen Stromkreise.',
    },
  },
  {
    id: 'terre-plus-30',
    c: ['4.2.4.3.b#16'],
    fr: {
      q: 'la terre est entre 30 et 100 ohms, que faut-il ajouter|terre supérieure à 30 ohms|ma résistance de terre dépasse 30 ohms|terre à 60 ohms est-ce que ça passe|quand faut-il deux différentiels 30 mA|ma mesure de terre est trop haute, que faire',
      r: 'Si la prise de terre dépasse 30 ohms (mais reste sous 100 ohms), il faut au moins deux différentiels à haute ou très haute sensibilité (30 mA ou moins), avec au maximum 16 prises chacun ; un appareil fixe compte comme une prise. Les autres circuits passent par au moins un différentiel de 100 mA au maximum, par circuit ou groupe de circuits.',
    },
    nl: {
      q: 'aarding tussen 30 en 100 ohm, wat moet erbij|aarding hoger dan 30 ohm|mijn aardingsweerstand is meer dan 30 ohm|wanneer zijn twee differentiëlen van 30 mA nodig|mijn aardingsmeting is te hoog, wat doen',
      r: 'Als de aarding hoger is dan 30 ohm (maar lager dan 100 ohm), zijn er minstens twee differentiëlen met grote of zeer grote gevoeligheid (30 mA of minder) nodig, met elk hoogstens 16 contactdozen; een vast toestel telt als een contactdoos. De andere stroombanen krijgen minstens een differentieel van hoogstens 100 mA per stroombaan of groep van stroombanen.',
    },
    de: {
      q: 'Erdung zwischen 30 und 100 Ohm, was kommt dazu|Erdung über 30 Ohm|mein Erdungswiderstand ist höher als 30 Ohm|wann braucht man zwei FI-Schalter 30 mA|meine Erdungsmessung ist zu hoch, was tun',
      r: 'Liegt der Erdungswiderstand über 30 Ohm (aber unter 100 Ohm), sind mindestens zwei Fehlerstrom-Schutzeinrichtungen mit hoher oder sehr hoher Empfindlichkeit (30 mA oder weniger) nötig, mit je höchstens 16 Steckdosen; ein ortsfestes Gerät zählt als Steckdose. Die übrigen Stromkreise erhalten mindestens eine mit höchstens 100 mA pro Stromkreis oder Gruppe von Stromkreisen.',
    },
  },
  {
    id: 'piquet-longueur',
    c: ['5.4.2.1.b.4.1#1'],
    fr: {
      q: 'quelle longueur de barre de terre|combien de mètres enfoncer un piquet de terre|longueur minimale d’une barre ou d’un piquet de terre|profondeur du piquet de terre|jusqu’à quelle profondeur planter la barre de terre',
      r: 'Une barre ou un piquet de terre a une longueur d’au moins 1,50 m, et la partie enfouie plus bas que 0,60 m sous le sol doit aussi mesurer au moins 1,50 m.',
    },
    nl: {
      q: 'hoe lang moet een aardingsstaaf zijn|hoeveel meter moet de aardpen in de grond|minimale lengte van aardstaaf of aardpen|diepte van de aardpen|tot welke diepte de aardpen inslaan',
      r: 'Een aardstaaf of aardpen is minstens 1,50 m lang, en het deel dat dieper dan 0,60 m onder de grond zit, moet ook minstens 1,50 m lang zijn.',
    },
    de: {
      q: 'wie lang muss ein Erdungsstab sein|wie tief muss der Staberder in die Erde|Mindestlänge von Erdungsstäben oder Erdungsstiften|Tiefe des Erdungsstabs|wie tief den Erdspieß einschlagen',
      r: 'Ein Erdungsstab oder Erdungsstift ist mindestens 1,50 m lang, und der Teil unterhalb von 0,60 m Tiefe muss ebenfalls mindestens 1,50 m lang sein.',
    },
  },
  {
    id: 'piquet-diametre',
    c: ['5.4.2.1.b.5#1'],
    fr: {
      q: 'diamètre d’une barre de terre|quelle épaisseur de piquet de terre|barre de terre en cuivre ou galvanisée quel diamètre',
      r: 'Une barre de terre est pleine et ronde : diamètre d’au moins 14 mm en cuivre ou en acier cuivré, et d’au moins 19 mm en acier galvanisé.',
    },
    nl: {
      q: 'diameter van een aardingsstaaf|hoe dik moet een aardstaaf zijn|aardstaaf in koper of gegalvaniseerd staal, welke diameter',
      r: 'Een aardstaaf is massief en rond: diameter van minstens 14 mm in koper of verkoperd staal, en minstens 19 mm in gegalvaniseerd staal.',
    },
    de: {
      q: 'Durchmesser eines Erdungsstabs|wie dick muss ein Erdungsstab sein|Erdungsstab aus Kupfer oder verzinktem Stahl, welcher Durchmesser',
      r: 'Ein Erdungsstab ist massiv und rund: Durchmesser mindestens 14 mm aus Kupfer oder verkupfertem Stahl und mindestens 19 mm aus galvanisiertem Stahl.',
    },
  },
  {
    id: 'terre-horizontale',
    c: ['5.4.2.1.b.3#1'],
    fr: {
      q: 'conducteur de terre enterré horizontalement|terre avec un câble de cuivre nu dans une tranchée|longueur de cuivre nu à enterrer pour faire une terre|profondeur du conducteur horizontal de terre',
      r: 'Un conducteur de terre enfoui à l’horizontale est un conducteur plein en cuivre nu ou plombé d’au moins 35 mm², placé à au moins 0,80 m de profondeur, sur une longueur d’au moins 15 m.',
    },
    nl: {
      q: 'horizontale aardgeleider in de grond|aarding met blanke koperdraad in een sleuf|hoeveel meter blank koper ingraven voor een aarding',
      r: 'Een horizontaal ingegraven geleider is een volle geleider in blank of verlood koper van minstens 35 mm², op minstens 0,80 m diepte en over een lengte van minstens 15 m.',
    },
    de: {
      c: { '5.4.2.1.b.3#1': '1-2' },
      q: 'waagerecht verlegter Erder|Erdung mit blankem Kupferleiter im Graben|wie viel Meter blankes Kupfer für eine Erdung',
      r: 'Ein waagerecht im Boden verlegter Leiter ist ein massiver Leiter aus blankem oder verbleitem Kupfer mit mindestens 35 mm², in mindestens 0,80 m Tiefe und mindestens 15 m lang.',
    },
  },
  {
    id: 'terre-boucle',
    c: ['5.4.2.1.b.1.1#1', '5.4.2.1.b.1.3#1'],
    fr: {
      q: 'quand la boucle de terre est-elle obligatoire|boucle à fond de fouille nouvelle construction|section du câble de la boucle de terre|terre sous les fondations d’une construction neuve|terre d’une maison neuve',
      r: 'Pour un nouveau bâtiment dont le fond de fouille des fondations atteint au moins 60 cm, même en partie, la prise de terre doit comporter au moins une boucle à fond de fouille, sous les murs extérieurs. Le conducteur de cette boucle a une section d’au moins 35 mm².',
    },
    nl: {
      q: 'wanneer is een aardingslus verplicht|aardingslus op de bodem van de bouwput nieuwbouw|doorsnede van de aardingslus|aarding onder de funderingen|aarding van een nieuwbouwwoning',
      r: 'Bij een nieuw gebouw waarvan de bouwput voor de funderingen, geheel of gedeeltelijk, minstens 60 cm diep is, moet de aardverbinding minstens één aardingslus op de bodem van de bouwput onder de buitenmuren hebben. De geleider van die lus heeft een doorsnede van minstens 35 mm².',
    },
    de: {
      q: 'wann ist ein Ringerder Pflicht|Ringerder auf der Baugrubensohle Neubau|Querschnitt des Ringerders|Erdung unter dem Fundament|Erdung eines Neubaus',
      r: 'Bei einem neuen Gebäude, dessen Baugrubensohle für das Fundament ganz oder teilweise mindestens 60 cm tief liegt, muss der Erder mindestens eine Schlaufe auf der Baugrubensohle unter den Außenmauern haben. Der Leiter dieses Ringerders hat mindestens 35 mm² Querschnitt.',
    },
  },
  {
    id: 'terre-immeuble',
    c: ['5.4.2.1.c.1#1', '5.4.2.1.c.2#1'],
    fr: {
      q: 'terre commune dans un immeuble à appartements|valeur de la terre d’un immeuble|prise de terre commune à plusieurs appartements',
      r: 'Un immeuble à appartements construit à partir du 1er juin 2020 a une prise de terre commune, dont la résistance de dispersion ne dépasse pas 30 ohms.',
    },
    nl: {
      q: 'gemeenschappelijke aarding in een appartementsgebouw|waarde van de aarding van een appartementsgebouw|gemeenschappelijke aardverbinding voor meerdere appartementen',
      r: 'Een appartementsgebouw dat vanaf 1 juni 2020 gebouwd is, heeft een gemeenschappelijke aardverbinding met een spreidingsweerstand van hoogstens 30 ohm.',
    },
    de: {
      q: 'gemeinsame Erdung in einem Appartementhaus|Erdungswert eines Mehrfamilienhauses|gemeinsamer Erder für mehrere Wohnungen',
      r: 'Ein ab dem 1. Juni 2020 errichtetes Appartementhaus hat einen gemeinsamen Erder mit einem Erdungswiderstand von höchstens 30 Ohm.',
    },
  },
  {
    id: 'terre-sectionneur',
    c: ['5.4.3.5#2'],
    fr: {
      q: 'sectionneur de terre obligatoire|barrette de coupure de terre|peut-on ouvrir la barrette de terre à la main|comment mesurer la terre, faut-il un sectionneur',
      r: 'Il faut un dispositif de coupure de la terre (sectionneur de terre) pour pouvoir mesurer la prise de terre, et il ne peut être démonté qu’avec un outil.',
    },
    nl: {
      q: 'aardingsonderbreker verplicht|aardonderbreker|mag de aardingsonderbreker met de hand los|hoe de aarding meten, is een onderbreker nodig',
      r: 'Er is een onderbrekingsinrichting voor de aarding (aardonderbreker) nodig om de aardverbinding te kunnen meten, en die mag alleen met gereedschap losgemaakt kunnen worden.',
    },
    de: {
      q: 'Erdungstrenner Pflicht|Erdungsschalter Trennlasche|darf man die Erdungstrennlasche von Hand öffnen|wie misst man die Erdung, braucht man einen Trenner',
      r: 'Um den Erder messen zu können, ist eine Trennvorrichtung (Erdungsschalter) nötig, und sie darf nur mit einem Werkzeug abnehmbar sein.',
    },
  },
  // ——— Prises et éclairage ———
  {
    id: 'prises-max',
    ok: [16, 20], // les deux calibres habituels, pour dire que le nombre n'en dépend pas
    c: ['5.3.5.2.b#2'],
    fr: {
      q: 'nombre maximum de points de prise par circuit|combien de prises de courant sur un disjoncteur 16 A|combien de prises sur un disjoncteur 20 ampères|limite de socles de prise par circuit|une prise double compte comme une seule prise|huit prises par circuit|jusqu’à combien de prises sur une même protection|combien de prises sur un circuit',
      r: 'Dans une installation domestique, un circuit porte au maximum 8 prises de courant, que le disjoncteur soit de 16 A ou de 20 A. Une prise multiple (double, triple) compte pour une seule.',
    },
    nl: {
      q: 'maximum aantal contactdozen per stroombaan|hoeveel stopcontacten op een automaat van 16 A|hoeveel stopcontacten op een zekering van 20 ampère|telt een dubbel stopcontact als één|acht stopcontacten per kring|tot hoeveel stopcontacten op één beveiliging|hoeveel stopcontacten op een kring',
      r: 'In een huishoudelijke installatie heeft een stroombaan (kring) hoogstens 8 contactdozen, of de automaat nu 16 A of 20 A is. Een meervoudige contactdoos (dubbel, driedubbel) telt als één.',
    },
    de: {
      q: 'höchste Zahl von Steckdosen je Stromkreis|wie viele Steckdosen an einem 16 A Leitungsschutzschalter|wie viele Steckdosen an einer 20 Ampere Sicherung|zählt eine Doppelsteckdose als eine|acht Steckdosen pro Stromkreis|bis zu wie viele Steckdosen an einer Sicherung|wie viele Steckdosen auf einem Stromkreis',
      r: 'In einer Haushaltsanlage hat ein Stromkreis höchstens 8 Steckdosen, egal ob der Leitungsschutzschalter 16 A oder 20 A hat. Eine Mehrfachsteckdose (doppelt, dreifach) zählt als eine.',
    },
  },
  {
    id: 'mixte',
    c: ['5.3.5.2.b#4', '5.3.5.2.b#2'],
    fr: {
      q: 'circuit mixte prises et éclairage combien de points|lampes et prises sur le même disjoncteur|mélanger éclairage et prises de courant|nombre maximum de points sur un circuit mixte|ajouter une lampe sur un circuit de prises|combien de points sur un circuit mixte',
      r: 'Prises et éclairage peuvent être sur le même circuit, mais ce circuit suit alors les règles des circuits de prises : 8 points au maximum. Une lampe, ou un groupe de lampes commandé par le même interrupteur, compte pour une prise.',
    },
    nl: {
      q: 'gemengde kring stopcontacten en verlichting hoeveel punten|lampen en stopcontacten op dezelfde automaat|verlichting en contactdozen mengen|maximum aantal punten op een gemengde stroombaan|een lamp aansluiten op een kring met stopcontacten|hoeveel punten op een gemengde kring',
      r: 'Contactdozen en verlichting mogen op dezelfde stroombaan, maar dan gelden de regels van de stroombanen met contactdozen: hoogstens 8 punten. Een lamp, of een groep lampen die door dezelfde schakelaar bediend wordt, telt als één contactdoos.',
    },
    de: {
      q: 'gemischter Stromkreis Steckdosen und Beleuchtung wie viele Punkte|Lampen und Steckdosen an derselben Sicherung|Beleuchtung und Steckdosen mischen|Höchstzahl von Punkten auf einem gemischten Stromkreis|eine Lampe an einen Steckdosenstromkreis anschließen|wie viele Punkte auf einem gemischten Stromkreis',
      r: 'Steckdosen und Beleuchtung dürfen auf demselben Stromkreis liegen; dann gelten die Regeln der Steckdosenstromkreise: höchstens 8 Punkte. Eine Lampe oder eine Gruppe von Lampen, die vom selben Schalter bedient wird, zählt als eine Steckdose.',
    },
  },
  {
    id: 'eclairage-points',
    c: ['5.3.5.2.b#2-4'],
    fr: {
      q: 'combien de lampes sur un circuit d’éclairage|nombre maximum de points lumineux par circuit|combien de spots sur un disjoncteur 16 A|limite de points lumineux sur un circuit|y a-t-il une limite au nombre de lampes',
      r: 'Le Livre 1 ne fixe pas de nombre maximum de points lumineux pour un circuit qui ne porte que de l’éclairage. La limite de 8 vaut pour les prises et pour les circuits mixtes, où un groupe de lampes commandé par le même interrupteur compte pour une prise.',
    },
    nl: {
      q: 'hoeveel lampen op een verlichtingskring|maximum aantal lichtpunten per kring|hoeveel spots op een automaat van 16 A|limiet aan lichtpunten op een stroombaan|is er een grens aan het aantal lampen',
      r: 'Boek 1 legt geen maximum aantal lichtpunten vast voor een stroombaan met alleen verlichting. De grens van 8 geldt voor contactdozen en voor gemengde stroombanen, waar een groep lampen met dezelfde schakelaar als één contactdoos telt.',
    },
    de: {
      q: 'wie viele Lampen auf einem Lichtstromkreis|Höchstzahl der Lichtpunkte pro Stromkreis|wie viele Spots an einem 16 A Automaten|Grenze für Leuchten auf einem Stromkreis|gibt es eine Grenze für die Zahl der Lampen',
      r: 'Buch 1 legt keine Höchstzahl von Lichtpunkten für einen reinen Beleuchtungsstromkreis fest. Die Grenze von 8 gilt für Steckdosen und für gemischte Stromkreise, in denen eine Gruppe von Lampen mit demselben Schalter als eine Steckdose zählt.',
    },
  },
  {
    id: 'eclairage-circuits',
    c: ['5.3.5.2.b#3'],
    fr: {
      q: 'nombre minimum de circuits d’éclairage|faut-il deux circuits de lumière|un seul circuit d’éclairage pour toute la maison|au moins deux circuits pour les lampes',
      r: 'Une habitation de plus de deux locaux doit avoir au moins deux circuits distincts pour l’éclairage.',
    },
    nl: {
      q: 'minimum aantal verlichtingskringen|zijn twee kringen voor licht nodig|één verlichtingskring voor het hele huis|minstens twee stroombanen voor de lampen',
      r: 'Een woning met meer dan twee lokalen moet minstens twee afzonderlijke stroombanen voor de verlichting hebben.',
    },
    de: {
      q: 'Mindestzahl der Beleuchtungsstromkreise|braucht man zwei Stromkreise für Licht|nur ein Lichtstromkreis für das ganze Haus|mindestens zwei Stromkreise für Lampen',
      r: 'Eine Wohnung mit mehr als zwei Räumen muss mindestens zwei getrennte Stromkreise für die Beleuchtung haben.',
    },
  },
  {
    id: 'prise-terre',
    c: ['5.3.5.2.b#1'],
    fr: {
      q: 'prise sans terre autorisée|obligation d’une prise avec broche de terre|faut-il la terre sur chaque prise|prise de courant avec contact de terre',
      r: 'Dans une habitation, toutes les prises doivent avoir un contact de terre relié au conducteur de protection, sauf les prises en très basse tension de sécurité et une prise alimentée par son propre transformateur de séparation.',
    },
    nl: {
      q: 'stopcontact zonder aarding toegelaten|moet elk stopcontact een aardpen hebben|is aarding op elk stopcontact verplicht|contactdoos met aardingscontact',
      r: 'In een woning moeten alle contactdozen een aardingscontact hebben dat met de beschermingsgeleider verbonden is, behalve contactdozen op zeer lage veiligheidsspanning en een contactdoos met een eigen beschermingstransformator.',
    },
    de: {
      q: 'Steckdose ohne Erdung erlaubt|muss jede Steckdose einen Schutzkontakt haben|ist Erdung an jeder Steckdose Pflicht|Steckdose mit Erdungskontakt',
      r: 'In einer Wohnung müssen alle Steckdosen einen Erdungskontakt haben, der mit dem Schutzleiter verbunden ist, außer Steckdosen mit Sicherheitskleinspannung und einer Steckdose mit eigenem Trenntransformator.',
    },
  },
  {
    id: 'prise-ip',
    c: ['5.3.5.2.a#1-3'],
    fr: {
      q: 'prise avec sécurité enfant obligatoire|degré de protection des prises de courant|prise à éclipses protection des enfants|quel type de prise est autorisé dans une maison',
      r: 'Une prise jusqu’à 16 A et 250 V doit avoir un degré de protection d’au moins IPXX-D (un fil de 1 mm ne peut pas toucher une partie sous tension), et les prises jusqu’à 32 A et 400 V suivent la norme NBN C 61-112-1.',
    },
    nl: {
      q: 'stopcontact met kinderbeveiliging verplicht|beschermingsgraad van stopcontacten|kindveilige contactdoos|welk type stopcontact mag in een huis',
      r: 'Een contactdoos tot 16 A en 250 V moet minstens beschermingsgraad IPXX-D hebben (een draad van 1 mm kan geen deel onder spanning raken), en contactdozen tot 32 A en 400 V volgen de norm NBN C 61-112-1.',
    },
    de: {
      q: 'Steckdose mit Kindersicherung Pflicht|Schutzart der Steckdosen|kindersichere Steckdose|welcher Steckdosentyp ist im Haus erlaubt',
      r: 'Eine Steckdose bis 16 A und 250 V muss mindestens die Schutzart IPXX-D haben (ein Draht von 1 mm kann kein spannungsführendes Teil berühren), und Steckdosen bis 32 A und 400 V folgen der Norm NBN C 61-112-1.',
    },
  },
  {
    id: 'prise-cuisine',
    c: ['7.1.1.1#2-3', '2.10.3#12', 'tableau 5.4 = 5.3.2.2#2-4'],
    fr: {
      q: 'prise à côté de l’évier ou de la plaque de cuisson dans une cuisine|distance entre une prise et l’évier de la cuisine|prises de courant au-dessus du plan de travail près de l’eau',
      r: 'Le Livre 1 ne fixe aucune distance entre une prise et l’évier ou la plaque de cuisson d’une cuisine : les volumes de protection ne valent que pour les lieux avec une baignoire ou une douche, et pour les piscines. Certaines cuisines sont « temporairement humides » (AD2) : le matériel électrique y est alors au moins IPX1.',
    },
    nl: {
      c: { '2.10.3#12': '11' },
      q: 'stopcontact naast de gootsteen of de kookplaat in de keuken|afstand tussen een stopcontact en de gootsteen|stopcontacten boven het werkblad dicht bij water',
      r: 'Boek 1 legt geen afstand vast tussen een stopcontact en de gootsteen of de kookplaat van een keuken: de beschermingsvolumes gelden alleen voor ruimten met een bad of een douche, en voor zwembaden. Sommige keukens zijn “tijdelijk vochtig” (AD2): het elektrisch materieel is er dan minstens IPX1.',
    },
    de: {
      c: { '2.10.3#12': '15-17' },
      q: 'Steckdose neben der Spüle oder dem Kochfeld in der Küche|Abstand zwischen Steckdose und Küchenspüle|Steckdosen über der Arbeitsplatte in Wassernähe',
      r: 'Buch 1 legt keinen Abstand zwischen einer Steckdose und der Spüle oder dem Kochfeld einer Küche fest: Die Schutzbereiche gelten nur für Räume mit Badewanne oder Dusche und für Schwimmbäder. Manche Küchen sind „vorübergehend feucht“ (AD2): Elektrische Betriebsmittel haben dort mindestens IPX1.',
    },
  },
  {
    id: 'hauteurs',
    c: ['5.3.5.2.a#14'],
    fr: {
      q: 'hauteur des prises de courant par rapport au sol|à quelle hauteur placer les interrupteurs|hauteur minimum d’une prise dans une chambre|distance entre la prise et le sol fini',
      r: 'Le Livre 1 ne donne pas de hauteur pour les prises et les interrupteurs d’une habitation, en dehors des salles de bain et des piscines, où les volumes comptent. Il demande qu’une prise encastrée soit logée dans une boîte.',
    },
    nl: {
      q: 'hoogte van stopcontacten boven de vloer|op welke hoogte schakelaars plaatsen|minimale hoogte van een stopcontact in een slaapkamer|afstand tussen stopcontact en vloer',
      r: 'Boek 1 geeft geen hoogte voor contactdozen en schakelaars in een woning, behalve in badkamers en bij zwembaden, waar de volumes tellen. Het vraagt wel dat een ingebouwde contactdoos in een doos zit.',
    },
    de: {
      q: 'Höhe der Steckdosen über dem Boden|in welcher Höhe Schalter anbringen|Mindesthöhe einer Steckdose im Schlafzimmer|Abstand zwischen Steckdose und Fußboden',
      r: 'Buch 1 nennt keine Höhe für Steckdosen und Schalter in einer Wohnung, außer in Badezimmern und bei Schwimmbecken, wo die Volumen zählen. Eine Unterputz-Steckdose muss jedoch in einer Dose sitzen.',
    },
  },
  {
    id: 'interrupteur-unipolaire',
    c: ['5.3.5.4.b#2'],
    fr: {
      q: 'interrupteur unipolaire ou bipolaire pour une lampe|un interrupteur peut-il couper un seul fil|faut-il des interrupteurs bipolaires|couper seulement la phase avec l’interrupteur',
      r: 'Un interrupteur qui coupe un seul conducteur est permis si, plus haut dans le même circuit, un dispositif bipolaire (par exemple le disjoncteur) permet de couper tout le circuit pour le sectionner.',
    },
    nl: {
      q: 'enkelpolige of tweepolige schakelaar voor een lamp|mag een schakelaar maar één draad onderbreken|zijn tweepolige schakelaars nodig|alleen de fase schakelen',
      r: 'Een schakelaar die maar één geleider onderbreekt, mag als er stroomopwaarts in dezelfde stroombaan een tweepolige onderbrekingsinrichting met scheidingsfunctie is (bijvoorbeeld de automaat).',
    },
    de: {
      q: 'einpoliger oder zweipoliger Schalter für eine Lampe|darf ein Schalter nur einen Draht trennen|braucht man zweipolige Schalter|nur die Phase schalten',
      r: 'Ein Schalter, der nur einen Leiter trennt, ist erlaubt, wenn davor im selben Stromkreis eine zweipolige Schalteinrichtung mit Trennfunktion vorhanden ist (zum Beispiel der Leitungsschutzschalter).',
    },
  },
  // ——— Sections et disjoncteurs ———
  {
    id: 'calibre',
    calibre: true,
    c: ['4.4.1.4#10', 'tableau 4.11 = 4.4.1.4#13-23', '5.2.1.2#15'],
    fr: {
      q: 'section du câble en fonction du disjoncteur|quelle section pour un disjoncteur 32 A|quel fil pour 25 ampères|disjoncteur maximum pour une section de 6 mm²|calibre du fusible selon la section|combien d’ampères supporte un fil de 2,5 mm²|câble pour un disjoncteur de 63 A|quel disjoncteur mettre sur du 1,5 mm²|section de fil pour 20 A',
      r: 'Dans une installation domestique, le disjoncteur maximum dépend de la section : 1,5 mm² = 16 A, 2,5 mm² = 20 A, 4 mm² = 25 A, 6 mm² = 40 A, 10 mm² = 63 A, 16 mm² = 80 A, 25 mm² = 100 A, 35 mm² = 125 A. Avec un fusible, c’est moins : 10, 16, 20, 32, 50, 63, 80 et 100 A.',
    },
    nl: {
      c: { '5.2.1.2#15': '16' },
      q: 'doorsnede van de kabel volgens de automaat|welke doorsnede voor een automaat van 40 A|welke draad voor 25 ampère|maximale automaat voor een doorsnede van 6 mm²|zekering volgens de doorsnede|hoeveel ampère kan een draad van 2,5 mm² aan|kabel voor een automaat van 63 A|welke automaat op 1,5 mm²',
      r: 'In een huishoudelijke installatie hangt de maximale automaat af van de doorsnede: 1,5 mm² = 16 A, 2,5 mm² = 20 A, 4 mm² = 25 A, 6 mm² = 40 A, 10 mm² = 63 A, 16 mm² = 80 A, 25 mm² = 100 A, 35 mm² = 125 A. Met een smeltzekering is het minder: 10, 16, 20, 32, 50, 63, 80 en 100 A.',
    },
    de: {
      q: 'Kabelquerschnitt je nach Leitungsschutzschalter|welcher Querschnitt für einen 40 A Automaten|welche Leitung für 25 Ampere|größter Automat für 6 mm²|Sicherung je nach Querschnitt|wie viel Ampere verträgt ein 2,5 mm² Leiter|Kabel für einen 63 A Automaten|welcher Automat für 1,5 mm²',
      r: 'In einer Haushaltsanlage hängt der größte Leitungsschutzschalter vom Querschnitt ab: 1,5 mm² = 16 A, 2,5 mm² = 20 A, 4 mm² = 25 A, 6 mm² = 40 A, 10 mm² = 63 A, 16 mm² = 80 A, 25 mm² = 100 A, 35 mm² = 125 A. Mit einer Schmelzsicherung ist es weniger: 10, 16, 20, 32, 50, 63, 80 und 100 A.',
    },
  },
  {
    id: 'cable-compteur',
    calibre: true,
    c: ['4.4.1.4#10', 'tableau 4.11 = 4.4.1.4#13-23'],
    fr: {
      q: 'section du câble entre le compteur et le tableau|câble d’alimentation du tableau électrique|quel câble entre le compteur et le coffret|alimentation d’un tableau divisionnaire section',
      r: 'Le Livre 1 ne donne pas de section spéciale pour le câble entre le compteur et le tableau : comme pour tout câble d’une installation domestique, elle dépend du disjoncteur qui le protège, au moins 6 mm² pour 40 A, 10 mm² pour 63 A, 16 mm² pour 80 A. Le gestionnaire de réseau peut avoir ses propres exigences, qui ne sont pas dans le RGIE.',
    },
    nl: {
      q: 'doorsnede van de kabel tussen de teller en het verdeelbord|voedingskabel van de zekeringkast|welke kabel tussen meter en kast|voeding van een onderverdeelbord doorsnede',
      r: 'Boek 1 geeft geen speciale doorsnede voor de kabel tussen de teller en het verdeelbord: zoals voor elke kabel van een huishoudelijke installatie hangt ze af van de automaat die hem beschermt, minstens 6 mm² voor 40 A, 10 mm² voor 63 A, 16 mm² voor 80 A. De netbeheerder kan eigen eisen hebben, die niet in het AREI staan.',
    },
    de: {
      q: 'Querschnitt des Kabels zwischen Zähler und Verteiler|Zuleitung zum Sicherungskasten|welches Kabel zwischen Zähler und Schaltschrank|Zuleitung eines Unterverteilers Querschnitt',
      r: 'Buch 1 nennt keinen besonderen Querschnitt für das Kabel zwischen Zähler und Verteiler: Wie bei jedem Kabel einer Haushaltsanlage hängt er vom Leitungsschutzschalter ab, der es schützt, mindestens 6 mm² für 40 A, 10 mm² für 63 A, 16 mm² für 80 A. Der Netzbetreiber kann eigene Anforderungen haben, die nicht im AREI stehen.',
    },
  },
  {
    id: 'section-prises',
    c: ['5.2.1.2#15', '5.2.1.2#19-20'],
    fr: {
      q: 'section minimale pour un circuit de prises|fil pour les prises de courant|peut-on alimenter une prise en 1,5 mm²|section minimum des conducteurs dans une maison',
      r: 'Un circuit qui alimente des prises a des conducteurs d’au moins 2,5 mm². Le 1,5 mm² est réservé aux circuits sans prise, comme l’éclairage.',
    },
    nl: {
      c: { '5.2.1.2#15': '16' },
      q: 'minimale doorsnede voor een kring met stopcontacten|draad voor stopcontacten|mag een stopcontact met 1,5 mm² gevoed worden|minimale doorsnede van de geleiders in een huis',
      r: 'Een stroombaan met contactdozen heeft geleiders van minstens 2,5 mm². 1,5 mm² is voorbehouden voor stroombanen zonder contactdoos, zoals verlichting.',
    },
    de: {
      c: { '5.2.1.2#19-20': '19-20' },
      q: 'Mindestquerschnitt für einen Steckdosenstromkreis|Leitung für Steckdosen|darf eine Steckdose mit 1,5 mm² versorgt werden|Mindestquerschnitt der Leiter im Haus',
      r: 'Ein Stromkreis mit Steckdosen hat Leiter von mindestens 2,5 mm². 1,5 mm² ist Stromkreisen ohne Steckdose vorbehalten, zum Beispiel der Beleuchtung.',
    },
  },
  {
    id: 'section-eclairage',
    c: ['5.2.1.2#19-20'],
    fr: {
      q: 'section minimale pour un circuit d’éclairage|fil pour les lampes|peut-on mettre du 1,5 mm² pour les lampes|section des fils de lumière',
      r: 'Un circuit d’éclairage peut être en 1,5 mm² au minimum, à condition qu’il n’y ait pas de prise de courant dessus. S’il y a des prises, il faut au moins 2,5 mm².',
    },
    nl: {
      q: 'minimale doorsnede voor een verlichtingskring|draad voor de lampen|mag 1,5 mm² voor de lampen|doorsnede van lichtdraden',
      r: 'Een verlichtingskring mag in minstens 1,5 mm², op voorwaarde dat er geen contactdoos op zit. Met contactdozen is minstens 2,5 mm² nodig.',
    },
    de: {
      c: { '5.2.1.2#19-20': '19-20' },
      q: 'Mindestquerschnitt für einen Beleuchtungsstromkreis|Leitung für Lampen|darf man 1,5 mm² für Lampen nehmen|Querschnitt der Lichtleitungen',
      r: 'Ein Beleuchtungsstromkreis darf mindestens 1,5 mm² haben, wenn keine Steckdose daran angeschlossen ist. Mit Steckdosen sind mindestens 2,5 mm² nötig.',
    },
  },
  {
    id: 'section-commande',
    c: ['5.2.1.2#23-24'],
    fr: {
      q: 'section des fils de commande bouton-poussoir télérupteur|fil de commande 0,5 mm²|section minimale pour la domotique et la signalisation|câble pour boutons poussoirs',
      r: 'Les circuits de commande, de contrôle, de signalisation et de mesure peuvent être câblés en 0,5 mm² au minimum.',
    },
    nl: {
      q: 'doorsnede van stuurdraden drukknop teleruptor|stuurdraad 0,5 mm²|minimale doorsnede voor domotica en signalisatie|kabel voor drukknoppen',
      r: 'Stroombanen voor sturing, controle, signalisatie en meting mogen in minstens 0,5 mm² bekabeld worden.',
    },
    de: {
      c: { '5.2.1.2#23-24': '24-25' },
      q: 'Querschnitt der Steuerleitungen Taster Stromstoßschalter|Steuerleitung 0,5 mm²|Mindestquerschnitt für Hausautomation und Meldung|Kabel für Taster',
      r: 'Steuer-, Kontroll-, Melde- und Messstromkreise dürfen mit mindestens 0,5 mm² verdrahtet werden.',
    },
  },
  {
    id: 'circuits-dedies',
    c: ['5.2.1.2#25'],
    fr: {
      q: 'quels appareils ont besoin d’un circuit dédié|circuit spécial pour lave-linge, lave-vaisselle, sèche-linge|un circuit seul pour le four|appareil de plus de 2600 W circuit séparé|circuit individuel pour la taque de cuisson|un gros appareil peut-il partager le circuit des prises|four sur un circuit séparé|lave-linge et sèche-linge sur le même disjoncteur|quel câble tirer pour une plaque à induction|lave-vaisselle sur le circuit des prises de la cuisine',
      r: 'Le lave-linge, le lave-vaisselle, le sèche-linge, la cuisinière, la taque de cuisson et le four électriques ont chacun leur propre circuit. C’est aussi le cas de tout appareil à poste fixe de 2600 W ou plus. La section est choisie d’après la puissance de l’appareil.',
    },
    nl: {
      q: 'welke toestellen hebben een aparte stroombaan nodig|aparte kring voor wasmachine, vaatwasser, droogkast|een eigen kring voor de oven|toestel van meer dan 2600 W aparte kring|eigen stroombaan voor de kookplaat|kan een groot toestel op de kring van de stopcontacten|oven op een aparte kring|wasmachine en droogkast op dezelfde automaat|welke kabel voor een inductiekookplaat|vaatwasser op de kring van de keukenstopcontacten',
      r: 'De wasmachine, de vaatwasser, de droogkast, het elektrisch fornuis, de elektrische kookplaat en de elektrische oven hebben elk hun eigen stroombaan. Dat geldt ook voor elk vast opgesteld toestel van 2600 W of meer. De doorsnede wordt gekozen volgens het vermogen van het toestel.',
    },
    de: {
      q: 'welche Geräte brauchen einen eigenen Stromkreis|eigener Stromkreis für Waschmaschine, Geschirrspüler, Trockner|eigener Stromkreis für den Backofen|Gerät über 2600 W getrennter Stromkreis|eigener Stromkreis für das Kochfeld|darf ein großes Gerät mit an den Steckdosenstromkreis|Backofen auf eigenem Stromkreis|Waschmaschine und Trockner am selben Automaten|welches Kabel für ein Induktionskochfeld|Geschirrspüler am Stromkreis der Küchensteckdosen',
      r: 'Waschmaschine, Geschirrspüler, Wäschetrockner, Elektroherd, elektrisches Kochfeld und Elektrobackofen haben jeweils einen eigenen Stromkreis. Das gilt auch für jedes Gerät mit festem Standplatz ab 2600 W. Der Querschnitt richtet sich nach der Leistung des Geräts.',
    },
  },
  {
    id: 'chauffage-circuit',
    c: ['5.2.1.2#25'],
    fr: {
      q: 'circuit pour un chauffage électrique|radiateurs électriques sur un circuit séparé|convecteur électrique fixe quel circuit',
      r: 'Les appareils d’un chauffage électrique fixe sont alimentés par un ou plusieurs circuits qui ne servent qu’à eux, avec une section choisie d’après leur puissance.',
    },
    nl: {
      q: 'stroombaan voor elektrische verwarming|elektrische radiatoren op een aparte kring|vaste elektrische convector welke kring',
      r: 'De toestellen van een vaste elektrische verwarming worden gevoed door een of meer stroombanen die alleen daarvoor dienen, met een doorsnede volgens hun vermogen.',
    },
    de: {
      q: 'Stromkreis für Elektroheizung|elektrische Heizkörper auf eigenem Stromkreis|fester Elektrokonvektor welcher Stromkreis',
      r: 'Die Geräte einer fest installierten Elektroheizung werden über einen oder mehrere eigene Stromkreise versorgt, mit einem Querschnitt nach ihrer Leistung.',
    },
  },
  {
    id: 'chute-tension',
    c: ['5.2.5#1'],
    fr: {
      q: 'pourcentage de chute de tension admis|chute de tension 3 % ou 5 %|perte de tension dans un long câble',
      r: 'Le Livre 1 ne donne pas de pourcentage : il demande de limiter la chute de tension aux valeurs des règles de l’art.',
    },
    nl: {
      q: 'toegelaten spanningsval in procent|spanningsval 3 % of 5 %|spanningsverlies in een lange kabel',
      r: 'Boek 1 geeft geen percentage: het vraagt de spanningsval te beperken tot de waarden van de regels van goed vakmanschap.',
    },
    de: {
      q: 'zulässiger Spannungsfall in Prozent|Spannungsabfall 3 % oder 5 %|Spannungsverlust in einem langen Kabel',
      r: 'Buch 1 nennt keinen Prozentsatz: Der Spannungsfall ist auf die Werte der Regeln der Technik zu begrenzen.',
    },
  },
  {
    id: 'tensions-melangees',
    c: ['5.2.1.3#1-2'],
    fr: {
      q: 'câble téléphone et courant 230 V dans le même conduit|plusieurs tensions dans un même tube|réseau informatique et électricité ensemble dans une gaine|mélanger très basse tension et basse tension',
      r: 'Des circuits de tensions différentes peuvent être dans un même câble ou groupe de conducteurs si tous les conducteurs sont isolés pour la tension la plus élevée présente, et si l’on évite qu’un contact entre eux soit dangereux.',
    },
    nl: {
      q: 'telefoonkabel en 230 V in dezelfde buis|verschillende spanningen in één buis|netwerkkabel en elektriciteit samen in een buis|zeer lage spanning en laagspanning mengen',
      r: 'Stroombanen met verschillende spanningen mogen in dezelfde kabel of groep van geleiders als alle geleiders geïsoleerd zijn voor de hoogste aanwezige spanning, en als een onderling contact geen gevaar kan geven.',
    },
    de: {
      q: 'Telefonkabel und 230 V im selben Rohr|verschiedene Spannungen in einem Rohr|Netzwerkkabel und Strom zusammen in einem Rohr|Kleinspannung und Niederspannung mischen',
      r: 'Stromkreise mit verschiedenen Spannungen dürfen im selben Kabel oder in derselben Leitergruppe liegen, wenn alle Leiter für die höchste vorhandene Spannung isoliert sind und ein Kontakt zwischen ihnen keine Gefahr verursacht.',
    },
  },
  // ——— Différentiels ———
  {
    id: 'diff-30-circuits',
    c: ['4.2.4.3.b#4-9', '2.6.4#5'],
    fr: {
      q: 'quels circuits derrière le différentiel 30 mA|différentiel haute sensibilité pour quels circuits|faut-il un 30 mA pour l’éclairage et les prises|circuits à protéger par un différentiel 30 mA|nombre maximum de circuits par différentiel|combien de disjoncteurs sous un différentiel 30 mA|limite de circuits par différentiel',
      r: 'Dans une installation domestique, derrière le différentiel de tête, au moins un différentiel de 30 mA (ou moins) protège les prises, l’éclairage, la salle de bain (baignoire ou douche), le lave-linge, le sèche-linge et le lave-vaisselle. Chacun de ces différentiels a au maximum 8 circuits.',
    },
    nl: {
      q: 'welke kringen achter de differentieel van 30 mA|differentieel met grote gevoeligheid voor welke stroombanen|is 30 mA nodig voor verlichting en stopcontacten|te beveiligen kringen met 30 mA|maximum aantal kringen per differentieel|hoeveel automaten onder een differentieel van 30 mA|limiet aan stroombanen per differentieel',
      r: 'In een huishoudelijke installatie, achter de hoofddifferentieel, beschermt minstens één differentieel van 30 mA (of minder) de contactdozen, de verlichting, de badkamer (bad of douche), de wasmachine, de droogkast en de vaatwasser. Elk van die differentiëlen heeft hoogstens 8 stroombanen.',
    },
    de: {
      q: 'welche Stromkreise hinter dem 30 mA FI|FI mit hoher Empfindlichkeit für welche Stromkreise|braucht man 30 mA für Licht und Steckdosen|mit 30 mA zu schützende Stromkreise|Höchstzahl der Stromkreise pro FI|wie viele Automaten unter einem 30 mA FI|Grenze für Stromkreise je Fehlerstromschutzschalter',
      r: 'In einer Haushaltsanlage schützt hinter der Haupt-Fehlerstrom-Schutzeinrichtung mindestens eine mit 30 mA (oder weniger) die Steckdosen, die Beleuchtung, das Badezimmer (Badewanne oder Dusche), Waschmaschine, Wäschetrockner und Geschirrspüler. Jede dieser Einrichtungen hat höchstens 8 Stromkreise.',
    },
  },
  {
    id: 'diff-tete',
    c: ['4.2.4.3.b#1', '5.3.5.3.a#2'],
    fr: {
      q: 'différentiel de tête obligatoire 300 mA|sensibilité du différentiel principal|différentiel au début de l’installation|quel différentiel après le compteur',
      r: 'Au début d’une installation domestique, il faut au moins un différentiel de 300 mA au maximum, de type A au moins et d’au moins 40 A.',
    },
    nl: {
      q: 'hoofddifferentieel 300 mA verplicht|gevoeligheid van de hoofddifferentieel|differentieel aan het begin van de installatie|welke differentieel na de teller',
      r: 'Aan het begin van een huishoudelijke installatie is minstens één differentieel van hoogstens 300 mA nodig, minstens type A en minstens 40 A.',
    },
    de: {
      q: 'Haupt-FI 300 mA Pflicht|Empfindlichkeit des Haupt-FI|Fehlerstromschutz am Anfang der Anlage|welcher FI nach dem Zähler',
      r: 'Am Anfang einer Haushaltsanlage ist mindestens eine Fehlerstrom-Schutzeinrichtung mit höchstens 300 mA nötig, mindestens Typ A und mindestens 40 A.',
    },
  },
  {
    id: 'diff-type',
    c: ['5.3.5.3.a#2'],
    fr: {
      q: 'type A obligatoire pour un différentiel|différentiel type AC interdit|quel type de différentiel dans une maison|courant nominal du différentiel 40 A|différentiel 25 A ou 40 A',
      r: 'Dans une habitation, les différentiels sont au moins de type A (le type AC ne suffit pas). Ceux placés en tête de l’installation ont un courant nominal d’au moins 40 A.',
    },
    nl: {
      q: 'type A verplicht voor een differentieel|differentieel type AC verboden|welk type differentieel in een huis|nominale stroom van de differentieel 40 A|differentieel 25 A of 40 A',
      r: 'In een woning zijn de differentiëlen minstens van type A (type AC volstaat niet). Die aan het begin van de installatie hebben een nominale stroom van minstens 40 A.',
    },
    de: {
      q: 'Typ A Pflicht beim FI|FI Typ AC verboten|welcher FI-Typ im Haus|Nennstrom des FI 40 A|FI 25 A oder 40 A',
      r: 'In einer Wohnung sind die Fehlerstrom-Schutzeinrichtungen mindestens vom Typ A (Typ AC genügt nicht). Die am Anfang der Anlage haben einen Nennstrom von mindestens 40 A.',
    },
  },
  {
    id: 'diff-300-autres',
    ok: [30, 300], // haute sensibilité (2.6.4) et tête d'installation (4.2.4.3.b)
    c: ['4.2.4.3.b#10', '4.2.4.3.b#12-15'],
    fr: {
      q: 'frigo ou congélateur sans différentiel 30 mA|quels circuits peuvent rester sur le différentiel 300 mA|cuisinière directement derrière le 300 mA|chauffage électrique derrière le différentiel général',
      r: 'Dans une installation domestique, peuvent être raccordés directement derrière le différentiel de tête : les appareils fixes ou à poste fixe comme les réfrigérateurs, les cuisinières et les chauffages électriques, ainsi que les circuits qui ne doivent pas être sur un 30 mA. Un chauffage noyé dans le sol ou un mur a son propre différentiel de 100 mA au maximum (au-dessus de 25 V en courant alternatif).',
    },
    nl: {
      q: 'koelkast of diepvries zonder differentieel van 30 mA|welke kringen mogen op de 300 mA blijven|fornuis rechtstreeks achter de 300 mA|elektrische verwarming achter de hoofddifferentieel',
      r: 'In een huishoudelijke installatie mogen rechtstreeks achter de hoofddifferentieel: vaste of vast opgestelde toestellen zoals koeltoestellen, elektrische fornuizen en elektrische verwarming, en de stroombanen die niet op 30 mA moeten. Verwarming in een vloer of muur heeft een eigen differentieel van hoogstens 100 mA (boven 25 V wisselspanning).',
    },
    de: {
      q: 'Kühlschrank oder Gefriertruhe ohne 30 mA FI|welche Stromkreise dürfen am 300 mA FI bleiben|Herd direkt hinter dem 300 mA FI|Elektroheizung hinter dem Haupt-FI',
      r: 'In einer Haushaltsanlage dürfen direkt hinter der Haupt-Fehlerstrom-Schutzeinrichtung angeschlossen werden: ortsfeste Geräte wie Kühlgeräte, Elektroherde und Elektroheizungen sowie Stromkreise, die nicht über 30 mA laufen müssen. Eine Heizung in Boden oder Wand hat eine eigene Fehlerstrom-Schutzeinrichtung mit höchstens 100 mA (über 25 V Wechselspannung).',
    },
  },
  {
    id: 'diff-sensibilites',
    c: ['2.6.4#5-6'],
    fr: {
      q: 'que veut dire haute sensibilité|différence entre 30 mA et 10 mA|très haute sensibilité combien de mA',
      r: 'Un différentiel à haute sensibilité déclenche au plus à 30 mA (et à plus de 10 mA) ; à très haute sensibilité, au plus à 10 mA.',
    },
    nl: {
      q: 'wat betekent grote gevoeligheid|verschil tussen 30 mA en 10 mA|zeer grote gevoeligheid hoeveel mA',
      r: 'Een differentieel met grote gevoeligheid schakelt uit bij hoogstens 30 mA (en meer dan 10 mA); met zeer grote gevoeligheid bij hoogstens 10 mA.',
    },
    de: {
      q: 'was bedeutet hohe Empfindlichkeit|Unterschied zwischen 30 mA und 10 mA|sehr hohe Empfindlichkeit wie viel mA',
      r: 'Eine Fehlerstrom-Schutzeinrichtung mit hoher Empfindlichkeit löst bei höchstens 30 mA aus (und über 10 mA); mit sehr hoher Empfindlichkeit bei höchstens 10 mA.',
    },
  },
  // ——— Isolement ———
  {
    id: 'isolement',
    ok: [230, 400, 500000, 250000, 1981, 8], // tableau 6.1 en kΩ ; partie 8 relue en entier : rien sur l'isolement
    c: ['6.4.5.1#1', 'tableau 6.1 = 6.4.5.1#10-14'],
    fr: {
      q: 'valeur minimale de la résistance d’isolement|isolement d’un circuit combien de mégohms|défaut d’isolement toléré ancienne installation avant 1981|mesure d’isolement au mégohmmètre tension d’essai|isolement minimum maison d’avant ou d’après 1981|résistance d’isolement|combien doit afficher le mégohmmètre',
      r: 'Chaque circuit de 230 ou 400 V doit avoir un isolement d’au moins 500 000 ohms (0,5 mégohm), mesuré sous 500 V continu, appareils débranchés. En très basse tension de sécurité : 250 000 ohms sous 250 V. La valeur est la même avant et après 1981 : la liste des tolérances pour les anciennes installations (partie 8) n’en prévoit aucune pour l’isolement.',
    },
    nl: {
      q: 'minimale isolatieweerstand|isolatie van een stroombaan hoeveel megaohm|toegelaten isolatiefout oude installatie van voor 1981|isolatiemeting met de megger testspanning|minimale isolatie huis van voor of na 1981|isolatieweerstand|hoeveel moet de megger aangeven',
      r: 'Elke stroombaan van 230 of 400 V moet een isolatieweerstand van minstens 500 000 ohm (0,5 megaohm) hebben, gemeten met 500 V gelijkspanning en met losgekoppelde toestellen. Op zeer lage veiligheidsspanning: 250 000 ohm met 250 V. De waarde is dezelfde voor en na 1981: de lijst met afwijkingen voor oude installaties (deel 8) voorziet er geen voor de isolatie.',
    },
    de: {
      q: 'Mindestwert des Isolationswiderstands|Isolation eines Stromkreises wie viel Megaohm|zulässiger Isolationsfehler alte Anlage vor 1981|Isolationsmessung Prüfspannung|Mindestisolation Haus vor oder nach 1981|Isolationswiderstand|was muss das Isolationsmessgerät anzeigen',
      r: 'Jeder Stromkreis mit 230 oder 400 V muss einen Isolationswiderstand von mindestens 500 000 Ohm (0,5 Megaohm) haben, gemessen mit 500 V Gleichspannung und abgeklemmten Geräten. Bei Sicherheitskleinspannung: 250 000 Ohm mit 250 V. Der Wert ist vor und nach 1981 gleich: Die Liste der Abweichungen für alte Anlagen (Teil 8) enthält keine für die Isolation.',
    },
  },
  // ——— Salle de bain ———
  {
    id: 'volumes-douche',
    c: ['7.1.3.2#14-18', '7.1.3.2#24', '7.1.5.2.c#1-6'],
    fr: {
      q: 'volumes autour d’une douche|distance d’un appareil électrique par rapport à la douche|dans quel volume installer un appareil près de la douche|à combien de mètres de la douche|dimensions du volume 1 d’une douche|volumes de la douche',
      r: 'Pour une douche, le volume 1 va jusqu’à 1,20 m du centre de chaque arrivée d’eau fixe et jusqu’à 2,25 m de haut (plus haut si l’arrivée d’eau l’est aussi) ; il n’y a pas de volume 2 pour une douche. Dans ce volume 1, un appareil en 230 V doit être fixe, prévu par son fabricant pour le volume 1 et raccordé en permanence (pas par une prise). Un appareil ordinaire se place donc en dehors, à plus de 1,20 m.',
    },
    nl: {
      q: 'volumes rond een douche|afstand van een elektrisch toestel tot de douche|in welk volume een toestel bij de douche plaatsen|hoeveel meter van de douche|afmetingen van volume 1 van een douche|volumes van de douche',
      r: 'Voor een douche gaat volume 1 tot 1,20 m van het midden van elke vaste waterinlaat en tot 2,25 m hoog (hoger als de waterinlaat hoger zit); een douche heeft geen volume 2. In dat volume 1 moet een toestel op 230 V vast zijn, door de fabrikant voor volume 1 voorzien en permanent aangesloten (niet via een stopcontact). Een gewoon toestel komt dus erbuiten, op meer dan 1,20 m.',
    },
    de: {
      q: 'Volumen um eine Dusche|Abstand eines elektrischen Geräts zur Dusche|in welchem Volumen ein Gerät neben der Dusche|wie viele Meter von der Dusche|Maße des Volumens 1 einer Dusche|Bereiche der Dusche',
      r: 'Bei einer Dusche reicht Volumen 1 bis 1,20 m um die Mitte jedes festen Wasseranschlusses und bis 2,25 m Höhe (höher, wenn der Wasseranschluss höher liegt); für eine Dusche gibt es kein Volumen 2. In Volumen 1 muss ein 230-V-Gerät fest montiert, vom Hersteller für Volumen 1 vorgesehen und dauerhaft angeschlossen sein (nicht über eine Steckdose). Ein gewöhnliches Gerät gehört also außerhalb, weiter als 1,20 m weg.',
    },
  },
  {
    id: 'volumes-bain',
    c: ['7.1.3.2#9-13', '7.1.3.2#23'],
    fr: {
      q: 'volumes autour d’une baignoire|volume 2 d’une baignoire quelle distance|dimensions des volumes 0, 1 et 2|hauteur du volume 1 de la baignoire|à combien de la baignoire|volumes de la baignoire',
      r: 'Pour une baignoire : le volume 0 est l’intérieur de la baignoire, le volume 1 est au-dessus et en dessous d’elle jusqu’à 2,25 m de haut (plus haut si l’arrivée d’eau l’est aussi), et le volume 2 va 0,60 m plus loin tout autour, à la même hauteur.',
    },
    nl: {
      q: 'volumes rond een bad|volume 2 van een bad welke afstand|afmetingen van volumes 0, 1 en 2|hoogte van volume 1 van het bad|hoe ver van het bad|volumes van het bad',
      r: 'Voor een bad: volume 0 is de binnenkant van het bad, volume 1 is erboven en eronder tot 2,25 m hoog (hoger als de waterinlaat hoger zit), en volume 2 gaat 0,60 m verder rondom, tot dezelfde hoogte.',
    },
    de: {
      q: 'Volumen um eine Badewanne|Volumen 2 einer Badewanne welcher Abstand|Maße der Volumen 0, 1 und 2|Höhe von Volumen 1 der Badewanne|wie weit von der Badewanne|Bereiche der Badewanne',
      r: 'Bei einer Badewanne ist Volumen 0 das Innere der Wanne, Volumen 1 liegt darüber und darunter bis 2,25 m Höhe (höher, wenn der Wasseranschluss höher liegt), und Volumen 2 reicht 0,60 m weiter ringsum, in gleicher Höhe.',
    },
  },
  {
    id: 'prise-salle-de-bain',
    c: ['7.1.5.2.b#5', '7.1.5.2.c#3', '7.1.5.2.d#3-6', '7.1.4.3#1'],
    fr: {
      q: 'prise de courant dans une salle de bain|prise 230 V près de la douche ou de la baignoire|prise pour rasoir salle de bain|distance d’une prise dans la salle de bain|prise près du lavabo ou du miroir',
      r: 'Pas de prise 230 V dans les volumes 0 et 1 (douche : jusqu’à 1,20 m des arrivées d’eau). Dans le volume 2 (baignoire : 0,60 m autour), une prise 230 V est admise avec un différentiel à très haute sensibilité (10 mA) ou son propre transformateur de séparation de 100 W au maximum. Au-delà des volumes, la prise est permise, protégée par un différentiel de 30 mA au plus.',
    },
    nl: {
      q: 'stopcontact in een badkamer|stopcontact van 230 V bij douche of bad|stopcontact voor scheerapparaat badkamer|afstand van een stopcontact in de badkamer|stopcontact bij de lavabo of de spiegel',
      r: 'Geen contactdoos van 230 V in volumes 0 en 1 (douche: tot 1,20 m van de waterinlaten). In volume 2 (bad: 0,60 m rondom) mag een contactdoos van 230 V met een differentieel met zeer grote gevoeligheid (10 mA) of een eigen beschermingstransformator van hoogstens 100 W. Buiten de volumes mag de contactdoos, beschermd door een differentieel van hoogstens 30 mA.',
    },
    de: {
      q: 'Steckdose im Badezimmer|230 V Steckdose neben Dusche oder Badewanne|Steckdose für Rasierer im Bad|Abstand einer Steckdose im Badezimmer|Steckdose am Waschtisch oder Spiegel',
      r: 'Keine 230-V-Steckdose in den Volumen 0 und 1 (Dusche: bis 1,20 m um die Wasseranschlüsse). In Volumen 2 (Badewanne: 0,60 m ringsum) ist eine 230-V-Steckdose mit einer Fehlerstrom-Schutzeinrichtung sehr hoher Empfindlichkeit (10 mA) oder mit eigenem Trenntransformator bis 100 W erlaubt. Außerhalb der Volumen ist sie erlaubt, geschützt mit höchstens 30 mA.',
    },
  },
  {
    id: 'interrupteur-salle-de-bain',
    c: ['7.1.5.2.b#5', '7.1.5.2.c#8', '7.1.5.2.d#7-8'],
    fr: {
      q: 'interrupteur dans une salle de bain|interrupteur 230 V à côté de la douche|interrupteur dans le volume 1 ou 2|distance d’un interrupteur par rapport à la baignoire',
      r: 'Aucun interrupteur dans le volume 0. Dans le volume 1, seulement en très basse tension de sécurité (douche : jusqu’à 1,20 m des arrivées d’eau). Un interrupteur 230 V est admis dans le volume 2 (de 0 à 0,60 m autour de la baignoire) et au-delà des volumes.',
    },
    nl: {
      q: 'schakelaar in een badkamer|schakelaar van 230 V naast de douche|schakelaar in volume 1 of 2|afstand van een schakelaar tot het bad',
      r: 'Geen schakelaar in volume 0. In volume 1 alleen op zeer lage veiligheidsspanning (douche: tot 1,20 m van de waterinlaten). Een schakelaar van 230 V mag in volume 2 (van 0 tot 0,60 m rond het bad) en buiten de volumes.',
    },
    de: {
      q: 'Schalter im Badezimmer|230 V Schalter neben der Dusche|Schalter in Volumen 1 oder 2|Abstand eines Schalters zur Badewanne',
      r: 'Kein Schalter in Volumen 0. In Volumen 1 nur mit Sicherheitskleinspannung (Dusche: bis 1,20 m um die Wasseranschlüsse). Ein 230-V-Schalter ist in Volumen 2 (0 bis 0,60 m um die Badewanne) und außerhalb der Volumen erlaubt.',
    },
  },
  {
    id: 'luminaire-salle-de-bain',
    c: ['tableau 7.3 = 7.1.5.1.a#7-11', 'tableau 5.4 = 5.3.2.2#6', '7.1.5.2.c#1-6'],
    fr: {
      q: 'luminaire au-dessus de la douche quel indice IP|lampe dans la salle de bain IPX4|spot dans la douche|IP du matériel dans le volume 1',
      r: 'Dans les volumes 1 et 2, le matériel est au moins IPX4 (présence d’eau AD4). Dans le volume 1, une lampe en 230 V doit en plus être fixe, prévue par le fabricant pour ce volume et raccordée en permanence ; sinon, elle est en très basse tension de sécurité.',
    },
    nl: {
      q: 'lamp boven de douche welke IP-waarde|lamp in de badkamer IPX4|spot in de douche|IP van het materieel in volume 1',
      r: 'In volumes 1 en 2 is het materieel minstens IPX4 (aanwezigheid van water AD4). In volume 1 moet een lamp op 230 V bovendien vast zijn, door de fabrikant voor dat volume voorzien en permanent aangesloten; anders werkt ze op zeer lage veiligheidsspanning.',
    },
    de: {
      q: 'Leuchte über der Dusche welche IP-Schutzart|Lampe im Badezimmer IPX4|Spot in der Dusche|IP der Betriebsmittel in Volumen 1',
      r: 'In den Volumen 1 und 2 haben die Betriebsmittel mindestens IPX4 (Vorhandensein von Wasser AD4). In Volumen 1 muss eine 230-V-Leuchte außerdem fest montiert, vom Hersteller für dieses Volumen vorgesehen und dauerhaft angeschlossen sein; sonst hat sie Sicherheitskleinspannung.',
    },
  },
  {
    id: 'chauffe-eau-salle-de-bain',
    c: ['7.1.5.2.c#1-6'],
    fr: {
      q: 'chauffe-eau électrique dans la douche ou au-dessus de la baignoire|boiler dans le volume 1|sèche-serviettes électrique près de la douche|machine à laver dans la salle de bain',
      r: 'Dans le volume 1, un appareil en 230 V (chauffe-eau par exemple) est admis seulement s’il est fixe, prévu par le fabricant pour ce volume, et raccordé en permanence, sans prise. Une machine à laver ordinaire se place en dehors du volume 1.',
    },
    nl: {
      q: 'elektrische boiler in de douche of boven het bad|boiler in volume 1|elektrische handdoekdroger bij de douche|wasmachine in de badkamer',
      r: 'In volume 1 mag een toestel op 230 V (bijvoorbeeld een boiler) alleen als het vast is, door de fabrikant voor dat volume voorzien, en permanent aangesloten zonder stopcontact. Een gewone wasmachine komt buiten volume 1.',
    },
    de: {
      q: 'elektrischer Boiler in der Dusche oder über der Badewanne|Boiler in Volumen 1|elektrischer Handtuchtrockner neben der Dusche|Waschmaschine im Badezimmer',
      r: 'In Volumen 1 ist ein 230-V-Gerät (zum Beispiel ein Boiler) nur erlaubt, wenn es fest montiert, vom Hersteller für dieses Volumen vorgesehen und dauerhaft ohne Steckdose angeschlossen ist. Eine gewöhnliche Waschmaschine gehört außerhalb von Volumen 1.',
    },
  },
  {
    id: 'tableau-salle-de-bain',
    c: ['7.1.5.2.a#8', '7.1.5.2.a#6'],
    fr: {
      q: 'coffret électrique dans une salle de bain|tableau de distribution près de la douche|boîte de dérivation dans la salle de bain',
      r: 'Un tableau électrique est interdit dans les volumes 0, 1 et 2 d’une salle de bain. Les boîtes de dérivation sont interdites dans le volume 0.',
    },
    nl: {
      q: 'zekeringkast in een badkamer|verdeelbord bij de douche|aftakdoos in de badkamer',
      r: 'Een verdeelbord is verboden in volumes 0, 1 en 2 van een badkamer. Aftakdozen zijn verboden in volume 0.',
    },
    de: {
      q: 'Sicherungskasten im Badezimmer|Verteiler neben der Dusche|Abzweigdose im Badezimmer',
      r: 'Ein Verteiler ist in den Volumen 0, 1 und 2 eines Badezimmers verboten. Abzweigdosen sind in Volumen 0 verboten.',
    },
  },
  {
    id: 'differentiel-salle-de-bain',
    c: ['7.1.4.3#1-3'],
    fr: {
      q: 'différentiel pour la salle de bain|faut-il un 30 mA pour la douche|protection des circuits de la salle de bain',
      r: 'Les circuits qui alimentent une pièce avec baignoire ou douche sont protégés par un différentiel de 30 mA ou moins, placé en dehors de cette pièce. Ce différentiel peut aussi protéger d’autres locaux.',
    },
    nl: {
      q: 'differentieel voor de badkamer|is 30 mA nodig voor de douche|bescherming van de badkamerkringen',
      r: 'De stroombanen van een ruimte met bad of douche worden beschermd door een differentieel van 30 mA of minder, buiten die ruimte geplaatst. Die differentieel mag ook andere lokalen beschermen.',
    },
    de: {
      q: 'FI für das Badezimmer|braucht die Dusche einen 30 mA FI|Schutz der Stromkreise im Bad',
      r: 'Die Stromkreise eines Raums mit Badewanne oder Dusche werden durch eine Fehlerstrom-Schutzeinrichtung mit 30 mA oder weniger geschützt, die außerhalb dieses Raums sitzt. Sie darf auch andere Räume schützen.',
    },
  },
  {
    id: 'equipotentielle-salle-de-bain',
    c: ['7.1.4.4#1-5', '5.4.4.2.a#4-6'],
    fr: {
      q: 'liaison équipotentielle supplémentaire dans la salle de bain|section du fil de liaison équipotentielle supplémentaire|que relier à la terre dans la salle de bain|équipotentielle locale 2,5 ou 4 mm²',
      r: 'Dans une salle de bain, une liaison équipotentielle supplémentaire relie toutes les masses et les éléments métalliques que l’on peut toucher en même temps. Sa section est d’au moins 2,5 mm² si le fil est protégé mécaniquement, sinon 4 mm². Les tuyaux en plastique et les radiateurs raccordés par ces tuyaux n’y sont pas repris.',
    },
    nl: {
      q: 'bijkomende equipotentiaalverbinding in de badkamer|doorsnede van de bijkomende equipotentiaalverbinding|wat aarden in de badkamer|lokale equipotentiaal 2,5 of 4 mm²',
      r: 'In een badkamer verbindt een bijkomende equipotentiaalverbinding alle massa’s en vreemde metalen delen die men tegelijk kan aanraken. De doorsnede is minstens 2,5 mm² als de geleider mechanisch beschermd is, anders 4 mm². Kunststofleidingen en radiatoren die erop aangesloten zijn, horen er niet bij.',
    },
    de: {
      q: 'zusätzlicher Potentialausgleich im Badezimmer|Querschnitt des zusätzlichen Potentialausgleichs|was im Bad erden|örtlicher Potentialausgleich 2,5 oder 4 mm²',
      r: 'In einem Badezimmer verbindet ein zusätzlicher Potentialausgleich alle Massen und fremden Metallteile, die man gleichzeitig berühren kann. Der Querschnitt beträgt mindestens 2,5 mm², wenn der Leiter mechanisch geschützt ist, sonst 4 mm². Kunststoffrohre und daran angeschlossene Heizkörper gehören nicht dazu.',
    },
  },
  // ——— Équipotentielles et conducteur de protection ———
  {
    id: 'equipotentielle-quoi',
    c: ['4.2.3.4.a.4#1', '4.2.3.2#10-14'],
    fr: {
      q: 'que faut-il relier à la liaison équipotentielle principale|mettre à la terre les tuyaux d’eau et de gaz|liaison équipotentielle principale obligatoire|équipotentielle chauffage central',
      r: 'La liaison équipotentielle principale est obligatoire dans chaque bâtiment. Elle relie à la borne principale de terre les conduites métalliques principales d’eau et de gaz, les colonnes métalliques du chauffage central et de la climatisation, et les éléments métalliques accessibles de la construction.',
    },
    nl: {
      q: 'wat verbinden met de hoofdequipotentiaalverbinding|water- en gasleidingen aarden|hoofdequipotentiaalverbinding verplicht|equipotentiaal centrale verwarming',
      r: 'De hoofdequipotentiaalverbinding is verplicht in elk gebouw. Ze verbindt met de hoofdaardingsklem de metalen hoofdleidingen van water en gas, de metalen hoofdkolommen van centrale verwarming en klimaatregeling, en de bereikbare metalen delen van het gebouw.',
    },
    de: {
      q: 'was an den Hauptpotentialausgleich anschließen|Wasser- und Gasrohre erden|Hauptpotentialausgleich Pflicht|Potentialausgleich Zentralheizung',
      r: 'Der Hauptpotentialausgleich ist in jedem Gebäude Pflicht. Er verbindet mit der Haupterdungsklemme die metallischen Hauptleitungen für Wasser und Gas, die metallischen Steigleitungen von Zentralheizung und Klimaanlage und die zugänglichen Metallteile des Gebäudes.',
    },
  },
  {
    id: 'equipotentielle-section',
    c: ['5.4.4.1.a#1-3'],
    fr: {
      q: 'section du conducteur principal d’équipotentialité|fil équipotentiel eau gaz 6 mm²|quel fil pour la liaison équipotentielle principale|quelle grosseur pour le fil de l’équipotentielle principale',
      r: 'Le conducteur principal d’équipotentialité a au moins la moitié de la section du plus gros conducteur de protection de l’installation, avec un minimum de 6 mm² en cuivre. On peut se limiter à 25 mm² en cuivre.',
    },
    nl: {
      q: 'doorsnede van de hoofdequipotentiaalgeleider|equipotentiaaldraad water gas 6 mm²|welke draad voor de hoofdequipotentiaalverbinding|hoe dik is de draad van de hoofdequipotentiaal',
      r: 'De hoofdequipotentiaalgeleider heeft minstens de helft van de doorsnede van de grootste beschermingsgeleider van de installatie, met een minimum van 6 mm² koper. Hij mag beperkt worden tot 25 mm² koper.',
    },
    de: {
      q: 'Querschnitt des Hauptpotentialausgleichsleiters|Potentialausgleichsleiter Wasser Gas 6 mm²|welche Leitung für den Hauptpotentialausgleich|wie dick ist die Leitung des Hauptpotentialausgleichs',
      r: 'Der Hauptpotentialausgleichsleiter hat mindestens die Hälfte des Querschnitts des größten Schutzleiters der Anlage, mindestens 6 mm² Kupfer. Er darf auf 25 mm² Kupfer begrenzt werden.',
    },
  },
  {
    id: 'pe-section',
    c: ['tableau 5.10 = 5.4.3.2#55-61', '5.4.3.2#64-66'],
    fr: {
      q: 'section du fil de terre vert-jaune dans un câble|section du conducteur de protection selon la section des phases|fil de terre plus petit que la phase|conducteur de protection séparé section minimum',
      r: 'Jusqu’à 16 mm², le conducteur de protection a la même section que les conducteurs du circuit ; de 16 à 35 mm², il a 16 mm² ; au-delà, la moitié. S’il est posé séparément du câble : au moins 2,5 mm² avec protection mécanique, 4 mm² sans.',
    },
    nl: {
      c: { '5.4.3.2#55-61': '56-62', '5.4.3.2#64-66': '65-67' },
      q: 'doorsnede van de groengele draad in een kabel|doorsnede van de beschermingsgeleider volgens de fasen|aarddraad kleiner dan de fase|afzonderlijke beschermingsgeleider minimale doorsnede',
      r: 'Tot 16 mm² heeft de beschermingsgeleider dezelfde doorsnede als de geleiders van de stroombaan; van 16 tot 35 mm² is dat 16 mm²; daarboven de helft. Ligt hij apart van de kabel: minstens 2,5 mm² met mechanische bescherming, 4 mm² zonder.',
    },
    de: {
      c: { '5.4.3.2#55-61': '57-63', '5.4.3.2#64-66': '66-68' },
      q: 'Querschnitt des grün-gelben Leiters im Kabel|Querschnitt des Schutzleiters nach den Außenleitern|Schutzleiter kleiner als die Phase|getrennt verlegter Schutzleiter Mindestquerschnitt',
      r: 'Bis 16 mm² hat der Schutzleiter denselben Querschnitt wie die Leiter des Stromkreises; von 16 bis 35 mm² sind es 16 mm²; darüber die Hälfte. Liegt er getrennt vom Kabel: mindestens 2,5 mm² mit mechanischem Schutz, 4 mm² ohne.',
    },
  },
  // ——— Pose ———
  {
    id: 'cable-enterre',
    c: ['5.2.9.2.a#2-7'],
    fr: {
      q: 'profondeur minimale d’un câble souterrain|enterrer un câble électrique dans le jardin|câble vers l’abri de jardin profondeur|câble sous le sol à combien de centimètres',
      r: 'Un câble enterré se place à au moins 0,60 m de profondeur, dans un fourreau ou sous une couverture de protection, sauf un câble avec écran mis à la terre et armure ou gaine renforcée. Si 0,60 m est impossible, il faut une protection continue (fourreau durable et résistant).',
    },
    nl: {
      q: 'minimale diepte van een ondergrondse kabel|elektrische kabel in de tuin ingraven|kabel naar het tuinhuis diepte|kabel onder de grond hoeveel centimeter',
      r: 'Een ondergrondse kabel ligt minstens 0,60 m diep, in een buis of onder een beschermende afdekking, behalve een kabel met geaard scherm en wapening of versterkte mantel. Als 0,60 m niet kan, is een doorlopende bescherming nodig (duurzame, stevige koker).',
    },
    de: {
      q: 'Mindesttiefe eines Erdkabels|Stromkabel im Garten vergraben|Kabel zum Gartenhaus Tiefe|Kabel unter der Erde wie viele Zentimeter',
      r: 'Ein Erdkabel liegt mindestens 0,60 m tief, in einem Schutzrohr oder unter einer schützenden Abdeckung, außer einem Kabel mit geerdetem Schirm und Bewehrung oder verstärktem Mantel. Sind 0,60 m nicht möglich, braucht es einen durchgehenden Schutz (dauerhaftes, widerstandsfähiges Schutzrohr).',
    },
  },
  {
    id: 'encastre-parcours',
    c: ['5.2.9.10.b#1-9'],
    fr: {
      q: 'zones de passage des câbles encastrés dans les murs|câble XVB dans le mur sans conduit, quel chemin|distance entre un câble encastré et le plafond ou la porte|saignée dans un mur, horizontale ou verticale|un câble peut-il aller en oblique dans un mur',
      r: 'Sans conduit dans un mur, les câbles suivent seulement des tracés horizontaux et verticaux : à l’horizontale entre 25 et 35 cm du sol ou du plafond, à la verticale près d’un angle ou entre 10 et 20 cm du cadre d’une porte, ou à la verticale d’un appareil visible. L’enduit fait au moins 0,4 cm. Des fils simples (sans gaine) sont interdits sans conduit.',
    },
    nl: {
      q: 'zones voor ingewerkte kabels in de muren|XVB-kabel in de muur zonder buis, welke weg|afstand tussen ingewerkte kabel en plafond of deur|sleuf in een muur, horizontaal of verticaal|mag een kabel schuin in een muur',
      r: 'Zonder buis in een muur volgen kabels alleen horizontale en verticale tracés: horizontaal tussen 25 en 35 cm van vloer of plafond, verticaal dicht bij een hoek of tussen 10 en 20 cm van een deuromlijsting, of loodrecht boven of onder een zichtbaar toestel. De bepleistering is minstens 0,4 cm. Losse draden (zonder mantel) zijn zonder buis verboden.',
    },
    de: {
      q: 'Zonen für Unterputzkabel in Wänden|Kabel ohne Rohr in der Wand, welcher Weg|Abstand zwischen Unterputzkabel und Decke oder Tür|Schlitz in der Wand waagerecht oder senkrecht|darf ein Kabel schräg in der Wand liegen',
      r: 'Ohne Rohr in einer Wand verlaufen Kabel nur waagerecht und senkrecht: waagerecht zwischen 25 und 35 cm vom Boden oder von der Decke, senkrecht nahe einer Ecke oder 10 bis 20 cm neben einem Türrahmen, oder senkrecht über oder unter einem sichtbaren Gerät. Der Putz ist mindestens 0,4 cm dick. Einzelne Adern (ohne Mantel) sind ohne Rohr verboten.',
    },
  },
  {
    id: 'enduit',
    c: ['5.2.9.10.b#9', '5.2.9.10.a#2'],
    fr: {
      q: 'épaisseur de plâtre sur un câble encastré|recouvrement d’un câble dans le mur ou la chape|câble dans le béton combien de centimètres',
      r: 'Un câble encastré sans conduit dans un mur est recouvert d’au moins 0,4 cm d’enduit ; noyé dans le béton ou le ciment (mur, sol, plafond), il lui faut au moins 3 cm.',
    },
    nl: {
      q: 'dikte van het pleisterwerk op een ingewerkte kabel|bedekking van een kabel in muur of chape|kabel in beton hoeveel centimeter',
      r: 'Een kabel zonder buis in een muur is bedekt met minstens 0,4 cm pleister; in beton of cement (wand, vloer, plafond) is minstens 3 cm nodig.',
    },
    de: {
      q: 'Putzdicke über einem Unterputzkabel|Überdeckung eines Kabels in Wand oder Estrich|Kabel im Beton wie viele Zentimeter',
      r: 'Ein Kabel ohne Rohr in einer Wand ist mit mindestens 0,4 cm Putz bedeckt; in Beton oder Zement (Wand, Boden, Decke) sind mindestens 3 cm nötig.',
    },
  },
  {
    id: 'connexion-conduit',
    c: ['5.2.9.3.f#1', '5.2.9.3.f#3', '5.2.6.1#1'],
    fr: {
      q: 'épisser des fils dans un tube|jonction ou domino dans un conduit|où peut-on faire les connexions|raccorder des fils sans boîte|connecter deux fils sans boîte de dérivation',
      r: 'Il est interdit de faire une connexion dans un conduit. Les connexions se font dans un tableau, une boîte de jonction ou de dérivation, ou aux bornes des interrupteurs et des prises.',
    },
    nl: {
      q: 'draden lassen in een buis|lasklem in een buis|waar mogen verbindingen gemaakt worden|draden verbinden zonder doos|twee draden verbinden zonder aftakdoos',
      r: 'Een verbinding in een buis is verboden. Verbindingen worden gemaakt in een verdeelbord, een verbindings- of aftakdoos, of op de klemmen van schakelaars en contactdozen.',
    },
    de: {
      q: 'Drähte in einem Rohr verbinden|Klemme in einem Leerrohr|wo darf man Verbindungen machen|Drähte ohne Dose verbinden|zwei Drähte ohne Abzweigdose verbinden',
      r: 'Eine Verbindung in einem Rohr ist verboten. Verbindungen werden in einem Verteiler, einer Verbindungs- oder Abzweigdose oder an den Klemmen von Schaltern und Steckdosen hergestellt.',
    },
  },
  {
    id: 'boites-accessibles',
    c: ['5.2.9.3.i.2#1'],
    fr: {
      q: 'boîte de dérivation cachée sous le plâtre|les boîtes doivent-elles rester accessibles|boîte de jonction noyée dans le mur',
      r: 'Dans les boîtes de jonction, de dérivation et de tirage, les conducteurs doivent rester accessibles : une boîte ne peut donc pas être cachée sans accès.',
    },
    nl: {
      q: 'aftakdoos verborgen onder het pleisterwerk|moeten dozen bereikbaar blijven|verbindingsdoos in de muur weggewerkt',
      r: 'In verbindings-, aftak- en trekdozen moeten de geleiders bereikbaar blijven: een doos mag dus niet zonder toegang weggewerkt worden.',
    },
    de: {
      q: 'Abzweigdose unter dem Putz versteckt|müssen Dosen zugänglich bleiben|Verbindungsdose in der Wand verputzt',
      r: 'In Verbindungs-, Abzweig- und Zugdosen müssen die Leiter zugänglich bleiben: Eine Dose darf also nicht ohne Zugang verschwinden.',
    },
  },
  {
    id: 'conduit-courbure',
    c: ['5.2.9.3.e#5-8'],
    fr: {
      q: 'rayon de courbure d’un tube électrique|coude d’un conduit rayon minimum',
      r: 'Le rayon d’un coude fait sur place est d’au moins 10 fois le diamètre extérieur pour un conduit en métal, 8 fois pour un conduit thermoplastique souple et 5 fois pour un rigide.',
    },
    nl: {
      q: 'buigstraal van een elektrische buis|bocht van een buis minimale straal',
      r: 'De buigstraal van een ter plaatse gemaakte bocht is minstens 10 keer de buitendiameter voor een metalen buis, 8 keer voor een soepele kunststofbuis en 5 keer voor een stijve.',
    },
    de: {
      q: 'Biegeradius eines Elektrorohrs|Bogen eines Rohrs Mindestradius',
      r: 'Der Radius eines vor Ort gemachten Bogens beträgt mindestens das 10-fache des Außendurchmessers bei Metallrohr, das 8-fache bei biegsamem und das 5-fache bei starrem Kunststoffrohr.',
    },
  },
  {
    id: 'conduit-remplissage',
    c: ['5.2.9.3.d#1'],
    fr: {
      q: 'combien de fils dans un tube|nombre de conducteurs dans un conduit de 20|remplissage maximum d’un tube électrique|taille du tube pour des fils',
      r: 'Le Livre 1 ne fixe pas de nombre de fils : le conduit doit être assez grand pour que l’on puisse tirer et retirer facilement les conducteurs après la pose.',
    },
    nl: {
      q: 'hoeveel draden in een buis|aantal geleiders in een buis van 20|maximale vulling van een buis|maat van de buis voor draden',
      r: 'Boek 1 legt geen aantal draden vast: de buis moet groot genoeg zijn om de geleiders na de plaatsing gemakkelijk te kunnen trekken en terugtrekken.',
    },
    de: {
      q: 'wie viele Drähte in einem Rohr|Anzahl der Leiter in einem 20er Rohr|größte Füllung eines Elektrorohrs|Rohrgröße für Drähte',
      r: 'Buch 1 legt keine Anzahl fest: Das Rohr muss so groß sein, dass die Leiter nach der Verlegung leicht ein- und ausgezogen werden können.',
    },
  },
  // ——— Couleurs ———
  {
    id: 'bleu',
    c: ['5.1.6.2#5-6'],
    fr: {
      q: 'couleur du conducteur neutre|le fil bleu est-il réservé au neutre|utiliser le bleu pour un retour|quel fil est le neutre',
      r: 'Le bleu est réservé au neutre dans les circuits qui ont un neutre. Si le circuit n’a pas de neutre, le fil bleu d’un câble peut servir à autre chose, mais jamais de conducteur de protection ou d’équipotentialité.',
    },
    nl: {
      q: 'kleur van de neutrale geleider|is de blauwe draad voorbehouden voor de nul|blauw gebruiken als schakeldraad|welke draad is de neutrale',
      r: 'Blauw is voorbehouden voor de nulgeleider in stroombanen met een nulgeleider. Zonder nulgeleider mag de blauwe draad van een kabel voor iets anders dienen, maar nooit als beschermings- of equipotentiaalgeleider.',
    },
    de: {
      q: 'Farbe des Nullleiters|ist der blaue Draht dem Neutralleiter vorbehalten|Blau als Schaltdraht verwenden|welcher Draht ist der Neutralleiter',
      r: 'Blau ist in Stromkreisen mit Neutralleiter dem Neutralleiter vorbehalten. Ohne Neutralleiter darf die blaue Ader eines Kabels für anderes dienen, aber nie als Schutz- oder Potentialausgleichsleiter.',
    },
  },
  {
    id: 'vert-jaune',
    c: ['5.1.6.2#1-4'],
    fr: {
      q: 'couleur du fil de terre|vert et jaune utilisé pour une phase|le fil vert-jaune peut-il servir de retour|couleurs interdites pour les fils sous tension',
      r: 'Le vert-jaune est réservé au conducteur de protection (terre) et à la liaison équipotentielle (ainsi qu’au PEN). Le vert et le jaune, seuls ou ensemble, sont interdits pour une phase ou un neutre. Exception : le jaune ou le vert dans les circuits de commande, contrôle, signalisation et mesure de moins de 1,5 mm².',
    },
    nl: {
      q: 'kleur van de aarddraad|groen en geel gebruiken voor een fase|mag de groengele draad als schakeldraad dienen|verboden kleuren voor draden onder spanning',
      r: 'Groengeel is voorbehouden voor de beschermingsgeleider (aarding) en de equipotentiaalverbinding (en de PEN). Groen en geel, apart of samen, zijn verboden voor een fase of een nulgeleider. Uitzondering: geel of groen in bedienings-, controle-, signalisatie- en meetstroombanen onder 1,5 mm².',
    },
    de: {
      q: 'Farbe des Schutzleiters|Grün und Gelb für eine Phase verwenden|darf der grün-gelbe Draht als Schaltdraht dienen|verbotene Farben für spannungsführende Drähte',
      r: 'Grün-Gelb ist dem Schutzleiter (Erde) und dem Potentialausgleich (sowie dem PEN) vorbehalten. Grün und Gelb, einzeln oder zusammen, sind für einen Außenleiter oder Neutralleiter verboten. Ausnahme: Gelb oder Grün in Steuer-, Überwachungs-, Melde- und Messkreisen unter 1,5 mm².',
    },
  },
  {
    id: 'couleur-phase',
    c: ['5.1.6.2#3', '5.1.6.2#5'],
    fr: {
      q: 'couleur du fil de phase|quelles couleurs pour la phase, brun noir rouge|couleur des retours de lampe',
      r: 'Le Livre 1 n’impose pas une couleur précise pour la phase. Il interdit le vert et le jaune, et le bleu est réservé au neutre quand le circuit en a un.',
    },
    nl: {
      q: 'kleur van de fasedraad|welke kleuren voor de fase, bruin zwart rood|kleur van de schakeldraden',
      r: 'Boek 1 legt geen bepaalde kleur op voor de fase. Groen en geel zijn verboden, en blauw is voorbehouden voor de nulgeleider als de stroombaan er een heeft.',
    },
    de: {
      q: 'Farbe der Phase|welche Farben für den Außenleiter, braun schwarz rot|Farbe der Schaltdrähte',
      r: 'Buch 1 schreibt keine bestimmte Farbe für den Außenleiter vor. Grün und Gelb sind verboten, und Blau ist dem Neutralleiter vorbehalten, wenn der Stromkreis einen hat.',
    },
  },
  // ——— Tableau ———
  {
    id: 'interrupteur-general',
    c: ['5.3.5.1.b#1-3'],
    fr: {
      q: 'calibre de l’interrupteur-sectionneur général|interrupteur principal du coffret 40 A|faut-il un interrupteur général',
      r: 'Le tableau principal a un interrupteur-sectionneur général, qui dans une habitation est d’au moins 40 A. Le disjoncteur du gestionnaire de réseau peut remplir ce rôle s’il est conçu pour le sectionnement.',
    },
    nl: {
      q: 'waarde van de algemene lastscheidingsschakelaar|hoofdschakelaar van de kast 40 A|is een algemene schakelaar nodig',
      r: 'Het hoofdbord heeft een algemene schakelaar-scheider, die in een woning minstens 40 A is. De beveiliging van de netbeheerder mag die rol vervullen als ze voor de scheiding ontworpen is.',
    },
    de: {
      q: 'Nennstrom des Hauptlasttrennschalters|Hauptschalter im Verteiler 40 A|braucht man einen Hauptschalter',
      r: 'Der Hauptverteiler hat einen allgemeinen Lasttrennschalter, der in einer Wohnung mindestens 40 A hat. Die Schutzeinrichtung des Netzbetreibers darf diese Rolle übernehmen, wenn sie zum Trennen ausgelegt ist.',
    },
  },
  {
    id: 'coffret',
    c: ['5.3.5.1.a#3-5', '5.3.5.1.c#1'],
    fr: {
      q: 'le tableau électrique doit-il être fermé par une porte|coffret classe I ou II|coffret en bois autorisé|où placer le coffret électrique, accessible',
      r: 'Dans une habitation, le tableau est de classe I ou II, avec une paroi arrière et une porte, en matière incombustible, et il reste facilement accessible sans moyen spécial.',
    },
    nl: {
      q: 'moet de zekeringkast een deur hebben|verdeelbord klasse I of II|houten kast toegelaten|waar de verdeelkast plaatsen, bereikbaar',
      r: 'In een woning is het verdeelbord van klasse I of II, met een achterwand en een deur, in onbrandbaar materiaal, en het blijft gemakkelijk bereikbaar zonder speciale middelen.',
    },
    de: {
      q: 'muss der Sicherungskasten eine Tür haben|Verteiler Klasse I oder II|Verteiler aus Holz erlaubt|wo den Verteiler anbringen, zugänglich',
      r: 'In einer Wohnung hat der Verteiler Klasse I oder II, eine Rückwand und eine Tür, besteht aus nicht brennbarem Material und bleibt ohne besondere Mittel leicht zugänglich.',
    },
  },
  {
    id: 'pouvoir-coupure',
    c: ['5.3.5.5.e#2-6'],
    fr: {
      q: 'pouvoir de coupure 3000 A ou 6000 A|disjoncteur 3 kA suffisant dans une maison|courant de court-circuit minimum des disjoncteurs',
      r: 'Dans une habitation, les disjoncteurs et les fusibles ont un pouvoir de coupure d’au moins 3000 A ; la protection du gestionnaire de réseau a au moins 6000 A.',
    },
    nl: {
      q: 'onderbrekingsvermogen 3000 A of 6000 A|is een automaat van 3 kA genoeg in een huis|minimale kortsluitstroom van automaten',
      r: 'In een woning hebben automaten en smeltzekeringen een onderbrekingsvermogen van minstens 3000 A; de beveiliging van de netbeheerder heeft minstens 6000 A.',
    },
    de: {
      q: 'Ausschaltvermögen 3000 A oder 6000 A|reicht ein 3 kA Automat im Haus|kleinster Kurzschlussstrom der Automaten',
      r: 'In einer Wohnung haben Leitungsschutzschalter und Sicherungen ein Ausschaltvermögen von mindestens 3000 A; die Schutzeinrichtung des Netzbetreibers hat mindestens 6000 A.',
    },
  },
  {
    id: 'embouts',
    c: ['5.3.5.5.e#9-10'],
    fr: {
      q: 'embouts sur les fils souples dans le tableau|fil souple entre le différentiel et les disjoncteurs|liaison entre différentiel et disjoncteurs',
      r: 'La liaison entre le différentiel et les disjoncteurs peut se faire en conducteurs souples, à condition que les brins soient tenus ensemble à chaque bout, par exemple par un embout serti avec l’outil adapté.',
    },
    nl: {
      c: { '5.3.5.5.e#9-10': '11-12' },
      q: 'adereindhulzen op soepele draden in de kast|soepele draad tussen differentieel en automaten|verbinding tussen differentieel en automaten',
      r: 'De verbinding tussen differentieel en automaten mag met soepele geleiders, op voorwaarde dat de draadjes aan elk uiteinde samengehouden worden, bijvoorbeeld met een adereindhuls die met het juiste gereedschap geperst is.',
    },
    de: {
      q: 'Aderendhülsen auf flexiblen Drähten im Verteiler|flexible Leitung zwischen FI und Automaten|Verbindung zwischen FI und Automaten',
      r: 'Die Verbindung zwischen Fehlerstrom-Schutzeinrichtung und Leitungsschutzschaltern darf aus flexiblen Leitern bestehen, wenn die Einzeldrähte an jedem Ende zusammengehalten werden, zum Beispiel mit einer passend gepressten Aderendhülse.',
    },
  },
  {
    id: 'reperage',
    c: ['3.1.3.1#1'],
    fr: {
      q: 'étiqueter les disjoncteurs dans le coffret|repérage des circuits obligatoire|faut-il des étiquettes sur le tableau',
      r: 'Les dispositifs de commande, de protection et de sectionnement des circuits doivent être repérés un par un, de façon claire, bien visible et indélébile, sauf si aucune confusion n’est possible.',
    },
    nl: {
      q: 'automaten in de kast labelen|merken van de kringen verplicht|zijn labels op het verdeelbord nodig',
      r: 'De bedienings-, beschermings- en scheidingsinrichtingen van de stroombanen moeten elk duidelijk, goed zichtbaar en onuitwisbaar gemerkt zijn, tenzij verwarring onmogelijk is.',
    },
    de: {
      q: 'Automaten im Verteiler beschriften|Kennzeichnung der Stromkreise Pflicht|braucht der Verteiler Etiketten',
      r: 'Die Schalt-, Schutz- und Trenneinrichtungen der Stromkreise müssen einzeln klar, gut sichtbar und unauslöschlich gekennzeichnet sein, außer wenn keine Verwechslung möglich ist.',
    },
  },
  {
    id: 'neutre-coupure',
    c: ['5.3.3.1.a.1#1-4'],
    fr: {
      q: 'faut-il couper le neutre avec le disjoncteur|disjoncteur bipolaire ou unipolaire|sectionnement de tous les conducteurs',
      r: 'Les dispositifs de sectionnement coupent tous les conducteurs actifs, le neutre compris. Exceptions : le PEN d’un réseau TN-C, qu’il est interdit de couper, le neutre en TN-S, que l’on peut ne pas couper, et les conditions du point 4.2.3.4.c.4 en TT.',
    },
    nl: {
      q: 'moet de automaat de nul onderbreken|tweepolige of enkelpolige automaat|scheiding van alle geleiders',
      r: 'De scheidingsinrichtingen onderbreken alle actieve geleiders, ook de nulgeleider. Uitzonderingen: de PEN van een TN-C-net, die niet onderbroken mag worden, de nulgeleider in TN-S, die niet onderbroken hoeft te worden, en de voorwaarden van punt 4.2.3.4.c.4 in TT.',
    },
    de: {
      q: 'muss der Automat den Neutralleiter trennen|zweipoliger oder einpoliger Automat|Trennen aller Leiter',
      r: 'Trenneinrichtungen trennen alle aktiven Leiter einschließlich des Neutralleiters. Ausnahmen: der PEN eines TN-C-Netzes, der nicht getrennt werden darf, der Neutralleiter im TN-S, der nicht getrennt werden muss, und die Bedingungen von Punkt 4.2.3.4.c.4 im TT.',
    },
  },
  // ——— Contrôles et documents ———
  {
    id: 'visite-25-ans',
    c: ['6.5.2#1-5'],
    fr: {
      q: 'périodicité du contrôle électrique d’une maison|contrôle électrique tous les 25 ans|durée de validité d’une attestation électrique|quand refaire contrôler l’installation électrique|prochain contrôle de mon installation|tous les combien d’années faut-il un contrôle',
      r: 'Une installation domestique est recontrôlée tous les 25 ans ; une installation temporaire (chantier), mobile ou transportable et une zone explosible, tous les ans ; les autres, tous les 5 ans.',
    },
    nl: {
      q: 'periodiciteit van de elektrische keuring van een huis|keuring elke 25 jaar|geldigheidsduur van een elektrisch attest|wanneer de installatie opnieuw laten keuren|volgende keuring van mijn installatie|om de hoeveel jaar is een keuring nodig',
      r: 'Een huishoudelijke installatie wordt om de 25 jaar opnieuw gecontroleerd; een tijdelijke (werf), mobiele of verplaatsbare installatie en een ontploffingsgevaarlijke zone jaarlijks; de andere om de 5 jaar.',
    },
    de: {
      q: 'Zeitabstand der elektrischen Kontrolle eines Hauses|Kontrolle alle 25 Jahre|Gültigkeitsdauer einer elektrischen Bescheinigung|wann die Anlage erneut prüfen lassen|nächste Prüfung meiner Anlage|alle wie viele Jahre ist eine Prüfung nötig',
      r: 'Eine Haushaltsanlage wird alle 25 Jahre erneut kontrolliert; zeitlich begrenzte (Baustelle), mobile oder transportable Anlagen und explosionsgefährdete Bereiche jährlich; die übrigen alle 5 Jahre.',
    },
  },
  {
    id: 'vente',
    c: ['8.4.2.1#1-3', '8.4.2.2.a#1-3'],
    fr: {
      q: 'contrôle électrique obligatoire pour vendre une maison|vente d’une habitation avec ancienne installation|qui doit faire contrôler l’installation lors d’une vente',
      r: 'Lors de la vente d’une habitation dont l’installation, ou une partie jamais contrôlée, date d’avant le 1er octobre 1981, le vendeur doit faire faire une visite de contrôle et faire mentionner la date du rapport et sa remise à l’acheteur dans l’acte de vente.',
    },
    nl: {
      q: 'elektrische keuring verplicht bij verkoop van een huis|verkoop van een woning met oude installatie|wie moet de installatie laten keuren bij verkoop',
      r: 'Bij de verkoop van een woning waarvan de installatie, of een nooit gecontroleerd deel ervan, van voor 1 oktober 1981 dateert, moet de verkoper een controlebezoek laten uitvoeren en in de akte de datum van het verslag en de overhandiging ervan aan de koper laten vermelden.',
    },
    de: {
      q: 'elektrische Kontrolle Pflicht beim Hausverkauf|Verkauf einer Wohnung mit alter Anlage|wer muss die Anlage beim Verkauf kontrollieren lassen',
      r: 'Beim Verkauf einer Wohnung, deren Anlage oder ein nie kontrollierter Teil davon aus der Zeit vor dem 1. Oktober 1981 stammt, muss der Verkäufer eine Kontrolle durchführen und in der Urkunde das Datum des Berichts und seine Übergabe an den Käufer vermerken lassen.',
    },
  },
  {
    id: 'vente-18-mois',
    c: ['8.4.2.2.a#8-9'],
    fr: {
      q: 'délai de mise en conformité après achat d’une maison|18 mois pour refaire l’électricité|rapport de contrôle négatif lors d’une vente',
      r: 'Après une vente avec un rapport négatif, l’acheteur fait vérifier par un organisme agréé que les infractions ont disparu, au terme d’un délai de 18 mois qui commence le jour de l’acte de vente.',
    },
    nl: {
      q: 'termijn om in orde te brengen na aankoop van een huis|18 maanden om de elektriciteit te vernieuwen|negatief verslag bij verkoop',
      r: 'Na een verkoop met een negatief verslag laat de koper door een erkend organisme nagaan of de inbreuken verdwenen zijn, na een termijn van 18 maanden vanaf de dag van de verkoopakte.',
    },
    de: {
      q: 'Frist zur Instandsetzung nach dem Hauskauf|18 Monate um die Elektrik zu erneuern|negativer Kontrollbericht beim Verkauf',
      r: 'Nach einem Verkauf mit negativem Bericht lässt der Käufer durch eine zugelassene Stelle prüfen, ob die Mängel behoben sind, nach einer Frist von 18 Monaten ab dem Tag der Verkaufsurkunde.',
    },
  },
  {
    id: 'reception',
    c: ['6.4.1#1-3'],
    fr: {
      q: 'contrôle avant la mise en service|la réception par un organisme agréé est-elle obligatoire|qui contrôle une nouvelle installation électrique|contrôle de conformité d’une nouvelle installation',
      r: 'Toute nouvelle installation est contrôlée avant sa mise en usage, sur place et hors tension, par un organisme agréé.',
    },
    nl: {
      q: 'keuring voor de ingebruikname|is keuring door een erkend organisme verplicht|wie controleert een nieuwe elektrische installatie|gelijkvormigheidscontrole van een nieuwe installatie',
      r: 'Elke nieuwe installatie wordt voor de ingebruikname ter plaatse en spanningsloos gecontroleerd door een erkend organisme.',
    },
    de: {
      q: 'Prüfung vor der Inbetriebnahme|ist die Abnahme durch eine zugelassene Stelle Pflicht|wer prüft eine neue elektrische Anlage|Konformitätsprüfung einer neuen Anlage',
      r: 'Jede neue Anlage wird vor der Ingebrauchnahme vor Ort und spannungsfrei von einer zugelassenen Stelle geprüft.',
    },
  },
  {
    id: 'modification-importante',
    c: ['2.11.2#6-7', '6.4.7.3#1'],
    fr: {
      q: 'faut-il faire contrôler une extension ou un nouveau circuit|définition d’une modification importante|remplacer le tableau électrique, faut-il une réception|ajouter un circuit dans une maison contrôle obligatoire',
      r: 'Une modification importante doit être contrôlée avant d’être utilisée. Exemples donnés par le RGIE : ajouter un circuit dans une habitation, ou remplacer le tableau par un tableau différent. Le contrôle porte seulement sur la partie ajoutée ou modifiée.',
    },
    nl: {
      q: 'moet een uitbreiding of nieuwe kring gekeurd worden|definitie van een belangrijke wijziging|verdeelbord vervangen, is een keuring nodig|kring toevoegen in een huis keuring verplicht',
      r: 'Een belangrijke wijziging moet voor het gebruik gecontroleerd worden. Voorbeelden van het AREI: een stroombaan toevoegen in een woning, of het verdeelbord vervangen door een ander. De controle geldt alleen voor het toegevoegde of gewijzigde deel.',
    },
    de: {
      q: 'muss eine Erweiterung oder ein neuer Stromkreis geprüft werden|Definition einer wesentlichen Änderung|Verteiler ersetzen, ist eine Abnahme nötig|Stromkreis im Haus hinzufügen Prüfung Pflicht',
      r: 'Eine wesentliche Änderung muss vor der Benutzung geprüft werden. Beispiele des AREI: einen Stromkreis in einer Wohnung hinzufügen oder den Verteiler durch einen anderen ersetzen. Geprüft wird nur der hinzugefügte oder geänderte Teil.',
    },
  },
  {
    id: 'dossier',
    c: ['3.1.2.1.a#1-4', '9.1.2#1-5'],
    fr: {
      q: 'quels papiers fournir pour le contrôle électrique|schéma unifilaire et plan de position obligatoires|contenu du dossier de l’installation électrique|qui signe les schémas|documents à avoir le jour du contrôle|combien de temps garder le rapport de contrôle',
      r: 'Pour une nouvelle installation domestique, il faut les schémas unifilaires et les plans de position, avec le nom de la personne responsable des travaux et l’adresse. Ils sont signés par cette personne et par l’organisme agréé, puis gardés avec le rapport de contrôle dans le dossier de l’installation.',
    },
    nl: {
      q: 'welke papieren voor de elektrische keuring|eendraadschema en situatieplan verplicht|inhoud van het dossier van de elektrische installatie|wie tekent de schema’s|documenten op de dag van de keuring|hoelang het keuringsverslag bewaren',
      r: 'Voor een nieuwe huishoudelijke installatie zijn de eendraadschema’s en de situatieplannen nodig, met de naam van de verantwoordelijke voor de uitvoering en het adres. Ze worden ondertekend door die persoon en door het erkend organisme, en met het controleverslag in het dossier van de installatie bewaard.',
    },
    de: {
      q: 'welche Unterlagen für die elektrische Prüfung|Einlinienschema und Lageplan Pflicht|Inhalt der Akte der elektrischen Anlage|wer unterschreibt die Schemas|Unterlagen am Tag der Prüfung|wie lange den Prüfbericht aufbewahren',
      r: 'Für eine neue Haushaltsanlage braucht man die Einlinienschemas und die Lagepläne, mit dem Namen der für die Arbeiten verantwortlichen Person und der Adresse. Sie werden von dieser Person und von der zugelassenen Stelle unterschrieben und mit dem Prüfbericht in der Akte der Anlage aufbewahrt.',
    },
  },
  {
    id: 'schema-contenu',
    c: ['3.1.2.2.a#1-12'],
    fr: {
      q: 'contenu obligatoire du schéma unifilaire|que doit montrer un schéma unifilaire|informations à indiquer sur le schéma',
      r: 'Le schéma unifilaire montre au moins : le type, la section et le nombre de conducteurs des câbles et leur mode de pose, les différentiels et les disjoncteurs avec leurs caractéristiques, les interrupteurs, les boîtes de connexion et de dérivation, les prises, les points lumineux, les appareils fixes et les sources (panneaux solaires, batterie…).',
    },
    nl: {
      q: 'verplichte inhoud van het eendraadschema|wat moet een eendraadschema tonen|gegevens op het schema',
      r: 'Het eendraadschema toont minstens: type, doorsnede en aantal geleiders van de leidingen en hun plaatsingswijze, de differentiëlen en automaten met hun kenmerken, de schakelaars, de verbindings- en aftakdozen, de contactdozen, de lichtpunten, de vaste toestellen en de bronnen (zonnepanelen, batterij…).',
    },
    de: {
      q: 'Pflichtinhalt des Einlinienschemas|was muss ein Einlinienschema zeigen|Angaben auf dem Schema',
      r: 'Das Einlinienschema zeigt mindestens: Typ, Querschnitt und Anzahl der Leiter der Leitungen und ihre Verlegeart, die Fehlerstrom-Schutzeinrichtungen und Leitungsschutzschalter mit ihren Merkmalen, die Schalter, die Verbindungs- und Abzweigdosen, die Steckdosen, die Lichtpunkte, die ortsfesten Geräte und die Quellen (Solarmodule, Batterie…).',
    },
  },
  {
    id: 'plan-contenu',
    c: ['3.1.2.3.a#1-9'],
    fr: {
      q: 'contenu obligatoire du plan de position|que doit montrer un plan de position|éléments à dessiner sur le plan',
      r: 'Le plan de position montre l’endroit des tableaux, des boîtes de connexion et de dérivation, des prises, des points lumineux, des interrupteurs, des appareils fixes et des sources (panneaux solaires, batterie…) repris sur le schéma.',
    },
    nl: {
      q: 'verplichte inhoud van het situatieplan|wat moet een situatieplan tonen|elementen op het plan tekenen|situatieschema inhoud',
      r: 'Het situatieplan toont de plaats van de verdeelborden, de verbindings- en aftakdozen, de contactdozen, de lichtpunten, de schakelaars, de vaste toestellen en de bronnen (zonnepanelen, batterij…) die op het schema staan.',
    },
    de: {
      q: 'Pflichtinhalt des Lageplans|was muss ein Lageplan zeigen|Elemente auf dem Plan',
      r: 'Der Lageplan zeigt den Ort der Verteiler, der Verbindungs- und Abzweigdosen, der Steckdosen, der Lichtpunkte, der Schalter, der ortsfesten Geräte und der Quellen (Solarmodule, Batterie…), die im Schema stehen.',
    },
  },
  {
    id: 'numerotation',
    c: ['3.1.2.1.a#6-7'],
    fr: {
      q: 'nommer les circuits avec des lettres|numérotation des prises et lampes sur le schéma|repère A1 A2 sur le plan de position',
      r: 'Chaque circuit porte une lettre majuscule. Les points lumineux, les prises et les commandes portent un numéro, dans l’ordre du circuit en partant du disjoncteur. Le plan de position reprend la même lettre et le même numéro ; un interrupteur porte la lettre de son circuit et le numéro de la lampe qu’il commande.',
    },
    nl: {
      q: 'kringen benoemen met letters|nummering van stopcontacten en lampen op het schema|A1 A2 op het situatieplan',
      r: 'Elke stroombaan krijgt een hoofdletter. Lichtpunten, contactdozen en bedieningen krijgen een nummer in de volgorde van de stroombaan vanaf de automaat. Het situatieplan neemt dezelfde letter en hetzelfde nummer over; een schakelaar draagt de letter van zijn stroombaan en het nummer van de lamp die hij bedient.',
    },
    de: {
      q: 'Stromkreise mit Buchstaben benennen|Nummerierung der Steckdosen und Lampen im Schema|A1 A2 auf dem Lageplan',
      r: 'Jeder Stromkreis erhält einen Großbuchstaben. Lichtpunkte, Steckdosen und Schalteinheiten erhalten eine Nummer in der Reihenfolge des Stromkreises ab dem Leitungsschutzschalter. Der Lageplan übernimmt denselben Buchstaben und dieselbe Nummer; ein Schalter trägt den Buchstaben seines Stromkreises und die Nummer der Lampe, die er schaltet.',
    },
  },
  {
    id: 'infractions',
    c: ['9.1.3.1#1', '9.1.3.2#1'],
    fr: {
      q: 'installation refusée au contrôle, peut-on l’utiliser|que faire en cas d’infraction au RGIE|contrôle négatif conséquences',
      r: 'Une nouvelle installation avec une infraction ne peut pas être mise en usage. Si l’infraction est trouvée lors d’une visite périodique, les travaux doivent être faits sans retard et tout danger écarté si l’installation reste en service.',
    },
    nl: {
      q: 'installatie afgekeurd, mag ze gebruikt worden|wat bij een inbreuk op het AREI|negatieve keuring gevolgen',
      r: 'Een nieuwe installatie met een inbreuk mag niet in gebruik genomen worden. Wordt de inbreuk bij een periodiek controlebezoek gevonden, dan moeten de werken zonder uitstel gebeuren en mag de installatie intussen geen gevaar vormen.',
    },
    de: {
      q: 'Anlage bei der Prüfung abgelehnt, darf man sie benutzen|was tun bei einem Verstoß gegen das AREI|negative Prüfung Folgen',
      r: 'Eine neue Anlage mit einem Verstoß darf nicht in Gebrauch genommen werden. Wird der Verstoß bei einer regelmäßigen Kontrolle festgestellt, müssen die Arbeiten unverzüglich erfolgen, und die Anlage darf in der Zwischenzeit keine Gefahr darstellen.',
    },
  },
  {
    id: 'renforcement',
    c: ['8.4.1#1', '8.4.1#4'],
    fr: {
      q: 'augmentation de puissance du compteur contrôle|renforcer le raccordement d’une vieille maison|passer de 25 A à 40 A au compteur ancienne installation',
      r: 'Pour renforcer le raccordement d’une habitation dont l’ancienne installation n’a jamais été contrôlée, il faut une visite de contrôle, et la demande est accompagnée du rapport de contrôle.',
    },
    nl: {
      q: 'verzwaring van de aansluiting keuring|aansluiting van een oud huis verzwaren|teller van 25 A naar 40 A oude installatie',
      r: 'Om de aansluiting te verzwaren van een woning waarvan de oude installatie nooit gecontroleerd werd, is een controlebezoek nodig, en de aanvraag gaat samen met het controleverslag.',
    },
    de: {
      q: 'Verstärkung des Anschlusses Kontrolle|Anschluss eines alten Hauses verstärken|Zähler von 25 A auf 40 A alte Anlage',
      r: 'Um den Anschluss einer Wohnung zu verstärken, deren alte Anlage nie kontrolliert wurde, ist eine Kontrolle nötig, und dem Antrag liegt der Kontrollbericht bei.',
    },
  },
  // ——— Recharge, piscine, solaire, extérieur ———
  {
    id: 'recharge-circuit',
    c: ['7.22.3#1-2'],
    fr: {
      q: 'raccorder une borne de recharge pour voiture électrique|chargeur de voiture sur une prise de courant|circuit séparé pour la borne de recharge|borne de recharge circuit séparé',
      r: 'Il est interdit de raccorder une borne de recharge par une prise de courant ; chaque point de connexion a son propre circuit.',
    },
    nl: {
      q: 'laadpaal voor elektrische auto aansluiten|autolader op een stopcontact|aparte kring voor de laadpaal|laadpaal aparte kring',
      r: 'Een laadpaal aansluiten via een contactdoos is verboden; elk aansluitpunt heeft zijn eigen stroombaan.',
    },
    de: {
      q: 'Ladestation für Elektroauto anschließen|Autoladegerät an einer Steckdose|eigener Stromkreis für die Ladestation|Wallbox anschließen|Ladestation eigener Stromkreis',
      r: 'Eine Ladestation über eine Steckdose anzuschließen ist verboten; jeder Anschlusspunkt hat seinen eigenen Stromkreis.',
    },
  },
  {
    id: 'recharge-diff',
    c: ['7.22.4.1.a#1', '7.22.4.1.b#2-5'],
    fr: {
      q: 'protection différentielle de la borne de recharge|différentiel type B pour voiture électrique|30 mA pour recharger une voiture',
      r: 'Chaque circuit de recharge a son propre différentiel de 30 mA au maximum (ou un transformateur de séparation). Il doit continuer à fonctionner malgré un défaut en courant continu : soit par sa construction, soit avec un détecteur de courant continu qui coupe la borne (dans la borne ou au tableau).',
    },
    nl: {
      q: 'differentieel van de laadpaal|differentieel type B voor elektrische auto|30 mA om een auto te laden',
      r: 'Elke laadkring heeft zijn eigen differentieel van hoogstens 30 mA (of een beschermingstransformator). Die moet blijven werken bij een fout met gelijkstroom: door zijn bouw, of met een gelijkstroomdetectie die de laadpaal uitschakelt (in de laadpaal of in het bord).',
    },
    de: {
      q: 'FI für die Ladestation|FI Typ B für Elektroauto|30 mA zum Laden eines Autos|FI für Wallbox',
      r: 'Jeder Ladestromkreis hat eine eigene Fehlerstrom-Schutzeinrichtung mit höchstens 30 mA (oder einen Trenntransformator). Sie muss auch bei einem Gleichstromfehler funktionieren: durch ihre Bauart oder mit einer Gleichstromerkennung, die die Ladestation abschaltet (in der Station oder im Verteiler).',
    },
  },
  {
    id: 'recharge-ip',
    c: ['7.22.5.1#2-3'],
    fr: {
      q: 'borne de recharge à l’extérieur indice de protection|protéger une borne contre les chocs d’une voiture',
      r: 'Une borne de recharge à ciel ouvert est au moins IP44, et elle est protégée contre une collision que l’on peut raisonnablement prévoir.',
    },
    nl: {
      q: 'laadpaal buiten beschermingsgraad|laadpaal beschermen tegen aanrijding',
      r: 'Een laadpaal in openlucht is minstens IP44, en hij is beschermd tegen een aanrijding die men redelijkerwijs kan voorzien.',
    },
    de: {
      q: 'Ladestation im Freien Schutzart|Ladestation gegen Anfahren schützen',
      r: 'Eine Ladestation im Freien hat mindestens IP44 und ist gegen einen vernünftigerweise vorhersehbaren Aufprall geschützt.',
    },
  },
  {
    id: 'piscine-volumes',
    ok: [3.5], // 2 m + 1,5 m
    c: ['7.2.2#1-6', '7.2.2#10-13'],
    fr: {
      q: 'volumes autour d’une piscine|zone de sécurité électrique autour d’un bassin|distance de sécurité électrique piscine',
      r: 'Autour d’une piscine, le volume 1 va jusqu’à 2 m du bord du bassin et le volume 2 va 1,5 m plus loin (3,5 m en tout), jusqu’à 2,5 m de haut.',
    },
    nl: {
      q: 'volumes rond een zwembad|elektrische veiligheidszone rond een bad buiten|veilige afstand elektriciteit zwembad',
      r: 'Rond een zwembad gaat volume 1 tot 2 m van de rand van het bassin en volume 2 nog 1,5 m verder (3,5 m in totaal), tot 2,5 m hoog.',
    },
    de: {
      q: 'Volumen um ein Schwimmbecken|elektrische Schutzzone um den Pool|Sicherheitsabstand Strom Schwimmbad',
      r: 'Um ein Schwimmbecken reicht Volumen 1 bis 2 m vom Beckenrand und Volumen 2 noch 1,5 m weiter (insgesamt 3,5 m), bis 2,5 m Höhe.',
    },
  },
  {
    id: 'piscine-prise',
    ok: [3.5], // 2 m + 1,5 m (7.2.2)
    c: ['7.2.4.3.a#1-7'],
    fr: {
      q: 'prise de courant à côté d’une piscine|interrupteur près de la piscine|à combien de mètres de la piscine mettre une prise',
      r: 'Près d’une piscine : pas de prise ni d’interrupteur dans les volumes 0 et 1 (jusqu’à 2 m du bord), sauf en enveloppe isolante à plus de 1,25 m du bassin et à au moins 0,3 m du sol. Dans le volume 2 (de 2 à 3,5 m), ils sont admis avec un différentiel de 30 mA ou moins, en très basse tension de sécurité ou avec une séparation individuelle.',
    },
    nl: {
      q: 'stopcontact naast een zwembad|schakelaar bij het zwembad|hoeveel meter van het zwembad een stopcontact',
      r: 'Bij een zwembad: geen contactdoos of schakelaar in volumes 0 en 1 (tot 2 m van de rand), behalve in een isolerend omhulsel op meer dan 1,25 m van het bassin en minstens 0,3 m boven de grond. In volume 2 (van 2 tot 3,5 m) mogen ze met een differentieel van 30 mA of minder, op zeer lage veiligheidsspanning of met een individuele scheiding.',
    },
    de: {
      q: 'Steckdose neben einem Schwimmbecken|Schalter am Pool|wie viele Meter vom Pool darf eine Steckdose sein',
      r: 'An einem Schwimmbecken: keine Steckdose und kein Schalter in den Volumen 0 und 1 (bis 2 m vom Rand), außer in isolierendem Gehäuse mehr als 1,25 m vom Becken und mindestens 0,3 m über dem Boden. In Volumen 2 (2 bis 3,5 m) sind sie mit höchstens 30 mA Fehlerstromschutz, mit Sicherheitskleinspannung oder mit einzelner Schutztrennung erlaubt.',
    },
  },
  {
    id: 'pv-terre',
    c: ['7.112.2#5-7'],
    fr: {
      q: 'mise à la terre des panneaux photovoltaïques|section du fil de terre des panneaux solaires|cadres des modules solaires à la terre',
      r: 'Les cadres métalliques des panneaux solaires et leur structure sont mis à la terre (sauf si le fabricant l’interdit), avec une section au moins égale à celle du conducteur de protection de l’alimentation : au minimum 2,5 mm² avec protection mécanique, 4 mm² sans.',
    },
    nl: {
      q: 'aarding van zonnepanelen|doorsnede van de aarddraad van zonnepanelen|kaders van zonnepanelen aarden',
      r: 'De metalen kaders van zonnepanelen en hun structuur worden geaard (tenzij de fabrikant het verbiedt), met minstens de doorsnede van de beschermingsgeleider van de voeding: minimum 2,5 mm² met mechanische bescherming, 4 mm² zonder.',
    },
    de: {
      q: 'Erdung von Solarmodulen|Querschnitt des Erdungsleiters der Solarmodule|Rahmen der Photovoltaikmodule erden',
      r: 'Die Metallrahmen der Solarmodule und ihre Tragkonstruktion werden geerdet (außer wenn der Hersteller es verbietet), mindestens mit dem Querschnitt des Schutzleiters der Versorgung: mindestens 2,5 mm² mit mechanischem Schutz, 4 mm² ohne.',
    },
  },
  {
    id: 'exterieur-ip',
    c: ['5.3.2.2#1', 'tableau 5.4 = 5.3.2.2#3-10'],
    fr: {
      q: 'indice IP d’une prise ou d’une lampe à l’extérieur|matériel dehors sous la pluie quel IP|IP dans une cave humide|degré de protection selon la présence d’eau',
      r: 'L’indice dépend de l’eau présente : lieu temporairement humide IPX1, humide IPX3, mouillé IPX4, arrosé IPX5, paquets d’eau IPX6, immergé IPX7, submergé IPX8.',
    },
    nl: {
      q: 'IP-waarde van een stopcontact of lamp buiten|materieel buiten in de regen welke IP|IP in een vochtige kelder|beschermingsgraad volgens de aanwezigheid van water',
      r: 'De waarde hangt af van het water: tijdelijk vochtig IPX1, vochtig IPX3, nat IPX4, besproeid IPX5, watermassa’s IPX6, overstroomd IPX7, permanent ondergedompeld IPX8.',
    },
    de: {
      q: 'IP-Schutzart einer Steckdose oder Lampe im Freien|Material draußen im Regen welche IP|IP in einem feuchten Keller|Schutzart nach Vorhandensein von Wasser',
      r: 'Die Schutzart hängt vom Wasser ab: Tropfwasser IPX1, Sprühwasser IPX3, Spritzwasser IPX4, Strahlwasser IPX5, Schwallwasser IPX6, Eintauchen IPX7, Untertauchen IPX8.',
    },
  },
  // ——— Anciennes installations (avant le 1er octobre 1981) ———
  {
    id: 'ancien-prises',
    c: ['8.2.1#1', '8.2.1#37', '8.2.1#44'],
    fr: {
      q: 'plus de huit prises sur un circuit dans une vieille maison|tolérance du nombre de prises avant 1981|ancienne installation 12 prises sur le même circuit',
      r: 'Dans une installation d’avant le 1er octobre 1981, plus de 8 prises par circuit peuvent rester en service, si la puissance des appareils fixes raccordés ne dépasse pas ce que la canalisation supporte.',
    },
    nl: {
      c: { '8.2.1#37': '45' },
      q: 'meer dan acht stopcontacten op een kring in een oud huis|afwijking aantal stopcontacten voor 1981|oude installatie 12 stopcontacten op dezelfde kring',
      r: 'In een installatie van voor 1 oktober 1981 mogen meer dan 8 contactdozen per stroombaan in dienst blijven, als het vermogen van de aangesloten vaste toestellen niet hoger is dan wat de leiding aankan.',
    },
    de: {
      q: 'mehr als acht Steckdosen auf einem Stromkreis in einem alten Haus|Abweichung Anzahl Steckdosen vor 1981|alte Anlage 12 Steckdosen auf demselben Stromkreis',
      r: 'In einer Anlage aus der Zeit vor dem 1. Oktober 1981 dürfen mehr als 8 Steckdosen pro Stromkreis in Betrieb bleiben, wenn die Leistung der angeschlossenen ortsfesten Geräte die Belastbarkeit der Leitung nicht übersteigt.',
    },
  },
  {
    id: 'ancien-terre',
    c: ['8.2.1#1', '8.2.1#72'],
    fr: {
      q: 'conducteur de terre d’une ancienne installation 6 mm²|fil de terre de 6 mm² avant 1981 accepté|vieille maison section du conducteur de terre',
      r: 'Dans une installation d’avant le 1er octobre 1981, un conducteur de terre en cuivre d’au moins 6 mm² peut rester en service.',
    },
    nl: {
      q: 'aardgeleider van een oude installatie 6 mm²|aarddraad van 6 mm² voor 1981 aanvaard|oud huis doorsnede van de aardgeleider',
      r: 'In een installatie van voor 1 oktober 1981 mag een koperen aardgeleider van minstens 6 mm² in dienst blijven.',
    },
    de: {
      q: 'Erdungsleiter einer alten Anlage 6 mm²|6 mm² Erdungsleiter vor 1981 erlaubt|altes Haus Querschnitt des Erdungsleiters',
      r: 'In einer Anlage aus der Zeit vor dem 1. Oktober 1981 darf ein Erdungsleiter aus Kupfer mit mindestens 6 mm² in Betrieb bleiben.',
    },
  },
  {
    id: 'ancien-section',
    c: ['8.2.1#1', '8.2.1#32'],
    fr: {
      q: 'fils de 1 mm² dans une ancienne installation|section tolérée avant 1981 pour les prises|vieille maison câblée en 1,5 mm² pour les prises',
      r: 'Dans une installation d’avant le 1er octobre 1981, des conducteurs de moins de 2,5 mm² mais d’au moins 1 mm² peuvent rester. Ceux de 1 mm² sont protégés par un fusible de 6 A ou un disjoncteur de 10 A au maximum.',
    },
    nl: {
      q: 'draden van 1 mm² in een oude installatie|toegelaten doorsnede voor 1981 voor stopcontacten|oud huis met 1,5 mm² voor stopcontacten',
      r: 'In een installatie van voor 1 oktober 1981 mogen geleiders van minder dan 2,5 mm² maar minstens 1 mm² blijven. Die van 1 mm² worden beschermd door een zekering van hoogstens 6 A of een automaat van hoogstens 10 A.',
    },
    de: {
      q: 'Drähte mit 1 mm² in einer alten Anlage|zulässiger Querschnitt vor 1981 für Steckdosen|altes Haus mit 1,5 mm² für Steckdosen',
      r: 'In einer Anlage aus der Zeit vor dem 1. Oktober 1981 dürfen Leiter unter 2,5 mm², aber mit mindestens 1 mm² bleiben. Die mit 1 mm² werden durch eine Sicherung bis 6 A oder einen Leitungsschutzschalter bis 10 A geschützt.',
    },
  },
  {
    id: 'ancien-prise-sans-terre',
    c: ['8.2.1#1', '8.2.1#37-38', '8.2.1#45'],
    fr: {
      // Un tableau coupe cette phrase en deux dans le PDF français.
      suite: { '8.2.1#37-38': ['Section minimale de la canalisation électrique à protéger en mm²', 43] },
      q: 'prises sans terre dans une ancienne maison|vieille installation sans fil de terre|prise sans terre avant 1981 tolérée',
      r: 'Dans une installation d’avant le 1er octobre 1981, des prises sans contact de terre peuvent rester si leur câble n’a pas de conducteur de protection et si elles sont protégées par un différentiel de 30 mA ou moins. Une prise avec une broche de terre qui n’est pas reliée à la terre est interdite.',
    },
    nl: {
      c: { '8.2.1#37-38': '45-46' },
      q: 'stopcontacten zonder aarding in een oud huis|oude installatie zonder aarddraad|stopcontact zonder aarding voor 1981 toegelaten',
      r: 'In een installatie van voor 1 oktober 1981 mogen contactdozen zonder aardingscontact blijven als hun leiding geen beschermingsgeleider heeft en als ze door een differentieel van 30 mA of minder beschermd zijn. Een contactdoos met een aardpen die niet met de aarde verbonden is, is verboden.',
    },
    de: {
      c: { '8.2.1#37-38': '48-49' },
      q: 'Steckdosen ohne Erdung in einem alten Haus|alte Anlage ohne Schutzleiter|Steckdose ohne Erdung vor 1981 erlaubt',
      r: 'In einer Anlage aus der Zeit vor dem 1. Oktober 1981 dürfen Steckdosen ohne Erdungskontakt bleiben, wenn ihre Leitung keinen Schutzleiter hat und sie durch höchstens 30 mA Fehlerstromschutz geschützt sind. Eine Steckdose mit einem Erdungsstift, der nicht mit der Erde verbunden ist, ist verboten.',
    },
  },
  {
    id: 'ancien-eclairage',
    c: ['8.2.1#1', '8.2.1#81'],
    fr: {
      q: 'un seul circuit d’éclairage dans une ancienne installation|vieille maison un circuit de lumière accepté',
      r: 'Dans une installation d’avant le 1er octobre 1981, un seul circuit d’éclairage est toléré.',
    },
    nl: {
      q: 'één verlichtingskring in een oude installatie|oud huis met één lichtkring aanvaard',
      r: 'In een installatie van voor 1 oktober 1981 is één enkele verlichtingskring toegelaten.',
    },
    de: {
      q: 'nur ein Lichtstromkreis in einer alten Anlage|altes Haus mit einem Lichtstromkreis erlaubt',
      r: 'In einer Anlage aus der Zeit vor dem 1. Oktober 1981 ist ein einziger Beleuchtungsstromkreis zulässig.',
    },
  },
  {
    id: 'ancien-interrupteur',
    c: ['8.2.1#1', '8.2.1#5', '8.2.1#28'],
    fr: {
      q: 'interrupteur général de 25 A ancienne installation|différentiel de 25 A ancienne maison toléré',
      r: 'Dans une installation d’avant le 1er octobre 1981, un interrupteur général d’au moins 25 A peut rester en service. Un différentiel de moins de 40 A peut aussi rester.',
    },
    nl: {
      q: 'hoofdschakelaar van 25 A oude installatie|differentieel van 25 A oud huis toegelaten',
      r: 'In een installatie van voor 1 oktober 1981 mag een hoofdschakelaar van minstens 25 A in dienst blijven. Een differentieel onder 40 A mag ook blijven.',
    },
    de: {
      q: 'Hauptschalter mit 25 A alte Anlage|25 A FI in altem Haus erlaubt',
      r: 'In einer Anlage aus der Zeit vor dem 1. Oktober 1981 darf ein Hauptschalter mit mindestens 25 A in Betrieb bleiben. Auch eine Fehlerstrom-Schutzeinrichtung unter 40 A darf bleiben.',
    },
  },
  // ——— Tension dangereuse ———
  {
    id: 'tension-limite',
    c: ['tableau 2.3 = 2.4.1#114-120'],
    fr: {
      q: 'tension dangereuse pour l’homme|tension de sécurité 50 V 25 V 12 V|tension limite de contact peau sèche ou mouillée',
      r: 'La tension limite conventionnelle est, en courant alternatif, de 50 V avec la peau sèche, 25 V avec la peau mouillée et 12 V pour un corps immergé (en continu lisse : 120, 60 et 30 V).',
    },
    nl: {
      q: 'gevaarlijke spanning voor de mens|veiligheidsspanning 50 V 25 V 12 V|grensspanning droge of natte huid',
      r: 'De conventionele grensspanning is, in wisselspanning, 50 V bij droge huid, 25 V bij natte huid en 12 V bij een ondergedompeld lichaam (gelijkspanning zonder rimpel: 120, 60 en 30 V).',
    },
    de: {
      q: 'gefährliche Spannung für den Menschen|Sicherheitsspannung 50 V 25 V 12 V|Grenzspannung bei trockener oder nasser Haut',
      r: 'Die vereinbarte Grenzspannung beträgt bei Wechselspannung 50 V bei trockener Haut, 25 V bei nasser Haut und 12 V bei eingetauchtem Körper (Gleichspannung ohne Welligkeit: 120, 60 und 30 V).',
    },
  },
  // ——— Voisinage, surtensions, travail ———
  {
    id: 'voisinage-tuyaux',
    c: ['5.2.8#1-2', '5.2.8#4'],
    fr: {
      q: 'distance entre un câble électrique et une conduite d’eau ou de gaz|câble à côté d’un tuyau de chauffage|câble électrique sous un tuyau d’eau|combien de centimètres entre l’électricité et le gaz',
      r: 'Le Livre 1 ne donne pas ici de distance en centimètres : l’écart doit suffire pour travailler sur un tuyau sans abîmer le câble, et inversement. Près d’un tuyau de chauffage, le câble reste assez loin ou est séparé par un écran isolant de la chaleur. Il ne court pas juste en dessous et en parallèle d’un tuyau où l’eau peut condenser, sauf s’il est protégé.',
    },
    nl: {
      q: 'afstand tussen een elektrische kabel en een water- of gasleiding|kabel naast een verwarmingsbuis|elektrische kabel onder een waterleiding|hoeveel centimeter tussen elektriciteit en gas',
      r: 'Boek 1 geeft hier geen afstand in centimeter: de afstand moet volstaan om aan een leiding te werken zonder de andere te beschadigen. Bij een verwarmingsleiding blijft de kabel ver genoeg of wordt hij afgeschermd tegen de warmte. Hij loopt niet evenwijdig vlak onder een leiding waar water op kan condenseren, tenzij hij beschermd is.',
    },
    de: {
      q: 'Abstand zwischen einem Stromkabel und einer Wasser- oder Gasleitung|Kabel neben einem Heizungsrohr|Stromkabel unter einem Wasserrohr|wie viele Zentimeter zwischen Strom und Gas',
      r: 'Buch 1 nennt hier keinen Abstand in Zentimetern: Der Abstand muss reichen, um an einer Leitung zu arbeiten, ohne die andere zu beschädigen. Neben einem Heizungsrohr bleibt das Kabel weit genug entfernt oder wird gegen Wärme abgeschirmt. Es verläuft nicht parallel unter einer Leitung, an der Wasser kondensieren kann, außer wenn es geschützt ist.',
    },
  },
  {
    id: 'surtensions',
    c: ['4.5.1#1-4'],
    fr: {
      q: 'parafoudre obligatoire dans une maison|protection contre la foudre et les surtensions|faut-il un parasurtenseur dans le tableau',
      r: 'Le Livre 1 demande de protéger les personnes et les biens contre les surtensions (foudre, manœuvres) d’après les règles de l’art, mais il n’écrit pas en toutes lettres qu’un parafoudre est obligatoire dans une habitation.',
    },
    nl: {
      q: 'overspanningsbeveiliging verplicht in een huis|bescherming tegen bliksem en overspanning|is een overspanningsafleider nodig in het verdeelbord',
      r: 'Boek 1 vraagt om personen en goederen te beschermen tegen overspanningen (bliksem, schakelen) volgens de regels van goed vakmanschap, maar het schrijft niet letterlijk dat een overspanningsafleider in een woning verplicht is.',
    },
    de: {
      q: 'Überspannungsschutz im Haus Pflicht|Schutz gegen Blitz und Überspannung|braucht der Verteiler einen Überspannungsableiter',
      r: 'Buch 1 verlangt, Personen und Güter nach den Regeln des Fachs gegen Überspannungen (Blitz, Schaltvorgänge) zu schützen, schreibt aber nicht ausdrücklich, dass ein Überspannungsableiter in einer Wohnung Pflicht ist.',
    },
  },
  {
    id: 'sous-tension',
    c: ['9.3.4.1.a#5-9'],
    fr: {
      q: 'travailler sous tension est-il permis|faut-il couper le courant avant de travailler|intervenir sur une installation sans couper',
      r: 'Les travaux se font en principe hors tension. Travailler sous tension n’est permis que si trois conditions sont réunies : l’installation le permet, une méthode de travail adaptée est appliquée, et les besoins du service l’imposent.',
    },
    nl: {
      c: { '9.3.4.1.a#5-9': '6-10' },
      q: 'onder spanning werken toegelaten|moet de stroom uit voor de werken|aan een installatie werken zonder uit te schakelen',
      r: 'Werken gebeuren in principe buiten spanning. Onder spanning werken mag alleen als drie voorwaarden vervuld zijn: de installatie laat het toe, er wordt een aangepaste werkmethode toegepast, en de dienst vereist het.',
    },
    de: {
      q: 'ist Arbeiten unter Spannung erlaubt|muss man vor der Arbeit den Strom abschalten|an einer Anlage arbeiten ohne abzuschalten',
      r: 'Arbeiten erfolgen grundsätzlich spannungsfrei. Unter Spannung darf nur gearbeitet werden, wenn drei Bedingungen erfüllt sind: Die Anlage lässt es zu, es wird eine angemessene Arbeitsmethode angewendet, und der Betrieb macht es erforderlich.',
    },
  },
];
