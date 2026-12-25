import { describe, expect, test } from "vitest";
import type { Id } from "../_generated/dataModel";
import { calculateRegistrationAverageTimeMs } from "./registrationAverage";

describe("registration average", () => {
  test("keeps players with no played results unranked", () => {
    expect(calculateRegistrationAverageTimeMs([], 120_000)).toBeNull();
    expect(
      calculateRegistrationAverageTimeMs(
        [
          { missed: true, dnf: false, timeMs: null },
          { missed: true, dnf: false, timeMs: null },
        ],
        120_000
      )
    ).toBeNull();
  });

  test("counts misses and DNFs at the competition time limit", () => {
    expect(
      calculateRegistrationAverageTimeMs(
        [
          { missed: true, dnf: false, timeMs: null },
          { missed: false, dnf: true, timeMs: 90_000 },
          { missed: false, dnf: false, timeMs: 60_000 },
        ],
        120_000
      )
    ).toBe(100_000);
  });

  test("uses per-match time limits when provided and falls back to competition max", () => {
    const match1 = "m1" as Id<"matches">;
    const match2 = "m2" as Id<"matches">;
    const match3 = "m3" as Id<"matches">;
    const limits = new Map<Id<"matches">, number>([
      [match1, 80_000],
      [match2, 100_000],
    ]);

    expect(
      calculateRegistrationAverageTimeMs(
        [
          { matchId: match1, missed: false, dnf: true, timeMs: null },
          { matchId: match2, missed: true, dnf: false, timeMs: null },
          { matchId: match3, missed: false, dnf: true, timeMs: null },
          { matchId: match1, missed: false, dnf: false, timeMs: 60_000 },
        ],
        120_000,
        limits
      )
    ).toBe(90_000);
  });
});
