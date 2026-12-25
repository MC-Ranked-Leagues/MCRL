import { registerPlayer } from "../db/registrations";
import { beforeEach, expect, test } from "bun:test";
import { updateRegistrationMessages } from "./registration-messages";
import { eq } from "drizzle-orm";
import {
  getActiveCompetition,
  getCompetitionRegistration,
  startCompetition,
  toggleRegistration,
} from "../db/competitions";
import { formatRegistrationMessages } from "./registration-messages";
import { registrations, players } from "../db/schema";
import { setPlayerTwitchUsername } from "../db/players";
import {
  resetDatabase,
  database,
  input,
  deleteCompetition,
  registrationChannel,
  setupMatchPlayers,
} from "../testing/competition";

beforeEach(resetDatabase);

test("registration toggles edit tracked messages and cleanup preserves Discord history", async () => {
  startCompetition(input);
  const active = getActiveCompetition(input.guildId, 5)!;
  const { channel, messages } = registrationChannel();
  expect(active.registrationMessageIds).toEqual([]);
  await updateRegistrationMessages(channel, active.id);
  const ids = getActiveCompetition(input.guildId, 5)!.registrationMessageIds;
  expect(ids).toHaveLength(1);
  expect(messages.get(ids[0]!)).toContain("Registration: **OFF**");
  toggleRegistration(input.guildId, 5);
  await updateRegistrationMessages(channel, active.id);
  expect(
    getActiveCompetition(input.guildId, 5)!.registrationMessageIds
  ).toEqual(ids);
  expect(messages.size).toBe(1);
  expect(messages.get(ids[0]!)).toContain("Registration: **ON**");

  // A replacement competition gets its own list; the old week's messages remain.
  deleteCompetition(input.guildId, active.id);
  startCompetition(input);
  await updateRegistrationMessages(
    channel,
    getActiveCompetition(input.guildId, 5)!.id
  );
  expect(messages.size).toBe(2);
  expect(messages.has(ids[0]!)).toBe(true);
});

test("overlapping updates share message IDs and long registrations use tracked overflow", async () => {
  startCompetition(input);
  const active = getActiveCompetition(input.guildId, 5)!;
  for (let i = 0; i < 100; i++) {
    database
      .insert(registrations)
      .values({
        competitionId: active.id,
        discordUserId: `user-${i}`,
        discordUsername: `discord-player-${i}`,
        minecraftUuid: `uuid-${i}`,
        ign: `minecraft-${i}`,
        registeredAt: new Date(),
      })
      .run();
  }
  const { channel, messages } = registrationChannel();
  await Promise.all([
    updateRegistrationMessages(channel, active.id),
    updateRegistrationMessages(channel, active.id),
  ]);
  const ids = getActiveCompetition(input.guildId, 5)!.registrationMessageIds;
  expect(ids.length).toBeGreaterThan(1);
  expect(messages.size).toBe(ids.length);
  expect(
    [...messages.values()].every((content) => content.length <= 2000)
  ).toBe(true);
  expect([...messages.values()].join("\n")).toContain("100.");

  // Shrinking the list removes only surplus chunks, retaining the first message.
  database
    .delete(registrations)
    .where(eq(registrations.competitionId, active.id))
    .run();
  await updateRegistrationMessages(channel, active.id);
  expect(
    getActiveCompetition(input.guildId, 5)!.registrationMessageIds
  ).toEqual([ids[0]!]);
  expect(messages.size).toBe(1);
});

test("registration messages rank peak Elo above current Elo and keep unrated players last", async () => {
  startCompetition(input);
  toggleRegistration(input.guildId, 5);
  const active = getActiveCompetition(input.guildId, 5)!;
  // Insert in a different order, with current ratings that disagree with peak ratings.
  const players = [
    { ign: "Unrated", elo: null, peakElo: null },
    { ign: "CurrentLeader", elo: 1700, peakElo: 1800 },
    { ign: "PeakLeader", elo: 1200, peakElo: 2000 },
    { ign: "Legacy", elo: 1600, peakElo: null },
    { ign: "AnotherPeak", elo: 1500, peakElo: 2000 },
  ];
  for (const player of players) {
    expect(
      registerPlayer({
        ...player,
        competitionId: active.id,
        discordUserId: player.ign,
        discordUsername: player.ign,
        minecraftUuid: player.ign,
        registeredAt: new Date(),
      })
    ).toBe("registered");
  }
  expect(
    getCompetitionRegistration(active.id)!.players.map((player) => player.ign)
  ).toEqual([
    "AnotherPeak",
    "PeakLeader",
    "CurrentLeader",
    "Legacy",
    "Unrated",
  ]);
  const { channel, messages } = registrationChannel();
  await updateRegistrationMessages(channel, active.id);
  const content = [...messages.values()].join("\n");
  expect(content).toContain("2. PeakLeader - Peak Elo: 2000");
  expect(content).toContain("5. Unrated - unrated");
});

