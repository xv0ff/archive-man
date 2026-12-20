import type { RouteHandler } from "../../RouteHandler.js";
import type { ChannelMessagesRouteGeneric } from "../../Generics.js";

import { normalizeLimit } from "../../../Utility/Util.js";

export default {
    path: "/api/:token/channels/:channelId/messages",
    execute: (async ({ params, query }, reply, rclient) => {
        const options = { ...query, limit: normalizeLimit(query.limit) };
        const data = await rclient.database.exportChannelMessages(params.channelId, options);
        return reply.send(data);
    }) satisfies RouteHandler<ChannelMessagesRouteGeneric>
};
