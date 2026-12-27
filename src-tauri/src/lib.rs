// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Démarrage de l'application. Tout le logiciel est dans la partie web (dossier src/) ;
// cette partie en Rust ouvre la fenêtre, donne accès aux fenêtres « Ouvrir » /
// « Enregistrer sous », et transmet le dossier ouvert par double-clic dans l'Explorateur.

mod a_l_essai;
#[cfg(desktop)]
mod fenetres;
#[cfg(desktop)]
mod ia_grande;
#[cfg(desktop)]
mod mises_a_jour;
mod sauvegardes;
mod videos;

use tauri::Manager;
use tauri_plugin_fs::FsExt;

/// Dossier donné au démarrage (double-clic sur un fichier, ou « Ouvrir avec »).
#[derive(serde::Serialize)]
struct FichierDemarrage {
    nom: String,
    chemin: String,
    texte: String,
}

/// Caractères 0x80 à 0x9F de Windows-1252 (les autres octets valent leur code Unicode).
const WINDOWS_1252: [char; 32] = [
    '€', '\u{81}', '‚', 'ƒ', '„', '…', '†', '‡', 'ˆ', '‰', 'Š', '‹', 'Œ', '\u{8d}', 'Ž', '\u{8f}', '\u{90}', '‘', '’', '“', '”', '•',
    '–', '—', '˜', '™', 'š', '›', 'œ', '\u{9d}', 'ž', 'Ÿ',
];

/// Texte d'un fichier : UTF-8 si possible, sinon Windows-1252 (ancien fichier Trikker).
fn decoder_texte(octets: Vec<u8>) -> String {
    let texte = match String::from_utf8(octets) {
        Ok(t) => t,
        Err(e) => e
            .into_bytes()
            .iter()
            .map(|&o| if (0x80..0xa0).contains(&o) { WINDOWS_1252[(o - 0x80) as usize] } else { o as char })
            .collect(),
    };
    texte.trim_start_matches('\u{feff}').to_string()
}

fn extension_valide(extension: &str) -> bool {
    (1..=10).contains(&extension.len()) && extension.chars().all(|c| c.is_ascii_alphanumeric())
}

/// Ouvre le fichier donné au démarrage. Avant, un fichier illisible (dossier, chemin inexistant,
/// fichier non UTF-8) donnait un « Nouveau dossier » vide sans explication (essai Linux du
/// 8/11/2026) : l'erreur est maintenant rendue à la page, qui l'affiche.
#[tauri::command]
fn fichier_demarrage(app: tauri::AppHandle) -> Result<Option<FichierDemarrage>, String> {
    // args_os : sous Linux, un nom de fichier pas écrit en UTF-8 arrêtait le programme.
    let Some(argument) = std::env::args_os().skip(1).find(|a| !a.to_string_lossy().starts_with('-')) else {
        return Ok(None);
    };
    let chemin = argument.to_string_lossy().into_owned();
    let p = std::path::PathBuf::from(&argument);
    if !p.exists() {
        // Messages repris par la page (texteErreur) et dits dans la langue choisie.
        return Err(format!("No such file ({chemin})"));
    }
    if p.is_dir() {
        return Err(format!("Is a directory ({chemin})"));
    }
    let octets = std::fs::read(&p).map_err(|e| e.to_string())?;
    // Autorise la réécriture de ce fichier par « Enregistrer ».
    let _ = app.fs_scope().allow_file(&p);
    Ok(Some(FichierDemarrage {
        nom: p.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_else(|| chemin.clone()),
        chemin,
        texte: decoder_texte(octets),
    }))
}

#[derive(serde::Serialize)]
struct CheminEnregistrement {
    chemin: String,
    existe: bool,
}

