import {
  ApplicationIntegrationType,
  escapeMarkdown,
  InteractionContextType,
  SlashCommandBuilder,
} from "discord.js";

import { setPlayerPronouns } from "../db/players";
import { reportPublicationResults } from "../lib/backend-publisher";
import { getOrCreatePlayerFromRole } from "../lib/player-from-role";
import type { BotCommand } from "./command";

const MAX_PRONOUNS_LENGTH = 40;

export function normalizePronouns(input: string): string | null {
  if (/[\p{Cc}\p{Zl}\p{Zp}]/u.test(input)) return null;
  const normalized = input.trim().replace(/\s+/g, " ");
  if (!normalized || normalized.length > MAX_PRONOUNS_LENGTH) return null;
  return normalized;
}

export const pronounsCommand = {
  data: new SlashCommandBuilder()
    .setName("pronouns")
    .setDescription("Save or clear your pronouns for registration exports.")
    .addStringOption((option) =>
      option
        .setName("pronouns")
        .setDescription("Your pronouns (e.g. he/him). Omit to clear.")
        .setMaxLength(MAX_PRONOUNS_LENGTH)
        .setRequired(false)
    )
    .setIntegrationTypes(ApplicationIntegrationType.GuildInstall)
    .setContexts(InteractionContextType.Guild),

  async execute(interaction) {
    const raw = interaction.options.getString("pronouns");
    const pronouns = raw === null ? null : normalizePronouns(raw);
    if (raw !== null && !pronouns) {
      await interaction.editReply(
        `Enter pronouns up to ${MAX_PRONOUNS_LENGTH} characters on a single line, or omit the option to clear them.`
      );
      return;
    }

    const player = await getOrCreatePlayerFromRole(interaction);
    if (player.status === "error") {
      await interaction.editReply(player.message);
      return;
    }
    if (player.status === "no_role") {
      await interaction.editReply(
        "You have no saved Ranked Leagues account or league role in this server. Use /signup first."
      );
      return;
    }

    const saved = setPlayerPronouns(
      interaction.guildId,
      interaction.user.id,
      pronouns
    );
    if (!saved) {
      await interaction.editReply(
        "You have no saved Ranked Leagues account in this server. Use /signup or /reg first."
      );
      await reportPublicationResults(interaction, player.publication);
      return;
    }

    await interaction.editReply({
      content:
        pronouns === null
          ? "Cleared your saved pronouns."
          : `Saved pronouns **${escapeMarkdown(pronouns)}**.`,
      allowedMentions: { parse: [] },
    });
    await reportPublicationResults(interaction, player.publication);
  },
} satisfies BotCommand;
