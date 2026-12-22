import type {
    Guild,
    GuildTextBasedChannel,
    GuildMember,
    Message,
    AnyThreadChannel,
    NewsChannel,
    TextChannel,
    ForumChannel,
    MediaChannel
} from "discord.js";

interface FetchMembersOptions {
    limit: number;
}

interface FetchThreadsOptions {
    included: string[];
    excluded: string[];
    callback: (threadId: string) => void;
}

interface FetchMessagesOptions {
    channel: GuildTextBasedChannel;
    maxMessages: number;
    callback: (messageCount: number) => void;
}

interface FetchArchivedThreadOptions {
    channel: NewsChannel | TextChannel | ForumChannel | MediaChannel;
    type: "public" | "private";
}

export class Fetcher {
    constructor(private readonly guild: Guild) {}

    public async *fetchMembers(options: FetchMembersOptions): AsyncGenerator<GuildMember> {
        const { limit } = options;
        
        let remaining = limit;
        let after: string | undefined;

        while (remaining > 0) {
            const batchSize = Math.min(remaining, 1000);
            const members = await this.guild.members.list({
                limit: batchSize,
                after,
                cache: false
            });

            if (members.size === 0) break;

            for (const member of members.values())
                yield member;

            after = members.last()!.id;
            remaining -= members.size;

            if (members.size < batchSize) break;
        }
    }

    public async *fetchThreads(options: FetchThreadsOptions): AsyncGenerator<AnyThreadChannel> {
        const { included, excluded, callback } = options;

        const channels = (await this.guild.channels.fetch())
            .filter(channel => channel !== null && "threads" in channel);

        const includedSet = new Set(included);
        const excludedSet = new Set(excluded);

        const shouldInclude = (thread: AnyThreadChannel) => {
            if (includedSet.size > 0 && !includedSet.has(thread.id)) return false;
            if (excludedSet.has(thread.id)) return false;
            return true;
        }

        for (const channel of channels.values()) {
            for (const thread of (await channel.threads.fetchActive()).threads.values()) {
                if (!shouldInclude(thread)) continue;
                
                callback(thread.id);
                yield thread;
            }

            for (const type of ["private", "public"] as const) {
                for await (const thread of this.fetchArchivedThreads({ channel, type })) {
                    if (!shouldInclude(thread)) continue;
                    
                    callback(thread.id);
                    yield thread;
                }
            }
        }
    }

    public async *fetchMessages(options: FetchMessagesOptions): AsyncGenerator<Message> {
        const { channel, maxMessages, callback } = options;

        let before: string | undefined;
        let total = 0;

        while (total < maxMessages) {
            const batchSize = Math.min(100, maxMessages - total);
            const fetched = await channel.messages.fetch({
                limit: batchSize,
                before,
                cache: false
            });

            if (fetched.size === 0) break;

            for (const message of fetched.values())
                yield message;

            total += fetched.size;
            callback(fetched.size);

            before = fetched.last()!.id;

            if (fetched.size < batchSize) break;
        }
    }

    private async *fetchArchivedThreads(options: FetchArchivedThreadOptions): AsyncGenerator<AnyThreadChannel> {
        const { channel, type } = options;

        let before: string | undefined;

        while (true) {
            const result = await channel.threads.fetchArchived({
                type,
                limit: 100,
                before
            });

            if (result.threads.size === 0) break;

            for (const thread of result.threads.values())
                yield thread;

            if (!result.hasMore) break;

            before = result.threads.last()?.id;

            if (!before) break;
        }
    }
}
