import { join } from "node:path";
import { readFile } from "node:fs/promises";
import { randomBytes, createHash } from "node:crypto";

import type { Pool } from "pg";
import QueryStream from "pg-query-stream";
import { Config } from "../Config.js";

import type {
    Guild,
    NonThreadGuildBasedChannel,
    AnyThreadChannel,
    GuildMember,
    GuildEmoji,
    Message,
    Role
} from "discord.js";

import type {
    DBAuthToken,
    DBMetadata,
    DBMember,
    DBEmoji,
    DBChannel,
    DBThread,
    DBMessage,
    DBRole,
    DBExport
} from "./DatabaseSchema.js";

interface DBExportOptions {
    limit: number;
    before?: string;
    after?: string;
}

interface DBUpsertOptions<T> {
    columns: string[];
    conflictColumns: string[];
    getValues: (item: T) => unknown[] | Promise<unknown[]>;
}

interface DBExportQueryOptions extends DBExportOptions {
    order: "ASC" | "DESC";
}

/**
 * Provides database access and persistence for archived guild data.
 */
export class Database {
    /** PostgreSQL connection pool used for database operations. */
    public readonly pool: Pool;

    /** Maximum lifetime of an auth token in milliseconds */
    private static readonly TOKEN_LIFETIME = Config.ARCHIVE_LIFETIME * 1_000;

    /** Interval to delete invalid tokens */
    private static readonly TOKEN_DELETION_INTERVAL = 15 * 60 * 1_000;

    /**
     * Creates a database manager using the provided connection pool.
     *
     * @param pool - PostgreSQL connection pool to use for database operations.
     */
    constructor(pool: Pool) {
        this.pool = pool;
    }

    /**
     * Initializes the database.
     * 
     * @returns A promise that resolves when the database has initialized.
     */
    public async initialize(): Promise<void> {
        await this.initializeTables();

        setInterval(() => this.deleteExpiredTokens(), Database.TOKEN_DELETION_INTERVAL);
    }

    /**
     * Creates all required database tables.
     *
     * @returns A promise that resolves when all tables have been created.
     */
    private async initializeTables(): Promise<void> {
        const schema = await readFile(
            join(process.cwd(), "database", "Schema.sql"),
            "utf-8"
        );

        await this.pool.query(schema);
    }

    /**
     * Drops and recreates the public schema, removing all database tables.
     *
     * @returns A promise that resolves when the schema has been recreated.
     */
    public async resetSchema(): Promise<void> {
        await this.pool.query(`
            DROP SCHEMA public CASCADE;
            CREATE SCHEMA public;
        `);
    }

    /**
     * Generates a new authentication token for a guild.
     * 
     * @param guildId - The ID of the guild the token should grant access to.
     * @returns The newly generated authentication token and its expiration time.
     */
    public async generateToken(guildId: string): Promise<DBAuthToken> {
        const auth = {
            token: randomBytes(32).toString("base64url"),
            guild_id: guildId,
            expires_at: Date.now() + Database.TOKEN_LIFETIME
        }

        await this.pool.query(
            `
            INSERT INTO auth_tokens (token_hash, guild_id, expires_at)
            VALUES ($1, $2, $3)
            `,
            [createHash("sha256").update(auth.token).digest(), guildId, auth.expires_at]
        );

        return auth;
    }

    /**
     * Retrieves an authentication token if it exists and has not expired.
     * 
     * @param token - The authentication token to retrieve.
     * @returns The associated data, or `undefined` if the token does not exist or has expired.
     */
    public async fetchAuth(tokenHash: Buffer): Promise<DBAuthToken | null> {
        const auth = await this.pool.query<DBAuthToken>(
            `
            SELECT *
            FROM auth_tokens
            WHERE token_hash = $1 AND expires_at > $2
            `,
            [tokenHash, Date.now()]
        );

        return auth.rows[0] ?? null;
    }

    /**
     * Retrieves the object key associated with an export.
     * 
     * @param guildId - ID of the guild associated with the object key.
     * @returns A promise resolving to the export's object key.
     */
    public async getExportObjectKey(guildId: string): Promise<string | null> {
        const result = await this.pool.query<DBExport>(
            `
            SELECT object_key
            FROM exports
            WHERE guild_id = $1 AND object_key IS NOT NULL
            `,
            [guildId]
        );

        return result.rows[0]?.object_key ?? null;
    }

    /**
     * Deletes all data associated with a guild.
     *
     * @param guildId - ID of the guild whose data should be deleted.
     * @returns A promise that resolves when the guild data has been deleted.
     */
    public async dropGuild(guildId: string): Promise<void> {
        await this.pool.query(
            `DELETE FROM metadata where id = $1`,
            [guildId]
        );
    }