/// Sous Linux, la fenêtre « Enregistrer sous » n'ajoute pas l'extension à un nom tapé sans elle :
/// on l'ajoute, et on autorise l'écriture du nouveau chemin. Seulement pour un chemin choisi par
/// l'utilisateur dans cette fenêtre (déjà autorisé), jamais pour un autre.
#[tauri::command]
fn chemin_avec_extension(app: tauri::AppHandle, chemin: String, extension: String) -> Result<CheminEnregistrement, String> {
    // Extension : quelques lettres ou chiffres (« unipos », « pdf ») ; jamais « ../… » qui
    // autoriserait l'écriture d'un autre fichier (essai du 9/11/2026).
    if !extension_valide(&extension) {
        return Err("extension non valable".into());
    }
    let scope = app.fs_scope();
    if !scope.is_allowed(&chemin) {
        return Err("chemin non autorisé".into());
    }
    let nouveau = std::path::PathBuf::from(format!("{chemin}.{extension}"));
    scope.allow_file(&nouveau).map_err(|e| e.to_string())?;
    Ok(CheminEnregistrement {
        existe: nouveau.exists(),
        chemin: nouveau.to_string_lossy().into_owned(),
    })
}

/// « Enregistrer » un dossier sans jamais abîmer l'ancien fichier (sauvegardes::ecrire_sur). Seulement un chemin
/// choisi ou ouvert par l'utilisateur. Les adresses d'Android (content://) passent par l'extension.
#[tauri::command(async)]
fn fichier_ecrire(app: tauri::AppHandle, chemin: String, texte: String) -> Result<(), String> {
    if !app.fs_scope().is_allowed(&chemin) {
        return Err("chemin non autorisé".into());
    }
    sauvegardes::ecrire_sur(std::path::Path::new(&chemin), texte.as_bytes()).map_err(|e| e.to_string())
}

/// Dossier des sauvegardes automatiques : dossier interne du programme (« Sauvegardes » dans ses
/// données), invisible dans les dossiers de l'utilisateur (demande du 8/11/2026). Les anciens
/// dossiers (Documents jusqu'au 6/10/2026, puis Téléchargements) y sont repris, en ne gardant que
/// la plus récente de chaque dossier.
fn dossier_sauvegardes(app: &tauri::AppHandle) -> Result<std::path::PathBuf, String> {
    let base = app.path().app_data_dir().map_err(|e| e.to_string())?.join("Sauvegardes");
    let mut repris = false;
    for ancien in [app.path().document_dir(), app.path().download_dir()].into_iter().flatten() {
        let ancien = ancien.join(sauvegardes::NOM_DOSSIER);
        if ancien.exists() {
            sauvegardes::reprendre_ancien(&ancien, &base);
            repris = true;
        }
    }
    if repris {
        sauvegardes::elaguer_anciennes(&base);
    }
    Ok(base)
}

#[tauri::command]
fn sauvegarde_ecrire(app: tauri::AppHandle, nom: String, cle: String, horodatage: String, texte: String) -> Result<String, String> {
    let base = dossier_sauvegardes(&app)?;
    sauvegardes::ecrire(&base, &nom, &cle, &horodatage, &texte)
        .map(|p| p.to_string_lossy().into_owned())
        .map_err(|e| e.to_string())
}

/// Efface les sauvegardes d'un dossier qui vient d'être enregistré.
#[tauri::command]
fn sauvegarde_effacer(app: tauri::AppHandle, cles: Vec<String>) -> Result<usize, String> {
    let base = dossier_sauvegardes(&app)?;
    Ok(cles.iter().map(|c| sauvegardes::effacer(&base, c)).sum())
}

#[tauri::command]
fn sauvegarde_lister(app: tauri::AppHandle) -> Result<Vec<sauvegardes::Sauvegarde>, String> {
    Ok(sauvegardes::lister(&dossier_sauvegardes(&app)?))
}

#[tauri::command]
fn sauvegarde_lire(app: tauri::AppHandle, fichier: String) -> Result<String, String> {
    sauvegardes::lire(&dossier_sauvegardes(&app)?, &fichier).map_err(|e| e.to_string())
}

