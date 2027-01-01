// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Mises à jour automatiques sur l'ordinateur (décision du 20/11/2026, mises en place le 24/11/2026).
// Une nouvelle version part seulement quand l'auteur la sort (outils/mise-a-jour.mjs), puis arrive
// seule sur chaque ordinateur qui a le programme :
// - par le dossier OneDrive de l'auteur (« UniPos Plan\Installation\Mises à jour »), synchronisé sur
//   tous ses ordinateurs, en attendant la publication ;
// - par GitHub une fois le programme publié (extension officielle de Tauri).
// Chaque installateur est signé par la clé de l'auteur (cles-signature, jamais publiée) : un fichier
// abîmé, à moitié synchronisé ou changé par quelqu'un d'autre est refusé sans rien dire, et la
// recherche recommence la fois suivante. La version trouvée est préparée tout de suite, puis
// installée sans question à la fermeture du programme (ou tout de suite si on le demande).

use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use tauri::Manager;

/// Clé publique des mises à jour (fichier cles-signature\mise-a-jour.key.pub).
pub const CLE_PUBLIQUE: &str = "RWTAEsV3WyWM/Ln1JA3H23+vRJGbMGVT0uS8wXRm+a5SbDB3coj5brVC";
/// Seul le vrai programme se met à jour (pas « UniPos Plan ESSAI », ni une copie d'un contributeur).
const IDENTIFIANT: &str = "be.uniposplan.app";
const SOUS_DOSSIER: [&str; 3] = ["UniPos Plan", "Installation", "Mises à jour"];
const MANIFESTE: &str = "latest.json";
const PLATEFORME: &str = "windows-x86_64";

/// Installateur prêt (déjà vérifié, copié dans le dossier temporaire) et s'il faut relancer après.
#[derive(Default)]
pub struct Prete(Mutex<Option<(PathBuf, bool)>>);

#[derive(serde::Serialize, Clone, Debug, PartialEq)]
pub struct MiseAJour {
    pub version: String,
    pub notes: String,
    /// « onedrive » ou « github ».
    pub source: String,
}

#[derive(serde::Deserialize)]
struct Manifeste {
    version: String,
    #[serde(default)]
    notes: String,
    platforms: std::collections::HashMap<String, Plateforme>,
}

#[derive(serde::Deserialize)]
struct Plateforme {
    signature: String,
    url: String,
}

/// Dossiers OneDrive de cet ordinateur (variables posées par OneDrive, sinon l'emplacement habituel).
pub fn dossiers_onedrive() -> Vec<PathBuf> {
    let mut r: Vec<PathBuf> = Vec::new();
    let mut ajouter = |p: PathBuf| {
        if !p.as_os_str().is_empty() && !r.contains(&p) {
            r.push(p);
        }
    };
    for v in ["OneDrive", "OneDriveConsumer"] {
        if let Some(p) = std::env::var_os(v) {
            ajouter(PathBuf::from(p));
        }
    }
    if let Some(p) = std::env::var_os("USERPROFILE") {
        ajouter(PathBuf::from(p).join("OneDrive"));
    }
    r
}

/// Le fichier est-il bien celui signé par la clé de l'auteur ?
pub fn verifier(octets: &[u8], signature: &str, cle: &str) -> Result<(), String> {
    use base64::Engine;
    let cle = minisign_verify::PublicKey::from_base64(cle).map_err(|e| e.to_string())?;
    let texte = base64::engine::general_purpose::STANDARD
        .decode(signature.trim())
        .map_err(|e| e.to_string())
        .and_then(|o| String::from_utf8(o).map_err(|e| e.to_string()))?;
    let signature = minisign_verify::Signature::decode(&texte).map_err(|e| e.to_string())?;
    cle.verify(octets, &signature, false).map_err(|e| e.to_string())
}

fn plus_recente(version: &str, actuelle: &semver::Version) -> bool {
    semver::Version::parse(version.trim().trim_start_matches('v')).map(|v| v > *actuelle).unwrap_or(false)
}

/// Copie l'installateur vérifié dans le dossier temporaire : rien ne dépend plus de OneDrive ensuite.
fn preparer(octets: &[u8], version: &str) -> Result<PathBuf, String> {
    let dossier = std::env::temp_dir().join("UniPos Plan - mise a jour");
    std::fs::create_dir_all(&dossier).map_err(|e| e.to_string())?;
    let version: String = version.chars().filter(|c| c.is_ascii_alphanumeric() || *c == '.' || *c == '-').collect();
    let chemin = dossier.join(format!("UniPos Plan {version} setup.exe"));
    std::fs::write(&chemin, octets).map_err(|e| e.to_string())?;
    Ok(chemin)
}

