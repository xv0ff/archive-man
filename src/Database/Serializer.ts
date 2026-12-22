import type {
    GuildEmoji,
    GuildMember,
    Message,
    NonThreadGuildBasedChannel,
    Role,
    AnyThreadChannel
} from "discord.js";

export class Serializer {
    public static serializeChannel(channel: NonThreadGuildBasedChannel): string {
        return Serializer.toCSVField(channel.guild.id) + "," +
            Serializer.toCSVField(channel.id) + "," +
            Serializer.toCSVField(channel.name) + "," +
            Serializer.toCSVField(channel.type) + "," +
            Serializer.toCSVField(channel.parent?.id ?? null) + "," +
            Serializer.toCSVField(channel.position) + "\n";
    }

    public static serializeThread(thread: AnyThreadChannel): string {
        return Serializer.toCSVField(thread.guild.id) + "," +
            Serializer.toCSVField(thread.id) + "," +
            Serializer.toCSVField(thread.name) + "," +
            Serializer.toCSVField(thread.type) + "," +
            Serializer.toCSVField(thread.parentId) + "\n";
    }

    public static serializeRole(role: Role): string {
        return Serializer.toCSVField(role.guild.id) + "," +
            Serializer.toCSVField(role.id) + "," +
            Serializer.toCSVField(role.name) + "," +
            Serializer.toCSVField(role.hexColor) + "," +
            Serializer.toCSVField(role.position) + "\n";
    }

    public static serializeEmoji(emoji: GuildEmoji): string {
        return Serializer.toCSVField(emoji.guild.id) + "," +
            Serializer.toCSVField(emoji.id) + "," +
            Serializer.toCSVField(emoji.name) + "," +
            Serializer.toCSVField(emoji.animated) + "," +
            Serializer.toCSVField(emoji.imageURL()) + "\n";
    }

    public static serializeMember(member: GuildMember): string {
        return Serializer.toCSVField(member.guild.id) + "," +
            Serializer.toCSVField(member.user.id) + "," +
            Serializer.toCSVField(member.user.username) + "," +
            Serializer.toCSVField(member.user.avatarURL()) + "," +
            Serializer.toCSVField(JSON.stringify(member.roles.cache.map(({ id, name }) => ({ id, name })))) + "\n";
    }

    public static serializeMessage(message: Message): string {
        const embeds = message.embeds.length
            ? JSON.stringify(message.embeds.map((embed) => embed.toJSON()))
            : "[]";

        const attachments = message.attachments.size
            ? JSON.stringify(message.attachments.map((attachment) => attachment.toJSON()))
            : "[]";

        return Serializer.toCSVField(message.guildId) + "," +
            Serializer.toCSVField(message.channelId) + "," +
            Serializer.toCSVField(message.id) + "," +
            Serializer.toCSVField(message.author.id) + "," +
            Serializer.toCSVField(message.author.username) + "," +
            Serializer.toCSVField(message.author.avatarURL()) + "," +
            Serializer.toCSVField(message.content) + "," +
            Serializer.toCSVField(embeds) + "," +
            Serializer.toCSVField(attachments) + "\n";
    }

    private static toCSVField(value: unknown): string {
        if (value === null || value === undefined) return "";
        if (typeof value === "string") {
            if (!value.includes('"')) return `"${value}"`;
            return `"${value.replaceAll('"', '""')}"`;
        }
        return `"${String(value)}"`;
    }
}