    /**
     * Inserts or updates guild channel records.
     *
     * @param channels - Channels to insert or update.
     * @returns A promise that resolves when all channel records have been written.
     */
    public async writeChannels(channels: NonThreadGuildBasedChannel[]): Promise<void> {
        await this.upsertBatch("channels", channels, {
            columns: ["guild_id", "id", "name", "type", "parent_id", "position"],
            conflictColumns: ["id"],
            getValues: (channel) => [
                channel.guild.id,
                channel.id,
                channel.name,
                channel.type,
                channel.parent?.id ?? null,
                channel.position
            ]
        });
    }

    /**
     * Inserts or updates guild thread records.
     *
     * @param threads - Threads to insert or update.
     * @returns A promise that resolves when all thread records have been written.
     */
    public async writeThreads(threads: AnyThreadChannel[]): Promise<void> {
        await this.upsertBatch("threads", threads, {
            columns: ["guild_id", "id", "name", "type", "parent_id"],
            conflictColumns: ["id"],
            getValues: (thread) => [
                thread.guild.id,
                thread.id,
                thread.name,
                thread.type,
                thread.parentId
            ]
        });
    }

    /**
     * Inserts or updates guild role records.
     *
     * @param roles - Roles to insert or update.
     * @returns A promise that resolves when all role records have been written.
     */
    public async writeRoles(roles: Role[]): Promise<void> {
        await this.upsertBatch("roles", roles, {
            columns: ["guild_id", "id", "name", "color", "position"],
            conflictColumns: ["id"],
            getValues: (role) => [
                role.guild.id,
                role.id,
                role.name,
                role.hexColor,
                role.position
            ]
        });
    }

    /**
     * Inserts or updates guild member records.
     *
     * @param members - Members to insert or update.
     * @returns A promise that resolves when all member records have been written.
     */
    public async writeMembers(members: GuildMember[]): Promise<void> {
        await this.upsertBatch("members", members, {
            columns: ["guild_id", "id", "username", "avatar", "roles"],
            conflictColumns: ["id"],
            getValues: (member) => [
                member.guild.id,
                member.user.id,
                member.user.username,
                member.user.avatarURL(),
                JSON.stringify(member.roles.cache.map(({ id, name }) => ({ id, name })))
            ]
        });
    }

    /**
     * Inserts or updates guild emoji records.
     *
     * @param emojis - Emojis to insert or update.
     * @returns A promise that resolves when all emoji records have been written.
     */
    public async writeEmojis(emojis: GuildEmoji[]) {
        await this.upsertBatch("emojis", emojis, {
            columns: ["guild_id", "id", "name", "animated", "image_url"],
            conflictColumns: ["id"],
            getValues: (emoji) => [
                emoji.guild.id,
                emoji.id,
                emoji.name,
                emoji.animated,
                emoji.imageURL()
            ]
        });
    }

    /**
     * Inserts or updates the guild's metadata.
     *
     * @param guild - Guild whose metadata should be written.
     * @returns A promise that resolves when the guild metadata has been written.
     */
    public async writeGuild(guild: Guild): Promise<void> {
        await this.upsertBatch("metadata", [guild], {
            columns: [
                "id", "name", "description", "member_count", "icon_url",
                "banner_url", "owner_username", "owner_id",
            ],
            conflictColumns: ["id"],
            getValues: async (guild) => {
                const owner = await guild.fetchOwner();

                return [
                    guild.id,
                    guild.name,
                    guild.description,
                    guild.memberCount,
                    guild.iconURL(),
                    guild.bannerURL(),
                    owner.user.username,
                    owner.user.id
                ]
            }
        });
    }

    /**
     * Inserts or updates guild message records.
     *
     * @param messages - Messages to insert or update.
     * @returns A promise that resolves when all message records have been written.
     */
    public async writeMessages(messages: Message[]): Promise<void> {
        await this.upsertBatch("messages", messages, {
            columns: [
                "guild_id", "channel_id", "id", "author_id",
                "author_username", "author_avatar", "content", "embeds",
                "attachments",
            ],
            conflictColumns: ["id"],
            getValues: (message) => [
                message.guildId,
                message.channelId,
                message.id,
                message.author.id,
                message.author.username,
                message.author.avatarURL(),
                message.content,
                JSON.stringify(message.embeds.map(embed => embed.toJSON())),
                JSON.stringify(message.attachments.map(attachment => attachment.toJSON()))
            ]
        });
    }

