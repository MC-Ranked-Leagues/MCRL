import { query } from "./_generated/server";
import { buildPlayerListEntry } from "./lib/playerListEntry";

export const getFastestPlayers = query({
  args: {},
  handler: async (ctx) => {
    const players = await ctx.db
      .query("players")
      .withIndex("by_fastest_time", (q) => q.gt("fastestTimeMs", 0))
      .order("asc")
      .take(20);

    return players.map((player, index) =>
      buildPlayerListEntry(player, index + 1)
    );
  },
});
