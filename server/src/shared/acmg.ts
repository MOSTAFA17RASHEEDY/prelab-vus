// ACMG/AMP points-based Bayesian framework (PLAN.md Phase 5).
//
// Source: Tavtigian SV, et al. Hum Mutat 41(10):1734-1737 (2020),
// doi:10.1002/humu.24088, PMC8011844 (docs/SOURCES.md §1, VERIFIED).
//   Points: Supporting 1, Moderate 2, Strong 4, Very Strong 8
//           (pathogenic positive, benign negative).
//   Tiers:  P >= 10, LP 6..9, VUS 0..5, LB -1..-6, B <= -7.
//
// SHARED FILE: source of truth is server/src/shared/; web/src/shared/ is a copy.

export type Strength = "supporting" | "moderate" | "strong" | "very_strong";

/** Tavtigian 2020, Eq. 2. */
export const STRENGTH_POINTS: Record<Strength, number> = {
  supporting: 1,
  moderate: 2,
  strong: 4,
  very_strong: 8,
};

export type Tier = "Pathogenic" | "Likely pathogenic" | "Uncertain significance" | "Likely benign" | "Benign";

/** Tavtigian 2020, Table 3. Points are whole numbers. */
export function tierFromPoints(points: number): Tier {
  if (!Number.isInteger(points)) throw new Error("ACMG points must be whole numbers");
  if (points >= 10) return "Pathogenic";
  if (points >= 6) return "Likely pathogenic";
  if (points >= 0) return "Uncertain significance";
  if (points >= -6) return "Likely benign";
  return "Benign";
}

export function signedPoints(direction: "pathogenic" | "benign", strength: Strength): number {
  const p = STRENGTH_POINTS[strength];
  return direction === "pathogenic" ? p : -p;
}
