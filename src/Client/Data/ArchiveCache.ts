import { IndexedMap } from "./IndexedMap.js";

import type {
    DBMetadata,
    DBMember,
    DBEmoji,
    DBChannel,
    DBThread,
    DBMessage,
    DBRole
} from "../../Database/DatabaseSchema.js";

import type { PaginationOptions } from "../../Server/Generics.js";

export const DEFAULT_PAGE_SIZE = 50;

/** Where a cursor-less request starts: the oldest item ("start") or the newest ("end"). */
export type PageAnchor = "start" | "end";

export class PaginatedMap<K extends string, V> extends IndexedMap<K, V> {
    public hasMoreBefore = true;
    public hasMoreAfter = true;

    public override clear(): void {
        super.clear();
        this.hasMoreBefore = true;
        this.hasMoreAfter = true;
    }

    /** True if anything exists past `cursorId` in `direction`, either cached or on the server. */
    public canLoad(cursorId: K, direction: "before" | "after"): boolean {
        const node = this.getNode(cursorId);
        if (!node) return true;

        return direction === "before"
            ? node.previous !== null || this.hasMoreBefore
            : node.next !== null || this.hasMoreAfter;
    }

    public getPage(options: PaginationOptions, anchor: PageAnchor = "start"): V[] | null {
        const limit = options.limit ?? DEFAULT_PAGE_SIZE;

        if (options.before && options.after)
            throw new Error("Cannot use both before and after simultaneously.");

        if (options.before !== undefined) {
            const node = this.getNode(options.before as K);
            if (!node) return null;
            if (node.previous) return this.walk(node.previous, "previous", limit).reverse();
            return this.hasMoreBefore ? null : [];
        }

        if (options.after !== undefined) {
            const node = this.getNode(options.after as K);
            if (!node) return null;
            if (node.next) return this.walk(node.next, "next", limit);
            return this.hasMoreAfter ? null : [];
        }

        if (this.size === 0)
            return this.hasMoreBefore || this.hasMoreAfter ? null : [];

        if (anchor === "start") {
            return this.hasMoreBefore ? null : this.walk(this.firstNode(), "next", limit);
        } else {
            return this.hasMoreAfter ? null : this.walk(this.lastNode(), "previous", limit).reverse();
        }
    }

    public addPage(options: PaginationOptions, items: V[], getId: (value: V) => K): void {
        const hasItems = items.length > 0;
        const isBefore = options.before !== undefined;
        const isAfter = options.after !== undefined;

        if (isBefore && isAfter)
            throw new Error("Cannot use both before and after simultaneously.");

        if (!isBefore && !isAfter) {
            this.clear();
            /**
             * The first page may be shorter than the requested limit (for example,
             * short channels). It does not prove that older messages do not exist.
             */
            this.hasMoreBefore = hasItems;
            /**
             * Cursorless loads fetch the newest page, so nothing exists after it.
             */
            this.hasMoreAfter = false;
            for (const item of items) this.set(getId(item), item);
        }

        if (isBefore) {
            for (let i = items.length - 1; i >= 0; i--) this.prepend(getId(items[i]), items[i]);
            this.hasMoreBefore = hasItems;
        }
        
        if (isAfter) {
            for (const item of items) this.set(getId(item), item);
            this.hasMoreAfter = hasItems;
        }
    }
}

export class ArchiveCache {
    public metadata?: DBMetadata;

    public readonly emojis = new Map<string, DBEmoji>();
    public readonly channels = new Map<string, DBChannel>();
    public readonly roles = new Map<string, DBRole>();
    public readonly members = new PaginatedMap<string, DBMember>();
    public readonly threads = new Map<string, PaginatedMap<string, DBThread>>();
    public readonly messages = new Map<string, PaginatedMap<string, DBMessage>>();

    public getMetadata(): DBMetadata | undefined {
        return this.metadata;
    }

    public setMetadata(metadata: DBMetadata): this {
        this.metadata = metadata;
        return this;
    }

    public getEmoji(emojiId: string): DBEmoji | undefined {
        return this.emojis.get(emojiId);
    }

    public getEmojis(): DBEmoji[] {
        return Array.from(this.emojis.values());
    }

    public setEmoji(emoji: DBEmoji): this {
        this.emojis.set(emoji.id, emoji);
        return this;
    }

    public getChannel(channelId: string): DBChannel | undefined {
        return this.channels.get(channelId);
    }

    public getChannels(): DBChannel[] {
        return Array.from(this.channels.values());
    }

    public setChannel(channel: DBChannel): this {
        this.channels.set(channel.id, channel);
        return this;
    }

    public getRole(roleId: string): DBRole | undefined {
        return this.roles.get(roleId);
    }

    public getRoles(): DBRole[] {
        return Array.from(this.roles.values());
    }

    public setRole(role: DBRole): this {
        this.roles.set(role.id, role);
        return this;
    }

    public getMember(memberId: string): DBMember | undefined {
        return this.members.get(memberId);
    }

    public getMembers(options?: PaginationOptions): DBMember[] {
        if (!options) return this.members.toArray();
        return this.members.getPage(options) ?? [];
    }

    public setMember(member: DBMember): this {
        this.members.set(member.id, member);
        return this;
    }

    public getThread(channelId: string, threadId: string): DBThread | undefined {
        return this.threads.get(channelId)?.get(threadId);
    }

    public getThreads(channelId: string, options?: PaginationOptions): DBThread[] {
        const threads = this.threads.get(channelId);
        if (!threads) return [];
        return options ? threads.getPage(options) ?? [] : threads.toArray();
    }

    public setThread(thread: DBThread): this {
        this.threads
            .getOrInsertComputed(thread.parent_id, () => new PaginatedMap())
            .set(thread.id, thread);

        return this;
    }

    public getMessage(channelId: string, messageId: string): DBMessage | undefined {
        return this.messages.get(channelId)?.get(messageId);
    }

    public getMessages(channelId: string, options?: PaginationOptions): DBMessage[] {
        const messages = this.messages.get(channelId);
        if (!messages) return [];
        return options ? messages.getPage(options, "end") ?? [] : messages.toArray();
    }

    public setMessage(message: DBMessage): this {
        this.messages
            .getOrInsertComputed(message.channel_id, () => new PaginatedMap())
            .set(message.id, message);

        return this;
    }

    public clear() {
        this.metadata = undefined;
        this.emojis.clear();
        this.channels.clear();
        this.roles.clear();
        this.members.clear();
        this.threads.clear();
        this.messages.clear();
    }
}
