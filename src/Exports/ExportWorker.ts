import { Worker } from "bullmq";

import { Config } from "../Config.js";
import { Logger } from "../Utility/Util.js";
import { createDatabase } from "../Database/DatabaseFactory.js";
import { ExportProcessor } from "./ExportProcessor.js";

import type { DBExportJob } from "./ExportTypes.js";

const database = await createDatabase();

export const DBExportWorker = new Worker<DBExportJob>("archive-man-exports",
    async ({ data }) => {
        await ExportProcessor.processExport(data, database);
    }, {
    connection: {
        host: Config.REDIS_HOST,
        port: Config.REDIS_PORT,
        password: Config.REDIS_PASSWORD,
        maxRetriesPerRequest: null
    },
    concurrency: 2
});

DBExportWorker.once("ready", () => {
    Logger.success("Worker is ready.");
});

DBExportWorker.on("failed", (job, error) => {
    Logger.error(`Export ${job?.data.guildId} failed: ${error}`);
});
