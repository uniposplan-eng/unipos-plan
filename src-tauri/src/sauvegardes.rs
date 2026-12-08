// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Sauvegardes automatiques (comme Trikker) : une copie du dossier en cours est écrite
// régulièrement dans un dossier interne du programme (pas dans les dossiers de l'utilisateur),
// sous le nom « Sauvegarde - AAAA-MM-JJ HH.MM.SS - Nom [clé].unipos ». La clé distingue deux
// dossiers de même nom. Une seule sauvegarde par dossier : chaque nouvelle copie remplace la
// précédente, et elles sont effacées dès que le dossier est bien enregistré (demande de
// l'utilisateur du 8/11/2026 : ne voir qu'un fichier par plan). On les rouvre depuis la fenêtre
// Configuration (onglet Sauvegardes).

use std::fs;
use std::io;
use std::path::{Path, PathBuf};

pub const NOM_DOSSIER: &str = "UniPos Plan - Sauvegardes";
const PREFIXE: &str = "Sauvegarde - ";
const EXTENSION: &str = ".unipos";

#[derive(serde::Serialize, Debug, PartialEq)]
pub struct Sauvegarde {
    /// Nom du fichier (sert à la rouvrir).
    pub fichier: String,
    /// Nom du dossier sauvegardé.
    pub dossier: String,
    /// « AAAA-MM-JJ HH.MM.SS ».
    pub horodatage: String,
    /// Clé du dossier (vide pour les sauvegardes d'avant le 8/11/2026).
    pub cle: String,
}

/// Nom de dossier utilisable dans un nom de fichier Windows (sans \ / : * ? " < > | [ ]).
fn nettoyer(nom: &str) -> String {
    let n: String = nom
        .trim()
        .trim_end_matches(EXTENSION)
        .chars()
        .map(|c| if "\\/:*?\"<>|[]".contains(c) || c.is_control() { '_' } else { c })
        // Raccourci : un nom très long dépassait la longueur maximale d'un nom de fichier
        // (et d'un chemin Windows), la sauvegarde échouait sans rien dire (essai du 9/11/2026).
        .take(60)
        .collect();
    // Android et Linux comptent en octets (255 au plus pour tout le nom du fichier) : une lettre
    // accentuée en prend 2, une émoticône 4. 60 émoticônes échouaient sur la tablette (« File name
    // too long »). Le nom du dossier garde au plus 150 octets, coupé entre deux lettres.
    let mut octets = 0;
    let n: String = n
        .chars()
        .take_while(|c| {
            octets += c.len_utf8();
            octets <= 150
        })
        .collect();
    let n = n.trim().to_string();
    if n.is_empty() { "Nouveau dossier".into() } else { n }
}

fn cle_valide(cle: &str) -> bool {
    !cle.is_empty() && cle.len() <= 40 && cle.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
}

fn decoder(fichier: &str) -> Option<Sauvegarde> {
    let reste = fichier.strip_prefix(PREFIXE)?.strip_suffix(EXTENSION)?;
    // « AAAA-MM-JJ HH.MM.SS » fait 19 caractères, suivi de « - ».
    let horodatage = reste.get(..19)?;
    let mut dossier = reste.get(19..)?.strip_prefix(" - ")?;
    let mut cle = "";
    if let Some((d, c)) = dossier.strip_suffix(']').and_then(|s| s.rsplit_once(" [")) {
        if cle_valide(c) {
            dossier = d;
            cle = c;
        }
    }
    Some(Sauvegarde { fichier: fichier.into(), dossier: dossier.into(), horodatage: horodatage.into(), cle: cle.into() })
}

/// Toutes les sauvegardes du dossier `base`, les plus récentes d'abord.
pub fn lister(base: &Path) -> Vec<Sauvegarde> {
    let mut liste: Vec<Sauvegarde> = fs::read_dir(base)
        .map(|it| it.filter_map(|e| e.ok()).filter_map(|e| decoder(&e.file_name().to_string_lossy())).collect())
        .unwrap_or_default();
    liste.sort_by(|a, b| b.horodatage.cmp(&a.horodatage).then(a.dossier.cmp(&b.dossier)));
    liste
}

