import type { Attachment, APIEmbed } from "discord.js";

/** Represents an authentication token used to access a guild's archived data. */
export interface DBAuthToken {
    token: string,
    guild_id: string,
    expires_at: number
}

/** Represents a guild export stored in the database. */
export interface DBExport {
    guild_id: string;
    status: number;
    object_key: string;
}

/** Represents a Discord role stored in the database. */
export interface DBRole {
    guild_id: string;
    id: string;
    name: string;
    color: string;
    position: number;
}

/** Represents guild metadata stored in the database. */
export interface DBMetadata {
    id: string;
    name: string | null;
    description: string | null;
    member_count: number;
    icon_url: string | null;
    banner_url: string | null;
    owner_username: string;
    owner_id: string;
}

/** Represents a guild member stored in the database. */
export interface DBMember {
    guild_id: string;
    id: string;
    username: string;
    avatar: string | null;
    roles: DBRole[];
}

/** Represents a custom Discord emoji stored in the database. */
export interface DBEmoji {
    guild_id: string;
    id: string;
    name: string;
    animated: boolean;
    image_url: string;
}

/** Represents a Discord channel stored in the database. */
export interface DBChannel {
    guild_id: string;
    id: string;
    name: string;
    type: number;
    parent_id: string | null;
    position: number;
}

/** Represents a Discord thread stored in the database. */
export interface DBThread {
    guild_id: string;
    id: string;
    name: string;
    type: number;
    parent_id: string;
}

/** Represents a Discord message stored in the database. */
export interface DBMessage {
    guild_id: string;
    channel_id: string;
    id: string;
    author_id: string;
    author_username: string;
    author_avatar: string | null;
    content: string | null;
    embeds: APIEmbed[];
    attachments: Attachment[];
}