/// Ouvre le dossier des sauvegardes dans le gestionnaire de fichiers (Explorateur sous Windows,
/// xdg-open sous Linux, open sous Mac) et donne son chemin.
#[tauri::command]
fn sauvegarde_ouvrir_dossier(app: tauri::AppHandle) -> Result<String, String> {
    let base = dossier_sauvegardes(&app)?;
    std::fs::create_dir_all(&base).map_err(|e| e.to_string())?;
    #[cfg(windows)]
    std::process::Command::new("explorer").arg(&base).spawn().map_err(|e| e.to_string())?;
    #[cfg(target_os = "linux")]
    std::process::Command::new("xdg-open").arg(&base).spawn().map_err(|e| e.to_string())?;
    #[cfg(target_os = "macos")]
    std::process::Command::new("open").arg(&base).spawn().map_err(|e| e.to_string())?;
    Ok(base.to_string_lossy().into_owned())
}

/// Bouton « Quitter » : ferme le programme (la question « non enregistré » est posée avant, dans la
/// page). Fermer la fenêtre depuis la page demandait un droit qu'elle n'avait pas : le bouton
/// ne faisait rien (signalé par l'utilisateur le 30/10/2026) ; marche aussi sur Android.
#[tauri::command]
fn quitter(app: tauri::AppHandle) {
    app.exit(0);
}

/// Fichiers envoyés au programme par une autre appli (Android : « Ouvrir avec », « Partager » ;
/// Mac : glisser sur l'icône). Gardés ici jusqu'à ce que la page les demande : au démarrage, ils
/// arrivent parfois avant que la page soit prête (demande du 13/11/2026).
#[derive(Default)]
struct FichiersOuverts(std::sync::Mutex<Vec<String>>);

/// Adresses des fichiers envoyés depuis la dernière demande (la liste est vidée).
#[tauri::command]
fn fichiers_ouverts(etat: tauri::State<'_, FichiersOuverts>) -> Vec<String> {
    etat.0.lock().map(|mut l| std::mem::take(&mut *l)).unwrap_or_default()
}

/// Sur Android, pas de mise à jour par le programme lui-même (voir src/config/mises-a-jour.ts).
#[cfg(mobile)]
#[tauri::command]
fn mise_a_jour_chercher() -> Option<()> {
    None
}

#[cfg(mobile)]
#[tauri::command]
fn mise_a_jour_installer() -> Result<(), String> {
    Err("pas sur Android".into())
}

/// Android n'ouvre le programme qu'une fois.
#[cfg(mobile)]
#[tauri::command]
fn fenetre_seule() -> bool {
    true
}

/// Sur Android, seulement le petit modèle de l'IA du RGIE.
#[cfg(mobile)]
#[tauri::command]
fn ia_grande_etat() -> &'static str {
    "absente"
}

#[cfg(mobile)]
#[tauri::command]
fn ia_grande_lire() -> Result<(), String> {
    Err("pas sur Android".into())
}

#[cfg(mobile)]
#[tauri::command]
fn ia_grande_effacer() {}

/// Pas proposé sur Android.
#[cfg(mobile)]
#[tauri::command]
fn ia_grande_suivi() -> Option<()> {
    None
}

#[cfg(mobile)]
#[tauri::command]
fn ia_grande_telecharger() {}

#[cfg(mobile)]
#[tauri::command]
fn ia_grande_arreter() {}

