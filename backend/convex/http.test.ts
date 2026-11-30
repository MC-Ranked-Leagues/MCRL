import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api } from "./_generated/api";
import schema from "./schema";
import { modules } from "./test.setup";

const writerKey = "test-writer-key";

afterEach(() => {
  vi.unstubAllEnvs();
});

beforeEach(() => {
  vi.stubEnv("WRITER_API_KEY", writerKey);
});

async function setupSeededWeek() {
  const t = convexTest(schema, modules);

  await t.mutation(api.writes.competitions.createCompetition, {
    writerKey,
    leagueTier: 1,
    weekNumber: 1,
    maxTimeLimitMs: 120_000,
  });

  await t.mutation(api.writes.players.registerPlayer, {
    writerKey,
    leagueTier: 1,
    weekNumber: 1,
    uuid: "alex-uuid",
    ign: "Alex",
  });
  await t.mutation(api.writes.players.registerPlayer, {
    writerKey,
    leagueTier: 1,
    weekNumber: 1,
    uuid: "blair-uuid",
    ign: "Blair",
  });

  await t.mutation(api.writes.matches.importMatchData, {
    writerKey,
    leagueTier: 1,
    weekNumber: 1,
    matchNumber: 1,
    rankedMatchId: "ranked-1",
    results: [
      {
        uuid: "alex-uuid",
        timeMs: 60_000,
        dnf: false,
        placement: 1,
        pointsWon: 10,
      },
      {
        uuid: "blair-uuid",
        timeMs: 75_000,
        dnf: false,
        placement: 2,
        pointsWon: 7,
      },
    ],
  });

  const { alexId, blairId, matchId } = await t.run(async (ctx) => {
    const players = await ctx.db.query("players").collect();
    const match = await ctx.db.query("matches").first();
    return {
      alexId: players.find((p) => p.uuid === "alex-uuid")!._id,
      blairId: players.find((p) => p.uuid === "blair-uuid")!._id,
      matchId: match!._id,
    };
  });

  return { t, alexId, blairId, matchId };
}

describe("public HTTP API", () => {
  test("GET /api/weeks/current returns null when no competition is active", async () => {
    const t = convexTest(schema, modules);

    const response = await t.fetch("/api/weeks/current", { method: "GET" });
    expect(response.status).toBe(200);
    expect(response.headers.get("Access-Control-Allow-Origin")).toBe("*");
    expect(await response.json()).toBeNull();
  });

  test("GET /api/weeks/current returns the latest active week and active competitions", async () => {
    const { t } = await setupSeededWeek();

    const response = await t.fetch("/api/weeks/current", { method: "GET" });
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      weekNumber: number;
      competitions: Array<Record<string, unknown>>;
    };
    expect(body.weekNumber).toBe(1);
    expect(body.competitions).toHaveLength(1);
    expect(body.competitions[0]).toMatchObject({
      leagueTier: 1,
      weekNumber: 1,
      status: "active",
    });
  });

  test("GET /api/weeks/standings returns standings and validates params", async () => {
    const { t, alexId, blairId } = await setupSeededWeek();

    const ok = await t.fetch("/api/weeks/standings?weekNumber=1&leagueTier=1", {
      method: "GET",
    });
    expect(ok.status).toBe(200);
    const standings = (await ok.json()) as Array<Record<string, unknown>>;
    expect(standings).toHaveLength(2);
    expect(standings[0]).toMatchObject({
      rank: 1,
      playerId: alexId,
      uuid: "alex-uuid",
      name: "Alex",
      totalPoints: 10,
      averageTimeMs: 60_000,
    });
    expect(standings[1]).toMatchObject({
      rank: 2,
      playerId: blairId,
      uuid: "blair-uuid",
      name: "Blair",
      totalPoints: 7,
      averageTimeMs: 75_000,
    });

    const bad = await t.fetch(
      "/api/weeks/standings?weekNumber=0&leagueTier=1",
      {
        method: "GET",
      }
    );
    expect(bad.status).toBe(400);
  });

  test("GET /api/weeks/matches returns matches and validates params", async () => {
    const { t, matchId } = await setupSeededWeek();

    const ok = await t.fetch("/api/weeks/matches?weekNumber=1&leagueTier=1", {
      method: "GET",
    });
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual([
      {
        _id: matchId,
        matchNumber: 1,
        rankedMatchId: "ranked-1",
        winnerName: "Alex",
        winnerUuid: "alex-uuid",
      },
    ]);

    const missing = await t.fetch("/api/weeks/matches?weekNumber=1", {
      method: "GET",
    });
    expect(missing.status).toBe(400);
  });

  test("GET /api/weeks/player-placements returns placements and validates params", async () => {
    const { t, alexId, matchId } = await setupSeededWeek();

    const ok = await t.fetch(
      `/api/weeks/player-placements?weekNumber=1&leagueTier=1&playerId=${alexId}`,
      { method: "GET" }
    );
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual([
      {
        matchId,
        matchNumber: 1,
        placement: 1,
        pointsWon: 10,
        timeMs: 60_000,
        dnf: false,
        missed: false,
      },
    ]);

    const noWeek = await t.fetch(
      `/api/weeks/player-placements?weekNumber=99&leagueTier=1&playerId=${alexId}`,
      { method: "GET" }
    );
    expect(noWeek.status).toBe(200);
    expect(await noWeek.json()).toEqual([]);

    const missingParam = await t.fetch(
      "/api/weeks/player-placements?weekNumber=1&leagueTier=1",
      { method: "GET" }
    );
    expect(missingParam.status).toBe(400);
  });

  test("GET /api/matches/points returns points and validates params", async () => {
    const { t, alexId, blairId, matchId } = await setupSeededWeek();

    const ok = await t.fetch(`/api/matches/points?matchId=${matchId}`, {
      method: "GET",
    });
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual(
      expect.arrayContaining([
        { playerId: alexId, pointsWon: 10 },
        { playerId: blairId, pointsWon: 7 },
      ])
    );

    const missingParam = await t.fetch("/api/matches/points", {
      method: "GET",
    });
    expect(missingParam.status).toBe(400);
  });

  test("removed legacy read endpoint returns 404", async () => {
    const t = convexTest(schema, modules);

    const response = await t.fetch(
      "/api/read/player/matches/latest?weekNumber=1&playerName=Alex",
      { method: "GET" }
    );
    expect(response.status).toBe(404);
  });
});
