// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Le programme peut être ouvert plusieurs fois (un double-clic par dossier). Chaque programme ouvert tient un
// verrou partagé sur un petit fichier : seul celui qui peut le prendre en entier est le dernier (25/12/2026).
// Sert à ne pas installer une mise à jour tant qu'un autre est ouvert (l'installateur le fermerait de force),
// et à ne pas proposer de reprendre un travail encore ouvert à côté.

use std::fs::{File, TryLockError};
use std::path::Path;
use std::sync::Mutex;
use tauri::Manager;

#[derive(Default)]
pub struct Ouvert(Mutex<Option<File>>);

fn ouvrir(verrou: &Path) -> Option<File> {
    if let Some(d) = verrou.parent() {
        let _ = std::fs::create_dir_all(d);
    }
    File::options().read(true).write(true).create(true).truncate(false).open(verrou).ok()
}

/// Lâche son propre verrou, regarde si un autre programme en tient un, puis reprend le sien.
fn seul_sur(verrou: &Path, tenu: &mut Option<File>) -> bool {
    drop(tenu.take());
    let Some(f) = ouvrir(verrou) else { return true };
    let seul = !matches!(f.try_lock(), Err(TryLockError::WouldBlock));
    let _ = f.unlock();
    let _ = f.lock_shared();
    *tenu = Some(f);
    seul
}

/// Ce programme est-il le seul ouvert ? (Verrou impossible : oui, comme avant.)
pub fn seul(app: &tauri::AppHandle) -> bool {
    let Ok(dossier) = app.path().app_local_data_dir() else { return true };
    let etat = app.state::<Ouvert>();
    let Ok(mut tenu) = etat.0.lock() else { return true };
    seul_sur(&dossier.join("ouvert.verrou"), &mut tenu)
}

#[tauri::command]
pub fn fenetre_seule(app: tauri::AppHandle) -> bool {
    seul(&app)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn seul_puis_deux_puis_seul() {
        let d = std::env::temp_dir().join(format!("unipos-essai-verrou-{}", std::process::id()));
        let v = d.join("ouvert.verrou");
        let (mut a, mut b) = (None, None);
        assert!(seul_sur(&v, &mut a));
        assert!(!seul_sur(&v, &mut b));
        assert!(!seul_sur(&v, &mut a));
        drop(b.take());
        assert!(seul_sur(&v, &mut a));
        drop(a);
        std::fs::remove_dir_all(&d).unwrap();
    }
}