#[cfg(desktop)]
use fenetres::fenetre_seule;
#[cfg(desktop)]
use ia_grande::{ia_grande_arreter, ia_grande_effacer, ia_grande_etat, ia_grande_lire, ia_grande_suivi, ia_grande_telecharger};
#[cfg(desktop)]
use mises_a_jour::{mise_a_jour_chercher, mise_a_jour_installer};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let constructeur = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_opener::init());
    #[cfg(desktop)]
    let constructeur = constructeur
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(mises_a_jour::Prete::default())
        .manage(fenetres::Ouvert::default())
        .setup(|app| {
            // Prend tout de suite son verrou « programme ouvert ».
            fenetres::seul(app.handle());
            Ok(())
        });
    constructeur
        .manage(FichiersOuverts::default())
        .invoke_handler(tauri::generate_handler![
            a_l_essai::a_l_essai,
            mise_a_jour_chercher,
            mise_a_jour_installer,
            fichier_demarrage,
            fichiers_ouverts,
            fichier_ecrire,
            fenetre_seule,
            chemin_avec_extension,
            sauvegarde_ecrire,
            sauvegarde_effacer,
            sauvegarde_lister,
            sauvegarde_lire,
            sauvegarde_ouvrir_dossier,
            ia_grande_etat,
            ia_grande_lire,
            ia_grande_effacer,
            ia_grande_suivi,
            ia_grande_telecharger,
            ia_grande_arreter,
            videos::videos_ouvrir,
            quitter
        ])
        // Android : le programme passe en arrière-plan (autre appli, écran éteint). La page n'en
        // est pas prévenue (elle reste « visible ») alors qu'Android peut ensuite l'arrêter sans
        // prévenir : on le lui dit, pour qu'elle sauvegarde tout de suite (essai sur la tablette
        // du 13/11/2026, le travail fait depuis la dernière sauvegarde était perdu).
        .on_window_event(|window, event| {
            #[cfg(mobile)]
            if let tauri::WindowEvent::Suspended = event {
                if let Some(vue) = window.app_handle().get_webview_window(window.label()) {
                    let _ = vue.eval("window.dispatchEvent(new Event('unipos-arriere-plan'))");
                }
            }
            #[cfg(not(mobile))]
            let _ = (window, event);
        })
        .build(tauri::generate_context!())
        .expect("erreur au démarrage de l'application")
        .run(|app, event| {
            // Fermeture du programme : la nouvelle version prête s'installe.
            #[cfg(desktop)]
            match &event {
                tauri::RunEvent::ExitRequested { .. } => mises_a_jour::sortie_demandee(),
                tauri::RunEvent::Exit => mises_a_jour::a_la_sortie(app),
                _ => {}
            }
            // Fichier envoyé par une autre appli : gardé, et la page est prévenue.
            #[cfg(any(target_os = "android", target_os = "ios", target_os = "macos"))]
            if let tauri::RunEvent::Opened { urls } = &event {
                if let Ok(mut liste) = app.state::<FichiersOuverts>().0.lock() {
                    liste.extend(urls.iter().map(|u| u.to_string()));
                }
                for vue in app.webview_windows().values() {
                    let _ = vue.eval("window.dispatchEvent(new Event('unipos-ouvrir-avec'))");
                }
            }
            #[cfg(not(any(target_os = "android", target_os = "ios", target_os = "macos")))]
            let _ = (app, event);
        });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn texte_utf8_windows_1252_et_marque_bom() {
        assert_eq!(decoder_texte("Été €".as_bytes().to_vec()), "Été €");
        // Marque BOM du Bloc-notes retirée.
        assert_eq!(decoder_texte(b"\xEF\xBB\xBF{\"a\":1}".to_vec()), "{\"a\":1}");
        // Ancien fichier Trikker en Windows-1252 : « é », « € », « ’ ».
        assert_eq!(decoder_texte(vec![b'C', 0xE9, b' ', 0x80, b' ', 0x92]), "Cé € ’");
        // Octets sans aucun sens : un texte quand même, jamais un plantage.
        assert_eq!(decoder_texte(vec![0xFF, 0xFE, 0x00, 0x81]).chars().count(), 4);
        assert_eq!(decoder_texte(vec![]), "");
    }

    #[test]
    fn extension_seulement_des_lettres_et_des_chiffres() {
        assert!(extension_valide("unipos"));
        assert!(extension_valide("pdf"));
        for e in ["", "../x", "unipos/..", "a b", "x.y", "trèslongueextension", "unipos\\x"] {
            assert!(!extension_valide(e), "{e}");
        }
    }
}
