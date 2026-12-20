import { createHash } from "node:crypto";
import type { RouteHandler } from "../RouteHandler.js";
import type { AuthRouteGeneric } from "../Generics.js";

import "../../Utility/Fastify.js";

export default (async (request, reply, rclient) => {
    if (
        request.url.startsWith("/assets/") ||
        request.url.startsWith("/scripts/") ||
        request.url.startsWith("/styles/") ||
        request.url.startsWith("/archive.html")
    ) {
        return;
    }

    const digest = createHash("sha256").update(request.params.token).digest();
    const auth = await rclient.database.fetchAuth(digest);

    if (!auth)
        return reply.code(401).send({ code: 401, error: "Unauthorized." });

    request.auth = auth;
}) satisfies RouteHandler<AuthRouteGeneric>;
