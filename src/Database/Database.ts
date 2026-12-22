import { join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { readFile } from "node:fs/promises";
import { randomBytes, createHash } from "node:crypto";

import type { Pool } from "pg";
import QueryStream from "pg-query-stream";
import { from } from "pg-copy-streams";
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
import { Logger } from "../Utility/Util.js";

type AnyIterable<T> = Iterable<T> | AsyncIterable<T>;

interface DBPaginationOptions {
    limit: number;
    before?: string;
    after?: string;
}

interface DBWriteOptions<T> {
    table: string;
    items: AnyIterable<T>;
    columns: string[];
    conflictColumns: string[];
    getValues: (item: T) => Promise<unknown[]> | unknown[];
}

interface DBExportOptions extends DBPaginationOptions {
    table: string;
    filters: { column: string; value: string }[];
    order: { column: string; direction: "ASC" | "DESC" }[];
}

/**
 * Provides database access and persistence for archived guild data.
 */
export class Database {
    /** PostgreSQL connection pool used for database operations. */
    public readonly pool: Pool;

    /** Interval used to periodically delete expired tokens. */
    private interval: NodeJS.Timeout | null = null;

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

        this.interval = setInterval(async () => {
            await this.pool.query(
                `DELETE FROM auth_tokens WHERE expires_at <= $1`,
                [Date.now()]
            );
        }, Database.TOKEN_DELETION_INTERVAL);
    }

    /**
     * Drops and recreates the public schema, removing all database tables.
     *
     * @returns A promise that resolves when the schema has been recreated.
     */
    public async reset(): Promise<void> {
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
    public async makeAuth(guildId: string): Promise<DBAuthToken> {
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
            [this.hashToken(auth.token), guildId, auth.expires_at]
        );

        return auth;
    }

    /**
     * Retrieves an authentication token if it exists and has not expired.
     * 
     * @param token - The authentication token to retrieve.
     * @returns The associated data, or `undefined` if the token does not exist or has expired.
     */
    public async fetchAuth(token: string): Promise<DBAuthToken | null> {
        const auth = await this.pool.query<DBAuthToken>(
            `
            SELECT *
            FROM auth_tokens
            WHERE token_hash = $1 AND expires_at > $2
            `,
            [this.hashToken(token), Date.now()]
        );

        return auth.rows[0] ?? null;
    }

    /**
     * Retrieves an authentication token if it exists and has not expired.
     * 
     * @param tokenHash - The authentication token to retrieve.
     * @returns The associated data, or `undefined` if the token does not exist or has expired.
     */
    public async deleteAuth(token: string): Promise<void> {
        await this.pool.query<DBAuthToken>(
            `DELETE FROM auth_tokens WHERE token_hash = $1`,
            [this.hashToken(token)]
        );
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
     * Inserts or updates the guild's metadata.
     *
     * @param guild - Guild whose metadata should be written.
     * @returns A promise that resolves when the guild metadata has been written.
     */
    public async writeMetadata(guild: Guild): Promise<void> {
        const owner = await guild.fetchOwner();

        await this.pool.query(
            `
            INSERT INTO metadata (
                id, name, description, member_count, icon_url,
                banner_url, owner_username, owner_id
            )
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
            ON CONFLICT (id)
            DO UPDATE SET
                name = EXCLUDED.name,
                description = EXCLUDED.description,
                member_count = EXCLUDED.member_count,
                icon_url = EXCLUDED.icon_url,
                banner_url = EXCLUDED.banner_url,
                owner_username = EXCLUDED.owner_username,
                owner_id = EXCLUDED.owner_id
            `,
            [
                guild.id, guild.name, guild.description, guild.memberCount,
                guild.iconURL(), guild.bannerURL(), owner.user.username, owner.user.id
            ]
        );
    }

    /**
     * Inserts or updates guild channel records.
     *
     * @param channels - Channels to insert or update.
     * @returns A promise that resolves when all channel records have been written.
     */
    public async writeChannels(channels: NonThreadGuildBasedChannel[]): Promise<void> {
        await this.upsert({
            table: "channels",
            items: channels,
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
    public async writeThreads(threads: AnyIterable<AnyThreadChannel>): Promise<void> {
        await this.write({
            table: "threads",
            items: threads,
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
        await this.upsert({
            table: "roles",
            items: roles,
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
    public async writeMembers(members: AnyIterable<GuildMember>): Promise<void> {
        await this.write({
            table: "members",
            items: members,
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
        await this.upsert({
            table: "emojis",
            items: emojis,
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
     * Inserts or updates guild message records.
     *
     * @param messages - Messages to insert or update.
     * @returns A promise that resolves when all message records have been written.
     */
    public async writeMessages(messages: AnyIterable<Message>): Promise<void> {
        await this.write({
            table: "messages",
            items: messages,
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
     * @param options - Options controlling which members are retrieved.
     * @returns A promise resolving to the guild's members.
     */
    public async exportMembers(guildId: string, options: DBPaginationOptions): Promise<DBMember[]> {
        return this.export<DBMember>({
            ...options,
            table: "members",
            filters: [{ column: "guild_id", value: guildId }],
            order: [{ column: "id", direction: "ASC" }]
        });
    }

    /**
     * Retrieves a set of messages in a guild channel, oldest to newest.
     *
     * @param channelId - ID of the channel to retrieve messages for.
     * @param options - Options controlling which messages are retrieved.
     * @returns A promise resolving to the guild channel's messages.
     */
    public async exportChannelMessages(channelId: string, options: DBPaginationOptions): Promise<DBMessage[]> {
        return this.export<DBMessage>({
            ...options,
            table: "messages",
            filters: [{ column: "channel_id", value: channelId }],
            order: [{ column: "id", direction: "ASC" }]
        });
    }

    /**
     * Retrieves a set of threads in a guild channel, newest to oldest.
     *
     * @param parentId - ID of the parent channel to retrieve threads from.
     * @param options - Options controlling which threads are retrieved.
     * @returns A promise resolving to the parent channel's threads.
     */
    public async exportChannelThreads(parentId: string, options: DBPaginationOptions): Promise<DBThread[]> {
        return this.export<DBThread>({
            ...options,
            table: "threads",
            filters: [{ column: "parent_id", value: parentId }],
            order: [{ column: "id", direction: "DESC" }]
        });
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
     * Gracefully shuts down the database.
     * 
     * @returns A promise that resolves when the database has been destroyed.
     */
    public async destroy(): Promise<void> {
        if (this.interval) {
            clearInterval(this.interval);
            this.interval = null;
        }

        await this.pool.end();
    }

    /**
     * Inserts a batch of records and updates existing records when
     * a conflict occurs on the specified columns. Best for inserting a
     * small number of items.
     * 
     * @param options - Configuration specifying the target table, columns, conflict keys, records, and value transformation.
     * @returns A promise that resolves when the records have been written.
     */
    private async upsert<T>(options: DBWriteOptions<T>): Promise<void> {
        const { table, items, columns, conflictColumns, getValues } = options;

        const client = await this.pool.connect();
        const batchSize = Math.floor(65_535 / columns.length);

        const updateColumns = columns
            .filter(col => !conflictColumns.includes(col))
            .map(col => `${col} = EXCLUDED.${col}`);

        const conflictAction = updateColumns.length > 0
            ? `DO UPDATE SET ${updateColumns.join(", ")}`
            : "DO NOTHING";

        try {
            await client.query("BEGIN");

            let paramIndex = 1;
            let batchCount = 0;

            let values: string[] = [];
            let params: unknown[] = [];

            const flush = async () => {
                if (batchCount === 0) return;

                await client.query(
                    `
                    INSERT INTO ${table} (${columns.join(", ")})
                    VALUES ${values.join(", ")}
                    ON CONFLICT (${conflictColumns.join(", ")}) ${conflictAction}
                    `,
                    params
                );

                values = [];
                params = [];
                paramIndex = 1;
                batchCount = 0;
            };

            for await (const item of items) {
                const row = await getValues(item);

                values.push(`(${columns.map(() => `$${paramIndex++}`).join(", ")})`);
                params.push(...row);
                batchCount++;

                if (batchCount >= batchSize)
                    await flush();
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
     * Efficiently writes records to the database using PostgreSQL COPY and a
     * temporary staging table, then upserts them into the target table.
     * 
     * @param options - Configuration specifying the target table, columns, conflict keys, records, and value transformation.
     * @returns A promise that resolves when the records have been written.
     */
    private async write<T>(options: DBWriteOptions<T>): Promise<void> {
        const client = await this.pool.connect();
        const { table, items, columns, conflictColumns, getValues } = options;

        try {
            await client.query("BEGIN");

            /** Create a temporary staging table. */
            await client.query(`
                CREATE TEMP TABLE ${table}_stage
                (LIKE ${table} INCLUDING DEFAULTS)
                ON COMMIT DROP
            `);

            let hasItems = false;
            async function* generateRows() {
                for await (const item of items) {
                    const values = getValues(item);
                    hasItems = true;
                    yield Database.toCSVRow(values instanceof Promise ? await values : values);
                }
            }

            /** Stream records into PostgreSQL. */
            await pipeline(
                Readable.from(generateRows()),
                client.query(from(`
                    COPY ${table}_stage (${columns.join(", ")})
                    FROM STDIN
                    WITH (FORMAT CSV, NULL '')
                `))
            );

            /** Check if anything was consumed */
            if (!hasItems) {
                await client.query("COMMIT");
                return;
            }

            const updateColumns = columns
                .filter((column) => !conflictColumns.includes(column))
                .map((column) => `${column} = EXCLUDED.${column}`);

            const updateAction = updateColumns.length > 0
                ? `DO UPDATE SET ${updateColumns.join(", ")}`
                : "DO NOTHING";

            /** Merge staged records into the actual table */
            await client.query(`
                INSERT INTO ${table} (${columns.join(", ")})
                SELECT ${columns.join(", ")}
                FROM ${table}_stage
                ON CONFLICT (${conflictColumns.join(", ")})
                ${updateAction}
            `);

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
     * @param options - Configuration specifying the target table, pagination method, filtering, ordering, and limit options.
     * @returns A list of items matching the specified filters and pagination.
     */
    private async export<T>(options: DBExportOptions): Promise<T[]> {
        const params: unknown[] = [];
        const conditions: string[] = [];

        const { table, limit, before, after, filters, order } = options;
        
        const reverse =
            before === undefined &&
            after === undefined &&
            order.every(({ direction }) => direction === "ASC");

        const effectiveOrder = reverse
            ? order.map(({ column, direction }) => ({ column, direction: direction === "ASC" ? "DESC" : "ASC" }))
            : order;

        const orders = effectiveOrder
            .map(({ column, direction }) => `${column} ${direction}`);

        for (const filter of filters) {
            params.push(filter.value);
            conditions.push(`${filter.column} = $${params.length}`);
        }

        if (before !== undefined) {
            params.push(before);
            conditions.push(`id < $${params.length}`);
        }

        if (after !== undefined) {
            params.push(after);
            conditions.push(`id > $${params.length}`);
        }

        params.push(limit);

        const items = await this.pool.query(
            `
            SELECT *
            FROM ${table}
            WHERE ${conditions.join(" AND ")}
            ORDER BY ${orders.join(", ")}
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
     * Encodes a value as a PostgreSQL CSV field.
     * 
     * @param value - The value to be encoded.
     * @returns A CSV-encoded field.
     */
    private static toCSVField(value: unknown): string {
        if (value === null || value === undefined) return "";
        return `"${String(value).replaceAll('"', '""')}"`;
    }

    /**
     * Encodes an array of values as a PostgreSQL CSV row.
     * 
     * @param value - The array of values to be encoded.
     * @returns A CSV-encoded row.
     */
    private static toCSVRow(values: unknown[]): string {
        return values.map(Database.toCSVField).join(",") + "\n";
    }

    /**
     * Hashes an auth token with SHA-256.
     * 
     * @returns A promise resolving to the hashed auth token.
     */
    private hashToken(token: string): Buffer {
        return createHash("sha256").update(token).digest();
    }
}
