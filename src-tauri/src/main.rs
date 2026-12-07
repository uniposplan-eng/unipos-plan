// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa

// Sous Windows, n'ouvre pas de fenêtre de console noire dans la version distribuée.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    unipos_plan_lib::run()
}
