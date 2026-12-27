// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Grand modèle de « Poser une question au RGIE » (bge-m3, 569 Mo, 22/12/2026). Il est rangé à part du
// programme, sinon chaque mise à jour le renverrait en entier. À la première question, le programme le copie
// du dossier OneDrive de l'auteur (« UniPos Plan\Installation\IA ») vers ses propres données, une fois pour
// toutes ; en attendant, ou s'il n'est nulle part, le petit modèle du programme répond.
// Chez les autres (sans ce dossier OneDrive), l'onglet RGIE propose de le télécharger de GitHub, seulement sur un
// clic : un morceau après l'autre, gardés si on arrête, chacun contrôlé par son empreinte avant d'être pris.
// À part ça, on ne fait que lire et copier ; la page vérifie l'empreinte de chaque morceau avant de s'en servir
// (src/rgie/modele-grand.json) et demande d'effacer la copie si un morceau est abîmé.

use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::Mutex;
use tauri::Manager;

const DOSSIER: &str = "ia-grand";
const LISTE: &str = "modele.json";
static COPIE_EN_COURS: AtomicBool = AtomicBool::new(false);

/// Liste des morceaux attendus (taille et empreinte), la même que celle de la page.
const ATTENDUS: &str = include_str!("../../src/rgie/modele-grand.json");
/// Publication à part, d'étiquette fixe : jamais « la dernière version ». Autre modèle = autre étiquette
/// (un essai plus bas le vérifie).
const ADRESSE: &str = "https://github.com/uniposplan-eng/unipos-plan/releases/download/ia-rgie-1";

/// Téléchargement en cours, demandé d'arrêter, octets reçus, dernière erreur.
static TELECHARGE: AtomicBool = AtomicBool::new(false);
static ARRETER: AtomicBool = AtomicBool::new(false);
static RECUS: AtomicU64 = AtomicU64::new(0);
static ERREUR: Mutex<Option<&'static str>> = Mutex::new(None);

#[derive(serde::Deserialize)]
struct Fichier {
    nom: String,
    taille: u64,
}
#[derive(serde::Deserialize)]
struct Liste {
    fichiers: Vec<Fichier>,
}
#[derive(serde::Deserialize)]
struct Attendu {
    nom: String,
    taille: u64,
    sha256: String,
}
#[derive(serde::Deserialize)]
struct Attendus {
    fichiers: Vec<Attendu>,
}

fn attendus() -> Vec<Attendu> {
    serde_json::from_str::<Attendus>(ATTENDUS).map(|a| a.fichiers).unwrap_or_default()
}

/// Seulement un nom simple de ce dossier, jamais un chemin ailleurs (« ..\… »).
fn nom_simple(nom: &str) -> bool {
    !nom.is_empty() && !nom.contains("..") && nom.chars().all(|c| c.is_ascii_alphanumeric() || "-_.".contains(c))
}

/// Fichiers du modèle d'un dossier, s'ils sont tous là avec leur taille.
fn complet(dossier: &Path) -> Option<Vec<Fichier>> {
    let texte = std::fs::read_to_string(dossier.join(LISTE)).ok()?;
    let liste: Liste = serde_json::from_str(&texte).ok()?;
    let ok = !liste.fichiers.is_empty()
        && liste
            .fichiers
            .iter()
            .all(|f| nom_simple(&f.nom) && std::fs::metadata(dossier.join(&f.nom)).map(|m| m.len() == f.taille).unwrap_or(false));
    ok.then_some(liste.fichiers)
}

/// Copie le modèle ; la liste est écrite en dernier : une copie coupée n'est jamais prise pour complète.
fn copier(source: &Path, cible: &Path) -> Result<(), String> {
    let fichiers = complet(source).ok_or("modèle incomplet à la source")?;
    std::fs::create_dir_all(cible).map_err(|e| e.to_string())?;
    let _ = std::fs::remove_file(cible.join(LISTE));
    for f in &fichiers {
        let c = cible.join(&f.nom);
        if std::fs::metadata(&c).map(|m| m.len() == f.taille).unwrap_or(false) {
            continue;
        }
        let provisoire = cible.join(format!("{}.tmp", f.nom));
        std::fs::copy(source.join(&f.nom), &provisoire).map_err(|e| e.to_string())?;
        std::fs::rename(&provisoire, &c).map_err(|e| e.to_string())?;
    }
    std::fs::copy(source.join(LISTE), cible.join(LISTE)).map_err(|e| e.to_string())?;
    complet(cible).map(|_| ()).ok_or_else(|| "copie incomplète".into())
}

