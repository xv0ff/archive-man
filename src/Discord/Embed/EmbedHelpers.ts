import {
    type APIEmbedField,
    type ApplicationCommandOptionData,
    type ApplicationCommandSubCommandData,
    type ChatInputApplicationCommandData,
    type AnyThreadChannel,
    type GuildBasedChannel,
    type GuildMember,
    type GuildEmoji,
    type Guild,
    ApplicationCommandOptionType,
    EmbedBuilder,
    Role,
} from "discord.js";

import type { Command } from "../Commands/Command.js";

const formatOption = (option: ApplicationCommandOptionData): string =>
    ("required" in option && option.required) ? `<${option.name}>` : `[${option.name}]`;

const optionsToString = (options: readonly ApplicationCommandOptionData[]): string =>
    options
        .slice(0, 2)
        .map(formatOption)
        .concat(options.length > 2 ? ["..."] : [])
        .join(" ");

const commandDataToField = (data: ChatInputApplicationCommandData): APIEmbedField => {
    const options = optionsToString(data.options ?? []);

    return {
        name: `\`/${data.name}${options ? ` ${options}` : ""}\``,
        value: data.description
    };
};

const subcommandDataToField = (
    commandName: string,
    data: ApplicationCommandSubCommandData
): APIEmbedField => {
    const options = optionsToString(data.options ?? []);

    return {
        name: `\`/${commandName} ${data.name}${options ? ` ${options}` : ""}\``,
        value: data.description
    };
};

const collectionToField = <T>(
    items: readonly T[],
    label: string,
    format: (item: T) => string
): APIEmbedField => {
    const formatted = items
        .slice(0, 10)
        .map(format)
        .concat(items.length > 10 ? "..." : [])
        .join("\n");

    return { name: `Collected ${items.length} ${label}.`, value: formatted };
};

export const optionsToFields = (options: readonly ApplicationCommandOptionData[]): APIEmbedField[] => {
    const fields: APIEmbedField[] = [];

    for (const option of options) {
        if (option.type === ApplicationCommandOptionType.Subcommand) {
            fields.push(...(option.options ?? []).map((suboption) => ({
                name: `\`${option.name} ${formatOption(suboption)}\``,
                value: suboption.description
            })));

            continue;
        }

        fields.push({
            name: `\`${formatOption(option)}\``,
            value: option.description
        });
    }

    return fields;
};

export const commandsToFields = (commands: readonly Command[]): APIEmbedField[] => {
    return commands.flatMap(({ data }) => {
        const subcommands = (data.options ?? []).filter(
            option => option.type === ApplicationCommandOptionType.Subcommand
        );

        if (subcommands.length === 0)
            return [commandDataToField(data)];

        return subcommands.map(subcommand =>
            subcommandDataToField(data.name, subcommand)
        );
    });
};

export const rolesToFields = (roles: readonly Role[]): APIEmbedField[] => [
    collectionToField(roles, "roles", (role) => `<@&${role.id}>`)
];

export const channelsToFields = (channels: readonly GuildBasedChannel[]): APIEmbedField[] => [
    collectionToField(channels, "channels", (channel) => `<#${channel.id}>`)
];

export const threadsToFields = (threads: readonly AnyThreadChannel[]): APIEmbedField[] => [
    collectionToField(threads, "threads", (thread) => `<#${thread.id}>`)
];

export const membersToFields = (members: readonly GuildMember[]): APIEmbedField[] => [
    collectionToField(members, "members", member => `<@${member.id}>`)
];

export const emojisToFields = (emojis: readonly GuildEmoji[]): APIEmbedField[] => [
    collectionToField(
        emojis,
        "emojis",
        emoji => `<${emoji.animated ? "a" : ""}:${emoji.name}:${emoji.id}>`
    )
];

export const guildToFields = (guild: Guild): APIEmbedField[] => [
    { name: "`ID`", value: guild.id },
    { name: "`Name`", value: guild.name },
    { name: "`Description`", value: guild.description ?? "None" },
    { name: "`Owner`", value: `<@${guild.ownerId}>` },
    { name: "`Created At`", value: `<t:${Math.floor(guild.createdTimestamp / 1_000)}:f>` }
];

export const createBaseEmbed = (): EmbedBuilder =>
    new EmbedBuilder()
        .setColor("Gold")
        .setFooter({ text: "Archive Man"})
        .setTimestamp();