/// Écrit la sauvegarde du dossier de clé `cle`, puis efface ses sauvegardes précédentes.
pub fn ecrire(base: &Path, nom: &str, cle: &str, horodatage: &str, texte: &str) -> io::Result<PathBuf> {
    if horodatage.len() != 19 || !horodatage.chars().all(|c| c.is_ascii_digit() || "-. ".contains(c)) {
        return Err(io::Error::new(io::ErrorKind::InvalidInput, "horodatage invalide"));
    }
    if !cle_valide(cle) {
        return Err(io::Error::new(io::ErrorKind::InvalidInput, "clé invalide"));
    }
    fs::create_dir_all(base)?;
    let fichier = format!("{PREFIXE}{horodatage} - {} [{cle}]{EXTENSION}", nettoyer(nom));
    let chemin = base.join(&fichier);
    fs::write(&chemin, texte)?;
    for ancienne in lister(base).into_iter().filter(|s| s.cle == cle && s.fichier != fichier) {
        let _ = fs::remove_file(base.join(ancienne.fichier));
    }
    Ok(chemin)
}

/// Efface toutes les sauvegardes du dossier de clé `cle` (il vient d'être enregistré).
pub fn effacer(base: &Path, cle: &str) -> usize {
    if !cle_valide(cle) {
        return 0;
    }
    lister(base).into_iter().filter(|s| s.cle == cle && fs::remove_file(base.join(&s.fichier)).is_ok()).count()
}

/// Sauvegardes d'avant le 8/11/2026 (sans clé, jusqu'à 5 par dossier) : seule la plus récente
/// de chaque dossier est gardée.
pub fn elaguer_anciennes(base: &Path) {
    let mut vus = std::collections::HashSet::new();
    for s in lister(base).into_iter().filter(|s| s.cle.is_empty()) {
        if !vus.insert(s.dossier.clone()) {
            let _ = fs::remove_file(base.join(s.fichier));
        }
    }
}

/// Déplace les sauvegardes de l'ancien dossier vers `base` (seulement les fichiers
/// « Sauvegarde - … »), puis retire l'ancien dossier s'il est vide. Sans effet s'il n'existe pas.
pub fn reprendre_ancien(ancien: &Path, base: &Path) {
    let Ok(it) = fs::read_dir(ancien) else { return };
    if ancien == base || fs::create_dir_all(base).is_err() {
        return;
    }
    for e in it.filter_map(|e| e.ok()) {
        let nom = e.file_name();
        if decoder(&nom.to_string_lossy()).is_none() {
            continue;
        }
        let cible = base.join(&nom);
        if cible.exists() {
            let _ = fs::remove_file(e.path());
        } else if fs::rename(e.path(), &cible).is_err() && fs::copy(e.path(), &cible).is_ok() {
            let _ = fs::remove_file(e.path());
        }
    }
    let _ = fs::remove_dir(ancien);
}

