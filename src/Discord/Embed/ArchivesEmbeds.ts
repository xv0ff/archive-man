import { createBaseEmbed } from "./EmbedHelpers.js";
import { formattedDate } from "../../Utility/Util.js";

export const makeArchivesEmbeds = () => ({
    makeArchivesInvalidGuild: () =>
        createBaseEmbed()
            .setTitle("Error")
            .setDescription("Invalid guild ID."),

    makeArchivesDownload: (url: string, expiresAt: number) =>
        createBaseEmbed()
            .setTitle("Archive ready!")
            .setDescription(`Download it [here](${url}). This link expires ${formattedDate(expiresAt, "R")}.`),

    makeArchivesDeleteDone: (guildId: string) =>
        createBaseEmbed()
            .setTitle("Archive deleted!")
            .setDescription(`Deleted archive \`${guildId}\`.`)
});
