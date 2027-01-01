// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Bouton « Vidéos » (26/12/2026) : ouvre la liste de lecture YouTube dans le navigateur de l'appareil
// (Windows, Linux, Android). Seulement une liste de YouTube, jamais une autre adresse.

use tauri_plugin_opener::OpenerExt;

const DEBUT: &str = "https://www.youtube.com/playlist?list=";

fn permise(adresse: &str) -> bool {
    adresse
        .strip_prefix(DEBUT)
        .is_some_and(|l| !l.is_empty() && l.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_'))
}

#[tauri::command]
pub fn videos_ouvrir(app: tauri::AppHandle, adresse: String) -> Result<(), String> {
    if !permise(&adresse) {
        return Err("adresse refusée".into());
    }
    app.opener().open_url(adresse, None::<&str>).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::permise;

    #[test]
    fn seulement_une_liste_youtube() {
        assert!(permise("https://www.youtube.com/playlist?list=PLLzpfwAM869Q"));
        for refusee in [
            "https://www.youtube.com/playlist?list=",
            "https://www.youtube.com/playlist?list=a&b=c",
            "https://www.youtube.com/watch?v=abc",
            "https://exemple.be/?https://www.youtube.com/playlist?list=a",
            "file:///C:/Windows/notepad.exe",
        ] {
            assert!(!permise(refusee), "{refusee}");
        }
    }
}