/// Lit une sauvegarde par son nom de fichier (jamais un autre fichier que les sauvegardes).
pub fn lire(base: &Path, fichier: &str) -> io::Result<String> {
    if decoder(fichier).is_none() || fichier.contains(['\\', '/']) {
        return Err(io::Error::new(io::ErrorKind::InvalidInput, "ce n'est pas une sauvegarde"));
    }
    fs::read_to_string(base.join(fichier))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn dossier_essai(nom: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("unipos-essai-{nom}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        d
    }

    #[test]
    fn une_seule_sauvegarde_par_dossier_meme_nom_distinct() {
        let base = dossier_essai("une");
        for s in 0..3 {
            ecrire(&base, "Maison Dupont.unipos", "a1", &format!("2026-10-06 10.00.0{s}"), "{}").unwrap();
        }
        // Deux « Nouveau dossier » différents ne se remplacent pas.
        ecrire(&base, "Nouveau dossier", "b2", "2026-10-06 09.00.00", "x").unwrap();
        ecrire(&base, "Nouveau dossier", "c3", "2026-10-06 09.00.01", "y").unwrap();
        let liste = lister(&base);
        assert_eq!(liste.len(), 3);
        let dupont: Vec<_> = liste.iter().filter(|s| s.dossier == "Maison Dupont").collect();
        assert_eq!(dupont.len(), 1);
        assert_eq!(dupont[0].horodatage, "2026-10-06 10.00.02");
        assert_eq!(dupont[0].cle, "a1");
        // Enregistré : ses sauvegardes disparaissent, pas celles des autres.
        assert_eq!(effacer(&base, "a1"), 1);
        assert_eq!(lister(&base).len(), 2);
        assert_eq!(effacer(&base, "../x"), 0);
        fs::remove_dir_all(&base).unwrap();
    }

    #[test]
    fn nettoie_le_nom_et_relit_la_sauvegarde() {
        let base = dossier_essai("nom");
        let chemin = ecrire(&base, "Rue: 12/B? [x]", "k9", "2026-10-06 11.30.00", "contenu").unwrap();
        assert!(chemin.ends_with("Sauvegarde - 2026-10-06 11.30.00 - Rue_ 12_B_ _x_ [k9].unipos"));
        let s = &lister(&base)[0];
        assert_eq!((s.dossier.as_str(), s.cle.as_str()), ("Rue_ 12_B_ _x_", "k9"));
        assert_eq!(lire(&base, &s.fichier).unwrap(), "contenu");
        assert!(lire(&base, "..\\secret.txt").is_err());
        assert!(ecrire(&base, "x", "k9", "../../etc", "").is_err());
        assert!(ecrire(&base, "x", "../k", "2026-10-06 11.30.00", "").is_err());
        fs::remove_dir_all(&base).unwrap();
    }

    #[test]
    fn nom_tres_long_ou_bizarre_la_sauvegarde_se_fait_quand_meme() {
        // Essai du 9/11/2026 : un nom de 300 caractères dépassait la longueur maximale d'un
        // chemin Windows (260) : la sauvegarde échouait à chaque fois, sans rien dire.
        let base = dossier_essai("long");
        let long = "Installation électrique de la maison de Monsieur et Madame Dupont-Lambert ".repeat(4);
        let chemin = ecrire(&base, &long, "k1", "2026-11-09 08.00.00", "contenu").unwrap();
        assert!(chemin.file_name().unwrap().to_string_lossy().chars().count() <= 140);
        assert_eq!(lire(&base, &lister(&base)[0].fichier).unwrap(), "contenu");
        // Noms réservés de Windows, points, espaces, accents, émoticônes, caractères de contrôle.
        for (i, nom) in ["CON", "NUL.unipos", " . ", "...", "a\u{0}b\tc", "Été 2026 🏠", "\\\\serveur\\partage", "C:\\x\\y.unipos", ""]
            .iter()
            .enumerate()
        {
            let cle = format!("k{}", i + 2);
            ecrire(&base, nom, &cle, "2026-11-09 08.00.01", "x").unwrap();
            assert!(lister(&base).iter().any(|s| s.cle == cle), "{nom:?}");
        }
        assert_eq!(nettoyer("Été 2026 🏠"), "Été 2026 🏠");
        // Essai sur la tablette du 9/11/2026 : 60 émoticônes dépassaient les 255 octets d'un nom
        // de fichier Android. Le nom entier reste sous cette limite, quelle que soit l'écriture.
        for nom in ["🏠⚡".repeat(30), "住宅电气安装".repeat(20), "É".repeat(200)] {
            let fichier = ecrire(&base, &nom, "k99", "2026-11-09 08.00.02", "x").unwrap();
            assert!(fichier.file_name().unwrap().to_string_lossy().len() <= 255, "{nom}");
        }
        assert_eq!(nettoyer("   "), "Nouveau dossier");
        fs::remove_dir_all(&base).unwrap();
    }

    #[test]
    fn reprend_et_elague_les_anciennes_sauvegardes() {
        let ancien = dossier_essai("ancien");
        let base = dossier_essai("nouveau");
        fs::create_dir_all(&ancien).unwrap();
        for s in 0..3 {
            fs::write(ancien.join(format!("Sauvegarde - 2026-10-06 11.22.4{s} - Dupont.unipos")), format!("{s}")).unwrap();
        }
        fs::write(ancien.join("autre.txt"), "x").unwrap();
        reprendre_ancien(&ancien, &base);
        elaguer_anciennes(&base);
        let liste = lister(&base);
        assert_eq!(liste.len(), 1);
        assert_eq!((liste[0].dossier.as_str(), liste[0].cle.as_str()), ("Dupont", ""));
        assert_eq!(lire(&base, &liste[0].fichier).unwrap(), "2");
        // Un fichier qui n'est pas une sauvegarde reste là, avec son dossier.
        assert!(ancien.join("autre.txt").exists());
        reprendre_ancien(&dossier_essai("absent"), &base);
        fs::remove_dir_all(&ancien).unwrap();
        fs::remove_dir_all(&base).unwrap();
    }
}
