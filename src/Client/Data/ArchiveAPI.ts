import type {
    DBMetadata,
    DBMember,
    DBEmoji,
    DBChannel,
    DBMessage,
    DBThread,
    DBRole
} from "../../Database/DatabaseSchema.js";

import type {
    PaginationOptions,
    RefreshAttachmentsOptions
} from "../../Server/Generics.js";

interface RefreshAttachmentsResponse {
    refreshed_urls: {
        original: string;
        refreshed: string;
    }[];
}

export class ArchiveAPI {
    private static readonly METADATA_ROUTE = "/metadata";
    private static readonly MEMBERS_ROUTE = "/members";
    private static readonly EMOJIS_ROUTE = "/emojis";
    private static readonly CHANNELS_ROUTE = "/channels";
    private static readonly ROLES_ROUTE = "/roles";
    private static readonly THREADS_ROUTE = "/channels/:channelId/threads";
    private static readonly CHANNEL_MESSAGES_ROUTE = "/channels/:channelId/messages";
    private static readonly REFRESH_ATTACHMENTS = "/attachments/refresh";

    constructor(private readonly token: string) { }

    public fetchMetadata(): Promise<DBMetadata> {
        return this.request<DBMetadata>(ArchiveAPI.METADATA_ROUTE);
    }

    public fetchEmojis(): Promise<DBEmoji[]> {
        return this.request<DBEmoji[]>(ArchiveAPI.EMOJIS_ROUTE);
    }

    public fetchChannels(): Promise<DBChannel[]> {
        return this.request<DBChannel[]>(ArchiveAPI.CHANNELS_ROUTE);
    }

    public fetchRoles(): Promise<DBRole[]> {
        return this.request<DBRole[]>(ArchiveAPI.ROLES_ROUTE);
    }

    public fetchMembers(options: PaginationOptions): Promise<DBMember[]> {
        return this.request<DBMember[]>(ArchiveAPI.MEMBERS_ROUTE, options);
    }

    public fetchThreads(channelId: string, options: PaginationOptions): Promise<DBThread[]> {
        return this.request<DBThread[]>(ArchiveAPI.THREADS_ROUTE, options, { channelId });
    }

    public fetchChannelMessages(channelId: string, options: PaginationOptions): Promise<DBMessage[]> {
        return this.request<DBMessage[]>(ArchiveAPI.CHANNEL_MESSAGES_ROUTE, options, { channelId });
    }

    public async refreshAttachments(options: RefreshAttachmentsOptions): Promise<RefreshAttachmentsResponse> {
        return this.request<RefreshAttachmentsResponse>(ArchiveAPI.REFRESH_ATTACHMENTS, options);
    }

    private route(route: string, options: object = {}, replacers: object = {}): string {
        const resolved = Object.entries(replacers).reduce(
            (route, [key, value]) => route.replace(`:${key}`, String(value)),
            route
        );

        const query = new URLSearchParams();
        for (const [key, value] of Object.entries(options)) {
            if (value === undefined) continue;
            if (Array.isArray(value)) {
                for (const item of value)
                    if (item !== undefined && item !== "") query.append(key, String(item));
            } else {
                query.append(key, String(value));
            }
        }

        return `${location.origin}/api/${this.token}${resolved}${query.size > 0 ? `?${query}` : ""}`;
    }

    private async request<T>(route: string, options: object = {}, replacers: object = {}): Promise<T> {
        const url = this.route(route, options, replacers);
        const response = await fetch(url);

        if (response.status === 429) {
            const retryAfter = (await response.json()).retryAfter;
            await new Promise<void>((resolve) => setTimeout(resolve, retryAfter));
            return this.request(route, options, replacers);
        }

        if (!response.ok) throw new Error(`Request failed (${response.status}): ${url}`);

        return response.json();
    }
}
