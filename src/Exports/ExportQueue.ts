import { Queue, QueueEvents } from "bullmq";

import { Config } from "../Config.js";
import { redisConnection } from "../Infrastructure/Redis.js";
import type { DBExportJob } from "./ExportTypes.js";

export const DBExportQueueEvents = new QueueEvents(
    "archive-man-exports",
    { connection: redisConnection }
);

export const DBExportQueue = new Queue<DBExportJob>("archive-man-exports", {
    connection: {
        host: Config.REDIS_HOST,
        port: Config.REDIS_PORT,
        password: Config.REDIS_PASSWORD,
        maxRetriesPerRequest: null
    }
});