    /**
     * Retrieves the metadata associated with a guild.
     *
     * @param guildId - ID of the guild to retrieve data for.
     * @returns A promise resolving to the guild's metadata.
     */
    public async exportMetadata(guildId: string): Promise<DBMetadata | null> {
        const metadata = await this.pool.query<DBMetadata>(
            "SELECT * FROM metadata WHERE id = $1",
            [guildId]
        );

        return metadata.rows[0] ?? null;
    }

    /**
     * Retrieves all the emojis in a guild, grouped by ID.
     *
     * @param guildId - ID of the guild to retrieve data for.
     * @returns A promise resolving to the guild's emojis.
     */
    public async exportEmojis(guildId: string): Promise<DBEmoji[]> {
        const emojis = await this.pool.query<DBEmoji>(
            "SELECT * FROM emojis WHERE guild_id = $1",
            [guildId]
        );

        return emojis.rows;
    }

    /**
     * Retrieves all the channels in a guild.
     *
     * @param guildId - ID of the guild to retrieve data for.
     * @returns A promise resolving to the guild's channels.
     */
    public async exportChannels(guildId: string): Promise<DBChannel[]> {
        const channels = await this.pool.query<DBChannel>(
            `
            SELECT child.*
            FROM channels AS child
            LEFT JOIN channels AS parent
                ON parent.id = child.parent_id
                AND parent.guild_id = child.guild_id
            WHERE child.guild_id = $1
            ORDER BY
                COALESCE(parent.position, child.position) ASC,
                CASE
                    WHEN child.parent_id IS NULL THEN 0
                    ELSE 1
                END ASC,
                child.position ASC,
                child.id ASC
            `,
            [guildId]
        );

        return channels.rows;
    }

    /**
     * Retrieves all the roles in a guild.
     *
     * @param guildId - ID of the guild to retrieve data for.
     * @returns A promise resolving to the guild's roles.
     */
    public async exportRoles(guildId: string): Promise<DBRole[]> {
        const roles = await this.pool.query<DBRole>(
            `
            SELECT *
            FROM roles
            WHERE guild_id = $1
            ORDER BY position DESC, id DESC
            `,
            [guildId]
        );

        return roles.rows;
    }

    /**
     * Retrieves a set of members in a guild, oldest to newest.
     *
     * @param guildId - ID of the guild to retrieve members for.
     * @param options - Options controlling which members are retrieved
     * @returns A promise resolving to the guild's members.
     */
    public async exportMembers(guildId: string, options: DBExportOptions): Promise<DBMember[]> {
        return this.exportItems(
            "members",
            [
                { column: "guild_id", value: guildId }
            ],
            { ...options, order: "ASC" }
        );
    }

    /**
     * Retrieves a set of messages in a guild channel, oldest to newest.
     *
     * @param channelId - ID of the channel to retrieve messages for.
     * @param options - Options controlling which messages are retrieved
     * @returns A promise resolving to the guild channel's messages.
     */
    public async exportChannelMessages(channelId: string, options: DBExportOptions): Promise<DBMessage[]> {
        return this.exportItems<DBMessage>(
            "messages",
            [
                { column: "channel_id", value: channelId }
            ],
            { ...options, order: "ASC" }
        );
    }

    /**
     * Retrieves a set of threads in a guild channel, newest to oldest.
     *
     * @param channelId - ID of the channel to retrieve threads for.
     * @returns A promise resolving to the guild channel's threads.
     */
    public async exportChannelThreads(parentId: string, options: DBExportOptions): Promise<DBThread[]> {
        return this.exportItems<DBThread>(
            "threads",
            [
                { column: "parent_id", value: parentId }
            ],
            { ...options, order: "DESC" }
        );
    }

    /**
     * Streams all members in a guild.
     *
     * @param guildId - ID of the guild to retrieve data for.
     * @returns An async generator yielding the guild's members.
     */
    public exportMembersStream(guildId: string): AsyncGenerator<DBMember> {
        return this.exportStream(
            `
            SELECT *
            FROM members
            WHERE guild_id = $1
            ORDER BY id
            `,
            [guildId]
        );
    }

    /**
     * Streams all messages in a guild.
     *
     * @param guildId - ID of the guild to retrieve messages for.
     * @returns An async generator yielding the guild's messages.
     */
    public exportMessagesStream(guildId: string): AsyncGenerator<DBMessage> {
        return this.exportStream<DBMessage>(
            `
            SELECT *
            FROM messages
            WHERE guild_id = $1
            ORDER BY channel_id, id DESC
            `,
            [guildId]
        );
    }

