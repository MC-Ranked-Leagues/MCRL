import { httpRouter } from "convex/server";
import type { z } from "zod";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { httpAction } from "./_generated/server";
import {
  MatchPointsQuerySchema,
  PlayerWeekPlacementsQuerySchema,
  WeekLeagueQuerySchema,
} from "./lib/validators";
import { extractQueryParams, jsonError, jsonResponse } from "./lib/utils";

const http = httpRouter();

async function runPublicRoute(
  routeLabel: string,
  run: () => Promise<Response>
): Promise<Response> {
  try {
    return await run();
  } catch (error) {
    console.error(`[${routeLabel}] Unhandled error`, error);
    return jsonError("Internal server error.", 500);
  }
}

async function runValidatedRoute<T>(args: {
  request: Request;
  schema: z.ZodType<T>;
  routeLabel: string;
  run: (payload: T) => Promise<Response>;
}): Promise<Response> {
  const paramResult = extractQueryParams(args.request, args.schema);
  if ("errorResponse" in paramResult) return paramResult.errorResponse;
  return await runPublicRoute(args.routeLabel, () =>
    args.run(paramResult.data)
  );
}

http.route({
  path: "/api/weeks/current",
  method: "GET",
  handler: httpAction(async (ctx) =>
    runPublicRoute("GET /api/weeks/current", async () =>
      jsonResponse(await ctx.runQuery(api.weeks.getCurrentWeek, {}))
    )
  ),
});

http.route({
  path: "/api/weeks/standings",
  method: "GET",
  handler: httpAction(async (ctx, request) =>
    runValidatedRoute({
      request,
      schema: WeekLeagueQuerySchema,
      routeLabel: "GET /api/weeks/standings",
      run: async (payload) =>
        jsonResponse(
          await ctx.runQuery(api.weekView.getWeekStandings, payload)
        ),
    })
  ),
});

http.route({
  path: "/api/weeks/matches",
  method: "GET",
  handler: httpAction(async (ctx, request) =>
    runValidatedRoute({
      request,
      schema: WeekLeagueQuerySchema,
      routeLabel: "GET /api/weeks/matches",
      run: async (payload) =>
        jsonResponse(await ctx.runQuery(api.weekView.getWeekMatches, payload)),
    })
  ),
});

http.route({
  path: "/api/weeks/player-placements",
  method: "GET",
  handler: httpAction(async (ctx, request) =>
    runValidatedRoute({
      request,
      schema: PlayerWeekPlacementsQuerySchema,
      routeLabel: "GET /api/weeks/player-placements",
      run: async (payload) =>
        jsonResponse(
          await ctx.runQuery(api.weekView.getPlayerWeekPlacements, {
            weekNumber: payload.weekNumber,
            leagueTier: payload.leagueTier,
            playerId: payload.playerId as Id<"players">,
          })
        ),
    })
  ),
});

http.route({
  path: "/api/matches/points",
  method: "GET",
  handler: httpAction(async (ctx, request) =>
    runValidatedRoute({
      request,
      schema: MatchPointsQuerySchema,
      routeLabel: "GET /api/matches/points",
      run: async (payload) =>
        jsonResponse(
          await ctx.runQuery(api.weekView.getPointsForMatch, {
            matchId: payload.matchId as Id<"matches">,
          })
        ),
    })
  ),
});

export default http;