fn dossier_local(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    app.path().app_local_data_dir().map(|d| d.join(DOSSIER)).map_err(|e| e.to_string())
}

/// « prete » : utilisable ; « copie » : trouvée, en train d'être copiée ; « absente ».
#[tauri::command]
pub fn ia_grande_etat(app: tauri::AppHandle) -> Result<&'static str, String> {
    let local = dossier_local(&app)?;
    if COPIE_EN_COURS.load(Ordering::SeqCst) {
        return Ok("copie");
    }
    if complet(&local).is_some() {
        return Ok("prete");
    }
    let Some(source) = source_onedrive() else { return Ok("absente") };
    if COPIE_EN_COURS.swap(true, Ordering::SeqCst) {
        return Ok("copie");
    }
    std::thread::spawn(move || {
        if let Err(e) = copier(&source, &local) {
            eprintln!("grand modèle de l'IA : {e}");
        }
        COPIE_EN_COURS.store(false, Ordering::SeqCst);
    });
    Ok("copie")
}

/// Modèle complet dans le dossier OneDrive de l'auteur, s'il y est.
fn source_onedrive() -> Option<PathBuf> {
    crate::mises_a_jour::dossiers_onedrive()
        .into_iter()
        .map(|d| d.join("UniPos Plan").join("Installation").join("IA"))
        .find(|d| complet(d).is_some())
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Suivi {
    /// « prete », « copie » (vient de OneDrive), « telechargement », « absente » ou « non » (pas proposé ici).
    etat: &'static str,
    recus: u64,
    total: u64,
    /// « internet », « indisponible », « disque » ou « abime ».
    erreur: Option<&'static str>,
    /// Téléchargé par l'utilisateur : il peut l'effacer (pas de copie OneDrive qui le remettrait).
    effacable: bool,
}

fn deja_recus(local: &Path, attendus: &[Attendu]) -> u64 {
    attendus.iter().filter(|a| std::fs::metadata(local.join(&a.nom)).map(|m| m.len() == a.taille).unwrap_or(false)).map(|a| a.taille).sum()
}

/// Où en est le grand modèle, sans rien commencer. Sous Linux, pas encore essayé : pas proposé.
#[tauri::command]
pub fn ia_grande_suivi(app: tauri::AppHandle) -> Result<Suivi, String> {
    let attendus = attendus();
    let total = attendus.iter().map(|a| a.taille).sum();
    let local = dossier_local(&app)?;
    let erreur = ERREUR.lock().ok().and_then(|e| *e);
    let suivi = |etat, recus, effacable| Suivi { etat, recus, total, erreur, effacable };
    if !cfg!(windows) {
        return Ok(suivi("non", 0, false));
    }
    if TELECHARGE.load(Ordering::SeqCst) {
        return Ok(suivi("telechargement", RECUS.load(Ordering::SeqCst), false));
    }
    if complet(&local).is_some() {
        return Ok(suivi("prete", total, source_onedrive().is_none()));
    }
    if COPIE_EN_COURS.load(Ordering::SeqCst) || source_onedrive().is_some() {
        return Ok(suivi("copie", 0, false));
    }
    let recus = deja_recus(&local, &attendus);
    Ok(suivi("absente", recus, recus > 0))
}

/// Un morceau : écrit à part, contrôlé, puis seulement mis à sa place.
async fn morceau(client: &reqwest::Client, adresse: &str, a: &Attendu, cible: &Path) -> Result<(), &'static str> {
    use sha2::Digest;
    use std::io::Write;
    let mut reponse = client.get(format!("{adresse}/{}", a.nom)).send().await.map_err(|_| "internet")?;
    if reponse.status().is_client_error() {
        return Err("indisponible");
    }
    if !reponse.status().is_success() {
        return Err("internet");
    }
    let mut fichier = std::fs::File::create(cible).map_err(|_| "disque")?;
    let mut empreinte = sha2::Sha256::new();
    let mut taille = 0u64;
    while let Some(octets) = reponse.chunk().await.map_err(|_| "internet")? {
        if ARRETER.load(Ordering::SeqCst) {
            return Err("arrete");
        }
        taille += octets.len() as u64;
        if taille > a.taille {
            return Err("abime");
        }
        fichier.write_all(&octets).map_err(|_| "disque")?;
        empreinte.update(&octets);
        RECUS.fetch_add(octets.len() as u64, Ordering::SeqCst);
    }
    fichier.sync_all().map_err(|_| "disque")?;
    let lue: String = empreinte.finalize().iter().map(|o| format!("{o:02x}")).collect();
    if taille != a.taille || lue != a.sha256 {
        return Err("abime");
    }
    Ok(())
}

