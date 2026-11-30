import { z } from "zod";

const positiveInt = (name: string) =>
  z.coerce
    .number(`${name} must be a number.`)
    .int(`${name} must be an integer.`)
    .min(1, `${name} must be at least 1.`);

export const WeekLeagueQuerySchema = z.object({
  weekNumber: positiveInt("weekNumber"),
  leagueTier: positiveInt("leagueTier"),
});

export const PlayerWeekPlacementsQuerySchema = WeekLeagueQuerySchema.extend({
  playerId: z.string().trim().min(1, "playerId is required."),
});

export const MatchPointsQuerySchema = z.object({
  matchId: z.string().trim().min(1, "matchId is required."),
});