/// Installateurs préparés avant celui-ci (plus de 100 Mo chacun) : plus utiles.
fn effacer_anciens(garde: &Path) {
    let Some(dossier) = garde.parent() else { return };
    for ancien in std::fs::read_dir(dossier).into_iter().flatten().flatten() {
        if ancien.path() != garde && ancien.file_name().to_string_lossy().ends_with(" setup.exe") {
            let _ = std::fs::remove_file(ancien.path());
        }
    }
}

/// Cherche une version plus récente dans un dossier (celui de OneDrive, ou un autre pour les essais).
pub fn chercher_dans(dossier: &Path, actuelle: &semver::Version, cle: &str) -> Result<Option<(MiseAJour, PathBuf)>, String> {
    let manifeste = dossier.join(MANIFESTE);
    if !manifeste.is_file() {
        return Ok(None);
    }
    let texte = std::fs::read_to_string(&manifeste).map_err(|e| e.to_string())?;
    let m: Manifeste = serde_json::from_str(texte.trim_start_matches('\u{feff}')).map_err(|e| e.to_string())?;
    if !plus_recente(&m.version, actuelle) {
        return Ok(None);
    }
    let Some(p) = m.platforms.get(PLATEFORME) else { return Ok(None) };
    // Seulement un nom de fichier de ce dossier, jamais un chemin ailleurs (« ..\… »).
    let Some(nom) = Path::new(&p.url).file_name() else { return Ok(None) };
    let octets = std::fs::read(dossier.join(nom)).map_err(|e| e.to_string())?;
    verifier(&octets, &p.signature, cle)?;
    let chemin = preparer(&octets, &m.version)?;
    Ok(Some((MiseAJour { version: m.version, notes: m.notes, source: "onedrive".into() }, chemin)))
}

fn chercher_onedrive(actuelle: &semver::Version) -> Option<(MiseAJour, PathBuf)> {
    dossiers_onedrive().into_iter().find_map(|d| {
        let dossier = SOUS_DOSSIER.iter().fold(d, |p, s| p.join(s));
        chercher_dans(&dossier, actuelle, CLE_PUBLIQUE).ok().flatten()
    })
}

async fn chercher_github(app: &tauri::AppHandle) -> Result<Option<(MiseAJour, PathBuf)>, String> {
    use tauri_plugin_updater::UpdaterExt;
    let verif = app
        .updater_builder()
        .timeout(std::time::Duration::from_secs(60))
        .build()
        .map_err(|e| e.to_string())?;
    let Some(mut u) = verif.check().await.map_err(|e| e.to_string())? else { return Ok(None) };
    // Les 60 s ci-dessus valent pour la question posée à GitHub ; l'installateur (plus de 100 Mo) peut prendre
    // longtemps sur une petite connexion : 60 s l'arrêtaient à chaque fois, sans rien dire (25/12/2026).
    u.timeout = Some(std::time::Duration::from_secs(90 * 60));
    // Signature vérifiée par l'extension avec la même clé (tauri.conf.json, plugins.updater.pubkey).
    let octets = u.download(|_, _| {}, || {}).await.map_err(|e| e.to_string())?;
    let chemin = preparer(&octets, &u.version)?;
    Ok(Some((MiseAJour { version: u.version.clone(), notes: u.body.clone().unwrap_or_default(), source: "github".into() }, chemin)))
}

/// Cherche une nouvelle version (OneDrive, puis GitHub) et la prépare. Rien trouvé, pas d'Internet,
/// fichier refusé : rien (on recommence plus tard).
#[tauri::command]
pub async fn mise_a_jour_chercher(app: tauri::AppHandle) -> Result<Option<MiseAJour>, String> {
    if app.config().identifier != IDENTIFIANT || !cfg!(windows) {
        return Ok(None);
    }
    let actuelle = app.package_info().version.clone();
    let deja = app.state::<Prete>().0.lock().map(|p| p.is_some()).unwrap_or(false);
    if deja {
        return Ok(None);
    }
    let local = tauri::async_runtime::spawn_blocking(move || chercher_onedrive(&actuelle)).await.map_err(|e| e.to_string())?;
    let trouve = match local {
        Some(x) => Some(x),
        None => chercher_github(&app).await.ok().flatten(),
    };
    Ok(trouve.map(|(info, chemin)| {
        // Une autre fenêtre ouverte a peut-être préparé le sien : on n'y touche pas.
        if crate::fenetres::seul(&app) {
            effacer_anciens(&chemin);
        }
        if let Ok(mut p) = app.state::<Prete>().0.lock() {
            *p = Some((chemin, false));
        }
        info
    }))
}

