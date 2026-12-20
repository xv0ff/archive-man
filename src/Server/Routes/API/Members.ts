import type { RouteHandler } from "../../RouteHandler.js";
import type { MembersRouteGeneric } from "../../Generics.js";

import { normalizeLimit } from "../../../Utility/Util.js";

export default {
    path: "/api/:token/members",
    execute: (async ({ auth, query }, reply, rclient) => {
        const options = { ...query, limit: normalizeLimit(query.limit) };
        const data = await rclient.database.exportMembers(auth.guild_id, options);
        return reply.send(data);
    }) satisfies RouteHandler<MembersRouteGeneric>
};
