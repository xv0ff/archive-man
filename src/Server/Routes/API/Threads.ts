import type { RouteHandler } from "../../RouteHandler.js";
import type { ThreadsRouteGeneric } from "../../Generics.js";
import { normalizeLimit } from "../../../Utility/Util.js";

export default {
    path: "/api/:token/channels/:channelId/threads",
    execute: (async ({ params, query }, reply, rclient) => {
        const options = { ...query, limit: normalizeLimit(query.limit) };
        const data = await rclient.database.exportChannelThreads(params.channelId, options);
        return reply.send(data);
    }) satisfies RouteHandler<ThreadsRouteGeneric>,
};
