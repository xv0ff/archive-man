import {
    type Guild,
    type User,
    PermissionFlagsBits
} from "discord.js";

import { Config } from "../../Config.js";
import { DBExportQueue, DBExportQueueEvents } from "../../Exports/ExportQueue.js";
import type { DBAuthToken } from "../../Database/DatabaseSchema.js";
import type { ArchiveManClient } from "../ArchiveManClient.js";

export const ARCHIVE_FORMATS = ["html", "json"] as const;
export type ArchiveFormat = typeof ARCHIVE_FORMATS[number];

interface ArchiveObject {
    auth: DBAuthToken;
    url: string;
}

export class ArchiveManager {
    constructor(
        private readonly guild: Guild,
        private readonly iclient: ArchiveManClient,
        private readonly user: User
    ) { }

    public async fetchArchive(format: ArchiveFormat): Promise<ArchiveObject> {
        if (format === "json") {
            const job = await DBExportQueue.add("export", { guildId: this.guild.id });
            await job.waitUntilFinished(DBExportQueueEvents);
        }

        const auth = await this.iclient.database.generateToken(this.guild.id);
        const url = `${Config.SERVER_PUBLIC_URL}/archive/${auth.token}?format=${format}`;

        return { auth, url };
    }

    public async deleteArchive(): Promise<void> {
        const member = await this.guild.members.fetch(this.user);

        if (member.permissions.has(PermissionFlagsBits.Administrator))
            await this.iclient.database.dropGuild(this.guild.id);
    }
}
