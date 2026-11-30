import { beforeEach, expect, test } from "bun:test";
import type { ChatInputCommandInteraction } from "discord.js";

import { guildConfiguration } from "../../config/guilds";
import { assignPlayerLeague, getPlayer } from "../db/players";
import { resetDatabase } from "../testing/competition";
import { normalizePronouns, pronounsCommand } from "./pronouns";

beforeEach(resetDatabase);

function pronounsInteraction(
  guildId: string,
  userId: string,
  value: string | null,
  replies: unknown[]
) {
  return {
    guildId,
    user: { id: userId, username: userId },
    options: { getString: () => value },
    guild: {
      members: {
        fetch: async () => ({ roles: { cache: { has: () => false } } }),
      },
    },
    editReply: async (message: unknown) => {
      replies.push(message);
    },
  } as unknown as ChatInputCommandInteraction<"cached">;
}

test("normalizePronouns trims, collapses spaces, and rejects invalid input", () => {
  expect(normalizePronouns("  he/him  ")).toBe("he/him");
  expect(normalizePronouns("she   /   they")).toBe("she / they");
  expect(normalizePronouns("   ")).toBeNull();
  expect(normalizePronouns("he/him\nshe/her")).toBeNull();
  expect(normalizePronouns("a".repeat(40))).toBe("a".repeat(40));
  expect(normalizePronouns("a".repeat(41))).toBeNull();
});

test("pronouns command saves, updates, and clears pronouns on the player row", async () => {
  const guildId = Object.keys(guildConfiguration)[0]!;
  assignPlayerLeague(guildId, "member", 5, {
    discordUsername: "member",
    minecraftUuid: "member-uuid",
    ign: "Member",
  });

  const replies: unknown[] = [];
  await pronounsCommand.execute(
    pronounsInteraction(guildId, "member", "  they/them ", replies)
  );
  expect(getPlayer(guildId, "member")?.pronouns).toBe("they/them");
  expect(replies.at(-1)).toEqual({
    content: "Saved pronouns **they/them**.",
    allowedMentions: { parse: [] },
  });

  await pronounsCommand.execute(
    pronounsInteraction(guildId, "member", null, replies)
  );
  expect(getPlayer(guildId, "member")?.pronouns).toBeNull();
  expect(replies.at(-1)).toEqual({
    content: "Cleared your saved pronouns.",
    allowedMentions: { parse: [] },
  });
});

test("pronouns command rejects invalid input and missing players without a role", async () => {
  const guildId = Object.keys(guildConfiguration)[0]!;
  const replies: unknown[] = [];

  await pronounsCommand.execute(
    pronounsInteraction(guildId, "missing", "bad\nline", replies)
  );
  expect(replies.at(-1)).toContain("40 characters");

  await pronounsCommand.execute(
    pronounsInteraction(guildId, "missing", "he/him", replies)
  );
  expect(getPlayer(guildId, "missing")).toBeUndefined();
  expect(replies.at(-1)).toContain("Use /signup");
});
