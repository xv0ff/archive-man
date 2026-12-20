import { Events, GatewayIntentBits } from "discord.js";

import { Config } from "./Config.js";
import { Logger } from "./Utility/Util.js";
import { ArchiveManClient } from "./Discord/ArchiveManClient.js";

import ClientReadyHandler from "./Discord/Events/ClientReady.js";
import GuildCreateHandler from "./Discord/Events/GuildCreate.js";
import GuildDeleteHandler from "./Discord/Events/GuildDelete.js";
import InteractionCreateHandler from "./Discord/Events/InteractionCreate.js";

const client = new ArchiveManClient({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMembers,
        GatewayIntentBits.DirectMessages
    ]
});

client.once(Events.ClientReady, ClientReadyHandler.execute);

client.on(Events.InteractionCreate, InteractionCreateHandler.execute);
client.on(Events.GuildCreate, GuildCreateHandler.execute);
client.on(Events.GuildDelete, GuildDeleteHandler.execute);
process.on("uncaughtException", Logger.error);

client.login(Config.BOT_TOKEN);
