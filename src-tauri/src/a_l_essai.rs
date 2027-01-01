// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Nouveautés à l'essai (23/12/2026) : déjà dans le programme, mais montrées seulement sur les ordinateurs
// de l'auteur, tant qu'il n'en est pas sûr. Leur nom est écrit dans « UniPos Plan\Installation\À l'essai.txt »
// de son OneDrive (un par ligne) ; sans ce fichier, donc chez tous les autres, rien n'est montré.

use std::path::{Path, PathBuf};

const FICHIER: [&str; 3] = ["UniPos Plan", "Installation", "À l'essai.txt"];

fn lire(dossiers: &[PathBuf]) -> Vec<String> {
    dossiers
        .iter()
        .filter_map(|d| std::fs::read_to_string(FICHIER.iter().fold(d.clone(), |c, x| c.join(Path::new(x)))).ok())
        .flat_map(|t| t.trim_start_matches('\u{feff}').lines().map(|l| l.trim().to_lowercase()).collect::<Vec<_>>())
        .filter(|l| !l.is_empty())
        .collect()
}

#[tauri::command]
pub fn a_l_essai() -> Vec<String> {
    #[cfg(desktop)]
    return lire(&crate::mises_a_jour::dossiers_onedrive());
    // Tablette de l'auteur : la version installée par le câble (npm run android) seulement, jamais celle qui est publiée.
    #[cfg(all(mobile, debug_assertions))]
    return vec!["multifilaire".to_string()];
    #[cfg(all(mobile, not(debug_assertions)))]
    return lire(&[]);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn montre_seulement_avec_le_fichier() {
        let base = std::env::temp_dir().join(format!("unipos-essai-{}", std::process::id()));
        assert!(lire(&[base.clone()]).is_empty());
        std::fs::create_dir_all(base.join(FICHIER[0]).join(FICHIER[1])).unwrap();
        std::fs::write(base.join(FICHIER[0]).join(FICHIER[1]).join(FICHIER[2]), "\u{feff}Multifilaire\r\n\r\n").unwrap();
        assert_eq!(lire(&[base.clone()]), vec!["multifilaire".to_string()]);
        let _ = std::fs::remove_dir_all(&base);
    }
}
