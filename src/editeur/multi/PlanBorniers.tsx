// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Randy Billa
//
// Le plan de raccordement des borniers d'un multifilaire dessiné à la main : les mêmes feuilles qu'à l'impression.

import { useMemo } from 'react';
import { planDesBorniers, TAILLE_PLAN } from '../../multi/borniers';
import type { MultiLibre } from '../../modele/types';

export function PlanBorniers({ m }: { m: MultiLibre }) {
  const pages = useMemo(() => planDesBorniers(m), [m]);
  return (
    <div className="multi-plan-bornes">
      {pages.map((svg, i) => (
        <svg
          key={i}
          viewBox={`-6 -6 ${TAILLE_PLAN.l + 12} ${TAILLE_PLAN.h + 12}`}
          fontFamily="Arial, Helvetica, sans-serif"
          dangerouslySetInnerHTML={{ __html: svg }}
        />
      ))}
    </div>
  );
}
