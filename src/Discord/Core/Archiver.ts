import {
    type Guild,
    type EmbedBuilder,
    type User,
    type Message,
    type GuildMember,
    type AnyThreadChannel,
    type Collection,
    ChannelType
} from "discord.js";

import type { ArchiveManClient } from "../ArchiveManClient.js";
import { Fetcher } from "./Fetcher.js";

export class Archiver {
    private fetcher: Fetcher;
    private channelIds: string[] = [];

    constructor(
        private readonly guild: Guild,
        private readonly iclient: ArchiveManClient,
        private readonly user: User | null
    ) {
        this.fetcher = new Fetcher(guild);
    }

    public async archiveGuild(): Promise<void> {
        const embed = this.iclient.embeds.makeArchiveWriteGuild(this.guild);

        await this.iclient.database.writeMetadata(this.guild);
        await this.sendMessage(embed);
    }

    public async archiveMembers(limit: number): Promise<void> {
        const preview: GuildMember[] = [];

        await this.iclient.database.writeMembers(Archiver.capturePreview(
            this.fetcher.fetchMembers({ limit }),
            preview
        ));

        const embed = this.iclient.embeds.makeArchiveWriteMembers(preview);
        await this.sendMessage(embed);
    }

    public async archiveEmojis(): Promise<void> {
        const emojis = (await this.guild.emojis.fetch()).values().toArray();
        const embed = this.iclient.embeds.makeArchiveWriteEmojis(emojis);

        await this.iclient.database.writeEmojis(emojis);
        await this.sendMessage(embed);
    }

    public async archiveRoles(): Promise<void> {
        const roles = (await this.guild.roles.fetch()).values().toArray();
        const embed = this.iclient.embeds.makeArchiveWriteRoles(roles);

        await this.iclient.database.writeRoles(roles);
        await this.sendMessage(embed);
    }

    public async archiveChannels(included: string[], excluded: string[]): Promise<void> {
        const channels = Archiver.filterFromCollection(
            (await this.guild.channels.fetch()).filter(channel => channel !== null),
            included,
            excluded
        );

        const nonCategoryChannels = channels.filter(({ type }) => type !== ChannelType.GuildCategory);
        const embed = this.iclient.embeds.makeArchiveWriteChannels(nonCategoryChannels);

        await this.iclient.database.writeChannels(channels);
        await this.sendMessage(embed);

        this.channelIds.push(...nonCategoryChannels.map(channel => channel.id));
    }

    public async archiveThreads(included: string[], excluded: string[]): Promise<void> {
        const preview: AnyThreadChannel[] = [];

        await this.iclient.database.writeThreads(Archiver.capturePreview(
            this.fetcher.fetchThreads({
                included,
                excluded,
                callback: (threadId) => this.channelIds.push(threadId)
            }),
            preview
        ));

        const embed = this.iclient.embeds.makeArchiveWriteThreads(preview);
        await this.sendMessage(embed);
    }

    public async archiveMessages(maxMessages: number): Promise<void> {
        let totalMessageCount = 0;

        const embed = this.iclient.embeds.makeArchiveWriteMessages(totalMessageCount);
        const message = await this.sendMessage(embed);

        const updateMessage = () => {
            const newEmbed = this.iclient.embeds.makeArchiveWriteMessages(totalMessageCount);
            return this.editMessage(message, newEmbed);
        };

        const interval = setInterval(updateMessage, 10_000);

        try {
            const messages = (async function* (archiver: Archiver) {
                for (const channelId of archiver.channelIds) {
                    const channel = await archiver.guild.channels.fetch(channelId);

                    if (!channel?.isTextBased()) continue;

                    yield* archiver.fetcher.fetchMessages({
                        channel,
                        maxMessages,
                        callback: (messageCount) => totalMessageCount += messageCount
                    });
                }
            })(this);

            await this.iclient.database.writeMessages(messages);
        } finally {
            clearInterval(interval);
            await updateMessage();
        }
    }

    private static async *capturePreview<T>(source: AsyncIterable<T>, preview: T[]): AsyncGenerator<T> {
        for await (const item of source) {
            if (preview.length < 11) preview.push(item);
            yield item;
        }
    }

    private static filterFromCollection<T>(collection: Collection<string, T>, include: string[], exclude: string[]): T[] {
        const excludedSet = new Set(exclude);
        const source = include.length ? include : [...collection.keys()];

        return source
            .filter(id => collection.has(id) && !excludedSet.has(id))
            .map(id => collection.get(id)!);
    }

    private async sendMessage(embed: EmbedBuilder) {
        return this.user?.send({ embeds: [embed] }).catch(() => { });
    }

    private async editMessage(message: Message | void, embed: EmbedBuilder) {
        return message?.edit({ embeds: [embed] }).catch(() => { });
    }
}