    /**
     * Streams all threads in a guild.
     *
     * @param guildId - ID of the guild to retrieve threads for.
     * @returns An async generator yielding the guild's threads.
     */
    public exportThreadsStream(guildId: string): AsyncGenerator<DBThread> {
        return this.exportStream<DBThread>(
            `
            SELECT *
            FROM threads
            WHERE guild_id = $1
            ORDER BY parent_id, id DESC
            `,
            [guildId]
        );
    }

    /**
     * Deletes expired tokens.
     * 
     * @returns A promise that resolves when all expired tokens have been deleted.
     */
    private async deleteExpiredTokens(): Promise<void> {
        await this.pool.query(
            `DELETE FROM auth_tokens WHERE expires_at <= $1`,
            [Date.now()]
        );
    }

    /**
     * Inserts a batch of records and updates existing records when
     * a conflict occurs on the specified columns.
     * 
     * @param tableName - Name of the database table to insert into.
     * @param items - Records to insert or update.
     * @param columns - Database columns corresponding to each value returned by `getValues`.
     * @param conflictColumns - Columns used to determine whether a record already exists.
     * @param getValues - Converts each record into the values to insert.
     * @returns A promise that resolves when all records have been inserted or updated.
     */
    private async upsertBatch<T>(tableName: string, items: T[], options: DBUpsertOptions<T>): Promise<void> {
        if (items.length === 0) return;

        const { columns, conflictColumns, getValues } = options;
        const batchSize = Math.floor(65_535 / columns.length);

        const client = await this.pool.connect();

        try {
            await client.query("BEGIN");

            for (let i = 0; i < items.length; i += batchSize) {
                const end = Math.min(i + batchSize, items.length);

                const values: string[] = [];
                const params: unknown[] = [];

                let paramIndex = 1;

                for (let j = i; j < end; j++) {
                    const row = await getValues(items[j]);

                    if (row.length !== columns.length)
                        throw new Error(`Expected ${columns.length} values, got ${row.length}`);

                    values.push(`(${columns.map(() => `$${paramIndex++}`).join(', ')})`);
                    params.push(...row);
                }

                const setClause = columns
                    .filter(col => !conflictColumns.includes(col))
                    .map(col => `${col} = EXCLUDED.${col}`)
                    .join(", ");

                const conflictAction = setClause.length > 0
                    ? `DO UPDATE SET ${setClause}`
                    : "DO NOTHING";

                await this.pool.query(
                    `
                    INSERT INTO ${tableName} (${columns.join(', ')})
                    VALUES ${values.join(', ')}
                    ON CONFLICT (${conflictColumns.join(', ')}) ${conflictAction}
                    `,
                    params
                );
            }

            await client.query("COMMIT");
        } catch (error) {
            await client.query("ROLLBACK");
            throw error;
        } finally {
            client.release();
        }
    }

    /**
     * Exports a paginated set of items from a database table.
     *
     * @param table - The database table to query.
     * @param filters - The columns and values used to filter items.
     * @param options - Pagination, ordering, and limit options.
     * @returns A list of items matching the specified filters and pagination.
     */
    private async exportItems<T>(
        table: string,
        filters: { column: string; value: string }[],
        options: DBExportQueryOptions
    ): Promise<T[]> {
        const params: unknown[] = [];
        const conditions: string[] = [];

        for (const filter of filters) {
            params.push(filter.value);
            conditions.push(`${filter.column} = $${params.length}`);
        }

        let reverse = false;
        let order = options.order;

        if (options.before !== undefined && options.after !== undefined)
            throw new Error("Cannot use before and after simultaneously.");

        if (options.before !== undefined) {
            params.push(options.before);
            conditions.push(`id < $${params.length}`);
            reverse = options.order === "ASC";
            order = "DESC";
        }

        if (options.after !== undefined) {
            params.push(options.after);
            conditions.push(`id > $${params.length}`);
            reverse = options.order === "DESC";
            order = "ASC";
        }

        if (options.before === undefined && options.after === undefined && options.order === "ASC") {
            reverse = true;
            order = "DESC";
        }

        params.push(options.limit);

        const items = await this.pool.query(
            `
            SELECT *
            FROM ${table}
            WHERE ${conditions.join(" AND ")}
            ORDER BY id ${order}
            LIMIT $${params.length}
            `,
            params
        );

        return reverse ? items.rows.reverse() : items.rows;
    }

    /**
     * Streams query results from the database as an async generator.
     *
     * @param query - The SQL query to execute.
     * @param params - Parameters to pass to the query.
     * @yields Each row returned by the query.
     */
    private async *exportStream<T>(query: string, params: unknown[]): AsyncGenerator<T> {
        const client = await this.pool.connect();

        try {
            const stream = client.query(new QueryStream(query, params));

            for await (const row of stream) {
                yield row as T;
            }
        } finally {
            client.release();
        }
    }
}
