import type { Doc, Id } from "../_generated/dataModel";

type MatchResultForAverage = Pick<
  Doc<"matchResults">,
  "dnf" | "missed" | "timeMs"
> & {
  matchId?: Id<"matches">;
};

/**
 * Computes a registration's average over its imported match outcomes.
 * Misses, DNFs, and legacy results without a time count at that match's
 * effective time limit, falling back to the competition's max time limit.
 * A player with only missed outcomes remains unranked.
 */
export function calculateRegistrationAverageTimeMs(
  results: MatchResultForAverage[],
  maxTimeLimitMs: number,
  matchTimeLimits?: ReadonlyMap<Id<"matches">, number>
): number | null {
  if (
    results.length === 0 ||
    results.every((result) => result.missed === true)
  ) {
    return null;
  }

  const totalTimeMs = results.reduce((total, result) => {
    const capMs =
      result.matchId !== undefined
        ? (matchTimeLimits?.get(result.matchId) ?? maxTimeLimitMs)
        : maxTimeLimitMs;
    return (
      total +
      (result.missed === true || result.dnf || result.timeMs === null
        ? capMs
        : result.timeMs)
    );
  }, 0);

  return totalTimeMs / results.length;
}