test("registration messages show Twitch usernames only for streaming registrations", () => {
  startCompetition(input);
  toggleRegistration(input.guildId, 5);
  const competition = getActiveCompetition(input.guildId, 5)!;
  for (const [ign, streaming, twitch] of [
    ["Streamer", true, "streamer_name"],
    ["Viewer", false, "viewer_name"],
    ["NoTwitch", false, null],
  ] as const) {
    expect(
      registerPlayer(
        {
          competitionId: competition.id,
          discordUserId: ign,
          discordUsername: ign,
          minecraftUuid: ign,
          ign,
          streaming,
          registeredAt: new Date(),
        },
        { twitch }
      )
    ).toBe("registered");
  }

  const content = formatRegistrationMessages(
    getCompetitionRegistration(competition.id)!
  ).join("\n");
  expect(content).toContain(
    "Streamer - unrated - PreAvg: No history - Twitch: streamer\\_name"
  );
  expect(content).toContain("Viewer - unrated - PreAvg: No history");
  expect(content).not.toContain("Twitch: viewer\\_name");
  expect(content).toContain("NoTwitch - unrated - PreAvg: No history");

  setPlayerTwitchUsername(input.guildId, "Streamer", "new_name");
  expect(
    formatRegistrationMessages(
      getCompetitionRegistration(competition.id)!
    ).join("\n")
  ).toContain("Twitch: new\\_name");
});

test("registration history display distinguishes 0% from no history without changing input order", () => {
  const competition = setupMatchPlayers();
  database
    .update(players)
    .set({ percentageHistory: [{ week: 1, league: 5, percentage: 0 }] })
    .where(eq(players.discordUserId, "player1"))
    .run();
  const data = getCompetitionRegistration(competition.id)!;
  const before = data.players.map((player) => player.id);
  const content = formatRegistrationMessages(data).join("\n");
  expect(content).toContain("PreAvg: No history");
  expect(content).toContain("PreAvg: 0% (0%)");
  expect(data.players.map((player) => player.id)).toEqual(before);
  data.players[0]!.percentageHistory = [
    { week: 1, league: 5, percentage: 99 },
    { week: 2, league: 5, percentage: 50 },
    { week: 3, league: 5, percentage: 20 },
  ];
  expect(formatRegistrationMessages(data).join("\n")).toContain(
    "PreAvg: 35% (50%, 20%)"
  );
  expect(data.players.map((player) => player.id)).toEqual(before);
  expect(
    getCompetitionRegistration(competition.id)!.players.map(
      (player) => player.id
    )
  ).toEqual(before);
});

test("registration messages sort unrounded latest-two averages before Elo with no history last", async () => {
  startCompetition(input);
  toggleRegistration(input.guildId, 5);
  const competition = getActiveCompetition(input.guildId, 5)!;
  const registeredPlayers = [
    { ign: "NoHistory", elo: 3000, peakElo: 3000, history: [] },
    { ign: "Zero", elo: null, peakElo: null, history: [0] },
    { ign: "RecentOnly", elo: 900, peakElo: 1000, history: [99, 50, 20] },
    { ign: "CurrentLeader", elo: 1700, peakElo: 1800, history: [60, 100] },
    { ign: "PeakLeader", elo: 1200, peakElo: 2000, history: [80] },
    { ign: "AnotherPeak", elo: 1500, peakElo: 2000, history: [80] },
    { ign: "Fallback", elo: 1900, peakElo: null, history: [80] },
    { ign: "PrecisionLower", elo: 3000, peakElo: 4000, history: [80.001] },
    { ign: "PrecisionHigher", elo: 800, peakElo: 900, history: [80.002] },
  ];
  for (const { history, ...player } of registeredPlayers) {
    expect(
      registerPlayer({
        ...player,
        competitionId: competition.id,
        discordUserId: player.ign,
        discordUsername: player.ign,
        minecraftUuid: player.ign,
        registeredAt: new Date(),
      })
    ).toBe("registered");
    database
      .update(players)
      .set({
        percentageHistory: history.map((percentage, index) => ({
          week: index + 1,
          league: 5,
          percentage,
        })),
      })
      .where(eq(players.discordUserId, player.ign))
      .run();
  }

  const { channel, messages } = registrationChannel();
  await updateRegistrationMessages(channel, competition.id);
  const lines = [...messages.values()]
    .join("\n")
    .split("\n")
    .filter((line) => /^\d+\./.test(line));
  expect(lines.map((line) => line.split(" - ")[0])).toEqual([
    "1. PrecisionHigher",
    "2. PrecisionLower",
    "3. AnotherPeak",
    "4. PeakLeader",
    "5. Fallback",
    "6. CurrentLeader",
    "7. RecentOnly",
    "8. Zero",
    "9. NoHistory",
  ]);
  expect(lines[6]).toContain("PreAvg: 35% (50%, 20%)");
});

test("registration messages show post-first-completion limits with max cap and plain limits otherwise", () => {
  startCompetition({
    ...input,
    leagueNumber: 1,
    maxTimeLimitMs: 20 * 60 * 1000,
    afterFirstCompletionMs: 4 * 60 * 1000,
  });
  const dynamic = getActiveCompetition(input.guildId, 1)!;
  expect(
    formatRegistrationMessages(getCompetitionRegistration(dynamic.id)!).join(
      "\n"
    )
  ).toContain("Time limit: **+4:00 after 1st (20:00 max)**");

  startCompetition({
    ...input,
    leagueNumber: 4,
    maxTimeLimitMs: 20 * 60 * 1000,
    afterFirstCompletionMs: null,
  });
  const fixed = getActiveCompetition(input.guildId, 4)!;
  expect(
    formatRegistrationMessages(getCompetitionRegistration(fixed.id)!).join("\n")
  ).toContain("Time limit: **20:00**");
});
