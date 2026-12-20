import { Pool } from "pg";
import Fastify from "fastify";

import { Client } from "discord.js";

import { Database } from "../Database/Database.js";
import { CommandCollection } from "./Commands/Command.js";
import { loadEmbeds } from "./Embed/EmbedLoader.js";

/** Custom Discord Client with additional properties */
export class ArchiveManClient<Ready extends boolean = boolean> extends Client<Ready> {
    public commands = new CommandCollection();
    public embeds = loadEmbeds();
    public database = new Database(new Pool());
    public server = Fastify();
}
