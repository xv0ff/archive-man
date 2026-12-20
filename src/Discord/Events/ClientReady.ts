import { ActivityType } from "discord.js";

import type { EventHandler } from "./EventHandler.js";
import type { ArchiveManClient } from "../ArchiveManClient.js";

import { loadCommands } from "../Commands/CommandLoader.js";
import { createDatabase } from "../../Database/DatabaseFactory.js";
import { startServer } from "../../Server/Server.js";
import { Logger } from "../../Utility/Util.js";

export default {
    execute: async (rclient: ArchiveManClient<true>) => {
        try {
            rclient.commands = await loadCommands(rclient);
            rclient.database = await createDatabase();
            /** await rclient.database.resetSchema(); */
            await startServer(rclient);
            Logger.success(`Logged in as ${rclient.user.tag}.`);
        } catch (err) {
            Logger.error(`Failed to initialize Archive Man: ${err}.`);
            return;
        }

        rclient.user.setActivity({
            name: "/help | Archiving servers",
            type: ActivityType.Streaming,
            url: "https://www.twitch.tv/doggie"
        });
    }
} as EventHandler;
