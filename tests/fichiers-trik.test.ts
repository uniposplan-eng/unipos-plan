// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa

import { describe, expect, it } from 'vitest';
import { estTrik } from '../src/editeur/fichiers';

describe('fichier Trikker reconnu', () => {
  it('par son nom, ou par son contenu XML quand Android ne donne pas le nom', () => {
    expect(estTrik('Maison.trik')).toBe(true);
    expect(estTrik('msf:1000012', '﻿<?xml version="1.0"?>\r\n<Document>')).toBe(true);
    expect(estTrik('msf:1000012', '<Document Datum="2025">')).toBe(true);
    expect(estTrik('msf:1000012', '{"format":"unipos-plan"}')).toBe(false);
    expect(estTrik('Maison.unipos', '{"format":"unipos-plan"}')).toBe(false);
  });
});
