// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa

/** Mémoire de l'ordinateur en Go, arrondie et plafonnée à 8 par le navigateur : en dessous, le petit modèle. */
export const assezDeMemoire = (): boolean => ((navigator as { deviceMemory?: number }).deviceMemory ?? 8) >= 8;
