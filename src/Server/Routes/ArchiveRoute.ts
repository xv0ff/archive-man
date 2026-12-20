import { join } from "node:path";

import fastifyStatic from "@fastify/static";
import fastifyRateLimit from "@fastify/rate-limit";
import type { FastifyPluginAsync } from "fastify";

import type { ArchiveRouteGeneric, AuthRouteGeneric } from "../Generics.js";
import type { ArchiveManClient } from "../../Discord/ArchiveManClient.js";
import { makeRatelimitOptions } from "./Ratelimit.js";
import PreHandler from "../Hooks/PreHandler.js";
import Archive from "./Archive/Archive.js";

export const ArchiveRoute: FastifyPluginAsync<ArchiveManClient> = async (server, rclient) => {
    await server.register(fastifyRateLimit, makeRatelimitOptions(100));

    server.register(fastifyStatic, {
        root: join(process.cwd(), "public")
    });

    server.addHook<AuthRouteGeneric>(
        "preHandler",
        (request, reply) => PreHandler(request, reply, rclient)
    );

    server.get<ArchiveRouteGeneric>(
        Archive.path,
        (request, reply) => Archive.execute(request, reply, rclient)
    );
};
