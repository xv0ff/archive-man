import {
    type ChatInputCommandInteraction,
    PermissionFlagsBits,
    MessageFlags
} from "discord.js";

import { splitArgs } from "../../../Utility/Util.js";

import type { Command } from "../Command.js";
import type { ArchiveManClient } from "../../ArchiveManClient.js";
import { ArchiveOptions } from "./Options/ArchiveOptions.js";
import { Archiver } from "../../Core/Archiver.js";
import { type ArchiveFormat, ArchiveManager } from "../../Core/ArchiveManager.js";

export default {
    data: {
        name: "archive",
        description: "Archive server content including metadata, messages, media, and/or members.",
        dmPermission: false,
        options: ArchiveOptions
    },
    execute: async (interaction: ChatInputCommandInteraction) => {
        const options = interaction.options;
        const guild = interaction.guild;
        const iclient = interaction.client as ArchiveManClient;

        if (!guild) {
            const embed = iclient.embeds.makeArchiveNotInGuild();
            await interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });

            return;
        }

        const user = await guild.members.fetch(interaction.user);
        const isAdmin = user.permissions.has(PermissionFlagsBits.Administrator);
        
        if (!isAdmin) {
            const embed = iclient.embeds.makeUserNoPermissions();
            await interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });

            return;
        }

        const startEmbed = iclient.embeds.makeArchive();
        await interaction.reply({ embeds: [startEmbed], flags: MessageFlags.Ephemeral });

        const archiveMetadata = options.getBoolean("archive_metadata") ?? true;
        const archiveMembers = options.getBoolean("archive_members") ?? true;
        const archiveEmojis = options.getBoolean("archive_emojis") ?? true;
        const archiveRoles = options.getBoolean("archive_roles") ?? true;
        const archiveChannels = options.getBoolean("archive_channels") ?? true;
        const archiveThreads = options.getBoolean("archive_threads") ?? true;
        const archiveMessages = options.getBoolean("archive_messages") ?? true;

        const includedChannels = splitArgs(options.getString("included_channels") ?? "");
        const includedThreads = splitArgs(options.getString("included_threads") ?? "");

        const excludedChannels = splitArgs(options.getString("excluded_channels") ?? "");
        const excludedThreads = splitArgs(options.getString("excluded_threads") ?? "");

        const maxMessages = options.getInteger("max_messages") ?? Infinity;
        const maxMembers = options.getInteger("max_members") ?? Infinity;

        const verbose = options.getBoolean("verbose") ?? false;
        const format = options.getString("format") ?? "html";

        const archiver = new Archiver(guild, iclient, verbose ? interaction.user : null);
        const manager = new ArchiveManager(guild, iclient, interaction.user);

        if (archiveMetadata)
            await archiver.archiveGuild();

        if (archiveMembers)
            await archiver.archiveMembers(Math.min(maxMembers, 25_000));

        if (archiveEmojis)
            await archiver.archiveEmojis();

        if (archiveRoles)
            await archiver.archiveRoles();

        if (archiveChannels)
            await archiver.archiveChannels(includedChannels, excludedChannels);

        if (archiveThreads)
            await archiver.archiveThreads(includedThreads, excludedThreads);

        if (archiveMessages)
            await archiver.archiveMessages(maxMessages);

        const { auth, url } = await manager.fetchArchive(format as ArchiveFormat);
        const completeEmbed = iclient.embeds.makeArchiveDone(url, auth.expires_at);

        await interaction.user.send({ embeds: [completeEmbed] });
    }
} satisfies Command;
