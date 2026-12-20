import {
    type Client,
    type RESTPostAPIApplicationCommandsJSONBody,
    REST,
    Routes
} from "discord.js";

import Help from "./Misc/Help.js";
import Archive from "./Archive/Archive.js";
import Archives from "./Archive/Archives.js";

import { Config } from "../../Config.js";
import { CommandCollection } from "./Command.js";
import { Logger } from "../../Utility/Util.js";

import "../../Utility/BigInt.js";

const COMMAND_LIST = [
    Help,
    Archive,
    Archives
];

export const loadCommands = async (rclient: Client<true>): Promise<CommandCollection> => {
    const commands = new CommandCollection();
    const rest = new REST().setToken(Config.BOT_TOKEN);

    for (const command of COMMAND_LIST) {
        commands.set(command.data.name, command);
        
        Logger.success(`Loaded command "/${command.data.name}"`);
    }

    const data = await rest.put(
        Routes.applicationCommands(rclient.user.id),
        { body: commands.map(command => command.data) }
    ) as RESTPostAPIApplicationCommandsJSONBody[];

    Logger.success(`Reloaded ${data.length} application (/) commands.`);

    return commands;
}
