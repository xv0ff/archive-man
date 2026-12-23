import type {
    GuildBasedChannel,
    AnyThreadChannel,
    GuildMember,
    GuildEmoji,
    Guild,
    Role
} from "discord.js";

import {
    createBaseEmbed,
    rolesToFields,
    channelsToFields,
    threadsToFields,
    membersToFields,
    emojisToFields,
    guildToFields
} from "./EmbedHelpers.js";

import { formattedNow, formattedDate } from "../../Utility/Util.js";

export const makeArchiveEmbeds = () => ({
    makeGuildCreate: () =>
        createBaseEmbed()
            .setTitle("Thank you for your support!")
            .setDescription("To get started, use slash command `/help`!"),

    makeArchive: () =>
        createBaseEmbed()
            .setTitle("Archiving server...")
            .setDescription("This may take a while. You will be notified once this process completes."),

    makeArchiveNotInGuild: () =>
        createBaseEmbed()
            .setTitle("Error")
            .setDescription("`/archive` must be ran in a guild."),

    makeArchiveWriteRoles: (roles: Role[]) =>
        createBaseEmbed()
            .setTitle("Roles")
            .setFields(rolesToFields(roles)),

    makeArchiveWriteChannels: (channels: GuildBasedChannel[]) =>
        createBaseEmbed()
            .setTitle("Channels")
            .setFields(channelsToFields(channels)),

    makeArchiveWriteThreads: (threads: AnyThreadChannel[]) =>
        createBaseEmbed()
            .setTitle("Threads")
            .setFields(threadsToFields(threads)),

    makeArchiveWriteMembers: (members: GuildMember[]) =>
        createBaseEmbed()
            .setTitle("Members")
            .setFields(membersToFields(members)),

    makeArchiveWriteEmojis: (emojis: GuildEmoji[]) =>
        createBaseEmbed()
            .setTitle("Emojis")
            .setFields(emojisToFields(emojis)),

    makeArchiveWriteGuild: (guild: Guild) =>
        createBaseEmbed()
            .setTitle("Guild")
            .setThumbnail(guild.iconURL())
            .setFields(guildToFields(guild)),

    makeArchiveWriteMessages: (messageCount: number) =>
        createBaseEmbed()
            .setTitle("Messages")
            .setDescription(`Archived ${messageCount} messages (updated ${formattedNow("R")}).`),

    makeArchiveDone: (url: string, expiresAt: number) =>
        createBaseEmbed()
            .setTitle("Archive complete!")
            .setDescription(`Download it [here](${url})! This link expires ${formattedDate(expiresAt, "R")}.`)
});