/// Tous les morceaux qui manquent ; la liste est écrite en dernier, comme pour la copie.
async fn telecharger(adresse: &str, attendus: &[Attendu], liste: &str, local: &Path) -> Result<(), &'static str> {
    std::fs::create_dir_all(local).map_err(|_| "disque")?;
    RECUS.store(deja_recus(local, attendus), Ordering::SeqCst);
    // Même chiffrement que les mises à jour (elles le mettent en place aussi, la première des deux gagne).
    if rustls::crypto::CryptoProvider::get_default().is_none() {
        let _ = rustls::crypto::ring::default_provider().install_default();
    }
    let attente = std::time::Duration::from_secs(30);
    let client = reqwest::Client::builder()
        .user_agent("UniPos-Plan")
        .connect_timeout(attente)
        .read_timeout(attente)
        .build()
        .map_err(|_| "internet")?;
    for a in attendus {
        if ARRETER.load(Ordering::SeqCst) {
            return Err("arrete");
        }
        if !nom_simple(&a.nom) {
            return Err("abime");
        }
        let place = local.join(&a.nom);
        if std::fs::metadata(&place).map(|m| m.len() == a.taille).unwrap_or(false) {
            continue;
        }
        let provisoire = local.join(format!("{}.tmp", a.nom));
        if let Err(e) = morceau(&client, adresse, a, &provisoire).await {
            let _ = std::fs::remove_file(&provisoire);
            return Err(e);
        }
        std::fs::rename(&provisoire, &place).map_err(|_| "disque")?;
    }
    std::fs::write(local.join(LISTE), liste).map_err(|_| "disque")?;
    complet(local).map(|_| ()).ok_or("abime")
}

/// Sur un clic seulement : télécharge ce qui manque.
#[tauri::command]
pub fn ia_grande_telecharger(app: tauri::AppHandle) -> Result<(), String> {
    let local = dossier_local(&app)?;
    if !cfg!(windows) || complet(&local).is_some() || COPIE_EN_COURS.swap(true, Ordering::SeqCst) {
        return Ok(());
    }
    ARRETER.store(false, Ordering::SeqCst);
    let attendus = attendus();
    RECUS.store(deja_recus(&local, &attendus), Ordering::SeqCst);
    if let Ok(mut e) = ERREUR.lock() {
        *e = None;
    }
    TELECHARGE.store(true, Ordering::SeqCst);
    tauri::async_runtime::spawn(async move {
        let fin = telecharger(ADRESSE, &attendus, ATTENDUS, &local).await;
        if let Ok(mut e) = ERREUR.lock() {
            *e = fin.err().filter(|x| *x != "arrete");
        }
        COPIE_EN_COURS.store(false, Ordering::SeqCst);
        TELECHARGE.store(false, Ordering::SeqCst);
    });
    Ok(())
}

/// Arrête ; les morceaux déjà reçus restent, pour reprendre plus tard.
#[tauri::command]
pub fn ia_grande_arreter() {
    ARRETER.store(true, Ordering::SeqCst);
}