/// « Installer maintenant » : le programme se ferme, s'installe et se rouvre.
#[tauri::command]
pub fn mise_a_jour_installer(app: tauri::AppHandle) -> Result<(), String> {
    let etat = app.state::<Prete>();
    let pret = match etat.0.lock() {
        Ok(mut p) => match p.as_mut() {
            Some((chemin, relancer)) => {
                // Installateur disparu (dossier temporaire nettoyé) : ne pas fermer pour rien.
                if !chemin.is_file() {
                    *p = None;
                    return Err("installateur introuvable".into());
                }
                *relancer = true;
                true
            }
            None => false,
        },
        Err(_) => false,
    };
    if !pret {
        return Err("aucune mise à jour prête".into());
    }
    sortie_demandee();
    app.exit(0);
    Ok(())
}

/// Fermeture demandée par l'utilisateur. Quand Windows s'éteint, le programme s'arrête sans passer par là : un
/// installateur lancé à ce moment-là pourrait être coupé en route.
static DEMANDEE: AtomicBool = AtomicBool::new(false);

pub fn sortie_demandee() {
    DEMANDEE.store(true, Ordering::Relaxed);
}

/// À la fermeture du programme : installe la version prête, sans question (installateur « passif » :
/// une petite barre d'avancement, rien à cliquer). Un autre UniPos Plan encore ouvert : l'installateur le fermerait
/// de force ; la mise à jour se fera à la fermeture du dernier.
pub fn a_la_sortie(app: &tauri::AppHandle) {
    if !DEMANDEE.load(Ordering::Relaxed) || !crate::fenetres::seul(app) {
        return;
    }
    let Some((chemin, relancer)) = app.state::<Prete>().0.lock().ok().and_then(|mut p| p.take()) else { return };
    let mut cmd = std::process::Command::new(&chemin);
    cmd.args(["/P", "/UPDATE"]);
    if relancer {
        cmd.arg("/R");
    }
    let _ = cmd.spawn();
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn version_plus_recente() {
        let v = semver::Version::parse("1.0.1").unwrap();
        assert!(plus_recente("1.0.2", &v));
        assert!(plus_recente("v1.1.0", &v));
        assert!(!plus_recente("1.0.1", &v));
        assert!(!plus_recente("1.0.0", &v));
        assert!(!plus_recente("n'importe quoi", &v));
    }

    /// La clé écrite ici est bien celle de tauri.conf.json (GitHub) : une lettre fausse refusait
    /// toutes les mises à jour (essai réel du 24/11/2026).
    #[test]
    fn meme_cle_que_tauri_conf() {
        use base64::Engine;
        let conf: serde_json::Value = serde_json::from_str(include_str!("../tauri.conf.json")).unwrap();
        let cle = conf["plugins"]["updater"]["pubkey"].as_str().unwrap();
        let texte = String::from_utf8(base64::engine::general_purpose::STANDARD.decode(cle).unwrap()).unwrap();
        assert_eq!(texte.lines().nth(1).unwrap().trim(), CLE_PUBLIQUE);
    }

    #[test]
    fn signature_refusee_si_fausse() {
        // Fichier signé par la clé de l'auteur : accepté tel quel, refusé s'il change d'un octet.
        let octets = include_bytes!("../tests-donnees/signe.txt");
        let signature = include_str!("../tests-donnees/signe.txt.sig");
        assert_eq!(verifier(octets, signature, CLE_PUBLIQUE), Ok(()));
        let mut change = octets.to_vec();
        change[0] ^= 1;
        assert!(verifier(&change, signature, CLE_PUBLIQUE).is_err());
        assert!(verifier(b"abc", "pas une signature", CLE_PUBLIQUE).is_err());
        assert!(verifier(b"abc", "", CLE_PUBLIQUE).is_err());
    }
}

