import type {
    DBMetadata,
    DBEmoji,
    DBChannel,
    DBMember,
    DBThread,
    DBMessage,
    DBRole
} from "../../Database/DatabaseSchema.js";

import type { ArchiveAPI } from "./ArchiveAPI.js";
import { ArchiveCache, PaginatedMap, DEFAULT_PAGE_SIZE, type PageAnchor } from "./ArchiveCache.js";
import type { PaginationOptions } from "../../Server/Generics.js";

export class ArchiveLoader {
    constructor(
        private readonly api: ArchiveAPI,
        private readonly cache: ArchiveCache
    ) { }

    public async loadStatic(): Promise<void> {
        await Promise.all([
            this.loadMetadata(),
            this.loadEmojis(),
            this.loadChannels(),
            this.loadRoles()
        ]);
    }

    public async loadMetadata(): Promise<DBMetadata> {
        if (this.cache.metadata) return this.cache.metadata;
        const fetched = await this.api.fetchMetadata();
        this.cache.setMetadata(fetched);
        return fetched;
    }

    public async loadEmojis(): Promise<DBEmoji[]> {
        if (this.cache.emojis.size) return Array.from(this.cache.emojis.values());
        const fetched = await this.api.fetchEmojis();
        for (const emoji of fetched) this.cache.setEmoji(emoji);
        return fetched;
    }

    public async loadChannels(): Promise<DBChannel[]> {
        if (this.cache.channels.size) return Array.from(this.cache.channels.values());
        const fetched = await this.api.fetchChannels();
        for (const channel of fetched) this.cache.setChannel(channel);
        return fetched;
    }

    public async loadRoles(): Promise<DBRole[]> {
        if (this.cache.roles.size) return Array.from(this.cache.roles.values());
        const fetched = await this.api.fetchRoles();
        for (const role of fetched) this.cache.setRole(role);
        return fetched;
    }

    public async loadMembers(options: PaginationOptions = {}): Promise<DBMember[]> {
        return this.loadPaginated(
            this.cache.members, options, "start",
            page => this.api.fetchMembers(page),
            member => member.id
        );
    }

    public async loadThreads(channelId: string, options: PaginationOptions = {}): Promise<DBThread[]> {
        const threads = this.cache.threads.getOrInsertComputed(
            channelId,
            () => new PaginatedMap<string, DBThread>()
        );

        return this.loadPaginated(
            threads, options, "start",
            page => this.api.fetchThreads(channelId, page),
            thread => thread.id
        );
    }

    public async loadMessages(channelId: string, options: PaginationOptions = {}): Promise<DBMessage[]> {
        const messages = this.cache.messages.getOrInsertComputed(
            channelId,
            () => new PaginatedMap<string, DBMessage>()
        );

        return this.loadPaginated(
            messages, options, "end",
            async page => (await this.api.fetchChannelMessages(channelId, page)),
            message => message.id
        );
    }

    private async loadPaginated<V>(
        cache: PaginatedMap<string, V>,
        options: PaginationOptions,
        anchor: PageAnchor,
        fetchPage: (options: PaginationOptions) => Promise<V[]>,
        getId: (value: V) => string
    ): Promise<V[]> {
        const resolved: PaginationOptions = { ...options, limit: options.limit ?? DEFAULT_PAGE_SIZE };
        const cached = cache.getPage(resolved, anchor);
        if (cached) return cached;
        
        const fetched = await fetchPage(resolved);
        cache.addPage(resolved, fetched, getId);
        
        return fetched;
    }
}
