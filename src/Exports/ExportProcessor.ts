import { ArchiveWriter } from "./ArchiveWriter.js";
import type { Database } from "../Database/Database.js";
import { type DBExportJob, DBExportStatus } from "./ExportTypes.js";

export class ExportProcessor {
    public static async processExport(data: DBExportJob, database: Database): Promise<void> {
        const { guildId } = data;

        const result = await database.pool.query(
            `
            INSERT INTO exports (guild_id)
            VALUES ($1)
            ON CONFLICT (guild_id)
            DO UPDATE SET
                status = DEFAULT,
                object_key = NULL
            WHERE exports.status != $2;
            `,
            [guildId, DBExportStatus.Processing]
        );

        /** Export already in process. */
        if (result.rowCount === 0) return;

        const objectKey = await ArchiveWriter.write({
            metadata: await database.exportMetadata(guildId),
            channels: await database.exportChannels(guildId),
            threads: database.exportThreadsStream(guildId),
            messages: database.exportMessagesStream(guildId),
            members: database.exportMembersStream(guildId)
        });

        await database.pool.query(
            `
            UPDATE exports
            SET status = $1,
                object_key = $2
            WHERE guild_id = $3
            `,
            [DBExportStatus.Done, objectKey, guildId]
        );
    }
}