/// Un fichier du modèle, en octets.
#[tauri::command]
pub async fn ia_grande_lire(app: tauri::AppHandle, nom: String) -> Result<tauri::ipc::Response, String> {
    if !nom_simple(&nom) {
        return Err("nom refusé".into());
    }
    let chemin = dossier_local(&app)?.join(nom);
    let octets = tauri::async_runtime::spawn_blocking(move || std::fs::read(chemin)).await.map_err(|e| e.to_string())?;
    octets.map(tauri::ipc::Response::new).map_err(|e| e.to_string())
}

/// Copie abîmée : effacée, elle sera refaite à la question suivante.
#[tauri::command]
pub fn ia_grande_effacer(app: tauri::AppHandle) -> Result<(), String> {
    let local = dossier_local(&app)?;
    if COPIE_EN_COURS.load(Ordering::SeqCst) || !local.exists() {
        return Ok(());
    }
    if let Ok(mut e) = ERREUR.lock() {
        *e = None;
    }
    std::fs::remove_dir_all(local).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn dossier(nom: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("unipos-ia-{}-{nom}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        std::fs::create_dir_all(&d).unwrap();
        d
    }

    #[test]
    fn copie_complete_seulement() {
        let (a, b) = (dossier("source"), dossier("cible"));
        assert!(copier(&a, &b).is_err(), "rien à copier");
        std::fs::write(a.join("modele-1.bin"), b"12345").unwrap();
        std::fs::write(a.join(LISTE), r#"{"fichiers":[{"nom":"modele-1.bin","taille":5}]}"#).unwrap();
        // Copie coupée d'une fois précédente : refaite.
        std::fs::write(b.join("modele-1.bin"), b"12").unwrap();
        copier(&a, &b).unwrap();
        assert_eq!(std::fs::read(b.join("modele-1.bin")).unwrap(), b"12345");
        assert!(complet(&b).is_some());
        // Fichier pas encore arrivé de OneDrive (taille différente) : pas complet.
        std::fs::write(a.join("modele-1.bin"), b"1").unwrap();
        assert!(complet(&a).is_none());
        for d in [a, b] {
            let _ = std::fs::remove_dir_all(d);
        }
    }

    /// Petit serveur local : chaque adresse finit par le nom d'un fichier.
    fn serveur(fichiers: Vec<(&'static str, Vec<u8>)>) -> String {
        use std::io::{Read, Write};
        let ecoute = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let adresse = format!("http://{}", ecoute.local_addr().unwrap());
        std::thread::spawn(move || {
            for flux in ecoute.incoming() {
                let mut flux = flux.unwrap();
                let mut lu = [0u8; 2048];
                let n = flux.read(&mut lu).unwrap_or(0);
                let demande = String::from_utf8_lossy(&lu[..n]).to_string();
                let nom = demande.split_whitespace().nth(1).unwrap_or("/").trim_start_matches('/').to_string();
                let corps = fichiers.iter().find(|(f, _)| *f == nom).map(|(_, c)| c.clone());
                let entete = |code: &str, l: usize| format!("HTTP/1.1 {code}\r\nContent-Length: {l}\r\nConnection: close\r\n\r\n");
                let _ = match corps {
                    Some(c) => flux.write_all(entete("200 OK", c.len()).as_bytes()).and_then(|_| flux.write_all(&c)),
                    None => flux.write_all(entete("404 Not Found", 0).as_bytes()),
                };
            }
        });
        adresse
    }

    fn attendu(nom: &str, contenu: &[u8]) -> Attendu {
        use sha2::Digest;
        let sha256 = sha2::Sha256::digest(contenu).iter().map(|o| format!("{o:02x}")).collect();
        Attendu { nom: nom.into(), taille: contenu.len() as u64, sha256 }
    }

    #[test]
    fn telechargement_controle_repris_et_refuse() {
        let liste = r#"{"fichiers":[{"nom":"a.bin","taille":5},{"nom":"b.bin","taille":3}]}"#;
        let attendus = [attendu("a.bin", b"12345"), attendu("b.bin", b"abc")];
        let faire = |adresse: &str, d: &Path| tauri::async_runtime::block_on(telecharger(adresse, &attendus, liste, d));
        let d = dossier("telecharge");
        // Pas encore publié, puis un morceau abîmé : rien n'est pris, le bon morceau est gardé.
        assert_eq!(faire(&serveur(vec![]), &d), Err("indisponible"));
        assert_eq!(faire(&serveur(vec![("a.bin", b"12345".to_vec()), ("b.bin", b"abX".to_vec())]), &d), Err("abime"));
        assert!(complet(&d).is_none());
        assert_eq!(deja_recus(&d, &attendus), 5);
        assert_eq!(std::fs::read_dir(&d).unwrap().count(), 1, "pas de morceau à moitié");
        // Pas d'Internet.
        assert_eq!(faire("http://127.0.0.1:1", &d), Err("internet"));
        // Reprise : seul le morceau qui manque est demandé.
        assert_eq!(faire(&serveur(vec![("b.bin", b"abc".to_vec())]), &d), Ok(()));
        assert!(complet(&d).is_some());
        assert_eq!(RECUS.load(Ordering::SeqCst), 8);
        // Arrêt demandé.
        let e = dossier("arrete");
        ARRETER.store(true, Ordering::SeqCst);
        assert_eq!(faire(&serveur(vec![("a.bin", b"12345".to_vec())]), &e), Err("arrete"));
        ARRETER.store(false, Ordering::SeqCst);
        assert!(complet(&e).is_none());
        for x in [d, e] {
            let _ = std::fs::remove_dir_all(x);
        }
    }

    /// Le modèle change : nouvelle étiquette de publication, sinon les anciens programmes prendraient le mauvais.
    #[test]
    fn etiquette_du_modele() {
        assert!(ADRESSE.ends_with("/ia-rgie-1"));
        assert!(ATTENDUS.contains("e5b42096865cef734247dd8c7a44e35d305b70ba0c3736758065e1cad50f6453"));
        assert!(attendus().len() > 10 && attendus().iter().all(|a| nom_simple(&a.nom) && a.sha256.len() == 64));
    }

    /// Le vrai modèle, servi par cet ordinateur : IA_ADRESSE=http://127.0.0.1:port cargo test vrai_modele -- --ignored
    #[test]
    #[ignore]
    fn vrai_modele() {
        let adresse = std::env::var("IA_ADRESSE").expect("IA_ADRESSE");
        let d = dossier("vrai");
        assert_eq!(tauri::async_runtime::block_on(telecharger(&adresse, &attendus(), ATTENDUS, &d)), Ok(()));
        assert!(complet(&d).is_some());
        let _ = std::fs::remove_dir_all(d);
    }

    /// La vraie adresse, avec Internet : « indisponible » tant que rien n'est publié, un morceau reçu ensuite.
    #[test]
    #[ignore]
    fn vraie_adresse() {
        let d = dossier("adresse");
        let petit: Vec<Attendu> = attendus().into_iter().filter(|a| a.nom == "tokenizer_config.json").collect();
        let fin = tauri::async_runtime::block_on(telecharger(ADRESSE, &petit, ATTENDUS, &d));
        println!("vraie adresse : {fin:?}, reçu {}", deja_recus(&d, &petit));
        assert!(fin == Err("indisponible") || deja_recus(&d, &petit) > 0);
        let _ = std::fs::remove_dir_all(d);
    }

    #[test]
    fn jamais_un_chemin_ailleurs() {
        assert!(nom_simple("modele-10.bin"));
        for n in ["", "..", "../x", "a/b", "a\\b", "C:x"] {
            assert!(!nom_simple(n), "{n}");
        }
        let d = dossier("ailleurs");
        std::fs::write(d.join(LISTE), r#"{"fichiers":[{"nom":"../x","taille":0}]}"#).unwrap();
        assert!(complet(&d).is_none());
        let _ = std::fs::remove_dir_all(d);
    }
}
